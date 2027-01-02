// 俯身入图那一程怎么走：从案上那一卷的画（juantu.js），一路俯到局里舆图上空落定。只管算，不碰画面（走在 transitions.js 的 enter）。
// 画与活舆图出自同一台镜头，画在屏上多大、落在哪儿，活舆图都摆得出一模一样的一镜，案面淡去时便看不出换了画。
// 一程一条主线：所落之处在屏上有多大（一个世界单位几像素），自画上那么大按倍数长到落定那么大；它自己从画上原处走到屏正中。
// 前一段还是渲画的那一镜，只把视野越收越窄——近大远小一丝不变，才与放大的画处处对得上；后一段才真的俯下去：视野放开，镜头落低、斜过来。
const RAD = Math.PI / 180;
const between = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));
const soft = (a, b, x) => { const t = between(a, b, x); return t * t * (3 - 2 * t); };
const glide = (x) => x * x * x * (x * (6 * x - 15) + 10);                  // 起得缓、落得缓
const mix = (a, b, k) => a + (b - a) * k;

// 地上一处看过去，比注视点偏右多少、偏下多少、近多少（世界单位）
function seen(spot, { target, polar, az }) {
  const x = spot[0] - target[0], y = spot[1] - target[1], along = x * Math.sin(az) + y * Math.cos(az);
  return [x * Math.cos(az) - y * Math.sin(az), along * Math.cos(polar), along * Math.sin(polar)];
}

// box 画在屏上的框 { x, y, width, height }；shot 渲画的那一镜、home 落定那一镜：{ target: [x, y], dist, polar, az, fov }；w、h 屏的大小。
// → (t：走到几成) => { z, x, y 案面放大几倍、挪到哪儿（自左上角起算）；a 案面还剩几成浓；look 设色由旧转鲜到几成；
//                    pose、fov、shift 活舆图的机位、视野、画面挪开几成（three 的 setViewOffset） }
export function course({ box, shot, home, w, h }) {
  const tan0 = Math.tan(shot.fov * RAD / 2), tan1 = Math.tan(home.fov * RAD / 2), k0 = box.height / 2 / tan0;
  const [right, down, near] = seen(home.target, shot), deep = shot.dist - near;
  const from = [box.x + box.width / 2 + right / deep * k0, box.y + box.height / 2 + down / deep * k0];       // 所落之处在画上的哪儿
  const grow = h / 2 / tan1 / home.dist / (k0 / deep);                     // 从画上到落定，一共要大几倍
  return (t) => {
    const z = grow ** glide(t), m = z * k0 / deep, q = soft(0, .75, t), b = soft(.4, 1, t);
    const at = [mix(from[0], w / 2, q), mix(from[1], h / 2, q)];
    const view = { target: [mix(shot.target[0], home.target[0], b), mix(shot.target[1], home.target[1], b)], polar: mix(shot.polar, home.polar, b), az: mix(shot.az, home.az, b) };
    const tan = Math.exp(mix(Math.log(tan0 * h / (box.height * z)), Math.log(tan1), b)), k = h / 2 / tan, d = k / m;
    const [sx, sy, sz] = seen(home.target, view);
    return {
      z, x: at[0] - z * from[0], y: at[1] - z * from[1], a: 1 - soft(.4, .6, t), look: soft(.45, 1, t),
      pose: { target: [view.target[0], 0, view.target[1]], dist: d + sz, polar: view.polar, az: view.az },
      fov: 2 * Math.atan(tan) / RAD,
      shift: [(w / 2 - at[0] + sx / d * k) / w, (h / 2 - at[1] + sy / d * k) / h]
    };
  };
}
