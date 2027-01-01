{
const $ = s => document.querySelector(s), root = document.documentElement, body = document.body;
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const VERSION = '1.8.2', HOUR = 36e5;
const NOVEL = BOOK; let n = 0; const uid = () => 's' + Date.now().toString(36) + (n++ % 36).toString(36) + [...crypto.getRandomValues(new Uint8Array(6))].map(x => (x % 36).toString(36)).join('');

// ---------- the novel ----------
// Text is kept as one string per paragraph; the only markup ever stored is <b>, <i>, <u> and <s>,
// and a leading <c> (centered) or <h> (heading) for the whole paragraph.
function sample(BOOK = NOVEL) {
  const S = { id: uid(), title: BOOK.title, chapters: [], scenes: {}, people: (BOOK.people || []).map(p => ({ id: uid(), ...p })), places: (BOOK.places || []).map(p => ({ id: uid(), ...p })), deep: (BOOK.deep || []).map(d => ({ id: uid(), at: Date.now() - d.h * HOUR, kind: d.kind, from: d.from, text: d.text.map(esc) })),
    look: { paper: 'night', face: 'book', size: 21, wide: 34, focus: false, type: false, sky: 'planet', glass: true }, tab: 'Chapters', scrap: (BOOK.scrap || []).map((t, i) => ({ id: uid(), text: t, strokes: [] })), scrapAt: 0 };
  for (const c of BOOK.chapters) {
    const ids = c.scenes.map(s => { const id = uid();
      S.scenes[id] = { name: s.name, card: s.card, note: s.note, text: s.text.map(esc), oldIn: true, old: (s.old || []).map(o => ({ at: Date.now() - o.h * HOUR, label: o.label, text: o.text.map(esc) })) };
      return id; });
    S.chapters.push({ id: uid(), name: c.name, scenes: ids });
  }
  S.cur = S.chapters[0].scenes[0]; S.currents = BOOK.currents ? flowIn(S) : []; return S;
}
const flowIn = S => BOOK.currents.map((c, i) => ({ id: uid(), name: c.name, color: WATER[i], at: Object.fromEntries(Object.entries(S.scenes).filter(([, s]) => s.name in c.at).map(([id, s]) => [id, c.at[s.name]])) }));
let S, viewing = null, query = '';

// ---------- keeping it ----------
// A novel on disk is a folder of small files (see shelf.go); S is the one that is open. What belongs to
// this device, such as the look and the place in each novel, is in settings.json.
let settings = {}, list = [], draft = false; // list: every novel's {id, title, gone}; draft: nothing worth keeping yet
const LOOK = { paper: 'night', face: 'book', size: 21, lead: 1.68, wide: 34, focus: false, type: false, sky: 'planet', glass: true, dent: true, just: false, count: true, binder: true, bw: 290, shut: false, whole: false, bar: 'near', spell: true, curly: true, goal: 0, own: ['#0b0d12', '#ece6da', '#d9a860'], world: 'blue', turn: true, bright: 100, many: 100, frost: 22, clear: 48, news: true };
const written = new Map(), J_ = JSON.stringify; // what each file on disk holds now
const novelDoc = S => J_({ id: S.id, title: S.title, ...(S.gone ? { gone: S.gone } : {}), chapters: S.chapters, people: S.people, places: S.places, deep: S.deep, currents: S.currents, ...novelMeta(S) });
const sceneDoc = s => J_({ name: s.name, card: s.card, note: s.note, text: s.text, ...meta(s) });
const daysDoc = S => J_({ days: S.days, day: S.day, by: S.by });
const oldKey = s => s.old.length + ':' + s.old.map(o => o.at + (o.label || '')).join();
const texted = S => Object.values(S.scenes).some(s => s.text.length || s.card || s.note);
function person(N) { // gives a novel what belongs to this device
  const at = (settings.at ||= {})[N.id] || {}; N.look = settings.look = { ...LOOK, ...settings.look }; N.voice = settings.voice ||= { voice: '', rate: 1 }; N.tab = settings.tab in NAMES ? settings.tab : 'Chapters'; N.pdf = settings.pdf || null;
  N.cur = N.scenes[at.cur] && N.chapters.some(c => c.scenes.includes(at.cur)) ? at.cur : N.chapters.flatMap(c => c.scenes)[0]; N.side = at.side || null; N.scrapAt = at.scrapAt || 0; N.fold = new Set(at.fold || []); N.read = at.read || { way: settings.way || 'pages' };
  N.days ||= {}; N.others ||= {}; N.by ||= {}; N.byMine ||= {}; N.byThem ||= {}; N.deep ||= []; N.currents ||= []; N.people ||= []; N.places ||= []; if (!N.scrap?.length) N.scrap = [scrap.fresh()]; return N; }
function settle() { if (!S) return; settings.look = S.look; settings.voice = S.voice; settings.tab = S.tab; settings.pdf = S.pdf; settings.way = S.read.way; if (!draft) { settings.novel = S.id; settings.at[S.id] = { cur: S.cur, side: S.side, scrapAt: S.scrapAt, read: S.read, ...(S.fold.size ? { fold: S.chapters.map(c => c.id).filter(x => S.fold.has(x)) } : {}) }; } }
async function build(id) { const [n, scenes, days, sheets] = await Promise.all([Keep.read(id + '/novel.json'), Keep.folder(id, 'scenes'), Keep.folder(id, 'days'), Keep.read(id + '/scrap.json')]); if (!n?.chapters) throw Error('unreadable');
  const N = { ...n, scenes: {}, scrap: sheets, others: {} }; for (const k of ['people', 'places']) for (const p of N[k]) p.id ||= uid();
  for (const [k, v] of Object.entries(scenes)) N.scenes[k] = v?.text ? { ...v, old: [] } : lost();
  for (const k of [...N.chapters.flatMap(c => c.scenes), ...N.deep.map(d => d.scene).filter(Boolean)]) N.scenes[k] ||= lost(); if (!N.chapters.some(c => c.scenes.length)) { const k = uid(); N.scenes[k] = { name: 'New scene', card: '', note: '', text: [], old: [], oldIn: true }; N.chapters.push({ id: uid(), name: 'New chapter', scenes: [k] }); }
  const own = days[settings.device]; N.days = own?.days; N.day = own?.day; N.by = own?.by && Tally.clean(own.by); byOthers(N, days); return N; }
const byOthers = (N, days) => { const g = Tally.gather(days, settings.device); N.others = g.others; N.byMine = g.mine; N.byThem = g.people; };
// a scene whose file can't be read is shown, but never written over
const lost = () => ({ name: 'A scene that could not be read', card: '', note: '', text: [], old: [], lost: true });
function older(s, id) { if (s.oldIn || s.oldGo) return; s.oldGo = Keep.read(`${S.id}/history/${id}.json`).then(l => { s.old = [...s.old, ...(l || [])]; s.oldIn = true; thin(s); if (S.scenes[id] === s && S.tab === 'Versions') drawPane(); save(); }, () => { s.oldGo = null; }); }
let timer, saved = true;
function save() { $('#saved').textContent = 'Saving'; clearTimeout(timer); timer = setTimeout(store, 350); }
function store() { clearTimeout(timer); if (!S) return Promise.resolve(); settle(); const jobs = [], put = (p, t) => { if (written.get(p) === t) return; written.set(p, t); jobs.push(Keep.text(p, t).catch(e => { if (written.get(p) === t) written.delete(p); throw e; })); };
  if (draft && !texted(S)) { put('settings.json', J_(settings)); return Promise.allSettled(jobs); } if (draft) { draft = false; list.push({ id: S.id, title: S.title }); settle(); }
  for (const [id, s] of Object.entries(S.scenes)) { if (s.lost && !s.text.length) continue; put(`${S.id}/scenes/${id}.json`, sceneDoc(s)); const h = `${S.id}/history/${id}.json`, k = oldKey(s); if (s.oldIn && written.get(h) !== k && (s.old.length || written.has(h))) { written.set(h, k); jobs.push(Keep.text(h, J_(s.old)).catch(e => { written.delete(h); throw e; })); } }
  put(S.id + '/scrap.json', J_(S.scrap)); put(`${S.id}/days/${settings.device}.json`, daysDoc(S)); const m = list.find(x => x.id === S.id); if (m) { m.title = S.title; m.gone = S.gone; }
  // the order of the novel goes last, so that it never names a scene that isn't there
  const rest = () => { put(S.id + '/novel.json', novelDoc(S)); put('settings.json', J_(settings)); }; const own = S; if (leaving || !jobs.length) rest();
  return (async () => { try { for (let k = 0; k < jobs.length; k++) await jobs[k]; if (S === own && !leaving) { const n = jobs.length; rest(); for (let k = n; k < jobs.length; k++) await jobs[k]; } done(true); } catch (e) { console.warn(e); done(false); timer = setTimeout(store, 5000); } })(); }
function done(good) { saved = good; $('#saved').textContent = good ? 'Saved' : 'Not saved: the disk may be full'; body.classList.toggle('bad', !good); if (good) { copyLater(); syncing.push(); together.push(); } }
addEventListener('pagehide', () => { leaving = true; store(); leaving = false; });

// the ordinary files in Documents: a Word copy, and on Windows a text file for each scene
let copyT, copying = false, copied = '', heldTold = false; const seen = {};
const copyLater = (ms = 6000) => { clearTimeout(copyT); copyT = setTimeout(copy, ms); };
async function copy() { if (copying || !S || draft || S.gone || !texted(S)) return; const N = S, scenes = N.chapters.flatMap(c => c.scenes.map(id => ({ ID: id, Chapter: c.name + '\0' + c.id, Name: N.scenes[id].name, Text: N.scenes[id].text.map(plain).join('\n\n'), Seen: seen[id] || '' }))), key = N.id + novelDoc(N) + J_(Object.values(N.scenes).map(s => [s.name, s.text])); if (key === copied) return;
  copying = true; try { const r = await Keep.out(N.id, { Title: N.title, Scenes: scenes }, wordFile(N.title, N.chapters.map(c => ({ name: c.name, scenes: c.scenes.map(id => N.scenes[id].text) })))); if (r.busy) { if (!heldTold) { heldTold = true; toast(`“${r.busy}” is open in another program. Its copy is updated when you close it.`); } copyLater(20000); } else { copied = key; heldTold = false; } if (r.at) S.at = r.at; } catch (e) { console.warn('copy', e); copyLater(60000); } finally { copying = false; } }
// a scene changed in its text file by another program
async function outside() { if (Droid || !S || draft || copying) return; const N = S; let l; try { l = await Keep.outside(N.id); } catch { return; } if (S !== N) return; let names = [];
  const lines = t => t.split(/\n+/).map(x => x.trimEnd()).filter(x => x.trim());
  for (const o of l) { const s = S.scenes[o.id]; if (!s) continue; const now = s.text.filter(p => plain(p).trim()), flat = now.map(p => plain(p).trimEnd()), t = merge3(lines(o.base), flat, lines(o.text)).flatMap(x => x.t || [...x.a, ...x.b]), m = new Map([...pairs(flat, t)].map(([a, b]) => [b, a])); version(s, 'Before the change to its file', s.text, o.id); setText(o.id, t.map((p, i) => m.has(i) ? now[m.get(i)] : esc(p))); seen[o.id] = o.seen; names.push(s.name); }
  if (names.length) { store(); copied = ''; copyLater(300); toast(`Brought in the changes you made to ${names.length === 1 ? '“' + names[0] + '”' : names.length + ' scenes'} outside Neptunia.`); if (S.tab === 'Chapters') drawPane(); } }
setInterval(() => { if (!document.hidden) outside(); }, 4000);

// new words for a scene from somewhere else; on the page only the paragraphs that differ are touched, so the cursor stays
// a space at the very end of a paragraph would vanish when it's put on the page, and the next letter would stick to the word before
const firm = t => show(t.map(p => p.replace(/ (?=(?:<\/[bius]>)*$)/, '\u00a0')));
function setText(id, text) { const s = S.scenes[id]; s.text = text; delete s.lost; const el = viewing ? null : id === S.cur ? page : sideScene() && id === S.side ? page2 : null; if (!el) { if (id === S.cur) counts(); const st = document.querySelector(`[data-still="${id}"] .page`); if (st) st.innerHTML = still(text); return; } const cur = read(el), kids = [...el.children], m = pairs(cur, text), sel = getSelection(), at = el.contains(sel.anchorNode) ? sel.anchorNode : null;
  if (kids.length < cur.length || !kids.every(k => k.nodeName === 'P')) { el.innerHTML = firm(text) || '<p><br></p>'; empty(el); counts(id); return; }
  const back = new Map([...m].map(([a, b]) => [b, a])), box = document.createElement('div'); box.innerHTML = firm(text); const fresh = [...box.children]; let k = 0, held = null;
  if (at) { const i = kids.findIndex(p => p.contains(at)); if (i >= 0 && i < cur.length && !m.has(i)) { const q = new Range(); q.setStart(kids[i], 0); q.setEnd(at, sel.anchorOffset); let j = 0; for (let x = i - 1; x >= 0; x--) if (m.has(x)) { j = m.get(x) + 1; break; } let c = q.toString().length; const was = plain(cur[i]), l = i + 1 < cur.length && m.has(i + 1) ? m.get(i + 1) - 1 : -1; if (l >= j && l < text.length && !alike(was, plain(text[j]))) j = l; const now = plain(text[j] ?? ''), [a, z] = edge(was, now); if (c > was.length - z || c === was.length - z && c > a) c += now.length - was.length; else if (c > a) c = Math.min(c, now.length - z); held = [j, Math.max(0, c)]; } }
  let ref = kids[0] || null; for (let j = 0; j < text.length; j++) { if (back.has(j)) { while (k < back.get(j)) kids[k++].remove(); ref = kids[k++].nextSibling; } else { const next = k < cur.length ? kids[k] : ref && ref.parentNode === el ? ref : null; el.insertBefore(fresh[j], next); if (!next) ref = null; } }
  while (k < cur.length) kids[k++].remove(); if (!el.firstChild) el.innerHTML = '<p><br></p>';
  if (held) { const p = el.children[Math.min(held[0], el.children.length - 1)], w = document.createTreeWalker(p, 4); let left = held[1], n, last = null; while ((n = w.nextNode())) { last = n; if (left <= n.length) break; left -= n.length; } last ? sel.collapse(last, Math.min(left, last.length)) : sel.collapse(p, 0); }
  empty(el); counts(id); mates(); }

const plain = h => h.replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c));
// counted once: a scene's words are a new list whenever they change, except where some are put in between
const counted = new WeakMap(), words = t => { const c = counted.get(t); if (c && c[0] === t.length) return c[1]; const n = wordsIn(t); counted.set(t, [t.length, n]); return n; };
const wordsIn = t => (t.map(plain).join(' ').match(/\S+/g) || []).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
const num = x => x.toLocaleString('en-US'), count = x => num(x) + (x === 1 ? ' word' : ' words');
const order = () => S.chapters.flatMap(c => c.scenes), chapOf = id => S.chapters.find(c => c.scenes.includes(id));
const when = t => { const d = new Date(t), days = Math.round((new Date().setHours(0,0,0,0) - new Date(t).setHours(0,0,0,0)) / 864e5);
  return (days === 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })) + ', ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); };

function read(el) { // page -> paragraphs
  const out = []; let cur = null;
  let mark = ''; const put = t => { if (cur === null) cur = ''; cur += t; }, end = () => { if (cur !== null) out.push(mark + cur); cur = null; };
  const walk = (node, b, i, u, s) => { for (const c of node.childNodes) {
    if (c.nodeType === 3) { let t = esc(c.data.replace(/\u00a0/g, ' ')); if (t) put((b ? '<b>' : '') + (i ? '<i>' : '') + (u ? '<u>' : '') + (s ? '<s>' : '') + t + (s ? '</s>' : '') + (u ? '</u>' : '') + (i ? '</i>' : '') + (b ? '</b>' : '')); }
    else if (c.nodeName === 'BR') { if (c.nextSibling) { put(''); end(); } else put(''); }
    else if (/^(P|DIV|LI|H\d|BLOCKQUOTE)$/.test(c.nodeName)) { end(); mark = c.classList.contains('c') ? '<c>' : c.classList.contains('h') ? '<h>' : ''; walk(c, b, i, u, s); put(''); end(); mark = ''; }
    else if (c.nodeType === 1) walk(c, b || /^(B|STRONG)$/.test(c.nodeName) || +c.style.fontWeight >= 600, i || /^(I|EM)$/.test(c.nodeName) || c.style.fontStyle === 'italic', u || c.nodeName === 'U' || /underline/.test(c.style.textDecoration), s || /^(S|STRIKE|DEL)$/.test(c.nodeName) || /line-through/.test(c.style.textDecoration));
  } };
  walk(el, false, false); end();
  while (out.length && !plain(out[out.length - 1]).trim()) out.pop();
  return out;
}
const show = t => t.map(p => { const k = /^<([ch])>/.exec(p)?.[1], x = k ? p.slice(3) : p; return `<p${k ? ` class="${k}"` : ''}>${x || '<br>'}</p>`; }).join('');

// ---------- the page ----------
const page = $('#page'), page2 = $('#page2'), desk = $('#desk');
let last = page; // the page last written on
const sideScene = () => S.side && S.side !== 'scrap' && S.side !== 'pdf'; // or scrap paper, or a PDF
const idOf = el => el === page2 ? S.side : S.cur, act = () => last === page2 && sideScene() ? page2 : page;
function empty(el = page) { el.classList.toggle('none', !el.textContent); }
function drawSide() {
  if (sideScene() && (!order().includes(S.side) || S.side === S.cur)) S.side = null; const paper = S.side === 'scrap', pdf = S.side === 'pdf';
  $('#desk2').hidden = !S.side; body.classList.toggle('split', !!S.side); if (!pdf || !$('#pdfbig').hidden) { $('#sidepdf').innerHTML = ''; } if (!S.side) { last = page; bottom(); return; }
  $('#sidebar').innerHTML = `<select id="sideset" aria-label="What is beside your page"><option value="scrap"${paper ? ' selected' : ''}>Scrap paper</option><option value="pdf"${pdf ? ' selected' : ''}>A PDF or Tempest notebook</option>${S.chapters.map(c => `<optgroup label="${esc(c.name)}">${c.scenes.map(id => `<option value="${id}"${id === S.side ? ' selected' : ''}${id === S.cur ? ' disabled' : ''}>${esc(S.scenes[id].name)}</option>`).join('')}</optgroup>`).join('')}</select>${paper || pdf ? '' : '<button class="edge" data-do="swap">Swap</button>'}<button class="x" data-do="unside" aria-label="Close this side">${X}</button>`;
  body.classList.toggle('haspdf', pdf); $('#sidepdf').hidden = !pdf; $('#sidescrap').hidden = !paper; $('#desk2 .sheet').hidden = paper || pdf; if (pdf) { if (last === page2) last = page; page2.innerHTML = $('#sidescrap').innerHTML = ''; if ($('#pdfbig').hidden && !$('#sidepdf').firstChild) pdfs.mount($('#sidepdf')); bottom(); return; } if (paper) { if (last === page2) last = page; page2.innerHTML = ''; scrap.mount($('#sidescrap'), false, true); bottom(); return; } $('#sidescrap').innerHTML = '';
  page2.innerHTML = show(S.scenes[S.side].text) || '<p><br></p>'; empty(page2); bottom();
}
function drawPage(top) {
  const s = S.scenes[S.cur], c = chapOf(S.cur), o = viewing; older(s, S.cur); if (sideScene() && S.scenes[S.side]) older(S.scenes[S.side], S.side);
  $('#where').textContent = `${S.title}, ${c.name}`;
  $('#sname').textContent = s.name; page.innerHTML = show(o ? o.text : s.text) || '<p><br></p>'; empty();
  page.contentEditable = o ? 'false' : 'true'; $('#sname').contentEditable = o ? 'false' : 'true';
  $('#oldbar').hidden = !o;
  if (o) $('#oldbar').innerHTML = `<span>You are looking at an older version: ${esc(o.label || when(o.at))}</span><button class="fill" data-do="bring">Bring it back</button><button class="edge" data-do="now">Return to today's</button><button class="quiet" data-do="toss">Throw away</button>`;
  const all = order(), nx = all[all.indexOf(S.cur) + 1]; around(o);
  $('#next').hidden = !nx || !!o || (S.look.whole && c.scenes.includes(nx)); if (nx) $('#next').textContent = 'Next: ' + S.scenes[nx].name;
  mates(); together.moved(); if (top) desk.scrollTop = $('#above').firstChild ? $('#where').offsetTop - 26 : 0; drawSide();
}
// The whole chapter together: the scenes around the open one are shown in place, and a click in one of them goes on writing there
const still = t => show(t) || '<p class="soft">Not written yet</p>';
function around(o) { const l = S.look.whole && !o ? chapOf(S.cur).scenes : [], i = l.indexOf(S.cur), part = id => `<section class="still" data-still="${id}"><h2>${esc(S.scenes[id].name)}</h2><div class="page">${still(S.scenes[id].text)}</div></section>`; $('#above').innerHTML = l.slice(0, Math.max(0, i)).map(part).join(''); $('#below').innerHTML = i < 0 ? '' : l.slice(i + 1).map(part).join(''); }
function cursor(p, left) { const w = document.createTreeWalker(p, 4), sel = getSelection(); let n, last = null; while ((n = w.nextNode())) { last = n; if (left <= n.length) break; left -= n.length; } last ? sel.collapse(last, Math.min(left, last.length)) : sel.collapse(p, 0); }
const caretY = () => { const s = getSelection(); if (!s.rangeCount) return null; const r = s.getRangeAt(0), q = r.getClientRects()[0] || (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).getBoundingClientRect(); return { top: q.top, bottom: q.top + Math.min(q.height, S.look.size * 1.6) }; };
$('#sheet').addEventListener('click', e => { const box = e.target.closest('[data-still]'); if (!box || !getSelection().isCollapsed) return; const id = box.dataset.still, pg = box.querySelector('.page'), y = e.clientY, at = document.caretPositionFromPoint?.(e.clientX, y), node = at?.offsetNode || document.caretRangeFromPoint?.(e.clientX, y)?.startContainer, off = at ? at.offset : document.caretRangeFromPoint?.(e.clientX, y)?.startOffset;
  let i = node ? [...pg.children].findIndex(p => p.contains(node)) : -1, k = 0; if (i >= 0) { const q = new Range(); q.setStart(pg.children[i], 0); q.setEnd(node, off); k = q.toString().length; } if (!S.scenes[id].text.length) i = k = 0; into(id, i, k, y); });
function into(id, i, k, y) { open(id, true); const p = page.children[i < 0 ? 0 : Math.min(i, page.children.length - 1)]; page.focus({ preventScroll: true }); cursor(p, k); const c = caretY(); if (c) desk.scrollTop += c.top - y + (c.bottom - c.top) / 2; here(); }
page.addEventListener('keydown', e => { if (!S.look.whole || viewing || !/^Arrow(Up|Down)$/.test(e.key) || e.shiftKey || e.ctrlKey || e.altKey || !getSelection().isCollapsed) return; const l = chapOf(S.cur).scenes, up = e.key === 'ArrowUp', id = l[l.indexOf(S.cur) + (up ? -1 : 1)], c = caretY(); if (!id || !c) return;
  const r = (up ? page.firstElementChild : page.lastElementChild)?.getBoundingClientRect(), h = S.look.size * .9; if (!r || (up ? c.top - r.top : r.bottom - c.bottom) > h) return; e.preventDefault(); const t = S.scenes[id].text; into(id, up ? t.length - 1 : 0, up && t.length ? plain(t.at(-1)).length : 0, c.top + (up ? -h * 2 : h * 2)); });
function open(id, stay) { reader.stop(); viewing = null; last = page; if (id === S.side) S.side = S.cur; S.cur = id; save(); drawPage(!stay); drawPane(); binder.show(id); binder.visited(id); if (finder.on) finder.soon(); }
let calm;
let nearT; const near = (on, ms) => { clearTimeout(nearT); body.classList.toggle('near', on); if (on && ms) nearT = setTimeout(() => body.classList.remove('near'), ms); };
function writing(on) { if (on && $('#bar').matches(':hover')) return; if (on) near(false); body.classList.toggle('writing', on && !body.classList.contains('tools')); }
function here() {
  const sel = getSelection(), page = [$('#page'), page2].find(x => sel.anchorNode && x.contains(sel.anchorNode)); if (!page) return; const desk = page.closest('.desk');
  let p = sel.anchorNode; while (p && p.parentNode !== page) p = p.parentNode;
  for (const x of page.querySelectorAll('.here')) if (x !== p) x.classList.remove('here');
  p?.classList?.add('here'); if (page.id === 'page') together.moved();
  if (S.look.type && sel.rangeCount) { const r = sel.getRangeAt(0).getClientRects()[0] || p?.getBoundingClientRect?.(); if (r) { const v = desk.getBoundingClientRect(); desk.scrollTop += r.top - v.top - v.height * .45; } }
}
try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch {}
// Versions keep themselves: the text as it was before the first change of a sitting, then every ten minutes of writing, and before
// any large cut. The newest fifty stay, and beyond those the last one of each day, for a hundred days; copies kept by hand are extra and stay until they are thrown away.
const NEW = 50, DAYS = 100, GAP = 10 * 6e4;
const idFor = s => Object.keys(S.scenes).find(k => S.scenes[k] === s);
function thin(s, keep = NEW, days = DAYS) { let k = 0, d = 0, day; s.old = s.old.filter(o => { if (!o.auto || ++k <= keep) return true; const x = new Date(o.at).toDateString(); if (x === day) return false; day = x; return ++d <= days; }); }
function version(s, label, text = s.text, id = idFor(s)) { older(s, id); if (!text.length || s.old[0]?.text.join('\n') === text.join('\n')) return false; s.old.unshift({ at: Date.now(), auto: true, label, text: [...text] }); thin(s); if (S.tab === 'Versions') drawPane(); return true; }
function snapshot(s, was, n) {
  const now = Date.now(), cut = n - words(s.text) >= 25; if (!n || (!cut && now - (s.snap || 0) < GAP)) return; s.snap = now;
  version(s, '', was);
}
// The day's goal counts words written on the page today, less the ones deleted. Reaching it is answered once a day.
const today = () => { const k = new Date().toDateString(); if (S.day?.k !== k) S.day = { k, n: 0, done: false }; return S.day; };
let sinking = false; // words moved to Ideas were still written today
const dayKey = ago => { const d = new Date(); d.setDate(d.getDate() - ago); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const wroteToday = () => today().n + (S.others[dayKey(0)] || 0);
const reached = () => { const d = today(); if (S.look.goal && !d.done && wroteToday() >= S.look.goal) { d.done = true; aurora(); } };
for (const page of [$('#page'), page2]) {
page.addEventListener('focus', () => { last = page; bottom(); });
page.addEventListener('beforeinput', e => { if (!S.look.curly || e.inputType !== 'insertText' || !/^["']$/.test(e.data || '')) return; const r = getSelection().getRangeAt(0), b = r.startOffset ? r.startContainer.textContent?.[r.startOffset - 1] : ''; e.preventDefault(); const open = !b || /[\s(\[—–“‘]/.test(b); document.execCommand('insertText', false, e.data === '"' ? (open ? '“' : '”') : open ? '‘' : '’'); });
page.addEventListener('input', () => { const cur = idOf(page); if (reader.open) reader.stop(); const was = S.scenes[cur].text, w = words(was); S.scenes[cur].text = read(page); snapshot(S.scenes[cur], was, w); if (!sinking) { const d = words(S.scenes[cur].text) - w; today().n = Math.max(0, today().n + d); if (d) { const l = S.by[dayKey(0)] ||= {}; l[cur] = (l[cur] || 0) + d; } } S.days[dayKey(0)] = today().n; reached(); const g = $('#sofar'); if (g) g.textContent = sofar(); empty(page); save(); writing(true); here(); counts(cur); if (finder.on) finder.soon(); });
page.addEventListener('keyup', here); page.addEventListener('click', here);
page.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) setTimeout(() => { const p = paras(page)[0]; if (p && /\b[ch]\b/.test(p.className) && !p.textContent) { p.classList.remove('c', 'h'); page.dispatchEvent(new Event('input')); } }); });
page.addEventListener('paste', e => { e.preventDefault();
  const t = e.clipboardData.getData('text/plain').replace(/\r/g, '').split(/\n+/);
  t.forEach((x, i) => { if (i) document.execCommand('insertParagraph'); if (x) document.execCommand('insertText', false, x); }); });
page.addEventListener('drop', e => e.preventDefault());
}
$('#sname').addEventListener('input', e => { S.scenes[S.cur].name = e.target.textContent.trim() || 'Untitled scene'; const l = document.querySelector(`#list .go[data-open="${S.cur}"] span`); if (l) l.textContent = S.scenes[S.cur].name; binder.draw(); save(); });
$('#sname').addEventListener('blur', () => { $('#sname').textContent = S.scenes[S.cur].name; });
$('#sname').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); page.focus(); } });
$('#sname').addEventListener('paste', e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\s+/g, ' ')); });
let mx, my;
addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; if (mx !== undefined && Math.hypot(e.clientX - mx, e.clientY - my) > 6) writing(false); mx = e.clientX; my = e.clientY; const atNext = !$('#next').hidden && my > $('#next').getBoundingClientRect().top - 40 && !$('#desk').querySelector('.page:hover'); if (my < 90 || atNext) near(true); else if (body.classList.contains('near')) near(true, 900); });
addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' && !e.target.closest?.('.page')) { writing(false); near(true, 5000); } });
$('#next').onclick = () => { const a = order(); open(a[a.indexOf(S.cur) + 1]); };
// Just write: the whole screen, and nothing on it but the words. Escape or the top of the screen brings the rest back.
function only(on) { tools(false); near(false); finder.shut(); body.classList.toggle('only', on); dock(); $('#full').textContent = on ? 'Leave full screen' : 'Just write'; if (on) { page.focus(); toast('Press Escape to come back, or go to the top of the screen.'); if (Droid) Droid.full(true); else if (document.fullscreenEnabled) root.requestFullscreen().catch(() => {}); } else if (Droid) Droid.full(false); else if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
for (const [k, v] of [['#reading', 'Read it like a book'], ['#readme', 'Read to me, aloud'], ['#full', 'Just write: only the words, on the whole screen']]) $(k).title = v;
$('#full').onclick = () => only(!body.classList.contains('only'));
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && body.classList.contains('only')) only(false); });

// ---------- the toolbar ----------
const BAR = [['undo', 'Undo', 'M4 8h8a4.5 4.5 0 0 1 0 9H8M4 8l4-4M4 8l4 4'], ['redo', 'Redo', 'M16 8H8a4.5 4.5 0 0 0 0 9h4M16 8l-4-4M16 8l-4 4'], 0, ['bold', 'Bold', '<b>B</b>'], ['italic', 'Italic', '<i>I</i>'], ['underline', 'Underline', '<u>U</u>'], ['strikeThrough', 'Strike out', '<s>S</s>'], 0,
  ['h', 'Heading', 'M4 4v12M12 4v12M4 10h8M15 10l2-1v7'], ['c', 'Center', 'M3 5h14M6 10h8M3 15h14'], ['break', 'Scene break', 'M4 10h.01M10 10h.01M16 10h.01'], 0, ['split', 'Side by side', 'M3 4h14v12H3zM10 4v12'], ['find', 'Find and replace (Ctrl+F)', 'M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11M13 13l4 4'],
  1, ['whole', 'The whole chapter together', 'M5 2.5h10M5 6h10M5 9.5h10M5 13h10M5 16.5h6'], ['board', 'Cards', 'M3 4h6v5H3zM11 4h6v5h-6zM3 11h6v5H3zM11 11h6v5h-6z'], ['outline', 'Outline', 'M3 5h2M8 5h9M5 10h2M10 10h7M5 15h2M10 15h7']];
$('#bar').innerHTML = BAR.map(b => !b ? '<hr>' : b === 1 ? '<hr class="wideonly">' : `<button${/^(whole|board|outline)$/.test(b[0]) ? ' class="wideonly"' : ''} data-bar="${b[0]}" aria-label="${b[1]}" title="${b[1]}">${b[2][0] === '<' ? b[2] : `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="${b[0] === 'break' ? 3 : 1.6}" stroke-linecap="round" stroke-linejoin="round"><path d="${b[2]}"/></svg>`}</button>`).join('') + '<hr class="wideonly fontset"><select id="bface" class="wideonly fontset" aria-label="Font" title="Font"></select><button class="wideonly fontset" data-bar="less" aria-label="Smaller letters" title="Smaller letters">A−</button><button class="wideonly fontset" data-bar="larger" aria-label="Larger letters" title="Larger letters">A+</button>';
$('#bar').addEventListener('mousedown', e => { if (!e.target.closest('select')) e.preventDefault(); }); // the words stay selected
const paras = el => { const r = getSelection().rangeCount && getSelection().getRangeAt(0); return r && el.contains(r.startContainer) ? [...el.children].filter(p => { if (!r.intersectsNode(p)) return false; if (r.collapsed) return true; const q = new Range(); q.selectNodeContents(p); q.setEnd(r.endContainer, r.endOffset); return !p.contains(r.endContainer) || p.contains(r.startContainer) || !!q.toString(); }) : []; };
$('#bar').addEventListener('click', e => { const k = e.target.closest('[data-bar]')?.dataset.bar, el = act(); if (!k) return; if (k === 'split') { if (S.side) return DO.unside(); const a = order(); S.side = a[a.indexOf(S.cur) + 1] || 'scrap'; viewing = null; save(); return redraw(); } if (k === 'find') return finder.on ? finder.shut() : finder.open(true); if (k === 'whole') { S.look.whole = !S.look.whole; if (boardUp()) DO.unboard(); if (outline.open) DO.unoutline(); save(); drawPage(true); return marks(); } if (k === 'board') return boardUp() ? DO.unboard() : DO.board(); if (k === 'outline') return outline.open ? DO.unoutline() : DO.outline(); if (k === 'less' || k === 'larger') { S.look.size = Math.max(14, Math.min(44, S.look.size + (k === 'less' ? -1 : 1))); look(); save(); if (S.tab === 'Settings') drawPane(); return; } if (viewing) return;
  if (!el.contains(getSelection().anchorNode)) { el.focus(); getSelection().selectAllChildren(el); getSelection().collapseToEnd(); }
  if (k === 'h' || k === 'c') { const ps = paras(el), on = !ps.every(p => p.classList.contains(k)); for (const p of ps) { p.classList.remove('h', 'c'); p.classList.toggle(k, on); } el.dispatchEvent(new Event('input')); }
  else if (k === 'break') { const last = paras(el).pop(); if (last) getSelection().collapse(last, last.childNodes.length); document.execCommand('insertParagraph'); document.execCommand('insertText', false, '* * *'); paras(el)[0]?.classList.add('c'); document.execCommand('insertParagraph'); paras(el)[0]?.classList.remove('c', 'h'); el.dispatchEvent(new Event('input')); }
  else document.execCommand(k);
  marks(); });
function marks() { const el = act(), sel = getSelection(), inn = sel.anchorNode && el.contains(sel.anchorNode), p = inn ? paras(el) : []; for (const b of document.querySelectorAll('[data-bar]')) { const k = b.dataset.bar; if (/^(bold|italic|underline|strikeThrough)$/.test(k)) b.setAttribute('aria-pressed', !!inn && document.queryCommandState(k)); else if (k === 'h' || k === 'c') b.setAttribute('aria-pressed', !!p.length && p.every(x => x.classList.contains(k))); else if (k === 'split') b.setAttribute('aria-pressed', !!S.side); else if (k === 'whole') b.setAttribute('aria-pressed', !!S.look.whole); else if (k === 'board') b.setAttribute('aria-pressed', boardUp()); else if (k === 'outline') b.setAttribute('aria-pressed', outline.open); } }
document.addEventListener('selectionchange', marks);

// name, page, words, accent: every other color is mixed from these
const THEMES = { night: ['Neptune', '#040a18', '#e6edf6', '#6db4f2'], tide: ['Tide', '#0c2340', '#dce8f4', '#7cc4f4'], ice: ['Ice', '#edf3f8', '#10203a', '#1c5fa8'],
  black: ['Black', '#000000', '#d6d6d6', '#9ab8d8'], sun: ['Sol Light', '#0b0a08', '#efe6d2', '#d9b45f'], saturna: ['Saturna', '#150a26', '#eae2f6', '#c6a8f5'],
  luna: ['Luna', '#17191d', '#dfe2e6', '#aebccd'], mars: ['Mars', '#1f0f0b', '#f2ddd2', '#e58a63'], terra: ['Terra', '#0d1a14', '#dfeade', '#86c79a'],
  mercury: ['Mercury', '#d9dcdf', '#1b1e22', '#3f5a78'], paper: ['Paper', '#faf7f0', '#24211c', '#7a4a1e'], sepia: ['Sepia', '#ecdfc6', '#3a2a18', '#84491c'],
  rose: ['Rose', '#f7e9ea', '#3a1c24', '#a33a58'], soft: ['Low contrast', '#26282b', '#a9acb0', '#8aa5bd'], strong: ['High contrast', '#000000', '#ffffff', '#ffe14d'] };
const FACES = { book: ['EB Garamond', 'Garamond,Georgia,serif'], literata: ['Literata', 'Literata,Georgia,serif'], lora: ['Lora', 'Lora,Georgia,serif'], crimson: ['Crimson Pro', '"Crimson Pro",Georgia,serif'], basker: ['Libre Baskerville', '"Libre Baskerville",Baskerville,serif'], georgia: ['Georgia', 'Georgia,serif'], times: ['Times New Roman', '"Times New Roman",Times,serif'],
  dys: ['OpenDyslexic, for dyslexia', 'OpenDyslexic,"Comic Sans MS",sans-serif'], alegreya: ['Alegreya', 'Alegreya,Georgia,serif'], spectral: ['Spectral', 'Spectral,Georgia,serif'], vollkorn: ['Vollkorn', 'Vollkorn,Georgia,serif'], lexend: ['Lexend, wide and even', 'Lexend,Verdana,sans-serif'], comic: ['Comic Neue', '"Comic Neue","Comic Sans MS",sans-serif'], plex: ['IBM Plex Mono', '"IBM Plex Mono",monospace'],
  plain: ["This device's own", 'system-ui,sans-serif'], nunito: ['Nunito Sans', '"Nunito Sans",sans-serif'], arial: ['Arial', 'Arial,Helvetica,sans-serif'], easy: ['Atkinson, made for easy reading', '"Atkinson Hyperlegible",Verdana,sans-serif'], type: ['Courier Prime, a typewriter', '"Courier Prime","Courier New",monospace'] };
const RANGES = { size: ['Letter size', 14, 44, 1, v => v], lead: ['Space between lines', 1.2, 2.4, .05, v => (+v).toFixed(2)], wide: ['Line length', 20, 56, 1, v => v < 28 ? 'Short' : v < 40 ? 'Medium' : 'Long'],
  bright: ['Brightness of the sky', 20, 100, 5, v => v + '%'], many: ['Stars', 25, 300, 25, v => v < 75 ? 'Few' : v < 150 ? 'Some' : v < 225 ? 'Many' : 'A sky full'], frost: ['Frosting', 0, 40, 1, v => v < 1 ? 'Clear glass' : v < 14 ? 'Light' : v < 28 ? 'Medium' : 'Heavy'], clear: ['See-through', 0, 90, 5, v => v + '%'] };
const range = k => { const [t, a, b, s, f] = RANGES[k]; return `<label class="range"><span>${t}<output id="o${k}">${f(S.look[k])}</output></span><input type="range" id="r${k}" data-range="${k}" min="${a}" max="${b}" step="${s}" value="${S.look[k]}"></label>`; };
function look() { const l = S.look; const t = l.paper === 'own' ? ['', ...l.own] : THEMES[l.paper] || THEMES.night, lum = c => parseInt(c.slice(1, 3), 16) * .3 + parseInt(c.slice(3, 5), 16) * .59 + parseInt(c.slice(5, 7), 16) * .11, light = lum(t[1]) > 128, mix = (a, p, b) => `color-mix(in srgb,${a} ${p}%,${b})`;
  root.toggleAttribute('data-light', light); for (const [k, v] of Object.entries({ bg: t[1], ink: t[2], accent: t[3], fill: light ? t[3] : mix(t[3], 55, '#fff'), soft: mix(t[2], light ? 72 : 64, t[1]), line: mix(t[2], 20, t[1]), panel: mix(t[2], light ? 5 : 4, t[1]), up: light ? mix('#ffffff', 55, t[1]) : mix(t[2], 9, t[1]) })) root.style.setProperty('--' + k, v);
  root.dataset.bar = l.bar; root.dataset.just = l.just ? 'on' : 'off'; for (const p of [$('#page'), page2]) p.spellcheck = l.spell; $('#count').hidden = !l.count; root.dataset.count = l.count ? 'on' : 'off'; root.dataset.focus = l.focus ? 'on' : 'off'; root.dataset.sky = l.sky; root.toggleAttribute('data-glass', l.glass); root.toggleAttribute('data-hush', !!l.hush);
  root.style.setProperty('--frost', l.frost + 'px'); root.style.setProperty('--solid', 100 - l.clear + '%'); root.style.setProperty('--bright', l.bright / 100); stars();
  planet.set({ on: !light && (l.sky === 'planet' || l.sky === 'alone'), color: l.world === 'theme' ? t[3] : '', turn: !!l.turn });
  root.style.setProperty('--size', l.size + 'px'); root.style.setProperty('--wide', l.wide + 'em'); root.style.setProperty('--lead', l.lead); root.dataset.dent = l.dent ? 'on' : 'off';
  root.style.setProperty('--face', (FACES[l.face] || FACES.book)[1]); $('#bface').value = l.face in FACES ? l.face : 'book'; dock(); }
$('#bface').innerHTML = Object.entries(FACES).map(([k, f]) => `<option value="${k}">${f[0].split(',')[0]}</option>`).join('');
// A wide window has the scene list on the left, the toolbar in a strip along the top, and the other tools on the right
const docked = () => body.classList.contains('docked');
function dock() { const l = S.look, on = !!l.binder && innerWidth >= 1000 && !body.classList.contains('only'), was = docked(); if (on && !l.barSet && !Droid) { l.barSet = true; if (l.bar === 'near') root.dataset.bar = l.bar = 'always'; }
  body.classList.toggle('docked', on); body.classList.toggle('shut', on && !!l.shut); root.style.setProperty('--b', Math.min(l.bw, innerWidth * .45) + 'px'); $('[data-b=shut]').setAttribute('aria-expanded', !l.shut); if (on !== was && S.scenes[S.cur]) drawPane(); }
addEventListener('resize', () => { if (S) dock(); });
function toList() { if (docked()) { S.look.shut = false; dock(); drawPane(); } else { S.tab = 'Chapters'; tools(true); } }

// ---------- the tools ----------
const NAMES = { Chapters: 'Chapters', Currents: 'Currents', Notes: 'Notes', Ideas: 'Ideas', Scrap: 'Scrap paper', PDFs: 'PDFs and Tempest', Versions: 'Versions', Warp: 'Time warp', Backup: 'Backup', Together: 'Write together', Stats: 'Statistics', Settings: 'Settings', Novels: 'My novels', Devices: 'Devices' };
const tabs = () => docked() ? TABS.filter(t => t !== 'Chapters') : TABS;
const sect = on => { $('#tabs').hidden = !on; $('#sect').setAttribute('aria-expanded', on); };
$('#sect').onclick = () => sect($('#tabs').hidden);
addEventListener('pointerdown', e => { if (!e.target.closest?.('#which')) sect(false); });
const TABS = Object.keys(NAMES);
function tools(on) { $('#tools').hidden = !on; body.classList.toggle('tools', on); writing(false);
  $('#moon').setAttribute('aria-expanded', on); $('#moon').setAttribute('aria-label', on ? 'Close the novel tools' : 'Open the novel tools'); $('#moon span').textContent = on ? 'Back to the page' : 'Novel tools'; $('#moon').title = docked() ? (on ? 'Close the tools' : 'Notes and all the other tools') : ''; if (on) drawPane(); }
$('#moon').onclick = () => tools($('#tools').hidden);
const grip = (k, name) => `<button class="grip" data-grip="${k}" aria-label="Move ${esc(name)}. Use the up and down arrow keys, or drag." title="Drag to move"><svg width="12" height="18" viewBox="0 0 12 18" fill="currentColor"><path d="M1 3h10v1.6H1zM1 8.2h10v1.6H1zM1 13.4h10V15H1z"/></svg></button>`;
const X = '<svg width="14" height="14" viewBox="0 0 14 14" stroke="currentColor" stroke-width="1.6"><path d="M2 2l10 10M12 2L2 12"/></svg>';
const sw = (k, t) => `<button class="sw" role="switch" aria-checked="${!!S.look[k]}" data-sw="${k}">${t}<i></i></button>`;
const pick = (k, o) => `<div class="pick">${o.map(([v, t]) => `<button aria-pressed="${S.look[k] == v}" data-look="${k}" data-v="${v}">${t}</button>`).join('')}</div>`;
const PC = '<svg viewBox="0 0 44 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="38" height="24" rx="2"/><path d="M14 33h16M22 27v6"/></svg>', TAB = '<svg viewBox="0 0 44 36" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="10" y="2" width="24" height="32" rx="3"/><path d="M19 30.5h6"/></svg>';
const sofar = () => S.look.goal ? `${num(wroteToday())} of ${num(S.look.goal)} today` : 'words a day';
const PLACE = { server: 'A small program on a computer at home that stays on. Nobody else holds a copy.', google: 'Sign in to your own Google Drive on each device. Neptunia sees only the files it made.' };
const VIEW = {
  Stats: () => stats(),
  PDFs: () => pdfs.pane(),
  Currents: () => currents.pane(),
  Scrap: () => S.side === 'scrap' ? '<p class="soft">Your scrap paper is open beside the page.</p><button class="edge" data-do="unside">Bring it back here</button>' : '<div id="scrap"></div>',
  Chapters: () => `<input type="search" id="find" placeholder="Find in the whole novel" aria-label="Find in the whole novel" value="${esc(query)}"><div id="list"></div>`,
  Notes() { const s = S.scenes[S.cur], list = (k, one) => S[k].map((p, i) => `<div class="entry"><input type="text" id="${k}n${i}" data-k="${k}" data-i="${i}" data-f="name" aria-label="Name" value="${esc(p.name)}"><button class="x" data-do="drop" data-k="${k}" data-i="${i}" aria-label="Remove ${esc(p.name)}">${X}</button><textarea id="${k}t${i}" data-k="${k}" data-i="${i}" data-f="text" aria-label="About ${esc(p.name)}">${esc(p.text)}</textarea></div>`).join('') + `<button class="edge" data-do="entry" data-k="${k}">${one}</button>`;
    return `<h2>${esc(s.name)}</h2><p class="soft">What happens here</p><textarea id="card" data-s="card" aria-label="What happens in this scene">${esc(s.card)}</textarea><div class="marks"><label>Label<select data-mark="label" data-id="${S.cur}">${binder.labels(s)}</select></label><label>Status<select data-mark="status" data-id="${S.cur}">${binder.statuses(s)}</select></label><label>Target<input type="text" inputmode="numeric" data-mark="target" data-id="${S.cur}" placeholder="Words" value="${s.target || ''}"></label></div><details id="lnames"><summary>Name the labels</summary><p class="soft">For whose scene it is, or which storyline.</p>${Object.keys(LABELS).map(k => `<label class="lname"><i style="background:${hue(k)}"></i><input type="text" data-lname="${k}" aria-label="${LABELS[k][0]}" placeholder="${LABELS[k][0]}" value="${esc(S.labels?.[k] || '')}"></label>`).join('')}</details><h3>Notes to yourself</h3><textarea id="note" data-s="note" aria-label="Notes to yourself">${esc(s.note)}</textarea><h3 id="people">People</h3>${list('people', 'Add a person')}<h3>Places</h3>${list('places', 'Add a place')}`; },
  Ideas: () => `<p class="soft">Loose ideas, words you cut and scenes you took out all wait here until you want them.</p><textarea id="idea" aria-label="A loose idea" placeholder="Write down an idea"></textarea><div class="row"><button class="fill" data-do="idea">Keep this idea</button><button class="edge" data-do="sink">Move the selected words here</button></div><div id="deep">` +
    S.deep.map(d => `<div class="sunk"><p class="soft">${esc(d.kind)}${d.from ? ' from ' + esc(d.from) : ''}, ${when(d.at).split(',')[0].toLowerCase()}</p><p>${d.scene ? '<b>' + esc(S.scenes[d.scene].name) + '</b><br>' + esc(S.scenes[d.scene].card || plain(S.scenes[d.scene].text[0] || '').slice(0, 140)) : d.text.map(plain).map(esc).join('<br>')}</p><button class="edge" data-do="up" data-id="${d.id}">Put it in the novel</button><button class="quiet" data-do="gone" data-id="${d.id}">Throw away</button></div>`).join('') + '</div>',
  Versions() { const s = S.scenes[S.cur];
    return `<h2>${esc(s.name)}</h2><p class="soft">Everything saves by itself as you write, and Ctrl+S saves right away. The last 50 versions stay, then one from each day for 100 days of writing. Copies you keep yourself stay until you throw them away. Older versions stay on the device they were made on. For the whole novel at an earlier time, see Time warp.</p><button class="edge" data-do="keep">Keep a copy now</button><h3>Older versions</h3>` +
    (s.old.length ? s.old.map((o, i) => `<button class="hit" data-old="${i}">${esc(o.label || when(o.at))}<br><span class="soft">${o.label ? when(o.at) + ', ' : 'Saved by itself, '}${count(words(o.text))}</span></button>`).join('') : '<p class="soft">None yet for this scene.</p>'); },
  Warp: () => warp.pane(),
  Backup: () => backup.pane(),
  Settings: () => `<h3 style="margin-top:6px">Theme</h3><div class="themes">${Object.entries(THEMES).map(([k, t]) => `<button data-look="paper" data-v="${k}" aria-pressed="${S.look.paper === k}" style="background:${t[1]};color:${t[2]};border-color:${t[3]}">${t[0]}</button>`).join('')}<button data-look="paper" data-v="own" aria-pressed="${S.look.paper === 'own'}" style="background:${S.look.own[0]};color:${S.look.own[1]};border-color:${S.look.own[2]}">My colors</button></div>${S.look.paper === 'own' ? `<div class="own">${['Background', 'Words', 'Accent'].map((n, i) => `<label><input type="color" data-own="${i}" value="${S.look.own[i]}">${n}</label>`).join('')}</div>` : ''}<h3>Behind the page</h3>${pick('sky', [['none', 'Nothing'], ['stars', 'Stars'], ['planet', 'Stars and Neptune'], ['alone', 'Neptune alone']])}<p class="soft" style="margin-top:8px">The sky and the glass come out on dark themes.</p>${/planet|stars/.test(S.look.sky) ? range('many') : ''}${S.look.sky === 'none' ? '' : range('bright')}${/planet|alone/.test(S.look.sky) ? pick('world', [['blue', 'Neptune blue'], ['theme', 'In my accent color']]) + sw('turn', 'Let it turn, very slowly') : ''}${sw('hush', 'Hide the sky while I type')}${sw('glass', 'Glass page and panels')}${S.look.glass ? range('frost') + range('clear') : ''}<h3>Font</h3><select id="face" aria-label="Font">${Object.entries(FACES).map(([k, f]) => `<option value="${k}" style='font-family:${f[1]}'${k === S.look.face ? ' selected' : ''}>${f[0]}</option>`).join('')}</select>${range('size')}${range('lead')}${range('wide')}<div style="margin-top:8px">${sw('dent', 'Indent new paragraphs')}${sw('just', 'Straight right edge')}</div><h3>Scene list</h3>${sw('binder', 'Always beside the page')}<p class="soft" style="margin-top:8px">On a window that’s wide enough. The toolbar then has a place of its own along the top.</p><h3>Toolbar</h3>${pick('bar', [['near', 'When I reach for it'], ['always', 'Always'], ['never', 'Never']])}<h3>While you write</h3>${sw('focus', 'Dim every other paragraph')}${sw('type', 'Keep my line in the middle')}${sw('count', 'Show the word count')}${sw('spell', 'Underline spelling mistakes')}${sw('curly', 'Curly quotes as I type')}<h3>Updates</h3>${sw('news', 'Look for new versions on GitHub')}<h3>A goal for the day</h3><p class="soft">If you set one, nothing counts at you while you write. When you reach it, a faint aurora crosses the top of the page.</p>${pick('goal', [[0, 'No goal'], [250, '250 words'], [500, '500 words']])}<div class="goal"><input type="text" inputmode="numeric" id="goal" aria-label="Another number of words" placeholder="Another" value="${[0, 250, 500].includes(S.look.goal) ? '' : S.look.goal}"><span id="sofar" class="soft">${sofar()}</span></div><div class="row"><button class="edge" data-do="aurora">See the aurora now</button></div><h3 id="voices">Voices that read to you</h3><div id="vlist">${reader.voices()}</div>`,
  Devices: () => syncing.pane(),
  Together: () => together.pane(),
  Novels() { const here = list.filter(x => !x.gone), gone = list.filter(x => x.gone); return `<h3 style="margin-top:6px">This novel's title</h3><input type="text" id="ntitle" aria-label="This novel's title" value="${esc(S.title)}">${S.at ? `<p class="soft" style="margin-top:8px">Copies for other programs: a Word document${Droid ? '' : ', and a text file for each scene. If you change a text file, the change comes back here'}.</p>` : `<p class="soft" style="margin-top:8px">${Droid ? 'A Word copy is kept in Documents, in the Neptune folder.' : 'A Word copy and a text file for each scene are kept in Documents, in the Neptune folder.'}</p>`}<div class="row">${Droid ? '<button class="edge" data-do="share">Share the Word copy</button>' : '<button class="edge" data-do="folder">Show the files</button>'}<button class="fill" data-do="export">Export or save a copy</button></div><h3>All of them</h3>${here.map(x => x.id === S.id ? `<p class="nov"><b>${esc(x.title)}</b><span class="soft">Open now</span></p>` : `<p class="nov"><span>${esc(x.title)}</span><button class="edge" data-do="novel" data-id="${x.id}">Open</button></p>`).join('') || '<p class="soft">None yet. What you write here becomes your first.</p>'}<div class="row"><button class="fill" data-do="fresh">New novel</button><button class="edge" data-do="import">Bring in a Scrivener project</button><button class="edge" data-do="trial">Add the sample novel</button></div>${draft ? '' : '<h3>Put it away</h3><button class="edge" data-do="away">Remove this novel</button>'}${gone.length ? `<h3>Removed</h3>${gone.map(x => `<p class="nov"><span>${esc(x.title)}</span><button class="edge" data-do="unaway" data-id="${x.id}">Put it back</button><button class="quiet" data-do="forever" data-id="${x.id}">${sure === x.id ? 'Really delete?' : 'Delete'}</button></p>`).join('')}` : ''}${updates.ready ? `<div class="row" style="margin-top:22px"><button class="fill" data-do="update">Update to Neptunia ${updates.ready}</button></div>` : ''}<p class="soft" style="margin-top:22px">Neptunia ${VERSION}. <button class="link" data-do="credits">Fonts and other work by others</button></p>`; }
};
{ const own = VIEW.Settings; VIEW.Settings = () => own() + '<button class="edge" data-do="bug" style="margin-top:18px">Report a bug</button>'; }
function drawPane() {
  binder.draw(); diary.side(); setTimeout(mates); if (!tabs().includes(S.tab)) S.tab = docked() ? 'Notes' : 'Chapters';
  $('#sect').innerHTML = `<span>${NAMES[S.tab]}</span><small>All tools</small>` + '<svg width="12" height="8" viewBox="0 0 12 8" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M1 1.5l5 5 5-5"/></svg>';
  $('#tabs').innerHTML = tabs().map(t => `<button id="tab-${t}" aria-current="${t === S.tab}" data-tab="${t}">${NAMES[t]}</button>`).join('');
  $('#foot').innerHTML = ['Novels', 'Together', 'Devices', 'Settings'].map(t => `<button data-tab="${t}" aria-current="${t === S.tab}">${t === 'Together' ? t : NAMES[t]}</button>`).join('');
  if ($('#tools').hidden) return; const y = $('#pane').scrollTop; $('#pane').innerHTML = VIEW[S.tab](); if (S.tab === 'Chapters') drawList(); if (S.tab === 'Scrap' && $('#scrap')) scrap.mount($('#scrap')); $('#pane').scrollTop = y;
}
let arrange = false, more = false; document.addEventListener('toggle', e => { if (e.target.id === 'more') more = e.target.open; }, true);
function drawList() {
  const q = query.trim().toLowerCase(), box = $('#list'); if (!box) return;
  if (q) { const hits = [];
    for (const id of order()) { const s = S.scenes[id]; for (const p of [s.name, ...s.text.map(plain), s.card, s.note]) { const i = p.toLowerCase().indexOf(q); if (i >= 0) hits.push([id, p, i]); } }
    box.innerHTML = `<p class="soft" style="margin-top:12px">${hits.length ? num(hits.length) + (hits.length === 1 ? ' place' : ' places') : 'Not found'}</p>` + hits.slice(0, 80).map(([id, p, i]) => `<button class="hit" data-open="${id}"><b>${esc(S.scenes[id].name)}</b><br>${i > 30 ? '…' : ''}${esc(p.slice(Math.max(0, i - 30), i))}<mark>${esc(p.slice(i, i + q.length))}</mark>${esc(p.slice(i + q.length, i + q.length + 50))}</button>`).join(''); return; }
  box.classList.toggle('arrange', arrange); box.innerHTML = S.chapters.map(c => `<section class="chap" data-chap="${c.id}"><header>${grip(c.id, c.name)}<input type="text" id="c${c.id}" data-cname="${c.id}" aria-label="Chapter name" value="${esc(c.name)}"><button class="x" data-do="delc" data-id="${c.id}" aria-label="Remove chapter ${esc(c.name)}">${X}</button></header>` +
    c.scenes.map(id => { const s = S.scenes[id]; return `<div class="sc${id === S.cur ? ' on' : ''}" data-scene="${id}">${grip(id, s.name)}<button class="go" data-open="${id}"><span>${esc(s.name)}</span><small data-count="${id}">${words(s.text) || 'not written'}</small></button>${id === S.cur ? '' : `<button class="beside" data-do="beside" data-id="${id}" aria-label="Open ${esc(s.name)} beside the page" title="Open beside the page"><svg width="18" height="14" viewBox="0 0 18 14" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="1" y="1" width="16" height="12" rx="1.5"/><path d="M9 1v12"/></svg></button>`}<button class="x" data-do="dels" data-id="${id}" aria-label="Remove ${esc(s.name)}">${X}</button></div>`; }).join('') +
    `${arrange ? `<button class="quiet" data-do="scene" data-id="${c.id}">Add a scene here</button>` : ''}</section>`).join('') +
    `<div class="row"><button class="edge" data-do="scene" data-id="${chapOf(S.cur).id}">Add a scene</button><button class="edge" data-do="arrange" aria-pressed="${arrange}">${arrange ? 'Done arranging' : 'Arrange'}</button></div><details id="more"${more ? ' open' : ''}><summary>More</summary><button class="edge big" data-do="board">Spread out as cards</button><button class="edge big" data-do="chap">Add a chapter</button><button class="edge big" data-do="copy">Copy the whole novel</button><button class="edge big" data-do="import">Bring in a Scrivener project</button></details><p class="soft" id="total" style="margin-top:16px"></p>`; counts();
}
function bottom() { const id = idOf(act()), s = S.scenes[id], n = words(viewing ? viewing.text : s.text), t = !viewing && s.target; $('#count').textContent = t ? `${num(n)} of ${count(t)}` : count(n); $('#count').style.setProperty('--done', t ? Math.min(100, n / t * 100) + '%' : '0%'); }
// how long the novel should become, and by when
function aimLine() { const a = S.aim; if (!a?.words) return ''; const all = order().reduce((x, id) => x + words(S.scenes[id].text), 0), left = a.words - all; if (left <= 0) return `Done: ${num(all)} of ${count(a.words)}.`; const [y, m, d] = (a.by || '').split('-').map(Number), days = a.by ? Math.round((new Date(y, m - 1, d) - new Date().setHours(0, 0, 0, 0)) / 864e5) + 1 : 0; return `${num(all)} of ${count(a.words)}. ` + (!a.by ? `${num(left)} to go.` : days < 1 ? `${num(left)} to go, and that day has passed.` : `${count(Math.ceil(left / days))} a day gets you there.`); }
function aimNow() { const e = $('#aimline'); if (!e) return; e.textContent = aimLine(); const a = S.aim?.words; $('#aimbar').hidden = !a; $('#aimbar i').style.width = a ? Math.min(100, order().reduce((x, id) => x + words(S.scenes[id].text), 0) / a * 100) + '%' : 0; }
$('#count').onclick = () => { S.tab = 'Stats'; tools(true); };
function stats() {
  const ids = order(), w = id => words(S.scenes[id].text), all = ids.reduce((a, id) => a + w(id), 0), done = ids.filter(w), long = done.slice().sort((a, b) => w(b) - w(a))[0], days = [...Array(14)].map((_, i) => ({ ago: 13 - i, n: (S.days[dayKey(13 - i)] || 0) + (S.others[dayKey(13 - i)] || 0) })), top = Math.max(1, ...days.map(d => d.n)), wrote = days.filter(d => d.n), chaps = S.chapters.map(c => [c.name, c.scenes.reduce((a, id) => a + w(id), 0)]), big = Math.max(1, ...chaps.map(c => c[1]));
  const n = (v, t) => `<div><b>${v}</b><span>${t}</span></div>`, name = a => a === 0 ? 'Today' : a === 1 ? 'Yesterday' : (d => (d.setDate(d.getDate() - a), d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })))(new Date());
  return `${diary.small()}<button class="edge big" data-diary="open" style="margin:10px 0 18px">Words by day, scene by scene</button><div class="nums">${n(num(all), 'words in the novel')}${n(num(wroteToday()), S.look.goal ? 'words today, of ' + num(S.look.goal) : 'words today')}${n(num(w(S.cur)), 'words in this scene')}${n(num(Math.ceil(all / 250)), 'pages, at 250 words each')}${n(all < 14400 ? Math.ceil(all / 240) + ' min' : (all / 14400).toFixed(1) + ' hr', 'to read it through')}${n(`${num(done.length)} of ${num(ids.length)}`, 'scenes written')}${n(num(done.length ? Math.round(all / done.length) : 0), 'words in a usual scene')}${n(num(wrote.length ? Math.round(wrote.reduce((a, d) => a + d.n, 0) / wrote.length) : 0), 'words on a writing day')}</div>` +
    `<h3>How long it should become</h3><div class="aim"><label>Words<input type="text" inputmode="numeric" id="aimw" placeholder="80,000" value="${S.aim?.words ? num(S.aim.words) : ''}"></label><label>Done by<input type="date" id="aimby" value="${esc(S.aim?.by || '')}"></label></div><div id="aimbar"${S.aim?.words ? '' : ' hidden'}><i style="width:${S.aim?.words ? Math.min(100, all / S.aim.words * 100) : 0}%"></i></div><p id="aimline" role="status">${aimLine()}</p><h3>The last two weeks</h3><div class="days">${days.map(d => `<button data-day="${name(d.ago)}: ${count(d.n)}" aria-label="${name(d.ago)}: ${count(d.n)}"><i style="height:${d.n ? Math.max(2, d.n / top * 100) : 0}%"></i></button>`).join('')}</div><div class="axis"><span>${name(13)}</span><span>Today</span></div><p id="dayline" role="status" style="min-height:1.5em">Best day: ${count(Math.max(...days.map(d => d.n)))}</p>` +
    `<h3>Words in each chapter</h3><div class="bars">${chaps.map(c => `<div><span>${esc(c[0])}</span><span>${num(c[1])}</span><i style="width:${c[1] / big * 100}%"></i></div>`).join('')}</div>${long ? `<p style="margin-top:16px">Longest scene: ${esc(S.scenes[long].name)}, ${count(w(long))}</p>` : ''}`; }
for (const t of ['pointerover', 'focusin', 'click']) document.addEventListener(t, e => { const d = e.target.closest?.('[data-day]'); if (d) $('#dayline').textContent = d.dataset.day; });
function counts(cur = S.cur) { bottom(); diary.side(); if (docked()) binder.count(cur); aimNow(); const el = document.querySelector(`[data-count="${cur}"]`); if (el) el.textContent = words(S.scenes[cur].text) || 'not written'; if ($('#total')) $('#total').textContent = count(order().reduce((a, id) => a + words(S.scenes[id].text), 0)) + ' in the novel'; }
function drawBoard() {
  $('#board').innerHTML = `<header><h1>${esc(S.title)}</h1><button class="fill" data-do="unboard">Back to the page</button></header>` + S.chapters.map(c => `<h2>${esc(c.name)}</h2><div class="cards" data-chap="${c.id}">` +
    c.scenes.map(id => { const s = S.scenes[id]; return `<div class="card${s.skip ? ' skip' : ''}" data-scene="${id}"${hue(s.label) ? ` style="border-top:4px solid ${hue(s.label)}"` : ''}><div>${grip(id, s.name)}<button class="go" data-open="${id}">${esc(s.name)}</button></div><textarea id="k${id}" data-card="${id}" aria-label="What happens in ${esc(s.name)}">${esc(s.card)}</textarea><small>${words(s.text) ? count(words(s.text)) : 'Not written'}${s.status ? ', ' + esc(s.status) : ''}</small></div>`; }).join('') + '</div>').join('');
}
const boardUp = () => !$('#board').hidden;
function redraw() { drawPage(); drawPane(); if (boardUp()) drawBoard(); if (outline.open) outline.draw(); if (diary.open) diary.draw(); if (currents.open) currents.draw(); if (!$('#scrapbig').hidden) scrap.mount($('#scrapbig > div'), true); }

let tt; function toast(t, undo, label = 'Undo') { clearTimeout(tt); const b = $('#toast'); b.innerHTML = `<span>${esc(t)}</span>${undo ? `<button>${label}</button>` : ''}`; b.hidden = false; if (undo) b.querySelector('button').onclick = () => { b.hidden = true; undo(); }; tt = setTimeout(() => b.hidden = true, undo ? 9000 : 3500); }
// Changes to the order or to whole pieces can be undone; the text typed since then is kept.
function change(msg, fn) { const was = JSON.stringify([S.chapters, S.people, S.places, S.cur, S.deep, S.currents, S.scrap, S.scrapAt]), gone = { ...S.scenes }; fn(); save(); redraw();
  toast(msg, () => { const [c, p, l, cur, deep, flow, sheets, si] = JSON.parse(was); S.chapters = c; S.currents = flow; S.scrap = sheets; S.scrapAt = si; S.deep = deep; S.people = p; S.places = l; for (const id of [...c.flatMap(x => x.scenes), ...deep.map(d => d.scene).filter(Boolean)]) S.scenes[id] ||= gone[id]; if (!S.scenes[S.cur] || !order().includes(S.cur)) S.cur = cur; save(); redraw(); }); }
const fresh = name => { const id = uid(); S.scenes[id] = { name, card: '', note: '', text: [], old: [] }; return id; };
function put(id, chap, before) { for (const c of S.chapters) c.scenes = c.scenes.filter(x => x !== id); const c = S.chapters.find(c => c.id === chap), i = before ? c.scenes.indexOf(before) : -1; c.scenes.splice(i < 0 ? c.scenes.length : i, 0, id); }
const sinkScene = id => S.deep.unshift({ id: uid(), at: Date.now(), kind: 'Scene', from: chapOf(id).name, scene: id, text: [] });
const keep = label => { const s = S.scenes[S.cur]; s.old.unshift({ at: Date.now(), label, text: [...s.text] }); };

const DO = {
  bug: () => bugs(),
  arrange() { arrange = !arrange; drawPane(); document.querySelector('[data-do=arrange]').focus({ preventScroll: true }); },
  import() { $('#sync').hidden = false; $('#sync').innerHTML = `<header><h1>Bring in a Scrivener project</h1><button class="edge" data-do="unsync">Back to the page</button></header><div><p class="lead">Your project is only read, never changed. It comes in as a new novel beside the ones you have.</p>${Droid ? '<p class="lead">On a computer you can also choose the project folder itself, and syncing then brings the novel here.</p>' : ''}<div class="two">${Droid ? '' : `<div class="copy"><h2>The project folder</h2><p>Choose the folder whose name ends in .scriv. You may be asked whether to upload the files. They stay on this device.</p><label class="fill file">Choose the folder<input type="file" id="scrivdir" webkitdirectory></label></div>`}<div class="copy"><h2>A zipped backup</h2><p>Scrivener makes these itself. In Scrivener, look in its options under Backup for the backup folder.</p><label class="fill file">Choose the zip<input type="file" id="scrivzip" accept=".zip,application/zip"></label></div></div><p id="imp" class="lead" role="status" style="margin-top:20px"></p></div>`; },
  beside(b) { if (viewing) viewing = null; S.side = b.dataset.id; save(); redraw(); if (innerWidth < 1000) tools(false); },
  sidescrap() { S.side = 'scrap'; save(); redraw(); if (innerWidth < 1000) tools(false); },
  unside() { S.side = null; save(); redraw(); }, swap() { reader.stop(); viewing = null; [S.cur, S.side] = [S.side, S.cur]; save(); redraw(); },
  aurora: () => aurora(),
  idea() { const t = $('#idea').value.trim(); if (!t) return $('#idea').focus(); change('Idea kept', () => S.deep.unshift({ id: uid(), at: Date.now(), kind: 'Idea', from: '', text: t.split(/\n+/).map(esc) })); $('#idea').focus(); },
  sink() { const sel = getSelection(); if (viewing || sel.isCollapsed || !act().contains(sel.anchorNode) || !act().contains(sel.focusNode)) return toast('First select some words on the page.');
    const page = act(), id = idOf(page), s = S.scenes[id], was = [...s.text], box = document.createElement('div'); box.append(sel.getRangeAt(0).cloneContents()); const text = read(box); if (!text.length) return;
    sinking = true; document.execCommand('delete'); sinking = false; s.text = read(page); const d = { id: uid(), at: Date.now(), kind: 'Cut', from: s.name, text }; S.deep.unshift(d); save(); redraw();
    toast('The words moved to Ideas', () => { S.scenes[id].text = was; S.deep = S.deep.filter(x => x.id !== d.id); save(); redraw(); }); },
  up(b) { const d = S.deep.find(x => x.id === b.dataset.id); viewing = null;
    if (d.scene) { change('The scene is back', () => { S.deep = S.deep.filter(x => x !== d); chapOf(S.cur).scenes.push(d.scene); S.cur = d.scene; }); return drawPage(true); }
    const page = act(), id = idOf(page), s = S.scenes[id], was = [...s.text]; const at = [...page.children].indexOf(page.querySelector('.here')), i = at < 0 ? s.text.length : Math.min(at + 1, s.text.length);
    s.text.splice(i, 0, ...d.text); S.deep = S.deep.filter(x => x !== d); save(); redraw(); page.children[i]?.scrollIntoView({ block: 'center' });
    toast(at < 0 ? 'Added at the end of this scene' : 'Added below your paragraph', () => { S.scenes[id].text = was; S.deep.unshift(d); save(); redraw(); }); },
  gone(b) { change('Thrown away', () => S.deep = S.deep.filter(x => x.id !== b.dataset.id)); },
  scene(b) { let id; change('Scene added', () => { id = fresh('New scene'); put(id, b.dataset.id); S.cur = id; viewing = null; }); drawPage(true); $('#sname').focus(); getSelection().selectAllChildren($('#sname')); },
  chap() { change('Chapter added', () => S.chapters.push({ id: uid(), name: 'New chapter', scenes: [fresh('New scene')] })); },
  dels(b) { const id = b.dataset.id; if (order().length < 2) return toast('A novel needs at least one scene.'); change(`“${S.scenes[id].name}” moved to Ideas`, () => { sinkScene(id); const a = order(), i = a.indexOf(id); chapOf(id).scenes = chapOf(id).scenes.filter(x => x !== id); if (S.cur === id) { S.cur = a[i + 1] || a[i - 1]; viewing = null; } }); },
  delc(b) { const c = S.chapters.find(c => c.id === b.dataset.id); if (order().length === c.scenes.length) return toast('A novel needs at least one chapter with a scene.'); change(`Chapter “${c.name}” removed. Its scenes are in Ideas.`, () => { [...c.scenes].reverse().forEach(sinkScene); S.chapters = S.chapters.filter(x => x !== c); if (c.scenes.includes(S.cur)) { S.cur = order()[0]; viewing = null; } }); },
  entry(b) { change('Added', () => S[b.dataset.k].push({ id: uid(), name: b.dataset.k === 'people' ? 'New person' : 'New place', text: '' })); const e = $(`#${b.dataset.k}n${S[b.dataset.k].length - 1}`); e.focus(); e.select(); },
  drop(b) { change(`“${S[b.dataset.k][b.dataset.i].name}” removed`, () => S[b.dataset.k].splice(b.dataset.i, 1)); },
  board() { outline.show(false); if (currents.open) currents.close(); $('#board').hidden = false; drawBoard(); $('#board').scrollTop = 0; marks(); }, unboard() { $('#board').hidden = true; redraw(); marks(); },
  outline() { $('#board').hidden = true; if (currents.open) currents.close(); outline.show(true); marks(); }, unoutline() { outline.show(false); redraw(); marks(); },
  below(b) { const c = chapOf(b.dataset.id), nx = c.scenes[c.scenes.indexOf(b.dataset.id) + 1]; let id; toPage(); change('Scene added', () => { id = fresh('New scene'); put(id, c.id, nx); S.cur = id; viewing = null; }); drawPage(true); binder.show(id); $('#sname').focus(); getSelection().selectAllChildren($('#sname')); },
  chapbelow(b) { const c = { id: uid(), name: 'New chapter', scenes: [fresh('New scene')] }; change('Chapter added', () => S.chapters.splice(S.chapters.findIndex(x => x.id === b.dataset.id) + 1, 0, c)); binder.rename(c.id); },
  twin(b) { const a = S.scenes[b.dataset.id], c = chapOf(b.dataset.id); if (a.lost) return; change('Second copy made', () => { const id = fresh(a.name + ' copy'); Object.assign(S.scenes[id], { card: a.card, note: a.note, text: [...a.text], ...meta(a) }); put(id, c.id, c.scenes[c.scenes.indexOf(b.dataset.id) + 1]); }); },
  split() { const sel = getSelection(), id = S.cur, s = S.scenes[id], r = spot && page.contains(spot.startContainer) ? spot : null; if (viewing || s.lost || !r) return toast('First click on the page where the new scene should begin.');
    const cut = (a, b, c, d) => { const q = new Range(), box = document.createElement('div'); q.setStart(a, b); q.setEnd(c, d); box.append(q.cloneContents()); const t = read(box); while (t.length && !plain(t[0]).trim()) t.shift(); return t; }, head = cut(page, 0, r.startContainer, r.startOffset), tail = cut(r.startContainer, r.startOffset, page, page.childNodes.length); if (!head.length || !tail.length) return toast('Put the cursor between two paragraphs first, not at the very start or end.');
    const was = s.text, c = chapOf(id), nx = c.scenes[c.scenes.indexOf(id) + 1], N = S; version(s, 'Before splitting it', was, id); s.text = head; const id2 = fresh(s.name + ', part 2'); Object.assign(S.scenes[id2], { text: tail, ...(s.label ? { label: s.label } : {}), ...(s.status ? { status: s.status } : {}) }); put(id2, c.id, nx); S.cur = id2; save(); redraw(); drawPage(true); binder.show(id2); const now = J_(head), now2 = J_(tail);
    toast('Split in two', () => { if (S !== N) return; if (J_(s.text) !== now || J_(S.scenes[id2].text) !== now2) return toast('You have written since then, so it stays split. “Join with the next scene” puts it together.'); s.text = was; for (const c of S.chapters) c.scenes = c.scenes.filter(x => x !== id2); if (S.side === id2) S.side = null; S.cur = id; save(); redraw(); }); },
  join(b) { const id = b.dataset.id, l = order(), id2 = l[l.indexOf(id) + 1], s = S.scenes[id], t = S.scenes[id2]; if (!t || s.lost || t.lost) return; const was = J_([S.chapters, S.currents, S.cur, S.side]), old = [s.text, s.card, s.note], N = S; version(s, 'Before joining it', s.text, id); version(t, 'Before joining it', t.text, id2); viewing = null;
    s.text = [...s.text, ...t.text]; s.card = bothTexts(s.card, t.card); s.note = bothTexts(s.note, t.note); for (const c of S.currents) if (id2 in c.at) { c.at[id] = bothTexts(c.at[id] || '', c.at[id2]); delete c.at[id2]; } for (const c of S.chapters) c.scenes = c.scenes.filter(x => x !== id2); if (S.cur === id2) S.cur = id; if (S.side === id2) S.side = null; save(); redraw(); const now = J_(s.text);
    toast(`“${t.name}” joined on`, () => { if (S !== N) return; if (J_(s.text) !== now) return toast('You have written since then, so it stays joined. The earlier text is in Versions.'); [S.chapters, S.currents, S.cur, S.side] = JSON.parse(was); [s.text, s.card, s.note] = old; save(); redraw(); }); },
  async copy() { const t = S.title + '\n\n' + S.chapters.map(c => c.name + '\n\n' + c.scenes.map(id => S.scenes[id].text.map(plain).join('\n\n')).filter(Boolean).join('\n\n* * *\n\n')).join('\n\n\n'); try { await navigator.clipboard.writeText(t); toast('The whole novel is copied.'); } catch { toast('This browser didn\'t allow copying.'); } },
  keep() { keep('Kept copy'); viewing = null; save(); redraw(); toast('Copy kept.'); },
  bring() { const o = viewing; keep('Before bringing one back'); S.scenes[S.cur].text = [...o.text]; viewing = null; save(); redraw(); toast('Brought back. Today\'s text is kept in Versions.'); },
  toss() { const s = S.scenes[S.cur], o = viewing, i = s.old.indexOf(o); s.old.splice(i, 1); viewing = null; save(); redraw(); toast('Version thrown away', () => { s.old.splice(i, 0, o); save(); redraw(); }); },
  now() { viewing = null; redraw(); },
  unsync() { $('#sync').hidden = true; },
  async export() { await store(); exporting.page(); $('#sync').scrollTop = 0; },
  novel: b => openNovel(b.dataset.id), folder: () => handOver('show'), share: () => handOver('share'),
  async fresh() { await addNovel(blank('Untitled novel')); tools(true); S.tab = 'Novels'; drawPane(); $('#ntitle').focus(); $('#ntitle').select(); },
  trial: () => addNovel(sample()),
  async away() { const t = S.title, id = S.id; S.gone = Date.now(); await store(); await leave(); toast(`“${t}” is removed. You can put it back.`, () => DO.unaway({ dataset: { id } })); },
  async unaway(b) { const m = list.find(x => x.id === b.dataset.id), n = await Keep.read(m.id + '/novel.json'); delete n.gone; m.gone = 0; await Keep.text(m.id + '/novel.json', J_(n)); written.delete(m.id + '/novel.json'); syncing.push(); await openNovel(m.id); },
  async forever(b) { const id = b.dataset.id; if (sure !== id) { sure = id; return drawPane(); } sure = ''; const t = list.find(x => x.id === id).title; try { await together.forget(id); await syncing.forget(id); } catch { return toast('The server can\'t be reached. Try again when it answers, so that the novel goes from your other devices too.'); } await Keep.drop(id); list = list.filter(x => x.id !== id); for (const k of written.keys()) if (k.startsWith(id + '/')) written.delete(k); drawPane(); toast(`“${t}” is deleted. Its copies in Documents and its snapshots in Time warp are still there.`); },
  update() { updates.now(); },
  async credits() { $('#sync').hidden = false; $('#sync').innerHTML = `<header><h1>Work by others</h1><button class="edge" data-do="unsync">Back</button></header><div><pre class="credits"></pre></div>`; $('#sync pre').textContent = (await Promise.all(['LICENSES.txt', 'fonts/LICENSES.txt', 'fonts/OFL.txt', 'vendor/pdfjs-LICENSE.txt'].map(f => fetch(f).then(r => r.text())))).join('\n\n\n'); },
  voices: () => { S.tab = 'Settings'; tools(true); $('#voices')?.scrollIntoView({ block: 'start' }); }
};
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.do) DO[d.do](b);
  else if (d.tab) { S.tab = d.tab; $('#pane').scrollTop = 0; save(); sect(false); if ($('#tools').hidden) tools(true); else drawPane(); $('#sect').focus(); if (d.to) $('#' + d.to).scrollIntoView({ block: 'start' }); }
  else if (d.open) { toPage(); open(d.open); if (innerWidth < 760) tools(false); }
  else if (d.old) { viewing = S.scenes[S.cur].old[d.old]; drawPage(true); if (innerWidth < 760) tools(false); }
  else if (d.sw || d.look) { if (d.sw) S.look[d.sw] = !S.look[d.sw]; else S.look[d.look] = isNaN(d.v) ? d.v : +d.v; look(); save(); drawPane(); document.querySelector(d.sw ? `[data-sw=${d.sw}]` : `[data-look=${d.look}][data-v="${d.v}"]`).focus(); }
});
document.addEventListener('pointerdown', e => { if (e.target.closest('[data-do=sink]')) e.preventDefault(); });
document.addEventListener('mousedown', e => { if (e.target.closest('[data-do=sink]')) e.preventDefault(); });
document.addEventListener('input', e => { const t = e.target, d = t.dataset;
  if (d.own) { S.look.own = S.look.own.map((c, i) => i == d.own ? t.value : c); look(); save(); const b = document.querySelector('[data-look=paper][data-v=own]'); if (b) b.style.cssText = `background:${S.look.own[0]};color:${S.look.own[1]};border-color:${S.look.own[2]}`; }
  else if (d.range) { S.look[d.range] = +t.value; $('#o' + d.range).textContent = RANGES[d.range][4](t.value); look(); save(); }
  else if (t.id === 'goal') { S.look.goal = Math.min(99999, parseInt(t.value.replace(/\D/g, '')) || 0); $('#sofar').textContent = sofar(); document.querySelectorAll('[data-look=goal]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v == S.look.goal)); save(); }
  else if (t.id === 'ntitle') { S.title = t.value.trim() || 'Untitled novel'; draft = draft && !t.value.trim(); if (!draft && !list.some(x => x.id === S.id)) list.push({ id: S.id, title: S.title }); $('#where').textContent = `${S.title}, ${chapOf(S.cur).name}`; save(); }
  else if (t.id === 'find') { query = t.value; drawList(); }
  else if (t.id === 'aimw' || t.id === 'aimby') { S.aim = { words: Math.min(9999999, parseInt($('#aimw').value.replace(/\D/g, '')) || 0), by: $('#aimby').value }; aimNow(); save(); }
  else if (d.s) { S.scenes[S.cur][d.s] = t.value; save(); }
  else if (d.card) { S.scenes[d.card].card = t.value; save(); }
  else if (d.cname) { S.chapters.find(c => c.id === d.cname).name = t.value || 'Untitled chapter'; save(); drawPage(); }
  else if (d.f) { S[d.k][d.i][d.f] = t.value; save(); } });
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') { e.preventDefault(); if (e.repeat) return; if (e.shiftKey) return DO.export(); let kept = false; if (!viewing && !book.on) { const s = S.scenes[idOf(act())]; kept = version(s, 'Saved by you'); if (kept) s.snap = Date.now(); } store().then(() => toast(!saved ? 'Not saved: the disk may be full.' : kept ? 'Saved, and kept in Versions.' : 'Saved.')); return; }
  if (book.key(e)) return; if (e.ctrlKey && !e.altKey && !e.shiftKey && /^[fh]$/i.test(e.key) && !book.on && $('#sync').hidden && $('#welcome').hidden) { e.preventDefault(); toPage(); return finder.open(e.key.toLowerCase() === 'h'); }
  if (e.key === 'Escape') { if (binder.menuOpen()) return binder.shutMenu(true); if (finder.on) return finder.shut(); if (book.on) return reader.open ? reader.stop() : book.close(); if (body.classList.contains('only')) only(false); else if (!$('#scrapbig').hidden) bigScrap(false); else if (!$('#pdfbig').hidden) bigPdf(false); else if (currents.open) currents.close(); else if (reader.open) reader.stop(); else if (!$('#sync').hidden) DO.unsync(); else if (boardUp()) DO.unboard(); else if (diary.open) diary.show(false); else if (outline.open) DO.unoutline(); else if (viewing) DO.now(); else tools($('#tools').hidden); }
  const g = e.target.closest?.('[data-grip]'); if (g && /^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); step(g.dataset.grip, e.key === 'ArrowUp' ? -1 : 1); (boardUp() ? $('#board') : $('#pane')).querySelector(`[data-grip="${g.dataset.grip}"]`)?.focus(); } });

document.addEventListener('change', e => { if (/^b?face$/.test(e.target.id)) { S.look.face = e.target.value; look(); save(); if (e.target.id === 'bface') { if (S.tab === 'Settings') drawPane(); act().focus({ preventScroll: true }); } } if (e.target.id === 'sideset') { S.side = e.target.value; save(); drawSide(); } });

async function bring(input) {
  const say = t => { $('#imp').textContent = t; }, list = [...input.files]; if (!list.length) return; say('Reading your project');
  let p; try { let files; if (input.id === 'scrivzip') files = await unzip(new Uint8Array(await list[0].arrayBuffer())); else { files = new Map(); for (const f of list) if (/\.(scrivx|rtf|txt)$/i.test(f.name) && !/\/snapshots\//i.test(f.webkitRelativePath)) files.set(f.webkitRelativePath || f.name, new Uint8Array(await f.arrayBuffer())); } p = scrivener(files); }
  catch (e) { return say(e.message === 'none' ? 'There is no Scrivener project in there. Choose the folder whose name ends in .scriv, or a zipped backup.' : 'That could not be read. If it is a zip, try choosing the project folder instead.'); }
  finally { input.value = ''; }
  p.chapters = p.chapters.filter(c => c.scenes.length); if (!p.chapters.length) return say('The project opened, but its manuscript folder is empty.');
  const N = { ...blank(p.title), chapters: [], scenes: {}, people: p.people.map(x => ({ id: uid(), ...x })), places: p.places.map(x => ({ id: uid(), ...x })) };
  for (const c of p.chapters) N.chapters.push({ id: uid(), name: c.name, scenes: c.scenes.map(s => { const id = uid(); N.scenes[id] = { ...s, old: [], oldIn: true }; return id; }) });
  N.deep = p.extra.map(x => ({ id: uid(), at: Date.now(), kind: 'Research', from: x.from, text: x.text })); DO.unsync(); $('#welcome').hidden = true; await addNovel(N); toList();
  const ids = order(); toast(`${count(ids.reduce((a, id) => a + words(S.scenes[id].text), 0))} in ${ids.length === 1 ? 'one scene' : num(ids.length) + ' scenes'} came in`); }
document.addEventListener('change', e => { if (/^scriv(dir|zip)$/.test(e.target.id)) bring(e.target); });

// ---------- currents, scrap paper, read to me ----------
const currents = Currents({ S: () => S, order, save, change, esc, pane: drawPane });
function bigScrap(on) { const b = $('#scrapbig'); b.hidden = !on; if (on) { b.innerHTML = '<div></div>'; scrap.mount(b.firstChild, true); } else { b.innerHTML = ''; drawPane(); drawSide(); } }
function bigPdf(on) { const b = $('#pdfbig'); b.hidden = !on; b.innerHTML = ''; $('#sidepdf').innerHTML = ''; if (on) { reader.stop(); pdfs.mount(b, true); b.querySelector('.pdfroll')?.focus({ preventScroll: true }); } else { pdfs.off(); drawPane(); drawSide(); } }
const library = Library({ sync: () => syncing.sync, toast, esc, open: (i, page) => pdfs.open(i, page), novel: () => S && !draft ? { id: S.id, title: S.title } : null, past: () => settings.pdfPast ||= [], load: i => pdfs.fetchDoc(i), pdfjs: () => pdfs.pdfjs(), reads: !Droid, connect: 'Connect this device in Devices first.',
  store: { read: () => Keep.read('notebooks/library.json'), write: t => Keep.text('notebooks/library.json', t), pic: k => Keep.file(`notebooks/libpic.${k}.jpg`), keepPic: (k, b) => Keep.blob(`notebooks/libpic.${k}.jpg`, b), text: h => Keep.read(`notebooks/libtext.${h}.json`), keepText: (h, t) => Keep.text(`notebooks/libtext.${h}.json`, t) } });
const pdfs = PdfView({ sync: () => syncing.sync, synced: () => !!settings.sync?.words, library: () => library, past: () => settings.pdfPast ||= [], books: () => syncing.books, S: () => S, save: quiet => quiet ? (clearTimeout(timer), timer = setTimeout(store, 600)) : save(), toast, esc, big: bigPdf, beside() { S.side = 'pdf'; viewing = null; save(); redraw(); if (innerWidth < 1000) tools(false); },
  live: () => !$('#sidepdf').hidden || !$('#pdfbig').hidden, changed() { if (!$('#pdfbig').hidden) return bigPdf(true); $('#sidepdf').innerHTML = ''; if (S.side !== 'pdf') S.side = 'pdf'; save(); redraw(); if (innerWidth < 1000) tools(false); } });
const outline = Outline({ S: () => S, esc, words, num, binder: () => binder });
function toPage() { $('#board').hidden = true; outline.show(false); if (currents.open) currents.close(); marks(); }
const binder = Binder({ S: () => S, order, save, esc, words, num, plain, toast, DO, step, open(id) { toPage(); open(id); }, on: docked, look: () => S.look, lay: () => dock(),
  renamed(id) { if (id === S.cur) $('#sname').textContent = S.scenes[id].name; const h = document.querySelector(`[data-still="${id}"] h2`); if (h) h.textContent = S.scenes[id].name; const l = order(), nx = l[l.indexOf(S.cur) + 1]; if (nx) $('#next').textContent = 'Next: ' + S.scenes[nx].name; $('#where').textContent = `${S.title}, ${chapOf(S.cur).name}`; drawPane(); if (boardUp()) drawBoard(); if (outline.open) outline.draw(); },
  marked(id, k) { bottom(); outline.marked(id, k); if (k !== 'target') { if (boardUp()) drawBoard(); if (S.tab === 'Notes' && id === S.cur && !document.activeElement?.closest('#pane')) drawPane(); } } });
const finder = Finder({ S: () => S, order, plain, esc, num, toast, open: id => open(id), act, idOf, viewing: () => viewing, setText, version, save, drawn() { drawPane(); counts(); } });
// where the cursor was on the page, for what is chosen in a menu
let spot = null; document.addEventListener('selectionchange', () => { const s = getSelection(); if (s.rangeCount && page.contains(s.anchorNode)) spot = s.getRangeAt(0).cloneRange(); });
const scrap = Scrap({ S: () => S, save, change, toast, big: bigScrap });
// ---------- opening novels ----------
let sure = '';
function blank(title) { const id = uid(); return { id: uid(), title, chapters: [{ id: uid(), name: 'Chapter 1', scenes: [id] }], scenes: { [id]: { name: 'New scene', card: '', note: '', text: [], old: [], oldIn: true } }, people: [], places: [], deep: [], currents: [], days: {} }; }
function wear(N, isDraft = false) { if (S) shelved.delete(S.id); shelved.delete(N.id); reader.stop(); viewing = null; query = ''; arrange = false; last = page; sure = ''; copied = ''; clearTimeout(copyT); $('#toast').hidden = true; finder.shut(); binder.fresh(); for (const x of ['#board', '#outline', '#scrapbig', '#pdfbig', '#sync']) $(x).hidden = true; if (currents.open) currents.close(); getSelection().removeAllRanges(); draft = isDraft; S = person(N); library.novel(); look(); drawPage(true); drawPane(); binder.show(S.cur, true); binder.visited(S.cur); }
async function addNovel(N) { await store(); wear(N); list.push({ id: N.id, title: N.title }); $('#welcome').hidden = true; await store(); warp.opened(); if (innerWidth < 1000) tools(false); }
async function openNovel(id) { await store(); shelved.delete(id); let N; try { N = await build(id); } catch { return toast('That novel could not be read. Nothing in it was changed.'); } remember(N); wear(N); $('#welcome').hidden = true; store(); warp.opened(); if (innerWidth < 1000) tools(false); }
function remember(N) { written.set(N.id + '/novel.json', novelDoc(N)); for (const [k, s] of Object.entries(N.scenes)) if (!s.lost) written.set(`${N.id}/scenes/${k}.json`, sceneDoc(s)); }
async function leave() { const next = list.find(x => !x.gone && x.id !== S.id); if (next) return openNovel(next.id); wear(blank('Untitled novel'), true); store(); }
async function handOver(how) { if (draft || !texted(S)) return toast('Write something first.'); await store(); clearTimeout(copyT); await copy(); try { if (!await Keep.hand(S.id, how)) toast('No app on this device can do that.'); } catch { toast('There is no copy yet. Try again in a moment.'); } }
function welcome() { const w = $('#welcome'); w.hidden = false; w.innerHTML = `<div><img src="logo.webp" alt=""><h1>Neptunia</h1><button class="fill" data-hi="new">Start a new novel</button><button class="edge" data-hi="invited">I have an invitation to write together</button><button class="edge" data-hi="scriv">Bring in a Scrivener project</button><button class="edge" data-hi="sync">Connect to my other devices</button><button class="quiet" data-hi="trial">Look around in a sample novel</button></div>`; }
$('#welcome').addEventListener('click', e => { const k = e.target.closest('[data-hi]')?.dataset.hi; if (!k) return; $('#welcome').hidden = true; if (k === 'new') page.focus(); else if (k === 'scriv') DO.import(); else if (k === 'trial') DO.trial(); else if (k === 'invited') { S.tab = 'Together'; tools(true); document.querySelector('[data-tw=join]').click(); } else { S.tab = 'Devices'; tools(true); } });

// ---------- time warp: the whole novel at a moment ----------
const whole = N => new Set([...N.chapters.flatMap(c => c.scenes), ...N.deep.map(d => d.scene).filter(Boolean)]);
const warp = TimeWarp({ S: () => S, draft: () => draft || !texted(S), settings: () => settings, saveSettings: () => save(), toast, esc, pane: () => S.tab === 'Warp' && drawPane(), here: id => list.some(x => x.id === id),
  key: () => novelDoc(S) + J_(S.scrap) + [...whole(S)].map(k => S.scenes[k].lost ? '' : sceneDoc(S.scenes[k])).join(), words: () => order().reduce((a, id) => a + words(S.scenes[id].text), 0),
  doc: () => J_({ neptune: 1, novel: JSON.parse(novelDoc(S)), scenes: Object.fromEntries([...whole(S)].filter(k => !S.scenes[k].lost).map(k => [k, JSON.parse(sceneDoc(S.scenes[k]))])), scrap: S.scrap }),
  async back(d) { reader.stop(); viewing = null; for (const [k, v] of Object.entries(d.scenes)) { const s = S.scenes[k]; if (!s || v.missing) { S.scenes[k] ||= v.missing ? lost() : { ...v, old: [] }; continue; } if (J_(s.text) !== J_(v.text)) version(s, 'Before going back in Time warp', s.text, k); delete s.lost; wearMeta(s, v); Object.assign(s, v); }
    const { id: _, scenes: __, scrap: sheets, ...n } = d; Object.assign(S, n); S.scrap = sheets.length ? sheets : [scrap.fresh()]; S.scrapAt = 0; if (!order().includes(S.cur)) S.cur = order()[0]; $('#toast').hidden = true; save(); redraw(); await store(); },
  async separate(d, at) { const N = { ...d, id: uid(), title: `${d.title}, ${at}`, days: {}, scenes: Object.fromEntries(Object.entries(d.scenes).map(([k, v]) => [k, v.missing ? lost() : { ...v, old: [], oldIn: true }])) }; await addNovel(N); toList(); toast('Opened as a separate novel. Your own novel is unchanged.'); } });

const diary = Diary({ S: () => S, esc, num, count, key: dayKey, me: () => settings.together?.me || '', open: id => { toPage(); open(id); }, shown(on) { if (on) { reader.stop(); if (innerWidth < 1000) tools(false); } } });
const backup = Backups({ settings: () => settings, saveSettings: () => syncApi.saveSettings(), novels: () => list, async local(id) { if (S?.id === id && !draft) await store(); return syncApi.local(id); }, toast, esc, plain, pane: () => S?.tab === 'Backup' && !$('#tools').hidden && document.activeElement?.id !== 'backdir' && drawPane(), read: b => warp.file(b), separate: (d, n) => warp.apart(d, n) });
// ---------- syncing: what it needs to know about the novels, open or not ----------
const docsOf = N => new Map([['n', novelDoc(N)], ['p', J_(N.scrap)], ['d-' + settings.device, daysDoc(N)], ...Object.entries(N.scenes).filter(([, s]) => !s.lost).map(([k, s]) => ['s-' + k, sceneDoc(s)])]);
const fileOf = t => t === 'n' ? 'novel.json' : t === 'p' ? 'scrap.json' : t[0] === 'd' ? `days/${t.slice(2)}.json` : `scenes/${t.slice(2)}.json`;
const shelved = new Map(); // novels that aren't open, as they were last read
const exporting = Exporting({ novel: () => S, settings: () => settings, esc, toast, save, show(h) { $('#sync').hidden = false; $('#sync').innerHTML = h; }, hide: () => DO.unsync(),
  async duplicate(name) { await store(); const from = S.title, N = JSON.parse(J_({ title: name, chapters: S.chapters, people: S.people, places: S.places, deep: S.deep, currents: S.currents, scrap: S.scrap, ...novelMeta(S), scenes: Object.fromEntries(Object.entries(S.scenes).map(([k, s]) => [k, { name: s.name, card: s.card, note: s.note, text: s.text, ...meta(s), old: [], oldIn: true, ...(s.lost ? { lost: true } : {}) }])) })); await addNovel({ ...N, id: uid(), days: {} }); DO.unsync(); S.tab = 'Novels'; tools(true); drawPane(); toast(`This is the copy. “${from}” is unchanged.`); } });
const updates = Updates({ version: VERSION, wanted: () => (settings.look?.news ?? S?.look.news) !== false, toast: (t, label, act) => toast(t, act, label), save: async () => { await store(); settle(); await Keep.text('settings.json', J_(settings)); }, changed: () => ['Novels', 'Devices', 'Settings'].includes(S?.tab) && drawPane() });
// two joins never work on the same things at once
let lane1 = Promise.resolve(); const one = f => { const p = lane1.then(f); lane1 = p.catch(() => {}); return p; };
const together = Together({ settings: () => settings, saveSettings: () => syncApi.saveSettings(), list: () => list.map(x => x.id === S?.id && S.title ? { ...x, title: S.title } : x), local: id => syncApi.local(id), take: (id, t, text, how) => syncApi.take(id, t, text, how), one, counted: id => tallies(id), own: () => syncing.sync, ownBase: (id, t) => syncing.base(id, t), toast: (t, act, label) => toast(t, act, label), esc, openNovel: id => S.id === id || openNovel(id), S: () => S, isDraft: () => draft, id: uid, devices() { S.tab = 'Devices'; drawPane(); },
  pane: live => { if (S?.tab !== 'Together' || $('#tools').hidden) return; if (live || together.typing() && document.activeElement?.closest('#pane')?.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) together.lively(); else drawPane(); }, mates: () => mates(),
  spot() { let p = getSelection().anchorNode; if (page.contains(p)) while (p && p.parentNode !== page) p = p.parentNode; else p = page.querySelector(':scope > .here'); return { n: draft ? '' : S.id, s: S.cur, i: p ? [...page.children].indexOf(p) : -1 }; } });
// who else is in this novel: a line above the scene, a mark at their paragraph, and their name in the list of scenes
let theirs = null; function mates() { const m = S && !draft ? together.mates(S.id) : null, h = m?.here.find(x => x.n === S.id), b = $('#mate'), k = $('#marker'); theirs = h && S.scenes[h.s] ? h.s : null;
  b.hidden = !m; if (m) { const who = m.name ? `Shared with ${m.name}` : 'Shared, but nobody has said yes yet', t = m.state === 'offline' ? `${who}. The server can’t be reached, so keep writing` : !h ? who : h.s === S.cur ? `${h.name} is in this scene too` : theirs ? `${h.name} is in “${S.scenes[h.s].name}”. Go there` : `${h.name} is here`; if (b.textContent !== t) b.textContent = t; b.classList.toggle('on', !!h); }
  const p = h && h.s === S.cur && !viewing ? page.children[Math.min(h.i, page.children.length - 1)] : null; k.hidden = !p; if (p) { k.style.top = p.offsetTop + 'px'; k.style.left = page.offsetLeft + 'px'; k.style.width = page.offsetWidth + 'px'; k.style.height = p.offsetHeight + 'px'; k.firstChild.textContent = h.name; }
  for (const e of document.querySelectorAll('.mated')) if ((e.closest('[data-scene]')?.dataset.scene) !== theirs) { e.classList.remove('mated'); delete e.dataset.mate; } if (theirs) for (const e of document.querySelectorAll(`#blist [data-scene="${theirs}"] .bname, #list [data-scene="${theirs}"] .go`)) { e.classList.add('mated'); e.dataset.mate = h.name; } }
$('#mate').onclick = () => { if (theirs && theirs !== S.cur) { toPage(); open(theirs); } else { S.tab = 'Together'; tools(true); } };
addEventListener('resize', () => S && mates()); page.addEventListener('input', () => mates());
const syncApi = { answered: a => updates.look(a), one, together: () => together, settings: () => settings, toast, esc, pane: () => S.tab === 'Devices' && drawPane(), saveSettings: () => { settle(); const t = J_(settings); written.set('settings.json', t); return Keep.text('settings.json', t); },
  status() { const e = $('#syncline'); if (e) e.textContent = syncing.line(); $('#cloud').hidden = !syncing.on || syncing.state === 'ok' || syncing.state === 'starting'; if (syncing.state === 'ok') { library.online(); pdfs.online(); } },
  news: l => library.news(l),
  novels: async () => list.map(x => x.id), pdfjs: () => pdfs.pdfjs(), books: id => pdfs.updated(id),
  async local(id) { if (S?.id === id && !draft) return docsOf(S); if (!shelved.has(id)) { const m = new Map(), n = await Keep.read(id + '/novel.json'); if (n) { m.set('n', J_(n)); const p = await Keep.read(id + '/scrap.json'); if (p) m.set('p', J_(p)); const d = await Keep.read(`${id}/days/${settings.device}.json`); if (d) m.set('d-' + settings.device, J_(d)); } for (const [k, v] of Object.entries(await Keep.folder(id, 'scenes'))) if (v?.text) m.set('s-' + k, J_(v)); shelved.set(id, m); } return shelved.get(id); },
  async take(id, t, text, how) { const v = JSON.parse(text);
    if (S?.id === id && !draft) { if (t[0] === 's' && S.scenes[t.slice(2)] ? words(S.scenes[t.slice(2)].text) - words(v.text) >= 25 : t === 'n' && order().length > v.chapters.reduce((a, c) => a + c.scenes.length, 0)) warp.joining(); if (t[0] === 's') { const k = t.slice(2), s = S.scenes[k]; if (!s) S.scenes[k] = { ...v, old: [] }; else { if (how.from) { if (Date.now() - (s.snapOther || 0) > GAP) { s.snapOther = Date.now(); if (J_(s.text) !== J_(v.text)) version(s, `Before ${how.from} wrote`, s.text, k); } } else if (how.clash || how.theirs) version(s, 'Before joining two devices', s.text, k); const same = J_(s.text) === J_(v.text); delete s.lost; s.card = v.card; s.note = v.note; s.name = v.name; wearMeta(s, v); if (!same) setText(k, v.text); if (k === S.cur && document.activeElement !== $('#sname')) $('#sname').textContent = v.name; if (how.clash) toast(how.from ? `You and ${how.from} changed the same words in “${v.name}”. Both are on the page, one after the other.` : `Two devices changed the same words in “${v.name}”. Both are on the page, one after the other.`); } }
      else if (t === 'n') { const { id: _, ...x } = v; if (!('gone' in x)) delete S.gone; for (const k of x.chapters.flatMap(c => c.scenes)) S.scenes[k] ||= lost(); $('#toast').hidden = true; Object.assign(S, x); if (S.gone) { store(); await leave(); return; } if (!order().includes(S.cur)) { S.cur = order()[0]; viewing = null; drawPage(true); } }
      else if (t === 'p') { S.scrap = v.length ? v : [scrap.fresh()]; S.scrapAt = Math.min(S.scrapAt, S.scrap.length - 1); if (!document.activeElement?.closest?.('.paper')) scrap.again(); } else await day(id, t, text);
      const busyIn = document.activeElement?.closest('#pane,#outline') && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName); if (!busyIn && t !== 'p') { drawPane(); if (boardUp()) drawBoard(); if (outline.open) outline.draw(); } else binder.draw(); if (t === 'n' && !viewing) { $('#where').textContent = `${S.title}, ${chapOf(S.cur).name}`; } save(); return; }
    if (t[0] === 'd') return day(id, t, text); const m = await this.local(id); await Keep.text(id + '/' + fileOf(t), text); m.set(t, text); written.delete(id + '/' + fileOf(t));
    if (t === 'n') { const x = list.find(x => x.id === id), first = !list.some(x => !x.gone); if (x) { x.title = v.title; x.gone = v.gone; } else list.push({ id, title: v.title, gone: v.gone }); if (S && draft && first && !v.gone && !texted(S)) await openNovel(id); else if (S?.tab === 'Novels') drawPane(); } },
  async dropped(id) { shelved.delete(id); if (S?.id === id) { S.gone ||= Date.now(); draft = true; await leave(); } await Keep.drop(id); list = list.filter(x => x.id !== id); for (const k of written.keys()) if (k.startsWith(id + '/')) written.delete(k); if (S?.tab === 'Novels') drawPane(); } };
const syncing = Syncing(syncApi);
async function tallies(id) { if (S?.id === id && !draft) { byOthers(S, await Keep.folder(id, 'days')); diary.side(); if (diary.open) diary.draw(); } }
async function day(id, t, text) { await Keep.text(id + '/' + fileOf(t), text); if (S?.id !== id || t.slice(2) === settings.device) return; byOthers(S, await Keep.folder(id, 'days')); diary.side(); if (diary.open) diary.draw(); }

const book = ReadMode({ S: () => S, show, esc, save, reader: () => reader, hide: on => { reader.stop(); tools(false); for (const x of [desk, $('#desk2')]) x.inert = on; if (!on) drawPage(); },
  edit(id, n) { open(id); const p = page.children[n]; if (p) { p.scrollIntoView({ block: 'center' }); page.focus({ preventScroll: true }); getSelection().collapse(p, 0); here(); } } });
$('#reading').onclick = () => book.open() || toast('There is nothing written to read yet.');
const reader = Reader({ more: () => DO.voices(), from: () => book.on ? book.first() : null, follow: r => book.on && (book.follow(r), true), pages: () => book.on ? { el: book.flow } : { el: act(), id: idOf(act()) }, prefs: () => S.voice, save, toast, esc,
  next() { if (book.on) return book.chapter(1); if (viewing || act() === page2) return false; const a = order(), nx = a.slice(a.indexOf(S.cur) + 1).find(id => S.scenes[id].text.length); if (!nx || chapOf(nx) !== chapOf(S.cur)) return false; S.cur = nx; save(); drawPage(true); drawPane(); return true; } });
$('#cloud').onclick = () => { S.tab = 'Devices'; tools(true); };
$('#readme').onclick = () => reader.open ? reader.stop() : reader.start();
window.speechSynthesis?.getVoices();

// ---------- moving scenes and chapters ----------
function step(id, d) { const ci = S.chapters.findIndex(c => c.id === id);
  if (ci >= 0) { const j = ci + d; if (S.chapters[j]) change('Chapter moved', () => { const [c] = S.chapters.splice(ci, 1); S.chapters.splice(j, 0, c); }); return; }
  const c = chapOf(id), i = c.scenes.indexOf(id), k = S.chapters.indexOf(c), j = i + d;
  if (c.scenes[j]) change('Scene moved', () => { c.scenes.splice(i, 1); c.scenes.splice(j, 0, id); });
  else if (S.chapters[k + d]) change('Scene moved', () => put(id, S.chapters[k + d].id, d > 0 ? S.chapters[k + d].scenes[0] : null)); }
document.addEventListener('pointerdown', e => {
  // in the list beside the page a whole row can be dragged; elsewhere its handle
  const row = e.pointerType === 'mouse' && !e.target.closest('.bmore,.bfold,input') && e.target.closest('#blist .brow'), g = row || e.target.closest('[data-grip]'); if (!g || e.button) return; if (!row) { e.preventDefault(); g.focus(); }
  const id = row ? row.dataset.scene || row.parentNode.dataset.chap : g.dataset.grip, isChap = S.chapters.some(c => c.id === id), box = row ? $('#blist') : boardUp() ? $('#board') : $('#pane'), me = g.closest(isChap ? '[data-chap]' : '[data-scene]'), flat = !!row || !boardUp();
  let line, to, x = e.clientX, y = e.clientY, sx = x, sy = y, raf;
  const aim = () => { to = null; const over = document.elementFromPoint(x, y), chap = over?.closest('[data-chap]'); if (!chap || !box.contains(chap)) { if (line) line.hidden = true; return; }
    let r, after;
    if (isChap) { r = chap.getBoundingClientRect(); after = y > r.top + r.height / 2; const n = after ? chap.nextElementSibling?.dataset.chap : chap.dataset.chap; to = { before: n || null }; }
    else { const s = over.closest('[data-scene]'), all = [...chap.querySelectorAll('[data-scene]')], folded = chap.classList.contains('folded'), ref = s || all[all.length - 1];
      if (!ref || folded) { r = chap.getBoundingClientRect(); after = false; to = { chap: chap.dataset.chap, before: null }; }
      else { r = ref.getBoundingClientRect(); after = !s ? true : flat ? y > r.top + r.height / 2 : x > r.left + r.width / 2; const n = after ? all[all.indexOf(ref) + 1] : ref; to = { chap: chap.dataset.chap, before: n?.dataset.scene || null }; } }
    line.hidden = false; Object.assign(line.style, flat || !r.width ? { left: r.left + 'px', width: r.width + 'px', height: '3px', top: (after ? r.bottom : r.top) - 1 + 'px' } : { left: (after ? r.right + 5 : r.left - 8) + 'px', width: '3px', top: r.top + 'px', height: r.height + 'px' }); };
  const scroll = () => { const b = box.getBoundingClientRect(); if (y < b.top + 50) box.scrollTop -= 9; else if (y > b.bottom - 50) box.scrollTop += 9; if (line) aim(); raf = requestAnimationFrame(scroll); };
  const move = v => { x = v.clientX; y = v.clientY; if (!line && Math.hypot(x - sx, y - sy) > 5) { line = document.createElement('div'); line.className = 'line'; body.append(line); me.classList.add('drag'); scroll(); } if (line) aim(); };
  const up = v => { cancelAnimationFrame(raf); line?.remove(); me.classList.remove('drag'); for (const [k, f] of ev) removeEventListener(k, f);
    if (v.type !== 'pointerup' || !line || !to || to.before === id) return;
    if (isChap) { const i = S.chapters.findIndex(c => c.id === id); if ((S.chapters[i + 1]?.id || null) === to.before) return; change('Chapter moved', () => { const [c] = S.chapters.splice(i, 1), j = S.chapters.findIndex(c => c.id === to.before); S.chapters.splice(j < 0 ? S.chapters.length : j, 0, c); }); }
    else { const c = chapOf(id); if (c.id === to.chap && (c.scenes[c.scenes.indexOf(id) + 1] || null) === to.before) return; change('Scene moved', () => put(id, to.chap, to.before)); } };
  const ev = [['pointermove', move], ['pointerup', up], ['pointercancel', up]]; for (const [k, f] of ev) addEventListener(k, f);
});

// ---------- the aurora: two slow curtains of light, green at the foot and violet above ----------
let glow, glowEnd;
function aurora() {
  const c = $('#aurora'), W = c.width, H = c.height, x = c.getContext('2d'), im = x.createImageData(W, H), px = im.data, still = matchMedia('(prefers-reduced-motion:reduce)').matches, t0 = performance.now();
  const foot = new Float32Array(W), ray = new Float32Array(W), tall = new Float32Array(W), sin = Math.sin;
  let last = -99; cancelAnimationFrame(glow); clearTimeout(glowEnd); c.classList.add('on');
  const draw = now => { glow = requestAnimationFrame(draw); if (now - last < 45) return; last = now; const t = still ? 20 : (now - t0) / 1000 + 20; px.fill(0);
    for (let k = 0; k < 2; k++) {
      for (let i = 0; i < W; i++) { const u = i / W * 6 + k * 3.7;
        foot[i] = H * (.60 - k * .20 + .11 * sin(u * 1.1 + t * .05) + .05 * sin(u * 2.7 - t * .08 + k) + .018 * sin(u * 7 + t * .13));
        const fold = u + .35 * sin(u * 1.9 + t * .06); // folds bunch the rays together
        const fine = .5 + .22 * sin(fold * 19 + t * .21) + .16 * sin(fold * 43 - t * .33) + .12 * sin(fold * 91 + t * .5);
        ray[i] = Math.max(0, fine) * (.35 + .65 * (.5 + .5 * sin(fold * 1.6 - t * .07 + k * 2)) ** 1.6) * (k ? .55 : 1);
        tall[i] = H * (.15 + .16 * (.5 + .5 * sin(fold * 11 + t * .11))); }
      for (let y = 0, p = 0; y < H; y++) for (let i = 0; i < W; i++, p += 4) {
        const up = foot[i] - y; if (up < -9) continue;
        const a = ray[i] * (up < 0 ? (1 + up / 9) ** 2 : Math.exp(-up / tall[i])) * Math.min(1, y / 22); if (a < .004) continue;
        const v = Math.min(1, Math.max(0, up / (H * .34))), A = a * 235, o = px[p + 3], s = A + o; // blend the curtains by strength
        px[p] = (px[p] * o + (70 + 95 * v) * A) / s; px[p + 1] = (px[p + 1] * o + (225 - 135 * v) * A) / s; px[p + 2] = (px[p + 2] * o + (150 + 75 * v) * A) / s; px[p + 3] = Math.min(255, s); } }
    x.putImageData(im, 0, 0); };
  glow = requestAnimationFrame(draw);
  glowEnd = setTimeout(() => { c.classList.remove('on'); glowEnd = setTimeout(() => cancelAnimationFrame(glow), 7500); }, 45000);
}

// ---------- stars: single points of light, most of them faint ----------
const planet = World($('#world'), $('#planet')); let skyful = '';
function stars() { const many = S?.look.many ?? 100, now_ = [innerWidth, innerHeight, devicePixelRatio, many].join(); if (now_ === skyful) return; skyful = now_; const c = $('#stars'), d = devicePixelRatio || 1, w = c.width = innerWidth * d, h = c.height = innerHeight * d, x = c.getContext('2d'); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < innerWidth * innerHeight / 2600 * many / 100; i++) { const m = r() ** 5, t = r(); x.fillStyle = `rgba(${t > .8 ? '255,226,200' : t < .2 ? '205,220,255' : '245,242,238'},${.12 + m * .8})`; const q = m > .75 ? 1.5 * d : d; x.fillRect(Math.round(r() * w), Math.round(r() * h), q, q); } }
addEventListener('resize', stars);

(async () => {
  try { settings = await Keep.read('settings.json') || {}; } catch { settings = {}; } settings.device ||= uid(); settings.at ||= {};
  const bad = []; for (const id of await Keep.novels()) try { const n = await Keep.read(id + '/novel.json'); if (!n?.chapters) throw 0; list.push({ id, title: n.title, gone: n.gone }); } catch { bad.push(id); }
  let N = null; for (const x of [list.find(x => x.id === settings.novel && !x.gone), ...list.filter(x => !x.gone)].filter(Boolean)) try { N = await build(x.id); remember(N); break; } catch { if (!bad.includes(x.id)) bad.push(x.id); }
  wear(N || blank('Untitled novel'), !N); stars(); near(true, 4000); if (!N) welcome(); await store(); if (bad.length) toast(bad.length === 1 ? 'One novel could not be read. Its snapshots are in Time warp.' : bad.length + ' novels could not be read. Their snapshots are in Time warp.');
  await warp.look().catch(e => console.warn(e)); warp.opened(); await reader.ready(); syncing.start(); together.start(); $('#bug').onclick = () => bugs(); window.neptuneReady = true; body.dataset.ready = ''; neptuneIn(); if (!Droid) new EventSource('/_live').onmessage = () => neptuneIn();
})().catch(e => { console.error(e); body.replaceChildren('Neptunia could not read its files. Close it and open it again. ' + e.message); });
window.neptuneIn = async () => { for (const f of await Keep.incoming()) { if (/pdf/i.test(f.type) || /\.pdf$/i.test(f.name)) await pdfs.take(await Keep.incomingFile(f.id), f.name.replace(/\.pdf$/i, '')); else toast('Neptunia can open PDFs that way. For a Scrivener project, use My novels.'); } };
// a bug: GitHub opens in the browser with what was written filled in, and nothing is sent before they press the button there
function bugs() { const d = document.createElement('dialog'); d.className = 'ask'; d.innerHTML = `<form method="dialog"><h2>Report a bug</h2><label>In a few words<input type="text" id="bugt" maxlength="100" autofocus></label><label>What happened<textarea id="bugw" rows="5" placeholder="What did you do, what happened, and what should have happened?"></textarea></label><p class="soft">This opens GitHub with it filled in. Nothing is sent until you press Create there, and you need a free GitHub account. Reports are public, so leave out names, and anything from your novel.</p><div class="row"><button class="fill" value="go">Open on GitHub</button><button class="quiet" value="">Cancel</button></div></form>`;
  d.onclose = () => { const t = $('#bugt').value.trim(), w = $('#bugw').value.trim(), go = d.returnValue === 'go' && (t || w); d.remove(); if (go) openOut('https://github.com/AuroraDizon/Neptune/issues/new?title=' + encodeURIComponent(t) + '&body=' + encodeURIComponent(w.slice(0, 3000) + `\n\nNeptunia ${VERSION} for ${Droid ? 'Android' : 'Windows'}`)); }; body.append(d); d.showModal(); }
const openOut = u => { if (Droid) { if (Droid.web) Droid.web(u); else toast('This version can’t open the browser.'); } else window.open(u, '_blank', 'noopener'); };
window.neptuneHide = () => { leaving = true; store(); leaving = false; copyLater(50); };
window.neptuneBack = () => { if (!$('#welcome').hidden) return false; if (library.back()) return true; const up = book.on || body.classList.contains('only') || !$('#tools').hidden || viewing || boardUp() || currents.open || ['#sync', '#scrapbig', '#pdfbig', '#outline', '#diary', '#finder', '#menu'].some(x => !$(x).hidden) || reader.open; if (up) dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return !!up; };
window.neptuneState = () => ({ ...S, fold: [...S.fold], list, settings, draft });
}
