'use strict';
// Exercise the official legacy office mirror and the exact character self-knowledge prompt.
const assert = require('assert/strict'), vm = require('vm'), path = require('path'), fs = require('fs');
const root=path.resolve(__dirname,'..');
const sc=JSON.parse(fs.readFileSync(path.join(root,'../scenarios/天启七年·九月（官方）.json'),'utf8'));
const department=sc.officeTree.find(n=>n.name==='户部');
const post=department.positions.find(p=>p.name==='户部尚书');
const characters=sc.characters.filter(c=>['毕自严',post.holder].includes(c.name));
const holder=characters.find(c=>c.name===post.holder), bi=characters.find(c=>c.name==='毕自严');
const G={sid:sc.id,turn:4,officeTree:[department],chars:characters,playerInfo:sc.playerInfo,fiscalConfig:sc.fiscalConfig,
  facs:sc.factions.map(({id,name})=>({id,name})),
  guoku:{money:50000000,balance:50000000,ledgers:{money:{stock:88690000},grain:{stock:10000},cloth:{stock:5000}}}};
const c=vm.createContext({GM:G,P:{playerInfo:G.playerInfo},console:{log(){},warn(){},error(){}},document:{addEventListener(){}},EndTurnHooks:{register(){}},SettlementPipeline:{register(){}}});
c.window=c;
for(const file of ['tm-office-holder-state','tm-public-treasury','tm-office-system','tm-char-economy-engine','tm-char-full-schema']){
  vm.runInContext(fs.readFileSync(path.join(root,file+'.js'),'utf8'),c,{filename:file});
}
c._initOfficePublicTreasury(G.officeTree);
const engine=c.CharEconEngine, prompt=c.CharFullSchema.toAIContext;
for(const ch of characters) {
  engine.ensureCharResources(ch);
  engine.updatePublicTreasuryMirror(ch);
  ch.resources.privateWealth.money=321;
}
assert.equal(post.publicTreasury.money.stock,850000);
const saved=JSON.stringify(G.guoku);
assert.match(prompt(holder),/国库.*88690000两/);
assert.doesNotMatch(prompt(holder),/85\.0万|家私[^\n]*公库/);
assert.doesNotMatch(prompt(bi),/85\.0万|88690000|掌公库/,'南京官衔不能推得中央账');
assert.equal(JSON.stringify(G.guoku),saved);
assert.equal(post.publicTreasury.money.stock,850000,'提示不可改写官职资产');
assert.equal(holder.resources.privateWealth.money,321);
assert.equal(holder.resources.publicTreasury.balance,850000,'不把主库塞给挪用、追亏等私产逻辑');
const xu=sc.characters.find(c=>c.name==='徐光启');
G.chars.push(xu);
engine.ensureCharResources(xu);
xu.resources.publicTreasury.linkedPost='左侍郎';
xu.resources.publicTreasury.balance=50000;
xu.resources.publicPurse={money:50000};
assert.doesNotMatch(prompt(xu),/所掌[国公]库/,'告归无实职时不沿用旧镜像');
post.actualHolders=[{characterId:xu.id,name:xu.name}];
assert.match(prompt(xu),/国库.*88690000两/,'实任先于旧链接和过期头衔');
assert.doesNotMatch(prompt(xu),/5\.0万|50000两/);
post.actualHolders=[{characterId:bi.id,name:bi.name}]; // former holder and both character mirrors remain stale
assert.match(prompt(bi),/国库.*88690000两/);
assert.doesNotMatch(prompt(holder),/85\.0万|88690000|掌公库/);
G.guoku.ledgers.money.stock=0;
assert.match(prompt(bi),/国库.*0两/);
assert.doesNotMatch(prompt(bi),/50000000|85\.0万/);
G.guoku.ledgers.money.stock=41;
assert.match(prompt(bi),/国库.*41两/);
for(const change of [{enabled:false},{status:'abolished'},{expiresTurn:4},{authorityFactionId:'other'},{treasuryBinding:{role:'none'}}]){
  Object.assign(post,change);
  assert.doesNotMatch(prompt(bi),/国库.*41两/);
  for(const k of Object.keys(change))delete post[k];
}
post.actualHolders=[{name:bi.name}];
G.chars.push({id:'other',name:bi.name});
assert.doesNotMatch(prompt(bi),/国库.*41两/,'重名不可读');
G.chars.pop();
G.publicTreasuryConfig={schema:'tm-public-treasury/2',accounts:[{id:'dep-account',name:'部库',kind:'physical',source:{kind:'department',id:'department'}}]};
post.id='position';department.id='department';post.holder=bi.name;post.holderId=bi.id;
department.publicTreasury={money:{stock:617},grain:{stock:0},cloth:{stock:0}};
assert.doesNotMatch(prompt(bi),/41两|85\.0万/,'显式账号未授权，旧镜像不兜底');
post.treasuryBinding={role:'oversight',accountRef:'dep-account'};
assert.match(prompt(bi),/公库.*617两/);
assert.doesNotMatch(prompt(bi),/41两|85\.0万/,'只读获授权的部库');
const palace={id:'palace-post',name:'内库官',holderId:bi.id,holder:bi.name,actualHolders:[{characterId:xu.id,name:xu.name}],
  treasuryBinding:{role:'custodian',accountRef:'neitang'}};
department.positions.push(palace);
G.neitang={money:333,grain:0,cloth:0};
assert.match(prompt(bi),/部库.*617两/);
assert.doesNotMatch(prompt(bi),/内府|333两|950两/,'旧持有人不得借兼任的部库窥见内库');
palace.actualHolders=[{characterId:bi.id,name:bi.name}];
assert.match(prompt(bi),/部库.*617两/);
assert.match(prompt(bi),/内府.*333两/);
assert.doesNotMatch(prompt(bi),/950两/,'两个有效账户各自报账，不合并');
post.status='abolished';
assert.doesNotMatch(prompt(bi),/部库|617两/);
assert.match(prompt(bi),/内府.*333两/);
console.log('[smoke-char-treasury-context] PASS official holder, succession, zero, stale cache, scope, declared accounts');
