// Read to me: splits a page into sentences, speaks them, and marks the one being read.
// On Windows the natural voices are made on this computer (voices.go); elsewhere the device's own voices read.
const sentences = t => (t.match(/[^.!?…]+[.!?…]+[”"’)]*\s*|[^.!?…]+$/g) || []).filter(s => /[\p{L}\p{N}]/u.test(s));
if (typeof module !== 'undefined') module.exports = { sentences };

function Reader(api) { // api: {pages() -> {el, id}, next() -> bool, prefs, save, toast, esc}
  const bar = document.getElementById('reader'), audio = new Audio(), synth = window.speechSynthesis;
  audio.preservesPitch = true;
  let list = [], at = -1, on = false, el = null, run = 0;
  // voices that send the text to a company's computers to be read are left out
  const mine = v => v.lang.slice(0, 2).toLowerCase() === (navigator.language || 'en').slice(0, 2).toLowerCase();
  const device = () => (Droid ? droid : (synth?.getVoices() || []).filter(v => v.localService).map(v => ({ id: 'own:' + v.name, name: v.name, lang: v.lang }))).sort((a, b) => mine(b) - mine(a));
  let droid = [], own = [], all = [], busy = '', error = '', url = {};
  const natural = () => own.find(v => v.id === api.prefs().voice) || (api.prefs().voice.startsWith('own:') ? null : own[0]);
  const chosen = () => natural()?.id || device().find(v => v.id === api.prefs().voice)?.id || device()[0]?.id || '';
  async function known() { try { const r = await (await fetch('/_voices')).json(); own = r.voices; all = r.catalog; busy = r.busy; error = r.error; } catch {} }
  window.neptuneVoices = () => ready(); // Android's voices can take a moment to wake up
  async function ready() { if (Droid) { try { droid = JSON.parse(Droid.voices()).map(v => ({ ...v, id: 'own:' + v.id })); } catch {} } else await known(); }
  // a sentence is made while the one before it is read, so there's no pause between them
  function sound(v, t) { const k = v.id + '|' + t; return url[k] ||= fetch('/_say?' + new URLSearchParams({ voice: v.id, text: t })).then(async r => { if (!r.ok) throw Error('voice'); return URL.createObjectURL(await r.blob()); }).catch(e => { delete url[k]; throw e; }); }
  function tidy() { const near = new Set(list.slice(Math.max(0, at - 2), at + 4).map(s => s.t)); for (const k of Object.keys(url)) if (!near.has(k.slice(k.indexOf('|') + 1))) { url[k].then(URL.revokeObjectURL, () => {}); delete url[k]; } }
  function split(page) { const out = []; for (const p of page.children) { if (p.tagName !== 'P' || p.classList.contains('brk') || p.textContent === '* * *') continue; let i = 0; const t = p.textContent; for (const s of sentences(t)) { const a = t.indexOf(s, i); i = a + s.length; out.push({ p, a, b: a + s.trimEnd().length, t: s.trim() }); } } return out; }
  function range(s) { const r = new Range(), w = document.createTreeWalker(s.p, 4); let n, k = 0, got = false; while ((n = w.nextNode())) { const e = k + n.length; if (!got && s.a < e) { r.setStart(n, s.a - k); got = true; } if (got && s.b <= e) { r.setEnd(n, s.b - k); return r; } k = e; } return null; }
  function mark() { const s = list[at], r = s && range(s); if (window.CSS?.highlights) r ? CSS.highlights.set('reading', new Highlight(r)) : CSS.highlights.delete('reading');
    if (r && api.follow(r)) return; if (r) { const b = r.getBoundingClientRect(), d = el.closest('.desk'), v = d.getBoundingClientRect(); if (b.top < v.top + 70 || b.bottom > v.bottom - 130) d.scrollBy({ top: b.top - v.top - v.height * .35, behavior: 'smooth' }); } }
  function quiet() { run++; audio.pause(); audio.onended = null; synth?.cancel(); if (Droid) Droid.hush(); }
  const said = new Map(); let sayN = 0; window.neptuneSaid = (id, good) => { const f = said.get(id); said.delete(id); f?.(good); };
  async function play() {
    if (at >= list.length) { if (api.next()) { load(0); return play(); } return stop(); }
    quiet(); const s = list[at], v = natural(), me = run; mark(); on = true; draw();
    const next = () => { if (me !== run) return; at++; play(); }, fail = t => { if (me === run) { pause(); api.toast(t); } };
    if (v) { try { const u = await sound(v, s.t); if (me !== run) return; audio.src = u; audio.playbackRate = api.prefs().rate; audio.onended = next; await audio.play(); if (me === run && list[at + 1]) sound(v, list[at + 1].t).catch(() => {}); tidy(); } catch (e) { if (e.name !== 'AbortError') fail('The voice could not read that. Press play to try again.'); } return; }
    const d = chosen(); if (!d) return fail('This device has no voice yet. Add one in Settings.');
    if (Droid) { const id = 'v' + sayN++; said.set(id, good => good ? next() : fail('This device could not read that sentence.')); Droid.say(id, s.t, d.slice(4), api.prefs().rate); return; }
    const u = new SpeechSynthesisUtterance(s.t); u.voice = synth.getVoices().find(x => 'own:' + x.name === d) || null; u.rate = api.prefs().rate; u.onend = next; u.onerror = e => { if (!/cancel|interrupt/.test(e.error)) fail('This device could not read that sentence.'); }; synth.speak(u);
  }
  function load(i) { const p = api.pages(); el = p.el; list = split(el); at = i; }
  function start() { const p = api.pages(); load(0); const sel = getSelection(), top = api.from(); if (top) at = Math.max(0, list.findIndex(s => s.p === top)); else if (sel.anchorNode && p.el.contains(sel.anchorNode)) { let q = sel.anchorNode, off = 0; const top = [...p.el.children].find(c => c.contains(q)); if (top) { const r = new Range(); r.setStart(top, 0); r.setEnd(sel.getRangeAt(0).startContainer, sel.getRangeAt(0).startOffset); off = r.toString().length; const end = top === p.el.lastElementChild && off >= top.textContent.length; const i = list.findIndex(s => s.p === top && s.b > off); at = end ? 0 : i >= 0 ? i : Math.max(0, list.findIndex(s => top.compareDocumentPosition(s.p) & 4)); } }
    if (!list.length) return api.toast('There is nothing written here to read yet.'); bar.hidden = false; play(); }
  function pause() { quiet(); on = false; draw(); }
  function stop() { quiet(); on = false; list = []; at = -1; window.CSS?.highlights?.delete('reading'); bar.hidden = true; }
  function step(d) { at = Math.max(0, Math.min(list.length - 1, at + d)); if (on) play(); else mark(); }
  function draw() { const p = api.prefs(), I = d => `<svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor"><path d="${d}"/></svg>`;
    if (bar.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') { bar.querySelector('[data-r=play]').outerHTML = btn(I); return; }
    const f = document.activeElement?.dataset?.r;
    bar.innerHTML = `<button data-r="back" aria-label="Back one sentence">${I('M4 4h2v12H4zM16 4v12L7 10z')}</button>${btn(I)}<button data-r="on" aria-label="Forward one sentence">${I('M14 4h2v12h-2zM4 4l9 6-9 6z')}</button><select id="rvoice" aria-label="Voice">${own.length ? `<optgroup label="Natural voices">${own.map(v => `<option value="${v.id}">${v.name}, ${v.accent} ${v.voice}</option>`).join('')}</optgroup>` : ''}${device().length ? `<optgroup label="This device">${device().map(v => `<option value="${api.esc(v.id)}">${api.esc(v.name)}</option>`).join('')}</optgroup>` : ''}${Droid ? '' : '<option value="+">Add a natural voice</option>'}</select><select id="rrate" aria-label="Speed"><option value="0.8">Slower</option><option value="1">Normal</option><option value="1.2">Faster</option><option value="1.5">Fastest</option></select><button data-r="stop">Stop</button>`;
    bar.querySelector('#rvoice').value = chosen(); bar.querySelector('#rrate').value = p.rate; if (f) bar.querySelector(`[data-r=${f}]`)?.focus(); }
  const btn = I => `<button data-r="play" class="fill" aria-label="${on ? 'Pause' : 'Play'}">${on ? I('M4 3h4v14H4zM12 3h4v14h-4z') : I('M5 3l12 7-12 7z')}</button>`;
  bar.addEventListener('click', e => { const r = e.target.closest('[data-r]')?.dataset.r; if (r === 'play') on ? pause() : play(); if (r === 'back') step(-1); if (r === 'on') step(1); if (r === 'stop') stop(); });
  bar.addEventListener('change', e => { const p = api.prefs(); if (e.target.value === '+') { stop(); return api.more(); } if (e.target.id === 'rvoice') p.voice = e.target.value; else p.rate = +e.target.value; api.save(); e.target.blur(); if (on) play(); });
  function voices() { if (Droid) return '<p class="soft">This device reads with its own voices. Add more in Android\'s settings, under text-to-speech.</p>'; if (!all.length) return '<p class="soft">The list could not be loaded.</p>';
    const row = v => { const have = own.some(o => o.id === v.id); return `<div class="nov"><span>${v.name}<br><span class="soft">${v.accent} ${v.voice}${v.where ? ', ' + v.where : ''}</span></span>${busy === v.id ? '<span class="soft">Downloading</span>' : `<button class="${have ? 'quiet' : 'edge'}" data-voice="${v.id}"${busy ? ' disabled' : ''}>${have ? 'Remove' : 'Add'}</button>`}</div>`; }, rest = all.filter(v => !own.some(o => o.id === v.id));
    return `<p class="soft">Natural voices are downloaded once, about 65 to 120 MB each. After that your words are read on this computer and go nowhere else.</p>${error ? `<p role="alert">${api.esc(error)}</p>` : ''}${own.map(row).join('')}<details id="vmore"${vopen || !own.length ? ' open' : ''}><summary>${own.length ? 'More voices' : 'Choose a voice'}</summary>${rest.map(row).join('')}</details>`; }
  let vopen = false; document.addEventListener('toggle', e => { if (e.target.id === 'vmore') vopen = e.target.open; }, true);
  const redraw = () => { const e = document.getElementById('vlist'); if (e) e.innerHTML = voices(); };
  document.addEventListener('click', async e => { const b = e.target.closest('[data-voice]'); if (!b) return; const id = b.dataset.voice, have = own.some(v => v.id === id); b.disabled = true; await fetch('/_voices', { method: 'POST', body: JSON.stringify(have ? { remove: id } : { install: id }) }); await known(); redraw(); while (busy) { await new Promise(r => setTimeout(r, 1200)); await known(); if (!busy) redraw(); } if (!have && own.some(v => v.id === id)) { api.prefs().voice = id; api.save(); api.toast(own.find(v => v.id === id).name + ' is ready to read to you.'); } });
  return { ready, voices, start, stop, get open() { return !bar.hidden; }, get at() { return at; }, get on() { return on; } };
}
