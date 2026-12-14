/* ============================================================
 * tm-region-status.js — 地块状态系统（2026-06-12）
 *
 * 「状态」= 落在一块地上的持续性境况：奇观(wonder)/灾异(disaster)/圣裁(player·玩家操作)/
 * 风云(event·特殊事件)/营造(building·建筑之利)。每条状态：
 *   { id, kind, name, desc, econPct, minxinPerTurn, startTurn, expiresTurn|null, startDay?, expiresDay?, source }
 *   两个到期都没有＝长存。
 *
 * 三面齐备（编辑器=宪法/游戏=演绎/AI=感知 铁律）：
 *   引擎面：econMult(div)=Π(1+econPct)（每条至多把岁入减到零，不设上限）→ cascade computeTaxAmount 乘子（状态→经济闭环）；
 *           tick 每回合：过期清除 + minxinPerTurn 摊民心叶（民心不出 0～100）+ 繁荣度缓变
 *           （Δ=f(民心,状态乘子,战乱) 夹 [-2,+1]·地板 5 顶 95——economyBase 之外的「治势」活账）。
 *   写渠道：AI region_status_changes 通道；建筑工役（完工投「工成之利」流量小加成·失修撤·拆毁撤）；
 *           玩家诏书后果由 AI 经同通道落状态。
 *   只拦物理上不可能的（2026-11-17，行动结算稿 3.2、3.4 节）：一条状态让岁入减过十成（econPct < −1）就整条不立，
 *           invalidReason 给出原因，调用方记未落地。原先把幅度夹到 ±25%、民心每回合 ±2、工期 24 回合、每地 12 条、
 *           乘子 [0.5,1.6]、民心地板 20——都是为数据好看压 AI 的手，撤了。
 *   期限按日：durationDays 记到期那天 expiresDay，对着累计日钟（TM.SimTime）判，回合被约见截短也不走样；
 *           引擎每回合续期的状态（流寇、民变扰攘、豪强、游击盘踞）仍用 durationTurns 记 expiresTurn。
 *   认知面：方志「状态」卷逐卡列效（kind 印·效果徽签·余 N 日/余 N 回合/永续·来源）+ _fieldLedger 近账。
 *
 * 铁律：乘子收口在 cascade 读取点（不直改聚合值）；零状态 = 乘子 1 = 行为不变。
 * ============================================================ */
(function () {
  'use strict';

  var KIND_CN = { wonder: '奇观', disaster: '灾异', player: '圣裁', event: '风云', building: '营造' };

  function num(v, d) { var n = Number(v); return isFinite(n) ? n : (d === undefined ? 0 : d); }
  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
  function round2(n) { return Math.round(num(n) * 100) / 100; }
  function round4(n) { return Math.round(num(n) * 10000) / 10000; } // 比例账 4 位精度（0.5% 档不被抹平）

  function list(div) {
    return (div && Array.isArray(div.statusEffects)) ? div.statusEffects : [];
  }

  // 累计日钟（TM.SimTime）上的今天；钟没装（编辑器、单测）就按回合折：（回合 − 1）× 每回合天数
  function simDay(GM) {
    var ST = (typeof TM !== 'undefined' && TM.SimTime) || (typeof window !== 'undefined' && window.TM && window.TM.SimTime) || null;
    if (ST && typeof ST.now === 'function' && GM) {
      try { var d = Number(ST.now(GM)); if (isFinite(d)) return d; }
      catch (e) { /* 读档版本不对的钟会抛错；这里退回按回合折，不让一个钟挡住全国的状态结算 */ }
    }
    var per = (ST && typeof ST.configuredDays === 'function') ? num(ST.configuredDays(), 30) : 30;
    return Math.max(0, num(GM && GM.turn, 1) - 1) * per;
  }

  // 一条状态立不立得起来；立不起来给出原因（空串＝立得起来）。只拦物理上不可能的：岁入至多减尽。
  function invalidReason(raw) {
    if (!raw || typeof raw !== 'object') return '状态不是对象';
    if (!String(raw.name || '').trim()) return '状态没有名字';
    var given = function (v) { return v !== undefined && v !== null && v !== ''; };
    var ep = Number(raw.econPct), mx = Number(raw.minxinPerTurn);
    if (given(raw.econPct) && !isFinite(ep)) return 'econPct 不是数';
    if (given(raw.minxinPerTurn) && !isFinite(mx)) return 'minxinPerTurn 不是数';
    if (isFinite(ep) && ep < -1) return '岁入至多减尽（econPct 不得小于 -1，实为 ' + ep + '）';
    if (given(raw.durationDays) && !(Number(raw.durationDays) > 0)) return 'durationDays 须是正数（长存就不写）';
    if (!(isFinite(ep) && ep) && !(isFinite(mx) && mx) && !raw.desc) return '状态既无效果也无叙述';
    return '';
  }

  // 规整一条状态（AI/玩家/建筑通道共用）：白名单字段；物理上不可能的整条不立（见 invalidReason）
  function normalize(raw, GM) {
    if (invalidReason(raw)) return null;
    var name = String(raw.name).trim();
    var kind = KIND_CN[raw.kind] ? raw.kind : 'event';
    var econPct = num(raw.econPct, 0);
    var minxinPerTurn = num(raw.minxinPerTurn, 0);
    var turn = (GM && num(GM.turn, 0)) || 0;
    var days = num(raw.durationDays, NaN), turns = num(raw.durationTurns, NaN);
    var fx = {
      id: raw.id || ('zt_' + turn + '_' + name.replace(/\s/g, '').slice(0, 8) + '_' + Math.floor(Math.abs(econPct * 10000) + Math.abs(minxinPerTurn * 100))),
      kind: kind,
      name: name.slice(0, 24),
      desc: String(raw.desc || '').slice(0, 120),
      econPct: round4(econPct),
      minxinPerTurn: round2(minxinPerTurn),
      startTurn: turn,
      expiresTurn: null,
      source: String(raw.source || '').slice(0, 30)
    };
    if (isFinite(days) && days > 0) {
      fx.startDay = simDay(GM);
      fx.expiresDay = fx.startDay + Math.round(days);
    } else if (isFinite(turns) && turns > 0) {
      fx.expiresTurn = turn + Math.round(turns);
    }
    return fx;
  }

  // 余期：按日记的给日数，按回合记的给回合数，长存的给 null（方志、AI 读回共用）
  function remaining(e, GM) {
    if (!e) return null;
    if (e.expiresDay != null && isFinite(Number(e.expiresDay))) return { days: Math.max(0, Math.ceil(Number(e.expiresDay) - simDay(GM))) };
    if (e.expiresTurn != null && isFinite(Number(e.expiresTurn))) return { turns: Math.max(0, Number(e.expiresTurn) - num(GM && GM.turn, 0)) };
    return null;
  }
  function remainingText(e, GM) {
    var r = remaining(e, GM);
    if (!r) return '长存';
    return r.days != null ? '余' + r.days + '日' : '余' + r.turns + '回合';
  }

  function add(div, raw, GM, opts) {
    if (!div) return null;
    var fx = normalize(raw, GM);
    if (!fx) return null;
    if (!Array.isArray(div.statusEffects)) div.statusEffects = [];
    // 同源同名替换（建筑修缮复用/事件刷新不重复立账）
    div.statusEffects = div.statusEffects.filter(function (e) {
      return !(e && e.name === fx.name && (e.source || '') === (fx.source || ''));
    });
    div.statusEffects.push(fx);
    ledger(div, fx.econPct >= 0 ? 1 : -1, '状态「' + fx.name + '」立', GM, opts);
    return fx;
  }

  function remove(div, idOrName, source, GM, opts) {
    if (!div || !Array.isArray(div.statusEffects)) return false;
    var before = div.statusEffects.length;
    div.statusEffects = div.statusEffects.filter(function (e) {
      if (!e) return false;
      var hit = e.id === idOrName || e.name === idOrName;
      if (hit && source !== undefined && source !== null && String(e.source || '') !== String(source)) hit = false;
      return !hit;
    });
    var removed = div.statusEffects.length < before;
    if (removed) ledger(div, 0, '状态「' + String(idOrName).slice(0, 16) + '」除', GM, opts);
    return removed;
  }

  function ledger(div, delta, why, GM, opts) {
    if (opts && opts.strictLedger === true) {
      var fp = (typeof TM !== 'undefined' && TM.FieldPipes) || (typeof window !== 'undefined' && window.TM && window.TM.FieldPipes);
      if (!fp || typeof fp.ledgerPush !== 'function') throw new Error('地块状态近账未就绪');
      fp.ledgerPush(div,'status',delta,why,GM);
      return;
    }
    try {
      var FP = (typeof TM !== 'undefined' && TM.FieldPipes) || (typeof window !== 'undefined' && window.TM && window.TM.FieldPipes);
      if (FP && typeof FP.ledgerPush === 'function') FP.ledgerPush(div, 'status', delta, why, GM);
    } catch (_) {}
  }

  // 地方经济乘子：cascade computeTaxAmount 的读取点。零状态 = 1（行为不变）。
  //   每条至多把岁入减到零（1 + econPct 不小于 0）；连乘不再夹 [0.5,1.6]（2026-11-17）。
  function econProduct(fx) {
    var m = 1;
    for (var i = 0; i < fx.length; i += 1) {
      if (fx[i] && isFinite(Number(fx[i].econPct))) m *= Math.max(0, 1 + Number(fx[i].econPct));
    }
    return m;
  }
  function econMult(div) { return round4(econProduct(list(div))); }

  // 裁判加/除前核对同一真实乘子。旧算法溢出时 num 会把 Infinity 当作 0，
  // 或最后四位舍入溢出。拒这种假零/无穷，不另设倍率上限，也不改变旧档读取。
  function checkedEconMult(rows) {
    var m = econProduct(rows), rounded = round4(m);
    return Number.isFinite(m) && Number.isFinite(rounded) ? rounded : null;
  }

  // 使用状态本来就会结算的区划树。工具不会往不可到达的旧档分支挂状态。
  function rootTrees(GM) {
    var ah = GM && GM.adminHierarchy;
    return ah && typeof ah === 'object' ? Object.keys(ah).map(function(k) { return ah[k]; }) : [];
  }
  function children(div) { return div.children || div.divisions; }
  function tracks(GM, target) {
    var seen = new Set();
    function inList(ds) {
      return Array.isArray(ds) && ds.some(function(div) {
        if (!div || seen.has(div)) return false;
        if (div === target) return true;
        seen.add(div);
        return inList(children(div));
      });
    }
    return rootTrees(GM).some(function(tree) { return tree && inList(tree.divisions); });
  }

  // 每回合确定性步（endturn-core·BuildingWorks.tick 之后·final aggregate 之前）：
  // ①过期状态清除（按日记的对日钟、按回合记的对回合）②minxinPerTurn 摊民心叶（民心不出 0～100）③繁荣度缓变（有 prosperity 字段才动）
  // 只扫游戏里那份区划（GM.adminHierarchy）。区划只留游戏里那份（GM），剧本库那份只给开局与编辑器（2026-11-15）；11-14 两份都扫的补丁撤去。
  //   原先只扫剧本库那份：游戏里挂的状态从不过期、状态的民心从不落、繁荣从不漂（11-14 查出）。
  function tick(GM, P) {
    var stat = { expired: 0, minxinTouched: 0, prosperityDrift: 0, activeTotal: 0 };
    if (!GM) return stat;
    var turn = num(GM.turn, 0), today = simDay(GM);
    var trees = rootTrees(GM), seen = typeof Set !== 'undefined' ? new Set() : null;
    trees.forEach(function (fh) {
      if (!fh || !fh.divisions) return;
      (function walk(ds) {
        ds.forEach(function (div) {
          if (!div) return;
          if (seen) { if (seen.has(div)) return; seen.add(div); }
          var kids = children(div);
          if (Array.isArray(div.statusEffects) && div.statusEffects.length) {
            // ① 过期
            var keep = div.statusEffects.filter(function (e) {
              if (!e) return false;
              var dayDue = e.expiresDay != null && isFinite(Number(e.expiresDay)) && today >= Number(e.expiresDay);
              if (dayDue || (e.expiresTurn != null && turn >= e.expiresTurn)) {
                stat.expired += 1;
                ledger(div, 0, '状态「' + e.name + '」终（期满）', GM);
                return false;
              }
              return true;
            });
            div.statusEffects = keep;
            stat.activeTotal += keep.length;
            // ② 民心摊叶（状态合计；民心不出 0～100——物理上限。2026-11-17 起不再夹每回合 ±2、不再设地板 20）
            //   0、100 只拦往那一头走：本就越界的旧数据不被往回拽。
            var mxSum = 0;
            keep.forEach(function (e) { mxSum += num(e.minxinPerTurn, 0); });
            if (mxSum && (div.minxin !== undefined || div.minxinLocal !== undefined)) {
              var cur = num(div.minxin, num(div.minxinLocal, 60));
              var next = round2(mxSum < 0 ? Math.max(cur + mxSum, Math.min(cur, 0)) : Math.min(cur + mxSum, Math.max(cur, 100)));
              if (next !== cur) {
                if (div.minxin !== undefined) div.minxin = next;
                if (div.minxinLocal !== undefined) div.minxinLocal = next;
                stat.minxinTouched += 1;
                try {
                  var FP = (typeof TM !== 'undefined' && TM.FieldPipes) || null;
                  if (FP) FP.ledgerPush(div, 'minxin', next - cur, '地方状态所致', GM);
                } catch (_) {}
              }
            }
          }
          // ③ 繁荣度缓变（仅当字段已存在——不凭空造字段；taxBase('prosperity') 读它=经济联动闭环）
          var isLeaf = !(kids && kids.length);
          if (isLeaf && isFinite(num(div.prosperity, NaN))) {
            var mx = num(div.minxin, num(div.minxinLocal, NaN));
            var drift = 0;
            if (isFinite(mx)) drift += (mx - 55) * 0.02;
            drift += (econMult(div) - 1) * 4;
            if (div._warZone) drift -= 1;
            if (div._revoltActive) drift -= 1.5;
            drift = clamp(drift, -2, 1);
            if (Math.abs(drift) >= 0.05) {
              var pNext = round2(clamp(num(div.prosperity) + drift, 5, 95));
              if (pNext !== num(div.prosperity)) {
                try {
                  var FP2 = (typeof TM !== 'undefined' && TM.FieldPipes) || null;
                  if (FP2) FP2.ledgerPush(div, 'prosperity', round2(pNext - num(div.prosperity)), '治势缓变（民心/状态/兵燹）', GM);
                } catch (_) {}
                div.prosperity = pNext;
                stat.prosperityDrift += 1;
              }
            }
          }
          if (kids && kids.length) walk(kids);
        });
      })(fh.divisions);
    });
    return stat;
  }

  // 日拍轻量到期清理：只清 expiresDay <= today 的地方状态，不推民心、不漂繁荣（留给 30 日月结 tick）。
  function expireByDay(GM, todayOverride) {
    var stat = { expired: 0, activeTotal: 0 };
    if (!GM) return stat;
    var today = (todayOverride != null && isFinite(Number(todayOverride)))
      ? Math.max(0, Math.floor(Number(todayOverride)))
      : simDay(GM);
    var trees = rootTrees(GM), seen = typeof Set !== 'undefined' ? new Set() : null;
    trees.forEach(function (fh) {
      if (!fh || !fh.divisions) return;
      (function walk(ds) {
        ds.forEach(function (div) {
          if (!div) return;
          if (seen) { if (seen.has(div)) return; seen.add(div); }
          if (Array.isArray(div.statusEffects) && div.statusEffects.length) {
            var keep = div.statusEffects.filter(function (e) {
              if (!e) return false;
              var dayDue = e.expiresDay != null && isFinite(Number(e.expiresDay)) && today >= Number(e.expiresDay);
              if (dayDue) {
                stat.expired += 1;
                ledger(div, 0, '状态「' + e.name + '」终（期满）', GM);
                return false;
              }
              return true;
            });
            div.statusEffects = keep;
            stat.activeTotal += keep.length;
          }
          var kids = children(div);
          if (kids && kids.length) walk(kids);
        });
      })(fh.divisions);
    });
    return stat;
  }

  var api = {
    KIND_CN: KIND_CN,
    list: list,
    tracks: tracks,
    normalize: normalize,
    invalidReason: invalidReason,
    remaining: remaining,
    remainingText: remainingText,
    add: add,
    remove: remove,
    econMult: econMult,
    checkedEconMult: checkedEconMult,
    expireByDay: expireByDay,
    tick: tick
  };

  if (typeof window !== 'undefined') {
    window.TM = window.TM || {};
    window.TM.RegionStatus = api;
  } else if (typeof globalThis !== 'undefined') {
    globalThis.TM = globalThis.TM || {};
    globalThis.TM.RegionStatus = api;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
