/* 国师目标：作者给定的验收项独立于大模型的任务清单，始终由草稿实值计算。 */
(function(global){
 'use strict';
 const fields=[['realm','势力','齐国'],['leader','首领','田昭'],['officer','统帅','田忌'],['army','军队','临淄军'],['count','兵额','2400']];
 const clean=x=>String(x??'').trim();
 const one=(a,p)=>{const rows=Array.isArray(a)?a.filter(x=>x&&p(x)):[];return rows.length===1?rows[0]:null;};
 const list=x=>Array.isArray(x)?x.filter(Boolean):[];
 const criteria={people:'新增人物',factions:'新增势力',offices:'增设官署',events:'新增事件',map:'改动舆图或区划',opening:'指定开局人物',overview:'改写概述',army:'增设军队',officeEdit:'改动官制或任职',armyEdit:'改动军队名册',date:'调整开局日期'};
 const dataRoots={people:['characters'],factions:['factions'],offices:['officeTree'],events:['events'],
   map:['map','regions','cities','adminHierarchy','administrativeDivisions'],opening:['characters','playerInfo'],
   overview:['overview'],army:['military'],officeEdit:['officeTree'],armyEdit:['military'],date:['startYear','startMonth','gameSettings']};
 const valueCriteria=new Set(['map','overview','officeEdit','armyEdit','date']);
 function check(sc,g,choice) {
   sc=sc||{};
   const rows=[],ok=(label,test)=>rows.push({label,ok:!!test});
   const people=list(sc.characters),powers=list(sc.factions),armies=list(sc.military?.initialTroops),p=sc.playerInfo||{};
   const who=one(people,x=>x.id && x.id===p.characterId && x.name===p.characterName && x.alive!==false);
   if(g.kind==='custom'){
     const s=snapshot(sc,g.targets);
     for(const k of g.targets) {
       let pass=k==='opening'?who&&choice&&who.name===choice.name&&(!choice.id||who.id===choice.id)&&who.isPlayer&&people.filter(x=>x.isPlayer).length===1:
         valueCriteria.has(k)?s[k]&&s[k]!==g.before[k]:s[k]>g.before[k];
       ok(criteria[k],pass);
     }
     return rows;
   }
   const a=one(people,x=>x.name===g.leader), b=one(people,x=>x.name===g.officer);
   const f=one(powers,x=>x.name===g.realm), army=one(armies,x=>x.name===g.army);
   const member=x=>!!(f?.id&&x?.id&&x.alive!==false&&x.faction===g.realm&&x.factionId===f.id);
   ok(g.realm+'立国，首领为'+g.leader,member(a)&&f.leader===a.name&&f.leaderId===a.id);
   ok(g.officer+'归属'+g.realm,member(b)&&a?.id!==b.id);
   ok(g.officer+'统领'+g.army+'，'+g.count+'人',army?.id&&member(b)&&army.faction===g.realm&&army.factionId===f.id&&army.commander===b.name&&army.commanderId===b.id&&Number(army.soldiers)===g.count);
   ok(choice?'按答复由'+choice.name+'开局':'请作者指定开局人物',who&&choice&&who.name===choice.name&&(!choice.id||who.id===choice.id)&&(who===a||who===b)&&who.isPlayer&&people.filter(x=>x.isPlayer).length===1&&p.factionId===f?.id&&p.factionName===g.realm);
   ok('概述交代势力与军队',clean(sc.overview).includes(g.realm)&&clean(sc.overview).includes(g.army));
   return rows;
 }
 function offices(tree){return list(tree).reduce((total,branch)=>total+1+offices(branch.subs),0);}
 function snapshot(s,targets){
   // Only serialize structures the author actually chose. Official chapters can have substantial map data.
   const capture={people:()=>list(s.characters).length,factions:()=>list(s.factions).length,
     offices:()=>offices(s.officeTree),events:()=>list(s.events).length,army:()=>list(s.military?.initialTroops).length,
     overview:()=>clean(s.overview),map:()=>JSON.stringify([s.map,s.regions,s.cities,s.adminHierarchy,s.administrativeDivisions]),
     officeEdit:()=>JSON.stringify(list(s.officeTree)),armyEdit:()=>JSON.stringify(list(s.military?.initialTroops)),
     date:()=>JSON.stringify([s.gameSettings?.startYear??s.startYear,s.gameSettings?.startMonth??s.startMonth,s.gameSettings?.startDay])};
   return Object.fromEntries(targets.filter(k=>Object.hasOwn(capture,k)).map(k=>[k,capture[k]()]));
 }
 function projectRoots(g){
   if(g.kind!=='custom')return ['characters','factions','military','playerInfo','overview'];
   return [...new Set(g.targets.flatMap(k=>Object.hasOwn(dataRoots,k)?dataRoots[k]:[]))];
 }
 function form({E,btn,demo,endpoint}) {
   const lead=demo?'另开一部架空剧本，不改原卷。下方可改人名和兵额；使用预录模型答复，工具、检查和应用都实际运行。':
   '在当前剧本上拟稿。写下总目标，并选至少一项可核对的结果。这些条件只检验有无相关改动；是否改对了、史实是否可靠，仍由你逐项判断。';
   const inputs=demo?'<div class="goalFields">'+fields.map(([k,n,v])=>'<label class="field">'+n+'<input id="goal-'+k+'" value="'+E(v)+'" '+(k==='count'?'type="number" min="1" max="999999"':'maxlength="18"')+'></label>').join('')+'</div><p class="goalRequest" aria-live="polite"></p>':
    '<label class="field">总目标<textarea id="goal-request" rows="4" maxlength="1800" placeholder="例如：为本卷补齐南境三州的地方官，核对任地，改写开篇。"></textarea></label>'+
    '<div class="goalTargets">'+Object.entries(criteria).map(([k,v])=>'<label><input type="checkbox" name="goal-target" value="'+k+'"> '+v+'</label>').join('')+'</div>';
   const send=demo?'仅本机演练。已确认保存的检查点可恢复，重开不会自动执行。':endpoint?'将向 '+E(endpoint.origin)+' 的 '+E(endpoint.model)+' 发送总目标、当前剧本上下文与已启用的国师资料。批准规划、执行或续做会多次调用，可能计费。重开保留已确认保存的记录；续做前仍需核对案卷、权限和模型。':'请先在国师设置里配置模型。';
   return '<p class="goalLead">'+lead+'</p>'+inputs+'<div class="goalTerms"><b>先出计划，再授权拟稿</b><p>共审模式 · 不允许删除 · 不自动应用。'+send+'</p></div>'+
    '<div class="actions">'+btn('close','取消','','inkBtn')+(!demo&&!endpoint?btn('goalSetup','配置模型','fan','vermilion'):btn('goalStart',demo?'另起空卷，拟定计划':'确认发送，只读规划','fan','vermilion'))+'</div>';
 }
 function read(root,demo,sc) {
   if(!demo) {
     const request=clean(root.querySelector('#goal-request').value),targets=[...root.querySelectorAll('[name="goal-target"]:checked')].map(x=>x.value).filter(k=>Object.hasOwn(criteria,k));
     if(!request||!targets.length)throw Error('请写下目标并选至少一项验收条件。');
     return {kind:'custom',request:request+'\n验收项：'+targets.map(k=>criteria[k]).join('、')+'。先规划，不删除原稿；开局人选须征求作者意见。若为空白卷且要建立人物，请把新增首领与所属势力、征求作者开局选择并绑定开局放在同一子任务中，再结束该步，以便通过启动校验。',targets,before:snapshot(sc,targets)};
   }
   const d={kind:'founding'};
   for(const [k,label] of fields){
     const v=clean(root.querySelector('#goal-'+k).value);
     if(k==='count'?!/^[1-9]\d{0,5}$/.test(v):!v||v.length>18||/[<>\r\n]/.test(v))throw Error('请核对'+label+(k==='count'?'，须填 1 到 999999 间的整数。':'。'));
     d[k]=k==='count'?Number(v):v;
   }
   if(d.leader===d.officer) throw Error('本次演练需要两位不同的人物，请更换其中一个姓名。');
   d.request='建'+d.realm+'，立'+d.leader+'为首领，由'+d.officer+'统领'+d.army+d.count+'人。请我指定开局人物，写一段提及势力与军队的概述，核对全卷关联。';
   return d;
 }
 global.TM.ScrollGoal={form,read,check,projectRoots};
})(window);
