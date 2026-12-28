'use strict';
// Exercise the tactical simulation from the actual game page, with no browser, network or rendering.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const page=fs.readFileSync(path.join(__dirname,'..','battle','index.html'),'utf8');
const script=[...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).sort((a,b)=>b.length-a.length)[0];
const runtime=script.slice(0,script.indexOf('function autoBattle('));
const elements=new Map();
const c={console,performance,assert,navigation:require('../battle/terrain-navigation'),motion:require('../battle/terrain-motion'),addEventListener(){},document:{getElementById(id){
  if(!elements.has(id))elements.set(id,{style:{},getContext:()=>null});return elements.get(id);
}},innerWidth:1280,innerHeight:720,TMBattleCommand:require('../battle/unit-command'),
  spawnFx(){},spawnSmoke(){},banner(){},shake(){},log(){},floater(){},elevAt:()=>0,updateHUD(){},victoryCheck(){}};
c.window=c;vm.createContext(c);vm.runInContext(runtime,c,{filename:'battle/index.html'});
function testTactics(){
  Math.random=()=>.5;
  function reset(persona='huangtaiji',dir='N'){
    WORLD={w:9000,h:9000};TERR={forests:[],hills:[]};NAV=null;MOTION=null;MAP={};
    state={persona,weather:'clear',time:1,kia:{ming:0,jin:0}};_battleDir=dir;units=[];shots=[];fx=[];duels=[];
    start0={ming:1000,jin:1000};aiAccum=0;
  }
  function add(id,side,sub,x,y,attrs={}){
    const u={id,side,sub,type:SUB[sub].base,x,y,name:id,alive:true,state:'steady',mor:72,sta:100,
      ammo:24,soldiers:1000,soldiers0:1000,supply:80,quality:'普通',training:70,gen:{n:id,mil:60,valor:60,int:60},
      stance:'line',facing:_faceAng(side),hidden:false,tx:null,ty:null,order:null,_meleeT:0,_chargeRun:0,...attrs};
    units.push(u);return u;
  }
  const group=[];
  function check(name,fn){try{fn();console.log('PASS '+name);}catch(err){console.error('FAIL '+name+' '+err.stack);group.push(name);}}
  check('五类射手在晴天、雾天和高地均有安全的自动射击区间，止射有效',()=>{
    for(const sub of ['bow','crossbow','musket','horse','cannon']){
      reset('daishan');const u=add('r','jin',sub,1800,400),t=add('t','ming','sword',1800,1500);
      const plain=rng(u);
      for(const weather of ['clear','fog','hill']){
        state.weather=weather==='fog'?'fog':'clear';TERR.hills=weather==='hill'?[{x:u.x,y:u.y,r:150}]:[];
        const range=rng(u);assert(range>CFG.engage+8,sub+' '+weather);
        if(weather==='fog')assert(range<plain);if(weather==='hill')assert(range>plain);
        t.y=u.y+range+3;assert(!pickFoeInRange(u));
        t.y=u.y+contactDist(u,t);assert(!pickFoeInRange(u));
        t.y=u.y+range*.76;assert.equal(pickFoeInRange(u),t);
        u._holdFire=false;u._fcd=0;enemyAI();const before=u.ammo;moveUnit(u,1/60);
        assert(u.ammo<before,sub+' should actually fire');u._fcd=0;u._holdFire=true;
        const after=u.ammo;moveUnit(u,1/60);assert.equal(u.ammo,after);
      }
    }
  });
  check('火铳避开友军，弓手避开友军混战及隐蔽者',()=>{
    reset();const g=add('g','jin','musket',2000,400),f=add('f','jin','sword',2000,650),t=add('t','ming','bow',2000,1400);
    assert.equal(pickFoeInRange(g),null);f.x+=160;assert.equal(pickFoeInRange(g),t);
    g.sub='bow';t.hidden=true;assert.equal(pickFoeInRange(g),null);t.hidden=false;f.y=t.y;t._inMelee=true;
    assert.equal(pickFoeInRange(g),null);enemyAI();moveUnit(g,1/60);assert.equal(g.ammo,24);
  });
  check('直冲必须有助跑，不能原地反复冲撞或让疲兵凭空恢复',()=>{
    for(const energy of [100,15]){
      reset('daishan');const h=add('h','jin','shock',2000,500,{sta:energy}),t=add('t','ming','sword',2000,2100);
      enemyAI();assert(h.sta<=energy);h.order='attack';h.target=t.id;h.stance='charge';
      for(let i=0;i<360&&dist(h,t)>contactDist(h,t);i++){moveUnit(h,1/60);state.time+=1/60;}
      assert(dist(h,t)<=contactDist(h,t));assert.equal(!!h._charging,energy>22);
      if(energy>22){
        assert(h._chargeRun>=CFG.chargeMinRun);resolveMelee(1/60);
        assert.equal(h._chargedOn,t.id);assert(!h._charging);moveUnit(h,1/60);assert(!h._charging);
      }
    }
  });
  check('四向布阵重复决策仍然绕翼，首接触在侧背，敌军隐蔽就停止追踪',()=>{
    for(const dir of ['N','S','E','W']){
      reset('huangtaiji',dir);const v=_dirVec();
      const h=add('h','jin','shock',4500+v.x*1600,4500+v.y*1600),t=add('t','ming','sword',4500,4500);
      for(let i=0;i<450&&dist(h,t)>CFG.engage;i++){if(i%36===0)enemyAI();moveUnit(h,1/60);state.time+=1/60;}
      assert(dist(h,t)<=CFG.engage,dir+' never reached');assert.notEqual(hitArc(t,h),'front',dir);
      t.hidden=true;enemyAI();assert.notEqual(h.target,t.id);
    }
  });
  check('远程不抢占步兵的夺点任务，受阻或溃逃后可换人',()=>{
    reset('daishan');const point=MAP._obj={x:2200,y:1100,r:185};
    const archer=add('arch','jin','bow',2200,900),a=add('a','jin','sword',2000,500),b=add('b','jin','sword',2600,300);
    add('t','ming','sword',2400,2100);enemyAI();
    assert.equal(a.tx,point.x);assert.equal(a.ty,point.y);assert.equal(a.order,'move');assert.notEqual(archer.ty,point.y);
    a.state='rout';enemyAI();assert.equal(b.tx,point.x);assert.equal(b.ty,point.y);
  });
  check('禁止开战后向林地瞬移，将领不单独占点，遇枪阵先避正面',()=>{
    reset();TERR.forests=[{x:4400,y:1700,r:150}];const h=add('h','jin','shock',2000,500);
    const s=add('s','ming','spear',2000,1850,{stance:'hold'});
    enemyAI();assert.equal(h.x,2000);assert.equal(h.y,500);assert(!h.hidden);assert.notEqual(h.target,s.id);
    MAP._obj={x:2130,y:980,r:90};const hero=add('hero','jin','shock',2130,880,{_hero:true,soldiers:20});
    const a=add('a','jin','sword',2000,400);enemyAI();assert.equal(a.ty,980);assert.notEqual(hero.ty,980);
  });
  check('调换两军的排列顺序不改变决策',()=>{
    function scenario(reversed){
      reset('daishan');add('A','jin','sword',2000,500);add('B','jin','sword',2100,500);
      add('X','ming','sword',1500,1500);add('Y','ming','sword',2500,1500);if(reversed)units.reverse();enemyAI();
      return ['A','B'].map(id=>[id,byId(id).target]);
    }
    assert.deepEqual(scenario(false),scenario(true));
  });
  check('实际寻路与战斗循环能接触，存在障碍时也不越界穿墙',()=>{
    reset('huangtaiji');const terrain={key:'test',w:WORLD.w,h:WORLD.h,
      props:[{kind:'house',x:4450,y:3760,size:155,rotation:.08}],crossings:[],
      heightAt:()=>0,isWater:()=>false,surfaceAt:()=>'plain',crossingAt:()=>null,forestAt:()=>false};
    TERR.tactical=terrain;NAV=navigation.create(terrain);MOTION=motion.create(NAV);
    const h=add('cavalry','jin','shock',4500,2700),t=add('shield','ming','sword',4500,4950,{stance:'hold'});
    add('arch','jin','bow',3600,2960);
    let min=Infinity;
    for(let i=0;i<360&&h.alive&&t.alive;i++){
      const old={x:h.x,y:h.y};step(1/40);min=Math.min(min,dist(h,t));
      assert(NAV.walkable(h.x,h.y));assert(NAV.segmentClear(old,h));
      assert(Number.isFinite(h.mor)&&Number.isFinite(h.soldiers));
    }
    assert(min<=CFG.engage+5,'expected contact');assert(t.soldiers<t.soldiers0);
  });
  check('预备队在后方，敌骑突入炮阵时主动保护，不等敌全军溃败',()=>{
    reset('defend');
    const guard=add('r','jin','shock',4100,2600);
    add('wing1','jin','heavy',3200,3700);add('wing2','jin','heavy',5900,3700);add('m','jin','heavy',4900,3800);
    const gun=add('g','jin','cannon',4100,2550);
    const intruder=add('i','ming','shock',3900,6000);enemyAI();assert.equal(guard.order,'hold');
    intruder.y=gun.y+400;enemyAI();assert.equal(guard.target,intruder.id);
  });
  check('多处要点的工作由不同阵列承担，重复判断不随意调换',()=>{
    reset('daishan');
    MAP._objs=[{x:2500,y:3000,r:400},{x:5000,y:3000,r:400}];MAP._obj=MAP._objs[0];
    const a=add('a','jin','spear',2300,1600),b=add('b','jin','sword',4700,1700);
    add('t','ming','sword',4100,6700);
    for(let i=0;i<3;i++){enemyAI();assert.equal(a.tx,2500);assert.equal(b.tx,5000);}
  });
  check('视野暂空仍按公开要地行军，不跟踪隐蔽者的坐标',()=>{
    function run(x){
      reset('daishan');MAP._obj={x:2300,y:1950,r:200};
      const u=add('u','jin','sword',2100,650),t=add('t','ming','sword',x,3150,{hidden:true});
      u.order='attack';u.target=t.id;u._focusId=t.id;
      enemyAI();assert.equal(u._aiPoint,0);assert.equal(u.order,'move');assert.equal(u.target,null);assert.equal(u._focusId,null);
      return [u.tx,u.ty];
    }
    assert.deepEqual(run(1000),[2300,1950]);assert.deepEqual(run(7800),[2300,1950]);
  });
  check('脱离接战的骑兵、正面拒马的长枪阵不占用夺点人选',()=>{
    reset('daishan');MAP._obj={x:2300,y:1700,r:200};
    const tired=add('t','jin','shock',2200,1570,{_withdrawUntil:5}),pike=add('p','jin','spear',2300,1400);
    const foot=add('s','jin','sword',3000,700);add('raid','ming','shock',2300,1790);
    enemyAI();assert.equal(tired._aiPoint,null);assert.equal(pike.order,'hold');assert.equal(foot._aiPoint,0);
    assert.equal(foot.ty,MAP._obj.y);
  });
  check('守敌已经入圈时，按看得见的兵力加派接应，各处要点仍有分工',()=>{
    reset('daishan');MAP._objs=[{x:2400,y:2000,r:220},{x:6700,y:2300,r:200}];MAP._obj=MAP._objs[0];
    add('a','jin','sword',2200,800);add('b','jin','sword',2600,600);
    add('c','jin','sword',6600,640);add('d','jin','sword',4200,520);
    const enemy=add('t','ming','sword',2400,2000,{soldiers:1500,soldiers0:1500});
    enemyAI();assert.equal(units.filter(u=>u._aiPoint===0).length,2);assert.equal(units.filter(u=>u._aiPoint===1).length,1);
    enemy.hidden=true;enemyAI();assert.equal(units.filter(u=>u._aiPoint===0).length,1);
  });
  check('已占据的要地在敌人逼近时留守，弹尽的弓骑仍能转为近战',()=>{
    reset('daishan');MAP._obj={x:2000,y:1700,r:220};state.obj={owner:'jin'};
    const a=add('a','jin','sword',2000,1700);add('x','ming','sword',2000,2140);
    enemyAI();assert.equal(a.order,'hold');assert.equal(a._aiPoint,0);
    reset('daishan');const fresh=add('r','jin','horse',2600,720,{ammo:0});add('x','ming','bow',2600,1800);
    enemyAI();assert(fresh.ammo>0);assert(fresh._skillCd>0);assert.notEqual(fresh.order,'attack');
    reset('daishan');const h=add('h','jin','horse',2600,720,{ammo:0,_skillCd:15}),t=add('t','ming','bow',2600,1800);
    enemyAI();assert.equal(h.target,t.id);assert.equal(h.order,'attack');moveUnit(h,1/60);
    assert.equal(h.ammo,0);assert(dist(h,t)<1080);
  });
  assert.deepEqual(group,[]);
}
vm.runInContext('('+testTactics.toString()+')()',c,{timeout:15000});
