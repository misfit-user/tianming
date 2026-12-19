// 时政：案头那一托盘花笺（元首一档即御案时政）。展一卷花笺清册——待决、省览、已决；点一张展其详卷，
// 看详情、关涉之人与势力、风势推演、史馆旧案，拍板（内核可能先请 AI 据国势裁定后果，故有「裁断中」）。
// 召对群臣开朝议，独召密问开密问。名目取身份档 issues。
import { h, replaceChildren } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { num } from '../core/numerals.js';
import { juan } from '../kit/index.js';

const GROUPS = [['open', '待决'], ['info', '省览'], ['done', '已决']];

export function createIssues({ game, profile, onConvene, onSecret }) {
  let listBody = null, custodyShelf = null, renderEpoch = 0;
  let custodyConfirmation = null;
  const custodyActions = {
    hold: ['留置', '只把这份原案留在处置册，不执行，也不交回旧推演。'],
    cancel: ['撤案', '原号留在账上供查，不执行且不能恢复；需另办时须从原入口重新登记。'],
    resume: ['复核原案', '原据现可再核；回到本期裁判案单，不在此处执行，不改原款、原人或期限。']
  };

  const currentDocket = (shelf, body, epoch) =>
    !!shelf && custodyShelf === shelf && !shelf.closing && listBody === body && renderEpoch === epoch;

  function inspectCustody(it, choice, body, epoch) {
    const rule = custodyActions[choice], shelf = custodyShelf;
    if (!rule || !it.actions.includes(choice) || !currentDocket(shelf, body, epoch)) return;
    custodyConfirmation?.close('changed');
    let submitted = false;
    const detail = h('div.iss-detail', h('p', it.reason), h('p', rule[1]));
    const j = juan({
      title: rule[0]+'接管原案', note: '原号留档 · 仅限本人现时授权',
      content: detail, onClosing: () => replaceChildren(detail),
      actions: [{ label: '确认'+rule[0], onclick: async ({ close }) => {
        if (submitted || j.closing || custodyConfirmation !== j || !currentDocket(shelf, body, epoch)) return;
        submitted = true;
        const r = await game.custody.apply(it.token, choice);
        close(r?.ok ? 'ok' : 'changed');
        if (game.perspective?.().previewing || (r?.ok && r.mayShow?.() !== true)) return;
        const text = r?.ok
          ? '已记处置回执 '+r.receipt+'。'+(r.scheduled ? '自动存档已排队，尚未确认落盘。' : '自动存档未确认，请手动存档。')
          : (r?.reason || '处置未获原行动账核验。');
        bus.emit('kernel:toast', { text });
        renderList();
      } }]
    });
    custodyConfirmation = j;
    j.closed.then(() => { if (custodyConfirmation === j) custodyConfirmation = null; });
  }

  function custodySection(rows, body, epoch) {
    if (!rows.length) return null;
    return h('section.iss-group.custody-cases',
      h('h4', '裁判接管待办'),
      h('p.iss-desc', '这里只处置归本人授权范围内的接管案；不会在此拨款、任官或交回旧推演。'),
      rows.map((it,i) => h('article.iss-sec',
        h('b', `卷内第${num(i + 1)}件 · 第${num(it.registeredTurn)}回合登记`),
        h('p', it.reason),
        it.receipt ? h('small', '处置回执 '+it.receipt) : null,
        h('div.iss-choices', it.actions.map(choice => h('button.iss-choice', {
          type: 'button', onclick: () => inspectCustody(it, choice, body, epoch)
        }, custodyActions[choice][0])))
      ))
    );
  }

  function councilSection(council, body, epoch) {
    if (!council) return null;
    const shelf = custodyShelf;
    const button = h('button.iss-card.' + (council.receipt ? 'done' : 'open'), { type:'button', onclick:() => {
      if (!currentDocket(shelf, body, epoch)) return;
      const current = game.refereeTrial.historyCouncil();
      if (!current) return;
      const j = juan({title:current.title,note:'史事原议 · 第'+num(current.raised)+'回合呈达',width:'50rem',
        content:h('div.iss-detail',h('p.iss-desc',current.description),
          current.receipt ? h('section.iss-sec',h('h5','原选择回执'),h('b',current.receipt.choice),
            h('p',current.receipt.details),h('small','第'+num(current.receipt.turn)+'回合本人选定')) : null,
          !current.receipt ? h('section.iss-sec',h('h5',current.token?'请选择原议':'原呈选项 · 此卷仅供查阅'),
            h('div.iss-choices',current.options.map(option=>current.token
              ?h('button.iss-choice',{type:'button',onclick:()=>{
                if (j.closing||!currentDocket(shelf, body, epoch)) return;
                const result=game.refereeTrial.chooseCouncil(current.token,option.index);
                if (!result?.ok) { bus.emit('kernel:toast',{text:result?.code||'未办此议'});return; }
                j.close('ok');renderList();
              }},h('b',option.text),h('small',option.desc))
              :h('p',h('b',option.text),h('span',option.desc))))) : null)});
      const off=['view:changed','game:entered','game:left'].map(ev=>game.on(ev,()=>j.close('changed')));
      j.closed.then(()=>off.forEach(unsub=>unsub()));
    }},h('i.stamp',council.receipt?'已决':'待决'),h('b',council.title),
    h('small','本局原议 · 不交普通推演代选'));
    return h('section.iss-group',h('h4','史事原议'),button);
  }

  function card(it) {
    const stamp = it.group === 'open' ? '待决' : it.group === 'info' ? '省览' : '已决';
    const desc = it.description.length > 70 ? it.description.slice(0, 70) + '……' : it.description;
    return h('button.iss-card.' + it.group, { type: 'button', onclick: () => openOne(it.id) },
      h('i.stamp', stamp),
      h('b', it.title),
      h('small', [it.raised, it.category].filter(Boolean).join(' · ')),
      h('p', desc));
  }

  function renderList() {
    if (!listBody || !custodyShelf || custodyShelf.closing) return;
    const body = listBody, shelf = custodyShelf, epoch = ++renderEpoch;
    custodyConfirmation?.close('changed');
    replaceChildren(body);
    const all = game.select.issueList();
    const by = Object.fromEntries(GROUPS.map(([g]) => [g, all.filter((i) => i.group === g)]));
    const held = custodySection(game.custody?.list() || [], body, epoch);
    const council = councilSection(game.refereeTrial?.historyCouncil?.(), body, epoch);
    if (!currentDocket(shelf, body, epoch)) return;
    if (!all.length && !held && !council) {
      replaceChildren(body, h('div.iss-empty', profile().issues.empty));
      return;
    }
    replaceChildren(body, held, council,
      h('div.iss-count', GROUPS.filter(([g]) => by[g].length).map(([g, label]) => `${label}${num(by[g].length)}`).join(' · ')),
      GROUPS.filter(([g]) => by[g].length).map(([g, label]) => h('section.iss-group',
        h('h4', label),
        h('div.iss-grid', by[g].map(card)))));
  }

  function open() {
    custodyShelf?.close('replaced');
    const body = h('div.iss-list');
    const j = juan({
      title: profile().issues.title, note: '案头花笺', width: '62rem', height: 'min(46rem, 84vh)', content: body,
      onClosing: () => {
        replaceChildren(body);
        if (custodyShelf !== j) return;
        renderEpoch++;
        custodyConfirmation?.close('changed');
        custodyShelf = null;
        listBody = null;
      }
    });
    custodyShelf = j;
    listBody = body;
    const refresh = () => { if (custodyShelf === j && !j.closing) renderList(); };
    const closeScene = () => j.close('changed');
    const off = ['game:changed','view:changed'].map(ev => game.on(ev,refresh))
      .concat(['game:entered','game:left'].map(ev => game.on(ev,closeScene)));
    j.closed.then(() => off.forEach(unsub => unsub()));
    renderList();
    return j;
  }

  function openOne(id) {
    const it = game.select.issueList().find((i) => i.id === id);
    if (!it) { bus.emit('kernel:toast', { text: '议题已失效' }); return; }
    const t = profile().issues;
    const sec = (label, ...body) => h('section.iss-sec', h('h5', `〔 ${label} 〕`), ...body);
    const choiceBtns = it.choices.map((c) => h('button.iss-choice', { type: 'button', onclick: () => choose(c) }, h('b', c.text), c.desc ? h('small', c.desc) : null));
    const busy = h('div.iss-busy', { hidden: true }, '裁断中……');
    // 门类、缓急、所涉之地写在正文上头一行（原先全挤在卷轴竖注里，竖写装不下，截掉了后半）
    const tags = [it.category, it.severity, it.region ? `涉${it.region}` : ''].filter(Boolean);
    const content = h('div.iss-detail',
      it.legacyRelief ? h('p.iss-warn', '旧版独立试验案，仅保留历史数据；本页不再提供独立立案、拨款或撤止。请先核对原流水，勿重复支付。') : null,
      tags.length ? h('p.iss-tagline', tags.map((t) => h('span' + (/紧急|急/.test(t) ? '.hot' : ''), t))) : null,
      h('div.iss-desc', it.description),
      it.narrative ? sec('详情', h('div.iss-text', it.narrative)) : null,
      it.chars.length || it.factions.length ? h('div.iss-links',
        it.chars.length ? sec(t.people, h('div.iss-tags', it.chars.map((n) => h('span', n)))) : null,
        it.factions.length ? sec('牵动势力', h('div.iss-tags.fac', it.factions.map((n) => h('span', n)))) : null) : null,
      it.consequences.length ? sec('风势推演', it.consequences.map(([k, v]) => h('p.iss-conseq', h('b', k + '：'), v))) : null,
      it.history ? sec('史馆旧案', h('div.iss-text.history', it.history)) : null,
      it.chosen ? sec(t.chosen, h('div.iss-chosen', it.chosen)) : null,
      it.group === 'open' && it.choices.length ? sec(t.decide, h('div.iss-choices', choiceBtns), busy) : null,
      it.resolvedOn ? h('div.iss-when', `· 于 ${it.resolvedOn} 议决 ·`) : null);
    const meta = it.raised || '';
    const j = juan({
      title: it.title, note: meta, width: '50rem', height: 'min(44rem, 84vh)', content,
      actions: it.group === 'open' ? [onConvene ? { label: t.convene, onclick: ({ close }) => { close('ok'); onConvene(it.id); } } : null,
        onSecret ? { label: t.secret, onclick: ({ close }) => { close('ok'); onSecret(it.id); } } : null].filter(Boolean) : []
    });

    async function choose(c) {
      choiceBtns.forEach((b) => { b.disabled = true; });
      choiceBtns[c.index]?.classList.add('picked');
      busy.hidden = false;
      let r;
      try {
        r = await game.act.issue(it.id, c.index);
      } catch (err) {
        r = { ok: false, code: String(err && err.message || err) };
      }
      busy.hidden = true;
      if (r && r.ok === false) {
        choiceBtns.forEach((b) => { b.disabled = false; b.classList.remove('picked'); });
        bus.emit('kernel:toast', { text: `未能决断（${r.code || '未受理'}）` });
        return;
      }
      j.close('ok');
      bus.emit('kernel:toast', { text: `${t.chosen}：${c.text}` });
    }
  }

  function openOriginal(read) {
    if(typeof read!=='function'||game.perspective?.()?.previewing||!read())return null;
    const detail=h('div.iss-detail');
    const off=[];
    const j=juan({title:'时政原件',note:'公开留案 · 仅供查阅',width:'50rem',height:'min(44rem, 84vh)',content:detail,
      onClosing:()=>{replaceChildren(detail);off.splice(0).forEach(unsub=>unsub());}});
    const paint=()=>{
      if(j.closing)return false;
      const it=!game.perspective?.()?.previewing&&read();
      if(!it){j.close('changed');return false;}
      replaceChildren(detail,h('h4',it.title),
        it.raisedTurn===null?null:h('p.iss-when','第'+num(it.raisedTurn)+'回合立案'),
        h('div.iss-desc',it.description),h('small','原案仍待核，不在此卷裁断。'));
      return true;
    };
    for(const ev of ['view:changed','game:entered','game:left'])off.push(game.on(ev,()=>j.close('changed')));
    for(const ev of ['game:changed','game:advanced'])off.push(game.on(ev,paint));
    return paint()?j:null;
  }

  return { open, openOne, openOriginal };
}
