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
        'polishVersion','_chainEffects','_governanceOrigin','_examPlacesOrigin'])||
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
        priority:Number.isFinite(x.priority)?x.priority:undefined,severity:typeof x.severity==='string'?x.severity:undefined})),
      memorials:memorials.map(x=>({id:x.id,title:x.title,content:x.content,reply:x.reply,relatedTo:x.relatedTo}))};
  }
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
      if(!publicReview(g,review,reviews))continue;
      add({kind:'review',keys:['timeline:'+review.id],from:'回案',important:true,
        evidence:{key:'timeline:'+review.id,text:'待复核'},title:review.status==='invalidated'?'原据有变，待复核':'到期待复核'});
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
  function create(previous){
    const g=global.GM, pending=g._npcActionState&&g._npcActionState.politicalPending;
    const rows=[],add=row=>rows.push(row);
    signals(g,add);
    (Array.isArray(pending)?pending:[]).forEach(p=>{
      const v=p&&R.Pending.view(p.sourceId);
      if(!v)return;
      add({title:'登记决定待核',from:'引擎',kind:'decision',keys:v.keys,important:true,
        decision:{source:p.sourceId,proof:v.proof,tool:v.tool}});
    });
    const prev=scopes.get(previous);
    if(prev&&prev.g===g&&prev.world===world(g)&&prev.turn+1===g.turn){
      const live=new Map(rows.filter(x=>x.evidence).map(x=>[x.evidence.key,x.evidence.text]));
      for(const x of prev.docket.items()){
        if(x.status!=='deferred'||x.kind==='facet'||!prev.ids.has(x.id))continue;
        const evidence=prev.evidence.get(x.id);
        if(!evidence||evidence.some(e=>live.get(e.key)!==e.text))continue;
        // 留案只是索引，不续旧写权；不以实体键给次轮另一份决定背书。
        const keys=x.keys;
        add({kind:'carry',keys,from:'留案',important:true,title:'上次留案·'+x.id,note:'尚无回奏，须重新调卷'});
      }
    }
    facets.forEach((title,i)=>add({kind:'facet',from:'面',keys:['facet:'+i],important:true,title:'必审·'+title}));
    const selected=new Map(),evidence=new Map(),collisions=new Set();
    const items=groups(rows).map(item=>{
      const id=matterId(g.turn,item);
      if(item.decisions.length)selected.set(id,item.decisions);
      if(item.evidence.length)evidence.set(id,item.evidence);
      if(item.collision)collisions.add(id);
      return {...item,id};
    });
    const docket=R.Docket.create(items),intake={docket};
    byDocket.set(docket,intake);
    scopes.set(intake,{g,turn:g.turn,world:world(g),docket,selected,evidence,collisions,ids:new Set(items.map(x=>x.id)),gaps:[]});
    return Object.freeze(intake);
  }
  function scope(intake,ctx){
    const s=scopes.get(intake);
    return s&&s.g===global.GM&&s.g.turn===s.turn&&s.world===world(s.g)&&s.docket===ctx.docket?s:null;
  }
  function matches(intake,ctx,id,source,proof){
    const s=scope(intake,ctx),items=s&&s.selected.get(id);
    return items&&!s.collisions.has(id)&&open(s.docket.get(id))&&items.some(x=>x.source===source&&x.proof===proof);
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
  function check(intake,ctx,item,done,rows){
    const s=scope(intake,ctx);
    if(!s||!s.ids.has(item.id))return '案单或回合已经变更';
    if(s.collisions.has(item.id))return '同一标的待辨，须留案';
    if(done.result!=null||typeof done.account!=='string')return '本次只按回执与经过核账';
    const items=s.selected.get(item.id);
    if(!items){
      if(s.gaps.some(x=>x.matter===item.id))return '存在未落缺口，须留案复核';
      if(item.kind!=='facet')return '此类只供调卷，不得当作已办；请留案';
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
  // 只供开发试验的最小装配。尚未接入推演方式、收工成史、叙事补录或跨档留案表。
  function prepare(previous){
    const intake=create(previous),writes=R.Writes.create({intake}),docket=intake.docket;
    scopes.get(intake).book=writes.book;
    function active(a,ctx){
      const s=scope(intake,ctx);
      return s&&s.ids.has(a.matter)&&open(docket.get(a.matter))?s:null;
    }
    const tools=[
      spec('inspectMatter','调卷：查本件材料；只展本件到期原决定的现值和编号。',['matter'],(a,ctx)=>{
        const s=active(a,ctx);
        if(!s)return reject('无此在办件');
        const evidence=s.evidence.get(a.matter),material=[];
        if(evidence){
          const live=new Map();
          signals(s.g,row=>live.set(row.evidence.key,row.evidence.text));
          if(evidence.some(e=>live.get(e.key)!==e.text))return reject('原案已变或不再公开，不能调卷');
          material.push(...evidence.map(e=>e.text));
        }
        const x=docket.activate(a.matter).item,notes=[x.note,...material];
        if(s.collisions.has(a.matter))notes.push('同一标的有多件，待辨；不能直接落。');
        else for(const d of s.selected.get(a.matter)||[]){
          const v=R.Pending.view(d.source);
          if(!v||v.proof!==d.proof){notes.push('原凭据已变，须复核。');continue;}
          const read=R.Writes.show(ctx,v.key);
          notes.push(d.tool+'（source='+d.source+'）：'+read.text);
        }
        return {ok:true,text:notes.join('\n'),matters:[x.id]};
      }),
      spec('closeMatter','逐字提交实账摘要；无事的面须说明缘由。',['matter','account'],(a,ctx)=>
        active(a,ctx)?writes.closeMatter(ctx,a.matter,{account:a.account}):reject('无此在办件'),'control'),
      spec('deferMatter','办不了的留案，写明缘由。',['matter','reason'],(a,ctx)=>{
        if(!active(a,ctx)||a.reason.length>200||writes.book.of(a.matter).length)
          return reject('无此在办件、缘由过长或已落须核账');
        docket.defer(a.matter,a.reason);
        return {ok:true,text:'尚无回奏，留案复核。',matters:[a.matter]};
      },'control')
    ];
    return {intake,docket,tools:tools.concat(writes.tools,gapTools(intake)),book:writes.book};
  }
  // 续办只允许同一授权与同一组现时材料。日志仅加摘要；缺原凭据、无摘要能力均不自动恢复。
  function replayGuard(docket){
    const intake=byDocket.get(docket);
    if(!intake)return null;
    function current(){
      const s=scope(intake,{docket});
      if(!s)return '';
      const fresh=new Map(),proof=[];
      signals(s.g,row=>fresh.set(row.evidence.key,row.evidence.text));
      for(const [id,items] of s.evidence)for(const e of items){
        if(fresh.get(e.key)!==e.text)return '';
        proof.push([id,e.key,e.text]);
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
  R.Intake={create,matches,check,prepare,gap,gaps,replayGuard};
})(typeof window!=='undefined'?window:globalThis);
