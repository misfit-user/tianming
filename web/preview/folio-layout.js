/* R7 编辑工作台。此文件只读稿面和既有国师 DOM，不提交、验证或发送。 */
(function(global){
 'use strict';
 const phases=['交办','执行','请教','共审','回执'];
 const nodes=new WeakMap();
 function overview({E,btn,icon,chapterNames,title,era,date,origin,status,start,opening,counts,hasStart,book,portrait,demo,activeGoal}) {
   const person=start.person;
   const lead=person?.name||(!start.ok?'人选待定':opening);
   const sub=person?[person.faction,person.officialTitle||person.title].filter(Boolean).join(' · '):opening;
   const intro=String(person?.desc||person?.bio||'').replace(/[\n\r【].*$/s,'').slice(0,116);
   const maker=demo?'预录答复 · 本机演练':'调用已配置的模型';
   const indices=[['时间与设置',1],['系统开关',2],['时代背景',3],['开场叙事',4],...(hasStart?[['开局身份',5]]:[])];
   const link=(id,title,ic)=>btn(id,'<span>'+E(title)+'</span>',ic,'svLink');
   const nav=[[1,'人物','位'],[2,'势力','方'],[3,'官署','署'],[6,'军队','支'],[7,'事件','则']];
   const num=n=>Number(n).toLocaleString('zh-CN');
   const action=activeGoal?'继续目标':'设立目标';
   return '<div class="svFront">'+
    '<header class="svScene"><div class="svStory">'+
      '<div class="svVolume"><em>卷首</em><i></i><span>'+E(origin)+'</span></div>'+
      '<h2 id="flOverviewTitle" tabindex="-1">'+E(title)+'</h2>'+
      '<p>'+E([era,date].filter(Boolean).join('　·　'))+'</p>'+
      '<div class="svLaunch">'+btn('folioEdit:0','编辑剧本','brush','flPrimary vermilion')+
       btn('preview','试读开篇','book','svOutline')+'</div>'+
    '</div><div class="svSceneLink">'+btn('map','展开舆图'+icon('right'),'map','svMap')+'</div></header>'+
    '<div class="svBelow"><div class="svProfiles">'+
       '<section class="svOpening"><div class="svSection"><h3>开局人物</h3><i></i>'+link('openIdentity',start.ok?'更换身份':'指定身份','man')+'</div>'+
       '<div class="svPerson"><div class="svPortrait '+(portrait>=0?'face p'+portrait:'svLetter')+'" aria-hidden="true">'+(portrait>=0?'':E((lead||'卷')[0]))+'</div>'+
       '<div class="svLife"><h4>'+E(lead)+'</h4><div class="svCaption">'+E(sub)+'</div>'+
       '<p>'+(intro?E(intro):start.ok?'从名册核对人物履历、官职与亲族关系。':counts[1]?'先指定一个开局人选，再核对其归属。':'名册尚空。先录入人物，或让国师协助起稿。')+'</p>'+
       btn(person?'openProtagonist':'ch:1',(person?'查看人物档案':'打开人物簿')+icon('right'),'','svGo')+
       '</div></div></section>'+
       '<section class="svAdvisor"><div class="svCrest">'+icon('fan')+'<span>国师</span><small>'+maker+'</small></div>'+
       '<h3>'+(activeGoal?'目标还在本案中':'想做一部怎样的剧本？')+'</h3><p>'+(demo?'从立国、录人到开局，先看计划，随时暂停。':'交代目标与验收条件。批准计划后，国师逐步拟稿。')+'</p>'+
       '<div class="svLaunch">'+btn('goalNew',action+icon('right'),'','goalNew')+btn('showAI','与国师商议','fan','svConsult')+'</div></section>'+
    '</div><div class="svIndex">'+nav.map(([i,name,unit])=>btn('ch:'+i,'<span>'+name+'</span><strong>'+num(counts[i])+'</strong>',chapterNames[i][2],'svStat','aria-label="'+E(name+' '+counts[i]+unit)+'"')).join('')+'</div>'+
    '<div class="svBottom"><details class="flSubindex"><summary>开篇与规则</summary><div>'+indices.map(([n,i])=>link('folioEdit:'+i,n,'scroll')).join('')+'</div></details>'+
      '<div class="svActions">'+link('check','校验剧本','inspect')+link('switch','新建或导入','book')+link('status',status,'save')+'</div></div>'+
    '</div></div>';
 }
 function deskHeader({E,btn,demo,title,native,focusable,exitLabel}) {
   return '<header class="flDeskTop r9DeskTop r10DeskTop">'+
     (native?'<span class="r13SessionSlot"><slot name="r13-focus-sessions"></slot></span>':'')+
     '<div class="flDeskTitle"><div><small class="r13CounselVolume" title="'+E(title)+'">'+E(title)+'</small>'+
     '<h2 tabindex="-1" id="flCounselTitle">国师</h2></div></div><div class="flDeskActions">'+
     (native?btn('goalNew','<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 2v3m10 7h-3m-7 10v-3M2 12h3"/></svg>','','r11GoalStart','type="button" aria-label="立目标" title="立目标 · 制订计划与验收条件"'):btn('goalNew','立目标','fan','goalNew'))+
     '<span class="r9Route">'+E(demo?'本机演练':'模型委托')+'</span>'+
     (native?'<slot name="r11-agent-sessions"></slot><slot name="r11-agent-new-chat"></slot>':'')+
     (native&&!demo?btn('agentSetup','<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM10 3h4l.6 2.6 1.5.8 2.5-.8 2 3.4-1.9 1.8v1.8l1.9 1.8-2 3.5-2.5-.8-1.5.8-.6 2.6h-4l-.6-2.6-1.5-.8-2.5.8-2-3.5 1.9-1.8v-1.8L3.4 9l2-3.4 2.5.8 1.5-.8L10 3Z"/></svg>','','r11Settings','type="button" aria-label="设置" aria-haspopup="dialog" title="设置：连接与模型、权限、约定、偏好、资料"'):'')+
     (focusable?btn('counselFocus','<svg class="r13FocusEnterIcon" aria-hidden="true" viewBox="0 0 24 24"><path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"/></svg><svg class="r13FocusExitIcon" aria-hidden="true" viewBox="0 0 24 24"><path d="M4 9h5V4m11 5h-5V4M4 15h5v5m11-5h-5v5"/></svg><span class="r13FocusLabel"></span>','','r13FocusButton','id="r13CounselFocus" type="button" aria-label="展开国师" title="展开国师" aria-pressed="false"'):'')+
     btn('fold','收起','close','r10DockClose','aria-label="收起国师"')+'</div></header>';
 }
 function localHeader({E,btn,icon,demo,name}) {
   return '<aside class="flDocketSide r9LocalAside"><div class="r9Marginalia"><span>案</span><small>01 / 作者</small></div>'+
     '<p class="svLabel">作者目标</p><h3>定下所求，再落笔。</h3>'+
     '<p>先定范围和验收项，再让国师分步编修。拿不准的开局人选会请你定夺。</p>'+
     btn('goalNew','设立目标'+icon('right'),'','goalNew')+
     '<dl><dt>当前案卷</dt><dd>'+E(name)+'</dd><dt>执行方式</dt><dd>'+(demo?'本机预录 · 不联网':'当前模型 · 审后应用')+'</dd></dl>'+
     '<p class="r9SideNote">国师拟稿不等于写入正文；批准、应用和保存彼此独立。</p></aside>';
 }

 function stage(ui,el) {
   if(ui.running) return ['running','正在执行','查看实际任务步骤'];
   if(ui._pendingClarify) return ['clarify','等你答复','点候选只会填入答复，再按「回复」继续'];
   if(ui._recovery || ui._lastErr) return ['error','处理中断','处理错误或回到委托'];
   if(ui._pendingPlan) return ['plan','待核对计划','确认前尚未执行'];
   if(ui._reply && !ui._reply.classList.contains('frozen') && ui._lastDiffs?.length && !ui._partialApplyConfirmed) return ['review','逐项共审','核对原文与拟改；未写入正文'];
   if(el.log.children.length && !ui.draft) return ['done','执行回执','核对实际结果与保存状态'];
   return ['compose','写委托','以本卷为范围；发送前核对权限'];
 }
 function paintGoal(n,panel,ui){
   const goal=panel.hasAttribute('data-r10-stale')?null:ui._goal;
   const inline=panel.hasAttribute('data-inline-work-tasks');
   const old=n.board?.isConnected?n.board:null;
   if(!goal){delete panel.dataset.goal;old?.remove();n.goalKey='';return;}
   const state=goal.phase,checks=goal.checks||[],gap=checks.filter(x=>!x.ok).map(x=>x.label),count=checks.length-gap.length;
   const archive=ui._workSession, task=archive?.taskViews?.[archive.run?.taskOrigin];
   const interrupted=state==='goalPaused'&&task?.phase==='interrupted';
   const key=JSON.stringify([state,goal.steps,goal.index,checks,goal.pause,goal.warning,goal.problem,ui.running,interrupted]);
   if(key===n.goalKey&&old)return;
   n.goalKey=key;
   panel.dataset.goal=state;
   const view={
     goalPlan:['核定计划','只读规划 · 尚未落笔','approve','批准计划，开始拟稿'],
     working:[goal.index<0?'查阅全卷，拆解目标':'正在拟稿',goal.pause?'本步完成后暂停':'改动先留在草稿','pause','本步后暂停'],
     question:['请你决定','答复后接着做，不重建已有条目。'],
     goalPaused:[interrupted?'上次执行已中断':'目标已暂停','可续做时，会先核对原案卷、保存的检查点与权限。','resume','继续目标'],
     goalMissing:['还差 '+gap.length+' 项','计划已走完，但草稿还没达到目标。','repair','批准补缺'],
     goalBlocked:['目标未达成','请核对实际回执，未自动应用。'],
     review:['请验收','草稿核对 '+count+' / '+checks.length+' · 逐项取舍后再应用']
   }[state]||['准备中',''];
   const [title,note,action,call]=view;
   n.head.querySelector('h3').textContent=title;
   n.head.querySelector('p').textContent=note;
   n.head.querySelector('.flPhaseNo').textContent=goal.steps.length?Math.min(goal.steps.length,Math.max(0,goal.index)+(state==='working'||state==='question'?1:0))+'/'+goal.steps.length:'策';
   const node=old||document.createElement('section');
   const oldSteps=old?.querySelector('.r9GoalSteps');
   const openSteps=oldSteps&&n.goalPhase===state?oldSteps.open:state==='goalPlan';
   node.className='goalBoard';node.replaceChildren();n.goalPhase=state;
   if(!old){n.head.after(node);n.board=node;}
   const add=(tag,text,cl,parent=node)=>{const el=document.createElement(tag);el.className=cl;el.textContent=text;parent.append(el);return el};
   if(['goalPlan','working','goalPaused','goalMissing','goalBlocked'].includes(state)) {
     if(!goal.steps.length)add('p','正在读取人物、势力和开局记录…','goalReading');
     if(!inline&&goal.steps.length&&state!=='goalMissing'){
       const drawer=add('details','','r9GoalSteps');drawer.open=openSteps;
       add('summary','计划步骤 · '+goal.steps.length,'r9GoalSum',drawer);
       const ol=add('ol','','goalTimeline',drawer);
       goal.steps.forEach((x,i)=>{
         const done=i<goal.index,now=goal.index===i&&state!=='goalPlan';
         const row=add('li','',done?'done':now?'now':'later',ol);
         add('span',done?'✓':String(i+1).padStart(2,'0'),'no',row);
         add('span',x,'label',row);
       });
     }
     if(checks.length&&state!=='goalPlan'&&(!inline||state==='goalMissing'||state==='goalBlocked')){
       add('h4','草稿实测 · '+count+' / '+checks.length+' 项符合','goalReading');
       const progress=add('progress','','goalProgress');
       progress.setAttribute('aria-label','草稿已达成的验收项');progress.max=checks.length;progress.value=count;
       if(state==='goalMissing'||state==='goalBlocked')for (const c of checks)add('p',(c.ok?'✓  ':'待补 · ')+c.label,c.ok?'goalPass':'goalGap');
     }
     if(goal.problem)add('p',goal.problem,'goalGap');
     if(state==='goalPlan')add('p','批准后会按以上步骤连续拟稿。可随时暂停，只有你能应用。','goalReading');
   }
   if(goal.warning)add('p','所选内容未达标：'+goal.warning+'。再次点应用，只写入已选项。','goalGap');
   if(action||state==='goalBlocked'||state==='question'){
     const nav=add('div','','goalOps');
     function button(name,label){
       const b=add('button',label,'goalButton',nav);
       b.type='button';b.dataset.goalAction=name;
       b.onclick=()=>{if(ui._goal===goal && goal.phase===state)global.TM_AuthoringAgentUI.controlGoal(name);};
       return b;
     }
     if(action){const primary=button(action,call);primary.disabled=!!(goal.pause&&state==='working');}
     if(!ui.running)button('cancel','放弃目标');
   }
 }

 function paintCase(panel,ui) {
   if (!panel || !ui?.els?.log) return;
   let n=nodes.get(panel);
   if(!n) {
     const block=document.createElement('details');
     block.className='flCaseRead';block.open=false;
     block.innerHTML='<summary><span>任务进展</span><b></b></summary><div class="flCaseText"><h4>作者委托</h4><p></p><h4>执行步骤</h4><ol class="flCaseProgress"></ol><div class="r15ReceiptHome"></div><nav class="flCaseIndex" aria-label="待审条目索引" hidden></nav><p class="r9Scope">当前案卷 · 拟稿须由作者应用</p></div>';
     const head=document.createElement('header');head.className='flDecisionHead';
     head.innerHTML='<span class="flPhaseNo" aria-hidden="true"></span><div class="r9Lead"><small>议事往来</small><h3></h3><p></p></div><button type="button" class="r9Tools" aria-pressed="false">展开回执</button>';
     const el=ui.els,body=el.body;
     const focus=document.createElement('details');focus.className='r10GoalFocus';
     focus.innerHTML='<summary><strong>本次目标</strong><span class="r11GoalSnippet" aria-hidden="true"></span></summary><p></p>';
     // 仅附加目标、步骤与回执。输入、回复、审批按钮和会话归属仍由原面板管理。
     body.before(focus,block);body.prepend(head);
     const action=head.querySelector('.r9Tools');
     action.onclick=()=>{
       const receipts=[...el.log.querySelectorAll('details.tm-aa-think')];
       if (!receipts.length) return;
       const all=receipts.some(row=>!row.open);
       for(const row of receipts) row.open=all;
       action.setAttribute('aria-pressed',String(all));
       action.textContent=all?'收起回执':'展开回执';
       if(all)receipts.at(-1)?.scrollIntoView({block:'nearest',behavior:'instant'});
     };
     n={el,block,head,focus,action,key:'',rowKey:'',first:null,bar:null,raf:0,seen:new WeakSet(),listeners:new AbortController()};
     const queue=()=>{
       if(!n.raf) n.raf=requestAnimationFrame(()=>{n.raf=0;if(panel.slot==='full-agent')paintCase(panel,ui);});
     };
     n.ob=new MutationObserver(queue);
     n.ob.observe(el.log,{childList:true,subtree:true,characterData:true});
     n.ob.observe(el.status,{childList:true});
     nodes.set(panel,n);
   }
   const el=ui.els;
   const inline=!!global.TM.AuthoringTaskCards;
   panel.toggleAttribute('data-inline-work-tasks',inline);
   const [phase,label,explain]=stage(ui,el);
   if(phase!==panel.dataset.flPhase) {
     panel.dataset.flPhase=phase;
     if (phase==='clarify') requestAnimationFrame(()=>{
       if (panel.dataset.flPhase==='clarify' && ui._logPinned!==false) el.logWrap.scrollTop=el.logWrap.scrollHeight;
     });
     n.head.querySelector('h3').textContent=label;
     n.head.querySelector('p').textContent=explain;
     const ix=['compose','running','clarify','review','done'].indexOf(phase);
     n.head.querySelector('.flPhaseNo').textContent=ix<0?'!':String(ix+1).padStart(2,'0');
   }
   const first=el.log.querySelector('.tm-aa-msg-user[data-kind="generate"]:not(.doomed)')||el.log.querySelector('.tm-aa-msg-user:not(.doomed)');
   const bar=(ui._todoBarEl?.isConnected && ui._todoBarEl) || [...el.log.querySelectorAll('.tm-aa-todobar')].at(-1);
   if(n.first!==first||n.bar!==bar) {
     for(const item of [n.first,n.bar])item?.removeAttribute('data-fl-dual');
     first?.setAttribute('data-fl-dual','brief');bar?.setAttribute('data-fl-dual','steps');
     n.first=first;n.bar=bar;
   }
   const receipts=[...el.log.querySelectorAll('details.tm-aa-think')];
   const syncTools=()=>{
     const all=receipts.length>0&&receipts.every(row=>row.open);
     n.action.setAttribute('aria-pressed',String(all));
     n.action.textContent=all?'收起回执':'展开回执';
   };
   for(const row of receipts) if (!n.seen.has(row)){
     n.seen.add(row);row.open=n.action.getAttribute('aria-pressed')==='true';
     const sum=row.querySelector('summary');
     if(sum)sum.title='查看本轮实际工具与执行回执';
     row.addEventListener('toggle',()=>{
       const all=[...el.log.querySelectorAll('details.tm-aa-think')];
       const open=all.length>0&&all.every(r=>r.open);
       n.action.setAttribute('aria-pressed',String(open));n.action.textContent=open?'收起回执':'展开回执';
     },{signal:n.listeners.signal});
   }
   const ready=panel.hasAttribute('data-r14-review-ready');
   const toolHome=ready||inline?n.block.querySelector('.r15ReceiptHome'):n.head;
   if(n.action.parentNode!==toolHome)toolHome.append(n.action);
   n.action.hidden=!receipts.length;
   syncTools();
   panel.removeAttribute('data-fl-transcript');
   paintGoal(n,panel,ui);
   const goalText=(ui._goal?.spec.request||first?._msgText||first?.querySelector('.mu-text')?.textContent||'').trim();
   const stale=panel.hasAttribute('data-r10-stale');
   const text=stale?'上一卷的会话不会写入当前卷。新开对话后再交办。':goalText || '从当前卷开始。写下要改什么，以及应保留的范围。';
   const focusText=n.focus.querySelector('p');
   if (focusText.textContent!==text)focusText.textContent=text;
   const focusSnippet=n.focus.querySelector('.r11GoalSnippet');
   if (focusSnippet.textContent!==text)focusSnippet.textContent=text;
   const focusLabel=stale?'上一卷会话':ui._goal?'本次目标':goalText?'会话委托':'当前卷 · 还未交办';
   const focusTitle=n.focus.querySelector('summary strong');if(focusTitle.textContent!==focusLabel)focusTitle.textContent=focusLabel;
   n.focus.hidden=!stale&&(inline||!goalText);
   n.block.hidden=inline?!receipts.length:phase==='compose'&&!ui._goal&&!el.log.children.length;
   const reportLabel=n.block.querySelector('summary > span');
   if (inline&&reportLabel.textContent!=='工具回执')reportLabel.textContent='工具回执';
   // 暂停后继续、批准与补缺会在原对话保留同一份委托。只压缩重复展示，不改历史文本和发送记录。
   const original=ui._goal?.spec.request||first?.querySelector('.mu-text')?.textContent;
   let originalSeen=false;
   for(const row of el.log.querySelectorAll('.tm-aa-msg-user[data-kind="orchestrate"]:not(.doomed)')){
     if(!original||row.querySelector('.mu-text')?.textContent?.trim()!==original.trim()) continue;
     if(!originalSeen){originalSeen=true;continue;}
     if(row.dataset.r9Echo)continue;
     row.dataset.r9Echo='true';
     const toggle=document.createElement('button');toggle.type='button';toggle.className='r9EchoCtrl';
     toggle.textContent='沿用作者目标';toggle.setAttribute('aria-expanded','false');
     toggle.onclick=()=>{
       const open=toggle.getAttribute('aria-expanded')==='true';
       toggle.setAttribute('aria-expanded',String(!open));toggle.textContent=open?'沿用作者目标':'收起本次目标';
       row.toggleAttribute('data-r9-echo-open',!open);
     };
     row.prepend(toggle);
   }
   const statusText=n.block.querySelector('.r9Scope');
   const doc=global.TM_SCENARIO_EDITOR_RESET_APP?.state;
   const writeState=phase==='done'&&doc?.currentProjectId&&!doc?.dirty?'已入本机案卷库':
     phase==='done'&&doc?.dirty?'正文有新改动 · 尚未保存':'当前案卷 · 拟稿须由作者应用';
   if(statusText.textContent!==writeState)statusText.textContent=writeState;
   const out=n.block.querySelector('.flCaseText>p');
   if(out.textContent!==text)out.textContent=text;
   const count=bar?.querySelector('.tb-cnt')?.textContent;
   const cap=n.block.querySelector('summary>b');
   const status=ui._goal?({goalPlan:'核定计划',working:'拟稿中',goalPaused:'已暂停',question:'等你答复',goalMissing:'待补缺',goalBlocked:'未达标',review:ready?'拟稿已就绪':'待验收'}[ui._goal.phase]||'目标'):ready?'拟稿已就绪':[label,count].filter(Boolean).join(' · ');
   const sideTitle=n.block.querySelector('.flCaseText>h4:nth-of-type(2)'), caption=ui._goal?'验收条件':'执行步骤';
   if(sideTitle.textContent!==caption)sideTitle.textContent=caption;
   if(cap.textContent!==(inline?'':status))cap.textContent=inline?'':status;
   const stepRows=ui._goal?(ui._goal.checks.length?ui._goal.checks.map(x=>[x.ok?'done':'pending',x.label]):ui._goal.steps.map(x=>['pending',x])):bar?[...bar.querySelectorAll('.tb-row')].map(row=>[row.classList.contains('done')?'done':row.classList.contains('active')?'active':'pending',row.lastElementChild.textContent]):[];
   const key=inline?'inline':JSON.stringify(stepRows);
   if(key!==n.rowKey) {
     const dest=n.block.querySelector('.flCaseProgress');
     dest.replaceChildren(...(inline?[]:stepRows.length?stepRows:[['pending','尚没有步骤回报']]).map(([kind,label],i)=>{
       const li=document.createElement('li');li.className=kind;
       const mark=document.createElement('span');mark.textContent=kind==='done'?'完成':kind==='active'?'当前':String(i+1).padStart(2,'0');
       li.append(mark,document.createTextNode(label));return li;
     }));
     n.rowKey=key;
   }
 }
 function release(panel) {
   const n=nodes.get(panel);
   if(!n)return;
   n.ob.disconnect();n.listeners.abort();if(n.raf)cancelAnimationFrame(n.raf);
   for(const item of [n.first,n.bar])item?.removeAttribute('data-fl-dual');
   for(const item of [n.block,n.focus,n.head,n.board])item?.remove();
   for(const row of panel.querySelectorAll('[data-r9-echo]')){
     row.removeAttribute('data-r9-echo');row.removeAttribute('data-r9-echo-open');row.querySelector('.r9EchoCtrl')?.remove();
   }
   for(const key of ['data-goal','data-fl-phase','data-fl-transcript','data-inline-work-tasks'])panel.removeAttribute(key);
   nodes.delete(panel);
 }
 global.TM.FolioLayout={overview,deskHeader,localHeader,paintCase,release};
})(window);
