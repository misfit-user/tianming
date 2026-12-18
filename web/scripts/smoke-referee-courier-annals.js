'use strict';
const assert=require('node:assert/strict');
const {delivered}=require('./smoke-referee-native-courier-delivery');
const {screen,find}=require('./smoke-referee-annal-evidence');
const {restoreFixture}=require('./smoke-referee-portable-memos');
const copy=x=>JSON.parse(JSON.stringify(x));
function idx(g){return g.shijiHistory.findIndex(r=>r.turn===2);}
(async()=>{
  let pending=false,opened=false;
  const w=await delivered('ok',{
    beforeCommit({B,game:g}){
      assert(g.letters[0]._refereeArrived,'the real postal step already staged the seal');
      assert(idx(g)>=0);
      assert.equal(B.readPublicCourierAnnals(idx(g),2),null,'staged arrival must not be visible while both native slots are pending');
      pending=true;
    },
    async committed({B,game:g,c,id}){
      const ui=await screen(c),at=idx(g),l=g.letters[0],t=g._edictTracker[0],q=g.qijuHistory.find(x=>x._edictRef===id),
        e=g.edicts.find(x=>x.id===id),r=t.outcomes.find(x=>x.turn===2),record=g.shijiHistory[at];
      const view=()=>B.readPublicCourierAnnals(at,2);
      const facts=[{dispatchDay:l._sentDay,expectedDay:l._deliveryDay,checkedDay:30}];
      assert.notEqual(facts[0].expectedDay,facts[0].checkedDay,'planned arrival is not the day the engine checked it');
      assert.deepEqual(copy(view()),facts);
      assert.equal(B.readPublicCourierAnnals(at,1),null);
      assert.equal(B.readPublicCourierAnnals(idx(g)+1,2),null);
      assert.equal(B.readPublicAnnals(at,2),null,'postal delivery is not a settled statute');
      assert.equal(B.readPublicReviewAnnals(at,2),null,'postal delivery does not consume a case reminder');
      const archive=JSON.stringify(g.shijiHistory), go=()=>ui.open(at);
      const first=go(),box=find(first.opts.content,'div.an-courier-proof');
      assert(!JSON.stringify(box).includes('核到已送达'));
      box.children[0].props.onclick();
      assert.match(JSON.stringify(box),/日序 30 核到已送达.*未取得收函人回书或承办回报，不算办结/);
      for(const term of [id,l.id,l.to,'令联络人核查乡学账册'])assert(!JSON.stringify(box).includes(term));
      ui.view(true);assert.equal(view(),null);assert.deepEqual(box.children,[]);
      ui.view(false);assert.deepEqual(box.children,[]);first.close();
      const second=go(),body=find(second.opts.content,'div.an-courier-proof'),read=body.children[0];
      e.visibility='private';read.props.onclick();assert.deepEqual(body.children,[]);delete e.visibility;
      second.close();
      function rejected(row,k,value){
        const old=row[k],had=Object.hasOwn(row,k);
        row[k]=value;assert.equal(view(),null,k);if(had)row[k]=old;else delete row[k];
      }
      rejected(q,'audience','ruler');rejected(l,'private',true);rejected(t,'hidden',true);rejected(record,'hidden',true);
      rejected(l._refereeArrived,'day',31);rejected(l._refereeArrived,'timeline','another-timeline');
      rejected(l,'_refereeArrived',undefined);rejected(r,'feedback','fabricated receipt');
      g.letters.push({...l,id:'related-conflict'});assert.equal(view(),null);g.letters.pop();
      assert.deepEqual(copy(view()),facts);
      assert.equal(JSON.stringify(g.shijiHistory),archive,'private report UI reads never paste details into the public annal');
      opened=true;
    }
  });
  assert(pending&&opened);
  const {B,c}=w;
  restoreFixture(c);c.closeSaveManager=()=>{};
  assert(await c.SaveManager.loadFromSlot(0),[...w.notices,...w.errors].join('\n'));
  assert.equal(B.ownsView(c.GM,c.P),false,'original saved book can be read without reopening a live rehearsal');
  const fact=B.readPublicCourierAnnals(idx(c.GM),2);
  assert.equal(fact?.[0].checkedDay,30);
  let portable;
  c.TM.fileExport={async saveJsonParts(parts){portable=parts.join('');return {mode:'fixture-only'};}};
  const originalStamp=copy(c.GM.letters[0]._refereeArrived);
  await c.SaveManager.exportSave(0);
  const exported=JSON.parse(portable),letter=exported.gameState.GM.letters[0];
  assert(!Object.hasOwn(letter,'_refereeArrived'));assert.equal(letter.status,'delivered');
  assert.deepEqual(copy(c.GM.letters[0]._refereeArrived),originalStamp);
  assert(exported.gameState.GM._edictTracker[0].outcomes.some(r=>r.source==='official-courier-arrival'));
  // An older copy may still contain the local attestation. Import projects it
  // again without stripping the historical delivery record or the letter.
  letter._refereeArrived=originalStamp;
  portable=JSON.stringify(exported);
  c.FileReader=class{readAsText(){this.onload({target:{result:portable}});}};
  assert(await c.SaveManager.importSave({},3));
  assert(await c.SaveManager.loadFromSlot(3));
  assert.equal(B.readPublicCourierAnnals(idx(c.GM),2),null);
  assert(!Object.hasOwn(c.GM.letters[0],'_refereeArrived'));
  assert.equal(c.GM.letters[0].status,'delivered');
  assert.equal(w.online(),0);
  console.log('PASS original Annals button only reads the durable paired postal proof in its original scope, not a copied, private or changed source');
})().catch(e=>{console.error(e);process.exitCode=1;});
