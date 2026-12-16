// 基础校验仍由原工坊执行。这里只组织不同层次的问题、可核对的目标和新卷的起笔入口。
(function(global){
  'use strict';
  const fields=global.TM.ScrollFields,links=global.TM.ScrollLinks,locale=global.TM.ScrollLocale;
  const size=(sc,k)=>Array.isArray(fields.at(sc,k))?fields.at(sc,k).length:0;
  const targets={characters:1,factions:2,factionRelations:2,events:7};
  const names={characters:'人物',factions:'势力',factionRelations:'势力关系',events:'事件',id:'剧本编号',name:'剧本名'};
  const fresh=sc=>sc.map?.source==='scenario-editor-reset-starter' && !Object.hasOwn(sc,'nativeStart');
  function itemTarget(sc,loc) {
    let {field,bucket,index,key}=loc;
    const m=targets[field];
    if (m===undefined || !Number.isInteger(index) || index<0) return;
    if (bucket!==undefined && (!fields.safePart(bucket)||field!=='events')) return;
    const list=field+(bucket!==undefined?'.'+bucket:'');
    const section=fields.buckets(sc,m).findIndex(([path])=>path===list);
    const item=fields.at(sc,list)?.[index];
    if (section<0 || !item || typeof item!=='object') return;
    const path=list+'.'+index;
    if (!['name','title','from','to','faction'].includes(key)) key=item.name?'name':item.title?'title':'';
    return {m,r:index,t:0,section,path:key?path+'.'+key:undefined};
  }
  function explain(sc,issue,report) {
    const loc=issue.location;
    if (!loc) return {caption:locale.validation(issue.text)};
    const {field,kind}=loc;
    const surface=report.rows.find(s=>s.field===field);
    const label=names[field]||(surface?.title!==field&&surface?.title)||locale.path(field,sc);
    if (kind==='empty' && Array.isArray(sc[field])) {
      const faction=field==='factions';
      return {caption:'还没有'+label,tip:faction?'新建时可一并补录首领。':'录入姓名，可选所属势力。',add:targets[field],action:'新增'+label};
    }
    if (kind==='link') {
      const hit=itemTarget(sc,loc);
      const row=sc[field]?.[loc.index];
      if (hit) return {caption:field==='characters'?(row.name||'第 '+(loc.index+1)+' 人')+' · 所属势力未匹配':
        '第 '+(loc.index+1)+' 条势力关系 · '+(loc.key==='from'?'起点':'对象')+'未匹配',
        tip:'原记「'+String(row[loc.key]??'')+'」，可保留原文。',hit,choose:true,action:'重新选择'};
    }
    if (kind==='duplicate') {
      const hit=itemTarget(sc,loc);
      if (hit) return {caption:label+' · 重复'+(['id','stableId'].includes(loc.key)?'编号':'名称')+'「'+loc.value+'」',
        tip:'定位到后出现的条目。'+(['id','stableId'].includes(loc.key)?'编号请在专业表单核对。':'请先核对是否同名。'),hit,action:'定位条目'};
    }
    const caption=kind==='empty'?label+'列表结构异常':label+'未填写';
    const canLocate=fields.groups(sc,0,'',0).some(([,rows])=>rows.some(([path])=>path===field));
    const tip=kind==='surface'?(field==='startYear'&&sc.gameSettings?.startYear!=null?'历法开局年为 '+sc.gameSettings.startYear+'。可沿用或另填。':
      surface?.group||'运行字段'):kind==='empty'?'保留原结构，请手动核对。':'请核对原卷。';
    if (canLocate) return {caption,tip,hit:{m:0,t:0,r:0,section:0,path:field},action:'前往填写'};
    if (surface || field==='id') return {caption,tip,field,action:'专业表单'};
    return {caption:locale.validation(issue.text)};
  }
  function create({btn,icon,E}) {
    function review(sc,issues,report,start,canPlan) {
      const errors=[],warnings=[],surface=[],rows=[];
      for (const issue of issues) {
        const item=explain(sc,issue,report);
        const list=issue.level==='error'?errors:issue.location?.kind==='surface'?surface:warnings;
        const i=rows.push(item)-1;
        const text='<span><b>'+E(item.caption)+'</b>'+(item.tip?'<small>'+E(item.tip)+'</small>':'')+'</span>';
        list.push(item.action?btn('fixCheck:'+i,text+'<strong>'+E(item.action)+icon('right')+'</strong>','','checkRow',
          'data-check-field="'+E(issue.location.field)+'"'):'<p class="checkRow">'+text+'</p>');
      }
      const roster=links.rosterChecks(sc);
      if (roster.length) warnings.push(btn('auditRefs','<span><b>名册冲突 · '+roster.length+' 项</b><small>'+
        E(roster[0].message)+'</small></span><strong>核对关联'+icon('right')+'</strong>','','checkRow',
        'data-check-field="roster"'));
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
      const task=(canPlan && (errors.length||warnings.length||surface.length||start.issue))?
        '请先查阅本卷的校验结果与名册'+scope+'。基础校验有 '+errors.length+' 项错误、'+
        (warnings.length+surface.length)+' 项提示。请区分要修的问题和可以保留的旧称，逐项列出影响范围。'+
        (start.issue?'开局身份也待核对，不能替我选人。':'不要改变开局身份。')+
        '先给我修订计划，等我批准再改；不要凭空编造人物、编号或史料。':'';
      const html='<div class="checkSummary '+(errors.length?'hasErrors':'')+'"><div><small class="supportKicker">工坊 · 朱批校样</small><b>'+
        (errors.length?'先处理阻断项':'基础校验无阻断项')+'</b></div><dl><div><dt>错误</dt><dd>'+errors.length+'</dd></div>'+
        '<div><dt>提示</dt><dd>'+(warnings.length+surface.length)+'</dd></div></dl></div>'+
        '<div class="checkBody"><div class="checkDocket">'+
        '<section class="checkPaper checkIssues"><h3><i>一</i> 先处理</h3>'+
        (errors.length?'<div class="checkErrors">'+errors.join('')+'</div>':
          '<p class="checkClear">基础校验未发现会阻断的错误。</p>')+'</section>'+
        '<div class="checkMargin"><section class="checkPaper"><h3><i>二</i> 核对开局</h3>'+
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
        '<div class="actions">'+btn('auditRefs','核对关联','search','inkBtn')+btn('audit','字段对照','scroll','inkBtn')+
        btn('sandbox','沙盒预检','inspect','inkBtn',errors.length?'disabled':'')+'</div>';
      return {html,rows,task};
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
    return {guide,review,pair};
  }
  global.TM.ScrollCheck={create};
})(window);
