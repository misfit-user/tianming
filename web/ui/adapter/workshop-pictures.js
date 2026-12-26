// 剧本工坊 · 暗房：一张图（文件、图的本文、站内路径、网址）取来，缩到合适的大小，洗成一张。
// 存进稿子的洗成 WebP，百来 KB 一张：原图动辄几 MB，一卷里放上几十张就沉得开不动了。
import { portrait } from './workshop-start.js';

const STORE = { width: 768, height: 1152, quality: 0.86, type: 'image/webp' };   // 游戏里最大不过三百来点宽，屏幕再密也够

const open = (url) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('这张图打不开：不是图，或者这种格式读不了'));
  img.src = url;
});

async function load(src, signal) {
  if (typeof src !== 'string') {
    const url = URL.createObjectURL(src);
    try { return await open(url); } finally { URL.revokeObjectURL(url); }
  }
  const url = portrait(src);
  if (!url) throw new Error('这张图的地址认不得');
  if (/^(?:data|blob):/i.test(url)) return open(url);
  let res;
  try { res = await fetch(url, { signal }); }
  catch (err) { if (err && err.name === 'AbortError') throw err; throw new Error(/^https?:/i.test(src) ? '这张图取不到：网不通，或那个网站不让别处取' : '这张图取不到'); }
  if (!res.ok) throw new Error('这张图取不到（' + res.status + '）');
  return load(await res.blob(), signal);
}

const wash = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));
async function textOf(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return 'data:' + blob.type + ';base64,' + btoa(s);
}

// 洗一张 → { src（图的本文）, width, height }。只缩不放，长宽比不动；浏览器洗不出 WebP 的，衬了白洗 JPEG
export async function print(src, { width, height, quality, type, signal } = {}) {
  const o = { width: width || STORE.width, height: height || STORE.height, quality: quality || STORE.quality, type: type || STORE.type };
  const img = await load(src, signal);
  const w = img.naturalWidth || o.width, h = img.naturalHeight || o.height, k = Math.min(1, o.width / w, o.height / h);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * k));
  canvas.height = Math.max(1, Math.round(h * k));
  const g = canvas.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  let out = o.type === 'image/jpeg' ? null : await wash(canvas, o.type, o.quality);
  if (!out || out.type !== o.type) {
    g.globalCompositeOperation = 'destination-over';
    g.fillStyle = '#fff';
    g.fillRect(0, 0, canvas.width, canvas.height);
    out = await wash(canvas, 'image/jpeg', o.quality);
  }
  if (!out) throw new Error('这张图洗不出来');
  return { src: await textOf(out), width: canvas.width, height: canvas.height };
}
