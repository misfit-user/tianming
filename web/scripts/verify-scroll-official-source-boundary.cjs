'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const web=process.argv[2]||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(web,'preview',f),'utf8');
const html=read('scenario-editor-reset-preview.html');
const group=/<template id="tm-official-sources">([\s\S]*?)<\/template>/.exec(html);
assert(group,'official payload URLs must be inert at startup');
const srcs=str=>Array.from(str.matchAll(/<script\s+src="([^"]+)"/g),x=>x[1]);
const tags=srcs(group[1]), eager=srcs(html.replace(group[0],''));
assert.equal(tags.length,4);
for(const url of tags)assert(!eager.includes(url),'payload URL cannot be eager: '+url);
assert(eager.some(x=>x.startsWith('scenario-editor-reset-data.js')),'the reset seed remains eager');
const records={'tianqi7-1627':'sc-tianqi7-1627','shaosong-jianyan-1127':'sc-jianyan1-1127-shaosong','tang840-840':'sc-tang840-840'};
const src=read('scroll-sources.js'),worker=read('scroll-archive-worker.js');
function fixture(protocol) {
  const appended=[],requested=[],finished=[];
  const ctx={URL,setTimeout,clearTimeout,location:{protocol}};
  ctx.window=ctx;ctx.TM={};const clean=url=>/(?:^|\/)([^\/]+)\.js(?:\?|$)/.exec(url)?.[1];
  ctx.document={baseURI:protocol+'//example.test/web/preview/',
    getElementById:()=>({content:{querySelectorAll:()=>tags.map(u=>({getAttribute:()=>u}))}}),
    createElement:()=>({remove(){}}),head:{append(tag) {
      appended.push(tag.src);const id=records[clean(tag.src)];
      queueMicrotask(()=>{(ctx.TMOfficialScenarioBuiltins||={})[id]={id,name:'小夹具',marker:5};tag.onload()});
    }}};
  ctx.Worker=class {
    terminate(){finished.push(true);}
    postMessage(data) {
      requested.push(data);
      const c={};c.self=c;
      c.importScripts=url=>{
        const id=records[clean(url)]; if(id)(c.TMOfficialScenarioBuiltins||={})[id]={id,name:'小夹具',marker:7};
      };
      c.postMessage=data=>queueMicrotask(()=>this.onmessage({data}));
      c.close=()=>{};
      vm.runInNewContext(worker,c);c.onmessage({data});
    }
  };
  vm.runInNewContext(src,ctx);
  return {ctx,appended,requested,finished,api:ctx.TM.ScrollSources};
}
(async()=>{
  const web=fixture('https:');
  assert.equal(web.appended.length,0);assert.equal(web.requested.length,0);
  assert(web.api.has('shaosong'));assert.equal(web.api.officialKey(records['tang840-840']),'tang840');
  const book=await web.api.withSource('shaosong',(value,worker)=>{assert(worker);return value});
  assert.equal(book.id,records['shaosong-jianyan-1127']);assert.equal(book.marker,7);
  assert.equal(web.requested.length,1);assert.equal(web.requested[0].key,'shaosong');
  assert.equal(web.appended.length,0);assert.equal(web.finished.length,1);assert.equal(web.ctx.TMOfficialScenarioBuiltins,undefined);
  assert.equal(web.api.provenance('shaosong','marker'),true);assert.equal(web.api.provenance('tang840','marker'),undefined);
  const cancel=new AbortController();cancel.abort();
  await assert.rejects(web.api.withSource('tang840',()=>assert.fail('cancel cannot install'),cancel.signal),{code:'project-cancelled'});
  assert.equal(web.requested.length,1);assert.equal(web.finished.length,2);
  await assert.rejects(web.api.withSource('../unlisted',()=>assert.fail('unknown cannot install')));
  assert.equal(web.appended.length,0);
  const desktop=fixture('file:');
  const local=await desktop.api.withSource('tianqi7',(value,worker)=>{ assert.equal(worker,undefined);return value });
  assert.equal(local.id,records['tianqi7-1627']);
  assert.equal(desktop.requested.length,0);assert.equal(desktop.appended.length,1);
  assert(!desktop.ctx.TMOfficialScenarioBuiltins[local.id]);
  console.log('PASS: 真实惰性入口模板、现有按需 Worker 与 file: 回退通过；零个真实官方脚本执行。');
})().catch(e=>{console.error(e);process.exitCode=1});
