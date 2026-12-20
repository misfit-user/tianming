// @ts-check
/// <reference path="types.d.ts" />
// ── 章节导航（grep 小节标题跳转，行号会漂）──
//   官制选任 + 编年（R124 从 tm-world.js 拆出·姊妹 tm-world.js / tm-memorials.js）
//   §1 选任       _offPickerFilter / _offPickerConfirm · _offImpeach 弹劾 · _npcAutoAppointVacancies
//   §2 廷推       _offTingTui · _offShowCareer · 三层统计（编制/缺员/已具名）· 俸禄理论/实际
//   §3 编年       renderBiannian / processBiannian
//   §4 结束回合   confirmEndTurn 确认弹窗
// ─────────────────────────────────────────────
// ============================================================
// tm-office-panel.js — 官制选任+编年 (R124 从 tm-world.js L6550-end 拆出)
// 姊妹: tm-world.js (AI 上下文) + tm-memorials.js (奏疏)
// 包含: _offPickerFilter/_offPickerConfirm/_offImpeach/_npcAutoAppointVacancies/
//       _offTingTui/_offShowCareer/renderBiannian/processBiannian/confirmEndTurn
// ============================================================

function _offPickerFilter() {
  if (!_OFF_PICKER) return;
  var inp = document.getElementById('off-picker-search');
  _OFF_PICKER.kw = inp ? (inp.value || '').trim().toLowerCase() : '';
  _offRenderPickerList();
}

function _offRenderPickerList() {
  var root = document.getElementById('off-picker-list');
  if (!root || !_OFF_PICKER) return;
  var kw = _OFF_PICKER.kw || '';
  var filter = _OFF_PICKER.filter || 'all';
  var list = _OFF_PICKER.cands.filter(function(c) {
    if (kw) {
      var hay = (c.name + (c.officialTitle||'') + (c.title||'') + (c.hometown||'') + (c.faction||'')).toLowerCase();
      if (hay.indexOf(kw) < 0) return false;
    }
    if (filter === 'all') return true;
    if (filter === 'vacant') return !c.officialTitle;
    return (c._pickerTags || []).indexOf(filter) >= 0;
  });

  var cnt = document.getElementById('off-picker-count');
  if (cnt) cnt.textContent = '\u7B5B\u9009\u51FA ' + list.length + ' / ' + _OFF_PICKER.cands.length + ' \u4EBA';

  if (list.length === 0) {
    var _totalCands = (_OFF_PICKER && _OFF_PICKER.cands) ? _OFF_PICKER.cands.length : 0;
    if (_totalCands === 0) {
      // 候选池全空——完全无可任用之人·提供征召入口
      root.innerHTML = ''
        + '<div style="text-align:center;padding:2.4rem 1rem;">'
        +   '<div style="font-size:1.6rem;color:var(--ink-400);margin-bottom:0.3rem;">\u5C3D</div>'
        +   '<div style="font-size:0.86rem;color:var(--ink-300);letter-spacing:0.15em;margin-bottom:0.2rem;">\u65E0\u53EF\u4EFB\u7528\u4E4B\u4EBA</div>'
        +   '<div style="font-size:0.72rem;color:var(--ink-400);line-height:1.7;margin-bottom:1rem;max-width:360px;margin-left:auto;margin-right:auto;">'
        +     '府库人才方今乏给，得力忠诚之士难迅就附。<br>可下诏征召新人，受命之后再行授职。'
        +   '</div>'
        +   '<button onclick="_offRecruitNewForPost()" class="bt" style="padding:8px 20px;background:linear-gradient(180deg,rgba(184,154,83,0.25),rgba(184,154,83,0.1));border:1px solid var(--gold-400);color:var(--gold-300);font-size:0.82rem;letter-spacing:0.15em;border-radius:var(--radius-sm);cursor:pointer;">\u2767 下诏征召 \u2767</button>'
        +   '<div style="font-size:0.7rem;color:var(--ink-400);margin-top:0.6rem;">AI \u5C06\u6839\u636E\u6B64\u804C\u9700\u6C42\u751F\u6210\u5019\u9009\u4EBA\u7269</div>'
        + '</div>';
    } else {
      // 筛选后空·但池非空——提示调整过滤
      root.innerHTML = ''
        + '<div style="text-align:center;color:var(--ink-300);padding:3rem 1rem;font-size:0.82rem;">'
        +   '\u65E0\u5339\u914D\u7ED3\u679C<br>'
        +   '<span style="font-size:0.72rem;color:var(--ink-400);">\u5171 ' + _totalCands + ' \u4EBA\u53EF\u9009\u00B7\u8BF7\u8C03\u6574\u641C\u7D22\u6216\u8FC7\u6EE4</span>'
        + '</div>';
    }
    return;
  }

  var h = '';
  var top = list.slice(0, 50); // 最多50条·防止性能问题
  top.forEach(function(c) {
    h += _offPickerRowHtml(c);
  });
  if (list.length > 50) {
    h += '<div style="text-align:center;color:var(--ink-300);padding:0.5rem;font-size:0.72rem;">\u2026\u8FD8\u6709 ' + (list.length - 50) + ' \u4EBA\u00B7\u8BF7\u7F29\u5C0F\u641C\u7D22\u8303\u56F4</div>';
  }
  root.innerHTML = h;
}

function _offPickerRowHtml(c) {
  var f1 = (typeof _fmtNum1 === 'function') ? _fmtNum1 : function(v){ return v; };
  var loyClr = (c.loyalty||50) >= 70 ? 'var(--celadon-400)' : (c.loyalty||50) < 40 ? 'var(--vermillion-400)' : 'var(--gold-400)';
  var match = c._pickerMatch || 0;
  var matchClr = match >= 80 ? 'var(--celadon-400)' : match >= 60 ? 'var(--gold-400)' : match >= 40 ? 'var(--amber-400,#c9a045)' : 'var(--vermillion-400)';
  var matchLbl = match >= 80 ? '\u5353\u7EDD' : match >= 60 ? '\u80DC\u4EFB' : match >= 40 ? '\u52C9\u5F3A' : '\u4E0D\u80DC';
  var nameSafe = escHtml(c.name).replace(/'/g,"\\'");
  var deptSafe = escHtml(_OFF_PICKER.deptName||'').replace(/'/g,"\\'");
  var posSafe = escHtml(_OFF_PICKER.posName||'').replace(/'/g,"\\'");
  var oldSafe = escHtml(_OFF_PICKER.currentHolder||'').replace(/'/g,"\\'");

  // 冠亚季徽标
  var medal = '';
  var medalBg = '';
  var recommendRibbon = '';
  if (c._pickerRank === 1) {
    medal = '<span style="display:inline-block;width:22px;height:22px;line-height:22px;text-align:center;background:linear-gradient(135deg,#c9a045,#d4b45a);color:#1a1510;font-size:12px;font-weight:700;border-radius:50%;box-shadow:0 0 8px rgba(201,168,95,0.5);margin-right:6px;">\u51A0</span>';
    medalBg = 'linear-gradient(to right,rgba(201,168,95,0.08),transparent 60%)';
    recommendRibbon = '<span class="off-pk-recommend-ribbon">\u9996 \u8350</span>';
  }
  else if (c._pickerRank === 2) { medal = '<span style="display:inline-block;width:20px;height:20px;line-height:20px;text-align:center;background:linear-gradient(135deg,#8c8c8c,#b0b0b0);color:#1a1510;font-size:11px;font-weight:700;border-radius:50%;margin-right:6px;">\u4E9A</span>'; medalBg = 'linear-gradient(to right,rgba(160,160,160,0.06),transparent 60%)'; }
  else if (c._pickerRank === 3) { medal = '<span style="display:inline-block;width:20px;height:20px;line-height:20px;text-align:center;background:linear-gradient(135deg,#8b5a2b,#a67440);color:#1a1510;font-size:11px;font-weight:700;border-radius:50%;margin-right:6px;">\u5B63</span>'; medalBg = 'linear-gradient(to right,rgba(139,90,43,0.05),transparent 60%)'; }

  // 四象雷达·智政军忠 → 上右下左·范围 0-100 映射到 radius 0-28（中心 40,40）
  var _rInt = Math.max(0, Math.min(100, c.intelligence||50));
  var _rAdm = Math.max(0, Math.min(100, c.administration||50));
  var _rMil = Math.max(0, Math.min(100, c.military||50));
  var _rLoy = Math.max(0, Math.min(100, c.loyalty||50));
  var _rR = 28; // max radius
  var _radarShape = (match >= 80) ? '' : (match >= 40) ? 'mid' : 'bad';
  // 点：上(智) 右(军) 下(政) 左(忠)
  var _px1 = 40, _py1 = 40 - _rR * (_rInt/100);
  var _px2 = 40 + _rR * (_rMil/100), _py2 = 40;
  var _px3 = 40, _py3 = 40 + _rR * (_rAdm/100);
  var _px4 = 40 - _rR * (_rLoy/100), _py4 = 40;
  var _radarSvg = '<svg class="off-pk-radar" viewBox="0 0 80 80" aria-hidden="true">'
    + '<polygon class="grid" points="40,12 68,40 40,68 12,40"/>'
    + '<polygon class="grid" points="40,22 58,40 40,58 22,40"/>'
    + '<line class="axis" x1="40" y1="12" x2="40" y2="68"/>'
    + '<line class="axis" x1="12" y1="40" x2="68" y2="40"/>'
    + '<polygon class="shape ' + _radarShape + '" points="' + _px1 + ',' + _py1 + ' ' + _px2 + ',' + _py2 + ' ' + _px3 + ',' + _py3 + ' ' + _px4 + ',' + _py4 + '"/>'
    + '<text class="axis-lbl" x="40" y="9" text-anchor="middle">\u667A</text>'
    + '<text class="axis-lbl" x="74" y="44" text-anchor="middle">\u519B</text>'
    + '<text class="axis-lbl" x="40" y="77" text-anchor="middle">\u653F</text>'
    + '<text class="axis-lbl" x="6" y="44" text-anchor="middle">\u5FE0</text>'
    + '</svg>';

  var tags = [];
  if (c.officialTitle) tags.push('<span style="font-size:0.71rem;padding:1px 6px;border-radius:3px;background:rgba(184,154,83,0.12);color:var(--gold-400);">\u73B0\u4EFB ' + escHtml(c.officialTitle) + '</span>');
  else tags.push('<span style="font-size:0.71rem;padding:1px 6px;border-radius:3px;background:rgba(121,175,135,0.12);color:var(--celadon-400);">\u5E03\u8863</span>');
  if (c.location && !_isSameLocation(c.location, GM._capital||'京城')) {
    var _td = c._pickerTravelDays > 0 ? ('\u00B7\u8D74\u4EFB ' + c._pickerTravelDays + ' \u65E5') : '';
    tags.push('<span style="font-size:0.71rem;padding:1px 6px;border-radius:3px;background:rgba(192,64,48,0.1);color:var(--vermillion-400);">\u5728 ' + escHtml(c.location) + _td + '</span>');
  }
  if (c.party && c.party !== '\u65E0\u515A') tags.push('<span style="font-size:0.71rem;padding:1px 6px;border-radius:3px;background:rgba(107,93,79,0.2);color:var(--ink-300);">' + escHtml(c.party) + '</span>');
  if (c.hometown) tags.push('<span style="font-size:0.71rem;color:var(--ink-300);">\u7C4D\uFF1A' + escHtml(c.hometown) + '</span>');
  // 警示标签
  (c._pickerWarnings||[]).forEach(function(w){
    tags.push('<span style="font-size:0.71rem;padding:1px 6px;border-radius:3px;background:rgba(192,64,48,0.18);color:var(--vermillion-400);border:1px solid rgba(192,64,48,0.35);">\u26A0 ' + escHtml(w) + '</span>');
  });

  return ''
    + '<div style="position:relative;padding:10px 12px;margin-bottom:6px;background:' + (medalBg || 'var(--color-elevated)') + ',var(--color-elevated);border:1px solid var(--color-border-subtle);border-radius:6px;cursor:pointer;transition:all 0.12s ease;" '
    +   'onmouseover="this.style.borderColor=\'var(--gold-400)\';this.style.transform=\'translateX(2px)\';" '
    +   'onmouseout="this.style.borderColor=\'var(--color-border-subtle)\';this.style.transform=\'translateX(0)\';" '
    +   'onclick="_offPickerConfirmPre(\'' + nameSafe + '\',\'' + deptSafe + '\',\'' + posSafe + '\',\'' + oldSafe + '\')">'
    +   recommendRibbon
    +   '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.8rem;">'
    +     '<div style="flex:1;min-width:0;">'
    +       '<div style="display:flex;align-items:baseline;gap:0.4rem;margin-bottom:4px;">'
    +         medal
    +         '<span style="font-size:1rem;font-weight:700;color:var(--color-foreground);">' + escHtml(c.name) + '</span>'
    +         (c.title ? '<span style="font-size:0.74rem;color:var(--ink-300);">' + escHtml(c.title) + '</span>' : '')
    +         (c.age ? '<span style="font-size:0.7rem;color:var(--ink-300);">\u00B7' + c.age + '\u5C81</span>' : '')
    +       '</div>'
    +       '<div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:5px;">' + tags.join('') + '</div>'
    +       _offStatsMiniHtml(c, f1)
    +     '</div>'
    +     _radarSvg
    +     '<div style="flex-shrink:0;text-align:center;min-width:72px;">'
    +       '<div style="font-size:1.5rem;font-weight:700;color:' + matchClr + ';line-height:1;">' + match + '<span style="font-size:0.7rem;opacity:0.7;">%</span></div>'
    +       '<div style="margin-top:3px;height:4px;background:rgba(107,93,79,0.15);border-radius:2px;overflow:hidden;">'
    +         '<div style="height:100%;width:' + match + '%;background:' + matchClr + ';transition:width 0.3s;"></div>'
    +       '</div>'
    +       '<div style="font-size:0.7rem;color:' + matchClr + ';letter-spacing:0.1em;margin-top:3px;">' + matchLbl + '</div>'
    +     '</div>'
    +   '</div>'
    + '</div>';
}

// 幂等锁·防止重复点击导致双重任命
var _OFF_APPOINT_LOCKS = {};

// 预检：检测候选人是否已有主官职·若有则弹"辞旧/兼任/取消"三选一
function _offPickerConfirmPre(charName, deptName, posName, oldHolder) {
  // 幂等锁
  var lockKey = charName + '@' + deptName + '|' + posName + '@t' + (GM.turn||0);
  var now = Date.now();
  if (_OFF_APPOINT_LOCKS[lockKey] && (now - _OFF_APPOINT_LOCKS[lockKey]) < 1500) {
    if (typeof toast === 'function') toast('\u521A\u64CD\u4F5C\u8FC7\u00B7\u8BF7\u52FF\u8FDE\u70B9');
    return;
  }
  _OFF_APPOINT_LOCKS[lockKey] = now;

  var newChar = (GM.chars || []).find(function(c){ return c.name === charName; });
  if (!newChar) { _offPickerConfirm(charName, deptName, posName, oldHolder, 'resign'); return; }
  var existingPost = newChar.officialTitle || '';
  // 异部同名不等于同一席，已有主职仍须让玩家选择辞旧或兼任。
  if (!existingPost) {
    _offPickerConfirm(charName, deptName, posName, oldHolder, 'resign');
    return;
  }

  // 弹二次确认 modal
  var bg = document.createElement('div');
  bg.id = 'off-concurrent-modal';
  bg.style.cssText = 'position:fixed;inset:0;z-index:1300;background:rgba(0,0,0,0.78);display:flex;align-items:center;justify-content:center;';
  bg.onclick = function(e){ if (e.target === bg) bg.remove(); };
  var _nameS = escHtml(charName).replace(/'/g,"\\'");
  var _deptS = escHtml(deptName).replace(/'/g,"\\'");
  var _posS = escHtml(posName).replace(/'/g,"\\'");
  var _oldS = escHtml(oldHolder||'').replace(/'/g,"\\'");
  bg.innerHTML = ''
    + '<div style="background:var(--color-surface);border:1px solid var(--amber-400);border-radius:var(--radius-lg);padding:1.2rem 1.4rem;width:min(440px,92vw);">'
    +   '<div style="font-size:0.74rem;color:var(--ink-300);letter-spacing:0.2em;margin-bottom:0.3rem;">\u3014 \u4E00 \u8EAB \u4E24 \u804C \u3015</div>'
    +   '<div style="font-size:0.96rem;font-weight:700;color:var(--color-foreground);margin-bottom:0.3rem;">' + escHtml(charName) + ' \u73B0\u4EFB <span style="color:var(--gold-400);">' + escHtml(existingPost) + '</span></div>'
    +   '<div style="font-size:0.78rem;color:var(--ink-300);line-height:1.7;margin-bottom:0.8rem;">'
    +     '\u65B0\u6388\uFF1A<b style="color:var(--celadon-400);">' + escHtml(deptName) + '\u00B7' + escHtml(posName) + '</b><br>'
    +     '请殿下明断：'
    +   '</div>'
    +   '<div style="display:flex;flex-direction:column;gap:0.4rem;">'
    +     '<button class="bt" style="padding:8px 12px;text-align:left;background:var(--color-elevated);border:1px solid var(--color-border);color:var(--color-foreground);" '
    +         'onclick="this.closest(\'div[style*=fixed]\').remove();_offPickerConfirm(\'' + _nameS + '\',\'' + _deptS + '\',\'' + _posS + '\',\'' + _oldS + '\',\'resign\')">'
    +       '<div style="font-size:0.84rem;font-weight:700;color:var(--gold-400);">\u8F9E\u65E7\u5C31\u65B0</div>'
    +       '<div style="font-size:0.7rem;color:var(--ink-300);margin-top:2px;">免去原职 <b>' + escHtml(existingPost) + '</b>·全力赴任新职</div>'
    +     '</button>'
    +     '<button class="bt" style="padding:8px 12px;text-align:left;background:var(--color-elevated);border:1px solid var(--color-border);color:var(--color-foreground);" '
    +         'onclick="this.closest(\'div[style*=fixed]\').remove();_offPickerConfirm(\'' + _nameS + '\',\'' + _deptS + '\',\'' + _posS + '\',\'' + _oldS + '\',\'concurrent\')">'
    +       '<div style="font-size:0.84rem;font-weight:700;color:var(--celadon-400);">\u517C\u4EFB\u4E24\u804C</div>'
    +       '<div style="font-size:0.7rem;color:var(--ink-300);margin-top:2px;">\u539F\u804C\u4F9D\u65E7\u00B7\u65B0\u804C\u517C\u7BA1\u00B7\u4EE3\u4EF7\uFF1A\u7CBE\u529B\u5206\u6563\u00B7\u6548\u7387\u6253\u6298</div>'
    +     '</button>'
    +     '<button class="bt" style="padding:6px 12px;text-align:center;background:transparent;border:1px solid var(--color-border-subtle);color:var(--ink-300);" '
    +         'onclick="this.closest(\'div[style*=fixed]\').remove();">'
    +       '\u64A4\u56DE\u6210\u547D'
    +     '</button>'
    +   '</div>'
    + '</div>';
  document.body.appendChild(bg);
}

// 撤令只恢复这次任免改动的官衔。期间另有任免时，不用旧快照覆盖新任命。
function _offAppointmentTitles(ch) {
  if (!ch) return null;
  return {officialTitle:ch.officialTitle, officialTitles:ch.officialTitles, title:ch.title, position:ch.position,
    concurrentTitle:ch.concurrentTitle, concurrentTitles:ch.concurrentTitles};
}

function _offUndoAppointmentTitles(ch, before, after) {
  if (!before || !after || JSON.stringify(_offAppointmentTitles(ch)) !== JSON.stringify(after)) return false;
  Object.keys(_offAppointmentTitles(ch)).forEach(function(k){
    if (before[k] === undefined) delete ch[k];
    else ch[k] = before[k];
  });
  return true;
}

// 撤回辞旧调任前，以实任名册和经手人快照确认被腾出的原缺仍未变化。
function _offAppointmentSeatState(pos) {
  var state = TM.OfficeHolderState.read(GM, pos), treasury = pos.publicTreasury || {};
  var named = state.holders.filter(function(h){return h.characterId || h.name;}).map(function(h) {
    return [h.characterId || '', h.name || ''];
  });
  // 同步/读档会重排无名占位、修复旧字段；实任名单、在岗员额和经手人才是冲突依据。
  var head = treasury.currentHeadId || (treasury.currentHead && TM.OfficeHolderState.identity(GM,'',treasury.currentHead).char || {}).id || '';
  return JSON.stringify([state.establishedCount, state.actualCount, named, treasury.currentHead || '', String(head)]);
}

// The ordinary appointment button already put the incumbent in the real
// seat. A native-day referee may verify only one separately promulgated,
// originally empty civil seat, never appoint again or guess an old draft.
var _offCivilDayPickerOrigins=new WeakMap();
function _offDayCivilSeat(g,t,settled) {
  var O=TM.OfficeHolderState,a=t?._appointmentAction,src=TM.Referee?.PublicHistory?.sourceIsUnrestricted;
  if(!O||!src||t?._offTreeAppoint!==true||t.turn!==g.turn||!a||a.dept!=='国子监'||
     !['监丞','司业','学正','学录'].includes(a.position)||!a.departmentId||!a.positionId||a.mode!=='resign'||
     a.oldHolder||a.oldHolderId||!src(t)||!src(a))return null;
  var seat=_offExactPlayerSeat(g,a),ch=O.identity(g,a.characterId,a.character).char,p=seat?.pos;
  if(!p||!ch||ch.name!==a.character||ch.id!==a.characterId||ch.alive===false||ch.dead||ch.isPlayer||
     !src(p)||!src(seat.node)||!src(ch)||ch.officialTitle!==a.claimTitle||_offAppointmentTravel(ch)._travelTo||
     !ch.location||!_isSameLocation(ch.location,g._capital||'京师')||
     !TM.NativeWorld?.officePermission?.(g,p)||!Number.isFinite(ch.loyalty))return null;
  var current=O.read(g,p),named=current.characters,h=named[0]?.row,
    raw=O.rawHoldersByCharacterId?.(p).get(ch.id),mark=p._pendingEdict;
  if(current.establishedCount!==1||named.length!==1||named[0].char!==ch||
     raw?.length!==1||raw[0]!==h||h.generated===false||!Number.isSafeInteger(h._appointmentEpisode)||
     h._appointmentEpisode<=0||h._appointmentEpisode>g._officeAppointmentSequence||h.appointedTurn!==g.turn||
     h.expiresTurn!=null&&h.expiresTurn<=g.turn||
     !Array.isArray(p._history)||p._history.filter(row=>row?.appointmentOrderId===t.id&&
       row.endTurn===g.turn&&row.holder==='(空)'&&row.reason==='玩家诏令改任').length!==1||
     !Array.isArray(ch.careerHistory)||ch.careerHistory.filter(row=>row?.appointmentOrderId===t.id&&row.turn===g.turn).length!==1)
    return null;
  if(settled){
    if(mark||t.status!=='executed'||t._offApplied!==true||t._offPostEffects!==true||
       !Array.isArray(t.outcomes)||t.outcomes.length!==1)return null;
  }else if(t.status!=='pending'||t._offApplied||t._offPostEffects||t.outcomes?.length||!mark||
      mark.prevHolder||mark.prevHolderId||mark.startedAppointmentTrip||mark._snapPrevMainTitle||
      mark._snapResignVacated?.length||mark.trackerId!==t.id||mark.appointmentOrderId!==t.id||
      mark.turn!==g.turn||mark.newHolder!==ch.name||mark.newHolderId!==ch.id||
      mark.departmentId!==a.departmentId||mark.positionId!==a.positionId||
      mark.edictLine!==t.content||mark.seatAfter!==_offAppointmentSeatState(p)||
      ch._loyaltySourceTurn?.['edict-appointment-loyalty']===g.turn)return null;
  return {t,a,p,ch,mark,episode:h._appointmentEpisode};
}
function _offDayCivilAppointmentOrigin(g,e) {
  var R=TM.Referee,actor=R?.Pending?.playerSeat?.(g);
  if(g!==GM||!actor?.ruler||!g._campaignId||!g._timelineId||e?.source!=='polish'||
     e.status!=='promulgated'||!R.PublicHistory?.sourceIsUnrestricted?.(e)||
     e.buildingOrderRefs?.length||e.buildingBindingText||e._chainEffects?.length)return null;
  var tracks=(Array.isArray(g._edictTracker)?g._edictTracker:[]).filter(t=>t?._offTreeAppoint&&t.content===e.text),
    x=tracks.length===1&&_offDayCivilSeat(g,tracks[0],false),made=x&&_offCivilDayPickerOrigins.get(x.t);
  if(!x||!made||made.g!==g||made.p!==P||made.pos!==x.p||made.mark!==x.mark||made.gen!==(window._tmLoadGen||0)||
     made.actor!==actor.a.id||x.ch.factionId!==actor.f.id||g.playerCharacterId!==actor.a.id)return null;
  return {schema:1,paper:e.id,track:x.t.id,actor:actor.a.id,side:actor.f.id,incumbent:x.ch.id,
    dept:x.a.departmentId,position:x.a.positionId,episode:x.episode,turn:g.turn,
    campaign:g._campaignId,timeline:g._timelineId};
}
function _offDayCivilAppointmentSource(g,id,settled) {
  var R=TM.Referee,visible=R.PublicHistory.sourceIsUnrestricted,actor=R.Pending.playerSeat(GM);
  var papers=(Array.isArray(g.edicts)?g.edicts:[]).filter(e=>e?.id===id),e=papers[0],o=e?._nativeDayCivilAppointmentOrigin;
  if(papers.length!==1||!o||o.schema!==1||o.paper!==id||o.turn!==g.turn||e.turn!==o.turn||
     o.campaign!==g._campaignId||o.timeline!==g._timelineId&&
       !(g._parentTimelineId===o.timeline&&g._forkTurn===o.turn)||e.source!=='polish'||e.status!=='promulgated'||
     !actor?.ruler||o.actor!==actor.a.id||o.side!==actor.f.id||g.playerCharacterId!==o.actor||
     !visible(o)||!visible(e)||e.withdrawn||e._withdrawn||e.revoked||e.cancelled)return null;
  var q=(Array.isArray(g.qijuHistory)?g.qijuHistory:[]).filter(n=>n?._edictRef===id),n=q[0];
  if(q.length!==1||!visible(n)||n.turn!==o.turn||n.time!==e.time||n.category!=='诏令'||
     n.content!=='【诏书·颁行天下·第'+e.polishVersion+'次润色·'+e.styleLabel+'】\n'+e.text||
     (g.letters||[]).some(l=>l?._edictId===id))return null;
  var tracks=(Array.isArray(g._edictTracker)?g._edictTracker:[]).filter(t=>t?.id===o.track||t?._offTreeAppoint&&t.content===e.text),
    x=tracks.length===1&&_offDayCivilSeat(g,tracks[0],settled);
  if(!x||x.t.id!==o.track||x.t.content!==e.text||x.ch.id!==o.incumbent||x.ch.factionId!==o.side||
     x.a.departmentId!==o.dept||x.a.positionId!==o.position||x.episode!==o.episode)return null;
  return {...x,e,o,signature:JSON.stringify([e,n,o,x.t.id,x.a,x.episode,x.ch.location,x.ch.officialTitle])};
}
function _offDayCivilAppointmentOffer(g) {
  var due=(Array.isArray(g.edicts)?g.edicts:[]).filter(e=>e?.status==='promulgated'&&e.turn===g.turn);
  var x=g===GM&&due.length===1&&_offDayCivilAppointmentSource(g,due[0].id,false);
  const original=x||g===GM&&due.length===1&&_offSongJourneyCommittedSource(g,due[0].id,false);
  return original?Object.freeze({edict:original.e.id,tracker:original.t.id,appointment:true,binding:original.signature,
    before:original.ch.loyalty,person:original.ch.name,role:original.a.dept+original.a.position,text:original.e.text,
    ...(original.arrivedDay!=null?{arrivedDay:original.arrivedDay,destination:original.o.destination}:{})}):null;
}
function _offSelectDayCivilAppointmentSource(g,offer,settled){
  return offer.arrivedDay!=null?_offSongJourneyCommittedSource(g,offer.edict,settled):
    _offDayCivilAppointmentSource(g,offer.edict,settled);
}
function _offDayCivilAppointmentApply(ctx,offer,receipt) {
  var ref=TM.Referee.Turn.current(ctx),g=ref.g,win=ref.configured?.clockWindow;
  if(!win||ref.configured.dayOffice!==offer||!/^r[1-9]\d{0,9}$/.test(receipt))return null;
  return TM.AIChange?.WriteGuards?.runAtomicMutation?.(function(){
    var current=_offDayCivilAppointmentOffer(g),x=_offSelectDayCivilAppointmentSource(g,offer,false);
    if(!x||JSON.stringify(current)!==JSON.stringify(offer))return {ok:false};
    var actions=extractEdictActions(offer.text,offer.text),a=actions?.appointments?.[0];
    if(!a||a.source!=='office-tree'||a.edictId!==offer.tracker||actions.appointments.length!==1||
       Object.keys(actions).some(k=>k!=='appointments'&&(!Array.isArray(actions[k])||actions[k].length)))return {ok:false};
    var out=applyEdictActions(actions);
    if(!out?.ok||x.ch.loyalty!==Math.min(100,offer.before+3))return {ok:false};
    delete x.p._pendingEdict;
    var after=_offSelectDayCivilAppointmentSource(g,offer,true),r=after?.t.outcomes[0];
    if(!after||after.signature!==offer.binding||r?.status!=='completed'||r.source!=='office-tree'||
       r.edictId!==offer.tracker||r.characterId!==x.ch.id||r.departmentId!==x.a.departmentId||r.positionId!==x.a.positionId)
      return {ok:false};
    var stamp={schema:1,paper:offer.edict,tracker:offer.tracker,receipt,day:win.toDay,before:offer.before,
      after:after.ch.loyalty,outcome:JSON.stringify(r),...(offer.arrivedDay!=null?{arrivedDay:offer.arrivedDay}:{})};
    after.t._nativeDayCivilAppointment=stamp;
    return {ok:true,stamp,fact:offer.arrivedDay!=null?
      offer.person+'第 '+offer.arrivedDay+' 日实到'+offer.destination+'；原'+offer.role+'已按其原批核册，不重任。':
      offer.person+'已由原官制授'+offer.role+'；只核实任原册，不重任或记赴任。'};
  });
}
function _offDayCivilAppointmentRetained(g,offer,proof,saved) {
  var same=world=>{
    var x=_offSelectDayCivilAppointmentSource(world,offer,true);
    return x&&x.signature===offer.binding&&JSON.stringify(x.t._nativeDayCivilAppointment)===JSON.stringify(proof.stamp)&&
      JSON.stringify(x.t.outcomes[0])===proof.stamp.outcome&&x.ch.loyalty===proof.stamp.after;
  };
  return !!(g===GM&&proof?.ok&&same(g)&&(saved===undefined||same(saved)));
}
// This is separate from the original office writer. Historical prose may
// ask about the person only after the real receipt and holder episode agree.
function _offDayOfficeHistorianSource(g,offer,proof,saved){
  if(!_offDayCivilAppointmentRetained(g,offer,proof,saved))return null;
  const x=_offSelectDayCivilAppointmentSource(saved??g,offer,true);
  if(!x||x.ch.id!==x.o.incumbent||x.ch.name!==offer.person)return null;
  return {actor:x.ch,name:x.a.character,office:x.p,officeId:x.a.positionId,
    officeName:x.a.position,department:x.a.dept,episode:x.episode,factionId:x.o.side};
}
function _offRetiredDayCivilAppointment(g,e) {
  var o=e?._nativeDayCivilAppointmentOrigin||e?._refereeSongTravelOrigin,
    t=(Array.isArray(g._edictTracker)?g._edictTracker:[]).filter(r=>r?.id===o?.track),
    r=t.length===1&&t[0],s=r?._nativeDayCivilAppointment;
  return !!(o?.schema===1&&o.paper===e.id&&o.campaign===g._campaignId&&s?.schema===1&&s.paper===e.id&&
    (e._nativeDayCivilAppointmentOrigin||s.arrivedDay===o.day+o.days&&r._refereeSongTravelArrival?.day===s.arrivedDay)&&
    s.tracker===o.track&&r.content===e.text&&r.status==='executed'&&r._offApplied===true&&r._offPostEffects===true&&
    r.outcomes?.length===1&&JSON.stringify(r.outcomes[0])===s.outcome);
}

// The original Song court's external civil appointment is not an on-site
// appointment. Keep its official real trip and its original submission apart.
const _offSongJourneyClicks=new WeakMap();
function _offSongJourneySeat(g,t){
  const a=t?._appointmentAction,O=TM.OfficeHolderState,visibility=TM.Referee?.PublicHistory?.sourceIsUnrestricted;
  if(!O||!visibility||t?._offTreeAppoint!==true||!a||a.mode!=='resign'||a.oldHolder||a.oldHolderId||
     g.sid!=='sc-jianyan1-1127-shaosong'||a.characterId!=='char_jianyan1_22'||a.character!=='吕好问'||
     a.departmentId!=='off_ssmqq1w3s14p'||a.position!=='礼部尚书'||!a.positionId||!visibility(t)||!visibility(a))return null;
  const seat=_offExactPlayerSeat(g,a),p=seat?.pos,ch=O.identity(g,a.characterId,a.character).char;
  if(!p||!ch||ch.name!==a.character||ch.id!==a.characterId||ch.factionId!=='fac_song'||!TM.PoliticalActions.live(ch)||
     ch.officialTitle!==a.claimTitle||![p,seat.node].every(x=>visibility(x))||
     // Official character bios have a legacy text slot 'secret'. An empty
     // string in that one slot is explicitly no secret; other limits still win.
     !visibility(ch.secret===''?{...ch,secret:undefined}:ch)||!TM.NativeWorld?.officePermission?.(g,p))return null;
  const state=O.read(g,p),h=state.characters[0]?.row,raw=O.rawHoldersByCharacterId?.(p).get(ch.id);
  if(state.establishedCount!==1||state.characters.length!==1||state.characters[0].char!==ch||raw?.length!==1||raw[0]!==h||
     h.generated===false||!Number.isSafeInteger(h._appointmentEpisode)||h._appointmentEpisode<=0||
     h._appointmentEpisode>g._officeAppointmentSequence||h.appointedTurn!==t.turn||
     h.expiresTurn!=null&&h.expiresTurn<=g.turn||
     (p._history||[]).filter(x=>x?.appointmentOrderId===t.id&&x.endTurn===t.turn&&x.holder==='(空)').length!==1||
     (ch.careerHistory||[]).filter(x=>x?.appointmentOrderId===t.id&&x.turn===t.turn).length!==1)return null;
  return {a,p,ch,t,episode:h._appointmentEpisode,post:a.dept+'/'+a.position,mark:p._pendingEdict};
}
function _offSongJourneyPending(g,x){
  const m=x.mark,t=x.t;
  return t.status==='pending'&&!t._offApplied&&!t._offPostEffects&&!t.outcomes?.length&&
    m?.startedAppointmentTrip===true&&m.mode==='resign'&&m.trackerId===t.id&&m.appointmentOrderId===t.id&&
    m.turn===t.turn&&m.newHolder===x.ch.name&&m.newHolderId===x.ch.id&&m.departmentId===x.a.departmentId&&
    m.positionId===x.a.positionId&&m.edictLine===t.content&&m.seatAfter===_offAppointmentSeatState(x.p);
}
function _offSongJourneyRoute(g,from,to){
  const loc=window.TMMapLocations,map=g.mapData,at=loc?.placeRegionIds?.(from,g),dest=loc?.placeRegionIds?.(to,g);
  if(at?.length!==1||dest?.length!==1||at[0]!=='ssr-0073'||dest[0]!=='ssr-0007'||g._capital!==to)return null;
  const route=TM.MapRouteDays?.planRoute?.(map,at[0],dest[0],{mode:'land'});
  const lands=new Map((map?.regions||[]).map(r=>[r.id,r])),visible=TM.Referee?.PublicHistory?.sourceIsUnrestricted;
  if(route?.status!=='reachable'||!route.segments?.length||!visible||!route.segments.every(seg=>
    [seg.fromRegionId,seg.toRegionId].every(id=>lands.get(id)?.factionId==='fac_song'&&visible(lands.get(id)))))return null;
  return {from:at[0],to:dest[0],route:route.segments.map(seg=>[seg.fromRegionId,seg.toRegionId,seg.km])};
}
function _offSongJourneyOrigin(g,e){
  const R=TM.Referee,actor=R?.Pending?.playerSeat?.(g);
  if(g!==GM||g.clock?.enabled!==true||g.sid!=='sc-jianyan1-1127-shaosong'||actor?.a.id!=='char_jianyan1_01'||
     !actor.ruler||actor.f.id!=='fac_song'||!g._campaignId||!g._timelineId||GM._endTurnBusy||
     R.Rehearsal?.partition?.()||e?.source!=='polish'||e.status!=='promulgated'||
     !R.PublicHistory.sourceIsUnrestricted(e)||e.buildingBindingText||e.buildingOrderRefs?.length)return null;
  const tracks=(g._edictTracker||[]).filter(t=>t?._offTreeAppoint&&t.content===e.text);
  const x=tracks.length===1&&_offSongJourneySeat(g,tracks[0]),made=x&&_offSongJourneyClicks.get(x.t);
  if(!x||!made||made.g!==g||made.p!==P||made.actor!==actor.a.id||made.gen!==(window._tmLoadGen||0)||
     made.pos!==x.p||made.mark!==x.mark||made.day!==TM.SimTime.now(g)||made.turn!==g.turn||
     !_offSongJourneyPending(g,x)||x.ch._travelElapsedDays||x.ch._travelLeg||
     x.ch._travelFrom!==x.ch.location||x.ch._travelSeatedPost!==x.post||x.ch._travelAssignPost!==x.post)return null;
  const ch=x.ch,route=_offSongJourneyRoute(g,ch._travelFrom,ch._travelTo),days=ch._travelRemainingDays;
  if(!route||!Number.isSafeInteger(days)||days<2||days!==calcLetterDays(ch._travelFrom,ch._travelTo,'normal')||
     made.day+days>=g.clock.lastMonthlyDay+30)return null;
  return {schema:1,paper:e.id,track:x.t.id,actor:actor.a.id,side:actor.f.id,incumbent:ch.id,
    position:x.a.positionId,episode:x.episode,turn:g.turn,campaign:g._campaignId,timeline:g._timelineId,
    day:made.day,days,from:route.from,fromLabel:ch._travelFrom,to:route.to,destination:ch._travelTo,route:JSON.stringify(route.route)};
}
function _offSongJourneySource(g,paper,arrival=false){
  const R=TM.Referee,visible=R.PublicHistory.sourceIsUnrestricted,actor=R.Pending.playerSeat(GM);
  const papers=(g.edicts||[]).filter(e=>e?.id===paper),e=papers[0],o=e?._refereeSongTravelOrigin;
  if(papers.length!==1||o?.schema!==1||o.paper!==paper||o.turn!==e.turn||o.campaign!==g._campaignId||
     g._timelineId!==o.timeline&&window.StateSnapshot?.ownsNativeOriginal?.(g,'song-journey',o,o.turn,GM)!==true||
     e.source!=='polish'||e.status!=='promulgated'||e.withdrawn||e._withdrawn||e.revoked||e.cancelled||
     !visible(o)||!visible(e)||actor?.ruler!==true||actor.a.id!==o.actor||actor.f.id!==o.side||
     g.playerCharacterId!==o.actor||!Number.isSafeInteger(o.day)||!Number.isSafeInteger(o.days)||o.days<2)return null;
  const notes=(g.qijuHistory||[]).filter(n=>n?._edictRef===paper),n=notes[0];
  if(notes.length!==1||!visible(n)||n.turn!==o.turn||n.time!==e.time||n.category!=='诏令'||
     n.content!=='【诏书·颁行天下·第'+e.polishVersion+'次润色·'+e.styleLabel+'】\n'+e.text)return null;
  const tracks=(g._edictTracker||[]).filter(t=>t?.id===o.track||t?._offTreeAppoint&&t.content===e.text);
  const x=tracks.length===1&&_offSongJourneySeat(g,tracks[0]);
  if(!x||x.t.id!==o.track||x.t.content!==e.text||x.ch.id!==o.incumbent||x.a.positionId!==o.position||
     x.episode!==o.episode||!arrival&&!_offSongJourneyPending(g,x))return null;
  return {...x,e,o,n};
}
function _offCaptureSongJourneyTick(g,day){
  if(g!==GM||g.sid!=='sc-jianyan1-1127-shaosong'||g.clock?.enabled!==true||
     g._loadHydrationPending||window._tmActiveLoadTransaction||window.__newui?.game?.perspective?.()?.previewing===true||
     !Number.isSafeInteger(day)||day!==TM.SimTime.now(g))return null;
  const due=(g.edicts||[]).filter(e=>e?._refereeSongTravelOrigin?.day+e?._refereeSongTravelOrigin?.days===day);
  const x=due.length===1&&_offSongJourneySource(g,due[0].id),ch=x?.ch,o=x?.o;
  if(!ch||x.t._refereeSongTravelArrival||ch._travelPaused||ch._localTravelRef||ch._travelRemainingDays!==1||
     ch._travelStartTurn!==o.turn||ch._travelFrom!==o.fromLabel||ch._travelTo!==o.destination||ch._travelAssignPost!==x.post||
     ch._travelSeatedPost!==x.post||ch._travelElapsedDays!==o.days-1||ch._travelExpectedDays!==o.days||
     ch._travelLeg?.doneDays!==o.days-1||ch._travelLeg.sig!==o.from+'|'+o.to+'|'+o.turn)return null;
  const leg=_offSongJourneyRoute(g,ch._travelFrom,ch._travelTo);
  if(!leg||leg.from!==o.from||leg.to!==o.to||JSON.stringify(leg.route)!==o.route||
     ch.mapRegionId!==leg.route.at(-1)[0])return null;
  const gen=window._tmLoadGen||0,before=new Set(g._turnReport||[]),beforeNotes=new Set(g.qijuHistory||[]);
   const wanted='【入境】'+ch.name+' 自'+o.fromLabel+' 抵 '+o.destination+'，即日就任 '+x.post.replace('/',' ')+'。';
  return ()=>{
    const after=_offSongJourneySource(g,o.paper);
    if(g!==GM||(window._tmLoadGen||0)!==gen||TM.SimTime.now(g)!==day||after?.ch!==ch||after.t!==x.t||
       ch._travelTo||ch._travelLeg||ch.mapRegionId!==o.to||ch.regionId!==o.to)return;
    const rows=(g._turnReport||[]).filter(row=>!before.has(row)&&row?.type==='travel_arrived'&&
      row.char===ch.name&&row.to===o.destination&&row.assignPost===x.post&&row.turn===g.turn);
    const notes=(g.qijuHistory||[]).filter(q=>!beforeNotes.has(q)&&q?.turn===g.turn&&q.content===wanted);
    if(rows.length!==1||notes.length!==1||!TM.Referee.PublicHistory.sourceIsUnrestricted(notes[0]))return;
    x.t._refereeSongTravelArrival={schema:1,paper:o.paper,track:o.track,episode:o.episode,day,turn:g.turn,
      incumbent:o.incumbent,position:o.position,destination:o.destination,to:o.to,
      qiju:JSON.stringify([notes[0].turn,notes[0].date,notes[0].content])};
  };
}
function _offSongJourneyEvidence(g,paper){
  const x=_offSongJourneySource(g,paper,true),stamp=x?.t._refereeSongTravelArrival;
  if(!x||stamp?.schema!==1||stamp.paper!==paper||stamp.track!==x.t.id||stamp.position!==x.a.positionId||
     stamp.incumbent!==x.ch.id||stamp.episode!==x.episode||stamp.turn!==x.o.turn||stamp.day!==x.o.day+x.o.days||
     stamp.day>TM.SimTime.now(g)||stamp.to!==x.o.to||stamp.destination!==x.o.destination)return null;
  const related=(g._edictTracker||[]).filter(t=>t?._refereeSongTravelArrival?.incumbent===stamp.incumbent&&
    t._refereeSongTravelArrival.position===stamp.position);
  if(related.length!==1||related[0]!==x.t)return null;
  const text='【入境】'+x.ch.name+' 自'+x.o.fromLabel+' 抵 '+x.o.destination+'，即日就任 '+x.post.replace('/',' ')+'。';
  const notes=(g.qijuHistory||[]).filter(q=>q?.turn===stamp.turn&&q.content===text);
  if(notes.length!==1||!TM.Referee.PublicHistory.sourceIsUnrestricted(notes[0])||
     JSON.stringify([notes[0].turn,notes[0].date,notes[0].content])!==stamp.qiju)return null;
  return {x,stamp,notice:notes[0]};
}
function _offSongJourneyCommittedSource(g,paper,settled){
  const proved=_offSongJourneyEvidence(g,paper),x=proved?.x,b=proved?.stamp;
  if(!x||g.turn!==x.t.turn||x.ch.mapRegionId!==b.to||x.ch.regionId!==b.to||
     x.ch._travelTo||!Number.isFinite(x.ch.loyalty)||
     (g.letters||[]).some(l=>l?._edictId===paper))return null;
  if(settled){
    if(x.mark||x.t.status!=='executed'||x.t._offApplied!==true||x.t._offPostEffects!==true||x.t.outcomes?.length!==1)return null;
  }else if(!_offSongJourneyPending(g,x)||x.ch._loyaltySourceTurn?.['edict-appointment-loyalty']===g.turn)return null;
  return {...x,arrivedDay:b.day,signature:JSON.stringify([x.e,x.n,x.o,x.a,x.episode,x.ch.location,b,proved.notice])};
}
function _offReadSongJourneyArrival(g,pos,character){
  if(g!==GM||!character?.id||window.__newui?.game?.perspective?.()?.previewing!==false||
     TM.Referee?.Rehearsal?.partition?.()||g._loadHydrationPending||window._tmActiveLoadTransaction||
     TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.())return null;
  const rows=(g._edictTracker||[]).filter(t=>t?._refereeSongTravelArrival?.incumbent===character.id&&
    t._refereeSongTravelArrival.position===pos.id),stamp=rows[0]?._refereeSongTravelArrival;
  const proof=rows.length===1&&_offSongJourneyEvidence(g,stamp.paper);
  return proof&&proof.x.ch===character&&proof.x.p===pos?{day:stamp.day,destination:stamp.destination}:null;
}

// Historical proof re-reads the authored paper and signed register, not
// whoever fills the seat today. It cannot be used to submit or reappoint.
function _offCivilAppointmentAnnalBasis(g,mark,archived=false){
  const R=TM.Referee,source=R.PublicHistory.sourceIsUnrestricted,seat=R.Pending.playerSeat(GM);
  const one=(items,t)=>{const found=(Array.isArray(items)?items:[]).filter(t);return found.length===1?found[0]:null;};
  const arrived=mark?.kind==='arrived-civil-appointment';
  const e=one(g.edicts,x=>x?.id===mark?.edict),o=arrived?e?._refereeSongTravelOrigin:e?._nativeDayCivilAppointmentOrigin;
  const t=one(g._edictTracker,x=>x?.id===mark?.tracker||x?._offTreeAppoint&&x.content===e?.text);
  const a=t?._appointmentAction,s=t?._nativeDayCivilAppointment,out=t?.outcomes?.[0];
  const rec=one(g.qijuHistory,q=>q?._edictRef===e?.id);
  if(!seat?.ruler||!mark||!o||o.schema!==1||!a||!t||!s||!out||!rec||
     ![mark,e,o,t,a,s,out,rec].every(x=>source(x))||
     g.playerCharacterId!==seat.a.id||seat.a.id!==mark.actor||seat.f.id!==mark.side||mark.sid!==g.sid||
     mark.campaign!==g._campaignId||o.campaign!==mark.campaign||o.actor!==mark.actor||o.side!==mark.side||
     o.timeline!==mark.originalTimeline||o.track!==mark.tracker||t.id!==mark.tracker||
     o.paper!==mark.edict||e.source!=='polish'||!['promulgated','draft'].includes(e.status)||
     e.withdrawn||e._withdrawn||e.revoked||e.cancelled||o.turn!==mark.turn||
     t.turn!==mark.turn||e.turn!==mark.turn||rec.turn!==mark.turn||rec.time!==e.time||rec.category!=='诏令'||
     rec.content!=='【诏书·颁行天下·第'+e.polishVersion+'次润色·'+e.styleLabel+'】\n'+e.text||
     (g.letters||[]).some(l=>l?._edictId===e.id)||!_offRetiredDayCivilAppointment(g,e)||
     !['civil-appointment','arrived-civil-appointment'].includes(mark.kind)||
     o.incumbent!==a.characterId||o.position!==a.positionId||mark.episode!==o.episode||mark.position!==a.positionId||
     ((mark.incumbent!==undefined||mark.name!==undefined)&&
       (mark.incumbent!==o.incumbent||!mark.incumbent||mark.name!==a.character||!mark.name))||
     a.mode!=='resign'||a.oldHolder||a.oldHolderId||s.day!==mark.day||s.receipt!==mark.receipt||
     !/^r[1-9]\d{0,9}$/.test(mark.receipt)||out?.status!=='completed'||out.source!=='office-tree'||
     out.edictId!==t.id||out.characterId!==o.incumbent||out.departmentId!==a.departmentId||out.positionId!==a.positionId)
    return null;
  const place=_offExactPlayerSeat(g,a),pos=place?.pos,ch=one(g.chars,x=>x?.id===a.characterId);
  // A sealed, named historical appointment carries its original side.
  // Current affiliation still matters when staging or retaining a new one.
  const datedIncumbent=archived&&mark.incumbent===o.incumbent&&mark.name===a.character&&!!mark.name;
  if(!pos||!ch||ch.name!==a.character||(!datedIncumbent&&ch.factionId!==mark.side)||!source(pos)||!source(place.node)||
     !source(ch.secret===''?{...ch,secret:undefined}:ch)||!TM.NativeWorld?.officePermission?.(g,pos))return null;
  const oldSeat=one(pos._history,q=>q?.appointmentOrderId===t.id);
  const writing=one(ch.careerHistory,q=>q?.appointmentOrderId===t.id);
  if(!source(oldSeat)||!source(writing)||oldSeat.endTurn!==mark.turn||oldSeat.holder!=='(空)'||
     oldSeat.reason!=='玩家诏令改任'||writing.turn!==mark.turn||writing.event!=='奉诏就任 '+a.dept+a.position)return null;
  if(arrived){
    const z=t._refereeSongTravelArrival;
    if(!source(z)||z.schema!==1||z.paper!==e.id||z.track!==t.id||z.turn!==mark.turn||z.episode!==mark.episode||
       z.incumbent!==o.incumbent||z.position!==a.positionId||z.to!==o.to||z.destination!==o.destination||
       z.day!==o.day+o.days||z.day!==s.arrivedDay||z.day!==mark.arrivedDay||z.day>mark.day)return null;
    const note='【入境】'+ch.name+' 自'+o.fromLabel+' 抵 '+o.destination+'，即日就任 '+a.dept+' '+a.position+'。';
    const arrival=one(g.qijuHistory,q=>q?.turn===z.turn&&q.content===note);
    if(!source(arrival)||JSON.stringify([arrival.turn,arrival.date,arrival.content])!==z.qiju)return null;
  }else if(o.dept!==a.departmentId||mark.arrivedDay!==null||s.arrivedDay!==undefined)return null;
  return {text:arrived?ch.name+'第 '+mark.arrivedDay+' 日实到'+o.destination+'；原'+a.position+
     '于第 '+mark.day+' 日核册，未另授。':
     ch.name+'原'+a.dept+'·'+a.position+'于第 '+mark.day+' 日核册；不是赴任记录，未另授。'};
}

function _offRemoveAppointmentRecord(rows, opId, turn, event) {
  if (!Array.isArray(rows)) return;
  var hit = -1;
  rows.forEach(function(row, i) {
    if (row && (opId && row.appointmentOrderId === opId ||
        !opId && !row.appointmentOrderId && row.turn === turn && row.event === event)) {
      hit = hit === -1 ? i : -2;
    }
  });
  if (hit >= 0) rows.splice(hit, 1);
}

// Same set as the travel maintainer clears; leave other character state untouched.
var _OFF_APPOINTMENT_TRAVEL_KEYS = ['_travelTo','_travelFrom','_travelStartTurn','_travelRemainingDays',
  '_travelArrival','_travelReason','_travelAssignPost','_travelSeatedPost','_travelAssignConcurrent',
  '_travelElapsedDays','_travelExpectedDays','_travelLeg'];

function _offAppointmentTravel(ch) {
  var trip = {};
  _OFF_APPOINTMENT_TRAVEL_KEYS.forEach(function(k){
    if (ch[k] !== undefined) trip[k] = ch[k] && typeof ch[k] === 'object' ? JSON.parse(JSON.stringify(ch[k])) : ch[k];
  });
  return trip;
}

function _offRestoreAppointmentTravel(ch, trip) {
  _OFF_APPOINTMENT_TRAVEL_KEYS.forEach(function(k){
    if (trip && Object.prototype.hasOwnProperty.call(trip,k)) ch[k] = trip[k];
    else delete ch[k];
  });
}

function _offPickerConfirm(charName, deptName, posName, oldHolder, mode) {
  // mode: 'resign'(默认·辞旧就新) | 'concurrent'(兼任)
  mode = mode || 'resign';
  // ═══ 三位一体·即时生效·回合内可撤销 ═══
  // 1. 直接改 officeTree holder（UI 立即刷新）
  // 2. 同步更新 char.officialTitle + careerHistory + 官职公库 currentHead
  // 3. 自动 append 到 edict-pol textarea（交 AI 本回合推演·会引发叙事+后续影响）
  // 4. 同时记入 edictSuggestions 供参考
  // 5. 往位置对象写 _pendingEdict 快照·供回合内撤销使用
  var _selected = typeof _OFF_PICKER !== 'undefined' && _OFF_PICKER && _OFF_PICKER.deptName === deptName &&
    _OFF_PICKER.posName === posName && _OFF_PICKER.pos;
  var _targetHit = _offExactPlayerSeat(GM, {dept:deptName,position:posName,positionId:_selected && _selected.id});
  var _targetPos = _targetHit && _targetHit.pos;
  var _candidates = (GM.chars || []).filter(function(c){ return c && c.name === charName; });
  var newChar = _candidates.length === 1 ? _candidates[0] : null;
  if (!_targetPos || !newChar || newChar.alive === false || newChar.dead || newChar.isPlayer ||
      _offResolveCharacterIdentity(newChar.id).char !== newChar || !_offCheckAppointment(_targetPos, newChar).ok) {
    if (typeof toast === 'function') toast('任命失败·请核对任职权限、在世人选和官职是否唯一有效');
    return;
  }
  _offMigratePosition(_targetPos);
  var _claimTitle = _targetHit.title;
  if (mode === 'concurrent' && !newChar.officialTitle) mode = 'resign';
  var _holders = _offAllHolderEntries(_targetPos);
  if ((oldHolder && oldHolder !== _targetPos.holder) || _holders.some(function(h){return String(h.characterId) === String(newChar.id);})) {
    if (typeof toast === 'function') toast('人选或原任已有变化，请刷新官制后再选');
    return;
  }
  oldHolder = _targetPos.holder || '';
  var oldChar = _holders.length ? _offResolveCharacterIdentity(_holders[0].characterId || oldHolder).char : null;
  if (oldHolder && !oldChar) {
    if (typeof toast === 'function') toast('原任身份待核，未变更任职');
    return;
  }

  // 兼任模式·先记录 newChar 原有主职·供 _pendingEdict 快照
  var _newTitles = _offAppointmentTitles(newChar), _oldTitles = _offAppointmentTitles(oldChar);
  var _nativeCivilSamePlace=!!(newChar.location&&_isSameLocation(newChar.location,GM._capital||'京师'));
  var _snapPrevMainTitle = '';
  if (newChar) _snapPrevMainTitle = newChar.officialTitle || '';
  // 辞旧模式·若 newChar 已有主职且不是此职·级联清其原 holder 登记
  // 并存快照·供撤销时把原职还给他
  var _snapResignVacated = [], _vacatedPositions = [];
  if (mode === 'resign' && newChar && newChar.officialTitle) {
    _offWalkOfficeTree(GM.officeTree || [], function(n) {
      (n.positions || []).forEach(function(p) {
        if (!p || p === _targetPos || n._offDynamic || p._offDynamicPos) return;
        var named = TM.OfficeHolderState.read(GM, p).holders.filter(function(h){return h.characterId || h.name;});
        var holderIndex = named.findIndex(function(h){return h.char === newChar;});
        if (holderIndex < 0) return;
        _vacatedPositions.push(p);
        _snapResignVacated.push({
          dept:n.name, departmentId:n.id || '', pos:p.name, positionId:p.id || '',
          holder:charName, holderId:newChar.id, holderIndex:holderIndex, holderSinceTurn:p.holderSinceTurn || 0,
          pubHead:p.publicTreasury && p.publicTreasury.currentHead,
          pubHeadId:p.publicTreasury && p.publicTreasury.currentHeadId
        });
      });
    });
    if (typeof TM !== 'undefined' && TM.NativeWorld && TM.NativeWorld.enabled(GM) &&
        TM.OfficeHolderState.assignments(GM, newChar).some(function(a) {
          return !a.delegated && !TM.NativeWorld.officePermission(GM, a.pos);
        })) {
      if (typeof toast === 'function') toast('无权卸去原职，未变更任职');
      return;
    }
  }

  // Step 1: 统一任免口成功后才记录。先检过新职的权限与合同，再卸旧职。
  var _posRef = _targetPos;
  var _snapPrevPubHeadId = _posRef.publicTreasury && _posRef.publicTreasury.currentHeadId;
  var _snapPrevPubHead = (_posRef.publicTreasury && _posRef.publicTreasury.currentHead) || undefined;
  var _result = _offSeatPersonInPosition(_targetPos, newChar, {replace:true});
  if (!_result.ok) {
    if (typeof toast === 'function') toast('任命未生效，请核对官职与人选');
    return;
  }
  if (mode === 'resign' && newChar.officialTitle) _offVacateByCharId(newChar.id, 'resign-for-new', null, {keepPosition:_targetPos});
  _snapResignVacated.forEach(function(rv, i){ rv.after = _offAppointmentSeatState(_vacatedPositions[i]); });
  var _operationId = 'appoint_' + Date.now() + '_' + charName;
  var _pendingOperationIds = new Set();
  _offWalkOfficeTree(GM.officeTree || [], function(n) {
    (n.positions || []).forEach(function(p) {
      if (p && p._pendingEdict && p._pendingEdict.appointmentOrderId) _pendingOperationIds.add(p._pendingEdict.appointmentOrderId);
    });
  });
  while (_pendingOperationIds.has(_operationId) || (GM._edictTracker || []).some(function(t){return t && t.id === _operationId;})) _operationId += '_';
  var _oldDisplaced = oldChar && oldChar._displaced;
  var _travelBefore = newChar._travelTo && mode !== 'concurrent' ? _offAppointmentTravel(newChar) : null;
  var _startedAppointmentTrip = false;
  if (!_posRef._history) _posRef._history = [];
  _posRef._history.push({ holder: oldHolder || '(空)', endTurn: GM.turn, reason: '玩家诏令改任', appointmentOrderId:_operationId });

  // Step 2: 更新 char 字段
  if (newChar) {
    if (mode === 'concurrent' && _snapPrevMainTitle && _snapPrevMainTitle !== _claimTitle) {
      // 兼任·原主职保留·新职入 concurrentTitles
      _offAddCharOfficeTitle(newChar, _claimTitle, { concurrent: true });
    } else {
      _offAddCharOfficeTitle(newChar, _claimTitle, { primary: true });
      // 只有确是旧主职的描述字段才同步，防旧衔在兼任时重新变成有效诉求。
      if (_snapPrevMainTitle && newChar.title === _snapPrevMainTitle) newChar.title = _claimTitle;
    }
    if (!newChar.careerHistory) newChar.careerHistory = [];
    newChar.careerHistory.push({ turn: GM.turn, event: (mode==='concurrent' ? '奉诏加兼 ' : '奉诏就任 ') + deptName + posName, appointmentOrderId:_operationId });
    if (!newChar._memorySeeds) newChar._memorySeeds = [];
    newChar._memorySeeds.push({ turn: GM.turn, event: '蒙陛下简拔·授' + deptName + posName + (mode==='concurrent'?'（兼）':''), emotion: '敬感', appointmentOrderId:_operationId });
    // 好感 +5·被委以重任
    if (typeof AffinityMap !== 'undefined' && AffinityMap.add) {
      AffinityMap.add(charName, (P.playerInfo && P.playerInfo.characterName) || '陛下', 5, '被委以重任');
    }
    if (typeof NpcMemorySystem !== 'undefined' && NpcMemorySystem.remember) {
      NpcMemorySystem.remember(charName, '蒙简擢为 ' + deptName + posName, '喜', 7, (P.playerInfo && P.playerInfo.characterName) || '陛下');
    }
  }
  if (oldChar) {
    var _pnVac = (typeof _offVacateCharFromSeat === 'function') && _offVacateCharFromSeat(oldChar, deptName, posName); // robust 按座撤衔治 ghost
    if (_pnVac) { /* 已按座撤衔 */ }
    else if (typeof _offRemoveCharOfficeTitle === 'function') {
      _offRemoveCharOfficeTitle(oldChar, posName);
    } else {
      if (oldChar.officialTitle === posName) { oldChar.officialTitle = ''; oldChar.title = ''; }
      if (oldChar.position === posName) oldChar.position = '';
    }
    oldChar._displaced = { from: posName, by: charName, turn: GM.turn, appointmentOrderId:_operationId };
    if (!oldChar.careerHistory) oldChar.careerHistory = [];
    oldChar.careerHistory.push({ turn: GM.turn, event: '奉诏免 ' + deptName + posName + '·由 ' + charName + ' 代', appointmentOrderId:_operationId });
    if (typeof AffinityMap !== 'undefined' && AffinityMap.add) {
      AffinityMap.add(oldHolder, (P.playerInfo && P.playerInfo.characterName) || '陛下', -10, '被免职');
    }
  }

  // Step 3: append 到 edict-pol textarea·AI 会在本回合推演看到
  var _actionVerb = (mode === 'concurrent') ? '加兼' : '为';
  var edictLine = oldHolder
    ? ('命 ' + charName + ' ' + _actionVerb + ' ' + deptName + posName + '·原任 ' + oldHolder + ' 着免。')
    : (mode === 'concurrent' && _snapPrevMainTitle
        ? ('命 ' + charName + ' 以 ' + _snapPrevMainTitle + ' 加兼 ' + deptName + posName + '。')
        : ('命 ' + charName + ' 为 ' + deptName + posName + '。'));
  var polEl = document.getElementById('edict-pol');
  if (polEl) {
    var cur = (polEl.value || '').trim();
    polEl.value = cur ? (cur + '\n' + edictLine) : edictLine;
  }

  // Step 4: 建议库记录（供参考）
  if (!GM._edictSuggestions) GM._edictSuggestions = [];
  GM._edictSuggestions.push({
    source: '\u5B98\u5236·\u4EFB\u547D\u6309\u94AE', from: '\u94E8\u66F9',
    content: edictLine, turn: GM.turn, used: true
  });

  // Step 4b·【旅程启动】若新任所在地非京师·发起赴任行程+编年+起居注
  // 不改 char.location（保持原处·由 advanceCharTravelByDays 抵达时更新）
  // holder 立即设上（UI 即时反映任命意图）·但显示为 "赴任在途"
  if (newChar && mode !== 'concurrent') {
    var _capitalTravel = GM._capital || '京师';
    // 推断目的地：地方职位如 XX巡抚·XX总兵·XX总督·使用职名中的地名；中央职位用首都
    var _travelDestination = _capitalTravel;
    // 职名优先取地名·"\n" 隔断防贪婪正则跨字段把部名也吞进去(都察院陕西巡抚→误吞"察院陕西"·赴错地·等同不赴任)·职名无地名时自然回退到部名
    var _regionalMatch = (posName + '\n' + deptName).match(/([\u4e00-\u9fa5]{2,4})(?:巡抚|总兵|总督|提督|布政使|按察使|经略|节度|镇守|戍守|宣慰|宣抚|安抚|知府|知州|知县|道员|同知|通判|推官|提刑|学政|提学|盐运|参政|参议|府尹|州牧|刺史|太守|节使|总管|都指挥|副将|参将|游击|守备|千总|把总|卫所)/);
    if (_regionalMatch && _regionalMatch[1]) {
      _travelDestination = _regionalMatch[1];
    }
    if (newChar.location && !_isSameLocation(newChar.location, _travelDestination)) {
      // 即时抵达规则在线(玩家"人事调动即刻瞬间抵达")→ 当回合即抵·复用规范抵达 _arriveCharNow(applier 已全局导出):
      //   内部自带 G.chars/allCharacters 双表镜像同步 + 自动就任 + 仕途 + 编年/起居注/报话筒 + 清走位字段·与多回合抵达同一口径(零漂移)·治"官制任命后长期不赴任"。
      if ((typeof _hasInstantArrivalRule === 'function') && _hasInstantArrivalRule(GM) && typeof _arriveCharNow === 'function') {
        newChar._travelFrom = newChar.location;
        newChar._travelTo = _travelDestination;
        newChar._travelReason = '奉诏赴任 ' + deptName + posName;
        newChar._travelAssignPost = newChar._travelSeatedPost = deptName + '/' + posName;
        _arriveCharNow(GM, newChar, GM._gameDate || (typeof getTSText === 'function' ? getTSText(GM.turn) : ''));
      } else {
      var _trvDays = 20;
      try {
        if (typeof calcLetterDays === 'function') {
          _trvDays = calcLetterDays(newChar.location, _travelDestination, 'normal') || 20;
        }
      } catch(_){}
      var _dpvT = (typeof _getDaysPerTurn === 'function') ? _getDaysPerTurn() : 15;
      var _arrivalTurn = GM.turn + Math.max(1, Math.ceil(_trvDays / _dpvT));
      _offRestoreAppointmentTravel(newChar, null);
      _startedAppointmentTrip = true;
      newChar._travelFrom = newChar.location;
      newChar._travelTo = _travelDestination;
      newChar._travelStartTurn = GM.turn;
      newChar._travelRemainingDays = _trvDays;
      newChar._travelArrival = _arrivalTurn;
      newChar._travelReason = '奉诏赴任 ' + deptName + posName;
      newChar._travelAssignPost = newChar._travelSeatedPost = deptName + '/' + posName;

      // 编年·启程条
      // 编年史走 TM.Chronicle 写口(2026-07-04 收口)·时序 push 归一(原 unshift 混写破序)
      if (typeof TM !== 'undefined' && TM.Chronicle) TM.Chronicle.record({
        turn: GM.turn,
        date: GM._gameDate || (typeof getTSText === 'function' ? getTSText(GM.turn) : ''),
        type: '赴任启程',
        title: charName + ' 赴 ' + _travelDestination,
        content: charName + ' 自' + newChar.location + ' 启程赴' + _travelDestination + '·奉诏就任 ' + deptName + posName + '·预计 ' + _trvDays + ' 日（约 ' + Math.max(1, Math.ceil(_trvDays / _dpvT)) + ' 回合）抵任。',
        category: '人事',
        tags: ['人事', '赴任', '启程', charName]
      });

      // 起居注·启程条
      if (!Array.isArray(GM.qijuHistory)) GM.qijuHistory = [];
      if (typeof TM !== 'undefined' && TM.Qiju) TM.Qiju.recordEntry({
        turn: GM.turn,
        date: GM._gameDate || (typeof getTSText === 'function' ? getTSText(GM.turn) : ''),
        content: '【启程】' + charName + ' 自' + newChar.location + ' 赴 ' + _travelDestination + '·就任 ' + deptName + posName + '·预计 ' + _trvDays + ' 日'
      });

      // 报话筒
      if (typeof addEB === 'function') {
        try { addEB('人事', charName + ' 奉诏赴' + _travelDestination + '·预计 ' + _trvDays + ' 日抵任'); } catch(_){}
      }
      }  // ← 闭合「即时抵达 else(多回合行程)」分支
    }
  }

  // Step 5: edictTracker 记入本回合诏令（确保 AI prompt 能看到）·跨回合去重·防止重复任命累积
  if (!GM._edictTracker) GM._edictTracker = [];
  var _trackerId = null;
  var _dupT = (GM._edictTracker||[]).some(function(t) {
    if (!t || t.content !== edictLine) return false;
    return t.status === 'pending' || t.status === 'executing' || t.status === 'partial' || t.status === 'obstructed' || t.status === 'pending_delivery';
  });
  if (!_dupT) {
    _trackerId = _operationId;
    GM._edictTracker.push({
      id: _trackerId,
      content: edictLine, category: '政令',
      turn: GM.turn, status: 'pending',
      assignee: charName, feedback: '',
      progressPercent: 0,
      _appointmentAction: {
        character:charName, characterId:newChar.id, dept:deptName, departmentId:_targetHit.node.id || '',
        position:posName, positionId:_targetPos.id || '', claimTitle:_claimTitle,
        oldHolder:oldHolder, oldHolderId:oldChar && oldChar.id || '', mode:mode
      },
      _offTreeAppoint: true,  // 官制树 UI 确定性任命·过回合直接权威落地(tm-endturn-apply)·不交 AI 识别(tm-endturn-ai L2568 排除)·2026-07-01
      _chainEffects: []  // 后续回合连带效应记录
    });
  }

  // Step 6: 位置挂 _pendingEdict·供「待下诏书」条展示 + 回合内撤销
  if (_posRef) {
    _posRef._pendingEdict = {
      turn: GM.turn,
      prevHolder: oldHolder || '',
      newHolder: charName,
      deptName: deptName,
      posName: posName,
      edictLine: edictLine,
      trackerId: _trackerId,
      appointmentOrderId: _operationId,
      departmentId: _targetHit.node.id || '', positionId: _targetPos.id || '',
      seatAfter: _offAppointmentSeatState(_targetPos), oldDisplaced: _oldDisplaced,
      startedAppointmentTrip: _startedAppointmentTrip, travelBefore: _travelBefore,
      mode: mode,
      claimTitle: _claimTitle,
      newHolderId: newChar.id, prevHolderId: oldChar && oldChar.id,
      beforeNew: _newTitles, afterNew: _offAppointmentTitles(newChar),
      beforeOld: _oldTitles, afterOld: _offAppointmentTitles(oldChar),
      _snapPrevMainTitle: _snapPrevMainTitle,
      _snapPrevPubHead: _snapPrevPubHead,
      _snapPrevPubHeadId: _snapPrevPubHeadId,
      _snapResignVacated: _snapResignVacated, // 辞旧模式·被清空的原职快照·供撤销复原
      _snapNewCharCareerPushed: !!newChar,
      _snapNewCharSeedPushed: !!newChar,
      _snapOldCharCareerPushed: !!oldChar,
      _snapOldCharDisplacedSet: !!oldChar,
      _snapAppliedAffinity: true,
      ts: Date.now()
    };
    if(_trackerId&&_startedAppointmentTrip&&GM.sid==='sc-jianyan1-1127-shaosong'&&
       newChar.id==='char_jianyan1_22'&&posName==='礼部尚书'){
      const journey=(GM._edictTracker||[]).find(t=>t?.id===_trackerId);
      if(journey)_offSongJourneyClicks.set(journey,{g:GM,p:P,pos:_posRef,mark:_posRef._pendingEdict,
        gen:window._tmLoadGen||0,actor:GM.playerCharacterId,day:TM.SimTime.now(GM),turn:GM.turn});
    }
    if(_trackerId&&_nativeCivilSamePlace&&!oldHolder&&!_snapPrevMainTitle&&mode==='resign'&&deptName==='国子监'){
      var _civilTracker=(GM._edictTracker||[]).find(t=>t?.id===_trackerId);
      if(_civilTracker)_offCivilDayPickerOrigins.set(_civilTracker,{g:GM,p:P,pos:_posRef,mark:_posRef._pendingEdict,
        gen:window._tmLoadGen||0,actor:GM.playerCharacterId});
    }
  }

  var _modeLabel = (mode === 'concurrent') ? '兼任' : (oldHolder ? '改换' : '任命');
  toast(_modeLabel + '\u00B7' + (oldHolder ? (oldHolder + '→' + charName) : charName) + (_dupT ? ' 已即时生效（同内容诏令已在跟踪）' : ' 已即时生效并写入本回合诏令'));
  _offClosePicker();
  if (typeof renderOfficeTree === 'function') { try { renderOfficeTree(); } catch(_){} }
  if (typeof renderRenwu === 'function') { try { renderRenwu(); } catch(_){} }
  if (typeof _renderEdictSuggestions === 'function') _renderEdictSuggestions();
}

function _offClosePicker() {
  _OFF_PICKER = null;
  var m = document.getElementById('off-picker-modal');
  if (m) m.remove();
}

// 空候选池·下诏征召新人（调 aiGenerateCompleteCharacter）
function _offRecruitNewForPost() {
  if (!_OFF_PICKER) return;
  var deptName = _OFF_PICKER.deptName || '';
  var posName = _OFF_PICKER.posName || '';
  var pos = _OFF_PICKER.pos || {};
  // 简单的姓名输入 modal
  var bg = document.createElement('div');
  bg.style.cssText = 'position:fixed;inset:0;z-index:1250;background:rgba(0,0,0,0.78);display:flex;align-items:center;justify-content:center;';
  bg.onclick = function(e){ if (e.target === bg) bg.remove(); };
  bg.innerHTML = ''
    + '<div style="background:var(--color-surface);border:1px solid var(--gold-500);border-radius:var(--radius-lg);padding:1.2rem 1.5rem;width:min(420px,92vw);">'
    +   '<div style="font-size:0.76rem;color:var(--ink-300);letter-spacing:0.2em;margin-bottom:0.3rem;">〔 征 召 〕</div>'
    +   '<div style="font-size:0.96rem;font-weight:700;color:var(--gold-400);margin-bottom:0.2rem;">' + escHtml(deptName) + '\u00B7' + escHtml(posName) + '</div>'
    +   (pos.rank ? '<div style="font-size:0.72rem;color:var(--ink-300);margin-bottom:0.6rem;">\u54C1\u7EA7\uFF1A' + escHtml(pos.rank) + '</div>' : '<div style="margin-bottom:0.6rem;"></div>')
    +   '<label style="display:block;font-size:0.72rem;color:var(--ink-300);margin-bottom:0.2rem;">征召之人姓名</label>'
    +   '<input id="recruit-name-input" type="text" placeholder="\u4F8B\uFF1A\u8881\u5D07\u7115\u00B7\u6216\u7559\u7A7A\u8BA9 AI \u81EA\u751F" maxlength="20" '
    +     'style="width:100%;padding:6px 10px;font-size:0.88rem;background:var(--color-elevated);border:1px solid var(--color-border);border-radius:var(--radius-sm);color:var(--color-foreground);margin-bottom:0.3rem;"/>'
    +   '<div style="font-size:0.7rem;color:var(--ink-400);line-height:1.5;margin-bottom:0.8rem;">· 输入历史名臣将 AI 生成史实履历· 留空则 AI 自拟名</div>'
    +   '<div style="display:flex;gap:0.6rem;justify-content:flex-end;">'
    +     '<button class="bt bsm" onclick="this.closest(\'div[style*=fixed]\').remove();">\u53D6\u6D88</button>'
    +     '<button class="bt bsm" style="background:var(--gold-500);color:#1a1510;border-color:var(--gold-500);" onclick="_offRecruitSubmit()">\u4E0B \u8BCF</button>'
    +   '</div>'
    + '</div>';
  document.body.appendChild(bg);
  setTimeout(function(){ var _i = document.getElementById('recruit-name-input'); if (_i) _i.focus(); }, 60);
}

function _offRecruitSubmit() {
  if (!_OFF_PICKER) return;
  var inp = document.getElementById('recruit-name-input');
  var name = (inp && inp.value || '').trim();
  var deptName = _OFF_PICKER.deptName || '';
  var posName = _OFF_PICKER.posName || '';
  var _rmBg = inp && inp.closest('div[style*=fixed]');
  if (_rmBg) _rmBg.remove();

  if (!name) {
    // 让 AI 自拟一个合适人选名·基于职位推
    if (typeof toast === 'function') toast('\u8BF7\u8F93\u5165\u59D3\u540D\u6216\u5148\u5173\u95ED\u518D\u8BD5\u00B7\u672A\u6765\u652F\u6301 AI \u81EA\u62DF');
    return;
  }
  if (typeof edictRecruitCharacter !== 'function') {
    if (typeof toast === 'function') toast('征召模块未加载');
    return;
  }

  if (typeof toast === 'function') toast('正在征召 ' + name + '…AI 生成中');
  var _capName = name;
  Promise.resolve().then(function(){
    return edictRecruitCharacter(_capName, deptName + posName, '因 ' + deptName + posName + ' 缺员乏人·特下诏征召');
  }).then(function(ch){
    if (!ch) {
      if (typeof toast === 'function') toast('征召失败·请重试');
      return;
    }
    // 生成成功·重开 picker（新人已在候选池中）
    if (typeof toast === 'function') toast(_capName + ' \u5E94\u8BCF\u800C\u81F3\u00B7\u8BF7\u9009\u4EFB');
    if (!_OFF_PICKER) return; // 异步等待期玩家已关拣选器·裸取曾TypeError被吞成「征召出错」(2026-07-04 审查定罪)·新人已入池·重开面板可见
    var _path = _OFF_PICKER.pathArr;
    var _dept = _OFF_PICKER.deptName;
    var _pos = _OFF_PICKER.posName;
    var _cur = _OFF_PICKER.currentHolder;
    _offClosePicker();
    setTimeout(function(){ _offOpenPicker(_path, _dept, _pos, _cur); }, 50);
  }).catch(function(err){
    (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(err, '_offRecruitSubmit') : console.error('[_offRecruitSubmit] err:', err);
    if (typeof toast === 'function') toast('征召出错·' + (err && err.message || ''));
  });
}

// 弹劾·生成"请弹劾 X"诏令交 AI 推演判定
function _offImpeach(charName, deptName, posName) {
  if (!charName) return;
  var ch = findCharByName(charName);
  if (!ch) { toast('\u672A\u627E\u5230\u6B64\u4EBA'); return; }
  var loy = ch.loyalty != null ? ch.loyalty : 50;
  var adm = ch.administration || 50;

  // 确认 modal
  var bg = document.createElement('div');
  bg.style.cssText = 'position:fixed;inset:0;z-index:1280;background:rgba(0,0,0,0.78);display:flex;align-items:center;justify-content:center;';
  bg.onclick = function(e){ if (e.target === bg) bg.remove(); };
  var _sN = escHtml(charName).replace(/'/g,"\\'");
  var _sD = escHtml(deptName).replace(/'/g,"\\'");
  var _sP = escHtml(posName).replace(/'/g,"\\'");
  // 预估成功率·简化公式：低忠诚+低政事=易倒；高敌意(faction mismatch)额外加成
  var _playerFac2 = (GM.facs||[]).find(function(f){ return f.isPlayer; });
  var _playerFacN2 = _playerFac2 ? _playerFac2.name : ((P.playerInfo && P.playerInfo.factionName) || '');
  var _isForeign2 = _playerFacN2 && ch.faction && ch.faction !== _playerFacN2;
  var _baseSucc = Math.max(10, Math.min(85, 100 - loy - Math.floor(adm/3)));
  if (_isForeign2) _baseSucc += 15;
  _baseSucc = Math.max(10, Math.min(90, _baseSucc));
  var _succClr = _baseSucc >= 60 ? 'var(--celadon-400)' : _baseSucc >= 35 ? 'var(--gold-400)' : 'var(--vermillion-400)';
  var _succLbl = _baseSucc >= 60 ? '易下' : _baseSucc >= 35 ? '可试' : '难图';

  bg.innerHTML = ''
    + '<div style="background:var(--color-surface);border:1px solid var(--vermillion-400);border-radius:var(--radius-lg);padding:1.2rem 1.4rem;width:min(460px,92vw);">'
    +   '<div style="font-size:0.76rem;color:var(--vermillion-300);letter-spacing:0.2em;margin-bottom:0.3rem;">\u3014 \u5F39 \u52BE \u3015</div>'
    +   '<div style="font-size:1rem;font-weight:700;color:var(--color-foreground);margin-bottom:0.2rem;">\u6B32\u5F39\u52BE <span style="color:var(--vermillion-400);">' + escHtml(charName) + '</span></div>'
    +   '<div style="font-size:0.74rem;color:var(--ink-300);margin-bottom:0.7rem;">' + escHtml(deptName) + '\u00B7' + escHtml(posName) + '</div>'
    +   '<div style="padding:0.6rem 0.8rem;background:rgba(192,64,48,0.06);border-left:3px solid var(--vermillion-400);border-radius:2px;margin-bottom:0.6rem;">'
    +     '<div style="font-size:0.72rem;color:var(--ink-300);line-height:1.7;">'
    +       '\u5FE0\uFF1A<b style="color:' + (loy<40?'var(--vermillion-400)':loy<60?'var(--gold-400)':'var(--celadon-400)') + ';">' + loy + '</b>\u00B7'
    +       '\u653F\uFF1A<b>' + adm + '</b>\u00B7'
    +       (_isForeign2 ? '\u5F02\u5DF1\u6D3E' : '\u540C\u52BF') + '<br>'
    +       '\u9884\u8BA1\u5F39\u52BE\u6210\u7B97\uFF1A<b style="color:' + _succClr + ';font-size:1rem;">' + _baseSucc + '%</b> <span style="color:' + _succClr + ';">(' + _succLbl + ')</span>'
    +     '</div>'
    +   '</div>'
    +   '<div style="font-size:0.7rem;color:var(--ink-300);line-height:1.6;margin-bottom:0.8rem;">'
    +     '\u2022 AI \u5C06\u5728\u672C\u56DE\u5408\u63A8\u6F14\u4E2D\u5224\u5B9A\u5F39\u52BE\u6210\u8D25<br>'
    +     '\u2022 弹劾失败·皇威降·被弹者对陛下生怨<br>'
    +     '\u2022 \u5F39\u52BE\u6210\u529F\u00B7\u7A7A\u51FA\u804C\u4F4D\u5F85\u8865\u4EFB'
    +   '</div>'
    +   '<div style="display:flex;gap:0.6rem;justify-content:flex-end;">'
    +     '<button class="bt bsm" onclick="this.closest(\'div[style*=fixed]\').remove();">\u53D6\u6D88</button>'
    +     '<button class="bt bsm" style="background:var(--vermillion-400);color:#fff;border-color:var(--vermillion-400);" onclick="this.closest(\'div[style*=fixed]\').remove();_offImpeachSubmit(\'' + _sN + '\',\'' + _sD + '\',\'' + _sP + '\',' + _baseSucc + ')">\u4E0A\u5F39\u6587</button>'
    +   '</div>'
    + '</div>';
  document.body.appendChild(bg);
}

function _offImpeachSubmit(charName, deptName, posName, estSucc) {
  var edictLine = '\u5F39\u52BE ' + charName + '\u00B7\u8BF7\u514D ' + deptName + posName + '\u3002';
  var polEl = document.getElementById('edict-pol');
  if (polEl) {
    var cur = (polEl.value || '').trim();
    polEl.value = cur ? (cur + '\n' + edictLine) : edictLine;
  }
  if (!GM._edictTracker) GM._edictTracker = [];
  GM._edictTracker.push({
    id: 'impeach_' + Date.now() + '_' + charName,
    content: edictLine, category: '弹劾',
    turn: GM.turn || 0, status: 'pending',
    assignee: '',
    feedback: '',
    progressPercent: 0,
    _impeach: { target: charName, dept: deptName, pos: posName, estSucc: estSucc }
  });
  if (!GM._edictSuggestions) GM._edictSuggestions = [];
  GM._edictSuggestions.push({ source: '\u5F39\u52BE\u6309\u94AE', from: '\u94E8\u66F9', content: edictLine, turn: GM.turn, used: true });
  toast('\u5F39\u52BE\u6587\u5DF2\u7EB3\u8BCF\u00B7\u672C\u56DE\u5408 AI \u5BA1\u5B9A');
  if (typeof renderOfficeTree === 'function') { try { renderOfficeTree(); } catch(_){} }
  if (typeof _renderEdictSuggestions === 'function') _renderEdictSuggestions();
}

// NPC 势力自动补任·endturn Phase 0-0c 调用
// 扫 officeTree 找 NPC 势力控制的空缺职位·按 (同派系+能力+历史名望) 择候选·自动写 holder
function _npcAutoAppointVacancies() {
  if (!GM.officeTree) return { appointed: [] };
  var playerFac = (GM.facs||[]).find(function(f){ return f.isPlayer; });
  var playerFacName = playerFac ? playerFac.name : ((P.playerInfo && P.playerInfo.factionName) || '');
  var appointed = [];

  // 识别职位归属派系：通过 currentHolder→faction，或 deptName 中的势力特征
  function _inferPosFaction(pos, deptName, parentChain) {
    // 若有 oldHolder 且 faction 明确·取之
    if (Array.isArray(pos.holderHistory) && pos.holderHistory.length > 0) {
      for (var i = pos.holderHistory.length-1; i >= 0; i--) {
        var h = pos.holderHistory[i];
        if (h && h.name) {
          var ch = findCharByName(h.name);
          if (ch && ch.faction) return ch.faction;
        }
      }
    }
    // 依据 deptName/parentChain 从势力领土关键词推
    var haystack = (deptName||'') + '|' + (parentChain||'');
    var facs = GM.facs || [];
    for (var j = 0; j < facs.length; j++) {
      var f = facs[j];
      if (!f || f.isPlayer) continue;
      if (f.name && haystack.indexOf(f.name) >= 0) return f.name;
      // 领土匹配
      if (Array.isArray(f.territory)) {
        for (var k = 0; k < f.territory.length; k++) {
          if (haystack.indexOf(f.territory[k]) >= 0) return f.name;
        }
      }
    }
    return ''; // 无法推·视为中央朝廷（玩家管辖）
  }

  // 候选打分·相似于 _offPickerConfirm 的打分·但简化
  function _scoreCandidate(c, pos, deptName, facName) {
    var s = 0;
    var dutyText = (pos.duties||'') + (pos.desc||'') + deptName + (pos.name||'');
    var isMil = /\u5175|\u519B|\u536B|\u6B66|\u90FD\u7763|\u5C06|\u603B\u5175/.test(dutyText);
    var isAdm = /\u540F|\u94E8|\u8003|\u793C|\u6237|\u5EA6\u652F|\u5DE5|\u5211|\u5FA1\u53F2/.test(dutyText);
    if (isMil) s += (c.military||50) * 1.6 + (c.valor||50) * 0.6;
    else if (isAdm) s += (c.administration||50) * 1.6 + (c.intelligence||50) * 0.6;
    else s += (c.intelligence||50) + (c.administration||50);
    s += (c.loyalty||50) * 0.4;
    // 同派系加成
    if (facName && c.faction === facName) s += 50;
    // 历史人物加成
    if (c.isHistorical) s += 30;
    // 重要性加成
    if (c.importance) s += Math.min(20, c.importance * 0.25);
    // 已有高官减分·避免反复调任同一人
    if (c.officialTitle) s -= 15;
    // 年龄超 70 减分
    if (c.age && c.age >= 70) s -= 8;
    return s;
  }

  (function _scan(nodes, parentChain) {
    (nodes||[]).forEach(function(n) {
      if (!n) return;
      var chain = parentChain ? (parentChain + '·' + n.name) : n.name;
      (n.positions||[]).forEach(function(p) {
        if (!p || p.holder || p.occupancyStatus==='unrecorded') return; // 有任官记录或任官未详均不自动造补员
        if (p._pendingEdict) return; // 玩家本回合诏令跳过
        var facName = _inferPosFaction(p, n.name, chain);
        // 仅补 NPC 派系职位·玩家势力不自动补
        if (!facName || facName === playerFacName) return;
        // 候选池：同派系活人·非玩家
        var cands = (GM.chars||[]).filter(function(c){
          if (!c || c.alive === false || c.isPlayer) return false;
          if (c.faction !== facName) return false;
          return true;
        });
        if (cands.length === 0) return; // 无候选跳过
        cands.forEach(function(c){ c._npcScore = _scoreCandidate(c, p, n.name, facName); });
        cands.sort(function(a,b){ return b._npcScore - a._npcScore; });
        var best = cands[0];
        if (!best || best._npcScore <= 0) return;
        // 就任
        if (typeof _offSeatPersonInPosition === 'function') {
          _offSeatPersonInPosition(p, best.name, { replace: false });
        } else if (typeof _offAppointPerson === 'function') {
          _offAppointPerson(p, best.name);
        } else {
          p.holder = best.name;
        }
        p.holderSinceTurn = GM.turn || 0;
        if (!Array.isArray(p._history)) p._history = [];
        p._history.push({ holder: '(空)', endTurn: GM.turn||0, reason: 'NPC内定补任' });
        if (p.publicTreasury) p.publicTreasury.currentHead = best.name;
        best.officialTitle = p.name;
        best.position = p.name;
        if (!best.careerHistory) best.careerHistory = [];
        best.careerHistory.push({ turn: GM.turn||0, event: facName + '\u5185\u5B9A\u5C31\u4EFB ' + n.name + p.name });
        appointed.push({ faction: facName, charName: best.name, dept: n.name, pos: p.name, rank: p.rank||'', score: best._npcScore });
      });
      if (n.subs) _scan(n.subs, chain);
    });
  })(GM.officeTree, '');

  return { appointed: appointed };
}

// 撤销本回合任命·反向操作 _offPickerConfirm 的所有副作用
function _offUndoAppointment(deptName, posName) {
  var hit = _offExactPlayerSeat(GM, {dept:deptName, position:posName});
  var target = hit && hit.pos;
  if (!target || !target._pendingEdict || target._pendingEdict.turn !== GM.turn) {
    toast('\u8BE5\u804C\u65E0\u53EF\u64A4\u9500\u7684\u8BCF\u4E66'); return;
  }
  var pe = target._pendingEdict;
  var claim = pe.claimTitle || pe.posName;
  var newChar = _offResolveCharacterIdentity(pe.newHolderId || pe.newHolder).char;
  var oldChar = pe.prevHolder && _offResolveCharacterIdentity(pe.prevHolderId || pe.prevHolder).char;
  if (!newChar || !_offAllHolderEntries(target).some(function(h){return String(h.characterId) === String(newChar.id);}) ||
      pe.prevHolder && (!oldChar || oldChar.alive === false || oldChar.dead || !_offCheckAppointment(target, oldChar).ok)) {
    toast('任职已变，无法原样撤回'); return;
  }
  if (pe.seatAfter && (pe.positionId && String(pe.positionId) !== String(target.id || '') ||
      pe.departmentId && String(pe.departmentId) !== String(hit.node.id || '') ||
      pe.seatAfter !== _offAppointmentSeatState(target))) {
    toast('任职或公库经手人已变，无法原样撤回'); return;
  }
  var restores = [], oldSeatChanged = (pe._snapResignVacated || []).some(function(rv) {
    if (!rv.after && !rv.positionId && /^（编制外）/.test(rv.dept || '')) return false;
    var rows = [];
    _offWalkOfficeTree(GM.officeTree || [], function(n) {
      if (n._offDynamic || n.name !== rv.dept || rv.departmentId && String(n.id) !== String(rv.departmentId)) return;
      (n.positions || []).forEach(function(p) {
        if (p && !p._offDynamicPos && p.name === rv.pos && (!rv.positionId || String(p.id) === String(rv.positionId))) rows.push(p);
      });
    });
    var p = rows.length === 1 && rows[0];
    if (!p || p === target || p.enabled === false || p.status === 'abolished' ||
        p.expiresTurn != null && GM.turn >= p.expiresTurn ||
        rv.holderId && String(rv.holderId) !== String(newChar.id) ||
        !_offCheckAppointment(p, newChar).ok) return true;
    var state = TM.OfficeHolderState.read(GM,p);
    // Legacy roster accounting counts a named dismissal placeholder toward actualCount.
    // Restore that same vacancy without expanding the headcount, but never fill an anonymous incumbent.
    var ownPlaceholder = state.holders.some(function(h) {
      return h.row.generated === false && String(h.row.vacatedCharacterId || '') === String(newChar.id) &&
        h.row.vacatedTurn === pe.turn;
    });
    if ((!state.vacancyCount && !ownPlaceholder) ||
        (rv.after ? rv.after !== _offAppointmentSeatState(p) : state.occupied && !ownPlaceholder)) return true;
    restores.push({pos:p, snap:rv});
    return false;
  });
  if (oldSeatChanged) { toast('旧职已补任或编制已变，无法原样撤回'); return; }

  // 所有座位均通过预检后才写账。原缺不得用自动扩编补回旧任。
  if (!_offDismissCharacter(target, newChar).ok) { toast('无权撤回此项任命'); return; }
  if (oldChar) _offAppointCharacter(target, oldChar);
  if (target.publicTreasury) {
    target.publicTreasury.currentHead = pe._snapPrevPubHead;
    target.publicTreasury.currentHeadId = pe._snapPrevPubHeadId || (oldChar && pe._snapPrevPubHead === oldChar.name ? String(oldChar.id) : '');
  }
  _offRemoveAppointmentRecord(target._history, pe.appointmentOrderId, pe.turn, '');
  restores.forEach(function(r) {
    var restored = _offAppointCharacter(r.pos, newChar);
    var rows = r.pos.actualHolders;
    if (restored.holder && Array.isArray(rows) && Number.isInteger(r.snap.holderIndex)) {
      var currentAt = rows.indexOf(restored.holder);
      if (currentAt >= 0) {
        rows.splice(currentAt, 1);
        var named = rows.filter(function(h){return h && h.generated !== false && (h.characterId || h.name);});
        var before = named[r.snap.holderIndex], insertAt = before ? rows.indexOf(before) : rows.length;
        rows.splice(insertAt, 0, restored.holder);
        _offSyncLegacyHolderFields(r.pos);
      }
    }
    if (r.snap.holderSinceTurn) r.pos.holderSinceTurn = r.snap.holderSinceTurn;
    if (r.pos.publicTreasury && r.snap.pubHead !== undefined) {
      r.pos.publicTreasury.currentHead = r.snap.pubHead;
      r.pos.publicTreasury.currentHeadId = r.snap.pubHeadId || (r.snap.pubHead === newChar.name ? String(newChar.id) : '');
    }
  });

  // 2. 回滚 newChar 字段
  if (newChar) {
    if (!_offUndoAppointmentTitles(newChar, pe.beforeNew, pe.afterNew)) {
      var wasMain = newChar.officialTitle === claim;
      _offRemoveCharOfficeTitle(newChar, claim);
      if (wasMain && pe.mode !== 'concurrent' && pe._snapPrevMainTitle) {
        _offAddCharOfficeTitle(newChar, pe._snapPrevMainTitle, {keepConcurrent:true});
      }
    }
    if (pe.mode !== 'concurrent' &&
        (newChar._travelAssignPost === deptName + '/' + pe.posName || newChar._travelAssignPost === pe.posName) &&
        (pe.startedAppointmentTrip === undefined || pe.startedAppointmentTrip && newChar._travelStartTurn === pe.turn &&
          newChar._travelReason === '奉诏赴任 ' + deptName + pe.posName)) {
      _offRestoreAppointmentTravel(newChar, pe.travelBefore);
    }
    if (pe._snapNewCharCareerPushed) _offRemoveAppointmentRecord(newChar.careerHistory, pe.appointmentOrderId,
      pe.turn, (pe.mode === 'concurrent' ? '奉诏加兼 ' : '奉诏就任 ') + deptName + pe.posName);
    if (pe._snapNewCharSeedPushed) _offRemoveAppointmentRecord(newChar._memorySeeds, pe.appointmentOrderId,
      pe.turn, '蒙陛下简拔·授' + deptName + pe.posName + (pe.mode === 'concurrent' ? '（兼）' : ''));
    // 反向 Affinity +5·回正 -5
    if (pe._snapAppliedAffinity && typeof AffinityMap !== 'undefined' && AffinityMap.add) {
      try { AffinityMap.add(pe.newHolder, (P.playerInfo && P.playerInfo.characterName) || '陛下', -5, '诏书撤回'); } catch(_){}
    }
  }

  // 3. 回滚 oldChar 字段（若有改换）
  if (oldChar) {
    if (!_offUndoAppointmentTitles(oldChar, pe.beforeOld, pe.afterOld)) {
      _offAddCharOfficeTitle(oldChar, claim, {concurrent:!!oldChar.officialTitle});
    }
    if (pe._snapOldCharDisplacedSet && oldChar._displaced && (pe.appointmentOrderId
        ? oldChar._displaced.appointmentOrderId === pe.appointmentOrderId
        : oldChar._displaced.turn === pe.turn && oldChar._displaced.from === pe.posName && oldChar._displaced.by === pe.newHolder)) {
      if (pe.oldDisplaced) oldChar._displaced = pe.oldDisplaced;
      else delete oldChar._displaced;
    }
    if (pe._snapOldCharCareerPushed) _offRemoveAppointmentRecord(oldChar.careerHistory, pe.appointmentOrderId,
      pe.turn, '奉诏免 ' + deptName + pe.posName + '·由 ' + pe.newHolder + ' 代');
    if (pe._snapAppliedAffinity && typeof AffinityMap !== 'undefined' && AffinityMap.add) {
      try { AffinityMap.add(pe.prevHolder, (P.playerInfo && P.playerInfo.characterName) || '陛下', 10, '诏书撤回'); } catch(_){}
    }
  }

  // 4. 从 edict-pol textarea 移除这一行
  var polEl = document.getElementById('edict-pol');
  if (polEl && polEl.value && pe.edictLine) {
    var lines = polEl.value.split('\n');
    var idx = lines.lastIndexOf(pe.edictLine);
    if (idx >= 0) {
      lines.splice(idx, 1);
      polEl.value = lines.join('\n');
    }
  }

  // 5. 从 edictSuggestions 移除
  if (Array.isArray(GM._edictSuggestions)) {
    GM._edictSuggestions = GM._edictSuggestions.filter(function(s){ return !(s && s.content === pe.edictLine && s.turn === pe.turn); });
  }

  // 6. 从 edictTracker 移除
  if (pe.trackerId && Array.isArray(GM._edictTracker)) {
    GM._edictTracker = GM._edictTracker.filter(function(t){ return t && t.id !== pe.trackerId; });
  }

  // 7. 清 _pendingEdict
  try { delete target._pendingEdict; } catch(_){}

  toast('\u5DF2\u64A4\u9500\uFF1A' + (pe.prevHolder ? ('\u6062\u590D ' + pe.prevHolder) : ('\u7A7A\u7F3A ' + pe.posName)));
  if (typeof renderOfficeTree === 'function') { try { renderOfficeTree(); } catch(_){} }
  if (typeof renderRenwu === 'function') { try { renderRenwu(); } catch(_){} }
  if (typeof _renderEdictSuggestions === 'function') { try { _renderEdictSuggestions(); } catch(_){} }
}

/** 廷推——高品级职位由多位大臣联名推荐 */
function _offTingTui(pathArr, deptName, posName, pos) {
  // 收集在京有品级的高级官员（从三品以上有资格参与廷推）
  var capital = GM._capital || '京城';
  var _recommenders = [];
  (function _findSenior(nodes) {
    nodes.forEach(function(n) {
      (n.positions||[]).forEach(function(p) {
        if (p.holder) {
          var _rl2 = typeof getRankLevel === 'function' ? getRankLevel(p.rank) : 99;
          if (_rl2 <= 8) { // 从四品以上有资格参与廷推
            var _ch2 = findCharByName(p.holder);
            if (_ch2 && _ch2.alive !== false && (!_ch2.location || _isSameLocation(_ch2.location, capital))) {
              _recommenders.push({ name: p.holder, dept: n.name, pos: p.name, rank: p.rank, ch: _ch2 });
            }
          }
        }
      });
      if (n.subs) _findSenior(n.subs);
    });
  })(GM.officeTree||[]);

  // 每位推荐者根据自己的派系/关系推荐一人
  var _candidates = (GM.chars||[]).filter(function(c) { return c.alive !== false && !c.isPlayer && c.name !== (pos.holder||''); });
  var _recommendations = [];
  _recommenders.forEach(function(r) {
    // 推荐偏好：同派系 > 高能力 > 亲近之人
    var _best = null, _bestScore = -999;
    _candidates.forEach(function(c) {
      var score = (c.intelligence||50) + (c.administration||50);
      if (r.ch.faction && c.faction === r.ch.faction) score += 40; // 同派系加分
      if (r.ch.party && c.party === r.ch.party) score += 25;
      if (typeof AffinityMap !== 'undefined') {
        var _aff = AffinityMap.get(r.name, c.name);
        if (_aff > 0) score += _aff;
      }
      if (score > _bestScore) { _bestScore = score; _best = c; }
    });
    if (_best) _recommendations.push({ recommender: r.name, recommenderDept: r.dept, candidate: _best.name, score: _bestScore });
  });

  // 统计得票
  var _voteMap = {};
  _recommendations.forEach(function(r) {
    if (!_voteMap[r.candidate]) _voteMap[r.candidate] = { votes: 0, from: [] };
    _voteMap[r.candidate].votes++;
    _voteMap[r.candidate].from.push(r.recommender);
  });
  var _sorted = Object.keys(_voteMap).sort(function(a,b) { return _voteMap[b].votes - _voteMap[a].votes; });

  // 弹窗显示廷推结果
  var bg = document.createElement('div');
  bg.style.cssText = 'position:fixed;inset:0;z-index:1100;background:rgba(0,0,0,0.7);display:flex;align-items:center;justify-content:center;';
  var html = '<div style="background:var(--color-surface);border:1px solid var(--gold-500);border-radius:var(--radius-lg);padding:1.2rem 1.5rem;max-width:500px;max-height:80vh;overflow-y:auto;">';
  html += '<div style="font-size:var(--text-md);color:var(--color-primary);margin-bottom:var(--space-2);letter-spacing:0.15em;text-align:center;">\u3014 \u5EF7 \u63A8 \u3015</div>';
  html += '<div style="font-size:var(--text-xs);color:var(--color-foreground-muted);text-align:center;margin-bottom:var(--space-3);">' + escHtml(deptName) + escHtml(posName) + '（' + escHtml(pos.rank||'') + '）——' + _recommenders.length + '\u4F4D\u5927\u81E3\u53C2\u4E0E\u5EF7\u63A8</div>';

  if (_sorted.length === 0) {
    html += '<div style="color:var(--ink-300);text-align:center;padding:1rem;">无合适人选</div>';
  } else {
    _sorted.slice(0, 5).forEach(function(name, idx) {
      var v = _voteMap[name];
      var ch = findCharByName(name);
      var isTop = idx === 0;
      html += '<div style="padding:var(--space-2);margin-bottom:var(--space-1);background:var(--color-elevated);border:1px solid ' + (isTop ? 'var(--gold-500)' : 'var(--color-border-subtle)') + ';border-radius:var(--radius-sm);cursor:pointer;" onclick="_offSelectCandidate(\'' + escHtml(name).replace(/'/g,"\\'") + '\',\'' + escHtml(deptName).replace(/'/g,"\\'") + '\',\'' + escHtml(posName).replace(/'/g,"\\'") + '\');this.closest(\'div[style*=fixed]\').remove();">';
      html += '<div style="display:flex;justify-content:space-between;align-items:center;">';
      html += '<div>';
      html += '<span style="font-size:var(--text-sm);font-weight:var(--weight-bold);' + (isTop ? 'color:var(--gold-400);' : '') + '">' + escHtml(name) + '</span>';
      if (ch && ch.title) html += '<span style="font-size:0.7rem;color:var(--ink-300);margin-left:4px;">' + escHtml(ch.title) + '</span>';
      html += '<div style="font-size:0.7rem;color:var(--color-foreground-muted);">';
      if (ch) { var _f1=(typeof _fmtNum1==='function')?_fmtNum1:function(v){return v;}; html += '\u667A' + _f1(ch.intelligence||50) + ' \u653F' + _f1(ch.administration||50) + ' \u519B' + _f1(ch.military||50) + ' \u5FE0' + _f1(ch.loyalty||50); }
      html += '</div>';
      html += '</div>';
      html += '<div style="text-align:right;">';
      html += '<div style="font-size:var(--text-sm);color:var(--gold-400);font-weight:var(--weight-bold);">' + v.votes + '\u7968</div>';
      html += '<div style="font-size:0.66rem;color:var(--ink-300);">' + v.from.join('、') + '</div>';
      html += '</div></div></div>';
    });
  }
  html += '<div style="font-size:0.7rem;color:var(--color-foreground-muted);text-align:center;margin-top:var(--space-2);">\u70B9\u51FB\u5019\u9009\u4EBA\u7EB3\u5165\u8BCF\u4E66\u5EFA\u8BAE\u5E93\uFF0C\u6216\u81EA\u884C\u4E0B\u65E8\u4EFB\u547D\u4ED6\u4EBA</div>';
  html += '<div style="text-align:center;margin-top:var(--space-2);"><button class="bt" onclick="this.closest(\'div[style*=fixed]\').remove();">\u5173\u95ED</button></div>';
  html += '</div>';
  bg.innerHTML = html;
  document.body.appendChild(bg);
}

/** 提取某人的完整官制信息（当前职位+仕途+考评+满意度+丁忧） */
function _offGetCharInfo(charName) {
  var ch = findCharByName(charName);
  if (!ch) return null;
  var info = { current: null, career: [], lastEval: null, satisfaction: null, mourning: ch._mourning || null };
  (function _scan(nodes, dName) {
    nodes.forEach(function(n) {
      (n.positions||[]).forEach(function(p) {
        if (p.holder === charName) {
          var tk = (dName||n.name) + p.name;
          var tenure = (ch._tenure && ch._tenure[tk]) || 0;
          var lastEval = (p._evaluations && p._evaluations.length > 0) ? p._evaluations[p._evaluations.length-1] : null;
          info.current = { dept: n.name, pos: p.name, rank: p.rank||'', tenure: tenure, eval: lastEval };
          if (lastEval) info.lastEval = lastEval;
          info.career.push({ dept: n.name, pos: p.name, rank: p.rank||'', from: GM.turn - tenure, to: null, current: true });
          if (typeof calcOfficialSatisfaction === 'function') {
            info.satisfaction = calcOfficialSatisfaction(charName, p.rank, n.name);
          }
        }
        if (p._history) {
          p._history.forEach(function(h) {
            if (h.holder === charName) {
              info.career.push({ dept: n.name, pos: p.name, rank: p.rank||'', from: h.from||0, to: h.to||0, reason: h.reason||'' });
            }
          });
        }
      });
      if (n.subs) _scan(n.subs, n.name);
    });
  })(GM.officeTree||[]);
  info.career.sort(function(a,b) { return (a.from||0) - (b.from||0); });
  return info;
}

/** 渲染仕途时间线HTML（供char-popup/viewRenwu/offShowCareer共用） */
function _offRenderCareerHTML(charName) {
  var info = _offGetCharInfo(charName);
  if (!info) return '';
  var ch = findCharByName(charName);
  var html = '';
  // 当前官职
  if (info.current) {
    var _rkInfo = typeof getRankInfo === 'function' ? getRankInfo(info.current.rank) : null;
    html += '<div style="padding:var(--space-2);background:var(--color-elevated);border:1px solid var(--gold-500);border-radius:var(--radius-sm);margin-bottom:var(--space-2);">';
    html += '<div style="font-size:var(--text-xs);color:var(--gold-400);font-weight:var(--weight-bold);margin-bottom:2px;">\u5F53\u524D\u5B98\u804C</div>';
    html += '<div style="font-size:var(--text-sm);color:var(--color-foreground);">' + escHtml(info.current.dept) + ' · ' + escHtml(info.current.pos);
    if (info.current.rank) html += ' <span style="color:' + (_rkInfo ? _rkInfo.color : 'var(--ink-300)') + ';">（' + escHtml(info.current.rank) + '）</span>';
    html += '</div>';
    html += '<div style="font-size:0.7rem;color:var(--color-foreground-muted);margin-top:2px;">';
    html += '\u4EFB\u671F ' + info.current.tenure + ' \u56DE\u5408';
    if (info.current.tenure > 12) html += ' <span style="color:var(--amber-400);">\u26A0\u8D85\u671F</span>';
    html += '</div>';
    if (info.lastEval) {
      var _ec = {'\u5353\u8D8A':'var(--gold-400)','\u79F0\u804C':'var(--celadon-400)','\u5E73\u5EB8':'var(--ink-300)','\u5931\u804C':'var(--vermillion-400)'};
      html += '<div style="font-size:0.7rem;margin-top:2px;">\u8003\u8BC4\uFF08' + escHtml(info.lastEval.evaluator||'') + '\uFF09\uFF1A<span style="color:' + (_ec[info.lastEval.grade]||'var(--ink-300)') + ';">' + escHtml(info.lastEval.grade||'') + '</span> ' + escHtml(info.lastEval.comment||'') + '</div>';
    }
    if (info.satisfaction) {
      var _sc2 = info.satisfaction.score;
      html += '<div style="font-size:0.7rem;color:' + (_sc2 < 35 ? 'var(--vermillion-400)' : _sc2 < 55 ? 'var(--amber-400)' : 'var(--celadon-400)') + ';margin-top:2px;">\u5FC3\u6001\uFF1A' + escHtml(info.satisfaction.label) + '</div>';
    }
    html += '</div>';
  } else if (info.mourning) {
    html += '<div style="padding:var(--space-2);background:rgba(107,93,79,0.1);border:1px solid var(--ink-300);border-radius:var(--radius-sm);margin-bottom:var(--space-2);">';
    html += '<div style="font-size:var(--text-xs);color:var(--ink-300);">\u4E01\u5FE7\u5B88\u4E27\u4E2D\uFF08\u56E0' + escHtml(info.mourning.parent||'') + '\u53BB\u4E16\uFF09\uFF0C\u9884\u8BA1T' + info.mourning.until + '\u671F\u6EE1</div>';
    html += '</div>';
  } else {
    html += '<div style="font-size:0.7rem;color:var(--ink-300);margin-bottom:var(--space-2);">\u5E03\u8863 / \u65E0\u5B98\u804C</div>';
  }
  // 仕途时间线
  if (info.career.length > 0) {
    html += '<div style="margin-top:var(--space-2);">';
    html += '<div style="font-size:var(--text-xs);color:var(--gold-400);font-weight:var(--weight-bold);margin-bottom:var(--space-1);">\u4ED5\u9014</div>';
    info.career.forEach(function(c) {
      var fromDate = c.from ? ((typeof getTSText === 'function') ? getTSText(c.from) : 'T' + c.from) : '?';
      var toDate = c.current ? '\u5728\u4EFB' : (c.to ? ((typeof getTSText === 'function') ? getTSText(c.to) : 'T' + c.to) : '?');
      html += '<div style="padding:2px var(--space-2);border-left:2px solid ' + (c.current ? 'var(--gold-400)' : 'var(--color-border-subtle)') + ';margin-bottom:2px;">';
      html += '<div style="font-size:0.7rem;font-weight:' + (c.current ? 'var(--weight-bold)' : 'normal') + ';color:' + (c.current ? 'var(--gold-400)' : 'var(--color-foreground)') + ';">' + escHtml(c.dept) + ' · ' + escHtml(c.pos) + (c.rank ? ' (' + escHtml(c.rank) + ')' : '') + '</div>';
      html += '<div style="font-size:0.66rem;color:var(--color-foreground-muted);">' + fromDate + ' → ' + toDate + (c.reason ? ' · ' + escHtml(c.reason) : '') + '</div>';
      html += '</div>';
    });
    html += '</div>';
  }
  return html;
}

/** 查看官员完整仕途（弹窗版——复用通用渲染函数） */
function _offShowCareer(charName) {
  var ch = findCharByName(charName);
  if (!ch) { toast('找不到此人'); return; }
  var bg = document.createElement('div');
  bg.style.cssText = 'position:fixed;inset:0;z-index:1100;background:rgba(0,0,0,0.7);display:flex;align-items:center;justify-content:center;';
  var html = '<div style="background:var(--color-surface);border:1px solid var(--gold-500);border-radius:var(--radius-lg);padding:1.2rem 1.5rem;max-width:450px;max-height:80vh;overflow-y:auto;">';
  html += '<div style="font-size:var(--text-md);color:var(--color-primary);margin-bottom:var(--space-2);letter-spacing:0.1em;">' + escHtml(charName) + ' \u4ED5\u9014</div>';
  html += '<div style="font-size:0.7rem;color:var(--color-foreground-muted);margin-bottom:var(--space-2);">忠' + (typeof _fmtNum1==='function'?_fmtNum1(ch.loyalty||50):(ch.loyalty||50)) + ' \u667A' + (ch.intelligence||50) + ' \u653F' + (ch.administration||50) + ' \u519B' + (ch.military||50) + ' \u91CE\u5FC3' + (ch.ambition||50) + '</div>';
  html += _offRenderCareerHTML(charName);
  html += '<div style="text-align:center;margin-top:var(--space-2);"><button class="bt" onclick="this.closest(\'div[style*=fixed]\').remove();">\u5173\u95ED</button></div>';
  html += '</div>';
  bg.innerHTML = html;
  document.body.appendChild(bg);
}

/** 官制改革→写入诏令建议库 */
function _offReformToEdict(action, deptName) {
  if (!GM._edictSuggestions) GM._edictSuggestions = [];
  if (action === 'add_pos') {
    showPrompt('增设官职名称：', '', function(posName) {
      if (!posName) return;
      GM._edictSuggestions.push({ source: '官制', from: '铨曹', content: '于' + deptName + '增设' + posName + '一职', turn: GM.turn, used: false });
      toast('已录入诏书建议库——请在诏令中正式下旨');
      if (typeof _renderEdictSuggestions === 'function') _renderEdictSuggestions();
    });
  } else if (action === 'add_sub') {
    showPrompt('增设下属部门名称：', '', function(subName) {
      if (!subName) return;
      GM._edictSuggestions.push({ source: '官制', from: '铨曹', content: '于' + deptName + '下增设' + subName, turn: GM.turn, used: false });
      toast('已录入诏书建议库——请在诏令中正式下旨');
      if (typeof _renderEdictSuggestions === 'function') _renderEdictSuggestions();
    });
  } else if (action === 'abolish') {
    GM._edictSuggestions.push({ source: '官制', from: '铨曹', content: '裁撤' + deptName, turn: GM.turn, used: false });
    toast('已录入诏书建议库——请在诏令中正式下旨');
    if (typeof _renderEdictSuggestions === 'function') _renderEdictSuggestions();
  } else if (action === 'rename') {
    showPrompt(deptName + '更名为：', '', function(newName) {
      if (!newName) return;
      GM._edictSuggestions.push({ source: '官制', from: '铨曹', content: '将' + deptName + '更名为' + newName, turn: GM.turn, used: false });
      toast('已录入诏书建议库——请在诏令中正式下旨');
      if (typeof _renderEdictSuggestions === 'function') _renderEdictSuggestions();
    });
  } else if (action === 'add_dept') {
    showPrompt('增设顶层部门名称：', '', function(name) {
      if (!name) return;
      GM._edictSuggestions.push({ source: '官制', from: '铨曹', content: '增设' + name, turn: GM.turn, used: false });
      toast('已录入诏书建议库——请在诏令中正式下旨');
      if (typeof _renderEdictSuggestions === 'function') _renderEdictSuggestions();
    });
  }
}

/** 免职→写入诏令建议库 */
function _offDismissToEdict(holderName, deptName, posName) {
  if (!GM._edictSuggestions) GM._edictSuggestions = [];
  GM._edictSuggestions.push({
    source: '官制', from: '铨曹',
    content: '免去' + holderName + '的' + deptName + posName + '之职',
    turn: GM.turn, used: false
  });
  toast('已录入诏书建议库——请在诏令中正式下旨');
  if (typeof _renderEdictSuggestions === 'function') _renderEdictSuggestions();
}

/** S5·门荫/荫补：本朝高官(达三品·level≤6)荫一子入仕——确定性生成荫生候选(零 AI·复用 family)+授门荫出身，
 *  入候选池待玩家任命(走既有任命器)。一官一荫(_menyinGranted 守)。士林微议(滥则清议)+digest 联动。
 *  范式照抄武勋荫袭 son(tm-keju-wuju)+grantPreset(tm-endturn-apply)·零随机依赖 AI。*/
function _offMenyin(officialName) {
  var ch = (typeof findCharByName === 'function') ? findCharByName(officialName) : null;
  if (!ch) { if (typeof toast === 'function') toast('未找到该官员'); return; }
  if (ch._menyinGranted) { if (typeof toast === 'function') toast(officialName + ' 已荫一子（一官只荫一子）'); return; }
  var lv = (typeof TMPromotion !== 'undefined' && TMPromotion.resolveRankLevel) ? TMPromotion.resolveRankLevel(ch, GM) : (ch.rankLevel || 18);
  if (!(lv > 0 && lv <= 6)) { if (typeof toast === 'function') toast(officialName + ' 品级未达三品·不得荫子'); return; }
  function _clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  var surname = String(ch.name || '').slice(0, 1) || '某';
  var pool = ['荫', '嗣', '绍', '承', '袭', '荣'];
  var sonName = surname + pool[((GM.turn || 0) + (Array.isArray(ch.children) ? ch.children.length : 0)) % pool.length];
  var base = sonName, k = 1;
  while (typeof findCharByName === 'function' && findCharByName(sonName) && k <= 40) { sonName = base + k; k++; }
  var son = {
    name: sonName, age: 17, gender: '男',
    faction: ch.faction || '', location: ch.location || GM._capital || '京师', alive: true,
    officialTitle: '', title: '荫生',
    family: ch.family || ch.name, familyTier: ch.familyTier || 'gentry', familyRole: '荫子', familyOf: ch.name,
    intelligence: _clamp(Math.round((ch.intelligence || 50) * 0.7 + 8), 25, 72),
    administration: _clamp(Math.round((ch.administration || 50) * 0.7 + 6), 25, 70),
    military: _clamp(Math.round((ch.military || 40) * 0.6), 18, 58),
    loyalty: _clamp(ch.loyalty || 60, 45, 92), ambition: 45, rankLevel: 9,
    bio: ch.name + '之子·门荫入仕（荫生）'
  };
  if (typeof CharFullSchema !== 'undefined' && CharFullSchema.ensureFullFields) { try { CharFullSchema.ensureFullFields(son); } catch (e) {} }
  son.officialTitle = '';   // 候选·未授官(ensureFullFields 后再确保空)
  if (!Array.isArray(GM.chars)) GM.chars = [];
  createRuntimeCharacter(son);
  if (typeof TMGongming !== 'undefined' && TMGongming.grantPreset) { try { TMGongming.grantPreset(son, 'menyin', { turn: GM.turn }, GM); } catch (e) {} }
  ch._menyinGranted = { son: sonName, turn: GM.turn || 0 };
  if (!Array.isArray(ch.children)) ch.children = [];
  ch.children.push(sonName);
  try { if (GM.minxin && GM.minxin.byClass && GM.minxin.byClass.shi && typeof GM.minxin.byClass.shi.true === 'number') GM.minxin.byClass.shi.true = Math.max(0, GM.minxin.byClass.shi.true - 0.15); } catch (e) { try { window.TM && TM.errors && TM.errors.captureSilent(e, 'office-panel:menyin-minxin'); } catch (_) {} }
  if (typeof addEB === 'function') addEB('功名', ch.name + ' 荫一子 ' + sonName + ' 入仕（荫生·待铨)');
  try { if (!Array.isArray(GM._chronicle)) GM._chronicle = []; if (typeof TM !== 'undefined' && TM.Chronicle) TM.Chronicle.record({ turn: GM.turn || 0, date: GM._gameDate || '', type: '官制↔人才', text: ch.name + ' 行门荫·' + sonName + ' 以荫生入仕候铨（恩荫世禄）', tags: ['联动', '官制'] }); } catch (e) { try { window.TM && TM.errors && TM.errors.captureSilent(e, 'office-panel:menyin-chronicle'); } catch (_) {} }
  if (typeof toast === 'function') toast('已荫 ' + ch.name + ' 之子 ' + sonName + '（荫生·入候选池·可于任命中授官）');
  if (typeof renderOfficeTree === 'function') renderOfficeTree(true);
}
if (typeof window !== 'undefined') window._offMenyin = _offMenyin;

/** S5·荐辟/荐贤：官员(达五品·level≤8)荐一布衣贤才入仕——确定性生成才略中上的布衣候选(零 AI·野有遗贤)+
 *  授荐辟出身(grant path:jianxuan)，荐主-荐人结 mentor(报恩/朋党隐患)，入候选池待任命。一官一荐(_jianbiGranted)。*/
function _offJianbi(officialName) {
  var ch = (typeof findCharByName === 'function') ? findCharByName(officialName) : null;
  if (!ch) { if (typeof toast === 'function') toast('未找到该官员'); return; }
  if (ch._jianbiGranted) { if (typeof toast === 'function') toast(officialName + ' 已荐一贤（一官只荐一人）'); return; }
  var lv = (typeof TMPromotion !== 'undefined' && TMPromotion.resolveRankLevel) ? TMPromotion.resolveRankLevel(ch, GM) : (ch.rankLevel || 18);
  if (!(lv > 0 && lv <= 8)) { if (typeof toast === 'function') toast(officialName + ' 品级未达五品·不得荐辟'); return; }
  function _clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  var seed = (GM.turn || 0) * 13 + (((GM.chars && GM.chars.length) || 0) * 7);
  var sn = ['李', '王', '张', '陈', '刘', '杨', '黄', '周', '吴', '徐'][seed % 10];
  var gn = ['彦贤', '逸之', '士奇', '茂卿', '元方', '希文', '景濂', '伯温'][(seed >> 1) % 8];
  var name = sn + gn, base = name, k = 1;
  while (typeof findCharByName === 'function' && findCharByName(name) && k <= 40) { name = base + k; k++; }
  var civ = _clamp(60 + (seed % 23), 55, 84);
  var person = {
    name: name, age: 26 + (seed % 9), gender: '男',
    faction: ch.faction || '', location: ch.location || GM._capital || '京师', alive: true,
    officialTitle: '', title: '荐辟·布衣',
    familyTier: 'common', familyRole: '布衣', _recommendedBy: ch.name, _mentorId: ch.name,
    intelligence: civ, administration: _clamp(civ - 4 + (seed % 7), 50, 82),
    military: _clamp(34 + (seed % 18), 25, 60),
    loyalty: _clamp(62 + (seed % 16), 50, 88), ambition: _clamp(48 + (seed % 20), 40, 78), rankLevel: 9,
    bio: ch.name + '所荐布衣·荐辟入仕'
  };
  if (typeof CharFullSchema !== 'undefined' && CharFullSchema.ensureFullFields) { try { CharFullSchema.ensureFullFields(person); } catch (e) {} }
  person.officialTitle = '';
  if (!Array.isArray(GM.chars)) GM.chars = [];
  createRuntimeCharacter(person);
  if (typeof TMGongming !== 'undefined' && TMGongming.grant) { try { TMGongming.grant(person, { path: 'jianxuan', tier: '荐辟', source: 'edict', turn: GM.turn }, GM); } catch (e) {} }
  ch._jianbiGranted = { person: name, turn: GM.turn || 0 };
  if (typeof addEB === 'function') addEB('功名', ch.name + ' 荐布衣 ' + name + ' 入仕（荐辟·待铨)');
  try { if (!Array.isArray(GM._chronicle)) GM._chronicle = []; if (typeof TM !== 'undefined' && TM.Chronicle) TM.Chronicle.record({ turn: GM.turn || 0, date: GM._gameDate || '', type: '官制↔人才', text: ch.name + ' 行荐辟·布衣 ' + name + ' 以荐贤入仕候铨（野有遗贤·结知遇）', tags: ['联动', '官制'] }); } catch (e) { try { window.TM && TM.errors && TM.errors.captureSilent(e, 'office-panel:jianbi-chronicle'); } catch (_) {} }
  if (typeof toast === 'function') toast('已荐 ' + ch.name + ' 所举布衣 ' + name + '（荐辟·入候选池·可于任命中授官）');
  if (typeof renderOfficeTree === 'function') renderOfficeTree(true);
}
if (typeof window !== 'undefined') window._offJianbi = _offJianbi;

function getOffNode(path,tree){
  var node=null;var list=tree||GM.officeTree;
  for(var i=0;i<(path||[]).length;i++){
    var key=path[i];
    if(key==="s"||key==="subs"){
      i++;if(!node||!node.subs)return null;list=node.subs;node=list[path[i]];
    }else if(key==="p"||key==="positions"){
      i++;if(!node||!node.positions)return null;return node.positions[path[i]];
    }else{
      node=list[key];
    }
    if(!node)return null;
  }
  return node;
}
function addOffPos(path){showPrompt("\u5B98\u804C:","",function(n){if(!n)return;var nd=getOffNode(path);if(nd){if(!nd.positions)nd.positions=[];nd.positions.push({name:n,holder:"",desc:"",rank:""});renderOfficeTree();}});}
function addOffSub(path){showPrompt("\u4E0B\u5C5E:","",function(n){if(!n)return;var nd=getOffNode(path);if(nd){if(!nd.subs)nd.subs=[];nd.subs.push({name:n,positions:[],subs:[]});renderOfficeTree();}});}

// ============================================================
//  编年
// ============================================================
function renderBiannian(force){
  // 性能·编年面板隐藏时跳过重渲（切到 gt-biannian 时由 switchGTab force 渲染）
  if(!force && typeof _gtTabVisible==='function' && !_gtTabVisible('gt-biannian')) return;
  // 类型→(label,cat,icon) 映射
  var _BN_TYPE = {
    keju:             {label:'科举进程',     cat:'keju',     icon:'文'},
    edict:            {label:'\u957F\u671F\u8BCF\u4EE4',     cat:'edict',    icon:'\u8BCF'},
    project:          {label:'\u5DE5\u7A0B\u5546\u961F',     cat:'project',  icon:'\u5DE5'},
    pending_memorial: {label:'\u79EF\u538B\u594F\u758F',     cat:'memorial', icon:'\u79EF'},
    faction_treaty:   {label:'\u52BF\u529B\u7EA6\u671F',     cat:'faction',  icon:'\u76DF'},
    npc_action:       {label:'NPC \u6301\u7EED\u884C\u52A8', cat:'npc',      icon:'\u52A8'},
    tingyi_pending:   {label:'\u5EF7\u8BAE\u5F85\u843D\u5B9E',cat:'tingyi',  icon:'\u8BAE'},
    chaoyi_pending:   {label:'\u671D\u8BAE\u5F85\u6267\u884C',cat:'tingyi',  icon:'\u8BAE'},
    dynasty_event:    {label:'\u671D\u4EE3\u4E8B\u4EF6',     cat:'dynasty',  icon:'\u671D'},
    other:            {label:'\u5176\u4ED6',                 cat:'dynasty',  icon:'\u4E8B'}
  };

  // 史册类别→cat-* 映射
  function _bnEntryCat(c) {
    var s = (c.category||'') + (c.title||'');
    if (/军|兵|战|袭|帅|寇/.test(s)) return 'cat-mil';
    if (/灾|异|旱|洪|地震|星|檐曄|雪|天象|日食|月食|虎|狼/.test(s)) return 'cat-nat';
    if (/\u7ECF|\u8D4B|\u7A0E|\u8D22|\u7C73|\u94F6|\u79DF|\u5E01|\u8D4B\u5F79|\u8D44/.test(s)) return 'cat-eco';
    if (/\u5916\u4EA4|\u85E9|\u8D21|\u8D1F\u76DF|\u4F7F\u81E3|\u548C\u4EB2|\u518C\u5C01/.test(s)) return 'cat-dip';
    if (/\u6587|\u79D1\u4E3E|\u8D24|\u5B66|\u793C|\u7965|\u7948|\u796D|\u4E66/.test(s)) return 'cat-cult';
    if (/政|官|诏|吏|罢|免|晋|罢职|宣|免职|先帝|即位/.test(s)) return 'cat-pol';
    return 'cat-misc';
  }

  // 从日期推断季节
  function _bnSeason(date) {
    if (!date) return null;
    if (/\u6625|\u6B63\u6708|\u4E8C\u6708|\u4E09\u6708/.test(date)) return '\u6625';
    if (/\u590F|\u56DB\u6708|\u4E94\u6708|\u516D\u6708/.test(date)) return '\u590F';
    if (/\u79CB|\u4E03\u6708|\u516B\u6708|\u4E5D\u6708/.test(date)) return '\u79CB';
    if (/\u51AC|\u5341\u6708|\u5341\u4E00\u6708|\u5341\u4E8C\u6708|\u814A\u6708/.test(date)) return '\u51AC';
    return null;
  }

  // ═══ Section 1：长期事势·进行中 ═══
  var activeEl = _$('bn-active');
  if (activeEl) {
    var aHtml = '';
    var _tracks = [];
    if (typeof ChronicleTracker !== 'undefined') {
      _tracks = ChronicleTracker.getVisible() || [];
    }

    // 旧 biannianItems 合并（保留兼容，转成类兼容结构）
    var _legacyActive = (GM.biannianItems||[]).filter(function(item){
      var elapsed = (GM.turn||0) - (item.startTurn||item.turn||GM.turn||0);
      return elapsed < (item.duration||1);
    });

    var totalActive = _tracks.length + _legacyActive.length;

    // 标题（进行中 N 件）
    aHtml += '<div class="bn-section-hdr">';
    aHtml += '<span class="tag">\u957F \u671F \u4E8B \u52BF</span>';
    aHtml += '<span class="desc">\u2014\u2014 \u8DE8\u8D8A\u591A\u56DE\u5408\u7684\u671D\u91CE\u5927\u4E8B\u00B7AI \u63A8\u6F14\u65F6\u89C6\u4E3A\u6301\u7EED\u4E2D</span>';
    aHtml += '<span class="stat">\u8FDB\u884C\u4E2D ' + totalActive + ' \u4EF6</span>';
    aHtml += '</div>';

    if (totalActive === 0) {
      aHtml += '<div class="bn-empty">\u6682\u65E0\u8FDB\u884C\u4E2D\u7684\u957F\u671F\u4E8B\u52BF</div>';
    } else {
      aHtml += '<div class="bn-tracks-wrap">';

      // 按 type 分组
      var _trackGroups = {};
      _tracks.forEach(function(t){
        var k = t.type || 'other';
        if (!_trackGroups[k]) _trackGroups[k] = [];
        _trackGroups[k].push(t);
      });

      // 按 _BN_TYPE 键固定顺序渲染（非映射内的 type 放最后）
      var _typeOrder = ['keju','edict','project','pending_memorial','faction_treaty','npc_action','tingyi_pending','chaoyi_pending','dynasty_event','other'];
      var _allTypes = Object.keys(_trackGroups);
      var _orderedTypes = _typeOrder.filter(function(k){return _trackGroups[k];}).concat(_allTypes.filter(function(k){return _typeOrder.indexOf(k)<0;}));

      _orderedTypes.forEach(function(typeK){
        var meta = _BN_TYPE[typeK] || _BN_TYPE.other;
        var items = _trackGroups[typeK];
        aHtml += '<div class="bn-track-group bn-cat-' + meta.cat + '">';
        aHtml += '<div class="bn-track-group-hdr">';
        aHtml += '<div class="icon">' + meta.icon + '</div>';
        aHtml += '<div class="name">' + escHtml(meta.label) + '</div>';
        aHtml += '<div class="count">' + items.length + ' \u4EF6</div>';
        aHtml += '</div>';

        items.forEach(function(t){
          var elapsed = (GM.turn||0) - (t.startTurn||0);
          var pct = Math.min(100, Math.max(0, t.progress||0));
          var _prioCls = (t.priority === 'high') ? ' priority-high' : '';
          aHtml += '<div class="bn-track' + _prioCls + '">';
          // hdr
          aHtml += '<div class="bn-track-hdr">';
          aHtml += '<span class="bn-track-title">' + escHtml(t.title||'\u65E0\u9898') + '</span>';
          if (t.priority === 'high') {
            var prioLbl = (t.nextDeadline && t.nextDeadline <= (GM.turn||0)) ? '\u26A0 \u903E\u671F' : '\u26A0 \u9AD8\u4F18\u5148';
            aHtml += '<span class="bn-track-prio">' + prioLbl + '</span>';
          }
          if (t.hidden) aHtml += '<span class="bn-track-hidden">\u25C7 \u9690</span>';
          aHtml += '</div>';
          // meta
          aHtml += '<div class="bn-track-meta">';
          if (t.actor) {
            aHtml += '\u4E3B\uFF1A<strong style="color:var(--color-foreground);">' + escHtml(t.actor) + '</strong>';
            aHtml += '<span class="sep">\u00B7</span>';
          }
          aHtml += '\u9636\u6BB5\uFF1A<span class="stage">' + escHtml(t.currentStage||'-') + '</span>';
          aHtml += '<span class="sep">\u00B7</span>';
          aHtml += '<span class="elapsed">\u5DF2\u5386 ' + elapsed + ' \u56DE\u5408</span>';
          if (t.expectedEndTurn && t.expectedEndTurn > (GM.turn||0)) {
            aHtml += '<span class="sep">\u00B7</span>';
            aHtml += '<span class="remaining">\u9884\u4F59 ' + (t.expectedEndTurn - GM.turn) + ' \u56DE</span>';
          }
          aHtml += '</div>';
          if (t.narrative) aHtml += '<div class="bn-track-narr">' + escHtml(t.narrative) + '</div>';
          if (Array.isArray(t.stakeholders) && t.stakeholders.length) {
            aHtml += '<div class="bn-track-stake"><span class="lbl">\u76F8\u5173\uFF1A</span>';
            t.stakeholders.slice(0,6).forEach(function(s){
              aHtml += '<span class="chip">' + escHtml(s) + '</span>';
            });
            aHtml += '</div>';
          }
          if (pct > 0 || t.expectedEndTurn) {
            aHtml += '<div class="bn-track-bar"><div class="bn-track-bar-fill" style="width:' + pct + '%;"></div></div>';
            aHtml += '<div class="bn-track-pct">' + pct + '%</div>';
          }
          aHtml += '</div>'; // .bn-track
        });
        aHtml += '</div>'; // .bn-track-group
      });

      // 旧 biannianItems（若有）放入"其他"组
      if (_legacyActive.length > 0) {
        aHtml += '<div class="bn-track-group bn-cat-dynasty">';
        aHtml += '<div class="bn-track-group-hdr">';
        aHtml += '<div class="icon">\u4E8B</div>';
        aHtml += '<div class="name">\u5176 \u4ED6 \u8FDB \u884C \u4E2D</div>';
        aHtml += '<div class="count">' + _legacyActive.length + ' \u4EF6</div>';
        aHtml += '</div>';
        _legacyActive.forEach(function(item){
          var elapsed = (GM.turn||0) - (item.startTurn||item.turn||GM.turn||0);
          var total = item.duration||1;
          var pct = Math.min(100, Math.round(elapsed/total*100));
          var rem = Math.max(0, total - elapsed);
          var _date = item.date || (typeof getTSText === 'function' ? getTSText(item.startTurn||item.turn||1) : '');
          aHtml += '<div class="bn-track">';
          aHtml += '<div class="bn-track-hdr"><span class="bn-track-title">' + escHtml(item.title||item.name||'\u65E0\u9898') + '</span></div>';
          aHtml += '<div class="bn-track-meta">';
          if (_date) { aHtml += escHtml(_date) + '<span class="sep">\u00B7</span>'; }
          aHtml += '<span class="elapsed">\u8FD8\u5269 ' + rem + ' \u56DE\u5408</span>';
          aHtml += '</div>';
          if (item.content||item.desc) aHtml += '<div class="bn-track-narr">' + escHtml((item.content||item.desc||'').slice(0,120)) + '</div>';
          aHtml += '<div class="bn-track-bar"><div class="bn-track-bar-fill" style="width:' + pct + '%;"></div></div>';
          aHtml += '<div class="bn-track-pct">' + pct + '%</div>';
          aHtml += '</div>';
        });
        aHtml += '</div>';
      }

      aHtml += '</div>'; // .bn-tracks-wrap
    }

    activeEl.innerHTML = aHtml;
    if (typeof ChronicleSystem !== 'undefined' && ChronicleSystem && typeof ChronicleSystem.renderLegacyRecoveryNotice === 'function') {
      ChronicleSystem.renderLegacyRecoveryNotice(activeEl).catch(function(error) {
        try { if (window.TM && TM.errors && TM.errors.captureSilent) TM.errors.captureSilent(error, 'Biannian·legacy recovery'); } catch (_) {}
      });
    }
  }

  // ═══ Section 3：永久编年·史册 ═══
  var el = _$('biannian-list'); if (!el) return;
  if (!Array.isArray(GM._chronicle)) GM._chronicle = [];
  var chronicle = GM._chronicle;

  // 搜索筛选
  var _kw = (_$('bn-search')||{}).value || '';
  var _filter = (_$('bn-filter')||{}).value || 'all';
  var filtered = chronicle;
  if (_kw) {
    var kw = _kw.toLowerCase();
    filtered = filtered.filter(function(c) { return (c.title||'').toLowerCase().indexOf(kw) >= 0 || (c.content||'').toLowerCase().indexOf(kw) >= 0; });
  }
  if (_filter !== 'all') {
    filtered = filtered.filter(function(c) { return (c.category||'').indexOf(_filter) >= 0 || (c.title||'').indexOf(_filter) >= 0 || (c.content||'').indexOf(_filter) >= 0; });
  }

  // 更新统计
  var statEl = _$('bn-tools-stat');
  if (statEl) {
    statEl.innerHTML = '\u5377\u5E19 <span class="n">' + chronicle.length + '</span> \u6761 \u00B7 \u663E <span class="n">' + filtered.length + '</span> \u6761';
  }

  if (chronicle.length === 0) {
    el.innerHTML = '<div class="bn-empty">\u5C1A\u65E0\u7F16\u5E74\u8BB0\u5F55</div>';
    return;
  }
  if (filtered.length === 0) {
    el.innerHTML = '<div class="bn-empty">\u672A\u5BFB\u5F97\u7B26\u5408\u6761\u4EF6\u7684\u5377\u5E19</div>';
    return;
  }

  // 按年分组
  var _byYear = {};
  filtered.forEach(function(c) {
    var yr = c.year || c.date || 'T' + (c.turn||0);
    if (c.date) {
      var _yrMatch = c.date.match(/(.{2,8}\u5E74)/);
      if (_yrMatch) yr = _yrMatch[1];
    }
    if (!_byYear[yr]) _byYear[yr] = [];
    _byYear[yr].push(c);
  });

  var html = '';
  var _years = Object.keys(_byYear).reverse();
  _years.forEach(function(yr, yrIdx) {
    var items = _byYear[yr];
    var openAttr = (yrIdx === 0) ? ' open' : '';
    html += '<details class="bn-year-block"' + openAttr + '>';
    html += '<summary class="bn-year-summary">' + escHtml(yr) + '<span class="count">' + items.length + ' \u6761</span></summary>';

    // 按季节分组（可选，若能推断）
    var _lastSeason = null;
    items.forEach(function(c){
      var sea = _bnSeason(c.date||'');
      if (sea && sea !== _lastSeason) {
        html += '<div class="bn-season">' + sea + '</div>';
        _lastSeason = sea;
      }
      var catCls = _bnEntryCat(c);
      html += '<div class="bn-entry ' + catCls + '">';
      html += '<div class="bn-entry-hdr">';
      html += '<span class="bn-entry-title">' + escHtml(c.title||'') + '</span>';
      if (c.category) html += '<span class="bn-entry-cat">' + escHtml(c.category) + '</span>';
      html += '</div>';
      html += '<div class="bn-entry-date">' + escHtml(c.date||('T'+(c.turn||''))) + '</div>';
      if (c.content) html += '<div class="bn-entry-body">' + escHtml(c.content) + '</div>';
      html += '</div>';
    });

    html += '</details>';
  });
  el.innerHTML = html;
}

function processBiannian(){
  if (typeof retainRefereeSongCouncilReceipt === 'function') retainRefereeSongCouncilReceipt(GM);
  if (!Array.isArray(GM._chronicle)) GM._chronicle = [];
  // 长期事势追踪器·每回合采集（科举/诏令/阴谋/工程/积压奏疏）
  if (typeof ChronicleTracker !== 'undefined' && ChronicleTracker.tick) {
    try { ChronicleTracker.tick(); } catch(_e){ (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(_e, 'Chronicle.tick') : console.warn('[Chronicle.tick]', _e); }
  }
  var completed = [];
  GM.biannianItems = (GM.biannianItems||[]).filter(function(item) {
    var elapsed = GM.turn - (item.startTurn||item.turn||GM.turn);
    if (elapsed >= (item.duration||1)) {
      completed.push(item);
      return false;
    }
    return true;
  });
  // 完成的事务→触发effect→归入永久编年
  completed.forEach(function(item) {
    if (typeof addEB === 'function') addEB('\u5B8C\u6210', item.name||item.title);
    if (item.effect) Object.entries(item.effect).forEach(function(e) { if (GM.vars[e[0]]) GM.vars[e[0]].value = clamp(GM.vars[e[0]].value + e[1], GM.vars[e[0]].min, GM.vars[e[0]].max); });
    // 归入编年
    if (typeof TM !== 'undefined' && TM.Chronicle) TM.Chronicle.record({
      title: (item.title||item.name||'') + '（已毕）',
      content: item.content||item.desc||'',
      date: item.date || (typeof getTSText === 'function' ? getTSText(item.startTurn||item.turn||GM.turn) : ''),
      turn: item.startTurn||item.turn||GM.turn,
      category: item.type||'',
      year: item.year||''
    });
  });
  // 从本回合时政记自动提取编年条目
  _bnExtractFromShiji();
  renderBiannian();
}

/** 从时政记(shijiHistory)中自动提取本回合要点入编年 */
function _bnExtractFromShiji() {
  if (!GM.shijiHistory || GM.shijiHistory.length === 0) return;
  if (!Array.isArray(GM._chronicle)) GM._chronicle = [];
  var latest = GM.shijiHistory[GM.shijiHistory.length - 1];
  if (!latest || latest.turn !== GM.turn - 1) return; // 时政记是上回合的
  // 检查是否已提取过
  var _alreadyExtracted = GM._chronicle.some(function(c) { return c._fromShiji && c.turn === latest.turn; });
  if (_alreadyExtracted) return;
  // 提取turn_summary作为一行编年条目
  if (latest.turnSummary) {
    if (typeof TM !== 'undefined' && TM.Chronicle) TM.Chronicle.record({
      title: latest.turnSummary,
      content: '',
      date: latest.time || (typeof getTSText === 'function' ? getTSText(latest.turn) : ''),
      turn: latest.turn,
      category: '',
      year: '',
      _fromShiji: true
    });
  }
  // 编年记录不设上限——永久保留全部历史
}

/** 编年导出 */
function _bnExport() {
  var items = (GM._chronicle||[]).concat(
    (GM.biannianItems||[]).map(function(item) {
      return { title: (item.title||item.name||'') + '（进行中）', content: item.content||item.desc||'', date: item.date||'', turn: item.startTurn||item.turn||0, category: item.type||'' };
    })
  );
  var txt = items.map(function(c) {
    return '[T' + (c.turn||'') + '] ' + (c.date||'') + (c.category ? ' [' + c.category + ']' : '') + '\n' + (c.title||'') + (c.content ? '\n' + c.content : '');
  }).join('\n\n---\n\n');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(function(){toast('\u5DF2\u590D\u5236');}).catch(function(){_bnDownload(txt);});
  } else { _bnDownload(txt); }
}
function _bnDownload(txt) {
  var a = document.createElement('a');
  a.href = 'data:text/plain;charset=utf-8,' + encodeURIComponent(txt);
  a.download = 'biannian_' + (GM.saveName||'export') + '.txt'; a.click();
  toast('\u5DF2\u5BFC\u51FA');
}

// ============================================================
//  结束回合确认弹窗
// ============================================================
function confirmEndTurn(){
  if(GM.busy)return;
  try {
    if (window.TMPhase8FormalBridge && typeof window.TMPhase8FormalBridge.syncEdictDraftsToLegacy === 'function') window.TMPhase8FormalBridge.syncEdictDraftsToLegacy();
    else if (typeof window.syncPhase8FormalEdictDrafts === 'function') window.syncPhase8FormalEdictDrafts();
  } catch(_) {}
  var edict=(_$('edict-pol')||{}).value||'';
  var mil=(_$('edict-mil')||{}).value||'';
  var dip=(_$('edict-dip')||{}).value||'';
  var eco=(_$('edict-eco')||{}).value||'';
  var oth=(_$('edict-oth')||{}).value||'';
  var xinglu=(_$('xinglu')||{}).value||'';
  var xlPub=(_$('xinglu-pub')||{}).value||'';
  var xlPrv=(_$('xinglu-prv')||{}).value||'';
  var empty=!edict.trim()&&!mil.trim()&&!dip.trim()&&!eco.trim()&&!oth.trim()&&!xinglu.trim()&&!xlPub.trim()&&!xlPrv.trim();
  // 统计待处理奏疏
  var pendingMem=(GM.memorials||[]).filter(function(m){return m.status==='pending';}).length;
  var warningHtml='';
  if(pendingMem>0) warningHtml='<div style="font-size:0.78rem;color:#e67e22;margin-bottom:0.5rem;">尚有 '+pendingMem+' 份奏疏未批复</div>';
  // 检查是否有昏君活动选中
  var _hasTyActs = typeof TyrantActivitySystem !== 'undefined' && TyrantActivitySystem.selectedActivities && TyrantActivitySystem.selectedActivities.length > 0;
  var msg;
  if (empty && !_hasTyActs) {
    msg = '\u4ECA\u65E5\u65E0\u4E8B\uFF0C\u4E0D\u5982\u4F11\u606F\u4E00\u756A\uFF1F\u5929\u4E0B\u592A\u5E73\uFF0C\u4F55\u5FC5\u4E8B\u4E8B\u64CD\u5FC3\u3002';
  } else if (_hasTyActs && empty) {
    msg = '\u4E0D\u7406\u671D\u653F\uFF0C\u53EA\u987E\u4EAB\u4E50\u2014\u2014\u5982\u6B64\u751A\u597D\uFF01';
  } else {
    msg = '\u8BCF\u4EE4\u5DF2\u62DF\uFF0C\u662F\u5426\u9881\u884C\u5929\u4E0B\uFF1F';
  }
  var bg=document.createElement('div');
  bg.style.cssText='position:fixed;inset:0;z-index:1100;background:rgba(0,0,0,0.85);display:flex;align-items:center;justify-content:center;';
  bg.innerHTML='<div style="background:var(--bg-1);border:1px solid var(--gold-d);border-radius:14px;padding:2rem 2.2rem;max-width:400px;text-align:center;box-shadow:0 8px 32px rgba(0,0,0,0.5);animation:modal-in 0.3s ease;">'+
    '<div style="font-size:1.3rem;color:var(--gold);margin-bottom:0.4rem;letter-spacing:0.15em;">⏳</div>'+
    '<div style="font-size:1rem;color:var(--txt);margin-bottom:0.8rem;line-height:1.6;">'+msg+'</div>'+
    warningHtml+
    '<div style="font-size:0.75rem;color:var(--txt-d);margin-bottom:1.2rem;">'+getTSText(GM.turn)+' → 第'+(GM.turn+1)+'回合</div>'+
    '<div style="display:flex;gap:0.8rem;justify-content:center;">'+
    '<button class="bt bp" id="cet-ok" style="padding:0.5rem 1.5rem;">颁行天下</button>'+
    '<button class="bt bs" id="cet-cancel" style="padding:0.5rem 1.5rem;">再斟酌</button>'+
    '</div></div>';
  document.body.appendChild(bg);
  var closeConfirm=function(){if(typeof _tmCloseModalLayer==='function')_tmCloseModalLayer(bg);else bg.remove();};
  bg.querySelector('#cet-cancel').onclick=closeConfirm;
  bg.querySelector('#cet-ok').onclick=function(){closeConfirm();endTurn();};
  if(typeof _tmPresentModal==='function')_tmPresentModal(bg,closeConfirm,'#cet-cancel');
}


// ============================================================
// Phase 3 (2026-05-03)·从 tm-chaoyi-misc.js redistribute
// 原 misc.js L22-145·renderOfficeDeptV2 (SVG 不可用时回退·树状版)
// ============================================================
function renderOfficeDeptV2(dept,path){
  var ps=JSON.stringify(path);
  var posH=(dept.positions||[]).map(function(pos,pi){
    var pp=path.concat(["p",pi]);var ppS=JSON.stringify(pp);var ppId="od-"+pp.join("-");
    // ── 三层统计：编制 / 缺员 / 已具名 ──
    var _psx = typeof _offPositionStats === 'function' ? _offPositionStats(pos) : null;
    var _est = _psx ? _psx.headCount : (pos.establishedCount != null ? pos.establishedCount : (parseInt(pos.headCount,10) || 1));
    var _vac = _psx ? _psx.vacant : Math.max(0, pos.vacancyCount != null ? pos.vacancyCount : 0);
    var _occ = _psx ? _psx.actualCount : Math.max(0, _est - _vac);
    var _over = _psx ? _psx.overstaffed : Math.max(0, _occ - _est);
    var _ah = Array.isArray(pos.actualHolders) ? pos.actualHolders : (pos.holder ? [{name:pos.holder,generated:true}] : []);
    var _namedSeen = {};
    var _namedArr = _ah.filter(function(h){
      if (!h || !h.name || h.generated===false || _namedSeen[h.name]) return false;
      _namedSeen[h.name] = true;
      return true;
    });
    var _placeholderCount = _ah.filter(function(h){return h && h.generated===false;}).length;
    // 三栏标签
    var _triBar = '<div style="display:inline-flex;gap:4px;font-size:0.66rem;margin-left:4px;">'
      + '<span style="background:rgba(107,93,79,0.2);color:var(--ink-300);padding:0 4px;border-radius:2px;" title="编制">\u7F16'+_est+'</span>'
      + (_vac>0 ? '<span style="background:rgba(192,64,48,0.15);color:var(--vermillion-400);padding:0 4px;border-radius:2px;" title="缺员(史料记载)">\u7F3A'+_vac+'</span>' : '')
      + (_over>0 ? '<span style="background:rgba(192,64,48,0.25);color:var(--vermillion-400);padding:0 4px;border-radius:2px;" title="超出编制">\u8D85'+_over+'</span>' : '')
      + '<span style="background:rgba(87,142,126,0.15);color:var(--celadon-400);padding:0 4px;border-radius:2px;" title="实际在职">\u5728'+_occ+'</span>'
      + '<span style="background:rgba(184,154,83,0.15);color:var(--gold-400);padding:0 4px;border-radius:2px;" title="已具名(有角色)">\u540D'+_namedArr.length+'</span>'
      + (_placeholderCount>0 ? '<span style="background:rgba(184,154,83,0.08);color:var(--ink-300);padding:0 4px;border-radius:2px;" title="在职但无角色内容——运行时 AI 按需生成">\u203B'+_placeholderCount+'</span>' : '')
      + '</div>';
    // ── 俸禄理论/实际 ──
    var _perSalary = pos.perPersonSalary || pos.salary || '';
    var _salaryBar = '';
    if (_perSalary) {
      var _n = parseFloat(String(_perSalary).replace(/[^\d.]/g,'')) || 0;
      var _unit = String(_perSalary).replace(/[\d.]/g,'').trim();
      if (_n > 0) {
        _salaryBar = '<span style="font-size:0.66rem;color:var(--ink-300);margin-left:6px;" title="理论总俸=单俸×编制；实际支出=单俸×(编制-缺员)">俸'+_perSalary+'/人 · 理论'+(_n*_est)+_unit+' · 实支'+(_n*_occ)+_unit+'</span>';
      } else {
        _salaryBar = '<span style="font-size:0.66rem;color:var(--ink-300);margin-left:6px;">俸'+_perSalary+'/人</span>';
      }
    }
    // ── 在任者信息（按 actualHolders 显示所有具名任职者） ──
    var holderInfo = '', holderDetail = '';
    if (_namedArr.length > 0) {
      var _nameLine = _namedArr.slice(0,3).map(function(h) {
        var _hch = findCharByName(h.name);
        if (_hch) {
          var _loy = _hch.loyalty || 50;
          var _loyC = _loy > 70 ? 'var(--celadon-400)' : _loy < 30 ? 'var(--vermillion-400)' : 'var(--color-foreground-secondary)';
          var _portraitImg = _hch.portrait?'<img src="'+escHtml(_hch.portrait)+'" style="width:14px;height:14px;object-fit:cover;border-radius:50%;vertical-align:middle;margin-right:2px;">':'';
          return _portraitImg + '<span style="color:var(--celadon-400);">' + escHtml(h.name) + '</span>'
            + '<span style="font-size:0.66rem;color:' + _loyC + ';margin-left:2px;">\u5FE0' + _loy + '</span>'
            + (h.spawnedTurn ? '<span style="font-size:0.62rem;color:var(--amber-400);margin-left:2px;" title="由 AI 推演实体化">\u2605</span>' : '');
        }
        return '<span style="color:var(--gold-400);">' + escHtml(h.name) + '</span>';
      }).join('、');
      holderInfo = _nameLine + (_namedArr.length > 3 ? '<span style="font-size:0.66rem;color:var(--ink-300);">…等'+_namedArr.length+'人</span>' : '');
      // 主任职者详情（第一个）
      var _hch0 = findCharByName(_namedArr[0].name);
      if (_hch0) {
        // 考评（由吏部NPC给出，存在pos._evaluations中）
        var _lastEval = (pos._evaluations && pos._evaluations.length > 0) ? pos._evaluations[pos._evaluations.length-1] : null;
        if (_lastEval) {
          var _evalColors = {'\u5353\u8D8A':'var(--gold-400)','\u79F0\u804C':'var(--celadon-400)','\u5E73\u5EB8':'var(--ink-300)','\u5931\u804C':'var(--vermillion-400)'};
          holderInfo += '<span style="font-size:0.66rem;color:' + (_evalColors[_lastEval.grade]||'var(--ink-300)') + ';margin-left:3px;">' + escHtml(_lastEval.grade||'') + '</span>';
        }
        holderDetail = '<div style="font-size:0.7rem;color:var(--color-foreground-muted);margin-top:var(--space-1);padding:var(--space-1) 0;">';
        holderDetail += '\u80FD\u529B\uFF1A\u667A' + (_hch0.intelligence||50) + ' \u653F' + (_hch0.administration||50) + ' \u519B' + (_hch0.military||50);
        if (_hch0.location && !_isSameLocation(_hch0.location, GM._capital||'\u4EAC\u57CE')) holderDetail += ' <span style="color:var(--amber-400);">[\u8FDC\u65B9:' + escHtml(_hch0.location) + ']</span>';
        holderDetail += '</div>';
        if (_lastEval) {
          holderDetail += '<div style="font-size:0.7rem;color:var(--color-foreground-muted);padding:2px 0;border-top:1px solid var(--color-border-subtle);">';
          holderDetail += '考评（' + escHtml(_lastEval.evaluator||'吏部') + '）：' + escHtml(_lastEval.comment||'');
          holderDetail += '</div>';
        }
      }
    } else if (_placeholderCount >= _occ && _occ > 0) {
      holderInfo = '<span style="color:var(--ink-300);font-style:italic;">\u5728\u804C'+_occ+'\u4EBA(\u672A\u5177\u540D\u2014\u2014\u63A8\u6F14\u6D89\u53CA\u65F6\u81EA\u52A8\u5B9E\u4F53\u5316)</span>';
    } else if (_occ === 0) {
      holderInfo = '<span style="color:var(--vermillion-400);">\u5168\u90E8\u7F3A\u5458</span>';
    } else {
      holderInfo = '<span style="color:var(--vermillion-400);">\u7A7A\u7F3A</span>';
    }
    var rankTag = pos.rank ? '<span style="font-size:0.66rem;color:var(--ink-300);margin-left:3px;">(' + escHtml(pos.rank) + ')</span>' : '';
    var dutyLine = (pos.desc || pos.duties) ? '<div style="font-size:0.71rem;color:var(--color-foreground-muted);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:350px;">' + escHtml((pos.desc || pos.duties || '').slice(0, 60)) + '</div>' : '';
    // 操作按钮——不再直接任命，改为荐贤/免职→写入诏令
    var actionBtns = '';
    if (!pos.holder) {
      actionBtns = '<button class="bt bp bsm" onclick="_offRecommend('+ppS+',\'' + escHtml(dept.name).replace(/'/g,"\\'") + '\',\'' + escHtml(pos.name).replace(/'/g,"\\'") + '\')" style="font-size:0.7rem;">\u8350\u8D24</button>';
    } else {
      actionBtns = '<button class="bt bsm" onclick="_offDismissToEdict(\'' + escHtml(pos.holder).replace(/'/g,"\\'") + '\',\'' + escHtml(dept.name).replace(/'/g,"\\'") + '\',\'' + escHtml(pos.name).replace(/'/g,"\\'") + '\')" style="font-size:0.7rem;color:var(--vermillion-400);">\u514D\u804C</button>';
    }
    // 历任记录
    var histLine = '';
    if (pos._history && pos._history.length > 0) {
      histLine = '<div style="font-size:0.66rem;color:var(--ink-300);margin-top:2px;">\u5386\u4EFB\uFF1A' + pos._history.map(function(h){ return escHtml(h.holder||'?'); }).join(' → ') + '</div>';
    }
    return '<div class="office-node"><div class="office-header" onclick="var d=_$(\''+ppId+'\');if(d)d.style.display=d.style.display===\'block\'?\'none\':\'block\';">'
      +'<div style="flex:1;"><span>'+escHtml(pos.name)+'</span>'+rankTag+_triBar+_salaryBar+'<div style="margin-top:2px;">'+holderInfo+'</div></div>'
      +'<div style="display:flex;gap:2px;align-items:center;">'+actionBtns+'<span class="office-expand">\u25BC</span></div></div>'
      +dutyLine+histLine
      +'<div class="office-detail" id="'+ppId+'">'
      +holderDetail
      +'</div></div>';
  }).join("");
  // 部门头——职能标签+编制/缺员/在职/已名聚合统计
  var fnTags = (dept.functions||[]).map(function(f){ return '<span style="font-size:0.66rem;background:rgba(184,154,83,0.15);color:var(--gold-400);padding:1px 4px;border-radius:3px;">' + escHtml(f) + '</span>'; }).join(' ');
  var deptDesc = dept.desc || dept.description || '';
  var _deptEst = 0, _deptVac = 0, _deptOver = 0, _deptOcc = 0, _deptNamed = 0, _deptPH = 0;
  (dept.positions||[]).forEach(function(p) {
    var psx = typeof _offPositionStats === 'function' ? _offPositionStats(p) : null;
    var est = psx ? psx.headCount : (p.establishedCount != null ? p.establishedCount : (parseInt(p.headCount,10) || 1));
    var vac = psx ? psx.vacant : Math.max(0, p.vacancyCount != null ? p.vacancyCount : 0);
    var ah = Array.isArray(p.actualHolders) ? p.actualHolders : (p.holder ? [{name:p.holder,generated:true}] : []);
    _deptEst += est;
    _deptVac += vac;
    _deptOver += psx ? psx.overstaffed : 0;
    _deptOcc += psx ? psx.actualCount : Math.max(0, est - vac);
    var namedSeen = {};
    _deptNamed += ah.filter(function(h){
      if (!h || !h.name || h.generated===false || namedSeen[h.name]) return false;
      namedSeen[h.name] = true;
      return true;
    }).length;
    _deptPH += ah.filter(function(h){return h && h.generated===false;}).length;
  });
  var vacantTag = '<span style="display:inline-flex;gap:3px;font-size:0.66rem;margin-left:4px;">'
    + '<span style="background:rgba(107,93,79,0.2);color:var(--ink-300);padding:0 4px;border-radius:2px;" title="部门编制总额">\u7F16'+_deptEst+'</span>'
    + (_deptVac>0?'<span style="background:rgba(192,64,48,0.15);color:var(--vermillion-400);padding:0 4px;border-radius:2px;" title="缺员总数">\u7F3A'+_deptVac+'</span>':'')
    + (_deptOver>0?'<span style="background:rgba(192,64,48,0.25);color:var(--vermillion-400);padding:0 4px;border-radius:2px;" title="超编总数">\u8D85'+_deptOver+'</span>':'')
    + '<span style="background:rgba(87,142,126,0.15);color:var(--celadon-400);padding:0 4px;border-radius:2px;" title="实际在职总数">\u5728'+_deptOcc+'</span>'
    + '<span style="background:rgba(184,154,83,0.15);color:var(--gold-400);padding:0 4px;border-radius:2px;" title="已具名角色总数">\u540D'+_deptNamed+'</span>'
    + (_deptPH>0?'<span style="background:rgba(184,154,83,0.08);color:var(--ink-300);padding:0 4px;border-radius:2px;" title="在职但无角色——运行时按需生成">\u203B'+_deptPH+'</span>':'')
    + '</span>';
  var totalCount = (dept.positions||[]).length;
  var subH=(dept.subs||[]).map(function(s,si){return renderOfficeDeptV2(s,path.concat(["s",si]));}).join("");
  return '<div class="office-node"><div class="office-header"><div style="flex:1;"><span style="font-weight:700;">'+escHtml(dept.name)+'</span>'+vacantTag
    +(fnTags?' <span style="margin-left:4px;">'+fnTags+'</span>':'')
    +'</div><div><button class="office-expand" onclick="addOffPos('+ps+')">+\u5B98</button><button class="office-expand" onclick="addOffSub('+ps+')">+\u5C40</button></div></div>'
    +(deptDesc?'<div style="font-size:0.71rem;color:var(--color-foreground-muted);padding:0 0.5rem;margin-bottom:2px;">'+escHtml(deptDesc).slice(0,100)+'</div>':'')
    +'<div class="office-children">'+posH+subH+'</div></div>';
}
