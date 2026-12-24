package de.retrobase.app;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbEndpoint;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbManager;
import android.os.Build;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

/**
 * USB-Brücke für js/cartreader.js (NativeTransport). Die WebView kennt kein WebUSB, deshalb spricht
 * die Hülle den Modul-Leser über Android selbst an und reicht die Bytes als Base64 weiter.
 *
 * JavaScript ruft: present(), open(), write(base64), close().
 * Die Hülle meldet über window.__rbUsb.emit(typ, wert): attached, detached, open (Fehlertext oder ""),
 * data (Base64), closed.
 */
public class UsbBridge {
    static final int VENDOR_ID = 0x2E8A;
    static final int PRODUCT_ID = 0x000A;
    private static final String ACTION_PERMISSION = "de.retrobase.app.USB_PERMISSION";
    private static final int CHUNK = 4096;

    private final Context context;
    private final WebView web;
    private final UsbManager manager;

    private UsbDeviceConnection conn;
    private UsbInterface claimed;
    private UsbInterface claimedControl;
    private UsbEndpoint epIn;
    private UsbEndpoint epOut;
    private Thread reader;
    private volatile boolean running;
    private final boolean sharedMemory;

    private final BroadcastReceiver systemReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent intent) {
            UsbDevice d = intent.getParcelableExtra(UsbManager.EXTRA_DEVICE);
            if (!isReader(d)) return;
            if (UsbManager.ACTION_USB_DEVICE_DETACHED.equals(intent.getAction())) {
                closeConnection(true);
                emit("detached", null);
            } else {
                emit("attached", null);
            }
        }
    };

    private final BroadcastReceiver permissionReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent intent) {
            UsbDevice d = findReader();
            if (d != null && manager.hasPermission(d)) emit("open", doOpen(d));
            else emit("open", "Zugriff auf den Modul-Leser wurde nicht erlaubt.");
        }
    };

    UsbBridge(Context context, WebView web, boolean sharedMemory) {
        this.context = context;
        this.sharedMemory = sharedMemory;
        this.web = web;
        this.manager = (UsbManager) context.getSystemService(Context.USB_SERVICE);

        IntentFilter sys = new IntentFilter();
        sys.addAction(UsbManager.ACTION_USB_DEVICE_ATTACHED);
        sys.addAction(UsbManager.ACTION_USB_DEVICE_DETACHED);
        IntentFilter perm = new IntentFilter(ACTION_PERMISSION);
        if (Build.VERSION.SDK_INT >= 33) {
            context.registerReceiver(systemReceiver, sys, Context.RECEIVER_EXPORTED);
            context.registerReceiver(permissionReceiver, perm, Context.RECEIVER_NOT_EXPORTED);
        } else {
            context.registerReceiver(systemReceiver, sys);
            context.registerReceiver(permissionReceiver, perm);
        }
    }

    // Vom Start über den USB-Intent: Seite wissen lassen, dass der Leser da ist
    void onAttached() {
        emit("attached", null);
    }

    void shutdown() {
        closeConnection(false);
        try {
            context.unregisterReceiver(systemReceiver);
            context.unregisterReceiver(permissionReceiver);
        } catch (IllegalArgumentException ignored) {
        }
    }

    private static boolean isReader(UsbDevice d) {
        return d != null && d.getVendorId() == VENDOR_ID && d.getProductId() == PRODUCT_ID;
    }

    private UsbDevice findReader() {
        for (UsbDevice d : manager.getDeviceList().values()) {
            if (isReader(d)) return d;
        }
        return null;
    }

    // ---------- Aufrufe aus JavaScript ----------

    @JavascriptInterface
    public boolean present() {
        return findReader() != null;
    }

    /** "ok", wenn die WebView SharedArrayBuffer für RetroBase freigeben konnte, sonst "unsupported". */
    @JavascriptInterface
    public String isolation() {
        return sharedMemory ? "ok" : "unsupported";
    }

    @JavascriptInterface
    public String version() {
        return BuildConfigInfo.VERSION;
    }

    /** Antwort kommt asynchron als Ereignis "open": "" = verbunden, sonst Fehlertext. */
    @JavascriptInterface
    public void open() {
        UsbDevice d = findReader();
        if (d == null) {
            emit("open", "Kein Modul-Leser angesteckt.");
            return;
        }
        if (manager.hasPermission(d)) {
            emit("open", doOpen(d));
            return;
        }
        int flags = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
        Intent i = new Intent(ACTION_PERMISSION).setPackage(context.getPackageName());
        manager.requestPermission(d, PendingIntent.getBroadcast(context, 0, i, flags));
    }

    /** Schreibt Bytes (Base64). Gibt "" oder einen Fehlertext zurück. */
    @JavascriptInterface
    public String write(String base64) {
        UsbDeviceConnection c = conn;
        UsbEndpoint out = epOut;
        if (c == null || out == null) return "Nicht verbunden";
        byte[] data = Base64.decode(base64, Base64.DEFAULT);
        for (int off = 0; off < data.length; off += CHUNK) {
            int len = Math.min(CHUNK, data.length - off);
            int n = c.bulkTransfer(out, data, off, len, 3000);
            if (n < 0) return "Schreiben zum Modul-Leser fehlgeschlagen";
        }
        return "";
    }

    @JavascriptInterface
    public void close() {
        closeConnection(false);
    }

    // ---------- Verbindung ----------

    private synchronized String doOpen(UsbDevice d) {
        closeConnection(false);
        UsbInterface vendor = null, cdc = null, control = null;
        UsbEndpoint vIn = null, vOut = null, cIn = null, cOut = null;
        for (int k = 0; k < d.getInterfaceCount(); k++) {
            UsbInterface itf = d.getInterface(k);
            UsbEndpoint in = null, out = null;
            for (int e = 0; e < itf.getEndpointCount(); e++) {
                UsbEndpoint ep = itf.getEndpoint(e);
                if (ep.getType() != UsbConstants.USB_ENDPOINT_XFER_BULK) continue;
                if (ep.getDirection() == UsbConstants.USB_DIR_IN) in = ep;
                else out = ep;
            }
            int cls = itf.getInterfaceClass();
            if (cls == UsbConstants.USB_CLASS_COMM) control = itf;
            if (in == null || out == null) continue;
            if (cls == UsbConstants.USB_CLASS_VENDOR_SPEC && vendor == null) {
                vendor = itf;
                vIn = in;
                vOut = out;
            } else if (cls == UsbConstants.USB_CLASS_CDC_DATA && cdc == null) {
                cdc = itf;
                cIn = in;
                cOut = out;
            }
        }
        UsbInterface use = vendor != null ? vendor : cdc;
        if (use == null) return "Unbekanntes USB-Gerät";

        UsbDeviceConnection c = manager.openDevice(d);
        if (c == null) return "Modul-Leser lässt sich nicht öffnen";
        if (!c.claimInterface(use, true)) {
            c.close();
            return "Der Modul-Leser ist gerade von einer anderen App belegt. Pico einmal ab- und wieder anstecken.";
        }
        conn = c;
        claimed = use;
        epIn = vendor != null ? vIn : cIn;
        epOut = vendor != null ? vOut : cOut;

        // Ältere Firmware ohne eigene Schnittstelle: serielle Leitung wie ein Terminal einstellen
        if (vendor == null && control != null && c.claimInterface(control, true)) {
            claimedControl = control;
            byte[] coding = { 0x00, (byte) 0xC2, 0x01, 0x00, 0x00, 0x00, 0x08 }; // 115200 8N1
            int idx = control.getId();
            c.controlTransfer(0x21, 0x20, 0, idx, coding, coding.length, 1000);
            c.controlTransfer(0x21, 0x22, 0x01, idx, null, 0, 1000);
        }

        running = true;
        final UsbDeviceConnection rc = c;
        final UsbEndpoint in = epIn;
        reader = new Thread(() -> readLoop(rc, in), "RetroBaseUsbRead");
        reader.start();
        return "";
    }

    private void readLoop(UsbDeviceConnection c, UsbEndpoint in) {
        byte[] buf = new byte[16384];
        while (running) {
            int n = c.bulkTransfer(in, buf, buf.length, 200);
            if (n > 0) emit("data", Base64.encodeToString(buf, 0, n, Base64.NO_WRAP));
            // n < 0: Zeitüberschreitung ohne Daten; Abstecken meldet der Empfänger für DETACHED
        }
    }

    private synchronized void closeConnection(boolean notify) {
        boolean wasOpen = conn != null;
        running = false;
        Thread t = reader;
        reader = null;
        if (t != null && t != Thread.currentThread()) {
            try {
                t.join(500);
            } catch (InterruptedException ignored) {
            }
        }
        if (conn != null) {
            if (claimed != null) conn.releaseInterface(claimed);
            if (claimedControl != null) conn.releaseInterface(claimedControl);
            conn.close();
        }
        conn = null;
        claimed = null;
        claimedControl = null;
        epIn = null;
        epOut = null;
        if (notify && wasOpen) emit("closed", null);
    }

    // ---------- Ereignisse an die Seite ----------

    private void emit(String type, String value) {
        String arg = value == null ? "null" : "'" + value.replace("\\", "\\\\").replace("'", "\\'") + "'";
        String js = "window.__rbUsb&&window.__rbUsb.emit('" + type + "'," + arg + ")";
        web.post(() -> web.evaluateJavascript(js, null));
    }
}
