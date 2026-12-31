package de.retrobase.tv;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.drawable.BitmapDrawable;
import android.hardware.input.InputManager;
import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.WriterException;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/** Startseite: links die Spiele, rechts die Adresse, unter der das Handy neue schickt. */
public class MainActivity extends Activity implements InputManager.InputDeviceListener {
    private Library library;
    private UploadServer server;
    private LinearLayout list;
    private TextView address, pads;
    private ImageView qr;
    private InputManager inputs;
    private ConnectivityManager network;
    private final ConnectivityManager.NetworkCallback networkChanged = new ConnectivityManager.NetworkCallback() {
        @Override
        public void onLinkPropertiesChanged(Network n, LinkProperties p) {
            runOnUiThread(MainActivity.this::showAddress);
        }

        @Override
        public void onLost(Network n) {
            runOnUiThread(MainActivity.this::showAddress);
        }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        library = new Library(this);
        inputs = getSystemService(InputManager.class);
        network = getSystemService(ConnectivityManager.class);

        LinearLayout root = new LinearLayout(this);
        root.setPadding(Ui.dp(this, 48), Ui.dp(this, 32), Ui.dp(this, 48), Ui.dp(this, 24));

        LinearLayout left = column();
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.wordmark);
        logo.setAdjustViewBounds(true);
        logo.setContentDescription(getString(R.string.app_name));
        left.addView(logo, new LinearLayout.LayoutParams(Ui.dp(this, 260), -2));
        pads = Ui.text(this, "", 13, R.color.muted);
        left.addView(pads, spaced(8, 14));
        list = column();
        ScrollView scroll = new ScrollView(this);
        scroll.addView(list);
        left.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        root.addView(left, new LinearLayout.LayoutParams(0, -1, 3));

        LinearLayout right = column();
        right.setGravity(Gravity.CENTER);
        right.addView(center(Ui.text(this, getString(R.string.send_title), 18, R.color.text)));
        qr = new ImageView(this);
        qr.setContentDescription(getString(R.string.send_title));
        LinearLayout.LayoutParams q = new LinearLayout.LayoutParams(Ui.dp(this, 170), Ui.dp(this, 170));
        q.setMargins(0, Ui.dp(this, 16), 0, Ui.dp(this, 12));
        right.addView(qr, q);
        address = center(Ui.text(this, "", 14, R.color.muted));
        right.addView(address);
        root.addView(right, new LinearLayout.LayoutParams(0, -1, 2));
        setContentView(root);
    }

    private LinearLayout column() {
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        return l;
    }

    private LinearLayout.LayoutParams spaced(int top, int bottom) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.setMargins(0, Ui.dp(this, top), Ui.dp(this, 24), Ui.dp(this, bottom));
        return lp;
    }

    private static TextView center(TextView t) {
        t.setGravity(Gravity.CENTER);
        return t;
    }

    private void showGames(String focus) {
        list.removeAllViews();
        Button first = addEntry(getString(R.string.reaction_test), null);
        first.requestFocus();
        for (File f : library.list()) {
            Button b = addEntry(Library.title(f), f);
            if (f.getName().equals(focus)) b.requestFocus();
        }
    }

    private Button addEntry(String title, File file) {
        Button b = Ui.button(this, title, v -> {
            Intent i = new Intent(this, GameActivity.class);
            if (file != null) i.putExtra(GameActivity.EXTRA_FILE, file.getPath());
            startActivity(i);
        });
        b.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
        if (file != null) {
            b.setOnLongClickListener(v -> {
                new AlertDialog.Builder(this).setTitle(title).setMessage(R.string.delete_question)
                        .setPositiveButton(R.string.delete, (d, w) -> {
                            library.delete(file);
                            showGames(null);
                        }).setNegativeButton(R.string.cancel, null).show();
                return true;
            });
        }
        list.addView(b, spaced(4, 4));
        return b;
    }

    // Läuft im Thread des Servers
    private String receive(String fileName, byte[] rom) {
        String error = library.add(fileName, rom);
        runOnUiThread(() -> {
            if (error == null) showGames(fileName);
            Toast.makeText(this, error == null ? getString(R.string.received, fileName) : error, Toast.LENGTH_LONG).show();
        });
        return error;
    }

    @Override
    protected void onStart() {
        super.onStart();
        showGames(null);
        inputs.registerInputDeviceListener(this, null);
        showPads();
        try {
            server = new UploadServer(this::receive, readPage());
            server.start();
        } catch (IOException e) {
            server = null;
        }
        showAddress();
        // Direkt nach dem Einschalten ist das WLAN oft noch nicht da
        network.registerDefaultNetworkCallback(networkChanged);
    }

    private void showAddress() {
        String url = server == null ? null : server.url();
        qr.setVisibility(url == null ? View.INVISIBLE : View.VISIBLE);
        address.setText(url == null ? getString(R.string.no_network) : getString(R.string.send_text, url));
        if (url != null) qr.setImageDrawable(qrCode(url));
    }

    @Override
    protected void onStop() {
        super.onStop();
        network.unregisterNetworkCallback(networkChanged);
        inputs.unregisterInputDeviceListener(this);
        if (server != null) server.stop();
        server = null;
    }

    private String readPage() throws IOException {
        try (InputStream in = getResources().openRawResource(R.raw.senden)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private BitmapDrawable qrCode(String text) {
        try {
            BitMatrix m = new QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 1, 1);
            int size = m.getWidth();
            int[] px = new int[size * size];
            for (int i = 0; i < px.length; i++) px[i] = m.get(i % size, i / size) ? 0xFF000000 : 0xFFFFFFFF;
            BitmapDrawable d = new BitmapDrawable(getResources(), Bitmap.createBitmap(px, size, size, Bitmap.Config.ARGB_8888));
            d.setFilterBitmap(false);
            return d;
        } catch (WriterException e) {
            return null;
        }
    }

    // ---------- Controller ----------

    private void showPads() {
        String names = Pad.names();
        pads.setText(names.isEmpty() ? getString(R.string.no_pad) : getString(R.string.pad, names));
    }

    @Override
    public void onInputDeviceAdded(int id) {
        showPads();
    }

    @Override
    public void onInputDeviceRemoved(int id) {
        showPads();
    }

    @Override
    public void onInputDeviceChanged(int id) {
        showPads();
    }
}
