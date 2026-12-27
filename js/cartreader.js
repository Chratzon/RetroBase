// Modul-Leser: spricht den Pico mit der RetroBase-Firmware (firmware/dumper) per USB an.
//
// Drei Wege zum selben Gerät:
//   - Web Serial (Chrome/Edge am Computer)
//   - WebUSB (Chrome auf Android, dort gibt es kein Web Serial für USB)
//   - Android-App (android/): die Hülle spricht USB selbst an und reicht die Bytes über
//     window.RetroBaseUsb durch. Nur dort erkennt Android den Leser beim Einstecken ohne Rückfrage.
//
// Protokoll (siehe firmware/dumper/src/main.c): Befehl als Textzeile, jede Antwort endet mit
// einer Zeile "OK ..." oder "ERR ...". Binärdaten kommen nach "DATA <n>" als genau n Bytes.

const USB_VENDOR = 0x2e8a;
const USB_PRODUCT = 0x000a;
const LINE_TIMEOUT_MS = 5000;
const DATA_TIMEOUT_MS = 15000; // längste Pause innerhalb eines Datenblocks

// ---------- Brücke zur Android-App ----------

export const native = () => window.RetroBaseUsb || null;
export const inAndroidApp = () => !!native();
export const appVersion = () => (native()?.version ? ` (App ${native().version()})` : '');

// Ereignisse der Hülle: attached, detached, open, data, closed
const nativeHub = {
  listeners: { attached: new Set(), detached: new Set() },
  onOpen: null,
  onData: null,
  onClose: null,
  emit(type, value) {
    if (type === 'data') nativeHub.onData?.(base64ToBytes(value));
    else if (type === 'open') nativeHub.onOpen?.(value);
    else if (type === 'closed' || type === 'detached') {
      const close = nativeHub.onClose;
      nativeHub.onClose = null;
      close?.();
      if (type === 'detached') nativeHub.listeners.detached.forEach((fn) => fn());
    } else nativeHub.listeners[type]?.forEach((fn) => fn());
  },
};
if (native()) window.__rbUsb = nativeHub;

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

class NativeTransport {
  async open(onData, onClose) {
    const err = await new Promise((resolve) => {
      nativeHub.onOpen = (v) => {
        nativeHub.onOpen = null;
        resolve(v);
      };
      native().open();
    });
    if (err) throw new Error(err);
    nativeHub.onData = onData;
    nativeHub.onClose = onClose;
  }

  async write(bytes) {
    const err = native().write(bytesToBase64(bytes));
    if (err) throw new Error(err);
  }

  async close() {
    nativeHub.onData = null;
    nativeHub.onClose = null;
    native().close();
  }
}

// Ruft fn auf, sobald ein schon freigegebener Modul-Leser angesteckt wird.
export function onReaderPlugged(fn) {
  if (native()) {
    nativeHub.listeners.attached.add(fn);
    return;
  }
  navigator.usb?.addEventListener?.('connect', (e) => {
    if (e.device?.vendorId === USB_VENDOR) fn();
  });
  navigator.serial?.addEventListener?.('connect', () => fn());
}

export function isSupported() {
  return !!(native() || navigator.serial || navigator.usb);
}

function preferUsb() {
  return !!navigator.usb && (/Android/i.test(navigator.userAgent) || !navigator.serial);
}

// ---------- Transporte: liefern Byte-Blöcke über onData, schreiben Bytes ----------

class SerialTransport {
  constructor(port) {
    this.port = port;
    this.reader = null;
    this.closed = false;
  }

  static async request() {
    const port = await navigator.serial.requestPort({ filters: [{ usbVendorId: USB_VENDOR, usbProductId: USB_PRODUCT }] });
    return new SerialTransport(port);
  }

  async open(onData, onClose) {
    await this.port.open({ baudRate: 115200, bufferSize: 65536 });
    try {
      await this.port.setSignals?.({ dataTerminalReady: true });
    } catch {
      /* nicht jedes Gerät kennt Steuerleitungen */
    }
    this.reader = this.port.readable.getReader();
    (async () => {
      try {
        for (;;) {
          const { value, done } = await this.reader.read();
          if (done) break;
          if (value?.length) onData(value);
        }
      } catch (err) {
        if (!this.closed) console.warn('Modul-Leser: Lesefehler', err);
      } finally {
        if (!this.closed) onClose();
      }
    })();
  }

  async write(bytes) {
    const writer = this.port.writable.getWriter();
    try {
      await writer.write(bytes);
    } finally {
      writer.releaseLock();
    }
  }

  async close() {
    this.closed = true;
    try {
      await this.reader?.cancel();
    } catch {
      /* schon zu */
    }
    try {
      this.reader?.releaseLock();
      await this.port.close();
    } catch {
      /* schon zu */
    }
  }
}

class UsbTransport {
  constructor(device) {
    this.device = device;
    this.closed = false;
  }

  static async request() {
    const device = await navigator.usb.requestDevice({ filters: [{ vendorId: USB_VENDOR, productId: USB_PRODUCT }, { vendorId: USB_VENDOR }] });
    return new UsbTransport(device);
  }

  async open(onData, onClose) {
    const d = this.device;
    if (!d.opened) await d.open();
    if (!d.configuration) await d.selectConfiguration(1);
    // Ab Firmware 1.2 gibt es eine eigene WebUSB-Schnittstelle (Klasse 0xFF), die keine andere App
    // belegen kann. Ältere Firmware hat nur die serielle Schnittstelle (CDC, Klasse 0x0A).
    const bulk = (alt) => {
      let epIn, epOut;
      for (const ep of alt.endpoints) {
        if (ep.type !== 'bulk') continue;
        if (ep.direction === 'in') epIn = ep.endpointNumber;
        else epOut = ep.endpointNumber;
      }
      return epIn && epOut ? { epIn, epOut } : null;
    };
    let control = null;
    let vendor = null;
    let cdc = null;
    for (const itf of d.configuration.interfaces) {
      const alt = itf.alternates[0];
      if (alt.interfaceClass === 0x02) control = itf.interfaceNumber;
      if (alt.interfaceClass === 0xff && bulk(alt)) vendor = { itf: itf.interfaceNumber, ...bulk(alt) };
      if (alt.interfaceClass === 0x0a && bulk(alt)) cdc = { itf: itf.interfaceNumber, ...bulk(alt) };
    }
    const use = vendor || cdc;
    if (!use) throw new Error('Unbekanntes USB-Gerät');
    this.epIn = use.epIn;
    this.epOut = use.epOut;
    try {
      await d.claimInterface(use.itf);
    } catch (err) {
      throw new Error(
        vendor
          ? 'Der Modul-Leser ist gerade von einer anderen App belegt. Pico einmal ab- und wieder anstecken.'
          : 'Der Modul-Leser ist gerade von einer anderen App belegt (z. B. einer Terminal-App). Diese App schließen, ' +
            'den Pico ab- und wieder anstecken. Dauerhaft hilft die neue Firmware (ab 1.2).'
      );
    }
    if (!vendor && control !== null) {
      try {
        await d.claimInterface(control);
        // SET_LINE_CODING (115200 8N1) und SET_CONTROL_LINE_STATE (DTR an), wie ein Terminal
        const coding = new Uint8Array([0x00, 0xc2, 0x01, 0x00, 0x00, 0x00, 0x08]);
        await d.controlTransferOut({ requestType: 'class', recipient: 'interface', request: 0x20, value: 0, index: control }, coding);
        await d.controlTransferOut({ requestType: 'class', recipient: 'interface', request: 0x22, value: 0x01, index: control });
      } catch (err) {
        console.warn('Modul-Leser: Steuerleitungen nicht gesetzt', err);
      }
    }
    (async () => {
      try {
        while (!this.closed) {
          const res = await d.transferIn(this.epIn, 4096);
          if (res.data?.byteLength) onData(new Uint8Array(res.data.buffer, res.data.byteOffset, res.data.byteLength));
        }
      } catch (err) {
        if (!this.closed) console.warn('Modul-Leser: Lesefehler', err);
      } finally {
        if (!this.closed) onClose();
      }
    })();
  }

  async write(bytes) {
    // In 4-KB-Blöcken, manche Android-Geräte mögen keine sehr großen Transfers
    for (let i = 0; i < bytes.length; i += 4096) {
      await this.device.transferOut(this.epOut, bytes.subarray(i, i + 4096));
    }
  }

  async close() {
    this.closed = true;
    try {
      await this.device.close();
    } catch {
      /* schon zu */
    }
  }
}

// ---------- Byte-Puffer mit Warten auf Zeilen und Datenblöcke ----------

class Inbox {
  constructor() {
    this.chunks = [];
    this.length = 0;
    this.waiter = null;
    this.closed = false;
  }

  push(bytes) {
    this.chunks.push(bytes.slice());
    this.length += bytes.length;
    this.wake();
  }

  close() {
    this.closed = true;
    this.wake();
  }

  wake() {
    const w = this.waiter;
    this.waiter = null;
    w?.();
  }

  wait(timeoutMs) {
    if (this.closed) return Promise.reject(new Error('Verbindung zum Modul-Leser getrennt'));
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        this.waiter = null;
        reject(new Error('Keine Antwort vom Modul-Leser'));
      }, timeoutMs);
      this.waiter = () => {
        clearTimeout(t);
        if (this.closed) reject(new Error('Verbindung zum Modul-Leser getrennt'));
        else resolve();
      };
    });
  }

  // n Bytes vorne herausnehmen (n <= length)
  take(n) {
    const out = new Uint8Array(n);
    let o = 0;
    while (o < n) {
      const c = this.chunks[0];
      const k = Math.min(c.length, n - o);
      out.set(c.subarray(0, k), o);
      o += k;
      if (k === c.length) this.chunks.shift();
      else this.chunks[0] = c.subarray(k);
    }
    this.length -= n;
    return out;
  }

  indexOfNewline() {
    let base = 0;
    for (const c of this.chunks) {
      const i = c.indexOf(10);
      if (i >= 0) return base + i;
      base += c.length;
    }
    return -1;
  }

  async readLine(timeoutMs = LINE_TIMEOUT_MS) {
    for (;;) {
      const i = this.indexOfNewline();
      if (i >= 0) {
        const bytes = this.take(i + 1);
        return new TextDecoder().decode(bytes).replace(/\r?\n$/, '');
      }
      await this.wait(timeoutMs);
    }
  }

  async readBytes(n, onProgress) {
    const out = new Uint8Array(n);
    let o = 0;
    while (o < n) {
      if (this.length === 0) await this.wait(DATA_TIMEOUT_MS);
      const k = Math.min(this.length, n - o);
      out.set(this.take(k), o);
      o += k;
      onProgress?.(o, n);
    }
    return out;
  }

  clear() {
    this.chunks = [];
    this.length = 0;
  }
}

// ---------- CRC-32 (wie in der Firmware) ----------

let crcTable = null;
export function crc32(bytes) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[i] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function parseFields(text) {
  const out = {};
  for (const part of text.split(/\s+/)) {
    const [k, v] = part.split('=');
    if (v !== undefined) out[k] = v;
  }
  return out;
}

// ---------- Verbindung zum Modul-Leser ----------

export class CartReader {
  constructor(transport) {
    this.transport = transport;
    this.inbox = new Inbox();
    this.busy = Promise.resolve();
    this.onDisconnect = null;
  }

  // Öffnet die Geräteauswahl des Browsers. Muss direkt aus einem Klick heraus aufgerufen werden.
  static async connect() {
    if (!isSupported()) throw new Error('Dieser Browser kann nicht auf USB-Geräte zugreifen. Bitte Chrome verwenden.');
    if (native()) {
      if (!native().present()) throw new Error('Kein Modul-Leser angesteckt.');
      return CartReader.attach(new NativeTransport());
    }
    const transport = preferUsb() ? await UsbTransport.request() : await SerialTransport.request();
    return CartReader.attach(transport);
  }

  // Verbindet ohne Nachfrage mit einem Modul-Leser, den der Nutzer schon einmal freigegeben hat.
  // Gibt null zurück, wenn keiner angesteckt ist. Chrome merkt sich die Freigabe dauerhaft,
  // weil die Firmware eine eindeutige Seriennummer meldet.
  static async reconnect() {
    if (native()) return native().present() ? CartReader.attach(new NativeTransport()) : null;
    if (preferUsb()) {
      const devices = await navigator.usb.getDevices();
      const device = devices.find((d) => d.vendorId === USB_VENDOR && d.productId === USB_PRODUCT);
      return device ? CartReader.attach(new UsbTransport(device)) : null;
    }
    if (navigator.serial) {
      const ports = await navigator.serial.getPorts();
      const port = ports.find((p) => {
        const info = p.getInfo?.() || {};
        return info.usbVendorId === USB_VENDOR && info.usbProductId === USB_PRODUCT;
      });
      return port ? CartReader.attach(new SerialTransport(port)) : null;
    }
    return null;
  }

  static async attach(transport) {
    const reader = new CartReader(transport);
    await transport.open(
      (bytes) => reader.inbox.push(bytes),
      () => {
        reader.inbox.close();
        reader.onDisconnect?.();
      }
    );
    try {
      // Reste aus einer früheren Sitzung verwerfen und prüfen, ob die Firmware antwortet
      await new Promise((r) => setTimeout(r, 150));
      reader.inbox.clear();
      const version = await reader.version();
      if (!version) throw new Error('Das Gerät antwortet nicht wie ein RetroBase-Modul-Leser');
      reader.firmware = version;
    } catch (err) {
      await transport.close().catch(() => {});
      throw err;
    }
    return reader;
  }

  async close() {
    await this.transport.close();
  }

  // Befehle nacheinander ausführen, nie zwei gleichzeitig
  exclusive(fn) {
    const run = this.busy.then(fn, fn);
    this.busy = run.catch(() => {});
    return run;
  }

  async send(line) {
    await this.transport.write(new TextEncoder().encode(line + '\n'));
  }

  // Liest Zeilen bis zur Schlusszeile. Gibt { ok, text, lines } zurück.
  async finish() {
    const lines = [];
    for (;;) {
      const line = await this.inbox.readLine();
      if (line.startsWith('OK')) return { ok: true, text: line.slice(2).trim(), lines };
      if (line.startsWith('ERR')) return { ok: false, text: line.slice(3).trim(), lines };
      lines.push(line);
    }
  }

  command(line) {
    return this.exclusive(async () => {
      await this.send(line);
      return this.finish();
    });
  }

  async version() {
    const res = await this.command('VERSION');
    return res.ok && res.text.startsWith('RETROBASE-DUMPER') ? res.text.replace('RETROBASE-DUMPER', '').trim() : null;
  }

  async info() {
    const res = await this.command('INFO');
    if (!res.ok) throw new Error(res.text);
    return JSON.parse(res.text);
  }

  // Wiring-Test der Firmware, als Textzeilen (für die Anzeige)
  async test() {
    const res = await this.command('TEST');
    return { ok: res.ok, lines: [...res.lines, (res.ok ? 'OK ' : 'ERR ') + res.text] };
  }

  readRom(onProgress) {
    return this.readBlock('ROM', onProgress);
  }

  readRam(onProgress) {
    return this.readBlock('RAM', onProgress);
  }

  readBlock(cmd, onProgress) {
    return this.exclusive(async () => {
      await this.send(cmd);
      const head = await this.inbox.readLine();
      if (head.startsWith('ERR')) throw new Error(head.slice(3).trim());
      const m = /^DATA (\d+)$/.exec(head);
      if (!m) throw new Error('Unerwartete Antwort: ' + head);
      const bytes = await this.inbox.readBytes(Number(m[1]), onProgress);
      const end = await this.finish();
      if (!end.ok) throw new Error(end.text);
      const fields = parseFields(end.text);
      if (fields.crc32 && parseInt(fields.crc32, 16) !== crc32(bytes)) {
        throw new Error('Übertragungsfehler (Prüfsumme falsch). Bitte nochmal versuchen.');
      }
      return { bytes, checksumOk: fields.checksum ? fields.checksum === 'ok' : null };
    });
  }

  writeRam(bytes, onProgress) {
    return this.exclusive(async () => {
      await this.send(`WRITERAM ${bytes.length}`);
      const head = await this.inbox.readLine();
      if (head.startsWith('ERR')) throw new Error(head.slice(3).trim());
      if (head !== 'READY') throw new Error('Unerwartete Antwort: ' + head);
      for (let i = 0; i < bytes.length; i += 1024) {
        await this.transport.write(bytes.subarray(i, i + 1024));
        onProgress?.(Math.min(i + 1024, bytes.length), bytes.length);
      }
      const end = await this.finish();
      if (!end.ok) throw new Error(end.text);
      const fields = parseFields(end.text);
      if (fields.crc32 && parseInt(fields.crc32, 16) !== crc32(bytes)) {
        throw new Error('Übertragungsfehler beim Schreiben. Spielstand auf dem Modul bitte prüfen.');
      }
    });
  }
}
