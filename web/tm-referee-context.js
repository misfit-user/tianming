// tm-referee-context.js — 裁判的上下文（推演两分·推1c）
//
// tuiyan-liangfen.md 3.9。一次推演是一条越接越长的对话，这里管它装不装得下：
//   不变的放前头：系统词和工具清单一次推演内逐字不变；对话只往后接，发出去的话一字不改（后补的提醒记在 notes 里，
//     多轮调法照各家的格式接在后面），前缀缓存才吃得上。
//   到水位（输入预算的八成五）才腾地方，免得老打断缓存：
//     先把有了着落的件成批折成一行：这些件的回执正文换成一句，最后一条写明结果、落账几条；对话结构和编号一样不动。
//     折完还在七成以上，再压前情：模型先写一份办案摘要（同一前缀，吃得上缓存），代码拼上玩家的令原文、案单、
//     有了着落的各件、没结各件的回执，近尾两轮原样接在后面。
//   撞了「上下文超长」：装不下了，写摘要那一次也发不出去，不另调模型，代码直接拼前情；先留近尾一轮，再不行一轮也不留。
// 这里只有算法：估分量、折叠、拼前情、取近尾。什么时候折、什么时候压由循环定（tm-referee-loop.js）。
(function(global) {
  'use strict';
  global.TM = global.TM || {};
  var TM = global.TM;
  var Referee = TM.Referee = TM.Referee || {};

  // 〔初值〕到输入预算的八成五开始腾；折完不到七成就不压前情；压时近尾 2 轮原样留着；办案摘要请模型写 3000 字以内
  var RULES = { compactAt: 0.85, foldTarget: 0.7, keepRounds: 2, summaryChars: 3000 };
  var STATUS = { open: '未办', active: '在办', closed: '已结', failed: '未成', deferred: '留案' };
  var SETTLED = { closed: 1, failed: 1, deferred: 1 };

  function str(v) { return v == null ? '' : String(v); }
  function clip(v, n) { var s = str(v).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; }
  function settled(item) { return !!(item && SETTLED[item.status]); }

  // ─── 分量 ───
  // 照游戏的粗估（tm-ai-infra.js 的 estimateTokens：中文一字约 1.3，其余约 0.25）；循环再拿接口报的实数校准
  function weightOf(text) {
    var s = str(text);
    return typeof global.estimateTokens === 'function' ? global.estimateTokens(s) : s.length;
  }
  // 一条消息发出去的那些字：模型的话有原样的就按原样算（思考、签名都要发回去）
  function sentText(m) {
    if (!m) return '';
    if (m.role === 'assistant') {
      if (m.raw && m.raw.message) return JSON.stringify(m.raw.message);
      return str(m.text) + (m.toolCalls || []).map(function(c) { return '\n' + str(c.name) + JSON.stringify(c.input || {}); }).join('');
    }
    var parts = (m.results || []).map(function(r) { return str(r && r.content); });
    parts.push(str(m.text));
    (Array.isArray(m.notes) ? m.notes : []).forEach(function(t) { parts.push(str(t)); });
    return parts.join('\n');
  }
  function weigh(conversation) {
    var c = conversation || {};
    var total = weightOf(c.system) + weightOf(JSON.stringify(c.tools || []));
    (c.messages || []).forEach(function(m) { total += weightOf(sentText(m)); });
    return total;
  }

  // ─── 一件一行 ───
  // rows：回执编号 → 循环记的回执（带 tool、tag、write、matters、reason），按编号先后排
  function receiptsOf(id, rows) {
    return Object.keys(rows || {}).map(function(k) { return rows[k]; }).filter(function(x) { return (x.matters || []).indexOf(id) >= 0; });
  }
  function settledLine(item, rows) {
    var landed = 0, missed = 0;
    receiptsOf(item.id, rows).forEach(function(x) {
      if (!x.write) return;
      if (x.tag === '已落') landed++; else if (x.tag === '未落') missed++;
    });
    var what = item.status === 'closed'
      ? clip(item.result != null ? (typeof item.result === 'string' ? item.result : JSON.stringify(item.result)) : item.account, 120)
      : clip(item.reason, 120);
    var counts = [];
    if (landed) counts.push('落账 ' + landed + ' 条');
    if (missed) counts.push('未落 ' + missed + ' 条');
    return item.id + '「' + item.title + '」' + STATUS[item.status] + (what ? '：' + what : '') + (counts.length ? '；' + counts.join('、') : '');
  }
  function progressLine(item, rows) {
    var did = receiptsOf(item.id, rows).map(function(x) {
      var s = x.id + ' ' + x.tool + (x.tag ? ' ' + x.tag : '');
      return (x.tag === '未落' || x.tag === '未办') && x.reason ? s + '（' + clip(x.reason, 60) + '）' : s;
    });
    return item.id + '「' + item.title + '」〔' + STATUS[item.status] + '〕：' + (did.length ? did.join('；') : '还没动');
  }
  function header(row) { return '【回执 ' + row.id + (row.tag ? '·' + row.tag : '') + '】'; }
  // Compression may keep a small reference but remove its actual page. The
  // reference cannot promote an otherwise discarded read into live evidence.
  function pruneReadReferences(messages){
    var present=new Set();
    return messages.map(function(m){
      if(!m||m.role!=='tool'||!Array.isArray(m.results))return m;
      var changed=false,results=m.results.map(function(r){
        if(!r||r.folded||r.isError)return r;
        if(!r.sameReadAs){present.add(r.receipt);return r;}
        if(present.has(r.sameReadAs))return r;
        changed=true;
        return Object.assign({},r,{content:'【回执 '+r.receipt+'】所援引的原查阅已收起，需要时请重新查。'});
      });
      return changed?Object.assign({},m,{results:results}):m;
    });
  }

  /**
   * 有了着落的件（已结、未成、留案）成批折成一行（3.9）：只换回执正文，对话结构、调用和回执编号一样不动。
   * 一张回执办的几件都有了着落才折；同一组的最后一条写明结果和落账几条，其余各换一句。
   * @param {Array} messages 对话（不改；动过的消息换新对象，没动的原样）
   * @param {Object} rows 回执编号 → 循环记的回执
   * @param {{get:Function}} docket 案单
   * @returns {{messages:Array, items:string[], count:number}}
   */
  function fold(messages, rows, docket) {
    var list = messages || [], groups = {}, order = [];
    list.forEach(function(m, mi) {
      if (!m || m.role !== 'tool') return;
      (m.results || []).forEach(function(r, ri) {
        var row = r && !r.folded && rows[r.receipt];
        if (!row || !(row.matters || []).length) return;
        if (!row.matters.every(function(id) { return settled(docket.get(id)); })) return;
        var key = row.matters.slice().sort().join('+');
        if (!groups[key]) { groups[key] = []; order.push(key); }
        groups[key].push({ mi: mi, ri: ri, row: row });
      });
    });
    var out = list.slice(), copied = {}, items = [], count = 0;
    order.forEach(function(key) {
      var ids = key.split('+'), hits = groups[key];
      var where = ids.map(function(id) { return id + ' ' + STATUS[docket.get(id).status]; }).join('、');
      ids.forEach(function(id) { if (items.indexOf(id) < 0) items.push(id); });
      hits.forEach(function(hit, n) {
        if (!copied[hit.mi]) {
          copied[hit.mi] = true;
          out[hit.mi] = Object.assign({}, out[hit.mi], { results: out[hit.mi].results.map(function(r) { return Object.assign({}, r); }) });
        }
        var r = out[hit.mi].results[hit.ri];
        r.content = header(hit.row) + (n === hits.length - 1
          ? ids.map(function(id) { return settledLine(docket.get(id), rows); }).join('\n') + '\n' + (ids.length > 1 ? '这几件' : '这件') + '的案卷和查到的都已收起，要用就重新调卷。'
          : '（' + where + '，这条已收起）');
        r.folded = true;
        count++;
      });
    });
    return { messages: count ? pruneReadReferences(out) : list, items: items, count: count };
  }

  /**
   * 拼前情（3.9）：玩家的令原文、案单、有了着落的各件、没结各件办到哪；模型写的摘要接在最后。
   * @param {{count:number, rounds:number, keep:Array<{title:string,text:string}>, docket:object, rows:object, summary?:string, last?:Array}} o
   */
  function recap(o) {
    var docket = o.docket, rows = o.rows || {}, list = docket.items();
    var lines = ['【前情】这次推演的对话太长，已压过 ' + o.count + ' 次。下面是压成的前情，' +
      (o.rounds > 0 ? '近尾 ' + o.rounds + ' 轮原样接在后面。' : '上一轮的回执列在最后。') +
      '回执编号照旧往下排；压掉的案卷和查到的东西，要用就重新调卷、重新查。'];
    (o.keep || []).forEach(function(k) { lines.push('', '〔' + k.title + '〕', str(k.text)); });
    lines.push('', '〔案单〕', docket.render());
    var done = list.filter(settled), open = list.filter(function(i) { return !settled(i); });
    if (done.length) { lines.push('', '〔已有着落的件〕'); done.forEach(function(i) { lines.push('- ' + settledLine(i, rows)); }); }
    if (open.length) { lines.push('', '〔没结的件办到哪〕'); open.forEach(function(i) { lines.push('- ' + progressLine(i, rows)); }); }
    if (o.last && o.last.length) { lines.push('', '〔上一轮的回执〕'); o.last.forEach(function(r) { lines.push('- ' + str(r.name) + '：' + clip(r.content, 300)); }); }
    var summary = str(o.summary).trim();
    if (summary) lines.push('', '〔办案摘要〕（压前情时裁判自己写的）', summary);
    return lines.join('\n');
  }

  // 近尾 n 轮从哪条起：倒数第 n 个模型的回答；不足 n 轮就从头一个模型的回答起（只压第一条）。n 为 0 一条不留
  function tailStart(messages, n) {
    var at = [];
    (messages || []).forEach(function(m, i) { if (m && m.role === 'assistant') at.push(i); });
    if (!(n > 0) || !at.length) return (messages || []).length;
    return at[Math.max(0, at.length - n)];
  }

  /**
   * 压成：一条前情（user）接近尾 n 轮。一轮不留时，上一轮的回执列进前情，末条后补的提醒挪到前情上，不丢。
   * @returns {{messages:Array, rounds:number}}
   */
  function compact(messages, n, o) {
    var list = messages || [], start = tailStart(list, n), tail = pruneReadReferences(list.slice(start)), last = list[list.length - 1];
    var rounds = tail.filter(function(m) { return m && m.role === 'assistant'; }).length;
    var head = { role: 'user', text: recap(Object.assign({}, o, { rounds: rounds, last: !tail.length && last && last.role === 'tool' ? pruneReadReferences([last])[0].results : null })) };
    if (!tail.length && last && Array.isArray(last.notes) && last.notes.length) head.notes = last.notes.slice();
    return { messages: [head].concat(tail), rounds: rounds };
  }

  // 压前情那一次请模型写摘要的话（附在要发的最后一条后面，前面的前缀一字不改，吃得上缓存）
  function summaryAsk(chars) {
    return '【压前情】对话快装不下了，要压一压。这一轮不要调工具，只写一份办案摘要，压完以后照它接着办。写这几样：\n' +
      '1. 没结的件各办到哪：查到了哪些要紧的实情，定了什么主意，还差哪几步；\n' +
      '2. 办的时候发现的、后面还用得着的人、地、数和牵连；\n' +
      '3. 接下来先办哪件、怎么办。\n' +
      '玩家的令原文、案单、有了着落各件的结果、没结各件的回执，压的时候会另外附上，不用抄。写成条目，' + chars + ' 字以内。';
  }

  Referee.Context = { RULES: Object.assign({}, RULES), weigh: weigh, fold: fold, recap: recap, compact: compact, tailStart: tailStart, summaryAsk: summaryAsk };
})(typeof window !== 'undefined' ? window : globalThis);
