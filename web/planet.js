// Neptune, seen from a ship that keeps it company: the map of its weather (clouds.webp, made by tools/planet.py)
// wrapped round a globe, lit from one side, under a thin layer of haze. The graphics card draws it a dot at a time.
// It turns so slowly that nothing seems to move, a few pictures a second, and rests while you type.
const World = (() => {
  const VERTEX = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const FRAGMENT = `precision highp float;
uniform vec2 mid; uniform float R,turn,glow; uniform vec3 sun,deep,blue,pale,haze; uniform sampler2D map; uniform mat3 tilt;
const float PI=3.14159265;
float tone(vec2 u){ return texture2D(map,vec2(fract(u.x),clamp(u.y,.002,.998)*.5)).r; }
float white(vec2 u){ return texture2D(map,vec2(fract(u.x),.5+clamp(u.y,.002,.998)*.5)).r; }
vec2 place(vec3 n){ vec3 g=tilt*n; return vec2(atan(g.x,g.z)/(2.*PI)+turn,acos(clamp(g.y,-1.,1.))/PI); }
float step_(float a,float b,float v){ return smoothstep(a,b,v); }
void main(){
  vec2 q=(gl_FragCoord.xy-mid)/R; float d=length(q); if(d>1.35) discard;
  vec3 col=vec3(0.); float a=0., cover=clamp((1.-d)*R+.5,0.,1.);
  if(cover>0.){
    float z=sqrt(max(0.,1.-d*d)); vec3 n=vec3(q,z); vec2 u=place(n);
    float s=dot(n,sun), m=tone(u);
    // finer weather than the map holds, from the map itself, only where we look straight down on it
    float close=step_(.25,.75,z); m+=((tone(u*vec2(5.,4.)+vec2(.13,.07))-.5)*.10+(tone(u*vec2(13.,9.)+vec2(.41,.19))-.5)*.05)*close;
    float c=white(u); c*=1.+(tone(u*vec2(11.,8.))-.5)*.9*close;
    float shade=white(place(normalize(n+sun*.012)))*.45+white(place(normalize(n+sun*.022)))*.25; // the clouds float higher: their shadows fall beside them
    vec3 ground=mix(deep,blue,step_(.10,.62,m)); ground=mix(ground,pale,step_(.55,1.05,m)*.72);
    ground*=1.-shade*(1.-c)*.55;
    // day fades into night over a wide stretch, as it does through deep air
    float day=step_(-.16,.62,s); day*=.34+.66*pow(clamp(s,0.,1.),.62);
    float high=step_(-.20,.55,s); // the clouds see the sun a little longer
    col=ground*day*mix(.74,1.,z);
    col=mix(col,mix(pale,vec3(1.),.80)*high*(.62+.60*clamp(s,0.,1.)),clamp(c,0.,1.)*.93);
    // haze: seen edge on there's more of it, and it takes the detail away
    float thick=pow(1.-z,2.4), lit=step_(-.24,.70,s);
    col=mix(col,haze*lit*.72,thick*.55); col+=haze*lit*pow(1.-z,7.)*.30;
    col+=deep*(.05+.10*m)*(1.-day); a=1.;
  }
  if(cover<1.){ // the air beyond the edge: a bright thread, then a breath of light
    float h=max(0.,d-1.), side=step_(-.30,.85,dot(q/d,sun.xy));
    float k=(exp(-h*260.)*.62+exp(-h*60.)*.16+exp(-h*13.)*.06)*side*(1.-step_(.22,.34,h));
    col=col*cover+haze*k*(1.-cover); a=cover+k*(1.-cover);
  }
  col*=glow; float r=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); col+=(r-.5)/255.*a; // no stripes in the dark
  gl_FragColor=vec4(clamp(col,0.,1.),a);
}`;
  const BLUE = { deep: '#0c2564', blue: '#2b60bd', pale: '#8dbbea', haze: '#9fcdf5' }, rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255);
  const unit = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
  // the same planet in another color
  const dyed = c => { const [r, g, b] = rgb(c), m = Math.max(r, g, b, .2), k = [r / m, g / m, b / m], to = (v, x, w) => v.map(q => q * x * (1 - w) + w); return { deep: to(k, .30, 0), blue: to(k, .72, .02), pale: to(k, .88, .20), haze: to(k, .9, .42) }; };
  // where it hangs: low and to the right on a wide window, rising from below on a tall one
  const spot = (w, h) => w > h * 1.05 ? { R: Math.max(h * .98, w * .46), x: w * .955, y: h * 1.13 } : { R: Math.max(w * .98, h * .52), x: w * .84, y: h * 1.16 };

  return (canvas, still) => {
    let gl, at, how = { on: false, color: '', glow: 1, turn: true }, spun = .47, last = 0, timer = 0, ready = false;
    const calm = matchMedia('(prefers-reduced-motion:reduce)');
    function fallback() { ready = false; gl = null; canvas.hidden = true; still.hidden = !how.on; if (!still.src) still.src = 'neptune.webp'; }
    function begin(map) {
      const make = (kind, text) => { const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s); return s; }, p = gl.createProgram(), f = make(gl.FRAGMENT_SHADER, FRAGMENT);
      gl.attachShader(p, make(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(p, f); gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getShaderInfoLog(f) || gl.getProgramInfoLog(p) || 'shader');
      const all = {}; at = n => all[n] ??= gl.getUniformLocation(p, n); gl.useProgram(p); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, map); for (const [k, v] of [['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE'], ['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR']]) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl[v]);
      const lean = .80, roll = .42, cl = Math.cos(lean), sl = Math.sin(lean), cr = Math.cos(roll), sr = Math.sin(roll); // from what we see to the planet's own north and south
      gl.uniformMatrix3fv(at('tilt'), false, [cr, -sr * cl, -sr * sl, sr, cr * cl, cr * sl, 0, -sl, cl]); gl.uniform3fv(at('sun'), unit([.42, .80, .30])); gl.uniform1i(at('map'), 0); ready = true; }
    function draw() {
      if (!ready || gl.isContextLost()) return; const d = Math.min(devicePixelRatio || 1, 1.5), w = Math.round(innerWidth * d), h = Math.round(innerHeight * d); if (!w || !h) return; if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      const s = spot(w, h), c = how.color ? dyed(how.color) : Object.fromEntries(Object.entries(BLUE).map(([k, v]) => [k, rgb(v)]));
      gl.viewport(0, 0, w, h); gl.uniform2f(at('mid'), s.x, h - s.y); gl.uniform1f(at('R'), s.R); gl.uniform1f(at('turn'), spun); gl.uniform1f(at('glow'), how.glow); for (const k in c) gl.uniform3fv(at(k), c[k]);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    // once round in about three quarters of an hour
    function tick() { clearTimeout(timer); timer = 0; if (!ready || !how.on || !how.turn || calm.matches || document.hidden) { last = 0; return; }
      const t = performance.now(), rests = document.querySelector('.writing'); if (last && !rests) { spun = (spun + Math.min(t - last, 400) / 27e5) % 1; draw(); } last = t; timer = setTimeout(tick, rests ? 600 : 120); }
    let asked = false; async function load() {
      asked = true; try { gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' }); if (!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 3072) return fallback();
        const map = new Image(); map.src = 'clouds.webp'; await map.decode(); begin(map); canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); ready = false; }); canvas.addEventListener('webglcontextrestored', () => { try { begin(map); draw(); tick(); } catch { fallback(); } }); draw(); tick();
      } catch (e) { console.warn('planet', e.message); fallback(); } }
    addEventListener('resize', draw); document.addEventListener('visibilitychange', tick);
    return { set(o) { how = { ...how, ...o }; if (how.on && !asked) return load(); if (asked && !gl) { still.hidden = !how.on; return; } if (how.on) draw(); tick(); }, spin(v) { spun = v; draw(); } };
  };
})();
