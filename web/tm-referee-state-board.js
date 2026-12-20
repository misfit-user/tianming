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
  const threadType='referee-open-thread',branch='relief-unresolved';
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
  function openRelief(g,through,canonical=false){
    const bank=list(g?._foreshadows);
    if(!Number.isSafeInteger(through)||through!==g?.clock?.inferenceSeq)return [];
    return bank.filter(isThread).flatMap(marker=>{
      if(marker.schema!==1||marker.campaign!==g._campaignId||marker.turn!==g.turn||
         !Number.isSafeInteger(marker.sequence)||marker.sequence<1||marker.sequence>through||
         !receipt(marker.witness)||bank.filter(x=>isThread(x)&&x.sequence===marker.sequence).length!==1||
         !canonical&&marker.timeline!==g._timelineId&&!root.StateSnapshot?.ownsNativeOriginal?.(g,threadType,marker,marker.turn))return [];
      return R.ReliefGrant?.pendingReliefRecap(g,marker.sequence,{through,marker})||[];
    }).slice(-limit);
  }
  R.StateBoard={hasPolicies:g=>list(g?._stateBoard?.[field]).length>0,match,stage,retained,ordinary,isThread,ordinaryThreads,mergeThreads,stampThread,threadRetained,openRelief};
})(typeof window==='undefined'?globalThis:window);
