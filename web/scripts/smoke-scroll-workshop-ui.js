#!/usr/bin/env node
// 真标题分派、游戏指定卷构造器、著卷 Shadow DOM 事件与生成标记的离线回归。
// 这里只模拟浏览器控件及其事件，不能替代浏览器排版、焦点实际越界、截图及真机验收。
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const web=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(web,f),'utf8');
let passed=0;
// 正式入口顺序和离线宿主共用依赖清单，避免页面已加载而回归脚本漏载。
const modules=[
  'scroll-locale.js','scroll-fields.js','scroll-links.js','scroll-document.js','scroll-records.js','scroll-map.js',
  'scroll-picker.js','scroll-writing.js','scroll-legend.js','scroll-rules.js','scroll-office.js','scroll-changes.js',
  'scroll-check.js','scroll-enroll.js','scroll-adviser.js','scroll-agent-review.js','scroll-agent-dock.js',
  'scroll-handoff.js','scroll-workshop.js'
];
const ok=(value,label)=>{assert.ok(value,label);passed++;};
function titleEntry(){
  // 在离线场景替身中真的创建菜单，检查点击、演示门槛及转场忙态，不绑定源码字面量。
  function menu(demo) {
    const location={href:''}, entries=new Map();
    function h(tag,...args) {
      if (tag.startsWith('button') && args[1]?.label) entries.set(args[1].label,args[0].onclick);
      return {label:args[0],append(){},replaceChildren(){},classList:{add(){},remove(){}}};
    }
    const ctx={location,h,demoBuild:()=>demo,fullscreenSupported:()=>false,
      openSaves({onLoaded}){onLoaded(null);},TITLE_TO_DESK:[{pos:[],look:[],fov:0}]};
    // 仅替换 ES module 的 import/export 边界，按钮的创建和处理逻辑原样运行。
    const moduleBody=read('ui/screens/title.js').replace(/^import .*;$/gm,'').replace(/^export /gm,'');
    vm.runInNewContext(moduleBody,ctx);
    ctx.createTitle({root:h('div'),study:{onFrame(){},flyTo:()=>new Promise(()=>{})},
      game:{config:{canQuit:()=>false},scenarios:()=>[]}});
    return {location,entries};
  }
  const {location,entries}=menu(false);
  entries.get('著卷')();
  ok(location.href==='preview/scenario-editor-reset-preview.html?tmWorkshop=scroll&from=title','实际著卷按钮进入工坊');
  location.href='';entries.get('續卷')();entries.get('著卷')();ok(!location.href,'忙时不跳转');
  const demo=menu(true).entries;
  ok(!demo.has('著卷')&&demo.has('開卷'),'演示版保留门槛');
  const markup=read('preview/scenario-editor-reset-preview.html');
  const tags=[...markup.matchAll(/<script src="([^"?]+)(?:\?[^"]*)?"/g)].map(x=>x[1]);
  const scripts=['scenario-editor-reset-app.js','../editor-authoring-agent.js','../tm-map-locations.js','scroll-drafts.js',...modules];
  ok(scripts.every((name,i)=>tags.includes(name)&&(!i||tags.indexOf(name)>tags.indexOf(scripts[i-1]))),'宿主、国师与书卷脚本装载顺序');
  ok([...scripts,'scroll-workshop.css','img/scroll-figures.webp','img/scroll-palace.webp'].every(f=>fs.existsSync(path.resolve(web,'preview',f))),'本地资源齐全');
}
function runtimeEntry(){
  const src=read('tm-office-editor.js');
  const key='tm.scenarioEditorReset.previewDraft.v1';
  const existing={id:'同一卷 &', name:'无主旧稿',events:{historical:[{name:'史事'}]},factions:[],unknown:{notes:[42]}};
  const store=new Map([[key,'独立创作草稿']]);
  const p={characters:[{name:'自己的',sid:existing.id},{name:'其他卷',sid:'other'}],officeTree:[{name:'他卷官制'}],factions:[{sid:existing.id}]};
  const before=JSON.stringify({existing,p});
  const ctx={P:p,findScenarioById:id=>id===existing.id?existing:null,location:{href:''},
    localStorage:{setItem:(k,v)=>store.set(k,v)},toast(){}};
  ctx.window=ctx;
  ctx._dbg=()=>{};ctx.document={readyState:'loading',addEventListener(){}};
  vm.runInNewContext(src,ctx);
  ctx.openScenarioResetEditor(existing.id);
  const payload=JSON.parse(store.get(key+'.runtime')),s=payload.scenario;
  ok(store.get(key)==='独立创作草稿','标题草稿不被游戏入口覆盖');
  ok(ctx.location.href.endsWith('&scnId='+encodeURIComponent(existing.id))&&ctx.location.href.includes('tmWorkshop=scroll'),'运行时 ID 完整转义');
  ok(payload.documentOrigin.key===existing.id&&!payload.dirty,'真实来源且不冒充脏稿');
  ok(s.characters.length===1&&s.characters[0].name==='自己的'&&!s.officeTree&&!s.factions.length,'仅补此卷缺失且 sid 匹配的集合，保留空数组');
  ok(s.events.historical[0].name==='史事'&&s.unknown.notes[0]===42,'分组和扩展保留');
  ok(JSON.stringify({existing,p})===before,'活动数据只读');
  const old=store.get(key+'.runtime');
  ok(ctx.openScenarioResetEditor('absent')===null&&store.get(key+'.runtime')===old,'找不到卷不写入');
}
const listeners={},nodes=new Map(),controls=[];
let shadow,host,ready;
class NodeStub {
  constructor(id=''){this.id=id;this.dataset={};this.value='';this.selectedOptions=[];this.textContent='';this.attr={};this.style={setProperty(){},removeProperty(){}};this.classList={toggle(){},add(){},remove(){},contains(){return false;}};this.validity={badInput:false};}
  addEventListener(k,f){(this.events??={})[k]=f;}
  prepend(n){this.firstChild=n;}
  append(n){if(n.id==='tm-scroll-editor')host=n;if(n.rel==='stylesheet')n.onload?.();}
  get ownerDocument(){return global.document;}
  appendChild(n){this.lastChild=n;this.append(n);return n;}
  attachShadow(){shadow=new NodeStub();return shadow;}
  focus(){shadow.activeElement=this;}
  scrollIntoView(){} remove(){} insertAdjacentHTML(){} before(){}
  matches(s){return s.includes('input')&&!!this.dataset.path;}
  closest(q){return q==='[data-act]'&&this.dataset.act?this:null;}
  getAttribute(k){return this.attr[k]??null;}
  hasAttribute(k){return k in this.attr;}
  setAttribute(k,v){this.attr[k]=v;}
  removeAttribute(k){delete this.attr[k];}
  contains(n){return n===this;}
  checkValidity(){return true;}
  replaceChildren(){this.innerHTML='';}
  querySelector(q){return node(q);}
  querySelectorAll(q){return q==='[data-path]'?controls:[];}
  showModal(){this.open=true;}
  close(){this.open=false;}
  get innerHTML(){return this.markup||'';}
  set innerHTML(html){
    this.markup=html;
    if(this.id==='work'){
      controls.length=0;
      for(const match of html.matchAll(/<(input|select|textarea)\s+data-path="([^"]+)"/g)){
        const n=new NodeStub();n.tagName=match[1].toUpperCase();n.dataset.path=match[2];controls.push(n);
      }
    }
    if(this.id==='adviser'){
      const target=html.match(/<option selected\s+value="([^"]+)">([^<]*)<\/option>/);
      node('#target').value=target?.[1]||'';
      node('#target').selectedOptions=target?[{textContent:target[2]}]:[];
    }
  }
}
function node(q){
  if(!nodes.has(q))nodes.set(q,new NodeStub(q.replace(/^#/,'')));
  return nodes.get(q);
}
function emit(type,target){shadow.events[type]({target,stopPropagation(){}});}
function click(act){const n=new NodeStub();n.dataset.act=act;emit('click',n);}
function key(key,extra={}){listeners.keydown({key,...extra,preventDefault(){},stopImmediatePropagation(){}});}
const tick=()=>new Promise(r=>setImmediate(r));
async function ui(){
  global.window=global;
  global.innerWidth=1440;
  global.HTMLElement=NodeStub;
  global.location={protocol:'file:',search:'?tmWorkshop=scroll&from=title'};
  global.requestAnimationFrame=f=>setImmediate(f);
  global.addEventListener=(name,cb)=>{listeners[name]=cb;};
  global.fetch=()=>{throw Error('联网请求不允许');};
  const store=new Map();
  global.localStorage={setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k),removeItem:k=>store.delete(k)};
  global.document={
    readyState:'loading',head:new NodeStub(),body:new NodeStub(),documentElement:new NodeStub(),querySelector(){return null;},getElementById(){return null;},
    dispatchEvent(event){if(event.type==='tm-scroll-professional')this.professionalRequested=true;},
    addEventListener(k,f){if(k==='DOMContentLoaded')ready=f;},createElement(){return new NodeStub();}
  };
  for(const f of ['tm-file-export.js','map-editor-to-game.js','tm-start-contracts.js','tm-start-compiler.js','tm-project-assets.js',
    'preview/scenario-editor-reset-app.js','tm-agent-kernel.js','tm-ai-request-options.js','editor-authoring-agent-provider.js',
    'editor-authoring-agent.js',...modules.map(f=>'preview/'+f)])require(path.join(web,f));
  const app=global.TM_SCENARIO_EDITOR_RESET_APP, row=()=>app.state.scenario.characters[0];
  const s={id:'A',name:'隔离案卷',characters:[{name:'甲',bio:'<原文>',age:31},{name:'乙',bio:'另一人'}],factions:[{name:'宋'}],
    officeTree:[{name:'官署',positions:[{name:'使'}]}],cities:[{name:'城'}],gameSettings:{startDay:1},guoku:{initialMoney:11},
    military:{initialTroops:[{name:'部',soldiers:10}]},events:{historical:[{name:'史'}]},rules:{base:'初始'},variables:{base:[{name:'数',initial:10}]},
    map:{width:50,height:50,regions:[{id:'x',name:'甲州',terrain:'山',polygon:[[1,1],[30,5],[12,45]]}]}};
  app.openScrollDocument(s,{kind:'import',label:'隔离案卷'});
  document.body.dataset.scenarioEditorResetApp='ready';ready();await tick();
  ok(!host.hidden&&node('#sheet').dataset.ready==='true','书卷激活且已就绪');
  for(let i=0;i<9;i++){
    key(String(i+1),{altKey:true});
    const readFirst=([1,2,3,4,5,6,7,8].includes(i)||i===0&&node('#work').innerHTML.includes('studioBook'));
    ok(app.state.selectedModuleId===TM.ScrollFields.groupIds[i]&&node('#work').innerHTML.includes('专业编辑')&&
      (readFirst?node('#work').innerHTML.includes('studioBook')&&!controls.length:controls.length),'Alt+'+(i+1)+' 实际章节及默认视图');
    if(readFirst){
      click('studyEdit');
      ok(controls.length>0,'明确打开原表单');
      click('studyBack');
      ok(!controls.length,'返回读页无表单焦点');
    }
  }
  key('2',{altKey:true});
  ok(node('#work').innerHTML.includes('&lt;原文&gt;')&&!node('#work').innerHTML.includes('<原文>'),'正文转义');
  const sidebar=node('#chapters'),rail=node('#r11NavRail'),toggle=node('#bar [data-act="navToggle"]');
  ok(node('#sheet').dataset.tmLayout==='desktop','工坊使用同一桌面结构');
  click('navToggle');ok(sidebar.inert&&!rail.hidden&&toggle.getAttribute('aria-expanded')==='false','收起卷目并隔离已隐藏栏目');
  click('showNav');ok(!sidebar.inert&&rail.hidden&&toggle.getAttribute('aria-expanded')==='true','展开可用卷目');
  click('showList');ok(shadow.activeElement===node('#catalog input[type=search]'),'名册聚焦查找，不弹出竖版抽屉');
  click('pick:0');click('studyEdit');
  const age=controls.find(n=>n.dataset.path==='characters.0.age');
  age.focus();age.value='55';emit('input',age);key('Escape');
  ok(age.value==='31'&&row().age===31,'Esc 取消未提交值');
  age.value='32';emit('input',age);emit('change',age);ok(row().age===32,'输入提交');
  node('#work').focus();key('z',{ctrlKey:true});ok(row().age===31,'Ctrl+Z');
  key('y',{ctrlKey:true});ok(row().age===32,'Ctrl+Y');
  key('k',{ctrlKey:true});ok(node('#modal').innerHTML.includes('卷内查找'),'Ctrl+K');click('close');
  click('showAI');click('agentBack');
  ok(shadow.activeElement===node('#instructions')&&!node('#work').inert&&node('#adviser').innerHTML.includes('自拟替换全文'),'国师可用且同卷编辑不中断');
  node('#compose').value='自拟全文';emit('input',node('#compose'));
  click('pick:1');ok(!node('#adviser').innerHTML.includes('自拟全文'),'待写文本按字段隔离');
  click('pick:0');ok(node('#adviser').innerHTML.includes('自拟全文'),'切回保留自拟文本');
  click('propose');ok(row().bio==='<原文>'&&['自拟全文','data-act="adopt"','data-act="reject"'].every(t=>node('#adviser').innerHTML.includes(t)),'自拟先审后写');
  click('reject');ok(row().bio==='<原文>'&&node('#adviser').innerHTML.includes('已退回'),'退回不写');
  let sent=0;
  TM.AuthoringAgent.loadEditorApiConfig=()=>({url:'https://api.invalid/v1?private=not-visible',key:'mock-only',model:'离线替身'});
  TM.AuthoringAgent.callWithTools=async (messages,tools)=>{
    sent++;
    ok(tools.length===1&&tools[0].name==='proposeText'&&messages[0].text.includes('小传')&&!messages[0].text.includes('另一人'),'只有选中字段');
    return {toolCalls:[{name:'proposeText',input:{text:'国师候选'}}]};
  };
  click('adviserTab:task');
  ok(node('#adviser').innerHTML.includes('value="field"'),'桌面交办保留只拟当前字段选项');
  node('#gsMode').value='field';emit('change',node('#gsMode'));
  node('#instructions').value='润色';emit('input',node('#instructions'));
  const strip=node('#gsRun').innerHTML;
  ok(sent===0&&strip.includes('data-act="sendModel"')&&strip.includes('确认发送')&&strip.includes('api.invalid')&&!strip.includes('not-visible'),'模型确认前不发送，地址去参数');
  ok(strip.includes('&lt;原文&gt;')&&!strip.includes('另一人')&&!strip.includes('mock-only'),'发送前只披露选中原文，不显示密钥');
  click('sendModel');
  for(let i=0;i<6;i++)await tick();
  ok(sent===1&&row().bio==='<原文>'&&node('#adviser').innerHTML.includes('国师候选'),'模型返回不自动写入');
  click('adopt');ok(row().bio==='国师候选'&&app.state.scenario.characters[1].bio==='另一人','显式采纳只改选中字段');
  // Canvas actions run in the full Chromium suite. Here exercise the real shared
  // application write channel and verify that the single-button entry opens it.
  TM.ScrollAtlasModel=require(path.join(web,'preview/scroll-atlas-model.js'));
  let atlasHost=null,openCount=0;
  TM.ScrollAtlas={create:host=>{atlasHost=host;return {active:()=>false,dirty:()=>false,open(){openCount++;}};}};
  click('map');
  ok(openCount===1&&atlasHost.app===app&&!node('#modal').open,'同一宿主的舆图直接打开，不再中转旧地图弹窗');
  const lease=atlasHost.adapter.captureLease();
  app.applyMapPatch(null,{scrollAtlas:{kind:'cell',id:'x',values:{name:'甲县'},lease}});
  ok(app.state.scenario.map.regions[0].name==='甲县','舆图写入当前卷');
  assert.throws(()=>app.applyMapPatch(null,{scrollAtlas:{kind:'cell',id:'x',values:{name:'误写'},lease}}),/变化/);
  atlasHost.history('undo');ok(app.state.scenario.map.regions[0].name==='甲州','舆图共享撤销、拒绝过期写入');
  atlasHost.history('redo');ok(app.state.scenario.map.regions[0].name==='甲县','舆图共享重做');
  click('check');ok(node('#modal').innerHTML.includes('校验剧本'),'校验入口');click('close');
  click('showNav');ok(!node('#work').inert,'桌面不锁定背景');
  let at;
  app.revealPath=p=>{at=p;};
  click('classic');ok(document.professionalRequested&&host.hidden&&at&&row().bio==='国师候选','回到旧表单时仍是同一卷');
}
(async()=>{titleEntry();runtimeEntry();await ui();console.log('PASS 著卷 / 指定卷 / 离线交互 / 桌面卷目与同卷国师',passed,'断言；不代表浏览器视觉或实机验收');})()
  .catch(e=>{console.error(e);process.exitCode=1;});
