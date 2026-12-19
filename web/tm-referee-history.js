// A confirmed in-game receipt is not a public source. Keep public derivatives neutral.
(function(global){
  'use strict';
  const R=global.TM.Referee;
  const tag='endturn.referee-receipts',copyTag='referee-public/1';
  const text='本期裁判只按可核原簿收束。具体经办、当事人与账数依现时权限调原账，公开卷不录。';
  const title='裁判试录';
  const obj=o=>o!=null&&typeof o==='object'&&!Array.isArray(o);
  const rows=x=>Array.isArray(x)?x:[];
  function publicTurn(s){
    if(!s||s.generatedBy!==tag)return s;
    return {id:s.id,turn:s.turn,time:s.time,generatedBy:tag,refereeHistory:copyTag,
      shizhengji:text,zhengwen:text,turnSummary:text,shilu:text,szjTitle:title,szjSummary:text,
      authorityLevel:'official_record',sourceType:'official_record',factStatus:'recorded_turn',
      _starred:s._starred===true,html:'<p>'+text+'</p>'};
  }
  function emptyAnnual(row){
    return {content:'本年旧编年曾采入裁判限知材料，公开卷不复录。请查原公开史条。',afterword:'',
      read:!!row?.read,generatedAt:Number(row?.generatedAt)||0,refereeHistory:copyTag};
  }
  function blockedYear(g,y){
    const b=g?._refereeRestrictedAnnual;
    return Number.isSafeInteger(y)&&rows(b).includes(y);
  }
  // This runs on incoming saves before they become GM. Corroborate a legacy tagged
  // original with exact copies from the same turn. Never match solely by the old title.
  function cleanIncoming(g,p){
    const legacy=rows(g?.shijiHistory).filter(s=>s&&s.generatedBy===tag&&s.refereeHistory!==copyTag);
    if(!legacy.length)return;
    const seen=new Map(), restrictedTurns=new Set(), years=new Set(), affected=new Set();
    const values=['shizhengji','zhengwen','turnSummary','shilu','szjSummary','text'];
    for(const old of legacy){
      if(!Number.isSafeInteger(old.turn))continue;
      const explicitlyRestricted=rows(old.refereeReceipts).length>0||
        values.some(field=>typeof old[field]==='string'&&/〔r[1-9][0-9]*〕/.test(old[field]));
      if(!explicitlyRestricted)continue;
      restrictedTurns.add(old.turn);
      if(Number.isSafeInteger(old.year))years.add(old.year);
      const info=seen.get(old.turn)||new Set();
      for(const field of values)if(typeof old[field]==='string'&&old[field].trim())info.add(old[field].trim());
      if(info.size)seen.set(old.turn,info);
    }
    const affectedYears=x=>{if(Number.isSafeInteger(x?.year))years.add(x.year);};
    const matches=(item,fields,truncate)=>{
      const evidence=seen.get(item?.turn);
      return !!evidence&&fields.some(k=>{
        const v=item[k];if(typeof v!=='string'||!v.trim())return false;
        const visible=v.trim().replace(/^【(?:史记|实录|时政|编年|正史|御览)】\s*/,'');
        return [...evidence].some(t=>visible===t||truncate&&visible===t.slice(0,truncate[k]).trim());
      });
    };
    function neutralList(list,fields,write){
      if(!Array.isArray(list))return list;
      return list.map(s=>{
        if(!matches(s,fields))return s;
        affectedYears(s);
        return write(s);
      });
    }
    const safeDigest=s=>({turn:s.turn,year:s.year,summary:text,refereeHistory:copyTag});
    const safeQiju=s=>({id:s.id,turn:s.turn,time:s.time,date:s.date,category:s.category,
      zhengwen:text,content:text,authorityLevel:'official_record',sourceType:'official_record',
      generatedBy:s.generatedBy,refereeHistory:copyTag});
    const safeGazette=s=>({id:s.id,turn:s.turn,time:s.time,date:s.date,type:s.type,
      text,content:text,summary:text,refereeHistory:copyTag});
    const canonical=g._chronicleSysState;
    const oldCache=!Array.isArray(g._chronicle)&&obj(g._chronicle)?g._chronicle:null;
    for(const field of ['_chronicle','_savedChronicle','chronicleAfterwords','_savedChronicleAfterwords']){
      if(Array.isArray(g[field]))g[field]=neutralList(g[field],['text','content','summary','afterword'],safeGazette);
    }
    const states=[canonical,oldCache].filter((x,i,a)=>obj(x)&&a.indexOf(x)===i);
    const sensitiveLines=[...seen.values()].flatMap(set=>[...set].flatMap(t=>t.split('\n'))).filter(x=>x.length>=18&&/〔r[1-9][0-9]*〕/.test(x));
    if(Array.isArray(g._yearlyDigest))g._yearlyDigest=neutralList(g._yearlyDigest,['summary'],safeDigest);
    if(Array.isArray(g._savedYearlyDigest))g._savedYearlyDigest=neutralList(g._savedYearlyDigest,['summary'],safeDigest);
    if(Array.isArray(g.qijuHistory))g.qijuHistory=neutralList(g.qijuHistory,['zhengwen','content'],safeQiju);
    const byYear=new Map();
    for(const turn of restrictedTurns){
      const year=global.TimeUtils?.exactSavedTurnDate?.(g,p,turn)?.year;
      if(Number.isSafeInteger(year)){
        if(!byYear.has(year))byYear.set(year,[]);
        byYear.get(year).push(turn);
      }
    }
    for(const state of states){
      // The original annual generator saves the cohort basis separately from
      // its prose. The newest monthly input turn survives here after the
      // rolling monthly drafts are trimmed, even when the prose paraphrases it.
      for(const [key,basis] of Object.entries(state.yearBases||{})){
        const year=Number(key);
        if(!Number.isSafeInteger(year)||String(year)!==key||basis?.year!==year||
          !Number.isSafeInteger(basis.sourceTurn)||basis.sourceTurn<1||
          typeof basis.historyBasisHash!=='string'||!/^chb_[0-9a-f]{8}$/.test(basis.historyBasisHash))continue;
        const hasSource=turn=>{
          const draft=state.monthDrafts?.[turn];
          return !draft||matches(draft,['summary','narrative'],{summary:300,narrative:200});
        };
        const sourceYear=global.TimeUtils?.exactSavedTurnDate?.(g,p,basis.sourceTurn)?.year;
        if(restrictedTurns.has(basis.sourceTurn)&&hasSource(basis.sourceTurn)&&(sourceYear==null||sourceYear===year)||
          sourceYear===year&&rows(byYear.get(year)).some(turn=>turn<=basis.sourceTurn&&hasSource(turn)))years.add(year);
      }
      for(const [id,draft] of Object.entries(state.monthDrafts||{})){
        if(!draft||!matches(draft,['summary','narrative'],{summary:300,narrative:200}))continue;
        affectedYears(draft);
        state.monthDrafts[id]={turn:draft.turn,year:draft.year,month:draft.month,day:draft.day,
          season:draft.season,monthLabel:draft.monthLabel,summary:text,narrative:'',timestamp:draft.timestamp,refereeHistory:copyTag};
      }
      for(const [k,annual] of Object.entries(state.yearChronicles||{})){
        const year=Number(k);
        if(Number.isSafeInteger(year)&&sensitiveLines.some(t=>[annual?.content,annual?.afterword].some(v=>typeof v==='string'&&v.includes(t))))
          years.add(year);
      }
    }
    for(const y of rows(g._refereeRestrictedAnnual))if(Number.isSafeInteger(y))years.add(y);
    // A same-turn copy, original annual cohort, or verbatim appearance proves derivation.
    // An unrelated older annual cache or an empty old trial does not.
    if(years.size){
      g._refereeRestrictedAnnual=[...years].sort((a,b)=>a-b);
      for(const state of states){
        for(const [k,annual] of Object.entries(state.yearChronicles||{})){
          if(blockedYear(g,Number(k)))state.yearChronicles[k]=emptyAnnual(annual);
        }
        for(const k of Object.keys(state.yearBases||{}))if(blockedYear(g,Number(k)))delete state.yearBases[k];
      }
    }
    for(const old of legacy)if(old.id!=null)affected.add(String(old.id));
    g.shijiHistory=g.shijiHistory.map(publicTurn);
    // Recognized persisted retrieval caches: remove the derived row, not the
    // original public narrative of another mode. Rebuilt indexes read safe roots.
    for(const field of ['_memoryArchiveFull','_savedMemoryArchiveFull','_memoryLayers','_savedMemoryLayers']){
      const bank=g[field];
      const safe=(row)=>{
        if(!obj(row))return true;
        return !matches(row,['body','text','content','summary'])&&
          !rows(row.sourceRefs).some(r=>r&&(r.type==='shijiHistory'||r.source==='shijiHistory')&&affected.has(String(r.id)));
      };
      if(Array.isArray(bank))g[field]=bank.filter(safe);
      else if(obj(bank))for(const zone of ['L2','L3'])if(Array.isArray(bank[zone]))bank[zone]=bank[zone].filter(safe);
    }
  }
  // A file is portable, not a grant to reuse internal memo or local review
  // evidence. Preserve ordinary memory and native in-game business records.
  function isCourierReply(l){
    return obj(l)&&(Object.hasOwn(l,'_refereeCourierReturn')||Object.hasOwn(l,'_refereeCourierReturned')||
      typeof l.id==='string'&&l.id.startsWith('referee-courier-return:'));
  }
  function isCourierReplyCue(p){
    return obj(p)&&(Object.hasOwn(p,'_refereeCourierReply')||Object.hasOwn(p,'_refereeCourierDraft')||
      ['awaiting_courier_decision','courier_reply_drafted','courier_reply_sent','courier_reply_returned'].includes(p.status)||p.operation?.type==='referee_courier_reply'||
      typeof p.id==='string'&&p.id.startsWith('candidate:referee-courier-reply:'));
  }
  const configuredQuotaAudit=r=>r?.source==='exam-places-ledger'&&r._refereeReceipt?.independent?.schema===2;
  const hasConfiguredQuotaAudit=g=>rows(g?._edictTracker).some(t=>rows(t?.outcomes).some(configuredQuotaAudit));
  function withdrawConfiguredQuotaAudits(g){
    for(const t of rows(g?._edictTracker))for(const r of rows(t?.outcomes))
      if(configuredQuotaAudit(r))delete r._refereeReceipt.independent;
  }
  function portableWorld(g,{retainConfiguredQuota=false}={}){
    if(!obj(g))return g;
    const strip=list=>Array.isArray(list)&&list.some(r=>obj(r)&&Object.hasOwn(r,'_refereeCloseout'))
      ?list.filter(r=>!obj(r)||!Object.hasOwn(r,'_refereeCloseout')):list;
    let out=g;
    const replace=(key,value)=>{
      if(value===g[key])return;
      if(out===g)out={...g};
      out[key]=value;
    };
    for(const key of ['_refereePublicCarry','_refereePublicFailures'])if(Object.hasOwn(g,key)){
      if(out===g)out={...g};
      delete out[key];
    }
    for(const key of ['_aiMemory','_savedAiMemory','_memoryLayers','_savedMemoryLayers','_memoryArchiveFull','_savedMemoryArchiveFull']){
      const bank=g[key];
      if(Array.isArray(bank))replace(key,strip(bank));
      else if(obj(bank)&&key!=='_aiMemory'&&key!=='_savedAiMemory'){
        let projected=bank;
        for(const zone of ['L1','L2','L3']){
          const subset=strip(bank[zone]);
          if(subset===bank[zone])continue;
          if(projected===bank)projected={...bank};
          projected[zone]=subset;
        }
        replace(key,projected);
      }
    }
    // Keep the public statute outcome; the independent confirmation belongs
    // to the original shelf, not a portable or ordinary-play copy.
    const source=g._edictTracker;
    const stamped=r=>r?.source==='exam-places-ledger'&&obj(r._refereeReceipt)&&Object.hasOwn(r._refereeReceipt,'independent')&&
      !(retainConfiguredQuota&&r._refereeReceipt.independent?.schema===2);
    if(Array.isArray(source)&&source.some(t=>rows(t?.outcomes).some(stamped))){
      replace('_edictTracker',source.map(t=>!rows(t?.outcomes).some(stamped)?t:{
        ...t,outcomes:t.outcomes.map(r=>{
          if(!stamped(r))return r;
          const {independent,...receipt}=r._refereeReceipt;
          return {...r,_refereeReceipt:receipt};
        })
      }));
    }
    for(const key of ['_npcPlans','_savedNpcPlans']){
      const list=g[key];
      if(Array.isArray(list)&&list.some(isCourierReplyCue))replace(key,list.filter(p=>!isCourierReplyCue(p)));
    }
    if(Array.isArray(g.letters)&&g.letters.some(l=>isCourierReply(l)||obj(l)&&Object.hasOwn(l,'_refereeArrived'))){
      replace('letters',g.letters.filter(l=>!isCourierReply(l)).map(l=>{
        if(!obj(l)||!Object.hasOwn(l,'_refereeArrived'))return l;
        const {_refereeArrived,...letter}=l;
        return letter;
      }));
    }
    return out;
  }
  function restrictedActions(g){
    const st=g?._npcActionState;
    const out=new Set(Object.keys(st?.refereeDispositions||{}).map(id=>id+':0'));
    for(const p of rows(st?.politicalPending))if(p&&typeof p.sourceId==='string'&&
      global.TM.PoliticalActions?.hasRefereeCustody(p))out.add(p.sourceId+':0');
    return out;
  }
  R.PublicHistory={text,title,tag,copyTag,publicTurn,cleanIncoming,blockedYear,portableWorld,hasConfiguredQuotaAudit,withdrawConfiguredQuotaAudits,isCourierReply,isCourierReplyCue,restrictedActions};
})(typeof window!=='undefined'?window:globalThis);
