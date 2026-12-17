// The normal turn sheet is not a referee-mode chooser. This sheet exists only
// inside the explicitly opened, non-clock offline rehearsal volume.
import { h, replaceChildren } from '../core/dom.js';
import { juan } from '../kit/index.js';

export function openRehearsalTurn(game,refresh=()=>{},openCustody,openPublicRecord){
  const port=game.refereeTrial;
  if(!port?.isWorld())return false;
  const prep=port.request();
  const appointment={
    unverified:'本位的原任职或官册尚不能核定。',
    'no-proven-authority':'未查到本位有可核验的原任命权。',
    'ambiguous-authority':'本位有不止一项有效的任命职权，不能确定应以哪一职送审。',
    'no-proven-vacancy':'本位有原任命权，但未查到辖内适用的正式空缺。',
    'scope-and-vacancy':'已核到本位原任命权及辖内实缺；尚未核人选。'
  }[prep.appointment];
  const draftHelp={
    order:'令：仍有未提交的令稿，请回撰写页核对。',
    conduct:'行：仍有未提交的行止，请回行止页核对。',
    letter:'书：仍有未提交的书札，请回传书页核对。',
    reply:'批：仍有未提交的批语，请回原来批阅处核对。',
    activity:'活动：仍有未提交的选项，请在原活动入口核对。',
    other:'另有不能归类的草稿，请核对原编辑处；不会替你清理。'
  };
  const toPrepare=prep.ready||!Array.isArray(prep.draftKinds)?[]:
    [...new Set(prep.draftKinds)].filter(k=>Object.hasOwn(draftHelp,k));
  const reopen=()=>{
    if(invalidated||confirmed||confirm.closing)return;
    confirm.close('recheck');
    openRehearsalTurn(game,refresh,openCustody,openPublicRecord);
  };
  const body=h('div.referee-rehearsal',
    h('p','这是隔离的离线裁判预演，不是正式推演设置。只用固定答复，不连接模型、不使用密钥。'),
    h('p','核对原案、回执和史记后才提交本回合；公开史不展示限知细账。不会改走普通推演。'),
    prep.ready?(appointment?h('p',appointment+' 此处不接真人送审，也不任命。'):null)
      :h('p',prep.reason||'此时不能启动。'),
    prep.appointment==='ambiguous-authority'?h('button',{type:'button',onclick:reopen},'重新核对本位'):null,
    toPrepare.length?h('div.referee-draft-check',
      h('p','只列需要核对的入口，不展示内容，不替你提交或清稿。'),
      h('ul',toPrepare.map(k=>h('li',draftHelp[k]))),
      h('button',{type:'button',onclick:reopen},'重新核对')):null,
    prep.custodyReview===true?h('div',
      h('p','有你可处置的到期原案暂不能复核。可先去「政 → 裁判接管待办」查看；这里不自动撤案或代办。'),
      typeof openCustody==='function'?h('button',{type:'button',onclick:()=>{
        if(invalidated||confirmed||confirm.closing)return;
        confirm.close('custody');openCustody();
      }},'查看接管待办'):null):null);
  let confirmed=false,invalidated=false,stopAsked=false,settledOnDisk=false,restoredText='',dialog,report,progressNote,waitingNote,findRecord,readCount,readPartial,renderLink,renderCount,off=[];
  const stopListening=()=>off.splice(0).forEach(unsub=>unsub());
  const acknowledged='原回合的双槽存档已核对确认，无需重办。';
  const onCommitted=(_turn,locate,count,partial)=>{
    if(invalidated)return;
    settledOnDisk=true;
    findRecord=typeof locate==='function'?locate:null;
    readCount=typeof count==='function'?count:null;
    readPartial=typeof partial==='function'?partial:null;
    if(waitingNote&&report&&!report.closing)waitingNote.textContent=acknowledged;
    renderCount?.();
    renderLink?.();
  };
  const onRestored=kind=>{
    restoredText={
      'prepared-only':'已核清原预恢复点写入，本回合尚未推演；当前预演资格已结束。',
      aborted:'原写盘已确认中止，本回合没有提交；当前预演资格已结束。'
    }[kind]||'';
    if(!invalidated&&restoredText&&waitingNote&&report&&!report.closing)waitingNote.textContent=restoredText;
  };
  const onProgress=stage=>{
    if(invalidated||stopAsked||!progressNote||!dialog||dialog.closing)return;
    const text={
      judge:'裁判正在逐案核对。',
      chronicle:'史官正在按原回执编排试录。',
      settling:'史官编次已核对，等待原结算与双槽存档确认。'
    };
    if(Object.hasOwn(text,stage))progressNote.textContent=text[stage];
  };
  const screen=()=>{
    const stop=h('button',{type:'button',onclick:()=>{
      if(!invalidated&&progressNote&&!dialog?.closing&&!stopAsked&&port.cancel(prep.ticket)){
        stopAsked=true;stop.disabled=true;
        progressNote.textContent='已请求停止。若存盘已经发出，只能等原存档核对，不能重新办理。';
      }
    }},'请求停止');
    progressNote=h('p',{role:'status'},'等待原回合开办。');
    const progress=h('div',progressNote,stop);
    dialog=juan({title:'离线裁判预演进行中',note:'只核这一回合',content:progress,closable:false,onClosing:reason=>{
      replaceChildren(progressNote);progressNote=null;replaceChildren(progress);
      if(reason!=='done'){invalidated=true;stopListening();}
    }});
    return dialog;
  };
  const confirm=juan({title:'离线裁判预演',note:'隔离本卷 · 本回合',content:body,onClosing:()=>{
    replaceChildren(body);
    if(!confirmed)stopListening();
  },
    actions:prep.ready?[{label:'确认预演本回合',onclick:async({close})=>{
      if(confirmed||invalidated||confirm.closing)return;
      confirmed=true;close('ok');screen();
      const r=await port.advance(prep.ticket,{onCommitted,onRestored,onProgress}).catch(()=>({state:'blocked'}));
      dialog.close('done');
      if(invalidated||r.sameView!==true){stopListening();return;}
      const text={
        committed:'本回合已按原回执核对，并写入预演存档。',
        'stopped-before-start':'已取消开工。本回合尚未开始，也未写存档。若要办理，请从原入口重新确认。',
        'rolled-back':restoredText||(r.stopped===true?'已按停止请求还原原局，本回合没有提交；本次预演许可已结束。'
          :'本回合没有提交，已还原至原回合。本次预演许可已结束。'),
        unconfirmed:restoredText||(settledOnDisk?acknowledged:'尚不能确认双槽存盘结果。不得再办同一回合；请等待原存档核对。'),
        blocked:'目前未能开启裁判预演；没有自动改走普通推演。'
      }[r.state];
      if(text){
        const note=h('p',text);
        if(r.state==='unconfirmed'&&!settledOnDisk&&!restoredText)waitingNote=note;
        const details=h('p.referee-receipt-count',{hidden:true});
        const partial=h('p.referee-public-case-result',{hidden:true});
        const response=h('div',note,details,partial);
        renderCount=()=>{
          if(!settledOnDisk||invalidated||!report||report.closing)return;
          if(readPartial?.()===true){
            partial.hidden=false;
            partial.textContent='有公开要务经核对仍未办成，未记入实账。原待决事项仍可到「政」查阅。';
          }
          const count=readCount?.();
          if(!Number.isSafeInteger(count)||count<0||count>64)return;
          details.hidden=false;
          details.textContent=count===0
            ?'这次试录没有本位可见的已核执行回执。这不等于本期无事。'
            :`本位可见：史官已对照 ${count} 条原执行回执编次。公开试录不列细账。`;
        };
        let linked=false;
        renderLink=()=>{
          if(linked||invalidated||!settledOnDisk||!report||report.closing||typeof openPublicRecord!=='function')return;
          const i=findRecord?.();
          if(!Number.isSafeInteger(i)||i<0)return;
          linked=true;
          const read=h('button',{type:'button',onclick:()=>{
            if(invalidated||!report||report.closing)return;
            const at=findRecord?.();
            if(!Number.isSafeInteger(at)||at<0){read.disabled=true;return;}
            report.close('public-record');
            openPublicRecord(at);
          }},'查看本回合公开试录');
          replaceChildren(response,note,details,partial,read);
        };
        report=juan({title:'预演回报',content:response,onClosing:()=>{
          waitingNote=null;findRecord=null;readCount=null;readPartial=null;renderLink=null;renderCount=null;
          replaceChildren(note);replaceChildren(details);replaceChildren(partial);replaceChildren(response);
          stopListening();
        }});
        if(r.state==='committed'||r.state==='unconfirmed'){renderCount();renderLink();}
      }else stopListening();
      refresh();
    }}]:[]});
  const changed=()=>{
    invalidated=true;
    if(!confirmed)confirm.close('changed');
    dialog?.close('changed');
    report?.close('changed');
    stopListening();
  };
  // Keep the same audience bound through both the wait and any open receipt.
  off=['view:changed','game:entered','game:left'].map(e=>game.on(e,changed));
  return true;
}
