# Building Neptune

The pages in `web/` are shared by both apps. The Go files here are the Windows app, and `android/` is the Android app. The version is written in `web/app.js` (`VERSION`), `main.go` (`appVersion`) and `android/AndroidManifest.xml`; raise `versionCode` there too.

**Windows** (needs Go and Python 3):

    python3 tools/winres.py neptune.ico 1.8.2
    GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-H windowsgui -s -w" -o Neptune.exe .

**Android** (Windows or Linux; needs a JDK, the Android build tools and platform android-35):

    python android/build.py --tools BUILD_TOOLS --platform android-35 --jdk JDK --keys FOLDER

`--keys` is the folder with `key.jks` and `key.pass`; without it the APK is signed with a throwaway key. On Debian or Ubuntu, `bash android/build.sh` works too (it lists its packages).

For `build.sh`, put your own `key.jks` and `key.pass` in `android/`, or let the first build make them. Keep them safe and private: every update needs the same key.

`sync.js`, `invite.js`, `words.js`, `notebooks.js`, `paper.js`, `draw.js` and `library.js` in `web/vendor/` are copies of the ones in [Gravity](https://github.com/AuroraDizon/Gravity)'s `js/`.

`synchome/` (the server behind "Use this PC to sync my devices") is a copy too. Change these in Gravity first, then copy them here.

The planet behind the page is drawn by `web/planet.js` from `web/clouds.webp`, which `python tools/planet.py web/clouds.webp` makes (numpy and Pillow). `web/neptune.webp` is a still of it, for devices without WebGL.

## Updates

The app asks the home server it syncs with, and GitHub unless that's turned off, for a newer version, fetches and checks it, and offers it (`synchome/fresh.go`, `Fresh.java`, `update.js`; all but `Fresh.java` are copies from Gravity). A release on GitHub needs `update.json`, the signed list, beside the program and the APK; Gravity's `tools/publish` makes it, and brings a version to a home server. A fork puts its own project and public key in `synchome/fresh.go`, `synchome/apps.go` and `Fresh.java`.

## Tests

They need Node.js with Playwright. Some also need Java, or Gravity (in a folder still named `SollessSync`) and Tempest built in folders beside this one:

    go build -o neptune .
    (cd ../SollessSync && go build -o solless-sync .)
    (cd ../Tempest && go build -o tempest .)

For the tablet tests, download `org.json:json:20240303` from Maven Central as `test/java/json.jar`, then:

    mkdir -p test/cls && (cd test/cls && jar xf ../java/json.jar)
    javac -cp test/cls -d test/cls test/java/Fake.java android/src/app/solless/neptune/{Shelf,Away,Find}.java

Run these inside `test/`. The older ones were written for the layout of a narrow window: start them with `node -r ./loose.js`. Neptune tries 20 ports, so don't run more than about 15 copies at once.

- `node t.js ../web o`: every part of the pages
- `node out.js`: Word and text copies, and Tempest's PDFs; `node out.js voices` also downloads a real voice
- `node warp.js`: Time warp (needs Java)
- `node sync.js`: two devices and the real server
- `node together.js`: two people writing in one novel through the real server
- `node invited.js`: a PC that is the home server invites a tablet (needs Java, and port 47931 free)
- `node android.js`: the tablet's pages with the real Java files (run `t.js` first, which makes a file it needs)
- `node home.js`: "Use this PC to sync my devices" (needs Java, and port 47931 free)
- `node both.js`: Tempest and Neptune together
- `node library.js`: the library, with several devices; add a folder of real PDFs, and names in it, to try those too
- `node export.js`: Word, PDF, EPUB and text files, and a copy of a novel (needs `python3` with pymupdf)
- `node binder.js`: the scene list beside the page, outline, find and replace, labels, targets, splitting and joining
- `node marks.js`: labels and targets on two devices
- `node sky.js`: the planet behind the page, own colors, stars and glass
- `node restore.js`: going back to a backup on the server, with Neptune and Tempest

`Main.java` (the window, the file chooser and the voices) is not covered by them.
