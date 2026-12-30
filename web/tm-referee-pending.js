// 推演两分：只将已由人物决定、按原势力入口登记的单一待办交原写主。试验桥单独调用，默认不启用。
(function(global){
  'use strict';
  const TM=global.TM,R=TM.Referee,W=R.Writes;
  const plans=new WeakMap(),tickets=new WeakMap();
  const trialOwner='referee-turn/1';
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const obj=o=>o!=null&&typeof o==='object'&&!Array.isArray(o);
  const only=(o,keys)=>obj(o)&&Object.keys(o).every(k=>keys.includes(k));
  const listOf=(a,key)=>Array.isArray(a)&&a.includes(key);
  const line=(s,n=128)=>typeof s==='string'&&s.length>0&&s.length<=n&&s.trim()===s&&!/[<>\u0000-\u001f]/.test(s);
  const signature=o=>TM.PoliticalActions.signature(o);
  const equal=(a,b)=>signature(a)===signature(b);
  function one(xs,pred){
    const matches=Array.isArray(xs)&&xs.filter(v=>obj(v)&&pred(v));
    return matches&&matches.length===1?matches[0]:null;
  }
  function publicEntity(a, treasuryRegion){
    // 户籍结算在正式州叶上同时记 hiddenCount / hidden（隐口数量），不等于隐私旗。
    // 只在财政已锁定的州叶认两份相等且有明确类型的数，不在原件、人物、官席、库或账户配置通用。
    if(!obj(a))return false;
    const censusAlias=treasuryRegion===true&&Number.isSafeInteger(a.hidden)&&a.hidden>=0&&a.hidden===a.hiddenCount;
    const visible=treasuryRegion===true?(a.hidden==null||a.hidden===false||censusAlias):!a.hidden;
    // 人物档案的 secret 是生平隐秘文本，不等于隐私/保密实体旗标（仍拦截 secret:true、_secret、visibility:'secret'）。
    const bioSecret=typeof a.secret==='string'&&a.secret!=='true'&&(a.alive!==undefined||a.faction!==undefined);
    const secretFlag=!bioSecret&&!!a.secret;
    return visible&&a.public!==false&&!a.isHidden&&!a._hidden&&!a.private&&!a._private&&!secretFlag&&!a._secret&&!a.screened&&
      (a.visibility===undefined||a.visibility==='public')&&(a.audience===undefined||a.audience==='public');
  }
  function affiliated(a,f){
    return publicEntity(a)&&a.factionId===f.id&&(!a.factionName||a.factionName===f.name)&&
      (!a.faction||a.faction===f.id||a.faction===f.name);
  }
  function openSeat(pos,node,f){
    return [pos,node].every(x=>publicEntity(x)&&x.enabled!==false&&x.status!=='abolished'&&
      (!x.authorityFactionId||x.authorityFactionId===f.id)&&(!x.factionId||x.factionId===f.id)&&
      (!x.factionName||x.factionName===f.name));
  }
  function person(g,id){
    const a=one(g.chars,x=>x.id===id),P=TM.PoliticalActions;
    const revoked=g.nativeWorld&&g.nativeWorld.revokedAuthorityCharacters;
    if(revoked!=null&&(!Array.isArray(revoked)||revoked.includes(id)))return null;
    return a&&line(a.name)&&one(g.chars,x=>x.name===a.name)===a&&
      P.live(a)&&publicEntity(a)&&!a._dead&&!a._captive&&!a.capturedBy&&!a._exiled&&!a._mourning&&
      !a._retired&&!a.retired&&!a._banished&&!a.banished&&
      !a._captured&&!a.captured&&!a._fled&&!a.fled&&!a._fakeDeath&&!a.exiled&&!a.missing&&
      !['dead','missing','fled','captured','exiled','imprisoned','retired','banished'].includes(a.status)&&
      ![g.playerCharacterId,g.currentPlayerCharacterId,g.playerInfo&&g.playerInfo.characterId].includes(a.id)&&
      !P.controlled(a,g)&&W.find('char',id).it===a?a:null;
  }
  function readSeat(g,f,id){
    const q=TM.FactionOffices.seat(g,{faction:{id:f.id},positionId:id});
    return q.ok&&q.seat.faction===f.id&&q.seat.positionId===id?q.seat:null;
  }
  // PublicTreasury.transact / sync / rollPeriod 会改本期流水、三种资源盒和 fiscal 影本，非只改银额。
  const round=x=>Math.round((x+Number.EPSILON)*10000)/10000;
  const sameAmount=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&round(a)===round(b);
  const resources=['money','grain','cloth'];
  function boxes(root,visit){
    if(!obj(root))return;
    const seen=new Set();
    function walk(x){
      if(!x||typeof x!=='object'||seen.has(x))return;
      seen.add(x);visit(x);Object.values(x).forEach(walk);
    }
    walk(root.publicTreasury);walk(root.treasury);walk(root.fiscal&&root.fiscal.ledgers);
  }
  function nonSilver(d){
    return ['grain','cloth'].map(k=>{
      const b=d.publicTreasury[k];
      return b&&[b.stock,b.available,b.used,b.quota];
    });
  }
  // placeOwnership 验过地图与正式叶账；财政、地方库和税册还读数组式分方根和旧子表。
  // 跨表按号查重，名称定位还须查同名。不能只搜命中的那棵树，也不能用引用去重隐藏跨方挂载。
  function pathProof(G,d,f,ref,onVisit){
    if (!obj(G.adminHierarchy)) return null;
    var slots=['divisions','children','subRegions','subdivisions','subs','prefectures','counties','districts'];
    var hits=[],bad=false;
    function visit(n,key,slot,path){
      if (bad) return;
      if (!obj(n)||path.indexOf(n)!==-1){bad=true;return;}
      if (onVisit) onVisit(n);
      var chain=path.concat(n);
      if (n===d||n.id===d.id||n.code===d.id||n.name===ref||n.id===ref)
        hits.push({n:n,key:key,slot:slot,chain:chain,parent:path[path.length-1]});
      slots.forEach(function(k){
        if (n[k]==null) return;
        if (!Array.isArray(n[k])||(n===d&&n[k].length)){bad=true;return;}
        n[k].forEach(function(ch){visit(ch,key,k,chain);});
      });
    }
    Object.keys(G.adminHierarchy).forEach(function(k){
      var root=G.adminHierarchy[k];
      if (Array.isArray(root)) root.forEach(function(n){visit(n,k,'array',[]);});
      else visit(root,k,'root',[]);
    });
    var hit=hits.find(function(v){return v.n===d;});
    if (bad||!hit||hits.length>2) return null;
    var r=G.adminHierarchy[hit.key];
    if (!obj(r)||r.factionId!==f.id||(hit.key!=='player'&&hit.key!==f.id&&hit.key!==f.name)) return null;
    // 天启等原分账图有同一上级下的兼容 prefectures 影本；只认已与实图互证的 children 正本。
    var mirror=hits.find(function(v){return v!==hit;});
    if (mirror&&(hit.slot!=='children'||!d.mapAccounting||d.mapAccounting.schema!=='source-partition-v1'||
        mirror.slot!=='prefectures'||mirror.key!==hit.key||mirror.parent!==hit.parent||
        mirror.n===d||mirror.n.id!==d.id||mirror.n.name!==d.name||mirror.n.mapAccounting||mirror.n.mapRegionId||
        slots.some(function(k){return mirror.n[k]&&mirror.n[k].length;}))) return null;
    var chain=mirror?hit.chain.concat(mirror.n):hit.chain;
    var rows=chain.map(function(v){
      return [v.id,v.name,v.owner,v.currentOwner,v.controller,v.factionId,v.factionName,v.faction,
        v.ownerFactionId,v.controllerFactionId,v.sovereignFactionId,v.occupiedBy];
    });
    if (chain.some(function(v,i){
      return v.occupiedBy||v.crossFaction||(v.factionId!=null&&v.factionId!==f.id)||
        (v.factionName!=null&&v.factionName!==f.name)||
        rows[i].slice(2,-1).some(function(x){return x!=null&&x!==''&&x!==f.id&&x!==f.name;});
    })) return null;
    return [hit.key,rows];
  }
  // 只接同方两个明确地区实体库间的一次足额银拨。逐一核行政叶、当前控制、配置、财政投影和可用额。
  function account(g,f,ref){
    const cfg=g.publicTreasuryConfig,defs=cfg&&cfg.schema==='tm-public-treasury/2'&&cfg.accounts;
    const def=one(defs,x=>x.id===ref);
    if(!publicEntity(def)||def.kind!=='physical'||def.factionId!==f.id||!def.source||def.source.kind!=='region')return null;
    const id=def.source.id;
    if(!line(id)||one(defs,x=>x.source&&x.source.kind==='region'&&x.source.id===id)!==def)return null;
    const d=W.find('place',id).it;
    if(!publicEntity(d,true)||d.id!==id||W.placeOwner(d)!==f||!W.placeOwnership(d,f))return null;
    const book=d.publicTreasury, money=book&&book.money;
    if(!publicEntity(book)||!publicEntity(money)||!Number.isFinite(money.stock)||money.stock<0||
        !Number.isFinite(money.available)||money.available<0||money.available>money.stock||
        ['quota','used','thisTurnIn','thisTurnOut'].some(k=>money[k]!=null&&(!Number.isFinite(money[k])||money[k]<0)))return null;
    // 与财政读口同查旧式分方根、上级归属和兼容挂载。另一州共用活账也会被原写主同时改动。
    let shared=false;
    const touched=new Set(),legacy=d.fiscal&&d.fiscal.ledgers;
    if(legacy!=null&&!obj(legacy))return null;
    boxes(d,x=>touched.add(x));
    const resourcesSeen=new Set();
    for(const k of resources){
      const original=book[k],mirror=legacy&&legacy[k];
      if(mirror!=null&&(!obj(mirror)||!obj(original)||
          ['stock','available'].some(key=>mirror[key]!=null&&!sameAmount(mirror[key],original[key]))))return null;
      if(original!=null&&!obj(original))return null;
      // 同一库的银粮绢和旧影本也不得共用资源盒、收支分目或其余可变子表。
      for(const part of [original,mirror]){
        if(!part)continue;
        boxes({treasury:part},x=>{
          if(resourcesSeen.has(x))shared=true;
          resourcesSeen.add(x);
        });
      }
    }
    const other=n=>{if(n!==d)boxes(n,x=>{if(touched.has(x))shared=true;});};
    const path=pathProof(g,d,f,id,other);
    g.facs.forEach(other);
    for(const root of [g.guoku,g.neitang,g.neiku])if(root)other({treasury:root});
    if(!path||shared)return null;
    const q=TM.PublicTreasury.getAccountView({game:g,ref}), m=q.resources.money;
    const b=TM.FactionBooks.statement(g,{id:f.id},'province:'+id,'money');
    if(!q.exists||q.kind!=='physical'||q.factionId!==f.id||!b.ok||b.source!=='region.publicTreasury'||
        !sameAmount(b.stock,money.stock)||!sameAmount(m.stock,b.stock)||!sameAmount(m.available,money.available))return null;
    return {def,id,ref,d,m,book,path};
  }
  function transfer(g,p,f,a,auth){
    if(!only(a,['type','fromAccount','toAccount','amounts','purpose','actingPositionId'])||
        !line(a.fromAccount)||!line(a.toAccount)||a.fromAccount===a.toAccount||!line(a.purpose,120)||
        !only(a.amounts,['money'])||!Number.isSafeInteger(a.amounts.money)||a.amounts.money<1)return null;
    const n=a.amounts.money,x=account(g,f,a.fromAccount),y=account(g,f,a.toAccount);
    const b=auth.pos.treasuryBinding,scope=auth.pos.authorityScope||{},raw=x&&x.book.money;
    if(!x||!y||x.id===y.id||x.book===y.book||x.book.money===y.book.money||
        !b||b.role!=='custodian'||!listOf(b.accountRefs||[b.accountRef],x.ref)||
        !listOf(scope.accountRefs,y.ref)||n>raw.available||y.book.money.stock+n>Number.MAX_SAFE_INTEGER||
        (raw.quota==null?b.allowUnbudgetedInternalTransfer!==true:
          raw.used==null||n>Math.max(0,raw.quota-raw.used)))return null;
    const rest=signature([nonSilver(x.d),nonSilver(y.d)]);
    const sourceAvailable=raw.available,destAvailable=y.book.money.available;
    const after=[round(raw.stock-n),round(y.book.money.stock+n)],before=[x.m.stock,y.m.stock];
    const label=f.name+'公库 '+x.ref+' → '+y.ref+' 银'+n;
    return {
      text:label+'；原存 '+before.join('、')+'；可用 '+x.m.available,
      summary:label+'，实存 '+before[0]+'→'+after[0]+'、'+before[1]+'→'+after[1],
      keys:['store:'+x.ref,'store:'+y.ref],scope:[x.def,y.def,x.path,y.path],fact:[x.m,y.m],stocks:after,
      confirm(r,op){
        const xx=account(g,f,x.ref),yy=account(g,f,y.ref);
        const t=one(g._publicTreasuryTransfers,t=>t.id===op.id);
        const z=t&&t.result;
        return op.kind==='public_transfer'&&op.id===r.actionId+':execute'&&t&&t.turn===g.turn&&!t.opening&&
          z&&z.ok&&z.transactionId===op.id&&equal(r.transfer,z)&&z.paid.money===n&&!z.shortfall.money&&
          z.debits.length===1&&z.credits.length===1&&z.debits[0].accountId===x.ref&&z.credits[0].accountId===y.ref&&
          xx&&yy&&xx.m.stock===after[0]&&yy.m.stock===after[1]&&
          xx.m.available===round(sourceAvailable-n)&&yy.m.available===round(destAvailable+n)&&
          signature([nonSilver(xx.d),nonSilver(yy.d)])===rest;
      }
    };
  }
  function vacantPosition(g,f,id,seat=readSeat(g,f,id)){
    if(!seat||seat.status!=='vacant'||seat.establishedCount!==1||seat.vacancyCount!==1||
        seat.recordedCount||seat.delegates.length||!line(seat.position)||!line(seat.deptId))return null;
    const real=TM.OfficeHolderState.position(g,{organizationId:f.id,positionId:id});
    if(!real||TM.OfficeHolderState.positions(g,{positionId:id}).length!==1||
        !TM.PublicTreasury.unboundPosition(g,real.node,real.pos)||real.node.id!==seat.deptId||real.pos.name!==seat.position||!openSeat(real.pos,real.node,f)||
        real.pos.expiresTurn!=null&&g.turn>=real.pos.expiresTurn||real.pos.holder||real.pos.holderId)return null;
    return real;
  }
  // 只任唯一空缺的单员位，既有官不替换。与原任命口相同，任职号取原行动号。
  function appointment(g,p,f,a){
    if(!only(a,['type','kind','positionId','targetId','actingPositionId'])||a.kind!=='appoint'||
        !line(a.positionId,512)||!line(a.targetId)||a.targetId===p.actorId)return null;
    const target=person(g,a.targetId),seat=readSeat(g,f,a.positionId);
    if(!target||!seat||!affiliated(target,f))return null;
    const real=vacantPosition(g,f,a.positionId,seat);
    if(!real||!TM.PoliticalActions.authority(person(g,p.actorId),p,'appointment',real))return null;
    const ok=TM.OfficeHolderState.availability(g,target,real.pos);
    if(!ok.capacity||ok.char!==target||ok.delegated)return null;
    const prior=TM.FactionOffices.assignments(g,target.id);
    if(!prior.ok)return null;
    const label=f.name+' '+seat.dept+'·'+seat.position+'〔'+a.positionId+'〕';
    return {
      text:label+' 当前实缺；原决定人选 '+target.name+'〔'+target.id+'〕',
      summary:label+' 实缺→'+target.name+'〔'+target.id+'〕',
      keys:['seat:'+JSON.stringify([f.id,a.positionId]),'char:'+target.id],
      scope:[seat,target.id,target.name,real.pos.holderHistory||[],real.pos.powers,real.pos.authorityScope],fact:[prior,target.officialTitle],
      confirm(r,op){
        const current=readSeat(g,f,a.positionId),h=current&&current.holders[0];
        return op.kind==='office'&&op.positionId===a.positionId&&op.organizationId===f.id&&
          op.characterId===target.id&&op.actionId===r.actionId&&r.targetId===target.id&&
          current&&current.status==='occupied'&&current.recordedCount===1&&!current.vacancyCount&&
          h&&h.characterId===target.id&&h.appointmentId===r.actionId;
      }
    };
  }
  const tools={fiscal_policy:'transferPublic',office_change:'fillVacancy'};
  function issuer(g,p,a){
    const actor=person(g,p.actorId),f=one(g.facs,x=>x.id===p.organizationId);
    if(!actor||!publicEntity(f)||!affiliated(actor,f)||!line(f.name)||one(g.facs,x=>x.name===f.name)!==f||
        f._extinct||f.extinct||f.dissolved||f.destroyed||['extinct','dissolved'].includes(f.status)||
        !obj(a)||!own(tools,a.type)||a.actingPositionId!==p.actingPositionId)return null;
    const money=a.type==='fiscal_policy',s=readSeat(g,f,p.actingPositionId);
    const auth=TM.PoliticalActions.authority(actor,p,money?'treasurySpend':'appointment');
    if(!s||s.status!=='occupied'||s.holders.length!==1||s.holders[0].characterId!==actor.id||
        !s.holders[0].canPerform||s.delegates.length||!auth||auth.delegated||
        !openSeat(auth.pos,auth.node,f)||auth.pos.id!==s.positionId||auth.organizationId!==f.id)return null;
    return {actor,f,money,auth,proof:[f.name,actor.name,s,auth.pos.powers,auth.pos.authorityScope,
      auth.pos.treasuryBinding,auth.pos.expiresTurn]};
  }
  // Authorization for disposing of a case is separate from proof that it can execute.
  // The capsule binds only the already registered original; it never supplies new terms.
  function originOf(p){
    return [p.sourceId,p.actorId,p.organizationId,p.actingPositionId,p.authorityRef,p.worldId,p.turn,p.readyTurn,p.decision,p.knownProposals];
  }
  function originWitness(p){
    if(!obj(p))return null;
    const facts=originOf(p);
    if(!line(facts[0],180)||!/^[A-Za-z0-9_.:/-]+$/.test(facts[0])||/^(npcact|npccard|political-plan):/.test(facts[0])||
       ['__proto__','constructor','prototype'].includes(facts[0])||
       ![facts[1],facts[2],facts[3],facts[5]].every(k=>line(k,512))||facts[4]||
       !Number.isSafeInteger(facts[6])||facts[6]<1||facts[7]!==facts[6]+1||
       !obj(p.decision)||!Array.isArray(p.decision.actions)||p.decision.actions.length!==1||
       !obj(p.decision.actions[0])||!own(tools,p.decision.actions[0].type))return null;
    const packed=signature(['referee-origin/1',facts]);
    if(own(p,'_refereeOrigin'))return p._refereeOrigin===packed?packed:null;
    // The previous release bound the same facts inside its original execution proof.
    // A lone marker proves custody, but never proves a particular person's jurisdiction.
    if(typeof p._reviewProof!=='string'||!p._reviewProof)return null;
    try{
      const x=JSON.parse(p._reviewProof),original=x&&x[1];
      return Array.isArray(x)&&x[0]===1&&obj(original)&&
        original._refereeCustody===trialOwner&&original.status==='waiting'&&equal(originOf(original),facts)?packed:null;
    }catch(_){return null;}
  }
  // Referee rules still separately require a sovereign where appropriate.
  function playerSeat(g){return TM.Seat?.namedPlayerAuthority?.(g)||null;}
  function evidenceActive(x){
    return publicEntity(x)&&x.enabled!==false&&x.disabled!==true&&!['abolished','disabled','destroyed','retired','captured','revoked'].includes(x.status);
  }
  function publicOfficeEffective(g,row,f){
    return !!row&&openSeat(row.pos,row.node,f)&&[row.pos,row.node].every(x=>
      evidenceActive(x)&&(x.expiresTurn==null||Number.isSafeInteger(x.expiresTurn)&&g.turn<x.expiresTurn))&&
      TM.OfficeTenure?.isCurrentAppointment?.(g,{pos:row.pos})===true;
  }
  // 同一份当前任职证给本人处置及任命前读；旧实名 holderId 可供处置，任命新入口另要求稳定任职号。
  function liveOfficeEvidence(g,a,f,auth){
    const id=auth?.pos?.id,h=auth?.holder;
    if(!line(id,512)||!affiliated(a,f)||!auth||auth.delegated||auth.organizationId!==f.id||auth.principalCharacterId!==a.id||
        !publicOfficeEffective(g,auth,f)||!evidenceActive(h)||
        !TM.OfficeTenure?.isCurrentAppointment?.(g,auth)||TM.OfficeHolderState.positions(g,{positionId:id}).length!==1)return false;
    const seat=readSeat(g,f,id);
    return !!seat&&seat.status==='occupied'&&seat.holders.length===1&&!seat.delegates.length&&
      seat.holders[0].characterId===a.id&&seat.holders[0].appointmentId===(auth.appointmentId||null)&&seat.holders[0].canPerform===true;
  }
  // 只核本人的在任实证与辖内正式空缺。不发票、不检查或显示任何候选人，不为真人借用 NPC 写口。
  function appointmentPreflight(g){
    const live=playerSeat(g),H=TM.OfficeHolderState,O=TM.FactionOffices,P=TM.PoliticalActions;
    if(!live||!H||!O||!TM.PublicTreasury||!publicEntity(live.f)||!affiliated(live.a,live.f))return 'unverified';
    const {a,f}=live,organizationId=f.id;
    const grants=[];
    for(const x of H.activeAssignments(g,a,{organizationId})){
      const positionId=x.pos.id,appointmentId=x.appointmentId;
      if(!line(appointmentId,512)||!liveOfficeEvidence(g,a,f,x))continue;
      const ref={organizationId,actingPositionId:positionId,appointmentId};
      const auth=P.authority(a,ref,'appointment',null,g);
      if(auth&&!auth.delegated&&auth.pos===x.pos&&auth.node===x.node&&auth.appointmentId===appointmentId)grants.push(ref);
    }
    if(!grants.length)return 'no-proven-authority';
    if(grants.length>1)return 'ambiguous-authority';
    const group=O.positions(g,{id:organizationId});
    if(!group.ok)return 'unverified';
    return group.positions.some(seat=>{
      if(!line(seat.positionId,512))return false;
      const subject=vacantPosition(g,f,seat.positionId,seat);
      return subject&&publicOfficeEffective(g,subject,f)&&!!P.authority(a,grants[0],'appointment',subject,g);
    })?'scope-and-vacancy':'no-proven-vacancy';
  }
  function noOfficeAppointment(g,p,id){
    const a=p.decision?.actions?.[0];
    if(a?.type!=='office_change')return true;
    if(a.kind!=='appoint'||!line(a.positionId,512)||!line(a.targetId))return false;
    const seat=TM.OfficeHolderState.positions(g,{positionId:a.positionId});
    if(seat.length!==1||seat[0].organizationId!==p.organizationId)return false;
    const pos=seat[0].pos;
    if(pos.appointmentId===id)return false;
    for(const rows of [pos.actualHolders,pos.holderHistory]){
      if(rows==null)continue;
      if(!Array.isArray(rows)||rows.some(h=>!obj(h)||h.appointmentId===id||h.sourceActionId===id))return false;
    }
    // Different, independently identified appointments are not this case. Unidentified
    // later history for the exact candidate does not prove the original was never executed.
    return !(pos.holderHistory||[]).some(h=>
      h.characterId===a.targetId&&!h.appointmentId&&
      (!Number.isSafeInteger(h.until)||h.until>=p.readyTurn));
  }
  function neverExecuted(g,p){
    const st=g&&g._npcActionState,id=p.sourceId+':0';
    if(!st||!obj(st.receipts)||own(st.receipts,JSON.stringify([id,'execute']))||
       Object.values(st.receipts).some(x=>x&&x.result&&x.result.actionId===id)||
       [g._npcActionLedger,g._npcExecutionResults].some(xs=>xs!=null&&(!Array.isArray(xs)||xs.some(x=>x&&x.actionId===id)))||
       st.politicalSources!=null&&(!obj(st.politicalSources)||own(st.politicalSources,id)||
          Object.values(st.politicalSources).some(x=>x&&x.actionId===id)))return false;
    return noOfficeAppointment(g,p,id)&&(g._publicTreasuryTransfers==null||Array.isArray(g._publicTreasuryTransfers)&&
      !g._publicTreasuryTransfers.some(t=>!obj(t)||t.id===id+':execute'));
  }
  function inspect(g,p,register,parked){
    const st=g&&g._npcActionState;
    if(!st||st.version!==2||!obj(st.receipts)||!obj(st.schedule)||
        (p&&p._refereeCustody===trialOwner&&st.refereeDispositions!=null&&!obj(st.refereeDispositions))||
        !obj(p)||!only(p,['sourceId','actorId','organizationId','actingPositionId','authorityRef','knownProposals',
                          'turn','readyTurn','status','decision','worldId','_reviewProof','_refereeCustody','_refereeOrigin'])||
        own(p,'_refereeCustody')&&p._refereeCustody!==trialOwner||
        !/^[A-Za-z0-9_.:/-]{1,180}$/.test(p.sourceId)||!line(p.sourceId,180)||/^(npcact|npccard|political-plan):/.test(p.sourceId)||
        one(st.politicalPending,x=>x.sourceId===p.sourceId)!==p||p.status!==(parked?'referee_held':'waiting')||p.authorityRef||
        !line(p.actorId)||!line(p.actingPositionId)||!line(p.organizationId)||
        !line(p.worldId)||p.worldId!==(g._campaignId||g.sid)||!Number.isSafeInteger(p.turn)||p.turn<1||
        p.readyTurn!==p.turn+1||g.turn!==(register?p.turn:p.readyTurn))return null;
    const d=p.decision,id=p.sourceId+':0';
    if(!only(d,['actions','rationale','office','memorials','edict','chaoyi','proposals','proposalResponses'])||
        !Array.isArray(d.actions)||d.actions.length!==1||d.edict!==null||d.chaoyi!==null||
        !['memorials','office','proposals','proposalResponses'].every(k=>!own(d,k)||Array.isArray(d[k])&&!d[k].length)||
        !neverExecuted(g,p)||own(p,'_refereeOrigin')&&!originWitness(p))return null;
    if(own(st.refereeDispositions||{},p.sourceId)){
      const disposition=R.Custody?.stored(g,p);
      if(!disposition||disposition.decision!==(parked?'hold':'resume'))return null;
    }else if(parked)return null;
    const a=d.actions[0],idCard=issuer(g,p,a);
    if(!idCard)return null;
    const {actor,f,money,auth}=idCard;
    const v=money?transfer(g,p,f,a,auth):appointment(g,p,f,a,auth);
    if(!v)return null;
    // 登记的原决定、世界、经办人及职权、实体对象不可换。钱余可变，须在动笔前重新调卷。
    const { _reviewProof, ...record }=p;
    if(parked) record.status='waiting'; // Compare the exact original, not a new signature or deadline.
    const proof=signature([1,record,...idCard.proof,v.scope]);
    if(!register&&_reviewProof!==proof)return null;
    return Object.assign(v,{id,proof,tool:tools[a.type],key:'queuedAction:'+p.sourceId,
      signature:signature([proof,g.turn,v.fact]),text:actor.name+'〔'+p.actorId+'〕经办：'+v.text});
  }
  function view(ref){
    const g=global.GM,p=one(g&&g._npcActionState&&g._npcActionState.politicalPending,x=>x.sourceId===ref);
    try{return p&&p._reviewProof?inspect(g,p,false):null;}catch(_){return null;}
  }
  function canResume(ref){
    const g=global.GM,p=one(g&&g._npcActionState&&g._npcActionState.politicalPending,x=>x.sourceId===ref);
    try{return !!(p&&p._reviewProof&&inspect(g,p,false,true));}catch(_){return false;}
  }
  // 不从旧提案、字符串职名或裁判传来的金额补登。必须走原 decideFor → defer，使用一次性标记。
  // 计划发问前与答复到达时必须是同一经办席、任职和授权。只在原管线已迁移职位后取证。
  function positionProof(g,p){
    const f=one(g.facs,x=>x.id===p.organizationId),a=person(g,p.actorId);
    if(!publicEntity(f)||!affiliated(a,f)||p.authorityRef||!line(p.actingPositionId,512))return null;
    const seat=readSeat(g,f,p.actingPositionId);
    const real=TM.OfficeHolderState.position(g,{organizationId:f.id,positionId:p.actingPositionId});
    if(!seat||!real||!openSeat(real.pos,real.node,f)||seat.status!=='occupied'||seat.delegates.length||
       seat.holders.length!==1||seat.holders[0].characterId!==a.id||!seat.holders[0].canPerform)return null;
    const h=real.pos,P=TM.PoliticalActions;
    return signature([g.sid,g._campaignId,g._timelineId,g.turn,p.sourceId,f.id,f.name,a.id,a.name,seat,
      h.powers,h.authorityScope,h.treasuryBinding,h.expiresTurn,h.authoritySource,h.holderHistory,
      !!P.authority(a,p,'treasurySpend'),!!P.authority(a,p,'appointment')]);
  }
  function bindPlan(token,g,ctx){
    const saved=plans.get(token);
    if(!saved||saved.bound)return;
    saved.bound=true;saved.g=g;
    try{saved.initial=positionProof(g,ctx);}catch(_){saved.initial=null;}
  }
  async function planWithCustody(name,opts,trial){
    const token={}, enrollment={trial,bound:false};plans.set(token,enrollment);
    try{
      const result=await TM.FactionNpcLlmDecision.decideFor(name,Object.assign({},opts,{refereePlan:token}));
      if(trial&&result?.queued&&!enrollment.captured)
        return {...result,queued:false,reason:'原号已经存在，未移交裁判'};
      if(trial&&enrollment.captured)
        return {...result,trialOwner:enrollment.captured.sourceId,reviewReady:!!enrollment.captured._reviewProof};
      return result;
    }finally{plans.delete(token);}
  }
  function plan(name,opts){return planWithCustody(name,opts,false);}
  function planForTrial(name,opts){return planWithCustody(name,opts,true);}
  function capture(token,p){
    const saved=plans.get(token);plans.delete(token);
    if(!saved)return;
    // 同原件一起落档，再取签名。换权或证据不足时仍封住旧写主，不可转成普通候选。
    if(saved.trial){p._refereeCustody=trialOwner;saved.captured=p;}
    if(!saved.initial||saved.g!==global.GM)return;
    try{
      if(positionProof(saved.g,p)!==saved.initial)return;
      if(saved.trial&&p.decision&&p.decision.actions&&p.decision.actions.length===1&&issuer(saved.g,p,p.decision.actions[0])) {
        const seal=signature(['referee-origin/1',originOf(p)]);
        p._refereeOrigin=seal;
        if(originWitness(p)!==seal)delete p._refereeOrigin;
      }
      const v=inspect(saved.g,p,true);
      if(v)p._reviewProof=v.proof;
    }catch(_){/* 不明仍归旧入口 */}
  }
  function take(ticket){
    const saved=tickets.get(ticket);
    tickets.delete(ticket);
    return saved;
  }
  function make(intake,tool,label){
    return {
      name:tool,field:'politicalPending',description:label+'：只认本案原决定编号，不能另选当事人或金额。',
      parameters:{type:'object',required:['matter','source'],additionalProperties:false,
        properties:{matter:{type:'string'},source:{type:'string'}}},
      look(input,kit,how){
        const v=only(input,['matter','source'])&&view(input.source);
        if(!v||v.tool!==tool||!R.Intake.matches(intake,how.ctx,input.matter,input.source,v.proof))
          return {stop:{ok:false,reason:'非本案已登记且到期的唯一决定、原凭据过期或已处理'}};
        return {keys:[v.key],v};
      },
      run(input,kit,how){
        const v=how.look.v, ctx=how.ctx, g=global.GM;
        const packet=one(g._npcActionState.politicalPending,p=>p.sourceId===input.source);
        const ticket={},id=v.id;
        if(!packet||!/^r[1-9]\d{0,9}$/.test(ctx.receiptId))return {ok:false,reason:'缺少有效凭据'};
        tickets.set(ticket,{id,packet,matter:input.matter,receipt:ctx.receiptId,confirm(world,r){
          const refs=r.operationRefs;
          return world===g&&packet.status==='waiting'&&packet._reviewProof===v.proof&&r.outcome==='completed'&&
            r.turn===g.turn&&r.actorId===packet.actorId&&r.phase==='execute'&&r.actingPositionId===packet.actingPositionId&&
            Array.isArray(refs)&&refs.length===1&&v.confirm(r,refs[0]);
        }});
        const r=kit.consumeDecision(ticket);
        if(!r)return {ok:false,reason:'原经办权、实账或行动凭据未通过，未落'};
        return {ok:true,changed:true,text:v.summary+'（行动号 '+id+'）',
          entry:{source:input.source,actionId:id,summary:v.summary,operation:r.operationRefs[0],fact:signature(r),stocks:v.stocks}};
      }
    };
  }
  // 结案读回原单、原行动号、实际操作。活页展示历史可以滚去，行动原账不可用展示行代替。
  function verify(p,row,r){
    try{
      const g=global.GM,{_reviewProof,result,...record}=p;
      const orig=JSON.parse(_reviewProof),id=p.sourceId+':0',a=p.decision.actions[0];
      record.status='waiting';
      const idCard=issuer(g,p,a);
      if(!idCard||!equal(idCard.proof,orig.slice(2,-1))||!equal(record,orig[1])||result.actions!==1||result.attemptedActions!==1||
          !equal(result.results,[r])||row.fact!==signature(r)||r.actorId!==p.actorId||r.phase!=='execute'||
          r.turn!==g.turn||r.actingPositionId!==p.actingPositionId||!equal(r.operationRefs,[row.operation]))return false;
      // 实办后，不能再用“空位/钱足”作可见性凭证。核原经办、现任与同一份原始回执。
      const {f,actor}=idCard,scope=orig[orig.length-1];
      if(a.type==='office_change'){
        const seat=readSeat(g,f,a.positionId),h=seat&&seat.holders[0],target=person(g,a.targetId);
        const real=TM.OfficeHolderState.position(g,{organizationId:f.id,positionId:a.positionId});
        return real&&openSeat(real.pos,real.node,f)&&TM.PublicTreasury.unboundPosition(g,real.node,real.pos)&&
          TM.PoliticalActions.authority(actor,p,'appointment',real)&&affiliated(target,f)&&target.name===scope[2]&&
          seat&&seat.position===scope[0].position&&seat.dept===scope[0].dept&&seat.deptId===scope[0].deptId&&
          seat.status==='occupied'&&seat.recordedCount===1&&h&&h.characterId===a.targetId&&h.appointmentId===id;
      }
      const t=one(g._publicTreasuryTransfers,x=>x.id===id+':execute');
      const x=account(g,f,a.fromAccount),y=account(g,f,a.toAccount);
      return publicEntity(t)&&t.turn===g.turn&&equal(t.result,r.transfer)&&x&&y&&
        equal([x.def,y.def,x.path,y.path],scope)&&equal([x.m.stock,y.m.stock],row.stocks);
    }catch(_){return false;}
  }
  function kinds(intake){
    return [make(intake,'transferPublic','同方地方实体公库转拨'),make(intake,'fillVacancy','补一个实缺')];
  }
  R.Pending={view,plan,planForTrial,bindPlan,capture,take,kinds,verify,originWitness,neverExecuted,canResume,playerSeat,appointmentPreflight,liveOfficeEvidence,
    trialOwned:p=>!!p&&p._refereeCustody===trialOwner};
})(typeof window!=='undefined'?window:globalThis);
