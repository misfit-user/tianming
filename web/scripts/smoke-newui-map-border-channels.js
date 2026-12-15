'use strict';
// Compare both RG8 channels byte-for-byte with a complete distance-field
// rebuild. Default: small exhaustive fixture. --full: production 2100x1540.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const dir = path.join(__dirname, '../ui/scene/map');
const full = process.argv.includes('--full');
let src = fs.readFileSync(path.join(dir, 'terrain.js'), 'utf8').replace(/^import .*?;$/m, '');
if (!full) src=src.replace('const W = 2100;', 'const W = 32;').replace('const H = 1540;', 'const H = 24;');
src=src.replace('export function realmBorderDistance(ids, regionRealm) {',
  'export let calls=0; export function realmBorderDistance(ids, regionRealm) { calls++;');
const scene = fs.readFileSync(path.join(dir, 'index.js'), 'utf8');
assert.match(scene,/if \(writeBorders\(ids, regionRealm, regionCircuit, borderTex.image.data\)\) borderTex.needsUpdate = true;/);
assert.match(scene,/lines\?\.setPolitics\(realmByRegion\)/);
assert.match(scene,/applyPolitics\(\);\s+labels.setData\(labelData\(\)\);/);
(async()=>{
  const api=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
  const {createBorderWriter,realmBorderDistance,W,H}=api;
  const write=createBorderWriter(),n=W*H;
  const pixels=()=>new Uint8Array(n*2);
  function buildIds(reverse=false) {
    const w=W*2,h=H*2,data=new Uint16Array(w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const land=1+(x>=W?1:0)+(y>=H?2:0);
      data[y*w+x]=x>W*0.95&&x<W*1.05&&y>H*0.9&&y<H*1.1 ? 0 : reverse?5-land:land;
    }
    return {data,width:w,height:h};
  }
  let ids=buildIds(),buf=pixels();
  const reference=pixels(),rows=[];
  function check(name,a,b,expected) {
    const former=api.calls, t=performance.now();
    const dirty=write(ids,a,b,buf);
    const elapsed=performance.now()-t,calls=api.calls-former;
    const start=performance.now();
    const top=realmBorderDistance(ids,a),bottom=realmBorderDistance(ids,b);
    for(let i=0;i<n;i++){
      reference[i*2]=Math.min(255,Math.round(top[i]*4));
      reference[i*2+1]=Math.min(255,Math.round(bottom[i]*4));
    }
    const original=performance.now()-start;
    assert.equal(Buffer.compare(buf,reference),0,name+' differs');
    assert.equal(dirty,calls!==0);
    if(expected!=null)assert.equal(calls,expected,name);
    rows.push({name,calls,original,elapsed});
  }
  const v=(...a)=>Int16Array.of(-1,...a);
  const A=v(1,1,2,2),B=v(1,2,1,2),C=v(1,1,1,2);
  check('initial',A,B,2);
  check('identical',A,B,0);
  check('renumber',v(3,3,0,0),v(9,8,9,8),0);
  check('realm-only',C,B,1);
  check('circuit-only',C,A,1);
  check('new-faction',v(1,1,4,2),B,2);
  check('unowned',v(1,1,-1,2),B,1);
  const changed=v(1,1,4,2);check('recover',changed,B,1);
  changed[2]=4;check('same-input-object-edited',changed,B,1);
  ids=buildIds(true);check('new-id-map',changed,B,2);
  buf=pixels();check('new-texture',changed,B,2);
  if(!full){
    for(let j=0;j<81;j++){
      const tags=v(...[0,1,2,3].map(i=>Math.floor(j/3**i)%3-1));
      check('partition-'+j,tags,B);
      check('repeat-'+j,tags.slice(),B,0);
    }
  }
  if(full)console.log(JSON.stringify({W,H,rows}));
  console.log('PASS '+rows.length+' dual-channel comparisons, '+buf.length+' bytes per comparison');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
