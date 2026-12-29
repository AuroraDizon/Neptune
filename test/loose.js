// The older tests were written for the layout without the scene list beside the page, which narrow windows still have:
// node -r ./loose.js t.js ../web o   turns the list off before a test starts
const {chromium}=require('playwright'),launch=chromium.launch.bind(chromium);
chromium.launch=async o=>{const b=await launch(o),make=b.newContext.bind(b);b.newContext=async x=>{const c=await make(x);await c.addInitScript(()=>{const real=window.fetch;window.fetch=async(u,o)=>{const r=await real(u,o);if(!/_data\/settings\.json$/.test(String(u))||o?.method&&o.method!=='GET'||!r.ok&&r.status!==404)return r;const j=r.ok?await r.json():{};j.look={binder:false,...j.look};return new Response(JSON.stringify(j),{status:200})}});return c};return b};
