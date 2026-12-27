"""Builds Neptune.apk, on Windows or Linux. Needs Python 3, a JDK (17 or newer) and, from Google's Android
SDK, the build tools (35) and platform android-35.

    python android/build.py --tools BUILD_TOOLS --platform android-35 --jdk JDK --keys FOLDER

--keys: the folder with key.jks and key.pass. They are only read. Without it the APK is signed with a
throwaway key, for trying it on an emulator: such an APK can't replace the real Neptune.
"""
import argparse, glob, os, re, shutil, subprocess, sys, tempfile, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
o = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
for n in ('tools', 'platform', 'jdk'):
    o.add_argument('--' + n, required=True)
o.add_argument('--keys')
o.add_argument('--out', default=os.path.join(HERE, 'out', 'Neptune.apk'))
o = o.parse_args()
os.environ['JAVA_HOME'] = o.jdk
EXE = '.exe' if os.name == 'nt' else ''
java, tool = lambda n: os.path.join(o.jdk, 'bin', n + EXE), lambda n: os.path.join(o.tools, n + EXE)
ANDROID = os.path.join(o.platform, 'android.jar')


def run(*a):
    r = subprocess.run([str(x) for x in a], capture_output=True, text=True)
    if r.returncode:
        sys.exit(f'{os.path.basename(str(a[0]))} failed:\n{(r.stdout + r.stderr)[-6000:]}')
    return r.stdout


work = tempfile.mkdtemp(prefix='neptune-apk-')
try:
    j = lambda *p: os.path.join(work, *p)
    os.makedirs(os.path.dirname(os.path.abspath(o.out)), exist_ok=True)
    for d in ('gen', 'obj', 'dex'):
        os.makedirs(j(d))
    shutil.copytree(os.path.join(HERE, '..', 'web'), j('assets', 'web'))
    run(tool('aapt2'), 'compile', '--dir', os.path.join(HERE, 'res'), '-o', j('res.zip'))
    run(tool('aapt2'), 'link', '-I', ANDROID, '--manifest', os.path.join(HERE, 'AndroidManifest.xml'), '-A', j('assets'), '-o', j('app.apk'), '--java', j('gen'),
        '--auto-add-overlay', '--no-version-vectors', '-R', j('res.zip'))
    src = glob.glob(j('gen', '**', '*.java'), recursive=True) + glob.glob(os.path.join(HERE, 'src', '**', '*.java'), recursive=True)
    with open(j('src.txt'), 'w', encoding='utf8') as f:
        f.writelines('"' + s.replace('\\', '/') + '"\n' for s in src)
    run(java('javac'), '-nowarn', '-encoding', 'UTF-8', '-source', '8', '-target', '8', '-Xlint:-options', '-bootclasspath', ANDROID, '-d', j('obj'), '@' + j('src.txt'))
    with zipfile.ZipFile(j('own.jar'), 'w') as z:
        for d, _, fs in os.walk(j('obj')):
            for f in fs:
                z.write(os.path.join(d, f), os.path.relpath(os.path.join(d, f), j('obj')))
    MIN = re.search(r'minSdkVersion="(\d+)"', open(os.path.join(HERE, 'AndroidManifest.xml'), encoding='utf8').read())[1]
    run(java('java'), '-cp', os.path.join(o.tools, 'lib', 'd8.jar'), 'com.android.tools.r8.D8', '--release', '--min-api', MIN, '--lib', ANDROID, '--output', j('dex'), j('own.jar'))
    with zipfile.ZipFile(j('app.apk'), 'a') as z:
        for f in sorted(os.listdir(j('dex'))):
            z.write(j('dex', f), f, zipfile.ZIP_DEFLATED)
    run(tool('zipalign'), '-f', '-P', '16', '4', j('app.apk'), j('aligned.apk'))
    if o.keys:
        ks, pw = os.path.join(o.keys, 'key.jks'), open(os.path.join(o.keys, 'key.pass')).read().strip()
    else:
        ks, pw = j('try.jks'), 'throwaway'
        run(java('keytool'), '-genkeypair', '-keystore', ks, '-alias', 'try', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '30', '-storepass', pw, '-keypass', pw, '-dname', 'CN=Try')
    os.environ['NEPTUNE_PASS'] = pw  # not on the command line, where other programs can see it
    signer = [java('java'), '-jar', os.path.join(o.tools, 'lib', 'apksigner.jar')]
    run(*signer, 'sign', '--ks', ks, '--ks-pass', 'env:NEPTUNE_PASS', '--key-pass', 'env:NEPTUNE_PASS', '--v4-signing-enabled', 'false', '--out', o.out, j('aligned.apk'))
    print('signed by', re.search(r'SHA-256 digest: (\w+)', run(*signer, 'verify', '--print-certs', o.out))[1], '' if o.keys else '(throwaway)')
    print(*[l for l in run(tool('aapt'), 'dump', 'badging', o.out).splitlines() if re.match('package|sdkVersion|target|launchable', l)], sep='\n')
    print(o.out, f'{os.path.getsize(o.out) / 1e6:.1f} MB')
finally:
    shutil.rmtree(work, ignore_errors=True)
