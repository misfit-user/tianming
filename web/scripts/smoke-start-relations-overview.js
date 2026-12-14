#!/usr/bin/env node
// Read the real gameplay index, verify the selected official bundle, then call
// the actual opener, world overview, and SC1 prompt builder. No API or real save.
'use strict';
const assert = require('node:assert/strict');
const start = require('./smoke-start-game-data-integrity');
const modes = { tianqi:'sc-tianqi7-1627', shaosong:'sc-jianyan1-1127-shaosong', tang:'sc-tang840-840' };
const requested = process.argv[2] || 'ci';
const reload = requested.startsWith('old-');
const controls = requested === 'legacy' || reload;
const key = controls ? 'tianqi' : requested;
const sid = modes[key];
const name = '旧式外交对照';
const head = '【外交关系指标】';
function overviewLines(s) {
  const i = s.indexOf(head + '\n');
  if (i < 0) return [];
  return s.slice(i + head.length + 1).match(/^(?:  [^\n]+\n)*/)[0].split('\n').filter(Boolean);
}
function snapshot(v) { return JSON.parse(JSON.stringify(v)); }
async function scenario() {
  assert.ok(sid, '参数 tianqi / shaosong / tang / legacy / old-pair / old-named / old-unproven');
  const c = start.loadGame(sid);
  let network = 0;
  c.fetch = async () => { network++; throw Error('offline relation test'); };
  c.P.ai.key = c.P.ai.url = c.P.ai.model = '';
  if (c.TM_SaveDB) c.TM_SaveDB.save = async () => true;
  if (key === 'tianqi') assert.ok(start.attachTianqiMap(c));
  const sc = c.findScenarioById(sid);
  const seeds = sc.relations.filter(r=>r && r.from && r.to && typeof r.name === 'undefined');
  assert.ok(seeds.length, '真剧本必须有无名双人关系');
  if (controls) {
    sc.relations.push({ name, value:42, desc:'兼容名值' }, { name:'   ', value:70 }, { name:17, value:80 });
  }
  c.doActualStart(sid);
  for (let i=0; i<100 && !c.__entered; i++) await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(c.GM.sid,sid);
  assert.equal(c.GM.turn,1);
  assert.ok(c.GM.running && c.__entered,'实际完成开局');
  let g = c.GM;
  const lastMaterialized = c.P.relations.filter(r=>r.sid === sid && typeof r.name === 'undefined').at(-1);
  if (reload) {
    // Synthesize a legacy save produced by doActualStart before the fix: the
    // starter copied the last materialized unnamed row (including sid) to that key.
    const detached = c._buildSaveState({format:'idb',detach:true});
    assert.ok(detached && detached.GM && detached.P, '使用真实存档边界创建夹具');
    detached.GM.rels.undefined = snapshot(lastMaterialized);
    if (requested === 'old-named') detached.GM.rels.undefined.name = 'undefined';
    if (requested === 'old-unproven') {
      detached.GM.rels.undefined.to = '同局但不是剧本种子';
    }
    if (requested === 'old-pair') detached.GM.rels.undefined.value += 5; // 旧 AI 改过值，仍是同一条来源
    const serialized = JSON.stringify(detached);
    assert.ok(Object.hasOwn(JSON.parse(serialized).GM.rels, 'undefined'),'旧格式确实序列化了这条记录');
    await c.fullLoadGame({gameState:JSON.parse(serialized)}, {source:'relation-overview-regression'});
    assert.notEqual(c.GM,g,'确实切换为读取后的世界，而不是测试手改内存对象');
    g = c.GM;
  }
  const list = new Map(g.chars.map(ch=>[ch.name,ch]));
  const seededPair = seeds.find(r => list.get(r.from)?.relations?.[r.to]?._fromScenario && list.get(r.to)?.relations?.[r.from]?._fromScenario);
  const linked = seededPair || seeds.find(r => list.get(r.from)?.relations?.[r.to] && list.get(r.to)?.relations?.[r.from]);
  if (seededPair) {
    assert.equal(list.get(linked.from).relations[linked.to].hostility,linked.value<0?Math.min(100,-linked.value):0);
    assert.equal(list.get(linked.to).relations[linked.from].hostility,linked.value<0?Math.min(100,-linked.value):0);
  }
  const from = list.get(lastMaterialized.from), to = list.get(lastMaterialized.to);
  const overview = c.buildAIContext(true);
  const ctx = { input:{ edicts:[], xinglu:[], memRes:[], oldVars:{}, timeRatio:1 }, prompt:{} };
  await c.TM.Endturn.AI.prompt.build(ctx);
  const oldRow = Object.hasOwn(g.rels,'undefined') ? snapshot(g.rels.undefined) : null;
  const matrix = g.factionRelations.find(r=>r.from&&r.to&&Number.isFinite(r.value));
  assert.ok(matrix && overview.includes('【势力间关系】') && overview.includes(matrix.from+' → '+matrix.to+'：'),
    '正常外交势力矩阵不受旧式无名关系影响');
  assert.ok(ctx.prompt.tp.includes('【势力间关系】') && ctx.prompt.tp.includes(matrix.from+' → '+matrix.to+'：'),
    '正式推演 prompt 仍收到真实外交指标');
  const seen = overviewLines(overview), asked = overviewLines(ctx.prompt.tp);
  console.log('[official-start-relations]', JSON.stringify({ requested, sid, sourcePairs:seeds.length, rawArtifact:oldRow && { from:oldRow.from, to:oldRow.to, value:oldRow.value },
    legacyKeys:Object.keys(g.rels), overview:seen, prompt:asked, preservedCharPair:linked ? [linked.from,linked.to] : null,
    charSeedCount:[...list.values()].filter(ch=>ch.relations && Object.keys(ch.relations).length).length,
    sourceLast:[lastMaterialized.from,lastMaterialized.to,from?.name,to?.name,!!from?.relations?.[lastMaterialized.to],!!to?.relations?.[lastMaterialized.from]], matrix:[matrix.from,matrix.to,matrix.value], network }));
  assert.ok(linked,'实际双人关系仍进入人物表两端');
  if (controls) {
    const kept = reload && requested !== 'old-pair';
    const keys = Object.keys(g.rels);
    assert.deepEqual(keys, kept ? [name,'undefined'] : [name], '只清理确定的无名剧本污染；不得移除独立命名值');
    assert.equal(g.rels[name].value,42);
    assert.deepEqual(seen, kept ? ['  '+name+':42','  undefined:'+lastMaterialized.value] : ['  '+name+':42']);
    assert.deepEqual(asked,seen);
  } else {
    assert.equal(Object.hasOwn(g.rels,'undefined'),false, '开局不能把没有名称的双人种子写进旧式关系表');
    assert.ok(!seen.some(line=>/^  undefined:/.test(line)) && !asked.some(line=>/^  undefined:/.test(line)),
      '实际概况和推演 prompt 不应含 undefined 指标');
  }
  assert.equal(network,0,'不应访问任何真实 API');
}
// 普通 CI 不在两个并发槽上再开三个完整大剧本。用三份红例里的
// 最后一行跑小局，同样经过 doActualStart、fullLoadGame、buildAIContext 和 SC1。
async function ci() {
  const c = start.loadGame(null);
  let network = 0;
  c.fetch = async () => { network++; throw Error('offline relation test'); };
  c.P.ai.key = c.P.ai.url = c.P.ai.model = '';
  if (c.TM_SaveDB) c.TM_SaveDB.save = async () => true;
  const seedPairs = [
    {from:'曹文诏',to:'洪承畴',value:58},
    {from:'黄潜厚',to:'黄潜善',value:80},
    {from:'大彝震',to:'大延广',value:25}
  ];
  const scene = {
    id:'mini-rel-overview', name:'双人关系小局', isFullyDetailed:true, aiAutoEnrich:false, keju:{tiers:[]},
    playerInfo:{characterId:'mini-player',characterName:'主人翁',factionName:'甲方'},
    characters:[{id:'mini-player',name:'主人翁',isPlayer:true,faction:'甲方'}].concat(
      seedPairs.flatMap(({from,to},i)=>[{id:'ma-'+i,name:from,faction:'甲方'},{id:'mb-'+i,name:to,faction:'乙方'}])),
    factions:[{id:'mini-a',name:'甲方',isPlayer:true,leader:'主人翁'},{id:'mini-b',name:'乙方',leader:'洪承畴'}],
    factionRelations:[{from:'甲方',to:'乙方',value:-47,type:'敌对'}],
    relations:[...seedPairs,{name,value:42},{name:'  ',value:70}]
  };
  c.P.scenarios.push(scene);
  c.doActualStart(scene.id);
  for (let i=0;i<100&&!c.__entered;i++) await new Promise(r=>setTimeout(r,20));
  assert.ok(c.__entered && c.GM.sid===scene.id, '小局须走真正的开局');
  assert.deepEqual(Object.keys(c.GM.rels),[name]);
  const pairState = () => seedPairs.map(({from,to})=>{
    const a=c.GM.chars.find(ch=>ch.name===from), b=c.GM.chars.find(ch=>ch.name===to);
    assert.ok(a?.relations?.[to]?._fromScenario && b?.relations?.[from]?._fromScenario,'每卷双人原型都必须双向分发');
    return snapshot([a.relations[to],b.relations[from]]);
  });
  const pairsBefore = pairState();
  const see = async keys=>{
    const prompt = { input:{ edicts:[],xinglu:[],memRes:[],oldVars:{},timeRatio:1 }, prompt:{} };
    await c.TM.Endturn.AI.prompt.build(prompt);
    const over=c.buildAIContext(true);
    assert.deepEqual(overviewLines(over),keys);
    assert.deepEqual(overviewLines(prompt.prompt.tp),keys);
    assert.ok(over.includes('甲方 → 乙方：敌对(-47)'),'真正的外交矩阵仍在');
  };
  await see(['  '+name+':42']);
  // 三种旧档经过同一个生产读档入口。只有当前剧本里那个无名双人错行可清。
  for (const [seed,claim,keep] of [[seedPairs[0],{sid:scene.id,value:seedPairs[0].value+5},false],
      [seedPairs[1],{sid:scene.id,name:'undefined'},true],[seedPairs[2],{sid:'another-scene'},true],
      [seedPairs[2],{sid:scene.id,to:'同剧本其他两人'},true]]) {
    const world = c.GM;
    const detached = c._buildSaveState({format:'idb',detach:true});
    detached.GM.rels.undefined = {...seed,...claim};
    if (!keep) detached.P.relations = (detached.P.relations || []).filter(r=>r.sid!==scene.id);
    const encoded=JSON.stringify(detached);
    await c.fullLoadGame({gameState:JSON.parse(encoded)}, {source:'mini-relations-smoke'});
    assert.notEqual(c.GM,world);
    assert.deepEqual(pairState(),pairsBefore);
    assert.equal(Object.hasOwn(c.GM.rels,'undefined'),keep);
    assert.deepEqual(snapshot(JSON.parse(encoded).GM.rels.undefined),{...seed,...claim});
    await see(keep ? ['  '+name+':42','  undefined:'+seed.value] : ['  '+name+':42']);
  }
  assert.equal(network,0);
}
(requested === 'ci' ? ci() : scenario()).then(() => console.log('[smoke-start-relations-overview] PASS '+requested))
  .catch(e=>{ console.error('[smoke-start-relations-overview] FAIL '+e.stack); process.exitCode=1; })
  .finally(()=>start.stop());
