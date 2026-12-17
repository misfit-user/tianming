'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const V=require('../preview/scroll-official-edition.js');
const root=process.argv[2]||path.resolve(__dirname,'../..'),web=path.join(root,'web');
const officialRoot=process.argv[3]||root;
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const streamHash=file=>new Promise((resolve,reject)=>{
  const hash=crypto.createHash('sha256'),reader=fs.createReadStream(file);
  reader.on('data',chunk=>hash.update(chunk));
  reader.on('end',()=>resolve(hash.digest('hex')));
  reader.on('error',reject);
});
const draft={scenario:{id:'编辑稿',name:'正文未存'},original:{name:'原文'},composer:'未发国师稿',undo:['name']};
const before=JSON.stringify(draft);
const versionError={code:'official-source-version-mismatch'};
(async()=>{
  // 路径固定只读取仓库内产物和根 JSON；不解释、执行大剧本。
  const metaContext={};
  vm.runInNewContext(fs.readFileSync(path.join(web,'preview','scenario-editor-startup-data.js'),'utf8'),metaContext);
  const startup=metaContext.TM_SCENARIO_EDITOR_STARTUP_DATA;
  const officialWeb=path.join(officialRoot,'web');
  const manifest=JSON.parse(fs.readFileSync(path.join(officialWeb,'bundled-scenarios','manifest.json'),'utf8'));
  const selected=manifest.entries.find(row=>row.id===startup.summary.id);
  const official=V.bind(startup,selected), asset=path.join(officialWeb,official.path);
  assert.equal(await streamHash(path.join(officialRoot,official.originalPath)),official.originalHash);
  assert.equal(V.checkBytes(official,fs.statSync(asset).size,await streamHash(asset)),official);
  assert.throws(()=>V.bind({...startup,sourceSha256:'0'.repeat(64)},selected),versionError);
  assert.throws(()=>V.bind({...startup,summary:{id:'另卷'}},selected),versionError);

  const current=new Uint8Array(Buffer.from('official same-id edition-2'));
  const old=new Uint8Array(Buffer.from('official same-id edition-1'));
  const sourceHash=digest(Buffer.from('{"id":"mini","version":2}'));
  const meta={summary:{id:'mini'},source:'scenarios/小卷.json',sourceSha256:sourceHash};
  const entry={id:'mini',source:meta.source,sourceSha256:sourceHash,sha256:digest(current),bytes:current.length,
    builtinScript:'scenarios/mini.js',scriptUrl:'scenarios/mini.js'};
  let requests=0;
  const load=(bytes,options={})=>V.readSmall({meta,entry,read:async p=>{assert.equal(p,'scenarios/mini.js');requests++;return bytes;},
    digest,isCurrent:()=>true,...options});
  const verified=await load(current);
  assert.equal(verified.ticket.id,'mini');assert.deepEqual(verified.bytes,current);
  assert.notEqual(verified.bytes,current);
  assert.equal(old.length,current.length);
  await assert.rejects(load(old),{code:'official-source-version-mismatch',message:/当前案卷未更改/});
  await assert.rejects(load(current,{meta:{...meta,sourceSha256:'f'.repeat(64)}}),versionError);
  assert.equal(requests,2,'摘要版本错误先拒绝，不读取正文');
  let release;
  const abort=new AbortController();
  const paused=new Promise(r=>{release=r});
  const pending=load(current,{read:()=>paused,signal:abort.signal});
  abort.abort();release(current);
  await assert.rejects(pending,{code:'project-cancelled'});
  let active=true;
  await assert.rejects(load(current,{digest:async bytes=>{active=false;return digest(bytes);},isCurrent:()=>active}),{code:'official-source-stale'});
  assert.equal(JSON.stringify(draft),before);
  console.log('PASS: 真实天启同源摘要、根 JSON 与脚本哈希一致；小卷同 ID 异版、取消、换卷明确拒绝，未写原案卷。');
})().catch(e=>{console.error(e);process.exitCode=1;});
