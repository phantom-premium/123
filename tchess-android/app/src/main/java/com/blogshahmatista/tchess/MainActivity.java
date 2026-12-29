package com.blogshahmatista.tchess;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Сайт в WebView. Шторки (статус-бар и панель навигации) красятся в цвет темы сайта. */
public class MainActivity extends Activity {
    private static final int DARK = Color.parseColor("#100D0A");

    private FrameLayout root;
    private WebView web;
    private LinearLayout offline;
    private TextView offlineText;
    private String startUrl;
    private boolean failed;

    // Следит за темой сайта (<meta name="theme-color">) и сообщает цвет приложению.
    private static final String WATCH_THEME =
        "(function(){if(window.__bars)return;window.__bars=1;"
        + "var m=document.querySelector('meta[name=theme-color]');if(!m)return;"
        + "var send=function(){AndroidBars.setColor(m.getAttribute('content'))};"
        + "new MutationObserver(send).observe(m,{attributes:true});send();})();";

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        startUrl = getString(R.string.app_url);

        root = new FrameLayout(this);
        web = new WebView(this);
        offline = buildOfflineScreen();
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        root.addView(offline, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        setupInsets();
        paintBars(DARK);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // вход и тема хранятся в localStorage
        s.setTextZoom(100);                    // системный размер шрифта не ломает доску
        s.setSupportZoom(false);
        web.setBackgroundColor(DARK);
        web.addJavascriptInterface(new Bars(), "AndroidBars");
        web.setWebChromeClient(new WebChromeClient()); // нужен для confirm() и alert()
        web.setWebViewClient(new Client());

        if (state == null || web.restoreState(state) == null) web.loadUrl(startUrl);
    }

    /** Отступы под шторки, вырез камеры и клавиатуру. */
    private void setupInsets() {
        if (Build.VERSION.SDK_INT < 30) return; // на старых версиях это делает система
        getWindow().setDecorFitsSystemWindows(false);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            Insets i = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsets.CONSUMED;
        });
    }

    @SuppressWarnings("deprecation")
    private void paintBars(int color) {
        Window w = getWindow();
        root.setBackgroundColor(color);
        web.setBackgroundColor(color);
        w.setStatusBarColor(color);
        boolean light = Color.luminance(color) > 0.5f; // на светлом фоне нужны тёмные значки
        // до Android 8 значки панели навигации всегда белые, поэтому она остаётся тёмной
        w.setNavigationBarColor(Build.VERSION.SDK_INT >= 26 || !light ? color : Color.BLACK);
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = w.getInsetsController();
            if (c == null) return;
            int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            c.setSystemBarsAppearance(light ? mask : 0, mask);
        } else {
            int flags = 0;
            if (light) flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (light && Build.VERSION.SDK_INT >= 26) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            w.getDecorView().setSystemUiVisibility(flags);
        }
    }

    private final class Bars {
        @JavascriptInterface
        public void setColor(String hex) {
            runOnUiThread(() -> {
                try { paintBars(Color.parseColor(hex)); } catch (RuntimeException ignored) { }
            });
        }
    }

    private final class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if ("https".equals(url.getScheme()) && url.getHost() != null
                    && url.getHost().equalsIgnoreCase(Uri.parse(startUrl).getHost())) return false;
            // t.me и прочие чужие ссылки открываются в своих приложениях
            try { startActivity(new Intent(Intent.ACTION_VIEW, url)); }
            catch (ActivityNotFoundException ignored) { }
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
            failed = false;
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) return;
            failed = true;
            // показываем точную причину, чтобы было понятно, что чинить
            offlineText.setText(getString(R.string.offline) + "\n\n" + error.getDescription()
                    + " (" + error.getErrorCode() + ")\n" + request.getUrl());
            offline.setVisibility(View.VISIBLE);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (failed) return;
            offline.setVisibility(View.GONE);
            view.evaluateJavascript(WATCH_THEME, null);
        }
    }

    private LinearLayout buildOfflineScreen() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(DARK);
        box.setPadding(48, 48, 48, 48);
        offlineText = new TextView(this);
        offlineText.setText(R.string.offline);
        offlineText.setTextColor(Color.WHITE);
        offlineText.setTextSize(16);
        offlineText.setGravity(Gravity.CENTER);
        offlineText.setPadding(0, 0, 0, 48);
        Button retry = new Button(this);
        retry.setText(R.string.retry);
        retry.setOnClickListener(v -> web.loadUrl(startUrl));
        box.addView(offlineText);
        box.addView(retry, new LinearLayout.LayoutParams(-2, -2));
        Button browser = new Button(this);
        browser.setText("Открыть в браузере");
        browser.setOnClickListener(v -> {
            try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(startUrl))); }
            catch (ActivityNotFoundException ignored) { }
        });
        box.addView(browser, new LinearLayout.LayoutParams(-2, -2));
        box.setVisibility(View.GONE);
        return box;
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else moveTaskToBack(true); // сворачиваем, чтобы не потерять партию
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }
}
