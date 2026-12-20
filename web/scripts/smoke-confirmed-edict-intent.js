// Exact publication path in a local VM. No provider or network.
'use strict';
const A=require('node:assert/strict'),{boot,plain}=require('./lib-referee-stub');

function setup(){
  const g={running:true,turn:7,_campaignId:'campaign',_timelineId:'timeline',edicts:[],qijuHistory:[]};
  const actor={id:'lord',name:'李甲',isPlayer:true,alive:true,location:'京师',factionId:'home'};
  const local={id:'official',name:'钱乙',isPlayer:false,alive:true,location:'外州',factionId:'home'};
  const fac={id:'home',name:'本方',leader:'李甲',leaderId:actor.id};
  const all=[actor,local];
  g.chars=all;g.playerCharacterId=actor.id;
  g.mapData={regions:[{id:'home-cell'},{id:'remote-cell'}]};
  g.playerInfo={characterId:actor.id,characterName:actor.name,leaderIsPlayer:true,
    playerRole:'君主',factionId:fac.id,factionLeader:actor.name};
  const p={playerInfo:{...g.playerInfo},keju:{enabled:true,quotaPerExam:350}};
  const text={value:''};
  const c=boot(null,{globals:{GM:g,P:p,getTSText:()=>'初三',toast(){},$$(id){return id==='edict-polished-text'?text:null;},
    document:{getElementById:id=>id==='edict-polished-text'?text:null},fetch(){throw Error('unexpected network');},
    TMMapLocations:{placeRegionIds(loc){return [loc==='京师'?'home-cell':'remote-cell'];}}},
    after:['tm-edict-confirmed-intent.js','tm-hongyan-edict-ui.js']});
  c.TM.Player={getOriginalPlayerId:()=>actor.id,getCharacter:()=>actor};
  c.TM.Referee.Writes={define(){},DEGREES:['轻'],localLedgerOwner:()=>fac,
    find(_kind,key){return {it:all.find(p=>p.id===key||p.name===key)}},mapAuthority:()=>true};
  const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
  for(const f of ['tm-referee-write-civic.js','tm-referee-write-governance.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..',f),'utf8'),c,{filename:f});
  c.TM.Referee.Pending={playerSeat:()=>c.GM.playerCharacterId===actor.id&&!actor.deposed?{a:actor,f:fac,ruler:true}:null};
  c.TM.Qiju={recordEntry(row){c.GM.qijuHistory.push(row);}};
  c._edictEl=id=>id==='edict-polished-text'?text:null;
  const api=c.TM.EdictConfirmedIntent;
  function publish(body,choice,mode='replace'){
    text.value=body;
    const token=choice&&api.prepare(api.open(c.GM).ticket,choice,body);
    if(choice)A.ok(token);
    return c._applyPolishedEdict(mode,token);
  }
  return {c,g,p,actor,local,text,api,publish};
}
{
  const x=setup(), body='诏准下科取士名额由350人调至370人。';
  const plainEdict=x.publish(body);
  A.equal(plainEdict.status,'promulgated');A.equal(plainEdict._examPlacesOrigin,undefined);
  A.equal(x.g.qijuHistory[0]._edictRef,plainEdict.id);
  const explicit=x.publish('下科或宜增额，详见御定之数！',{kind:'quota',to:370});
  A.equal(explicit._examPlacesOrigin.to,370);A.equal(x.p.keju.quotaPerExam,350);
  A.equal(plainEdict.status,'draft');A.equal(x.g.qijuHistory[1]._edictRef,explicit.id);
  const stored=plain(x.g);x.c.GM=stored;
  const reopened=stored.edicts.at(-1);
  A.equal(x.api.read(stored,reopened).from,350);A.equal(x.api.read(stored,reopened).to,370);
  for(const [k,v] of [['id','edict-7-101-2'],['text','另拟正文'],['polishVersion',1],['turn',8]]){
    A.equal(x.api.read(stored,{...reopened,[k]:v}),null,k);
  }
  stored._timelineId='copy';A.equal(x.api.read(stored,reopened),null);
}
{
  const x=setup(), free=x.publish('令钱乙核查乡学账册。');
  A.equal(free._governanceOrigin,undefined);
  const explicit=x.publish('命远方主管详核学籍！',{kind:'dispatch',toId:x.local.id});
  A.equal(explicit._governanceOrigin.toId,x.local.id);A.equal(explicit._confirmedEdictIntent.action.region,'remote-cell');
  const y=x.c.TM.Referee.Civic;
  A.ok(y.originalDeclaration(x.g,explicit));
  x.local.location='京师';A.equal(y.originalDeclaration(x.g,explicit),null);
}
{
  const x=setup(), api=x.api, body='改定取士。', unknown={kind:'quota',to:40};
  const r=api.open(x.g);A.equal(api.prepare(r.ticket,unknown,body),null);
  const token=api.prepare(r.ticket,{kind:'quota',to:370},body);A.ok(token);
  x.text.value='另拟正文。';A.equal(x.c._applyPolishedEdict('replace',token),false);
  A.equal(x.g.edicts.length,0);A.equal(x.g.qijuHistory.length,0);
  x.text.value=body;A.equal(x.c._applyPolishedEdict('replace',token),false);A.equal(x.g.edicts.length,0);
  let current=api.open(x.g);x.c._tmLoadGen=1;A.equal(api.prepare(current.ticket,{kind:'quota',to:370},body),null);
  current=api.open(x.g);api.retire(current.ticket);A.equal(api.prepare(current.ticket,{kind:'quota',to:370},body),null);
  current=api.open(x.g);x.actor.deposed=true;A.equal(api.prepare(current.ticket,{kind:'quota',to:370},body),null);
  A.equal(api.open(x.g),null);
  A.equal(x.publish(body).status,'promulgated');A.equal(x.g.edicts.at(-1)._examPlacesOrigin,undefined);
}
{
  const x=setup();
  const enact=x.publish('以乡教为常制！',{kind:'enact',name:'崇文兴学'});
  A.equal(enact._governanceOrigin.kind,'enact');
  const look=x.api.open(x.g);
  A.equal(x.api.prepare(look.ticket,{kind:'enact',name:'文教一概兴复'},'只写正文'),null);
  A.equal(x.g.customPolicies,undefined,'颁行只留据，未替原写主立策');
  A.equal(x.publish('手稿不盖原意。',null,'keep')._confirmedEdictIntent,undefined);
}
console.log('PASS 明确原意、原诏版本/原席/地证与真实颁行入口；自由稿和手稿无新增原凭');
