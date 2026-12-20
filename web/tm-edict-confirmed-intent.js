// Explicit metadata for a player-confirmed written edict. The prose is an
// edition witness, not a source of intent. Neither draft nor reload grants it.
(function(w){
  'use strict';
  const TM=w.TM=w.TM||{}, reviews=new WeakMap(), ready=new WeakMap();
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const shape=(o,keys)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&
    Object.keys(o).length===keys.length&&keys.every(k=>own(o,k));
  const stable=s=>typeof s==='string'&&/^[a-zA-Z0-9_.:/-]{1,160}$/.test(s);
  // The edition witness is a full historical decree, not a one-line reason.
  // Admit normal line breaks, but not markup or other control characters.
  const body=s=>typeof s==='string'&&s===s.trim()&&s.length>0&&s.length<=4000&&
    !/[<>\u0000-\u0009\u000b-\u000c\u000e-\u001f\u007f-\u009f]|\r(?!\n)/.test(s);
  const invalidEdition='请核对附记事项与当前席位。正文可换行，须在四千字内且不含标记符号；也可选择只颁文字。';
  const id=e=>/^edict-\d+-\d+-[1-9]\d*$/.test(e?.id)&&e.id.split('-')[1]===String(e.turn)&&
    e.id.split('-')[3]===String(e.polishVersion);
  const allowedName=/^(?:崇文兴学|(?:复兴|振兴|整饬|兴办|修复)(?:乡学|府学|书院))$/;
  const schema='player-edict-intent/1';
  const collegeNames=['崇文兴学'].concat(['复兴','振兴','整饬','兴办','修复'].flatMap(x=>['乡学','府学','书院'].map(y=>x+y)));
  const quotaValid=n=>Number.isSafeInteger(n)&&n>=50&&n<=1500;
  const matches=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const frame=g=>{
    if (g!==w.GM||g?.running!==true||!stable(g._campaignId)||!stable(g._timelineId)||
        TM.Referee?.Rehearsal?.partition?.())return null;
    const who=TM.Seat?.namedPlayerAuthority?.(g), ruler=TM.Referee?.Civic?.sovereign?.(g);
    if(who?.ruler!==true||!ruler||who.a.id!==ruler.actor||who.f.id!==ruler.side||
       !stable(ruler.actor)||!stable(ruler.side))return null;
    return {campaign:g._campaignId,timeline:g._timelineId,actor:ruler.actor,side:ruler.side};
  };
  const quota=g=>{
    const k=w.P?.keju;
    return k?.enabled===true&&k.currentExam==null&&k.currentEnke==null&&g._savedKeju==null&&quotaValid(k.quotaPerExam)&&
      (k._quotaBaseline==null||Number.isFinite(k._quotaBaseline)&&k._quotaBaseline>=50&&k._quotaBaseline<=1500)&&
      TM.Referee?.Civic?.canReport?.(k,'_lastQuotaRuling',g.turn)?k.quotaPerExam:null;
  };
  const council=(g,f,key)=>{
    if(!stable(key)||!Array.isArray(g.customPolicies))return null;
    const p=g.customPolicies.filter(r=>r?.id===key);
    if(p.length!==1||p[0].category!=='general'||!allowedName.test(p[0].name)||
       p[0]._admission?.actor!==f.actor||p[0]._admission?.side!==f.side||
       p[0]._admission?.id!==key||p[0]._admission?.policy!==p[0].name||!stable(p[0]._admission.edictId)||
       !Number.isSafeInteger(p[0].turn)||p[0].turn>=g.turn||p[0]._admission.turn!==p[0].turn||
       g.customPolicies.some(r=>r!==p[0]&&(r?.name===p[0].name||r?.id===p[0].name||r?.name===key)))return null;
    return {kind:'repeal',policyId:key,name:p[0].name,enactId:p[0]._admission.edictId};
  };
  function selection(g,f,raw) {
    if(shape(raw,['kind','to'])&&raw.kind==='quota'){
      const from=quota(g);
      return from!==null&&quotaValid(raw.to)&&from!==raw.to?{kind:'quota',from,to:raw.to}:null;
    }
    if(shape(raw,['kind','toId'])&&raw.kind==='dispatch')
      return TM.Referee?.Civic?.edictTransit?.recipient?.(g,f,raw.toId)||null;
    if(shape(raw,['kind','name'])&&raw.kind==='enact'&&typeof raw.name==='string'&&allowedName.test(raw.name)&&
       (!g.customPolicies||Array.isArray(g.customPolicies)&&!g.customPolicies.some(p=>p?.name===raw.name||p?.id===raw.name)))
      return {kind:'enact',name:raw.name};
    if(shape(raw,['kind','policyId'])&&raw.kind==='repeal')return council(g,f,raw.policyId);
    return null;
  }
  const open=g=>{
    const f=frame(g);
    if(!f||g.busy||g._endTurnBusy||g._endTurnCommitPending||g._clockMonthlyBusy||TM.Clock?.getState?.(g)?.speed>0)return null;
    const ticket={}, choices={quota:quota(g),enact:collegeNames.filter(name=>selection(g,f,{kind:'enact',name})),
      dispatch:(Array.isArray(g.chars)?g.chars:[]).filter(c=>c?.factionId===f.side&&!c.isPlayer).flatMap(c=>{
        const r=selection(g,f,{kind:'dispatch',toId:c?.id});return r?[{value:r.toId,label:r.name+' · '+r.location}]:[];
      }),repeal:(Array.isArray(g.customPolicies)?g.customPolicies:[]).flatMap(c=>{
        const r=council(g,f,c?.id);return r?[{value:r.policyId,label:r.name}]:[];
      })};
    reviews.set(ticket,{g,p:w.P,f,turn:g.turn,gen:w._tmLoadGen||0});
    return {ticket,choices};
  };
  function prepare(ticket,choice,text) {
    const r=reviews.get(ticket);
    if(!r||w.P!==r.p||r.g.turn!==r.turn||(w._tmLoadGen||0)!==r.gen||
       r.g.busy||r.g._endTurnBusy||r.g._endTurnCommitPending||r.g._clockMonthlyBusy||
       TM.Clock?.getState?.(r.g)?.speed>0||!matches(frame(r.g),r.f)){reviews.delete(ticket);return null;}
    if(!body(text))return null;
    const pick=selection(r.g,r.f,choice);
    if(!pick)return null;
    reviews.delete(ticket);
    const confirmation={};ready.set(confirmation,{...r,choice,pick,text});return confirmation;
  }
  function bind(token,e) {
    const r=ready.get(token);
    ready.delete(token);
    if(!r||!id(e)||r.text!==e.text||e.turn!==r.turn||r.g.turn!==r.turn||w.P!==r.p||
       (w._tmLoadGen||0)!==r.gen||!matches(frame(r.g),r.f)||
       !matches(selection(r.g,r.f,r.choice),r.pick))return null;
    return {schema,...r.f,originTimeline:r.f.timeline,ref:e.id,turn:e.turn,version:e.polishVersion,text:e.text,action:r.pick};
  }
  function read(g,e) {
    const f=frame(g), s=e?._confirmedEdictIntent, a=s?.action;
    if(!f||!id(e)||e.status!=='promulgated'||e.source!=='polish'||!body(e.text)||
       !shape(s,['schema','campaign','timeline','actor','side','originTimeline','ref','turn','version','text','action'])||
       s.schema!==schema||!stable(s.originTimeline)||s.ref!==e.id||s.turn!==e.turn||s.version!==e.polishVersion||s.text!==e.text||
       !Object.keys(f).every(k=>s[k]===f[k])||!a)return null;
    if(a.kind==='quota')return shape(a,['kind','from','to'])&&quotaValid(a.from)&&quotaValid(a.to)&&a.from!==a.to?a:null;
    if(a.kind==='enact')return shape(a,['kind','name'])&&typeof a.name==='string'&&allowedName.test(a.name)?a:null;
    if(a.kind==='repeal')return matches(council(g,f,a.policyId),a)?a:null;
    if(a.kind==='dispatch')return matches(selection(g,f,{kind:a.kind,toId:a.toId}),a)?a:null;
    return null;
  }
  // Same local save can continue on a child timeline. This carries only an
  // issued original, not any transient chooser; all authority is read afresh.
  function resumeOriginal(g,parent){
    if(g!==w.GM||!stable(parent)||g._parentTimelineId!==parent||!stable(g._timelineId)||
       g._timelineId===parent||TM.Referee?.Rehearsal?.partition?.()||!Array.isArray(g.edicts))return;
    for(const e of g.edicts){
      const s=e?._confirmedEdictIntent;
      if(!s||s.schema!==schema||!stable(s.originTimeline)||s.campaign!==g._campaignId||s.timeline!==parent||
         !id(e)||e.status!=='promulgated'||e.source!=='polish'||s.ref!==e.id||s.turn!==e.turn||s.version!==e.polishVersion||
         !body(e.text)||s.text!==e.text)continue;
      e._confirmedEdictIntent={...s,timeline:g._timelineId};
    }
  }
  TM.EdictConfirmedIntent={open,prepare,bind,read,resumeOriginal,invalidEdition,retire:ticket=>reviews.delete(ticket)};
})(typeof window!=='undefined'?window:globalThis);
