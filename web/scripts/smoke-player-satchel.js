'use strict';
// 行囊只读真实物品册和本位信匣。走内核信路、席位、出示许可，不替模型判态度。
const assert=require('node:assert/strict');
const {fixture}=require('./lib-npc-action-fixture');
const json=JSON.stringify;
function fixtureBag(){
 const w=fixture(),g=w.GM;
 const king=w.actor('k','在位者',{isPlayer:true,factionId:'court'});
 const actor=w.actor('a','受问人',{factionId:'court'}),writer=w.actor('b','寄信人',{factionId:'court'});
 g.facs.push({name:'朝廷',id:'court',isPlayer:true,leaderId:king.id,leader:king.name});
 g.playerCharacterId=king.id;g.playerInfo={characterId:king.id,factionId:'court',playerRole:'emperor'};
 g.wenduiTarget=actor.name;g.wenduiHistory={[actor.name]:[]};
 const modal={};w.document.getElementById=()=>modal;
 Object.assign(w,{_wdSessionEpoch:1,_wdTargetEpoch:1,_wdScreenEpoch:1,_tmLoadGen:1,_wenduiMode:'private',
    _wdConfronters:[],TextEncoder,crypto:require('node:crypto').webcrypto,_wdCanDirectAudience:ch=>ch.alive&&!ch.away,getCurrentGameDay:()=>33});
 for(const name of ['tm-seat.js','tm-political-actions.js','tm-hongyan-office.js','tm-memorial-exhibit.js']) w.load(name);
 const api=w.TM.MemorialExhibit;
 const letter={id:'l',from:writer.name,fromId:writer.id,to:king.name,toId:king.id,content:'请只择一人出示。',
    sentTurn:1,deliveryTurn:2,_deliveryDay:32,_npcInitiated:true,status:'returned',suggestion:'私记勿传',_playerRead:false};
 const item={id:'s',owner:king.name,name:'金鱼符',type:'token',quantity:1,acquired:true,
    description:'鱼形铜符。',effect:'佩之有益',hiddenAbility:'绝不能露出',value:12345};
 g.letters=[letter,{...letter,id:'t',status:'traveling',content:'途中'},
    {...letter,id:'f',from:king.name,fromId:king.id,toId:writer.id,content:'去函',reply:'未验来书'},
    {...letter,id:'u',toId:actor.id,content:'别人收的'}];
 g.items=[item,{...item,id:'lost',name:'先帝玺',owner:'旧君'},{...item,id:'s2',name:'传闻持有',acquired:false},
    {...item,id:'s3',name:'图样',owner:'军器局'}];
 let valid=true;
 return {w,g,actor,king,writer,api,letter,item,drop:()=>{valid=false;},open:(name=actor.name)=>api.satchel(name,()=>valid)};
}
async function run(){
 const t=fixtureBag(),before=json(t.g);
 const browse=await t.open(null);
 const a=browse.read();
 assert.deepEqual(Array.from(a,x=>x.kind),['来函','实物']);
 assert(!/先帝玺|传闻持有|图样|绝不能露出|私记勿传|未验来书|别人收的|途中/.test(json(a)));
 assert.equal(browse.select([0]),null);
 const hand=await t.open();
 const docs=hand.read();
 assert.equal(docs[0].body,t.letter.content);
 docs[0].body='换了字';
 for(const bad of [[],[0,0],[1,2],Array(1),['0'],[-1],[1.5]])assert.equal(hand.select(bad),null);
 const ticket=hand.select([0]),sent=t.api.take(ticket);
 assert.equal(sent.length,1);
 assert.equal(sent[0].原文,t.letter.content);
 assert.equal(t.api.take(ticket),null);
 const mixed=t.api.take(hand.select([0,1]));
 assert.equal(mixed[1].名称,'金鱼符');assert.equal(mixed[1].持有人,t.king.name);
 assert(!/私记勿传|绝不能露出|鱼形铜符|12345|佩之有益|先帝玺/.test(json(mixed)));
 assert.equal(json(t.g),before);
 t.w._wenduiMode='formal';
 const publicSeat=await t.open();
 assert.equal(hand.read(),null);
 const idx=publicSeat.read().findIndex(x=>x.kind==='来函');
 assert.equal(publicSeat.select([idx]),null);
 assert.equal(publicSeat.select([idx,1-idx]),null);
 assert.equal(t.api.take(publicSeat.select([1-idx]))[0].名称,'金鱼符');
 t.w._wdConfronters.push('第二人');assert.equal(await t.open(),null);
 const edits=[
   t=>t.letter.status='intercepted_forging', t=>t.letter.status='undelivered',t=>t.letter.status='blocked',
   t=>t.letter.status='recalled',t=>t.letter._deliveryDay=35,t=>t.letter.deliveryTurn=4,
   t=>t.letter._deliveryOutcome='recipient_unavailable',t=>t.letter.from='外人',t=>t.letter.toId='a',t=>t.letter.to='受问人',
   t=>t.letter.content='改字',t=>t.letter._hidden=true,t=>t.g.letters.push({...t.letter}),
   t=>t.item.owner='内府',t=>t.item.ownerId='b',t=>t.item.quantity=0,t=>t.item.acquired=false,
   t=>t.g.items.push({...t.item}),t=>t.g.playerCharacterId='b',t=>t.g.turn++,t=>t.w._tmLoadGen++,
   t=>t.g._successionEvent={turn:2,toId:t.king.id},t=>t.g._campaignId='2',t=>t.g._timelineId='3',
   t=>t.w._wdTargetEpoch++,t=>t.w._wdSessionEpoch++,t=>t.w._wdScreenEpoch++,t=>t.g.wenduiTarget=t.writer.name,
   t=>t.actor.away=true,t=>t.g.busy=true,t=>t.g._loadHydrationPending=true,t=>t.drop(),t=>t.w.P.ai.key=''
 ];
 for(const edit of edits){
   const u=fixtureBag(),h=await u.open(),claim=h.select([0,1]);assert(claim);
   edit(u);assert.equal(u.api.take(claim),null,String(edit));
 }
 const v=fixtureBag();
 v.letter._fromOpeningLetter=true;v.letter.to='陛下';delete v.letter.toId;
 v.g._successionEvent={turn:2,toId:v.king.id};
 assert.deepEqual(Array.from((await v.open()).read(),x=>x.kind),['实物']);
 console.log('PASS 行囊 · 本位、收信、实物、交接、密件、只读、一次出示和 '+edits.length+' 种失效');
}
async function recall(){
 const t=fixtureBag(),{g,w,actor,api}=t;
 const desk=()=>t.open(null),open=()=>t.open();
 async function ask(text){
   const name=g.wenduiTarget;
   (g.wenduiHistory[name] ||= []).push({role:'player',content:text});
   const start=api.forDialogue(text);
   return start && start();
 }
 const clean=json([g.items,g.letters]);
 const hand=await open();
 const show=api.take(hand.select([0]));
 assert.equal((await desk()).read()[0].shown.length,0);
 assert.equal(api.finishShowing([...show]),null);
 const mark=api.finishShowing(show);
 assert(mark && mark.refs.length===1 && !json(mark).includes(t.letter.content));
 assert.equal(api.finishShowing(show),null);
 const row={role:'npc',mode:'private',turn:g.turn,content:'看过也不信。',_shown:mark};
 g.wenduiHistory[actor.name].push(row);
 g.wenduiHistory=JSON.parse(json(g.wenduiHistory));
 g.turn++;w._wdSessionEpoch++;w._tmLoadGen++;
 const list=(await desk()).read();
 assert.equal(list[0].shown[0].name,actor.name);assert.equal(list[0].shown[0].at,2);
 assert.equal(list[1].shown.length,0);
 assert.equal(await ask('上回朝议如何？'),null);
 const msg='上回给你看过的那封信，谁写给谁的？';
 const memory=await ask(msg);
 assert(memory.prompt.includes('本人曾阅') && memory.prompt.includes('寄信人') && memory.prompt.includes('在位者'));
 assert(!memory.prompt.includes(t.letter.content) && !memory.prompt.includes('金鱼符') && !memory.prompt.includes('本人亲收可呈阅'));
 const reply=memory.settle('臣没见过。\n〔呈阅原函1〕');
 assert(!reply.record && reply.reply==='臣没见过。');
 assert.equal(await ask('那枚信物呢？'),null);
 w._wenduiMode='formal';assert.equal(await ask(msg),null);w._wenduiMode='private';
 g.wenduiTarget=t.writer.name;assert.equal(await ask(msg),null);
 g.wenduiTarget=actor.name;
 assert.equal(json([g.items,g.letters]),clean);
 const late=await ask(msg);
 t.letter.content='另换一封。';
 assert.equal(late.settle('臣已阅。'),null);assert.equal(await ask(msg),null);
 assert.equal((await desk()).read()[0].shown.length,0);
 t.letter.content='请只择一人出示。';
 const pieces=api.take((await open()).select([0,1]));
 const pair=api.finishShowing(pieces);
 g.wenduiHistory[actor.name].push({...row,turn:g.turn,_shown:pair});
 assert.equal(await ask('上回给你看的是哪一件？'),null);
 const token=await ask('那枚信物呢？');
 assert(token.prompt.includes('金鱼符') && !token.prompt.includes('鱼形铜符'));
 const stale=api.take((await open()).select([0]));w._wdScreenEpoch++;
 assert.equal(api.finishShowing(stale),null);
 g._successionEvent={turn:g.turn,toId:t.king.id};assert.equal(await ask(msg),null);
 console.log('PASS 私下出示只留指纹，跨回合重读、拒认、隔席、同问多件、改件和换君均核合');
}
run().then(recall).catch(e=>{console.error(e);process.exitCode=1;});
