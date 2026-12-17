// 完整国师仍由原本的 AuthoringAgentUI 持有。借用真实节点和宿主适配器，不复制密钥、工具或权限，也不擅自提交请求。
(function(global){
  'use strict';
  function create({host,root,sheet,btn,icon,E,offline,onSent,onClose,onReveal,counselTitle}) {
    let panel,anchor,advanced=false,carry,observer,composing=false;
    const demo=offline && global.TM.ScrollRehearsal?.isDemo;
    const guard=global.TM.ScrollAgentReview;
    let restoreIndex=null,placeholder='',queued=null;
    let settingsWatch=null, originalTheme=null, shortcuts=[];
    let full=false, originFocus=null, behind=new Map();
    const api=()=>(!offline||demo)&&global.TM_AuthoringAgentUI;
    const state=()=>api()?._ui;
    const desktop=()=>sheet.getAttribute('data-tm-layout')==='desktop';
    const dockControls=()=>desktop()&&host.hasAttribute('data-folio-counsel');
    const desktopControls=()=>!offline&&dockControls();
    const adviser=()=>root.querySelector('#adviser');
    function savedTheme() {
      try { return global.localStorage.getItem('tm_aa_theme'); } catch (_) { return null; }
    }
    const reviewTray=guard.tray({root,sheet,panel:()=>panel,state,
      belongs:()=>mounted()&&!stale()&&sheet.getAttribute('data-dock')==='open',
      blocked:()=>updateSelection(),repair:restoreHunk,reveal:path=>{
        if(!mounted()||stale())return false;
        const hadFocus=full;
        if(hadFocus)setFocus(false,false);
        const moved=onReveal(path);
        if(!moved&&hadFocus)setFocus(true,false);
        return moved;
      }});
    const inside=event=>!!panel && (panel.contains(event.target) || shortcuts.some(x=>x.node.contains(event.target))) || reviewTray.owns(event);
    const mounted=()=>!!panel && panel.parentNode===host && !!root.querySelector('slot[name="full-agent"]');
    function restoreShortcuts() {
      for (const {node,placeholder,title,disabled} of shortcuts) {
        node.removeAttribute('slot');node.title=title;node.disabled=disabled;
        placeholder.replaceWith(node);
      }
      shortcuts=[];
    }
    function syncShortcuts(ui) {
      if (!dockControls() || !root.querySelector('slot[name="r11-agent-sessions"]')) {
        restoreShortcuts();return;
      }
      if (!shortcuts.length) {
        const pairs=[['#tm-aa-rail-tg','r11-agent-sessions'],['#tm-aa-newchat','r11-agent-new-chat']];
        for (const [sel,slot] of pairs) {
          const node=panel.querySelector(sel);
          if (!node) continue;
          const placeholder=document.createComment('原会话控件停靠点');
          shortcuts.push({node,placeholder,title:node.title,disabled:node.disabled});
          node.before(placeholder);node.slot=slot;host.append(node);
        }
      }
      for (const {node,title,disabled} of shortcuts) {
        if (node===ui.els.railTg) {
          node.slot=full?'r13-focus-sessions':'r11-agent-sessions';
          // 打开抽屉可只读浏览。真正换卷、换会话和新建由原生保存闸门决定。
          node.disabled=disabled;
        } else node.disabled=!!(disabled || ui.running || ui._sessionSwitch);
        node.title=title;
      }
    }
    function syncHeading() {
      const pane=adviser(),t=pane?.querySelector('.r13CounselVolume'),toggle=pane?.querySelector('#r13CounselFocus');
      const title=counselTitle?.()||'当前案卷';
      if(t && t.textContent!==title){t.textContent=title;t.title=title;}
      if(!toggle)return;
      toggle.setAttribute('aria-pressed',String(full));
      toggle.setAttribute('aria-label',full?'退出专注':'展开国师');
      toggle.title=full?'退出专注，回到侧栏（Esc）':'在工坊内展开国师';
      toggle.querySelector('.r13FocusLabel').textContent=full?'退出专注':'';
    }
    function syncFocus() {
      if(!full)return;
      for(const name of ['.skip','#bar','#chapters','#r11NavRail','#book','#dockGrip','#mobile','#shade']){
        const element=root.querySelector(name); if(!element)continue;
        if(!behind.has(element))behind.set(element,element.inert);
        element.inert=true;
      }
      syncHeading();
    }
    function readAnchor() {
      const ui=state(),wrap=ui?.els?.logWrap;
      if(!wrap||!wrap.getClientRects().length||!ui.els.log.children.length)return null;
      const top=wrap.getBoundingClientRect().top;
      const first=[...ui.els.log.children].find(el=>el.getBoundingClientRect().bottom>top+2);
      return {wrap,el:first,offset:first?first.getBoundingClientRect().top-top:0,
        newest:wrap.scrollHeight-wrap.clientHeight-wrap.scrollTop<24,owner:ui._workSession};
    }
    function setFocus(enabled,moveFocus=true) {
      const pane=adviser();
      if(enabled===full)return full;
      if(enabled && (!pane||!mounted()||!dockControls()||sheet.dataset.dock!=='open'))return false;
      const scroll=readAnchor();
      full=enabled;
      if(full){
        originFocus=root.activeElement||document.activeElement;
        sheet.dataset.counselFocus='full';host.setAttribute('data-counsel-focus','');
        pane.setAttribute('role','dialog');pane.setAttribute('aria-modal','true');
        pane.setAttribute('aria-labelledby','flCounselTitle');
        panel.setAttribute('data-counsel-focus','');
        syncFocus();reviewTray.place(pane);
      }else{
        delete sheet.dataset.counselFocus;host.removeAttribute('data-counsel-focus');
        pane?.removeAttribute('role');pane?.removeAttribute('aria-modal');pane?.removeAttribute('aria-labelledby');
        panel?.removeAttribute('data-counsel-focus');
        reviewTray.place(sheet);
        for(const [el,was] of behind)el.inert=was;
        behind.clear();
      }
      syncShortcuts(state());syncHeading();
      if(scroll)requestAnimationFrame(()=>{
        const ui=state(),wrap=scroll.wrap;
        if(full!==enabled||!mounted()||ui._workSession!==scroll.owner||wrap!==ui.els.logWrap)return;
        if(scroll.newest){wrap.scrollTop=wrap.scrollHeight;ui._autoScrollAt=wrap.scrollTop;ui._logPinned=true;}
        else if(scroll.el?.isConnected){
          wrap.scrollTop+=scroll.el.getBoundingClientRect().top-wrap.getBoundingClientRect().top-scroll.offset;
          ui._autoScrollAt=wrap.scrollTop;ui._logPinned=false;
        }
      });
      if(moveFocus)requestAnimationFrame(()=>{
        if(full!==enabled||!mounted())return;
        const dest=enabled?pane.querySelector('#flCounselTitle'):
          (originFocus&&originFocus.getClientRects().length?originFocus:pane.querySelector('#r13CounselFocus'));
        dest?.focus({preventScroll:true});
        if(!enabled)originFocus=null;
      });
      else if(!full)originFocus=null;
      return full;
    }
    function visualFocusables(home) {
      const order=[], selectors='button:not(:disabled),a[href],input:not(:disabled):not([type="hidden"]),select:not(:disabled),textarea:not(:disabled),summary,[tabindex]:not([tabindex="-1"])';
      function visit(n) {
        if(n.hidden||n.inert||n.getAttribute('aria-hidden')==='true')return;
        if(n.localName==='slot'){
          const assigned=n.assignedElements({flatten:true});
          for(const el of (assigned.length?assigned:n.children))visit(el);
          return;
        }
        if(n.matches(selectors)&&n.getClientRects().length&&getComputedStyle(n).visibility==='visible')order.push(n);
        if(n.localName!=='details'||n.open)for(const el of n.children)visit(el);
        else if(n.firstElementChild?.localName==='summary')visit(n.firstElementChild);
      }
      visit(home);return order;
    }
    function focusKey(event) {
      if(!full || event.isComposing || event.defaultPrevented)return false;
      if(event.key==='Escape'){
        // Preserve the native keyboard handler for its own open menus, results search and settings.
        if(panel?.querySelector('.tm-aa-pop:not([hidden]),.tm-aa-sheet:not([hidden]),#tm-aa-search:not([hidden])'))return false;
        event.preventDefault();event.stopImmediatePropagation();
        if(panel?.classList.contains('railon')){
          const service=api();
          if(service?.closeSessionDrawer)service.closeSessionDrawer(true);
          else {
            panel.classList.remove('railon');state()?.els?.railTg?.classList.remove('on');
            state()?.els?.railTg?.focus({preventScroll:true});
          }
          return true;
        }
        if(reviewTray.isOpen()){reviewTray.close(true);return true;}
        setFocus(false,true);return true;
      }
      if(event.key==='Tab'){
        const targets=visualFocusables(adviser());
        if(!targets.length)return false;
        const focus=root.activeElement||document.activeElement,idx=targets.indexOf(focus);
        if(idx===-1||event.shiftKey&&idx===0||!event.shiftKey&&idx===targets.length-1){
          event.preventDefault();event.stopImmediatePropagation();
          targets[event.shiftKey?targets.length-1:0].focus({preventScroll:true});return true;
        }
      }
      return false;
    }
    function header(head) {
      return head+'<div class="gsNativeBar">'+btn('agentBack','交办入口','back','gsReturn','title="返回当前条目交办"')+
        '<b>'+(demo?'本机预录':'范围：整卷')+'</b>'+btn('agentSave','保存案卷','save','gsNativeSave','title="保存当前案卷"')+
        (offline?'':btn('agentHistory','改动史','scroll','r11History','type="button" aria-haspopup="dialog"'))+
        btn('agentMore','权限与设置','down','gsMore','aria-expanded="'+advanced+'"')+'</div>'+
        '<div class="gsNativeMore"'+(advanced?'':' hidden')+'>'+
          (demo?'':btn('agentSetup','设置','fan','outline'))+btn('agentHistory','改动史','scroll','outline')+
          (demo?'':btn('agentClassic','专业编辑','book','outline'))+'</div>'+
        '<div id="gsNativeNote" class="gsNativeNote" role="status" hidden></div>'+
        '<div id="gsNativeState" class="gsNativeState" hidden><span role="status"></span>'+
          btn('agentCompose','继续交办','brush','gsResume')+btn('agentReset','新开对话','plus','gsReset')+'</div>'+
        '<div id="gsReviewGap" class="gsReviewGap" role="alert" hidden><span></span>'+
        btn('restoreHunk','补选','','gsFill')+'</div><slot name="full-agent"></slot>';
    }
    function note(message,action) {
      const el=root.querySelector('#gsNativeNote');
      if (!el) return;
      const ui=state(),log=ui?.els?.logWrap;
      const follow=message && log && log.scrollHeight-log.scrollTop-log.clientHeight<32;
      el.textContent=message;el.hidden=!message;
      if (action==='check' || action==='auditRefs') {
        const button=document.createElement('button');
        button.type='button';button.dataset.act=action;
        button.textContent=action==='check'?'去校验':'核对关联';
        el.append(button);
      }
      // 保存回执会缩小消息区。只在作者原本停在底部时跟随末行，避免把“撤销”挤到输入框背后。
      if (follow) requestAnimationFrame(()=>{
        if (!mounted() || log!==state()?.els?.logWrap || ui.running || !el.isConnected) return;
        log.scrollTop=log.scrollHeight;ui._autoScrollAt=log.scrollTop;ui._logPinned=true;
        if (ui.els.toBottom) ui.els.toBottom.hidden=true;
      });
    }
    function canSave() {
      const ui=state();
      return !!(ui && !ui.running && !ui._sessionSwitch && !pendingDraft(ui) && !stale());
    }
    function toggle(value) {
      advanced=!!value;
      const trigger=root.querySelector('.gsMore');
      if (trigger) trigger.setAttribute('aria-expanded',String(advanced));
      const more=root.querySelector('.gsNativeMore');
      if (more) more.hidden=!advanced;
      mark();
    }
    function focusSettings(ui) {
      if (!desktopControls()) return;
      const nativeSheet=panel.querySelector('.tm-aa-sheet');
      if (!nativeSheet || nativeSheet.hidden) return;
      settingsWatch?.disconnect();
      requestAnimationFrame(()=>{
        if (mounted() && !nativeSheet.hidden && ui._sheetKind==='settings') nativeSheet.querySelector('.sh-tab.on')?.focus({preventScroll:true});
      });
      settingsWatch=new MutationObserver(()=>{
        if (!nativeSheet.hidden) return;
        settingsWatch?.disconnect();settingsWatch=null;
        requestAnimationFrame(()=>{
          if (!mounted() || !panel.classList.contains('open') || !nativeSheet.hidden) return;
          const dest=ui.els.panel.querySelector('#tm-aa-modelpop:not([hidden]) #tm-aa-api-url') ||
            root.querySelector('.r11Settings');
          dest?.focus({preventScroll:true});
        });
      });
      settingsWatch.observe(nativeSheet,{attributes:true,attributeFilter:['hidden']});
    }
    function attachments() {
      const a=state()?._att;
      return !!(a?.pending || a?.files?.length || a?.images?.length);
    }
    function stale() {
      const ui=state(), owner=ui?._draftOwner || (ui?.conversation?.length && ui._conversationOwner);
      return !!owner && (owner.adapter!==ui.adapter || !ui.adapter.isLeaseCurrent(owner.lease));
    }
    function needsReview(ui) {
      return !!ui?.draft && !ui.running && !ui._pendingPlan && !ui._recovery && !ui._pendingClarify &&
        !ui._lastErr && !ui._partialApplyConfirmed && ui.els.actions?.style.display!=='none' &&
        !!ui._lastDiffs?.length && !!ui._reply && !ui._reply.classList.contains('frozen') &&
        (!ui._completion || ['completed','unchanged'].includes(ui._completion.status));
    }
    function pendingDraft(ui) {
      return !!ui?.draft && !!(ui._pendingClarify || ui._pendingPlan || ui._lastErr || ui._recovery ||
        ui._lastDiffs?.length || ui._pendingSideEffects?.length);
    }
    function compose() {
      composing=!composing;mark();
      if (composing) state()?.els.req.focus();
    }
    function reset() {
      const ui=state();
      if (!ui || ui.running || ui._sessionSwitch || !stale()) return;
      api().newConversation();
      carry=null;
      if (queued?.text && ui.adapter.isLeaseCurrent(queued.lease,true) && !ui.els.req.value.trim()) {
        api().ask(queued.text,{run:false,status:'已带入新要求，尚未发送。'});
        carry={...queued,prior:ui._lastRequest};
      }
      queued=null;note('已另开会话，未发送任何内容。');mark();
      ui.els.req.focus();
    }
    function updateSelection() {
      const ui=state(),box=root.querySelector('#gsReviewGap');
      if (!box || !ui || !panel) return;
      const issue=!stale() && guard.check(ui);
      restoreIndex=issue?.index;
      box.hidden=!issue;
      box.querySelector('span').textContent=issue?issue.message+(restoreIndex==null?'请改选后再应用。':''):'';
      const fix=box.querySelector('.gsFill');
      fix.hidden=restoreIndex==null;
      if (!fix.hidden) fix.textContent='补选'+issue.name;
      const apply=ui._reply?.querySelector('.reply-apply');
      if (apply) {
        apply.classList.toggle('gs-blocked',!!issue);
        if (issue) apply.setAttribute('aria-disabled','true');
        else apply.removeAttribute('aria-disabled');
      }
      return issue;
    }
    function restoreHunk(expected=restoreIndex) {
      const ui=state(),old=expected;
      const issue=updateSelection();
      if (!issue || issue.index==null || issue.index!==old || !ui._diffRejected.has(old)) return;
      // 过滤器可能隐藏目标；只操作原有选择按钮，不能代选同组其他字段。
      const el=ui.els.diff;
      const pick=()=>el.querySelector('.hunk-tog[data-diff-idx="'+old+'"]');
      if (!pick()) el.querySelector('.ch-flt[data-flt="all"]')?.click();
      const choice=pick();
      if (choice) choice.click();
      else note('请在改动列表中补选对应条目，或取消引用它的改动。');
      updateSelection();
    }
    function beforeClick(e) {
      const b=e.target.closest('button');
      if (!b || !mounted()) return;
      if (b.matches('.hunk-tog,.ch-all,.grp-tog,.ch-flt')) {
        const g=state()?._goal;
        if(g && !b.matches('.ch-flt')) {g.partial=null;g.warning='';}
        setTimeout(()=>{if (mounted()) {mark();updateSelection();}},0);
      }
      if (b.matches('.reply-apply,#tm-aa-apply') && updateSelection()) {
        e.preventDefault();e.stopImmediatePropagation();
        root.querySelector('#gsReviewGap .gsFill:not([hidden])')?.focus({preventScroll:true});
      }
    }
    function formatReply(card) {
      if (!card) return;
      const diff=card.querySelector('.tm-aa-diff');
      if (!diff) return;
      guard.annotate(diff,state());
      // 简单改文只需一个字段名。集合的章目、实体名、子字段不同，不能一概藏掉。
      for (const group of diff.querySelectorAll('.tm-aa-diff-group')) {
        const rows=group.querySelectorAll('.ch-ent'), head=group.querySelector('.tm-aa-diff-head .tm-aa-diff-jump');
        if (!rows.length) continue;
        const label=rows[0].querySelector('.ch-name')?.textContent;
        head?.parentElement?.classList.toggle('gs-repeated',!!label && rows.length===1 && head.textContent===label);
        for (const row of rows) {
          const k=row.querySelector('.ch-field:only-child .cf-k');
          k?.classList.toggle('gs-repeated',k.textContent===row.querySelector('.ch-name')?.textContent);
        }
      }
      if (!card.classList.contains('applied') || !card.classList.contains('frozen') ||
          !diff.childElementCount || card.querySelector('.gs-diff-toggle')) return;
      const inspect=document.createElement('button');
      inspect.type='button';inspect.className='gs-diff-toggle';
      inspect.setAttribute('aria-expanded','false');inspect.textContent='逐笔查看改动';
      inspect.addEventListener('click',()=>{
        const open=inspect.getAttribute('aria-expanded')!=='true';
        inspect.setAttribute('aria-expanded',String(open));
        inspect.textContent=open?'收起逐笔改动':'逐笔查看改动';
      });
      diff.before(inspect);
      // 应用会把长折子收成一行。旧滚动位置已无意义，须让作者直接看到撤销与保存结果。
      requestAnimationFrame(()=>{
        const ui=state(), wrap=ui?.els?.logWrap;
        if (!wrap || !mounted() || !card.isConnected || ui.running || ui._reply) return;
        wrap.scrollTop=wrap.scrollHeight;
        ui._autoScrollAt=wrap.scrollTop;ui._logPinned=true;
        if (ui.els.toBottom) ui.els.toBottom.hidden=true;
      });
    }
    function mark() {
      if (!panel) return;
      const ui=state();
      syncShortcuts(ui);syncHeading();syncFocus();
      const expanded=advanced&&!desktopControls();
      panel.toggleAttribute('data-tools',expanded);
      if (carry && !ui.els.req.value && ui._lastRequest===carry.text.trim() &&
          (ui.running||ui._lastRequest!==carry.prior)) {
        onSent(carry.key,carry.text);carry=null;note('');
      }
      panel.toggleAttribute('data-in-progress',!!ui?.running);
      panel.toggleAttribute('data-has-result',!!ui?._reply || !!ui?.draft);
      if (desktopControls()) {
        panel.dataset.r12Permission=api().permMode?.()||'review';
        const {model,perm,worldkind}=ui.els;
        const modelLabel=model?.querySelector('.mc-tx')?.textContent?.trim(), mode=perm?.textContent?.trim();
        if (modelLabel) model.setAttribute('aria-label','连接与模型：'+modelLabel);
        if (mode) perm.setAttribute('aria-label','权限模式：'+mode);
        for (const b of worldkind.querySelectorAll('.tm-aa-wk-opt')) b.setAttribute('aria-pressed',String(b.classList.contains('on')));
      }
      if (!ui.running) formatReply(ui._reply || state().els.log.querySelector('.tm-aa-reply:last-child'));
      const old=stale(), reviewing=!old && needsReview(ui);
      panel.toggleAttribute('data-r10-stale',old);
      const wide=desktop();
      panel.toggleAttribute('data-r10-dock',wide);
      reviewTray.sync(wide && !expanded && (reviewing || reviewTray.isOpen()));
      if(host.hasAttribute('data-folio-counsel')) global.TM.FolioLayout?.paintCase(panel,ui);
      guard.contents(root,ui,mounted() && reviewing && !expanded && !wide);
      if (!reviewing) composing=false;
      const collapse=!wide && reviewing && !composing && !expanded && !attachments() && !ui.els.req.value.trim();
      panel.toggleAttribute('data-review-only',collapse);
      const bar=root.querySelector('#gsNativeState');
      if (!bar) return;
      if (!reviewing && root.querySelector('#gsReviewGap')) root.querySelector('#gsReviewGap').hidden=true;
      const awaiting=!!ui._pendingClarify;
      if (desktopControls()) {
        const go=ui.els.go;
        if (awaiting&&!ui.running&&go.getAttribute('aria-label')!=='回复') {
          go.setAttribute('aria-label','回复');go.title='回复（Enter）· 换行（Shift+Enter）';
        } else if (!awaiting&&go.getAttribute('aria-label')==='回复') {
          go.setAttribute('aria-label','发送');go.title='发送（Enter）· 换行（Shift+Enter）';
        }
      }
      panel.toggleAttribute('data-demo-complete',!!(demo && !ui.running && !ui.draft && !awaiting && ui.els.log.children.length));
      panel.toggleAttribute('data-plan-review',!!(ui._pendingPlan && !ui.running));
      if (awaiting || demo) {
        if (!placeholder) placeholder=ui.els.req.placeholder;
        ui.els.req.placeholder=awaiting?(demo?'选定姓名后，点「回复」继续。':'请在这里回答国师…'):'';
      } else if (placeholder) {ui.els.req.placeholder=placeholder;placeholder='';}
      if (awaiting && !panel.hasAttribute('data-clarify') && !host.hasAttribute('data-folio-counsel')) {
        // 原面板写完问题才移除运行条。待其布局完成，再把问题与答复按钮一起带进视口。
        requestAnimationFrame(()=>{
          const wrap=ui.els.logWrap;
          if (!mounted() || !ui._pendingClarify || !wrap || ui._logPinned===false) return;
          wrap.scrollTop=wrap.scrollHeight;ui._autoScrollAt=wrap.scrollTop;
          if (ui.els.toBottom) ui.els.toBottom.hidden=true;
        });
      }
      panel.toggleAttribute('data-clarify',awaiting);
      const partial=reviewing && !!ui._diffRejected?.size;
      const checked=ui.els.val?.textContent?.trim()==='校验通过';
      panel.toggleAttribute('data-partial-review',partial);
      const count=partial?ui._lastDiffs.length-ui._diffRejected.size:0;
      const progress=!count?'暂未选择':('已选 '+count+' 处 · 应用前复核');
      const status=old?'上卷会话，不能写入本卷':ui._pendingPlan?'问策 · 尚未执行':partial?progress:
        reviewing?(checked?'校验通过':'待核对')+' · 未写入':'';
      if (partial) updateSelection();
      bar.hidden=!status;
      if (bar.querySelector('span').textContent!==status) bar.querySelector('span').textContent=status;
      const change=bar.querySelector('.gsResume');
      change.hidden=wide || !reviewing || expanded || attachments() || !!ui.els.req.value.trim();
      change.setAttribute('aria-expanded',String(!collapse));
      change.lastChild.textContent=collapse?'继续交办':'收起输入';
      bar.querySelector('.gsReset').hidden=!old || !!ui.running || !!ui._sessionSwitch;
      const save=root.querySelector('.gsNativeSave');
      if (save) {
        save.disabled=!canSave();
        save.title=pendingDraft(ui)?'先应用或放弃拟稿，再保存正文。':'保存当前案卷';
      }
    }
    // 恢复检验异步结束后，运行态和审稿资格可能都变了，但没有新增消息节点。
    function workSessionChanged() {
      if (mounted()) mark();
    }
    function click(event) {
      const link=event.target.closest('.tm-aa-diff-jump,.je-entity-ref,[data-reveal-path]');
      if (desktopControls() && event.target.closest('.sh-tab') && state()?._sheetKind==='settings') {
        panel.querySelector('.tm-aa-sheet:not([hidden]) .sh-tab.on')?.focus({preventScroll:true});
      }
      if (!link || !mounted()) return;
      const group=link.closest('.tm-aa-diff-group');
      const row=link.closest('.ch-ent') || group?.querySelector('.ch-ent');
      // An applied deletion's old index may now point at the next record.
      // The receipt remains readable, but that path is no longer a target.
      if (row?.querySelector('.ch-op.rm') && row.closest('.applied')) {
        event.preventDefault();event.stopPropagation();
        note(row.classList.contains('rejected')?'这项删除未采纳。当前案卷可能已重新排序，请按名称核对正文。':
          '该项已删除，原位置可能是别的条目。请在这里核对删除回执。');
        return;
      }
      const inspect=row?.querySelector('.ch-op.add') && row.querySelector('.ch-more');
      // 拟增条目还没有正文位置，下标可能恰好落在另一条旧记录上。留在折子内展开字段即可。
      if (inspect) {
        event.preventDefault();event.stopPropagation();
        inspect.click();
        if (!inspect.nextElementSibling?.hidden) row.scrollIntoView({block:'start'});
        return;
      }
      let path=link.dataset.revealPath||link.dataset.firstPath||link.dataset.revealField;
      if (!path && link.dataset.field && link.dataset.name) {
        const list=state().adapter.getScenario()?.[link.dataset.field];
        if (!Array.isArray(list)) return;
        const hits=list.reduce((a,row,i)=>{if ((row?.name||row?.title||row?.id)===link.dataset.name) a.push(i);return a;},[]);
        if (hits.length===1) path=link.dataset.field+'.'+hits[0]+'.name';
      }
      event.preventDefault();event.stopPropagation();
      if (!path||!onReveal(path)) note('当前卷中没有可直接定位的唯一条目，请在「高级」里核对专业表单。');
    }
    // 只有空白会话的共审模式能从明确标注「确认发送」的主按钮直达。
    // 多轮历史、附件、放行/问策、待审/待恢复等都转回原输入框，不能替人选择模式或续发。
    function fresh() {
      const ui=state();
      if (!ui || !ui.adapter || ui._workbenchTask || ui._workbenchCheckpoint || stale() || api().permMode?.()!=='review') return false;
      const a=ui._att;
      return !(ui.running || ui.planMode || ui.autonomy==='auto' || ui._autoModeArmed || ui._criticsArmed ||
        ui._pendingPlan || ui._recovery || ui._pendingClarify || ui._attachmentCarry || ui._draftOwner ||
        ui._sessionSwitch || ui.draft || ui.conversation?.length || ui._reply || ui._lastErr || ui._sheetKind ||
        a?.files?.length || a?.images?.length || a?.pending || ui.els?.req?.value?.trim());
    }
    function present(head,settings,source) {
      const service=api();
      if (!service?.open||!service?._ui?.adapter) return false;
      if (!panel) {
        panel=service.open();
        if (!panel) return false;
        anchor=document.createComment('原国师停靠点');
        panel.before(anchor);
        panel.slot='full-agent';
        host.append(panel);
        global.TM.ScrollComposerTelemetry?.attachNative(panel);
        panel.addEventListener('click',beforeClick,true);
        panel.addEventListener('click',click);
        observer=new MutationObserver(mark);
        observer.observe(state().els.go,{attributes:true,childList:true});
        observer.observe(state().els.status,{childList:true});
        observer.observe(state().els.log,{childList:true});
        observer.observe(state().els.attach,{childList:true});
        observer.observe(state().els.model,{childList:true});
        observer.observe(state().els.perm,{childList:true});
        observer.observe(state().els.worldkind,{attributes:true,attributeFilter:['class'],subtree:true});
        panel.addEventListener('input',mark);
        document.addEventListener('tm-aa-worksession-state',workSessionChanged);
      }
      const adviser=root.querySelector('#adviser');
      if (dockControls() && originalTheme===null && panel.getAttribute('data-theme')==='dark' && !savedTheme()) {
        // 只有未选过外观的新会话默认与写作页同纸色；原生偏好页仍管理真正的、持久的主题切换。
        originalTheme='dark';panel.setAttribute('data-theme','light');
      }
      if (!mounted()) {
        adviser.innerHTML=header(head);
        toggle(false);
      }
      panel.classList.add('open');
      sheet.classList.add('fullAgent');
      if (settings) {
        service.sheet(settings);
        if (settings==='settings') focusSettings(state());
        mark();
        return true;
      }
      const ui=state();
      // 预录示范可以重玩。仅清空已结束且无待审稿或附件的演练对话，不改正式工程的会话策略。
      if (demo && source?.confirm && source.text===global.TM.ScrollRehearsal.exercise && !ui.running &&
          !attachments() && !ui.draft && !ui._sessionSwitch && !ui.els.req.value.trim() && ui.conversation?.length) {
        service.newConversation();
      }
      if (stale()) {
        if (source?.text && !source.plan) queued=source;
        note('上一卷的内容不会转到新卷。新开对话将放弃上卷未应用的草稿。');
      } else if (source?.text?.trim() && !ui.running) {
        const confirmed=!!source.confirm && fresh() && !ui.els.go.disabled && ui.adapter.isLeaseCurrent(source.lease,true);
        if (!ui.els.req.value.trim() && !pendingDraft(ui) && !ui._pendingPlan && !ui._recovery && !ui._pendingClarify) {
          carry={...source,prior:ui._lastRequest};
          service.ask(source.text,{run:false,status:'已带入要求，尚未发送。'});
          if (confirmed && ui.els.req.value===source.text && service.permMode()==='review' && !ui.running) {
            // 复用原发送按钮的历史、停止、校验、逐项勾选、确认和恢复逻辑。
            if (source.plan) {
              if (typeof service.planOnce==='function') service.planOnce();
              else note('问策入口未加载，未发送。');
            } else ui.els.go.click();
          } else note(demo?'请确认处于共审，再运行预录示范。':'请核对下方权限再发送。可能发送上下文和附件，调用模型可能计费。');
        } else if (ui.els.req.value!==source.text) {
          note('此处还有上次的输入或待审稿。新要求留在原条目，未覆盖、未发送。');
        }
      } else if (source) note(ui.running?'国师正在处理上一项委托。':'发送前请核对权限。调用模型可能计费。');
      mark();
      return true;
    }
    function hide() {
      setFocus(false,false);
      reviewTray.close(false);
      sheet.classList.remove('fullAgent');
      if (panel) {
        panel.querySelector('.tm-aa-sheet:not([hidden]) .sh-x')?.click();
        if(panel.classList.contains('railon')){
          if(api()?.closeSessionDrawer)api().closeSessionDrawer(false);
          else {
            panel.classList.remove('railon');state()?.els?.railTg?.classList.remove('on');
          }
        }
        restoreShortcuts();
        panel.classList.remove('open');
      }
    }
    function documentChanged() {
      reviewTray.close(false);
      if (!panel) return;
      // 原生会话先隔离案卷，再按安全检查点保存旧消息和附件；不要从新卷模拟输入事件。
      const service=api();
      if (typeof service?.documentChanged==='function') service.documentChanged();
      else {
        const ui=state();
        if (ui?.els?.req?.value) {
          ui.els.req.value='';
          ui.els.req.dispatchEvent(new Event('input',{bubbles:true}));
        }
        for (const selector of ['img','file']) {
          const buttons=[...ui.els.attach.querySelectorAll('.att-x[data-k="'+selector+'"]')];
          for (let i=buttons.length-1;i>=0;i--)
            ui.els.attach.querySelector('.att-x[data-k="'+selector+'"][data-i="'+i+'"]')?.click();
        }
      }
      queued=carry=null;composing=false;mark();
    }
    function release() {
      hide();
      if (!panel) return;
      settingsWatch?.disconnect();settingsWatch=null;
      global.TM.ScrollComposerTelemetry?.detachNative(panel);
      if (originalTheme && !savedTheme()) panel.setAttribute('data-theme',originalTheme);
      originalTheme=null;
      observer.disconnect();
      for (const b of panel.querySelectorAll('.gs-diff-toggle')) b.remove();
      for (const el of panel.querySelectorAll('.gs-repeated')) el.classList.remove('gs-repeated');
      guard.release(panel);
      if (placeholder) {state().els.req.placeholder=placeholder;placeholder='';}
      for (const k of ['data-clarify','data-plan-review','data-demo-complete','data-partial-review']) panel.removeAttribute(k);
      panel.removeEventListener('click',beforeClick,true);
      panel.removeEventListener('click',click);
      panel.removeEventListener('input',mark);
      document.removeEventListener('tm-aa-worksession-state',workSessionChanged);
      reviewTray.sync(false);
      global.TM.FolioLayout?.release(panel);
      for (const k of ['slot','data-r10-stale','data-r10-dock','data-tools','data-in-progress','data-has-result','data-review-only']) panel.removeAttribute(k);
      if (anchor?.isConnected) anchor.replaceWith(panel);
      else document.body.append(panel);
      panel=anchor=queued=carry=observer=null;
      advanced=false;
    }
    return {inside,present,hide,release,note,canSave,fresh,documentChanged,compose,reset,restoreHunk,more:()=>toggle(!advanced),mounted,setFocus,focusKey,focused:()=>full,syncFocus,closeReview:()=>reviewTray.close(false),refreshReview:mark,
      busy:()=>!!panel && !!(state()?.running || state()?._att?.pending || state()?._sessionSwitch),
      pending:()=>!!panel && !stale() && !!(pendingDraft(state()) || state()?.running || attachments() || state()?.els?.req?.value?.trim()),
      active:()=>!!panel && !stale() && (state()?.running?'执行中':state()?._pendingClarify?'等你回复':state()?._pendingPlan?'等你批示':state()?._lastErr?'可继续处理':needsReview(state())?'有待审稿':state()?.els?.req?.value?.trim()?'有未发送的要求':'')};
  }
  global.TM.ScrollAgentDock={create};
})(window);
