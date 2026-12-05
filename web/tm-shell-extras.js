// @ts-check
/// <reference path="types.d.ts" />
// ============================================================
// tm-shell-extras.js — preview-shell v7.1 shell 面板注入
// 为左右抽屉补充预览中独有的面板（边患/学派/物价/典藏/宫殿/祭祀/监察/宫廷日程/朝代主题等）
// 依赖 GM / P 但提供 fallback 静态内容（数据缺失时仍有样式）
// ============================================================

(function(){
  function $(id){ return document.getElementById(id); }
  function esc(s){
    if (s == null) return '';
    // 对象 → 尝试取常见文本字段·否则返空（避免"[object Object]"）
    if (typeof s === 'object') {
      if (s.name) s = s.name;
      else if (s.label) s = s.label;
      else if (s.value) s = s.value;
      else if (s.text) s = s.text;
      else if (s.type) s = s.type;
      else return '';
    }
    return String(s).replace(/[&<>"]/g, function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});
  }
  function num(n){ n=Number(n)||0; if(Math.abs(n)>=10000) return (n/10000).toFixed(1).replace(/\.0$/,'')+'万'; if(Math.abs(n)>=1000) return (n/1000).toFixed(1).replace(/\.0$/,'')+'千'; return String(Math.round(n)); }

  // ─────────────────────── 左抽屉 shell extras ───────────────────────
  window._renderShellExtrasLeft = function(gl){
    if (!gl || typeof GM === 'undefined' || !GM.running) return;

    // 1. 朝代主题
    var dyn = document.createElement('div');
    dyn.className = 'gs-panel p-dyn';
    dyn.setAttribute('data-panel-key','dyn');
    var _phase='衰 期', _phaseTxt='魏阉初除·党争未息·外虏压境·天象示警';
    if (GM.eraState) {
      var _dp = GM.eraState.dynastyPhase || 'peak';
      var _phaseMap = { founding:'草创·', rising:'兴 期', peak:'盛 世', stable:'守 成', decline:'衰 期', collapse:'末 路' };
      _phase = _phaseMap[_dp] || '守 成';
      if (GM.eraState.contextDescription) _phaseTxt = GM.eraState.contextDescription;
    }
    dyn.innerHTML = '<div class="gs-panel-hdr"><div class="gs-panel-title">朝 代 主 题</div><span class="gs-panel-cnt">'+esc(_phase.replace(/\s+/g,''))+'</span></div>'
      + '<div class="gs-dyn-arc"><span class="phase">'+esc(_phase)+'</span>'+esc(_phaseTxt)+'</div>';
    gl.appendChild(dyn);

    // 2. 四时物候
    var wp = document.createElement('div');
    wp.className = 'gs-panel p-weather';
    wp.setAttribute('data-panel-key','weather');
    var _dateForWeather = (typeof calcDateFromTurn === 'function') ? calcDateFromTurn(GM.turn || 1) : null;
    var _mon = (_dateForWeather && (_dateForWeather.lunarMonth || _dateForWeather.solarMonth)) || (((GM.turn||1)-1)%12)+1;
    var _weather=typeof _tmSeasonFromDate==='function'?_tmSeasonFromDate(_dateForWeather):{season:'',name:'',description:''};
    var _seas=_weather.season,_seasTxt=_weather.name,_seasDesc=_weather.description;
    var _disasterTxt = '风调雨顺';
    if (GM.activeDisasters && GM.activeDisasters.length) _disasterTxt = (GM.activeDisasters[0].name || GM.activeDisasters[0].type || '异常');
    wp.innerHTML = '<div class="gs-panel-hdr"><div class="gs-panel-title">四 时 物 候</div><span class="gs-panel-cnt">'+_seasTxt+'</span></div>'
      + '<div class="gs-weather-panel"><div class="gs-season-disc" data-season="'+_seas+'"></div>'
      + '<div class="gs-season-info">'
      + '<div class="gs-season-row"><span class="k">天象</span><span class="v">'+esc(_disasterTxt)+'</span></div>'
      + '<div class="gs-season-row"><span class="k">物候</span><span class="v">'+_seasDesc+'</span></div>'
      + '<div class="gs-season-row"><span class="k">月</span><span class="v">第'+_mon+'月</span></div>'
      + '</div></div>';
    gl.appendChild(wp);

    // 2.5 势力格局
    if (GM.facs && GM.facs.length){
      var fp2 = document.createElement('div');
      fp2.className='gs-panel p-fac';
      fp2.setAttribute('data-panel-key','fac');
      var _fHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">势 力 格 局</div><span class="gs-panel-cnt">'+GM.facs.length+'</span></div>';
      GM.facs.slice(0,8).forEach(function(f){
        var att = f.attitude || '中立';
        var attCls='neutral', fCls='f-neutral';
        if (/友好|联盟/.test(att)){ attCls='friend'; fCls='f-friend'; }
        else if (/敌对|交战|敌视/.test(att)){ attCls='hostile'; fCls='f-hostile'; }
        else if (/附属|宗主|朝贡/.test(att)){ attCls='vassal'; fCls='f-vassal'; }
        if (f.isPlayer) fCls='f-self';
        _fHtml += '<div class="gs-fac-row '+fCls+'" onclick="if(typeof viewFac===\'function\')viewFac(\''+esc(f.name)+'\');else if(typeof openFacPanel===\'function\')openFacPanel();">'
          + '<span class="gs-fac-color"></span>'
          + '<div class="gs-fac-info"><div class="gs-fac-name">'+esc(f.name)+'</div>'
          + '<div class="gs-fac-leader">'+esc((f.leader||'')+(f.territory?' · '+f.territory:''))+'</div></div>'
          + '<span class="gs-fac-att '+attCls+'">'+esc(att)+'</span>'
          + '<span class="gs-fac-str">'+(f.strength||50)+'</span></div>';
      });
      fp2.innerHTML=_fHtml;
      gl.appendChild(fp2);
    }

    // 2.6 党派纷争
    if (GM.parties && GM.parties.length){
      var pp2 = document.createElement('div');
      pp2.className='gs-panel p-party';
      pp2.setAttribute('data-panel-key','party');
      var _pHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">党 派 纷 争</div><span class="gs-panel-cnt">'+GM.parties.length+'</span></div>';
      var _partyColors = ['var(--celadon-400,#7eb8a7)','var(--purple-400,#8e6aa8)','var(--indigo-400,#5a6fa8)','var(--amber-400,#c9a045)','var(--gold-400)'];
      GM.parties.slice(0,6).forEach(function(p, pi){
        var inf = p.influence||0;
        _pHtml += '<div class="gs-party-row" onclick="if(typeof openPartyDetailPanel===\'function\')openPartyDetailPanel();">'
          + '<span class="gs-party-name">'+esc(p.name)+'</span>'
          + '<span class="gs-party-infl"><span class="gs-party-bar"><span class="gs-party-fill" style="width:'+Math.min(100,inf)+'%;background:'+_partyColors[pi%5]+';"></span></span>'
          + '<span class="gs-party-val">'+Math.round(inf)+'</span></span></div>';
      });
      pp2.innerHTML=_pHtml;
      gl.appendChild(pp2);
    }

    // 2.7 阶层动静
    if (GM.classes && GM.classes.length){
      var cp3 = document.createElement('div');
      cp3.className='gs-panel p-class';
      cp3.setAttribute('data-panel-key','class');
      var _cHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">阶 层 动 静</div><span class="gs-panel-cnt">'+GM.classes.length+'</span></div>';
      var _classColors = {'士':'var(--gold-400)','农':'var(--celadon-400,#7eb8a7)','工':'var(--amber-400,#c9a045)','商':'var(--indigo-400,#5a6fa8)','军':'var(--vermillion-400)','宗':'var(--purple-400,#8e6aa8)'};
      GM.classes.forEach(function(c){
        var _mood = (c.loyalty||c.mood||50)>65 ? 'stable' : (c.loyalty||c.mood||50)>40 ? 'unrest' : 'angry';
        var _moodTxt = _mood === 'stable' ? '安' : _mood === 'unrest' ? '躁' : '怨';
        var _icon = c.name ? c.name.charAt(0) : '?';
        var _col = _classColors[_icon] || 'var(--gold-400)';
        _cHtml += '<div class="gs-class-row" onclick="if(typeof openClassDetailPanel===\'function\')openClassDetailPanel();">'
          + '<span class="gs-class-icon" style="--c-c:'+_col+';">'+esc(_icon)+'</span>'
          + '<span class="gs-class-name">'+esc(c.name)+'</span>'
          + '<span class="gs-class-pop">'+(c.populationPct||c.percent||'?')+'%</span>'
          + '<span class="gs-class-mood '+_mood+'">'+_moodTxt+'</span></div>';
      });
      cp3.innerHTML=_cHtml;
      gl.appendChild(cp3);
    }

    // 2.8 军事要务
    if (GM.armies && GM.armies.length){
      var mp2 = document.createElement('div');
      mp2.className='gs-panel p-army';
      mp2.setAttribute('data-panel-key','army');
      var _mHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">军 事 要 务</div><span class="gs-panel-cnt">'+GM.armies.length+'</span></div>';
      // 找出玩家势力名（用于 chip 着色）
      var _myFac = '';
      try {
        var _pc = (GM.chars||[]).find(function(c){return c&&c.isPlayer;});
        if (_pc) _myFac = _pc.faction || '';
      } catch(_){}
      GM.armies.slice(0,6).forEach(function(a){
        var size = a.size || a.troops || a.soldiers || a.strength || a.initialTroops || 0;
        var morale = a.morale || 70;
        var mColor = morale>75 ? 'var(--celadon-400,#7eb8a7)' : morale>55 ? 'var(--amber-400,#c9a045)' : 'var(--vermillion-400)';
        // 势力 chip·本朝 / 敌对 / 中立 三色
        var _fac = a.faction || '';
        var _facChip = '';
        if (_fac) {
          var _isOurs = _myFac && _fac === _myFac;
          var _chipColor = _isOurs ? 'rgba(184,154,83,0.25);color:#e8d49a' : 'rgba(184,71,56,0.25);color:#e8b8a8';
          _facChip = '<span style="background:'+_chipColor+';padding:0 5px;border-radius:3px;font-size:0.72rem;margin-left:4px;">'+esc(_fac)+(_isOurs?'·我':'·外')+'</span>';
        }
        // 主帅在世校验·侧栏反映空缺/阵殁(findCharByName 全局·死亡过回合自动卸职后即显空缺)
        var _cn = a.commander || '';
        var _cc = (_cn && typeof findCharByName === 'function') ? findCharByName(_cn) : null;
        var _cDead = !!_cn && (_cc ? (_cc.alive === false || _cc.dead === true) : true);
        var _cmHtml = !_cn ? '<span style="color:var(--vermillion-400,#c0563a);">帅缺</span>'
                    : _cDead ? '<span style="color:var(--vermillion-400,#c0563a);">'+esc(_cn)+'(殁)</span>'
                    : esc(_cn);
        var _locBase = a.location || a.stationed || '';
        // 行军可视化：在途军队显趋向目的地+进度+剩余回合(此前 GM.marchOrders 仅喂 AI prompt·玩家侧零渲染器·军情落差最大处)
        var _march = (GM.marchOrders && GM.marchOrders.length) ? GM.marchOrders.find(function(o){ return o && o.status === 'marching' && (o.armyId === a.id || o.armyName === (a.name||'')); }) : null;
        var _locLine;
        if (_march) {
          var _mTot = _march.totalTurns || 0, _mPrg = _march.progress || 0, _mRem = Math.max(0, _mTot - _mPrg);
          _locLine = '<span style="color:var(--amber-400,#c9a045);" title="'+esc(_march.routeDescription || ((_march.from||'')+'→'+(_march.to||'')))+'">⟶ '+esc(_march.to||'？')+'途中 '+_mPrg+'/'+_mTot+'回合·余'+_mRem+'</span> · ' + _cmHtml;
        } else {
          _locLine = (_locBase ? esc(_locBase)+' · ' : '') + _cmHtml;
        }
        // ★Wave2·军令移防(2026-07-07)：行军系统开+我军+未在途→行内「移防」钮(确定性军令·目的地模态见文件尾模块)
        var _mvBtn = '';
        try {
          if (!_march && _myFac && (a.faction || '') === _myFac
              && typeof MarchSystem !== 'undefined' && MarchSystem._getConfig && MarchSystem._getConfig().enabled
              && typeof MarchSystem.orderMarch === 'function') {
            _mvBtn = '<button type="button" data-march-army="'+esc(String(a.id||a.name||''))+'" style="margin-top:3px;font-size:0.66rem;padding:1px 7px;background:rgba(184,154,83,0.18);border:1px solid rgba(184,154,83,0.45);border-radius:4px;color:var(--gold-300,#d9c08a);cursor:pointer;">移防</button>';
          }
        } catch(_mvE){}
        _mHtml += '<div class="gs-army-row" onclick="if(typeof openMilitaryDetailPanel===\'function\')openMilitaryDetailPanel();">'
          + '<span class="gs-army-icon">⚔</span>'
          + '<div class="gs-army-info"><div class="gs-army-name">'+esc(a.name||'军')+_facChip+'</div>'
          + '<div class="gs-army-loc">'+_locLine+'</div></div>'
          + '<div style="text-align:right;"><div class="gs-army-size">'+num(size)+'</div>'
          + '<div class="gs-army-morale"><div class="gs-army-morale-fill" style="width:'+Math.min(100,morale)+'%;background:'+mColor+';"></div></div>'
          + _mvBtn + '</div></div>';
      });
      mp2.innerHTML=_mHtml;
      // 移防钮·capture 段拦截(行有整行 onclick·冒泡会连开部队详情)·guard=headless harness 的 DOM stub 无此方法
      if (typeof mp2.addEventListener === 'function') mp2.addEventListener('click', function(ev){
        var b = ev.target && ev.target.closest ? ev.target.closest('[data-march-army]') : null;
        if (!b) return;
        ev.stopPropagation(); ev.preventDefault();
        if (typeof window._tmShellMarchPrompt === 'function') window._tmShellMarchPrompt(b.getAttribute('data-march-army'));
      }, true);
      gl.appendChild(mp2);
    }

    // 2.9 行政区划（优先 GM 运行时·回退剧本 P）
    var _adminSrc = (GM && GM.adminHierarchy && Object.keys(GM.adminHierarchy).length > 0) ? GM.adminHierarchy : null;   // 区划只留游戏里那份（GM），剧本库那份只给开局与编辑器（2026-11-15）
    if (_adminSrc){
      var ap2 = document.createElement('div');
      ap2.className='gs-panel p-admin';
      ap2.setAttribute('data-panel-key','admin');
      var _divs = [];
      Object.keys(_adminSrc).forEach(function(fk){
        var fh = _adminSrc[fk]; if (!fh || !fh.divisions) return;
        fh.divisions.forEach(function(d){ _divs.push(d); });
      });
      var _aHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">行 政 区 划</div><span class="gs-panel-cnt">'+_divs.length+' 省</span></div>';
      _divs.sort(function(a,b){return (b.unrest||0)-(a.unrest||0);});
      _divs.slice(0,10).forEach(function(d){
        var unrest = d.unrest || 0;
        var cls = unrest>70 ? 'crisis' : unrest>50 ? 'war' : unrest<25 ? 'stable' : '';
        var type = d.autonomy || d.autonomyType || '直辖';
        _aHtml += '<div class="gs-admin-row '+cls+'" onclick="if(typeof openProvinceEconomy===\'function\')openProvinceEconomy();">'
          + '<span class="gs-admin-dot"></span>'
          + '<span class="gs-admin-name">'+esc(d.name)+'</span>'
          + '<span class="gs-admin-type">'+esc(type)+'</span>'
          + '<span class="gs-admin-unrest">'+Math.round(unrest)+'</span></div>';
      });
      ap2.innerHTML=_aHtml;
      gl.appendChild(ap2);
    }

    // 2.91 科举进程
    if (P && P.keju){
      var kp = document.createElement('div');
      kp.className='gs-panel p-keju';
      kp.setAttribute('data-panel-key','keju');
      var stages = ['童试','乡试','会试','殿试','授官'];
      var curIdx = 2; // default 会试
      if (P.keju.currentExam && P.keju.currentExam.stage){
        var _stgMap = {'tongshi':0,'xiangshi':1,'huishi':2,'dianshi':3,'shouguan':4};
        curIdx = _stgMap[P.keju.currentExam.stage] != null ? _stgMap[P.keju.currentExam.stage] : 2;
      }
      var doneW = Math.round((curIdx/(stages.length-1))*100);
      var _kHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">科 举 进 程</div><span class="gs-panel-cnt">'+stages[curIdx]+'期</span></div>';
      _kHtml += '<div class="gs-keju-time"><div class="gs-keju-track"><div class="gs-keju-track-done" style="width:'+doneW+'%;"></div></div>';
      _kHtml += '<div class="gs-keju-nodes">';
      for (var _si=0;_si<5;_si++){
        var nc = _si < curIdx ? 'done' : _si === curIdx ? 'current' : '';
        _kHtml += '<div class="gs-keju-node '+nc+'"></div>';
      }
      _kHtml += '</div></div>';
      _kHtml += '<div class="gs-keju-labels">';
      for (_si=0;_si<5;_si++){
        _kHtml += '<span class="'+(_si<curIdx?'done':_si===curIdx?'current':'')+'">'+stages[_si]+'</span>';
      }
      _kHtml += '</div>';
      if (P.keju.currentExam) {
        var _zkg = P.keju.currentExam.chiefExaminer || P.keju.chiefExaminer || '?';
        var _cands = (P.keju.currentExam.candidates||[]).length || P.keju.candidateCount || 0;
        _kHtml += '<div class="gs-keju-sub"><span class="h">主考官</span> '+esc(_zkg)+' · <span class="h">应试</span> '+_cands+' 人</div>';
      }
      kp.innerHTML=_kHtml;
      gl.appendChild(kp);
    }

    // 2.92 家族门第
    if (GM.families && Object.keys(GM.families).length){
      var famp = document.createElement('div');
      famp.className='gs-panel p-family';
      famp.setAttribute('data-panel-key','family');
      var _fNames = Object.keys(GM.families);
      var _fArr = _fNames.map(function(k){return Object.assign({_k:k},GM.families[k]);});
      _fArr.sort(function(a,b){return (b.renown||0)-(a.renown||0);});
      var _famHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">家 族 门 第</div><span class="gs-panel-cnt">'+_fArr.length+'</span></div>';
      _fArr.slice(0,6).forEach(function(f){
        var tier = f.tier==='gaomen'?'甲':f.tier==='shizu'?'乙':'丙';
        var tierCls = f.tier==='gaomen'?'gaomen':f.tier==='shizu'?'shizu':'hanmen';
        _famHtml += '<div class="gs-fam-row"><span class="gs-fam-name">'+esc(f._k||f.name)+'</span>'
          + '<span class="gs-fam-tier '+tierCls+'">'+tier+'</span>'
          + '<span class="gs-fam-renown">'+Math.round(f.renown||0)+'</span></div>';
      });
      famp.innerHTML=_famHtml;
      gl.appendChild(famp);
    }

    // 2.93 制度演进
    if (GM.civicTree && GM.civicTree.length){
      var tp = document.createElement('div');
      tp.className='gs-panel p-tech';
      tp.setAttribute('data-panel-key','tech');
      var _tHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">制 度 演 进</div><span class="gs-panel-cnt">'+GM.civicTree.length+'</span></div>';
      GM.civicTree.slice(0,5).forEach(function(t){
        var prog = t.progress || 0;
        _tHtml += '<div class="gs-tech-row"><span class="gs-tech-icon">⚙</span>'
          + '<span class="gs-tech-name">'+esc(t.name||t.title||'')+'</span>'
          + '<span class="gs-tech-prog"><span class="gs-tech-prog-fill" style="width:'+Math.min(100,prog)+'%;"></span></span>'
          + '<span class="gs-tech-val">'+Math.round(prog)+'</span></div>';
      });
      tp.innerHTML=_tHtml;
      gl.appendChild(tp);
    }

    // 2.935 典章·祖制（Wave5 建构轴·制度熬过考验著为成宪·累积塑造王朝·双刃：越厚越稳、亦越僵）
    if (window.TM && TM.Dianzhang && typeof TM.Dianzhang.count === 'function' && TM.Dianzhang.count(GM) > 0) {
      var dz = document.createElement('div');
      dz.className = 'gs-panel p-dianzhang';
      dz.setAttribute('data-panel-key','dianzhang');
      var _dzList = TM.Dianzhang.list(GM);
      var _dzBonus = (typeof TM.Dianzhang.legitimacyBonus === 'function') ? TM.Dianzhang.legitimacyBonus(GM) : 0;
      var _dzHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">典 章 · 祖 制</div><span class="gs-panel-cnt">'+_dzList.length+'</span></div>';
      _dzHtml += '<div style="font-size:.68rem;color:rgba(234,223,203,.55);padding:0 .1rem .35rem;line-height:1.5;">累世成宪·予正统 +'+_dzBonus+'　然祖制既立则难轻改·渐失变通</div>';
      _dzList.slice(0,6).forEach(function(s){
        var _yr = Math.max(0, ((GM.turn||0) - (s.maturedTurn||0)));
        _dzHtml += '<div class="gs-class-row">'
          + '<span class="gs-class-icon" style="--c-c:var(--gold-400);">典</span>'
          + '<span class="gs-class-name">'+esc(s.name||'')+'</span>'
          + '<span class="gs-class-pop" style="color:rgba(234,223,203,.5);">历 '+_yr+' 回</span></div>';
      });
      dz.innerHTML=_dzHtml;
      gl.appendChild(dz);
    }

    // 2.937 气运·若不干预之趋势（第七轮C·2026-07-07·WorldDigest.previewData 上屏）
    //   「逆天改命」招牌此前只有 AI 看得到(previewBlock 唯一消费=prompt)·玩家零可见。
    //   确定性警兆·承平无警自然隐藏(previewData 返空)·明细行本为文言短句直用·prompt 框头不上屏。
    if (window.WorldDigest && typeof WorldDigest.previewData === 'function') {
      var _qyWarns = [];
      try { _qyWarns = WorldDigest.previewData(GM) || []; } catch (_qyE) { _qyWarns = []; }
      if (_qyWarns.length) {
        var qy = document.createElement('div');
        qy.className = 'gs-panel p-qiyun';
        qy.setAttribute('data-panel-key', 'qiyun');
        var _qyHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">气 运 · 趋 势</div><span class="gs-panel-cnt">'+_qyWarns.length+'</span></div>';
        _qyHtml += '<div style="font-size:.68rem;color:rgba(234,223,203,.55);padding:0 .1rem .35rem;line-height:1.5;">若不干预·势将如此牵动——逆之即改命</div>';
        _qyWarns.slice(0, 4).forEach(function (w) {
          _qyHtml += '<div class="gs-class-row">'
            + '<span class="gs-class-icon" style="--c-c:var(--vermillion-400);">兆</span>'
            + '<span class="gs-class-name" style="white-space:normal;line-height:1.45;">' + esc(w.line || '') + '</span>'
            + '<span class="gs-class-pop" style="color:rgba(234,223,203,.5);">' + esc(w.domain || '') + '</span></div>';
        });
        qy.innerHTML = _qyHtml;
        gl.appendChild(qy);
      }
    }

    // 2.94 文物奇珍
    if (GM.items && GM.items.length){
      var _items = GM.items.slice(0,8);
      var ip = document.createElement('div');
      ip.className='gs-panel p-item';
      ip.setAttribute('data-panel-key','item');
      var _iHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">文 物 奇 珍</div><span class="gs-panel-cnt">'+GM.items.length+'</span></div><div class="gs-item-grid">';
      for (var _ii=0;_ii<8;_ii++){
        var it = _items[_ii];
        if (!it){ _iHtml += '<div class="gs-item-slot empty">—</div>'; continue; }
        var _rarity = it.rarity || 'chang';
        var _rCls = {legendary:'r-jing',epic:'r-gui',rare:'r-bi',uncommon:'r-chang',common:'r-chang'}[_rarity] || 'r-chang';
        _iHtml += '<div class="gs-item-slot '+_rCls+'" title="'+esc(it.name||'')+'">'+esc((it.name||'?').charAt(0))+'</div>';
      }
      _iHtml += '</div>';
      ip.innerHTML=_iHtml;
      gl.appendChild(ip);
    }

    // 2.95 后宫嫔御
    var _consorts = (GM.chars||[]).filter(function(c){return c && c.alive!==false && (typeof _tmIsPlayerConsort === 'function' ? _tmIsPlayerConsort(c) : c.spouse === true);}).slice(0,6);
    if (_consorts.length){
      var hp2 = document.createElement('div');
      hp2.className='gs-panel p-harem';
      hp2.setAttribute('data-panel-key','harem');
      var _hHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">后 宫 嫔 御</div><span class="gs-panel-cnt">'+_consorts.length+'</span></div><div class="gs-harem-row">';
      _consorts.forEach(function(co){
        var rCls = /皇后/.test(co.rank||co.title||'')?'empress':/贵妃/.test(co.rank||co.title||'')?'guifei':/妃/.test(co.rank||co.title||'')?'fei':'pin';
        _hHtml += '<div class="gs-consort '+rCls+'"><div class="gs-consort-port">'+esc(co.name.charAt(0))+'</div>'
          + '<div class="gs-consort-name">'+esc(co.name.charAt(0))+'</div>'
          + '<div class="gs-consort-rank">'+esc(co.rank||co.title||'嫔')+'</div></div>';
      });
      _hHtml += '</div>';
      hp2.innerHTML=_hHtml;
      gl.appendChild(hp2);
    }

    // 2.96 天下之图
    var mpp = document.createElement('div');
    mpp.className='gs-panel p-map';
    mpp.setAttribute('data-panel-key','map');
    var _pins='';
    if (GM && GM.adminHierarchy){
      var _all=[];
      Object.keys(GM.adminHierarchy).forEach(function(fk){ var fh=GM.adminHierarchy[fk]; if(fh&&fh.divisions) fh.divisions.forEach(function(d){ _all.push(d); }); });
      _all.slice(0,6).forEach(function(d,idx){
        var top = (20 + (idx%3)*30) + '%', left = (20 + Math.floor(idx/3)*40 + (idx%2)*10) + '%';
        var cls = (d.unrest||0)>60?'crisis':(d.unrest||0)>40?'war':(d.unrest||0)<20?'stable':'';
        _pins += '<span class="gs-map-pin '+cls+'" style="top:'+top+';left:'+left+';"></span>';
        _pins += '<span class="gs-map-label" style="top:calc('+top+' + 12px);left:'+left+';">'+esc(d.name)+'</span>';
      });
    }
    mpp.innerHTML = '<div class="gs-panel-hdr"><div class="gs-panel-title">天 下 之 图</div><span class="gs-panel-cnt">舆图</span></div>'
      + '<div class="gs-mini-map">'+_pins+'</div>';
    gl.appendChild(mpp);

    // 3. 边患外族
    var threats = [];
    (GM.facs||[]).forEach(function(f){
      if (!f || f.attitude == null) return;
      var hostile = (f.attitude === '敌对' || f.attitude === '交战' || f.attitude === '敌视');
      if (!hostile) return;
      var lv = (f.strength||50) > 60 ? 'hi' : (f.strength||50) > 40 ? 'mid' : 'lo';
      threats.push({ name: f.name, desc: (f.leader||'') + (f.territory?' · '+f.territory:''), force: num(f.militaryStrength||f.strength||0), level: lv });
    });
    if (!threats.length) threats = [{name:'暂无外患',desc:'四方晏然',force:'—',level:'lo'}];
    var bp = document.createElement('div');
    bp.className = 'gs-panel p-bian';
    bp.setAttribute('data-panel-key','bian');
    var _bianHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">边 患 外 族</div><span class="gs-panel-cnt">'+threats.length+'</span></div>';
    threats.slice(0,4).forEach(function(t){
      var lvTxt = t.level==='hi'?'急':t.level==='mid'?'中':'缓';
      _bianHtml += '<div class="gs-bian-row"><span class="gs-bian-threat '+t.level+'">'+lvTxt+'</span>'
        + '<div class="gs-bian-info"><div class="gs-bian-name">'+esc(t.name)+'</div><div class="gs-bian-desc">'+esc(t.desc)+'</div></div>'
        + '<span class="gs-bian-force">'+esc(t.force)+'</span></div>';
    });
    bp.innerHTML = _bianHtml;
    gl.appendChild(bp);

    // 4. 学派流变
    var sp = document.createElement('div');
    sp.className = 'gs-panel p-school';
    sp.setAttribute('data-panel-key','school');
    var schools = (P && P.schools) || [
      {k:'程',name:'程朱理学',level:'主流',infl:72,color:'var(--gold-400)'},
      {k:'阳',name:'陆王心学',level:'方兴',infl:48,color:'var(--celadon-400)'},
      {k:'考',name:'考据朴学',level:'渐盛',infl:35,color:'var(--indigo-400,#5a6fa8)'},
      {k:'西',name:'西学东渐',level:'新潮',infl:18,color:'var(--amber-400,#c9a045)'},
      {k:'佛',name:'禅净儒释',level:'民间',infl:26,color:'var(--purple-400,#8e6aa8)'}
    ];
    var _sHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">学 派 流 变</div><span class="gs-panel-cnt">'+schools.length+'</span></div>';
    schools.forEach(function(s){
      _sHtml += '<div class="gs-school-row"><span class="gs-school-icon" style="--s-c:'+s.color+';">'+esc(s.k)+'</span>'
        + '<span class="gs-school-name">'+esc(s.name)+'</span>'
        + '<span class="gs-school-level" style="--s-c:'+s.color+';">'+esc(s.level)+'</span>'
        + '<span class="gs-school-infl">'+(s.infl||0)+'</span></div>';
    });
    sp.innerHTML = _sHtml;
    gl.appendChild(sp);

    // 5. 物价行情（防御·sparkPct 可能缺失）
    try {
      var pp = document.createElement('div');
      pp.className = 'gs-panel p-price';
      pp.setAttribute('data-panel-key','price');
      var prices = (GM.prices || P.prices) || {};
      var _makePrice = function(name,val,unit,trend,sparkPct){
        var s = Array.isArray(sparkPct) ? sparkPct : [30,45,40,55,70,85];
        var spark=''; for (var i=0;i<6;i++){ spark += '<span style="height:'+(s[i]||50)+'%;"></span>'; }
        var tr = Number(trend) || 0;
        var tCls = tr>5?'up':tr<-5?'down':'stable', tTxt = (tr>0?'↑':tr<0?'↓':'· ')+Math.abs(tr)+'%';
        return '<div class="gs-price-row"><span class="gs-price-name">'+name+'</span>'
          + '<span class="gs-price-val">'+esc(val)+'</span><span class="gs-price-unit">'+esc(unit)+'</span>'
          + '<span class="gs-price-spark">'+spark+'</span>'
          + '<span class="gs-price-trend '+tCls+'">'+tTxt+'</span></div>';
      };
      // 货币单位随朝代（宋→贯·明清→两）·米/布/盐以本朝货币计价；银行以「两」计重(金银论两·各朝通用)不随货币单位变
      var _mu = (typeof CurrencyUnit !== 'undefined' && CurrencyUnit.unitOf) ? (CurrencyUnit.unitOf('money') || '两') : '两';
      var _defM = {val:'1.8', unit:_mu+'/石', trend:42, spark:[30,45,40,55,70,85]};
      var _defB = {val:'0.8', unit:_mu+'/匹', trend:8, spark:[50,52,55,54,58,60]};
      var _defS = {val:'3.2', unit:_mu+'/引', trend:6, spark:[70,65,68,72,75,78]};
      var _defY = {val:'650', unit:'/两金', trend:-14, spark:[75,70,68,65,60,58]};
      var _mi = Object.assign({}, _defM, (typeof prices.rice==='object'?prices.rice:{}));
      var _bu = Object.assign({}, _defB, (typeof prices.cloth==='object'?prices.cloth:{}));
      var _ya = Object.assign({}, _defS, (typeof prices.salt==='object'?prices.salt:{}));
      var _yi = Object.assign({}, _defY, (typeof prices.silver==='object'?prices.silver:{}));
      pp.innerHTML = '<div class="gs-panel-hdr"><div class="gs-panel-title">物 价 行 情</div><span class="gs-panel-cnt">京师</span></div>'
        + _makePrice('米',_mi.val,_mi.unit,_mi.trend,_mi.spark)
        + _makePrice('布',_bu.val,_bu.unit,_bu.trend,_bu.spark)
        + _makePrice('盐',_ya.val,_ya.unit,_ya.trend,_ya.spark)
        + _makePrice('银',_yi.val,_yi.unit,_yi.trend,_yi.spark);
      gl.appendChild(pp);
    } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'shell-extras] price panel:') : console.warn('[shell-extras] price panel:', e); }

    // 6. 典藏书阁
    try {
    var bk = document.createElement('div');
    bk.className = 'gs-panel p-book';
    bk.setAttribute('data-panel-key','book');
    var libs = (GM.library||P.library) || { jing:2418, shi:3862, zi:5273, ji:8146 };
    bk.innerHTML = '<div class="gs-panel-hdr"><div class="gs-panel-title">典 藏 书 阁</div><span class="gs-panel-cnt">文渊阁</span></div>'
      + '<div class="gs-book-grid">'
      + '<div class="gs-book-card b-jing"><div class="gs-book-name">经</div><div class="gs-book-num">'+num(libs.jing)+'</div><div class="gs-book-sub">十三经·注疏</div></div>'
      + '<div class="gs-book-card b-shi"><div class="gs-book-name">史</div><div class="gs-book-num">'+num(libs.shi)+'</div><div class="gs-book-sub">二十二史·实录</div></div>'
      + '<div class="gs-book-card b-zi"><div class="gs-book-name">子</div><div class="gs-book-num">'+num(libs.zi)+'</div><div class="gs-book-sub">百家·兵农医</div></div>'
      + '<div class="gs-book-card b-ji"><div class="gs-book-name">集</div><div class="gs-book-num">'+num(libs.ji)+'</div><div class="gs-book-sub">诗文·笔记</div></div>'
      + '</div>';
    gl.appendChild(bk);
    } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'shell-extras] book panel:') : console.warn('[shell-extras] book panel:', e); }

    // 7. 宫殿之序
    try {
    var pal = document.createElement('div');
    pal.className = 'gs-panel p-palace';
    pal.setAttribute('data-panel-key','palace');
    pal.innerHTML = '<div class="gs-panel-hdr"><div class="gs-panel-title">宫 殿 之 序</div><span class="gs-panel-cnt">'+esc((P.palaceSystem&&P.palaceSystem.capitalName)||'紫禁城')+'</span></div>'
      + '<div class="gs-palace-diag">'
      + '<div class="gs-palace-row-block"><div class="gs-palace-block gold">乾清宫</div></div>'
      + '<div class="gs-palace-row-block"><div class="gs-palace-block">保和殿</div></div>'
      + '<div class="gs-palace-row-block"><div class="gs-palace-block">中和殿</div></div>'
      + '<div class="gs-palace-row-block"><div class="gs-palace-block gold">太和殿</div></div>'
      + '<div class="gs-palace-row-block"><div class="gs-palace-block small">文华殿</div><div class="gs-palace-block small">武英殿</div></div>'
      + '<div class="gs-palace-gate">午 门 · 端 门 · 承 天 门</div>'
      + '</div>';
    gl.appendChild(pal);
    } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'shell-extras] palace panel:') : console.warn('[shell-extras] palace panel:', e); }

    // 8. 界面主题（实装：主题/字号/字体）
    try {
    var tm = document.createElement('div');
    tm.className = 'gs-panel p-theme';
    tm.setAttribute('data-panel-key','theme');
    tm.innerHTML = window.TMThemeFont && typeof TMThemeFont.renderControls === 'function'
      ? TMThemeFont.renderControls({ context: 'drawer' })
      : '<div class="gs-panel-hdr"><div class="gs-panel-title">界 面 主 题</div><span class="gs-panel-cnt">未载</span></div><div class="gs-font-row">主题字号模块尚未加载。</div>';
    gl.appendChild(tm);
    } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'shell-extras] theme panel:') : console.warn('[shell-extras] theme panel:', e); }

    // 9. 帮助·典范
    try {
    var hp = document.createElement('div');
    hp.className = 'gs-panel p-help';
    hp.setAttribute('data-panel-key','help');
    hp.innerHTML = '<div class="gs-panel-hdr"><div class="gs-panel-title">帮 助 · 典 范</div><span class="gs-panel-cnt">4</span></div>'
      + '<div class="gs-help-item" onclick="if(typeof openHelpNewbie===\'function\')openHelpNewbie();else toast(\'新手入门\')"><span class="ic">?</span><span class="t">新 手 入 门</span><span class="arr">›</span></div>'
      + '<div class="gs-help-item" onclick="if(typeof openHelpPresets===\'function\')openHelpPresets();else toast(\'历代典范\')"><span class="ic">典</span><span class="t">历 代 典 范</span><span class="arr">›</span></div>'
      + '<div class="gs-help-item" onclick="if(typeof openHelpAI===\'function\')openHelpAI();else toast(\'AI 推演原理\')"><span class="ic">AI</span><span class="t">AI 推 演 原 理</span><span class="arr">›</span></div>'
      + '<div class="gs-help-item" onclick="if(typeof openHelpHotkey===\'function\')openHelpHotkey();else toast(\'[ ] = 开关抽屉·Ctrl+1..9 切 tab·F1 帮助\')"><span class="ic">键</span><span class="t">键 位 速 查</span><span class="arr">›</span></div>';
    gl.appendChild(hp);
    } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'shell-extras] help panel:') : console.warn('[shell-extras] help panel:', e); }

    // 10. 音声调度
    try {
    var au = document.createElement('div');
    au.className = 'gs-panel p-audio';
    au.setAttribute('data-panel-key','audio');
    if (window.AudioSystem && typeof AudioSystem.renderShellPanelHtml === 'function') {
      au.innerHTML = AudioSystem.renderShellPanelHtml();
    } else {
    au.innerHTML = '<div class="gs-panel-hdr"><div class="gs-panel-title">音 声 调 度</div><span class="gs-panel-cnt">开</span></div>'
      + '<div class="gs-audio-row"><span class="gs-audio-name">殿 乐</span><div class="gs-audio-ctrl"><div class="gs-audio-slider" style="--p:70%;"></div><span class="gs-audio-val">70</span></div></div>'
      + '<div class="gs-audio-row"><span class="gs-audio-name">朝 钟</span><div class="gs-audio-ctrl"><div class="gs-audio-slider" style="--p:45%;"></div><span class="gs-audio-val">45</span></div></div>'
      + '<div class="gs-audio-row"><span class="gs-audio-name">笔 墨</span><div class="gs-audio-ctrl"><div class="gs-audio-slider" style="--p:60%;"></div><span class="gs-audio-val">60</span></div></div>'
      + '<div class="gs-audio-now">正 奏：<span class="h">《秋声赋》</span>·古琴独奏</div>'
      + '<div class="gs-audio-custom">'
      + '<button class="gs-audio-import" onclick="var f=document.getElementById(\'shellAudioIn\');if(f)f.click();">导 入 曲 谱</button>'
      + '<input type="file" id="shellAudioIn" accept="audio/*" multiple style="display:none;">'
      + '<div class="gs-audio-lib">'
      + '<div class="gs-audio-song playing"><span class="title">秋声赋</span><span class="meta">古琴</span><button class="del">×</button></div>'
      + '<div class="gs-audio-song paused"><span class="title">流水</span><span class="meta">古琴</span><button class="del">×</button></div>'
      + '<div class="gs-audio-song paused"><span class="title">阳关三叠</span><span class="meta">琵琶</span><button class="del">×</button></div>'
      + '</div>'
      + '<div class="gs-audio-loop"><button class="gs-audio-loop-btn active">顺 序</button><button class="gs-audio-loop-btn">单 曲</button><button class="gs-audio-loop-btn">随 机</button></div>'
      + '</div>';
    }
    gl.appendChild(au);
    } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'shell-extras] audio panel:') : console.warn('[shell-extras] audio panel:', e); }
  };

  // ─────────────────────── 右抽屉 shell extras ───────────────────────
  window._renderShellExtrasRight = function(){
    var gr = $('gr'); if (!gr || typeof GM === 'undefined' || !GM.running) return;

    // 清除上次注入的 shell extras（防止重复）
    var _ex = gr.querySelector('#_shell_extras_right'); if (_ex) _ex.remove();
    var wrap = document.createElement('div');
    wrap.id = '_shell_extras_right';
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:10px;';

    var pc = (typeof findPlayerChar === 'function' ? findPlayerChar() : null) || (GM.chars||[]).find(function(c){return c.isPlayer;}) || {};
    var pName = pc.name || (P.playerInfo && P.playerInfo.name) || '朕';
    var pAge = pc.age || (P.playerInfo && P.playerInfo.age) || 0;
    var pZi = pc.zi || pc.courtesy || '';
    var pGender = pc.gender || 'male';
    var pTitle = pc.officialTitle || pc.title || '皇帝';

    // 1. 朕亲卡
    var self = document.createElement('div');
    self.className = 'gs-self-card';
    self.setAttribute('data-panel-key','self');
    var _wc = pc.wuchang || {};
    var _wcDot = function(k){ var v=_wc[k]; var lv=v==null?'none':v>=60?'hi':v>=30?'mid':'lo'; return '<span class="gs-wc-dot '+lv+'">'+k+'</span>'; };
    var _statBar = function(cls, k, v){ v=Math.max(0,Math.min(100,v||0)); return '<div class="gs-stat '+cls+'"><span class="gs-stat-k">'+k+'</span><span class="gs-stat-bar"><span class="gs-stat-fill" style="width:'+v+'%"></span></span><span class="gs-stat-v">'+Math.round(v)+'</span></div>'; };
    var traits = (pc.traits||[]).slice(0,4);
    var _traitHtml = '';
    traits.forEach(function(t){ _traitHtml += '<span class="gs-self-tag trait-neu">'+esc(t)+'</span>'; });
    self.innerHTML = '<div class="gs-self-row">'
      + '<div class="gs-self-portrait">'+(pc.portrait?'<img src="'+esc(pc.portrait)+'" style="width:100%;height:100%;object-fit:cover;border-radius:1px;">':esc(pName.charAt(0)))+'</div>'
      + '<div class="gs-self-info">'
      + '<div class="gs-self-name">'+esc(pName)+'</div>'
      + '<div class="gs-self-title">'+esc(pTitle)+(pZi?'　字 '+esc(pZi):'')+'</div>'
      + '<div class="gs-self-meta">'+(pAge?'<span class="gs-self-tag">'+pAge+'岁</span>':'')+_traitHtml+'</div>'
      + '</div></div>'
      + '<div class="gs-self-stats">'
      + _statBar('zhi','智',pc.intelligence)
      + _statBar('zheng','政',pc.administration)
      + _statBar('jun','军',pc.military)
      + _statBar('jiao','交',pc.diplomacy||pc.charisma)
      + _statBar('ren','仁',pc.benevolence)
      + _statBar('wei','威',GM.huangwei||GM.authority||60)
      + '</div>'
      + '<div class="gs-self-wuchang"><span class="lbl">五常</span>'
      + _wcDot('仁')+_wcDot('义')+_wcDot('礼')+_wcDot('智')+_wcDot('信')
      + '</div>';
    wrap.appendChild(self);

    // 2. 十二时辰
    var tm = document.createElement('div');
    tm.className = 'gs-panel p-time';
    tm.setAttribute('data-panel-key','time');
    var _shi = Math.floor(((GM.currentDay||0)%1)*12) || 8;
    var _shiMap=['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];
    var _shiName = _shiMap[_shi%12];
    var _deg = (_shi*30) - 90;
    tm.innerHTML = '<div class="gs-panel-hdr"><div class="gs-panel-title">十 二 时 辰</div><span class="gs-panel-cnt">'+_shiName+'时</span></div>'
      + '<div class="gs-time-dial">'
      + '<div class="gs-time-mark" style="top:10%;left:50%;">子</div>'
      + '<div class="gs-time-mark" style="top:23%;left:82%;">卯</div>'
      + '<div class="gs-time-mark" style="top:50%;left:90%;">午</div>'
      + '<div class="gs-time-mark cur" style="top:77%;left:82%;">申</div>'
      + '<div class="gs-time-mark" style="top:90%;left:50%;">酉</div>'
      + '<div class="gs-time-mark" style="top:77%;left:18%;">戌</div>'
      + '<div class="gs-time-mark" style="top:50%;left:10%;">卯</div>'
      + '<div class="gs-time-mark" style="top:23%;left:18%;">丑</div>'
      + '<div class="gs-time-hand" style="transform:translate(-50%,-100%) rotate('+_deg+'deg);"></div>'
      + '<div class="gs-time-center"></div>'
      + '</div>'
      + '<div class="gs-time-text"><div class="main">'+_shiName+' 时</div><div class="sub">日 昳 · 未 至 酉</div></div>';
    wrap.appendChild(tm);

    // 3. 紧要之臣·采用 preview-char-full.html 三·右侧栏人物卡片样式 (.gs-cd-*)·点击唤出快速详情面板 (openCharDetail)
    var chars = (GM.chars||[]).filter(function(c){ return c && c.alive !== false && !c.isPlayer; });
    chars.sort(function(a,b){ var ia=(a.importance||0)+(a.loyalty||0)*0.3; var ib=(b.importance||0)+(b.loyalty||0)*0.3; return ib-ia; });
    // 先画 40 张，底下「展开其余 N 位臣工」每点再画 80 张（12-02 起，省一次画几百张卡的内存）·列表容器滚动
    var cp = document.createElement('div');
    cp.className = 'gs-panel p-quick';
    cp.setAttribute('data-panel-key','char');
    var _cHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">紧 要 之 臣</div><span class="gs-panel-cnt">'+chars.length+'</span></div>'
      + '<div class="gs-cd-scroll" style="max-height:520px;overflow-y:auto;overflow-x:hidden;padding-right:4px;scrollbar-width:thin;scrollbar-color:rgba(201,168,76,0.4) transparent;">';
    // 辅助 escape for JS onclick
    function _jsEsc(s) { return String(s||'').replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/</g,'\\u003c'); }
    var _INITIAL_CHAR_LIMIT = 40;
    function _renderCharCard(c){
      var _cardHtml = '';
      var name = c.name || '';
      var nameJs = _jsEsc(name);
      var zi = c.zi || c.courtesy || '';
      var age = c.age || '?';
      var isFem = (c.gender === '女' || c.gender === 'female' || c.isFemale === true);
      var loy = Math.round(c.loyalty || 50);
      var loyCls = loy>=70?'hi':loy>=40?'mid':'lo';
      var amb = Math.round(c.ambition || 40);
      var stress = Math.round((c.resources && c.resources.stress) || c.stress || 0);
      var sCls = stress>=80?'crit':stress>=60?'warn':'';
      var sBadge = (sCls) ? '<span class="gs-cd-stress '+sCls+'" title="压力'+stress+'">'+(stress>=80?'崩':stress>=60?'紧':'压')+'</span>' : '';
      var officeT = c.officialTitle || c.title || '布衣';
      var rankT = typeof getCharacterRankLabel==='function' ? getCharacterRankLabel(c,GM) : '';
      var fac = c.faction || '';
      // 情绪
      var mood = c.mood || c.currentMood || '';
      var moodCls = /忧|愁/.test(mood)?'worry':/喜|乐/.test(mood)?'happy':/怒|恨/.test(mood)?'angry':/敬/.test(mood)?'respect':/平/.test(mood)?'peace':'';
      var moodIcon = mood ? '<span class="gs-cd-mood '+moodCls+'">〔'+esc(mood)+'〕</span>' : '';
      // 在途
      var travelBadge = c._enRouteToOffice ? '<span class="gs-cd-loc-badge">→'+esc((c._enRouteToOffice||'').slice(0,6))+'</span>' :
        c._travelTo ? '<span class="gs-cd-loc-badge">→'+esc((c._travelTo||'').slice(0,6))+'</span>' :
        c.location ? '<span class="gs-cd-loc-badge">'+esc((c.location||'').slice(0,6))+'</span>' : '';
      // 配偶/脸面
      var spouseBadge = (typeof _tmIsPlayerConsort === 'function' ? _tmIsPlayerConsort(c) : c.spouse === true) ? '<span class="gs-cd-spouse">🌸</span>' : '';
      var faceBadge = (c._faceLost || c._humiliated) ? '<span class="gs-cd-face-badge">颜面尽失</span>' : '';
      // 特质 tags (最多 3 个)·优先 traitIds(英文 id→中文 name)·后 traits 数组
      var tagsHtml = '';
      function _resolveTraitName(t) {
        if (!t) return '';
        if (typeof t === 'object') return t.name || t.label || t.id || '';
        var s = String(t);
        // 若疑似英文 id(全 ASCII)·查 P.traitDefinitions 取中文 name
        if (/^[a-z_][a-z0-9_]*$/i.test(s) && typeof P !== 'undefined' && Array.isArray(P.traitDefinitions)) {
          var d = P.traitDefinitions.find(function(x){ return x && x.id === s; });
          if (d && d.name) return d.name;
          // 二级兜底·TraitDefinitions map
          if (typeof TraitDefinitions !== 'undefined' && TraitDefinitions[s] && TraitDefinitions[s].name) return TraitDefinitions[s].name;
        }
        return s;
      }
      var _rawTraits = [];
      if (Array.isArray(c.traitIds) && c.traitIds.length) _rawTraits = c.traitIds.slice(0, 3);
      else if (Array.isArray(c.traits) && c.traits.length) _rawTraits = c.traits.slice(0, 3);
      _rawTraits.forEach(function(tr){
        var nm = _resolveTraitName(tr);
        if (!nm) return;
        var tCls = /忠|仁|爱民|温|恕|慈/.test(nm)?'heart':/勇|武|权|狡|悍|烈|凶/.test(nm)?'valor':/智|谋|深|慎|敏/.test(nm)?'mind':/清|简|廉|直|正/.test(nm)?'gold':'gold';
        tagsHtml += '<span class="gs-cd-tag '+tCls+'">'+esc(nm.slice(0,4))+'</span>';
      });
      // 立场 tag·reform/conserve·从 ch.stance 读
      if (c.stance) {
        var stText = String(c.stance).trim();
        var stCls = /改革|变法|维新|革新|兴|除弊/.test(stText)?'reform':/保守|循规|遵法|祖制|稳|中庸/.test(stText)?'conserve':'';
        if (stCls) tagsHtml += '<span class="gs-cd-tag '+stCls+'">'+esc(stText.slice(0,4))+'</span>';
      }
      if (c.party) tagsHtml += '<span class="gs-cd-tag party">'+esc(c.party.slice(0,4))+'</span>';
      // 五常 (若有)
      var wuchang = '';
      var hasWc = typeof c.benevolence === 'number' || typeof c.righteousness === 'number';
      if (hasWc) {
        var ren = Math.round(c.benevolence||c.ren||50);
        var yi = Math.round(c.righteousness||c.yi||50);
        var li = Math.round(c.li||c.propriety||50);
        var zhi = Math.round(c.intelligence||c.zhi||50);
        var xin = Math.round(c.honesty||c.xin||50);
        wuchang = '<div class="gs-cd-wuchang">仁'+ren+' 义'+yi+' 礼'+li+' 智'+zhi+' 信'+xin;
        var avg = (ren+yi+li+zhi+xin)/5;
        var qz = avg>=75?'士人':avg>=60?'雅儒':avg>=40?'寻常':'粗野';
        wuchang += '<span class="gs-cd-wuchang-qz">· '+qz+'</span></div>';
      }
      // 资源 (公库/私产·含 SVG 图标·钱粮布 3 种)
      var pub = (c.resources && c.resources.publicPurse) || {};
      var priv = (c.resources && c.resources.privateWealth) || {};
      var fmt = function(v){ v = v||0; if (Math.abs(v)>=10000) return (v/10000).toFixed(1)+'万'; return String(Math.round(v)); };
      // SVG 图标·钱粮布(与 preview 三·右侧栏一致)
      var svgCoin = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="width:9px;height:9px;color:var(--gold-400);opacity:0.85;"><circle cx="12" cy="12" r="8"/><rect x="9.5" y="9.5" width="5" height="5" stroke-width="1.3"/></svg>';
      var svgGrain = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" style="width:9px;height:9px;color:var(--gold-400);opacity:0.85;"><path d="M12 21V6"/><path d="M12 11C9 11 6.5 9.5 5.5 7.5"/><path d="M12 11C15 11 17.5 9.5 18.5 7.5"/></svg>';
      var svgCloth = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" style="width:9px;height:9px;color:var(--gold-400);opacity:0.85;"><path d="M4 8Q12 5 20 8L20 10Q12 7 4 10Z"/><path d="M4 13Q12 10 20 13L20 15Q12 12 4 15Z"/></svg>';
      var hasRes = (pub.money||priv.money||pub.grain||priv.grain||pub.cloth||priv.cloth);
      var resHtml = '';
      if (hasRes) {
        resHtml = '<div class="gs-cd-resources">'
          + '<div class="gs-cd-res-grp"><span class="gs-cd-res-grp-lb">公</span>'
          + '<span class="gs-cd-res-it">'+svgCoin+'<span class="gs-cd-res-val'+(pub.money<0?' neg':'')+'">'+fmt(pub.money)+'</span></span>'
          + (pub.grain?'<span class="gs-cd-res-it">'+svgGrain+'<span class="gs-cd-res-val">'+fmt(pub.grain)+'</span></span>':'')
          + (pub.cloth?'<span class="gs-cd-res-it">'+svgCloth+'<span class="gs-cd-res-val">'+fmt(pub.cloth)+'</span></span>':'')
          + '</div>';
        if (priv.money || priv.grain || priv.cloth) {
          resHtml += '<div class="gs-cd-res-sep"></div>'
            + '<div class="gs-cd-res-grp"><span class="gs-cd-res-grp-lb">私</span>'
            + '<span class="gs-cd-res-it">'+svgCoin+'<span class="gs-cd-res-val'+(priv.money<0?' neg':'')+'">'+fmt(priv.money)+'</span></span>'
            + (priv.grain?'<span class="gs-cd-res-it">'+svgGrain+'<span class="gs-cd-res-val">'+fmt(priv.grain)+'</span></span>':'')
            + (priv.cloth?'<span class="gs-cd-res-it">'+svgCloth+'<span class="gs-cd-res-val">'+fmt(priv.cloth)+'</span></span>':'')
            + '</div>';
        }
        resHtml += '</div>';
      }
      // 数值胶囊·名望/贤能/健康/压力
      var fame = Math.round((c.resources && c.resources.fame) || 0);
      var virt = Math.round((c.resources && c.resources.virtueMerit) || 0);
      var health = Math.round((c.resources && c.resources.health) || c.health || 80);
      var pillsHtml = '<div class="gs-cd-stats-pills">'
        + '<span class="gs-cd-pill"><span class="gs-cd-pill-lb">名</span><span class="gs-cd-pill-val'+(fame<0?' neg':'')+'">'+(fame>=0?'+':'')+fame+'</span></span>'
        + '<span class="gs-cd-pill"><span class="gs-cd-pill-lb">贤</span><span class="gs-cd-pill-val">'+virt+'</span></span>'
        + '<span class="gs-cd-pill"><span class="gs-cd-pill-lb">健</span><span class="gs-cd-pill-val">'+health+'</span></span>'
        + '<span class="gs-cd-pill'+(stress>=80?' warn':'')+'"><span class="gs-cd-pill-lb">压</span><span class="gs-cd-pill-val">'+stress+'</span></span>'
        + '</div>';
      // 志向·带满足度百分比(cd-goal-pct)
      var goal = c.personalGoal || c.longGoal || '';
      var goalHtml = '';
      if (goal) {
        var gsat = c._goalSatisfaction !== undefined ? Math.round(c._goalSatisfaction) : -1;
        goalHtml = '<div class="gs-cd-goal" title="'+esc(goal)+'">志：'+esc(goal.slice(0,20))+(goal.length>20?'…':'');
        if (gsat >= 0) {
          var gpcCls = gsat>=60?'hi':gsat>=30?'mid':'lo';
          goalHtml += ' <span class="gs-cd-goal-pct '+gpcCls+'">'+gsat+'%</span>';
        }
        goalHtml += '</div>';
      }
      // 恩怨
      var enyuan = '';
      if (Array.isArray(c.feuds) && c.feuds.length) enyuan = '积怨：'+c.feuds.slice(0,2).map(function(f){return typeof f==='string'?f:(f.with||f.target||'');}).filter(Boolean).join('·');
      else if (c.mentor) enyuan = '师承：'+c.mentor;
      var enyuanHtml = enyuan ? '<div class="gs-cd-enyuan">'+esc(enyuan.slice(0,40))+'</div>' : '';

      // 立绘或姓氏首字
      var portraitInner = '';
      if (c.portrait) portraitInner = '<img src="'+esc(c.portrait)+'" onerror="this.style.display=\'none\';this.parentElement.textContent=\''+esc(name.charAt(0))+'\';" />';
      else portraitInner = esc(name.charAt(0));
      // 女性头像边框色
      var portraitStyle = isFem ? 'color:#e84393;border-color:#e84393;' : '';

      _cardHtml = '<div class="gs-cd" onclick="if(typeof openCharDetail===\'function\')openCharDetail(\''+nameJs+'\')" title="点击查看详情">'
        + '<div class="gs-cd-main">'
          + '<div class="gs-cd-portrait"'+(portraitStyle?' style="'+portraitStyle+'"':'')+'>'+portraitInner+'</div>'
          + '<div class="gs-cd-body">'
            + '<div class="gs-cd-name-row">'
              + '<div class="gs-cd-name-left">'
                + moodIcon + esc(name)
                + (zi?'<span class="gs-cd-courtesy">· '+esc(zi)+'</span>':'')
                + '<span class="gs-cd-gender-age'+(isFem?' female':'')+'">'+(isFem?'♀':'♂')+age+'</span>'
                + travelBadge + spouseBadge + faceBadge
              + '</div>'
              + '<div class="gs-cd-name-right">'
                + '<span class="gs-cd-loy '+loyCls+'">忠'+loy+'</span>'
                + '<span class="gs-cd-amb">野'+amb+'</span>'
                + sBadge
              + '</div>'
            + '</div>'
            + '<div class="gs-cd-subrow">'
              + '<span class="gs-cd-office">'+esc(officeT)+(rankT?' · '+rankT:'')+'</span>'
              + (fac?'<span class="gs-cd-faction">'+esc(fac)+'</span>':'')
            + '</div>'
            + (tagsHtml?'<div class="gs-cd-tags">'+tagsHtml+'</div>':'')
            + wuchang
            + resHtml
            + pillsHtml
            + goalHtml
            + enyuanHtml
          + '</div>'
        + '</div>'
      + '</div>';
      return _cardHtml;
    }
    var _initialCount = Math.min(chars.length, _INITIAL_CHAR_LIMIT);
    for (var _ci = 0; _ci < _initialCount; _ci++) {
      _cHtml += _renderCharCard(chars[_ci]);
    }
    if (chars.length > _initialCount) {
      _cHtml += '<button type="button" class="gs-cd-more-btn" style="width:100%;margin-top:6px;padding:6px 8px;background:transparent;border:1px solid var(--border);color:var(--gold);cursor:pointer;border-radius:2px;">展开其余 ' + (chars.length - _initialCount) + ' 位臣工</button>';
    }
    _cHtml += '</div>';  // close .gs-cd-scroll
    cp.innerHTML = _cHtml;
    if (chars.length > _initialCount) {
      var _moreBtn = cp.querySelector('.gs-cd-more-btn');
      if (_moreBtn) {
        var _rendered = _initialCount;
        _moreBtn.addEventListener('click', function() {
          var _batchEnd = Math.min(chars.length, _rendered + 80);
          var _frag = '';
          for (var _j = _rendered; _j < _batchEnd; _j++) _frag += _renderCharCard(chars[_j]);
          _moreBtn.insertAdjacentHTML('beforebegin', _frag);
          _rendered = _batchEnd;
          if (_rendered >= chars.length) _moreBtn.remove();
          else _moreBtn.textContent = '展开其余 ' + (chars.length - _rendered) + ' 位臣工';
        });
      }
    }
    wrap.appendChild(cp);

    // 4. 当前议题 — 复用 GM.currentIssues / pendingConsequences
    var issues = (GM.currentIssues||[]);
    var pendingIssues = issues.filter(function(i){return i.status !== 'resolved';});
    if (issues.length) {
      var ip = document.createElement('div');
      ip.className = 'gs-panel p-issue';
      ip.setAttribute('data-panel-key','issue');
      var _nums=['一','二','三','四','五','六','七','八','九','十','十一','十二','十三','十四','十五','十六','十七','十八','十九','廿'];
      var _iHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">当 前 议 题</div><span class="gs-panel-cnt">'+pendingIssues.length+' 要</span></div>';
      _iHtml += '<div class="gs-scroll-list" style="max-height:220px;overflow-y:auto;overflow-x:hidden;padding-right:4px;scrollbar-width:thin;scrollbar-color:rgba(201,168,76,0.4) transparent;">';
      pendingIssues.forEach(function(iss,i){
        var sev = iss.severity || iss.level || 'warn';
        var cls = sev === 'urgent' || sev === 'high' ? 'urgent' : sev === 'info' ? 'info' : 'warn';
        var txt = iss.text || iss.title || iss.description || iss.name || '(未详)';
        var tm = iss.time || (iss.urgent?'即刻':'本回');
        _iHtml += '<div class="gs-issue-item '+cls+'"><span class="gs-issue-num">'+(_nums[i]||(i+1))+'</span><span class="gs-issue-text">'+esc(txt)+'</span><span class="gs-issue-time">'+esc(tm)+'</span></div>';
      });
      _iHtml += '</div>';
      ip.innerHTML = _iHtml;
      wrap.appendChild(ip);
    }

    // 5. 朕之大志
    if (pc.goals && pc.goals.length) {
      var gp = document.createElement('div');
      gp.className = 'gs-panel p-goal';
      gp.setAttribute('data-panel-key','goal');
      var _gHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">朕 之 大 志</div><span class="gs-panel-cnt">'+pc.goals.length+' 纲</span></div>';
      pc.goals.slice(0,3).forEach(function(g){
        var prog = g.progress || 0;
        var prio = g.priority || '甲';
        _gHtml += '<div class="gs-goal-item"><div class="gs-goal-hdr"><span class="gs-goal-title">'+esc(g.title||g.name||'')+'</span><span class="gs-goal-prio">'+esc(prio)+'</span></div>'
          + '<div class="gs-goal-desc">'+esc(g.longTerm||g.shortTerm||g.description||'')+'</div>'
          + '<div class="gs-goal-prog"><div class="gs-goal-prog-fill" style="width:'+Math.min(100,prog)+'%;"></div></div></div>';
      });
      gp.innerHTML = _gHtml;
      wrap.appendChild(gp);
    }

    // 6. 岁入岁出（近6回合 mini 图）
    var fp = document.createElement('div');
    fp.className = 'gs-panel p-finance';
    fp.setAttribute('data-panel-key','fin');
    var hist = (GM.guoku && GM.guoku.history) || [];
    var pairs=[];
    for (var i=0; i<6; i++) {
      var h = hist[hist.length-6+i] || {};
      var inP = Math.max(10, Math.min(100, (h.income||50)/Math.max(1,(GM.guoku&&GM.guoku.annualIncome)||100)*100));
      var outP = Math.max(10, Math.min(100, (h.expense||60)/Math.max(1,(GM.guoku&&GM.guoku.annualIncome)||100)*100));
      pairs.push({in:inP||70, out:outP||75, m:((GM.turn||1)-6+i)});
    }
    var _finHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">岁 入 岁 出</div><span class="gs-panel-cnt">近 6 回</span></div>'
      + '<div class="gs-fin-chart"><div class="gs-fin-bars">';
    pairs.forEach(function(p){
      _finHtml += '<div class="gs-fin-group"><div class="gs-fin-bar-stack"><div class="gs-fin-bar income" style="height:'+p.in+'%;"></div></div><div class="gs-fin-lbl">'+Math.max(0,p.m)+'</div></div>';
      _finHtml += '<div class="gs-fin-group"><div class="gs-fin-bar-stack"><div class="gs-fin-bar expense" style="height:'+p.out+'%;"></div></div><div class="gs-fin-lbl">·</div></div>';
    });
    _finHtml += '</div><div class="gs-fin-legend"><span class="in">岁 入</span><span class="out">岁 出</span></div></div>';
    fp.innerHTML = _finHtml;
    wrap.appendChild(fp);

    // 7. 近事快报
    var news = (GM.qijuHistory||[]).slice(0, 30).reverse();
    if (news.length) {
      var np = document.createElement('div');
      np.className = 'gs-panel p-news';
      np.setAttribute('data-panel-key','news');
      var _nHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">近 事 快 报</div><span class="gs-panel-cnt">近 '+news.length+'</span></div>';
      _nHtml += '<div class="gs-scroll-list" style="max-height:240px;overflow-y:auto;overflow-x:hidden;padding-right:4px;scrollbar-width:thin;scrollbar-color:rgba(201,168,76,0.4) transparent;">';
      news.forEach(function(q){
        var cat = q.category || q.cat || '事';
        var clsMap = {'\u8BCF\u4EE4':'edict','\u594F\u758F':'memo','\u671D\u8BAE':'chaoyi','\u9E3F\u96C1':'letter','\u4EBA\u4E8B':'person'};
        var ccls = clsMap[cat] || 'person';
        var txt = q.content || q.text || q.zhengwen || '';
        if (txt.length > 60) txt = txt.slice(0, 60) + '…';
        var tm = q.time || q.date || '';
        _nHtml += '<div class="gs-news-item '+ccls+'"><span class="t">'+esc((tm+'').slice(0,3))+'</span><span class="body">'+esc(txt)+'</span></div>';
      });
      _nHtml += '</div>';
      np.innerHTML = _nHtml;
      wrap.appendChild(np);
    }

    // 8. 风闻坊录（第七轮E·2026-07-07·死壳聚合）：GM.rumors/_rumors 全库零写入端·坊录生来常空。
    //   改读时聚合三活源（不新增写入端·不碰在飞 followup 文件·只读其落点子树）：
    //   ①责任链坊间风闻(_minxinResponsibilityChain.rumors·有 text/severity 直用)
    //   ②一级民变=流言(minxin.revolts level1·坊间口风)
    //   ③AI 推演流言(_turnAiResults.subcall15n.extended.rumors·字符串切条)
    //   GM.rumors 若真有人写（未来/模组）仍优先直用。
    var rumors = (GM.rumors||GM._rumors||[]).slice(0,4);
    if (!rumors.length) {
      var _rAgg = [];
      try {
        var _rcR = (GM._minxinResponsibilityChain && Array.isArray(GM._minxinResponsibilityChain.rumors)) ? GM._minxinResponsibilityChain.rumors : [];
        _rcR.slice(-3).forEach(function (r) {
          if (r && r.text) _rAgg.push({ text: r.text, credibility: r.severity === 'hot' ? '沸' : '中' });
        });
      } catch (_eR1) {}
      try {
        ((GM.minxin && GM.minxin.revolts) || []).forEach(function (r) {
          if (!r || r._suppressed) return;
          if ((Number(r.level) || 0) === 1) _rAgg.push({ text: '坊间传' + (r.region || '某地') + '有不稳之风，人心浮动', credibility: '低' });
        });
      } catch (_eR2) {}
      try {
        var _aiR = GM._turnAiResults && GM._turnAiResults.subcall15n && GM._turnAiResults.subcall15n.extended && GM._turnAiResults.subcall15n.extended.rumors;
        if (typeof _aiR === 'string' && _aiR.trim()) {
          _aiR.split(/[\n；;]/).map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 2)
            .forEach(function (s) { _rAgg.push({ text: s.slice(0, 60), credibility: '风闻' }); });
        } else if (Array.isArray(_aiR)) {
          _aiR.slice(0, 2).forEach(function (s) { if (s) _rAgg.push({ text: String((s && s.text) || s).slice(0, 60), credibility: '风闻' }); });
        }
      } catch (_eR3) {}
      rumors = _rAgg.slice(0, 4);
    }
    if (rumors.length) {
      var rp = document.createElement('div');
      rp.className = 'gs-panel p-rumor';
      rp.setAttribute('data-panel-key','rumor');
      var _rHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">风 闻 坊 录</div><span class="gs-panel-cnt">'+rumors.length+'</span></div>';
      rumors.forEach(function(r){
        var cred = r.credibility || r.confidence || '中';
        _rHtml += '<div class="gs-rumor-item">'+esc(r.text||r.content||r.name||'')+'<span class="cred">·'+esc(cred)+'</span></div>';
      });
      rp.innerHTML = _rHtml;
      wrap.appendChild(rp);
    }

    // 7.5 人脉关系网（朕中心 + 6 近臣放射）
    var _relChars = (GM.chars||[]).filter(function(c){return c && c.alive!==false && !c.isPlayer;})
      .sort(function(a,b){ return (b.importance||0)+(b.loyalty||0)*0.3 - ((a.importance||0)+(a.loyalty||0)*0.3); })
      .slice(0, 6);
    if (_relChars.length) {
      var relP = document.createElement('div');
      relP.className = 'gs-panel p-rel';
      relP.setAttribute('data-panel-key','rel');
      var _rHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">人 脉 关 系</div><span class="gs-panel-cnt">'+_relChars.length+'</span></div>';
      _rHtml += '<div class="gs-rel-net">';
      var _positions = [ // 6 方位（相对中心）
        {top:'20%',left:'76%',deg:-55},
        {top:'82%',left:'72%',deg:42},
        {top:'38%',left:'6%',deg:170},
        {top:'72%',left:'14%',deg:130},
        {top:'12%',left:'28%',deg:-130},
        {top:'82%',left:'40%',deg:90}
      ];
      _relChars.forEach(function(c,i){
        var pos = _positions[i] || {top:'50%',left:'50%',deg:0};
        var loy = c.loyalty || 50, amb = c.ambition || 40;
        var cls = loy >= 65 ? 'friend' : loy < 35 || amb > 75 ? 'foe' : 'neutral';
        var edgeCls = cls === 'friend' ? 'friend' : cls === 'foe' ? 'foe' : 'dashed';
        var edgeLen = 44 + Math.round(Math.random()*20);
        _rHtml += '<div class="gs-rel-edge '+edgeCls+'" style="top:50%;left:50%;width:'+edgeLen+'px;transform:rotate('+pos.deg+'deg);"></div>';
        _rHtml += '<div class="gs-rel-node '+cls+'" style="top:calc('+pos.top+' - 11px);left:calc('+pos.left+' - 11px);" title="'+esc(c.name)+'(忠'+Math.round(loy)+')">'+esc(c.name.charAt(0))+'</div>';
      });
      _rHtml += '<div class="gs-rel-node center" style="top:calc(50% - 14px);left:calc(50% - 14px);">朕</div>';
      _rHtml += '</div>';
      relP.innerHTML = _rHtml;
      wrap.appendChild(relP);
    }

    // 7.6 祭祀礼仪（月历 + 待办清单）
    var jp = document.createElement('div');
    jp.className = 'gs-panel p-jifa';
    jp.setAttribute('data-panel-key','jifa');
    var _dateForJifa = (typeof calcDateFromTurn === 'function') ? calcDateFromTurn(GM.turn || 1) : null;
    var _today = _dateForJifa ? ((((_dateForJifa.lunarDay || _dateForJifa.solarDay || 1) - 1) % 12) + 1) : (((GM.turn||1) % 12) + 1);
    var _jifaHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">祭 祀 礼 仪</div><span class="gs-panel-cnt">本月</span></div>';
    _jifaHtml += '<div class="gs-jifa-calendar">';
    var _dayLabels = ['朔','初二','祭太庙','初四','吉日','初六','初七','初八','初九','祀天','十一','望'];
    var _jifaCls = [ '', '', 'jisi', '', 'auspicious', '', '', '', '', 'jisi', '', '' ];
    for (var _di=0; _di<12; _di++){
      var c = _jifaCls[_di], isToday = (_di+1 === _today);
      _jifaHtml += '<div class="gs-jifa-cell'+(c?' '+c:'')+(isToday?' today auspicious':'')+'">'+(isToday?'今 日':_dayLabels[_di])+'</div>';
    }
    _jifaHtml += '</div>';
    _jifaHtml += '<div class="gs-jifa-row"><span class="gs-jifa-type">【祀天】</span><span class="gs-jifa-name">秋分大祀·圜丘</span><span class="gs-jifa-due">2日后</span></div>';
    _jifaHtml += '<div class="gs-jifa-row"><span class="gs-jifa-type">【祭祖】</span><span class="gs-jifa-name">太庙告庙·升祔</span><span class="gs-jifa-due">已备</span></div>';
    _jifaHtml += '<div class="gs-jifa-row"><span class="gs-jifa-type">【朝贺】</span><span class="gs-jifa-name">万寿节·百官朝贺</span><span class="gs-jifa-due">下月</span></div>';
    jp.innerHTML = _jifaHtml;
    wrap.appendChild(jp);

    // 7.7 监察百司
    var cp2 = document.createElement('div');
    cp2.className = 'gs-panel p-censor';
    cp2.setAttribute('data-panel-key','censor');
    // 尝试从 GM.memorials 统计
    var _mems = GM.memorials || [];
    var _tanhe = _mems.filter(function(m){return (m.type||m.subtype||'').indexOf('弹')>=0 || (m.content||'').indexOf('弹劾')>=0;}).length;
    var _mizou = _mems.filter(function(m){return m.subtype === '密折' || m.subtype === '密揭';}).length;
    var _censorHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">监 察 百 司</div><span class="gs-panel-cnt">4 司</span></div>';
    _censorHtml += '<div class="gs-censor-row"><span class="gs-censor-icon" style="--ce-c:var(--indigo-400,#5a6fa8);">都</span><span class="gs-censor-name">都察院</span><span class="gs-censor-alert '+(_tanhe>3?'hi':_tanhe>0?'mid':'lo')+'">弹劾 '+_tanhe+'</span></div>';
    _censorHtml += '<div class="gs-censor-row"><span class="gs-censor-icon" style="--ce-c:var(--purple-400,#8e6aa8);">厂</span><span class="gs-censor-name">东厂</span><span class="gs-censor-alert '+(_mizou>0?'hi':'lo')+'">密奏 '+_mizou+'</span></div>';
    _censorHtml += '<div class="gs-censor-row"><span class="gs-censor-icon" style="--ce-c:var(--vermillion-400);">锦</span><span class="gs-censor-name">锦衣卫</span><span class="gs-censor-alert lo">巡视</span></div>';
    _censorHtml += '<div class="gs-censor-row"><span class="gs-censor-icon" style="--ce-c:var(--celadon-400,#7eb8a7);">理</span><span class="gs-censor-name">大理寺</span><span class="gs-censor-alert mid">刑案 '+((GM.pendingCases||[]).length||0)+'</span></div>';
    cp2.innerHTML = _censorHtml;
    wrap.appendChild(cp2);

    // 7.8 宫廷日程（明日安排）
    var ap = document.createElement('div');
    ap.className = 'gs-panel p-agenda';
    ap.setAttribute('data-panel-key','agenda');
    var _aHtml = '<div class="gs-panel-hdr"><div class="gs-panel-title">宫 廷 日 程</div><span class="gs-panel-cnt">明日</span></div>';
    _aHtml += '<div class="gs-agenda-row chaoyi"><span class="gs-agenda-time">卯时</span><span class="gs-agenda-name">常 朝</span><span class="gs-agenda-with">群臣</span></div>';
    if (_relChars && _relChars[0]) _aHtml += '<div class="gs-agenda-row zhaojian"><span class="gs-agenda-time">辰时</span><span class="gs-agenda-name">召 见</span><span class="gs-agenda-with">'+esc(_relChars[0].name)+'</span></div>';
    var _memoCt = (GM.memorials||[]).filter(function(m){return !m.reviewed;}).length;
    _aHtml += '<div class="gs-agenda-row"><span class="gs-agenda-time">巳时</span><span class="gs-agenda-name">批 阅 奏 疏</span><span class="gs-agenda-with">'+_memoCt+' 封</span></div>';
    if ((GM.currentIssues||[]).length) _aHtml += '<div class="gs-agenda-row chaoyi"><span class="gs-agenda-time">午时</span><span class="gs-agenda-name">廷 议</span><span class="gs-agenda-with">'+esc((GM.currentIssues[0].title||GM.currentIssues[0].text||'要务').slice(0,6))+'</span></div>';
    _aHtml += '<div class="gs-agenda-row jisi"><span class="gs-agenda-time">申时</span><span class="gs-agenda-name">祀 节 气</span><span class="gs-agenda-with">圜丘</span></div>';
    ap.innerHTML = _aHtml;
    wrap.appendChild(ap);

    // 9. 精力气血
    var en = document.createElement('div');
    en.className = 'gs-energy';
    en.setAttribute('data-panel-key','energy');
    var energy = GM._energy != null ? GM._energy : 80;
    var energyMax = GM._energyMax || 100;
    var pct = Math.round((energy/energyMax)*100);
    en.innerHTML = '<div class="gs-energy-hdr"><span class="gs-energy-lbl">精 力 气 血</span><span class="gs-energy-val">'+Math.round(energy)+' <span class="max">/ '+energyMax+'</span></span></div>'
      + '<div class="gs-energy-bar"><div class="gs-energy-fill" style="width:'+pct+'%;"></div></div>'
      + '<div class="gs-energy-tick"><span>疲</span><span>可议</span><span>充</span></div>';
    wrap.appendChild(en);

    gr.appendChild(wrap);
  };

  // 四时物候圆盘颜色（通过 data-season 属性）
  try {
    var _style = document.createElement('style');
    _style.textContent = '.gs-season-disc[data-season="春"]::after{content:"春";color:var(--celadon-400,#7eb8a7);}'
      + '.gs-season-disc[data-season="夏"]::after{content:"夏";color:var(--amber-400,#c9a045);}'
      + '.gs-season-disc[data-season="秋"]::after{content:"秋";color:var(--amber-400,#c9a045);}'
      + '.gs-season-disc[data-season="冬"]::after{content:"冬";color:var(--indigo-400,#5a6fa8);}';
    document.head.appendChild(_style);
  } catch(e){try{window.TM&&TM.errors&&TM.errors.captureSilent(e,'tm-shell-extras');}catch(_){}}

  // ═══════════════════════════════════════════════════════════════════
  //  界面主题 · 字号 · 字体 实装（暴露为 window 全局·给 onclick 调用）
  // ═══════════════════════════════════════════════════════════════════

  if (window.TMThemeFont) {
    try { window.TMThemeFont.restore(); } catch(_){}
    return;
  }

  // 主题 → 覆盖 :root CSS 变量（通过 <style id="_tmThemeOverride">）
  var THEME_PALETTES = {
    plain: { // 素纸·默认金-朱
      bg:'#1a1510', surface:'#2a2218', fg:'#f4eadd',
      primary:'#c9a85f', accent:'#b84738', info:'#7eb8a7', warn:'#c9a045',
      gold1:'#b89a53', gold2:'#c9a85f', gold3:'#d4be7a',
      verm1:'#8f3428', verm2:'#b84738', verm3:'#d15c47',
      cela:'#6a9a7f'
    },
    ink: { // 水墨·冷调
      bg:'#1a1a22', surface:'#282834', fg:'#d9c9a9',
      primary:'#a69470', accent:'#6b5d47', info:'#b0b8c4', warn:'#c9c4a8',
      gold1:'#6b5d47', gold2:'#a69470', gold3:'#c2b596',
      verm1:'#5a4038', verm2:'#7a5548', verm3:'#a07058',
      cela:'#607080'
    },
    vermillion: { // 朱砂·浓朱
      bg:'#1e0f0c', surface:'#2e1a14', fg:'#fce6d8',
      primary:'#d15c47', accent:'#8f3428', info:'#c9a045', warn:'#e89078',
      gold1:'#b89a53', gold2:'#c9a85f', gold3:'#e8c888',
      verm1:'#8f3428', verm2:'#b84738', verm3:'#d15c47',
      cela:'#8a7050'
    },
    celadon: { // 青绿·山水
      bg:'#0f1814', surface:'#1a2420', fg:'#e8f0e0',
      primary:'#6a9a7f', accent:'#4a7a5f', info:'#b89a53', warn:'#d9c9a9',
      gold1:'#8a9060', gold2:'#b89a53', gold3:'#d9c9a9',
      verm1:'#7a5548', verm2:'#a07058', verm3:'#c08878',
      cela:'#6a9a7f'
    }
  };
  window._tmApplyTheme = function(name, el) {
    var pal = THEME_PALETTES[name] || THEME_PALETTES.plain;
    // 色板令牌连同 RGB 三元组一起改（与 tm-theme-font.js 同）
    var rgb = function(hex) {
      var h = String(hex).replace('#', '');
      return [0, 2, 4].map(function(i){ return parseInt(h.slice(i, i + 2), 16); }).join(',');
    };
    var css = ':root{'
      + '--color-background:' + pal.bg + ';'
      + '--color-surface:' + pal.surface + ';'
      + '--color-foreground:' + pal.fg + ';'
      + '--color-primary:' + pal.primary + ';'
      + '--color-accent:' + pal.accent + ';'
      + '--color-info:' + pal.info + ';'
      + '--color-warning:' + pal.warn + ';'
      + '--gold-400:' + pal.gold2 + ';--gold-400-rgb:' + rgb(pal.gold2) + ';'
      + '--gold-500:' + pal.gold1 + ';--gold-500-rgb:' + rgb(pal.gold1) + ';'
      + '--gold-300:' + pal.gold3 + ';--gold-300-rgb:' + rgb(pal.gold3) + ';'
      + '--vermillion-400:' + pal.verm2 + ';--vermillion-400-rgb:' + rgb(pal.verm2) + ';'
      + '--vermillion-500:' + pal.verm1 + ';--vermillion-500-rgb:' + rgb(pal.verm1) + ';'
      + '--vermillion-300:' + pal.verm3 + ';--vermillion-300-rgb:' + rgb(pal.verm3) + ';'
      + '--celadon-400:' + pal.cela + ';--celadon-400-rgb:' + rgb(pal.cela) + ';'
      + '--bg-2:' + pal.bg + ';'
      + '--bg-3:' + pal.surface + ';'
      + '}';
    var st = document.getElementById('_tmThemeOverride');
    if (!st) { st = document.createElement('style'); st.id = '_tmThemeOverride'; document.head.appendChild(st); }
    st.textContent = css;
    try { localStorage.setItem('tm.theme', name); } catch(_){}
    // UI: 高亮当前卡
    if (el) {
      var parent = el.parentElement;
      if (parent) {
        parent.querySelectorAll('.gs-theme-card').forEach(function(c){ c.classList.remove('active'); });
        el.classList.add('active');
      }
    }
    if (typeof toast === 'function') toast('主题·' + (name==='plain'?'素纸':name==='ink'?'水墨':name==='vermillion'?'朱砂':'青绿'));
  };

  // 字号 → 覆盖 --text-* 比例
  var SIZE_SCALES = { sm: 0.85, md: 1.0, lg: 1.15, xl: 1.32 };
  var SIZE_BASE = { xs:0.95, sm:1.05, base:1.18, md:1.28, lg:1.42, xl:1.60, xl2:1.90, xl3:2.45 };
  window._tmApplySize = function(size, el) {
    var s = SIZE_SCALES[size] || 1.0;
    var css = ':root{'
      + '--text-xs:' + (SIZE_BASE.xs*s).toFixed(2) + 'rem;'
      + '--text-sm:' + (SIZE_BASE.sm*s).toFixed(2) + 'rem;'
      + '--text-base:' + (SIZE_BASE.base*s).toFixed(2) + 'rem;'
      + '--text-md:' + (SIZE_BASE.md*s).toFixed(2) + 'rem;'
      + '--text-lg:' + (SIZE_BASE.lg*s).toFixed(2) + 'rem;'
      + '--text-xl:' + (SIZE_BASE.xl*s).toFixed(2) + 'rem;'
      + '--text-2xl:' + (SIZE_BASE.xl2*s).toFixed(2) + 'rem;'
      + '--text-3xl:' + (SIZE_BASE.xl3*s).toFixed(2) + 'rem;'
      + '}';
    var st = document.getElementById('_tmSizeOverride');
    if (!st) { st = document.createElement('style'); st.id = '_tmSizeOverride'; document.head.appendChild(st); }
    st.textContent = css;
    try { localStorage.setItem('tm.fontSize', size); } catch(_){}
    if (el) {
      var parent = el.parentElement;
      if (parent) {
        parent.querySelectorAll('.gs-sz-btn').forEach(function(b){ b.classList.remove('active'); });
        el.classList.add('active');
      }
    }
    if (typeof toast === 'function') toast('字号·' + (size==='sm'?'小':size==='md'?'中':size==='lg'?'大':'特大'));
  };

  window._tmApplyBodyFont = function(font) {
    var css = ':root{--font-serif:"' + font + '","STKaiti","KaiTi","楷体","Noto Serif SC","SimSun",serif;}';
    var st = document.getElementById('_tmBodyFontOverride');
    if (!st) { st = document.createElement('style'); st.id = '_tmBodyFontOverride'; document.head.appendChild(st); }
    st.textContent = css;
    try { localStorage.setItem('tm.fontBody', font); } catch(_){}
    if (typeof toast === 'function') toast('正文字体·' + font);
  };

  window._tmApplyTitleFont = function(font) {
    var css = '.home-title,.turn-summary-bar,.gs-panel-title,.gs-drawer-title,.mem-title,.wdp-title,.hy-title,.bn-title,h1,h2,h3,h4{font-family:"' + font + '","STKaiti","KaiTi","楷体",serif !important;}';
    var st = document.getElementById('_tmTitleFontOverride');
    if (!st) { st = document.createElement('style'); st.id = '_tmTitleFontOverride'; document.head.appendChild(st); }
    st.textContent = css;
    try { localStorage.setItem('tm.fontTitle', font); } catch(_){}
    if (typeof toast === 'function') toast('标题字体·' + font);
  };

  // 启动时恢复已保存的设置
  try {
    var _sv = localStorage.getItem('tm.theme'); if (_sv && _sv !== 'plain') window._tmApplyTheme(_sv);
    var _sz = localStorage.getItem('tm.fontSize'); if (_sz && _sz !== 'md') window._tmApplySize(_sz);
    var _bf = localStorage.getItem('tm.fontBody'); if (_bf && _bf !== 'STKaiti') window._tmApplyBodyFont(_bf);
    var _tf = localStorage.getItem('tm.fontTitle'); if (_tf && _tf !== 'STKaiti') window._tmApplyTitleFont(_tf);
  } catch(_){}
})();

// ═══════════════════════════════════════════════════════════════════
// 右上时间区·click 弹 popover·B 方案 LOCKED §3.1
// ═══════════════════════════════════════════════════════════════════
(function(){
  'use strict';
  function buildPopContent(){
    var lines = [];
    lines.push('<div class="btp-title">天 时</div>');
    var di = (typeof calcDateFromTurn === 'function') ? calcDateFromTurn(GM.turn || 1) : null;
    var ts = (typeof getTSText === 'function') ? getTSText(GM.turn || 1) : '';
    if (ts) lines.push('<div class="btp-row"><span class="btp-k">主历</span><span class="btp-v">' + ts + '</span></div>');
    if (di){
      var ay = di.adYear;
      var ayStr = (ay < 0) ? ('前 ' + Math.abs(ay) + ' 年') : (ay + ' 年');
      lines.push('<div class="btp-row"><span class="btp-k">公元</span><span class="btp-v">' + ayStr + '</span></div>');
      if (di.gzYearStr) lines.push('<div class="btp-row"><span class="btp-k">岁次</span><span class="btp-v">' + di.gzYearStr + ' 年</span></div>');
      if (di.season) lines.push('<div class="btp-row"><span class="btp-k">时令</span><span class="btp-v">' + di.season + '</span></div>');
      if (di.lunarMonth){
        var lm = di.lunarMonth;
        var lmName = (typeof lunarMonthName === 'function') ? lunarMonthName(lm) : (lm + '月');
        lines.push('<div class="btp-row"><span class="btp-k">月分</span><span class="btp-v">' + lmName + '</span></div>');
      }
      if (di.gzDayStr) lines.push('<div class="btp-row"><span class="btp-k">日辰</span><span class="btp-v">' + di.gzDayStr + ' 日</span></div>');
    }
    lines.push('<div class="btp-divider"></div>');
    var wn = document.getElementById('bar-weather-name');
    var wd = document.getElementById('bar-weather-desc');
    if (wn && wn.textContent) lines.push('<div class="btp-row"><span class="btp-k">节气</span><span class="btp-v">' + wn.textContent + '</span></div>');
    if (wd && wd.textContent) lines.push('<div class="btp-row"><span class="btp-k">物候</span><span class="btp-v">' + wd.textContent + '</span></div>');
    lines.push('<div class="btp-row"><span class="btp-k">回合</span><span class="btp-v">第 ' + (GM.turn || 1) + ' 回合</span></div>');
    return lines.join('');
  }
  function showPop(){
    var pop = document.getElementById('bar-time-pop');
    if (!pop) return;
    pop.innerHTML = buildPopContent();
    pop.style.display = 'block';
  }
  function hidePop(){
    var pop = document.getElementById('bar-time-pop');
    if (pop) pop.style.display = 'none';
  }
  function togglePop(){
    var pop = document.getElementById('bar-time-pop');
    if (!pop) return;
    if (pop.style.display === 'block') hidePop(); else showPop();
  }
  // 延迟绑·#bar-time 由 player-core 渲染前已存在 (在 index.html 静态 DOM 内)
  function bind(){
    var bt = document.getElementById('bar-time');
    if (!bt) return false;
    if (bt._tmBoundTime) return true;
    bt._tmBoundTime = true;
    bt.addEventListener('click', function(e){ e.stopPropagation(); togglePop(); });
    document.addEventListener('click', function(e){
      var pop = document.getElementById('bar-time-pop');
      if (pop && pop.style.display === 'block' && !pop.contains(e.target) && e.target !== bt && !bt.contains(e.target)){
        hidePop();
      }
    });
    document.addEventListener('keydown', function(e){
      if (e.key === 'Escape'){
        var pop = document.getElementById('bar-time-pop');
        if (pop && pop.style.display === 'block') hidePop();
      }
    });
    return true;
  }
  if (document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})();

// ═══════════════════════════════════════════════════════════════
// ★Wave2·军令移防(2026-07-07)：军事要务面板「移防」钮的目的地选择模态。
//   全叶级政区 datalist(可输可选)→MarchSystem.orderMarch 确定性下单·拒单诚实给因。
//   自包含小模块(esc 自带)·仅 MarchSystem 开闸时按钮才渲染(见 §2.8)。
// ═══════════════════════════════════════════════════════════════
(function(){
  'use strict';
  function _e(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  function _leafDivisions(){
    var names = [], seen = {};
    try {
      var G = window.GM || {};
      var roots = G.adminHierarchy || {};
      Object.keys(roots).forEach(function(fk){
        var list = roots[fk] && (roots[fk].divisions || roots[fk].children);
        (function walk(arr){
          if (!Array.isArray(arr)) return;
          arr.forEach(function(d){
            if (!d) return;
            var kids = d.divisions || d.children;
            if (kids && kids.length) walk(kids);
            else if (d.name && !seen[d.name]) { seen[d.name] = 1; names.push(d.name); }
          });
        })(list);
      });
    } catch(_) {}
    return names.slice(0, 400);
  }
  window._tmShellMarchPrompt = function(armyRef){
    if (typeof MarchSystem === 'undefined' || typeof MarchSystem.orderMarch !== 'function') return;
    var G = window.GM || {};
    var army = null;
    (G.armies || []).some(function(a){ if (a && (a.id === armyRef || a.name === armyRef)) { army = a; return true; } return false; });
    var aName = (army && army.name) || armyRef || '此军';
    var old = document.getElementById('tm-march-dest-modal');
    if (old) old.remove();
    var wrap = document.createElement('div');
    wrap.id = 'tm-march-dest-modal';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:1600;background:rgba(0,0,0,0.55);display:flex;align-items:center;justify-content:center;';
    var opts = _leafDivisions().map(function(n){ return '<option value="' + _e(n) + '"></option>'; }).join('');
    wrap.innerHTML = '<div style="background:var(--color-elevated,#20232a);border:1px solid var(--color-border-subtle,#4a4436);border-radius:10px;padding:1rem 1.2rem;max-width:340px;width:88%;">'
      + '<div style="font-weight:700;margin-bottom:0.5rem;">军令 · ' + _e(aName) + ' 移防</div>'
      + '<div style="font-size:0.75rem;opacity:0.75;margin-bottom:0.5rem;">现驻：' + _e((army && (army.garrison || army.location)) || '不明') + '。指定目的地（可输可选）：</div>'
      + '<input id="tm-march-dest-input" list="tm-march-dest-list" style="width:100%;padding:0.4rem 0.5rem;margin-bottom:0.7rem;box-sizing:border-box;" placeholder="目的地">'
      + '<datalist id="tm-march-dest-list">' + opts + '</datalist>'
      + '<div style="display:flex;gap:0.5rem;justify-content:flex-end;">'
      + '<button type="button" class="bt bs bsm" data-march-cancel="1">罢</button>'
      + '<button type="button" class="bt bs bsm" data-march-go="1" style="font-weight:700;">发军令</button>'
      + '</div></div>';
    wrap.addEventListener('click', function(e){
      if (e.target === wrap || (e.target.closest && e.target.closest('[data-march-cancel]'))) { wrap.remove(); return; }
      var go = e.target.closest && e.target.closest('[data-march-go]');
      if (!go) return;
      var inp = document.getElementById('tm-march-dest-input');
      var to = (inp && inp.value) || '';
      var res = MarchSystem.orderMarch((army && (army.id || army.name)) || armyRef, to);
      if (res && res.ok) {
        if (typeof toast === 'function') toast('军令已发：' + aName + ' 移防 ' + to + '（约 ' + ((res.order && res.order.totalTurns) || '?') + ' 回合）');
        wrap.remove();
        try { if (typeof renderLeftPanel === 'function') renderLeftPanel(); } catch(_) {}
      } else {
        if (typeof toast === 'function') toast((res && res.reason) || '军令未能成行');
      }
    });
    document.body.appendChild(wrap);
    try { var i2 = document.getElementById('tm-march-dest-input'); if (i2) i2.focus(); } catch(_) {}
  };
})();
