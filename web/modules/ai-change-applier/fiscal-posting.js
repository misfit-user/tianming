// The existing fiscal_adjustments protocol posts stock and its period ledger together.
// The enclosing AI applier owns the rollback boundary, including these account fields.
export function createFiscalPosting(global) {
  'use strict';
  var RES = ['money', 'grain', 'cloth'], pending = [];
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function round(v) { return Math.round(v * 1e8) / 1e8; }
  function isBox(a) { return a && (a.stock !== undefined || a.available !== undefined || a.quota !== undefined || a.deficit !== undefined); }
  function readStock(a, resource) {
    if (!a) return 0;
    if (isBox(a)) return a.stock !== undefined ? num(a.stock) : num(a.available);
    var led = a.ledgers && a.ledgers[resource];
    if (led && led.stock !== undefined) return num(led.stock);
    return resource === 'money' && a.money === undefined ? num(a.balance) : num(a[resource]);
  }
  function regionResource(region, resource) {
    if (!region.publicTreasury) {
      region.publicTreasury = {};
      var priorPeriod = region.fiscal && (region.fiscal.accounting || region.fiscal.period);
      if (priorPeriod) region.publicTreasury.accounting = clone(priorPeriod);
    }
    var account = region.publicTreasury, previous = region.fiscal && region.fiscal.ledgers && region.fiscal.ledgers[resource];
    if (!account[resource]) {
      account[resource] = previous ? clone(previous) : { stock: 0, quota: 0, used: 0, available: 0, deficit: 0 };
    } else if (account[resource].stock === undefined && previous && previous.stock !== undefined) {
      account[resource].stock = previous.stock;
    }
    return account[resource];
  }
  function factionFor(G, region) {
    var player = G.playerInfo || (global.P || {}).playerInfo || {}, key = player.factionId || player.factionName || 'player';
    if (region) {
      var sc = G.scenario || G.scriptData || {}, cfg = G.publicTreasuryConfig || sc.publicTreasuryConfig || {};
      var def = (cfg.accounts || []).find(function(a) { return a.source && a.source.kind === 'region' && a.source.id === region.id; });
      var owner = region.currentOwner || region.owner || region.factionId || def && def.factionId;
      if (!owner) {
        function contains(nodes) { return (nodes || []).some(function(n) { return n === region || ['children','subs','divisions','subRegions'].some(function(k) { return Array.isArray(n[k]) && contains(n[k]); }); }); }
        if (!Array.isArray(G.adminHierarchy)) Object.keys(G.adminHierarchy || {}).some(function(id) {
          var root = G.adminHierarchy[id];
          if (!contains(Array.isArray(root) ? root : root && root.divisions)) return false;
          owner = root.factionId || (id === 'player' ? key : id); return true;
        });
      }
      if (owner) key = owner;
    }
    return (G.facs || []).find(function(f) { return f.id === key || f.name === key; }) || { id: key };
  }
  function periodFor(G, account, scope, faction) {
    var p = global.P || {}, cfg = Object.assign({}, p.fiscalConfig, (G.scenario || G.scriptData || {}).fiscalConfig, G.fiscalConfig, faction.fiscalConfig);
    var old = account.accounting || account.period, key = String(G.sid || '') + ':' + String(G.turn || 0);
    // A same-turn manual posting must keep the period of the already posted tax/payroll book.
    if (old && old.turnKey === key && old.days > 0) return clone(old);
    var days = num(G.turnDays) || num(cfg.daysPerTurn) || num(p.turnDays) || num((p.fiscalConfig || {}).daysPerTurn);
    if (!days && typeof global._getDaysPerTurn === 'function') days = num(global._getDaysPerTurn());
    var unified = global.CascadeTax && typeof global.CascadeTax.isUnified === 'function' ? global.CascadeTax.isUnified(G, faction.id) : cfg.accounting && cfg.accounting.schema === 'tm-fiscal-ledger/2';
    var result = { turn: G.turn || 0, turnKey: key, days: days || 30, daysPerMonth: 30, daysPerYear: unified || scope === 'internal' ? 360 : 365 };
    if (cfg.unit || account.unit) result.unit = clone(cfg.unit || account.unit);
    return result;
  }
  function ensureLedgers(account, region) {
    if (!region && !account.ledgers) account.ledgers = {};
    var books = region ? account : account.ledgers;
    RES.forEach(function(k) {
      var stock = region ? readStock(regionResource(region, k), k) : readStock(account, k);
      if (!books[k]) books[k] = {};
      var b = books[k];
      if (b.stock === undefined) b.stock = stock;
      ['thisTurnIn', 'thisTurnOut', 'lastTurnIn', 'lastTurnOut', 'deficit'].forEach(function(f) { if (b[f] === undefined) b[f] = 0; });
      ['sources', 'sinks', 'sourceDetails', 'sinkDetails', 'deficitDetails'].forEach(function(f) { if (!b[f]) b[f] = {}; });
      if (b.available === undefined) b.available = b.stock;
    });
    return books;
  }
  function roll(account, books, period) {
    var old = account.accounting || account.period;
    if (old && old.turnKey != null && old.turnKey !== period.turnKey) RES.forEach(function(k) {
      var b = books[k]; b.lastTurnIn = num(b.thisTurnIn); b.lastTurnOut = num(b.thisTurnOut);
      b.thisTurnIn = 0; b.thisTurnOut = 0; b.sources = {}; b.sinks = {}; b.sourceDetails = {}; b.sinkDetails = {};
    });
    account.accounting = clone(period);
  }
  function tagFor(entry, scope, direction) {
    var S = global.FiscalStatement;
    var labels = S ? S.labels(scope, direction) : (scope === 'internal' ? { other: '其他' } : { qita: '其他' });
    var candidate = entry.sourceTag || entry.category || '';
    var key = Object.keys(labels).find(function(k) { return k === candidate || labels[k] === candidate; });
    if (!key && direction === 'out' && S) key = S.expenseKey({ sourceTag: candidate, category: entry.category }, scope);
    key = key || (scope === 'internal' ? 'other' : 'qita');
    return { key: key, label: labels[key] || '其他' };
  }
  function addDetail(ledger, field, key, entry, amount) {
    if (!amount) return;
    if (!ledger[field][key]) ledger[field][key] = [];
    var row = ledger[field][key].find(function(r) { return r.id === entry.id; });
    if (!row) { row = { id: entry.id, name: entry.name, amount: 0 }; ledger[field][key].push(row); }
    row.amount = round(row.amount + amount);
  }
  function mirrorRegion(region) {
    if (!region.fiscal) region.fiscal = {};
    if (!region.fiscal.ledgers) region.fiscal.ledgers = {};
    var a = region.publicTreasury, f = region.fiscal;
    RES.forEach(function(k) {
      if (!f.ledgers[k]) f.ledgers[k] = {};
      ['stock', 'available', 'deficit', 'thisTurnIn', 'thisTurnOut', 'lastTurnIn', 'lastTurnOut', 'sources', 'sinks', 'sourceDetails', 'sinkDetails', 'deficitDetails'].forEach(function(field) {
        if (a[k][field] !== undefined) f.ledgers[k][field] = clone(a[k][field]);
      });
    });
    f.accounting = clone(a.accounting); f.flowBasis = a.flowBasis;
  }
  function postStock(target, resource, value, meta) {
    if (!target || !meta || !meta.game || !meta.entry) throw Error('fiscal posting metadata required');
    if (!isFinite(value)) throw Error('non-finite fiscal stock');
    var G = meta.game, region = meta.region || null, scope = meta.target === 'neitang' ? 'internal' : 'central', faction = factionFor(G, region);
    var account = region ? region.publicTreasury : target, books = ensureLedgers(account, region);
    var before = num(books[resource].stock), delta = round(value - before), unpaid = Math.max(0, num(meta.shortfall));
    if (meta.kind === 'income' ? delta < 0 : delta > 0) throw Error('fiscal posting direction mismatch');
    roll(account, books, periodFor(G, account, scope, faction));
    var led = books[resource], paid = Math.abs(delta), direction = meta.kind === 'income' ? 'in' : 'out';
    var tag = tagFor(meta.entry, scope, direction), field = direction === 'in' ? 'sources' : 'sinks', key = direction === 'in' ? tag.key : tag.label;
    led.stock = value;
    led.available = direction === 'in' ? round(num(led.available) + paid) : Math.max(0, round(num(led.available) - paid));
    led[direction === 'in' ? 'thisTurnIn' : 'thisTurnOut'] = round(num(led[direction === 'in' ? 'thisTurnIn' : 'thisTurnOut']) + paid);
    if (paid) led[field][key] = round(num(led[field][key]) + paid);
    var S = global.FiscalStatement;
    if (direction === 'out') {
      if (unpaid) { led.deficit = round(num(led.deficit) + unpaid); led.sinks[key + '_欠'] = round(num(led.sinks[key + '_欠']) + unpaid); }
      if (S) S.recordExpense(led, { expenseId: meta.entry.id, name: meta.entry.name, sourceTag: tag.key, funding: scope === 'internal' ? 'internal' : 'central' }, paid, unpaid);
      else { addDetail(led, 'sinkDetails', tag.key, meta.entry, paid); addDetail(led, 'deficitDetails', tag.key, meta.entry, unpaid); }
    } else if (S) S.recordFlow(led, scope, direction, tag.key, meta.entry.id, meta.entry.name, paid);
    else addDetail(led, 'sourceDetails', tag.key, meta.entry, paid);
    account.flowBasis = 'actual';
    if (region) mirrorRegion(region);
    else { account[resource] = value; if (resource === 'money') account.balance = value; }
    if (!pending.some(function(r) { return r.account === account; })) pending.push({ game: G, account: account, region: region, scope: scope, faction: faction });
  }
  function writeStock(target, resource, value, meta) {
    try { return postStock(target, resource, value, meta); }
    catch (error) { error.fiscalPosting = true; throw error; }
  }
  function signature(fa) {
    return JSON.stringify([fa.target, fa.kind, fa.resource || 'money', fa.name || '', fa.category || '', fa.sourceTag || '', num(fa.amount), !!fa.recurring, fa.reason || '', fa.stopAfterTurn || null]);
  }
  function hash(text) { var h = 2166136261; for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  function transferKey(fa) {
    var id = fa.transferId;
    return typeof id === 'string' || typeof id === 'number' ? String(id).trim() : '';
  }
  function identity(G, fa, index, namespace) {
    var sig = signature(fa), prefix = (namespace || 'fa') + ':' + String(G.sid || '') + ':' + String(G.turn || 0) + ':';
    var stable = fa.id != null ? String(fa.id) : (fa.operationId || fa.actionId) ? JSON.stringify([fa.operationId || fa.actionId, fa.target, fa.kind, fa.resource || 'money']) : '';
    // 行号由生成批次决定；跨库交割凭据按交易号、收支账户及资源认领。
    if (!fa.recurring && transferKey(fa) && /^(guoku|neitang)$/.test(fa.target)) {
      stable = JSON.stringify(['internal-transfer', transferKey(fa), fa.target, fa.kind, fa.resource || 'money']);
    }
    return { id: stable || prefix + String(index) + ':' + hash(sig), resource: fa.resource || 'money', signature: sig };
  }
  function findPosted(list, posting) {
    var previous = (list || []).find(function(e) { return e && e.id === posting.id && (e.resource || 'money') === posting.resource && e._postingSignature; });
    if (previous && previous._postingSignature !== posting.signature) { var error = Error('fiscal posting id conflict: ' + posting.id); error.fiscalPosting = true; throw error; }
    return previous || null;
  }
  // ★ 转账对语义闸(2026-07-16·落库契约硬化刀②·居平内帑案的另一形态)：
  //   居平案原形=同批次「A库 expense + B库 income、金额相等、事由同源」一对——把单边节流/增支旨意
  //   错记成两库转账·凭空多出一侧假账(内帑掏空 + 国库虚增)。既有「裁减语义守卫」(下方 1696)只拦
  //   含"裁减/节省…用度"关键字的单条·既有「金额相称闸」(下方 1769)只拦单条超量·两者都漏这种
  //   "两条各自结构合法、成对才露馅"的转账对形态。此闸纯确定性配对(不掷骰不调 AI)·四条件全中才算：
  //   ①一 income 一 expense ②跨两个库(guoku/neitang/province) ③金额近等(≤1%) ④事由文本同源。
  //   仅猜疑的处置=保守留痕；明示两库互拨另由 transferPlan 保护：fiscal schema 无原生 transfer 语义(只 income/expense)·不折算·两笔照落但打
  //   嫌疑标记(entry._transferPairSuspect)+ turnReport 携标 + 事件簿⚠·让 playtest 看得见·不静默
  //   吞账(真转账不误杀)也不误伤(两笔无关同额收支·事由不同源→不判)。
  function planAdjustments(G, list) {
    if (!Array.isArray(list) || !list.length) return [];
    // ★别名表镜像·改须与 tm-ai-change-applier-reconcile.js:_faNormTargetForGate/_faNormKindForGate 及 core.js
    //   fiscal_adjustments 容差归一段同步(三处逐字一致)。
    function _normTarget(t){
      var s = String(t == null ? '' : t).trim();
      if (/^(太仓|太仓库|国库|户部库|外库|公帑|公库|guoku|taicang|taicangku)$/i.test(s)) return 'guoku';
      if (/^(内帑|内库|内承运库|私帑|帝室库|御库|neitang|neicang)$/i.test(s)) return 'neitang';
      if (/^(province|省|布政使司)\s*[:：]/i.test(s)) return 'province:' + s.replace(/^(province|省|布政使司)\s*[:：]\s*/i, '');
      if (s === 'guoku' || s === 'neitang' || /^province:/.test(s)) return s;
      return '';
    }
    function _normKind(k){
      var s = String(k == null ? '' : k).trim();
      if (/^(income|收入|进项|增收|入项)$/i.test(s)) return 'income';
      if (/^(expense|expenditure|支出|开支|耗费|拨支|出项)$/i.test(s)) return 'expense';
      return (s === 'income' || s === 'expense') ? s : '';
    }
    function _norm(fa){
      if (!fa) return null;
      var act = String(fa.action || fa.op || 'add').toLowerCase();
      if (act === 'modify' || act === 'set') act = 'update';
      if (act === 'delete' || act === 'disable' || act === 'cancel') act = 'stop';
      if (act !== 'add' && act !== 'update' && act !== 'stop' && act !== 'remove') act = 'add';
      if (act !== 'add') return null;                                   // 只在新增(add)之间配对
      var res = (fa.resource === 'grain' || fa.resource === 'cloth') ? fa.resource : 'money';
      if (res !== 'money') return null;                                 // 仅银两转账对(粮布不判·宁漏勿误)
      var tgt = _normTarget(fa.target); if (!tgt) return null;
      var kind = _normKind(fa.kind); if (!kind) return null;
      var amt = Math.abs(parseFloat(fa.amount) || 0); if (!(amt > 0)) return null;
      return { fa: fa, target: tgt, kind: kind, amount: amt, label: String((fa.name||'') + ' ' + (fa.category||'') + ' ' + (fa.reason||'')) };
    }
    function _clean(s){ return String(s || '').replace(/[\s　]+/g, '').replace(/[，。、；：·「」『』()（）\-—_./]/g, ''); }
    function _sameSource(a, b){   // 确定性同源：短串被长串包含(≥2字) 或 字符二元组 Jaccard ≥ 0.5
      var x = _clean(a), y = _clean(b);
      if (x.length < 2 || y.length < 2) return false;
      if (x.indexOf(y) >= 0 || y.indexOf(x) >= 0) return true;
      function _bg(s){ var m = {}; for (var i = 0; i < s.length - 1; i++) m[s.substr(i, 2)] = 1; return m; }
      var bx = _bg(x), by = _bg(y), inter = 0, uni = {};
      Object.keys(bx).forEach(function(k){ uni[k] = 1; if (by[k]) inter++; });
      Object.keys(by).forEach(function(k){ uni[k] = 1; });
      var u = Object.keys(uni).length;
      return u > 0 && (inter / u) >= 0.5;
    }
    var transfers = transferPlan(G, list, _normTarget, _normKind);
    var norms = list.map(_norm), paired = {};
    for (var i = 0; i < norms.length; i++) {
      var A = norms[i]; if (!A || paired[i]) continue;
      for (var j = i + 1; j < norms.length; j++) {
        var B = norms[j]; if (!B || paired[j]) continue;
        if (A.kind === B.kind) continue;                               // ①须一进一出
        if (A.target === B.target) continue;                           // ②须跨两库
        var hi = Math.max(A.amount, B.amount), lo = Math.min(A.amount, B.amount);
        if ((hi - lo) > Math.max(1, lo * 0.01)) continue;              // ③金额近等(≤1%)
        if (!_sameSource(A.label, B.label)) continue;                  // ④事由同源
        var pid = 'tpair_' + (G.turn || 0) + '_' + i + '_' + j;
        A.fa._transferPairSuspect = true; A.fa._transferPairId = pid; A.fa._transferPairWith = B.target + '/' + B.kind;
        B.fa._transferPairSuspect = true; B.fa._transferPairId = pid; B.fa._transferPairWith = A.target + '/' + A.kind;
        paired[i] = true; paired[j] = true;
        break;
      }
    }
    return transfers;
  }

  // 只把“本回合、同一写口、同一净额、同一事由/指令”的实付回执认作重报。
  // 不以金额单独去重；两项同额的税款、赈款仍可分别落账。问天回执可跨手动存读档。
  function alreadyDelegated(G, row) {
    var path = row.target + '.' + row.resource, delta = row.kind === 'expense' ? -row.amount : row.amount;
    var reason = String(row.fa.reason || '').trim(), dir = row.fa.directiveId || row.fa.directive_id;
    function sameEffect(r) {
      return r && r.path === path && Number.isFinite(r.old) && Number.isFinite(r.new) && Math.abs(r.new - r.old - delta) < 1e-7;
    }
    function sameReason(s) { return reason && reason !== 'agent 推演' && reason === String(s || '').trim(); }
    if (!dir && Array.isArray(G._turnReport) && G._turnReport.some(function(r) {
      return r && r._agent && r._op === 'treasury' && r.turn === G.turn && sameEffect(r) && sameReason(r.reason);
    })) return true;
    return Array.isArray(G._playerDirectives) && G._playerDirectives.some(function(d) {
      if (!d || d._undone || d.turn !== G.turn || !Array.isArray(d.operationReceipts)) return false;
      return d.operationReceipts.some(function(r,i) {
        var op = d.operations && d.operations[i];
        return r && r.ok === true && !r.rolledBack && r.tool === 'adjust_treasury' &&
          r.result && r.result.verified === true && sameEffect(r.result) &&
          (dir ? dir === d.id : sameReason(d.content) || sameReason(op && op.reason));
      });
    });
  }

  function isRelief(fa) {
    return fa.purpose === 'disaster_relief' || /^(?:赈济|赈灾|赈恤|救荒|zhenzi)$/.test(String(fa.category || fa.sourceTag || '').trim()) ||
      /^(?:内帑|内承运库|国库|太仓)?赈[^，。； ]{1,12}转解$/.test(String(fa.name || '').trim());
  }
  // 核验已实拨的同一订单，不以同额作为身份。旧输入的文本标记仍须有实际订单及唯一去向。
  function reliefMirror(fa, receipts, account, amount) {
    if (!fa || fa.recurring || fa.transferId || (fa.resource && fa.resource !== 'money') ||
        !/^(?:expense|expenditure|支出|开支|耗费|拨支|出项)$/i.test(String(fa.kind || '').trim()) ||
        String(fa.action || fa.op || 'add').toLowerCase() !== 'add' || !Number.isFinite(amount) || amount <= 0) return null;
    var candidates = (receipts || []).filter(function(r) {
      if (r.purpose !== 'disaster_relief' || r.fromAccount !== account || r.amount !== amount) return false;
      if (fa.purpose && fa.purpose !== 'disaster_relief' || fa.toAccount && fa.toAccount !== 'regional') return false;
      var region = fa.regionId || fa.toRegion || fa.region;
      if (region && region !== r.toRegion && region !== r.regionName && region !== r.regionRef) return false;
      var wording = [fa.name, fa.reason].join(' ');
      if (/另拨|另行|追加|加拨|续拨|分别拨/.test(wording)) return false;
      if (fa.orderId) return fa.orderId === r.id;
      if (fa.operationId || r.operationId) return !!fa.operationId && fa.operationId === r.operationId;
      if (region && isRelief(fa) && /转解|调拨|解运/.test(wording) &&
          Array.isArray(fa._edictClauseRefs) && r.clauseRefs.some(function(ref) { return fa._edictClauseRefs.indexOf(ref) >= 0; })) return true;
      return !!(fa._altShape && fa._dupOfTransfer && r.regionRef &&
        isRelief(fa) && /转解|调拨|解运/.test(wording) &&
        fa._dupOfTransfer === r.regionRef + ' ' + amount);
    });
    return candidates.length === 1 ? candidates[0] : null;
  }

  // 只拦明确指向两库互拨的一次性项目。一般补助、常年、地方调拨仍用各自原有写口。
  // 两腿须同币、精确等额且一一配对；同批两个普通收支“近似同额”仍只提示，不拿来凑对。
  function transferPlan(G, list, normTarget, normKind) {
    var plan = [], palace = '(?:内帑|内库|内承运库|帝室库|私帑|御库)', state = '(?:太仓库?|国库|户部库|外库|公帑|公库)';
    var account = '(?:' + palace + '|' + state + ')';
    var simple = new RegExp('^(?:自|从|由)?' + account + '(?:拨入|转入|调入|解入|划入|移入|拨给|拨付|协济|充入)' + account + '$');
    var rows = list.map(function(fa, index) {
      if (!fa || fa.recurring || /^(stop|remove|cancel|delete|disable)$/i.test(fa.action || fa.op || '')) return null;
      var target = normTarget(fa.target), kind = normKind(fa.kind);
      if (!kind || (target !== 'guoku' && target !== 'neitang')) return null;
      // update 找不到旧条目时，原写口降为 add；此时也必须守恒。
      if (/^(update|modify|set)$/i.test(fa.action || fa.op || '')) {
        var items = G[target] && G[target][kind === 'expense' ? 'extraExpense' : 'extraIncome'];
        var key = String(fa.id || fa.name || fa.category || '').trim().toLowerCase();
        if (key && Array.isArray(items) && items.some(function(it) {
          return it && [it.id,it.name,it.category].some(function(x) { return String(x || '').toLowerCase() === key; });
        })) return null;
      }
      var src = kind === 'expense' ? target : target === 'guoku' ? 'neitang' : 'guoku';
      var dst = src === 'neitang' ? 'guoku' : 'neitang';
      var from = src === 'neitang' ? palace : state, to = src === 'neitang' ? state : palace;
      var label = [fa.name,fa.category,fa.reason].filter(Boolean).join(' ');
      var transfer = !!transferKey(fa) || new RegExp(from + '[^，。； ]{0,8}?(?:拨|转|调|划|解|协济|移|补入|充入)[^，。； ]{0,8}?' + to + '|' +
        to + '(?:收|接收|收取|收到|所得|获)' + from + '|' + (kind === 'income'
          ? from + '(?:拨入|转入|调入|解入|划入|移入|拨来|协济)'
          : '(?:拨入|转入|调入|解入|划入|移入|拨给|拨付|协济)' + to)).test(label);
      var other = kind === 'income' ? fa.fromAccount : fa.toAccount;
      if (other && normTarget(String(other).split('.')[0]) === (kind === 'income' ? src : dst)) transfer = true;
      var resource = fa.resource === 'grain' || fa.resource === 'cloth' ? fa.resource : 'money';
      var row = { fa:fa, index:index, target:target, kind:kind, resource:resource, amount:Math.abs(parseFloat(fa.amount)), src:src, transfer:transfer };
      if (alreadyDelegated(G,row)) plan[index] = { dedup:true };
      return row;
    });
    rows.forEach(function(a) {
      if (!a || !a.transfer || plan[a.index]) return;
      var b = rows.find(function(r) {
        if (!r || plan[r.index] || a.src !== r.src || a.kind === r.kind || a.amount !== r.amount || a.resource !== r.resource) return false;
        var order = a.fa.edictId || a.fa.sourceEdictId, otherOrder = r.fa.edictId || r.fa.sourceEdictId;
        if (order && otherOrder && order !== otherOrder) return false;
        var key = transferKey(a.fa), otherKey = transferKey(r.fa);
        if (key || otherKey) return key === otherKey;
        if (a.fa.reason && r.fa.reason) return a.fa.reason === r.fa.reason;
        if (a.fa.name && a.fa.name === r.fa.name) return true;
        // 非同一诏令时，只接受同方向且不夹带其他事由的明确两库拨转。
        return r.transfer && ((order && order === otherOrder) || (!a.fa.reason && !r.fa.reason && simple.test(a.fa.name) && simple.test(r.fa.name)));
      });
      if (!b) { plan[a.index] = { rejected:'两库互拨缺少等额同资源的对方收支' }; return; }
      var pair = a.kind === 'expense' ? [a,b] : [b,a];
      plan[Math.min(a.index,b.index)] = { pair:pair };
      plan[Math.max(a.index,b.index)] = { skip:true };
    });
    return plan;
  }

  // 两条真实记账调用在同一个同步窗口内执行。写前拦余额不足/仅一边重放/压额不一致；
  // 写后由外层核对净额，结构故障不能被逐条模式吞掉、留下半笔转账。
  function checkTransfer(G, pair) {
    var seen = pair.map(function(r) {
      var target = G[r.target], list = target && target[r.kind === 'expense' ? 'extraExpense' : 'extraIncome'];
      return findPosted(list, identity(G, Object.assign({},r.fa,{target:r.target,kind:r.kind,resource:r.resource}), r.index));
    });
    if (seen[0] || seen[1]) {
      var complete = seen.every(function(x, i) { return x && x.applied === pair[i].amount && x.executionStatus === 'completed'; });
      return complete ? { replay:true } : { rejected:'两库互拨只有部分金额已入账，不能重复执行' };
    }
    var out = pair[0], src = G[out.target], dst = G[pair[1].target];
    if (!src || !dst || !Number.isFinite(out.amount) || readStock(src,out.resource) < out.amount) return { rejected:'两库互拨账户缺失或付款方余额不足' };
    if (out.resource === 'money' && [src,dst].some(function(account) {
      var flow = Math.max(num(account.monthlyIncome),num(account.monthlyExpense)) * 12;
      return flow > 0 && out.amount > Math.max(flow * 3,1000000);
    })) return { rejected:'两库互拨超过账户年度流量上限，不能单方压额' };
    return {};
  }
  function syncStatements(G) {
    var engine = global.FiscalEngine, S = global.FiscalStatement, budgets = {}, player = factionFor(G);
    if (!engine || typeof engine.syncAccountStatement !== 'function' || !S) { pending = []; return; }
    pending.filter(function(r) { return r.game === G; }).forEach(function(row) {
      var account = row.region ? row.region.fiscal : row.account;
      var id = row.faction.id, budget = budgets[id] || (id === player.id ? G.guoku && G.guoku.budgetPreview : row.faction.budgetPreview);
      var result = engine.syncAccountStatement({ game: G, faction: id, account: account, scope: row.scope, budget: budget, actual: true });
      if (result && result.budget) budgets[id] = result.budget;
      if (row.region && result && result.budget) {
        // The region's public box and fiscal ledger refer to the same physical funds.
        ['unit', 'turnDays', 'lastDelta', 'flowBasis', 'accounting', 'sources', 'expenses', 'sourcesDetail', 'expensesDetail'].forEach(function(k) { row.account[k] = clone(account[k]); });
        RES.forEach(function(k) { var suffix = k === 'money' ? '' : k.charAt(0).toUpperCase() + k.slice(1); ['turn', 'monthly', 'annual'].forEach(function(p) { ['Income', 'Expense'].forEach(function(d) { var field = p + suffix + d; row.account[field] = account[field]; }); }); });
      }
    });
    pending = [];
  }
  return { begin: function() { pending = []; }, readStock: readStock, writeStock: writeStock, regionResource: regionResource, identity: identity, findPosted: findPosted, isRelief: isRelief, reliefMirror: reliefMirror, planAdjustments: planAdjustments, checkTransfer: checkTransfer, syncStatements: syncStatements };
}
