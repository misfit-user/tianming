// 批：案头待批之件（元首一档即百官奏疏）。镜头俯到摊开的奏折上，字以单应变换贴在 3D 纸面上（纸色、折痕、窗光都来自场景）。
// 一件一件批：右列折目（分急、常、留中、已批）；案底几枝签（按身份档：准、驳、批、留中、交部议、付廷议、召对）；
// 批语写在折子左幅；长折按折翻页（← 下一折、→ 上一折，PageUp/PageDown 换一件）；划选正文可摘入建议库。
// 批过的折子钤一方小印，随后自动翻到下一件未批的。名目一律取身份档（ui/model/identity.js）的 docket。
// 左上一张奏者小牌（人像、职衔、所在、党派、忠诚）；签上一行：悬停时说这枝签做什么，否则说这件的状态与第几折。
import { h, replaceChildren } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { num, grade } from '../core/numerals.js';
import { homography } from '../core/homography.js';
import { juan, zhou, yapai, faceDot, loadFonts } from '../kit/index.js';

const FOLD_W = 1180, FOLD_H = 780;                       // 字层的版面（像素），贴到纸面四角
const PAPER = { w: 760, h: 500, x: 0, z: 0, rot: 0.02, panels: 6 };   // 摊开的折子（毫米）
const COL = 44;                                          // 正文一竖行的宽（像素）
const ORDER = ['urgent', 'pending', 'held', 'done'];

export function createDocket({ root, study, game, profile, onClose, onSummon, onPerson }) {
  let items = [];
  let cur = 0;
  let page = 0, pages = 1;
  let opened = false, closing = false, departed = false;
  let opening = null, openingRead = null, showingOpeningNote = false, formEpoch = 0;
  let prof = profile();

  // ---------- 字层：贴在纸上 ----------
  const hdrFrom = h('span.from');
  const hdrUrg = h('span.urg');
  const hdrType = h('span.type');
  const hdrDate = h('span.date');
  const hdrNote = h('span.note');
  const hdr = h('div.col.hdr', hdrFrom, hdrUrg, hdrType, hdrNote, hdrDate);
  const subject = h('div.col.subject');
  const flow = h('div.flow');
  const bodyBox = h('div.body', flow);
  const replyLabel = h('span.lab');
  const reply = h('textarea.ink', { rows: 1, spellcheck: false, 'aria-label': '批语', oninput: () => saveDraft() });
  const mark = h('span.mark');
  const pizhu = h('div.pizhu', replyLabel, reply, mark);
  const emptyNote = h('div.empty');
  // 批语长了往左卷（竖写）：滚轮下拨即往左
  reply.addEventListener('wheel', (e) => {
    if (reply.scrollWidth <= reply.clientWidth) return;
    e.preventDefault();
    reply.scrollLeft -= e.deltaY || e.deltaX;
  }, { passive: false });
  const fold = h('article.dk-fold', hdr, subject, bodyBox, h('div.rule'), pizhu, emptyNote);

  // ---------- 屏上：题头、折目、签、翻折、摘入 ----------
  const crumbName = h('b.q-gold');
  const crumbNote = h('small');
  const crumb = h('div.crumb.q-qi.thin', crumbName, crumbNote);
  const back = h('button.back.q-qi.q-pai', { type: 'button', onclick: () => close() }, h('b.q-gold', ''), h('small', '收折'));
  const list = h('div.mlist.q-scroll');
  const listBox = h('nav.mbox.q-qi', h('h3.q-ti', h('span.q-gold', '折目')), list);
  const slips = h('div.slips');
  const prev = h('button.turn.prev', { type: 'button', title: '上一折', onclick: () => turnPage(-1) }, '›');
  const next = h('button.turn.next', { type: 'button', title: '下一折', onclick: () => turnPage(1) }, '‹');
  const line = h('div.dk-line');
  const foot = h('div.dk-foot', line, slips);
  const whoBox = h('aside.dk-who.q-qi');
  const pick = yapai('', { onclick: () => doExcerpt() });
  pick.classList.add('excerpt');
  const el = h('section.scr.scr-docket', crumb, back, whoBox, listBox, foot, prev, next, pick);
  root.append(fold, el);           // 字层直接挂根节点下，与舞台同一合成组，正片叠底才叠得到纸上

  // 字层每帧贴到纸面四角
  study.onFrame(() => {
    if (!opened) return;
    const q = study.paperCorners();
    if (q) fold.style.transform = homography(FOLD_W, FOLD_H, q);
  });

  // ---------- 正文排版：段落、抬头 ----------
  function bodyNodes(text, taitou) {
    const words = [...(taitou.double || []), ...(taitou.single || [])];
    const re = words.length ? new RegExp(`(${words.join('|')})`) : null;
    const lift = (w) => ((taitou.double || []).includes(w) ? 'tai2' : 'tai1');
    const out = [];
    for (const para of String(text || '').split(/\n+/).map((s) => s.trim()).filter(Boolean)) {
      if (!re) { out.push(h('p', para)); continue; }
      const parts = para.split(re);                       // [前文, 词, 后文, 词, 后文…]
      if (parts[0]) out.push(h('p', parts[0]));
      for (let i = 1; i < parts.length; i += 2) out.push(h('p.' + lift(parts[i]), parts[i] + (parts[i + 1] || '')));
    }
    return out;
  }
  const fill = (tpl, m) => tpl.replace('{title}', m.fromTitle || '').replace('{name}', m.from || '');

  // ---------- 一件 ----------
  function render() {
    retireOpeningRead();
    const d = prof.docket;
    const m = items[cur];
    fold.classList.toggle('none', !m);
    emptyNote.textContent = d.empty;
    replyLabel.textContent = d.reply;
    reply.placeholder = d.hint + '……';
    if (m) {
      hdrFrom.textContent = fill(m.system ? d.signBare : d.sign, m);
      hdrUrg.textContent = m.urgent ? '急' : '';
      hdrUrg.hidden = !m.urgent;
      hdrType.textContent = m.type || '';
      hdrType.hidden = !m.type;
      renderOpeningNote(m);
      hdrDate.textContent = m.date || '';
      subject.textContent = m.title || '';
      subject.hidden = !m.title;
      replaceChildren(flow, bodyNodes(m.body, d.taitou || {}));
      reply.value = m.reply || '';
      const v = d.verdicts.find(([k]) => k === m.status);
      mark.textContent = v && m.status !== 'pending' ? v[1] : '';
      mark.hidden = !mark.textContent;
    } else {
      for (const n of [hdrFrom,hdrUrg,hdrType,hdrDate,hdrNote,subject,mark]) n.textContent = '';
      hdrNote.hidden = true;
      replaceChildren(flow);
      reply.value = '';
    }
    renderWho(m);
    layoutPages();
    renderList();
    renderSlips();
    renderCrumb();
  }
  // 奏者小牌：决断时要看的是谁上的折——职衔、人在哪、哪一党、忠不忠
  function renderWho(m) {
    whoBox.hidden = !m;
    if (!m) { replaceChildren(whoBox); return; }
    const low = m.loyalty != null && m.loyalty < 34;
    replaceChildren(whoBox,
      faceDot('av', { name: m.from, portrait: m.portrait }, m.system ? null : onPerson),
      h('div', h('b', m.from), m.fromTitle ? h('small', m.fromTitle) : null,
        m.location || m.party ? h('small', [m.location, m.party].filter(Boolean).join(' · ')) : null,
        prof.tier === 'sovereign' && m.loyalty != null ? h('small.loyal' + (low ? '.low' : ''), `忠诚 ${grade(m.loyalty)}`) : null));
  }
  // 签上一行：悬停时说这枝签做什么；否则说这件的状态与第几折
  let slipHint = '';
  function paintLine() {
    if (slipHint) { line.textContent = slipHint; return; }
    const m = items[cur];
    if (!m) { line.textContent = ''; return; }
    const d = prof.docket;
    const v = d.verdicts.find(([k]) => k === m.status);
    const staged = ['approved', 'rejected', 'annotated'].includes(m.status);
    const steps = opened && !closing && !departed ? game.docket.openingReadHistory?.(m.id,m) : null;
    const proof = steps ? [
      Number.isSafeInteger(steps.readTurn)?'第'+num(steps.readTurn)+'回合阅悉':'',
      Number.isSafeInteger(steps.holdTurn)?'第'+num(steps.holdTurn)+'回合'+(d.groups.held||'留中'):'',
      Number.isSafeInteger(steps.reopenTurn)?'第'+num(steps.reopenTurn)+'回合收回':'',
    ].filter(Boolean).join(' · ') : '';
    line.textContent = [
      proof,
      m.group === 'held' ? `${d.groups.held}未发` : v && m.status !== 'pending' ? `已${v[1]}` : '',
      m.referredTo ? `交${m.referredTo}议处` : '',
      m.remoteFrom && m.replySent ? (m.replyArrived ? `${d.reply}已送达` : `${d.reply}回传中`) : '',
      staged ? '推演前可改' : '',
      pages > 1 ? `第${num(page + 1)}折 · 共${num(pages)}折` : ''
    ].filter(Boolean).join('　·　');
  }

  // 长折分折：正文区宽取整到整行，按版心宽翻
  function layoutPages() {
    const avail = bodyBox.parentElement ? bodyBox.clientWidth : 0;
    const wcols = Math.max(COL, Math.floor(avail / COL) * COL);
    flow.style.width = '';
    const total = flow.scrollWidth || flow.offsetWidth;
    pages = Math.max(1, Math.ceil((total - 2) / wcols));
    page = Math.min(page, pages - 1);
    flow.style.transform = `translateX(${page * wcols}px)`;
    const many = pages > 1 && !!items[cur];
    prev.hidden = next.hidden = !many;
    prev.disabled = page <= 0;
    next.disabled = page >= pages - 1;
    paintLine();
  }
  function turnPage(dir) {
    const to = page + dir;
    if (to < 0 || to >= pages) return go(cur + dir);
    page = to;
    layoutPages();
    renderCrumb();
  }

  function renderCrumb() {
    const pending = items.filter((m) => m.group === 'urgent' || m.group === 'pending').length;
    crumbName.textContent = (prof.channels.find((c) => c.key === 'pi') || {}).title || prof.docket.name;
    const pendingNote = pending ? `未批${num(pending)}件` : '无待批';
    crumbNote.textContent = items.length ? `今日${num(items.length)}件 · ${pendingNote} · 第${num(cur + 1)}件` : '今日无';
    back.querySelector('b').textContent = '回' + prof.desk;
  }

  function renderList() {
    const d = prof.docket;
    const groups = ORDER.map((g) => [g, items.map((m, i) => [m, i]).filter(([m]) => m.group === g)]).filter(([, xs]) => xs.length);
    if (!groups.length) return replaceChildren(list, h('p.mnone', '今日无'));
    replaceChildren(list, groups.map(([g, xs]) => h('section',
      h('h4', h('span', d.groups[g]), h('small', `${num(xs.length)}件`)),
      xs.map(([m, i]) => {
        const v = d.verdicts.find(([k]) => k === m.status);
        return h('button.mi' + (i === cur ? '.on' : '') + (m.urgent ? '.urgent' : ''), { type: 'button', onclick: () => go(i), title: m.title || m.body.slice(0, 40) },
          faceDot('av', { name: m.from, portrait: m.portrait }, m.system ? null : onPerson),
          h('span.who', h('b', m.from), m.type ? h('small', m.type) : null),
          v && m.status !== 'pending' ? h('em', v[1]) : null,
          h('span.ex', m.title || m.body.replace(/\s+/g, '').slice(0, 30)));
      }))));
    list.querySelector('.mi.on')?.scrollIntoView({ block: 'nearest' });
  }

  function hintOf(text) {
    slipHint = text;
    paintLine();
  }
  function renderOpeningNote(m,allow=true) {
    const openingState = !allow || !opened || closing || departed ? null : game.docket.openingReadState?.(m.id,m);
    const openingTag = openingState==='held' ? '开卷具名原折 · 本位'+(prof.docket.groups.held||'留中') :
      openingState==='read' ? '开卷具名原折 · 已阅未批' : openingState ? '开卷具名原折' : '';
    showingOpeningNote = !!openingTag;
    hdrNote.textContent = [openingTag,
      m.reliability === 'low' ? '存疑' : m.reliability === 'medium' ? '待证' : '', m.remoteFrom ? '驿递自' + m.remoteFrom : ''].filter(Boolean).join(' · ');
    hdrNote.hidden = !hdrNote.textContent;
  }
  function retireOpeningRead() {
    if (!openingRead) return;
    game.docket.retireOpeningRead?.(openingRead.token);
    openingRead.button?.remove();
    openingRead = null;
  }
  function openingReadSlip(m) {
    retireOpeningRead();
    if (!opened || closing || departed || !m) return null;
    const state=game.docket.openingReadState?.(m.id,m);
    const kind=state==='held'?'reopen':state==='read'?'held':'read';
    const token=game.docket.offerOpeningRead?.(m.id,m,kind);
    if (!token) return null;
    const lease={token,button:null};
    openingRead=lease;
    const held=prof.docket.groups.held||'留中';
    const seal=({held:['.dk-hold-opening','只'+held+'（不送批语）'],
      reopen:['.dk-reopen-opening','收回'+held+'（回待批）'],read:['.dk-read-opening','阅悉（不批复）']})[kind];
    lease.button=h('button.slip'+seal[0],{type:'button',onclick:()=>{
      if (!opened || closing || openingRead!==lease || items[cur]!==m) return;
      const marked=game.docket.acknowledgeOpeningRead?.(token,kind);
      if (!opened || closing || openingRead!==lease) return;
      retireOpeningRead();
      if (marked && kind!=='read') {
        if (kind==='held') saveDraft();
        reload(m.id);
      }
      else {
        renderOpeningNote(m,marked===true);
        if (marked) renderSlips();
        paintLine();  // A rejected click must clear previously painted reading history too.
      }
      // A stale or failed choice does not repaint the original form or mint
      // another ticket from the same displayed sheet.
    }},seal[1]);
    return lease.button;
  }
  function renderSlips() {
    const m = items[cur], epoch=++formEpoch;
    const token=m && game.docket.offerDecision(m);
    slips.hidden = !m;            // 无折可批：一排灰签不挂
    replaceChildren(slips, prof.docket.verdicts.map(([key, label, note], i) =>
      h('button.slip' + (i === 0 ? '.go' : '') + (m && m.status === key ? '.on' : ''), {
        type: 'button', disabled: !m, onclick: () => decide(m,key,label,epoch,token), onpointerenter: () => hintOf(note), onpointerleave: () => hintOf('')
      }, label)),
    openingReadSlip(m),
    m && m.qiaozhi ? h('button.slip.qz', { type: 'button', onclick: () => qiaozhi(m,epoch,token), onpointerenter: () => hintOf('失地之后，其建置撤销、存名或侨置于他处'), onpointerleave: () => hintOf('') }, '侨置') : null);
  }

  // ---------- 侨置（失地急奏） ----------
  function qiaozhi(m, epoch, token) {
    const current = () => opened && !closing && !departed && items[cur]===m && epoch===formEpoch;
    if (!current()) return;
    if (!token) { bus.emit('kernel:toast',{text:'此件原纸已变或不能办理，请重开案头。'}); return; }
    const q = game.select.qiaozhi(m.qiaozhi);
    if (!q) { bus.emit('kernel:toast', { text: '此地侨置已定' }); return renderSlips(); }
    let host = q.hosts[0] || '';
    const pick = (mode, note) => {
      if (j.closing || !current()) return;
      try {
        game.act.docketQiaozhi(m.id,{name:q.name,mode,host,reply:reply.value.trim() || note},token);
      } catch (err) {
        bus.emit('kernel:toast', { text: String(err && err.message || err) });
        return;
      }
      j.close('ok');
      if (current()) stamp(m);
    };
    const row = (title, desc, onclick, extra) => h('div.qz-opt', h('div', h('b', title), h('small', desc), extra), h('button.q-yapai', { type: 'button', onclick }, '定'));
    const j = juan({
      title: '侨置', note: q.name, width: '34rem',
      content: h('div.qz',
        h('p', `「${q.name}」已失于${q.lostTo}（第${num(q.turn)}回合）。原有人口${num(q.population)}，繁荣${num(q.prosperity)}。`),
        row('不侨置，撤销建置', '放弃此地的名义与官制。', () => pick('none', `${q.name}既失，撤其建置。`)),
        row('纯名义侨置', `保留官制官职（如侨置${q.name}），无实土、不征赋。`, () => pick('nominal', `侨置${q.name}之名，以存故土。`)),
        q.hosts.length ? row('划出治所侨置', '自现有行政区划出一隅为其治所，宿主人口相应划出，宿主主官或生不满。',
          () => pick('allocated', `侨置${q.name}于${host}。`),
          h('label.qz-host', '宿主　', h('select', { onchange: (e) => { host = e.target.value; } }, q.hosts.map((n) => h('option', { value: n }, n))))) : null)
    });
  }

  // ---------- 批 ----------
  async function decide(m, key, label, epoch, token) {
    if (!m || !opened || closing || departed || items[cur]!==m || epoch!==formEpoch) return;
    if (!token) { bus.emit('kernel:toast',{text:'此件原纸已变或不能办理，请重开案头。'}); return; }
    const text = reply.value.trim();
    if (key === 'summon') {
      if (onSummon) {
        const source = game.docket.summonPapers?.(m.id, token);
        const who = m.from;
        const stale = () => bus.emit('kernel:toast', {text:'此件已变，请重开案头。'});
        if (source === null) { stale(); return; }
        await close();
        if (departed || (source && !source.valid())) { stale(); return; }
        onSummon(who, source?.papers);
        return;
      }
      juan({ title: label, note: m.from, width: '28rem', content: h('p', { style: { margin: 0, lineHeight: 2 } }, '召对一页随后接上；眼下请先以别的签批之。') });
      return;
    }
    if (key === 'annotated' && !text) {
      reply.focus();
      pizhu.classList.remove('want');
      void pizhu.offsetWidth;
      pizhu.classList.add('want');
      bus.emit('kernel:toast', { text: `先写${prof.docket.reply}，再批` });
      return;
    }
    if (key === 'referred') {
      const who = await chooseReferee(m);
      if (!who || epoch!==formEpoch || !opened || closing || departed || items[cur]!==m) return;
      const current=game.select.referCandidates(m.id).filter(c=>c.name===who.name);
      if (current.length!==1 || current[0].id!==who.id) {
        bus.emit('kernel:toast',{text:'原承办人已变，请重选。'});
        return;
      }
      return commit(m,key,text,{_referredTo:who.name},token);
    }
    return commit(m,key,text,undefined,token);
  }
  function commit(m, key, text, extra, token) {
    try {
      game.act.docketMemorial(m.id,key,text,extra,token);
    } catch (err) {
      bus.emit('kernel:toast', { text: String(err && err.message || err) });
      return;
    }
    stamp(m);
  }
  function stamp(m) {
    game.docket.clearDraft(m.id);
    reload(m.id);
    fold.classList.remove('stamped');
    void fold.offsetWidth;
    fold.classList.add('stamped');
    // 批完自动翻到下一件未批的（留中、已批的不算）
    const nextIdx = items.findIndex((x, i) => i !== cur && (x.group === 'urgent' || x.group === 'pending'));
    if (nextIdx >= 0) setTimeout(() => { if (opened && items[cur] && items[cur].id === m.id) go(nextIdx); }, 900);
    else bus.emit('kernel:toast', { text: `今日${prof.docket.name}俱已批阅` });
  }
  function chooseReferee(m) {
    const people = game.select.referCandidates(m.id);
    return new Promise((resolve) => {
      let chosen = null;
      const rows = people.length
        ? people.map((c) => h('button.pick-item', { type: 'button', onclick: () => { chosen = c; j.close('ok'); } },
          zhou({ name: c.name, src: c.portrait }), h('div', h('h4', c.name), h('div.era', c.title || ''))))
        : [h('p', { style: { margin: 0 } }, '身边无可批转之人。')];
      const j = juan({ title: '交部议', note: '批转此折予——', width: '34rem', height: 'min(36rem, 76vh)', content: h('div.pick-list.refer', rows) });
      j.closed.then(() => resolve(chosen));
    });
  }

  // ---------- 摘入：划选正文 ----------
  bodyBox.addEventListener('mouseup', (e) => {
    const sel = window.getSelection();
    const text = sel ? sel.toString().trim() : '';
    if (!text || !items[cur]) { pick.classList.remove('on'); return; }
    pick.textContent = prof.docket.excerpt;
    pick.style.transform = `translate(${Math.min(window.innerWidth - 160, e.clientX + 14)}px, ${e.clientY - 46}px)`;
    pick.classList.add('on');
  });
  document.addEventListener('selectionchange', () => { if (!String(window.getSelection() || '').trim()) pick.classList.remove('on'); });
  function doExcerpt() {
    const m = items[cur];
    if (!m) return;
    try { game.act.excerpt(m.id); } catch (err) { bus.emit('kernel:toast', { text: String(err && err.message || err) }); }
    window.getSelection()?.removeAllRanges();
    pick.classList.remove('on');
  }

  // ---------- 翻件 ----------
  function go(i) {
    if (!items.length) return;
    const to = Math.max(0, Math.min(items.length - 1, i));
    if (to === cur && opened) return;
    saveDraft();
    cur = to;
    page = 0;
    fold.classList.remove('stamped');
    render();
  }
  // 批语草稿：随写随记进 game.docket（随存档保存/读档恢复；落签即清）
  function saveDraft() {
    const m = items[cur];
    if (!m || m.status !== 'pending') return;
    if (reply.value) game.docket.setDraft(m.id, reply.value);
    else game.docket.clearDraft(m.id);
  }
  function readItems() {
    const rows = game.select.docket().sort((a, b) => ORDER.indexOf(a.group === 'done' ? 'done' : a.group) - ORDER.indexOf(b.group === 'done' ? 'done' : b.group));
    for (const m of rows) {
      if (m.status !== 'pending') continue;
      const d = game.docket.draft(m.id);
      if (d != null) m.reply = d;
    }
    return rows;
  }
  function reload(keepId) {
    items = readItems();
    const at = keepId ? items.findIndex((m) => m.id === keepId) : -1;
    cur = at >= 0 ? at : Math.min(cur, Math.max(0, items.length - 1));
    render();
  }

  window.addEventListener('keydown', (e) => {
    if (!opened || e.target === reply || document.querySelector('.q-juan-veil')) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); turnPage(1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); turnPage(-1); }
    else if (e.key === 'PageDown') { e.preventDefault(); go(cur + 1); }
    else if (e.key === 'PageUp') { e.preventDefault(); go(cur - 1); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  });

  // ---------- 开合 ----------
  const veil = h('div.dk-veil');
  root.append(veil);
  const fade = (on) => new Promise((r) => { veil.classList.toggle('on', on); setTimeout(r, on ? 280 : 360); });

  function cancelOpening(returnToDesk) {
    if (!opening) return;
    opening = null;
    veil.classList.remove('on');
    if (returnToDesk) onClose?.();
  }
  async function open(id) {
    if (opened || opening || closing) return;
    const first = opening = {};
    departed = false;
    try {
      await fade(true);
      if (opening !== first) return;
      const prepared = readItems();
      const d = profile().docket;
      // Preparing fonts does not paint the paper or grant it any actions.
      await loadFonts({ 'TM-WenKai': prepared.map((m) => m.from + m.title + m.body + m.date).join('') + d.empty,
        'TM-Xing': prepared.map((m) => m.reply).join('') + d.hint });
      if (opening !== first) return;
      prof = profile();
      items = readItems();
      const i = id ? items.findIndex((m) => m.id === id) : items.findIndex((m) => m.group === 'urgent' || m.group === 'pending');
      cur = i >= 0 ? i : 0;
      page = 0;
      slipHint = '';
      opening = null;
      study.setMemorialPaper(PAPER);
      study.setShot('memorial');
      // 左手那摞是今日的折子；无折就不摆。
      study.setPropVisible?.('memorials', items.length > 0);
      opened = true;
      render();
      fold.classList.add('on');
      el.classList.add('on');
      await fade(false);
    } finally {
      if (opening === first) cancelOpening(true);
    }
  }
  async function close() {
    if (!opened || closing) return;
    closing = true;
    formEpoch++;
    retireOpeningRead();
    // Drop the private reading label before the paper's closing animation.
    if (items[cur]) renderOpeningNote(items[cur],false);
    paintLine();
    saveDraft();
    await fade(true);
    opened = false;
    fold.classList.remove('on');
    el.classList.remove('on');
    pick.classList.remove('on');
    study.setMemorialPaper(null);
    study.setPropVisible?.('memorials', true);
    study.setShot('desk');
    const reveal = fade(false);
    closing = false;
    onClose?.();
    await reveal;
  }

  game.on('game:left', () => {
    departed = true;
    cancelOpening(false);
    retireOpeningRead();
    items = [];
    cur = page = 0;
    slipHint = '';
    render();
  });
  game.on('game:entered', () => {
    departed = false;
    cancelOpening(true);
    if (opened && !closing) { prof = profile(); reload(); }
  });
  game.on('view:changed', () => {
    cancelOpening(!departed);
    if (opened && !closing && !departed) { prof = profile(); reload(); }
  });
  game.on('game:changed', () => {
    // Drop stale original-paper evidence without reloading the ordinary form
    // (in particular, do not overwrite an editor or create a replacement ticket).
    const m = items[cur];
    if (!opened || closing || departed || !m || !showingOpeningNote ||
        game.docket.openingReadState?.(m.id,m) != null) return;
    retireOpeningRead();
    renderOpeningNote(m,false);
    paintLine();
  });
  game.on('game:advanced', () => {
    cancelOpening(!departed);
    if (opened && !closing && !departed) reload();
  });

  return { open, close, get opened() { return opened; } };
}
