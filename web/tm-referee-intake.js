// 试验案单：仅供隔离调用；不注册为过回合模式，不接管旧入口。
(function(global){
  'use strict';
  const TM=global.TM,R=TM.Referee,scopes=new WeakMap(),byDocket=new WeakMap();
  // 没有通用字段写口。这里仅示范两个现有汇总和一类尚缺的正式工具；实值不抄进缺口单。
  const reports=new WeakMap();
  const catalog=new Map([
    ['support',{read:g=>g.minxin&&g.minxin.trueIndex,label:'全国民心',advice:'这是聚合量，请改地块民心',
      want:'分州民心变动（州号、阶层、缘由、改变量）→地方民心'}],
    ['mouths',{read:g=>g.population&&g.population.national&&g.population.national.mouths,label:'全国实有口',
      advice:'这是聚合量，请以叶州户籍为准',want:'地方增口（叶州号、来源、人数）→地方户籍'}],
    ['appropriation',{label:'跨方拨付',advice:'缺独立的双边交割凭证，另案复核',
      want:'跨方交割（原约号、两边实体库、币种、数）→双边财政原账'}]
  ]);
  const clone=x=>x==null?null:JSON.parse(JSON.stringify(x));
  const reject=reason=>({ok:false,changed:false,reason});
  const open=x=>!!x&&(x.status==='open'||x.status==='active');
  const exact=(a,fields)=>a&&typeof a==='object'&&!Array.isArray(a)&&
    Object.keys(a).length===fields.length&&fields.every(k=>typeof a[k]==='string'&&a[k].trim()===a[k]&&a[k]);
  function spec(name,description,fields,handler,effect='read'){
    const properties={};
    fields.forEach(k=>{properties[k]={type:'string'};});
    return {name,description,effect,parameters:{type:'object',additionalProperties:false,required:fields,properties},
      handler:(a,ctx)=>exact(a,fields)?handler(a,ctx):reject('只收列明的参数')};
  }
  function gapTools(intake){
    const fields=['matter','kind'];
    function respond(a,ctx,report){
      const s=scope(intake,ctx),k=catalog.get(a.kind);
      if(!s||!s.ids.has(a.matter)||!open(s.docket.get(a.matter))||!k||!/^r[1-9]\d{0,9}$/.test(ctx.receiptId))
        return reject('非本案、缺口类别或回执号不符');
      if(k.read){
        const val=k.read(s.g),key='aggregate:'+a.matter+':'+a.kind;
        if(!Number.isFinite(val)||val<0||(a.kind==='support'?val>100:!Number.isSafeInteger(val)))return reject('原汇总不存在或不明');
        const text=k.label+'：'+val;
        if(!report){ctx.seen.saw(key,text);return {ok:true,text};}
        const prior=ctx.seen.get(key);
        if(!prior||!prior.valid||prior.text!==text)return reject('写前先看同一件的现值，另轮再报；汇总不可直写');
      }else if(!report)return reject('没有可调阅的汇总');
      if(s.gaps.length>=80)return reject('本次缺口单已满，未落');
      if(s.gaps.some(x=>x.receipt===ctx.receiptId))return reject('回执号重复，未落');
      const row={matter:a.matter,receipt:ctx.receiptId,kind:a.kind,aim:k.label,alternative:'未落；'+k.advice,want:k.want};
      const reply=reject(k.advice+'；已报缺口，本笔未落');
      s.gaps.push(row);
      reports.set(reply,row);
      if(TM.TurnRecorder&&TM.TurnRecorder.refereeGap)TM.TurnRecorder.refereeGap(reply);
      return reply;
    }
    return [
      spec('readAggregate','看本方汇总：support 全国民心、mouths 全国实有口。',fields,(a,ctx)=>respond(a,ctx,false)),
      spec('reportGap','报缺口：support / mouths（先看后报，不能直改）；appropriation 跨方拨付。',fields,(a,ctx)=>respond(a,ctx,true),'control')
    ];
  }
  function gap(reply){return clone(reports.get(reply));}
  function gaps(intake){const s=scopes.get(intake);return s?clone(s.gaps):[];}
  const facets=['各方势力','边事军情','财计','民情与阶层','朝局与风闻'];
  function world(g){return JSON.stringify([g.sid,g._campaignId,g._timelineId,g.playerCharacterId]);}
  const array=x=>Array.isArray(x)?x:[];
  const ref=id=>typeof id==='string'&&/^[a-zA-Z0-9_.:-]{1,120}$/.test(id);
  const line=(v,n)=>typeof v==='string'&&!!v.trim()&&v.length<=n;
  function unique(rows,key,id){
    const list=array(rows).filter(x=>x&&x[key]===id);
    return list.length===1?list[0]:null;
  }
  function disclosed(x){
    return x&&!x.private&&!x.secret&&!x.hidden&&!x._hidden&&!x.isHidden&&!x._secret&&!x.screened&&
      (x.audience===undefined||x.audience==='public')&&(x.visibility===undefined||x.visibility==='public');
  }
  const approved=(x,fields)=>disclosed(x)&&Object.keys(x).every(k=>['visibility','audience'].includes(k)||fields.includes(k));
  function publishedPaper(g,e){
    if(!e||!ref(e.id)||unique(g.edicts,'id',e.id)!==e||e.status!=='promulgated'||e.source!=='polish'||
        !Number.isSafeInteger(e.turn)||e.turn<1||e.turn>g.turn||
        !/^edict-\d+-\d+-[1-9]\d*$/.test(e.id)||e.id.split('-')[1]!==String(e.turn)||
        !Number.isSafeInteger(e.polishVersion)||e.id.split('-')[3]!==String(e.polishVersion)||
        !['典雅','简洁','华丽','白话'].includes(e.styleLabel)||!line(e.text,4096)||!line(e.time,80)||
        !approved(e,['id','buildingOrderRefs','buildingBindingText','turn','time','text','status','source','style','styleLabel',
          'polishVersion','_chainEffects','_governanceOrigin','_examPlacesOrigin','_refereeCivicBuildOrigin','_landRemissionOrigin']))return null;
    const q=unique(g.qijuHistory,'_edictRef',e.id);
    if(!approved(q,['turn','time','category','content','_edictRef'])||q.turn!==e.turn||q.time!==e.time||q.category!=='诏令'||
        q.content!=='【诏书·颁行天下·第'+e.polishVersion+'次润色·'+e.styleLabel+'】\n'+e.text)return null;
    return {id:e.id,turn:e.turn,time:e.time,version:e.polishVersion,style:e.styleLabel,text:e.text};
  }
  // 真人原按钮已颁诏；试验回合不跑旧收集整段，只用原追踪簿按这个号挂「待回报」。
  function admitPublished(ctx){
    const {g}=R.Turn.current(ctx);
    if(!R.Pending.playerSeat(g)?.ruler||typeof TM.EdictOutcomes?.collectRefereePending!=='function'||
        g._edictTracker!=null&&!Array.isArray(g._edictTracker))return;
    const heads=array(g.edicts).filter(e=>e?.turn===g.turn&&e.status==='promulgated');
    if(heads.length!==1)return;
    const e=heads[0],p=publishedPaper(g,e);
    if(!p||p.text.trim()!==p.text||array(g._edictTracker).some(t=>t?.id===p.id)||
        [e.buildingOrderRefs,e._chainEffects].some(a=>!Array.isArray(a)||a.length)||e.buildingBindingText!==''||
        array(g.letters).some(r=>r?._edictId===p.id)||
        [g._edictLifecycle,g._savedEdictLifecycle].some(book=>array(book).some(r=>r?.edictId===p.id)))return;
    // Only the exact new original goes to the docket. Any original task already recorded
    // on that number keeps its own existing handling, never reclassified here.
    if(Object.values(g._npcCommitments||{}).some(rows=>array(rows).some(x=>x?.sourceId==='edict:'+p.id)))return;
    TM.EdictOutcomes.collectRefereePending(g,e);
  }
  // 已送达的民事交割原件；外国签发、本人知情、未有本人决定三者分开。
  // 不调用外交 advance 或签署入口，不把交割纸当作公示或资源已交。
  function receivedCivilDeals(g){
    const seat=R.Pending.playerSeat(g),P=TM.PoliticalActions,D=TM.FactionDiplomacy;
    if(!seat||!D?.get)return [];
    const {a,f}=seat,org={organizationId:f.id},st=g._npcActionState;
    if(st?.version!==2||!st.receipts||array(g.chars).filter(c=>P.controlled(c,g)).length!==1||
        !['diplomacy.negotiate','diplomacy.decide'].some(k=>P.authority(a,org,k)))return [];
    const deals=[];
    for(const p of array(f._incomingProposals)){
      if(!disclosed(p)||p.schemaVersion!==2||p.type!=='deal'||p.version!==1||p.status!=='pending'||
          !/^dp:[1-9]\d{0,14}$/.test(p.id)||D.get(p.id,g)!==p||p.toId!==f.id||p.fromId===f.id||
          p.recipientOrganizationId!==f.id||p.recipientId!==a.id||p.knowledge?.[a.id]!==1||
          p.treatyId!=null||p.effectiveTurn!=null||array(g.treaties).some(t=>t?.proposalId===p.id))continue;
      const from=unique(g.facs,'id',p.fromId),sender=unique(g.chars,'id',p.initiatorId),k=p.knownState?.[a.id];
      if(!disclosed(from)||!line(from.name,80)||!sender||!ref(sender.id)||!ref(a.id)||!ref(from.id)||!ref(f.id)||
          !disclosed(k)||k.status!=='pending'||k.version!==1||k.needsResponse!==true)continue;
      if([p.versions,p.messages,p.history,p.decisions].some(rows=>!Array.isArray(rows)||rows.length!==1))continue;
      const v=p.versions[0],m=p.messages[0],h=p.history[0],sign=p.decisions[0],t=v?.terms;
      if(![v,m,h,sign,t].every(disclosed)||!line(t.text,12000)||p.terms!==t.text||t.effectiveRule!=='both_signatures'||
          !Array.isArray(t.obligations)||t.obligations.length||!Number.isInteger(t.durationTurns)||
          t.durationTurns<0||t.durationTurns>1200||!Number.isSafeInteger(p.turn)||p.turn<1||
          v.version!==1||v.fromId!==from.id||v.toId!==f.id||v.createdTurn!==p.turn||
          !/^dipmsg:[1-9]\d{0,14}$/.test(m.id)||m.proposalId!==p.id||m.kind!=='proposal'||m.state!=='in_transit'||
          m.version!==1||m.fromId!==sender.id||m.toId!==a.id||m.history!==0||k.history!==m.history||
          m.sentTurn!==p.turn||!Number.isSafeInteger(m.deliveryTurn)||m.deliveryTurn<m.sentTurn||
          !Number.isSafeInteger(m.deliveredTurn)||m.deliveredTurn<m.deliveryTurn||m.deliveredTurn>g.turn||
          k.turn!==m.deliveredTurn)continue;
      const termsHash=P.signature(t),action=h.actionId;
      if(!ref(action)||h.id!==action||h.kind!=='propose'||sign.choice!=='sign'||sign.collective!=null||
          [h,sign].some(row=>row.actionId!==action||row.actorId!==sender.id||row.organizationId!==from.id||
            row.turn!==p.turn||row.version!==1||row.termsSignature!==termsHash))continue;
      const entry=st.receipts[JSON.stringify([action,'execute'])],r=entry?.result;
      const op=array(r?.operationRefs);
      if(!disclosed(r)||r.schemaVersion!==2||r.outcome!=='submitted'||r.phase!=='execute'||r.behaviorType!=='diplomacy'||
          r.actorId!==sender.id||r.actionId!==action||r.turn!==p.turn||r.proposalId!==p.id||r.proposalVersion!==1||
          op.length!==1||!disclosed(op[0])||op[0].kind!=='diplomacy_step'||op[0].id!==action||op[0].proposalId!==p.id||
          op[0].version!==1)continue;
      let draft;try{draft=JSON.parse(entry.signature);}catch(_){continue;}
      if(!disclosed(draft)||draft.behaviorType!=='diplomacy'||draft.targetType!=='organization'||
          draft.actorId!==sender.id||draft.organizationId!==from.id||(draft.recipientId!=null&&draft.recipientId!==a.id)||
          (draft.toFactionId||draft.targetOrganizationId||draft.targetId)!==f.id||
          (draft.proposalType||draft.treatyType||(draft.type==='deal'?draft.type:draft.relationType))!=='deal'||
          (draft.terms??draft.treaty??draft.treatyName??draft.content)!==t.text||
          (draft.durationTurns??36)!==t.durationTurns)continue;
      deals.push({id:p.id,message:m.id,actor:a.id,side:f.id,source:from.id,from:from.name,action,turn:m.deliveredTurn,
        duration:t.durationTurns,text:t.text});
    }
    return deals;
  }
  function civicBuildView(g,id){
    const e=unique(g.edicts,'id',id);
    if(!publishedPaper(g,e)||!e._refereeCivicBuildOrigin)return null;
    return TM.BuildingOrders?.refereeCatalogue(g,global.P,e)||null;
  }
  function civicBuildRetained(g,row){
    const v=civicBuildView(g,row.edict);
    return !!v&&!!v.receipt&&v.proof===row.proof&&v.source===row.source&&JSON.stringify(v.receipt)===row.receipt;
  }
  const evidenceValue=e=>e.edict||e.deal||e.build?JSON.stringify([e.text,e.edict||e.deal||e.build]):e.text;
  function trackedPublicEdicts(g){
    const orders=[];
    for(const t of array(g._edictTracker)){
      if(!t||!ref(t.id)||unique(g._edictTracker,'id',t.id)!==t||t.category!=='诏书'||t.status!=='pending'||
          !Number.isSafeInteger(t.turn)||t.turn<1||t.turn>g.turn||t.lastSubmittedTurn!==t.turn||
          !approved(t,['id','content','turn','category','status','assignee','feedback','progressPercent','lastSubmittedTurn',
            '_crossFactionChecked','_deliveryChecked','_deliveryStatus','_letterIds','_remoteTargets','_dispatchOrigin','_refereeDocketOrigin'])||
          Object.hasOwn(t,'_refereeDocketOrigin')&&!TM.EdictOutcomes?.isRefereeDocketOriginal?.(t))continue;
      const p=publishedPaper(g,unique(g.edicts,'id',t.id));
      if(!p||t.content!==p.text||t.turn!==p.turn)continue;
      orders.push({id:t.id,turn:t.turn,category:t.category,content:t.content,status:t.status,original:p});
    }
    return orders;
  }
  // 先投影、再走旧适配器：不把问对、暗谋、流言或只有人物本人可见的原账传过去。
  function publicInput(g){
    function rows(list,fields,valid){
      return array(list).filter(x=>x&&ref(x.id)&&unique(list,'id',x.id)===x&&x.visibility==='public'&&approved(x,fields)&&valid(x));
    }
    const issues=rows(g.currentIssues,['id','title','description','status','priority','category','severity','raisedTurn'],
      x=>x.status==='pending'&&line(x.title,120)&&line(x.description,1000));
    const memorials=rows(g.memorials,['id','title','content','reply','relatedTo','turn','status'],
      x=>line(x.title,120)&&line(x.content,1000)&&line(x.reply,500)&&ref(x.relatedTo));
    return {turn:g.turn,_edictTracker:trackedPublicEdicts(g),
      currentIssues:issues.map(x=>({id:x.id,title:x.title,description:x.description,status:x.status,
        priority:Number.isFinite(x.priority)?x.priority:undefined,severity:typeof x.severity==='string'?x.severity:undefined})),
      memorials:memorials.map(x=>({id:x.id,title:x.title,content:x.content,reply:x.reply,relatedTo:x.relatedTo}))};
  }
  // 卷末旧缺报兜底不得给本刀只登记的原诏添一条假执行回报，也不改别类旧件。
  function pendingPublishedIds(g){return new Set(trackedPublicEdicts(g).map(t=>t.id));}
  function publicReview(g,review,all){
    if(!disclosed(review)||!ref(review.id)||unique(all,'id',review.id)!==review)return false;
    const history=unique(g.timeline&&g.timeline.history,'id',review.id);
    if(!disclosed(history)||history.visibility!=='public'||
        ['day','kind','resolvedDay','title','summary'].some(k=>history[k]!==review[k])||
        !Number.isSafeInteger(review.day)||!Number.isSafeInteger(review.resolvedDay)||review.resolvedDay<review.day||
        JSON.stringify(history.source)!==JSON.stringify(review.source))return false;
    if(review.id.startsWith('case-review:')){
      const view=TM.Timeline.caseReviewView(g,review.id.slice('case-review:'.length));
      if(!view||history.title!=='限期复核·'+view.title||history.summary!==view.text)return false;
    }
    return review.status==='invalidated'&&history.status==='invalidated'&&review.visibility==='public'||
      review.kind==='deadline'&&review.status==='overdue'&&history.status==='executed';
  }
  function reviewDossierText(d){
    return '原公开待决弹章「'+d.title+'」〔'+d.id+'〕，第 '+d.dueDay+' 日复核，第 '+
      d.reviewDay+' 日回案；仍待复核，未作原案处置。\n原公开录事：'+d.notice;
  }
  // 与旧 file 分开。仅明确公开、具名的信号；不写 GM.matters，不拉未颁行草稿。
  function signals(g,add,trial){
    const input=publicInput(g);
    const candidates=TM.Matters.inspect(input,{edictDrafts:{},xinglu:''}).candidates.filter(c=>c.status==='open'&&!c.deskOnly&&!c._mergeOnly);
    const keys=new Set(candidates.map(c=>c.key));
    const edicts=trial&&new Map(input._edictTracker.map(o=>[o.id,o.original]));
    for(const c of candidates){
      const order=c.origin.source==='edictTracker',links=[c.key];
      if(c._relatedTo){
        const hits=['currentIssue:'+c._relatedTo,'edictTracker:'+c._relatedTo].filter(x=>keys.has(x));
        if(hits.length===1)links.push(hits[0]);
      }
      add({kind:order?'order':'signal',from:order?'令':'引擎',keys:links,title:order?'公开诏令待核':'公开事项待核',
        evidence:{key:c.key,text:c.title+'：'+c.summary,...(trial&&order?{edict:edicts.get(c.origin.ref)}:{})},important:!!(c.must||order),score:TM.Matters.salience(c,input).total});
    }
    if(trial)for(const row of R.CourtStall?.followups(g)||[]){
      const key='court:'+row.id+':'+row.record;
      add({kind:'court-followup',from:'常朝',keys:[key],title:'原常朝准奏·待跟进',
        evidence:{key,text:'原常朝已准奏〔'+row.id+'〕，原簿仍待跟进；不作已执行。'}});
    }
    if(trial)for(const e of array(g.edicts)){
      if(!e?._refereeCivicBuildOrigin)continue;
      const v=civicBuildView(g,e.id);
      if(!v)continue;
      const key='civicBuild:'+v.source;
      add({kind:'civic-build',from:'营造',keys:[key],title:'原文教营造待核',evidence:{key,
        text:'颁行于第 '+v.time+' 回的原目录文教营造〔'+v.source+'〕；有案不等于开工。',
        build:{edict:v.edict,source:v.source,proof:v.proof}}});
    }
    if(trial)for(const row of receivedCivilDeals(g)){
      const key='deliveredDeal:'+row.id;
      add({kind:'received-deal',from:'使节',keys:[key],title:'原使节交割·待本人应答',
        evidence:{key,deal:row,text:'交割原件〔'+row.id+'〕已到本位，仍待本人应答；尚未成约或交割。'}});
    }
    const reviews=TM.Timeline.listPendingReview(g);
    for(const review of reviews){
      if(!publicReview(g,review,reviews))continue;
      const dossier=trial&&TM.Timeline.caseReviewDossier(g,review.id);
      const text=dossier?reviewDossierText(dossier):'待复核';
      add({kind:'review',keys:['timeline:'+review.id],from:'回案',important:true,
        evidence:{key:'timeline:'+review.id,text},title:review.status==='invalidated'?'原据有变，待复核':'到期待复核'});
    }
  }
  // 相交关系取传递闭包。多份决定牵涉同一实体库/职位/人，先按冲突保守挂起，不替模型挑胜者。
  function groups(rows){
    const parent=rows.map((_,i)=>i),owner=new Map(),merged=new Map();
    function root(i){
      while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}
      return i;
    }
    rows.forEach((row,i)=>row.keys.forEach(key=>{
      if(owner.has(key))parent[root(i)]=root(owner.get(key));
      else owner.set(key,i);
    }));
    rows.forEach((row,i)=>{
      const key=root(i);
      if(!merged.has(key))merged.set(key,[]);
      merged.get(key).push(row);
    });
    return Array.from(merged.values(),group=>{
      const decisions=group.filter(x=>x.decision).map(x=>x.decision);
      const collision=decisions.length>1||group.some(x=>x.collision);
      const priority=collision||group.some(x=>x.important);
      const head=group.find(x=>x.kind==='order')||group[0];
      return {priority,collision,decisions,evidence:group.filter(x=>x.evidence).map(x=>x.evidence),score:Math.max(...group.map(x=>x.score||0)),
        kind:head.kind,from:head.from,known:head.kind==='facet',
        optional:head.kind==='case-review-plan'||head.kind==='court-followup'||head.kind==='held-reissue'||head.kind==='received-deal'||head.kind==='civic-build'||head.kind==='face-order',reviewCase:head.reviewCase,heldReissue:head.heldReissue,faceOrder:head.faceOrder,
        keys:[...new Set(group.flatMap(x=>x.keys))],
        title:(collision?'【撞车】':'')+head.title+(group.length>1?'（并 '+group.length+' 件）':''),
        note:group.map(x=>x.title+(x.note?'：'+x.note:'')).join('\n')};
    }).sort((a,b)=>Number(b.priority)-Number(a.priority)||b.score-a.score);
  }
  // 编号用原业务号的无歧义编码，不用排序名次。并案拆并、换轮和增减其他案不会把旧工具调用指向另一件。
  function matterId(turn,group){
    const refs=group.decisions.length?group.decisions.map(x=>x.source):group.keys.slice();
    return 'p/'+turn+'/'+group.kind+'/'+refs.sort().map(encodeURIComponent).join('+');
  }
  function create(previous,trialCtx){
    const trial=trialCtx!=null;
    if(trial){
      if(!R.Turn?.isTrial(trialCtx))throw Error('实际裁判事务未授权，不能直接开接管案单');
      R.Turn.current(trialCtx);
    }
    const g=global.GM, pending=g._npcActionState&&g._npcActionState.politicalPending;
    const rows=[],add=row=>rows.push(row);
    signals(g,add,trial);
    const held=trial&&R.Civic?.heldReissue?.trialOffer?.(g);
    if(held)add({kind:'held-reissue',from:'公议',keys:['publicSeal:'+held.id],heldReissue:held,
      title:'公开封驳原件·尚在留中',note:'可将同号原件列回待议，不等于复议通过。'});
    if(trial)for(const row of array(g.corruption?.activeCases)){
      const reviewCase=row&&TM.Timeline.caseReviewOffer(g,row.id);
      if(reviewCase)add({kind:'case-review-plan',from:'引擎',keys:['caseReview:'+reviewCase.id],reviewCase,
        title:'公开待决弹章·可立复核期限',note:'可调阅本案、立复核期限或留案；不处置原弹章。'});
    }
    (Array.isArray(pending)?pending:[]).forEach(p=>{
      const v=p&&R.Pending.trialOwned(p)===trial&&
        (trial?R.Pending.viewInTurn(p.sourceId,trialCtx):R.Pending.view(p.sourceId));
      if(!v)return;
      add({title:'登记决定待核',from:'引擎',kind:'decision',keys:v.keys,important:true,
        decision:{source:p.sourceId,proof:v.proof,tool:v.tool}});
    });
    if(trial&&R.OrderProgress)for(const q of array(g.qijuHistory).filter(x=>x?._refereeFaceOrder)){
      const claim=R.OrderProgress.trialOffer(g,q.taskId);
      if(claim)add({kind:'face-order',from:'问对',keys:[claim.key],faceOrder:claim,
        title:'明面原交办·承办未验',note:'可调原查册令，本期自报不等于办成。'});
    }
    const prev=scopes.get(previous);
    if(prev&&prev.g===g&&prev.world===world(g)&&prev.turn+1===g.turn){
      const live=new Map(rows.filter(x=>x.evidence).map(x=>[x.evidence.key,evidenceValue(x.evidence)]));
      for(const x of prev.docket.items()){
        if(x.status!=='deferred'||x.kind==='facet'||!prev.ids.has(x.id))continue;
        const evidence=prev.evidence.get(x.id);
        if(!evidence||evidence.some(e=>live.get(e.key)!==evidenceValue(e)))continue;
        // 留案只是索引，不续旧写权；不以实体键给次轮另一份决定背书。
        const keys=x.keys;
        add({kind:'carry',keys,from:'留案',important:true,title:'上次留案·'+x.id,note:'尚无回奏，须重新调卷'});
      }
    }
    const prior=trial?unresolvedFacets(g):[];
    facets.forEach((title,i)=>add({kind:'facet',from:'面',keys:['facet:'+i],important:true,
      title:(prior.includes(i)?'上期未明·':'')+'必审·'+title,
      note:prior.includes(i)?'上期材料未核，按本期原卷查；不把旧推断当事实。':''}));
    const selected=new Map(),evidence=new Map(),collisions=new Set(),reviewCases=new Map(),examQuotas=new Map(),remissions=new Map(),heldReissues=new Map(),faceOrders=new Map();
    const items=groups(rows).map(item=>{
      const id=matterId(g.turn,item);
      if(item.decisions.length)selected.set(id,item.decisions);
      if(item.evidence.length)evidence.set(id,item.evidence);
      if(trial&&item.kind==='order'&&item.keys.length===1&&item.evidence[0]?.edict){
        const o=R.Civic?.examPlaces?.trialView?.(g,item.evidence[0].edict.id);
        if(o&&!o.error)examQuotas.set(id,o);
        const tax=R.Civic?.landRemission?.view(g,item.evidence[0].edict.id);
        if(tax&&!tax.error)remissions.set(id,{id:tax.id,proof:tax.proof,text:tax.text});
      }
      if(item.collision)collisions.add(id);
      if(item.reviewCase)reviewCases.set(id,item.reviewCase);
      if(item.heldReissue)heldReissues.set(id,item.heldReissue);
      if(item.faceOrder)faceOrders.set(id,item.faceOrder);
      return {...item,id};
    });
    const docket=R.Docket.create(items),intake={docket};
    byDocket.set(docket,intake);
    scopes.set(intake,{g,turn:g.turn,world:world(g),docket,selected,evidence,collisions,reviewCases,examQuotas,remissions,heldReissues,faceOrders,ids:new Set(items.map(x=>x.id)),gaps:[],trial,trialCtx:trial?trialCtx:null});
    return Object.freeze(intake);
  }
  function scope(intake,ctx){
    const s=scopes.get(intake);
    if(!s||s.g!==global.GM||s.g.turn!==s.turn||s.world!==world(s.g)||s.docket!==ctx.docket)return null;
    if(s.trial){try{R.Turn.current(s.trialCtx);}catch(_){return null;}}
    return s;
  }
  function pendingView(docket,source){
    const s=scopes.get(byDocket.get(docket));
    if(!s?.trial)return R.Pending.view(source);
    return scope(byDocket.get(docket),{docket})?R.Pending.viewInTurn(source,s.trialCtx):null;
  }
  // A due, unexecuted original remains in its own protected queue even if its
  // live material is missing. The original id and immutable decision stay put.
  function waitingProof(g,source){
    const st=g._npcActionState,p=unique(st?.politicalPending,'sourceId',source);
    const table=st?.refereeDispositions;
    if(!p||p.status!=='waiting'||!TM.PoliticalActions.hasRefereeCustody(p)||p.worldId!==(g._campaignId||g.sid)||
       !R.Pending.originWitness(p)||!R.Pending.neverExecuted(g,p)||
       Object.prototype.hasOwnProperty.call(p,'_refereeBudgetReview')&&!R.Pending.budgetReview(g,p)||
       table!=null&&(typeof table!=='object'||Array.isArray(table)))return null;
    const disposed=Object.prototype.hasOwnProperty.call(table||{},source);
    if(disposed&&R.Custody?.stored(g,p)?.decision!=='resume')return null;
    return TM.PoliticalActions.signature([p,disposed?table[source]:null]);
  }
  function unresolvedStillMatch(g,rows){
    return [...rows].every(([id,proof])=>waitingProof(g,id)===proof);
  }
  function partition(intake,g){
    const s=scopes.get(intake);
    if(!s||!s.trial||g!==s.g||!scope(intake,{docket:s.docket}))throw Error('非这次有效的裁判分区');
    const reservations=new Map(),due=new Map();
    for(const rows of s.selected.values())for(const r of rows){
      if(reservations.has(r.source))throw Error('同一个原决定在案单里重复');
      reservations.set(r.source,r.proof);
    }
    const pending=array(g._npcActionState&&g._npcActionState.politicalPending);
    for(const p of pending){
      if(!p||!TM.PoliticalActions.hasRefereeCustody(p)&&
          !Object.prototype.hasOwnProperty.call(g._npcActionState?.refereeDispositions||{},p.sourceId))continue;
      if(p.status==='referee_held'||p.status==='referee_cancelled'){
        if(!R.Custody?.stored(g,p))throw Error('以前接管的处置凭证有异，未交旧队列代办');
        continue;
      }
      if(p.status==='completed'){
        const id=p.sourceId+':0',done=g._npcActionState.receipts[JSON.stringify([id,'execute'])]?.result;
        if(!done||done.actionId!==id||done.actorId!==p.actorId||done.phase!=='execute'||done.outcome!=='completed'||
           p.result?.results?.length!==1||TM.PoliticalActions.signature(p.result.results[0])!==TM.PoliticalActions.signature(done))
          throw Error('以前接管的原行动缺少完案凭证，未交旧队列代办');
        continue;
      }
      if(p.status!=='waiting')throw Error('以前接管的原决定状态有异，未交旧队列代办');
      if(!Number.isSafeInteger(p.readyTurn))throw Error('以前接管的原复核日有异，未交旧队列代办');
      if(p.readyTurn<=s.turn){
        const proof=waitingProof(g,p.sourceId);
        if(!proof||reservations.has(p.sourceId)&&reservations.get(p.sourceId)!==p._reviewProof)
          throw Error('以前接管的原决定或执行凭据有异，未交旧队列代办');
        due.set(p.sourceId,proof);
      }
    }
    return {reservations,due};
  }
  function reserved(intake,g){return partition(intake,g).reservations;}
  function matches(intake,ctx,id,source,proof){
    const s=scope(intake,ctx),items=s&&s.selected.get(id);
    return items&&!s.collisions.has(id)&&open(s.docket.get(id))&&items.some(x=>x.source===source&&x.proof===proof);
  }
  function hasCaseReviewOffer(intake){return !!scopes.get(intake)?.reviewCases.size;}
  function caseReviewWriteGate(intake,ctx,matter,caseId){
    const s=scope(intake,ctx), claim=s?.reviewCases.get(matter);
    if(!claim||claim.id!==caseId||!open(s.docket.get(matter)))return '此弹章不属正在办理的原案';
    const live=TM.Timeline.caseReviewView(s.g,caseId);
    if(live?.signature!==claim.signature)return '原弹章或公开案据已变，未立限';
    const seen=ctx.seen.get('caseReview:'+caseId);
    return seen?.valid&&seen.fact===claim.signature?'':'请在前一轮先调卷，看同一公开待决弹章';
  }
  function reviewWriteProof(s,item,rows){
    if(rows.length!==1)return null;
    const claim=s.reviewCases.get(item.id),r=rows[0];
    if(!claim||r.matter!==item.id||r.caseId!==claim.id||r.timelineId!=='case-review:'+claim.id||
       r.tool!=='case_review'||r.field!=='timeline_schedules'||r.slip||!/^r[1-9]\d{0,9}$/.test(r.receipt))return null;
    return TM.Timeline.caseReviewWriteProof(s.g,claim.id,item.id,r.after,claim.signature);
  }
  function hasFaceOrderOffer(intake){return !!scopes.get(intake)?.faceOrders.size;}
  function faceOrderWriteGate(intake,ctx,matter,order){
    const s=scope(intake,ctx),claim=s?.faceOrders.get(matter);
    if(!claim||claim.source!==order||s.docket.active()?.id!==matter)return '请先调同号原面谕，不能替别件写进度';
    if(s.book.of(matter).length)return '本期已有承办自报，不重写';
    const live=R.OrderProgress.trialOffer(s.g,order),seen=ctx.seen.get(claim.key);
    if(!live||live.signed!==claim.signed||live.signature!==claim.signature)return '原交办、期限或同号问对已变，未写';
    return seen?.valid&&seen.fact===claim.signature?'':'请另轮先调原面谕，同轮不写';
  }
  function faceOrderMemo(s,item,rows){
    const claim=s.faceOrders.get(item.id),r=rows[0];
    if(!claim||rows.length!==1||r.order!==claim.source||r.matter!==item.id||r.tool!=='orderProgress'||
        r.field!=='commitment_update'||!/^r[1-9]\d{0,9}$/.test(r.receipt)||r.slip||r.verified!==false||
        r.side!==claim.side||r.actor!==claim.actor||r.before!==claim.old||![2,5,10,18].includes(r.after-r.before))
      return null;
    const live=R.OrderProgress.trialView(s.g,r.order),c=live&&JSON.parse(live.task);
    const update={id:r.order,npcName:live?.name,progress_delta:r.after-r.before,status:'executing'};
    return live&&live.signed===claim.signed&&live.old===r.after&&c.status==='executing'&&c.verificationStatus==='pending'&&
      c.lastUpdateTurn===s.turn&&c._updateTurn===s.turn&&c._updateKeys?.length===1&&c._updateKeys[0]===JSON.stringify(update)?
      {source:r.order,signed:claim.signed,name:live.name,turn:s.turn,task:live.task,qiju:live.qiju,answer:live.answer}:null;
  }
  function hasHeldReissueOffer(intake){return !!scopes.get(intake)?.heldReissues.size;}
  function heldReissueWriteGate(intake,ctx,matter,ref){
    const s=scope(intake,ctx),claim=s?.heldReissues.get(matter),api=R.Civic?.heldReissue;
    if(!claim||claim.id!==ref||s.docket.active()?.id!==matter)return '请先调卷核原公议封驳，本案须对应同一原号';
    if(s.book.of(matter).length)return '本案已重列待议，不可重办';
    const live=api?.trialView(s.g,ref),seen=ctx.seen.get('heldReissue:'+ref);
    if(!live||live.signature!==claim.signature)return '原公议封驳、待议册或未执行凭据已变，未移案';
    return seen?.valid&&seen.fact===claim.signature?'':'请在前一轮先调卷看原公议封驳';
  }
  function heldReissueProof(s,id,rows){
    const claim=s.heldReissues.get(id),r=rows.length===1&&rows[0];
    if(!claim||!r||r.tool!=='heldReissue'||r.field!=='reissue_topics'||r.matter!==id||r.ref!==claim.id||
        r.before!=='held'||r.after!=='queued'||r.slip||!/^r[1-9]\d{0,9}$/.test(r.receipt)||
        !R.Civic?.heldReissue?.trialRetained(s.g,claim))return null;
    return claim;
  }
  function examQuotaReceipt(s,id,rows){
    const offer=s.examQuotas.get(id),entry=rows.length===1&&rows[0],proof=entry&&entry.quota;
    const api=R.Civic?.examPlaces;
    if(!offer||!proof||entry.tool!=='settleExamPlaces'||entry.field!=='keju_quota_change'||entry.matter!==id||
       !/^r[1-9]\d{0,9}$/.test(entry.receipt)||proof.id!==offer.id||proof.turn!==s.turn||
       entry.fact!==api?.trialFact?.(proof)||!api?.trialRetained?.(s.g,proof))return null;
    return proof;
  }
  function receipt(s,id,x,rows){
    const state=s.g._npcActionState;
    const hits=rows.filter(r=>r.source===x.source);
    const list=state&&Array.isArray(state.politicalPending)?state.politicalPending.filter(p=>p&&p.sourceId===x.source):[];
    const p=list[0],r=hits[0],link=p&&p.result&&p.result.review;
    const saved=r&&state&&state.receipts&&state.receipts[JSON.stringify([r.actionId,'execute'])];
    const src=r&&state&&state.politicalSources&&state.politicalSources[r.actionId];
    if(hits.length!==1||r.slip||list.length!==1||p.status!=='completed'||p._reviewProof!==x.proof||
        r.actionId!==x.source+':0'||!src||src.actionId!==r.actionId||r.tool!==x.tool||
        !link||link.matter!==id||link.receipt!==r.receipt||!saved||!saved.result||
        saved.result.outcome!=='completed'||saved.result.actionId!==r.actionId||
        !R.Pending.verify(p,r,saved.result))
      return null;
    return r;
  }
  function pendingBudget(s,item){
    const decisions=s.selected.get(item.id);
    if(item.status!=='deferred'||decisions?.length!==1||s.collisions.has(item.id)||s.book.of(item.id).length)return null;
    const d=decisions[0],v=d.tool==='transferPublic'&&pendingView(s.docket,d.source);
    if(!v||v.proof!==d.proof||!v.budget&&!v.review?.ruling)return null;
    const proof=waitingProof(s.g,d.source);
    return proof?[d.source,proof]:null;
  }
  // A specifically enrolled dismissal can remain unexecuted. It must carry
  // the same intact original and cannot contribute a receipt or public fact.
  function pendingDismissal(s,item){
    const decisions=s.selected.get(item.id);
    if(!['deferred','failed'].includes(item.status)||decisions?.length!==1||s.collisions.has(item.id)||
       s.book.of(item.id).length)return null;
    const d=decisions[0], p=unique(s.g._npcActionState.politicalPending,'sourceId',d.source);
    if(d.tool!=='dismissOfficeHolder'||p?._reviewProof!==d.proof)return null;
    const proof=waitingProof(s.g,d.source);
    return proof?[d.source,proof]:null;
  }
  // A docket collision is not a ruling, execution or damaged save. Accept
  // only the same distinct, reserved originals with no trace of execution.
  function pendingCollision(s,item,decisions){
    if(!s.collisions.has(item.id)||item.kind!=='decision'||!decisions||decisions.length<2||
       s.evidence.has(item.id)||s.book.of(item.id).length||
       item.status!=='deferred'&&!wordingRejected(s,item))return null;
    const claims=new Map();
    for(const d of decisions){
      const v=pendingView(s.docket,d.source);
      const proof=v?.proof===d.proof&&waitingProof(s.g,d.source);
      if(!proof||claims.has(d.source))return null;
      claims.set(d.source,proof);
    }
    return [...claims];
  }
  function taxReceipt(s,matter,rows){
    const offer=s.remissions.get(matter),r=rows[0],p=r?.tax;
    return rows.length===1&&offer&&p&&r.matter===matter&&r.tool==='settleLandRemission'&&
      /^r[1-9]\d{0,9}$/.test(r.receipt)&&p.id===offer.id&&r.fact===R.Civic.landRemission.fact(p)&&
      R.Civic.landRemission.retained(s.g,p)?p:null;
  }
  function facetProof(s,item){
    if(!s.trial||item.kind!=='facet')return [];
    const expected=item.keys.includes('facet:2')?['transferPublic']:item.keys.includes('facet:4')?['fillVacancy','dismissOfficeHolder']:null;
    if(!expected)return [];
    const proof=[];
    let waiting=false;
    for(const [id,items] of s.selected)for(const d of items){
      if(!expected.includes(d.tool))continue;
      const entry=s.book&&receipt(s,id,d,s.book.of(id)), p=s.docket.get(id);
      if(p&&(pendingBudget(s,p)||pendingDismissal(s,p))){waiting=true;continue;}
      if(!entry||!p||p.status!=='closed'&&!wordingRejected(s,p))return null;
      proof.push(entry.receipt);
    }
    if(item.keys.includes('facet:2'))for(const id of s.remissions.keys()){
      const entries=s.book.of(id),entry=s.docket.get(id);
      if(!entries.length)continue;
      if(!taxReceipt(s,id,entries)||entry.status!=='closed'&&!wordingRejected(s,entry))return null;
      proof.push(entries[0].receipt);
    }
    return waiting&&!proof.length?null:proof.sort((a,b)=>Number(a.slice(1))-Number(b.slice(1)));
  }
  function check(intake,ctx,item,done,rows){
    const s=scope(intake,ctx);
    if(!s||!s.ids.has(item.id))return '案单或回合已经变更';
    if(s.collisions.has(item.id))return '同一标的待辨，须留案';
    if(done.result!=null||typeof done.account!=='string')return '本次只按回执与经过核账';
    if(s.reviewCases.has(item.id))return '原案仍未处置，只能立复核期限或留案，不得报已经定谳';
    if(s.heldReissues.has(item.id)){
      const proof=heldReissueProof(s,item.id,rows);
      return proof&&done.account===R.Civic.heldReissue.trialFact(proof)?'':'按原移案回执核写重列待议，不报复议或通过；未移案可留。';
    }
    if(s.examQuotas.has(item.id)&&rows.length){
      const proof=examQuotaReceipt(s,item.id,rows);
      return proof&&done.account===R.Civic.examPlaces.trialFact(proof)?'':'请按本件原制度回执核账，不报已开科或录取';
    }
    if(s.remissions.has(item.id)&&rows.length){
      const p=taxReceipt(s,item.id,rows);
      return p&&done.account===R.Civic.landRemission.fact(p)?'':'请按原税政征算回执结案，不报钱粮收付';
    }
    if(s.faceOrders.has(item.id))return '原面谕仍待核实，不能认作办成；请留案。';
    const items=s.selected.get(item.id);
    if(!items){
      if(s.gaps.some(x=>x.matter===item.id))return '存在未落缺口，须留案复核';
      if(item.kind!=='facet')return '此类只供调卷，不得当作已办；请留案';
      const face=facetProof(s,item);
      if(!face)return '此面尚有未核原案；可核则按实账结，暂不能核则留面，不作无事';
      if(face.length)return done.account==='本面以实账为准：'+face.join('、')?'':'本面有已办原账，用「本面以实账为准：'+face.join('、')+'」核面';
      return /^本期无事[，：；](?:因|据|缘由[：:]?).{4,180}$/u.test(done.account)?'':'本面若无事，按「本期无事，因……」说明依据；有事请留案';
    }
    const summary=[];
    for(const x of items){
      const r=receipt(s,item.id,x,rows);
      if(!r)return '缺本件唯一行动回执或原账不符，不能按已办结案';
      summary.push(r.summary);
    }
    return done.account!==summary.join('；')?'请逐字用本件实账摘要结案：'+summary.join('；'):'';
  }
  // 共用最小装配。trial 只从真实事务的封闭试验调用；尚无设置、心得/记要或跨档留案表。
  function prepare(previous,trialCtx){
    const intake=create(previous,trialCtx),writes=R.Writes.create({intake}),docket=intake.docket;
    scopes.get(intake).book=writes.book;
    function active(a,ctx){
      const s=scope(intake,ctx);
      return s&&s.ids.has(a.matter)&&open(docket.get(a.matter))?s:null;
    }
    const hasExamQuota=!!scopes.get(intake).examQuotas.size;
    const hasRemission=!!scopes.get(intake).remissions.size;
    const hasPublishedEdict=!!trialCtx&&[...scopes.get(intake).evidence.values()].some(rows=>rows.some(e=>e.edict));
    const hasCivicBuild=!!trialCtx&&[...scopes.get(intake).evidence.values()].some(rows=>rows.some(e=>e.build));
    const hasReceivedDeal=!!trialCtx&&[...scopes.get(intake).evidence.values()].some(rows=>rows.some(e=>e.deal));
    const hasLocalBooks=!!trialCtx&&!!R.Pending.fiscalReader(global.GM);
    const hasLocalRegister=!!trialCtx&&!!R.Pending.localReader(global.GM);
    const tools=[
      spec('inspectMatter','调卷：查本件材料；只展本件到期原决定的现值和编号。'+
        (trialCtx?'可核的公开弹章回案另给原公开录事，不是处置。':''),['matter'],(a,ctx)=>{
        const s=active(a,ctx);
        if(!s)return reject('无此在办件');
        const evidence=s.evidence.get(a.matter),material=[];
        if(evidence){
          const live=new Map();
          signals(s.g,row=>live.set(row.evidence.key,evidenceValue(row.evidence)),s.trial);
          if(evidence.some(e=>live.get(e.key)!==evidenceValue(e)))return reject('原案已变或不再公开，不能调卷');
          material.push(...evidence.map(e=>e.text));
          for(const e of evidence)if(e.build){
            const v=civicBuildView(s.g,e.build.edict);
            if(!v||v.proof!==e.build.proof)return reject('原营造案、刊行或现时属地已变，不能调卷');
            const state=v.receipt?'原册已有缓议回执（第 '+v.receipt.turn+' 回），未开工、未拨银。':
              '原案待核，未开工、未拨银；可另轮明确缓议。';
            material.push(v.place+'·'+v.name+'，原目录预计 '+v.cost+' 两／'+v.length+' 回，'+state);
            ctx.seen.saw(e.key,state,undefined,v.proof);
          }
          if(evidence.some(e=>e.deal))material.push('用 readReceivedDeal 按同件原号逐页核原文；只许调卷或留案。');
          if(evidence.some(e=>e.edict))material.push('用 readPublishedEdict 按原号逐页调全文：'+evidence.filter(e=>e.edict).map(e=>e.edict.id).join('、')+'。原颁行待回报，不是实办。');
        }
        const x=docket.activate(a.matter).item,notes=[x.note,...material];
        if(hasLocalBooks&&x.kind==='facet'&&x.keys.includes('facet:2'))
          notes.push('可用 readFiscalBook 取本方中央国库钱粮帛，或查实辖地方实体公库原银账；查账不是拨付或结案。');
        if(hasLocalBooks&&x.kind==='facet'&&x.keys.includes('facet:4'))
          notes.push('可用 readOfficeBook 查本方有号单员位原官册，读到空缺也不是任命授权。');
        if(hasLocalRegister&&x.kind==='facet'&&x.keys.includes('facet:3'))
          notes.push('可用 readLocalRegister 查地方原册、现属区划和有据户口；估计不作册数，查册不是改账。');
        if(s.examQuotas.has(a.matter))notes.push('本案是可落实的取士明颁原令：另轮读第一页面的原文和现额，再用 settleExamPlaces。');
        if(s.remissions.has(a.matter))notes.push('本件可照原令登记一州临时免田赋；另轮先读原诏，再调 settleLandRemission，不拨钱粮。');
        const faceOrder=s.faceOrders.get(a.matter);
        if(faceOrder){
          const v=R.OrderProgress.trialOffer(s.g,faceOrder.source);
          if(!v||v.signature!==faceOrder.signature||v.signed!==faceOrder.signed)
            return reject('原面谕、同号问对或期限已变，不能调卷');
          const read=R.Writes.show(ctx,faceOrder.key);
          if(!read)return reject('不能核实原面谕');
          notes.push(read.text+'。另轮可调 orderProgress，仅记承办自报；无核验结果，不结本差。');
        }
        const held=s.heldReissues.get(a.matter);
        if(held){
          const live=R.Civic.heldReissue.trialView(s.g,held.id);
          if(live?.signature!==held.signature)return reject('原公议封驳或未执行凭据有变，不能调卷');
          const read=R.Writes.show(ctx,'heldReissue:'+held.id);
          if(!read)return reject('原公开留中不得展开');
          notes.push(read.text+'〔原封驳号 '+held.id+'〕。另轮可调 heldReissue，仅列待议，不开议、不定案。');
        }
        const review=s.reviewCases.get(a.matter);
        if(review){
          if(TM.Timeline.caseReviewView(s.g,review.id)?.signature!==review.signature)
            return reject('原弹章或公开案据已变，不能调卷');
          const read=R.Writes.show(ctx,'caseReview:'+review.id);
          if(!read)return reject('原弹章或公开案据已变，不能调卷');
          notes.push(read.text);
        }
        const face=facetProof(s,x);
        if(!face)notes.push('此面尚有未核原案；可核则按实账结，暂不能核则留面。');
        else if(face.length)notes.push('本面以实账为准：'+face.join('、'));
        if(s.collisions.has(a.matter))notes.push('同一标的有多件，待辨；不能直接落。');
        else for(const d of s.selected.get(a.matter)||[]){
          const v=pendingView(docket,d.source);
          if(!v||v.proof!==d.proof){notes.push('原凭据已变，须复核。');continue;}
          const read=R.Writes.show(ctx,v.key);
          if(!read)return reject('原凭据已变，须复核');
          notes.push(d.tool+'（source='+d.source+'）：'+read.text);
        }
        return {ok:true,text:notes.join('\n'),matters:[x.id]};
      }),
      spec('closeMatter','逐字提交实账摘要；无事的面须说明缘由。',['matter','account'],(a,ctx)=>
        active(a,ctx)?writes.closeMatter(ctx,a.matter,{account:a.account}):reject('无此在办件'),'control'),
      spec('deferMatter','办不了的留案，写明缘由。',['matter','reason'],(a,ctx)=>{
        const s=active(a,ctx),item=docket.get(a.matter),rows=writes.book.of(a.matter);
        if(!s||a.reason.length>200||rows.length&&!reviewWriteProof(s,item,rows)&&!civicBuildMemo(s,item,rows)&&!faceOrderMemo(s,item,rows))
          return reject('无此在办件、缘由过长或已落须核账');
        const why=rows.length?(item.kind==='face-order'?'已记承办自报，原差仍待核实':item.kind==='civic-build'?'已缓议，未开工、未拨银':'已立限，待复核；原案未处置'):a.reason;
        docket.defer(a.matter,why);
        return {ok:true,text:rows.length?why+'。':'尚无回奏，留案复核。',matters:[a.matter]};
      },'control')
    ];
    if(hasLocalBooks)tools.push(spec('readFiscalBook','查财计面的本方实账：query 填「中央国库」查钱粮帛，「目录」「目录/页码」或原库号查地方实体公库。未明不等于零。',
      ['matter','query'],(a,ctx)=>{
        const s=active(a,ctx),item=s?.docket.active();
        if(!s||item?.id!==a.matter||item.kind!=='facet'||!item.keys.includes('facet:2')||!R.Pending.fiscalReader(s.g))
          return reject('请先调财计面，只查本位该面原账');
        if(a.query==='目录'||a.query.startsWith('目录/')){
          const n=a.query==='目录'?1:/^[1-9]\d{0,3}$/.test(a.query.slice(3))?Number(a.query.slice(3)):0;
          if(!n)return reject('原库目录页码须为正整数');
          const cat=R.Pending.fiscalCatalogue(s.g,n);
          const text=cat.rows.length?cat.rows.map(x=>x.label+'〔'+x.id+'〕').join('\n'):'本页没有可核原库，不等于无公库或余额为零。';
          return {ok:true,text:text+(cat.next?'\n下一页：目录/'+cat.next:'')};
        }
        if(a.query==='中央国库'){
          const rows=R.Pending.centralBook(s.g),labels={money:'钱',grain:'粮',cloth:'帛'};
          const n=v=>v==null?'未记':String(v);
          if(!rows)return {ok:true,text:'本方中央国库原账未明，不当零，不据此拨付。'};
          const detail=rows.map(x=>labels[x.k]+'（'+(x.unit||'单位未记')+'）：实存 '+n(x.stock)+'，可用 '+n(x.available)+'。');
          return {ok:true,text:['本方中央国库（只查该实体库，不含地方、公署或内帑）。',...detail,
            '可用数只认原账记录。此处只查现值，不是支付回执或拨付授权。'].join('\n')};
        }
        const raw=R.Pending.fiscalDossier(s.g,a.query);
        if(!raw)return {ok:true,text:'这个库号的原账未明；不以未明作零，也不据此拨付。'};
        const m=raw.money,n=key=>m[key]==null?'未记':String(m[key]);
        return {ok:true,text:raw.label+'〔'+raw.id+'〕本期货币原账'+(raw.unit?'（单位：'+raw.unit+'）':'')+
          '：实存 '+n('stock')+'，可用 '+n('available')+'，额度 '+n('quota')+'，已用 '+n('used')+
          '，本期收入 '+n('thisTurnIn')+'，本期支出 '+n('thisTurnOut')+'。只查现值，不是支付回执。'};
      }));
    if(hasLocalBooks)tools.push(spec('readOfficeBook','查朝局面本方有号单员位原官册；query 填「目录」「目录/页码」或原官位号。',
      ['matter','query'],(a,ctx)=>{
        const s=active(a,ctx),item=s?.docket.active();
        if(!s||item?.id!==a.matter||item.kind!=='facet'||!item.keys.includes('facet:4')||!R.Pending.fiscalReader(s.g))
          return reject('请先调朝局面，只查本位该面原官册');
        if(a.query==='目录'||a.query.startsWith('目录/')){
          const n=a.query==='目录'?1:/^[1-9]\d{0,3}$/.test(a.query.slice(3))?Number(a.query.slice(3)):0;
          if(!n)return reject('原官册目录页码须为正整数');
          const cat=R.Pending.officeCatalogue(s.g,n);
          return {ok:true,text:!cat?'原官册未明。':(cat.rows.length?cat.rows.map(x=>x.label+'〔'+x.id+'〕').join('\n'):
            '本页没有可核官位，不等于没有在任者。')+(cat.next?'\n下一页：目录/'+cat.next:'')};
        }
        const row=R.Pending.officeDossier(s.g,a.query);
        return {ok:true,text:row?row.label+'〔'+row.id+'〕：'+row.status+'。只读原册，不授任命权。':'此号原官册未明；不推为出缺。'};
      }));
    if(hasLocalRegister)tools.push(spec('readLocalRegister','查民情面本方实辖地方原册和现有户口；query 填「目录」「目录/页码」或原地号。在籍、居民估计、可征分别读，不以未明作零。',
      ['matter','query'],(a,ctx)=>{
        const s=active(a,ctx),item=s?.docket.active();
        if(!s||item?.id!==a.matter||item.kind!=='facet'||!item.keys.includes('facet:3')||!R.Pending.localReader(s.g))
          return reject('请先调民情面，只查本位该面地方原册');
        if(a.query==='目录'||a.query.startsWith('目录/')){
          const n=a.query==='目录'?1:/^[1-9]\d{0,3}$/.test(a.query.slice(3))?Number(a.query.slice(3)):0;
          if(!n)return reject('地册目录页码须为正整数');
          const cat=R.Pending.localCatalogue(s.g,n);
          if(!cat)return {ok:true,text:'地方原册未明。'};
          const text=cat.rows.length?cat.rows.map(x=>x.name+'〔'+x.id+'〕').join('\n'):'本页没有可核地号，不等于辖地无人。';
          return {ok:true,text:text+(cat.next?'\n下一页：目录/'+cat.next:'')};
        }
        const row=R.Pending.localDossier(s.g,a.query);
        if(!row)return {ok:true,text:'这个地号的原地册未明；不以未明作零。'};
        const t=row.counts,num=k=>t[k]===null?'未明':String(t[k]);
        const label=row.name+'〔'+row.id+'〕'+(row.parents.length?'（属'+row.parents.join('／')+'）':'');
        const figures=row.registered?
          '在籍：口 '+num('registeredMouths')+'、户 '+num('registeredHouseholds')+'、丁 '+num('registeredDing')+
          '；居民估计 '+num('mouths')+(t.mouths===null?'':' 口')+
          '；当前可征：口 '+num('taxableMouths')+'、户 '+num('taxableHouseholds'):
          '旧地册：口 '+num('mouths')+'、户 '+num('households')+'、丁 '+num('ding')+'，不作在籍或可征口径';
        return {ok:true,text:label+'；'+figures+'。查现册，不是新增户口、征收或实办回执。'};
      }));
    if(hasCivicBuild)tools.push(spec('deferCivicBuild','对已调卷的原目录文教营造记一次缓议。不是批准开工或拨银，只收本案与原营造号。',
      ['matter','source'],(a,ctx)=>{
        const s=active(a,ctx),item=s?.docket.active();
        if(!s?.trial||item?.id!==a.matter||item.kind!=='civic-build')return reject('请先调本件原营造卷');
        const evidence=s.evidence.get(a.matter)?.find(e=>e.build?.source===a.source),seen=evidence&&ctx.seen.get(evidence.key);
        if(!evidence)return reject('不是本件原营造号');
        if(!seen?.valid||seen.fact!==evidence.build.proof)return reject('另轮先调本件营造原卷');
        const v=civicBuildView(s.g,evidence.build.edict);
        if(!v||v.proof!==evidence.build.proof||!/^r[1-9]\d{0,9}$/.test(ctx.receiptId))return reject('原营造案不再相符，未记缓议');
        if(v.receipt||s.book.of(a.matter).length)return reject('此案已有原缓议回执，不再记');
        const e=unique(s.g.edicts,'id',v.edict);
        const result=TM.BuildingOrders.refereeDeferCatalogue(s.trialCtx,e,v.proof);
        if(!result.ok)return reject(result.reason);
        const due={edict:v.edict,source:v.source,proof:v.proof,receipt:JSON.stringify(result.receipt)};
        if(!civicBuildRetained(s.g,due))throw Error('原营造缓议回执不能互证');
        s.book.add({matter:a.matter,tool:'deferCivicBuild',receipt:ctx.receiptId,due});
        return {ok:true,changed:true,text:'本案缓议，未开工，未拨银。',matters:[a.matter]};
      },'runtime-write'));
    if(hasReceivedDeal)tools.push(spec('readReceivedDeal','逐页查本件已送达本位的交割原文；source 填原交割号，page 从「1」起。不得凭此签约、兑现或写入公开史。',
      ['matter','source','page'],(a,ctx)=>{
        const s=active(a,ctx),item=s?.docket.active();
        if(!s?.trial||item?.id!==a.matter||item.kind!=='received-deal')return reject('请先调本件已收交割原卷');
        const evidence=s.evidence.get(a.matter)?.find(e=>e.deal?.id===a.source);
        if(!evidence)return reject('不是本件可查原交割号');
        const live=receivedCivilDeals(s.g).find(r=>r.id===a.source);
        if(!live||JSON.stringify(live)!==JSON.stringify(evidence.deal))
          return reject('原交割卷或本人收件身份已变，不能展开');
        if(!/^[1-9]\d?$/.test(a.page))return reject('原件页码须为正整数');
        const chars=Array.from(live.text),size=480,page=Number(a.page),pages=Math.ceil(chars.length/size);
        if(page>pages)return reject('原件没有这一页');
        return {ok:true,matters:[a.matter],text:live.from+'来书〔'+live.id+'〕：第 '+live.turn+' 回实际送达本人，'+
          '第 '+page+' 页／共 '+pages+' 页；'+(live.duration===0?'原议不定期限':'原议约期 '+live.duration+' 回')+
          '，尚未起期。是待答原条款，不是双方签署，不是履付或公开记载。\n\n'+
          chars.slice((page-1)*size,page*size).join('')};
      }));
    if(hasPublishedEdict)tools.push(spec('readPublishedEdict','按本件原诏号逐页调阅已颁行全文。先调卷；source 填原诏号，page 从「1」起。颁行不等于已执行。',
      ['matter','source','page'],(a,ctx)=>{
        const s=active(a,ctx),item=s?.docket.active();
        if(!s?.trial||item?.id!==a.matter||item.kind!=='order')return reject('请先调本件的公开诏令原卷');
        const evidence=s.evidence.get(a.matter)?.find(e=>e.edict?.id===a.source);
        if(!evidence)return reject('不是本件可查的原诏号');
        const p=trackedPublicEdicts(s.g).find(r=>r.id===a.source)?.original;
        if(!p||JSON.stringify(p)!==JSON.stringify(evidence.edict))return reject('原诏已变或不再公开，不能展开');
        if(!/^[1-9]\d?$/.test(a.page))return reject('原诏页码须为正整数');
        const chars=Array.from(p.text),size=480,page=Number(a.page),pages=Math.ceil(chars.length/size);
        if(page>pages)return reject('原诏没有这一页');
        const offer=s.examQuotas.get(a.matter),live=offer&&R.Civic.examPlaces.trialView(s.g,offer.id);
        if(page===1&&offer?.id===a.source&&live.proof===offer.proof)
          ctx.seen.saw('examQuota:'+a.source,offer.text,undefined,offer.proof);
        const tax=s.remissions.get(a.matter),now=tax&&R.Civic.landRemission.view(s.g,a.source);
        if(page===1&&tax?.id===a.source&&now.proof===tax.proof)
          ctx.seen.saw('landRemission:'+a.source,tax.text,undefined,tax.proof);
        return {ok:true,matters:[a.matter],text:'原颁行正文〔'+p.id+'〕，'+p.time+'（第 '+p.turn+' 回），第 '+
          page+' 页／共 '+pages+' 页；原文仅作案据，原账待回报，不是实办。'+
          (page===1&&offer?.id===a.source&&live.proof===offer.proof?' '+offer.text:'')+
          (page===1&&tax?.id===a.source&&now.proof===tax.proof?' '+tax.text:'')+'\n\n'+chars.slice((page-1)*size,page*size).join('')};
      }));
    if(hasExamQuota)tools.push(spec('settleExamPlaces','只落实本件原诏的每科取士名额；另轮先逐字读原诏，参数不收名额、任命或开科。',
      ['matter','source'],(a,ctx)=>{
        const s=active(a,ctx),offer=s?.examQuotas.get(a.matter);
        if(!offer||offer.id!==a.source)return reject('不是本案可落实的原诏号');
        if(s.book.of(a.matter).length)return reject('本案原账已落，不可重办');
        if(s.docket.active()?.id!==a.matter)return reject('请先调卷并读本案原颁行诏');
        const seen=ctx.seen.get('examQuota:'+a.source),api=R.Civic.examPlaces;
        if(!seen?.valid||seen.fact!==offer.proof)return reject('另轮先读本案原颁行诏及取士现额');
        const current=api.trialView(s.g,offer.id);
        if(current.proof!==offer.proof||!/^r[1-9]\d{0,9}$/.test(ctx.receiptId))return reject('取士原诏、现额或承办凭据已变，未改');
        const result=api.trialApply(s.trialCtx,offer.id,offer.proof);
        if(!result.ok)return reject(result.reason||'取士制度没有形成可核回执，原案待办');
        const quota=result.proof,fact=api.trialFact(quota);
        s.book.add({matter:a.matter,tool:'settleExamPlaces',field:'keju_quota_change',receipt:ctx.receiptId,quota,fact});
        return {ok:true,changed:true,text:fact+' 核账请用该原句，不报开考或录取。',matters:[a.matter]};
      },'runtime-write'));
    if(hasRemission)tools.push(spec('settleLandRemission','只按本件已明颁的一州定期免田赋登记征算规则；另轮读原诏，不收数额、县州或期限参数。',
      ['matter','source'],(a,ctx)=>{
        const s=active(a,ctx),offer=s?.remissions.get(a.matter);
        if(!offer||offer.id!==a.source)return reject('不是本件原免赋号');
        if(s.book.of(a.matter).length)return reject('此原税令已登记，不可重办');
        if(s.docket.active()?.id!==a.matter)return reject('请先调本件原免赋卷');
        const api=R.Civic.landRemission,seen=ctx.seen.get('landRemission:'+a.source);
        if(!seen?.valid||seen.fact!==offer.proof)return reject('另轮先读本件原颁行的免赋条款');
        if(api.view(s.g,a.source).proof!==offer.proof||!/^r[1-9]\d{0,9}$/.test(ctx.receiptId))
          return reject('原税令或征算簿已变，未登记');
        const applied=api.apply(s.trialCtx,a.source,offer.proof);
        if(!applied.ok)return reject(applied.reason||'未取得原征算回执，留案');
        const tax=applied.proof,fact=api.fact(tax);
        s.book.add({matter:a.matter,tool:'settleLandRemission',receipt:ctx.receiptId,tax,fact});
        return {ok:true,changed:true,text:fact+' 请逐字按此回执核账。',matters:[a.matter]};
      },'runtime-write'));
    return {intake,docket,tools:tools.concat(writes.tools,gapTools(intake)),book:writes.book};
  }
  // Fixed informational facets can be carried without a fictitious 'no events'
  // conclusion. No title, source data, proposed amount or model text is stored.
  function unresolvedFacets(g){
    const prev=g._refereeUnresolvedFacets;
    return prev?.version===1&&prev.turn===g.turn-1&&Array.isArray(prev.facets)&&prev.facets.length<=facets.length&&
      new Set(prev.facets).size===prev.facets.length&&prev.facets.every(x=>Number.isInteger(x)&&x>=0&&x<facets.length)
      ?prev.facets:[];
  }
  function wordingRejected(s,item){
    return item.status==='failed'&&item.by==='check'&&item.returns===s.docket.limits.returns;
  }

  // A rejected narration is not a ruling or an execution. Preserve only an
  // independently provable, untouched original that has no scoped writer.
  function pendingPublication(g,id){
    const t=unique(g._edictTracker,'id',id),e=unique(g.edicts,'id',id);
    if(!t||!e||!TM.EdictOutcomes?.isRefereeDocketOriginal?.(t)||t.status!=='pending'||
        t.progressPercent!==0||t.assignee!==''||t.feedback!==''||t.outcomes!=null||
        e._examPlacesOrigin||e._landRemissionOrigin||e._refereeCivicBuildOrigin||e._governanceOrigin||
        [e.buildingOrderRefs,e._chainEffects].some(a=>!Array.isArray(a)||a.length)||
        e.buildingBindingText!==''||array(g.letters).some(r=>r?._edictId===id))return null;
    const p=publishedPaper(g,e);
    if(!p||t.turn!==p.turn||t.lastSubmittedTurn!==p.turn||t.category!=='诏书'||t.content!==p.text)return null;
    return {id,original:JSON.stringify(p),tracking:JSON.stringify(t)};
  }
  function failedPublication(s,item){
    if(item.kind!=='order'||!wordingRejected(s,item)||item.keys.length!==1||s.book.of(item.id).length||
       s.examQuotas.has(item.id)||s.remissions.has(item.id))return null;
    const evidence=s.evidence.get(item.id);
    if(evidence?.length!==1||!evidence[0].edict||item.keys[0]!=='edictTracker:'+evidence[0].edict.id)return null;
    const p=pendingPublication(s.g,evidence[0].edict.id);
    return p?.original===JSON.stringify(evidence[0].edict)?p:null;
  }
  function pendingPublicationsStillMatch(g,rows){
    return rows.every(row=>JSON.stringify(pendingPublication(g,row.id))===JSON.stringify(row));
  }

  // Exclude ordinary calendar items. Once a pending W08 case and its original
  // arrival have been corroborated, recheck the dated receipt itself at seal.
  // The native corruption engine may let the active case expire meanwhile.
  function dueReviewLedger(g,id){
    const tl=g.timeline,q=unique(tl?.pendingReview,'id',id),h=unique(tl?.history,'id',id);
    if(!/^case-review:[A-Za-z0-9_-]{1,96}$/.test(id)||tl?.caseReviewOnce?.[id]!==true||
        !Array.isArray(tl.entries)||tl.entries.some(x=>x?.id===id)||q?.status!=='overdue'||
        h?.status!=='executed'||h.receipt!==null)return '';
    return JSON.stringify([q,h]);
  }
  function failedDueReview(s,item){
    const [key]=item.keys;
    if(item.kind!=='review'||item.keys.length!==1||!key.startsWith('timeline:case-review:')||
       !wordingRejected(s,item)||s.book.of(item.id).length)return null;
    const evidence=s.evidence.get(item.id),id=key.slice('timeline:'.length);
    const dossier=TM.Timeline.caseReviewDossier(s.g,id);
    if(evidence?.length!==1||evidence[0].key!==key||!dossier||evidence[0].text!==reviewDossierText(dossier))return null;
    const proof=dueReviewLedger(s.g,id);
    return proof?{id,proof}:null;
  }
  function dueReviewsStillMatch(g,rows){
    return rows.every(row=>dueReviewLedger(g,row.id)===row.proof);
  }

  // An unactionable original public issue may fail its account check without
  // destroying a separate proved act. This never applies to an order, review,
  // merged case, official decision, facet, or any entry with a write receipt.
  function failedPublicIssue(s,item){
    if(item.kind!=='signal'||item.status!=='failed'||item.by!=='check'||item.returns!==s.docket.limits.returns||
       item.keys.length!==1||!item.keys[0].startsWith('currentIssue:')||s.book.of(item.id).length)return null;
    const key=item.keys[0], evidence=s.evidence.get(item.id);
    if(evidence?.length!==1||evidence[0].key!==key)return null;
    const id=key.slice('currentIssue:'.length);
    const issue=publicInput(s.g).currentIssues.find(x=>x.id===id);
    return issue?{id,original:JSON.stringify(issue)}:null;
  }
  function publicFailuresStillMatch(g,rows){
    if(!rows.length)return true;
    const live=new Map(publicInput(g).currentIssues.map(x=>[x.id,JSON.stringify(x)]));
    return rows.every(x=>live.get(x.id)===x.original);
  }
  function civicBuildMemo(s,item,rows){
    if(item.kind!=='civic-build'||item.keys.length!==1||rows.length!==1)return null;
    const e=s.evidence.get(item.id)?.[0]?.build,r=rows[0];
    return e&&r.due&&r.matter===item.id&&r.tool==='deferCivicBuild'&&
      ['edict','source','proof'].every(k=>e[k]===r.due[k])&&civicBuildRetained(s.g,r.due)?r.due:null;
  }
  function trialSummary(intake,ctx){
    const s=scope(intake,ctx), live=s&&R.Pending.playerSeat(s.g);
    if(!s||!s.trial||!live)
      throw Error('不能核定这次推演的现任在局视角');
    const rows=[], visible=[], reviewSchedules=[], examSettlements=[], taxChanges=[], reissued=[], civicDefers=[], faceReports=[], publicFailures=[], pendingPublications=[], dueReviews=[], unresolved=[], budgetWaiting=[], dismissalWaiting=[], collisionWaiting=[], items=s.docket.items();
    for(const item of items){
      const decisions=s.selected.get(item.id);
      if(item.kind==='facet'){
        const proof=facetProof(s,item);
        if(item.status==='closed'&&proof)continue;
        if(item.keys.length!==1||s.book.of(item.id).length||
           !['deferred','failed'].includes(item.status))throw Error('必审面状态或原账有异，不能确认本期实账');
        const facet=facets.findIndex((_,i)=>item.keys[0]==='facet:'+i);
        if(facet<0)throw Error('不能确认原必审面的纪要');
        unresolved.push(facet);
        continue;
      }
      if(s.reviewCases.has(item.id)){
        const writes=s.book.of(item.id);
        if(item.status!=='deferred'&&!wordingRejected(s,item))
          throw Error('公开弹章原案不能结案');
        if(writes.length){
          const proof=reviewWriteProof(s,item,writes);
          if(!proof)throw Error('未能核定原弹章的唯一时间线期限');
          reviewSchedules.push(proof);
        }
        continue;
      }
      if(s.heldReissues.has(item.id)){
        const book=s.book.of(item.id);
        if(!book.length&&['deferred','failed'].includes(item.status))continue;
        const p=heldReissueProof(s,item.id,book);
        if(!p||item.status!=='closed'&&!wordingRejected(s,item))
          throw Error('本项公开留中未按真实待议收件核案');
        reissued.push(p);continue;
      }
      if(s.examQuotas.has(item.id)&&s.book.of(item.id).length){
        const book=s.book.of(item.id),proof=examQuotaReceipt(s,item.id,book);
        if(!proof||item.status!=='closed'&&!wordingRejected(s,item))throw Error('取士名额已落但制度回执尚未经本案核定');
        const actual={receipt:book[0].receipt,actionId:proof.id+':exam-places',proof};
        examSettlements.push(actual);
        if(live.ruler&&live.f.id===proof.side)visible.push({id:actual.receipt,actionId:actual.actionId,text:book[0].fact});
        continue;
      }
      if(s.remissions.has(item.id)&&s.book.of(item.id).length){
        const rows=s.book.of(item.id),p=taxReceipt(s,item.id,rows);
        if(!p||item.status!=='closed'&&!wordingRejected(s,item))throw Error('原免赋征算回执尚未经本案核定');
        const v={receipt:rows[0].receipt,actionId:p.id+':land-remission',proof:p};
        taxChanges.push(v);
        if(live.ruler&&live.f.id===p.side)visible.push({id:v.receipt,actionId:v.actionId,text:rows[0].fact});
        continue;
      }
      if(item.kind==='face-order'){
        const rows=s.book.of(item.id);
        if(item.status!=='deferred'&&!wordingRejected(s,item))throw Error('原交办不得结为完成');
        if(rows.length){
          const p=faceOrderMemo(s,item,rows);
          if(!p)throw Error('原交办自报进度不能互证');
          faceReports.push(p);
        }
        continue;
      }
      if(item.kind==='civic-build'){
        const rows=s.book.of(item.id);
        if(item.status!=='deferred'&&!wordingRejected(s,item))throw Error('已颁营造案只能留待或按原册缓议');
        if(rows.length){
          const due=civicBuildMemo(s,item,rows);
          if(!due)throw Error('未能核定同号营造缓议的原回执');
          civicDefers.push(due);
        }
        continue;
      }
      if(!decisions){
        if(item.status==='deferred'||['court-followup','received-deal'].includes(item.kind)&&wordingRejected(s,item)&&!s.book.of(item.id).length)continue;
        const pending=failedPublication(s,item);
        if(pending){pendingPublications.push(pending);continue;}
        const due=failedDueReview(s,item);
        if(due){dueReviews.push(due);continue;}
        const failed=failedPublicIssue(s,item);
        if(!failed)throw Error('无写主件不能宣布办成，须留案或以原公开要务的未成凭据核定');
        publicFailures.push(failed);
        continue;
      }
      if(s.collisions.has(item.id)){
        const waiting=pendingCollision(s,item,decisions);
        if(!waiting)throw Error('撞案缺原决定或未执行凭据，不能提交');
        collisionWaiting.push(...waiting);
        continue;
      }
      // Model prose may fail even when the original writer proved its actual
      // effect. Use only that proved effect, not the rejected wording.
      const awaiting=pendingBudget(s,item);
      if(awaiting){budgetWaiting.push(awaiting);continue;}
      const awaitingDismissal=pendingDismissal(s,item);
      if(awaitingDismissal){dismissalWaiting.push(awaitingDismissal);continue;}
      if(decisions.length!==1||item.status!=='closed'&&!wordingRejected(s,item))
        throw Error('登记原决定未完成核账，不能交旧队列或带入史记');
      const x=decisions[0],r=receipt(s,item.id,x,s.book.of(item.id));
      if(!r)throw Error('原行动号或实账没有核齐');
      const p=unique(s.g._npcActionState.politicalPending,'sourceId',x.source);
      rows.push({source:x.source, actionId:r.actionId, receipt:r.receipt, matter:item.id,
        proof:x.proof, fact:r.fact, packet:TM.PoliticalActions.signature(p),
        origin:TM.PoliticalActions.signature(s.g._npcActionState.politicalSources[r.actionId])});
      // 本方在位元首能见原府库／官册。本刀不推断外方知情、地方官权限或私下意见。
      if(live.ruler&&live.f.id===p.organizationId&&line(r.summary,380)&&
          !/[<>\\\u0000-\u001f]/u.test(r.summary)){
        visible.push({id:r.receipt,text:r.summary,actionId:r.actionId});
      }
    }
    if(s.book.list().length!==rows.length+reviewSchedules.length+examSettlements.length+taxChanges.length+reissued.length+civicDefers.length+faceReports.length)throw Error('有已落实账未正式核定');
    return {rows,visible,reviewSchedules,examSettlements,taxChanges,reissued,civicDefers,faceReports,publicFailures,pendingPublications,dueReviews,budgetWaiting,dismissalWaiting,collisionWaiting,unresolved:unresolved.sort((a,b)=>a-b),counts:s.docket.summary()};
  }
  function coversOrders(intake,edicts){
    const s=scopes.get(intake);
    if(!s||!s.trial)return false;
    return coversDrafts(s.g,edicts);
  }
  function coversDrafts(g,edicts){
    const orders=publicInput(g)._edictTracker;
    return Object.values(edicts||{}).every(text=>!text||typeof text==='string'&&
      orders.filter(x=>x.content===text).length===1);
  }

  // 续办只允许同一授权与同一组现时材料。日志仅加摘要；缺原凭据、无摘要能力均不自动恢复。
  function replayGuard(docket){
    const intake=byDocket.get(docket);
    if(!intake)return null;
    function current(){
      const s=scope(intake,{docket});
      if(!s)return '';
      const fresh=new Map(),proof=[];
      signals(s.g,row=>fresh.set(row.evidence.key,evidenceValue(row.evidence)),s.trial);
      for(const [id,items] of s.evidence)for(const e of items){
        const value=evidenceValue(e);
        if(fresh.get(e.key)!==value){
          // 只有本件已核过的制度实账能替换原「待回报」；不能因此重新发旧证或越过可见性。
          const done=e.edict&&s.book&&(examQuotaReceipt(s,id,s.book.of(id))||taxReceipt(s,id,s.book.of(id)));
          if(!done||done.id!==e.edict.id)return '';
        }
        proof.push([id,e.key,value]);
      }
      for(const [id,entries] of s.selected)for(const d of entries){
        const v=pendingView(docket,d.source);
        if(v&&v.proof===d.proof){proof.push([id,d.source,v.signature]);continue;}
        const r=s.book&&receipt(s,id,d,s.book.of(id));
        if(!r)return '';
        proof.push([id,d.source,d.proof,r.receipt,r.fact]);
      }
      for(const [matter,original] of s.reviewCases){
        const row=TM.Timeline.caseReviewView(s.g,original.id);
        if(row?.signature!==original.signature)return '';
        proof.push([matter,row.id,row.signature]);
      }
      for(const [matter,claim] of s.heldReissues){
        if(!R.Civic.heldReissue.trialPublic(s.g,claim))return '';
        const own=s.book?.of(matter)||[];
        if(own.length&&!heldReissueProof(s,matter,own))return '';
        proof.push([matter,claim.id,claim.minutes]);
      }
      for(const [matter,claim] of s.faceOrders){
        const rows=s.book?.of(matter)||[],live=R.OrderProgress.trialOffer(s.g,claim.source);
        if(!live||live.signed!==claim.signed)return '';
        if(rows.length?!faceOrderMemo(s,s.docket.get(matter),rows):live.signature!==claim.signature)return '';
        proof.push([matter,live.source,live.signed,live.signature]);
      }
      return JSON.stringify([s.world,s.turn,[...s.ids],proof,...[...catalog.values()].map(k=>k.read&&k.read(s.g))]);
    }
    function snapshot(){
      try{return current();}catch(_){return '';}
    }
    let captured;
    async function hash(){
      const crypto=global.crypto;
      captured=snapshot();
      if(!captured||!crypto||!crypto.subtle||typeof global.TextEncoder!=='function')return '';
      try{
        const bytes=new global.TextEncoder().encode(captured);
        const sum=await crypto.subtle.digest('SHA-256',bytes);
        return Array.from(new Uint8Array(sum),b=>b.toString(16).padStart(2,'0')).join('');
      }catch(_){return '';}
    }
    // 调模型前同步验现时证据。有日志还要防异步摘要期间原件或权限被替换。
    hash.visible=()=>{
      const now=snapshot();
      return !!now&&(captured===undefined||now===captured);
    };
    return hash;
  }
  R.Intake={create,matches,check,prepare,gap,gaps,replayGuard,reserved,partition,pendingView,hasCaseReviewOffer,caseReviewWriteGate,hasHeldReissueOffer,heldReissueWriteGate,hasFaceOrderOffer,faceOrderWriteGate,unresolvedStillMatch,trialSummary,publicFailuresStillMatch,pendingPublicationsStillMatch,dueReviewsStillMatch,civicBuildRetained,admitPublished,pendingPublishedIds,coversOrders,coversDrafts};
})(typeof window!=='undefined'?window:globalThis);
