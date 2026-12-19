// The normal turn sheet is not a referee-mode chooser. This sheet exists only
// inside the explicitly opened, non-clock offline rehearsal volume.
import { h, replaceChildren } from '../core/dom.js';
import { juan } from '../kit/index.js';

export function openRehearsalTurn(game,refresh=()=>{},openCustody,openPublicRecord,openCouncil){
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
    openRehearsalTurn(game,refresh,openCustody,openPublicRecord,openCouncil);
  };
  const body=h('div.referee-rehearsal',
    h('p','这是隔离的离线裁判预演，不是正式推演设置。只用固定答复，不连接模型、不使用密钥。'),
    h('p','核对原案与回执后才提交本回合；公开试录不展示限知细账。不会改走普通推演。'),
    prep.ready?(appointment?h('p',appointment+' 此处不接真人送审，也不任命。'):null)
      :h('p',prep.reason||'此时不能启动。'),
    prep.ready&&Number.isSafeInteger(prep.callLimit)&&prep.callLimit>0?
      h('p','本回合最多 '+prep.callLimit+' 次离线答复，含独立史官和心得核验。'):null,
    prep.ready&&Number.isSafeInteger(prep.waitLimit)&&prep.waitLimit>0?
      h('p','从第一问起，本回合答复时限 '+prep.waitLimit+' 秒；已开始的双槽存档不计。'):null,
    prep.ready&&Number.isSafeInteger(prep.charsLimit)&&prep.charsLimit>0?
      h('p','本回合往返最多 '+prep.charsLimit+' 字符，按实际 JSON 计算，不是联网用量。'):null,
    prep.originalCouncil==='awaiting-choice'&&typeof openCouncil==='function'?h('button.q-yapai',{type:'button',onclick:()=>{
      if(invalidated||confirmed||confirm.closing)return;
      confirm.close('original-council');openCouncil();
    }},'去「政」选原议'):null,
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
  let confirmed=false,invalidated=false,stopAsked=false,settledOnDisk=false,restoredText='',usageText='',dialog,report,progressNote,caseNote,focusNote,usageNote,waitingNote,findRecord,readReview,renderLink,recheckToken,renderRecheck,off=[];
  const stopListening=()=>off.splice(0).forEach(unsub=>unsub());
  const acknowledged='原回合的双槽存档已核对确认，无需重办。';
  const supersededNote='另一窗口已封存更新的双槽。这里不会展示旧结果；请从案卷选「自动封存」读入最新一卷。';
  const originalFailure={
    'original-changed':'原凭据或可见范围在核案中变了。请回原入口核对本位、原件或回执。',
    'case-incomplete':'裁判未核完必审事项，不能作为办结。',
    'audit-incomplete':'原实账的独立核账未通过；这次写入已还原，不算办成。',
    'annal-unverified':'史官没有交出可核的回执编次，不能发出试录。',
    'storage-aborted':'原存档架确认写入中止。请先检查本机存储。',
    'archive-advanced':'另一窗口已推进此预演或换了恢复点。本次未写入双槽，请重新展卷。',
    'draft-changed':'封盘前还有未提交的草稿，请回原撰写处核对。未代你清稿。'
  };
  const onCommitted=(_turn,locate,review)=>{
    if(invalidated)return;
    settledOnDisk=true;recheckToken=null;renderRecheck?.();
    findRecord=typeof locate==='function'?locate:null;
    readReview=typeof review==='function'?review:null;
    if(waitingNote&&report&&!report.closing)waitingNote.textContent=acknowledged;
    renderLink?.();
  };
  const onRestored=(kind,token)=>{
    if(invalidated||settledOnDisk)return;
    restoredText={
      'prepared-only':'已核清原预恢复点写入，本回合尚未推演；当前预演资格已结束。',
      aborted:'原写盘已确认中止，已回退，本回合没有提交。原确认票已作废。',
      superseded:supersededNote
    }[kind]||'';
    if(!restoredText)return;
    recheckToken=kind==='aborted'?token:null;
    if(waitingNote&&report&&!report.closing)waitingNote.textContent=restoredText;
    renderRecheck?.();
  };
  const clearFocus=()=>{if(focusNote)focusNote.textContent='';};
  let judgeVisible=false;
  const onProgress=stage=>{
    if(invalidated||stopAsked||!progressNote||!dialog||dialog.closing)return;
    const text={
      judge:'裁判正在逐案核对。',
      chronicle:'史官正在按原回执编排试录。',
      settling:'原案与实账已核对，等待原结算与双槽存档确认。'
    };
    if(Object.hasOwn(text,stage)){
      judgeVisible=stage==='judge';
      if(!judgeVisible)clearFocus();
      progressNote.textContent=text[stage];
    }
  };
  const onCaseProgress=counts=>{
    if(invalidated||stopAsked||!caseNote||!dialog||dialog.closing||!counts)return;
    const {total,checked,deferred,failed,activeTitle}=counts;
    if(![total,checked,deferred,failed].every(n=>Number.isSafeInteger(n)&&n>=0)||
       total<1||checked+deferred+failed>total)return;
    if(focusNote)focusNote.textContent=judgeVisible&&typeof activeTitle==='string'&&activeTitle.trim()&&activeTitle.length<=120
      ?'正在调阅公开原案：「'+activeTitle+'」。':'';
    caseNote.textContent='公开案单 '+(checked+deferred+failed)+' / '+total+' 件已核办（办结 '+checked+'，留案 '+deferred+'，未成 '+failed+'）。尚未入档。';
  };
  const onUsage=counts=>{
    if(invalidated||stopAsked||!usageNote||!dialog||dialog.closing||!counts)return;
    const {calls,judge,chronicle,verify,other,sent,received}=counts;
    if(![calls,judge,chronicle,verify,other,sent,received].every(n=>Number.isSafeInteger(n)&&n>=0)||
       calls<1||judge+chronicle+verify+other!==calls)return;
    usageText='离线答复 '+calls+' 次（裁判 '+judge+'，史官 '+chronicle+'，独立核验 '+verify+
      (other?'，其他 '+other:'')+'）。请求 '+sent+' 字符，返回 '+received+' 字符，含结构，不是联网用量。';
    usageNote.textContent=usageText;
  };
  const screen=()=>{
    const stop=h('button',{type:'button',onclick:()=>{
      if(!invalidated&&progressNote&&!dialog?.closing&&!stopAsked&&port.cancel(prep.ticket)){
        stopAsked=true;clearFocus();stop.disabled=true;
        progressNote.textContent='已请求停止。若存盘已经发出，只能等原存档核对，不能重新办理。';
      }
    }},'请求停止');
    progressNote=h('p',{role:'status'},'等待原回合开办。');
    caseNote=h('p.referee-case-progress',{role:'status'});
    focusNote=h('p.referee-case-focus',{role:'status'});
    usageNote=h('p.referee-local-usage');
    const progress=h('div',progressNote,caseNote,focusNote,usageNote,stop);
    dialog=juan({title:'离线裁判预演进行中',note:'只核这一回合',content:progress,closable:false,onClosing:reason=>{
      replaceChildren(progressNote);progressNote=null;replaceChildren(caseNote);caseNote=null;replaceChildren(focusNote);focusNote=null;replaceChildren(usageNote);usageNote=null;replaceChildren(progress);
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
      const r=await port.advance(prep.ticket,{onCommitted,onRestored,onProgress,onCaseProgress,onUsage}).catch(()=>({state:'blocked'}));
      dialog.close('done');
      if(invalidated||r.sameView!==true){stopListening();return;}
      const text={
        committed:'本回合已按原回执核对，并写入预演存档。',
        superseded:supersededNote,
        'rolled-back':restoredText||(r.stopped===true?'已按停止请求还原原局，本回合没有提交；本次预演许可已结束。'
          :'本回合没有提交，已还原至原回合。本次预演许可已结束。'),
        unconfirmed:restoredText||(settledOnDisk?acknowledged:'尚不能确认双槽存盘结果。不得再办同一回合；请等待原存档核对。'),
        blocked:r.budgetChanged===true?'离线预算已变。请重新打开回合确认卷；未发问。':'目前未能开启裁判预演；没有自动改走普通推演。'
      }[r.state];
      if(text){
        const note=h('p',text);
        if(r.state==='unconfirmed'&&!settledOnDisk&&!restoredText)waitingNote=note;
        const capped=r.state==='rolled-back'&&Number.isSafeInteger(r.budgetLimitReached)&&r.budgetLimitReached>0;
        const timed=r.state==='rolled-back'&&Number.isSafeInteger(r.waitLimitReached)&&r.waitLimitReached>0;
        const oversized=r.state==='rolled-back'&&Number.isSafeInteger(r.charsLimitReached)&&r.charsLimitReached>0;
        const failure=oversized?h('p.referee-rollback-detail','离线往返已触及 '+r.charsLimitReached+' 字符上限；超限的回包未执行，本回合没有提交。'):
          timed?h('p.referee-rollback-detail','离线答复等满 '+r.waitLimitReached+' 秒，必审还未完成。本回合没有提交。'):
          capped?h('p.referee-rollback-detail','已用完 '+r.budgetLimitReached+' 次离线答复，必审还未完成。本回合没有提交。'):
          r.state==='rolled-back'&&r.stopped!==true&&!restoredText&&Object.hasOwn(originalFailure,r.rollbackCause)?
          h('p.referee-rollback-detail',originalFailure[r.rollbackCause]):
          r.state==='committed'&&r.optionalCheckSkipped===true?h('p.referee-rollback-detail','本回合已完成必审；余量不足，未做可选心得核验。'):null;
        const usage=usageText?h('p.referee-local-usage',usageText):null;
        if(r.state==='rolled-back'&&r.recheckToken&&(r.stopped===true||capped||timed||oversized||r.rollbackCause==='storage-aborted'||r.rollbackCause==='audit-incomplete'))
          recheckToken=r.recheckToken;
        const recheck=h('div.referee-recheck',{hidden:true});
        let shownToken;
        renderRecheck=()=>{
          if(invalidated||!recheckToken||settledOnDisk||typeof port.recheckStopped!=='function') {
            recheck.hidden=true;replaceChildren(recheck);shownToken=null;return;
          }
          if(shownToken===recheckToken)return;
          const token=recheckToken,here=()=>!invalidated&&report&&!report.closing&&recheckToken===token;
          const button=h('button',{type:'button',onclick:async()=>{
            if(!here()||button.disabled)return;
            button.disabled=true;
            const ready=await port.recheckStopped(token,here).catch(()=>false);
            if(!here())return;
            if(!ready){note.textContent='已回退，但不能重新核对此次预演。原确认票已作废。';return;}
            report.close('rechecked');
            openRehearsalTurn(game,refresh,openCustody,openPublicRecord,openCouncil);
          }},'重新核对此回合');
          shownToken=token;recheck.hidden=false;replaceChildren(recheck,button);
        };
        renderRecheck();
        const response=h('div',note,failure,usage,recheck);
        let read;
        renderLink=()=>{
          if(invalidated||!settledOnDisk||!report||report.closing)return;
          const result=readReview?.();
          const details=result&&Number.isSafeInteger(result.settled)&&result.settled>=0&&
            Number.isSafeInteger(result.deferred)&&result.deferred>=0
            ?h('div.referee-public-closeout',
              h('p','此回合已核的公开实账：'+result.settled+' 件；仍可复核的公开留案：'+result.deferred+' 件。'),
              Number.isSafeInteger(result.failed)&&result.failed>0?
                h('p','仍可核对的公开未成：'+result.failed+' 件。没有处置原案，原因可在公开试录查看。'):null,
              h('small','限知事项不列在此；留案不算办成。')):null;
          const i=findRecord?.();
          if(!read&&typeof openPublicRecord==='function'&&Number.isSafeInteger(i)&&i>=0){
            read=h('button',{type:'button',onclick:()=>{
              if(invalidated||!report||report.closing)return;
              const at=findRecord?.();
              if(!Number.isSafeInteger(at)||at<0){read.disabled=true;return;}
              report.close('public-record');
              openPublicRecord(at);
            }},'查看本回合公开试录');
          }
          replaceChildren(response,note,failure,usage,recheck,details,read&&Number.isSafeInteger(i)&&i>=0?read:null);
        };
        report=juan({title:'预演回报',content:response,onClosing:()=>{
          usageText='';waitingNote=null;findRecord=null;readReview=null;renderLink=null;recheckToken=null;renderRecheck=null;
          replaceChildren(note);replaceChildren(response);
          stopListening();
        }});
        if(r.state==='committed'||r.state==='unconfirmed')renderLink();
      }else stopListening();
      refresh();
    }}]:[]});
  const changed=()=>{
    invalidated=true;usageText='';
    if(!confirmed)confirm.close('changed');
    dialog?.close('changed');
    report?.close('changed');
    stopListening();
  };
  // Keep the same audience bound through both the wait and any open receipt.
  off=['view:changed','game:entered','game:left'].map(e=>game.on(e,changed));
  off.push(game.on('game:changed',clearFocus));
  return true;
}
