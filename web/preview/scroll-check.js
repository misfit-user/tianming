// 基础校验仍由原工坊执行。这里只组织不同层次的问题、可核对的目标和新卷的起笔入口。
(function(global){
  'use strict';
  const fields=global.TM.ScrollFields,links=global.TM.ScrollLinks,locale=global.TM.ScrollLocale;
  const size=(sc,k)=>Array.isArray(fields.at(sc,k))?fields.at(sc,k).length:0;
  const targets={characters:1,factions:2,factionRelations:2,events:7,'military.initialTroops':6};
  const names={characters:'人物',factions:'势力',factionRelations:'势力关系',events:'事件',
    'military.initialTroops':'军队',id:'剧本编号',name:'剧本名'};
  const formatFields={
    characters:['人物名册','人物 · 名册','人物列表'],
    factions:['势力名册','势力 · 名册','势力列表'],
    events:['事件档案','事件 · 档案','事件列表，或按类别分组的事件档案'],
    variables:['推演变量','推演规则 · 推演变量','变量列表，或按类别分组的变量档案'],
    globalRules:['全局规则','推演规则 · 全局规则','一段规则正文，或规则列表'],
    adminHierarchy:['行政登记','行政区划 · 行政登记','辖区列表，或按势力分组的行政档案']
  };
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
  // Only group an actual character-to-faction issue and that same faction's
  // leader-name issue. Both names must disagree with uniquely resolved old IDs.
  // Do not invent missing IDs, select a namesake, or change the user's opening.
  function oneRepair(sc,table,row,root,leaf,targetRoot){
    const path=row.hit?.path, hit=new RegExp('^'+root+'\\.(0|[1-9][0-9]*)\\.'+leaf+'$').exec(path||'');
    if(!hit||row.checkKind!=='roster'||!row.route.boundId||!row.route.hasControl||row.route.locked)return null;
    const link=table.describe(path), binder=link?.table.byId.get(row.route.boundId), match=link&&links.lookup(link);
    if(!link||link.multi||link.lock||link.storedId||binder?.length!==1||
       match?.row!==binder[0]||match.warning!=='名称与编号不符')return null;
    const ref=binder[0].source, index=sc[targetRoot].indexOf(ref);
    if(index<0||!ref||typeof ref.name!=='string'||!ref.name.trim()||ref.name.length>180)return null;
    const origin=global.TM.ScrollHandoff.inspect(sc,path), destination=global.TM.ScrollHandoff.inspect(sc,targetRoot+'.'+index);
    if(!origin?.owner?.unique||!destination?.owner?.unique||![origin.owner.idKey,destination.owner.idKey].every(k=>k==='id'||k==='stableId'))return null;
    let diffs;
    try{diffs=links.changes(sc,link,binder[0]);}catch(_){return null;}
    if(diffs.length!==1||diffs[0].path!==path||diffs[0].to!==ref.name||typeof diffs[0].from!=='string')return null;
    return {path,root,owner:origin.owner,linked:destination.owner,companion:leaf+'Id',
      from:diffs[0].from,to:ref.name,label:row.title+' · '+row.label};
  }
  function cluster(sc,table,rows){
    if(!global.TM.ScrollHandoff||!Array.isArray(sc.characters)||!Array.isArray(sc.factions))return null;
    const all=new Map(rows.map((row,i)=>[row.hit?.path,{row,i}]));
    for(const [aid,row] of rows.entries()){
      if(!row.hit?.path?.startsWith('characters.'))continue;
      const primary=oneRepair(sc,table,row,'characters','faction','factions');
      if(!primary)continue;
      const pair=all.get(primary.linked.path+'.leader');
      const related=pair&&oneRepair(sc,table,pair.row,'factions','leader','characters');
      if(related){
        return {aid,bid:pair.i,primary,related};
      }
    }
    return null;
  }
  const legacyOpeningHelp={
    'legacy-character-id':'指定的人物没有唯一对应的名册条目，请重新核对开局人物。',
    'legacy-player-ambiguous':'不止一人标作主角，请明确选定开局人物。',
    'character-dead':'现有开局人选已死亡，请核对人物状态或改选。',
    'legacy-player-id':'开局人物缺少可唯一识别的编号，请核对人物名册。',
    'legacy-faction-unresolved':'开局势力没有唯一对应的名册条目，请核对势力。',
    'legacy-player-unresolved':'请从名册指定开局人物和势力。'
  };
  // 只做同步资料核对。绝不读取地图资产、创建源快照、调用模型或运行开局。
  // 游戏副本会产生新剧本编号；旧卷原编号有问题，不意味着副本也缺编号。
  function copyReadiness(book) {
    const missingPeople=!size(book,'characters'),missingFactions=!size(book,'factions');
    const unresolved={state:'unverified',title:'尚未核实开局身份',detail:'可去校验核对开局资料。',action:'check'};
    if (missingFactions||missingPeople) return {state:'needs',title:missingFactions&&missingPeople?'还缺势力与人物':missingFactions?'还缺开局势力名册':'还缺开局人物名册',
      detail:(missingFactions&&missingPeople?'先建势力和人物，再自行指定开局身份。':
        missingFactions?'当前没有可选的势力，先登记一个势力。':'当前没有可选的人物，先登记一人。'),action:missingFactions?'factions':'characters'};
    const c=global.TM.StartContracts,world=global.TM.NativeWorld;
    if (!c) return unresolved;
    try {
      const source=c.isId(book.id)?book:{...book,id:'workshop-copy-inspection'};
      const capabilities=world?.capabilities,hasCaps=Array.isArray(capabilities);
      const report=c.inspect(source,{capabilities});
      const chosen=(report.profiles||[]).filter(profile=>profile.enabled===true&&profile.summary);
      if (report.mode==='legacy') {
        if(chosen.length===1) return {state:'known',title:'已识别开局身份',
          detail:[chosen[0].summary.characterName,chosen[0].summary.factionName].filter(Boolean).join(' · ')};
        const reason=report.errors?.find(row=>Object.hasOwn(legacyOpeningHelp,row.code));
        return {state:'needs',title:'请核对开局身份',detail:reason?legacyOpeningHelp[reason.code]:unresolved.detail,action:'identity'};
      }
      if (report.mode!=='native') return unresolved;
      const runtimeIssues=typeof world?.inspect==='function'?world.inspect(source):[];
      const share=runtimeIssues[0]||report.errors?.[0];
      if (share) return {state:'needs', title:'开局共用设置待核对',
        detail:locale.validation(share.message).slice(0,180),action:'check'};
      const sourceProfiles=Array.isArray(source.nativeStart?.profiles)?source.nativeStart.profiles:[];
      const disabled=sourceProfiles.filter(row=>row?.enabled===false).length;
      if (!hasCaps) {
        const structurallyValid=report.profiles.filter((row,i)=>sourceProfiles[i]?.enabled===true&&row.valid&&row.summary).length;
        return {state:'unverified',title:'尚未核实本机开局支持',
          detail:(structurallyValid?'有 '+structurallyValid+' 个方案的基本资料可识别。':'当前没有通过基本资料核对的方案。')+
            '未取得正式运行能力目录。',action:'check'};
      }
      const pending=sourceProfiles.length-disabled-chosen.length;
      const notices=[disabled?disabled+' 个方案已停用':'',pending?pending+' 个方案待核对':''].filter(Boolean);
      if (!chosen.length) {
        const first=report.profiles.find((row,i)=>sourceProfiles[i]?.enabled!==false&&row.errors?.length)?.errors[0];
        return {state:'needs',title:'尚无通过资料核对的开局方案',
          detail:[first?.message&&locale.validation(first.message).slice(0,170),notices.join('，')].filter(Boolean).join('。')||'请核对本卷的开局设置。',action:'check'};
      }
      const roleNames={headOfState:'元首',regent:'摄政',delegatedRepresentative:'受托代表'};
      const options=chosen.slice(0,6).map(({summary})=>[summary.factionName,summary.characterName,roleNames[summary.roleKind]].filter(Boolean).join(' · '));
      return {state:'known',title:'已识别 '+chosen.length+' 个开局方案',
        detail:notices.length?'另有 '+notices.join('、')+'；不影响其他已识别方案。':'在正式游戏中再由玩家选定身份。',
        choices:options,total:chosen.length};
    } catch (_) { return unresolved; }
  }
  function formatIssues(report) {
    return (report.locations||[]).map(issue=>{
      const p=issue.kind==='shape'&&Object.hasOwn(formatFields,issue.field)?formatFields[issue.field]:null;
      if (p) return {...issue,label:p[0],place:p[1],expected:p[2],repair:true};
      if (issue.kind==='identity') return {...issue,label:'缺少可识别的剧本名称',place:'剧本总览 · 卷首',
        guidance:'先在基础错误中补上剧本名，再回来下载。'};
      return {...issue,label:locale.validation(issue.text),place:'当前文件',
        guidance:'请从案卷库打开可读原稿；不会自动重建或覆盖正文。'};
    });
  }
  function create({btn,icon,E}) {
    function copyOpening(book) {
      const info=copyReadiness(book), label={factions:'登记势力',characters:'登记人物',identity:'核对身份',check:'查看校验'}[info.action];
      return '<section class="r23Opening" data-opening="'+info.state+'" aria-labelledby="r23OpeningTitle"><div class="r23OpeningBody">'+
        '<div><small>开局资料 <span>不影响下载</span></small><h3 id="r23OpeningTitle">'+E(info.title)+'</h3><p>'+
        E(info.detail)+'</p></div>'+(label?btn('exportOpening:'+info.action,label,'right','inkBtn r23OpeningAction'):'')+'</div>'+
        (info.choices?.length?'<details><summary>查看已识别的身份</summary><ul>'+
          info.choices.map(label=>'<li>'+E(label)+'</li>').join('')+(info.total>info.choices.length?'<li>另有 '+(info.total-info.choices.length)+' 项</li>':'')+'</ul></details>':'')+
        '<p class="r23OpeningFoot">'+(info.state==='known'?'这里仅核对资料，没有启动游戏。':'仍可下载为未完成的改编稿。')+'</p></section>';
    }
    function review(sc,issues,report,start,canPlan,previous=null,canStage=false,resumingExport=false,{formats=[],formatFixed=''}={}){
      const errors=[],warnings=[],surface=[],rosterRows=[],rows=[],table=links.create(sc),roster=links.rosterChecks(sc);
      const rosterPaths=new Set(roster.map(problem=>problem.path));
      function add(item,list,field) {
        const i=rows.push(item)-1;
        if(field!=='roster'&&list!==errors&&item.hit?.path&&rosterPaths.has(item.hit.path))return;
        const inner='<span><b>'+E(item.caption)+'</b>'+(item.tip?'<small>'+E(item.tip)+'</small>':'')+
          (item.detail&&!item.route?.hasControl?'<small class="checkWhere">'+E(item.detail)+'</small>':'')+'</span>';
        const attrs=' data-check-field="'+E(field||'')+'"'+(item.hit?' data-check-path="'+E(item.hit.path)+'"':'');
        const main=item.action?btn('fixCheck:'+i,inner+'<strong>'+E(item.action)+icon('right')+'</strong>','','checkRow',attrs):
          '<p class="checkRow"'+attrs+'>'+inner+'</p>';
        const actions=item.route?.hasControl&&!item.route.locked&&!item.colliding?
          btn('checkDetail:'+i,'依据','','checkSecondary','aria-label="查看该项依据及技术位置"')+
          (canStage&&item.counsel?btn('checkCounsel:'+i,'交国师核查','fan','checkSecondary r18SecondaryCounsel','title="也可以从依据中准备交办，不会发送"'):''):'';
        list.push(actions?'<div class="checkIssueGroup">'+main+'<div class="checkIssueActions">'+actions+'</div></div>':main);
      }
      for (const issue of issues) {
        const list=issue.level==='error'?errors:issue.location?.kind==='surface'?surface:warnings;
        add(explain(sc,issue,report,table),list,issue.location?.field);
      }
      for(const problem of roster)add(explainRoster(sc,problem,table),rosterRows,'roster');
      const selected=canStage&&cluster(sc,table,rows);
      const canPick=!Object.hasOwn(sc,'nativeStart')&&fields.groups(sc,0,'',0).some(([title])=>title==='开局身份');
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
      const counts={errors:issues.filter(issue=>issue.level==='error').length,warnings:issues.filter(issue=>issue.level!=='error').length,roster:roster.length};
      const batch=selected?'<section class="r18CheckBatch"><div><small>国师 · 一次核对两章</small><h3>把同一势力的两处关联一起核对</h3><p>'+
        E(selected.primary.owner.name)+'的所属势力、'+E(selected.related.owner.name)+'的首领，两处都能用本卷现有编号核对。</p></div>'+
        btn('checkCluster','预览交办','fan','inkBtn','aria-describedby="r18CheckBatchNote"')+
        '<small id="r18CheckBatchNote">先定范围，不会发送或写入。</small></section>':'';
      const formatSection=formats.length?'<section class="r22FormatSection" aria-labelledby="r22BlockedTitle">'+
        '<h3 id="r22BlockedTitle" tabindex="-1">阻止下载的格式问题</h3><p>只处理有问题的栏目；不会清空原文，也不会新建或覆盖案卷。</p>'+
        formats.map((row,i)=>{
          const label='<span><b>'+E(row.label)+'</b><small>'+E(row.place)+(row.expected?' · 应为'+E(row.expected):'')+'</small>'+
            (row.guidance?'<small>'+E(row.guidance)+'</small>':'')+'</span>';
          return row.repair?btn('checkFormat:'+i,label+'<strong>恢复格式'+icon('right')+'</strong>','','checkRow r22FormatRow'):
            '<div class="checkRow r22FormatRow">'+label+'</div>';
        }).join('')+'</section>':'';
      const change=previous?'<p class="note checkRecheck" role="status">'+
        (formatFixed?'已处理「'+E(formatFixed)+'」。改动未入案卷库，可撤销。':'已按当前正文重新校验。')+
        ' 错误 '+previous.errors+' → '+counts.errors+
        '，提示 '+previous.warnings+' → '+counts.warnings+'，名册冲突 '+previous.roster+' → '+counts.roster+'。本次校验没有保存正文。</p>':'';
      const html='<div class="checkSummary '+(errors.length||formats.length?'hasErrors':'')+'"><div><small class="supportKicker">工坊 · 朱批校样</small><b>'+
        (formats.length?'先修复阻止下载的格式':errors.length?'先改会挡住制作的项':roster.length?'基础检查通过，还有关联待核对':'基础检查未见错误')+'</b><p>这是书卷的资料检查，不是实际开局测试。</p></div><dl><div><dt>基础错误</dt><dd>'+counts.errors+'</dd></div>'+
        (formats.length?'<div><dt>下载阻断</dt><dd>'+formats.length+'</dd></div>':'')+
        '<div><dt>提示</dt><dd>'+counts.warnings+'</dd></div><div><dt>名册冲突</dt><dd>'+counts.roster+'</dd></div></dl></div>'+change+(formats.length?'':batch)+
        '<div class="checkBody">'+formatSection+(formats.length?batch:'')+'<div class="checkDocket'+(errors.length?'':' r18CheckSingle')+'">'+
        (errors.length?'<section class="checkPaper checkIssues"><h3>先处理会挡住开局的问题</h3>'+
          '<div class="checkErrors">'+errors.join('')+'</div></section>':'')+
        '<div class="checkMargin">'+(rosterRows.length?'<section class="checkPaper checkRoster"><h3><i>名</i> 核对名册</h3>'+
          '<p class="checkClear">名称和编号可能指向不同条目。既有旧称不一定是错；按每条提示核对。</p>'+rosterRows.join('')+'</section>':'')+
        '<section class="checkPaper"><h3>核对开局</h3>'+
        ((needsPeople&&starter)?'<div class="checkRow openingCheck">'+openingRow+'</div>':
         btn(action,openingRow+'<strong>'+(canPick&&start.issue?'指定身份':'核对开局')+icon('right')+'</strong>','','checkRow openingCheck'))+'</section>'+
        (warnings.length||surface.length?'<section class="checkPaper"><h3>可以晚些核对</h3>'+
          (warnings.length?'<details class="checkMissing"><summary>一般提示 · '+warnings.length+'</summary><div class="checkWarnings">'+warnings.join('')+'</div></details>':'')+
          (surface.length?'<details class="checkMissing"><summary>剧本缺项 · '+surface.length+'</summary>'+
            '<p>请按剧本实际设置逐项核对；不会自动填入占位资料。</p>'+surface.join('')+'</details>':'')+'</section>':'')+'</div></div>'+
        '<div class="checkColophon"><p class="checkScope">已登记资料 '+report.summary.present+' / '+report.summary.total+'，必需项缺 '+report.summary.requiredMissing+
         '。基础校验不等于实际开局通过。</p>'+
        (!selected&&task?'<details class="r18CheckMore"><summary>更多核对方式</summary>'+btn('checkPlan','整卷拟检查计划','fan','checkPlan','title="只带入要求，不会自动发送"')+'</details>':'')+'</div></div>'+
        '<div class="actions">'+btn('recheck','重新校验','undo','inkBtn')+btn('auditRefs','核对关联','search','inkBtn')+btn('audit','字段对照','scroll','inkBtn')+
        btn('sandbox','预检开局','inspect',resumingExport||errors.length||formats.length?'inkBtn':'vermilion',errors.length?'disabled':'')+
        (resumingExport?btn('checkResumeExport','回到导出','out','vermilion'):'')+'</div>';
      return {html,rows,task,counts,cluster:selected||null};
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
        (canStage&&row.counsel?btn('checkCounsel:'+index,row.counsel?.canPropose?'交国师拟稿':'交国师解释','fan','inkBtn','title="只带入范围与要求，不会自动发送"'):'')+'</div>';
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
    return {guide,review,pair,detail,copyOpening};
  }
  global.TM.ScrollCheck={create,formatIssues,copyReadiness};
})(window);
