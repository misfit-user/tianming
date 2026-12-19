'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {delivered}=require('./smoke-referee-native-courier-delivery');
const {screen,find}=require('./smoke-referee-annal-evidence');
const source=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'');
function stationery(c){
  const events=new Map(), noop=()=>{};
  function h(tag,props,...children){
    if(!props||typeof props!=='object'||props.tag||Array.isArray(props)){children.unshift(props);props={};}
    const node={tag,props,value:'',dataset:{},style:{},textContent:'',scrollWidth:500,clientWidth:500,
      classList:{toggle:noop,add:noop,remove:noop},children:[],addEventListener:noop,scrollIntoView:noop,focus:noop,
      querySelector(key){return node.children.find(x=>typeof x==='object'&&(x.tag===key||x.tag.split('.')[0]===key))||null;},
      append(...rows){node.children.push(...rows.flat(Infinity).filter(x=>x!=null&&x!==false));}};
    node.append(...children);
    return node;
  }
  Object.assign(c,{h,replaceChildren(node,...rows){node.children=[];node.append(...rows);},bus:{emit:noop},
    num:String,turnTag:String,homography:()=>'',avatar:()=>null,loadFonts:async()=>{},setTimeout:fn=>setImmediate(fn),
    qianzi(_,opts){let chosen=opts.value;return Object.assign(h('picker'),{getValue:()=>chosen,setValue:v=>chosen=v});}});
  c.document.querySelector=()=>null;
  const letters=vm.runInContext('(()=>{'+source('ui/adapter/letters.js')+'\n'+
    'return {letter,send,canDeliverOnly,offerDocumentReply,retireDocumentReply,planChoices,draft,setDraft,contacts,person,thread,inbox,'+
    'intercepted,routeAlerts,markRead,markAllRead,agents,act,reach,types,typeLabel,ciphers,URGENCY,SEND_MODES};})()',c);
  let reads=0;
  const mark=letters.markRead;
  letters.markRead=id=>{reads++;return mark(id);};
  const create=vm.runInContext('(()=>{'+source('ui/screens/letters.js')+'\nreturn createLetters;})()',c);
  const root=h('root'),t={reply:'回书',send:'遣使',compose:'拟书',excerpt:'摘录',empty:'无书',intercepted:'截获',hint:'写信',
    idle:'等信',mine:'本位',types:['personal'],dflt:'personal',to:name=>name,theirs:name=>name};
  const book=create({root,study:{onFrame:noop,setMemorialPaper:noop,setShot:noop},
    game:{letters,select:{date:()=>({text:'二月'})},perspective:()=>c.__newui.game.perspective(),on:(k,f)=>events.set(k,f)},
    profile:()=>({letters:t,desk:'案头',channels:[]})});
  return {book,root,letters,events,reads:()=>reads};
}
function button(n,label){
  if(n?.tag?.startsWith('button')&&n.children.includes(label))return n;
  return n?.children?.map(x=>button(x,label)).find(Boolean);
}
function text(n){return !n||typeof n!=='object'?String(n||''):n.textContent+' '+n.children.map(text).join(' ');}
if(require.main===module)(async()=>{
  let tested=false;
  await delivered('ok',{async committed({c,B,game:g,id}){
    const orig=g.letters[0],other=g.chars.find(x=>x.id==='a'),idx=g.shijiHistory.findIndex(x=>x.turn===2);
    assert(other);
    const incoming={id:'new-unrelated-inbox',from:other.name,fromId:other.id,to:orig.from,toId:orig.fromId,
      status:'returned',letterType:'personal',_npcInitiated:true,content:'与官驿无关的来札，请不要自动打开',reply:'',sentTurn:2,deliveryTurn:2,_playerRead:false};
    g.letters.unshift(incoming);
    const mail=stationery(c);
    let opened=0,pending,link;
    const ui=await screen(c,locate=>{opened++;link=locate;pending=mail.book.openOriginal(locate);});
    assert.equal(mail.letters.letter(orig.id).out,true);
    assert(mail.letters.inbox().fresh.some(x=>x.id===incoming.id));
    const show=()=>{
      const win=ui.open(idx),pane=find(win.opts.content,'div.an-courier-proof');
      pane.children[0].props.onclick();
      const action=button(pane,'打开原信');assert(action);
      return {win,action};
    };
    const good=show();
    good.action.props.onclick();await pending;
    assert.equal(good.win.why??(good.win.closing?'original-courier':null),'original-courier');
    assert.equal(opened,1);assert.equal(link(),orig.id);assert(mail.book.opened);
    const drawn=find(mail.root,'div.lt-flow');
    assert(drawn&&text(drawn).includes('令联络人核查乡学账册'));
    assert(!text(drawn).includes(incoming.content));assert.equal(incoming._playerRead,false);assert.equal(mail.reads(),0);
    good.action.props.onclick();assert.equal(opened,1);
    await mail.book.close();
    const duplicate=show();
    g.letters.push({...orig,content:'另一份同号驿函'});duplicate.action.props.onclick();
    assert.equal(opened,1);assert(!mail.book.opened);g.letters.pop();duplicate.win.close('dismiss');
    for(const disturbance of ['private','same-id-replacement','new-generation','preview']){
      const current=show();
      let release;c.loadFonts=()=>new Promise(r=>{release=r;});
      current.action.props.onclick();
      for(let n=0;n<14&&!release;n++)await new Promise(r=>setImmediate(r));
      assert(release&&!mail.book.opened);
      const paper=g.edicts.find(e=>e.id===id);
      const generation=c._tmLoadGen;
      if(disturbance==='private')paper.visibility='private';
      if(disturbance==='same-id-replacement')g.letters[g.letters.indexOf(orig)]={...orig};
      if(disturbance==='new-generation')c._tmLoadGen++;
      if(disturbance==='preview')ui.view(true);
      assert.equal(link(),null);
      release();await pending;
      assert(!mail.book.opened);assert(!text(find(mail.root,'div.lt-flow')).includes(orig.content));
      assert.equal(incoming._playerRead,false);assert.equal(mail.reads(),0);
      if(disturbance==='same-id-replacement')g.letters[g.letters.findIndex(x=>x.id===orig.id)]=orig;
      delete paper.visibility;c._tmLoadGen=generation;ui.view(false);c.loadFonts=async()=>{};
    }
    assert.equal(await mail.book.openOriginal(null),false);
    assert(!mail.book.opened);
    assert.equal(B.readPublicCourierAnnals(idx,2)[0].checkedDay,30);
    g.letters.splice(g.letters.indexOf(incoming),1); // Remove the added fixture before its baseline's third round.
    tested=true;
  }});
  assert(tested);
  console.log('PASS exact original outgoing letter opened from the live annals; no fallback after duplicate, stale, private or borrowed proof; no inbox read marks');
})().catch(e=>{console.error(e);process.exitCode=1;});

module.exports={stationery,text};
