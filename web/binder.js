// The scene list that stays beside the page on a wide window, with its menu, and the marks a scene can carry.
const LABELS = { red: ['Red', '#e0705f'], orange: ['Orange', '#e2a04f'], yellow: ['Yellow', '#d9c65a'], green: ['Green', '#74b787'], blue: ['Blue', '#5fa4e6'], violet: ['Violet', '#a98be0'] };
const STATUS = ['To do', 'First draft', 'Revised', 'Final draft', 'Done'];
const hue = l => Object.hasOwn(LABELS, l || '') ? LABELS[l][1] : '';
// what a scene can carry besides its words; written to its file only when it's there
const META = ['label', 'status', 'target', 'skip'];
const meta = s => { const r = {}; for (const k of ['label', 'status']) if (s?.[k] && typeof s[k] === 'string') r[k] = s[k]; const n = Math.round(+s?.target); if (n > 0) r.target = Math.min(999999, n); if (s?.skip === true) r.skip = true; return r; };
const wearMeta = (s, from) => { for (const k of META) delete s[k]; return Object.assign(s, meta(from)); };
// and what a novel can: its own names for the labels, and how long it should become
const novelMeta = n => { const r = {}, l = Object.entries(n?.labels || {}).filter(([k, v]) => Object.hasOwn(LABELS, k) && v && typeof v === 'string'); if (l.length) r.labels = Object.fromEntries(l); if (n?.aim && typeof n.aim === 'object') r.aim = { words: Math.max(0, Math.round(+n.aim.words) || 0), by: /^\d{4}-\d\d-\d\d$/.test(n.aim.by) ? n.aim.by : '' }; return r; };

function Binder(api) { // api: {S(), order, save, esc, words, num, DO, step, on(), look, renamed(id), marked(id), toast}
  const $ = s => document.querySelector(s), esc = api.esc, box = $('#blist'); let q = '', drawn = '', menuFor = null;
  const icon = (d, w = 1.5) => `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const labelName = l => api.S().labels?.[l] || LABELS[l]?.[0] || '', fold = () => api.S().fold;
  $('#nav').innerHTML = `<button data-b="shut" aria-label="Scene list" title="Hide or show the scene list (Ctrl+Shift+B)">${icon('M3 4h14v12H3zM8 4v12')}</button><button data-b="back" aria-label="Back" title="Back to the scene before (Alt+Left)">${icon('M12 4l-6 6 6 6')}</button><button data-b="ahead" aria-label="Forward" title="Forward again (Alt+Right)">${icon('M8 4l6 6-6 6')}</button>`;
  $('#bhead').innerHTML = `<button id="btitle" data-tab="Novels" title="My novels"></button><button data-b="foldall" id="bfoldall"></button>`;
  $('#bfoot').innerHTML = `<button data-b="scene" title="Add a scene after this one">${icon('M10 4v12M4 10h12')}Scene</button><button data-b="chapter" title="Add a chapter">${icon('M10 4v12M4 10h12')}Chapter</button><span id="btotal"></span>`;
  const more = (id, name) => `<button class="bmore" data-b="menu" data-id="${id}" aria-haspopup="menu" aria-label="More for ${esc(name)}">${icon('M4.5 10h.01M10 10h.01M15.5 10h.01', 2.6)}</button>`;
  function html() { const S = api.S();
    const about = [['Notes', 'People and places', S.people.length + S.places.length], ['Ideas', 'Ideas and cuts', S.deep.length], ['Scrap', 'Scrap paper', ''], ['PDFs', 'PDFs and Tempest', '']];
    return S.chapters.map(c => `<section class="bchap" data-chap="${c.id}"><div class="brow bhd"><button class="bfold" data-b="fold" data-id="${c.id}" aria-expanded="true" aria-label="Scenes of ${esc(c.name)}">${icon('M8 5l5 5-5 5')}</button><button class="bname" data-b="fold" data-id="${c.id}"><span>${esc(c.name)}</span></button>${more(c.id, c.name)}</div>` +
      c.scenes.map(id => { const s = S.scenes[id], h = hue(s.label); return `<div class="brow bsc${s.skip ? ' skip' : ''}" data-scene="${id}"><button class="bname" data-open="${id}" title="${esc(s.name)}${s.status ? ', ' + esc(s.status) : ''}"><i${h ? ` style="background:${h}"` : ''}></i><span>${esc(s.name)}</span><small data-bcount="${id}"></small></button>${more(id, s.name)}</div>`; }).join('') + '</section>').join('') +
      `<div class="babout"><p class="soft">Beside the novel</p>${about.map(([t, n, k]) => `<button data-tab="${t}"${t === 'Notes' ? ' data-to="people"' : ''}><span>${n}</span><small>${k || ''}</small></button>`).join('')}</div>`; }
  function hits() { const S = api.S(), k = q.trim().toLowerCase(), out = [];
    for (const id of api.order()) { const s = S.scenes[id]; for (const p of [s.name, ...s.text.map(api.plain), s.card, s.note]) { const i = p.toLowerCase().indexOf(k); if (i >= 0) out.push([id, p, i]); } }
    return `<p class="soft">${out.length ? api.num(out.length) + (out.length === 1 ? ' place' : ' places') : 'Not found'}</p>` + out.slice(0, 80).map(([id, p, i]) => `<button class="hit" data-open="${id}"><b>${esc(S.scenes[id].name)}</b><br>${i > 30 ? '…' : ''}${esc(p.slice(Math.max(0, i - 30), i))}<mark>${esc(p.slice(i, i + k.length))}</mark>${esc(p.slice(i + k.length, i + k.length + 50))}</button>`).join(''); }
  // the list is only made again when something in it is different, so that a double click or the keyboard keeps its place
  function draw() { const S = api.S(); if (!S || !api.on() || box.querySelector('.bedit')) return; const h = q.trim() ? hits() : html();
    if (h !== drawn) { const at = box.contains(document.activeElement) ? document.activeElement.closest('[data-scene],[data-chap]') : null, y = box.scrollTop; box.innerHTML = drawn = h; box.scrollTop = y; if (at) box.querySelector(at.dataset.scene ? `[data-scene="${at.dataset.scene}"] .bname` : `[data-chap="${at.dataset.chap}"] .bname`)?.focus({ preventScroll: true }); }
    $('#btitle').textContent = S.title; const all = S.chapters.length && S.chapters.every(c => fold().has(c.id)); $('#bfoldall').textContent = all ? 'Open all' : 'Fold all';
    for (const r of box.querySelectorAll('[data-scene]')) { const on = r.dataset.scene === S.cur; r.classList.toggle('on', on); on ? r.firstChild.setAttribute('aria-current', 'true') : r.firstChild.removeAttribute('aria-current'); }
    for (const c of S.chapters) { const e = box.querySelector(`[data-chap="${c.id}"]`); if (!e) break; e.classList.toggle('has', c.scenes.includes(S.cur)); e.classList.toggle('folded', fold().has(c.id)); e.querySelector('.bfold').setAttribute('aria-expanded', !fold().has(c.id)); } nav(); count(); }
  function count(id) { const S = api.S(); for (const e of id ? box.querySelectorAll(`[data-bcount="${id}"]`) : box.querySelectorAll('[data-bcount]')) { const s = S.scenes[e.dataset.bcount], n = api.words(s.text), t = s.target ? `${api.num(n)}/${api.num(s.target)}` : n ? api.num(n) : ''; if (e.textContent !== t) e.textContent = t; }
    $('#btotal').textContent = api.num(api.order().reduce((a, id) => a + api.words(S.scenes[id].text), 0)) + ' words'; }
  // the scene that is open is always in sight
  function show(id, stay) { const c = api.S().chapters.find(c => c.scenes.includes(id)); if (c && !stay && fold().delete(c.id)) draw(); box.querySelector(`[data-scene="${id}"]`)?.scrollIntoView({ block: 'nearest' }); }

  // ---- back and forward through the scenes that were open
  let trail = [], at = -1, going = false;
  function visited(id) { if (going || trail[at] === id) return; trail = [...trail.slice(Math.max(0, at - 60), at + 1), id]; at = trail.length - 1; nav(); }
  const reach = d => { const l = api.order(); for (let i = at + d; trail[i]; i += d) if (l.includes(trail[i]) && trail[i] !== api.S().cur) return i; return -1; };
  function nav() { $('[data-b=back]').disabled = reach(-1) < 0; $('[data-b=ahead]').disabled = reach(1) < 0; }
  function go(d) { const i = reach(d); if (i < 0) return; at = i; going = true; try { api.open(trail[i]); } finally { going = false; } nav(); }

  // ---- a new name, typed in the list itself
  function rename(id) { const S = api.S(), c = S.chapters.find(c => c.id === id); if (!c) show(id); const b = box.querySelector(c ? `[data-chap="${id}"] .bname` : `[data-scene="${id}"] .bname`); if (!b) return;
    const i = document.createElement('input'), was = c ? c.name : S.scenes[id].name; i.type = 'text'; i.className = 'bedit'; i.value = was; i.setAttribute('aria-label', 'New name'); b.hidden = true; b.after(i); i.focus(); i.select(); let over = false;
    const end = keep => { if (over) return; over = true; const v = i.value.trim(); i.remove(); drawn = ''; if (keep && v && v !== was) { if (c) c.name = v; else S.scenes[id].name = v; api.save(); api.renamed(id); } else draw(); };
    i.onblur = () => end(true); i.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); end(true); } else if (e.key === 'Escape') end(false); }; }

  // ---- the menu
  const M = $('#menu'), shutMenu = back => { if (M.hidden) return; M.hidden = true; if (back) (box.querySelector(`[data-scene="${menuFor}"] .bname, [data-chap="${menuFor}"] .bname`))?.focus({ preventScroll: true }); };
  function menu(id, x, y) { const S = api.S(), c = S.chapters.find(c => c.id === id), s = S.scenes[id], it = (k, t, key = '', off) => `<button role="menuitem" data-m="${k}"${off ? ' disabled' : ''}>${t}${key ? `<small>${key}</small>` : ''}</button>`, l = api.order(), here = id === S.cur; menuFor = id;
    M.innerHTML = c ? it('rename', 'Rename', 'F2') + it('add', 'Add a scene here') + it('chapbelow', 'Add a chapter after this one') + '<hr>' + it('only', 'Fold the other chapters') + it('up', 'Move up', 'Alt+↑', S.chapters[0] === c) + it('down', 'Move down', 'Alt+↓', S.chapters.at(-1) === c) + '<hr>' + it('delc', 'Remove the chapter')
      : it('open', 'Open', '', here) + it('beside', 'Open beside the page', '', here) + it('rename', 'Rename', 'F2') + `<div class="mlabels" role="group" aria-label="Label">${Object.keys(LABELS).map(k => `<button role="menuitemradio" aria-checked="${s.label === k}" data-m="label" data-v="${k}" aria-label="${esc(labelName(k))}" title="${esc(labelName(k))}"><i style="background:${hue(k)}"></i></button>`).join('')}<button role="menuitemradio" aria-checked="${!s.label}" data-m="label" data-v="" aria-label="No label" title="No label"><i></i></button></div>
        <label class="mstatus">Status<select data-mark="status" data-id="${id}">${statuses(s)}</select></label><hr>` + it('below', 'Add a scene after this one') + it('twin', 'Make a second copy') + it('split', 'Split where the cursor is', '', !here) + it('join', 'Join with the next scene', '', l.indexOf(id) === l.length - 1) + it('skip', s.skip ? 'Put it in exports again' : 'Leave it out of exports') + '<hr>' + it('up', 'Move up', 'Alt+↑', l[0] === id && S.chapters[0].scenes[0] === id) + it('down', 'Move down', 'Alt+↓', S.chapters.at(-1).scenes.at(-1) === id) + '<hr>' + it('dels', 'Move to Ideas', 'Delete');
    M.hidden = false; const r = M.getBoundingClientRect(); M.style.left = Math.max(6, Math.min(x, innerWidth - r.width - 6)) + 'px'; M.style.top = Math.max(6, Math.min(y, innerHeight - r.height - 6)) + 'px'; M.querySelector('button:not(:disabled)').focus({ preventScroll: true }); }
  const statuses = s => `<option value="">None</option>` + [...STATUS, ...(s.status && !STATUS.includes(s.status) ? [s.status] : [])].map(t => `<option${t === s.status ? ' selected' : ''}>${esc(t)}</option>`).join('');
  const labels = s => `<option value="">None</option>` + Object.keys(LABELS).map(k => `<option value="${k}"${k === s.label ? ' selected' : ''}>${esc(labelName(k))}</option>`).join('');
  function mark(id, k, v) { const s = api.S().scenes[id]; if (!s) return; if (v) s[k] = v; else delete s[k]; api.save(); drawn = k === 'target' ? drawn : ''; draw(); api.marked(id, k); }
  M.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; const k = b.dataset.m, id = menuFor, D = api.DO, d = { dataset: { id } }; shutMenu(k !== 'rename');
    if (k === 'rename') rename(id); else if (k === 'open') api.open(id); else if (k === 'up' || k === 'down') move(id, k === 'up' ? -1 : 1); else if (k === 'label') mark(id, 'label', b.dataset.v); else if (k === 'skip') { mark(id, 'skip', !api.S().scenes[id].skip); api.toast(api.S().scenes[id].skip ? 'Exports leave this scene out.' : 'Exports have this scene again.'); }
    else if (k === 'add') { fold().delete(id); D.scene(d); } else if (k === 'only') { api.S().fold = new Set(api.S().chapters.map(c => c.id).filter(x => x !== id)); api.save(); draw(); } else D[k](d); });
  M.addEventListener('keydown', e => { const l = [...M.querySelectorAll('button:not(:disabled),select')], i = l.indexOf(document.activeElement); if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); shutMenu(true); } else if (/^Arrow(Up|Down)$/.test(e.key) && document.activeElement.tagName !== 'SELECT') { e.preventDefault(); l[(i + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length].focus(); } });
  addEventListener('pointerdown', e => { if (!M.contains(e.target)) shutMenu(); }, true); addEventListener('blur', () => shutMenu()); addEventListener('resize', () => shutMenu());
  box.addEventListener('contextmenu', e => { const r = e.target.closest('[data-scene],[data-chap]'); if (!r || e.target.closest('.bedit')) return; e.preventDefault(); const at = r.getBoundingClientRect(), key = !e.clientX && !e.clientY; menu(r.dataset.scene || r.dataset.chap, key ? at.left + 40 : e.clientX, key ? at.bottom : e.clientY); });
  box.addEventListener('dblclick', e => { const r = e.target.closest('.bname')?.closest('[data-scene],[data-chap]'); if (r) rename(r.dataset.scene || r.dataset.chap); });

  function move(id, d) { api.step(id, d); show(id); box.querySelector(`[data-scene="${id}"] .bname, [data-chap="${id}"] .bname`)?.focus({ preventScroll: true }); }
  box.addEventListener('keydown', e => { const n = e.target.closest('.bname'); if (!n) return; const r = n.closest('[data-scene],[data-chap]'), id = r.dataset.scene || r.dataset.chap, isC = !r.dataset.scene, l = [...box.querySelectorAll('.bname')].filter(x => x.offsetParent), i = l.indexOf(n), k = e.key;
    if (/^Arrow(Up|Down)$/.test(k)) { e.preventDefault(); if (e.altKey) move(id, k === 'ArrowUp' ? -1 : 1); else l[i + (k === 'ArrowUp' ? -1 : 1)]?.focus(); }
    else if (k === 'ArrowLeft' && !e.altKey) { e.preventDefault(); if (isC) { fold().add(id); api.save(); draw(); } else r.closest('[data-chap]').querySelector('.bname').focus(); }
    else if (k === 'ArrowRight' && !e.altKey && isC) { e.preventDefault(); fold().delete(id); api.save(); draw(); }
    else if (k === 'F2') { e.preventDefault(); rename(id); } else if (k === 'Delete') { e.preventDefault(); api.DO[isC ? 'delc' : 'dels']({ dataset: { id } }); } });

  // ---- hiding it, and how wide it is
  function shut(on) { api.look().shut = on; api.save(); api.lay(); }
  const Z = $('#bsize'), wide = w => { api.look().bw = Math.round(Math.max(190, Math.min(w, 520, innerWidth * .45))); api.lay(); Z.setAttribute('aria-valuenow', api.look().bw); };
  Z.addEventListener('pointerdown', e => { e.preventDefault(); Z.setPointerCapture(e.pointerId); const m = v => wide(v.clientX), u = () => { Z.removeEventListener('pointermove', m); Z.removeEventListener('lostpointercapture', u); document.body.classList.remove('sizing'); api.save(); }; document.body.classList.add('sizing'); Z.addEventListener('pointermove', m); Z.addEventListener('lostpointercapture', u); });
  Z.addEventListener('dblclick', () => { wide(290); api.save(); }); Z.addEventListener('keydown', e => { if (/^Arrow(Left|Right)$/.test(e.key)) { e.preventDefault(); wide(api.look().bw + (e.key === 'ArrowLeft' ? -16 : 16)); api.save(); } });

  document.addEventListener('click', e => { const b = e.target.closest('[data-b]'); if (!b) return; const k = b.dataset.b, id = b.dataset.id, S = api.S();
    if (k === 'shut') shut(!api.look().shut); else if (k === 'back') go(-1); else if (k === 'ahead') go(1);
    else if (k === 'fold') { fold().has(id) ? fold().delete(id) : fold().add(id); api.save(); draw(); }
    else if (k === 'foldall') { S.fold = new Set(S.chapters.every(c => fold().has(c.id)) ? [] : S.chapters.map(c => c.id)); api.save(); draw(); }
    else if (k === 'menu') { const r = b.getBoundingClientRect(); menu(id, r.left, r.bottom + 2); }
    else if (k === 'scene') api.DO.below({ dataset: { id: S.cur } }); else if (k === 'chapter') { api.DO.chapbelow({ dataset: { id: S.chapters.at(-1).id } }); } });
  $('#bfind').addEventListener('input', e => { q = e.target.value; box.scrollTop = 0; draw(); });
  document.addEventListener('change', e => { const d = e.target.dataset; if (d.mark && d.mark !== 'target') { mark(d.id, d.mark, e.target.value); shutMenu(); } });
  document.addEventListener('input', e => { const d = e.target.dataset; if (d.mark === 'target') mark(d.id, 'target', Math.min(999999, parseInt(e.target.value.replace(/\D/g, '')) || 0)); if (d.lname) { const S = api.S(), l = { ...S.labels }; if (e.target.value.trim()) l[d.lname] = e.target.value.trim(); else delete l[d.lname]; S.labels = l; api.save(); } });
  addEventListener('keydown', e => { const k = e.key.toLowerCase(); if (!api.on()) return; if (e.ctrlKey && e.shiftKey && k === 'b') { e.preventDefault(); shut(!api.look().shut); } else if (e.altKey && !e.ctrlKey && /^arrow(left|right)$/.test(k)) { e.preventDefault(); go(k === 'arrowleft' ? -1 : 1); } });
  return { draw, count, show, visited, rename, labelName, statuses, labels, shut, menuOpen: () => !M.hidden, shutMenu,
    fresh() { q = ''; $('#bfind').value = ''; drawn = ''; trail = []; at = -1; shutMenu(); } };
}
