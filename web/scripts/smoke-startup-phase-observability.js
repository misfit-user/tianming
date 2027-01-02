#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
execFileSync(process.execPath, [path.join(__dirname, 'build-startup-phase-manifest.js'), '--check'], {
  cwd: path.resolve(ROOT, '..'),
  stdio: 'pipe'
});
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'startup-script-phases.json'), 'utf8'));
const scriptNames = Array.from(html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+\.js)(?:[?#][^"']*)?["'][^>]*>/gi))
  .map((match) => match[1].replace(/^\.\//, ''));

assert.strictEqual(manifest.scriptCount, scriptNames.length, 'startup manifest should cover every external JavaScript loaded by index.html');
assert.deepStrictEqual(manifest.scripts.map((row) => row.script), scriptNames, 'startup manifest order should match index.html exactly');
assert.strictEqual(manifest.version, 2, 'startup manifest should use the explicit feature-boundary schema');
assert.strictEqual(manifest.deferredChangesApproved, 9, 'the original six, two relief providers and pure realm layout form the complete deferred set');
const nativeModules=['tm-start-contracts.js','libs/polygon-clipping-0.15.7.min.js','tm-map-workbench.js','tm-map-workbench-client.js','tm-start-compiler.js','tm-start-world.js','tm-native-fiscal-adapter.js','tm-native-scope.js','tm-native-fiscal-ui.js','tm-start-preparation-document.js','tm-start-preparation.js','tm-start-commit.js','tm-start-selector.js','tm-save-stable-id-migration.js','tm-save-world-validation.js'];
const fiscalModules=['tm-char-economy-ledger.js','tm-fiscal-statements.js','tm-public-treasury.js','tm-military-arrears.js','tm-command-authority.js'];
const recoveryModules=['tm-memory-adaptive.js','tm-memory-long-term.js','tm-memory-hybrid.js','tm-memory-mode-bridge.js','tm-endturn-reliability.js','tm-endturn-response-recovery.js','tm-endturn-recovery-vault.js','tm-endturn-save-reconcile.js'];
recoveryModules.forEach(name=>assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once'));
const officeDutyModules=['tm-office-holder-state.js','tm-office-action-evidence.js'];
// 职权按线列权能（11-23 同志定）：核权读它，装在核权之前
const powerLineModules=['tm-power-lines.js'];powerLineModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)<scriptNames.indexOf('tm-political-actions.js'),'power lines precede the authority check that reads them');});
const politicalModules=['tm-political-actions.js'];politicalModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)>scriptNames.indexOf('tm-npc-action-ledger.js'),'political adapter follows actual ledger');assert(scriptNames.indexOf(name)<scriptNames.indexOf('tm-faction-npc-llm-decision.js'),'political identity binds before faction generation');});
const outputContractModules=['tm-ai-result-contract.js'];
const dailyModules=['tm-npc-daily-activities.js','tm-npc-local-ai.js','tm-npc-daily-ui.js'];
dailyModules.forEach((name,index)=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)>scriptNames.indexOf(index?dailyModules[index-1]:'tm-political-actions.js'),'private activity adapters follow the existing ledger and controller provider');});
outputContractModules.forEach(name=>assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once'));
assert(scriptNames.indexOf('tm-ai-result-contract.js')<scriptNames.indexOf('tm-world.js'),'output contract precedes world context and inference consumers');
officeDutyModules.forEach(name=>assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once'));
assert(scriptNames.indexOf(officeDutyModules[0])<scriptNames.indexOf(officeDutyModules[1]),'holder identity precedes action evidence');
assert(scriptNames.indexOf(officeDutyModules[1])<scriptNames.indexOf('tm-office-system.js'),'shared office readers precede their consumers');
const visualAdapters=['tm-shanhe-runtime.js'];
const requestControls=['tm-call-retry-policy.js','tm-call-budget-settings.js'];
// 11-08 删掉回合复核与应急推演（七个 tm-emergency-recovery-*.js）；回答解析不了就重新要的普通重试留在 tm-ai-reply-retry.js
const replyRetryModules=['tm-ai-reply-retry.js'];
replyRetryModules.forEach(name=>assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once'));
assert(!scriptNames.some(src=>/^tm-emergency-recovery-/.test(src)),'回合复核与应急推演的模块不再加载');
// 11-11 撤「势力按需取数」：势力调度由绑定的真人按职任一次问完，工具模块不再加载
// 民变旧三件套与旧演绎层 11-21 删旧时删了（民变在 tm-revolt-cases / rising / band）
const retiredModules=['tm-faction-decision-tools.js','tm-revolt-entity.js','tm-revolt-inference.js','tm-huji-governance-loop.js','tm-party-class-ecology.js','tm-chronicle-effects.js'];
retiredModules.forEach(name=>assert(!scriptNames.includes(name),name+' 不再加载'));
const enactedOrderModules=['tm-agent-world-editor.js','tm-social-formation.js','tm-imperial-orders.js','tm-personal-memory-recall.js','tm-live-context.js','tm-tax-policy.js'];
requestControls.concat(enactedOrderModules).forEach(name=>assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads exactly once'));
assert(scriptNames.indexOf('tm-call-retry-policy.js')<scriptNames.indexOf('tm-ai-infra-retry.js'),'retry settings are resolved before transport');
assert(scriptNames.indexOf('tm-call-budget-settings.js')<scriptNames.indexOf('tm-patches.js'),'budget controls precede the settings owner');
assert(scriptNames.indexOf('tm-social-formation.js')<scriptNames.indexOf('tm-endturn-apply.js'),'canonical social formation loads before its apply consumer');
visualAdapters.forEach(name=>assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once'));
// 诏令效力：回合准备每回合调用它的时钟与清理，须先于回合准备加载
const edictEfficacyModules=['tm-edict-efficacy.js','tm-edict-outcomes.js','tm-edict-effects.js'];
edictEfficacyModules.forEach(name=>assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once'));
assert(scriptNames.indexOf('tm-edict-efficacy.js')<scriptNames.indexOf('tm-endturn-prep.js'),'edict efficacy loads before its turn-prep consumer');
edictEfficacyModules.forEach(name=>assert(scriptNames.indexOf(name)<scriptNames.indexOf('tm-endturn-prep.js'),name+' loads before collection and inference'));
const exportModules=['tm-file-export.js'];
exportModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)<scriptNames.indexOf('tm-save-manager.js'),'export backend precedes save UI');});
// 省道（通志）数据层：纯函数模块，地图册页从这里取省道分组、档案与汇总，须先于册页装载
const mapDataModules=['tm-map-circuits.js','tm-division-reassign.js','tm-map-route-days.js','tm-circuit-governance.js','tm-circuit-governor-effects.js'];
mapDataModules.forEach(name=>assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once'));
const timeModules=['tm-sim-time.js'];
timeModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)<scriptNames.indexOf('tm-ai-infra.js'),'simulation clock precedes date consumers');});
// 人物赶路与逐块行军（11-23 同志定乙）：都按 tm-map-route-days.js 的路程走，装在它之后；回合结算期才调用
const travelModules=['tm-npc-travel.js','tm-army-march.js'];
travelModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)>scriptNames.indexOf('tm-map-route-days.js'),'travel domain follows its route provider');});
// 即时时钟与绝对日序时间线（时钟·时1/时2）：紧跟行军与仿真时间装载，时间线先于时钟执行器
const clockModules=['tm-timeline.js','tm-clock.js'];
clockModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)>scriptNames.indexOf('tm-sim-time.js'),name+' follows simulation time');assert(scriptNames.indexOf(name)>scriptNames.indexOf('tm-army-march.js'),name+' follows army march');});
assert(scriptNames.indexOf('tm-timeline.js')<scriptNames.indexOf('tm-clock.js'),'timeline precedes clock executor');
// 驿递私信通用状态机：先于鸿雁私信与日钟装载，承接在途限知、按日投递与真实回程
const courierModules=['tm-courier-letters.js'];
courierModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)<scriptNames.indexOf('tm-hongyan-office.js'),name+' precedes hongyan letter UI/service');assert(scriptNames.indexOf(name)<scriptNames.indexOf('tm-clock.js'),name+' precedes clock daily delivery hook');});
// 本人言行记录（推演两分·演0）：紧跟人物实体，先于向它登记来处的驿递私信
// 行动单（演1）：紧跟驿递私信；目录在前、单子在后，都要先于奏疏、问对这些补记单子的地方
// 玩家的按钮只下令（推演两分 0.4）：要包住各引擎的动作，排在经典脚本的最末，启动契约之前
const playerOrderModules=['tm-player-orders.js'];
playerOrderModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');['tm-guoku-engine.js','tm-corruption-extras.js','tm-neitang-engine.js','tm-military.js','tm-audit.js','tm-endturn-helpers.js','tm-authority-engines.js','tm-help-social.js','tm-utils.js','tm-minxin-ledger.js'].forEach(host=>assert(scriptNames.indexOf(host)>=0&&scriptNames.indexOf(name)>scriptNames.indexOf(host),name+' follows '+host));});
const actorModules=['tm-own-record.js','tm-act-kinds.js','tm-acts.js','tm-actor-log.js','tm-actor-mind.js','tm-actor-inbox.js','tm-actors.js','tm-actor-model.js'];
actorModules.forEach(name=>assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once'));
assert.strictEqual(scriptNames.indexOf('tm-own-record.js'),scriptNames.indexOf('tm-person.js')+1,'own record follows the person entity');
assert(scriptNames.indexOf('tm-own-record.js')<scriptNames.indexOf('tm-courier-letters.js'),'own record precedes the ledgers that register with it');
['tm-act-kinds.js','tm-acts.js'].forEach((name,i)=>assert.strictEqual(scriptNames.indexOf(name),scriptNames.indexOf('tm-courier-letters.js')+1+i,name+' sits right after the courier letters'));
// 演员内核（演2）：挂在日拍上，要时间线、按视角推演先装好；日志、心里的东西、收件在前，内核在后，调模型的（演3）接在内核上
['tm-actor-log.js','tm-actor-mind.js','tm-actor-inbox.js','tm-actors.js','tm-actor-model.js'].forEach((name,i)=>assert.strictEqual(scriptNames.indexOf(name),scriptNames.indexOf('tm-perspective-infer.js')+1+i,name+' sits right after the perspective cast'));
// 附身引擎（换人·换1）：紧跟时钟执行器装载，依赖 tm-indices.js 与 tm-clock.js
const possessModules=['tm-player-possess.js'];
possessModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)>scriptNames.indexOf('tm-indices.js'),name+' follows player indices');assert(scriptNames.indexOf(name)>scriptNames.indexOf('tm-clock.js'),name+' follows clock executor');});
// 席位内核（换人·换2）：紧跟附身引擎装载，依赖官职在任状态、附身与公库兵权
const seatModules=['tm-seat.js'];
seatModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)>scriptNames.indexOf('tm-office-holder-state.js'),name+' follows office holder state');assert(scriptNames.indexOf(name)>scriptNames.indexOf('tm-player-possess.js'),name+' follows possession engine');});
// 推演按视角内核（换人·换3）：紧跟席位内核装载，依赖 TM.Seat 与 TM.Player
const perspectiveModules=['tm-perspective-infer.js'];
perspectiveModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)>scriptNames.indexOf('tm-seat.js'),name+' follows seat kernel');});
const tenureModules=['tm-office-tenure.js'];
tenureModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)>scriptNames.indexOf('tm-npc-decision-ai-driven.js'),'tenure adapter loads after the NPC registry');});
// 事的容器（甲1a）：只读把旧账整理成案单；过回合时挂在诏令登记之后，紧跟 tm-edict-outcomes.js 装载
const mattersModules=['tm-matters.js'];
mattersModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)>scriptNames.indexOf('tm-edict-outcomes.js'),'matters ledger loads after edict outcomes');});
// 文风设置：提示词各处与设置页都只在运行时取 TM.Wenfeng，紧跟提示词组装器装载即可
const wenfengModules=['tm-wenfeng.js'];
wenfengModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)>scriptNames.indexOf('tm-prompt-composer.js'),'style setting loads after the prompt composer');});
// 本回合账目实变：只读，史官成文时才调用；与诏令成效的叙事依据同处装载
const ledgerFactsModules=['tm-turn-ledger-facts.js'];
ledgerFactsModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)>scriptNames.indexOf('tm-edict-outcomes.js'),'ledger facts load after edict outcomes');assert(scriptNames.indexOf(name)<scriptNames.indexOf('tm-endturn-ai.js'),'ledger facts load before the end-turn AI pipeline');});
// 人物实体（人1）：问对等各处取人物各块的唯一入口，须在问对之前装载
assert.strictEqual(scriptNames.indexOf('tm-wendui.js')+1,scriptNames.indexOf('tm-wendui-persona-views.js'),'audience family stays contiguous before exhibits');
const exhibitModules=['tm-memorial-exhibit.js'];
exhibitModules.forEach(name=>{
  assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');
  assert.strictEqual(scriptNames.indexOf(name),scriptNames.indexOf('tm-wendui-persona-views.js')+1,'original papers load after the complete audience family');
});
const personModules=['tm-person.js'];
personModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)<scriptNames.indexOf('tm-wendui.js'),'person entity loads before the audience module');});
// 断处续：中转掐断的 JSON 回答接着写；只做文本与请求体，回合推演调用期取用，紧跟 AI 基础设施装载
const continuationModules=['tm-ai-continuation.js'];
// 回合录制：点过回合后录 AI 回答与随机数，紧随回合响应恢复装载；AI 口子与过回合在调用期才取 TM.TurnRecorder
const turnRecorderModules=['tm-turn-recorder.js'];
turnRecorderModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert.strictEqual(scriptNames.indexOf(name),scriptNames.indexOf('tm-endturn-response-recovery.js')+1,'turn recorder sits right after end-turn response recovery');});
continuationModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)>scriptNames.indexOf('tm-ai-infra-model-detect.js'),'continuation loads after the AI infrastructure split');assert(scriptNames.indexOf(name)<scriptNames.indexOf('tm-endturn-ai.js'),'continuation loads before the end-turn AI pipeline');});
// 多轮调法（推演两分·推1a）：裁判用的 callAIConversation；调用期才取接口层的函数，排在 AI 接口层那一族之后、不夹进它们中间
const conversationModules=['tm-ai-infra-conversation.js'];
conversationModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)>scriptNames.indexOf('tm-ai-infra-model-detect.js'),'conversation call loads after the AI infrastructure split');});
const rehearsalStorage='tm-referee-rehearsal-storage.js';
assert.equal(scriptNames.filter(src=>src===rehearsalStorage).length,1,'rehearsal storage purpose loads exactly once');
for(const reader of ['tm-home-ui.js','tm-utils.js','tm-player-core.js','tm-storage.js','tm-office-editor.js','tm-online-client.js'])
  assert(scriptNames.indexOf(rehearsalStorage)<scriptNames.indexOf(reader),'isolation before original profile or storage reader '+reader);
// 裁判（推演两分·推1b）：案单在前、循环在后，紧跟 AgentKernel（工具登记与回执）；调用期才取多轮调法和 AgentKernel。上下文（推1c）、推演日志（推1d）、分办（推1e）夹在中间
const refereeM1Modules = ['tm-referee-measures.js', 'tm-referee-ledgers.js', 'tm-referee-write-timeline.js',
  'tm-referee-write-message.js', 'tm-referee-write-rising.js', 'tm-referee-write-exam.js', 'tm-referee-write-event.js', 'tm-referee-write-edit.js', 'tm-referee-write-fallback.js'];
const refereeM2Modules = ['tm-referee-signs.js', 'tm-referee-world.js', 'tm-referee-orders.js', 'tm-referee-read-tools.js', 'tm-referee-prompt.js', 'tm-referee-casebook.js'];
const refereeM3Modules = ['tm-referee-movers.js', 'tm-referee-historian.js', 'tm-referee-harness.js'];
const refereeModules=['tm-referee-docket.js','tm-referee-context.js','tm-referee-journal.js','tm-referee-delegate.js','tm-referee-loop.js','tm-referee-writes.js','tm-referee-paths.js','tm-referee-write-death.js','tm-referee-write-faction.js','tm-referee-write-army.js','tm-referee-write-person.js','tm-referee-write-office.js','tm-referee-write-treasury.js','tm-referee-write-item.js','tm-referee-write-affinity.js','tm-referee-write-territory.js','tm-edict-origin.js','tm-edict-confirmed-intent.js','tm-referee-pending.js','tm-referee-intake.js','tm-referee-write-post-route.js',...refereeM1Modules,...refereeM2Modules,...refereeM3Modules,'tm-referee-turn.js','tm-referee-rehearsal.js','tm-referee-custody.js','tm-referee-history.js'];
refereeModules.forEach((name,i)=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert.strictEqual(scriptNames.indexOf(name),scriptNames.indexOf('tm-agent-kernel.js')+1+i,name+' loads in its registered slot after the agent kernel (writes before readers, casebook before harness)');});
// 第二十八拆：tm-fiscal-engine.js 的军饷按户头出账三件拆进分片，紧随 origin 装载（装载期捕获 TM.__fiscalParts，fixedCollect 调用期才取）
const armyPayOrigin='tm-fiscal-engine.js',armyPayModules=['tm-fiscal-army-pay.js'];
armyPayModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert.strictEqual(scriptNames.indexOf(name),scriptNames.indexOf(armyPayOrigin)+1,'army-pay split loads right after the fiscal engine');});
// 地方存留开支（宗禄出存留）：向 TM.__fiscalParts 登记，fixedCollect 调用期才取，装在财政引擎与其分片之后
const localExpenseModules=['tm-fiscal-local-expense.js'];
localExpenseModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)>scriptNames.indexOf('tm-fiscal-army-pay.js'),'local expense registers after the fiscal engine family');});
// 民变立案与起事判定（民变重做·民1）：过回合 6.145 才调用，装在权威引擎之后（旧民变演绎层 11-21 删了）；判地方官的性情经 TM.Person 取；游击的连带（民2c）6.146 调用；民变的军与账（民2d-1、收口、成势）6.1455 调用；京师陷落（成势，定命一幕经 TM.Person 取人）6.1456 调用
const revoltCaseModules=['tm-revolt-cases.js','tm-revolt-rising.js','tm-revolt-guerrilla.js','tm-revolt-band.js','tm-capital-fall.js'];
revoltCaseModules.forEach(name=>{assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once');assert(scriptNames.indexOf(name)>scriptNames.indexOf('tm-authority-complete.js'),'revolt cases load after the authority engines');assert(scriptNames.indexOf(name)>scriptNames.indexOf('tm-person.js'),'revolt cases load after the person entity');});
assert(scriptNames.indexOf('tm-map-circuits.js')<scriptNames.indexOf('phase8-formal-map-dossier.js'),'circuit data layer precedes the map dossier that reads it');
// 势力旧账：只登记确实新增的消费者；沿用完整计数和逐份检查，不给任意多载留空位。
const factionLedgerModules=['tm-faction-perspective.js','tm-faction-war-events.js','tm-vassal-ledger.js','tm-faction-books.js','tm-faction-offices.js'];
assert(scriptNames.indexOf('tm-faction-books.js')>scriptNames.indexOf('tm-utils.js'),'faction book reader follows utilities');
assert(scriptNames.indexOf('tm-faction-offices.js')<scriptNames.indexOf('tm-office-system.js'),'faction office queries precede office restoration');
assert.strictEqual(scriptNames.indexOf('tm-vassal-ledger.js')+1,scriptNames.indexOf('tm-feudal.js'),'宗藩账紧邻写口，按序只装一次');
factionLedgerModules.forEach(name=>assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once'));
assert.strictEqual(scriptNames.indexOf('tm-faction-perspective.js'),scriptNames.indexOf('tm-relations.js')+1,'observer view follows the canonical ledger');
assert(scriptNames.indexOf('tm-faction-war-events.js')<scriptNames.indexOf('tm-endturn-apply.js'),'war router precedes its consumer');
assert.strictEqual(manifest.scriptCount,417-retiredModules.length+factionLedgerModules.length+armyPayModules.length+localExpenseModules.length+revoltCaseModules.length+dailyModules.length+powerLineModules.length+politicalModules.length+officeDutyModules.length+exportModules.length+nativeModules.length+fiscalModules.length+recoveryModules.length+outputContractModules.length+visualAdapters.length+requestControls.length+enactedOrderModules.length+replyRetryModules.length+edictEfficacyModules.length+mapDataModules.length+timeModules.length+travelModules.length+clockModules.length+courierModules.length+possessModules.length+seatModules.length+perspectiveModules.length+tenureModules.length+mattersModules.length+wenfengModules.length+personModules.length+actorModules.length+exhibitModules.length+ledgerFactsModules.length+continuationModules.length+turnRecorderModules.length+conversationModules.length+refereeModules.length+playerOrderModules.length+1,'retain every prior script and every explicitly registered runtime addition');
fiscalModules.forEach(name=>assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once'));
assert(scriptNames.indexOf('tm-fiscal-statements.js')<scriptNames.indexOf('tm-fiscal-engine.js'),'shared statements precede the fiscal engine');
assert(scriptNames.indexOf('tm-public-treasury.js')<scriptNames.indexOf('tm-military-arrears.js'),'public treasury precedes army liabilities');
nativeModules.forEach(name=>assert.strictEqual(scriptNames.filter(src=>src===name).length,1,name+' loads once'));
assert(!scriptNames.includes('tm-start-preparation-runtime.js'),'the opaque initializer must not run in the live game window');
assert(scriptNames.indexOf('tm-start-contracts.js')<scriptNames.indexOf('tm-start-compiler.js'),'native contracts precede their compiler');
assert(scriptNames.indexOf('tm-start-compiler.js')<scriptNames.indexOf('tm-start-selector.js'),'native compiler precedes the chooser');
assert.strictEqual(scriptNames.indexOf('tm-save-stable-id-migration.js')+1,scriptNames.indexOf('tm-save-world-validation.js'),'stable-ID migration stays adjacent before world validation');
assert.strictEqual(scriptNames.indexOf('tm-save-world-validation.js')+1,scriptNames.indexOf('tm-save-lifecycle.js'),'the preserved save-validation family stays adjacent');
assert.strictEqual(scriptNames.indexOf('tm-military.js')+1,scriptNames.indexOf('tm-battle-contract.js'),'shared battle contract immediately follows its canonical writer');
assert.strictEqual(scriptNames.filter(name=>name==='tm-battle-contract.js').length,1,'battle contract loads exactly once');
assert.strictEqual(scriptNames.filter((name) => name === 'tm-office-creation.js').length, 1, 'office creation loads exactly once');
assert(scriptNames.indexOf('tm-office-creation.js') < scriptNames.indexOf('tm-office-reform.js'), 'creation contract precedes its structural writer');
assert(scriptNames.indexOf('tm-office-creation.js') < scriptNames.indexOf('tm-edict-parser.js'), 'creation contract precedes natural-language edict dispatch');
for (const name of ['tm-ai-request-options.js', 'tm-api-models.js', 'tm-api-settings.js']) {
  assert.strictEqual(scriptNames.filter((src) => src === name).length, 1, name + ' is loaded exactly once');
}
assert(scriptNames.indexOf('tm-api-models.js') < scriptNames.indexOf('tm-api-settings.js'), 'model discovery loads before its settings controls');
assert(scriptNames.indexOf('tm-api-settings.js') < scriptNames.indexOf('tm-patches.js'), 'settings controls load before the settings renderer');
assert.strictEqual(scriptNames.filter((name) => name === 'tm-ai-infra-retry.js').length, 1, 'retry helpers load exactly once');
assert.strictEqual(scriptNames.indexOf('tm-ai-infra-retry.js') + 1, scriptNames.indexOf('tm-ai-infra.js'), 'retry helpers directly precede their consumer');
assert(scriptNames.indexOf('tm-ai-request-options.js') < scriptNames.indexOf('tm-ai-infra.js'), 'thinking policy loads before its transport consumers');
assert.strictEqual(scriptNames.filter((name) => name === 'tm-building-orders.js').length, 1, 'the building-order owner must be loaded exactly once');
assert(scriptNames.indexOf('tm-building-orders.js') > scriptNames.indexOf('tm-custom-build-agent.js'), 'the order owner follows its actual construction provider');
assert(manifest.scripts.every((row) => row.lazySafe === false && row.loadPolicy === 'eager-ordered'), 'retained classic scripts should remain explicitly eager');
assert(manifest.scripts.every((row) => Array.isArray(row.provides) && Array.isArray(row.consumes)), 'manifest should expose machine-readable provider and immediate-consumer inventories');
assert(manifest.scripts.every((row) => row.mustLoadBefore.length === 0 && row.mustLoadAfter.length === 0), 'adjacent scripts must not be emitted as fake dependencies');
assert(Array.isArray(manifest.features) && manifest.features.length === 5, 'startup manifest exposes the original four and the relief pilot feature');
assert.strictEqual(manifest.features.reduce((count, row) => count + row.scripts.length, 0), 9, 'feature definitions own exactly nine declared deferred scripts');
assert(!scriptNames.includes('tm-relief-governance.js') && !scriptNames.includes('tm-relief-governance-ui.js'), 'relief must not add work to the eager startup chain');

const sandbox = { console, Date, Math, JSON, performance, Promise, window: {} };
sandbox.window.window = sandbox.window;
sandbox.window.globalThis = sandbox.window;
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'tm-perf.js'), 'utf8'), sandbox.window, { filename: 'tm-perf.js' });
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'tm-startup-phases.js'), 'utf8'), sandbox.window, { filename: 'tm-startup-phases.js' });
['core', 'world', 'optional'].forEach((phase) => sandbox.window.TMStartupPhases.transition(phase));
sandbox.window.TMStartupPhases.finish();
['menu', 'core', 'world', 'optional'].forEach((phase) => {
  assert(sandbox.window.TM.perf.reportByName(`startup.phase.${phase}`).count === 1, `startup ${phase} phase should close one measured span`);
});

console.log('smoke-startup-phase-observability ok scripts=' + manifest.scriptCount);
