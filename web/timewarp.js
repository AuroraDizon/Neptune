// Time warp: the whole novel as it was at a moment, each time in a file of its own. A snapshot is
// written once and never again: the shell refuses to write over one (shelf.go, Shelf.java). Its name
// says when it was made, why, and how many words it holds: <ms>-<why>-<words>.neptune, packed with
// gzip, whose checksum tells a damaged one. The first one of each writing day, and those made by hand
// or before going back, are also put in Documents, and Neptune never touches them there again.
function TimeWarp(api) { // api: {S(), draft(), doc(), key(), words(), settings(), saveSettings(), toast, esc, pane(), here(id), back(doc), separate(doc, at)}
  const EVERY = 30 * 6e4, DAY = 864e5, KEEP = 30 * DAY, WHY = { a: '', m: 'Kept by you', b: 'Before going back', j: 'Before a large change from another device' }, esc = api.esc;
  const pack = async s => new Response(new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'))).blob(), unpack = b => new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).text();
  const NAME = /^(\d{13})-([ambj])-(\d{1,9})\.neptune$/, okId = v => typeof v === 'string' && /^[A-Za-z0-9-]{1,40}$/.test(v), day = t => new Date(t).toDateString(), two = n => String(n).padStart(2, '0');
  let all = {}, open = '', sure = '', failed = false, busy = Promise.resolve(); // all: novel id -> its snapshots, newest first
  const mark = id => (api.settings().warp ||= {})[id] ||= { at: 0, key: '', copied: '' };
  const hash = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a, 33) ^ c; b = Math.imul(b, 31) + c | 0; } return `${s.length}.${a >>> 0}.${b >>> 0}`; };
  async function look() { const l = await Keep.warps(); all = {}; for (const [id, names] of Object.entries(l)) { const s = names.map(n => NAME.exec(n)).filter(Boolean).map(m => ({ name: m[0], at: +m[1], why: m[2], words: +m[3] })).sort((a, b) => b.at - a.at); if (s.length) all[id] = s; } }
  const stamp = t => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}`; };
  // what the novel holds is taken at once, before anything else can change it; the file follows
  function snap(why = 'a') { if (!api.S() || api.draft() || api.S().gone) return Promise.resolve(false); const id = api.S().id, title = api.S().title, text = api.doc(), key = hash(api.key()), words = api.words(), at = Date.now();
    const p = busy.then(async () => { const m = mark(id); if (why !== 'm' && m.key === key && all[id]?.length) return all[id][0]; let t = Math.max(at, (all[id]?.[0]?.at || 0) + 1), name = `${t}-${why}-${words}.neptune`; const file = await pack(text);
      const copy = why === 'm' || why === 'b' || m.copied !== day(at) ? `${title} ${stamp(at)}` : '';
      const copied = await Keep.warp(id, name, file, copy); if (await unpack(await Keep.warpFile(id, name)) !== text) throw Error('it did not arrive whole');
      const s = { name, at: t, why, words }; (all[id] ||= []).unshift(s); m.at = at; m.key = key; if (copy && copied) m.copied = day(at); failed = false; await thin(id).catch(() => {}); api.saveSettings(); api.pane(); return s; });
    busy = p.catch(e => { console.warn('time warp', e); if (!failed && why !== 'b') api.toast('Time warp could not keep a snapshot. The disk may be full.'); failed = true; api.pane(); }); return p; }
  // for a month every one stays; from older days the last one does. The ones kept by hand or before going back always stay
  async function thin(id) { const l = all[id], old = Date.now() - KEEP; for (let i = l.length - 1; i > 0; i--) { const s = l[i]; if (s.at < old && (s.why === 'a' || s.why === 'j') && day(l[i - 1].at) === day(s.at)) { await Keep.unwarp(id, s.name); l.splice(i, 1); } } }
  const changed = () => mark(api.S().id).key !== hash(api.key());
  function tick() { if (!api.S() || api.draft() || api.S().gone) return; if (Date.now() - mark(api.S().id).at >= EVERY && changed()) snap().catch(() => {}); }
  setInterval(tick, 6e4);
  let lastJoin = 0; const joining = () => { if (Date.now() - lastJoin < 5 * 6e4) return; lastJoin = Date.now(); snap('j').catch(() => {}); };
  // a file may come from anywhere: only what a novel can hold gets in
  function clean(j) { if (j?.neptune !== 1 || !Array.isArray(j.novel?.chapters)) throw Error('not a snapshot'); const str = v => String(v ?? ''), para = p => str(p).replace(/<(?!\/?[bius]>)/g, (m, i) => i === 0 && /^<[ch]>/.test(p) ? m : '&#60;'), text = t => Array.isArray(t) ? t.map(para) : [], n = j.novel, id = v => { if (!okId(v)) throw Error('not a snapshot'); return v; }, arr = v => Array.isArray(v) ? v : [];
    const scenes = {}; for (const [k, s] of Object.entries(j.scenes || {})) if (s) scenes[id(k)] = { name: str(s.name), card: str(s.card), note: str(s.note), text: text(s.text), ...meta(s) };
    // a scene that couldn't be read when the snapshot was made keeps its place
    for (const k of [...n.chapters.flatMap(c => arr(c.scenes)), ...arr(n.deep).map(d => d.scene).filter(Boolean)]) scenes[id(k)] ||= { missing: true };
    const chapters = n.chapters.map(c => ({ id: id(c.id), name: str(c.name), scenes: arr(c.scenes) })), named = l => arr(l).map(p => ({ id: id(p.id), name: str(p.name), text: str(p.text) })); if (!chapters.some(c => c.scenes.length)) throw Error('not a snapshot');
    return { id: id(n.id), title: str(n.title) || 'Untitled novel', ...novelMeta(n), chapters, scenes, people: named(n.people), places: named(n.places), deep: arr(n.deep).map(d => ({ id: id(d.id), at: +d.at || 0, kind: str(d.kind), from: str(d.from), text: text(d.text), ...(d.scene ? { scene: d.scene } : {}) })),
      currents: arr(n.currents).map(c => ({ id: id(c.id), name: str(c.name), color: /^#[0-9a-f]{3,8}$/i.test(c.color) ? c.color : '#6db4f2', at: Object.fromEntries(Object.entries(c.at || {}).filter(([k]) => scenes[k]).map(([k, v]) => [k, str(v)])) })),
      scrap: arr(j.scrap).filter(s => okId(s?.id)).map(s => ({ ...s, text: str(s.text), strokes: arr(s.strokes) })) }; }
  const read = async (id, name) => clean(JSON.parse(await unpack(await Keep.warpFile(id, name))));

  // ---- the page
  const when = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }), num = n => n.toLocaleString('en-US') + (n === 1 ? ' word' : ' words'), date = t => day(t) === day(Date.now()) ? 'Today' : day(t) === day(Date.now() - DAY) ? 'Yesterday' : new Date(t).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
  let shown = 40;
  function rows(id, l, own) { let d = '', out = ''; for (const s of l) { if (day(s.at) !== d) { d = day(s.at); out += `<h3>${date(s.at)}</h3>`; } const k = id + '/' + s.name, on = open === k;
      out += `<button class="hit" data-warp="open" data-k="${k}" aria-expanded="${on}">${when(s.at)}<br><span class="soft">${WHY[s.why] ? WHY[s.why] + ', ' : ''}${num(s.words)}</span></button>${on ? `<div class="row warpdo">${own ? `<button class="fill" data-warp="back" data-k="${k}">Go back to this</button>` : ''}<button class="edge" data-warp="apart" data-k="${k}">Open as a separate novel</button></div>` : ''}`; } return out; }
  function pane() { const S = api.S(), l = all[S.id] || [], gone = Object.keys(all).filter(id => !api.here(id));
    return `<p class="soft">Snapshots of the whole novel. Each is a file of its own, and nothing is ever saved over it. One is made when you open a novel that has changed, and every half hour while you write.</p>${failed ? '<p role="alert">The last snapshot could not be kept. The disk may be full.</p>' : ''}<button class="fill" data-warp="now">Take a snapshot now</button><div id="warps">${rows(S.id, l.slice(0, shown), true) || '<p class="soft" style="margin-top:14px">None yet for this novel.</p>'}${l.length > shown ? '<button class="quiet" data-warp="more">Show older ones</button>' : ''}</div>${gone.length ? `<h2 style="margin-top:26px">Other novels</h2><p class="soft">These were deleted here, or can't be read. Their snapshots are still whole.</p>${gone.map(id => { const s = all[id][0]; return `<div>${rows(id, open.startsWith(id + '/') ? all[id] : [s], false)}<button class="quiet" data-warp="drop" data-k="${id}/">${sure === id ? 'Yes, delete these snapshots for good' : 'Delete its snapshots'}</button></div>`; }).join('')}` : ''}<h3>From a file</h3><p class="soft">The first snapshot of each day, and every one you take yourself, is also in Documents, in Neptune, Time warp. Every snapshot from the last 30 days stays here, and after that the last one of each day. Each device keeps its own.</p><label class="edge file">Open a snapshot file<input type="file" id="warpfile" accept="${Droid ? '*/*' : '.neptune'}"></label>`; }
  const bad = () => api.toast('That snapshot could not be read. Nothing was changed.');
  document.addEventListener('click', async e => { const b = e.target.closest('[data-warp]'); if (!b) return; const k = b.dataset.warp, [id, name] = (b.dataset.k || '').split('/');
    if (k === 'open') { open = open === b.dataset.k ? '' : b.dataset.k; api.pane(); document.querySelector(`[data-k="${b.dataset.k}"]`)?.focus({ preventScroll: true }); }
    else if (k === 'more') { shown += 100; api.pane(); }
    else if (k === 'now') { b.disabled = true; try { if (await snap('m')) api.toast('Snapshot taken.'); else api.toast('Write something first.'); } catch {} api.pane(); }
    else if (k === 'drop') { if (sure !== id) { sure = id; return api.pane(); } sure = ''; for (const s of [...all[id]]) await Keep.unwarp(id, s.name); delete all[id]; api.pane(); }
    else if (k === 'back' || k === 'apart') { b.disabled = true; let doc; try { doc = await read(id, name); } catch (x) { console.warn(x); b.disabled = false; return bad(); } const at = +name.slice(0, 13); open = '';
      if (k === 'apart') return api.separate(doc, stamp(at).replace('.', ':'));
      const S = api.S(); if (id !== S.id) return; try { await snap('b'); } catch { b.disabled = false; return api.toast('Neptunia could not first keep the novel as it is now, so nothing was changed. The disk may be full.'); }
      if (api.S() !== S) return; await api.back(doc); api.pane(); api.toast('You went back. The novel as it was a moment ago is the newest snapshot.'); } });
  document.addEventListener('change', async e => { if (e.target.id !== 'warpfile' || !e.target.files[0]) return; const f = e.target.files[0]; let doc; try { doc = clean(JSON.parse(await unpack(f))); } catch (x) { console.warn(x); e.target.value = ''; return bad(); } api.separate(doc, stamp(f.lastModified || Date.now()).replace('.', ':')); });
  return { look, snap, tick, joining, pane, file: async b => clean(JSON.parse(await unpack(b))), apart: (d, n) => api.separate(d, n), has: id => !!all[id], opened: () => { if (api.S() && !api.draft() && (changed() || !all[api.S().id])) snap().catch(() => {}); } };
}
