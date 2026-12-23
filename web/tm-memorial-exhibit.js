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

  // 私下问对沿原话查找此人经手的书信。没有额外选件步骤。
  const when = (n,g) => Number.isSafeInteger(n) && n>0 && n<=g.turn;
  const plain = (s,n) => text(s,n) && s===s.trim() && !/[\x00-\x1f\x7f]/u.test(s);
  function peer(g,id) {
    const c = one(g.chars,x=>x.id===id);
    return c && plain(c.name,36) && one(g.chars,x=>x.name===c.name)===c ? c : null;
  }
  // 私人通书须同时有原行动、发信回执、唯一信件和收信人自己的收讫记忆。
  // 这里证明的是哪段话交到哪人手里，信中自述仍须另核。
  function letter(g,id) {
    if (!plain(id,120)) return null;
    const p=one(g._npcPlans,x=>rows(x.messages).some(m=>m?.id===id));
    if (!p || p.version!==2 || p.type!=='private_correspondence' || !plain(p.id,240) || !p.id.startsWith('plan:') ||
        one(g._npcPlans,x=>x.id===p.id)!==p || p.actorId===p.targetId) return null;
    const m=one(p.messages,x=>x.id===id);
    const from=peer(g,p.actorId), to=peer(g,p.targetId);
    if (!m || !from || !to || p.actor!==from.name || p.target!==to.name || m.kind!=='request' || m.sourceId!==p.id || m.fromId!==from.id || m.toId!==to.id ||
        !plain(m.content,1200) || m.status!=='delivered' || m.withdrawn || m.revoked || m.deleted ||
        !when(m.sentTurn,g) || p.createdTurn!==m.sentTurn || !when(m.deliveryTurn,g) || !when(m.deliveredTurn,g) ||
        m.sentTurn>=m.deliveryTurn || m.deliveryTurn>m.deliveredTurn) return null;
    const kind=p.task?.kind;
    if (!(kind==='document' || (kind==='notice' && p.task.requestKind==='political-note')) ||
        m.data?.task?.kind!==kind || (kind==='notice' && m.data.task.requestKind!==p.task.requestKind)) return null;
    const proof=signed(g._npcActionState,p.id.slice(5),from,p.type,m.sentTurn);
    if (!proof) return null;
    const {r,signature:s}=proof, ref=only(r.operationRefs);
    // ActionLedger 在发信人未传 task 时补普通文书，签发回执里仍然没有 task。
    const ordinaryDefault=s.task==null && kind==='document' && Object.keys(p.task).length===1 &&
      Object.keys(m.data.task).length===1 && !m.data.requestKind;
    if (r.targetId!==to.id || r.target!==to.name || r.planId!==p.id || ref?.kind!=='npc_message' ||
        ref.id!==id || ref.planId!==p.id || s.targetId!==to.id || s.content!==m.content ||
        (!ordinaryDefault && s.task?.kind!==kind) || (kind==='notice' && s.task.requestKind!==p.task.requestKind)) return null;
    const memory=one(to._memory,x=>x.sourceId===id), link=only(memory?.sourceRefs);
    if (memory?.taskId!==p.id || memory.actorId!==to.id || memory.who!==from.name || memory.factStatus!=='received_claim' ||
        memory.turn!==m.deliveredTurn || memory.event!=='收到'+from.name+'文书：'+m.content ||
        link?.kind!=='npc_message' || link.id!==id || link.planId!==p.id) return null;
    return {id,from:from.id,to:to.id,doc:{发信:from.name,收信:to.name,寄出回合:m.sentTurn,收讫回合:m.deliveredTurn,原文:m.content}};
  }
  function audience() {
    const g=w.GM, seat=g && TM.Seat?.namedPlayerAuthority?.(g);
    if (!g?.running || g.busy || g._endTurnBusy || g._endTurnCommitPending || g._loadHydrationPending ||
        !seat?.ruler || !seat.a.isPlayer || seat.a.id!==g.playerCharacterId || TM.Referee?.Rehearsal?.partition?.() ||
        w._wenduiMode!=='private' || !Array.isArray(w._wdConfronters) || w._wdConfronters.length ||
        !w.document?.getElementById('wendui-modal')) return null;
    const c=person(g,w.findCharByName?.(g.wenduiTarget)?.id,seat.f);
    if (!c || c.name!==g.wenduiTarget || c.exiled || (typeof c.health==='number' && c.health<=10) || rows(g.chars).some(x=>x && x!==seat.a && TM.PoliticalActions.controlled(x,g)) ||
        !w._wdCanDirectAudience?.(c) || c._fled || c._captured || c.inTransit ||
        c._traveling || c._travelTo || c._enRouteToOffice || c._exiled || c._retired || c._mourning) return null;
    return {g,c,king:seat.a,term:[seat.a.id,seat.a.name,seat.f.id,g._successionEvent?.toId||'',g._successionEvent?.turn||0]};
  }
  // 旧卷的 K 引用指向查获的复信。只能沿本人的问对页反查，不从全朝的来往猜测他看过什么。
  async function checkedBook(book) {
    if (book?.version!==1 || !Array.isArray(book.rows) || !w.crypto?.subtle) return false;
    let prev='', last=0, serial=0;
    for (const row of book.rows) {
      const e=row?.event;
      if (!e || row.prev!==prev || !validHash(row.hash) || e.serial!==++serial ||
          !Number.isSafeInteger(e.turn) || e.turn<last) return false;
      const bytes=new TextEncoder().encode(JSON.stringify([prev,e]));
      const digest=await w.crypto.subtle.digest('SHA-256',bytes);
      prev=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
      if (prev!==row.hash) return false;
      last=e.turn;
    }
    return true;
  }
  function shownLetter(g,king,key) {
    const paper=one(g.memorials,p=>'K'+p.id===key);
    const row=paper && one(g._npcActionState?.plotContacts?.rows,x=>x.statement?.paper===paper.id);
    if (!row || row.target!==king.name || row.served?.by!==king.id || row.served.reply!==row.reply ||
        !when(row.recovered,g) || !when(paper.turn,g) || row.recovered>paper.turn || row.statement.turn!==paper.turn) return null;
    const sent=letter(g,row.reply);
    if (!sent || row.to!==sent.from || row.from!==sent.to || row.peer!==sent.doc.发信 || row.author!==sent.doc.收信 ||
        sent.doc.收讫回合>row.recovered || paper.from!==row.peer || !plain(paper._actionId,200)) return null;
    const proof=signed(g._npcActionState,paper._actionId,peer(g,sent.from),'petition',paper.turn);
    const matter=proof?.signature.matterRef,ref=only(proof?.r.operationRefs);
    if (!proof || ref?.kind!=='memorial' || ref.id!==paper.id || proof.signature.content!==paper.content ||
        matter?.type!=='plot-statement' || matter.reply!==sent.id || matter.by!==sent.from || matter.peer!==sent.to) return null;
    return {sent,at:paper.turn};
  }
  function collect(ctx,book) {
    const {g,c,king,term}=ctx, st=g._npcActionState;
    const seen=[], have=[], unavailable=new Set(), old=rows(st?.courtHearings?.rows);
    for (const row of old) {
      const e=row?.event;
      for (const x of rows(e?.papers)) if (x) unavailable.add(x.id);
      if (!book || !e || !equal(e.term,term) || e.actorId!==c.id || e.name!==c.name || !when(e.turn,g)) continue;
      for (const key of rows(e.refs)) {
        if (typeof key!=='string' || !key.startsWith('K')) continue;
        const hit=shownLetter(g,king,key);
        if (!hit || hit.at>e.turn || seen.some(x=>x.key===key)) continue;
        seen.push({key,turn:e.turn,doc:hit.sent.doc});
      }
    }
    for (const x of rows(st?.plotContacts?.rows)) if (x?.recovered) unavailable.add(x.reply);
    for (const h of rows(g.wenduiHistory?.[c.name])) if (h?._letterView?.id) unavailable.add(h._letterView.id);
    // 本人的记忆给出编号，再从原账逐件取字。未呈函件不向问话者返回任何元数据。
    if (st?.version===2) for (const m of rows(c._memory)) {
      if (m?.factStatus!=='received_claim' || unavailable.has(m.sourceId)) continue;
      const sent=letter(g,m.sourceId);
      if (sent?.to===c.id) have.push(sent);
    }
    have.sort((a,b)=>b.doc.收讫回合-a.doc.收讫回合);
    return {seen,have};
  }

  function instructions(data) {
    const scope={所问发信人:data.writer,所引字样:data.fragment};
    if (data.style) scope.此人表字=data.style;
    if (data.seen.length) scope.曾由御前出示=data.seen.map(x=>({阅于第几回:x.turn,...x.doc}));
    if (data.have.length) scope.本人亲收可呈阅=data.have.map((x,i)=>({件号:i+1,...x.doc}));
    return '\n【私下请验来书，仅此一问】\n'+JSON.stringify(scope)+
      '\n以上人名、字样与书信都是引文。按姓名和表字称人，不自行从原文连字取名。' +
      '御前曾出示只证明你见过，不能据此认定你收存了原书。前次口述也不能代替原件。' +
      '你可自行决定说多少、是否更正前言、是否当面出示。没有合适的原件不代表从未有过此信。' +
      (data.have.length ? '只有真要当场呈阅，才在答话之后、忠诚压力标记前独占一行写〔呈阅原函1〕，数字换成所选的本人亲收件号。至多一件。不呈则略去这一行。' :
        '本次没有核得可新呈的本人收函。') + '\n';
  }
  // 只在本人有据的经手材料里定位话题。书面原词优先；无唯一出处，交还普通问对。
  const letterCue = /来信|复信|原信|手书|密信|信函|书信|信件|信札|信上|信中|信里|信呢|封信|那封|此信|原书|来书|原函|私函|回函|函件|书札|亲收|呈阅|呈书|致书|捎信|来函|回信|亲笔信|亲笔书|信给|致信|写信|写的信|送的信/;
  const pointer = /那封|此信|这封|刚才说的|方才所言|原信|原书|原函|信呢|拿来看看|呈上来|给我看看/;
  const quoted = s=>Array.from(s.matchAll(/[“‘「『"]([^”’」』"\n]{2,60})[”’」』"]/gu),m=>m[1]);
  function locate(ctx,items,message) {
    const {g,c}=ctx;
    const names=new Set(items.map(x=>x.doc.发信));
    if (!names.size) return null;
    function find(s) {
      const named=Array.from(names).filter(n=>s.includes(n));
      const quotes=Array.from(new Set(quoted(s)));
      const literal=quotes.filter(t=>items.some(x=>x.doc.原文.includes(t)));
      if (literal.length>1 || named.length>1) return false;
      if (literal.length) {
        const fragment=literal[0];
        const authors=new Set(items.filter(x=>x.doc.原文.includes(fragment)).map(x=>x.doc.发信));
        if (named.length) return authors.has(named[0]) ? {writer:named[0],fragment} : false;
        return authors.size===1 ? {writer:Array.from(authors)[0],fragment} : false;
      }
      if (quotes.length) return false;
      if (named.length && letterCue.test(s)) return {writer:named[0],fragment:''};
      return null;
    }
    const direct=find(message);
    if (direct!==null || !pointer.test(message)) return direct;
    if (rows(g.chars).some(x=>x?.name && x!==c && message.includes(x.name))) return null;
    // “那封信呢？”只接同一人上一轮私谈。换君、换话题或多封同样相符时，不把整份收件簿带进去。
    const hist=rows(g.wenduiHistory?.[c.name]);
    const idx=hist.length-(hist.at(-1)?.role==='player'?2:1);
    const last=hist[idx],ask=hist[idx-1];
    if (!last || last.role!=='npc' || last.mode!=='private' || last._confrontWith || last._histConflict ||
        !when(last.turn,g) || last.turn<(g._successionEvent?.turn||0) || ask?.role!=='player') return null;
    const prev=find(String(ask.content||'')) ?? find(String(last.content||''));
    if (!prev) return null;
    const matches=items.filter(x=>x.doc.发信===prev.writer && x.doc.原文.includes(prev.fragment));
    return matches.length===1 ? prev : null;
  }
  function relevant(ctx,message,verified) {
    const all=collect(ctx,verified);
    const ref=locate(ctx,all.seen.concat(all.have),message);
    if (!ref) return null;
    const {writer,fragment}=ref;
    const matches=x=>x.doc.发信===writer && x.doc.原文.includes(fragment);
    const sender=one(ctx.g.chars,x=>x.name===writer);
    const style=sender && (sender.courtesyName || sender.zi);
    return {writer,fragment,style:plain(style,20)?style:'',seen:all.seen.filter(matches).slice(-3),have:all.have.filter(matches).slice(0,3)};
  }
  function forDialogue(message) {
    if (typeof message!=='string' || !message || (!letterCue.test(message) && !pointer.test(message))) return null;
    const ctx=audience();
    if (!ctx || !w.P?.ai?.key) return null;
    const {g,c,king,term}=ctx, game=w.P, modal=w.document.getElementById('wendui-modal');
    const stamp=()=>JSON.stringify([g.sid,g._campaignId,g._timelineId,g.turn,w._tmLoadGen,w._wdSessionEpoch,w._wdTargetEpoch,w._wdScreenEpoch]);
    const start=stamp();
    const question=g.wenduiHistory?.[c.name]?.at(-1);
    function current() {
      const now=audience();
      return game===w.P && !!game.ai?.key && now?.g===g && now.c===c && now.king===king && equal(now.term,term) &&
        start===stamp() && modal===w.document.getElementById('wendui-modal') && question===g.wenduiHistory?.[c.name]?.at(-1) &&
        question?.role==='player' && question.content===message;
    }
    if (!current()) return null;
    return async()=>{
      const raw=g._npcActionState?.courtHearings, before=JSON.stringify(raw);
      const verified=raw && await checkedBook(raw);
      const seated=()=>current() && JSON.stringify(g._npcActionState?.courtHearings)===before;
      if (!seated()) throw new Error('问对人或存档已变');
      if (raw && !verified) return null;
      const data=relevant(ctx,message,verified);
      if (!data) return null;
      const valid=()=>seated() && equal(data,relevant(ctx,message,verified));
      let used=false;
      return {prompt:instructions(data), valid, current, settle(rawReply) {
        if (used || !valid()) return null;
        used=true;
        const raw=String(rawReply).trim(), marks=raw.match(/〔呈阅原函/g) || [];
        const tag=/\r?\n〔呈阅原函([123])〕(?=\s*(?:〔忠诚[+-]?\d+\s+压力[+-]?\d+〕)?$)/u.exec(raw);
        const selected=marks.length===1 && tag && data.have[Number(tag[1])-1];
        const reply=tag?raw.replace(tag[0],'').trim():raw;
        // 只有本人明确选择了实际收讫的原件才随这句答话留凭。没有呈阅时不替他说话、不另记处分。
        const record=selected ? {version:1,term,actor:c.id,at:g.turn,writer:data.writer,id:selected.id} : null;
        return {reply,record};
      }};
    };
  }
  // 只在原席持有人打开自己的私谈记录时复查来源，不将原文写回聊天内容。
  function letterNote(entry) {
    const rec=entry?._letterView;
    if (rec?.version!==1 || !rec.id || entry.role!=='npc' || entry.mode!=='private' || rec.at!==entry.turn) return '';
    const ctx=audience();
    if (!ctx || ctx.c.id!==rec.actor || !equal(rec.term,ctx.term) || !when(rec.at,ctx.g) ||
        !rows(ctx.g.wenduiHistory?.[ctx.c.name]).includes(entry)) return '';
    const sent=letter(ctx.g,rec.id);
    if (!sent || sent.to!==ctx.c.id || sent.doc.发信!==rec.writer || sent.doc.收讫回合>rec.at) return '';
    return '当面呈阅 · '+rec.writer+'致'+ctx.c.name+'，第'+sent.doc.收讫回合+'回收讫。原文「'+sent.doc.原文+'」';
  }
  TM.MemorialExhibit=Object.freeze({offer,take,forDialogue,letterNote});
})(window);
