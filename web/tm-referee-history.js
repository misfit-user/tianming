// A confirmed in-game receipt is not a public source. Keep public derivatives neutral.
(function(global){
  'use strict';
  const R=global.TM.Referee;
  const tag='endturn.referee-receipts',copyTag='referee-public/1';
  const text='本期裁判只按可核原簿收束。具体经办、当事人与账数依现时权限调原账，公开卷不录。';
  const title='裁判试录';
  const obj=o=>o!=null&&typeof o==='object'&&!Array.isArray(o);
  const rows=x=>Array.isArray(x)?x:[];
  // These optional public projections require affirmative public provenance
  // separately. A public tag never overrides a denial, conflicting scope, or
  // reader list. Unknown values on a recognised access field give no consent.
  const privateMarks=['private','_private','isPrivate','secret','_secret','isSecret','_hidden','isHidden',
    'screened','_screened','confidential','_confidential','isConfidential','restricted','_restricted','isRestricted'];
  const publicMarks=['public','isPublic','_public','_isPublic'];
  const scopes=['visibility','audience','access','accessPolicy','readScope','readScopes','visibilityScope','audienceScope'];
  const limits=['knownTo','knownBy','audienceIds','visibleTo','recipientIds','acl','accessControl','accessControlList','allowedReaders'];
  function sourceIsUnrestricted(row,{censusPlace=false}={}){
    if(!obj(row))return false;
    // The actual population writer mirrors its authoritative hidden-mouths
    // count onto a geographic leaf. A positive value is not a visibility
    // flag only when that exact census ledger corroborates both aliases.
    const detail=row.populationDetail,count=row.hiddenCount;
    const censusAlias=censusPlace&&row.hidden===count&&(count===0||
      Number.isSafeInteger(count)&&count>0&&obj(detail)&&detail.hiddenCount===count&&detail.hidden===count&&
      Number.isFinite(detail.mouths)&&detail.mouths>=count);
    return (row.hidden===undefined||row.hidden===false||censusAlias)&&
      privateMarks.every(k=>row[k]===undefined||row[k]===false)&&
      publicMarks.every(k=>row[k]===undefined||row[k]===true)&&
      scopes.every(k=>row[k]===undefined||row[k]==='public')&&
      limits.every(k=>row[k]===undefined);
  }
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
    g.shijiHistory=g.shijiHistory.map(row=>{
      const projection=publicTurn(row);
      // This is the durable migration, not just the neutral display. Erasing
      // the restriction here would certify a closed annal on the next reopen.
      return row?.generatedBy===tag&&!sourceIsUnrestricted(row)?{...projection,public:false}:projection;
    });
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
  const configuredQuotaAudit=r=>r?.source==='exam-places-ledger'&&[2,3].includes(r._refereeReceipt?.independent?.schema);
  const configuredQuotaJudgement=r=>{
    if(r?.source!=='exam-places-ledger'||!obj(r._refereeReceipt))return false;
    const ref=r._refereeReceipt,mark=ref.judgeOverride;
    return mark?.schema===1&&mark.mode==='judge-override'&&mark.independentVerdict==='rejected'&&
      !Object.hasOwn(ref,'independent')&&!Object.hasOwn(ref,'nativeLesson')&&
      ref.number===mark.receipt&&ref.matter===mark.matter&&ref.nativeDay===mark.day&&r.edictId===mark.edict&&
      /^r[1-9]\d{0,9}$/.test(mark.decision)&&mark.decision!==mark.receipt;
  };
  const hasConfiguredQuotaProof=g=>rows(g?._edictTracker).some(t=>rows(t?.outcomes)
    .some(r=>configuredQuotaAudit(r)||configuredQuotaJudgement(r)));
  function withdrawConfiguredQuotaProofs(g){
    for(const t of rows(g?._edictTracker))for(const r of rows(t?.outcomes)){
      if(!obj(r?._refereeReceipt)||r.source!=='exam-places-ledger')continue;
      delete r._refereeReceipt.judgeOverride;
      if(configuredQuotaAudit(r)){
        delete r._refereeReceipt.independent;
        delete r._refereeReceipt.nativeLesson;
      }
    }
  }
  // Keep the ordinary plan, mail and accounting. Only the proof for this
  // owner's local biographical entry cannot be transferred as a copy.
  function stripNativeOfficeAnnalProof(g){
    const st=g?._npcActionState,receipts=st?.receipts;
    if(!obj(receipts))return g;
    let out=receipts;
    for(const [id,row] of Object.entries(receipts)){
      const mark=row?.officeAcknowledgementOriginal;
      if(!obj(mark)||!Object.hasOwn(mark,'_nativeOfficeClosure'))continue;
      if(out===receipts)out={...receipts};
      const {_nativeOfficeClosure,...ordinary}=mark;
      out[id]={...row,officeAcknowledgementOriginal:ordinary};
    }
    return out===receipts?g:{...g,_npcActionState:{...st,receipts:out}};
  }
  // The two civil lanes already passed separate accounting and historian
  // calls. Save only provenance on their own original register, never prose.
  const dayCivilLanes={
    'land-tax':{path:'fiscal/day-land-tax',title:'田赋蠲免',folio:'田赋实录',citation:'田赋原据'},
    'spring-market':{path:'region/day-market',title:'三日春市',folio:'春市实录',citation:'春市原据'}
  };
  function nativeCivilItems(g,kind){
    const market=kind==='spring-market';
    return rows(market?g?._nativeMarketReceipts:g?.fiscalConfig?.taxPolicies)
      .map(row=>({row,record:market?row:row?._nativeLandRelief}));
  }
  function civilAnnalSource(g,kind,edict){
    const live=global.GM,TM=global.TM,seat=R.Pending?.playerSeat?.(live),lane=dayCivilLanes[kind];
    const item=nativeCivilItems(g,kind).filter(x=>x.record?.origin?.edict===edict);
    const row=item.length===1&&item[0].row,record=item.length===1&&item[0].record,o=record?.origin;
    const papers=rows(g?.edicts).filter(e=>e?.id===edict),e=papers[0];
    const ink=rows(g?.qijuHistory).filter(x=>x?._edictRef===edict),n=ink[0];
    if(!lane||!seat?.ruler||!g?.running||!o||o.schema!==1||o.campaign!==g._campaignId||
       g.playerCharacterId!==seat.a.id||o.actor!==seat.a.id||o.side!==seat.f.id||
       R.Writes?.localLedgerOwner?.()?.id!==seat.f.id||papers.length!==1||ink.length!==1||
       !sourceIsUnrestricted(row)||!sourceIsUnrestricted(record)||!sourceIsUnrestricted(o)||
       !sourceIsUnrestricted(e)||!sourceIsUnrestricted(n)||!['promulgated','draft'].includes(e.status)||e.source!=='polish'||
       e.withdrawn||e._withdrawn||e.revoked||e.cancelled||
       e.turn!==o.turn||n.turn!==o.turn||n.time!==e.time||n.category!=='诏令'||
       n.content!=='【诏书·颁行天下·第'+e.polishVersion+'次润色·'+e.styleLabel+'】\n'+e.text||
       !Number.isSafeInteger(o.day)||o.day<1||!Number.isSafeInteger(o.turn)||o.turn<1||o.turn>g.turn||
       !/^r[1-9]\d{0,9}$/.test(record.receipt))return null;
    const d=R.Writes?.placeLookup?.()?.(o.region);
    if(!d?.id||d.id!==o.region||d.factionId!==seat.f.id||!sourceIsUnrestricted(d,{censusPlace:true})||
       !R.Writes?.placeOwnership?.(d,seat.f))return null;
    const plain=e.text?.replace(/^【经济】/,'');
    // Same-turn re-promulgation archives the previous paper as a draft.
    // Its historic published annal and actual domain receipt still agree.
    let fact;
    if(kind==='land-tax'){
      if(!TM.TaxPolicy?.retiredOriginalPaper?.(g,e)||plain!==d.name+'免田赋一个月。'||
         !Array.isArray(row.regionNames)||row.regionNames.length!==1||row.regionNames[0]!==d.name||row.bound!==null||
         rows(g.fiscalConfig?.taxPolicies).filter(p=>p?.id===row.id).length!==1)return null;
      fact='第 '+o.day+' 日，'+d.name+'依原旨登记田赋全免，原定第 '+row.endDay+' 日恢复原规。';
    }else{
      if(!R.SpringMarket?.retiredMarketPaper?.(g,e)||plain!==d.name+'开春市三日，岁入加一成。'||
         !sourceIsUnrestricted(record.effect))return null;
      const status=rows(d.statusEffects).filter(f=>f?.id===record.effect.id);
      if(status.length>1||status.length===1&&(!sourceIsUnrestricted(status[0])||
         JSON.stringify(status[0])!==JSON.stringify(record.effect))||
         !status.length&&Number.isSafeInteger(live._tmTime?.currentDay)&&live._tmTime.currentDay<record.effect.expiresDay)
        return null;
      fact='第 '+o.day+' 日，'+d.name+'依原旨登记三日春市，岁入乘数加一成，原定第 '+record.effect.expiresDay+' 日止。';
    }
    return {kind,lane,record,row,o,edict,fact,paper:e,ink:n,where:d};
  }
  function stageNativeCivilAnnal(ctx,kind,edict,win,matter,receipt){
    const ref=R.Turn?.current?.(ctx),selected=ref?.configured,g=ref?.g;
    const original=kind==='land-tax'?selected?.landRelief:kind==='spring-market'?selected?.springMarket:null;
    const confirmed=kind==='land-tax'?selected?.clockPhase?.landTaxReceipt:selected?.clockPhase?.marketReceipt;
    if(!selected||selected.clockWindow!==win||original?.edict!==edict||confirmed!==receipt)return null;
    const x=g===global.GM&&civilAnnalSource(g,kind,edict);
    if(!x||x.record.annal!==undefined||x.o.day!==win?.toDay||x.o.turn!==win.turn||x.record.receipt!==receipt||
       matter!=='p/'+win.turn+'/'+x.lane.path||!Number.isSafeInteger(win.inferenceSeq))return null;
    const seal=Object.freeze({schema:1,kind,campaign:g._campaignId,timeline:g._timelineId,originalTimeline:x.o.timeline,actor:x.o.actor,side:x.o.side,
      turn:x.o.turn,day:x.o.day,sequence:win.inferenceSeq+1,matter,receipt,edict});
    x.record.annal=seal;
    return seal;
  }
  function civilCloseout(g,seal){
    const bank=rows(g?._aiMemory).filter(n=>n?.id==='referee-day-closeout:'+seal.sequence||
      n?._refereeDayCloseout?.campaign===seal.campaign&&n?._refereeDayCloseout?.sequence===seal.sequence);
    if(!bank.length)return g.clock?.inferenceSeq-seal.sequence>=20;
    const proof=bank.length===1&&bank[0]._refereeDayCloseout;
    return !!(proof?.schema===1&&proof.campaign===seal.campaign&&proof.timeline===seal.timeline&&
      proof.kind===seal.kind&&proof.sequence===seal.sequence&&proof.toDay===seal.day&&
      proof.matter===seal.matter&&proof.receipt===seal.receipt&&Array.isArray(proof.checked)&&proof.checked.length===5&&
      new Set(proof.checked).size===5&&proof.checked.every(r=>/^r[1-9]\d{0,9}$/.test(r)&&r!==seal.receipt));
  }
  function validCivilAnnal(g,x,seal){
    // Physical reopen forks the active timeline, not the original register
    // or seal. Historic identity remains tied to the unchanged original
    // paper and identical closeout; imported copies lose the seal.
    return !!(x&&seal?.schema===1&&sourceIsUnrestricted(seal)&&seal.kind===x.kind&&seal.campaign===x.o.campaign&&
      seal.actor===x.o.actor&&seal.side===x.o.side&&seal.day===x.o.day&&seal.turn===x.o.turn&&seal.edict===x.edict&&
      seal.receipt===x.record.receipt&&seal.matter==='p/'+x.o.turn+'/'+x.lane.path&&
      seal.originalTimeline===x.o.timeline&&typeof seal.timeline==='string'&&seal.timeline!==''&&
      Number.isSafeInteger(seal.sequence)&&seal.sequence>0&&seal.sequence<=g.clock?.inferenceSeq&&
      seal.day<=g.clock?.lastInferenceDay&&civilCloseout(g,seal));
  }
  function nativeCivilAnnalRetained(g,seal,saved){
    function check(world){
      const x=civilAnnalSource(world,seal.kind,seal.edict);
      return world._timelineId===seal.timeline&&validCivilAnnal(world,x,seal)&&JSON.stringify(x.record.annal)===JSON.stringify(seal);
    }
    return !!(g===global.GM&&seal&&check(g)&&(saved===undefined||check(saved)));
  }
  function readNativeCivilAnnals(g){
    const TM=global.TM;
    if(!g||g!==global.GM||!g.running||g.busy||g._endTurnBusy||g._endTurnCommitPending||g._loadHydrationPending||
       g._clockMonthlyBusy||global._tmActiveLoadTransaction||global._tmWorldRollbackActive||
       global.__newui?.game?.perspective?.()?.previewing!==false||TM.RefereeRehearsalStorage?.name||
       R.Rehearsal?.partition?.()||TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.())return [];
    const items=Object.keys(dayCivilLanes).flatMap(kind=>nativeCivilItems(g,kind).filter(x=>x.record?.annal).map(x=>({kind,...x})));
    const out=[];
    for(const {kind,record} of items){
      const a=record.annal,x=civilAnnalSource(g,kind,record.origin?.edict);
      if(x?.record!==record||!validCivilAnnal(g,x,a)||items.filter(it=>it.record.annal.sequence===a.sequence).length!==1)continue;
      out.push({id:'native-civil-annal:'+a.sequence,day:a.day,turn:a.turn,title:x.lane.title,text:x.fact});
    }
    return out.sort((a,b)=>b.day-a.day).slice(0,20);
  }
  // Capture an authorized as-at claim, not a match on free prose, a
  // place mentioned in a travel order, or an inference from a missing flag.
  // Unknown at least one of the five dimensions means no strict folio.
  function checkedOfficePerson(g,offer,proof,day,live=g){
    const TM=global.TM,seat=R.Pending.playerSeat(live);
    if(!g||live!==global.GM||seat?.ruler!==true||g.playerCharacterId!==seat.a.id||
       g.sid!==live.sid||g._campaignId!==live._campaignId||g._timelineId!==live._timelineId||
       !Number.isSafeInteger(day)||TM.SimTime?.now?.(g)!==day)return null;
    const source=global._offDayOfficeHistorianSource?.(live,offer,proof,g===live?undefined:g),a=source?.actor,p=source?.office;
    const label=v=>typeof v==='string'&&v===v.trim()&&v.length>0&&v.length<=72&&!/[\r\n]/.test(v);
    if(!a?.id||a!==one(g.chars,x=>x?.id===a.id)||!p||p.id!==source.officeId||
       !label(a.name)||a.name!==source.name||!label(source.department)||!label(source.officeName)||
       a.alive!==true||a.dead!==undefined&&a.dead!==false||a._fakeDeath||a.fakeDeath||
       a._travelTo||a._travelLeg||!sourceIsUnrestricted(a.secret===''?{...a,secret:undefined}:a)||
       !sourceIsUnrestricted(p))return null;
    const raw=TM.OfficeHolderState.rawHoldersByCharacterId(p).get(a.id),h=raw?.[0];
    if(raw?.length!==1||h._appointmentEpisode!==source.episode||h.name!==a.name||!sourceIsUnrestricted(h))return null;
    const map=global.TMMapLocations?.read?.(a,'character',g),region=one(g.mapData?.regions,r=>r?.id===map?.regionId);
    const faction=one(g.facs,f=>f?.id===source.factionId);
    if(map?.status!=='resolved'||map.precision!=='region'||!map.regionId||map.regionId!==a.regionId||
       map.regionId!==a.mapRegionId||!sourceIsUnrestricted(region)||region.name!==map.regionName||!label(region.name)||
       !sourceIsUnrestricted(faction)||!label(faction.name)||a.factionId!==faction.id||faction.id!==seat.f.id||
       [a.faction,a.factionName].some(v=>v!=null&&v!==''&&v!==faction.name))return null;
    return Object.freeze({receipt:proof.stamp.receipt,day,name:a.name,life:'在世',location:region.name,
      office:source.department+'·'+source.officeName,faction:faction.name});
  }
  function stageNativeOfficeAnnal(ctx,win,source){
    const ref=R.Turn?.current?.(ctx),selected=ref?.configured,g=ref?.g,offer=selected?.dayOffice;
    const proof=selected?.clockPhase?.officeProof,stamp=proof?.stamp;
    if(!offer||selected.clockWindow!==win||selected.clockPhase.officeReceipt!==source.receipt||
       source.matter!=='p/'+win.turn+'/office/day-civil'||g!==global.GM||
       !global._offDayCivilAppointmentRetained?.(g,offer,proof))return null;
    const t=one(g._edictTracker,x=>x?.id===offer.tracker),e=one(g.edicts,x=>x?.id===offer.edict);
    const o=offer.arrivedDay!=null?e?._refereeSongTravelOrigin:e?._nativeDayCivilAppointmentOrigin;
    if(!t||!o||Object.hasOwn(t,'_nativeDayOfficeAnnal')||stamp?.day!==win.toDay||stamp.receipt!==source.receipt||
       o.turn!==win.turn||!Number.isSafeInteger(win.inferenceSeq))return null;
    const mark=Object.freeze({schema:1,kind:source.kind,sid:g.sid,campaign:g._campaignId,timeline:g._timelineId,
       originalTimeline:o.timeline,actor:o.actor,side:o.side,edict:o.paper,tracker:o.track,position:o.position,
       episode:o.episode,incumbent:o.incumbent,name:offer.person,turn:win.turn,day:win.toDay,arrivedDay:offer.arrivedDay??null,
       sequence:win.inferenceSeq+1,matter:source.matter,receipt:source.receipt});
    if(!global._offCivilAppointmentAnnalBasis?.(g,mark)||!civilCloseout(g,mark))return null;
    t._nativeDayOfficeAnnal=mark;
    return mark;
  }
  function retainedNativeOfficeAnnal(g,mark,saved){
    function same(w){
      const t=one(w?._edictTracker,x=>x?.id===mark.tracker);
      return !!(w._timelineId===mark.timeline&&JSON.stringify(t?._nativeDayOfficeAnnal)===JSON.stringify(mark)&&
         global._offCivilAppointmentAnnalBasis?.(w,mark)&&civilCloseout(w,mark));
    }
    return !!(g===global.GM&&mark&&same(g)&&(saved===undefined||same(saved)));
  }
  function readNativeOfficeAnnals(g){
    const TM=global.TM;
    if(g!==global.GM||!g?.running||g.busy||g._endTurnBusy||g._endTurnCommitPending||g._loadHydrationPending||
       g._clockMonthlyBusy||global._tmActiveLoadTransaction||global._tmWorldRollbackActive||
       global.__newui?.game?.perspective?.()?.previewing!==false||TM.RefereeRehearsalStorage?.name||
       R.Rehearsal?.partition?.()||TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.())return [];
    const tags=rows(g._edictTracker).filter(t=>t?._nativeDayOfficeAnnal);
    return tags.flatMap(t=>{
      const a=t._nativeDayOfficeAnnal;
      const native=global.StateSnapshot?.ownsNativeOriginal?.(g,'civil-office-annal',a,a.turn)===true;
      const noteExists=rows(g._aiMemory).some(n=>n?.id==='referee-day-closeout:'+a.sequence||
        n?._refereeDayCloseout?.campaign===a.campaign&&n?._refereeDayCloseout?.sequence===a.sequence);
      // Legitimate manual local slots never restore the general model note.
      // Only an exact admitted archive stamp can bridge its deliberate absence.
      if(a.schema!==1||a.tracker!==t.id||!Number.isSafeInteger(a.turn)||a.turn<1||a.turn>g.turn||
         !Number.isSafeInteger(a.day)||a.day<1||!Number.isSafeInteger(g.clock?.lastInferenceDay)||a.day>g.clock.lastInferenceDay||
         !Number.isSafeInteger(g.clock?.inferenceSeq)||
         !Number.isSafeInteger(a.sequence)||a.sequence<1||a.sequence>g.clock?.inferenceSeq||
         a.matter!=='p/'+a.turn+'/office/day-civil'||!a.timeline||a.timeline!==g._timelineId&&!native||
         tags.filter(q=>q._nativeDayOfficeAnnal.sequence===a.sequence).length!==1||
         !civilCloseout(g,a)&&(noteExists||!native))return [];
      const fact=global._offCivilAppointmentAnnalBasis?.(g,a,true);
      return fact?[{id:'native-civil-office:'+a.tracker,day:a.day,turn:a.turn,text:fact.text}]:[];
    }).sort((a,b)=>b.day-a.day).slice(0,20);
  }
  // Ordinary SC1 may receive only a fact still in force, not an archive
  // of instructions. This proof is also rebuilt from the two saved bodies.
  function legacyCivilEntries(g,today,sequence,stateBoard=false,canonical=false){
    if(!Number.isSafeInteger(today)||today<1||g?.clock?.enabled!==true)return [];
    const items=Object.keys(dayCivilLanes).flatMap(kind=>nativeCivilItems(g,kind).filter(x=>x.record?.annal).map(x=>({kind,...x})));
    if(!items.length)return [];
    const places=global.TM.TaxPolicy?.catalog?.(g)||[], out=[];
    for(const {kind,record} of items){
      const a=record.annal,x=civilAnnalSource(g,kind,record.origin?.edict);
      if(sequence!==undefined&&a.sequence!==sequence||x?.record!==record||!validCivilAnnal(g,x,a)||today<a.day||
         items.filter(it=>it.record.annal.sequence===a.sequence).length!==1)continue;
      const closeouts=rows(g._aiMemory).filter(n=>n?.id==='referee-day-closeout:'+a.sequence||
        n?._refereeDayCloseout?.sequence===a.sequence);
      const aged=stateBoard&&!closeouts.length&&a.agedRecall;
      const note=aged?R.StateBoard?.readAged(g,aged,'active-policy',canonical):closeouts.length===1&&closeouts[0];
      if(!sourceIsUnrestricted(note)||!sourceIsUnrestricted(note._refereeDayCloseout))continue;
      const board=stateBoard?R.StateBoard?.match(g,a,note):null;
      if(stateBoard&&!board)continue;
      const found=places.filter(p=>p.id===x.o.region),place=found.length===1&&found[0].node;
      if(!place||place.name!==x.where.name||place.factionId!==x.o.side||!sourceIsUnrestricted(place,{censusPlace:true}))continue;
      const keys=['id','name','owner','currentOwner','controller','factionId','ownerFactionId',
        'controllerFactionId','sovereignFactionId','occupiedBy','mapRegionId','mapAccounting'];
      const binding=keys.map(k=>place[k]);
      if(JSON.stringify(binding)!==JSON.stringify(keys.map(k=>x.where[k])))continue;
      let effect=null;
      if(kind==='land-tax'){
        // Detached archive bodies do not use the live TaxPolicy calendar.
        // The actual day is known, and a later overlapping rule can make
        // this old registration a poor description of the current rate.
        const applicable=row=>row&&row.status==='active'&&row.startDay<=today&&(row.endDay===null||today<row.endDay);
        const taxes=rows(g.fiscalConfig?.taxPolicies),at=taxes.indexOf(x.row);
        if(at<0||!found[0].allowed||!applicable(x.row)||taxes.slice(at+1).some(p=>applicable(p)&&
           rows(p.regionKeys).some(id=>found[0].keys.includes(id))&&
           (p.taxIds?.length?rows(p.taxIds).some(id=>x.row.taxIds.includes(id)):['land','all'].includes(p.taxKind))))continue;
      }else{
        const list=rows(place.statusEffects).filter(f=>f?.id===record.effect.id);
        if(today>=record.effect.expiresDay||today<record.effect.startDay||list.length!==1||
           !sourceIsUnrestricted(list[0])||JSON.stringify(list[0])!==JSON.stringify(record.effect))continue;
        effect=list[0];
      }
      out.push({sequence:a.sequence,text:x.fact,proof:JSON.stringify([kind,x.row,x.paper,x.ink,binding,effect,
        aged||note,...(board?[board]:[])])});
    }
    return out.sort((a,b)=>b.sequence-a.sequence).slice(0,2);
  }
  function hasLegacyCivilRecall(g){
    return Object.keys(dayCivilLanes).some(kind=>nativeCivilItems(g,kind).some(x=>x.record?.annal));
  }
  function legacyCivilArchiveProof(g,today,sequence,stateBoard=false,canonical=false){
    return JSON.stringify(legacyCivilEntries(g,today,sequence,stateBoard,canonical).map(x=>x.proof));
  }
  function agedPolicyRecord(g,id){
    const matches=Object.keys(dayCivilLanes).flatMap(kind=>nativeCivilItems(g,kind)
      .filter(x=>x.record?.annal?.edict===id).map(x=>x.record));
    return matches.length===1?matches[0]:null;
  }
  const agedPolicyWitness=(g,id)=>agedPolicyRecord(g,id)?.annal.agedRecall;
  function archivePolicyChoice(g,note,witness){
    const m=note._refereeDayCloseout;
    const parts=rows(g._stateBoard?._refereeNative).filter(r=>r?.sequence===m.sequence);
    const id=parts.length===1&&parts[0].edict,record=id&&agedPolicyRecord(g,id);
    if(!record||record.annal.agedRecall!==undefined||
       !R.StateBoard.match(g,record.annal,note)||
       legacyCivilEntries(g,g._tmTime.currentDay,m.sequence,true).length!==1)return null;
    record.annal=Object.freeze({...record.annal,agedRecall:witness});
    return id;
  }
  async function prepareLegacyCivilRecall(g,previousOnly=false,stateBoard=false){
    const TM=global.TM,p=global.P,gen=global._tmLoadGen,db=global.TM_SaveDB;
    if(g!==global.GM||!g?.running||!g.clock?.enabled||g._loadHydrationPending||global._tmActiveLoadTransaction||
       TM.RefereeRehearsalStorage?.name||R.Rehearsal?.partition?.()||
       TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.()||typeof db?.verifyConfiguredLegacyCivilArchive!=='function')return null;
    const today=g._tmTime?.currentDay,turn=g.turn,day=g.clock.lastInferenceDay,sequence=g.clock.inferenceSeq,month=g.clock.monthlySeq;
    const prior=previousOnly&&!stateBoard?sequence:undefined;
    const parent=global.SaveManager?.configuredPhysicalParent?.(g),view=legacyCivilEntries(g,today,prior,stateBoard);
    if(!parent?.token||!view.length||!Number.isSafeInteger(day)||day>=today||!Number.isSafeInteger(sequence)||sequence<1)return null;
    const proofs=JSON.stringify(view.map(x=>x.proof)),actor=g.playerCharacterId,campaign=g._campaignId;
    const current=()=>global.GM===g&&global.P===p&&global._tmLoadGen===gen&&global.TM_SaveDB===db&&
      global.SaveManager?.configuredPhysicalParent?.(g)?.token===parent.token&&
      global.__newui?.game?.perspective?.()?.previewing===false&&
      !TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.()&&g.playerCharacterId===actor&&g._campaignId===campaign&&
      g.turn===turn&&g._tmTime?.currentDay===today&&g.clock?.lastInferenceDay===day&&
      g.clock.inferenceSeq===sequence&&g.clock.monthlySeq===month;
    if(!current())return null;
    const approved=await db.verifyConfiguredLegacyCivilArchive(parent.token,{sid:g.sid,campaignId:campaign,
      timeline:parent.timeline,turn,actor,today,day,sequence,month,proofs,recallSequence:prior,stateBoard},current);
    if(!approved?.length||!current())return null;
    const vetted=new Set(approved);
    const currentFacts=()=>current()?legacyCivilEntries(g,today,prior,stateBoard).filter(x=>vetted.has(x.proof)):[];
    const header=stateBoard?'【朝堂状态板·仍有效原政策】':previousOnly?'【前窗已核民生·仅作前情】':'【原档已核民生·只读】';
    const format=facts=>facts.length?header+facts.map(x=>x.text).join(' ')+' 这些原政策仍在效，不是本次新指令，不另登记或记为今日新办。':'';
    return Object.assign(()=>format(currentFacts()),{facts:currentFacts,format});
  }
  function civilRecallParts(board,ordinary,accept=()=>true){
    const live=read=>{try{return read?.facts()||[];}catch(_){return [];}};
    const marked=live(board),plain=live(ordinary),used=new Set(),parts=[];
    function offer(reader,facts){
      const fresh=facts.filter(r=>!used.has(r.sequence));
      if(!fresh.length)return false;
      const note=reader.format(fresh);
      if(!accept(note))return false;
      for(const r of fresh)used.add(r.sequence);
      parts.push(note);
      return true;
    }
    if(plain.every(x=>marked.some(b=>b.sequence===x.sequence))){
      if(!offer(board,marked))offer(ordinary,plain);
    }else{
      offer(ordinary,plain);
      offer(board,marked);
    }
    return parts;
  }
  const nativeDayIndex=(g,sequence)=>n=>n?.id==='referee-day-closeout:'+sequence||
    n?._refereeDayCloseout?.campaign===g?._campaignId&&n?._refereeDayCloseout?.sequence===sequence;
  const nativeCivilKind=kind=>Object.hasOwn(dayCivilLanes,kind);
  const nativeOfficeKind=kind=>kind==='civil-appointment'||kind==='arrived-civil-appointment';
  const daytimeFolio=kind=>kind==='exam-quota'||nativeCivilKind(kind)||nativeOfficeKind(kind);
  function nativeMonthNote(g,sequence,row=one(g?._aiMemory,nativeDayIndex(g,sequence))){
    const clock=g?.clock;
    if(!Number.isSafeInteger(sequence)||sequence<1||!Number.isSafeInteger(clock?.inferenceSeq)||
       clock.inferenceSeq<sequence)return null;
    const memo=row?._refereeDayCloseout,day=memo?.toDay,turn=row?.turn;
    const daytime=daytimeFolio(memo?.kind);
    if(memo?.schema!==1||row.id!=='referee-day-closeout:'+sequence||
       memo.sequence!==sequence||memo.campaign!==g._campaignId||
       typeof memo.timeline!=='string'||!memo.timeline||!Number.isSafeInteger(day)||day<(daytime?1:30)||
       !Number.isSafeInteger(clock.lastInferenceDay)||clock.lastInferenceDay<day||
       !Number.isSafeInteger(turn)||turn<(daytime?1:2)||turn>g.turn||
       !Number.isSafeInteger(memo.fromDay)||memo.fromDay<Math.max(0,day-30)||memo.fromDay>=day||
       !sourceIsUnrestricted(row)||!sourceIsUnrestricted(memo)||
       !Array.isArray(memo.checked)||memo.checked.length!==5||new Set(memo.checked).size!==5||
       !memo.checked.every(r=>/^r[1-9]\d{0,9}$/.test(r))||daytime&&memo.checked.includes(memo.receipt))return null;
    return {memo,sequence,day,turn};
  }
  function nativeMonthReferences({memo,turn}){
    const joint=memo.kind==='native-month-annals',slots=[];
    if((joint||memo.kind==='relief-arrival')&&memo.matter==='p/'+turn+'/closeout/day-relief-arrival'&&memo.receipt)
      slots.push({kind:'relief',source:memo});
    if(joint||memo.kind==='granary-completion'){
      const source=joint?memo.pairedConstruction:memo;
      if(source?.kind==='granary-completion'&&source.matter==='p/'+turn+'/closeout/day-granary-completion'&&
         source.receipt&&(!joint||source.receipt!==memo.receipt))slots.push({kind:'works',source});
    }
    return slots;
  }
  function nativeMonthSources(g,note,references){
    const {memo,sequence,day,turn}=note;
    return references.flatMap(({kind,source})=>{
      if(!sourceIsUnrestricted(source))return [];
      const r=kind==='relief'?R.ReliefGrant?.filedReliefRecap(g,source.receipt,sequence):
        global.TM.BuildingOrders?.filedGranaryRecap(g,source.receipt,sequence);
      return r&&r.day===day&&r.turn===turn&&r.timeline===memo.timeline&&
        originalNativeMonth(g,{prior:turn-1,day,month:r.month})?[{kind,source,...r}]:[];
    });
  }
  function nativeMonthRecapRows(g,sequence){
    const note=nativeMonthNote(g,sequence);
    if(!note||g.clock.inferenceSeq!==sequence||g.clock.lastMonthlyDay!==note.day||
       g.clock.lastInferenceDay!==note.day||g.turn!==note.turn)return [];
    const {memo,day,turn}=note,common=[memo.kind,memo.campaign,memo.timeline,memo.fromDay,day,turn,sequence,memo.checked];
    return nativeMonthSources(g,note,nativeMonthReferences(note)).map(({source,text,proof})=>({
      from:memo.fromDay,text,proof:JSON.stringify([common,source.matter,source.receipt,proof])
    }));
  }
  function nativeMonthComposition(note){
    const recipe=note?.memo.compilation;
    if(!sourceIsUnrestricted(recipe)||!['annal','plain'].includes(recipe.style)||!Array.isArray(recipe.order))return null;
    const kind=note.memo.kind;
    const refs=daytimeFolio(kind)?[{kind:kind==='exam-quota'?'quota':kind,source:note.memo}]:nativeMonthReferences(note),order=recipe.order;
    return refs.length&&order.length===refs.length&&new Set(order).size===order.length&&
      order.every(id=>typeof id==='string'&&refs.some(({source})=>source.receipt===id))?{refs,recipe}:null;
  }
  function nativeFolioSources(g,note,refs,archived=false){
    const source=note.memo,kind=source.kind;
    if(nativeCivilKind(kind)){
      const choices=Object.keys(dayCivilLanes).flatMap(k=>nativeCivilItems(g,k)
        .filter(x=>x.record?.annal?.sequence===note.sequence));
      const record=choices.length===1&&choices[0].record,a=record?.annal;
      if(!a||a.timeline!==source.timeline||a.kind!==kind||a.receipt!==source.receipt||
         a.matter!==source.matter||a.day!==note.day||a.turn!==note.turn)return [];
      const original=civilAnnalSource(g,kind,a.edict);
      return original?.record===record&&validCivilAnnal(g,original,a)?[{kind,source,text:original.fact,civil:{original,seal:a}}]:[];
    }
    if(nativeOfficeKind(kind)){
      const t=one(g._edictTracker,t=>t?._nativeDayOfficeAnnal?.sequence===note.sequence);
      const a=t?._nativeDayOfficeAnnal;
      if(a?.schema!==1||a.tracker!==t.id||!a.incumbent||!a.name||a.timeline!==source.timeline||
         a.kind!==kind||a.receipt!==source.receipt||a.matter!==source.matter||
         a.day!==note.day||a.turn!==note.turn)return [];
      const historical=global._offCivilAppointmentAnnalBasis?.(g,a,archived);
      return historical?[{kind,source,text:historical.text}]:[];
    }
    if(kind!=='exam-quota')return nativeMonthSources(g,note,refs);
    const quota=R.Civic?.examPlaces?.nativeAnnalSource?.(g,source,note.turn);
    return quota?[{kind:'quota',source,text:quota.text,quota}]:[];
  }
  // Formal folios retain only the independently checked arrangement and
  // original references. Keep their index separate from the short prompt bank.
  const nativeDayBookLimit=64;
  function fileNativeDayBody(g,row){
    const sequence=row?._refereeDayCloseout?.sequence,book=g?._refereeDayBodies;
    if(g!==global.GM||!row||g.clock?.inferenceSeq!==sequence||book!=null&&!Array.isArray(book)||
       one(g._aiMemory,nativeDayIndex(g,sequence))!==row||rows(book).some(nativeDayIndex(g,sequence)))return null;
    const note=nativeMonthNote(g,sequence,row),material=nativeMonthComposition(note);
    if(!material||note.day!==g.clock.lastInferenceDay||note.turn!==g.turn||note.memo.timeline!==g._timelineId||
       nativeFolioSources(g,note,material.refs).length!==material.refs.length)return null;
    const entry=Object.freeze({schema:1,id:row.id,turn:row.turn,_refereeDayCloseout:row._refereeDayCloseout});
    g._refereeDayBodies=rows(book).slice(1-nativeDayBookLimit).concat(entry);
    return entry;
  }
  function nativeDayBodyRetained(g,entry,saved){
    const sequence=entry?._refereeDayCloseout?.sequence;
    function same(world){
      const e=one(world._refereeDayBodies,nativeDayIndex(world,sequence));
      return !!e&&world._timelineId===entry._refereeDayCloseout.timeline&&JSON.stringify(e)===JSON.stringify(entry);
    }
    return !!entry&&g===global.GM&&same(g)&&(saved===undefined||same(saved));
  }
  function archivedDayNote(g,sequence,book,detached=false){
    const match=nativeDayIndex(g,sequence),filed=book.filter(match);
    // An older genuine short-bank-only body remains readable until that
    // note ages out. Do not try to infer a missing old composition.
    if(!filed.length){
      const recent=nativeMonthNote(g,sequence);
      return daytimeFolio(recent?.memo.kind)?null:recent;
    }
    const row=filed.length===1&&filed[0],note=row?.schema===1&&nativeMonthNote(g,sequence,row);
    if(!note||note.memo.timeline!==g._timelineId&&!detached&&
       !global.StateSnapshot?.ownsNativeOriginal?.(g,'native-day-book',note.memo,note.turn))return null;
    const recent=rows(g._aiMemory).filter(match);
    if(!recent.length){
      // On a manual local office reopen both the filed arrangement and the
      // actual appointment seal are admitted separately; never restore a
      // vanished model memory or assume a short note existed on an import.
      if(g.clock.inferenceSeq-sequence>=20)return note;
      if(!nativeOfficeKind(note.memo.kind))return null;
      const office=one(g._edictTracker,t=>t?._nativeDayOfficeAnnal?.sequence===sequence)?._nativeDayOfficeAnnal;
      const owns=global.StateSnapshot?.ownsNativeOriginal;
      return office&&owns?.(g,'native-day-book',note.memo,note.turn)&&
        owns(g,'civil-office-annal',office,note.turn)?note:null;
    }
    return recent.length===1&&nativeMonthNote(g,sequence,recent[0])&&recent[0].turn===row.turn&&
       JSON.stringify(recent[0]._refereeDayCloseout)===JSON.stringify(note.memo)?note:null;
  }
  // This projects already filed text only. The detached form is used solely
  // on an authenticated physical pair by storage; it does not grant an ancestry
  // capability to a copy or authorize a model call by itself.
  function filedHistorianEnd(g,before,requested,detached=false){
    const live=global.GM,seat=R.Pending?.playerSeat?.(live),book=rows(g?._refereeDayBodies);
    if(!seat?.ruler||g?.playerCharacterId!==seat.a.id||g.sid!==live.sid||g._campaignId!==live._campaignId||
       (!detached&&g!==live)||!Number.isSafeInteger(before)||
       global.__newui?.game?.perspective?.()?.previewing!==false)return null;
    const sequences=requested===undefined?[...new Set(book.map(e=>e?._refereeDayCloseout?.sequence))]:[requested];
    const notes=sequences.filter(sequence=>book.some(nativeDayIndex(g,sequence))).map(sequence=>archivedDayNote(g,sequence,book,detached))
      .filter(note=>note&&note.day<before&&(note.memo.kind==='exam-quota'||nativeCivilKind(note.memo.kind)))
      .sort((a,b)=>b.day-a.day||b.sequence-a.sequence);
    for(const note of notes){
      const material=nativeMonthComposition(note);
      if(material?.refs.length!==1)continue;
      const facts=nativeFolioSources(g,note,material.refs,true),fact=facts.length===1&&facts[0];
      if(!fact||fact.source.receipt!==material.recipe.order[0]||typeof fact.text!=='string'||
         !fact.text.trim()||fact.text.length>360||/[\r\n]/.test(fact.text))continue;
      let identity;
      if(fact.quota?.actor===seat.a.id&&fact.quota.side===seat.f.id){
        identity=[fact.quota.id,fact.quota.receipt.independent];
      }else if(fact.civil?.seal.actor===seat.a.id&&fact.civil.seal.side===seat.f.id){
        const {original:x,seal:a}=fact.civil,{agedRecall,...stamp}=a;
        const places=global.TM.TaxPolicy?.catalog?.(g)?.filter(p=>p.id===x.o.region),place=places?.length===1&&places[0].node;
        if(!place||!sourceIsUnrestricted(place,{censusPlace:true}))continue;
        const binding=['id','name','owner','currentOwner','controller','factionId','ownerFactionId',
          'controllerFactionId','sovereignFactionId','occupiedBy','mapRegionId','mapAccounting'];
        const owners=binding.map(k=>place[k]);
        if(JSON.stringify(owners)!==JSON.stringify(binding.map(k=>x.where[k])))continue;
        const e=x.paper;
        identity=[stamp,x.o,x.record.receipt,owners,[e.id,e.turn,e.time,e.text,e.source,e.polishVersion,e.styleLabel],x.ink.content];
      }else continue;
      const proof=JSON.stringify([note.memo,seat.a.id,seat.f.id,identity,fact.text]);
      return Object.freeze({sequence:note.sequence,day:note.day,ending:fact.text,proof});
    }
    return null;
  }
  function readNativeDayBodies(g){
    const TM=global.TM;
    if(g!==global.GM||!g?.running||g.busy||g._endTurnBusy||g._endTurnCommitPending||g._loadHydrationPending||
       g._clockMonthlyBusy||global._tmActiveLoadTransaction||global._tmWorldRollbackActive||
       global.__newui?.game?.perspective?.()?.previewing!==false||TM.RefereeRehearsalStorage?.name||
       R.Rehearsal?.partition?.()||TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.())return [];
    const book=rows(g._refereeDayBodies);
    const seqs=new Set(book.concat(rows(g._aiMemory)).filter(r=>r?._refereeDayCloseout?.compilation)
      .map(r=>r._refereeDayCloseout.sequence));
    return [...seqs].flatMap(sequence=>{
      const note=archivedDayNote(g,sequence,book),material=nativeMonthComposition(note);
      if(!material)return [];
      const {refs,recipe}=material,order=recipe.order;
      const facts=new Map(nativeFolioSources(g,note,refs,true).map(row=>[row.source.receipt,row]));
      const body=order.flatMap(id=>{
        const r=facts.get(id);
        if(!r)return [];
        const label=nativeCivilKind(r.kind)?dayCivilLanes[r.kind].citation:
          nativeOfficeKind(r.kind)?'官任原据':r.kind==='relief'?'赈运原据':r.kind==='quota'?'取士原据':'工程原据';
        return [recipe.style==='annal'?'【'+label+'】'+r.text:r.text];
      }).join('\n');
      const kind=note.memo.kind,folioTitle=nativeCivilKind(kind)?dayCivilLanes[kind].folio:
        nativeOfficeKind(kind)?'官职实录':kind==='exam-quota'?'取士实录':null;
      return body?[{id:'referee-day-text:'+sequence,day:note.day,turn:note.turn,body,...(folioTitle?{folioTitle}:{})}]:[];
    }).sort((a,b)=>b.day-a.day).slice(0,nativeDayBookLimit);
  }
  function hasNativeMonthRecap(g){
    return g?.clock?.lastMonthlyDay===g?.clock?.lastInferenceDay&&nativeMonthRecapRows(g,g?.clock?.inferenceSeq).length>0;
  }
  const pendingReliefRows=(g,sequence)=>R.ReliefGrant?.pendingReliefRecap?.(g,sequence)||[];
  const hasPendingReliefRecap=g=>pendingReliefRows(g,g?.clock?.inferenceSeq).length>0;
  const openReliefRows=(g,sequence)=>R.StateBoard?.openRelief(g,sequence)||[];
  const hasOpenReliefThreads=g=>openReliefRows(g,g?.clock?.inferenceSeq).length>0;
  function prepareOpenReliefThreads(g){
    return prepareNativeDayRecap(g,openReliefRows,'verifyConfiguredOpenReliefThread','【伏笔簿·未结原赈运】',
      ' 只待原转运进度，不另立案、不重拨、不报到账。');
  }
  function preparePendingReliefRecap(g){
    return prepareNativeDayRecap(g,pendingReliefRows,'verifyConfiguredPendingReliefRecap','【前窗留查·赈运未结】',
      ' 只待原转运进度，不另立案、不重拨、不报到账。');
  }
  function prepareNativeMonthRecap(g){
    return prepareNativeDayRecap(g,nativeMonthRecapRows,'verifyConfiguredNativeMonthRecap','【前窗已核月结实账·只读往事】',
      ' 不另立案、不重办。');
  }
  async function prepareNativeDayRecap(g,read,verify,header,ending){
    const TM=global.TM,p=global.P,gen=global._tmLoadGen,db=global.TM_SaveDB;
    if(g!==global.GM||!g?.running||!g.clock?.enabled||g._loadHydrationPending||global._tmActiveLoadTransaction||
       TM.RefereeRehearsalStorage?.name||R.Rehearsal?.partition?.()||
       typeof db?.[verify]!=='function')return null;
    const {lastInferenceDay:day,inferenceSeq:sequence,monthlySeq:month}=g.clock,
      today=g._tmTime?.currentDay,actor=g.playerCharacterId,campaignId=g._campaignId,turn=g.turn,
      parent=global.SaveManager?.configuredPhysicalParent?.(g);
    if(!parent?.token||!Number.isSafeInteger(today)||today<=day||!read(g,sequence).length)return null;
    const current=()=>global.GM===g&&global.P===p&&global._tmLoadGen===gen&&global.TM_SaveDB===db&&
      global.SaveManager?.configuredPhysicalParent?.(g)?.token===parent.token&&
      global.__newui?.game?.perspective?.()?.previewing===false&&
      !TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.()&&g.playerCharacterId===actor&&g._campaignId===campaignId&&
      g.turn===turn&&g._tmTime?.currentDay===today&&g.clock?.lastInferenceDay===day&&
      g.clock.inferenceSeq===sequence&&g.clock.monthlySeq===month;
    if(!current())return null;
    const approved=await db[verify](parent.token,{sid:g.sid,campaignId,
      timeline:parent.timeline,turn,actor,day,sequence,month},current);
    if(!approved?.length||!current())return null;
    return ()=>{
      const facts=current()?read(g,sequence).filter(r=>approved.includes(r.proof)).map(r=>r.text):[];
      return facts.length?header+facts.join(' ')+ending:'';
    };
  }
  function ordinaryRecallTarget(body,tools){
    const messages=body?.messages,i=messages?.findIndex(m=>m?.role==='user'&&typeof m.content==='string')??-1;
    if(i>=0)return {original:messages[i].content,replace(content){
      const next=messages.slice();next[i]={...next[i],content};return {...body,messages:next};
    }};
    if(!tools||!Array.isArray(body?.contents))return null;
    const contents=body.contents,j=contents.findIndex(m=>m?.role==='user'&&Array.isArray(m.parts));
    if(j<0)return null;
    const parts=contents[j].parts,k=parts.findIndex(p=>typeof p?.text==='string');
    if(k<0)return null;
    return {original:parts[k].text,replace(text){
      const next=contents.slice(),newParts=parts.slice();
      newParts[k]={...parts[k],text};next[j]={...next[j],parts:newParts};return {...body,contents:next};
    }};
  }
  // The original ordinary request is the fallback on time, proof or budget
  // failure. Never leave optional facts in compression, diagnostics, or retry
  // bodies: prepare each source against the actual original at each send.
  function ordinaryRecallWire(g,fits,tools=false){
    const available=check=>{try{return !!check();}catch(_){return false;}},
      school=g?._refereeMonthSchoolCarry?.schema===1,civil=available(()=>hasLegacyCivilRecall(g)),
      board=civil&&available(()=>R.StateBoard?.hasPolicies(g)),thread=available(()=>hasOpenReliefThreads(g));
    if(!school&&!civil&&!thread)return null;
    async function bounded(prepare){
      let timer;
      try{return await Promise.race([Promise.resolve().then(prepare),
        new Promise(resolve=>{timer=setTimeout(()=>resolve(null),350);})]);}
      catch(_){return null;}
      finally{clearTimeout(timer);}
    }
    return async body=>{
      const [schoolRead,boardRead,civilRead,threadRead]=await Promise.all([
        school?bounded(()=>R.ProjectProgress?.prepareLegacySchoolRecall?.(g)):null,
        board?bounded(()=>prepareLegacyCivilRecall(g,false,true)):null,
        civil?bounded(()=>prepareLegacyCivilRecall(g)):null,
        thread?bounded(()=>prepareOpenReliefThreads(g)):null
      ]);
      if(!schoolRead&&!boardRead&&!civilRead&&!threadRead)return null;
      return ()=>{
        try{
          const target=ordinaryRecallTarget(body,tools);
          if(!target)return null;
          const {original,replace}=target,anchor='=== state_board 结束 ===',position=original.indexOf(anchor),
            at=position<0?0:position+anchor.length;
          let included=[],payload=null;
          const optional=read=>{try{return read?.();}catch(_){return null;}};
          const append=note=>{
            if(!note)return false;
            const next=included.concat(note),
              candidate=replace(original.slice(0,at)+'\n'+next.join('\n')+'\n'+original.slice(at));
            if(!fits(candidate))return false;
            included=next;payload=JSON.stringify(candidate);
            return true;
          };
          append(optional(schoolRead));
          civilRecallParts(boardRead,civilRead,append);
          append(optional(threadRead));
          return payload;
        }catch(_){return null;}
      };
    };
  }
  function stripNativeCivilAnnalProofs(g){
    const book=g?.fiscalConfig,taxes=book?.taxPolicies,markets=g?._nativeMarketReceipts;
    function strip(rec){
      if(!obj(rec)||!Object.hasOwn(rec,'annal'))return rec;
      const {annal,...original}=rec;
      return original;
    }
    let out=g;
    if(rows(taxes).some(row=>obj(row?._nativeLandRelief)&&Object.hasOwn(row._nativeLandRelief,'annal')))
      out={...out,fiscalConfig:{...book,taxPolicies:taxes.map(row=>{
        const shown=strip(row?._nativeLandRelief);
        return shown===(row?._nativeLandRelief)?row:{...row,_nativeLandRelief:shown};
      })}};
    if(rows(markets).some(row=>obj(row)&&Object.hasOwn(row,'annal')))
      out={...out,_nativeMarketReceipts:markets.map(strip)};
    return out;
  }
  // Local to a true native boundary; never save a tentative capture or send
  // a person's pay to the referee, the ordinary model, or a public historian.
  const salaryMonths=new WeakMap(),salaryKinds=['money','grain','cloth'];
  const amountOk=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
  const one=(list,test)=>{const found=rows(list).filter(test);return found.length===1?found[0]:null;};
  function originalNativeMonth(g,b){
    const id='monthly:'+b.prior+':'+b.day,r=g._tmTime?.receipts?.[id];
    return Number.isSafeInteger(b.prior)&&b.prior>0&&b.prior<g.turn&&
      Number.isSafeInteger(b.day)&&b.day>=30&&b.day<=g.clock?.lastMonthlyDay&&
      r?.id===id&&r.fromTurn===b.prior&&r.toTurn===b.prior+1&&r.fromDay===b.day&&r.toDay===b.day&&r.days===30&&
      b.month===JSON.stringify([id,b.prior,b.prior+1,b.day,b.day,30,b.day-30]);
  }
  function salaryEvidence(g,b){
    if(!g?.running||b.sid!==g.sid||b.campaign!==g._campaignId||typeof b.timeline!=='string'||!b.timeline)return null;
    const actor=one(g.chars,c=>c?.id===b.actor),l=actor?.economyLedger;
    const r=one(g._salaryPaymentReceipts,x=>x?.id===b.id),e=one(l?.entries,x=>x?.id===b.id);
    if(l?.schema!=='tm-character-economy/2'||rows(l.salaryReceiptIds).filter(id=>id===b.id).length!==1||
       r?.paid!==true||r.characterId!==b.actor||r.payerId!==b.side||r.positionId!==b.position||
       r.fundId!==b.fund||r.turn!==b.prior||r.id!==['salary',b.sid,b.prior,b.side,b.position,b.actor,b.fund].join(':')||
       r.period?.turn!==r.turn||r.period.turnKey!==b.sid+':'+b.prior||r.period.days!==30||
       r.period.daysPerMonth!==30||r.period.daysPerYear!==360||e?.kind!=='salary'||e.direction!=='income'||e.label!=='俸料收讫'||
       e.turn!==r.turn||e.payerId!==r.payerId||e.fundId!==r.fundId||e.positionId!==r.positionId||
       !salaryKinds.every((k,i)=>amountOk(r.amount?.[k])&&amountOk(r.due?.[k])&&r.amount[k]<=r.due[k]&&
          e.amount?.[k]===r.amount[k]&&(i===0?['两','贯'].includes(r.period.unit?.[k]):r.period.unit?.[k]===['','石','匹'][i]))||
       !salaryKinds.some(k=>r.amount[k]>0))return null;
    const values=salaryKinds.map(k=>[r.amount[k],r.due[k],r.period.unit[k]]);
    return {r,proof:JSON.stringify(values),values};
  }
  function collectNativeSalary(g,prior,day){
    const TM=global.TM,seat=R.Pending?.playerSeat?.(g);
    if(!seat||seat.ruler||!g._campaignId||!g._timelineId||TM.RefereeRehearsalStorage?.name||
       R.Rehearsal?.partition?.()||global.__newui?.game?.perspective?.()?.previewing===true)return null;
    const actor=seat.a.id,side=seat.f.id,existing=new Set(rows(g._salaryPaymentReceipts).map(r=>r?.id));
    const fund=TM.PublicTreasury?.getFactionAccountRef?.({game:g,factionId:side,kind:'central'});
    if(fund!=='guoku')return null; // No guessing from salary schedules, institutional or regional pay.
    const H=TM.OfficeHolderState;
    const named=H?.activeAssignments?.(g,seat.a,{organizationId:side}).filter(a=>
      !a.delegated&&a.principalCharacterId===actor&&a.pos?.fiscalFunding==='central'&&
      H.positions(g,{positionId:a.positionId}).length===1&&
      TM.OfficeTenure?.isCurrentAppointment?.(g,a)===true)||[];
    if(!named.length)return null;
    const base={sid:g.sid,campaign:g._campaignId,timeline:g._timelineId,actor,side,day,prior,fund};
    let paid=null;
    return {
      paid(){
        if(g!==global.GM||g.turn!==prior||g._lastFixedExpenseTurn!==prior)return;
        const r=one(g._salaryPaymentReceipts,x=>x?.characterId===actor&&x.turn===prior&&x.paid===true&&!existing.has(x.id));
        if(!r||!one(named,a=>a.positionId===r.positionId))return;
        const b={...base,id:r.id,position:r.positionId},real=salaryEvidence(g,b);
        if(!real||!salaryKinds.every(k=>{
          const detail=rows(g.guoku?.ledgers?.[k]?.sinkDetails?.fenglu).filter(x=>x?.id===r.positionId);
          return r.amount[k]===0?detail.length===0:detail.length===1&&detail[0].amount===r.amount[k];
        }))return;
        paid={...b,proof:real.proof};
      },
      seal(month){
        const b={...paid,month};
        if(paid&&originalNativeMonth(g,b)&&salaryEvidence(g,b)?.proof===b.proof)
          salaryMonths.set(g,Object.freeze(b));
      }
    };
  }
  function nativeSalaryOffer(g,rolled){
    const b=salaryMonths.get(g),seat=R.Pending?.playerSeat?.(g);
    if(!b||!rolled||b.timeline!==g._timelineId||!seat||seat.ruler||seat.a.id!==b.actor||seat.f.id!==b.side||
       rolled.day!==b.day||rolled.previousTurn!==b.prior||rolled.receipt!==b.month||
       global.__newui?.game?.perspective?.()?.previewing===true||
       !originalNativeMonth(g,b)||salaryEvidence(g,b)?.proof!==b.proof||
       rows(g._refereeNativeSalaryAnnals).some(x=>x?.id===b.id||x?.actor===b.actor&&x.day===b.day))return null;
    return b;
  }
  function stageNativeSalary(g,win,rolled,b){
    if(!b||nativeSalaryOffer(g,rolled)!==b)return null;
    const mark=Object.freeze({...b,schema:1,sequence:win.inferenceSeq+1});
    g._refereeNativeSalaryAnnals=rows(g._refereeNativeSalaryAnnals).slice(-19).concat(mark);
    return mark;
  }
  function retainedNativeSalary(g,mark,saved){
    const exact=JSON.stringify(mark),check=world=>{
      const old=one(world._refereeNativeSalaryAnnals,x=>x?.id===mark.id);
      return JSON.stringify(old)===exact&&world._timelineId===mark.timeline&&originalNativeMonth(world,mark)&&salaryEvidence(world,mark)?.proof===mark.proof&&
        world.playerCharacterId===mark.actor&&world.clock?.inferenceSeq===mark.sequence;
    };
    return g===global.GM&&check(g)&&(!saved||check(saved));
  }
  function readNativeSalaryAnnals(g,cid){
    const TM=global.TM;
    if(g!==global.GM||!g?.running||g.busy||g._endTurnBusy||g._endTurnCommitPending||g._clockMonthlyBusy||
       g._loadHydrationPending||global._tmActiveLoadTransaction||global._tmWorldRollbackActive||
       global.__newui?.game?.perspective?.()?.previewing!==false||TM.RefereeRehearsalStorage?.name||
       R.Rehearsal?.partition?.()||TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.())return [];
    const seat=R.Pending?.playerSeat?.(g);
    if(!seat||seat.a.id!==cid)return [];
    const all=rows(g._refereeNativeSalaryAnnals);
    return all.flatMap(b=>{
      if(b?.schema!==1||b.actor!==cid||b.side!==seat.f.id||
         !Number.isSafeInteger(b.sequence)||b.sequence<2||b.sequence>g.clock?.inferenceSeq||
         all.filter(x=>x?.id===b.id||x?.actor===b.actor&&x.day===b.day).length!==1||
         !originalNativeMonth(g,b))return [];
      const actual=salaryEvidence(g,b);
      if(!actual||actual.proof!==b.proof)return [];
      const paid=actual.values.filter(([v])=>v>0).map(([v,,unit])=>v+' '+unit).join('、');
      const date='第 '+b.day+' 日',title='本人俸料收讫',summary=date+'，本人已收俸料 '+paid+'。只记实收，不作本期应发或结欠。';
      return [{id:'referee-native-salary:'+b.sequence,turn:b.prior+1,day:b.day,date,title,summary,privateLocal:true,
        entries:[{title,text:summary,source:'公库实付及本人收讫原据',channel:'direct'}]}];
    }).sort((a,b)=>b.day-a.day);
  }
  const centralMonths=new WeakMap();
  const sameMoney=(left,right)=>Number.isFinite(left)&&Number.isFinite(right)&&
    Math.abs(left-right)<=Math.max(1e-8,Math.max(Math.abs(left),Math.abs(right))*1e-12);
  function centralMoney(g){
    const book=g?.guoku,m=book?.ledgers?.money,unit=global.FiscalEngine?.explicitCentralMoneyUnit?.(g);
    if(!unit||![book,m].every(x=>sourceIsUnrestricted(x))||
       !Number.isFinite(m.stock)||m.stock!==book.money||m.stock!==book.balance)return null;
    return {m,unit};
  }
  function closingMoney(g){
    const c=centralMoney(g),m=c?.m;
    if(!m)return null;
    const counters=[m.thisTurnIn,m.thisTurnOut];
    if(!counters.every(amountOk)||![m.sources,m.sinks].every(obj))return null;
    const flow=[m.sources,m.sinks].map(book=>Object.entries(book).sort(([a],[b])=>a<b?-1:a===b?0:1));
    if(!flow.every((rows,i)=>rows.every(([,v])=>amountOk(v))&&sameMoney(rows.reduce((s,[,v])=>s+v,0),counters[i])))return null;
    return {unit:c.unit,stock:m.stock,inn:counters[0],out:counters[1],basis:JSON.stringify(flow)};
  }
  function exactCentralMonth(g,b){
    const x=closingMoney(g);
    return x?.unit===b.unit&&x.stock===b.stock&&x.inn===b.inn&&x.out===b.out&&x.basis===b.basis&&
      g._lastCascadeTaxTurn===b.prior&&g._lastCascadeTurn===b.prior&&g._lastFixedExpenseTurn===b.prior&&
      g._campaignId===b.campaign&&g._timelineId===b.timeline&&g.sid===b.sid&&originalNativeMonth(g,b);
  }
  function collectNativeCentralMonth(g,prior,day){
    const TM=global.TM,seat=R.Pending?.playerSeat?.(g),c=centralMoney(g);
    if(!seat?.ruler||!c||!g._campaignId||!g._timelineId||TM.RefereeRehearsalStorage?.name||
       R.Rehearsal?.partition?.()||global.__newui?.game?.perspective?.()?.previewing===true||
       TM.PublicTreasury?.getFactionAccountRef?.({game:g,factionId:seat.f.id,kind:'central'})!=='guoku')return null;
    const base={sid:g.sid,campaign:g._campaignId,timeline:g._timelineId,actor:seat.a.id,side:seat.f.id,
      day,prior,opening:c.m.stock};
    return {seal(month){
      const end=closingMoney(g);
      if(!end||end.unit!==c.unit||!sameMoney(base.opening+end.inn-end.out,end.stock))return;
      const b={...base,...end,month};
      if(g===global.GM&&g._clockMonthlyBusy&&exactCentralMonth(g,b))centralMonths.set(g,Object.freeze(b));
    }};
  }
  function nativeCentralOffer(g,rolled){
    const b=centralMonths.get(g),seat=R.Pending?.playerSeat?.(g);
    if(!b||!rolled||!seat?.ruler||seat.a.id!==b.actor||seat.f.id!==b.side||
       rolled.day!==b.day||rolled.previousTurn!==b.prior||rolled.receipt!==b.month||
       global.__newui?.game?.perspective?.()?.previewing===true||!exactCentralMonth(g,b)||
       rows(g._refereeNativeFiscalMonths).some(x=>x?.day===b.day||x?.prior===b.prior))return null;
    return b;
  }
  function stageNativeCentralMonth(g,win,rolled,b){
    if(!b||nativeCentralOffer(g,rolled)!==b)return null;
    // Verify itemization while sealing without putting that itemization in
    // a second saved book; the local receipt only contains the actual totals.
    const {basis,...totals}=b,mark=Object.freeze({...totals,schema:1,sequence:win.inferenceSeq+1});
    g._refereeNativeFiscalMonths=rows(g._refereeNativeFiscalMonths).slice(-11).concat(mark);
    return {mark,basis};
  }
  function retainedNativeCentralMonth(g,source,saved){
    const {mark,basis}=source,encoded=JSON.stringify(mark);
    const same=world=>JSON.stringify(one(world._refereeNativeFiscalMonths,x=>x?.day===mark.day))===encoded&&
      exactCentralMonth(world,{...mark,basis})&&world.playerCharacterId===mark.actor&&world.clock?.inferenceSeq===mark.sequence;
    return g===global.GM&&same(g)&&(!saved||same(saved));
  }
  function readNativeCentralMonths(g){
    const TM=global.TM,RV=TM.ReportedView;
    if(g!==global.GM||!g?.running||g.busy||g._endTurnBusy||g._endTurnCommitPending||g._clockMonthlyBusy||
       g._loadHydrationPending||global._tmActiveLoadTransaction||global._tmWorldRollbackActive||
       global.__newui?.game?.perspective?.()?.previewing!==false||TM.RefereeRehearsalStorage?.name||
       R.Rehearsal?.partition?.()||TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.()||
       !RV?.active||!RV?.revealed||RV.active(global.P)&&!RV.revealed('fiscal','history'))return [];
    const seat=R.Pending?.playerSeat?.(g),c=centralMoney(g),all=rows(g._refereeNativeFiscalMonths);
    if(!seat?.ruler||!c||TM.PublicTreasury?.getFactionAccountRef?.({game:g,factionId:seat.f.id,kind:'central'})!=='guoku')return [];
    return all.flatMap(b=>{
      if(b?.schema!==1||b.sid!==g.sid||b.campaign!==g._campaignId||b.actor!==seat.a.id||b.side!==seat.f.id||
         typeof b.timeline!=='string'||!b.timeline||b.unit!==c.unit||
         !Number.isSafeInteger(b.sequence)||b.sequence<2||b.sequence>g.clock?.inferenceSeq||
         all.filter(x=>x?.day===b.day||x?.prior===b.prior).length!==1||
         !originalNativeMonth(g,b)||!amountOk(b.inn)||!amountOk(b.out)||
         !sameMoney(b.opening+b.inn-b.out,b.stock))return [];
      return [{nativeSettled:true,turn:b.prior+1,day:b.day,inn:b.inn,out:b.out,net:b.inn-b.out,balance:b.stock,unit:b.unit}];
    });
  }
  const mintFrames=new WeakMap(),mintMonths=new WeakMap(),mintTag='铸钱净息';
  const authoredMints=['tang-jianghuai-mints','tang-lingnan-mints'];
  function mintOriginal(g,turn){
    const source=one(global.P?.scenarios,s=>s?.id===g.sid)?.fiscalConfig?.currencyRules,cash=g.currency;
    if(g.sid!=='sc-tang840-840'||source?.accounting?.schema!=='tm-market-ledger/2'||
       !amountOk(source.accounting.coinPerMoney)||!(source.accounting.coinPerMoney>0)||
       cash?.accounting?.schema!=='tm-market-ledger/2'||cash.accounting.coinPerMoney!==source.accounting.coinPerMoney||
       ![source,cash,cash.coins?.copper].every(x=>sourceIsUnrestricted(x)))return null;
    const history=rows(cash.coins.copper.mintHistory).filter(row=>row?.turn===turn);
    if(history.length!==authoredMints.length)return null;
    const items=authoredMints.map(id=>{
      const rule=one(source.mintAgencies,x=>x?.id===id),agency=one(cash.mintAgencies,x=>x?.id===id),row=one(history,x=>x?.agency===id);
      if(!rule?.name||agency?.name!==rule.name||rule.coinType!=='copper'||agency.coinType!=='copper'||
         !(rule.seignioragePerUnit>0)||!amountOk(rule.seignioragePerUnit)||agency.seignioragePerUnit!==rule.seignioragePerUnit||
         !row||!(row.amount>0)||!amountOk(row.amount)||!amountOk(row.purity)||
         ![rule,agency,row].every(x=>sourceIsUnrestricted(x)))return null;
      return {agency:id,name:rule.name,qty:row.amount,purity:row.purity,interest:row.amount*rule.seignioragePerUnit/source.accounting.coinPerMoney};
    });
    if(items.some(r=>!r))return null;
    return {items,amount:items.reduce((sum,row)=>sum+row.interest,0)};
  }
  function mintBook(g){
    const c=centralMoney(g), tagged=c?.m.sources?.[mintTag]??0;
    return c?.unit==='贯'&&amountOk(tagged)&&amountOk(c.m.thisTurnIn)?
      {stock:c.m.stock,inn:c.m.thisTurnIn,tagged}:null;
  }
  function mintEquivalent(g,b){
    const actual=mintOriginal(g,b.prior+1);
    return g.sid===b.sid&&g._campaignId===b.campaign&&actual&&JSON.stringify(actual.items)===JSON.stringify(b.items)&&
      sameMoney(actual.amount,b.amount)&&originalNativeMonth(g,b);
  }
  function mintExactMonth(g,b){
    const current=mintBook(g);
    return !!(current&&g._timelineId===b.timeline&&g.currency?._lastDeclaredMintTurn===b.prior+1&&
      g._lastCascadeTaxTurn===b.prior&&sameMoney(current.tagged,b.amount)&&mintEquivalent(g,b));
  }
  function collectNativeMintMonth(g,prior,day){
    if(g.sid!=='sc-tang840-840')return null;
    const TM=global.TM,seat=R.Pending?.playerSeat?.(g);
    if(!seat?.ruler||seat.f.id!=='唐朝廷'||!mintBook(g)||!g._campaignId||!g._timelineId||
       TM.RefereeRehearsalStorage?.name||R.Rehearsal?.partition?.()||global.__newui?.game?.perspective?.()?.previewing===true||
       TM.PublicTreasury?.getFactionAccountRef?.({game:g,factionId:seat.f.id,kind:'central'})!=='guoku')return null;
    const frame={sid:g.sid,campaign:g._campaignId,timeline:g._timelineId,actor:seat.a.id,side:seat.f.id,day,prior};
    mintFrames.set(g,frame);
    const clear=()=>{if(mintFrames.get(g)===frame)mintFrames.delete(g);};
    return {clear,seal(month){
      clear();
      if(!frame.credit||g!==global.GM||!g._clockMonthlyBusy||g.playerCharacterId!==frame.actor)return;
      const {credit,...basis}=frame,b={...basis,...credit,month};
      if(mintExactMonth(g,b))mintMonths.set(g,Object.freeze(b));
    }};
  }
  function captureNativeMintCredit(g,mintTurn,amount){
    const frame=mintFrames.get(g);
    if(!frame||frame.credit||g!==global.GM||!g._clockMonthlyBusy||g.turn!==mintTurn||frame.prior+1!==mintTurn||
       g._tmTime?.currentDay!==frame.day||g.playerCharacterId!==frame.actor||g._timelineId!==frame.timeline)return null;
    const original=mintOriginal(g,mintTurn),before=mintBook(g);
    if(!before||before.tagged!==0||!original||!(amount>0)||!sameMoney(original.amount,amount))return null;
    return credited=>{
      if(frame!==mintFrames.get(g)||frame.credit||credited?.ok!==true||!sameMoney(credited.added?.money,amount))return;
      const after=mintBook(g);
      if(after&&sameMoney(after.stock,before.stock+amount)&&
         sameMoney(after.inn,before.inn+amount)&&sameMoney(after.tagged,amount))frame.credit={items:original.items,amount};
    };
  }
  function nativeMintOffer(g,rolled){
    const b=mintMonths.get(g),seat=R.Pending?.playerSeat?.(g);
    if(!b||!rolled||!seat?.ruler||seat.a.id!==b.actor||seat.f.id!==b.side||
       rolled.day!==b.day||rolled.previousTurn!==b.prior||rolled.receipt!==b.month||
       global.__newui?.game?.perspective?.()?.previewing===true||!mintExactMonth(g,b)||
       rows(g._refereeNativeMintMonths).some(x=>x?.day===b.day||x?.prior===b.prior))return null;
    return b;
  }
  function stageNativeMintMonth(g,win,rolled,b){
    if(nativeMintOffer(g,rolled)!==b)return null;
    const mark=Object.freeze({...b,schema:1,sequence:win.inferenceSeq+1});
    g._refereeNativeMintMonths=rows(g._refereeNativeMintMonths).slice(-11).concat(mark);
    return mark;
  }
  function retainedNativeMintMonth(g,b,saved){
    const same=world=>JSON.stringify(one(world._refereeNativeMintMonths,row=>row?.day===b.day))===JSON.stringify(b)&&
      mintExactMonth(world,b)&&world.playerCharacterId===b.actor&&world.clock?.inferenceSeq===b.sequence;
    return g===global.GM&&same(g)&&(!saved||same(saved));
  }
  function readNativeMintMonths(g){
    const TM=global.TM,RV=TM.ReportedView;
    if(g!==global.GM||!g?.running||g.busy||g._endTurnBusy||g._endTurnCommitPending||g._clockMonthlyBusy||
       g._loadHydrationPending||global._tmActiveLoadTransaction||global._tmWorldRollbackActive||
       global.__newui?.game?.perspective?.()?.previewing!==false||TM.RefereeRehearsalStorage?.name||
       R.Rehearsal?.partition?.()||TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.()||
       !RV?.active||!RV?.revealed||RV.active(global.P)&&!RV.revealed('fiscal','history'))return [];
    const seat=R.Pending?.playerSeat?.(g),all=rows(g._refereeNativeMintMonths);
    if(!seat?.ruler||!mintBook(g)||TM.PublicTreasury?.getFactionAccountRef?.({game:g,factionId:seat.f.id,kind:'central'})!=='guoku')return [];
    return all.flatMap(b=>{
      if(b?.schema!==1||b.actor!==seat.a.id||b.side!==seat.f.id||!b.timeline||
         !Number.isSafeInteger(b.sequence)||b.sequence<2||b.sequence>g.clock?.inferenceSeq||
         !Number.isSafeInteger(g.currency?._lastDeclaredMintTurn)||g.currency._lastDeclaredMintTurn<b.prior+1||
         all.filter(x=>x?.day===b.day||x?.prior===b.prior).length!==1||!mintEquivalent(g,b))return [];
      return [{turn:b.prior+1,day:b.day,amount:b.amount,unit:'贯',
        agencies:b.items.map(i=>({name:i.name,qty:i.qty,interest:i.interest}))}];
    });
  }
  // A provincial bill is not the central balance. Record only the original
  // silver clause's computed levy and actual remittance in this real month.
  function nativeLandLevySource(g,edict){
    const TM=global.TM,x=civilAnnalSource(g,'land-tax',edict),a=x?.record?.annal;
    if(!x||!validCivilAnnal(g,x,a)||x.o.tax!=='land_silver'||
       TM.NativeFiscal?.enabled(g)||global.FiscalEngine?.explicitCentralMoneyUnit?.(g)!=='两')return null;
    const places=TM.TaxPolicy?.catalog?.(g)||[],target=one(places,d=>d?.id===x.o.region);
    if(!target?.allowed||!target.leaf||target.node!==x.where||
       places.some(d=>d!==target&&(d.name===target.name||d.keys.some(k=>target.keys.includes(k)))))return null;
    const map=g.mapData||g.map,seat=R.Pending?.playerSeat?.(g);
    if(rows(map?.regions).filter(t=>target.keys.includes(t?.id))
         .some(t=>!sourceIsUnrestricted(t,{censusPlace:true})||!R.Writes?.mapAuthority?.(t,map,seat.f)||
           t.taxAuthorityFactionId!=null&&t.taxAuthorityFactionId!==seat.f.id&&t.taxAuthorityFactionId!==seat.f.name))return null;
    const taxes=global.FiscalEngine?.taxPolicyCatalog?.(g),tax=one(taxes,t=>t?.id==='land_silver');
    if(!tax||one(taxes,t=>t?.sourceTag==='tianfu')!==tax||tax.name!=='田赋折银（条编）'||tax.base!=='arableLand'||
       tax.storeAs!=='money'||tax.annual!==true||tax.enabled===false||!sourceIsUnrestricted(tax))return null;
    return {x,target,tax,signature:JSON.stringify([x.record,x.row,x.paper,x.ink,tax])};
  }
  function levyReliefDays(x,day){
    return Math.max(0,Math.min(day+1,x.row.endDay)-Math.max(day-29,x.row.startDay));
  }
  function nativeLandLevyPeriod(x,day){
    // Only the original relief's affected months and a directly adjacent
    // restoring month when its expiry is exactly the opening of that month.
    return Number.isSafeInteger(day)&&day>=30&&day-29<=x.row.endDay&&day>=x.row.startDay;
  }
  function collectNativeLandLevy(g,prior,day){
    const TM=global.TM;
    if(g!==global.GM||!g._clockMonthlyBusy||TM.RefereeRehearsalStorage?.name||R.Rehearsal?.partition?.()||
       global.__newui?.game?.perspective?.()?.previewing!==false||!centralMoney(g))return null;
    const candidates=nativeCivilItems(g,'land-tax').flatMap(r=>{
      const q=nativeLandLevySource(g,r.record?.origin?.edict);
      return q&&nativeLandLevyPeriod(q.x,day)?[q]:[];
    });
    if(candidates.length!==1)return null;
    const initial=candidates[0],{x,target}=initial;
    if(rows(g.fiscalConfig?.taxPolicies).some(p=>p!==x.row&&p?.status!=='revoked'&&p.startDay<=day&&
         (p.endDay==null||p.endDay>day-29)&&(p.factionId===x.o.side||p.factionName===TM.TaxPolicy.player(g).name)&&
         rows(p.regionKeys).some(k=>target.keys.includes(k))&&
         (rows(p.taxIds).includes(x.o.tax)||!rows(p.taxIds).length&&['land','all'].includes(p.taxKind))))return null;
    let seen=0,values=null;
    return {assess(div,tax,assessed,central){
      if(div.id!==target.id)return;
      seen++;
      if(div===target.node&&div.name===target.name&&tax.id===x.o.tax&&tax.sourceTag==='tianfu'&&tax.storeAs==='money'&&
         sourceIsUnrestricted(tax)&&amountOk(assessed)&&amountOk(central)&&central<=assessed)values={assessed,central};
    },seal(month,result){
      const next=nativeLandLevySource(g,x.edict),all=rows(g._refereeNativeLandLevyMonths);
      const posted=book=>book?.tianfu?.[target.name]??0;
      if(seen!==1||!values||!result?.ok||!result.totals||next?.signature!==initial.signature||
         !sameMoney(values.central,posted(result.totals.contribByCategory))||
         !sameMoney(values.central,posted(g.guoku?._sourceContributors))||
         g._lastCascadeTaxTurn!==prior||!originalNativeMonth(g,{prior,day,month})||!centralMoney(g)||
         all.some(b=>b?.day===day&&b?.edict===x.edict))return;
      g._refereeNativeLandLevyMonths=all.slice(-11).concat(Object.freeze({schema:1,edict:x.edict,campaign:x.o.campaign,
         originalTimeline:x.o.timeline,actor:x.o.actor,side:x.o.side,region:x.o.region,policy:x.row.id,receipt:x.record.receipt,
         prior,day,month,reliefDays:levyReliefDays(x,day),...values}));
    }};
  }
  function readNativeLandLevy(g){
    const TM=global.TM,RV=TM.ReportedView;
    if(g!==global.GM||!g?.running||g.busy||g._endTurnBusy||g._endTurnCommitPending||g._clockMonthlyBusy||
       g._loadHydrationPending||global._tmActiveLoadTransaction||global._tmWorldRollbackActive||
       global.__newui?.game?.perspective?.()?.previewing!==false||TM.RefereeRehearsalStorage?.name||
       R.Rehearsal?.partition?.()||TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.()||
       !RV?.active||!RV?.revealed||RV.active(global.P)&&!RV.revealed('fiscal','history')||!centralMoney(g))return [];
    const all=rows(g._refereeNativeLandLevyMonths);
    return all.flatMap(b=>{
      const q=nativeLandLevySource(g,b?.edict),x=q?.x;
      if(!x||b.schema!==1||!sourceIsUnrestricted(b)||b.campaign!==x.o.campaign||b.originalTimeline!==x.o.timeline||
         b.actor!==x.o.actor||b.side!==x.o.side||b.region!==x.o.region||b.policy!==x.row.id||b.receipt!==x.record.receipt||
         !originalNativeMonth(g,b)||!nativeLandLevyPeriod(x,b.day)||b.reliefDays!==levyReliefDays(x,b.day)||
         !amountOk(b.assessed)||!amountOk(b.central)||b.central>b.assessed||
         all.filter(e=>e?.edict===b.edict&&(e?.day===b.day||e?.prior===b.prior)).length!==1)return [];
      return [{day:b.day,name:q.target.name,reliefDays:b.reliefDays,assessed:b.assessed,central:b.central,unit:'两'}];
    });
  }
  function stripNativeAnnalProofs(g){
    let out=stripNativeCivilAnnalProofs(stripNativeOfficeAnnalProof(g));
    if(rows(out?._edictTracker).some(t=>obj(t)&&Object.hasOwn(t,'_nativeDayOfficeAnnal')))
      out={...out,_edictTracker:out._edictTracker.map(t=>{
        if(!obj(t)||!Object.hasOwn(t,'_nativeDayOfficeAnnal'))return t;
        const {_nativeDayOfficeAnnal,...ordinary}=t;
        return ordinary;
      })};
    const nativeLetter=l=>obj(l)&&['_nativeOnlyLetter','_nativeOnlyLetterArrival','_nativeOnlyLetterPersonalReceipt']
      .some(k=>Object.hasOwn(l,k));
    if(rows(out?.letters).some(nativeLetter)){
      out={...out,letters:out.letters.map(l=>{
        if(!nativeLetter(l))return l;
        const postal=Object.hasOwn(l,'_nativeOnlyLetter')||Object.hasOwn(l,'_nativeOnlyLetterArrival');
        const {_nativeOnlyLetter,_nativeOnlyLetterArrival,_nativeOnlyLetterPersonalReceipt,...letter}=l;
        // Keep the actual private paper and its no-reply classification.
        // A stray biography field alone cannot reclassify ordinary mail.
        return postal?{...letter,_nativeOnlyLetterCopy:true}:letter;
      })};
    }
    const scopedPost=p=>obj(p)&&(Object.hasOwn(p,'_nativeMemorialDispatch')||Object.hasOwn(p,'_nativeMemorialRefusal'));
    // The old loader restores its saved plan mirror over the live field.
    // De-authorize both representations of a portable private envelope.
    for(const key of ['_npcPlans','_savedNpcPlans'])if(rows(out?.[key]).some(scopedPost)){
      out={...out,[key]:out[key].map(p=>{
        if(!scopedPost(p))return p;
        const {_nativeMemorialDispatch,_nativeMemorialRefusal,...copy}=p;
        return {...copy,_nativeMemorialCopy:true}; // classification conveys no original authority
      })};
    }
    const sealedDiplomacy=p=>obj(p)&&(Object.hasOwn(p,'_nativeFirstDiplomaticProposal')||Object.hasOwn(p,'_nativeDiplomaticDeferral'));
    if(rows(out?.facs).some(f=>rows(f?._incomingProposals).some(sealedDiplomacy))){
      out={...out,facs:out.facs.map(f=>rows(f?._incomingProposals).some(sealedDiplomacy)?{...f,
        _incomingProposals:f._incomingProposals.map(p=>{
          if(!sealedDiplomacy(p))return p;
          const {_nativeFirstDiplomaticProposal,_nativeDiplomaticDeferral,...original}=p;
          if(!_nativeFirstDiplomaticProposal||!Array.isArray(original.messages))return original;
          // A portable copy has no native authority. The classification
          // must survive, or a later ordinary send could deliver this copy.
          const native=global.TM?.FactionDiplomacy?.usesNativeEnvelope;
          return {...original,messages:original.messages.map((m,i)=>
            (native?native(p,m):i===0&&m?.kind==='proposal')?{...m,_nativeDiplomaticOnly:true}:m)};
        })}:f)};
    }
    const events=out?.triggeredHistoryEvents,council=events?.rh_che_jia_nanxing;
    if(council&&(council.refereeCouncilMode==='configured-day'||council.refereeCouncil?.mode==='configured-day')){
      const {refereeCouncil,...seen}=council;
      // Preserve the trigger and its real world effects, not the seat's
      // private original or permission to choose it again from the copy.
      out={...out,triggeredHistoryEvents:{...events,rh_che_jia_nanxing:{...seen,refereeCouncilMode:'configured-day-copy'}}};
    }
    if(obj(out)&&(Object.hasOwn(out,'_refereeNativeSalaryAnnals')||Object.hasOwn(out,'_refereeNativeFiscalMonths')||Object.hasOwn(out,'_refereeNativeMintMonths')||Object.hasOwn(out,'_refereeNativeLandLevyMonths'))){
      const {_refereeNativeSalaryAnnals,_refereeNativeFiscalMonths,_refereeNativeMintMonths,_refereeNativeLandLevyMonths,...ordinary}=out;
      out=ordinary;
    }
    const localCourt=m=>obj(m)&&['_nativeOpeningCourtAdmission','_nativeOpeningCourtDefer','_nativeOpeningCourtSeal','_nativeOpeningCourtReview',
      '_nativeOpeningCourtReviewOpened','_nativeOpeningCourtReviewSeal'].some(k=>Object.hasOwn(m,k));
    const stripCourt=m=>{
      if(!localCourt(m))return m;
      const {_nativeOpeningCourtAdmission,_nativeOpeningCourtDefer,_nativeOpeningCourtSeal,_nativeOpeningCourtReview,
        _nativeOpeningCourtReviewOpened,_nativeOpeningCourtReviewSeal,...ordinary}=m;
      return ordinary;
    };
    const heldOriginal=rows(out?.memorials).filter(p=>p?.id==='mem_jianyan_huangpan_wangbo_xingdong');
    const heldPaper=h=>h?._nativeOpeningCourtHold?.paper||
      (heldOriginal.length===1&&[heldOriginal[0]._nativeOpeningCourtSeal,heldOriginal[0]._nativeOpeningCourtReviewSeal]
        .some(a=>a?.status==='blocked'&&a.seal===h?.meta?.sealedEdict?.id&&a.track===h?.chaoyiTrackId)?heldOriginal[0].id:null);
    if(rows(out?._ccHeldItems).some(heldPaper))
      out={...out,_ccHeldItems:out._ccHeldItems.map(h=>{
        const paper=heldPaper(h);
        return paper?{...h,_nativeOpeningCourtHold:{paper,copy:true}}:h;
      })};
    const localAgenda=q=>q?._nativeOpeningCourtReview||q?._nativeOpeningCourtDefer;
    if(rows(out?._pendingTinyiTopics).some(localAgenda))
      out={...out,_pendingTinyiTopics:out._pendingTinyiTopics.filter(q=>!localAgenda(q))};
    if(rows(out?.memorials).some(localCourt))out={...out,memorials:out.memorials.map(stripCourt)};
    if(rows(out?._courtRecords).some(r=>localCourt(r)||r?._nativeOpeningCourtFollowReached))
      out={...out,_courtRecords:out._courtRecords.map(r=>{
        const base=stripCourt(r);
        if(!base?._nativeOpeningCourtFollowReached)return base;
        const {_nativeOpeningCourtFollowReached,...ordinary}=base;
        return ordinary;
      })};
    const followPaper=rows(g?.memorials).find(p=>p?.id==='mem_jianyan_huangpan_wangbo_xingdong');
    const specialFollow=e=>e?._nativeOpeningCourtFollowUp?.paper||
      ([followPaper?._nativeOpeningCourtSeal,followPaper?._nativeOpeningCourtReviewSeal]
       .some(a=>['issued','reissued'].includes(a?.status)&&a.track===e?.topicId&&a.turn===e?.turn)?followPaper.id:null);
    if(rows(out?.tinyi?.followUpQueue).some(specialFollow))
      out={...out,tinyi:{...out.tinyi,followUpQueue:out.tinyi.followUpQueue.map(e=>{
        const paper=specialFollow(e);
        if(!paper)return e;
        const {_nativeOpeningCourtFollowReached,...ordinary}=e;
        return {...ordinary,_nativeOpeningCourtFollowUp:{paper,copy:true}};
      })}};
    if(rows(out?.edicts).some(e=>e?._refereeSongTravelOrigin)){
      out={...out,edicts:out.edicts.map(e=>{
        if(!e?._refereeSongTravelOrigin)return e;
        const {_refereeSongTravelOrigin,...ordinary}=e;
        return ordinary;
      })};
    }
    if(rows(out?._edictTracker).some(t=>t?._refereeSongTravelArrival)){
      out={...out,_edictTracker:out._edictTracker.map(t=>{
        if(!t?._refereeSongTravelArrival)return t;
        const {_refereeSongTravelArrival,...ordinary}=t;
        return ordinary;
      })};
    }
    if(rows(out?._edictTracker).some(r=>r?._nativeDayGrantArrival?.annal||r?._nativeDayGrantThread)){
      out={...out,_edictTracker:out._edictTracker.map(r=>{
        if(!r?._nativeDayGrantArrival?.annal&&!r?._nativeDayGrantThread)return r;
        const {_nativeDayGrantThread,...bare}=r;
        if(!bare._nativeDayGrantArrival?.annal)return bare;
        const {annal,...arrival}=bare._nativeDayGrantArrival;
        return {...bare,_nativeDayGrantArrival:arrival};
      })};
    }
    if(rows(out?._buildingOrders).some(r=>r?._nativeGranaryCompletion)){
      out={...out,_buildingOrders:out._buildingOrders.map(r=>{
        if(!r?._nativeGranaryCompletion)return r;
        const {_nativeGranaryCompletion,...order}=r;
        return order;
      })};
    }
    if(obj(out)&&Object.hasOwn(out,'_refereeMonthSchoolCarry')){
      const {_refereeMonthSchoolCarry,...ordinary}=out;
      out=ordinary;
    }
    const book=out?.corruption,history=book?.history;
    const cases=history?.exposedCases;
    if(!Array.isArray(cases)||!cases.some(row=>row&&Object.hasOwn(row,'_refereeDayCaseAnnal')))return out;
    return {...out,corruption:{...book,history:{...history,exposedCases:cases.map(row=>{
      if(!row||!Object.hasOwn(row,'_refereeDayCaseAnnal'))return row;
      const {_refereeDayCaseAnnal,...original}=row;
      return original;
    })}}};
  }
  // Original closeout checks are not summarizable ordinary memory. Keep
  // their objects unchanged and under their own writer's existing retention.
  // Presence reserves a row, never grants visibility or proves its origin.
  const localMemo=(row,day=true)=>obj(row)&&(Object.hasOwn(row,'_refereeCloseout')||
    day&&Object.hasOwn(row,'_refereeDayCloseout'));
  const ordinaryMemos=bank=>rows(bank).some(r=>localMemo(r))?bank.filter(r=>!localMemo(r)):rows(bank);
  const replaceOrdinaryMemos=(bank,ordinary)=>{
    const local=rows(bank).filter(r=>localMemo(r));
    return local.length?local.concat(ordinary):ordinary;
  };
  R.MemoBank=Object.freeze({ordinary:ordinaryMemos,replaceOrdinary:replaceOrdinaryMemos});
  function portableWorld(g,{retainConfiguredQuota=false,retainDayProject=false,retainNativeAnnals=false}={}){
    if(!obj(g))return g;
    const localNote=r=>localMemo(r,!retainDayProject);
    const strip=list=>Array.isArray(list)&&list.some(localNote)?list.filter(r=>!localNote(r)):list;
    let out=g;
    const replace=(key,value)=>{
      if(value===g[key])return;
      if(out===g)out={...g};
      out[key]=value;
    };
    if(!(retainConfiguredQuota&&retainDayProject)&&rows(g._refereeLessons).some(r=>r?.route==='native-day-quota'))
      replace('_refereeLessons',g._refereeLessons.filter(r=>r?.route!=='native-day-quota'));
    const localMeasure=row=>obj(row)&&['_refereeMeasure','_refereeMeasureChange','_refereeMeasureAction'].some(k=>Object.hasOwn(row,k));
    if(!(retainDayProject&&retainNativeAnnals)&&obj(g.vars)&&Object.values(g.vars).some(localMeasure)){
      replace('vars',Object.fromEntries(Object.entries(g.vars).map(([key,row])=>{
        if(!localMeasure(row))return [key,row];
        const {_refereeMeasure,_refereeMeasureChange,_refereeMeasureAction,...value}=row;
        return [key,value];
      })));
    }
    if(!(retainDayProject&&retainNativeAnnals)&&R.StateBoard){
      replace('_stateBoard',R.StateBoard.ordinary(g._stateBoard));
      for(const k of ['_foreshadows','_savedForeshadows'])replace(k,R.StateBoard.ordinaryThreads(g[k]));
    }
    const localKeys=['_refereePublicCarry','_refereePublicFailures'];
    if(!retainDayProject)localKeys.push('_refereeDayProjectReceipt');
    if(!retainDayProject||!retainNativeAnnals)localKeys.push('_refereeMonthSchoolCarry','_refereeGameAppointments');
    if(!retainNativeAnnals)localKeys.push('_refereeDayBodies');
    else if(!retainDayProject&&Object.hasOwn(g,'_refereeDayBodies')){
      // A genuine local manual office archive restores only the checked
      // arrangement, not the ordinary/day short memory or any other book.
      replace('_refereeDayBodies',rows(g._refereeDayBodies).filter(row=>
        row?.schema===1&&nativeOfficeKind(row?._refereeDayCloseout?.kind)));
    }
    for(const key of localKeys)if(Object.hasOwn(g,key)){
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
    // Keep the public statute outcome; its independent or referee-only
    // provenance belongs to the original shelf, not a transferable copy.
    const source=g._edictTracker;
    const stamped=r=>r?.source==='exam-places-ledger'&&obj(r._refereeReceipt)&&
      (Object.hasOwn(r._refereeReceipt,'judgeOverride')&&!(retainConfiguredQuota&&configuredQuotaJudgement(r))||
       (Object.hasOwn(r._refereeReceipt,'independent')||Object.hasOwn(r._refereeReceipt,'nativeLesson'))&&
       !(retainConfiguredQuota&&configuredQuotaAudit(r)));
    if(Array.isArray(source)&&source.some(t=>rows(t?.outcomes).some(stamped))){
      replace('_edictTracker',source.map(t=>!rows(t?.outcomes).some(stamped)?t:{
        ...t,outcomes:t.outcomes.map(r=>{
          if(!stamped(r))return r;
          const {independent,nativeLesson,judgeOverride,...receipt}=r._refereeReceipt;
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
    if(obj(g._personalAnnals)){
      let annals=g._personalAnnals;
      for(const [actor,list] of Object.entries(g._personalAnnals)){
        if(!Array.isArray(list)||!list.some(privateAnnal))continue;
        if(annals===g._personalAnnals)annals={...annals};
        Object.defineProperty(annals,actor,{value:list.filter(row=>!privateAnnal(row)),enumerable:true,configurable:true,writable:true});
      }
      replace('_personalAnnals',annals);
    }
    return retainNativeAnnals?out:stripNativeAnnalProofs(out);
  }
  // This is an owner-only personal annal index. Neither court nor public
  // historian nor portable copies consume it. Text is reconstructed only
  // from the original private delivery, not saved or sent to a model.
  const privateAnnal=row=>obj(row)&&Object.hasOwn(row,'_refereePrivateAnnal');
  function personalProof(g,actor,turn){
    const shelf=global.TM.RefereeRehearsalStorage?.name, seat=R.Pending?.playerSeat(g);
    if(!shelf||!g._campaignId||!g._timelineId||!seat||seat.ruler||seat.a.id!==actor||
       !Number.isSafeInteger(turn)||turn<1||turn>=g.turn) return null;
    const receipts=global.TM.NPC?.ActionLedger?.playerOfficeAcceptanceReceipts(g,turn+1)||[];
    if(!receipts.length||receipts.length>16) return null;
    return {schema:1,shelf,campaign:g._campaignId,timeline:g._timelineId,receipts};
  }
  const privateAnnalId=turn=>'referee-received-office-acceptance:'+turn;
  function ownAnnual(g,actor) { return rows(g._personalAnnals?.[actor]); }
  function stagePersonal(g,actor,turn){
    const proof=personalProof(g,actor,turn), prior=ownAnnual(g,actor), id=privateAnnalId(turn);
    if(prior.some(x=>x?.id===id)) throw Error('本期本人收件已登记，不能重复记年谱');
    if(!proof)return null;
    const row={id,turn,charId:actor,_refereePrivateAnnal:proof};
    const recent=new Set(prior.filter(privateAnnal).slice(-23));
    g._personalAnnals={...g._personalAnnals,[actor]:prior.filter(x=>!privateAnnal(x)||recent.has(x)).concat([row])};
    return JSON.stringify(row);
  }
  function personalRetained(g,actor,turn,initial){
    const matches=ownAnnual(g,actor).filter(x=>x?.id===privateAnnalId(turn));
    if(initial===null)return !matches.length&&!personalProof(g,actor,turn);
    const row=matches.length===1&&matches[0], live=personalProof(g,actor,turn);
    return !!row&&!!live&&JSON.stringify(row)===initial&&JSON.stringify(row._refereePrivateAnnal)===JSON.stringify(live);
  }
  function readPersonal(g,actor,row){
    if(!privateAnnal(row)||row.charId!==actor||row.id!==privateAnnalId(row.turn)||g!==global.GM||!g.running||
       g.busy||g._endTurnBusy||g._endTurnCommitPending||g._loadHydrationPending||global._tmActiveLoadTransaction||
       global.__newui?.game?.perspective?.()?.previewing||
       ownAnnual(g,actor).filter(x=>x?.id===row.id).length!==1) return null;
    const actual=personalProof(g,actor,row.turn);
    if(!actual||JSON.stringify(actual)!==JSON.stringify(row._refereePrivateAnnal))return null;
    const title='公库请示·原受理回函';
    const text='第 '+(row.turn+1)+' 期，本人收到公库请示的原受理回函；不代表准拨、实付或结案。';
    return {id:row.id,turn:row.turn,charId:actor,title,summary:text,entries:[{title,text,source:'原收件',channel:'direct'}]};
  }
  function restrictedActions(g){
    const st=g?._npcActionState;
    const out=new Set(Object.keys(st?.refereeDispositions||{}).map(id=>id+':0'));
    for(const p of rows(st?.politicalPending))if(p&&typeof p.sourceId==='string'&&
      global.TM.PoliticalActions?.hasRefereeCustody(p))out.add(p.sourceId+':0');
    return out;
  }
  R.PublicHistory={text,title,tag,copyTag,publicTurn,cleanIncoming,blockedYear,portableWorld,stripNativeAnnalProofs,hasConfiguredQuotaProof,withdrawConfiguredQuotaProofs,isCourierReply,isCourierReplyCue,restrictedActions,privateAnnal,stagePersonal,personalRetained,readPersonal,sourceIsUnrestricted,checkedOfficePerson,stageNativeCivilAnnal,nativeCivilAnnalRetained,readNativeCivilAnnals,stageNativeOfficeAnnal,retainedNativeOfficeAnnal,readNativeOfficeAnnals,hasLegacyCivilRecall,legacyCivilArchiveProof,archivePolicyChoice,agedPolicyWitness,prepareLegacyCivilRecall,civilRecallParts,hasNativeMonthRecap,nativeMonthRecapRows,fileNativeDayBody,nativeDayBodyRetained,readNativeDayBodies,filedHistorianEnd,prepareNativeMonthRecap,hasPendingReliefRecap,preparePendingReliefRecap,hasOpenReliefThreads,prepareOpenReliefThreads,ordinaryRecallWire,collectNativeSalary,nativeSalaryOffer,stageNativeSalary,retainedNativeSalary,readNativeSalaryAnnals,collectNativeCentralMonth,nativeCentralOffer,stageNativeCentralMonth,retainedNativeCentralMonth,readNativeCentralMonths,collectNativeLandLevy,readNativeLandLevy,collectNativeMintMonth,captureNativeMintCredit,nativeMintOffer,
    stageNativeMintMonth,retainedNativeMintMonth,readNativeMintMonths};
})(typeof window!=='undefined'?window:globalThis);
