'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const web=process.argv[2]||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(web,'preview',f),'utf8');
const a=read('scenario-editor-reset-app.js'), w=read('scroll-workshop.js'), h=read('scenario-editor-reset-preview.html');
const cut=(s,start,end)=>{
  const startAt=s.indexOf(start),stop=s.indexOf(end,startAt);
  assert(startAt>=0&&stop>startAt);return s.slice(startAt,stop);
};
const tags=[.../<template id="tm-official-sources">([\s\S]*?)<\/template>/.exec(h)[1].matchAll(/<script src="([^"]+)"/g)].map(x=>x[1]);
const id='sc-jianyan1-1127-shaosong', pending=[], noExternal=[];
const c={URL,setTimeout,clearTimeout,location:{protocol:'https:'}};
c.window=c;
c.document={baseURI:'https://local.test/web/preview/',getElementById:()=>({content:{querySelectorAll:()=>tags.map(url=>({getAttribute:()=>url}))}}),
  createElement:()=>{noExternal.push(true);throw Error('unexpected script fallback');}};
c.Worker=class {
  postMessage(data){const job={data,reply:source=>this.onmessage({data:{source}}),stopped:false};this.job=job;pending.push(job)}
  terminate(){if(this.job)this.job.stopped=true;}
};
vm.runInNewContext(read('scroll-sources.js'),c);
const appCode=cut(a,'  function checkScrollAction(', '  async function confirmedBody(')+
  cut(a,'  function applyLoadedOfficialScenario(', '  function buildStarterScenario(')+
  cut(a,'  function openScrollDocument(', '  // The baked blueprint');
const boot=new Function('ctx',`
  const {global,state,calls}=ctx, DATA={source:'preserved'};
  const scrollView=true,clone=structuredClone,detachScenario=clone,copyScenarioNode=clone;
  const findOfficialScenario=k=>k==='shaosong'?{id:k,title:'绍宋',filename:'原绍宋.json'}:null;
  let editorOpenSequence=0,idbDraftCache=null;
  const captureDocumentLease=()=>ctx.doc, isDocumentLeaseCurrent=l=>l===ctx.doc;
  const beginEditorDocument=()=>{ctx.doc++;calls.push('begin')},setStatus=x=>calls.push(x);
  const validateImportedScenario=s=>({ok:s?.valid===true});
  const buildStarterScenario=()=>({id:'closed',factions:[],characters:[]});
  const readProjectLibrary=()=>[],readStoredDraft=()=>null,resetEditTimeline=()=>{},renderAll=()=>{};
  const firstAgentEditableField=x=>x[0],isAgentEditableFieldKey=Boolean,findModule=()=>state.modules[0],absorbOrphanScenarioKeys=()=>{};
  const pushHistoryLog=(...args)=>calls.push(args),writeStoredDraft=()=>calls.push('persist');
  ${appCode}
  return {loadOfficialScenario,closeScrollDocument,loadScenario};
`);
const protect=new Function('shouldPrompt',`
  const modal={childNodes:[],querySelector:()=>null},root={},agentDesk={busy:()=>false}, state={dirty:true};
  const hasDraft=()=>shouldPrompt, docketTitle=()=>'当前稿', sideDraft=()=>true, origin=()=>'自制稿';
  const E=s=>s,btn=()=>'',dialog=()=>{},titledDraft=()=>false;
  let importTicket,replacement,saveProblem,changedControl;
  ${cut(w,'  function replace(action,','  // 只允许撤销尚未提交的操作')}
  return {replace,authorConfirm:()=>replacement.action()};
`);
const ctx={state:{modules:[{id:'s',topLevelKeys:['name']}],history:[],dirty:false},global:c,calls:[],doc:0};
const engine=boot(ctx);
const body=(idValue,edition)=>({id:idValue,edition,valid:true,map:{regions:[]},mapData:{regions:[]}});
(async()=>{
  engine.loadScenario(undefined,undefined,true);
  assert.equal(ctx.state.documentOrigin.kind,'closed');
  assert.equal(pending.length,0);
  // Dirty case: merely pressing open must not start reading until existing dialog grants it.
  const gate=protect(true), abort=new AbortController();
  gate.replace(()=>engine.loadOfficialScenario('shaosong',{signal:abort.signal}));
  assert.equal(pending.length,0);
  const cancelled=gate.authorConfirm();await Promise.resolve();
  assert.equal(pending.length,1);assert.equal(pending[0].data.key,'shaosong');
  const original=JSON.stringify(ctx.state);
  abort.abort();await assert.rejects(cancelled,{code:'project-cancelled'});
  assert.equal(JSON.stringify(ctx.state),original);
  const wrong=engine.loadOfficialScenario('shaosong');await Promise.resolve();
  pending[1].reply(body('some-other-official','new'));
  await assert.rejects(wrong,{code:'official-worker-failed'});
  assert.equal(JSON.stringify(ctx.state),original);
  const good=engine.loadOfficialScenario('shaosong');await Promise.resolve();
  pending[2].reply(body(id,'wanted'));
  assert.equal((await good).edition,'wanted');assert.equal(ctx.state.documentOrigin.kind,'official');
  assert.equal(ctx.state.documentOrigin.label,'原绍宋.json');
  engine.closeScrollDocument();assert.equal(ctx.state.documentOrigin.kind,'closed');
  // Deliberate diagnosis: query version is carried, but a same-ID response has
  // no digest/version field checked by the existing Worker protocol.
  const sameIdOld=engine.loadOfficialScenario('shaosong');await Promise.resolve();
  assert.match(pending[3].data.version,/^\?v=/);
  pending[3].reply(body(id,'old'));
  assert.equal((await sameIdOld).edition,'old',
    'known baseline finding: same-ID stale body currently is not rejected; when fixed, update this diagnostic');
  assert.equal(noExternal.length,0);
  console.log('PASS existing boundary: empty shelf, explicit confirmation, one requested key, cancel, mismatched ID, success, close. KNOWN GAP: same-ID different edition accepted.');
})().catch(e=>{console.error(e);process.exitCode=1});
