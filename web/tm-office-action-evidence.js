/* 将行动者、事实状态和调查对象分开；没写明凭据的一律中性，不从叙述里认。 */
(function(global) {
  'use strict';
  var HS=(global.TM && global.TM.OfficeHolderState) || (typeof require==='function' ? require('./tm-office-holder-state.js') : null);
  function classify(G,act,ch) {
    var e=act.dutyEvidence;
    if(e && typeof e==='object') {
      if(e.actorId!=null && String(e.actorId)!==String(ch.id)) return null;
      if(e.negated || /^(rumor|alleged|unverified|denied|planned)$/.test(e.status || '')) return null;
      if(e.status!=='confirmed' && e.status!=='observed') return null;
      if(e.kind==='leave') return {delta:0,kind:'leave',approved:e.approved===true,capacity:HS.number(e.capacity,null),delegateId:e.delegateId};
      if(e.kind==='misconduct' && (e.subjectId==null || String(e.subjectId)===String(ch.id))) return {delta:-6,kind:'misconduct'};
      if(/^(investigation|work)$/.test(e.kind)) return {delta:5,kind:e.kind};
      return null;
    }
    return null; // 只认写明的 dutyEvidence；行动那句话里的字眼不当考绩
  }
  function actionKey(G,act,ch,assignment) {
    var e=act.dutyEvidence || {}, id=HS.key(act.actionId || act.operationId || act.eventId || act.id || e.eventId);
    var event=id || 'legacy:'+JSON.stringify([G.turn,act.action,act.behaviorType,act.target]);
    var domain=HS.key(act.power || e.power) || Object.keys(assignment.pos.powers || {}).filter(function(k){return assignment.pos.powers[k];}).sort().join(',') || 'duty';
    return JSON.stringify([HS.key(ch.id)||ch.name,event,domain,assignment.jurisdiction]);
  }
  function tenureAchievements(G,ch) {
    var assignments=HS.assignments(G,ch), seen=Object.create(null), total=0;
    (ch._achievementEvidence || ch._meritLog || []).forEach(function(e) {
      if(!e || e.kind!=='achievement' || e.outcome!=='success' || !e.eventId || e.turn==null || Number(e.turn)>Number(G.turn)) return;
      if(e.characterId!=null && String(e.characterId)!==String(ch.id)) return;
      var hit=assignments.filter(function(a){return (e.appointmentId ? a.appointmentId===String(e.appointmentId) : e.positionId && a.positionId===String(e.positionId)) && a.holder.appointedTurn!=null && Number(e.turn)>=Number(a.holder.appointedTurn) && (a.holder.endedTurn==null || Number(e.turn)<=Number(a.holder.endedTurn));});
      if(hit.length!==1 || seen[e.eventId]) return;
      seen[e.eventId]=true; total++;
    });
    return Math.min(20,total*3);
  }
  global.TM=global.TM || {};global.TM.OfficeActionEvidence={classify:classify,actionKey:actionKey,tenureAchievements:tenureAchievements};
  if(typeof module!=='undefined' && module.exports) module.exports=global.TM.OfficeActionEvidence;
})(typeof window!=='undefined'?window:globalThis);
