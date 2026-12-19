// 史官实录：一回合一卷。卷首记第几回合、何时、本回总括；分卷翻看——实录、时政记、正文、后人戏说、人事、诏令与回响。
// 推演之后自动展开最新一回；右列「史」、案上史册也开此卷。可前后翻回合。数据经 game.select.annal(idx)。
import { h, replaceChildren } from '../core/dom.js';
import { num } from '../core/numerals.js';
import { juan } from '../kit/index.js';
import { hant } from '../core/hant.js';

export const EDICT_LABEL = { political: '政令', military: '军令', diplomatic: '外交', economic: '经济', personnel: '人事', other: '其他', pol: '政令', mil: '军令', dip: '外交', eco: '经济', oth: '其他', xinglu: '行止' };

// onArchive(id)：卷尾「入史馆」，在四库总册里打开这一回的史记
export function openAnnals({ game, profile, idx = null, onArchive, onOriginalCourier, onOriginalCarry }) {
  const t = profile().annals;
  let cur = game.select.annal(idx);
  const body = h('div.an');
  let vol = 'shilu';
  let j = null, proofOpen = false, reviewOpen = false, courierOpen = false, carryOpen = false, failureOpen = false, invalidated = false;
  const proof = h('div.an-proof',{hidden:true});
  const review = h('div.an-review-proof',{hidden:true});
  const courier = h('div.an-courier-proof',{hidden:true});
  const carry = h('div.an-carry-proof',{hidden:true});
  const failure = h('div.an-failure-proof',{hidden:true});
  const clearProof = () => {
    for(const node of [proof,review,courier,carry,failure]){node.hidden=true;replaceChildren(node);}
  };
  const readProof = audit => invalidated || !cur ? null : game.refereeTrial?.readPublicAnnals?.(cur.idx,cur.turn,audit);
  function renderProof() {
    const fact=readProof();
    if(!fact){proof.hidden=true;replaceChildren(proof);return;}
    proof.hidden=false;
    replaceChildren(proof,proofOpen?
      h('section.an-page', h('h5','原账旁证'),h('p',fact),
        readProof(true)===true?h('p','本件已独立核账。'):null,
        h('small','只据原公开诏令及真实回执；记的是当时，不是现在名额。')):
      h('button.q-yapai',{type:'button',onclick:()=>{
        if(invalidated||j?.closing)return;
        proofOpen=true;
        renderProof(); // recheck at the click, never keep a copy of the fact
      }},'查看本回合公开实账'));
  }

  function renderReview() {
    const facts=invalidated||!cur?null:game.refereeTrial?.readPublicReviewAnnals?.(cur.idx,cur.turn);
    if(!facts?.length){review.hidden=true;replaceChildren(review);return;}
    review.hidden=false;
    replaceChildren(review,reviewOpen?
      h('section.an-page', h('h5','到期提醒签收'),
        h('ul.an-list',facts.map(x=>h('li',x.title+'：原定第 '+x.day+' 日，实到第 '+x.resolvedDay+' 日。'))),
        h('small','裁判只签收提醒，本回未处置原案。')):
      h('button.q-yapai',{type:'button',onclick:()=>{
        if(invalidated||j?.closing)return;
        reviewOpen=true;
        renderReview();
      }},'查看本回合到期提醒签收'));
  }

  function renderCarry() {
    const mayOpen=carryOpen&&typeof onOriginalCarry==='function';
    const facts=invalidated||!cur?null:game.refereeTrial?.readPublicCarryAnnals?.(cur.idx,cur.turn,mayOpen);
    if(!facts?.length){carry.hidden=true;carryOpen=false;replaceChildren(carry);return;}
    carry.hidden=false;
    replaceChildren(carry,carryOpen?
      h('section.an-page',h('h5','本回合公开留案'),
        h('ul.an-list',facts.map(x=>h('li',x.title+(x.raisedTurn===null?'':'（第 '+x.raisedTurn+' 回合立案）'),
          mayOpen&&x.token?h('button.q-yapai',{type:'button',onclick:()=>{
            if(invalidated||j?.closing)return;
            const read=game.refereeTrial?.takeOriginalCarry?.(x.token);
            if(!read){renderCarry();return;}
            j.close('original-carry');
            onOriginalCarry(read);
          }},'查看时政原件'):null))),
        h('small','尚未办结；须按现仍公开的原案再核。')):
      h('button.q-yapai',{type:'button',onclick:()=>{
        if(invalidated||j?.closing)return;
        carryOpen=true;renderCarry();
      }},'查看本回合公开留案'));
  }

  function renderFailure() {
    const facts=invalidated||!cur?null:game.refereeTrial?.readPublicFailureAnnals?.(cur.idx,cur.turn);
    if(!facts?.length){failure.hidden=true;failureOpen=false;replaceChildren(failure);return;}
    failure.hidden=false;
    replaceChildren(failure,failureOpen?
      h('section.an-page',h('h5','本回合公开未成'),
        h('ul.an-list',facts.filter(x=>x.reason==='no-reconciled-record').map(x=>
          h('li',x.title+'：结案核退回后，仍没有可核的原账回执。'))),
        h('small','没有处置这些原案，不算办结。')):
      h('button.q-yapai',{type:'button',onclick:()=>{
        if(invalidated||j?.closing)return;
        failureOpen=true;renderFailure();
      }},'查看本回合公开未成原因'));
  }

  function renderCourier() {
    const mayOpen=courierOpen&&typeof onOriginalCourier==='function';
    const facts=invalidated||!cur?null:game.refereeTrial?.readPublicCourierAnnals?.(cur.idx,cur.turn,mayOpen);
    if(!facts?.length){courier.hidden=true;replaceChildren(courier);return;}
    courier.hidden=false;
    replaceChildren(courier,courierOpen?
      h('section.an-page',h('h5','官驿送达凭据'),
        h('ul.an-list',facts.map(x=>h('li','日序 '+x.dispatchDay+' 实寄，预计 '+x.expectedDay+' 到，日序 '+x.checkedDay+' 核到已送达。',
          mayOpen&&x.token?h('button.q-yapai',{type:'button',onclick:()=>{
            if(invalidated||j?.closing)return;
            const locate=game.refereeTrial?.takeOriginalCourier?.(x.token);
            if(!locate){renderCourier();return;}
            j.close('original-courier');
            onOriginalCourier(locate);
          }},'打开原信'):null))),
        h('small','只有驿信送达，未取得收函人回书或承办回报，不算办结。')) :
      h('button.q-yapai',{type:'button',onclick:()=>{
        if(invalidated||j?.closing)return;
        courierOpen=true;renderCourier();
      }},'查看本回合官驿送达'));
  }

  function vols(a) {
    return [
      ['shilu', '实录', a.shilu],
      ['shizhengji', '时政记', a.shizhengji],
      ['zhengwen', '正文', a.zhengwen],
      ['houren', '后人戏说', a.houren],
      ['personnel', '人事', a.personnel.length ? a.personnel : ''],
      ['edicts', t.orders, a.edicts.length || a.edictReports.length ? 1 : '']
    ].filter(([, , v]) => v && (typeof v !== 'string' || v.trim()));
  }

  function scroller() {
    return j && j.body.querySelector('.xin > .content');
  }
  function tabsPinY(sc) {
    if (!sc) return 0;
    const tEl = body.querySelector('.an-tabs');
    const prev = tEl && tEl.previousElementSibling;
    if (!prev) return 0;
    const padTop = parseFloat(getComputedStyle(sc).paddingTop) || 0;
    const gap = parseFloat(getComputedStyle(body).rowGap) || 0;
    return Math.max(0, Math.round(prev.getBoundingClientRect().bottom - body.getBoundingClientRect().top + padTop + gap));
  }

  function render({ scrollMode = 'keep' } = {}) {
    const sc = scroller();
    const prevPin = scrollMode === 'tab' ? tabsPinY(sc) : 0;
    const wasPast = !!(sc && prevPin > 0 && sc.scrollTop >= prevPin);
    if (!cur) { replaceChildren(body, h('p.an-none', '史馆尚无一卷。推演一回之后，此处便有实录。')); return; }
    const a = cur;
    const vs = vols(a);
    if (!vs.find(([k]) => k === vol)) vol = vs.length ? vs[0][0] : '';
    const tabs = h('div.an-tabs', vs.map(([k, label]) => h('button' + (k === vol ? '.on' : ''), { type: 'button', onclick: () => { vol = k; render({ scrollMode: 'tab' }); } }, label)));
    let page;
    if (vol === 'personnel') page = h('ol.an-list', a.personnel.map((t) => h('li', t)));
    else if (vol === 'edicts') page = h('div',
      a.edicts.length ? h('section', h('h5', t.ownOrders), a.edicts.map(([k, v]) => h('p.an-edict', h('b', (k === 'decree' ? t.decree : EDICT_LABEL[k] || k) + '　'), v))) : null,
      a.edictReports.length ? h('section', h('h5', t.echo), h('ol.an-list', a.edictReports.map((x) => h('li', x)))) : null);
    else {
      const text = (vs.find(([k]) => k === vol) || [, , ''])[2];
      page = prose(vol === 'shilu' ? hant(text) : text, vol);   // 实录用刻本字：先按词转繁体（core/hant.js）
    }
    replaceChildren(body,
      h('header.an-head', h('b', hant(a.title || a.time)), a.title ? h('small', a.time) : null, a.summary ? h('p', a.summary) : null),
      a.playerInner ? h('p.an-inner', a.playerInner) : null,
      tabs, h('div.an-page.ink', page), proof, review, courier, carry, failure);
    renderProof();renderReview();renderCourier();renderCarry();renderFailure();
    if (j) j.body.querySelector('.tiantou small') && (j.body.querySelector('.tiantou small').textContent = `第${num(a.turn)}回合 · 第${num(a.idx + 1)}卷共${num(a.total)}卷`);
    if (sc) {
      if (scrollMode === 'top') sc.scrollTop = 0;
      else if (scrollMode === 'tab' && wasPast) sc.scrollTop = tabsPinY(sc);
    }
    edges();
  }
  // 一段一段：段首【某事】提作朱色小题（时政记按事分段，原先方括号连着正文挤在一处）
  function prose(text, cls) {
    return h('div.an-text.' + cls, String(text || '').split(/\n+/).map((s) => s.trim()).filter(Boolean).map((s) => {
      const m = s.match(/^【([^】]{1,16})】\s*/);
      return h('p', m ? [h('b.an-tag', m[1]), s.slice(m[0].length)] : s);
    }));
  }
  // 翻到头、翻到尾，前一回／后一回灰着（原先只一卷也照样亮着，点了没反应）
  function edges() {
    if (!j) return;
    const [prev, next] = j.el.querySelectorAll('footer .q-yapai');
    if (prev) prev.disabled = !cur || cur.idx <= 0;
    if (next) next.disabled = !cur || cur.idx >= cur.total - 1;
  }
  function go(d) {
    if (!cur) return;
    const n = game.select.annal(cur.idx + d);
    if (n && n.idx !== cur.idx) { cur = n; proofOpen=false; reviewOpen=false; courierOpen=false; carryOpen=false; failureOpen=false; render({ scrollMode: 'top' }); }
  }
  const unsubscribe=[];
  render();
  j = juan({
    title: t.title, note: cur ? `第${num(cur.turn)}回合 · 第${num(cur.idx + 1)}卷共${num(cur.total)}卷` : '', width: '60rem', height: 'min(52rem, 88vh)', content: body,
    onClosing:()=>{
      invalidated=true;
      clearProof();
      unsubscribe.splice(0).forEach(off=>off());
    },
    actions: [{ label: '前一回', onclick: () => go(-1) }, { label: '后一回', onclick: () => go(1) },
      ...(onArchive ? [{ label: `入${t.archive}`, onclick: ({ close }) => { const id = cur ? `shiji-${cur.idx}` : ''; close('ok'); onArchive(id); } }] : [])]
  });
  edges();
  if(typeof game.refereeTrial?.readPublicAnnals==='function'&&typeof game.on==='function'){
    for(const name of ['view:changed','game:entered','game:left'])
      unsubscribe.push(game.on(name,()=>{invalidated=true;clearProof();}));
    for(const name of ['game:changed','game:advanced'])
      unsubscribe.push(game.on(name,()=>{if(!invalidated){renderProof();renderReview();renderCourier();renderCarry();renderFailure();}}));
  }
  // ←→ 翻前后一回（照老史记弹窗）：只在本卷居最上、且不在输入框里时
  const onKey = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) return;
    if ([...document.querySelectorAll('.q-juan-veil')].pop() !== j.el) return;
    e.preventDefault();
    go(e.key === 'ArrowLeft' ? -1 : 1);
  };
  window.addEventListener('keydown', onKey);
  j.closed.then(() => window.removeEventListener('keydown', onKey));
  return j;
}
