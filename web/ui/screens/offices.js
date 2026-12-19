// 官：职官志。一本绫裱册页：左页择廷（外朝、内朝、地方）与组，列衙署（员额、实在、缺）；右页是所选衙署的职官表——
// 品级、官名、员额、在任者（忠智政军、赴任），以及任命、改换、廷推、罢免、弹劾、荫子、荐贤；本回合已下的任命挂「待下诏书」可撤。
// 任命择人一卷（胜任度、忠诚门槛、标签、警示），已有官职者另问辞旧就新或兼任。经 game.offices（adapter/offices.js）。
import { h, replaceChildren } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { num } from '../core/numerals.js';
import { qianzi, juan, zhou, yapaiOff } from '../kit/index.js';

const toast = (text) => bus.emit('kernel:toast', { text });
const TAGS = { vacant: '无官', civil: '文', military: '武', loyal: '忠', remote: '外地' };
const FILTERS = [['all', '全部'], ['civil', '文'], ['military', '武'], ['loyal', '忠'], ['vacant', '无官'], ['remote', '外地']];

// role()：此身份能做什么（screens/desk.js）——任命、廷推、罢免、荫子、荐贤只元首一档有；余者对在任官只列身份相符的（劾奏），灰着写缘由
export function createOffices({ root, game, profile, onPerson, role = () => ({ sovereign: true, ro: '' }) }) {
  const O = game.offices;
  let court = 'central';
  let group = 'all';
  let picked = null;           // 选中的衙署路径
  let opened = false, receiptAsk = null, dispatchAsk = null, dispatchOffer = null, intakeAsk = null, paymentAsk = null;

  const sum = h('small');
  const courts = qianzi(O.COURTS.map(([value, label]) => ({ value, label })), { value: court, onchange: (v) => { court = v; group = 'all'; picked = null; renderLeft(); } });
  const groupBox = h('div.of-groups');
  const deptList = h('div.of-depts.q-scroll.ink');
  // Shared button/tab CSS sets its own display, overriding the browser's
  // default [hidden] rule. Apply the hidden state on these nodes themselves.
  const setVisible = (el, show) => { el.hidden = !show; el.style.display = show ? '' : 'none'; };
  const requestCount = h('small', { role: 'status' });
  setVisible(requestCount,false);
  const readiness = h('small', { role: 'status' });
  const dispatch = h('button.q-yapai',{type:'button',onclick:openDispatch},'递交原公库请示');
  setVisible(dispatch,false);
  const prep = h('div.of-groups', h('button.q-yapai', { type:'button', onclick: checkPreparation }, '核对公库请示'), readiness,dispatch);
  setVisible(prep,false);
  const acknowledge = h('button.q-yapai', { type:'button', onclick: confirmReceipt }, '确认收到实付回执');
  setVisible(acknowledge,false);
  const intake=h('button.q-yapai',{type:'button',onclick:acceptOriginal},'受理原公库请示');
  setVisible(intake,false);
  const pay=h('button.q-yapai',{type:'button',onclick:payOriginal},'按原案亲拨');
  setVisible(pay,false);
  const left = h('section.ce-leaf.left.of-left', h('header.ce-head', h('h2', '职官志'), sum), requestCount, acknowledge, intake, pay, prep, h('div.of-courts', courts), groupBox, deptList);
  const right = h('section.ce-leaf.right.of-right');
  const shut = h('button.ce-close.q-yapai', { type: 'button', onclick: () => hide() }, '合册');
  const book = h('div.ce-book', h('div.ce-ling'), left, h('div.ce-gutter'), right, shut);
  const ov = h('div.ce-ov.of-ov', { role: 'dialog', 'aria-label': '职官志' }, book);
  ov.addEventListener('pointerdown', (e) => { if (e.target === ov) hide(); });
  root.append(ov);

  function prepareHere() {
    return game.perspective?.()?.previewing === false && !game.refereeTrial?.isWorld?.();
  }
  function checkPreparation() {
    if (!opened || !prepareHere()) return;
    if (dispatchAsk) return;
    clearDispatch();
    const status = O.checkPublicTransferPreparation?.();
    if (status==='check-ready') dispatchOffer=O.offerPublicTransferDispatch?.()||null;
    setVisible(dispatch,!!dispatchOffer);
    const notes = {
      'native-clock-required':'原请示须由日拍按实际到期日投递；传统回合仍可使用原有书札。',
      'no-material':'本位没有可引用的原材料。',
      'no-matter':'本位有材料，但未找到带正式用途和指向的公库事项。',
      'missing-terms':'事项缺明确用途、两库、金额或所属；不能按正文猜。',
      'unverified-material':'事项与原材料、版本或实体两库未能互证。',
      'no-recipient':'尚未核见在任并有对应辖权的承办席。',
      'recipient-matter-unavailable':'原事项尚未证实可由承办人查阅；本人可读或附件公开不算送达。',
      'several-matters':'已有不止一件可能事项，应先明确哪一件。',
      'several-recipients':'有多个可能的承办席，不能代选。',
      'check-ready':'核得一件材料、两库及承办席；这不是送达或付款授权。',
    };
    readiness.textContent = Object.hasOwn(notes,status) ? notes[status] : '当前本位或账册不能核对。';
  }
  function clearDispatch() {
    dispatchAsk?.close('changed');
    if(dispatchOffer)O.cancelPublicTransferDispatch?.(dispatchOffer.token);
    dispatchOffer=null;
    setVisible(dispatch,false);
  }
  function openDispatch() {
    if(!opened||!prepareHere()||dispatchAsk||!dispatchOffer)return;
    const offer=dispatchOffer;
    dispatchOffer=null;
    setVisible(dispatch,false);
    const body=h('div',h('p',offer.position+'拟向'+offer.recipient+'（'+offer.recipientOffice+'）递呈原请示。'),
      h('p','用途：'+offer.purpose+'。由'+offer.source+'至'+offer.destination+'，请额 '+num(offer.amount)+'。'),
      h('p','只递呈原请示，仍须送达和承办人核办，不等于准拨或付款。'));
    const ask=juan({title:'核实后递呈公库请示',width:'32rem',content:body,
      onClosing(){O.cancelPublicTransferDispatch?.(offer.token);dispatchAsk=null;replaceChildren(body);},
      actions:[{label:'确认递交',onclick:({close})=>{
        if(dispatchAsk!==ask||ask.closing||!opened||!prepareHere())return;
        const sent=O.confirmPublicTransferDispatch?.(offer.token);
        close('ok');
        renderRequests(true);
        toast(sent==='sent'?'原请示已递出，在途待承办；尚未准拨或付款。':'原案、职任或承办席已变，请重新核对。');
      }}]});
    dispatchAsk=ask;
  }
  function confirmReceipt() {
    if (!opened || !prepareHere() || receiptAsk || acknowledge.hidden) return;
    const token = game.act?.offerOfficeReceiptAcknowledgement?.();
    if (!token) { renderRequests(true); return; }
    const body = h('p', '只告诉原承办人，这张实付回执已经收到。不确认足额或满意，也不会再拨款。');
    const ask = juan({ title:'确认收悉？', width:'30rem', content:body,
      onClosing() { receiptAsk = null; replaceChildren(body); },
      actions:[{label:'确认收悉',onclick:({close})=>{
        if (receiptAsk !== ask || ask.closing || !opened || !prepareHere()) return;
        close('ok');
        const sent=game.act?.acknowledgeOfficeReceipt?.(token);
        if(opened&&prepareHere()){
          renderRequests(true);
          toast(sent==='sent'?'收悉回复已递出，尚待对方收到。':'原实付回执或当前本位已变，请重新核对。');
        }
      }}] });
    receiptAsk = ask;
  }
  function acceptOriginal() {
    if(!opened||!prepareHere()||intakeAsk||intake.hidden)return;
    const offer=O.offerOriginalOfficeAcceptance?.();
    if(!offer){renderRequests(true);return;}
    const body=h('div',h('p',offer.position+'在第 '+num(offer.day)+' 日收到'+offer.requester+'的原请示。'),
      h('p','用途：'+offer.purpose+'；原请额 '+num(offer.amount)+'。'),
      h('p','只按原有依据受理并回函。受理不等于拨付，不新增准拨许可或改变原条件。'));
    const ask=juan({title:'受理收到的原公库请示',width:'32rem',content:body,
      onClosing(){O.cancelOriginalOfficeAcceptance?.(offer.token);intakeAsk=null;replaceChildren(body);},
      actions:[{label:'确认受理',onclick:({close})=>{
        if(intakeAsk!==ask||ask.closing||!opened||!prepareHere())return;
        const signed=O.confirmOriginalOfficeAcceptance?.(offer.token);
        close('ok');renderRequests(true);
        toast(signed==='sent'?'受理回函已递出；尚未送达或拨付。':'原请示、现任职掌或条件已变，未受理。');
      }}]});
    intakeAsk=ask;
  }
  function payOriginal() {
    if(!opened||!prepareHere()||paymentAsk||pay.hidden)return;
    const offer=O.offerOriginalOfficePayment?.();
    if(!offer){renderRequests(true);return;}
    const body=h('div',h('p','第 '+num(offer.day)+' 日，'+offer.requester+'的原请示已到履职日。'),
      h('p','用途：'+offer.purpose+'；从'+offer.source+'到'+offer.destination+'，原额 '+num(offer.amount)+'。'),
      h('p','只拨已确认的原额，不拆批、不改库。确认后两库实付，原回执另在途中。'));
    const ask=juan({title:'实付前核对原公库请示',width:'32rem',content:body,
      onClosing(){O.cancelOriginalOfficePayment?.(offer.token);paymentAsk=null;replaceChildren(body);},
      actions:[{label:'确认实付',onclick:({close})=>{
        if(paymentAsk!==ask||ask.closing||!opened||!prepareHere())return;
        const signed=O.confirmOriginalOfficePayment?.(offer.token);
        close('ok');renderRequests(true);
        toast(signed==='paid'?'原额已实付；此笔回执已递出，仍在途中。':'未实付：职任、原材料、库账或原额未能核对。');
      }}]});
    paymentAsk=ask;
  }
  function renderRequests(show) {
    if (receiptAsk) receiptAsk.close('changed');
    intakeAsk?.close('changed');
    paymentAsk?.close('changed');
    setVisible(pay,show&&prepareHere()&&O.canPayOriginalOfficeRequest?.()===true);
    setVisible(intake,show&&prepareHere()&&O.canAcceptOriginalOfficeRequest?.()===true);
    clearDispatch();
    setVisible(prep,show && prepareHere());
    readiness.textContent = '';
    const data = show && game.perspective?.()?.previewing === false ? O.ownPublicTransferRequests?.() : null;
    const n = data?.submitted;
    setVisible(acknowledge,show && prepareHere() && data?.canAcknowledge === 1);
    setVisible(requestCount,!!n);
    const replies = data ? [['accepted','受理'],['conditional','有条件'],['deferred','暂缓'],['rejected','退回']]
      .flatMap(([key,label]) => data[key] ? [`${label}${num(data[key])}件`] : []) : [];
    const received = replies.length ? `已收回函：${replies.join('、')}。` : '';
    const paid = data?.paidReceipts ? `其中${num(data.paidReceipts)}件已收可核实付凭据，可能只拨了部分。` : '';
    requestCount.textContent = n ? `本位已提出${num(n)}件公库请示。${received}提出与回函不代表准拨或实付。${paid}` : '';
  }

  // ---------- 左页 ----------
  function renderLeft() {
    renderRequests(true);
    const gs = O.groups(court);
    replaceChildren(groupBox, gs.map((g) => h('button' + (g.key === group ? '.on' : ''), { type: 'button', title: g.note, onclick: () => { group = g.key; picked = null; renderLeft(); } }, g.name)));
    const ds = O.departments(court, group);
    const t = ds.reduce((a, d) => ({ head: a.head + d.total.head, actual: a.actual + d.total.actual, vacant: a.vacant + d.total.vacant }), { head: 0, actual: 0, vacant: 0 });
    // 一项一段不折开（小屏上「缺零」原先折成「缺／零」）
    replaceChildren(sum, ...[`${num(ds.length)}署`, `员${num(t.head)}`, `缺${num(t.vacant)}`].flatMap((x, i) => (i ? [' · ', h('span', x)] : [h('span', x)])));
    if (!picked || !ds.some((d) => d.path[0] === picked[0])) picked = ds[0] ? ds[0].path : null;
    replaceChildren(deptList, ds.length ? ds.map((d) => h('button.of-dept' + (picked && d.path[0] === picked[0] ? '.on' : ''), { type: 'button', title: d.desc, onclick: () => { picked = d.path; renderLeft(); } },
      h('b', d.name), h('small', `员${num(d.total.head)}　在${num(d.total.actual)}`), d.total.vacant ? h('em', `缺${num(d.total.vacant)}`) : null)) : [h('p.ce-unk', '此组无衙署')]);
    renderRight();
  }

  // ---------- 右页 ----------
  function renderRight() {
    const d = picked && O.department(picked);
    if (!d) { replaceChildren(right, h('p.ce-unk', '未择衙署')); return; }
    replaceChildren(right, h('header.of-title', h('h3', d.name), h('small', `员额${num(d.total.head)} · 实在${num(d.total.actual)} · 缺${num(d.total.vacant)}`)),
      d.desc ? h('p.of-desc', d.desc) : null, deptBody(d, 0));
  }
  function deptBody(d, depth) {
    return h('div.of-body',
      d.positions.length ? h('div.of-table', d.positions.map((p) => posRow(p))) : null,
      d.subs.map((s) => h('section.of-sub' + (depth ? '.deep' : ''), h('h4', s.name, h('small', `员${num(s.total.head)}　缺${num(s.total.vacant)}`)), s.desc ? h('p.of-desc', s.desc) : null, deptBody(s, depth + 1))));
  }
  function posRow(p) {
    const holder = p.holders[0];
    const R = role();
    let acts = R.sovereign ? [
      h('button.q-yapai', { type: 'button', onclick: () => openPicker(p) }, holder ? '改换' : '任命'),
      p.level <= 6 ? h('button.q-yapai', { type: 'button', onclick: () => openTingtui(p) }, '廷推') : null,
      holder ? h('button.q-yapai', { type: 'button', onclick: () => run(() => O.dismiss(p, holder.name)) }, '罢免') : null,
      holder ? h('button.q-yapai.danger', { type: 'button', onclick: () => openImpeach(p, holder.name) }, '弹劾') : null,
      holder && p.level <= 6 ? h('button.q-yapai', { type: 'button', title: '三品以上荫一子入仕（候选）', onclick: () => run(() => O.menyin(holder.name)) }, '荫子') : null,
      holder && p.level <= 8 ? h('button.q-yapai', { type: 'button', title: '五品以上荐一布衣贤才（候选）', onclick: () => run(() => O.jianbi(holder.name)) }, '荐贤') : null
    ] : holder && holder.name !== R.self ? (R.acts.office || []).map(([label, note]) => yapaiOff(label, R.off, { note })) : [];
    if (R.sovereign && R.ro) acts = acts.filter(Boolean).map((b) => yapaiOff(b.textContent, R.ro));
    return h('article.of-pos' + (p.vacant ? '.vacant' : ''),
      h('div.of-rank', p.rank || '—'),
      h('div.of-name', h('b', { title: p.duties }, p.name), h('small', `额${num(p.head)}　在${num(p.actual)}${p.vacant ? '' : ''}`), p.vacant ? h('em', `缺${num(p.vacant)}`) : p.byRule ? h('em', '按制不除') : null),
      h('div.of-holders', p.holders.length ? p.holders.map((x) => h('button.of-holder' + (x.travel ? '.travel' : ''), { type: 'button', onclick: () => onPerson && onPerson(x.name), title: [x.location, x.party].filter(Boolean).join(' · ') },
        // 忠诚是人心：元首见、本人见，余者不列（所知之律，同列传）
        // 年齿与四项各成一段，窄栏里只在段与段之间折行（原先「忠五十／五」折在数字中间）
        h('b', x.name), x.travel ? h('em', '赴任') : x.arrival ? h('em', '第 '+num(x.arrival.day)+' 日到任') : null, h('small', [x.age ? `${num(x.age)}岁` : '', R.sovereign || x.name === R.self ? `忠${num(x.loyalty)}` : '', `智${num(x.int)}`, `政${num(x.adm)}`, `军${num(x.mil)}`]
          .filter(Boolean).flatMap((t, i) => (i ? [' ', h('span', t)] : [h('span', t)])))))
        : h('span.of-empty', p.unnamed ? `在岗${num(p.unnamed)}人·姓名未详` : p.byRule ? '按制不除·空着不算缺官' : '此职无人·政务停滞'),
        p.pending ? h('div.of-pending', h('span', `待下${profile().annals.decree}`), h('i', p.pending.line), R.sovereign && !R.ro ? h('button', { type: 'button', onclick: () => run(() => O.undo(p)) }, '撤销') : null) : null),
      h('div.of-acts', acts));
  }
  function run(f) {
    try { f(); } catch (e) { toast(e.message); }
    renderLeft();
  }

  // ---------- 任命择人 ----------
  function openPicker(p) {
    let data;
    try { data = O.candidates(p); } catch (e) { toast(e.message); return; }
    let filter = 'all', q = '';
    const list = h('div.of-cands');
    const need = data.need;
    const draw = () => {
      const rows = data.list.filter((c) => (filter === 'all' || c.tags.includes(filter)) && (!q || `${c.name}${c.title}${c.party}${c.location}`.includes(q))).slice(0, 80);
      replaceChildren(list, rows.length ? rows.map((c) => h('button.of-cand', { type: 'button', onclick: () => choose(c) },
        h('span.medal' + (c.top ? '.m' + c.top : ''), c.top ? ['', '甲', '乙', '丙'][c.top] : ''),
        h('span.who', h('b', c.name), h('small', [c.title || '无官', c.age ? `${num(c.age)}岁` : '', c.location].filter(Boolean).join(' · '))),
        h('span.match', h('i', { style: { width: `${c.match}%` } }), h('small', `胜任${num(c.match)}`)),
        h('span.stats', `忠${num(c.loyalty)} 智${num(c.int)} 政${num(c.adm)} 军${num(c.mil)}`),
        h('span.tags', c.tags.map((t) => h('em', TAGS[t] || t)), c.warnings.map((t) => h('em.warn', t)), c.travelDays ? h('em', `赴任约${num(c.travelDays)}日`) : null)))
        : [h('p.ce-unk', '无人合此')]);
    };
    const search = h('input.ce-search', { type: 'search', placeholder: '检人名、官职、党派、地点', oninput: () => { q = search.value.trim(); draw(); } });
    const fq = qianzi(FILTERS.map(([value, label]) => ({ value, label })), { value: 'all', onchange: (v) => { filter = v; draw(); } });
    let j = null;
    const choose = (c) => {
      const go = (mode) => { j.close('ok'); run(() => O.appoint(p, c.name, mode)); };
      if (c.holdsPost && c.holdsPost !== p.name) {
        const k = juan({ title: '一身两职', note: c.name, width: '28rem', content: h('div.au-pick',
          h('p.of-ask', `${c.name}现任${c.holdsPost}，新授${p.dept}${p.name}。`),
          h('button.au-pick-row', { type: 'button', onclick: () => { k.close('ok'); go('resign'); } }, h('b', '辞旧就新'), h('small', `免去原职${c.holdsPost}，全力赴任新职`)),
          h('button.au-pick-row', { type: 'button', onclick: () => { k.close('ok'); go('concurrent'); } }, h('b', '兼任两职'), h('small', '原职依旧，新职兼管；精力分散，效率打折'))) });
        return;
      }
      go('resign');
    };
    draw();
    j = juan({
      title: (p.holders[0] ? '改换' : '任命'), note: `${p.dept}·${p.name}`, width: '56rem', height: 'min(42rem, 86vh)',
      content: h('div.of-picker',
        h('p.of-need', [need.label, need.primary ? `主${need.primary}` : '', need.secondary ? `次${need.secondary}` : '', need.loyalty ? `忠诚须${num(need.loyalty)}` : ''].filter(Boolean).join('　·　')),
        h('div.of-ptools', search, fq), list)
    });
  }
  function openTingtui(p) {
    const list = O.tingtui(p);
    const j = juan({
      title: '廷推', note: `${p.dept}·${p.name}${p.rank ? '（' + p.rank + '）' : ''}`, width: '34rem',
      content: list.length ? h('div.au-pick', h('p.of-ask', '在京四品以上诸臣各举一人；点所举者录入议事清册，下旨方定。'),
        list.map((c, i) => h('button.au-pick-row' + (i === 0 ? '.top' : ''), { type: 'button', onclick: () => { j.close('ok'); run(() => O.nominate(p, c.name)); } },
          h('b', c.name, h('small', ` ${c.title}`)), h('small', `${num(c.votes)}票 · ${c.from.join('、')}　智${num(c.int)} 政${num(c.adm)} 军${num(c.mil)}`))))
        : h('p.of-ask', '无合适人选。')
    });
  }
  function openImpeach(p, name) {
    const odds = O.impeachOdds(name);
    juan({
      title: '弹劾', note: `${name}·${p.dept}${p.name}`, width: '30rem',
      content: h('div.of-impeach', h('p', `预计成算 ${num(odds)}%（${odds >= 60 ? '易下' : odds >= 35 ? '可试' : '难图'}）`),
        h('p.of-ask', `弹章并入${profile().annals.decree}，本回合推演判定成败：成则其职空出待补；败则威望受损，被劾者怀恨。`)),
      actions: [{ label: '递上弹章', onclick: ({ close }) => { close('ok'); run(() => O.impeach(p, name)); } }]
    });
  }

  // ---------- 开合 ----------
  // show(衙署名)：翻到那一署（各廷各组里找同名的；通用一套「所掌」翻本衙门用）
  function show(dept) {
    if (dept) {
      for (const [k] of O.COURTS) {
        let hit = null;
        try { hit = O.departments(k, 'all').find((d) => d.name === dept || d.name.startsWith(dept) || dept.endsWith(d.name)); } catch (_e) { hit = null; }
        if (hit) { court = k; group = 'all'; picked = hit.path; courts.setValue(k); break; }
      }
    }
    renderLeft();
    ov.classList.add('on');
    opened = true;
  }
  function hide() {
    renderRequests(false);
    ov.classList.remove('on');
    opened = false;
  }
  window.addEventListener('keydown', (e) => {
    if (!opened || document.querySelector('.q-juan-veil')) return;
    if (e.key === 'Escape') { e.stopPropagation(); hide(); }
  }, true);
  game.on('game:changed', (x) => { if (opened && (!x || x.what !== 'office')) renderLeft(); });
  game.on('view:changed', () => { renderRequests(opened); if (opened) renderRight(); });
  game.on('clock:day', ev => { if (opened && ev?.peopleArrived>0) renderRight(); });
  game.on('game:entered', () => renderRequests(false));
  game.on('game:left', () => renderRequests(false));
  return { show, hide, get opened() { return opened; } };
}
