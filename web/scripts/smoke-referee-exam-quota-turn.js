'use strict';
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const exact='诏准下科取士名额由350人调至370人。',fact='每科取士名额 350 → 370，尚未开科。';
const clone=x=>JSON.parse(JSON.stringify(x));
const answer=(text,calls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'});
async function prepareAuthor(options){
  const w=await enter(options),{c,game:g}=w;
  for(const f of ['tm-qiju-ledger.js','tm-edict-outcomes.js','tm-referee-write-civic.js','tm-hongyan-edict-ui.js'])c.load(f);
  const a=g.chars.find(x=>x.id===g.playerCharacterId);
  Object.assign(g.playerInfo,{factionName:'甲国',playerRole:'君主',leaderIsPlayer:true,factionLeader:a.name,characterName:a.name});
  c.P.playerInfo=clone(g.playerInfo);
  c.P.keju={enabled:true,quotaPerExam:350,_quotaBaseline:350};
  c.getTSText=()=> '开成五年正月';
  let ordinaryWrites=0;
  c.applyAITurnChanges=()=>{ordinaryWrites++;throw Error('must not run ordinary composite writes');};
  return {...w,ordinaryWrites:()=>ordinaryWrites};
}
function issue(w,from=350,to=370){
  const {c,game:g}=w,a=g.chars.find(x=>x.id===g.playerCharacterId);
  c._edictEl=k=>k==='edict-polished-text'?{value:'诏准下科取士名额由'+from+'人调至'+to+'人。'}:null;
  c._applyPolishedEdict('replace');
  const e=g.edicts.at(-1);
  assert.equal(e.status,'promulgated');
  assert.deepEqual(clone(e._examPlacesOrigin),{actor:a.id,side:'fa',ref:e.id,from,to});
  assert(!g._edictTracker?.some(x=>x.id===e.id),'promulgation is not yet execution');
  return Object.assign(w,{id:e.id,original:clone(e),from,to,currentFact:'每科取士名额 '+from+' → '+to+'，尚未开科。'});
}
async function setup(options){return issue(await prepareAuthor(options));}
function installJudge(w,{requested=true,invalidChronicle=false,format="complete",deferSecond=false,readRules=false,quotaChecks=null,lesson=null,readLesson=null,offerAvailable,opening,walked=()=>{}}={}){
  let plan,previous,n=0,system,sourceReceipt,audits=0;
  const rulings=quotaChecks?.answers||['accept'];
  const approval=mode=>['accept','native','text','equivalent','escaped-unique'].includes(mode);
  const ambiguity=new Set(['split','duplicate-accept','escaped-accept','duplicate-receipt','escaped-receipt']);
  const shaped=(mode,text)=>{
    const r=answer(text);
    if(mode==='split')r.assistant.text=JSON.stringify({...JSON.parse(text),accept:false});
    if(mode==='native')delete r.text;
    if(mode==='text')delete r.assistant;
    if(mode==='equivalent')r.assistant.text=JSON.stringify({receipt:JSON.parse(text).receipt,accept:true},null,2);
    const receipt=JSON.stringify(JSON.parse(text).receipt);
    const unicodeAccept='"'+String.fromCharCode(92)+'u0061ccept"';
    if(mode==='duplicate-accept')r.text=r.assistant.text='{"accept":false,"accept":true,"receipt":'+receipt+'}';
    if(mode==='escaped-accept')r.text=r.assistant.text='{'+unicodeAccept+':false,"receipt":'+receipt+',"accept":true}';
    if(mode==='duplicate-receipt')r.text=r.assistant.text='{"receipt":"r999","accept":true,"receipt":'+receipt+'}';
    if(mode==='escaped-receipt')r.text=r.assistant.text='{"'+String.fromCharCode(92)+'u0072eceipt":"r999","accept":true,"receipt":'+receipt+'}';
    if(mode==='escaped-unique')r.text=r.assistant.text='{'+unicodeAccept+':true,"receipt":'+receipt+'}';
    return r;
  };
  const originalFact=w.currentFact||fact;
  w.hook((conv,opt)=>{
    try {
    if(opt.id==='referee-quota-audit'){
      const packet=JSON.parse(conv.messages[0].text);
      assert.equal(conv.tools.length,0);assert.equal(conv.messages.length,1);
      assert.deepEqual(Object.keys(packet),['receipt','claim','ledger']);
      assert.equal(packet.receipt,sourceReceipt);assert.equal(packet.claim,originalFact);
      assert.deepEqual(packet.ledger,{field:'每科取士名额',before:w.from,after:w.to,scope:'只改下科取士额，不含开科或录取'});
      assert.doesNotMatch(JSON.stringify(packet),/甲国|元首|edict-|原案【/);
      quotaChecks?.checked?.(packet);
      const mode=rulings[audits++];
      assert(mode,'extra audit after a verified close');
      const result={accept:mode!=='deny',receipt:mode==='wrong'?'r999':sourceReceipt};
      if(mode==='extra')result.prose='不得入任何案卷';
      if(mode==='tool')return answer(JSON.stringify(result),[{name:'settleExamPlaces',input:{source:w.id},id:'not-authorized'}]);
      const r=shaped(mode,JSON.stringify(result));
      return mode==='cut'?{...r,truncated:true,stop:'max_tokens'}:r;
    }
    if(opt.id==='referee-lesson-check'){
      assert(lesson,'an unsolicited verifier must not run');
      assert.equal(conv.tools.length,0);
      const packet=JSON.parse(conv.messages[0].text);
      assert.deepEqual(Object.keys(packet),['method','rule','source']);
      assert.deepEqual(packet.source,{receipt:sourceReceipt,kind:'settleExamPlaces'});
      assert.match(packet.method,/分开取士名额与开科/);
      assert.doesNotMatch(JSON.stringify(packet),/350|370|甲国|原案【/);
      assert(!JSON.stringify(packet).includes(w.id));
      lesson.checked?.(packet);
      const result=answer(JSON.stringify({accept:lesson.verdict!=='reject',receipt:lesson.verdict==='other'?'r999':sourceReceipt}));
      return lesson.verdict==='cut'?{...result,truncated:true,stop:'max_tokens'}:shaped(lesson.verdict,result.text);
    }
    if(opt.id==='referee-chronicle'){
      const rows=JSON.parse(conv.messages[0].text).rows;
      assert.deepEqual(rows.map(r=>r.fact),requested?[originalFact]:[]);
      walked(rows);
      const result=answer(JSON.stringify({style:'annal',order:invalidChronicle?['unrelated']:rows.map(r=>r.id)}));
      if(format==='cut')return {...result,stop:'max_tokens',truncated:true};
      if(format==='broken')return answer('这份试录不是回执编号表。');
      return result;
    }
    if(readRules){
      system??=conv.system;
      assert.equal(conv.system,system,'prefix stays identical while using the pack');
      assert.equal(conv.tools.some(t=>t.name==='readRulePack'),requested);
      if(requested){
        assert.match(system,/取士额与开科/);
        assert.doesNotMatch(system,/逐字核颁行原文|350|370|公库交割|原缺实任/);
      }else assert.doesNotMatch(system,/readRulePack|取士额与开科/);
    }
    if(!plan){
      opening?.(conv.messages[0].text);
      const ids=Array.from(conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm),m=>m[1]),order=ids.find(x=>x.includes('/order/')),facets=ids.filter(x=>x.includes('/facet/'));
      assert.equal(!!order,requested);
      assert.equal(conv.tools.some(t=>t.name==='settleExamPlaces'),requested);
      if(offerAvailable!=null)assert.equal(conv.tools.some(t=>t.name==='offerLesson'),offerAvailable);
      assert.equal(facets.length,5);
      const args={matter:order,source:w.id};
      plan=requested?[
        ['settleExamPlaces',args,true],['inspectMatter',{matter:order},false],
        ['settleExamPlaces',{...args,source:'other-original'},true],['settleExamPlaces',{...args,amount:500},true],
        ['settleExamPlaces',args,false],['settleExamPlaces',args,true],
        ['closeMatter',{matter:order,account:'已经开科并录取'},true],
        ...rulings.map(a=>['closeMatter',{matter:order,account:originalFact},!approval(a)])
      ]:[];
      if(readRules&&requested){
        // Keep the intentional failures below the actual no-progress threshold.
        plan.splice(2,2);
        plan.unshift(
          ['readRulePack',{matter:facets[0],rule:'settleExamPlaces'},true],
          ['readRulePack',{matter:order,rule:'transferPublic'},true],
          ['readRulePack',{matter:order,rule:'settleExamPlaces',authority:'yes'},true],
          ['readRulePack',{matter:order,rule:'settleExamPlaces'},false]
        );
      }
      if(readLesson){
        assert.equal(conv.tools.some(t=>t.name==='readLesson'),readLesson.present);
        if(readLesson.present){
          assert.match(conv.system,/本局心得.*取士额不等于开科/);
          assert.doesNotMatch(conv.system,/分开取士名额与开科|edict-|r[0-9]|350|370|390|甲国/);
          assert(!conv.system.includes(readLesson.prior));
          plan.splice(2,2);
          plan.unshift(
            ['readLesson',{matter:facets[0],practice:'separate-quota-and-exam'},true],
            ['readLesson',{matter:order,practice:'confirm-both-books'},true],
            ['readLesson',{matter:order,practice:'separate-quota-and-exam'},false]
          );
        }else assert.doesNotMatch(conv.system,/本局心得|readLesson|取士额不等于开科/);
      }
      if(deferSecond){
        const second=ids.find(x=>x.includes('/signal/'));assert(second);
        plan.push(['deferMatter',{matter:second,reason:'原公开材料待核，未办结'},false]);
      }
      plan.push(...facets.map(matter=>['closeMatter',{matter,account:'本期无事，因未见其他新成实账'},false]));
      if(lesson){
        const offer={matter:order,rule:'settleExamPlaces',practice:'separate-quota-and-exam'};
        assert.equal(conv.tools.some(t=>t.name==='offerLesson'),true);
        plan.push(['offerLesson',offer,lesson.badSource===true]);
      }
    }else if(previous){
      const result=conv.messages.at(-1).results?.[0];
      assert.equal(result?.name,previous[0]);
      // Continue the real baseline round if its historical parser wrongly
      // accepts the first ambiguous verdict, so the regression detects a commit.
      if(rulings.some(mode=>ambiguity.has(mode))&&previous[0]==='closeMatter'&&previous[1].account===originalFact&&!result.isError){
        plan=plan.filter(x=>x[0]!=='closeMatter'||x[1].account!==originalFact);
      }else assert.equal(!!result.isError,previous[2],result.content);
      if(previous[0]==='settleExamPlaces'&&!previous[2]){
        sourceReceipt=result.content.match(/^【回执 (r\d+)/)?.[1];
        assert(sourceReceipt,'a genuine changed receipt supplies the lesson source');
      }
      if(previous[0]==='offerLesson'&&!previous[2])assert.match(result.content,/不是已收录/);
      if(previous[0]==='readLesson'&&!previous[2]){
        assert.match(result.content,/心得（仅经验）：.*分开取士名额与开科/s);
        assert.doesNotMatch(result.content,/350|370|390|甲国|edict-/);
        assert(!result.content.includes(readLesson.prior));
        assert.equal(w.c.P.keju.quotaPerExam,w.from);
      }
      if(previous[0]==='inspectMatter')assert.match(result.content,new RegExp('原颁行.*'+w.from+'.*'+w.to,'s'));
      if(previous[0]==='readRulePack'&&!previous[2]){
        assert.match(result.content,/不是开科、阅卷或录取/);
        assert.doesNotMatch(result.content,/350|370/);
        assert.equal(w.c.P.keju.quotaPerExam,350,'a rule read is not a write');
      }
    }
    previous=plan.shift();
    if(previous?.[0]==='offerLesson')previous[1].receipt=lesson.badSource?'r999':sourceReceipt;
    return previous?answer('',[{name:previous[0],input:previous[1],id:'original-quota-'+(++n)}]):answer('依原件收工。');
    } catch(error) { w.errors.push(String(error.stack||error));throw error; }
  });
}
function verify(w,g,k,turn){
  assert.equal(g.turn,turn);
  assert.equal(k.quotaPerExam,370);assert.equal(k._lastQuotaRuling,1);
  assert.equal(k.currentExam,undefined);assert(!g._kejuPendingAssignment?.length);
  const t=g._edictTracker.find(x=>x.id===w.id),r=t.outcomes[0];
  assert.equal(t.status,'completed');assert.equal(t.outcomes.length,1);assert.equal(r.edictId,w.id);
  assert.equal(r.effects[0].ref,w.id+':exam-places');assert.equal(r.effects[0].after,370);
  assert.deepEqual(clone(g.edicts.find(x=>x.id===w.id)),w.original);
  assert(!g.letters?.some(l=>l._edictId===w.id),'central statute does not invent a courier receipt');
  assert.doesNotMatch(JSON.stringify(g.shijiHistory),/录取|350|370/);
}
async function run(){
  const w=await setup();installJudge(w,{readRules:true});
  const run=()=>w.B.run(w.B.request().ticket);
  assert.equal((await run()).state,'committed',w.errors.join('\n'));
  verify(w,w.game,w.c.P.keju,2);
  installJudge(w,{requested:false,readRules:true});
  assert.equal((await run()).state,'committed',w.errors.join('\n'));
  verify(w,w.game,w.c.P.keju,3);
  for(const key of ['autosave','slot_0']){const g=(await w.db.api.load(key)).gameState.GM;verify(w,g,g._savedKeju,3);}
  assert.equal(w.online(),0);assert.equal(w.ordinaryWrites(),0);
  const badIssuer=await setup();
  badIssuer.game.edicts.at(-1)._examPlacesOrigin.actor='not-the-original-issuer';
  installJudge(badIssuer,{requested:false});
  assert.equal((await badIssuer.B.run(badIssuer.B.request().ticket)).state,'committed',badIssuer.errors.join('\n'));
  assert.equal(badIssuer.c.P.keju.quotaPerExam,350);
  assert(!badIssuer.game._edictTracker?.some(t=>t.id===badIssuer.id));
  const changed=await setup();
  installJudge(changed,{walked:()=>{changed.c.P.keju.quotaPerExam=390;}});
  assert.equal((await changed.B.run(changed.B.request().ticket)).state,'rolled-back');
  assert.equal(changed.c.P.keju.quotaPerExam,350);
  assert.equal(await changed.db.api.load('autosave'),null);
  assert.equal(await changed.db.api.load('slot_0'),null);
  const disk=await setup();installJudge(disk);
  const backing=[...disk.worldBooks.backings.entries()].find(([name])=>name.startsWith('tianming_referee_rehearsal_v1_'))[1];
  backing.options.holdWrites=true;
  const pending=()=>backing.transactions.find(t=>t.mode==='readwrite'&&!t.finished&&!t.aborted);
  async function nextWrite(){
    const end=Date.now()+4000;
    while(!pending()&&Date.now()<end)await new Promise(r=>setImmediate(r));
    assert(pending(),'expected original IDB write');
    return pending();
  }
  const committing=disk.B.run(disk.B.request().ticket);
  (await nextWrite()).complete();
  const pair=await nextWrite();assert.equal(disk.c.P.keju.quotaPerExam,370);pair.abort();
  assert.equal((await committing).state,'rolled-back');
  assert.equal(disk.c.P.keju.quotaPerExam,350);
  assert.equal(await disk.db.api.load('autosave'),null);
  assert.equal(await disk.db.api.load('slot_0'),null);
  console.log('PASS original quota edict: real receipt, no new exam, dual slots, no replay, issuer/source and save-abort negatives');
}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={prepareAuthor,issue,setup,installJudge,verify,exact,fact};
