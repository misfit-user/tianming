// 从案头召对。核对本位、原折、真实附呈和收讫之后，才给这一席一次出示机会。
// 不扫描来信找“相关材料”，不把另一个人的手记、未附的帖子、批语草稿交给问对。
(function (w) {
  'use strict';
  const TM = w.TM, claims = new WeakMap();
  const rows = v => Array.isArray(v) ? v : [];
  function one(list, pred) {
    const found = rows(list).filter(x => x && pred(x));
    return found.length === 1 ? found[0] : null;
  }
  const text = (s, limit) => typeof s === 'string' && !!s.trim() && s.length <= limit &&
    !/[<>\0\u202a-\u202e\u2066-\u2069]/u.test(s);
  const equal = (x,y) => JSON.stringify(x) === JSON.stringify(y);
  const validHash = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
  const only = (list) => Array.isArray(list) && list.length === 1 ? list[0] : null;
  function person(g,id,faction) {
    const c = id && one(g.chars, x => x.id === id);
    return c && text(c.name,36) && one(g.chars,x=>x.name===c.name) === c &&
      c.factionId === faction.id && (!c.faction || c.faction === faction.name || c.faction === faction.id) &&
      (!c.factionName || c.factionName === faction.name) && TM.PoliticalActions.live(c) &&
      !TM.PoliticalActions.controlled(c,g) && !c._envoy && !c._fakeDeath ? c : null;
  }
  function ordinary(m,seat) {
    if (['hidden','_hidden','isHidden','private','_private','isPrivate','secret','_secret','isSecret',
      'screened','_screened','sealed','suppressed','deleted','revoked','_invalidPresenter','_remoteFrom',
      '_taskReportId','_taskLedgerGenerated','_referredTo','_tinyiQueuedId','_commitApplied'].some(k=>m[k])) return false;
    if ([m.type,m.subtype,m.category].some(s=>s!=null && (typeof s!=='string' ||
        ['intelligence','情报','密折','密揭','密报','密奏'].includes(s.toLowerCase().trim())))) return false;
    return m.public !== false && [m.visibility,m.access,m.accessPolicy,m.audience].every(x=>x==null || x==='public') &&
      [m.toId,m.recipientId].every(x=>x==null || x===seat.a.id) && (m.to==null || m.to===seat.a.name) &&
      [m.factionId,m.organizationId].every(x=>x==null || x===seat.f.id) &&
      [m.knownTo,m.recipientIds,m.audienceIds,m.visibleTo].every(x=>x==null || Array.isArray(x) && x.includes(seat.a.id));
  }
  function signed(state,id,actor,kind,turn) {
    const receipt = state?.receipts?.[JSON.stringify([id,'execute'])], r=receipt?.result;
    if (!r || r.actionId!==id || r.schemaVersion!==2 || r.turn!==turn || r.phase!=='execute' ||
        r.outcome!=='submitted' || r.actorId!==actor.id || r.actor!==actor.name || r.behaviorType!==kind ||
        !text(receipt.signature,16384)) return null;
    let signature;
    try { signature=JSON.parse(receipt.signature); } catch { return null; }
    if (signature?.actorId!==actor.id || signature.behaviorType!==kind) return null;
    return {r,signature};
  }
  // 同地署名帖的链条为：先前另一批署发 → 真正送达 → 收到记忆 → 另一次具疏明确附呈。
  function enclosure(g,seat,st,ledger,filing,id,author) {
    const matches = ledger.filter(x=>x.event.post?.id===id);
    const hit=only(matches);
    if (!hit || hit.index>=filing.index || !equal(hit.wave.term,filing.wave.term) ||
        hit.wave.through>filing.wave.through || !validWave(st,hit) ||
        ledger.filter(x=>rows(x.event.paper?.attach).includes(id)).length!==1) return null;
    const post=hit.event.post, sender=person(g,post.by,seat.f);
    const [, ,turn,day]=hit.wave.term;
    if (!sender || sender===author || sender.name!==hit.event.name || post.by!==hit.event.by ||
        post.route!=='local'||post.to!==author.id||!post.where||
        post.action!==['court-note',turn,day,hit.wave.number,sender.id].join(':')) return null;
    const receipt=signed(st,post.action,sender,'ordinary_interaction',turn);
    if (!receipt) return null;
    const {r,signature:s}=receipt, ref=only(r.deliveryRefs);
    if (r.targetId!==author.id || r.target!==author.name || r.activityKind!=='court_note' ||
        r.planId!=='plan:'+post.action || r.revision!==2 || ref?.id!=='daily-delivery:'+id ||
        ref.sourceMessageId!==id || ref.fromId!==sender.id || ref.toId!==author.id ||
        s.targetId!==author.id || s.task?.kind!=='court_note' || s.activityKind!=='court_note' ||
        s.task.inReplyTo!==post.reply) return null;
    const plan=one(g._npcPlans,p=>p.id===r.planId||rows(p.messages).some(m=>m?.id===id));
    const m=only(plan?.messages), step=only(plan?.steps);
    if (!m || !step || plan.id!==r.planId || plan.actorId!==sender.id || plan.targetId!==author.id ||
        plan.createdTurn!==turn || plan.status!=='done' || plan.localActivity?.kind!=='court_note' ||
        plan.localActivity.createdDay!==day || plan.localActivity.replyTo!==post.reply || plan.localActivity.revision!==2 ||
        step.actorId!==sender.id || step.actionId!==post.action || step.day!==day || step.phase!=='execute' ||
        step.beforeRevision!==0 || step.afterRevision!==1 ||
        !equal(r.operationRefs,[{kind:'daily_step',id:step.id,planId:plan.id}])) return null;
    if (m.id!==id || m.kind!=='court_note' || m.channel!=='local' || m.status!=='delivered' ||
        m.sourceId!==plan.id || m.actionId!==post.action || m.fromId!==sender.id || m.toId!==author.id ||
        m.sentTurn!==turn || m.deliveredTurn!==turn || m.sentDay!==day || m.deliveryDay!==day ||
        m.deliveredDay!==day || m.originLocationId!==post.where || !equal(m.deliveryRef,ref) ||
        !text(m.content,136) || m.content!==s.content) return null;
    const seen=one(author._memory,x=>x.sourceId===id+':received'), proof=only(seen?.sourceRefs);
    if (!seen || seen.actorId!==author.id || seen.taskId!==plan.id || seen.factStatus!=='received_claim' ||
        seen.event!=='收到'+sender.name+'的文书：'+m.content || proof?.kind!=='npc_message' ||
        proof.id!==id || proof.planId!==plan.id || proof.deliveryRefId!==ref.id || proof.actionId!==post.action) return null;
    return {sender,doc:{类别:'随疏原帖',署名:sender.name,收帖人:author.name,呈入回合:turn,原文:m.content}};
  }
  function validWave(st,x) {
    const {wave,index,event}=x;
    return wave.number===index+1 && validHash(event.request) && validHash(wave.hearing) &&
      Number.isSafeInteger(wave.through) && wave.through>0 && st.courtHearings?.rows?.[wave.through-1]?.hash===wave.hearing;
  }
  function submitted(g,seat,m,author) {
    const st=g._npcActionState,id=m._actionId;
    if (st?.version!==2 || !text(id,180) || m._npcAutonomous!==true || m.turn!==m.createdTurn ||
        m.status!=='pending_review' || m.reviewed || m.replied || m.reply || m.author!==author.name || m.presenter!==author.name ||
        one(g.memorials,p=>p._actionId===id)!==m || (g._successionEvent?.turn||0)>m.turn) return null;
    const proof=signed(st,id,author,'petition',m.turn);
    if (!proof) return null;
    const {r,signature:s}=proof, action=one(g._npcActionLedger,x=>x.actionId===id && x.phase==='execute');
    if (!action || action.characterId!==author.id || action.actor!==author.name || action.turn!==m.turn ||
        action.behaviorType!=='petition' || action.result!=='submitted' || r.target!=='朝廷' ||
        !equal(r.operationRefs,[{kind:'memorial',id:m.id}]) || !equal(action.operationRefs,r.operationRefs) ||
        !equal(action.stateEffects?.executionResult,r) || s.content!==m.content || s.target!=='朝廷') return null;
    if (s.matterRef==null) {
      return m.fromId===author.id && s.intent===m.title ? [] : null;
    }
    if (s.matterRef.kind!=='court_lobby' || s.intent!==m.title || action.source!=='officer-submission' ||
        action.intent!==m.title || action.action!==m.title || st.courtLobby?.version!==1) return null;
    const ledger=rows(st.courtLobby.waves).flatMap((wave,index)=>
      rows(wave?.events).flatMap(event=>event?[{event,wave,index}]:[]));
    const hit=only(ledger.filter(x=>x.event.paper?.id===m.id || x.event.paper?.action===id));
    if (!hit || !validWave(st,hit)) return null;
    const {event:e,wave:b}=hit, t=b.term;
    if (!Array.isArray(t) || t[0]!==seat.a.id || t[1] !== (g._successionEvent?.turn||0) ||
        t[2]!==m.turn || !Number.isSafeInteger(t[3]) || e.by!==author.id || e.name!==author.name ||
        e.paper?.by!==author.id || e.paper.action!==id || e.paper.id!==m.id) return null;
    const first='officer-submission:'+m.turn+':'+author.id;
    if (id!==first && (id!==['officer-supplement',m.turn,t[3],b.number,author.id].join(':') ||
        !signed(st,first,author,'petition',m.turn))) return null;
    const refs=e.paper.attach;
    if (!Array.isArray(refs) || refs.length>10 || refs.some(v=>!text(v,152)) ||
        new Set(refs).size!==refs.length || !equal(refs,s.matterRef.enclosures)) return null;
    const notes=refs.map(key=>enclosure(g,seat,st,ledger,hit,key,author));
    return notes.every(Boolean) ? notes : null;
  }
  function inspect(paper,shown) {
    const g=w.GM;
    if (!g?.running || g.busy || g._endTurnBusy || g._endTurnCommitPending || g._loadHydrationPending ||
        TM.Referee?.Rehearsal?.partition?.() || !paper || !text(paper.id,200) || paper.id!==shown.id ||
        one(g.memorials,t=>t.id===paper.id)!==paper || !text(paper.content,2400) || !text(paper.title,160) ||
        !Number.isSafeInteger(g.turn) || !Number.isSafeInteger(paper.turn) || paper.turn<1 || paper.turn>g.turn ||
        paper.from!==shown.from || paper.content!==shown.body || paper.title!==shown.title || paper.status!==shown.status) return null;
    const seat=TM.Seat?.namedPlayerAuthority?.(g);
    if (!seat || !seat.a.isPlayer || !ordinary(paper,seat) ||
        rows(g.chars).some(c=>c && c!==seat.a && TM.PoliticalActions.controlled(c,g))) return null;
    const author=person(g,one(g.chars,x=>x.name===paper.from)?.id,seat.f);
    if (!author || [paper.senderId,paper.fromId].some(x=>x!=null && x!==author.id)) return null;
    if (paper._sid && (paper._npcAutonomous || paper._actionId)) return null;
    const notes=paper._sid ? (TM.OpeningMemorialReceipt?.state(paper.id,shown) ? [] : null)
      : seat.ruler ? submitted(g,seat,paper,author) : null;
    if (!notes) return null;
    const docs=[{类别:'原折',署名:author.name,题名:paper.title,呈入回合:paper.turn,原文:paper.content},...notes.map(x=>x.doc)];
    return {owner:seat.a,side:seat.f,author,docs,people:[...new Set([author,...notes.map(x=>x.sender)])]};
  }
  // 旧档中不全或格式不符的投递记录不应阻断原有的普通召对。
  function sources(paper,shown) {
    try { return inspect(paper,shown); } catch { return null; }
  }
  // “出示”与“批复”分开。只保留当前画面的临时许可，不写入存档，不给其他人的对话复用。
  function offer(paper,shown,valid) {
    if (typeof valid!=='function' || !shown || !valid()) return null;
    const base=sources(paper,shown);
    if (!base) return null;
    const g=w.GM, generation=w._tmLoadGen, game=w.P;
    const scope=()=>JSON.stringify([g.sid,g._campaignId,g._timelineId,g.turn,g.playerCharacterId,g._successionEvent?.turn]);
    const stamp=scope();
    function current() {
      if (g!==w.GM || generation!==w._tmLoadGen || game!==w.P || scope()!==stamp || !valid()) return false;
      const live=sources(paper,shown);
      return live && live.owner===base.owner && live.side===base.side && live.author===base.author &&
        live.people.length===base.people.length && live.people.every((p,i)=>p===base.people[i]) && equal(live.docs,base.docs);
    }
    // 开席至发问可能隔了一段时间。只复核面前的人，不要求收件人手里的帖子随写帖人一起离京。
    function present(c) {
      return !c._exiled && !c.exiled && !c._fled && !c._retired && !c._mourning &&
        !c._captured && !c._travelTo && !c._enRouteToOffice && !c.inTransit && !c._traveling &&
        !(typeof c.health==='number' && c.health<=10) && w._wdCanDirectAudience?.(c);
    }
    function roster() {
      if (!current()) return [];
      return base.people.filter(present).map(c=>c.name);
    }
    function bind(name) {
      const actor=one(base.people,x=>x.name===name);
      if (!actor || !roster().includes(name) || g.wenduiTarget!==name) return null;
      const modal=w.document.getElementById('wendui-modal'), mode=w._wenduiMode;
      const epoch=w._wdSessionEpoch, target=w._wdTargetEpoch;
      // 写帖人只能看他自己的原帖。奏者才可选本折及他确实附上的各件。
      const mine=actor===base.author ? base.docs : base.docs.filter(x=>x.类别==='随疏原帖' && x.署名===name);
      function read() {
        if (!modal || w.document.getElementById('wendui-modal')!==modal || g.wenduiTarget!==name ||
            w.findCharByName?.(name)!==actor || epoch!==w._wdSessionEpoch || target!==w._wdTargetEpoch || mode!==w._wenduiMode ||
            !['private','formal'].includes(mode) || !Array.isArray(w._wdConfronters) || w._wdConfronters.length ||
            !roster().includes(name)) return null;
        return mine.map(x=>({...x}));
      }
      function select(indexes) {
        if (!Array.isArray(indexes) || !indexes.length || indexes.length>mine.length) return null;
        const selected=Array.from(indexes);
        if (new Set(selected).size!==selected.length ||
            selected.some(i=>!Number.isSafeInteger(i)||!mine[i]) || !read()) return null;
        const token={}, screened=w._wdScreenEpoch;
        claims.set(token,()=>{
          const verified=read();
          if (!verified || screened!==w._wdScreenEpoch || !game?.ai?.key) return null;
          return selected.map(i=>verified[i]);
        });
        return token;
      }
      return Object.freeze({read,select});
    }
    return Object.freeze({roster,bind});
  }
  function take(token) {
    const claim=claims.get(token);
    claims.delete(token);
    return claim?.() || null;
  }
  TM.MemorialExhibit=Object.freeze({offer,take});
})(window);
