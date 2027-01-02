// 转场：入图（俯身看案上绢图 → 绢图自己发光 → 与立体舆图同机位交叉淡换 → 起山、设色由旧转鲜）与起身回案（倒过来）。
// 两个视图同在一个舞台上：书房 study、舆图 map。云从镜头前掠过是 DOM 层（clouds.jpg）。
// 开局落座（enter）不经书房：从案上那一卷的画一路俯下去，画里的天下就是局里的舆图（怎么走在 rutu.js）。
// 另有快切（toStudy / toMap）：舆图为家时，批阅、撰写、传书这些案上之事要升起书房，一片云过、交叉淡换，镜头不飞，约一秒。
import { LOOK_QINGLV, LOOK_QINGLV_AGED, RELIEF, mixLook } from './map/looks.js';
import { course } from './rutu.js';
import { SHOTS } from './study/shots.js';
import { SHEET_EXTENT } from './world.js';

const SPAN = 3600;                                // 落座入图走多久（毫秒）
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createDive({ stage, study, map, clouds = [], fov = 30, onMode = () => {} }) {
  const E = SHEET_EXTENT;
  const S = E.w / study.MAP_SHEET.w;               // 绢图上一毫米 = 舆图多少单位
  let mode = 'desk', busy = false;
  const wait = (ms) => new Promise((r) => setTimeout(() => { if (!stage.frozen) r(); }, ms));
  const hold = () => (stage.frozen ? new Promise(() => {}) : Promise.resolve());

  // 与案上绢图正俯视时一一对齐的舆图机位
  function registerPose() {
    const sp = study.sheetPose(fov);
    return { target: [E.x0 + E.w / 2, 0, E.y0 + E.h / 2], dist: sp.height * S, polar: 0.0002, az: 0 };
  }
  // 舆图这边的补间：机位、起伏、设色一起走
  function mapTween(to, { relief, look, duration }) {
    const from = { pose: map.pose(), relief: map.relief };
    return new Promise((resolve) => {
      const t0 = performance.now();
      const step = () => {
        if (stage.frozen) return;
        const k = Math.min(1, (performance.now() - t0) / (duration * 1000));
        const e = ease(k);
        const lerp = (a, b) => a + (b - a) * e;
        map.setPose({
          target: from.pose.target.map((v, i) => lerp(v, to.target[i])),
          dist: lerp(from.pose.dist, to.dist), polar: lerp(from.pose.polar, to.polar), az: lerp(from.pose.az, to.az)
        });
        map.relief = lerp(from.relief, relief);
        if (look) map.setLook(mixLook(look[0], look[1], e));
        if (k < 1) requestAnimationFrame(step); else resolve();
      };
      step();
    });
  }
  // 一片云从镜头前掠过：入图时由远及近、出图时由近及远。zIndex：盖得比哪一层高（平时在界面底下，scene.css）
  function cloudPass(direction, zIndex = 3) {
    const [a, b] = clouds;
    if (!a) return;
    const near = 'scale(1.9) translateY(4%)', mid = 'scale(1.25) translateY(0)', far = 'scale(0.9) translateY(-6%)';
    const [p0, p2] = direction > 0 ? [far, near] : [near, far];
    // 云平时 visibility:hidden（scene.css），只在掠过这一段可见：各帧都带 visibility，放完不留，回到藏着
    const all = { visibility: 'visible', zIndex };
    a.animate([{ opacity: 0, transform: p0, ...all }, { opacity: 0.85, transform: mid, offset: 0.45, ...all }, { opacity: 0, transform: p2, ...all }], { duration: 1700, easing: 'ease-in-out' });
    b?.animate([{ opacity: 0, transform: 'scaleX(-1) ' + p0, ...all }, { opacity: 0.6, transform: 'scaleX(-1) ' + mid, offset: 0.5, ...all }, { opacity: 0, transform: 'scaleX(-1) ' + p2, ...all }], { duration: 1900, delay: 120, easing: 'ease-in-out' });
  }
  // 飞行途中按进度调绢图自发光
  function glowWith(promise, curve) {
    let done = false;
    promise.then(() => { done = true; });
    const step = () => {
      const p = study.flightProgress;
      if (p != null) study.setSheetGlow(curve(p));
      if (!done && !stage.frozen) requestAnimationFrame(step);
    };
    step();
  }

  async function dive(point, dist = 820) {
    if (busy || mode !== 'desk') return;
    busy = true;
    onMode('flying');
    map.setInteractive(false);
    map.controls.minPolarAngle = 0;
    map.controls.maxDistance = 1e5;
    map.camera.fov = fov;
    map.camera.updateProjectionMatrix();
    map.relief = 0;
    map.setLook(LOOK_QINGLV_AGED);
    map.setPose(registerPose());
    // 1) 俯身：书房镜头落到绢图正上方；后半段绢图渐渐「自己发光」，屋里的光斑、光柱淡去
    const flight = study.flyTo(study.sheetPose(fov), 1.35);
    glowWith(flight, (p) => smooth(0.5, 1.0, p));
    await wait(950);
    cloudPass(+1);
    await flight;
    await hold();
    study.setSheetGlow(1);
    // 2) 换画：案上这幅绢图与立体舆图同一机位，交叉淡换
    map.setActive(true);
    await stage.fadeTo('map', 0.5);
    mode = 'map';
    onMode('map');
    // 3) 起山：地形由平而起，设色由旧转鲜，镜头斜倾到落点
    await mapTween(landing(point, dist), { relief: RELIEF, look: [LOOK_QINGLV_AGED, LOOK_QINGLV], duration: 2.0 });
    settle();
  }
  // 落点：point 的上空；没有落处的看天下。看全境、看天下那么远的，镜头端正些
  const landing = (point, dist) => {
    const [x, y] = point || [1190, 690], far = point ? dist : 1500, wide = far > 1350;
    return { target: [x, 0, y], dist: far, polar: wide ? 0.52 : 0.8, az: wide ? 0 : 0.04 };
  };
  // 到了：舆图交给人操控
  function settle() {
    map.controls.minPolarAngle = 0.12;
    map.controls.maxDistance = 2600;
    map.setInteractive(true);
    onMode('settled');
    busy = false;
  }

  // 落座入图：案面盖着的时候先把舆图备好，再从案上那一卷的画里俯下去，落到 point 上空。
  // ready()：等案上收拾停当，回话是画在屏上的框与渲它的那一镜（没有画的，就从高处落下来）；near(一刻)：案面跟着迎面放大、淡去；lift()：淡尽了，撤掉它
  async function enter(point, dist = 820, { ready, near, lift }) {
    if (busy || mode !== 'desk') return;
    busy = true;
    onMode('flying');
    const calm = document.documentElement.dataset.motion === 'less', cam = map.camera, { w, h } = map.size, home = landing(point, dist);
    const spot = [home.target[0], home.target[2]], goal = { ...home, target: spot, fov };
    const high = { box: { x: 0, y: 0, width: w, height: h }, shot: { target: [spot[0], spot[1] - dist * 0.1], dist: home.dist * 2.2, polar: 0.42, az: 0, fov } };
    const way = (from) => course({ ...from, home: goal, w, h });
    // 摆到某一刻：视野、画面挪开几成、机位、设色
    function stand(now) {
      cam.fov = now.fov;
      cam.setViewOffset(1, 1, ...now.shift, 1, 1);
      map.resize(map.size.w, map.size.h);
      map.setPose(now.pose);
      cam.updateMatrixWorld();
      map.uniforms.uCam.value.copy(cam.position);
      map.setLook(mixLook(LOOK_QINGLV_AGED, LOOK_QINGLV, now.look));
    }
    let off = null;
    try {
      map.setInteractive(false);
      map.controls.minPolarAngle = 0;
      map.controls.maxDistance = 1e5;
      map.relief = RELIEF;
      // 幕后先画几帧：书房（头一回批阅时不顿）、落定那一镜的城郭林木、高处那一镜的疆界题名，显卡都备下了，路上才不卡
      stage.show('study');
      stage.thaw();
      await stage.nextFrames(1);
      stage.show('map');
      map.setActive(true);
      for (const t of [1, 0]) { stand(way(high)(t)); await stage.nextFrames(1); }
      stage.freeze();
      const at = way(await ready() || high), t0 = performance.now();
      let cloudy = !calm, over = true;
      // 案面还严实的时候舆图歇着，案面自己走得顺；一开始淡，舆图就醒过来，往后两边同在一帧里动，画与舆图处处对得上
      await new Promise((done) => {
        function step() {
          const t = calm ? 1 : Math.min(1, (performance.now() - t0) / SPAN), now = at(t);
          if (cloudy && t > 0.24) { cloudy = false; cloudPass(+1, 35); }
          if (now.a < 1) stand(now);
          if (now.a < 1 && mode === 'desk') {
            mode = 'map';
            off = map.onFrame(step);
            stage.thaw();
            onMode('map');
          }
          if (over) near(now);
          if (over && !now.a) { over = false; lift(); }
          if (t === 1) done();
          else if (mode === 'desk') requestAnimationFrame(step);
        }
        step();
      });
    } finally {
      off?.();
      cam.clearViewOffset();
      cam.fov = fov;
      map.resize(map.size.w, map.size.h);
      busy = false;
    }
    map.setPose(home);
    map.setLook(LOOK_QINGLV);
    settle();
  }

  async function rise() {
    if (busy || mode !== 'map') return;
    busy = true;
    onMode('flying');
    map.setInteractive(false);
    map.controls.minPolarAngle = 0;
    map.controls.maxDistance = 1e5;
    // 1) 落山：地形压平、设色转旧，镜头回到正俯视对齐位
    await mapTween(registerPose(), { relief: 0, look: [LOOK_QINGLV, LOOK_QINGLV_AGED], duration: 1.5 });
    // 2) 换回书房（书房一直停在绢图正上方那一帧）
    cloudPass(-1);
    await stage.fadeTo('study', 0.55);
    map.setActive(false);
    mode = 'desk';
    onMode('desk');
    // 3) 起身：镜头回到御案，前半段屋里的光回来
    const s = SHOTS.desk;
    const back = study.flyTo({ pos: s.pos, look: s.look, fov: s.fov }, 1.3);
    glowWith(back, (p) => 1 - smooth(0.0, 0.5, p));
    await back;
    study.setSheetGlow(0);
    onMode('desk-settled');
    busy = false;
  }

  // 快切去书房：书房镜头留在原处，由接手的页面（批阅、撰写、传书、召对……）自己飞到所需机位；舆图记下此刻机位，回来时原样还原
  let mapPose = null;
  async function toStudy() {
    if (busy || mode !== 'map') return;
    busy = true;
    onMode('flying');
    mapPose = map.pose();
    map.setInteractive(false);
    study.setSheetGlow(0);
    cloudPass(-1);
    await stage.fadeTo('study', 0.45);
    map.setActive(false);
    mode = 'desk';
    onMode('desk');
    onMode('desk-settled');
    busy = false;
  }
  // 离局：舆图上的诸般收起，画面留在原处，由启幕接手（绢色的幕铺过来再换）。正飞着的先飞完——半路撒手，它收尾时会把台上换成书房
  async function leave() {
    while (busy) await new Promise((r) => setTimeout(r, 50));
    mapPose = null;
    study.setSheetGlow(0);
    if (mode !== 'map') return;
    map.setInteractive(false);
    map.setActive(false);
    mode = 'desk';
    onMode('desk');
    onMode('desk-settled');
  }
  // 快切回舆图：起伏、设色、机位一步到位（离开时的样子）
  async function toMap() {
    if (busy || mode !== 'desk') return;
    busy = true;
    onMode('flying');
    map.camera.fov = fov;
    map.camera.updateProjectionMatrix();
    map.relief = RELIEF;
    map.setLook(LOOK_QINGLV);
    map.controls.minPolarAngle = 0.12;
    map.controls.maxDistance = 2600;
    map.setPose(mapPose || { target: [1190, 0, 690], dist: 1500, polar: 0.52, az: 0 });
    map.setActive(true);
    cloudPass(+1);
    await stage.fadeTo('map', 0.45);
    mode = 'map';
    onMode('map');
    map.setInteractive(true);
    onMode('settled');
    busy = false;
  }

  return { dive, enter, rise, toStudy, toMap, leave, get mode() { return mode; }, get busy() { return busy; } };
}
