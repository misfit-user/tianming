#!/usr/bin/env node
'use strict';
// Run the real Pages bundler with a small classic-script index, then the real
// recorder against the staged files and against the original source files.
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const vm=require('node:vm'), {spawnSync}=require('node:child_process');
const ROOT=path.join(__dirname,'../..');
const RECORDER=fs.readFileSync(path.join(ROOT,'web/tm-turn-recorder.js'),'utf8');
const GAME=[
  'function rollAudience(){ return Math.random(); }',
  'function rollCourier(){ return Math.random(); }',
  'function rollGame(order){ return order.map(k => k ? rollAudience() : rollCourier()); }'
].join('\n');
const draws=[1,0,1], picked=[0.12,0.34,0.56], different=[0.71,0.82,0.93];
const plain=x=>JSON.parse(JSON.stringify(x));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tm-pages-recorder-'));
function runStages(entry,emptyStack,values) {
  let i=0;
  const document={scripts:entry.map(f=>({src:'https://local.invalid/'+f.name+'?v=fixed'})),currentScript:null};
  const c={document,console:{warn(){},error(){}},nextDraw:()=>values[i++],GM:{turn:4}};
  c.window=c;vm.createContext(c);
  vm.runInContext('Math.random=nextDraw;'+ (emptyStack ? 'Error.captureStackTrace=undefined;' : ''),c);
  entry.forEach((f,index) => {
    document.currentScript=document.scripts[index];
    vm.runInContext(f.code,c,{filename:f.name});
  });
  document.currentScript=null;
  const r=c.TM.TurnRecorder;
  return {
    c,r,pulls:()=>i,
    record(){
      r.begin(); const outcome=plain(c.rollGame(draws));r.finish('failed');
      return {outcome,tape:plain(r.last())};
    },
    replay(tape,order=draws,dice){
      r.replay(tape,dice?{dice}:undefined);r.begin();
      const result=plain(c.rollGame(order));r.finish('failed');
      return {result,report:plain(r.replayReport())};
    }
  };
}
function staged() {
  fs.writeFileSync(path.join(dir,'index.html'),'<script src="tm-turn-recorder.js"></script>\n<script src="game-dice.js"></script>');
  fs.writeFileSync(path.join(dir,'tm-turn-recorder.js'),RECORDER);
  fs.writeFileSync(path.join(dir,'game-dice.js'),GAME);
  const packed=spawnSync(process.execPath,[path.join(ROOT,'scripts/bundle-pages-scripts.cjs'),'--target',dir],{encoding:'utf8'});
  assert.equal(packed.status,0,packed.stdout+'\n'+packed.stderr);
  const html=fs.readFileSync(path.join(dir,'index.html'),'utf8');
  const files=Array.from(html.matchAll(/<script src="([^"]+)"/g),m=>m[1]);
  assert.equal(files.length,1,'both classic sources are really in the same output script');
  assert.match(files[0],/^tm-pages-bundle-\d+\.[a-f0-9]+\.js$/);
  return files.map(name=>({name,code:fs.readFileSync(path.join(dir,name),'utf8')}));
}
try {
  const pages=staged();
  const source=[{name:'tm-turn-recorder.js',code:RECORDER},{name:'game-dice.js',code:GAME}];
  for(const textual of [false,true]){
    const A=runStages(source,textual,picked), sourceTape=A.record();
    const A2=runStages(source,textual,different), sameSource=A2.replay(sourceTape.tape,[0,1,1]);
    assert.deepEqual(sameSource.result,[0.34,0.12,0.56]);
    assert.equal(sameSource.report.dice.mode,'site');
    assert.equal(A2.pulls(),0);

    const B=runStages(pages,textual,picked), pageTape=B.record();
    assert.deepEqual(pageTape.outcome,picked);
    const B2=runStages(pages,textual,different), samePages=B2.replay(pageTape.tape,[0,1,1]);
    assert.deepEqual(samePages.result,[0.34,0.12,0.56],'same artifact uses distinct true game call sites, even with reordered draws');
    assert.equal(samePages.report.dice.mode,'site');
    assert.equal(samePages.report.dice.miss,0);
    assert.equal(B2.pulls(),0);
    assert.equal(pageTape.tape.sites.length,2);
    assert.deepEqual(pageTape.tape.diceSiteLayout.assets,[pages[0].name]);

    const C=runStages(source,textual,different), cross=C.replay(pageTape.tape);
    assert.deepEqual(cross.result,picked,'Pages to source remains useful rather than drawing from live randomness');
    assert.equal(cross.report.dice.mode,'seq');
    assert.equal(cross.report.dicePolicy.precision,'order-only');
    assert.match(cross.report.dicePolicy.warning,/不能保证/);
    assert.equal(C.pulls(),0);
    assert.throws(()=>C.r.replay(pageTape.tape,{dice:'site'}),/--dice seq/);
    const D=runStages(source,textual,different);
    const legacy=plain(pageTape.tape);
    delete legacy.diceSiteLayout;
    assert.deepEqual(D.replay(legacy).result,picked,'older v3 Pages tapes can still replay their real sequence');
    assert.equal(D.pulls(),0);

    const E=runStages([...pages,{name:'tm-pages-bundle-3.0123abcd.js',code:''}],textual,different);
    assert.equal(E.replay(pageTape.tape).report.dice.mode,'seq','another artifact in the Pages layout prevents a same-layout claim');
    assert.equal(E.pulls(),0);
    const F=runStages(pages,textual,different);
    assert.equal(F.replay(sourceTape.tape).report.dice.mode,'seq','source to Pages is also only sequential');
    assert.equal(F.pulls(),0);
  }
  console.log('PASS real Pages esbuild bundle, V8 and textual stacks: 3/3 same-site after reordering, 3/3 cross-build by sequence, no native draws');
} finally { fs.rmSync(dir,{recursive:true,force:true}); }
