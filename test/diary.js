// Words by day, scene by scene and writer by writer; the last five days beside the page; and backups
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),zlib=require('zlib'),{spawn}=require('child_process');
let bad=0;const is=(n,a,b=true)=>{const g=JSON.stringify(a)===JSON.stringify(b);if(!g)bad++;console.log(g?'ok  ':'FAIL',n,g?'':JSON.stringify(a)+' wanted '+JSON.stringify(b))};
const O=path.resolve('o/diary'),kids=[],wait=ms=>new Promise(r=>setTimeout(r,ms));fs.rmSync(O,{recursive:true,force:true});fs.mkdirSync(O,{recursive:true});
const until=async(n,f,b=true,ms=20000)=>{const t=Date.now();let a;for(;;){try{a=await f()}catch(e){a=e.message}if(JSON.stringify(a)===JSON.stringify(b)||Date.now()-t>ms)return is(n,a,b);await wait(150)}};
const run=d=>new Promise(r=>{fs.mkdirSync(`${O}/${d}/docs`,{recursive:true});const k=spawn('../neptune',['-data',`${O}/${d}/data`,'-documents',`${O}/${d}/docs`,'-no-window']);kids.push(k);k.stdout.once('data',x=>r(String(x).trim()))});
const key=ago=>{const d=new Date();d.setDate(d.getDate()-ago);return`${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`};
(async()=>{const srv=spawn('../../SollessSync/solless-sync',['-data',O+'/srv','-listen',':47996']);kids.push(srv);await wait(500);const code=fs.readFileSync(O+'/srv/server-code.txt','utf8').trim(),b=await chromium.launch();
try{
const dev=async d=>{const c=await b.newContext({viewport:{width:1500,height:900}}),p=await c.newPage();p.setDefaultTimeout(7000);p.on('pageerror',e=>{bad++;console.log('FAIL error',d,e.message)});await p.goto(await run(d));await p.waitForSelector('body[data-ready]');p.tab=async t=>{if(await p.$eval('#tools',e=>e.hidden))await p.click('#moon');await p.click('#sect');await p.click('#tab-'+t)};return p};
const A=await dev('wren'),T=await dev('theo');
await A.click('[data-hi=new]');await A.click('#page');await A.keyboard.type('one two three four five');await until('beside the page',()=>A.$eval('.fivebars button:last-child small',e=>e.textContent),'5');
for(let i=0;i<9;i++)await A.keyboard.press('Backspace');await until('deleted words come off',()=>A.$eval('.fivebars button:last-child small',e=>e.textContent),'3');
// names as in a real book: an act that is a chapter of its own, without scenes
await A.evaluate(()=>{const s=neptuneState();return s.id});await A.tab('Novels');await A.fill('#ntitle','Tides');
// her server, and an invitation
await A.tab('Together');await A.click('[data-tw=invite]');await A.click('[data-sync=first]');await A.fill('#saddr','127.0.0.1:47996');await A.fill('#scode',code);await A.click('[data-sync=start]');await A.waitForSelector('ol.words');await A.click('[data-sync=done]');
await A.tab('Together');await A.click('[data-tw=invite]');await A.fill('#twname','Wren');await A.click('[data-tw=make]');await A.waitForSelector('#twtext');const inv=await A.inputValue('#twtext');
await T.click('[data-hi=invited]');await T.fill('#twpaste',inv);await T.fill('#twname','Theo');await T.click('[data-tw=yes]');await until('it opens for Theo',()=>T.textContent('#page').then(x=>x.trim()),'one two three');
await T.click('#page');await T.keyboard.press('Control+End');await T.keyboard.type(' and two more');
await A.click('#five [data-diary=open]');await until('both are named',()=>A.$$eval('.dday .by',e=>e.map(x=>x.textContent)),['3 words by Wren','3 words by Theo']);
is('where it was',await A.$eval('.drow button',e=>e.textContent),'Chapter 1 - '+await A.textContent('#sname'));is('the total',await A.$eval('.dday h2 span',e=>e.textContent),'6 words');is('a legend',await A.$$eval('#diary .legend span',e=>e.map(x=>x.textContent)),['Wren','Theo']);await A.screenshot({path:O+'/diary.png'});
await until('and he sees hers',()=>T.$eval('.fivebars button:last-child',e=>e.title),'Today: 3 by Theo, 3 by Wren');
is('her goal counts only her own',await A.evaluate(()=>neptuneState().day.n),3);
await A.keyboard.press('Escape');is('Escape closes it',await A.$eval('#diary',e=>e.hidden));
// a backup
await A.tab('Backup');await A.click('[data-back=now]');const dir=O+'/wren/docs/Neptunia backups';await until('a backup',()=>fs.readdirSync(dir).length,1);const f=dir+'/'+fs.readdirSync(dir)[0];is('its name',/^Neptunia backup \d{4}-\d\d-\d\d( \d\d\.\d\d)?\.zip$/.test(path.basename(f)));
let ro=false;try{fs.writeFileSync(f,'x')}catch{ro=true}is('it is read-only',ro);await A.screenshot({path:O+'/backup.png'});
await A.waitForSelector('#backdir');await A.fill('#backdir',path.join(O,'elsewhere'));await A.click('[data-back=folder]');await wait(500);await A.click('[data-back=now]');await until('another folder',()=>fs.readdirSync(O+'/elsewhere').length,1);is('the first stays',fs.existsSync(f));
await A.fill('#backdir',O+'/wren/data/novels');await A.click('[data-back=folder]');await wait(300);is('not among the novels',fs.existsSync(O+'/wren/data/novels/x'),false);is('says why',/novels themselves/.test(await A.textContent('#toast')));
await A.setInputFiles('#backfile',f);await A.click('[data-back=open]');await until('opened apart',async()=>{const s=await A.evaluate(()=>neptuneState());return[/^Tides, from a backup/.test(s.title),s.list.length]},[true,2]);
await A.click('#bug');is('report a bug',await A.isVisible('dialog.ask #bugt'));await A.keyboard.press('Escape');is('the name',await A.title(),'Neptunia');
await A.reload();await A.waitForSelector('body[data-ready]');is('there as soon as it opens',await A.$$eval('.fivebars button',e=>e.length),5);
}catch(e){bad++;console.log('FAIL',e.message.slice(0,500));for(const c of b.contexts())for(const q of c.pages())await q.screenshot({path:O+'/stuck'+c.pages().indexOf(q)+'.png'}).catch(()=>{})}
await b.close();for(const k of kids)k.kill();console.log(bad?bad+' failed':'all passed');process.exit(bad?1:0)})();
