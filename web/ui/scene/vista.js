// 望远：把舆图斜到近乎贴地去看，层层山退进绢色的天里——启幕与选卷的底景。
// 借的就是局里那幅舆图：换一支长焦镜头，地势拔高，远雾提近，设色用案上旧绢那一套，撤下图外的案面与疆界、题名、城郭（map.setBare）。
// close 时镜头、视野、天色、看法与辖区的浓淡照原样还回去。
import * as THREE from 'three';
import { LOOK_QINGLV, LOOK_QINGLV_AGED } from './map/looks.js';

// 机位：target、dist、polar、az 同舆图的 setPose；fov 收窄，远近的山才叠得起来；lift 画面往下推屏高的几成，天头让出来题字；
// near、far 远雾自注视距离的几倍处起、到几倍处化尽；relief 地势拔到多高。
// 启幕这一望：自东海西望，左边是高原压上来，右下是中原与海——山势自左上往右下斜，右上一片天
export const FAR = { target: [1070, 0, 640], dist: 950, polar: 1.36, az: 1.05, fov: 15, lift: 0.26, near: 1.05, far: 1.75, relief: 50 };

const RAD = Math.PI / 180;
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const calm = () => document.documentElement.dataset.motion === 'less';

export function createVista({ stage, map }) {
  const u = map.uniforms, cam = map.camera, fog = u.uFogColor.value;
  const sky = new THREE.Color().setRGB(fog.x, fog.y, fog.z, THREE.SRGBColorSpace);   // 天与远雾同一个色，地的尽头才看不出边
  const hooks = new Set();
  let kept = null, off = null, tween = null, clock = 0;
  let now = { ...FAR };
  const glance = { x: 0, y: 0, tx: 0, ty: 0 };       // 指针偏在屏上哪边：镜头跟着略略侧一侧头，近山远山便错开

  const lens = () => {
    // 窗子比十六比九窄的，视野照宽度放开：左右该看得见的（立在两边的榜题）一处不少
    const s = map.size, wide = Math.max(1, 16 / 9 / (s.w / s.h)), fov = 2 * Math.atan(Math.tan(now.fov * RAD / 2) * wide) / RAD;
    if (cam.fov === fov && cam.view && cam.view.offsetY === -now.lift) return;
    cam.fov = fov;
    cam.setViewOffset(1, 1, 0, -now.lift, 1, 1);
    map.resize(s.w, s.h);
  };
  function frame(_t, _camera, dt) {
    if (tween) tween();
    // 极慢地横着走、回来，两分半钟一个来回，像有人在案上缓缓地移着手卷
    let sway = 0;
    if (!calm()) {
      clock += dt;
      sway = Math.sin(clock / 150 * Math.PI * 2);
      const k = Math.min(1, dt * 1.6);
      glance.x += (glance.tx - glance.x) * k;
      glance.y += (glance.ty - glance.y) * k;
    }
    const az = now.az + sway * 0.016 + glance.x * 0.012, side = sway * now.dist * 0.026;
    lens();
    map.setPose({ target: [now.target[0] + Math.cos(now.az) * side, 0, now.target[2] - Math.sin(now.az) * side], dist: now.dist, polar: now.polar - glance.y * 0.005, az });
    cam.updateMatrixWorld();
    u.uCam.value.copy(cam.position);
    u.uFogNear.value = now.dist * now.near;
    u.uFogFar.value = now.dist * now.far;
    u.uRelief.value = now.relief;
    u.uLayer.value = 0;
    u.uFocus.value = 0;
    for (const fn of hooks) fn();
  }
  // 镜头走到另一处：to 只写要变的几项；从半路再飞，就自半路接着走。界面动静收到最少时一步到位
  function fly(to, seconds = 2.6, curve = ease) {
    const from = now, goal = { ...now, ...to }, t0 = performance.now(), ms = calm() ? 0 : seconds * 1000;
    return new Promise((resolve) => {
      const mine = () => {
        const k = ms ? Math.min(1, (performance.now() - t0) / ms) : 1, e = curve(k);
        now = Object.fromEntries(Object.entries(goal).map(([key, v]) => [key, Array.isArray(v) ? v.map((x, i) => from[key][i] + (x - from[key][i]) * e) : from[key] + (v - from[key]) * e]));
        if (k >= 1 && tween === mine) tween = null;
        if (k >= 1) resolve();
      };
      tween = mine;
      if (!ms) mine();
    });
  }
  const onMove = (e) => { glance.tx = e.clientX / innerWidth * 2 - 1; glance.ty = e.clientY / innerHeight * 2 - 1; };

  return {
    get opened() { return !!kept; },
    get pose() { return now; },
    // 换上望远的镜头（舞台换到舆图由调用的人来：stage.show('map') 或淡换）
    open(at = FAR) {
      now = { ...FAR, ...at };
      if (kept) return;
      kept = { pose: map.pose(), fov: cam.fov, sky: map.scene.background, layer: u.uLayer.value, focus: u.uFocus.value };
      map.setInteractive(false);
      map.setActive(false);
      map.select(null);
      map.setBare(true);
      map.setLook(LOOK_QINGLV_AGED);
      map.scene.background = sky;
      window.addEventListener('pointermove', onMove);
      off = map.onFrame(frame);
      frame(0, cam, 0);
    },
    // 还给局里
    close() {
      if (!kept) return;
      const k = kept;
      kept = tween = null;
      off();
      window.removeEventListener('pointermove', onMove);
      cam.clearViewOffset();
      cam.fov = k.fov;
      const s = map.size;
      map.resize(s.w, s.h);
      map.setPose(k.pose);
      map.scene.background = k.sky;
      u.uLayer.value = k.layer;
      u.uFocus.value = k.focus;
      map.setLook(LOOK_QINGLV);
      map.setBare(false);
    },
    fly,
    // 雾里出山：先是一片绢色（雾压到画面最近的一线地上，约注视距离的七成七），随即由近及远散开，越远散得越慢
    lift(seconds = 4) {
      const { near, far } = now;
      now = { ...now, near: 0.5, far: 0.77 };
      return fly({ near, far }, seconds, (k) => 1 - (1 - k) ** 2);
    },
    // 图上一处（世界坐标）此刻在屏上哪里：[x, y, 是否在镜头背后]；onFrame 每帧镜头动完叫一回，立在图上的榜题照它摆
    spot: (x, y) => map.worldToScreen(x, y),
    onFrame(fn) { hooks.add(fn); return () => hooks.delete(fn); }
  };
}
