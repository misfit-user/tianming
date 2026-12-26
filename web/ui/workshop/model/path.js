// 剧本工坊 · 路径。与国师内核同一写法：以「.」分段，数字段落在数组上（characters.3.name）。
// 内部一律用段数组；对外显示、交给国师时再拼回点路径。键里若含「.」，此处不收（内核同样拒收）。

const UNSAFE = new Set(['__proto__', 'prototype', 'constructor']);

export function parse(path) {
  if (Array.isArray(path)) return path.map((s) => (typeof s === 'number' ? s : String(s)));
  const text = String(path == null ? '' : path);
  if (!text) return [];
  return text.split('.').filter((s) => s !== '').map((s) => (/^\d+$/.test(s) ? Number(s) : s));
}

export function format(segs) {
  return parse(segs).join('.');
}

// 国师写的路径有三种样子：characters.3.bio、characters[3].bio、characters.张三.bio（按名字或编号取）。
// 换成在这份剧本里的段数组；认不出的那一段照原样留着
export function resolve(root, path) {
  let o = root;
  return parse(String(path == null ? '' : path).replace(/\[["']?([^\]"']*)["']?\]/g, '.$1')).map((s) => {
    const i = Array.isArray(o) && typeof s === 'string' ? o.findIndex((x) => x && typeof x === 'object' && (x.name === s || x.id === s || x.title === s)) : -1;
    const k = i >= 0 ? i : s;
    o = o == null ? undefined : o[k];
    return k;
  });
}

export function isSafe(path) {
  return parse(path).every((s) => typeof s === 'number' || (s.length > 0 && !UNSAFE.has(s) && !s.includes('.')));
}

const own = (o, k) => o != null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);

export function has(root, path) {
  let o = root;
  for (const s of parse(path)) {
    if (!own(o, s)) return false;
    o = o[s];
  }
  return true;
}

export function get(root, path) {
  let o = root;
  for (const s of parse(path)) {
    if (!own(o, s)) return undefined;
    o = o[s];
  }
  return o;
}

// 父容器与末段；父容器不存在返回 null（不替人造中间层——造层是调用方的明确意图）
export function parent(root, path) {
  const segs = parse(path);
  if (!segs.length) return null;
  const host = get(root, segs.slice(0, -1));
  if (host == null || typeof host !== 'object') return null;
  return { host, key: segs[segs.length - 1], segs };
}

// 同一路径是否为另一路径的前缀（含相等）
export function within(path, prefix) {
  const a = parse(path), b = parse(prefix);
  if (b.length > a.length) return false;
  return b.every((s, i) => String(s) === String(a[i]));
}
