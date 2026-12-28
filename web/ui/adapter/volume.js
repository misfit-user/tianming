// 选卷时先看的几样：入的是哪一方、谁的世、开场时的天下、对模型的要求。
// 官方的卷十几到几十兆，开卷才载，这几样从剧本派生在目录里（scripts/official-scenario-atlas.js）；自家的卷全文在手，照同样的几样现取。
import { regionsOf } from './select.js';

const w = window;

// 外廓写成一串字：起一个 m 是一圈，先是起点，往后逐点是差，半个世界像素为一
const ringsOf = (text) => text.split('m').slice(1).map((ring) => {
  const d = ring.match(/-?\d+/g), out = [];
  for (let i = 0, x = 0, y = 0; i < d.length; i += 2) out.push([(x += +d[i]) / 2, (y += +d[i + 1]) / 2]);
  return out;
});

function own(sc) {
  const info = sc.playerInfo || {}, all = sc.characters || [], who = String(info.characterName || '').replace(/[（(].*$/, '').trim();
  const hero = all.find((c) => c && c.isPlayer) || (who && all.find((c) => c && c.name === who)) || null;
  const sheet = regionsOf(sc.map), sides = (sc.factions || []).filter(Boolean), might = (s) => Number(s.strength) || 0, realms = [], mine = [];
  for (const [id, { name, color }] of Object.entries(sheet ? sheet.factions : {})) {
    const land = sheet.regions.filter((r) => r.faction === id), side = sides.find((s) => s.id === id || s.name === name) || {}, k = might(side);
    realms.push({ name, color, leader: side.leader || '', rank: k ? 1 + sides.filter((s) => might(s) > k).length : 0, rings: land.flatMap((r) => r.rings || [r.poly]) });
    if (name === info.factionName) mine.push(...land.map((r) => r.center));
  }
  return {
    own: info.factionName || '', needs: sc.modelRequirements || null, realms,
    heart: mine.length ? [0, 1].map((k) => mine.reduce((sum, p) => sum + p[k], 0) / mine.length) : null,
    hero: hero ? { name: hero.name, title: hero.title || hero.officialTitle || '', portrait: hero.portrait || '' } : null
  };
}

// → { own 本方名, hero: { name, title, portrait }|null, heart 本方府州的重心 [x, y]|null, realms: [{ name, color, leader, rank 国势名次（没写的 0）, rings }], needs }，坐标是山河境的世界坐标；没有这一卷给 null
export function volume(id) {
  const o = ((w.TMOfficialScenarioManifest || {}).entries || []).find((e) => e.id === id)?.opening;
  if (o) return { ...o, realms: o.realms ? JSON.parse(o.realms).map(([name, color, leader, rank, path]) => ({ name, color, leader, rank, rings: ringsOf(path) })) : [] };
  const sc = ((w.P && w.P.scenarios) || []).find((s) => s && s.id === id);
  return sc ? own(sc) : null;
}

// 这一卷对模型的要求，眼下所用的够不够：够、没配、量不出来都给 null；不够给 { model, lacks: [{ what: 'reads'|'writes', has, wants }]（单位 K 词元）, models 荐用 }。
// 尺子与内核开局前那一问（_tmStartConfirmModelRequirementsBeforeLaunch）相同；那一问是系统的方框，新前端改在选卷时先说，见 kernel.js
export function fitFor(id) {
  const needs = volume(id)?.needs, model = w.P?.ai?.model, conf = w.P?.conf || {};
  if (!needs || !model) return null;
  const k = Math.round((conf._measuredMaxOutput || conf._detectedMaxOutput || 0) / 1024), ask = (fn) => (typeof w[fn] === 'function' ? w[fn](model) || 0 : 0);
  const lacks = [['reads', conf._detectedContextK || ask('_matchModelCtx'), needs.minContextK], ['writes', k || ask('_matchModelOutput'), needs.minOutputK]]
    .filter(([, has, wants]) => wants && has > 0 && has < wants).map(([what, has, wants]) => ({ what, has, wants }));
  return lacks.length ? { model, lacks, models: needs.recommendedModels || [] } : null;
}
