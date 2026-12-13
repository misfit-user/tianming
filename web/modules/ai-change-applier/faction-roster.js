// 立国、注销按批占位。复用单笔落账的认人／认势力口；不在 GM 上挂“暂存名册”。
export function factionBatch(roster) {
  const occupied = new Set(), names = new Set(), retired = new Set(), winners = new Set();
  function create(row) {
    if (names.has(String(row.name).trim())) return 'duplicate pending faction: ' + row.name;
    const plan = roster.create(row, occupied);
    if (plan.error) return plan.error;
    names.add(plan.name);
    row.name = plan.name;
    if (plan.leader) {
      row.leader = plan.leader.name;
      if (plan.leader.id != null) row.leaderId = plan.leader.id;
    }
    return '';
  }
  function dissolve(row) {
    const plan = roster.dissolve(row);
    if (plan.error) return plan.error;
    if (retired.has(plan.target) || winners.has(plan.target) || retired.has(plan.winner) || names.has(plan.target.name)) {
      return '同一批里重复亡国或已亡的一方又受让';
    }
    retired.add(plan.target);
    // 这是预检分离出来的命令行，不是角色；编号和名称作为同一项规范化，实际转籍仅由 Membership 办。
    Object.assign(row, { factionId: plan.target.id, name: plan.target.name });
    if (plan.winner) {
      winners.add(plan.winner);
      row.conqueror = plan.winner.name;
      if (plan.winner.id != null) row.conquerorId = plan.winner.id;
    }
    return '';
  }
  return { create, dissolve };
}

// 通用势力更新可携带旧称谓镜像。分离出候选者；首领一律经在世核对和正式写口。
export function splitFactionLeader(row, failed, copy, isPlainObject) {
  const fields = copy(row.updates), leaders = [];
  function take(obj, key) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) return;
    leaders.push(String(obj[key] == null ? '' : obj[key]).trim());
    delete obj[key];
  }
  ['leader','ruler','newLeader','leaderName','leader_name'].forEach(key => take(fields, key));
  function mirrors(container, keys) {
    if (!Object.prototype.hasOwnProperty.call(fields, container)) return;
    const value = fields[container];
    delete fields[container];
    if (!isPlainObject(value)) {
      failed.push({faction_update:row.name,updateKey:container,reason:container+' must be a plain object'});
      return;
    }
    const nested = copy(value);
    keys.forEach(key => take(nested,key));
    if (Object.keys(nested).length) fields[container] = nested;
  }
  mirrors('leadership', ['ruler','leader','newLeader']);
  mirrors('leaderInfo', ['name']);
  return { fields, leaders };
}
