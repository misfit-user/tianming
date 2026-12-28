// 边报。眼前所见经传递才进入军议。只留规模区间，不保存敌军花名、原数或敌方的打算。
(function(root){
  'use strict';
  const TM=root.TM=root.TM||{},AI=TM.LocalStrategy;
  const {known,list,finite,cmp,key}=AI;
  let council=null;
  const owner=r=>r?.currentOwner||r?.owner||r?.factionId;
  const matches=(f,id)=>id!=null&&(f?.id===id||f?.name===id);
  const day=g=>Math.floor(AI.today(g));
  function ledger(g){
    const x=g?._npcActionState?.fieldReports;
    return x?.version===1&&Array.isArray(x.messages)?x:null;
  }
  function active(a){
    return known(a)&&a.id&&!a.disbanded&&!a.destroyed&&!a.dispersed&&!a.routed&&a.soldiers>0&&!a._revoltBand&&
      !['disbanded','routed'].includes(a.state);
  }
  function stationed(a,g){
    return active(a)&&!a.destination&&a.state!=='marching'&&!TM.ArmyMarch.activeOrder(a,g)&&!a._inBattle;
  }
  function location(a,g){return String(root.TMMapLocations.read(a,'army',g)?.regionId||'');}
  function adjacent(from,to){
    const edges=list(from?.routeEdges);
    const id=x=>!!to&&x!=null&&[to.id,to.name].some(v=>v!=null&&String(v)===String(x));
    if(edges.length)return edges.some(x=>x&&x.available!==false&&id(typeof x==='object'?x.to??x.target??x.id:x));
    return list(from?.neighbors).some(id);
  }
  function bracket(n,careful){
    if(!(n>0))return {low:0,high:null};
    const step=n<2000?500:n<10000?2000:n<50000?5000:10000;
    const size=careful?step/2:step;
    return {low:Math.floor(n/size)*size,high:(Math.floor(n/size)+1)*size};
  }
  function estimate(g,f,r){
    if(!AI.enabled()||!known(f)||!f.id||!known(r)||r.id==null)return null;
    const now=day(g),rows=list(ledger(g)?.messages).filter(m=>m&&m.orgId===f.id&&m.regionId===String(r.id)&&
      m.owner===owner(r)&&m.observed<=m.deliver&&m.deliver<=now&&now<=m.expires&&m.observed>=0&&
      m.id&&m.sourceArmyId&&Number.isFinite(m.low)&&m.low>=0&&(m.high===null||Number.isFinite(m.high)&&m.high>m.low));
    rows.sort((a,b)=>b.observed-a.observed||Number(b.checked)-Number(a.checked)||cmp(a.id,b.id));
    if(!rows.length)return null;
    const recent=rows[0],checked=rows.find(m=>m.checked&&recent.observed-m.observed<=3),best=checked||recent;
    const second=rows.find(m=>m.sourceArmyId!==best.sourceArmyId&&m.postId!==best.postId&&Math.abs(best.observed-m.observed)<=3);
    const inconsistent=second&&(best.high==null||second.high==null?best.high!==second.high:
      best.high<=second.low||second.high<=best.low);
    const age=now-best.observed,source=checked?'checked':inconsistent?'conflict':second?'corroborated':'patrol';
    const confidence=Math.max(.1,(checked ? .92 : inconsistent ? .35 : second ? .83 : .61)-Math.max(0,age-3)*.022);
    const high=inconsistent&&!checked?Math.max(second.high||0,best.high||0)||null:best.high;
    const low=inconsistent&&!checked?Math.min(second.low,best.low):best.low;
    return {observed:best.observed,delivered:best.deliver,expires:best.expires,source,age,confidence,low,high,
      estimate:high==null?null:Math.round(high*.65+low*.35)};
  }
  function view(g,f,region){
    const row=estimate(g,f,region);
    if(!row)return null;
    const what=row.high==null?'未辨出成队人马，不能据此认定空城':'约'+row.low+'至'+row.high+'人';
    const how={checked:'专人复核',patrol:'一处边哨',conflict:'两处说法不一',corroborated:'两处边哨相符'}[row.source];
    return {name:region.name,id:String(region.id),what,how,age:row.age,observed:row.observed,delivered:row.delivered,expires:row.expires};
  }
  function sighting(g,post,a,target,f,now,careful,byPlace){
    let sum=0;
    for(const other of byPlace.get(String(target.id))||[]){
      if(!active(other)||!matches(f,other.factionId||other.faction)||other.concealed||other.camouflaged)continue;
      const show=careful||!stationed(other,g)?1:council?.displayScale(g,other)||1;
      sum+=finite(other.soldiers)*show;
    }
    const delay=Math.max(1,Math.min(15,Math.ceil(finite(a.commandChain?.dispatchDays,1))));
    const scale=g.clock?.enabled?1:Math.max(1,finite(root.getTurnDays?.()??root.P?.time?.daysPerTurn,30));
    const deliver=now+delay;
    return {observed:now,deliver,expires:deliver+Math.max(9,Math.min(60,scale+4)),receivedAt:null,
      checked:careful,sourceArmyId:a.id,postId:String(post.id),regionId:String(target.id),owner:owner(target),...bracket(sum,careful)};
  }
  function tick(g){
    if(g!==root.GM||!AI.enabled()||!g.running||g.gameOver||g.over||g._loadHydrationPending||
       !TM.NPC?.ActionLedger||!root.TMMapLocations||!TM.ArmyMarch?.usable?.(g)||!TM.LocalArmyAI||TM.Referee?.Rehearsal?.partition?.())return;
    const old=ledger(g),now=day(g);
    if(old?.day===now||!old&&g._npcActionState?.fieldReports!=null)return;
    const wars=TM.LocalArmyAI.wars(g);
    const missions=council?.scouts(g)||[];
    if(!missions.length&&!wars.size&&!old)return;
    const index=TM.LocalArmyAI.mapIndex(g),byPlace=new Map(),roster=new Map(),orgs=new Map();
    const put=(m,k,v)=>{if(k)m.set(k,m.has(k)?null:v);};
    for(const f of list(g.facs).filter(x=>known(x)&&x.id&&!x.destroyed&&!x.eliminated)){
      put(orgs,f.id,f);if(f.name!==f.id)put(orgs,f.name,f);
    }
    for(const a of list(g.armies))if(active(a))put(roster,a.id,a);
    const all=[...roster.values()].filter(Boolean).sort((a,b)=>cmp(a.id,b.id));
    for(const a of all){
      const id=location(a,g);
      if(!id)continue;
      if(!byPlace.has(id))byPlace.set(id,[]);
      byPlace.get(id).push(a);
    }
    const rows=list(old?.messages).filter(x=>x&&x.observed<=now).map(m=>{
      if((m.receivedAt===null||m.receivedAt===undefined&&old.day<m.deliver)&&now>=m.deliver){
        const span=Math.max(0,m.expires-m.deliver);
        return {...m,receivedAt:now,expires:Math.max(m.expires,now+span)};
      }
      return m;
    }).filter(x=>x.expires>=now);
    const sent=new Set(rows.filter(m=>now-m.observed<5).map(m=>key(m.orgId,m.postId,m.regionId)));
    function observe(a,post,t,org,careful,requestId){
      const foe=orgs.get(owner(t)),stamp=key(org?.id,post?.id,t?.id);
      if(!org||!foe||foe===org||!known(t)||!known(post)||!matches(org,owner(post))||!adjacent(post,t))return null;
      if(!careful&&(sent.has(stamp)||!wars.get(org.id)?.includes(foe)))return null;
      const record=sighting(g,post,a,t,foe,now,careful,byPlace);
      const id=key('report',org.id,a.id,t.id,now,requestId);
      rows.push({...record,id,orgId:org.id,requestId});
      sent.add(stamp);
      return {id,deliver:record.deliver};
    }
    for(const order of missions){
      if(now<order.inspectDay)continue;
      const a=roster.get(order.armyId),post=index.byId.get(order.postId),t=index.byId.get(order.targetId);
      const org=orgs.get(order.orgId);
      const answer=a&&stationed(a,g)&&matches(org,a.factionId||a.faction)&&location(a,g)===order.postId&&
        owner(t)===order.targetOwner&&observe(a,post,t,org,true,order.id);
      council.recordReport(g,order,answer||null);
    }
    // 常规边哨留在本方辖地，只有驻军能报相邻交战地。行军和隐蔽部队均无远程探知。
    let budget=24;
    for(const a of all){
      if(!budget)break;
      const f=orgs.get(a.factionId||a.faction);
      if(!f||!wars.has(f.id)||!stationed(a,g)||TM.LocalArmyAI.supplies(a).ratio<25)continue;
      const post=index.byId.get(location(a,g));if(!known(post)||!matches(f,owner(post)))continue;
      const edges=list(post.routeEdges).length?post.routeEdges:post.neighbors;
      const front=list(edges).map(e=>e&&typeof e==='object'?e.to??e.target??e.id:e).map(id=>index.byId.get(String(id))||index.byName.get(id))
        .filter(x=>known(x)&&index.byId.get(String(x.id))===x).sort((x,y)=>cmp(x.id,y.id));
      for(const r of front)if(observe(a,post,r,f,false,null)){budget--;break;}
    }
    TM.NPC.ActionLedger.state(g).fieldReports={version:1,day:now,messages:rows.slice(-320)};
  }
  TM.FieldReports=Object.freeze({tick,estimate,view,adjacent,stationed,location,register(provider){council=provider;}});
})(typeof window==='undefined'?globalThis:window);
