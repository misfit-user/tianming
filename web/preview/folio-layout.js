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
 function deskHeader({E,btn,demo,title,native,exitLabel}) {
   return '<header class="flDeskTop"><div class="flDeskTitle">'+btn('fold',E(exitLabel),'back','flDeskReturn')+
     '<div><small>'+E(title)+'</small><h2 tabindex="-1" id="flCounselTitle">国师</h2></div></div>'+
     '<div class="flDeskActions"><span>'+E(demo?'本机演练 · 不联网':'本卷委托')+'</span>'+
     (native?'':btn('goalNew','目标','fan','goalNew')+btn('showDesk','当前条目','inspect','outline'))+'</div></header>';
 }
 function localHeader({E,btn,icon,demo,name}) {
   return '<aside class="flDocketSide"><div class="svMasterArt" aria-hidden="true"></div>'+
     '<p class="svLabel">国师 · 目标</p><h3>从一件大事开始</h3>'+
     '<p>先核定计划。国师会逐步查卷、拟稿，遇到拿不准的人选再请你定夺。</p>'+
     btn('goalNew','设立目标'+icon('right'),'','goalNew')+
     '<div class="svMargin"><b>'+E(name)+'</b><p>'+(demo?'离线包只用预录答复演练，不接入真实模型。':'批准前可先核对模型与委托范围。')+'</p></div></aside>';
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
   const goal=ui._goal;
   const old=n.head.nextElementSibling?.classList.contains('goalBoard')?n.head.nextElementSibling:null;
   if(!goal){delete panel.dataset.goal;old?.remove();n.goalKey='';return;}
   const state=goal.phase,checks=goal.checks||[],gap=checks.filter(x=>!x.ok).map(x=>x.label),count=checks.length-gap.length;
   const key=JSON.stringify([state,goal.steps,goal.index,checks,goal.pause,goal.warning,goal.problem,ui.running]);
   if(key===n.goalKey&&old)return;
   n.goalKey=key;
   panel.dataset.goal=state;
   const view={
     goalPlan:['核定计划','只读规划 · 尚未落笔','approve','批准计划，开始拟稿'],
     working:[goal.index<0?'查阅全卷，拆解目标':'正在拟稿',goal.pause?'本步完成后暂停':'改动先留在草稿','pause','本步后暂停'],
     question:['请你决定','答复后接着做，不重建已有条目。'],
     goalPaused:['目标已暂停','本页保留草稿，刷新后无法续做。','resume','继续目标'],
     goalMissing:['还差 '+gap.length+' 项','计划已走完，但草稿还没达到目标。','repair','批准补缺'],
     goalBlocked:['目标未达成','请核对实际回执，未自动应用。'],
     review:['请验收','草稿核对 '+count+' / '+checks.length+' · 逐项取舍后再应用']
   }[state]||['准备中',''];
   const [title,note,action,call]=view;
   n.head.querySelector('h3').textContent=title;
   n.head.querySelector('p').textContent=note;
   n.head.querySelector('.flPhaseNo').textContent=goal.steps.length?Math.min(goal.steps.length,Math.max(0,goal.index)+(state==='working'||state==='question'?1:0))+'/'+goal.steps.length:'策';
   const node=old||document.createElement('section');
   node.className='goalBoard';node.replaceChildren();
   if(!old)n.head.after(node);
   const add=(tag,text,cl,parent=node)=>{const el=document.createElement(tag);el.className=cl;el.textContent=text;parent.append(el);return el};
   if(['goalPlan','working','goalPaused','goalMissing','goalBlocked'].includes(state)) {
     if(!goal.steps.length)add('p','正在读取人物、势力和开局记录…','goalReading');
     if(goal.steps.length&&state!=='goalMissing'){
       const ol=add('ol','','goalTimeline');
       goal.steps.forEach((x,i)=>{
         const done=i<goal.index,now=goal.index===i&&state!=='goalPlan';
         const row=add('li','',done?'done':now?'now':'later',ol);
         add('span',done?'✓':String(i+1).padStart(2,'0'),'no',row);
         add('span',x,'label',row);
       });
     }
     if(checks.length&&state!=='goalPlan'){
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
     block.className='flCaseRead';block.open=matchMedia('(min-width:796px)').matches;
     block.innerHTML='<summary><span>任务卷</span><b></b></summary><div class="flCaseText"><h4>原委托</h4><p></p><h4>执行步骤</h4><ol class="flCaseProgress"></ol><nav class="flCaseIndex" aria-label="待审条目索引" hidden></nav><button type="button">看完整往来</button></div>';
     const head=document.createElement('header');head.className='flDecisionHead';
     head.innerHTML='<span class="flPhaseNo" aria-hidden="true"></span><div><h3></h3><p></p></div>';
     const el=ui.els,body=el.body;
     // 仅添加只读案首。原来的日志、确认、回复、输入、权限、附件仍是原节点。
     body.before(block);body.prepend(head);
     const action=block.querySelector('button');
     action.onclick=()=>{
       const all=!panel.hasAttribute('data-fl-transcript');
       panel.toggleAttribute('data-fl-transcript',all);
       action.textContent=all?'回到待办正文':'看完整往来';
       if (all) el.logWrap.scrollTop=0;
       else el.logWrap.scrollTop=el.logWrap.scrollHeight;
     };
     n={el,block,head,key:'',rowKey:'',first:null,bar:null,raf:0};
     const queue=()=>{
       if(!n.raf) n.raf=requestAnimationFrame(()=>{n.raf=0;if(panel.slot==='full-agent')paintCase(panel,ui);});
     };
     n.ob=new MutationObserver(queue);
     n.ob.observe(el.log,{childList:true,subtree:true,characterData:true});
     n.ob.observe(el.status,{childList:true});
     nodes.set(panel,n);
   }
   const el=ui.els;
   const [phase,label,explain]=stage(ui,el);
   if(phase!==panel.dataset.flPhase) {
     panel.dataset.flPhase=phase;
     if (phase==='clarify') requestAnimationFrame(()=>{
       if (!panel.hasAttribute('data-fl-transcript') && panel.dataset.flPhase==='clarify') el.logWrap.scrollTop=0;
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
   if (!first && phase==='compose') panel.removeAttribute('data-fl-transcript');
   paintGoal(n,panel,ui);
   const text=ui._goal?.spec.request||first?.querySelector('.mu-text')?.textContent || '尚未发送委托。';
   const out=n.block.querySelector('.flCaseText>p');
   if(out.textContent!==text)out.textContent=text;
   const count=bar?.querySelector('.tb-cnt')?.textContent;
   const cap=n.block.querySelector('summary>b');
   const status=ui._goal?({goalPlan:'核定计划',working:'拟稿中',goalPaused:'已暂停',question:'等你答复',goalMissing:'待补缺',goalBlocked:'未达标',review:'待验收'}[ui._goal.phase]||'目标'):[label,count].filter(Boolean).join(' · ');
   const sideTitle=n.block.querySelector('.flCaseText>h4:nth-of-type(2)'), caption=ui._goal?'验收条件':'执行步骤';
   if(sideTitle.textContent!==caption)sideTitle.textContent=caption;
   if(cap.textContent!==status)cap.textContent=status;
   const stepRows=ui._goal?(ui._goal.checks.length?ui._goal.checks.map(x=>[x.ok?'done':'pending',x.label]):ui._goal.steps.map(x=>['pending',x])):bar?[...bar.querySelectorAll('.tb-row')].map(row=>[row.classList.contains('done')?'done':row.classList.contains('active')?'active':'pending',row.lastElementChild.textContent]):[];
   const key=JSON.stringify(stepRows);
   if(key!==n.rowKey) {
     const dest=n.block.querySelector('.flCaseProgress');
     dest.replaceChildren(...(stepRows.length?stepRows:[['pending','尚没有步骤回报']]).map(([kind,label],i)=>{
       const li=document.createElement('li');li.className=kind;
       const mark=document.createElement('span');mark.textContent=kind==='done'?'完成':kind==='active'?'当前':String(i+1).padStart(2,'0');
       li.append(mark,document.createTextNode(label));return li;
     }));
     n.rowKey=key;
   }
 }
 global.TM.FolioLayout={overview,deskHeader,localHeader,paintCase};
})(window);
