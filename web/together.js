// Writing together: two people in the same scene at the same time. An invitation holds the secret of a
// space of its own on the home server (a share, synchome/friends.go). Whoever has it can read and
// change what is in there, and nothing else on that server. Either side can put novels in.
//
//   neptune/<novel>/n, s-<scene>   title and chapters; a scene's name and words. Nothing else goes along:
//                                  notes, cards, people, places, ideas, scrap paper and marks stay each writer's own
//   count/<novel>/<person>.<device>   how many words that person wrote on that device, by day and scene (diary.js)
//   who/<person>, here/<person>    a name; and the scene and paragraph somebody is in. Both are in the item's tag
//
// base/w-<thing>.json is what this device last had in common with that space, as base/<thing>.json is for
// one's own devices (syncing.js). Those keep getting the novel too, marked as a copy: see twin() there.
// The list of these spaces goes to one's own devices as together/all.
const TW = (() => {
  const okId = v => typeof v === 'string' && /^[A-Za-z0-9-]{1,36}$/.test(v), str = (v, n = 300) => String(v ?? '').slice(0, n), arr = v => Array.isArray(v) ? v : [];
  // what comes from somebody else may only hold words and the four marks Neptune knows
  // the same words are always written the same way, or joining would take them for changed ones
  const para = p => String(p ?? '').split(/(^<[ch]>|<\/?[bius]>)/).map((x, i) => i % 2 ? x : x.replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c)).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)).join('');
  const part = (t, o) => t === 'n' ? { title: str(o.title) || 'Untitled novel', chapters: arr(o.chapters).filter(c => okId(c?.id)).map(c => ({ id: c.id, name: str(c.name), scenes: arr(c.scenes).filter(okId) })) } : { name: str(o.name), text: arr(o.text).map(para) };
  const shared = t => t === 'n' || t.startsWith('s-'), strip = (t, s) => JSON.stringify(part(t, JSON.parse(s)));
  const graft = (t, doc, from) => JSON.stringify({ ...JSON.parse(doc), ...part(t, JSON.parse(from)) }); // doc with the words and the order of another copy
  const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v, canon = s => s === undefined ? '' : JSON.stringify(sorted(JSON.parse(s)));
  return { okId, part, shared, strip, graft, canon };
})();

function Together(api) { // api: {settings, saveSettings, novels, list, local, take, one, own(), toast, esc, pane, openNovel, S, spot(), mates(), id}
  const te = new TextEncoder(), J = JSON.stringify, esc = api.esc, lines = new Map(), bases = new Map(), QUIET = 15000;
  const T = () => api.settings().together ||= { me: '', pid: api.id(), circles: [], ended: [] };
  const path = (n, t) => `neptune/${n}/${t}`, split = p => { const m = /^neptune\/([A-Za-z0-9-]{1,36})\/(n|s-[A-Za-z0-9-]{1,36})$/.exec(p); return m && [m[1], m[2]]; };
  const base = async n => { if (!bases.has(n)) { const f = await Keep.folder(n, 'base').catch(() => ({})); if (!bases.has(n)) bases.set(n, new Map(Object.entries(f).filter(([k, v]) => k.startsWith('w-') && typeof v?.data === 'string').map(([k, v]) => [k.slice(2), v]))); } return bases.get(n); };
  // top: the newest change of it seen so far; at: when
  const common = async (n, t, rev, data) => { const b = await base(n), o = b.get(t), v = rev ? { rev, data, top: rev, at: Date.now() } : { rev, data, top: o?.top || 0, at: o?.at || 0 }; b.set(t, v); await Keep.text(`${n}/base/w-${t}.json`, J(v)); };
  const circleOf = n => T().circles.find(c => c.novels?.[n]), touched = new Map(); // novel -> when its words last changed on any side
  const others = c => Object.entries(c.who || {}).filter(([p]) => p !== T().pid), nameOf = c => [...new Set(others(c).map(x => x[1]))].join(' and ') || c.name || '';
  const titleOf = n => api.list().find(x => x.id === n)?.title || 'A novel';

  // ---- one line for each invitation: it listens, and sends what is written here
  const countOf = p => { const m = /^count\/([A-Za-z0-9-]{1,36})\/([A-Za-z0-9-]{1,36})\.([A-Za-z0-9-]{1,36})$/.exec(p); return m && m.slice(1); };
  function Line(c) {
    const told = new Map(); let countT = 0; // novel -> {rev, key}: what this device said last
    let s = null, on = false, run = 0, state = 'starting', wait = null, lane = Promise.resolve(), wake = () => {}, here = new Map(), hereRev = 0, sent = '', beatT = 0, tellT;
    const solo = f => lane = lane.then(f, f);
    const tell = v => { if (v === state) return; state = v; api.pane(); api.mates(); if (v !== 'ok') here.clear(); };
    async function came(n, t, rev, bytes) { await base(n); let news = null; await api.one(async () => {
        const theirs = TW.strip(t, new TextDecoder().decode(bytes)), full = (await api.local(n)).get(t), mine = full === undefined ? undefined : TW.strip(t, full), was = (await base(n)).get(t)?.data ?? await api.ownBase(n, t).then(d => d && TW.strip(t, d));
        const [j, clash] = mine === undefined || mine === was ? [theirs] : was === theirs || mine === theirs ? [mine] : t === 'n' ? [J(joinNovel(JSON.parse(was || '{}'), JSON.parse(mine), JSON.parse(theirs)))] : (([r, k]) => [J(r), k])(joinScene(JSON.parse(was || '{}'), JSON.parse(mine), JSON.parse(theirs))), r = TW.strip(t, j);
        if (r !== mine) { touched.set(n, Date.now()); let doc = { ...(full ? JSON.parse(full) : t === 'n' ? { id: n, people: [], places: [], deep: [], currents: [] } : { card: '', note: '' }), ...JSON.parse(r) };
          if (t === 'n') { // a scene that the other one took out waits in Ideas, with everything in it
            const stay = new Set(doc.chapters.flatMap(c => c.scenes)), l = await api.local(n), deep = (doc.deep || []).filter(d => !d.scene || !stay.has(d.scene)); for (const c of mine ? JSON.parse(mine).chapters : []) for (const x of c.scenes) { const own = l.get('s-' + x); if (!stay.has(x) && !deep.some(d => d.scene === x) && own && JSON.parse(own).text.length) deep.unshift({ id: 'x' + x, at: Date.now(), kind: 'Scene', from: c.name, scene: x, text: [] }); } doc.deep = deep; if (!doc.chapters.some(c => c.scenes.length)) return; if (!full) news = doc.title; }
          await api.take(n, t, J(doc), { clash, from: nameOf(c) || 'the other writer' }); }
        await common(n, t, rev, theirs); }); return news; }
    async function pull(items) { const todo = items.map(i => [i, split(i.path)]).filter(x => x[1]), order = todo.filter(x => x[1][1] === 'n'), scenes = todo.filter(x => x[1][1] !== 'n'); let bad = null, fresh = [];
      const work = async l => { for (let x; (x = l.shift()) && !bad;) { const [i, [n, t]] = x; try { const b = (await base(n)).get(t);
            if (i.gone) { if (b?.rev) await common(n, t, 0, b.data); if (t === 'n' && c.novels[n]) { delete c.novels[n]; for (const [k, v] of await base(n)) if (v.rev) await common(n, k, 0, v.data); await api.saveSettings(); api.toast(`“${titleOf(n)}” is no longer shared. You both keep it as it is now.`); api.pane(); api.mates(); } continue; }
            if (t === 'n' && circleOf(n) && circleOf(n) !== c) continue; if (t === 'n' && !c.novels[n]) { c.novels[n] = 1; fresh.push(n); }
            if (b?.rev === i.rev) continue; const g = await s.get(i.path); if (g) await came(n, t, g.rev, g.bytes); } catch (e) { bad ||= e; } } };
      await Promise.all([1, 2, 3, 4, 5, 6].map(() => work(scenes))); await work(order); if (bad) { for (const n of fresh) delete c.novels[n]; throw bad; }
      if (fresh.length) { await api.saveSettings(); api.pane(); api.mates(); arrived(c, fresh[0]); } }
    function push() { if (!on || !s) return; return wait ||= solo(async () => { wait = null; let sent = false; try { for (let again = true; again && on;) { again = false; for (const n of Object.keys(c.novels)) { const b = await base(n), l = await api.local(n); if (!l.has('n')) continue;
          const named = new Set(JSON.parse(l.get('n')).chapters.flatMap(c => c.scenes)), list = [...l].filter(([t]) => t === 'n' || t.startsWith('s-') && (named.has(t.slice(2)) || b.has(t))).sort((x, y) => (x[0] === 'n') - (y[0] === 'n'));
          for (const [t, full] of list) { if (!on || !c.novels[n]) break; const d = stripped(n + t, t, full), v = b.get(t); if (v?.rev && v.data === d) continue; touched.set(n, Date.now()); sent = true;
            if (!v) { const o = await api.ownBase(n, t); if (o) b.set(t, { rev: 0, data: TW.strip(t, o) }); }
            const r = await s.put(path(n, t), te.encode(d), v?.rev || 0); if (r.ok) await common(n, t, r.rev, d); else if (r.bytes) { await came(n, t, r.rev, r.bytes); again = true; } else if (t !== 'n') { await common(n, t, 0, d); again = named.has(t.slice(2)); } else break; } } } if (on && (sent || state === 'ok')) tell('ok'); countSoon(); return true; } catch (e) { trouble(e); wake(); } }); }
    // the words this device counted, now and then rather than at every letter
    function countSoon(ms = 8000) { if (countT) return; countT = setTimeout(() => { countT = 0; counts(); }, ms); } // beside the words, never in front of them
    async function counts() { if (!on || !s || state !== 'ok') return; const dev = api.settings().device; for (const n of Object.keys(c.novels)) try { const f = (await api.local(n)).get('d-' + dev), by = f && JSON.parse(f).by; if (!by || !Object.keys(by).length) continue; const v = J({ p: T().pid, name: T().me || 'Someone', by }), was = told.get(n); if (was?.key === v) continue;
          const p = `count/${n}/${T().pid}.${dev}`; let r = await s.put(p, te.encode(v), was?.rev || 0); if (!r.ok && r.rev) r = await s.put(p, te.encode(v), r.rev); if (r.ok) told.set(n, { rev: r.rev, key: v }); } catch (e) { if (!e.why) console.warn('counts', e); return; } }
    let missed = []; // couldn't be fetched just now: again with the next ones
    async function counted(items) { const again = missed; missed = []; for (const i of [...again.filter(x => !items.some(y => y.path === x.path)), ...items]) { const m = countOf(i.path); if (!m || i.gone || m[1] === T().pid || !c.novels[m[0]]) continue; const file = `w-${m[1]}-${m[2]}`; if (file.length > 40) continue; try { const g = await s.get(i.path); if (!g) continue; const v = JSON.parse(new TextDecoder().decode(g.bytes)); await Keep.text(`${m[0]}/days/${file}.json`, J({ p: m[1], name: String(v.name || 'Someone').slice(0, 40), by: Tally.clean(v.by) })); await api.counted(m[0]); } catch (e) { if (e.why) missed = [...missed.filter(x => x.path !== i.path), i]; else console.warn('counts', e); } } }
    const trouble = e => { if (!e.why) console.warn('together', e); tell(e.why === 'offline' ? 'offline' : e.why === 'words' ? 'gone' : 'stuck'); };
    function people(items) { let who = false; for (const i of items) { const m = /^(who|here)\/([A-Za-z0-9-]{1,40})$/.exec(i.path); if (!m) continue; const p = m[2]; let v = null; try { v = JSON.parse(i.tag); } catch {}
        if (m[1] === 'who') { c.who ||= {}; const was = c.who[p]; if (i.gone) delete c.who[p]; else c.who[p] = String(v?.name || 'Someone').slice(0, 40); if (was !== c.who[p]) { who = true; if (p !== T().pid && !was && c.who[p] && c.asked) { c.asked = false; api.toast(`${c.who[p]} said yes. You can write together now.`); } } }
        else if (p === T().pid) { hereRev = i.gone ? 0 : i.rev; } else if (i.gone || !v?.on || Math.abs(Date.now() - v.at) > 15e4) here.delete(p); else { const old = here.get(p); here.set(p, { ...v, p, name: c.who?.[p] || c.name || 'Someone', seen: Date.now() }); if (!old && c.novels[v.n] && api.S()?.id === v.n) api.toast(`${here.get(p).name} is here.`); } }
      if (who) { api.saveSettings(); api.pane(); } if (who || items.some(i => i.path.startsWith('here/'))) { api.mates(); if (!who) api.pane(true); } }
    async function beat(bye) { if (!on || !s || state !== 'ok') return; const at = api.spot(), v = bye ? { on: 0 } : { on: 1, n: c.novels[at.n] ? at.n : '', s: c.novels[at.n] ? at.s : '', i: c.novels[at.n] ? at.i : -1 }, k = J(v); if (k === sent && Date.now() - beatT < 45000) return; sent = k; beatT = Date.now();
      for (let i = 0; i < 3; i++) try { const r = await s.put('here/' + T().pid, te.encode('1'), hereRev, J({ ...v, at: Date.now() })); hereRev = r.rev || 0; if (r.ok) return; } catch { return; } }
    // only so often, and at once when it has been quiet
    const moved = () => { if (tellT) return; tellT = setTimeout(() => { tellT = 0; beat(); }, Math.max(60, 900 - (Date.now() - beatT))); };
    async function hello() { const k = 'who/' + T().pid; if (c.told === T().me) return; for (let r = { rev: c.meRev || 0 }, i = 0; i < 3; i++) { r = await s.put(k, te.encode('1'), r.rev, J({ name: T().me || 'Someone' })); c.meRev = r.rev; if (r.ok) { c.told = T().me; await api.saveSettings(); return; } } }
    async function loop() { const me = ++run; let pause = 1500, quick = true; while (on && me === run) try { if (quick) await hello(); const r = await s.changes(c.since || 0, quick ? 0 : 25); if (me !== run) return;
          if (r.restarted) { told.clear(); c.since = 0; c.told = null; c.meRev = 0; for (const n of Object.keys(c.novels)) for (const [t, v] of await base(n)) await common(n, t, 0, v.data); await api.saveSettings(); continue; }
          if (r.items.length) { people(r.items); await solo(() => pull(r.items)); counted(r.items); } if (me !== run) return; if (c.since !== r.since) { c.since = r.since; await api.saveSettings(); }
          if (quick || state !== 'ok' || r.items.some(i => split(i.path))) { if (await push()) tell('ok'); } else tell('ok'); if (state === 'ok') { quick = false; pause = 1500; moved(); }
        } catch (e) { if (me !== run) return; if (e.why === 'words' && await remake()) { quick = true; continue; } trouble(e);
          if (e.why === 'offline' && await s.seek(c.at, find).catch(() => false)) { if (me !== run) return; c.last = s.address; await api.saveSettings(); quick = true; continue; } if (me !== run) return;
          await new Promise(r => { const t = setTimeout(r, pause); wake = () => { clearTimeout(t); r(); }; }); pause = Math.min(30000, pause * 1.7); quick = true; } }
    // a server that was put back from a backup has forgotten this space. Whoever made it makes it again, unless it was ended on another device
    async function remake() { if (!c.mine || !api.own()) return false; try { await meet(); if (!T().circles.includes(c)) return false; await api.own().friends.share(c.secret); c.since = 0; c.told = null; c.meRev = 0; return true; } catch { return false; } }
    async function start() { if (on) return; s = await Sync.open({ address: c.last || c.at[0], share: { owner: c.secret }, net }); on = true; loop(); }
    const stop = () => { on = false; run++; clearTimeout(countT); countT = 0; wake(); };
    const line = { c, start, stop, push, beat, moved, wake: () => wake(), get s() { return s; }, get state() { return state; }, get here() { for (const [p, v] of here) if (Date.now() - v.seen > 1e5) here.delete(p); return [...here.values()]; }, drop: n => solo(async () => { const l = [...await base(n)].filter(x => x[1].rev).sort((x, y) => (y[0] === 'n') - (x[0] === 'n')); for (const [t, v] of l) { let r = await s.remove(path(n, t), v.rev); if (!r.ok && r.rev) r = await s.remove(path(n, t), r.rev); await common(n, t, 0, v.data); } }) };
    return line; }
  const kept = new Map(), stripped = (k, t, full) => { const h = kept.get(k); if (h && h[0] === full) return h[1]; const d = TW.strip(t, full); kept.set(k, [full, d]); return d; };

  function begin(c) { c.novels ||= {}; c.who ||= {}; if (!lines.has(c.id)) { const l = Line(c); lines.set(c.id, l); l.start().catch(e => console.warn('together', e)); } return lines.get(c.id); }
  const start = () => { for (const c of T().circles) begin(c); };
  const push = () => { for (const l of lines.values()) l.push(); };
  addEventListener('online', () => lines.forEach(l => l.wake())); document.addEventListener('visibilitychange', () => { for (const l of lines.values()) if (document.hidden) l.beat(true); else { l.wake(); l.beat(); } });
  addEventListener('pagehide', () => lines.forEach(l => l.beat(true))); setInterval(() => { if (document.hidden) return; for (const l of lines.values()) l.beat(); if ([...lines.values()].some(l => l.here.length)) api.mates(); }, 15000);

  // ---- the same list on all of one's own devices
  let meeting = null; const meet = () => meeting ||= (async () => { const own = api.own(); if (!own) return; for (let i = 0; i < 6; i++) { const g = await own.get('together/all'), far = g ? JSON.parse(new TextDecoder().decode(g.bytes)) : null, t = T(); if (!far && !t.circles.length && !t.ended.length) return;
      if (far) { if (far.pid && far.pid !== t.pid) { t.pid = far.pid; for (const c of t.circles) c.told = null; } if (!t.me) t.me = far.me || ''; t.ended = [...new Set([...t.ended, ...far.ended || []])]; for (const c of far.circles || []) if (!t.circles.some(x => x.id === c.id) && !t.ended.includes(c.id)) t.circles.push({ ...c, novels: {}, who: {}, since: 0 }); }
      for (const c of t.circles.filter(c => t.ended.includes(c.id))) { lines.get(c.id)?.stop(); lines.delete(c.id); } t.circles = t.circles.filter(c => !t.ended.includes(c.id)); await api.saveSettings(); start(); api.pane();
      const mine = J({ pid: t.pid, me: t.me, ended: t.ended, circles: t.circles.map(({ id, secret, at, name, mine }) => ({ id, secret, at, name, mine })) }); if (g && TW.canon(mine) === TW.canon(J(far))) return; if ((await own.put('together/all', te.encode(mine), g?.rev || 0)).ok) return; } })().finally(() => meeting = null);
  const meetSoon = () => meet().catch(e => e.why || console.warn('together', e));

  // ---- inviting, saying yes, stopping
  const local = a => /^(https?:\/\/)?(127\.|localhost|\[?::1)/.test(a), WHY = { old: 'The home server has to be updated first. Writing together needs Gravity 1.4.0 or newer.', offline: 'The home server can’t be reached now.', gone: 'That invitation doesn’t work any more. Ask for a new one.', words: 'That invitation doesn’t work any more. Ask for a new one.', full: 'The server’s disk is full.' };
  async function invite() { const own = api.own(); if (!own) throw Object.assign(Error(), { why: 'offline' }); const st = await own.friends.state(); if (!st) throw Object.assign(Error(), { why: 'old' }); const cfg = api.settings().sync, h = await home().catch(() => ({}));
    const at = [...new Set([cfg.last, cfg.address, ...st.at || [], ...h.home || [], ...h.away || [], ...await find().catch(() => [])].filter(a => a && !local(a)).map(a => a.replace(/^http:\/\//, '').replace(/:47931$/, '')))]; if (!at.length) at.push(cfg.address);
    const c = { id: api.id(), secret: Sync.b64(crypto.getRandomValues(new Uint8Array(32))), at, name: '', mine: true, asked: true, novels: {}, who: {}, since: 0, last: cfg.last || cfg.address }; await own.friends.share(c.secret); T().circles.push(c); await api.saveSettings(); begin(c); meetSoon(); return c; }
  const text = c => `${T().me} invites you to write together in Neptunia.\n\nIn Neptunia, open Novel tools, then “Together”, choose “I have an invitation”, and paste this whole message there:\n\n${Invite.write({ id: c.id, secret: c.secret, at: c.at, name: T().me })}`;
  async function accept(o) { const old = T().circles.find(c => c.id === o.id); if (old) return old; let s, err; const secret = o.secret; s = await Sync.open({ address: o.at[0], share: { owner: secret }, net });
    // every address that came along, and then whatever answers on this network and proves that it knows the invitation
    try { await s.check(); } catch (e) { err = e; if (!await s.seek(o.at, find).catch(() => false)) throw err; }
    const c = { id: o.id, secret, at: o.at, name: o.name, novels: {}, who: {}, since: 0, last: s.address, first: true }; T().ended = T().ended.filter(x => x !== o.id); T().circles.push(c); await api.saveSettings(); begin(c); meetSoon(); return c; }
  function arrived(c, n) { if (c.first) { c.first = false; api.saveSettings(); step = ''; api.openNovel(n); api.toast(`“${titleOf(n)}” is open. You and ${nameOf(c) || 'the other writer'} can both write in it now.`); } else api.toast(`“${titleOf(n)}” is shared with ${nameOf(c) || 'you'}.`, () => api.openNovel(n), 'Open'); }
  async function share(c, n, on) { const l = begin(c); if (on) { const o = circleOf(n); if (o && o !== c) return api.toast(`That novel is already shared with ${nameOf(o) || 'somebody'}.`); c.novels[n] = 1; await api.saveSettings(); await l.push(); l.beat(); } else { if (!l.s) return api.toast(WHY.offline); await l.drop(n); delete c.novels[n]; await api.saveSettings(); api.toast('Stopped. You both keep the novel as it is now.'); } api.pane(); api.mates(); }
  async function end(c) { const l = lines.get(c.id); if (c.mine && !api.own()) throw Object.assign(Error(), { why: 'offline' }); T().ended.push(c.id);
    try { if (c.mine) { await meet(); await api.own().friends.unshare(c.secret); } else { await l?.beat(true); if (l?.state !== 'gone') await l?.s?.remove('who/' + T().pid, c.meRev || 0).catch(() => {}); } } finally { l?.stop(); lines.delete(c.id); T().circles = T().circles.filter(x => x !== c); await api.saveSettings(); if (!c.mine) meetSoon(); } }
  // before a novel is deleted for good
  async function forget(n) { const c = circleOf(n); if (!c) return; const l = begin(c); if (l.state === 'gone') { delete c.novels[n]; return; } if (l.state !== 'ok') throw Error('offline'); await l.drop(n); delete c.novels[n]; bases.delete(n); await api.saveSettings(); }

  // ---- the page
  let step = '', msg = '', draft = { name: '', paste: '' }, which = '', share1 = true, sure = '';
  const btn = (k, t, c = 'edge big', x = '') => `<button class="${c}" data-tw="${k}"${x}>${t}</button>`, saying = () => `<p id="twsay" role="alert">${esc(msg)}</p>`, nameField = () => `<label class="twname">Your name, for the other one to see<input type="text" id="twname" maxlength="40" autocomplete="off" value="${esc(draft.name || T().me)}"></label>`;
  const doing = l => { const h = l.here[0]; if (!h) return ''; const S = api.S(); return h.n && S?.id === h.n && S.scenes[h.s] ? `Here now, in “${S.scenes[h.s].name}”` : h.n ? `Here now, in “${titleOf(h.n)}”` : 'Here now'; };
  const status = (c, l) => l.state === 'offline' ? 'The home server can’t be reached now. Keep writing: it all goes over when it answers.' : l.state === 'gone' ? 'This has ended, or the server was set up again. Your novels stay here.' : l.state === 'stuck' ? 'The server had a problem. Neptunia keeps trying.' : l.state !== 'ok' ? 'Connecting' : !others(c).length ? (c.mine ? 'Hasn’t said yes yet' : 'Connected') : doing(l) || 'Not here now';
  function pane() { const t = T();
    if (step === 'join') { const o = Invite.read(draft.paste); return `<h2>I have an invitation</h2><p>Paste the whole message here.</p><textarea id="twpaste" autocomplete="off" spellcheck="false" aria-label="The invitation" placeholder="The invitation">${esc(draft.paste)}</textarea><p id="twfrom" role="status">${o ? `From ${esc(o.name || 'another writer')}.` : ''}</p>${nameField()}<p class="soft">You only see what they share, and they only see what you share.</p>${saying()}<div class="row">${btn('yes', 'Yes, write together', 'fill')}${btn('back', 'Back', 'quiet')}</div>`; }
    if (step === 'invite') return `<h2>Invite someone</h2>${nameField()}${api.S() && !api.isDraft() && !circleOf(api.S().id) ? `<button class="sw" role="switch" aria-checked="${share1}" data-tw="with">Share “${esc(api.S().title)}”<i></i></button><p class="soft">They can read and change its chapters and scenes. Your notes, people, places, ideas and scrap paper stay yours.</p>` : ''}${saying()}<div class="row">${btn('make', 'Make the invitation', 'fill')}${btn('back', 'Back', 'quiet')}</div>`;
    const c = t.circles.find(c => c.id === which);
    if (step === 'send' && c) return `<h2>Send this to them</h2><textarea id="twtext" readonly aria-label="The invitation">${esc(text(c))}</textarea><div class="row">${btn('copy', 'Copy it', 'fill')}${btn('back', 'Done', 'edge')}</div><p>Send it in Sol Light, or any other chat. They paste it into their Neptunia and say yes. That’s all.</p><p class="soft">Whoever has this message can read and change what you share, so send it only to the one you mean.</p>${c.at.some(far) ? '' : '<p class="soft">It works on your home network. For somebody in another house, the home server also needs an address that reaches it from there, such as Tailscale’s.</p>'}`;
    const own = api.settings().sync?.words;
    return `<h2>Write together</h2>${t.circles.length ? '' : '<p>Two people in the same scene, at the same time. You see each other’s words while they’re typed.</p>'}${t.circles.map(c => { const l = begin(c), n = nameOf(c), here = api.list().filter(x => !x.gone || c.novels[x.id]); return `<section class="twc"><h3>${esc(n || 'Your invitation')}</h3><p class="soft" data-twline="${c.id}" role="status">${esc(status(c, l))}</p>${c.mine && !others(c).length ? btn('again', 'Show the invitation', 'edge', ` data-c="${c.id}"`) : ''}${l.state === 'gone' ? '' : `<p style="margin-top:12px">Novels you write in together</p>${here.map(x => `<button class="sw" role="switch" aria-checked="${!!c.novels[x.id]}" data-tw="novel" data-c="${c.id}" data-n="${x.id}">${esc(x.title)}<i></i></button>`).join('') || '<p class="soft">None yet.</p>'}`}${btn('end', sure === c.id ? 'Yes, stop. We both keep the novels' : `Stop writing with ${esc(n || 'them')}`, 'quiet', ` data-c="${c.id}"`)}</section>`; }).join('')}
      ${t.circles.length ? '<p class="soft">Notes, people, places, ideas and scrap paper stay each writer’s own. Versions keeps each scene as it was before the other one wrote.</p><h3>Somebody else</h3>' : ''}${saying()}${btn('join', 'I have an invitation')}${btn('invite', 'Invite someone')}${own || t.circles.length ? '' : '<p class="soft">Only the one who invites needs a home server, or a Windows PC that stays on. Saying yes to an invitation needs nothing.</p>'}`; }
  const far = a => /\.ts\.net/.test(a) || /^(https?:\/\/)?100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a) || !/^(https?:\/\/)?(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[?f[cde])/i.test(a) && /\./.test(a) && !/\.(local|lan|home)(:|$)/.test(a);
  // a small change somewhere else must not disturb somebody who is typing here
  const lively = () => { for (const e of document.querySelectorAll('[data-twline]')) { const l = lines.get(e.dataset.twline); if (l) e.textContent = status(l.c, l); } };
  const say = m => { msg = m; const e = document.getElementById('twsay'); if (e) e.textContent = m; };
  document.addEventListener('input', e => { if (e.target.id === 'twname') draft.name = e.target.value; else if (e.target.id === 'twpaste') { draft.paste = e.target.value; const o = Invite.read(draft.paste); document.getElementById('twfrom').textContent = o ? `From ${o.name || 'another writer'}.` : ''; say(''); } });
  document.addEventListener('click', async e => { const b = e.target.closest('[data-tw]'); if (!b) return; const k = b.dataset.tw, c = T().circles.find(c => c.id === b.dataset.c); if (k !== 'end') sure = '';
    const me = () => { const n = (draft.name || T().me).trim(); if (!n) { say('Type your name first.'); document.getElementById('twname').focus(); return false; } T().me = n; return true; };
    try {
      if (k === 'join' || k === 'invite') { if (k === 'invite' && !api.settings().sync?.words) { api.toast('First choose where your novels meet. Then come back to Together.'); return api.devices(); } step = k; msg = ''; }
      else if (k === 'back') { step = ''; msg = ''; } else if (k === 'with') { share1 = !share1; }
      else if (k === 'make') { if (!me()) return; b.disabled = true; say('Making it'); const n = api.S() && !api.isDraft() && share1 && !circleOf(api.S().id) ? api.S().id : ''; const x = await invite(); if (n) await share(x, n, true); which = x.id; step = 'send'; msg = ''; }
      else if (k === 'again') { which = c.id; step = 'send'; }
      else if (k === 'copy') { const a = document.getElementById('twtext'); try { await navigator.clipboard.writeText(a.value); } catch { a.select(); document.execCommand('copy'); } return api.toast('Copied. Now paste it in a chat with them.'); }
      else if (k === 'yes') { const o = Invite.read(draft.paste); if (!o) return say('That isn’t a whole invitation. Copy the message again, from its first word to its last.'); if (!me()) return; b.disabled = true; say('Connecting'); await accept(o); draft.paste = ''; step = ''; msg = ''; api.toast(`You and ${o.name || 'the other writer'} are connected.`); }
      else if (k === 'novel') { b.disabled = true; await share(c, b.dataset.n, !c.novels[b.dataset.n]); }
      else if (k === 'end') { if (sure !== c.id) sure = c.id; else { sure = ''; b.disabled = true; await end(c); api.mates(); api.toast('Stopped. You both keep the novels as they are now.'); } }
    } catch (x) { console.warn('together', x); const w = step === 'join' && x.why === 'offline' ? 'The other one’s home server doesn’t answer. Is it on? From another house, this device needs Tailscale, as for Sol Light at home.' : WHY[x.why] || 'That didn’t work: ' + (x.message || ''); b.disabled = false; if (step) return say(w); api.toast(w); }
    api.pane(); });

  return { start, push, pane, lively, forget, meet: meetSoon, circleOf, nameOf, moved: () => lines.forEach(l => l.moved()), typing: () => step === 'join' || step === 'invite', waitingOn: () => [...lines.values()].some(l => Object.keys(l.c.novels).length && l.state === 'offline'),
    mates: n => { const c = circleOf(n); return c ? { name: nameOf(c), here: lines.get(c.id)?.here || [], state: lines.get(c.id)?.state } : null; },
    // for syncing.js: is this novel's text going through a shared space right now, what does that space have, and has it been quiet?
    live: n => { const c = circleOf(n); return !!c && lines.get(c.id)?.state === 'ok'; }, quiet: n => Date.now() - (touched.get(n) || 0) > QUIET, QUIET, entry: async (n, t) => (await base(n)).get(t) };
}
