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
  // 跟着原卷的唯一条目定位，而不是把尚未写入的新记录（或已经易位的下标）当正文。
  function originalRecord(ui,piece) {
    const before=ui.baseScenario, live=ui.adapter?.getScenario();
    const fields=global.TM.ScrollFields;
    if(!before||!live||!fields)return null;
    for(const d of piece.ds){
      const path=String(d.path||''),parts=path.split('.');
      if(!parts.every(fields.safePart))continue;
      const buckets=[1,2,3,4,6,7].flatMap(i=>fields.buckets(before,i));
      const base=buckets.map(b=>b[0]).filter(Boolean).sort((a,b)=>b.length-a.length)
        .find(bucket=>path.startsWith(bucket+'.')&&/^\d+$/.test(parts[bucket.split('.').length]));
      if(!base)continue;
      const at=base.split('.').length,old=fields.at(before,base),current=fields.at(live,base);
      const row=old?.[Number(parts[at])];
      if(!row||typeof row!=='object'||!Array.isArray(current))continue;
      const identity=['id','name','title'].find(k=>has(row[k]));
      if(!identity)continue;
      const matches=list=>list.flatMap((item,i)=>item&&item[identity]===row[identity]?[i]:[]);
      const next=matches(current);
      if(matches(old).length!==1||next.length!==1)continue;
      const suffix=parts.slice(at+1);
      // 嵌套表不沿用其中的旧下标，但仍能安全打开外层官署、军籍等原条目。
      const target=[base,next[0],...(!suffix.some(s=>/^\d+$/.test(s))?suffix:[])].join('.');
      return {target,label:title(row,'原条目')};
    }
    return null;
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
        title.textContent='逐笔核对';hint.textContent='索引';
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

  // 审稿层只计算展示用差异。按字素匹配且保留原序，不按关键词给其他出现位置染色。
  const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('zh',{granularity:'grapheme'}):null;
  const modifiers=/^[\p{Mark}\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]$/u;
  const regional=/^[\u{1F1E6}-\u{1F1FF}]$/u;
  function graphemes(text) {
    if(segmenter)return Array.from(segmenter.segment(text),part=>part.segment);
    const result=[];
    for(const ch of text){
      const last=result.at(-1);
      if(last && (modifiers.test(ch)||ch==='\u200d'||last.endsWith('\u200d')||
        last==='\r'&&ch==='\n'||regional.test(ch)&&regional.test(last))) result[result.length-1]+=ch;
      else result.push(ch);
    }
    return result;
  }
  function align(a,b,work,same,gap){
    let start=0,endA=a.length,endB=b.length;
    while(start<endA&&start<endB&&a[start]===b[start])start++;
    while(endA>start&&endB>start&&a[endA-1]===b[endB-1]){endA--;endB--;}
    if(start)same(a.slice(0,start).join(''));
    const n=endA-start,m=endB-start,cols=m+1,cost=(n+1)*cols;
    if(!n||!m){
      if(n||m)gap(a.slice(start,endA),b.slice(start,endB),true);
    }else if(cost>work.cells){
      const aa=a.slice(start,endA),bb=b.slice(start,endB),seen=new Set(aa);
      gap(aa,bb,!bb.some(x=>seen.has(x)));
    }else{
      work.cells-=cost;
      const score=new Uint16Array(cost);
      for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--){
        const at=i*cols+j;
        score[at]=a[start+i]===b[start+j]?score[at+cols+1]+1:Math.max(score[at+cols],score[at+1]);
      }
      let i=0,j=0,left=0,right=0;
      while(i<n&&j<m){
        if(a[start+i]===b[start+j]){
          if(left<i||right<j)gap(a.slice(start+left,start+i),b.slice(start+right,start+j),true);
          same(a[start+i]);left=++i;right=++j;
        }else if(score[(i+1)*cols+j]>=score[i*cols+j+1])i++;
        else j++;
      }
      if(left<n||right<m)gap(a.slice(start+left,endA),b.slice(start+right,endB),true);
    }
    if(endA<a.length)same(a.slice(endA).join(''));
  }
  function compareText(previous,next) {
    const before=[],after=[];
    const push=(runs,text,changed)=>{
      if(!text)return;
      if(runs.at(-1)?.changed===changed)runs.at(-1).text+=text;
      else runs.push({text,changed});
    };
    const keep=t=>{push(before,t,false);push(after,t,false);};
    const write=(a,b,change)=>{push(before,a,change);push(after,b,change);};
    const budget={cells:400000}, lines={cells:100000};
    let partial=false;
    const rows=t=>t.match(/[^\r\n]*(?:\r\n|[\r\n])|[^\r\n]+$/g)||[];
    function compare(a,b,allowLines) {
      align(graphemes(a),graphemes(b),budget,keep,(left,right,exact)=>{
        const x=left.join(''),y=right.join('');
        if(exact){write(x,y,true);return;}
        if(allowLines&&/[\r\n]/.test(x)&&/[\r\n]/.test(y)){
          // 长段先找全同的行，再在各个间隔里找字素；超预算的间隔中绝不把共同文字猜成改动。
          align(rows(x),rows(y),lines,keep,(aa,bb)=>compare(aa.join(''),bb.join(''),false));
        }else{partial=true;write(x,y,false);}
      });
    }
    if(previous===next)keep(previous);
    else if(!previous||!next)write(previous,next,true);
    else if(previous.length+next.length>32000){partial=true;write(previous,next,false);}
    else compare(previous,next,true);
    return {before,after,partial};
  }
  // R10 审改台只是当前国师回执的一个视口；选择、关联、权限、应用和放弃仍委托给原生 UI。
  function structuralOperation(diff) {
    if(!diff)return '';
    const shape=v=>Array.isArray(v)?'列表（'+v.length+' 项）':v&&typeof v==='object'?
      '结构（'+Object.keys(v).length+' 个直接字段）':'';
    const before=shape(diff.before),after=shape(diff.after);
    if(diff.type==='removed'&&before)return '删除整个'+before;
    if(diff.type==='added'&&after)return '新增整个'+after;
    if(diff.type==='changed'&&before&&after)return '整个'+before+'替换为'+after;
    if(diff.type==='changed'&&before)return '整个'+before+'替换为'+(diff.after===null?'空值':'单值');
    if(diff.type==='changed'&&after)return (diff.before===null?'空值':'单值')+'替换为整个'+after;
    return '';
  }

  function tray({root,sheet,panel:getPanel,state,belongs,blocked,reveal,repair:restore}) {
    let surface,entry,active,shown,parts=[],selected='',raw=false,lastKey='',updateQueued=false,target=sheet,goalMemo;
    // 尺寸切换移动现有审改台，原生拟稿、按钮、选择以及各自滚动位置不重建。
    function place(where) {
      target=where||sheet;
      if(!surface||surface.parentNode===target)return;
      const focused=root.activeElement,inside=surface.contains(focused);
      target.append(surface);
      if(inside&&!surface.hidden)focused.focus({preventScroll:true});
    }
    const cursors=new WeakMap();
    const make=(tag,cl,text)=>{const n=document.createElement(tag);n.className=cl;if(text!==undefined)n.textContent=text;return n;};
    const valid=(ui, reply)=>!!ui?.draft && !!reply && reply.isConnected && ui._reply===reply &&
      !reply.classList.contains('frozen') && !ui.running && !ui._sessionSwitch &&
      !ui._pendingPlan && !ui._pendingClarify && !!ui._lastDiffs?.length &&
      ui.els.actions?.style.display!=='none' && belongs();
    function close(focus=false) {
      if(!active)return;
      const old=active;if(selected)cursors.set(old.reply,selected);active=null;selected='';raw=false;lastKey='';parts=[];goalMemo=null;delete sheet.dataset.r10Review;
      if(surface){surface.hidden=true;surface.querySelector('.r10ReviewIndex').replaceChildren();surface.querySelector('.r10ReviewValues').replaceChildren();}
      getPanel()?.removeAttribute('data-r10-tray-open');
      updateEntry(state());
      if(focus) requestAnimationFrame(()=>{
        const ui=state(),target=valid(ui,old.reply)&&entry?.isConnected?entry:
          (old.hold?.isConnected && !old.hold.disabled && !old.hold.hidden ? old.hold : ui?.els?.req);
        if(target?.isConnected&&target.getClientRects().length)target.focus({preventScroll:true});
      });
    }
    function forTicket() {
      const ui=state(),reply=ui?._reply;
      if (!active || !valid(ui,reply) || active.reply!==reply || active.draft!==ui.draft ||
          active.owner!==ui._draftOwner || active.diffs!==ui._lastDiffs) {
        close(false);return null;
      }
      return ui;
    }
    function start(button) {
      const ui=state(),reply=ui?._reply;
      if(!valid(ui,reply) || shown!==reply || button!==entry)return;
      if(active){surface.querySelector('h3').focus({preventScroll:true});return;}
      if (ui._diffFilter && ui._diffFilter!=='all') ui.els.diff.querySelector('.ch-flt[data-flt="all"]')?.click();
      annotate(ui.els.diff,ui);
      if(!surface) {
        surface=make('section','r10ReviewTray');surface.id='r10-review';surface.hidden=true;
        surface.setAttribute('aria-labelledby','r10-review-title');
        surface.innerHTML='<header class="r10ReviewHeader"><h3 id="r10-review-title" tabindex="-1">审改</h3><p class="r10ReviewCount" aria-live="polite"></p><button type="button" class="r10ReviewBack" title="收起审改台（Esc）" aria-label="收起审改台">收起</button></header><div class="r10ReviewMain"><div class="r10ReviewIndex" aria-label="待审项目"></div><div class="r15ReviewCanvas"><section class="r10ReviewValues" aria-label="原稿与拟稿"></section><details class="r14ReviewGoals" hidden><summary></summary><ul></ul></details></div></div><footer class="r10ReviewFoot"><div class="r14ReviewOutcome"><p class="r10ReviewStatus" role="status"></p><button type="button" class="r14ReviewRepair" hidden></button></div><button type="button" class="r10ReviewDiscard">放弃本轮草稿</button><button type="button" class="r10ReviewApply"></button></footer>';
        surface.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);}});
        surface.querySelector('.r10ReviewBack').onclick=()=>close(true);
        surface.querySelector('.r14ReviewRepair').onclick=()=>{
          if(!forTicket())return;
          const problem=blocked();
          if(problem?.index!=null)restore(problem.index);
          render();
          surface.querySelector('.r10ReviewApply:not(:disabled)')?.focus({preventScroll:true});
        };
        surface.querySelector('.r10ReviewApply').onclick=()=>{
          const now=forTicket();if(!now)return;
          const native=now.els.apply;if(!native||native.disabled)return;
          if(blocked()){render();return;}
          active.attempt=[...(now._diffRejected||[])].sort((a,b)=>a-b).join(',');
          native.click(); // 从原生捕获监听起，依次通过关联、权限、冲突、任务验收与确认闸。
          schedule();
        };
        surface.querySelector('.r10ReviewDiscard').onclick=()=>{
          const now=forTicket();if(!now)return;
          now.els.discard?.click();
          schedule();
        };
        target.append(surface);
      }
      const hold=state().els.req;
      active={reply,draft:ui.draft,owner:ui._draftOwner,diffs:ui._lastDiffs,hold};
      selected=cursors.get(reply)||'';surface.querySelector('.r14ReviewGoals').open=false;surface.hidden=false;sheet.dataset.r10Review='open';
      getPanel()?.setAttribute('data-r10-tray-open','');
      updateEntry(ui);
      surface.querySelector('.r15ReviewCanvas').scrollTop=0;
      render();
      surface.querySelector('h3').focus({preventScroll:true});
    }
    const trimmed=x=>String(x||'').trim();
    const word=(key,root=false)=>Object.hasOwn(words,key)?words[key]:locale.field(key,{root});
    function reviewCaption(ui,ds){
      const p=String(ds[0]?.path??'').replace(/\[(\d+)\]/g,'.$1').split('.').filter(Boolean);
      const path=p.map((k,i)=>word(k,i===0));
      const leaf=path.at(-1)||'正文', parents=path.slice(0,-1);
      // 用卷内原名作为上下文；数字位置只有在没有名称时才出现在卷目路径里。
      const fieldApi=global.TM.ScrollFields;
      for(let i=p.length-1;i>0;i--){
        if(!/^\d+$/.test(p[i])||!fieldApi||!p.slice(0,i+1).every(fieldApi.safePart)) continue;
        const prefix=p.slice(0,i+1).join('.');
        const before=fieldApi.at(ui.baseScenario,prefix),after=fieldApi.at(ui.draft,prefix);
        const row=ds[0].type==='added'&&i===p.length-1?after:before||after;
        const named=row&&[row.name,row.title,row.displayName,row.label].find(s=>typeof s==='string'&&s.trim());
        if(!named)continue;
        const context=[...path.slice(0,i),...parents.slice(i+1)].join(' / ');
        return {label:named.slice(0,90)+(i===p.length-1?'':' · '+leaf),context};
      }
      return {label:leaf,context:parents.join(' / ')};
    }
    function rows(ui) {
      const result=[], seen=new Set();
      for (const group of ui.els.diff.querySelectorAll('.tm-aa-diff-group')) {
        const bucketKey=group.dataset.group,bucket=word(bucketKey,true)||'改动';
        for(const row of group.querySelectorAll('.ch-ent')){
          const warning=trimmed(row.querySelector('.ch-unc')?.textContent);
          const buttons=[...row.querySelectorAll('.ch-field .hunk-tog')].filter(b=>!b.closest('.gs-pair-source'));
          if(!buttons.length && row.firstElementChild?.matches('.hunk-tog'))buttons.push(row.firstElementChild);
          for(const button of buttons){
            const key=button.dataset.diffIdx;
            if(!/^\d+(,\d+)*$/.test(key)||seen.has(key))continue;
            const ds=key.split(',').map(i=>ui._lastDiffs[Number(i)]);
            if(ds.some(d=>!d))continue;
            seen.add(key);
            const caption=reviewCaption(ui,ds);
            const whole=ds.map(structuralOperation).filter(Boolean);
            result.push({key,bucket,bucketKey,warning,ds,whole,...caption});
          }
        }
      }
      return result;
    }
    const textLimit=3600, ellipsis='\n…（可展开原值）';
    const longText=v=>typeof v==='string'&&v.length>textLimit;
    const excerpt=v=>{
      if(segmenter){
        const cut=segmenter.segment(v).containing(textLimit);
        if(cut)return v.slice(0,cut.index);
      }
      return v.slice(0,textLimit).replace(/[\uD800-\uDBFF]$/,'');
    };
    function shownValue(v,expand) {
      if(typeof v==='undefined')return '（原无此项）';
      if(v===null)return '（空值）';
      if(typeof v==='string') return v===''?'（空白）':(!expand&&longText(v)?excerpt(v)+ellipsis:v);
      if(typeof v!=='object')return String(v);
      if(!expand) {
        const keys=Object.keys(v);
        const describe=x=>{
          if(typeof x==='string')return x.length>225?x.slice(0,225)+'…':x;
          if(x===null)return '空值';
          if(Array.isArray(x))return '列表 · '+x.length+' 项';
          if(typeof x==='object')return '结构 · '+Object.keys(x).length+' 项';
          return String(x);
        };
        return keys.slice(0,28).map(k=>word(k)+'：'+describe(v[k])).join('\n')+
          (keys.length>28?'\n…（可展开原值）':'')|| (Array.isArray(v)?'（空列表）':'（空结构）');
      }
      // JSON 是同一已经存在的前/后值；详览处理真实值，不再请求模型也不变更草稿。
      try{return JSON.stringify(v,null,2);}catch(_){return '这一项无法显示为文本，请使用专业审阅。';}
    }
    function describeDifference(d) {
      const display={before:shownValue(d.before,raw),after:shownValue(d.after,raw)};
      if(!raw && [d.before,d.after].some(v=>v&&typeof v==='object'))
        return {d,display,hint:'当前仅显示结构摘要；展开原值可核对实际改动。'};
      const actual=side=>{
        const value=d[side];
        if(typeof value==='string')return value;
        return value===undefined||value===null?'':display[side];
      };
      const diff=compareText(actual('before'),actual('after'));
      let shortened=false;
      for(const side of ['before','after']){
        if(raw||!longText(d[side]))continue;
        shortened=true;
        let remaining=display[side].length-ellipsis.length;
        const visible=[];
        for(const run of diff[side]){
          if(remaining<=0)break;
          const text=run.text.slice(0,remaining);
          visible.push({text,changed:run.changed});remaining-=text.length;
        }
        visible.push({text:ellipsis,changed:false});diff[side]=visible;
      }
      const notice=diff.partial?'文本过长或差异过多，无法可靠定位的部分不加标记。':
        shortened?'仅显示长文本开头；展开原值可核对其余正文。':'';
      return {d,display,diff,hint:notice};
    }
    function valueRows(piece,comparisons,head,side) {
      const removed=side==='before';
      const section=make('article','r10ReviewCol '+(removed?'r10Before':'r10After'));
      const heading=make('h4','r12ReviewDiffHeading',head);
      const key=removed?'− 删去／替换前':'＋ 新增／替换后';
      const legend=make('span','r12ReviewDiffKey',key);
      legend.dataset.diff=removed?'removed':'added';
      heading.append(legend);section.append(heading);
      for(let i=0;i<comparisons.length;i++) {
        const {d,display,diff}=comparisons[i];
        if(piece.ds.length>1)section.append(make('small','r15ReviewValueField',word(String(d.path).split('.').at(-1))));
        const pre=make('pre','',display[side]),runs=diff?.[side];
        if(runs?.some(r=>r.changed) && runs.map(r=>r.text).join('')===display[side]) {
          const ink=document.createDocumentFragment(),changed=[];
          for(const run of runs){
            if(run.changed){
              const mark=make('mark','r10ReviewMark',run.text);
              mark.dataset.diff=removed?'removed':'added';mark.title=key;
              ink.append(mark);changed.push(run.text);
            }else ink.append(document.createTextNode(run.text));
          }
          pre.replaceChildren(ink);
          // 标记仍是可复制的原值；额外文字不混入正文，供读屏者核对具体增删。
          const short=changed.slice(0,12).map(t=>t.trim()?
            (t.length>128?Array.from(t).slice(0,104).join('')+'…':t):'空白或换行');
          const more=changed.length>short.length?'（其余见正文）':'';
          const label=make('span','r12ReviewDiffReadout',key+' '+changed.length+' 处：'+short.join('；')+more);
          label.id='r12-review-'+side+'-'+i;
          pre.setAttribute('aria-describedby',label.id);
          section.append(label);
          if(changed.every(t=>!t.trim()))section.append(make('small','r12ReviewDiffWhitespace',key+'：空白或换行'));
        }
        section.append(pre);
      }
      return section;
    }
    function freshButton(ui,key) {
      const buttons=[...ui.els.diff.querySelectorAll('.hunk-tog')];
      return buttons.find(b=>b.dataset.diffIdx===key&&!b.closest('.gs-pair-source'));
    }
    function originalButton(ui,scope) {
      if(scope==='all')return ui.els.diff.querySelector('.ch-all');
      const chapter=[...ui.els.diff.querySelectorAll('.tm-aa-diff-group')].find(g=>g.dataset.group===scope);
      return chapter?.querySelector('.grp-tog')||chapter?.querySelector('.ch-ent > .hunk-tog');
    }
    function chooseSet(scope,text,entries,rejected,complete) {
      const label=make('label','r14ReviewSelect'),input=make('input','');
      const count=entries.filter(i=>!rejected.has(i)).length;
      input.type='checkbox';input.checked=count===entries.length;
      input.indeterminate=count>0&&!input.checked;input.disabled=!complete;
      input.dataset.r10Focus='section:'+scope;
      input.setAttribute('aria-label',input.checked?'取消选择'+text+'所有改动':'选择'+text+'所有改动');
      label.append(input,make('span','',text),make('small','',count+'/'+entries.length));
      input.onchange=()=>{
        const now=forTicket();if(!now)return;
        originalButton(now,scope)?.click();
        render();
      };
      return label;
    }
    function goalPreview(ui,rej) {
      const pane=surface.querySelector('.r14ReviewGoals'),goal=ui._goal,scrollGoal=global.TM.ScrollGoal;
      pane.hidden=!goal||!scrollGoal;
      if(pane.hidden)return [];
      const live=ui.adapter?.getScenario();
      const selected=[...rej].sort((a,b)=>a-b).join(',');
      let view=goalMemo;
      if(!view || view.live!==live || view.goal!==goal || view.selected!==selected){
        let checks=null;
        if(live && !ui.draft.authoringWorkbench && !ui._lastDiffs.truncated){
          try{
            // 应用仍走原生闸门。预检只读同一个合并器和目标函数，并且只拷贝验收需要的章。
            const scopes=scrollGoal.projectRoots(goal.spec);
            const project=sc=>Object.fromEntries(scopes.filter(k=>Object.hasOwn(sc,k)).map(k=>[k,sc[k]]));
            const delta=ui._lastDiffs.filter(d=>scopes.includes(String(d.path).split('.')[0]));
            const computed=agent.applySelectedDiffs(project(live),project(ui.draft),delta,d=>!rej.has(d.__idx));
            checks=scrollGoal.check(computed,goal.spec,goal.decision);
          }catch(_){ /* 实时冲突／无效路径留给正式应用检查 */ }
        }
        const missing=checks?checks.filter(c=>!c.ok).map(c=>c.label):[];
        view=goalMemo={live,goal,selected,checks,missing};
      }
      const sum=pane.querySelector('summary'),list=pane.querySelector('ul');
      const text=view.checks?'已选结果 · 验收条件 '+(view.checks.length-view.missing.length)+'/'+view.checks.length+
        (view.missing.length?' · 缺 '+view.missing.slice(0,2).join('、')+(view.missing.length>2?' 等':''):''):
        '已选结果 · 暂不能预检，应用时将重新核对';
      const stamp=JSON.stringify([text,view.checks]);
      if(pane.dataset.checks!==stamp){
        pane.dataset.checks=stamp;sum.textContent=text;
        list.replaceChildren(...(view.checks||[]).map(c=>make('li','', (c.ok?'达成：':'未达成：')+c.label)),
          make('li','r14ReviewGoalHint','仅检查作者设定的条件；不会替代一致性复核，也不会应用草稿。'));
      }
      return view.missing;
    }
    function details() {
      const values=surface.querySelector('.r10ReviewValues'),piece=parts.find(p=>p.key===selected);
      if(!piece){values.replaceChildren(make('p','','暂无可核对的项目。返回会话后可用原审阅。'));return;}
      const title=make('div','r10ReviewField');
      const heading=make('div','r15ReviewWhere');
      if(piece.context)heading.append(make('span','r15ReviewLocation',piece.context));
      heading.append(make('strong','',piece.label));
      title.append(heading);
      if(parts.length===1){
        const single=make('label','r10ReviewOne');const check=make('input','');check.type='checkbox';check.dataset.r10Focus='single:'+piece.key;
        const ui=state(),picked=piece.ds.filter(d=>!ui._diffRejected?.has(d.__idx)).length;
        check.checked=picked===piece.ds.length;check.indeterminate=picked>0&&picked<piece.ds.length;
        check.onchange=()=>{
          const now=forTicket();if(!now)return;
          freshButton(now,piece.key)?.click();
          render();surface.querySelector('.r10ReviewOne input')?.focus({preventScroll:true});
        };
        single.append(check,document.createTextNode('采纳此项'));
        title.append(single);
      }
      const original=originalRecord(state(),piece);
      if(original){
        const link=make('button','r14ReviewReveal','定位原条目');
        link.type='button';link.title='查看原条目「'+original.label+'」，保留本轮选择'+(sheet.dataset.counselFocus==='full'?'；返回卷页':'');
        link.setAttribute('aria-label',link.title);
        link.onclick=()=>{
          const now=forTicket(),target=now&&originalRecord(now,piece);
          if(target&&reveal(target.target))close(false);
          else surface.querySelector('.r10ReviewStatus').textContent='没有找到唯一可定位的原条目。选择保持不变。';
        };
        title.append(link);
      }
      if(piece.ds.some(d=>[d.before,d.after].some(v=>v&&typeof v==='object'||longText(v)))){
        const b=make('button','r10ReviewRaw',raw?'收起原值':'展开原值');b.type='button';b.setAttribute('aria-expanded',String(raw));
        b.onclick=()=>{raw=!raw;details();surface.querySelector('.r10ReviewRaw')?.focus({preventScroll:true});};
        title.append(b);
      }
      const pair=make('div','r10ReviewPair'),comparisons=piece.ds.map(describeDifference);
      const hints=[...new Set(comparisons.map(row=>row.hint).filter(Boolean))];
      pair.append(valueRows(piece,comparisons,'原稿','before'),valueRows(piece,comparisons,'拟稿','after'));
      const tech=make('details','r15ReviewTechnical');
      tech.append(make('summary','','字段详情'));
      const list=make('ul','');
      for(const d of piece.ds){const li=make('li','');li.append(make('code','',String(d.path)));list.append(li);}
      tech.append(list);
      const whole=piece.whole.map(text=>make('p','r10ReviewWarn','采纳后：'+text+'。'));
      values.replaceChildren(title,...(piece.warning?[make('p','r10ReviewWarn',piece.warning)]:[]),
        ...whole,pair,...hints.map(hint=>make('p','r12ReviewDiffNotice',hint)),tech);
      for(const button of surface.querySelectorAll('.r10ReviewInspect')){
        if(button.dataset.r10Key===selected)button.setAttribute('aria-current','true');else button.removeAttribute('aria-current');
      }
    }
    function render() {
      const ui=forTicket();if(!ui||!surface)return;
      annotate(ui.els.diff,ui);
      const issue=blocked();
      const rejected=ui._diffRejected||new Set(), total=ui._lastDiffs.length, accepted=total-rejected.size;
      const missing=goalPreview(ui,rejected), armed=!!ui._goal?.warning;
      const unknown=!!ui._goal && !goalMemo?.checks, excluded=total-accepted, effects=ui._pendingSideEffects?.length||0;
      const count=excluded?'不改未选项。':'确认后才写入案卷。';
      const nativeStatus=trimmed(ui.els.status?.textContent);
      const denied=active.attempt===[...rejected].sort((a,b)=>a-b).join(',')&&
        /冲突|已拒绝|权限|未应用|没有写入|不再有效|未确认持久化|没应用成|一致性问题/.test(nativeStatus)?nativeStatus:'';
      const status=trimmed(issue?.message||denied||armed&&(ui._goal.warning+'。再次确认只写入已选项。')||
        (missing.length?'所选结果未达成全部目标。先核对，确认部分结果后才写入。':
          accepted===0?'未选改动，不会写入。':unknown?'无法预先核对目标，确认时仍由原审改程序检查。':count));
      const counts=surface.querySelector('.r10ReviewCount');counts.textContent='已选 '+accepted+' / '+total+' 处';
      const action=surface.querySelector('.r10ReviewApply');action.disabled=!!issue||accepted<1||!!ui.els.apply?.disabled;
      action.textContent=accepted<1?'未选改动':armed?'仍要应用 '+accepted+' 处':missing.length?'复核所选改动':
        excluded?'仅应用 '+accepted+' 处':trimmed(ui.els.apply?.textContent)||('应用 '+accepted+' 处');
      const outcome=surface.querySelector('.r10ReviewStatus');
      const fullStatus=status+(effects?' 另有 '+effects+' 项记忆／技能随本次应用提交。':'');
      let display=fullStatus;
      const repair=surface.querySelector('.r14ReviewRepair');
      repair.hidden=issue?.index==null;
      if(!repair.hidden)repair.textContent='补选'+issue.name;
      const view=rows(ui),covered=new Set(view.flatMap(p=>p.ds.map(d=>d.__idx)));
      const complete=covered.size===total;
      if(!complete){
        // 新增原生行类型或结果被筛选时，不把没有展示的项悄悄提交。
        action.disabled=true;
        display='有改动未能列出。收起后请展开权限与设置，在原国师回执中核对。';
      }
      if(outcome.textContent!==display)outcome.textContent=display;
      const signature=JSON.stringify([view.map(p=>p.key),[...rejected].sort(),complete]);
      const old=parts;parts=view;
      surface.toggleAttribute('data-single-change',parts.length===1);
      if(!parts.some(p=>p.key===selected)){selected=parts[0]?.key||'';raw=false;}
      if(lastKey!==signature||!old.length) {
        lastKey=signature;
        const nav=surface.querySelector('.r10ReviewIndex'),y=nav.scrollTop,focused=root.activeElement?.dataset.r10Focus;
        const body=document.createDocumentFragment();let last='';
        if(parts.length>1)body.append(chooseSet('all','全卷',ui._lastDiffs.map(d=>d.__idx),rejected,complete));
        const sections=new Map();
        for(const p of parts){
          if(!sections.has(p.bucketKey))sections.set(p.bucketKey,[]);
          sections.get(p.bucketKey).push(...p.ds.map(d=>d.__idx));
        }
        for(const piece of parts) {
          if(piece.bucketKey!==last){
            last=piece.bucketKey;
            const head=make('h4','');
            head.append(chooseSet(last,piece.bucket,[...new Set(sections.get(last))],rejected,complete));
            body.append(head);
          }
          const row=make('div','r10ReviewItem');
          const check=make('input','');check.type='checkbox';check.dataset.r10Focus='check:'+piece.key;
          check.setAttribute('aria-label','采纳 '+piece.label);
          const n=piece.ds.filter(d=>!rejected.has(d.__idx)).length;
          check.checked=n===piece.ds.length;check.indeterminate=n>0&&n<piece.ds.length;
          check.onchange=()=>{
            const now=forTicket();if(!now)return;
            const b=freshButton(now,piece.key);
            selected=piece.key;raw=false;
            if(b)b.click();
            else {lastKey='';}
            render();
          };
          const inspect=make('button','r10ReviewInspect',piece.label);
          inspect.type='button';inspect.dataset.r10Key=piece.key;inspect.dataset.r10Focus='item:'+piece.key;
          if(piece.whole.length){
            const effect=piece.whole.join('；');
            inspect.title=effect;
            inspect.setAttribute('aria-label',piece.label+'：'+effect);
          }
          inspect.onclick=()=>{selected=piece.key;raw=false;details();surface.querySelector('.r15ReviewCanvas').scrollTop=0;};
          row.append(check,inspect);body.append(row);
        }
        nav.replaceChildren(body);nav.scrollTop=y;
        const again=focused&&[...nav.querySelectorAll('[data-r10-focus]')].find(e=>e.dataset.r10Focus===focused);
        again?.focus({preventScroll:true});
        details();
      }
    }
    function schedule(){if(!updateQueued){updateQueued=true;requestAnimationFrame(()=>{updateQueued=false;render();});}}
    function updateEntry(ui) {
      if(!entry)return;
      const total=ui?._lastDiffs?.length||0, open=!!active;
      const label=open?'定位审改台':'审阅改动 · '+total+' 处';
      if(entry.textContent!==label)entry.textContent=label;
      entry.title=open?'移到已经打开的原稿与拟稿':'查看尚未写入案卷的改动';
      entry.setAttribute('aria-expanded',String(open));
    }
    function sync(candidate) {
      const ui=state(),reply=ui?._reply,panel=getPanel();
      if (!candidate || !valid(ui,reply)) {
        if(active)close(true);
        if(shown)shown.removeAttribute('data-r10-reviewable');
        entry?.remove();shown=entry=null;
        delete sheet.dataset.r14ReviewReady;
        panel?.removeAttribute('data-r14-review-ready');panel?.removeAttribute('data-r10-tray-fallback');return;
      }
      if(shown!==reply){
        close(false);if(shown)shown.removeAttribute('data-r10-reviewable');
        entry?.remove();shown=reply;
        entry=make('button','r10ReviewEntry');entry.type='button';entry.setAttribute('aria-controls','r10-review');
        entry.setAttribute('aria-expanded','false');entry.onclick=()=>start(entry);
        // 唯一审阅入口固定在会话滚动区之外。日志跟随、输入失焦、长回复不会移动鼠标目标。
        ui.els.body.after(entry);
      }
      sheet.dataset.r14ReviewReady='';panel?.setAttribute('data-r14-review-ready','');
      updateEntry(ui);
      shown.setAttribute('data-r10-reviewable','');
      if(active)schedule();
    }
    return {sync,close,place,isOpen:()=>!!active,owns:event=>!!active&&event.composedPath?.().includes(surface)};
  }
  global.TM.ScrollAgentReview={validate,check,annotate,contents,release,tray,compareText,structuralOperation};
})(window);
