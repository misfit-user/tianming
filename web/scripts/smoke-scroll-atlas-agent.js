#!/usr/bin/env node
/* No network, no paid model. Run with --quick for the synthetic-only set. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const Mem=require('../preview/scroll-atlas-memory.js');
const M=require('../preview/scroll-atlas-model.js'),A=require('../preview/scroll-atlas-agent.js'),X=require('../preview/scroll-atlas-exchange.js');
const clone=q=>JSON.parse(JSON.stringify(q)),hash=q=>crypto.createHash('sha256').update(JSON.stringify(q)).digest('hex');
let count=0;
const pass=name=>console.log('PASS',++count,name);
const blank={factions:[{id:'court',name:'朝廷',capital:'京师'},{id:'frontier',name:'边镇',capital:'边城'}],
  playerInfo:{factionName:'朝廷',factionId:'court'},adminHierarchy:[{id:'admin_capital',name:'京畿',level:'直辖',children:[]}],
  map:{source:'scenario-editor-reset-starter',regions:[{id:'reg_capital',name:'京师',ownerKey:'朝廷',adminBinding:'京畿',troops:12000}]}};
const request='按本卷势力生成起始地图；从京师分出临海县并新设东海道；临海县地形改为沿海；校验地图；保存本卷；导出剧本';
function reversible(sc,result){
  assert.deepEqual(M.copyFrom(result.next,sc,result.paths),sc);
  assert.deepEqual(M.copyFrom(sc,result.next,result.paths),result.next);
  assert.deepEqual(M.audit(result.next).problems,[]);
  return result.next;
}
function apply(sc,task,ctx={}){
  const original=hash(sc),plan=A.prepare(sc,task,ctx),tx=M.plan(sc,plan.command);
  assert.equal(original,hash(sc));return reversible(sc,tx);
}
function provider(input,log=[]){
  return async (messages,tools)=>{
    const name=tools[0].name;
    log.push({name,data:name==='readAtlas'?null:JSON.parse(messages.at(-1).toolResults[0].content)});
    return {toolCalls:[{name,id:'fixture'+log.length,input:name==='readAtlas'?{}:input}]};
  };
}
async function exchange(sc,raw,adds=true){
  const file=await X.read(sc,raw),bindings=adds?file.owners.filter(x=>!x.match).map(r=>({from:r.id,create:true})):[];
  const plan=X.preview(sc,file,bindings);
  assert.throws(()=>X.plan({...sc},plan.command),/原卷/);
  const tx=X.plan(sc,plan.command);assert.deepEqual(tx.rows,plan.rows);
  X.discard(file);assert.throws(()=>X.plan(sc,plan.command),/变化/);
  return tx;
}
(async()=>{
  {
    const points=Object.freeze(Array.from({length:20002},(_,i)=>[i%100,i%37]));
    const map={regions:[{id:'county',points,data:{title:'旧名'}}]};
    const sc={map,mapData:clone(map)},before=hash(sc);
    Mem.compact(sc);
    const next=Mem.clone(sc,clone);
    assert.equal(hash(next),before);
    assert.notEqual(next.map,sc.map);assert.notEqual(next.map.regions[0],map.regions[0]);
    assert.notEqual(next.map.regions[0].data,map.regions[0].data);
    assert.equal(next.map.regions[0].points,points);assert.equal(next.mapData.regions[0].points,points);
    assert.ok(Object.isFrozen(points[0]));assert.throws(()=>{next.map.regions[0].points[12][0]=0;},TypeError);
    next.map.regions[0].data.title='新名';assert.equal(hash(sc),before);
    const restored=structuredClone(sc);
    assert.equal(Object.isFrozen(restored.map.regions[0].points),false);
    Mem.compact(restored);
    assert.equal(Mem.clone(restored,clone).mapData.regions[0].points,restored.map.regions[0].points);
    const dirty=clone(sc);dirty.map.regions[0].points[0]=[7,{note:'保留'}];Object.freeze(dirty.map.regions[0].points);
    const draft=Mem.clone(dirty,clone);
    assert.notEqual(draft.map.regions[0].points,dirty.map.regions[0].points);
    assert.notEqual(draft.map.regions[0].points[0][1],dirty.map.regions[0].points[0][1]);
    assert.equal(hash(draft),hash(dirty));
    pass('dense map: validated frozen geometry only; mutable fields and malformed rails detached, IDB read-back safe');
  }
  for(let n=1;n<=24;n++){
    const sc={factions:Array.from({length:n},(_,i)=>({id:'f'+i,name:'势力'+i}))};
    const out=apply(sc,'按本卷势力生成起始地图');
    assert.equal(out.map.regions.length,n);assert.equal(M.jurisdictions(out).cells.size,n);
  }
  pass('1–24 faction seeds: regions, adjacency, admin bindings and full undo/redo');
  const log=[],first=await A.run(blank,request,{}, {auto:true,model:true,caller:provider({operations:[{kind:'blueprint'}]},log)});
  assert.equal(first.auto,true);assert.deepEqual(first.actions,['verify','save','projectExport']);
  assert.deepEqual(log.map(t=>t.name),['readAtlas','proposeAtlasChanges']);
  assert.ok(log[1].data.canBlueprint);assert.ok(!JSON.stringify(log).includes('troops'));
  const s=reversible(blank,M.plan(blank,first.command)),c=s.map.regions[2];
  assert.equal(c.name,'临海县');assert.equal(c.terrain,'沿海');assert.equal(c.circuitName,'东海道');
  assert.equal(s.map.regions[0].troops,12000);pass('one approved blueprint with stage-local references and local-only outputs');
  const a=apply(s,'从京师分出安定县；安定县改隶东海道；安定县地形改为山地');
  assert.equal(M.jurisdictions(a).cells.get(a.map.regions[3].id).parent.node.name,'东海道');
  const f=apply(a,'安定县归边镇；安定县更名为安北县');
  assert.equal(M.jurisdictions(f).cells.get(a.map.regions[3].id).rootKey,'frontier');
  pass('split, reparent, owner shift and rename keep administrative leaves live');
  for(const task of ['删除安定县','把安定县并入京师']){
    const op=await A.run(a,task,{}, {auto:true});assert.equal(op.auto,false);
    const merged=reversible(a,M.plan(a,op.command));assert.equal(merged.map.regions.length,3);
  }
  const protect={...a,armies:[{location:'安定县'}]};
  assert.throws(()=>A.prepare(protect,'删除安定县'),/依赖/);
  assert.throws(()=>A.prepare(a,'删除京师'),/依赖|治所/);
  assert.throws(()=>A.prepare(a,'把安定县并入临海县'),/共享/);
  assert.throws(()=>A.prepare(a,'把安定县并入边城'),/同一势力/);
  pass('merge and delete force review even in auto mode; references, non-neighbours and foreign targets refused');
  const hand=apply(a,'朝廷新绘西海道/明山县：10:10 22:10 22:22 10:22');
  assert.equal(hand.map.regions.length,5);
  assert.throws(()=>A.prepare(a,'朝廷新绘西海道/明山县：10:10 22:22 22:10 10:22'),/交叉/);
  assert.throws(()=>A.prepare(a,'朝廷新绘西海道/明山县：10:10 2200:22 22:10'),/图幅/);
  pass('bounded explicit drawing through the same polygon validator');
  const ambiguous=clone(a);ambiguous.map.regions[3].name='临海县';
  assert.throws(()=>A.prepare(ambiguous,'临海县划归边镇'),/不唯一/);
  assert.equal(A.parse(ambiguous,'#'+c.id+'划归边镇')[0].id,c.id);
  const bad=hash(a);
  assert.throws(()=>A.prepare(a,'京师更名为京城；安定县划归陌生势力'),/未找到/);
  assert.throws(()=>M.plan(a,{kind:'atlasBatch',operations:[{kind:'cell',id:c.id,values:{name:'新名'}},{kind:'cell',id:c.id,values:{path:'characters'}}]}));
  assert.equal(hash(a),bad);pass('ambiguous labels and invalid tails cannot partially commit');
  const valid={kind:'cell',id:c.id,ownerId:'frontier'};
  for(const operations of [[{...valid,path:'characters.0'}],[{...valid,id:'reg_capital'}],[{...valid,name:'擅改'}],[{kind:'remove',id:c.id}]]){
    await assert.rejects(A.run(a,'临海县划归边镇',{}, {model:true,auto:true,caller:provider({operations})}));
  }
  const abort=new AbortController();
  await assert.rejects(A.run(a,'临海县划归边镇',{}, {signal:abort.signal,progress:()=>abort.abort()}),/已停止/);
  await assert.rejects(A.run(a,'校验地图',{}, {current:()=>false}),/作废/);
  assert.equal(hash(a),bad);pass('provider cannot substitute targets, paths, names, or deletions; stale and cancelled tasks blocked');
  const inspected=await A.run(a,'查看省道东海道');
  assert.ok(inspected.readOnly);assert.ok(inspected.report.items.some(x=>x.id===c.id));
  assert.ok((await A.run(a,'校验地图')).report.audit.ok);
  assert.ok((await A.run(a,'导入地图')).choose);
  await assert.rejects(A.run(a,'导入地图；删除临海县'),/单独/);
  pass('query, validation and user file selection have no implicit mutations');
  const a0=c.id,b0=c.neighbors[0],route={kind:'route',id:a0,to:b0,values:{hasPostRoad:true,name:'临海驿路'}};
  const assigned=reversible(s,M.plan(s,route));
  assigned.map.roads[0].note='DO_NOT_EXPORT';
  assigned.map.roads[0].historicalStatus='DO_NOT_EXPORT';
  const dupe=clone(assigned);dupe.map.roads.push({...dupe.map.roads[0],from:b0,to:a0});
  assert.equal(M.audit(dupe).ok,false);
  assert.throws(()=>M.plan(assigned,{...route,to:a0}),/双向/);
  assert.throws(()=>M.plan(assigned,{...route,values:{distance:21}}));
  assert.throws(()=>M.plan(assigned,{...route,values:{name:'<i>'}}));
  for(const legacy of [true,false]){
    const roads=X.exportMap(assigned,legacy);assert.ok(!JSON.stringify(roads).includes('DO_NOT_EXPORT'));
    assert.equal(roads.roads[0].name,'临海驿路');
    const adopted=reversible(s,await exchange(s,roads));
    assert.equal(adopted.map.roads[0].hasPostRoad,true);
    assert.equal(adopted.map.roads[0].name,'临海驿路');
    assert.equal(reversible({factions:[]},await exchange({factions:[]},roads)).map.roads[0].name,'临海驿路');
    const legacyFile=clone(roads);delete legacyFile.roads;
    assert.equal((await exchange(assigned,legacyFile)).paths.length,0);
    const bad=r=>({...roads,roads:[{...roads.roads[0],...r}]});
    for(const patch of [{from:'missing'},{type:'sea'},{type:'invalid'},{distance:-2},{name:'<>名称'},{hasPostRoad:'true'}])
      await assert.rejects(X.read(s,bad(patch)),/通路/);
    await assert.rejects(X.read(s,{...roads,roads:dupe.map.roads}),/重复/);
    await assert.rejects(exchange(s,bad({distance:5})),/里程/);
    await assert.rejects(exchange(s,bad({id:'assumed'})),/编号/);
  }
  assert.throws(()=>A.prepare(assigned,'删除临海县'),/通路|交通|依赖/);
  pass('road edits share history: history-free legacy reuse, post road, named routes, invalid pairs, type, identifier and distance refused');
  const fixture=clone(s);
  fixture.characters=[{name:'DO_NOT_EXPORT'}];fixture.map.regions[0].data.privateMemo='DO_NOT_EXPORT';
  fixture.factions[0].backstory='DO_NOT_EXPORT';fixture.apiSettings={placeholder:'DO_NOT_EXPORT'};
  for(const legacy of [false,true]){
    const raw=X.exportMap(fixture,legacy);
    assert.ok(!JSON.stringify(raw).includes('DO_NOT_EXPORT'));
    assert.equal((await exchange(s,raw)).paths.length,0);
    const imported=await exchange({factions:[]},raw);
    reversible({factions:[]},imported);assert.equal(imported.next.factions.length,2);
    const target=(raw.regions||raw.divisions).find(x=>x.name==='临海县');target.name='海州';target.factionId='frontier';
    const changed=await exchange(s,raw);reversible(s,changed);assert.equal(changed.next.map.regions[2].name,'海州');
    pass((legacy?'legacy':'native')+' isolated map: no private data, exact no-op, reusable, reversible and scoped');
  }
  const file=X.exportMap(s),broken=clone(file);broken.regions[2].id=broken.regions[1].id;
  await assert.rejects(X.read(s,broken),/重复/);
  await assert.rejects(X.read(s,{...file,characters:[]}),/完整剧本/);
  const invalid=clone(file);invalid.regions[0].geometry.coordinates[0][1][0]=-5;
  await assert.rejects(X.read(s,invalid),/越界/);
  const missing=clone(file);missing.regions[0].factionId='none';
  await assert.rejects(exchange(s,missing,false),/唯一势力/);
  const mismatch=clone(file);mismatch.regions[0].circuitName='空名';
  await assert.rejects(X.read(s,mismatch),/不一致/);
  const divergent=clone(file);divergent.regions[0].neighbors=[];
  await assert.rejects(X.read(s,divergent),/接壤/);
  pass('invalid bindings, geometry, neighbours and mistaken full scenarios fail closed');
  if(!process.argv.includes('--quick')){
    const root=path.resolve(__dirname,'../../scenarios'),files=fs.readdirSync(root).filter(f=>f.includes('官方')&&f.endsWith('.json'));
    assert.equal(files.length,3);
    for(const file of files){
      const sc=JSON.parse(fs.readFileSync(path.join(root,file))),signature=hash(sc);
      Mem.compact(sc);assert.equal(hash(sc),signature);
      const idx=M.index(sc),j=M.jurisdictions(sc,idx);
      assert.equal(idx.cells.length,j.cells.size);assert.equal(idx.slices.size,j.slices.size);
      if(idx.byId.has('ming-01-p02')){
        const region=idx.byId.get('ming-01-p02')[0],target='fac_mp9rsc3f4r9co';
        const ctx={picked:['ming-01-p02','ming-01-p01'],pickOwner:region.owner,circuitId:region.slice.id};
        const task='所选州县划归「后金」；所选州县地形改为丘陵；校验地图';
        const preview=A.prepare(sc,task,ctx),data=A.inventory(sc,task,ctx);
        assert.equal(preview.rows.length,4);assert.equal(preview.report.audit.ok,true);
        assert.deepEqual(data.selectedCellIds,ctx.picked);assert.deepEqual(data.allowedFields,['ownerId','terrain']);
        assert.deepEqual(data.cells.map(c=>c.id).sort(),[...ctx.picked].sort());
        const operations=ctx.picked.map(id=>({kind:'cell',id,ownerId:target,terrain:'丘陵'}));
        const log=[],call=ops=>A.run(sc,task,ctx,{auto:true,model:true,caller:provider({operations:ops},log)});
        const plan=await call(operations);assert.equal(plan.auto,true);assert.deepEqual(plan.command,preview.command);
        assert.deepEqual(log.map(r=>r.name),['readAtlas','proposeAtlasChanges']);assert.deepEqual(log[1].data.selectedCellIds,ctx.picked);
        const next=reversible(sc,M.plan(sc,plan.command)),changed=M.index(next);
        for(const id of ctx.picked){const record=changed.byId.get(id)[0];assert.equal(record.owner,target);assert.equal(record.r.terrain,'丘陵');}
        for(const c of idx.cells)if(!ctx.picked.includes(c.id))assert.deepEqual(changed.byId.get(c.id)[0].r,c.r);
        for(const bad of [[operations[0]],[operations[1],operations[1]],[...operations,{kind:'cell',id:'ming-01-p03',ownerId:target}],
          [{...operations[0],name:'局外'},operations[1]],[{...operations[0],terrain:'山地'},operations[1]]]){
          await assert.rejects(A.run(sc,task,ctx,{auto:true,model:true,caller:provider({operations:bad})}));
        }
        for(const bad of [{picked:[]},{picked:[...ctx.picked,ctx.picked[0]]},{picked:['missing']},{pickOwner:target},
          {circuitId:'other'},{picked:Array.from({length:65},(_,i)=>String(i))}]){
          assert.throws(()=>A.prepare(sc,task,{...ctx,...bad}));
        }
        assert.throws(()=>A.prepare(sc,'保定府划归「后金」',ctx));
        assert.throws(()=>A.prepare(sc,'所选州县更名为京师',ctx));
        assert.equal(hash(sc),signature);
        pass('actual two-county picker + local and tool-backed batch; stale, extra, omitted, duplicate or substituted edits rejected');
      }
      const chosen=idx.cells.find(c=>M.circuitOptions(sc,idx,c,j).rows.length);
      const target=M.circuitOptions(sc,idx,chosen,j).rows[0],owner=[...idx.factions.values()].find(f=>!f.why&&f.id!==chosen.owner&&idx.realms.has(f.id));
      const terrain=M.terrainOptions(idx).find(t=>t!==chosen.r.terrain);
      const task='#'+chosen.id+'改隶#'+target.id+'；#'+chosen.id+'划归#'+owner.id+'；地形改为'+M.terrainLabel(terrain)+'；改名为'+chosen.label+'新志；校验地图';
      const plan=A.prepare(sc,task),tx=M.plan(sc,plan.command);
      const c2=M.index(tx.next).byId.get(chosen.id)[0];
      assert.equal(c2.owner,owner.id);assert.equal(c2.slice.id,target.id);
      assert.equal(c2.r.terrain,terrain);assert.equal(c2.label,chosen.label+'新志');
      assert.equal(M.index(M.copyFrom(tx.next,sc,tx.paths)).byId.get(chosen.id)[0].label,chosen.label);
      assert.throws(()=>A.prepare(sc,'删除#'+chosen.id));
      for(const legacy of [false,true]){
        const raw=X.exportMap(sc,legacy);assert.ok(!JSON.stringify(raw).includes('"playerInfo"'));
        assert.equal((await exchange(sc,raw)).paths.length,0);
        const fresh=await exchange({factions:[]},raw);
        assert.equal(M.jurisdictions(fresh.next).cells.size,idx.cells.length);
        assert.equal(fresh.audit.ok,true);
        assert.deepEqual(M.mapRoads(M.index(fresh.next)),M.mapRoads(idx));
        assert.ok(raw.roads.length>0&&raw.roads.every(r=>!('historicalStatus' in r)&&!('note' in r)));
      }
      pass(file.slice(0,2)+'· official graph, protected accounts, multi-edit, both format round trips and reused base');
    }
  }
  console.log('PASS total',count);
})().catch(e=>{console.error(e);process.exitCode=1;});
