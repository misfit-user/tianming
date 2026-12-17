// 复用新界面「寻人」的检索、所属筛选、姓名与副行。选择暂存在弹卷，不把搜索词写作正文。
(function (global) {
  'use strict';
  const links = global.TM.ScrollLinks, doc = global.TM.ScrollDocument;
  function picker({$, $$, btn, icon, E, face, dialog, sc, confirm, inspect, focused}) {
    let session = null;
    const str = v => v == null ? '' : String(v);
    const pageSize = 50;
    const exactOffice=link=>link?.kind==='office'&&!link.multi&&!link.suggest&&(link.officeBinding||link.idOnly);
    const sameOfficeName=(link,row)=>(link.table.byName.get(row.name)?.length||0)>1;
    function officeHolder(seat){
      return seat?.holder?(seat.holderUnverified?'原记 '+seat.holder+'（待核对）':'现任 '+seat.holder)+
        (seat.hasOtherHolders?' 等':'') : seat?.holderUnverified?'任职编号待核对':seat?.hasOtherHolders?'有其他任职者':'未登记现任';
    }
    function officeLabel(link,row) {
      if(!row?.seat)return '';
      const o=row.seat,duplicate=sameOfficeName(link,row);
      return [o.department,officeHolder(o),duplicate&&o.slot?'原册第 '+o.slot+' 席':''].filter(Boolean).join(' · ');
    }
    function officeSummary(link,row){
      let info=officeLabel(link,row);
      if(!info)return '';
      return '<small>'+E(info)+'</small>';
    }
    function field(link, label, index, primary=false) {
      if (!link || link.suggest && !link.table.rows.length) return '';
      const attrs = 'aria-haspopup="dialog" data-ref-path="' + E(link.path) + '" ';
      const place=links.locationChoice(link);
      const action = 'link:' + index;
      if (link.suggest && !primary) {
        const note = '从' + link.label + '中选取' + label;
        return btn(action, place?'已绑定 · '+E(place.row.title):'选'+link.label, '', 'linkSuggest',
          attrs+'aria-label="'+E(place?label+'：已绑定 '+place.row.title+'，可更换地块':note)+'" title="'+E(note)+'"');
      }
      const found = link.multi ? links.listEntries(link) : [place||links.lookup(link)];
      const captions = found.map(e => e.warning ? str(e.raw ?? link.raw ?? e.value) || str(e.value) : e.row?.title).filter(Boolean);
      const count = found.filter(e => e.warning).length;
      const caption = captions.length ? captions.slice(0,3).join('、') +
        (captions.length > 3 ? '等 ' + captions.length + ' 项' : '') : '选择' + link.label;
      const retired=links.assignmentRole(link)?found.filter(x=>links.isDeceased(x.row)).length:0;
      const note = count ? link.multi ? count+' 项旧值待核对' : found[0].warning :
        retired?link.multi?retired+' 名当前任职者已殁':'当前登记者在本卷开局时已殁':'';
      const hint = label+'：'+caption+(note?' · '+note:'')+'，从'+link.label+'中选择';
      const office=exactOffice(link)&&!note&&found[0]?.row;
      const longHint=office?hint+'；'+officeLabel(link,office):hint;
      const display=office?'<span class="r21OfficeField"><span>'+E(caption)+'</span>'+officeSummary(link,office)+'</span>':
        '<span>'+E(caption)+'</span>';
      return btn(action,display+icon('down'),'',
        'linkPick' + (office?' r21OfficePickField':'') + (!captions.length ? ' empty':'') + (note ? ' orphan':''),attrs+
        (primary?'id="primary-'+index+'" ':'')+'title="'+E(longHint)+'" aria-label="'+E(longHint)+'"') +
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
      renderChosen();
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
      renderChosen();
      $('#modal [data-act="linkMap"]')?.focus({preventScroll:true});
    }
    function open(link, label, onSelect) {
      if (!link) throw Error('当前字段已改变，请重新打开。');
      if (link.lock) throw Error(link.lock);
      const picked = link.multi ? links.listEntries(link) : [links.locationChoice(link)||links.lookup(link)].filter(v=>!v.empty);
      const scopes = [...new Map(link.table.rows.filter(v=>v.scope).map(v=>[v.scope.key,v.scope])).values()];
      const showFilter=scopes.length>1 || scopes.length===1&&link.table.rows.some(v=>!v.scope);
      const filter = showFilter ? '<select id="linkScope" aria-label="按所属势力筛选"><option value="">全部势力</option>' +
        scopes.map(x=>'<option value="'+E(x.key)+'">'+E(x.title+(x.duplicate?' · '+x.item.id:''))+'</option>').join('')+'</select>' : '';
      session = {link, label, picked, original:picked.slice(), onSelect, query:'', scope:'', limit:pageSize, touched:false,
        lease:doc.adapter.captureLease(), trigger:focused?.()};
      if (!link.multi && !onSelect && picked[0]?.row && !picked[0].warning && inspect) {
        session.target=links.destination(sc(),link,picked[0].row);
      }
      const search = ({person:'姓名、表字、官职、编号',office:'官名、官署、任职者、编号',
        troop:'军名、统帅、驻地、编号',region:'地名、省道、编号'})[link.kind]||'名称或编号';
      const geographic=canMap(link);
      const create=global.TM.ScrollEnroll;
      session.addPath=!onSelect && create?.quickPath(sc(),link);
      session.affinity=links.affinity(sc(),link);
      session.origin=session.affinity?.item;
      session.office=exactOffice(link)&&!onSelect;
      session.duty=!link.multi&&!onSelect?links.assignmentRole(link):'';
      if(session.office){
        const subject=str(link.owner.name||link.owner.title||label);
        const format=link.qualified?'按官署／官名保存':'按唯一官位编号保存';
        const clearable=!link.required&&!(link.storedId&&typeof link.raw==='number')&&
          !link.ids.some(key=>typeof link.owner[key]==='number');
        dialog(label+' · 选择官位','<div class="r20DutyScope"><span>'+E(link.officeBinding?'辖区绑定':'精确引用')+'</span>'+
          '<strong>'+E(subject)+'</strong><span>'+E(format)+'，不会给人物另授官职</span></div>'+
          '<div class="r20DutyGrid"><section class="r20DutyCatalog" aria-label="检索和选择官位">'+
          '<div class="linkTools r20DutyTools"><label class="finder">'+icon('search')+
          '<input type="search" autofocus autocomplete="off" id="linkSearch" aria-label="检索官位" aria-controls="linkRows" placeholder="官名、官署、任职者或任地"></label>'+
          filter+'</div><div class="r20DutyMeta"><span id="linkCount" role="status"></span>'+
          '<span class="r21OfficeMode">'+E(link.qualified?'沿用官署／官名':'精确匹配官位')+'</span></div>'+
          '<div id="linkRows" role="group" aria-label="候选官位"></div></section>'+
          '<aside class="r20DutyReview" aria-label="官位绑定核对"><div id="linkChosen" aria-live="polite"></div></aside></div>'+
          '<div class="linkActions r20DutyActions"><span>'+ (clearable?
            btn('linkClear',link.officeBinding?'清空明确绑定':'清空引用','','r20DutyNone','title="'+
              (link.officeBinding?'只清除这条关联，不等于免职':'不改变官位或人物档案')+'"'):'')+
          '</span><div>'+btn('close','取消','','inkBtn')+btn('linkApply','应用关联','check','vermilion','disabled')+'</div></div>',
          'linkDialog r20DutyPicker r21OfficePicker');
        renderRows(true);renderChosen();return;
      }
      if(session.duty) {
        const dead=link.table.rows.reduce((n,r)=>n+Number(links.isDeceased(r)),0);
        const subject=str(link.owner.name||link.owner.title||label);
        session.dead=dead;
        session.withRetired=false;
        const clearable=!link.required&&!(link.storedId&&typeof link.raw==='number')&&
          !link.ids.some(key=>typeof link.owner[key]==='number');
        dialog('选择'+session.duty,'<div class="r20DutyScope"><span>开局登记</span><strong>'+E(subject)+'</strong>'+
          '<span>只改本条'+E(session.duty)+'，不改变人物身份或所属势力</span></div>'+
          '<div class="r20DutyGrid"><section class="r20DutyCatalog" aria-label="查找和选择人物">'+
          '<div class="linkTools r20DutyTools"><label class="finder">'+icon('search')+
          '<input type="search" autofocus autocomplete="off" id="linkSearch" aria-label="检索人物" aria-controls="linkRows" placeholder="姓名、表字或官职"></label>'+
          filter+'</div><div class="r20DutyMeta"><span id="linkCount" role="status"></span>'+
          (dead?btn('linkRetired','显示已殁（'+dead+'）','','r20DutyToggle','aria-pressed="false" aria-controls="linkRows"'):'')+'</div>'+
          '<div id="linkRows" role="group" aria-label="候选人物"></div></section>'+
          '<aside class="r20DutyReview" aria-label="任职变更预览"><div id="linkChosen" aria-live="polite"></div>'+
          '<details class="r18BindingDetails"><summary>写入规则</summary><small>'+
          E(link.ids.length?'姓名和原有编号一起保存，可一并撤销。':link.storedId?'按原卷编号保存，可撤销。':'沿用原卷的姓名字段，可撤销。')+
          '</small></details></aside></div><div id="linkQuick" hidden></div>'+
          '<div class="linkActions r20DutyActions"><span>'+ (session.addPath?
            btn('linkNew','名册没有？补录人物','plus','r20DutyAdd'):'')+
          '</span><div>'+ (clearable?btn('linkClear','暂不设'+session.duty,'','r20DutyNone'):'')+
          btn('close','取消','','inkBtn')+btn('linkApply','应用改动','check','vermilion','disabled')+'</div></div>',
          'linkDialog r20DutyPicker');
        renderRows(true);renderChosen();return;
      }
      const writeRule=(link.legacy ? link.flagged ? '选后复核主角标记' : '选后复核开局身份' : link.roster ? '同步人物与党派名册' : link.qualified ? '按官署 / 官名保存' :
        link.place && link.suggest ? '同步原有地点绑定' : link.suggest ? '取用名称，原文也可手填' :
        link.multi ? (link.storedId ? '按编号及点选顺序保存' : '按点选顺序保留名单') :
        link.idOnly ? '按编号保存' : link.ids.length ? '名称与编号一并保存' : link.storedId ? '按编号保存' : '按原卷名称保存');
      dialog(label + ' · 选' + link.label + (link.multi?'（多选）':''), '<div class="linkTools"><label class="finder">'+icon('search')+
        '<input type="search" autofocus autocomplete="off" id="linkSearch" aria-label="检索'+E(link.label)+'" aria-controls="linkRows" placeholder="'+E(search)+'"></label>'+
        filter+(session.addPath?btn('linkNew','补录'+link.label,'plus','inkBtn linkNew'):'')+'</div><div class="linkMeta'+(geographic?' geoTools':'')+'"><span id="linkCount" role="status"></span>'+
        '<details class="r18BindingDetails"><summary>写入规则</summary><small>'+E(writeRule)+'<br><code>'+E(link.path)+'</code></small></details>'+
        (geographic ? btn('linkMap','图选','map','inkBtn','title="在全图点选地块" aria-controls="linkAtlas"') : '')+'</div>' +
        (geographic ? '<section id="linkAtlas" hidden aria-label="点图选取"></section>' : '')+'<div id="linkRows" role="group" aria-label="可选'+link.label+'"></div>'+
        '<div id="linkQuick" hidden></div><div id="linkChosen" class="r18ChoiceReceipt" aria-live="polite"></div><div class="linkActions">'+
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
    function matching(s) {
      const {searchText,searchTokens}=global.TM.ScrollFields;
      const tokens = searchTokens(s.query);
      const exact=searchText(s.query).trim();
      const matchExact=row=>!!exact&&(searchText(row.name)===exact||searchText(row.id)===exact);
      const rows = s.link.table.rows.filter(row => (!s.scope || row.scope?.key===s.scope) &&
        tokens.every(q=>row.search.includes(q)) &&
        (!s.duty||s.withRetired||!links.isDeceased(row)||matchExact(row)));
      const preferred=s.affinity?.key;
      if (preferred || tokens.length || s.duty || s.office) {
        const first=(s.duty||s.office)&&!tokens.length?s.original[0]?.row:null;
        const rank=r=>(first===r?18:0)+(matchExact(r)?8:0)+
          (preferred&&r.scope?.key===preferred?4:0)+(r.source.alive===false?0:1);
        rows.sort((a,b)=>rank(b)-rank(a));
      }
      return rows;
    }
    function renderRows(reset) {
      const s=session, area = $('#linkRows'), scroll = reset ? 0 : area.scrollTop, rows=matching(s);
      const prefer=s.affinity, record=s.original[0]?.row;
      const offscreen=!s.link.multi&&record&&!rows.slice(0,s.limit).includes(record);
      const scoped=prefer && !s.scope && rows.some(row=>row.scope?.key===prefer.key);
      const duplicated=s.office&&s.query.trim()&&rows.some(r=>sameOfficeName(s.link,r));
      $('#linkCount').textContent=(s.office?rows.length+' 席'+(duplicated?' · 有同名官位，按现任与官署区分':''):
        s.duty?rows.length+' 位'+(scoped?' · 同势力优先':''):
        rows.length+' / '+s.link.table.rows.length+' 项'+(scoped?' · 优先 '+prefer.title+(prefer.duplicate?'（'+prefer.item.id+'）':''):'')+
        (offscreen?' · 现有对象不在本页':''));
      const retired=$('#modal [data-act="linkRetired"]');
      if(retired){retired.setAttribute('aria-pressed',String(s.withRetired));
        retired.textContent=(s.withRetired?'隐藏已殁':'显示已殁')+'（'+s.dead+'）';}
      area.innerHTML = rows.slice(0,s.limit).map(row => {
        const chosen = selected(row.index)>=0;
        const duplicate=sameOfficeName(s.link,row);
        let reason=links.unavailable(s.link,row);
        if(s.office&&row.seat){
          const seat=row.seat, current=s.original[0]?.row===row;
          if(reason==='官署与官名不唯一')reason='本格按官署与官名保存，不能安全地区分这两席。';
          return btn('linkPick:'+row.index,'<span class="r21OfficeChoice"><span class="r21OfficeTitle"><b>'+E(row.title)+'</b>'+
            (current?'<em>当前</em>':duplicate?'<em>同名</em>':'')+'</span>'+
            '<span class="r21OfficeIncumbent"><strong>'+E(officeHolder(seat))+'</strong>'+
            (duplicate&&seat.slot?'<span>原册第 '+seat.slot+' 席</span>':'')+'</span>'+
            '<small>'+E([seat.department,seat.rank,seat.place?'任地 '+seat.place:''].filter(Boolean).join(' · '))+'</small>'+
            (reason?'<small class="orphanNote">'+E(reason)+'</small>':'')+'</span>'+
            (chosen?icon('check'):'<i class="pickMark" aria-hidden="true"></i>'),'','linkRow r21OfficeRow'+(chosen?' sel':''),
            'data-index="'+row.index+'" aria-pressed="'+chosen+'" '+(reason?'disabled':''));
        }
        const sub = [row.detail, duplicate||!row.name?(str(row.id)||'名单第 '+(row.index+1)+' 项'):''].filter(Boolean).join('  ·  ');
        const current=s.duty&&s.original[0]?.row===row;
        const description=s.link.kind==='trait' || s.link.kind==='system' ? str(row.source.desc || row.source.description || '').slice(0,80) : '';
        return btn('linkPick:'+row.index, (s.link.kind==='person'?face(row):'') +
          '<span class="linkText"><b>'+E(row.title)+(current?' <em class="r20DutyCurrent">现任</em>':'')+'</b>' +
          (sub ? '<small>'+E(sub)+'</small>':'') +
          (description ? '<small>'+E(description)+'</small>' : '')+
          (reason ? '<small class="orphanNote">'+E(reason)+'</small>':'') + '</span>' +
          (chosen ? icon('check') : '<i class="pickMark" aria-hidden="true"></i>'),'', 'linkRow'+(chosen?' sel':''),
          'data-index="'+row.index+'" aria-pressed="'+chosen+'" '+(reason?'disabled':''));
      }).join('') + (rows.length>s.limit ? btn('linkMore','继续显示（余 '+(rows.length-s.limit)+' 项）','down','linkMore') : '') ||
        '<div class="linkBlank">'+(s.link.table.rows.length ?
          (s.office?'<b>没有符合条件的官位</b><p>可以直接搜任职者，也可搜官名或官署。</p>':
            s.duty?'<b>没有符合条件的人物</b><p>试试姓名中的一两个字、表字，或切换所属势力。</p>':'没有符合条件的'+s.link.label+'。')+
          btn('linkReset','清除筛选','','inkBtn') :
          '卷中暂无'+s.link.label+'。'+(s.addPath?'':'请先在相应章目添加。'))+
        (!s.duty&&s.addPath?btn('linkNew','补录'+s.link.label,'plus','inkBtn'):'')+'</div>';
      area.scrollTop = scroll;
    }
    function renderChosen() {
      const s = session;
      if(s.office){
        const old=s.original[0],next=s.picked[0],panel=$('#linkChosen');
        const block=(entry,empty)=>{
          if(!entry)return '<p class="r20Unfilled">'+empty+'</p>';
          if(entry.warning||!entry.row?.seat)return '<p class="r20Unfilled">'+E(entry.warning||'未找到原官位')+
            '，仍保留原记录。</p>';
          const row=entry.row,o=row.seat;
          const facts=[['官署',o.department],['身份',officeHolder(o)],['品秩',o.rank],
            ['任地',o.place|| (o.placeUnverified?'待核对':'')],['区分',sameOfficeName(s.link,row)&&o.slot?'原册第 '+o.slot+' 席':'']];
          const key=s.link.qualified?row.qualified:row.id;
          return '<div class="r21OfficeFacts"><strong>'+E(row.title)+'</strong><dl>'+
            facts.filter(x=>x[1]).map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+E(value)+'</dd></div>').join('')+
            '</dl>'+(o.conflictingName?'<small>原任职称谓与编号所指人物不同。</small>':'')+
            (key?'<details class="r18BindingDetails"><summary>核对保存值</summary><code>'+E(key)+'</code></details>':'')+'</div>';
        };
        panel.dataset.pending=String(s.touched);
        panel.innerHTML='<section><h3>当前绑定</h3>'+block(old,'未设置明确官位')+
          (s.target&&!s.touched?'<div class="r20DutyLookup">'+btn('linkInspect','查看原官位','','linkInspect')+'</div>':'')+
          '</section><section class="r20DutyNext"><h3>拟绑定官位</h3>'+
          (s.touched?block(next,s.link.officeBinding?'只移除明确关联，仍可能按原官衔匹配，不等于免职。':'移除这一格的关联。'):
            '<p class="r20Unfilled">点击左侧官位，先核对是哪一席。</p>')+
          (s.touched?'<small class="r20DutyStaged">尚未写入</small>':'')+'</section>';
        const clear=$('#modal [data-act="linkClear"]');if(clear)clear.disabled=!s.picked.length;
        $('#modal [data-act="linkApply"]').disabled=!s.touched;
        return;
      }
      if(s.duty) {
        const old=s.original[0], next=s.picked[0];
        const person=(entry,blank)=>{
          if(!entry)return '<p class="r20Unfilled">'+blank+'</p>';
          const name=entry.warning?str(s.link.raw)||str(entry.value):entry.row?.title;
          const detail=entry.warning?entry.warning+'，原记录保留。':entry.row?.detail;
          return '<div class="r20DutyPerson">'+(entry.row&&!entry.warning?face(entry.row):'')+
            '<span><strong>'+E(name||'未具姓名')+'</strong>'+(detail?'<small>'+E(detail)+'</small>':'')+'</span></div>';
        };
        const node=$('#linkChosen');
        node.dataset.pending=String(s.touched);
        node.innerHTML='<section><h3>当前登记</h3>'+person(old,'未设'+s.duty)+
          (old?.row?'<div class="r20DutyLookup">'+btn('linkCurrent','名册中查看','search','linkInspect',
            'title="只定位原任，不改变你的选择"')+(s.target&&!s.touched?btn('linkInspect','查看档案','','linkInspect',
            'title="查看原任人物档案，可返回"'):'')+'</div>':'')+'</section><section class="r20DutyNext">'+
          '<h3>拟任人选</h3>'+(s.touched?person(next,'留空，取消此项任命'):'<p class="r20Unfilled">从左侧选人，先在这里核对。</p>')+
          (s.touched?'<small class="r20DutyStaged">尚未写入</small>':'')+'</section>';
        const clear=$('#modal [data-act="linkClear"]');if(clear)clear.disabled=!s.picked.length;
        $('#modal [data-act="linkApply"]').disabled=!s.touched;
        return;
      }
      const chips = s.picked.map((item,i) => {
        const raw = item.original ? item.raw : s.link.raw;
        const caption = item.warning ? str(raw) || str(item.value) : item.row?.title;
        const info = item.warning ? [s.link.suggest && item.warning==='原值未匹配' ? '原文保留' : item.warning,
          !s.link.multi && s.link.oldIds.length && str(raw)!==str(item.value) ? '原编号 '+item.value : ''].filter(Boolean).join(' · ') :
          item.row && s.link.table.byName.get(item.row.name)?.length>1 ?
            str(s.link.qualified ? item.row.qualified : item.row.id) || '名单第 '+(item.row.index+1)+' 项' : '';
        const mark=item.geographic&&item.originalText&&item.originalText!==item.row.title?' · 原文：'+item.originalText:'';
        const summary = E(caption || '空项') + (info||mark ? ' <small>'+E(info+mark)+'</small>':'');
        return s.link.multi ? btn('linkRemove:'+i,summary+icon('close'),'','linkChip'+(item.warning?' orphan':''),
          'aria-label="移除 '+E(caption)+'"') : '<span class="linkCurrent">'+summary+'</span>';
      }).join('');
      const original=s.original[0], retained=s.touched&&!s.link.multi&&original;
      const prev=original?.warning ? str(s.link.raw)||str(original.value) : original?.row?.title;
      const target=$('#linkChosen');
      target.classList.toggle('r18ChoicePending',s.touched);
      target.innerHTML = (retained?'<span class="linkCurrent r18Previous"><b>当前</b> '+E(prev||'留空')+
        '</span><span class="r18ChoiceArrow" aria-hidden="true">→</span>':'')+
        '<span class="r18ChoiceValue"><b>'+(s.touched?'待写入':original?.geographic?'已绑定':'当前')+(s.link.multi?' '+s.picked.length+' 项':'')+'</b>'+
        (chips || '<span>'+(s.touched ? '留空' : '尚未选择')+'</span>') + '</span>' +
        (!s.link.multi&&original?.row&&!s.map?btn('linkCurrent','定位现有','','linkInspect','title="清除筛选并定位现有对象，不改正文"'):'')+
        (s.target && !s.touched ? btn('linkInspect','查看档案','','linkInspect','title="转到原条目，可从下方返回"') : '');
      const clear = $('#modal [data-act="linkClear"]');
      if (clear) clear.disabled = !s.picked.length;
      $('#modal [data-act="linkApply"]').disabled = !s.touched;
    }
    function search(control) {
      if (!session) return;
      if (control.id === 'linkSearch') session.query = control.value;
      else if (control.id === 'linkScope') session.scope = control.value;
      else return;
      session.limit=pageSize;
      renderRows(true);
    }
    function focusAddedPage(before) {
      const rows=$$('#linkRows .linkRow');
      const next=rows.slice(before).find(row=>!row.disabled);
      const prior=rows.slice(0,before).filter(row=>!row.disabled).at(-1);
      (next || $('#linkRows .linkMore') || prior || $('#linkSearch'))?.focus();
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
        if (s.target && !s.touched) inspect(s.target,s.link.path,null,s.trigger?.dataset.act);
        return;
      }
      if (cmd==='linkApply') {
        if (!s.touched) return;
        const selection = s.link.multi ? s.picked : s.picked[0]?.row || null;
        if (s.onSelect) return s.onSelect(selection);
        const edits = links.changes(sc(),s.link,selection);
        confirm(edits,s.label,s.lease,s.link.path,false,null,s.trigger?.dataset.act);
        return;
      }
      if(cmd==='linkRetired'&&s.duty) {
        s.withRetired=!s.withRetired;renderRows(true);return;
      }
      if (cmd==='linkReset' || cmd==='linkCurrent') {
        const direct=s.duty&&cmd==='linkCurrent'?s.original[0]?.row:null;
        s.scope='';
        s.query=$('#linkSearch').value=direct?str(direct.name||direct.id):'';
        if ($('#linkScope')) $('#linkScope').value='';
        s.limit=pageSize;
        const index=cmd==='linkCurrent'?s.original[0]?.row?.index:null;
        if(index!=null&&!direct) {
          const slot=matching(s).findIndex(o=>o.index===index);
          if(slot>=0)s.limit=Math.max(pageSize,Math.ceil((slot+1)/pageSize)*pageSize);
        }
        renderRows(true);
        const row=index==null?null:$('#linkRows [data-index="'+index+'"]');
        if(row)row.scrollIntoView({block:'nearest'});
        (row&&!row.disabled?row:$('#linkSearch')).focus({preventScroll:true}); return;
      }
      if (cmd==='linkMore') {
        const before = s.limit;
        s.limit += pageSize;renderRows(false);
        focusAddedPage(before);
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
      const original=s.original[0];
      s.touched=!(s.duty||s.office)||!!original?.warning||s.picked[0]?.row?.source!==original?.row?.source;
      mark();
      renderRows(false);
      renderChosen();
      if (cmd==='linkPick') {
        if (s.link.multi||(s.duty||s.office)&&!s.touched) $('#linkRows [data-index="'+index+'"]')?.focus({preventScroll:true});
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
      const more=$('#linkRows .linkMore');
      if (x===more && e.key==='ArrowUp') {
        e.preventDefault();
        ($$('#linkRows .linkRow:not(:disabled)').at(-1) || $('#linkSearch'))?.focus();
        return true;
      }
      if (x.id !== 'linkSearch' && !x.matches('.linkRow')) return false;
      const rows = $$('#linkRows .linkRow:not(:disabled)'), i=rows.indexOf(x);
      if (e.key==='ArrowDown' || x.id==='linkSearch' && e.key==='Enter') {
        e.preventDefault();
        (rows[i+1] || more || rows[i] || $('#linkSearch'))?.focus();
      } else if (e.key==='ArrowUp') {
        e.preventDefault();(rows[i-1] || $('#linkSearch')).focus();
      } else return false;
      return true;
    }
    return {open,field,action,search,keydown,clear(){session=null;}};
  }
  global.TM.ScrollPicker = {create:picker};
})(window);
