#!/usr/bin/env node
// 新界面剧本工坊 · 画师（web/ui/adapter/workshop-painter.js）与接它的那张单（web/ui/workshop/agent/painter.js）。
// 真跑那一层，对面坐几家脾气不同的替身：有的不认 response_format，有的嫌尺寸小，有的字段另有叫法，有的只肯在对话里出图。
//   填哪种地址都接得上，存下的游戏也读得懂；Key 空着用谁的、换了一家不把别家的 Key 送出去；
//   被退回的照它说的改了再发，试通了的记住、下回一趟就成；照旧图改走对的口、图带得过去；
//   钱不够、不肯画、模型名不对、网断了，各说各的缘由，不乱换法子重发（免得付两回钱）；停得下来。
//   那张单真开起来：缺哪样光标到哪样，名单里挑得着，试画的收起再打开还在，换了一家就不作数。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, installDarkroom, copyModules } = require('./lib/workshop-fake-dom.js');
const { all, button, until, tick } = require('./lib/workshop-fake-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-painter] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
// 画好的一张：PNG 打头，里头写着多大、是谁画的
const png = (size, who = '') => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from(' ' + size + ' ' + who + '画'.repeat(300))]).toString('base64');
const OLD = 'data:image/jpeg;base64,' + Buffer.from('旧像 768x1152').toString('base64');

(async () => {
  installFakeDom();
  let house = null;            // 眼下对面坐着的那一家：(口, 正文, 请求) → [状态, 回话, 头] | 抛
  const log = [];              // 收到的每一回：{ url, door, key, body, form }
  globalThis.fetch = async (url, init = {}) => {
    const form = init.body instanceof FormData ? init.body : null, body = form ? Object.fromEntries([...form.keys()].map((k) => [k, form.getAll(k).length > 1 ? form.getAll(k) : form.get(k)])) : init.body ? JSON.parse(init.body) : null;
    const u = new URL(url), at = { url: String(url), door: u.pathname.replace(/^.*?\/(?:v1|openai)(?=\/)/, ''), key: (init.headers || {}).Authorization || '', body, form: !!form, signal: init.signal };
    log.push(at);
    const [status, said, headers = {}] = await house(at);
    const text = typeof said === 'string' ? said : J(said);
    return { ok: status < 400, status, headers: { get: (k) => headers[k] ?? null }, text: async () => text };
  };
  const { shelf } = installDarkroom();
  window.TM = { AuthoringAgent: { loadEditorApiConfig: () => ({ key: 'sk-main', url: 'https://relay.test/v1', model: 'chat' }) } };
  const kept = () => JSON.parse(localStorage.getItem('tm_api_image') || 'null');
  const forget = () => { localStorage.removeItem('tm_ws_image_ways'); log.length = 0; };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-painter-'));
  try {
    const load = copyModules(dir, ['ui/workshop/agent/painter.js']);
    const P = await load('ui/adapter/workshop-painter.js');
    const { doorOf, painterState, painterHint, spareKey, connectPainter, painterModels, paint } = P;
    const why = async (job = {}, opts) => { try { await paint(Object.assign({ prompt: '一位尚书' }, job), opts); return null; } catch (err) { return err; } };

    // ———— 接上 ————
    const base = (u) => (doorOf(u) || {}).base;
    check(['https://a.test', 'https://a.test/v1/', 'a.test/v1/images/generations', 'https://a.test/v1/images/edits?x=1', 'https://a.test/v1/chat/completions'].every((u) => base(u) === 'https://a.test/v1'), '填基址、填整条地址，认作同一家');
    check(base('https://a.test/api/paas/v4') === 'https://a.test/api/paas/v4' && base('https://a.test/v1beta/openai') === 'https://a.test/v1beta/openai' && doorOf('  ') === null, '别的版本号不改写；空着就是没填');
    check(!painterState().ready && painterHint() === 'https://relay.test/v1', '还没接：地址先垫上对话模型那一家的');
    check(connectPainter({ url: '', model: 'm' }).lack === 'url' && connectPainter({ url: 'https://relay.test', model: ' ' }).lack === 'model' && !kept(), '缺地址、缺模型名，说得出缺哪样，什么也不存');
    check(connectPainter({ url: 'relay.test', model: 'gpt-image-2.6-flare' }).ok && kept().url === 'https://relay.test/v1/images/generations' && kept().key === '', '同一家的 Key 可以空着；存的是整条地址，游戏里读它的几处都认得');
    check(painterState().ready && painterState().url === 'https://relay.test/v1' && painterState().model === 'gpt-image-2.6-flare' && !painterState().own, '接的是哪一家、哪个模型，说得出');
    check(spareKey('https://relay.test/v1') === 'main' && spareKey('https://other.test/v1') === '' && connectPainter({ url: 'https://other.test/v1', model: 'm' }).lack === 'key' && kept().url.includes('relay.test'), '换了一家没填 Key：不接，也不把对话模型的 Key 送过去');
    check(connectPainter({ url: 'https://other.test/v1', key: 'sk-own', model: 'm' }).ok && spareKey('other.test') === 'own' && connectPainter({ url: 'https://other.test', model: 'm2' }).ok && kept().key === 'sk-own', '只换模型名，Key 留空照用原来的');
    check(!connectPainter({ url: 'https://third.test', model: 'm' }).ok, '又换一家：先前单填的 Key 也不往那边送');

    // ———— 有哪些会画的 ————
    house = () => [200, { data: ['gpt-6', 'gpt-image-2.6-flare', 'image-moderation-2', 'Qwen/Qwen-Image', 'text-embedding-3', 'black-forest-labs/FLUX.1-dev'].map((id) => ({ id })) }];
    let got = await painterModels({ url: 'https://other.test', key: '' });
    check(J(got.names) === J(['Qwen/Qwen-Image', 'black-forest-labs/FLUX.1-dev', 'gpt-image-2.6-flare']) && got.all === 6 && log[0].door === '/models' && log[0].key === 'Bearer sk-own', '只列会画图的：' + J(got));
    house = () => [200, { data: [{ id: 'a/chat', architecture: { output_modalities: ['text'] } }, { id: 'a/nameless', architecture: { output_modalities: ['image', 'text'] } }] }];
    check(J((await painterModels({ url: 'https://other.test', key: 'k' })).names) === J(['a/nameless']), '那一家自己标了会出图的，照它标的');
    const asked = async (o) => { try { await painterModels(o); return ''; } catch (err) { return err.message; } };
    house = () => [404, 'no'];
    check((await asked({ url: 'https://other.test' })).includes('不列名单') && (await asked({ url: 'https://third.test' })).includes('Key'), '不列名单的、还没填 Key 的，各说各的');

    // ———— GPT 图像：不认 response_format，尺寸只有几种 ————
    const gpt = ({ door, body, form }) => {
      if (body.response_format) return [400, { error: { message: "Unknown parameter: 'response_format'.", param: 'response_format' } }];
      if (!['1024x1024', '1024x1536', '1536x1024', 'auto'].includes(body.size)) return [400, { error: { message: "Invalid value: '" + body.size + "'. Supported sizes are: '1024x1024', '1024x1536', '1536x1024', and 'auto'.", param: 'size' } }];
      if (door === '/images/generations') return body.image ? [400, { error: { message: "Unknown parameter: 'image'." } }] : [200, { data: [{ b64_json: png(body.size, 'gpt') }] }];
      if (door === '/images/edits') return form && (body.image || body['image[]']) ? [200, { data: [{ b64_json: png(body.size, 'gpt改') }] }] : [400, { error: { message: "Missing required parameter: 'image'." } }];
      return [404, { error: { message: 'Invalid URL' } }];
    };
    connectPainter({ url: 'https://relay.test', model: 'gpt-image-2.6-flare' });
    forget();
    house = gpt;
    got = await paint({ prompt: '一位尚书', shape: '竖' });
    check(log.length === 1 && log[0].door === '/images/generations' && log[0].body.size === '1024x1536' && log[0].key === 'Bearer sk-main', 'GPT 图像：一趟就成');
    check(got.width === 768 && got.height === 1152 && got.src.startsWith('data:image/webp;base64,'), '画好的缩小、洗好了才交出来');
    forget();
    await paint({ prompt: '胡子再长些', shape: '竖', from: [OLD, OLD] });
    check(log.length === 1 && log[0].form && log[0].door === '/images/edits' && log[0].body['image[]'].length === 2 && log[0].body['image[]'][0].type === 'image/jpeg' && log[0].body['image[]'][0].size > 10, '照旧图改：走改图的口，几张都带过去');
    window.Capacitor = { isNativePlatform: () => true };
    house = (at) => (at.door === '/images/edits' && !at.form && at.body.images[0].image_url === OLD ? [200, { data: [{ b64_json: png(at.body.size) }] }] : [404, 'no']);
    forget();
    await paint({ prompt: '胡子再长些', from: [OLD] });
    check(log.length === 1 && !log[0].form, '手机端发不出表单：改图用 JSON 的写法');
    delete window.Capacitor;

    // ———— 嫌小的、另有叫法的、列了单子的 ————
    connectPainter({ url: 'https://ark.test/api/v3', key: 'k', model: 'my-endpoint' });   // 名字上看不出是哪一家
    forget();
    house = ({ body }) => { const [w, h] = (body.size || '0x0').split('x').map(Number); return w * h < 3686400 ? [400, { error: { message: 'The parameter `size` specified in the request is not valid: image size must be at least 3686400 pixels.' } }] : [200, { data: [{ b64_json: png(body.size) }] }]; };
    await paint({ prompt: '一位尚书', shape: '竖' });
    check(J(log.map((x) => x.body.size)) === J(['1024x1536', '1728x2304']), '嫌小：换够大的再发：' + J(log.map((x) => x.body.size)));
    await paint({ prompt: '又一位', shape: '竖' });
    check(log.length === 3 && log[2].body.size === '1728x2304', '试通了的记住：下回一趟就成');
    connectPainter({ url: 'https://ark.test/api/v3', key: 'k', model: 'doubao-seedream-5-0' });
    forget();
    await paint({ prompt: '一位尚书', from: [OLD] });
    check(log.length === 1 && log[0].door.endsWith('/images/generations') && log[0].body.image === OLD && log[0].body.watermark === false, '豆包：旧图放在画图的口上，不盖水印');
    connectPainter({ url: 'https://relay.test', model: 'flux-kontext-pro' });
    forget();
    house = gpt;
    await paint({ prompt: '换一身绯袍', from: [OLD] });
    check(log[0].door === '/images/generations' && log.every((x) => x.body.image), '画图的口不收旧图：换改图的口，不丢下旧图另画一张不相干的：' + J(log.map((x) => x.door)));
    connectPainter({ url: 'https://api.siliconflow.test/v1', key: 'k', model: 'Qwen/Qwen-Image-Edit' });
    shelf.set('https://cdn.test/1.png', async () => ({ ok: true, blob: async () => Object.assign(new Blob(['x'], { type: 'image/png' }), { size0: [1056, 1584] }) }));
    forget();
    house = ({ body }) => (body.size || body.response_format ? [400, { message: 'extra field' }] : [200, { images: [{ url: 'https://cdn.test/1.png' }] }]);
    got = await paint({ prompt: '换一身绯袍', from: [OLD, OLD, OLD] });
    check(log.length === 1 && log[0].body.image_size && log[0].body.image2 === OLD && log[0].body.image3 === OLD && got.width === 768, '硅基流动：尺寸、几张旧图各用它的叫法；给网址的取下来');
    connectPainter({ url: 'https://relay.test', model: 'some-model' });
    forget();
    house = ({ body }) => (body.response_format ? [400, { error: { message: 'response_format is not supported' } }] : body.size !== '1080x1440' && body.size !== '1440x1080' ? [422, { detail: 'size must be one of 720x720, 1440x1080, 1080x1440' }] : [200, { data: [{ b64_json: png(body.size) }] }]);
    await paint({ prompt: '一位尚书', shape: '竖' });
    check(log.length === 3 && log[2].body.size === '1080x1440' && !('response_format' in log[2].body), '不认的那一样拿掉；列了尺寸的挑最贴的：' + J(log.map((x) => x.body.size)));
    forget();
    house = ({ body }) => (body.size ? [400, { error: { message: 'size not allowed' } }] : [200, { data: [{ b64_json: png('512x512') }] }]);
    await paint({ prompt: '一位尚书', shape: '方' });
    check(!('size' in log[log.length - 1].body), '哪种尺寸都不认：不写，由它定');

    // ———— 只在对话里出图的 ————
    forget();
    house = ({ door, body }) => (door !== '/chat/completions' ? [404, '<html>没有这一页</html>'] : body.image_config ? [400, { error: { message: 'Unrecognized field: image_config' } }] : [200, { choices: [{ message: { content: '画好了：![像](data:image/png;base64,' + png('832x1248') + ')' } }] }]);
    got = await paint({ prompt: '一位尚书', shape: '横' });
    const last = log[log.length - 1];
    check(last.door === '/chat/completions' && last.body.messages[0].content.includes('3:2') && got.width === 768, '画图的口没有，换到对话里画：画幅写进话里');
    forget();
    connectPainter({ url: 'https://relay.test/v1/chat/completions', model: 'my-painter' });
    house = ({ body }) => [200, 'data: ' + J({ choices: [{ delta: { content: '好' } }] }) + '\n\ndata: ' + J({ choices: [{ delta: { images: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,' + png('832x1248', body.messages[0].content[1].image_url.url === OLD ? '改' : '') } }] } }] }) + '\n\ndata: [DONE]\n'];
    got = await paint({ prompt: '换绯袍', from: [OLD] });
    check(log.length === 1 && log[0].door === '/chat/completions' && got.width === 768, '填的就是对话的口：头一趟就走它；一段一段回的也拼得起来');
    connectPainter({ url: 'https://openrouter.ai/api/v1', key: 'k', model: 'x/y' });
    forget();
    house = ({ door, body }) => (door === '/images' && body.input_references[0].image_url.url === OLD ? [200, { data: [{ b64_json: png('832x1248'), media_type: 'image/png' }] }] : [404, 'no']);
    await paint({ prompt: '换绯袍', from: [OLD] });
    check(log.length === 1 && log[0].body.aspect_ratio === '2:3', 'OpenRouter 有自己的一口');

    // ———— 画不成的 ————
    connectPainter({ url: 'https://relay.test', model: 'gpt-image-2.6-flare' });
    const once = async (status, said, headers) => { forget(); house = () => [status, said, headers]; const err = await why(); return [err && err.message, log.length]; };
    for (const [status, said, word] of [
      [401, { error: { message: 'Incorrect API key provided: sk-abcdefgh1234' } }, 'Key 不对'],
      [429, { error: { message: 'You exceeded your current quota', code: 'insufficient_quota' } }, '钱不够'],
      [400, { error: { message: 'Your request was rejected as a result of our safety system.' } }, '不肯画'],
      [404, { error: { message: 'The model `gpt-image-2.6-flare` does not exist' } }, '没有叫「gpt-image-2.6-flare」'],
      [503, { error: { message: '当前分组 default 下对于模型 gpt-image-2.6-flare 无可用渠道' } }, '没有叫'],
      [502, 'Bad gateway', '岔子（502）'],
      [200, '卡住了', '读不懂']]) {
      const [text, times] = await once(status, said);
      check(text && text.includes(word) && times === 1, status + '：说清缘由，不重发：' + text + ' ×' + times);
      check(!text.includes('sk-'), '原话里抄着的 Key 不带出来');
    }
    forget();
    let nth = 0;
    house = ({ body }) => (++nth === 1 ? [429, { error: { message: 'Rate limit' } }, { 'retry-after': '0.01' }] : [200, { data: [{ b64_json: png(body.size) }] }]);
    await paint({ prompt: '一位尚书' });
    check(nth === 2, '画得太快被限住：等一等再发');
    forget();
    house = () => { throw new TypeError('Failed to fetch'); };
    check((await why()).message.includes('连不上') && log.length === 1, '网断了：说一声，不重发');
    forget();
    house = () => [404, 'nope'];
    const none = await why();
    check(none.message.includes('不会画图') && J(log.map((x) => x.door)) === J(['/images/generations', '/chat/completions']), '哪个口都没有：说这个地址不会画图');
    forget();
    const halt = new AbortController();
    house = ({ signal }) => new Promise((_ok, no) => { signal.addEventListener('abort', () => no(signal.reason)); setTimeout(() => halt.abort(), 5); });
    const stopped = await why({}, { signal: halt.signal });
    check(stopped.name === 'AbortError' && log.length === 1, '人叫停：当下就停，不再发');
    shelf.set('https://shut.test/1.png', async () => { throw new TypeError('Failed to fetch'); });
    forget();
    house = () => [200, { data: [{ url: 'https://shut.test/1.png' }] }];
    const away = await why();
    check(away.message.includes('取不下来') && away.link === 'https://shut.test/1.png' && log.length === 1, '画好了却不让取的：给出网址，不重画');

    // ———— 接它的那张单 ————
    const { painterPane } = await load('ui/workshop/agent/painter.js');
    const seat = () => { const el = document.createElement('div'); el.append(...painterPane().nodes); document.body.replaceChildren(el); return el; };
    const inputs = (el) => all(el, (e) => e.tagName === 'INPUT'), rows = (el) => all(el, (e) => e.has('ws-pick-row')).map((e) => e.textContent), write = (box, v) => { box.value = v; box.fire('input'); };
    localStorage.removeItem('tm_api_image');
    forget();
    let el = seat();
    check(el.textContent.includes('还没接') && !inputs(el).length, '没接的时候只一枚钮，不摆那三格');
    button(el, '接生图模型').click();
    let [url, key, name] = inputs(el);
    check(url.value === 'https://relay.test/v1' && key.placeholder.includes('可以空着') && document.activeElement === name, '点开：地址垫上对话模型那一家，Key 可以空着，光标落在要填的那一格');
    write(url, 'https://other.test');
    check(key.placeholder === 'sk-……', '换了一家：Key 得填');
    button(el, '接上').click();
    check(el.textContent.includes('Key 要填') && document.activeElement === key && !kept(), '缺 Key 就按接上：说缺哪样，光标过去，什么也不存');
    key.value = 'sk-x';
    house = () => [200, { data: ['gpt-image-a', 'gpt-image-b', 'flux-c', 'chat'].map((id) => ({ id })) }];
    button(el, '看看有哪些').click();
    await until(() => rows(el).length, '名单');
    check(J(rows(el)) === J(['flux-c', 'gpt-image-a', 'gpt-image-b']) && log[0].key === 'Bearer sk-x', '会画图的列出来挑');
    write(name, 'GPT');
    check(J(rows(el)) === J(['gpt-image-a', 'gpt-image-b']), '写几个字就筛');
    name.send('keydown', { key: 'ArrowDown' });
    name.send('keydown', { key: 'ArrowDown' });
    name.send('keydown', { key: 'Enter' });
    check(name.value === 'gpt-image-b' && !rows(el).length && !kept(), '↑↓ 挑、回车写上：这一下回车只写名字，不接');
    house = () => [200, { data: ['chat'] }];
    button(el, '看看有哪些').click();
    await until(() => el.textContent.includes('看不出哪个会画图'), '一个也没有');
    name.send('keydown', { key: 'Enter' });
    check(kept().model === 'gpt-image-b' && kept().key === 'sk-x' && !inputs(el).length && el.textContent.includes('gpt-image-b') && el.textContent.includes('other.test'), '再回车就接上：收成一句话，说接的是哪个');

    let letGo = null;
    house = ({ body }) => new Promise((ok) => { letGo = (v) => ok(v || [200, { data: [{ b64_json: png(body.size) }] }]); });
    forget();
    button(el, '试画一张').click();
    await until(() => letGo, '去画');
    check(all(el, (e) => e.has('wet')).length === 1 && button(el, '再试一张').disabled, '试画：等着的时候摆一张洇着墨的，不能连点');
    el = seat();
    check(all(el, (e) => e.has('wet')).length === 1, '收起再打开，还画着');
    letGo();
    await until(() => el.textContent.includes('通了'), '画好');
    check(el.textContent.includes('768 × 1152') && all(el, (e) => e.tagName === 'IMG').length === 1 && !button(el, '再试一张').disabled, '画好了照图摆，说多大、用了几秒');
    house = () => [200, { data: [{ url: 'https://shut.test/1.png' }] }];
    button(el, '再试一张').click();
    await until(() => el.textContent.includes('没画成'), '取不下来');
    check(all(el, (e) => e.tagName === 'A')[0].getAttribute('href') === 'https://shut.test/1.png', '取不下来的给出网址，可以去看');
    letGo = null;
    house = ({ signal }) => new Promise((_ok, no) => { letGo = no; signal.addEventListener('abort', () => no(signal.reason)); });
    button(el, '再试一张').click();
    await until(() => letGo, '又去画');
    button(el, '停').click();
    await until(() => el.textContent.includes('停下了'), '停');
    button(el, '换一个').click();
    write(inputs(el)[2], 'flux-c');
    button(el, '接上').click();
    check(kept().model === 'flux-c' && !el.textContent.includes('停下了') && !!button(el, '试画一张'), '换了模型：先前试的不作数，重新试');
    await tick();
    console.log('[smoke-workshop-newui-painter] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);
})().catch((err) => { console.error(err); process.exit(1); });
