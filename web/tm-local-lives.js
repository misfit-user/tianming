// 个人人生取向。只记本人下一步和经历过的节点，不改剧本志向、不写任命、不替人答信。
(function(root){
  'use strict';
  const TM=root.TM=root.TM||{},AI=TM.LocalStrategy;
  const {list,finite,clamp,cmp,known}=AI;
  const D=()=>TM.NPC?.DailyActivities;
  const learning=Object.freeze({
    office_path:{
      id:'office_path',title:'求仕与举荐',
      question:'我尚无履历，想谋一份差事。托人引见时，拿什么取信于人？',
      explain:'先选一件经手的小事，写清难处、做法与结果。请人看过，再问他肯不肯引见。',
      counter:'若只求一句荐语，旁人凭什么替你担这个干系？先拿出能查验的实绩。',
      questionPrompt:'若有人愿替你通书，你会请他如何介绍自己？',
      answer:'只请他谈亲眼所见的事。能否取用，仍待对方考察。',uncertain:'我还拿不出一件说得清来龙去脉的事。',
      followUpQuestion:'若对方只肯收信，我该如何进退？',followUpAnswer:'先呈一件所长，等他回信。若无后文，另寻机会。'
    },
    grain_accounts:{
      id:'grain_accounts',title:'仓储与转运',
      question:'仓中有数，路上也有数，如何算出本月真正可用的粮？',
      explain:'把已入仓、在途和已拨未发的分开。先扣眼下该支的份额，再看余数。',
      counter:'同一批粮，起运簿记出、收粮簿记入，若两处都算，账上便多了一倍。',
      questionPrompt:'新运来的粮还没过秤，你会先拨给两家吗？',
      answer:'等交割后再拨，先将确有的余粮分出急缓。',uncertain:'起运簿有记载，收粮簿还得再找。',
      followUpQuestion:'若沿途折耗比往年高，从何处查起？',followUpAnswer:'拿沿途交收凭单逐站勾对，先寻出差额落在哪一段。'
    },
    frontier_supply:{
      id:'frontier_supply',title:'守备与援期',
      question:'两处同时告急，派谁去救，怎样估量才稳妥？',
      explain:'将传令、点集、行军的日数合起来算。还要给本营留下守兵，免得顾此失彼。',
      counter:'兵多却晚到一日，城可能已经丢了。若抽空本营，谁又来救你？',
      questionPrompt:'一军近而粮少，一军远而兵多，先问哪几件事？',
      answer:'先问城能守几日，再查军粮、使程和归路。',uncertain:'尚不知城中存粮，不能定援期。',
      followUpQuestion:'若前军已走，后军是否也应立刻出发？',followUpAnswer:'查前军实走多少，再看敌情和本地留守。路上受阻的也要算在内。'
    },
    local_relief:{
      id:'local_relief',title:'赈济与户口',
      question:'灾后有人流离，若只凭旧籍发粮，怎样才不漏掉新来的饥户？',
      explain:'先开一处急赈，另请邻里分段核实。已经领过的留下凭记，免得重复争领。',
      counter:'若非要先查清每户来历，路倒之人等得及吗？',
      questionPrompt:'粮有限，册中有名与眼前饥困有出入时，你先顾哪一头？',
      answer:'先救眼前危急，再逐户核验，另列新到的人。',uncertain:'还要弄清各处实际能领到多少。',
      followUpQuestion:'饥户领了粮，为何还不肯回乡？',followUpAnswer:'要问田还能不能种，旧欠如何追征，回去有无种粮。'
    },
    public_proof:{
      id:'public_proof',title:'取证与申辩',
      question:'听来两份说法彼此相反，若要申明曲直，应当从何处查起？',
      explain:'各记所闻的来处、日子与经手人。先找当日留下的簿据，再问在场者。',
      counter:'两个传话人若同听一处，终究只有一个来处。',
      questionPrompt:'有旧怨的人送来凭据，你会如何查验？',
      answer:'核对原件、时日和经手人，给当事人留出申辩的机会。',uncertain:'我只有转述，还无从断言。',
      followUpQuestion:'若旧簿也有涂改呢？',followUpAnswer:'另寻同时的收据、抄件与见证，将疑处单列。'
    }
  });
  const aims=Object.freeze({
    office:{topic:'office_path',title:'求取实职'},service:{topic:'local_relief',title:'在任有为'},
    steward:{topic:'grain_accounts',title:'储备钱粮'},guard:{topic:'frontier_supply',title:'保全所部'},
    study:{topic:'public_proof',title:'访师求证'},household:{topic:'local_relief',title:'护持亲邻'},
    redress:{topic:'public_proof',title:'核实旧事'}
  });
  function eligible(g,c){
    return !!c?.id&&known(c)&&TM.PoliticalActions?.live(c)&&!TM.PoliticalActions.controlled(c,g)&&
      !TM.NPC?.ActionLedger?.isCurrentPlayer(c,g)&&!c.captured&&!c._captured&&!c._exiled&&!c._mourning&&
      !c.missing&&!(Number.isFinite(c.age)&&c.age<14);
  }
  function declared(c){
    // 只认已结构化的类别。长志与短志原文由人物自己保留。
    return list(c.personalGoals).filter(x=>x&&!['completed','cancelled','abandoned','failed'].includes(x.status))
      .sort((a,b)=>finite(b.priority,5)-finite(a.priority,5)||cmp(a.id,b.id))[0];
  }
  function motive(g,c,duty,prior,day){
    const goal=declared(c);
    const type=goal?.type;
    const preferred={power:duty.office?'service':'office',wealth:'steward',protect:duty.army?'guard':'household',
      knowledge:'study',faith:'study',revenge:'redress'}[type];
    const profile={office:duty.office||duty.army?-100:finite(c.ambition,45)*.64+(c.mentorId||c._mentorId?14:0),
      service:duty.office?52+finite(c.benevolence,50)*.18:-100,
      steward:finite(c.management,45)*.46+(duty.money?24:0),
      guard:duty.army?66+(duty.strained?46:0):-100,
      study:22+finite(c.intelligence,45)*.36+(c.mentorId||c._mentorId||c.mentor?10:0),
      household:finite(c.benevolence,45)*.46+(c.spouseId||c.fatherId||c.motherId?16:0),redress:0};
    if(Object.hasOwn(aims,preferred)&&profile[preferred]>=0)profile[preferred]+=68;
    if(duty.strained)profile.guard+=44;
    const top=Object.keys(profile).sort((a,b)=>profile[b]-profile[a]||cmp(a,b))[0];
    const intent=AI.key(goal?.id,goal?.version,type,c.personalGoalRevision);
    const keep=prior&&prior.intent===intent&&day<prior.reviewDay&&profile[prior.aim]>0&&profile[top]-profile[prior.aim]<18;
    return {aim:keep?prior.aim:top,intent};
  }
  function memory(g){
    const st=g?._npcActionState?.pursuits;
    return st?.version===1&&Array.isArray(st.rows)&&Array.isArray(st.events)?st:null;
  }
  function entry(g,c){
    return AI.enabled()&&c?.id?memory(g)?.rows.find(x=>x?.actorId===c.id):null;
  }
  function current(g,c){
    const p=entry(g,c);
    return p&&Object.hasOwn(aims,p.aim)&&eligible(g,c)?p:null;
  }
  function received(p,id,to,from,kinds){
    return list(p?.messages).find(m=>m&&m.id===id&&m.toId===to&&m.fromId===from&&m.status==='delivered'&&
      Number.isFinite(m.deliveredDay)&&kinds.includes(m.kind));
  }
  function lesson(p,c,topic){
    const a=p?.localActivity,r=a?.result;
    if(p?.actorId!==c.id||p.status!=='done'||a?.kind!=='consultation'||a.topicId!==topic||
       !r?.appliedKey||r.actorId!==c.id||r.reflection!=='reflect'||r.topicId!==topic)return false;
    const proof=received(p,a.exchange?.receivedMessageId,c.id,p.targetId,['consultation_exchange','consultation_question']);
    return !!proof&&proof.data?.topicId===topic&&proof.deliveredDay<=r.day;
  }
  function witnessed(p,day){
    const a=p?.localActivity,t=a?.thirdPartyId;
    if(p.status!=='done'||a?.kind!=='introduction'||!a.contact||a.contact.termsVersion!==a.termsVersion||
        ![p.actorId,t].every(x=>a.contact.participants?.includes(x)&&p.knowledge?.[x]?.stage==='done'))return false;
    const result=received(p,a.contact.sourceMessageId,p.actorId,p.targetId,['introduction_result'])||
      received(p,a.contact.sourceMessageId,p.actorId,t,['contact_confirmation']);
    return !!result&&result.data?.response==='accept'&&result.deliveredDay<=day;
  }
  function evidence(c,rows,topic,day){
    let study=null,contact=null,lastNo=null;
    for(const p of rows){
      const a=p.localActivity;
      if(p.actorId!==c.id||!a)continue;
      if(lesson(p,c,topic)&&a.result.day<=day&&(!study||a.result.day>study.localActivity.result.day))study=p;
      if(witnessed(p,day)&&(!contact||a.contact.day>contact.localActivity.contact.day))contact=p;
      for(const m of list(p.messages)){
        if(m?.toId===c.id&&m.status==='delivered'&&['response','introduction_result'].includes(m.kind)&&
          m.data?.response==='reject'&&Number.isFinite(m.deliveredDay)&&m.deliveredDay<=day&&(!lastNo||lastNo.day<m.deliveredDay))
          lastNo={id:p.id,person:m.kind==='introduction_result'?a.thirdPartyId:m.fromId,day:m.deliveredDay};
      }
    }
    return {study,contact,lastNo};
  }
  function refresh(g){
    const L=TM.NPC?.ActionLedger;
    if(!AI.enabled()||!g||g!==root.GM||!L||!TM.PoliticalActions||g.running===false||g.over||g.gameOver||
       g._loadHydrationPending||TM.Referee?.Rehearsal?.partition?.())return;
    const day=Math.floor(AI.today(g)),prior=memory(g);
    if(g._npcActionState?.pursuits!=null&&!prior||prior?.day===day)return;
    const seen=new Map(),actors=[];
    for(const c of list(g.chars))if(c?.id)seen.set(c.id,seen.has(c.id)?null:c);
    TM.PoliticalActions.withCurrentCharacter(g,()=>{for(const c of seen.values())if(eligible(g,c))actors.push(c);});
    actors.sort((a,b)=>cmp(a.id,b.id));
    const st=prior||{version:1,rows:[],events:[],cursor:''};
    const old=new Map(st.rows.filter(p=>p&&seen.get(p.actorId)&&Object.hasOwn(aims,p.aim)).map(p=>[p.actorId,p]));
    const start=actors.findIndex(c=>cmp(c.id,st.cursor)>0);
    // 每个世界只按模拟日处理一次。一轮最多三十六人，长回合可多走几人，不补发以前的信。
    const batch=g.clock?.enabled?36:96,window=actors.slice(Math.max(0,start)).concat(actors.slice(0,Math.max(0,start))).slice(0,batch);
    const plans=new Map(),troops=new Map(),events=st.events.slice(-96);
    const roster=TM.OfficeHolderState?.activeRoster?.(g,{})||new Map();
    for(const a of list(g.armies)){
      if(!a?.commanderId||a.destroyed||a.disbanded||a.dispersed||!known(a)||!(a.soldiers>0))continue;
      const debt=finite(a.payArrearsMonths)>=2||a.supplyDays!=null&&finite(a.supplyDays)<3||a.supply!=null&&finite(a.supply)<30;
      troops.set(a.commanderId,debt||troops.get(a.commanderId)||false);
    }
    for(const p of D()?.plans(g)||[]){
      if(!plans.has(p.actorId))plans.set(p.actorId,[]);
      plans.get(p.actorId).push(p);
    }
    for(const c of window){
      const before=old.get(c.id),seats=list(roster.get(c)).filter(s=>!s.delegated);
      const duty={office:seats.length>0,army:troops.has(c.id),strained:troops.get(c.id),
        money:seats.some(s=>s.pos?.powers?.treasurySpend||TM.PowerLines?.holds?.(s.pos?.powers,'treasurySpend'))};
      const {aim,intent}=motive(g,c,duty,before,day),topic=aims[aim].topic;
      const {study,contact,lastNo}=evidence(c,plans.get(c.id)||[],topic,day);
      const same=before?.aim===aim&&before.intent===intent;
      const stage=duty.strained&&aim==='guard'?'preserve':
        lastNo&&day-lastNo.day<14&&(!study||study.localActivity.result.day<=lastNo.day)?'reconsider':
        aim==='office'&&contact?'introduced':study?aim==='office'?'seek_contact':'practice':'seek_advice';
      const rec={actorId:c.id,aim,topic,intent,stage,since:same?before.since:day,reviewDay:same&&before.reviewDay>day?before.reviewDay:day+180,
        ...(study?{lesson:study.id}:{}),...(contact?{contact:contact.id}:{}),
        ...(lastNo&&day-lastNo.day<120?{declined:lastNo.person,avoidUntil:lastNo.day+120}:{})};
      if(before&&before.aim==='office'&&duty.office){
        const seat=seats.slice().sort((a,b)=>cmp(a.pos.id,b.pos.id))[0];
        events.push({actorId:c.id,day,kind:'took_office',positionId:seat.pos.id,orgId:seat.organizationId});
      }
      if(before?.lesson!==rec.lesson&&rec.lesson)events.push({actorId:c.id,day,kind:'reflected',planId:rec.lesson,topic});
      if(before?.contact!==rec.contact&&rec.contact)events.push({actorId:c.id,day,kind:'introduced',planId:rec.contact});
      if(before&&!same)events.push({actorId:c.id,day,kind:'reconsidered',from:before.aim,to:aim});
      old.set(c.id,rec);
    }
    L.state(g).pursuits={version:1,day,cursor:window.at(-1)?.id||'',rows:[...old.values()],events:events.slice(-96)};
  }
  function topicFor(g,c,teacher){
    const life=current(g,c),d=D();
    if(!life||!teacher||!d||c.id===teacher.id||life.stage==='reconsider'||life.avoidUntil>AI.today(g)&&teacher.id===life.declined)return '';
    return life.topic;
  }
  function canAsk(g,c,teacher,topic){
    if(topic==='letter_style')return true;
    if(!Object.hasOwn(learning,topic))return false;
    if(D()?.controlled(c,g))return true;
    return topic===topicFor(g,c,teacher);
  }
  function route(g,c,related){
    const life=current(g,c),d=D(),day=AI.today(g);
    if(!d||life?.stage!=='seek_contact'||!life.lesson||life.aim!=='office'||finite(c.stress)>72||
      related.some(p=>p.actorId===c.id&&(!d.terminal(p)||p.localActivity?.kind==='introduction'&&day-p.localActivity.createdDay<60)))return null;
    const p=d.get(life.lesson,g);
    if(!lesson(p,c,life.topic)||day<=p.localActivity.result.day)return null;
    const sponsor=d.person(p.targetId,g);
    if(!known(sponsor)||!TM.PoliticalActions.live(sponsor)||!d.knows(c,sponsor,g)||!d.canDeliver(c,sponsor,g)||
      d.relation(c,sponsor,g)<0||life.avoidUntil>day&&life.declined===sponsor.id)return null;
    // 只从自己已经知道、确有公开身份的人中求一次通书。不读取中间人的私交来替他承诺。
    const people=list(g.chars).filter(t=>t?.id&&t.id!==c.id&&t.id!==sponsor.id&&known(t)&&TM.PoliticalActions.live(t)&&
      (t.publicIdentity===true||t.visibility==='public')&&t.officialTitle&&d.canDeliver(c,t,g)&&
      (!c.factionId||!t.factionId||t.factionId===c.factionId)&&(!c.faction||!t.faction||t.faction===c.faction)&&
      !(life.avoidUntil>day&&t.id===life.declined)&&!d.contactFor(c,t,g)&&
      !related.some(a=>a.actorId===c.id&&a.localActivity?.thirdPartyId===t.id&&day-a.localActivity.createdDay<180))
      .sort((a,b)=>cmp(a.id,b.id));
    const target=people.find(t=>d.person(t.id,g)===t&&d.knows(c,t,g)&&d.relation(c,t,g)>=0);
    if(!target)return null;
    return {source:AI.key('seek_contact',c.id,p.id,target.id,Math.floor(day/60)),priority:96,
      reason:'请益后托师友转问，先求一次通书',action:{activityKind:'introduction',targetId:sponsor.id,thirdPartyId:target.id}};
  }
  function inclination(g,c,other,kind){
    const life=current(g,c),day=AI.today(g);
    if(!life||!other)return 0;
    if(life.avoidUntil>day&&other.id===life.declined&&kind==='greeting')return -80;
    const role=D()?.relationKind(c,other,g);
    if(life.stage==='preserve')return -14;
    if(role==='family'&&life.aim==='household')return 15;
    if(role==='teacher'&&(life.aim==='office'||life.aim==='study'))return 12;
    if(kind==='assistance'&&(life.aim==='service'||life.aim==='study'))return 8;
    return 0;
  }
  // 一次引见只证明双方愿意通书。本人随后亲手答过此人的业务问题，才有考察依据。
  function observed(g,officer,candidate,field){
    const d=D();
    if(!d||!AI.enabled()||!officer?.id||!candidate?.id)return 0;
    const now=AI.today(g),plans=d.plans(g);
    const meeting=plans.find(p=>p.actorId===candidate.id&&p.localActivity?.thirdPartyId===officer.id&&
      witnessed(p,now)&&now-p.localActivity.contact.day<=240);
    if(!meeting)return 0;
    const study=plans.find(p=>p.actorId===candidate.id&&p.targetId===officer.id&&p.localActivity?.kind==='consultation'&&
      p.localActivity.createdDay>=meeting.localActivity.contact.day&&lesson(p,candidate,p.localActivity.topicId)&&
      list(p.messages).some(m=>m.toId===officer.id&&m.fromId===candidate.id&&m.kind==='consultation_feedback'&&
        m.status==='delivered'&&m.data?.reflection==='reflect'));
    if(!study)return 0;
    return study.localActivity.topicId==='grain_accounts'&&field==='finance'?7:4;
  }
  function practical(g,c,kind){
    const life=current(g,c);
    if(!life)return 0;
    const learned=life.lesson&&lesson(D()?.get(life.lesson,g),c,life.topic);
    const weight=learned?13:5;
    if(life.aim==='steward'&&kind==='public_works_road')return weight;
    if(life.aim==='service'&&kind==='disaster_relief')return weight;
    if(life.aim==='household'&&['local_amnesty','disaster_relief'].includes(kind))return weight;
    if(life.aim==='guard'&&['military_prep','resupply','reinforce'].includes(kind))return weight;
    if(life.aim==='guard'&&kind==='campaign')return life.stage==='preserve'?-55:learned?-7:0;
    if(life.aim==='study'&&kind==='education')return weight;
    return 0;
  }
  TM.LocalLives=Object.freeze({refresh,current,topicFor,canAsk,learning,aims,route,inclination,observed,practical});
})(typeof window==='undefined'?globalThis:window);
