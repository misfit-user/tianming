// 基础校验仍由原工坊执行。这里只组织不同层次的问题、可核对的目标和新卷的起笔入口。
(function(global){
  'use strict';
  const fields=global.TM.ScrollFields,links=global.TM.ScrollLinks,locale=global.TM.ScrollLocale;
  const size=(sc,k)=>Array.isArray(fields.at(sc,k))?fields.at(sc,k).length:0;
  const targets={characters:1,factions:2,factionRelations:2,events:7,'military.initialTroops':6};
  const names={characters:'人物',factions:'势力',factionRelations:'势力关系',events:'事件',
    'military.initialTroops':'军队',id:'剧本编号',name:'剧本名'};
  const fresh=sc=>sc.map?.source==='scenario-editor-reset-starter' && !Object.hasOwn(sc,'nativeStart');
  const value=v=>typeof v==='string'||typeof v==='number'?String(v):'';
  const clip=v=>value(v).slice(0,120);
  const exact=p=>typeof p==='string' && p.length<320 && p.split('.').every(fields.safePart);
  const exists=v=>v && typeof v==='object' && !Array.isArray(v);
  function fieldTarget(sc,path,table) {
    if (!exact(path)) return;
    const m=Object.entries(targets).find(([k])=>path.startsWith(k+'.'))?.[1]??0;
    let list='',r=0,section=0,base='',owner=null;
    if (m) {
      section=fields.buckets(sc,m).findIndex(([k])=>k&&path.startsWith(k+'.'));
      if (section<0) return;
      list=fields.buckets(sc,m)[section][0];
      const match=/^(0|[1-9]\d*)\.(.+)$/.exec(path.slice(list.length+1));
      if (!match || !Number.isSafeInteger(Number(match[1]))) return;
      r=Number(match[1]);base=list+'.'+r;owner=fields.at(sc,base);
      if (!exists(owner)) return;
    }
    const pages=fields.groups(sc,m,base,section);
    const t=pages.findIndex(([,rows])=>rows.some(([p])=>p===path));
    const leaf=path.split('.').at(-1);
    const label=pages[t]?.[1].find(([p])=>p===path)?.[1]||
      (['id','stableId'].includes(leaf)?'条目编号':locale.path(path,sc,{leaf:true}));
    const chapter=m?fields.buckets(sc,m)[section][1]:'剧本总览';
    const title=owner?clip(owner.name||owner.title||[value(owner.from),value(owner.to)].filter(Boolean).join(' → '))||'第 '+(r+1)+' 条':chapter;
    const raw=fields.at(sc,path), spec=pages[t]?.[1].find(([p])=>p===path);
    const safeShape=path.split('.').slice(0,-1).every((_,i,parts)=>{
      const parent=fields.at(sc,parts.slice(0,i+1).join('.'));
      return parent===undefined||(parent&&typeof parent==='object');
    });
    const blocked=!!window.TM.AuthoringAgent?.isBlocked(path)||!fields.canPatch(path.split('.')[0])||!safeShape;
    const link=spec&&!blocked ? table.describe(path) : null;
    const textControl=!!spec&&!blocked&&(raw===undefined||
      ['string','number'].includes(typeof raw)||typeof raw==='boolean'&&['bool','power'].includes(spec[2]));
    const usable=!!link||textControl;
    const onlyBound=link?.oldIds.length===1&&!link.multi&&!link.lock ?
      link.table.byId.get(value(link.oldIds[0])) : null;
    const shown=link?.table.byName.get(value(link.raw))||link?.table.byId.get(value(link.raw))||[];
    const boundId=onlyBound?.length===1&&!shown.some(row=>row!==onlyBound[0])?value(onlyBound[0].id):'';
    const hit={m,r,t:Math.max(0,t),section,path};
    const place=chapter+(m?' · 第 '+(r+1)+' 条':'')+(t>=0?' / '+pages[t][0]:'')+' / '+label;
    return {hit,list,owner,title,label,place,hasControl:usable,locked:link?.lock||'',choose:!!link&&!link.suggest,boundId};
  }
  function duplicate(sc,list,wanted,normalize,table) {
    const root=list.startsWith('events.')?'events':list;
    const lists=root==='events'?fields.buckets(sc,7).map(([p])=>p).filter(p=>p==='events'||p.startsWith('events.')):[list];
    const occurrences=[];
    for (const p of lists) {
      const rows=fields.at(sc,p);
      if (!Array.isArray(rows)) continue;
      for (const [r,item] of rows.entries()) {
        if (!exists(item)) continue;
        // Base checks compare the actual typed preferred ID/name. Roster additionally compares trimmed IDs.
        const selected=normalize?'id':item.id?'id':item.stableId?'stableId':item.name?'name':'title';
        if (!(normalize?value(item.id).trim()===wanted:item[selected]===wanted)) continue;
        const target=fieldTarget(sc,p+'.'+r+'.'+selected,table);
        if (target) occurrences.push(target);
      }
    }
    return occurrences.length>1?occurrences:[];
  }
  function presentation(route,caption,tip,rest={}) {
    if (!route) return {caption,tip,...rest};
    const action=route.locked?'查看怎么核对':route.hasControl?(route.choose?'打开选择':'前往填写'):'核对准确位置';
    return {caption,tip,action,title:route.title,label:route.label,detail:route.place,route,hit:route.hit,field:route.hit.path,...rest};
  }
  function explain(sc,issue,report,table) {
    const loc=issue.location;
    if (!loc) return {caption:locale.validation(issue.text)};
    const {field,kind}=loc;
    const surface=report.rows.find(s=>s.field===field);
    const label=Object.hasOwn(names,field)?names[field]:(surface?.title!==field&&surface?.title)||locale.path(field,sc);
    if (kind==='empty' && Array.isArray(sc[field]) && Object.hasOwn(targets,field)) {
      const faction=field==='factions';
      return {caption:'还没有'+label,tip:faction?'先建一个势力，新建时也可补录首领。':'先录入至少一人的姓名；所属势力可以稍后选择。',add:targets[field],field,action:'新增'+label};
    }
    if (kind==='link' && ['characters','factionRelations'].includes(field) && ['faction','from','to'].includes(loc.key)) {
      const route=fieldTarget(sc,field+'.'+loc.index+'.'+loc.key,table);
      if (route) return presentation(route,route.title+' · '+route.label+'未匹配',
        '原记「'+clip(route.owner[loc.key])+'」。确为已有势力时，从名册选对应项；如属旧称，先核对再决定。',
        {checkKind:'link',counsel:{targetRoots:[field,'factions'],canPropose:route.choose&&!!route.boundId}});
    }
    if (kind==='duplicate' && Object.hasOwn(targets,field)) {
      const list=loc.bucket!==undefined&&field==='events'&&fields.safePart(loc.bucket)?field+'.'+loc.bucket:field;
      const route=fieldTarget(sc,list+'.'+loc.index+'.'+loc.key,table);
      const colliding=route?duplicate(sc,list,fields.at(sc,route.hit.path),false,table):[];
      if (colliding.length) return presentation(route,label+' · 重复登记「'+clip(loc.value)+'」',
        '有 '+colliding.length+' 个位置使用同一标识。先分清各条，不改名称代替改编号，也不会替你选定保留哪条。',
        {checkKind:'duplicate',action:'对照冲突条目',colliding,counsel:{targetRoots:[field],canPropose:false}});
    }
    if (kind==='required' && ['characters','factions'].includes(field))
      return {caption:'缺少'+label+'名册',tip:'缺的是整个名册，不是某一个人的资料。请先查原稿或源文件；此处不会创建占位记录。',field};
    const caption=kind==='empty'?label+'名册格式异常':label+'未填写';
    const tip=kind==='surface'?(field==='startYear'&&sc.gameSettings?.startYear!=null?'历法开局年为 '+clip(sc.gameSettings.startYear)+'。可沿用或另填。':
      '这是基础资料提示，请按原卷实际规则补齐。'):kind==='empty'?'该名册不是可逐条编辑的列表；请先备份原稿，不要直接清空。':'按原卷补全这一项，再重新校验。';
    const route=fieldTarget(sc,field,table);
    if (route?.hasControl) return presentation(route,caption,tip,{checkKind:kind,counsel:{targetRoots:[field],canPropose:false}});
    if (route || surface || field==='id' || kind==='empty')
      return {caption,tip,field,action:'核对资料位置',checkKind:kind,route:route||null};
    return {caption:locale.validation(issue.text)};
  }
  function explainRoster(sc,issue,table) {
    const route=fieldTarget(sc,issue.path,table), caption=locale.validation(issue.message);
    if (!route) return {caption,tip:'未能安全确认对应字段，请核对原稿。'};
    const path=route.hit.path, key=path.split('.').at(-1);
    if (key==='id' && route.owner) {
      const colliding=duplicate(sc,route.list,value(route.owner.id).trim(),true,table);
      if (colliding.length) return presentation(route,caption,
        '先分别核对 '+colliding.length+' 条；编号可能被开局、军队等引用，不能批量替换。',
        {checkKind:'duplicate',action:'对照冲突条目',colliding,counsel:{targetRoots:[route.list.split('.')[0]],canPropose:false}});
    }
    const isOpening=path.startsWith('playerInfo.');
    const other=key==='faction'?'factions':'characters';
    return presentation(route,caption,isOpening?'先确认作者想用的开局人选，再决定是否改选。':
      '从名册选定对象后，名称和关联编号会按卷中的格式一起核对；不要只改显示文字。',
      {checkKind:'roster',counsel:{targetRoots:isOpening?['playerInfo','characters','factions']:[route.list.split('.')[0],other],
        canPropose:!isOpening&&route.choose&&!!route.boundId}});
  }
  function create({btn,icon,E}) {
    function review(sc,issues,report,start,canPlan,previous=null,canStage=false) {
      const errors=[],warnings=[],surface=[],rosterRows=[],rows=[],table=links.create(sc);
      function add(item,list,field) {
        const i=rows.push(item)-1;
        const inner='<span><b>'+E(item.caption)+'</b>'+(item.tip?'<small>'+E(item.tip)+'</small>':'')+
          (item.detail?'<small class="checkWhere">'+E(item.detail)+'</small>':'')+'</span>';
        const attrs=' data-check-field="'+E(field||'')+'"'+(item.hit?' data-check-path="'+E(item.hit.path)+'"':'');
        const main=item.action?btn('fixCheck:'+i,inner+'<strong>'+E(item.action)+icon('right')+'</strong>','','checkRow',attrs):
          '<p class="checkRow"'+attrs+'>'+inner+'</p>';
        const actions=item.route?.hasControl&&!item.route.locked&&!item.colliding?
          btn('checkDetail:'+i,'查看依据','','checkSecondary','aria-label="查看该项依据及技术位置"')+
          (canStage&&item.counsel?btn('checkCounsel:'+i,'交国师核查','fan','checkSecondary','title="只带入范围与要求，不会自动发送"'):''):'';
        list.push(actions?'<div class="checkIssueGroup">'+main+'<div class="checkIssueActions">'+actions+'</div></div>':main);
      }
      for (const issue of issues) {
        const list=issue.level==='error'?errors:issue.location?.kind==='surface'?surface:warnings;
        add(explain(sc,issue,report,table),list,issue.location?.field);
      }
      const roster=links.rosterChecks(sc);
      for (const problem of roster) add(explainRoster(sc,problem,table),rosterRows,'roster');
      const canPick=fields.groups(sc,0,'',0).some(([title])=>title==='开局身份');
      const needsPeople=!size(sc,'characters')||!size(sc,'factions');
      const starter=fresh(sc);
      const opening=start.issue ?
        (needsPeople?'先录入人物和势力，再指定开局身份。':starter?'还未选定开局人物与势力。':locale.validation(start.issue)) :
        start.summary?[start.summary.characterName,start.summary.factionName].filter(Boolean).join(' · '):start.total+' 个开局方案';
      const subject=start.issue?'开局身份待核对':'开局身份';
      const action=canPick?'checkStart':'preview';
      const openingRow='<span><b>'+subject+'</b><small>'+E(opening)+'</small></span>';
      // 只交办固定类型和数量，不拼入用户剧本文字、字段原值或不受信任的报错内容。
      const affected=[...new Set(issues.map(x=>x.location?.field).filter(k=>Object.hasOwn(names,k)).map(k=>names[k]))];
      const scope=affected.length?'，优先核对'+affected.join('、'):'';
      const task=(canPlan && (errors.length||warnings.length||surface.length||rosterRows.length||start.issue))?
        '请先查阅本卷的校验结果与名册'+scope+'。基础校验有 '+errors.length+' 项错误、'+
        (warnings.length+surface.length)+' 项提示，另有 '+rosterRows.length+' 项名册冲突。请区分要修的问题和可以保留的旧称，逐项列出影响范围。'+
        (start.issue?'开局身份也待核对，不能替我选人。':'不要改变开局身份。')+
        '先给我修订计划，等我批准再改；不要凭空编造人物、编号或史料。':'';
      const counts={errors:errors.length,warnings:warnings.length+surface.length,roster:rosterRows.length};
      const change=previous?'<p class="note checkRecheck" role="status">已按当前正文重新校验。错误 '+previous.errors+' → '+counts.errors+
        '，提示 '+previous.warnings+' → '+counts.warnings+'，名册冲突 '+previous.roster+' → '+counts.roster+'。本次校验没有保存正文。</p>':'';
      const html='<div class="checkSummary '+(errors.length?'hasErrors':'')+'"><div><small class="supportKicker">工坊 · 朱批校样</small><b>'+
        (errors.length?'先处理阻断项':'基础校验无阻断项')+'</b></div><dl><div><dt>错误</dt><dd>'+errors.length+'</dd></div>'+
        '<div><dt>提示</dt><dd>'+counts.warnings+'</dd></div><div><dt>名册冲突</dt><dd>'+counts.roster+'</dd></div></dl></div>'+change+
        '<div class="checkBody"><div class="checkDocket">'+
        '<section class="checkPaper checkIssues"><h3><i>一</i> 先处理</h3>'+
        (errors.length?'<div class="checkErrors">'+errors.join('')+'</div>':
          '<p class="checkClear">基础校验未发现会阻断的错误。</p>')+'</section>'+
        '<div class="checkMargin">'+(rosterRows.length?'<section class="checkPaper checkRoster"><h3><i>名</i> 核对名册</h3>'+
          '<p class="checkClear">名称和编号可能指向不同条目。既有旧称不一定是错；按每条提示核对。</p>'+rosterRows.join('')+'</section>':'')+
        '<section class="checkPaper"><h3><i>二</i> 核对开局</h3>'+
        ((needsPeople&&starter)?'<div class="checkRow openingCheck">'+openingRow+'</div>':
         btn(action,openingRow+'<strong>'+(canPick&&start.issue?'指定身份':'核对开局')+icon('right')+'</strong>','','checkRow openingCheck'))+'</section>'+
        '<section class="checkPaper"><h3><i>三</i> 查看提示</h3>'+
        (warnings.length?'<div class="checkWarnings">'+warnings.join('')+'</div>':'')+
        (surface.length?'<details class="checkMissing"><summary>剧本缺项 · '+surface.length+'</summary>'+
          '<p>请按剧本实际设置逐项核对；不会自动填入占位资料。</p>'+surface.join('')+'</details>':'')+
        (!warnings.length&&!surface.length?'<p class="checkClear">本次没有其他提示。</p>':'')+'</section></div></div>'+
        '<div class="checkColophon"><p class="checkScope">已登记资料 '+report.summary.present+' / '+report.summary.total+'，必需项缺 '+report.summary.requiredMissing+
         '。基础校验不等于实际开局通过。</p>'+
        (task?btn('checkPlan','请国师拟修订计划'+icon('right'),'fan','checkPlan','title="只带入要求，不会自动发送"'):'')+'</div></div>'+
        '<div class="actions">'+btn('recheck','重新校验','undo','inkBtn')+btn('auditRefs','核对关联','search','inkBtn')+btn('audit','字段对照','scroll','inkBtn')+
        btn('sandbox','沙盒预检','inspect','inkBtn',errors.length?'disabled':'')+'</div>';
      return {html,rows,task,counts};
    }
    function detail(row,index,canStage) {
      const route=row.route, colliding=row.colliding||[];
      const scope=row.hit?.path||row.field;
      const technical=exact(scope)?'<details class="checkExact"><summary>查看技术位置</summary><code>'+E(scope)+'</code></details>':'';
      const positions=colliding.map((target,i)=>{
        const key=target.hit.path.split('.').at(-1);
        const label=key==='id'?'编号':key==='stableId'?'稳定编号':target.label;
        return '<li><b>'+E(target.title)+'</b><small>'+E(target.place)+' · '+E(label)+'「'+E(clip(target.owner[key]))+'」</small>'+
          '<code>'+E(target.hit.path)+'</code>'+btn('checkOccurrence:'+i,
            target.hasControl?'到这一格':'查看这条记录','right','inkBtn')+'</li>';
      });
      return '<div class="checkDetailBody"><h3>'+E(row.caption)+'</h3><p>'+E(row.tip||'先核对原卷，不自动改写。')+'</p>'+
        (route?.locked?'<p class="note">'+E(route.locked)+'</p>':'')+
        (!route?.hasControl&&route?.owner&&!colliding.length?'<p class="note">普通编辑没有这一格，不会误指到名称。请按下列技术位置核对。</p>':'')+
        (colliding.length?'<ol class="checkPositions">'+positions.join('')+'</ol>':'')+technical+'</div>'+
        '<div class="actions">'+btn('check','回到校验','','inkBtn')+
        (!colliding.length&&exact(scope)?btn('checkProfessional:'+index,'打开专业表单','book','inkBtn'):'')+
        (canStage?btn('checkCounsel:'+index,row.counsel?.canPropose?'交国师拟稿':'交国师解释','fan','inkBtn','title="只带入范围与要求，不会自动发送"'):'')+'</div>';
    }
    // 只给自建小卷显示。每项都是直达入口，不增加必经步骤或擅自指定玩家身份。
    function guide(sc,m,t,section,startSummary) {
      if (section||t||![0,1,2,3,6].includes(m)||!fresh(sc)) return '';
      const counts=[size(sc,'factions'),size(sc,'characters'),size(sc,'military.initialTroops'),size(sc,'officeTree')];
      if (counts[1]>12 || counts[0]>5) return '';
      const picked=!!startSummary(sc).summary;
      if (counts.every(Boolean)&&picked) return '';
      const list=[[2,'势力','flag'],[1,'人物','man'],[6,'军队','shield'],[3,'官署','court'],[0,'开局','inspect']];
      return '<nav class="starterGuide" aria-label="新卷起笔"><small>建卷</small>'+
        list.map(([id,name,symbol],i)=>{
          const done=id?!!counts[i]:picked;
          const label=id?(done?'查看':'新增')+name:'指定开局身份';
          return btn('guide:'+id,icon(done?'check':symbol)+name,'',done?'ready':'',
            'aria-label="'+label+'" title="'+label+'"');
        }).join('')+'</nav>';
    }
    // 仅在空白单主角初次指定时并排选取。历史剧本、有编号或主角标记的卷使用原有逐项核对。
    function pair(sc,table) {
      const pi=sc.playerInfo;
      if (!fresh(sc)||!pi||!Object.hasOwn(pi,'characterName')||!Object.hasOwn(pi,'factionName')||
          pi.characterName!==''||pi.factionName!==''||pi.characterId!=null||pi.factionId!=null||
          !size(sc,'characters')||!size(sc,'factions')||size(sc,'characters')>100||size(sc,'factions')>100||
          sc.characters.some(ch=>ch?.isPlayer)) return;
      const refs=['characterName','factionName'].map(k=>table.describe('playerInfo.'+k));
      if (refs.some(link=>!link?.legacy||link.lock)) return;
      const html='<div class="startPair w3"><div class="startOptions">'+refs.map((link,i)=>{
        const label=i?'开局势力':'开局人物';
        return '<label>'+label+'<select id="start-'+i+'" aria-label="'+label+'"><option value="">选择'+link.label+'</option>'+
          link.table.rows.map((row,index)=>{
            const why=links.unavailable(link,row);
            return '<option value="'+index+'"'+(why?' disabled':'')+'>'+E(row.title+(row.detail?' · '+row.detail:'')+(why?'（'+why+'）':''))+'</option>';
          }).join('')+'</select></label>';
      }).join('')+'</div><div class="startFooter"><small>两项分别选择，不改变官职与归属。</small>'+
        btn('reviewStart','核对人选','right','inkBtn')+'</div></div>';
      return {html,refs};
    }
    return {guide,review,pair,detail};
  }
  global.TM.ScrollCheck={create};
})(window);
