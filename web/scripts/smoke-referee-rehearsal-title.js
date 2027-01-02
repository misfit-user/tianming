'use strict';
// 启幕与选卷用真的（ui/screens/title.js、xuanjuan.js），内核给个记事的替身，存档那一卷换成空壳：
// 隔离预演窗里只摆得出眼下许了的那一卷官方卷，绝不顺手改开普通新局；普通窗里诸卷照旧，开的是普通局。不开真剧本，不碰文件、模型与账号
const assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  installFakeDom();
  globalThis.location = new URL('file:///game/index.html?ui=new');
  document.fonts.load = async () => [];
  document.documentElement.dataset.motion = 'less';      // 卷、展一步到位
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-rehearsal-title-'));
  try {
    const load = copyModules(dir, ['ui/screens/title.js']), loads = globalThis.loads = [];
    fs.writeFileSync(path.join(dir, 'ui/screens/saves.js'), 'export const openSaves = (x) => globalThis.loads.push(x.inGame);');
    const { createTitle } = await load('ui/screens/title.js');
    const chapters = [
      { id: 'sc-tang840-840', name: '晚唐·开成五年', era: '大唐·开成五年', role: '', background: '', official: true },
      { id: 'sc-tianqi7-1627', name: '天启七年', era: '大明·天启七年秋', role: '', background: '', official: true },
      { id: 'unofficial', name: '私人卷', era: '', role: '', background: '', official: false }];

    for (const preview of [false, true]) {
      const starts = [];
      let grant = null, visits = 0;
      loads.length = 0;
      const vista = { opened: false, open() { this.opened = true; }, close() { this.opened = false; }, lift() {} };
      const game = {
        config: { canQuit: () => false, aiConfig: () => ({ configured: true }) }, saves: { list: async () => ({ slots: [], desktop: [] }) }, on: () => () => {}, once: () => () => {},
        scenarios: () => chapters, volume: () => null, fitFor: () => null,
        refereeTrial: { isWorld: () => preview, offered: (id) => grant !== null && (!id || id === grant) },
        async newGame(id, opts) { starts.push({ id, mode: opts.gameMode, offline: opts.rehearsal }); }
      };
      const root = document.createElement('main');
      document.body.append(root);
      const home = createTitle({ root, stage: { show() {}, freeze() {}, thaw() {} }, map: {}, vista, study: { setShot() {} }, game, onEnter: async () => { visits++; } });
      await home.show();
      await wait(20);
      const words = (n) => n.textContent, all = (n, fn) => n.children.flatMap((c) => [...(fn(c) ? [c] : []), ...all(c, fn)]);
      const shelf = root.find((x) => x.has('jz')), menu = (label) => all(root.children.find((x) => x.has('scr-title')), (x) => x.tagName === 'BUTTON' && words(x).includes(label))[0];
      const choose = async () => { if (shelf.has('on')) { root.find((x) => x.has('cj-gun')).click(); await wait(20); } menu('開卷').click(); await wait(20); };
      const rolls = () => all(shelf, (x) => x.has('jz-gun')).map((x) => x.getAttribute('aria-label')), said = () => words(shelf.find((x) => x.has('jz-none')));
      const go = shelf.find((x) => x.has('aj-zi'));

      menu('續卷').click();
      assert.deepEqual(loads, [false], '續卷读本窗的存档');
      if (preview) {
        await choose();
        go.click();
        assert.deepEqual(rolls(), [], '没有许可，一卷不摆');
        assert.match(said(), /读回不会恢复预演资格/);
        grant = 'unofficial';
        await choose();
        go.click();
        assert.deepEqual([rolls(), starts], [[], []], '许的不是官方卷，也不摆');

        grant = 'sc-tang840-840';
        await choose();
        assert.deepEqual(rolls(), ['晚唐·开成五年'], '只摆许了的那一卷');
        assert.equal(words(go), '隔离的离线裁判预演');
        assert.match(words(shelf), /只用离线固定答复/);
        grant = 'sc-tianqi7-1627';
        go.click();
        await wait(480);
        assert.deepEqual([rolls(), starts], [[], []], '许可换到了别的卷：不悄悄改开那一卷');
        assert.match(said(), /暂无开卷许可/);
        grant = 'sc-tang840-840';
        go.click();
        assert.equal(starts.length, 0, '用过的回绝，许可回来了也不能就地复活');
        await choose();
      } else {
        await choose();
        assert.deepEqual(rolls(), chapters.map((c) => c.name), '普通窗里诸卷都在，自家的也在');
        assert.match(words(shelf), /放手铺陈/);
        assert.equal(words(go), '入卷');
      }
      go.click();
      go.click();
      await wait(60);
      assert.deepEqual([starts, visits], [[{ id: 'sc-tang840-840', mode: 'yanyi', offline: preview }], 1], '连点两下只开一回');
      root.remove();
    }
    console.log('PASS real title selects only an existing official isolation grant, never falls through to ordinary play');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);
})().catch((error) => { console.error(error.stack || error); process.exit(1); });
