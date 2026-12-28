/* web/battle/ui/input-camera.js — 《全战：三国》完整镜头、框选、列阵拖线、Alt整编移阵、Shift路径点、锁组与快捷键引擎
 * 完全解耦战斗模拟：仅读写 TMBattleBridge 暴露的单位命令/镜头接口，不触碰战斗公式与确定性随机流。 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.TMBattleUI = root.TMBattleUI || {};
    root.TMBattleUI.Input = api;
  }
})(typeof window === 'object' ? window : globalThis, function (root) {
  'use strict';

  var _E = null; // TMBattleBridge
  var _ui = {
    inspectEnemyId: null,
    tacticalOverlayHold: false,
    tacticalOverlayLock: false,
    overviewActive: false,
    overviewSaved: null,
    sheetOpen: true,
    cinema: false,
    hoverRetinueId: null,
    dragPreview: null,     // { kind: 'line'|'alt', slots:[{u,x,y,face,form,W0,D0}], line:{a,b}, cursor:{x,y}, terr:string }
    activeGroup: null,
    lastRightClick: { t: 0, x: 0, y: 0 },
    lastGroupTap: { n: 0, t: 0 },
    spaceDownAt: 0,
    spaceHeldTriggered: false,
    alerts: []             // { id, title, sub, kind, wx, wy, born }
  };

  // 平滑镜头速度与俯仰状态
  var _camVel = { x: 0, y: 0, yaw: 0, pitch: 0 };
  var _keys = { w: false, s: false, a: false, d: false, q: false, e: false };
  var _pointers = new Map();
  var _press = null;
  var _mode = null; // 'box' | 'ori' | 'altMove' | 'orbit' | 'pan' | 'pinch' | 'placeSingle'
  var _lastPtr = { x: 0, y: 0 };
  var _pinchD = 0;
  var _edge = { x: 0, y: 0 };

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function isOverlayOn() {
    return !!(_ui.tacticalOverlayHold || _ui.tacticalOverlayLock);
  }

  function pushAlert(title, sub, kind, wx, wy) {
    _ui.alerts.unshift({
      id: 'al_' + Date.now() + '_' + ((Math.random() * 999) | 0),
      title: String(title || ''),
      sub: String(sub || ''),
      kind: kind || 'fate',
      wx: Number.isFinite(wx) ? wx : null,
      wy: Number.isFinite(wy) ? wy : null,
      born: performance.now()
    });
    if (_ui.alerts.length > 5) _ui.alerts.length = 5;
    if (root.TMBattleUI && root.TMBattleUI.HUD) root.TMBattleUI.HUD.renderAlerts();
  }

  function flyTo(wx, wy, targetZoom, targetPitch) {
    if (!_E) return;
    var cam = _E.cam();
    var WORLD = _E.WORLD();
    _E.state().follow = false;
    cam._goal = {
      x: clamp(wx, 120, WORLD.w - 120),
      y: clamp(wy, 120, WORLD.h - 120),
      zoom: targetZoom != null ? targetZoom : null,
      pitch: targetPitch != null ? targetPitch : null
    };
  }

  function toggleOverview() {
    if (!_E) return;
    var cam = _E.cam(), WORLD = _E.WORLD(), W = _E.W();
    if (!_ui.overviewActive) {
      _ui.overviewSaved = { x: cam.x, y: cam.y, zoom: cam.zoom, pitch: _E.getCamPitch(), yaw: _E.getCamYaw() };
      _ui.overviewActive = true;
      var fitZoom = clamp((W || 1280) / Math.max(WORLD.w, WORLD.h) * 0.72, 0.045, 0.16);
      flyTo(WORLD.w * 0.5, WORLD.h * 0.5, fitZoom, 1.16);
      _E.setHint('<b>鹰眼战术视角</b>（再按 Tab 飞回原位）');
    } else {
      _ui.overviewActive = false;
      var sv = _ui.overviewSaved;
      if (sv) flyTo(sv.x, sv.y, sv.zoom, sv.pitch);
      _E.setHint('已返回战地视角。');
    }
    if (root.TMBattleUI && root.TMBattleUI.HUD) root.TMBattleUI.HUD.syncTopRightTools();
  }

  function toggleCinema(force) {
    _ui.cinema = typeof force === 'boolean' ? force : !_ui.cinema;
    document.body.classList.toggle('tw-cinema', _ui.cinema);
    if (root.TMBattleUI && root.TMBattleUI.HUD) root.TMBattleUI.HUD.syncTopRightTools();
  }

  function toggleSheet(force) {
    _ui.sheetOpen = typeof force === 'boolean' ? force : !_ui.sheetOpen;
    if (root.TMBattleUI && root.TMBattleUI.HUD) root.TMBattleUI.HUD.renderBottomLeft(true);
  }

  function toggleOverlayLock(force) {
    _ui.tacticalOverlayLock = typeof force === 'boolean' ? force : !_ui.tacticalOverlayLock;
    if (root.TMBattleUI && root.TMBattleUI.HUD) root.TMBattleUI.HUD.syncTopRightTools();
  }

  // 每帧由主循环驱动：顺滑惯性平移（自动对齐相机 Yaw 朝向！）、俯仰与目标飞镜头、路径点推进
  function tickFrame(dt) {
    if (!_E) return;
    var state = _E.state();
    if (state.phase === 'compose') return;
    var cam = _E.cam(), W = _E.W(), WORLD = _E.WORLD();
    var stepDt = Math.min(0.05, dt || 0.016);

    // 1. 键盘 / 边缘平移（严格按当前 camYaw 投影到屏幕上下左右）
    var inX = (_keys.d ? 1 : 0) - (_keys.a ? 1 : 0);
    var inY = (_keys.s ? 1 : 0) - (_keys.w ? 1 : 0);
    if (!inX && !inY && !_press && _edge && (_edge.x || _edge.y)) {
      inX = _edge.x * 0.65;
      inY = _edge.y * 0.65;
    }
    var baseSpd = clamp((W || 1280) * 0.72 / Math.max(0.04, cam.zoom), 620, 7200);
    if (inX || inY) {
      cam._goal = null;
      state.follow = false;
      var is3D = _E.is3D();
      var yaw = _E.getCamYaw();
      // 3D M4.lookAt(eye=[cx+sin(yaw)*dh, cy+cos(yaw)*dh], center, [0,0,1]) 下：
      // 屏幕右向量 = normalize(up × (eye - center)) = (-cos(yaw), +sin(yaw))
      // 屏幕下向量 = (+sin(yaw), +cos(yaw))；2.5D 回退为 (+1,0) / (0,+1)
      var rx = is3D ? -Math.cos(yaw) : 1, ry = is3D ? Math.sin(yaw) : 0;
      var dx = is3D ? Math.sin(yaw) : 0, dy = is3D ? Math.cos(yaw) : 1;
      var mag = Math.hypot(inX, inY) || 1;
      var nx = inX / mag, ny = inY / mag;
      var tx = (rx * nx + dx * ny) * baseSpd;
      var ty = (ry * nx + dy * ny) * baseSpd;
      var k = 1 - Math.exp(-stepDt * 12);
      _camVel.x += (tx - _camVel.x) * k;
      _camVel.y += (ty - _camVel.y) * k;
    } else {
      var decay = Math.exp(-stepDt * 11);
      _camVel.x *= decay;
      _camVel.y *= decay;
      if (Math.abs(_camVel.x) < 1) _camVel.x = 0;
      if (Math.abs(_camVel.y) < 1) _camVel.y = 0;
    }

    if (_camVel.x || _camVel.y) {
      cam.x += _camVel.x * stepDt;
      cam.y += _camVel.y * stepDt;
      _E.clampCam();
    }

    // 2. Q/E 旋转
    var rotIn = (_keys.e ? 1 : 0) - (_keys.q ? 1 : 0);
    if (rotIn) {
      _E.setCamYaw(_E.getCamYaw() + rotIn * 1.45 * stepDt);
    }

    // 3. 平滑飞镜头（含缩放与俯仰角）
    if (cam._goal) {
      var g = cam._goal;
      var fk = 1 - Math.exp(-stepDt * 7.5);
      cam.x += (g.x - cam.x) * fk;
      cam.y += (g.y - cam.y) * fk;
      var donePos = Math.hypot(g.x - cam.x, g.y - cam.y) < 14;
      var doneZoom = true, donePitch = true;
      if (g.zoom != null) {
        cam.zoom += (g.zoom - cam.zoom) * fk;
        doneZoom = Math.abs(g.zoom - cam.zoom) < 0.004;
      }
      if (g.pitch != null) {
        var cp = _E.getCamPitch();
        _E.setCamPitch(cp + (g.pitch - cp) * fk);
        donePitch = Math.abs(g.pitch - cp) < 0.01;
      }
      _E.clampCam();
      if (donePos && doneZoom && donePitch) {
        cam.x = g.x; cam.y = g.y;
        if (g.zoom != null) cam.zoom = g.zoom;
        if (g.pitch != null) _E.setCamPitch(g.pitch);
        cam._goal = null;
        _E.clampCam();
      }
    }

    // 4. 推进 Shift 串联路径点（纯 UI 命令分发，不修改 sim 公式）
    if (state.phase === 'battle' && !state.paused && !state.over) {
      tickWaypoints();
    }

    // 5. 过期急报清理（保留 14 秒）
    var now = performance.now();
    if (_ui.alerts.length && now - _ui.alerts[_ui.alerts.length - 1].born > 14000) {
      _ui.alerts = _ui.alerts.filter(function (a) { return now - a.born <= 14000; });
      if (root.TMBattleUI && root.TMBattleUI.HUD) root.TMBattleUI.HUD.renderAlerts();
    }
  }

  function tickWaypoints() {
    var units = _E.units();
    for (var i = 0; i < units.length; i++) {
      var u = units[i];
      if (!u.alive || u.side !== 'ming' || u.state === 'rout' || !u._waypoints || !u._waypoints.length) continue;
      if (u._inMelee) { u._waypoints.length = 0; continue; }
      if (u.order === 'move' && u.tx != null && u.ty != null) {
        var d = Math.hypot(u.tx - u.x, u.ty - u.y);
        if (d < Math.max(58, _E.rad(u) * 1.15)) {
          var next = u._waypoints.shift();
          if (next) applySingleWaypoint(u, next);
        }
      }
    }
  }

  function applySingleWaypoint(u, wp) {
    var NAV = _E.NAV();
    if (NAV) { NAV.reset(u); u._navNotice = null; u._navStatus = 'waiting'; u._navGoal = null; u._navRoute = []; }
    if (u._duelSeeking) u._duelSeeking = null;
    var shooter = _E.isShooter(u);
    var rangedFire = shooter && !u._meleeMode;
    if (wp.target) {
      var tgt = _E.byId(wp.target);
      if (tgt && tgt.alive) {
        u._syncSpd = 0;
        u.order = 'attack'; u.target = tgt.id; u.tx = tgt.x; u.ty = tgt.y;
        // 远程兵种未开近战模式时默认远程集火，绝不设为近战冲锋；开近战模式(M)则切白刃冲阵！
        if (rangedFire) {
          u._holdFire = false;
          if (u.stance === 'charge') u.stance = 'line';
        } else if (wp.charge || u.type === 'cav') {
          u.stance = 'charge';
        }
        return;
      }
    }
    u.order = 'move'; u.target = null; u.tx = wp.x; u.ty = wp.y;
    u._syncSpd = wp.syncSpd || 0;
    if (wp.face != null) u._faceOnArrive = wp.face;
    if (wp.form !== undefined) u.form = wp.form;
    if (wp.charge && !rangedFire) u.stance = 'charge';
    else if (u.stance !== 'hold' && u.stance !== 'square' && u.stance !== 'loose') u.stance = 'line';
  }

  function lockedGroupMinSpeed(arr) {
    var state = _E.state();
    var lockedGroup = _ui.activeGroup && state.groupLock && state.groupLock[_ui.activeGroup];
    if (!lockedGroup || !arr || arr.length < 2) return 0;
    var minS = 1e9;
    for (var i = 0; i < arr.length; i++) {
      var s = _E.unitSpd(arr[i]);
      if (s > 0 && s < minS) minS = s;
    }
    return minS < 1e8 ? minS : 0;
  }

  // 把世界坐标钳制到己方布阵区（支持新地形部署多边形 + 传统地图南半场）
  function clampToDeploy(u, p) {
    var WORLD = _E.WORLD(), TERR = _E.TERR(), MOTION = _E.MOTION();
    if (MOTION && TERR && TERR.tactical) {
      var tmp = { x: u.x, y: u.y, side: u.side, type: u.type, sub: u.sub, soldiers: u.soldiers };
      MOTION.place(tmp, p);
      return { x: tmp.x, y: tmp.y };
    }
    var x = clamp(p.x, 40, WORLD.w - 40);
    var minY = Math.max(WORLD.h * 0.56, _E.riverYAt ? _E.riverYAt(x) + 75 : WORLD.h * 0.58);
    var y = clamp(p.y, minY, WORLD.h - 45);
    return { x: x, y: y };
  }

  function enemyCentroid() {
    var foes = _E.foes('ming');
    if (!foes.length) return { x: _E.WORLD().w * 0.5, y: _E.WORLD().h * 0.2 };
    var sx = 0, sy = 0;
    for (var i = 0; i < foes.length; i++) { sx += foes[i].x; sy += foes[i].y; }
    return { x: sx / foes.length, y: sy / foes.length };
  }

  // 全战三国式多阵列右键拖线列阵计算：自动前步后射双排 + 按拖拽宽度动态设宽/纵阵 + 朝向敌军（Ctrl 翻转）
  function computeDragFormation(arr, a, b, flipFacing) {
    if (!arr || !arr.length) return [];
    var WORLD = _E.WORLD();
    var dx = b.x - a.x, dy = b.y - a.y;
    var len = Math.hypot(dx, dy) || 1;
    var ux = dx / len, uy = dy / len;
    var nx = -uy, ny = ux; // 线法向量

    // 自动令朝向面向敌军中心（若按住 Ctrl 则反向）
    var ec = enemyCentroid();
    var mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
    var dotEnemy = nx * (ec.x - mx) + ny * (ec.y - my);
    if (dotEnemy < 0) { nx = -nx; ny = -ny; }
    if (flipFacing) { nx = -nx; ny = -ny; }
    var face = Math.atan2(ny, nx);

    // 若同时含近战与远程且总数 >= 4，自动分前排(近战/主将)与后排(弓弩/炮)
    var front = [], back = [];
    for (var i = 0; i < arr.length; i++) {
      var u = arr[i];
      if ((u.type === 'bow' || u.type === 'art') && !(u._hero || u.emperor)) back.push(u);
      else front.push(u);
    }
    var useTwoRanks = front.length >= 2 && back.length >= 1;
    var rows = useTwoRanks ? [front, back] : [arr];

    // 根据单位均摊宽度判断宽横 / 密纵 / 常阵（适配 250 世界宽队列，间距宽松清晰）
    var perW = len / Math.max(1, rows[0].length);
    var autoForm = perW > 420 ? 'wide' : (perW < 210 && arr.length > 1 ? 'column' : null);
    var rankGap = 340;
    var slots = [];

    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      // 稳定排序：御营/重步居中，骑兵靠两翼
      row = row.slice().sort(function (u1, u2) {
        var sc = function (x) { return x.type === 'cav' ? 2 : (x.emperor || x._hero) ? 0 : 1; };
        return sc(u1) - sc(u2);
      });
      // 重排使骑兵分布左右两翼，中军居中
      var ordered = [];
      var leftSide = true;
      for (var k = 0; k < row.length; k++) {
        if (leftSide) ordered.push(row[k]);
        else ordered.unshift(row[k]);
        leftSide = !leftSide;
      }
      var backOff = r * rankGap;
      var rowSpan = r === 0 ? len : Math.max(len * 0.78, ordered.length * 110);
      var rowStartX = mx - ux * (rowSpan * 0.5) - nx * backOff;
      var rowStartY = my - uy * (rowSpan * 0.5) - ny * backOff;

      for (var j = 0; j < ordered.length; j++) {
        var uo = ordered[j];
        var t = ordered.length > 1 ? j / (ordered.length - 1) : 0.5;
        var px = clamp(rowStartX + ux * rowSpan * t, 40, WORLD.w - 40);
        var py = clamp(rowStartY + uy * rowSpan * t, 40, WORLD.h - 40);
        if (_E.state().phase === 'deploy') {
          var cp = clampToDeploy(uo, { x: px, y: py });
          px = cp.x; py = cp.y;
        }
        var wh = _E.tokenWH(uo);
        var fW = autoForm === 'wide' ? wh.W0 * 1.25 : autoForm === 'column' ? wh.W0 * 0.72 : wh.W0;
        var fD = autoForm === 'wide' ? wh.D0 * 0.72 : autoForm === 'column' ? wh.D0 * 1.32 : wh.D0;
        slots.push({ u: uo, x: px, y: py, face: face, form: uo.type === 'art' ? null : autoForm, W0: fW, D0: fD });
      }
    }
    return slots;
  }

  // Alt + 左键拖拽：保持整编相对队形平移，按住 Ctrl 时围绕质心整体旋转
  function computeAltMoveSlots(arr, startWp, curWp, rotateMode) {
    if (!arr || !arr.length) return [];
    var WORLD = _E.WORLD();
    var cx = 0, cy = 0;
    for (var i = 0; i < arr.length; i++) { cx += arr[i].x; cy += arr[i].y; }
    cx /= arr.length; cy /= arr.length;

    var dAng = 0;
    var tx = curWp.x - startWp.x, ty = curWp.y - startWp.y;
    if (rotateMode) {
      dAng = Math.atan2(curWp.y - cy, curWp.x - cx) - Math.atan2(startWp.y - cy, startWp.x - cx);
      tx = 0; ty = 0;
    }
    var cs = Math.cos(dAng), sn = Math.sin(dAng);
    var slots = [];
    for (var j = 0; j < arr.length; j++) {
      var u = arr[j];
      var ox = u.x - cx, oy = u.y - cy;
      var rx = ox * cs - oy * sn, ry = ox * sn + oy * cs;
      var px = clamp(cx + rx + tx, 40, WORLD.w - 40);
      var py = clamp(cy + ry + ty, 40, WORLD.h - 40);
      if (_E.state().phase === 'deploy') {
        var cp = clampToDeploy(u, { x: px, y: py });
        px = cp.x; py = cp.y;
      }
      var wh = _E.tokenWH(u);
      slots.push({ u: u, x: px, y: py, face: u.facing + dAng, form: u.form, W0: wh.W0, D0: wh.D0 });
    }
    return slots;
  }

  // 下发整套列阵/移阵结果（布阵阶段直接落位，战斗阶段行军或串联 Shift 路径点）
  function commitFormationSlots(slots, appendShift, isCharge) {
    if (!slots || !slots.length) return;
    var state = _E.state(), NAV = _E.NAV();
    if (state.phase === 'deploy') {
      for (var i = 0; i < slots.length; i++) {
        var s = slots[i];
        var cp = clampToDeploy(s.u, { x: s.x, y: s.y });
        s.u.x = cp.x; s.u.y = cp.y;
        s.u.facing = s.face;
        if (s.form !== undefined && s.u.type !== 'art') s.u.form = s.form;
      }
      _E.spawnFx('movemark', slots[0].x, slots[0].y);
      _E.setHint('<b>列阵布位</b>：已重排 ' + slots.length + ' 阵位置与朝向。');
      return;
    }
    var syncSpd = isCharge ? 0 : lockedGroupMinSpeed(slots.map(function (s) { return s.u; }));
    for (var j = 0; j < slots.length; j++) {
      var sl = slots[j], u = sl.u;
      if (u.hidden) u._forceReveal = true;
      var wp = { x: sl.x, y: sl.y, face: sl.face, form: sl.form, charge: !!isCharge, syncSpd: syncSpd };
      if (appendShift && u.order === 'move' && u.tx != null) {
        u._waypoints = u._waypoints || [];
        u._waypoints.push(wp);
      } else {
        u._waypoints = [];
        applySingleWaypoint(u, wp);
      }
    }
    var mid = slots[(slots.length / 2) | 0];
    _E.spawnFx('movemark', mid.x, mid.y);
    _E.setHint(appendShift ? '<b>路径点已串联</b>：到达前点后自动续行。' : (syncSpd > 0 ? '<b>锁阵齐步</b>：整编按最慢速率保持阵形推进。' : '<b>依线列阵</b>：三军按令整队展开。'));
  }

  // 一键布阵预设（中军横阵 / 鹤翼包抄 / 锋矢突阵 / 固守方阵）
  function applyDeployPreset(kind) {
    if (!_E) return;
    var state = _E.state();
    if (state.phase !== 'deploy') return;
    var all = _E.units().filter(function (u) { return u.alive && u.side === 'ming'; });
    if (!all.length) return;
    var WORLD = _E.WORLD();
    var ec = enemyCentroid();
    // 以当前我军阵心作为布阵基点，沿朝敌轴与横轴展开
    var cx = 0, cy = 0;
    for (var i = 0; i < all.length; i++) { cx += all[i].x; cy += all[i].y; }
    cx /= all.length; cy /= all.length;
    var fx = ec.x - cx, fy = ec.y - cy, fl = Math.hypot(fx, fy) || 1;
    fx /= fl; fy /= fl;
    var rx = -fy, ry = fx; // 阵线右向
    var face = Math.atan2(fy, fx);

    var steps = [], ranged = [], arts = [], cavs = [], heroes = [], guards = [];
    all.forEach(function (u) {
      if (u.emperor || u.type === 'guard') guards.push(u);
      else if (u._hero) heroes.push(u);
      else if (u.type === 'art') arts.push(u);
      else if (u.type === 'bow') ranged.push(u);
      else if (u.type === 'cav') cavs.push(u);
      else steps.push(u);
    });

    function placeRow(list, forwardOff, spacing, curveK, extraAngle) {
      for (var k = 0; k < list.length; k++) {
        var u = list[k];
        var t = list.length > 1 ? (k / (list.length - 1) - 0.5) * 2 : 0; // -1..1
        var lat = t * spacing * Math.max(1, (list.length - 1) * 0.5);
        var fwd = forwardOff + (curveK || 0) * t * t;
        var cp = clampToDeploy(u, { x: cx + rx * lat + fx * fwd, y: cy + ry * lat + fy * fwd });
        u.x = cp.x; u.y = cp.y;
        u.facing = face + (extraAngle || 0) * t;
        u.form = null;
      }
    }

    if (kind === 'wing') {
      // 鹤翼包抄：中步略缩，两翼步骑前探形成钳形（全战宽松队距）
      placeRow(steps, 180, 440, 260, -0.18);
      placeRow(ranged, -220, 430, 120, 0);
      placeRow(arts, -620, 480, 0, 0);
      var wingSpan = Math.max(1250, steps.length * 240);
      cavs.forEach(function (u, idx) {
        var side = idx % 2 === 0 ? -1 : 1;
        var tier = (idx >> 1);
        var cp = clampToDeploy(u, { x: cx + rx * side * (wingSpan + tier * 420) + fx * (420 - tier * 240), y: cy + ry * side * (wingSpan + tier * 420) + fy * (420 - tier * 240) });
        u.x = cp.x; u.y = cp.y; u.facing = face - side * 0.22;
      });
      placeRow(guards, -460, 420, 0, 0);
      placeRow(heroes, -110, 520, 80, 0);
      _E.setHint('<b>鹤翼包抄阵</b>：步阵居中吸敌，铁骑张翼前突包抄。');
    } else if (kind === 'wedge') {
      // 锋矢突阵：重骑与御营成锥形直捣中军
      var frontSpear = cavs.concat(guards);
      frontSpear.forEach(function (u, idx) {
        var row = Math.floor((Math.sqrt(8 * idx + 1) - 1) / 2);
        var posInRow = idx - (row * (row + 1)) / 2;
        var lat = (posInRow - row * 0.5) * 430;
        var fwd = 480 - row * 320;
        var cp = clampToDeploy(u, { x: cx + rx * lat + fx * fwd, y: cy + ry * lat + fy * fwd });
        u.x = cp.x; u.y = cp.y; u.facing = face;
      });
      placeRow(steps, -120, 450, -240, 0.14);
      placeRow(ranged, -500, 430, -140, 0);
      placeRow(arts, -840, 460, 0, 0);
      placeRow(heroes, 120, 480, -110, 0);
      _E.setHint('<b>锋矢突阵</b>：精骑锋矢居前凿穿，步射两翼跟进。');
    } else if (kind === 'box') {
      // 固守方阵：紧密护炮护驾，长枪外围拒骑
      placeRow(arts, -140, 390, 0, 0);
      placeRow(guards, -380, 380, 0, 0);
      placeRow(ranged, 160, 380, 0, 0);
      placeRow(steps, 460, 400, -180, 0.22);
      cavs.forEach(function (u, idx) {
        var side = idx % 2 === 0 ? -1 : 1;
        var cp = clampToDeploy(u, { x: cx + rx * side * (1100 + (idx >> 1) * 380) - fx * 120, y: cy + ry * side * (1100 + (idx >> 1) * 380) - fy * 120 });
        u.x = cp.x; u.y = cp.y; u.facing = face + side * 0.35;
      });
      placeRow(heroes, -20, 440, 0, 0);
      _E.setHint('<b>固守方阵</b>：紧缩阵线护卫火炮与御营，严阵拒敌。');
    } else {
      // 中军横阵（经典全战：步前、弓次、炮殿、骑两翼、御营中军后援）
      placeRow(steps, 380, 480, 0, 0);
      placeRow(ranged, -40, 470, 0, 0);
      placeRow(arts, -460, 500, 0, 0);
      var span = Math.max(1200, steps.length * 245);
      cavs.forEach(function (u, idx) {
        var side = idx % 2 === 0 ? -1 : 1;
        var tier = (idx >> 1);
        var cp = clampToDeploy(u, { x: cx + rx * side * (span + tier * 420) + fx * (160 - tier * 240), y: cy + ry * side * (span + tier * 420) + fy * (160 - tier * 240) });
        u.x = cp.x; u.y = cp.y; u.facing = face;
      });
      placeRow(guards, -360, 440, 0, 0);
      placeRow(heroes, 120, 520, 0, 0);
      _E.setHint('<b>中军横阵</b>：步阵当锋、弓弩居次、火炮殿后、铁骑护翼。');
    }
    _E.spawnFx('movemark', cx, cy);
  }

  // 右键点击下单（支持精确点选敌军远程集火/近战突击、精确落地移阵、双击冲锋、Shift 路径点、锁定编队配敌）
  function issueOrderAt(p, opts) {
    opts = opts || {};
    var state = _E.state();
    if (state.phase === 'deploy') return;
    var arr = _E.ctrlSel();
    if (!arr.length) return;
    var hit = unitAt(p, opts.sx, opts.sy);
    var isCharge = !!opts.charge;
    var appendShift = !!opts.shift;

    // 检查是否当前激活了一个锁定编队
    var lockedGroup = _ui.activeGroup && state.groupLock && state.groupLock[_ui.activeGroup];

    if (hit && hit.side !== 'ming') {
      // Alt + 右键敌将（仅选中我方单将）：直接向该敌将发起阵前单挑！
      if (opts.alt && arr.length === 1 && _E.eligibleDuel && _E.eligibleDuel(arr[0]) && _E.eligibleDuel(hit) && _E.requestDuel) {
        var dr = _E.requestDuel(arr[0], hit);
        _E.setHint(dr.ok ? (dr.accepted ? '<b>⚔ 敌将应战！</b>双将出列奔赴阵前单挑！' : '<b>敌将拒战</b>：敌阵士气微挫。') : ('单挑受阻：' + dr.reason));
        return;
      }
      var allRangedFire = arr.every(function (u) { return _E.isShooter(u) && !u._meleeMode; });
      if (lockedGroup && arr.length > 1) {
        var foes = _E.foes('ming').filter(function (f) { return !f.hidden; });
        var used = new Set();
        arr.forEach(function (u) {
          var best = hit, bestScore = 1e12;
          for (var i = 0; i < foes.length; i++) {
            var f = foes[i];
            var d = Math.hypot(f.x - u.x, f.y - u.y) + Math.hypot(f.x - hit.x, f.y - hit.y) * 0.35 + (used.has(f.id) ? 260 : 0);
            if (d < bestScore) { bestScore = d; best = f; }
          }
          used.add(best.id);
          if (u.hidden) u._forceReveal = true;
          var isSh = _E.isShooter(u) && !u._meleeMode;
          var wp = { x: best.x, y: best.y, target: best.id, charge: !isSh && (isCharge || u.type === 'cav') };
          if (appendShift && u.order === 'move') { u._waypoints = u._waypoints || []; u._waypoints.push(wp); }
          else { u._waypoints = []; applySingleWaypoint(u, wp); }
        });
      } else {
        arr.forEach(function (u) {
          if (u.hidden) u._forceReveal = true;
          var isSh = _E.isShooter(u) && !u._meleeMode;
          var wp = { x: hit.x, y: hit.y, target: hit.id, charge: !isSh && (isCharge || u.type === 'cav') };
          if (appendShift && u.order === 'move') { u._waypoints = u._waypoints || []; u._waypoints.push(wp); }
          else { u._waypoints = []; applySingleWaypoint(u, wp); }
        });
      }
      _E.spawnFx('atkmark', hit.x, hit.y);
      _E.setHint(allRangedFire
        ? ('<b>远程集火</b> ' + hit.name + '（射程内转身齐射，按 M 可切近战）。')
        : (isCharge ? ('<b>急行突击</b> ' + hit.name + '！') : ('<b>进击</b> ' + hit.name + '——远程就地攒射、近战接敌。')));
      return;
    }

    // 精确移动：单队精准直赴点击处；多队紧编保持相对队形、分散则自动在目标点整队成阵；锁阵同步步速
    var cx = 0, cy = 0;
    for (var i = 0; i < arr.length; i++) { cx += arr[i].x; cy += arr[i].y; }
    cx /= arr.length; cy /= arr.length;
    var face = Math.atan2(p.y - cy, p.x - cx);
    var WORLD = _E.WORLD();
    var maxSpread = 0;
    for (var m = 0; m < arr.length; m++) maxSpread = Math.max(maxSpread, Math.hypot(arr[m].x - cx, arr[m].y - cy));
    var syncSpd = isCharge ? 0 : lockedGroupMinSpeed(arr);

    if (arr.length === 1) {
      var u0 = arr[0];
      if (u0.hidden) u0._forceReveal = true;
      var tx0 = clamp(p.x, 30, WORLD.w - 30), ty0 = clamp(p.y, 30, WORLD.h - 30);
      var wp0 = { x: tx0, y: ty0, face: face, charge: isCharge && !(_E.isShooter(u0) && !u0._meleeMode), syncSpd: 0 };
      if (appendShift && u0.order === 'move' && u0.tx != null) { u0._waypoints = u0._waypoints || []; u0._waypoints.push(wp0); }
      else { u0._waypoints = []; applySingleWaypoint(u0, wp0); }
    } else if (maxSpread > 2200) {
      // 分散多队合并调往目标点：以目标点为中心整队横排到达，不会偏出数千米
      var rx = -Math.sin(face), ry = Math.cos(face);
      var span = Math.min(2600, (arr.length - 1) * 420);
      var aPt = { x: p.x - rx * span * 0.5, y: p.y - ry * span * 0.5 };
      var bPt = { x: p.x + rx * span * 0.5, y: p.y + ry * span * 0.5 };
      var slots = computeDragFormation(arr, aPt, bPt, false);
      commitFormationSlots(slots, appendShift, isCharge);
      return;
    } else {
      arr.forEach(function (u) {
        if (u.hidden) u._forceReveal = true;
        var tx = clamp(p.x + (u.x - cx), 30, WORLD.w - 30);
        var ty = clamp(p.y + (u.y - cy), 30, WORLD.h - 30);
        var wp = { x: tx, y: ty, face: face, charge: isCharge && !(_E.isShooter(u) && !u._meleeMode), syncSpd: syncSpd };
        if (appendShift && u.order === 'move' && u.tx != null) {
          u._waypoints = u._waypoints || [];
          u._waypoints.push(wp);
        } else {
          u._waypoints = [];
          applySingleWaypoint(u, wp);
        }
      });
    }
    _E.spawnFx('movemark', p.x, p.y);
    _E.setHint(appendShift ? '<b>追加路径点</b>（按住 Space 查看全军路线）。' : (syncSpd > 0 ? '<b>锁阵齐步推进</b>：保持整编速度与阵形。' : (isCharge ? '<b>急行疾进</b>！注意体力消耗。' : '整队行军前往指定位置。')));
  }

  function canvasXY(e) {
    var cv = _E && _E.cv();
    if (!cv) return { x: e.clientX, y: e.clientY };
    var r = cv.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function unitAt(p, sx, sy) {
    if (sx != null && sy != null && root.TMBattleUI && root.TMBattleUI.Overlay && root.TMBattleUI.Overlay.unitAtScreen) {
      return root.TMBattleUI.Overlay.unitAtScreen(sx, sy, p);
    }
    var units = _E.units();
    var best = null, bd = 1e9;
    for (var i = 0; i < units.length; i++) {
      var u = units[i];
      if (!u.alive || (u.hidden && u.side !== 'ming')) continue;
      var wh = _E.tokenWH(u);
      var dx = p.x - u.x, dy = p.y - u.y;
      var cf = Math.cos(u.facing), sf = Math.sin(u.facing);
      var fwd = Math.abs(dx * cf + dy * sf), lat = Math.abs(-dx * sf + dy * cf);
      if (lat <= wh.W0 * 0.62 && fwd <= wh.D0 * 0.68) {
        var d = Math.hypot(dx, dy);
        if (d < bd) { bd = d; best = u; }
      }
    }
    return best;
  }

  function selectBox(b, add) {
    var sel = _E.sel(), units = _E.units();
    if (!add) sel.clear();
    _ui.inspectEnemyId = null;
    _ui.activeGroup = null;
    var hasScreen = b.sx0 != null && root.TMBattleUI && root.TMBattleUI.Overlay && root.TMBattleUI.Overlay.isUnitInScreenBox;
    var sx0 = hasScreen ? Math.min(b.sx0, b.sx1) : 0, sx1 = hasScreen ? Math.max(b.sx0, b.sx1) : 0;
    var sy0 = hasScreen ? Math.min(b.sy0, b.sy1) : 0, sy1 = hasScreen ? Math.max(b.sy0, b.sy1) : 0;
    var x0 = b.a ? Math.min(b.a.x, b.b.x) : 0, x1 = b.a ? Math.max(b.a.x, b.b.x) : 0;
    var y0 = b.a ? Math.min(b.a.y, b.b.y) : 0, y1 = b.a ? Math.max(b.a.y, b.b.y) : 0;
    for (var i = 0; i < units.length; i++) {
      var u = units[i];
      if (!u.alive || u.side !== 'ming' || u.state === 'rout' || u._balk) continue;
      var inside = hasScreen
        ? root.TMBattleUI.Overlay.isUnitInScreenBox(u, sx0, sy0, sx1, sy1)
        : (u.x >= x0 && u.x <= x1 && u.y >= y0 && u.y <= y1);
      if (inside) sel.add(u.id);
    }
    _E.refreshPanel();
  }

  // 编组与锁定编队（G / Ctrl+G / 1..6）
  function assignGroup(n, lock) {
    var state = _E.state(), sel = _E.sel();
    state.groups = state.groups || {};
    state.groupLock = state.groupLock || {};
    var ids = [...sel];
    if (!ids.length) {
      delete state.groups[n];
      delete state.groupLock[n];
    } else {
      state.groups[n] = ids;
      if (typeof lock === 'boolean') state.groupLock[n] = lock;
      _ui.activeGroup = n;
      _E.setHint('已编为 <b>' + n + ' 队</b>（' + ids.length + ' 阵' + (state.groupLock[n] ? ' · 锁阵' : '') + '）。');
    }
    _E.renderGroups();
    _E.refreshPanel();
  }

  function toggleGroupLock(n) {
    var state = _E.state();
    state.groupLock = state.groupLock || {};
    if (!state.groups || !state.groups[n] || !state.groups[n].length) return;
    state.groupLock[n] = !state.groupLock[n];
    _E.setHint('<b>' + n + ' 队</b>已' + (state.groupLock[n] ? '锁定阵形（协同推进配敌）' : '解除锁阵') + '。');
    _E.renderGroups();
  }

  function quickGroup(locked) {
    var state = _E.state(), sel = _E.sel();
    if (!sel.size) return;
    state.groups = state.groups || {};
    // 若当前选集已经是某组，则切该组锁定态
    if (_ui.activeGroup && state.groups[_ui.activeGroup]) {
      var cur = state.groups[_ui.activeGroup];
      if (cur.length === sel.size && cur.every(function (id) { return sel.has(id); })) {
        if (locked) toggleGroupLock(_ui.activeGroup);
        else { delete state.groups[_ui.activeGroup]; delete state.groupLock[_ui.activeGroup]; _ui.activeGroup = null; _E.renderGroups(); _E.setHint('已解散编组。'); }
        return;
      }
    }
    for (var n = 1; n <= 6; n++) {
      if (!state.groups[n] || !state.groups[n].length) {
        assignGroup(n, !!locked);
        return;
      }
    }
    assignGroup(1, !!locked);
  }

  function selectGroup(n) {
    var state = _E.state(), sel = _E.sel();
    if (!state.groups || !state.groups[n] || !state.groups[n].length) return;
    sel.clear();
    _ui.inspectEnemyId = null;
    var arr = [];
    for (var i = 0; i < state.groups[n].length; i++) {
      var u = _E.byId(state.groups[n][i]);
      if (u && u.alive && u.state !== 'rout' && !u._balk) { sel.add(u.id); arr.push(u); }
    }
    _ui.activeGroup = n;
    var now = performance.now();
    if (_ui.lastGroupTap.n === n && now - _ui.lastGroupTap.t < 420 && arr.length) {
      var cx = arr.reduce(function (s, u) { return s + u.x; }, 0) / arr.length;
      var cy = arr.reduce(function (s, u) { return s + u.y; }, 0) / arr.length;
      flyTo(cx, cy);
    }
    _ui.lastGroupTap = { n: n, t: now };
    _E.renderGroups();
    _E.refreshPanel();
  }

  function handleCanvasClick(p, shift, ctrl, sx, sy) {
    var hit = unitAt(p, sx, sy);
    var sel = _E.sel();
    if (hit && hit.side === 'ming') {
      _ui.inspectEnemyId = null;
      _ui.activeGroup = null;
      if (hit.state === 'rout' || hit._balk) {
        _E.setHint(hit._balk ? '此阵<b>心疑按兵</b>，不听调遣。' : '此阵已<b>溃散</b>，暂不可控。');
        return;
      }
      if (shift || ctrl) {
        sel.has(hit.id) ? sel.delete(hit.id) : sel.add(hit.id);
      } else {
        sel.clear();
        sel.add(hit.id);
      }
      _E.refreshPanel();
      return;
    }
    if (hit && hit.side !== 'ming') {
      // 点击敌军：开启敌军详卡检视（不丢我军操作体验，直接于左下展示敌阵）
      _ui.inspectEnemyId = hit.id;
      _ui.sheetOpen = true;
      _E.setHint('检视敌阵：<b>' + hit.name + '</b>（右键可下令进击）');
      if (root.TMBattleUI && root.TMBattleUI.HUD) root.TMBattleUI.HUD.renderBottomLeft(true);
      return;
    }
    // 全战标准：左键单击空地 = 取消选中 & 关闭敌军检视（不再误触移动！）
    if (!shift && !ctrl) {
      sel.clear();
      _ui.inspectEnemyId = null;
      _ui.activeGroup = null;
      _E.state().follow = false;
      _E.refreshPanel();
    }
  }

  function closePopovers() {
    ['twSettingsPop', 'twHelpPop'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.classList.remove('open');
    });
    if (root.TMBattleUI && root.TMBattleUI.HUD) root.TMBattleUI.HUD.syncTopRightTools();
  }

  function wireEvents(cv) {
    cv.addEventListener('pointerdown', function (e) {
      closePopovers();
      _pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      _edge = { x: 0, y: 0 };
      if (_pointers.size >= 2) {
        _mode = 'pinch';
        var ps = [..._pointers.values()];
        _pinchD = Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y);
        _press = null;
        return;
      }
      var pt = canvasXY(e);
      var wp = _E.s2w(pt.x, pt.y);
      _lastPtr = { x: pt.x, y: pt.y };

      // 中键拖拽：自由旋转镜头（Yaw）+ 调节俯仰角（Pitch）
      if (e.button === 1) {
        e.preventDefault();
        _mode = 'orbit';
        _press = { button: 1, sx: pt.x, sy: pt.y };
        _E.cam()._goal = null;
        try { cv.setPointerCapture(e.pointerId); } catch (_) { /* pointer capture optional */ }
        return;
      }

      // 右键：点地行军/攻击、双击冲锋、长拖实时列阵虚影（布阵 & 战中均可用！）
      if (e.button === 2) {
        _press = { button: 2, sx: pt.x, sy: pt.y, wx: wp.x, wy: wp.y, shift: e.shiftKey, ctrl: e.ctrlKey };
        _mode = null;
        try { cv.setPointerCapture(e.pointerId); } catch (_) { /* pointer capture optional */ }
        return;
      }

      // 左键：Alt+拖 = 整编移阵/旋转；布阵点单队拖 = 单队摆位；否则点选/框选
      var hit = unitAt(wp, pt.x, pt.y);
      _press = { button: 0, sx: pt.x, sy: pt.y, wx: wp.x, wy: wp.y, shift: e.shiftKey, ctrl: e.ctrlKey, alt: e.altKey, hit: hit };
      _mode = null;
      try { cv.setPointerCapture(e.pointerId); } catch (_) { /* pointer capture optional */ }
    });

    cv.addEventListener('pointermove', function (e) {
      var pt = canvasXY(e);
      if (_pointers.has(e.pointerId)) _pointers.set(e.pointerId, { x: pt.x, y: pt.y });
      var state = _E.state();

      // 双指缩放
      if (_mode === 'pinch' && _pointers.size >= 2) {
        var ps = [..._pointers.values()];
        var d = Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y);
        var mx = (ps[0].x + ps[1].x) * 0.5, my = (ps[0].y + ps[1].y) * 0.5;
        var wa = _E.s2w(mx, my);
        _E.cam().zoom *= d / (_pinchD || d);
        _pinchD = d;
        _E.clampCam();
        var wb = _E.s2w(mx, my);
        _E.cam().x += wa.x - wb.x; _E.cam().y += wa.y - wb.y;
        _E.clampCam();
        return;
      }

      // 中键旋转 + 俯仰
      if (_mode === 'orbit') {
        var dmx = pt.x - _lastPtr.x, dmy = pt.y - _lastPtr.y;
        _lastPtr = { x: pt.x, y: pt.y };
        _E.setCamYaw(_E.getCamYaw() - dmx * 0.0055);
        _E.setCamPitch(clamp(_E.getCamPitch() + dmy * 0.0042, 0.34, 1.2));
        return;
      }

      // 悬停反馈（无按键按下）
      if (!_press) {
        var wpH = _E.s2w(pt.x, pt.y);
        var hu = unitAt(wpH, pt.x, pt.y);
        state.hover = hu;
        state.mouse = { x: pt.x, y: pt.y };
        var hasCtrl = _E.ctrlSel().length > 0;
        cv.style.cursor = hu
          ? (hu.side !== 'ming' ? (hasCtrl ? 'crosshair' : 'help') : 'pointer')
          : (hasCtrl && state.phase !== 'deploy' ? 'cell' : 'default');
        state.curK = (state.phase === 'compose' || state.over) ? null
          : (hu && hu.side !== 'ming' && hasCtrl ? 'attack' : hu && hu.side === 'ming' ? 'sel' : (hasCtrl && state.phase !== 'deploy' ? 'move' : null));
        if (root.TMBattleUI && root.TMBattleUI.HUD) root.TMBattleUI.HUD.showCanvasTip(e, hu, wpH);
        if (e.pointerType === 'mouse' && state.phase !== 'compose') {
          var W = _E.W(), H = _E.H();
          _edge = {
            x: pt.x < 18 ? -1 : (pt.x > W - 18 ? 1 : 0),
            y: pt.y < 18 ? -1 : (pt.y > H - 18 ? 1 : 0)
          };
        }
        return;
      }

      var wp = _E.s2w(pt.x, pt.y);
      var moved = Math.hypot(pt.x - _press.sx, pt.y - _press.sy);

      // 右键拖线：全战列阵虚影预览
      if (_press.button === 2) {
        if (moved > 14 || _mode === 'ori') {
          _mode = 'ori';
          var arr = _E.ctrlSel();
          var slots = computeDragFormation(arr, { x: _press.wx, y: _press.wy }, wp, e.ctrlKey);
          _ui.dragPreview = {
            kind: 'line',
            slots: slots,
            line: { a: { x: _press.wx, y: _press.wy }, b: wp },
            cursor: { x: pt.x, y: pt.y },
            terr: _E.terrainAt((_press.wx + wp.x) * 0.5, (_press.wy + wp.y) * 0.5)
          };
          state.ori = { a: { x: _press.wx, y: _press.wy }, b: wp };
        }
        return;
      }

      // 左键拖动判定
      if (!_mode && moved > 7) {
        var selArr = _E.ctrlSel();
        if (_press.alt && selArr.length) {
          _mode = 'altMove';
        } else if (state.phase === 'deploy' && _press.hit && _press.hit.side === 'ming' && selArr.length <= 1) {
          _mode = 'placeSingle';
          if (!_E.sel().has(_press.hit.id)) {
            _E.sel().clear(); _E.sel().add(_press.hit.id); _E.refreshPanel();
          }
        } else if (e.pointerType === 'touch' && !_press.hit) {
          _mode = 'pan';
        } else {
          _mode = 'box';
          state.box = { sx0: _press.sx, sy0: _press.sy, sx1: pt.x, sy1: pt.y, a: { x: _press.wx, y: _press.wy }, b: wp };
        }
      }

      if (_mode === 'box') {
        state.box.sx1 = pt.x; state.box.sy1 = pt.y;
        state.box.b = wp;
      } else if (_mode === 'altMove') {
        var aSlots = computeAltMoveSlots(_E.ctrlSel(), { x: _press.wx, y: _press.wy }, wp, e.ctrlKey);
        _ui.dragPreview = {
          kind: 'alt',
          slots: aSlots,
          cursor: { x: pt.x, y: pt.y },
          rotate: e.ctrlKey,
          terr: _E.terrainAt(wp.x, wp.y)
        };
      } else if (_mode === 'placeSingle' && _press.hit && !state.observe) {
        var cp = clampToDeploy(_press.hit, wp);
        _press.hit.x = cp.x; _press.hit.y = cp.y;
      } else if (_mode === 'pan') {
        _E.cam()._goal = null;
        var wa2 = _E.s2w(_lastPtr.x, _lastPtr.y), wb2 = _E.s2w(pt.x, pt.y);
        _E.cam().x += wa2.x - wb2.x; _E.cam().y += wa2.y - wb2.y;
        _E.clampCam();
        _lastPtr = { x: pt.x, y: pt.y };
      }
    });

    function endPointer(e) {
      var pt = canvasXY(e);
      _pointers.delete(e.pointerId);
      var state = _E.state();
      if (_mode === 'pinch') {
        if (_pointers.size < 2) { _mode = null; _press = null; }
        return;
      }
      if (_mode === 'orbit') {
        _mode = null; _press = null; return;
      }
      if (_press && _press.button === 2) {
        if (_mode === 'ori' && _ui.dragPreview && _ui.dragPreview.slots.length) {
          commitFormationSlots(_ui.dragPreview.slots, e.shiftKey, false);
        } else {
          var now = performance.now();
          var isDouble = (now - _ui.lastRightClick.t < 350) && Math.hypot(pt.x - _ui.lastRightClick.x, pt.y - _ui.lastRightClick.y) < 28;
          _ui.lastRightClick = { t: now, x: pt.x, y: pt.y };
          var endWp = _E.s2w(pt.x, pt.y);
          issueOrderAt(endWp, { charge: isDouble, shift: e.shiftKey, alt: e.altKey, sx: pt.x, sy: pt.y });
        }
        _ui.dragPreview = null; state.ori = null; _press = null; _mode = null;
        return;
      }
      if (_mode === 'altMove' && _ui.dragPreview && _ui.dragPreview.slots.length) {
        commitFormationSlots(_ui.dragPreview.slots, e.shiftKey, false);
      } else if (_mode === 'box' && state.box) {
        selectBox(state.box, _press && _press.shift);
        state.box = null;
      } else if (!_mode && _press && _press.button === 0) {
        handleCanvasClick(_E.s2w(pt.x, pt.y), _press.shift, _press.ctrl, pt.x, pt.y);
      }
      _ui.dragPreview = null; state.ori = null; _press = null; _mode = null;
    }

    cv.addEventListener('pointerup', endPointer);
    cv.addEventListener('pointercancel', endPointer);
    cv.addEventListener('pointerleave', function () {
      _E.state().hover = null;
      _edge = { x: 0, y: 0 };
      var tip = document.getElementById('tip');
      if (tip) tip.style.display = 'none';
    });
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    cv.addEventListener('auxclick', function (e) { if (e.button === 1) e.preventDefault(); });

    // 双击己方部队：全选同兵种（按 sub 细类优先，其次按 type）
    cv.addEventListener('dblclick', function (e) {
      var pt = canvasXY(e);
      var u = unitAt(_E.s2w(pt.x, pt.y), pt.x, pt.y);
      if (!u || u.side !== 'ming' || u.state === 'rout') return;
      var sel = _E.sel(), list = _E.fighting('ming');
      sel.clear();
      var sameSub = list.filter(function (x) { return x.sub === u.sub && !x._balk; });
      var pool = sameSub.length > 1 ? sameSub : list.filter(function (x) { return x.type === u.type && !x._balk; });
      pool.forEach(function (x) { sel.add(x.id); });
      _ui.inspectEnemyId = null;
      _E.refreshPanel();
      _E.setHint('已全选同类部队：<b>' + _E.subName(u) + '</b>（' + sel.size + ' 阵）。');
    });

    // 鼠标滚轮顺滑向光标缩放（退出鹰眼概览标记）
    cv.addEventListener('wheel', function (e) {
      e.preventDefault();
      var pt = canvasXY(e);
      _E.cam()._goal = null;
      _ui.overviewActive = false;
      var wa = _E.s2w(pt.x, pt.y);
      _E.cam().zoom *= e.deltaY < 0 ? 1.13 : 0.885;
      _E.clampCam();
      var wb = _E.s2w(pt.x, pt.y);
      _E.cam().x += wa.x - wb.x; _E.cam().y += wa.y - wb.y;
      _E.clampCam();
      if (root.TMBattleUI && root.TMBattleUI.HUD) root.TMBattleUI.HUD.syncTopRightTools();
    }, { passive: false });

    // 键盘快捷键系统（完整全战三国手感）
    root.addEventListener('keydown', function (e) {
      if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
      var state = _E.state();

      // Space：长按 >= 200ms 展全军战术总览叠层；轻按 < 200ms 切换暂停/开战
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) {
          _ui.spaceDownAt = performance.now();
          _ui.spaceHeldTriggered = false;
          setTimeout(function () {
            if (_ui.spaceDownAt > 0 && performance.now() - _ui.spaceDownAt >= 190) {
              _ui.tacticalOverlayHold = true;
              _ui.spaceHeldTriggered = true;
            }
          }, 200);
        }
        return;
      }

      if (e.code === 'Tab') {
        e.preventDefault();
        if (state.phase !== 'compose' && !state.over) toggleOverview();
        return;
      }

      if (e.code === 'Escape') {
        var om = document.querySelector('.t-modal.show');
        if (om) {
          om.classList.remove('show');
          if (om.id === 'pause') _E.setPlay(false);
          return;
        }
        if (_ui.cinema) { toggleCinema(false); return; }
        if (_ui.inspectEnemyId) { _ui.inspectEnemyId = null; if (root.TMBattleUI && root.TMBattleUI.HUD) root.TMBattleUI.HUD.renderBottomLeft(true); return; }
        if (_E.sel().size) {
          _E.sel().clear(); _ui.activeGroup = null; state.follow = false; _E.refreshPanel(); return;
        }
        if (state.phase === 'battle' && !state.over) {
          _E.setPlay(true);
          var pm = document.getElementById('pause');
          if (pm) pm.classList.add('show');
        }
        return;
      }

      if (e.code === 'KeyP') {
        var bp = document.getElementById('btnPlay');
        if (bp) bp.click();
        return;
      }
      if (e.code === 'KeyI') { toggleSheet(); return; }
      if (e.code === 'KeyK') { toggleCinema(); return; }
      if (e.code === 'KeyL') {
        var lw = document.getElementById('twLogWrap');
        if (lw) lw.classList.toggle('shut');
        if (root.TMBattleUI && root.TMBattleUI.HUD) root.TMBattleUI.HUD.syncTopRightTools();
        return;
      }
      if (e.code === 'KeyG') { e.preventDefault(); quickGroup(e.ctrlKey || e.metaKey); return; }
      if (e.code === 'KeyA' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        var sel = _E.sel();
        sel.clear();
        _E.fighting('ming').forEach(function (u) { if (!u._balk) sel.add(u.id); });
        _E.refreshPanel();
        return;
      }
      if (e.code === 'KeyR') {
        var arr = _E.ctrlSel();
        if (arr.length) {
          var toCharge = !arr.every(function (u) { return u.stance === 'charge'; });
          arr.forEach(function (u) { u.stance = toCharge ? 'charge' : 'line'; });
          _E.setHint(toCharge ? '<b>急行／突击态</b>开启。' : '<b>常步／稳进态</b>（节省体力）。');
          _E.updateHUD();
        }
        return;
      }
      if (e.code === 'Backspace') {
        var arrH = _E.ctrlSel();
        if (arrH.length) {
          e.preventDefault();
          arrH.forEach(function (u) { u.order = null; u.target = null; u.tx = u.x; u.ty = u.y; u._charging = false; u._waypoints = []; });
          _E.setHint('<b>全军停驻</b>待命。');
        }
        return;
      }
      if (e.code === 'KeyF') {
        state.follow = !state.follow && _E.sel().size > 0;
        _E.setHint(state.follow ? '<b>镜头跟随</b>选中阵列（平移或再按 F 解除）。' : '镜头跟随已解除。');
        return;
      }
      if (e.code === 'KeyJ') {
        if (root.TMBattleUI && root.TMBattleUI.HUD) root.TMBattleUI.HUD.executeCommand('guard');
        return;
      }
      if (e.code === 'KeyX') {
        if (root.TMBattleUI && root.TMBattleUI.HUD) root.TMBattleUI.HUD.executeCommand('skirmish');
        return;
      }
      if (e.code === 'KeyM') {
        if (root.TMBattleUI && root.TMBattleUI.HUD) root.TMBattleUI.HUD.executeCommand('meleemode');
        return;
      }
      if (e.code === 'KeyV') {
        _E.toggleRender3D();
        if (root.TMBattleUI && root.TMBattleUI.HUD) root.TMBattleUI.HUD.syncTopRightTools();
        return;
      }
      if (e.code === 'KeyB') {
        _E.toggleUnits3D();
        return;
      }
      if (/^Digit[1-6]$/.test(e.code)) {
        var n = +e.code.slice(5);
        if (e.ctrlKey || e.metaKey) { e.preventDefault(); assignGroup(n, e.shiftKey); }
        else selectGroup(n);
        return;
      }

      var k = e.key.toLowerCase();
      if (k === 'w' || e.code === 'ArrowUp') _keys.w = true;
      else if (k === 's' || e.code === 'ArrowDown') _keys.s = true;
      else if (k === 'a' || e.code === 'ArrowLeft') _keys.a = true;
      else if (k === 'd' || e.code === 'ArrowRight') _keys.d = true;
      else if (k === 'q') _keys.q = true;
      else if (k === 'e') _keys.e = true;
    });

    root.addEventListener('keyup', function (e) {
      if (e.code === 'Space') {
        var wasHeld = _ui.spaceHeldTriggered;
        _ui.spaceDownAt = 0;
        _ui.tacticalOverlayHold = false;
        _ui.spaceHeldTriggered = false;
        if (!wasHeld) {
          var bp = document.getElementById('btnPlay');
          if (bp) bp.click();
        }
        return;
      }
      var k = e.key.toLowerCase();
      if (k === 'w' || e.code === 'ArrowUp') _keys.w = false;
      if (k === 's' || e.code === 'ArrowDown') _keys.s = false;
      if (k === 'a' || e.code === 'ArrowLeft') _keys.a = false;
      if (k === 'd' || e.code === 'ArrowRight') _keys.d = false;
      if (k === 'q') _keys.q = false;
      if (k === 'e') _keys.e = false;
    });

    root.addEventListener('blur', function () {
      _keys.w = _keys.s = _keys.a = _keys.d = _keys.q = _keys.e = false;
      _ui.tacticalOverlayHold = false;
      _ui.spaceDownAt = 0;
      _edge = { x: 0, y: 0 };
    });
  }

  function init(bridge) {
    _E = bridge;
    var cv = _E.cv();
    if (cv && !cv._twWired) {
      cv._twWired = true;
      wireEvents(cv);
    }
  }

  return {
    init: init,
    ui: _ui,
    isOverlayOn: isOverlayOn,
    tickFrame: tickFrame,
    flyTo: flyTo,
    toggleOverview: toggleOverview,
    toggleCinema: toggleCinema,
    toggleSheet: toggleSheet,
    toggleOverlayLock: toggleOverlayLock,
    applyDeployPreset: applyDeployPreset,
    issueOrderAt: issueOrderAt,
    assignGroup: assignGroup,
    selectGroup: selectGroup,
    toggleGroupLock: toggleGroupLock,
    quickGroup: quickGroup,
    pushAlert: pushAlert,
    unitAt: unitAt
  };
});
