// A public, save-local game register. Names select no application path,
// process, credential, office power, or automatic resource.
(function(root){
  'use strict';
  const R=root.TM.Referee;
  const prefix='裁判量·',kind='referee-register',cap=100;
  const units=Object.freeze(['点','人','户','件','处','里','日','次']);
  const reserved=new Set(['国库','帑廪','内帑','财政','银两','人口','户口','兵力','军队','民心','皇权','皇威','腐败','吏治']);
  const dict=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
  const nameOk=s=>typeof s==='string'&&s===s.normalize('NFKC')&&/^[\p{L}\p{N}]{2,18}$/u.test(s);
  const descOk=s=>typeof s==='string'&&/^[\p{L}\p{N} ，。；：、（）·—-]{4,80}$/u.test(s)&&s.trim()===s;
  const amount=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000;
  const receipt=r=>typeof r==='string'&&/^r[1-9]\d{0,9}$/.test(r);
  const canonical=s=>typeof s==='string'?s.normalize('NFKC').trim().toLowerCase():'';
  const copy=JSON.stringify;
  function isManaged(v){return v?.originKind===kind;}
  function open(g){return dict(g?.vars)&&!!g?._campaignId&&!!g?._timelineId&&g.clock?.enabled===true;}
  function validNumbers(min,max,value){return [min,max,value].every(amount)&&min<max&&min<=value&&value<=max;}
  function collision(g,p,name){
    const norm=canonical(name),defs=p?.variables;
    const rows=Array.isArray(defs)?defs:[...(Array.isArray(defs?.base)?defs.base:[]),...(Array.isArray(defs?.other)?defs.other:[])];
    return reserved.has(name)||Object.keys(g.vars).some(k=>canonical(k)===norm||canonical(k)===canonical(prefix+name)||
      canonical(g.vars[k]?.displayName)===norm||canonical(g.vars[k]?.name)===norm)||
      rows.some(v=>v&&(!v.sid||v.sid===g.sid)&&[v.name,v.label,v.displayName].some(n=>canonical(n)===norm));
  }
  function original(g,name){
    if(!open(g)||!nameOk(name))return null;
    const key=prefix+name,v=Object.hasOwn(g.vars,key)&&g.vars[key],m=v?._refereeMeasure;
    if(!isManaged(v)||!dict(m)||m.schema!==1||m.key!==key||m.campaign!==g._campaignId||
       !receipt(m.receipt)||!Number.isSafeInteger(m.turn)||m.turn<1||m.turn>g.turn||
       !Number.isSafeInteger(m.day)||m.day<1||m.day>g.clock.lastInferenceDay||
       !Number.isSafeInteger(m.sequence)||m.sequence<1||m.sequence>g.clock.inferenceSeq||
       v.displayName!==name||!descOk(v.desc)||!units.includes(v.unit)||!validNumbers(v.min,v.max,v.value)||
       v.readonly||v.readOnly||v.derived||v.formula||
       m.timeline!==g._timelineId&&!root.StateSnapshot?.ownsNativeOriginal?.(g,'referee-measure',m,m.turn))return null;
    return {key,v,m};
  }
  function declare(ref,win,input,stamp){
    const {g,p}=ref,{name,description,unit,min,max,value}=input;
    if(!open(g)||!ref.configured?.worldMeasures||ref.configured.clockWindow!==win||!receipt(stamp)||
       typeof ref.actor!=='string'||typeof ref.faction!=='string'||g.turn!==win.turn||
       !nameOk(name)||!descOk(description)||!units.includes(unit)||!validNumbers(min,max,value)||collision(g,p,name)||
       Object.values(g.vars).filter(isManaged).length>=cap)return null;
    const key=prefix+name,matter='p/'+win.turn+'/world/register-measure';
    const m=Object.freeze({schema:1,key,campaign:g._campaignId,timeline:g._timelineId,
      actor:ref.actor,side:ref.faction,turn:win.turn,day:win.toDay,sequence:win.inferenceSeq+1,matter,receipt:stamp});
    const row={originKind:kind,displayName:name,desc:description,unit,min,max,value,_refereeMeasure:m};
    g.vars[key]=row;
    return Object.freeze({key,matter,receipt:stamp,row:copy(row)});
  }
  function retained(g,done,saved){
    const same=world=>dict(world?.vars)&&Object.hasOwn(world.vars,done.key)&&copy(world.vars[done.key])===done.row&&
      world._campaignId===g._campaignId&&world._timelineId===g._timelineId&&world.playerCharacterId===g.playerCharacterId;
    return !!done&&g===root.GM&&same(g)&&(saved===undefined||same(saved));
  }
  const names=g=>open(g)?Object.values(g.vars).filter(v=>isManaged(v)&&original(g,v.displayName))
    .map(v=>v.displayName).slice(0,cap):[];
  const shape=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
  const str={type:'string'},int={type:'integer'};
  function tools(ctx,win,remember){
    const reads=new Map(),bad=reason=>({ok:false,changed:false,reason});
    let done=false;
    return [
      {name:'readWorldMeasure',description:'调本局确已登记的公开记量及口径或核同名是否缺；不读钱粮、隐情或系统设定。',
        parameters:shape({name:str}),handler(a,step){
          const ref=R.Turn.current(ctx),known=original(ref.g,a.name);
          if(!nameOk(a.name))return bad('取登记名的完整写法。');
          reads.set(a.name,{round:step.round,exists:collision(ref.g,ref.p,a.name)});
          return {ok:true,text:known?known.v.displayName+'：'+known.v.value+' '+known.v.unit+'｜'+known.v.desc+
            '｜允许范围 '+known.v.min+' 至 '+known.v.max+'。独立记量，不作实物或职权。':'未有可读的同名本局记量。'};
        }},
      {name:'declareWorldMeasure',effect:'runtime-write',
        description:'另轮登记一项本局独立公开游戏量。初值是裁判设定，不是历史实测；只改这张记量，不发令、不拨物资、不授权。确定含义、单位、上下限与初值。',
        parameters:shape({name:str,description:str,unit:{type:'string',enum:units},min:int,max:int,value:int}),handler(a,step){
          const ref=R.Turn.current(ctx),previous=reads.get(a.name);
          if(done||!previous||previous.round>=step.round||previous.exists)return bad('须另轮先查无同名；每窗最多登记一项，不改已有量。');
          const result=declare(ref,win,a,step.receiptId);
          if(!result)return bad('同名、记录上限、口径、数值范围或本窗授权不合，未登记；可以继续核阅五面。');
          remember(result);done=true;
          return {ok:true,changed:true,text:'本局设定 '+a.name+'：'+a.value+' '+a.unit+'，范围 '+a.min+' 至 '+a.max+'；没有改动原资源。'};
        }}
    ];
  }
  R.WorldMeasures={isManaged,open,tools,names,retained};
})(typeof window==='undefined'?globalThis:window);
