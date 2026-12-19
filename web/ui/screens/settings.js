// 典章：三卷——推演之器（主 API、次要 API、生图 API：服务商预设、拉取模型、思考、体检、存之）、画面声音、玩法开关。
// 新前端自己的偏好（画质、记数、动效）存本机；AI 与玩法经适配层 game.config 写内核（照老面板的存法，不经老 DOM）。
import { h, replaceChildren } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { num } from '../core/numerals.js';
import { juan, qianzi, kaiguan, chi } from '../kit/index.js';
import { getSetting, setSetting, switchUiMode, fullscreenSupported, isBrowserFullscreen, toggleBrowserFullscreen, onFullscreenChange } from '../core/settings.js';
import { quality } from '../core/quality.js';
import { game } from '../adapter/game.js';
import { READOUT_STYLES, readoutStyle, previewReadout } from './readout.js';

const THINK_PROTOCOLS = [['auto', '自动识别'], ['openai', 'OpenAI · reasoning_effort'], ['deepseek', 'DeepSeek · thinking'], ['qwen', 'Qwen · enable_thinking'],
  ['openrouter', 'OpenRouter · reasoning'], ['gemini', 'Gemini · thinking_config'], ['anthropic', 'Claude 原生 · thinking']];
const TIERS = [['primary', '主 API'], ['secondary', '次要 API'], ['image', '生图 API']];
const toast = (text) => bus.emit('kernel:toast', { text });

function lessonLimitControl(cfg) {
  const pref=cfg.lessonLimit();
  if(!pref)return null;
  const el=h('input.st-in',{type:'number',id:'st-referee-lesson-limit',min:0,max:pref.max,step:1,value:pref.value});
  el.addEventListener('change',()=>{
    try{cfg.setLessonLimit(el.value);}catch(e){toast(e.message);}
    el.value=String(cfg.lessonLimit().value);
  });
  return h('div.st-row',h('label',{for:'st-referee-lesson-limit'},'裁判心得上限'),
    h('div',el,h('small.st-note','仅限裁判心得。零条停收；调低不删已有。上限越高，可能占用越多推演上下文。')));
}

function rehearsalLimitControl({read,save,id,title,description},stillHere) {
  const pref=read?.();
  if(!pref)return null;
  const el=h('input.st-in',{type:'number',id,min:0,max:pref.max,step:1,value:pref.value});
  el.addEventListener('change',()=>{
    if(!stillHere())return;
    try{save(el.value);}catch(e){toast(e.message);}
    const live=read();
    if(live)el.value=String(live.value);
  });
  return h('div.st-row',h('label',{for:id},title),h('div',el,h('small.st-note',description)));
}

function isolatedSettings(game,cfg) {
  let opened=false,invalidated=false,removal,notice='';
  const off=[],list=h('div.st-referee-lessons',{hidden:true});
  const render=()=>{
    if(invalidated||!opened)return;
    const rows=cfg.refereeLessons?.();
    list.hidden=rows==null;
    const pending=rows&&cfg.lessonRemovalPending?.();
    const editable=rows?.length===1&&typeof cfg.prepareLessonRemoval==='function';
    const control=pending?h('div',
      h('p','已排入下次回合，只有存档确认后才移除此心得。原诏、实账和回执不变。'),
      h('button',{type:'button',onclick:()=>{if(invalidated)return;cfg.cancelLessonRemoval?.();notice='';render();}},'取消待移除')):
      removal&&editable?h('div',h('p','本局将不再沿用这条办事心得。只移除心得，不动原件。将随下一次回合存档。'),
        h('button',{type:'button',onclick:()=>{
          if(invalidated)return;
          const token=removal;removal=null;
          notice=cfg.confirmLessonRemoval?.(token)?'':'原心得已变，未安排移除。';render();
        }},'确认待移除'),
        h('button',{type:'button',onclick:()=>{if(invalidated)return;removal=null;render();}},'保留心得')):editable?
        h('button',{type:'button',onclick:()=>{
          if(invalidated)return;
          removal=cfg.prepareLessonRemoval?.();notice=removal?'':'当前不能移除这条心得。';render();
        }},'移除这条心得'):null;
    replaceChildren(list,!rows?null:rows.length?h('ul',rows.map(x=>h('li',
      h('b',x.title),h('p',x.when+'。'+x.method),h('small','第 '+x.turn+' 回合收录；仅经验，不授办案权限。')))):
      h('p','本位暂没有可核阅的公开取士心得。'),notice&&rows?h('p',notice):null,control);
  };
  const show=h('button',{type:'button',onclick:()=>{opened=true;render();}},'查看本局已核心得');
  const forget=()=>{
    invalidated=true;removal=null;notice='';show.disabled=true;list.hidden=true;replaceChildren(list);
    off.splice(0).forEach(end=>end());
  };
  const sheet=juan({title:'离线预演',note:'本窗不联网',onClosing:forget,
    content:h('div.st-form',h('p','离线预演不开放联网、模型配置或生图。下方上限只保存于此预演分区。'),
      rehearsalLimitControl({read:cfg.refereeCallLimit,save:cfg.setRefereeCallLimit,id:'st-referee-call-limit',title:'单回合离线答复上限',
        description:'裁判、史官和心得核验共用。零沿用原预演上限。必审到限则回退；若只差可选心得核验，本回合不添心得。'},()=>!invalidated),
      rehearsalLimitControl({read:cfg.refereeWaitLimit,save:cfg.setRefereeWaitLimit,id:'st-referee-wait-limit',title:'离线答复总时限（秒）',
        description:'从实际发出第一问起，共计裁判、史官和心得核验的答复时间。零沿用原预演时限，不计双槽存盘等待。'},()=>!invalidated),
      rehearsalLimitControl({read:cfg.refereeCharsLimit,save:cfg.setRefereeCharsLimit,id:'st-referee-chars-limit',title:'离线往返字符总上限',
        description:'请求和返回的实际 JSON 字符合计，含结构，不是联网用量或费用。零不加此项限制；放不下的请求不发，过长的回包不执行。'},()=>!invalidated),
      lessonLimitControl(cfg),show,list)});
  if(typeof game.on==='function'){
    for(const type of ['view:changed','game:entered','game:left'])off.push(game.on(type,forget));
    for(const type of ['game:advanced','game:changed'])off.push(game.on(type,render));
  }
  return sheet;
}

// Only the explicit trial handoff uses this no-request setup. Returning to
// the desk always requires a fresh check and a separate turn confirmation.
function refereeDeviceSettings(game,cfg,ownsOffer) {
  if(ownsOffer()!==true)return null;
  const saved=cfg.refereeDeviceModel?.(),off=[];
  let opened;
  const forget=()=>off.splice(0).forEach(end=>end());
  const field=(label,type,value,placeholder='')=>{
    const box=h('input.st-in',{type,value,placeholder,autocomplete:'off',spellcheck:false});
    const row=h('div.st-row',h('label',label,box));
    return {box,row};
  };
  const url=field('本机地址','url',saved?.url||'','https://…/v1');
  const model=field('模型名','text',saved?.model||'','Model_ID');
  const key=field('密钥','password','',saved?.hasKey?'留空则保留已存本机密钥':'请在本机填写');
  const relay=field('网页跨域中转','url',saved?.relay||'','留空则直连');
  const status=h('p.st-note',{role:'status'});
  const current=()=>!opened?.closing&&ownsOffer()===true;
  opened=juan({title:'典章 · 本机主模型',note:'只保存，不发请求',onClosing:forget,
    content:h('div.st-form',h('p','这些值只取自本机设置，不使用案卷里的地址、中转或密钥。保存不拉取模型、不体检，也不启动推演。'),
      saved?[url.row,model.row,key.row,relay.row]:h('p','无法读取本机设置。请检查此浏览器的本地存储。'),status),
    actions:saved?[{label:'保存本机设置',onclick:({close})=>{
      if(!current())return;
      const result=cfg.saveRefereeDeviceModel(saved.token,{url:url.box.value,model:model.box.value,key:key.box.value,relay:relay.box.value},current);
      if(!result.ok){status.textContent=result.error;return;}
      toast('已存本机主模型。回到书案另行确认本回合；没有发请求。');
      close('saved-device');
    }}]:[]});
  for(const event of ['view:changed','game:entered','game:left'])off.push(game.on(event,()=>opened.close('changed')));
  return opened;
}

export function openSettings({ tab = 'ai', refereeDevice } = {}) {
  const cfg = game.config;
  if (game.refereeTrial?.isWorld()) return isolatedSettings(game,cfg);
  if (typeof refereeDevice==='function')return refereeDeviceSettings(game,cfg,refereeDevice);
  const body = h('div.st');
  const tabs = h('div.st-tabs');
  let current = tab;
  let tier = 'primary';

  function renderTabs() {
    replaceChildren(tabs, [['ai', '推演之器'], ['infer', '推演之法'], ['view', '画面声音'], ['play', '玩法']].map(([k, label]) =>
      h('button' + (k === current ? '.on' : ''), { type: 'button', onclick: () => { current = k; renderTabs(); render(); body.closest('.q-scroll')?.scrollTo(0, 0); } }, label)));
  }
  function render() {
    unfit();
    if (current === 'ai') replaceChildren(body, aiPane());
    else if (current === 'view') replaceChildren(body, viewPane());
    else if (current === 'infer') replaceChildren(body, inferPane());
    else replaceChildren(body, playPane());
  }

  // ---------- 一行：左题右件，件下一行小注 ----------
  const row = (label, control, note) => h('div.st-row', h('label', label), h('div', control, note ? h('small.st-note', note) : null));
  const input = (value, { type = 'text', placeholder = '', width } = {}) => h('input.st-in', { type, value: value ?? '', placeholder, spellcheck: false, autocomplete: 'off', style: width ? { width } : null });

  // ---------- 推演之器 ----------
  function aiPane() {
    const seg = h('div.st-seg', TIERS.map(([k, label]) => h('button' + (k === tier ? '.on' : ''), { type: 'button', onclick: () => { tier = k; render(); } }, label)));
    return h('div', seg, tier === 'image' ? imageForm() : apiForm(tier));
  }

  function apiForm(t) {
    const c = cfg.aiConfig(t);
    const ps = cfg.presets();
    const hint = h('small.st-note');
    const url = input(c.url, { placeholder: 'https://…/v1' });
    const prov = h('select.st-in', { onchange: () => {
      const p = ps.find((x) => x.id === prov.value);
      if (!p) return;
      if (p.url) url.value = p.url;
      hint.textContent = [p.keyHint && `密钥去这里拿：${p.keyHint}`, p.modelHint || (p.model && `Model_ID 参考：${p.model}`)].filter(Boolean).join('；');
    } }, h('option', { value: '' }, '择一家（只填地址）'), ps.map((p) => h('option', { value: p.id }, p.name)));
    const key = input(c.key, { type: 'password', placeholder: '密钥' });
    const show = h('button.st-mini', { type: 'button', onclick: () => { key.type = key.type === 'password' ? 'text' : 'password'; show.textContent = key.type === 'password' ? '显' : '隐'; } }, '显');
    const model = input(c.model, { placeholder: 'Model_ID' });
    const models = h('div.st-models');
    const corsProxy = t === 'primary' ? input(c.webCorsProxyUrl || '', { placeholder: 'https://你的中转.workers.dev（留空直连）' }) : null;
    const pull = h('button.st-mini', { type: 'button', onclick: async () => {
      pull.disabled = true;
      pull.textContent = '拉取中…';
      try {
        const r = await cfg.listModels({ url: url.value, key: key.value, model: model.value, webCorsProxyUrl: corsProxy ? corsProxy.value : undefined });
        replaceChildren(models, r.models.length
          ? r.models.map((m) => h('button' + (m === model.value ? '.on' : ''), { type: 'button', onclick: () => { model.value = m; replaceChildren(models); } }, m))
          : [h('small.st-note', '接口返回空列表')]);
      } catch (e) { replaceChildren(models, h('small.st-note.bad', e.message || String(e))); }
      pull.disabled = false;
      pull.textContent = '拉取模型';
    } }, '拉取模型');
    let think = c.thinking;
    const proto = h('select.st-in', { disabled: think == null }, THINK_PROTOCOLS.map(([v, label]) => h('option', { value: v, selected: v === c.thinkingProtocol }, label)));
    const thinkSel = qianzi([{ value: 'default', label: '默认' }, { value: 'on', label: '开' }, { value: 'off', label: '关' }],
      { value: think == null ? 'default' : think ? 'on' : 'off', onchange: (v) => { think = v === 'default' ? null : v === 'on'; proto.disabled = think == null; } });
    const temp = input(c.temp, { type: 'number', width: '5rem' });
    const mem = input(c.mem, { type: 'number', width: '5rem' });
    const ctx = input(c.contextK || '', { type: 'number', width: '6rem', placeholder: '自动' });
    const firstWait = input(c.firstResponseTimeoutSec || '', { type: 'number', width: '6rem', placeholder: '自动' });
    const enabled = t === 'secondary' ? kaiguan('启用（关则一律走主 API）', { checked: c.enabled }) : null;
    const status = h('div.st-status');
    const draft = () => ({ url: url.value, key: key.value, model: model.value, provider: prov.value || c.provider, thinking: think, thinkingProtocol: proto.value,
      temp: temp.value, mem: mem.value, contextK: ctx.value, firstResponseTimeoutSec: firstWait.value,
      webCorsProxyUrl: corsProxy ? corsProxy.value : undefined,
      enabled: enabled ? enabled.querySelector('input').checked : true });
    const test = h('button.q-yapai', { type: 'button', onclick: async () => {
      test.disabled = true;
      replaceChildren(status, h('small.st-note', '体检中……'));
      const r = await cfg.testAi(t, draft(), (m) => replaceChildren(status, h('small.st-note', m)));
      test.disabled = false;
      replaceChildren(status, r.ok ? report(r) : h('small.st-note.bad', '✕ ' + r.error));
    } }, '体检');
    const save = h('button.q-yapai.go', { type: 'button', onclick: () => {
      const d = draft();
      const r = cfg.saveAi(t, d);
      toast(r.ok ? (t === 'secondary' && !d.key && !d.url && !d.model ? '已清空次要 API，回退主 API' : `${t === 'secondary' ? '次要' : '主'} API 已存`) : r.error);
    } }, '存之');
    return h('div.st-form',
      h('p.st-lead', t === 'secondary' ? '次要 API 承担问对、朝议等小调用，可用更快更省的模型；不填则一律走主 API。' : '推演、来文、史记都靠这一路。填好先「体检」，看评语再「存之」。'),
      row('服务商', prov), hint,
      row('地址', url),
      row('密钥', h('div.st-inline', key, show)),
      row('模型', h('div.st-inline', model, pull)), models,
      row('思考', h('div.st-inline', thinkSel, proto), '默认即不添思考参数；需服务商支持所选协议。'),
      t === 'primary' ? row('温度', h('div.st-inline', temp, h('small.st-note', '记忆'), mem, h('small.st-note', '上下文（K，空为自动）'), ctx)) : null,
      row('等待', h('div.st-inline', firstWait, h('small.st-note', '首响应等待（秒，空或 0 为自动；思考模型或慢中转可设 240～300）'))),
      corsProxy ? row('跨域中转', corsProxy, '仅网页端生效：直连遇浏览器 CORS 预检拦截时自动切换此中转（不影响桌面端／安卓端）。可用仓库 scripts/web-cors-relay-worker.js 部署免费 Cloudflare Worker。') : null,
      enabled ? row('', enabled) : null,
      h('div.st-acts', test, save), status);
  }

  // 体检报告：评语、几项通否、上下文与输出上限、提醒
  function report(r) {
    const chip = (ok, label) => h('span.' + (ok ? 'ok' : 'no'), (ok ? '✓ ' : '✕ ') + label);
    const v = r.verdict;
    return h('div.st-report' + (v ? '.g' + v.grade : ''),
      v ? h('b', v.label) : null,
      h('div.st-chips', chip(true, `连通 ${num(r.latencyMs)} 毫秒`), chip(r.stream, '流式'), chip(r.json, '严格 JSON'),
        chip(r.echo !== 'mismatch', r.echo === 'match' ? '模型回声相符' : r.echo === 'mismatch' ? '模型回声不符（疑中转换了模型）' : '模型回声未详'), chip(r.usageSeen, '用量回报')),
      h('small.st-note', [r.ctxK ? `上下文约 ${num(r.ctxK)}K（${r.ctxSource}）` : '上下文未测出', r.outTok ? `输出上限约 ${num(Math.round(r.outTok / 1024))}K` : ''].filter(Boolean).join('　')),
      v && v.notes.length ? h('ul', v.notes.map((n) => h('li', n))) : null,
      r.warnings.length ? h('ul.warn', r.warnings.map((n) => h('li', n))) : null);
  }

  function imageForm() {
    const c = cfg.imageConfig();
    const url = input(c.url, { placeholder: '服务商基址或完整生图端点' });
    const key = input(c.key, { type: 'password', placeholder: '空则沿用主 API 的 Key' });
    const model = input(c.model, { placeholder: 'dall-e-3' });
    const status = h('div.st-status');
    const d = () => ({ url: url.value, key: key.value, model: model.value });
    const test = async () => {
      replaceChildren(status, h('small.st-note', '体检中……'));
      const r = await cfg.testImage(d());
      replaceChildren(status, h('small.st-note' + (r.ok ? '' : '.bad'), (r.ok ? '✓ ' + r.text : '✕ ' + r.error) + (r.endpoint ? `（端点：${r.endpoint}）` : '')));
    };
    return h('div.st-form',
      h('p.st-lead', '人物立绘等生图用。不出图也能体检：故意用极小尺寸去请求，服务商以尺寸不合拒绝即证明已通，不计费。'),
      row('地址', url), row('密钥', key), row('模型', model),
      h('div.st-acts',
        h('button.q-yapai', { type: 'button', onclick: test }, '体检'),
        h('button.q-yapai.go', { type: 'button', onclick: () => { const r = cfg.saveImage(d()); toast(r.ok ? '生图 API 已存' : r.error); } }, '存之')),
      status);
  }

  // ---------- 画面声音 ----------
  // 右上读数三式（screens/readout.js）：一式一张小样，照此局眼下的数原样画（未开局用样数），缩进框里；点哪张用哪张，顶栏即刻换。
  // 小样按原大画好再量、再缩：字体、画布印晚到时尺寸会变，量框的观察者跟着重缩；关卷、换卷时撤掉
  let fitObs = [];
  let cleanups = [];
  const unfit = () => { fitObs.forEach((o) => o.disconnect()); fitObs = []; cleanups.forEach((fn) => fn()); cleanups = []; };
  function fitPreview(stage, fit) {
    const sw = stage.clientWidth, sh = stage.clientHeight, w = fit.offsetWidth, fh = fit.offsetHeight;
    if (!sw || !sh || !w || !fh) return;
    const k = Math.min(sw / w, sh / fh, 1);
    fit.style.transform = `translate(${((sw - w * k) / 2).toFixed(1)}px, ${((sh - fh * k) / 2).toFixed(1)}px) scale(${k.toFixed(4)})`;
  }
  function readoutPicker() {
    const picks = READOUT_STYLES.map((s) => {
      const fit = h('div.st-ro-fit', previewReadout(s.value));
      const stage = h('div.st-ro-stage', { 'aria-hidden': 'true' }, fit);
      const ob = new ResizeObserver(() => fitPreview(stage, fit));
      ob.observe(stage);
      ob.observe(fit);
      fitObs.push(ob);
      return h('button.st-ro-pick', { type: 'button', dataset: { v: s.value }, onclick: () => { setSetting('readout', s.value); mark(); } },
        stage, h('span.st-ro-cap', h('b', s.label), s.value === 'ledger' ? h('i', '默认') : null), h('small', s.note));
    });
    const mark = () => {
      const cur = readoutStyle();
      for (const b of picks) { const on = b.dataset.v === cur; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
    };
    mark();
    return h('div.st-ro', picks);
  }
  function viewPane() {
    const q = quality();
    const tierSel = qianzi([{ value: 'auto', label: '自定' }, { value: 'high', label: '上' }, { value: 'medium', label: '中' }, { value: 'low', label: '下' }],
      { value: getSetting('quality'), onchange: (v) => setSetting('quality', v) });
    const a = cfg.audio();
    const vol = (value, key) => chi({ min: 0, max: 100, step: 1, value, format: (v) => num(Math.round(v)), onchange: (v) => cfg.setAudio({ [key]: v }) });
    let fsBtn = null;
    if (fullscreenSupported()) {
      fsBtn = h('button.q-yapai', { type: 'button', dataset: { fullscreenToggle: '1' }, onclick: () => { toggleBrowserFullscreen(); } }, isBrowserFullscreen() ? '退出全屏' : '全屏');
      const syncFs = (on) => {
        fsBtn.textContent = on ? '退出全屏' : '全屏';
        fsBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      };
      syncFs(isBrowserFullscreen());
      cleanups.push(onFullscreenChange(syncFs));
    }
    return h('div.st-form',
      row('界面', h('div.st-inline', h('button.q-yapai', { type: 'button', dataset: { uiSwitch: 'old' }, onclick: () => switchUiMode('old') }, '切回旧界面'), fsBtn),
        '当前为新版界面；切回后会清除新界面偏好并刷新页面，随时可从旧主页「案具 → 新界面」再切回。切换界面会导致浏览器退出全屏，可随时点右侧全屏按钮恢复。'),
      row('主画面', qianzi([{ value: 'desk', label: '书案为家' }, { value: 'map', label: '舆图为家' }], { value: getSetting('home'), onchange: (v) => setSetting('home', v) }),
        '舆图为家：舆图铺满为主画面，书案只在批阅、撰写、传书、召对时升起。即改即用。'),
      row('读数', readoutPicker(), '舆图为家时右上角的度支与国势。小样用的是此局眼下的数；点哪张用哪张，即改即用。书案为家时读数嵌在顶栏里，不分三式。'),
      row('画质', tierSel, `本机测为「${{ high: '上', medium: '中', low: '下' }[q.detected.tier]}」档（${q.detected.reason}）。改档下次启动生效。`),
      row('字号', qianzi([{ value: 'std', label: '标准' }, { value: 'large', label: '大' }, { value: 'xlarge', label: '特大' }],
        { value: getSetting('textSize'), onchange: (v) => setSetting('textSize', v) }), '正文字号。小屏上已自动放到看得清，仍嫌小可再放大。'),
      row('记数', kaiguan('汉字记数（关则用阿拉伯数字）', { checked: getSetting('numerals') !== 'arabic', onchange: (on) => setSetting('numerals', on ? 'cn' : 'arabic') })),
      row('动效', kaiguan('少动效（只留淡入淡出）', { checked: getSetting('motion') === 'less', onchange: (on) => setSetting('motion', on ? 'less' : 'full') })),
      row('光标', qianzi([{ value: 'own', label: '本作' }, { value: 'system', label: '系统' }], { value: getSetting('cursor'), onchange: (v) => setSetting('cursor', v) }),
        '本作：全游戏一只鎏金铜镞，输入框里打字仍是竖线。系统：照系统原样，能点处显手。即改即用。'),
      row('显示', qianzi([{ value: 'fs', label: '全屏' }, { value: 'win', label: '窗口' }], { value: cfg.fullscreen() ? 'fs' : 'win', onchange: (v) => cfg.setFullscreen(v === 'fs') }), '偏好存本机。'),
      a ? row('殿乐', h('div.st-inline', kaiguan('', { checked: a.music, onchange: (on) => cfg.setAudio({ music: on }) }), vol(a.musicVolume, 'musicVolume'))) : null,
      a ? row('曲库', musicBox(), '点曲名即奏；导入之曲存本机，可移除。') : null,
      a ? row('音效', h('div.st-inline', kaiguan('', { checked: a.sound, onchange: (on) => cfg.setAudio({ sound: on }) }), vol(a.soundVolume, 'soundVolume'))) : null);
  }

  // 曲库：循环之法、导入；曲目一行一首，当前所奏标朱
  function musicBox() {
    const box = h('div.st-music');
    const pick = () => {
      const inp = h('input', { type: 'file', accept: 'audio/*', multiple: true });
      inp.addEventListener('change', async () => { await cfg.importMusic(inp.files); draw(); });
      inp.click();
    };
    function draw() {
      const pl = cfg.playlist();
      if (!pl) { replaceChildren(box, h('small.st-note', '曲库未就绪')); return; }
      replaceChildren(box,
        h('div.st-inline', qianzi([{ value: 'sequence', label: '顺序' }, { value: 'single', label: '单曲' }, { value: 'random', label: '随机' }], { value: pl.loop, onchange: (v) => cfg.setLoop(v) }),
          h('button.q-yapai', { type: 'button', onclick: pick }, '导入乐曲')),
        pl.tracks.length ? h('ol.st-tracks', pl.tracks.map((t) => h('li' + (t.id === pl.current ? '.on' : ''),
          h('button', { type: 'button', title: '奏此曲', onclick: () => { cfg.playTrack(t.id); draw(); } }, t.title, t.meta ? h('small', t.meta) : null),
          t.user ? h('button.del', { type: 'button', title: '移除此导入之曲', onclick: () => { cfg.removeTrack(t.id); draw(); } }, '去') : null)))
          : h('small.st-note', '曲库无曲'));
    }
    draw();
    return box;
  }

  // ---------- 推演之法 ----------
  // 随改随存（写 P.conf），作用于此后的推演
  function inferPane() {
    const s = cfg.inference();
    const set = (key, value) => { try { return cfg.setInference(key, value); } catch (e) { toast(e.message); } };
    const pick = (key, items) => {
      const control = qianzi(items.map(([value, label]) => ({ value, label })), { value: s[key],
        onchange: (v) => { if (set(key, v) === false) control.setValue(cfg.inference()[key]); } });
      return control;
    };
    const numIn = (key, label, note) => {
      const el = input(String(s.nums[key]), { type: 'number', width: '6rem' });
      el.addEventListener('change', () => { set(key, el.value); el.value = String(cfg.inference().nums[key]); });
      return h('label.st-num', h('span', label), el, note ? h('small', note) : null);
    };
    const custom = h('textarea.st-in.st-ta', { rows: 2, placeholder: '另述文风，如：仿《资治通鉴》笔法，简括凝重' });
    custom.value = s.customStyle;
    custom.addEventListener('change', () => set('customStyle', custom.value));
    const verbs = [['concise', '精简'], ['standard', '标准'], ['detailed', '详尽']];
    if (s.verbosity === 'custom') verbs.push(['custom', '自定义']);
    return h('div.st-form',
      h('p.st-lead', '诸项随改随存，作用于此后的推演。'),
      row('文风', pick('style', cfg.STYLES.map((x) => [x, x])), '推演叙事的笔调。'),
      row('自定文风', custom, '留空则只用上面所选。'),
      row('难度', pick('difficulty', [['narrative', '叙事·温和'], ['standard', '标准'], ['hardcore', '硬核']])),
      row('模式', pick('gameMode', [['yanyi', '演义'], ['light_hist', '轻度史实'], ['strict_hist', '严格史实']]), '严格史实下奏报会失真，须查访方知实情。'),
      row('推演深度', pick('aiCallDepth', [['full', '完整'], ['standard', '标准'], ['lite', '精简']]), '完整每回合约十八次调用；标准约十四次（合并后续推演）；精简约十次（略去部分人物后续推演）。越精简越省，所知越少。'),
      row('篇幅', pick('verbosity', verbs), '实录、时政记、文书、问对等的长短：精简约六成、详尽约一倍半。'),
      row('省道长官', h('div.st-inline', kaiguan('履职', { checked: s.governor, onchange: (on) => set('governor', on) }), pick('governorStrength', [['light', '轻'], ['normal', '中'], ['strong', '强']])),
        '各道主官的称职与失职只作用本道，离驻地越远越弱。力度：执行率每月至多变动一个半、三、六个百分点。'),
      h('details.st-more',
        h('summary', '细项（记忆、读取、预算）'),
        lessonLimitControl(cfg),
        row('回合读取', h('div.st-nums', numIn('qijuLookback', '起居注'), numIn('shijiLookback', '史记')), '推演时回看最近几回合的起居注与史记。'),
        row('记忆容量', h('div.st-nums', numIn('memoryAnchorKeep', '记忆锚点'), numIn('memoryArchiveKeep', '年代归档'), numIn('characterArcKeep', '角色弧线'),
          numIn('playerDecisionKeep', '决策记录'), numIn('chronicleKeep', '叙事记忆'), numIn('convKeep', '对话历史')), '超过所设回合数的记忆压缩为年代摘要。'),
        row('预算档位', h('div.st-nums', numIn('turnTokenBudget', '每回合预算', '零为不限'), numIn('contextSizeK', '上下文（K）', '零为自动'), numIn('maxOutputTokens', '输出上限', '零为自动')),
          '预算超支只示警、不阻断。上下文、输出上限留零则按模型探测。'),
        row('模型档位', pick('modelTier', [['auto', '自动'], ['high', '高'], ['medium', '中'], ['low', '低']]), '手动指定时按此裁剪结构化输出。')));
  }

  // ---------- 玩法 ----------
  function playPane() {
    const monthlyRow = row('走满三十日',
      qianzi([
        { value: 'pause', label: '满月停钟' },
        { value: 'continue', label: '不停续行' },
        { value: 'auto_infer', label: '自动推演' }
      ], { value: cfg.clockMonthlyMode(), onchange: (v) => { try { cfg.setClockMonthlyMode(v); render(); } catch (e) { toast(e.message); } } }),
      '每走满三十日自动完成代码月结后的动作；选「自动推演」而未配密钥时自动降级为停钟提示。');
    return h('div.st-form',
      h('p.st-lead', '诸开关随点随存，作用于此后的推演。标「实验」者尚在试行。'),
      cfg.toggles().map((g) => h('section.st-group', h('h5', g.group),
        g.group === '即时时钟' ? monthlyRow : null,
        h('div.st-toggles', g.rows.map((r) => kaiguan(r.label, { checked: r.on, onchange: (on) => { try { const saved = cfg.setToggle(r.key, on); if (r.key === 'clock:monthly' || (r.key === 'rigidHistEventsOff' && saved === false)) render(); } catch (e) { toast(e.message); } } }))))));
  }

  renderTabs();
  render();
  const j = juan({ title: '典章', note: '规制条例', width: '58rem', height: 'min(46rem, 86vh)', content: h('div.st-wrap', tabs, body) });
  j.closed.then(unfit);
  return j;
}
