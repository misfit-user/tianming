#!/usr/bin/env node
'use strict';
// Native dialog replies are deterministic in this test. The production IPC
// registration and filesystem service are used. Only private fixture files.
const assert=require('node:assert/strict'),{test}=require('node:test');
const {EventEmitter}=require('node:events'),path=require('node:path'),fs=require('node:fs/promises'),os=require('node:os');
const {pathToFileURL}=require('node:url');
const {register,CHANNEL}=require('../../main-authoring-reference.js');
const {createLocalReference}=require('../../main-local-reference.cjs');
test('scope, native chooser, review cancellation, copy, move, and navigation revocation',async t=>{
  const sandbox=await fs.mkdtemp(path.join(os.tmpdir(),'tm-local-reference-bridge-'));
  t.after(()=>fs.rm(sandbox,{recursive:true,force:true}));
  const dir=path.join(sandbox,'材料'),home=path.join(sandbox,'Home'),privateRoot=path.join(sandbox,'GamePrivate'),web=path.join(sandbox,'Web');
  for(const p of [dir,home,privateRoot,web])await fs.mkdir(p);
  const leaf='卷.txt',copy='卷-修改版.txt',moved='已归档.txt';
  const body='文书开头，朱印待核对。\n'+('其余记录不改。\n').repeat(320000);
  await fs.writeFile(path.join(dir,leaf),body);
  await fs.writeFile(path.join(privateRoot,'setting.txt'),'不读这个目录');
  let handle,choice=dir,cancelChoose=false,dialogOpen=0,dialogConfirm=0;
  let response=0,mutateAtConfirm=null,opts;
  const frame={url:pathToFileURL(path.join(web,'preview/scenario-editor-reset-preview.html')).href,parent:null};
  const sender=new EventEmitter();sender.mainFrame=frame;
  const win={webContents:sender,isDestroyed:()=>false};
  const ev={sender,senderFrame:frame};
  register({handle:(k,f)=>{assert.equal(k,CHANNEL);handle=f;}},{
    dialog:{
      showOpenDialog:async(w,op)=>{assert.equal(w,win);dialogOpen++;
        assert.deepEqual(op.properties,['openDirectory','dontAddToRecent']);return {canceled:cancelChoose,filePaths:[choice]};},
      showMessageBox:async(w,op)=>{assert.equal(w,win);opts=op;dialogConfirm++;
        assert.equal(op.defaultId,0);assert.equal(op.cancelId,0);
        if(mutateAtConfirm)await mutateAtConfirm();
        return {response};}
    },
    window:()=>win,webRoots:()=>[web],home:()=>home,protectedRoots:()=>[web,privateRoot],createService:createLocalReference
  });
  const call=(...args)=>handle(ev,...args),read=f=>fs.readFile(path.join(dir,f),'utf8');
  const missing=f=>assert.rejects(fs.stat(path.join(dir,f)),{code:'ENOENT'});
  assert.equal((await handle({...ev,senderFrame:{...frame,parent:frame}},'choose')).ok,false);
  assert.equal(dialogOpen,0);
  const original=frame.url;frame.url='https://example.invalid/preview/scenario-editor-reset-preview.html';
  assert.equal((await call('choose')).ok,false);frame.url=original;
  assert.equal((await call('open',leaf)).ok,false);
  for(const blocked of [sandbox,home,privateRoot,path.parse(dir).root]){
    choice=blocked;assert.equal((await call('choose')).ok,false);
  }
  choice=dir;cancelChoose=true;assert.deepEqual(await call('choose'),{ok:true,canceled:true});cancelChoose=false;
  assert.deepEqual(await call('choose',privateRoot),{ok:true,value:{rootName:'材料'}},'renderer argument cannot nominate a directory');
  const reference=(await call('open',leaf)).value;assert.equal(reference.size,Buffer.byteLength(body));assert.equal(reference.path,leaf);
  assert.equal((await call('open',path.join(dir,leaf))).ok,false);
  await call('open',leaf);
  const chunk=(await call('page',0)).value;assert(chunk.text.includes('朱印待核对')&&chunk.next<reference.size);
  const findings=(await call('find','朱印待核对',0)).value;assert.equal(findings.hits.length,1);
  assert.equal((await call('commit','expired-token')).ok,false);assert.equal(dialogConfirm,0);
  let plan=(await call('edit',chunk.token,'朱印待核对','朱印已经核对',copy)).value;
  assert.equal(plan.kind,'edit');await missing(copy);
  const canceled=await call('commit',plan.token);assert(!canceled.value.applied);await missing(copy);
  assert.match(opts.detail,/原文件保留/);assert(!opts.detail.includes(sandbox));
  assert.equal((await call('commit',plan.token)).ok,false);
  plan=(await call('edit',chunk.token,'朱印待核对','朱印已经核对',copy)).value;
  mutateAtConfirm=()=>fs.appendFile(path.join(dir,leaf),'另一程序改过');
  response=1;assert.equal((await call('commit',plan.token)).ok,false);await missing(copy);
  mutateAtConfirm=null;await fs.writeFile(path.join(dir,leaf),body);await call('open',leaf);
  const page=(await call('page',0)).value;
  plan=(await call('edit',page.token,'朱印待核对','朱印已经核对',copy)).value;
  assert((await call('commit',plan.token)).value.applied);
  assert.equal(await read(copy),body.replace('朱印待核对','朱印已经核对'));assert.equal(await read(leaf),body);
  assert.equal((await call('move',copy)).ok,false);assert.equal(await read(copy),body.replace('朱印待核对','朱印已经核对'));
  plan=(await call('move',moved)).value;
  assert.equal(plan.source,leaf);assert(await read(leaf));await missing(moved);
  assert((await call('commit',plan.token)).value.applied);assert.equal(await read(moved),body);await missing(leaf);
  sender.emit('did-start-navigation',{},frame.url,false,true);
  assert.equal((await call('open',moved)).ok,false);
  await call('choose');assert((await call('open',moved)).ok);
  await call('close');assert.equal((await call('open',moved)).ok,false);
});

