// 复用新界面「寻人」的检索、所属筛选、姓名与副行。选择暂存在弹卷，不把搜索词写作正文。
(function (global) {
  'use strict';
  const links = global.TM.ScrollLinks, doc = global.TM.ScrollDocument;
  function picker({$, $$, btn, icon, E, face, dialog, sc, confirm, inspect}) {
    let session = null;
    const str = v => v == null ? '' : String(v);
    const pageSize = 50;
    function field(link, label, index, primary=false) {
      if (!link || link.suggest && !link.table.rows.length) return '';
      const attrs = 'aria-haspopup="dialog" data-ref-path="' + E(link.path) + '" ';
      const action = 'link:' + index;
      if (link.suggest && !primary) {
        const note = '从' + link.label + '中选取' + label;
        return btn(action, '选' + link.label, '', 'linkSuggest',attrs+'aria-label="'+E(note)+'" title="'+E(note)+'"');
      }
      const found = link.multi ? links.listEntries(link) : [links.lookup(link)];
      const captions = found.map(e => e.warning ? str(e.raw ?? link.raw ?? e.value) || str(e.value) : e.row?.title).filter(Boolean);
      const count = found.filter(e => e.warning).length;
      const caption = captions.length ? captions.slice(0,3).join('、') +
        (captions.length > 3 ? '等 ' + captions.length + ' 项' : '') : '选择' + link.label;
      const note = count ? link.multi ? count+' 项旧值待核对' : found[0].warning : '';
      const hint = label+'：'+caption+(note?' · '+note:'')+'，从'+link.label+'中选择';
      return btn(action,'<span>'+E(caption)+'</span>'+icon('down'),'',
        'linkPick' + (!captions.length ? ' empty':'') + (note ? ' orphan':''),attrs+(primary?'id="primary-'+index+'" ':'')+'title="'+E(hint)+'" aria-label="'+E(hint)+'"') +
        (note ? '<small class="orphanNote">'+E(note)+' · 已保留</small>':'');
    }
    function canMap(link) {
      if (link.kind!=='region' || link.multi || !global.TM.ScrollMap) return false;
      // 仅显示原卷含轮廓的地块；不为旧式文字地点制造虚拟坐标。
      return link.table.rows.some(({source:v})=>v.polygon?.length || v.geometry?.coordinates?.length);
    }
    function openMap() {
      const s=session, atlas=global.TM.ScrollMap;
      if (!canMap(s.link) || s.map) return;
      const view=atlas.open(), source=sc()[view.field].regions;
      // 目录会跳过无名且无编号的条目。按原始对象配对，不拿图中位置当外键。
      const bySource=new Map(s.link.table.rows.map(row=>[row.source,row]));
      const paths=view.rows.map((shape,i)=>{
        if (!shape.path) return '';
        const row=bySource.get(source[i]), problem=row ? links.unavailable(s.link,row) : '原卷缺少名称和编号';
        return '<path d="'+shape.path+'" fill="'+shape.color+'" '+
          (row?'data-act="linkPoint:'+row.index+'" ':'')+(problem?'class="unbound" ':'')+
          '><title>'+E([row?.title,row?.id,shape.owner,shape.terrain,problem].filter(v=>str(v)).join(' · '))+'</title></path>';
      }).join('');
      if (!paths) throw Error('没有可显示的地块轮廓，请用列表选择。');
      const slot=$('#linkAtlas');
      slot.innerHTML='<div class="placeIntro">'+btn('linkList','回列表','','inkBtn')+
        '<span>点图选地块，确认后才写入</span></div><div class="atlasPanel">'+
        '<svg class="atlas" viewBox="'+view.viewBox+'" role="img" tabindex="0" aria-label="全图选地块。加减号缩放，方向键平移，回车定位，Home 全图，Esc 返回列表。" fill-rule="evenodd">'+
        paths+'</svg></div><div class="atlasTools" role="group" aria-label="图选视野">'+
        btn('linkMinus','−','','inkBtn','aria-label="缩小地图"')+
        '<output id="linkScale" aria-label="缩放比例">100%</output>'+
        btn('linkPlus','＋','','inkBtn','aria-label="放大地图"')+
        btn('linkLocate','定位','pin','inkBtn','title="定位所选地块"')+btn('linkResetView','全图','','inkBtn')+'</div>';
      $('#modal').classList.add('placeMode');slot.hidden=false;
      const svg=$('#linkAtlas svg.atlas');
      s.map={svg,frame:atlas.viewport(svg,view,$('#linkScale'),'link')};
      $('#modal .message').textContent='';
      mark();
      svg.focus({preventScroll:true});
    }
    function mark() {
      const s=session, chart=s.map;
      if (!chart) return;
      chart.svg.querySelector('.marked')?.classList.remove('marked');
      const index=s.picked[0]?.row?.index;
      const target=index==null ? null : chart.svg.querySelector('[data-act="linkPoint:'+index+'"]');
      target?.classList.add('marked');
      chart.frame.describe();
      $('#linkAtlas [data-act="linkLocate"]').disabled=!target;
    }
    function leaveMap() {
      const slot=$('#linkAtlas');
      if (!slot || !session?.map) return;
      slot.hidden=true;slot.replaceChildren();session.map=null;
      $('#modal .message').textContent='';
      $('#modal').classList.remove('placeMode');
      $('#modal [data-act="linkMap"]')?.focus({preventScroll:true});
    }
    function open(link, label, onSelect) {
      if (!link) throw Error('当前字段已改变，请重新打开。');
      if (link.lock) throw Error(link.lock);
      const picked = link.multi ? links.listEntries(link) : [links.lookup(link)].filter(v=>!v.empty);
      const facs = [...new Set(link.table.rows.map(v=>v.faction).filter(Boolean))];
      const filter = facs.length > 1 ? '<select id="linkScope" aria-label="按所属势力筛选"><option value="">全部势力</option>' +
        facs.map((x,i)=>'<option value="'+i+'">'+E(x)+'</option>').join('')+'</select>' : '';
      session = {link, label, picked, facs, onSelect, query:'', scope:'', limit:pageSize, touched:false, lease:doc.adapter.captureLease()};
      if (!link.multi && !onSelect && picked[0]?.row && !picked[0].warning && inspect) {
        session.target=links.destination(sc(),link,picked[0].row);
      }
      const search = link.kind === 'person' ? (global.innerWidth<420 ? '姓名或官职' : '姓名、表字、官职、编号') : '名称或编号';
      const geographic=canMap(link);
      const create=global.TM.ScrollEnroll;
      session.addPath=!onSelect && create?.quickPath(sc(),link);
      session.origin=create?.origin(sc(),link);
      dialog(label + ' · 选' + link.label + (link.multi?'（多选）':''), '<div class="linkTools"><label class="finder">'+icon('search')+
        '<input type="search" autofocus autocomplete="off" id="linkSearch" aria-label="检索'+link.label+'" aria-controls="linkRows" placeholder="'+search+'"></label>'+
        filter+(session.addPath?btn('linkNew','补录'+link.label,'plus','inkBtn linkNew'):'')+'</div><div class="linkMeta'+(geographic?' geoTools':'')+'"><span id="linkCount" role="status"></span><span>' +
        (link.legacy ? link.flagged ? '选后复核主角标记' : '选后复核开局身份' : link.roster ? '同步人物与党派名册' : link.qualified ? '按官署 / 官名保存' :
        link.place && link.suggest ? '同步原有地点绑定' : link.suggest ? '取用名称，原文也可手填' :
        link.multi ? (link.storedId ? '按编号及点选顺序保存' : '按点选顺序保留名单') :
        link.idOnly ? '按编号保存' : link.ids.length ? '名称与编号一并保存' : link.storedId ? '按编号保存' : '按原卷名称保存') +
        '</span>'+(geographic ? btn('linkMap','图选','map','inkBtn','title="在全图点选地块" aria-controls="linkAtlas"') : '')+'</div>' +
        (geographic ? '<section id="linkAtlas" hidden aria-label="点图选取"></section>' : '')+'<div id="linkRows" role="group" aria-label="可选'+link.label+'"></div>'+
        '<div id="linkQuick" hidden></div><div id="linkChosen" aria-live="polite"></div><div class="linkActions">'+
        (!link.suggest && !link.required ? btn('linkClear','清空','','inkBtn') : '')+btn('close','取消','','inkBtn')+
        btn('linkApply','确认选择','check','vermilion','disabled')+'</div>', 'linkDialog');
      renderRows(true);
      renderChosen();
    }
    function showQuick(s,open) {
      if (!s.addPath) return;
      s.quick=open;
      const box=$('#linkQuick');
      $('#modal').classList.toggle('linkAdding',open);
      $('#modal .message').replaceChildren();
      box.hidden=!open;
      if (!open) {box.replaceChildren();$('#linkSearch').focus();return;}
      const label=s.link.label, person=s.link.kind==='person';
      box.innerHTML='<div class="enrollTitle"><h3>补录'+label+'</h3>'+btn('linkBack','从名册选取','back','inkBtn')+'</div>'+
        '<p>加入'+(person?'人物簿':'势力谱')+'并选作「'+E(s.label)+'」。确认前不会建档，之后可一并撤销。</p>'+
        '<label class="field">'+(person?'新人物姓名':'新势力名')+'<input id="quickName" autocomplete="off" maxlength="90" value="'+E(s.query.trim().slice(0,90))+'"></label>'+
        (s.origin?'<label class="enrollAffiliation"><input id="quickAlso" type="checkbox">同时登记此人所属势力为「'+E(s.origin.name)+'」</label>':'')+
        '<div class="actions">'+btn('close','取消','','inkBtn')+btn('linkCreate','补录并选用','check','vermilion')+'</div>';
      $('#quickName').focus();
    }
    function selected(index) {
      return session.picked.findIndex(item=>item.row?.index === index);
    }
    function renderRows(reset) {
      const s=session, area = $('#linkRows'), scroll = reset ? 0 : area.scrollTop;
      const tokens = s.query.toLowerCase().trim().split(/\s+/).filter(Boolean);
      const rows = s.link.table.rows.filter(row => (!s.scope || row.faction === s.scope) &&
        tokens.every(q=>row.search.includes(q)));
      const preferred=s.origin?.name;
      if (preferred || tokens.length) {
        const rank=r=>(r.name===s.query.trim()?8:0)+(preferred&&r.faction===preferred?4:0)+(r.source.alive===false?0:1);
        rows.sort((a,b)=>rank(b)-rank(a));
      }
      $('#linkCount').textContent = rows.length+' / '+s.link.table.rows.length+' 项'+
        (preferred && !s.scope && rows.some(row=>row.faction===preferred)?' · 同势力优先':'');
      area.innerHTML = rows.slice(0,s.limit).map(row => {
        const chosen = selected(row.index)>=0, reason = links.unavailable(s.link,row);
        const duplicate=s.link.table.byName.get(row.name)?.length>1;
        const sub = [row.detail, duplicate||!row.name?str(row.id):''].filter(Boolean).join('  ·  ');
        const description=s.link.kind==='trait' || s.link.kind==='system' ? str(row.source.desc || row.source.description || '').slice(0,80) : '';
        return btn('linkPick:'+row.index, (s.link.kind==='person'?face(row):'') +
          '<span class="linkText"><b>'+E(row.title)+'</b>' + (sub ? '<small>'+E(sub)+'</small>':'') +
          (description ? '<small>'+E(description)+'</small>' : '')+
          (reason ? '<small class="orphanNote">'+E(reason)+'</small>':'') + '</span>' +
          (chosen ? icon('check') : '<i class="pickMark" aria-hidden="true"></i>'),'', 'linkRow'+(chosen?' sel':''),
          'data-index="'+row.index+'" aria-pressed="'+chosen+'" '+(reason?'disabled':''));
      }).join('') + (rows.length>s.limit ? btn('linkMore','继续显示（余 '+(rows.length-s.limit)+' 项）','down','linkMore') : '') ||
        '<div class="linkBlank">'+(s.link.table.rows.length ? '没有符合条件的'+s.link.label+'。'+btn('linkReset','清除筛选','','inkBtn') :
        '卷中暂无'+s.link.label+'。'+(s.addPath?'':'请先在相应章目添加。'))+
        (s.addPath?btn('linkNew','补录'+s.link.label,'plus','inkBtn'):'')+'</div>';
      area.scrollTop = scroll;
    }
    function renderChosen() {
      const s = session;
      const chips = s.picked.map((item,i) => {
        const raw = item.original ? item.raw : s.link.raw;
        const caption = item.warning ? str(raw) || str(item.value) : item.row?.title;
        const info = item.warning ? [s.link.suggest && item.warning==='原值未匹配' ? '原文保留' : item.warning,
          !s.link.multi && s.link.oldIds.length && str(raw)!==str(item.value) ? '原编号 '+item.value : ''].filter(Boolean).join(' · ') :
          item.row ? str(s.link.qualified ? item.row.qualified : item.row.id) : '';
        const summary = E(caption || '空项') + (info ? ' <small>'+E(info)+'</small>':'');
        return s.link.multi ? btn('linkRemove:'+i,summary+icon('close'),'','linkChip'+(item.warning?' orphan':''),
          'aria-label="移除 '+E(caption)+'"') : '<span class="linkCurrent">'+summary+'</span>';
      }).join('');
      $('#linkChosen').innerHTML = '<b>'+(s.touched?'待写':'现有')+(s.link.multi?' '+s.picked.length+' 项':'')+'</b>'+
        (chips || '<span>'+(s.touched ? '留空' : '尚未选择')+'</span>') +
        (s.target && !s.touched ? btn('linkInspect','查看档案','','linkInspect','title="转到原条目，可从下方返回"') : '');
      const clear = $('#modal [data-act="linkClear"]');
      if (clear) clear.disabled = !s.picked.length;
      $('#modal [data-act="linkApply"]').disabled = !s.touched;
    }
    function search(control) {
      if (!session) return;
      if (control.id === 'linkSearch') session.query = control.value;
      else if (control.id === 'linkScope') session.scope = control.value === '' ? '' : session.facs[+control.value];
      else return;
      session.limit=pageSize;
      renderRows(true);
    }
    function action(cmd,index) {
      const s=session;
      if (!s) return;
      doc.requireCurrent(s.lease);
      if (cmd==='linkNew') return showQuick(s,true);
      if (cmd==='linkBack') return showQuick(s,false);
      if (cmd==='linkCreate' && s.quick) {
        const {edits,extra}=global.TM.ScrollEnroll.createForExisting(sc(),s.link,$('#quickName').value,!!$('#quickAlso')?.checked);
        return confirm(edits,s.label,s.lease,s.link.path,false,extra);
      }
      if (s.quick) return;
      if (cmd==='linkMap') return openMap();
      if (cmd==='linkList') return leaveMap();
      if (s.map) {
        const {frame,svg}=s.map;
        if (cmd==='linkPlus') return frame.zoom(1.5);
        if (cmd==='linkMinus') return frame.zoom(1/1.5);
        if (cmd==='linkResetView') return frame.reset();
        if (cmd==='linkLocate') return frame.center(svg.querySelector('.marked'));
        if (cmd==='linkPoint') {
          $('#modal .message').textContent='';
          cmd='linkPick';
        }
      } else if (cmd==='linkPoint') return;
      if (cmd==='linkInspect') {
        if (s.target && !s.touched) inspect(s.target,s.link.path);
        return;
      }
      if (cmd==='linkApply') {
        if (!s.touched) return;
        const selection = s.link.multi ? s.picked : s.picked[0]?.row || null;
        if (s.onSelect) return s.onSelect(selection);
        const edits = links.changes(sc(),s.link,selection);
        confirm(edits,s.label,s.lease,s.link.path);
        return;
      }
      if (cmd==='linkReset') {
        s.scope = s.query = $('#linkSearch').value = '';
        if ($('#linkScope')) $('#linkScope').value='';
        renderRows(true); $('#linkSearch').focus(); return;
      }
      if (cmd==='linkMore') {
        const before = s.limit;
        s.limit += pageSize;renderRows(false);
        $$('#linkRows .linkRow').slice(before).find(row=>!row.disabled)?.focus();
        return;
      }
      if (cmd==='linkPick') {
        const row = s.link.table.rows[index];
        if (!row) throw Error('此条目已变化，请重新选择。');
        const reason = links.unavailable(s.link,row);
        if (reason) throw Error(reason);
        const found = selected(index);
        if (!s.link.multi) s.picked=[{row}];
        else if (found<0) s.picked.push({row});
        else s.picked.splice(found,1);
      } else if (cmd==='linkRemove') s.picked.splice(index,1);
      else if (cmd==='linkClear') s.picked=[];
      else return;
      s.touched=true;
      mark();
      renderRows(false);
      renderChosen();
      if (cmd==='linkPick') {
        if (s.link.multi) $('#linkRows [data-index="'+index+'"]')?.focus({preventScroll:true});
        else $('#modal [data-act="linkApply"]').focus({preventScroll:true});
      } else if (cmd==='linkRemove' && s.picked.length) $$('#linkChosen button')[Math.min(index,s.picked.length-1)]?.focus();
      else if (s.map) s.map.svg.focus({preventScroll:true});
      else $('#linkSearch').focus();
    }
    function keydown(e, x) {
      if (!session || !x || e.isComposing) return false;
      if (session.quick) {
        if (e.key==='Escape' || x.id==='quickName' && e.key==='Enter') {
          e.preventDefault();e.stopImmediatePropagation();
          if (!e.repeat) action(e.key==='Escape'?'linkBack':'linkCreate');
          return true;
        }
        return false;
      }
      if (session.map && e.key==='Escape') {
        e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) leaveMap(); return true;
      }
      if (e.key==='Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); action('linkApply'); return true; }
      if (x.id !== 'linkSearch' && !x.matches('.linkRow')) return false;
      const rows = $$('#linkRows .linkRow:not(:disabled)'), i=rows.indexOf(x);
      if (e.key==='ArrowDown' || x.id==='linkSearch' && e.key==='Enter') {
        e.preventDefault();
        (rows[i+1] || $('#linkRows .linkMore') || rows[i])?.focus();
      } else if (e.key==='ArrowUp') {
        e.preventDefault();(rows[i-1] || $('#linkSearch')).focus();
      } else return false;
      return true;
    }
    return {open,field,action,search,keydown,clear(){session=null;}};
  }
  global.TM.ScrollPicker = {create:picker};
})(window);
