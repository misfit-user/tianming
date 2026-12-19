'use strict';
const path=require('node:path'),vm=require('node:vm'),esbuild=require('esbuild');
const all=x=>x&&typeof x==='object'?[x,...(x.children||[]).flatMap(all)]:[];
const text=x=>typeof x==='string'?x:(x?.children||[]).map(text).join('');
const wait=()=>new Promise(r=>setImmediate(r));
const children=items=>items.flat(Infinity).filter(x=>x!=null&&x!==false);
const h=(tag,attrs,...items)=>{
  if(!attrs||typeof attrs!=='object'||attrs.tag||Array.isArray(attrs)){items.unshift(attrs);attrs={};}
  const events={},node={tag,attrs,children:children(items),addEventListener:(k,fn)=>{events[k]=fn;},
    invoke:(k,event)=>events[k]?.(event),click(){node.clicked=true;},focus(){},select(){},remove(){node.removed=true;}};
  return node;
};
let bundle;
async function actualArchiveScreen(adapter,gameBridge){
  const sheets=[],files=[],notices=[],subscriptions=new Map();
  const emit=(event,value)=>{for(const cb of [...(subscriptions.get(event)||[])])cb(value);};
  const on=(event,cb)=>{
    if(!subscriptions.has(event))subscriptions.set(event,new Set());
    subscriptions.get(event).add(cb);
    return ()=>subscriptions.get(event)?.delete(cb);
  };
  const ports={h,replaceChildren(n,...items){n.children=children(items);},num:String,bus:{on,emit(event,text){notices.push([event,text]);emit(event,text);}},
    juan(opts){
      let end;
      const j={opts,why:null,get closing(){return !!j.why;},close(why){if(j.why)return;j.why=why;opts.onClosing?.(why);end(why);}};
      j.closed=new Promise(resolve=>{end=resolve;});sheets.push(j);return j;
    },cover:()=>({painted:Promise.resolve(),done(){}})};
  const names=Object.keys(ports);
  bundle??=esbuild.build({entryPoints:[path.join(__dirname,'../ui/screens/saves.js')],bundle:true,write:false,format:'cjs',platform:'browser',
    plugins:[{name:'archive-screen-browser-ports',setup(b){
      b.onResolve({filter:/^\.\.?\//},a=>({path:a.path,namespace:'mock-archive-browser'}));
      b.onLoad({filter:/.*/,namespace:'mock-archive-browser'},()=>({contents:'export const {'+names.join(',')+'}=ports;'}));
    }}]});
  const module={exports:{}};
  vm.runInNewContext((await bundle).outputFiles[0].text,{module,ports,setTimeout,clearTimeout,
    document:{getElementById:()=>null,body:{append(node){files.push(node);}}}});
  const game={saves:adapter,refereeTrial:gameBridge,on,select:{date:()=>({text:'案卷'})}};
  async function open(inGame=true){
    const sheet=module.exports.openSaves({game,inGame,onLoaded:cov=>cov.done()});
    const renderReady=async()=>{
      const deadline=Date.now()+4000;
      while(text(sheet.opts.content)==='检阅案卷……'&&Date.now()<deadline)await wait();
      if(text(sheet.opts.content)==='检阅案卷……')throw Error('actual archive directory did not render');
    };
    await renderReady();
    return {sheet,renderReady,action:k=>sheet.opts.actions.find(a=>a.label===k)?.onclick(),
      button:k=>all(sheet.opts.content).find(n=>n.tag.startsWith('button')&&text(n)===k)};
  }
  return {open,emit,files,sheets,notices};
}
module.exports={actualArchiveScreen,wait};
