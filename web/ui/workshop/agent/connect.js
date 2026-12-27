// 国师 · 接模型：接的是哪个、怎么接、试一下。国师席的浮页、开卷页与立意起稿的小卷，用的都是这一张。
// 游戏页用游戏的主 API（去「典章」设）；开发页没有内核，就地填一个接口，存在本机。
import { h, replaceChildren as put } from '../../core/dom.js';
import { unroll } from '../views/scroll.js';
import * as agent from '../../adapter/workshop-agent.js';
import { env } from '../../adapter/workshop.js';
import { icon } from './icons.js';

const msg = (err) => String((err && err.message) || err || '未知错误');

// 眼下接的是哪个：{ loaded（国师的脚本装没装上）, ready, model, label（读屏的名）, tip（悬停的话） }
export function modelState() {
  const loaded = agent.loaded();
  const s = loaded ? agent.apiState() : { ready: false, url: '', model: '' };
  let host = '';
  try { host = s.url ? new URL(s.url).host : ''; } catch (_err) { host = ''; }
  return { loaded, ready: s.ready, model: s.model,
    label: s.ready ? '对话模型：' + (s.model || '已接') : '未接模型',
    tip: s.ready ? '对话模型：' + (s.model || '没写模型名') + (host ? ' · ' + host : '') + '（点开可换、可试连）' : '国师要连一个对话模型才能动手：点此接上' };
}

// → { title, note, nodes }。leave()：要去典章了，先收起这一张；say(话, 轻重)：提示落在哪由用的人定；saved(状态)：就地接上了；
// depth()：席上选的想多深，带着它去试；tried()：试完了
export function connectPane({ leave, say, saved, depth = () => '', tried = () => {} }) {
  const cur = agent.apiState();
  const res = h('p.ag-pnote', { hidden: true });
  const test = h('button.ws-pb', { type: 'button', title: '发一次最小的调用：看能不能连上、模型能不能用工具', onclick: async () => {
    test.disabled = true;
    res.hidden = false;
    res.className = 'ag-pnote';
    put(res, h('i.ag-ink'), '试连中……');
    let r;
    try { r = await agent.testConnection(depth()); } catch (err) { r = { ok: false, detail: msg(err) }; }
    if (!res.isConnected) return;
    test.disabled = false;
    res.className = 'ag-pnote ' + (r.ok ? 'ok' : 'bad');
    put(res, (r.ok ? '连上了：' : '没连上：') + (r.detail || ''));
    tried();
  } }, '试一下');
  const head = { title: cur.ready ? '对话模型' : '还没接模型', note: cur.ready ? cur.model || '没写模型名' : '' };
  if (env.kernel()) {
    return Object.assign(head, { nodes: [h('p.ag-pnote', '国师用游戏的主 API：在启幕「典章」里设好，国师就用同一个。'),
      h('div.ag-acts', h('button.ws-pb.solid', { type: 'button', onclick: () => {
        leave();
        import('../../screens/settings.js').then((m) => m.openSettings({ tab: 'ai' })).catch((err) => say('典章打不开：' + msg(err), 'warn'));
      } }, '去典章设置'), cur.ready ? test : null), res] });
  }
  const field = (attrs) => h('input.ws-in', Object.assign({ spellcheck: 'false', autocomplete: 'off' }, attrs));
  const url = field({ placeholder: 'https://api.example.com/v1', value: cur.url });
  const key = field({ placeholder: cur.ready ? '不改就留空' : 'sk-……', type: 'password' });
  const model = field({ placeholder: '服务商给的模型名', value: cur.model });
  const line = (label, box) => h('label', h('span', label), box);
  return Object.assign(head, { nodes: [h('p.ag-pnote', '开发页没有游戏内核：填一个 OpenAI 兼容（或 Anthropic、Gemini）的接口，存在本机。'),
    h('div.ag-form', line('接口地址', url), line('Key', key), line('模型名', model)),
    h('div.ag-acts', h('button.ws-pb.solid', { type: 'button', onclick: () => {
      const s = agent.saveDevApi({ url: url.value, key: key.value, model: model.value });
      if (!s.ready) { say('地址和 Key 都要填', 'warn'); return; }
      saved(s);
    } }, '接上'), cur.ready ? test : null), res] });
}

// 没有国师席的地方（开卷页、立意起稿）：展一小卷来接
export async function openConnect({ notice, saved = () => {} }) {
  try { await agent.ensure(); } catch (err) { notice('国师没就座：' + msg(err), 'warn'); return; }
  let j = null;
  const pane = connectPane({ leave: () => j.close('ok'), say: (t, tone) => notice(t, tone), saved: (s) => { j.close('ok'); notice('接上了：' + (s.model || '模型'), 'ok'); saved(s); } });
  j = unroll({ title: '接模型', note: pane.title + (pane.note ? ' · ' + pane.note : ''), width: '30rem', content: h('div.ws-connect', pane.nodes) });
}

// 接的是哪个模型：一枚小签（开卷页、立意起稿用；国师席上的是一枚小图）
export function modelChip({ notice, saved }) {
  const name = h('span');
  const el = h('button.ws-model', { type: 'button', 'aria-haspopup': 'dialog', onclick: () => openConnect({ notice, saved: () => { paint(); saved?.(); } }) }, icon('chip'), name);
  function paint() {
    const s = modelState();
    el.hidden = !s.loaded;
    el.classList.toggle('warn', !s.ready);
    name.textContent = s.ready ? s.model || '已接模型' : '还没接模型';
    el.dataset.tiao = s.tip;
  }
  paint();
  if (!agent.loaded()) agent.ensure().then(paint, () => {});
  return { el, paint };
}
