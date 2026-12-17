'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const web=process.argv[2]||path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(web,'preview','scroll-picker.js'),'utf8');
const start=source.indexOf('    function focusAddedPage('),end=source.indexOf('    return {open,field,action,search,keydown',start);
assert(start>=0&&end>start);
const boot=new Function('ctx',`
 const {session,$,$$,pageSize,doc,renderRows,leaveMap,showQuick}=ctx;
 ${source.slice(start,end)}
 return {action,keydown};
`);
let rows=[],more,focused=null,activated=0;
const item=(id,disabled=false,cls='.linkRow')=>({id,disabled,matches:s=>s===cls,focus:()=>{focused=id}});
const search=item('linkSearch',false,'search');
const owner={limit:2,lease:{},link:{},picked:[],original:[]};
const $=s=>s==='#linkSearch'?search:s==='#linkRows .linkMore'?more:null;
const $$=s=>s.endsWith(':not(:disabled)')?rows.filter(r=>!r.disabled):rows;
const inputs={session:owner,$,$$,pageSize:2,doc:{requireCurrent:()=>activated++},renderRows:()=>refresh(),leaveMap:()=>{},showQuick:()=>{}};
const api=boot(inputs);
let refresh=()=>{};
function press(key,x,mod={}){const e={key,...mod,preventDefault(){this.prevented=true}};return [api.keydown(e,x),e.prevented]}
rows=[item('long-name'),item('deceased',true)];
more=item('more',false,'.linkMore');
assert.deepEqual(press('ArrowDown',rows[0]),[true,true]);assert.equal(focused,'more');
assert.deepEqual(press('ArrowUp',more),[true,true]);assert.equal(focused,'long-name');
assert.deepEqual(press('ArrowUp',more,{isComposing:true}),[false,undefined]);
assert.deepEqual(press('Enter',more),[false,undefined]); // button retains native activation
refresh=()=>{rows=[...rows,item('unavailable3',true),item('unavailable4',true)];more=item('next-more',false,'.linkMore');};
api.action('linkMore');assert.equal(owner.limit,4);assert.equal(focused,'next-more');
refresh=()=>{rows=[...rows,item('available5')];more=null;};
api.action('linkMore');assert.equal(focused,'available5');
refresh=()=>{rows=[...rows,item('unavailable6',true)];more=null;};
owner.limit=5;api.action('linkMore');assert.equal(focused,'available5');
rows=[item('only-disabled',true)];more=null;
refresh=()=>{rows.push(item('also-disabled',true))};
owner.limit=1;api.action('linkMore');assert.equal(focused,'linkSearch');
assert.equal(activated,4);
console.log('PASS: 共用名单分页不陷键盘焦点；跳过禁选、返回、末页与输入法均覆盖，不改变确认或写入。');
