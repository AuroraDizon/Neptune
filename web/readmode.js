// Read mode: the novel as a book, one chapter at a time. Nothing can be changed here by accident.
// The place is kept as chapter, scene and paragraph, so it survives a new font, a turned tablet or an edit elsewhere.
function ReadMode(api) { // api: {S(), show(text) -> html, esc, save, reader(), edit(id, n), hide(on)}
  const el = document.getElementById('book'), body = document.body; let flow, leaf, ro, uiT, at = 0;
  const chaps = () => api.S().chapters.filter(c => c.scenes.some(id => api.S().scenes[id].text.length)), prefs = () => api.S().read;
  const chap = () => chaps().find(c => c.id === prefs().chap) || chaps()[0], scroll = () => prefs().way === 'scroll';
  const gap = () => parseFloat(getComputedStyle(flow).columnGap) || 0, step = () => flow.clientWidth + gap(), pages = () => Math.max(1, Math.ceil((flow.scrollWidth + gap()) / step() - .05));
  function open() { if (!chaps().length) return false; const S = api.S(), c = S.chapters.find(c => c.scenes.includes(S.cur)); if (!S.scenes[prefs().scene]) { prefs().chap = c.id; prefs().scene = S.cur; prefs().n = 0; }
    api.hide(true); el.hidden = false; body.classList.add('reading'); draw(); ui(true, 4000); leaf.focus({ preventScroll: true }); return true; }
  function close() { api.reader().stop(); el.hidden = true; body.classList.remove('reading'); ro?.disconnect(); api.hide(false); }
  function draw() { const S = api.S(), c = chap(), list = chaps(), esc = api.esc; prefs().chap = c.id;
    el.innerHTML = `<header><button data-read="close">Back to writing</button><select id="rchap" aria-label="Chapter">${list.map(x => `<option value="${x.id}"${x === c ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select><button data-read="aloud">Read to me</button><button data-read="way">${scroll() ? 'Turn pages' : 'Scroll'}</button><button data-read="edit">Edit this scene</button></header>` +
      `<div class="leaf${scroll() ? ' scroll' : ''}" tabindex="0" aria-label="${esc(c.name)}"><div class="flowing page"><h1>${esc(c.name)}</h1>${c.scenes.filter(id => S.scenes[id].text.length).map((id, i) => (i ? '<p class="c brk" aria-hidden="true">* * *</p>' : '') + api.show(S.scenes[id].text).replace(/<p/g, `<p data-id="${id}"`)).join('')}<div class="end">${list.indexOf(c) < list.length - 1 ? '<button class="edge" data-read="next">Next chapter</button>' : '<span class="soft">The end, so far</span>'}</div></div></div><footer role="status"></footer>`;
    leaf = el.querySelector('.leaf'); flow = el.querySelector('.flowing'); if (scroll()) leaf.onscroll = () => { keep(); foot(); };
    ro?.disconnect(); ro = new ResizeObserver(() => go(false)); ro.observe(leaf); go(false); }
  const target = () => { const all = [...flow.querySelectorAll('[data-id]')], mine = all.filter(p => p.dataset.id === prefs().scene); return !prefs().n && mine[0] === all[0] ? flow.firstElementChild : mine[Math.min(prefs().n || 0, mine.length - 1)] || flow.firstElementChild; };
  const pageOf = r => Math.max(0, Math.floor((r.left - flow.getBoundingClientRect().left + 2) / step()));
  function go(smooth) { const t = target(); if (scroll()) leaf.scrollTop += t.getBoundingClientRect().top - leaf.getBoundingClientRect().top - 24; else turn(pageOf(t.getClientRects()[0] || t.getBoundingClientRect()), false, smooth); foot(); }
  function turn(n, save = true, smooth = true) { at = Math.max(0, Math.min(pages() - 1, n)); flow.style.transition = smooth ? '' : 'none'; flow.style.transform = `translateX(${-at * step()}px)`; if (save) keep(); foot(); }
  // the first paragraph that begins on this page, or the one running on from the page before
  function first() { const all = [...flow.querySelectorAll('[data-id]')]; if (scroll()) { const y = leaf.getBoundingClientRect().top; return all.find(p => p.getBoundingClientRect().bottom > y + 10) || all[all.length - 1]; }
    const x0 = flow.getBoundingClientRect().left, on = p => [...p.getClientRects()].map(r => Math.floor((r.left - x0 + 2) / step())); return all.find(p => on(p)[0] === at) || all.find(p => on(p).includes(at)) || all[0]; }
  function keep() { const p = first(); if (p) mark(p); }
  function mark(p) { prefs().scene = p.dataset.id; prefs().n = [...flow.querySelectorAll(`[data-id="${p.dataset.id}"]`)].indexOf(p); api.save(); }
  function foot() { const l = chaps(), f = el.querySelector('footer'); f.textContent = scroll() ? `${Math.round(100 * Math.min(1, (leaf.scrollTop + leaf.clientHeight) / leaf.scrollHeight))}% of this chapter` : `Page ${at + 1} of ${pages()} in ${chap().name}`; }
  function chapter(d, end) { const l = chaps(), c = l[l.indexOf(chap()) + d]; if (!c) return false; prefs().chap = c.id; const ids = c.scenes.filter(id => api.S().scenes[id].text.length); prefs().scene = end ? ids[ids.length - 1] : ids[0]; prefs().n = end ? 1e6 : 0; api.save(); draw(); if (end && !scroll()) turn(1e6, true, false); return true; }
  function move(d) { if (api.reader().open) api.reader().stop(); if (scroll()) { const b = leaf.scrollTop; leaf.scrollBy({ top: d * leaf.clientHeight * .88, behavior: 'smooth' }); if ((d > 0 && b + leaf.clientHeight >= leaf.scrollHeight - 2) || (d < 0 && b <= 0)) chapter(d, d < 0); return; }
    if (at + d < 0 || at + d >= pages()) return chapter(d, d < 0); turn(at + d); }
  function ui(on, ms) { clearTimeout(uiT); el.classList.toggle('ui', on); if (on && ms) uiT = setTimeout(() => el.classList.remove('ui'), ms); }
  el.addEventListener('click', e => { const k = e.target.closest('[data-read]')?.dataset.read; if (k) { if (k === 'close') close(); else if (k === 'aloud') api.reader().open ? api.reader().stop() : api.reader().start(); else if (k === 'way') { prefs().way = scroll() ? 'pages' : 'scroll'; api.save(); draw(); ui(true, 3000); } else if (k === 'edit') { const { scene, n } = prefs(); close(); api.edit(scene, n); } else if (k === 'next') { if (api.reader().open) api.reader().stop(); chapter(1); } return; }
    if (!e.target.closest('.leaf') || !getSelection().isCollapsed || swiped) return; const x = e.clientX / innerWidth; if (scroll() || (x > .3 && x < .7)) ui(!el.classList.contains('ui')); else move(x < .5 ? -1 : 1); });
  let sx = null, sy, swiped = false; el.addEventListener('pointerdown', e => { swiped = false; if (e.pointerType !== 'mouse' && e.target.closest('.leaf')) { sx = e.clientX; sy = e.clientY; } });
  el.addEventListener('pointerup', e => { if (sx === null) return; const dx = e.clientX - sx, dy = e.clientY - sy; sx = null; if (!scroll() && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) { swiped = true; move(dx < 0 ? 1 : -1); } });
  el.addEventListener('pointercancel', () => sx = null);
  el.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && (e.clientY < 80 || e.clientY > innerHeight - 50)) ui(true, 2500); });
  el.addEventListener('focusin', e => { if (e.target.closest('header')) ui(true); });
  el.addEventListener('change', e => { if (e.target.id !== 'rchap') return; api.reader().stop(); prefs().chap = e.target.value; prefs().scene = chap().scenes.find(id => api.S().scenes[id].text.length); prefs().n = 0; api.save(); draw(); leaf.focus({ preventScroll: true }); ui(true, 2500); });
  el.addEventListener('wheel', e => { if (scroll() || el.dataset.w) return; el.dataset.w = 1; setTimeout(() => delete el.dataset.w, 350); move(e.deltaY > 0 ? 1 : -1); }, { passive: true });
  function key(e) { if (el.hidden || /SELECT|INPUT/.test(e.target.tagName)) return false; const d = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key] || (e.key === ' ' && e.target.tagName !== 'BUTTON' ? (e.shiftKey ? -1 : 1) : 0); if (d) { e.preventDefault(); move(d); return true; } return false; }
  // while being read to: bring the sentence onto the page
  function follow(r) { if (scroll()) { const b = r.getBoundingClientRect(), v = leaf.getBoundingClientRect(); if (b.top < v.top + 30 || b.bottom > v.bottom - 40) leaf.scrollBy({ top: b.top - v.top - v.height * .3, behavior: 'smooth' }); } else { const n = pageOf(r.getClientRects()[0]); if (n !== at) turn(n, false); } const p = r.startContainer.parentElement.closest('[data-id]'); if (p) mark(p); }
  return { open, close, key, follow, chapter, first: target, get on() { return !el.hidden; }, get flow() { return flow; } };
}
