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
  R.StateBoard={match,stage,retained,ordinary};
})(typeof window==='undefined'?globalThis:window);
