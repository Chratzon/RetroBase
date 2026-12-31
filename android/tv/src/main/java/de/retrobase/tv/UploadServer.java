package de.retrobase.tv;

import java.io.BufferedInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Collections;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Nimmt Spiele vom Handy im selben WLAN an. Läuft nur, solange die Startseite offen ist, und nur unter
 * einer Adresse mit zufälligem Code, den der Fernseher anzeigt.
 */
final class UploadServer {
    interface Listener {
        /** Aus dem Server-Thread. Gibt null oder eine Fehlermeldung zurück. */
        String onGame(String fileName, byte[] rom);
    }

    private static final int PORT = 8765;
    private static final String LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";

    private final Listener listener;
    private final String page;
    private static final String CODE = randomCode(); // gilt, bis die App beendet wird: Die Seite am Handy bleibt so benutzbar
    private ServerSocket socket;

    UploadServer(Listener listener, String page) {
        this.listener = listener;
        this.page = page;
    }

    private static String randomCode() {
        SecureRandom random = new SecureRandom();
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < 6; i++) b.append(LETTERS.charAt(random.nextInt(LETTERS.length())));
        return b.toString();
    }

    void start() throws IOException {
        ServerSocket s = new ServerSocket();
        s.setReuseAddress(true);
        s.bind(new java.net.InetSocketAddress(PORT));
        socket = s;
        // Browser öffnen gern Verbindungen auf Vorrat. Die dürfen die eigentliche Übertragung nicht aufhalten.
        ExecutorService workers = Executors.newFixedThreadPool(8);
        Thread t = new Thread(() -> {
            while (!s.isClosed()) {
                try {
                    Socket c = s.accept();
                    workers.execute(() -> serve(c));
                } catch (IOException ignored) {
                    // beendet oder Verbindung schon wieder weg
                }
            }
            workers.shutdown();
        }, "Empfang");
        t.setDaemon(true);
        t.start();
    }

    private void serve(Socket socket) {
        try (Socket c = socket) {
            c.setSoTimeout(10000);
            handle(c);
        } catch (IOException | RuntimeException ignored) {
            // abgebrochene Verbindung oder unsinnige Anfrage
        }
    }

    void stop() {
        try {
            if (socket != null) socket.close();
        } catch (IOException ignored) {
        }
        socket = null;
    }

    /** Adresse für das Handy oder null ohne Netzwerk. */
    String url() {
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback()) continue;
                for (InetAddress a : Collections.list(n.getInetAddresses())) {
                    if (a instanceof Inet4Address && a.isSiteLocalAddress()) {
                        return "http://" + a.getHostAddress() + ":" + PORT + "/" + CODE;
                    }
                }
            }
        } catch (SocketException ignored) {
        }
        return null;
    }

    private void handle(Socket c) throws IOException {
        InputStream in = new BufferedInputStream(c.getInputStream());
        String[] request = readLine(in).split(" ");
        int length = 0;
        for (String line; !(line = readLine(in)).isEmpty(); ) {
            if (line.toLowerCase(Locale.ROOT).startsWith("content-length:")) {
                length = Integer.parseInt(line.substring(15).trim());
            }
        }
        OutputStream out = c.getOutputStream();
        if (request.length < 2) return;
        String path = request[1];
        if (request[0].equals("GET") && path.equals("/" + CODE)) {
            respond(out, "200 OK", "text/html", page);
        } else if (request[0].equals("POST") && path.startsWith("/" + CODE + "?name=")) {
            if (length <= 0 || length > Library.MAX_SIZE) {
                respond(out, "413 Content Too Large", "text/plain", "Die Datei ist leer oder zu groß");
                return;
            }
            byte[] rom = new byte[length];
            for (int off = 0; off < length; ) {
                int n = in.read(rom, off, length - off);
                if (n < 0) return;
                off += n;
            }
            String name = URLDecoder.decode(path.substring(path.indexOf('=') + 1), "UTF-8");
            String error = listener.onGame(name, rom);
            respond(out, error == null ? "200 OK" : "400 Bad Request", "text/plain", error == null ? "ok" : error);
        } else {
            respond(out, "404 Not Found", "text/plain", "Nicht gefunden");
        }
    }

    private static String readLine(InputStream in) throws IOException {
        StringBuilder b = new StringBuilder();
        for (int ch; (ch = in.read()) != '\n'; ) {
            if (ch < 0 || b.length() > 8192) throw new IOException("Anfrage unvollständig");
            if (ch != '\r') b.append((char) ch);
        }
        return b.toString();
    }

    private static void respond(OutputStream out, String status, String type, String body) throws IOException {
        byte[] data = body.getBytes(StandardCharsets.UTF_8);
        out.write(("HTTP/1.1 " + status + "\r\nContent-Type: " + type + "; charset=utf-8\r\nContent-Length: "
                + data.length + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        out.write(data);
        out.flush();
    }
}
