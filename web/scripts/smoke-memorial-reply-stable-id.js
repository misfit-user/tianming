#!/usr/bin/env node
// smoke-memorial-reply-stable-id.js — 奏疏批复卡死修复回归
//   bug: genMemorialsAI 异步 `GM.memorials = localMems` 整组替换数组后·按钮里旧数字下标错位·
//        _approveMemorial(idx) 取 GM.memorials[idx]=undefined → if(!m)return 静默·点批复无反应。
//   fix: 按钮改传稳定 id·_memResolve 按 id 解析(回退数字下标)·数组重排/替换后仍命中正确奏疏。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const {createHash}=require('node:crypto');
const ROOT = path.resolve(__dirname, '..');
let A = 0;
function assert(c, m) { if (!c) throw new Error('FAIL: ' + m); A++; console.log('  ✓ ' + m); }

const dom = {};
let _uid = 0;
const ctx = {
  console, Math, JSON, RegExp, Array, Object, String, Number, Boolean, TextEncoder, parseInt, parseFloat, isNaN, isFinite, Date,
  GM: { turn: 5, memorials: [] },
  P: { conf: {} },
  _$: (id) => dom[id] || null,
  uid: () => 'id_' + (++_uid),
  toast: () => {},
  renderMemorials: () => {},
  escHtml: (s) => String(s == null ? '' : s),
  findCharByName: () => null,
  _memMarkIllegalPresenter: () => false,
  _isSameLocation: (a, b) => a === b,
  getRankLevel: () => 9,
  document: { getElementById: (id) => dom[id] || null, createElement: () => ({ style: {}, appendChild() {}, remove() {} }), body: { appendChild() {} } }
};
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'tm-memorials.js'), 'utf8'), ctx, { filename: 'tm-memorials.js' });

console.log('smoke-memorial-reply-stable-id');
const G = ctx.GM;
function mk(id, from) { return { id, from: from || ('臣' + id), title: '', type: '政务', subtype: '题本', content: from + '奏报', status: 'pending', turn: 5, reply: '' }; }

assert(typeof ctx._memResolve === 'function', '_memResolve 已定义');

// ── ① _memResolve 按 id 命中·与位置无关 ──
G.memorials = [mk('a'), mk('b'), mk('c')];
assert(ctx._memResolve('b') === G.memorials[1], '① id 命中正确奏疏');
assert(ctx._memResolve(0) === G.memorials[0], '① 数字下标回退仍可用(兼容)');
assert(ctx._memResolve('zzz') === null, '① 未知 id → null(不抛)');

// ── ② 核心: 数组被异步整组替换/重排后·按 id 批复仍命中正确奏疏(原 bug 场景) ──
G.memorials = [mk('a'), mk('b'), mk('c')];
const B = G.memorials[1];                 // 渲染时 B 在下标 1·按钮 onclick=_approveMemorial('b')
dom['mem-reply-b'] = { value: '准卿所奏' };
// 模拟 genMemorialsAI: GM.memorials = localMems(全新数组·B 挪到下标 0·A/C 丢弃·X 新增)
G.memorials = [B, mk('x')];
assert(G.memorials[1] !== B, '② 替换后旧下标1已不指向B(旧数字下标会错位)');
ctx._approveMemorial('b');                // 走稳定 id
assert(B.status === 'approved' && B.reply === '准卿所奏', '② 数组替换后·按 id 批复仍命中 B 并落「准奏」');

// ── ③ 驳回/批示/留中 同样按 id 命中 ──
G.memorials = [mk('p'), mk('q'), mk('r')];
const Q = G.memorials[1];
dom['mem-reply-q'] = { value: '所奏不准' };
G.memorials = [mk('y'), mk('z'), Q];      // Q 移到下标 2
ctx._rejectMemorial('q');
assert(Q.status === 'rejected', '③ 驳回按 id 命中');

const R2 = mk('s'); G.memorials = [R2];
dom['mem-reply-s'] = { value: '准其半·驳其半' };
ctx._annotateMemorial('s');
assert(R2.status === 'annotated' && R2.reply === '准其半·驳其半', '③ 批示意见按 id 命中');

ctx._holdMemorial('s');
assert(R2.status === 'pending_review', '③ 留中按 id 命中');

// ── ④ 奏疏已被替换移除(genMemorialsAI 换了全新批次)→ 批复优雅 no-op·不抛 ──
G.memorials = [mk('new1'), mk('new2')];
let threw = false;
try { ctx._approveMemorial('gone'); } catch (e) { threw = true; }
assert(!threw, '④ 对已移除奏疏批复不抛错(优雅 no-op·待重渲清理)');

// A named opening document is material for the actual current recipient only;
// the label does not stage a decision, discover another person's item, or mark read.
ctx.TM.Referee={Writes:{}};
for(const f of ['tm-office-holder-state.js','tm-seat.js','tm-political-actions.js','tm-referee-pending.js']){
 vm.runInContext(fs.readFileSync(path.join(ROOT,f),'utf8'),ctx,{filename:f});
}
const draft={id:'initial-petition',turn:1,to:'在位者',from:'本朝具名呈者',title:'合成首折',content:'合成首折正文',status:'pending'};
const named={id:'head',name:'在位者',factionId:'court',faction:'朝廷',isPlayer:true,alive:true};
const sender={id:'author',name:draft.from,factionId:'court',faction:'朝廷',alive:true};
const other={id:'other',name:'另一任者',factionId:'court',faction:'朝廷',alive:true};
const faction={id:'court',name:'朝廷',isPlayer:true,leaderId:named.id,leader:named.name};
const scene={id:'sc-fixed-test',memorials:[draft]};
const m={...draft,_sid:scene.id};
Object.assign(G,{running:true,turn:1,sid:scene.id,_campaignId:"draft-campaign",_timelineId:"tml_draft_line",playerCharacterId:named.id,playerInfo:{characterId:named.id,factionId:faction.id},
 chars:[named,sender,other],facs:[faction],memorials:[m]});
ctx.P.scenarios=[scene];
const subs=new Map();
ctx.bus={on(e,fn){if(!subs.has(e))subs.set(e,[]);subs.get(e).push(fn);},emit(e){for(const fn of subs.get(e)||[])fn();}};
ctx.select={perspective(as){return {previewing:!!as};}};
const source=fs.readFileSync(path.join(ROOT,'ui/adapter/game.js'),'utf8').split('export const game =')[0].replace(/^import .*$/gm,'');
const app=vm.runInContext('(()=>{'+source+'\nreturn {docket,setViewAs,act};})()',ctx,{filename:'actual-ui-game-adapter'});
const proof=()=>app.docket.namedOpeningOriginal(draft.id);
const original=JSON.stringify([G,ctx.P]);
assert(proof(),'⑤ existing named opening document is independently proved on the true current seat');
assert(JSON.stringify([G,ctx.P])===original,'⑥ projection does not mark read, mutate indices, or change the original standing/book');
for(const [label,patch,undo] of [
 ['no supplied ordinal',()=>{},()=>{}],
 ['holding not pending',()=>m.status='pending_review',()=>m.status='pending'],
 ['missing source ID',()=>ctx.P.scenarios=[],()=>ctx.P.scenarios=[scene]],
 ['duplicate registry',()=>ctx.P.scenarios.push(scene),()=>ctx.P.scenarios.pop()],
 ['duplicate live ID',()=>G.memorials.push({...m}),()=>G.memorials.pop()],
 ['duplicate sender name',()=>G.chars.push({...sender,id:'wrong'}),()=>G.chars.pop()],
 ['wrong world',()=>m._sid='other',()=>m._sid=scene.id],
 ['changed actual text',()=>m.content='different',()=>m.content=draft.content],
 ['contradictory privacy',()=>Object.assign(m,{public:true,visibility:'secret'}),()=>{delete m.visibility;delete m.public;}],
 ['original was restricted',()=>draft.private=true,()=>delete draft.private],
 ['legacy secrecy alias',()=>m.isPrivate=true,()=>delete m.isPrivate],
 ['other declared organization',()=>m.organizationId='elsewhere',()=>delete m.organizationId],
 ['title only, not recipient',()=>m.to=draft.to='陛下',()=>m.to=draft.to=named.name],
 ['contradictory receiving ID',()=>m.toId=other.id,()=>delete m.toId],
 ['wrong original sender ID',()=>draft.fromId=other.id,()=>delete draft.fromId],
 ['sender turned other faction',()=>sender.factionId='other',()=>sender.factionId=faction.id],
 ['office turned over',()=>Object.assign(faction,{leaderId:other.id,leader:other.name}),()=>Object.assign(faction,{leaderId:named.id,leader:named.name})],
 ['retired holder',()=>named._retired=true,()=>delete named._retired],
 ['unknown ordinary role',()=>named.factionId='other',()=>named.factionId=faction.id],
 ['borrowed viewpoint',()=>app.setViewAs(other.id),()=>app.setViewAs(null)],
 ['isolated rehearsal',()=>ctx.TM.Referee.Rehearsal={partition:()=>true},()=>delete ctx.TM.Referee.Rehearsal],
]){
 if(label==='no supplied ordinal'){assert(!app.docket.namedOpeningOriginal(0),label);continue;}
 patch();assert(!proof(),label);undo();assert(proof(),'recover a currently valid source after '+label);
}
ctx.GM=JSON.parse(JSON.stringify(G));
assert(proof(),'⑦ original named document and current seat survive ordinary JSON save shape without additional access grants');
assert(!G.memorials[0]._playerRead && G.memorials[0].status==='pending','⑧ read-only proof leaves the existing disposition path untouched');

const D=app.docket, readState=()=>D.openingReadState(draft.id);
const shown=x=>({id:x.id,from:x.from,title:x.title||x.subjectLine||'',body:x.content});
const offer=()=>D.offerOpeningRead(draft.id,shown(ctx.GM.memorials[0]));
const beforeRead=JSON.stringify(ctx.GM);
assert(readState()==='unread','⑨ exact original can enter the separate, optional reading action');
assert(!D.acknowledgeOpeningRead({}),'bare choice cannot record acknowledgement');
for (const scenario of [
  ['ordinary cancel',token=>D.retireOpeningRead(token)],
  ['borrow and return',()=>{app.setViewAs(other.id);app.setViewAs(null);}],
  ['game load event',()=>ctx.bus.emit('game:entered')],
  ['game leave event',()=>ctx.bus.emit('game:left')],
  ['turn advanced',()=>ctx.GM.turn++],
  ['same-turn real world replacement',()=>ctx.GM=JSON.parse(JSON.stringify(ctx.GM))],
  ['same object, different campaign',()=>ctx.GM._campaignId='another-campaign'],
  ['same object, different timeline',()=>ctx.GM._timelineId='another-line'],
  ['load changed on same object',()=>ctx._tmLoadGen=2],
  ['unresolved end-turn',()=>ctx.GM._endTurnCommitPending=true],
  ['became private',()=>ctx.GM.memorials[0].secret=true],
  ['different authority',()=>{ctx.GM.facs[0].leaderId=other.id;ctx.GM.facs[0].leader=other.name;}],
  ['both texts changed',()=>{draft.content+='。';ctx.GM.memorials[0].content=draft.content;}],
  ['both IDs changed',()=>{draft.id='amended';ctx.GM.memorials[0].id=draft.id;}],
  ['original sheet replaced',()=>ctx.P.scenarios[0]={...scene,memorials:[{...draft}]}],
  ['frozen original row',()=>Object.freeze(ctx.GM.memorials[0])],
]){
 const token=offer();assert(token,'issue a current ticket');
 const seed=JSON.stringify(draft);
 scenario[1](token);
 const after=JSON.stringify(ctx.GM);
 assert(!D.acknowledgeOpeningRead(token),scenario[0]+' invalidates the old ticket');
 assert(JSON.stringify(ctx.GM)===after,scenario[0]+' causes no write, even behind the UI');
 ctx.GM=JSON.parse(beforeRead);Object.assign(draft,JSON.parse(seed));
 ctx.P.scenarios=[scene];delete ctx._tmLoadGen;
}
// Re-check live identity at the gesture without relying on a rerender,
// a hidden button, a rebuilt name index, or an earlier proof.
const liveAuthor=()=>ctx.GM.chars.find(x=>x.id===sender.id);
const liveOther=()=>ctx.GM.chars.find(x=>x.id===other.id);
for (const [label,change,undo] of [
 ['shown old presenter becomes a player on the same original',()=>{
   liveAuthor().isPlayer=true;
   assert(ctx._memIsIllegalPresenterName(draft.from),'the old presenter guard already rejects this original');
 },()=>{}],
 ['different current person also gains player flag',()=>liveOther().isPlayer=true,()=>{}],
 ['second truthy legacy player flag',()=>liveOther().isPlayer=1,()=>{}],
 ['explicit current character id contradicts authoritative seat',()=>ctx.GM.playerInfo.characterId=other.id,()=>{}],
 ['earlier mirror id contradicts authoritative seat',()=>ctx.GM.playerInfo.currentPlayerCharacterId=other.id,()=>{}],
 ['explicit current character name contradicts authoritative seat',()=>ctx.GM.playerInfo.characterName=other.name,()=>{}],
 ['explicit current faction id contradicts authoritative seat',()=>ctx.GM.playerInfo.factionId='other-court',()=>{}],
 ['explicit current faction name contradicts authoritative seat',()=>ctx.GM.playerInfo.factionName='别朝',()=>{}],
 ['legacy original presenter controls player-owned character',()=>liveAuthor().controlledBy='player',()=>{}],
 ['legacy player name conflict on same presenter',()=>{
   ctx.P.playerInfo={characterName:sender.name};
   assert(ctx._memIsIllegalPresenterName(draft.from),'the old name-based presenter guard already rejects this original');
 },()=>delete ctx.P.playerInfo],
 ['system docket author is not a named petitioner',()=>{
   draft.from=ctx.GM.memorials[0].from=liveAuthor().name='有司';
 },()=>{draft.from=sender.name;}],
 ['the authored paper was sealed as 密折',()=>{draft.subtype='密折';},()=>{delete draft.subtype;}],
 ['the active copy is classified as 密揭',()=>{ctx.GM.memorials[0].subtype='密揭';},()=>{}],
]){
 const token=offer();assert(token,label+' begins with an actually issued normal offer');
 change();
 const rejected=JSON.stringify([ctx.GM,ctx.P]);
 assert(!D.acknowledgeOpeningRead(token),label+' must reject the already issued ticket before writing');
 assert(readState()===null&&!offer(),label+' also cannot issue a new ticket or disclose a badge');
 assert(JSON.stringify([ctx.GM,ctx.P])===rejected,label+' must not write, hide the old row or rebuild indices');
 undo();ctx.GM=JSON.parse(beforeRead);
}
for(const info of [undefined,{characterId:'',characterName:null,factionId:'',factionName:null},null]){
 ctx.GM=JSON.parse(beforeRead);
 if(info===undefined) delete ctx.GM.playerInfo;else ctx.GM.playerInfo=info;
 const t=offer();assert(t&&readState()==='unread','an absent or blank old mirror is not a contradictory present identity');
 D.retireOpeningRead(t);
}
ctx.GM=JSON.parse(beforeRead);
const first=offer(),mirror=offer();
assert(first&&mirror,'two painted offers refer to one original');
assert(D.acknowledgeOpeningRead(first),'ordinary holder explicitly acknowledges once');
assert(!D.acknowledgeOpeningRead(mirror)&&!D.acknowledgeOpeningRead(first)&&!offer(),'only one mark, even with a second same-case ticket');
const read=ctx.GM.memorials[0]._namedOpeningRead;
const originalEdition=source=>'sha256:'+createHash('sha256')
  .update(JSON.stringify([source.title??'',source.subjectLine??'',source.content])).digest('hex');
assert(read.edition===originalEdition(draft)&&!JSON.stringify(read).includes(draft.content),
  'v2 receipt seals the exact title, subtitle and body without duplicating the paper');
assert(read.actor===named.id&&read.id===draft.id&&read.campaign===ctx.GM._campaignId&&read.turn===ctx.GM.turn,'stored marker is tied to the original holder and action');
const projection=JSON.parse(JSON.stringify(ctx.GM));delete projection.memorials[0]._namedOpeningRead;
assert(JSON.stringify(projection)===beforeRead,'the marker does not add, change or deliver any old disposition, message or other book');
assert(readState()==='read','current owner sees acknowledgement and pending remains the original status');
const savedRead=JSON.stringify(ctx.GM);ctx.GM=JSON.parse(savedRead);
assert(readState()==='read'&&!offer(),'the exact marker survives ordinary serialization and stays idempotent');
ctx.P.ai={key:''};ctx.random=()=>0;
ctx.generateMemorials();
assert(readState()==='read'&&!offer(),'actual original offline memorial refresh retains the same acknowledged opening row');
app.setViewAs(other.id);assert(readState()===null,'borrowed viewpoint does not learn the marker');app.setViewAs(null);
ctx.GM._campaignId='other';assert(readState()==='original'&&!offer(),'a contradictory campaign cannot assert or overwrite the old stamp');
ctx.GM=JSON.parse(savedRead);
ctx.GM.memorials[0]._namedOpeningRead.actor=other.id;
assert(readState()==='original'&&!offer(),'wrong owner stamp does not turn into a new writable receipt');

assert(!D.offerOpeningRead(draft.id,{...shown(draft),body:'not displayed'}),'a ticket belongs to the actual displayed body');
assert(D.openingReadState(draft.id,{...shown(draft),body:'a previous view'})===null,
  'the paper label cannot certify a displayed projection of a different edition even before any gesture');

// Directly exercise the original hold fields and original submit collector.
const offerHold=()=>D.offerOpeningRead(draft.id,shown(ctx.GM.memorials[0]),'held');
ctx.GM=JSON.parse(beforeRead);
assert(!offerHold(),'the dedicated hold command never rings an unread or unproved item');
const pendingRead=offer();
assert(!D.acknowledgeOpeningRead(pendingRead,'held')&&!ctx.GM.memorials[0]._namedOpeningHold,'a read gesture cannot be interpreted as leave-pending');
ctx.GM=JSON.parse(savedRead);
for(const [label,disturb] of [
 ['lost office',()=>{ctx.GM.facs[0].leader=other.name;ctx.GM.facs[0].leaderId=other.id;}],
 ['other original text',()=>ctx.GM.memorials[0].content='different'],
 ['corrupt identity after an issued hold offer',()=>ctx.GM.playerInfo.characterId=other.id],
 ['other holder view',()=>{app.setViewAs(other.id);app.setViewAs(null);}],
 ['unstamped read',()=>delete ctx.GM.memorials[0]._namedOpeningRead],
 ['older approved drafting',()=>ctx.GM.memorials[0].reply='先前旧批语'],
 ['frozen original',()=>Object.freeze(ctx.GM.memorials[0])],
 ['non-writable actual hold field',()=>Object.defineProperty(ctx.GM.memorials[0],'_commitApplied',{value:false,enumerable:true,writable:false})],
 ['prior decision exists',()=>ctx.GM.memorials[0]._commitApplied=true],
 ['earlier held evidence',()=>ctx.GM.memorials[0]._namedOpeningHold={schema:'uncertain'}]
]){
 const token=offerHold();assert(token,'current owner may issue hold offer');
 disturb();const snapshot=JSON.stringify(ctx.GM);
 assert(!D.acknowledgeOpeningRead(token,'held'),label+' invalidates the hold offer');
 assert(JSON.stringify(ctx.GM)===snapshot,label+' does not partially stage the original');
 ctx.GM=JSON.parse(savedRead);
}
const hold=offerHold(),holdTwin=offerHold();
assert(hold&&holdTwin&&D.acknowledgeOpeningRead(hold,'held'),'one deliberate hold updates the same already-read original');
assert(!D.acknowledgeOpeningRead(holdTwin,'held')&&!offerHold(),'same original pending state cannot be held twice');
const held=ctx.GM.memorials[0];
assert(held.status==='pending_review'&&held.reply==='再议'&&held._commitApplied===false&&
  held._namedOpeningHold.id===draft.id&&held._namedOpeningHold.actor===named.id&&held._namedOpeningHold.action==='held',
  'the original hold fields and the original paper’s own private provenance agree');
const heldWorld=JSON.stringify(ctx.GM);
ctx._commitMemorialDecisions();
assert(JSON.stringify(ctx.GM)===heldWorld,'actual old turn collector neither executes nor sends a held original');
ctx.GM=JSON.parse(heldWorld);
ctx.generateMemorials();
assert(JSON.stringify(ctx.GM)===heldWorld,'actual offline original refresh retains the held row and evidence');

const offerReopen=()=>D.offerOpeningRead(draft.id,shown(ctx.GM.memorials[0]),'reopen');
assert(readState()==='held'&&offerReopen(),'same owner can select the exact still-held paper after load');
for(const [label,disturb] of [
 ['prior ordinary hold',()=>ctx._holdMemorial(draft.id)],
 ['intervening ordinary verdict',()=>{ctx._stageMemorialDecision(ctx.GM.memorials[0],'annotated','另一条旧批语');ctx._holdMemorial(draft.id);}],
 ['missing original receipt',()=>delete ctx.GM.memorials[0]._namedOpeningHold],
 ['different original approver',()=>ctx.GM.memorials[0]._namedOpeningHold.actor=other.id],
 ['later decision after the hold',()=>ctx.GM.memorials[0]._commitApplied=true],
 ['legacy note conflicts',()=>ctx.GM.memorials[0].reply='另外的旧留中文字'],
 ['already put on court agenda',()=>ctx.GM.memorials[0]._tinyiQueuedId='old-agenda'],
 ['hold receipt was replaced',()=>ctx.GM.memorials[0]._namedOpeningHold={...ctx.GM.memorials[0]._namedOpeningHold}],
 ['hold receipt dates changed',()=>ctx.GM.memorials[0]._namedOpeningHold.turn=ctx.GM.turn+1],
 ['held paper became private',()=>ctx.GM.memorials[0].secret=true],
 ['original author becomes another player after an issued reopen offer',()=>liveAuthor().isPlayer=true],
 ['held in another file',()=>ctx.GM._timelineId='other-line'],
 ['borrow and back',()=>{app.setViewAs(other.id);app.setViewAs(null);}],
 ['sealed paper prevents storage',()=>Object.freeze(ctx.GM.memorials[0])],
]){
 const token=offerReopen();assert(token,'current private reopening authority');
 disturb();const unsettled=JSON.stringify(ctx.GM);
 assert(!D.acknowledgeOpeningRead(token,'reopen'),label+' denies a late reopen');
 assert(JSON.stringify(ctx.GM)===unsettled,label+' leaves the underlying books and existing evidence untouched');
 ctx.GM=JSON.parse(heldWorld);
}
const oldReopen=offerReopen();
ctx.GM.turn+=1;
assert(!D.acknowledgeOpeningRead(oldReopen,'reopen'),'old selection cannot cross a real change in authoritative turn');
const resume=offerReopen(),resumeTwin=offerReopen();
assert(resume&&D.acknowledgeOpeningRead(resume,'reopen'),'new same-owner proof may clear the original hold in a later turn');
const resumed=ctx.GM.memorials[0];
assert(resumed.status==='pending'&&resumed.reply===''&&resumed._commitApplied===false&&
  resumed._namedOpeningReopened.heldTurn===held._namedOpeningHold.turn&&resumed._namedOpeningReopened.turn===ctx.GM.turn,
  'return to pending preserves the original hold witness and records only a same-paper resolution');
assert(!D.acknowledgeOpeningRead(resumeTwin,'reopen')&&!offerReopen()&&!offerHold(),
  'already-cleared hold cannot be reused by either reopening or holding twice');
const later=JSON.stringify(ctx.GM);
ctx._commitMemorialDecisions();
assert(JSON.stringify(ctx.GM)===later,'actual later collector does not mistake reopening for a verdict');
ctx.GM=JSON.parse(later);
assert(readState()==='read'&&!offerReopen()&&!offerHold(),'ordinary saved shape restores the receipt but never a new hold ticket');
const history=()=>D.openingReadHistory(draft.id,shown(ctx.GM.memorials[0]));
const chain=JSON.stringify({readTurn:1,holdTurn:1,reopenTurn:2});
assert(JSON.stringify(history())===chain,'history exposes exactly three reciprocally corroborated timestamps, not the paper or participant');
// An ordinary offer may be outstanding when the court reclassifies the paper
// or another roster row comes under player control. Exercise each real entry,
// not a copy of the predicate; both the history and both original rows are protected.
const routes=[
 ['author: type intelligence',()=>draft,{type:'intelligence',subtype:'题本'}],
 ['active: subtype intelligence',()=>ctx.GM.memorials[0],{type:'report',subtype:'Intelligence'}],
 ['author: 密报',()=>draft,{type:'奏疏',subtype:'密报'}],
 ['active: 密报',()=>ctx.GM.memorials[0],{type:'密报',subtype:'上疏'}],
 ['active: 密奏',()=>ctx.GM.memorials[0],{type:'密奏',subtype:'题本'}],
 ['author: 情报 category',()=>draft,{category:'情报'}],
 ['another controlled row',liveOther,{controlledBy:'player'}],
 ['another player-controlled row',liveOther,{playerControlled:true}],
];
for (const [label,row,change] of routes) {
 for (const [kind,save,issue] of [['read',beforeRead,offer],['held',savedRead,offerHold],['reopen',heldWorld,offerReopen]]) {
   ctx.GM=JSON.parse(save);
   const issued=issue(), target=row(), prior={...target};
   assert(issued,label+' / '+kind+' starts with a valid ordinary choice');
   Object.assign(target,change);
   const books=JSON.stringify([ctx.GM,ctx.P]);
   assert(readState()===null && history()===null && !issue(),label+' / '+kind+' hides the ordinary mark, dates and new choice');
   assert(!D.acknowledgeOpeningRead(issued,kind) && JSON.stringify([ctx.GM,ctx.P])===books,
     label+' / '+kind+' leaves both rows, private drafts and ordinary decisions unchanged');
   for (const k of Object.keys(change)) { if (Object.hasOwn(prior,k)) target[k]=prior[k]; else delete target[k]; }
 }
}
// The form is classified by metadata, never by keywords mentioned in its text.
const positivePaper={title:draft.title,content:draft.content};
ctx.GM=JSON.parse(beforeRead);
for(const original of [draft,ctx.GM.memorials[0]]) Object.assign(original,{type:'report',subtype:'上疏',category:'军务',
 title:'论密报制度',content:'请修订密报递送之法。'});
const normalOffer=()=>D.offerOpeningRead(draft.id,shown(ctx.GM.memorials[0]),'read');
assert(D.acknowledgeOpeningRead(normalOffer()) && D.acknowledgeOpeningRead(offerHold(),'held') &&
 D.acknowledgeOpeningRead(offerReopen(),'reopen') && history()?.reopenTurn===1,
 'an ordinary public form discussing sealed reports retains all three genuine actions and timestamps');
Object.assign(draft,positivePaper);delete draft.type;delete draft.subtype;delete draft.category;
// Same-round controls matter: otherwise a newly inserted read stamp at a
// later turn would be too late to hide the missing earlier receipt.
ctx.GM=JSON.parse(heldWorld);
assert(D.acknowledgeOpeningRead(offerReopen(),'reopen'),'the normal completed same-round chain is legal');
const exactSameRound=JSON.stringify(ctx.GM);
assert(JSON.stringify(history())==='{"readTurn":1,"holdTurn":1,"reopenTurn":1}','a genuinely complete same-round chain stays visible');
ctx.GM=JSON.parse(exactSameRound);
delete ctx.GM.memorials[0]._namedOpeningRead;
const orphanRead=JSON.stringify(ctx.GM);
assert(readState()==='original'&&history()===null&&!offer(),'missing read with later stamps never gets a new read ticket or borrowed history');
assert(JSON.stringify(ctx.GM)===orphanRead,'the remaining saved stamps and original pending state stay intact');
ctx.GM=JSON.parse(exactSameRound);
delete ctx.GM.memorials[0]._namedOpeningHold;
const orphanHeld=JSON.stringify(ctx.GM);
assert(readState()==='read'&&JSON.stringify(history())==='{"readTurn":1}'&&!offerHold(),'missing hold with a later reopen cannot be held and stranded');
assert(JSON.stringify(ctx.GM)===orphanHeld,'original previously-read evidence stays untouched');
ctx.GM=JSON.parse(beforeRead);
const orphanReadTicket=offer();assert(orphanReadTicket);
ctx.GM.memorials[0]._namedOpeningHoldSuperseded=true;
const lateLostRead=JSON.stringify(ctx.GM);
assert(!D.acknowledgeOpeningRead(orphanReadTicket)&&JSON.stringify(ctx.GM)===lateLostRead,'existing ordinary replacement mark retires a queued new read');
ctx.GM=JSON.parse(savedRead);
const orphanHoldTicket=offerHold();assert(orphanHoldTicket);
ctx.GM.memorials[0]._namedOpeningReopened=JSON.parse(exactSameRound).memorials[0]._namedOpeningReopened;
const lateLostHold=JSON.stringify(ctx.GM);
assert(!D.acknowledgeOpeningRead(orphanHoldTicket,'held')&&JSON.stringify(ctx.GM)===lateLostHold,'late evidence of a reopen prevents a queued hold from rebuilding the earlier step');
ctx.GM=JSON.parse(later);
for(const [label,alter] of [
 ['fake held turn',m=>{m._namedOpeningHold.turn=0;}],
 ['fake earlier resume',m=>{m._namedOpeningReopened.turn=0;}],
 ['wrong linked hold turn',m=>{m._namedOpeningReopened.heldTurn=9;}],
 ['unknown receipt fields',m=>{m._namedOpeningHold.extra=true;}],
 ['other archive',m=>{m._namedOpeningReopened.campaign='elsewhere';}],
 ['no original hold',m=>{delete m._namedOpeningHold;}],
 ['later ordinary hold superseded ours',m=>{m._namedOpeningHoldSuperseded=true;}],
]){
 ctx.GM=JSON.parse(later);alter(ctx.GM.memorials[0]);
 const raw=JSON.stringify(ctx.GM);
 assert(JSON.stringify(history())==='{"readTurn":1}',label+' never turns into a verified longer history');
 assert(JSON.stringify(ctx.GM)===raw,'proof projection neither repairs nor rewrites the rejected histories');
}
// Coedited original and live rows still agree on appearance and ID, but the
// previously saved witness is evidence of an older edition, not this paper.
for(const [label,snapshot] of [['already read',savedRead],['held',heldWorld],['reopened',later]]) {
  for(const field of ['title','subjectLine','content']) {
    ctx.GM=JSON.parse(snapshot);
    const value=draft[field], had=Object.hasOwn(draft,field);
    try {
      draft[field]=ctx.GM.memorials[0][field]=(value??'')+'（另一版）';
      const edited=JSON.stringify(ctx.GM);
      assert(history()===null&&!offer()&&!offerHold()&&!offerReopen(),
        label+' / changed '+field+' cannot inherit private history or issue a stale edition action');
      assert(JSON.stringify(ctx.GM)===edited,label+' / '+field+' leaves original hold, reply, and old proof byte-for-byte');
    } finally { if(had) draft[field]=value; else delete draft[field]; }
  }
  ctx.GM=JSON.parse(snapshot);
  const old=ctx.GM.memorials[0];
  for(const key of ['_namedOpeningRead','_namedOpeningHold','_namedOpeningReopened']) {
    if(old[key]){delete old[key].edition;old[key].schema=old[key].schema.replace('/2','/1');}
  }
  const previous=JSON.stringify(old);
  assert(history()===null&&!offer()&&!offerHold()&&!offerReopen()&&JSON.stringify(old)===previous,
    'unversioned '+label+' remains an ordinary paper: its saved flags are not promoted or rewritten');
}
for(const key of ['_namedOpeningRead','_namedOpeningHold','_namedOpeningReopened']) {
  ctx.GM=JSON.parse(later);
  ctx.GM.memorials[0][key].edition='sha256:'+'0'.repeat(64);
  const visible=history();
  assert(key==='_namedOpeningRead'?visible===null:JSON.stringify(visible)==='{"readTurn":1}',
    'each later receipt must independently agree on version: '+key);
}
for(const [title,subtitle,body] of [
  ['题','副题','甲'.repeat(400)+'🪶'], ['',undefined,'a'.repeat(51)], ['',undefined,'a'.repeat(60)],
  ['𠀋',null,'同字\u0000原行\n第二行含生僻字 '],
]) {
  ctx.GM=JSON.parse(beforeRead);
  const prior={...draft};
  try {
    Object.assign(ctx.GM.memorials[0],{title,subjectLine:subtitle,content:body});
    Object.assign(draft,{title,subjectLine:subtitle,content:body});
    assert(D.acknowledgeOpeningRead(offer())&&ctx.GM.memorials[0]._namedOpeningRead.edition===originalEdition(draft),
      'receipt is standard SHA-256 across Unicode, padding and multiple-block paper');
  } finally {
    Object.assign(draft,prior);
    if(!Object.hasOwn(prior,'subjectLine')) delete draft.subjectLine;
  }
}
ctx.GM=JSON.parse(beforeRead);
ctx.TextEncoder=undefined;
assert(!offer()&&!ctx.GM.memorials[0]._namedOpeningRead,'missing edition capability never makes an unverified mark');
ctx.TextEncoder=TextEncoder;
ctx.GM=JSON.parse(heldWorld);
assert(JSON.stringify(history())==='{"readTurn":1,"holdTurn":1}','an actual still-held paper has no invented future receipt');
ctx._holdMemorial(draft.id);
assert(history()===null,'ordinary replacement hold carries no borrowed special receipt');
ctx.GM=JSON.parse(later);
assert(!D.openingReadHistory(draft.id,{...shown(draft),title:'stale title'}),'proof cannot change the contents displayed by an old paper');
app.setViewAs(other.id);assert(history()===null,'borrowed view cannot access receipt metadata');app.setViewAs(null);
ctx.TM.Referee.Rehearsal={partition:()=>true};assert(history()===null,'public/offline rehearsal surfaces do not consume the proof');delete ctx.TM.Referee.Rehearsal;

// Use the actual original world snapshot producer and the original load-side
// defaults on both canonical save shells. This intentionally does not start a
// large official world, run fullLoadGame lifecycle, or use a player's disk.
ctx.deepClone=structuredClone;
ctx.setInterval=()=>0;ctx.addEventListener=()=>{};ctx.document.addEventListener=()=>{};
for(const file of ['tm-huji-engine.js','tm-save-stable-id-migration.js','tm-save-world-validation.js','tm-save-lifecycle.js'])
 vm.runInContext(fs.readFileSync(path.join(ROOT,file),'utf8'),ctx,{filename:file});
// Execute the original sanitizer from the whole utility module in empty
// storage. Source-text slicing does not verify the normal module contract.
const isolated={localStorage:{getItem:()=>null},setInterval:()=>0,setTimeout:()=>0,
  document:{addEventListener(){}},addEventListener(){}};
isolated.window=isolated;
vm.runInNewContext(fs.readFileSync(path.join(ROOT,'tm-utils.js'),'utf8'),isolated,{filename:'tm-utils.js'});
ctx._tmStripAiKeyInPlace=isolated._tmStripAiKeyInPlace;
assert(typeof ctx._tmStripAiKeyInPlace==='function','original sanitizer loaded from the full utility module');
for(const format of ['idb','project']){
 ctx.GM=JSON.parse(later);
 ctx.P.ai={key:'synthetic-save-sanitizer-fixture',secondary:{key:'synthetic-save-sanitizer-fixture-2'}};
 const save=ctx._buildSaveState({format,detach:true});
 const bytes=JSON.stringify(save);
 assert(!bytes.includes('synthetic-save-sanitizer-fixture'),format+' actual snapshot sanitizes its synthetic key');
 assert(ctx.P.ai.key==='synthetic-save-sanitizer-fixture'&&ctx.P.ai.secondary.key==='synthetic-save-sanitizer-fixture-2',
   format+' snapshots must leave both live settings intact');
 const shell=JSON.parse(bytes), g=format==='project'?shell.gameState:shell.GM;
 const project=format==='project'?shell:shell.P;
 assert(g&&project&&g!==ctx.GM&&g.memorials[0].status==='pending','actual '+format+' snapshot preserves original pending state');
 assert(g.memorials[0]._namedOpeningReopened.turn===2,'actual '+format+' snapshot includes the proof only on the original paper');
 ctx._ensureGMDefaults(g,project);
 ctx.GM=g;
 ctx.P=project;
 assert(JSON.stringify(history())===chain,'actual '+format+' load defaults retain the three exact timestamps');
 assert(!offerReopen()&&!offerHold(),format+' snapshot cannot restore obsolete action eligibility');
}


function checkOrdinaryOfficial(){
 ctx.GM=JSON.parse(beforeRead);
 const g=ctx.GM,f=g.facs[0],root=ctx.TM.Referee;
 const pos={id:'minister-seat',name:'管案官',actualHolders:[{characterId:named.id,name:named.name,appointedTurn:1}]};
 f.leader=other.name;f.leaderId=other.id;
 f.officeTree=[{id:'registry',name:'当地署',positions:[pos]}];
 const authority=ctx.TM.Seat.namedPlayerAuthority(g);
 assert(authority.seat.channels.pi.scope==='official_docket'&&!authority.ruler,'a live non-ruler is recognized by the original office and seat engines');
 assert(ctx.TM.Referee.Pending.playerSeat(g).ruler===false,'shared identity does not turn an ordinary office into referee sovereignty');
 delete ctx.TM.Referee;
 assert(readState()==='unread'&&D.acknowledgeOpeningRead(offer()),'ordinary named official can acknowledge exact original without any referee runtime');
 const offerKind=k=>D.offerOpeningRead(draft.id,shown(g.memorials[0]),k);
 const hold=offerKind('held');
 pos.expiresTurn=1;
 assert(!D.acknowledgeOpeningRead(hold,'held')&&readState()===null&&g.memorials[0].status==='pending','loss of office rejects old hold and no longer reveals receipt');
 delete pos.expiresTurn;
 assert(D.acknowledgeOpeningRead(offerKind('held'),'held')&&readState()==='held','same original office may explicitly retain the public document');
 assert(D.acknowledgeOpeningRead(offerKind('reopen'),'reopen')&&readState()==='read','same original office can return the retained original to pending');
 assert(!g.memorials[0]._commitApplied&&!g.memorials[0]._referredTo&&!g.memorials[0].reply,'read, retain and reopen do not send a disposition');
 pos.authorityFactionId='elsewhere';assert(!proof(),'same name on another organization’s office tree has no original entitlement');delete pos.authorityFactionId;
 const sc=g.memorials[0];
 for(const [key,val] of [['toId',other.id],['private',true],['from','有司']]){
   const saved=sc[key];
   sc[key]=val;
   assert(!proof(),'official cannot use a reassigned, sealed or anonymous original: '+key);
   if(saved===undefined)delete sc[key];else sc[key]=saved;
 }
 f.officeTree=[];
 assert(ctx.TM.Seat.of(null,g).channels.pi.scope==='household_docket'&&!proof(),'a household docket stays on the old generic workflow, without original office receipts');
 ctx.TM.Referee=root;
 ctx.GM=JSON.parse(beforeRead);
}
checkOrdinaryOfficial();

async function checkDocketScreen(){
 ctx.GM=JSON.parse(beforeRead);
 ctx.document.addEventListener=()=>{};
 class El {
  constructor(tag,props){this.tag=tag;this.props=props;this.children=[];this.style={};this.hidden=false;this.textContent='';this.value='';
   this.classList={add(){},remove(){},toggle(){}};this.clientWidth=this.scrollWidth=this.offsetWidth=500;}
  append(...children){for(const x of children.flat(Infinity).filter(x=>x!=null&&x!==false)){
    if(x instanceof El)x.parentElement=this;this.children.push(x);
  }}
  querySelector(tag){return this.children.find(x=>x instanceof El&&(x.tag===tag||x.tag.split('.')[0]===tag));}
  addEventListener(){}
  remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(x=>x!==this);}
 }
 function h(tag,props,...children){
  if (!props || typeof props!=='object' || props instanceof El || Array.isArray(props)) {children.unshift(props);props={};}
  const node=new El(tag,props);node.append(...children);return node;
 }
 const tree=node=>node instanceof El?[node,...node.children.flatMap(tree)]:[];
 const root=h('root'),timers=[];
 Object.assign(ctx,{h,replaceChildren(n,...v){n.children=[];n.append(...v);},num:n=>n,grade:n=>n,
   faceDot:()=>h('face'),yapai:()=>h('button'),loadFonts:async()=>{},homography:()=>'',
   addEventListener(){},setTimeout(fn){timers.push(fn);}});
 const src=fs.readFileSync(path.join(ROOT,'ui/screens/docket.js'),'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'');
 const create=vm.runInContext('(()=>{'+src+'\nreturn createDocket;})()',ctx,{filename:'actual-docket-screen'});
 let selected=0,disposition=0;
 const game={
   select:{docket(){selected++;return ctx.GM.memorials.map(m=>({...shown(m),group:m.status==='pending_review'?'held':m.status==='pending'?'pending':'done',status:m.status,reply:m.reply||''}));}},
   docket:D,on:ctx.bus.on,act:{docketMemorial(){disposition++;}}
 };
 const prof={docket:{title:'折目',name:'折目',empty:'暂无',reply:'批语',hint:'写批语',sign:'{name}',signBare:'{name}',
   verdicts:[['approved','准','准批']],groups:{pending:'待批',held:'留中'}},channels:[],desk:'案头'};
 let deskReturns=0,papers=0;
 const screen=create({root,study:{onFrame(){},setMemorialPaper(p){if(p)papers++;},setShot(){}},
   game,profile:()=>prof,onClose(){deskReturns++;}});
 async function settle(promise){
  for(let i=0;i<5;i++){while(timers.length)timers.shift()();await new Promise(resolve=>setImmediate(resolve));}
  return promise;
 }
 const button=()=>tree(root).find(n=>n.tag==='button.slip.dk-read-opening');
 const caption=()=>tree(root).find(n=>n.tag==='span.note').textContent;
 const line=()=>tree(root).find(n=>n.tag==='div.dk-line').textContent;
 const open=()=>settle(screen.open(draft.id));
 await open();
 let old=button();
 assert(old&&caption()==='开卷具名原折','actual docket offered an explicit, separate read gesture');
 const closing=screen.close();old.props.onclick();
 assert(!button()&&!caption()&&readState()==='unread','close removes the real control immediately; its late callback does not mark');
 // Release the real dark-close timer, then reopen while its reveal
 // animation is still pending. No extra screen/view event may rescue it.
 timers.shift()();
 await Promise.resolve();
 assert(!screen.opened&&deskReturns===1&&timers.length===1,'closing has returned the desk while its reveal animation is pending');
 const quickly=screen.open(draft.id);
 await settle(Promise.all([closing,quickly]));
 assert(screen.opened&&button()&&caption()==='开卷具名原折','a quick ordinary reopen paints the new valid receipt without an external refresh');
 old.props.onclick();
 assert(readState()==='unread','the old click discarded by close cannot mark the reopened paper');
 old=button();
 app.setViewAs(other.id);
 assert(!button()&&!caption(),'borrow resets the actual docket just before repaint');
 app.setViewAs(null);old.props.onclick();
 assert(button()&&readState()==='unread','returning cannot resurrect a previously painted control');
 old=button();ctx.bus.emit('game:left');old.props.onclick();
 assert(!button()&&!caption()&&readState()==='unread','leaving synchronously removes the real reading control');
 // The actual game enters a fresh visible copy before it may offer again.
 ctx.bus.emit('game:entered');
 const box=tree(root).find(n=>n.tag==='textarea.ink');
 box.value='还在写的批语';
 const views=selected;
 button().props.onclick();
 assert(!button()&&/已阅未批/.test(caption())&&readState()==='read','ordinary explicit click marks, never stages approval');
 assert(selected===views&&box.value==='还在写的批语'&&!disposition,'acknowledging neither reruns old selectors nor updates the existing draft');
 const keep=()=>tree(root).find(n=>n.tag==='button.slip.dk-hold-opening');
 assert(keep(),'the same actual paper exposes a distinct leave-pending choice only after reading');
 // A genuine ordinary held/read witness may already be painted. A game
 // change drops it without replaying the old selectors or losing the draft.
 for(const [label,change,reset,event] of [
   ['docket reclassified',()=>{ctx.GM.memorials[0].subtype='密报';},()=>{delete ctx.GM.memorials[0].subtype;},true],
   ['second control marker',()=>{liveOther().playerControlled=true;},()=>{delete liveOther().playerControlled;},false]
 ]){
   const prior=keep(), n=selected, draftText=box.value;
   assert(prior && line().includes('回合阅悉'),label+' begins with ordinary history and a visible hold choice');
   change();const books=JSON.stringify([ctx.GM,ctx.P]);
   if(event) ctx.bus.emit('game:changed');
   prior.props.onclick();
   assert(!keep()&&!caption()&&!line().includes('回合阅悉')&&box.value===draftText&&selected===n&&
     JSON.stringify([ctx.GM,ctx.P])===books,label+' clears the stale button, badge and dates without changing the original form');
   reset();await settle(screen.close());await open();
 }
 const late=keep();const leaving=screen.close();late.props.onclick();
 assert(ctx.GM.memorials[0].status==='pending'&&!keep(),'a closed original paper cannot apply the held choice');
 await settle(leaving);await open();
 box.value='本位另写的未提交批语';
 keep().props.onclick();
 assert(ctx.GM.memorials[0].status==='pending_review'&&ctx.GM.memorials[0].reply==='再议'&&!disposition,
   'the explicit UI hold uses the original hold result and not batch approval');
 assert(D.draft(draft.id)==='本位另写的未提交批语','private working draft is kept separately, not adopted as a reply or removed');
 const backToPending=()=>tree(root).find(n=>n.tag==='button.slip.dk-reopen-opening');
 assert(backToPending()&&/本位留中/.test(caption()),'the original paper can clearly distinguish our hold and a separate reopen action');
 const stale=backToPending();app.setViewAs(other.id);app.setViewAs(null);stale.props.onclick();
 assert(ctx.GM.memorials[0].status==='pending_review'&&backToPending(),'retaining an old button while looking elsewhere cannot reopen a held file');
 backToPending().props.onclick();
 assert(!backToPending()&&!keep()&&readState()==='read'&&box.value==='本位另写的未提交批语',
   'an explicit reopen returns to pending and retrieves the already-existing private draft');
 assert(/第1回合阅悉.*第1回合留中.*第1回合收回/.test(line())&&!line().includes(m.title),
   'the actual docket displays just the three proven timestamps on the current original');
 app.setViewAs(other.id);
 assert(!line().includes('回合阅悉')&&!line().includes('回合留中'),'receipt history is cleared from the visible paper on borrow');
 app.setViewAs(null);
 assert(line().includes('回合收回'),'the original holder may read the still-verifiable witness');
 const closed=screen.close();assert(!line().includes('回合收回'),'private history disappears synchronously during close animation');
 await settle(closed);
 const body=()=>tree(root).find(n=>n.tag==='div.flow').children.flatMap(n=>n.children).join('');
 const paintCount=papers;
 const expectedWorld=JSON.parse(beforeRead);
 const profileBefore=ctx.P;
 const heldFonts=()=>{
   let release,called=false;
   ctx.loadFonts=()=>{called=true;return new Promise(r=>{release=r;});};
   return {wasCalled:()=>called,release:()=>{ctx.loadFonts=async()=>{};release();}};
 };
 let font=heldFonts();
 const oldWorldOpen=screen.open(draft.id);
 timers.shift()();
 await Promise.resolve();
 assert(font.wasCalled()&&!screen.opened&&papers===paintCount,'waiting for fonts has not staged the old sheet or granted its controls');
 ctx.GM={...expectedWorld,_campaignId:'another-campaign',_timelineId:'tml_another_line',
   memorials:[{...expectedWorld.memorials[0],title:'新局题名',content:'新局当前正文'}]};
 ctx.P={...profileBefore,scenarios:[{...scene,memorials:[{...draft,title:'新局题名',content:'新局当前正文'}]}]};
 ctx.bus.emit('game:left');ctx.bus.emit('game:entered');
 font.release();
 await settle(oldWorldOpen);
 assert(!screen.opened&&!button()&&!caption()&&papers===paintCount&&!body().includes(draft.content),
   'a previous font result cannot show or certify the older original in a new campaign with the same ID');
 await open();
 assert(screen.opened&&button()&&body()==='新局当前正文','fresh opening now paints and certifies only the replacement world paper');
 await settle(screen.close());
 font=heldFonts();
 const oldViewOpen=screen.open(draft.id);
 timers.shift()();await Promise.resolve();
 assert(font.wasCalled(),'view change is exercised only after the prepared font request');
 app.setViewAs(other.id);app.setViewAs(null);
 font.release();
 await settle(oldViewOpen);
 assert(!screen.opened&&!button()&&!caption(),'borrowing and returning cannot resume an earlier opening operation');
 font=heldFonts();
 const changedPaperOpen=screen.open(draft.id);
 timers.shift()();await Promise.resolve();
 ctx.GM.memorials[0].content=ctx.P.scenarios[0].memorials[0].content='等字时正文已换';
 font.release();
 await settle(changedPaperOpen);
 assert(screen.opened&&button()&&body()==='等字时正文已换','even without a lifecycle notice the final sheet is the reread live projection, not the font request copy');
 await settle(screen.close());
 ctx.P=profileBefore;ctx.GM=JSON.parse(beforeRead);
 game.act=app.act;
 let candidate=other, modal;
 game.select.referCandidates=()=>candidate?[candidate]:[];
 ctx.zhou=()=>h('face');
 ctx.juan=options=>{let done;modal=options;return {closed:new Promise(r=>{done=r;}),close:()=>done()};};
 prof.docket.verdicts.push(['referred','交部议','选当前承办人']);
 const refer=()=>tree(root).find(n=>n.tag.startsWith('button.slip')&&n.children.includes('交部议')).props.onclick();
 const pickRefer=()=>tree(modal.content).find(n=>n.tag==='button.pick-item').props.onclick();
 D.setDraft(draft.id,'未签转呈');
 await open();
 let laterRefer=refer();
 const oldPaper=ctx.GM.memorials[0];
 ctx.GM.memorials[0]={...oldPaper,title:'同号另一纸',content:'替换原纸后的正文'};
 pickRefer();await laterRefer;
 assert(ctx.GM.memorials[0].status==='pending'&&D.draft(draft.id)==='未签转呈',
   'real former chooser cannot refer a replaced same-ID paper or remove its saved draft');
 ctx.GM.memorials[0]=oldPaper;
 await settle(screen.close());await open();
 ctx.GM.memorials[0]={...oldPaper};
 laterRefer=refer();pickRefer();await laterRefer;
 assert(ctx.GM.memorials[0].status==='pending'&&D.draft(draft.id)==='未签转呈',
   'signing binds the painted source even if another row with identical visible words arrived before the click');
 ctx.GM.memorials[0]=oldPaper;
 await settle(screen.close());await open();
 laterRefer=refer();
 candidate=null;pickRefer();await laterRefer;
 assert(oldPaper.status==='pending'&&D.draft(draft.id)==='未签转呈','candidate losing the normal active list does not receive the paper');
 candidate=other;
 laterRefer=refer();
 app.setViewAs(other.id);app.setViewAs(null);pickRefer();await laterRefer;
 assert(oldPaper.status==='pending'&&D.draft(draft.id)==='未签转呈','old chooser cannot revive after borrow and return');
 laterRefer=refer();
 await settle(screen.close());await open();pickRefer();await laterRefer;
 assert(oldPaper.status==='pending'&&D.draft(draft.id)==='未签转呈','closed and reopened screen cannot commit a detached chooser');
 let refused=false;ctx.GM.memorials.push({...oldPaper});
 try{app.act.memorial(draft.id,'approved');}catch(_){refused=true;}
 assert(refused&&oldPaper.status==='pending','ordinary core adapter rejects an ambiguous duplicate instead of signing the first row');ctx.GM.memorials.pop();
 laterRefer=refer();
 pickRefer();await laterRefer;
 assert(oldPaper.status==='referred'&&oldPaper._referredTo===other.name&&oldPaper.reply==='未签转呈'&&D.draft(draft.id)==null,
   'unchanged normal UI referral still records the chosen current recipient and consumes only its own draft');
 await settle(screen.close());
 // One failed precondition must not retire the still-unmodified paper.
 ctx.GM=JSON.parse(beforeRead);
 prof.docket.verdicts.push(['court_debate','付廷议','列入议题']);
 const verdict=label=>tree(root).find(n=>n.tag.startsWith('button.slip')&&n.children.includes(label)).props.onclick;
 const normalDebate=ctx._courtDebateMemorial;
 ctx._courtDebateMemorial=()=>{throw Error('廷议尚不能开放');};
 await open();
 const approve=verdict('准');
 await verdict('付廷议')();
 assert(ctx.GM.memorials[0].status==='pending','a failed kernel precondition leaves the actual paper unsigned');
 await approve();
 assert(ctx.GM.memorials[0].status==='approved','another button works on the same unchanged paper, without reopening');
 const summary=tree(root).find(n=>n.tag==='div.crumb.q-qi.thin').querySelector('small').textContent;
 assert(summary.includes('无待批')&&!summary.includes('未批0件'),'actual docket heading makes the zero pending state natural');
 const written=JSON.stringify(ctx.GM);
 await approve();
 assert(JSON.stringify(ctx.GM)===written,'the old successful control cannot be used twice');
 // Replaying just the consumed review token also fails independently of the
 // screen's render epoch.
 const paper=ctx.GM.memorials[0], signed=D.offerDecision({...shown(paper),status:paper.status});
 app.act.docketMemorial(paper.id,'approved',paper.reply,undefined,signed);
 let consumed=false;
 try { app.act.docketMemorial(paper.id,'approved',paper.reply,undefined,signed); } catch (_) { consumed=true; }
 assert(consumed,'a successful same-verdict write consumes the exact review token');
 const ordinary=ctx.GM.memorials[0];
 app.act.memorial(ordinary.id,'rejected','程序旧入口');
 assert(ordinary.status==='rejected'&&ordinary.reply==='程序旧入口','the separate ordinary programmatic path does not require an interactive review token');
 ctx._courtDebateMemorial=normalDebate;
 await settle(screen.close());

 // Run the real classic territory writer through the real NewUI async modal.
 for(const name of ['tm-endturn-qiaozhi.js','tm-ai-change-pathutils.js','tm-ai-change-army.js','tm-ai-change-narrative.js','generated/tm-ai-change-applier.bundle.js']){
   vm.runInContext(fs.readFileSync(path.join(ROOT,name),'utf8'),ctx,{filename:name});
 }
 const qiaozhiWriter=ctx.doQiaozhi;
 let classicCloses=0;
 ctx.closeGenericModal=()=>{classicCloses++;};
 ctx.document.querySelector=()=>null;
 ctx.formatNumber=String;
 let changes=0;
 ctx.addEB=()=>{changes++;};
 ctx.juan=options=>{
   let done=false,resolve;
   modal=options;
   return {closed:new Promise(r=>{resolve=r;}),get closing(){return done;},close(reason){if(!done){done=true;resolve(reason);}}};
 };
 const selectDocket=game.select.docket;
 game.select.docket=()=>selectDocket().map(row=>({...row,qiaozhi:ctx.GM._lostTerritories?.['旧州']?'旧州':''}));
 game.select.qiaozhi=name=>{
   const lost=ctx.GM._lostTerritories?.[name];
   return lost?{name,lostTo:lost.lostTo,turn:lost.turn,population:lost.node.population,prosperity:0,hosts:[]}:null;
 };
 const seedLost=()=>{
   ctx.GM=JSON.parse(beforeRead);
   ctx.GM._approvedMemorials=[];
   ctx.GM.memorials[0]._qiaozhiTarget='旧州';
   ctx.GM._lostTerritories={'旧州':{turn:1,lostTo:'别部',node:{population:100}}};
 };
 const askQiaozhi=()=>{
   verdict('侨置')();
   return tree(modal.content).find(n=>n.tag.startsWith('button.q-yapai')).props.onclick;
 };
 for (const [label,move] of [
   ['same-ID replacement',()=>{ctx.GM.memorials[0]={...ctx.GM.memorials[0]};}],
   ['disposition changed',()=>{ctx.GM.memorials[0].status='pending_review';}],
   ['paper version changed',()=>{ctx.GM.memorials[0].revision=2;}],
   ['different loaded world',()=>{ctx.GM=JSON.parse(JSON.stringify(ctx.GM));ctx.GM._timelineId='new-world';}],
 ]) {
   seedLost();await open();
   const confirm=askQiaozhi();move();
   const unchanged=JSON.stringify(ctx.GM);
   const before=changes;
   confirm();
   assert(JSON.stringify(ctx.GM)===unchanged&&changes===before,label+' rejects the obsolete confirmation before either land or paper is written');
   await settle(screen.close());
 }
 seedLost();await open();
 const statusBefore=JSON.stringify(ctx.GM);
 const stage=ctx._stageMemorialDecision;
 ctx._stageMemorialDecision=()=>false;
 ctx.addEB=(type,text)=>{(ctx.GM.evtLog??=[]).push({type,text});};
 askQiaozhi()();
 assert(JSON.stringify(ctx.GM)===statusBefore&&classicCloses===0,
   'a rejected paper verdict rolls back territorial state and its Chronicle event without running legacy modal callbacks');
 ctx._stageMemorialDecision=stage;
 await settle(screen.close());

 seedLost();await open();
 const mixedVersion=JSON.stringify(ctx.GM);
 ctx.doQiaozhi=(name,mode,options)=>{qiaozhiWriter(name,mode,options);};
 askQiaozhi()();
 assert(JSON.stringify(ctx.GM)===mixedVersion,
   'an older no-return territory writer cannot leave a partial decision');
 ctx.doQiaozhi=qiaozhiWriter;
 await settle(screen.close());

 seedLost();await open();
 const previous=ctx.GM, replacement=JSON.parse(JSON.stringify(previous));
 const previousPaper=JSON.stringify(previous), replacementPaper=JSON.stringify(replacement);
 ctx.addEB=(type,text)=>{
   (ctx.GM.evtLog??=[]).push({type,text});
   ctx.GM=replacement;
 };
 askQiaozhi()();
 assert(ctx.GM===replacement&&JSON.stringify(replacement)===replacementPaper&&JSON.stringify(previous)===previousPaper,
   'a synchronous context change during the territory writer does not approve another sheet or keep the old territorial change');
 await settle(screen.close());

 seedLost();await open();
 ctx.addEB=()=>{changes++;};
 const confirm=askQiaozhi();
 confirm();confirm();
 assert(ctx.GM.memorials[0].status==='approved'&&!ctx.GM._lostTerritories['旧州']&&changes===1&&ctx.GM._approvedMemorials.length===1&&classicCloses===0,
   'a live confirmed qiaozhi dismisses the same named territory and approves the same original exactly once without closing legacy modals');
 ctx.GM._lostTerritories['旧州']={turn:1,lostTo:'别部',node:{population:100}};
 assert(app.act.qiaozhi('旧州','none')===true&&classicCloses===1,
   'ordinary/legacy qiaozhi still commits through the traditional modal path');
 await settle(screen.close());
 seedLost();await open();
 const host={name:'宿主州',population:100,prosperity:60,children:[]};
 ctx.P.adminHierarchy={player:{divisions:[host]}};
 const allocating=game.select.qiaozhi;
 game.select.qiaozhi=name=>({...allocating(name),hosts:['宿主州']});
 askQiaozhi(); // The third modal choice uses the confirmed host, not the legacy DOM.
 tree(modal.content).filter(n=>n.tag.startsWith('button.q-yapai'))[2].props.onclick();
 assert(ctx.GM.memorials[0].status==='approved'&&host.population===80&&host.children[0]?.population===20,
   'actual allocated qiaozhi posts the chosen host split and signs the original in one confirmation');
 delete ctx.P.adminHierarchy;
 await settle(screen.close());
}
checkDocketScreen().then(()=>console.log('\nPASS · ' + A + ' assertions'),err=>{console.error(err);process.exitCode=1;});
