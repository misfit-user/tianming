// 剧本工坊 · 舆图引擎桥。舆图章（ui/workshop/atlas/）只经这里碰 TM.*：
// 按需装舆图的经典脚本——正式地图的分级模块（tm-map-realm-layout、tm-map-circuits），
// 移植自 Codex 工坊分支的舆图数据层、画幅、设色、题名与浮雕底图（web/workshop-atlas/），
// 以及做地块用的裁地、建置、铺图三件——再把「索引 / 命令 / 体检 / 画幅」交过去。
// 舆图命令只产出「新稿 + 路径清单」，写进稿子一律由工作本的 applyPaths 掌管：一笔、可撤销、进改动史。
const w = window;
const WEB = new URL('../../', import.meta.url);
const TM = () => w.TM || {};

// 数据层：国师经它看图、改图，用不着画幅、设色、题名。分级模块、形、踏勘、裁地、建置、铺图都是数据层要用的，排在它前面
const DATA = [
  ['tm-map-realm-layout.js', () => !!w.TMMapRealmLayout],
  ['tm-map-circuits.js', () => !!TM().MapCircuits],
  ['workshop-atlas/scroll-atlas-shape.js', () => !!TM().ScrollAtlasShape],
  ['workshop-atlas/scroll-atlas-survey.js', () => !!TM().ScrollAtlasSurvey],
  ['libs/polygon-clipping-0.15.7.min.js', () => !!w.polygonClipping],
  ['workshop-atlas/scroll-atlas-carve.js', () => !!TM().ScrollAtlasCarve],
  ['workshop-atlas/scroll-atlas-establish.js', () => !!TM().ScrollAtlasEstablish],
  ['workshop-atlas/scroll-atlas-lay.js', () => !!TM().ScrollAtlasLay],
  ['workshop-atlas/scroll-atlas-model.js', () => !!TM().ScrollAtlasModel]
];
// 画幅：设色、浮雕、题名在前
const VIEW = [
  ['workshop-atlas/scroll-atlas-ink.js', () => !!TM().ScrollAtlasInk],
  ['workshop-atlas/scroll-atlas-relief.js', () => !!TM().ScrollAtlasRelief],
  ['workshop-atlas/scroll-atlas-title-core.js', () => !!w.TMAtlasTitleCore],
  ['workshop-atlas/scroll-atlas-titles.js', () => !!TM().ScrollAtlasTitles],
  ['workshop-atlas/scroll-atlas-view.js', () => !!TM().ScrollAtlasView]
];

function inject(file) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = new URL(file, WEB).href;
    s.async = false;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('舆图的脚本没载入：' + file));
    document.head.append(s);
  });
}

let dataReady = null;
// 只装数据层 → 舆图引擎本体（国师桥拿去登记给国师的地图工具）
export function ensureData() {
  if (!dataReady) {
    dataReady = (async () => {
      if (!M()) for (const [file, loaded] of DATA) if (!loaded()) await inject(file);
      if (!M()) throw new Error('舆图引擎没载入');
      return M();
    })().catch((err) => { dataReady = null; throw err; });
  }
  return dataReady;
}

let ready = null;
export function ensure() {
  if (!ready) {
    ready = (async () => {
      await ensureData();
      for (const [file, loaded] of VIEW) if (!loaded()) await inject(file);
      if (!M() || !V()) throw new Error('舆图引擎没载入');
      return true;
    })().catch((err) => { ready = null; throw err; });
  }
  return ready;
}
export const loaded = () => !!(M() && V());
export const hasData = () => !!M();   // 数据层装上了：归属、省道查得着

const M = () => TM().ScrollAtlasModel;
const V = () => TM().ScrollAtlasView;

// ---------- 数据层（只读索引、命令、体检） ----------
// 这一卷有没有可画的地块：map / mapData 里哪一份有 regions
export const mapsOf = (sc) => M().mapsOf(sc);
// 索引：{ map, field, cells, byId, byName, realms, slices, factions, circuits … }。显示名从不充当选区，一律凭编号
export const index = (sc, field) => M().index(sc, field);
// 命令：{ kind:'cell'|'circuit'|'jurisdiction'|'route'|'boundary'|'draw'|'split'|'annex'|'merge'|'remove'|'lay', id, … }
// 回 { next, paths, detail, id, piece }；next 只在命令里用，写进稿子交给工作本。分设、划地、并入的 piece 是动的那一片：
//   { polys, share 占原处几成, people 多少口, side 哪一面, seat 新治所, known 照图上记着的旧址, sum 并后共多少口, notes 附带的事 }
export const plan = (sc, edit) => M().plan(sc, edit);
export const fixed = (idx, j, id) => M().fixed(idx, j, id);   // 这一处的地界动不动得：'' 动得，不然是缘故
export const around = (idx, cell) => M().survey.around(idx, cell).rows;   // 四邻，共界长的在前：[{ cell, wind, share, line, loose（挨着却没登记作邻州） }]
export const part = (share) => M().part(share);   // 三成半
export const seatOf = (cell) => M().survey.seat(cell.r);   // 一处的治所在画幅上哪一点（没记着的取正中）
export const audit = (sc) => M().audit(sc);
export const terrainOptions = (idx) => M().terrainOptions(idx);
export const terrainLabel = (t) => M().terrainLabel(t);
export const routes = (idx, id) => M().routes(idx, id);
export const route = (idx, id, to) => M().route(idx, id, to);   // 两处之间的那一条；不相邻会抛
export const jurisdictions = (sc, idx) => M().jurisdictions(sc, idx);
export const circuitOptions = (sc, idx, cell, j) => M().circuitOptions(sc, idx, cell, j);
export const canDraw = (sc) => M().canDraw(sc);
export const canReshape = (sc) => M().canReshape(sc);
export const canLay = (sc) => !!M().canLay?.(sc);   // 国师在这一卷上铺不铺得了一整幅
// 绘地途中试一试：这一圈点眼下收笔，能不能在这幅图上成一块地。回 '' 或引擎说的缘故；什么也不写
export function ringProblem(idx, points) {
  try { M().shape.makePolygon(idx.map, points); return ''; } catch (err) { return String((err && err.message) || err); }
}

// 照旧图起：{ divide(底图索引, [{ownerId, id}], {reach}) 各方分得哪几处, seatOf(底图索引, 都城名) 认都城, seatAt、lonLatOf 换一幅底图时治所跟着经纬走,
//   capitalOf(势力), peopleOf(底图卷, 底图索引) 各处多少口, mock(本卷, 底图索引, 归属) 还没写时看一眼的样子, compose(本卷, 底图卷, {ground, seats, reach, people}) 编成一笔铺图 }
export const borrow = () => M().borrow;

// 一处经纬落在这幅图的哪一点（图没有经纬的，照四至百分比算）
export const pointAt = (idx, lonLat) => M().survey.frame(idx.map).point(lonLat);
// 图上一点的经纬
export const lonLatAt = (idx, xy) => M().survey.frame(idx.map).exact(xy);

// ---------- 画幅 ----------
// api：{ choose(cell, 点在画幅上哪一处), hover(cell, xy), disabled(), titleScenario(), zoomed(k, fitted, flying), notice(text, bad), point(from, to), addCorner(xy) }
// 回 { set(idx, scene, refit)（回：是不是换了一幅纸，镜头从头收了）, zoom, flyTier, fit, look(图上的一框), sight()（眼下看得见的那一框）, pan, nudge, clearPoint, repaint, readCamera, restoreCamera, realmPaint, selection, hasShape, dispose … }
export const createView = (canvas, api) => V().create(canvas, api);
export const terrainKey = (name) => V().terrainKey(name);
export const ownershipKey = (color, key) => V().ownershipKey(color, key);
