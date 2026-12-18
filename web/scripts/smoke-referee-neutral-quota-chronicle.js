'use strict';
const assert=require('node:assert/strict');
const {setup,installJudge,verify}=require('./smoke-referee-exam-quota-turn');
async function run(){
  const w=await setup();installJudge(w,{invalidChronicle:true});
  const r=await w.B.run(w.B.request().ticket);
  assert.equal(r.state,'committed',w.errors.join('\n'));
  verify(w,w.game,w.c.P.keju,2);
  for(const key of ['autosave','slot_0']){
    const g=(await w.db.api.load(key)).gameState.GM;
    verify(w,g,g._savedKeju,2);
    const pub=g.shijiHistory[0];
    assert.equal(pub.shizhengji,w.R.PublicHistory.text);
    assert.doesNotMatch(JSON.stringify(pub),/unrelated|350|370|开科|录取/);
  }
  for(const kind of ['cut','broken','no-exam','another-matter']){
    const x=await setup();
    if(kind==='no-exam')x.game.edicts.at(-1).status='draft';
    if(kind==='another-matter')x.game.currentIssues=[{id:'fixture-second-case',title:'另案未查',description:'尚待核验另一件公开事项。',status:'pending',visibility:'public'}];
    let sawStory=false;
    installJudge(x,{requested:kind!=='no-exam',invalidChronicle:kind!=='cut',format:kind,deferSecond:kind==='another-matter',walked:()=>{sawStory=true;}});
    assert.equal((await x.B.run(x.B.request().ticket)).state,'rolled-back',kind);
    assert(sawStory,'negative must reach actual chronicle stage: '+kind);
    assert.equal(x.c.GM.turn,1);assert.equal(x.c.P.keju.quotaPerExam,350);
    for(const key of ['autosave','slot_0'])assert.equal(await x.db.api.load(key),null);
    assert.equal(x.online(),0);
  }
  console.log('PASS narrow neutral chronicle: valid original amount commits; bad story not stored; invalid transport/other matters roll back.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
