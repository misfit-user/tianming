// tm-actor-model.js — 演员调模型：拼他的请求、读他交回的主意（推演两分·演3，tuiyan-liangfen.md 5.5、5.12、5.13）
//
// 一次调用扮一个人的一回。请求里只有他自己的东西，按同志 12-28 定的四层分开写：天下知道的、当地知道的、他亲历的、他心里的。
// 人设只从 TM.Person 取，言行只从 TM.OwnRecord 取，心里的只从 TM.ActorMind 取，手上的权只从 TM.Seat 取，这里只管排次序，不另写一份他。
//
// 交回来是一个「人」块：做（一行一张行动单）、对人、常例，一行写坏只坏一行；收到「人毕」才算交。整块读不出，这回改本地判断，不追问、不重调。
// 别人的交接、常例、扮演想法、心里想，一概不进这个人的请求（smoke-actor-model.js 拿真请求查）。
(function (root) {
  'use strict';
  var TM = root.TM = root.TM || {};
  if (TM.ActorModel) return;

  // 〔初值〕回答留 6000 token（有的接口把思考也算在里头）；名单、军、仓各写几条；天下 6 条、当地 6 条
  var MAX_TOKENS = 6000, FOLK = 26, HERE = 12, STORES = 5, ARMIES = 8, NEWS = 6, SLOW = 1.5;

  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function clip(v, n) { v = str(v).replace(/\s+/g, ' '); return v.length > n ? v.slice(0, n) + '…' : v; }
  function quiet(err, at) { if (TM.errors && TM.errors.captureSilent) TM.errors.captureSilent(err, 'actor-model:' + at); }
  function title(c) { return str(c && (c.officialTitle || c.title)); }
  function label(c) { return c.name + (title(c) ? '（' + clip(title(c), 18) + '）' : ''); }
  function alive(c) { return !!c && c.alive !== false && c.dead !== true; }
  function wan(v) { return v >= 10000 ? Math.round(v / 1000) / 10 + '万' : String(Math.round(v)); }

  // ─── 规矩：对谁都一样，放在最前头，前缀缓存吃得上 ───
  var RULES = [
    '你扮演一个人，替他拿主意。只扮他一个，别的人怎么应、事情成不成，都不归你写。',
    '一、只扮这一回。这回扮完，下回扮他的未必还是你：手上在办的、等着的、提防谁，写进「交接」，下回开头就给那时的他看。你不扮他的时候，私信只替他回几句客套，差事照办或先放几日；批文书、收礼这类要他自己拿主意的，他留了「常例」就照常例，没留就搁着等下回问他。想让那时的应法合他的意思，就留常例、改他对人的看法，或者在「做」里写明几日后去办，每一笔都写缘由。他的性情改不了；官职、钱粮、兵马、人在哪里，只能靠「做」去争，成不成另有人照实判。',
    '二、照他的性子演。他是什么样的人，就怎么办事、怎么说话、怎么取舍。缺陷照演：多疑的会猜忌，急躁的等不及，贪的会伸手，怯的会躲，刚愎的听不进劝，记仇的会报。不替他藏拙，不往贤明里拔高；局面上明明该那样办、他的性子办不出来的，就办不出来。处境变了，底色不变：直臣受了委屈还是直臣，奸猾的得了宠只会装得更像。真被逼到要破性子，可以破，在「扮演想法」里写明为什么。',
    '三、只凭他知道的。下面写了的他才知道，没写的他不知道；可以猜，可以差人打听，不许当成知道了。别人心里怎么想，他看不见；他心里的打算，不说出口别人也不知道：见面时想探的、想瞒的写在 probe、hide 里，不写进当面说的话。',
    '四、一个人只有一个他。「本人言行」里他说过、写过、答应过、收过的，不论当时在什么场合，如今都记得，这回说的做的要对得上。要改口，写得出改口的缘故；有意骗人的，在那一行里加 "lie":{"truth":"实情","to":"瞒着谁","claim":"对外怎么说"}。',
    '五、做得具体：找谁、写什么、办哪件、用多少、几日后。加强戒备、继续观望这种空话不写。没有理由动就不动，「做」空着就是。一回至多六行，要紧的写在前头。只写他打算做、动手做的，不写成已经办成了。下的令、送的礼、见的面，当天只是话说出去了、单子立了，成不成、钱粮动没动，过些日子才见分晓；「本人言行」里写着「还没见分晓」的，不要再办一遍。',
    '六、书信公文写全文，八十到三百字，照他的口气，合双方的名分；用当时公私文书的说法，不写后世的词。',
    '七、奏疏一疏一事：为什么事上，情形、数目、前例怎样，末了请上头怎么办。专管进言的直说，管钱粮的列数目，带兵的说军情地势，近臣说得婉转；文采深浅、引不引经典，照他的学识和性子。上一疏被驳了，要么引着驳他的话再争，要么换个说法，要么不提了，看他是什么人。'
  ].join('\n');
  var SHAPE = [
    '交回的格式（照抄标记，标记之外不写别的话）：',
    '<<<人 名字',
    '扮演想法：你怎么看他眼下的处境；照他哪样性子、哪个毛病这样取舍；往后想把他往哪里带。二百字内。必写',
    '心里想：他本人的念头，一两句。必写',
    '做：',
    '{"kind":"书","to":["某人"],"text":"信的全文"}',
    '对人：',
    '{"who":"某人","dir":-1,"deg":"轻","why":"他拿这件事来难我"}',
    '常例：',
    '{"on":"信","from":"某人","do":"不回","days":30,"why":"这件事没定以前不搭理他"}',
    '记：这回的事记一句。必写',
    '交接：手上在办什么、打算怎么办、在等什么、提防谁。四百字内。必写',
    '人毕>>>',
    '「做」「对人」「常例」一行一条，各是一个完整的 JSON，没有就空着。对人：dir 写 1 是看好了、-1 是看坏了，deg 写轻、中、重、极，至多五人。',
    '常例：on 写信、交办、详文、馈赠、来见；信的 do 只有客套、不回、转托，交办只有照办、打折扣、拖，详文只有准、驳、转呈、压下，馈赠只有收、不收，来见只有不见；from 写人名或衙门，不写就是谁来都这样；do 写「撤」是撤掉上回留的。对人和常例不写 why 的不算。'
  ].join('\n');

  function routeDays(memo, from, to) {
    var k = from + '>' + to;
    if (!from || !to || from === to || typeof root.calcLetterDays !== 'function') return 0;
    if (memo[k] == null) { try { memo[k] = root._isSameLocation && root._isSameLocation(from, to) ? 0 : root.calcLetterDays(from, to, 'normal'); } catch (err) { quiet(err, 'route'); memo[k] = 5; } }
    return memo[k];
  }

  // ─── 他听说的：天下、当地两层。消息册（消1）装上以后由它登记读法（hearFrom），这里是没装上时的底子 ───
  var _news = null;
  /** fn(人, {world, day, limit}) → {world:[{text}], local:[{text}]}，就是所知的读法 */
  function hearFrom(fn) { _news = typeof fn === 'function' ? fn : null; }
  function heard(G, ch, today) {
    var book = null, memo = {}, realm = [], local = [], at = str(ch.location), me = TM.Player && TM.Player.getCharacter ? TM.Player.getCharacter(G) : null, court = str(G._capital || (me && me.location)), home = me && str(me.faction) === str(ch.faction);
    // 明发的令：照驿路到，外邦听到的更迟。只发给某一人的信不在这里
    arr(G.acts && G.acts.rows).forEach(function (r) {
      if (!r || !r.receipt || !r.receipt.ok || r.secret) return;
      if (r.kind === '文' && r.sub === '诏令' && r.args && r.args.carries) { if (today >= r.day + routeDays(memo, r.at || court, at) * (home ? 1 : SLOW)) realm.push('第' + Math.round(r.day) + '日，' + (home ? '' : str(me && me.faction)) + '颁令：' + clip(r.text, 160)); return; }
      if (r.who.id === str(ch.id)) return;
      arr(r.receipt.news).forEach(function (n) {
        var far = routeDays(memo, n.place || r.at, at);
        if (n.text && today >= (n.day || r.day) + far * SLOW && (far <= 3 || n.size !== '小')) local.push('第' + Math.round(n.day || r.day) + '日，' + n.text);
      });
    });
    var last = arr(G.shijiHistory).slice(-1)[0], since = Number(G.clock && G.clock.lastInferenceDay) || 0;
    if (last && str(last.shizhengji) && today >= since + routeDays(memo, court, at) * (home ? 1 : SLOW)) realm.unshift('近来的大事：' + clip(last.shizhengji, 700));
    // 他脚下这块地的境况：水旱、兵荒这些，当地人都看得见
    try {
      var div = TM.FieldPipes && TM.FieldPipes.resolveDivision(G, str(ch.regionId) || at).div;
      arr(div && div.statusEffects).slice(-4).forEach(function (s) { if (s && str(s.name)) local.push(str(div.name) + '：' + s.name + (str(s.desc) ? '，' + clip(s.desc, 60) : '')); });
    } catch (err) { quiet(err, 'region'); }
    try { book = _news && _news(ch, { world: G, day: today, limit: NEWS, includeLegacyPublic: false }); } catch (err) { quiet(err, 'knowing'); }
    function join(mine, theirs) { var told = arr(theirs).map(function (n) { return str(n && n.text); }).filter(Boolean); return told.concat(mine.filter(function (t) { return !told.some(function (x) { return t.indexOf(x) >= 0; }); })); }
    return { realm: join(realm.slice(-NEWS), book && book.world), local: join(local.slice(-NEWS), book && book.local) };
  }

  // ─── 他手上有什么、眼前有谁 ───
  // 一处库里还有多少：账上没记的那一样不写，不拿 0 充数
  function stock(G, fac, code) {
    var B = TM.FactionBooks, v = B && B.account(G, { id: fac }, code);
    if (!v || !v.ok) return '';
    return [['粮 ', 'grain', ' 石'], ['银钱 ', 'money', ''], ['布 ', 'cloth', ' 匹']].map(function (x) { var s = B.statement(G, { id: v.faction }, v.target, x[1]); return s.ok ? x[0] + wan(Number(s.stock) || 0) + x[2] : ''; }).filter(Boolean).join('、');
  }
  // 他开得了的库，存得多的在前；都空着也写一处，免得他以为有
  function stores(G, seat) {
    var hold = function (d) { var t = d.publicTreasury || {}; return ['grain', 'money', 'cloth'].reduce(function (n, k) { return n + (Number(t[k] && t[k].stock != null ? t[k].stock : t[k]) || 0); }, 0); };
    var all = seat && seat.faction ? TM.ActKinds.storesOf(G, seat).map(function (d) { return { d: d, n: hold(d) }; }) : [], full = all.filter(function (x) { return x.n > 0; }).sort(function (a, b) { return b.n - a.n; });
    return (full.length ? full.slice(0, STORES) : all.slice(0, 1)).map(function (x) {
      try { var left = stock(G, seat.faction.id, 'province:' + x.d.id); return left && { id: str(x.d.id), text: x.d.name + '的库（编号 ' + x.d.id + '）：' + left }; } catch (err) { quiet(err, 'store'); return null; }
    }).filter(Boolean);
  }
  // 他这一方和各方的亲疏，做主的人才用得上；两头各记一条的算一条，平平淡淡的不列
  function ties(G, fac) {
    var seen = {};
    return arr(G.factionRelations).map(function (r) {
      var out = r && (r.fromId === fac.id || r.from === fac.name), back = r && (r.toId === fac.id || r.to === fac.name), v = Number(r && r.value) || 0;
      return out || back ? { to: str(out ? r.to : r.from), v: v, say: /[A-Za-z]{4}|补丁/.test(str(r.desc)) || !str(r.desc) ? (v > 0 ? '交好' : '不和') : clip(r.desc, 30) } : null;
    }).filter(function (r) { return r && r.to && Math.abs(r.v) >= 30; }).sort(function (a, b) { return Math.abs(b.v) - Math.abs(a.v); })
      .filter(function (r) { var had = seen[r.to]; seen[r.to] = 1; return !had; }).slice(0, 6).map(function (r) { return '对' + r.to + '：' + r.say; }).join('；');
  }
  function armiesOf(G, ch, seat) {
    var mine = {}, lead = seat && seat.ruler;
    arr(seat && seat.charges && seat.charges.armies).forEach(function (a) { mine[str(a.id)] = 1; mine[str(a.name)] = 1; });
    return arr(G.armies).filter(function (a) {
      return a && !a.destroyed && !a.disbanded && (mine[str(a.id)] || mine[str(a.name)] || str(a.commander) === ch.name || (lead && (str(a.factionId) === str(ch.factionId) && str(ch.factionId) || str(a.faction) === str(ch.faction))));
    }).slice(0, ARMIES).map(function (a) {
      var n = Number(a.soldiers != null ? a.soldiers : a.size) || 0;
      return { id: str(a.id || a.name), text: a.name + '（编号 ' + str(a.id || a.name) + '）：' + wan(n) + '人' + (n >= 10000 ? '（整数 ' + n + '）' : '') + (a.commander ? '，' + a.commander + '统带' : '') + (a.location || a.garrison ? '，在' + str(a.location || a.garrison) : '') + (a.morale != null ? '，士气 ' + Math.round(a.morale) : '') };
    });
  }
  function hands(G, ch, seat, got) {
    var out = [], c = (seat && seat.charges) || {}, pw = ch.resources && ch.resources.privateWealth, fac = arr(G.facs).filter(function (f) { return f && ((ch.factionId && str(f.id) === str(ch.factionId)) || str(f.name) === str(ch.faction)); })[0];
    out.push('人在' + (str(ch.location) || '不明') + (str(ch._travelTo) ? '，正往' + ch._travelTo + '去' : '') + '。');
    arr(seat && seat.offices).slice(0, 3).forEach(function (o) { out.push('职位：' + [str(o.dept), str(o.title)].filter(Boolean).join('·') + (o.rank ? '，' + o.rank : '')); });
    if (!arr(seat && seat.offices).length) out.push(title(ch) ? '名目上是' + title(ch) + '，手上没有实在的衙门。' : '没有官职。');
    if (arr(seat && seat.accountability && seat.accountability.superiors).length) out.push('上头是：' + arr(seat.accountability.superiors).slice(0, 4).map(function (s) { return s.name + (s.title ? '（' + clip(s.title, 14) + '）' : ''); }).join('、'));
    if (arr(c.subordinates).length) out.push('手下：' + c.subordinates.slice(0, 10).map(function (s) { return s.name + (s.title ? '（' + clip(s.title, 14) + '）' : ''); }).join('、'));
    got.stores.forEach(function (s) { out.push(s.text); });
    got.armies.forEach(function (a) { out.push(a.text); });
    if (seat && seat.ruler && fac) {
      var kept = stock(G, str(fac.id), 'guoku'), near = ties(G, fac);
      out.push(fac.name + '归他做主' + (fac.strength != null ? '，国力 ' + fac.strength : '') + (kept ? '，公库里 ' + kept : '') + (str(fac.goal || fac.strategy) ? '；所图：' + clip(fac.goal || fac.strategy, 80) : ''));
      if (near) out.push('和各方：' + near);
    }
    if (pw) out.push('私产：钱 ' + wan(Number(pw.money) || 0) + (pw.grain ? '、粮 ' + wan(pw.grain) : ''));
    var shut = Object.keys((seat && seat.channels) || {}).map(function (k) { return seat.channels[k]; }).filter(function (x) { return x && !x.open && x.reason; }).map(function (x) { return x.reason; });
    if (shut.length) out.push('眼下的难处：' + shut.filter(function (x, i, all) { return all.indexOf(x) === i; }).join('；'));
    return out;
  }
  // 他找得到的人：眼前的、打过交道的、上下级、同党、各方之主。名单给全，免得他写出名册里没有的人
  function folk(G, ch, seat, f) {
    var want = {}, here = [], out = [], same = root._isSameLocation, D = TM.NPC && TM.NPC.DailyActivities;
    function add(id, n) { if (str(id)) want[str(id)] = Math.max(want[str(id)] || 0, n); }
    f.items.forEach(function (x) { add(x.from && x.from.id, 9); });
    arr(seat && seat.accountability && seat.accountability.superiors).concat(arr(seat && seat.charges && seat.charges.subordinates)).forEach(function (s) { add(s.id, 6); });
    TM.OwnRecord.of(G, ch).slice(-30).forEach(function (e) { e.knowers.forEach(function (k) { add(k.id, 5); }); });
    arr(ch._eventOpinions).forEach(function (o) { add(o.fromId, 4); });
    // 各方之主：只有和他这一方有过往来的他才知道是谁
    var mine = str(ch.faction), known = {};
    arr(G.factionRelations).forEach(function (r) { if (r && r.from === mine) known[r.to] = 1; else if (r && r.to === mine) known[r.from] = 1; });
    arr(G.facs).forEach(function (x) { if (x && (x.name === mine || known[x.name])) add(x.leaderId || x.leaderCharacterId, seat && seat.ruler ? 5 : 1); });
    var names = Object.create(null);
    arr(G.chars).forEach(function (c) { if (c) names[c.name] = (names[c.name] || 0) + 1; });
    arr(G.chars).filter(function (c) { return alive(c) && c !== ch && names[c.name] === 1; }).forEach(function (c) {
      var near = !c._travelTo && !ch._travelTo && str(c.location) && (same ? same(c.location, ch.location) : c.location === ch.location), n = want[str(c.id)] || 0;
      if (near && (c.faction === ch.faction || n)) here.push({ c: c, n: n + (title(c) ? 1 : 0) });
      if (str(ch.party) && c.party === ch.party) n += 2;
      if (ch.family && c.family === ch.family && c.faction === ch.faction) n += 3;
      if (n) out.push({ c: c, n: n });
    });
    function top(list, k) { return list.sort(function (a, b) { return b.n - a.n || (str(a.c.id) < str(b.c.id) ? -1 : 1); }).slice(0, k).map(function (x) { return x.c; }); }
    here = top(here, HERE);
    return {
      here: here.map(function (c) { return label(c); }),
      far: top(out.filter(function (x) { return here.indexOf(x.c) < 0; }), FOLK).map(function (c) { var r = D && D.relation ? Math.round(D.relation(ch, c, G)) : 0; return label(c) + (c.location ? '在' + clip(c.location, 10) : '') + (Math.abs(r) >= 15 ? (r > 0 ? '，交情好' : '，有过节') : ''); })
    };
  }
  /** 他眼下能做的几种，各要填哪几格。做不了的不写；写了做不成的，回执里照样会说缺什么 */
  function able(seat, got, f) {
    var ch = (seat && seat.channels) || {}, open = function (k) { return !ch[k] || ch[k].open; }, has = function (k) { return f.items.some(function (x) { return x.kind === k; }); }, out = [];
    if (open('shu')) out.push('{"kind":"书","to":["人名"],"text":"全文"} 私信，按路程走', '{"kind":"文","sub":"呈文、咨文、札付之类","title":"题目","to":["人名"],"text":"全文"} 公文');
    if (open('shu') && f.court) out.push('{"kind":"文","sub":"政务、军务、民生、经济、人事、弹劾、乞休、密奏之一","title":"题目","to":["' + f.court + '"],"text":"全文，' + f.length + '字"} 上奏疏；密奏别人看不到');
    if (has('拟议')) out.push('{"kind":"文","sub":"拟议","on":"件1","text":"一句，照你的意思说该怎么批"} 给递到御前的奏疏拟怎么批，附在上头；一道一行，不想说话的不拟');
    out.push('{"kind":"文","sub":"告示","title":"题目","to":[{"type":"place","name":"贴在哪里"}],"text":"全文"} 贴给众人看，信不信另判');
    if (f.items.some(function (x) { return x.kind === '详文'; })) out.push('{"kind":"批","on":"件1","verdict":"准、驳、转呈、压下之一","text":"批语","after":10} 批下头递上来的文书；转呈的加 "to":["人名"]，压下的用 after 写几日后再议');
    if (has('来见')) out.push('{"kind":"见","sub":"应见","cause":"件1","text":"当面答他的话，写全","probe":"想探他什么，可不写","hide":"瞒着他什么，可不写"} 见门上那位；不想见的 sub 写「不见」，text 写托辞，那他要说的话你就当没听见');
    if (open('jian')) out.push('{"kind":"见","to":["同在一地的人"],"text":"见了面要说的话，写全","probe":"想探他什么，可不写","hide":"瞒着他什么，可不写"} 登门去见，见不见由他；要当面把事情说定的走这一种');
    if (open('xing')) out.push('{"kind":"行","to":[{"type":"place","name":"去哪里"}],"text":"为什么去"} 动身，按日走');
    if (got.stores.length) out.push('{"kind":"动","sub":"开仓","args":{"store":"库的编号"},"to":[{"type":"region","name":"赈哪里"}],"amounts":{"grain":3000},"text":"缘由"} 下令从自己管的库里发粮（grain）、银钱（money）、布（cloth）；暗中少发的加 "real":{"grain":2000}');
    if (got.armies.length) out.push('{"kind":"动","sub":"发兵","args":{"army":"军的编号"},"to":[{"type":"place","name":"开往哪里"}],"amounts":{"soldiers":整支的人数},"text":"缘由"} 只能整支开拔，打成怎样另判');
    out.push('{"kind":"动","sub":"gift_present","to":["同在一地的人"],"amounts":{"money":100},"text":"附言"} 送礼，对方收不收由他');
    if (has('馈赠')) out.push('{"kind":"动","sub":"签收","cause":"件1","to":["送礼的人"]} 收下；不收的 sub 写「拒收」');
    out.push('{"kind":"作","title":"题目","text":"诗文全文","to":["赠给谁，可不写"],"thorn":"讥刺谁，可不写"} 诗文题记',
      '{"kind":"自由","title":"几个字","text":"要办什么：找谁办、用多少、在哪里、图什么","agent":"差谁去，可不写"} 上面填不进的都写这一种：荐人、练兵、修城、查案、结交、拆台、议和、整顿部众……成不成另判');
    return out.concat('任一行可加："after":几日后才去办；"secret":true 暗中办，有没有人察觉另判；"with":["同谋的人"]；"cause":"件1" 是为手上哪一件办的。');
  }

  // ─── 拼 ───
  function itemText(x, i, today) {
    var who = x.from && x.from.name ? '，' + x.from.name + (x.from.office ? '（' + clip(x.from.office, 18) + '）' : '') + '给你的' : '';
    return '件' + (i + 1) + '（' + x.kind + who + (x.again ? '，先前想过一回，又有新的来' : '') + (x.waited && today - x.day >= 1 ? '，' + Math.round(today - x.day) + '日前的事' : '') + '）' + x.title + '：\n' + str(x.text);
  }
  function request(G, ch, f) {
    var P = root.P || {}, today = TM.ActorMind.today(G), p = TM.ActorMind.peek(G, ch) || {}, seat = null, list = [], topic = f.items.map(function (x) { return x.title + ' ' + clip(x.text, 80); }).join(' ');
    function part(head, body) { body = Array.isArray(body) ? body.filter(Boolean).map(function (x) { return '· ' + x; }).join('\n') : str(body); if (body) list.push('【' + head + '】\n' + body); }
    try { seat = TM.Seat && TM.Seat.of(str(ch.id), G); } catch (err) { quiet(err, 'seat'); }
    var court = TM.ActorInbox.court(G), size = typeof root._getCharRange === 'function' ? root._getCharRange('memNormal') : null;
    f.court = court && court !== ch && str(court.factionId || court.faction) === str(court.factionId ? ch.factionId : ch.faction) ? court.name : '';   // 本朝臣子才上奏疏
    f.length = size ? size[0] + '到' + size[1] : '二百到三百五十';
    var got = { stores: stores(G, seat), armies: armiesOf(G, ch, seat) }, news = heard(G, ch, today), who = folk(G, ch, seat, f), rule = TM.ActorMind.standingText(p, today);
    // 上回的交接紧跟规矩，先于别的；头一回扮他就没有
    if (p.handoff) part('上回留给你的交接（' + (p.handoff.by === '附身' ? '那些日子是他亲自办的，照他办过的事记下' : '你上回扮他时写的') + '，' + ago(today - p.handoff.day) + '）', p.handoff.text);
    if (p.thought) part('上回扮他时的想法', p.thought.text);
    part('他留着的常例', rule);
    var last = arr(G.actors && G.actors.log).filter(function (r) { return r.who === str(ch.id) && !r.passed; }).slice(-1)[0];
    part('上回没办成的', arr(last && last.rows).filter(function (r) { return !r.ok; }).map(function (r) { return r.part + '第' + (r.line + 1) + '行：' + r.why; }));
    list.push('【他是谁】以下都是他本人的底子和他自己的记忆。\n' + TM.Person.brief(ch, { occasion: 'actor', detail: 'full', topic: topic, skipRecord: ['handoff:' + str(ch.id)].concat(f.items.map(function (x) { return x.ref; })) }));
    part('手上有什么', hands(G, ch, seat, got));
    part('天下都知道的（传到他那里的）', news.realm);
    part('当地都知道的', news.local);
    part('同在一地、见得着的人', who.here.join('、'));
    part('他找得到的人（写信、托事只找这些和上面那些人，别的名字不要写）', who.far.join('、'));
    part('这回到他手里的', f.items.map(function (x, i) { return itemText(x, i, today); }).join('\n\n'));
    if (f.items.some(function (x) { return x.want; })) part('这回要交的', '「做」里要有' + f.items.map(function (x) { return x.want; }).filter(Boolean).join('、') + '。');
    part('他能做的（照抄格式，把字换成他的）', able(seat, got, f));
    part('今天', dateText(G, today) + '。现在就照上面的规矩，扮' + ch.name + '，交回 <<<人 ' + ch.name + ' 到 人毕>>> 这一整块。' + (arr(p.lost).length ? '上回漏了' + p.lost.join('、') + '，这回别漏。' : ''));
    var time = typeof root._buildTemporalConstraint === 'function' && root.GM === G ? root._buildTemporalConstraint(ch, { clauseOnly: true }) : '';
    return { system: RULES + '\n\n' + SHAPE + (time ? '\n' + time : ''), user: list.join('\n\n'), tier: typeof root._useSecondaryTier === 'function' && root._useSecondaryTier() ? 'secondary' : undefined, temperature: P.ai && typeof P.ai.temp === 'number' ? P.ai.temp : 0.8 };
  }
  function ago(n) { n = Math.max(0, Math.round(n)); return n ? n + '日前' : '就在今日'; }
  // 节首那天的历日，加上钟又走了几日；别处写的「第几日」都从开局数
  function dateText(G, today) {
    var head = typeof root.getTSText === 'function' ? root.getTSText(G.turn || 1) : '', from = TM.SimTime ? Math.floor(TM.SimTime.dayAtTurn(G, G.turn || 1)) : 0, gone = Math.floor(today) - from;
    return head + (gone > 0 ? '又过了' + gone + '日' : '') + '（开局以来第' + Math.floor(today) + '日）';
  }

  // ─── 读 ───
  var HEADS = { 扮演想法: 'thought', 心里想: 'inner', 做: 'acts', 对人: 'toward', 常例: 'standing', 记: 'note', 交接: 'handoff' }, LISTS = { acts: 1, toward: 1, standing: 1 };
  function one(text) {
    try { return JSON.parse(text); } catch (_) { /* 下面再试一回宽松的 */ }
    try { var v = typeof root.robustParseJSON === 'function' ? root.robustParseJSON(text) : null; return v && typeof v === 'object' ? v : null; } catch (_) { return null; }
  }
  // 一行一条；写散在几行里的，拼到读得出为止；读不出的只坏它自己
  function lines(body) {
    var out = [], buf = '';
    function flush() { if (buf) out.push({ bad: '这一行不是完整的 JSON：' + clip(buf, 60) }); buf = ''; }
    body.split('\n').forEach(function (raw) {
      var s = raw.replace(/^\s*(?:[-·*]|\d+[.、])\s*(?=[{[])/, '').trim(), v;
      if (!s || (!buf && /^(?:无|没有|空|暂无|（无）|\(无\))[。.]?$/.test(s)) || /^```/.test(s)) return;
      if (buf && s.charAt(0) === '{') { v = tight(buf + s); if (!v) flush(); }
      buf += s;
      v = tight(buf);
      if (v) { out = out.concat(v); buf = ''; } else if (buf.charAt(0) !== '{' && buf.charAt(0) !== '[') flush();
    });
    if (buf) { var last = one(buf); if (last && !Array.isArray(last)) { out.push(last); buf = ''; } }
    flush();
    return out.map(function (x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : { bad: '这一行认不得' }; });
  }
  function tight(s) { try { var v = JSON.parse(s.replace(/,\s*$/, '')); return Array.isArray(v) ? v : v && typeof v === 'object' ? [v] : null; } catch (_) { return null; } }

  /** 把回答读成一份主意；name 是该扮的那个人 */
  function parse(text, name) {
    var t = str(text).replace(/\r/g, ''), all = [], re = /<<<\s*人\s*([^\n]*)\n([\s\S]*?)\n?\s*人毕\s*>>>/g, m;
    while ((m = re.exec(t))) all.push({ name: str(m[1]).replace(/[（(].*$/, ''), body: m[2] });
    if (!all.length) return { ok: false, why: /<<<\s*人/.test(t) ? '没写完（没有「人毕」）' : '没有照格式交回' };
    var mine = all.filter(function (x) { return x.name === name; })[0];
    if (!mine) return { ok: false, why: '扮成了别人：' + clip(all[0].name, 12) };
    var out = { ok: true, acts: [], toward: [], standing: [], note: '', inner: '', handoff: '', thought: '' }, key = '', bag = {};
    mine.body.split('\n').forEach(function (raw) {
      var h = /^\s*(?:\*\*|【)?(扮演想法|心里想|做|对人|常例|记|交接)(?:\*\*|】)?\s*[：:]\s*(?:\*\*)?(.*)$/.exec(raw);
      if (h && !(LISTS[key] && /^\s*\{/.test(raw))) { key = HEADS[h[1]]; bag[key] = (bag[key] ? bag[key] + '\n' : '') + h[2]; } else if (key) bag[key] += '\n' + raw;
    });
    Object.keys(bag).forEach(function (k) { out[k] = LISTS[k] ? lines(bag[k]) : str(bag[k]); });
    return out;
  }
  // 往哪去、贴在哪、赈哪里写成字串的，补成地方；写给人的还是人名
  function places(line) {
    var place = line.kind === '行' || (line.kind === '文' && line.sub === '告示') || (line.kind === '动' && /^(开仓|发兵)$/.test(line.sub));
    if (place && line.to != null) line.to = [].concat(line.to).map(function (t) { return typeof t === 'string' ? { type: 'place', name: t } : t; });
    return line;
  }

  /** 扮一回：拼、调、读。读不出就说为什么，由内核改本地判断 */
  async function think(G, ch, f, opts) {
    var req = request(G, ch, f), call = (opts && opts.call) || root.callAIConversation, r, reply;
    if (typeof call !== 'function') return { ok: false, why: '多轮调法没装上' };
    r = await call({ system: req.system, tools: [], messages: [{ role: 'user', text: req.user }], transport: 'native' }, { id: 'actor:' + f.id, acrossTurns: true, maxTokens: MAX_TOKENS, temperature: req.temperature, tier: req.tier, priority: 'normal' });
    if (typeof r === 'string') r = { ok: true, text: r };
    // 收到「人毕」就算交了：后头多说几句、说到一半被截断，都不碍
    reply = parse(r && r.text, ch.name);
    if (!r || (!r.ok && !reply.ok)) reply.why = str(r && r.error && (r.error.message || r.error.code)) || '没有回音';
    reply.raw = str(r && r.text);
    reply.think = str(r && r.thinking);
    arr(reply.acts).forEach(places);
    return reply;
  }
  TM.Actors.setThinker(think);

  TM.ActorModel = { lines: lines, RULES: RULES, SHAPE: SHAPE, request: request, heard: heard, hearFrom: hearFrom, parse: parse, think: think };
})(typeof window !== 'undefined' ? window : globalThis);
