/* web/battle/ui/screens.js — 《全战：三国》战前筹画全屏界（#compose · 2:3 竖版兵牌与水墨沙盘）、战果捷报卷（#over）
 * 朝代中立；兼容主游戏嵌入态与独立打开态；人物优先真实立绘、兵种优先专属/兵种竖牌图。 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.TMBattleUI = root.TMBattleUI || {};
    root.TMBattleUI.Screens = api;
  }
})(typeof window === 'object' ? window : globalThis, function (root) {
  'use strict';

  var _E = null;
  var _overTab = 'ming';

  var SCEN_DESC = {
    hunhe:   '〔浑河会战〕我军<b>长枪步阵与火器成墙</b>，寡而弥坚；敌军<b>重骑洪流</b>纵横风雪，须以步拒骑、火炮破锋。',
    songjin: '〔松锦决战〕双方<b>骑·炮·铳三兵齐备</b>，核心在于争夺高地炮位与两翼骑战，以炮制炮、伺机突胁。',
    yaoshan: '〔尧山破骑〕御驾亲征，以<b>长枪重步·神臂弩·刀盾</b>破重装铁骑，正兵拒马、奇兵断翼。',
    proc:    '〔随机疆场〕依地势种子即时推演——<b>山岭·河川·林莽·天候</b>每战各异，因地制宜、临机决胜。'
  };

  function $(id) { return document.getElementById(id); }

  function countArms(list) {
    var c = { step: 0, cav: 0, bow: 0, art: 0, guard: 0, troops: 0 };
    for (var i = 0; i < list.length; i++) {
      var u = list[i];
      if (u._hero) continue;
      c[u.type] = (c[u.type] || 0) + 1;
      c.troops += u.soldiers || 0;
    }
    return c;
  }

  function leadOf(side) {
    var units = _E.units().filter(function (u) { return u.side === side; });
    return units.find(function (u) { return u.emperor; }) ||
      units.find(function (u) { return u._marshal; }) ||
      units.find(function (u) { return u._hero; }) ||
      units[0] || null;
  }

  // ==================== ① 战前筹画全屏界（#compose · 竖版全彩全战三国兵牌） ====================
  function renderCompose() {
    if (!_E) return;
    var g = $('cmpGrid');
    if (!g) return;
    var Icons = root.TMBattleUI.Icons;
    var units = _E.units(), MAP = _E.MAP(), state = _E.state(), SKILL = _E.SKILL(), PERSONA = _E.PERSONA();

    var mingAll = units.filter(function (u) { return u.side === 'ming'; });
    var jinAll = units.filter(function (u) { return u.side === 'jin'; });
    var mingField = mingAll.filter(function (u) { return u._field; });

    var mLead = leadOf('ming'), jLead = leadOf('jin');
    var mCnt = countArms(mingField), jCnt = countArms(jinAll);
    var mTot = mingField.reduce(function (s, u) { return s + (u.soldiers || 0); }, 0);
    var jTot = jinAll.reduce(function (s, u) { return s + (u.soldiers || 0); }, 0);

    var mEl = $('twCmpMing');
    if (mEl) {
      var mg = (mLead && mLead.gen) || {};
      mEl.innerHTML =
        '<div class="tw-cmp-lead-port">' + (mLead ? Icons.portraitMarkup(mLead, 'portrait') : '<span class="tw-init">御</span>') + '</div>' +
        '<div class="tw-cmp-side-info">' +
          '<div class="tw-cmp-faction">' + Icons.escHtml(_E.sideCN('ming')) + '</div>' +
          '<div class="tw-cmp-genline">统帅：' + Icons.escHtml(mg.n || '御驾亲征') + (mg.mil != null ? '（勇' + mg.valor + ' · 军' + mg.mil + ' · 智' + mg.int + '）' : '') + '</div>' +
          '<div class="tw-cmp-counts">出阵 <b>' + mingField.length + '</b>/' + mingAll.length + ' 阵 · <b>' + mTot + '</b> 众<br>' +
            '步<b>' + mCnt.step + '</b> · 骑<b>' + mCnt.cav + '</b> · 射<b>' + mCnt.bow + '</b> · 炮<b>' + mCnt.art + '</b> · 御<b>' + mCnt.guard + '</b></div>' +
        '</div>';
    }

    var jEl = $('twCmpJin');
    if (jEl) {
      var jg = (jLead && jLead.gen) || {};
      var pObj = PERSONA[state.persona] || { label: '敌帅' };
      var jName = (MAP && MAP.lead) || jg.n || pObj.label;
      jEl.innerHTML =
        '<div class="tw-cmp-lead-port">' + (jLead ? Icons.portraitMarkup(jLead, 'portrait') : '<span class="tw-init">敌</span>') + '</div>' +
        '<div class="tw-cmp-side-info">' +
          '<div class="tw-cmp-faction">' + Icons.escHtml(_E.sideCN('jin')) + '</div>' +
          '<div class="tw-cmp-genline">敌帅：' + Icons.escHtml(jName) + (jg.mil != null ? '（勇' + jg.valor + ' · 军' + jg.mil + ' · 智' + jg.int + '）' : '') + '</div>' +
          '<div class="tw-cmp-counts">敌军 <b>' + jinAll.length + '</b> 阵 · <b>' + jTot + '</b> 众<br>' +
            '步<b>' + jCnt.step + '</b> · 骑<b>' + jCnt.cav + '</b> · 射<b>' + jCnt.bow + '</b> · 炮<b>' + jCnt.art + '</b></div>' +
        '</div>';
    }

    var pM = mingField.reduce(function (s, u) { return s + _E.effStr(u); }, 0);
    var pJ = jinAll.reduce(function (s, u) { return s + _E.effStr(u); }, 0);
    var shM = Math.round(pM / Math.max(1, pM + pJ) * 100);
    var shJ = 100 - shM;
    if ($('twCmpBopM')) $('twCmpBopM').style.width = shM + '%';
    if ($('twCmpBopJ')) $('twCmpBopJ').style.width = shJ + '%';
    if ($('twCmpBopLab')) {
      var assess = shM >= 60 ? '我军占优' : shM >= 46 ? '势均力敌' : '敌势强盛';
      $('twCmpBopLab').innerHTML = '<span>我军 ' + shM + '%</span><b style="color:var(--tw-gold-br)">' + assess + '</b><span>敌军 ' + shJ + '%</span>';
    }

    if (root.TMBattleUI.Overlay) {
      var mapCv = $('twComposeMap');
      if (mapCv) setTimeout(function () { root.TMBattleUI.Overlay.renderRadarCanvas(mapCv, true); }, 20);
    }

    // 排序：御营 → 主将 → 步/射/骑/炮，渲染为全战三国 2:3 竖版全彩兵牌！
    var sortedMing = mingAll.slice().sort(function (a, b) {
      var rank = function (u) { return u.emperor ? 0 : u._hero ? 1 : ({ step: 2, bow: 3, cav: 4, art: 5, guard: 0 }[u.type] || 6); };
      return rank(a) - rank(b);
    });

    g.innerHTML = sortedMing.map(function (u) {
      var wx = Icons.wuxingFor(u);
      var sk = SKILL[_E.skillFor(u)];
      var isHero = !!(u._hero || u.emperor);
      var titleStr = u.name + ' · ' + _E.subName(u) + ' · ' + u.quality + ' · 战法「' + (sk ? sk.cn : '-') + '」';
      return '<div class="tw-cu ' + (u._field ? 'on' : 'off') + (isHero ? ' hero' : '') + '" data-id="' + u.id + '" style="--wx:' + wx.color + ';--wx-br:' + wx.bright + '" title="' + Icons.escHtml(titleStr) + '">' +
        '<div class="tw-cu-art">' + Icons.portraitMarkup(u, isHero ? 'portrait' : 'card') + '</div>' +
        '<span class="tw-cu-tag">' + (u.emperor ? '御驾' : (u._field ? '出阵' : '留营')) + '</span>' +
        (u.wobble ? '<span class="tw-cu-warn">心疑</span>' : '') +
        '<div class="tw-cu-bar"><span class="tw-cu-wx" style="background:' + wx.color + '">' + wx.cn + '</span><b>' + u.soldiers + '</b></div>' +
        '<div class="tw-cu-name">' + Icons.escHtml(u.name) + '</div>' +
        '<div class="tw-cu-sub">' + Icons.escHtml(_E.subName(u) + ' · ' + u.quality) + '</div>' +
      '</div>';
    }).join('');

    [...g.children].forEach(function (el) {
      el.onclick = function () {
        var u = _E.byId(el.dataset.id);
        if (!u) return;
        if (u.emperor) {
          if ($('cmpHint')) $('cmpHint').innerHTML = '<b>御营必出</b>——天子亲征，不可留营。';
          return;
        }
        u._field = !u._field;
        renderCompose();
      };
    });

    if ($('cmpSum')) $('cmpSum').innerHTML = '已点出阵 <b>' + mingField.length + '</b> / ' + mingAll.length + ' 阵 · 共 <b>' + mTot + '</b> 众（点击竖版兵牌切换出阵／留营）';
    if ($('cmpScene')) $('cmpScene').textContent = (MAP && MAP.name) || '';
    var sc = (state && state.map) || 'hunhe';
    var cmp = $('compose');
    if (cmp) {
      cmp.querySelectorAll('.scen').forEach(function (b) {
        b.classList.toggle('on', b.dataset.scene === sc);
        b.onclick = function () {
          if (b.disabled) return;
          _E.switchScenario(b.dataset.scene);
        };
      });
    }
    if ($('cmpDesc')) $('cmpDesc').innerHTML = SCEN_DESC[sc] || '';
    if ($('cmpEnemy')) $('cmpEnemy').value = (state && state.persona) || 'huangtaiji';
    if ($('cmpWeather')) $('cmpWeather').value = (state && state.weather) || 'clear';
  }

  // ==================== ② 战果捷报卷（#over · 带立绘/兵牌缩略图） ====================
  function renderOver(res) {
    if (!_E) return;
    var state = _E.state(), units = _E.units();
    var k = state.kia || { ming: 0, jin: 0 };

    if ($('overT')) {
      $('overT').textContent = res.t;
      $('overT').style.color = res.win ? '#2f6a3c' : '#9c2218';
    }
    if ($('twOverSeal')) $('twOverSeal').textContent = res.win ? '大捷' : '败绩';
    if ($('overP')) $('overP').textContent = res.p || '';

    var dur = Math.round(state.time || 0);
    var durStr = Math.floor(dur / 60) + '分' + ('0' + (dur % 60)).slice(-2) + '秒';
    var calcLoss = function (side) {
      var sum = 0;
      for (var i = 0; i < units.length; i++) {
        var u = units[i];
        if (u.side !== side) continue;
        var s0 = u.soldiers0 || 0, s1 = u.alive ? Math.max(0, Math.round(u.soldiers || 0)) : 0;
        sum += Math.max(0, s0 - s1);
      }
      return sum;
    };
    var jinLost = Math.max(k.jin || 0, calcLoss('jin'));
    var mingLost = Math.max(k.ming || 0, calcLoss('ming'));
    if ($('twOverKpis')) {
      $('twOverKpis').innerHTML =
        '<div class="tw-kpi"><span>歼灭敌军</span><b>' + jinLost + '</b></div>' +
        '<div class="tw-kpi"><span>我军折损</span><b>' + mingLost + '</b></div>' +
        '<div class="tw-kpi"><span>阵前斩将</span><b>' + (state.duels || 0) + '</b></div>' +
        '<div class="tw-kpi"><span>鏖战历时</span><b>' + durStr + '</b></div>';
    }

    _overTab = 'ming';
    renderOverTable();

    var oh = $('overHome');
    if (oh) oh.textContent = _E.isEmbedded() ? '班师回朝' : '返回主菜单';
    var ob = $('overBtn');
    if (ob) ob.style.display = _E.isEmbedded() ? 'none' : '';
    if ($('over')) $('over').style.display = 'flex';
  }

  function renderOverTable() {
    var wrap = $('twOverTableWrap');
    if (!wrap || !_E) return;
    var Icons = root.TMBattleUI.Icons;
    var units = _E.units();
    var side = _overTab;
    var list = units.filter(function (u) { return u.side === side; });

    document.querySelectorAll('.tw-otab').forEach(function (t) {
      t.classList.toggle('on', t.dataset.oside === side);
    });

    var rows = list.map(function (u) {
      var s0 = u.soldiers0 || 0, s1 = u.alive ? Math.max(0, Math.round(u.soldiers || 0)) : 0;
      var lost = Math.max(0, s0 - s1);
      var gn = (u.gen && u.gen.n) ? u.gen.n : '—';
      var fateTxt = '健在', fateCls = 'ok';
      if (u._genFate === 'killed') { fateTxt = '阵斩'; fateCls = 'dead'; }
      else if (u._genFate === 'captured') { fateTxt = '生擒'; fateCls = 'dead'; }
      else if (u._genFate === 'wounded') { fateTxt = '重伤'; fateCls = 'warn'; }
      else if (!u.alive || s1 === 0) { fateTxt = '覆没'; fateCls = 'dead'; }
      else if (u.state === 'rout') { fateTxt = '溃散'; fateCls = 'warn'; }
      return '<tr>' +
        '<td><div class="tw-ot-unit"><span class="tw-ot-thumb">' + Icons.portraitMarkup(u, (u._hero || u.emperor) ? 'portrait' : 'card') + '</span>' +
          '<div><b>' + Icons.escHtml(u.name) + '</b> <span style="opacity:.7">' + Icons.escHtml(_E.subName(u)) + '</span></div></div></td>' +
        '<td>' + Icons.escHtml(gn) + '</td>' +
        '<td>' + s0 + ' → <b>' + s1 + '</b></td>' +
        '<td style="color:#9c2218">−' + lost + '</td>' +
        '<td>' + Math.round(u.vet || 0) + '</td>' +
        '<td><span class="tw-fate-pill ' + fateCls + '">' + fateTxt + '</span></td>' +
      '</tr>';
    }).join('');

    wrap.innerHTML = '<table class="tw-otable"><thead><tr><th>阵列</th><th>主将</th><th>出阵 → 残存</th><th>折损</th><th>历练</th><th>结局</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }

  function wireScreens() {
    var cmpAuto = $('twCmpAuto');
    if (cmpAuto && !cmpAuto._twWired) {
      cmpAuto._twWired = true;
      cmpAuto.addEventListener('click', function () {
        _E.composeConfirm();
        _E.autoBattle();
      });
    }
    document.querySelectorAll('.tw-otab').forEach(function (t) {
      if (t._twWired) return;
      t._twWired = true;
      t.addEventListener('click', function () {
        _overTab = t.dataset.oside || 'ming';
        renderOverTable();
      });
    });
  }

  function init(bridge) {
    _E = bridge;
    wireScreens();
  }

  return {
    init: init,
    renderCompose: renderCompose,
    renderOver: renderOver,
    renderOverTable: renderOverTable
  };
});
