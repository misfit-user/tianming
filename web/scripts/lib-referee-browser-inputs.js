'use strict';
// Read-only gate for the full official browser rehearsal. No downloader,
// package execution, browser launch, or server start here.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),{execFileSync}=require('node:child_process');
const pin=Object.freeze({playwright:'1.66.1',chromium:'161.0.8219.4',revision:'1260'});
const wantsSha=/^[a-f0-9]{64}$/;
const relative=name=>typeof name==='string'&&name.length>0&&
  !name.includes('\\')&&!/[\x00-\x1f]/.test(name)&&name.split('/').every(x=>x&&x!=='.'&&x!=='..');
const readJson=file=>JSON.parse(fs.readFileSync(file,'utf8'));

function fileIn(root,key){
  if(!relative(key))throw Error('unsafe relative input: '+key);
  const file=path.resolve(root,key);
  try{
    const stat=fs.lstatSync(file);
    if(!stat.isFile()||!fs.realpathSync(file).startsWith(fs.realpathSync(root)+path.sep))
      throw Error('not a contained regular file: '+key);
    return {file,stat};
  }catch(e){if(e.code==='ENOENT')return null;throw e;}
}
function digest(file){
  const h=createHash('sha256'),fd=fs.openSync(file,'r'),buf=Buffer.alloc(1024*1024);
  try{for(let n;(n=fs.readSync(fd,buf,0,buf.length,null))>0;)h.update(buf.subarray(0,n));}
  finally{fs.closeSync(fd);}
  return h.digest('hex');
}
function checkBytes(found,want,key){
  if(!found)throw Error('missing: '+key);
  if(!Number.isSafeInteger(want?.bytes)||want.bytes<1||!wantsSha.test(want?.sha256||'')||
     found.stat.size!==want.bytes||digest(found.file)!==want.sha256)
    throw Error('size or SHA-256 differs from the recorded input: '+key);
}
function assetProof(root,overlay){
  const local=path.join(root,'ui','assets');
  const manifest=readJson(path.join(local,'manifest.json')),files=Object.entries(manifest.files||{});
  if(manifest.schema!=='tm-ui-assets/1'||!Object.hasOwn(manifest.files||{},'map/dem.png')||
     manifest.fileCount!==files.length||!Number.isSafeInteger(manifest.totalBytes)||
     files.reduce((n,[,w])=>n+w.bytes,0)!==manifest.totalBytes)
    throw Error('invalid checked-in UI asset manifest');
  const served=new Map(),errors=[];
  for(const [key,want] of files){
    try{
      const found=fileIn(local,key)||(overlay&&fileIn(overlay,key));
      checkBytes(found,want,key);
      served.set('ui/assets/'+key,found.file);
    }catch(e){errors.push(e.message);}
  }
  if(errors.length)throw Error(errors.length+' official assets unverified; '+errors.slice(0,4).join('; ')+
    '. Stage the official newui-assets-v1 extraction or set REFEREE_NEWUI_ASSETS.');
  return {files:served,count:files.length,bytes:manifest.totalBytes};
}
function browserPackage(dir){
  if(!dir)throw Error('REFEREE_BROWSER_TOOLS is unset (need existing pinned playwright-core)');
  const packageRoot=path.resolve(dir,'node_modules','playwright-core');
  const pkg=readJson(path.join(packageRoot,'package.json')),catalog=readJson(path.join(packageRoot,'browsers.json'));
  const row=catalog.browsers?.find(x=>x.name==='chromium');
  if(pkg.name!=='playwright-core'||pkg.version!==pin.playwright||
     row?.browserVersion!==pin.chromium||row.revision!==pin.revision)
    throw Error('need the pinned playwright-core '+pin.playwright+' / Chrome for Testing '+pin.chromium);
  return packageRoot;
}
function checkout(repo,expected){
  if(!/^[a-f0-9]{40}$/.test(expected||''))throw Error('REFEREE_ACCEPT_SHA must be the full approved Git commit');
  const git=(...args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8',maxBuffer:4*1024*1024,timeout:12000});
  const head=git('rev-parse','HEAD').trim();
  if(head!==expected)throw Error('checkout is '+head+' rather than the pinned commit');
  if(git('status','--porcelain','--untracked-files=no').trim())throw Error('tracked checkout is modified');
  return {head,tracked:new Set(git('ls-files','-z','--','web').split('\0').filter(Boolean).map(x=>x.slice(4)))};
}
function inspect({repo,env=process.env,sid}){
  const web=path.join(repo,'web'),issues=[];
  function check(label,fn){
    try{return fn();}
    catch(e){issues.push(label+': '+(e.code==='ENOENT'?'required local file is missing':e.message));return null;}
  }
  const source=check('checkout',()=>checkout(repo,env.REFEREE_ACCEPT_SHA));
  const inputs=check('assets',()=>assetProof(web,env.REFEREE_NEWUI_ASSETS&&path.resolve(env.REFEREE_NEWUI_ASSETS)));
  const driver=check('browser',()=>browserPackage(env.REFEREE_BROWSER_TOOLS));
  const scenario=check('official scenario',()=>{
    const m=readJson(path.join(web,'bundled-scenarios','manifest.json'));
    const rows=m.entries.filter(x=>x.id===sid&&x.active===true);
    if(rows.length!==1||!source?.tracked.has(rows[0].scriptUrl))throw Error('pinned official bundle not available for '+sid);
    const key=rows[0].scriptUrl;if(!key.startsWith('scenarios/'))throw Error('invalid original scenario path');
    checkBytes(fileIn(web,key),rows[0],key);
    return {sid,key,bytes:rows[0].bytes,sha256:rows[0].sha256};
  });
  function serve(key){
    if(!relative(key))return null;
    if(inputs?.files.has(key))return inputs.files.get(key);
    if(!source?.tracked.has(key))return null;
    return fileIn(web,key)?.file||null;
  }
  return {issues,driver,serve,report:{head:source?.head,assets:inputs&&{count:inputs.count,bytes:inputs.bytes},scenario,pin}};
}
module.exports={inspect,pin,assetProof,browserPackage};
