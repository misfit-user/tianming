// 见：召对（问对）。正式问对以「望宝座」一镜为景，私下叙谈换到窗前；左立轴挂其人像，像下是忠诚、心绪与诸动作；
// 右边一卷竖写实录（正式为起居注，私下为燕闲私语）：「上曰」「某某对曰」，流式回话一字字落在最左一行；
// 案底择语气、拟问、垂询；初见先行赐座／赐茶之礼。名单（召对卷）分阶下待见、有臣求见、在朝诸臣、远方之人。
// 一切经 game.audience（adapter/audience.js）；名目取身份档 audience。
import { h, replaceChildren } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { num } from '../core/numerals.js';
import { pinnedFirst } from '../core/pins.js';
import { juan, qianzi, zhou, loadFonts, closeScrolls } from '../kit/index.js';

const toast = (text) => bus.emit('kernel:toast', { text });
const EMOTION = ['', '镇定', '从容', '拘谨', '不安', '惶恐'];

export function createAudience({ root, study, game, profile, onClose, onLetter, onCourt, onExternal }) {
  const A = game.audience;
  let prof = profile();
  let opened = false;
  let s = null;                 // 这一场（adapter session）
  let seated = false;           // 已读过这一场（开场的事件在字体载完、页面亮起之前也要接）
  let histLen = 0;              // 已列进实录的史条数（求见者开场落定后，补列新增的）
  let log = [];                 // 实录：{ role: me|them|note|head, text, … }
  let live = null;              // 正在流式写出的那一条
  let busy = false;
  let material = null, papers = [], sheet = null, summonPicker = null;
  function dropPapers() {
    sheet?.close('cancel');
    sheet = null;
    material = null;
    papers = [];
  }
  for (const evt of ['game:left','game:entered','view:changed']) bus.on(evt, () => {
    summonPicker?.close('cancel');
    dropPapers();
    topics.querySelector('.au-exhibit')?.remove();
  });

  // ---------- 画面 ----------
  const crumbName = h('b.q-gold');
  const crumbNote = h('small');
  const crumb = h('div.crumb.q-qi.thin', crumbName, crumbNote);
  const leave = h('button.back.q-qi.q-pai', { type: 'button', onclick: () => close() }, h('b.q-gold', ''), h('small', '收卷'));
  // 左：立轴与名牌、诸动作
  const portrait = h('div.au-zhou');
  const nameEl = h('h3');
  const sub = h('div.au-sub');
  const loyEl = h('span.au-loy');
  const emoMark = h('i');
  const emo = h('div.au-emo', h('span', '镇定'), h('div.track', emoMark), h('span', '惶恐'));
  const present = h('div.au-present');
  const acts = h('div.au-acts');
  const left = h('aside.au-left', portrait, h('div.au-plate.q-qi', nameEl, sub, h('div.au-meter', loyEl, emo), present, acts));
  // 右：实录
  const flow = h('div.au-flow');
  const rec = h('article.au-rec', flow);
  // 案底：语气、拟问、垂询；或初见之礼
  const topics = h('div.au-topics');
  const toneLabel = h('span.lab', '语气');
  const tone = qianzi(game.audience.TONES.map(([value, label, title]) => ({ value, label, title })), { value: 'direct', onchange: () => syncInput() });
  const input = h('textarea.au-in', { rows: 2, spellcheck: false, maxlength: 5000,
    onkeydown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } } });
  const sendBtn = h('button.slip.go', { type: 'button', onclick: () => send() });
  const ask = h('div.au-ask', h('div.au-tone', toneLabel, tone), h('div.au-write', topics, input), sendBtn);
  const rite = h('div.au-rite');
  const bar = h('div.au-bar', ask, rite);
  const el = h('section.scr.scr-audience', crumb, leave, left, rec, bar);
  root.append(el);
  // 竖写往左读：滚轮下拨即往左翻
  flow.addEventListener('wheel', (e) => {
    if (flow.scrollWidth <= flow.clientWidth) return;
    e.preventDefault();
    flow.scrollLeft -= e.deltaY || e.deltaX;
  }, { passive: false });

  // ---------- 实录 ----------
  const T = () => prof.audience;
  function speaker(row) {
    const t = T();
    if (row.role === 'me') return t.me + t.ask;
    return (row.who || (s && s.name) || '') + (s && s.mode === 'private' ? t.privateReply : t.reply);
  }
  function entry(row) {
    if (row.role === 'head') return [h('p.au-head', row.text), h('p.au-headsub', row.sub)];
    if (row.role === 'note') return h('p.au-note', row.text.startsWith('（') || row.text.startsWith('【') ? row.text : `（${row.text}）`);
    const extras = [];
    if (row.loyaltyDelta) extras.push(h('span.au-delta' + (row.loyaltyDelta > 0 ? '.up' : '.down'), `〔忠${row.loyaltyDelta > 0 ? '+' : ''}${num(row.loyaltyDelta)}〕`));
    const body = h('span.au-text', row.text);
    const p = h('p.au-' + row.role, h('b', speaker(row), '：'), body, ...extras);
    const more = [p];
    if (row.letterNote) more.push(h('p.au-note', row.letterNote));
    if (row.tone) more.push(h('p.au-tone', `【${row.tone}】`));
    for (const sg of row.suggestions || []) more.push(h('p.au-sug', h('em', '进言'), sg));
    return more;
  }
  function render() {
    replaceChildren(flow, log.flatMap((row) => entry(row)), live ? live.el : null);
    toEnd();
  }
  function toEnd() { requestAnimationFrame(() => { flow.scrollLeft = -flow.scrollWidth; }); }
  function startLive(who) {
    const text = h('span.au-text', '……');
    const p = h('p.au-them.live', h('b', speaker({ role: 'them', who }), '：'), text, h('i.au-brush'));
    live = { el: p, text, who };
    flow.append(p);
    toEnd();
  }

  bus.on('audience:stream', ({ text }) => {
    if (!seated) return;
    if (!live) startLive(s && s.name);
    live.text.textContent = text ? text.replace(/〔?[^〔〕\n]*忠诚\s*[+\-]?\d*[^〔〕\n]*〕?\s*$/, '') : '……';
    toEnd();
  });
  bus.on('audience:note', ({ text }) => {
    if (!opened) return;
    log.push({ role: 'note', text });
    if (live) { flow.insertBefore(entryNode({ role: 'note', text }), live.el); toEnd(); } else render();
    refreshPlate();
  });
  function entryNode(row) { const e = entry(row); return Array.isArray(e) ? e[0] : e; }
  // 求见者先开口：替掉例行问候；写着时由 audience:stream 接成流式一条，落定后以史为准
  bus.on('audience:opening', ({ done }) => {
    if (!seated) return;
    log = log.filter((r) => !r.greet);
    if (done) return settleOpening();
    if (!live) { render(); startLive(s.name); }
  });
  function settleOpening() {
    const tr = A.transcript();
    const total = tr.elided + tr.rows.length;
    if (total > histLen) log.push(...tr.rows.slice(-(total - histLen)).map((r) => ({ ...r, who: r.role === 'them' ? s.name : '' })));
    histLen = total;
    live = null;
    refreshPlate();
    render();
    renderBar();
  }
  // 对质者当庭之言（内核画成另一枚气泡，不经流式）
  bus.on('audience:aside', ({ who, text }) => {
    if (!opened) return;
    log.push({ role: 'them', who: `${who}（对质）`, text });
    if (!live) render();
  });
  bus.on('audience:closed', () => { if (opened) finish(); });
  // 别的系统径自开的问对（如科举「问礼部」）：照常入对
  bus.on('audience:external', ({ name }) => { if (!opened) { closeScrolls(); onExternal?.(); enter(() => A.takeOver(name)); } });

  // ---------- 名牌与动作 ----------
  function refreshPlate() {
    const ss = A.session();
    if (!ss) return;
    s = ss;
    loyEl.textContent = `忠${num(s.loyalty)}`;
    loyEl.className = 'au-loy' + (s.loyalty >= 70 ? ' hi' : s.loyalty < 30 ? ' lo' : '');
    emoMark.style.left = `${((Math.max(1, Math.min(5, s.emotion)) - 1) / 4) * 100}%`;
    emo.title = `心绪：${EMOTION[Math.max(1, Math.min(5, s.emotion))]}`;
    replaceChildren(present, s.confronters.length ? [h('small', '在场'), ...s.confronters.map((n) => h('span', n))] : []);
    renderActs();
  }
  function renderActs() {
    const t = T();
    const run = (f) => () => { try { f(); } catch (e) { toast(e.message); } refreshPlate(); };
    const btn = (label, onclick, cls = '') => h('button.q-yapai' + cls, { type: 'button', onclick }, label);
    const list = [
      btn(s.screened ? '已屏退' : t.screen, run(() => A.toggleScreen()), s.screened ? '.on' : ''),
      btn(t.excerpt, run(() => A.excerpt())),
      btn(t.order, () => openOrder()),
      btn(t.commits, () => openCommits()),
      btn(t.confront, () => openConfront()),
      btn(t.reward, () => openPick(t.reward, A.REWARDS, (k) => A.reward(k))),
      btn(t.punish, () => openPick(t.punish, A.PUNISHES, (k) => A.punish(k), true))
    ];
    if (s.envoy) {
      list.push(btn(t.envoy.accept, run(() => A.envoy('accept')), '.go'), btn(t.envoy.reject, run(() => A.envoy('reject'))), btn(t.envoy.temporize, run(() => A.envoy('temporize'))));
      if (s.counterable) list.push(btn(t.envoy.counter, run(() => A.counter())));
    } else {
      list.push(btn(t.adopt, run(() => A.adopt())));
    }
    replaceChildren(acts, list);
  }
  function openPick(title, rows, act, danger = false) {
    const j = juan({
      title, note: s.name, width: '26rem',
      content: h('div.au-pick', rows.map(([k, label, note]) => h('button.au-pick-row' + (danger ? '.danger' : ''), { type: 'button', onclick: () => {
        try { act(k); } catch (e) { toast(e.message); }
        j.close('ok');
        refreshPlate();
      } }, h('b', label), h('small', note))))
    });
  }
  function openOrder() {
    const t = T();
    const task = h('textarea.au-order', { rows: 3, placeholder: '面谕其办何事（如：三月内查清盐政积弊、节制蓟镇兵马）' });
    const dl = qianzi(A.DEADLINES.map((n) => ({ value: n, label: `${num(n)}回合` })), { value: 3 });
    juan({
      title: t.order, note: s.name, width: '32rem',
      content: h('div.au-orderbox', task, h('div.au-dl', h('span', '期限'), dl)),
      actions: [{ label: '下达', onclick: ({ close: done }) => {
        const text = task.value.trim();
        if (!text) { toast('请写明差遣何事'); return; }
        let ok = false;
        try { ok = A.order(text, Number(dl.getValue())); } catch (e) { toast(e.message); }
        if (ok) { done('ok'); log.push({ role: 'note', text: `【面谕】命${s.name}：${text}（限${num(Number(dl.getValue()))}回合）` }); render(); }
      } }]
    });
    setTimeout(() => task.focus(), 400);
  }
  function openCommits() {
    const b = A.commitments();
    const sec = (title, rows, cls) => (rows.length ? h('section.au-cm.' + cls, h('h5', `${title} · ${num(rows.length)}`), rows.map((r) => h('div.row',
      h('header', h('b', r.name), h('small', r.kind === 'done' ? '已履约' : r.kind === 'failed' ? '已终结' : r.left < 0 ? `逾期${num(-r.left)}${r.unit}` : r.left === 0 ? (r.unit === '日' ? '今日到期' : '本回合到期') : `尚余${num(r.left)}${r.unit}`)),
      h('p', r.task, r.promise ? h('em', `「${r.promise}」`) : null),
      h('div.bar', h('i', { style: { width: `${r.progress}%` } })),
      r.feedback ? h('p.fb', `复命：${r.feedback}`) : null,
      r.reason ? h('p.fb', `因由：${r.reason}`) : null))) : null);
    const any = b.overdue.length + b.active.length + b.done.length + b.failed.length;
    juan({
      title: T().commits, note: `待办${num(b.overdue.length + b.active.length)}件`, width: '40rem', height: 'min(36rem, 80vh)',
      content: any ? h('div.au-cms', sec('逾期未办', b.overdue, 'overdue'), sec('承办中', b.active, 'active'), sec('已复命', b.done, 'done'), sec('失诺搁置', b.failed, 'failed'))
        : h('p.au-none', '尚无交办事项。问对时「面谕差遣」，所交之事在此追踪进度与复命。')
    });
  }
  function openConfront() {
    const list = A.confrontable();
    if (!list.length) { toast('无可召入之人'); return; }
    const j = juan({
      title: T().confront, note: '至多三人', width: '28rem', height: 'min(32rem, 76vh)',
      content: h('div.au-pick', list.map((c) => h('button.au-pick-row', { type: 'button', onclick: () => {
        try { A.confront(c.name); } catch (e) { toast(e.message); }
        j.close('ok');
        refreshPlate();
      } }, h('b', c.name), h('small', `${c.title}　忠${num(c.loyalty)}`))))
    });
  }

  // ---------- 案底 ----------
  // 原件只跟随本次手写问题。阅读与勾选均不送出文字，也不代批原折。
  function pickPapers() {
    if (!opened || busy || !material || sheet) return;
    const handle=material, items=handle.read();
    if (!items) { dropPapers(); renderBar(); toast('此席不能再出示原件，请回案头重选。'); return; }
    const checked=new Set(papers);
    const rows=items.map((item,i) => {
      const title = item.类别==='原折' ? '《'+item.题名+'》' : item.署名+' 致 '+item.收帖人;
      const box=h('input',{type:'checkbox',checked:checked.has(i),onchange:()=> {
        if (box.checked) checked.add(i); else checked.delete(i);
      }});
      return h('label.au-exhibit-doc', box, h('span',h('b',item.类别+' · '+title),
        h('small','第'+num(item.呈入回合)+'回合呈入　署名 '+item.署名),h('span',item.原文)));
    });
    const dlg=juan({
      title:'当面出示',note:s.name+' · 仅随这一问',width:'37rem',
      onClosing:()=>rows.forEach(row=>row.replaceChildren()),
      content:h('div.au-exhibit-body',
        h('p','勾选的原文只随本次问话送出。选好后仍须亲自发问。'+
          (s.mode==='formal'?'朝堂上的答话可能被旁人听见。':'')),rows),
      actions:[
        {label:'不出示',onclick:({close:done})=>{ if (material===handle) papers=[]; done('ok');renderBar(); }},
        {label:'选定原件',onclick:({close:done})=>{
          if (!opened || busy || material!==handle || !handle.read()) {
            done('cancel');toast('此席或原件已变，未作选择。');return;
          }
          papers=[...checked].sort((a,b)=>a-b);
          done('ok');renderBar();input.focus();
        }}
      ]
    });
    sheet=dlg;
    dlg.closed.then(()=>{ if (sheet===dlg) sheet=null; });
  }
  function syncInput() {
    const silent = tone.getValue() === 'silence';
    input.disabled = silent || busy;
    input.placeholder = silent ? '（沉默不语，目光审视）' : T().hint;
  }
  function renderBar() {
    const t = T();
    sendBtn.textContent = busy ? '…' : t.send;
    sendBtn.disabled = busy;
    syncInput();
    replaceChildren(topics, (s.topics || []).map((q) => h('button', { type: 'button', onclick: () => { input.value = q; input.focus(); } }, q)));
    if (material) topics.prepend(h('button.au-exhibit', {
      type:'button',onclick:pickPapers,disabled:busy,'aria-pressed':String(!!papers.length),
      title:'查阅原文，选择本次问话要出示的材料'
    },papers.length?'本问出示'+num(papers.length)+'件':'出示原件'));
    const rites = s.ceremony ? (game.audience.CEREMONIES[s.mode === 'private' ? 'private' : 'formal']) : null;
    bar.classList.toggle('rite', !!rites);
    if (rites) {
      replaceChildren(rite, h('p', s.mode === 'private' ? `（${s.name}入内，左右退下。）` : `（${s.name}入殿行礼，候旨。）`),
        h('div', rites.map(([k, label]) => h('button.slip', { type: 'button', onclick: () => {
          try { A.ceremony(k); } catch (e) { toast(e.message); }
          refreshPlate();
          renderBar();
          input.focus();
        } }, label))));
    }
  }
  async function send() {
    if (busy) return;
    if (A.session()?.sending) { toast('对方话未说完'); return; }
    const tn = tone.getValue();
    const text = input.value.trim();
    if (!text && tn !== 'silence') { input.focus(); return; }
    if (papers.length && tn==='silence') {
      toast('已选原件，请发问或先取消出示。');return;
    }
    const ticket=papers.length ? material?.select(papers) : undefined;
    if (papers.length && !ticket) {
      dropPapers();renderBar();toast('此席或原件已变，未发问。请回案头重新核对。');return;
    }
    if (s.ceremony) { try { A.ceremony(s.mode === 'private' ? 'none' : 'stand'); } catch (_e) { /* 内核自会摘掉 */ } }
    const shown=papers.length, prior=log.length;
    papers=[];
    busy = true;
    if (shown) log.push({role:'note',text:'本问选用原件'+num(shown)+'件'});
    log.push({ role: 'me', text: tn === 'silence' ? '（沉默以对）' : text });
    input.value = '';
    render();
    renderBar();
    let reply;
    try {
      reply = await A.say(text, tn, ticket);
    } catch (e) {
      if (e.paperRejected && opened && A.session()?.name===s.name) {
        log.splice(prior);
        input.value=text;
      }
      toast(e.message);
    }
    busy = false;
    settle(reply);
  }
  // 以本次实录为准；本地预设、一次性返回和极快的流式回话都可能没有可见的中间帧。
  function settle(reply) {
    if (!opened) return;
    if (reply && reply.role === 'them') log.push({ ...reply, who: s.name });
    live = null;
    refreshPlate();
    render();
    renderBar();
    input.focus();
  }

  // ---------- 开合 ----------
  function begin() {
    s = A.session();
    if (!s) return false;
    const t = T();
    const formal = s.mode !== 'private';
    crumbName.textContent = t.title;
    crumbNote.textContent = `${s.modeName}　${game.select.date().text || ''}`;
    leave.querySelector('b').textContent = t.leave;
    replaceChildren(portrait, zhou({ name: s.name, src: s.portrait }));
    nameEl.textContent = s.name;
    sub.textContent = [s.envoy ? `${s.faction}使节` : s.title, s.envoy && s.mission ? s.mission : ''].filter(Boolean).join(' · ');
    rec.classList.toggle('private', !formal);
    const tr = A.transcript();
    log = [{ role: 'head', text: formal ? t.record : t.privateRecord, sub: `${game.select.date().text || ''}　${t.head(s.name, formal)}` }];
    if (tr.elided) log.push({ role: 'note', text: `更早${num(tr.elided)}条已收起` });
    if (s.recap) log.push({ role: 'note', text: `上次要点：${s.recap}` });
    log.push(...tr.rows.map((r) => ({ ...r, who: r.role === 'them' ? s.name : '' })));
    histLen = tr.elided + tr.rows.length;
    // 求见者要先开口的，不列例行问候（内核两句同出一源，原先连写两遍）
    if (s.greeting && s.opening === 'none') log.push({ role: 'them', text: s.greeting, who: s.name, greet: true });
    live = null;
    seated = true;
    busy = false;
    tone.setValue('direct');
    input.value = s.draft || '';                          // 预拟的首问（策对、传召事由）
    refreshPlate();
    render();
    renderBar();
    if (s.opening === 'pending' || s.opening === 'streaming') startLive(s.name);   // 求见者正要开口：先落一条「……」
    return true;
  }
  const veil = h('div.dk-veil');
  root.append(veil);
  const fade = (on) => new Promise((r) => { veil.classList.toggle('on', on); setTimeout(r, on ? 280 : 360); });
  // 召见某人：先过在不在朝（不在则转传书），再择问对之体
  function summon(name, how = 'pick', source = null) {
    prof = profile();
    if (!A.canAudience(name)) {
      if (onLetter) { toast(`${name}不在朝中，改遣书札`); onLetter(name); } else toast(`${name}不在朝中`);
      return;
    }
    const show = source?.roster() || [];
    const start = mode => {
      if (source && !source.roster().includes(name)) { toast('此件已变或此人已离席，请回案头再选。');return; }
      enter(() => A.open(name, mode),source,name);
    };
    if (how === 'formal' || how === 'private') { start(how); return; }
    const j = juan({
      title: T().title, note: name, width: '30rem',
      content: h('div.au-pick', game.audience.MODES.map(([k, label, note]) => h('button.au-pick-row', { type: 'button', onclick: () => { j.close('ok'); start(k); } },
        h('b', label), h('small', note))),
        show.includes(name) ? h('p.au-exhibit-hint','入席后可选择出示原件，默认不出示。') : null,
        show.filter(n=>n!==name).map(n=>h('button.au-pick-row.au-change-speaker',{type:'button',onclick:()=>{
          j.close('ok');summon(n,'pick',source);
        }},h('b','改召'+n),h('small','只问此人经手的原件'))))
    });
    summonPicker=j;
    j.closed.then(()=>{ if(summonPicker===j) summonPicker=null; });
  }
  async function enter(start,source=null,name='') {
    if (opened) return;
    dropPapers();
    prof = profile();
    let ok = false;
    try { ok = start(); } catch (e) { toast(e.message); }
    if (!ok) return;                                       // 内核未放行（精力不足、不在京等）已以 toast 告知
    if (source) material=source.bind(name);
    await fade(true);
    const ss = A.session();
    study.setShot(ss && ss.mode === 'private' ? 'title' : 'court');
    begin();
    await loadFonts({ 'TM-WenKai': log.map((r) => r.text).join('') + (s.topics || []).join(''), 'TM-MaShanZheng': s.name + T().record });
    opened = true;
    el.classList.add('on');
    await fade(false);
    if (!s.ceremony) input.focus();
  }
  async function finish() {
    if (!opened) return;
    dropPapers();
    opened = false;
    seated = false;
    await fade(true);
    el.classList.remove('on');
    live = null;
    study.setShot('desk');
    onClose?.();
    await fade(false);
  }
  function close() {
    if (busy) { toast('对方尚在回话'); return; }
    try { A.close(); } catch (e) { toast(e.message); finish(); }
  }
  window.addEventListener('keydown', (e) => {
    if (!opened || document.querySelector('.q-juan-veil')) return;
    if (e.key === 'Escape' && document.activeElement !== input) { e.preventDefault(); close(); }
  });

  // 求见之人按来意归组（内核按忠诚、承诺、赏罚分档给一句来意：新君初立时阉党十几人都是「神色怏怏，似怀怨望」，
  // 一行行重复读来呆板）：同一来意几人并作一组，组头写来意；只有一人的照旧单列。组序照来意首见的先后
  function seekingGroups(list) {
    const groups = new Map();
    for (const c of list) { const k = c.reason || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); }
    return [...groups.entries()];
  }
  // ---------- 召对卷（名单） ----------
  function openRoster() {
    prof = profile();
    const t = T();
    const R = A.roster();
    const face = (c, onclick) => h('button.au-face', { type: 'button', onclick, title: [c.name, c.title].filter(Boolean).join(' · ') },
      zhou({ name: c.name, src: c.portrait }), h('small', c.title || ''), c.met ? h('i', '旧') : null);
    let j = null;
    const go = (f) => () => { j.close('ok'); f(); };
    const today = game.court ? game.court.todayCount() : 0;
    const content = h('div.au-roster',
      onCourt && game.court ? h('section', h('h5', `朝议 · 今日已${num(today)}次`), h('div.au-court', game.court.MODES.map(([k, label, note, cost]) => h('button', { type: 'button', onclick: go(() => onCourt(k)) },
        h('b', label), h('small', `${note} · 精力${num(cost)}`))))) : null,
      R.pending.length ? h('section', h('h5', `${t.pending} · ${num(R.pending.length)}`), R.pending.map((q) => h('div.au-req',
        h('b', q.name, q.envoy ? h('em', '使节') : null), h('p', q.reason),
        h('div', h('button.q-yapai', { type: 'button', onclick: go(() => enter(() => A.openQueue(q.qid))) }, t.accept),
          h('button.q-yapai', { type: 'button', onclick: () => { try { A.dismissQueue(q.qid); } catch (e) { toast(e.message); } j.close('ok'); openRoster(); } }, t.dismiss))))) : null,
      R.seeking.length ? h('section', h('h5', `${t.seeking} · ${num(R.seeking.length)}`), seekingGroups(R.seeking).map(([why, list]) => {
        const row = (c, bare) => h('div.au-req' + (bare ? '.bare' : ''),
          h('b', { 'data-person': c.name }, c.name, h('small', { title: c.title }, c.title)), bare ? null : h('p', c.reason),
          h('div', h('button.q-yapai', { type: 'button', onclick: go(() => enter(() => A.openSeeking(c.name))) }, t.accept),
            h('button.q-yapai', { type: 'button', onclick: () => { try { A.deny(c.name); } catch (e) { toast(e.message); } j.close('ok'); openRoster(); } }, t.refuse)));
        return list.length > 1 ? [h('h6.au-why', why, h('small', `${num(list.length)}人`)), h('div.au-reqs', list.map((c) => row(c, true)))] : row(list[0], false);
      })) : null,
      h('section', h('h5', `${t.court} · ${num(R.court.length)}`), R.court.length ? h('div.au-faces', pinnedFirst(R.court).map((c) => face(c, go(() => summon(c.name))))) : h('p.au-none', '朝中无人可召')),
      R.away.length ? h('section', h('h5', `${t.away} · ${num(R.away.length)}`), h('p.au-hint', '远方之人不能面对，点名即改遣书札'),
        h('div.au-away', R.away.map((c) => h('button', { type: 'button', title: c.location, 'data-person': c.name, onclick: go(() => onLetter && onLetter(c.name)) }, c.name, h('small', c.travel ? `→${c.travel}` : c.location))))) : null);
    j = juan({ title: t.title, note: game.select.date().text || '', width: '58rem', height: 'min(46rem, 86vh)', content });
  }

  return { openRoster, summon, get opened() { return opened; } };
}
