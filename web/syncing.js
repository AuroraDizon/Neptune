// Keeps every device's copy of every novel the same, through the home server (sync.js does the
// locking and the talking). Each novel is a set of small things: its order, each scene, the scrap
// paper, and each device's day counts. base/<thing>.json remembers what this device last had in
// common with the server, so that changes from two devices can be joined (join.js).
function Syncing(api) { // api: {settings(), novels(), local(id) -> Map(thing -> text), take(id, thing, text), dropped(id), toast, esc, pane(), saveSettings(), books(id): a synced notebook changed}
  const te = new TextEncoder(), td = new TextDecoder(), base = new Map(); // novel id -> Map(thing -> {rev, data})
  let sync = null, on = false, run = 0, state = '', why = '', waiting = null, lane = Promise.resolve();
  const solo = f => lane = lane.then(f, f); // taking in and sending out never overlap
  const cfg = () => api.settings().sync, file = (id, t) => `${id}/base/${t}.json`, path = (id, t) => `neptune/${id}/${t}`;
  const split = p => { const m = /^neptune\/([A-Za-z0-9-]{1,40})\/([A-Za-z0-9-]{1,40})$/.exec(p); return m && [m[1], m[2]]; };
  async function bases(id) { if (!base.has(id)) { const f = await Keep.folder(id, 'base').catch(() => ({})); base.set(id, new Map(Object.entries(f).filter(([, v]) => v && typeof v.data === 'string'))); } return base.get(id); }
  async function common(id, t, rev, data) { const b = await bases(id), v = { rev, data }; b.set(t, v); await Keep.text(file(id, t), JSON.stringify(v)); }
  // things are named n (order), p (scrap paper), d-<device>, s-<scene>
  function join(t, o, a, b) { if (o === a || a === undefined) return [b]; if (o === b || a === b) return [a]; const O = o ? JSON.parse(o) : undefined, A = JSON.parse(a), B = JSON.parse(b); let clash = false, r;
    if (t === 'n') r = joinNovel(O || {}, A, B); else if (t === 'p') r = joinScrap(O || [], A, B); else if (t[0] === 's') [r, clash] = joinScene(O || {}, A, B); else return [a]; return [JSON.stringify(r), clash]; }
  // what the server has now becomes the common ground; what this device had is joined with it
  async function came(id, t, rev, bytes) { const theirs = td.decode(bytes), b = (await bases(id)).get(t), mine = (await api.local(id)).get(t); JSON.parse(theirs); const [r, clash] = join(t, b?.data, mine, theirs);
    if (r !== mine) await api.take(id, t, r, { clash, theirs: b?.data !== undefined && b.data !== mine }); await common(id, t, rev, theirs); }
  async function pull(items) { const mine = items.map(i => [i, split(i.path)]).filter(x => x[1]);
    // scenes before the order that names them
    mine.sort((a, b) => (a[1][1] === 'n') - (b[1][1] === 'n')); const todo = mine.slice(0); let bad = null;
    const work = async (list) => { for (;;) { const x = list.shift(); if (!x || bad) return; const [i, [id, t]] = x; try { const b = (await bases(id)).get(t);
      if (i.gone) { if (b?.rev && b.rev < i.rev) { if (t === 'n' && b.data && JSON.parse(b.data).gone) { base.delete(id); await api.dropped(id); } else await common(id, t, 0, b.data); } continue; }
      if (b?.rev === i.rev) continue; const g = await sync.get(i.path); if (g) await came(id, t, g.rev, g.bytes); } catch (e) { bad ||= e; } } };
    const first = todo.filter(x => x[1][1] !== 'n'), last = todo.filter(x => x[1][1] === 'n'); await Promise.all([1, 2, 3, 4, 5, 6].map(() => work(first))); await work(last); if (bad) throw bad; }
  function push() { if (!sync || !on) return; return waiting ||= solo(async () => { waiting = null; let again; try { do { again = false; for (const id of await api.novels()) { const b = await bases(id), l = await api.local(id), list = [...l].filter(([t, d]) => b.get(t)?.data !== d || !b.get(t)?.rev).sort((x, y) => (x[0] === 'n') - (y[0] === 'n'));
      for (const [t, d] of list) { if (!on) return; const r = await sync.put(path(id, t), te.encode(d), b.get(t)?.rev || 0);
        if (r.ok) await common(id, t, r.rev, d); else if (r.bytes) { await came(id, t, r.rev, r.bytes); again = true; } else { await common(id, t, 0, b.get(t)?.data ?? d); again = true; } } } } while (again && on); tell('ok'); } catch (e) { trouble(e); } }); }
  function tell(s, w = '') { if (s === state && w === why) return; const page = s === 'stuck' || state === 'stuck'; state = s; why = w; api.status(s); if (page) api.pane(); }
  const trouble = e => { if (!e.why) console.warn('sync', e); tell(e.why === 'offline' ? 'offline' : 'stuck', e.why || 'app'); };
  // Tempest's notebooks, on the same server: shown here, never changed
  let books = null; const NB = { get: async k => { const b = await Keep.file('notebooks/' + k); return b && new Uint8Array(await b.arrayBuffer()); }, put: (k, b) => Keep.blob('notebooks/' + k, new Blob([b])).catch(() => {}), drop: k => Keep.bin('notebooks/' + k).catch(() => {}) };
  async function shelf() { let state = null; if (cfg().since) try { state = await Keep.read('notebooks.json'); } catch {} if (cfg().since && !state) { cfg().since = 0; } books = Notebooks({ sync, pdfjs: api.pdfjs, state, cache: NB, updated: id => api.books(id) }); api.books(); }
  async function loop() { const me = ++run; let wait = 2000, quick = true; while (on && me === run) { try {
      const r = await sync.changes(cfg().since || 0, quick ? 0 : 25); if (me !== run) return;
      if (r.restarted) { cfg().since = 0; books.forget(); for (const id of await api.novels()) for (const [t, v] of await bases(id)) await common(id, t, 0, v.data); await api.saveSettings(); continue; }
      if (r.items.length) { await solo(() => pull(r.items)); await books.take(r.items); if (r.items.some(i => i.path.startsWith('tempest/'))) await Keep.text('notebooks.json', JSON.stringify(books.state())); } if (me !== run) return; if (cfg().since !== r.since) { cfg().since = r.since; await api.saveSettings(); }
      if (quick || r.items.length) await push(); else tell('ok'); quick = false; wait = 2000;
    } catch (e) { if (me !== run) return; trouble(e); await new Promise(r => { const t = setTimeout(r, wait); wake = () => { clearTimeout(t); r(); }; }); wait = Math.min(60000, wait * 1.7); quick = true; } } }
  let wake = () => {}; addEventListener('online', () => wake()); document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  async function start() { if (!cfg()?.words) return; try { sync = await Sync.open({ address: cfg().address, words: cfg().words, net }); } catch (e) { return trouble(e); } if (on) return; on = true; tell('starting'); await shelf(); loop(); }
  async function connect(address, words, code) { const s = await Sync.open({ address, words, net }); await s.hello(); if (code) await s.start(code); await s.check(); stop();
    const old = cfg(); if (old?.id !== s.id) { for (const id of await api.novels()) for (const [t, v] of await bases(id)) await common(id, t, 0, v.data); }
    api.settings().sync = { address: s.address, words: Sync.tidy(words), id: s.id, since: 0 }; await api.saveSettings(); await start(); }
  const stop = () => { on = false; run++; wake(); };
  async function off() { stop(); sync = books = null; api.books(); api.settings().sync = null; state = ''; await api.saveSettings(); }
  const forget = id => !sync || !on ? Promise.resolve() : solo(async () => { const b = await bases(id); for (const [t, v] of [...b].sort((x, y) => (x[0] === 'n') - (y[0] === 'n'))) if (v.rev) await sync.remove(path(id, t), v.rev); base.delete(id); });

  // ---- the Devices page, in the same words as Tempest's
  let step = '', msg = '', addr = ''; const esc = api.esc;
  const WHY = { offline: 'Nothing answers at that address. Is Solless Sync running, and is this device on the same network?', words: 'That server doesn\'t know these words. Check them, or choose First device.', code: 'That isn\'t the server\'s code. It\'s shown on the server, under its address.', full: 'The server\'s disk is full.', server: 'The server had a problem. Neptune keeps trying.', app: 'Something from the server could not be read. Neptune keeps trying.' };
  const line = () => state === 'ok' ? 'Everything is up to date.' : state === 'offline' ? 'The home server can\'t be reached now. Keep writing: your changes go over when it answers.' : state === 'stuck' ? (why === 'words' ? 'The server doesn\'t know this device\'s words any more. If its files were lost, give it your words again below.' : WHY[why] || WHY.app) : 'Looking for changes';
  const field = (id, label, v = '') => `<input type="text" id="${id}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${label}" aria-label="${label}" value="${esc(v)}">`, saying = () => `<p id="ssay" role="alert">${esc(msg)}</p>`, list = w => `<ol class="words">${w.split(' ').map(x => `<li>${esc(x)}</li>`).join('')}</ol>`;
  function pane() { const c = cfg();
    if (c?.words && step === 'fresh') return `<h2>Your secret words</h2>${list(c.words)}<p>Write these down and keep them safe. You type them on every other device, in Neptune or Tempest. They lock your novels before they leave this device, so nobody else can read them, and nobody can give you new ones if you lose them.</p><div class="row"><button class="fill" data-sync="done">I wrote them down</button></div>`;
    if (c?.words) return `<p id="syncline" role="status">${line()}</p><p class="soft">Server: ${esc(c.address.replace(/^http:\/\//, ''))}</p>${state === 'stuck' && why === 'words' ? `<h3>Give the server your words again</h3><p class="soft">Solless Sync shows its code when it starts.</p>${field('scode', 'Server code')}${saying()}<div class="row"><button class="fill" data-sync="again">Go on</button></div>` : ''}<h3>Add another device</h3><p class="soft">There, open Devices and choose “Another device”. In Tempest, it's under Sync. Type the same address and the same secret words.</p>${step === 'show' ? `${list(c.words)}<button class="edge" data-sync="done">Hide the words</button>` : '<button class="edge" data-sync="show">Show my secret words</button>'}<h3>This device</h3><p class="soft">If you stop syncing here, every novel stays on this device.</p><button class="edge" data-sync="off">Stop syncing on this device</button>`;
    if (step === 'first') return `<h2>First device</h2><p>Solless Sync shows its address and its code when it starts.</p>${field('saddr', 'Address, such as 192.168.1.20', addr)}${field('scode', 'Server code')}${saying()}<div class="row"><button class="fill" data-sync="start">Go on</button><button class="quiet" data-sync="done">Back</button></div>`;
    if (step === 'other') return `<h2>Another device</h2>${field('saddr', 'Address, such as 192.168.1.20', addr)}<textarea id="swords" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Your 8 secret words" placeholder="Your 8 secret words"></textarea>${saying()}<div class="row"><button class="fill" data-sync="join">Start syncing</button><button class="quiet" data-sync="done">Back</button></div>`;
    return `<h2>Keep your devices the same</h2><p>You need the small program Solless Sync on a computer at home that stays on. Your novels go through it, locked, to your other devices. Every device still holds all of them, so you can write without internet.</p><div class="row"><button class="edge big" data-sync="first">First device</button><button class="edge big" data-sync="other">Another device, I have the secret words</button></div><p class="soft" style="margin-top:14px">If Tempest is already syncing, choose “Another device” and use its words.</p>`; }
  const say = t => { msg = t; const e = document.getElementById('ssay'); if (e) e.textContent = t; };
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && /^(saddr|scode|swords)$/.test(e.target.id)) { e.preventDefault(); document.querySelector('#pane .fill[data-sync]')?.click(); } });
  document.addEventListener('click', async e => { const b = e.target.closest('[data-sync]'); if (!b) return; const k = b.dataset.sync, v = id => document.getElementById(id)?.value.trim() || '';
    if (k === 'start' || k === 'join' || k === 'again') { const c = v('scode'), w = k === 'join' ? v('swords') : k === 'start' ? Sync.newWords() : cfg().words; if (k !== 'again') { addr = v('saddr'); if (!addr) return say('Type the server\'s address.'); } if (k !== 'join' && !c) return say('Type the server\'s code.');
      const wrong = Sync.wrongWord(w); if (wrong) return say(/ /.test(wrong) ? wrong + '.' : `“${wrong}” isn't one of the words. Check its spelling.`); b.disabled = true; say('Connecting');
      try { await connect(k === 'again' ? cfg().address : addr, w, c); step = k === 'start' ? 'fresh' : ''; msg = ''; api.pane(); if (k !== 'start') api.toast('Connected. Your novels are syncing.'); } catch (x) { say(WHY[x.why] || 'That didn\'t work: ' + x.message); b.disabled = false; } return; }
    if (k === 'off') { step = ''; await off(); api.toast('This device no longer syncs.'); } else step = k === 'done' ? '' : k; msg = ''; api.pane(); });
  return { get books() { return books; }, start, push, stop, forget, pane, line, connect, get on() { return on; }, get state() { return state; } };
}
