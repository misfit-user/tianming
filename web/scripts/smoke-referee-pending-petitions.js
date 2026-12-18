'use strict';
// Small offline first-play path: real NPC submission, the actual referee confirmation,
// atomic storage slots, and the original slot reader. Heavy world construction is fixture data.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {enter}=require('./lib-referee-rehearsal-storage');
const source=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const plain=raw=>JSON.parse(JSON.stringify(raw));
const noop=()=>{};
async function run(){
  const w=await enter(),{c,B,game:g,db}=w;
  c.load('tm-memorials.js');c.renderMemorials=noop;
  const code=source('tm-save-lifecycle.js'),a=code.indexOf('var _origGenMem=generateMemorials;'),b=code.indexOf('// 8. 查漏',a);
  assert(a>=0&&b>a);
  vm.runInContext(code.slice(a,b),c,{filename:'original refresh wrapper'});
  const actor=g.chars.find(o=>o.id==='a'),ruler=g.chars.find(o=>o.id===g.playerCharacterId);
  const submit=(actionId,body,targetId=ruler.id)=>{
    const r=c.NpcBehaviorRegistry.execute(actor,{actionId,behaviorType:'petition',actorId:actor.id,targetId,title:'请校原卷',content:body});
    assert.equal(r.outcome,'submitted',JSON.stringify(r));
    const p=g.memorials.find(m=>m.id===r.operationRefs[0].id);
    assert(p&&p.content===body&&p._actionId===r.actionId);return p;
  };
  const old=submit('fixture:ordinary-refresh','普通刷新对照，不改变原流程。');
  c.generateMemorials();assert(!g.memorials.includes(old),'ordinary missing-key refresh behaves exactly as before');
  const first=submit('fixture:verified-paper','请校第一册原文，尚未核完。');
  const held=submit('fixture:hold-paper','请校第二册原文，尚未核完。');
  c._holdMemorial(held.id,'留中待校');assert.equal(held.reply,'留中待校');
  const wrong=submit('fixture:other-seat','另一本递给别人。','b');
  assert(wrong);
  const altered=submit('fixture:changed-paper','此本的原文清楚。');altered.content='修过之后无原回执。';
  const doubled=submit('fixture:duplicate-paper','同号两原件不能按第一件猜。');
  g.memorials.push({...doubled,content:'同号第二件。'});
  const finished=submit('fixture:finished-paper','已经裁结不应当作未决。');
  finished.status='approved';finished.reviewed=true;
  const originals=plain([first,held]),receipts=originals.map(p=>plain(g._npcActionState.receipts[JSON.stringify([p._actionId,'execute'])]));
  const s=[];
  const h=(tag,...children)=>({tag,children:children.flat(Infinity)});
  const ports={h,replaceChildren(n,...rows){n.children=rows.flat(Infinity);},juan(opts){
    const sheet={opts,closing:false,close(why){if(sheet.closing)return;sheet.closing=true;opts.onClosing?.(why);}};
    s.push(sheet);return sheet;
  }};
  const ui=source('ui/screens/referee-rehearsal.js').replace(/^import .*$/gm,'').replace(/^export /gm,'');
  const open=vm.runInContext('(ports=>{const {h,replaceChildren,juan}=ports;'+ui+'\nreturn openRehearsalTurn;})',c)(ports);
  const port={isWorld:B.isWorld,request:B.request,advance:B.run,cancel:B.stop};
  assert(open({refereeTrial:port,on:()=>noop}));
  const confirm=s.at(-1);assert.equal(confirm.opts.actions[0].label,'确认预演本回合');
  await confirm.opts.actions[0].onclick({close:confirm.close});
  const response=JSON.stringify(s.at(-1).opts.content);
  assert.match(response,/写入预演存档/,w.errors.join('\n'));
  const check=x=>{
    assert.deepEqual(plain(x.memorials),originals,'only the two original, still-pending papers remain unchanged');
    assert.deepEqual(originals.map(p=>plain(x._npcActionState.receipts[JSON.stringify([p._actionId,'execute'])])),receipts);
    assert.equal(x.turn,2);
    assert.doesNotMatch(JSON.stringify(x.shijiHistory),/请校第一册原文|请校第二册原文|同号第二件/);
  };
  check(g);
  for(const id of ['autosave','slot_0'])check((await db.api.load(id)).gameState.GM);
  submit('fixture:next-unresolved-paper','下期开始新增、仍未完成的原件。');
  const beforeAbort=plain(g.memorials),disk=[...w.worldBooks.backings.entries()].find(([name])=>name.startsWith('tianming_referee_rehearsal_v1_'))[1];
  const pending=()=>disk.transactions.find(t=>t.mode==='readwrite'&&!t.finished&&!t.aborted);
  async function nextWrite(){
    const until=Date.now()+4000;
    while(!pending()&&Date.now()<until)await new Promise(r=>setImmediate(r));
    assert(pending(),'expected original IDB write');
    return pending();
  }
  disk.options.holdWrites=true;
  const sealing=B.run(B.request().ticket);
  (await nextWrite()).complete(); // original before-turn checkpoint
  const pair=await nextWrite();assert.equal(c.GM.turn,3);
  assert.deepEqual(plain(c.GM.memorials),beforeAbort);
  pair.abort();
  const aborted=await sealing;assert.equal(aborted.state,'rolled-back');
  assert.equal(c.GM.turn,2);
  assert.deepEqual(plain(c.GM.memorials),beforeAbort,'aborted dual write restores the in-memory original papers');
  disk.options.holdWrites=false;
  for(const id of ['autosave','slot_0'])check((await db.api.load(id)).gameState.GM);
  const requests=w.asks();
  c.fullLoadGame=async ({gameState})=>{c.GM=gameState.GM;c.P=gameState.P;c._tmLoadGen++;return true;};
  c.closeSaveManager=noop;
  assert(await c.SaveManager.loadFromSlot(0));
  check(c.GM);assert.equal(B.request().ready,false,'a saved paper does not restore trial permission');
  assert.equal(w.asks(),requests);assert.equal(w.online(),0);
  console.log('PASS submitted NPC originals: real petition, held paper, isolated confirmation, double slot, original slot reload.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
