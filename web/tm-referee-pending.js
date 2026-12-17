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
    return visible&&a.public!==false&&!a.isHidden&&!a._hidden&&!a.private&&!a._private&&!a.secret&&!a._secret&&!a.screened&&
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
  // 只接同方两个明确地区实体库间的一次足额银拨。逐一核行政叶、当前控制、配置、财政投影和可用额。
  function account(g,f,ref,forRead){
    const cfg=g.publicTreasuryConfig,defs=cfg&&cfg.schema==='tm-public-treasury/2'&&cfg.accounts;
    const def=one(defs,x=>x.id===ref);
    if(!publicEntity(def)||def.kind!=='physical'||def.factionId!==f.id||!def.source||def.source.kind!=='region')return null;
    const id=def.source.id;
    if(!line(id)||one(defs,x=>x.source&&x.source.kind==='region'&&x.source.id===id)!==def)return null;
    const d=W.find('place',id).it;
    if(!publicEntity(d,true)||d.id!==id||W.placeOwner(d)!==f||!W.placeOwnership(d,f))return null;
    const book=d.publicTreasury, money=book&&book.money;
    if(forRead&&![def,def.source,book,money].every(x=>fiscalPublic(x)))return null;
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
    const path=R.ProjectProgress.pathProof(g,d,f,id,other,forRead?fiscalPublic:null);
    g.facs.forEach(other);
    for(const root of [g.guoku,g.neitang,g.neiku])if(root)other({treasury:root});
    if(!path||shared)return null;
    const q=TM.PublicTreasury.getAccountView({game:g,ref}), m=q.resources.money;
    const b=TM.FactionBooks.statement(g,{id:f.id},'province:'+id,'money');
    if(!q.exists||q.kind!=='physical'||q.factionId!==f.id||!b.ok||b.source!=='region.publicTreasury'||
        !sameAmount(b.stock,money.stock)||!sameAmount(m.stock,b.stock)||!sameAmount(m.available,money.available))return null;
    return {def,id,ref,d,m,book,path};
  }
  // 财计查卷不授理事权，不读取府中私账或别方账。先复用现有实库的归属、影本和唯一性核验。
  function fiscalPublic(x,leaf){
    return publicEntity(x,leaf===true)&&!x.isPrivate&&!x.isSecret&&!x.confidential;
  }
  function fiscalReader(g){
    const seat=playerSeat(g);
    return seat?.ruler&&fiscalPublic(seat.f)?seat.f:null;
  }
  // The national book is not the consolidated treasury, the palace treasury,
  // or a sum of prefectures. Current viewpoint and original storage owner must agree.
  function centralBook(g){
    const f=fiscalReader(g), B=TM.FactionBooks, F=TM.PublicTreasury, raw=g.guoku;
    if(!f||!B||!F||!fiscalPublic(raw)||B.storageOwner(g).faction!==f.id)return null;
    const read=B.account(g,{id:f.id},'guoku');
    if(!read.ok||read.faction!==f.id||read.source!=='world.guoku')return null;
    const cfg=g.publicTreasuryConfig||g.scenario?.publicTreasuryConfig||g.scriptData?.publicTreasuryConfig;
    if(cfg&&(!fiscalPublic(cfg)||cfg.schema!=='tm-public-treasury/2'||!Array.isArray(cfg.accounts)||!cfg.accounts.every(obj)))return null;
    const ref=F.getFactionAccountRef({game:g,factionId:f.id,kind:'central'});
    if(!line(ref)||!cfg&&ref!=='guoku')return null;
    if(cfg){
      const a=one(cfg.accounts,x=>x.id===ref), s=a?.source;
      if(!fiscalPublic(a)||!fiscalPublic(s)||a.kind!=='physical'||a.scope!=='central'||a.factionId!==f.id||
         !['guoku','faction'].includes(s.kind)||(s.kind==='faction'||s.id!=null)&&s.id!==f.id)return null;
    }
    const view=F.getAccountView({game:g,ref}), buckets=['money','grain','cloth'];
    if(!view.exists||view.kind!=='physical'||view.scope!=='central'||
       view.physicalAccountIds.length!==1||view.physicalAccountIds[0]!==ref)return null;
    const outside=[g.neitang,g.neiku,...g.facs.flatMap(x=>x?[x.innerTreasury,x.privateTreasury,...(x===f?[]:[x.treasury])]:[])].filter(obj);
    const led=raw.ledgers, known=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
    if(outside.includes(raw)||led!=null&&(!fiscalPublic(led)||outside.some(x=>x.ledgers===led)))return null;
    const rows=buckets.map(k=>{
      const b=led?.[k], source=read.book.ledgers?.[k];
      const disjoint=!(b&&(buckets.some(j=>j!==k&&led[j]===b)||
        outside.some(x=>buckets.some(j=>x.ledgers?.[j]===b||x[j]===b))));
      let stock=null, available=null;
      if(led&&fiscalPublic(b)&&disjoint&&known(b.stock)&&source?.stock===b.stock&&view.resources[k].stock===b.stock){
        stock=b.stock;
        // Missing availability stays unknown, not inferred from stock, old quota,
        // or the effective NPC spend projection in older games.
        if(own(b,'available')&&known(b.available)&&b.available<=stock&&source.available===b.available)available=b.available;
      }else if(led==null&&known(read.book[k])&&view.resources[k].stock===read.book[k])stock=read.book[k];
      const unit=fiscalPublic(raw.unit)&&line(raw.unit[k],12)?raw.unit[k]:null;
      return {k,unit,stock,available};
    });
    return rows.some(x=>x.stock!=null)?rows:null;
  }
  function fiscalDossier(g,ref){
    const f=fiscalReader(g), q=f&&line(ref)&&account(g,f,ref,true);
    if(!q)return null;
    const unit=global.CurrencyUnit?.unitOf?.('money');
    return {id:q.ref,label:line(q.d.name,60)?q.d.name:q.id,unit:line(unit,12)?unit:null,
      money:Object.fromEntries(['stock','available','quota','used','thisTurnIn','thisTurnOut'].map(k=>[k,q.m[k]]))};
  }
  function fiscalCatalogue(g,page){
    const f=fiscalReader(g),cfg=g.publicTreasuryConfig;
    if(!f||!Number.isSafeInteger(page)||page<1||page>9999)return null;
    const refs=cfg?.schema==='tm-public-treasury/2'&&Array.isArray(cfg.accounts)?[...new Set(cfg.accounts.filter(a=>
      fiscalPublic(a)&&a.factionId===f.id&&a.kind==='physical'&&a.source?.kind==='region'&&line(a.id)).map(a=>a.id))].sort():[];
    const step=8, start=(page-1)*step;
    return {rows:refs.slice(start,start+step).map(id=>fiscalDossier(g,id)).filter(Boolean).map(q=>({id:q.id,label:q.label})),
      next:refs.length>start+step&&page<9999?page+1:null};
  }
  // 查地只沿现方的正式区划、地图现属与户籍真叶。不得把上级汇总、兼容影本或地名近似当作原册。
  function localReader(g){
    const f=fiscalReader(g),H=global.HujiEngine;
    return f&&typeof H?.factionLeafGroups==='function'&&typeof H.getPopulationView==='function'?f:null;
  }
  function localSource(g){
    const f=localReader(g),H=global.HujiEngine;
    if(!f)return null;
    const hits=H.factionLeafGroups(g).filter(x=>x.faction===f||x.factionId===f.id);
    if(hits.length!==1||hits[0].faction!==f||hits[0].branch.factionId!==f.id)return null;
    return {f,H,leaves:hits[0].leaves,lookup:W.placeLookup()};
  }
  function localEntry(g,s,d){
    const {f,H}=s,id=d.id,pd=d.populationDetail,mirror=d.population;
    if(!line(id)||id==='目录'||id.startsWith('目录/')||!line(d.name,100)||s.lookup(id)!==d||
        !fiscalPublic(d,true)||!fiscalPublic(pd,true)||!W.placeOwnership(d,f)||
        (mirror!=null&&typeof mirror!=='number'&&!fiscalPublic(mirror,true)))return null;
    if([pd,mirror].some(o=>obj(o)&&[o.factionId,o.faction,o.factionName,o.owner,o.currentOwner,o.controller].some(
      v=>v!=null&&v!==''&&v!==f.id&&v!==f.name)))return null;
    const mapRef=d.mapAccounting?.logicalRegionId||d.mapRegionId;
    if(mapRef&&!fiscalPublic(one(g.mapData?.regions,t=>t.id===mapRef),true))return null;
    let alias=false;
    const path=R.ProjectProgress.pathProof(g,d,f,id,n=>{
      if(n!==d&&[n.population,n.populationDetail].some(x=>x===pd||obj(mirror)&&x===mirror))alias=true;
    },fiscalPublic);
    if(!path||alias)return null;
    // pathProof 可能在正本路径后附兼容影本，回显只取正本以上的行政链。
    const at=path[1].findIndex(x=>x[0]===id);
    if(at<1)return null;
    const parents=path[1].slice(1,at).map(x=>x[1]);
    if(parents.some(n=>!line(n,100)))return null;
    // 正式读口会把缺值、负值或无效值读成零，逐项必须先有确切原数，才能引用它的口径。
    const v=H.getPopulationView({root:g,region:{populationDetail:pd},leafGroups:[]});
    if(!v.known||v.regionCount!==1)return null;
    const registered=v.schema==='tm-population-ledger/2';
    const fields={mouths:'actualMouths',households:'actualHouseholds',ding:'actualDing'};
    if(registered)for(const k of ['registeredMouths','registeredHouseholds','registeredDing','taxableMouths','taxableHouseholds'])fields[k]=k;
    const read=(key,via)=>{
      const n=pd[key];
      if(!own(pd,key)||!Number.isSafeInteger(n)||n<0||v[via]!==n)return null;
      if(obj(mirror)&&own(mirror,key)&&mirror[key]!==n)return null;
      if(key==='mouths'&&((typeof mirror==='number'&&mirror!==n)||
         [pd,mirror].some(o=>obj(o)&&own(o,'actualMouths')&&o.actualMouths!==n)))return null;
      return n;
    };
    return {id,name:d.name,parents,registered,counts:Object.fromEntries(Object.entries(fields).map(([k,via])=>[k,read(k,via)]))};
  }
  function localDossier(g,id){
    const s=line(id)&&localSource(g),d=s&&s.lookup(id);
    return d&&d.id===id&&s.leaves.includes(d)?localEntry(g,s,d):null;
  }
  function localCatalogue(g,page){
    const s=localSource(g);
    if(!s||!Number.isSafeInteger(page)||page<1||page>9999)return null;
    const step=8,start=step*(page-1),rows=[];
    let seen=0,next=null;
    const seeds=s.leaves.filter(d=>line(d.id)&&s.lookup(d.id)===d).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
    for(const d of seeds){
      const row=localEntry(g,s,d);
      if(!row)continue;
      if(seen++<start)continue;
      if(rows.length===step){next=page<9999?page+1:null;break;}
      rows.push({id:row.id,name:row.name});
    }
    return {rows,next};
  }
  function transfer(g,p,f,a,auth,pilot,review){
    if(!only(a,['type','fromAccount','toAccount','amounts','purpose','actingPositionId'])||
        !line(a.fromAccount)||!line(a.toAccount)||a.fromAccount===a.toAccount||!line(a.purpose,120)||
        !only(a.amounts,['money'])||!Number.isSafeInteger(a.amounts.money)||a.amounts.money<1)return null;
    const original=a.amounts.money,ruling=review?.ruling,n=ruling?.approved??original;
    const x=account(g,f,a.fromAccount),y=account(g,f,a.toAccount);
    const b=auth.pos.treasuryBinding,scope=auth.pos.authorityScope||{},raw=x&&x.book.money;
    if(!x||!y||x.id===y.id||x.book===y.book||x.book.money===y.book.money||
        !b||b.role!=='custodian'||!listOf(b.accountRefs||[b.accountRef],x.ref)||
        !listOf(scope.accountRefs,y.ref)||n>raw.available||y.book.money.stock+n>Number.MAX_SAFE_INTEGER||
        (raw.quota==null?b.allowUnbudgetedInternalTransfer!==true:!num(raw.used)))return null;
    const remaining=raw.quota==null?null:Math.max(0,raw.quota-raw.used);
    const budget=remaining!=null&&original>remaining?{original,quota:raw.quota,used:raw.used,remaining}:null;
    if(budget&&!pilot&&!ruling)return null;
    const budgetReady=!!ruling&&ruling.quota===raw.quota&&ruling.usedBefore===raw.used;
    const rest=signature([nonSilver(x.d),nonSilver(y.d)]);
    const sourceAvailable=raw.available,destAvailable=y.book.money.available;
    const after=[round(raw.stock-n),round(y.book.money.stock+n)],before=[x.m.stock,y.m.stock];
    const label=f.name+'公库 '+x.ref+' → '+y.ref+' 银'+n;
    return {
      text:label+'；原存 '+before.join('、')+'；可用 '+x.m.available+
        (budget?'；当期额度余 '+remaining+'，原笔银 '+original:'')+
        (ruling?'；已明示'+(ruling.kind==='force'?'强准':'改判')+'银 '+ruling.approved+(budgetReady?'':'，现行额度凭据有变'):''),
      budget,review,budgetReady,
      summary:label+'，实存 '+before[0]+'→'+after[0]+'、'+before[1]+'→'+after[1],
      keys:['store:'+x.ref,'store:'+y.ref],scope:[x.def,y.def,x.path,y.path],fact:[x.m,y.m],stocks:after,
      confirm(r,op){
        const xx=account(g,f,x.ref),yy=account(g,f,y.ref);
        const t=one(g._publicTreasuryTransfers,t=>t.id===op.id);
        const z=t&&t.result;
        return op.kind==='public_transfer'&&op.id===r.actionId+':execute'&&t&&t.turn===g.turn&&!t.opening&&
          z&&z.ok&&z.transactionId===op.id&&equal(r.transfer,z)&&z.paid.money===n&&!z.shortfall.money&&
          z.debits.length===1&&z.credits.length===1&&z.debits[0].accountId===x.ref&&z.credits[0].accountId===y.ref&&
          (ruling?equal(z.refereeBudget,budgetActual(p,ruling))&&xx?.book.money.used===ruling.usedAfter&&xx?.book.money.quota===ruling.quota:
            z.refereeBudget===undefined)&&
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
  // Only one publicly recorded, unbound active civil seat. The prior native appointment
  // receipt identifies which existing term of office the original dismissal is about.
  const dismissalFields=['type','kind','positionId','targetId','actingPositionId'];
  function dismissalOrder(a){
    return only(a,dismissalFields)&&a.kind==='dismiss'&&line(a.positionId,512)&&line(a.targetId);
  }
  function priorAppointment(g,f,target,position,holder){
    const id=holder?.appointmentId;
    if(!line(id,180))return null;
    const r=g._npcActionState?.receipts?.[JSON.stringify([id,'execute'])]?.result, refs=r?.operationRefs;
    const op=Array.isArray(refs)&&refs.length===1&&refs[0];
    return r&&r.actionId===id&&r.behaviorType==='appoint'&&r.outcome==='completed'&&r.phase==='execute'&&
      r.targetId===target.id&&r.turn===holder.appointedTurn&&
      op&&op.kind==='office'&&op.actionId===id&&op.organizationId===f.id&&
      op.positionId===position&&op.characterId===target.id?signature(r):null;
  }
  function dismissalSeat(g,p,f,a){
    const H=TM.OfficeHolderState, target=person(g,a.targetId), seat=readSeat(g,f,a.positionId);
    const real=H.position(g,{organizationId:f.id,positionId:a.positionId});
    if(playerSeat(g)?.f!==f||!affiliated(target,f)||!seat||seat.establishedCount!==1||
       !line(seat.position,60)||!line(seat.deptId)||!publicOfficeEffective(g,real,f)||
       !TM.PublicTreasury.unboundPosition(g,real.node,real.pos)||real.node.id!==seat.deptId||
       real.pos.name!==seat.position||!TM.PoliticalActions.authority(person(g,p.actorId),p,'appointment',real)||
       real.pos.powerSeal||real.pos.officeSeal||real.pos.sealId||
       Object.values(real.pos.powers||{}).some(Boolean))return null;
    const book=TM.FactionOffices.assignments(g,target.id);
    const history=real.pos.holderHistory??[];
    if(!book.ok||!Array.isArray(history)||history.some(h=>!obj(h)))return null;
    return {target,seat,real,history,assigned:book.assignments};
  }
  function dismissalAfter(g,p,f,a,scope){
    const now=dismissalSeat(g,p,f,a);
    if(!now)return false;
    const {target,seat,real,history,assigned}=now;
    const [old,targetId,name,previous,historyBefore,others,titles,receipt]=scope;
    return target.id===targetId&&target.name===name&&seat.position===old.position&&seat.dept===old.dept&&seat.deptId===old.deptId&&
      seat.status==='vacant'&&seat.recordedCount===0&&seat.vacancyCount===1&&!seat.holders.length&&!seat.delegates.length&&
      !real.pos.holder&&!real.pos.holderId&&priorAppointment(g,f,target,a.positionId,previous)===receipt&&
      equal(history,[...historyBefore,{characterId:targetId,name,until:g.turn,reason:'npc-dismiss'}])&&
      equal(assigned,others)&&equal([...global._offGetCharOfficeTitles(target)].sort(),titles);
  }
  function dismissal(g,p,f,a){
    if(!dismissalOrder(a)||a.targetId===p.actorId||a.positionId===p.actingPositionId)return null;
    const here=dismissalSeat(g,p,f,a);
    if(!here)return null;
    const {target,seat,real,history,assigned}=here;
    const h=one(TM.OfficeHolderState.read(g,real.pos).holders,x=>x.characterId===a.targetId&&x.char===target);
    const row=h?.row, old=seat.holders[0];
    if(seat.status!=='occupied'||seat.recordedCount!==1||seat.vacancyCount!==0||seat.holders.length!==1||seat.delegates.length||
       !old?.canPerform||old.characterId!==target.id||old.name!==target.name||!evidenceActive(row)||
       !old.appointmentId||row.appointmentId!==old.appointmentId||!Number.isSafeInteger(row.appointedTurn)||
       !TM.OfficeTenure.isCurrentAppointment(g,{pos:real.pos,holder:row}))return null;
    const receipt=priorAppointment(g,f,target,a.positionId,row);
    const ours=one(assigned,x=>x.faction===f.id&&x.positionId===a.positionId&&x.appointmentId===row.appointmentId&&!x.delegated);
    if(!receipt||!ours)return null;
    const others=assigned.filter(x=>x!==ours), title=global._offNormalizeTitleName(seat.position);
    const before=global._offGetCharOfficeTitles(target), titles=before.filter(x=>x!==title).sort();
    if(!title||titles.length+1!==before.length||others.some(x=>x.delegated||x.faction!==f.id||
       global._offNormalizeTitleName(x.position)===title))return null;
    // Clone original mutable history before the native writer appends its receipt.
    const historyBefore=JSON.parse(JSON.stringify(history));
    const previous={appointmentId:row.appointmentId,appointedTurn:row.appointedTurn};
    const scope=[seat,target.id,target.name,previous,historyBefore,others,titles,receipt];
    const label=f.name+' '+seat.dept+'·'+seat.position+'〔'+a.positionId+'〕';
    return {text:label+' 现任 '+target.name+'〔'+target.id+'〕，原任职号 '+row.appointmentId+'；原决定免去这一席',
      summary:label+' 原任 '+target.name+'〔'+target.id+'〕已卸任，此席空出',
      keys:['seat:'+JSON.stringify([f.id,a.positionId]),'char:'+target.id],scope,
      fact:[before,real.pos.powers,real.pos.authorityScope],
      confirm(r,op){return r.behaviorType==='dismiss'&&op.kind==='office'&&op.positionId===a.positionId&&op.organizationId===f.id&&
        op.characterId===target.id&&op.actionId===r.actionId&&r.targetId===target.id&&dismissalAfter(g,p,f,a,scope);}
    };
  }
  // One gameplay rule only: the nominated local treasury's numerical limit.
  const budgetKey='same-side-public-quota/1', num=n=>Number.isFinite(n)&&n>=0;
  function budgetReview(g,p){
    const b=p._refereeBudgetReview,a=p.decision?.actions?.[0],q=b?.ruling, origin=originWitness(p);
    if(!only(b,['schema','actionId','origin','warnedTurn','ruling'])||b.schema!==budgetKey||
        b.actionId!==p.sourceId+':0'||!origin||b.origin!==origin||a?.type!=='fiscal_policy'||
        !Number.isSafeInteger(b.warnedTurn)||b.warnedTurn<p.readyTurn||b.warnedTurn>g.turn)return null;
    if(q===null)return b;
    if(!only(q,['kind','approved','original','reason','turn','quota','usedBefore','usedAfter'])||
        !['force','amend'].includes(q.kind)||q.original!==a.amounts?.money||
        !Number.isSafeInteger(q.approved)||q.approved<1||!line(q.reason,120)||
        !Number.isSafeInteger(q.turn)||q.turn<b.warnedTurn||q.turn>g.turn||
        !num(q.quota)||!num(q.usedBefore)||!num(q.usedAfter)||q.usedAfter<=q.usedBefore||
        q.usedAfter>Number.MAX_SAFE_INTEGER||q.usedAfter!==round(q.usedBefore+q.approved)||
        q.original<=Math.max(0,q.quota-q.usedBefore)||
        (q.kind==='force'?q.approved!==q.original:q.approved>=q.original||q.approved>Math.max(0,q.quota-q.usedBefore)))return null;
    return b;
  }
  function budgetActual(p,ruling){return ruling?{actionId:p.sourceId+':0',...ruling}:null;}
  function rulingFrom(v,input,g){
    const {budgetDecision:kind,budgetReason:reason,budgetAmount}=input,c=v.budget;
    if(!c||!['force','amend'].includes(kind)||!line(reason,120))return null;
    const approved=kind==='force'?c.original:budgetAmount;
    if(!Number.isSafeInteger(approved)||round(c.used+approved)<=c.used||c.used+approved>Number.MAX_SAFE_INTEGER)return null;
    if(kind==='force'&&own(input,'budgetAmount')||kind==='amend'&&
       (!Number.isSafeInteger(approved)||approved<1||approved>c.remaining))return null;
    return {kind,approved,original:c.original,reason,turn:g.turn,quota:c.quota,usedBefore:c.used,usedAfter:round(c.used+approved)};
  }
  const budgetArgs=['matter','source','budgetDecision','budgetReason','budgetAmount'];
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
  // Same live viewpoint for human custody and the closed trial, including while the real transaction is busy.
  function playerSeat(g){
    if(!g||g!==global.GM||!Number.isSafeInteger(g.turn)||g.turn<1)return null;
    const P=TM.PoliticalActions,s=TM.Seat?.of(null,g),id=g.playerCharacterId;
    const a=one(g.chars,x=>x.id===id),f=one(g.facs,x=>x.id===s?.faction?.id);
    if(!a||!f||!s?.isPlayer||s.character?.id!==id||s.character.alive!==true||!P.live(a)||!P.controlled(a,g)||
       ['_extinct','extinct','_destroyed','destroyed','_dissolved','dissolved'].some(k=>f[k])||
       f._dissolvedTurn!=null||['extinct','destroyed','dissolved','abolished'].includes(f.status)||
       a.factionId!==f.id||(a.faction&&![f.id,f.name].includes(a.faction))||(a.factionName&&a.factionName!==f.name)||
       typeof TM.Player?.getCharacter==='function'&&TM.Player.getCharacter(g)!==a||
       (g.currentPlayerCharacterId&&g.currentPlayerCharacterId!==id)||
       [a.status,a._status].some(v=>['dead','missing','fled','captured','captive','exiled','imprisoned','retired','banished','mourning','deposed'].includes(v))||
       (Array.isArray(s.constraints)?s.constraints:[]).some(why=>['dead','deposed','captive','captured','prisoner','imprisoned','mourning','exiled','fled','retired','deposed-ruler','puppet'].includes(why?.id||why?.type||why?.kind||why))||
       ['_dead','_captured','captured','capturedBy','_captive','_retired','retired','_banished','banished','_fled','fled',
         '_fakeDeath','_mourning','_exiled','exiled','missing','_deposed','deposed'].some(k=>a[k]))return null;
    const revoked=g.nativeWorld?.revokedAuthorityCharacters;
    if(revoked!=null&&(!Array.isArray(revoked)||revoked.includes(id)))return null;
    // Seat's sovereign inference has legacy fallbacks; require the same actual faction's named leader as well.
    const heads=[f.leaderId,f.leaderCharacterId].filter(x=>x!=null&&x!=='');
    const ruler=s.ruler===true&&s.channels?.pi?.open===true&&s.channels.pi.level==='full'&&
      (heads.length?heads.every(x=>x===a.id):f.leader===a.name&&one(g.chars,c=>c.name===f.leader)===a)&&
      (!f.leader||f.leader===a.name||f.leader===a.id)&&!f._extinct&&!f.extinct&&!f.dissolved;
    return {g,a,f,ruler,seat:s};
  }
  function evidenceActive(x){
    return publicEntity(x)&&x.enabled!==false&&x.disabled!==true&&!['abolished','disabled','destroyed','retired','captured','revoked'].includes(x.status);
  }
  function publicOfficeEffective(g,row,f){
    return !!row&&openSeat(row.pos,row.node,f)&&[row.pos,row.node].every(x=>
      evidenceActive(x)&&(x.expiresTurn==null||Number.isSafeInteger(x.expiresTurn)&&g.turn<x.expiresTurn))&&
      TM.OfficeTenure?.isCurrentAppointment?.(g,{pos:row.pos})===true;
  }
  // 同一份当前任职证给本人处置及任命前读；旧实名 holderId 可供处置，任命新入口另要求稳定任职号。
  // 只给本位朝局调真实有号官位。目录和查位不返任命权、档案原件或秘密代行关系。
  function officeIndex(g,f){
    const H=TM.OfficeHolderState,scopes=H.scopes(g).filter(s=>s.organizationId===f.id&&s.tree.length);
    if(scopes.length!==1)return null;
    const seen=new Set(),rows=new Map();let repeat=false;
    function visible(x){
      return fiscalPublic(x)&&[x.factionId,x.authorityFactionId,x.factionName,x.faction].every(tag=>
        !tag||tag===f.id||tag===f.name);
    }
    function walk(nodes,parentsVisible){
      for(const node of nodes){
        if(!obj(node)||seen.has(node)){repeat=true;continue;}
        seen.add(node);
        const allowed=parentsVisible&&visible(node);
        for(const pos of Array.isArray(node.positions)?node.positions:[]){
          if(!obj(pos)||!line(pos.id,120))continue;
          const same=rows.get(pos.id)||[];
          same.push({node,pos,allowed:allowed&&visible(pos)});rows.set(pos.id,same);
        }
        for(const sub of [node.subs,node.children])if(Array.isArray(sub))walk(sub,allowed);
      }
    }
    walk(scopes[0].tree,true);
    return repeat?null:rows;
  }
  function officeEntry(g,f,id,rows){
    const H=TM.OfficeHolderState,loc=rows.get(id),hit=loc?.[0];
    if(loc?.length!==1||!hit?.allowed||!line(hit.node.name,60)||!line(hit.pos.name,60))return null;
    const canonical=H.position(g,{organizationId:f.id,positionId:id});
    if(canonical?.node!==hit.node||canonical.pos!==hit.pos)return null;
    const view=readSeat(g,f,id);
    if(!view||view.establishedCount!==1||view.position!==hit.pos.name||view.dept!==hit.node.name)return null;
    const label=view.dept+'·'+view.position;
    let status='仍待核，不作空缺';
    if(view.status==='vacant'&&view.vacancyCount===1&&view.recordedCount===0)status='原册空缺';
    else if(view.status==='vacant-by-rule')status='按制不除，不作可补实缺';
    else if(view.status==='inactive')status='原任职已停用，不作当前实缺';
    else if(view.status==='occupied'&&view.holders.length===1&&view.recordedCount===1){
      const holder=view.holders[0],person=one(g.chars,c=>c.id===holder.characterId);
      const witness=one(H.read(g,hit.pos).holders,h=>h.characterId===holder.characterId&&h.char===person);
      if(person&&witness&&fiscalPublic(person)&&fiscalPublic(witness.row)&&line(holder.name,60)&&
         line(holder.characterId)&&holder.name===person.name&&affiliated(person,f)&&
         TM.OfficeTenure?.isCurrentAppointment?.(g,{pos:hit.pos,holder:witness.row})===true){
        status=holder.name+'〔'+holder.characterId+'〕在任'+
          (holder.canPerform===true?'，当前可履职':holder.canPerform===false?'，暂不能履职':'，履职状态未明');
      }
    }
    return {id,label,status};
  }
  function officeDossier(g,id){
    const f=fiscalReader(g),rows=f&&officeIndex(g,f);
    return rows&&line(id,120)?officeEntry(g,f,id,rows):null;
  }
  function officeCatalogue(g,page){
    const f=fiscalReader(g),rows=f&&officeIndex(g,f);
    if(!rows||!Number.isSafeInteger(page)||page<1||page>9999)return null;
    const refs=[...rows].filter(([,r])=>r.length===1&&r[0].allowed).map(([id])=>id).sort();
    const step=8,start=(page-1)*step;
    return {rows:refs.slice(start,start+step).map(id=>officeEntry(g,f,id,rows)).filter(Boolean).map(q=>({id:q.id,label:q.label})),
      next:refs.length>start+step&&page<9999?page+1:null};
  }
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
    if(!(a.kind==='appoint'||dismissalOrder(a))||!line(a.positionId,512)||!line(a.targetId))return false;
    const seat=TM.OfficeHolderState.positions(g,{positionId:a.positionId});
    if(seat.length!==1||seat[0].organizationId!==p.organizationId)return dismissalOrder(a);
    const pos=seat[0].pos;
    if(pos.appointmentId===id)return false;
    for(const rows of [pos.actualHolders,pos.holderHistory]){
      if(rows==null)continue;
      if(!Array.isArray(rows)||rows.some(h=>!obj(h)||h.appointmentId===id||h.sourceActionId===id))return false;
    }
    if(dismissalOrder(a))return true; // A named old term is checked separately; no receipts means still waiting, not executed.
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
  function inspect(g,p,register,parked,revisit){
    const st=g&&g._npcActionState;
    if(!st||st.version!==2||!obj(st.receipts)||!obj(st.schedule)||
        (p&&p._refereeCustody===trialOwner&&st.refereeDispositions!=null&&!obj(st.refereeDispositions))||
        !obj(p)||!only(p,['sourceId','actorId','organizationId','actingPositionId','authorityRef','knownProposals',
                          'turn','readyTurn','status','decision','worldId','_reviewProof','_refereeCustody','_refereeOrigin','_refereeBudgetReview'])||
        own(p,'_refereeCustody')&&p._refereeCustody!==trialOwner||
        !/^[A-Za-z0-9_.:/-]{1,180}$/.test(p.sourceId)||!line(p.sourceId,180)||/^(npcact|npccard|political-plan):/.test(p.sourceId)||
        one(st.politicalPending,x=>x.sourceId===p.sourceId)!==p||p.status!==(parked?'referee_held':'waiting')||p.authorityRef||
        !line(p.actorId)||!line(p.actingPositionId)||!line(p.organizationId)||
        !line(p.worldId)||p.worldId!==(g._campaignId||g.sid)||!Number.isSafeInteger(p.turn)||p.turn<1||
        !Number.isSafeInteger(p.readyTurn)||p.readyTurn!==p.turn+1)return null;
    const late=revisit===true&&g.turn>p.readyTurn;
    if(late){
      // The original review day is not an ongoing grant. A real referee
      // transaction may reconsider only the original unchanged live proof.
      if(p._refereeCustody!==trialOwner||!originWitness(p)||own(st.refereeDispositions||{},p.sourceId))return null;
    }else if(g.turn!==(register?p.turn:p.readyTurn))return null;
    const d=p.decision,id=p.sourceId+':0';
    const hasBudget=own(p,'_refereeBudgetReview'),review=hasBudget?budgetReview(g,p):null;
    if(hasBudget&&(!review||revisit!==true||p._refereeCustody!==trialOwner))return null;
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
    const pilot=money&&revisit===true&&p._refereeCustody===trialOwner&&!!originWitness(p)&&!own(st.refereeDispositions||{},p.sourceId);
    const remove=a.type==='office_change'&&a.kind==='dismiss';
    const v=money?transfer(g,p,f,a,auth,pilot,review):remove?dismissal(g,p,f,a):appointment(g,p,f,a,auth);
    if(!v)return null;
    // 登记的原决定、世界、经办人及职权、实体对象不可换。钱余可变，须在动笔前重新调卷。
    const { _reviewProof, _refereeBudgetReview, ...record }=p;
    if(parked) record.status='waiting'; // Compare the exact original, not a new signature or deadline.
    const proof=signature([1,record,...idCard.proof,v.scope]);
    if(!register&&_reviewProof!==proof)return null;
    return Object.assign(v,{id,proof,tool:remove?'dismissOfficeHolder':tools[a.type],key:'queuedAction:'+p.sourceId,
      signature:signature([proof,g.turn,v.fact]),text:actor.name+'〔'+p.actorId+'〕经办：'+v.text});
  }
  function view(ref){
    const g=global.GM,p=one(g&&g._npcActionState&&g._npcActionState.politicalPending,x=>x.sourceId===ref);
    try{return p&&p._reviewProof?inspect(g,p,false):null;}catch(_){return null;}
  }
  function viewInTurn(ref,ctx){
    try{
      const g=global.GM,p=one(g?._npcActionState?.politicalPending,x=>x.sourceId===ref);
      return p?._reviewProof&&R.Turn.current(ctx)?.g===g?inspect(g,p,false,false,true):null;
    }catch(_){return null;}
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
        properties:{matter:{type:'string'},source:{type:'string'},...(tool==='transferPublic'?{
          budgetDecision:{type:'string',enum:['force','amend'],description:'额度规则提醒后，明示强准原额或改判额度内小额'},
          budgetReason:{type:'string',description:'明示裁定的游戏内缘由，1 到 120 字'},
          budgetAmount:{type:'integer',description:'只在改判时给额度内实付额；强准一律照原额'}
        }:{})}},
      look(input,kit,how){
        const fields=tool==='transferPublic'?budgetArgs:['matter','source'];
        const v=only(input,fields)&&R.Intake.pendingView(how.ctx.docket,input.source);
        if(!v||v.tool!==tool||!R.Intake.matches(intake,how.ctx,input.matter,input.source,v.proof))
          return {stop:{ok:false,reason:'非本案已登记且到期的唯一决定、原凭据过期或已处理'}};
        return {keys:[v.key],v};
      },
      run(input,kit,how){
        let v=how.look.v;
        const ctx=how.ctx,g=global.GM,packet=one(g._npcActionState.politicalPending,p=>p.sourceId===input.source);
        const ticket={},id=v.id, explicit=budgetArgs.slice(2).some(k=>own(input,k));
        if(!packet||!/^r[1-9]\d{0,9}$/.test(ctx.receiptId))return {ok:false,reason:'缺少有效凭据'};
        let review=v.review;
        if(v.budget||review?.ruling){
          if(!review){
            packet._refereeBudgetReview={schema:budgetKey,actionId:id,origin:originWitness(packet),warnedTurn:g.turn,ruling:null};
            return {ok:false,reason:'额度规则提醒：原付额超过当期额度；可明示强准原额，或改判额度内的数额。'};
          }
          if(!review.ruling){
            if(!explicit)return {ok:false,reason:'原案待裁定，未支付'};
            const ruling=rulingFrom(v,input,g);
            if(!ruling)return {ok:false,reason:'未形成明确的强准或改判，未支付'};
            review={...review,ruling};
            packet._refereeBudgetReview=review;
            v=R.Intake.pendingView(ctx.docket,input.source);
          }else if(explicit&&(input.budgetDecision!==review.ruling.kind||input.budgetReason!==review.ruling.reason||
              (input.budgetDecision==='amend'?input.budgetAmount!==review.ruling.approved:own(input,'budgetAmount'))))
            return {ok:false,reason:'已有明确原裁定，不改已定参数；未再次支付'};
          if(!v?.budgetReady)return {ok:false,reason:'裁定保留，当前账据与审批时已不同，未支付'};
        }else if(explicit)return {ok:false,reason:'本案没有这类额度争议，不改原定付额'};
        tickets.set(ticket,{id,packet,matter:input.matter,receipt:ctx.receiptId,budget:review?.ruling||null,confirm(world,r){
          const refs=r.operationRefs;
          return world===g&&packet.status==='waiting'&&packet._reviewProof===v.proof&&r.outcome==='completed'&&
            (!review?.ruling||budgetReview(g,packet)?.ruling===review.ruling)&&r.turn===g.turn&&r.actorId===packet.actorId&&r.phase==='execute'&&r.actingPositionId===packet.actingPositionId&&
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
      const g=global.GM,{_reviewProof,_refereeBudgetReview,result,...record}=p;
      const orig=JSON.parse(_reviewProof),id=p.sourceId+':0',a=p.decision.actions[0];
      record.status='waiting';
      const idCard=issuer(g,p,a);
      if(!idCard||!equal(idCard.proof,orig.slice(2,-1))||!equal(record,orig[1])||result.actions!==1||result.attemptedActions!==1||
          !equal(result.results,[r])||row.fact!==signature(r)||r.actorId!==p.actorId||r.phase!=='execute'||
          r.turn!==g.turn||r.actingPositionId!==p.actingPositionId||!equal(r.operationRefs,[row.operation]))return false;
      // 实办后，不能再用“空位/钱足”作可见性凭证。核原经办、现任与同一份原始回执。
      const {f,actor}=idCard,scope=orig[orig.length-1];
      if(a.type==='office_change'){
        if(dismissalOrder(a)){
          const op=row.operation;
          return r.behaviorType==='dismiss'&&r.targetId===a.targetId&&op.kind==='office'&&
            op.positionId===a.positionId&&op.organizationId===f.id&&op.characterId===a.targetId&&op.actionId===id&&
            dismissalAfter(g,p,f,a,scope);
        }
        const seat=readSeat(g,f,a.positionId),h=seat&&seat.holders[0],target=person(g,a.targetId);
        const real=TM.OfficeHolderState.position(g,{organizationId:f.id,positionId:a.positionId});
        return real&&openSeat(real.pos,real.node,f)&&TM.PublicTreasury.unboundPosition(g,real.node,real.pos)&&
          TM.PoliticalActions.authority(actor,p,'appointment',real)&&affiliated(target,f)&&target.name===scope[2]&&
          seat&&seat.position===scope[0].position&&seat.dept===scope[0].dept&&seat.deptId===scope[0].deptId&&
          seat.status==='occupied'&&seat.recordedCount===1&&h&&h.characterId===a.targetId&&h.appointmentId===id;
      }
      const t=one(g._publicTreasuryTransfers,x=>x.id===id+':execute');
      const x=account(g,f,a.fromAccount),y=account(g,f,a.toAccount);
      const review=_refereeBudgetReview?budgetReview(g,p):null,ruling=review?.ruling;
      if(_refereeBudgetReview&&!review||!equal(r.transfer?.refereeBudget??null,budgetActual(p,ruling)))return false;
      return publicEntity(t)&&t.turn===g.turn&&equal(t.result,r.transfer)&&
        r.transfer?.paid?.money===(ruling?.approved??a.amounts.money)&&!r.transfer.shortfall?.money&&x&&y&&
        (!ruling||x.book.money.quota===ruling.quota&&x.book.money.used===ruling.usedAfter)&&
        equal([x.def,y.def,x.path,y.path],scope)&&equal([x.m.stock,y.m.stock],row.stocks);
    }catch(_){return false;}
  }
  function kinds(intake){
    return [make(intake,'transferPublic','同方地方实体公库转拨'),make(intake,'fillVacancy','补一个实缺'),make(intake,'dismissOfficeHolder','执行本方原单员位免任')];
  }
  R.Pending={view,viewInTurn,plan,planForTrial,bindPlan,capture,take,kinds,verify,originWitness,neverExecuted,budgetReview,canResume,playerSeat,appointmentPreflight,liveOfficeEvidence,fiscalReader,centralBook,fiscalDossier,fiscalCatalogue,localReader,localDossier,localCatalogue,officeDossier,officeCatalogue,
    trialOwned:p=>!!p&&p._refereeCustody===trialOwner};
})(typeof window!=='undefined'?window:globalThis);
