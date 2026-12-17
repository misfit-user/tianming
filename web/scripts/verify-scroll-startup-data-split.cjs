'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=process.argv[2]||path.resolve(__dirname,'../..'),web=path.join(root,'web');
const {serializeEditorResetData,serializeEditorStartupData}=require(path.join(web,'scripts','sync-official-scenarios.js'));
function read(name){return fs.readFileSync(path.join(web,'preview',name),'utf8');}
function run(text,key){const c={};vm.runInNewContext(text,c);return c[key];}
const BASE='scenario-editor-reset-data.js',START='scenario-editor-startup-data.js';
const base=read(BASE), initial=read(START);
const full=run(base,'TM_SCENARIO_EDITOR_RESET_DATA'), meta=run(initial,'TM_SCENARIO_EDITOR_STARTUP_DATA');
const keys=['sourceSha256','source','summary','blueprint'];
assert.deepEqual(Object.keys(meta),keys);
for(const key of keys)assert.equal(JSON.stringify(meta[key]),JSON.stringify(full[key]),key);
const input=path.resolve(root,meta.source);
assert(input.startsWith(path.resolve(root,'scenarios')+path.sep));
assert.equal(crypto.createHash('sha256').update(fs.readFileSync(input)).digest('hex'),meta.sourceSha256);
assert(full.scenario.map.regions.length>0);
assert.equal(serializeEditorResetData(full),base,'new split must not change legacy artifact bytes');
assert.equal(serializeEditorStartupData(full),initial,'startup artifact must be exactly generated');
assert(Buffer.byteLength(initial)<30000);
const extra={...full,scenario:{map:{regions:[{name:'不可出现在启动元数据'}]}},unexpectedDraft:'也不应出现'};
const sample=serializeEditorStartupData(extra);
assert.equal(sample,initial);
const entry=read('scenario-editor-reset-preview.html');
assert(/<script src="scenario-editor-reset-data\.js">/.test(entry));
assert(!entry.includes(START),'experiment must not flip the real startup path before compatibility is verified');
console.log('PASS: 实源 SHA-256、摘要/蓝图、旧全文产物逐字节、轻文件投影及现有入口均核对。',Buffer.byteLength(initial),Buffer.byteLength(base));
