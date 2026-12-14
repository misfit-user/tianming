#!/usr/bin/env node
// Exercise the real AffinityMap, endturn lander, and atomic AI applier. The only
// model is the loopback receipt/replay fixture shared by other referee smokes.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { boot, stub, model, fixture, plain, eq, noViolations } = require('./lib-referee-stub');
const source = path.resolve(__dirname, '..');
const before = ['tm-utils.js','tm-change-queue.js','tm-indices.js','tm-relations.js','tm-help-social.js',
  'tm-ai-change-pathutils.js','tm-ai-change-army.js','tm-ai-change-narrative.js','generated/tm-ai-change-applier.bundle.js','tm-ai-apply-deaths.js','tm-endturn-apply.js'];
const after = ['tm-referee-writes.js'];
if (fs.existsSync(path.join(source,'tm-referee-write-affinity.js'))) after.push('tm-referee-write-affinity.js');
const opts = { before, after, globals:{SettlementPipeline:{register(){}}, addEB(){}, _dbg(){}, escHtml:String, getTSText:()=>''} };
const seed = () => ({
  turn:3, _campaignId:'camp', _timelineId:'tl', playerCharacterId:'pc', playerInfo:{characterId:'pc'},
  chars:[{id:'a1',name:'甲公',faction:'东府',alive:true,aliases:['大甲']},
         {id:'b1',name:'乙公',faction:'西府',alive:true},
         {id:'c1',name:'丙公',faction:'东府',alive:true},
         {id:'pc',name:'玩家甲',faction:'西府',alive:true}],
  facs:[{id:'e',name:'东府'},{id:'w',name:'西府',isPlayer:true}],
  armies:[], parties:[], classes:[], activeWars:[], evtLog:[], _aiMemory:[], rels:{旧有:{name:'旧有',value:40}},
  affinityMap:{'丙公|甲公':-3,'乙公|甲公':98}, _turnReport:[], turnChanges:{variables:[],characters:[]}
});
const params = { a:'a1', b:'b1', way:'亲近', degree:'中', reason:'两人合力修渠' };
const ref = 'affinity:a1|b1';
const real = (url='http://127.0.0.1:9/v1/messages', world=seed()) => {
  const c = boot(url,opts); c.GM=world; c.P.playerInfo={characterName:'过时开局人'};
  c.buildIndices(); return c;
};
function make(c) {
  const R=c.TM.Referee, w=R.Writes.create(), tool=w.tools.find(t=>t.name==='affinity');
  assert.ok(tool, '正式裁判亲疏写口须已登记');
  const docket=R.Docket.create([{title:'修渠'}]); docket.activate('m1');
  let round=0,id=0;
  const seen=R.seenBook(()=>true);
  return {w, next(){round++;}, read(key=ref){return R.Writes.show({seen:seen.bind('r'+(++id),round),round},key);},
    act(o={}){const receiptId='r'+(++id);return plain(tool.handler({...params,...o},{docket,round,receiptId,seen:seen.bind(receiptId,round)}));} };
}
function pair(c){return c.AffinityMap.get('甲公','乙公');}
function cannot(r,match){assert.equal(r.ok,false, JSON.stringify(r));assert.equal(r.changed,false); if(match)assert.match(r.reason,match);}
function sorted(x){if(Array.isArray(x))return x.map(sorted);return x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x;}
// Indices are disposable runtime caches, not save-owned state. Compare all
// serializable GM and P fields, including unrelated nested ledgers and memories.
function snapshot(c, exceptPair) {
  const gm=plain(c.GM), p=plain(c.P);
  delete gm._indices;delete p._indices;
  if(exceptPair) delete gm.affinityMap[exceptPair];
  return JSON.stringify(sorted({gm,p}));
}
function inconsistent() {
  const g=seed();
  g.guoku={money:100,balance:97,grain:40,ledgers:{money:{stock:71},grain:{stock:41}}};
  g.neitang={money:11,balance:22,ledgers:{money:{stock:7}}};
  g.chars.push({id:'d1',name:'故人',alive:false,dead:true,officialTitle:'旧官'});
  return g;
}
const targetKey='乙公|甲公';
const unrelatedKeyA='丙公|甲公';
async function legacyProbe() {
  const golden=require('./verify-writeback-golden');
  const c=golden.buildSandbox();
  const eb=[], memories=[];
  golden.installCommonStubs(c,eb,memories);
  const g=c.GM=golden.makeBaseGM();
  const pairRows=seed().chars.slice(0,3);
  g.chars.push(...pairRows);
  c.SettlementPipeline={register(){}};
  const load=(f)=>vm.runInContext(fs.readFileSync(path.join(source,f),'utf8'),c,{filename:f});
  load('tm-change-queue.js');load('tm-indices.js');load('tm-help-social.js');
  g.affinityMap={'乙公|甲公':90,'丙公|甲公':0};
  c.buildIndices();
  const rows=[
    {a:'大甲',b:'乙公',delta:60,reason:'旧自写',relType:'mentor'},
    {a:'甲公',b:'丙公',delta:-35,reason:'旧自写2'},
    {a:'丙公',b:'丙公',delta:13,relType:'enemy'},
    {a:'甲公',b:'丙公',delta:0},
    {a:'甲公',b:'丙公',delta:'不合数'}
  ];
  const ctx={input:{},prompt:{sc:{}},subcalls:{},results:{sc1:{...golden.makeP1(),affinity_changes:rows}},
    apply:{},followup:{},record:{},meta:{errors:[],warnings:[],timing:{},retries:{}}};
  await c.TM.Endturn.AI.apply.writeBack(ctx);
  const fact=plain({ affinity:g.affinityMap, labels:pairRows.map(ch=>ch._relationships||null), row:ctx.results.sc1.affinity_changes[0],
    faults:ctx.meta.errors, oldThirdBeforeNothing:!g.affinityMap['丙公|丙公'] });
  eq(fact.affinity, {'乙公|甲公':100,'丙公|甲公':-30,'周延儒|温体仁':-8});
  assert.equal(fact.row.a,'甲公'); assert.equal(fact.row.raw_a,'大甲');
  assert.equal(fact.labels[0]['乙公'][0].strength,60);
  assert.deepEqual(fact.labels[1]['甲公'],fact.labels[0]['乙公']);
  assert.equal(fact.labels[2],null);
  assert.equal(fact.oldThirdBeforeNothing,true);
  console.log('[legacy-affinity]',JSON.stringify(fact));
}
async function saveProbe() {
  const start = require('./smoke-start-game-data-integrity');
  const c = start.loadGame(null);
  const ranges = seed();
  c.P.ai.key = c.P.ai.url = c.P.ai.model = '';
  c.fetch = async () => { throw Error('此存读夹具不联网'); };
  if (c.TM_SaveDB) c.TM_SaveDB.save = async ()=>true;
  const sc = {id:'mini-w01-affinity',name:'亲疏存读小局',isFullyDetailed:true,keju:{tiers:[]},
    playerInfo:{characterId:'pc',characterName:'玩家甲',factionName:'西府'},
    characters:ranges.chars.map(ch=>({...ch,isPlayer:ch.id==='pc'})),factions:ranges.facs};
  try {
    c.P.scenarios.push(sc); c.doActualStart(sc.id);
    for(let i=0;i<100&&!c.__entered;i++) await new Promise(r=>setTimeout(r,20));
    assert.ok(c.__entered && c.GM.sid===sc.id);
    c.AffinityMap.set('甲公','乙公',30);
    const d=make(c);d.next();assert.ok(d.read());d.next();assert.equal(d.act().ok,true);
    assert.equal(c.AffinityMap.get('甲公','乙公'),35);
    const original = c.GM, state = JSON.parse(JSON.stringify(c._buildSaveState({format:'idb',detach:true})));
    assert.equal(state.GM.affinityMap['乙公|甲公'],35);
    await c.fullLoadGame({gameState:state},{source:'w01-affinity-smoke'});
    assert.notEqual(c.GM,original);assert.equal(c.AffinityMap.get('乙公','甲公'),35);
    assert.equal(c.GM.chars.find(ch=>ch.id==='a1')._relationships,undefined);
    assert.match(c.TM.Referee.Writes.now(ref).text,/亲疏 35$/);
  } finally { start.stop(); }
  console.log('PASS 真开局→亲疏实写→正式存档与加载→同一账户现值 35，未创建新关系账');
}
async function main() {
  if(process.argv.includes('--legacy'))return legacyProbe();
  if(!process.argv.includes('--alias-only')) {
    const c=real(undefined,inconsistent()), d=make(c);
    const was=snapshot(c,targetKey), cache=c.GM._indices;
    d.next();d.read();d.next(); const r=d.act();
    assert.ok(r.ok && r.changed && pair(c)===100);
    eq([c.GM.guoku.money,c.GM.guoku.balance,c.GM.guoku.grain,c.GM.neitang.money,c.GM.neitang.balance],
      [100,97,40,11,22], '亲疏写口不得运行财政同步（故意放入不同镜像）');
    assert.equal(snapshot(c,targetKey),was,'除了授权的双人一格，GM/P 全快照不得变');
    assert.equal(c.GM._indices,cache,'成功不刷新任何人物索引');
    assert.equal(d.w.book.size(),1);
    console.log('PASS 旧财政账、亡故人物与回合派生字段均保持，整个世界只改一格亲疏');
  }
  for(const kind of ['alias','officialTitle','prototype']){
    const g=seed(), pc=g.chars.find(ch=>ch.id==='pc');
    g.affinityMap={};
    if(kind==='alias') pc.aliases=['甲公'];
    if(kind==='officialTitle') pc.officialTitle='府尹·甲公';
    if(kind==='prototype') g.chars[0].name='constructor';
    const c=real(undefined,g),d=make(c),was=snapshot(c),target=c.GM.chars[0].name;
    assert.equal(c.canonicalizeCharName(target),target,'旧认名确实优先返回别人真名');
    d.next();const reading=d.read();d.next();const r=d.act();
    cannot(r,/玩家.*(别名|称)|归一/);
    assert.ok(!reading,'读口也不能把危险键标为合法');
    assert.equal(snapshot(c),was);assert.equal(d.w.book.size(),0);
    c.GM.turn++;c.buildIndices();
    eq(c.GM.affinityMap,{},'过一回合真实归一也不会把本笔挪给玩家');
  }
  { // Exact list, not prefix: ordinary NPC relations stay put next turn.
    const g=seed();g.chars.find(ch=>ch.id==='pc').aliases=['甲公以外'];
    const c=real(undefined,g),d=make(c);
    d.next();d.read();d.next();assert.equal(d.act().ok,true);
    c.GM.turn++;c.buildIndices();
    assert.equal(c.GM.affinityMap[targetKey],100);
    assert.ok(!Object.hasOwn(c.GM.affinityMap,'乙公|玩家甲'));
  }
  console.log('PASS 玩家旧称/官衔拆词与 NPC 真名冲突时同时拒读拒写；正常 NPC 跨回合不迁');
  if(process.argv.includes('--alias-only'))return;
  {
    const c=real(), d=make(c), initial=snapshot(c);
    d.next();cannot(d.act(),/写前先看/);assert.equal(snapshot(c),initial);
    cannot(d.act(),/同一轮/); assert.equal(d.w.book.size(),0);
    d.next();const r=d.act();
    assert.equal(r.ok,true); assert.equal(r.changed,true);assert.match(r.text,/98 → 100/);
    assert.equal(pair(c),100); assert.equal(c.AffinityMap.get('乙公','甲公'),100);
    assert.equal(c.AffinityMap.get('丙公','甲公'),-3);
    eq(d.w.book.of('m1').map(o=>[o.field,o.from,o.to]),[['affinity_changes',98,100]]);
    assert.equal(Object.hasOwn(c.GM.chars[0],'_relationships'),false);
    eq(c.GM.evtLog,[]);eq(c.GM._aiMemory,[]);
    d.next();assert.equal(d.act({a:'b1',b:'a1',again:'已到上限仍不得虚记'}).changed,false);
    d.next();assert.equal(d.act({way:'疏远',degree:'轻'}).changed,true);assert.equal(pair(c),98);
    d.next();cannot(d.act({a:'b1',b:'a1'}),/疑似重复/);
    d.next();assert.equal(d.act({a:'b1',b:'a1',again:'另一次共同防洪'}).changed,true);
    assert.equal(pair(c),100);
    console.log('PASS 跨方落同一本、先看、同轮防绕、真实进账和回执、限制、反向不重记');
  }
  {
    const c=real(),d=make(c);
    d.next();assert.ok(d.read('affinity:b1|a1'));
    c.AffinityMap.set('甲公','乙公',-98);
    d.next();cannot(d.act({way:'疏远'}),/看过以后它变了/);
    assert.equal(pair(c),-98);assert.equal(d.w.book.size(),0);
    d.next();const r=d.act({way:'疏远'}); assert.equal(pair(c),-100);assert.match(r.text,/-98 → -100/);
    console.log('PASS 对称键上的真实外部变更使本轮现值失效，读回后才允许');
  }
  {
    const bad=[
      [c=>c.GM.chars.push({id:'a2',name:'甲公',faction:'西府'}),{},/同名|分不清/],
      [c=>c.GM.chars.push({id:'a2',name:' 甲公 ',faction:'西府'}),{},/同名|归一|分不清/],
      [c=>c.GM.chars.push({id:'a2',name:' 大甲 ',faction:'西府'}),{},/归一|分不清/],
      [c=>c.GM.chars[1].name='乙|公',{},/分不清|键/],
      [()=>{}, {a:'大甲'},/未找到/],
      [()=>{}, {b:'pc'},/玩家/],
      [()=>{}, {b:'a1'},/两人|自己/],
      [()=>{}, {sideA:'w'},/写明/],
      [c=>c.GM.chars[1].dead=true,{},/已殁/],
      [c=>c.GM.affinityMap['乙公|甲公']='-95',{},/数值|坏/],
      [()=>{}, {way:'increase'},/亲近|疏远/],
      [()=>{}, {relType:'marriage'},/不收/],
      [()=>{}, {reason:' '},/缘由/]
    ];
    for(const [prep,data,reason] of bad){
      const c=real(),d=make(c);prep(c);const was=snapshot(c);
      d.next();cannot(d.act(data),reason);
      assert.equal(d.w.book.size(),0);assert.equal(snapshot(c),was);
    }
    console.log('PASS 不猜同名、归一冲突、姓名键分隔符；玩家、死者、坏旧值、额外字段不落');
  }
  for(const behavior of ['throws','no-op']){
    const c=real(),d=make(c);
    d.next();d.read();const was=snapshot(c);
    const add=c.AffinityMap.add;
    c.AffinityMap.add=(...args)=>{if(behavior==='throws'){add(...args);throw Error('fixture fault after mutation');}};
    d.next();const r=d.act();
    cannot(r,/整笔没落|没落|fault/);assert.equal(d.w.book.size(),0);
    assert.ok(!r.text.includes('已落'));assert.equal(snapshot(c),was);
  }
  console.log('PASS 写到一半抛错、底座返回却未改值：无存量副作用、无成功回执及账簿');
  {
    const c=real(undefined,inconsistent()),d=make(c);
    c.GM.turn++;
    c.GM.chars.find(ch=>ch.id==='pc').aliases=['甲公'];
    c.AffinityMap.add=()=>{}; // chosen pair b1/c1 itself is safe, but an unrelated old pair needs alias normalization
    const was=snapshot(c);
    d.next();d.read('affinity:b1|c1');d.next();cannot(d.act({a:'b1',b:'c1'}),/整笔没落/);
    assert.equal(snapshot(c),was,'回滚不能通过重建索引再搬走其它玩家别名账');
    assert.equal(c.GM.affinityMap[unrelatedKeyA],-3);
    assert.equal(c.GM.affinityMap[targetKey],98);
    assert.equal(d.w.book.size(),0);
    console.log('PASS 原子拒绝也不会触发索引搬账或现金/年例整改');
  }
  {
    const c=real(),beforeAffinity=plain(c.GM.affinityMap);
    const row={a:'甲公',b:'乙公',aId:'a1',bId:'b1',delta:-2,reason:'同件复核',expected:98,expectedPresent:true};
    const beforeMixed=snapshot(c);
    for (const extra of [{vars_delta:{声望:10}}, {affinity_changes:[row,row]},
      {_commitMode:'per-item'}, {fiscal_adjustments:[{resource:'money',delta:-3}]}, {narrative:'擅改旧路'},
      {_landAffinityChanges:false}, {affinity_changes:[{...row,relType:'marriage'}]}]) {
      const mixed=c.applyAITurnChanges({_strictValidation:true,_landAffinityChanges:true,affinity_changes:[row],...extra});
      assert.equal(mixed.ok,false,'拒混合批、额外条或字段，不能回退通用收尾');
      assert.equal(mixed.preflightRejected,true);
      assert.equal(snapshot(c),beforeMixed);
    }
    const p=c.applyAITurnChanges({_strictValidation:true,affinity_changes:[row]});
    assert.ok(p.ok);eq(c.GM.affinityMap,beforeAffinity,'旧路没有裁判开关不走同一次写口');
    const before=snapshot(c);
    const wrong=c.applyAITurnChanges({_strictValidation:true,_landAffinityChanges:true,affinity_changes:[{...row,expected:97}]});
    assert.equal(wrong.ok,false);assert.equal(snapshot(c),before,'绕过 runner 的旧值必须由落账再核');
    const ambiguous=c.applyAITurnChanges({_strictValidation:true,_landAffinityChanges:true,affinity_changes:[{...row,bId:'pc',b:'玩家甲'}]});
    assert.equal(ambiguous.ok,false);assert.equal(snapshot(c),before);
    console.log('PASS 批内部再核现值和玩家身份，无开关不抢占过回合旧路');
  }
  {
    const m=model(), tools=c=>{
      const w=c.TM.Referee.Writes.create();
      return {w, f:fixture(c,{items:[{title:'修渠'}],addTools:()=>w.tools.concat({name:'peek',description:'看二人',effect:'read',
        parameters:{type:'object',properties:{}},handler:(_,ctx)=>({ok:true,text:c.TM.Referee.Writes.show(ctx,ref).text})})})};
    };
    const script=[m.use([['open',{id:'m1'}],['peek',{}]]),m.use([['affinity',params]]),m.use([['affinity',{...params,a:'b1',b:'a1'}]]),
      m.use([['close',{id:'m1',account:'亲疏已经起变'}]]),m.say('收工')];
    const a=await stub(script), b=await stub([]);
    try{
      const ca=real(a.url,inconsistent()), cb=real(b.url,inconsistent());
      ca.AffinityMap.set('甲公','乙公',90);cb.AffinityMap.set('甲公','乙公',90);
      const was=snapshot(ca,targetKey),wasReplay=snapshot(cb,targetKey);
      const A=tools(ca),B=tools(cb);
      const t1=ca.TM.TurnRecorder,t2=cb.TM.TurnRecorder;
      t1.begin({transactionId:'first'}); const ar=await A.f.run.go(); t1.finish('committed',{transactionId:'first'});
      assert.equal(ar.stop.reason,'done'); noViolations(a);assert.equal(A.w.book.size(),1);
      const tape=plain(t1.last()); t2.replay(tape); t2.begin({transactionId:'replay'});
      const br=await B.f.run.go(); t2.finish('committed',{transactionId:'replay'});
      assert.equal(br.stop.reason,'done');assert.equal(b.seen.length,0);
      assert.equal(pair(ca),95);assert.equal(pair(cb),95);
      assert.equal(snapshot(ca,targetKey),was);assert.equal(snapshot(cb,targetKey),wasReplay);
      eq(B.w.book.list(),plain(A.w.book.list()));assert.equal(B.w.book.size(),1);
      eq(B.f.run.receipts().map(r=>r.content),plain(A.f.run.receipts().map(r=>r.content)));
    } finally {await a.close();await b.close();}
    console.log('PASS 桩模型沿真实多轮写口、倒序重复拦下、v3 从起点重放账逐条一致且不请求桩模型');
  }
  await legacyProbe();
  await saveProbe();
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
