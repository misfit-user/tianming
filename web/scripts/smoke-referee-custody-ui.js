'use strict';
// Invoke the actual issues-screen UI with minimal DOM/juan and a counting UI port.
const assert=require('node:assert/strict');
const path=require('node:path'),vm=require('node:vm'),esbuild=require('esbuild');
function h(tag,props,...children){
  if(typeof props!=='object'||props instanceof Array||props===null||props?.tag){children.unshift(props);props={};}
  return {tag,props,children:children.flat(Infinity).filter(x=>x!=null)};
}
function scan(node,match){
  if(typeof node==='string')return match(node)?[node]:[];
  if(!node||!node.children)return [];
  return (match(node)?[node]:[]).concat(node.children.flatMap(n=>scan(n,match)));
}
const opened=[],toasts=[];
function juan(options){
  let done;const closed=new Promise(resolve=>{done=resolve;});
  const dialog={closed,options,closedWith:null,get closing(){return !!dialog.closedWith;},close(why){if(dialog.closing)return;dialog.closedWith=why;options.onClosing?.(why);done(why);}};
  opened.push(dialog);return dialog;
}
async function actualUi(w){
  const built=await esbuild.build({
    stdin:{sourcefile:'custody-fixture.js',resolveDir:path.join(__dirname,'..'),contents:[
      "export { createIssues } from './ui/screens/issues.js';",
      "export { game } from './ui/adapter/game.js';",
      "export { bus } from './ui/core/bus.js';"
    ].join('\n')},platform:'browser',format:'cjs',bundle:true,write:false,
    plugins:[{name:'custody-screen-test-ports',setup(build){
      // Only replace the browser drawing and modal presentation ports in the
      // screen under test. Its routing, game adapter and event bus are original.
      build.onResolve({filter:/^\.\.\/(?:core\/dom|kit\/index)\.js$/},args=>
        args.importer===path.join(__dirname,'../ui/screens/issues.js')?{path:args.path,namespace:'fixture'}:null);
      build.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:
        args.path==='../core/dom.js'
          ?'export const {h,replaceChildren}=custodyFixturePorts;'
          :'export const {juan}=custodyFixturePorts;'}));
    }}]
  });
  const module={exports:{}};
  const custodyFixturePorts={h,replaceChildren(node,...children){node.children=children.flat(Infinity).filter(x=>x!=null);},juan};
  vm.runInNewContext(built.outputFiles[0].text,{module,window:w,console,custodyFixturePorts});
  return module.exports;
}
let preview=false,applied=0,issued=0;
const game={
  perspective:()=>({previewing:preview}),
  on:(name,fn)=>bus.on(name,fn),
  select:{issueList:()=>[]},
  act:{issue(){issued++;throw Error('custody cannot call legacy AI choice');}},
  custody:{list:()=>preview?[]:[{registeredTurn:1,reason:'已过原复核期',receipt:null,token:{},actions:['hold','cancel']}],
    async apply(token,choice){
      assert(token);assert.equal(choice,'hold');
      applied++;return {ok:true,receipt:'referee-custody:1',scheduled:true,mayShow:()=>!preview};
    }
  }
};
let bus,create;
async function run(){
  const panel=create({game,profile:()=>({issues:{title:'御案时政',empty:'无事'}})});
  const j=panel.open(),body=j.options.content;
  const click=(text)=>scan(body,n=>n.tag==='button.iss-choice'&&n.children[0]===text)[0].props.onclick();
  assert.equal(scan(body,n=>n==='裁判接管待办').length,1);
  click('留置');assert.equal(applied,0,'first click only explains');
  const first=opened.at(-1),oldGeneration=scan(body,n=>n.tag==='button.iss-choice')[0];
  preview=true;bus.emit('view:changed');assert.equal(first.closedWith,'changed');
  assert.equal(scan(body,n=>n==='裁判接管待办').length,0);
  assert.equal(scan(first.options.content,n=>n==='已过原复核期').length,0,'a fading explanation clears old reasons');
  preview=false;bus.emit('view:changed');
  const openedBeforeGeneration=opened.length;
  oldGeneration.props.onclick();
  assert.equal(opened.length,openedBeforeGeneration,'same view, replaced children: an old card cannot recover its action');
  await first.options.actions[0].onclick({close:why=>first.close(why)});
  assert.equal(applied,0,'a faded confirmation must not dispatch after returning to the same viewer');
  click('留置');
  const dismissed=opened.at(-1);
  dismissed.close('dismiss');
  await dismissed.options.actions[0].onclick({close:why=>dismissed.close(why)});
  assert.equal(applied,0,'dismissed confirmation never dispatches');
  click('留置');
  const abandoned=opened.at(-1),oldCard=scan(body,n=>n.tag==='button.iss-choice')[0];
  const newShelf=panel.open(),newBody=newShelf.options.content;
  assert.equal(j.closedWith,'replaced','opening another list retires the old live sheet');
  assert.equal(body.children.length,0,'old list is scrubbed synchronously, before its fade ends');
  await abandoned.options.actions[0].onclick({close:why=>abandoned.close(why)});
  assert.equal(applied,0,'a replaced docket no longer confirms an old choice');
  const openedBefore=opened.length;oldCard.props.onclick();
  assert.equal(opened.length,openedBefore,'an old dossier card cannot open a new confirmation');
  scan(newBody,n=>n.tag==='button.iss-choice'&&n.children[0]==='留置')[0].props.onclick();
  const next=opened.at(-1),yes=next.options.actions[0];
  await yes.onclick({close:why=>next.close(why)});
  assert.equal(applied,1);assert.equal(issued,0);
  assert.match(toasts.at(-1),/referee-custody:1.*尚未确认落盘/);
  assert.equal(next.closedWith,'ok');newShelf.close('done');j.close('done');await Promise.all([newShelf.closed,j.closed]);
  assert.equal(newBody.children.length,0,'manual close scrubs the current list synchronously');
  for(const event of ['game:entered','game:left']){
    const shelf=panel.open(),card=scan(shelf.options.content,n=>n.tag==='button.iss-choice')[0];
    card.props.onclick();const decision=opened.at(-1);
    bus.emit(event);
    assert.equal(shelf.closedWith,'changed',event);
    assert.equal(shelf.options.content.children.length,0,event);
    await decision.options.actions[0].onclick({close:why=>decision.close(why)});
    assert.equal(applied,1,'old scene does not dispatch: '+event);
  }
  console.log('PASS original issue screen exposes a separate scoped confirmation and truthful storage status');
}
async function deferredCard(){
  const index={issues:['canal']};
  const cards=[{id:'canal',title:'东渠工簿',description:'候查。',group:'open',raised:'前月'},
    {id:'other',title:'他案',description:'另核。',group:'open',raised:'本月'}];
  const waits=[];
  const local={...game,select:{issueList:()=>cards},custody:{list:()=>[]},
    refereeTrial:{deferred:()=>new Promise(resolve=>waits.push(resolve))}};
  const panel=create({game:local,profile:()=>({issues:{title:'御案时政',empty:'无事'}})});
  const j=panel.open(),body=j.options.content;
  const notes=()=>scan(body,n=>typeof n==='string'&&n.includes('上回留案'));
  assert.equal(notes().length,0);
  preview=true;bus.emit('view:changed');waits.shift()(index);await Promise.resolve();
  assert.equal(notes().length,0,'a prior reader cannot annotate a borrowed scene');
  preview=false;bus.emit('view:changed');waits.shift()(index);await Promise.resolve();
  assert.deepEqual(notes(),['上回留案，尚无回奏 · 前月']);
  assert.equal(scan(body,n=>n.tag==='button.iss-card.open').length,2,'no additional action or case');
  bus.emit('game:changed');waits.shift()(null);await Promise.resolve();
  assert.equal(notes().length,0,'an issue with changed evidence loses the mark');
  j.close('done');await j.closed;
}
async function delayedAdapter(w,realGame){
  let player='first',faction='fa',worldOpen=true,isVisible=true,release;
  w.GM={turn:1,playerCharacterId:player};
  w.TM={
    NPC:{ActionLedger:{capture:()=>({id:'world-1'}),current:()=>worldOpen}},
    Seat:{of:()=>({character:{id:w.GM.playerCharacterId},isPlayer:true,offices:[],charges:{regions:[]},location:{},faction:{id:faction}})},
    Referee:{Custody:{
      apply:()=>{applied++;return {ok:true,receipt:'referee-custody:2'};},
      canSeeReceipt:()=>isVisible
    }}
  };
  w.requestBackgroundAutosave=()=>new Promise(r=>{release=r;});
  w.GM._refereeDeferred={version:1};
  w.TM.Referee.Intake={deferredPublic:()=>new Promise(r=>{release=r;})};
  const note=realGame.refereeTrial.deferred();
  bus.emit('view:changed');release({issues:['canal']});
  assert.equal(await note,null,'do not revive a stale viewer on return');
  const custody=realGame.custody;
  const one=custody.apply({},'cancel');release({scheduled:true});
  assert.equal((await one).mayShow(),true,'its own game:changed does not expire the current person');
  const pending=custody.apply({},'cancel');
  player='second';w.GM.playerCharacterId=player;faction='fb';bus.emit('view:changed');
  release({scheduled:true});const result=await pending;
  assert.equal(result.ok,true);assert.equal(result.mayShow(),false,'already committed, but do not show to new person');
  w.GM.playerCharacterId='first';faction='fa';bus.emit('view:changed');
  assert.equal(result.mayShow(),false,'switching back cannot revive a previous in-flight toast');
  const another=custody.apply({},'cancel');release({scheduled:true});const done=await another;
  isVisible=false;assert.equal(done.mayShow(),false,'checked immediately before presentation');
  isVisible=true;worldOpen=false;assert.equal(done.mayShow(),false,'a new load invalidates the old receipt notification');
}
(async()=>{
  const win={addEventListener(){}};
  const ui=await actualUi(win);bus=ui.bus;create=ui.createIssues;
  bus.on('kernel:toast',data=>toasts.push(data.text));
  await run();await deferredCard();await delayedAdapter(win,ui.game);
  console.log('PASS actual game adapter visibility lease on deferred receipt presentation');
})()
  .catch(e=>{console.error(e.stack);process.exitCode=1;});
