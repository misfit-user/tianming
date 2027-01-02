#!/usr/bin/env node
'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert'),acorn=require('acorn');
const WEB=path.resolve(__dirname,'..');let checks=0;
function ok(v,m){checks++;assert.ok(v,m);}function eq(a,b,m){checks++;assert.strictEqual(a,b,m);}
function productionNode(file,predicate){const source=fs.readFileSync(path.join(WEB,file),'utf8'),ast=acorn.parse(source,{ecmaVersion:'latest',sourceType:'script'}),stack=[ast];while(stack.length){const node=stack.pop();if(!node||typeof node!=='object')continue;if(predicate(node))return source.slice(node.start,node.end);for(const value of Object.values(node)){if(Array.isArray(value))stack.push(...value);else if(value&&typeof value==='object')stack.push(value);}}throw Error('production node missing: '+file);}
const renderSource=productionNode('tm-game-loop.js',n=>n.type==='FunctionDeclaration'&&n.id.name==='_renderZhaozhengCenter');
function fixture(){const c={Math,Date,JSON,Number,Object,Array,String,Boolean,isFinite,console:{log(){},warn(){},error(){}},P:{fiscalConfig:{unit:{money:'贯'}}},GM:{sid:'cash-reader',turn:1,stateTreasury:0,privateTreasury:0,guoku:{money:500,balance:500,ledgers:{money:{stock:500}},unit:{money:'贯'}},chars:[],activeWars:[]},escHtml:x=>String(x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'),FiscalEngine:{readFiscalContext(){throw Error('summary must not preview fiscal budgets');},readAccountStatement(){throw Error('summary must not preview fiscal budgets');},getCharacterPayroll(){throw Error('summary must not preview payroll');}},CascadeTax:{previewBudget(){throw Error('render must not compute budget');}},setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},fetch(){throw Error('network forbidden');}};c.window=c;c.globalThis=c;c.TM={};vm.createContext(c);vm.runInContext(renderSource,c,{filename:'actual-active-fiscal-readers.js'});return {c};}
{
 const {c}=fixture();const before=JSON.stringify(c.GM);let html=c._renderZhaozhengCenter();ok(html.includes('国库 500 贯'),'real stock replaces empty stateTreasury');eq(JSON.stringify(c.GM),before,'full production renderer is read-only');
 c.GM.stateTreasury=999999;c.GM.guoku.money=88888;c.GM.guoku.balance=77777;c.GM.guoku.ledgers.money.stock=0;html=c._renderZhaozhengCenter();ok(html.includes('国库 0 贯'),'explicit zero ledger dominates all stale scalars');
 c.GM.guoku.ledgers.money.stock=null;html=c._renderZhaozhengCenter();ok(html.includes('国库 未具数'),'unknown ledger does not borrow a stale scalar');
 c.GM.guoku.ledgers.money.stock=NaN;html=c._renderZhaozhengCenter();ok(html.includes('国库 未具数')&&!html.includes('国库 NaN'),'invalid ledger is not numeric zero');
 c.GM.guoku={money:321,unit:{money:'两'}};html=c._renderZhaozhengCenter();ok(html.includes('国库 321 两'),'legacy real money field and unit still work');
 c.GM.guoku={balance:123};html=c._renderZhaozhengCenter();ok(html.includes('国库 123 贯'),'legacy balance fallback uses declared unit');
 delete c.GM.guoku;html=c._renderZhaozhengCenter();ok(html.includes('国库 未具数'),'missing account never borrows the shadow treasury');
 c.GM.guoku={money:5,unit:{money:'<贯>'}};c.GM.activeWars=[{},{}];html=c._renderZhaozhengCenter();ok(html.includes('国库 5 &lt;贯&gt;'),'account display unit is escaped');ok(html.includes('战争 2'),'neighbor war summary unchanged');
 const saved=JSON.stringify(c.GM);for(let i=0;i<50;i++)c._renderZhaozhengCenter();eq(JSON.stringify(c.GM),saved,'repeated rendering neither calls budget engine nor changes stock');
}
console.log('[smoke-active-fiscal-readers] PASS '+checks+' assertions; real AST functions, offline only');
