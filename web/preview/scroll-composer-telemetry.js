// 国师输入栏的用量视图只读真实会话计量。未报告的数值保持未知，固定演练不冒充正式生成。
(function(global){
  'use strict';
  const nativeView=new WeakMap(), localView=new WeakMap(), nodes=new Set();
  const fmtInt=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:0});
  const fmtRate=new Intl.NumberFormat('zh-CN',{style:'percent',maximumFractionDigits:1});
  const fmtSpeed=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:1,minimumFractionDigits:1});
  const valid=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
  const number=x=>valid(x)?fmtInt.format(x):'—';
  const figures=[
    ['tps','生成 TPS','M3 16a9 9 0 0 1 18 0M6 16h1m3-6 .5.7m4-1 .5-.7M18 16h-1m-5 0 4-4M5 20h14'],
    ['cache','当前缓存命中','M4 7c0-2 3.6-3.5 8-3.5S20 5 20 7s-3.6 3.5-8 3.5S4 9 4 7Zm0 0v5c0 2 3.6 3.5 8 3.5s8-1.5 8-3.5V7M4 12v5c0 2 3.6 3.5 8 3.5s8-1.5 8-3.5v-5'],
    ['context','当前上下文','M13 3a9 9 0 1 1-9.9 7.9M6 5.5l.01.01M3.7 8l.01.01M8.8 3.7l.01.01M12 8v4l3 2']
  ];
  const make=(tag,name,text)=>{
    const e=document.createElement(tag);if(name)e.className=name;if(text)e.textContent=text;return e;
  };
  let viewId=0;
  function view(oldRing=null){
    const row=make('div','r11-metrics');
    row.setAttribute('role','group');row.setAttribute('aria-label','国师生成、缓存和会话上下文');
    const tip=make('div','r11-metric-tip');tip.id='r11MetricTip-'+(++viewId);
    tip.setAttribute('role','tooltip');tip.hidden=true;
    const title=make('strong','r11-tip-title'), detail=make('span','r11-tip-detail');
    tip.append(title,detail);
    const fields={};let selected=null,pin=null;
    function select(v){
      if(selected&&selected!==v)selected.field.removeAttribute('aria-describedby');
      selected=v;tip.hidden=!v;
      if(!v)return;
      v.field.setAttribute('aria-describedby',tip.id);
      title.textContent=v.label+'：'+v.reading+(v.qualifier?' · '+v.qualifier:'');
      detail.textContent=v.detail;
    }
    for(const [key,label,path] of figures){
      const existing=key==='context' && oldRing;
      const field=existing||make('button','r11-metric');
      field.type='button';field.classList.add('r11-metric');field.dataset.r11Metric=key;
      if(!existing){
        const i=document.createElementNS('http://www.w3.org/2000/svg','svg');
        i.setAttribute('viewBox','0 0 24 24');i.setAttribute('aria-hidden','true');
        const outline=document.createElementNS(i.namespaceURI,'path');
        outline.setAttribute('d',key==='context'?'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18':path);i.append(outline);field.append(i);
      }
      row.append(field);
      const v={field,label,reading:'—',qualifier:'',detail:'',refresh(){if(selected===v)select(v);}};
      fields[key]=v;
      v.controller=new AbortController();const options={signal:v.controller.signal};
      field.addEventListener('pointerenter',()=>{if(!pin)select(v);},options);
      field.addEventListener('pointerleave',()=>{if(!pin&&row.getRootNode().activeElement!==field)select(null);},options);
      field.addEventListener('focus',()=>{if(pin!==v)pin=null;select(v);},options);
      field.addEventListener('blur',()=>{if(pin===v)pin=null;select(null);},options);
      field.addEventListener('click',()=>{if(existing){pin=null;select(null);return;}pin=pin===v?null:v;select(pin);},options);
      field.addEventListener('keydown',e=>{
        if(e.key!=='Escape'||tip.hidden)return;
        e.stopPropagation();e.preventDefault();pin=null;select(null);
      },options);
    }
    row.append(tip);return {row,fields};
  }
  function show(item,value,flag,help,source,raw){
    const {field}=item;
    const changed=item.reading!==value||item.qualifier!==flag||item.detail!==help;
    if(changed){item.reading=value;item.qualifier=flag;item.detail=help;item.refresh();}
    const read=item.label+'：'+value+(flag?'，'+flag:'');
    if(field.getAttribute('aria-label')!==read)field.setAttribute('aria-label',read);
    const tag=source||'unavailable';
    if(field.dataset.source!==tag)field.dataset.source=tag;
    const data=valid(raw)?String(raw):'';
    if(field.dataset.value!==data)field.dataset.value=data;
  }
  function paint(v,snapshot,placeholder=''){
    const single=v.single===true;
    const s=snapshot||{},f=v.fields,phase=s.phase||'idle';
    v.row.dataset.phase=phase;v.row.dataset.session=s.sessionId==null?'':String(s.sessionId);
    v.row.dataset.request=s.requestId==null?'':String(s.requestId);
    if(placeholder){
      for(const x of Object.values(f))show(x,'—','',placeholder,'unavailable',null);
      return;
    }
    const t=s.tps||{},streaming=phase==='streaming',processing=['waiting','streaming','between'].includes(phase);
    const speedKnown=valid(t.value)&&!v.offline;
    const estimate=t.source==='estimated-stream';
    const requestAvg=t.source==='provider-request-average';
    const speedFlag=speedKnown?(streaming?(estimate?'实时估算':'实时'):(requestAvg?'请求均速':estimate?'估算':'最终')):
      processing?'待计量':phase==='settled'?'未报告':'';
    const speedTitle=speedKnown?requestAvg?'服务商输出 tokens ÷ 本次请求总耗时，含等待；不是模型纯生成速度。':
      estimate?'根据实时可见输出估计 tokens，除以已观测生成时间。服务商回传后以其用量为准。':
      '服务商输出 tokens ÷ 首尾流片的观测时段，不含首包等待；仅代表客户端观测，代理合包会影响此值。':
      '每秒生成 tokens。未得到输出用量与可用时段时，不显示为零。';
    show(f.tps,speedKnown?(estimate?'≈':'')+fmtSpeed.format(t.value)+' tok/s':'—',speedFlag,speedTitle,speedKnown?t.source:null,speedKnown?t.value:null);
    f.tps.field.dataset.phase=speedKnown?(streaming?'live':'final'):phase;
    const c=s.cache||{},hitKnown=valid(c.hitTokens)&&!v.offline,hasRate=hitKnown&&valid(c.rate)&&c.rate<=1;
    const cacheTitle=hitKnown?
      '当前请求'+(valid(c.promptTokens)?'：命中 '+number(c.hitTokens)+' / 输入 '+number(c.promptTokens)+' tokens。百分比以同一请求的全部输入为分母。':'报告了命中 tokens，但无可核对的输入分母。'):
      '当前请求未提供缓存命中 tokens。没有报告不等于 0；演练不计真实缓存。';
    show(f.cache,hitKnown?number(c.hitTokens)+' tok':'—',hasRate?fmtRate.format(c.rate):hitKnown?'':processing?'待回传':phase==='settled'?'未报告':'',
      cacheTitle,hitKnown?'provider':'unavailable',hitKnown?c.hitTokens:null);
    f.cache.field.dataset.rate=hasRate?String(c.rate):'';
    f.cache.field.dataset.prompt=valid(c.promptTokens)?String(c.promptTokens):'';
    const ctx=s.context||{},read=valid(ctx.usedTokens),limit=valid(ctx.limitTokens)&&ctx.limitTokens>0;
    const scope=single?'该次单独拟文实际输入的 tokens，不会进入或累计到国师会话。':
      ctx.source==='provider-anchored'?'按服务商已报告输入校准后估算下一轮会话负载。':
      ctx.source==='estimated-thread'?'只估计已载入的会话记录；不包含尚未组装的新请求。':
      '依据当前会话与将随下一次发送的内容估算，不是累计用量。';
    f.context.label=single?'单段请求输入':'当前上下文';
    const line=read?(single?'':'≈')+number(ctx.usedTokens)+(limit?' / '+number(ctx.limitTokens):' tok'):'—';
    show(f.context,line,read&&limit?'占本机预算 '+fmtRate.format(ctx.usedTokens/ctx.limitTokens):read?(single?'服务商报告':'估算 · 上限未知'):'',
      single?scope:read?scope+(limit?' 分母为实际配置的会话预算，不代表服务商额定窗口。':' 未知的上限不估填。'):
        '当前可复用的会话上下文占用，不是历次请求消耗的累计值。',
      ctx.source,ctx.usedTokens);
    f.context.field.dataset.limit=limit?String(ctx.limitTokens):'';
    if(v.ring){
      v.ring.hidden=false;
      const ring=v.ring.querySelector('.cr-fg');
      const ratio=read&&limit?Math.min(1,ctx.usedTokens/ctx.limitTokens):null;
      ring?.setAttribute('stroke-dashoffset',(40.84*(ratio==null?1:1-ratio)).toFixed(2));
      v.ring.classList.toggle('warn',ratio!==null&&ratio>=.70&&ratio<.85);
      v.ring.classList.toggle('bad',ratio!==null&&ratio>=.85);
    }
  }
  function refresh(){
    const s=global.TM_AuthoringAgentUI?.getComposerTelemetry?.();
    for(const ref of nodes){
      if(!ref.row.isConnected){nodes.delete(ref);continue;}
      paint(ref,s,ref.local);
    }
  }
  // 会话切换的清零和新会话重算同帧生效；供应商已经节流实时采样，不需要再延时一帧。
  document.addEventListener('tm-aa-composer-telemetry',refresh);
  function attachNative(panel){
    const composer=panel?.querySelector('#tm-aa-composer');
    if(!composer)return;
    let v=nativeView.get(panel);
    if(!v||v.row.parentElement!==composer){
      if(v)detachNative(panel);
      const ring=composer.querySelector('#tm-aa-ctxring');
      const anchor=ring&&document.createComment('国师原生上下文环');
      const ringTitle=ring?.getAttribute('title');
      if(anchor){ring.before(anchor);ring.removeAttribute('title');}
      v=view(ring);v.ring=ring;v.ringAnchor=anchor;v.ringTitle=ringTitle;
      v.offline=document.documentElement.hasAttribute('data-tm-offline');composer.append(v.row);nativeView.set(panel,v);
    }
    panel.dataset.r11Metrics='true';nodes.add(v);paint(v,global.TM_AuthoringAgentUI?.getComposerTelemetry?.());
  }
  function detachNative(panel){
    const v=panel&&nativeView.get(panel);
    if(!v)return;
    for(const f of Object.values(v.fields))f.controller.abort();
    if(v.ring){
      delete v.ring.dataset.r11Metric;
      for(const k of ['value','source','limit'])delete v.ring.dataset[k];
      v.ring.removeAttribute('aria-describedby');
      v.ring.setAttribute('aria-label','上下文用量');
      if(v.ringTitle)v.ring.setAttribute('title',v.ringTitle);
      v.ring.classList.remove('r11-metric');
      v.ringAnchor?.replaceWith(v.ring);
    }
    nodes.delete(v);v.row.remove();nativeView.delete(panel);delete panel.dataset.r11Metrics;
  }
  function attachLocal(container,offline,snapshot,single=false){
    if(!container)return;
    let v=localView.get(container);
    if(!v){v=view();container.append(v.row);localView.set(container,v);}
    v.single=single;
    paint(v,snapshot,single?'':offline?'本机交办不向模型请求；国师本机演练会明确标注。':
      '这是交办前的输入。进入完整会话后，输入框下方显示该会话的真实计量。');
  }
  (global.TM||={}).ScrollComposerTelemetry={attachNative,detachNative,attachLocal};
})(window);

