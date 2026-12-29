package app.sunsetcircuit.race;

import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

/** The window the game runs in: the whole screen, and it stays lit. */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        // The back gesture pauses a race. Anywhere else it leaves the game, as in any app.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView page = page();
                if (page == null) {
                    moveTaskToBack(true);
                    return;
                }
                page.evaluateJavascript("Boolean(window.pauseRace && window.pauseRace())", (paused) -> {
                    if (!"true".equals(paused)) moveTaskToBack(true);
                });
            }
        });
    }

    /** Android shows its bars again after a swipe or another app, so hide them each time the game is back in front. */
    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (!hasFocus) return;
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.systemBars());
    }

    // Behind another app the page counts as hidden: the race pauses and the sound stops (see App.tsx).
    @Override
    public void onPause() {
        if (page() != null) page().onPause();
        super.onPause();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (page() != null) page().onResume();
    }

    private WebView page() {
        return bridge == null ? null : bridge.getWebView();
    }
}
