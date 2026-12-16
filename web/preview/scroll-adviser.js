// 著卷·案侧国师。仅负责本机候选、差异和界面；不持有活动剧本，不调用模型，也不写正文。
(function (global) {
  'use strict';
  const labels={batch:'本机改文',command:'本机改文',binding:'本卷关联',local:'本机规则',material:'按材料组稿',manual:'自拟改文',model:'模型拟文'};
  const MAX_MATERIALS=8, MAX_MATERIAL_LENGTH=6000, MAX_TEXT=16000;
  const abortError=()=>Object.assign(new Error('已停止。'),{name:'AbortError'});
  function abortable(action, signal) {
    return new Promise((resolve,reject)=>{
      const cancel=()=>reject(abortError());
      if (signal.aborted) {cancel();return;}
      signal.addEventListener('abort',cancel,{once:true});
      Promise.resolve().then(()=>{
        if (signal.aborted) throw abortError();
        return action();
      }).then(resolve,reject).finally(()=>signal.removeEventListener('abort',cancel));
    });
  }
  function wait(signal, ms) {
    return new Promise((resolve,reject)=>{
      if (signal.aborted) {reject(abortError());return;}
      const timer=setTimeout(()=>{
        signal.removeEventListener('abort',cancel);
        resolve();
      },ms);
      function cancel() {clearTimeout(timer);reject(abortError());}
      signal.addEventListener('abort',cancel,{once:true});
    });
  }
  function variants(from, material) {
    const options=[];
    const add=(label,to)=>{
      if (to.trim() && to!==from && to.length<=MAX_TEXT && !options.some(item=>item.to===to)) options.push({label,to});
    };
    if (material) {
      if (!from.trim()) add('用作新稿',material.text);
      else {
        if (!from.includes(material.text)) add('保留原文，另起一段',from.trimEnd()+'\n\n'+material.text);
        add('以材料替换全文',material.text);
      }
    } else {
      // 只处理空白，不解释或改写史书、专名、引文和规则。
      const tidy=from.replace(/\r\n?/g,'\n').replace(/[ \t]+$/gm,'').trimEnd();
      add('清除行尾空白',tidy);
      add('整理连续空行',tidy.replace(/\n(?:[ \t]*\n){2,}/g,'\n\n'));
    }
    return options;
  }
  async function localReview({from,material},signal,progress) {
    progress('1/3 · 核对所选字段…');
    await wait(signal,260);
    progress('2/3 · '+(material ? '将材料组合成候选…':'检查段落空白…'));
    await wait(signal,290);
    const options=variants(from,material);
    progress('3/3 · 准备前后对照…');
    await wait(signal,280);
    return options;
  }
  function splitDiff(from,to) {
    const left=Array.from(from), right=Array.from(to);
    const n=Math.min(left.length,right.length);
    let i=0,j=0;
    while (i<n && left[i]===right[i]) i++;
    while (j<n-i && left[left.length-1-j]===right[right.length-1-j]) j++;
    return {
      head:left.slice(0,i).join(''),
      before:left.slice(i,left.length-j).join(''),
      after:right.slice(i,right.length-j).join(''),
      tail:left.slice(left.length-j).join('')
    };
  }
  function panels(x) {
    const {E,q}=x, {head,before,after,tail}=splitDiff(q.from,q.to);
    const context=36, lead=Array.from(head), end=Array.from(tail);
    const cut=x.compact && (lead.length>context || end.length>context);
    const prefix=cut && lead.length>context ? '<span class="gsOmitted">…</span>'+E(lead.slice(-context).join('')) : E(head);
    const suffix=cut && end.length>context ? E(end.slice(0,context).join(''))+'<span class="gsOmitted">…</span>' : E(tail);
    const changes=(text,element)=>prefix+(text ? '<'+element+'>'+E(text)+'</'+element+'>' : '')+suffix;
    return (!x.hideMode && (lead.length>context || end.length>context) ? '<div class="gsDiffMode">'+x.btn('adviserDiff',
      cut?'看完整原文与拟改':'只看改动附近','','outline','aria-pressed="'+!!cut+'"')+'</div>' : '')+
      '<div class="gsDiffGrid">'+
      '<section class="diff original"><b>原文 <small>'+Array.from(q.from).length+' 字</small></b><p tabindex="0" aria-label="原文">'+
      (q.from ? changes(before,'del') : '<i>空白</i>')+'</p></section>'+
      '<section class="diff revised"><b>拟改 <small>'+Array.from(q.to).length+' 字</small></b><p tabindex="0" aria-label="拟改">'+
      changes(after,'ins')+'</p></section></div>'+
      (q.source==='local' ? '<p class="same">本机规则只改空白；可通过字数、段落和删除标记核对。</p>' : '');
  }
  function batchReview(x) {
    const {q,btn,E,stale,elsewhere}=x;
    const chosen=q.items.filter(v=>v.selected).length;
    return '<article class="aiItem gsProposal gsBatch" tabindex="-1"><h3>核对改动</h3>'+
      '<div class="aiPath">'+btn('locate',E(q.name)+' · 开卷文字','pin')+
      '<span class="gsReviewStatus" data-stale="'+!!stale+'">'+(stale?'已过期':'未写入')+'</span></div>'+
      '<p class="same">本机改文 · 只采纳选中的段落。</p>'+
      q.items.map((item,i)=>'<section class="gsBatchRow"><label><input type="checkbox" data-batch="'+i+'" '+
        (stale?'disabled ':'')+(item.selected?'checked':'')+'>'+E(item.label)+'</label>'+
        panels({...x,q:item,compact:false,hideMode:true})+'</section>').join('')+
      (stale?'<p class="warn">原卷已有变化，请重新核对。</p>':'')+
      '<div class="actions">'+btn('reject','退回修改','back','outline')+(elsewhere&&!stale?btn('locate','回到原条目','pin','jade'):
        btn('adopt','<span id="batchLabel">采纳 '+chosen+' 处</span>','check','jade',stale||!chosen?'disabled':''))+'</div></article>';
  }
  function review(x) {
    const {btn,E,q,stale,elsewhere,icon,openTask}=x;
    if (q?.source==='batch') return batchReview(x);
    if (!q) return '<div class="gsEmpty"><span>'+icon('inspect')+'</span><h4>暂无待审稿</h4>'+
      '<p>待审稿与正文分开。生成候选后，先核对前后文，再决定是否采纳。</p>'+openTask+'</div>';
    return '<article class="aiItem gsProposal" tabindex="-1"><h3>核对改动</h3><div class="aiPath">'+btn('locate',E(q.name)+' · '+E(q.label),'pin')+
      '<span class="gsReviewStatus" data-stale="'+!!stale+'">'+(stale?'已过期':'未写入')+'</span></div>'+
      '<div class="gsReceipt"><b>'+E(labels[q.source])+'</b>'+(q.material?'<span>据所选材料 · '+E(q.material)+'</span>':'')+'</div>'+
      (q.source==='binding' && q.edits.length>1?
        '<details class="gsHistory"><summary>一并更新 '+(q.edits.length-1)+' 处关联</summary>'+
        q.edits.slice(1).map(e=>{const L=global.TM.ScrollLocale;
          return '<p>'+E(L.path(e.path))+'：'+E(L.value(e.path,e.from))+' → '+E(L.value(e.path,e.to))+'</p>';}).join('')+'</details>':'')+
      (q.options?.length>1 ? '<div class="gsVariants" role="group" aria-label="拟文候选">'+q.options.map((v,i)=>
        btn('adviserOption:'+i,'<small>方案 '+(i+1)+'</small><span>'+E(v.label)+'</span>','','',
          'aria-pressed="'+(q.index===i)+'"')).join('')+'</div>' : '')+panels(x)+
      (stale?'<p class="warn">原卷已有变化，不能采纳旧稿。请重新检查当前正文再拟稿。</p>':
        elsewhere?'<p class="same">正在查看其他条目。回到原条目后才可采纳。</p>':'<p class="same">采纳前不改动剧本，采纳后可撤销。</p>')+
      '<div class="actions">'+btn('reject','退回修改','back','outline')+
      (elsewhere&&!stale ? btn('locate','回到原条目','pin','jade') :
      btn('adopt','采纳','check','jade',stale?'disabled':''))+'</div></article>';
  }
  // 只解释带明确界限的本机指令。未知请求绝不当成正文，且不因输入而触发外发。
  function parseTask(raw,label) {
    const input=String(raw||'').trim().replace(/^请(?:帮我)?\s*/,'');
    if (/^(?:整理|清理)(?:空白|空行|原文|多余空行|行尾空白)[。！!]?$/u.test(input)) return {kind:'tidy'};
    if (/^(?:使用材料|按材料组稿)[。！!]?$/u.test(input)) return {kind:'material'};
    if (/^(?:打开|编辑|修订|修改|绘制|调整|请国师修)?(?:舆图|地图|地块|修图)(?:[：:\s，。]|$)/u.test(input)) return {kind:'atlas'};
    const prose={'剧本概述':'overview','概述':'overview','时代背景':'background','背景':'background','开场白':'opening','旧版开场':'openingText'};
    const lines=input.split(/\r?\n/).filter(v=>v.trim());
    const rows=lines.map(line=>line.trim().match(/^(?:把|将)?(剧本概述|概述|时代背景|背景|开场白|旧版开场)\s*(改为|改成|替换为|追加)\s*[：:]\s*(.*)$/u));
    if (rows.length>1 && rows.filter(Boolean).length>1) {
      if (!rows.every(Boolean)) return {kind:'invalidBatch'};
      return {kind:'batch',lines:rows.map(x=>({path:prose[x[1]],label:x[1],append:x[2]==='追加',value:x[3].trim()}))};
    }
    if (rows.length===1 && rows[0] && rows[0][1]!==label)
      return {kind:'batch',lines:[{path:prose[rows[0][1]],label:rows[0][1],append:rows[0][2]==='追加',value:rows[0][3].trim()}]};
    const subject=input.replace(/^(?:把|将)(?=.{0,76}(?:首领|统帅|领袖|代表))/u,'').trim();
    const named=subject.match(/^([^，。！？：:\n]{1,75}?)(?:的)?(首领|统帅|领袖|代表)\s*(?:改为|改成|换成|设为|设置为|换为)[：:\s]*([^，。！？：:\n]{1,75})[。！]?$/u);
    if (named) return {kind:'bind',subject:named[1].trim().replace(/^(?:本条|当前)$/u,''),field:named[2],value:named[3].trim()};
    const direct=subject.match(/^(首领|统帅|领袖|代表)\s*(?:改为|改成|换成|设为|设置为|换为)[：:\s]*([^，。！？：:\n]{1,75})[。！]?$/u);
    if (direct) return {kind:'bind',field:direct[1],value:direct[2].trim()};
    const update=input.match(/^(?:把|将)?([^：:\n]{0,60}?)(改为|改成|改写为|替换成|替换为|写成|设为|设置为|追加|附上|另起一段)\s*[：:]\s*([\s\S]*)$/u);
    if (update) {
      const field=update[1].trim().replace(/^(?:本条的?|当前的?|这段的?)/u,'');
      const value=update[3].trim(), append=/^(?:追加|附上|另起一段)$/.test(update[2]);
      if (!append && ['首领','统帅','领袖','代表','所属势力','势力','长官','任职者','驻防统帅','首都','都城'].includes(field))
        return {kind:'bind',field,value};
      if (field && !['原文','全文','正文',label,label?.split(' · ').pop()].includes(field)) return {kind:'mismatch',field};
      return {kind:append?'append':'replace',value};
    }
    const appoint=input.match(/^(?:任命|选|让|任|由)([^，。！？：:\n]{1,70}?)(?:担任|出任|当|为|任)(首领|统帅|领袖|代表|长官|任职者|驻防统帅)[。！!]?$/u);
    if (appoint) return {kind:'bind',field:appoint[2],value:appoint[1].trim()};
    // 结构任务不交给仅能写一个文字字段的模型；只带入原国师输入框，由玩家确认发送。
    if (/^(?:整卷|全卷|跨条目|同时(?:修改|调整|改写|补充)|批量|建立|增设|新建|新增|删除|移除|创建|为.{1,25}?(?:组建|建立|增设|新增|新建|创建))|(?:改写|修改|完善|编写).{1,14}(?:概述|背景|开场白).{1,9}(?:概述|背景|开场白)/u.test(input))
      return {kind:'whole'};
    return {kind:input?'request':'idle'};
  }
  function task(x) {
    const {btn,icon,E,name,options,selected,offline,materials,chosen,instruction,endpoint,linkExample}=x;
    const selectedLabel=options.find(([p])=>p===selected)?.[1];
    const heading=selectedLabel||'当前条目';
    const target=options.length?
      '<select id="target" aria-label="拟改字段">'+options.map(([p,label])=>
        '<option '+(p===selected?'selected ':'')+'value="'+E(p)+'">'+E(label)+'</option>').join('')+(offline?'':'<option value="@full">整卷 · 多条目…</option>')+'</select>':
      '<small>暂无可拟写的正文</small>';
    const agentMode=x.scope==='agent',fieldMode=x.scope==='field';
    const example=agentMode?(x.overview?'先查卷内名册，再设齐国，立田昭为首领，令田忌领临淄军。核对各项归属后给我看。':
      '核对「'+name+'」与本卷其他条目的关系，列出矛盾，先不要改动。'):linkExample?'任命'+linkExample.person+'为'+linkExample.label:
      endpoint?'将'+heading+'压缩为一句话，保留时间与地名。':'改为：青州初定，诸军还镇。';
    const extras=btn('adviserTab:materials','材料'+(materials.length?' '+materials.length:''),'book','outline')+
      btn('adviserMap','修订舆图','map','outline')+
      (options.length?btn('adviserLocal','整理空白','inspect','outline'):'')+
      (chosen && options.length?btn('adviserMaterial','按材料组稿','scroll','outline'):'');
    const sample=x.exercise && (x.exercise.available || x.exercise.offer)?
      '<div class="gsTrial"'+(instruction.trim()?' hidden':'')+'>'+
      (x.exercise.available?btn('rehearse','试一次跨章委托','fan','gsTry'):btn('startTrial','另起空卷，试国师','fan','gsTry'))+
      '<small>查名册、建势力、选统帅。模型回复预录，改动由国师实际执行。</small></div>':'';
    const samples=agentMode?
      '<div class="gsExamples" aria-label="交办示例">'+btn('adviserPreset:check','核对关联')+btn('adviserPreset:plan','先拟计划')+'</div>':
      options.length?
      '<div class="gsExamples" aria-label="指令示例">'+
      (linkExample?btn('adviserPreset:link','选'+E(linkExample.label)):'')+
      btn('adviserPreset:replace','改为…')+btn('adviserPreset:append','追加…')+
      (offline&&x.overview?btn('adviserPreset:batch','多段…'):'')+
      (endpoint&&!linkExample?btn('adviserPreset:polish','润色此段'):'')+'</div>':'';
    const prompt='<div class="gsPrompt"><label class="gsLabel" for="instructions">'+(offline?'本机改文或选人':'对国师说')+'</label>'+
      '<textarea id="instructions" rows="4" aria-label="对国师说" maxlength="'+MAX_TEXT+'" enterkeyhint="send" placeholder="例如：'+E(example)+'">'+E(instruction)+'</textarea>'+
      '<div id="gsRun"></div></div>';
    return '<section class="gsAssign'+(x.folio?' r10DockAssign':'')+'">'+
      '<div class="gsTitle"><span class="gsSeal">师</span><div><h3>'+(agentMode?'跨章交办':'修订本卷')+'</h3><small>'+
      (offline?'选定一处原文，再告诉国师想怎么改。':agentMode?'交代要做的事，由国师查卷、起草、校验。':fieldMode?'仅改一段文字，先看前后对照。':'本机指令可直接预览。')+'</small></div></div>'+
      (x.folio?'':sample)+(x.native?btn('agentResume','整卷委托 · '+E(x.native),'right','gsReturnTo'):'')+
      '<div class="gsTarget"><b title="'+E(name)+'">'+E(name)+'</b>'+icon('right')+target+
        '<strong id="gsTaskScope" hidden></strong></div>'+
      (x.folio?'':prompt)+(x.folio?sample:'')+(sample?'':samples)+
      '<div class="svRelated">'+btn('adviserTab:materials','整理材料','book','')+btn('adviserMap','修订舆图','map','')+
      (!offline?btn('agent','会话与权限','fan',''):'')+'</div>'+
      '<details class="gsAdvanced"'+(x.advanced?' open':'')+'><summary>高级</summary>'+
      (offline?'<p>离线包不会联网。可用明确的改文、追加、选人指令，或按材料组稿。</p>'+(sample?samples:''):
        '<label class="gsModeChoice">交办范围<select id="gsMode">'+
          [['agent','国师 · 跨章交办'],['field','只拟当前段落'],['local','本机 · 改文或选人']].map(([k,t])=>
            '<option value="'+k+'"'+(x.scope===k?' selected':'')+'>'+t+'</option>').join('')+'</select></label>'+
        '<p>'+(endpoint?'模型：'+E(endpoint.model)+' · '+E(endpoint.origin):'尚未连接模型。')+'</p>'+
        '<div class="gsGrid">'+btn('agent','会话与权限','fan','outline')+btn('agentSetup','模型设置','','outline')+'</div>')+
      '<div class="gsGrid">'+extras+(x.overview&&!agentMode?btn('adviserPreset:batch','一次改多段','scroll','outline'):'')+'</div>'+
      (chosen?'<p>已选材料：'+E(chosen.name)+'</p>':'')+
      (options.length?'<details class="gsLiteral"><summary>自拟替换全文</summary><div class="compose gsCompose">'+
        '<textarea id="compose" rows="3" maxlength="'+MAX_TEXT+'" placeholder="在这里写完整新稿，不写要求" aria-label="自拟替换全文">'+E(x.textDraft)+'</textarea>'+
        '<div class="composeFoot">'+btn('propose','预览自拟稿','brush','outline')+'</div></div></details>':'')+
      (x.history.length?'<details class="gsHistory"><summary>本卷任务记录 · '+x.history.length+'</summary>'+
        x.history.map((v,i)=>'<div><small>'+E(v.caption)+'</small><p>'+E(v.summary)+'</p>'+
        (v.text?btn('adviserRecall:'+i,'用作新指令','','outline'):'')+'</div>').join('')+'</details>':'')+
      '</details>'+(x.folio?prompt:'')+'</section>';
  }
  function runStrip(x) {
    const {E,btn,kind,endpoint,offline,from}=x;
    if (kind==='exercise') return '<div class="gsDisclosure">本机示范 · 使用预录回复。先看草稿，由你决定是否写入。</div>'+
      '<div class="gsBar"><small>不调用模型</small>'+btn('sendExercise','运行示范','fan','vermilion')+'</div>';
    const remote=kind==='request' && endpoint && x.hasText && x.scope==='field';
    const idle=kind==='idle', map=kind==='atlas', full=!offline && x.scope!=='local' && (kind==='whole'||kind==='request' && !remote);
    const common=full && kind==='whole' && x.common && endpoint;
    const action=common?(x.plan?'sendPlan':'sendWhole'):remote?'sendModel':map?'adviserMap':full?(endpoint?'agent':'agentSetup'):'adviserRun';
    const caption=common?(x.plan?'确认问策':'确认发送'):remote?'确认发送':map?'去修图':full?(endpoint?'核对整卷委托':'设置模型'):
      kind==='tidy'?'整理原文':kind==='material'?'按材料组稿':idle&&x.scope==='agent'?(x.plan?'先问策':'交办'):'预览改动';
    const message=common?'<p>'+(x.plan?'问策 · 本次只读，批准后才起草。':'共审 · 先核对，再应用。')+
        btn('adviserPreset:plan',x.plan?'改用共审':'先拟计划','','gsMode')+'</p><p>将发送要求及相关卷内资料至 '+
        E(endpoint.origin)+'（'+E(endpoint.model)+'），可能计费。</p>':remote?
      '<details class="gsScope"><summary>将发送条目名、字段名、原文和要求</summary><p>'+E(from||'空白')+'</p></details>'+
      '<p>'+E(endpoint.model)+' · '+E(endpoint.origin)+'，可能计费。</p>':
      map?'<p>打开同卷舆图，按原有权限审核。</p>':
      full?'<p>'+(x.plan&&endpoint?'会话有变化，未发送。请先核对权限。':endpoint?'有历史会话、附件或专门权限，请在下方核对后再发。':'尚未配置模型。设置后可回来继续，输入会保留。')+'</p>':
      kind==='whole'&&offline?'<p>跨条目委托需要完整游戏中的模型。离线包可手工建档、按姓名关联、改文。</p>':
      kind==='request' && offline?'<p>离线时请用「改为：新正文」或「追加：文字」。</p>':'';
    return '<div class="gsDisclosure">'+message+'</div><div class="gsBar"><small>'+
      (common?btn('agent','核对权限','','gsMode'):remote?'需确认发送':idle?(x.scope==='agent'?'输入任务开始':'回车预览'):full||map?'不会自动发送':'仅在本机')+'</small>'+
      btn(action,caption,remote||common?'fan':map?'map':full?'right':'inspect','vermilion',idle?'disabled':'')+'</div>';
  }

  function materialView(x) {
    const {btn,E,materials,chosen,offline}=x;
    return '<div class="gsBrief"><div class="gsKicker"><span>材料案匣</span><small>'+materials.length+' / '+MAX_MATERIALS+'</small></div>'+
      '<h3>手边材料</h3><p>粘贴摘录、设定或自备稿。仅在当前页面与案卷暂存，换卷或刷新会清空；' +
      (offline?'不会联网。':'案侧模型拟文不会发送这些材料。')+'</p></div>'+
      '<div class="gsMaterials">'+(materials.length?materials.map((item,i)=>{
        const on=chosen===item;
        return '<article><details><summary><b>'+E(item.name)+'</b><small>'+Array.from(item.text).length+' 字</small></summary>'+
          '<p>'+E(item.text)+'</p></details><div class="actions">'+
          btn('adviserChoose:'+i,on?'取消选用':'选作参考','','outline','aria-pressed="'+on+'"')+
          btn('adviserRemove:'+i,'移除','trash','outline','aria-label="移除 '+E(item.name)+'"')+'</div></article>';
      }).join(''):'<p class="same">还没有材料。材料不会自行进入正文。</p>')+'</div>'+
      '<div class="actions">'+btn('adviserAdd','添加文字材料','plus','outline',materials.length>=MAX_MATERIALS?'disabled':'')+
      (chosen?btn('adviserTab:task','回到交办','fan','jade'):'')+'</div>';
  }
  function render(x) {
    const {btn,E,page,q,note,undoLast}=x;
    const openTask=btn('adviserTab:task','返回交办','back','outline');
    const status=undoLast?
      '<div class="gsSaved"><b>'+x.icon('check')+(x.dirty?'已采纳，尚未保存':'已保存到案卷库')+'</b>'+
      '<p>'+E(x.receipt)+'</p><div class="actions">'+btn('adviserUndo','撤销','undo','outline')+
      (x.dirty?btn('adviserSave','保存','save','jade'):'')+'</div></div>':'';
    const hint=note?'<div class="gsNotice" role="status"><p>'+E(note)+'</p></div>':'';
    const writing=page==='task' || page==='review'&&!q;
    return '<div class="aiScroll gsScroll" data-page="'+page+'">'+
      (writing?(q?btn('adviserTab:review','返回待审稿','back','outline'):'')+hint+status+task(x):
       page==='materials'?openTask+materialView(x):review({...x,openTask}))+'</div>';
  }
  global.TM.ScrollAdviser={render,runStrip,parseTask,localReview,abortable,splitDiff,variants,MAX_MATERIALS,MAX_MATERIAL_LENGTH,MAX_TEXT};
})(window);

