'use strict';
const assert = require('assert').strict;
const { world, land, fac, person, write, load } = require('./lib-faction-ledger-fixture');
let passed = 0, failed = 0;
async function test(label, f) {
  try { await f(world()); passed++; }
  catch (e) { console.error('FAIL ' + label + ': ' + e.message.slice(0, 310)); failed++; }
}
function snapshot(c) { return JSON.stringify([c.GM, c.events, c.memories]); }
async function run() {

  const fs=require('fs'),path=require('path');
  const file=path.join(__dirname,'../../scenarios/晚唐·开成五年（官方）.json');
  const s=JSON.parse(fs.readFileSync(file,'utf8'));
  function start(c) {
    c.GM.facs=structuredClone(s.factions);c.GM.eraState=structuredClone(s.eraState);
    c.P.playerInfo=structuredClone(s.playerInfo);c.GM.playerInfo=structuredClone(s.playerInfo);
    c.GM.adminHierarchy=structuredClone(s.adminHierarchy);
    c.buildIndices();
    const v='唐·魏博镇';
    assert.equal(c.establishVassalage(v,'唐朝廷','fanzhen'),true);
    assert.equal(c.setVassalTerms(v,{tributeRate:.20}),true);
    return v;
  }
  function records(h) {
    const found=[];
    function visit(xs) { for(const d of xs || []) {
      if(d.autonomy?.type==='fanzhen'&&!d.autonomy.suzerain)found.push([d.name,d.autonomy]);
      visit(d.children);visit(d.divisions);
    }}
    Object.values(h).forEach(b=>visit(b.divisions));return found;
  }
  for (const [action,holder,kind] of [['conquer_as_prefecture','','zhixia'],['tusi_to_liuguan','','zhixia'],
    ['abolish_fief','','zhixia'],['enfeoff_tusi','唐·魏博镇','jimi'],['enfeoff_tusi','唐·魏博镇','zero']]) {
    await test('实档魏博 '+action+' 直辖或同名明确授封不再被改贡盖掉 '+kind, async c=>{
      const v=start(c), get=()=>c.GM.adminHierarchy[v].divisions[0].autonomy;
      const original=records(s.adminHierarchy);
      assert.equal(original.length,24);assert.deepEqual(records(c.GM.adminHierarchy),original);
      const ac={action,holder,division:'魏博',titleName:'亲授都督',loyalty:73,tributeRate:kind==='zero'?0:.09};
      await write(c,{autonomy_changes:[ac]});
      assert.equal(get().type,kind==='zero'?'jimi':kind);
      if(holder)assert.deepEqual([get().holder,get().loyalty,get().tributeRate,get().titleType],[holder,73,ac.tributeRate,'亲授都督']);
      const was=JSON.stringify(get());
      assert.equal(c.setVassalTerms(v,{tributeRate:.25}),true);assert.equal(JSON.stringify(get()),was);
      assert.equal(c.breakVassalage(v),true);assert.equal(JSON.stringify(get()),was);
      c.applyAutonomyToAllDivisions();assert.equal(JSON.stringify(get()),was);
      assert.deepEqual(records(c.GM.adminHierarchy),original);
    });
  }

  console.log(require('path').basename(__filename) + ': ' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exitCode = 1;
}
run().catch(error => { console.error(error); process.exitCode = 1; });
