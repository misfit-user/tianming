/* Tax directives change assessment rules, never treasury stock. */
(function(root){'use strict';
var TM=root.TM=root.TM||{};
var arr=x=>Array.isArray(x)?x:[];
var own=(o,k)=>!!o&&Object.prototype.hasOwnProperty.call(o,k);
function fail(code,reason){return {ok:false,applied:false,code:code,reason:reason};}
function number(s){
 if(typeof s==='number')return Number.isFinite(s)?s:NaN;
 s=String(s).trim();if(/^\d+(?:\.\d+)?$/.test(s))return Number(s);
 var np=root.TMNumberParser;
 if(np&&np.parseNumber){var p=np.parseNumber(s,{max:100000});if(p.ok)return p.value;}
 var d={'零':0,'〇':0,'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9},v=0,n=0;
 for(var c of s){if(c in d)n=d[c];else if(c==='十'){v+=(n||1)*10;n=0;}
 else if(c==='百'){v+=(n||1)*100;n=0;}else return NaN;}return v+n;
}
function turnDays(g){
 var t=g.time||{},p=root.P||{};
 var sc=typeof root.findScenarioById==='function'?root.findScenarioById(g.sid):null;
 return Number(t.daysPerTurn||g.daysPerTurn||(sc&&sc.time&&sc.time.daysPerTurn)||
 (sc&&sc.gameSettings&&sc.gameSettings.daysPerTurn)||(p.time&&p.time.daysPerTurn))||30;
}
function now(g){
 if(root.TM&&root.TM.SimTime&&typeof root.TM.SimTime.now==='function'&&g&&g._tmTime){
  var s=root.TM.SimTime.now(g);if(Number.isFinite(s))return s;
 }
 if(g===root.GM&&typeof root.getCurrentGameDay==='function'){
  var n=root.getCurrentGameDay();if(Number.isFinite(n))return n;
 }return Math.max(0,(Number(g.turn)||0)-1)*turnDays(g);
}
function player(g){
 var p=g.playerInfo||(root.P&&root.P.playerInfo)||{};
 var key=(g.startContext&&g.startContext.playerFactionId)||p.factionId||p.factionName;
 var pc=arr(g.chars).find(c=>c&&c.isPlayer);if(!key&&pc)key=pc.factionId||pc.faction;
 var f=arr(g.facs).find(f=>f&&(f.id===key||f.name===key));
 return f?{id:f.id||f.name,name:f.name||f.id}:{id:key||'',name:key||''};
}
function same(k,f){return !!k&&(k===f.id||k===f.name||k==='player');}
function catalog(g){
 var all=[],seen=new Set(),fac=player(g),mapped=new Map();
 var regions=arr((g.mapData||g.map||{}).regions);
 regions.forEach(r=>{
  var binding=r.adminBinding&&typeof r.adminBinding==='object'?(r.adminBinding.id||r.adminBinding.divisionId):r.adminBinding;
  [r.id,r.mapRegionId,binding].concat(arr(r.accountingLeafIds)).filter(Boolean).forEach(id=>{
   if(!mapped.has(id))mapped.set(id,[]);mapped.get(id).push(r);
  });
 });
 function visit(n,parent,k){
  if(!n||seen.has(n))return;seen.add(n);var id=n.id||n.code||n.name,children=[];
  ['divisions','children','subs','prefectures','counties','districts'].forEach(k=>children.push(...arr(n[k])));
  var match=mapped.get(id)||mapped.get(n.mapRegionId)||[],keys=[id,n.mapRegionId].filter(Boolean);
  match.forEach(r=>keys.push(r.id));
  var allowed=match.length?match.some(r=>same(own(r,'taxAuthorityFactionId')?r.taxAuthorityFactionId:(r.currentOwner||r.owner||r.factionId),fac)):same(k,fac);
  all.push({node:n,id:id,name:n.name||id,parent:parent,leaf:!children.length,keys:Array.from(new Set(keys)),allowed:allowed});
  children.forEach(c=>visit(c,id,k));
 }
 var h=g.adminHierarchy;
 if(Array.isArray(h))h.forEach(n=>visit(n,null,n.factionId||n.owner||fac.id));
 else Object.keys(h||{}).forEach(k=>{var v=h[k],o=v&&v.factionId||k;
  if(Array.isArray(v))v.forEach(n=>visit(n,null,o));
  else if(v&&Array.isArray(v.divisions))v.divisions.forEach(n=>visit(n,null,o));
  else visit(v,null,o);
 });
 var covered=new Set(all.flatMap(x=>x.keys));
 regions.forEach(r=>{if(covered.has(r.id))return;
  var k=own(r,'taxAuthorityFactionId')?r.taxAuthorityFactionId:(r.currentOwner||r.owner||r.factionId);
  all.push({node:r,id:r.id,name:r.name||r.id,parent:null,leaf:true,keys:[r.id],allowed:same(k,fac)});
 });return all;
}
var KINDS=[['land',/田赋|田租|田税|地税|土地税/],['commerce',/商税|商赋|市税|营业税/],
 ['salt',/盐税|盐课/],['head',/丁税|丁赋|人头税/],['liaoxiang',/辽饷/],['jiaoxiang',/剿饷/],['lianxiang',/练饷/],['grain',/漕粮/]];
function kind(t){
 var s=[t.id,t.name,t.sourceTag,t.taxType].filter(Boolean).join(' ');
 for(var pair of KINDS)if(pair[1].test(s))return pair[0];
 if(/land|tianfu|arableLand/i.test(s+' '+t.base))return 'land';
 if(/commerce|shangshui|trade/i.test(s+' '+t.base))return 'commerce';
 if(/salt|yanli/i.test(s))return 'salt';if(/head_tax|dingshui/i.test(s))return 'head';return 'other';
}
// 「三饷」是辽饷、剿饷、练饷的合称：一条税令点名三饷，三种加派一并算在内。
var SANXIANG=['liaoxiang','jiaoxiang','lianxiang'];
function matches(p,t){return p.taxIds.length?p.taxIds.includes(String(t.id)):p.taxKind==='all'||p.taxKind===kind(t)||(p.taxKind==='sanxiang'&&SANXIANG.includes(kind(t)));}
function policies(g){return arr(g&&g.fiscalConfig&&g.fiscalConfig.taxPolicies);}
function active(g,p){var day=now(g);return p&&p.status!=='revoked'&&p.startDay<=day&&(p.endDay==null||day<p.endDay);}
function key(n){return String(n&&(n.id||n.mapRegionId||n.code||n.name)||'');}
function assessmentScope(g,ctx){
 if(ctx&&ctx._taxPolicyScope&&ctx._taxPolicyScope.game===g)return ctx._taxPolicyScope;
 var c=catalog(g),allowed=new Set(c.filter(x=>x.allowed).flatMap(x=>x.keys));
 var s={game:g,allowed:allowed};if(ctx)Object.defineProperty(ctx,'_taxPolicyScope',{value:s,configurable:true});return s;
}
function rateAt(g,n,t,base,day,ctx){
 var id=key(n),r=Number(base),scope=assessmentScope(g,ctx),fac=player(g);
 if(!scope.allowed.has(id))return r;
 for(var p of policies(g)){
  if(p.status==='revoked'||p.startDay>day||(p.endDay!=null&&day>=p.endDay))continue;
  if(!same(p.factionId,fac)&&!same(p.factionName,fac))continue;
  if(!p.regionKeys.includes(id)||!matches(p,t))continue;
  if(p.operation==='restore')r=Number(base);else if(p.operation==='set')r=p.bound==='down'?Math.min(r,p.value):p.bound==='up'?Math.max(r,p.value):p.value;else r*=p.value;
 }return Math.max(0,r);
}
function assessmentWindow(g,ctx){
 var days=Number(ctx&&ctx.turnDays)||0;
 var win=ctx&&(ctx.taxWindow||ctx.settlementWindow);
 if(win&&Number.isFinite(Number(win.startDay))&&Number.isFinite(Number(win.endDay))&&Number(win.endDay)>Number(win.startDay)){
  var ws=Number(win.startDay),we=Number(win.endDay);
  return {start:ws,end:we,days:we-ws};
 }
 var st=root.TM&&root.TM.SimTime&&typeof root.TM.SimTime.read==='function'&&g&&g._tmTime?root.TM.SimTime.read(g):null;
 var p=st&&st.pending;
 var inMonthly=!!(g&&g._clockMonthlyBusy&&p&&p.kind==='monthly'&&(
  (p.status==='prepared'&&Number(g.turn)===p.fromTurn)||
  (p.status==='committed'&&Number(g.turn)===p.toTurn)
 ));
 if(inMonthly&&days>0&&Math.abs(days-Number(p.days||0))<1e-6){
  var start=Number(p.cycleStartDay),end=Number(p.toDay);
  if(Number.isFinite(start)&&Number.isFinite(end)&&end>start){
   return {start:start,end:end,days:end-start};
  }
 }
 var cur=now(g);
 return {start:cur,end:cur+days,days:days};
}
function effectiveTax(g,n,t,ctx){
 if(!g||!policies(g).length)return t;
 var base=own(t,'_policyBaseRate')?t._policyBaseRate:t.rate;
 var w=assessmentWindow(g,ctx),start=w.start,end=w.end,days=w.days,points=[start,end],r;
 if(days>0){policies(g).forEach(p=>{if(p.startDay>start&&p.startDay<end)points.push(p.startDay);if(p.endDay>start&&p.endDay<end)points.push(p.endDay);});
  points=Array.from(new Set(points)).sort((a,b)=>a-b);r=0;
  for(var i=1;i<points.length;i++)r+=rateAt(g,n,t,base,(points[i-1]+points[i])/2,ctx)*(points[i]-points[i-1])/days;
 }else r=rateAt(g,n,t,base,start,ctx);
 return Object.assign({},t,{rate:r,_policyBaseRate:base});
}
// 税名写成这些字，指一类税；写税目自己的编号、名字，就只指那一条
var TAX_CLASS={'全部':'all','赋税':'all','all':'all','三饷':'sanxiang','sanxiang':'sanxiang','田赋':'land','田租':'land','田税':'land','地税':'land','land':'land',
 '商税':'commerce','commerce':'commerce','盐税':'salt','盐课':'salt','salt':'salt','丁税':'head','丁赋':'head','人头税':'head','head':'head',
 '辽饷':'liaoxiang','剿饷':'jiaoxiang','练饷':'lianxiang','漕粮':'grain'};
var EVERYWHERE=['天下','全国','all','national'];
function taxesOf(g){
 var engine=root.FiscalEngine;if(!engine||!engine.taxPolicyCatalog)return null;
 return TM.NativeFiscal&&TM.NativeFiscal.enabled(g)?arr(g.nativeWorld&&g.nativeWorld.accounts).filter(a=>a.flowModel&&a.flowModel.type==='region-tax').map(a=>({id:a.id,name:a.name||a.id,base:a.flowModel.taxBase||'',rate:a.flowModel.rate})):arr(engine.taxPolicyCatalog(g));
}
function said(p,terms){
 return (p.national?'天下':p.asked.join('、'))+(p.spared.length?'（'+p.spared.join('、')+'除外）':'')+p.taxName+
  (p.operation==='restore'?'照旧征收':p.operation==='set'?'税率定为'+p.value:p.value===0?'全免':'照原额收'+Math.round(p.value*1000)/10+'%')+(p.endDay==null?'':'，'+(p.endDay-p.startDay)+'日')+(terms.note?'（'+String(terms.note).slice(0,60)+'）':'');
}
/**
 * 分地方、有期限的征免。只收字段，不收句子：地方、税目、成数、期限都由下令的一方写明，对不上就说哪里对不上。
 * terms：region 或 regions（名字、编号，天下写「天下」），except 除外的地方，tax 税目（不写就是全部），
 *   times 照原额收几倍（0 全免，0.7 减三成，1.2 加两成）、rate 税率定为多少、restore 复征，三样写一样；days 多少天（不写就是长期），startDay 哪天起。
 */
function apply(g,terms,ctx){
 terms=terms&&typeof terms==='object'?terms:{};
 var cat=catalog(g),fac=player(g),taxes=taxesOf(g),source=String(ctx&&ctx.sourceId||'');
 if(!fac.id)return fail('tax-authority-unknown','没认出本方，未改税制');
 if(!taxes)return fail('tax-engine-unavailable','财政计算入口未就绪');
 if(!source)return fail('tax-source-missing','没有写明凭哪一条命令');
 var ask=v=>arr(Array.isArray(v)?v:v==null||v===''?[]:[v]).map(x=>String(x).trim()).filter(Boolean);
 var asked=ask(terms.regions||terms.region),spared=ask(terms.except),national=asked.some(x=>EVERYWHERE.includes(x));
 var find=x=>cat.filter(c=>c.name===x||String(c.id)===x||c.keys.some(k=>String(k)===x));
 if(!asked.length)return fail('tax-region-missing','哪些地方没写：region，天下就写「天下」');
 var lost=asked.filter(x=>!EVERYWHERE.includes(x)).concat(spared).find(x=>!find(x).length);
 if(lost)return fail('tax-region-unresolved','没有「'+lost+'」这个地方');
 function under(names){
  var ids=new Set(names.filter(x=>!EVERYWHERE.includes(x)).flatMap(x=>find(x).map(c=>c.id))),more=true;
  while(more){more=false;cat.forEach(x=>{if(ids.has(x.parent)&&!ids.has(x.id)){ids.add(x.id);more=true;}});}return ids;
 }
 var inside=under(asked),outside=under(spared),targets=cat.filter(x=>x.leaf&&x.allowed&&!outside.has(x.id)&&(national||inside.has(x.id)));
 if(!targets.length)return fail('tax-no-authority','那里不归本方收税');
 var name=String(terms.tax==null||terms.tax===''?'全部':terms.tax).trim(),own1=taxes.filter(t=>String(t.id)===name||t.name===name);
 var plan={taxKind:own1.length?'one':TAX_CLASS[name]||'',taxIds:own1.map(t=>String(t.id)),taxName:own1.length||TAX_CLASS[name]!=='all'?name:'赋税',national:national,asked:asked,spared:spared};
 if(!plan.taxKind||!taxes.some(t=>matches(plan,t)))return fail('tax-kind-unavailable','没有「'+name+'」这一项税，现有：'+taxes.map(t=>t.name||t.id).join('、'));
 var ways=['times','rate','restore'].filter(k=>own(terms,k)&&terms[k]!==false&&terms[k]!=null),value=Number(terms[ways[0]]);
 if(ways.length!==1)return fail('tax-terms-missing','times 照原额收几倍、rate 税率定为多少、restore 复征，写一样');
 if(ways[0]!=='restore'&&!(value>=0&&value<=(ways[0]==='rate'?1:11)))return fail('tax-rate-invalid',ways[0]==='rate'?'rate 写 0 到 1':'times 写 0 到 11：0 全免，0.7 减三成');
 plan.operation={times:'scale',rate:'set',restore:'restore'}[ways[0]];plan.value=ways[0]==='restore'?1:value;
 var days=terms.days==null||terms.days===''?null:Number(terms.days),from=terms.startDay==null?now(g):Number(terms.startDay);
 if(days!=null&&!(days>0&&days<=36000))return fail('tax-duration-invalid','days 写多少天，一年 360；长期就不写');
 if(!(from>=now(g)))return fail('tax-start-invalid','startDay 不能早于今天（第'+now(g)+'日）');
 plan.startDay=from;plan.endDay=days==null?null:from+days;
 var row={text:said(plan,terms),taxKind:plan.taxKind,taxIds:plan.taxIds,operation:plan.operation,value:plan.value,regionKeys:Array.from(new Set(targets.flatMap(x=>x.keys))),regionNames:targets.map(x=>x.name),
  factionId:fac.id,factionName:fac.name,startDay:plan.startDay,endDay:plan.endDay};
 // 同一条命令重交不再登记一遍
 var before=policies(g),old=before.find(q=>q.sourceId===source);
 if(old)return old.text===row.text?{ok:true,applied:true,duplicate:true,receiptIds:[old.id],policies:[old]}:fail('tax-source-changed','这条命令已经登记过别的征免，改动请另下一条');
 var cfg=g.fiscalConfig=g.fiscalConfig||{};
 cfg.taxPolicySequence=(Number(cfg.taxPolicySequence)||0)+1;
 Object.assign(row,{id:'tax-policy-'+cfg.taxPolicySequence,sourceId:source,issuedTurn:Number(g.turn)||0,status:'active',evidenceType:'tax_policy_registered'});
 cfg.taxPolicies=before.concat(row);
 g._continuityRevision=(Number(g._continuityRevision)||0)+1;
 if(root.addEB)root.addEB('税令','税务规则已登记：'+row.text);
 return {ok:true,applied:true,receiptIds:[row.id],policies:[row]};
}
function describe(g,query){
 var list=policies(g).filter(p=>p.status!=='revoked');
 if(query)list=list.filter(p=>p.regionNames.some(n=>String(query).includes(n))||String(query).match(/税|赋|租|征/));
 return list.slice(-12).map(p=>'['+p.id+'] '+p.text+'；'+(active(g,p)?'现行有效':'已到期或未生效')+'；生效日'+p.startDay+(p.endDay==null?'，长期有效':'，截至第'+p.endDay+'日')+'；范围：'+p.regionNames.slice(0,8).join('、')).join('\n');
}
function staticFactor(g,n,ctx){return effectiveTax(g,n,{id:'__static_all_tax',name:'合并税收',rate:1},ctx).rate;}
TM.TaxPolicy={apply:apply,effectiveTax:effectiveTax,assessmentWindow:assessmentWindow,describe:describe,
 active:active,now:now,turnDays:turnDays,number:number,player:player,catalog:catalog,staticFactor:staticFactor};
})(typeof window!=='undefined'?window:globalThis);
