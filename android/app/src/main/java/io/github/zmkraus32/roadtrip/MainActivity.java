package io.github.zmkraus32.roadtrip;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Shows the road trip planner full screen and gives it the phone features a page can't reach alone. */
public class MainActivity extends Activity {
    private static final String HOST = "zmkraus32.github.io", PATH = "/road-trip/", PAGE = "https://" + HOST + PATH;
    /** The files that updates to the website can change without a new install. The rest ship in the app. */
    private static final String[] LIVE = {"index.html", "app.js", "style.css"};
    private static final int ASK_LOCATION = 1, PICK_FILE = 2;

    private WebView web;
    private File page;
    private GeolocationPermissions.Callback locationReply;
    private String locationOrigin;
    private ValueCallback<Uri[]> fileReply;
    private final ConnectivityManager.NetworkCallback signal = new ConnectivityManager.NetworkCallback() {
        @Override public void onAvailable(Network n) { runOnUiThread(() -> online(true)); }
        @Override public void onLost(Network n) { runOnUiThread(() -> online(false)); }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        usePendingUpdate();
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.sign));
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.sign));
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        // Keep the page clear of the camera cutout, status bar, gesture bar and keyboard.
        root.setOnApplyWindowInsetsListener((v, in) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            }
            return v.onApplyWindowInsets(in);
        });
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setGeolocationEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.addJavascriptInterface(new Phone(), "RoadApp");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        online(hasSignal());
        getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(signal);
        if (state == null || web.restoreState(state) == null) web.loadUrl(PAGE);
        if (state == null) new Thread(this::fetchUpdate).start();
    }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() {
        getSystemService(ConnectivityManager.class).unregisterNetworkCallback(signal);
        ((ViewGroup) web.getParent()).removeView(web);
        web.destroy();
        super.onDestroy();
    }

    private boolean hasSignal() {
        ConnectivityManager c = getSystemService(ConnectivityManager.class);
        NetworkCapabilities n = c.getNetworkCapabilities(c.getActiveNetwork());
        return n != null && n.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    /** With no signal, show map tiles already looked at, even old ones. */
    private void online(boolean on) {
        if (isDestroyed()) return;
        web.setNetworkAvailable(on);
        web.getSettings().setCacheMode(on ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);
    }

    // ---- The page: open the saved copy at once, and fetch a newer one for next time ----

    private void usePendingUpdate() {
        File next = new File(getFilesDir(), "next"), now = new File(getFilesDir(), "page");
        if (next.isDirectory()) { wipe(now); next.renameTo(now); }
        try {
            // Installing an app update can bring a newer page than the saved one.
            long installed = getPackageManager().getPackageInfo(getPackageName(), 0).lastUpdateTime;
            page = now.isDirectory() && now.lastModified() > installed ? now : null;
        } catch (PackageManager.NameNotFoundException e) { page = null; }
    }

    private void fetchUpdate() {
        File part = new File(getFilesDir(), "part"), next = new File(getFilesDir(), "next");
        wipe(part);
        if (!part.mkdirs()) return;
        try {
            for (String n : LIVE) {
                HttpURLConnection c = (HttpURLConnection) new URL(PAGE + n).openConnection();
                c.setConnectTimeout(10000);
                c.setReadTimeout(20000);
                try {
                    if (c.getResponseCode() != 200 || !HOST.equals(c.getURL().getHost())) return;
                    byte[] got = read(c.getInputStream());
                    int size = c.getContentLength();
                    if (got.length < 500 || size > 0 && size != got.length) return;
                    if (n.equals("index.html") && !new String(got, StandardCharsets.UTF_8).trim().endsWith("</html>")) return;
                    try (OutputStream o = new FileOutputStream(new File(part, n))) { o.write(got); }
                } finally { c.disconnect(); }
            }
            wipe(next);
            part.renameTo(next);
        } catch (IOException ignored) { }
    }

    private static void wipe(File dir) {
        File[] all = dir.listFiles();
        if (all != null) for (File f : all) f.delete();
        dir.delete();
    }

    private static byte[] read(InputStream in) throws IOException {
        try (InputStream i = in; ByteArrayOutputStream o = new ByteArrayOutputStream()) {
            byte[] b = new byte[16384];
            for (int n; (n = i.read(b)) > 0; ) o.write(b, 0, n);
            return o.toByteArray();
        }
    }

    private static String type(String n) {
        String e = n.substring(n.lastIndexOf('.') + 1);
        switch (e) {
            case "html": return "text/html";
            case "js": return "text/javascript";
            case "css": return "text/css";
            case "svg": return "image/svg+xml";
            case "png": return "image/png";
            case "woff2": return "font/woff2";
            default: return "application/json";
        }
    }

    private static boolean ours(Uri u) {
        return "https".equals(u.getScheme()) && HOST.equals(u.getHost()) && u.getPath() != null && u.getPath().startsWith(PATH);
    }

    private class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            if (ours(r.getUrl())) return false;
            if (r.isForMainFrame()) openOutside(r.getUrl());
            return true;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            if (!ours(r.getUrl())) return null;
            String n = r.getUrl().getPath().substring(PATH.length());
            if (n.isEmpty()) n = "index.html";
            if (n.contains("..")) return null;
            try {
                boolean live = false;
                for (String l : LIVE) live |= l.equals(n);
                InputStream in = live && page != null ? new FileInputStream(new File(page, n)) : getAssets().open("site/" + n);
                String t = type(n);
                return new WebResourceResponse(t, t.startsWith("image/png") || t.startsWith("font") ? null : "utf-8", in);
            } catch (IOException e) { return null; }
        }

        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { recreate(); return true; }
    }

    // ---- Phone features ----

    /** Back closes a menu or returns to the Route tab first, then leaves the app. */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("!!(window.roadBack&&roadBack())", r -> { if (!"true".equals(r)) moveTaskToBack(true); });
    }

    private void openOutside(Uri uri) {
        String scheme = uri.getScheme();
        if (!"https".equals(scheme) && !"http".equals(scheme)) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException e) { toast("No app can open that link"); }
    }

    private void toast(String t) { runOnUiThread(() -> Toast.makeText(this, t, Toast.LENGTH_LONG).show()); }

    private class Chrome extends WebChromeClient {
        @Override
        public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback reply) {
            Uri o = Uri.parse(origin);
            if (!"https".equals(o.getScheme()) || !HOST.equals(o.getHost())) { reply.invoke(origin, false, false); return; }
            if (canLocate()) { reply.invoke(origin, true, false); return; }
            locationReply = reply;
            locationOrigin = origin;
            requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, ASK_LOCATION);
        }

        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> reply, FileChooserParams p) {
            if (fileReply != null) fileReply.onReceiveValue(null);
            fileReply = reply;
            try {
                String[] want = p.getAcceptTypes();
                boolean photos = want.length > 0 && want[0].startsWith("image/");
                startActivityForResult(new Intent(photos ? Intent.ACTION_GET_CONTENT : Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(photos ? "image/*" : "*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, photos), PICK_FILE);
            } catch (ActivityNotFoundException e) { fileReply = null; return false; }
            return true;
        }
    }

    private boolean canLocate() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        super.onRequestPermissionsResult(code, names, results);
        if (code == ASK_LOCATION && locationReply != null) { locationReply.invoke(locationOrigin, canLocate(), false); locationReply = null; }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == PICK_FILE && fileReply != null) {
            Uri[] got = null;
            if (result == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    got = new Uri[data.getClipData().getItemCount()];
                    for (int i = 0; i < got.length; i++) got[i] = data.getClipData().getItemAt(i).getUri();
                } else if (data.getData() != null) got = new Uri[]{data.getData()};
            }
            fileReply.onReceiveValue(got);
            fileReply = null;
        }
    }

    /** What the page may ask of the phone. */
    private class Phone {
        @JavascriptInterface
        public void share(String title, String url) {
            if (url == null || !url.startsWith(PAGE)) return;
            Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, title).putExtra(Intent.EXTRA_TEXT, url);
            runOnUiThread(() -> startActivity(Intent.createChooser(i, null)));
        }

        private OutputStream backup;
        private boolean bad;

        /** A backup with photos is large, so the page sends it in parts. */
        @JavascriptInterface
        public synchronized void saveStart(String name) {
            bad = true;
            if (name == null || !name.matches("road-trip-[0-9-]{10}\\.json")) return;
            ContentValues v = new ContentValues();
            v.put(MediaStore.Downloads.DISPLAY_NAME, name);
            v.put(MediaStore.Downloads.MIME_TYPE, "application/json");
            try {
                Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                backup = u == null ? null : getContentResolver().openOutputStream(u);
                bad = backup == null;
            } catch (IOException | IllegalStateException ignored) { }
        }

        @JavascriptInterface
        public synchronized void savePart(String text) {
            if (bad) return;
            try { backup.write(text.getBytes(StandardCharsets.UTF_8)); } catch (IOException e) { bad = true; }
        }

        @JavascriptInterface
        public synchronized void saveEnd() {
            try { if (backup != null) backup.close(); } catch (IOException e) { bad = true; }
            backup = null;
            toast(bad ? "Couldn't save the backup" : "Backup saved to Downloads");
        }
    }
}
