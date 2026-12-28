// 玩家明授的边防常令。定军、定人、定地、定额，只能动用一次；实际起行仍经军权和行军账。
(function(root){
  'use strict';
  const TM=root.TM=root.TM||{},S=TM.LocalStrategy,R=TM.FieldReports;
  const {list,finite,known,cmp,key}=S,L=()=>TM.NPC.ActionLedger,B=()=>TM.PoliticalActions;
  const modes={relief:'临警增援',inspect:'复核边报',display:'虚张旗鼓',conceal:'收旗隐势'};
  const labels={sent:'令已发',standing:'候警',checking:'查探中',showing:'部署中',marching:'已发兵',arrived:'已抵达',
    recalled:'已撤销',refused:'未奉行',stopped:'中止',expired:'期满',reported:'已回报',completed:'已结束',waiting:'候复核'};
  const liveOrder=o=>['sent','standing','checking','showing','marching','waiting'].includes(o.status);
  const day=g=>Math.floor(S.today(g));
  const step=g=>g.clock?.enabled?1:Math.max(1,Math.ceil(finite(root.getTurnDays?.()??root.P?.time?.daysPerTurn,30)));
  const match=(f,id)=>!!f&&id!=null&&(id===f.id||id===f.name);
  const owner=r=>r?.currentOwner||r?.owner||r?.factionId;
  const ready=g=>g&&g===root.GM&&g.running&&!g._loadHydrationPending&&!g.gameOver&&!g.over&&!TM.Referee?.Rehearsal?.partition?.();
  const tokens=new WeakMap();
  function read(g){
    const st=g?._npcActionState?.fieldCouncil;
    return st?.version===1&&Number.isSafeInteger(st.sequence)&&st.sequence>=0&&Array.isArray(st.orders)&&st.orders.every(x=>x&&x.id&&x.armyId&&x.orgId)?st:null;
  }
  function valid(g){return g._npcActionState?.fieldCouncil==null||!!read(g);}
  function byId(g,kind,id){return id&&B().resolve(kind,{id},g);}
  function chief(g,ch,org){
    if(!ch?.id||!org||!B().live(ch)||ch.captured||ch._captured||ch._exiled||org.eliminated||org.destroyed)return false;
    if(ch.factionId&&!match(org,ch.factionId))return false;
    if(org.leaderId)return org.leaderId===ch.id;
    return !!org.leader&&org.leader===ch.name&&B().resolve('character',{name:org.leader},g)===ch;
  }
  function player(g){
    const p=TM.Player?.getCharacter?.(g)||list(g.chars).find(c=>c&&L().isCurrentPlayer(c,g));
    if(!p?.id||byId(g,'character',p.id)!==p||!B().controlled(p,g)||!L().isCurrentPlayer(p,g))return null;
    const seat=TM.Seat?.of?.(undefined,g);
    if(seat&&(!seat.isPlayer||!seat.ruler||seat.character?.id!==p.id))return null;
    return p;
  }
  function command(g,a){
    const authority=TM.CommandAuthority;
    if(authority.enabled(a)){
      const holders=authority.holders(a);
      if(holders.length!==1)return null;
      return byId(g,'character',holders[0].id);
    }
    return a.commanderId?byId(g,'character',a.commanderId):a.commander?B().resolve('character',{name:a.commander},g):null;
  }
  function stamp(a){
    return key(a.commanderId,a.commander,TM.CommandAuthority.basis(a),a.commandChain?.mode,
      list(a.commandChain?.custodians).map(x=>x?.characterId||x?.name).sort(cmp),a.commandChain?.dispatchDays);
  }
  function bind(g,a,issuer){
    if(!issuer||!a?.id||!known(a)||a.disbanded||a.destroyed||a.dispersed||a.isPlayer||a.playerControlled||
       byId(g,'army',a.id)!==a)return null;
    const org=B().resolve('organization',a.factionId||a.faction,g);
    if(!org||!known(org)||!chief(g,issuer,org)||a.factionId&&a.faction&&!match(org,a.faction))return null;
    return {org,issuer,a,captain:command(g,a)};
  }
  function authorized({org,captain},g){
    return captain&&known(captain)&&B().live(captain)&&!B().controlled(captain,g)&&!L().isCurrentPlayer(captain,g)&&
      !captain.captured&&!captain._captured&&!captain._exiled&&!captain._mourning&&match(org,captain.factionId||captain.faction);
  }
  function occupied(g,a){
    return !R.stationed(a,g)||['battle','siege','engaged','fighting'].includes(a.state)||
      list(g.commandOrders).some(o=>o&&o.armyId===a.id&&['pending','delayed'].includes(o.status));
  }
  function here(g,a){
    const x=TM.MapRouteDays.resolveRegion(g.mapData||g.map,R.location(a,g));
    return x.status==='resolved'&&known(x.region)?x.region:null;
  }
  function courts(g,ctx,post){
    const index=TM.LocalArmyAI.mapIndex(g),ally=[],border=[],reports=[];
    for(const r of index.rows.slice().sort((a,b)=>cmp(a.name,b.name)||cmp(a.id,b.id))){
      if(r===post)continue;
      const own=match(ctx.org,owner(r));
      if(own)ally.push({id:String(r.id),name:r.name});
      else if(post&&R.adjacent(post,r)&&owner(r)&&list(g.facs).some(f=>known(f)&&match(f,owner(r)))){
        border.push({id:String(r.id),name:r.name});
      }
      const report=!own&&R.view(g,ctx.org,r);
      if(report)reports.push(report);
    }
    return {ally,border,reports:reports.sort((a,b)=>a.age-b.age||cmp(a.id,b.id)).slice(0,20)};
  }
  function last(g,a){return read(g)?.orders.slice().reverse().find(o=>o.armyId===a.id);}
  function describe(g,a){
    if(!ready(g)||!valid(g)||!TM.ArmyMarch?.usable(g))return null;
    const ctx=bind(g,a,player(g));
    if(!ctx)return null;
    const now=day(g),post=here(g,a),st=read(g),prior=last(g,a);
    const current=prior&&prior.orgId===ctx.org.id&&prior.issuerId===ctx.issuer.id&&liveOrder(prior)?prior:null;
    let reason='';
    if(!S.enabled())reason='人物与势力自主筹划已关闭';
    else if(!root.MarchSystem?._getConfig?.().enabled)reason='行军系统未启用';
    else if(!post||!match(ctx.org,owner(post)))reason='须先核实本军驻守的本方地块';
    else if(!authorized(ctx,g))reason='须有一位在任、可独立承令的掌兵者';
    else if(occupied(g,a))reason='本军另有军令或正值行军、接战';
    else if(current)reason='本军已有在办的边令';
    const history=list(st?.orders).filter(o=>o.armyId===a.id&&o.orgId===ctx.org.id&&o.issuerId===ctx.issuer.id).slice(-6).reverse()
      .map(o=>{
        const waiting=now<o.notifyDay&&o.status!=='recalled';
        return {id:o.id,kind:modes[o.kind],sent:o.sent,until:o.until,target:o.targetName,
          status:waiting?'候军报':labels[o.status],note:waiting?'此事尚待回报':o.note,
          limits:o.kind==='relief'?{max:o.maxSoldiers,keep:o.keep,maxDays:o.maxDays,trigger:o.trigger}:null};
      });
    const token=Object.freeze({});
    tokens.set(token,{lease:L().capture(),armyId:a.id,captain:ctx.captain?.id,basis:stamp(a),issuerId:ctx.issuer.id,orgId:ctx.org.id,
      postId:post&&String(post.id),now,priorId:prior?.id,revision:st?.sequence||0});
    return {token,reason,commander:ctx.captain?.name||'',post:post?.name||'',day:now,history,
      revoke:!!current&&current.status!=='marching',...courts(g,ctx,post)};
  }
  function number(v,low,high){return Number.isSafeInteger(v)&&v>=low&&v<=high;}
  function proof(g,o){
    const from=byId(g,'character',o.issuerId),a=byId(g,'army',o.armyId),ctx=bind(g,a,from);
    if(!ctx||ctx.org.id!==o.orgId||!authorized(ctx,g)||ctx.captain.id!==o.captainId||stamp(a)!==o.basis||
       occupied(g,a)||R.location(a,g)!==o.postId||!match(ctx.org,owner(here(g,a))))return null;
    return ctx;
  }
  function paper(g,ctx,snap,input){
    const {org,a,captain,issuer}=ctx,k=input?.kind,now=day(g),prev=last(g,a);
    if(k==='revoke'){
      if(!prev||!liveOrder(prev)||prev.status==='marching'||prev.orgId!==org.id||prev.issuerId!==issuer.id)return {error:'此令已不能撤回'};
      return {revoke:prev.id};
    }
    if(!Object.hasOwn(modes,k)||!S.enabled()||!root.MarchSystem?._getConfig?.().enabled||!authorized(ctx,g)||
      occupied(g,a)||prev&&liveOrder(prev))return {error:'须核实名义、军令与掌兵者'};
    if(list(read(g)?.orders).filter(liveOrder).length>=64)return {error:'已有过多军令待复'};
    const post=here(g,a);
    if(!post||!match(org,owner(post)))return {error:'本军未驻守本方地块'};
    const scale=step(g),wait=Math.max(1,Math.ceil(finite(a.commandChain?.dispatchDays,1)));
    const deliver=now+wait;
    const order={kind:k,status:'sent',orgId:org.id,issuerId:issuer.id,captainId:captain.id,armyId:a.id,basis:snap.basis,postId:snap.postId,
      sent:now,deliver,wait,tickStep:scale,notifyDay:deliver,until:deliver+Math.max(7,3*scale),note:'令已发，尚未到军'};
    if(k==='inspect'||k==='relief'){
      const hit=TM.MapRouteDays.resolveRegion(g.mapData||g.map,input.targetId);
      const t=hit.status==='resolved'&&hit.region;
      if(!t||!known(t)||!owner(t)||String(t.id)!==input.targetId||t===post)return {error:'请指定明确的另一处地块'};
      if(k==='inspect'&&(match(org,owner(t))||!R.adjacent(post,t)||!list(g.facs).some(f=>known(f)&&match(f,owner(t)))))return {error:'只能查探相邻的外方地块'};
      Object.assign(order,{targetId:String(t.id),targetName:t.name,targetOwner:owner(t)});
      if(k==='relief'){
        if(!match(org,owner(t)))return {error:'常令只准接应本方守地'};
        if(!number(input.maxSoldiers,1,10000000)||!number(input.keep,0,10000000)||!number(input.maxDays,1,60)||
          ![30,60,90,180].includes(input.term)||!['siege','danger'].includes(input.trigger))return {error:'请核对兵额、留守、行期与有效期限'};
        const p=TM.ArmyMarch.plan(a,t.name,g);
        if(!p.ok||String(p.toRegionId)!==order.targetId)return {error:'当前无可核实的行军路线'};
        Object.assign(order,{maxSoldiers:input.maxSoldiers,keep:input.keep,maxDays:input.maxDays,until:deliver+input.term,trigger:input.trigger});
      }
    }
    return order;
  }
  function store(g){
    const st=L().state(g);
    if(!st.fieldCouncil)st.fieldCouncil={version:1,sequence:0,orders:[]};
    return st.fieldCouncil;
  }
  const result=(outcome,reason,operationRefs=[])=>({outcome,reason,operationRefs});
  function submit(token,input){
    const snap=tokens.get(token),g=root.GM;
    const fail=reason=>({ok:false,reason});
    if(!snap||!L().current(snap.lease)||!ready(g)||!valid(g)||g.busy||g._endTurnBusy||day(g)!==snap.now)
      return fail('军情或存档已变，请重新打开军籍');
    const a=byId(g,'army',snap.armyId),ctx=bind(g,a,player(g)),seq=read(g)?.sequence||0;
    if(!ctx||seq!==snap.revision||snap.orgId!==ctx.org.id||snap.issuerId!==ctx.issuer.id||snap.priorId!==last(g,a)?.id||
      snap.captain!==ctx.captain?.id||snap.basis!==stamp(a)||snap.postId!==R.location(a,g))
      return fail('发令者、驻地或掌兵人已有变化');
    const order=paper(g,ctx,snap,input);
    if(order.error)return fail(order.error);
    const actionId='field:'+String(seq+1);
    const d={actionId,actorId:ctx.issuer.id,behaviorType:'military_order',targetType:'army',armyId:a.id,
      organizationId:ctx.org.id,decision:input.kind,scope:order,intent:order.revoke?'撤销未执行的边令':modes[order.kind]};
    const receipt=L().executeHuman(ctx.issuer,d,{_npcLease:snap.lease},()=>{
      const st=store(g);
      if(st.sequence!==seq)return result('blocked','军令已变');
      st.sequence++;
      if(order.revoke){
        const target=st.orders.find(o=>o.id===order.revoke);
        if(!target||!liveOrder(target)||target.status==='marching')return result('blocked','此令已不能撤回');
        target.status='recalled';target.revokedBy=actionId;target.note='已撤回，未再按此令发兵';target.notifyDay=snap.now;
        return result('completed',target.note,[{kind:'field_order',id:target.id,event:'revoke'}]);
      }
      const row={...order,id:actionId};
      st.orders.push(row);
      if(st.orders.length>144){
        const kept=new Set(st.orders.filter(x=>!liveOrder(x)).slice(-72));
        st.orders=st.orders.filter(x=>liveOrder(x)||kept.has(x));
      }
      return result('submitted','已发令，须待军中实收',[{kind:'field_order',id:actionId,event:'issue'}]);
    });
    const ok=['submitted','completed'].includes(receipt?.outcome)&&!receipt.duplicate;
    if(ok)tokens.delete(token);
    return {ok,id:ok?actionId:null,reason:receipt?.reason||'未能登记军令'};
  }
  function verify(ref,d,actor,g,before){
    if(!ref.id||d.behaviorType!=='military_order'||actor.id!==d.actorId)return false;
    const row=read(g)?.orders.find(x=>x.id===ref.id),prev=read(before)?.orders.find(x=>x.id===ref.id);
    if(!row||row.armyId!==d.armyId||row.orgId!==d.organizationId)return false;
    if(ref.event==='issue')return !prev&&row.status==='sent'&&row.issuerId===actor.id&&row.id===d.actionId&&row.kind===d.decision;
    if(ref.event==='revoke')return !!prev&&liveOrder(prev)&&prev.status!=='marching'&&row.status==='recalled'&&
      row.issuerId===actor.id&&row.revokedBy===d.actionId;
    return !!prev&&liveOrder(prev)&&row.captainId===actor.id&&row.signed===d.actionId&&
      prev.signed!==d.actionId&&row.status===ref.event;
  }
  function update(o,now,status,note){
    o.status=status;o.note=note;o.changed=now;o.notifyDay=now+o.wait;
  }
  function checkAid(g,o,ctx,t){
    const a=ctx.a,post=here(g,a),A=TM.LocalArmyAI;
    if(!t||!post||!known(t)||!match(ctx.org,owner(t)))return {stop:'接应地已易主或失去确报'};
    const area=A.mapIndex(g).areas.get(t);
    const risk=Math.max(A.pressure(t),area?A.pressure(area):0);
    if(!t.underSiege&&!area?.underSiege&&(o.trigger==='siege'||risk<75))return null;
    if(post.underSiege||A.pressure(post)>=65)return {wait:'本营告急，暂不外调'};
    if(!Number.isSafeInteger(a.soldiers)||a.soldiers<1||a.soldiers>o.maxSoldiers)return {wait:'全军出动会超出所授兵额，不得擅分兵'};
    const others=list(g.armies).filter(b=>b&&b!==a&&b.id&&b.id!==a.id&&known(b)&&match(ctx.org,b.factionId||b.faction)&&
      byId(g,'army',b.id)===b&&!occupied(g,b));
    const border=list((g.mapData||g.map).regions).some(r=>known(r)&&owner(r)&&!match(ctx.org,owner(r))&&R.adjacent(post,r));
    const keep=Math.max(o.keep,finite(post.garrisonRequired),border||match({id:post.id,name:post.name},ctx.org.capital)?1:0);
    if(others.filter(b=>R.location(b,g)===o.postId).reduce((n,b)=>n+finite(b.soldiers),0)<keep)return {wait:'出兵后留守不足'};
    const route=TM.ArmyMarch.plan(a,t.name,g,{fresh:true});
    if(!route.ok||String(route.toRegionId)!==o.targetId||!route.route.path.every(id=>{
      const place=TM.MapRouteDays.resolveRegion(g.mapData||g.map,id);
      return place.status==='resolved'&&known(place.region)&&match(ctx.org,owner(place.region));
    }))return {wait:'本方通道受阻，未授借道之权'};
    const travel=Math.ceil(route.days),now=day(g);
    if(travel>o.maxDays)return {wait:'实际行期超出所授日数'};
    const stated=t.defenseUntilDay??area?.defenseUntilDay;
    const days=t.defenseDays??area?.defenseDays;
    const deadline=stated!=null?finite(stated):days!=null?(o.alertDay??now)+finite(days):null;
    if(deadline!=null&&now+travel>deadline)return {wait:'已赶不上原报守期'};
    const food=A.foodProblem(a,route,'reinforce'),depot=A.coveredDepot(g,ctx.org,a);
    if(food||depot&&depot.days<travel+1)return {wait:food||'同仓军粮不足'};
    if(A.supplies(a).days==null&&A.supplies(a).ratio<55)return {wait:'补给不足，暂缓出营'};
    if(finite(a.payArrearsMonths)>=2&&finite(a.loyalty,65)<35)return {refuse:'积欠未清，军中拒绝出营'};
    const due=list(g.marchOrders).filter(m=>m.status==='marching'&&String(m.toRegionId)===o.targetId&&!m.blocked&&
      match(ctx.org,byId(g,'army',m.armyId)?.factionId||byId(g,'army',m.armyId)?.faction));
    if(due.length)return {wait:'已有援军在途，候报再发'};
    const need=Math.max(finite(t.garrisonRequired),finite(area?.garrisonRequired));
    if(need>0&&others.filter(b=>R.location(b,g)===o.targetId).reduce((n,b)=>n+finite(b.soldiers),0)>=need)return {wait:'实到守军已足额'};
    return {go:true,route,keep};
  }
  function decide(g,o,ctx,status,note,aid){
    const {a,captain}=ctx,now=day(g),actionId=o.id+':response:'+status;
    const d={actorId:captain.id,actionId,organizationId:o.orgId,armyId:o.armyId,decision:status,
      behaviorType:'military_order',targetType:'army',scope:{orderId:o.id},intent:note};
    if(aid?.go){d.destination=o.targetName;d.destinationId=o.targetId;}
    return L().execute(captain,d,{_npcLease:L().capture()},()=>{
      if(!proof(g,o)||!liveOrder(o)||now<o.deliver||now>=o.until)return result('blocked','军权或期限改变');
      const refs=[{kind:'field_order',id:o.id,event:status}];
      if(aid?.go){
        // 承令者事先接到本人、此军、此地的限额常令。只有他是唯一掌兵人时才可就地决定。
        const ticket=TM.CommandAuthority.prepare(a,{destination:o.targetName},{actorId:captain.id,factionId:a.faction||a.factionId});
        if(!ticket?.allowed)return result('blocked','须另候掌兵人明复');
        const move=TM.ArmyMarch.start(a,o.targetName,{game:g,source:'standing-order',localDirective:{
          kind:'reinforce',armyId:a.id,organizationId:o.orgId,originId:o.postId,destinationId:o.targetId,reserve:aid.keep,
          fieldOrderId:o.id,sourceActionId:actionId}});
        if(!move?.ok||String(move.order.toRegionId)!==o.targetId)return result('blocked','行程已变，未能启行');
        move.order.sourceActionId=actionId;TM.CommandAuthority.commit(a,ticket);
        refs.push({kind:'march',id:move.order.id,armyId:a.id});
      }
      if(status==='checking')o.inspectDay=now+2;
      if(status==='showing')o.showUntil=Math.min(o.until,now+5);
      o.signed=actionId;
      update(o,now,status,note);
      return result(aid?.go?'started':'completed',note,refs);
    });
  }
  function advance(g){
    const st=read(g);
    if(!st||!ready(g)||!S.enabled()||st.lastDay===day(g))return;
    const now=day(g);st.lastDay=now;
    let choices=0;
    for(const id of st.orders.filter(liveOrder).map(o=>o.id)){
      const o=read(g)?.orders.find(x=>x.id===id);
      if(!o||!liveOrder(o))continue;
      const a=byId(g,'army',o.armyId);
      if(o.status==='marching'){
        if(a&&a._arrivalSourceActionId===o.signed&&R.location(a,g)===o.targetId)update(o,now,'arrived','已核对原令及到达驻地');
        else if(!a||TM.ArmyMarch.activeOrder(a,g)?.sourceActionId!==o.signed)update(o,now,'stopped','原行军令已中止或被改令');
        continue;
      }
      if(now<o.deliver)continue;
      // If the clock mode changes before the first delivery is processed, the
      // actual receipt is this first eligible settlement, not a skipped day.
      // Preserve the explicitly chosen term, and never extend an already received order.
      const scale=step(g);
      if(o.status==='sent'&&(now>o.deliver||o.tickStep!==scale)){
        const term=o.kind==='relief'?Math.max(0,o.until-o.deliver):Math.max(7,3*scale);
        o.deliver=now;o.until=now+term;o.notifyDay=now;o.tickStep=scale;
      }
      if(now>=o.until&&o.status!=='showing'&&!(o.status==='checking'&&o.inspectDay<o.until&&now>=o.inspectDay&&o.tickStep!==scale)){update(o,now,'expired','有效期已过，须另发新令');continue;}
      const ctx=proof(g,o);
      if(!ctx){update(o,now,'stopped','掌兵、驻地或所奉军令已变，旧令不再生效');continue;}
      if(o.status==='showing'){
        if(now>=o.showUntil)update(o,now,'completed','已撤去疑兵部署');
        continue;
      }
      if(o.status==='checking')continue;
      if(choices>=4)continue;
      if(!root.MarchSystem?._getConfig?.().enabled)continue;
      if(o.kind==='relief'){
        const hit=TM.MapRouteDays.resolveRegion(g.mapData||g.map,o.targetId);
        const target=hit.status==='resolved'&&hit.region?.name===o.targetName?hit.region:null;
        const check=checkAid(g,o,ctx,target);
        if(check?.stop){update(o,now,'stopped',check.stop);continue;}
        if(!check){
          if(o.status!=='standing'){update(o,now,'standing','已收令，尚无相符警报');delete o.alertDay;}
          continue;
        }
        if(o.alertDay==null)o.alertDay=now;
        if(check.wait){
          if(o.note!==check.wait)update(o,now,'waiting',check.wait);
          continue;
        }
        choices++;
        if(check.refuse)decide(g,o,ctx,'refused',check.refuse);
        else decide(g,o,ctx,'marching','在所授权限内奉令增援，另候抵达回报',check);
      }else{
        choices++;
        if(TM.LocalArmyAI.supplies(a).ratio<30||finite(a.morale,70)<30||finite(a.payArrearsMonths)>=2&&finite(a.loyalty,65)<35)
          decide(g,o,ctx,'refused','军心或补给不足，未能布置');
        else if(o.kind==='inspect')decide(g,o,ctx,'checking','已奉令复核，须原地观察两日');
        else decide(g,o,ctx,'showing','已遵令变更旗鼓，离驻或期满即止');
      }
    }
  }
  function displayScale(g,a){
    if(!S.enabled())return 1;
    const o=last(g,a);
    if(!o||o.status!=='showing'||!o.signed||day(g)>=o.showUntil||!proof(g,o))return 1;
    return o.kind==='display'?1.65:o.kind==='conceal' ? .58 : 1;
  }
  function scouts(g){
    return list(read(g)?.orders).filter(o=>o.kind==='inspect'&&o.status==='checking'&&o.signed&&proof(g,o));
  }
  function recordReport(g,o,m){
    if(!read(g)?.orders.includes(o)||o.status!=='checking')return;
    update(o,day(g),m?'reported':'stopped',m?'哨报已递入边报册':'地界、归属或查探条件已变');
    if(m){o.reportId=m.id;o.notifyDay=m.deliver;}
  }
  TM.FieldCouncil=Object.freeze({describe,submit,verify,advance});
  R.register({scouts,recordReport,displayScale});
})(typeof window==='undefined'?globalThis:window);
