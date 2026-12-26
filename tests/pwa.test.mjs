import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
const read=p=>readFileSync(p,'utf8');
const script=read('pwa.js');
const html=read('index.html');
function setup({standalone=false,online=true}={}){
 const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://example.test/cleanest-classroom-app/'});
 const w=dom.window;
 Object.defineProperty(w.navigator,'onLine',{get:()=>online,configurable:true});
 w.matchMedia=()=>({matches:standalone,addEventListener(){}});
 const d=w.document;
 d.getElementById('installHelp').showModal=function(){this.open=true};
 d.getElementById('installHelp').close=function(){this.open=false};
 w.eval(script);
 return {dom,w,d,setOnline(v){online=v;w.dispatchEvent(new w.Event(v?'online':'offline'))}};
}
test('manifest is scoped to existing GitHub Pages project and uses existing icons',()=>{
 const m=JSON.parse(read('manifest.json'));
 assert.equal(m.id,'./');assert.equal(m.scope,'./');assert.equal(m.start_url,'./');assert.equal(m.display,'standalone');
 assert.ok(m.icons.some(i=>i.sizes==='192x192'));assert.ok(m.icons.some(i=>i.sizes==='512x512'));
 for(const i of m.icons){assert.ok(existsSync(i.src));const b=readFileSync(i.src);const size=Number(i.sizes.split('x')[0]);assert.equal(b.readUInt32BE(16),size);assert.equal(b.readUInt32BE(20),size)}
 assert.match(html,/href="manifest.json"/);assert.match(html,/src="pwa.js"/);
});
test('manual install instructions, standalone hide, native install prompt',async()=>{
 let a=setup();a.d.getElementById('installApp').click();assert.equal(a.d.getElementById('installHelp').open,true);
 a.d.getElementById('closeInstallHelp').click();assert.equal(a.d.getElementById('installHelp').open,false);
 const ev=new a.w.Event('beforeinstallprompt',{cancelable:true});let prompted=0;
 ev.prompt=async()=>{prompted++};ev.userChoice=Promise.resolve({outcome:'accepted'});
 a.w.dispatchEvent(ev);assert.equal(ev.defaultPrevented,true);a.d.getElementById('installApp').click();await Promise.resolve();assert.equal(prompted,1);
 a.w.dispatchEvent(new a.w.Event('appinstalled'));assert.equal(a.d.getElementById('installApp').hidden,true);a.dom.window.close();
 a=setup({standalone:true});assert.equal(a.d.getElementById('installApp').hidden,true);a.dom.window.close();
});
test('offline status blocks score and mutation clicks, not preview or logout; restores online',()=>{
 const a=setup();const {d}=a;
 d.getElementById('v').innerHTML='<button data-online-write id="send">Submit score</button><button id="saveGrid">Save</button><button data-online-write id="archiveAccount">Archive</button><button id="preview">Preview</button><button id="out">Log out</button>';
 let clicks=0;d.querySelectorAll('#v button').forEach(b=>b.onclick=()=>clicks++);
 a.setOnline(false);assert.equal(d.getElementById('connection').textContent,'Offline');assert.equal(d.getElementById('pwaOffline').hidden,false);
 d.getElementById('send').click();d.getElementById('saveGrid').click();d.getElementById('archiveAccount').click();assert.equal(clicks,0);
 d.getElementById('preview').click();d.getElementById('out').click();assert.equal(clicks,2);
 a.setOnline(true);assert.equal(d.getElementById('pwaOffline').hidden,true);d.getElementById('send').click();assert.equal(clicks,3);a.dom.window.close();
});
test('service worker caches only offline notice, isolates scope and leaves all data requests alone',async()=>{
 const listeners={},added=[],removed=[],calls=[];
 const scope='https://edcntrjr.github.io/cleanest-classroom-app/';
 let fails=false;
 const fallback=new Response('offline');
 const ctx={URL,Request,Response,self:{registration:{scope},addEventListener:(type,fn)=>listeners[type]=fn},
  caches:{open:async()=>({add:async r=>added.push(r.url),match:async()=>fallback}),keys:async()=>['unrelated-cache','lrnhs-cleanest-classroom-offline-old','lrnhs-cleanest-classroom-offline-tikas-1'],delete:async key=>removed.push(key)},
  fetch:async(req,opts)=>{calls.push([req.url,opts.cache]);if(fails)throw Error('offline');return new Response('live')}};
 vm.runInNewContext(read('sw.js'),ctx);
 let promise;listeners.install({waitUntil:p=>promise=p});await promise;assert.deepEqual(added,[scope+'offline.html']);
 listeners.activate({waitUntil:p=>promise=p});await promise;assert.deepEqual(removed,['lrnhs-cleanest-classroom-offline-old']);
 const send=(url,method='GET',mode='navigate')=>{let p;listeners.fetch({request:{url,method,mode},respondWith:v=>p=v});return p};
 for(const [u,m,mode] of [[scope+'index.html','POST'],[scope+'config.js','GET','cors'],[scope+'pwa.js','GET','no-cors'],['https://firestore.googleapis.com/query','GET'],['https://edcntrjr.github.io/another-app/','GET'],[scope+'unrelated','GET']])assert.equal(send(u,m,mode),undefined);
 assert.equal(await (await send(scope)).text(),'live');assert.deepEqual(calls,[[scope,'no-store']]);
 fails=true;assert.equal(await (await send(scope+'index.html')).text(),'offline');
});
