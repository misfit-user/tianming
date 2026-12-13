#!/usr/bin/env node
'use strict';
// 官制点任 → 天启官方开局中的真实 SC1 写回 → post-ai-edict → 抵达 → 再次推演。仅替代模型返回，不抄任免逻辑。
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict');
const file = path.join(__dirname, 'smoke-start-game-data-integrity.js');
const source = fs.readFileSync(file, 'utf8').replace(/^#![^\n]*\n/, '');
const end = source.indexOf('(async function main()');
assert(end > 0);
const helper = new Function('require', 'process', '__dirname', '__filename', 'module', 'exports',
  source.slice(0, end) + '\nreturn {loadGame,dispose:()=>disposeGame()};')(require, process, __dirname, file, {exports:{}}, {});
let checks = 0;
function check(value, label) { assert(value, label); checks++; }

(async function main() {
  const c = helper.loadGame(null);
  const sc = JSON.parse(fs.readFileSync(path.join(__dirname, '../../scenarios/天启七年·九月（官方）.json'), 'utf8'));
  c.__source = sc;
  vm.runInContext("P.scenarios=P.scenarios.filter(s=>s.id!==__source.id);P.scenarios.push(__source);P.ai.key='';P.ai.url='';P.ai.model='';doActualStart(__source.id);", c, {timeout:60000});
  await new Promise(resolve => setTimeout(resolve, 250));
  const g = c.GM, O = c.TM.OfficeHolderState;
  const char = name => g.chars.find(ch => ch.name === name);
  function seat(dept, title) {
    let hit;
    O.walk(g.officeTree, (p, n) => { if (n.name === dept && p.name === title) hit = p; });
    assert(hit, dept + title);
    return hit;
  }
  function seated(name, dept, title) {
    return O.read(g, seat(dept, title)).characters.some(h => h.char === char(name));
  }
  const appoint = (name, dept, title, mode='resign') => c._offPickerConfirm(name, dept, title, '', mode);
  async function write(sc1) {
    const ctx = {input:c._endTurn_collectInput(),prompt:{sc},results:{sc1:{
      turn_summary:'授官。', shizhengji:'更定人事。', shilu_text:'授官。', zhengwen:'更定人事。', ...sc1
    }},record:{},apply:{},meta:{warnings:[],requireMainWriteback:true}};
    await c.TM.Endturn.AI.apply.writeBack(ctx);
    return ctx;
  }
  const first = '首辅·建极殿大学士', north = '北镇抚使·专理诏狱';
  const second = '次辅·文华殿大学士', scholar = '武英殿大学士', granary = '右侍郎·总督仓场';
  const beforeUndo = seat('兵部','左侍郎').holder;
  appoint('孙传庭', '兵部', '左侍郎');
  check(char('孙传庭')._travelTo && seated('孙传庭','兵部','左侍郎'), '从外地赴任');
  c._offUndoAppointment('兵部','左侍郎');
  c.AIChangeApplier.advanceCharTravelByDays(200);
  c._offSyncHoldersFromChars({force:true});
  check(!char('孙传庭')._travelTo && seat('兵部','左侍郎').holder === beforeUndo &&
    !(g._edictTracker||[]).some(t => t.assignee === '孙传庭'), '实际撤回不留复职旅程或任命记录');
  const staffBefore = seat('吏部','左侍郎').holder;
  appoint('杨嗣昌', '兵部', '左侍郎');
  appoint('杨嗣昌', '内阁', first, 'concurrent');
  // 用开局实际存在的人选覆盖同名简称、主兼并存，不假定玩家存档中有哪几个人。
  appoint('黄道周', '户部', granary);
  appoint('黄道周', '内阁', second, 'concurrent');
  appoint('孙承宗', '户部', '左侍郎');
  appoint('孙承宗', '内阁', scholar, 'concurrent');
  appoint('毕自严', '户部', '户部尚书');
  const other = '东阁大学士';
  appoint('毕自严', '内阁', other, 'concurrent');
  appoint('徐光启', '工部', '工部尚书');
  appoint('史可法', '锦衣卫', north);
  check(seated('杨嗣昌','兵部','左侍郎') && !seated('杨嗣昌','吏部','左侍郎'), '选任时按部门精确落座');
  check(seated('毕自严','户部','户部尚书') && seated('毕自严','内阁',other), '主兼两座均已入册');
  const issued = g._edictTracker.filter(x => x._offTreeAppoint);
  const missing = {_offTreeAppoint:true,turn:g.turn,id:'no-actor',status:'pending',content:'缺人',
    _appointmentAction:{character:'查无此人',dept:'兵部',position:'左侍郎',mode:'resign'}};
  const gone = {...missing,id:'no-seat',content:'缺座',_appointmentAction:{character:'徐光启',dept:'不存在的部门',position:'工部尚书'}};
  const badId = {...missing,id:'bad-id',content:'身份不符',_appointmentAction:{character:'徐光启',characterId:'不存在',dept:'工部',position:'工部尚书'}};
  const badSeatId = {...missing,id:'bad-seat-id',_appointmentAction:{character:'徐光启',dept:'工部',position:'工部尚书',positionId:'失效编号'}};
  const wrongHolder = {...missing,id:'wrong-holder',_appointmentAction:{character:'徐光启',dept:'兵部',position:'左侍郎'}};
  const revoked = {...missing,id:'revoked',status:'cancelled',_appointmentAction:{character:'杨嗣昌',dept:'户部',position:'左侍郎'}};
  const manual = {...gone,id:'manual',_offTreeAppoint:false,content:'手写命令'};
  g._edictTracker.push(missing,gone,badId,badSeatId,wrongHolder,revoked,manual);
  const payload = {
    office_assignments:[{name:'杨嗣昌',post:'左侍郎',action:'appoint'}, {name:'毕自严',post:'户部尚书',dept:'户部',action:'appoint'}],
    office_changes:[{dept:'户部',position:granary,person:'黄道周',action:'appoint'}],
    personnel_changes:[{name:'孙承宗',change:'拜吏部左侍郎'}],
    edict_feedback:[{edictId:missing.id,feedback:'已办结',status:'completed'}]
  };
  const ctx = await write(payload);
  check(seated('杨嗣昌','兵部','左侍郎') && !seated('杨嗣昌','吏部','左侍郎'), '模型重复报不带部门的左侍郎，不得挪到吏部');
  check(seated('黄道周','户部',granary) && !seated('黄道周','吏部','右侍郎') &&
    seated('黄道周','内阁',second), '复合职名不拆出另一部右侍郎，兼职不被重报主职挤掉');
  check(seated('孙承宗','户部','左侍郎') && !seated('孙承宗','吏部','左侍郎') &&
    seated('孙承宗','内阁',scholar), '人事展示兜底不得抢席');
  check(issued.length === 10 && issued.every(t => t._offApplied === true && t.status === 'executed'), '只有全部落座才记成功');
  check(issued.every(t=>t._appointmentAction.characterId && t._appointmentAction.departmentId), '新任命记录稳定人物和部门身份');
  check(issued.every(t=>t.outcomes.length === 1 && t.outcomes[0].status === 'completed' && t.outcomes[0].positionId), '每项任命独立留存座位凭据');
  check(ctx.record.personnelChanges.filter(x=>x.source==='office-tree').length === issued.length, '人事变动展示实座，不依赖模型重述');
  for (const row of [missing,gone,badId,badSeatId,wrongHolder]) {
    check(!row._offApplied && row.status === 'failed' && row.feedback && row.outcomes[0].status === 'failed', '不凭文字或同名回退而假报办结：'+row.id);
    check(g._unappliedChanges.some(item=>item.ref===row.id),'失败按原命令编号可查：'+row.id);
  }
  check(!revoked._offApplied && revoked.status==='cancelled' && !manual._offApplied, '撤回及手打诏令不进入任命路径');
  check(seated('毕自严','户部','户部尚书') && seated('毕自严','内阁',other), '同回合重报主职不能丢失兼任');
  const ap = ctx.input.edictActions.appointments;
  check(ap.length===issued.length && ap.every(a=>a.source==='office-tree' && issued.some(t=>t.id===a.edictId &&
    t._appointmentAction.dept===a.dept && t._appointmentAction.position===a.position)), '连同点任编号、衙门与完整职名传至执行口，不另摘短衔');
  const career = char('杨嗣昌').careerHistory.length;
  const post = c.TM.Endturn.PipelineSteps.list.find(s=>s.name==='post-ai-edict');
  await post.fn(ctx);
  check(ctx.input._postAiEdictRan && seated('杨嗣昌','兵部','左侍郎') && seated('杨嗣昌','内阁',first) &&
    seat('吏部','左侍郎').holder === staffBefore && char('杨嗣昌').careerHistory.length===career,
    '真实后处理不重放任命，兵部、内阁和吏部三席及履历不变');
  c.applyEdictActions(JSON.parse(JSON.stringify(ctx.input.edictActions)));
  check(issued.every(t=>t.outcomes.length===1 && t.outcomes[0].source==='office-tree') &&
    char('杨嗣昌').careerHistory.length===career, '重复提交序列化结果不重复授官或虚添回执');
  c.document.getElementById('edict-pol').value = '';
  check(!!char('毕自严')._travelTo, '已启程赴任');
  check(!c.TM.EdictOutcomes.agentReport(g,{edictId:missing.id,feedback:'已完成',status:'completed'},g.turn).ok &&
    missing.status==='failed', '未实任不能被模型的办结回报覆盖');
  delete char('毕自严')._travelSeatedPost; // 旧档：只有任命和启程回合
  g.turn++;
  c.AIChangeApplier.advanceCharTravelByDays(200);
  c._offSyncHoldersFromChars({force:true});
  check(seated('杨嗣昌','兵部','左侍郎') && seated('杨嗣昌','内阁',first) &&
    seat('吏部','左侍郎').holder===staffBefore && char('杨嗣昌').careerHistory.length===career,
    '推进200日并强制同步后仍不串席、不抹兼任、不重复授官');
  check(!char('毕自严')._travelTo && seated('毕自严','内阁',other) && seated('毕自严','户部','户部尚书'), '主职抵达不得重复辞旧、挤掉加兼');
  check(char('毕自严').concurrentTitles.includes(other), '兼衔在人物表中保留');
  check(seated('黄道周','户部',granary) && seated('黄道周','内阁',second) &&
    seated('孙承宗','户部','左侍郎') && seated('孙承宗','内阁',scholar), '到任不抹去次辅与武英殿兼席');
  await write({char_updates:[{name:'徐光启',updates:{officialTitle:'持译校'},careerEvent:{summary:'督造器物'}},{name:'史可法',updates:{officialTitle:'神机营统帅'}}]});
  check(seated('徐光启','工部','工部尚书') && seated('史可法','锦衣卫',north), '后续普通人物更新不能改掉已核实的任职');
  check(char('徐光启').careerHistory.some(h=>h.summary==='督造器物'), '仅保护任职，同一条的其他事项仍生效');
  await write({office_changes:[{action:'dismiss',dept:'工部',position:'工部尚书',person:'徐光启'}]});
  check(!seated('徐光启','工部','工部尚书'), '后续正式罢免仍生效，不重放旧诏');
  check(issued.every(t=>t.outcomes.length===1),'再次推演不重复记账');
  g.turn++;
  appoint('孙传庭','兵部','左侍郎');
  const superseded = g._edictTracker.find(t=>t.turn===g.turn && t.assignee==='孙传庭');
  appoint('杨嗣昌','兵部','左侍郎');
  await write({office_changes:[{action:'appoint',person:'杨嗣昌',dept:'内阁',position:'东阁大学士',concurrent:true}]});
  check(!superseded._offApplied && superseded.status==='failed' && seated('杨嗣昌','兵部','左侍郎') &&
    seated('杨嗣昌','内阁','东阁大学士'), '同席后令生效、先令不报办结，正式加兼另席放行');
  c.AIChangeApplier.advanceCharTravelByDays(200);
  c._offSyncHoldersFromChars({force:true});
  check(!seated('孙传庭','兵部','左侍郎') && seated('杨嗣昌','兵部','左侍郎'), '原任抵达不能夺回已换人的席位');
  // Same-turn undo must remove that appointment's facts, not the next appointment's history.
  g.turn++;
  c.document.getElementById('edict-pol').value = '';
  const former = char('黄道周');
  appoint('黄道周','工部','工部尚书');
  const firstOrder = seat('工部','工部尚书')._pendingEdict.appointmentOrderId;
  appoint('黄道周','内阁',scholar,'concurrent');
  const concurrentOrder = seat('内阁',scholar)._pendingEdict.appointmentOrderId;
  const unrelated = {turn:g.turn,event:'本回合另有一项政务'};
  former.careerHistory.push(unrelated);
  former._memorySeeds.push(unrelated);
  c._offUndoAppointment('工部','工部尚书');
  for (const rows of [former.careerHistory,former._memorySeeds]) {
    check(!rows.some(r=>r.appointmentOrderId===firstOrder) &&
      rows.some(r=>r.appointmentOrderId===concurrentOrder) && rows.includes(unrelated), '撤回只删除原诏履历与种子，保留后发兼任和其他记载');
  }
  check(seated('黄道周','内阁',scholar) && !seated('黄道周','工部','工部尚书'), '撤回调任不抹后发兼任');

  // This used to expand the prior one-person office and mismatch treasury head name/id.
  g.turn++;
  c.document.getElementById('edict-pol').value = '';
  appoint('杨嗣昌','户部','左侍郎');
  appoint('孙承宗','兵部','左侍郎');
  const war = seat('兵部','左侍郎'), revenue = seat('户部','左侍郎');
  const hut = revenue._pendingEdict.trackerId;
  const before = JSON.stringify([war,revenue,char('杨嗣昌'),char('孙承宗'),g._edictTracker,c.document.getElementById('edict-pol').value]);
  c._offUndoAppointment('户部','左侍郎');
  check(before===JSON.stringify([war,revenue,char('杨嗣昌'),char('孙承宗'),g._edictTracker,c.document.getElementById('edict-pol').value]),
    '旧职已有补任时原子拒绝撤回：席位、公库、履历、行程和诏书均不变');
  c._offSyncHoldersFromChars({force:true});
  const review = await write({});
  check(war.establishedCount===1 && O.read(g,war).actualCount===1 && seated('孙承宗','兵部','左侍郎') &&
    !seated('杨嗣昌','兵部','左侍郎') && seated('杨嗣昌','户部','左侍郎') &&
    war.publicTreasury.currentHead==='孙承宗' && war.publicTreasury.currentHeadId===String(char('孙承宗').id) &&
    review.record.personnelChanges.some(x=>x.edictId===hut),
    '真实 SC1 后不扩编、不抢经手权，保留未撤回正式任命的回执');
  // With no replacement, undoing a second appointment restores the first trip and its remaining days.
  g.turn++;
  c.document.getElementById('edict-pol').value = '';
  const returning = char('杨嗣昌');
  returning.location = '南京';
  appoint('杨嗣昌','兵部','左侍郎');
  const originalTrip = JSON.stringify(c._offAppointmentTravel(returning));
  appoint('杨嗣昌','户部','左侍郎');
  check(returning._travelAssignPost==='户部/左侍郎', '后发任命先接管赴任行程');
  c._offUndoAppointment('户部','左侍郎');
  check(JSON.stringify(c._offAppointmentTravel(returning))===originalTrip &&
    seated('杨嗣昌','兵部','左侍郎') && !seated('杨嗣昌','户部','左侍郎'),
    '只撤后令恢复前一趟赴任的档案和剩余天数');
  c.AIChangeApplier.advanceCharTravelByDays(200);
  check(returning.location!=='南京' && !returning._travelTo, '恢复的首趟赴任能实际抵达');
  // Reload uses the real JSON save/read path and allocates IDs missing in older positions.
  g.turn++;
  c.document.getElementById('edict-pol').value = '';
  const restoredOldSeat = seat('兵部','左侍郎'), oldWarHolder = restoredOldSeat.holder;
  appoint('孙传庭','兵部','左侍郎');
  const orderToReload = restoredOldSeat._pendingEdict.appointmentOrderId;
  const save = JSON.parse(JSON.stringify(c._buildSaveState({format:'idb',detach:true})));
  await c.fullLoadGame({gameState:save},{source:'roundtrip-smoke'});
  check(c.GM._edictTracker.some(t=>t.id===orderToReload), '原诏与撤回快照经真实存读保留');
  c._offUndoAppointment('兵部','左侍郎');
  let loadedWar;
  c.TM.OfficeHolderState.walk(c.GM.officeTree,(p,n)=>{if(n.name==='兵部' && p.name==='左侍郎') loadedWar=p;});
  const loadedTraveler = c.GM.chars.find(ch=>ch.name==='孙传庭');
  check(loadedWar && loadedWar.holder===oldWarHolder && !loadedWar._pendingEdict && !loadedTraveler._travelTo &&
    !c.GM._edictTracker.some(t=>t.id===orderToReload), '存档补齐座位编号后仍可撤回，恢复原任经手、清理待发与赴任');
  console.log('smoke-offtree-appoint-deterministic: PASS checks='+checks);
})().catch(e=>{ console.error(e.stack||e); process.exitCode=1; }).finally(helper.dispose);
