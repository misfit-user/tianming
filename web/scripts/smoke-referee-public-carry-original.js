'use strict';
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {scripted}=require('./verify-referee-turn-official');
const {screen,find}=require('./smoke-referee-annal-evidence');
const {restoreFixture}=require('./smoke-referee-portable-memos');
const clone=x=>JSON.parse(JSON.stringify(x)),wire=JSON.stringify;
const named={id:'signal:canal-a',title:'同名复核',description:'北段原件：甲册丈量尚待核实。',status:'pending',visibility:'public',raisedTurn:1};
const second={...named,id:'signal:canal-b',description:'南段原件：乙册仍缺核笔。'};
const hidden={...named,id:'signal:canal-hidden',description:'限臣私件不可展示。',visibility:'private'};
function links(p){
  const leaf=find(p.opts.content,'div.an-carry-proof');
  leaf.children[0].props.onclick(); // take the native disclosure step
  return leaf.children[0].children[1].children.map(item=>find(item,'button.q-yapai'));
}
async function main(){
  const w=await enter(),{B,c,game}=w;
  game.culturalWorks=[];game.currentIssues=[clone(named),clone(second),clone(hidden)];
  w.hook(scripted(c,{}).judge);
  assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
  const saved=wire(game.currentIssues),baseline=wire(game.shijiHistory);
  let convened;
  const ui=await screen(c,null,{onConvene:id=>{convened=id;}}),{port}=ui;
  const p=ui.openDesk(0),buttons=links(p);
  assert.equal(buttons.length,2);
  assert.doesNotMatch(wire(p.opts.content),/北段原件|南段原件|限臣私件/);
  const [a,b]=port.readPublicCarryAnnals(0,1,true);
  assert.deepEqual(Object.keys(b).sort(),['raisedTurn','title','token'],'link exposes no raw issue ID or text');
  assert.equal(port.takeOriginalCarry({}),null);
  const read=port.takeOriginalCarry(b.token);
  assert.deepEqual(clone(read()),{title:second.title,raisedTurn:1,description:second.description});
  assert.equal(port.takeOriginalCarry(b.token),null,'one use');
  buttons[1].props.onclick();
  const target=ui.windows.at(-1);
  assert.notEqual(target,p);assert(p.closing);
  assert.equal(target.opts.title,'时政原件');
  assert.match(wire(target.opts.content),/南段原件：乙册仍缺核笔/);
  assert.doesNotMatch(wire(target.opts.content),/北段原件|限臣私件|signal:|iss-choice/);
  assert.equal(target.opts.actions,undefined,'read only, not normal resolution or convening');
  assert.equal(wire(game.currentIssues),saved);
  assert.equal(wire(game.shijiHistory),baseline);
  assert.equal(convened,undefined);
  game.currentIssues[1].visibility='private';ui.emit('game:changed');
  assert.equal(target.closing,true);assert.deepEqual(target.opts.content.children,[]);
  assert.equal(read(),null);
  game.currentIssues[1].visibility='public';
  const old=ui.openDesk(0),oldButtons=links(old),viewTrusted=port.takeOriginalCarry(a.token);
  assert(viewTrusted);
  const tainted=port.readPublicCarryAnnals(0,1,true)[1].token;
  ui.view(true);ui.view(false);
  assert.equal(port.takeOriginalCarry(tainted),null,'round trip through borrow view invalidates old links');
  assert.equal(viewTrusted(),null);
  const count=ui.windows.length;oldButtons[0].props.onclick();assert.equal(ui.windows.length,count);
  old.close();
  for(const [name,change,reset] of [
    ['source changed',()=>game.currentIssues[1].description+='另案。',()=>{game.currentIssues[1].description=second.description;}],
    ['same ID ambiguous',()=>game.currentIssues.push(clone(second)),()=>game.currentIssues.pop()],
    ['same values new object',()=>{game.currentIssues[1]=clone(second);},()=>{}],
    ['pending commit',()=>{game._endTurnCommitPending=true;},()=>{delete game._endTurnCommitPending;}],
    ['same turn different world',()=>{c.GM=clone(game);},()=>{c.GM=game;}]
  ]){
    const j=ui.openDesk(0),two=links(j),before=ui.windows.length;
    change();two[1].props.onclick();assert.equal(ui.windows.length,before,name);j.close();reset();
  }
  const ordinary={id:'ordinary-issue',title:'普通议题',description:'普通原议沿用旧入口',status:'pending',
    choices:[{text:'旧选项'}]};
  game.currentIssues.push(ordinary);
  ui.issues.openOne(ordinary.id);const native=ui.windows.at(-1);
  assert.equal(native.opts.title,ordinary.title);assert.match(wire(native.opts.content),/旧选项/);
  native.opts.actions[0].onclick({close:()=>native.close()});assert.equal(convened,ordinary.id);
  game.currentIssues.pop();
  B.retire();restoreFixture(c);
  assert.equal(await c.SaveManager.loadFromSlot(0),true,[...w.notices,...w.errors].join('\n'));
  assert.equal(B.ownsView(c.GM,c.P),false);
  const archive=ui.openDesk(0);links(archive)[0].props.onclick();
  const original=ui.windows.at(-1);
  assert.equal(original.opts.title,'时政原件');
  assert.match(wire(original.opts.content),/北段原件：甲册丈量尚待核实/);
  ui.view(true);assert.equal(original.closing,true);assert.deepEqual(original.opts.content.children,[]);
  ui.view(false);
  assert.equal(w.online(),0);
  console.log('PASS native Desk Annals to exact read-only original public issue: same-name disambiguation, invalidation, original reload and ordinary action intact');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
