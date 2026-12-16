/* R7 编辑工作台。此文件只读稿面和既有国师 DOM，不提交、验证或发送。 */
(function(global){
 'use strict';
 const phases=['交办','执行','请教','共审','回执'];
 const nodes=new WeakMap();
 function overview({E,btn,icon,chapterNames,title,era,date,origin,status,start,opening,counts,hasStart}) {
   const primary=start.ok ? btn('check','校验这份剧本','inspect','flPrimary vermilion') : counts[1] ? btn('openIdentity',hasStart?'指定开局人物':'核对开局资料','man','flPrimary vermilion') : btn('ch:1','录入第一位人物','man','flPrimary vermilion');
   const startLabel=start.ok ? opening : (counts[1] ? '卷中有人物，开局身份待指定。' : '名册是空的。先录人物，再指定开局身份。');
   const editions=[['身份与时代',0],['时间与设置',1],['系统开关',2],['时代背景',3],['开场叙事',4],...(hasStart?[['开局身份',5]]:[])];
   const names=chapterNames.map(([a,b,k],i)=>btn(i?'ch:'+i:'folioEdit:0',
     '<span class="flVolMark">'+['卷首','一','二','三','四','五','六','七','八'][i]+'</span><span class="flRegName"><b>'+E(a)+'</b><small>'+
     E(['名称、纪年、开局等',counts[1]+' 人 · 生平与关系',counts[2]+' 势力 · 党派与阶层',counts[3]+' 官署 · 编制与任职','辖区 · 城邑与舆图','国库 · 人口和赋税',counts[6]+' 支军队 · 隶属和兵额',counts[7]+' 则事件 · 纪事与触发','模拟规则与变量'][i])+'</small></span>'+icon('right'),k,'flDocEntry'
   )).join('');
   return '<div class="flOverviewMain"><header class="flDocHero"><div class="flTrail"><span>案卷</span><i></i><span>'+E(origin)+'</span></div>'+
    '<h2 tabindex="-1" id="flOverviewTitle">'+E(title)+'</h2><p>'+E([era,date].filter(Boolean).join(' · '))+'</p></header>'+
    '<section class="flGuoshiCall"><div class="flGuoshiSeal" aria-hidden="true">'+icon('fan')+'</div><div><small>工坊的核心</small><h3>国师</h3><p>交给国师一件事，看它如何查卷、请教和提出改动。正文是否采用，由你决定。</p></div>'+
    btn('showAI','进入委托台','right','flOutline')+'</section>'+
    '<section class="flNext" aria-labelledby="flWorkTitle"><div class="flSectionHead"><small>案首</small><h3 id="flWorkTitle">从这里继续</h3>'+
    btn('status','<span class="flSaveStamp">'+E(status)+'</span>','','flStatus','title="查看保存状态"')+'</div>'+
    '<ol class="flWorkList"><li><span class="flStepNo">01</span><div><h4>核定开局</h4><p>'+E(startLabel)+'</p></div>'+
    btn('openIdentity',hasStart&&start.ok?'改开局身份':'查看开局资料','right','flQuietBtn')+'</li>'+
    '<li><span class="flStepNo">02</span><div><h4>核对名册和必填项</h4><p>校验后可直接跳到待补字段；校验不替你改稿。</p></div>'+
    (start.ok?'':btn('check','校验','inspect','flQuietBtn'))+'</li>'+
    '<li><span class="flStepNo">03</span><div><h4>留底与交卷</h4><p>保存在本机案卷库，或导出完整剧本文件。</p></div>'+
    btn('save','保存','save','flQuietBtn')+'</li></ol>'+
    '<div class="flLaunch">'+primary+btn('preview','试读开篇','book','flOutline')+'</div></section>'+
    '</div>'+
    '<aside class="flContents" aria-labelledby="flContentsTitle"><header><small>目录</small><h3 id="flContentsTitle">案卷索引</h3>'+btn('find','查找','search','flQuietBtn','title="卷内查找 · Ctrl+K"')+'</header>'+
    '<div class="flDocEntries">'+names+'</div><details class="flSubindex"><summary>单独编辑开卷字段</summary><div>'+
    editions.map(([n,i])=>btn('folioEdit:'+i,E(n),'','flQuietBtn')).join('')+'</div></details>'+
    '<div class="flContentsEnd">'+btn('switch','切换 / 新建 / 导入','book','flOutline')+'</div></aside>';
 }
 function deskHeader({E,btn,demo,title,native,exitLabel}) {
   return '<header class="flDeskTop"><div class="flDeskTitle">'+btn('fold',E(exitLabel),'back','flDeskReturn')+
     '<div><small>委托台 <i>/</i> '+E(title)+'</small><h2 tabindex="-1" id="flCounselTitle">国师</h2></div></div>'+
     '<div class="flDeskActions"><span>'+E(demo?'本机 · 不联网':'本卷委托')+'</span>'+
     (native?'':btn('showDesk','看当前条目','inspect','outline'))+'</div></header>';
 }
 function localHeader({E,btn,icon,demo,name}) {
   return '<div class="flDocketSide"><span class="flApt">委托案 · 起草</span><h3>先写要办的事</h3><p>说明要改什么、不许改什么。你可以先读拟稿，再决定写不写进正文。</p>'+
    '<dl><div><dt>当前案卷</dt><dd>'+E(name)+'</dd></div><div><dt>使用方式</dt><dd>'+E(demo?'本机指令、预录委托':'本卷交办与原国师共审')+'</dd></div></dl>'+
    '<ol class="flGuideRail">'+phases.map((x,i)=>'<li'+(!i?' aria-current="step"':'')+'><i>'+String(i+1).padStart(2,'0')+'</i>'+x+'</li>').join('')+'</ol>'+
    '<p class="flDocketFoot">收到问题，可以在案内回复。未采纳的稿件不会写入正文。</p></div>';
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
   const text=first?.querySelector('.mu-text')?.textContent || '尚未发送委托。';
   const out=n.block.querySelector('.flCaseText>p');
   if(out.textContent!==text)out.textContent=text;
   const count=bar?.querySelector('.tb-cnt')?.textContent;
   const cap=n.block.querySelector('summary>b');
   const status=[label,count].filter(Boolean).join(' · ');
   if(cap.textContent!==status)cap.textContent=status;
   const stepRows=bar?[...bar.querySelectorAll('.tb-row')].map(row=>[row.classList.contains('done')?'done':row.classList.contains('active')?'active':'pending',row.lastElementChild.textContent]):[];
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
