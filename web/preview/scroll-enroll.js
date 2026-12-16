// 建档时即可选择卷内关联。所有候选在隔离的临时分支上复用正文选择器的关系、编号和校验规则。
(function(global) {
  'use strict';
  const {ScrollDocument:doc,ScrollFields:fields,ScrollLinks:links,ScrollRecords:registry}=global.TM;
  const at=fields.at, arr=v=>Array.isArray(v)?v:[], own=(o,k)=>!!o&&Object.hasOwn(o,k);
  const safeAdd={person:'characters',faction:'factions'};
  const scope={'characters':'人物','factions':'势力','parties':'党派','classes':'阶层','families':'家族','items':'物品',
    'cities':'城邑','officeTree':'官署','military.initialTroops':'军队','adminHierarchy':'辖区',events:'事件'};
  const labels={faction:'所属势力',capital:'都城',location:'所在地',holder:'任职者',governor:'长官',officialPosition:'主官职衔',
    owner:'持有人',founder:'始祖',factionName:'所属势力',leader:'首领',commander:'统帅',garrison:'驻地',regionId:'对应地块',mapRegionId:'对应地块',
    officialTitle:'职衔',party:'党派',family:'家族',class:'阶层',birthplace:'籍贯',currentHead:'家主',heir:'继承人',members:'家族成员',
    linkedChars:'相关人物',linkedFactions:'相关势力',affectedRegion:'涉及地区',militarySystemId:'适用兵制',commanderTitle:'统帅头衔'};
  const config={
    characters:['faction','location'],factions:['leader','capital'],parties:['leader','faction'],classes:['leader','faction'],
    'military.initialTroops':['commander','faction','garrison'],officeTree:['faction'],cities:['faction','regionId'],
    families:['currentHead','members'],items:['owner'],adminHierarchy:['governor','officialPosition','commander'],
    events:['linkedChars','linkedFactions']
  };
  const optional={
    characters:['officialTitle','birthplace','family','party','class'],families:['founder','heir'],
    'military.initialTroops':['militarySystemId','commanderTitle'],events:['affectedRegion']
  };
  // 只克隆从根到条目列表的容器。已存对象在选择过程中只读，前后身份检查仍可用。
  function trial(sc,path,item) {
    const keys=path.split('.'),key=keys.pop();
    if (!fields.canPatch(path.split('.')[0]) || ![...keys,key].every(fields.safePart)) throw Error('该条目不能在此新增。');
    const copy={...sc};
    let dest=copy,source=sc;
    for (const k of keys) {
      const value=own(source,k)?source[k]:undefined;
      if (value!==undefined && (!value || typeof value!=='object')) throw Error('原卷上级记录不是对象。');
      dest[k]=Array.isArray(value)?value.slice():{...value};
      dest=dest[k];source=value;
    }
    const list=own(source,key)?source[key]:undefined;
    if (list!==undefined && !Array.isArray(list)) throw Error('此处不是条目列表，请核对原卷。');
    dest[key]=[...arr(list),item];
    return {copy,base:path+'.'+arr(list).length};
  }
  // 只接受新增条目本身的简单字段。涉及现有名册或地图的联动须走原来的专用流程。
  function assign(view,base,key,row) {
    const link=links.create(view).describe(base+'.'+key);
    if (!link || link.roster || link.legacy || link.lock || !!link.multi!==Array.isArray(row))
      throw Error('该关联需在条目内核对后选择。');
    const item=at(view,base);
    for (const e of links.changes(view,link,row)) {
      const p=e.path.slice(base.length+1);
      const allowed=v=>['number','string','boolean'].includes(typeof v);
      const accepted=link.multi ? Array.isArray(e.to) && e.to.every(allowed) && p===key : allowed(e.to);
      if (!e.path.startsWith(base+'.') || !fields.safePart(p) || !accepted || !Object.is(item[p],e.from))
        throw Error('这项选择牵涉其他记录，未写入。请先建档再选择。');
      item[p]=e.to;
    }
  }
  function unique(sc,path,name) {
    if (!name || name.length>90) throw Error('请填写 1 至 90 字的'+(path==='characters'?'人物姓名':'势力名')+'。');
    const rows=arr(at(sc,path));
    if (rows.some(x=>[x?.name,x?.id].some(v=>String(v??'').trim()===name))) throw Error('已有同名或同号条目，请改从名册选取。');
    return registry.draft(sc,path,name);
  }
  function origin(sc,link) {
    if (link.kind!=='person') return;
    if (link.group.startsWith('factions.') && link.key==='leader') return link.owner;
    const parent=link.group.startsWith('officeTree.')?at(sc,link.group.split('.positions.')[0]):null;
    const has=x=>x!==undefined && x!==null && x!=='';
    const subject=has(link.owner.factionId)||link.owner.faction||link.owner.factionName?link.owner:parent;
    const id=subject?.factionId, name=subject?.faction||subject?.factionName;
    if (!has(id) && !name) return;
    const options=arr(sc.factions).filter(f=>f && (has(id)?String(f.id)===String(id):f.name===name));
    if (options.length===1 && (!name || name===options[0].name)) return options[0];
  }
  function giveFaction(view,base,faction) {
    const link=links.create(view).describe(base+'.faction');
    const row=link?.table.rows.find(r=>r.source===faction);
    if (!row) throw Error('未能核对人物的所属势力。');
    assign(view,base,'faction',row);
  }
  function quickPath(sc,link) {
    if (!link || link.multi || link.suggest || link.roster || link.legacy || link.lock || link.other ||
        !['leader','commander','holder','governor','faction','factionName'].includes(link.key)) return '';
    const path=safeAdd[link.kind];
    return path && !link.path.startsWith(path+'.') && Array.isArray(sc[path])?path:'';
  }
  function createForExisting(sc,link,name,affiliate) {
    const path=quickPath(sc,link);
    if (!path) throw Error('当前位置不支持补录，请在对应章目新建。');
    const item=unique(sc,path,name.trim()), {copy,base}=trial(sc,path,item);
    if (affiliate) giveFaction(copy,base,origin(sc,link));
    const changed=links.create(copy).describe(link.path);
    if (!changed || changed.owner!==link.owner || changed.storedId!==link.storedId)
      throw Error('补录将改变旧关联的识别方式，请在对应章目核对。');
    const row=changed.table.rows.find(r=>r.source===item);
    if (!row) throw Error('未能在名册中定位新条目。');
    const edits=links.changes(copy,changed,row);
    return {edits,extra:{path,item}};
  }
  function form({$,btn,icon,E,sc}) {
    let editor;
    const identity=path=>path.endsWith('.positions')?'position':path.startsWith('adminHierarchy.')?'adminHierarchy':
      path.startsWith('events.')?'events':path;
    function option(row,item) {
      const {link,chosen}=item;
      const warning=chosen.includes(row)?'已选':links.unavailable(link,row);
      const detail=row.detail?' · '+row.detail:'';
      const mark=link.table.byName.get(row.name)?.length>1?' · '+(row.id??'第 '+(row.index+1)+' 条'):'';
      return '<option value="'+row.index+'"'+(warning?' disabled':'')+'>'+E(row.title+detail+mark+(warning?'（'+warning+'）':''))+'</option>';
    }
    function renderOptions(item,query='',index='') {
      const {link}=item, tokens=query.toLowerCase().trim().split(/\s+/).filter(Boolean);
      const rows=link.table.rows, hits=tokens.length ? rows.filter(row=>tokens.every(k=>row.search.includes(k))):rows;
      const shown=hits.slice(0,100);
      if (index!=='' && rows[+index] && !shown.includes(rows[+index])) shown.unshift(rows[+index]);
      const head=!rows.length?'本卷暂无'+link.label:!hits.length?'没有匹配的'+link.label:
        query?'筛到 '+hits.length+' 项，点此选取':link.multi?'从'+link.label+'中选择，可多选':'从'+link.label+'中选择（可留空）';
      return '<option value="">'+head+'</option>'+shown.map(row=>option(row,item)).join('')+
        (hits.length>100?'<option disabled>还有 '+(hits.length-100)+' 项，请按名称筛选</option>':'');
    }
    function join(item) {
      const {key,label,link,canAdd}=item, rows=link.table.rows;
      const ref='enroll-'+key;
      return '<div class="enrollJoin" data-join="'+key+'"><div class="enrollCaption"><label for="'+ref+'">'+E(label)+'</label>'+
        (canAdd?btn('enrollNew:'+key,'补录'+link.label,'plus','enrollAdd'):'')+'</div>'+
        '<div class="enrollPick">'+(rows.length>12?'<input type="search" data-filter="'+key+'" autocomplete="off" aria-label="筛选'+E(label)+
          '" placeholder="搜姓名、称谓或编号 · 共 '+rows.length+' 项">':'')+
        '<select id="'+ref+'" data-enroll="'+key+'"'+(!rows.length?' disabled':'')+'>'+renderOptions(item)+'</select>'+
        (link.multi?'<div id="picked-'+key+'" class="enrollPicked" aria-live="polite"></div>':'')+'</div>'+
        (canAdd?'<div class="enrollQuick" hidden><label class="field">'+(link.kind==='person'?'新人物姓名':'新势力名')+
          '<input id="enrollName-'+key+'" data-quick="'+key+'" maxlength="90" autocomplete="off"></label>'+
          '<small>一起加入'+(link.kind==='person'?'人物簿':'势力谱')+'，撤销时一并还原。</small>'+
          (link.kind==='person' && (editor.path==='factions'||editor.type==='military.initialTroops')?
           '<label class="enrollAffiliation"><input id="enrollAlso-'+key+'" type="checkbox">同时登记为'+
           (editor.path==='factions'?'本势力':'军队所属势力')+'的人物</label>':'')+'</div>':'')+'</div>';
    }
    function updatePicks(item) {
      const {key,chosen}=item, box=$('#picked-'+key);
      if (!box) return;
      box.innerHTML=chosen.map(row=>{
        const code=item.link.table.byName.get(row.name)?.length>1?' · '+row.id:'';
        const name=E(row.title+code);
        return btn('enrollDrop:'+key+'-'+row.index,'<span>'+name+'</span>'+icon('close'),'','enrollTag',
          'aria-label="移除'+name+'"');
      }).join('');
      const search=$('[data-filter="'+key+'"]');
      if (search) search.value='';
      $('#enroll-'+key).innerHTML=renderOptions(item);
    }
    function selected(item) {
      if (!item || item.quick) return;
      const index=$('#enroll-'+item.key)?.value;
      if (!index) return;
      const row=item.link.table.rows[Number(index)];
      if (row && !links.unavailable(item.link,row)) return row;
    }
    // 选人不等于改隶。只有确定的归属才提供带入按钮，已有人物的空归属也须主动勾选才可补上。
    function suggestAffiliation() {
      const box=$('#enrollAffiliation');
      if (!box || !editor) return;
      editor.affinity=null;box.hidden=true;box.replaceChildren();
      const feature=editor.type==='factions'?'leader':'commander';
      const person=selected(editor.entries.find(x=>x.key===feature));
      if (!person) return;
      const index=arr(sc().characters).indexOf(person.source);
      if (index<0) return;
      const personal=links.create(sc()).describe('characters.'+index+'.faction');
      if (!personal || personal.lock || personal.suggest || personal.legacy || personal.roster) return;
      const match=links.lookup(personal);
      if (match.empty) {
        const isPlayer=person.source.isPlayer || sc().playerInfo?.characterId!=null && sc().playerInfo.characterId!=='' &&
          String(sc().playerInfo.characterId)===String(person.id);
        if (isPlayer || sc().nativeStart) return;
        editor.affinity={person:person.source,feature};
        box.innerHTML='<label class="enrollAffiliation"><input id="registerAffiliation" type="checkbox">'+
          E(person.title)+'暂未归属，同时登记为'+(feature==='leader'?'本势力':'军队所属势力')+'的人物</label>';
        box.hidden=false;return;
      }
      if (!match.row || match.warning) return;
      const note=E(person.title)+'已登记于'+E(match.row.title);
      if (feature==='leader') {
        box.innerHTML='<small>'+note+'。这里只设首领，不改变其原有归属。</small>';
      } else {
        const field=editor.entries.find(x=>x.key==='faction');
        const row=field?.link.table.rows.find(x=>x.source===match.row.source);
        if (!row || links.unavailable(field.link,row) || field.quick) return;
        const current=selected(field);
        if (current?.source===row.source) return;
        editor.affinity={person:person.source,feature,field,row};
        box.innerHTML=current?'<small>'+note+'。本军归属不同，两者将分别保留。</small>':
          btn('enrollUseFaction','沿用统帅的归属 · '+E(row.title),'right','enrollCarry');
      }
      box.hidden=false;
    }
    function useFaction() {
      if (!editor) return;
      doc.requireCurrent(editor.lease);
      const {field,row,person}=editor.affinity||{};
      if (!field || !row || field.quick || selected(field) || links.unavailable(field.link,row) ||
          selected(editor.entries.find(x=>x.key==='commander'))?.source!==person) throw Error('统帅或军队选择已经变了，请重新核对。');
      const control=$('#enroll-faction'),filter=$('[data-filter="faction"]');
      if (filter) filter.value='';
      const key=String(row.index);
      control.innerHTML=renderOptions(field,'',key);control.value=key;
      suggestAffiliation();control.focus({preventScroll:true});
    }
    function change(control) {
      const item=editor?.entries.find(x=>x.key===control.dataset.enroll);
      if (item && ['leader','commander','faction'].includes(item.key)) suggestAffiliation();
      if (!item || !item.link.multi || control.value==='') return;
      const row=item.link.table.rows[Number(control.value)];
      if (!row || item.chosen.includes(row) || links.unavailable(item.link,row)) return;
      item.chosen.push(row);updatePicks(item);
    }
    function drop(ref) {
      const [key,index]=ref.split('-'), item=editor?.entries.find(x=>x.key===key);
      if (!item?.link.multi) return;
      item.chosen=item.chosen.filter(row=>row.index!==Number(index));
      updatePicks(item);$('#enroll-'+key).focus({preventScroll:true});
    }
    function begin(path,draft,defaults={}) {
      const type=identity(path), actual=draft||registry.draft(sc(),path,'未命名');
      const trialDoc=trial(sc(),path,actual);
      const table=links.create(trialDoc.copy), entries=[];
      const extraKeys=optional[type]||[];
      const keys=type==='position'?['holder']:[...(config[type]||[]),...extraKeys];
      if (type==='cities' && own(actual,'mapRegionId') && !own(actual,'regionId')) keys[1]='mapRegionId';
      if (type==='adminHierarchy' && path==='adminHierarchy') keys.push('factionName');
      for (const key of keys) {
        const link=table.describe(trialDoc.base+'.'+key);
        if (!link || link.legacy || link.roster || link.lock || link.multi && !Array.isArray(actual[key])) continue;
        const canAdd=!!quickPath(sc(),link) && !entries.some(x=>x.canAdd && x.link.kind===link.kind);
        if (!link.table.rows.length && !canAdd && type!=='position') continue;
        const label=type==='parties'&&key==='leader'?'领袖':type==='classes'&&key==='leader'?'代表':
          type==='adminHierarchy'&&key==='commander'?'驻防统帅':labels[key];
        const preset=defaults[key] && link.table.rows.find(row=>row.source===defaults[key] && !links.unavailable(link,row));
        entries.push({link,key,label,canAdd,quick:false,chosen:preset && link.multi?[preset]:[],preset,secondary:extraKeys.includes(key)});
      }
      editor={path,type,entries,lease:doc.adapter.captureLease()};
      const count=type==='military.initialTroops'?['soldiers','兵额','人']:type==='cities'?['population','人口','人']:null;
      if (count) editor.count=count[0];
      const secondary=entries.filter(e=>e.secondary);
      const related=type==='factions'?'leader':type==='military.initialTroops'?'faction':'';
      const form=entries.filter(e=>!e.secondary).map(e=>join(e)+(e.key===related?
        '<div id="enrollAffiliation" role="status" hidden></div>':'')).join('')+(count?'<label class="field">'+count[1]+'（'+count[2]+'）'+
        '<input type="number" min="0" max="10000000000000" step="1" placeholder="暂不填，按 0 登记" inputmode="numeric" id="enrollCount"></label>':'');
      const other=secondary.length?'<details class="enrollExtra"><summary>更多关联 · '+
        E(secondary.map(e=>e.label).join('、'))+'</summary><div class="enrollFields">'+secondary.map(join).join('')+
        (type==='characters'?'<small>取用卷内称谓，不改变官职任免或名册。</small>':'')+'</div></details>':'';
      return form||other?'<div class="enrollFields">'+form+other+'</div>':'';
    }
    function prefill() {
      const applied=[];
      for (const item of editor?.entries || []) {
        if (!item.preset) continue;
        if (item.link.multi) updatePicks(item);
        else {
          const select=$('#enroll-'+item.key), i=String(item.preset.index);
          select.innerHTML=renderOptions(item,'',i);
          select.value=i;
        }
        applied.push(item.label+'「'+item.preset.title+'」');
      }
      suggestAffiliation();
      return applied;
    }
    function action(key) {
      if (!editor) return;
      const item=editor.entries.find(x=>x.key===key);
      if (!item?.canAdd) return;
      const wrap=$('[data-join="'+key+'"]');
      item.quick=!item.quick;
      if (['leader','commander','faction'].includes(item.key)) suggestAffiliation();
      wrap.querySelector('.enrollQuick').hidden=!item.quick;
      wrap.querySelector('.enrollPick').hidden=item.quick;
      wrap.querySelector('.enrollAdd').innerHTML=item.quick?icon('back')+'从名册选取':icon('plus')+'补录'+item.link.label;
      if (item.quick) {
        const field=$('#enrollName-'+key);
        field.value=field.value||wrap.querySelector('[data-filter]')?.value.trim()||'';
        field.focus();
      } else $('#enroll-'+key)?.focus();
    }
    function input(control) {
      if (!editor) return;
      const item=editor.entries.find(x=>x.key===control.dataset.filter);
      if (!item) return;
      const select=$('#enroll-'+item.key);
      // 输入只作过滤，不把检索词写入关联，也不沿用过滤前的隐藏选择。
      select.innerHTML=renderOptions(item,control.value);
      if (['leader','commander','faction'].includes(item.key)) suggestAffiliation();
    }
    function finish(path,item) {
      if (!editor || editor.path!==path) throw Error('新条目所在列表已改变，请重新打开。');
      doc.requireCurrent(editor.lease);
      const {copy,base}=trial(sc(),path,item);
      const extras=[];
      const picks=editor.entries.filter(e=>!e.quick);
      for (const e of picks) {
        if (e.link.multi) {
          if (e.chosen.length) assign(copy,base,e.key,e.chosen.map(row=>({row})));
          continue;
        }
        const index=$('#enroll-'+e.key)?.value;
        if (!index) continue;
        const row=e.link.table.rows[Number(index)];
        if (!row || String(row.index)!==index) throw Error('选择已失效，请重新核对。');
        assign(copy,base,e.key,row);
      }
      // 先补势力，再建人物。只有作者明确勾选时才把二者相连；出错时不提交任何一条。
      const supplements=editor.entries.filter(e=>e.quick).sort((a,b)=>Number(a.link.kind==='person')-Number(b.link.kind==='person'));
      let view=copy;
      for (const quick of supplements) {
        const key=quick.key, input=$('#enrollName-'+key);
        const target=safeAdd[quick.link.kind];
        let other;
        try {other=unique(sc(),target,input.value.trim());} catch (e) { input.focus();throw e; }
        const projected=trial(view,target,other);
        view=projected.copy;
        const link=links.create(view).describe(base+'.'+key);
        const row=link.table.rows.find(r=>r.source===other);
        if (!row) throw Error('未能找到刚补录的条目。');
        if ($('#enrollAlso-'+key)?.checked) {
          const faction=origin(projected.copy,link);
          if (!faction) throw Error('请先选择军队的所属势力，或取消同时登记。');
          giveFaction(projected.copy,projected.base,faction);
        }
        assign(projected.copy,base,key,row);
        extras.push({path:target,item:other});
      }
      if ($('#registerAffiliation')?.checked) {
        const {feature,person}=editor.affinity||{};
        if (!person || selected(editor.entries.find(x=>x.key===feature))?.source!==person)
          throw Error('人选已变化，请重新核对是否登记归属。');
        const link=links.create(view).describe(base+'.'+feature);
        if (!link || !origin(view,link)) throw Error('请先选择军队的所属势力，或取消同时登记。');
        extras.push({kind:'affiliation',feature,person});
      }
      if (editor.count) {
        const input=$('#enrollCount');
        if (!input.validity.valid || !Number.isSafeInteger(Number(input.value))) {input.focus();throw Error('人数请填写不小于 0 的整数。');}
        if (input.value!=='') item[editor.count]=Number(input.value);
      }
      return extras;
    }
    return {begin,action,input,finish,change,drop,prefill,useFaction,clear(){editor=null;},caption:path=>scope[identity(path)]||'条目'};
  }
  global.TM.ScrollEnroll={form,quickPath,createForExisting,origin};
})(window);

