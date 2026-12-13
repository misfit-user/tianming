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

  const fs=require('fs'),path=require('path'),vm=require('vm');
  function section(c,file,key,pre,ret) {
    const s=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
    const tree=require('acorn').parse(s,{ecmaVersion:'latest'});
    function locate(n,ancestors) {
      if (!n || typeof n!=='object') return;
      if(n.type==='VariableDeclarator' && n.id.name===key) {
        if (key==='vRuler') {
          const last=ancestors.filter(p=>p.type==='IfStatement').at(-1);
          return s.slice(last.start,last.end);
        }
        if (key==='_vassalLines' && file==='tm-ai-planning.js') {
          const block=ancestors.filter(p=>p.type==='BlockStatement').at(-1);
          const first=block.body.findIndex(x=>x.type==='VariableDeclaration' && x.declarations[0]===n);
          return s.slice(block.body[first].start,block.body[first+2].end);
        }
        const branch=ancestors.filter(p=>p.type==='IfStatement').at(-1);
        return s.slice(branch.start,branch.end);
      }
      for (const child of Object.values(n)) {
        const found=locate(child,n.type?ancestors.concat(n):ancestors);
        if(found)return found;
      }
    }
    const body=locate(tree,[]);
    if(!body) throw Error(file+' 缺运行入口');
    return vm.runInContext('(function(){'+pre+'\n'+body+'\nreturn '+ret+';})()',c,{filename:file});
  }
  function side(c){return section(c,'tm-sidebar-ui.js','_hasVassals',
    'var result="",gl={appendChild:function(el){result=el.innerHTML;}},document={createElement:function(){return {style:{}};}};','result');}
  function worldText(c){return section(c,'tm-world.js','_vassalLines','var ctx="";','ctx');}
  function plan(c){return section(c,'tm-ai-planning.js','_vassalLines','var blockC="";','blockC');}
  for(const read of [side,worldText,plan]) await test('D2/D3/D10 '+read.name+' 不虚报 30%，免征不抹原约，忠零不当五十',c=>{
    const b=fac(c,'B'),q=person(c,'q');
    Object.assign(b,{liege:'丙',tributeRate:0});q.loyalty=0;
    c.TM.Vassals.migrate(c.GM,c.P);
    assert.match(read(c),/贡0%/);assert.doesNotMatch(read(c),/贡30%/);
    if(read!==plan)assert.match(read(c),/忠0/);
    q.titles=[{privileges:['tax_exempt']}];b.tributeRate=.2;
    assert.match(read(c),/免贡（原约贡20%）/);
    delete q.titles;b.tributeRate='乱数';c.TM.Vassals.migrate(c.GM,c.P);
    assert.match(read(c),/贡率未定/);
    q.alive=false;
    if(read!==plan)assert.doesNotMatch(read(c),/忠50|忠0/);
    c.breakVassalage('乙');assert.doesNotMatch(read(c),/贡率未定|免贡|乙→宗主/);
  });
  await test('D3/D10 宗主首领身故，按在任编号找当前藩主，不看“首领”字面或名单编号',c=>{
    c.establishVassalage('乙','丙','vassal');person(c,'r').position='首领';
    const exec=()=>section(c,'tm-ai-apply-deaths.js','vRuler',
      'var fac=GM.facs[2],nativeDeath=true;','GM.chars[1].loyalty');
    assert.equal(exec(),70);assert.equal(person(c,'r').loyalty,70);
  });
  await test('D9 亡国移交末步失败，旧枚举名单与条款仍原样，不变成新只读视图',c=>{
    const B=fac(c,'B'),C=fac(c,'C');
    Object.assign(B,{liege:'丙',vassals:['待核'],tributeRate:.2});C.vassals=['乙'];
    const before=JSON.stringify([B,C]);c.buildIndices=()=>{throw Error('回滚见证');};
    const result=c.TM.Factions.removeFaction('C',{transferTo:'乙'});
    assert.equal(result.ok,false);assert.equal(JSON.stringify([B,C]),before);
    assert.ok(Object.prototype.propertyIsEnumerable.call(B,'vassals'));
  });
  for (const [file,variable] of [['tm-player-core.js','html'],['tm-endturn-prompt.js','_line']]) {
    await test('D2 '+file+' 地方授封明确零贡仍可见',c=>{
      const s=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
      const tree=require('acorn').parse(s,{ecmaVersion:'latest'});
      // 装整个受封者展示分支，既不要求某种写法，也不把待测的贡率语句从分支里抽出来。
      function find(node) {
        if(!node || typeof node!=='object')return;
        if(node.type==='IfStatement'){
          const target=variable==='html' ? node.test.right : node.test;
          if(target?.property?.name==='holder' &&
            (variable==='html' ? target.object?.property?.name==='autonomy' : target.object?.name==='au'))return node;
        }
        for(const part of Object.values(node)){
          const match=find(part);
          if(match)return match;
        }
      }
      const block=find(tree);
      const render=vm.runInContext('(function(au){var item={autonomy:au},t="jimi",_isDirect=false,'+variable+'="";'+
        s.slice(block.start,block.end)+';return '+variable+';})',c);
      assert.match(render({holder:'受封者甲',tributeRate:0}),/受封者甲.*0%/);
      assert.match(render({holder:'受封者乙',tributeRate:.09}),/受封者乙.*9%/);
      assert.doesNotMatch(render({holder:'受封者丙'}),/NaN|%/);
      assert.equal(render({tributeRate:0}),'');
    });
  }

  console.log(require('path').basename(__filename) + ': ' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exitCode = 1;
}
run().catch(error => { console.error(error); process.exitCode = 1; });
