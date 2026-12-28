/* web/battle/ui/hud-dom.js — 《全战：三国》实机结构四象限战地 HUD
 * 顶部天际线 95% 留空：右上极简工具簇 + 悬浮目标/援军条 + 可收折战报抽屉；顶中仅布阵/单挑显露
 * 中左：水墨刷边单位/主将深度情报卡（含绿红兵种特性、圆形战法、双列属性条、士气构成、敌军检视）
 * 临阵喝阵：武将真立绘 + 水墨台词气泡
 * 底部统一战地栏：左下战局摘要 + 底中圆形将令/双排竖版部曲牌列（1:2.5 高主将牌 + 2:3 竖兵牌）+ 右下控速弧/水墨舆图/天平条 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.TMBattleUI = root.TMBattleUI || {};
    root.TMBattleUI.HUD = api;
  }
})(typeof window === 'object' ? window : globalThis, function (root) {
  'use strict';

  var _E = null;
  var _rosterSig = '';
  var _cardRefs = [];
  var _lastDetailKey = '';
  var _lastDuelSig = '';
  var _lastObjSig = '';
  var _lastArtBiome = '';
  var _speeches = [];

  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  var TERR_INFO = {
    plain:  ['平 地', '开阔驰骋——骑兵全速冲锋，无额外攻守加成。'],
    hill:   ['高 地', '居高临下——守军防力提升、弓炮射程+20%；上坡迟缓，骑兵冲势减弱。'],
    forest: ['林 地', '利步藏锋——箭矢杀伤减半、骑兵难冲，步射可于林中设伏。'],
    river:  ['渡 河', '半渡而击——涉水战力腰斩、行动迟缓、士气易挫。'],
    marsh:  ['沼 泽', '泥泞陷足——陷骑陷炮、行动迟缓且消耗体力。']
  };

  var CMD_DESC = {
    charge:    '<b>突击 / 急行</b>（R）· 驱阵冲锋或急行，骑兵蓄势破阵、步兵短距冲击；久战耗体力。',
    hold:      '<b>结阵坚守 / 盾墙</b> · 刀盾御营成盾墙（正面抗矢大增），长枪镋钯立枪拒骑。',
    retreat:   '<b>撤退收拢</b> · 脱离接战，向后场整队（单挑中强撤将折士气）。',
    halt:      '<b>停驻待命</b>（Backspace）· 取消行军与路径点，原地待令（静止长枪自动拒骑）。',
    all:       '<b>全选可调阵列</b>（Ctrl+A）',
    square:    '<b>方阵拒马</b> · 四面拒骑且士气更稳，降机动且惧火炮。',
    loose:     '<b>疏开散阵</b> · 箭炮伤亡骤减 48%，林沼机动略增，但惧骑兵凿穿。',
    wide:      '<b>宽横阵</b> · 展开正面增加接敌输出 +15%，但阵薄易被重骑凿穿。',
    column:    '<b>密纵阵 / 骑兵锋矢</b> · 步兵纵深耐冲；骑兵成锋矢楔阵，冲锋杀伤 +28%、击退质量 +35%！',
    guard:     '<b>固守阵线 · 不追击</b>（J）· 守住阵位绝不追杀溃敌，防止战线散架并增强抗推挤。',
    skirmish:  '<b>回避游射</b>（X）· 远程兵遇敌逼近自动后撤拉开距离；关闭则死站原地射击。',
    meleemode: '<b>近战模式切换</b>（M）· 关闭时右键始终远程集火；开启后远程兵改用白刃冲阵。',
    firewill:  '<b>自由射 ／ 止射</b> · 切换弓炮是否自动开火（止射省矢，仅手动指敌时齐射）。',
    prio:      '<b>择敌优先</b> · 轮换弓炮自动目标：就近 ／ 残弱 ／ 敌远程 ／ 敌主将。',
    skill:     '<b>招牌战法</b> · 施展本阵主将核心战法（按勇武与兵种派生）。',
    inspire:   '<b>擂鼓鼓舞</b> · 提振周围友军士气与体力。',
    duel:      '<b>阵前挑将</b> · 向敌方主将下战书单挑（也可 Alt+右键敌将，或在敌将详卡点名邀战）。',
    wall:     '<b>立枪如墙</b> · 步阵结枪墙十息，正面冲来之骑必折。',
    archery:  '<b>火箭齐发</b> · 短时附火射击，焚阵夺气。',
    vigor:    '<b>养锐蓄势</b> · 骑兵立即回满体力并重蓄冲锋势头。',
    ambush:   '<b>林中设伏</b> · 隐蔽于林地，敌近杀出夺其军心。'
  };

  // ==================== 兵种绿/红战术特性（完全复刻全战三国实机详卡特性条） ====================
  function unitRoleTraits(u) {
    var SUB = _E.SUB();
    var s = SUB[u.sub] || {};
    var traits = [];
    if (u.emperor) {
      traits.push({ cls: 'pos', txt: '天子御驾 · 全军士气光环' });
      traits.push({ cls: 'pos', txt: '精锐甲盾 · 攻守俱佳' });
      traits.push({ cls: 'neg', txt: '御营陷围则社稷动摇' });
      return traits;
    }
    if (u._hero) {
      traits.push({ cls: 'pos', txt: '演义猛将 · 阵前单挑与指挥光环' });
      if ((u.gen && u.gen.valor || 0) >= 85) traits.push({ cls: 'pos', txt: '万夫不当 · 威慑周遭敌卒' });
      traits.push({ cls: 'neg', txt: '孤军深入易遭重兵合围' });
      return traits;
    }
    if (s.antiCav) traits.push({ cls: 'pos', txt: '反骑兵精锐（对骑兵伤害 ×' + s.antiCav.toFixed(2) + '）' });
    if (s.wall) traits.push({ cls: 'pos', txt: '结阵正面可立枪墙拒马' });
    if (s.vsSpear) traits.push({ cls: 'pos', txt: '近战克制长枪步兵' });
    if (s.shield) traits.push({ cls: 'pos', txt: '正面持盾大幅抵御箭矢' });
    if (s.antiInf) traits.push({ cls: 'pos', txt: '重兵器通克步骑重甲' });
    if (s.chargeMul) traits.push({ cls: 'pos', txt: '雷霆冲锋 · 凿穿远程与侧背' });
    if (s.armor >= 0.25) traits.push({ cls: 'pos', txt: '厚重甲胄 · 抗普通箭矢与白刃' });
    if (s.kite) traits.push({ cls: 'pos', txt: '骑射游击 · 边退边射扰敌' });
    if (s.pierce) traits.push({ cls: 'pos', txt: '高破甲齐射 · 专破铁甲重骑' });
    if (s.smoke) traits.push({ cls: 'pos', txt: '火器轰鸣 · 强力震慑敌军士气' });
    if (s.aoe) traits.push({ cls: 'pos', txt: '超远射程 · 范围溅射破阵' });
    if (s.arc) traits.push({ cls: 'pos', txt: '抛射覆盖 · 可越过友军阵线' });

    // 弱点提示（红点）
    if (u.sub === 'spear') traits.push({ cls: 'neg', txt: '弱于刀盾近战与无盾抗射' });
    else if (u.sub === 'sword') traits.push({ cls: 'neg', txt: '正面对抗重骑冲击较吃亏' });
    else if (u.sub === 'halberd') traits.push({ cls: 'neg', txt: '披重甲行军迟缓' });
    else if (u.sub === 'shock' || u.sub === 'heavy') traits.push({ cls: 'neg', txt: '忌正面冲撞结阵长枪 · 久战易疲' });
    else if (u.sub === 'horse') traits.push({ cls: 'neg', txt: '近身白刃羸弱' });
    else if (u.sub === 'musket') traits.push({ cls: 'neg', txt: '装填较慢 · 友军挡道不可直射' });
    else if (u.type === 'bow' || u.type === 'art') traits.push({ cls: 'neg', txt: '极惧骑兵近身突袭' });
    return traits.slice(0, 3);
  }

  // ==================== 士气构成实时拆解 ====================
  function computeMoraleFactors(u) {
    var list = [];
    var state = _E.state();
    list.push({ label: '基础统帅', val: Math.round(u.leadership || 70), cls: 'neu' });
    var lossRatio = 1 - (u.soldiers / Math.max(1, u.soldiers0 || 1));
    if (lossRatio > 0.08) list.push({ label: '伤亡折损', val: -Math.round(lossRatio * 42), cls: 'neg' });
    if (u._auraM && u._auraM > 0.2) list.push({ label: '主将光环', val: '+' + Math.round(u._auraM * 3), cls: 'pos' });
    var terr = _E.terrainAt(u.x, u.y);
    if (terr === 'hill') list.push({ label: '高地得势', val: '+8', cls: 'pos' });
    else if (terr === 'river') list.push({ label: '半渡受困', val: '-14', cls: 'neg' });
    else if (terr === 'forest' && u.type === 'cav') list.push({ label: '林地受阻', val: '-8', cls: 'neg' });
    if (state.obj && state.obj.owner) {
      if (state.obj.owner === u.side) list.push({ label: '据守要地', val: '+6', cls: 'pos' });
      else list.push({ label: '要地失陷', val: '-5', cls: 'neg' });
    }
    if ((u.sta != null ? u.sta : 100) < 35) list.push({ label: '力倦气衰', val: -Math.round((35 - u.sta) * 0.4), cls: 'neg' });
    if (state._scare && state._scare[u.id]) list.push({ label: '受敌威慑', val: '-10', cls: 'neg' });
    if (u._charging) list.push({ label: '乘势突击', val: '+10', cls: 'pos' });
    if (u.stance === 'hold' || u.stance === 'square') list.push({ label: '结阵固守', val: '+6', cls: 'pos' });
    if (u._tiebiUntil > state.time) list.push({ label: '铁壁死战', val: '不溃', cls: 'pos' });
    return list;
  }

  // ==================== 交锋克制预估（悬停敌军） ====================
  function evaluateMatchup(selUnits, foe) {
    if (!selUnits.length || !foe) return null;
    var SUB = _E.SUB(), state = _E.state();
    var lead = selUnits[0];
    var mul = _E.meleeMul(lead, foe, false);
    var rev = _E.meleeMul(foe, lead, false);
    var ratio = (mul + 0.05) / (rev + 0.05);
    var tags = [];

    var ls = SUB[lead.sub] || {}, fs = SUB[foe.sub] || {};
    if (ls.antiCav && foe.type === 'cav') tags.push({ txt: '✓ ' + _E.subName(lead) + '克制骑兵（×' + ls.antiCav.toFixed(2) + '）', cls: 'pos' });
    else if (ls.vsSpear && foe.sub === 'spear') tags.push({ txt: '✓ 刀盾近战克制长枪', cls: 'pos' });
    else if (lead.type === 'cav' && (foe.type === 'bow' || foe.type === 'art')) tags.push({ txt: '✓ 铁骑冲锋极克远程火器', cls: 'pos' });
    else if (lead.type === 'cav' && (fs.wall || fs.antiCav) && (foe.stance === 'hold' || foe.stance === 'square' || foe._wallUntil > state.time)) {
      ratio *= 0.55;
      tags.push({ txt: '⚠ 敌阵枪墙拒马，骑兵正面冲锋必折！', cls: 'neg' });
    }

    var arc = _E.hitArc(foe, lead);
    if (arc === 'rear') { ratio *= 1.55; tags.push({ txt: '✓ 破背奇袭（伤亡×2.25 · 破盾夺气）', cls: 'pos' }); }
    else if (arc === 'flank') { ratio *= 1.28; tags.push({ txt: '✓ 侧翼包抄（伤亡×1.70 · 绕开盾防）', cls: 'pos' }); }

    var scA = _E.cstats(lead), scB = _E.cstats(foe);
    if (scB.armour >= 0.25 && scA.ap < 5) tags.push({ txt: '⚠ 敌甲厚重（甲' + Math.round(scB.armour * 100) + '），我穿甲偏低', cls: 'neg' });
    else if (scA.ap >= 8 && scB.armour >= 0.2) tags.push({ txt: '✓ 高穿甲破除敌重甲', cls: 'pos' });

    var dz = _E.elevAt(lead.x, lead.y) - _E.elevAt(foe.x, foe.y);
    if (dz > 28) { ratio *= 1.15; tags.push({ txt: '✓ 居高临下地利加成', cls: 'pos' }); }
    else if (dz < -28) { ratio *= 0.88; tags.push({ txt: '⚠ 仰攻高地处于劣势', cls: 'neg' }); }

    var totalMine = selUnits.reduce(function (s, u) { return s + u.soldiers; }, 0);
    if (totalMine > foe.soldiers * 1.35) { ratio *= 1.18; tags.push({ txt: '✓ 兵力占优（' + totalMine + ' 对 ' + foe.soldiers + '）', cls: 'pos' }); }
    else if (foe.soldiers > totalMine * 1.45) { ratio *= 0.82; tags.push({ txt: '⚠ 敌众我寡（' + totalMine + ' 对 ' + foe.soldiers + '）', cls: 'neg' }); }
    if (foe.mor < 38) { ratio *= 1.2; tags.push({ txt: '✓ 敌阵动摇，一击可溃', cls: 'pos' }); }
    if (!tags.length) tags.push({ txt: '· 正面均势交锋，宜寻侧翼或炮火支援', cls: 'neu' });

    var verdict, vCls;
    if (ratio >= 1.45) { verdict = '大占优势'; vCls = 'good'; }
    else if (ratio >= 1.12) { verdict = '略占上风'; vCls = 'good'; }
    else if (ratio >= 0.86) { verdict = '势均力敌'; vCls = 'even'; }
    else if (ratio >= 0.65) { verdict = '攻坚不利'; vCls = 'bad'; }
    else { verdict = '被克慎战'; vCls = 'bad'; }
    return { verdict: verdict, vCls: vCls, tags: tags.slice(0, 4) };
  }

  function showCanvasTip(e, u, wp) {
    var tip = $('tip');
    if (!tip) return;
    var state = _E.state(), Icons = root.TMBattleUI.Icons;
    if (!u) {
      if (state.phase === 'compose' || state.over || (root.TMBattleUI.Input && root.TMBattleUI.Input.ui.dragPreview)) {
        tip.style.display = 'none';
        return;
      }
      var terr = _E.terrainAt(wp.x, wp.y);
      var info = TERR_INFO[terr];
      if (!info) { tip.style.display = 'none'; return; }
      tip.innerHTML = '<b>' + info[0] + '</b><br><span style="color:var(--tw-ink-dim)">' + info[1] + '</span>';
      tip.style.display = 'block';
      positionTip(tip, e.clientX, e.clientY);
      return;
    }

    var selUnits = _E.ctrlSel();
    var g = (u.commander && _E.byId(u.commander) ? _E.byId(u.commander).gen : null) || u.commandGen || u.gen || {};
    if (u.side !== 'ming' && selUnits.length) {
      var m = evaluateMatchup(selUnits, u);
      tip.innerHTML = '<div class="tw-match-hd"><b>' + Icons.escHtml(u.name) + ' · ' + u.soldiers + '众</b>' +
        '<span class="tw-verdict ' + m.vCls + '">' + m.verdict + '</span></div>' +
        '<div style="color:var(--tw-ink-dim);font-size:10.5px;margin-bottom:5px">' +
        Icons.escHtml(_E.subName(u) + ' · ' + (g.n || '敌将') + ' · 士气' + Math.round(u.mor)) + '</div>' +
        '<div class="tw-match-tags">' + m.tags.map(function (t) {
          return '<div class="tw-mtag ' + t.cls + '">' + Icons.escHtml(t.txt) + '</div>';
        }).join('') + '</div>' +
        '<div style="margin-top:5px;font-size:10px;color:var(--tw-ink-faint)">左键检视详卡 · 右键进击 · 双击右键冲锋</div>';
    } else {
      var wx = Icons.wuxingFor(u);
      var sk = _E.SKILL()[_E.skillFor(u)];
      tip.innerHTML = '<b>' + Icons.escHtml(u.name) + '</b> <span style="color:' + wx.bright + '">[' + wx.cn + '·' + Icons.escHtml(_E.subName(u)) + ']</span><br>' +
        Icons.escHtml(u.soldiers + '众 · 士气 ' + Math.round(u.mor) + ' · 体力 ' + Math.round(u.sta != null ? u.sta : 100)) + '<br>' +
        '<span style="color:var(--tw-ink-dim)">' + Icons.escHtml(g.n ? (g.n + ' 勇' + (g.valor != null ? g.valor : '-') + '/军' + (g.mil != null ? g.mil : '-') + '/智' + (g.int != null ? g.int : '-')) : '无主将') + '</span><br>' +
        '<span style="color:var(--tw-gold)">战法：' + Icons.escHtml(sk ? sk.cn : '-') + '</span>' +
        (u.side !== 'ming' ? '<div style="margin-top:3px;font-size:10px;color:var(--tw-ink-faint)">左键点击检视敌阵详情</div>' : '');
    }
    tip.style.display = 'block';
    positionTip(tip, e.clientX, e.clientY);
  }

  function positionTip(tip, cx, cy) {
    var w = tip.offsetWidth || 260, h = tip.offsetHeight || 110;
    var left = cx + 18 + w > window.innerWidth ? cx - w - 14 : cx + 18;
    var top = cy + 16 + h > window.innerHeight ? cy - h - 14 : cy + 16;
    tip.style.left = clamp(left, 8, window.innerWidth - w - 8) + 'px';
    tip.style.top = clamp(top, 8, window.innerHeight - h - 8) + 'px';
  }

  // ==================== 临阵喝阵气泡（全战三国武将肖像+台词气泡） ====================
  function pushSpeech(u, line) {
    if (!u || !line) return;
    var dock = $('twSpeechDock');
    if (!dock) return;
    var Icons = root.TMBattleUI.Icons;
    var name = (u.gen && u.gen.n && u.gen.n !== '裨将') ? u.gen.n : u.name;
    var item = { id: 'sp_' + Date.now() + '_' + ((Math.random() * 999) | 0), u: u, name: name, line: line, born: performance.now() };
    _speeches.unshift(item);
    if (_speeches.length > 2) _speeches.length = 2;
    renderSpeeches();
    setTimeout(function () {
      _speeches = _speeches.filter(function (s) { return s.id !== item.id; });
      renderSpeeches();
    }, 4600);
  }

  function summaryLandscapeSvg(biomeKey) {
    var pal = {
      snow:    { skyA: '#16202e', skyB: '#4e647a', far: '#708498', mid: '#324252', near: '#131a22', water: '#3e627e', sun: '#eef4fc', mist: '#b6c8dc' },
      verdant: { skyA: '#1a2822', skyB: '#748268', far: '#52644e', mid: '#283d24', near: '#121c10', water: '#325a64', sun: '#f6e4b8', mist: '#c8ccb4' },
      wetland: { skyA: '#182426', skyB: '#5e7472', far: '#445c58', mid: '#243c36', near: '#101c19', water: '#2f5866', sun: '#e8eae0', mist: '#b4c6c2' },
      desert:  { skyA: '#2e2014', skyB: '#9e7c4e', far: '#825a36', mid: '#4e341e', near: '#1e140b', water: '#3e6466', sun: '#fce2aa', mist: '#dec298' },
      plain:   { skyA: '#221e16', skyB: '#8e7c58', far: '#6c563e', mid: '#3a3420', near: '#16140d', water: '#32525e', sun: '#f8e2a6', mist: '#d6c6a4' }
    }[biomeKey] || { skyA: '#221e16', skyB: '#8e7c58', far: '#6c563e', mid: '#3a3420', near: '#16140d', water: '#32525e', sun: '#f8e2a6', mist: '#d6c6a4' };
    return '<svg viewBox="0 0 200 68" preserveAspectRatio="none" aria-hidden="true">' +
      '<defs>' +
        '<linearGradient id="twBsSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="' + pal.skyA + '" stop-opacity="0"/><stop offset="42%" stop-color="' + pal.skyB + '" stop-opacity=".68"/><stop offset="100%" stop-color="' + pal.near + '"/></linearGradient>' +
        '<linearGradient id="twBsMist" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="' + pal.mist + '" stop-opacity=".36"/><stop offset="100%" stop-color="' + pal.mist + '" stop-opacity="0"/></linearGradient>' +
      '</defs>' +
      '<rect width="200" height="68" fill="url(#twBsSky)"/>' +
      '<circle cx="154" cy="20" r="14" fill="' + pal.sun + '" opacity=".16"/>' +
      '<circle cx="154" cy="20" r="6" fill="' + pal.sun + '" opacity=".42"/>' +
      '<path d="M0,48 L18,24 L38,34 L66,14 L96,30 L128,11 L158,28 L184,18 L200,26 L200,68 L0,68 Z" fill="' + pal.far + '" opacity=".82"/>' +
      '<rect y="34" width="200" height="16" fill="url(#twBsMist)"/>' +
      '<path d="M0,52 Q36,30 74,43 T148,34 L200,44 L200,68 L0,68 Z" fill="' + pal.mid + '" opacity=".92"/>' +
      '<path d="M0,53 Q68,47 130,55 T200,51 L200,59 Q130,62 68,55 T0,60 Z" fill="' + pal.water + '" opacity=".76"/>' +
      '<path d="M0,68 L0,56 Q48,50 104,59 T200,54 L200,68 Z" fill="' + pal.near + '"/>' +
      '<path d="M20,56 L23,46 L26,56 M28,57 L30,49 L32,57 M168,55 L171,44 L174,55 M176,56 L178,48 L180,56" fill="' + pal.near + '" opacity=".9"/>' +
      '</svg>';
  }

  function renderSpeeches() {
    var dock = $('twSpeechDock');
    if (!dock) return;
    var Icons = root.TMBattleUI.Icons;
    dock.innerHTML = _speeches.map(function (s) {
      var sideCls = s.u.side === 'ming' ? 'ming' : 'jin';
      return '<div class="tw-speech ' + sideCls + '" data-sx="' + Math.round(s.u.x) + '" data-sy="' + Math.round(s.u.y) + '" title="点击飞镜头观战">' +
        '<div class="tw-sp-port">' + Icons.portraitMarkup(s.u, 'portrait') + '</div>' +
        '<div class="tw-sp-box"><div class="tw-sp-name">' + Icons.escHtml(s.name) + '</div>' +
        '<div class="tw-sp-txt">' + Icons.escHtml(s.line) + '</div></div></div>';
    }).join('');
  }

  // ==================== ① 战局摘要、右下天平/时钟、右上目标条、顶中布阵/单挑 ====================
  function updateTopBar() {
    var state = _E.state(), MAP = _E.MAP(), units = _E.units();
    var pM = _E.armyPower('ming'), pJ = _E.armyPower('jin');
    if (!Number.isFinite(pM)) pM = 0;
    if (!Number.isFinite(pJ)) pJ = 0;
    var tot = pM + pJ || 1;
    var shM = clamp(Math.round(pM / tot * 100), 0, 100), shJ = 100 - shM;
    var kM = _E.liveTroops('ming'), kJ = _E.liveTroops('jin');
    var mM = _E.armyMorale('ming'), mJ = _E.armyMorale('jin');
    mM = Number.isFinite(mM) ? Math.round(mM) : 70;
    mJ = Number.isFinite(mJ) ? Math.round(mJ) : 70;
    var nM = units.filter(function (u) { return u.alive && u.side === 'ming' && !u._hero; }).length;
    var nJ = units.filter(function (u) { return u.alive && u.side === 'jin' && !u._hero; }).length;

    _E.battleWriteText($('twBattleTitle'), (MAP && MAP.name) || '御驾亲征');
    _E.battleWriteStyle($('mfMing'), 'width', shM + '%');
    _E.battleWriteStyle($('mfJin'), 'width', shJ + '%');
    _E.battleWriteStyle($('twBopPin'), 'left', shM + '%');
    _E.battleWriteText($('twMingName'), _E.sideCN('ming'));
    _E.battleWriteText($('twJinName'), _E.sideCN('jin'));
    _E.battleWriteHTML($('mlMing'), '<b>' + _E.fmtK(kM) + '</b> · ' + nM + '阵 · ' + mM + '气');
    _E.battleWriteHTML($('mlJin'), '<b>' + _E.fmtK(kJ) + '</b> · ' + nJ + '阵 · ' + mJ + '气');

    var phaseTxt = state.over ? '战局已决' : state.phase === 'compose' ? '战前筹画' : state.phase === 'deploy' ? '列阵布兵' : state.paused ? '按辔暂歇' : '三军鏖战';
    _E.battleWriteText($('clock'), phaseTxt);
    var rem = Math.max(0, Math.ceil((_E.CFG().battleTime || 68) - (state.time || 0)));
    var tStr = (state.phase === 'deploy' || state.phase === 'compose') ? '布阵'
      : Math.floor(rem / 60) + ':' + ('0' + (rem % 60)).slice(-2);
    _E.battleWriteText($('clkL'), tStr);

    var wxIcon = state.weather === 'snow' ? 'weatherSnow' : state.weather === 'fog' ? 'weatherFog' : 'weatherSun';
    var wxLabel = state.weather === 'snow' ? '风雪' : state.weather === 'fog' ? '大雾' : '晴明';
    _E.battleWriteHTML($('twWeatherChip'), root.TMBattleUI.Icons.iconSvg(wxIcon) + '<span>' + wxLabel + '</span>');
    _E.battleWriteText($('twBopPct'), shM + ' : ' + shJ);

    var artEl = $('twSummaryArt');
    if (artEl) {
      var TERR = _E.TERR();
      var bk = (state.weather === 'snow' || (TERR && TERR.snow)) ? 'snow' : ((TERR && TERR.biome) || 'plain');
      if (bk !== _lastArtBiome) { _lastArtBiome = bk; artEl.innerHTML = summaryLandscapeSvg(bk); }
    }

    var depBar = $('twDeployBar');
    if (depBar) depBar.classList.toggle('show', state.phase === 'deploy' && !state.over);

    var pb = $('pausebadge');
    if (pb) {
      var showP = state.paused && state.phase === 'battle' && !state.over;
      _E.battleWriteStyle(pb, 'display', showP ? 'inline-flex' : 'none');
      _E.battleWriteText(pb, '按辔暂歇 · 轻按空格续战');
    }

    var rb = $('reinf');
    if (rb) {
      var nx = (state.reinf || []).filter(function (r) { return !r.done; }).sort(function (a, b) { return a.t - b.t; })[0];
      if (nx && state.phase === 'battle' && !state.over) {
        var lf = Math.max(0, Math.ceil(nx.t - state.time));
        _E.battleWriteStyle(rb, 'display', 'inline-flex');
        _E.battleWriteHTML(rb, (nx.side === 'ming' ? '<b style="color:#7ad693">我军援至</b>' : '<b style="color:#f08878">' + _E.sideCN('jin') + '援至</b>') +
          ' ' + Math.floor(lf / 60) + ':' + ('0' + (lf % 60)).slice(-2));
      } else {
        _E.battleWriteStyle(rb, 'display', 'none');
      }
    }

    var ob = $('objbar');
    var objs = (MAP && MAP._objs) || [];
    if (ob) {
      // 全战三国极简目标墨带：仅展示核心主目标（+若有已被夺取的渡口再多显1条），告别多行药丸堆砌
      var shownObjs = objs.length ? [objs[0]] : [];
      for (var oi = 1; oi < objs.length && shownObjs.length < 2; oi++) {
        var sox = state.objs && state.objs[oi];
        if (sox && sox.owner) shownObjs.push(objs[oi]);
      }
      if (shownObjs.length && !state.over && state.phase !== 'compose') {
        var sig = shownObjs.map(function (o) {
          var k = objs.indexOf(o);
          var so = (state.objs && state.objs[k]) || (k === 0 ? (state.obj || {}) : {});
          return o.name + ':' + (so.owner || 'n');
        }).join('|');
        if (sig !== _lastObjSig) {
          _lastObjSig = sig;
          ob.innerHTML = shownObjs.map(function (o) {
            var k = objs.indexOf(o);
            var so = (state.objs && state.objs[k]) || (k === 0 ? (state.obj || {}) : {});
            var cls = so.owner === 'ming' ? 'own-ming' : so.owner === 'jin' ? 'own-jin' : '';
            var ownTxt = so.owner ? _E.sideCN(so.owner) + '据守' : '战略要地 · 争夺中';
            return '<button type="button" class="tw-obj-chip ' + cls + '" data-ox="' + Math.round(o.x) + '" data-oy="' + Math.round(o.y) + '" title="点击飞镜头至要地">' +
              '<span class="tw-obj-inner"><span class="tw-obj-dot"></span><b>' + root.TMBattleUI.Icons.escHtml(o.name) + '</b><em>' + ownTxt + '</em></span>' +
              '<span class="tw-obj-seal">敕</span></button>';
          }).join('');
        }
        _E.battleWriteStyle(ob, 'display', 'flex');
      } else {
        _E.battleWriteStyle(ob, 'display', 'none');
      }
    }

    updateDuelDock();
  }

  function updateDuelDock() {
    var dock = $('twDuelDock');
    if (!dock) return;
    var duels = _E.duels() || [];
    var reqs = (_E.state() && _E.state().duelRequests) || [];
    if (!duels.length && !reqs.length) {
      if (_lastDuelSig !== '') { _lastDuelSig = ''; dock.innerHTML = ''; }
      return;
    }
    var Icons = root.TMBattleUI.Icons;
    var sig = duels.map(function (d) { return 'D:' + d.a + ':' + d.b + ':' + Math.round(d.ha) + ':' + Math.round(d.hb); }).join('|') +
      '#' + reqs.map(function (r) { return 'R:' + r.id + ':' + Math.ceil(r.left); }).join('|');
    if (sig === _lastDuelSig) return;
    _lastDuelSig = sig;
    var html = '';
    reqs.forEach(function (r) {
      var foe = _E.byId(r.fromId), mine = _E.byId(r.toId);
      if (!foe || !mine) return;
      var pct = clamp((r.left / (r.max || 12)) * 100, 0, 100).toFixed(0);
      html += '<div class="tw-duel-req">' +
        '<div class="tw-duel-port">' + Icons.portraitMarkup(mine, 'portrait') + '</div>' +
        '<div class="tw-duel-req-mid">' +
          '<div class="tw-duel-names"><span>' + Icons.escHtml(mine.gen ? mine.gen.n : mine.name) + '（勇' + (mine.gen ? mine.gen.valor : '-') + '）</span>' +
          '<em>敌将叫阵 · ' + Math.ceil(r.left) + 's</em>' +
          '<span>' + Icons.escHtml(foe.gen ? foe.gen.n : foe.name) + '（勇' + (foe.gen ? foe.gen.valor : '-') + '）</span></div>' +
          '<div class="tw-duel-timer"><i style="width:' + pct + '%"></i></div>' +
          '<div class="tw-duel-acts">' +
            '<button type="button" class="tw-duel-btn accept" data-duel-accept="' + r.id + '">⚔ 出阵应战</button>' +
            '<button type="button" class="tw-duel-btn decline" data-duel-decline="' + r.id + '">按兵拒战</button>' +
          '</div>' +
        '</div>' +
        '<div class="tw-duel-port">' + Icons.portraitMarkup(foe, 'portrait') + '</div></div>';
    });
    html += duels.map(function (d) {
      var a = _E.byId(d.a), b = _E.byId(d.b);
      if (!a || !b) return '';
      var ha = clamp(d.ha / (d.h0a || 1) * 100, 0, 100).toFixed(1);
      var hb = clamp(d.hb / (d.h0b || 1) * 100, 0, 100).toFixed(1);
      var mx = Math.round((a.x + b.x) * 0.5), my = Math.round((a.y + b.y) * 0.5);
      return '<div class="tw-duel-bar" data-dx="' + mx + '" data-dy="' + my + '" title="点击飞镜头观阵前斗将">' +
        '<div class="tw-duel-port">' + Icons.portraitMarkup(a, 'portrait') + '</div>' +
        '<div class="tw-duel-mid">' +
          '<div class="tw-duel-names"><span>' + Icons.escHtml(a.gen ? a.gen.n : a.name) + '</span><em>阵前斗将</em><span>' + Icons.escHtml(b.gen ? b.gen.n : b.name) + '</span></div>' +
          '<div class="tw-duel-hp"><div class="tw-duel-track l"><i style="width:' + ha + '%"></i></div><div class="tw-duel-track r"><i style="width:' + hb + '%"></i></div></div>' +
        '</div>' +
        '<div class="tw-duel-port">' + Icons.portraitMarkup(b, 'portrait') + '</div></div>';
    }).join('');
    dock.innerHTML = html;
  }

  function renderAlerts() {
    var box = $('twAlerts');
    if (!box || !root.TMBattleUI.Input) return;
    var Icons = root.TMBattleUI.Icons;
    var list = root.TMBattleUI.Input.ui.alerts;
    box.innerHTML = list.map(function (a) {
      var ico = a.kind === 'danger' ? 'flank' : a.kind === 'aid' ? 'inspire' : 'duel';
      return '<div class="tw-alert ' + a.kind + '" data-ax="' + (a.wx != null ? Math.round(a.wx) : '') + '" data-ay="' + (a.wy != null ? Math.round(a.wy) : '') + '">' +
        '<span class="tw-alert-ico">' + Icons.iconSvg(ico) + '</span>' +
        '<div class="tw-alert-body"><b>' + Icons.escHtml(a.title) + '</b>' + (a.sub ? '<small>' + Icons.escHtml(a.sub) + '</small>' : '') + '</div></div>';
    }).join('');
  }

  function syncTopRightTools() {
    var Input = root.TMBattleUI.Input;
    if (!Input) return;
    var bOv = $('twBtnOverview'); if (bOv) bOv.classList.toggle('on', Input.ui.overviewActive);
    var bLy = $('twBtnOverlay'); if (bLy) bLy.classList.toggle('on', Input.isOverlayOn());
    var b3d = $('twBtn3D'); if (b3d) b3d.classList.toggle('on', _E.is3D());
    var bCin = $('twBtnCinema'); if (bCin) bCin.classList.toggle('on', Input.ui.cinema);
    var bLog = $('twBtnLog'); if (bLog) bLog.classList.toggle('on', $('twLogWrap') && !$('twLogWrap').classList.contains('shut'));
    var bSet = $('btnSettings'); if (bSet) bSet.classList.toggle('on', $('twSettingsPop') && $('twSettingsPop').classList.contains('open'));
    var bHlp = $('btnHelp'); if (bHlp) bHlp.classList.toggle('on', $('twHelpPop') && $('twHelpPop').classList.contains('open'));
  }

  // ==================== ② 中左：全战三国墨刷单位/主将深度情报卡 + 底部快捷战法圈 ====================
  function buildAbilitiesList(target, isEnemy) {
    if (isEnemy) return [];
    var Icons = root.TMBattleUI.Icons, CFG = _E.CFG(), SKILL = _E.SKILL();
    var sArr = _E.ctrlSel();
    var skId = _E.skillFor(target), skDef = SKILL[skId] || { cn: '战法', cd: 20, desc: '' };
    var list = [];
    list.push({
      cmd: 'skill', primary: true,
      svg: Icons.skillSvg(skId), label: skDef.cn,
      desc: '<b>战法 · ' + skDef.cn + '</b><br>' + skDef.desc,
      cd: target._skillCd || 0, maxCd: skDef.cd || 20,
      ready: sArr.some(function (x) { return _E.skillReady(x); })
    });
    var iCd = sArr.reduce(function (m, u) { return Math.max(m, u._inspireCd || 0); }, 0);
    list.push({ cmd: 'inspire', svg: Icons.iconSvg('inspire'), label: '鼓舞', desc: CMD_DESC.inspire, cd: iCd, maxCd: 24, ready: iCd <= 0 });
    if (sArr.some(function (u) { return u.type === 'step'; })) {
      var wCd = sArr.filter(function (u) { return u.type === 'step'; }).reduce(function (m, u) { return Math.max(m, u._wallCd || 0); }, 0);
      list.push({ cmd: 'wall', svg: Icons.iconSvg('wall'), label: '枪墙', desc: CMD_DESC.wall, cd: wCd, maxCd: 22, ready: wCd <= 0 });
    }
    if (sArr.some(function (u) { return u.type === 'bow' || u.type === 'art'; })) {
      var aCd = sArr.filter(function (u) { return u.type === 'bow' || u.type === 'art'; }).reduce(function (m, u) { return Math.max(m, u._archeryCd || 0); }, 0);
      list.push({ cmd: 'archery', svg: Icons.iconSvg('archery'), label: '火箭', desc: CMD_DESC.archery, cd: aCd, maxCd: 18, ready: aCd <= 0 });
    }
    if (sArr.some(function (u) { return u.type === 'cav'; })) {
      var vCd = sArr.filter(function (u) { return u.type === 'cav'; }).reduce(function (m, u) { return Math.max(m, u._vigorCd || 0); }, 0);
      list.push({ cmd: 'vigor', svg: Icons.iconSvg('vigor'), label: '养锐', desc: CMD_DESC.vigor, cd: vCd, maxCd: 24, ready: vCd <= 0 });
    }
    if (sArr.some(function (u) { return _E.eligibleDuel(u) && (_E.eligibleDuelTargets ? _E.eligibleDuelTargets(u, 3600).length > 0 : _E.foes(u.side).some(function (x) { return _E.eligibleDuel(x); })); })) {
      list.push({ cmd: 'duel', svg: Icons.iconSvg('duel'), label: '挑将', desc: CMD_DESC.duel, cd: 0, maxCd: 12, ready: true });
    }
    if (sArr.some(function (u) { return _E.inForest(u.x, u.y) && u.type !== 'art' && !u.emperor && !u.hidden; })) {
      list.push({ cmd: 'ambush', svg: Icons.iconSvg('ambush'), label: '埋伏', desc: CMD_DESC.ambush, cd: 0, maxCd: 1, ready: true });
    }
    return list;
  }

  function abilitiesHtml(list) {
    var Icons = root.TMBattleUI.Icons;
    return list.map(function (item) {
      var cdFrac = clamp((item.cd || 0) / (item.maxCd || 1), 0, 1);
      var cls = 'tw-sk-btn' + (item.primary ? ' primary' : '') + (item.cd > 0 ? ' cooling' : (item.ready ? ' ready' : ' disabled'));
      return '<button type="button" class="' + cls + '" data-radcmd="' + item.cmd + '" data-tip="' + Icons.escHtml(item.desc) + '" style="--cd:' + cdFrac.toFixed(3) + '" title="' + Icons.escHtml(item.label) + '">' +
        item.svg + (item.cd > 0 ? '<span class="tw-sk-cd">' + Math.ceil(item.cd) + '</span>' : '') + '</button>';
    }).join('');
  }

  function renderBottomLeft(force) {
    var sheet = $('twUnitSheet'), qSkills = $('twQuickSkills');
    if (!sheet) return;
    var Input = root.TMBattleUI.Input, Icons = root.TMBattleUI.Icons;
    var sel = _E.sel(), CFG = _E.CFG(), SKILL = _E.SKILL();

    var target = null, isEnemy = false;
    if (Input && Input.ui.inspectEnemyId) {
      var eu = _E.byId(Input.ui.inspectEnemyId);
      if (eu && eu.alive && !(eu.hidden && eu.side !== 'ming')) { target = eu; isEnemy = true; }
      else Input.ui.inspectEnemyId = null;
    }
    if (!target) {
      var mySel = [...sel].map(_E.byId).filter(function (u) { return u && u.alive && u.side === 'ming'; });
      if (mySel.length) {
        target = mySel.find(function (u) { return u.emperor; }) || mySel.find(function (u) { return u._hero; }) || mySel[0];
      }
    }

    var infoBtn = $('twInfoToggle');
    if (infoBtn) infoBtn.classList.toggle('on', !!(Input && Input.ui.sheetOpen && target));

    if (!target) {
      sheet.classList.add('collapsed');
      if (qSkills) qSkills.innerHTML = '';
      _lastDetailKey = 'none';
      return;
    }

    var wx = Icons.wuxingFor(target);
    sheet.style.setProperty('--wx', wx.color);
    sheet.style.setProperty('--wx-br', wx.bright);
    sheet.classList.toggle('enemy', isEnemy);
    sheet.classList.toggle('collapsed', !(Input && Input.ui.sheetOpen));

    var skId = _E.skillFor(target), skDef = SKILL[skId] || { cn: '战法', cd: 20, desc: '' };
    var morNum = Number.isFinite(target.mor) ? target.mor : 70;
    var key = [
      target.id, isEnemy ? 'E' : 'M', target.soldiers, Math.round(morNum), Math.round(target.sta || 0),
      target.ammo, target.state, target.stance, target.form || '', target._inMelee ? 1 : 0, target._charging ? 1 : 0,
      target._guard ? 1 : 0, target._skirmish ? 1 : 0, target._meleeMode ? 1 : 0, target._losBlocked ? 1 : 0,
      target._dueling || '', target._duelSeeking || '',
      Math.ceil(target._skillCd || 0), Math.ceil(target._inspireCd || 0), Math.ceil(target._wallCd || 0),
      Math.ceil(target._archeryCd || 0), Math.ceil(target._vigorCd || 0), _E.ctrlSel().length,
      (Input && Input.ui.sheetOpen) ? 1 : 0
    ].join('|');

    if (!force && key === _lastDetailKey) return;
    _lastDetailKey = key;

    var abList = buildAbilitiesList(target, isEnemy);
    if (qSkills) qSkills.innerHTML = abilitiesHtml(abList.slice(0, 4));

    if (!(Input && Input.ui.sheetOpen)) return;

    var cs = _E.cstats(target);
    var ranged = target.type === 'bow' || target.type === 'art' || (target.sub === 'horse');
    var posture = target.state === 'rout' ? '溃乱' : target._dueling ? '阵前斗将' : target._duelSeeking ? '出列赴战'
      : target._losBlocked ? '射界受阻' : (ranged && target.ammo <= 0) ? '弹矢耗尽'
      : target._charging ? '突击' : target._inMelee ? '鏖战'
      : (ranged && !target._meleeMode && (target._fcd || 0) > 0.05) ? '齐射'
      : (target.stance === 'hold' && (target.sub === 'sword' || target.type === 'guard')) ? '盾墙'
      : target.stance === 'hold' ? '坚守' : target.stance === 'square' ? '方阵' : target.stance === 'loose' ? '散阵'
      : (target.form === 'column' && target.type === 'cav') ? '锋矢'
      : (target.order === 'move' ? (target._syncSpd > 0 ? '锁阵齐步' : '行军') : '待令');
    var modeBadges = [];
    if (!isEnemy) {
      if (target._guard) modeBadges.push('固守');
      if (ranged && target._skirmish && target.type !== 'art') modeBadges.push('回避');
      if (ranged && target._meleeMode) modeBadges.push('近战态');
    }
    var canChallengeEnemy = isEnemy && _E.eligibleDuel(target) && _E.fighting('ming').some(function (h) { return _E.eligibleDuel(h); });
    var staVal = Math.round(target.sta != null ? target.sta : 100);
    var staTxt = staVal > 80 ? '生力' : staVal > 55 ? '微乏' : staVal > 32 ? '疲乏' : staVal > 14 ? '力倦' : '力竭';
    var morCol = target.mor > 55 ? '#68c882' : (target.mor > CFG.shakenAt ? '#e3b854' : '#e04f3d');
    var traits = unitRoleTraits(target);
    var factors = computeMoraleFactors(target);
    var terrName = (TERR_INFO[_E.terrainAt(target.x, target.y)] || ['平地'])[0];
    var rankNum = clamp(Math.floor((target.vet || 15) / 10) + 1, 1, 10);

    // 若此阵列归属某位具名主将，顺带展示主将真立绘小徽章
    var cmdUnit = (!target._hero && !target.emperor && target.commander) ? _E.byId(target.commander) : null;
    var g = (cmdUnit && cmdUnit.gen) || target.gen || target.commandGen || {};

    var statRows = [
      { lab: '士气', val: Math.round(morNum), pct: clamp(morNum, 0, 100), col: morCol },
      { lab: '体力 · ' + staTxt, val: staVal, pct: clamp(staVal, 0, 100), col: '#5c9ad0' },
      { lab: '近战攻击', val: Math.round(cs.atk), pct: clamp(cs.atk / 75 * 100, 5, 100), col: '#e2c47c' },
      { lab: '近战闪避', val: Math.round(cs.eva * 100) + '%', pct: clamp(cs.eva * 100 / 62 * 100, 5, 100), col: '#7ec492' },
      { lab: '护甲强度', val: Math.round(cs.armour * 100), pct: clamp(cs.armour * 100 / 70 * 100, 4, 100), col: '#b4c0ce' },
      { lab: '冲锋加成', val: Math.round(cs.chg), pct: clamp(cs.chg / 80 * 100, 5, 100), col: '#e8825a' },
      { lab: '破甲杀伤', val: Math.round(cs.ap), pct: clamp(cs.ap / 18 * 100, 5, 100), col: '#d8a64e' },
      { lab: '移动速度', val: Math.round(_E.unitSpd(target)), pct: clamp(_E.unitSpd(target) / 760 * 100, 8, 100), col: '#84b8e2' }
    ];

    sheet.innerHTML =
      '<div class="tw-sh-hd">' +
        '<div class="tw-sh-thumb" data-uid="' + target.id + '" title="点击飞镜头至此阵列">' + Icons.portraitMarkup(target, target._hero || target.emperor ? 'portrait' : 'card') + '</div>' +
        '<div class="tw-sh-id">' +
          '<div class="tw-sh-role">' + Icons.escHtml(_E.subName(target) + ' · ' + target.quality + ' · ' + wx.cn) + '</div>' +
          '<div class="tw-sh-name">' + Icons.escHtml(target.name) + '</div>' +
          '<div class="tw-sh-meta"><span class="tw-sh-rank" style="background:' + wx.color + '">' + rankNum + '</span>' +
            '<b>' + target.soldiers + '/' + target.soldiers0 + '</b>' +
            (ranged ? '<span class="tw-sh-ammo">矢 ' + target.ammo + '</span>' : '') +
            '<span class="tw-sh-posture">' + (isEnemy ? '敌阵 · ' + posture : posture + (modeBadges.length ? ' · ' + modeBadges.join('/') : '')) + '</span></div>' +
        '</div>' +
      '</div>' +
      (canChallengeEnemy ? '<button type="button" class="tw-sh-duel-btn" data-challenge-foe="' + target.id + '">⚔ 遣将向「' + Icons.escHtml(target.gen ? target.gen.n : target.name) + '」下战书单挑</button>' : '') +
      '<div class="tw-sh-traits">' + traits.map(function (t) {
        return '<div class="tw-trait ' + t.cls + '"><i></i><span>' + Icons.escHtml(t.txt) + '</span></div>';
      }).join('') + '</div>' +
      (abList.length ? '<div class="tw-sh-skills" id="twSheetSkills">' + abilitiesHtml(abList) + '</div>' : '') +
      '<div class="tw-sh-stats">' + statRows.map(function (st) {
        return '<div class="tw-st-item"><div class="tw-st-top"><span>' + st.lab + '</span><b>' + st.val + '</b></div>' +
          '<div class="tw-st-bar"><i style="width:' + st.pct.toFixed(0) + '%;background:' + st.col + '"></i></div></div>';
      }).join('') + '</div>' +
      '<div class="tw-morale-box"><div class="tw-morale-hd"><span>士气构成 · ' + terrName + '</span><span>战法「' + Icons.escHtml(skDef.cn) + '」</span></div>' +
        '<div class="tw-morale-list">' + factors.map(function (f) {
          return '<span class="tw-mf ' + f.cls + '">' + f.label + ' ' + f.val + '</span>';
        }).join('') + '</div></div>' +
      '<div class="tw-sh-gen">' +
        (cmdUnit ? '<div class="tw-sh-gen-face">' + Icons.portraitMarkup(cmdUnit, 'portrait') + '</div>' : '') +
        '<span class="tw-sh-gen-txt">主将：<b>' + Icons.escHtml(g.n || '偏将') + '</b>（勇' + (g.valor != null ? g.valor : '-') + ' · 军' + (g.mil != null ? g.mil : '-') + ' · 智' + (g.int != null ? g.int : '-') + '）</span>' +
        '<span class="tw-sh-key">I 键收折</span></div>';
  }

  // ==================== ③ 底部：全战三国真实比例双排部曲牌列（1:2.5 高主将牌 + 2:3 竖兵牌） ====================
  function groupRetinues() {
    var alive = _E.units().filter(function (u) { return u.alive && u.side === 'ming'; });
    var pods = [];
    var used = new Set();

    // 1. 御营尊位（天子高主将牌 + 麾下亲军）
    var emp = alive.filter(function (u) { return u.emperor; });
    if (emp.length) {
      var empSubs = alive.filter(function (u) { return !u.emperor && u.commander && emp.some(function (e) { return e.id === u.commander; }); });
      emp.forEach(function (u) { used.add(u.id); });
      empSubs.forEach(function (u) { used.add(u.id); });
      pods.push({ id: emp[0].id, title: '中军御驾', isEmp: true, wxKey: 'earth', leader: emp[0], troops: empSubs });
    }

    // 2. 筛选主将部曲：若主将数 <= 6（真实主游戏常规 1~4 军），每人独立部曲仓；若如内置历史大战有 20+ 偏将，精选前 4 大主将领衔部曲，其余紧凑整编入 2 排竖牌避免浪费半屏空白！
    var heroes = alive.filter(function (u) { return u._hero && !used.has(u.id); });
    heroes.sort(function (a, b) {
      var ca = alive.filter(function (t) { return !t._hero && t.commander === a.id; }).length;
      var cb = alive.filter(function (t) { return !t._hero && t.commander === b.id; }).length;
      return (Number(!!b._marshal) - Number(!!a._marshal)) ||
             ((cb >= 2 ? 1 : 0) - (ca >= 2 ? 1 : 0)) ||
             (((b.gen ? b.gen.mil : 0) + (b.gen ? b.gen.valor : 0)) - ((a.gen ? a.gen.mil : 0) + (a.gen ? a.gen.valor : 0)));
    });

    var leadHeroes = heroes.length <= 6 ? heroes : heroes.slice(0, 4);
    leadHeroes.forEach(function (h) {
      used.add(h.id);
      var subs = alive.filter(function (u) { return !used.has(u.id) && !u._hero && u.commander === h.id; });
      subs.forEach(function (u) { used.add(u.id); });
      var gn = (h.gen && h.gen.n) || h.name;
      pods.push({ id: h.id, title: gn + '部', isEmp: false, wxKey: root.TMBattleUI.Icons.wuxingFor(h).key, leader: h, troops: subs });
    });

    // 若内置大战每将只有 1 阵导致前 4 部曲太稀疏，把余下无领衔部曲的普通步骑弓炮按兵种均分进前 4 部曲或归入诸营（保持紧凑的 2 排满格全战三国布局！）
    var remainingTroops = alive.filter(function (u) { return !used.has(u.id) && !u._hero; });
    var remainingHeroes = alive.filter(function (u) { return !used.has(u.id) && u._hero; });

    remainingTroops.sort(function (a, b) {
      var ord = { guard: 0, step: 1, bow: 2, art: 3, cav: 4 };
      return (ord[a.type] || 5) - (ord[b.type] || 5);
    });

    if (leadHeroes.length > 0 && remainingTroops.length > 0) {
      // 给未满 6 阵的部曲自动配齐到 6 阵（全战三国每将标配 6 部曲 = 2 排 × 3 列！）
      for (var p = 0; p < pods.length && remainingTroops.length; p++) {
        if (pods[p].isEmp) continue;
        while (pods[p].troops.length < 6 && remainingTroops.length) {
          var nextT = remainingTroops.shift();
          used.add(nextT.id);
          pods[p].troops.push(nextT);
        }
      }
    }

    if (remainingTroops.length) {
      remainingTroops.forEach(function (u) { used.add(u.id); });
      pods.push({ id: 'rest_troops', title: '诸营部曲', isEmp: false, wxKey: 'wood', leader: null, troops: remainingTroops });
    }
    if (remainingHeroes.length) {
      remainingHeroes.forEach(function (u) { used.add(u.id); });
      pods.push({ id: 'rest_heroes', title: '诸营将佐', isEmp: false, wxKey: 'earth', leader: null, troops: remainingHeroes });
    }
    return pods;
  }

  function renderTroopCardHtml(u, podId) {
    var Icons = root.TMBattleUI.Icons;
    var wx = Icons.wuxingFor(u);
    var ranged = u.type === 'bow' || u.type === 'art' || u.sub === 'horse';
    var rankNum = clamp(Math.floor((u.vet || 15) / 10) + 1, 1, 10);
    var isHeroMini = !!(u._hero || u.emperor);
    return '<div class="tw-card' + (isHeroMini ? ' subhero' : '') + '" data-id="' + u.id + '" data-ret="' + podId + '" style="--wx:' + wx.color + ';--wx-br:' + wx.bright + '" title="' + Icons.escHtml(u.name + ' · ' + _E.subName(u) + '（双击飞镜头）') + '">' +
      '<div class="tw-c-art">' + Icons.portraitMarkup(u, isHeroMini ? 'portrait' : 'card') + '</div>' +
      '<div class="tw-c-bars"><i class="tw-c-hp"></i><i class="tw-c-mor"></i>' + (ranged ? '<i class="tw-c-am"></i>' : '') + '</div>' +
      '<span class="tw-c-grp"></span>' +
      '<span class="tw-c-state"></span>' +
      '<div class="tw-c-foot">' +
        '<span class="tw-c-rank" style="background:' + wx.color + '">' + rankNum + '</span>' +
        '<span class="tw-c-cnt">' + u.soldiers + '</span>' +
      '</div>' +
      '<div class="tw-c-hovername">' + Icons.escHtml(u.name) + '</div>' +
    '</div>';
  }

  function renderGeneralCardHtml(u, podId) {
    var Icons = root.TMBattleUI.Icons;
    var wx = Icons.wuxingFor(u);
    var gn = u.emperor ? ((u.gen && u.gen.n) || '御驾') : ((u.gen && u.gen.n) || u.name);
    return '<div class="tw-card tw-gen-card' + (u.emperor ? ' emp' : '') + '" data-id="' + u.id + '" data-ret="' + podId + '" style="--wx:' + wx.color + ';--wx-br:' + wx.bright + '" title="' + Icons.escHtml(gn + ' · ' + u.name + '（双击飞镜头）') + '">' +
      '<div class="tw-c-art">' + Icons.portraitMarkup(u, 'portrait') + '</div>' +
      '<div class="tw-c-bars"><i class="tw-c-hp"></i><i class="tw-c-mor"></i></div>' +
      '<span class="tw-c-grp"></span>' +
      '<span class="tw-c-state"></span>' +
      '<div class="tw-g-foot">' +
        '<span class="tw-g-dots"><i class="tw-g-dot on"></i><i class="tw-g-dot"></i></span>' +
        '<span class="tw-c-cnt">' + u.soldiers + '</span>' +
      '</div>' +
      '<div class="tw-g-name">' + Icons.escHtml(gn) + '</div>' +
    '</div>';
  }

  function buildRoster() {
    var dock = $('twRosterDock');
    if (!dock) return;
    var Icons = root.TMBattleUI.Icons;
    var pods = groupRetinues();
    var totalCards = pods.reduce(function (s, p) { return s + (p.leader ? 1 : 0) + p.troops.length; }, 0);
    dock.classList.toggle('compact', totalCards > 18 && totalCards <= 28);
    dock.classList.toggle('ultra', totalCards > 28);

    dock.innerHTML = pods.map(function (pod) {
      var pWx = Icons.WUXING[pod.wxKey] || Icons.WUXING.earth;
      var genHtml = pod.leader ? renderGeneralCardHtml(pod.leader, pod.id) : '';
      var troopsHtml = pod.troops.length
        ? '<div class="tw-troop-grid">' + pod.troops.map(function (u) { return renderTroopCardHtml(u, pod.id); }).join('') + '</div>'
        : '';
      return '<div class="tw-retinue' + (pod.isEmp ? ' emp' : '') + '" data-ret="' + pod.id + '" style="--wx:' + pWx.color + '">' +
        '<div class="tw-ret-cap"><span class="tw-ret-title">' + Icons.escHtml(pod.title) + '</span></div>' +
        '<div class="tw-ret-body">' + genHtml + troopsHtml + '</div>' +
      '</div>';
    }).join('');

    _cardRefs = [...dock.querySelectorAll('.tw-card')].map(function (el) {
      return {
        el: el,
        id: el.dataset.id,
        u: _E.byId(el.dataset.id),
        cnt: el.querySelector('.tw-c-cnt'),
        grp: el.querySelector('.tw-c-grp'),
        st: el.querySelector('.tw-c-state'),
        hp: el.querySelector('.tw-c-hp'),
        mor: el.querySelector('.tw-c-mor'),
        am: el.querySelector('.tw-c-am'),
        dot: el.querySelector('.tw-g-dot')
      };
    });
  }

  function paintRoster() {
    var sel = _E.sel(), state = _E.state(), CFG = _E.CFG(), Icons = root.TMBattleUI.Icons;
    var grpOf = {};
    if (state.groups) {
      for (var n = 1; n <= 6; n++) {
        var g = state.groups[n];
        if (g) for (var k = 0; k < g.length; k++) grpOf[g[k]] = n;
      }
    }
    for (var i = 0; i < _cardRefs.length; i++) {
      var c = _cardRefs[i], u = c.u;
      if (!u || !u.alive) { _E.battleWriteStyle(c.el, 'display', 'none'); continue; }
      c.el.classList.toggle('sel', sel.has(u.id));
      c.el.classList.toggle('rout', u.state === 'rout');
      c.el.classList.toggle('balk', !!u._balk);
      c.el.classList.toggle('melee', !!u._inMelee && u.state !== 'rout');
      c.el.classList.toggle('shaken', u.state === 'shaken' && !u._inMelee);

      var hr = clamp(u.soldiers / (u.soldiers0 || 1), 0, 1);
      _E.battleWriteStyle(c.hp, 'width', (hr * 100).toFixed(1) + '%');
      _E.battleWriteStyle(c.hp, 'background', hr > 0.6 ? '#54c46e' : hr > 0.3 ? '#e2b246' : '#dc4836');
      _E.battleWriteStyle(c.mor, 'width', clamp(u.mor, 0, 100).toFixed(1) + '%');
      _E.battleWriteStyle(c.mor, 'background', u.mor > 55 ? '#ece2cc' : u.mor > CFG.shakenAt ? '#e8bc52' : '#e6543f');
      _E.battleWriteText(c.cnt, u.soldiers);

      if (c.dot) c.dot.classList.toggle('on', _E.skillReady(u));

      var gn = grpOf[u.id];
      c.grp.classList.toggle('show', !!gn);
      if (gn) _E.battleWriteText(c.grp, gn);

      var stIcon = u.state === 'rout' ? 'rout' : u._inMelee ? 'duel' : u._charging ? 'charge' : u.hidden ? 'ambush' : (u.stance === 'square' || u._wallUntil > state.time) ? 'hold' : '';
      c.st.classList.toggle('show', !!stIcon);
      if (stIcon) _E.battleWriteHTML(c.st, Icons.iconSvg(stIcon));

      if (c.am) {
        var ar = clamp((u.ammo || 0) / (u.type === 'art' ? 14 : 24), 0, 1);
        _E.battleWriteStyle(c.am, 'width', (ar * 100).toFixed(0) + '%');
        _E.battleWriteStyle(c.am, 'background', ar > 0 ? '#64b2e8' : '#b83222');
      }
    }
  }

  function syncRoster() {
    var units = _E.units();
    var sig = '';
    for (var i = 0; i < units.length; i++) {
      if (units[i].alive && units[i].side === 'ming') sig += units[i].id + ':' + (units[i].commander || '') + ',';
    }
    if (sig !== _rosterSig) {
      _rosterSig = sig;
      buildRoster();
    }
    paintRoster();
  }

  function renderGroups() {
    var box = $('grpchips');
    if (!box) return;
    var state = _E.state(), Input = root.TMBattleUI.Input, Icons = root.TMBattleUI.Icons;
    state.groups = state.groups || {};
    state.groupLock = state.groupLock || {};
    var html = '';
    for (var n = 1; n <= 6; n++) {
      var list = (state.groups[n] || []).filter(function (id) { var u = _E.byId(id); return u && u.alive; });
      var has = list.length > 0;
      var locked = has && !!state.groupLock[n];
      var active = Input && Input.ui.activeGroup === n;
      html += '<button type="button" class="tw-gchip' + (has ? ' has' : '') + (locked ? ' locked' : '') + (active ? ' active' : '') + '" data-grp="' + n + '" title="点击选 ' + n + ' 队 · 双击飞镜 · Ctrl+' + n + ' 编组 · 右键锁阵">' +
        '<span>' + n + '</span>' + (locked ? Icons.iconSvg('lock') : '') + '</button>';
    }
    html += '<button type="button" class="tw-gchip" id="twLockGroupBtn" title="G 编组 / Ctrl+G 锁定阵形">' + Icons.iconSvg('lock') + '</button>';
    box.innerHTML = html;
  }

  function updateCmdStrip() {
    var arr = _E.ctrlSel();
    var sel1 = arr.length > 0;
    var hasRanged = arr.some(function (u) { return u.type === 'bow' || u.type === 'art' || u.sub === 'horse'; });
    var hasSkirmisher = arr.some(function (u) { return (u.type === 'bow' || u.sub === 'horse') && u.type !== 'art'; });
    var hasNonArt = arr.some(function (u) { return u.type !== 'art'; });
    var canSq = arr.some(function (u) { return u.type === 'step' || u.type === 'guard'; });
    var canLo = arr.some(function (u) { return u.type !== 'art' && u.type !== 'cav'; });

    var vis = {
      charge: sel1, hold: sel1, halt: sel1, retreat: sel1, all: true,
      square: canSq, loose: canLo, wide: hasNonArt, column: hasNonArt,
      guard: sel1, skirmish: hasSkirmisher, meleemode: hasRanged,
      firewill: hasRanged, prio: hasRanged
    };
    var strip = $('twCmdStrip');
    if (!strip) return;
    strip.querySelectorAll('.tw-cbtn[data-cmd]').forEach(function (b) {
      var cmd = b.dataset.cmd;
      _E.battleWriteStyle(b, 'display', vis[cmd] ? '' : 'none');
      if (cmd === 'charge') b.classList.toggle('on', sel1 && arr.every(function (u) { return u.stance === 'charge'; }));
      if (cmd === 'hold') b.classList.toggle('on', sel1 && arr.every(function (u) { return u.stance === 'hold'; }));
      if (cmd === 'square') b.classList.toggle('on', canSq && arr.every(function (u) { return u.stance === 'square'; }));
      if (cmd === 'loose') b.classList.toggle('on', canLo && arr.every(function (u) { return u.stance === 'loose'; }));
      if (cmd === 'wide') b.classList.toggle('on', hasNonArt && arr.every(function (u) { return u.form === 'wide'; }));
      if (cmd === 'column') b.classList.toggle('on', hasNonArt && arr.every(function (u) { return u.form === 'column'; }));
      if (cmd === 'guard') b.classList.toggle('on', sel1 && arr.every(function (u) { return !!u._guard; }));
      if (cmd === 'skirmish' && hasSkirmisher) {
        var sks = arr.filter(function (u) { return (u.type === 'bow' || u.sub === 'horse') && u.type !== 'art'; });
        b.classList.toggle('on', sks.length > 0 && sks.every(function (u) { return !!u._skirmish; }));
      }
      if (cmd === 'meleemode' && hasRanged) {
        var ms = arr.filter(function (u) { return u.type === 'bow' || u.type === 'art' || u.sub === 'horse'; });
        b.classList.toggle('on', ms.length > 0 && ms.every(function (u) { return !!u._meleeMode; }));
      }
      if (cmd === 'firewill' && hasRanged) {
        var r = arr.filter(function (u) { return u.type === 'bow' || u.type === 'art' || u.sub === 'horse'; });
        var hold = r.length && r.every(function (u) { return u._holdFire; });
        b.classList.toggle('on', hold);
        var ico = b.querySelector('[data-tw-ico]');
        if (ico) _E.battleWriteHTML(ico, root.TMBattleUI.Icons.iconSvg(hold ? 'firewillHold' : 'firewill'));
        var sp = b.querySelector('.tw-cbtn-lab');
        if (sp) _E.battleWriteText(sp, hold ? '止' : '');
      }
      if (cmd === 'prio' && hasRanged) {
        var r2 = arr.filter(function (u) { return u.type === 'bow' || u.type === 'art' || u.sub === 'horse'; });
        var pLab = { near: '近', weak: '弱', shoot: '远', lord: '将' }[(r2[0] && r2[0]._prio) || 'near'];
        var sp2 = b.querySelector('.tw-cbtn-lab');
        if (sp2) _E.battleWriteText(sp2, pLab);
      }
    });
  }

  function executeCommand(cmd) {
    var sel = _E.sel(), state = _E.state(), CFG = _E.CFG(), SKILL = _E.SKILL();
    if (cmd === 'all') {
      sel.clear();
      _E.fighting('ming').forEach(function (u) { if (!u._balk) sel.add(u.id); });
      _E.refreshPanel();
      return;
    }
    var arr = _E.ctrlSel();
    if (!arr.length) { _E.setHint('请先框选或点选己方阵列。'); return; }

    if (cmd === 'guard') {
      var ng = !arr.every(function (u) { return !!u._guard; });
      arr.forEach(function (u) { u._guard = ng; });
      _E.setHint(ng ? '<b>固守阵线开启（J）</b>：稳守阵位，绝不追击溃敌。' : '<b>固守阵线关闭</b>：可自由追击破阵。');
      renderBottomLeft(true); updateHUD();
      return;
    }
    if (cmd === 'skirmish') {
      var skArr = arr.filter(function (u) { return (u.type === 'bow' || u.sub === 'horse') && u.type !== 'art'; });
      if (!skArr.length) return;
      var ns = !skArr.every(function (u) { return !!u._skirmish; });
      skArr.forEach(function (u) { u._skirmish = ns; });
      _E.setHint(ns ? '<b>回避游射开启（X）</b>：遇敌逼近自动后撤拉开距离。' : '<b>回避游射关闭</b>：原地坚守射击，不再自动后退。');
      renderBottomLeft(true); updateHUD();
      return;
    }
    if (cmd === 'meleemode') {
      var mmArr = arr.filter(function (u) { return u.type === 'bow' || u.type === 'art' || u.sub === 'horse'; });
      if (!mmArr.length) return;
      var nm = !mmArr.every(function (u) { return !!u._meleeMode; });
      mmArr.forEach(function (u) { u._meleeMode = nm; });
      _E.setHint(nm ? '<b>近战模式开启（M）</b>：右键攻敌将改用白刃冲阵！' : '<b>远程射击模式恢复</b>：右键攻敌优先射程内齐射。');
      renderBottomLeft(true); updateHUD();
      return;
    }
    if (cmd === 'firewill') {
      var r = arr.filter(function (u) { return u.type === 'bow' || u.type === 'art' || u.sub === 'horse'; });
      if (!r.length) return;
      var nv = !r.every(function (u) { return u._holdFire; });
      r.forEach(function (u) { u._holdFire = nv; });
      _E.setHint(nv ? '<b>止射</b>：保存矢弹，仅手动指敌时开火。' : '<b>自由射</b>：入射程即齐射。');
      updateHUD();
      return;
    }
    if (cmd === 'prio') {
      var r2 = arr.filter(function (u) { return u.type === 'bow' || u.type === 'art' || u.sub === 'horse'; });
      if (!r2.length) return;
      var seq = ['near', 'weak', 'shoot', 'lord'];
      var lab = { near: '就近', weak: '残弱乱阵', shoot: '敌远程', lord: '敌主将御营' };
      var nv2 = seq[(seq.indexOf(r2[0]._prio || 'near') + 1) % seq.length];
      r2.forEach(function (u) { u._prio = nv2; });
      _E.setHint('弓炮择敌优先：<b>' + lab[nv2] + '</b>。');
      updateHUD();
      return;
    }

    var WORLD = _E.WORLD();
    arr.forEach(function (u) {
      if (cmd === 'hold') { u.stance = 'hold'; u.order = 'hold'; u.target = null; u.tx = u.x; u.ty = u.y; u._waypoints = []; }
      else if (cmd === 'charge') { u.stance = u.stance === 'charge' ? 'line' : 'charge'; }
      else if (cmd === 'retreat') {
        if (u._dueling) {
          var opp = _E.byId(u._dueling);
          if (opp) { opp._dueling = null; opp._duelCd = CFG.duelCd; opp.mor = clamp(opp.mor + 12, 0, 100); }
          u._dueling = null; u._duelCd = CFG.duelCd + 8; u.mor = clamp(u.mor - 18, 0, 100);
        }
        u._duelSeeking = null; u._syncSpd = 0;
        u.order = 'move'; u.target = null; u.stance = 'line'; u.tx = u.x; u.ty = WORLD.h - 40; u._waypoints = [];
      }
      else if (cmd === 'halt') { u._duelSeeking = null; u._syncSpd = 0; u.order = null; u.target = null; u.tx = u.x; u.ty = u.y; u._charging = false; u._waypoints = []; }
      else if (cmd === 'ambush') { if (_E.inForest(u.x, u.y) && u.type !== 'art' && !u.emperor) { u.hidden = true; u.order = 'hold'; u.stance = 'hold'; u.tx = u.x; u.ty = u.y; } }
      else if (cmd === 'inspire') { _E.inspire(u); }
      else if (cmd === 'archery') { if ((u.type === 'bow' || u.type === 'art') && (u._archeryCd || 0) <= 0) { u._fireUntil = state.time + 6; u._archeryCd = 18; } }
      else if (cmd === 'duel') {
        if (_E.eligibleDuel(u) && _E.requestDuel) {
          var dr = _E.requestDuel(u);
          if (dr && dr.ok) _E.setHint(dr.accepted ? '<b>⚔ 敌将应战！</b>双将出列奔赴阵前单挑！' : '<b>敌将闭营拒战</b>：敌军士气微挫。');
          else if (dr && dr.reason) _E.setHint('单挑受阻：' + dr.reason);
        }
      }
      else if (cmd === 'wall') { if (u.type === 'step' && (u._wallCd || 0) <= 0) { u._wallUntil = state.time + 10; u._wallCd = 22; u.stance = 'hold'; u.order = 'hold'; u.tx = u.x; u.ty = u.y; } }
      else if (cmd === 'vigor') { if (u.type === 'cav' && (u._vigorCd || 0) <= 0) { u.sta = 100; u._chargedOn = null; u._vigorUntil = state.time + 5; u._vigorCd = 24; _E.spawnFx('inspire', u.x, u.y); } }
      else if (cmd === 'square') { if (u.type === 'step' || u.type === 'guard') { u.stance = u.stance === 'square' ? 'line' : 'square'; if (u.stance === 'square') { u.order = 'hold'; u.target = null; u.tx = u.x; u.ty = u.y; u._charging = false; } } }
      else if (cmd === 'loose') { if (u.type !== 'art' && u.type !== 'cav') u.stance = u.stance === 'loose' ? 'line' : 'loose'; }
      else if (cmd === 'wide') { if (u.type !== 'art') u.form = u.form === 'wide' ? null : 'wide'; }
      else if (cmd === 'column') { if (u.type !== 'art') u.form = u.form === 'column' ? null : 'column'; }
      else if (cmd === 'skill') { _E.fireSkill(u); }
    });

    if (cmd === 'skill') {
      var u0 = arr[0];
      _E.setHint(u0 ? '<b>战法 · ' + SKILL[_E.skillFor(u0)].cn + '</b>：' + SKILL[_E.skillFor(u0)].desc : '');
    } else if (CMD_DESC[cmd]) {
      _E.setHint(CMD_DESC[cmd].split('·')[0]);
    }
    renderBottomLeft(true);
    updateHUD();
  }

  function refreshPanel() {
    var sel = _E.sel(), state = _E.state();
    var arr = [...sel].map(_E.byId).filter(function (u) { return u && u.alive && u.side === 'ming'; });
    syncRoster();
    var sum = $('selsum');
    if (sum) {
      if (arr.length) {
        var troops = arr.reduce(function (s, u) { return s + u.soldiers; }, 0);
        var avgM = Math.round(arr.reduce(function (s, u) { return s + u.mor; }, 0) / arr.length);
        _E.battleWriteHTML(sum, '已选 <b>' + arr.length + '</b> 阵 · <b>' + troops + '</b> 众 · 士气 <b>' + avgM + '</b>');
      } else {
        _E.battleWriteHTML(sum, state.phase === 'deploy' ? '布阵 · 框选右键拖线列阵' : '按住 Space 观全军态势');
      }
    }
    renderBottomLeft(true);
    updateCmdStrip();
  }

  function updateHUD() {
    updateTopBar();
    updateCmdStrip();
    syncRoster();
    renderBottomLeft(false);
  }

  function wireDom() {
    var Input = root.TMBattleUI.Input;
    var tip = $('tip');

    var dock = $('twRosterDock');
    if (dock && !dock._twWired) {
      dock._twWired = true;
      dock.addEventListener('click', function (e) {
        var card = e.target.closest('.tw-card');
        if (!card) return;
        var u = _E.byId(card.dataset.id);
        if (!u || !u.alive || u.state === 'rout' || u._balk) {
          if (u && u._balk) _E.setHint('此阵<b>心疑按兵</b>，暂不听令。');
          return;
        }
        var sel = _E.sel();
        Input.ui.inspectEnemyId = null;
        Input.ui.activeGroup = null;
        if (e.shiftKey || e.ctrlKey) {
          sel.has(u.id) ? sel.delete(u.id) : sel.add(u.id);
        } else {
          sel.clear();
          sel.add(u.id);
        }
        refreshPanel();
      });
      dock.addEventListener('dblclick', function (e) {
        var card = e.target.closest('.tw-card');
        if (!card) return;
        var u = _E.byId(card.dataset.id);
        if (u && u.alive) Input.flyTo(u.x, u.y);
      });
      dock.addEventListener('mouseover', function (e) {
        var card = e.target.closest('.tw-card');
        if (!card) return;
        var u = _E.byId(card.dataset.id);
        if (u && u.alive) {
          _E.state().hover = u;
          if (u._hero || u.emperor) {
            Input.ui.hoverRetinueId = u.id;
            var pod = card.closest('.tw-retinue');
            if (pod) pod.classList.add('hi');
          }
        }
      });
      dock.addEventListener('mouseout', function (e) {
        var card = e.target.closest('.tw-card');
        if (!card) return;
        if (_E.state().hover && _E.state().hover.id === card.dataset.id) _E.state().hover = null;
        if (Input.ui.hoverRetinueId === card.dataset.id) Input.ui.hoverRetinueId = null;
        var pod = card.closest('.tw-retinue');
        if (pod) pod.classList.remove('hi');
      });
      dock.addEventListener('wheel', function (e) {
        if (dock.scrollWidth > dock.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          e.preventDefault();
          dock.scrollLeft += e.deltaY * 1.15;
        }
      }, { passive: false });
    }

    var strip = $('twCmdStrip');
    if (strip && !strip._twWired) {
      strip._twWired = true;
      strip.addEventListener('click', function (e) {
        if (e.target.closest('#twInfoToggle')) { Input.toggleSheet(); return; }
        var b = e.target.closest('.tw-cbtn[data-cmd]');
        if (b) executeCommand(b.dataset.cmd);
      });
      strip.addEventListener('mousemove', function (e) {
        var b = e.target.closest('.tw-cbtn[data-cmd]');
        var d = b && CMD_DESC[b.dataset.cmd];
        if (!d || !tip) { if (tip) tip.style.display = 'none'; return; }
        tip.innerHTML = d; tip.style.display = 'block';
        positionTip(tip, e.clientX, e.clientY - 70);
      });
      strip.addEventListener('mouseleave', function () { if (tip) tip.style.display = 'none'; });
    }

    // 详卡内与快捷战法按钮统一托管点击与悬停提示
    function wireSkillContainer(el) {
      if (!el || el._twWired) return;
      el._twWired = true;
      el.addEventListener('click', function (e) {
        var thumb = e.target.closest('.tw-sh-thumb[data-uid]');
        if (thumb) {
          var u = _E.byId(thumb.dataset.uid);
          if (u && u.alive) Input.flyTo(u.x, u.y);
          return;
        }
        var chBtn = e.target.closest('.tw-sh-duel-btn[data-challenge-foe]');
        if (chBtn && _E.requestDuel) {
          var foe = _E.byId(chBtn.dataset.challengeFoe);
          var mySelHero = _E.ctrlSel().find(function (h) { return _E.eligibleDuel(h); });
          var myHero = mySelHero || _E.fighting('ming').filter(function (h) { return _E.eligibleDuel(h); }).sort(function (a, b) { return _E.dist(a, foe) - _E.dist(b, foe); })[0];
          if (myHero && foe) {
            var res = _E.requestDuel(myHero, foe);
            _E.setHint(res.ok ? (res.accepted ? '<b>⚔ ' + foe.gen.n + ' 应战！</b>' + myHero.gen.n + ' 出阵斗将！' : '<b>' + foe.gen.n + ' 拒战</b>：敌军士气微挫。') : res.reason);
            renderBottomLeft(true); updateHUD();
          }
          return;
        }
        var b = e.target.closest('.tw-sk-btn[data-radcmd]');
        if (b && !b.classList.contains('disabled')) executeCommand(b.dataset.radcmd);
      });
      el.addEventListener('mousemove', function (e) {
        var b = e.target.closest('.tw-sk-btn[data-tip]');
        if (!b || !tip) { if (tip) tip.style.display = 'none'; return; }
        tip.innerHTML = b.dataset.tip; tip.style.display = 'block';
        positionTip(tip, e.clientX, e.clientY - 70);
      });
      el.addEventListener('mouseleave', function () { if (tip) tip.style.display = 'none'; });
    }
    wireSkillContainer($('twUnitSheet'));
    wireSkillContainer($('twQuickSkills'));

    var gchips = $('grpchips');
    if (gchips && !gchips._twWired) {
      gchips._twWired = true;
      gchips.addEventListener('click', function (e) {
        if (e.target.closest('#twLockGroupBtn')) { Input.quickGroup(true); return; }
        var b = e.target.closest('.tw-gchip[data-grp]');
        if (!b) return;
        var n = +b.dataset.grp;
        if (e.ctrlKey || e.metaKey) Input.assignGroup(n, e.shiftKey);
        else Input.selectGroup(n);
      });
      gchips.addEventListener('contextmenu', function (e) {
        var b = e.target.closest('.tw-gchip[data-grp]');
        if (!b) return;
        e.preventDefault();
        Input.toggleGroupLock(+b.dataset.grp);
      });
    }

    var depBar = $('twDeployBar');
    if (depBar && !depBar._twWired) {
      depBar._twWired = true;
      depBar.addEventListener('click', function (e) {
        var p = e.target.closest('.tw-preset-btn[data-preset]');
        if (p) { Input.applyDeployPreset(p.dataset.preset); return; }
        if (e.target.closest('#twDeployStart')) {
          var bp = $('btnPlay');
          if (bp) bp.click();
        }
      });
    }

    var ob = $('objbar');
    if (ob && !ob._twWired) {
      ob._twWired = true;
      ob.addEventListener('click', function (e) {
        var c = e.target.closest('.tw-obj-chip[data-ox]');
        if (c) Input.flyTo(+c.dataset.ox, +c.dataset.oy);
      });
    }
    var dd = $('twDuelDock');
    if (dd && !dd._twWired) {
      dd._twWired = true;
      dd.addEventListener('click', function (e) {
        var acc = e.target.closest('[data-duel-accept]');
        if (acc && _E.acceptDuelRequest) { _E.acceptDuelRequest(acc.dataset.duelAccept); return; }
        var dec = e.target.closest('[data-duel-decline]');
        if (dec && _E.declineDuelRequest) { _E.declineDuelRequest(dec.dataset.duelDecline); return; }
        var b = e.target.closest('.tw-duel-bar[data-dx]');
        if (b) Input.flyTo(+b.dataset.dx, +b.dataset.dy, 0.45);
      });
    }
    var al = $('twAlerts');
    if (al && !al._twWired) {
      al._twWired = true;
      al.addEventListener('click', function (e) {
        var a = e.target.closest('.tw-alert');
        if (a && a.dataset.ax !== '' && a.dataset.ay !== '') Input.flyTo(+a.dataset.ax, +a.dataset.ay);
      });
    }
    var spDock = $('twSpeechDock');
    if (spDock && !spDock._twWired) {
      spDock._twWired = true;
      spDock.addEventListener('click', function (e) {
        var sp = e.target.closest('.tw-speech[data-sx]');
        if (sp) Input.flyTo(+sp.dataset.sx, +sp.dataset.sy);
      });
    }
    var logEl = $('log');
    if (logEl && !logEl._twWired) {
      logEl._twWired = true;
      logEl.addEventListener('click', function (e) {
        var row = e.target.closest('[data-wx]');
        if (row) Input.flyTo(+row.dataset.wx, +row.dataset.wy);
      });
    }

    var toggleLog = function () {
      var w = $('twLogWrap');
      if (!w) return;
      var shut = w.classList.toggle('shut');
      if ($('twLogHead')) $('twLogHead').setAttribute('aria-expanded', shut ? 'false' : 'true');
      syncTopRightTools();
    };
    var wireBtn = function (id, fn) { var el = $(id); if (el && !el._twWired) { el._twWired = true; el.addEventListener('click', fn); } };
    wireBtn('twBtnLog', toggleLog);
    wireBtn('twLogHead', toggleLog);
    wireBtn('twBtnOverview', function () { Input.toggleOverview(); });
    wireBtn('twBtnOverlay', function () { Input.toggleOverlayLock(); });
    wireBtn('twBtn3D', function () { _E.toggleRender3D(); syncTopRightTools(); });
    wireBtn('twBtnCinema', function () { Input.toggleCinema(); });
    wireBtn('twCinemaExit', function () { Input.toggleCinema(false); });
    wireBtn('twBtnRadarFold', function () {
      var box = $('twRadarBox');
      if (box) box.classList.toggle('shut');
    });
    wireBtn('btnSettings', function () {
      var s = $('twSettingsPop'), h = $('twHelpPop');
      var open = s && !s.classList.contains('open');
      if (s) s.classList.toggle('open', open);
      if (h) h.classList.remove('open');
      syncTopRightTools();
    });
    wireBtn('btnHelp', function () {
      var h = $('twHelpPop'), s = $('twSettingsPop');
      var open = h && !h.classList.contains('open');
      if (h) h.classList.toggle('open', open);
      if (s) s.classList.remove('open');
      syncTopRightTools();
    });
    document.querySelectorAll('.tw-pop-x').forEach(function (x) {
      x.addEventListener('click', function () {
        var p = x.closest('.tw-popover');
        if (p) p.classList.remove('open');
        syncTopRightTools();
      });
    });

    [['sp05', 0.5], ['sp1', 1], ['sp2', 2], ['sp3', 3], ['sp4', 4]].forEach(function (pair) {
      wireBtn(pair[0], function () { _E.setSpeed(pair[1]); });
    });
  }

  function syncSpeedUI(s) {
    [['sp05', 0.5], ['sp1', 1], ['sp2', 2], ['sp3', 3], ['sp4', 4]].forEach(function (pair) {
      var b = $(pair[0]);
      if (b) b.classList.toggle('on', Math.abs(pair[1] - s) < 0.01);
    });
  }

  function syncPlayBtn(phase, paused) {
    var bp = $('btnPlay');
    if (!bp) return;
    var Icons = root.TMBattleUI.Icons;
    var ico = bp.querySelector('.tw-play-ico');
    if (phase === 'deploy' || paused) {
      bp.classList.add('go');
      if (ico) ico.innerHTML = Icons.iconSvg('play');
    } else {
      bp.classList.remove('go');
      if (ico) ico.innerHTML = Icons.iconSvg('pause');
    }
  }

  function hydrateIcons() {
    var Icons = root.TMBattleUI && root.TMBattleUI.Icons;
    if (!Icons) return;
    document.querySelectorAll('[data-tw-ico]').forEach(function (el) {
      el.innerHTML = Icons.iconSvg(el.dataset.twIco);
    });
  }

  function init(bridge) {
    _E = bridge;
    hydrateIcons();
    wireDom();
    renderGroups();
    syncTopRightTools();
    syncPlayBtn(_E.state().phase, _E.state().paused);
    syncSpeedUI(_E.state().speed || 1);
  }

  return {
    init: init,
    updateHUD: updateHUD,
    refreshPanel: refreshPanel,
    renderGroups: renderGroups,
    renderAlerts: renderAlerts,
    renderBottomLeft: renderBottomLeft,
    pushSpeech: pushSpeech,
    syncTopRightTools: syncTopRightTools,
    syncSpeedUI: syncSpeedUI,
    syncPlayBtn: syncPlayBtn,
    showCanvasTip: showCanvasTip,
    executeCommand: executeCommand
  };
});
