// Joins two devices' changes to the same thing, given what both started from.
const J = JSON.stringify, sameAs = (a, b) => J(a) === J(b);
const either = (o, a, b, both) => sameAs(a, b) || sameAs(b, o) ? a : sameAs(a, o) ? b : both ? both(a, b) : a;
const bothTexts = (a, b) => !a ? b : !b || a.includes(b) ? a : b.includes(a) ? b : a + '\n\n' + b;
// lists of things with an id. Something removed on one side goes, unless the other side changed it.
function joinList(o, a, b, one) { o ||= []; a ||= []; b ||= []; const O = new Map(o.map(x => [x.id, x])), A = new Map(a.map(x => [x.id, x])), B = new Map(b.map(x => [x.id, x])), ids = l => l.map(x => x.id);
  const [first, second] = sameAs(ids(a), ids(o)) ? [b, a] : [a, b], out = ids(first); second.forEach((x, i) => { if (!out.includes(x.id)) out.splice(i ? out.indexOf(second[i - 1].id) + 1 : 0, 0, x.id); });
  return out.flatMap(id => { const x = O.get(id), p = A.get(id), q = B.get(id); if (p && q) return [one(x || {}, p, q)]; const r = p || q; return x && sameAs(x, r) ? [] : [r]; }); }
const fields = texts => (o, a, b) => { const r = { ...b, ...a }; for (const k of Object.keys(r)) r[k] = either(o[k], a[k], b[k], texts.includes(k) ? bothTexts : null); for (const k of Object.keys(r)) if (r[k] === undefined) delete r[k]; return r; };
function joinText(o, a, b) { let clash = false; const t = merge3(o, a, b).flatMap(x => x.t || (clash = true, [...x.a, ...x.b])); return { t, clash }; }
function joinScene(o, a, b) { const f = fields(['card', 'note'])({ ...o, text: 0 }, { ...a, text: 0 }, { ...b, text: 0 }), { t, clash } = joinText(o.text || [], a.text, b.text); return [{ ...f, text: t }, clash]; }
function joinNovel(o, a, b) {
  const r = fields([])(o, a, b); for (const k of ['people', 'places', 'deep']) r[k] = joinList(o[k], a[k], b[k], fields(['text']));
  r.currents = joinList(o.currents, a.currents, b.currents, (o, a, b) => { const c = fields([])(o, a, b), at = {}; for (const k of new Set([...Object.keys(a.at), ...Object.keys(b.at)])) { const v = either(o.at?.[k], a.at[k], b.at[k], bothTexts); if (v !== undefined) at[k] = v; } return { ...c, at }; });
  if (!sameAs(a.chapters, b.chapters)) r.chapters = sameAs(b.chapters, o.chapters) ? a.chapters : sameAs(a.chapters, o.chapters) ? b.chapters : joinChapters(o.chapters || [], a.chapters, b.chapters);
  // a scene is in one place only, and never lost
  const seen = new Set(); r.chapters = r.chapters.map(c => ({ ...c, scenes: c.scenes.filter(x => !seen.has(x) && seen.add(x)) })); r.deep = r.deep.filter(d => !d.scene || !seen.has(d.scene)); const kept = new Set(r.deep.map(d => d.scene));
  const lost = [...new Set([...a.chapters, ...b.chapters].flatMap(c => c.scenes))].filter(x => !seen.has(x) && !kept.has(x) && ![a, b].some(n => !n.chapters.some(c => c.scenes.includes(x)) && (o.chapters || []).some(c => c.scenes.includes(x))));
  if (lost.length) r.chapters[r.chapters.length - 1]?.scenes.push(...lost);
  if (!r.chapters.some(c => c.scenes.length)) r.chapters = a.chapters; return r; }
function joinChapters(o, a, b) { const at = l => new Map(l.flatMap(c => c.scenes.map((s, i) => [s, [c.id, c.scenes[i - 1]]]))), O = at(o), A = at(a), B = at(b);
  const out = joinList(o, a, b, (x, p, q) => ({ id: p.id, name: either(x.name, p.name, q.name), scenes: [...p.scenes] })).map(c => ({ ...c, scenes: [...c.scenes] }));
  const take = s => { for (const c of out) c.scenes = c.scenes.filter(x => x !== s); };
  for (const [s, [chap, prev]] of B) { const was = O.get(s), mine = A.get(s), moved = !was || !sameAs(was, [chap, prev]); if (mine ? moved && was && mine[0] === was[0] && chap !== was[0] : !was) { take(s); const c = out.find(c => c.id === chap) || out[out.length - 1], i = prev ? c.scenes.indexOf(prev) : -1; c.scenes.splice(i + 1, 0, s); } }
  for (const s of O.keys()) if (!B.has(s) || !A.has(s)) take(s); return out; }
const joinScrap = (o, a, b) => joinList(o, a, b, (o, a, b) => ({ ...fields(['text'])({ ...o, strokes: 0 }, { ...a, strokes: 0 }, { ...b, strokes: 0 }), strokes: (() => { const k = new Map(), was = new Set((o.strokes || []).map(J)), inA = new Set(a.strokes.map(J)), inB = new Set(b.strokes.map(J)); for (const s of [...a.strokes, ...b.strokes]) k.set(J(s), s); return [...k].filter(([j]) => inA.has(j) && inB.has(j) || !was.has(j)).map(x => x[1]); })() }));
if (typeof module !== 'undefined') module.exports = { joinNovel, joinScene, joinList, joinScrap };
