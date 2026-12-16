'use strict';

const assert = require('node:assert/strict');
const { fixture } = require('./lib-npc-action-fixture');

function world(options = {}) {
  const c = fixture();
  c.P.time = { daysPerTurn: 1 };
  c.GM.turn = 2;
  c.GM.facs = [{ id: 'court', name: '朝廷', isPlayer: true }];
  c.GM.officeTree = [{ id: 'source', name: '甲署', authorityFactionId: 'court', publicTreasury: { money: box(80), grain: box(0), cloth: box(0) }, positions: [
    { id: 'cashier', name: '库吏', holderId: 'b', holder: '库吏', actualHolders: [{ characterId: 'b', name: '库吏' }], powers: { treasurySpend: true }, treasuryBinding: { role: 'custodian', accountRef: 'source' } }
  ] }, { id: 'dest', name: '乙署', authorityFactionId: 'court', publicTreasury: { money: box(0), grain: box(0), cloth: box(0) }, positions: [] }];
  c.GM.publicTreasuryConfig = { schema: 'tm-public-treasury/2', accounts: ['source', 'dest'].map(id => ({ id, kind: 'physical', factionId: 'court', source: { kind: 'department', id } })) };
  c.GM.documents = [{ id: 'doc-water', version: 1, kind: 'document', public: true, status: 'confirmed', factStatus: 'confirmed', organizationId: 'court', subjectId: 'water-1', content: '已核对水利材料' }];
  c.GM.memorials = [{ id: 'matter-water', version: 1, kind: 'public_work', public: true, status: 'open', organizationId: 'court', subjectId: 'water-1', allowPublicTransfer: true, transferPolicy: { allowMoney: true, maxMoney: 80, allowPartial: true }, sourceRefs: options.missing ? [] : [{ kind: 'document', id: 'doc-water', version: 1 }] }];
  c.actor('b', '库吏', { officialTitle: '库吏' });
  c.load('tm-sim-time.js');
  c.load('tm-power-lines.js');c.load('tm-political-actions.js');
  c.load('tm-npc-daily-activities.js');
  c.load('tm-npc-local-ai.js');
  return c;
}
function box(n) { return { stock: n, available: n, quota: 100, used: 0 }; }
function advance(c) { c.GM.turn += 1; c.TM.NPC.LocalAI.wake('turn'); const r = c.TM.NPC.ActionLedger.advance(c.GM); assert.equal(r.ok, true, r.reason); }
function request(c, actor, extra = {}, human = false) {
  return c.TM.NPC.LocalAI.requestPublicTransfer(actor, Object.assign({ actionId: 'evidence:' + actor.id + ':' + c.GM.turn, targetId: 'b', organizationId: 'court', fromAccount: 'source', toAccount: 'dest', amounts: { money: 10 }, purpose: '春耕水利', subjectId: 'water-1', matter: { kind: 'memorial', id: 'matter-water', version: 1 }, sourceRefs: [{ kind: 'document', id: 'doc-water', version: 1 }] }, extra), human);
}

{
  const c = world(), requester = c.actor('a', '无官申请人');
  const noBasis = c.TM.NPC.LocalAI.requestPublicTransfer(requester, { actionId: 'no-basis', targetId: 'b', organizationId: 'court', fromAccount: 'source', toAccount: 'dest', amounts: { money: 10 }, purpose: '只有用途文字' }, false);
  assert.equal(noBasis.outcome, 'blocked');
  assert.equal(noBasis.reason, 'duty_matter_reference_required');
  const submitted = request(c, requester);
  assert.equal(submitted.outcome, 'submitted');
  let plan = c.GM._npcPlans.find(p => p.id === submitted.planId);
  assert.equal(plan.task.basis.matterRef.id, 'matter-water');
  for (let i = 0; i < 12 && plan.status !== 'done'; i++) advance(c);
  assert.equal(plan.status, 'done', JSON.stringify(plan));
  assert.equal(c.GM._publicTreasuryTransfers.length, 1);
  assert.equal(c.GM._publicTreasuryTransfers[0].dutyEvidence.materialRefs[0].id, 'doc-water');
  assert.equal(c.GM.officeTree[0].publicTreasury.money.stock, 70);
  assert.equal(c.GM.officeTree[1].publicTreasury.money.stock, 10);
  assert.equal(Number(c.TM.NPC.LocalAI.wake('turn').dutyCompleted || 0), 0, 'a render or extra wake does not count a submitted phase as a new completion');
}

{
  const c = world({ missing: true }), player = c.actor('p', '玩家申请人', { isPlayer: true });
  c.GM.playerInfo = { characterId: player.id, factionId: 'court' };
  const submitted = request(c, player, { actionId: 'player-missing-material', sourceRefs: [] }, true);
  assert.equal(submitted.outcome, 'submitted');
  let plan = c.GM._npcPlans.find(p => p.id === submitted.planId);
  advance(c); // request delivery
  advance(c); // NPC asks for material
  advance(c); // response delivery
  assert.equal(plan.status, 'awaiting_agreement');
  const panel = c.TM.NPC.LocalAI.renderDutyPanel();
  assert.match(panel, /data-office-duty-plan/);
  assert.match(panel, /data-office-duty-material/);
  const stale = c.TM.NPC.ActionLedger.playerRespond(plan.id, 'accept', '旧版本补充', { expectedRevision: 0 });
  assert.notEqual(stale.outcome, 'submitted');
  const accepted = c.TM.NPC.ActionLedger.playerRespond(plan.id, 'accept', '补充已核对材料', { expectedRevision: plan.revision, sourceRefs: [{ kind: 'document', id: 'doc-water', version: 1 }], basis: { matterRef: { kind: 'memorial', id: 'matter-water', version: 1 }, sourceRefs: [{ kind: 'document', id: 'doc-water', version: 1 }], organizationId: 'court', subjectId: 'water-1' } });
  assert.equal(accepted.outcome, 'submitted', accepted.reason);
  plan = c.GM._npcPlans.find(p => p.id === plan.id);
  advance(c); advance(c); advance(c);
  plan = c.GM._npcPlans.find(p => p.id === plan.id);
  assert.equal(plan.status, 'awaiting_feedback');
  const feedback = c.TM.NPC.ActionLedger.playerRespond(plan.id, 'satisfied', '已收到实际交割');
  assert.equal(feedback.outcome, 'completed', feedback.reason);
  advance(c);
  assert.equal(plan.status, 'done');
  assert.equal(c.GM._publicTreasuryTransfers.length, 1);
  assert.equal(c.GM.officeTree[0].publicTreasury.money.stock, 70);
  const restored = JSON.parse(JSON.stringify(c.GM));
  assert.equal(restored._npcPlans.find(p => p.id === plan.id).task.basis.sourceRefs[0].id, 'doc-water');
  assert.equal(restored._publicTreasuryTransfers.length, 1);
}

{
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
  const c = world(), npc = c.actor('a','旧经办人'), player = c.actor('p','玩家请示人',{isPlayer:true});
  c.GM.playerCharacterId = player.id;
  c.GM.playerInfo = { characterId: player.id, factionId: 'court' };
  c.load('tm-player-possess.js');
  c.P.ai.key = '';
  const ledger = c.TM.NPC.ActionLedger, count = ledger.playerOfficeRequestCount;
  const blank = JSON.stringify(c.GM);
  assert.equal(count(),0);
  assert.equal(JSON.stringify(c.GM),blank,'a read does not initialize or migrate books');
  const legacy = request(c,npc,{actionId:'npc-sent-request',playerOfficeRequest:1},false);
  assert.equal(legacy.outcome,'submitted');
  assert.equal(count(),0);
  const source = 'human-officer-request';
  const r = request(c,player,{actionId:source,purpose:'合成请示内容'},true);
  assert.equal(r.outcome,'submitted');
  assert.equal(r.playerOfficeRequest,undefined,'marker remains in the original private receipt index');
  assert.equal(count(),1);
  const book = () => c.GM._npcActionState.receipts[JSON.stringify([source,'execute'])];
  assert.equal(book().playerOfficeRequest,1);
  assert.equal(request(c,player,{actionId:source,purpose:'合成请示内容'},true).duplicate,true);
  assert.equal(count(),1);
  assert.equal((c.GM._publicTreasuryTransfers||[]).length,0);
  assert.deepEqual(c.GM.officeTree.map(x=>x.publicTreasury.money.stock),[80,0]);
  c.GM = JSON.parse(JSON.stringify(c.GM));
  assert.equal(count(),1,'the actual request provenance and entry cross serialization');
  const canonical = JSON.stringify(c.GM);
  for(const bad of [
    g=>delete book().playerOfficeRequest,
    g=>book().result.operationRefs[0].id='other-message',
    g=>book().result.turn++,
    g=>g._npcPlans.push({...g._npcPlans[1],actorId:'a'}),
    g=>g._npcPlans[1].messages.push({...g._npcPlans[1].messages[0]}),
    g=>g.chars.push({...g.chars.find(x=>x.id==='p')}),
    g=>{g.playerCharacterId='a';g.playerInfo.characterId='a';g.chars.find(x=>x.id==='p').isPlayer=false;g.chars.find(x=>x.id==='a').isPlayer=true;},
  ]){
    bad(c.GM);
    const snap=JSON.stringify(c.GM);
    assert.equal(count(),0,'uncertain, duplicate, foreign or NPC-origin proof does not get a public projection');
    assert.equal(JSON.stringify(c.GM),snap);
    c.GM = JSON.parse(canonical);
  }

  function loadUi(name, exports) {
    const src=fs.readFileSync(path.join(__dirname,'../ui',name+'.js'),'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'');
    return vm.runInContext('(()=>{'+src+String.fromCharCode(10)+'return {'+exports+'};})()',c,{filename:name});
  }
  const event=new Map(), elements=[], sheets=[];
  let previewing=false;
  Object.assign(c,{
    h(tag,props,...children){const node={tag,props,children,hidden:false,textContent:'',classList:{add(){},remove(){}},addEventListener(){}};elements.push(node);return node;},
    juan(opts){
      const j={opts,closing:false,close(reason){if(j.closing)return;j.closing=true;opts.onClosing?.(reason);}};
      sheets.push(j);return j;
    },
    replaceChildren(){}, qianzi(){return {setValue(){}};}, bus:{emit(){}}, num:n=>n,
  });
  const O=loadUi('adapter/offices','COURTS,groups,departments,department,ownPublicTransferRequests,checkPublicTransferPreparation');
  let reads=0;
  const raw=O.ownPublicTransferRequests;
  O.ownPublicTransferRequests=()=>{reads++;return raw();};
  const view=loadUi('screens/offices','createOffices').createOffices({
    root:{append(){}},game:{offices:O,perspective:()=>({previewing}),on:(e,f)=>event.set(e,f),act:ledger},profile:()=>({})
  });
  const badge=elements.find(el=>el.props?.role==='status');
  assert(badge.hidden);
  view.show();assert.match(badge.textContent,/提出1件.*不代表准拨或实付/);
  const prep=elements.find(el=>el.children?.includes('核对公库请示'));
  const readiness=elements.filter(el=>el.props?.role==='status')[1];
  prep.props.onclick();assert.match(readiness.textContent,/缺明确用途、两库、金额或所属/);
  assert.doesNotMatch(badge.textContent,/合成请示内容|玩家请示人|human-officer-request/);
  const readBefore=reads;previewing=true;event.get('view:changed')();
  assert.equal(reads,readBefore,'borrowed view does not even read the private receipt index');
  assert(badge.hidden);assert.equal(badge.textContent,'');
  assert.equal(readiness.textContent,'');prep.props.onclick();assert.equal(readiness.textContent,'');
  previewing=false;event.get('view:changed')();assert(!badge.hidden);
  assert.doesNotMatch(badge.textContent,/已收回函/);
  for(let i=0;i<5&&!raw().accepted;i++)advance(c);
  event.get('game:changed')();
  assert.match(badge.textContent,/已收回函：受理1件.*不代表准拨或实付/);
  assert.doesNotMatch(badge.textContent,/实付凭据/);
  for(let i=0;i<12&&!raw().paidReceipts;i++)advance(c);
  event.get('game:changed')();
  assert.match(badge.textContent,/1件已收可核实付凭据，可能只拨了部分/);
  const ack=elements.find(el=>el.children?.includes('确认收到实付回执'));
  const saved=JSON.stringify(c.GM);
  assert(!ack.hidden);
  ack.props.onclick();
  let ask=sheets.at(-1);
  ask.close('dismiss');ask.opts.actions[0].onclick({close:ask.close});
  assert.equal(JSON.stringify(c.GM),saved,'dismiss and lingering confirmation do nothing');
  ack.props.onclick();ask=sheets.at(-1);
  previewing=true;event.get('view:changed')();previewing=false;event.get('view:changed')();
  ask.opts.actions[0].onclick({close:ask.close});
  assert.equal(JSON.stringify(c.GM),saved,'old confirmation does not revive on return from observation');
  ack.props.onclick();ask=sheets.at(-1);
  ask.opts.actions[0].onclick({close:ask.close});ask.opts.actions[0].onclick({close:ask.close});
  const ownerPlan = c.GM._npcPlans.find(p=>p.actorId==='p');
  assert.equal(ownerPlan.messages.filter(m=>m.kind==='feedback').length,1);
  assert.equal(ownerPlan.messages.at(-1).status,'in_transit','the acknowledgement itself still has to travel');
  assert.equal(c.GM._publicTreasuryTransfers.filter(r=>r.id.startsWith('local-duty:'+ownerPlan.id+':')).length,1);
  for(const name of ['game:left','game:entered']){
    event.get(name)();assert(badge.hidden);assert.equal(badge.textContent,'');view.show();
  }
  view.hide();assert(badge.hidden);assert.equal(badge.textContent,'');
}

for (const [label,expected] of [['accept','accepted'],['conditions','conditional'],['defer','deferred'],['reject','rejected']]) {
  const c = world({missing:label==='conditions'}), player=c.actor('p','当前请示人',{isPlayer:true});
  c.GM.playerCharacterId=player.id;c.GM.playerInfo={characterId:player.id,factionId:'court'};
  c.load('tm-player-possess.js');c.P.ai.key='';
  if(label==='defer') c.GM.chars.find(x=>x.id==='b').stress=95;
  if(label==='reject') c.GM.officeTree[0].positions[0].powers.treasurySpend=false;
  const r=request(c,player,{actionId:'reply-path-'+label,sourceRefs:label==='conditions'?[]:[{kind:'document',id:'doc-water',version:1}]},true);
  assert.equal(r.outcome,'submitted');
  const progress=c.TM.NPC.ActionLedger.playerOfficeRequestProgress;
  const plan=()=>c.GM._npcPlans.find(x=>x.id===r.planId);
  const reply=()=>plan().messages.find(x=>x.kind==='response');
  const waiting={submitted:1,accepted:0,conditional:0,deferred:0,rejected:0,paidReceipts:0,canAcknowledge:0};
  const compare=(data)=>assert.deepEqual(JSON.parse(JSON.stringify(progress())),data);
  compare(waiting);
  advance(c);advance(c);
  assert.equal(reply().data.response,label);
  assert.equal(reply().status,'in_transit');
  compare(waiting);
  advance(c);
  assert.equal(reply().status,'delivered');
  const received={...waiting,[expected]:1};
  compare(received);
  assert.equal((c.GM._publicTreasuryTransfers||[]).length,0);
  assert.deepEqual(c.GM.officeTree.map(x=>x.publicTreasury.money.stock),[80,0]);
  const saved=JSON.stringify(c.GM);c.GM=JSON.parse(saved);compare(received);
  for(const bad of [
    m=>{m.toId='b';},
    m=>{m.fromId='p';},
    m=>{m.sourceId='unrelated-plan';},
    m=>{m.deliveredTurn=c.GM.turn+1;},
    m=>{m.deliveredTurn=m.sentTurn;},
    m=>{plan().messages.push({...m});},
    m=>{plan().messages.push({...m,id:'npcmsg:other-valid',data:{response:'accept'}});},
    m=>{m.data.response='invented';},
  ]){
    bad(reply());const before=JSON.stringify(c.GM);compare(waiting);
    assert.equal(JSON.stringify(c.GM),before);c.GM=JSON.parse(saved);
  }
}
{
  const c=world(), player=c.actor('p','实付回证收件人',{isPlayer:true});
  c.GM.playerCharacterId=player.id;c.GM.playerInfo={characterId:player.id,factionId:'court'};
  c.load('tm-player-possess.js');c.P.ai.key='';
  const r=request(c,player,{actionId:'owned-disbursement'},true);
  assert.equal(r.outcome,'submitted');
  const status=c.TM.NPC.ActionLedger.playerOfficeRequestProgress;
  const plan=()=>c.GM._npcPlans.find(x=>x.id===r.planId);
  const delivery=()=>plan().messages.find(x=>x.kind==='delivery');
  const paid=()=>c.GM._publicTreasuryTransfers[0];
  const proof=()=>c.GM._npcActionState.receipts[JSON.stringify([plan().steps[0].id,'perform'])];
  for(let i=0;i<12&&!delivery();i++)advance(c);
  assert.equal(delivery().status,'in_transit');
  assert.equal(status().paidReceipts,0,'actual payment is not yet known to the requester');
  assert.equal(c.GM._publicTreasuryTransfers.length,1);
  assert.deepEqual(c.GM.officeTree.map(x=>x.publicTreasury.money.stock),[70,10]);
  assert.equal(proof().result.phase,'perform');
  advance(c);
  assert.equal(delivery().status,'delivered');
  assert.equal(status().paidReceipts,1,'original matched payment and delivery, seen by the original requester');
  const saved=JSON.stringify(c.GM);c.GM=JSON.parse(saved);
  const before=JSON.stringify(c.GM);
  assert.equal(status().paidReceipts,1);
  assert.equal(JSON.stringify(c.GM),before);
  for(const bad of [
    ()=>{c.GM._publicTreasuryTransfers=[];},
    ()=>{c.GM._publicTreasuryTransfers.push({...paid()});},
    ()=>{paid().dutyEvidence.matterRef.version++;},
    ()=>{paid().dutyEvidence.executionSpec.toAccount='other';},
    ()=>{paid().result.credits[0].amount--;},
    ()=>{paid().result.debits[0].resource='grain';},
    ()=>{delivery().data.operationRefs=[];},
    ()=>{delivery().toId='b';},
    ()=>{delivery().deliveredTurn=c.GM.turn+1;},
    ()=>{plan().steps.push({...plan().steps[0]});},
    ()=>{proof().result.planId='other-plan';},
    ()=>{proof().result.outcome='submitted';},
  ]){
    bad();
    const raw=JSON.stringify(c.GM);
    assert.equal(status().paidReceipts,0);
    assert.equal(status().submitted,1,'an intact sending receipt does not get rewritten or disappear');
    assert.equal(JSON.stringify(c.GM),raw);
    c.GM=JSON.parse(saved);
  }
  c.GM.officeTree[0].publicTreasury.money.stock=60;
  assert.equal(status().paidReceipts,1,'a later physical balance is not asked to replay the original subtraction');
  const L=c.TM.NPC.ActionLedger;
  for(const change of [
    ()=>{c.GM.turn++;},
    ()=>{c.GM=JSON.parse(JSON.stringify(c.GM));},
    ()=>{plan().knowledge.p.lastMessageId='wrong-receipt';},
    ()=>{plan().revision++;},
    ()=>{c.GM._endTurnCommitPending=true;},
    ()=>{c.GM.playerCharacterId='b';c.GM.playerInfo.characterId='b';},
    ()=>{c.TM.Referee={Rehearsal:{partition:()=>true}};},
  ]){
    const token=L.offerOfficeReceiptAcknowledgement();assert(token);change();
    const state=JSON.stringify(c.GM);
    assert.equal(L.acknowledgeOfficeReceipt(token),null);
    assert.equal(JSON.stringify(c.GM),state);
    c.GM=JSON.parse(saved);delete c.TM.Referee;
    assert.equal(L.acknowledgeOfficeReceipt(token),null,'old offer is never revived');
  }
  assert.equal(L.acknowledgeOfficeReceipt({}),null);
  const valid=L.offerOfficeReceiptAcknowledgement();
  assert.equal(L.acknowledgeOfficeReceipt(valid),'sent');
  assert.equal(L.acknowledgeOfficeReceipt(valid),null);
  assert.equal(L.offerOfficeReceiptAcknowledgement(),null);
  assert.equal(plan().messages.filter(m=>m.kind==='feedback').length,1);
  c.GM=JSON.parse(JSON.stringify(c.GM));
  assert.equal(L.offerOfficeReceiptAcknowledgement(),null,'resuming cannot acknowledge the already-sent original feedback twice');
  assert.equal(c.GM._publicTreasuryTransfers.length,1);
}
{
  const c=world(), player=c.actor('p','两件都已到的原请求人',{isPlayer:true});
  c.GM.playerCharacterId=player.id;c.GM.playerInfo={characterId:player.id,factionId:'court'};
  c.load('tm-player-possess.js');c.P.ai.key='';
  const L=c.TM.NPC.ActionLedger;
  for(const id of ['two-requests-a','two-requests-b'])assert.equal(request(c,player,{actionId:id},true).outcome,'submitted');
  for(let i=0;i<18&&L.playerOfficeRequestProgress().canAcknowledge!==2;i++)advance(c);
  assert.equal(L.playerOfficeRequestProgress().canAcknowledge,2);
  assert.equal(L.offerOfficeReceiptAcknowledgement(),null,'do not pick a plan by display order');
}
{
  const c=world(), player=c.actor('p','无官本位申请者',{isPlayer:true});
  c.GM.playerCharacterId=player.id;c.GM.playerInfo={characterId:player.id,factionId:'court'};
  c.load('tm-player-possess.js');c.P.ai.key='';
  const g=c.GM, inspect=c.TM.NPC.LocalAI.officeRequestPreparation;
  const unchanged=(expected)=>{
    const before=JSON.stringify(g);assert.equal(inspect(),expected);assert.equal(JSON.stringify(g),before);
    assert.equal(g._npcPlans.length,0);assert.equal((g._publicTreasuryTransfers||[]).length,0);
  };
  const matters=g.memorials, docs=g.documents;
  g.memorials=[];g.documents=[];unchanged('no-material');
  g.documents=docs;unchanged('no-matter');g.memorials=matters;unchanged('missing-terms');
  Object.assign(g.memorials[0],{requestedAmount:10,purpose:'合成核办用途',fromAccount:'source',toAccount:'dest'});
  unchanged('check-ready');
  const correct=JSON.stringify(g);
  function resume(){Object.assign(g,JSON.parse(correct));}
  const bad=[
    ['missing-terms',()=>{g.memorials[0].private=true;}],
    ['unverified-material',()=>{g.documents[0].secret=true;}],
    ['unverified-material',()=>{g.documents[0].version++;}],
    ['unverified-material',()=>{g.officeTree[1].publicTreasury.money=g.officeTree[0].publicTreasury.money;}],
    ['unverified-material',()=>{g.publicTreasuryConfig.accounts[1].source.id='source';}],
    ['unverified-material',()=>{g.publicTreasuryConfig.accounts[1].factionId='neighbor';}],
    ['no-recipient',()=>{g.officeTree[0].positions[0].actualHolders[0].appointedTurn=g.turn+1;}],
    ['no-recipient',()=>{g.officeTree[0].positions[0].treasuryBinding.accountRef='dest';}],
    ['no-recipient',()=>{g.chars.find(x=>x.id==='b')._retired=true;}],
    ['no-recipient',()=>{g.officeTree[0].positions[0].actualHolders[0].disabled=true;}],
    ['no-recipient',()=>{const matter=g.memorials[0],pos=g.officeTree[0].positions[0];delete matter.transferPolicy;matter.allowPublicTransfer=false;
      matter.requestedTransfer={resource:'money',requestedAmount:10};pos.publicTransferDecision={allowDecision:true,maxMoney:10,accountRefs:['other']};}],
    ['several-recipients',()=>{const position=g.officeTree[0].positions[0],other=c.actor('c','同辖在任者',{officialTitle:'库吏副'});g.officeTree[0].positions.push({...position,id:'second-cashier',name:'库吏副',holderId:other.id,holder:other.name,actualHolders:[{characterId:other.id,name:other.name}]});}],
    ['unavailable',()=>{g.chars.push({...g.chars.find(x=>x.id==='p')});}],
  ];
  for(const [expected,change] of bad){change();unchanged(expected);resume();}
  let late=0;
  for(let i=0;i<9;i++)g.memorials.push({...g.memorials[0],id:'other-material-'+i});
  for(let i=0;i<1000;i++)g.memorials.push({get id(){late++;return 'late-matter-'+i;}});
  assert.equal(inspect(),'several-matters');
  assert.equal(late,0,'prep stops after finding enough visible possible matters, no repeated full render scan');
}
console.log('PASS office-duty-evidence: original source, player receipt views, delivered replies, physical payment trace and read-only preparation; feedback/save intact');
