// tm-referee-write-item.js — 裁判的写口：物品（推演两分·推2b-3 人物九）
//
// 一件物品的事，写口 item。物品只有一本（GM.items），不分哪一方：持有者 owner 记的是字（人名、官署、处所，「为金所掠」「散失劫余」
// 这样的去向也记在这里），acquired 是玩家已得没有。现有一种：易手（落到谁手里、落到哪里）。物品册里没有的（新造、新得的）还没有写法。
// 不并进人物那个写口（person）：持有者常是处所（宗庙、内府、行在、为金所掠），处所之间挪来挪去不是哪一个人的事。
// 各方一样对待：落到谁手里照认对象·人认，各方的人都认。玩家已得跟着持有者走：落到玩家所扮的人手里是已得，别的都不是
// （照回写的认法：标了 isPlayer，或名字对上 P.playerInfo.characterName）。过回合的回写持有者、已得各改各的，能写成「玩家已得、
// 持有者是皇太极」（两样说的是一件事，归一交人物旧账 D2）；写口这条路只写持有者，已得跟着它定。
//
// 落法：折成 item_changes 的一条，设落账开关 _landItemChanges，经 applyAITurnChanges 在一次原子写里落：落账器照开关调回写里抽出的那段
// landItemChange（tm-endturn-apply.js，过回合的回写照旧逐条调它；web/modules/ai-change-applier/reconcile.js 的 FLAGGED），写口这条路
// 落账另走一段（_tmLandItemByReferee）：物品照编号认（没编号的照全名，要只有一件叫这个的），落到人手里的照编号认人，不照名字模糊找。
// 玩家已得变了的照旧记一条大事记（获得、失去）。
//   holder：落到谁手里（人的编号或全名；side 写哪一方，可缺）。已殁的不落（遗物落到谁手里写谁；诈死的照落）。名册里有同名的不落：
//     持有者只记名字，记了分不清是哪一位。
//   place：落到哪里（处所、去向，PLACE_MAX 字以内）；毁了、散失的也照写去向（「毁于兵火」「散失」）。写的是名册里的人的不落（写 holder）。
//   两样只写一样。已是这个持有者、玩家已得也对得上的没有改动。没编号的物品、物品册里有同名的，落账分不清，不落。
// 先看后写的现值：「物品」一类（键 item:编号，没编号的用全名）：持有者、玩家已得没有。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};
  if (!Referee.Writes) throw new Error('tm-referee-write-item.js 要装在 tm-referee-writes.js 之后');

  var PLACE_MAX = 20;
  // 落账回的为什么没落（「…: 缘故」冒号前那段），说成中文；认不得的照原样
  var SAID = { 'item changes did not apply': '物品没落下', 'item changes pipeline unavailable': '物品落账没装上' };

  function stop(reason) { return { stop: { ok: false, reason: reason } }; }
  function same(text) { return { stop: { ok: true, changed: false, text: text } }; }
  function whyNot(failed) {
    return '落账没收，整笔没落：' + failed.map(function(f) {
      var why = String(f && (f.reason || f.code) || ''), at = why.indexOf(': ');
      if (at < 0) return SAID[why] || why;
      var head = why.slice(0, at);
      return (SAID[head] || head) + '（' + why.slice(at + 2) + '）';
    }).join('；').slice(0, 200);
  }
  function hasId(kit, x) { return x.id != null && kit.str(x.id) !== ''; }
  // 玩家所扮的人：照回写的认法（名字对上 P.playerInfo.characterName，或标了 isPlayer）
  function played(kit, ch) {
    var P = global.P, name = kit.str(P && P.playerInfo && P.playerInfo.characterName);
    return !!ch.isPlayer || (!!name && kit.str(ch.name) === name);
  }
  // 「尚方剑〔编号〕」：回执、现值的开头
  function head(kit, it) { return kit.str(it.name) + (hasId(kit, it) ? '〔' + it.id + '〕' : ''); }
  // 落账了以后再认一遍（照编号认回来；没编号的照全名，写之前查过只有一件）
  function againOf(kit, it) { var at = kit.find('item', hasId(kit, it) ? it.id : it.name); return at.it || it; }

  // 写的是哪件、落到谁手里或哪里：认物品、认人、已殁、同名，落之前都查清。回 keys（写前闸照它先看后写），或 stop
  function lookItem(input, kit) {
    var str = kit.str, at = kit.find('item', input.item);
    if (!at.it) { // 同名几件的列候选，带编号的写编号再落；都没编号的落账照全名认，分不清
      var blind = !!at.many && at.many.every(function(x) { return !hasId(kit, x); });
      return stop(kit.missText('item', input.item, at) + (blind ? '。这几件都没有编号，落账分不清是哪一件' : '') + '。这笔不落');
    }
    var it = at.it, holder = str(input.holder), place = str(input.place);
    if (holder && place) return stop('holder、place 只写一样：落到谁手里写 holder，落到哪里写 place。这笔不落');
    if (!holder && !place) return stop('要写落到谁手里（holder）或落到哪里（place）。这笔不落');
    if (str(input.side) && !holder) return stop('side 写的是 holder 那人是哪一方的，写了 place 不写 side。这笔不落');
    var reason = str(input.reason);
    if (!reason) return stop('缺缘由，这笔不落');
    var look = { keys: [kit.itemKey(it)], it: it, reason: reason, was: { owner: str(it.owner), acquired: it.acquired === true, text: kit.itemHolder(it) } };
    if (holder) {
      var who = kit.find('char', holder, input.side);
      if (!who.it) return stop(kit.missText('char', holder, who) + '。这笔不落');
      var ch = who.it;
      if (kit.dead(ch) && !ch._fakeDeath) return stop(kit.label(ch, true) + '已殁：遗物落到谁手里写谁（人写 holder，处所写 place）。这笔不落');
      if (who.namesakes.length) {
        return stop('名册里叫「' + str(ch.name) + '」的不止一位：' + [ch].concat(who.namesakes).map(function(c) { return kit.label(c, true); }).join('；') +
          '。物品的持有者只记名字，记了分不清是哪一位，这笔不落');
      }
      look.ch = ch; look.owner = str(ch.name); look.acquired = played(kit, ch); look.to = kit.label(ch);
    } else {
      if (place.length > PLACE_MAX) return stop('place 写 ' + PLACE_MAX + ' 字以内（处所、去向），这笔不落');
      var named = kit.find('char', place);
      if (named.it || named.many) {
        return stop('「' + place + '」是名册里的人（' + (named.it ? [named.it] : named.many).map(function(c) { return kit.label(c, true); }).join('；') +
          '）：落到人手里写 holder，这笔不落');
      }
      look.owner = place; look.acquired = false; look.to = '「' + place + '」';
    }
    if (look.owner === look.was.owner && look.acquired === look.was.acquired) {
      return same(head(kit, it) + '：持有者已是 ' + look.to + '，' + (look.acquired ? '玩家已得' : '玩家未得') + '，没有改动。');
    }
    return look;
  }

  // 易手：折成 item_changes 的一条，设落账开关 _landItemChanges，经落账器调回写里抽出的那段落（写口这条路另走一段）。落了以后读回来写回执
  function runItem(input, kit, how) {
    var L = how.look, str = kit.str, it = L.it;
    var row = { name: str(it.name), owner: L.owner, holder: L.ch ? 'char' : 'place', reason: L.reason };
    if (hasId(kit, it)) row.itemId = it.id;
    if (L.ch && hasId(kit, L.ch)) row.characterId = L.ch.id;
    var landed = kit.applyField('item_changes', JSON.parse(JSON.stringify(row)), { _landItemChanges: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    var b = againOf(kit, it), now = { owner: str(b.owner), acquired: b.acquired === true };
    var flip = now.acquired === L.was.acquired ? '' : '；玩家' + (now.acquired ? '得之' : '失之') + '（记了一条大事记）';
    return { ok: true, changed: true, text: head(kit, b) + '·持有者 ' + L.was.text + ' → ' + kit.itemHolder(b) + flip + '。',
      entry: { item: { id: hasId(kit, b) ? b.id : null, name: str(b.name) }, kind: '易手', row: row,
        from: { owner: L.was.owner, acquired: L.was.acquired }, to: now } };
  }

  Referee.Writes.define({
    name: 'item',
    field: 'item_changes',
    description: '一件物品的事：易手，落到谁手里、落到哪里。item 写哪件（编号或全名）。holder 写落到谁手里（人的编号或全名，side 写哪一方可缺，' +
      '各方的人都认，玩家那一方也照办）；place 写落到哪里（处所、去向，' + PLACE_MAX + ' 字以内，如宗庙、内府、为金所掠；毁了、散失的也照写去向）；两样只写一样。' +
      '物品的持有者只记字：落到人手里记他的名字。玩家已得跟着持有者走：落到玩家所扮的人手里是已得，别的都不是；变了的记一条大事记。' +
      '已殁的人不收（遗物落到谁手里写谁）；名册里有同名的人不落（持有者只记名字，分不清是哪一位）；place 写的是名册里的人的不落（写 holder）。' +
      '已是这个持有者、玩家已得也对得上的没有改动。没编号又有同名的物品分不清，不落。物品册里没有的（新造、新得的）还没有写法。' +
      '回执写持有者原来、现在。落了记在调卷开着的那件下，或 matter 写明的那件。',
    parameters: {
      type: 'object',
      properties: {
        item: { type: 'string', description: '哪件物品：编号或全名' },
        holder: { type: 'string', description: '落到谁手里：人的编号或全名。和 place 只写一样' },
        side: { type: 'string', description: 'holder 那人是哪一方的（势力编号或全名）；可缺，写了只在那一方里认' },
        place: { type: 'string', description: '落到哪里：处所、去向（' + PLACE_MAX + ' 字以内）。和 holder 只写一样' },
        reason: { type: 'string', description: '缘由：怎么到了他手里、到了那里（赏赐、缴获、进献、遗失……）' },
        matter: { type: 'string', description: '记在哪一件下（件号）；不写就记在调卷开着的那件' }
      },
      required: ['item', 'reason'],
      additionalProperties: false
    },
    look: lookItem,
    run: runItem
  });
})(typeof window !== 'undefined' ? window : globalThis);
