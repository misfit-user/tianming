// 试验案单：仅供隔离调用；未开放为公共过回合模式，不接管旧入口。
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
  // Official rule packs describe domain checks, never original account facts.
  const rules=Object.freeze({
    transferPublic:Object.freeze({title:'公库交割',when:'登记原拨付待核',
      text:'只核原决定的同方实体库与明确资源。分别对照两边原账、授权与到账凭据。请求、同意、在途和实付是不同状态；账没到不报完成，不把限知库数写进公开史。'}),
    fillVacancy:Object.freeze({title:'原缺实任',when:'登记原任命待核',
      text:'只核现任权责、本辖唯一实缺及原候选人。查清原职位与应办手续，不能用计划或新头衔代替入册。没有同号实任回执不能报已经任命。'}),
    settleExamPlaces:Object.freeze({title:'取士额与开科',when:'有原颁行的取士额诏',
      text:'逐字核颁行原文、署名和现额，另轮才按原诏改额。不从修志、呈议、拟稿推断已经颁行。改的是每科取士名额，不是开科、阅卷或录取。'})
  });
  function ruleOf(s,id){
    if(!s?.trial||s.collisions.has(id))return '';
    if(s.examQuotas.has(id))return 'settleExamPlaces';
    const rows=s.selected.get(id),tool=rows?.length===1?rows[0].tool:'';
    return Object.hasOwn(rules,tool)?tool:'';
  }
  function ruleCatalogue(intake){
    const s=scopes.get(intake);
    if(!s?.trial)return [];
    return [...new Set(s.docket.items().map(x=>ruleOf(s,x.id)).filter(Boolean))]
      .map(id=>({id,title:rules[id].title,when:rules[id].when}));
  }
  // A first harvest accepts controlled procedures only. No model prose,
  // names, amounts or current case documents are persisted as reusable rules.
  const practices=Object.freeze({
    transferPublic:Object.freeze({id:'confirm-both-books',title:'双库同号到账',text:'核两库同号实付。请求、授权、在途不能替代实际入账。'}),
    fillVacancy:Object.freeze({id:'confirm-seat-ledger',title:'同号官册实任',text:'以实缺、现任职权和原人选确认实任；看同号官册，不能按头衔推断。'}),
    settleExamPlaces:Object.freeze({id:'separate-quota-and-exam',title:'取士额不等于开科',text:'分开取士名额与开科、阅卷、录取；照原诏和新额核结果。'})
  });
  const nativeQuotaLesson=Object.freeze({rule:'settleExamPlaces',practice:practices.settleExamPlaces.id,
    title:practices.settleExamPlaces.title,tip:practices.settleExamPlaces.text,official:rules.settleExamPlaces.text});
  function lessonEvidence(intake,ctx){
    const s=scope(intake,ctx),q=s?.lesson;
    if(!q||s.docket.get(q.matter)?.status!=='closed'||ruleOf(s,q.matter)!==q.rule)return null;
    const rule=rules[q.rule],practice=practices[q.rule];
    const proof=s.book.of(q.matter);
    if(proof.length!==1||proof[0].tool!==q.rule||proof[0].receipt!==q.receipt)return null;
    let source;
    if(q.rule==='settleExamPlaces'){
      source=examQuotaReceipt(s,q.matter,proof)?.id;
    }else{
      const original=s.selected.get(q.matter);
      if(original?.length===1&&receipt(s,q.matter,original[0],proof))source=original[0].source;
    }
    return source?{...q,source,tip:practice.text,official:rule.text}:null;
  }
  function storedLesson(g,row){
    if(!row||row.schema!==1||row.campaign!==g._campaignId||!g._campaignId||
       !Number.isSafeInteger(row.turn)||row.turn<1||row.turn>=g.turn||
       typeof row.matter!=='string'||!row.matter.startsWith('p/'+row.turn+'/')||
       typeof row.source!=='string'||!row.source||!/^r[1-9]\d{0,9}$/.test(row.receipt)||
       !Object.hasOwn(practices,row.rule)||practices[row.rule].id!==row.practice)return false;
    if(row.rule==='settleExamPlaces'){
      return row.matter.startsWith('p/'+row.turn+'/order/')&&
        row.matter.split('/')[3]?.split('+').includes(encodeURIComponent('edictTracker:'+row.source))&&
        R.Civic?.examPlaces?.historicalReceipt?.(g,row.source,row.turn,row.matter,row.receipt)===true;
    }
    const state=g._npcActionState,p=unique(state?.politicalPending,'sourceId',row.source),actionId=row.source+':0',
      action=state?.receipts?.[JSON.stringify([actionId,'execute'])]?.result,link=p?.result?.review;
    return p?.status==='completed'&&link?.matter===row.matter&&link.receipt===row.receipt&&
      p.decision?.actions?.length===1&&p.decision.actions[0].type===(row.rule==='transferPublic'?'fiscal_policy':'office_change')&&
      action?.outcome==='completed'&&action.actionId===actionId&&action.turn===row.turn&&action.phase==='execute'&&
      action.actorId===p.actorId&&p.result.results?.length===1&&
      TM.PoliticalActions.signature(p.result.results[0])===TM.PoliticalActions.signature(action)&&
      state.politicalSources?.[actionId]?.actionId===actionId;
  }
  // Only this public, player-issued original has verified publication
  // and issuer provenance for the settings reader and receipt-bound removal.
  const playerLessonRule='settleExamPlaces';
  function playerLessonMatches(g,seat,row){
    const origin=unique(g.edicts,'id',row?.source)?._examPlacesOrigin;
    return !!seat?.ruler&&row?.rule===playerLessonRule&&row.public!==false&&disclosed(row)&&
      origin?.actor===seat.a.id&&origin?.side===seat.f.id&&storedLesson(g,row);
  }
  function playerLessonSource(g,seat){
    const practice=practices[playerLessonRule];
    const rows=array(g._refereeLessons).filter(x=>x?.practice===practice.id);
    return rows.length===1&&playerLessonMatches(g,seat,rows[0])?rows[0]:null;
  }
  function playerLessonMethods(g,seat){
    const row=playerLessonSource(g,seat),practice=practices[playerLessonRule];
    return row?[{title:practice.title,when:rules[playerLessonRule].when,method:practice.text,turn:row.turn}]:[];
  }
  function lessonCatalogue(intake){
    const s=scopes.get(intake);
    if(!s?.lessons)return [];
    return [...s.lessons].map(([rule,row])=>({id:row.practice,title:practices[rule].title,when:rules[rule].when}));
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
  // 先投影、再走旧适配器：不把问对、暗谋、流言或只有人物本人可见的原账传过去。
  function publicInput(g){
    const approved=(x,fields)=>disclosed(x)&&Object.keys(x).every(k=>['visibility','audience'].includes(k)||fields.includes(k));
    const orders=[];
    for(const t of array(g._edictTracker)){
      if(!t||!ref(t.id)||unique(g._edictTracker,'id',t.id)!==t||t.category!=='诏书'||t.status!=='pending'||
          !Number.isSafeInteger(t.turn)||t.turn<1||t.turn>g.turn||t.lastSubmittedTurn!==t.turn||
          !approved(t,['id','content','turn','category','status','assignee','feedback','progressPercent','lastSubmittedTurn',
            '_crossFactionChecked','_deliveryChecked','_deliveryStatus','_letterIds','_remoteTargets','_dispatchOrigin']))continue;
      const e=unique(g.edicts,'id',t.id),q=unique(g.qijuHistory,'_edictRef',t.id);
      if(!approved(e,['id','buildingOrderRefs','buildingBindingText','turn','time','text','status','source','style','styleLabel',
        'polishVersion','_chainEffects','_governanceOrigin','_examPlacesOrigin','_nativeDayGrantOrigin'])||
        !approved(q,['turn','time','category','content','_edictRef'])||e.status!=='promulgated'||e.source!=='polish'||
        !/^edict-\d+-\d+-[1-9]\d*$/.test(t.id)||t.id.split('-')[1]!==String(t.turn)||
        !Number.isSafeInteger(e.polishVersion)||t.id.split('-')[3]!==String(e.polishVersion)||
        !['典雅','简洁','华丽','白话'].includes(e.styleLabel)||!line(e.text,4096)||!line(e.time,80)||
        t.content!==e.text||e.turn!==t.turn||q.turn!==t.turn||q.time!==e.time||q.category!=='诏令'||
        q.content!=='【诏书·颁行天下·第'+e.polishVersion+'次润色·'+e.styleLabel+'】\n'+e.text)continue;
      orders.push({id:t.id,turn:t.turn,category:t.category,content:t.content,status:t.status});
    }
    function rows(list,fields,valid){
      return array(list).filter(x=>x&&ref(x.id)&&unique(list,'id',x.id)===x&&x.visibility==='public'&&approved(x,fields)&&valid(x));
    }
    const issues=rows(g.currentIssues,['id','title','description','status','priority','category','severity','raisedTurn'],
      x=>x.status==='pending'&&line(x.title,120)&&line(x.description,1000));
    const memorials=rows(g.memorials,['id','title','content','reply','relatedTo','turn','status'],
      x=>line(x.title,120)&&line(x.content,1000)&&line(x.reply,500)&&ref(x.relatedTo));
    return {turn:g.turn,_edictTracker:orders,
      currentIssues:issues.map(x=>({id:x.id,title:x.title,description:x.description,status:x.status,
        priority:Number.isFinite(x.priority)?x.priority:undefined,severity:line(x.severity,80)?x.severity:undefined,
        category:line(x.category,80)?x.category:undefined,raisedTurn:Number.isSafeInteger(x.raisedTurn)?x.raisedTurn:undefined})),
      memorials:memorials.map(x=>({id:x.id,title:x.title,content:x.content,reply:x.reply,relatedTo:x.relatedTo}))};
  }
  function publicReview(g,review,all){
    if(!disclosed(review)||!ref(review.id)||unique(all,'id',review.id)!==review)return null;
    const history=unique(g.timeline&&g.timeline.history,'id',review.id);
    if(!disclosed(history)||history.visibility!=='public'||
        ['day','kind','resolvedDay','title','summary'].some(k=>history[k]!==review[k])||
        !Number.isSafeInteger(review.day)||!Number.isSafeInteger(review.resolvedDay)||review.resolvedDay<review.day||
        JSON.stringify(history.source)!==JSON.stringify(review.source))return null;
    if(review.id.startsWith('case-review:')){
      const view=TM.Timeline.dueCaseReviewView(g,review,history);
      return view&&{text:'待决弹章「'+view.title+'」：原定第 '+review.day+' 日／实到第 '+review.resolvedDay+
        ' 日。原公开告状：'+view.text+'。仍待核，未处置原案。',proof:view.signature,
        due:{id:review.id,day:review.day,resolvedDay:review.resolvedDay}};
    }
    const planned=review.status==='invalidated'&&history.status==='invalidated'&&review.visibility==='public'||
      review.kind==='deadline'&&review.status==='overdue'&&history.status==='executed';
    return planned?{text:'待复核'}:null;
  }
  function sameEvidence(a,b){return !!b&&a.text===b.text&&a.proof===b.proof;}
  // 与旧 file 分开。仅明确公开、具名的信号；不写 GM.matters，不拉未颁行草稿。
  function signals(g,add){
    const input=publicInput(g);
    const candidates=TM.Matters.inspect(input,{edictDrafts:{},xinglu:''}).candidates.filter(c=>c.status==='open'&&!c.deskOnly&&!c._mergeOnly);
    const keys=new Set(candidates.map(c=>c.key));
    for(const c of candidates){
      const order=c.origin.source==='edictTracker',links=[c.key];
      if(c._relatedTo){
        const hits=['currentIssue:'+c._relatedTo,'edictTracker:'+c._relatedTo].filter(x=>keys.has(x));
        if(hits.length===1)links.push(hits[0]);
      }
      add({kind:order?'order':'signal',from:order?'令':'引擎',keys:links,title:order?'公开诏令待核':'公开事项待核',
        evidence:{key:c.key,text:c.title+'：'+c.summary},important:!!(c.must||order),score:TM.Matters.salience(c,input).total});
    }
    const reviews=TM.Timeline.listPendingReview(g);
    for(const review of reviews){
      const material=publicReview(g,review,reviews);
      if(!material)continue;
      add({kind:'review',keys:['timeline:'+review.id],from:'回案',important:true,
        evidence:{key:'timeline:'+review.id,...material},title:review.status==='invalidated'?'原据有变，待复核':'到期待复核'});
    }
  }
  // A royal client's source is never part of the public signal/progress feed.
  function councilSignal(g,offline){
    const view=offline&&global.readRefereeSongCouncilProof?.(g);
    if(!view)return null;
    const key='songCouncil:'+view.id;
    return {kind:'royalNotice',keys:[key],from:'本人原议',important:true,title:'本人已签原议待核',
      evidence:{key,text:view.text,proof:view.proof}};
  }
  function courierSignals(trial,add){
    if(!trial)return;
    for(const evidence of R.Civic?.edictTransit?.waitingTrial?.(trial)||[])
      add({kind:'courierAwait',from:'原驿',keys:[evidence.key],important:true,title:evidence.returned?'已收原回书，仍待承办回报':'官驿已送达，待原回书',evidence});
  }
  function complaintFollowUps(g,add){
    for(const row of R.Turn.publicReviewFollowUps(g)){
      const key='complaintFollowup:'+row.id;
      add({kind:'complaintFollowup',from:'原弹章',keys:[key],title:'提醒已签收，原弹章仍待决',
        evidence:{key,proof:row.proof,text:'原公开告状「'+row.title+'」：'+row.text+
          '。日序 '+row.filedDay+' 核到原提醒；提醒已签收，不重签、不处置原弹章。'}});
    }
  }
  const rulingAccount='已核本人原批，不重作处置。';
  function rulingNotices(trial,add){
    for(const row of R.Turn.playerCaseRulings(trial)){
      const key='caseRuling:'+row.id;
      add({kind:'rulingNotice',from:'原吏治簿',keys:[key],title:'真人已处置的原弹章',
        evidence:{key,caseId:row.id,proof:row.proof,text:row.text}});
    }
  }
  function freshEvidence(s){
    const sources=new Map();
    signals(s.g,row=>sources.set(row.evidence.key,row.evidence));
    if(s.offline){
      courierSignals(s.trialCtx,row=>sources.set(row.evidence.key,row.evidence));
      complaintFollowUps(s.g,row=>sources.set(row.evidence.key,row.evidence));
      rulingNotices(s.trialCtx,row=>sources.set(row.evidence.key,row.evidence));
    }
    const royal=councilSignal(s.g,s.offline);
    if(royal)sources.set(royal.evidence.key,royal.evidence);
    return sources;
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
  const carryLimit=20;
  const publicIssueProofs=g=>new Map(publicInput(g).currentIssues.map(issue=>['currentIssue:'+issue.id,JSON.stringify(issue)]));
  function plainIssue(item){
    return item?.kind==='signal'&&!item.collision&&item.keys.length===1&&item.keys[0].startsWith('currentIssue:')?
      item.keys[0]:null;
  }
  function publicCarry(g,items,proofs){
    const box=g._refereePublicCarry;
    if(box?.schema!==1||box.campaign!==g._campaignId||!g._campaignId||box.turn!==g.turn-1||
       !Array.isArray(box.cases)||box.cases.length>carryLimit)return new Map();
    const eligible=new Map(items.map(i=>[plainIssue(i),i]).filter(x=>x[0]));
    const found=new Map();
    for(const row of box.cases){
      if(!row||!eligible.has(row.key)||typeof row.proof!=='string'||proofs.get(row.key)!==row.proof||
         row.matter!==matterId(box.turn,eligible.get(row.key)))continue;
      if(box.cases.filter(x=>x?.key===row.key).length===1)found.set(row.key,row.proof);
    }
    return found;
  }
  // The player report asks about the just-confirmed turn, not any old row or
  // model's defer wording. Re-check the exact currently public source.
  function publicCarrySources(g){
    const rows=[],issues=publicInput(g).currentIssues;
    signals(g,row=>rows.push(row));
    const entries=issues.map(issue=>['currentIssue:'+issue.id,issue]);
    const retained=publicCarry(g,groups(rows),new Map(entries.map(([key,issue])=>[key,JSON.stringify(issue)])));
    return entries.filter(([key])=>retained.has(key)).map(([key,issue])=>({
      key,anchor:unique(g.currentIssues,'id',issue.id),proof:retained.get(key),description:issue.description,
      fact:Object.freeze({title:issue.title,
        raisedTurn:Number.isSafeInteger(issue.raisedTurn)&&issue.raisedTurn>=1&&issue.raisedTurn<g.turn?issue.raisedTurn:null})
    }));
  }
  function visibleCarryCount(g){
    return publicCarrySources(g).length;
  }
  function playerDocketProgress(intake,ctx){
    const s=scope(intake,ctx);
    if(!s?.offline)return null;
    // Facets are a checklist, not cases. An original pending judgment or
    // mixed/colliding matter is never part of this player-facing total.
    const publicCases=s.docket.items().filter(item=>
      ['order','signal','review','courierAwait','complaintFollowup'].includes(item.kind)&&!s.selected.has(item.id)&&!s.collisions.has(item.id)&&
      s.evidence.get(item.id)?.length);
    if(!publicCases.length)return null;
    const count=state=>publicCases.filter(item=>item.status===state).length;
    // An actually opened, single public engine original is the only named
    // focus. Never use a model title, a merged label, or fallback docket.current().
    const active=s.docket.active(),key=plainIssue(active);
    const source=key&&publicCases.some(x=>x.id===active.id)&&publicInput(s.g).currentIssues
      .find(x=>'currentIssue:'+x.id===key&&JSON.stringify(x)===s.issueProofs.get(key));
    return Object.freeze({total:publicCases.length,checked:count('closed'),deferred:count('deferred'),failed:count('failed'),
      ...(source?{activeTitle:source.title}:{})});
  }
  const publicFailureReason='no-reconciled-record';
  function publicFailureBasis(s,item){
    const key=plainIssue(item);
    if(!s.offline||!key||s.selected.has(item.id)||s.collisions.has(item.id)||
       s.evidence.get(item.id)?.length!==1||s.evidence.get(item.id)[0].key!==key)return null;
    const proof=s.issueProofs.get(key);
    return proof&&publicIssueProofs(s.g).get(key)===proof?
      {key,proof,matter:item.id,reason:publicFailureReason}:null;
  }
  function publicFailureRecord(s,item){
    const basis=item.status==='failed'&&publicFailureBasis(s,item);
    return basis&&s.publicFailed.has(item.id)&&JSON.stringify(basis)===JSON.stringify(s.publicFailed.get(item.id))&&
      !s.book.of(item.id).length?basis:null;
  }
  function publicFailuresRetained(g,turn,failures){
    if(!Array.isArray(failures)||failures.length>100)return false;
    if(!failures.length)return true;
    const rows=[];
    signals(g,row=>rows.push(row));
    const cases=new Map(groups(rows).map(x=>[plainIssue(x),x])),proofs=publicIssueProofs(g),seen=new Set();
    return failures.every(x=>{
      const group=x&&cases.get(x.key);
      if(!x?.key||!group||seen.has(x.key)||x.reason!==publicFailureReason||x.matter!==matterId(turn,group)||
         typeof x.proof!=='string'||proofs.get(x.key)!==x.proof)return false;
      seen.add(x.key);
      return true;
    });
  }
  function previousPublicFailures(g){
    return new Map((R.Turn.publicFailureRows(g,g.turn-1)||[]).map(x=>[x.key,JSON.stringify(x)]));
  }
  function carryAfter(intake,ctx){
    const s=scope(intake,ctx);
    if(!s?.offline)return null;
    const live=publicIssueProofs(s.g),cases=[];
    for(const row of s.docket.items()){
      const key=plainIssue(row),proof=s.issueProofs.get(key);
      if(!key||!proof||row.status!=='deferred'||row.id!=='p/'+s.turn+'/signal/'+encodeURIComponent(key)||
         s.evidence.get(row.id)?.length!==1||s.evidence.get(row.id)[0].key!==key||
         live.get(key)!==proof||s.selected.has(row.id)||s.collisions.has(row.id))continue;
      cases.push({key,proof,matter:row.id});
      if(cases.length===carryLimit)break;
    }
    return cases.length?{schema:1,campaign:s.g._campaignId,turn:s.turn,cases}:null;
  }
  function create(previous,trialCtx){
    const trial=trialCtx!=null;
    let offline=false,quotaNeedsAudit=false;
    if(trial){
      if(!R.Turn?.isTrial(trialCtx))throw Error('实际裁判事务未授权，不能直接开接管案单');
      const live=R.Turn.current(trialCtx);
      offline=!!live.offline;quotaNeedsAudit=offline||!!live.configured;
    }
    const g=global.GM, pending=g._npcActionState&&g._npcActionState.politicalPending;
    const rows=[],add=row=>rows.push(row);
    signals(g,add);
    const projectOffers=trial?(R.ProjectProgress?.trialOffers(g)||[]):[];
    for(const p of projectOffers)add({kind:'project',from:'引擎',keys:['projectProgress:'+p.id],title:'本方在办项目·'+p.name});
    if(offline){
      courierSignals(trialCtx,add);
      complaintFollowUps(g,add);
      rulingNotices(trialCtx,add);
    }
    const royal=councilSignal(g,offline);
    if(royal)add(royal);
    (Array.isArray(pending)?pending:[]).forEach(p=>{
      const v=p&&R.Pending.trialOwned(p)===(trial===true)&&R.Pending.view(p.sourceId);
      if(!v)return;
      add({title:'登记决定待核',from:'引擎',kind:'decision',keys:v.keys,important:true,
        decision:{source:p.sourceId,proof:v.proof,tool:v.tool}});
    });
    const prev=scopes.get(previous);
    if(prev&&prev.g===g&&prev.world===world(g)&&prev.turn+1===g.turn){
      const live=new Map(rows.filter(x=>x.evidence).map(x=>[x.evidence.key,x.evidence]));
      for(const x of prev.docket.items()){
        if(x.status!=='deferred'||x.kind==='facet'||!prev.ids.has(x.id))continue;
        const evidence=prev.evidence.get(x.id);
        if(!evidence||evidence.some(e=>!sameEvidence(e,live.get(e.key))))continue;
        // 留案只是索引，不续旧写权；不以实体键给次轮另一份决定背书。
        const keys=x.keys;
        add({kind:'carry',keys,from:'留案',important:true,title:'上次留案·'+x.id,note:'尚无回奏，须重新调卷'});
      }
    }
    facets.forEach((title,i)=>add({kind:'facet',from:'面',keys:['facet:'+i],important:true,title:'必审·'+title}));
    const selected=new Map(),evidence=new Map(),collisions=new Set(),examQuotas=new Map(),dispatches=new Map(),projects=new Map(),grouped=groups(rows);
    const projectsByKey=new Map(projectOffers.map(p=>['projectProgress:'+p.id,p]));
    const dispatchId=offline&&R.Turn.dispatchId(trialCtx);
    const issueProofs=offline?publicIssueProofs(g):new Map(),carried=offline?publicCarry(g,grouped,issueProofs):new Map();
    const failures=offline?previousPublicFailures(g):new Map(),reopened=new Map();
    const items=grouped.map(item=>{
      const id=matterId(g.turn,item);
      if(item.decisions.length)selected.set(id,item.decisions);
      if(item.evidence.length)evidence.set(id,item.evidence);
      if(trial&&item.kind==='order'&&item.keys.length===1&&item.evidence[0]?.key.startsWith('edictTracker:')){
        const no=item.evidence[0].key.slice('edictTracker:'.length),offer=R.Civic?.examPlaces?.trialView(g,no);
        if(offer&&!offer.error)examQuotas.set(id,offer);
        if(no===dispatchId&&!item.collision&&!item.decisions.length){
          const proof=R.Civic?.edictTransit?.trialView(g,no);
          if(proof)dispatches.set(id,proof);
        }
      }
      if(item.kind==='project'&&item.keys.length===1&&!item.collision){
        const p=projectsByKey.get(item.keys[0]);if(p)projects.set(id,p);
      }
      if(item.collision)collisions.add(id);
      const key=plainIssue(item),deferred=carried.has(key),failed=failures.get(key);
      if(deferred&&!failed)return {...item,id,from:'留案',title:'上期留案·'+item.title,note:'待复核原件；须重新调卷。'};
      if(failed&&!deferred){
        reopened.set(key,failed);
        return {...item,id,from:'核退',title:'上期未成·'+item.title,
          note:'上期没有可核的原账回执，也未处置；现案须另行调卷复核。'};
      }
      return {...item,id};
    });
    const docket=R.Docket.create(items),intake={docket};
    byDocket.set(docket,intake);
    scopes.set(intake,{g,turn:g.turn,world:world(g),docket,selected,evidence,collisions,examQuotas,dispatches,projects,ids:new Set(items.map(x=>x.id)),gaps:[],offline,quotaNeedsAudit,issueProofs,carried,reopened,trial,trialCtx:trial?trialCtx:null});
    return Object.freeze(intake);
  }
  function scope(intake,ctx){
    const s=scopes.get(intake);
    if(!s||s.g!==global.GM||s.g.turn!==s.turn||s.world!==world(s.g)||s.docket!==ctx.docket)return null;
    if(s.trial){try{R.Turn.current(s.trialCtx);}catch(_){return null;}}
    return s;
  }
  // 来自真实案单的已登记凭据才从普通政治队列分流。过期、串档或拒办的原凭据不猜、不偷交旧写主。
  function reserved(intake,g){
    const s=scopes.get(intake);
    if(!s||!s.trial||g!==s.g||!scope(intake,{docket:s.docket}))throw Error('非这次有效的裁判分区');
    const reservations=new Map();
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
      if(!Number.isSafeInteger(p.readyTurn)||
         p.readyTurn<=s.turn&&(!reservations.has(p.sourceId)||reservations.get(p.sourceId)!==p._reviewProof))
        throw Error('有以前登记的原决定未能安全归入本案；未交旧队列代办。有授权者可在「政 → 裁判接管待办」处置。');
    }
    return reservations;
  }
  function matches(intake,ctx,id,source,proof){
    const s=scope(intake,ctx),items=s&&s.selected.get(id);
    return items&&!s.collisions.has(id)&&open(s.docket.get(id))&&items.some(x=>x.source===source&&x.proof===proof);
  }
  function examQuotaReceipt(s,id,rows){
    const offer=s.examQuotas.get(id),entry=rows.length===1&&rows[0],proof=entry&&entry.quota;
    const api=R.Civic?.examPlaces;
    if(!offer||!proof||entry.tool!=='settleExamPlaces'||entry.field!=='keju_quota_change'||entry.matter!==id||
       !/^r[1-9]\d{0,9}$/.test(entry.receipt)||proof.id!==offer.id||proof.turn!==s.turn||
       proof.matter!==id||proof.receipt!==entry.receipt||
       entry.fact!==api?.trialFact?.(proof)||!api?.trialRetained?.(s.g,proof))return null;
    return proof;
  }
  function projectReceipt(s,id,rows){
    const offer=s.projects.get(id),entry=rows.length===1&&rows[0],proof=entry?.project;
    return offer&&proof&&entry.tool==='advancePublicProject'&&entry.field==='project_updates'&&entry.matter===id&&
      /^r[1-9]\d{0,9}$/.test(entry.receipt)&&proof.id===offer.id&&proof.turn===s.turn&&
      proof.matter===id&&proof.receipt===entry.receipt&&entry.fact===R.ProjectProgress.trialFact(proof)&&
      R.ProjectProgress.trialRetained(s.g,proof)?proof:null;
  }
  function projectAuditMaterial(s,id,claim){
    const proof=projectReceipt(s,id,s.book.of(id));
    return s.quotaNeedsAudit&&proof&&claim===R.ProjectProgress.trialFact(proof)?Object.freeze({
      receipt:proof.receipt,claim,ledger:Object.freeze({field:'在办项目进度',project:proof.name,before:proof.before,
        after:proof.after,scope:'续办；未完工、未开工、未动钱粮'})
    }):null;
  }
  function quotaAuditMaterial(s,id,claim){
    const rows=s.book.of(id),proof=examQuotaReceipt(s,id,rows),seat=R.Pending.playerSeat(s.g);
    if(!s.quotaNeedsAudit||!proof||!seat?.ruler||seat.a.id!==proof.actor||seat.f.id!==proof.side||claim!==rows[0].fact)return null;
    return Object.freeze({receipt:proof.receipt,claim,ledger:Object.freeze({
      field:'每科取士名额',before:proof.before,after:proof.after,scope:'只改下科取士额，不含开科或录取'
    })});
  }
  function receipt(s,id,x,rows){
    const state=s.g._npcActionState;
    const hits=rows.filter(r=>r.source===x.source);
    const list=state&&Array.isArray(state.politicalPending)?state.politicalPending.filter(p=>p&&p.sourceId===x.source):[];
    const p=list[0],r=hits[0],link=p&&p.result&&p.result.review;
    const saved=r&&state&&state.receipts&&state.receipts[JSON.stringify([r.actionId,'execute'])];
    const src=r&&state&&state.politicalSources&&state.politicalSources[r.actionId];
    if(hits.length!==1||list.length!==1||p.status!=='completed'||p._reviewProof!==x.proof||
        r.actionId!==x.source+':0'||!src||src.actionId!==r.actionId||r.tool!==x.tool||
        !link||link.matter!==id||link.receipt!==r.receipt||!saved||!saved.result||
        saved.result.outcome!=='completed'||saved.result.actionId!==r.actionId||
        !R.Pending.verify(p,r,saved.result))
      return null;
    return r;
  }
  const auditDisclosed=x=>disclosed(x)&&x.public!==false&&!x._private;
  function visibleDecisionAudit(s,item,tool){
    const choices=s.selected.get(item.id),x=choices?.length===1&&choices[0];
    const p=x&&unique(s.g._npcActionState?.politicalPending,'sourceId',x.source);
    const seat=R.Pending.playerSeat(s.g);
    return s.offline&&item.kind==='decision'&&!s.collisions.has(item.id)&&x?.tool===tool&&
      auditDisclosed(p)&&auditDisclosed(p.decision)&&seat?.ruler&&seat.f.id===p.organizationId?{x,p}:null;
  }
  function transferAuditMaterial(s,item,claim){
    const original=visibleDecisionAudit(s,item,'transferPublic');
    if(!original)return null;
    const {x}=original,r=receipt(s,item.id,x,s.book.of(item.id));
    if(!r||claim!==r.summary)return null;
    const live=s.g._npcActionState.receipts[JSON.stringify([r.actionId,'execute'])]?.result?.transfer;
    const debit=live?.debits?.length===1&&live.debits[0],credit=live?.credits?.length===1&&live.credits[0],n=live?.paid?.money;
    if(!debit||!credit||debit.resource!=='money'||credit.resource!=='money'||debit.accountId===credit.accountId||
       !Number.isSafeInteger(n)||n<1||debit.amount!==n||credit.amount!==n||!r.stocks?.every(Number.isFinite))return null;
    return Object.freeze({receipt:r.receipt,claim,ledger:Object.freeze({
      currency:'银',paid:n,out:Object.freeze({account:debit.accountId,amount:debit.amount,stock:r.stocks[0]}),
      in:Object.freeze({account:credit.accountId,amount:credit.amount,stock:r.stocks[1]})
    })});
  }
  function officeAuditMaterial(s,item,claim){
    const original=visibleDecisionAudit(s,item,'fillVacancy');
    if(!original)return null;
    const {x,p}=original,r=receipt(s,item.id,x,s.book.of(item.id)),a=p.decision.actions[0];
    if(!r||claim!==r.summary)return null;
    // verify() ties the sole effective holder, original vacancy and treatment
    // to the execution receipt. Do not send the person file or neighboring offices.
    const seat=TM.FactionOffices.seat(s.g,{faction:{id:p.organizationId},positionId:a.positionId});
    const pos=TM.OfficeHolderState.position(s.g,{organizationId:p.organizationId,positionId:a.positionId});
    const raw=array(pos?.pos.actualHolders);
    const target=unique(s.g.chars,'id',a.targetId);
    if(!seat.ok||!pos||seat.seat.status!=='occupied'||seat.seat.recordedCount!==1||seat.seat.holders[0]?.canPerform!==true||
        raw.length!==1||!auditDisclosed(raw[0])||raw[0].characterId!==a.targetId||raw[0].appointmentId!==r.actionId||
        !auditDisclosed(target)||!line(target.name,128))return null;
    return Object.freeze({receipt:r.receipt,claim,ledger:Object.freeze({
      office:seat.seat.dept+'·'+seat.seat.position,before:'实缺',holder:target.name,after:'已任一员'
    })});
  }
  const decisionAuditCases=[
    ['transferPublic','transfer'],['fillVacancy','office']
  ];
  function auditedMaterial(s,item,claim,kind){
    if(kind==='quota')return quotaAuditMaterial(s,item.id,claim);
    if(kind==='project')return projectAuditMaterial(s,item.id,claim);
    if(kind==='transfer')return transferAuditMaterial(s,item,claim);
    if(kind==='office')return officeAuditMaterial(s,item,claim);
    return null;
  }
  function facetProof(s,item){
    if(!s.trial||item.kind!=='facet')return [];
    const expected=item.keys.includes('facet:2')?'transferPublic':item.keys.includes('facet:4')?'fillVacancy':'';
    if(!expected)return [];
    const proof=[];
    for(const [id,items] of s.selected)for(const d of items){
      if(d.tool!==expected)continue;
      const entry=s.book&&receipt(s,id,d,s.book.of(id)), p=s.docket.get(id);
      if(!entry||!p||p.status!=='closed')return null;
      proof.push(entry.receipt);
    }
    return proof.sort((a,b)=>Number(a.slice(1))-Number(b.slice(1)));
  }
  function check(intake,ctx,item,done,rows){
    const s=scope(intake,ctx);
    if(!s||!s.ids.has(item.id))return '案单或回合已经变更';
    if(s.collisions.has(item.id))return '同一标的待辨，须留案';
    if(done.result!=null||typeof done.account!=='string')return '本次只按回执与经过核账';
    if(item.kind==='royalNotice'){
      const prior=s.evidence.get(item.id)?.[0],seen=s.councilReads?.get(item.id);
      return prior&&Number.isSafeInteger(seen)&&seen<ctx.round&&sameEvidence(prior,freshEvidence(s).get(prior.key))&&
        done.account==='已核本人原议，不重作决定。'?'':'另轮先调本人原议，再按「已核本人原议，不重作决定。」核阅，不得另选或追加效果';
    }
    if(item.kind==='rulingNotice'){
      const prior=s.evidence.get(item.id)?.[0],seen=s.rulingReads.get(item.id);
      return !rows.length&&prior&&Number.isSafeInteger(seen)&&seen<ctx.round&&
        sameEvidence(prior,freshEvidence(s).get(prior.key))&&done.account===rulingAccount?'':
        '另轮先调本人原批，再用「'+rulingAccount+'」核阅；不得重作处置';
    }
    if(s.projects.has(item.id)&&rows.length){
      const proof=projectReceipt(s,item.id,rows);
      return proof&&done.account===R.ProjectProgress.trialFact(proof)?'':'按在办项目原实数核账，不报完工或拨款';
    }
    if(s.examQuotas.has(item.id)&&rows.length){
      const proof=examQuotaReceipt(s,item.id,rows);
      return proof&&done.account===R.Civic.examPlaces.trialFact(proof)?'':'请按本件原制度回执核账，不报已开科或录取';
    }
    const items=s.selected.get(item.id);
    if(!items){
      if(s.gaps.some(x=>x.matter===item.id))return '存在未落缺口，须留案复核';
      if(item.kind!=='facet')return '此类只供调卷，不得当作已办；请留案';
      const face=facetProof(s,item);
      if(!face)return '此面有登记原决定尚未结，先办理并结实账';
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
  function reviewEvidence(s,item){
    const material=s.evidence.get(item.id);
    return s.offline&&item.kind==='review'&&!s.selected.has(item.id)&&!s.collisions.has(item.id)&&
      item.keys.length===1&&material?.length===1&&material[0].due?material[0]:null;
  }
  function signedCouncilProof(intake,ctx){
    const s=scope(intake,ctx);
    const item=s?.docket.items().find(x=>x.kind==='royalNotice'&&x.status==='closed');
    return item?s.evidence.get(item.id)[0].proof:null;
  }
  function signedCaseRulings(intake,ctx){
    const s=scope(intake,ctx);
    return !s?.offline?[]:s.docket.items().filter(row=>row.kind==='rulingNotice'&&row.status==='closed').map(row=>{
      const e=s.evidence.get(row.id)[0];
      return {id:e.caseId,proof:e.proof};
    });
  }
  function closeReviewReads(intake,ctx){
    const s=scope(intake,ctx);
    if(!s?.offline)return null;
    return TM.Timeline.acknowledgeCaseReviews(s.g,[...s.acknowledged.values()]);
  }
  function reviewedDispatch(intake,ctx){
    const s=scope(intake,ctx),read=s?.acknowledgedDispatch;
    if(!s?.offline||!read||s.docket.get(read.matter)?.status!=='deferred')return null;
    return read.offer;
  }
  // 共用最小装配。trial 只从真实事务的封闭试验调用；纳入的提醒签收不授予处置权。
  function prepare(previous,trialCtx,reviewOriginal){
    const intake=create(previous,trialCtx),writes=R.Writes.create({intake}),docket=intake.docket;
    const s=scopes.get(intake),trial=s.trialCtx;
    s.book=writes.book;
    s.reviewed=new Map();
    s.dispatchReads=new Map();
    s.projectReads=new Map();
    s.councilReads=new Map();
    s.rulingReads=new Map();
    s.acknowledged=new Map();
    s.publicReads=new Map();
    s.publicAttempts=new Map();
    s.publicFailed=new Map();
    s.originalAudits=new Map();
    s.originalAuditRounds=new Map();
    s.exhaustedOriginalAudits=new Set();
    s.decisionAudits=new Map();
    for(const item of docket.items())for(const [tool,kind] of decisionAuditCases){
      if(visibleDecisionAudit(s,item,tool))s.decisionAudits.set(item.id,kind);
    }
    function active(a,ctx){
      const s=scope(intake,ctx);
      return s&&s.ids.has(a.matter)&&open(docket.get(a.matter))?s:null;
    }
    async function closeAudited(s,item,a,ctx,kind){
      const materialOf=()=>auditedMaterial(s,item,a.account,kind);
      const material=materialOf();
      // Wrong accounts/invalid engine proofs are still returned by the
      // native deterministic check without asking a verifier.
      if(!material){
        const done={account:a.account};
        return check(intake,ctx,item,done,s.book.of(item.id))?writes.closeMatter(ctx,item.id,done):
          reject('本件原账未能独立确认，不得暂结');
      }
      if(typeof reviewOriginal!=='function')return reject('本次原实账独立核账未装载');
      if(s.originalAuditRounds.get(item.id)===ctx.round)return reject('本轮本件已送独立核账，请先看核退回执');
      s.originalAuditRounds.set(item.id,ctx.round);
      const same=()=>active(a,ctx)===s&&JSON.stringify(materialOf())===JSON.stringify(material);
      const confirmed=await reviewOriginal(kind,material,same);
      if(!same())return reject('原实账回执或核账范围已变，本次核账不落');
      if(!confirmed){
        const back=docket.ret(item.id,'独立核账未确认本件原回执和经过');
        if(back.ok&&back.failed)s.exhaustedOriginalAudits.add(item.id);
        return reject(back.failed?'独立核账退回仍未通过；本件不得封盘。':'独立核账未确认本件原回执和经过，请重新核对。');
      }
      const result=writes.closeMatter(ctx,item.id,{account:a.account});
      if(result.ok)s.originalAudits.set(item.id,JSON.stringify(material));
      return result;
    }
    const tools=[
      spec('inspectMatter','调卷：查本件有据可核的原件；公开到期复核只读原录事与日期，不做原案处置。',['matter'],(a,ctx)=>{
        const s=active(a,ctx);
        if(!s)return reject('无此在办件');
        const evidence=s.evidence.get(a.matter),material=[];
        if(evidence){
          const live=freshEvidence(s);
          if(evidence.some(e=>!sameEvidence(e,live.get(e.key))))return reject('原案已变或不再公开，不能调卷');
          material.push(...evidence.map(e=>e.text));
        }
        const x=docket.activate(a.matter).item,notes=[x.note,...material];
        if(publicFailureBasis(s,x)){
          s.publicReads.set(x.id,ctx.round);
          notes.push('无本件写主，只能留案；如逐轮退回仍不合，标未成，不认经过。');
        }
        if(x.kind==='royalNotice'){
          s.councilReads.set(x.id,ctx.round);
          notes.push('另轮可用「已核本人原议，不重作决定。」核阅签收；不可变更任何原选项。');
        }
        if(x.kind==='rulingNotice'){
          s.rulingReads.set(x.id,ctx.round);
          notes.push('另轮可用「'+rulingAccount+'」核阅；没有新的处置写口。');
        }
        if(reviewEvidence(s,x)){
          s.reviewed.set(x.id,ctx.round);
          notes.push('另轮可用 acknowledgeDueReview 签收这条到期提醒；原案仍由吏治审理。');
        }
        const offer=s.examQuotas.get(a.matter);
        if(offer){
          const live=R.Civic.examPlaces.trialView(s.g,offer.id);
          if(live.proof!==offer.proof)return reject('取士原诏或现额已变，不能调卷');
          ctx.seen.saw('examQuota:'+offer.id,offer.text,undefined,offer.proof);
          notes.push('原颁行：'+offer.text+'。另轮方可用 settleExamPlaces；本件只办名额。');
        }
        const project=s.projects.get(x.id);
        if(project){
          if(R.ProjectProgress.trialView(s.g,project.id)?.proof!==project.proof)
            return reject('本方在办项目的原册或实数已变，不能调卷');
          s.projectReads.set(x.id,ctx.round);
          notes.push(project.text+' 另轮可用 advancePublicProject；未完工、不动钱粮。');
        }
        const dispatch=s.dispatches.get(x.id);
        if(dispatch){
          if(R.Civic.edictTransit.trialView(s.g,dispatch.id)?.proof!==dispatch.proof)
            return reject('交驿原据已变，不能调卷');
          s.dispatchReads.set(x.id,ctx.round);
          notes.push(dispatch.text+' 另轮可用 reportEdictInTransit 留原在途回报；不报送达、承办或办成。');
        }
        if(x.kind==='courierAwait')notes.push(evidence?.some(e=>e.returned)?
          '原回书只报收讫；仍待真实承办回报，不能改实账、办结或追加回执。':
          '此件只留案待真实回书，不能代签收、执行、办结或追加回执。');
        const face=facetProof(s,x);
        if(!face)notes.push('此面有登记决定须先办理并结实账。');
        else if(face.length)notes.push('本面以实账为准：'+face.join('、'));
        if(s.collisions.has(a.matter))notes.push('同一标的有多件，待辨；不能直接落。');
        else for(const d of s.selected.get(a.matter)||[]){
          const v=R.Pending.view(d.source);
          if(!v||v.proof!==d.proof){notes.push('原凭据已变，须复核。');continue;}
          const read=R.Writes.show(ctx,v.key);
          notes.push(d.tool+'（source='+d.source+'）：'+read.text);
        }
        return {ok:true,text:notes.join('\n'),matters:[x.id]};
      }),
      spec('closeMatter','逐字提交实账摘要；无事的面须说明缘由。',['matter','account'],(a,ctx)=>{
        const s=active(a,ctx),item=s&&docket.get(a.matter);
        if(!item)return reject('无此在办件');
        if(s.book.of(item.id).length){
          if(s.quotaNeedsAudit&&s.examQuotas.has(item.id))return closeAudited(s,item,a,ctx,'quota');
          if(s.quotaNeedsAudit&&s.projects.has(item.id))return closeAudited(s,item,a,ctx,'project');
          const kind=s.offline&&s.decisionAudits.get(item.id);
          if(kind)return closeAudited(s,item,a,ctx,kind);
        }
        const basis=publicFailureBasis(s,item);
        if(!basis)return writes.closeMatter(ctx,a.matter,{account:a.account});
        const read=s.publicReads.get(item.id);
        if(docket.active()?.id!==item.id||!Number.isSafeInteger(read)||read>=ctx.round)
          return reject('须先另轮调阅本件原公开卷，未送结案核');
        if(s.publicAttempts.get(item.id)===ctx.round)return reject('本轮此案已送结案核，须先看回执');
        s.publicAttempts.set(item.id,ctx.round);
        const reply=writes.closeMatter(ctx,item.id,{account:a.account});
        const after=docket.get(item.id);
        if(!reply.ok&&after?.status==='failed'&&after.by==='check'&&after.returns===docket.limits.returns&&
           !s.book.of(item.id).length)s.publicFailed.set(item.id,basis);
        return reply;
      },'control'),
      spec('deferMatter','办不了的留案，写明缘由。',['matter','reason'],(a,ctx)=>{
        if(!active(a,ctx)||a.reason.length>200||writes.book.of(a.matter).length)
          return reject('无此在办件、缘由过长或已落须核账');
        docket.defer(a.matter,a.reason);
        return {ok:true,text:'尚无回奏，留案复核。',matters:[a.matter]};
      },'control')
    ];
    if(s.projects.size)tools.push(spec('advancePublicProject',
      '本件调过原在办项目后，只续推一次。degree 只收轻、中、重、极；不完工、不开工、不拨款。',
      ['matter','project','degree','reason'],(a,ctx)=>{
        const s=active(a,ctx),offer=s?.projects.get(a.matter),seen=s?.projectReads.get(a.matter);
        if(!offer||offer.id!==a.project||s.docket.active()?.id!==a.matter||!Number.isSafeInteger(seen)||seen>=ctx.round||
           !/^r[1-9]\d{0,9}$/.test(ctx.receiptId)||s.book.of(a.matter).length)
          return reject('只许可另轮续办这本已调本方原册一次');
        const result=R.ProjectProgress.trialApply(s.trialCtx,offer,a.degree,a.reason,a.matter,ctx.receiptId);
        if(!result.ok)return reject(result.reason||'原册未落实，不报完工');
        const fact=R.ProjectProgress.trialFact(result.proof);
        s.book.add({matter:a.matter,tool:'advancePublicProject',field:'project_updates',receipt:ctx.receiptId,project:result.proof,fact});
        return {ok:true,changed:true,text:fact+' 按此核账。',matters:[a.matter]};
      },'runtime-write'));
    if(s.dispatches.size)tools.push(spec('reportEdictInTransit',
      '按已调阅的本期原件记录此诏仍在途，仍留原案待回；不代填送达、进度或结果。',['matter'],(a,ctx)=>{
        const s=active(a,ctx),offer=s?.dispatches.get(a.matter),seen=s?.dispatchReads.get(a.matter);
        if(!offer||s.acknowledgedDispatch||docket.active()?.id!==a.matter||!Number.isSafeInteger(seen)||seen>=ctx.round)
          return reject('须另轮先调阅本期同号交驿原件');
        if(R.Civic.edictTransit.trialView(s.g,offer.id)?.proof!==offer.proof||writes.book.of(a.matter).length||
          !docket.defer(a.matter,'已调本期交驿实据，尚未送达和执行。').ok)return reject('交驿原据有变，未记回报');
        s.acknowledgedDispatch={matter:a.matter,offer};
        return {ok:true,text:'拟记本期在途回报，待存档确认。未送达、未执行，原案留待交查。',matters:[a.matter]};
      },'control'));
    if(ruleCatalogue(intake).length)tools.push(spec('readRulePack','取本案的官方规矩正文；只读，不代替调原卷或写前查看。',['matter','rule'],(a,ctx)=>{
      const s=active(a,ctx);
      if(!s||ruleOf(s,a.matter)!==a.rule)return reject('规矩包不适用此在办原案');
      const r=rules[a.rule];
      return {ok:true,text:r.title+'：'+r.text,matters:[a.matter]};
    }));
    if(docket.items().some(x=>reviewEvidence(s,x)))tools.push(spec('acknowledgeDueReview',
      '签收已经调阅的到期弹章复核提醒，须另轮用本案编号；确认入档才移出此提醒，不审结、撤销或处理原弹章。',
      ['matter'],(a,ctx)=>{
        const live=active(a,ctx),item=live&&docket.active(),seen=live?.reviewed.get(a.matter);
        const e=item?.id===a.matter&&reviewEvidence(live,item);
        if(!e||!Number.isSafeInteger(seen)||seen>=ctx.round||!/^r[1-9]\d{0,9}$/.test(ctx.receiptId))
          return reject('须另轮先调阅本件公开到期回案');
        const fresh=new Map();
        signals(live.g,row=>fresh.set(row.evidence.key,row.evidence));
        if(!sameEvidence(e,fresh.get(e.key)))return reject('原到期回案已变，未签收');
        if(live.book.of(a.matter).length||!docket.defer(a.matter,'已核阅到期提醒；原弹章仍待决。').ok)
          return reject('这件回案不再待签收');
        live.acknowledged.set(a.matter,{...e.due,signature:e.proof,matter:a.matter,receipt:ctx.receiptId});
        return {ok:true,text:'本期拟签收此提醒，待存档确认。原弹章仍待决，未作处置。',matters:[a.matter]};
      },'control'));
    if(trial&&R.Turn.current(trial).offline&&ruleCatalogue(intake).length){
      const applicable=new Set(ruleCatalogue(intake).map(r=>r.id)),rows=array(s.g._refereeLessons);
      s.lessons=new Map();
      for(const rule of applicable){
        const hits=rows.filter(x=>x?.practice===practices[rule].id);
        if(hits.length===1&&storedLesson(s.g,hits[0]))s.lessons.set(rule,clone(hits[0]));
      }
      if(s.lessons.size)tools.push(spec('readLesson','按本期同类原案展开已核心得；仅经验，不代替官方规矩、调卷或查看原账。',['matter','practice'],(a,ctx)=>{
        const live=active(a,ctx),rule=ruleOf(live,a.matter),saved=live?.lessons.get(rule);
        const hits=saved&&array(live.g._refereeLessons).filter(x=>x?.practice===saved.practice);
        if(!saved||a.practice!==saved.practice||hits.length!==1||JSON.stringify(hits[0])!==JSON.stringify(saved)||
           !storedLesson(live.g,hits[0]))return reject('本案无匹配的已核心得');
        const p=practices[rule];
        return {ok:true,text:'心得（仅经验）：'+p.title+'。'+p.text,matters:[a.matter]};
      }));
      if(R.LessonLimit.room(s.g))tools.push(spec('offerLesson','收工时用已结案真实回执提一条心得。practice 只可按相应规则选：'+
        Object.keys(practices).map(k=>k+'='+practices[k].id).join('；')+'。只提请独立核对，不写世界。',['matter','rule','receipt','practice'],(a,ctx)=>{
        const s=scope(intake,ctx);
        if(!s||!R.LessonLimit.room(s.g)||s.lesson||!s.docket.items().every(x=>x.status==='closed'||x.status==='deferred'||publicFailureRecord(s,x))||!/^r[1-9]\d{0,9}$/.test(a.receipt)||
           ruleOf(s,a.matter)!==a.rule||practices[a.rule]?.id!==a.practice)return reject('仅收收工后同案已核实账的一条规定心得');
        s.lesson={...a};
        if(!lessonEvidence(intake,ctx)){s.lesson=null;return reject('原案未有匹配实账回执');}
        return {ok:true,text:'已提请另核；这不是已收录的心得。',matters:[a.matter]};
      },'control'));
    }
    if(scopes.get(intake).examQuotas.size)tools.push(spec('settleExamPlaces','只落实本件原诏的每科取士名额；另轮先逐字读原诏，参数不收名额、任命或开科。',
      ['matter','source'],(a,ctx)=>{
        const s=active(a,ctx),offer=s?.examQuotas.get(a.matter);
        if(!offer||offer.id!==a.source)return reject('不是本案可落实的原诏号');
        if(s.book.of(a.matter).length)return reject('本案原账已落，不可重办');
        if(s.docket.active()?.id!==a.matter)return reject('请先调卷阅读本案原颁行诏');
        const seen=ctx.seen.get('examQuota:'+a.source),api=R.Civic.examPlaces;
        if(!seen?.valid||seen.fact!==offer.proof)return reject('另轮先读本案原颁行诏及取士现额');
        const current=api.trialView(s.g,offer.id);
        if(current.proof!==offer.proof||!/^r[1-9]\d{0,9}$/.test(ctx.receiptId))return reject('取士原诏、现额或承办凭据已变，未改');
        const result=api.trialApply(s.trialCtx,offer.id,offer.proof,a.matter,ctx.receiptId);
        if(!result.ok)return reject(result.reason||'取士制度没有形成可核回执，原案待办');
        const quota=result.proof,fact=api.trialFact(quota);
        s.book.add({matter:a.matter,tool:'settleExamPlaces',field:'keju_quota_change',receipt:ctx.receiptId,quota,fact});
        return {ok:true,changed:true,text:fact+' 核账请用该原句，不报开考或录取。',matters:[a.matter]};
      },'runtime-write'));
    return {intake,docket,tools:tools.concat(writes.tools,gapTools(intake)),book:writes.book};
  }
  function exhaustedOriginalAudit(intake,ctx){
    const s=scope(intake,ctx);
    return !!s?.quotaNeedsAudit&&[...s.exhaustedOriginalAudits].some(id=>s.docket.get(id)?.status==='failed');
  }
  function trialSummary(intake,ctx){
    const s=scope(intake,ctx), live=s&&R.Pending.playerSeat(s.g);
    if(!s||!s.trial||!live)
      throw Error('不能核定这次推演的现任在局视角');
    const rows=[], visible=[], examSettlements=[], projectSettlements=[], publicFailures=[], items=s.docket.items();
    for(const item of items){
      const decisions=s.selected.get(item.id);
      if(item.kind==='facet'){
        const proof=facetProof(s,item);
        if(item.status!=='closed'||!proof)throw Error('必审面尚无可核结论，本回合未提交');
        continue;
      }
      if(s.projects.has(item.id)&&s.book.of(item.id).length){
        const p=projectReceipt(s,item.id,s.book.of(item.id)),audit=s.quotaNeedsAudit&&projectAuditMaterial(s,item.id,item.account);
        if(!p||item.status!=='closed'||s.quotaNeedsAudit&&(!audit||s.originalAudits.get(item.id)!==JSON.stringify(audit)))
          throw Error('项目进度暂落但本件原实数未另行核账，不得封盘');
        const actual={receipt:p.receipt,actionId:p.id+':project-progress',proof:p};
        projectSettlements.push(actual);
        if(live.ruler&&live.f.id===p.side)visible.push({id:p.receipt,actionId:actual.actionId,text:R.ProjectProgress.trialFact(p)});
        continue;
      }
      if(s.examQuotas.has(item.id)&&s.book.of(item.id).length){
        const book=s.book.of(item.id),p=examQuotaReceipt(s,item.id,book);
        const audit=s.quotaNeedsAudit&&quotaAuditMaterial(s,item.id,item.account);
        if(!p||item.status!=='closed'||s.quotaNeedsAudit&&(!audit||s.originalAudits.get(item.id)!==JSON.stringify(audit)))
          throw Error('取士名额暂落，但本案尚无同号独立核账确认');
        const actual={receipt:book[0].receipt,actionId:p.id+':exam-places',proof:p};
        examSettlements.push(actual);
        if(live.ruler&&live.f.id===p.side)visible.push({id:actual.receipt,actionId:actual.actionId,text:book[0].fact});
        continue;
      }
      if(item.kind==='royalNotice'&&item.status==='closed'){
        if(item.account!=='已核本人原议，不重作决定。'||!s.councilReads.has(item.id)||s.book.of(item.id).length)
          throw Error('本人原议仅可核读，不得另作处置');
        continue;
      }
      if(item.kind==='rulingNotice'&&item.status==='closed'){
        const e=s.evidence.get(item.id)?.[0];
        if(item.account!==rulingAccount||!s.rulingReads.has(item.id)||s.book.of(item.id).length||
           !e||!sameEvidence(e,freshEvidence(s).get(e.key)))throw Error('本人原批只能按原录事核阅，不能追加处置');
        continue;
      }
      if(!decisions){
        const basis=publicFailureRecord(s,item);
        if(basis)publicFailures.push(basis);
        else if(item.status!=='deferred')throw Error('无写主件不能宣布办成，只能留案或按原核退标准记未成');
        continue;
      }
      if(item.status!=='closed'||decisions.length!==1)throw Error('登记原决定未完成核账，不能交旧队列或带入史记');
      const x=decisions[0],r=receipt(s,item.id,x,s.book.of(item.id));
      if(!r)throw Error('原行动号或实账没有核齐');
      const kind=s.decisionAudits.get(item.id);
      if(kind){
        const audit=auditedMaterial(s,item,item.account,kind);
        if(!audit||s.originalAudits.get(item.id)!==JSON.stringify(audit))
          throw Error('原决定暂落实账，但本案尚无同号独立核账确认');
      }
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
    if(s.book.list().length!==rows.length+examSettlements.length+projectSettlements.length)throw Error('有已落实账未正式结案');
    return {rows,visible,examSettlements,projectSettlements,publicFailures,counts:s.docket.summary()};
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
      const fresh=freshEvidence(s),proof=[];
      if(s.carried.size){
        const issues=publicIssueProofs(s.g);
        if([...s.carried].some(([id,prior])=>issues.get(id)!==prior))return '';
      }
      if(s.reopened.size){
        const live=previousPublicFailures(s.g);
        if([...s.reopened].some(([id,prior])=>live.get(id)!==prior))return '';
      }
      for(const [id,items] of s.evidence)for(const e of items){
        if(!sameEvidence(e,fresh.get(e.key))){
          const p=s.book&&examQuotaReceipt(s,id,s.book.of(id));
          if(!p||e.key!=='edictTracker:'+p.id)return '';
        }
        proof.push(e.proof===undefined?[id,e.key,e.text]:[id,e.key,e.text,e.proof]);
      }
      for(const [id,offer] of s.projects){
        const live=R.ProjectProgress.trialView(s.g,offer.id);
        if(live?.proof===offer.proof){proof.push([id,offer.proof]);continue;}
        const p=s.book&&projectReceipt(s,id,s.book.of(id));
        if(!p)return '';
        proof.push([id,offer.proof,p.saved,p.receipt]);
      }
      for(const [id,entries] of s.selected)for(const d of entries){
        const v=R.Pending.view(d.source);
        if(v&&v.proof===d.proof){proof.push([id,d.source,v.signature]);continue;}
        const r=s.book&&receipt(s,id,d,s.book.of(id));
        if(!r)return '';
        proof.push([id,d.source,d.proof,r.receipt,r.fact]);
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
  function dayHasSignals(g,selectedReview,selectedOrder){
    let found=false;
    signals(g,row=>{
      if(selectedReview&&row.kind==='review'&&row.evidence.key==='timeline:'+selectedReview||
         selectedOrder&&row.kind==='order'&&row.evidence.key==='edictTracker:'+selectedOrder)return;
      found=true;
    });
    return found;
  }
  R.Intake={create,dayHasSignals,dayFacets:Object.freeze(facets.slice()),matches,check,prepare,ruleCatalogue,lessonCatalogue,lessonEvidence,nativeQuotaLesson,playerLessonMethods,playerLessonSource,playerLessonMatches,carryAfter,signedCouncilProof,signedCaseRulings,closeReviewReads,reviewedDispatch,visibleCarryCount,publicCarrySources,publicFailuresRetained,playerDocketProgress,gap,gaps,replayGuard,reserved,exhaustedOriginalAudit,trialSummary,coversOrders,coversDrafts};
})(typeof window!=='undefined'?window:globalThis);
