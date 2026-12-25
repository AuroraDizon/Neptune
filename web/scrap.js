// Scrap paper: loose sheets to type on and draw on. A sheet is 1000 units wide and 1400 high whatever its size on screen.
// A stroke is {c: color, w: width, p: [x, y, pressure, x, y, pressure, ...]}.
const INKS = [['#2b2f3a', 'Pencil'], ['#1d4f9e', 'Blue ink'], ['#a5402d', 'Red ink']];
function Scrap(api) { // api: {S(), save, change, toast}
  let mode = 'type', ink = 0, box = null, ro;
  const sheets = () => api.S().scrap, cur = () => sheets()[Math.min(api.S().scrapAt || 0, sheets().length - 1)];
  const fresh = () => ({ id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text: '', strokes: [] });
  function html(big, side) { const n = sheets().length, i = sheets().indexOf(cur());
    return `<div class="sbar"><div class="pick three">${[['type', 'Type'], ['draw', 'Draw'], ['rub', 'Rub out']].map(([k, t]) => `<button data-scrap="${k}" aria-pressed="${mode === k}">${t}</button>`).join('')}</div>` +
      `<div class="inks">${INKS.map(([c, t], k) => `<button data-ink="${k}" aria-pressed="${ink === k && mode === 'draw'}" aria-label="${t}" title="${t}"><i style="background:${c}"></i></button>`).join('')}<button class="quiet" data-scrap="undo">Undo stroke</button></div></div>` +
      `<div class="paper ${mode}"><textarea id="scraptext" aria-label="Scrap paper" placeholder="Scribble anything" spellcheck="false"></textarea><canvas aria-label="Drawing on the scrap paper"></canvas></div>` +
      `<div class="sbar"><div class="flip"><button data-scrap="prev" ${i ? '' : 'disabled'} aria-label="Sheet before">‹</button><span>Sheet ${i + 1} of ${n}</span><button data-scrap="next" ${i < n - 1 ? '' : 'disabled'} aria-label="Next sheet">›</button></div><div class="row"><button class="edge" data-scrap="new">New sheet</button>${big || side ? '' : '<button class="edge" data-do="sidescrap">Put it beside the page</button>'}<button class="edge" data-scrap="big">${big ? 'Back to the page' : 'Make it big'}</button><button class="quiet" data-scrap="bin">Throw away</button></div></div>`; }
  function mount(where, big, side) { box = where; box.dataset.big = big ? 1 : ''; box.dataset.side = side ? 1 : ''; box.innerHTML = html(big, side); const t = box.querySelector('textarea'), c = box.querySelector('canvas'); t.value = cur().text; t.readOnly = mode !== 'type';
    t.oninput = () => { cur().text = t.value; api.save(); }; ro?.disconnect(); ro = new ResizeObserver(paint); ro.observe(c); bind(c); paint(); }
  const again = () => box?.isConnected && mount(box, !!box.dataset.big, !!box.dataset.side);
  function line(x, s, k) { const p = s.p; x.strokeStyle = x.fillStyle = s.c; x.lineCap = x.lineJoin = 'round';
    if (p.length < 6) { x.beginPath(); x.arc(p[0] * k, p[1] * k, s.w * k * .6, 0, 7); x.fill(); return; }
    let ax = p[0], ay = p[1]; // curve through the midpoints, so a quick hand still draws a smooth line
    for (let i = 3; i < p.length; i += 3) { const mx = (p[i - 3] + p[i]) / 2, my = (p[i - 2] + p[i + 1]) / 2, last = i + 3 >= p.length; x.lineWidth = Math.max(.6, s.w * k * (.35 + .13 * (p[i - 1] + p[i + 2]) / 2)); x.beginPath(); x.moveTo(ax * k, ay * k); x.quadraticCurveTo(p[i - 3] * k, p[i - 2] * k, mx * k, my * k); if (last) x.lineTo(p[i] * k, p[i + 1] * k); x.stroke(); ax = mx; ay = my; } }
  function paint() { const c = box?.querySelector('canvas'); if (!c?.clientWidth) return; const d = devicePixelRatio || 1; c.width = c.clientWidth * d; c.height = c.clientHeight * d; const x = c.getContext('2d'); for (const s of cur().strokes) line(x, s, c.width / 1000); }
  function bind(c) { let s = null, id = null;
    const pt = e => { const r = c.getBoundingClientRect(), k = 1000 / r.width; return [Math.round((e.clientX - r.left) * k), Math.round((e.clientY - r.top) * k), e.pointerType === 'pen' ? Math.round(e.pressure * 10) : 5]; };
    const rub = e => { const [x, y] = pt(e), l = cur().strokes, n = l.filter(s => { for (let i = 0; i < s.p.length; i += 3) if (Math.hypot(s.p[i] - x, s.p[i + 1] - y) < 26) return false; return true; }); if (n.length !== l.length) { cur().strokes = n; api.save(); paint(); } };
    c.onpointerdown = e => { if (mode === 'type' || id !== null || e.button) return; e.preventDefault(); id = e.pointerId; c.setPointerCapture(id); if (mode === 'rub') return rub(e); s = { c: INKS[ink][0], w: ink ? 7 : 6, p: pt(e) }; cur().strokes.push(s); paint(); };
    c.onpointermove = e => { if (e.pointerId !== id) return; if (mode === 'rub') return rub(e); if (!s) return; for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const p = pt(q), n = s.p.length; if (Math.hypot(p[0] - s.p[n - 3], p[1] - s.p[n - 2]) >= 5) s.p.push(...p); } paint(); };
    c.onpointerup = c.onpointercancel = e => { if (e.pointerId !== id) return; id = null; if (s) api.save(); s = null; }; }
  document.addEventListener('click', e => { const b = e.target.closest('[data-scrap],[data-ink]'); if (!b) return; const k = b.dataset.scrap, S = api.S(), i = sheets().indexOf(cur());
    if (b.dataset.ink) { ink = +b.dataset.ink; mode = 'draw'; again(); }
    else if (k === 'undo') { if (cur().strokes.pop()) { api.save(); paint(); } }
    else if (k === 'prev' || k === 'next') { S.scrapAt = i + (k === 'next' ? 1 : -1); api.save(); again(); }
    else if (k === 'new') { sheets().splice(i + 1, 0, fresh()); S.scrapAt = i + 1; api.save(); again(); }
    else if (k === 'bin') api.change('Sheet thrown away', () => { sheets().splice(i, 1); if (!sheets().length) sheets().push(fresh()); S.scrapAt = Math.max(0, Math.min(i, sheets().length - 1)); });
    else if (k === 'big') api.big(!box.dataset.big);
    else { mode = k; again(); if (k === 'type') box.querySelector('textarea').focus(); } });
  return { mount, fresh, again };
}
