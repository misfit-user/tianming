// 行囊与问对共用一卷。翻看和查找不改变任何勾选，只有在当席确认的原件才随手写的一问送出。
import { h, replaceChildren } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { num } from '../core/numerals.js';
import { juan } from '../kit/index.js';

export function openSatchel({ game, name = '', formal = false, prior = null, chosen = [], source = [], choose }) {
  const desk = !name;
  let handle = null, items = [], active = -1, group = '在手';
  const checked = new Set(chosen);
  const page = h('div.satchel', h('p.sat-empty', '正在点检……'));
  const list = h('div.sat-list.q-scroll.ink', { 'aria-label': '目录' });
  const detail = h('article.sat-detail.q-scroll.ink', { 'aria-label': '原件' });
  const count = h('small.sat-count', { 'aria-live': 'polite' });
  const search = h('input.sat-search', { type:'search', placeholder:'查人名、题名或原文', 'aria-label':'检索行囊', oninput:() => refresh() });
  const tabs = h('div.sat-tabs');
  const offs = [];
  const dlg = juan({
    title:'行囊', note:desk ? '随身所持与曾阅文书' : '当面出示 · '+name,
    width:'min(78rem, 88vw)', height:'min(45rem, 82vh)', content:page,
    actions:desk ? [] : [
      { label:'不出示', onclick:() => accept([]) },
      { label:'选定原件', onclick:() => accept([...checked].sort((a,b)=>a-b)) }
    ],
    onClosing() {
      for (const off of offs) off();
      list.replaceChildren(); detail.replaceChildren(); page.replaceChildren();
      items=[]; handle=null;
    }
  });
  for (const ev of ['game:left','game:entered','game:advanced','view:changed','clock:monthly:start']) {
    offs.push(bus.on(ev, () => dlg.close('cancel')));
  }
  function accept(ids) {
    if (dlg.closing) return;
    if (!handle || (ids.length && !handle.read()) || ids.some(i=>!items[i] || items[i].reason) || !choose(handle,ids)) {
      dlg.close('cancel');
      bus.emit('kernel:toast',{text:'此席或原件已变，请重新点检。'});
      return;
    }
    dlg.close('ok');
  }
  function renderDetail() {
    const row=items[active];
    detail.scrollTop=0;
    if (!row) {
      replaceChildren(detail,h('p.sat-empty',search.value.trim() ? '这一栏没有相符的记录。' :
        group==='在手' ? '尚无可核对的随身物件或文书。' : '尚无人当面呈阅来书。'));
      return;
    }
    const viewOnly=row.group==='曾阅';
    const seal=h('span.sat-seal'+(viewOnly?'.seen':''),row.group);
    const mail=row.sent || row.kind==='随疏原帖';
    const when=row.turn?'第'+num(row.turn)+'回　':'';
    const trail=row.sent ? h('div.sat-road',
      h('span','第'+num(row.sent)+'回寄出'),h('span','第'+num(row.received)+'回收讫'),
      row.kind==='查获复信' || viewOnly?h('span','第'+num(row.turn)+'回'+(viewOnly?'呈阅':'查获')):null) : null;
    const shown=row.shown.slice().sort((a,b)=>b.at-a.at).map(x=>'第'+num(x.at)+'回向'+x.name+'出示');
    const recent=shown.length>2 ? h('details.sat-history',
      h('summary','曾向'+num(shown.length)+'人出示 · 最近在第'+num(Math.max(...row.shown.map(x=>x.at)))+'回'),
      shown.map(s=>h('p',s))) :
      shown.length?h('small.sat-shown',shown.join('、')):null;
    const footer=h('div.sat-rule',h('div',h('span',row.reason||row.rule),recent));
    if (!desk && !row.reason) {
      const ix=active;
      const box=h('input',{type:'checkbox',checked:checked.has(ix),onchange:()=>{
        if (box.checked) checked.add(ix); else checked.delete(ix);
        paint();
      }});
      footer.append(h('label.sat-check',box,'选入本问'));
    }
    replaceChildren(detail,h('header',h('div',h('small',row.kind),
      h('h3',mail||row.kind==='实物'?row.title:'《'+row.title+'》'),h('p',(row.sent?'':when)+row.from)),seal),trail,
      h('div.sat-original.q-scroll.ink',row.body),footer);
  }
  function paint() {
    for (const el of list.querySelectorAll('.sat-row')) {
      const ix=Number(el.dataset.ix);
      el.setAttribute('aria-pressed',String(ix===active));
      el.classList.toggle('marked',checked.has(ix));
    }
    count.textContent = desk ? (group==='在手'?'可在问对时挑选原件。':'原件仍归他人，不能转示。') :
      (checked.size?'已选'+num(checked.size)+'件':'尚未选件')+(formal?' · 朝中可能有人旁听':' · 原件只随本问，对方可记得见过');
  }
  function refresh() {
    const keyword=search.value.trim().toLowerCase();
    const visible=items.map((row,i)=>({row,i})).filter(({row})=>row.group===group &&
      (!keyword || [row.kind,row.title,row.from,row.body].some(x=>x.toLowerCase().includes(keyword))));
    // 从原折召见时把眼前这份排在前面，绝不代勾。
    if (source.length) {
      const rank=({row})=>source.some(doc=>doc.类别===row.kind && doc.原文===row.body) ? 0 : 1;
      visible.sort((a,b)=>rank(a)-rank(b));
    }
    if (!visible.some(x=>x.i===active)) active=visible[0]?.i ?? -1;
    for (const tab of tabs.children) tab.setAttribute('aria-pressed',String(tab.dataset.group===group));
    replaceChildren(list,visible.map(({row,i})=>{
      const turn=row.sent?'第'+num(row.sent)+'回寄':row.turn?'第'+num(row.turn)+'回':'';
      const note=row.sent || row.kind==='随疏原帖' ? row.body : row.from;
      return h('button.sat-row',{type:'button',dataset:{ix:String(i)},onclick:()=>{
        active=i;paint();renderDetail();
      }},h('span.sat-idx',h('b',row.kind),h('small',turn),h('i','已选')),
      h('strong',row.title),h('small',!desk && row.reason && group==='在手'?row.reason:note));
    }));
    list.scrollTop=0;
    paint();renderDetail();
  }
  async function fill() {
    const loaded=prior || await game.satchel.open(name);
    if (dlg.closing) return;
    handle=loaded;
    const fresh=handle?.read();
    if (!fresh) throw new Error('行囊已失效');
    items=fresh;
    if (checked.size) active=chosen[0];
    for (const g of ['在手','曾阅']) {
      tabs.append(h('button',{type:'button',dataset:{group:g},onclick:()=>{
        if (group!==g) {group=g;active=-1;refresh();}
      }},g,h('span',num(items.filter(x=>x.group===g).length))));
    }
    replaceChildren(page,h('div.sat-head',tabs,search,count),h('div.sat-panes',list,detail));
    refresh();
  }
  fill().catch(()=>{
    if (!dlg.closing) replaceChildren(page,h('p.sat-empty','此时无法核对行囊，请回本位再看。'));
  });
  return dlg;
}
