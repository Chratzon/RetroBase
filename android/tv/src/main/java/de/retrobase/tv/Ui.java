package de.retrobase.tv;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.view.View;
import android.widget.Button;
import android.widget.TextView;

/** Bausteine im MoReDock-Design. Der Fokus ist immer deutlich in Limette markiert, denn auf dem Fernseher gibt es keinen Zeiger. */
final class Ui {
    private Ui() {}

    static int dp(Context c, int v) {
        return Math.round(v * c.getResources().getDisplayMetrics().density);
    }

    static TextView text(Context c, String s, int sp, int color) {
        TextView t = new TextView(c);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(c.getColor(color));
        return t;
    }

    static Button button(Context c, String label, View.OnClickListener action) {
        Button b = new Button(c);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextSize(18);
        b.setStateListAnimator(null);
        b.setFocusableInTouchMode(true); // damit die Auswahl auch ohne vorherigen Tastendruck sichtbar ist
        StateListDrawable bg = new StateListDrawable();
        bg.addState(new int[] {android.R.attr.state_focused}, box(c, R.color.lime));
        bg.addState(new int[] {}, box(c, R.color.surface));
        b.setBackground(bg);
        b.setTextColor(new ColorStateList(new int[][] {{android.R.attr.state_focused}, {}},
                new int[] {c.getColor(R.color.bg), c.getColor(R.color.text)}));
        b.setPadding(dp(c, 20), dp(c, 10), dp(c, 20), dp(c, 10));
        b.setOnClickListener(action);
        return b;
    }

    private static GradientDrawable box(Context c, int color) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(c.getColor(color));
        d.setCornerRadius(dp(c, 12));
        return d;
    }
}
