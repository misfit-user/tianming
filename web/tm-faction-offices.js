// 组织职任只读口。复用共同树遍历和占员识别；不把角色所属当成职务所属，不给无编号位临时发号。
(function (global) {
  'use strict';
  const TM = global.TM = global.TM || {};
  const B = TM.FactionBooks, H = TM.OfficeHolderState;
  const fail = (code, reason, candidates = []) => ({ ok:false, code, reason, candidates });
  const text = H.key;
  function factionOf(g, who) {
    if (!who || typeof who !== 'object') return fail('unknown-character', '未提供人物');
    if (text(who.factionId)) return B.resolve(g, { id:who.factionId });
    const label = text(who.faction);
    if (!label) return { ok:true, faction:null, why:'未写' };
    const r = B.resolve(g, label);
    return r.code === 'unknown-faction' ? { ok:true, faction:null, why:'不是势力：' + label } : r;
  }
  // 只投影 scopes 所需的键，不换 GM，不把运行中 playerInfo 当树主。绝不拿原生模板当任职树。
  function catalog(g, cfg) {
    if (!g) return fail('no-world', '未提供世界');
    const native = g.startContext && g.startContext.schemaVersion === 'tm-start-context/1';
    const owner = B.storageOwner(g, cfg);
    let scopes;
    if (native) {
      const offices = g.nativeWorld && g.nativeWorld.offices;
      if (!offices) return fail('no-tree', '原生世界没有官树登记');
      scopes = H.scopes({ startContext:g.startContext, nativeWorld:{ offices } });
    } else {
      if (!owner.ok && Array.isArray(g.officeTree) && g.officeTree.length) return owner;
      scopes = H.scopes({ playerInfo:{ factionId:owner.faction }, officeTree:g.officeTree, facs:g.facs });
    }
    const out = [];
    for (const scope of scopes) {
      const id = scope.organizationId;
      if (!scope.tree.length || !id) continue;
      if (!B.resolve(g, { id }).ok) return fail('ambiguous-tree', '官树所属势力无法确认：' + id);
      const positions = [];
      let conflict = false;
      H.walk(scope.tree, (pos, node, path) => {
        if ([pos.authorityFactionId, node.authorityFactionId].some(k => text(k) && text(k) !== id)) conflict = true;
        positions.push({ faction:id, positionId:text(pos.id) || null, dept:text(node.name),
          deptId:text(node.id), position:text(pos.name), path, pos });
      });
      if (conflict) return fail('ambiguous-tree', '官位权限归属与登记树冲突：' + id);
      out.push({ organizationId:id, source:scope.source, positions });
    }
    return { ok:true, scopes:out };
  }
  const descriptor = ({ faction, positionId, dept, deptId, position, path }) =>
    ({ faction, positionId, dept, deptId, position, path });
  // 向外只发描述与独立快照，不发 pos/node 指针。path 供排查，不可作稳定 ID。
  function trees(g, cfg) {
    const list = catalog(g, cfg);
    if (!list.ok) return list;
    return { ok:true, trees:list.scopes.map(s => ({
      organizationId:s.organizationId, source:s.source, positions:s.positions.map(descriptor)
    })) };
  }
  function inactive(g, row) {
    return row.enabled === false || row.status === 'abolished' || row.expiresTurn != null && g.turn >= row.expiresTurn;
  }
  function availability(g, ch, p) {
    const leave = p.officeLeave || p.leave || ch.officeLeave || ch.leave;
    if (!leave || leave.startDay == null && leave.endDay == null) return H.availability(g, ch, p, 0);
    if (g === global.GM) return H.availability(g, ch, p);
    // 离线世界没有日历时，不能借用正在玩的另一局推断署理起止；在任事实仍可读。
    if (TM.SimTime && TM.SimTime.read(g)) return H.availability(g, ch, p, TM.SimTime.now(g));
    return null;
  }
  function readSeat(g, row) {
    const p = row.pos, state = H.read(g, p), holders = [], stale = [], unresolved = [], delegates = [];
    for (const h of state.holders) {
      const ch = h.char, person = { characterId:h.characterId || null, name:h.name,
        appointmentId:text(h.row.appointmentId || p.appointmentId) || null };
      if (!ch || !h.characterId) {
        unresolved.push({ ...person, reason:ch ? 'missing-character-id' : h.identityStatus });
      } else if (!text(h.row.characterId) && H.identity(g, h.characterId).char !== ch) {
        unresolved.push({ ...person, reason:'ambiguous' });
      } else if (ch.alive === false || ch.dead || inactive(g, p) || inactive(g, h.row)) {
        stale.push({ ...person, reason:ch.alive === false || ch.dead ? 'dead' : 'inactive' });
      } else {
        // 既有读口区分受任者与获准代行者。即使一时无法履职，也不擅自判作已离任。
        const av = availability(g, ch, p);
        holders.push({ ...person, canPerform:av ? av.char === ch && av.capacity > 0 : null });
        if (av && av.delegated && av.char && text(av.char.id) && H.identity(g, av.char.id).char === av.char) {
          delegates.push({ characterId:text(av.char.id), name:av.char.name, principalId:h.characterId });
        }
      }
    }
    const unrecordedCount = Math.max(0, state.actualCount - state.holders.length);
    const status = inactive(g, p) ? 'inactive' : stale.length ? 'stale' :
      unresolved.length || unrecordedCount ? 'unresolved' : holders.length ? 'occupied' :
      state.vacantByRule ? 'vacant-by-rule' : 'vacant';
    return { ...descriptor(row), status, establishedCount:state.establishedCount, recordedCount:state.actualCount,
      vacancyCount:state.vacancyCount, unrecordedCount, holders, stale, unresolved, delegates };
  }
  function positions(g, faction, cfg) {
    const r = B.resolve(g, faction);
    if (!r.ok) return r;
    const list = catalog(g, cfg);
    if (!list.ok) return list;
    const tree = list.scopes.find(s => s.organizationId === r.faction);
    if (!tree) return fail('no-tree', r.name + '没有官树');
    return { ok:true, faction:r.faction, source:tree.source, positions:tree.positions.map(row => readSeat(g, row)) };
  }
  function seat(g, ref, cfg) {
    ref = ref || {};
    const org = ref.faction == null ? null : B.resolve(g, ref.faction);
    if (org && !org.ok) return org;
    const id = text(ref.positionId), name = text(ref.position), dept = text(ref.dept);
    if (!name && !id) return fail('no-seat', '未指定职位');
    if (id && !org) return fail('missing-faction', '职位编号须与势力编号成对使用');
    const list = catalog(g, cfg);
    if (!list.ok) return list;
    const group = org ? list.scopes.filter(s => s.organizationId === org.faction) : list.scopes;
    if (org && !group.length) return fail('no-tree', org.name + '没有官树');
    const all = group.flatMap(s => s.positions);
    let hits = all.filter(x => id ? x.positionId === id : x.position === name);
    const sameDept = x => !dept || x.dept === dept || x.deptId === dept;
    if (!id) hits = hits.filter(sameDept);
    if (!hits.length) {
      const similar = all.filter(x => name && x.position && (x.position.includes(name) || name.includes(x.position)));
      const elsewhere = list.scopes.filter(s => org && s.organizationId !== org.faction)
        .flatMap(s => s.positions.filter(x => name && x.position === name));
      return fail('no-seat', '未找到指定职位：' + (id || name), similar.concat(elsewhere).map(descriptor));
    }
    if (hits.length !== 1) {
      const cross = hits.some(x => x.faction !== hits[0].faction);
      return fail(cross ? 'ambiguous-faction' : 'ambiguous-seat', '存在多个相同职位', hits.map(descriptor));
    }
    const hit = hits[0];
    if ((name && hit.position !== name) || !sameDept(hit)) return fail('seat-conflict', '职位编号与部门或职名不符', [descriptor(hit)]);
    if (hit.positionId && all.some(x => x !== hit && x.faction === hit.faction && x.positionId === hit.positionId)) {
      return fail('ambiguous-seat', '本方职位重号：' + hit.positionId);
    }
    return { ok:true, seat:readSeat(g, hit) };
  }
  function assignments(g, characterId, cfg) {
    const id = text(characterId);
    if (!id || !H.identity(g, id).char) return fail('unknown-character', '人物编号缺失、重复或无效：' + id);
    const list = catalog(g, cfg);
    if (!list.ok) return list;
    const matches = [];
    for (const s of list.scopes) for (const p of s.positions) {
      const item = readSeat(g, p);
      for (const h of item.holders) if (h.characterId === id) matches.push({ ...descriptor(item), ...h, delegated:false });
      for (const h of item.delegates) if (h.characterId === id) matches.push({ ...descriptor(item), ...h, delegated:true });
    }
    return { ok:true, characterId:id, assignments:matches };
  }
  TM.FactionOffices = { factionOf, trees, positions, seat, assignments };
  // 仅供内部核账，不接 AI 提示词或角色视野。一个稳定编号一次查出两库、指定地方库和官册。
  const F = TM.Factions = TM.Factions || {};
  F.inspectLedgers = function (g, ref, regions, cfg) {
    const side = B.resolve(g, ref, cfg);
    if (!side.ok) return side;
    const id = side.faction;
    const targets = ['guoku', 'neitang'].concat((regions || []).map(key => 'province:' + key));
    const accounts = targets.map(code => ({ target:code, ...B.account(g, id, code, cfg) }));
    const offices = positions(g, id, cfg);
    return { ok:true, faction:id, name:side.name, playerFactionId:B.playerFactionId(g, cfg),
      accounts, offices, allFound:offices.ok && accounts.every(r => r.ok) };
  };
})(typeof window !== 'undefined' ? window : globalThis);
