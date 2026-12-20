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
  const copy=JSON.stringify,permits=new WeakMap();
  function bound(g,k,v,expected,value,permit){
    const grant=permits.get(permit);
    if(!grant||grant.g!==g||grant.k!==k||grant.v!==v||grant.expected!==expected||grant.value!==value)return false;
    permits.delete(permit);
    return true;
  }
  function protectedPath(g,path){
    const key=/^vars\.(裁判量·[^.]+)(?:\.|$)/u.exec(String(path||'').replace(/^GM\./i,''))?.[1];
    return !!(key&&isManaged(g?.vars?.[key]));
  }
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
  function owns(g,type,m){
    return m.timeline===g._timelineId||root.StateSnapshot?.ownsNativeOriginal?.(g,type,m,m.turn)===true;
  }
  function sameRegistration(m,c){
    return c.key===m.key&&c.actor===m.actor&&c.side===m.side&&c.campaign===m.campaign&&
      c.registrationTimeline===m.timeline&&c.registrationSequence===m.sequence&&c.registrationReceipt===m.receipt;
  }
  function actionFor(g,v,m){
    const a=v?._refereeMeasureAction;
    return dict(a)&&a.schema===1&&a.operation==='measured-delta'&&sameRegistration(m,a)&&
      nameOk(a.name)&&descOk(a.description)&&Number.isSafeInteger(a.delta)&&a.delta!==0&&Math.abs(a.delta)<=v.max-v.min&&
      receipt(a.receipt)&&Number.isSafeInteger(a.turn)&&a.turn>=m.turn&&a.turn<=g.turn&&
      Number.isSafeInteger(a.day)&&a.day>m.day&&a.day<=g.clock.lastInferenceDay&&
      Number.isSafeInteger(a.sequence)&&a.sequence>m.sequence&&a.sequence<=g.clock.inferenceSeq&&
      owns(g,'referee-measure-action',a)?a:null;
  }
  function actionChange(g,v,m,c){
    if(!['action','actionSequence','actionReceipt'].some(k=>Object.hasOwn(c,k)))return true;
    const a=actionFor(g,v,m);
    return !!a&&c.action===a.name&&c.actionSequence===a.sequence&&c.actionReceipt===a.receipt&&
      c.sequence>a.sequence&&c.day>a.day&&c.after-c.before===a.delta;
  }
  function changeValid(g,v,m,c){
    return dict(c)&&c.schema===1&&sameRegistration(m,c)&&receipt(c.receipt)&&
      Number.isSafeInteger(c.turn)&&c.turn>=m.turn&&c.turn<=g.turn&&
      Number.isSafeInteger(c.day)&&c.day>m.day&&c.day<=g.clock.lastInferenceDay&&
      Number.isSafeInteger(c.sequence)&&c.sequence>m.sequence&&c.sequence<=g.clock.inferenceSeq&&
      validNumbers(v.min,v.max,c.before)&&c.before!==c.after&&c.after===v.value&&
      owns(g,'referee-measure-change',c)&&actionChange(g,v,m,c);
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
       !owns(g,'referee-measure',m)||m.initial!==undefined&&!validNumbers(v.min,v.max,m.initial)||
       (Object.hasOwn(v,'_refereeMeasureChange')?!changeValid(g,v,m,v._refereeMeasureChange):m.initial!==undefined&&m.initial!==v.value))return null;
    return {key,v,m};
  }
  function enabled(ref,win,stamp){
    return open(ref.g)&&ref.configured?.worldMeasures===true&&ref.configured.clockWindow===win&&receipt(stamp)&&
      typeof ref.actor==='string'&&typeof ref.faction==='string'&&ref.g.turn===win.turn;
  }
  function declare(ref,win,input,stamp){
    const {g,p}=ref,{name,description,unit,min,max,value}=input;
    if(!enabled(ref,win,stamp)||
       !nameOk(name)||!descOk(description)||!units.includes(unit)||!validNumbers(min,max,value)||collision(g,p,name)||
       Object.values(g.vars).filter(isManaged).length>=cap)return null;
    const key=prefix+name,matter='p/'+win.turn+'/world/register-measure';
    const m=Object.freeze({schema:1,key,campaign:g._campaignId,timeline:g._timelineId,
      actor:ref.actor,side:ref.faction,turn:win.turn,day:win.toDay,sequence:win.inferenceSeq+1,matter,receipt:stamp,initial:value});
    const row={originKind:kind,displayName:name,desc:description,unit,min,max,value,_refereeMeasure:m};
    g.vars[key]=row;
    return Object.freeze({key,matter,receipt:stamp,row:copy(row),operation:'declared'});
  }
  function writable(ref,win,name,stamp,prior){
    const entry=original(ref.g,name);
    return enabled(ref,win,stamp)&&entry&&prior&&entry.v===prior.ref&&copy(entry.v)===prior.row&&
      entry.m.actor===ref.actor&&entry.m.side===ref.faction?entry:null;
  }
  function revise(ref,win,input,stamp,prior,action){
    const {g}=ref,{name,expected,value}=input,entry=writable(ref,win,name,stamp,prior);
    if(!entry||expected!==entry.v.value||value===expected||!validNumbers(entry.v.min,entry.v.max,value)||
       action&&(actionFor(g,entry.v,entry.m)!==action||value-expected!==action.delta))return null;
    const {key,v,m}=entry,permit={};
    const matter='p/'+win.turn+'/world/'+(action?'apply-measure-action':'revise-measure');
    const write=root.TM.EdictEffects?.setRegisterValue;
    if(typeof write!=='function')return null;
    permits.set(permit,{g,k:key,v,expected,value});
    let result;
    try{result=write(g,key,expected,value,permit);}
    finally{permits.delete(permit);}
    if(!result?.ok||result.old!==expected||result.new!==value)return null;
    v._refereeMeasureChange=Object.freeze({schema:1,key,campaign:g._campaignId,timeline:g._timelineId,
      actor:ref.actor,side:ref.faction,turn:win.turn,day:win.toDay,sequence:win.inferenceSeq+1,matter,receipt:stamp,
      registrationTimeline:m.timeline,registrationSequence:m.sequence,registrationReceipt:m.receipt,before:result.old,after:result.new,
      ...(action?{action:action.name,actionSequence:action.sequence,actionReceipt:action.receipt}:{})});
    return Object.freeze({key,matter,receipt:stamp,row:copy(v),operation:action?'applied-action':'revised',before:result.old,after:result.new,unit:v.unit});
  }
  function defineAction(ref,win,a,stamp,prior){
    const entry=writable(ref,win,a.name,stamp,prior),g=ref.g;
    if(!entry||Object.hasOwn(entry.v,'_refereeMeasureAction')||!nameOk(a.action)||!descOk(a.description)||
       !Number.isSafeInteger(a.delta)||!a.delta||Math.abs(a.delta)>entry.v.max-entry.v.min)return null;
    const {key,v,m}=entry,matter='p/'+win.turn+'/world/define-measure-action';
    v._refereeMeasureAction=Object.freeze({schema:1,operation:'measured-delta',key,campaign:g._campaignId,timeline:g._timelineId,
      actor:ref.actor,side:ref.faction,turn:win.turn,day:win.toDay,sequence:win.inferenceSeq+1,matter,receipt:stamp,
      registrationTimeline:m.timeline,registrationSequence:m.sequence,registrationReceipt:m.receipt,
      name:a.action,description:a.description,delta:a.delta});
    return Object.freeze({key,matter,receipt:stamp,row:copy(v),operation:'defined-action'});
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
    const writer=R.Turn.current(ctx);
    const owned=names(writer.g).map(name=>original(writer.g,name))
      .filter(x=>x?.m.actor===writer.actor&&x?.m.side===writer.faction);
    const canRevise=owned.length>0;
    const canDefine=owned.some(({v})=>!Object.hasOwn(v,'_refereeMeasureAction'));
    const canUse=owned.some(({v,m})=>actionFor(writer.g,v,m));
    const available=[
      {name:'readWorldMeasure',description:'调本局确已登记的公开记量、口径与已存同名动作；也可核同名是否缺；不读钱粮、隐情或系统设定。',
        parameters:shape({name:str}),handler(a,step){
          const ref=R.Turn.current(ctx),known=original(ref.g,a.name);
          if(!nameOk(a.name))return bad('取登记名的完整写法。');
          reads.set(a.name,{round:step.round,exists:collision(ref.g,ref.p,a.name),
            ref:known?.v,row:known?copy(known.v):null});
          const action=known&&actionFor(ref.g,known.v,known.m);
          return {ok:true,text:known?known.v.displayName+'：'+known.v.value+' '+known.v.unit+'｜'+known.v.desc+
            '｜允许范围 '+known.v.min+' 至 '+known.v.max+'。独立记量，不作实物或职权。'+
            (action?' 本局动作「'+action.name+'」：每次 '+(action.delta>0?'+':'')+action.delta+' '+known.v.unit+'。'+action.description:''):
            '未有可读的同名本局记量。'};
        }},
      {name:'declareWorldMeasure',effect:'runtime-write',
        description:'另轮登记一项本局独立公开游戏量。初值是裁判设定，不是历史实测；只改这张记量，不发令、不拨物资、不授权。确定含义、单位、上下限与初值。',
        parameters:shape({name:str,description:str,unit:{type:'string',enum:units},min:int,max:int,value:int}),handler(a,step){
          const ref=R.Turn.current(ctx),previous=reads.get(a.name);
          if(done||!previous||previous.round>=step.round||previous.exists)return bad('须另轮先查无同名；每窗只办一项记量事务。');
          const result=declare(ref,win,a,step.receiptId);
          if(!result)return bad('同名、记录上限、口径、数值范围或本窗授权不合，未登记；可以继续核阅五面。');
          remember(result);done=true;
          return {ok:true,changed:true,text:'本局设定 '+a.name+'：'+a.value+' '+a.unit+'，范围 '+a.min+' 至 '+a.max+'；没有改动原资源。'};
        }}
    ];
    if(canRevise)available.push({name:'setWorldMeasure',effect:'runtime-write',
      description:'更订本身份原登记的一项公开游戏记量。必须另轮先读原册并给实读旧值；写确切范围内整数，不改口径、国库、官权或其他条。新值是裁判约定，不证明实测。',
      parameters:shape({name:str,expected:int,value:int}),handler(a,step){
        const ref=R.Turn.current(ctx),prior=reads.get(a.name);
        if(done||!prior?.ref||prior.round>=step.round)return bad('须另轮先读确切同名原册；每窗只办一项记量事务。');
        const result=revise(ref,win,a,step.receiptId,prior);
        if(!result)return bad('原登记身份、实读旧值、数值范围或本窗原本不合，未更订；可以继续核阅五面。');
        remember(result);done=true;
        const unit=' '+result.unit;
        return {ok:true,changed:true,text:a.name+'：原值 '+result.before+unit+'，实订 '+result.after+unit+'；原口径未改。'};
      }});
    if(canDefine)available.push({name:'defineWorldMeasureAction',effect:'runtime-write',
      description:'另轮为已确读的本身份独立记量命名一项固定增减办法。只登记中文名、解释和一次整数增量；本轮不执行，不给程序、原账或官权开新口。',
      parameters:shape({name:str,action:str,description:str,delta:int}),handler(a,step){
        const ref=R.Turn.current(ctx),prior=reads.get(a.name);
        if(done||!prior?.ref||prior.round>=step.round)return bad('须另轮先查原册；每窗只办一项记量事务。');
        const result=defineAction(ref,win,a,step.receiptId,prior);
        if(!result)return bad('该原册已有办法或身份、整数区间不合；不登记、不更订，可继续核五面。');
        remember(result);done=true;
        return {ok:true,changed:true,text:'已定义本局记量动作「'+a.action+'」，未改数值，不自动触发。'};
      }});
    if(canUse)available.push({name:'runWorldMeasureAction',effect:'runtime-write',
      description:'另轮按本身份原册已正式定义的动作名做一次固定增减。复查实际旧值，不替换旧口径、动作或范围。仅为游戏登记值，不报实地办理。',
      parameters:shape({name:str,action:str,expected:int}),handler(a,step){
        const ref=R.Turn.current(ctx),prior=reads.get(a.name),entry=original(ref.g,a.name);
        if(done||!prior?.ref||prior.round>=step.round||!entry)return bad('须另轮先查实际原册；每窗只办一项记量事务。');
        const action=actionFor(ref.g,entry.v,entry.m);
        if(!action||action.name!==a.action)return bad('没有该名真动作，未更订。');
        const result=revise(ref,win,{name:a.name,expected:a.expected,value:a.expected+action.delta},step.receiptId,prior,action);
        if(!result)return bad('原册、旧值或计算后界限不合，未运行所定办法；可以继续核五面。');
        remember(result);done=true;
        return {ok:true,changed:true,text:'执行本局记量动作「'+a.action+'」：'+result.before+' → '+result.after+' '+result.unit+'。未改其他原账。'};
      }});
    return available;
  }
  R.WorldMeasures={isManaged,open,tools,names,retained,consumeRegisterWrite:bound,protectedPath};
})(typeof window==='undefined'?globalThis:window);
