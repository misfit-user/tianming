// tm-referee-read-tools.js — 裁判只读工具与「先看后写」闭环（推演两分·M2）
//
// 职责（tuiyan-liangfen.md §3.6、§3.7）：
//   1. 纯只读、零修改 GM/P，供裁判与子裁判按需调阅人物、关系、地块、势力、军队、朝政、任意路径、全局检索与规矩包。
//   2. 每次查到具体实体时，经 TM.Referee.Writes.show(ctx, key) 把现值登记进当前对话的 seenBook，
//      令下一轮写口自然通过「先看后写」闸，无需先被写前闸拦一次。
//   3. 相同查询若前次结果仍在当前对话眼前且现状未变，直接回「与第 N 轮回执〔rK〕所得相同」省上下文；
//      前次结果已被折起/压掉或世上现状已变，则自动重给全量并刷新 seenBook。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};

  function str(v) { return v == null ? '' : String(v).trim(); }
  function world() { return global.GM || null; }
  function writes() { return Referee.Writes || null; }
  function agentRead() { return TM.Endturn && TM.Endturn.AgentReadTools ? TM.Endturn.AgentReadTools : null; }
  function clip(s, n) {
    s = String(s == null ? '' : s);
    return s.length > n ? s.slice(0, n) + '…（共 ' + s.length + ' 字）' : s;
  }

  function safeShow(ctx, ref) {
    var W = writes();
    if (!W || typeof W.show !== 'function' || !ctx || !ctx.seen) return null;
    try { return W.show(ctx, ref); }
    catch (_e) { return null; /* 非该类标或数据不全时跳过，不阻塞其余维度展示 */ }
  }

  function canonicalKey(name, input) {
    var obj = input && typeof input === 'object' ? input : {};
    var keys = Object.keys(obj).sort();
    var parts = keys.map(function(k) { return k + '=' + JSON.stringify(obj[k]); });
    return 'q:' + name + ':' + parts.join('&');
  }

  // 简易稳定哈希（仅用于同一会话内判断查询输出是否变化，非安全摘要）
  function hashText(s) {
    var h = 2166136261;
    s = String(s || '');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return String(s.length) + ':' + (h >>> 0).toString(16);
  }

  function dedupWrap(name, fn) {
    return async function(input, ctx) {
      var res = await fn(input || {}, ctx);
      if (!res || !res.ok) return res || { ok: false, reason: '查询未返回结果' };
      var text = str(res.text);
      if (ctx && ctx.seen && typeof ctx.seen.get === 'function' && typeof ctx.seen.saw === 'function') {
        var qk = canonicalKey(name, input);
        var sig = hashText(text);
        var prev = ctx.seen.get(qk);
        if (prev && prev.valid && prev.fact === sig) {
          return { ok: true, text: '与第 ' + prev.round + ' 轮回执〔' + prev.at + '〕所得相同（现状未变）。' };
        }
        ctx.seen.saw(qk, text.slice(0, 120), null, sig);
      }
      return res;
    };
  }

  function entityRef(it) {
    if (!it) return '';
    return str(it.id != null ? it.id : it.name);
  }

  function showPairByKind(ctx, prefix, aRef, bRef) {
    if (!aRef || !bRef) return null;
    var pair = safeShow(ctx, prefix + ':' + aRef + '|' + bRef);
    if (!pair) pair = safeShow(ctx, prefix + ':' + bRef + '|' + aRef);
    return pair;
  }

  function inspectPerson(input, ctx) {
    var W = writes();
    var g = world();
    if (!g) return { ok: false, reason: '当前世界未就绪' };
    var who = str(input.who);
    var side = str(input.side);
    if (!who) return { ok: false, reason: '须写明要查的人物编号或全名（who）' };
    if (!W || typeof W.find !== 'function') return { ok: false, reason: '裁判写口框架未就绪（TM.Referee.Writes）' };

    var found = W.find('char', who, side);
    if (!found.it) return { ok: false, reason: W.missText('char', who, found, side) };

    var ch = found.it;
    var ref = entityRef(ch);
    var lines = [];
    var seenTexts = [];

    ['char', 'mind', 'where', 'merit', 'goal'].forEach(function(kind) {
      var got = safeShow(ctx, kind + ':' + ref);
      if (got && got.text) seenTexts.push(got.text);
    });

    lines.push('【人物档案】' + str(ch.name) + (ch.id != null ? '〔' + ch.id + '〕' : '') + (ch.zi ? ' 字' + ch.zi : ''));
    if (seenTexts.length) {
      lines.push('── 现值快照（已入先看后写账）──');
      seenTexts.forEach(function(t) { lines.push('· ' + t); });
    }
    if (TM.Person && typeof TM.Person.brief === 'function') {
      try {
        var brief = TM.Person.brief(ch, { detailed: true, gm: g });
        if (typeof brief === 'string' && brief.trim()) {
          lines.push('── 人物简况 ──\n' + clip(brief.trim(), 900));
        } else if (brief && typeof brief === 'object' && brief.text) {
          lines.push('── 人物简况 ──\n' + clip(String(brief.text).trim(), 900));
        }
      } catch (_e) { /* brief 缺依赖时降级用基础字段 */ }
    }
    var meta = [];
    if (ch.faction) meta.push('势力：' + ch.faction);
    if (ch.officialTitle || ch.title) meta.push('官职：' + (ch.officialTitle || ch.title));
    if (ch.party) meta.push('党派：' + ch.party);
    if (ch.family) meta.push('家族：' + ch.family);
    if (ch.age != null) meta.push('年岁：' + ch.age);
    if (meta.length) lines.push('基本：' + meta.join('；'));
    if (Array.isArray(ch._memory) && ch._memory.length) {
      var mems = ch._memory.slice(-6).map(function(m) {
        return typeof m === 'string' ? m : str((m && (m.text || m.content || m.summary)) || '');
      }).filter(Boolean);
      if (mems.length) lines.push('近期记忆：' + mems.join('；'));
    }
    return { ok: true, text: lines.join('\n') };
  }

  async function inspectRelation(input, ctx) {
    var W = writes();
    var g = world();
    if (!g) return { ok: false, reason: '当前世界未就绪' };
    var a = str(input.a);
    var b = str(input.b);
    var kind = str(input.kind);
    var lines = [];

    if (a && b) {
      if (kind !== 'fac') {
        var ca = W && W.find ? W.find('char', a) : null;
        var cb = W && W.find ? W.find('char', b) : null;
        if (ca && ca.it && cb && cb.it) {
          var aff = showPairByKind(ctx, 'affinity', entityRef(ca.it), entityRef(cb.it));
          if (aff && aff.text) lines.push('【人物亲疏】' + aff.text);
          else lines.push('【人物亲疏】' + str(ca.it.name) + ' 与 ' + str(cb.it.name) + ' 暂无双人亲疏条目。');
        } else if (kind === 'char') {
          if (ca && !ca.it) return { ok: false, reason: W.missText('char', a, ca) };
          if (cb && !cb.it) return { ok: false, reason: W.missText('char', b, cb) };
        }
      }
      if (kind !== 'char') {
        var fa = W && W.find ? W.find('fac', a) : null;
        var fb = W && W.find ? W.find('fac', b) : null;
        if (fa && fa.it && fb && fb.it) {
          var pr = showPairByKind(ctx, 'pair', entityRef(fa.it), entityRef(fb.it));
          if (pr && pr.text) lines.push('【势力关系与和战】' + pr.text);
          else lines.push('【势力关系与和战】' + str(fa.it.name) + ' 与 ' + str(fb.it.name) + ' 暂无双边关系细账。');
        } else if (kind === 'fac') {
          if (fa && !fa.it) return { ok: false, reason: W.missText('fac', a, fa) };
          if (fb && !fb.it) return { ok: false, reason: W.missText('fac', b, fb) };
        }
      }
      if (!lines.length) return { ok: false, reason: '未能将「' + a + '」与「' + b + '」配成同类的两人或两方，请核对编号或全名' };
      return { ok: true, text: lines.join('\n') };
    }

    var single = a || b;
    if (!single) return { ok: false, reason: '须写明至少一位人物或势力（a，或同时给 a 与 b）' };
    var ch = W && W.find ? W.find('char', single) : null;
    var fac = W && W.find ? W.find('fac', single) : null;
    if (ch && ch.it) {
      var cs = safeShow(ctx, 'char:' + entityRef(ch.it));
      if (cs && cs.text) lines.push('· ' + cs.text);
    }
    if (fac && fac.it) {
      var fs = safeShow(ctx, 'fac:' + entityRef(fac.it));
      if (fs && fs.text) lines.push('· ' + fs.text);
    }
    var ar = agentRead();
    if (ar && typeof ar.handle === 'function') {
      var rel = await ar.handle('get_relations', { name: (ch && ch.it ? ch.it.name : (fac && fac.it ? fac.it.name : single)) }, { GM: g });
      if (rel && rel.text) lines.push(rel.text);
    }
    if (!lines.length) return { ok: false, reason: '未查到「' + single + '」的关系数据' };
    return { ok: true, text: lines.join('\n') };
  }

  function inspectPlace(input, ctx) {
    var W = writes();
    var g = world();
    if (!g) return { ok: false, reason: '当前世界未就绪' };
    var ref = str(input.place);
    var side = str(input.side);
    if (!ref) return { ok: false, reason: '须写明要查的地块编号或名称（place）' };
    if (!W || typeof W.find !== 'function') return { ok: false, reason: '裁判写口框架未就绪' };

    var found = W.find('place', ref, side);
    if (!found.it) return { ok: false, reason: W.missText('place', ref, found, side) };

    var d = found.it;
    var keyRef = entityRef(d);
    var lines = ['【地块档案】' + str(d.name) + (d.id != null ? '〔' + d.id + '〕' : '')];
    var owner = typeof W.placeOwner === 'function' ? W.placeOwner(d) : null;
    if (owner) lines.push('现属势力：' + str(owner.name) + (owner.id != null ? '〔' + owner.id + '〕' : ''));

    ['population', 'regionProsperity', 'postRoute', 'regionStatus', 'territory', 'famineSignal'].forEach(function(kind) {
      var got = safeShow(ctx, kind + ':' + keyRef);
      if (got && got.text) lines.push('· ' + got.text);
    });

    var stat = g.provinceStats && (g.provinceStats[d.name] || g.provinceStats[d.id]);
    if (stat && typeof stat === 'object') {
      var bits = [];
      ['governor', 'prosperity', 'minxin', 'corruption', 'tax', 'unrest', 'population'].forEach(function(k) {
        if (stat[k] != null && stat[k] !== '') bits.push(k + '=' + stat[k]);
      });
      if (bits.length) lines.push('省/州近账：' + bits.join('，'));
    }
    if (Array.isArray(d.children) && d.children.length) {
      lines.push('下辖（' + d.children.length + '）：' + d.children.slice(0, 15).map(function(c) { return str(c && c.name); }).filter(Boolean).join('、'));
    }
    return { ok: true, text: lines.join('\n') };
  }

  function inspectFaction(input, ctx) {
    var W = writes();
    var g = world();
    if (!g) return { ok: false, reason: '当前世界未就绪' };
    var ref = str(input.faction);
    if (!ref) return { ok: false, reason: '须写明要查的势力编号或名称（faction）' };
    if (!W || typeof W.find !== 'function') return { ok: false, reason: '裁判写口框架未就绪' };

    var found = W.find('fac', ref);
    if (!found.it) return { ok: false, reason: W.missText('fac', ref, found) };

    var f = found.it;
    var keyRef = entityRef(f);
    var lines = ['【势力档案】' + str(f.name) + (f.id != null ? '〔' + f.id + '〕' : '')];
    var snap = safeShow(ctx, 'fac:' + keyRef);
    if (snap && snap.text) lines.push('现值：' + snap.text);

    var armies = (Array.isArray(g.armies) ? g.armies : []).filter(function(a) {
      return a && (a.faction === f.name || (f.id && a.factionId === f.id));
    });
    if (armies.length) {
      lines.push('辖军（' + armies.length + ' 支）：' + armies.slice(0, 12).map(function(a) {
        return str(a.name) + '(' + (a.soldiers != null ? a.soldiers : '?') + '兵·驻' + (a.location || '?') + ')';
      }).join('、'));
    }
    var wars = (Array.isArray(g.activeWars) ? g.activeWars : []).filter(function(w) {
      return w && w.status !== 'ended' && (w.attacker === f.name || w.defender === f.name || w.attackerId === f.id || w.defenderId === f.id);
    });
    if (wars.length) {
      lines.push('在战：' + wars.map(function(w) { return (w.attacker || '?') + ' vs ' + (w.defender || '?'); }).join('；'));
    }
    var treaties = (Array.isArray(g.treaties) ? g.treaties : []).filter(function(t) {
      return t && t.status !== 'broken' && t.status !== 'expired' &&
        (t.a === f.name || t.b === f.name || (Array.isArray(t.parties) && (t.parties.indexOf(f.name) >= 0 || (f.id && t.parties.indexOf(f.id) >= 0))));
    });
    if (treaties.length) {
      lines.push('有效条约：' + treaties.slice(0, 10).map(function(t) { return (t.kind || t.type || '约') + '(' + (t.a || (t.parties || []).join('·')) + ')'; }).join('、'));
    }
    if (f.treasury != null) lines.push('势力库：' + clip(JSON.stringify(f.treasury), 200));
    if (f.liege) lines.push('宗主：' + f.liege);
    if (Array.isArray(f.vassals) && f.vassals.length) lines.push('藩属：' + f.vassals.join('、'));
    return { ok: true, text: lines.join('\n') };
  }

  function inspectArmy(input, ctx) {
    var W = writes();
    var g = world();
    if (!g) return { ok: false, reason: '当前世界未就绪' };
    var ref = str(input.army);
    var side = str(input.side);
    if (!ref) return { ok: false, reason: '须写明要查的军队编号或名称（army）' };
    if (!W || typeof W.find !== 'function') return { ok: false, reason: '裁判写口框架未就绪' };

    var found = W.find('army', ref, side);
    if (!found.it) return { ok: false, reason: W.missText('army', ref, found, side) };

    var a = found.it;
    var keyRef = entityRef(a);
    var lines = ['【军队档案】' + str(a.name) + (a.id != null ? '〔' + a.id + '〕' : '')];
    var snap = safeShow(ctx, 'army:' + keyRef);
    if (snap && snap.text) lines.push('现值：' + snap.text);
    var bits = [];
    ['faction', 'commander', 'soldiers', 'morale', 'training', 'supply', 'loyalty', 'location', 'destination'].forEach(function(k) {
      if (a[k] != null && a[k] !== '') bits.push(k + '=' + a[k]);
    });
    if (bits.length) lines.push('细项：' + bits.join('，'));
    return { ok: true, text: lines.join('\n') };
  }

  function inspectPolitics(input, ctx) {
    var W = writes();
    var g = world();
    if (!g) return { ok: false, reason: '当前世界未就绪' };
    var kind = str(input.kind);
    var ref = str(input.ref);
    var other = str(input.other);
    var side = str(input.side);
    var lines = [];

    if (kind === 'era') {
      var s1 = safeShow(ctx, 'eraStability:socialStability');
      var s2 = safeShow(ctx, 'taxPressure:taxPressure');
      lines.push('【大势与时代状态】回合 ' + (g.turn || 0));
      if (s1 && s1.text) lines.push('· ' + s1.text);
      if (s2 && s2.text) lines.push('· ' + s2.text);
      if (g.eraState) lines.push('时代阶段：' + clip(JSON.stringify(g.eraState), 300));
      return { ok: true, text: lines.join('\n') };
    }

    if (kind === 'measure') {
      var M = Referee.Measures;
      if (!M) return { ok: false, reason: '自定义记量模块未就绪' };
      if (ref) {
        var mv = safeShow(ctx, 'measure:' + ref);
        if (!mv) return { ok: false, reason: '未找到已登记的自定义记量「' + ref + '」' };
        return { ok: true, text: '【自定义记量】' + mv.text };
      }
      var allM = M.list(g);
      if (!allM.length) return { ok: true, text: '【自定义记量】当前本局尚未登记任何自定义记量。' };
      lines.push('【自定义记量列表（共 ' + allM.length + ' 项）】');
      allM.forEach(function(m) {
        var got = safeShow(ctx, 'measure:' + m.key);
        lines.push('· ' + (got ? got.text : (m.key + ' = ' + m.value + m.unit)));
      });
      return { ok: true, text: lines.join('\n') };
    }

    if (kind === 'timeline') {
      var TL = TM.Timeline;
      if (!TL) return { ok: false, reason: '时间线模块未就绪' };
      if (ref) {
        var tv = safeShow(ctx, 'timeline:' + ref);
        if (!tv) return { ok: false, reason: '未找到待兑现排期「' + ref + '」' };
        return { ok: true, text: '【排期详情】' + tv.text };
      }
      var pend = TL.listPending(g) || [];
      var rev = TL.listPendingReview(g) || [];
      lines.push('【时间线排期】待兑现 ' + pend.length + ' 项，待复核回案 ' + rev.length + ' 项');
      pend.slice(0, 20).forEach(function(e) {
        var sv = safeShow(ctx, 'timeline:' + e.id);
        lines.push('· ' + (sv ? sv.text : ('[' + e.id + '] 第' + e.day + '日 ' + e.title)));
      });
      if (rev.length) {
        lines.push('── 待复核回案 ──');
        rev.slice(0, 12).forEach(function(r) {
          lines.push('· [' + r.id + '] ' + (r.status || '') + ' · ' + str(r.title) + (r.reason ? '（' + r.reason + '）' : ''));
        });
      }
      return { ok: true, text: lines.join('\n') };
    }

    if (kind === 'party') {
      if (ref && W && W.find) {
        var fp = W.find('party', ref, side);
        if (!fp.it) return { ok: false, reason: W.missText('party', ref, fp, side) };
        var pRef = entityRef(fp.it);
        lines.push('【党派档案】' + str(fp.it.name));
        ['partyFortune', 'partyAgenda', 'partyChief'].forEach(function(k) {
          var got = safeShow(ctx, k + ':' + pRef);
          if (got && got.text) lines.push('· ' + got.text);
        });
        if (other) {
          var fp2 = W.find('party', other, side);
          if (fp2 && fp2.it) {
            var bond = showPairByKind(ctx, 'partyBond', pRef, entityRef(fp2.it));
            if (bond && bond.text) lines.push('· ' + bond.text);
          }
        }
        return { ok: true, text: lines.join('\n') };
      }
      var ps = Array.isArray(g.parties) ? g.parties : [];
      lines.push('【党派一览（共 ' + ps.length + ' 个）】');
      ps.slice(0, 16).forEach(function(p) {
        if (!p) return;
        var pKey = entityRef(p);
        if (pKey) safeShow(ctx, 'partyFortune:' + pKey);
        lines.push('· ' + str(p.name) + (p.id != null ? '〔' + p.id + '〕' : '') + '（影响 ' + (p.influence != null ? p.influence : '?') + '，凝聚 ' + (p.cohesion != null ? p.cohesion : '?') + (p.leader ? '，党首 ' + p.leader : '') + '）');
      });
      return { ok: true, text: lines.join('\n') };
    }

    if (kind === 'class') {
      if (ref && W && W.find) {
        var fc = W.find('class', ref, side);
        if (!fc.it) return { ok: false, reason: W.missText('class', ref, fc, side) };
        var cRef = entityRef(fc.it);
        lines.push('【阶层档案】' + str(fc.it.name) + (fc.it.id != null ? '〔' + fc.it.id + '〕' : ''));
        ['classInfluence', 'classAlert', 'classDemand'].forEach(function(k) {
          var got = safeShow(ctx, k + ':' + cRef);
          if (got && got.text) lines.push('· ' + got.text);
        });
        return { ok: true, text: lines.join('\n') };
      }
      var cs = Array.isArray(g.classes) ? g.classes : [];
      lines.push('【阶层一览（共 ' + cs.length + ' 个）】');
      cs.slice(0, 16).forEach(function(c) {
        if (!c) return;
        var cKey = entityRef(c);
        if (cKey) safeShow(ctx, 'classInfluence:' + cKey);
        lines.push('· ' + str(c.name) + (c.id != null ? '〔' + c.id + '〕' : '') + '（满意 ' + (c.satisfaction != null ? c.satisfaction : '?') + '，影响 ' + (c.influence != null ? c.influence : '?') + '）');
      });
      return { ok: true, text: lines.join('\n') };
    }

    if (kind === 'item') {
      if (ref && W && W.find) {
        var fi = W.find('item', ref);
        if (!fi.it) return { ok: false, reason: W.missText('item', ref, fi) };
        var gotI = safeShow(ctx, 'item:' + entityRef(fi.it));
        return { ok: true, text: '【物品档案】' + (gotI ? gotI.text : str(fi.it.name)) };
      }
      var items = Array.isArray(g.items) ? g.items : [];
      lines.push('【物品册（共 ' + items.length + ' 件）】');
      items.slice(0, 20).forEach(function(it) {
        lines.push('· ' + str(it.name) + (it.id != null ? '〔' + it.id + '〕' : '') + '（持有：' + (it.owner || '未记') + '）');
      });
      return { ok: true, text: lines.join('\n') };
    }

    if (kind === 'edict') {
      if (ref) {
        ['edictTransit', 'edictExecution', 'policyRepeal', 'examPlaces'].forEach(function(k) {
          var got = safeShow(ctx, k + ':' + ref);
          if (got && got.text) lines.push('· ' + got.text);
        });
      }
      var tr = Array.isArray(g._edictTracker) ? g._edictTracker : [];
      var act = Array.isArray(g.activeEdicts) ? g.activeEdicts : [];
      lines.push('【诏令与国策】追踪 ' + tr.length + ' 项，现行诏令 ' + act.length + ' 项');
      tr.slice(-15).forEach(function(e) {
        lines.push('· [' + (e.id || '?') + '] ' + clip(e.content || e.title || '', 100) + '（' + (e.status || e.stage || '') + '）');
      });
      return { ok: true, text: lines.join('\n') };
    }

    if (kind === 'issue') {
      if (ref) {
        ['issueAnalysis', 'courtStall', 'heldReissue', 'caseReview'].forEach(function(k) {
          var got = safeShow(ctx, k + ':' + ref);
          if (got && got.text) lines.push('· ' + got.text);
        });
      }
      var issues = Array.isArray(g.currentIssues) ? g.currentIssues : [];
      var cases = g.corruption && Array.isArray(g.corruption.activeCases) ? g.corruption.activeCases : [];
      lines.push('【时局要务与待决弹章】要务 ' + issues.length + ' 件，弹章 ' + cases.length + ' 件');
      issues.slice(0, 15).forEach(function(is) {
        lines.push('· [' + (is.id || '?') + '] ' + str(is.title) + '（' + (is.status || 'pending') + '）');
      });
      cases.slice(0, 10).forEach(function(ca) {
        lines.push('· [弹章 ' + (ca.id || '?') + '] ' + str(ca.title || ca.target) + '（' + (ca.status || '') + '）');
      });
      return { ok: true, text: lines.join('\n') };
    }

    if (kind === 'project') {
      if (ref) {
        var pv = safeShow(ctx, 'projectProgress:' + ref);
        if (pv && pv.text) return { ok: true, text: '【工程项目】' + pv.text };
      }
      var projs = Array.isArray(g.activeProjects) ? g.activeProjects : [];
      lines.push('【在办工程（共 ' + projs.length + ' 项）】');
      projs.slice(0, 15).forEach(function(p) {
        lines.push('· [' + (p.id || '?') + '] ' + str(p.name || p.title) + '（进度 ' + (p.progress != null ? p.progress : '?') + '%）');
      });
      return { ok: true, text: lines.join('\n') };
    }

    if (kind === 'order') {
      if (ref) {
        ['orderProgress', 'dialogueDelay', 'ruleMiss'].forEach(function(k) {
          var got = safeShow(ctx, k + ':' + ref);
          if (got && got.text) lines.push('· ' + got.text);
        });
      }
      var dirs = Array.isArray(g._playerDirectives) ? g._playerDirectives : [];
      lines.push('【交办与问天指令】问天在册 ' + dirs.length + ' 条');
      dirs.slice(0, 15).forEach(function(d) {
        lines.push('· [' + (d.id || '?') + '] (' + (d.type || 'rule') + ') ' + clip(d.content || '', 90));
      });
      return { ok: true, text: lines.join('\n') };
    }

    if (kind === 'memorial') {
      var mems = Array.isArray(g.memorials) ? g.memorials : [];
      if (ref) {
        var hit = mems.find(function(m) { return m && (String(m.id) === ref || str(m.title) === ref); });
        if (!hit) return { ok: false, reason: '未找到奏疏「' + ref + '」' };
        return { ok: true, text: '【奏疏】[' + (hit.id || '?') + '] ' + str(hit.from) + '《' + str(hit.title) + '》（' + (hit.status || '') + '）\n' + clip(hit.content || hit.summary || '', 1200) };
      }
      lines.push('【奏疏列表（共 ' + mems.length + ' 份）】');
      mems.slice(-15).forEach(function(m) {
        lines.push('· [' + (m.id || '?') + '] ' + str(m.from) + '《' + str(m.title) + '》（' + (m.status || 'pending') + '）');
      });
      return { ok: true, text: lines.join('\n') };
    }

    if (kind === 'fiscal') {
      lines.push('【财计国用】');
      if (g.guoku) lines.push('国库：' + clip(JSON.stringify({ money: g.guoku.money, grain: g.guoku.grain, cloth: g.guoku.cloth }), 200));
      if (g.neitang) lines.push('内帑：' + clip(JSON.stringify({ money: g.neitang.money, grain: g.neitang.grain, cloth: g.neitang.cloth }), 200));
      if (side && W && W.find) {
        var ff = W.find('fac', side);
        if (ff && ff.it && ff.it.treasury) lines.push(str(ff.it.name) + ' 库账：' + clip(JSON.stringify(ff.it.treasury), 240));
      }
      if (TM.PublicTreasury && typeof TM.PublicTreasury.listAccounts === 'function') {
        try {
          var accts = TM.PublicTreasury.listAccounts(g) || [];
          if (accts.length) lines.push('公库账户数：' + accts.length);
        } catch (_e) { /* 无公库账户时忽略 */ }
      }
      return { ok: true, text: lines.join('\n') };
    }

    if (kind === 'office') {
      if (TM.OfficeHolderState && typeof TM.OfficeHolderState.positions === 'function') {
        try {
          var filter = {};
          if (side && W && W.find) {
            var sf = W.find('fac', side);
            if (sf && sf.it && sf.it.id) filter.organizationId = sf.it.id;
          }
          var posList = TM.OfficeHolderState.positions(g, filter) || [];
          lines.push('【官制职席（共 ' + posList.length + ' 席）】');
          posList.slice(0, 30).forEach(function(p) {
            var pos = p && p.pos ? p.pos : p;
            var nm = str(pos && pos.name);
            var h = str(pos && (pos.holder || (Array.isArray(pos.actualHolders) && pos.actualHolders.map(function(x) { return x && x.name; }).filter(Boolean).join('、'))));
            lines.push('· ' + nm + (pos && pos.id ? '〔' + pos.id + '〕' : '') + '：' + (h || '空缺'));
          });
          return { ok: true, text: lines.join('\n') };
        } catch (_e) { /* 回退读 GM.officeTree */ }
      }
      var tree = Array.isArray(g.officeTree) ? g.officeTree : [];
      lines.push('【官制树（顶层部门 ' + tree.length + ' 个）】' + tree.slice(0, 15).map(function(n) { return str(n && n.name); }).filter(Boolean).join('、'));
      return { ok: true, text: lines.join('\n') };
    }

    if (kind === 'ledger') {
      var WO = Referee.WorldOps;
      if (!WO || typeof WO.listLedgers !== 'function') return { ok: false, reason: '自定义账册模块未就绪' };
      if (ref) {
        var lv = safeShow(ctx, 'ledger:' + ref);
        if (!lv) return { ok: false, reason: '未找到自定义账册「' + ref + '」' };
        var dPath = typeof WO.ledgerDataPath === 'function' ? WO.ledgerDataPath(ref) : ('customLedgers.' + ref + '.data');
        safeShow(ctx, 'path:' + dPath);
        var detail = WO.readPath(g, dPath, { limit: 20, depth: 3 });
        return { ok: true, text: '【自定义账册】' + lv.text + (detail && detail.ok ? '\n' + detail.text : '') };
      }
      var allL = WO.listLedgers(g);
      if (!allL.length) return { ok: true, text: '【自定义账册】当前本局尚未建立任何自定义账册（可用 createLedger 新建）。' };
      lines.push('【自定义账册列表（共 ' + allL.length + ' 册）】');
      allL.forEach(function(l) {
        var gotL = safeShow(ctx, 'ledger:' + l.name);
        var lPath = l.path || (typeof WO.ledgerPath === 'function' ? WO.ledgerPath(l.name) : ('customLedgers.' + l.name));
        lines.push('· ' + (gotL ? gotL.text : (lPath + ' (' + l.kind + ', ' + l.size + ')')));
      });
      return { ok: true, text: lines.join('\n') };
    }

    return { ok: false, reason: '不支持的 kind：' + kind };
  }

  function exploreWorld(input) {
    var g = world();
    if (!g) return { ok: false, reason: '当前世界未就绪' };
    var WO = Referee.WorldOps;
    if (WO && typeof WO.explore === 'function') {
      return WO.explore(g, {
        path: str(input.path),
        prefix: str(input.prefix),
        includeInternal: input.includeInternal === true,
        offset: input.offset,
        limit: input.limit
      });
    }
    var keys = Object.keys(g).filter(function(k) { return input.includeInternal === true || k.charAt(0) !== '_'; });
    return { ok: true, text: '【目录·GM】共 ' + keys.length + ' 键：' + keys.slice(0, 40).join('、') };
  }

  async function inspectPath(input, ctx) {
    var g = world();
    if (!g) return { ok: false, reason: '当前世界未就绪' };
    var rawPath = str(input.path);
    if (!rawPath) return { ok: false, reason: '须写明要查的路径（path）' };

    var WO = Referee.WorldOps;
    if (WO && typeof WO.isPathSensitive === 'function' && WO.isPathSensitive(g, rawPath)) {
      return { ok: false, reason: '敏感凭据字段不可读取' };
    }

    var lines = [];
    // 若对应裁判自定义记量或自定义账册，同步登记先看后写键（兼容带引号/含空格的规范路径）
    var M = Referee.Measures;
    if (M && typeof M.get === 'function') {
      var mKey = (WO && typeof WO.extractMeasureKeyFromPath === 'function') ? WO.extractMeasureKeyFromPath(g, rawPath) : '';
      if (!mKey) {
        var bareMatch = rawPath.replace(/^GM\./i, '').match(/^(?:vars\.)?(裁判量·[^.]+)(?:\.value)?$/);
        if (bareMatch) mKey = bareMatch[1];
      }
      if (mKey) {
        var mv = safeShow(ctx, 'measure:' + mKey);
        if (mv && mv.text) lines.push('【裁判量】' + mv.text);
      }
    }
    var ledgerName = (WO && typeof WO.extractLedgerNameFromPath === 'function') ? WO.extractLedgerNameFromPath(rawPath) : '';
    if (!ledgerName) {
      var ledgerMatch = rawPath.replace(/^GM\./i, '').match(/^customLedgers\.([^.\[]+)(?:\.|$)/);
      if (ledgerMatch) ledgerName = ledgerMatch[1];
    }
    if (ledgerName) {
      safeShow(ctx, 'ledger:' + ledgerName);
    }
    var pv = safeShow(ctx, 'path:' + rawPath);
    if (pv && pv.text) lines.push('【现值已入先看后写账】' + pv.text);

    if (WO && typeof WO.readPath === 'function') {
      var r = WO.readPath(g, rawPath, {
        offset: input.offset,
        limit: input.limit,
        depth: input.depth,
        keysOnly: input.keysOnly === true
      });
      if (r && r.ok) {
        if (!lines.length || r.text.length > 60 || input.offset || input.depth || input.keysOnly) {
          lines.push(r.text);
        }
        return { ok: true, text: lines.join('\n') };
      }
      if (!lines.length) return { ok: false, reason: (r && r.reason) || ('未找到路径「' + rawPath + '」') };
      return { ok: true, text: lines.join('\n') };
    }

    var ar = agentRead();
    if (ar && typeof ar.handle === 'function') {
      var got = await ar.handle('get_field', { path: rawPath }, { GM: g });
      if (got && got.text) {
        if (!lines.length || got.text.length > 80) lines.push(got.text);
      }
    } else if (!lines.length) {
      var U = TM.AIChange && TM.AIChange.PathUtils;
      if (U && typeof U.resolvePath === 'function') {
        var ur = U.resolvePath(g, U.normalizeCoreVarPath ? U.normalizeCoreVarPath(rawPath) : rawPath);
        if (ur && ur.exists) lines.push(rawPath + ' = ' + clip(JSON.stringify(ur.value), 1800));
      }
    }
    if (!lines.length) return { ok: false, reason: '未找到路径「' + rawPath + '」' };
    return { ok: true, text: lines.join('\n') };
  }

  async function searchWorld(input) {
    var g = world();
    if (!g) return { ok: false, reason: '当前世界未就绪' };
    var mode = str(input.mode) || 'search';
    if (mode === 'search') {
      var WO = Referee.WorldOps;
      if (WO && typeof WO.search === 'function') {
        return WO.search(g, {
          query: str(input.query),
          path: str(input.path),
          regex: input.regex === true,
          includeInternal: input.includeInternal === true,
          offset: input.offset,
          limit: input.limit
        });
      }
    }
    var ar = agentRead();
    if (ar && typeof ar.handle === 'function') {
      if (mode === 'overview') return ar.handle('get_overview', {}, { GM: g });
      if (mode === 'search') return ar.handle('search_save', { query: str(input.query) }, { GM: g });
      if (mode === 'list') return ar.handle('list_entities', { kind: str(input.kind), limit: input.limit }, { GM: g });
      if (mode === 'dossier') return ar.handle('get_dossier', { dimension: str(input.query || input.kind) }, { GM: g });
      if (mode === 'chronicle') return ar.handle('read_chronicle', {}, { GM: g });
      if (mode === 'records') return ar.handle('read_records', { kind: str(input.kind || 'shiji'), count: input.limit, fromTurn: input.fromTurn, toTurn: input.toTurn }, { GM: g });
      if (mode === 'history') return ar.handle('recall_history', { query: str(input.query) }, { GM: g });
      return { ok: false, reason: '不支持的检索 mode：' + mode };
    }
    // 最小运行环境兜底（未加载 AgentReadTools 与 WorldOps 时）
    if (mode === 'overview') {
      return { ok: true, text: '【局面速览】回合 ' + (g.turn || 0) + '，人物 ' + (g.chars || []).length + '，势力 ' + (g.facs || []).length + '，军队 ' + (g.armies || []).length };
    }
    var q = str(input.query).toLowerCase();
    if (!q) return { ok: false, reason: '缺检索关键词（query）' };
    var hits = [];
    ['chars', 'facs', 'armies', 'evtLog', 'memorials', 'currentIssues'].forEach(function(k) {
      var list = Array.isArray(g[k]) ? g[k] : [];
      for (var i = 0; i < list.length && hits.length < 15; i++) {
        var s = '';
        try { s = JSON.stringify(list[i]); } catch (_e) { s = ''; }
        if (s && s.toLowerCase().indexOf(q) >= 0) {
          hits.push('· [' + k + '] ' + str((list[i] && (list[i].name || list[i].title || list[i].id)) || ('#' + i)));
        }
      }
    });
    return { ok: true, text: hits.length ? '【检索命中 ' + hits.length + ' 条】\n' + hits.join('\n') : '未检索到「' + str(input.query) + '」。' };
  }

  function makeInspectChanges(book) {
    return function inspectChanges(input, ctx) {
      var allowedMatters = null;
      if (ctx && ctx.docket && str(ctx.docket.name) && typeof ctx.docket.items === 'function') {
        // 子裁判仅能查看自己分管案单下的变动账，防止跨子裁判越界
        allowedMatters = ctx.docket.items().map(function(it) { return str(it && it.id); }).filter(Boolean);
      }
      var WO = Referee.WorldOps;
      if (WO && typeof WO.formatDiff === 'function') {
        return WO.formatDiff(book, {
          matter: str(input.matter),
          tool: str(input.tool),
          allowedMatters: allowedMatters,
          offset: input.offset,
          limit: input.limit
        });
      }
      if (!book || typeof book.list !== 'function') {
        return { ok: true, text: '【会话变动账】当前会话尚未接入落账簿。' };
      }
      var rows = book.list();
      return { ok: true, text: '【会话变动账】共 ' + rows.length + ' 笔已落账。' };
    };
  }

  function getRulePack(input) {
    var PAPI = Referee.Prompt;
    if (!PAPI || typeof PAPI.getRulePack !== 'function') {
      return { ok: false, reason: '规矩包模块未就绪（TM.Referee.Prompt）' };
    }
    var name = str(input.name);
    if (!name || name === 'list') {
      var list = PAPI.listRulePacks(world(), global.P);
      return {
        ok: true,
        text: '【可用规矩包与本局心得】\n' + list.map(function(p) {
          return '· ' + p.name + '（' + (p.origin === 'insight' ? '本局心得' : '官方规矩') + '）：' + p.when;
        }).join('\n')
      };
    }
    var pack = PAPI.getRulePack(world(), name);
    if (!pack) {
      var avail = PAPI.listRulePacks(world(), global.P).map(function(p) { return p.name; }).join('、');
      return { ok: false, reason: '未找到规矩包或心得「' + name + '」。可用：' + avail };
    }
    return {
      ok: true,
      text: '【' + (pack.origin === 'insight' ? '本局心得' : '官方规矩包') + '·' + pack.name + '】\n适用：' + pack.when + '\n' + pack.body
    };
  }

  /**
   * 供调卷（openMatter）复用：把案单条目挂着的实体键批量展示并记入 ctx.seen。
   */
  function showKeys(ctx, keys) {
    var out = [];
    (Array.isArray(keys) ? keys : []).forEach(function(k) {
      var ref = str(k);
      if (!ref || ref.indexOf(':') < 0) return;
      var prefix = ref.slice(0, ref.indexOf(':'));
      if (prefix === 'facet' || prefix === 'order' || prefix === 'edict' || prefix === 'issue' || prefix === 'matter') return;
      var got = safeShow(ctx, ref);
      if (got && got.text) out.push({ key: got.key, text: got.text });
    });
    return out;
  }

  function create(opts) {
    opts = opts || {};
    var book = opts.book || null;
    var tools = [
      {
        name: 'inspect_person',
        effect: 'read',
        description: '查人：读取指定人物的完整档案与现值（生死、心性、所在、功名、目标、履历、近期记忆），并登记先看后写。写人物/生死前应先调用。',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            who: { type: 'string', description: '人物编号或全名。' },
            side: { type: 'string', description: '所属势力名或编号，可省（重名消歧用）。' }
          },
          required: ['who']
        },
        handler: dedupWrap('inspect_person', inspectPerson)
      },
      {
        name: 'inspect_relation',
        effect: 'read',
        description: '查关系：查两人亲疏（affinity）、两方邦交战和与盟约（pair），或单人/单势力的关系网，并登记先看后写。',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            a: { type: 'string', description: '人物或势力（编号或全名）。' },
            b: { type: 'string', description: '另一方人物或势力，可省（省则查 a 的整体关系网）。' },
            kind: { type: 'string', enum: ['char', 'fac'], description: '明确指定查人物亲疏还是势力邦交，可省。' }
          },
          required: ['a']
        },
        handler: dedupWrap('inspect_relation', inspectRelation)
      },
      {
        name: 'inspect_place',
        effect: 'read',
        description: '查地：读取地块/州县归属、户籍人口、繁荣、驿路、状态、疆域归属与灾荒信号，并登记先看后写。',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            place: { type: 'string', description: '地块编号或名称。' },
            side: { type: 'string', description: '所属势力，可省。' }
          },
          required: ['place']
        },
        handler: dedupWrap('inspect_place', inspectPlace)
      },
      {
        name: 'inspect_faction',
        effect: 'read',
        description: '查势力：读取势力实力、财力、首领、辖军、交战、条约、宗藩关系与库账，并登记先看后写。',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            faction: { type: 'string', description: '势力编号或名称。' }
          },
          required: ['faction']
        },
        handler: dedupWrap('inspect_faction', inspectFaction)
      },
      {
        name: 'inspect_army',
        effect: 'read',
        description: '查军：读取军队兵力、士气、训练、补给、忠诚、驻地、去处与主帅，并登记先看后写。',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            army: { type: 'string', description: '军队编号或名称。' },
            side: { type: 'string', description: '所属势力，可省。' }
          },
          required: ['army']
        },
        handler: dedupWrap('inspect_army', inspectArmy)
      },
      {
        name: 'inspect_politics',
        effect: 'read',
        description: '查朝局与制度：按 kind 查阅党派(party)、阶层(class)、诏令(edict)、奏疏(memorial)、要务弹章(issue)、官制(office)、财计(fiscal)、大势(era)、工程(project)、交办指令(order)、物品(item)、排期(timeline)、自定义记量(measure)、自定义账册(ledger)，并登记对应先看后写。',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            kind: { type: 'string', enum: ['party', 'class', 'edict', 'memorial', 'issue', 'office', 'fiscal', 'era', 'project', 'order', 'item', 'timeline', 'measure', 'ledger'] },
            ref: { type: 'string', description: '具体对象编号或名称，省则列清单。' },
            other: { type: 'string', description: '查双边党派关系（kind=party）时的另一党派，可省。' },
            side: { type: 'string', description: '指定势力，可省。' }
          },
          required: ['kind']
        },
        handler: dedupWrap('inspect_politics', inspectPolitics)
      },
      {
        name: 'explore_world',
        effect: 'read',
        description: '世界目录探索（ls）：列出 GM 根级或任意嵌套路径下的全部键名、类型、数组长度与简要预览（不限于预设白名单，可发现新子系统、自定义剧本数据与 GM.customLedgers）。支持前缀筛选与分页。',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            path: { type: 'string', description: '要浏览的路径（省略或空串表示 GM 根目录，如 customLedgers、chars.c1、vars）。' },
            prefix: { type: 'string', description: '按子串筛选键名或数组项摘要（不区分大小写），可省。' },
            includeInternal: { type: 'boolean', description: '是否包含下划线开头的内部运行键（默认 false）。' },
            offset: { type: 'integer', description: '分页起始偏移（默认 0）。' },
            limit: { type: 'integer', description: '每页条数（默认 40，上限 100）。' }
          }
        },
        handler: dedupWrap('explore_world', exploreWorld)
      },
      {
        name: 'inspect_path',
        effect: 'read',
        description: '分页查读任意字段（read）：读取存档任意路径（含对象、数组、长文本、自定义账册与裁判量）的当前值，支持 offset/limit/depth/keysOnly 分页展开，并登记先看后写（供 anyPath 改写前核实）。',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            path: { type: 'string', description: 'GM 下的任意字段路径，如 customLedgers.漕运册.data、chars.c1、vars.裁判量·某量.value。' },
            offset: { type: 'integer', description: '数组/对象键/长文本分页起始位置（默认 0）。' },
            limit: { type: 'integer', description: '每页展示条数（对象/数组默认 30，上限 100）或字数（长文本默认 3200，上限 12000）。' },
            depth: { type: 'integer', description: '嵌套展开深度（1 至 6，默认 3）。' },
            keysOnly: { type: 'boolean', description: '对象/数组仅展示键名与类型摘要，不展开完整 JSON（默认 false）。' }
          },
          required: ['path']
        },
        handler: dedupWrap('inspect_path', inspectPath)
      },
      {
        name: 'search_world',
        effect: 'read',
        description: '全局检索与纵览（grep）：全量递归扫描整个 GM 或指定子树(search，不限于白名单，支持正则与分页并返回可复用精确路径)、局面速览(overview)、实体清单(list)、维度汇总(dossier)、编年长期事势(chronicle)、过往史记起居固化记忆(records)、记忆先例检索(history)。',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            mode: { type: 'string', enum: ['search', 'overview', 'list', 'dossier', 'chronicle', 'records', 'history'] },
            query: { type: 'string', description: '关键词、正则或维度名（search/dossier/history 用）。' },
            path: { type: 'string', description: 'mode=search 时限定检索的 GM 子树路径（省则全量扫 GM）。' },
            regex: { type: 'boolean', description: 'mode=search 时是否按正则匹配（默认 false）。' },
            includeInternal: { type: 'boolean', description: 'mode=search 时是否包含下划线开头的内部键（默认 false）。' },
            kind: { type: 'string', description: '实体类别（list 用）或记录类型 shiji/qiju/memory（records 用）。' },
            offset: { type: 'integer', description: 'mode=search 分页偏移（默认 0）。' },
            limit: { type: 'integer', description: '返回条数上限（search 默认 25，上限 80），可省。' },
            fromTurn: { type: 'integer', description: 'records(memory) 起始回合，可省。' },
            toTurn: { type: 'integer', description: 'records(memory) 结束回合，可省。' }
          },
          required: ['mode']
        },
        handler: dedupWrap('search_world', searchWorld)
      },
      {
        name: 'inspect_changes',
        effect: 'read',
        description: '查本次推演变动账（diff）：查看本会话截至目前已落盘的全部写口回执与修改前后差异（before → after），可按案单件号或写口名筛选；结案与写收工记要前可核对实账。',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            matter: { type: 'string', description: '按案单件号筛选（如 m1），省则列出全部。' },
            tool: { type: 'string', description: '按写口名筛选（如 anyPath、createLedger、person），可省。' },
            offset: { type: 'integer', description: '分页起始偏移（默认 0）。' },
            limit: { type: 'integer', description: '每页展示条数（默认 40，上限 100）。' }
          }
        },
        handler: dedupWrap('inspect_changes', makeInspectChanges(book))
      },
      {
        name: 'get_rule_pack',
        effect: 'read',
        description: '取规矩：展开一份官方领域规矩包（military/fiscal/diplomacy/personnel/governance/timeline_news）或本局已记心得的正文；传 name="list" 列出全部可用项。',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            name: { type: 'string', description: '规矩包或本局心得名称；省略或写 list 返回目录。' }
          }
        },
        handler: dedupWrap('get_rule_pack', getRulePack)
      }
    ];
    return { tools: tools };
  }

  Referee.ReadTools = {
    create: create,
    showKeys: showKeys
  };
})(typeof window !== 'undefined' ? window : globalThis);
