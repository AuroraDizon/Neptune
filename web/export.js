// Export: the novel, or some of its chapters, as Word, PDF, EPUB or plain text, where you want it. And "Save a copy
// as". Every format starts from the same paragraphs that are on the page (see wordFile in word.js for how they're stored).
function Exporting(api) { // api: {novel(), settings(), esc, toast, duplicate(name), show(html), hide(), save()}
  const KINDS = { docx: ['Word', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'For editing, and for sending to agents and publishers.'], pdf: ['PDF', 'application/pdf', 'For printing and reading. It looks the same everywhere.'],
    epub: ['EPUB', 'application/epub+zip', 'For e-readers, phones and book shops.'], txt: ['Plain text', 'text/plain', 'Only the words, without bold or italics.'] };
  let kind = 'docx', style = 'book', off = new Set(), of = '', busy = false;
  // letters that XML doesn't allow are left out
  const x = s => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const bare = t => t.replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (_, c) => String.fromCodePoint(+c));
  const runs = h => { const on = {}; let out = ''; for (const [, tag, text] of h.matchAll(/<(\/?[bius])>|([^<]+)/g)) if (tag) on[tag.replace('/', '')] = tag[0] !== '/'; else { const l = ['b', 'i', 's', 'u'].filter(k => on[k]); out += l.map(k => `<${k}>`).join('') + x(text.replace(/&#(\d+);/g, (_, c) => String.fromCodePoint(+c))) + l.reverse().map(k => `</${k}>`).join(''); } return out; };
  const para = t => { const k = /^<([ch])>/.exec(t)?.[1], r = runs(k ? t.slice(3) : t); return k === 'h' ? `<h2>${r}</h2>` : `<p${k === 'c' ? ' class="c"' : ''}>${r || '<br/>'}</p>`; };
  const chapters = () => { const N = api.novel(); return N.chapters.filter(c => !off.has(c.id)).map(c => ({ id: c.id, name: c.name, scenes: c.scenes.filter(id => !N.scenes[id].skip).map(id => N.scenes[id].text).filter(s => s.length) })).filter(c => c.scenes.length); };
  const inside = c => `<h1>${x(c.name)}</h1>` + c.scenes.map(s => s.map(para).join('\n')).join('\n<p class="brk">* * *</p>\n');

  function text(title, author, cs) { const nl = Droid ? '\n' : '\r\n'; return new Blob([[title + (author ? nl + author : ''), ...cs.map(c => c.name + nl + nl + c.scenes.map(s => s.map(bare).join(nl + nl)).join(nl + nl + '* * *' + nl + nl))].join(nl + nl + nl) + nl], { type: 'text/plain' }); }

  function epub(title, author, cs) {
    const N = api.novel(), lang = x(navigator.language || 'en'), head = t => `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${lang}" xml:lang="${lang}"><head><title>${x(t)}</title><link rel="stylesheet" type="text/css" href="book.css"/></head>`, id = 'urn:neptune:' + N.id, items = cs.map((c, i) => [`c${i + 1}`, c]);
    const css = 'body{margin:0 5%;line-height:1.4}p{margin:0;text-indent:1.4em}h1{font-size:1.5em;font-weight:normal;text-align:center;margin:3em 0 2em;page-break-before:always;break-before:page}h2{font-size:1.1em;margin:1.5em 0 .5em}h1+p,h2+p,.brk+p{text-indent:0}.c,.brk{text-align:center;text-indent:0}.brk{margin:1.2em 0}.title{text-align:center;margin-top:30%}.title h1{font-size:2em;margin:0 0 1em;page-break-before:auto;break-before:auto}.title p{text-indent:0}';
    const b = zip([['mimetype', 'application/epub+zip'], ['META-INF/container.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],
      ['OEBPS/book.opf', `<?xml version="1.0" encoding="UTF-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">${id}</dc:identifier><dc:title>${x(title)}</dc:title><dc:language>${lang}</dc:language>${author ? `<dc:creator>${x(author)}</dc:creator>` : ''}<meta property="dcterms:modified">${new Date().toISOString().slice(0, 19)}Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="book.css" media-type="text/css"/><item id="title" href="title.xhtml" media-type="application/xhtml+xml"/>${items.map(([k]) => `<item id="${k}" href="${k}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine toc="ncx"><itemref idref="title"/>${items.map(([k]) => `<itemref idref="${k}"/>`).join('')}</spine></package>`],
      ['OEBPS/nav.xhtml', `${head(title)}<body><nav epub:type="toc"><h1>${x(title)}</h1><ol>${items.map(([k, c]) => `<li><a href="${k}.xhtml">${x(c.name) || '*'}</a></li>`).join('')}</ol></nav></body></html>`],
      ['OEBPS/toc.ncx', `<?xml version="1.0" encoding="UTF-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="${id}"/></head><docTitle><text>${x(title)}</text></docTitle><navMap>${items.map(([k, c], i) => `<navPoint id="n${i + 1}" playOrder="${i + 1}"><navLabel><text>${x(c.name) || '*'}</text></navLabel><content src="${k}.xhtml"/></navPoint>`).join('')}</navMap></ncx>`],
      ['OEBPS/book.css', css], ['OEBPS/title.xhtml', `${head(title)}<body><section class="title"><h1>${x(title)}</h1>${author ? `<p>${x(author)}</p>` : ''}</section></body></html>`], ...items.map(([k, c]) => [`OEBPS/${k}.xhtml`, `${head(c.name || title)}<body>${inside(c)}</body></html>`])]);
    return b.slice(0, b.size, KINDS.epub[1]); }

  // a page that's printed to a PDF: by Edge without a window on Windows (export.go), by Android's own printing there
  async function sheet(title, author, cs) {
    const font = async (f, more) => `@font-face{font-family:Garamond;${more}src:url(data:font/woff2;base64,${await b64(await (await fetch('fonts/eb-garamond-latin-' + f + '.woff2')).blob())})}`, book = style === 'book';
    const fonts = book ? (await Promise.all([font('400-normal', ''), font('400-italic', 'font-style:italic;'), font('600-normal', 'font-weight:600 700;')])).join('') : '';
    const css = book ? `@page{size:5.5in 8.5in;margin:.8in .7in .85in;@bottom-center{content:counter(page);font:10pt Garamond,Georgia,serif}}body{font:11.5pt/1.42 Garamond,Georgia,"Times New Roman",serif;text-align:justify;hyphens:auto}p{margin:0;text-indent:1.4em}h1{font-size:17pt;font-weight:400;text-align:center;margin:1.1in 0 .5in}h2{font-size:12.5pt;margin:1.2em 0 .5em;text-align:left}h1+p,h2+p,.brk+p{text-indent:0}.brk{margin:1em 0}.title{margin-top:2.2in}.title h1{font-size:25pt;margin:0 0 .3in}`
      : `@page{size:8.5in 11in;margin:1in;@top-right{content:counter(page);font:12pt "Times New Roman",Times,serif}}body{font:12pt/2 "Times New Roman",Times,serif}p{margin:0;text-indent:.5in}h1{font-size:14pt;font-weight:400;text-align:center;margin:2in 0 .4in}h2{font-size:12pt;margin:1em 0 .3em}.title{margin-top:3in}.title h1{font-size:20pt;margin:0}`;
    return `<!DOCTYPE html><html lang="${x(navigator.language || 'en')}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:"><title>${x(title)}</title><style>${fonts}@page :first{@bottom-center{content:none}@top-right{content:none}}${css}p{orphans:2;widows:2}h1,h2{break-after:avoid}section{break-before:page}.c,.brk,.title{text-align:center!important}.c,.brk,.title p{text-indent:0!important}</style></head><body><div class="title"><h1>${x(title)}</h1>${author ? `<p>${x(author)}</p>` : ''}</div>${cs.map(c => `<section>${inside(c)}</section>`).join('')}</body></html>`; }

  async function make(title, author, cs) {
    if (kind === 'docx') return wordFile(title, cs, author); if (kind === 'txt') return text(title, author, cs); if (kind === 'epub') return epub(title, author, cs);
    const r = await fetch('/_pdf', { method: 'POST', body: await sheet(title, author, cs) }); if (!r.ok) throw Error((await r.text()).trim()); return new Blob([await r.arrayBuffer()], { type: 'application/pdf' }); }

  const safe = t => t.replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').replace(/[. ]+$/, '').trim().slice(0, 90) || 'Novel';
  const say = t => { const e = document.getElementById('exsay'); if (e) e.textContent = t; };
  async function run() {
    if (busy) return; const cs = chapters(), title = api.novel().title, author = (api.settings().author || '').trim(), [word, type] = KINDS[kind], name = safe(title) + '.' + kind; if (!cs.length) return say('There’s nothing to export yet. Choose at least one chapter with words in it.');
    busy = true; let to = null, empty = false; try {
      if (Droid) { say('Making it…'); const print = kind === 'pdf', b = print ? new Blob([await sheet(title, author, cs)]) : await make(title, author, cs);
        const how = await new Promise((r, j) => { window.neptuneExported = r; alone(async () => { if (!Droid.exportBegin(name, print ? 'print' : type)) throw Error('full'); await pieces(b, s => Droid.more(s)); if (!Droid.exportDone(style === 'book')) throw Error('full'); }).catch(j); });
        say(how === 'saved' ? 'Saved.' : how === 'print' ? 'In the window that opens, choose “Save as PDF”.' : how === 'no' ? '' : 'That couldn’t be saved.'); return; }
      // the place first: the browser only opens its window right after a click
      if (window.showSaveFilePicker) { try { to = await showSaveFilePicker({ suggestedName: name, types: [{ description: word, accept: { [type]: ['.' + kind] } }] }); } catch (e) { if (e.name === 'AbortError') return; throw e; } empty = !(await to.getFile()).size; }
      say('Making it…'); const b = await make(title, author, cs);
      if (to) { const w = await to.createWritable(); await w.write(b); await w.close(); say(`Saved as ${to.name}.`); }
      else { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(b), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); say('Saved in your Downloads.'); }
    } catch (e) { console.warn('export', e); if (to && empty) await to.remove?.().catch(() => {}); say(e.name === 'NoModificationAllowedError' || /lock|in use/i.test(e.message) ? 'That file is open in another program. Close it there, or choose another name.' : kind === 'pdf' ? 'The PDF couldn’t be made. Try Word, which can save it as a PDF too.' : 'That couldn’t be saved. Try another folder.'); } finally { busy = false; } }

  function page() {
    const N = api.novel(), e = api.esc, opt = (k, v, on, t) => `<button aria-pressed="${on}" data-ex="${k}" data-v="${v}">${t}</button>`, some = N.chapters.filter(c => c.scenes.some(id => N.scenes[id].text.length)); if (of !== N.id) { of = N.id; off = new Set(); }
    api.show(`<header><h1>Export</h1><button class="edge" data-do="unsync">Back to the page</button></header><div class="export"><p class="lead">Your novel stays here as it is. This makes a file to take elsewhere.</p>
      <h3>Format</h3><div class="pick four">${Object.entries(KINDS).map(([k, [t]]) => opt('kind', k, k === kind, t)).join('')}</div><p class="soft">${KINDS[kind][2]}</p>${kind === 'pdf' ? `<div class="pick two_">${opt('style', 'book', style === 'book', 'Like a book')}${opt('style', 'manuscript', style !== 'book', 'Like a manuscript')}</div>` : ''}
      <h3>Author</h3><input type="text" id="exauthor" aria-label="Author" placeholder="The name on the title page, if you want one" autocomplete="off" value="${e(api.settings().author || '')}">
      <h3>Chapters</h3>${some.length > 1 ? `<div class="row"><button class="edge" data-ex="all">All of them</button><button class="edge" data-ex="none">None</button></div>` : ''}<div class="exlist">${some.map(c => `<label><input type="checkbox" data-exc="${c.id}"${off.has(c.id) ? '' : ' checked'}><span>${e(c.name)}</span></label>`).join('') || '<p class="soft">Nothing is written yet.</p>'}</div>
      <div class="row"><button class="fill" data-ex="go">${Droid && kind === 'pdf' ? 'Make the PDF' : 'Choose where to save'}</button></div><p id="exsay" role="status"></p>
      <h3>Save a copy as</h3><p class="soft">A second novel here in Neptunia, to try things in. This one doesn’t change.</p><div class="row excopy"><input type="text" id="exname" aria-label="Name of the copy" autocomplete="off" value="${e(N.title)} copy"><button class="edge" data-ex="copy">Save the copy</button></div></div>`); }
  document.addEventListener('click', async e => { const b = e.target.closest('[data-ex]'); if (!b) return; const k = b.dataset.ex, v = b.dataset.v;
    if (k === 'go') return run(); if (k === 'copy') { const n = document.getElementById('exname').value.trim(); if (!n) return document.getElementById('exname').focus(); return api.duplicate(n); }
    if (k === 'kind') kind = v; if (k === 'style') style = v; if (k === 'all') off.clear(); if (k === 'none') off = new Set(api.novel().chapters.map(c => c.id)); page(); document.querySelector(`[data-ex="${k}"]${v ? `[data-v="${v}"]` : ''}`)?.focus(); });
  document.addEventListener('input', e => { if (e.target.id === 'exauthor') { api.settings().author = e.target.value; api.save(); } const c = e.target.dataset?.exc; if (c) { e.target.checked ? off.delete(c) : off.add(c); say(''); } });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'exname') document.querySelector('[data-ex=copy]').click(); });
  return { page };
}
