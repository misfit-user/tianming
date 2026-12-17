'use strict';
// This bridge is native-only. A renderer can request the OS chooser, never
// nominate its own root; the chosen path and filesystem state stay in main.
const path=require('node:path');
const fs=require('node:fs/promises');
const {fileURLToPath}=require('node:url');
const CHANNEL='authoring-local-reference';
const safeError=(message)=>Object.assign(new Error(message),{publicMessage:message});
function inside(parent, target) {
  const rel=path.relative(parent,target);
  return !rel||(!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep));
}
async function approveRoot(chosen, options) {
  if(typeof chosen!=='string'||!path.isAbsolute(chosen))throw safeError('未选择有效的资料目录。');
  const selected=path.resolve(chosen);
  if(selected===path.parse(selected).root||/^\\\\/.test(selected))
    throw safeError('请选择本机专用资料文件夹，不能授权整个磁盘或网络共享。');
  if(options.home&&path.relative(options.home,selected)==='')
    throw safeError('请选择主目录中的资料子目录，不要授权整个主目录。');
  // Check both representations: the OS can return an alias and installations
  // may sit below an OS-standard alias. The service also requires a real directory.
  const real=await fs.realpath(selected);
  if(options.home){
    const home=await fs.realpath(options.home).catch(()=>options.home);
    if(path.relative(home,real)==='')throw safeError('不能授权整个主目录。');
  }
  for(const root of options.protectedRoots||[]){
    if(!root)continue;
    const folder=path.resolve(root),physical=await fs.realpath(folder).catch(()=>folder);
    if([folder,physical].some(p=>[selected,real].some(v=>inside(p,v)||inside(v,p))))
      throw safeError('此目录包含游戏程序或私有运行资料。请另选作品资料文件夹。');
  }
  return selected;
}
function register(ipc,{dialog,window,webRoots,home,protectedRoots,createService}){
  const owners=new WeakMap();
  const trusted=(event)=>{
    const win=window(),contents=win?.webContents, frame=event?.senderFrame;
    if(!win || win.isDestroyed() || !contents || contents!==event.sender ||
       !frame || frame!==contents.mainFrame || frame.parent)
      throw safeError('只允许当前剧本工坊页面使用本机资料。');
    let source;
    try {source=path.resolve(fileURLToPath(frame.url));} catch (_) {}
    if(!source||!webRoots().filter(Boolean).some(base=>path.relative(path.join(base,
      'preview','scenario-editor-reset-preview.html'),source)===''))
      throw safeError('当前页面没有本机资料权限。');
    return {win,contents,frame,source};
  };
  const stateFor=(contents)=>{
    if(owners.has(contents))return owners.get(contents);
    const state={service:createService(),generation:0,busy:false};
    owners.set(contents,state);
    const clear=()=>{state.generation++;state.service.close();};
    contents.on('did-start-navigation',(_event,_url,isInPlace,isMainFrame)=>{
      if(isMainFrame&&!isInPlace)clear();
    });
    contents.once('destroyed',clear);
    return state;
  };
  const str=(x,n,label)=>{
    if(typeof x!=='string'||x.length>n)throw safeError('无法识别'+label+'。');
    return x;
  };
  const offset=x=>{
    if(!Number.isSafeInteger(x)||x<0)throw safeError('请填写从 0 开始的字节位置。');
    return x;
  };
  ipc.handle(CHANNEL,async(event,action,value,other,more,last)=>{
    let state,held=false;
    try {
      const ctx=trusted(event);
      state=stateFor(ctx.contents);
      if(action==='close'){state.generation++;state.service.close();return {ok:true};}
      if(state.busy)throw safeError('上一项本机操作还没结束。');
      state.busy=held=true;
      const generation=state.generation,service=state.service;
      const current=()=>{
        const now=trusted(event);
        if(state.generation!==generation||now.frame!==ctx.frame||now.source!==ctx.source)
          throw safeError('资料权限已收回或页面已切换。请重新选择目录。');
      };
      let result;
      switch(action){
        case 'choose': {
          const choice=await dialog.showOpenDialog(ctx.win,{
            title:'授权国师查看本机资料目录',
            buttonLabel:'仅授权所选资料目录',
            properties:['openDirectory','dontAddToRecent']
          });
          current();
          if(choice.canceled||choice.filePaths.length!==1)return {ok:true,canceled:true};
          const root=await approveRoot(choice.filePaths[0],{home:home(),protectedRoots:protectedRoots()});
          current();result=await service.useRoot(root);break;
        }
        case 'open': result=await service.open(str(value,650,'相对路径'));break;
        case 'page': result=await service.page(offset(value));break;
        case 'find': result=await service.find(str(value,300,'关键词'),offset(other));break;
        case 'edit': result=await service.planEdit({pageToken:str(value,100,'当前页'),find:str(other,4096,'原文'),
          replacement:str(more,4096,'替换文字'),destination:str(last,650,'目标相对路径')});break;
        case 'move': result=await service.planMove({destination:str(value,650,'目标相对路径')});break;
        case 'commit': result=await service.confirm(str(value,100,'预览凭证'),async preview=>{
          current();
          const edit=preview.kind==='edit',detail=[
            '原文件：'+preview.source, '目标相对路径：'+preview.destination,
            edit?'原文件保留，现有目标文件不会被覆盖。':'移动成功后原位置不再有此文件。现有目标文件不会被覆盖。',
            edit?'字节偏移 '+preview.offset+'：\n原文：'+preview.before+'\n改为：'+(preview.after||'（空文本）'):'共 '+preview.size+' 字节，只在此授权目录内操作。'
          ].join('\n\n');
          const answer=await dialog.showMessageBox(ctx.win,{
            type:'question',title:'本机资料 · 最终确认',message:edit?'写入这份修改版？':'移动这份文件？',
            buttons:['取消',edit?'写入修改版':'确认移动'],defaultId:0,cancelId:0,noLink:true,detail
          });
          current();return answer.response===1;
        });break;
        default: throw safeError('未知的本机资料操作。');
      }
      current();return {ok:true,value:result};
    }catch(error){
      // Don't expose OS exceptions with absolute paths, nor private paths from
      // an internal error. Only the service's explicit public messages cross.
      return {ok:false,error:typeof error?.publicMessage==='string'?error.publicMessage.slice(0,400):
        '本机资料操作未完成。请核对目录、文件权限和文件是否仍在。'};
    }finally{if(held)state.busy=false;}
  });
}
module.exports={register,CHANNEL};
