// 各方账本的只读投影。操控者 ≠ 旧式全局库、官树的主人 ≠ 这次要查的势力。
// 不调用建账、对账、迁移、授权或原生账户 balance getter；结果不持有世界对象。
(function (global) {
  'use strict';
  const TM = global.TM = global.TM || {};
  const resources = ['money', 'grain', 'cloth'];
  const rows = x => Array.isArray(x) ? x : [];
  const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const text = v => typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
  const finite = n => Number.isFinite(n) ? n : null;
  const fail = (code, reason) => ({ ok:false, code, reason });
  const native = g => g && g.startContext && g.startContext.schemaVersion === 'tm-start-context/1';
  const config = (g, cfg) => cfg || (g === global.GM && global.P) || {};
  function identify(g, ref) {
    const object = ref && typeof ref === 'object';
    const pinned = object && (own(ref, 'id') || own(ref, 'factionId'));
    const id = text(object ? (own(ref, 'id') ? ref.id : ref.factionId) : ref);
    const name = text(object ? ref.name : ref);
    const facs = rows(g && g.facs).filter(Boolean);
    let matches = id ? facs.filter(f => text(f.id) === id) : [];
    if (!matches.length && !pinned && name) matches = facs.filter(f => f.name === name);
    if (!matches.length) return fail('unknown-faction', '未找到势力：' + (id || name || '未指定'));
    if (matches.length !== 1) return fail('ambiguous-faction', '势力有重名或重号：' + (id || name));
    const f = matches[0], key = text(f.id);
    if (!key) return fail('missing-faction-id', '势力缺少稳定编号：' + f.name);
    if (facs.some(x => x !== f && text(x.id) === key)) return fail('ambiguous-faction', '势力重号：' + key);
    if (pinned && ((name && f.name !== name) || (own(ref, 'factionId') && text(ref.factionId) !== key))) {
      return fail('faction-conflict', '势力编号与所给目标不符：' + key);
    }
    return { ok:true, faction:key, name:text(f.name) || key };
  }
  function resolve(g, ref, cfg) {
    const r = identify(g, ref);
    return r.ok ? { ...r, isPlayer:playerFactionId(g, cfg) === r.faction } : r;
  }
  function playerFactionId(g, cfg) {
    if (!g) return null;
    const f = global._tmPlayerFaction(g, config(g, cfg));
    return f && identify(g, { id:f.id }).ok ? text(f.id) : null;
  }
  function definitions(g) {
    const sc = g.scenario || g.scriptData || {};
    const cfg = g.publicTreasuryConfig || sc.publicTreasuryConfig;
    return cfg && cfg.schema === 'tm-public-treasury/2' ? rows(cfg.accounts) : [];
  }
  // 只认可证实的开局归属。附身时 playerInfo 已是新角色；不据此认领旧库。
  function storageOwner(g, cfg) {
    const absent = fail('owner-unknown', '全局库和官树没有可核对的开局归属');
    if (!g) return absent;
    if (native(g)) {
      const r = identify(g, { id:g.startContext.playerFactionId });
      return r.ok ? r : absent;
    }
    const evidence = [];
    function add(info) {
      if (!info) return;
      if (text(info.factionId)) evidence.push({ id:info.factionId });
      else if (text(info.factionName)) evidence.push({ name:info.factionName });
    }
    add(g.adminHierarchy && g.adminHierarchy.player);
    rows(g.facs).forEach(f => { if (f && f.isPlayer) evidence.push({ id:f.id }); });
    definitions(g).forEach(a => {
      if (a && a.kind !== 'pool' && a.source && ['guoku', 'neitang'].includes(a.source.kind)) add(a);
    });
    add(g._possessMeta && g._possessMeta.origPlayerInfo);
    if (!evidence.length) {
      const sc = g.scenario || g.scriptData;
      add(sc && sc.playerInfo);
      if (!evidence.length) add(config(g, cfg).playerInfo);
    }
    if (!evidence.length) return absent;
    const owners = evidence.map(ref => identify(g, ref));
    if (owners.some(r => !r.ok || r.faction !== owners[0].faction)) {
      return fail('owner-conflict', '全局库和官树的开局归属不明或相互冲突');
    }
    return owners[0];
  }

  // 下一级的区划。剧本里同一批府县有时另抄一份名录（有了 children，还有只写名字的 prefectures）：名录只在没有正册时才当区划
  function below(n) {
    const at = keys => [...new Set(keys.flatMap(k => rows(n[k])).filter(ch => ch && typeof ch === 'object'))];
    const main = at(['divisions','children','subs','subRegions']);
    return main.length ? main : at(['prefectures','counties','districts']);
  }
  function leaves(n) { const kids = below(n); return kids.length ? kids.flatMap(leaves) : [n]; }
  // 实控地图格优先于旧属地目录。分区地图一格可含多本地方账；只认账的编号或全名，不能把整格当一本。
  // 库在最底下那一层；道、省一级没有自己的库，它的数是下属归本方的各处加起来（parts），要动就动到各处。
  function local(g, ref, id, anchor) {
    const roots = g.adminHierarchy || {}, matches = [], seen = new Set();
    function visit(n, root) {
      if (!n || seen.has(n)) return;
      seen.add(n);
      if (text(n.id) === ref || n.name === ref) matches.push({ n, root });
      below(n).forEach(ch => visit(ch, root));
    }
    if (!ref) return fail('unknown-region', '未指定地方库');
    if (Array.isArray(roots)) roots.forEach(n => visit(n, null));
    else Object.keys(roots).forEach(key => {
      const v = roots[key];
      const root = v && v.factionId ? { id:v.factionId } :
        key === 'player' ? (anchor.ok ? { id:anchor.faction } : null) : { id:key };
      if (Array.isArray(v)) v.forEach(n => visit(n, root));
      else if (v && Array.isArray(v.divisions)) v.divisions.forEach(n => visit(n, root));
      else visit(v, root);
    });
    const exact = matches.filter(m => text(m.n.id) === ref);
    const found = exact.length ? exact : matches;
    if (!found.length) return fail('unknown-region', '没有这处地方库：' + ref);
    if (found.length !== 1) return fail('ambiguous-region', '地名或编号不唯一：' + ref);
    const { n, root } = found[0], regionId = text(n.id);
    if (!regionId) return fail('missing-region-id', '地方库缺少稳定编号：' + ref);
    if (!below(n).length) return store(g, n, root, id);
    const parts = leaves(n).filter(ch => text(ch.id)).map(ch => store(g, ch, root, id)).filter(p => p.ok);
    if (!parts.length) return fail('wrong-region-owner', '地方库不归该势力：' + ref);
    const raw = {};
    for (const k of resources) {
      const boxes = parts.map(p => p.raw && (p.source === 'region.fiscal' ? p.raw.ledgers : p.raw)[k]).filter(b => b && Number.isFinite(b.stock));
      if (!boxes.length) continue;
      raw[k] = {};
      for (const key of ['stock','thisTurnIn','thisTurnOut','deficit','available']) {
        if (boxes.some(b => Number.isFinite(b[key]))) raw[k][key] = boxes.reduce((sum, b) => sum + (Number.isFinite(b[key]) ? b[key] : 0), 0);
      }
    }
    return { ok:true, raw, regionId, label:n.name || regionId, source:'region.sum', parts:parts.map(p => ({ target:'province:' + p.regionId, label:p.label })) };
  }
  function store(g, n, root, id) {
    const regionId = text(n.id), ref = n.name || regionId, map = g.mapData || g.map || {};
    const cells = rows(map.regions).filter(r => {
      if (!r) return false;
      const binding = r.adminBinding && typeof r.adminBinding === 'object'
        ? r.adminBinding.id || r.adminBinding.divisionId : r.adminBinding;
      return [r.id, r.mapRegionId, binding].concat(rows(r.accountingLeafIds)).some(k =>
        text(k) && (text(k) === regionId || text(k) === text(n.mapRegionId)));
    });
    const ownerOf = v => own(v, 'currentOwner') ? v.currentOwner : v.owner || (v.factionId ? { id:v.factionId } : v.sovereignFactionId);
    let refs = cells.map(ownerOf);
    if (!refs.length && (own(n, 'currentOwner') || n.owner || n.factionId)) refs = [ownerOf(n)];
    if (!refs.length) refs = definitions(g).filter(a => a && a.source && a.source.kind === 'region' &&
      text(a.source.id) === regionId && a.factionId).map(a => ({ id:a.factionId }));
    if (!refs.length) refs = [root];
    const owners = refs.map(r => identify(g, r));
    if (owners.some(r => !r.ok || r.faction !== owners[0].faction)) {
      return fail('region-owner-unknown', '无法确认地方库的现属势力：' + ref);
    }
    if (owners[0].faction !== id) return fail('wrong-region-owner', '地方库不归该势力：' + ref);
    const mirror = !n.publicTreasury && n.fiscal && n.fiscal.ledgers;
    return { ok:true, raw:mirror ? n.fiscal : n.publicTreasury, regionId, label:n.name || regionId,
      source:mirror ? 'region.fiscal' : 'region.publicTreasury' };
  }

  // 将库存、实收实付与预算分开。无流水记 null；NPC 旧月账是应收应支，不充当实付。
  function project(raw, source, configured) {
    const localBox = source === 'region.publicTreasury' || source === 'region.sum';
    const ledgers = localBox ? raw : raw.ledgers;
    const book = {}, period = raw.accounting || raw.period;
    if (period) book.period = { turn:finite(period.turn), turnKey:text(period.turnKey), days:finite(period.days) };
    for (const k of resources) {
      if (configured && !configured.some(a => a.resource === k)) continue;
      const box = ledgers && ledgers[k];
      if (localBox || own(raw, 'ledgers') || configured) {
        if (!box || typeof box !== 'object') continue;
        const b = {};
        for (const key of ['stock','thisTurnIn','thisTurnOut','deficit','available']) b[key] = finite(box[key]);
        for (const key of ['sources','sinks']) {
          if (box[key] && typeof box[key] === 'object') {
            b[key] = Object.fromEntries(Object.keys(box[key]).map(tag => [tag, finite(box[key][tag])]));
          }
        }
        if (localBox) book[k] = b;
        else (book.ledgers || (book.ledgers = {}))[k] = b;
      } else {
        const v = k === 'money' && !own(raw, k) ? raw.balance : raw[k];
        if (Number.isFinite(v)) book[k] = v;
      }
    }
    return book;
  }
  function account(g, ref, code, cfg) {
    const r = identify(g, ref);
    if (!r.ok) return r;
    const side = rows(g.facs).find(f => f && text(f.id) === r.faction);
    const anchor = storageOwner(g, cfg), target = text(code);
    let raw, source, configured, regionId, label, parts;
    if (target.startsWith('province:')) {
      const region = local(g, target.slice(9).trim(), r.faction, anchor);
      if (!region.ok) return region;
      ({ raw, source, regionId, label, parts } = region);
    } else if (target === 'guoku' || target === 'neitang') {
      const inner = target === 'neitang';
      label = inner ? '私库' : '公库';
      if (!anchor.ok && (native(g) || own(g, target))) return anchor;
      if (native(g)) {
        configured = rows(g.nativeWorld && g.nativeWorld.accounts).filter(a => a &&
          text(a.ownerFactionId) === r.faction && a.kind === (inner ? 'private' : 'public'));
        if (!configured.length) return fail('no-account', r.name + '未开设' + label);
        if (new Set(configured.map(a => a.resource)).size !== configured.length) {
          return fail('ambiguous-account', '同一资源对应多本' + label);
        }
      }
      if (anchor.ok && anchor.faction === r.faction) {
        source = 'world.' + target;
        raw = g[target];
      } else {
        if (inner && side.privateTreasury && side.innerTreasury && side.privateTreasury !== side.innerTreasury) {
          return fail('ambiguous-account', r.name + '存在两份私库');
        }
        const field = !inner ? 'treasury' : native(g) || side.privateTreasury ? 'privateTreasury' : 'innerTreasury';
        source = 'faction.' + field;
        raw = side[field];
      }
    } else return fail('invalid-target', '未指定有效的库：' + target);
    if (typeof raw === 'number') {
      return { ...fail('legacy-scalar', r.name + '的旧数字库未标明资源、单位'), legacyValue:finite(raw) };
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('no-account', r.name + '没有' + label);
    // 已知的同方镜像可以同指；两方共用一份对象，不能认作某一方独有的余额。
    if ((source.startsWith('faction.') && (raw === g.guoku || raw === g.neitang)) ||
        rows(g.facs).some(f => f && f !== side && [f.treasury, f.innerTreasury, f.privateTreasury].includes(raw))) {
      return fail('account-conflict', '多方共用同一存储，无法确认归属：' + label);
    }
    const book = project(raw, source, configured);
    const view = { ok:true, faction:r.faction, isPlayer:playerFactionId(g, cfg) === r.faction,
      label:r.name + '·' + label, target:regionId ? 'province:' + regionId : target, source, book };
    if (regionId) view.regionId = regionId;
    if (parts) view.parts = parts;
    if (!resources.some(k => balance(view, k) !== null)) return fail('unknown-balance', view.label + '无可核对的库存');
    return view;
  }
  function boxOf(view, k) {
    const book = view.book;
    return view.source === 'region.publicTreasury' || view.source === 'region.sum' ? book[k] : book.ledgers && book.ledgers[k];
  }
  function balance(view, k) {
    const box = boxOf(view, k);
    return finite(box ? box.stock : view.book[k]);
  }
  // 旧式逐期结算另记在本方 npcFiscalLedger。应支可转欠，不可倒推成已支付的 thisTurnOut。
  function npcPeriod(g, view, k) {
    if (view.source !== 'faction.treasury' || !Number.isFinite(g.turn)) return null;
    const side = g.facs.find(f => f && text(f.id) === view.faction);
    const entries = rows(side.npcFiscalLedger).filter(x => x && x.turn === g.turn);
    if (entries.length !== 1) return null;
    const entry = entries[0], row = entry.resources && entry.resources[k];
    if (!row && k !== 'money') return null;
    const income = finite(row ? row.income : entry.periodIncome);
    const expense = finite(row ? row.expense : entry.periodExpense);
    if (income == null && expense == null) return null;
    return { turn:g.turn, id:text(entry.id), income, expense,
      debtAfter:finite(row ? row.debtAfter : entry.debtAccumulated),
      debtAdded:row ? finite(row.debtAdded) : null, debtRepaid:row ? finite(row.debtRepaid) : null };
  }
  function statement(g, ref, code, k, cfg) {
    if (!resources.includes(k)) return fail('unknown-resource', '未识别资源：' + text(k));
    const view = account(g, ref, code, cfg);
    if (!view.ok) return view;
    const amount = balance(view, k);
    if (amount === null) return fail('unknown-balance', view.label + '未记载该资源：' + k);
    const box = boxOf(view, k);
    return { ok:true, faction:view.faction, target:view.target, label:view.label, source:view.source,
      resource:k, stock:amount, period:view.book.period || null, thisTurnIn:box ? box.thisTurnIn : null,
      thisTurnOut:box ? box.thisTurnOut : null, deficit:box ? box.deficit : null,
      sources:box && box.sources || null, sinks:box && box.sinks || null, npcPeriod:npcPeriod(g, view, k) };
  }
  function stock(g, ref, code, k, cfg) {
    const r = statement(g, ref, code, k, cfg);
    if (!r.ok) throw Object.assign(new Error(r.reason), { code:r.code });
    return r.stock;
  }
  TM.FactionBooks = { playerFactionId, resolve, storageOwner, account, statement, stock };
})(typeof window !== 'undefined' ? window : globalThis);
