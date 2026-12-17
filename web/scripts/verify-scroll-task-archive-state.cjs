'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const web=process.argv[2]||path.resolve(__dirname,'..');
const read=n=>fs.readFileSync(path.join(web,n),'utf8');
const t=read('editor-authoring-agent-tasks.js'),ui=read('editor-authoring-agent-ui.js');
const take=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert(i>=0&&j>i);return s.slice(i,j);};
const label=new Function(take(t,'  var PHASES','  var ROW_TEXT')+take(t,'  var OPEN_BY_DEFAULT','  var MAX_STEPS')+take(t,'  function taskPhaseLabel','  function paint(')+'return taskPhaseLabel;')();
const choices=[['review','等待审阅草稿'],['question','等待答复'],['goalPlan','等待批准计划'],['goalMissing','等待批准补缺'],['goalPaused','已暂停']];
for (const [phase,text] of choices) {
  const state=Object.freeze({phase,reason:'原记录'});
  assert.equal(label(state,{archiveReadOnly:true}),'仅供回看 · '+text.replace(/^等待/,'原待'));
  assert.equal(label(state,{archiveReadOnly:false}),text);
  assert.equal(label(state),text);
}
assert.equal(label({phase:'applied'},{archiveReadOnly:true}),'草稿已应用');
assert.equal(label({phase:'interrupted'},{archiveReadOnly:true}),'已中断');
assert.match(t,/setText\(view.status, taskPhaseLabel\(state, opts\)\)/);
assert.match(take(ui,'  function _wsRestore(','      if (same && (!workshop'),/cards\.paint\(ui\.els\.log,view,\{archiveReadOnly:ui\._wsReadOnly\}\)/);
console.log('PASS: 只读历史不冒充可操作待办；同卷可操作、原任务文字和已应用回执保持。');
