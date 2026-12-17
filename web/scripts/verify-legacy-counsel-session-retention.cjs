'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const web=process.argv[2]||path.resolve(__dirname,'..');
const src=fs.readFileSync(path.join(web,'editor-authoring-agent-ui.js'),'utf8');
function cut(a,b){const i=src.indexOf(a),j=src.indexOf(b,i);assert(i>=0&&j>i);return src.slice(i,j)}
const boot=new Function('h',`
 const {_WS,ui,localStorage,setStatus,_wsSchedule,_renderConversation,_wsDetail}=h;
 const SESS_BODY='legacy-body:',SESS_BODY_KEEP=10,SESS_FRESH_MS=999999;
 const AA={_compactOldToolResults(){}}, _rawReq=String, _fileKey=()=> '卷', _fileLabel=()=> '本卷';
 const _wsCopy=structuredClone, _runSummaryOf=()=>'', _ownerCurrent=()=>true, _captureOwner=()=>({}),
  _notifyComposerTelemetry=()=>{}, _sessIndex=()=>h.index, _sessIndexSave=items=>{h.index=items},
  _sessBody=id=>JSON.parse(localStorage.getItem(SESS_BODY+id)||'null'), _sessPtrSet=()=>{},
  _sessPtr=()=>({fileKey:'卷',sessId:ui._sessId}), _autoTitle=()=>h.aux++, _migrateLegacyThread=()=>{},
  _resetComposerTelemetry=()=>{},_clearDraft=()=>{}, resetResults=()=>{},_syncEmpty=()=>{};
 ${cut('  function _evictSessBodies(', '  // 先写新、后删旧')}
 ${cut('  function _legacyBodyLimit(', '  // 把会话正文回放')}
 ${cut('  function _maybeRestoreLegacyThread(', '  // 跨剧本切换后刷新')}
 ${cut('  function switchSession(id)', '  function deleteSession(id)')}
 return {_saveSession,_maybeRestoreLegacyThread,switchSession};
`);
function harness(modern){
 const h={index:[],ui:{ els:{log:{},panel:{hasAttribute:()=>false}}, _workSession:modern?{}:null}, logs:[], aux:0};
 const keys=new Map();let quota=false;h.quota=v=>quota=v;
 h.localStorage={get length(){return keys.size},key:i=>[...keys.keys()][i],getItem:k=>keys.get(k)||null,
   removeItem:k=>keys.delete(k),setItem:(k,v)=>{if(quota)throw Error('quota');keys.set(k,v)}};
 h.setStatus=x=>h.logs.push(x);h._renderConversation=(conv)=>h.logs.push(conv[0].text);
 h._wsDetail=(_log,title,text)=>h.logs.push(title+' '+text);
 h._WS=modern?{}:null;h._wsSchedule=()=>h.scheduled=true;
 h.api=boot(h);return h;
}
const small={conversation:[{role:'user',text:'原文字一'},{role:'assistant',text:'上次回复'}],todos:[{status:'pending',content:'核图'}]};
const giant={conversation:[{role:'user',text:'a'.repeat(910000)}],todos:[{status:'completed',content:'尚未保存的最新进度'}]};
const h=harness(false);
h.api._saveSession(small,'旧请求','编辑');
const id=h.ui._sessId,key='legacy-body:'+id;
const prior=h.localStorage.getItem(key);
assert(prior);assert.equal(h.index[0].msgs,2);
h.api._saveSession(giant,'后续','编辑');
assert.equal(h.localStorage.getItem(key),prior);
assert.equal(h.index[0].bodyLag,'previous');assert.equal(h.index[0].msgs,2);
assert.match(h.logs.at(-1),/未能保存本轮/);
assert.equal(h.api._maybeRestoreLegacyThread(),false);
delete h.ui.conversation;
h.api.switchSession(id);assert.equal(h.ui.conversation,null);assert.equal(h.ui._restoredTodos,null);
assert(h.logs.some(v=>typeof v==='string'&&v.includes('上次保存的任务进度')&&v.includes('核图')));
assert(!h.logs.some(v=>typeof v==='string'&&v.includes('尚未保存的最新进度')));
const hq=harness(false);hq.api._saveSession(small,'旧请求','编辑');
const qkey='legacy-body:'+hq.ui._sessId,previous=hq.localStorage.getItem(qkey);
hq.quota(true);hq.api._saveSession({conversation:[{role:'user',text:'额度满'}]},'后续','编辑');
assert.equal(hq.localStorage.getItem(qkey),previous);assert.equal(hq.index[0].bodyLag,'previous');
hq.quota(false);hq.api._saveSession(small,'可以继续保存','编辑');assert.equal(hq.index[0].bodyLag,undefined);
const h0=harness(false);h0.api._saveSession(giant,'首轮','编辑');
assert.equal(h0.index[0].bodyLag,'missing');assert.equal(h0.index[0].msgs,0);
assert(!h0.localStorage.getItem('legacy-body:'+h0.ui._sessId));assert.equal(h0.aux,0);
const live=harness(true);live.api._saveSession(small,'当前档','编辑');
assert(live.scheduled);assert.equal(live.index.length,0);assert.equal(live.ui._workSession.context,small.conversation);
console.log('PASS: 旧会话正文与已保存任务保留、标注未保存、不自动续接；现代归档分支不变。');
