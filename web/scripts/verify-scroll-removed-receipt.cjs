'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const s=fs.readFileSync(path.join(process.argv[2]||path.resolve(__dirname,'..'),'preview','scroll-agent-dock.js'),'utf8');
const a=s.indexOf('    function click(event)'),b=s.indexOf('    // 只有空白会话',a);assert(a>=0&&b>a);
let loc=[],notes=[],seen=[];
const run=new Function('h',`
const {note,onReveal}=h;
const mounted=()=>true,desktopControls=()=>false;
${s.slice(a,b)}
return click;
`)({note:v=>notes.push(v),onReveal:p=>{loc.push(p);return true}});
function click(op, applied, group=false,rejected=false) {
  const row={classList:{contains:k=>k==='rejected'&&rejected},querySelector:s=>s==='.ch-op.'+op ? true : null,closest:s=>s==='.applied'&&applied?{}:null};
  const link={dataset:{revealPath:'characters.1'},closest:s=>s==='.ch-ent'&&!group?row:s==='.tm-aa-diff-group'&&group?{querySelector:()=>row}:null};
  run({target:{closest:()=>link},preventDefault:()=>seen.push('prevented'),stopPropagation:()=>seen.push('stopped')});
}
click('rm',true);click('rm',true,true);
assert.equal(loc.length,0);assert.equal(notes.length,2);assert.match(notes[0],/已删除.*删除回执/);
assert.deepEqual(seen,['prevented','stopped','prevented','stopped']);
click('rm',true,false,true);assert.match(notes[2],/未采纳/);assert.equal(loc.length,0);
click('rm',false);click('edit',true);assert.deepEqual(loc,['characters.1','characters.1']);
console.log('PASS: 已采纳删除不沿旧下标跳到别人；待审删除和已采纳修改仍可定位。');
