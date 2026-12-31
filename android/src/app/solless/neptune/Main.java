package app.solless.neptune;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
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

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/*
 * Neptune for Android. The app's pages are inside the APK and are served at an address that Google
 * keeps free for this. The only thing reached outside is the home server for syncing, if there is one. This class keeps the files, takes PDFs
 * that other apps hand over, puts a Word copy of each novel in Documents/Neptune, and reads aloud with the device's own voices.
 */
public class Main extends Activity {
    static final String HOST = "appassets.androidplatform.net", TAG = "Neptune";
    static final int PICK = 1, SAVE = 2;
    static final String WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    // names from Android 10's MediaStore, which is newer than the library this is compiled against
    static final String FOLDER = "relative_path", PENDING = "is_pending", NAME = "_display_name", TYPE = "mime_type";

    WebView web;
    FrameLayout root;
    Shelf shelf;
    SharedPreferences copies; // novel id -> its Word copy in Documents/Neptune
    ValueCallback<Uri[]> chosen;
    boolean full;
    TextToSpeech speaker;
    volatile boolean speaks;
    final List<String[]> incoming = new ArrayList<String[]>(); // id, name, type
    int incomingCount;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        int deep = Color.parseColor("#040a18");
        getWindow().setStatusBarColor(deep);
        getWindow().setNavigationBarColor(deep);
        shelf = new Shelf(getFilesDir());
        copies = getSharedPreferences("copies", MODE_PRIVATE);
        Shelf.drop(new File(getCacheDir(), "in"));
        Shelf.drop(new File(getCacheDir(), "net"));
        speaker = new TextToSpeech(this, new TextToSpeech.OnInitListener() {
            public void onInit(int s) { if (s == TextToSpeech.SUCCESS) { speaks = true; speaker.setOnUtteranceProgressListener(said); js("window.neptuneVoices && neptuneVoices()"); } }
        });
        root = new FrameLayout(this);
        root.setBackgroundColor(deep);
        // Android 15 draws every app under the bars and the keyboard: keep the page clear of them
        if (Build.VERSION.SDK_INT >= 35) root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            public WindowInsets onApplyWindowInsets(View v, WindowInsets in) {
                v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
                return in.consumeSystemWindowInsets();
            }
        });
        setContentView(root);
        openPage();
        if (saved == null) takeIntent(getIntent());
    }

    void openPage() {
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#040a18"));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setTextZoom(100); // the page is laid out for its own letter sizes
        web.addJavascriptInterface(new Bridge(), "NeptuneAndroid");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (chosen != null) chosen.onReceiveValue(null);
                chosen = cb;
                boolean pdf = false, any = false;
                for (String t : params.getAcceptTypes()) { pdf |= t.contains("pdf"); any |= t.equals("*/*"); }
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*"); // a PDF, a zipped Scrivener backup, or a snapshot
                if (!any) i.putExtra(Intent.EXTRA_MIME_TYPES, pdf ? new String[]{"application/pdf"} : new String[]{"application/zip", "application/x-zip-compressed", "application/octet-stream"});
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(i, PICK); } catch (Exception e) { chosen = null; return false; }
                return true;
            }
        });
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        web.loadUrl("https://" + HOST + "/index.html");
    }

    class Client extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            if (!HOST.equals(req.getUrl().getHost())) return answer(403, "text/plain", new ByteArrayInputStream(new byte[0]));
            try { return serve(req.getUrl().getPath()); }
            catch (IOException e) { return answer(404, "text/plain", new ByteArrayInputStream(new byte[0])); }
        }
        @Override @SuppressWarnings("deprecation") public boolean shouldOverrideUrlLoading(WebView v, String url) { return !HOST.equals(Uri.parse(url).getHost()); }
        /* Android stopped the page, usually because memory ran out: open it again (what was written is on disk) */
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            if (v != web) return true;
            root.removeView(web);
            web.destroy();
            openPage();
            return true;
        }
    }

    WebResourceResponse serve(String path) throws IOException {
        if (path == null) throw new IOException("no path");
        if (path.equals("/_data/")) return answer(200, "application/json", Shelf.text(new JSONArray(shelf.list()).toString()));
        if (path.startsWith("/_data/")) {
            String name = path.substring(7);
            if (name.matches("[^/]*/(scenes|days|base)")) return answer(200, "application/json", shelf.folder(name.substring(0, name.indexOf('/')), name.substring(name.indexOf('/') + 1)));
            if (name.equals("warp/")) return answer(200, "application/json", Shelf.text(shelf.warps()));
            File f = shelf.path(name);
            if (f == null) throw new IOException("bad name");
            return answer(200, kind(name), new FileInputStream(f));
        }
        if (path.matches("/_net/\\d{1,9}")) return answer(200, "application/octet-stream", new FileInputStream(new File(getCacheDir(), "net/" + path.substring(6) + ".in")));
        if (path.startsWith("/_in/")) {
            if (!path.substring(5).matches("\\d{1,9}")) throw new IOException("bad name");
            return answer(200, "application/octet-stream", new FileInputStream(new File(getCacheDir(), "in/" + path.substring(5))));
        }
        if (path.contains("..")) throw new IOException("bad name");
        return answer(200, kind(path), getAssets().open("web" + (path.equals("/") ? "/index.html" : path)));
    }

    static WebResourceResponse answer(int code, String type, InputStream in) {
        Map<String, String> h = new HashMap<String, String>();
        h.put("Cache-Control", "no-store");
        h.put("X-Content-Type-Options", "nosniff");
        h.put("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; media-src 'self' blob:; frame-src 'none'; base-uri 'none'; form-action 'none'");
        boolean text = type.startsWith("text/") || type.equals("application/json");
        return new WebResourceResponse(type, text ? "utf-8" : null, code, code == 200 ? "OK" : code == 403 ? "Forbidden" : "Not found", h, in);
    }

    static String kind(String p) {
        String e = p.substring(p.lastIndexOf('.') + 1);
        if (e.equals("html") || e.equals("css")) return "text/" + e;
        if (e.equals("js")) return "text/javascript";
        if (e.equals("json")) return "application/json";
        if (e.equals("pdf")) return "application/pdf";
        if (e.equals("png") || e.equals("webp")) return "image/" + e;
        if (e.equals("jpg")) return "image/jpeg";
        if (e.equals("woff2") || e.equals("ttf")) return "font/" + e;
        return e.equals("txt") ? "text/plain" : "application/octet-stream";
    }

    void js(final String s) { runOnUiThread(new Runnable() { public void run() { if (web != null) web.evaluateJavascript(s, null); } }); }

    // ---- what the page can ask for; it calls these from a thread of its own, one at a time

    class Bridge {
        Shelf.Writing w;
        String copyId, copyFolder, copyName;

        @JavascriptInterface public boolean write(String name, String text) {
            try { shelf.write(name, text); return true; } catch (IOException e) { Log.w(TAG, e); return false; }
        }
        @JavascriptInterface public boolean begin(String name) {
            if (name.matches("_net/\\d{1,9}")) return start(new File(getCacheDir(), "net/" + name.substring(5) + ".out"));
            File f = shelf.path(name);
            return f != null && start(f);
        }
        boolean start(File f) {
            if (w != null) w.stop();
            w = null;
            try { w = new Shelf.Writing(f); return true; } catch (IOException e) { Log.w(TAG, e); return false; }
        }
        @JavascriptInterface public boolean more(String b64) {
            if (w == null) return false;
            try { w.out.write(Base64.decode(b64, Base64.DEFAULT)); return true; } catch (Exception e) { Log.w(TAG, e); w.stop(); w = null; return false; }
        }
        @JavascriptInterface public boolean done() {
            if (w == null) return false;
            try { w.done(); return true; } catch (IOException e) { Log.w(TAG, e); w.stop(); return false; } finally { w = null; }
        }
        @JavascriptInterface public void drop(String id) { if (Shelf.ID.matcher(id).matches()) Shelf.drop(new File(shelf.novels, id)); }

        @JavascriptInterface public boolean copyBegin(String id, String title) {
            if (!Shelf.ID.matcher(id).matches()) return false;
            copyId = id;
            copyFolder = "Documents/Neptune/";
            copyName = Shelf.fileName(title, "Novel") + ".docx";
            return start(new File(getCacheDir(), "copy.docx"));
        }
        @JavascriptInterface public boolean copyDone() {
            if (!done()) return false;
            File f = new File(getCacheDir(), "copy.docx");
            try { publish(copyId, copyFolder, copyName, f); return true; }
            catch (Exception e) { Log.w(TAG, e); return false; }
            finally { f.delete(); }
        }
        /* Export: the finished file waits in the cache until a place for it is chosen */
        @JavascriptInterface public boolean exportBegin(String name, String type) {
            exportName = name;
            exportType = type;
            return start(new File(getCacheDir(), "export"));
        }
        @JavascriptInterface public boolean exportDone(final boolean book) {
            if (!done()) return false;
            runOnUiThread(new Runnable() { public void run() {
                try {
                    if (exportType.equals("print")) { print(book); return; }
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(exportType).putExtra(Intent.EXTRA_TITLE, exportName), SAVE);
                } catch (Exception e) { Log.w(TAG, e); js("neptuneExported('bad')"); }
            } });
            return true;
        }
        @JavascriptInterface public boolean hand(String id, String how) {
            String u = copies.getString(id, null);
            if (u == null) return false;
            Uri uri = Uri.parse(u);
            Intent i;
            if (how.equals("share")) {
                i = new Intent(Intent.ACTION_SEND).setType(WORD).putExtra(Intent.EXTRA_STREAM, uri);
                i.setClipData(ClipData.newRawUri(null, uri));
            } else i = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, WORD);
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent c = Intent.createChooser(i, null);
            c.putExtra("android.intent.extra.EXCLUDE_COMPONENTS", new android.os.Parcelable[]{getComponentName()});
            try { startActivity(c); return true; } catch (Exception e) { Log.w(TAG, e); return false; }
        }

        @JavascriptInterface public String incoming() {
            JSONArray a = new JSONArray();
            synchronized (incoming) {
                for (String[] f : incoming) try { a.put(new JSONObject().put("id", f[0]).put("name", f[1]).put("type", f[2])); } catch (Exception ignored) { }
                incoming.clear();
            }
            return a.toString();
        }

        /* a snapshot, also in Documents/Neptune/Time warp: a new file each time, never touched again */
        @JavascriptInterface public boolean warpCopy(String name, String title) {
            File f = name.startsWith("warp/") ? shelf.path(name) : null;
            if (f == null) return false;
            Uri u = null;
            try {
                ContentValues v = new ContentValues();
                v.put(NAME, Shelf.fileName(title, "Novel") + ".neptune");
                v.put(TYPE, "application/octet-stream");
                v.put(FOLDER, "Documents/Neptune/Time warp/");
                v.put(PENDING, 1);
                u = getContentResolver().insert(MediaStore.Files.getContentUri("external_primary"), v);
                if (u == null) return false;
                pour(f, getContentResolver().openOutputStream(u, "w"));
                v = new ContentValues();
                v.put(PENDING, 0);
                getContentResolver().update(u, v, null, null);
                return true;
            } catch (Exception e) {
                Log.w(TAG, e);
                if (u != null) try { getContentResolver().delete(u, null, null); } catch (Exception ignored) { } // only the half one made just now
                return false;
            }
        }

        /* a backup (web/backup.js), put down in pieces before, into Documents/Neptunia backups: a new file each time */
        @JavascriptInterface public boolean backup(String name) {
            File f = new File(getCacheDir(), "net/999999999.out");
            Uri u = null;
            try {
                ContentValues v = new ContentValues();
                v.put(NAME, Shelf.fileName(name, "Neptunia backup") + ".zip");
                v.put(TYPE, "application/zip");
                v.put(FOLDER, "Documents/Neptunia backups/");
                v.put(PENDING, 1);
                u = getContentResolver().insert(MediaStore.Files.getContentUri("external_primary"), v);
                if (u == null) return false;
                pour(f, getContentResolver().openOutputStream(u, "w"));
                v = new ContentValues();
                v.put(PENDING, 0);
                getContentResolver().update(u, v, null, null);
                return true;
            } catch (Exception e) {
                Log.w(TAG, e);
                if (u != null) try { getContentResolver().delete(u, null, null); } catch (Exception ignored) { } // only the half one made just now
                return false;
            } finally { f.delete(); }
        }

        /* a page on the web, in the browser */
        @JavascriptInterface public void web(String url) {
            if (!url.startsWith("https://github.com/")) return;
            try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception e) { Log.w(TAG, e); }
        }

        /* the voices on this device that need no internet: what they read goes nowhere */
        @JavascriptInterface public String voices() {
            JSONArray a = new JSONArray();
            if (speaks) try {
                List<Voice> l = new ArrayList<Voice>(speaker.getVoices());
                Collections.sort(l, new Comparator<Voice>() { public int compare(Voice x, Voice y) { return x.getName().compareTo(y.getName()); } });
                Map<String, Integer> n = new HashMap<String, Integer>();
                for (Voice v : l) {
                    if (v.isNetworkConnectionRequired() || v.getFeatures() != null && v.getFeatures().contains("notInstalled")) continue;
                    String lang = v.getLocale().getDisplayName(Locale.ENGLISH);
                    int k = n.containsKey(lang) ? n.get(lang) + 1 : 1;
                    n.put(lang, k);
                    a.put(new JSONObject().put("id", v.getName()).put("name", lang + ", voice " + k).put("lang", v.getLocale().toLanguageTag()));
                }
            } catch (Exception e) { Log.w(TAG, e); }
            return a.toString();
        }
        @JavascriptInterface public void say(String id, String text, String voice, double rate) {
            if (!id.matches("\\w{1,20}")) return;
            boolean ok = false;
            if (speaks) try {
                for (Voice v : speaker.getVoices()) if (v.getName().equals(voice)) speaker.setVoice(v);
                speaker.setSpeechRate((float) rate);
                ok = speaker.speak(text, TextToSpeech.QUEUE_FLUSH, null, id) == TextToSpeech.SUCCESS;
            } catch (Exception e) { Log.w(TAG, e); }
            if (!ok) js("neptuneSaid('" + id + "',false)");
        }
        @JavascriptInterface public void hush() { if (speaks) speaker.stop(); }

        @JavascriptInterface public void bin(String name) { if ((name.startsWith("notebooks/") || name.startsWith("warp/")) && shelf.path(name) != null) shelf.path(name).delete(); }

        /* one question to the home server; the answer waits in a file, and the page is told */
        @JavascriptInterface public void net(final int id, final String ask) {
            pool.execute(new Runnable() { public void run() { js("netDone(" + id + "," + Away.reach(new File(getCacheDir(), "net"), id, ask) + ")"); } });
        }
        @JavascriptInterface public void find(final int id) {
            pool.execute(new Runnable() { public void run() { js("netDone(" + id + "," + Find.servers(47931) + ")"); } });
        }
        /* a newer version from the home server (Fresh.java) */
        @JavascriptInterface public void fresh(final int id, final String at, final boolean github) {
            pool.execute(new Runnable() { public void run() { js("netDone(" + id + "," + Fresh.look(Main.this, at, github) + ")"); } });
        }
        @JavascriptInterface public String freshInstall() { return Fresh.install(Main.this); }
        @JavascriptInterface public void netDrop(int id) {
            new File(getCacheDir(), "net/" + id + ".in").delete();
            new File(getCacheDir(), "net/" + id + ".out").delete();
        }

        @JavascriptInterface public void full(final boolean on) { runOnUiThread(new Runnable() { public void run() { full = on; bars(); } }); }
    }

    /* tells the page when a sentence has been read */
    final UtteranceProgressListener said = new UtteranceProgressListener() {
        public void onStart(String id) { }
        public void onDone(String id) { js("neptuneSaid('" + id + "',true)"); }
        public void onError(String id) { js("neptuneSaid('" + id + "',false)"); }
    };

    @Override protected void onDestroy() { if (speaker != null) speaker.shutdown(); super.onDestroy(); }

    final java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newCachedThreadPool();

    /* The Word copy, in Documents/Neptune: a file like any other, which stays if Neptune is removed. */
    void publish(String id, String folder, String name, File f) throws IOException {
        ContentResolver r = getContentResolver();
        String was = copies.getString(id, null);
        if (was != null) {
            Uri u = Uri.parse(was);
            try {
                if (!folder.equals(copies.getString(id + "/folder", "")) || !name.equals(copies.getString(id + "/name", ""))) {
                    ContentValues v = new ContentValues();
                    v.put(NAME, name);
                    v.put(FOLDER, folder);
                    if (r.update(u, v, null, null) < 1) throw new IOException("it's gone");
                }
                pour(f, r.openOutputStream(u, "wt"));
                remember(id, u, folder, name);
                return;
            } catch (Exception e) { // removed or taken over by another app, or the new name is taken: make a new one
                Log.w(TAG, e);
            }
        }
        ContentValues v = new ContentValues();
        v.put(NAME, name);
        v.put(TYPE, WORD);
        v.put(FOLDER, folder);
        v.put(PENDING, 1);
        Uri u = r.insert(MediaStore.Files.getContentUri("external_primary"), v);
        if (u == null) throw new IOException("no place for it");
        try {
            pour(f, r.openOutputStream(u, "wt"));
            v = new ContentValues();
            v.put(PENDING, 0);
            r.update(u, v, null, null);
        } catch (IOException e) { r.delete(u, null, null); throw e; }
        remember(id, u, folder, name);
        if (was != null) try { r.delete(Uri.parse(was), null, null); } catch (Exception ignored) { } // only ever Neptune's own
    }

    void remember(String id, Uri u, String folder, String name) {
        copies.edit().putString(id, u.toString()).putString(id + "/folder", folder).putString(id + "/name", name).commit();
    }

    static void pour(File f, OutputStream out) throws IOException {
        if (out == null) throw new IOException("can't write there");
        InputStream in = new FileInputStream(f);
        try { Shelf.pour(in, out); } finally { in.close(); out.close(); }
    }

    // ---- files from other apps: "Open with" and "Share"

    void takeIntent(Intent i) {
        if (i == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        final List<Uri> uris = new ArrayList<Uri>();
        try {
            if (Intent.ACTION_VIEW.equals(i.getAction()) && i.getData() != null) uris.add(i.getData());
            else if (Intent.ACTION_SEND.equals(i.getAction())) { Uri u = i.getParcelableExtra(Intent.EXTRA_STREAM); if (u != null) uris.add(u); }
            else if (Intent.ACTION_SEND_MULTIPLE.equals(i.getAction())) { ArrayList<Uri> l = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM); if (l != null) uris.addAll(l); }
        } catch (Exception e) { Log.w(TAG, e); }
        for (int k = uris.size() - 1; k >= 0; k--) { // never a file path, which could name one of Neptune's own files
            Uri u = uris.get(k);
            if (u == null || !"content".equals(u.getScheme())) uris.remove(k);
        }
        if (uris.isEmpty()) return;
        new Thread(new Runnable() { public void run() {
            for (Uri u : uris) {
                String name = "Shared", type = getContentResolver().getType(u);
                try {
                    Cursor c = getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null);
                    if (c != null) try { if (c.moveToFirst() && !c.isNull(0)) name = c.getString(0); } finally { c.close(); }
                } catch (Exception ignored) { }
                try {
                    File dir = new File(getCacheDir(), "in");
                    dir.mkdirs();
                    synchronized (incoming) { incomingCount++; }
                    String id = "" + incomingCount;
                    OutputStream out = new FileOutputStream(new File(dir, id));
                    InputStream in = getContentResolver().openInputStream(u);
                    try { Shelf.pour(in, out); } finally { out.close(); in.close(); }
                    synchronized (incoming) { incoming.add(new String[]{id, name, type == null ? "" : type}); }
                } catch (Exception e) { Log.w(TAG, e); }
            }
            js("window.neptuneReady && neptuneIn()"); // still starting? Then it asks by itself
        } }).start();
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); takeIntent(i); }

    String exportName = "", exportType = "";
    WebView printer; // kept until the next one: Android goes on reading it while its window is open

    /* Android's own printing, which can save a PDF */
    void print(final boolean book) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        InputStream in = new FileInputStream(new File(getCacheDir(), "export"));
        try { Shelf.pour(in, b); } finally { in.close(); }
        final String name = exportName.replaceAll("\\.pdf$", "");
        printer = new WebView(this); // without scripts: they're off unless asked for
        printer.setWebViewClient(new WebViewClient() {
            boolean once;
            @Override public void onPageFinished(WebView v, String url) {
                if (once) return;
                once = true;
                PrintAttributes.Builder a = new PrintAttributes.Builder().setMinMargins(PrintAttributes.Margins.NO_MARGINS);
                a.setMediaSize(book ? new PrintAttributes.MediaSize("book", "5.5 x 8.5 in", 5500, 8500) : PrintAttributes.MediaSize.NA_LETTER);
                ((PrintManager) getSystemService(PRINT_SERVICE)).print(name, v.createPrintDocumentAdapter(name), a.build());
                js("neptuneExported('print')");
            }
        });
        printer.loadDataWithBaseURL(null, b.toString("UTF-8"), "text/html", "utf-8", null);
    }

    void saveExport(final Uri to) {
        pool.execute(new Runnable() { public void run() {
            File f = new File(getCacheDir(), "export");
            try { pour(f, getContentResolver().openOutputStream(to, "wt")); js("neptuneExported('saved')"); }
            catch (Exception e) { Log.w(TAG, e); js("neptuneExported('bad')"); }
            finally { f.delete(); }
        } });
    }

    @Override protected void onActivityResult(int req, int code, Intent data) {
        if (req == SAVE) {
            if (code == RESULT_OK && data != null && data.getData() != null) saveExport(data.getData());
            else js("neptuneExported('no')");
            return;
        }
        if (req != PICK || chosen == null) { super.onActivityResult(req, code, data); return; }
        Uri[] out = null;
        if (code == RESULT_OK && data != null) {
            ClipData c = data.getClipData();
            if (c != null) { out = new Uri[c.getItemCount()]; for (int i = 0; i < out.length; i++) out[i] = c.getItemAt(i).getUri(); }
            else if (data.getData() != null) out = new Uri[]{data.getData()};
        }
        chosen.onReceiveValue(out);
        chosen = null;
    }

    // ---- leaving, coming back, full screen

    @Override protected void onPause() { js("window.neptuneHide && neptuneHide()"); super.onPause(); }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.neptuneBack ? neptuneBack() : false", new ValueCallback<String>() {
            public void onReceiveValue(String v) { if (!"true".equals(v)) moveTaskToBack(true); }
        });
    }

    @SuppressWarnings("deprecation") void bars() {
        getWindow().getDecorView().setSystemUiVisibility(full ? View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION : 0);
    }

    @Override public void onWindowFocusChanged(boolean has) { super.onWindowFocusChanged(has); if (has && full) bars(); }
}
