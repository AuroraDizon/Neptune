// Neptune's files, through the app around these pages: Android's bridge, or Neptune's own small
// server on Windows. See shelf.go for what is kept where.
const Droid = window.NeptuneAndroid, D = '/_data/';
let leaving = false;
const b64 = b => new Promise((r, j) => { const f = new FileReader(); f.onload = () => r(f.result.slice(f.result.indexOf(',') + 1)); f.onerror = () => j(f.error); f.readAsDataURL(b); });
const PIECE = 768 * 1024; // divides by 3, so the pieces join up
async function pieces(b, fn) { for (let i = 0; i < b.size || !i; i += PIECE) if (!fn(await b64(b.slice(i, i + PIECE)))) throw Error('full'); }
let turn = Promise.resolve(); const alone = f => turn = turn.catch(() => {}).then(f); // Android takes one big file at a time
async function ask(method, path, body) { const small = leaving && (typeof body === 'string' ? body.length : body?.size ?? 0) < 20000, r = await fetch(path, { method, body, keepalive: small }); if (!r.ok) throw Error((await r.text()).trim() || 'failed'); return r; }
const waits = new Map(); // one save at a time for each file, and only the newest text waits
const Keep = {
  novels: async () => (await fetch(D)).json(),
  async read(p) { const r = await fetch(D + p, { cache: 'no-store' }); if (r.status === 404) return null; if (!r.ok) throw Error('unreadable'); return r.json(); },
  async folder(id, kind) { const r = await fetch(`${D}${id}/${kind}`, { cache: 'no-store' }); if (!r.ok) throw Error('unreadable'); return r.json(); },
  // on Android it's safe on disk before this returns
  text(p, s) { if (Droid) return Droid.write(p, s) ? Promise.resolve() : Promise.reject(Error('full'));
    let w = waits.get(p); if (w && !leaving) { w.next = s; return w.done; } w = { next: s }; waits.set(p, w);
    return w.done = (async () => { try { while (w.next !== undefined) { const t = w.next; w.next = undefined; await ask('PUT', D + p, t); } } finally { if (waits.get(p) === w) waits.delete(p); } })(); },
  async blob(p, b) { if (!Droid) return void await ask('PUT', D + p, b); await alone(async () => { if (!Droid.begin(p)) throw Error('full'); await pieces(b, s => Droid.more(s)); if (!Droid.done()) throw Error('full'); }); },
  async file(p) { const r = await fetch(D + p, { cache: 'no-store' }); return r.ok ? r.blob() : null; },
  async bin(p) { if (Droid) Droid.bin(p); else await ask('DELETE', D + p); },
  // snapshots (timewarp.js): made once, never written over
  warps: async () => { const r = await fetch(D + 'warp/', { cache: 'no-store' }); if (!r.ok) throw Error('unreadable'); return r.json(); },
  async warp(id, name, b, copy) { const p = `warp/${id}/${name}`; if (Droid) { await Keep.blob(p, b); return !copy || Droid.warpCopy(p, copy); } const r = await fetch(D + p, { method: 'PUT', body: b, headers: { 'X-Copy': encodeURIComponent(copy) } }); if (!r.ok) throw Error((await r.text()).trim()); return r.headers.get('X-Copied') === 'yes'; },
  async warpFile(id, name) { const b = await Keep.file(`warp/${id}/${name}`); if (!b) throw Error('missing'); return b; },
  // a backup (backup.js): a file of its own in an ordinary folder, never written over
  async backup(name, b) { if (Droid) return alone(async () => { const p = '_net/999999999'; if (!Droid.backup || !Droid.begin(p)) throw Error('full'); await pieces(b, s => Droid.more(s)); if (!Droid.done() || !Droid.backup(name)) throw Error('the file could not be written'); return name; });
    return (await ask('PUT', '/_backup?name=' + encodeURIComponent(name), b)).text(); },
  backups: async () => (await ask('GET', '/_backup')).json(),
  backupDo: (what, folder = '') => ask('POST', `/_backup?do=${what}&folder=${encodeURIComponent(folder)}`),
  unwarp: (id, name) => Keep.bin(`warp/${id}/${name}`),
  async drop(id) { if (Droid) Droid.drop(id); else await ask('DELETE', D + id); },
  // the ordinary files: on Windows a Word copy and a text file for each scene, on Android the Word copy
  async out(id, job, word) { if (Droid) return alone(async () => { if (!Droid.copyBegin(id, job.Title)) throw Error('full'); await pieces(word, s => Droid.more(s)); if (!Droid.copyDone()) throw Error('full'); return {}; });
    return (await ask('PUT', '/_out/' + id, JSON.stringify({ ...job, Word: await b64(word) }))).json(); },
  outside: async id => Droid ? [] : (await ask('GET', '/_out/' + id)).json(),
  async hand(id, how) { if (Droid) return Droid.hand(id, how); return (await ask('POST', '/_out/' + id)).ok; },
  tempest: async () => Droid ? [] : (await ask('GET', '/_tempest/')).json(),
  tempestFile: async p => (await ask('GET', '/_tempest/' + p.split('/').map(encodeURIComponent).join('/'))).blob(),
  async incoming() { try { return Droid ? JSON.parse(Droid.incoming()) : await (await fetch('/_in/')).json(); } catch { return []; } },
  incomingFile: async id => (await ask('GET', '/_in/' + id)).blob(),
};
// the way to the home server: a page may not ask an address on the home network by itself
const asked = new Map(); let askedN = 0; window.netDone = (id, r) => { asked.get(id)?.(r); asked.delete(id); };
async function net({ method, url, headers, body, timeout }) {
  if (Droid) { const id = ++askedN; try { // what goes and what comes are files, so that a large one needn't fit in a message
    if (body) await alone(async () => { if (!Droid.begin('_net/' + id)) throw Error('full'); await pieces(new Blob([body]), s => Droid.more(s)); if (!Droid.done()) throw Error('full'); });
    const r = await new Promise(k => { asked.set(id, k); Droid.net(id, JSON.stringify({ method, url, headers, timeout, body: !!body })); }); if (!r) throw Error('no answer');
    return { ...r, bytes: new Uint8Array(await (await fetch('/_net/' + id)).arrayBuffer()) }; } finally { Droid.netDrop(id); } }
  const r = await fetch('/_net', { method: 'POST', body: body ?? '', headers: { 'X-To': encodeURIComponent(JSON.stringify({ method, url, headers, timeout })) } }); if (r.status === 502) throw Error('no answer'); if (!r.ok) throw Error('failed');
  return { status: +r.headers.get('X-Status'), headers: JSON.parse(decodeURIComponent(r.headers.get('X-Headers'))), bytes: new Uint8Array(await r.arrayBuffer()) };
}
// home servers that answer on this network
const find = async () => Droid ? new Promise(k => { const id = ++askedN; asked.set(id, k); Droid.find(id); }) : (await fetch('/_find')).json();
// Windows only: this PC as the home server (synchome/home.go). what: on, off, allow
const home = async what => { if (Droid) return {}; const r = await fetch('/_home' + (what ? '?do=' + what : ''), { method: what ? 'POST' : 'GET' }); if (!r.ok) throw Error((await r.text()).trim()); return r.json(); };
