// 玩家从行囊明确点选，受问人按自己经手的来书回答。两条来路均核本位、席次与原件。
// 阅读不传信，出示不转交。不会把手记、未附的帖子或批语草稿夹进问话。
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
  function audience(showing=false) {
    if (w._wenduiMode!=='private' && !(showing && w._wenduiMode==='formal') ||
        !Array.isArray(w._wdConfronters) || w._wdConfronters.length ||
        !w.document?.getElementById('wendui-modal')) return null;
    const ctx=holder();
    if (!ctx || !showing && !ctx.seat.ruler) return null;
    const {g,seat}=ctx;
    const c=person(g,w.findCharByName?.(g.wenduiTarget)?.id,seat.f);
    if (!c || c.name!==g.wenduiTarget || c.exiled || (typeof c.health==='number' && c.health<=10) ||
        !w._wdCanDirectAudience?.(c) || c._fled || c._captured || c.inTransit ||
        c._traveling || c._travelTo || c._enRouteToOffice || c._exiled || c._retired || c._mourning) return null;
    return {...ctx,c};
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
  function priorViews(ctx,book) {
    const {g,c,king,term}=ctx, seen=[];
    if (!book || !c || !ctx.seat.ruler) return seen;
    for (const row of rows(g._npcActionState?.courtHearings?.rows)) {
      const e=row?.event;
      if (!e || !equal(e.term,term) || e.actorId!==c.id || e.name!==c.name || !when(e.turn,g) || e.turn<term[4]) continue;
      for (const key of rows(e.refs)) {
        if (typeof key!=='string' || !key.startsWith('K')) continue;
        const hit=shownLetter(g,king,key);
        if (!hit || hit.at>e.turn || seen.some(x=>x.key===key)) continue;
        seen.push({key,id:hit.sent.id,turn:e.turn,doc:hit.sent.doc});
      }
    }
    return seen;
  }
  function collect(ctx,book) {
    const {g,c}=ctx, st=g._npcActionState;
    const seen=priorViews(ctx,book), have=[], unavailable=new Set();
    for (const row of rows(st?.courtHearings?.rows)) {
      for (const x of rows(row?.event?.papers)) if (x) unavailable.add(x.id);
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
  // 本位私谈留一笔“曾示”。只在本人答话成功后记录原件指纹，不摘录信文，不另造收件或持有权。
  const pendingViews=new WeakMap();
  function finishShowing(pieces) {
    const ack=pendingViews.get(pieces);
    pendingViews.delete(pieces);
    return ack?.() || null;
  }
  async function fingerprints(ctx,items) {
    if (!w.crypto?.subtle || typeof TextEncoder==='undefined') return [];
    const codec=new TextEncoder();
    return Promise.all(items.map(async x=>{
      if (x.view.group!=='在手') return null;
      const v=x.view;
      const bytes=codec.encode(JSON.stringify(['satchel/1',ctx.term,x.key,v.kind,v.title,v.from,v.turn,v.sent,v.received,v.body]));
      const hash=await w.crypto.subtle.digest('SHA-256',bytes);
      return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
    }));
  }
  function displays(ctx,solo=false) {
    const {g,term,c}=ctx, history=g.wenduiHistory||{}, out=[];
    const books=solo ? [[c.name,history[c.name]]] : Object.entries(history);
    for (const [name,lines] of books) for (const entry of rows(lines)) {
      const mark=entry?._shown;
      if (mark?.version!==1 || entry.role!=='npc' || entry.mode!=='private' || entry._confrontWith ||
          entry._histConflict || !equal(mark.term,term) || mark.at!==entry.turn || !when(mark.at,g) ||
          mark.at<term[4] || !Array.isArray(mark.refs) || !mark.refs.length || !mark.refs.every(validHash) ||
          new Set(mark.refs).size!==mark.refs.length || peer(g,mark.actor)?.name!==name) continue;
      out.push({name,at:mark.at,refs:mark.refs.slice()});
    }
    return out;
  }
  const recallCue=/出示|给[你卿]看|所示|曾示|那封|那张|那件|那道疏|那枚|那份|那本|那柄|(?:看过|上回|上次|前次|还记得).{0,12}(?:信|书|疏|帖|函|玺|符|物件)/;
  function subject(x) {
    const d=x.doc;
    if (d.类别==='实物') return {实物:d.名称};
    if (d.类别==='原折') return {奏者:d.署名,题名:d.题名};
    if (d.类别==='随疏原帖') return {写帖:d.署名,收帖:d.收帖人};
    return {发信:d.发信||d.署名,收信:d.收信};
  }
  async function remind(ctx,msg,verified) {
    if (!recallCue.test(msg)) return null;
    const history=displays(ctx,true);
    if (!history.length) return null;
    const items=collectBag(ctx,verified), ids=await fingerprints(ctx,items);
    const people=rows(ctx.g.chars).filter(p=>p?.name && p!==ctx.c && p!==ctx.king && msg.includes(p.name));
    const literals=quoted(msg);
    const category=/信物|实物|那枚|那柄/.test(msg)?'实物':/那封|信函|书信|原信|来信|那信|原函|来书|手书/.test(msg)?'信':
      /帖子|原帖/.test(msg)?'随疏原帖':/原折|那道疏|那道奏疏/.test(msg)?'原折':'';
    // 指代不清时不在数件之间代挑。上回同席多件，须有姓名、原话或种类能唯一指到。
    const turns=people.length || literals.length ? history.slice().reverse() : history.slice(-1);
    for (const event of turns) {
      if (event.refs.some(id=>!ids.includes(id))) return null;
      const hits=event.refs.map(id=>items[ids.indexOf(id)]).filter(x=>{
        if (!x) return false;
        const d=subject(x), labels=Object.values(d);
        if (category==='信' ? !d.发信 : category && category!==x.view.kind) return false;
        if (people.some(p=>!labels.includes(p.name))) return false;
        return literals.every(s=>x.view.body.includes(s) || x.view.title.includes(s));
      });
      if (!hits.length) continue;
      if (hits.length!==1) return null;
      const memory={回合:event.at,当面给谁看:ctx.c.name,所见:subject(hits[0])};
      return {
        prompt:'\n【本人曾阅】'+JSON.stringify(memory)+'\n当时只给你看过，未交付。此记录不担保内容为真。是否提及、如何回应由你自决。\n',
        valid:()=>equal(history,displays(ctx,true)) && equal(items,collectBag(ctx,verified))
      };
    }
    return null;
  }
  function forDialogue(message) {
    if (typeof message!=='string' || !message ||
        (!letterCue.test(message) && !pointer.test(message) && !recallCue.test(message))) return null;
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
      const memo=await remind(ctx,message,verified);
      if (!seated() || (memo && !memo.valid())) throw new Error('席次或所示原件已变');
      const data=memo ? null : relevant(ctx,message,verified);
      if (!memo && !data) return null;
      const valid=()=>seated() && (memo ? memo.valid() : equal(data,relevant(ctx,message,verified)));
      let used=false;
      return {prompt:memo ? memo.prompt : instructions(data), valid, current, settle(rawReply) {
        if (used || !valid()) return null;
        used=true;
        const raw=String(rawReply).trim(), marks=raw.match(/〔呈阅原函/g) || [];
        const tag=/\r?\n〔呈阅原函([123])〕(?=\s*(?:〔忠诚[+-]?\d+\s+压力[+-]?\d+〕)?$)/u.exec(raw);
        const selected=marks.length===1 && tag && data?.have[Number(tag[1])-1];
        const reply=tag?raw.replace(tag[0],'').trim():raw;
        // 只有本人明确选择了实际收讫的原件才随这句答话留凭。没有呈阅时不替他说话、不另记处分。
        const record=selected ? {version:1,term,actor:c.id,at:g.turn,writer:data.writer,id:selected.id} : null;
        return {reply,record};
      }};
    };
  }
  // 只在原席持有人打开自己的私谈记录时复查来源，不将原文写回聊天内容。
  function letterNote(entry) {
    const ctx=entry?._letterView && audience();
    if (!ctx || !rows(ctx.g.wenduiHistory?.[ctx.c.name]).includes(entry)) return '';
    const sent=viewing(ctx.g,ctx.term,ctx.c,entry);
    if (!sent) return '';
    return '当面呈阅 · '+sent.doc.发信+'致'+ctx.c.name+'，第'+sent.doc.收讫回合+'回收讫。原文「'+sent.doc.原文+'」';
  }

  // 同一只行囊。案前只读，独对时才能逐件选用。只向界面投影已经到本位的东西。
  // 不增设物品账，不把看过的信变成收件，也不把公署保管的东西算给在位者。
  function holder() {
    const g=w.GM, seat=g && TM.Seat?.namedPlayerAuthority?.(g);
    if (!g?.running || g.busy || g._endTurnBusy || g._endTurnCommitPending || g._loadHydrationPending ||
        !seat?.a.isPlayer || peer(g,seat.a.id)!==seat.a || TM.Referee?.Rehearsal?.partition?.() ||
        rows(g.chars).some(c=>c && c!==seat.a && TM.PoliticalActions.controlled(c,g))) return null;
    return {g,seat,king:seat.a,term:[seat.a.id,seat.a.name,seat.f.id,g._successionEvent?.toId||'',g._successionEvent?.turn||0]};
  }
  function viewing(g,term,c,entry) {
    const rec=entry?._letterView;
    if (!c || rec?.version!==1 || !rec.id || entry.role!=='npc' || entry.mode!=='private' ||
        entry._confrontWith || entry._histConflict || rec.actor!==c.id || !equal(rec.term,term) ||
        rec.at!==entry.turn || !when(rec.at,g) || rec.at<term[4]) return null;
    const sent=letter(g,rec.id);
    return sent && sent.to===c.id && sent.doc.发信===rec.writer && sent.doc.收讫回合<=rec.at ? sent : null;
  }
  const closed = x=>['hidden','_hidden','isHidden','deleted','revoked','withdrawn','lost','destroyed',
    'suppressed','_screened','screened','_revoked','_deleted','_intercepted'].some(k=>x[k]);
  function mailDoc(l,g,king,route) {
    if (!l || !plain(l.id,200) || !route || route.playerId!==king.id || route.readable?.(l)!=='in' ||
        one(g.letters,v=>v.id===l.id)!==l || !['delivered','returned'].includes(l.status) || closed(l) ||
        (!l._npcInitiated && l._courierMode!=='authentic' && !l._courierPhase) ||
        l._deliveryOutcome==='recipient_unavailable' || l._localActivity || l._agent || l._taskReportId ||
        !text(l.content,4000) || !plain(l.from,56) || !when(l.deliveryTurn,g) ||
        !when(l.sentTurn,g) || l.sentTurn>l.deliveryTurn ||
        [l.toId,l.recipientId].some(id=>id!=null && id!==king.id) ||
        [l.to,l.recipient,l.receiver].some(name=>name && rows(g.chars).some(x=>x && x!==king && x.name===name)) ||
        (!l.toId && !l.recipientId && g._successionEvent?.turn) ||
        [l.visibleTo,l.knownTo,l.recipientIds].some(v=>v!=null && !rows(v).includes(king.id))) return null;
    if (l._deliveryDay!=null) {
      const day=w.getCurrentGameDay?.() ?? g.clock?.day;
      if (!Number.isSafeInteger(day) || !Number.isSafeInteger(l._deliveryDay) || l._deliveryDay>day || l._deliveryDay<0) return null;
    }
    const from=l.fromId || l.senderId;
    if (from && (peer(g,from)?.name!==l.from || (l.senderId && l.senderId!==from))) return null;
    return {类别:'来函',署名:l.from,收信:king.name,寄出回合:l.sentTurn,收讫回合:l.deliveryTurn,原文:l.content};
  }
  const objectTypes = new Map(Object.entries({seal:'宝玺',token:'符节信物',document:'典籍文书',weapon:'兵器',
    armor:'甲胄',treasure:'珍宝',special:'奇物',consumable:'用物'}));
  function collectBag(ctx,verified) {
    const {g,c,king,term,seat}=ctx, st=g._npcActionState, result=[], letters=new Set();
    const mode=c ? w._wenduiMode : null;
    function add(key,doc,title,from,turn,body,rule,reason='',group='在手',display=doc) {
      const view={group,kind:display.类别,title,from,turn,body,rule,reason,
        sent:display.寄出回合||0,received:display.收讫回合||0};
      result.push({key,doc,view});
    }
    for (const p of rows(g.memorials)) {
      if (!p || p.turn<term[4] || (p._sid && term[4]) || p.subtype==='密疏' || p.reviewed || p.replied) continue;
      const hit=sources(p,{id:p.id,from:p.from,title:p.title,body:p.content,status:p.status});
      if (!hit || hit.owner!==king || hit.side!==seat.f) continue;
      if (st?.courtHearings?.version===1 && !verified && !p._sid) continue;
      hit.docs.forEach((doc,i)=>{
        const {署名:name,收帖人:to}=doc;
        const unrestricted=!i && p.subtype==='公疏' && !p.knownTo && !p.recipientIds && !p.visibleTo && !p.audienceIds;
        const limit=i?'仅可向署名人与收帖人出示':unrestricted?'可当面出示':'仅可向奏者出示';
        const ok=!c || unrestricted || c.name===name || c.name===to;
        add(['paper',p.id,i],doc,i?name+' 致 '+to:doc.题名,
          i?'随《'+p.title+'》呈入':name+' 呈',p.turn,doc.原文,limit,ok?'':limit);
      });
    }
    // 信匣里 returned 也用于已送抵的来函。以信路判收发，不取寄出信上的代拟答复。
    const route=w._ltPlayerRoute?.(g);
    const privateOnly=mode==='formal'?'须在私谈中出示':'';
    for (const l of rows(g.letters)) {
      const doc=mailDoc(l,g,king,route);
      if (!doc) continue;
      add(['letter',l.id],doc,l.from+' 致 '+king.name,plain(l.subjectLine,160)?l.subjectLine:'信匣收讫',
        doc.收讫回合,doc.原文,'仅限私谈',privateOnly);
    }
    const prior=priorViews(ctx,verified);
    function putLetter(sent,kind,turn,source,seen=false) {
      if (!sent || letters.has(sent.id) || !when(turn,g) || turn<term[4] || sent.doc.收讫回合>turn) return;
      letters.add(sent.id);
      const d=sent.doc,limit=seen?'曾当面看过，原件未交付':'仅限私谈';
      // “查获”是玩家的保管记录。对方看到的是信本身，不能由出示反推出谁搜得、何时收押。
      const doc={类别:'原函',发信:d.发信,收信:d.收信,原文:d.原文};
      const old=prior.find(x=>x.id===sent.id);
      if (old) {
        // 只认本人的同一封原件。字句相同、同一发信人或旁人阅过，都不能串件。
        doc.本席旧见='第'+old.turn+'回，御前曾把这一封信给'+c.name+'当面看过。阅看记录不等于亲收。';
        for (const [id,label] of [[sent.from,'发信人表字'],[sent.to,'收信人表字']]) {
          const who=peer(g,id),style=who?.courtesyName || who?.zi;
          if (plain(style,20)) doc[label]=style;
        }
      }
      add(['npc',sent.id],doc,d.发信+' 致 '+d.收信,source,turn,d.原文,
        limit,seen?limit:privateOnly,seen?'曾阅':'在手',{类别:kind,...d});
    }
    if (st?.version===2) {
      if (seat.ruler) for (const r of rows(st.plotContacts?.rows)) {
        if (!r?.statement?.paper || r.recovered<term[4] || r.served?.by!==king.id) continue;
        const hit=shownLetter(g,king,'K'+r.statement.paper);
        if (hit && hit.sent.id===r.reply) putLetter(hit.sent,'查获复信',r.recovered,'收存于案卷');
      }
      for (const m of rows(king._memory)) {
        if (m?.factStatus!=='received_claim') continue;
        const sent=letter(g,m.sourceId);
        if (sent?.to===king.id) putLetter(sent,'来函',sent.doc.收讫回合,'本人收讫');
      }
      if (verified && seat.ruler) for (const row of st.courtHearings.rows) {
        const e=row.event;
        if (!equal(e.term,term) || !when(e.turn,g) || e.turn<term[4] || !plain(e.name,36) || peer(g,e.actorId)?.name!==e.name) continue;
        for (const paper of rows(e.papers)) {
          const sent=letter(g,paper?.id),d=sent?.doc;
          if (sent && sent.to===e.actorId && paper.writer===d.发信 && paper.to===d.收信 &&
              paper.sent===d.寄出回合 && paper.received===d.收讫回合 && paper.text===d.原文)
            putLetter(sent,'呈阅来书',e.turn,e.name+' 当面呈阅',true);
        }
      }
      if (seat.ruler) for (const [name,history] of Object.entries(g.wenduiHistory||{})) {
        for (const entry of rows(history)) {
          if (!entry?._letterView) continue;
          const actor=peer(g,entry._letterView.actor);
          if (actor?.name===name) putLetter(viewing(g,term,actor,entry),'呈阅来书',entry.turn,name+' 当面呈阅',true);
        }
      }
    }
    for (const it of rows(g.items)) {
      if (!it || !plain(it.name,96) || it.acquired!==true || it.owner!==king.name || closed(it) ||
          (it.ownerId!=null && it.ownerId!==king.id) || it.sid && it.sid!==g.sid ||
          (it.quantity!=null && (!Number.isSafeInteger(it.quantity) || it.quantity<1)) ||
          one(g.items,x=>x.name===it.name || it.id!=null && x.id===it.id)!==it) continue;
      const type=objectTypes.get(it.type)||'物件';
      // 只给受问人看一件实物。来历、估值、效用和暗藏之能不是实物上写的字。
      const doc={类别:'实物',名称:it.name,种类:type,持有人:king.name,方式:'当面一示，未转交'};
      add(['item',it.id,it.name],doc,it.name,type+' · '+king.name+' 持有',0,
        text(it.description,1600)?it.description:'', '只出示实物，不转交所有权');
    }
    return result.sort((a,b)=>Number(a.view.group==='曾阅')-Number(b.view.group==='曾阅') ||
      Number(!!a.view.reason)-Number(!!b.view.reason) || b.view.turn-a.view.turn);
  }
  // 旧问对簿中的 F 是整份原折，K 是查获复信。出示原折不能连带算作翻过每一张随疏私帖。
  function archivedDisplays(ctx,verified,items) {
    const results=new Map();
    if (!verified || !ctx.seat.ruler) return results;
    const {g,king,term}=ctx;
    for (const {event:e} of g._npcActionState.courtHearings.rows) {
      if (!equal(e.term,term) || !when(e.turn,g) || e.turn<term[4] ||
          !plain(e.name,36) || peer(g,e.actorId)?.name!==e.name) continue;
      for (const ref of rows(e.refs)) {
        if (typeof ref!=='string') continue;
        const hit=ref.startsWith('K') ? shownLetter(g,king,ref) : null;
        const item=items.find(({key,view})=>view.group==='在手' && view.turn<=e.turn &&
          (key[0]==='paper' && key[2]===0 && ref==='F'+key[1] ||
           key[0]==='npc' && hit && hit.at<=e.turn && hit.sent.id===key[1]));
        if (!item) continue;
        if (!results.has(item)) results.set(item,new Map());
        results.get(item).set(e.name,e.turn);
      }
    }
    return results;
  }
  function atSeat(name) {
    const ctx=audience(true);
    return !!name && ctx?.c.name===name;
  }
  async function satchel(name,valid) {
    const ctx=name ? audience(true) : holder();
    if (!ctx || (name && ctx.c.name!==name) || typeof valid!=='function' || !valid()) return null;
    const {g,king,c,term,seat}=ctx, game=w.P, modal=name && w.document.getElementById('wendui-modal');
    const stamp=()=>JSON.stringify([g.sid,g._campaignId,g._timelineId,g.turn,w._tmLoadGen,
      ...(name?[w._wenduiMode,w._wdSessionEpoch,w._wdTargetEpoch,w._wdScreenEpoch]:[])]);
    const start=stamp(),book=g._npcActionState?.courtHearings, before=JSON.stringify(book);
    function current() {
      const now=name ? audience(true) : holder();
      return !!now && valid() && w.P===game && now.g===g && now.king===king && now.c===c &&
        now.seat.f===seat.f && now.seat.ruler===seat.ruler && equal(now.term,term) && stamp()===start &&
        (!name || modal===w.document.getElementById('wendui-modal')) &&
        JSON.stringify(g._npcActionState?.courtHearings)===before;
    }
    const verified=book && await checkedBook(book);
    if (!current()) return null;
    const items=collectBag(ctx,verified);
    const archived=archivedDisplays(ctx,verified,items);
    const ids=await fingerprints(ctx,items);
    if (!current()) return null;
    function read() {
      if (!current() || !equal(items,collectBag(ctx,verified))) return null;
      const past=displays(ctx);
      return items.map((x,i)=>{
        const shown=new Map(archived.get(x));
        for (const d of past) if (ids[i] && d.refs.includes(ids[i])) shown.set(d.name,Math.max(d.at,shown.get(d.name)||0));
        return {...x.view,shown:Array.from(shown,([name,at])=>({name,at}))};
      });
    }
    function select(indexes) {
      if (!name || !Array.isArray(indexes) || !indexes.length || indexes.length>items.length) return null;
      const chosen=Array.from(indexes);
      if (new Set(chosen).size!==chosen.length || chosen.some(i=>!Number.isSafeInteger(i) ||
          !items[i] || items[i].view.reason || items[i].view.group!=='在手') || !read()) return null;
      const ticket={};
      claims.set(ticket,()=>{
        if (!game?.ai?.key || !read()) return null;
        const shown=chosen.map(i=>({...items[i].doc}));
        const refs=chosen.map(i=>ids[i]);
        if (w._wenduiMode==='private' && refs.every(validHash)) {
          pendingViews.set(shown,()=>read() ? {version:1,term,actor:c.id,at:g.turn,refs} : null);
        }
        return shown;
      });
      return ticket;
    }
    return Object.freeze({read,select});
  }
  TM.MemorialExhibit=Object.freeze({offer,take,forDialogue,letterNote,atSeat,satchel,finishShowing});
})(window);
