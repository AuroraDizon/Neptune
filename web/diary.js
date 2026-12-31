// Words by day: how many were written in each scene, on each day, by whom. A device counts what is typed on it
// and keeps that in its own days/<device>.json, as `by`: {day: {scene: words}}. One's other devices send theirs by
// syncing, and somebody one writes together with sends theirs through the shared space (together.js); those are
// kept as days/w-<person>-<device>.json. Words are net: the ones written, less the ones deleted.
const Tally = (() => {
  const DAY = /^\d{4}-\d{1,2}-\d{1,2}$/, ID = /^[A-Za-z0-9-]{1,40}$/;
  // what comes from elsewhere may only hold days, scenes and whole numbers
  const clean = by => { const out = {}; let n = 0; if (by && typeof by === 'object') for (const [d, l] of Object.entries(by)) { if (!DAY.test(d) || !l || typeof l !== 'object') continue; const r = {}; for (const [k, v] of Object.entries(l)) if (ID.test(k) && Number.isFinite(+v) && n++ < 60000) r[k] = Math.max(-999999, Math.min(999999, Math.round(+v))); out[d] = r; } return out; };
  const add = (to, by) => { for (const [d, l] of Object.entries(by)) { const t = to[d] ||= {}; for (const [k, v] of Object.entries(l)) t[k] = (t[k] || 0) + v; } return to; };
  // days: {file name: what's in it}, as Keep.folder gives them -> the totals of one's other devices, their scenes, and other people's
  function gather(days, own) { const others = {}, mine = {}, people = {};
    for (const [k, v] of Object.entries(days)) { if (k === own || !v) continue; if (k.startsWith('w-')) { if (!v.p) continue; const p = people[v.p] ||= { name: '', by: {} }; p.name = String(v.name || p.name || 'Someone').slice(0, 40); add(p.by, clean(v.by)); } else { for (const [d, w] of Object.entries(v.days || {})) others[d] = (others[d] || 0) + w; add(mine, clean(v.by)); } }
    return { others, mine, people }; }
  return { clean, add, gather };
})();

function Diary(api) { // api: {S(), esc, num, count, me(), open(id), shown(on), key(ago)}
  const el = document.getElementById('diary'), five = document.getElementById('five'), esc = api.esc, num = api.num; let span = 7;
  const date = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }, ago = k => Math.round((new Date().setHours(0, 0, 0, 0) - date(k)) / 864e5);
  const name = k => { const a = ago(k); return a === 0 ? 'Today' : a === 1 ? 'Yesterday' : date(k).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', ...(date(k).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }); };
  // everybody who wrote in it: oneself first, and the others always in the same order, so that a color stays somebody's
  const writers = () => { const S = api.S(), mine = Tally.add(Tally.add({}, S.by || {}), S.byMine || {}); return [{ me: true, name: api.me() || 'you', by: mine }, ...Object.entries(S.byThem || {}).sort((a, b) => a[0] < b[0] ? -1 : 1).map(([, p]) => ({ name: p.name, by: p.by }))]; };
  const sum = o => Object.values(o || {}).reduce((a, n) => a + n, 0);
  // a day of one writer; from before scenes were counted there is only one's own total
  const total = (w, k) => { const S = api.S(); return Math.max(0, w.by[k] ? sum(w.by[k]) : w.me ? (S.days[k] || 0) + (S.others[k] || 0) : 0); };
  const act = n => /^(act|part|book)\b/i.test(n);
  // "Act 1 - Chapter 5 - Scene name". An act is a chapter without scenes called Act, Part or Book, or the start of a chapter's name ("Act 1, Chapter 5")
  function places() { const m = new Map(); let above = ''; for (const c of api.S().chapters) { if (!c.scenes.length) { if (act(c.name)) above = c.name; continue; } const own = act(c.name) ? c.name.replace(/^([^,:–—-]+?)\s*[,:–—-]\s*/, '$1 - ') : [above, c.name].filter(Boolean).join(' - '); for (const id of c.scenes) m.set(id, own); } return m; }
  const said = (ws, at) => ws.map((w, i) => [w, i, at(w)]).filter(x => x[2]).map(([w, i, n]) => `<span class="by">${ws.length > 1 ? `<i class="who w${Math.min(i, 3)}"></i>` : ''}<b>${num(Math.abs(n))}</b> ${Math.abs(n) === 1 ? 'word' : 'words'}${n < 0 ? ' fewer' : ''} by ${esc(w.name)}</span>`).join('');
  const plain = (ws, at) => ws.map(w => [w, at(w)]).filter(x => x[1]).map(([w, n]) => `${num(n)} by ${w.name}`).join(', ') || 'nothing written';
  const bars = (keys, ws, at, label) => { const top = Math.max(1, ...keys.map(k => ws.reduce((a, w) => a + Math.max(0, at(w, k)), 0)));
    return keys.map(k => { const t = ws.reduce((a, w) => a + Math.max(0, at(w, k)), 0), tip = `${name(k)}: ${plain(ws, w => Math.max(0, at(w, k)))}`; return `<button data-diary="day" data-k="${k}" data-tip="${esc(tip)}" title="${esc(tip)}" aria-label="${esc(tip)}">${label ? `<small>${t ? num(t) : ''}</small>` : ''}<span class="col">${ws.map((w, i) => [i, Math.max(0, at(w, k))]).filter(x => x[1]).reverse().map(([i, n]) => `<i class="${ws.length > 1 ? 'w' + Math.min(i, 3) : ''}" style="height:${Math.max(3, n / top * 100)}%"></i>`).join('')}</span>${label ? `<small class="soft">${ago(k) === 0 ? 'Today' : date(k).toLocaleDateString('en-US', { weekday: 'short' })}</small>` : ''}</button>`; }).join(''); };
  const legend = ws => ws.length > 1 ? `<p class="legend">${ws.map((w, i) => `<span><i class="who w${Math.min(i, 3)}"></i>${esc(w.name)}</span>`).join('')}</p>` : '';
  const last = n => [...Array(n)].map((_, i) => api.key(n - 1 - i));

  // the last five days of the scene that's open
  function small() { const S = api.S(), id = S.cur, ws = writers(), keys = last(5), at = (w, k) => w.by[k]?.[id] || 0, seen = ws.filter((w, i) => !i || keys.some(k => at(w, k) > 0));
    return `<div class="fivehead"><span>This scene, last 5 days</span><button class="quiet" data-diary="open">More</button></div><div class="fivebars">${bars(keys, seen.length > 1 ? ws : ws.slice(0, 1), at, true)}</div>${seen.length > 1 ? legend(ws) : ''}`; }
  let was = ''; function side() { const h = api.S() ? small() : ''; if (h !== was) five.innerHTML = was = h; }

  function draw() { const S = api.S(), y = el.scrollTop, ws = writers(), where = places(), all = [...new Set([...ws.flatMap(w => Object.keys(w.by)), ...Object.keys(S.days || {}), ...Object.keys(S.others || {})])].filter(k => !isNaN(date(k)) && ago(k) >= 0 && ws.some(w => total(w, k) || w.by[k] && Object.values(w.by[k]).some(Boolean))).sort((a, b) => date(b) - date(a));
    const days = all.filter(k => !span || ago(k) < span), of = k => ws.reduce((a, w) => a + total(w, k), 0), wrote = days.filter(of), words = days.reduce((a, k) => a + of(k), 0), best = wrote.slice().sort((a, b) => of(b) - of(a))[0];
    let run = 0; for (let a = of(api.key(0)) ? 0 : 1; of(api.key(a)); a++) run++;
    const scenes = {}; for (const w of ws) for (const k of days) for (const [id, n] of Object.entries(w.by[k] || {})) scenes[id] = (scenes[id] || 0) + n;
    const most = Object.entries(scenes).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 5), label = id => S.scenes[id] ? [where.get(id), S.scenes[id].name].filter(Boolean).join(' - ') : 'A scene that was taken out', tile = (v, t) => `<div><b>${v}</b><span>${t}</span></div>`, shown = last(span ? Math.max(7, span) : Math.min(90, Math.max(14, all.length ? ago(all[all.length - 1]) + 1 : 14)));
    el.innerHTML = `<header><div><h1>Words by day</h1><p class="soft">${esc(S.title)}</p></div><div class="ohead"><div class="pick">${[[7, '7 days'], [30, '30 days'], [0, 'All']].map(([n, t]) => `<button aria-pressed="${span === n}" data-diary="span" data-n="${n}">${t}</button>`).join('')}</div><button class="fill" data-diary="shut">Back to the page</button></div></header>
      <div class="nums dnums">${tile(num(words), 'words')}${tile(num(wrote.length), wrote.length === 1 ? 'day with writing' : 'days with writing')}${tile(num(wrote.length ? Math.round(words / wrote.length) : 0), 'words on a writing day')}${tile(best ? num(of(best)) : '0', best ? 'on the best day, ' + (ago(best) < 2 ? name(best).toLowerCase() : date(best).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })) : 'on the best day')}${tile(num(run), run === 1 ? 'day in a row' : 'days in a row')}${ws.length > 1 ? ws.map(w => tile(num(days.reduce((a, k) => a + total(w, k), 0)), 'words by ' + esc(w.name))).join('') : ''}</div>
      <div class="days dchart">${bars(shown, ws, total)}</div><div class="axis"><span>${name(shown[0])}</span><span>Today</span></div>${legend(ws)}<p id="diaryline" role="status">${wrote.length ? '' : 'Nothing written in these days yet.'}</p>
      ${days.map(k => { const ids = [...new Set(ws.flatMap(w => Object.keys(w.by[k] || {}).filter(id => w.by[k][id])))], pos = id => { const i = [...where.keys()].indexOf(id); return i < 0 ? 1e6 : i; }, known = ids.length; return `<section class="dday" data-dday="${k}"><h2>${name(k)}<span>${api.count(of(k))}</span></h2>${ids.sort((a, b) => pos(a) - pos(b)).map(id => `<div class="drow">${S.scenes[id] && where.has(id) ? `<button data-diary="scene" data-id="${id}">${esc(label(id))}</button>` : `<span>${esc(label(id))}</span>`}<span class="bys">${said(ws, w => w.by[k]?.[id] || 0)}</span></div>`).join('')}${known ? '' : '<p class="soft">From before words were counted for each scene.</p>'}</section>`; }).join('')}
      ${most.length ? `<h2 class="dmost">Where most of it went</h2><div class="bars">${most.map(([id, n]) => `<div><span>${esc(label(id))}</span><span>${num(n)}</span><i style="width:${n / most[0][1] * 100}%"></i></div>`).join('')}</div>` : ''}<p class="soft dnote">Words are counted while they're typed, less the ones that are deleted.${ws.length > 1 ? ' Everyone counts their own.' : ''}</p>`; el.scrollTop = y; }
  document.addEventListener('click', e => { const b = e.target.closest('[data-diary]'); if (!b) return; const k = b.dataset.diary;
    if (k === 'open') show(true); else if (k === 'shut') show(false); else if (k === 'span') { span = +b.dataset.n; draw(); el.querySelector(`[data-diary="span"][data-n="${span}"]`).focus(); } else if (k === 'scene') { show(false); api.open(b.dataset.id); }
    else if (k === 'day') { if (el.hidden) { span = 7; show(true); } el.querySelector(`[data-dday="${b.dataset.k}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } });
  for (const t of ['pointerover', 'focusin']) el.addEventListener(t, e => { const b = e.target.closest?.('[data-tip]'), l = document.getElementById('diaryline'); if (b && l) l.textContent = b.dataset.tip; });
  function show(on) { el.hidden = !on; api.shown(on); if (on) { draw(); el.scrollTop = 0; el.querySelector('[data-diary="shut"]').focus({ preventScroll: true }); } }
  return { side, small, draw, show, get open() { return !el.hidden; } };
}
