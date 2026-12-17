'use strict';
// Deterministic test dialogue. It may only ask real tools to resolve verified
// originals. Neither this driver nor cases are loaded by the shipped UI.
function fixedAnswer({source='',tool='',badStory=false,inspectPublic=false}={}){
  let queue=null,serial=0;
  const answer=(text,calls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'});
  return (conversation,opt)=>{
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
      for(const matter of outcomes){
        if(!matter.endsWith(encodeURIComponent(source)))throw Error('unexpected original action');
        queue.push(['inspectMatter',{matter}],[tool,{matter,source}],['@account',{matter}]);
      }
      for(const matter of rows.filter(x=>!x.includes('/facet/')&&!x.includes('/decision/'))){
        if(inspectPublic)queue.push(['inspectMatter',{matter}]);
        queue.push(['deferMatter',{matter,reason:'先留在原册复核，不确认已办'}]);
      }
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
    if(name==='@account'){
      const line=prior.results[0].content.split('\n')[0],stamp='（行动号 '+source+':0）';
      if(!line.endsWith(stamp)||prior.results[0].name!==tool)throw Error('original receipt mismatch');
      name='closeMatter';
      input={matter:input.matter,account:line.slice(line.indexOf('】')+1,-stamp.length)};
    }
    return answer('',[{name,input,id:'rehearsal-'+(++serial)}]);
  };
}
module.exports={fixedAnswer};
