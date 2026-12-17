// 展笺：只管理一次独立输入。应用前不碰正文、自动草稿、待采纳拟文或历史栈。
(function (global) {
  'use strict';
  const doc = global.TM.ScrollDocument;
  const opposite = {opening:'openingText', openingText:'opening'};
  const otherTitle = path => path==='opening' ? '开场白' : '旧版开场';
  const string = v => typeof v==='string';
  function tally(text) {
    let count=0;
    for (const ch of text) if (!/\s/u.test(ch)) count++;
    return count.toLocaleString('zh-CN')+' 字';
  }

  const caret = input => [input.selectionStart,input.selectionEnd,input.selectionDirection];
  function setCaret(input,range) {
    if (range) input.setSelectionRange(...range);
    else input.setSelectionRange(0,0);
  }
  // 仅在进出长稿时测量光标所在的视觉行。用相同字号、实际内容宽度和折行规则，
  // 不能用换行符数量估计：汉字自动折行，长段可能在一行代码里有几十个视觉行。
  function revealCaret(input, viewport=null) {
    if (input.scrollHeight<=input.clientHeight && (!viewport || viewport.scrollHeight<=viewport.clientHeight)) return;
    const style=global.getComputedStyle(input), d=input.ownerDocument;
    const mirror=d.createElement('div'), at=input.selectionDirection==='backward'?input.selectionStart:input.selectionEnd;
    Object.assign(mirror.style,{position:'fixed',inset:'0 auto auto 0',visibility:'hidden',pointerEvents:'none',
      boxSizing:'border-box',width:input.clientWidth+'px'});
    for (const key of ['fontSize','fontFamily','fontWeight','fontStyle','fontStretch','lineHeight','letterSpacing','wordSpacing','direction','textAlign','textIndent','textTransform',
      'whiteSpace','wordBreak','overflowWrap','tabSize','padding']) mirror.style[key]=style[key];
    const rest=d.createElement('span');
    rest.textContent=input.value.slice(at)||'\u200b';
    mirror.append(d.createTextNode(input.value.slice(0,at)),rest);
    input.parentElement.append(mirror);
    const top=mirror.getBoundingClientRect().top, line=rest.getClientRects()[0];
    mirror.remove();
    if (!line) return;
    const y=line.top-top, h=parseFloat(style.lineHeight)||line.height;
    if (y<input.scrollTop || y+h>input.scrollTop+input.clientHeight)
      input.scrollTop=Math.max(0,y-input.clientHeight*.35);
    if (viewport) {
      const edge=viewport.getBoundingClientRect(), y0=input.getBoundingClientRect().top+input.clientTop+y-input.scrollTop;
      if (y0<edge.top+10 || y0+h>edge.bottom-10)
        viewport.scrollTop+=y0-edge.top-viewport.clientHeight*.35;
    }
  }

  function create({$, btn, E, dialog, close, restore, val, save, toast}) {
    let draft;
    const field=()=>$('#writeBody');
    const paired=()=>!!$('#writeBoth')?.checked;
    const changed=()=>!!(draft && field() && field().value!==draft.start);
    const current=()=>changed()?field().value:draft.original;
    const dirty=()=>!!draft && (changed() || paired() && current()!==draft.second);
    function open(path,label,name,origin=null) {
      const original=val(path);
      if (original!==undefined && !string(original)) throw Error('此处不是文字格，请在专业表单中核对。');
      const partner=Object.hasOwn(opposite,path) ? opposite[path] : null;
      const second=partner && val(partner);
      const mirror=string(second) && string(original);
      const title=otherTitle(partner);
      const alternate=mirror ? '<label class="writeTogether"><input type="checkbox" id="writeBoth">'+
        '也将「'+title+'」改为此稿</label>':'';
      const other=mirror && second!==original ? btn('writeCompare',origin?'对照'+title:'另版','','inkBtn','aria-pressed="false" title="对照'+title+'"') : '';
      draft={path,label,original:original??'',second,partner,origin,lease:doc.adapter.captureLease()};
      const help=origin ? '写回只修改案卷，不会发送给国师。' : '';
      const shortcut=/Mac|iPhone|iPad/.test(global.navigator?.platform||'')?'⌘':'Ctrl';
      const guides=shortcut+'+Enter 写回 · '+shortcut+'+S 写回并保存';
      dialog('展笺 · '+label,
        '<div class="writeMeta"><b title="'+E(name)+'">'+E(name)+'</b><div class="compareBtns">'+
        btn('writeOriginal','对照原稿','','inkBtn','aria-pressed="false"')+other+'</div></div>'+
        '<div class="writingArea"><div id="writeReference" hidden><small></small><p tabindex="0"></p></div>'+
        '<textarea autofocus id="writeBody" aria-label="'+E(label)+' · 展笺" aria-describedby="writeStatus writeHelp" '+
        'spellcheck="false" placeholder="从这里起笔…"></textarea></div>'+
        '<div id="writeMetaBar"><span id="writeStatus" aria-live="polite"></span>'+alternate+'</div>'+
        '<div id="writeFinish"><small id="writeHelp">'+(help?'<span>'+help+'</span>':'')+E(guides)+'</small>'+
        btn('close','返回','','inkBtn')+btn('writeApply','写回正文','brush','vermilion')+'</div>'+
        '<div id="writeLeave" hidden><b>本次修改还没有写回</b>'+btn('writeResume','继续写','','inkBtn')+
        btn('writeDiscard','放弃修改','','inkBtn danger')+'</div>','writeDialog'+(origin?' writeManuscript':''));
      field().value=draft.original;
      // textarea 会把 CRLF 读成 LF。未动笔时始终取回原字符串，不重写换行。
      draft.start=field().value;
      field().scrollTop=0;
      setCaret(field(),origin?.range);
      if (origin) revealCaret(field());
      refresh();
    }
    function refresh() {
      if (!draft || !field()) return;
      const message=$('#modal .message');
      if (message && !message.hidden) message.textContent='';
      const other=paired() && current()!==draft.second;
      const count=tally(field().value);
      $('#writeStatus').textContent=count+' · '+(other?'将写回两处':changed()?'尚未写回':'未改动');
      $('#writeStatus').dataset.edited=dirty()?'true':'false';
      $('#writeFinish [data-act="writeApply"]').disabled=!dirty();
    }
    function compare(secondary) {
      const box=$('#writeReference');
      const name=secondary?'writeCompare':'writeOriginal';
      const show=box.hidden || box.dataset.mode!==name;
      box.hidden=!show;box.dataset.mode=name;
      for (const el of $('#modal').querySelectorAll('.compareBtns button'))
        el.setAttribute('aria-pressed',String(show && el.dataset.act===name));
      if (show) {
        const text=secondary ? draft.second : draft.original;
        box.querySelector('small').textContent=(secondary ? otherTitle(draft.partner) : '原稿')+' · '+tally(text)+' · 只读';
        box.querySelector('p').textContent=text||'未填写';
        box.querySelector('p').scrollTop=0;
      }
    }
    function resume() {
      $('#writeLeave').hidden=true;$('#writeFinish').hidden=false;
      $('#writeMetaBar').hidden=false;
      $('#writeBody').readOnly=false;
      field().focus();
    }
    function leave() {
      if (!draft) return;
      if (!dirty()) return discard();
      if (!$('#writeLeave').hidden) return resume();
      $('#writeLeave').hidden=false;$('#writeFinish').hidden=true;
      $('#writeMetaBar').hidden=true;
      $('#writeBody').readOnly=true;
      $('#writeLeave [data-act="writeResume"]').focus();
    }
    function discard() {
      const {path,origin}=draft;
      close();restore(path,false,origin);
    }
    function apply(saveAfter=false) {
      if (!draft || !$('#writeLeave').hidden) return;
      const {path,label,partner,original,second,lease,origin}=draft;
      doc.requireCurrent(lease);
      if ((val(path)??'')!==original || paired() && val(partner)!==second)
        throw Error('原格已变化。本次文字尚未写回，请先复制留存，再核对原稿。');
      const value=current(), update=changed(), both=paired() && value!==second;
      const range=origin?caret(field()):null;
      if (both && !value.trim()) throw Error('不能同时清空两份开场。请取消同步，分别核对。');
      if (both && update) doc.commitOpening(value,lease);
      else if (both || update) doc.commit(doc.prepare(both ? partner : path,value),
        both ? '同步开场' : label);
      close();
      restore(path,update || both,origin,range);
      if (saveAfter) return save(false);
      if (both || update) toast((both ? '两份开场已一致' : '已写回'+label)+'，可撤销。');
    }
    function command(cmd) {
      if (!draft) return false;
      switch(cmd) {
        case 'writeApply': apply();break;
        case 'writeSave': return apply(true) || true;
        case 'writeCompare': compare(true);break;
        case 'writeOriginal': compare(false);break;
        case 'writeResume': resume();break;
        case 'writeDiscard': discard();break;
        case 'close': leave();break;
      }
      return true;
    }
    return {open,refresh,dirty,command,leave,active:()=>!!draft,clear(){draft=null;}};
  }

  function layProse(prose,text,lineStart=true) {
    const sheet=prose.ownerDocument.createDocumentFragment();
    // 只识别作者已写在段首的【节题】。保留括号、换行与全部文字，
    // 页首如果是上段续文，不把正文中间的括号误做节题。
    for(const line of text.split(/(?<=\n)/u)) {
      const passage=prose.ownerDocument.createElement('span');
      passage.className='readPassage';
      const heading=lineStart && /^([ \t\u3000]*)(【[^【】\r\n]{1,16}】)/u.exec(line);
      if(heading) {
        const label=prose.ownerDocument.createElement('strong');
        label.className='readRubric';label.textContent=heading[2];
        passage.classList.add('readRubricLine');
        passage.append(heading[1],label,line.slice(heading[0].length));
      } else passage.textContent=line;
      sheet.append(passage);
      lineStart=line.endsWith('\n');
    }
    prose.replaceChildren(sheet);
  }

  // 旧试读只显示 3600 字。现在只挂载眼前一页，分页点是原字符串偏移，绝不影响正文。
  function pageEnds(text) {
    const cuts=[0], target=960;
    let at=0;
    while (at+target<text.length) {
      let end=at+target;
      // 优先完整段落，再找句号。无标点的长文也必须前进。
      const min=at+Math.floor(target*.62);
      let stop=-1;
      for (let i=end-1;i>=min;i--) {
        const ch=text[i];
        if (ch==='\n') {stop=i+1;break;}
        if (stop===-1 && '。！？；.!?;'.includes(ch)) {
          stop=i+1;
          while(stop<end+16 && stop<text.length && '”’》」』）】'.includes(text[stop]))stop++;
        }
      }
      if (stop>at) end=stop;
      if (text[end-1]==='\r' && text[end]==='\n') end++;
      // 不劈开汉字扩展区/emoji 的 UTF-16 代理对或附着在前字的变体选择符。
      if (/[\uD800-\uDBFF]/.test(text[end-1]) && /[\uDC00-\uDFFF]/.test(text[end])) end++;
      while(end<at+target+24 && end<text.length && /[\u0300-\u036f\ufe00-\ufe0f]/.test(text[end]))end++;
      cuts.push(end);at=end;
    }
    if(at!==text.length || cuts.length===1)cuts.push(text.length);
    return cuts;
  }

  function reader({$,btn,E,dialog,field,write}) {
    let page;
    const sources={opening:'开场白',openingText:'旧版开场',background:'时代背景',overview:'剧本概述'};
    function turn(n,focus=false) {
      if (!page) return;
      const {paths,pos,cuts}=page;
      const path=paths[pos],text=field(path);
      if (typeof text!=='string' || n<0 || n>=cuts.length-1) return;
      page.index=n;
      const story=$('#readArea');
      layProse($('#readProse'),text.slice(cuts[n],cuts[n+1]),cuts[n]===0 || text[cuts[n]-1]==='\n');
      $('#readProgress').textContent=(n+1)+' / '+(cuts.length-1);
      $('#readProgress').setAttribute('aria-label','第 '+(n+1)+' 页，共 '+(cuts.length-1)+' 页');
      $('#readPageTools').hidden=cuts.length<=2;
      $('#modal [data-act="readPrev"]').disabled=n===0;
      $('#modal [data-act="readNext"]').disabled=n===cuts.length-2;
      $('.readCover').hidden=n>0;
      $('.readData').hidden=n>0;
      const mismatch=$('#readMismatch');
      if (mismatch) mismatch.hidden=n!==0 || !['opening','openingText'].includes(path);
      $('#readLast').hidden=n!==cuts.length-2;
      story.scrollTop=0;
      if (focus) story.focus({preventScroll:true});
    }
    function select(pos,focus=false) {
      if (!page?.paths[pos]) return;
      const key=page.paths[pos];
      page.pos=pos;
      page.cuts=page.cache[pos] || (page.cache[pos]=pageEnds(field(key)));
      for (const el of $('#modal').querySelectorAll('[data-act^="readSource:"]')) {
        const selected=el.dataset.act==='readSource:'+pos;
        el.setAttribute('aria-pressed',String(selected));
        if (selected && focus) el.scrollIntoView({inline:'nearest',block:'nearest'});
      }
      $('#readSection').textContent=sources[key];
      $('#readEdit').hidden=!field(key);
      $('#readEdit').setAttribute('aria-label','展笺编辑'+sources[key]);
      turn(0);
    }
    function open(header) {
      const first=field('opening'),second=field('openingText');
      const conflict=string(first)&&string(second)&&first!==second;
      const paths=Object.keys(sources).filter(key=>
        string(field(key)) && !!field(key).trim() && !(key==='openingText' && first===second));
      const tab=paths.length>1 ?
        '<nav class="readSources" aria-label="试读文稿">'+paths.map((path,i)=>btn('readSource:'+i,sources[path],'','','aria-pressed="'+(i===0)+'"')).join('')+'</nav>':'';
      const notice=conflict ? '<p id="readMismatch" class="issue">本卷两份开场不同'+
        (!first.trim()?'，开场白为空。':!second.trim()?'，旧版开场为空。':'，可切换对读。')+'</p>' : '';
      const text=paths.length ? '<div class="readHeading"><h3 class="readLabel" id="readSection"></h3>'+
        btn('readEdit','展笺','brush','writeLaunch','id="readEdit"')+'</div><p id="readProse" class="readText"></p>' :
        '<div class="readEmpty">尚无开篇文字。回到「编辑开场」开始撰写。</div>';
      dialog('开篇试读',tab+'<article id="readArea" tabindex="0" aria-label="试读正文">'+header+notice+text+
        '<p id="readLast" class="note">按当前正文试读，不是正式开局。未采纳的拟稿不进入正文。</p></article>'+
        '<nav id="readPageTools" hidden aria-label="翻页">'+btn('readPrev','上一页','','inkBtn','title="上一页 · ←"')+
        '<output id="readProgress" aria-live="polite"></output>'+btn('readNext','下一页','','inkBtn','title="下一页 · →"')+
        '</nav><div class="actions">'+btn('writeOpening','编辑开场','brush','inkBtn')+btn('changes','查看改动','inspect','inkBtn')+
        btn('export','导出剧本','out','vermilion')+'</div>','readDialog');
      page={paths,cache:[],pos:0,index:0,lease:doc.adapter.captureLease()};
      if (paths.length) {
        $('#modal .modalTitle .mini').insertAdjacentHTML('beforebegin','<div class="readMode"><div id="readSizes" hidden>'+
          btn('readSmaller','字−','','','aria-label="缩小字号"')+btn('readLarger','字＋','','','aria-label="放大字号"')+'</div>'+
          btn('readFocus','专注','','','id="readFocus" aria-label="专注阅读" aria-pressed="false"')+'</div>');
        page.size=Math.round(parseFloat(getComputedStyle($('#readProse')).fontSize));
        select(0);
      }
      $('#readArea').focus({preventScroll:true});
    }
    function focusMode(on) {
      const modal=$('#modal'),paper=$('#readArea');
      if (!paper || !page?.paths.length) return;
      if (on) page.savedScroll={offset:paper.scrollTop,index:page.index};
      modal.classList.toggle('readFocus',on);
      $('#readFocus').textContent=on?'常规':'专注';
      $('#readFocus').setAttribute('aria-pressed',String(on));
      $('#readFocus').setAttribute('aria-label',on?'退出专注阅读':'专注阅读');
      $('#readSizes').hidden=!on;
      const shift=page.savedScroll?.index===page.index?page.savedScroll.offset:0;
      paper.scrollTop=on?0:shift;
      paper.focus({preventScroll:true});
    }
    function scale(delta) {
      const paper=$('#readArea');
      const at=paper.scrollTop/Math.max(1,paper.scrollHeight-paper.clientHeight);
      page.size=Math.min(26,Math.max(16,page.size+delta));
      $('#readProse').style.fontSize=page.size+'px';
      $('#readSizes [data-act="readSmaller"]').disabled=page.size<=16;
      $('#readSizes [data-act="readLarger"]').disabled=page.size>=26;
      paper.scrollTop=at*Math.max(0,paper.scrollHeight-paper.clientHeight);
    }
    function command(cmd,index) {
      if (!page || !$('#readArea')) return;
      doc.requireCurrent(page.lease);
      if (cmd==='readFocus') return focusMode(!$('#modal').classList.contains('readFocus'));
      if (cmd==='readLarger' || cmd==='readSmaller') return scale(cmd==='readLarger'?2:-2);
      if (cmd==='readSource') return select(index,true);
      if (cmd==='readPrev') return turn(page.index-1,true);
      if (cmd==='readNext') return turn(page.index+1,true);
      if (cmd==='readEdit') {
        const path=page.paths[page.pos];
        if (path) write(path,sources[path]);
      }
    }
    function keydown(e) {
      if (!page || !$('#readArea') || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return false;
      if (e.key==='Escape' && $('#modal').classList.contains('readFocus')) {
        e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) focusMode(false);return true;
      }
      if (page.cuts?.length<=2) return false;
      if (!page.cuts || !['ArrowLeft','ArrowRight'].includes(e.key)) return false;
      e.preventDefault();e.stopImmediatePropagation();
      command(e.key==='ArrowLeft'?'readPrev':'readNext');return true;
    }
    return {open,command,keydown,clear(){page=null;}};
  }
  global.TM.ScrollWriting={create,tally,reader,pageEnds,layProse,caret,setCaret,revealCaret};
})(window);
