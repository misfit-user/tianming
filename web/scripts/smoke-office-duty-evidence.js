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

async function retainedOfficeReceiptUI() {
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
  const legacy = request(c,npc,{actionId:'npc-sent-request',playerOfficeRequest:1,sourceRefs:[]},false);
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
    h(tag,props,...children){const node={tag,props,children,hidden:false,style:{},textContent:'',classList:{add(){},remove(){}},addEventListener(){}};elements.push(node);return node;},
    juan(opts){
      const j={opts,closing:false,close(reason){if(j.closing)return;j.closing=true;opts.onClosing?.(reason);}};
      sheets.push(j);return j;
    },
    replaceChildren(){}, qianzi(){return {setValue(){}};}, bus:{emit(){}}, num:n=>n, xiang:()=>[],
    ce({onclose}){const b={left:{},right:{},opened:false,open(){b.opened=true;},close(){b.opened=false;onclose();}};return b;},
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
  assert(badge.hidden);assert.equal(badge.textContent,'');assert.equal(badge.style.display,'none');
  const prepRow=elements.find(el=>el.props===prep||el.children?.includes(prep));assert.equal(prepRow.style.display,'none');
  assert.equal(readiness.textContent,'');prep.props.onclick();assert.equal(readiness.textContent,'');
  previewing=false;event.get('view:changed')();assert(!badge.hidden);
  assert.doesNotMatch(badge.textContent,/已收回函/);
  for(let i=0;i<5&&!raw().accepted;i++)advance(c);
  event.get('game:changed')();
  assert.match(badge.textContent,/已收回函：受理1件.*不代表准拨或实付/);
  assert.doesNotMatch(badge.textContent,/实付凭据/);
  // Reject one real NPC action draft after it has both moved money and
  // prepared its pending witness. The production guard must restore both.
  const guards=c.TM.AIChange.WriteGuards, cash=()=>c.GM.officeTree.map(x=>x.publicTreasury.money.stock);
  const initialCash=cash();
  let injected=false;
  c.TM.AIChange.WriteGuards={...guards,runAtomicMutation(mutator){
    return guards.runAtomicMutation(snapshot=>{
      const result=mutator(snapshot);
      if(!injected&&c.GM._npcPlans.some(p=>p._pendingOfficePayment)){
        injected=true;
        assert.deepEqual(cash(),[initialCash[0]-10,initialCash[1]+10]);
        return {ok:false,reason:'test: reject verified payment draft before commit'};
      }
      return result;
    });
  }};
  for(let i=0;i<12&&!injected;i++)advance(c);
  c.TM.AIChange.WriteGuards=guards;
  assert(injected);
  assert.deepEqual(cash(),initialCash);
  assert.equal((c.GM._publicTreasuryTransfers||[]).length,0);
  assert(!c.GM._npcPlans.some(p=>p._pendingOfficePayment||p.messages.some(m=>m.kind==='delivery')));
  for(let i=0;i<12&&!raw().paidReceipts;i++)advance(c);
  event.get('game:changed')();
  assert.match(badge.textContent,/1件已收可核实付凭据，可能只拨了部分/);
  const ack=elements.find(el=>el.children?.includes('确认收到实付回执'));
  const planNow=()=>c.GM._npcPlans.find(p=>p.actorId==='p');
  const proofId=planNow().steps[0].operationRefs.find(r=>r.kind==='public_transfer').id;
  const originalMail=()=>c.GM.letters.find(l=>l.npcMessageId===planNow().messages.find(m=>m.kind==='delivery').id);
  const physical=()=>c.GM.officeTree.map(x=>x.publicTreasury.money.stock);
  const beforeRing=physical();
  const duty=()=>c.TM.NPC.LocalAI, clerk=()=>c.GM.chars.find(x=>x.id==='b');
  const quota=()=>duty().dutyEvidence(planNow().task,clerk());
  function sameBudget() {
    const q=quota().quota;
    assert.deepEqual([q?.limit,q?.used,q?.remaining],[80,10,70],'the original debit stays in the matter limit');
  }
  function bookUnrelated(i, fault) {
    return c.TM.PublicTreasury.transfer({game:c.GM,from:i%2?'dest':'source',to:i%2?'source':'dest',
      amounts:{money:0.01},transactionId:'normal-office-ring:'+i,_faultInjector:fault});
  }
  for(let i=0;i<498;i++) assert.equal(bookUnrelated(i).ok,true);
  const noCarry=c.GM._publicTreasuryDutyCarry;
  delete c.GM._publicTreasuryDutyCarry;
  sameBudget(); // old but complete history is still read without any new side effect
  assert.equal(c.GM._publicTreasuryDutyCarry,undefined);
  if(noCarry)c.GM._publicTreasuryDutyCarry=noCarry;
  assert.equal(bookUnrelated(498).ok,true);
  assert.equal(c.GM._publicTreasuryTransfers.length,500);
  sameBudget();
  assert(c.GM._publicTreasuryTransfers.some(x=>x.id===proofId),'499 later receipts leave the genuine payment in the capped ledger');
  assert.equal(raw().canAcknowledge,1);
  const beforeFault=JSON.stringify(c.GM);
  assert.equal(bookUnrelated(499,()=>{throw Error('debit interrupted');}).reason,'transaction-rolled-back');
  assert.equal(JSON.stringify(c.GM),beforeFault,'a failed real public transfer neither clips history nor changes the original proof');
  const service=c.TM.PublicTreasury;
  assert.equal(service.recordLiability({game:c.GM,id:'ordinary-small-debt',allocations:[{ref:'source',amounts:{money:1}}]}).ok,true);
  const liabilityBefore=JSON.stringify(c.GM);
  let attemptedClip=false;
  const failedDebt=service.repayLiability({
    game:c.GM,id:'ordinary-small-debt',transactionId:'retry-debt',_faultInjector(){
      attemptedClip=true;
      assert(!c.GM._publicTreasuryTransfers.some(x=>x.id===proofId));
      sameBudget();
      throw Error('must restore both recent and carried side of the accounts');
    }
  });
  assert(attemptedClip);
  assert.equal(failedDebt.reason,'liability-payment-rolled-back');
  assert.equal(JSON.stringify(c.GM),liabilityBefore);
  sameBudget();
  c.GM=JSON.parse(beforeFault);
  assert.equal(bookUnrelated(499).ok,true);
  assert.equal(c.GM._publicTreasuryTransfers.length,500);
  assert(!c.GM._publicTreasuryTransfers.some(x=>x.id===proofId),'the 500th later transfer naturally trims the original');
  assert.deepEqual(physical(),beforeRing,'the balanced unrelated transfers never repeat the duty payment');
  sameBudget();
  const local = new Map(), blankElement = ()=>({style:{},classList:{add(){}}});
  Object.assign(c,{
    localStorage:{getItem:k=>local.get(k)??null,setItem:(k,v)=>local.set(k,String(v)),removeItem:k=>local.delete(k)},
    _$:blankElement, deepClone:o=>JSON.parse(JSON.stringify(o)), Blob, TextEncoder, TextDecoder,
    toast(message){if(/加载失败|展卷失败|存档异常/.test(message)) console.warn(message);},
    showLoading(){}, hideLoading(){}, enterGame(){}, renderGameState(){},
    renderOfficeTree(){}, renderBiannian(){}, renderMemorials(){}, renderJishi(){},
  });
  for(const file of ['tm-utils.js','tm-memorials.js','tm-huji-engine.js','tm-patches-start.js','tm-storage.js',
    'tm-save-stable-id-migration.js','tm-save-world-validation.js','tm-save-lifecycle.js','tm-save-manager.js']) c.load(file);
  Object.assign(c,{_$:blankElement, showLoading(){}, hideLoading(){}, closeSaveManager(){}});
  c.toast=message=>{if(/加载失败|展卷失败|存档异常/.test(message)) console.warn(message);};
  for(let i=0;i<2;i++) {
    const oldWorld=c.GM;
    assert.equal(await c.SaveManager.saveToSlot(2,'原款待收悉'),true);
    assert.equal(await c.SaveManager.loadFromSlot(2),true);
    assert.notEqual(c.GM,oldWorld,'the production save lifecycle must activate the reopened world');
    assert.deepEqual(physical(),beforeRing);
    sameBudget();
  }
  event.get('game:changed')();
  assert.equal(raw().canAcknowledge,1,'the original pending payment must remain receivable after natural clipping and reopen');
  assert.equal(ledger.playerOfficeLetterReplyable(originalMail()),true);
  assert.equal(c.GM._npcPlans.filter(p=>p._pendingOfficePayment).length,1,'retain only the pending named human matter');
  c.load('tm-hongyan-office.js');c.renderLetterPanel=()=>{};
  c.turnTag=String;
  const mailUI=loadUi('adapter/letters','inbox,thread,letter,planChoices');
  const mailId=originalMail().id;
  assert.equal(mailUI.inbox().fresh.find(row=>row.id===mailId).can.reply,true);
  assert.equal(mailUI.thread(originalMail().from).find(row=>row.id===mailId).can.reply,true);
  assert.equal(mailUI.letter(mailId).can.reply,true);
  assert.equal(mailUI.planChoices(mailId)[0][0],'ack');
  const saved=JSON.stringify(c.GM);
  c.GM.memorials[0].transferPolicy.maxMoney=10; // The proved original already used the entire current allowance.
  const denied=ledger.ingest({
    ...planNow().task,actionId:'old-exhausted-matter-cannot-pay',step:'transfer',dutyRequest:true,organizationId:'court',
    behaviorType:'office_duty',actorId:clerk().id,targetId:'p',actingPositionId:'cashier',amounts:{money:1}
  },'local-office-duty');
  assert.equal(denied.reason,'duty_amount_exceeds_remaining','the existing real payment writer must not rerelease exhausted quota');
  assert.deepEqual(physical(),beforeRing);
  assert(!c.GM._publicTreasuryTransfers.some(x=>x.id==='old-exhausted-matter-cannot-pay:execute'));
  c.GM=JSON.parse(saved);
  delete c.GM._publicTreasuryDutyCarry;
  assert.equal(quota().reason,'duty_quota_unknown','a full older ring alone cannot establish a clean old cumulative budget');
  assert.equal(c.GM._publicTreasuryDutyCarry,undefined,'reading must not guess or backfill the missing amount');
  // Existing named records use their own known birth, not the new
  // request's turn. They do not require a fabricated duty-matter receipt.
  advance(c);
  for (const [kind,store,field] of [['memorial','memorials','turn'],['task','tasks','createdTurn'],
      ['work_item','workItems','createdTurn'],['document','documents','createdTurn']]) {
    const id='new-'+kind+'-after-old-ring';
    const row={...c.GM.memorials[0],id,[field]:c.GM.turn,transferPolicy:{allowMoney:true,maxMoney:7}};
    (c.GM[store]??=[]).push(row);
    const original={...planNow().task,basis:{...planNow().task.basis,matterRef:{kind,id,version:1}},amounts:{money:7}};
    let q=duty().dutyEvidence(original,clerk());
    assert.equal(q.ok,true,kind+': '+q.reason);
    assert.deepEqual([q.quota.used,q.quota.remaining],[0,7],kind);
    const submitted=request(c,c.GM.chars.find(x=>x.id==='p'),{
      actionId:'request-'+id,matter:{kind,id,version:1},amounts:{money:7}
    },true);
    assert.equal(submitted.outcome,'submitted',kind+': '+submitted.reason);
    for(const old of [c.GM._publicTreasuryTransfers[0].turn,undefined,c.GM.turn+1,String(c.GM.turn)]) {
      row[field]=old;
      q=duty().dutyEvidence(original,clerk());
      assert.equal(q.reason,'duty_quota_unknown',kind+' has no proved birth after the missing history');
    }
  }
  assert.equal(c.GM._npcDutyMatterReceipts,undefined,'ordinary named originals do not create birth receipts on lookup');
  // A real NPC petition writer persists the same creation clock; only
  // the externally granted fiscal policy/material linkage is a fixture.
  const author=c.actor('new-late-petitioner','新来上疏人');
  assert.equal(c.execute(author,'petition',{actionId:'late-real-petition',intent:'新报水利请示'}),true);
  const petition=c.GM.memorials.find(row=>row._actionId==='late-real-petition');
  assert.equal(petition.createdTurn,c.GM.turn);
  assert.equal(petition.turn,c.GM.turn);
  Object.assign(petition,{
    public:true,organizationId:'court',subjectId:'water-1',transferPolicy:{allowMoney:true,maxMoney:7},
    sourceRefs:[{kind:'document',id:'doc-water',version:1}]
  });
  const realTask={...planNow().task,basis:{...planNow().task.basis,matterRef:{kind:'memorial',id:petition.id,version:1}},amounts:{money:3}};
  const realQuota=duty().dutyEvidence(realTask,clerk()).quota;
  assert.deepEqual([realQuota?.kind,realQuota?.limit,realQuota?.used,realQuota?.remaining],['finite_total',7,0,7]);
  const namedPay=ledger.ingest({
    ...realTask,actionId:'pay-late-real-petition',step:'transfer',dutyRequest:true,organizationId:'court',
    behaviorType:'office_duty',actorId:clerk().id,targetId:'p',actingPositionId:'cashier'
  },'local-office-duty');
  assert.equal(namedPay.outcome,'completed',namedPay.reason);
  assert.equal(c.GM._publicTreasuryTransfers.at(-1).dutyEvidence.matterRef.id,petition.id);
  assert.equal(duty().dutyEvidence(realTask,clerk()).quota.remaining,4,'real spending remains in the new named matter limit');
  // The same older save can still approve an actually new sourced matter:
  // its writer's unique birth receipt is later than the old cutoff.
  advance(c);
  c.GM.officeTree[0].positions[0].publicTransferDecision={allowDecision:true,maxMoney:7};
  const newOwner=c.GM.chars.find(x=>x.id==='p');
  const newTerms={actionId:'new-matter-after-cutoff',targetId:'b',organizationId:'court',fromAccount:'source',toAccount:'dest',
    amount:7,purpose:'独立新事项',subjectId:'water-1',sourceRefs:[{kind:'document',id:'doc-water',version:1}]};
  const born=duty().createDutyMatter(newOwner,newTerms,true);
  assert.equal(born.outcome,'submitted',born.reason);
  const newCase=request(c,newOwner,{...newTerms,amounts:{money:7},matter:{kind:'duty_matter',id:born.matterId,version:1}},true);
  assert.equal(newCase.outcome,'submitted',newCase.reason);
  const newRow=()=>c.GM._npcDutyMatters.find(x=>x.id===born.matterId);
  for(let i=0;i<4&&!newRow().transferDecision;i++)advance(c);
  assert(newRow().transferDecision,'real receipt went through the authorised official');
  const freshTask=c.GM._npcPlans.find(x=>x.id===newCase.planId).task;
  const fresh=duty().dutyEvidence(freshTask,clerk());
  assert.equal(fresh.ok,true,fresh.reason);
  assert.deepEqual([fresh.quota.used,fresh.quota.remaining],[0,7]);
  c.GM._npcDutyMatterReceipts.push({...c.GM._npcDutyMatterReceipts.at(-1)});
  assert.equal(duty().dutyEvidence(freshTask,clerk()).reason,'duty_quota_unknown','ambiguous old coverage cannot be reset by this matter');
  c.GM=JSON.parse(saved);
  for(const [label, change] of [
    ['older save without payment evidence',()=>{delete planNow()._pendingOfficePayment;}],
    ['wrong payment number',()=>{planNow()._pendingOfficePayment.transfer.id='different-transfer';}],
    ['wrong delivery number',()=>{planNow()._pendingOfficePayment.messageId='different-letter';}],
    ['wrong amount',()=>{planNow()._pendingOfficePayment.transfer.result.credits[0].amount-=1;}],
    ['duplicate recent payment',()=>{
      const transfer=planNow()._pendingOfficePayment.transfer;
      c.GM._publicTreasuryTransfers.splice(-2,2,transfer,{...transfer});
    }],
    ['wrong linked recipient',()=>{originalMail().toId='a';}],
  ]) {
    change();
    const unchanged=JSON.stringify(c.GM);
    assert.equal(ledger.offerOfficeReceiptAcknowledgement(),null,label);
    assert.equal(ledger.playerOfficeLetterReplyable(originalMail()),false,label);
    assert.equal(mailUI.thread(originalMail().from).find(row=>row.id===mailId)?.can.reply??false,false,label);
    assert.equal(mailUI.planChoices(mailId),null,label);
    c.sendLetter({replyingTo:mailId,content:'收悉原件',planChoice:'ack'});
    assert.equal(JSON.stringify(c.GM),unchanged,label+' an earlier visible button cannot override the live writer');
    c.GM=JSON.parse(saved);
  }
  c.sendLetter({replyingTo:originalMail().id,content:'收悉原件',planChoice:'ack'});
  assert.equal(planNow().messages.filter(m=>m.kind==='feedback').length,1);
  assert.equal(planNow()._pendingOfficePayment,undefined,'normal Hongyan acknowledgement consumes only pending evidence');
  assert.equal(raw().paidReceipts,1,'normal Hongyan acknowledgement preserves the verified painted progress after trimming');
  assert.equal(raw().canAcknowledge,0,'historical progress does not restore a reply button');

  assert.deepEqual(physical(),beforeRing);
  c.GM=JSON.parse(beforeFault);
  assert.equal(c.GM._publicTreasuryTransfers.find(r=>r.id===proofId)?.id,proofId);
  c.sendLetter({replyingTo:originalMail().id,content:'裁剪前已收悉',planChoice:'ack'});
  assert.equal(raw().paidReceipts,1);
  assert.equal(bookUnrelated(499).ok,true);
  assert.equal(raw().paidReceipts,1,'a live-ring acknowledgement also retains progress when the later 500th transfer clips it');
  assert.equal(raw().canAcknowledge,0);
  c.GM=JSON.parse(saved);
  event.get('game:changed')();
  assert(!ack.hidden);assert.equal(ack.style.display,'');
  ack.props.onclick();
  let ask=sheets.at(-1);
  ask.close('dismiss');ask.opts.actions[0].onclick({close:ask.close});
  assert.equal(JSON.stringify(c.GM),saved,'dismiss and lingering confirmation do nothing');
  ack.props.onclick();ask=sheets.at(-1);
  previewing=true;event.get('view:changed')();assert.equal(ack.style.display,'none');
  previewing=false;event.get('view:changed')();
  ask.opts.actions[0].onclick({close:ask.close});
  assert.equal(JSON.stringify(c.GM),saved,'old confirmation does not revive on return from observation');
  ack.props.onclick();ask=sheets.at(-1);
  ask.opts.actions[0].onclick({close:ask.close});ask.opts.actions[0].onclick({close:ask.close});
  const ownerPlan = c.GM._npcPlans.find(p=>p.actorId==='p');
  assert.equal(ownerPlan.messages.filter(m=>m.kind==='feedback').length,1);
  assert.equal(ownerPlan.messages.at(-1).status,'in_transit','the acknowledgement itself still has to travel');
  assert(!c.GM._publicTreasuryTransfers.some(r=>r.id===proofId),'acknowledging never recreates the original transfer');
  assert.deepEqual(physical(),beforeRing);
  assert.equal(ownerPlan._pendingOfficePayment,undefined,'the confirmed UI path also drops the pending witness');
  assert.equal(await c.SaveManager.saveToSlot(2,'原款已收悉'),true);
  assert.equal(await c.SaveManager.loadFromSlot(2),true);
  assert.equal(planNow()._pendingOfficePayment,undefined,'the next save cannot revive a spent witness');
  assert.equal(planNow().messages.filter(m=>m.kind==='feedback').length,1);
  assert.equal(raw().paidReceipts,1,'the real slot reopen preserves acknowledged progress without restoring a reply');
  assert.equal(raw().canAcknowledge,0);
  assert.equal(ledger.offerOfficeReceiptAcknowledgement(),null);
  const afterAck=JSON.stringify(c.GM);
  for(const change of [
    ()=>delete planNow()._acknowledgedOfficePayment,
    ()=>{planNow().messages.find(m=>m.kind==='feedback').data.paymentMessageId='other-delivery';},
    ()=>{planNow()._acknowledgedOfficePayment.transfer.result.debits[0].amount-=1;},
  ]) {
    change();
    assert.equal(raw().paidReceipts,0,'no historical count without matching original evidence');
    assert.equal(raw().canAcknowledge,0);
    c.GM=JSON.parse(afterAck);
  }
  assert.deepEqual(physical(),beforeRing);
  sameBudget(); // closure drops per-letter evidence, not verified budget expenditure
  const packet=c.GM.letters.find(x=>x.npcPlanId===ownerPlan.id&&x._playerReplied);
  assert(packet&&packet.npcMessageId===packet.id,'the original Hongyan row also records the reply');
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
    ()=>{delete paid().result.debits[0].physicalKey;},
    ()=>{paid().result.credits[0].physicalKey=paid().result.debits[0].physicalKey;},
    ()=>{const t=paid(),s=JSON.parse(t.signature);s.to=s.from;t.signature=JSON.stringify(s);},
    ()=>{const t=paid(),s=JSON.parse(t.signature);s.amounts.money++;t.signature=JSON.stringify(s);},
    ()=>{paid().result.shortfall.money++;},
    ()=>{paid().dutyEvidence.materialRefs=[null];},
    ()=>{paid().dutyEvidence.materialRefs[0].id='other-legal-material';},
    ()=>{plan().steps[0].evidence.materialRefs[0].version++;},
    ()=>{proof().result.dutyEvidence.materialRefs=[];},
    ()=>{const r=proof(),s=JSON.parse(r.signature);s.executionSpec.basis.sourceRefs[0].id='other-legal-material';r.signature=JSON.stringify(s);},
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
    assert.equal(c.TM.NPC.ActionLedger.offerOfficeReceiptAcknowledgement(),null);
    assert.equal(status().submitted,1,'an intact sending receipt does not get rewritten or disappear');
    assert.equal(JSON.stringify(c.GM),raw);
    c.GM=JSON.parse(saved);
  }
  const executing=()=>c.GM._npcActionState.receipts[JSON.stringify(['owned-disbursement','execute'])];
  const originalLetter=()=>c.GM.letters.find(x=>x.id===delivery().id);
  const resign=(row,parts)=>{row.signature=JSON.stringify({...JSON.parse(row.signature),...parts});};
  const invalidOffice=[
    ['signed request actor',0,0,()=>resign(executing(),{actorId:'b'})],
    ['signed request recipient',0,0,()=>resign(executing(),{targetId:'other'})],
    ['missing request signature',0,0,()=>delete executing().signature],
    ['signed request organization',0,0,()=>resign(executing(),{organizationId:'other'})],
    ['signed execution seat',1,0,()=>resign(proof(),{actingPositionId:'other'})],
    ['signed execution organization',1,0,()=>resign(proof(),{organizationId:'other'})],
    ['signed execution appointment',1,0,()=>resign(proof(),{appointmentId:'other'})],
    ['projected letter sent after receipt',1,1,()=>originalLetter().sentTurn=80],
    ['receipt allegedly delivered before scheduled',1,0,()=>delivery().deliveryTurn=c.GM.turn+3],
    ['second player mark',0,0,()=>c.GM.chars.find(x=>x.id==='b').isPlayer=true],
    ['no player mark',0,0,()=>c.GM.chars.find(x=>x.id==='p').isPlayer=false],
    ['second truthy player mark',0,0,()=>c.GM.chars.find(x=>x.id==='b').isPlayer=1],
    ['invalid explicit provenance',0,0,()=>executing().playerOfficeRequest=0],
  ];
  for(const [why,sent,paidCount,change] of invalidOffice){
    c.GM=JSON.parse(saved);
    const prior=c.TM.NPC.ActionLedger.offerOfficeReceiptAcknowledgement();assert(prior,why);
    change();
    const state=JSON.stringify(c.GM),now=status();
    assert.deepEqual([now.submitted,now.paidReceipts,now.canAcknowledge],[sent,paidCount,0],why);
    assert.equal(c.TM.NPC.ActionLedger.offerOfficeReceiptAcknowledgement(),null,why);
    assert.equal(c.TM.NPC.ActionLedger.acknowledgeOfficeReceipt(prior),null,why);
    assert.equal(JSON.stringify(c.GM),state,why+' read, offer and blocked writes cannot alter original');
  }
  const historical=c.TM.NPC.ActionLedger;
  c.GM=JSON.parse(saved);delete executing().playerOfficeRequest;
  const oldSource=plan().messages.find(x=>x.kind==='response');
  assert.deepEqual([status().submitted,status().paidReceipts,status().canAcknowledge],[0,0,0]);
  assert.equal(historical.offerOfficeReceiptAcknowledgement(),null,'do not create new evidence in an older save');
  assert.equal(historical.playerOfficeLetterReplyable(c.GM.letters.find(x=>x.id===oldSource.id)),false);
  assert.equal(historical.playerOfficeLetterReplyable(originalLetter()),true,'older current original mail remains usable');
  c.load('tm-hongyan-office.js');c.renderLetterPanel=()=>{};c.toast=()=>{};
  c.sendLetter({replyingTo:originalLetter().id,content:'收悉旧档的同号原函',planChoice:'ack'});
  assert.equal(originalLetter()._playerReplied,true);
  assert.equal(plan().messages.filter(m=>m.kind==='feedback').length,1);
  assert.equal(c.GM._publicTreasuryTransfers.length,1);
  assert.equal(historical.offerOfficeReceiptAcknowledgement(),null);
  c.GM=JSON.parse(saved);
  c.GM.turn++;delivery().deliveredTurn++;originalLetter().deliveryTurn++;
  assert.equal(status().canAcknowledge,1,'genuine late arrival may follow its earlier scheduled turn');
  c.GM=JSON.parse(saved);
  c.GM.officeTree[0].publicTreasury.money.stock=60;
  assert.equal(status().paidReceipts,1,'a later physical balance is not asked to replay the original subtraction');
  const L=c.TM.NPC.ActionLedger;
  for(const change of [
    ()=>{c.GM.turn++;},
    ()=>{c.GM=JSON.parse(JSON.stringify(c.GM));},
    ()=>{plan().knowledge.p.lastMessageId='wrong-receipt';},
    ()=>{plan().revision++;},
    ()=>{c.GM._endTurnCommitPending=true;},
    ()=>{c.GM.letters.push({...c.GM.letters.find(x=>x.id===delivery().id)});},
    ()=>{c.GM.letters.find(x=>x.id===delivery().id).toId='b';},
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
  const c=world(), player=c.actor('p','本期仅部分实付的请示人',{isPlayer:true});
  const g=c.GM,L=c.TM.NPC.ActionLedger;
  g.playerCharacterId=player.id;g.playerInfo={characterId:player.id,factionId:'court'};
  c.load('tm-player-possess.js');c.P.ai.key='';
  const r=request(c,player,{actionId:'authorized-capped-disbursement',allowPartial:true},true);
  assert.equal(r.outcome,'submitted');
  const p=g._npcPlans.find(x=>x.id===r.planId);
  for(let i=0;i<8&&p.status!=='ready';i++)advance(c);
  assert.equal(p.status,'ready');
  // The governing matter caps actual payment after it was accepted. Do not
  // confuse the agreed ten with six actually authorized and delivered.
  g.memorials[0].transferPolicy.maxMoney=6;
  for(let i=0;i<10&&!L.playerOfficeRequestProgress().paidReceipts;i++)advance(c);
  assert.equal(g._publicTreasuryTransfers.length,1);
  const t=g._publicTreasuryTransfers[0];
  assert.equal(JSON.parse(t.signature).amounts.money,6);
  assert.equal(t.result.paid.money,6);
  assert.equal(p.remainingTask.amounts.money,4);
  assert.equal(L.playerOfficeRequestProgress().paidReceipts,1);
  c.GM=JSON.parse(JSON.stringify(g));
  assert.equal(L.playerOfficeRequestProgress().paidReceipts,1);
  assert(L.offerOfficeReceiptAcknowledgement(),'a proven partial stage is receivable without claiming full payment');
}
{
  // Two real instalments, both through the old engine. An older response
  // or settled first receipt must never consume the current second receipt.
  const c=world(), player=c.actor('p','两次原交割的签收人',{isPlayer:true});
  const g=c.GM,L=c.TM.NPC.ActionLedger;
  g.playerCharacterId=player.id;g.playerInfo={characterId:player.id,factionId:'court'};
  c.load('tm-player-possess.js');c.P.ai.key='';
  const r=request(c,player,{actionId:'two-real-receipts',allowPartial:true},true);
  assert.equal(r.outcome,'submitted');
  const p=()=>c.GM._npcPlans.find(x=>x.id===r.planId);
  for(let i=0;i<8&&p().status!=='ready';i++)advance(c);
  assert.equal(p().status,'ready');
  c.GM.memorials[0].transferPolicy.maxMoney=6;
  for(let i=0;i<10&&!L.playerOfficeRequestProgress().paidReceipts;i++)advance(c);
  const incoming=kind=>p().messages.filter(m=>m.kind===kind&&m.status==='delivered');
  const priorAnswer=incoming('response')[0],first=incoming('delivery')[0];
  assert(priorAnswer&&first&&priorAnswer.id!==first.id);
  assert.deepEqual(Array.from(c.GM._publicTreasuryTransfers,t=>t.result.paid.money),[6]);
  c.load('tm-hongyan-office.js');c.renderLetterPanel=()=>{};c.toast=()=>{};
  const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
  const source=fs.readFileSync(path.join(__dirname,'../ui/adapter/letters.js'),'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'');
  const app=vm.runInContext('(()=>{'+source+String.fromCharCode(10)+'return {letter,planChoices,send};})()',c);
  const projected=id=>c.GM.letters.find(l=>l.id===id);
  function noReply(id,why){
    assert(projected(id),why);
    const state=JSON.stringify(c.GM);
    const current=app.letter(id);assert(current,why+' remain readable');
    // Assert the writer before the presentation: the old code actually
    // dispatched a feedback against the currently unrelated delivery.
    const sent=app.send({replyingTo:id,content:'此函不应消耗另一函的签收',planChoice:'ack'});
    assert.equal(sent.ok,false,why);
    c.sendLetter({replyingTo:id,content:'旧版也不得发出',planChoice:'ack'});
    assert.equal(JSON.stringify(c.GM),state,why+' no mutation or new feedback');
    assert.equal(current.awaiting,false,why+' cannot appear pending');
    assert.equal(app.planChoices(id),null,why+' not assigned current choices');
  }
  noReply(priorAnswer.id,'older acceptance must not acknowledge the real first delivery');
  assert.equal(app.letter(first.id).awaiting,true);
  assert.equal(L.acknowledgeOfficeReceipt(L.offerOfficeReceiptAcknowledgement()),'sent');
  assert.equal(projected(first.id)._playerReplied,true);
  c.GM.memorials[0].transferPolicy.maxMoney=10;
  for(let i=0;i<9&&incoming('delivery').length!==2;i++)advance(c);
  const second=incoming('delivery')[1];assert(second);
  assert.notEqual(first.id,second.id);
  assert.deepEqual(Array.from(c.GM._publicTreasuryTransfers,t=>t.result.paid.money),[6,4]);
  assert.equal(projected(first.id)._playerReplied,true,'new instalment cannot revive the old letter');
  assert.equal(app.letter(second.id).awaiting,true);
  // Legacy saves may already carry the old revived projection. The current
  // original delivery, not the stale display flag, decides write authority.
  c.GM=JSON.parse(JSON.stringify(c.GM));projected(first.id)._playerReplied=false;
  noReply(first.id,'original first receipt cannot consume the second delivery');
  noReply(priorAnswer.id,'original acceptance also cannot consume second delivery');
  const sent=app.send({replyingTo:second.id,content:'明确收到第二期原实付交割',planChoice:'ack'});
  assert.equal(sent.ok,true);
  assert.equal(projected(second.id)._playerReplied,true);
  assert.equal(p().messages.filter(m=>m.kind==='feedback').length,2);
  assert.deepEqual(Array.from(c.GM._publicTreasuryTransfers,t=>t.result.paid.money),[6,4]);
  advance(c);assert.equal(p().status,'done');
  noReply(priorAnswer.id,'closed plan cannot revive its older acceptance');
}
{
  // The original court accounting may use native scenario region labels
  // including Chinese names and the separator in 京兆府·长安.
  for(const [fromAccount,toAccount] of [['region:魏州','region:博州'],['region:京兆府·长安','region:博州']]){
    const c=world(),player=c.actor('p','中文实体原库申请人',{isPlayer:true});
    const g=c.GM,L=c.TM.NPC.ActionLedger;
    g.playerCharacterId=player.id;g.playerInfo={characterId:player.id,factionId:'court'};
    c.load('tm-player-possess.js');c.P.ai.key='';
    g.publicTreasuryConfig.accounts[0].id=fromAccount;
    g.publicTreasuryConfig.accounts[1].id=toAccount;
    g.officeTree[0].positions[0].treasuryBinding.accountRef=fromAccount;
    Object.assign(g.memorials[0],{requestedAmount:10,purpose:'水利',fromAccount,toAccount});
    assert.equal(c.TM.NPC.LocalAI.officeRequestPreparation(),'check-ready');
    const r=request(c,player,{actionId:'native-account-ids',fromAccount,toAccount},true);
    assert.equal(r.outcome,'submitted');
    for(let i=0;i<10&&!g._npcPlans[0].messages.some(m=>m.kind==='delivery'&&m.status==='delivered');i++)advance(c);
    const t=g._publicTreasuryTransfers[0];
    assert.equal(t.result.paid.money,10);
    assert.equal(t.result.debits[0].accountId,fromAccount);
    assert.equal(t.result.credits[0].accountId,toAccount);
    assert.equal(L.playerOfficeRequestProgress().paidReceipts,1,fromAccount+' must report original payment');
    assert.equal(L.playerOfficeRequestProgress().canAcknowledge,1,fromAccount+' must permit original receipt');
    c.GM=JSON.parse(JSON.stringify(g));
    assert.equal(L.acknowledgeOfficeReceipt(L.offerOfficeReceiptAcknowledgement()),'sent');
    assert.equal(c.GM._publicTreasuryTransfers.length,1);
  }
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
    ['no-matter',()=>{g.memorials[0].private=true;}],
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
    ['unavailable',()=>{g.chars.find(x=>x.id==='b').isPlayer=true;}],
    ['unavailable',()=>{g.chars.find(x=>x.id==='p').isPlayer=false;}],
    ['unverified-material',()=>{g.facs=[];}],
    ['unverified-material',()=>{g.facs.push({...g.facs[0]});}],
    ['unverified-material',()=>{g.memorials[0].requestedTransfer={resource:'grain',requestedAmount:10};}],
    ['unverified-material',()=>{g.memorials[0].transferRequest={resource:'cloth',requestedAmount:10};}],
  ];
  for(const [expected,change] of bad){change();unchanged(expected);resume();}
  let late=0;
  for(let i=0;i<9;i++)g.memorials.push({...g.memorials[0],id:'other-material-'+i});
  for(let i=0;i<1000;i++)g.memorials.push({get id(){late++;return 'late-matter-'+i;}});
  assert.equal(inspect(),'several-matters');
  assert.equal(late,0,'prep stops after finding enough visible possible matters, no repeated full render scan');
}
{
  const c=world(), player=c.actor('p','真实申请人',{isPlayer:true});
  c.GM.playerCharacterId=player.id;c.GM.playerInfo={characterId:player.id,factionId:'court'};
  c.load('tm-player-possess.js');c.P.ai.key='';
  const g=c.GM, L=c.TM.NPC.LocalAI, state=L.officeRequestPreparation;
  const docs=g.documents, mem=g.memorials;
  g.memorials=[];g.documents=[{id:'contradictory-doc',public:true,private:true,factStatus:'confirmed',status:'confirmed',ownerId:'b'}];
  assert.equal(state(),'no-material');
  g.documents=[];
  for(let j=0;j<9;j++)g.memorials.push({id:'private-conflict-'+j,public:true,visibility:'private',ownerId:'b',status:'open',allowPublicTransfer:true});
  assert.equal(state(),'no-material','hidden conflicts do not consume the candidate cap');
  g.memorials=mem;g.documents=docs;
  const base=JSON.stringify(g);
  Object.assign(g.memorials[0],{requestedAmount:10,purpose:'合成核实用途',fromAccount:'source',toAccount:'dest',public:false,private:true,ownerId:player.id});
  assert.equal(state(),'recipient-matter-unavailable','the public attachment does not let a recipient know an unrelated private petition');
  Object.assign(g,JSON.parse(base));
  const m=g.memorials[0], pos=g.officeTree[0].positions[0];
  Object.assign(m,{requestedAmount:10,purpose:'合成核实用途',fromAccount:'source',toAccount:'dest'});
  delete m.transferPolicy;m.allowPublicTransfer=false;m.requestedTransfer={resource:'grain',requestedAmount:10};
  pos.publicTransferDecision={allowDecision:true,maxMoney:20,accountRefs:['dest']};
  assert.equal(state(),'unverified-material');
  m.requestedTransfer.resource='money';assert.equal(state(),'check-ready');
  g.memorials=[];
  const made=L.createDutyMatter(g.chars.find(x=>x.id===player.id),{actionId:'source-private-matter',purpose:'人员具名的合成请示',organizationId:'court',
    subjectId:'water-1',amount:10,fromAccount:'source',toAccount:'dest',sourceRefs:[{kind:'document',id:'doc-water',version:1}]},true);
  assert.equal(made.outcome,'submitted');
  const sourced=g._npcDutyMatters[0];assert.equal(sourced.knownTo.includes('b'),false);
  assert.equal(state(),'check-ready','only durably registered original private matters have a proven path to share on actual original delivery');
  const rows=g._npcDutyMatterReceipts,registered=rows[0];
  for(const corrupt of [{...registered,actorId:'b'},{...registered,turn:g.turn+1},{...registered,sourceRefs:[null]}]){
    rows[0]=corrupt;assert.equal(state(),'recipient-matter-unavailable');
  }
  rows[0]=registered;rows.push({...registered});
  assert.equal(state(),'recipient-matter-unavailable');
  rows.pop();
  assert.equal(sourced.knownTo.includes('b'),false);
  const sent=request(c,g.chars.find(x=>x.id===player.id),{actionId:'true-private-dispatch',matter:{kind:'duty_matter',id:made.matterId,version:1}},true);
  assert.equal(sent.outcome,'submitted');
  advance(c);assert.equal(g._npcDutyMatters[0].knownTo.includes('b'),true,'only the real delivery records the additional reader');
}
{
  const c=world(), player=c.actor('p','交接案申请者',{isPlayer:true});
  c.GM.playerCharacterId=player.id;c.GM.playerInfo={characterId:player.id,factionId:'court'};
  c.load('tm-player-possess.js');c.P.ai.key='';
  const next=c.actor('new-cashier','新任库吏',{officialTitle:'库吏'});
  const original=request(c,player,{actionId:'handover-keeps-source'},true);
  assert.equal(original.outcome,'submitted');
  const L=c.TM.NPC.ActionLedger, p=()=>c.GM._npcPlans.find(x=>x.id===original.planId);
  for(let i=0;i<8&&p().status!=='ready';i++)advance(c);
  assert.equal(p().status,'ready');
  const pos=c.GM.officeTree[0].positions[0];
  Object.assign(pos,{holderId:next.id,holder:next.name,actualHolders:[{characterId:next.id,name:next.name}]});
  for(let i=0;i<20&&!L.playerOfficeRequestProgress().canAcknowledge;i++)advance(c);
  assert.equal(p().targetId,next.id);
  assert.equal(c.GM._publicTreasuryTransfers.length,1);
  assert.equal(L.playerOfficeRequestProgress().submitted,1);
  assert.equal(L.playerOfficeRequestProgress().paidReceipts,1);
  assert.equal(L.playerOfficeRequestProgress().canAcknowledge,1);
  const handoff=()=>p().messages.find(m=>m.data?.fromPlanId===p().id);
  const book=()=>Object.entries(c.GM._npcActionState.receipts).find(([,row])=>row.result.phase==='handoff'&&row.result.operationRefs.some(x=>x.id===handoff().id));
  assert.equal(book()[1].result.actorId,'b');
  const saved=JSON.stringify(c.GM);
  for (const mutate of [
    ()=>{delete c.GM._npcActionState.receipts[book()[0]];},
    ()=>{book()[1].signature=JSON.stringify({...JSON.parse(book()[1].signature),successorId:'someone-else'});},
    ()=>{handoff().deliveredTurn=c.GM.turn+1;},
  ]){
    mutate();const info=L.playerOfficeRequestProgress();
    assert.equal(info.submitted,1,'initial request stays proved without assuming the handoff');
    assert.equal(info.paidReceipts,0);assert.equal(info.canAcknowledge,0);
    c.GM=JSON.parse(saved);
  }
  const d=p().messages.find(m=>m.kind==='delivery');
  const originalLetter=c.GM.letters.find(l=>l.id===d.id);
  c.load('tm-hongyan-office.js');c.renderLetterPanel=()=>{};c.toast=()=>{};
  const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
  const source=fs.readFileSync(path.join(__dirname,'../ui/adapter/letters.js'),'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'');
  const view=vm.runInContext('(()=>{'+source+String.fromCharCode(10)+'return {letter};})()',c).letter;
  assert.equal(view(d.id).awaiting,true);
  const token=L.offerOfficeReceiptAcknowledgement();assert(token);
  assert.equal(L.acknowledgeOfficeReceipt(token),'sent');
  assert.equal(originalLetter._playerReplied,true);
  assert.equal(view(d.id).awaiting,false,'the original Hongyan adapter observes the same receipt as answered');
  assert(!c.GM.letters.some(l=>l.id!==d.id&&l._playerReplied));
  c.sendLetter({content:'不应再寄一份',replyingTo:d.id,planChoice:'ack'});
  assert.equal(p().messages.filter(m=>m.kind==='feedback').length,1);
  assert.equal(c.GM._publicTreasuryTransfers.length,1);
}
retainedOfficeReceiptUI().then(()=>{
  console.log('PASS office-duty-evidence: private preparation, physical payments, original letter and capped-history acknowledgements across real save/reopen');
}).catch(error=>{console.error(error);process.exitCode=1;});
