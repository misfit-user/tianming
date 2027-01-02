// 应用壳：载入（先在显卡上算舆图地形场，再起书房、舆图）→ 启幕 → 開卷／續卷 → 书案 ⇄ 舆图。
// 舞台唯一；屏与屏之间只切 DOM 层与镜头。数据与动作一律经 game（适配层）。
import { h } from './core/dom.js';
import { resolveQuality } from './core/quality.js';
import { game } from './adapter/game.js';
import { createStage } from './scene/stage.js';
import { createStudyView } from './scene/study/index.js';
import { createMapView, terrainFields } from './scene/map/index.js';
import { createVista } from './scene/vista.js';
import { LOOK_QINGLV_AGED } from './scene/map/looks.js';
import { loadingScreen } from './screens/loading.js';
import { installToasts } from './screens/toast.js';
import { createTitle } from './screens/title.js';
import { createDesk } from './screens/desk.js';
import { installNotices } from './screens/notices.js';
import { showWelcome } from './screens/welcome.js';
import { openSettings } from './screens/settings.js';

export async function startApp(root) {
  const params = new URLSearchParams(location.search);
  const q = resolveQuality();
  const load = loadingScreen(root);
  load.set('启 卷', 0.03);
  if (window.__tmBootSplash && typeof window.__tmBootSplash.done === 'function') {
    window.__tmBootSplash.done();
  }
  const kernel = game.boot();

  // 舞台先冻着：地形场要独占显卡算（与书房抢显卡要慢三倍）
  const stageHost = h('div.stage-host');
  const labels = h('div.map-labels');
  const clouds = [h('div.dive-cloud.a'), h('div.dive-cloud.b')];
  root.append(stageHost, labels, ...clouds, h('div.stage-vignette'));
  const stage = createStage(stageHost, { preserve: params.has('shot') });
  stage.freeze();
  installToasts(root, game);

  load.set('研 墨', 0.1);
  load.sub('舆图山川');
  await terrainFields(stage.renderer, {
    hiRes: q.mapHiRes,
    onProgress: (loaded, total) => {
      const mb = (loaded / 1048576).toFixed(1);
      const tot = total ? ' / ' + (total / 1048576).toFixed(1) + ' MB' : ' MB';
      load.sub('舆图山川 · ' + mb + tot);
      if (total) load.set('研 墨', 0.1 + 0.22 * Math.min(1, loaded / total));
    }
  });
  load.set('张 灯', 0.35);
  const study = stage.add(await createStudyView(stage, {
    onProgress: (s, k) => { load.sub(s); load.set('张 灯', 0.35 + k * 0.35); }
  }));
  load.set('展 图', 0.75);
  load.sub('舆图');
  const map = stage.add(await createMapView(stage, { labelLayer: labels, fov: 30 }));
  map.setActive(false);
  study.setMapSheet(await map.renderSheet({ look: LOOK_QINGLV_AGED, names: false }));
  load.set('候 驾', 0.92);
  load.sub('诸司');
  await kernel;
  // 望远的山川先画几帧：着色器在幕后编好，撤幕时才不顿
  const vista = createVista({ stage, map });
  vista.open();
  stage.show('map');
  stage.thaw();
  await stage.nextFrames(4);
  load.set('就 绪', 1);
  load.sub('');

  // 开发用「借视角」：?as=人名，以此人的身份看书案（只换界面所见，内核照旧；见 ui/model/identity.js）
  const as = params.get('as');
  if (as) game.on('game:entered', () => game.setViewAs(as));
  const desk = createDesk({ root, stage, study, map, game, labels, clouds });
  installNotices({ game, profile: () => desk.profile });
  // 内核的设置入口（无局时 Esc、缺密钥急报的「去设置」）改道来开新典章
  game.on('ui:settings', () => openSettings());
  const title = createTitle({
    root, stage, map, vista, study, game,
    onEnter: async (lift) => {
      title.hide();
      try { await desk.show(); await desk.home(); } catch (err) { desk.hide(); throw err; }
      await lift();
      showWelcome({ game, profile: () => desk.profile });
    }
  });
  // 启幕先落在幕后（一片绢色），再撤幕：山在绢色里慢慢出来
  await title.show();
  await load.done();
  game.on('game:left', () => title.show({ leaving: desk.hide() }));
  window.__newui = { stage, study, map, vista, game, title, desk };
  document.body.dataset.ready = '1';
}
