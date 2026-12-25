// Currents: each storyline or person's path is a stream that runs through the scenes in order. Where a scene carries it, it surfaces.
const WATER = ['#7cc4f4', '#f0a79a', '#8fd9c4', '#c3aaf2', '#e6d3a1', '#9fb4d0'];
function Currents(api) { // api: {S(), order, save, change, esc, open, close}
  const W = 156, H = 78, el = document.getElementById('flow'), esc = api.esc; let sel = null;
  const find = id => api.S().currents.find(c => c.id === id);
  // A ribbon from the first scene that carries the current to the last; it sinks and thins where it runs unseen.
  function ribbon(c, ids) { const on = ids.map(id => id in c.at), a = on.indexOf(true), b = on.lastIndexOf(true); if (a < 0) return '';
    const p = ids.map((_, i) => ({ x: i * W + W / 2, y: on[i] ? 28 : 56, h: on[i] ? 5.5 : 1.3, o: on[i] ? 1 : .38 })).slice(a, b + 1), g = 'g' + c.id;
    p.unshift({ ...p[0], x: p[0].x - 46, y: 40, h: .3, o: 0 }); p.push({ ...p[p.length - 1], x: p[p.length - 1].x + 46, y: 40, h: .3, o: 0 });
    const side = (l, s) => l.map((q, i) => { const y = q.y + s * q.h; if (!i) return `${q.x},${y}`; const r = l[i - 1], m = (r.x + q.x) / 2; return `C${m},${r.y + s * r.h} ${m},${y} ${q.x},${y}`; }).join(' ');
    const x0 = p[0].x, w = p[p.length - 1].x - x0;
    return `<defs><linearGradient id="${g}" gradientUnits="userSpaceOnUse" x1="${x0}" x2="${x0 + w}">${p.map(q => `<stop offset="${(q.x - x0) / w}" stop-color="${c.color}" stop-opacity="${q.o}"/>`).join('')}</linearGradient></defs><path fill="url(#${g})" d="M${side(p, -1)} L${side([...p].reverse(), 1)}Z"/>`; }
  function draw() { const S = api.S(), ids = api.order(), x = el.querySelector('.flowbox')?.scrollLeft || 0, y = el.scrollTop; let col = 2;
    el.innerHTML = `<header><h1>Currents</h1><button class="fill" data-flow="close">Back to the page</button></header><p class="lead">Each current is a storyline or a person's path. It surfaces in the scenes that carry it and runs unseen through the rest. Press a scene on a current to say what happens to it there.</p>` +
      `<div class="flowbox"><div class="flow" style="grid-template-columns:var(--name) repeat(${ids.length},${W}px)"><div class="name"></div>${S.chapters.filter(c => c.scenes.length).map(c => { const h = `<div class="fchap" style="grid-column:${col}/span ${c.scenes.length}">${esc(c.name)}</div>`; col += c.scenes.length; return h; }).join('')}<div class="name"></div>${ids.map(id => `<button class="fscene" data-open="${id}">${esc(S.scenes[id].name)}</button>`).join('')}` +
      S.currents.map(c => `<div class="name"><i style="background:${c.color}"></i><textarea rows="1" id="n${c.id}" data-current="${c.id}" aria-label="Name of this current">${esc(c.name)}</textarea><button class="x" data-flow="drop" data-c="${c.id}" aria-label="Remove ${esc(c.name)}">×</button></div><div class="stream" style="grid-column:2/span ${ids.length}"><svg width="${ids.length * W}" height="${H}" aria-hidden="true">${ribbon(c, ids)}</svg>${ids.map(id => `<button data-flow="cell" data-c="${c.id}" data-id="${id}" class="${id in c.at ? 'up' : ''}${sel && sel.c === c.id && sel.id === id ? ' sel' : ''}" style="width:${W}px" aria-label="${esc(c.name)} in ${esc(S.scenes[id].name)}${id in c.at ? '' : ', not there yet'}"><span>${id in c.at ? esc(c.at[id]) || 'Here' : ''}</span></button>`).join('')}</div>`).join('') +
      `</div></div><div class="row"><button class="edge" data-flow="add">Add a current</button></div><div id="edit"></div>`;
    el.querySelector('.flowbox').scrollLeft = x; el.scrollTop = y; edit(); }
  function edit() { const box = el.querySelector('#edit'), c = sel && find(sel.c), s = sel && api.S().scenes[sel.id]; if (!c || !s || !(sel.id in c.at)) { box.innerHTML = ''; return; }
    box.innerHTML = `<div class="editing"><p><b>${esc(c.name)}</b> in ${esc(s.name)}</p><textarea id="flownote" aria-label="What happens to it here" placeholder="What happens to it here">${esc(c.at[sel.id])}</textarea><div class="row"><button class="fill" data-flow="done">Done</button><button class="edge" data-open="${sel.id}">Open the scene</button><button class="quiet" data-flow="off">Not in this scene</button></div></div>`; }
  document.addEventListener('click', e => { const b = e.target.closest('[data-flow]'); if (!b) return; const k = b.dataset.flow, S = api.S();
    if (k === 'open') { sel = null; el.hidden = false; draw(); el.scrollTop = 0; }
    else if (k === 'close') close();
    else if (k === 'done') { sel = null; draw(); }
    else if (k === 'cell') { sel = { c: b.dataset.c, id: b.dataset.id }; const c = find(sel.c); if (!(sel.id in c.at)) { c.at[sel.id] = ''; api.save(); } draw(); el.querySelector('#flownote').focus({ preventScroll: true }); }
    else if (k === 'off') { delete find(sel.c).at[sel.id]; sel = null; api.save(); draw(); }
    else if (k === 'drop') { const c = find(b.dataset.c); api.change(`“${c.name}” removed`, () => S.currents = S.currents.filter(x => x !== c)); }
    else if (k === 'add') { const c = { id: 'c' + Date.now().toString(36), name: 'New current', color: WATER.find(w => !S.currents.some(c => c.color === w)) || WATER[S.currents.length % WATER.length], at: {} }; api.change('Current added', () => S.currents.push(c)); const t = document.getElementById((el.hidden ? 'm' : 'n') + c.id); t?.focus(); t?.select(); }
    else if (k === 'here') { const c = find(b.dataset.c), id = S.cur; if (id in c.at) delete c.at[id]; else c.at[id] = ''; api.save(); api.pane(); } });
  document.addEventListener('input', e => { const t = e.target; if (t.dataset.current) { find(t.dataset.current).name = t.value.replace(/\n/g, ' ') || 'Unnamed current'; api.save(); } else if (t.dataset.here) { find(t.dataset.here).at[api.S().cur] = t.value; api.save(); }
    else if (t.id === 'flownote' && sel) { find(sel.c).at[sel.id] = t.value; api.save(); const s = el.querySelector('.stream .sel span'); if (s) s.textContent = t.value || 'Here'; } });
  function close() { el.hidden = true; sel = null; api.pane(); }
  function pane() { const S = api.S(), ids = api.order(), now = ids.indexOf(S.cur);
    return `<p class="soft">Storylines and people's paths, and where they are in this scene.</p><button class="fill" data-flow="open">See them flow</button>` + S.currents.map(c => { const on = S.cur in c.at, last = ids.slice(0, now).reverse().find(id => id in c.at);
      return `<div class="cur"><button class="sw" role="switch" aria-checked="${on}" data-flow="here" data-c="${c.id}"><span><b style="background:${c.color}"></b>${esc(c.name)}</span><i></i></button>${on ? `<textarea id="h${c.id}" data-here="${c.id}" aria-label="What happens to ${esc(c.name)} here" placeholder="What happens to it here">${esc(c.at[S.cur])}</textarea>` : `<p class="soft">${last ? 'Last seen in ' + esc(S.scenes[last].name) : 'Not seen before this scene'}</p>`}</div>`; }).join('') + `<div class="row"><button class="edge" data-flow="add">Add a current</button></div>`; }
  return { draw, pane, close, get open() { return !el.hidden; } };
}
