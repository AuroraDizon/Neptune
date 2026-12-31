// Reads a Scrivener project (its .scriv folder, or a zipped backup of it) and turns it into chapters and scenes.
// Nothing is written back and nothing leaves the browser.
// rtf(bytes) -> paragraphs, each a string of escaped text with <b> and <i>.
function rtf(bytes) {
  const src = new TextDecoder('latin1').decode(bytes), out = [], E = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  if (!/^\s*\{\\rtf/.test(src)) return new TextDecoder().decode(bytes).split(/\r?\n/).map(E);
  let enc = 'windows-1252', st = { b: 0, i: 0, skip: 0, uc: 1 }, stack = [], cur = [], hex = [], drop = 0;
  const say = t => { if (st.skip || !t) return; const l = cur[cur.length - 1]; if (l && l.b === st.b && l.i === st.i) l.t += t; else cur.push({ b: st.b, i: st.i, t }); };
  const flush = () => { if (hex.length) { let d; try { d = new TextDecoder(enc); } catch { d = new TextDecoder('windows-1252'); } const t = d.decode(new Uint8Array(hex)); hex = []; say(t); } };
  const end = () => { flush(); if (st.skip) return; out.push(cur); cur = []; };
  const SKIP = /^(fonttbl|colortbl|stylesheet|info|pict|object|listtable|listoverridetable|header|footer|headerl|headerr|footerl|footerr|generator|themedata|datastore|fldinst|nonshppict|bkmkstart|bkmkend|expandedcolortbl|footnote|annotation)$/;
  const CH = { emdash: '—', endash: '–', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', bullet: '•', tab: '\t', cell: '\t', emspace: ' ', enspace: ' ' };
  const re = /\\([a-zA-Z]+)(-?\d+)? ?|\\'([0-9a-fA-F]{2})|\\([^a-zA-Z'])|([{}])|[\r\n]+|([^\\{}\r\n]+)/g; let m;
  while ((m = re.exec(src))) {
    if (m[3]) { if (drop) drop--; else hex.push(parseInt(m[3], 16)); continue; }
    if (m[6]) { let t = m[6]; if (drop) { const k = Math.min(drop, t.length); t = t.slice(k); drop -= k; } if (t) { flush(); say(t); } continue; }
    flush();
    if (m[5] === '{') { stack.push({ ...st }); drop = 0; } else if (m[5] === '}') { st = stack.pop() || st; drop = 0; }
    else if (m[4]) { const c = m[4]; if (c === '*') st.skip = 1; else if (c === '~') say('\u00a0'); else if (c === '_') say('‑'); else if (c === '\n' || c === '\r') { end(); if (c === '\r' && src[re.lastIndex] === '\n') re.lastIndex++; } else if (c !== '-') say(c); }
    else if (m[1]) { const w = m[1], n = m[2] === undefined ? null : +m[2];
      if (w === 'par' || w === 'line' || w === 'row' || w === 'sect' || w === 'page') end();
      else if (w === 'b') st.b = n === 0 ? 0 : 1; else if (w === 'i') st.i = n === 0 ? 0 : 1; else if (w === 'plain') st.b = st.i = 0;
      else if (w === 'uc') st.uc = n; else if (w === 'u') { say(String.fromCharCode((n + 65536) % 65536)); drop = st.uc; }
      else if (w === 'ansicpg') enc = n === 10000 ? 'macintosh' : 'windows-' + n; else if (w === 'mac') enc = 'macintosh';
      else if (w === 'bin') re.lastIndex += n || 0; else if (CH[w]) say(CH[w]); else if (SKIP.test(w)) st.skip = 1; }
  }
  flush(); if (cur.length) out.push(cur);
  // Scrivener's own marks for styles and inline notes are not part of the text
  let ps = out.map(p => { const all = p.map(r => r.t).join(''); if (/\$Scr_|\\?Scrv_/.test(all)) { const t = all.replace(/<!?\$Scr_[^>]*>/g, '').replace(/\{\\Scrv_\w+[\s\S]*?\\end_Scrv_\w+\}/g, ''); return E(t.trim()); }
    return p.map(r => { const t = E(r.t.replace(/\u00a0/g, ' ')), x = r.t.trim(); return (r.b && x ? '<b>' : '') + (r.i && x ? '<i>' : '') + t + (r.i && x ? '</i>' : '') + (r.b && x ? '</b>' : ''); }).join('').replace(/^\s+|\s+$/g, ''); });
  const bare = p => !p.replace(/<[^>]+>/g, '').trim(); while (ps.length && bare(ps[ps.length - 1])) ps.pop(); while (ps.length && bare(ps[0])) ps.shift();
  if (ps.filter(bare).length > ps.length * .3) ps = ps.filter(p => !bare(p)); // blank lines used only as spacing
  return ps.map(p => bare(p) ? '' : p);
}

// unzip(bytes) -> Map(path -> bytes)
async function unzip(b, want = /\.(scrivx|rtf|txt)$/i) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), files = new Map(); let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw Error('zip');
  let p = v.getUint32(e + 16, true); const n = v.getUint16(e + 10, true);
  for (let k = 0; k < n; k++) { const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), a = v.getUint16(p + 28, true), x = v.getUint16(p + 30, true), c = v.getUint16(p + 32, true), at = v.getUint32(p + 42, true), name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + a)); p += 46 + a + x + c;
    if (!want.test(name) || /__MACOSX/.test(name)) continue; const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = b.subarray(s, s + size);
    files.set(name.replace(/\\/g, '/'), how ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : raw); }
  return files;
}

// scrivener(files: Map(path -> bytes)) -> {title, chapters: [{name, scenes: [{name, card, note, text}]}], people, places, extra}
function scrivener(files) {
  const low = new Map([...files].map(([k, b]) => [k.toLowerCase(), b])), main = [...files.keys()].filter(k => /\.scrivx$/i.test(k)).sort((a, b) => a.length - b.length)[0]; if (!main) throw Error('none');
  const root = main.slice(0, main.lastIndexOf('/') + 1).toLowerCase(), xml = new DOMParser().parseFromString(new TextDecoder().decode(files.get(main)), 'text/xml'), binder = xml.querySelector('Binder'); if (!binder) throw Error('none');
  const kids = (el, t) => [...el.children].filter(c => c.tagName === t), items = el => kids(el, 'BinderItem');
  const node = el => { const u = (el.getAttribute('UUID') || '').toLowerCase(), id = el.getAttribute('ID'), get = (a, b) => (u && low.get(`${root}files/data/${u}/${a}`)) || (id && low.get(`${root}files/docs/${id}${b}`)) || null, c = kids(el, 'Children')[0];
    const body = get('content.rtf', '.rtf') || get('content.txt', '.txt') || get('content.rtfd/txt.rtf', '.rtfd/txt.rtf'), syn = get('synopsis.txt', '_synopsis.txt'), note = get('notes.rtf', '_notes.rtf');
    return { type: el.getAttribute('Type') || '', name: (kids(el, 'Title')[0]?.textContent || '').trim(), text: body ? rtf(body) : [], card: syn ? new TextDecoder().decode(syn).trim() : '', note: note ? rtf(note).join('\n') : '', kids: c ? items(c).map(node) : [] }; };
  const top = items(binder).map(node), draft = top.find(n => n.type === 'DraftFolder') || { kids: [], name: '' }, title = decodeURIComponent(main.split('/').pop().replace(/%(?![0-9a-f]{2})/gi, '%25')).replace(/\.scrivx$/i, '');
  const chapters = [], scene = n => ({ name: n.name || 'Untitled scene', card: n.card, note: n.note, text: n.text });
  const walk = (list, name) => { let ch = null; for (const n of list) if (n.kids.length || /Folder/.test(n.type)) { ch = null; const own = [name, n.name || 'Untitled chapter'].filter(Boolean).join(', '); if (n.text.length || (!n.kids.length && (n.card || n.note))) { ch = { name: own, scenes: [scene(n)] }; chapters.push(ch); }
      const leaf = n.kids.filter(k => !k.kids.length && !/Folder/.test(k.type)); if (leaf.length === n.kids.length) { if (!n.kids.length && !ch) chapters.push(ch = { name: own, scenes: [scene(n)] }); else { if (!ch) chapters.push(ch = { name: own, scenes: [] }); ch.scenes.push(...n.kids.map(scene)); } } else walk(n.kids, own); ch = null; }
    else { if (!ch) chapters.push(ch = { name: name || title, scenes: [] }); ch.scenes.push(scene(n)); } };
  walk(draft.kids, '');
  const people = [], places = [], extra = [], flat = (n, f) => { for (const k of n.kids) { if (k.name || k.text.length) f(k); flat(k, f); } }, bare = t => t.map(p => p.replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c))).join('\n').trim();
  for (const n of top) { if (n === draft || /Trash/.test(n.type) || /template/i.test(n.name)) continue; const l = /^(characters?|people|cast)\b/i.test(n.name) ? people : /^(places?|locations?|settings?)\b/i.test(n.name) ? places : null;
    if (n.text.length && !l) extra.push({ from: n.name, text: n.text }); flat(n, k => { if (l) { if (!k.kids.length || k.text.length) l.push({ name: k.name, text: bare(k.text) || k.card }); } else if (k.text.length) extra.push({ from: k.name, text: k.text }); }); }
  return { title, chapters, people, places, extra };
}
if (typeof module !== 'undefined') module.exports = { rtf };
