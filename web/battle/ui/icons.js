/* web/battle/ui/icons.js — 《全战：三国》立绘/兵种牌图解析、五行色系、矢量纹章与 Canvas 头像缓存
 * 图鉴优先级：
 *   1. 人物角色（主将/天子/具名统帅）：优先真实人物立绘（gen.portrait → 宿主 GM.chars/WorkshopAssets → 内置实盘立绘）→ 同风格水墨通用将领像
 *   2. 兵种阵列：优先单位专属图（u.cardArt / SPECIAL_UNIT_ART）→ 11 兵种全彩水墨竖牌图（assets/cards/<sub|type>.jpg）→ 矢量兜底 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.TMBattleUI = root.TMBattleUI || {};
    root.TMBattleUI.Icons = api;
    root.TMBattleIcons = api;
  }
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  function svgUri(w, h, body) {
    return 'url("data:image/svg+xml;utf8,' +
      encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">' + body + '</svg>') + '")';
  }

  // 五行兵种色系（完全对齐《全战：三国》实机五色编码，朝代中立）
  // 木 Green(长枪/镋钯) · 金 Purple/Steel(刀盾重步) · 火 Red(突骑/铁骑) · 水 Blue(弓/弩/铳/炮/游射) · 土 Gold(御营/主将)
  var WUXING = {
    wood:  { key: 'wood',  cn: '木', role: '长兵拒骑', color: '#4c9e64', bright: '#7ad693', deep: '#1e4a2b', rgb: '76,158,100' },
    metal: { key: 'metal', cn: '金', role: '重甲刀盾', color: '#8e7ca8', bright: '#c2b2dc', deep: '#3b304c', rgb: '142,124,168' },
    fire:  { key: 'fire',  cn: '火', role: '铁骑突阵', color: '#c84836', bright: '#f08270', deep: '#641d14', rgb: '200,72,54' },
    water: { key: 'water', cn: '水', role: '远程火器', color: '#4684b8', bright: '#86bee8', deep: '#1b3a56', rgb: '70,132,184' },
    earth: { key: 'earth', cn: '土', role: '中军御帅', color: '#d4a23c', bright: '#f6db8e', deep: '#624512', rgb: '212,162,60' }
  };

  function wuxingFor(u) {
    if (!u) return WUXING.metal;
    if (u.emperor || u.type === 'guard') return WUXING.earth;
    if (u._hero) {
      var g = u.gen || {};
      var val = g.valor || 60, mil = g.mil || 60, intl = g.int || 55;
      if (intl >= val + 8 && intl >= mil) return WUXING.water;
      if (val >= 88) return WUXING.fire;
      if (mil >= 84) return WUXING.earth;
      return WUXING.wood;
    }
    var sub = u.sub || '';
    if (sub === 'spear' || sub === 'halberd') return WUXING.wood;
    if (sub === 'sword') return WUXING.metal;
    if (sub === 'shock' || sub === 'heavy') return WUXING.fire;
    if (sub === 'horse' || sub === 'bow' || sub === 'crossbow' || sub === 'musket' || sub === 'cannon') return WUXING.water;
    if (u.type === 'step') return WUXING.wood;
    if (u.type === 'cav') return WUXING.fire;
    if (u.type === 'bow' || u.type === 'art') return WUXING.water;
    return WUXING.earth;
  }

  // 11 兵种专属水墨工笔竖牌图（320×480, 2:3 全战三国标准竖版比例）
  var UNIT_CARD_ART = {
    spear:    'assets/cards/spear.jpg',
    sword:    'assets/cards/sword.jpg',
    halberd:  'assets/cards/halberd.jpg',
    shock:    'assets/cards/shock.jpg',
    heavy:    'assets/cards/heavy.jpg',
    horse:    'assets/cards/horse.jpg',
    bow:      'assets/cards/bow.jpg',
    crossbow: 'assets/cards/crossbow.jpg',
    musket:   'assets/cards/musket.jpg',
    cannon:   'assets/cards/cannon.jpg',
    guard:    'assets/cards/guard.jpg'
  };

  // 无个人立绘时的水墨将领兜底像（绝不覆盖真实人物立绘）
  var GEN_FALLBACK_ART = {
    emperor:    'assets/cards/gen_emperor.jpg',
    vanguard:   'assets/cards/gen_vanguard.jpg',
    strategist: 'assets/cards/gen_strategist.jpg'
  };

  // 具名特色兵种专属图扩展表（可按番号注册，优先于通用兵种图）
  var SPECIAL_UNIT_ART = Object.create(null);

  // 已验证存在实盘 PNG 的天启七年人物立绘名单（独立打开战场或未注入 portrait 时自动直连真实立绘，无 404）
  var TIANQI7_PORTRAITS = {
    '何楷': 1, '俞咨皋': 1, '凌义渠': 1, '卫景瑗': 1, '吴甘来': 1, '吴麟徵': 1, '周凤翔': 1,
    '孟兆祥': 1, '宋一鹤': 1, '尤世威': 1, '尤世禄': 1, '左懋第': 1, '张国维': 1, '张慎言': 1,
    '徐石麒': 1, '文震孟': 1, '方震孺': 1, '施邦曜': 1, '朱之冯': 1, '李继贞': 1, '李若琏': 1,
    '梅之焕': 1, '汪伟': 1, '沐启元': 1, '王家彦': 1, '申佳允': 1, '祁彪佳': 1, '艾万年': 1,
    '范景文': 1, '蔡懋德': 1, '解学龙': 1, '许直': 1, '路振飞': 1, '陈于廷': 1, '陈士奇': 1,
    '陈良谟': 1, '陈龙正': 1, '颜继祖': 1, '马世奇': 1, '马世龙': 1, '高弘图': 1, '黄得功': 1
  };

  function resolvePortrait(raw) {
    var s = String(raw || '').trim();
    if (!s) return '';
    if (/^(data:|blob:|https?:|file:|tm-content:|\/|\.\.\/|assets\/cards\/)/i.test(s)) return s;
    return '../' + s.replace(/^\.\//, '');
  }

  function lookupParentCharacterPortrait(name, charId, isEmperor) {
    try {
      var pw = typeof window !== 'undefined' && window.parent && window.parent !== window ? window.parent : null;
      if (!pw) return '';
      var gm = pw.GM;
      if (gm && Array.isArray(gm.chars) && (charId || name)) {
        var found = null;
        if (charId) {
          found = gm.chars.find(function (c) { return c && String(c.id || c.characterId || c.charId || '') === String(charId); });
        }
        if (!found && name) {
          var matches = gm.chars.filter(function (c) { return c && (c.name === name || c['姓名'] === name); });
          if (matches.length === 1) found = matches[0];
        }
        if (found && (found.portrait || found.avatar)) return resolvePortrait(found.portrait || found.avatar);
      }
      if (isEmperor && gm) {
        var emp = gm.emperor || gm.player;
        if (emp && (emp.portrait || emp.avatar)) return resolvePortrait(emp.portrait || emp.avatar);
      }
      var wa = pw.TM && pw.TM.WorkshopAssets;
      if (wa && typeof wa.portraitFor === 'function' && name) {
        var wp = wa.portraitFor(name);
        if (wp) return resolvePortrait(wp);
      }
    } catch (_) { /* cross-origin or standalone */ }
    return '';
  }

  // 解析某位人物的真实立绘（无真实立绘返 ''）
  function characterPortraitUrl(u) {
    if (!u) return '';
    var g = u.gen || u.commandGen || {};
    var direct = g.portrait || (u.commandGen && u.commandGen.portrait) || '';
    if (direct) return resolvePortrait(direct);
    var name = String(g.n || '').replace(/\((殁|俘|伤)\)$/, '').trim();
    if (!name || name === '裨将') return '';
    var fromParent = lookupParentCharacterPortrait(name, g.characterId || '', !!u.emperor);
    if (fromParent) return fromParent;
    if (TIANQI7_PORTRAITS[name]) return '../assets/portraits/tianqi7/' + encodeURIComponent(name) + '.png';
    return '';
  }

  function unitKind(u) {
    if (!u) return 'sword';
    if (u.emperor || u.type === 'guard') return 'guard';
    if (u.sub && UNIT_CARD_ART[u.sub]) return u.sub;
    return { step: 'spear', cav: 'shock', bow: 'bow', art: 'cannon', guard: 'guard' }[u.type] || 'sword';
  }

  function generalFallbackUrl(u) {
    if (!u) return GEN_FALLBACK_ART.vanguard;
    if (u.emperor) return GEN_FALLBACK_ART.emperor;
    var g = u.gen || u.commandGen || {};
    var intl = g.int != null ? g.int : 55, val = g.valor != null ? g.valor : 60;
    return intl >= val + 6 ? GEN_FALLBACK_ART.strategist : GEN_FALLBACK_ART.vanguard;
  }

  // 单位牌面主图解析（严格执行：人物有立绘优先立绘 → 单位专属图优先 → 兵种图 → 兜底）
  function unitCardImageUrl(u, preferPortrait) {
    if (!u) return UNIT_CARD_ART.sword;
    var isHero = !!(u._hero || u.emperor);
    if (isHero || preferPortrait) {
      var cp = characterPortraitUrl(u);
      if (cp) return cp;
      if (isHero) return generalFallbackUrl(u);
    }
    if (u.cardArt) return resolvePortrait(u.cardArt);
    if (u.name && SPECIAL_UNIT_ART[u.name]) return resolvePortrait(SPECIAL_UNIT_ART[u.name]);
    return UNIT_CARD_ART[unitKind(u)] || UNIT_CARD_ART.sword;
  }

  // 11 兵种极简矢量标（用于战场头顶圆徽 & 详卡标题小标，16×16 / 24×24 高辨识）
  var UNIT_PATHS = {
    spear:
      '<path d="M7 26 L23 8 M23 8 L26 4.8 L20.2 7.2 Z" fill="currentColor" fill-opacity=".35"/>' +
      '<path d="M7 26 L24 7 M19 11.5 L22 14.5 M10.5 9.5 L21.5 25"/>' +
      '<path d="M10.5 9.5 L8.8 5.8 L13.2 8.2 Z" fill="currentColor" fill-opacity=".35"/>',
    halberd:
      '<path d="M15.5 27.5 V4.5 M15.5 4.5 L13.2 9.5 L17.8 9.5 Z" fill="currentColor" fill-opacity=".35"/>' +
      '<path d="M15.5 10.5 C21.8 9.5 24.2 13 21.8 18 C19.5 16 17.4 15.2 15.5 15.2"/>' +
      '<path d="M11.5 12.2 H15.5 M12 23.5 H19" opacity=".82"/>',
    sword:
      '<path d="M13 8.5 C8.5 8.5 6 12.5 6 17.5 C6 22 9 25 13 25 C17 25 20 22 20 17.5 C20 12.5 17.5 8.5 13 8.5 Z" fill="currentColor" fill-opacity=".2"/>' +
      '<circle cx="13" cy="17.2" r="2.3" fill="currentColor" fill-opacity=".6"/>' +
      '<path d="M19.5 5.5 C24 9.5 25 15 22.5 21 L18.8 19.8 C20.5 15 20 11 17.8 8.2 Z" fill="currentColor" fill-opacity=".34"/>' +
      '<path d="M19.5 21.5 L23.5 25.5 M17.5 23 L21.5 19.2"/>',
    shock:
      '<path d="M5.5 23.5 L24.5 6.5 L27 5 L21.5 6.8 Z" fill="currentColor" fill-opacity=".35"/>' +
      '<path d="M9.5 25.5 C12 18.5 17.5 16 24.5 17 C21.2 19.5 19.8 22.5 21 26.5"/>' +
      '<path d="M7 15 L14.5 9.8 M8.5 19 L14 15.2" opacity=".78"/>',
    heavy:
      '<path d="M16 4.5 L25.5 10 V18 C25.5 23 21.2 26 16 28 C10.8 26 6.5 23 6.5 18 V10 Z" fill="currentColor" fill-opacity=".26"/>' +
      '<path d="M16 4.5 V27.5 M10 13.5 H22 M11 19 H21"/>',
    horse:
      '<path d="M11 7.5 C20 10.2 20 21.8 11 24.5"/><path d="M11 7.5 V24.5" opacity=".55"/>' +
      '<path d="M6.5 16 H25.5 M21.8 12.5 L25.5 16 L21.8 19.5"/><path d="M17 25 C20.8 25 23.5 22.8 25 20" opacity=".8"/>',
    bow:
      '<path d="M12.5 5.5 C22 9.8 22 22.2 12.5 26.5"/><path d="M12.5 5.5 V26.5" opacity=".52"/>' +
      '<path d="M7 16 H26 M22.2 12.2 L26 16 L22.2 19.8 M8.2 13.5 L10.8 16 L8.2 18.5"/>',
    crossbow:
      '<path d="M6 13.2 C11.5 8.5 20.5 8.5 26 13.2"/><path d="M6 13.2 L16 17.5 L26 13.2" opacity=".62"/>' +
      '<path d="M16 6 V26.5 M12.8 9.2 L16 6 L19.2 9.2 M12.2 22.8 H19.8"/>',
    musket:
      '<path d="M6 24 L11.2 20 L24 10 M11.2 20 L14 22.8"/>' +
      '<path d="M24 7.8 L26.5 5.5 M26 11.2 L28.5 10.8 M21.8 6.2 L23 4" stroke-width="1.6"/>' +
      '<circle cx="16.5" cy="15.8" r="1.5" fill="currentColor"/>',
    cannon:
      '<path d="M8 17.2 L23.5 11 L25 14.8 L9.5 21 Z" fill="currentColor" fill-opacity=".3"/>' +
      '<circle cx="14" cy="22.2" r="4.4" fill="currentColor" fill-opacity=".2"/>' +
      '<circle cx="14" cy="22.2" r="1.3" fill="currentColor"/>' +
      '<path d="M6 24.2 H10.2 M26 10 L28.5 8.5 M27 13.5 L29 13.5" stroke-width="1.6"/>',
    guard:
      '<path d="M16 4.5 L26 16 L16 27.5 L6 16 Z" fill="currentColor" fill-opacity=".26"/>' +
      '<path d="M16 8.8 L21.8 16 L16 23.2 L10.2 16 Z" opacity=".82"/>' +
      '<path d="M16 12 V20 M12 16 H20"/>'
  };

  function unitGlyphSvg(u, cls) {
    var k = unitKind(u);
    return '<svg class="' + (cls || 'tw-emblem-svg') + '" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (UNIT_PATHS[k] || UNIT_PATHS.sword) + '</svg>';
  }

  // 全套圆形墨刷将令 / 阵形 / 镜头 / 预设 / 战术图标（24×24）
  var ICON_PATHS = {
    charge: '<path d="M5 17.5 L12 6 L19 17.5 M8.5 19 L12 13 L15.5 19"/>',
    hold: '<path d="M12 3.8 L19.2 7 V13 C19.2 17.4 16 20 12 21.4 C8 20 4.8 17.4 4.8 13 V7 Z M12 8.2 V16.8"/>',
    retreat: '<path d="M18.2 16.2 C18.2 11.4 14.8 8.8 10.4 8.8 H6.2 M9.8 5.2 L5.8 8.8 L9.8 12.4 M18.2 16.2 V19.8"/>',
    halt: '<path d="M8.5 5.8 V18.2 M15.5 5.8 V18.2 M5.2 18.2 H18.8"/>',
    all: '<rect x="4.8" y="4.8" width="5.8" height="5.8" rx="1"/><rect x="13.4" y="4.8" width="5.8" height="5.8" rx="1"/><rect x="4.8" y="13.4" width="5.8" height="5.8" rx="1"/><rect x="13.4" y="13.4" width="5.8" height="5.8" rx="1"/>',
    wall: '<path d="M6.5 19.2 V4.8 M12 19.2 V4.8 M17.5 19.2 V4.8 M4.2 15 H19.8 M5 7.4 L6.5 4.8 L8 7.4 M10.5 7.4 L12 4.8 L13.5 7.4 M16 7.4 L17.5 4.8 L19 7.4"/>',
    square: '<rect x="6" y="6" width="12" height="12" rx="1"/><path d="M12 2.8 V6 M12 18 V21.2 M2.8 12 H6 M18 12 H21.2"/>',
    loose: '<circle cx="6.8" cy="6.8" r="1.8"/><circle cx="17.2" cy="6.8" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="6.8" cy="17.2" r="1.8"/><circle cx="17.2" cy="17.2" r="1.8"/>',
    wide: '<path d="M3.8 12 H20.2 M7.4 8.4 L3.8 12 L7.4 15.6 M16.6 8.4 L20.2 12 L16.6 15.6 M12 7.8 V16.2"/>',
    column: '<path d="M12 3.8 V20.2 M8.4 7.4 L12 3.8 L15.6 7.4 M8.4 16.6 L12 20.2 L15.6 16.6 M7.8 12 H16.2"/>',
    skill: '<path d="M12 3.2 L14.6 9.4 L20.8 12 L14.6 14.6 L12 20.8 L9.4 14.6 L3.2 12 L9.4 9.4 Z"/>',
    inspire: '<ellipse cx="12" cy="13.5" rx="6.2" ry="4.5"/><path d="M5.8 13.5 V16.6 C5.8 19.2 8.6 20.8 12 20.8 C15.4 20.8 18.2 19.2 18.2 16.6 V13.5 M6.8 5.6 L11.4 10.2 M17.2 5.6 L12.6 10.2"/>',
    duel: '<path d="M5.2 18.8 L18.8 5.2 M18.8 18.8 L5.2 5.2 M5.8 14 L10 18.2 M18.2 14 L14 18.2"/>',
    archery: '<path d="M5.2 18.8 L18.8 5.2 M13.4 5.2 H18.8 V10.6 M12 12.2 C13.6 9.5 16.2 10 15.6 12.6 C17.6 12 17.6 15.2 15 15.8"/>',
    vigor: '<path d="M18.8 11.4 A6.8 6.8 0 1 0 16.6 17.2 M18.8 6.2 V11.4 H13.6"/>',
    ambush: '<path d="M12 4.2 L6.2 13 H9.8 L5.2 19.2 H18.8 L14.2 13 H17.8 Z M12 19.2 V21.2"/>',
    firewill: '<path d="M8.5 4.8 C15.2 8 15.2 16 8.5 19.2 M8.5 4.8 V19.2 M4.8 12 H19.6 M16.4 8.8 L19.6 12 L16.4 15.2"/>',
    firewillHold: '<path d="M8.5 4.8 C15.2 8 15.2 16 8.5 19.2 M8.5 4.8 V19.2 M4.5 19.5 L19.5 4.5"/>',
    guardMode: '<path d="M12 3.8 L19 7 V12.5 C19 16.8 16 19.6 12 21 C8 19.6 5 16.8 5 12.5 V7 Z"/><path d="M9 12.2 H15 M12 9.2 V15.2"/>',
    skirmish: '<path d="M14.5 5.5 C19.2 8.2 19.2 15.8 14.5 18.5 M14.5 5.5 V18.5 M11 12 H4.5 M7.8 8.8 L4.5 12 L7.8 15.2"/>',
    meleeMode: '<path d="M5.5 18.5 L17.5 6.5 M14 6 L18 6 L18 10 M7.5 14 L10 16.5 M5.5 15.5 L8.5 18.5"/>',
    prio: '<circle cx="12" cy="12" r="6.6"/><circle cx="12" cy="12" r="2"/><path d="M12 3.2 V5.8 M12 18.2 V20.8 M3.2 12 H5.8 M18.2 12 H20.8"/>',
    lock: '<rect x="6" y="10.8" width="12" height="9.2" rx="1.5"/><path d="M8.5 10.8 V7.8 A3.5 3.5 0 0 1 15.5 7.8 V10.8"/>',
    unlock: '<rect x="6" y="10.8" width="12" height="9.2" rx="1.5"/><path d="M8.5 10.8 V7.8 A3.5 3.5 0 0 1 15.2 6.4"/>',
    overview: '<path d="M3.5 12 C6.5 7 9.2 5.5 12 5.5 C14.8 5.5 17.5 7 20.5 12 C17.5 17 14.8 18.5 12 18.5 C9.2 18.5 6.5 17 3.5 12 Z"/><circle cx="12" cy="12" r="3"/>',
    overlay: '<path d="M4 17 L12 21 L20 17 M4 12.5 L12 16.5 L20 12.5 M12 4 L4 8 L12 12 L20 8 Z"/>',
    cam3d: '<path d="M12 3.5 L20 8 V16 L12 20.5 L4 16 V8 Z M12 12 L20 8 M12 12 L4 8 M12 12 V20.5"/>',
    cinema: '<rect x="3.5" y="5.5" width="17" height="13" rx="1.5"/><path d="M3.5 9.5 H20.5 M3.5 14.5 H20.5"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3.5 V6 M12 18 V20.5 M3.5 12 H6 M18 12 H20.5 M5.8 5.8 L7.6 7.6 M16.4 16.4 L18.2 18.2 M18.2 5.8 L16.4 7.6 M7.6 16.4 L5.8 18.2"/>',
    help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.5 A2.5 2.5 0 1 1 13.8 11.4 C12.8 12.1 12 12.8 12 14.2"/><circle cx="12" cy="17.2" r=".7" fill="currentColor"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 10.5 V16.5"/><circle cx="12" cy="7.5" r=".8" fill="currentColor"/>',
    log: '<path d="M6 4.5 H16 L19 7.5 V19.5 H6 Z M9 10 H16 M9 13.5 H16 M9 17 H13.5"/>',
    play: '<path d="M7.5 5.2 L19 12 L7.5 18.8 Z" fill="currentColor" fill-opacity=".85"/>',
    pause: '<path d="M8 5.5 V18.5 M16 5.5 V18.5" stroke-width="2.6"/>',
    slow: '<path d="M6.5 6 V18 M11 6 L19 12 L11 18 Z"/>',
    fast: '<path d="M4.5 6.5 L11.5 12 L4.5 17.5 Z M12.5 6.5 L19.5 12 L12.5 17.5 Z"/>',
    faster: '<path d="M3 7 L8.5 12 L3 17 Z M9.2 7 L14.7 12 L9.2 17 Z M15.4 7 L20.9 12 L15.4 17 Z"/>',
    presetLine: '<path d="M4 10 H20 M6 15 H18 M9 6 L12 3.5 L15 6"/>',
    presetWing: '<path d="M4 7 L8 13 H16 L20 7 M8 17 H16"/>',
    presetWedge: '<path d="M12 4.5 L5 18.5 H19 Z M12 9.5 V15"/>',
    presetBox: '<rect x="5.5" y="5.5" width="13" height="13" rx="1"/><circle cx="12" cy="12" r="2.4"/>',
    flank: '<path d="M12 4 L20.5 19 H3.5 Z M12 10 V14.2"/><circle cx="12" cy="16.8" r=".7" fill="currentColor"/>',
    rout: '<path d="M6 20 V5 M6 5 L18 8 L14.5 11.5 L18 14.5 L6 14.5"/>',
    weatherSun: '<circle cx="12" cy="12" r="4"/><path d="M12 3.5 V6 M12 18 V20.5 M3.5 12 H6 M18 12 H20.5 M6 6 L7.8 7.8 M16.2 16.2 L18 18 M18 6 L16.2 7.8 M7.8 16.2 L6 18"/>',
    weatherSnow: '<path d="M12 3.5 V20.5 M4.8 7.8 L19.2 16.2 M19.2 7.8 L4.8 16.2"/>',
    weatherFog: '<path d="M4 8.5 H20 M6 12.5 H18 M4.5 16.5 H19.5"/>'
  };

  var SKILL_PATHS = {
    xianzhen: ICON_PATHS.charge,
    tiebi: ICON_PATHS.hold,
    huogong: ICON_PATHS.archery,
    huima: ICON_PATHS.vigor,
    juma: ICON_PATHS.wall,
    cuifeng: '<path d="M4.5 16.8 L16.2 10.2 L17.8 13.4 L6.2 19.6 Z M18.8 7.2 L21.4 5.5 M19.8 11 L22.4 11 M16 6.2 L17.2 4"/>',
    duzhan: '<path d="M12 3.2 L19.8 12 L12 20.8 L4.2 12 Z M12 7.8 V16.2 M7.8 12 H16.2"/>',
    hengsao: '<path d="M4.2 14.2 C8.4 6.8 15.6 6.8 19.8 14.2 M15.6 6.8 L19.8 14.2 L13 13.2 M5.8 18.8 H18.2"/>',
    sizhan: ICON_PATHS.duel,
    zhenfu: ICON_PATHS.inspire
  };

  function iconSvg(name, cls) {
    var body = ICON_PATHS[name] || SKILL_PATHS[name] || ICON_PATHS.skill;
    return '<svg class="' + (cls || 'tw-ico-svg') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  }

  function skillSvg(skillId, cls) {
    var body = SKILL_PATHS[skillId] || ICON_PATHS.skill;
    return '<svg class="' + (cls || 'tw-sk-svg') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  }

  // 生成全出血竖版牌面/立绘 HTML（失败自动回退兵种图/书法兜底，永不破图）
  function portraitMarkup(u, variant) {
    var wx = wuxingFor(u);
    var isHero = !!(u && (u._hero || u.emperor));
    var preferPort = variant === 'portrait' || variant === 'hero' || isHero;
    var primaryUrl = unitCardImageUrl(u, preferPort);
    var fallbackUrl = isHero ? generalFallbackUrl(u) : (UNIT_CARD_ART[unitKind(u)] || '');
    var g = (u && (u.gen || u.commandGen)) || {};
    var ch = u && u.emperor ? '御' : (g.n && g.n !== '裨将' ? String(g.n).charAt(0) : '');
    var baseFallback = isHero
      ? '<span class="tw-init">' + escHtml(ch || '将') + '</span>'
      : '<span class="tw-emblem" style="--wx:' + wx.color + ';--wx-br:' + wx.bright + '">' + unitGlyphSvg(u) + '</span>';

    if (!primaryUrl) return baseFallback;
    var onErr = (fallbackUrl && fallbackUrl !== primaryUrl)
      ? 'if(!this.dataset.fb){this.dataset.fb=1;this.src=\'' + escHtml(fallbackUrl) + '\';}else{this.remove();}'
      : 'this.remove();';
    return baseFallback + '<img class="tw-face-img" src="' + escHtml(primaryUrl) + '" alt="" decoding="async" onerror="' + onErr + '">';
  }

  // Canvas 图像缓存（供 3D 战场主将头顶圆形立绘徽章直接绘制真实人物头像！）
  var _imgCache = new Map();
  function getCanvasImage(url) {
    if (!url || typeof Image === 'undefined') return null;
    var entry = _imgCache.get(url);
    if (!entry) {
      var img = new Image();
      entry = { img: img, ok: false, fail: false };
      img.onload = function () { entry.ok = true; };
      img.onerror = function () { entry.fail = true; };
      img.src = url;
      _imgCache.set(url, entry);
    }
    return entry.ok ? entry.img : null;
  }

  function getUnitCanvasPortrait(u) {
    if (!u) return null;
    var url = unitCardImageUrl(u, true);
    var im = getCanvasImage(url);
    if (im) return im;
    var fb = (u._hero || u.emperor) ? generalFallbackUrl(u) : UNIT_CARD_ART[unitKind(u)];
    return fb && fb !== url ? getCanvasImage(fb) : null;
  }

  // 水墨泼墨刷边与青铜纹饰 CSS 变量
  function buildLianzhu(color) {
    var dots = '';
    for (var i = 0; i < 32; i++) {
      var a = (i / 32) * Math.PI * 2;
      dots += '<circle cx="' + (32 + 27.2 * Math.cos(a)).toFixed(2) + '" cy="' + (32 + 27.2 * Math.sin(a)).toFixed(2) + '" r="1.15" fill="' + color + '"/>';
    }
    return svgUri(64, 64,
      '<circle cx="32" cy="32" r="30.5" fill="none" stroke="' + color + '" stroke-width="1.35"/>' +
      '<circle cx="32" cy="32" r="23.8" fill="none" stroke="' + color + '" stroke-width=".85"/>' + dots);
  }

  function buildBrushSweep(color) {
    return svgUri(420, 52,
      '<path d="M14 26 Q85 6 210 10 T406 24 Q355 44 210 42 T14 26 Z" fill="' + color + '"/>' +
      '<path d="M2 29 Q90 14 210 17 T418 28 Q350 38 210 36 T2 29 Z" fill="' + color + '" opacity=".55"/>');
  }

  function buildInkEdge(color) {
    return svgUri(240, 20,
      '<path d="M0,20 L0,11 Q18,5 38,10 T82,7 Q115,2 148,9 T196,6 Q220,10 240,8 L240,20 Z" fill="' + color + '"/>');
  }

  function installCssVars() {
    if (typeof document === 'undefined' || !document.documentElement) return;
    var rootStyle = document.documentElement.style;
    rootStyle.setProperty('--tw-lianzhu', buildLianzhu('rgba(214,174,98,.82)'));
    rootStyle.setProperty('--tw-lianzhu-br', buildLianzhu('rgba(248,226,168,.95)'));
    rootStyle.setProperty('--tw-brush-dark', buildBrushSweep('rgba(10,8,7,.92)'));
    rootStyle.setProperty('--tw-brush-red', buildBrushSweep('rgba(164,34,24,.9)'));
    rootStyle.setProperty('--tw-ink-top', buildInkEdge('rgba(11,10,9,.94)'));
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installCssVars, { once: true });
    else installCssVars();
  }

  return {
    WUXING: WUXING,
    UNIT_CARD_ART: UNIT_CARD_ART,
    GEN_FALLBACK_ART: GEN_FALLBACK_ART,
    SPECIAL_UNIT_ART: SPECIAL_UNIT_ART,
    registerSpecialUnitArt: function (name, url) { if (name && url) SPECIAL_UNIT_ART[String(name)] = String(url); },
    wuxingFor: wuxingFor,
    escHtml: escHtml,
    resolvePortrait: resolvePortrait,
    characterPortraitUrl: characterPortraitUrl,
    unitCardImageUrl: unitCardImageUrl,
    unitKind: unitKind,
    unitGlyphSvg: unitGlyphSvg,
    iconSvg: iconSvg,
    skillSvg: skillSvg,
    portraitMarkup: portraitMarkup,
    getCanvasImage: getCanvasImage,
    getUnitCanvasPortrait: getUnitCanvasPortrait,
    installCssVars: installCssVars
  };
});
