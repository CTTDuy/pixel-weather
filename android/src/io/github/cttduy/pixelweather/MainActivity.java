package io.github.cttduy.pixelweather;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

/** Mở index.html nằm sẵn trong app. Không quyền nào ngoài mạng, không định vị. */
public class MainActivity extends Activity {
    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.night));
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if ("https".equals(r.getUrl().getScheme())) openOutside(r.getUrl());
                return true; // trong app chỉ có đúng một trang
            }
        });
        // Trang mở liên kết bằng target=_blank: không có cửa sổ mới thì WebView chuyển về hàm trên.
        s.setSupportMultipleWindows(false);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.night));
        root.addView(web);
        root.setOnApplyWindowInsetsListener((v, in) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            }
            return v.onApplyWindowInsets(in);
        });
        if (Build.VERSION.SDK_INT < 30) root.setFitsSystemWindows(true);
        setContentView(root);
        web.loadUrl("file:///android_asset/index.html");
    }

    private void openOutside(Uri u) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { /* máy không có trình duyệt */ }
    }

    /** Đang mở bảng tuần hay bảng chọn thành phố thì đóng bảng (như phím Esc), không thì thoát app. */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(() => { const on = !document.getElementById('pk').hidden || pixelWeather.sheet() > 0;"
            + " if (on) document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));"
            + " return on; })()", on -> { if (!"true".equals(on)) super.onBackPressed(); });
    }

    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
