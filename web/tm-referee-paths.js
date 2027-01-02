// tm-referee-paths.js — 裁判：局里的东西怎么找、怎么指（推演两分·推2b 通用改账）
//
// 整个局面（GM）当成一棵树，裁判像翻文件那样翻它：搜（search）得到一条条路径，看（view、outline）照路径看现值，改（edit）照路径改。
// 路径：一节一节用点隔开，「fiscalConfig.taxList.辽饷加派.rate」。数组里的一条写它的编号、名字或第几条；名字里带点的写进方括号。
//   方括号里加不加引号都认：vars["某量"].value 就是 vars.某量.value。
//   一批：「*」是每一条，「[faction=某某]」是合条件的每一条：「armies.[faction=某某].morale」。
//   编号本身是个数、又分不清是编号还是第几条的：[id=1] 是编号为 1 的，#1 是第二条（从 #0 数起）。
//   地方：「place.某府」直接到那一处，不用写它在哪棵树的第几层。
// 名字重了的不猜，回候选；路径断了的说断在哪一节、那一层有些什么。
// 账在哪儿（ATLAS）：英文键名搜不出中文的「俸禄」，这张表给搜的人指路。
// 算出来的数（DERIVED）：引擎每回合照别的数重算，改了留不住；各写明源头在哪。2026-12-28 拿官方开局逐个改过一遍、过一回合量出来的
//   （改了会被盖回去的才列；民心、皇威、皇权、吏治的总数留得住，不在此列）。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};

  var ATLAS = [
    { at: 'guoku', say: '国库：money、grain、cloth 现存；extraIncome、extraExpense 年例（recurring 的每年一笔，amount 是年额）；emergency 加征、借贷；armory 武库；materials 物料', words: '国库 公库 太仓 左藏 户部库 年例 常例 岁给 岁币 借贷 武库 军械 物料' },
    { at: 'neitang', say: '内帑：money、grain、cloth 现存；extraIncome、extraExpense 年例；neicangRules 内库常额（皇庄、宗禄、定拨）', words: '内帑 内库 皇庄 宗禄 宗室 岁禄 年例 宫廷用度' },
    { at: 'fiscalConfig.taxList', say: '税目：每条 rate 税率、base 税基、resource 收什么；加税、减税、停征、立新税都改这里', words: '税 赋 税率 税额 田赋 商税 盐税 盐课 丁税 加派 减税 蠲免 停征 关税 茶税 两税' },
    { at: 'fiscalConfig.customTaxes', say: '剧本另立的税（各样加派、茶马、钞关多在这里）：nominalRate 名义税率，或 amount 定额；occupationRate 被侵占几成', words: '税 加派 辽饷 剿饷 练饷 茶马 钞关 杂税 停征 加税 减税' },
    { at: 'fiscalConfig.taxPolicies', say: '分地方、有期限的征免：push {region 哪里, tax 哪项税, times 照原额收几倍（0 全免，0.7 减三成）, days 多少天（不写是长期）}；改税率写 rate，复征写 restore:true，除外的地方写 except', words: '税 蠲免 减免 免赋 免税 停征 缓征 复征 灾蠲 减税' },
    { at: 'fiscalConfig.fixedExpense', say: '常额支出：俸禄（salaryAnnualOverride 年额、salaryMonthlyPerRank 各品月俸、administrativeStaff 吏员）、军饷缺省（armyMonthlyPay）、宫中常用（imperialMonthly）、经常支出（recurringExpenses）', words: '俸 俸禄 官俸 俸饷 月俸 吏员 胥吏 常额 经常支出 宫中' },
    { at: 'fiscalConfig.centralLocalRules', say: '起运存留：各税解中央、留地方几成', words: '起运 存留 上供 留州 送使 分成 解运' },
    { at: 'fiscalConfig', say: '税制、常额、起运存留的总目', words: '税制 财政制度' },
    { at: 'armies', say: '各军：soldiers 兵额、monthlyMoneyPayPerSoldier 等每兵月饷、payArrearsMonths 欠饷月数、morale、training、supply、composition 兵种、equipment 军械', words: '军 兵 募兵 征兵 扩军 裁军 军饷 月饷 欠饷 士气 兵种 军械' },
    { at: 'currency', say: '币制：coins 各种钱（enabled 行不行用、purity 成色、debasementLevel 减重、stock 流通）、mintAgencies 铸局、paper.issuances 纸币、market 物价、currentStandard 本位、mintingControl 铸权', words: '币 币制 钱 铸钱 铸局 钱监 私铸 纸币 纸钞 发钞 会子 交子 宝钞 银价 物价 粮价 通胀 减重' },
    { at: 'officeTree', say: '官制：各衙门 positions 官位（establishedCount 定员、salary 俸、publicTreasury 官库）、subs 下属；设官、裁官、改编制改这里，任免用 office', words: '官制 设官 裁官 衙门 编制 定员 官位' },
    { at: 'adminHierarchy', say: '政区：各方 divisions，逐层 children。单说一处写 place.地名：populationDetail 户口、minxin 民心、corruption 吏治、economyBase 田亩商盐矿、publicTreasury 地方库、fiscal 征收成色、taxLevel、prosperity 繁荣、statusEffects 灾异风云（push {name, kind: disaster 或 event, econPct 岁入增减, minxinPerTurn, durationDays}，到期自撤）', words: '政区 地方 州县 户口 人口 田亩 垦田 清丈 地方库 民心 盐产 矿 繁荣 灾异 灾荒 旱 涝 蝗 疫 饥荒 境况 风云' },
    { at: 'minxin', say: '民心总数 trueIndex（一处的民心在 place.地名.minxin）', words: '民心' },
    { at: 'corruption', say: '吏治：trueIndex 总数、subDepts 各部门、supervision 监察', words: '吏治 腐败 贪腐 监察' },
    { at: 'huangwei', say: '皇威 index、subDims 各面', words: '皇威 君威' }, { at: 'huangquan', say: '皇权 index、subDims 各面', words: '皇权 君权' },
    { at: 'eraState', say: '国势：政令一统、集权、安定、繁荣、文教、官僚、武备', words: '国势 安定 繁荣 集权' },
    { at: 'facs', say: '各势力：strength 实力、economy 财力、treasury 公库、militaryStrength 等', words: '势力 实力 财力 外邦 藩镇' },
    { at: 'chars', say: '人物：各项才性、resources 私产与声望、health、location 等', words: '人物 私产 家产 健康 声望' },
    { at: 'classes', say: '阶层：satisfaction 满意、influence 影响、demands 所求、unrestLevels 怨望、economicIndicators', words: '阶层 士绅 农民 商人 诉求 怨望' }, { at: 'parties', say: '党派：influence 势力、cohesion 内聚、leader 党魁、currentAgenda 当下的主张、shortGoal 近期所求、allies 和 enemies 盟敌（一家一家 push、remove 党名）', words: '党派 党争 党魁 朋党 结盟 议程' }, { at: 'taxPressure', say: '税压：全局 0～100，民间觉得赋役有多重', words: '税压 负担 赋役' },
    { at: 'buildings', say: '营建：level、effects', words: '建筑 营建 工程 宫殿 河工' }, { at: 'harem', say: '后宫：位号、俸例', words: '后宫 妃嫔 宫闱' }, { at: 'postSystem', say: '驿路', words: '驿 驿站 驿路 急递' },
    { at: 'environment', say: '水土承载、生态', words: '水土 灾 环境 承载' }, { at: 'vars', say: '剧本变量与裁判登记的新量', words: '变量 裁判量' }, { at: 'items', say: '物品', words: '物品 宝物' }, { at: 'population.dynamics', say: '生死率的常数', words: '生育 死亡率' },
    { at: 'population.corvee', say: '徭役：每丁日数、折纳', words: '徭役 差役 力役 折纳' }, { at: 'keju', say: '科举章程：enabled 开没开科、quotaPerExam 每科取几人、examIntervalNote 几年一科、examSubjects 考什么、tiers 各级考试', words: '科举 贡举 取士 名额 进士 开科 春闱' }, { at: 'customPolicies', say: '国策', words: '国策' }, { at: 'currentIssues', say: '御案上的要务：description 说到哪了、status（pending 没了结、resolved 了结）', words: '要务 时局 御案' }
  ];
  // 引擎照别的数算出来的
  var DERIVED = [
    [/^(guoku|neitang)\.(?:(?:monthly|turn|annual|planned)\w*(?:Income|Expense)|lastDelta|trend|sources(?:Detail)?|expenses(?:Detail)?|forecastFlow|hujiHardEffects|actualTaxRate|flowBasis)(?:\.|$)/, '这是收支预算，每回合照税目、俸饷、年例重算；改源头：fiscalConfig.taxList、fiscalConfig.fixedExpense、armies 的每兵月饷、年例（extraIncome、extraExpense）'],
    [/^population\.(?:national|byCategory|byLegalStatus|byRegion|byLeafRegion|ageLayers|agePyramidFine|gender)(?:\.|$)/, '全国户口由各地加总；改 place.地名.populationDetail，遍及各处的用「*」'],
    [/^(?:minxin|environment)\.(?:byRegion|matrix)(?:\.|$)/, '这是照各地各阶层算的分账；改 place.地名.minxin、classes'],
    [/^fiscal\.regions\.[^.]+\.(?:claimedRevenue|actualRevenue|remittedToCenter|retainedBudget)$|\.fiscal(?:Detail)?\.(?:claimedRevenue|actualRevenue|remittedToCenter|retainedBudget)$/, '地方岁入照税目和税基算；改 fiscalConfig.taxList、place.地名.economyBase、place.地名.fiscal.compliance'],
    [/^facs\..+?\.(?:derived\w+|members)(?:\.|$)/, '这是照人、军、地方汇总的；改本人、本军、本地'],
    [/^chars\..+?\.(?:finance|resources\.(?:publicPurse|publicTreasury))(?:\.|$)/, '人物名下的公款照他管的官库算；改那座官库'],
    [/^currency\.market\.(?:inflation|inflationTrend|warInflation|seasonalFactor)$|^currency\.coins\.[^.]+\.purchasingPowerFactor$/, '物价涨落照钱钞多少算；改 currency.coins、currency.paper、铸局'],
    [/^provinceStats(?:\.|$)|^fiscal\.(?:effectiveRevenue|hujiHardEffects)/, '这是各地的统计镜像；改 place.地名']
  ];
  // 不往里翻的：副本、几何、内部索引
  var SKIP = /^(?:legacyTaxConfig|taxesEnabled|prefectures|mapData|map|provinceStats|allCharacters|members|matrix|byLeafRegion|regionMap|renli|npcContext|terrainTypes|families|affinityMap)$/;

  function str(v) { return v == null ? '' : String(v).trim(); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function isBox(v) { return !!v && typeof v === 'object'; }
  function nameOf(x) { return isBox(x) ? str(x.name || x.title || x.label) : ''; }
  function wrap(k) { return /[.[\]*=]/.test(k) ? '[' + k + ']' : k; }

  // ─── 路径 ───
  function parse(raw) {
    var s = str(raw).replace(/^(?:GM|gm)\./, ''), out = [], re = /\[([^\]]*)\]|([^.[\]]+)/g, m;
    while ((m = re.exec(s))) {
      var t = str(m[1] != null ? m[1].replace(/^\s*(["'])(.*)\1\s*$/, '$2') : m[2]), eq = m[1] != null ? /^([\w.\u3400-\u9fff]+)\s*=\s*(.+)$/.exec(t) : null;
      if (!t) return { error: '路径里有一节是空的：' + s };
      if (eq) eq[2] = str(eq[2]).replace(/^(["'])(.*)\1$/, '$2');
      out.push(eq ? eq[1] === 'id' ? { k: 'id=' + eq[2], id: eq[2] } : { where: [eq[1], eq[2]] } : t === '*' ? { all: true } : /^#\d+$/.test(t) ? { k: t, nth: Number(t.slice(1)) } : { k: t });
    }
    var root = out[0] && out[0].k, alias = { factions: 'facs', 国库: 'guoku', 内帑: 'neitang', 地方: 'place', 民心: 'minxin', 皇威: 'huangwei', 皇权: 'huangquan', 吏治: 'corruption' }[root];
    if (alias) out[0] = { k: alias };
    if (root && root.indexOf('裁判量·') === 0) out = [{ k: 'vars' }, out[0]].concat(out.length > 1 ? out.slice(1) : [{ k: 'value' }]); // 登记的新量直呼其名
    return out.length ? { keys: out } : { error: '缺路径' };
  }
  function places(g) {
    var out = [];
    (function walk(list, up) {
      (Array.isArray(list) ? list : []).forEach(function(n) {
        if (!isBox(n)) return;
        out.push({ node: n, up: up });
        walk(n.children && n.children.length ? n.children : n.divisions, n);
      });
    })([].concat.apply([], Object.keys(g.adminHierarchy || {}).map(function(k) { var t = g.adminHierarchy[k]; return Array.isArray(t) ? t : (t && t.divisions) || []; })), null);
    return out;
  }
  function childrenOf(box) {
    if (Array.isArray(box)) return box.map(function(v, i) { return { box: box, key: i, value: v }; });
    return Object.keys(box).filter(function(k) { return k.charAt(0) !== '_'; }).map(function(k) { return { box: box, key: k, value: box[k] }; });
  }
  // 数组里的一条在路径上叫什么：名字、编号里头一个只指得到它的；都不行（没名没号，或和别条的编号撞了）写第几条：#0 是头一条
  function tagOf(list, i) {
    var x = list[i], c = isBox(x) ? [nameOf(x), str(x.id), str(x.id) && 'id=' + str(x.id)] : [];
    for (var j = 0; j < c.length; j++) if (c[j] && !/^#\d+$/.test(c[j])) { var hit = pick(list, c[j].indexOf('id=') === 0 && j === 2 ? { k: c[j], id: str(x.id) } : { k: c[j] }); if (hit.length === 1 && hit[0].key === i) return c[j]; }
    return list.some(function(y) { return isBox(y) && str(y.id) === String(i); }) ? '#' + i : String(i);
  }
  function sample(list) { return list.slice(0, 12).join('、') + (list.length > 12 ? '……共 ' + list.length : ''); }
  function pick(box, step) {
    var key = step.k;
    if (!Array.isArray(box)) {
      if (own(box, key)) return [{ box: box, key: key, value: box[key] }];
      return childrenOf(box).filter(function(c) { return isBox(c.value) && (step.id != null ? str(c.value.id) === step.id : nameOf(c.value) === key || str(c.value.id) === key); });
    }
    if (step.nth != null) return step.nth < box.length ? [{ box: box, key: step.nth, value: box[step.nth] }] : [];
    var all = childrenOf(box), hit = all.filter(function(c) { return isBox(c.value) && str(c.value.id) === (step.id != null ? step.id : key); });
    if (step.id != null) return hit;
    var nth = /^\d+$/.test(key) && Number(key) < box.length ? all[Number(key)] : null;
    if (!hit.length) hit = all.filter(function(c) { return nameOf(c.value) === key || (!isBox(c.value) && str(c.value) === key); });
    // 编号就是个数、又和第几条对不上：两样都说得通，不猜
    if (nth && hit.length && isBox(nth.value) && !hit.some(function(c) { return c.key === nth.key; })) return Object.assign(hit.concat([nth]), { torn: true });
    return hit.length || !nth ? hit : [nth];
  }
  /**
   * 照路径找。hits 每条 { box, key, value, at, trail }：box[key] 就是那个值，at 是它的正路径，trail 是一路经过的格子（末一格就是它自己）
   * @returns {{hits:Array, many:boolean, at:string}|{error:string}} 末一节可以还不存在（missing: true），中间断了报错
   */
  function find(g, raw) {
    var p = parse(raw);
    if (p.error) return p;
    var keys = p.keys, many = false, at0 = '', now = [{ value: keys[0].k === 'keju' ? { keju: (global.P || {}).keju } : g, at: '', trail: [] }]; // 科举章程不在局面里，在制度册 P 上，和局面一样随存档走
    if (keys[0].k === 'place') {
      if (keys.length < 2) return { error: 'place 后面写地名：place.某府' };
      var all = places(g), t = keys[1], hit = t.all ? all.filter(function(p) { return !(p.node.children && p.node.children.length); })
        : t.where ? all.filter(function(p) { return holds(p.node, t.where); }) : all.filter(function(p) { return str(p.node.id) === (t.id || t.k); });
      if (!hit.length && t.k && !t.id) hit = all.filter(function(p) { return str(p.node.name) === t.k; });
      if (!hit.length && t.k && !t.id) hit = all.filter(function(p) { return t.k.length > 1 && str(p.node.name).indexOf(t.k) === 0; });
      if (!hit.length) return { error: '没有「' + (t.k || t.where && t.where.join('=')) + '」这处地方' };
      many = !!(t.all || t.where);
      if (hit.length > 1 && !many) return { error: '「' + t.k + '」有 ' + hit.length + ' 处：' + sample(hit.map(function(h) { return str(h.node.name) + '〔' + h.node.id + '〕' + (h.up ? '（' + h.up.name + '）' : ''); })) + '。写编号' };
      now = hit.map(function(h) {
        var dup = all.some(function(o) { return o.node !== h.node && str(o.node.name) === str(h.node.name); }), at = 'place.' + wrap(dup || !str(h.node.name) ? str(h.node.id) : str(h.node.name));
        return { value: h.node, at: at, trail: [{ box: { place: h.node }, key: 'place', value: h.node, kin: all.map(function(o) { return o.node; }), leaf: !(h.node.children && h.node.children.length) }] };
      });
      keys = keys.slice(2); at0 = many ? 'place.' + (t.all ? '*' : '[' + t.where.join('=') + ']') : now[0].at;
    }
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i], last = i === keys.length - 1, next = [], bad = '';
      now.forEach(function(n) {
        if (!isBox(n.value)) { bad = bad || (n.at || '局面') + (n.value === undefined ? '还没有' : '是一个值，底下没有别的'); return; }
        var got = key.all ? childrenOf(n.value) : key.where ? childrenOf(n.value).filter(function(c) { return isBox(c.value) && holds(c.value, key.where); }) : pick(n.value, key);
        if (!key.k) many = true;
        if (got.torn) { bad = bad || (n.at || '局面') + ' 里「' + key.k + '」说不清是哪一条：编号是 ' + key.k + ' 的写 [id=' + key.k + ']（' + nameOf(got[0].value) + '），第 ' + (Number(key.k) + 1) + ' 条写 #' + key.k + '（' + nameOf(got[got.length - 1].value) + '）'; return; }
        if (key.k && got.length > 1) { bad = bad || (n.at || '局面') + ' 里「' + key.k + '」有 ' + got.length + ' 条：' + sample(got.map(function(c) { return nameOf(c.value) + '〔' + str(c.value.id || c.key) + '〕'; })) + '。写编号'; return; }
        if (!got.length && key.k) {
          if (last && !(Array.isArray(n.value))) got = [{ box: n.value, key: key.k, value: undefined, missing: true }];
          else { var kids = childrenOf(n.value); bad = bad || (n.at || '局面') + ' 里没有「' + key.k + '」' + (kids.length ? '，有：' + sample(kids.map(function(c) { return Array.isArray(n.value) ? tagOf(n.value, c.key) : c.key; })) : '，是空的'); return; }
        }
        got.forEach(function(c) {
          var tag = Array.isArray(c.box) ? tagOf(c.box, c.key) : String(c.key), at = (n.at ? n.at + '.' : '') + wrap(tag);
          next.push(Object.assign(c, { at: at, trail: n.trail.concat([c]) }));
        });
      });
      if (bad && (!many || !next.length)) return { error: bad };
      if (!next.length) return { error: '没有合条件的：' + (key.where ? key.where.join('=') : '*') };
      at0 += (at0 ? '.' : '') + (key.all ? '*' : key.where ? '[' + key.where.join('=') + ']' : wrap(now.length === 1 && next.length === 1 ? (Array.isArray(next[0].box) ? tagOf(next[0].box, next[0].key) : String(next[0].key)) : key.k));
      now = next;
    }
    if (many) now = now.filter(function(n) { return !n.missing; }); // 一批里没有这一项的不算
    if (!now.length) return { error: '这一批里谁都没有这一项' };
    return { hits: now, many: many, at: at0 };
  }
  function holds(x, where) {
    var v = where[0].split('.').reduce(function(o, k) { return isBox(o) ? o[k] : undefined; }, x);
    return str(v) === where[1] || (typeof v === 'boolean' && String(v) === where[1]);
  }
  // 同类的同一项：别的军的 morale、别的税目的 rate。照最近的那一层「一列东西里的一条」去比
  function kin(hit) {
    for (var i = hit.trail.length - 1; i >= 0; i--) {
      var c = hit.trail[i], list = c.kin || (Array.isArray(c.box) || likeMap(c.box, c.key) ? childrenOf(c.box).map(function(x) { return x.value; }) : null);
      if (!list) continue;
      var rest = hit.trail.slice(i + 1), out = [];
      list.forEach(function(x) {
        if (x === c.value) return;
        for (var j = 0; j < rest.length && x !== undefined; j++) {
          var r = rest[j], hitIn = isBox(x) ? (Array.isArray(x) ? pick(x, { k: nameOf(r.value) || String(r.key) }) : own(x, r.key) ? [{ value: x[r.key] }] : []) : [];
          x = hitIn.length ? hitIn[0].value : undefined;
        }
        if (x !== undefined && x !== null) out.push(x);
      });
      if (out.length) return out;
    }
    return [];
  }
  // 当一张表用的对象（各品月俸、各种钱）：两条以上，都是同一种东西
  function likeMap(box, but) {
    var vals = childrenOf(box).filter(function(c) { return c.key !== but && c.value != null; }).map(function(c) { return c.value; });
    if (vals.length < 2) return false;
    var t = typeof vals[0];
    if (vals.some(function(v) { return typeof v !== t || Array.isArray(v) !== Array.isArray(vals[0]); })) return false;
    if (t !== 'object') return t === 'number' && !childrenOf(box).some(function(c) { return /^(?:id|name|money|grain|cloth|rate|index|value)$/.test(c.key); });
    var first = Object.keys(vals[0]);
    return vals.every(function(v) { return Object.keys(v).filter(function(k) { return first.indexOf(k) >= 0; }).length * 2 >= first.length; });
  }

  // ─── 看 ───
  function plainKeys(k, x) { return k.charAt(0) === '_' ? undefined : typeof x === 'number' ? Math.round(x * 1e4) / 1e4 : x; }
  function short(v, n) { var s = typeof v === 'string' ? '「' + v + '」' : JSON.stringify(v, plainKeys); s = s === undefined ? '（没有）' : s; return s.length > n ? s.slice(0, n) + '…' : s; }
  var PAGE = 3000; // 长文一页几个字
  function line(tag, x) {
    if (!isBox(x)) return '· ' + wrap(tag) + ' = ' + short(x, 90);
    if (Array.isArray(x)) return '· ' + wrap(tag) + '［' + x.length + ' 条］' + sample(x.map(nameOf).filter(Boolean)).slice(0, 90);
    var flat = Object.keys(x).filter(function(k) { return k.charAt(0) !== '_' && !isBox(x[k]) && !/^(?:name|id|sid|description|note)$/.test(k); }).slice(0, 8).map(function(k) { return k + ':' + short(x[k], 24); }).join(' ');
    return '· ' + wrap(tag) + '｛' + (flat || Object.keys(x).slice(0, 10).join('、')) + '｝';
  }
  function pages(total, start, n, unit) { return '共 ' + total + ' ' + unit + (total > n ? '，这里是第 ' + (start + 1) + '～' + (start + n) + (start + n < total ? '（往后翻：from=' + (start + n) + '）' : '，到底了') : '') + '：\n'; }
  // 大的只给梗概：一层，每样一行。长文一页一页给全文
  function outline(v, from, max) {
    var start = Math.max(0, Math.floor(Number(from)) || 0);
    if (typeof v === 'string' && v.length > PAGE) { var part = v.slice(start, start + PAGE); return part ? pages(v.length, start, part.length, '字') + part : '共 ' + v.length + ' 字，from 过了头'; }
    if (!isBox(v)) return short(v, PAGE + 2);
    var whole = JSON.stringify(v, plainKeys);
    if (whole.length <= 900) return whole;
    var kids = childrenOf(v), page = kids.slice(start, start + (max || 40));
    if (!page.length) return '共 ' + kids.length + (Array.isArray(v) ? ' 条' : ' 样') + '，from 过了头';
    return pages(kids.length, start, page.length, Array.isArray(v) ? '条' : '样') + page.map(function(c) { return line(Array.isArray(v) ? tagOf(v, c.key) : c.key, c.value); }).join('\n');
  }
  /** 局面里一共有哪些账：先列有东西的，每样一行；空着的只报名字 */
  function roots(g, from) {
    var full = [], bare = [];
    childrenOf(g).forEach(function(c) {
      if (typeof c.value === 'function' || c.value == null || c.value === '') return;
      if (isBox(c.value) && !Object.keys(c.value).length) bare.push(c.key); else full.push(c);
    });
    var start = Math.max(0, Math.floor(Number(from)) || 0), page = full.slice(start, start + 60);
    if (!page.length) return '共 ' + full.length + ' 样，from 过了头';
    return '局面里的账，' + pages(full.length, start, page.length, '样') + page.map(function(c) {
      var a = ATLAS.filter(function(x) { return x.at === c.key; })[0];
      return a ? '· ' + c.key + '（' + a.say.slice(0, 60) + (a.say.length > 60 ? '…' : '') + '）' : line(c.key, c.value).slice(0, 120);
    }).join('\n') + (start + page.length >= full.length && bare.length ? '\n空着的：' + bare.join('、') : '');
  }
  // 梗概里整条写出来的那几样（一个数、一句短话）：看过这一层，它们也就看过了
  function plainly(v, from) {
    if (!isBox(v) || Array.isArray(v)) return [];
    var kids = childrenOf(v), start = Math.max(0, Number(from) || 0), all = JSON.stringify(v, plainKeys).length <= 900;
    return (all ? kids : kids.slice(start, start + 40)).filter(function(c) { return c.value != null && !isBox(c.value) && String(c.value).length <= 80; }).map(function(c) { return wrap(c.key); });
  }
  function hash(s) { for (var h = 2166136261, i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(16); }
  // 看过没变的凭据：小的照全文，大的照有哪几条（往一大列里添一条，不该因为别的条动了就不许）
  function mark(v) {
    if (!isBox(v)) return typeof v + (typeof v === 'string' && v.length > 200 ? hash(v) : short(v, 200));
    var s = JSON.stringify(v, function(k, x) { return k.charAt(0) === '_' ? undefined : x; });
    return s.length <= 20000 ? hash(s) : 'big' + hash(childrenOf(v).map(function(c) { return Array.isArray(v) ? str(c.value && (c.value.id || c.value.name)) : c.key; }).join('|'));
  }
  function sum(hits) {
    var nums = hits.map(function(h) { return h.value; }).filter(function(x) { return typeof x === 'number'; });
    if (!nums.length || nums.length !== hits.length) return '';
    var lo = Math.min.apply(null, nums), hi = Math.max.apply(null, nums), t = nums.reduce(function(a, b) { return a + b; }, 0);
    return '，最小 ' + tidy(lo) + '，最大 ' + tidy(hi) + '，合计 ' + tidy(t);
  }
  function tidy(n) { return typeof n === 'number' ? Math.round(n * 1e6) / 1e6 : n; }
  function view(raw) {
    var f = find(global.GM, raw);
    if (f.error) return { error: f.error };
    if (f.many) return { key: 'path:' + f.at, text: f.at + '：' + f.hits.length + ' 处' + sum(f.hits) + '；如 ' + f.hits.slice(0, 4).map(function(h) { return h.at + ' = ' + short(h.value, 40); }).join('；'),
      signature: hash(f.hits.map(function(h) { return h.at + mark(h.value); }).join('|')) };
    var h = f.hits[0];
    return { key: 'path:' + f.at, text: f.at + ' = ' + (isBox(h.value) ? outline(h.value, 0, 12) : short(h.value, 300)), signature: mark(h.value) };
  }
  function derived(at) {
    for (var i = 0; i < DERIVED.length; i++) if (DERIVED[i][0].test(at)) return DERIVED[i][1];
    return '';
  }

  // ─── 搜 ───
  /**
   * 搜：先指路（ATLAS），再照名字、键名、文字把整个局面翻一遍，好的在前，回一条条带路径的。
   * @param {{path?:string, from?:number, limit?:number}|number} [how] path 只在这一处底下搜；from 从第几条起给
   * @returns {Array<{score:number, at:string, text:string}>} 另带 total 一共几条、from 这页从哪条起、cut 局面太大没翻完、error 搜的地方不对
   */
  function search(g, query, how) {
    var o = isBox(how) ? how : { limit: how }, words = str(query).split(/[\s、，,]+/).filter(Boolean), out = [], max = Math.max(3, Math.min(40, Number(o.limit) || 14)), from = Math.max(0, Math.floor(Number(o.from)) || 0);
    var page = function(rows, more) { return Object.assign(rows, { total: 0, from: from, cut: false, error: '' }, more); };
    if (!words.length) return page([]);
    var spot = str(o.path) ? find(g, o.path) : null;
    if (spot && spot.error) return page([], { error: spot.error });
    if (!spot) ATLAS.forEach(function(a) {
      var keys = a.words.split(' '), n = 0;
      words.forEach(function(w) { if (keys.indexOf(w) >= 0) n += 3; else if (w.length > 1 && keys.some(function(k) { return k.length > 1 && (w.indexOf(k) >= 0 || k.indexOf(w) >= 0); })) n += 1; });
      if (n) out.push({ score: 200 + n * 20, at: a.at, text: a.say });
    });
    var seen = new WeakSet(), budget = 1500000, deep = 0;
    function rate(s, exact, part) { return words.reduce(function(t, w) { return t + (s === w ? exact : s.indexOf(w) >= 0 ? part : 0); }, 0); }
    function text(x, at, depth) { // 一段文字里有没有：长文写明在第几个字，照那儿翻
      var hit = rate(x, 40, x.length < 60 ? 25 : 8);
      if (!hit) return;
      var p = words.map(function(w) { return x.indexOf(w); }).filter(function(q) { return q >= 0; })[0];
      out.push({ score: hit - depth, at: at(), text: (x.length > PAGE ? '（全文 ' + x.length + ' 字，这一处在第 ' + (p + 1) + ' 字）' : '') + (p > 30 ? '…' : '') + x.slice(Math.max(0, p - 30), p + 70) });
    }
    function walk(v, at, depth) {
      if (!isBox(v) || seen.has(v)) return;
      if (depth > 16 || budget-- < 0) { deep++; return; }
      seen.add(v);
      var list = Array.isArray(v), kids = list ? v : Object.keys(v);
      for (var i = 0; i < kids.length; i++) {
        var k = list ? i : kids[i], x = v[k];
        if (!list && (k.charAt(0) === '_' || SKIP.test(k))) continue;
        var here = function() { return (at() ? at() + '.' : '') + wrap(list ? tagOf(v, k) : k); };
        if (isBox(x)) {
          var n = nameOf(x), s = (n ? rate(n, 100, 60) : 0) + (list ? 0 : rate(k, 80, 30));
          if (s) out.push({ score: s - depth, at: here(), text: outline(x, 0, 6).slice(0, 220) });
          walk(x, here, depth + 1);
        } else if (typeof x === 'string') {
          if (k !== 'name' && k !== 'title' && k !== 'id') text(x, here, depth);
        } else if (!list) { var kh = rate(k, 60, 20); if (kh) out.push({ score: kh - depth, at: here(), text: short(x, 60) }); }
      }
    }
    if (spot) spot.hits.forEach(function(h) { if (typeof h.value === 'string') text(h.value, function() { return h.at; }, 0); else walk(h.value, function() { return h.at; }, 1); });
    else {
      walk(g, function() { return ''; }, 0);
      walk((global.P || {}).keju, function() { return 'keju'; }, 1);
    }
    var got = Object.create(null), all = out.sort(function(a, b) { return b.score - a.score; }).filter(function(r) { if (got[r.at]) return false; got[r.at] = true; return true; });
    return page(all.slice(from, from + max), { total: all.length, cut: deep > 0 });
  }

  Referee.Paths = { find: find, kin: kin, likeMap: likeMap, view: view, outline: outline, roots: roots, plainly: plainly, short: short, tidy: tidy, search: search, derived: derived, places: places, ATLAS: ATLAS, DERIVED: DERIVED };
})(typeof window !== 'undefined' ? window : globalThis);
