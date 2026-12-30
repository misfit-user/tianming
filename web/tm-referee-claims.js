// tm-referee-claims.js — 裁判：从一段文字里认出「任谁做什么官、免谁的官、拨多少钱粮」（推演两分·推2-2、推2-3）
//
// 两处用它，都由代码核、不问模型：
//   令：玩家的诏令原文里要办的事，结这件时一样一样去世上和账上对，没落的不许报已办；
//   经过：裁判结案时写的经过，写了任免、拨款而世上和账上没有的，退回去。
// 只认写得明白的。有「拟、议、未、不」这类字眼的句子不算（没办、不许办、还在议的事不是已办的事）；
// 每岁、每月的常例，折算、欠额、价钱也不算。认错了只会多退一次，认不出的不猜。
// 任命、治罪的句式照玩家诏令那份现成的扫法（tm-endturn-edict.js 的 extractEdictActions），这里补「罢某某」这类单字动词。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};

  function str(v) { return v == null ? '' : String(v).trim(); }
  function clauses(text) { return str(text).split(/[，,。；;！!？?\n\r]+/).map(str).filter(Boolean); }

  // 经过里：没成、还在议、旧事。令里：不许办、交人去议
  var ACCOUNT_SKIP = /未|不|没|拟|议|请|待|欲|暂缓|缓行|奏称|驳|辞|仍|原任|前任|曾|旧|若|如/;
  var ORDER_SKIP = /不得|不可|不必|不许|毋|勿|免于|暂缓|缓行|议处|会推|廷推|荐|举|候|若|如有|倘/;
  function keep(text, skip) {
    return str(text).split(/([，,。；;！!？?\n\r]+)/).filter(function(part, i, all) {
      return i % 2 ? !skip.test(all[i - 1]) : !skip.test(part);
    }).join('');
  }

  // ─── 任免 ───
  var FIRE = '(?:罢|免|黜|革|褫|斥|撤)';
  var FIRE_BEFORE = new RegExp(FIRE + '(?:去|免|黜|斥|退|除|了)?$');
  var FIRE_AFTER = new RegExp('^[着即立俱并令]{0,3}' + FIRE + '(?:去|职|官|黜|免|斥|退|任|其|所|本)');
  var NOT_FIRE = /(?:赦|蠲|豁|宽|幸|避|难|不)(?:免|罢)$/;                 // 赦免、蠲免、难免……不是免官
  var NOT_OFFICE = /^(?:之|的)?(?:死|罪|刑|税|赋|役|徭|罚|欠|议)/;        // 免某某死罪、免某某税粮
  /**
   * @param {object} g 世界
   * @param {string} text
   * @param {'order'|'account'} use 令里的，还是经过里的
   * @returns {Array<{kind:'任'|'免', ch:object, post?:string, dept?:string}>} 每人每样一条；同名分不清的不收
   */
  function personnel(g, text, use) {
    var said = keep(text, use === 'order' ? ORDER_SKIP : ACCOUNT_SKIP), out = [], seen = Object.create(null);
    if (!said || !g) return out;
    var chars = (Array.isArray(g.chars) ? g.chars : []).filter(function(c) { return c && str(c.name); });
    function only(name) { var hit = chars.filter(function(c) { return str(c.name) === name; }); return hit.length === 1 ? hit[0] : null; }
    function add(row) {
      var key = row.kind + '|' + str(row.ch.id || row.ch.name) + '|' + str(row.post);
      if (!seen[key]) { seen[key] = true; out.push(row); }
    }
    var parsed = typeof global.extractEdictActions === 'function' && said.length >= 4 ? global.extractEdictActions(said) : null;
    (parsed && parsed.appointments || []).forEach(function(a) {
      var ch = a && a.source !== 'office-tree' ? only(str(a.character)) : null;
      if (ch && str(a.position)) add({ kind: '任', ch: ch, post: str(a.position).replace(/^师/, '督师'), dept: str(a.dept) }); // 「命某督师蓟辽」：督字被当成了「督办」的督
    });
    var raised = out.map(function(r) { return r.ch; });
    var fired = (parsed && parsed.dismissals || []).map(function(d) { return only(str(d && d.character)); });
    clauses(said).forEach(function(line) {
      chars.forEach(function(c) {
        var name = str(c.name), at = name.length >= 2 ? line.indexOf(name) : -1;
        if (at < 0) return;
        var before = line.slice(Math.max(0, at - 4), at), after = line.slice(at + name.length);
        if ((FIRE_BEFORE.test(before) && !NOT_FIRE.test(before) && !NOT_OFFICE.test(after)) || FIRE_AFTER.test(after)) fired.push(only(name));
      });
    });
    // 一句里又免又任的是改任，只对新职（跟执行诏令那边一样）
    fired.forEach(function(ch) { if (ch && raised.indexOf(ch) < 0) add({ kind: '免', ch: ch }); });
    return out;
  }

  // ─── 拨款 ───
  var DIGIT = '零〇一二两三四五六七八九十百千万亿壹贰叁肆伍陆柒捌玖拾佰仟萬億';
  var NUMBER = '(?:\\d+(?:\\.\\d+)?[十百千万亿萬億]?|[' + DIGIT + ']+?)';
  var UNIT = { '两': 'money', '贯': 'money', '缗': 'money', '石': 'grain', '斛': 'grain', '匹': 'cloth', '疋': 'cloth' };
  var SPEND = /拨|发|支|赐|赏|犒|赉|给|调|动用|解|赈|助|颁|出/;
  // 常例、折算、欠额、税额、价钱、收进来的：都不是「这一笔拨出去多少」
  var NOT_SPEND = /每|岁|年例|常例|月给|月支|按|人各|各给|折|税|赋|课|征|加派|派银|亏|欠|余|存|价|值|抄|籍没|追|入库|解京|得银|收|发行|增发|铸|印造|借|贷|劝捐/;
  /**
   * @param {string} text
   * @param {'order'|'account'} use
   * @returns {Array<{resource:'money'|'grain'|'cloth', amount:number, raw:string}>}
   */
  function spending(text, use) {
    var parse = global.TMNumberParser && global.TMNumberParser.parseNumber, out = [];
    if (typeof parse !== 'function') return out;
    var said = keep(text.replace(/(\d)[,，](?=\d{3}(?:\D|$))/g, '$1'), use === 'order' ? ORDER_SKIP : ACCOUNT_SKIP), carry = false;
    clauses(said).forEach(function(line) {
      var acts = SPEND.test(line), rx = new RegExp('(' + NUMBER + ')(两|贯|缗|石|斛|匹|疋)', 'g'), m, hit = false;
      // 「补九边欠饷」是拨出去，说欠多少才不是
      if (NOT_SPEND.test(line.replace(/(?:补|清|偿|填|抵|还)(?:发|还|足|给)?[^，,。；;]{0,8}?(?:欠饷|积欠|亏空|旧欠)/, ''))) { carry = false; return; }
      // 「户部发太仓银，十万两赈济陕西」：动词在上一小句的也算
      if (acts || carry) {
        while ((m = rx.exec(line))) {
          var n = parse(m[1], { max: 1e12 });
          if (n.ok && n.value > 0) { hit = true; out.push({ resource: UNIT[m[2]], amount: n.value, raw: line.slice(0, 40) }); }
        }
        if (!hit && acts) {
          m = new RegExp('(?:银|帑|钱)([\\d.]*[' + DIGIT + ']*[千万萬亿億])(?![人名兵户口丁石匹])').exec(line);
          var bare = m ? parse(m[1], { max: 1e12 }) : null;
          if (bare && bare.ok && bare.value > 0) { hit = true; out.push({ resource: 'money', amount: bare.value, raw: line.slice(0, 40) }); }
        }
      }
      carry = acts && !hit;
    });
    return out;
  }

  // ─── 改制度、改常额 ───
  // 令里写明了要改常账的：加派减免、募兵裁军、加减俸饷、铸钱发钞、设官裁官、岁给年例。只认动词和对象挨着的
  var CHANGES = [
    ['tax', /(?:加派|加征|增征|开征|停征|罢征|停收|蠲免|蠲除|减免|减征|豁免|加|增|减|免|罢|停|革)[^，,。；;]{0,8}(?:税|田赋|赋税|加派|派银|辽饷|剿饷|练饷|盐课|茶课|榷|厘金|钱粮)|(?:税率|税额|田赋|赋税|加派|辽饷|剿饷|练饷|盐课|茶课|[^，,。；;]{1,4}税)[^，,。；;]{0,6}(?:加征|加|增|减|免|提高|降|改为|定为)/],
    ['army', /(?:募|招募|召募|征募|增募|添募|裁汰|裁撤|裁减|汰)[^，,。；;]{0,10}(?:兵|军|勇|卒|壮丁|营)|(?:新立|新建|别立|编立|练)[^，,。；;]{0,6}(?:一军|新军|营)/],
    ['pay', /(?:加|增|减|裁|停|倍)[^，,。；;]{0,6}(?:俸禄|俸银|俸|月饷|月粮|饷额)|(?:俸禄|月饷|月粮|饷额)[^，,。；;]{0,6}(?:加|增|减|改为|定为)/],
    ['coin', /(?:改铸|停铸|铸|禁用)[^，,。；;]{0,6}(?:钱|币|当十|当百)|(?:行|发|印|造|停|废)[^，,。；;]{0,4}(?:钞|交子|会子)/],
    ['yearly', /(?:岁|每年|每岁|年)(?:给|赐|赏|支|拨|输|贡)[^，,。；;]{0,12}(?:银|两|贯|缗|石|匹|帑)|(?:增|减|停|罢|革)[^，,。；;]{0,8}(?:年例|岁赐|岁赏|岁币|岁给)/]
  ];
  function changes(g, text) {
    var said = keep(text, ORDER_SKIP), out = [], API = TM.OfficeCreation;
    clauses(said).forEach(function(line) {
      CHANGES.some(function(c) { // 一小句只算一样，前头的先认
        var m = c[1].exec(line);
        if (m && !(c[0] === 'tax' && /(?:增|添|新|创)设|设立|(?:拨|发|解|欠|催|追)[^，,。；;]{0,4}(?:辽饷|剿饷|练饷|钱粮)/.test(line))) { out.push({ kind: c[0], raw: line.slice(0, 40) }); return true; }
        return false;
      });
    });
    var made = API && g && Array.isArray(g.officeTree) && said ? API.fromEdict(said, g.officeTree) : null;
    ((made && made.changes) || []).forEach(function(c) { out.push({ kind: 'office', raw: '设' + str(c.newDept || c.dept) + (c.position ? '·' + c.position : '') }); });
    return out;
  }

  Referee.Claims = { changes: changes, keep: function(text, use) { return keep(text, use === 'order' ? ORDER_SKIP : ACCOUNT_SKIP); }, personnel: personnel, spending: spending };
})(typeof window !== 'undefined' ? window : globalThis);
