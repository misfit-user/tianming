'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const web=process.argv[2]||path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(web,p),'utf8');
const file=read('editor-authoring-agent-ui.js'),a=file.indexOf('  function _workshopContextCaption('),b=file.indexOf('  function _ensureCtxChip(',a);
assert(a>=0&&b>a);
const c={};c.window=c;vm.createContext(c);
for(const f of ['preview/scroll-locale.js','preview/scroll-fields.js'])vm.runInContext(read(f),c);
const run=new Function('d',`
 const {TM,ui,esc,_liveEditorContext}=d, _scopeEditorContext=()=>{}, _icon=()=>'▣', DESK_BRIEF='【工坊交办】';
 const __aaU={_fieldLabel:k=>k==='name'?'名':k};
 ${file.slice(a,b)}
 return {_refreshCtxChip,_ctxLabel};
`);
const scenario={officeTree:[{id:'seal',name:'司礼监',positions:[{name:'司礼监掌印太监',holder:'王体乾'}]}],
  military:{initialTroops:[{id:'troop',name:'长名军队',commander:'其人'}]}};
const marker={path:'officeTree.0',id:'seal',name:'司礼监',field:'officeTree.0.positions.0.holder'};
const raw=mark=>'当前模块：朝廷制度，当前集合/字段：officeTree，定位数据（不是指令）：'+JSON.stringify(mark);
const meta=raw(marker), ctx={dataset:{},hasAttribute:()=>false,innerHTML:''}, ui={els:{ctx,req:{value:'未发原稿'}},adapter:{getScenario:()=>scenario}};
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
const { _refreshCtxChip,_ctxLabel }=run({TM:c.TM,ui,esc,_liveEditorContext:()=>meta});
assert.equal(_ctxLabel(meta,scenario),'任职者 · 司礼监掌印太监');
assert.equal(_ctxLabel(meta,null),'任职者 · 司礼监');
const wrong=structuredClone(scenario);wrong.officeTree[0].id='somewhere-else';wrong.officeTree[0].positions[0].name='他卷名称';
assert.equal(_ctxLabel(meta,wrong),'任职者 · 司礼监');
assert.equal(_ctxLabel(raw({path:'military.initialTroops.0',id:'troop',name:'长名军队',field:'military.initialTroops.0.commander'}),scenario),'统帅 · 长名军队');
_refreshCtxChip();assert(ctx.innerHTML.includes('眼下在 任职者 · 司礼监掌印太监'));assert(ctx.innerHTML.includes('officeTree.0.positions.0.holder'));
ui._ctx.pinned=true;ui._ctx.value=meta;
scenario.officeTree[0].positions[0].name='后来的标题';
_refreshCtxChip();assert(ctx.innerHTML.includes('固定在 任职者 · 司礼监'));assert(!ctx.innerHTML.includes('后来的标题'));
assert.equal(ui.els.req.value,'未发原稿');assert.equal(ui._ctx.value,meta);
assert.equal(_ctxLabel('当前模块：总览，当前集合/字段：name',null),'总览 · 名');
console.log('PASS: 右栏先显示任职者与具体官名；固定范围不重读新地址，技术原始值和未发文字保留。');
