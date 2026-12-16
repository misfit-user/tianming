// 书卷共审：沿用原国师逐项选择器，额外检查“去掉被引用的人物／势力”的情况。
// 这里不写剧本，不改原始差异、权限、地图事务，也不把历史上已存在的悬空名称当作本轮错误。
(function(global){
  'use strict';
  const {ScrollLinks:links,AuthoringAgent:agent,ScrollLocale:locale}=global.TM;
  const fields={
    factions:{leader:'首领'},characters:{faction:'所属势力'},cities:{faction:'所属势力'},
    parties:{leader:'领袖',faction:'所属势力',memberIds:'成员'},classes:{leader:'代表',faction:'所属势力'},
    families:{currentHead:'家主',founder:'始祖',heir:'继承人',members:'成员'},items:{owner:'持有人'},
    troops:{commander:'统帅',faction:'所属势力'},office:{holder:'任职者',additionalHolders:'兼任者',faction:'所属势力'},
    events:{linkedChars:'相关人物',linkedFactions:'相关势力'},playerInfo:{characterName:'人物',factionName:'势力'}
  };
  const roots=['characters','factions','military','playerInfo','nativeStart','officeTree','cities','parties','classes','families','items','events'];
  const array=v=>Array.isArray(v)?v:[];
  const title=(o,fallback)=>String(o?.name||o?.title||o?.id||fallback).slice(0,70);
  const has=v=>v!==undefined && v!==null && String(v).trim()!=='';
  // 只处理指向人物或势力的硬关联；军队象征头衔、历史称谓等自由文本不能据此阻塞。
  function identityRefs(sc) {
    const table=links.create(sc), all=new Map();
    function scan(type,item,path,position) {
      if (!item || typeof item!=='object') return;
      for (const [key,label] of Object.entries(fields[type])) {
        const link=table.describe(path+'.'+key);
        if (!link || !['person','faction'].includes(link.kind) || link.suggest || link.softList || link.lock) continue;
        const found=link.multi?links.listEntries(link):[links.lookup(link)];
        for (const hit of found) {
          if (hit.empty) continue;
          const value=link.multi?hit.raw:link.raw;
          const name=has(value)?String(value):hit.value;
          if (!name) continue;
          const rawIdentity=has(item.id)?item.id:(item.name||item.title||position);
          const id=JSON.stringify([type,rawIdentity,key,name,link.oldIds||[]]);
          const owner=type==='playerInfo'?'开局':title(item,'第 '+position+' 条');
          const root=link.kind==='person'?'characters':'factions';
          const index=hit.row?(sc[root]?.[hit.row.index]===hit.row.source?hit.row.index:array(sc[root]).indexOf(hit.row.source)):-1;
          const target=index<0?'':root+'.'+index;
          const problem=!!(hit.warning || !hit.row);
          // 仅明确唯一的引用可以作为依赖。旧卷同名、同号的行不猜测对应关系。
          all.set(id,all.has(id)?null:{owner,label,name:name.slice(0,70),target,problem});
        }
      }
    }
    function offices(rows,path,depth) {
      if (depth>12) return;
      array(rows).forEach((item,i)=>{
        if (!item) return;
        const here=path+'.'+i;
        scan('office',item,here,i+1);
        array(item.positions).forEach((post,j)=>scan('office',post,here+'.positions.'+j,j+1));
        if (item.subs) offices(item.subs,here+'.subs',depth+1);
      });
    }
    for (const key of ['characters','factions','parties','classes','cities','families','items','events'])
      array(sc[key]).forEach((item,i)=>scan(key,item,key+'.'+i,i+1));
    array(sc.military?.initialTroops).forEach((item,i)=>scan('troops',item,'military.initialTroops.'+i,i+1));
    offices(sc.officeTree,'officeTree',0);
    if (!sc.nativeStart) scan('playerInfo',sc.playerInfo,'playerInfo',1);
    return all;
  }
  function validate(live,candidate,whole) {
    if (!live || !candidate || !whole || whole.authoringWorkbench) return [];
    const failed=[];
    let before,full;
    for (const [id,item] of identityRefs(candidate)) {
      if (!item?.problem) continue;
      if (!before) {before=identityRefs(live);full=identityRefs(whole);}
      const old=before.get(id), after=full.get(id);
      if (old?.problem || (before.has(id)&&!old) || (full.has(id)&&!after)) continue;
      if (after && !after.problem || old && !old.problem)
        failed.push({...item,target:after?.target||'',message:'「'+item.owner+'」的'+item.label+'「'+item.name+'」已无法匹配。'});
    }
    return failed;
  }
  const project=source=>Object.fromEntries(roots.filter(k=>Object.hasOwn(source,k)).map(k=>[k,source[k]]));
  function check(ui) {
    const diffs=ui?._lastDiffs, rejected=ui?._diffRejected;
    if (!ui?.draft || ui.running || ui.draft.authoringWorkbench || !diffs?.length || !rejected?.size ||
        rejected.size>=diffs.length || ui._pendingPlan || ui._pendingClarify || !ui.adapter) return null;
    const subset=diffs.filter(d=>roots.includes(String(d.path||'').split('.')[0]));
    if (!subset.some(d=>rejected.has(d.__idx)) || !subset.some(d=>!rejected.has(d.__idx))) return null;
    // 复用原合并器，不在每次勾选时克隆底图。真正写入前仍然以最新正文再核对一次。
    const live=project(ui.adapter.getScenario()), draft=project(ui.draft);
    let selected;
    try {selected=agent.applySelectedDiffs(live,draft,subset,d=>!rejected.has(d.__idx));}
    catch (_) {return null;} // 并发冲突、截断、路径错误交给原生合并器处理，不能用此预检覆盖它。
    const problems=validate(live,selected,draft);
    if (!problems.length) {
      // 编号重名或开局人选冲突不一定表现为断链；复用正式应用前的同一条名册检查。
      const v=agent.validateRosterSelection?.(live,selected,draft,ui._completion?.openingDecision);
      if (v && !v.ok) return {message:locale.validation(v.violations[0]),index:null};
      return null;
    }
    const first=problems[0];
    const matches=first.target?subset.filter(d=>rejected.has(d.__idx) &&
      [first.target,first.target+'.name',first.target+'.id'].includes(d.path)):[];
    const message=first.message+(problems.length>1?'另有 '+(problems.length-1)+' 处关联受影响。':'');
    return {message,name:first.name,index:matches.length===1?matches[0].__idx:null};
  }
  const words={
    factionName:'开局势力',characterName:'开局人物',playerRole:'开局身份',characterId:'人物编号',factionId:'势力编号',
    commander:'统帅',commanderId:'统帅编号',leader:'首领',leaderId:'首领编号',isPlayer:'玩家人物',soldiers:'兵额',
    initialTroops:'初始军队',officialTitle:'职衔',holder:'任职者',holderId:'任职编号',vacancyCount:'空缺人数',
    linkedChars:'相关人物',linkedFactions:'相关势力',eraName:'年号',startYear:'开局年',startMonth:'开局月',startDay:'开局日'
  };
  function caption(el) {
    if (!el || el.dataset.gsSource!==undefined) return;
    const source=el.textContent.trim();
    const value=source.split(' › ').map(k=>Object.hasOwn(words,k)?words[k]:k).join(' › ');
    if (value!==source) {el.dataset.gsSource=source;el.textContent=value;}
  }
  function armyDiff(row,ui) {
    if (row.dataset.ent!=='military' || row.querySelector('.gs-army-details') || !ui.draft) return;
    const prev=array(ui.baseScenario?.military?.initialTroops),next=array(ui.draft.military?.initialTroops);
    const display=o=>[o.name,has(o.commander)?'统帅 '+o.commander:'',o.faction,has(o.soldiers)?o.soldiers+' 人':'',o.garrison].filter(Boolean).join(' · ');
    const changes=[];
    for (let i=0;i<Math.max(prev.length,next.length);i++) {
      const a=prev[i]&&display(prev[i]), b=next[i]&&display(next[i]);
      if (a!==b) changes.push([a,b]);
    }
    if (!changes.length) return;
    const block=document.createElement('div');block.className='gs-army-details';
    for (const [a,b] of changes.slice(0,5)) {
      if (a) {const old=document.createElement('del');old.textContent=a;block.append(old);}
      if (b) {const current=document.createElement('ins');current.textContent=b;block.append(current);}
    }
    if (changes.length>5) block.append('另有 '+(changes.length-5)+' 项军籍调整。');
    const anchor=row.querySelector('.ch-main .ch-line');
    if (anchor) anchor.after(block);
  }
  // 将确实指向同一个条目的「名称 / 编号」折成一次选择。索引仍交给原生 _toggleGroup。
  // 旧值不明、同名、字段只选一半、提案有疑问，均保留两行。高级始终逐项显示并可单独改选。
  const pairs={
    characterId:'characterName',factionId:'faction',leaderId:'leader',leaderCharacterId:'leader',
    commanderId:'commander',commanderCharacterId:'commander',holderId:'holder'
  };
  function linkedFields(row,ui) {
    if (!ui.draft || row.querySelector('.gs-linked,.ch-unc')) return;
    const fields=new Map();
    for (const el of row.querySelectorAll('.ch-field')) {
      const toggle=el.querySelector('.hunk-tog');
      const d=ui._lastDiffs?.[Number(toggle?.dataset.diffIdx)];
      if (d?.path) fields.set(d.path,{d,el,toggle});
    }
    for (const [path,idRow] of fields) {
      const split=path.lastIndexOf('.')+1,key=path.slice(split);
      if (!Object.hasOwn(pairs,key)) continue;
      const root=path.slice(0,split);
      const label=root==='playerInfo.' && key==='factionId'?'factionName':pairs[key];
      const nameRow=fields.get(root+label);
      if (!nameRow || nameRow.el.classList.contains('gs-pair-source') ||
          idRow.toggle.classList.contains('on')!==nameRow.toggle.classList.contains('on')) continue;
      const domain=key==='factionId'?'factions':'characters';
      const matches=(sc,id,name)=>{
        if (!has(id)&&!has(name)) return true;
        const rows=array(sc?.[domain]),same=rows.filter(x=>x && String(x.id)===String(id) && has(x.id));
        return same.length===1 && has(name) && same[0].name===name && rows.filter(x=>x?.name===name).length===1;
      };
      if (!matches(ui.draft,idRow.d.after,nameRow.d.after) ||
          !matches(ui.baseScenario,idRow.d.before,nameRow.d.before) ||
          idRow.d.before && idRow.d.after && nameRow.d.before===nameRow.d.after) continue;
      const combined=nameRow.el.cloneNode(true);
      combined.classList.add('gs-linked');
      const button=combined.querySelector('.hunk-tog');
      button.dataset.diffIdx=[nameRow.d.__idx,idRow.d.__idx].join(',');
      button.title='一起采纳或取消名称和编号。可在高级中分开核对。';
      const labelSpan=combined.querySelector('.cf-k');
      labelSpan.title='名称与编号一起采纳';
      nameRow.el.classList.add('gs-pair-source');idRow.el.classList.add('gs-pair-source');
      nameRow.el.before(combined);
    }
  }
  function annotate(diff,ui) {
    for (const k of diff.querySelectorAll('.cf-k,.cd-k')) caption(k);
    for (const row of diff.querySelectorAll('.ch-ent')){
      linkedFields(row,ui);
      const anchor=row.querySelector('.ch-name');
      const title=anchor?.textContent.trim()||'这项改动';
      if (anchor && row.querySelector('.ch-op.add') && row.querySelector('.ch-more') && !anchor.hasAttribute('data-gs-hint')) {
        anchor.dataset.gsHint=anchor.title;
        anchor.title='查看拟增条目的字段，尚未写入正文。';
      }
      for (const toggle of row.querySelectorAll('.hunk-tog')) {
        const one=toggle.closest('.ch-field')?.querySelector('.cf-k')?.textContent.trim();
        toggle.setAttribute('aria-label','采纳'+title+(one?' · '+one:''));
        toggle.setAttribute('aria-pressed',toggle.classList.contains('part')?'mixed':String(toggle.classList.contains('on')));
      }
      armyDiff(row,ui);
    }
    const count=diff.querySelectorAll('.ch-ent').length;
    const small=count<=8 && !diff.querySelector('.ch-flt:not([data-flt="all"]).on,.ch-flt[data-flt="unc"]');
    diff.classList.toggle('gs-short',small);
  }
  // 跨章长稿只设一份差异和一套选择状态。目录是去往原折子的书签，不是另一个预览或确认步骤。
  function contents(root,ui,enabled) {
    const fl=ui?.els?.panel?.closest?.('#tm-scroll-editor[data-folio-counsel]');
    const dock=fl&&ui.els.panel.querySelector('.flCaseIndex');
    const rail=dock||root.querySelector('#gsIndex'),diff=ui?.els?.diff;
    if (!rail) return;
    rail.hidden=true;
    if (!diff) return;
    const compact=diff.querySelector('.gs-folio');
    if (compact) compact.hidden=true;
    if (!enabled || ui._diffFilter && ui._diffFilter!=='all') return;
    const groups=[...diff.querySelectorAll('.tm-aa-diff-group')];
    if (groups.length<3) return;
    const detail=group=>{
      const key=group.dataset.group;
      const label=key==='playerInfo'?'开局':group.querySelector('.tm-aa-diff-head b')?.textContent||'改动';
      const indices=new Set();
      for (const el of group.querySelectorAll('[data-diff-idx]'))
        for (const value of el.dataset.diffIdx.split(',')) if (/^\d+$/.test(value)) indices.add(+value);
      const chosen=[...indices].filter(i=>!ui._diffRejected?.has(i)).length;
      const rows=[...group.querySelectorAll('.ch-ent')];
      let text='';
      if (!chosen) text='不采纳';
      else if (chosen!==indices.size) text='选 '+chosen+' / '+indices.size+' 处';
      else if (key==='playerInfo') text=[ui.draft.playerInfo?.characterName,ui.draft.playerInfo?.factionName].filter(Boolean).join(' · ');
      else if (key==='military') text=group.querySelector('.gs-army-details ins')?.textContent.split(' · ').slice(0,2).join(' · ')||'';
      else if (rows.length<=3) {
        const names=rows.map(row=>row.querySelector('.ch-name')?.textContent).filter(name=>name && name!==label);
        if (names.length) text=names.join('、');
      }
      if (!text) text=chosen+' 处';
      return {label,text,chosen,key};
    };
    const entries=groups.map(detail);
    function draw(target,small) {
      if (!target) return;
      target.hidden=false;
      const stamp=JSON.stringify(entries);
      if (target.dataset.indexStamp===stamp) return;
      target.dataset.indexStamp=stamp;
      target.replaceChildren();
      if (!small) {
        const title=document.createElement('h3'),hint=document.createElement('small');
        title.textContent='国师拟稿';hint.textContent='点章目核对';
        title.append(hint);target.append(title);
      }
      for (const {label,text,chosen,key} of entries) {
        const jump=document.createElement('button'),item=document.createElement('span');
        jump.type='button';jump.className='gs-jump';jump.dataset.key=key;
        jump.classList.toggle('off',!chosen);
        jump.title='查看'+label+'：'+text;
        item.textContent=label;jump.append(item);
        if (!small) {
          const note=document.createElement('span');note.textContent=text;
          jump.append(note);
        }
        jump.addEventListener('click',()=>{
          if (!target.isConnected || !ui._reply || ui._reply.classList.contains('frozen')) return;
          const current=ui.els.diff;
          const anchor=[...current.querySelectorAll('.tm-aa-diff-group')].find(g=>g.dataset.group===key);
          if (!anchor) return;
          anchor.setAttribute('tabindex','-1');
          anchor.focus({preventScroll:true});anchor.scrollIntoView({block:'start'});
          // 同一列表下半部不能再滚到顶部时，用短暂边框提示目标。
          for (const el of current.querySelectorAll('.gs-spot')) el.classList.remove('gs-spot');
          anchor.classList.add('gs-spot');
          setTimeout(()=>anchor.classList.remove('gs-spot'),1600);
        });
        target.append(jump);
      }
    }
    draw(rail,false);
    if (groups.length>7) return;
    let strip=compact;
    if (!strip) {
      strip=document.createElement('nav');strip.className='gs-folio';
      strip.setAttribute('aria-label','跳到改动章目');
      groups[0].before(strip);
    }
    draw(strip,true);
  }
  function release(panel) {
    for (const el of panel.querySelectorAll('[data-gs-hint]')) {el.title=el.dataset.gsHint;delete el.dataset.gsHint;}
    for (const el of panel.querySelectorAll('[data-gs-source]')) {el.textContent=el.dataset.gsSource;delete el.dataset.gsSource;}
    for (const el of panel.querySelectorAll('.gs-army-details,.gs-linked,.gs-folio')) el.remove();
    for (const el of panel.querySelectorAll('.gs-pair-source')) el.classList.remove('gs-pair-source');
    for (const el of panel.querySelectorAll('.gs-short')) el.classList.remove('gs-short');
  }
  global.TM.ScrollAgentReview={validate,check,annotate,contents,release};
})(window);
