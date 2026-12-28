// 同一结算批次只选一次。计算时只读，正式动作仍由在任者和原领域核验。
// 不持有 GM 或人物引用跨过一次提交。读档、失败回滚都可能替换嵌套对象。
(function(root){
  'use strict';
  const TM=root.TM=root.TM||{};
  const list=x=>Array.isArray(x)?x:[];
  const finite=(x,fallback=0)=>x==null||x===''||!Number.isFinite(Number(x))?fallback:Number(x);
  const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,finite(x)));
  const cmp=(a,b)=>String(a)<String(b)?-1:String(a)>String(b)?1:0;
  const key=(...parts)=>JSON.stringify(parts);
  const enabled=()=>root.P?.conf?.localStrategyEnabled!==false;
  const types=['LocalArmyAI','LocalCivilAI','LocalDiplomacyAI'];
  const busy=new WeakSet();
  function known(x){
    // 官方人物的 secret 是私人经历文本。只查对象的显隐标记，绝不以秘闻内容推断角色。
    return !!x&&!x.hidden&&!x._hidden&&!x.isHidden&&x.secret!==true&&!['hidden','secret','private'].includes(x.visibility);
  }
  function available(ch,g){
    return !!(ch?.id&&known(ch)&&TM.PoliticalActions.live(ch)&&!ch.captured&&!ch._captured&&!ch._exiled&&!ch._mourning&&
      !TM.PoliticalActions.controlled(ch,g)&&!TM.NPC?.ActionLedger?.isCurrentPlayer?.(ch,g));
  }
  function profile(){
    const d=String(root.P?.conf?.difficulty||'普通');
    if(/^(简单|轻松|叙事|narrative|easy)$/.test(d))return {depth:1,alternatives:3,perOrg:1,limit:6};
    if(/^(困难|极难|硬核|地狱|hard|hardcore)$/.test(d))return {depth:3,alternatives:9,perOrg:2,limit:16};
    return {depth:2,alternatives:6,perOrg:2,limit:10};
  }
  function owner(g,f){
    const p=g.playerInfo||{},start=g.startContext||{};
    const current=TM.PoliticalActions?.currentCharacter?.(g);
    const resolve=(id,name)=>{
      const rows=list(g.facs);
      const clean=v=>String(v??'').trim();
      const ref=clean(id)||clean(name);
      const ids=ref?rows.filter(x=>x&&clean(x.id)===ref):[];
      const matches=ids.length||clean(id)?ids:ref?rows.filter(x=>x&&clean(x.name)===ref):[];
      return matches.length===1&&matches[0]===f;
    };
    // 明确离籍不是缺失，不能再套用旧势力镜像。
    if(current&&(Object.hasOwn(current,'factionId')||Object.hasOwn(current,'faction')))return resolve(current.factionId,current.faction);
    if(Object.hasOwn(p,'factionId')||Object.hasOwn(p,'factionName'))return resolve(p.factionId,p.factionName);
    const marked=list(g.facs).filter(x=>x?.isPlayer);
    if(marked.length)return marked.length===1&&marked[0]===f;
    if(g.playerFactionId||g.playerFactionName||g.playerFaction)return resolve(g.playerFactionId,g.playerFactionName||g.playerFaction);
    if(start.playerFactionId)return resolve(start.playerFactionId,'');
    return false;
  }
  function today(g){
    return TM.SimTime?.now?TM.SimTime.now(g):finite(g.turn);
  }
  function period(g){return g.clock?.enabled?'d'+Math.floor(today(g)):'t'+finite(g.turn);}
  function compatible(g){
    const st=g?._npcActionState?.localStrategy;
    return st==null||st.version===1&&Number.isSafeInteger(st.revision)&&st.revision>=0&&
      [st.active,st.recent,st.experience].every(rows=>Array.isArray(rows)&&rows.every(r=>r&&typeof r==='object'))&&
      st.active.every(r=>r.orgId&&r.actorId&&r.actionId&&r.track&&r.basis);
  }
  function record(g){
    const ledger=TM.NPC.ActionLedger.state(g);
    if(!ledger.localStrategy)ledger.localStrategy={version:1,active:[],recent:[],experience:[],lastPeriod:'',revision:0};
    const st=ledger.localStrategy;
    return st;
  }
  // 各领域先将后果折成同一刻度，等待的增益是零。高难度多算反应，不改资源或胜负。
  function utility(o,depth,experience){
    if(o.blocked||!Number.isFinite(o.gain))return -Infinity;
    const certain=clamp(o.confidence??1,0,1);
    const direct=(o.gain+finite(o.avoided))*certain+finite(o.urgency)+finite(o.commitment)
      -finite(o.cost)-finite(o.risk)-finite(o.delay);
    const next=depth>1 ? .55*finite(o.likely) : 0;
    const danger=depth>2 ? .35*Math.min(0,finite(o.worst)) : 0;
    return Math.round((direct+next+danger+clamp(experience,-8,8))*100)/100;
  }
  function rank(options,depth=profile().depth){
    return list(options).map(o=>({...o,score:utility(o,depth,o.experience)}))
      .sort((a,b)=>b.score-a.score||cmp(a.id,b.id));
  }
  function disjoint(a,b){return !a.locks.some(lock=>b.locks.includes(lock));}
  // 每方至多两项。枚举候选对，避免一项高分但占用多人/多军的任务挤掉两个更重要的任务。
  function allocate(options,settings=profile()){
    const groups=new Map(),selected=[],used=new Set();
    for(const o of rank(options,settings.depth)){
      if(!(o.score>0)||!o.id||!o.orgId||!o.actorId)continue;
      if(!groups.has(o.orgId))groups.set(o.orgId,[]);
      const rows=groups.get(o.orgId);
      if(rows.length<settings.alternatives)rows.push({...o,locks:[key('actor',o.actorId),...list(o.locks)]});
    }
    const queues=[...groups.values()].sort((a,b)=>b[0].score-a[0].score||cmp(a[0].id,b[0].id));
    for(const rows of queues){
      const viable=rows.filter(o=>!o.locks.some(k=>used.has(k)));
      if(!viable.length)continue;
      let best=[viable[0]],value=viable[0].score;
      if(settings.perOrg>1&&selected.length+1<settings.limit){
        for(let i=0;i<viable.length;i++)for(let j=i+1;j<viable.length;j++){
          const a=viable[i],b=viable[j];
          if(a.score+b.score>value&&disjoint(a,b)){best=[a,b];value=a.score+b.score;}
        }
      }
      for(const o of best){selected.push(o);o.locks.forEach(k=>used.add(k));}
      if(selected.length>=settings.limit)break;
    }
    return selected;
  }
  // 在公共战况、自己部队和本方财力上选择一项要紧的方向。
  // 一段时间内保留原来的取向，但真遇到断粮、围城、停战等事实变化可以立即改弦更张。
  function priorities(g,factions,wars,memory,day,cfg){
    const plans=[];
    for(const f of factions){
      const prior=list(memory.priorities).find(v=>v.orgId===f.id),foes=wars.get(f.id)||[];
      const own=list(g.armies).filter(a=>known(a)&&!a.destroyed&&!a.disbanded&&!a.dispersed&&a.soldiers>0&&
        (a.factionId?a.factionId===f.id:a.faction===f.name));
      const depleted=own.filter(a=>finite(a.payArrearsMonths)>1||finite(a.morale,65)<40||
        (finite(a.supply,65)<30||finite(a.supplyRatio,1)<.3)).length;
      const weakness=own.length?depleted/own.length:0;
      const troops=own.reduce((n,a)=>n+finite(a.soldiers),0);
      const pay=own.reduce((n,a)=>n+finite(a.monthlyMoneyPayPerSoldier)*finite(a.soldiers),0);
      const tight=f._fiscalCrisis||f.treasury?.money!=null&&pay>0&&finite(f.treasury.money)<pay;
      const underAttack=list((g.mapData||g.map)?.regions).some(r=>known(r)&&
        [f.id,f.name].includes(r.currentOwner||r.owner)&&r.underSiege);
      const pressure=foes.length,atWar=pressure>0;
      const leader=list(g.chars).find(ch=>known(ch)&&ch.id&&f.leaderId===ch.id&&ch.alive!==false);
      const drive=clamp(leader?.ambition??50,0,100);
      const options=[
        {id:'govern',gain:atWar?10:38,reason:'整顿政务，积蓄后力'},
        {id:'restore',gain:(tight?50:4)+weakness*50,likely:weakness*25,reason:'先整补兵粮与积欠'},
        {id:'protect',gain:(underAttack?100:0)+(atWar?34:6)+Math.min(24,pressure*7),reason:'先保要地与退路'},
        {id:'settle',gain:atWar?18+weakness*30+Math.max(0,pressure-1)*26+(tight?30:0):0,reason:'减少交战方向，争取休整'},
        {id:'advance',gain:atWar&&troops>0?40+drive*.25:0,cost:weakness*60+(tight?35:0)+Math.max(0,pressure-1)*18,
          likely:own.length>=2?8:-12,worst:own.length<3?-26:-4,reason:'保留守军后争取主动'}
      ];
      const ranked=rank(options,cfg.depth),top=ranked[0],previous=ranked.find(o=>o.id===prior?.mode);
      const retained=previous&&day<prior.reassessDay&&previous.score>0&&top.score-previous.score<10;
      const best=retained?previous:top;
      const same=prior&&prior.mode===best.id;
      plans.push({orgId:f.id,mode:best.id,reason:best.reason,since:same?prior.since:day,
        reassessDay:same&&prior.reassessDay>day?prior.reassessDay:day+45});
    }
    return plans;
  }
  const bias={
    protect:{reinforce:18,campaign:-35,propose_treaty:3},
    restore:{resupply:21,campaign:-50,propose_treaty:6},
    settle:{propose_treaty:20,campaign:-55,reply_treaty:9},
    advance:{campaign:10,reinforce:4},
    govern:{appoint:6}
  };
  function readContext(g,opts={}){
    const B=TM.PoliticalActions,day=today(g),turn=finite(g.turn),now=period(g),cfg=profile();
    const ledger=g._npcActionState||{},memory=ledger.localStrategy||{},rosters=new Map();
    const wars=TM.LocalArmyAI?.wars(g)||new Map();
    if(g.clock?.enabled)cfg.limit=Math.min(cfg.limit,3);
    const taken=new Set(list(opts.excluded)),occupied=new Set(),actors=new Set();
    for(const row of list(ledger.politicalPending)){
      if(!row)continue;
      if(row.status==='waiting'||row.readyTurn===turn&&['completed','evaluated'].includes(row.status)||B.hasRefereeCustody?.(row)&&row.status==='needs_review'){
        taken.add(row.organizationId);actors.add(row.actorId);
      }
    }
    for(const row of list(memory.active)){
      // 已开拔的增援占用本军、驻地和粮仓。下一日可按实际在途人数复算目标缺口。
      // 候复期间仍独占该任务，同一天的两项决定也仍然互斥。
      const moving=row.kind==='reinforce'&&row.provider==='LocalArmyAI'&&row.started;
      for(const k of list(row.locks)){
        if(moving&&(k===key('task',row.orgId,row.kind,row.subject)||k===key('destination',row.orgId,row.subject)))continue;
        occupied.add(k);
      }
    }
    function seats(f){
      if(!rosters.has(f.id)){
        const rows=B.principals(f,null,g).filter(r=>available(r.actor,g)&&!actors.has(r.actor.id))
          .sort((a,b)=>cmp(a.actor.id,b.actor.id)||cmp(a.assignment.positionId||a.assignment.authorityRef,b.assignment.positionId||b.assignment.authorityRef));
        rosters.set(f.id,rows);
      }
      return rosters.get(f.id);
    }
    function basis(f,r){
      return {organizationId:f.id,actingPositionId:r.assignment.pos?.id,authorityRef:r.assignment.authorityRef,
        appointmentId:r.assignment.appointmentId||undefined};
    }
    function holds(f,r,power){
      const p=r.assignment.pos;
      if(p)return TM.PowerLines?.holds?TM.PowerLines.holds(p.powers,power):p.powers?.[power]===true;
      return !!B.authority(r.actor,basis(f,r),power,null,g);
    }
    function people(f,power){return seats(f).filter(r=>holds(f,r,power));}
    function add(out,f,r,choice){
      if(!choice||!available(r.actor,g)||actors.has(r.actor.id)||owner(g,f))return;
      const id=key(f.id,r.actor.id,choice.kind,choice.subject,choice.track?.armyId||choice.variant||''),basisRecord=basis(f,r);
      const previous=list(memory.recent).slice().reverse().find(v=>v.id===id);
      const mode=aims.find(a=>a.orgId===f.id)?.mode;
      const policyBias=finite(bias[mode]?.[choice.kind]);
      const learned=list(memory.experience).find(v=>v.actorId===r.actor.id&&v.orgId===f.id&&v.kind===choice.kind);
      const o={...choice,id,orgId:f.id,actorId:r.actor.id,basis:basisRecord,mode,commitment:finite(choice.commitment)+policyBias+(TM.LocalLives?.practical(g,r.actor,choice.kind)||0),
        experience:learned?learned.weight*Math.pow(.87,Math.max(0,turn-learned.turn)):0};
      o.locks=[key('task',f.id,choice.kind,choice.subject),...list(choice.locks)];
      if(o.locks.some(k=>occupied.has(k)))o.blocked='已有任务占用';
      if(previous&&previous.facts===o.facts&&previous.retryDay>day)o.blocked='依据未变，待复核';
      if(previous?.outcome==='waiting'&&previous.facts===o.facts)o.commitment+=3;
      const last=list(memory.recent).slice(-100).reverse().find(v=>v.orgId===f.id);
      o.urgency=finite(o.urgency)+Math.min(7,Math.max(0,last?turn-last.turn:turn));
      out.push(o);
    }
    const factions=list(g.facs).filter(f=>known(f)&&f.id&&f.name&&!f.eliminated&&!f.destroyed&&
      !taken.has(f.id)&&!owner(g,f)&&B.resolve('organization',{id:f.id},g)===f).sort((a,b)=>cmp(a.id,b.id));
    const aims=priorities(g,factions,wars,memory,day,cfg);
    return {g,day,turn,now,cfg,factions,people,seats,holds,basis,add,occupied,actors,wars,aims,active:list(memory.active),recent:list(memory.recent),
      priorAlerts:list(memory.defenseWindows),alerts:[]};
  }
  function preview(g,opts){
    if(!g||g!==root.GM||!enabled()||!TM.PoliticalActions||!TM.OfficeHolderState||!compatible(g))return {choices:[],ranked:[],priorities:[],alerts:[]};
    return TM.PoliticalActions.withCurrentCharacter(g,()=>{
    const ctx=readContext(g,opts),rows=[];
    for(const name of types){
      const start=rows.length;
      TM[name]?.collect?.(ctx,rows);
      for(let i=start;i<rows.length;i++)rows[i].provider=name;
    }
    const ranked=rank(rows,ctx.cfg.depth);
    return {choices:allocate(rows,ctx.cfg),ranked,priorities:ctx.aims,alerts:ctx.alerts};
    });
  }

  function learn(st,row,ok,turn){
    let entry=st.experience.find(v=>v.actorId===row.actorId&&v.orgId===row.orgId&&v.kind===row.kind);
    if(!entry){entry={actorId:row.actorId,orgId:row.orgId,kind:row.kind,weight:0};st.experience.push(entry);}
    entry.weight=clamp(entry.weight*.7+(ok?1.5:-3),-8,8);entry.turn=turn;
    if(st.experience.length>128)st.experience.splice(0,st.experience.length-128);
  }
  function history(st,row){
    st.recent.push(row);
    if(st.recent.length>120)st.recent.splice(0,st.recent.length-120);
  }
  function goalStart(f,row,turn){
    const stack=TM.FactionGoalStack;
    if(!stack?.addGoal||!row.goal||!row.steps?.length)return;
    const existing=list(f.aiStrategy?.goals);
    if(existing.some(v=>!v||typeof v!=='object'||v.status==='active'&&v.desc===row.goal))return;
    if(existing.filter(v=>v.status==='active'&&v.horizon==='short').length>=2)return;
    // 只回收本模块已完结的任务，不挤掉剧本目标、玩家目标或其他决策来源。
    const ended=existing.filter(v=>v.localOrigin&&v.status!=='active');
    if(ended.length>7){
      const remove=new Set(ended.slice(0,ended.length-7));
      f.aiStrategy.goals=existing.filter(v=>!remove.has(v));
    }
    const goal=stack.addGoal(f,{desc:row.goal,horizon:'short',steps:row.steps,priority:row.priority},turn);
    if(goal){row.goalId=goal.id;goal.localOrigin=row.sourceId;}
  }
  function progress(f,row,status,note,turn){
    const stack=TM.FactionGoalStack;
    if(!row.goalId||!stack||!f)return;
    const active=list(f.aiStrategy?.goals).find(v=>v?.id===row.goalId&&v.localOrigin===row.sourceId&&v.status==='active');
    if(!active)return;
    if(status==='failed'){stack.resolveGoal(f,row.goalId,'failed',turn);return;}
    if(status==='completed'){
      for(let i=0;i<5&&active.curStep<active.steps.length&&active.status==='active';i++)stack.advanceGoal(f,row.goalId,{stepDone:true,note},turn);
    }else if(active.curStep<active.steps.length-1)stack.advanceGoal(f,row.goalId,{stepDone:true,note},turn);
  }
  function review(g){
    const st=record(g),day=today(g),turn=finite(g.turn),B=TM.PoliticalActions;
    const keep=[];
    for(const row of st.active){
      const f=B.resolve('organization',{id:row.orgId},g),actor=B.resolve('character',{id:row.actorId},g);
      const power=row.provider==='LocalArmyAI'?'militaryCommand':'diplomacy.decide';
      const auth=actor&&row.basis&&B.authority(actor,row.basis,power,null,g);
      const actorScope=auth?.pos?.authorityScope?.armyIds;
      let owned=f&&!owner(g,f)&&available(actor,g)&&!!auth&&(!Array.isArray(actorScope)||row.provider!=='LocalArmyAI'||actorScope.includes(row.track?.armyId));
      const ticket=row.provider==='LocalArmyAI'&&list(g.commandOrders).find(o=>o&&o.sourceActionId===row.actionId&&o.armyId===row.track?.armyId&&o.internalMarch===true);
      // 候复的旧令失去发令资格即作废；已奉行的行程保留原始凭据并只由本方现任者接续复核。
      if(!owned&&f&&!owner(g,f)&&row.provider==='LocalArmyAI'&&!['pending','delayed'].includes(ticket?.status)){
        const successor=B.principals(f,'militaryCommand',g).find(r=>{
          const basis={organizationId:f.id,actingPositionId:r.assignment.pos?.id,authorityRef:r.assignment.authorityRef,appointmentId:r.assignment.appointmentId||undefined,armyId:row.track?.armyId};
          const auth=B.authority(r.actor,basis,power,null,g);
          const scope=auth?.pos?.authorityScope?.armyIds;
          return available(r.actor,g)&&!!auth&&(!Array.isArray(scope)||scope.includes(row.track?.armyId));
        });
        if(successor){
          // 保留原发令凭据与原始发令者，接续复核不改写历史来源。
          owned=true;
        }
      }
      const outcome=owned&&types.includes(row.provider)?TM[row.provider]?.review?.(g,row):{status:'failed',reason:'身份或指挥权已变'};
      if(!outcome||outcome.status==='waiting'){
        if(day<row.untilDay){keep.push(row);continue;}
      }else if(outcome.status==='started'){
        if(!row.started){
          row.started=true;row.stage='started';progress(f,row,'started',outcome.reason,turn);
        }
        if(day<row.untilDay){keep.push(row);continue;}
      }
      const ok=outcome?.status==='completed',reason=ok?outcome.reason:outcome?.status==='failed'?outcome.reason:'已过复核期限';
      if(!ok&&ticket&&['pending','delayed'].includes(ticket.status)){
        TM.CommandAuthority?.supersedeLocal?.(g,ticket.id,row.actionId,row.track.armyId,reason);
      }
      if(f&&!owner(g,f))progress(f,row,ok?'completed':'failed',reason,turn);
      learn(st,row,ok,turn);
      history(st,{...row,turn,day,outcome:ok?'completed':'failed',reason,retryDay:day+(ok?2:5)});
    }
    // Old saves may already have lost the active row. Retire only the matching
    // positively identified failed local receipt; never infer ownership from its prefix.
    const tracked=new Set(keep.map(r=>r.actionId));
    for(const ticket of list(g.commandOrders)){
      if(!ticket||ticket.internalMarch!==true||!['pending','delayed'].includes(ticket.status)||tracked.has(ticket.sourceActionId))continue;
      const failed=list(st.recent).slice().reverse().find(r=>r.provider==='LocalArmyAI'&&r.actionId===ticket.sourceActionId&&r.track?.armyId===ticket.armyId&&r.outcome==='failed');
      if(failed){TM.CommandAuthority?.supersedeLocal?.(g,ticket.id,failed.actionId,failed.track.armyId,failed.reason);continue;}
      const signed=TM.NPC.ActionLedger.state(g).receipts?.[key(ticket.sourceActionId,'execute')];
      const r=signed?.result;
      if(!r||r.actionId!==ticket.sourceActionId||r.behaviorType!=='military_order'||r.outcome!=='waiting'||!r.actorId)continue;
      const refs=list(r.operationRefs);
      if(refs.length!==1||refs[0].kind!=='command'||refs[0].id!==ticket.id||refs[0].armyId!==ticket.armyId)continue;
      let sig;try{sig=JSON.parse(signed.signature);}catch(_e){continue;}
      if(sig.actorId!==r.actorId||sig.armyId!==ticket.armyId||!sig.organizationId||sig.behaviorType!=='military_order')continue;
      const org=B.resolve('organization',{id:sig.organizationId},g);
      const former=B.resolve('character',{id:r.actorId},g);
      const authority=available(former,g)&&B.authority(former,sig,'militaryCommand',null,g);
      const scope=authority?.pos?.authorityScope?.armyIds;
      if(!org||owner(g,org)||authority&&(!Array.isArray(scope)||scope.includes(ticket.armyId)))continue;
      TM.CommandAuthority?.supersedeLocal?.(g,ticket.id,r.actionId,ticket.armyId,'原在任发令者已失效');
    }
    st.active=keep;
  }
  function commit(g,o,report){
    const B=TM.PoliticalActions,domain=TM[o.provider],turn=finite(g.turn),day=today(g);
    const f=B.resolve('organization',{id:o.orgId},g);
    if(!f||owner(g,f)||!domain||!types.includes(o.provider))return;
    const actor=B.resolve('character',{id:o.actorId},g);
    if(!available(actor,g))return;
    const st=record(g),sourceId='local:'+turn+':'+(++st.revision);
    const ctx=B.bind(f,o.actorId,{...o.basis,source:'local-strategy',sourceId});
    if(!ctx||!B.valid(ctx))return;
    const op=domain.prepare(g,f,actor,o,ctx);
    if(!op){report.invalidated++;return;}
    const result=B.submit(f,op,{binding:ctx,index:0});
    // 行动失败可能恢复了整个账，下一笔必须重新绑定人物、机构和原单。
    const current=record(g),org=B.resolve('organization',{id:o.orgId},g);
    const status=result?.outcome||'blocked',receipt=result?.actionId;
    const accepted=!!receipt&&!result.duplicate&&['completed','partial','started','submitted','waiting'].includes(status);
    const row={id:o.id,kind:o.kind,provider:o.provider,orgId:o.orgId,actorId:o.actorId,subject:o.subject,turn,day,
      sourceId,actionId:receipt,mode:o.mode,score:o.score,reason:String(result?.reason||status).slice(0,150),outcome:status,
      facts:o.facts,retryDay:day+(accepted?finite(o.cooldown,4):5),intent:o.reason};
    if(accepted&&org){
      row.refs=list(result.operationRefs).map(ref=>({kind:ref.kind,id:ref.id,proposalId:ref.proposalId,armyId:ref.armyId}));
      row.proposalId=result.proposalId;row.planId=result.planId;
      report.accepted++;
      if(o.track&&status!=='completed'){
        const active={...row,basis:{...o.basis},locks:list(o.locks).filter(l=>l!==key('actor',o.actorId)),stage:status,started:status==='started',
          untilDay:day+Math.max(1,finite(o.window,60)),goal:o.goal,steps:o.steps,priority:Math.round(o.score),track:o.track};
        goalStart(org,active,turn);progress(org,active,status,row.reason,turn);
        if(active.started&&active.steps?.length>2)progress(org,active,status,row.reason,turn);
        current.active.push(active);
      }else if(status==='completed')learn(current,row,true,turn);
    }else{
      report.blocked++;
      if(!result?.duplicate)learn(current,row,false,turn);
    }
    history(current,row);report.actions.push({id:o.id,outcome:status,reason:row.reason,actionId:receipt,accepted});
  }
  function tick(g,opts={}){
    if(!enabled()||!g||g!==root.GM||!TM.NPC?.ActionLedger||!TM.PoliticalActions||!TM.OfficeHolderState||
      !Array.isArray(g.facs)||!Array.isArray(g.chars)||g._loadHydrationPending||g.over||g.gameOver||g.running===false||
      TM.Referee?.Rehearsal?.partition?.()||busy.has(g))return {skipped:'inactive'};
    if(!compatible(g))return {skipped:'unsupported_local_state'};
    const now=period(g),day=today(g),previous=g._npcActionState?.localStrategy;
    // 只换日拍/回合模式不产生第二次机会。旧存档只有上次周期时保留原判断。
    if(previous&&(previous.lastPeriod===now||previous.lastDay===day&&
        (g.clock?.enabled||String(previous.lastPeriod).startsWith('d'))))return {skipped:'already_evaluated'};
    busy.add(g);
    try{
      TM.LocalLives?.refresh(g);
      TM.FieldCouncil?.advance(g);
      TM.FieldReports?.tick(g);
      review(g);
      const {choices,ranked,priorities:aims,alerts}=preview(g,opts),st=record(g);
      const report={period:now,considered:ranked.length,accepted:0,blocked:0,invalidated:0,actions:[]};
      st.lastPeriod=now;st.lastDay=day;
      // 被其他决策入口占用的组织不在本轮重算，未失效的方向随存档保留。
      const updated=new Set(aims.map(p=>p.orgId));
      st.defenseWindows=alerts.concat(list(st.defenseWindows).filter(r=>!updated.has(r.orgId)&&r.untilDay>today(g))).slice(0,256);
      st.priorities=aims.concat(list(st.priorities).filter(p=>!updated.has(p.orgId)&&p.reassessDay>today(g)&&
        g.facs.some(f=>f&&f.id===p.orgId&&!f.destroyed&&!f.eliminated&&!owner(g,f))));
      const selected=new Set(choices.map(c=>c.id));
      const shown=ranked.filter((o,i)=>i<24||selected.has(o.id));
      st.lastChoice=shown.map(o=>({id:o.id,actorId:o.actorId,kind:o.kind,score:Number.isFinite(o.score)?o.score:null,
        reason:o.blocked||o.reason,chosen:selected.has(o.id),...(o.relief?{relief:o.relief}:{}),...(o.campaign?{campaign:o.campaign}:{})}));
      for(const o of choices){
        if(g!==root.GM||period(g)!==now)break;
        commit(g,o,report);
      }
      return report;
    }finally{busy.delete(g);}
  }
  TM.LocalStrategy=Object.freeze({enabled,profile,owner,today,rank,allocate,preview,tick,
    key,cmp,finite,clamp,list,utility,known});
})(typeof window==='undefined'?globalThis:window);
