#!/usr/bin/env node
// smoke-memorial-reply-stable-id.js — 奏疏批复卡死修复回归
//   bug: genMemorialsAI 异步 `GM.memorials = localMems` 整组替换数组后·按钮里旧数字下标错位·
//        _approveMemorial(idx) 取 GM.memorials[idx]=undefined → if(!m)return 静默·点批复无反应。
//   fix: 按钮改传稳定 id·_memResolve 按 id 解析(回退数字下标)·数组重排/替换后仍命中正确奏疏。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.resolve(__dirname, '..');
let A = 0;
function assert(c, m) { if (!c) throw new Error('FAIL: ' + m); A++; console.log('  ✓ ' + m); }

const dom = {};
let _uid = 0;
const ctx = {
  console, Math, JSON, RegExp, Array, Object, String, Number, Boolean, parseInt, parseFloat, isNaN, isFinite, Date,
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
ctx.TM={Referee:{Writes:{}}};
for(const f of ['tm-seat.js','tm-political-actions.js','tm-referee-pending.js']){
 vm.runInContext(fs.readFileSync(path.join(ROOT,f),'utf8'),ctx,{filename:f});
}
const draft={id:'initial-petition',turn:1,to:'在位者',from:'本朝具名呈者',title:'合成首折',content:'合成首折正文',status:'pending'};
const named={id:'head',name:'在位者',factionId:'court',faction:'朝廷',isPlayer:true,alive:true};
const sender={id:'author',name:draft.from,factionId:'court',faction:'朝廷',alive:true};
const other={id:'other',name:'另一任者',factionId:'court',faction:'朝廷',alive:true};
const faction={id:'court',name:'朝廷',isPlayer:true,leaderId:named.id,leader:named.name};
const scene={id:'sc-fixed-test',memorials:[draft]};
const m={...draft,_sid:scene.id};
Object.assign(G,{running:true,turn:1,sid:scene.id,playerCharacterId:named.id,playerInfo:{characterId:named.id,factionId:faction.id},
 chars:[named,sender,other],facs:[faction],memorials:[m]});
ctx.P.scenarios=[scene];
ctx.bus={on(){},emit(){}};
ctx.select={perspective(as){return {previewing:!!as};}};
const source=fs.readFileSync(path.join(ROOT,'ui/adapter/game.js'),'utf8').split('export const game =')[0].replace(/^import .*$/gm,'');
const app=vm.runInContext('(()=>{'+source+'\nreturn {docket,setViewAs};})()',ctx,{filename:'actual-ui-game-adapter'});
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

console.log('\nPASS · ' + A + ' assertions');
