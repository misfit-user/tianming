/* web/battle/ui/hud-overlay.js — 《全战：三国》实机级战场态势表现、动作特效、动态战旗、漫天箭雨与水墨舆图
 * 1. drawUnitGroundStates(): 选中单位逐兵翠绿脚圈、结阵拒马银绿弧盾、冲锋流风锋矢、指挥官光环、态势行军/进攻/射界丝带
 * 2. drawRegimentFlags(): 3D 透视实体飘动战旗（随行军/冲锋疾扬、溃逃垂白旗）
 * 3. drawBattleVFX(): 3D 尘土烟尘（行军步尘/骑兵冲锋滚尘/雪地扬雪/白刃火星烟岚/火铳大炮硝烟火光）
 * 4. drawVolleyArcs(): 全战三国式多箭扇面洁白抛物线箭雨幕、火箭流光、火铳火线、火炮烟轨
 * 5. beginBannerFrame() + drawBanner(): 主将圆形真立绘徽章、兵种圆徽、移动/冲锋/齐射/拒马/白刃/溃逃清晰状态徽标
 * 6. drawCmdOverlay() + drawMinimap(): 框选、右键拖线列阵虚影、Alt 整编移阵、Shift 路径点、宣纸水墨沙盘 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.TMBattleUI = root.TMBattleUI || {};
    root.TMBattleUI.Overlay = api;
  }
})(typeof window === 'object' ? window : globalThis, function (root) {
  'use strict';

  var _E = null;
  var _mmCanvas = null;
  var _mmDrag = false;
  var _bannerPos = new Map();
  var _majorHeroes = new Set();
  var _vfx = [];
  var _vfxLastT = 0;
  var _sprites = null;

  function makeRadialSprite(stops) {
    var c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    var g = c.getContext('2d');
    var gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (var i = 0; i < stops.length; i++) gr.addColorStop(stops[i][0], stops[i][1]);
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return c;
  }
  function getSprites() {
    if (_sprites) return _sprites;
    _sprites = {
      shadow:    makeRadialSprite([[0, 'rgba(10,12,8,.34)'], [0.62, 'rgba(10,12,8,.14)'], [1, 'rgba(10,12,8,0)']]),
      dust:      makeRadialSprite([[0, 'rgba(182,162,122,1)'], [0.55, 'rgba(176,154,114,.42)'], [1, 'rgba(176,154,114,0)']]),
      dirt:      makeRadialSprite([[0, 'rgba(92,70,44,1)'], [0.5, 'rgba(116,90,56,.52)'], [1, 'rgba(116,90,56,0)']]),
      snowdust:  makeRadialSprite([[0, 'rgba(234,242,250,1)'], [0.55, 'rgba(224,234,246,.42)'], [1, 'rgba(224,234,246,0)']]),
      gunsmoke:  makeRadialSprite([[0, 'rgba(224,222,216,1)'], [0.55, 'rgba(210,208,202,.46)'], [1, 'rgba(210,208,202,0)']]),
      clashdust: makeRadialSprite([[0, 'rgba(184,158,120,1)'], [0.55, 'rgba(174,148,112,.42)'], [1, 'rgba(174,148,112,0)']]),
      flash:     makeRadialSprite([[0, 'rgba(255,244,196,1)'], [0.45, 'rgba(255,152,48,.68)'], [1, 'rgba(255,96,24,0)']])
    };
    return _sprites;
  }

  var TERR_TAG = {
    plain:  { t: '平地', sub: '骑兵畅行无阻', col: '#d8c59e' },
    hill:   { t: '高地优势', sub: '防御↑ · 射程+20%', col: '#f6df9e' },
    forest: { t: '林地掩蔽', sub: '箭伤−50% · 抑骑 · 可设伏', col: '#86d8a6' },
    river:  { t: '渡河险阻', sub: '战力减半 · 行动迟缓', col: '#8fc5f0' },
    marsh:  { t: '沼泽泥泞', sub: '陷骑陷炮 · 消耗激增', col: '#e8a268' }
  };

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function hash01(s) { var x = Math.sin(s * 12.9898) * 43758.5453; return x - Math.floor(x); }

  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function scrOff(p) { return !p || p.x < -9000 || p.y < -9000; }

  function proj3(wx, wy, height) {
    if (_E.is3D() && _E.R3D() && _E.R3D().ready) return _E.R3D().project(wx, wy, height || 0);
    var p = _E.w2s(wx, wy);
    return { x: p.x, y: p.y - (height || 0) * Math.max(0.08, _E.cam().zoom) * 0.55 };
  }

  function projectFootprint(wx, wy, face, hw, hd) {
    var cf = Math.cos(face), sf = Math.sin(face);
    var rx = -sf, ry = cf;
    var pts = [
      { x: wx + cf * hd - rx * hw, y: wy + sf * hd - ry * hw },
      { x: wx + cf * hd + rx * hw, y: wy + sf * hd + ry * hw },
      { x: wx - cf * hd + rx * hw, y: wy - sf * hd + ry * hw },
      { x: wx - cf * hd - rx * hw, y: wy - sf * hd - ry * hw }
    ];
    var out = [];
    for (var i = 0; i < 4; i++) {
      var sp = _E.w2s(pts[i].x, pts[i].y);
      if (scrOff(sp)) return null;
      out.push(sp);
    }
    var tip = _E.w2s(wx + cf * (hd + 64), wy + sf * (hd + 64));
    var fMid = _E.w2s(wx + cf * hd, wy + sf * hd);
    return { poly: out, tip: tip, fMid: fMid };
  }

  function drawPoly(ctx, poly) {
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (var i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
    ctx.closePath();
  }

  function drawChevron(ctx, x, y, ang, sz) {
    var c = Math.cos(ang), s = Math.sin(ang);
    ctx.beginPath();
    ctx.moveTo(x + c * sz, y + s * sz);
    ctx.lineTo(x - c * sz * 0.55 - s * sz * 0.68, y - s * sz * 0.55 + c * sz * 0.68);
    ctx.lineTo(x - c * sz * 0.55 + s * sz * 0.68, y - s * sz * 0.55 - c * sz * 0.68);
    ctx.closePath();
    ctx.fill();
  }

  // 投射地面圆环（用于指挥官光环、技能战法环、白刃/溃逃告警环）
  function drawGroundRing(ctx, wx, wy, radius, strokeCol, fillCol, lineW, dash, rotOff) {
    var segs = 28;
    var pts = [];
    for (var i = 0; i < segs; i++) {
      var a = (i / segs) * Math.PI * 2 + (rotOff || 0);
      var sp = proj3(wx + Math.cos(a) * radius, wy + Math.sin(a) * radius, 6);
      if (scrOff(sp)) return;
      pts.push(sp);
    }
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
    ctx.closePath();
    if (fillCol) { ctx.fillStyle = fillCol; ctx.fill(); }
    if (strokeCol) {
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = lineW || 1.6;
      if (dash) ctx.setLineDash(dash);
      ctx.stroke();
      if (dash) ctx.setLineDash([]);
    }
  }

  // ==================== ① 全战三国贴地态势层：逐兵翠绿脚圈、拒马盾弧、冲锋流风、指挥光环、白刃红光 ====================
  function drawUnitGroundStates() {
    if (!_E) return;
    var ctx = _E.ctx(), units = _E.units(), sel = _E.sel(), state = _E.state(), W = _E.W(), H = _E.H(), cam = _E.cam();
    var Input = root.TMBattleUI && root.TMBattleUI.Input;
    var now = performance.now();
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (var i = 0; i < units.length; i++) {
      var u = units[i];
      if (!u.alive || (u.hidden && u.side !== 'ming')) continue;
      var sc = proj3(u.x, u.y, 4);
      if (scrOff(sc) || sc.x < -160 || sc.x > W + 160 || sc.y < -160 || sc.y > H + 160) continue;

      var isSel = sel.has(u.id);
      var isHover = state.hover === u;
      var isInspected = Input && Input.ui.inspectEnemyId === u.id;
      var isMing = u.side === 'ming';
      var rout = u.state === 'rout';
      var mel = !rout && !!u._inMelee;
      var braced = !rout && !mel && (u.stance === 'hold' || u.stance === 'square' || (u._wallUntil > state.time));
      var charging = !rout && !mel && (u._charging || (u.stance === 'charge' && u.order != null));
      var moving = !rout && !mel && ((u._vSpd || 0) > 14 || (u.tx != null && Math.hypot(u.x - u.tx, u.y - u.ty) > 35 && state.phase === 'battle'));
      var wh = _E.tokenWH(u);

      // 0. 写实柔边接地影（近景用预烘柔羽足影，中远景用单层柔径向影——接地扎实且绝不叠加成黑块！）
      var shC = proj3(u.x + 20, u.y + 16, 2);
      var shE = proj3(u.x + 20 + Math.max(wh.W0, wh.D0) * 0.56, u.y + 16, 2);
      var srPx = (!scrOff(shC) && !scrOff(shE)) ? Math.hypot(shE.x - shC.x, shE.y - shC.y) : 0;
      var spSh = getSprites().shadow;
      if (cam.zoom > 0.50 && srPx > 32 && u._men && u._men.length) {
        var shR = clamp(cam.zoom * (u.type === 'cav' ? 22 : 12.5), 6, 24);
        var shStep = Math.max(1, Math.ceil(u._men.length / 64));
        for (var sm = 0; sm < u._men.length; sm += shStep) {
          var sman = u._men[sm];
          var smp = proj3(sman.x + 10, sman.y + 8, 2);
          if (scrOff(smp)) continue;
          ctx.drawImage(spSh, smp.x - shR, smp.y - shR * 0.44, shR * 2, shR * 0.88);
        }
      } else if (srPx > 4) {
        var radS = clamp(srPx, 8, 120);
        ctx.drawImage(spSh, shC.x - radS, shC.y - radS * 0.48, radS * 2, radS * 0.96);
      }

      // 1. 指挥官 / 御营 / 激活战法的精致贴地光环
      if (!rout && (u.emperor || ((u._hero || u._marshal) && (isSel || isHover)))) {
        var ar = _E.auraRange ? _E.auraRange(u) : 420;
        var aCol = u.emperor ? 'rgba(232,190,82,.42)' : (isMing ? 'rgba(128,224,154,.36)' : 'rgba(226,112,96,.36)');
        var fCol = u.emperor ? 'rgba(232,190,82,.045)' : 'rgba(128,224,154,.035)';
        drawGroundRing(ctx, u.x, u.y, ar, aCol, fCol, 1.5, [10, 8], now * 0.00025);
      }
      if (!rout && ((u._xianzhenUntil > state.time) || (u._tiebiUntil > state.time) || (u._fireUntil > state.time) || (u._vigorUntil > state.time))) {
        var pulse = 0.55 + 0.45 * Math.sin(now / 150);
        var skCol = (u._fireUntil > state.time) ? 'rgba(255,146,52,' : (u._tiebiUntil > state.time ? 'rgba(126,214,244,' : 'rgba(250,214,98,');
        drawGroundRing(ctx, u.x, u.y, Math.max(wh.W0, wh.D0) * 0.72, skCol + (0.65 * pulse).toFixed(2) + ')', skCol + (0.12 * pulse).toFixed(2) + ')', 2.2, null, 0);
      }

      // 2. 全战三国标志性「选中阵列逐兵翠绿脚圈」（实拍图 step_50 底中精华细节！）
      if (isSel && u._men && u._men.length && cam.zoom > 0.11) {
        var step = Math.max(1, Math.ceil(u._men.length / 56));
        var pipR = clamp(cam.zoom * 14, 2.2, 6.2);
        ctx.strokeStyle = 'rgba(108,248,148,.88)';
        ctx.fillStyle = 'rgba(72,216,114,.34)';
        ctx.lineWidth = 1.15;
        for (var m = 0; m < u._men.length; m += step) {
          var man = u._men[m];
          var mp = proj3(man.x, man.y, 4);
          if (scrOff(mp)) continue;
          ctx.beginPath();
          ctx.ellipse(mp.x, mp.y, pipR, pipR * 0.52, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // 3. 悬停 / 检视敌军的高亮红/金贴地框
      if ((isHover || isInspected) && !isSel) {
        var hfp = projectFootprint(u.x, u.y, u.facing, wh.W0 * 0.56, wh.D0 * 0.56);
        if (hfp) {
          drawPoly(ctx, hfp.poly);
          ctx.fillStyle = isMing ? 'rgba(246,223,158,.12)' : 'rgba(232,70,56,.16)';
          ctx.fill();
          ctx.strokeStyle = isMing ? 'rgba(255,234,170,.88)' : 'rgba(248,96,80,.92)';
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
      }

      // 4. 结阵拒马 / 坚守态：正面银绿护盾枪墙弧线（一眼辨认已扎稳拒骑！）
      if (braced && (isSel || isHover || u._wallUntil > state.time || u.stance === 'square' || cam.zoom > 0.22)) {
        var cf = Math.cos(u.facing), sf = Math.sin(u.facing), rx = -sf, ry = cf;
        var span = wh.W0 * 0.54, fwd = wh.D0 * 0.56;
        var arcPts = [];
        for (var s = -4; s <= 4; s++) {
          var t = s / 4;
          var curve = (1 - t * t) * 28;
          var ap = proj3(u.x + rx * t * span + cf * (fwd + curve), u.y + ry * t * span + sf * (fwd + curve), 10);
          if (!scrOff(ap)) arcPts.push(ap);
        }
        if (arcPts.length >= 3) {
          ctx.strokeStyle = (u._wallUntil > state.time) ? 'rgba(248,224,126,.92)' : 'rgba(136,232,208,.78)';
          ctx.lineWidth = (u._wallUntil > state.time) ? 2.8 : 2.0;
          ctx.beginPath();
          ctx.moveTo(arcPts[0].x, arcPts[0].y);
          for (var a = 1; a < arcPts.length; a++) ctx.lineTo(arcPts[a].x, arcPts[a].y);
          ctx.stroke();
        }
      }

      // 5. 冲锋态流风速度锋纹（骑兵/步兵冲锋一目了然！锋矢骑阵另显 V 锋尖）
      if (charging || (u.type === 'cav' && u.form === 'column' && (isSel || isHover))) {
        var cfc = Math.cos(u.facing), sfc = Math.sin(u.facing), rxc = -sfc, ryc = cfc;
        if (u.type === 'cav' && u.form === 'column') {
          var tip = proj3(u.x + cfc * (wh.D0 * 0.72), u.y + sfc * (wh.D0 * 0.72), 14);
          var wL = proj3(u.x + cfc * (wh.D0 * 0.15) - rxc * (wh.W0 * 0.55), u.y + sfc * (wh.D0 * 0.15) - ryc * (wh.W0 * 0.55), 10);
          var wR = proj3(u.x + cfc * (wh.D0 * 0.15) + rxc * (wh.W0 * 0.55), u.y + sfc * (wh.D0 * 0.15) + ryc * (wh.W0 * 0.55), 10);
          if (!scrOff(tip) && !scrOff(wL) && !scrOff(wR)) {
            ctx.strokeStyle = isMing ? 'rgba(255,216,112,.85)' : 'rgba(246,116,92,.85)';
            ctx.lineWidth = 2.2;
            ctx.beginPath(); ctx.moveTo(wL.x, wL.y); ctx.lineTo(tip.x, tip.y); ctx.lineTo(wR.x, wR.y); ctx.stroke();
          }
        }
        if (charging) {
          var phase = ((now * 0.005 + i * 0.7) % 1);
          ctx.strokeStyle = isMing ? 'rgba(255,222,126,.74)' : 'rgba(255,126,96,.72)';
          ctx.lineWidth = 1.8;
          for (var k = -1; k <= 1; k++) {
            var lat = k * wh.W0 * 0.32;
            var a0 = proj3(u.x + rxc * lat + cfc * (wh.D0 * 0.4 - phase * 95), u.y + ryc * lat + sfc * (wh.D0 * 0.4 - phase * 95), 18);
            var a1 = proj3(u.x + rxc * lat - cfc * (wh.D0 * 0.55 + phase * 95), u.y + ryc * lat - sfc * (wh.D0 * 0.55 + phase * 95), 14);
            if (!scrOff(a0) && !scrOff(a1)) {
              ctx.beginPath(); ctx.moveTo(a0.x, a0.y); ctx.lineTo(a1.x, a1.y); ctx.stroke();
            }
          }
        }
      }

      // 5b. 应战奔赴斗将金色连线
      if (u._duelSeeking && u.side === 'ming') {
        var opp = _E.byId(u._duelSeeking);
        if (opp && opp.alive) {
          var pOpp = proj3(opp.x, opp.y, 24);
          if (!scrOff(pOpp)) {
            ctx.strokeStyle = 'rgba(246,214,116,.88)';
            ctx.lineWidth = 2.0;
            ctx.setLineDash([8, 6]);
            ctx.lineDashOffset = -((now / 36) % 14);
            ctx.beginPath(); ctx.moveTo(sc.x, sc.y); ctx.lineTo(pOpp.x, pOpp.y); ctx.stroke();
            ctx.setLineDash([]); ctx.lineDashOffset = 0;
          }
        }
      }

      // 6. 非选中但正在行军/进攻的己方部队：淡翠绿流向虚线，战场动向一览无遗！
      if (isMing && !isSel && moving && u.tx != null && state.phase === 'battle') {
        var dest = proj3(u.tx, u.ty, 6);
        if (!scrOff(dest)) {
          ctx.strokeStyle = u.order === 'attack' ? 'rgba(232,86,70,.42)' : 'rgba(110,230,148,.42)';
          ctx.lineWidth = 1.3;
          ctx.setLineDash([7, 7]);
          ctx.lineDashOffset = -((now / 45) % 14);
          ctx.beginPath(); ctx.moveTo(sc.x, sc.y); ctx.lineTo(dest.x, dest.y); ctx.stroke();
          ctx.setLineDash([]);
          ctx.lineDashOffset = 0;
        }
      }

      // 7. 白刃接战轻柔微晕（低饱和免盖住精细兵模） / 溃散红白脉冲环
      if (mel) {
        var mpulse = 0.08 + 0.05 * Math.sin(now / 140 + i);
        drawGroundRing(ctx, u.x, u.y, Math.max(wh.W0, wh.D0) * 0.50, 'rgba(218,74,48,' + (mpulse * 2.4).toFixed(2) + ')', 'rgba(196,52,32,' + mpulse.toFixed(2) + ')', 1.2, null, 0);
      } else if (rout) {
        var rpulse = 0.45 + 0.50 * Math.sin(now / 120 + i);
        drawGroundRing(ctx, u.x, u.y, Math.max(wh.W0, wh.D0) * 0.60, 'rgba(255,244,230,' + rpulse.toFixed(2) + ')', 'rgba(220,56,42,.12)', 1.5, [6, 5], 0);
      }
    }

    // 8. 阵前单挑演义战圈（金红双环 + 旋转刻度，周围兵卒已让出空场）
    var activeDuels = _E.duels ? _E.duels() : [];
    for (var di = 0; di < activeDuels.length; di++) {
      var dl = activeDuels[di];
      if (dl.cx == null) continue;
      var dp = 0.65 + 0.35 * Math.sin(now / 160);
      drawGroundRing(ctx, dl.cx, dl.cy, 152, 'rgba(248,214,114,' + (0.86 * dp).toFixed(2) + ')', 'rgba(232,172,56,.11)', 2.4, [14, 8], now * 0.0009);
      drawGroundRing(ctx, dl.cx, dl.cy, 128, 'rgba(224,78,52,.65)', null, 1.4, null, -now * 0.0006);
    }
    ctx.restore();
  }

  // ==================== ② 3D 透视实体迎风战旗（随行军/冲锋疾扬，溃逃垂白旗） ====================
  function drawRegimentFlags() {
    if (!_E) return;
    var ctx = _E.ctx(), units = _E.units(), W = _E.W(), H = _E.H(), cam = _E.cam();
    var now = performance.now();
    var windX = Math.cos(_E.getCamYaw() + 0.4) * 1.0;
    ctx.save();
    ctx.lineCap = 'round';

    for (var i = 0; i < units.length; i++) {
      var u = units[i];
      if (!u.alive || (u.hidden && u.side !== 'ming')) continue;
      var c0 = proj3(u.x, u.y, 0);
      if (scrOff(c0) || c0.x < -80 || c0.x > W + 80 || c0.y < -80 || c0.y > H + 80) continue;

      var isEmp = !!u.emperor, isHero = !!u._hero, isMing = u.side === 'ming';
      var rout = u.state === 'rout';
      var moving = !rout && ((u._vSpd || 0) > 14 || u._charging);
      var wh = _E.tokenWH(u);
      var cf = Math.cos(u.facing), sf = Math.sin(u.facing);
      var rx = -sf, ry = cf;

      var flagOffsets;
      if (rout) {
        flagOffsets = [{ lat: 0, fwd: 0, h: 155, big: true }];
      } else if (isEmp || isHero) {
        flagOffsets = [{ lat: 0, fwd: -18, h: isEmp ? 300 : 240, big: true }];
      } else if (cam.zoom > 0.14 && u.soldiers > 450 && u.type !== 'art') {
        var span = wh.W0 * 0.34;
        flagOffsets = [
          { lat: -span, fwd: -20, h: 180, big: false },
          { lat: 0,     fwd: -10, h: 215, big: true },
          { lat: span,  fwd: -20, h: 180, big: false }
        ];
      } else {
        flagOffsets = [{ lat: 0, fwd: -12, h: 198, big: true }];
      }

      var clothA = rout ? '#dfd8c8' : isEmp ? '#b8861e' : isMing ? '#8a2018' : '#203652';
      var clothB = rout ? '#beb6a4' : isEmp ? '#764e0c' : isMing ? '#5a120d' : '#132236';
      var trim   = rout ? '#8e3226' : isEmp ? '#ecd488' : isMing ? '#c9a45a' : '#a6b6c8';
      var glyph  = rout ? '溃' : isEmp ? '御' : (u.gen && u.gen.n && u.gen.n !== '裨将' ? u.gen.n.charAt(0) : _E.sideCN(u.side).charAt(0));

      for (var k = 0; k < flagOffsets.length; k++) {
        var fo = flagOffsets[k];
        var wx = u.x + rx * fo.lat + cf * fo.fwd;
        var wy = u.y + ry * fo.lat + sf * fo.fwd;
        var base = proj3(wx, wy, 20);
        // 冲锋/行军时旗杆微前倾，溃逃时旗杆歪斜低垂
        var tiltFwd = rout ? -38 : (u._charging ? 34 : (moving ? 14 : 0));
        var top  = proj3(wx + cf * tiltFwd, wy + sf * tiltFwd, fo.h * 0.92);
        if (scrOff(base) || scrOff(top)) continue;
        var polePx = clamp(base.y - top.y, 11, 74);
        var fw = clamp(polePx * (fo.big ? 0.37 : 0.28), 5.5, 24);
        var fh = clamp(polePx * (fo.big ? 0.42 : 0.32), 6.5, 27);
        var dir = windX >= 0 ? 1 : -1;
        var waveRate = u._charging ? 0.011 : (moving ? 0.0085 : 0.0055);
        var ph = now * waveRate + i * 1.3 + k * 2.1;
        var amp = u._charging ? 0.25 : (moving ? 0.20 : 0.14);
        var w1 = Math.sin(ph) * fh * amp;
        var w2 = Math.cos(ph * 1.25) * fh * (amp * 1.25);

        ctx.strokeStyle = 'rgba(26,18,11,.85)';
        ctx.lineWidth = clamp(polePx * 0.04, 1.0, 2.0);
        ctx.beginPath();
        ctx.moveTo(base.x, base.y);
        ctx.lineTo(top.x, top.y);
        ctx.stroke();

        ctx.fillStyle = k === 1 || fo.big ? clothA : clothB;
        ctx.beginPath();
        ctx.moveTo(top.x, top.y + 1);
        ctx.quadraticCurveTo(top.x + dir * fw * 0.55, top.y + w1, top.x + dir * fw, top.y + fh * 0.16 + w2);
        ctx.lineTo(top.x + dir * fw * 0.74, top.y + fh * 0.52 + w2 * 0.8);
        ctx.lineTo(top.x + dir * fw, top.y + fh * 0.88 + w2);
        ctx.quadraticCurveTo(top.x + dir * fw * 0.5, top.y + fh + w1, top.x, top.y + fh);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = trim;
        ctx.lineWidth = 0.65;
        ctx.stroke();
        if (fo.big && fw >= 11) {
          ctx.fillStyle = rout ? '#962218' : (isEmp ? '#241406' : '#f8eed6');
          ctx.font = '600 ' + Math.round(clamp(fw * 0.56, 8, 13)) + 'px "TM-WenKai","KaiTi",serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(glyph, top.x + dir * fw * 0.40, top.y + fh * 0.52 + w1 * 0.5);
          ctx.textBaseline = 'alphabetic';
        }
      }
    }
    ctx.restore();
  }

  // ==================== ③ 3D 战场动态尘烟、白刃火星与火器硝烟粒子层 ====================
  function spawnVfx(kind, x, y, z, vx, vy, vz, r0, r1, life, grav) {
    if (_vfx.length >= 320) _vfx.shift();
    _vfx.push({ kind: kind, x: x, y: y, z: z, vx: vx, vy: vy, vz: vz, r0: r0, r1: r1, born: performance.now(), life: life, grav: grav || 0 });
  }

  // 真实物理冲击爆发：骑兵凿阵掀尘墙、炮弹落地炸土柱、跳弹犁阵飞泥块、战马踩踏扬尘
  function spawnImpactBurst(kind, x, y, ang, power) {
    if (!_E) return;
    var state = _E.state();
    var isSnow = state.weather === 'snow' || (_E.TERR() && _E.TERR().snow);
    var pwr = clamp(power || 1, 0.5, 2.2);
    var ca = Math.cos(ang || 0), sa = Math.sin(ang || 0);
    var tSeed = (performance.now() * 0.013 + x * 0.017 + y * 0.011);
    if (kind === 'cannon' || kind === 'ricochet') {
      var nDust = kind === 'cannon' ? 8 : 5;
      var nClod = kind === 'cannon' ? 10 : 6;
      if (kind === 'cannon') spawnVfx('flash', x, y, 22, 0, 0, 12, 26 * pwr, 72 * pwr, 260, 0);
      for (var i = 0; i < nDust; i++) {
        var h1 = hash01(tSeed + i * 3.17), h2 = hash01(tSeed + i * 7.41);
        var a = (ang || 0) + (h1 - 0.5) * (kind === 'cannon' ? 3.2 : 1.4);
        var spd = (45 + h2 * 115) * pwr;
        spawnVfx(isSnow ? 'snowdust' : (i % 2 ? 'dirt' : 'dust'), x, y, 14,
          Math.cos(a) * spd, Math.sin(a) * spd, (95 + h1 * 145) * pwr,
          24 * pwr, (96 + h2 * 48) * pwr, 950 + h2 * 480, 180);
      }
      for (var c = 0; c < nClod; c++) {
        var c1 = hash01(tSeed + c * 5.23), c2 = hash01(tSeed + c * 9.13);
        var a2 = (ang || 0) + (c1 - 0.5) * 4.4;
        var sp2 = (80 + c2 * 175) * pwr;
        spawnVfx('clod', x, y, 16, Math.cos(a2) * sp2, Math.sin(a2) * sp2, (165 + c1 * 185) * pwr,
          6, 3, 760 + c2 * 360, 560);
      }
    } else if (kind === 'charge') {
      for (var j = 0; j < 9; j++) {
        var j1 = hash01(tSeed + j * 4.11), j2 = hash01(tSeed + j * 8.31);
        var lat = (j1 - 0.5) * 160;
        var px = x - sa * lat, py = y + ca * lat;
        spawnVfx(isSnow ? 'snowdust' : 'clashdust', px, py, 16,
          ca * (75 + j2 * 90) * pwr + (j1 - 0.5) * 60,
          sa * (75 + j2 * 90) * pwr + (j2 - 0.5) * 60,
          (48 + j1 * 72) * pwr, 22 * pwr, 84 * pwr, 980, 120);
        if (j < 6) {
          spawnVfx('spark', px, py, 46, ca * 65 + (j2 - 0.5) * 110, sa * 65 + (j1 - 0.5) * 110, 95 + j2 * 90, 3, 1, 420, 460);
        }
      }
    } else if (kind === 'bodyland') {
      spawnVfx(isSnow ? 'snowdust' : 'dust', x, y, 8, ca * 26, sa * 26, 22, 12, 42, 620, 80);
    }
  }

  function drawBattleVFX() {
    if (!_E) return;
    var state = _E.state(), units = _E.units(), ctx = _E.ctx(), W = _E.W(), H = _E.H(), cam = _E.cam();
    var now = performance.now();
    var dt = _vfxLastT ? Math.min(0.05, (now - _vfxLastT) / 1000) : 0.016;
    _vfxLastT = now;
    var isSnow = state.weather === 'snow' || (_E.TERR() && _E.TERR().snow);

    // 仅在战中且非暂停时持续喷发动态粒子（纯渲染，不触碰 Math.random 确定性流，用时间哈希）
    if (state.phase === 'battle' && !state.paused && !state.over) {
      var tick = Math.floor(now / 65);
      for (var i = 0; i < units.length; i++) {
        var u = units[i];
        if (!u.alive || (u.hidden && u.side !== 'ming')) continue;
        var h1 = hash01(tick * 1.37 + i * 7.13);
        var h2 = hash01(tick * 2.11 + i * 3.71);
        var wh = _E.tokenWH(u);
        var cf = Math.cos(u.facing), sf = Math.sin(u.facing), rx = -sf, ry = cf;

        // A. 行军步尘 / 骑兵冲锋滚尘 / 溃逃扬尘（全战三国行军移动灵魂质感！）
        var spd = u._vSpd || 0;
        var isRun = u._charging || u.state === 'rout' || (u.stance === 'charge' && spd > 12);
        var isWalk = spd > 14 || (u.tx != null && Math.hypot(u.x - u.tx, u.y - u.ty) > 36 && !u._inMelee);
        if ((isRun && h1 < (u.type === 'cav' ? 0.65 : 0.42)) || (isWalk && h1 < (u.type === 'cav' ? 0.34 : 0.16))) {
          var lat = (h2 - 0.5) * wh.W0 * 0.9;
          var px = u.x + rx * lat - cf * (wh.D0 * 0.36);
          var py = u.y + ry * lat - sf * (wh.D0 * 0.36);
          var dustKind = isSnow ? 'snowdust' : 'dust';
          spawnVfx(
            dustKind, px, py, 14,
            -cf * (isRun ? 38 : 16) + (h2 - 0.5) * 18,
            -sf * (isRun ? 38 : 16) + (h1 - 0.5) * 18,
            isRun ? 48 : 26,
            isRun ? (u.type === 'cav' ? 28 : 20) : 14,
            isRun ? (u.type === 'cav' ? 92 : 66) : 44,
            isRun ? 1150 : 900
          );
        }

        // B. 白刃搏杀烟岚与兵刃火星
        if (u._inMelee && u.state !== 'rout') {
          if (h1 < 0.30) {
            var mLat = (h2 - 0.5) * wh.W0 * 0.85;
            spawnVfx(
              isSnow ? 'snowdust' : 'clashdust',
              u.x + rx * mLat + cf * wh.D0 * 0.42,
              u.y + ry * mLat + sf * wh.D0 * 0.42,
              22, (h2 - 0.5) * 24, (h1 - 0.5) * 24, 34,
              18, 68, 950
            );
          }
          if (h2 < 0.36) {
            var sLat = (h1 - 0.5) * wh.W0 * 0.8;
            spawnVfx(
              'spark',
              u.x + rx * sLat + cf * wh.D0 * 0.46,
              u.y + ry * sLat + sf * wh.D0 * 0.46,
              52, (h2 - 0.5) * 90, (h1 - 0.5) * 90, 95,
              2.5, 0.5, 340
            );
          }
        }

        // C. 火铳与大炮齐射：翻滚硝烟云 + 灼热炮口/铳口闪焰！
        if ((u.sub === 'musket' || u.type === 'art') && u._fcd > 0 && _E.fireCd) {
          var fc = Math.max(0.2, _E.fireCd(u));
          var ratio = u._fcd / fc;
          if (ratio > 0.84 && h1 < 0.72) {
            var gLat = (h2 - 0.5) * wh.W0 * 0.85;
            var gx = u.x + rx * gLat + cf * (wh.D0 * 0.55);
            var gy = u.y + ry * gLat + sf * (wh.D0 * 0.55);
            spawnVfx('flash', gx, gy, 54, cf * 40, sf * 40, 12, u.type === 'art' ? 32 : 16, 6, 220);
            spawnVfx('gunsmoke', gx + cf * 24, gy + sf * 24, 58, cf * 55 + 16, sf * 55, 42, u.type === 'art' ? 36 : 22, u.type === 'art' ? 140 : 88, 1750);
          }
        }
      }
    }

    if (!_vfx.length) return;
    var spr = getSprites();
    ctx.save();
    for (var k = _vfx.length - 1; k >= 0; k--) {
      var p = _vfx[k];
      var age = now - p.born;
      if (age >= p.life) { _vfx.splice(k, 1); continue; }
      var t = age / p.life;
      if (!state.paused) {
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.grav) {
          p.vz -= p.grav * dt;
          if (p.z < 2) { p.z = 2; p.vz = Math.abs(p.vz) * 0.28; p.vx *= 0.62; p.vy *= 0.62; }
        } else {
          p.vx *= 0.96; p.vy *= 0.96;
        }
      }
      var sp = proj3(p.x, p.y, p.z);
      if (scrOff(sp) || sp.x < -90 || sp.x > W + 90 || sp.y < -90 || sp.y > H + 90) continue;
      var radPx = clamp((p.r0 + (p.r1 - p.r0) * t) * Math.max(0.14, cam.zoom) * 0.92, 1.5, 52);
      var alpha = t < 0.15 ? (t / 0.15) : (1 - (t - 0.15) / 0.85);

      if (p.kind === 'spark' || p.kind === 'clod') {
        ctx.globalAlpha = clamp(alpha * 0.95, 0, 1);
        ctx.fillStyle = p.kind === 'clod' ? '#4a3822' : '#ffe894';
        ctx.beginPath(); ctx.arc(sp.x, sp.y, clamp(radPx, p.kind === 'clod' ? 1.8 : 1.4, p.kind === 'clod' ? 4.2 : 3.2), 0, Math.PI * 2); ctx.fill();
      } else {
        var img = spr[p.kind] || spr.dust;
        var baseA = p.kind === 'flash' ? 0.94 : p.kind === 'gunsmoke' ? 0.44 : p.kind === 'dirt' ? 0.56 : (p.kind === 'snowdust' ? 0.38 : 0.34);
        ctx.globalAlpha = clamp(alpha * baseA, 0, 1);
        ctx.drawImage(img, sp.x - radPx, sp.y - radPx, radPx * 2, radPx * 2);
      }
    }
    ctx.restore();
  }

  // ==================== ④ 3D 抛物线多箭扇面箭雨幕与火器弹道（复刻全战三国漫天白弧箭雨） ====================
  function drawVolleyArcs() {
    if (!_E || !_E.shots) return;
    var list = _E.shots();
    if (!list || !list.length) return;
    var ctx = _E.ctx(), W = _E.W(), H = _E.H();
    ctx.save();
    ctx.lineCap = 'round';

    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (s.t < 0 || s.t > 1) continue;
      var dx = s.tx - s.x, dy = s.ty - s.y, len = Math.hypot(dx, dy) || 1;
      var rx = -dy / len, ry = dx / len;
      // 弓弩每次齐射展开 4~6 道错落有致的抛物线白弧，重现全战三国漫天箭雨幕！
      var sheaf = s.art ? 1 : (s.flat ? 3 : 5);
      var spread = s.art ? 0 : (s.flat ? 36 : 64);

      for (var k = 0; k < sheaf; k++) {
        var frac = sheaf > 1 ? (k / (sheaf - 1) - 0.5) : 0;
        var jit = (hash01(i * 5.7 + k * 2.3) - 0.5);
        var tt = clamp(s.t + jit * 0.08, 0.01, 0.99);
        var peak = s.art ? (s.bounced ? 58 : clamp(len * 0.22, 140, 440)) : (s.flat ? clamp(len * 0.05, 36, 95) : clamp(len * 0.28, 130, 620) + jit * 110);
        var tail = s.art ? (s.bounced ? 0.34 : 0.20) : (s.flat ? 0.16 : 0.28);
        var t0 = Math.max(0, tt - tail), t1 = tt;
        var lat = (frac + jit * 0.22) * spread;
        var segs = 5;
        var pts = [];
        for (var j = 0; j <= segs; j++) {
          var tj = t0 + (t1 - t0) * (j / segs);
          var wx = s.x + dx * tj + rx * lat;
          var wy = s.y + dy * tj + ry * lat;
          var wz = Math.sin(tj * Math.PI) * peak + 40;
          var p = proj3(wx, wy, wz);
          if (!scrOff(p)) pts.push(p);
        }
        if (pts.length < 2) continue;
        var head = pts[pts.length - 1], tailPt = pts[0];
        if (head.x < -70 || head.x > W + 70 || head.y < -70 || head.y > H + 70) continue;

        var grad = ctx.createLinearGradient(tailPt.x, tailPt.y, head.x, head.y);
        if (s.art) {
          grad.addColorStop(0, 'rgba(218,208,192,0)');
          grad.addColorStop(0.6, 'rgba(232,222,202,.46)');
          grad.addColorStop(1, s.fire ? 'rgba(255,164,58,.96)' : 'rgba(246,238,224,.88)');
          ctx.strokeStyle = grad;
          ctx.lineWidth = s.fire ? 3.4 : 2.6;
        } else if (s.fire) {
          grad.addColorStop(0, 'rgba(255,122,28,0)');
          grad.addColorStop(0.55, 'rgba(255,164,54,.55)');
          grad.addColorStop(1, 'rgba(255,226,120,.98)');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2.0;
        } else if (s.flat) {
          grad.addColorStop(0, 'rgba(244,240,228,0)');
          grad.addColorStop(1, 'rgba(255,248,224,.88)');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.45;
        } else {
          grad.addColorStop(0, 'rgba(255,253,246,0)');
          grad.addColorStop(0.45, 'rgba(255,252,244,.38)');
          grad.addColorStop(1, 'rgba(255,254,248,.90)');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.35;
        }

        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (var m = 1; m < pts.length; m++) ctx.lineTo(pts[m].x, pts[m].y);
        ctx.stroke();

        if (s.art) {
          ctx.fillStyle = s.fire ? '#ffae42' : '#261d14';
          ctx.beginPath(); ctx.arc(head.x, head.y, s.fire ? 4.4 : 3.4, 0, Math.PI * 2); ctx.fill();
        } else if (s.fire) {
          ctx.fillStyle = '#ffe68c';
          ctx.beginPath(); ctx.arc(head.x, head.y, 2.2, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  // ==================== ⑤ 兵种矢量微徽与防重叠主将/兵阵头顶圆徽（含全状态标） ====================
  function drawMiniWeapon(ctx, kind, x, y, r, col) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 1.45;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    var s = r * 0.56;
    ctx.beginPath();
    if (kind === 'spear') {
      ctx.moveTo(-s * 0.7, s * 0.8); ctx.lineTo(s * 0.7, -s * 0.8);
      ctx.moveTo(s * 0.7, -s * 0.8); ctx.lineTo(s * 0.2, -s * 0.7);
      ctx.moveTo(s * 0.7, -s * 0.8); ctx.lineTo(s * 0.6, -s * 0.25);
      ctx.moveTo(-s * 0.35, -s * 0.75); ctx.lineTo(s * 0.55, s * 0.75);
    } else if (kind === 'halberd') {
      ctx.moveTo(0, s * 0.9); ctx.lineTo(0, -s * 0.9);
      ctx.moveTo(0, -s * 0.45); ctx.quadraticCurveTo(s * 0.85, -s * 0.3, s * 0.4, s * 0.2);
      ctx.moveTo(-s * 0.5, -s * 0.3); ctx.lineTo(0, -s * 0.3);
    } else if (kind === 'sword') {
      ctx.arc(-s * 0.28, s * 0.1, s * 0.48, 0, Math.PI * 2);
      ctx.moveTo(s * 0.25, s * 0.75); ctx.lineTo(s * 0.75, -s * 0.75);
    } else if (kind === 'shock' || kind === 'heavy') {
      ctx.moveTo(-s * 0.85, s * 0.65); ctx.lineTo(s * 0.8, -s * 0.75);
      ctx.moveTo(-s * 0.35, s * 0.75); ctx.lineTo(s * 0.75, s * 0.15);
      if (kind === 'heavy') { ctx.moveTo(-s * 0.6, -s * 0.45); ctx.lineTo(s * 0.2, -s * 0.45); }
    } else if (kind === 'bow' || kind === 'horse') {
      ctx.arc(-s * 0.25, 0, s * 0.75, -1.15, 1.15);
      ctx.moveTo(-s * 0.65, 0); ctx.lineTo(s * 0.85, 0);
      ctx.moveTo(s * 0.45, -s * 0.35); ctx.lineTo(s * 0.85, 0); ctx.lineTo(s * 0.45, s * 0.35);
    } else if (kind === 'crossbow') {
      ctx.moveTo(0, -s * 0.8); ctx.lineTo(0, s * 0.8);
      ctx.moveTo(-s * 0.78, -s * 0.2); ctx.quadraticCurveTo(0, -s * 0.72, s * 0.78, -s * 0.2);
      ctx.moveTo(-s * 0.78, -s * 0.2); ctx.lineTo(0, s * 0.25); ctx.lineTo(s * 0.78, -s * 0.2);
    } else if (kind === 'musket') {
      ctx.moveTo(-s * 0.8, s * 0.65); ctx.lineTo(s * 0.72, -s * 0.55);
      ctx.moveTo(s * 0.5, -s * 0.75); ctx.lineTo(s * 0.9, -s * 0.82);
    } else if (kind === 'cannon') {
      ctx.moveTo(-s * 0.7, s * 0.2); ctx.lineTo(s * 0.75, -s * 0.42);
      ctx.arc(-s * 0.15, s * 0.48, s * 0.34, 0, Math.PI * 2);
    } else {
      ctx.moveTo(0, -s * 0.85); ctx.lineTo(s * 0.75, 0); ctx.lineTo(0, s * 0.85); ctx.lineTo(-s * 0.75, 0); ctx.closePath();
    }
    ctx.stroke();
    ctx.restore();
  }

  function beginBannerFrame() {
    _bannerPos.clear();
    _majorHeroes.clear();
    if (!_E) return;
    var units = _E.units(), W = _E.W(), H = _E.H(), sel = _E.sel(), state = _E.state(), cam = _E.cam();
    var Input = root.TMBattleUI && root.TMBattleUI.Input;

    ['ming', 'jin'].forEach(function (side) {
      var hs = units.filter(function (u) { return u.alive && u.side === side && (u._hero || u.emperor); });
      hs.sort(function (a, b) {
        return (Number(!!b.emperor) - Number(!!a.emperor)) ||
               (Number(!!b._marshal) - Number(!!a._marshal)) ||
               ((b.gen ? b.gen.mil : 0) - (a.gen ? a.gen.mil : 0));
      });
      for (var k = 0; k < Math.min(4, hs.length); k++) _majorHeroes.add(hs[k].id);
    });

    var items = [];
    for (var i = 0; i < units.length; i++) {
      var u = units[i];
      if (!u.alive || (u.hidden && u.side !== 'ming')) continue;
      var isHero = !!(u.emperor || u._hero);
      var isMajor = !!(u.emperor || _majorHeroes.has(u.id) || sel.has(u.id) || state.hover === u || u._dueling || (Input && Input.ui.inspectEnemyId === u.id));
      if (u._hero && !u.emperor && !isMajor && cam.zoom < 0.52) continue;
      var liftZ = isHero ? 320 : 210;
      var top = proj3(u.x, u.y, liftZ);
      if (scrOff(top) || top.x < -70 || top.x > W + 70 || top.y < -50 || top.y > H + 50) continue;
      var depthScale = clamp(0.84 + (top.y / Math.max(1, H)) * 0.24, 0.84, 1.06);
      var r = (isHero ? (isMajor ? (cam.zoom < 0.14 ? 16 : 19.5) : 9.5) : (cam.zoom < 0.14 ? 6.8 : 8.6)) * depthScale;
      var prio = (sel.has(u.id) ? 45 : 0) + (state.hover === u ? 38 : 0) + (u.emperor ? 32 : 0) + (isMajor && isHero ? 24 : 0) + (u.side === 'ming' ? 5 : 0);
      items.push({ u: u, x: top.x, y: top.y - r * 0.35, ox: top.x, oy: top.y, r: r, majorHero: isHero && isMajor, prio: prio });
    }

    items.sort(function (a, b) { return b.prio - a.prio; });

    for (var pass = 0; pass < 4; pass++) {
      for (var a = 0; a < items.length; a++) {
        for (var b = a + 1; b < items.length; b++) {
          var ia = items[a], ib = items[b];
          var dx = ib.x - ia.x, dy = ib.y - ia.y;
          var minD = ia.r + ib.r + 5;
          var d2 = dx * dx + dy * dy;
          if (d2 < minD * minD) {
            var d = Math.sqrt(d2) || 0.5;
            var push = (minD - d) * 0.62;
            ib.x += (dx / d) * push * 0.68;
            ib.y += (dy / d) * push * 0.82 - (Math.abs(dy) < 2.5 ? 3 : 0);
          }
        }
      }
    }

    for (var j = 0; j < items.length; j++) {
      _bannerPos.set(items[j].u.id, items[j]);
    }
  }

  function drawBanner(u) {
    if (!_E || !u.alive || (u.hidden && u.side !== 'ming')) return;
    var pos = _bannerPos.get(u.id);
    if (!pos) return;

    var ctx = _E.ctx(), sel = _E.sel(), state = _E.state(), CFG = _E.CFG();
    var Icons = root.TMBattleUI && root.TMBattleUI.Icons;
    var Input = root.TMBattleUI && root.TMBattleUI.Input;
    var isSel = sel.has(u.id);
    var isInspected = Input && Input.ui.inspectEnemyId === u.id;
    var isRetHi = Input && Input.ui.hoverRetinueId && (u.id === Input.ui.hoverRetinueId || u.commander === Input.ui.hoverRetinueId);
    var isHover = state.hover === u || isRetHi;
    var isMing = u.side === 'ming', isEmp = !!u.emperor, isHero = !!(u._hero || u.emperor);
    var bx = pos.x, by = pos.y, r = pos.r;
    var now = performance.now();

    var sideRing = isEmp ? '#e2b84c' : isMing ? '#3fa85e' : '#c43e30';
    var wx = Icons ? Icons.wuxingFor(u) : { color: sideRing, bright: sideRing };
    var focusVis = isSel || isHover || isInspected || isHero || u._inMelee || u._charging || u.state === 'rout' || u._dueling || u._losBlocked;

    ctx.save();
    ctx.globalAlpha = u.hidden ? 0.56 : u.state === 'rout' ? 0.72 : (focusVis ? 1 : 0.76);

    if (isSel || isInspected || isHover) {
      ctx.strokeStyle = isInspected ? 'rgba(134,196,244,.95)' : (isSel ? 'rgba(255,240,180,.96)' : 'rgba(246,223,158,.72)');
      ctx.lineWidth = isSel ? 2.4 : 1.6;
      ctx.beginPath(); ctx.arc(bx, by, r + 4, 0, Math.PI * 2); ctx.stroke();
    }

    if (isHero && pos.majorHero) {
      ctx.fillStyle = 'rgba(0,0,0,.38)';
      ctx.beginPath(); ctx.arc(bx, by + 2.5, r + 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(14,11,8,.94)';
      ctx.beginPath(); ctx.arc(bx, by, r + 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(202,164,92,.62)'; ctx.lineWidth = 1.15;
      ctx.beginPath(); ctx.arc(bx, by, r + 2.3, 0, Math.PI * 2); ctx.stroke();

      var portImg = Icons ? Icons.getUnitCanvasPortrait(u) : null;
      ctx.save();
      ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = '#221810';
      ctx.fillRect(bx - r, by - r, r * 2, r * 2);
      if (portImg) {
        var iw = portImg.naturalWidth || portImg.width, ih = portImg.naturalHeight || portImg.height;
        var sCrop = Math.min(iw, ih);
        ctx.drawImage(portImg, (iw - sCrop) * 0.5, 0, sCrop, sCrop, bx - r, by - r, r * 2, r * 2);
      } else {
        ctx.fillStyle = '#f4dfb0';
        ctx.font = '600 ' + Math.round(r * 0.95) + 'px "TM-WenKai",serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(isEmp ? '御' : ((u.gen && u.gen.n) ? u.gen.n.charAt(0) : '将'), bx, by + 1);
        ctx.textBaseline = 'alphabetic';
      }
      ctx.restore();

      ctx.strokeStyle = 'rgba(0,0,0,.65)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.stroke();
      var hpFrac = clamp(u.soldiers / (u.soldiers0 || 1), 0, 1);
      ctx.strokeStyle = sideRing; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(bx, by, r, -Math.PI * 0.5, -Math.PI * 0.5 + hpFrac * Math.PI * 2); ctx.stroke();

      var subR = 6.5;
      ctx.fillStyle = '#120d09';
      ctx.beginPath(); ctx.arc(bx, by + r + 2, subR + 1, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = wx.color;
      ctx.beginPath(); ctx.arc(bx, by + r + 2, subR, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff9ec';
      ctx.font = '600 8px "TM-WenKai",serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(isEmp ? '御' : wx.cn, bx, by + r + 2.5);
      ctx.textBaseline = 'alphabetic';
    } else {
      ctx.fillStyle = focusVis ? 'rgba(11,10,9,.88)' : 'rgba(11,10,9,.72)';
      ctx.beginPath(); ctx.arc(bx, by, r + 1.0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = sideRing;
      ctx.lineWidth = isSel ? 2.1 : 1.45;
      ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.stroke();

      if (isHero) {
        ctx.fillStyle = '#f6df9e';
        ctx.font = '600 9px "TM-WenKai",serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText((u.gen && u.gen.n) ? u.gen.n.charAt(0) : '将', bx, by + 0.5);
        ctx.textBaseline = 'alphabetic';
      } else {
        drawMiniWeapon(ctx, Icons ? Icons.unitKind(u) : 'sword', bx, by, r, '#f8f2e4');
      }

      // 全战三国实机极简悬空薄血条（无厚重黑方框！）
      var bw = r * 2.15;
      var barX = bx - bw * 0.5, barY = by + r + 2.5;
      var hpR = clamp(u.soldiers / (u.soldiers0 || 1), 0, 1);
      var morR = clamp((Number.isFinite(u.mor) ? u.mor : 70) / 100, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,.62)';
      ctx.fillRect(barX, barY, bw, 2.2);
      ctx.fillStyle = isMing ? '#58cf76' : '#e25040';
      ctx.fillRect(barX, barY, bw * hpR, 2.2);
      if (focusVis || morR < 0.52) {
        ctx.fillStyle = morR > 0.55 ? 'rgba(236,227,206,.75)' : (morR > CFG.shakenAt / 100 ? '#e8bc52' : '#ff5442');
        ctx.fillRect(barX, barY + 2.6, bw * morR, 1.3);
      }
    }

    // 全状态头顶微标：溃逃白旗 / 白刃或动摇红三角 / 射界受阻 / 弹尽 / 单挑 / 冲锋 / 行军 / 齐射 / 拒马 / 隐伏
    var ty = by - r - 11;
    var isMoving = !u._inMelee && u.state !== 'rout' && ((u._vSpd || 0) > 14 || (u.tx != null && Math.hypot(u.x - u.tx, u.y - u.ty) > 36 && state.phase === 'battle'));
    var isFiring = !u._inMelee && u.state !== 'rout' && _E.isShooter(u) && !u._meleeMode && (u._fcd || 0) > 0.05;
    var isBraced = !u._inMelee && u.state !== 'rout' && !isMoving && (u.stance === 'hold' || u.stance === 'square' || u._wallUntil > state.time);
    var isAmmoOut = !u._inMelee && u.state !== 'rout' && _E.isShooter(u) && u.ammo <= 0;

    if (u.state === 'rout') {
      var fp = 0.65 + 0.35 * Math.sin(now / 110);
      ctx.fillStyle = 'rgba(208,42,32,' + fp.toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(bx, ty + 1, 7.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff5ee'; ctx.lineWidth = 1.1; ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '700 9px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('⚑', bx, ty + 1.5);
      ctx.textBaseline = 'alphabetic';
    } else if (u._dueling || u._duelSeeking) {
      ctx.fillStyle = 'rgba(182,118,22,.96)';
      ctx.beginPath(); ctx.arc(bx, ty + 1, 7.8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff0b2'; ctx.lineWidth = 1.25; ctx.stroke();
      ctx.fillStyle = '#fff8dc';
      ctx.font = '700 9px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('⚔', bx, ty + 1.5);
      ctx.textBaseline = 'alphabetic';
    } else if (u._inMelee || (Number.isFinite(u.mor) && u.mor < CFG.shakenAt + 6)) {
      ctx.fillStyle = u._inMelee ? 'rgba(196,46,32,.95)' : 'rgba(214,126,32,.95)';
      ctx.beginPath();
      ctx.moveTo(bx, ty - 5.5); ctx.lineTo(bx + 7, ty + 5.5); ctx.lineTo(bx - 7, ty + 5.5);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#ffd6cc'; ctx.lineWidth = 0.85; ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '700 8px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(u._inMelee ? '⚔' : '!', bx, ty + 2);
      ctx.textBaseline = 'alphabetic';
    } else if (u._losBlocked || isAmmoOut || u._charging || isFiring || isMoving || isBraced || u.hidden) {
      var badgeCol = u._losBlocked ? '#f0a848'
        : isAmmoOut ? '#e85a4a'
        : u._charging ? '#ffad42'
        : isFiring ? '#ffd86b'
        : isMoving ? '#66e28a'
        : isBraced ? '#86e2d0'
        : '#86d8a6';
      var glyph = u._losBlocked ? '阻'
        : isAmmoOut ? '尽'
        : u._charging ? '»'
        : isFiring ? '➹'
        : isMoving ? '▸'
        : isBraced ? '⛨'
        : '伏';
      ctx.fillStyle = 'rgba(11,9,8,.90)';
      ctx.beginPath(); ctx.arc(bx, ty + 1, 6.8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = badgeCol; ctx.lineWidth = 1.1; ctx.stroke();
      ctx.fillStyle = badgeCol;
      ctx.font = '700 8.5px "TM-WenKai",sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(glyph, bx, ty + 1.4);
      ctx.textBaseline = 'alphabetic';
    }

    if (isHover || isInspected || (isSel && sel.size <= 2)) {
      var stateTag = u.state === 'rout' ? ' · 溃逃'
        : u._dueling ? ' · 斗将'
        : u._duelSeeking ? ' · 赴战'
        : u._losBlocked ? ' · 射界受阻'
        : isAmmoOut ? ' · 弹尽'
        : u._inMelee ? ' · 搏杀'
        : u._charging ? ' · 冲锋'
        : isFiring ? ' · 齐射'
        : isMoving ? (u._syncSpd > 0 ? ' · 锁阵齐步' : ' · 行军')
        : isBraced ? ((u.stance === 'hold' && (u.sub === 'sword' || u.type === 'guard')) ? ' · 盾墙' : ' · 拒守') : '';
      var label = u.name + ' · ' + u.soldiers + stateTag;
      ctx.font = '500 11px "TM-WenKai","KaiTi",serif';
      var tw = Math.max(68, ctx.measureText(label).width + 14);
      var lx = bx - tw * 0.5, ly = by - r - 35;
      ctx.fillStyle = 'rgba(11,9,8,.92)';
      rrect(ctx, lx, ly, tw, 16, 2);
      ctx.fill();
      ctx.strokeStyle = isInspected ? 'rgba(134,196,244,.72)' : 'rgba(218,178,100,.68)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.fillStyle = '#fbf2de';
      ctx.textAlign = 'center';
      ctx.fillText(label, bx, ly + 11.8);
    }

    if (u.wobble && isMing && !u._resolved) {
      var pp = 0.45 + 0.55 * Math.sin(now / 260);
      ctx.strokeStyle = 'rgba(246,204,104,' + pp.toFixed(2) + ')';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(bx, by, r + 6, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  // ==================== ⑥ 3D / 2.5D 屏幕空间战术命令叠层（流光行军丝带 + 进攻红弧 + 射界 + 路径点 + 拖线虚影） ====================
  function drawFiringArc(ctx, u, subtle) {
    if (!_E.isShooter(u)) return;
    var R = _E.rng(u);
    if (!R || R < 30) return;
    var halfArc = (u.sub === 'horse' || u.type === 'bow') ? (u.sub === 'musket' ? 0.56 : 0.74) : 0.46;
    var steps = 18;
    var pts = [];
    var origin = _E.w2s(u.x, u.y);
    if (scrOff(origin)) return;
    pts.push(origin);
    for (var i = 0; i <= steps; i++) {
      var a = u.facing - halfArc + (i / steps) * halfArc * 2;
      var sp = _E.w2s(u.x + Math.cos(a) * R, u.y + Math.sin(a) * R);
      if (!scrOff(sp)) pts.push(sp);
    }
    if (pts.length < 4) return;
    var isHold = !!u._holdFire;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
    ctx.closePath();
    ctx.fillStyle = isHold ? 'rgba(218,162,74,.08)' : (subtle ? 'rgba(84,186,120,.08)' : 'rgba(92,204,132,.15)');
    ctx.fill();
    ctx.strokeStyle = isHold ? 'rgba(232,178,86,.52)' : (subtle ? 'rgba(110,214,146,.36)' : 'rgba(130,238,164,.74)');
    ctx.lineWidth = subtle ? 1.1 : 1.7;
    ctx.setLineDash([8, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 全战三国流光命令路径丝带（带等距流动箭头）
  function drawOrderRibbon(ctx, pts, color, width, isAttack, now) {
    if (pts.length < 2) return;
    ctx.save();
    // 柔光底衬
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = width + 4.5;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();

    // 核心锐线
    ctx.globalAlpha = 0.94;
    ctx.lineWidth = width;
    if (!isAttack) {
      ctx.setLineDash([12, 6]);
      ctx.lineDashOffset = -((now / 32) % 18);
    }
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var j = 1; j < pts.length; j++) ctx.lineTo(pts[j].x, pts[j].y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;

    // 沿路径绘制动画流动箭头（直观展示行军/冲锋方向）
    var last = pts[pts.length - 1], prev = pts[pts.length - 2];
    var endAng = Math.atan2(last.y - prev.y, last.x - prev.x);
    ctx.fillStyle = color;
    drawChevron(ctx, last.x, last.y, endAng, isAttack ? 8.5 : 7);

    var pulseT = ((now * 0.0012) % 1);
    var segIdx = Math.min(pts.length - 2, Math.floor(pulseT * (pts.length - 1)));
    var localT = pulseT * (pts.length - 1) - segIdx;
    var pA = pts[segIdx], pB = pts[segIdx + 1];
    if (Math.hypot(pB.x - pA.x, pB.y - pA.y) > 28) {
      var mx = pA.x + (pB.x - pA.x) * localT, my = pA.y + (pB.y - pA.y) * localT;
      ctx.globalAlpha = 0.85;
      drawChevron(ctx, mx, my, Math.atan2(pB.y - pA.y, pB.x - pA.x), 5.5);
    }
    ctx.restore();
  }

  function drawCmdOverlay() {
    if (!_E) return;
    var ctx = _E.ctx(), state = _E.state(), sel = _E.sel(), units = _E.units(), NAV = _E.NAV();
    var Input = root.TMBattleUI && root.TMBattleUI.Input;
    var Icons = root.TMBattleUI && root.TMBattleUI.Icons;
    var overlayAll = Input && Input.isOverlayOn();
    var now = performance.now();

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.textAlign = 'center';

    if (state.box) {
      var bx, by, bw, bh;
      if (state.box.sx0 != null) {
        bx = Math.min(state.box.sx0, state.box.sx1);
        by = Math.min(state.box.sy0, state.box.sy1);
        bw = Math.abs(state.box.sx1 - state.box.sx0);
        bh = Math.abs(state.box.sy1 - state.box.sy0);
      } else {
        var a = _E.w2s(state.box.a.x, state.box.a.y), b = _E.w2s(state.box.b.x, state.box.b.y);
        if (!scrOff(a) && !scrOff(b)) {
          bx = Math.min(a.x, b.x); by = Math.min(a.y, b.y);
          bw = Math.abs(a.x - b.x); bh = Math.abs(a.y - b.y);
        }
      }
      if (bx != null) {
        ctx.fillStyle = 'rgba(116,220,142,.12)';
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = 'rgba(156,242,178,.92)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(bx, by, bw, bh);
      }
    }

    var showList = overlayAll
      ? units.filter(function (u) { return u.alive && u.side === 'ming' && u.state !== 'rout'; })
      : [...sel].map(_E.byId).filter(function (u) { return u && u.alive; });

    if (state.hover && state.hover.alive && state.hover.side === 'ming' && !sel.has(state.hover.id) && _E.isShooter(state.hover)) {
      drawFiringArc(ctx, state.hover, true);
    }

    for (var i = 0; i < showList.length; i++) {
      var u = showList[i];
      var isSelected = sel.has(u.id);
      var wh = _E.tokenWH(u);

      if (_E.isShooter(u)) drawFiringArc(ctx, u, !isSelected);

      var fp = projectFootprint(u.x, u.y, u.facing, wh.W0 * 0.56, wh.D0 * 0.56);
      if (fp) {
        drawPoly(ctx, fp.poly);
        ctx.fillStyle = isSelected ? 'rgba(98,224,136,.12)' : 'rgba(186,216,160,.06)';
        ctx.fill();
        ctx.strokeStyle = isSelected ? 'rgba(126,246,162,.95)' : 'rgba(196,222,164,.45)';
        ctx.lineWidth = isSelected ? 2.0 : 1.1;
        ctx.stroke();
        if (isSelected && !scrOff(fp.tip) && !scrOff(fp.fMid)) {
          ctx.fillStyle = 'rgba(140,252,174,.95)';
          drawChevron(ctx, fp.tip.x, fp.tip.y, Math.atan2(fp.tip.y - fp.fMid.y, fp.tip.x - fp.fMid.x), 6.5);
        }
      }

      var tgt = u.order === 'attack' ? _E.byId(u.target) : null;
      var adj = u._navStatus === 'adjusted' && u._navGoal;
      var tx = tgt ? tgt.x : adj ? adj.x : u.tx;
      var ty = tgt ? tgt.y : adj ? adj.y : u.ty;
      var s0 = _E.w2s(u.x, u.y);

      if (tx != null && !scrOff(s0)) {
        var d0 = _E.w2s(tx, ty);
        if (!scrOff(d0)) {
          var lineCol = u._navStatus === 'blocked' ? '#ee604c'
            : tgt ? (_E.isShooter(u) ? '#f4ba48' : '#e84838')
            : (u.stance === 'charge' ? '#f6be52' : '#6ee896');
          var pathPts = [s0];
          if (NAV && u._navRoute && u._navRoute.length) {
            for (var r = u._navCursor || 1; r < u._navRoute.length; r++) {
              var rp = _E.w2s(u._navRoute[r].x, u._navRoute[r].y);
              if (!scrOff(rp)) pathPts.push(rp);
            }
          } else {
            pathPts.push(d0);
          }
          drawOrderRibbon(ctx, pathPts, lineCol, isSelected ? 2.5 : 1.4, !!tgt, now);

          if (!tgt) {
            var dfp = projectFootprint(tx, ty, u._faceOnArrive != null ? u._faceOnArrive : u.facing, wh.W0 * 0.54, wh.D0 * 0.54);
            if (dfp) {
              drawPoly(ctx, dfp.poly);
              ctx.fillStyle = u.stance === 'charge' ? 'rgba(246,190,82,.14)' : 'rgba(110,232,150,.14)';
              ctx.fill();
              ctx.strokeStyle = lineCol;
              ctx.lineWidth = 1.6;
              ctx.stroke();
              if (!scrOff(dfp.tip) && !scrOff(dfp.fMid)) {
                ctx.fillStyle = lineCol;
                drawChevron(ctx, dfp.tip.x, dfp.tip.y, Math.atan2(dfp.tip.y - dfp.fMid.y, dfp.tip.x - dfp.fMid.x), 6.5);
              }
            }
          }

          if (u._waypoints && u._waypoints.length) {
            var prevScr = d0;
            for (var w = 0; w < u._waypoints.length; w++) {
              var wp = u._waypoints[w];
              var ws = _E.w2s(wp.x, wp.y);
              if (scrOff(ws)) continue;
              ctx.strokeStyle = wp.target ? 'rgba(236,84,66,.82)' : 'rgba(246,214,128,.85)';
              ctx.lineWidth = 1.8;
              ctx.setLineDash([5, 5]);
              ctx.beginPath(); ctx.moveTo(prevScr.x, prevScr.y); ctx.lineTo(ws.x, ws.y); ctx.stroke();
              ctx.setLineDash([]);
              ctx.fillStyle = '#120e0a';
              ctx.beginPath(); ctx.arc(ws.x, ws.y, 8, 0, Math.PI * 2); ctx.fill();
              ctx.strokeStyle = '#f6df9e'; ctx.lineWidth = 1.3; ctx.stroke();
              ctx.fillStyle = '#f6df9e';
              ctx.font = '600 9.5px "TM-WenKai",serif';
              ctx.fillText(String(w + 2), ws.x, ws.y + 3.5);
              prevScr = ws;
            }
          }
        }
      }
    }

    var lockedFoes = new Set();
    for (var id of sel) {
      var su = _E.byId(id);
      if (su && su.alive && su.order === 'attack') {
        var ft = _E.byId(su.target);
        if (ft && ft.alive) lockedFoes.add(ft);
      }
    }
    lockedFoes.forEach(function (ft) {
      var wh2 = _E.tokenWH(ft);
      var fpf = projectFootprint(ft.x, ft.y, ft.facing, wh2.W0 * 0.56, wh2.D0 * 0.56);
      if (fpf) {
        var pAlpha = (0.58 + 0.36 * Math.sin(now / 150)).toFixed(2);
        drawPoly(ctx, fpf.poly);
        ctx.fillStyle = 'rgba(226,64,50,.15)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(244,82,66,' + pAlpha + ')';
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
    });

    var prev = Input && Input.ui.dragPreview;
    if (prev && prev.slots && prev.slots.length) {
      if (prev.line) {
        var la = _E.w2s(prev.line.a.x, prev.line.a.y), lb = _E.w2s(prev.line.b.x, prev.line.b.y);
        if (!scrOff(la) && !scrOff(lb)) {
          ctx.strokeStyle = 'rgba(246,223,158,.82)';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([8, 5]);
          ctx.beginPath(); ctx.moveTo(la.x, la.y); ctx.lineTo(lb.x, lb.y); ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      for (var k = 0; k < prev.slots.length; k++) {
        var sl = prev.slots[k];
        var gfp = projectFootprint(sl.x, sl.y, sl.face, sl.W0 * 0.54, sl.D0 * 0.54);
        if (!gfp) continue;
        var swx = Icons ? Icons.wuxingFor(sl.u) : { rgb: '116,226,148', bright: '#9ef2b8' };
        drawPoly(ctx, gfp.poly);
        ctx.fillStyle = 'rgba(' + (swx.rgb || '116,226,148') + ',.24)';
        ctx.fill();
        ctx.strokeStyle = swx.bright || '#9ef2b8';
        ctx.lineWidth = 2;
        ctx.stroke();
        if (!scrOff(gfp.tip) && !scrOff(gfp.fMid)) {
          ctx.fillStyle = '#fff3cf';
          drawChevron(ctx, gfp.tip.x, gfp.tip.y, Math.atan2(gfp.tip.y - gfp.fMid.y, gfp.tip.x - gfp.fMid.x), 7.5);
        }
      }
      if (prev.cursor) {
        var ti = TERR_TAG[prev.terr] || TERR_TAG.plain;
        var modeTxt = prev.kind === 'alt'
          ? (prev.rotate ? '整编旋转' : '整编平移（按Ctrl旋转）')
          : ((prev.slots[0].form === 'wide' ? '宽横阵' : prev.slots[0].form === 'column' ? '密纵阵' : '常阵') + ' · 按Ctrl翻转朝向');
        var line1 = modeTxt + ' · ' + prev.slots.length + ' 阵';
        var line2 = ti.t + '：' + ti.sub;
        ctx.font = '600 11.5px "TM-WenKai",serif';
        var pw = Math.max(ctx.measureText(line1).width, ctx.measureText(line2).width) + 22;
        var px = clamp(prev.cursor.x + 18, 12, _E.W() - pw - 12);
        var py = clamp(prev.cursor.y - 46, 12, _E.H() - 50);
        ctx.fillStyle = 'rgba(11,9,8,.92)';
        rrect(ctx, px, py, pw, 38, 3);
        ctx.fill();
        ctx.strokeStyle = 'rgba(207,163,86,.72)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.textAlign = 'left';
        ctx.fillStyle = '#f6df9e';
        ctx.fillText(line1, px + 10, py + 15);
        ctx.fillStyle = ti.col;
        ctx.font = '400 10.5px "TM-WenKai",serif';
        ctx.fillText(line2, px + 10, py + 30);
      }
    }
    ctx.restore();
  }

  // ==================== ⑦ 右下宣纸水墨沙盘舆图 ====================
  function mountMinimap(canvasEl) {
    _mmCanvas = canvasEl;
    if (!_mmCanvas) return;
    if (_mmCanvas._twWired) return;
    _mmCanvas._twWired = true;

    function mmToWorld(e) {
      var rect = _mmCanvas.getBoundingClientRect();
      var WORLD = _E.WORLD();
      var u = (e.clientX - rect.left) / Math.max(1, rect.width);
      if (_E.is3D()) u = 1 - u;
      return {
        x: clamp(u * WORLD.w, 60, WORLD.w - 60),
        y: clamp((e.clientY - rect.top) / Math.max(1, rect.height) * WORLD.h, 60, WORLD.h - 60)
      };
    }

    _mmCanvas.addEventListener('pointerdown', function (e) {
      e.stopPropagation();
      var wp = mmToWorld(e);
      if (e.button === 2) {
        if (root.TMBattleUI && root.TMBattleUI.Input) {
          root.TMBattleUI.Input.issueOrderAt(wp, { shift: e.shiftKey });
        }
        return;
      }
      _mmDrag = true;
      _E.cam()._goal = null;
      _E.cam().x = wp.x; _E.cam().y = wp.y;
      _E.clampCam();
      try { _mmCanvas.setPointerCapture(e.pointerId); } catch (_) { /* optional */ }
    });
    _mmCanvas.addEventListener('pointermove', function (e) {
      if (!_mmDrag) return;
      var wp = mmToWorld(e);
      _E.cam().x = wp.x; _E.cam().y = wp.y;
      _E.clampCam();
    });
    _mmCanvas.addEventListener('pointerup', function () { _mmDrag = false; });
    _mmCanvas.addEventListener('pointercancel', function () { _mmDrag = false; });
    _mmCanvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  function renderRadarCanvas(canvasEl, isComposePreview) {
    if (!_E || !canvasEl) return;
    var rect = canvasEl.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cw = Math.round(rect.width * dpr), ch = Math.round(rect.height * dpr);
    if (canvasEl.width !== cw || canvasEl.height !== ch) {
      canvasEl.width = cw; canvasEl.height = ch;
    }
    var c = canvasEl.getContext('2d');
    c.save();
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    var mw = rect.width, mh = rect.height;
    var WORLD = _E.WORLD(), TERR = _E.TERR(), MAP = _E.MAP(), units = _E.units(), sel = _E.sel(), state = _E.state();
    var sx = mw / WORLD.w, sy = mh / WORLD.h;
    var flipX = !isComposePreview && _E.is3D();
    var mapX = function (wx) { return flipX ? (mw - wx * sx) : (wx * sx); };
    var now = performance.now();

    var parch = (TERR && TERR.tactical && root.TMBattleLandscape && root.TMBattleLandscape.bakeParchmentMinimap)
      ? root.TMBattleLandscape.bakeParchmentMinimap(TERR.tactical)
      : null;
    if (parch) {
      if (flipX) { c.save(); c.translate(mw, 0); c.scale(-1, 1); c.drawImage(parch, 0, 0, mw, mh); c.restore(); }
      else c.drawImage(parch, 0, 0, mw, mh);
    } else {
      c.fillStyle = '#e7dfce';
      c.fillRect(0, 0, mw, mh);
      var tc = _E.terrainCanvas();
      if (tc) {
        c.globalAlpha = 0.72;
        if (flipX) { c.save(); c.translate(mw, 0); c.scale(-1, 1); c.drawImage(tc, 0, 0, mw, mh); c.restore(); }
        else c.drawImage(tc, 0, 0, mw, mh);
        c.globalAlpha = 1;
      }
    }

    if (MAP && MAP._objs) {
      var pp = 0.55 + 0.45 * Math.sin(now / 420);
      for (var k = 0; k < MAP._objs.length; k++) {
        var o = MAP._objs[k];
        var so = (state.objs && state.objs[k]) || (k === 0 ? (state.obj || {}) : {});
        c.strokeStyle = so.owner === 'ming' ? '#248f48' : so.owner === 'jin' ? '#c22e22' : '#7a5a1c';
        c.lineWidth = 1.6;
        c.globalAlpha = 0.6 + 0.4 * pp;
        c.beginPath(); c.arc(mapX(o.x), o.y * sy, 5, 0, Math.PI * 2); c.stroke();
        c.globalAlpha = 1;
      }
    }

    for (var j = 0; j < units.length; j++) {
      var u = units[j];
      if (!u.alive || (u.hidden && u.side !== 'ming')) continue;
      var ux = mapX(u.x), uy = u.y * sy;
      if (u._inMelee && u.state !== 'rout') {
        var cp = (now / 460 + j) % 1;
        c.strokeStyle = 'rgba(208,48,34,' + (0.85 * (1 - cp)).toFixed(2) + ')';
        c.lineWidth = 1.2;
        c.beginPath(); c.arc(ux, uy, 2.5 + cp * 5.5, 0, Math.PI * 2); c.stroke();
      }
      if (u.emperor) {
        c.save(); c.translate(ux, uy); c.rotate(Math.PI / 4);
        c.fillStyle = '#c89218'; c.fillRect(-3.4, -3.4, 6.8, 6.8);
        c.strokeStyle = '#1c1208'; c.lineWidth = 0.9; c.strokeRect(-3.4, -3.4, 6.8, 6.8);
        c.restore();
        continue;
      }
      c.save();
      c.translate(ux, uy);
      c.rotate(flipX ? (-u.facing - Math.PI * 0.5) : (u.facing + Math.PI * 0.5));
      c.globalAlpha = u.state === 'rout' ? 0.45 : (u.hidden ? 0.55 : 0.96);
      var rw = u._hero ? 3.8 : 5.4, rh = u._hero ? 3.8 : 2.8;
      c.fillStyle = u.side === 'ming' ? '#259c4d' : '#cc3328';
      c.fillRect(-rw * 0.5, -rh * 0.5, rw, rh);
      if (!isComposePreview && u.side === 'ming' && sel.has(u.id)) {
        c.strokeStyle = '#fff7d4'; c.lineWidth = 1.2;
        c.strokeRect(-rw * 0.5 - 1, -rh * 0.5 - 1, rw + 2, rh + 2);
      } else {
        c.strokeStyle = 'rgba(18,14,10,.55)'; c.lineWidth = 0.6;
        c.strokeRect(-rw * 0.5, -rh * 0.5, rw, rh);
      }
      c.restore();
    }

    if (!isComposePreview) {
      var R3D = _E.R3D(), W = _E.W(), H = _E.H(), cam = _E.cam();
      c.strokeStyle = 'rgba(36,26,16,.72)';
      c.lineWidth = 1.25;
      if (_E.is3D() && R3D && R3D.ready) {
        var corners = [[0, 70], [W, 70], [W, H * 0.82], [0, H * 0.82]].map(function (pt) { return R3D.unproject(pt[0], pt[1]); });
        c.beginPath();
        corners.forEach(function (pt, idx) {
          var px = clamp(mapX(pt.x), 0, mw), py = clamp(pt.y * sy, 0, mh);
          if (idx === 0) c.moveTo(px, py); else c.lineTo(px, py);
        });
        c.closePath();
        c.fillStyle = 'rgba(255,250,234,.14)';
        c.fill();
        c.stroke();
      } else {
        var l = (cam.x - W * 0.5 / cam.zoom) * sx, t = (cam.y - H * 0.5 / cam.zoom) * sy;
        c.strokeRect(l, t, (W / cam.zoom) * sx, (H / cam.zoom) * sy);
      }
    }

    c.restore();
  }

  function drawMinimap() {
    if (!_mmCanvas) return;
    var box = document.getElementById('twRadarBox');
    if (box && box.classList.contains('shut')) return;
    renderRadarCanvas(_mmCanvas, false);
  }

  // 像素级精准点选：优先命中头顶圆徽/主将头像 → 3D 士兵剪影与贴地矩形 → 旋转世界矩形（绝不误选后排！）
  function pointInQuad(px, py, q) {
    var inside = false;
    for (var i = 0, j = q.length - 1; i < q.length; j = i++) {
      var xi = q[i].x, yi = q[i].y, xj = q[j].x, yj = q[j].y;
      if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / ((yj - yi) || 1e-6) + xi)) inside = !inside;
    }
    return inside;
  }

  function bannerAtScreen(sx, sy) {
    var best = null, bestScore = 1e9;
    _bannerPos.forEach(function (pos) {
      var d = Math.hypot(sx - pos.x, sy - pos.y);
      var hitR = pos.r + 7.5;
      if (d <= hitR) {
        // 距离圆心越近且优先级越靠前（选中/主将）优先
        var sc = d - (pos.majorHero ? 3 : 0);
        if (sc < bestScore) { bestScore = sc; best = pos.u; }
      }
    });
    return best;
  }

  function unitAtScreen(sx, sy, wp) {
    if (!_E) return null;
    // ① 优先命中头顶悬浮圆徽/主将头像（点击旗标必选中该部队，绝不透射到后方空地！）
    var bHit = bannerAtScreen(sx, sy);
    if (bHit) return bHit;

    var units = _E.units();
    var best = null, bestKey = -1e9;
    // ② 屏幕空间精准命中：部队 3D 贴地投影多边形 + 士兵站立躯干包络（多队重叠时取更靠前 screenY 更大者）
    for (var i = 0; i < units.length; i++) {
      var u = units[i];
      if (!u.alive || (u.hidden && u.side !== 'ming')) continue;
      var wh = _E.tokenWH(u);
      var fp = projectFootprint(u.x, u.y, u.facing, wh.W0 * 0.58, wh.D0 * 0.64);
      var body = proj3(u.x, u.y, 62);
      var ground = proj3(u.x, u.y, 0);
      if (scrOff(ground)) continue;
      var hit = false;
      if (fp && pointInQuad(sx, sy, fp.poly)) {
        hit = true;
      } else if (!scrOff(body)) {
        // 士兵站立剪影矩形（宽取贴地投影宽度，高覆盖脚底到头顶/枪尖）
        var minX = fp ? Math.min(fp.poly[0].x, fp.poly[1].x, fp.poly[2].x, fp.poly[3].x) - 6 : ground.x - 18;
        var maxX = fp ? Math.max(fp.poly[0].x, fp.poly[1].x, fp.poly[2].x, fp.poly[3].x) + 6 : ground.x + 18;
        var minY = Math.min(body.y - 10, fp ? Math.min(fp.poly[0].y, fp.poly[1].y, fp.poly[2].y, fp.poly[3].y) - 8 : ground.y - 22);
        var maxY = Math.max(ground.y + 8, fp ? Math.max(fp.poly[0].y, fp.poly[1].y, fp.poly[2].y, fp.poly[3].y) + 6 : ground.y + 12);
        if (sx >= minX && sx <= maxX && sy >= minY && sy <= maxY) hit = true;
      }
      if (hit) {
        // 越靠近屏幕下方（相机更近）且距离中心更近者优先
        var distC = Math.hypot(sx - ground.x, sy - (body && !scrOff(body) ? body.y : ground.y));
        var key = ground.y * 2 - distC * 1.4 + (u.side === 'ming' ? 6 : 0);
        if (key > bestKey) { bestKey = key; best = u; }
      }
    }
    if (best) return best;

    // ③ 精确世界空间旋转足迹矩形兜底（杜绝旧版 260px 盲圆误吸邻近单位）
    if (wp) {
      var bestW = null, bd = 1e9;
      for (var j = 0; j < units.length; j++) {
        var u2 = units[j];
        if (!u2.alive || (u2.hidden && u2.side !== 'ming')) continue;
        var wh2 = _E.tokenWH(u2);
        var dx = wp.x - u2.x, dy = wp.y - u2.y;
        var cf = Math.cos(u2.facing), sf = Math.sin(u2.facing);
        var fwd = Math.abs(dx * cf + dy * sf), lat = Math.abs(-dx * sf + dy * cf);
        if (lat <= wh2.W0 * 0.62 && fwd <= wh2.D0 * 0.68) {
          var d2 = Math.hypot(dx, dy);
          if (d2 < bd) { bd = d2; bestW = u2; }
        }
      }
      if (bestW) return bestW;
    }
    return null;
  }

  function isUnitInScreenBox(u, x0, y0, x1, y1) {
    if (!_E || !u) return false;
    var g = proj3(u.x, u.y, 0);
    if (!scrOff(g) && g.x >= x0 && g.x <= x1 && g.y >= y0 && g.y <= y1) return true;
    var b = proj3(u.x, u.y, 55);
    if (!scrOff(b) && b.x >= x0 && b.x <= x1 && b.y >= y0 && b.y <= y1) return true;
    var bp = _bannerPos.get(u.id);
    if (bp && bp.x >= x0 && bp.x <= x1 && bp.y >= y0 && bp.y <= y1) return true;
    return false;
  }

  function init(bridge) {
    _E = bridge;
    mountMinimap(document.getElementById('twMinimapCanvas'));
  }

  return {
    init: init,
    beginBannerFrame: beginBannerFrame,
    drawUnitGroundStates: drawUnitGroundStates,
    drawRegimentFlags: drawRegimentFlags,
    drawBattleVFX: drawBattleVFX,
    spawnImpactBurst: spawnImpactBurst,
    drawVolleyArcs: drawVolleyArcs,
    drawBanner: drawBanner,
    drawCmdOverlay: drawCmdOverlay,
    drawMinimap: drawMinimap,
    renderRadarCanvas: renderRadarCanvas,
    bannerAtScreen: bannerAtScreen,
    unitAtScreen: unitAtScreen,
    isUnitInScreenBox: isUnitInScreenBox
  };
});
