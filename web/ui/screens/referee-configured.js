// Deliberate single-turn entry alongside ordinary inference, not a mode toggle.
import { h } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { juan } from '../kit/index.js';

function meetingChoices(meeting,maySubmit,submitted){
  if(!meeting)return null;
  const status=h('p',{role:'status'});
  return h('div',h('h3','现场交流'),h('p',[meeting.place,meeting.other,meeting.topic].filter(Boolean).join(' · ')),
    meeting.question?h('p',meeting.question):null,
    meeting.heard?h('p','对方现场所言：'+meeting.heard):null,
    meeting.choices.map(choice=>h('button',{type:'button',onclick:()=>{
      if(!maySubmit())return;
      if(!meeting.submit(choice.value)){
        status.textContent='现场原案已经变化或不可办理，请合卷后重新核对。';
        return;
      }
      submitted();
    }},choice.label)),
    status);
}

export function openLocalMeetingTurn(offer,refresh=()=>{}){
  if(!offer?.current()||!offer.meeting)return false;
  const content=meetingChoices(offer.meeting,()=>!sheet.closing&&offer.current(),()=>{
    sheet.close('meeting-choice');
    bus.emit('game:changed',{what:'daily-meeting'});
    bus.emit('kernel:toast',{text:'现场答复已记。当日未推进，日钟仍暂停，可自行续行。'});
    refresh();
  });
  const sheet=juan({title:'现场待答',note:'原约见 · 当日办理',width:'32rem',content,
    actions:[{label:'合卷',onclick:({close})=>close('cancel')}]});
  return true;
}

export function openConfiguredTurn(game,offer,refresh=()=>{},openDeviceSetup,openPolitics){
  if(!offer?.current())return false;
  let confirmed=false,progress=null,controller=null,stop=false,unsub=[];
  const done=()=>unsub.splice(0).forEach(off=>off());
  const ready=offer.ready===true;
  const meetingOptions=meetingChoices(offer.meetingChoice?.(),()=>!sheet.closing&&offer.current(),()=>{
    sheet.close('meeting-choice');
    bus.emit('game:changed',{what:'daily-meeting'});
    bus.emit('kernel:toast',{text:'现场发言已提交。仍未开始裁判；要推演请重新打开确认卷。'});
    refresh();
  });
  const limits=Array.isArray(offer.wireLimits)?offer.wireLimits:[];
  let wireLimit=offer.defaultWireLimit,worldMeasures=false,gameAppointment=false,quotaJudgement=false;
  const measureOption=ready&&offer.mayRegisterMeasure?h('label',
    h('input',{type:'checkbox',id:'configured-referee-world-measures',checked:false,
      onchange:e=>{worldMeasures=e.target.checked===true;if(worldMeasures&&gameAppointment){gameAppointment=false;const other=sheet.el?.querySelector?.('#configured-referee-game-appointment');if(other)other.checked=false;}}}),
      ' 允许本窗办理一项公开独立记量：登记、更订、定义或运行其记量动作。不改国库、官权或其他原账。'):null;
  const appointmentOption=ready&&offer.mayGrantGameAppointment?h('label',
    h('input',{type:'checkbox',id:'configured-referee-game-appointment',checked:false,
      onchange:e=>{gameAppointment=e.target.checked===true;if(gameAppointment&&worldMeasures){worldMeasures=false;const other=sheet.el?.querySelector?.('#configured-referee-world-measures');if(other)other.checked=false;}}}),
      ' 或：允许本窗按公开原册新增一项具名、限期的同方任命职权；不在本窗任命。'):null;
  const quotaOption=ready&&offer.mayJudgeQuota?h('label',
    h('input',{type:'checkbox',id:'configured-referee-quota-judgement',checked:false,
      onchange:e=>{quotaJudgement=e.target.checked===true;}}),
    ' 若独立核账明拒同号取士原据，允许裁判收到一次提醒后明断按原数封存。不替换原旨，不算独核。'):null;
  const limitInput=ready?h('label','本回合最多尝试发送 ',
    h('select',{id:'configured-referee-wire-limit',onchange:e=>{
      const n=Number(e.target.value);
      wireLimit=limits.includes(n)?n:null;
    }},limits.map(n=>h('option',{value:n,selected:n===wireLimit},String(n)))), ' 次'):null;
  const projectTitle=offer.dayProject?.type==='商队'?'商队':'学堂';
  const sheet=juan({title:'联网裁判试办',note:offer.daySpan?'只限本位的已走日窗':'只限本位的当前回合',width:'34rem',onClosing:()=>{if(!confirmed)done();},
    content:h('div',
      h('p',offer.daySpan
        ? '这不是离线预演。确认后，将已走日序 '+offer.daySpan.from+' 至 '+offer.daySpan.to+' 和五面核阅清单交给本机所设主模型；若前窗有仍可公开、可按原档核对的短记要，也会发送。不发送整份原账或私密材料。可能多次调用并计费；不推进日期、不再结月账。'
        : '这不是离线预演。确认后，本回合可核的原案和回执将交给典章已配置的主模型。可能多次调用并计费。本试办不改用另一家模型或未确认的中转。'),
      ready?h('p',offer.relayOrigin
        ? '网页可能经本机已设的中转 '+offer.relayOrigin+' 传送本回合请求和 API 密钥。'
        : '本回合直连，不使用案卷自带的网页中转。'):null,
      ready?h('p','本机主模型：'+offer.primaryOrigin):null,
      ready&&offer.dayCarryOnly?h('p','跨月只核读上期同一公开原项目的短记要，不续办项目。'):null,
      ready&&offer.dayProject?h('p','本日窗还会调阅公开'+projectTitle+'「'+offer.dayProject.name+'」原进度，将这项公开数额交模型核对，并尝试续办一次；另行核账。不完工、不拨款。'+(projectTitle==='商队'?'不派发商队、不转运物资。':'')):null,
      ready&&offer.dayRelief?h('p',offer.dayRelief.region+'赈银 '+offer.dayRelief.amount+' 两：只据原旨从太仓实拨并留转运单，不作到账或散赈。'):null,
      ready&&offer.dayReliefArrival?h('p','原双槽及本月原转运账互证时，只把已公开的首期实际净入和损耗交史官核记。不发原公文或全库账，不重拨或补发。'):null,
      ready&&offer.dayGranaryCompletion?h('p','前月原双槽和本月工程实账互证时，只把公开的义仓工竣事实交史官。不会继续兴工、重拨或宣称开仓。'):null,
      ready&&offer.dayOffice?h('p',offer.dayOffice.arrivedDay!=null?
        offer.dayOffice.person+'第 '+offer.dayOffice.arrivedDay+' 日已抵'+offer.dayOffice.destination+'。只核原已颁'+offer.dayOffice.role+'、提交原后果，不再任命或代造抵任。':
        '文职原任核册：'+offer.dayOffice.person+'已由官制授'+offer.dayOffice.role+'。只传公开实任短句和核册回执，不另任、调职或报在途已到。'):null,
      ready&&offer.daySpringMarket?h('p',offer.daySpringMarket.region+'春市：只核已颁原旨，第 '+offer.daySpringMarket.day+' 日起，第 '+offer.daySpringMarket.end+' 日止。只记地方状态，不动银粮。'):null,
      ready&&offer.dayLandRelief?h('p',offer.dayLandRelief.region+'田赋：只核已颁原旨，从第 '+offer.dayLandRelief.day+' 日全免，第 '+offer.dayLandRelief.end+' 日恢复，不动其他税或银粮。'):null,
      ready&&offer.dayGranaryStart?h('p',offer.dayGranaryStart.region+'义仓：只办已颁原旨，国库足额拨银 '+offer.dayGranaryStart.cost+' 两，工期 '+offer.dayGranaryStart.duration+' 回合。只立项开工、不记已成或开仓。'):null,
      ready&&offer.dayGranary?h('p',offer.dayGranary.region+'原义仓只记缓办：据真人已颁原旨独立核对，不准开工、不拨款。'):null,
      ready&&offer.dayReview?h('p','本日窗还会调阅「'+offer.dayReview.title+'」的公开告状和到期提醒：原定第 '+offer.dayReview.day+' 日，实到第 '+offer.dayReview.resolvedDay+' 日。只核阅签收，不判案或发送案底。'):null,
      ready&&offer.order?h('p','本期公开取士原诏：每科 '+offer.order.before+' → '+offer.order.after+' 人。另行核账，不开科。'):null,
      ready&&offer.localRejection?h('p','本期会按原账提交一份你已驳回的本地原奏。奏疏和朱批不交模型。'):null,
      ready&&offer.openingCourt?h('p','同时封存你已发交廷议的原奏及待议条。不会代开廷议；奏疏与朱批不交模型。'):null,
      measureOption,appointmentOption,quotaOption,limitInput,ready?h('p','重试和经中转重新发送也计入；次数不是实际费用。'+
        (offer.daySpan?'上限内仍未核完原案与实账则不提交；若只剩成史，可封已核原凭。':'超过上限前若仍未核完，本回合不提交。')):null,
      h('p','只确认这一回，不换时序，不改默认推演方式。未成也不会自动改走普通推演。'),
      ready?null:h('p',offer.reason||'此时不能试办。'),
      meetingOptions,
      offer.originalCouncil==='awaiting-choice'&&typeof openPolitics==='function'?h('button',{type:'button',onclick:()=>{
        if(sheet.closing||!offer.current())return;
        sheet.close('original-council');openPolitics();
      }},'去「政」选原议'):null),
    actions:ready?[{label:'确认联网试办本回合',onclick:async({close})=>{
      if(sheet.closing||confirmed||!offer.current()||!limits.includes(wireLimit))return;
      confirmed=true;close('ok');
      controller=new AbortController();
      const cancel=h('button',{type:'button',onclick:()=>{
        if(!stop){stop=true;controller.abort();cancel.disabled=true;}
      }},'请求停止');
      progress=juan({title:'联网裁判试办进行中',content:h('div',h('p','正在核对本回合原案。已发送的请求可能已计费。'),cancel),closable:false});
      let result;
      try{result=await offer.run(controller.signal,wireLimit,worldMeasures,gameAppointment,quotaJudgement);}
      catch(_){result={state:'unconfirmed'};}
      progress.close('done');done();
      if(!offer.mayPresent(result))return;
      const provider=result?.state==='rolled-back'?result.providerStop:null;
      const stage={judge:'主裁判',audit:'独立核账',chronicle:'成史'}[provider?.stage];
      const help={
        401:'接入未通过认证，请到典章核对本机主模型和密钥。',
        402:'接入要求付费或限制额度，请到所用服务查看账户用量。',
        403:'接入拒绝此次调用权限，请核对典章的模型权限或本机中转设置。',
        404:'接入找不到接口或模型，请到典章核对地址和模型名。'
      }[provider?.status];
      const providerNote=stage&&help?'在'+stage+'阶段收到 HTTP '+provider.status+'，已停止请求。'+help:'';
      const feedback=result?.archiveUnavailable?'未能核准原保存槽，试办没有开始。请重新展卷；不会另走普通推演。':
        result?.archiveAdvanced?'另一窗口已推进存档或改了恢复点。试办未提交，已还原原回合，请从案卷重新展卷。':{
        committed:result.quotaJudgement?'裁判收到一次提醒后明断封存原取士名额，未获独核同意，也未开科。':offer.dayProject&&offer.dayReview?'已分别核对并封存学堂续办和到期原提醒签收；原案仍待处置，日期与月账不变。':offer.dayProject?'已核账并封存本日窗。原'+projectTitle+'已续办一小步，日期与月账不变。':offer.dayReview?'已另行核对并签收这一条到期原提醒；原案仍待处置。':offer.dayGranaryStart?'已封存义仓开工及国库实付回执，未完工、未开仓。':offer.dayGranary?'已封存原义仓的缓办回执，未开工、未拨款。':offer.dayLandRelief?'已封存原田赋蠲免的税册回执，未拨款。':offer.daySpringMarket?'已封存原春市的地方回执，未收或拨款。':offer.dayRelief?'已核账并封存太仓原款及转运单；尚未到账。':offer.dayOffice?'已封存同一文职原任的实任回执，未重复授职。':offer.daySpan&&offer.order?'已核账并封存本日窗的每科取士原额、实改与回执，未开科。':offer.daySpan&&offer.openingCourt?'已封存本人发交廷议的原奏，仍待开议。':offer.daySpan&&offer.localRejection?'已封存本人原驳的本地后果。没有代拟批语、发函或推进日期。':offer.daySpan?'已封存本日窗的核阅进度。没有新增回合史记，也没有重复月结。':'裁判已封存这回。可查本回合史记。',
        'rolled-back':'试办未提交，已还原原回合；没有改走普通推演。',
        unconfirmed:'尚不能确认写盘结果。请核对原存档，不要重办同一回合。',
        superseded:'另一处已提交更新进度，请核对原存档。',
        blocked:'当前条件、已颁原令或主模型设置已变，试办没有开始。请重新打开确认卷。'
      }[result?.state];
      if(feedback){
        const meter=Number.isSafeInteger(result?.wireAttempts)&&Number.isSafeInteger(result?.wireLimit)
          ?'本回合尝试发送 '+result.wireAttempts+' / '+result.wireLimit+' 次；不代表实际费用。':'';
        const stopNote=result?.state==='rolled-back'&&result.wireLimitReached?'因达到已确认的发送上限而停止。':'';
        const annalNote=result?.state==='committed'&&result.annalReceiptOnly?
          (result.annalUnavailable?'史官未能成篇，本窗仅保留已核原凭。':'史官编次未采纳，已核原凭照常封存。'):'';
        const closeoutNote=result?.state==='committed'&&result.closeoutReceiptOnly?'裁判选择仅封原凭、不添记要。':'';
        const withheld=result?.state==='committed'&&result.monthHistoryWithheld?'部分旧史原据未采纳，已核的其他事项照常封存。':'';
        const measureNote=result?.state==='committed'&&result.worldMeasureWritten?
          result.worldMeasureOperation==='defined-action'?'已定义本局记量动作，未改数值。':
          result.worldMeasureOperation==='applied-action'?'已按原定义运行记量动作，可在「全部变量」查看。':
          (result.worldMeasureRevised?'已更订':'已登记')+'本局独立记量，可在「全部变量」查看。':'';
        const stateNote=result?.state==='committed'&&result.nativeStateBoard?
          (result.nativeStateBoard==='recorded'?'朝堂状态板已记可核原政策。':'未能写状态板，已核原政策照常封存。'):'';
        const threadNote=result?.state==='committed'&&result.openReliefThread?
          (result.openReliefThread==='recorded'?'已在伏笔簿留查原赈运。':'未能写伏笔簿，实际原拨款照常封存。'):'';
        bus.emit('kernel:toast',{text:providerNote+stopNote+feedback+annalNote+closeoutNote+withheld+measureNote+stateNote+threadNote+(result?.gameAppointmentGranted?(result.gameAppointmentOverrode?'裁判收到一次惯例提醒后明示继续。':'')+
          '已册记具名任命权限，未任命任何人。':'')+meter});
      }
      refresh();
    }}]:offer.deviceSetup&&typeof openDeviceSetup==='function'?[{label:'去典章设置本机主模型',onclick:({close})=>{
      if(sheet.closing||!offer.current())return;
      close('device-setup');openDeviceSetup(offer.current);
    }}]:[]});
  unsub=['view:changed','game:entered','game:left'].map(event=>game.on(event,()=>{
    controller?.abort();sheet.close('changed');progress?.close('changed');done();
  }));
  return true;
}
