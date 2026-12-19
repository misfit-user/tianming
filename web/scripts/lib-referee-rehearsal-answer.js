'use strict';
// Deterministic test dialogue. It may only ask real tools to resolve verified
// originals. Neither this driver nor cases are loaded by the shipped UI.
function fixedAnswer({source='',tool='',badStory=false,council=''}={}){
  let queue=null,serial=0,originalClose=null,originalReceipt=null;
  const answer=(text,calls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'});
  return (conversation,opt)=>{
    if(opt.id==='referee-transfer-audit'||opt.id==='referee-office-audit'){
      const p=JSON.parse(conversation.messages[0].text),l=p.ledger;
      const match=opt.id==='referee-transfer-audit'?tool==='transferPublic'&&l.currency==='银'&&
        l.out.account!==l.in.account&&l.out.amount===l.paid&&l.in.amount===l.paid:
        tool==='fillVacancy'&&l.before==='实缺'&&l.after==='已任一员'&&l.office&&l.holder;
      if(!match||!originalReceipt||p.receipt!==originalReceipt||p.claim!==originalClose||
         conversation.tools.length)throw Error('unexpected fixed original audit');
      return answer(JSON.stringify({accept:true,receipt:originalReceipt}));
    }
    if(opt.id==='referee-chronicle'){
      const rows=JSON.parse(conversation.messages[0].text).rows;
      return answer(JSON.stringify({order:badStory?['wrong-order']:rows.map(x=>x.id),style:'annal'}));
    }
    if(opt.id!=='referee-turn')throw Error('unexpected fixed rehearsal port');
    if(!queue){
      const rows=[...conversation.messages[0].text.matchAll(/^- (p\/\S+?)「([^\n]+?)」〔/gm)].map(m=>m[1]);
      const outcomes=rows.filter(x=>x.includes('/decision/'));
      if(outcomes.length!==(tool?1:0)||rows.filter(x=>x.includes('/facet/')).length!==5)throw Error('unexpected docket coverage');
      queue=[];
      const councils=rows.filter(x=>x.includes('/royalNotice/'));
      if(councils.length!==(council?1:0))throw Error('unexpected original royal council coverage');
      for(const matter of councils)queue.push(['inspectMatter',{matter}],['@council',{matter}]);
      for(const matter of outcomes){
        if(!matter.endsWith(encodeURIComponent(source)))throw Error('unexpected original action');
        queue.push(['inspectMatter',{matter}],[tool,{matter,source}],['@account',{matter}]);
      }
      for(const matter of rows.filter(x=>!x.includes('/facet/')&&!x.includes('/decision/')&&!x.includes('/royalNotice/')))
        queue.push(['deferMatter',{matter,reason:'先留在原册复核，不确认已办'}]);
      for(const matter of rows.filter(x=>x.includes('/facet/'))){
        const affected=tool==='transferPublic'&&matter.endsWith('facet%3A2')||
          tool==='fillVacancy'&&matter.endsWith('facet%3A4');
        queue.push(['closeMatter',{matter,account:affected?'本面以实账为准：r2':'本期无事，因本面未见可核新账'}]);
      }
    }
    const prior=conversation.messages.at(-1);
    if(prior.role==='tool'&&prior.results[0].isError)throw Error('original tool rejected the fixed fixture');
    if(!queue.length)return answer('所有必审面已照原凭据核完，收工。');
    let [name,input]=queue.shift();
    if(name==='@council'){
      if(prior.role!=='tool'||prior.results[0]?.name!=='inspectMatter'||!prior.results[0].content.includes('本人原议回执')||
         !prior.results[0].content.includes(council))throw Error('unexpected original royal council receipt');
      name='closeMatter';input={matter:input.matter,account:'已核本人原议，不重作决定。'};
    }
    if(name==='@account'){
      const line=prior.results[0].content.split('\n')[0],stamp='（行动号 '+source+':0）';
      if(!line.endsWith(stamp)||prior.results[0].name!==tool)throw Error('original receipt mismatch');
      name='closeMatter';
      originalClose=line.slice(line.indexOf('】')+1,-stamp.length);
      originalReceipt=line.match(/^【回执 (r[1-9][0-9]*)/)?.[1]||null;
      input={matter:input.matter,account:originalClose};
    }
    return answer('',[{name,input,id:'rehearsal-'+(++serial)}]);
  };
}
module.exports={fixedAnswer};
