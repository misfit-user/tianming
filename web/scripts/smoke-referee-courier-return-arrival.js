'use strict';
const assert=require('node:assert/strict');
const {sent}=require('./smoke-referee-courier-return-dispatch');
const {stationery,text}=require('./smoke-referee-courier-original-link');
const {tick}=require('./lib-storage-read-deadlines');
const {restoreFixture}=require('./smoke-referee-portable-memos');

const body='谨禀：原令确已收到。所嘱事项尚无可核办理结果，此非复命。';
function find(n,p){
  if(n&&typeof n==='object'){
    if(p(n))return n;
    return n.children?.map(x=>find(x,p)).find(Boolean);
  }
}
async function arrival(kind){
  await sent('ok',async(w,advance)=>{
    const {c,game:g,R,db,B}=w,reply=g.letters.find(R.PublicHistory.isCourierReply),id=reply.id;
    const day=c.getCurrentGameDay();
    assert(day>=reply._deliveryDay);
    assert(g.letters.some(l=>l.content==='寻常来函。'&&l.status==='returned'));
    const edict=g.edicts.find(e=>e.id===w.id),office=g.facs[0].officeTree[0].positions.find(x=>x.id==='pl');
    if(kind==='private')edict.visibility='private';
    if(kind==='retired')office.expiresTurn=g.turn;
    if(kind==='reappointed'){
      const former=office.actualHolders[0]._appointmentEpisode;
      assert.equal(c._offDismissCharacter(office,'l').ok,true);
      const next=c._offAppointCharacter(office,'l');
      assert.equal(next.ok,true);
      assert.notEqual(next.holder._appointmentEpisode,former);
    }
    if(kind==='missing')delete reply._refereeCourierReturn;
    if(kind==='duplicate')g.letters.push({...reply,content:'不同正文的同号来函'});
    if(kind==='wrong-day')reply._deliveryDay--;
    let preview=false;c.__newui={game:{perspective:()=>({previewing:preview})}};
    const mail=stationery(c),live=()=>g.letters.find(l=>l.id===id);
    assert.equal(mail.letters.letter(id),null);
    mail.letters.markRead(id);assert.equal(reply._playerRead,false);
    assert.deepEqual([...R.Turn.takeCourierReplyLanding({})||[]],[]);
    const disk=[...w.worldBooks.backings.values()][0];
    if(kind==='abort'||kind==='ok')disk.options.holdWrites=true;
    const work=advance();
    if(kind==='abort'||kind==='ok'){
      async function next(){
        const end=Date.now()+4000;
        do{
          const tx=disk.transactions.find(t=>t.mode==='readwrite'&&!t.finished&&!t.aborted);
          if(tx)return tx;
          await tick();
        }while(Date.now()<end);
        throw Error(w.errors.join('\n')||'native final save not reached');
      }
      (await next()).complete();const main=await next();
      assert.equal(live().status,'returned');
      assert.equal(mail.letters.letter(id),null,'no read while native dual-slot write is unresolved');
      mail.letters.markRead(id);assert.equal(live()._playerRead,false);
      disk.options.holdWrites=false;if(kind==='abort')main.abort();else main.complete();
    }
    assert.equal((await work).state,kind==='abort'?'rolled-back':'committed',w.errors.join('\n'));
    const arrived=['ok','retired','reappointed'].includes(kind),mark=live()._refereeCourierReturned;
    assert.equal(live().status,arrived?'returned':'traveling');
    for(const key of ['autosave','slot_0']){
      const saved=(await db.api.load(key)).gameState.GM;
      const original=saved.letters.find(l=>l._edictId===w.id);
      const delivered=saved.letters.find(l=>l.id===id);
      assert.equal(original.status,'delivered');assert.equal(original.reply,'');
      assert.equal(delivered.status,arrived?'returned':'traveling');
      assert.equal(delivered._playerRead,false);
      assert.equal(saved._edictTracker[0].progressPercent,0);
      assert.equal(saved._edictTracker[0].status,'pending');
      for(const risk of [saved._aiMemory,saved._memoryArchiveFull,saved.evtLog,saved.shijiHistory])
        assert(!JSON.stringify(risk||[]).includes(body));
      assert.equal(R.PublicHistory.portableWorld(saved).letters.some(R.PublicHistory.isCourierReply),false);
    }
    if(!arrived){
      assert.equal(mail.letters.letter(id),null);return;
    }
    assert.equal(mark.day,day);assert(mark.day>live()._deliveryDay);
    assert.equal(live().reply,'');assert.equal(c._ltCanReplyToOriginal(live()),false);
    const native=mail.letters.letter(id);
    assert.equal(native.at,day);assert.equal(native.content,body);
    assert.equal(native.can.reply,false);assert.equal(native.can.excerpt,false);
    preview=true;assert.equal(mail.letters.letter(id),null);
    mail.letters.markRead(id);assert.equal(live()._playerRead,false);
    preview=false;
    const t=live()._refereeCourierReturned.day;
    live()._refereeCourierReturned.day--;assert.equal(mail.letters.letter(id),null);
    live()._refereeCourierReturned.day=t;edict.visibility='private';assert.equal(mail.letters.letter(id),null);
    delete edict.visibility;
    if(kind==='ok'){
      await mail.book.open();
      assert.equal(live()._playerRead,false);
      const option=find(mail.root,n=>n.tag?.startsWith('button.lt-li')&&text(n).includes('谨禀'));
      assert(option,'native mailbox has an explicit original return row');
      option.props.onclick();
      assert.equal(live()._playerRead,true);
      assert(!g.letters.find(l=>l.content==='寻常来函。')._playerRead);
      assert(text(find(mail.root,n=>n.tag==='div.lt-flow')).includes(body));
      let truthful=false;
      assert.equal((await advance((conv,opt)=>{
        if(opt.id==='referee-turn'&&conv.messages[0].text.includes('已收原回书，仍待承办回报'))truthful=true;
      })).state,'committed',w.errors.join('\n'));
      assert(truthful,'post-arrival original case must not still say the reply is missing');
      assert.equal(g.letters.filter(R.PublicHistory.isCourierReply).length,1);
    }
    B.retire();assert.equal(mail.letters.letter(id).content,body,'owner may still read the exact local archive');
    if(kind==='ok'){
      restoreFixture(c);
      assert.equal(await c.SaveManager.loadFromSlot(0),true,w.errors.join('\n'));
      assert.equal(B.ownsView(c.GM,c.P),false);
      assert.equal(mail.letters.letter(id).content,body);
      let portable;
      c.TM.fileExport={async saveJsonParts(parts){portable=parts.join('');return {mode:'fixture-only'};}};
      await c.SaveManager.exportSave(0);
      assert(portable&&!portable.includes(body));
      c.FileReader=class{readAsText(){this.onload({target:{result:portable}});}};
      assert.equal(await c.SaveManager.importSave({},3),true);
      assert.equal(await c.SaveManager.loadFromSlot(3),true);
      assert.equal(mail.letters.letter(id),null);
    }
    assert.equal(w.online(),0);
  });
}
(async()=>{
  for(const kind of ['ok','private','retired','reappointed','missing','duplicate','wrong-day','abort'])await arrival(kind);
  console.log('PASS native original return arrives once on the real day and opens only in the verified owner mailbox; rollback and no false handling');
})().catch(e=>{console.error(e);process.exitCode=1;});
