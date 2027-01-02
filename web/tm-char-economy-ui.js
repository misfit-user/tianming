// @ts-check
/// <reference path="types.d.ts" />
// ═══════════════════════════════════════════════════════════════
// 角色经济 · UI 组件
// 嵌入到 openCharDetail 中的"资源"区块
// 包含 6 资源的视觉化（铜钱/田亩/珍宝/奴婢/商铺 + 名望印章 + 六阶贤能 + 健康压力）
// ═══════════════════════════════════════════════════════════════

(function(global) {
  'use strict';

  function _escHtml(s) {
    if (typeof escHtml === 'function') return escHtml(s);
    return String(s || '').replace(/[&<>"']/g, function(c) {
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }

  function fmtMoney(v) {
    v = Math.round(v || 0);
    if (Math.abs(v) >= 1e8) return (v/1e8).toFixed(2) + '亿';
    if (Math.abs(v) >= 10000) return Math.round(v/10000) + '万';
    return v.toLocaleString();
  }

  // 与帑廪/内帑面板共享单位（明=两石匹·唐宋=贯石匹·秦汉=钱石匹）
  function _getUnit() {
    return (typeof CurrencyUnit !== 'undefined' && CurrencyUnit.getUnit)
      ? CurrencyUnit.getUnit()
      : { money:'两', grain:'石', cloth:'匹' };
  }

  function declaredLedger(ch) {
    var ledger = global.TM && global.TM.CharacterEconomyLedger;
    return ledger && ledger.isDeclared(ch) ? ledger : null;
  }
  function precise(v) { var value=Number(v)||0;return Math.abs(value)<10?String(Math.round(value*100)/100):Math.round(value).toLocaleString(); }
  function resourceText(amount,unit) {
    var labels=[];['money','grain','cloth'].forEach(function(k){var v=amount&&amount[k];if(typeof v==='number'&&isFinite(v)&&v!==0)labels.push(precise(v)+' '+unit[k]);});
    return labels.length?labels.join('，'):'暂无';
  }
  function renderDeclaredSection(ch,ledger) {
    var pw=ledger.readPrivate(ch),summary=ledger.summarize(ch),funds=ledger.publicAccounts(ch),cfg=ch.economyConfig||{},unit=Object.assign({},_getUnit(),cfg.units||{});
    var html='<div class="char-detail-section"><div class="char-detail-section-title">家计与经手财物 '+renderCourtesyName(ch)+'</div>';
    if(cfg.context)html+='<p style="font-size:0.79rem;line-height:1.8;">'+_escHtml(cfg.context)+'</p>';
    html+='<div style="font-size:0.78rem;color:var(--gold);margin-bottom:6px;">私用钱粮</div>';
    if(!pw.known)html+='<div style="font-size:0.74rem;color:var(--txt-d);">家中钱粮尚未查明。</div>';
    else {
      html+='<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">';
      html+=renderWealthItem('💰',cfg.moneyLabel||'现钱',precise(pw.money)+' '+unit.money,'var(--gold-400)');
      html+=renderWealthItem('🌾','存粮',precise(pw.grain)+' '+unit.grain,'#6aa88a');
      html+=renderWealthItem('🧵','存帛',precise(pw.cloth)+' '+unit.cloth,'#a88a6a');html+='</div>';
    }
    var items=[];
    ['landHoldings','houses','shops','treasures','livestock','investments','familyBusiness'].forEach(function(key){(pw[key]||[]).forEach(function(a){
      var label=a.name||a.location||'家中财物',scope=a.tenure==='family'?'族中共有':a.tenure==='temple'?'寺观所有':a.tenure==='office'?'随职受给':a.tenure==='leased'?'承租经营':a.tenure==='residence'?'寓居·权属待核':'自有';
      var amount=key==='landHoldings'&&typeof a.area==='number'?precise(a.area)+'亩':(typeof a.count==='number'?precise(a.count)+(a.unit||''):'');
      items.push('<div style="margin:3px 0;">'+_escHtml(label)+' · '+_escHtml(scope)+(amount?' · '+_escHtml(amount):'')+(a.note?' — '+_escHtml(a.note):'')+'</div>');
    });});
    (cfg.supportArrangements||[]).forEach(function(a){items.push('<div style="margin:3px 0;">'+_escHtml(a.name||'供养')+' — '+_escHtml(a.note||'')+'</div>');});
    if(items.length)html+='<div style="font-size:0.76rem;line-height:1.7;margin-top:10px;"><div style="color:var(--gold);">田宅与生业</div>'+items.join('')+'</div>';
    var debt=summary.debt,arrears=summary.arrears;
    if(['money','grain','cloth'].some(function(k){return debt[k]||arrears[k];})) {
      html+='<div style="font-size:0.76rem;line-height:1.7;margin-top:10px;color:var(--vermillion-400);">借欠 '+_escHtml(resourceText(debt,unit))+'</div>';
      (pw.debts||[]).forEach(function(d){if(d.status!=='paid')html+='<div style="font-size:0.73rem;color:var(--txt-d);">'+_escHtml(d.creditor||d.label||'借项')+'：'+_escHtml(resourceText(typeof d.amount==='number'?{money:d.amount}:d.amount,unit))+(d.note?' · '+_escHtml(d.note):'')+'</div>';});
      if(['money','grain','cloth'].some(function(k){return arrears[k];}))html+='<div style="font-size:0.73rem;">日用未偿 '+_escHtml(resourceText(arrears,unit))+'</div>';
    }
    if((pw.receivables||[]).length){html+='<div style="font-size:0.76rem;color:var(--gold);margin-top:10px;">应收未到</div>';pw.receivables.forEach(function(r){html+='<div style="font-size:0.73rem;line-height:1.7;">'+_escHtml(r.debtor||r.label||'欠款')+' · '+_escHtml(resourceText(typeof r.amount==='number'?{money:r.amount}:r.amount,unit))+(r.note?' · '+_escHtml(r.note):'')+'</div>';});}
    if(funds.known&&funds.accounts&&funds.accounts.length){
      html+='<div style="font-size:0.76rem;color:var(--gold);margin-top:12px;">经手府库</div>';
      funds.accounts.forEach(function(a){
        var stock={},available={},roles={custodian:'收掌',disburser:'承办支给',oversight:'监临核议'},bindings=a.bindings||[];
        ['money','grain','cloth'].forEach(function(k){stock[k]=a.resources&&a.resources[k]&&a.resources[k].stock;available[k]=a.resources&&a.resources[k]&&a.resources[k].available;});
        var duties=bindings.map(function(b){return(b.title?b.title+' · ':'')+(roles[b.role]||'职掌待核');}).filter(function(v,i,list){return list.indexOf(v)===i;});
        var oversightOnly=bindings.length>0&&bindings.every(function(b){return b.role==='oversight';});
        html+='<div style="font-size:0.74rem;line-height:1.7;padding:6px 0;border-bottom:1px solid var(--border);"><b>'+_escHtml(a.name)+'</b>';
        if(duties.length)html+='<br>'+_escHtml(duties.join('；'));
        html+='<br>库中 '+_escHtml(resourceText(stock,unit))+'<br>簿列可支 '+_escHtml(resourceText(available,unit));
        if(oversightOnly)html+='<br><span style="color:var(--txt-d);">职在监临核议，支给另由收掌官承办。</span>';
        html+='</div>';
      });
      html+='<div style="font-size:0.71rem;color:var(--txt-d);margin-top:4px;">这些钱粮随职掌交割，不入本人家产。</div>';
    } else if(!funds.known)html+='<div style="font-size:0.73rem;color:var(--txt-d);margin-top:10px;">经手府库的簿册尚未齐备。</div>';
    var plan=(cfg.incomeStreams||[]).map(function(s){return{label:s.label||'生计进项',amount:s.monthly||s.annual,period:s.monthly?'月':'年'};});
    var payroll=ledger.payroll(ch,30);if(payroll.known&&['money','grain','cloth'].some(function(k){return payroll.due&&payroll.due[k]>0;}))plan.unshift({label:'应给俸料',amount:payroll.due,period:'月'});
    if(plan.length){html+='<div style="font-size:0.76rem;color:var(--gold);margin-top:10px;">常年进项</div>';plan.forEach(function(s){html+='<div style="font-size:0.73rem;line-height:1.7;">'+_escHtml(s.label)+' · 每'+s.period+' '+_escHtml(resourceText(s.amount,unit))+'</div>';});}
    var last=ch.economyLedger&&ch.economyLedger.lastSettlement;
    if(last){html+='<div style="font-size:0.76rem;color:var(--gold);margin-top:10px;">近'+precise(last.periodDays)+'日收支</div><div style="font-size:0.73rem;line-height:1.7;">收入 '+_escHtml(resourceText(last.income,unit))+'<br>支出 '+_escHtml(resourceText(last.expense,unit))+'</div>';}
    else if((cfg.expenseStreams||[]).length){html+='<div style="font-size:0.76rem;color:var(--gold);margin-top:10px;">家中常支</div>';cfg.expenseStreams.forEach(function(s){html+='<div style="font-size:0.73rem;line-height:1.7;">'+_escHtml(s.label||'家用')+' · 每'+(s.monthly?'月':'年')+' '+_escHtml(resourceText(s.monthly||s.annual,unit))+'</div>';});}
    html+='<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px;">'+renderFameSeal(ch.resources&&ch.resources.fame)+renderVirtueBadge(ch.resources&&ch.resources.virtueMerit,ch.resources&&ch.resources.virtueStage)+'</div>';
    html+='</div>';return html;
  }

  // ─── 名望 印章 ───
  function _turnsForMonthsLocal(months) {
    if (typeof global.turnsForMonths === 'function') return global.turnsForMonths(months);
    var dpv = (typeof global._getDaysPerTurn === 'function') ? global._getDaysPerTurn() : 30;
    return Math.max(1, Math.ceil((months * 30) / Math.max(1, dpv)));
  }

  function renderFameSeal(fame) {
    fame = fame || 0;
    var absF = Math.abs(fame);
    var label, color, bg;
    if (fame >= 70) {
      label = '名重天下'; color = '#c77b40'; bg = 'rgba(199,123,64,0.15)';
    } else if (fame >= 40) {
      label = '有名望'; color = 'var(--gold-400)'; bg = 'rgba(184,154,83,0.15)';
    } else if (fame >= 10) {
      label = '略有声望'; color = 'var(--gold-300)'; bg = 'rgba(218,195,121,0.12)';
    } else if (fame >= -10) {
      label = '寂寂无名'; color = 'var(--txt-d)'; bg = 'rgba(107,93,79,0.1)';
    } else if (fame >= -40) {
      label = '薄有恶声'; color = 'var(--amber-600)'; bg = 'rgba(138,109,43,0.15)';
    } else if (fame >= -70) {
      label = '声名狼藉'; color = 'var(--vermillion-400)'; bg = 'rgba(192,64,48,0.15)';
    } else {
      label = '万世骂名'; color = 'var(--vermillion-500)'; bg = 'rgba(139,46,37,0.2)';
    }
    // 圆形印章
    return '<div style="display:flex;align-items:center;gap:8px;">'+
      '<div style="width:52px;height:52px;border-radius:50%;'+
        'background:' + bg + ';border:2px solid ' + color + ';'+
        'display:flex;align-items:center;justify-content:center;'+
        'font-size:0.72rem;color:' + color + ';text-align:center;line-height:1.2;'+
        'transform:rotate(-6deg);font-family:\'Songti SC\',\'SimSun\',serif;">'+
        '名<br>望'+
      '</div>'+
      '<div>'+
        '<div style="font-size:0.85rem;color:' + color + ';font-weight:600;">' + label + '</div>'+
        '<div style="font-size:0.74rem;color:var(--txt-d);">' + (fame > 0 ? '+' : '') + Math.round(fame) + ' / ±100</div>'+
      '</div></div>';
  }

  // ─── 六阶贤能 ───
  function renderVirtueBadge(merit, stage) {
    merit = merit || 0;
    stage = stage || 1;
    var names = ['未识','有闻','清誉','儒望','朝宗','师表'];
    var thresholds = [0, 50, 150, 300, 500, 800];
    var name = names[stage - 1] || '未识';
    var nextMin = thresholds[stage] || null;
    var progress = nextMin ? Math.round((merit - (thresholds[stage-1]||0)) / (nextMin - (thresholds[stage-1]||0)) * 100) : 100;
    var colors = ['var(--ink-300)','#9d917d','var(--gold-300)','var(--gold-400)','var(--gold-500)','#c77b40'];
    var color = colors[stage - 1] || colors[0];

    var html = '<div style="padding:0.5rem 0.7rem;background:rgba(184,154,83,0.06);border:1px solid ' + color + ';border-radius:4px;">';
    html += '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">';
    html += '<div><span style="font-size:0.85rem;color:' + color + ';font-weight:600;letter-spacing:0.05em;">' + name + '</span>'+
            '<span style="font-size:0.7rem;color:var(--txt-d);margin-left:6px;">第 ' + stage + ' 阶</span></div>';
    html += '<span style="font-size:0.74rem;color:var(--txt);">' + Math.round(merit) + ' 点</span>';
    html += '</div>';
    // 六个圆点
    html += '<div style="display:flex;gap:3px;">';
    for (var i = 1; i <= 6; i++) {
      var c = i <= stage ? color : 'var(--bg-3)';
      html += '<div style="flex:1;height:4px;background:' + c + ';border-radius:2px;"></div>';
    }
    html += '</div>';
    if (nextMin) {
      html += '<div style="font-size:0.7rem;color:var(--txt-d);margin-top:3px;">升第 ' + (stage+1) + ' 阶需 ' + nextMin + ' 点（' + progress + '%）</div>';
    }
    html += '</div>';
    return html;
  }

  // ─── 健康/压力 进度条 ───
  function renderBar(label, value, max, colorFn) {
    value = Math.round(value || 0);
    max = max || 100;
    var pct = Math.max(0, Math.min(100, value / max * 100));
    var color = colorFn ? colorFn(value) : 'var(--gold-400)';
    return '<div style="margin-bottom:6px;">'+
      '<div style="display:flex;justify-content:space-between;font-size:0.72rem;color:var(--txt-d);margin-bottom:2px;">'+
        '<span>' + label + '</span><span style="color:var(--txt);">' + value + '/' + max + '</span></div>'+
      '<div style="height:6px;background:var(--bg-3);border-radius:3px;overflow:hidden;">'+
        '<div style="height:100%;width:' + pct + '%;background:' + color + ';transition:width 0.3s;"></div>'+
      '</div></div>';
  }

  // ─── 私产展示（领袖=内帑/私库三列 · 其他=五大类）───
  function renderPrivateWealth(pw, hiddenWealth, canSeeHidden) {
    if (!pw) return '';
    var html = '';
    var U = _getUnit();
    if (pw.isNeitang) {
      // 领袖：私库 = 内帑（money/grain/cloth 三列·与帑廪同单位）
      var _prefix = (pw.leaderScope === 'emperor') ? '内帑·' : '私库·';
      var _moneyLbl = (U.money === '两') ? '银' : U.money;
      html += '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px;">';
      html += renderWealthItem('💰', _prefix + _moneyLbl, fmtMoney(pw.money || 0) + ' ' + U.money, 'var(--gold-400)');
      html += renderWealthItem('🌾', _prefix + '粮', fmtMoney(pw.grain || 0) + ' ' + U.grain, '#6aa88a');
      html += renderWealthItem('🧵', _prefix + '布', fmtMoney(pw.cloth || 0) + ' ' + U.cloth, '#a88a6a');
      html += '</div>';
    } else {
      var _moneyLbl2 = (U.money === '两') ? '现银' : ('现' + U.money);
      html += '<div style="display:grid;grid-template-columns:repeat(5,1fr);gap:4px;">';
      // 现金（朝代单位）
      html += renderWealthItem('💰', _moneyLbl2, fmtMoney(pw.money || 0) + ' ' + U.money, 'var(--gold-400)',
        pw.money < 0 ? 'var(--vermillion-400)' : null);
      // 禾穗（田亩）
      html += renderWealthItem('🌾', '田亩', (pw.land||0).toLocaleString() + ' 亩', '#6aa88a');
      // 珍宝（估值用 money 单位）
      html += renderWealthItem('💎', '珍宝', fmtMoney(pw.treasure || 0) + ' ' + U.money, '#a88a6a');
      // 奴婢
      html += renderWealthItem('👥', '僮仆', (pw.slaves || 0) + ' 人', '#8a7060');
      // 商铺（估值用 money 单位）
      html += renderWealthItem('🏪', '商铺', fmtMoney(pw.commerce || 0) + ' ' + U.money, 'var(--gold-300)');
      html += '</div>';
    }

    // 隐匿藏款（仅当玩家监察力度足够或为玩家自己的角色）
    if (canSeeHidden && hiddenWealth > 0) {
      html += '<div style="margin-top:6px;padding:6px 10px;background:rgba(139,46,37,0.1);border-left:3px solid var(--vermillion-400);border-radius:3px;font-size:0.74rem;">'+
        '<span style="color:var(--vermillion-400);">⚠ 隐匿藏款</span> '+
        '<span style="color:var(--txt);">约 ' + fmtMoney(hiddenWealth) + ' ' + U.money + '</span>'+
        '<span style="color:var(--txt-d);font-size:0.7rem;margin-left:4px;">（监察已察觉）</span>'+
        '</div>';
    }
    return html;
  }

  function renderWealthItem(icon, label, value, color, overrideColor) {
    var textColor = overrideColor || color;
    return '<div style="padding:5px 4px;background:var(--bg-2);border-radius:3px;text-align:center;border-top:2px solid ' + color + ';">'+
      '<div style="font-size:1.1rem;margin-bottom:2px;">' + icon + '</div>'+
      '<div style="font-size:0.7rem;color:var(--txt-d);">' + label + '</div>'+
      '<div style="font-size:0.74rem;color:' + textColor + ';font-weight:500;margin-top:2px;">' + value + '</div>'+
      '</div>';
  }

  // ─── 公库（只读镜像）───
  function renderPublicTreasury(pt) {
    if (!pt) return '';
    var U = _getUnit();
    // 领袖公库 = 帑廪/国库（money/grain/cloth 三列·与帑廪同单位）
    if (pt.isGuoku) {
      var _isEmp = (pt.leaderScope === 'emperor');
      var _title = _isEmp ? '公库（帑廪 · 国帑）'
                          : '公库（' + (pt.factionName || '势力') + '·国库）';
      var _lblPrefix = _isEmp ? '帑廪·' : '国库·';
      var _src = _isEmp ? '只读镜像 · 国库三账（GM.guoku）'
                        : '只读镜像 · ' + (pt.factionName || '') + '.treasury';
      var _mLbl = (U.money === '两') ? '银' : U.money;
      return '<div style="padding:8px 10px;background:rgba(184,154,83,0.08);border-left:3px solid var(--gold-d);border-radius:3px;margin-bottom:8px;">'+
        '<div style="font-size:0.76rem;color:var(--gold);margin-bottom:6px;">' + _escHtml(_title) + '</div>'+
        '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px;">'+
          renderWealthItem('💰', _lblPrefix + _mLbl, fmtMoney(pt.balance || 0) + ' ' + U.money, 'var(--gold-400)') +
          renderWealthItem('🌾', _lblPrefix + '粮', fmtMoney(pt.grain || 0) + ' ' + U.grain, '#6aa88a') +
          renderWealthItem('🧵', _lblPrefix + '布', fmtMoney(pt.cloth || 0) + ' ' + U.cloth, '#a88a6a') +
        '</div>'+
        '<div style="font-size:0.7rem;color:var(--txt-d);margin-top:4px;">' + _escHtml(_src) + '</div>'+
        '</div>';
    }
    // 岗位公库
    if (pt.linkedPost && !pt.linkedRegion) {
      return '<div style="padding:6px 10px;background:rgba(184,154,83,0.08);border-left:3px solid var(--gold-d);border-radius:3px;margin-bottom:8px;">'+
        '<div style="display:flex;justify-content:space-between;align-items:center;">'+
          '<span style="font-size:0.76rem;color:var(--gold);">官职公库（' + _escHtml(pt.linkedPost) + '）</span>'+
          '<span style="font-size:0.8rem;color:var(--txt);font-weight:500;">' + fmtMoney(pt.balance || 0) + ' ' + U.money + '</span>'+
        '</div>'+
        '<div style="font-size:0.7rem;color:var(--txt-d);margin-top:2px;">只读镜像 · 岗位 publicTreasury</div>'+
        '</div>';
    }
    // 区域公库
    if (!pt.linkedRegion) return '';
    var deficitNote = pt.lastHandoverDeficit > 0 ?
      '<div style="font-size:0.7rem;color:var(--vermillion-400);margin-top:2px;">⚠ 前任留空 ' + fmtMoney(pt.lastHandoverDeficit) + ' ' + U.money + '</div>' : '';
    return '<div style="padding:6px 10px;background:rgba(184,154,83,0.08);border-left:3px solid var(--gold-d);border-radius:3px;margin-bottom:8px;">'+
      '<div style="display:flex;justify-content:space-between;align-items:center;">'+
        '<span style="font-size:0.76rem;color:var(--gold);">公库（绑定：' + _escHtml(pt.linkedRegion) + '）</span>'+
        '<span style="font-size:0.8rem;color:var(--txt);font-weight:500;">' + fmtMoney(pt.balance || 0) + ' ' + U.money + '</span>'+
      '</div>'+
      '<div style="font-size:0.7rem;color:var(--txt-d);margin-top:2px;">只读镜像 · 实际在地方 fiscal 中</div>'+
      deficitNote +
      '</div>';
  }

  // ─── 本月流水 ───
  function renderTickSummary(ch) {
    var inc = ch._lastTickIncome || {};
    var exp = ch._lastTickExpense || {};
    var incLabels = {
      salary:'俸禄', salaryGrain:'俸米', imperialReward:'赏赐',
      commerce:'经营', rent:'田租', bribes:'贿赂', embezzle:'挪用',
      extortion:'勒索', inheritance:'继承', tributeShare:'贡分',
      examReward:'科举赏', templeDonation:'香火', militaryReward:'军功',
      personalTribute:'投献'
    };
    var expLabels = {
      livingCost:'生活', servants:'家仆', socialFee:'迎送', feasts:'宴饮',
      estate:'宅第', patronage:'驭下', clanSupport:'扶亲',
      religiousOffering:'香火', education:'教子', medicine:'医药',
      fines:'罚款', lifeEvents:'婚丧', debtInterest:'息钱', gambling:'赌博'
    };
    var incTotal = 0, expTotal = 0;
    for (var ik in inc) incTotal += inc[ik];
    for (var ek in exp) expTotal += exp[ek];
    var net = incTotal - expTotal;
    var netColor = net >= 0 ? '#6aa88a' : 'var(--vermillion-400)';

    var html = '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:0.74rem;">';

    // 收入
    html += '<div style="background:var(--bg-2);padding:6px 8px;border-radius:3px;border-top:2px solid #6aa88a;">';
    html += '<div style="color:#6aa88a;font-weight:600;margin-bottom:3px;">本月收入 ' + fmtMoney(incTotal) + '</div>';
    var incKeys = Object.keys(inc).filter(function(k) { return inc[k] > 0; });
    if (incKeys.length > 0) {
      incKeys.slice(0, 5).forEach(function(k) {
        var isCorr = (k === 'bribes' || k === 'embezzle' || k === 'extortion');
        html += '<div style="display:flex;justify-content:space-between;font-size:0.7rem;color:' + (isCorr ? 'var(--vermillion-400)' : 'var(--txt-d)') + ';">'+
          '<span>' + (incLabels[k]||k) + '</span>'+
          '<span>' + fmtMoney(inc[k]) + '</span></div>';
      });
    } else {
      html += '<div style="color:var(--txt-d);">—</div>';
    }
    html += '</div>';

    // 支出
    html += '<div style="background:var(--bg-2);padding:6px 8px;border-radius:3px;border-top:2px solid var(--vermillion-400);">';
    html += '<div style="color:var(--vermillion-400);font-weight:600;margin-bottom:3px;">本月支出 ' + fmtMoney(expTotal) + '</div>';
    var expKeys = Object.keys(exp).filter(function(k) { return exp[k] > 0; });
    if (expKeys.length > 0) {
      expKeys.slice(0, 5).forEach(function(k) {
        html += '<div style="display:flex;justify-content:space-between;font-size:0.7rem;color:var(--txt-d);">'+
          '<span>' + (expLabels[k]||k) + '</span>'+
          '<span>' + fmtMoney(exp[k]) + '</span></div>';
      });
    } else {
      html += '<div style="color:var(--txt-d);">—</div>';
    }
    html += '</div>';

    html += '</div>';

    // 净值
    var _U = _getUnit();
    html += '<div style="margin-top:4px;padding:3px 8px;background:var(--bg-2);border-radius:3px;font-size:0.74rem;display:flex;justify-content:space-between;">'+
      '<span style="color:var(--txt-d);">本月净余</span>'+
      '<span style="color:' + netColor + ';font-weight:600;">' + (net > 0 ? '+' : '') + fmtMoney(net) + ' ' + _U.money + '</span>'+
      '</div>';
    return html;
  }

  // ─── 字（courtesy name）展示 ───
  function renderCourtesyName(ch) {
    if (!ch.zi) return '';
    return '<span style="color:var(--gold-l);font-style:italic;font-size:0.78rem;margin-left:8px;">字「' + _escHtml(ch.zi) + '」</span>';
  }

  // ═════════════════════════════════════════════════════════════
  // 主渲染：整段"资源"区块
  // ═════════════════════════════════════════════════════════════

  function renderCharResourcesSection(ch) {
    if (!ch) return '';
    var ledger = declaredLedger(ch);
    if (ledger) return renderDeclaredSection(ch, ledger);
    if (typeof CharEconEngine !== 'undefined') {
      try { CharEconEngine.ensureCharResources(ch); } catch(_){}
      try { CharEconEngine.updatePublicTreasuryMirror(ch); } catch(_){}
    }
    if (!ch.resources) return '';

    var r = ch.resources;
    var canSeeHidden = (GM.corruption && GM.corruption.supervision &&
                        GM.corruption.supervision.level >= 60) || ch.isPlayer ||
                       ch._hiddenWealthKnown === true;   // 派员查案结案后·其家产底细入案卷(第六轮③)

    var html = '<div class="char-detail-section">'+
      '<div class="char-detail-section-title">资源 · 六柄 ' + renderCourtesyName(ch) + '</div>';

    // 公库（皇帝=帑廪3列 / 官员=岗位公库 / 地方官=区域公库）
    if (r.publicTreasury && (r.publicTreasury.isGuoku || r.publicTreasury.linkedPost || r.publicTreasury.linkedRegion)) {
      html += renderPublicTreasury(r.publicTreasury);
    }

    // 私产（领袖=内帑/私库3列 / 其他=五大类）
    var pwLabel = '私产';
    if (r.privateWealth && r.privateWealth.isNeitang) {
      pwLabel = (r.privateWealth.leaderScope === 'emperor') ? '私库（内帑）'
              : '私库（' + (r.privateWealth.factionName || '领袖') + '·私府）';
    }
    html += '<div style="font-size:0.74rem;color:var(--txt-d);margin-bottom:4px;">' + _escHtml(pwLabel) + '</div>';
    html += renderPrivateWealth(r.privateWealth, r.hiddenWealth, canSeeHidden);

    // 名望 + 贤能（两栏）
    html += '<div style="display:grid;grid-template-columns:1fr 1.2fr;gap:8px;margin-top:10px;">';
    html += '<div>';
    html += '<div style="font-size:0.74rem;color:var(--txt-d);margin-bottom:4px;">名望</div>';
    html += renderFameSeal(r.fame);
    html += '</div>';
    html += '<div>';
    html += '<div style="font-size:0.74rem;color:var(--txt-d);margin-bottom:4px;">贤能</div>';
    html += renderVirtueBadge(r.virtueMerit, r.virtueStage);
    html += '</div>';
    html += '</div>';

    // 健康 + 压力（两栏）
    html += '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px;">';
    html += renderBar('健康', ch.health || 70, 100, function(v) {
      return v > 70 ? '#6aa88a' : v > 40 ? 'var(--gold-400)' : 'var(--vermillion-400)';
    });
    html += renderBar('压力', ch.stress || 20, 100, function(v) {
      return v < 30 ? '#6aa88a' : v < 60 ? 'var(--amber-400)' : 'var(--vermillion-400)';
    });
    html += '</div>';

    // integrity（仅演义模式或监察强时）
    var mode = (typeof P !== 'undefined' && P.conf && P.conf.gameMode) || 'light-history';
    if (mode === 'romance' || (GM.corruption && GM.corruption.supervision && GM.corruption.supervision.level > 50)) {
      var intg = ch.integrity || 50;
      var intgColor = intg > 75 ? '#6aa88a' : intg > 50 ? 'var(--gold)' : intg > 30 ? 'var(--amber-400)' : 'var(--vermillion-400)';
      html += '<div style="margin-top:8px;padding:4px 8px;background:var(--bg-2);border-radius:3px;display:flex;justify-content:space-between;font-size:0.74rem;">'+
        '<span style="color:var(--txt-d);">廉洁度</span>'+
        '<span style="color:' + intgColor + ';">' + Math.round(intg) + ' / 100</span>'+
        '</div>';
    }

    // 阶层标签
    if (ch.socialClass) {
      var classLabels = {
        imperial:'皇族', noble:'勋贵', civilOfficial:'文官', militaryOfficial:'武官',
        merchant:'商人', landlord:'地主', clergy:'僧道', commoner:'平民'
      };
      html += '<div style="margin-top:6px;padding:2px 8px;background:var(--bg-2);border-radius:3px;display:inline-block;font-size:0.7rem;color:var(--gold-l);">'+
        '阶层：' + (classLabels[ch.socialClass] || ch.socialClass) + '</div>';
    }

    // 本月流水
    if (ch._lastTickIncome || ch._lastTickExpense) {
      html += '<div style="margin-top:10px;">'+
        '<div style="font-size:0.74rem;color:var(--txt-d);margin-bottom:4px;">本月流水</div>';
      html += renderTickSummary(ch);
      html += '</div>';
    }

    // 动作按钮（若是官员且有人可以被抄家）
    if (ch.officialTitle && !ch.retired && !ch.dead) {
      html += '<div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap;">';
      if (canSeeHidden || ch.integrity < 40) {
        html += '<button class="bt bs bsm" style="border-color:var(--vermillion-400);color:var(--vermillion-400);" '+
          'onclick="_charConfiscate(\'' + _escHtml(ch.name) + '\')">⚔ 抄家</button>';
      }
      html += '<button class="bt bs bsm" onclick="_charInspect(\'' + _escHtml(ch.name) + '\')">🔍 派员查案</button>';
      html += '</div>';
    }

    html += '</div>';
    return html;
  }

  // ─── 抄家动作 ───
  // 裁判开着，下面两个按钮只下令（tm-player-orders.js）；照旧时返回 null
  function _confiscateOrder(ch, o) {
    var PO = typeof TM !== 'undefined' && TM.PlayerOrders, deep = o.intensity >= 0.8 ? '穷究' : o.intensity <= 0.4 ? '略查' : '照例';
    return PO ? PO.take({ act: 'char.confiscate', label: '抄没', set: ch.id || ch.name, text: '着抄没' + ch.name + '家产' + (o.includeClan ? '，株连亲族' : '') + '，入' + (o.destination === 'neitang' ? '内帑' : '帑廪') + '。',
      facts: [['抄谁', PO.ref('char', ch)], ['查到多深', deep + '（' + o.intensity + '）'], ['株连亲族', o.includeClan ? '是' : '否'], ['入哪一库', o.destination === 'neitang' ? '内帑' : '帑廪']] }) : null;
  }
  function _charConfiscate(charName) {
    if (typeof CharEconEngine === 'undefined') return;
    var ch = (GM.chars || []).find(function(c) { return c.name === charName; });
    if (!ch) return;
    var declared = declaredLedger(ch);
    if (declared) {
      var unit = Object.assign({}, _getUnit(), ch.economyConfig && ch.economyConfig.units || {});
      var summary = declared.summarize(ch);
      var body = '<div style="padding:1rem;line-height:1.8;">点验私存钱粮：' + _escHtml(resourceText(summary.stock, unit)) + '。<br>田宅、铺产另行登记，未变卖不折作现钱；经手公库不在本人家产之内。<br><label>查验程度 <select id="confIntensity"><option value="0.3">据现存簿契</option><option value="0.6" selected>勘合保人证言</option><option value="1">逐项深入查验</option></select></label></div>';
      if (typeof openGenericModal === 'function') openGenericModal('籍没 · ' + ch.name, body, function() {
        var opts = {intensity:Number((document.getElementById('confIntensity')||{}).value)||0.6,destination:'guoku'};
        var result = _confiscateOrder(ch, opts) || CharEconEngine.confiscate(ch, opts);
        if (!result.ordered && typeof toast === 'function') toast(result.success ? '已入官：' + resourceText(result.recovered,unit) + '；田宅另附簿册' : result.reason);
        if (typeof closeGenericModal === 'function') closeGenericModal();
      });
      return;
    }
    var visible = (ch.resources.privateWealth.money || 0) +
                  (ch.resources.privateWealth.land || 0) * 5 +
                  (ch.resources.privateWealth.treasure || 0) +
                  (ch.resources.privateWealth.commerce || 0);
    var html = '<div style="padding:1rem;">'+
      '<h4 style="color:var(--vermillion-400);margin-bottom:0.6rem;">抄没' + _escHtml(charName) + '</h4>'+
      '<p style="font-size:0.82rem;line-height:1.6;color:var(--txt);margin-bottom:0.8rem;">'+
        '明显家产：' + fmtMoney(visible) + ' 两。'+
        '隐匿藏款需深挖（intensity 越高越多）。'+
      '</p>'+
      '<div style="margin-bottom:0.6rem;">'+
        '<label style="font-size:0.78rem;display:block;margin-bottom:4px;">intensity（挖掘强度 0.3-1.0）</label>'+
        '<input id="confIntensity" type="number" min="0.3" max="1.0" step="0.1" value="0.6" style="width:100%;padding:5px 8px;">'+
      '</div>'+
      '<div style="margin-bottom:0.6rem;">'+
        '<label style="display:flex;align-items:center;gap:6px;font-size:0.78rem;">'+
          '<input id="confClan" type="checkbox"> 株连亲族'+
        '</label>'+
      '</div>'+
      '<div style="margin-bottom:0.6rem;">'+
        '<label style="font-size:0.78rem;display:block;margin-bottom:4px;">归入</label>'+
        '<select id="confDest" style="width:100%;padding:5px 8px;">'+
          '<option value="neitang">内帑（典例）</option>'+
          '<option value="guoku">帑廪</option>'+
        '</select>'+
      '</div></div>';
    if (typeof openGenericModal === 'function') {
      openGenericModal('抄家 · ' + charName, html, function() {
        var intensity = Number((document.getElementById('confIntensity')||{}).value) || 0.6;
        var includeClan = !!(document.getElementById('confClan')||{}).checked;
        var dest = (document.getElementById('confDest')||{}).value || 'neitang';
        var opts = { intensity: intensity, includeClan: includeClan, destination: dest };
        var r = _confiscateOrder(ch, opts) || CharEconEngine.confiscate(ch, opts);
        if (r.ordered) { /* 裁判开着：令已下，抄出多少等推演 */ }
        else if (r.success) {
          if (typeof toast === 'function') toast('抄没 ' + Math.round(r.total/10000) + ' 万两');
        } else {
          if (typeof toast === 'function') toast('未成：' + r.reason);
        }
        if (typeof closeGenericModal === 'function') closeGenericModal();
        // 刷新面板
        var ov = document.getElementById('_charDetailOv');
        if (ov && ov.classList.contains('open') && typeof openCharDetail === 'function') {
          openCharDetail(charName);
        }
        if (typeof renderTopBarVars === 'function') renderTopBarVars();
      });
    }
  }

  function _charInspect(charName) {
    var PO = typeof TM !== 'undefined' && TM.PlayerOrders;
    if (PO && PO.take({ act: 'char.inspect', label: '查案', set: charName, text: '着派员查' + charName + '有无贪赃不法。', facts: [['查谁', PO.person(charName)]] })) return;
    if (!GM._charInvestigations) GM._charInvestigations = [];
    // 同一案主已有查案之员在途则不重派（结案由 CharEconEngine.tickInvestigations 到期回报）
    var _pending = GM._charInvestigations.some(function (v) { return v && v.target === charName && (!v.status || v.status === 'pending'); });
    if (_pending) {
      if (typeof toast === 'function') toast('已有查案之员在途：' + charName);
      return;
    }
    if (typeof toast === 'function') toast('派员查案：' + charName + ' 数回合后返回');
    GM._charInvestigations.push({
      target: charName, startTurn: GM.turn, returnTurn: GM.turn + _turnsForMonthsLocal(3), status: 'pending'
    });
  }

  // ═════════════════════════════════════════════════════════════
  // 导出
  // ═════════════════════════════════════════════════════════════

  global.renderCharResourcesSection = renderCharResourcesSection;
  global._charConfiscate = _charConfiscate;
  global._charInspect = _charInspect;

  console.log('[charEcon-ui] 角色资源 UI 已加载：6 资源展示 + 抄家 + 派员');

})(typeof window !== 'undefined' ? window : this);
