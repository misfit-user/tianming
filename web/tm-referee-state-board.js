// Memory references, not copied dispatch text. Old unstructured notes remain
// on their original board; a live native reader proves each pointer again.
(function(root){
  'use strict';
  const R=root.TM.Referee,field='_refereeNative',limit=6;
  const dict=x=>x!=null&&typeof x==='object'&&!Array.isArray(x);
  const list=x=>Array.isArray(x)?x:[];
  const json=JSON.stringify,receipt=x=>typeof x==='string'&&/^r[1-9]\d{0,9}$/.test(x);
  const mode='active-policy';
  function pointer(g,seal,note){
    const m=note?._refereeDayCloseout;
    if(!g||!dict(seal)||!['land-tax','spring-market'].includes(seal.kind)||seal.actor!==g.playerCharacterId||
       seal.campaign!==g._campaignId||m?.remember!==mode||note.turn!==seal.turn||m.kind!==seal.kind||m.campaign!==seal.campaign||
       m.timeline!==seal.timeline||m.sequence!==seal.sequence||m.toDay!==seal.day||m.matter!==seal.matter||
       m.receipt!==seal.receipt||!receipt(m.recordedBy)||m.recordedBy===seal.receipt||
       !R.PublicHistory.sourceIsUnrestricted(note)||!R.PublicHistory.sourceIsUnrestricted(m))return null;
    return {schema:1,kind:seal.kind,edict:seal.edict,campaign:seal.campaign,timeline:seal.timeline,turn:seal.turn,
      day:seal.day,sequence:seal.sequence,actor:seal.actor,side:seal.side,receipt:seal.receipt,witness:m.recordedBy};
  }
  function match(g,seal,note){
    const expected=pointer(g,seal,note),rows=list(g?._stateBoard?.[field]);
    const actual=expected&&rows.filter(r=>r?.sequence===expected.sequence);
    return actual?.length===1&&json(actual[0])===json(expected)?expected:null;
  }
  function stage(g,seal,note){
    const current=g?._stateBoard,item=g===root.GM&&pointer(g,seal,note);
    if(!item||current!=null&&!dict(current)||current?.[field]!=null&&!Array.isArray(current[field])||
       !R.PublicHistory.nativeCivilAnnalRetained(g,seal)||list(current?.[field]).some(x=>x?.sequence===item.sequence))return null;
    const prior=list(current?.[field]).filter(x=>x?.edict!==item.edict).slice(1-limit);
    g._stateBoard={...current,[field]:prior.concat(Object.freeze(item))};
    return Object.freeze({row:json(g._stateBoard)});
  }
  function retained(g,proof,saved){
    const same=x=>x?._campaignId===g._campaignId&&x._timelineId===g._timelineId&&
      x.playerCharacterId===g.playerCharacterId&&json(x._stateBoard)===proof.row;
    return !!(proof&&g===root.GM&&same(g)&&(saved===undefined||same(saved)));
  }
  function ordinary(board){
    if(!dict(board)||!Object.hasOwn(board,field))return board;
    const {[field]:local,...out}=board;
    return out;
  }
  // Traditional writers own the ordinary board, not the native pointer.
  // Keep the currently held pointer verbatim; never take one from a reply.
  function replaceOrdinary(previous,next){
    const clean=ordinary(next);
    return dict(previous)&&Object.hasOwn(previous,field)?{...clean,[field]:previous[field]}:clean;
  }
  const threadType='referee-open-thread',branch='relief-unresolved',agedType='referee-aged-recall';
  // Carry only the original choice and structured receipt identity when the
  // actual short-memo ring retires it. No narrative or replacement memo.
  function agedStamp(g,note,purpose){
    const m=note?._refereeDayCloseout,publicRow=R.PublicHistory.sourceIsUnrestricted;
    if(m?.schema!==1||m.campaign!==g._campaignId||note.id!=='referee-day-closeout:'+m.sequence||
       !Number.isSafeInteger(m.sequence)||g.clock.inferenceSeq+1<m.sequence+20||
       !publicRow(note)||!publicRow(m)||Object.hasOwn(m,'receiptOnlyBy')||
       !receipt(m.recordedBy)||!receipt(m.receipt)||m.recordedBy===m.receipt||
       !Array.isArray(m.checked)||m.checked.length!==5||new Set(m.checked).size!==5||
       m.checked.some(r=>!receipt(r)||r===m.recordedBy||r===m.receipt))return null;
    const source={schema:1,campaign:m.campaign,timeline:m.timeline,sequence:m.sequence,kind:m.kind,
      fromDay:m.fromDay,toDay:m.toDay,matter:m.matter,receipt:m.receipt,recordedBy:m.recordedBy,checked:m.checked.slice()};
    if(purpose===mode&&m.remember===mode)source.remember=mode;
    else if(purpose===branch&&m.openThread===branch&&m.pendingRelief?.kind==='pending-relief'&&
            publicRow(m.pendingRelief)&&typeof m.pendingRelief.order==='string'&&m.pendingRelief.order){
      source.openThread=branch;source.pendingRelief={kind:'pending-relief',order:m.pendingRelief.order};
    }else return null;
    return {type:agedType,schema:1,purpose,campaign:g._campaignId,timeline:g._timelineId,turn:g.turn,
      day:g._tmTime.currentDay,at:g.clock.inferenceSeq+1,source:{id:note.id,turn:note.turn,_refereeDayCloseout:source}};
  }
  function readAged(g,witness,purpose,canonical=false){
    const w=witness,row=w?.source,m=row?._refereeDayCloseout,visible=R.PublicHistory.sourceIsUnrestricted;
    if(w?.type!==agedType||w.schema!==1||w.purpose!==purpose||w.campaign!==g._campaignId||
       m?.campaign!==w.campaign||m.schema!==1||row.id!=='referee-day-closeout:'+m.sequence||
       !Number.isSafeInteger(w.at)||!Number.isSafeInteger(m.sequence)||w.at<m.sequence+20||
       w.at>g.clock.inferenceSeq||!Number.isSafeInteger(w.day)||w.day>g.clock.lastInferenceDay||
       !Number.isSafeInteger(w.turn)||w.turn<row.turn||w.turn>g.turn||w.day<=m.toDay||
       !visible(w)||!visible(row)||!visible(m)||!w.timeline||
       !canonical&&w.timeline!==g._timelineId&&!root.StateSnapshot?.ownsNativeOriginal?.(g,agedType,w,w.turn))return null;
    return row;
  }
  function age(g,retired){
    if(g!==root.GM)return [];
    return retired.flatMap(note=>{
      try{
        const m=note._refereeDayCloseout;
        const purpose=m?.remember===mode?mode:m?.openThread===branch?branch:null;
        const witness=purpose&&agedStamp(g,note,purpose);
        if(!witness)return [];
        const id=purpose===mode?R.PublicHistory.archivePolicyChoice?.(g,note,witness):R.ReliefGrant?.archiveThreadChoice?.(g,note,witness);
        return id?[{id,purpose,value:json(witness)}]:[];
      }catch(_){return [];} // A bad optional old note cannot stop the new native day.
    });
  }
  function agedRetained(g,entries,saved){
    const same=world=>entries.every(({id,purpose,value})=>json(purpose===mode?
      R.PublicHistory.agedPolicyWitness(world,id):R.ReliefGrant.agedThreadWitness(world,id))===value);
    return g===root.GM&&same(g)&&(saved===undefined||same(saved));
  }
  const isThread=row=>row?.type===threadType;
  const ordinaryThreads=bank=>Array.isArray(bank)&&bank.some(isThread)?bank.filter(x=>!isThread(x)):bank;
  const mergeThreads=(bank,ordinary)=>list(ordinary).concat(list(bank).filter(isThread));
  function stampThread(g,note){
    const m=note?._refereeDayCloseout;
    if(g!==root.GM||!g||m?.openThread!==branch||g._foreshadows!=null&&!Array.isArray(g._foreshadows)||
       list(g._foreshadows).some(x=>isThread(x)&&x.sequence===m.sequence)||
       R.ReliefGrant?.pendingReliefRecap(g,m.sequence).length!==1)return null;
    const row=Object.freeze({type:threadType,schema:1,campaign:m.campaign,timeline:m.timeline,turn:note.turn,
      day:m.toDay,sequence:m.sequence,witness:m.recordedBy});
    g._foreshadows=mergeThreads(list(g._foreshadows).filter(x=>isThread(x)).slice(1-limit),
      ordinaryThreads(g._foreshadows)).concat(row);
    return Object.freeze({id:m.sequence,row:json(row)});
  }
  function threadRetained(g,entry,saved){
    const same=x=>{
      const found=list(x?._foreshadows).filter(r=>isThread(r)&&r.sequence===entry.id);
      return x?._campaignId===g._campaignId&&x._timelineId===g._timelineId&&x.playerCharacterId===g.playerCharacterId&&
        found.length===1&&json(found[0])===entry.row;
    };
    return !!(entry&&g===root.GM&&same(g)&&(saved===undefined||same(saved)));
  }
  const ownsThread=(g,marker)=>marker.timeline===g._timelineId||
    root.StateSnapshot?.ownsNativeOriginal?.(g,threadType,marker,marker.turn)===true;
  function openRelief(g,through,canonical=false){
    const bank=list(g?._foreshadows);
    if(!Number.isSafeInteger(through)||through!==g?.clock?.inferenceSeq)return [];
    return bank.filter(isThread).flatMap(marker=>{
      if(marker.schema!==1||marker.campaign!==g._campaignId||marker.turn!==g.turn||
         !Number.isSafeInteger(marker.sequence)||marker.sequence<1||marker.sequence>through||
         !receipt(marker.witness)||bank.filter(x=>isThread(x)&&x.sequence===marker.sequence).length!==1||
         !canonical&&!ownsThread(g,marker))return [];
      return R.ReliefGrant?.pendingReliefRecap(g,marker.sequence,{through,marker,canonical})||[];
    }).slice(-limit);
  }
  R.StateBoard={hasPolicies:g=>list(g?._stateBoard?.[field]).length>0,match,stage,retained,ordinary,replaceOrdinary,isThread,ordinaryThreads,mergeThreads,stampThread,threadRetained,openRelief,ownsThread,age,agedRetained,readAged};
})(typeof window==='undefined'?globalThis:window);
