const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const DH=require('../shared.js');
const matcher=require('../matcher.js');
const at='https://example.com/article';
const check=(options,url=at,text='')=>matcher.evaluate(matcher.compile(options),url,text);
test('literal keywords match whole words, not unrelated substrings',()=>{
  assert.equal(check({badWords:'art'},at,'article cart partial').status,'safe');
  assert.equal(check({badWords:'art'},at,'An ART show').status,'matched');
  assert.equal(check({badWords:'art',caseSensitive:true},at,'ART').status,'safe');
  assert.equal(check({badWords:'art',wholeWords:false},at,'article').status,'matched');
});
test('trim blank lines, deduplicate, preserve phrases and Unicode',()=>{
  assert.equal(check({badWords:'\r\n  \r\n'},at,'anything').status,'safe');
  assert.equal(check({badWords:'urban art\r\n urban art '},at,'urban\nart').status,'matched');
  assert.equal(check({badWords:'café'},at,'un café').status,'matched');
  assert.equal(check({badWords:'café'},at,'caféteria').status,'safe');
  assert.equal(matcher.lines('a\r\na\n  b  ').length,2);
});
test('literal punctuation is not interpreted as regex',()=>{
  assert.equal(check({badWords:'a.b'},at,'aXb').status,'safe');
  assert.equal(check({badWords:'a.b'},at,'a.b').status,'matched');
});
test('exact hosts never match URLs containing a domain string',()=>{
  const o={dangerDomains:'EXAMPLE.com'};
  assert.equal(check(o,'https://example.com:8443/a').status,'matched');
  assert.equal(check(o,'https://example.com.evil.test/').status,'safe');
  assert.equal(check(o,'https://other.test/?next=example.com').status,'safe');
  assert.equal(check(o,'https://example.com@other.test/').status,'safe');
  assert.equal(check(o,'https://www.example.com/').status,'matched');
  assert.equal(check(o,'https://example.com./').status,'matched');
});
test('safe domains override both domain and keyword matches',()=>{
  assert.equal(check({dangerDomains:'example.com',safeDomains:'example.com',badWords:'art'},at,'art').status,'safe');
});
test('full URL literal requires an exact URL',()=>{
  const o={dangerDomains:at,doCheckEntireUrl:true};
  assert.equal(check(o,at).status,'matched');
  assert.equal(check(o,at+'?x=1').status,'safe');
  assert.equal(check({dangerDomains:'example.com',doCheckEntireUrl:true},at).status,'error');
});
test('regex global and sticky state reset for repeated tests',()=>{
  const c=matcher.compile({badWords:'/art/g',doRegexDangerKeywords:true});
  for(let i=0;i<5;i++) assert.equal(matcher.evaluate(c,at,'art').status,'matched');
  assert.equal(check({badWords:'/a\\/b/i',doRegexDangerKeywords:true},at,'A/b').status,'matched');
});
test('invalid rules fail closed, including invalid safe-domain exceptions',()=>{
  assert.equal(check({dangerDomains:'example.com',safeDomains:'[',doRegexSafeDomains:true}).status,'error');
  assert.equal(check({dangerDomains:'http://example.com/path'}).status,'error');
  assert.equal(check({badWords:'(a+)+$',doRegexDangerKeywords:true}).status,'error');
});
test('unsupported schemes and oversized keyword inputs are not removed',()=>{
  assert.equal(check({badWords:'art'},'about:config','art').status,'unsupported');
  assert.equal(check({badWords:'art'},at,'art'+'x'.repeat(200001)).status,'error');
});
function store(initial={}){
  const values={...initial};
  return {values,async get(keys){const result={};for(const k of typeof keys==='string'?[keys]:keys)if(Object.hasOwn(values,k))result[k]=values[k];return result;},async set(data){Object.assign(values,data);}};
}
test('migration uses existing local rules verbatim and never erases legacy data',async()=>{
  const local=store({badWords:' art\r\n example ',safeDomains:'example.org',jsCode:'legacy data'}), sync=store({badWords:'other'});
  const api={storage:{local,sync}};
  const first=await DH.ensureSettings(api);
  assert.equal(first.badWords,' art\r\n example ');assert.equal(first.mode,'preview');
  assert.equal(local.values.jsCode,'legacy data');assert.equal(local.values[DH.KEY].safeDomains,'example.org');
  assert.deepEqual(await DH.ensureSettings(api),first);
});
test('sync fallback and subsequent update preserve saved rules and unknown data',async()=>{
  const local=store(),sync=store({dangerDomains:'example.org'}),api={storage:{local,sync}};
  const first=await DH.ensureSettings(api);assert.equal(first.dangerDomains,'example.org');
  local.values[DH.KEY].futureOption='retain';
  await DH.saveSettings({...first,theme:'dark',safeDomains:'example.com'},api);
  const after=await DH.ensureSettings(api);
  assert.equal(after.dangerDomains,'example.org');assert.equal(after.safeDomains,'example.com');assert.equal(after.theme,'dark');assert.equal(local.values[DH.KEY].futureOption,'retain');
});
function bg(settings){
  const listeners={}, calls=[], api={};
  const on=name=>({addListener(fn){listeners[name]=fn;}});
  let url=at, reject=false, visits=[{}], stuck=false;
  const local=store({[DH.KEY]:DH.normalize(settings)});
  const browser={storage:{local,onChanged:on('storage')},runtime:{onMessage:on('message'),onInstalled:on('install'),sendMessage:async()=>{},openOptionsPage:async()=>{}},tabs:{get:async()=>({id:1,url}),query:async()=>[{id:1,url}],onUpdated:on('updated'),onRemoved:on('removed'),sendMessage:async()=>{}},history:{onVisited:on('visited'),getVisits:async()=>visits,deleteUrl:async data=>{if(reject)throw Error('failed');if(!stuck)visits=[];calls.push(data.url);}},browserAction:{setBadgeText:async data=>calls.push(['badge',data.text]),setBadgeBackgroundColor:async()=>{}}};
  const context={setTimeout,browser,DH:{...DH,ensureSettings:()=>DH.ensureSettings(browser)},DHMatcher:matcher,console};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../background.js'),'utf8'),context);
  const scan=(text='art',reviewOnly=false,requestURL=url,frameId=0)=>listeners.message({type:'evaluate',url:requestURL,text,reviewOnly},{tab:{id:1},url:requestURL,frameId});
  return {listeners,calls,scan,revisit:()=>visits=[{}],stick:()=>stuck=true,setURL:v=>url=v,setReject:v=>reject=v};
}
test('preview and safe matches are non-destructive',async()=>{
  const h=bg({badWords:'art'});assert.equal((await h.scan()).status,'preview');assert.equal((await h.scan('article')).status,'safe');assert.equal(h.calls.filter(x=>typeof x==='string').length,0);
});
test('existing automatic rules affect only exact current top-level URL; repeated scans do not re-delete',async()=>{
  const h=bg({badWords:'art',mode:'automatic'});
  assert.equal((await h.scan('article')).status,'safe');
  assert.equal((await h.scan('art',false,at,1)).status,'unsupported');
  assert.equal((await h.scan()).status,'removed');
  assert.equal((await h.scan()).status,'removed');
  assert.deepEqual(h.calls.filter(x=>typeof x==='string'),[at]);
});
test('stale navigation, settings preview, and failure never claim deletion',async()=>{
  const h=bg({badWords:'art',mode:'automatic'});h.setURL('https://another.example/');
  assert.equal((await h.scan('art',false,at)).status,'stale');
  assert.equal((await h.scan('art',true)).status,'preview');
  h.setReject(true);assert.equal((await h.scan()).status,'error');
  assert.equal(h.calls.filter(x=>typeof x==='string').length,0);
});
test('settings update keeps rules but clears stale badges and does not delete on reevaluation',async()=>{
  const h=bg({badWords:'art',mode:'automatic'});assert.equal((await h.scan()).status,'removed');
  h.listeners.storage({[DH.KEY]:{newValue:DH.normalize({badWords:'art',mode:'automatic',theme:'dark'})}},'local');
  assert.equal((await h.scan('art',true)).status,'preview');
  assert.equal(h.calls.filter(x=>typeof x==='string').length,1);
  assert.ok(h.calls.some(x=>Array.isArray(x)&&x[1]===''));
});
test('manifest resources and options fields are present and scripts parse',()=>{
  const root=path.join(__dirname,'..'), manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8'));
  assert.equal(manifest.browser_specific_settings.gecko.id,'@dynamichistory');
  const options=fs.readFileSync(path.join(root,'options.html'),'utf8');
  for(const k of Object.keys(DH.DEFAULTS))assert.ok(options.includes('id="'+k+'"'),k);
  const scripts=[...manifest.background.scripts,...manifest.content_scripts.flatMap(c=>c.js),'options.js','history.js','popup.js','matcher-worker.js'];
  for(const file of scripts)new vm.Script(fs.readFileSync(path.join(root,file),'utf8'),{filename:file});
  for(const file of [...Object.values(manifest.icons),manifest.options_ui.page,manifest.browser_action.default_popup,'ui.css'])assert.ok(fs.existsSync(path.join(root,file)),file);
});

test('literal domains accept origins and www but keep subdomain boundaries',()=>{
  for(const rule of ['youtube.com','WWW.YouTube.com','https://www.youtube.com/','http://youtube.com']){
    for(const host of ['youtube.com','www.youtube.com']){
      assert.equal(check({dangerDomains:rule},'https://'+host+'/watch?v=1').status,'matched');
      assert.equal(check({safeDomains:rule,badWords:'art'},'http://'+host,'art').status,'safe');
    }
    for(const host of ['m.youtube.com','notyoutube.com','www.youtube.com.evil.org'])
      assert.equal(check({dangerDomains:rule},'https://'+host).status,'safe');
  }
  for(const rule of ['https://user@site.org','http:///evil.org','foo.org:443','a.org/path','ftp://abc.org'])
    assert.equal(check({dangerDomains:rule}).status,'error');
});
test('search matches are decoded once, scoped to search routes and respect exclusions',()=>{
  const o={badWords:'urban art'};
  for(const url of ['https://www.google.com/search?q=Urban+art','https://bing.com/search?q=urban%20art','https://youtube.com/results?search_query=urban+art','https://duckduckgo.com/?q=urban+art'])
    assert.equal(check(o,url).status,'matched');
  for(const url of ['https://unrelated.test/search?q=urban+art','https://google.com/foo?q=urban+art','https://google.com/search?q=urban+article','https://google.com/search?q=urban%2520art'])
    assert.equal(check(o,url).status,'safe');
  assert.equal(check({...o,safeDomains:'google.com'},'https://www.google.com/search?q=urban+art').status,'safe');
});
test('a new visit to the same URL is removed and silent failures are reported',async()=>{
  const h=bg({badWords:'art',mode:'automatic'});
  await h.scan();h.revisit();
  assert.equal((await h.scan()).status,'removed');
  assert.deepEqual(h.calls.filter(x=>typeof x==='string'),[at,at]);
  h.revisit();h.stick();
  assert.equal((await h.scan()).status,'error');
});
test('preview and verified removal use different non-interactive borders',async()=>{
  const root={appendChild(node){this.node=node;}};
  let status='preview',message;
  const browser={runtime:{sendMessage:async r=>r.type==='settings'?DH.DEFAULTS:{status},onMessage:{addListener(fn){message=fn;}}},storage:{onChanged:{addListener(){}}}};
  const document={documentElement:root,title:'Demo',createElement:()=>({style:{},setAttribute(){},remove(){root.node=null;}})};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../content.js'),'utf8'),{DH,browser,location:{href:at},document,addEventListener(){}});
  await new Promise(setImmediate);
  assert.match(root.node.style.cssText,/dashed #ff0000/);
  assert.equal(document.title,'Demo');
  status='removed';message({type:'recheck'});await new Promise(setImmediate);
  assert.match(root.node.style.cssText,/solid #ff0000/);
  status='safe';message({type:'navigation'});await new Promise(setImmediate);
  assert.equal(root.node,null);
  assert.equal(document.title,'Demo');
});

function settingsPage(initial) {
  const fields={},local=store({[DH.KEY]:DH.normalize(initial)}),deleted=[];
  const node=()=>({
    style:{},dataset:{},children:[],events:{},append(...nodes){this.children.push(...nodes);},
    replaceChildren(){this.children=[];},addEventListener(name,fn){this.events[name]=fn;},
    showModal(){this.returnValue="confirm";this.events.close();}
  });
  const field=id=>fields[id]??={...node(),id,type:typeof DH.DEFAULTS[id]==='boolean'?'checkbox':'text'};
  const document={getElementById:field,createElement:node,documentElement:node(),addEventListener(){},
    querySelector:()=>field("main"),querySelectorAll:q=>q==="main section"?[field("rules")]:[]};
  const browser={storage:{local,onChanged:{addListener(){}}},history:{
    search:async()=>[{url:at,title:"art"},{url:"https://www.safe.org/",title:"art"},{url:"https://google.com/search?q=art",title:"Search"}],
    getVisits:async({url})=>deleted.includes(url)?[]:[{}],
    deleteUrl:async({url})=>deleted.push(url)
  }};
  class Worker {
    terminate(){}
    postMessage({options,items}){this.onmessage({data:items.map(item=>check(options,item.url,item.title))});}
  }
  const context=vm.createContext({browser,DH:{...DH,applyTheme:v=>DH.applyTheme(v,document),getSettings:()=>DH.getSettings(browser),saveSettings:v=>DH.saveSettings(v,browser)},
    DHMatcher:matcher,document,location:{hash:""},addEventListener(){},Worker,setTimeout,clearTimeout});
  for(const f of ["options.js","history.js"])vm.runInContext(fs.readFileSync(path.join(__dirname,"..",f),"utf8"),context);
  return {field,local,deleted};
}
test("autosave keeps valid rules, rejects invalid edits and persists theme",async()=>{
  const {field,local}=settingsPage({dangerDomains:"example.com"});
  await new Promise(setImmediate);
  field("theme").value="dark";
  await field("theme").events.change();
  assert.equal(local.values[DH.KEY].theme,"dark");
  field("dangerDomains").value="example.com/path";
  await field("dangerDomains").events.change();
  assert.equal(field("errors").hidden,false);
  assert.equal(local.values[DH.KEY].dangerDomains,"example.com");
});
test("past visits exclude safe sites and remove only selected URLs after confirmation",async()=>{
  for(const mode of ["preview","automatic"]){
    const {field,deleted}=settingsPage({mode,badWords:"art",safeDomains:"safe.org"});
    await new Promise(setImmediate);
    await field("scan").onclick();
    assert.equal(field("matches").children.length,2);
    const box=field("matches").children[0].children[0];
    assert.equal(box.disabled,mode==="preview");
    if(!box.disabled){box.checked=true;box.onchange();}
    await field("remove").onclick();
    assert.deepEqual(deleted,mode==="preview"?[]:[at]);
  }
});
