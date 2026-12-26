// 剧本工坊 · 图（纯逻辑）：哪些值是图、怎么说它；图册替每张图编号，几万字的本文换成一个短号，要用时换回来。
// 游戏里摆得出来的只有人物的立绘（portrait）；别处存了图的也认得，照图摆出来，不摆那一长串编码。
const DATA = /^data:image\/([a-z0-9.+-]+)[;,]/i;
const FILE = /^[^\s<>"'`]{1,2000}\.(?:png|jpe?g|webp|gif|svg|avif|bmp)(?:[?#]\S*)?$/i;

// 图的本文（data:）、网址、站内路径
export const isPicture = (v) => typeof v === 'string' && (DATA.test(v) || FILE.test(v));
// 这一格是不是放图的：立绘空着也是
export const isPictureField = (key, v) => (key === 'portrait' ? v == null || typeof v === 'string' : isPicture(v));
// 开局以后看得到的那一样
export const isPortrait = (segs) => segs.length === 3 && segs[0] === 'characters' && segs[2] === 'portrait';
// 立轴上露出来的是哪一块：竖 3:4，横着取正中，竖着偏上（同 kit 的立轴）→ 占整幅的几分之几 { left, top, width, height }；差不多都露着的 → null
export function framing(w, h) {
  if (!(w > 0) || !(h > 0)) return null;
  const width = Math.min(1, 0.75 * h / w), height = Math.min(1, w / 0.75 / h);
  return width * height > 0.96 ? null : { left: (1 - width) / 2, top: (1 - height) * 0.12, width, height };
}

export const HEAVY = 600 * 1024;   // 存进稿子的一张图过了这么大，提一句可以压一压（工坊自己存的百来 KB）
export const bytesOf = (v) => Math.round(String(v).length * 3 / 4);
export const sizeText = (n) => (n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const fileOf = (s) => { const t = s.split(/[?#]/)[0].split('/').pop(); try { return decodeURIComponent(t); } catch (_err) { return t; } };
const hostOf = (s) => { try { return new URL(s).host; } catch (_err) { return ''; } };

// 一张图怎么说 → { kind: 'none' | 'own' 存在稿子里 | 'web' 网上的 | 'site' 站内的, text, heavy }
export function pictureNote(v) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return { kind: 'none', text: '还没有图' };
  if (DATA.test(s)) { const n = bytesOf(s); return { kind: 'own', text: '存在稿子里，' + sizeText(n), heavy: n > HEAVY }; }
  if (/^https?:/i.test(s)) return { kind: 'web', text: '网上的图（' + (hostOf(s) || fileOf(s)) + '）：离了网、网址失效就看不到' };
  return { kind: 'site', text: '站内的图：' + fileOf(s) };
}
export const pictureWords = (v) => (DATA.test(v) ? '图，' + sizeText(bytesOf(v)) : '图：' + fileOf(v));

// ---------- 图册 ----------
// 本文末尾带「…」的，是别处截断了的半截：认得出是哪一张就写它的号，认不出的不编号（编了也打不开）
const BODY = /data:image\/([a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)(…)?/gi;
const MARK = /〔图(\d+)[^〔〕]*〕/g, WHOLE = /^\s*(?:〔图(\d+)[^〔〕]*〕|图\s?(\d+))\s*$/;

// list：各张图的本文（或路径），第一张是图1。只往后添，号不变
export function createBook(list = []) {
  const no = new Map(list.map((src, i) => [src, i + 1]));
  const add = (src) => { let n = no.get(src); if (!n) no.set(src, n = list.push(src)); return n; };
  const mark = (src, kind) => '〔图' + add(src) + '·' + kind.toLowerCase() + '·约' + sizeText(bytesOf(src)) + '〕';
  const numberIn = (ref) => { const m = WHOLE.exec(String(ref)); return m ? Number(m[1] || m[2]) : 0; };
  return {
    list, add,
    seal: (text) => String(text).replace(BODY, (all, kind, _body, cut) => {
      if (!cut) return mark(all, kind);
      const src = list.find((s) => s.startsWith(all.slice(0, -1)));
      return src ? mark(src, kind) : '〔一张图：单读这一格才有编号〕';
    }),
    // 一个值里的编号都换回本文 → { value, missing }（missing：图册里没有的那个编号）。整个值就是一个编号的，或一段 JSON 文字里头写着编号的，都换。
    // bare：光写「图3」的也算；人自己改原文，只认〔图3〕这样框着的，免得把名叫「图3」的东西当了图
    open(value, bare = true) {
      let missing = '';
      const at = (n, ref) => { const src = list[n - 1]; if (!src) missing = missing || ref; return src; };
      const walk = (v) => {
        if (typeof v === 'string') {
          const n = bare || v.includes('〔') ? numberIn(v) : 0;
          if (n) return at(n, v.trim()) || v;
          return /^\s*[[{]/.test(v) ? v.replace(MARK, (ref, i) => at(Number(i), ref) || ref) : v;
        }
        if (Array.isArray(v)) return v.map(walk);
        return v !== null && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v;
      };
      const out = walk(value);
      return { value: out, missing };
    },
    numberIn, src: (ref) => list[numberIn(ref) - 1] || null
  };
}
