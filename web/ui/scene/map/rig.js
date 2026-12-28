// 舆图的镜头：摆位、推拉、键盘平移、夹在图内、俯角随远近——每帧要动镜头的都在这里动完。
// 动完把镜头的矩阵重算一遍再交出去：旗、人名签、行军线在画面之前就按这一帧的镜头投影摆位。
// three 的 lookAt 先按「新位置、旧朝向」算一回矩阵，拿那一份投影，推拉时旗会离治所上下差几十像素，停稳才归位。
import * as THREE from 'three';
import { VIEWS } from './looks.js';

const KEY_PAN = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
const typing = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
// 俯角随远近：拉远近乎正俯视（看大势），推近斜下来（看山川起伏）
const tiltFor = (dist) => { const t = Math.min(1, Math.max(0, (dist - 150) / 1850)); return 0.95 - 0.6 * t * t * (3 - 2 * t); };

// w、h 舆图的宽高（世界单位）；held() 为真时键盘不挪图（开着展卷、册页、右键单）
export function createRig({ camera, controls, w, h, held = () => false }) {
  const keysDown = new Set();
  const onKeyDown = (e) => { if (KEY_PAN[e.code] && !typing(e.target) && !e.ctrlKey && !e.altKey && !e.metaKey) keysDown.add(e.code); };
  const onKeyUp = (e) => keysDown.delete(e.code);
  const onBlur = () => keysDown.clear();
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  const pan = new THREE.Vector3(), off = new THREE.Vector3(), sph = new THREE.Spherical();
  const distance = () => camera.position.distanceTo(controls.target);
  const shift = (dx, dz) => { pan.set(dx, 0, dz); controls.target.add(pan); camera.position.add(pan); };

  // 推拉到某个距离（注视点不动，俯角由 steer 跟着远近走），约 0.8 秒
  let tween = null;
  function zoomTo(to, ms = 800) {
    const from = distance(), t0 = performance.now();
    tween = () => {
      const k = Math.min(1, (performance.now() - t0) / ms), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      off.subVectors(camera.position, controls.target).setLength(from + (to - from) * e);
      camera.position.copy(controls.target).add(off);
      if (k >= 1) tween = null;
    };
  }

  // 键盘平移（随远近定速）、镜头中心夹在图内、俯角跟着远近缓缓走
  function steer(dt) {
    if (keysDown.size && !held()) {
      let dx = 0, dz = 0;
      for (const k of keysDown) { dx += KEY_PAN[k][0]; dz += KEY_PAN[k][1]; }
      const az = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
      const v = distance() * 0.9 * dt;
      shift((dx * Math.cos(az) + dz * Math.sin(az)) * v, (-dx * Math.sin(az) + dz * Math.cos(az)) * v);
    }
    const cx = Math.min(w - 60, Math.max(60, controls.target.x)), cz = Math.min(h - 60, Math.max(60, controls.target.z));
    if (cx !== controls.target.x || cz !== controls.target.z) shift(cx - controls.target.x, cz - controls.target.z);
    off.subVectors(camera.position, controls.target);
    sph.setFromVector3(off);
    const want = tiltFor(sph.radius);
    if (Math.abs(sph.phi - want) > 1e-4) {
      sph.phi += (want - sph.phi) * Math.min(1, dt * 6);
      off.setFromSpherical(sph);
      camera.position.copy(controls.target).add(off);
      camera.lookAt(controls.target);
    }
  }

  return {
    zoomTo,
    // 每帧一回；steered 为真时由人操控（转场、截图时只推拉）。返回镜头到注视点的距离
    update(dt, steered) {
      if (tween) tween();
      if (steered) { controls.update(); steer(Math.min(dt, 0.05)); }
      camera.updateMatrixWorld();
      return distance();
    },
    setPose(p) {
      const def = typeof p === 'string' ? VIEWS[p] : p;
      controls.target.set(...def.target);
      off.setFromSphericalCoords(def.dist, def.polar, def.az);
      camera.position.copy(controls.target).add(off);
      camera.lookAt(...def.target);
    },
    pose() {
      off.subVectors(camera.position, controls.target);
      const dist = off.length();
      return { target: controls.target.toArray(), dist, polar: Math.acos(Math.min(1, off.y / dist)), az: Math.atan2(off.x, off.z) };
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    }
  };
}
