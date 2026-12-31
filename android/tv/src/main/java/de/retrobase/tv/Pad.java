package de.retrobase.tv;

import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;

/** Übersetzt Controller, Fernbedienung und Tastatur in die Tasten des Emulators. */
final class Pad {
    private static final float THRESHOLD = 0.5f;
    static final int DIRECTIONS = Engine.UP | Engine.DOWN | Engine.LEFT | Engine.RIGHT;

    private Pad() {}

    static boolean isGamepad(InputDevice d) {
        return d != null && !d.isVirtual() && (d.getSources() & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD;
    }

    /** Belegung wie in der Web-App: untere Taste = A, rechte oder linke Taste = B. 0 = keine Spieltaste. */
    static int key(KeyEvent e) {
        switch (e.getKeyCode()) {
            case KeyEvent.KEYCODE_DPAD_UP: return Engine.UP;
            case KeyEvent.KEYCODE_DPAD_DOWN: return Engine.DOWN;
            case KeyEvent.KEYCODE_DPAD_LEFT: return Engine.LEFT;
            case KeyEvent.KEYCODE_DPAD_RIGHT: return Engine.RIGHT;
            case KeyEvent.KEYCODE_BUTTON_A:
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_X: return Engine.A;
            case KeyEvent.KEYCODE_BUTTON_B:
            case KeyEvent.KEYCODE_BUTTON_X:
            case KeyEvent.KEYCODE_Z: return Engine.B;
            case KeyEvent.KEYCODE_BUTTON_START:
            case KeyEvent.KEYCODE_ENTER: return Engine.START;
            case KeyEvent.KEYCODE_BUTTON_SELECT:
            case KeyEvent.KEYCODE_SHIFT_LEFT:
            case KeyEvent.KEYCODE_SHIFT_RIGHT: return Engine.SELECT;
            // Manche Controller melden ihre Select-Taste als „Zurück“
            case KeyEvent.KEYCODE_BACK: return isGamepad(e.getDevice()) ? Engine.SELECT : 0;
            default: return 0;
        }
    }

    /** Richtungen aus Steuerkreuz und linkem Stick. */
    static int directions(MotionEvent e) {
        float x = e.getAxisValue(MotionEvent.AXIS_HAT_X);
        float y = e.getAxisValue(MotionEvent.AXIS_HAT_Y);
        if (x == 0 && y == 0) {
            x = e.getAxisValue(MotionEvent.AXIS_X);
            y = e.getAxisValue(MotionEvent.AXIS_Y);
        }
        int keys = 0;
        if (x < -THRESHOLD) keys |= Engine.LEFT;
        if (x > THRESHOLD) keys |= Engine.RIGHT;
        if (y < -THRESHOLD) keys |= Engine.UP;
        if (y > THRESHOLD) keys |= Engine.DOWN;
        return keys;
    }

    /** Namen der verbundenen Controller, leer ohne. */
    static String names() {
        StringBuilder b = new StringBuilder();
        for (int id : InputDevice.getDeviceIds()) {
            InputDevice d = InputDevice.getDevice(id);
            if (!isGamepad(d)) continue;
            if (b.length() > 0) b.append(", ");
            b.append(d.getName());
        }
        return b.toString();
    }
}
