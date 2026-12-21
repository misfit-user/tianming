// tm-ai-infra-conversation.js — 多轮调法 callAIConversation（推演两分·推1a）
//
// 裁判是一条持续的对话（tuiyan-liangfen.md 3.3、3.11）：每一轮把系统词、工具清单和整条对话发出去，
// 收回模型的话和若干工具调用。旧调法（callAI / callAIWithTools）每次只发一条用户消息，这里另写，
// tm-ai-infra.js 不动，旧调用照旧走原路。接口层其余照用：主次档配置、排队、首响应与总时长期限、
// 429/5xx 重试、取消、存档变更即作废、用量统计、思考参数（TM.AIOptions）。
//
// 补的三样：
//   1. 发整条对话：模型的话、工具调用、工具结果按各家格式接回去；
//   2. 不强制调工具：模型可以直接说话（裁判收工靠它）；
//   3. 原样带回：Anthropic 的 thinking/redacted_thinking（带 signature）、Gemini 的 thoughtSignature、
//      OpenAI 兼容各家的 reasoning_content / reasoning / reasoning_details，下一轮照原样发回。
// 中转不认原生工具时改用文字协议（<tool_calls> 块），同一套对话照样接多轮。
//
// 对话（与各家无关的中立格式）：
//   { system: '系统词', tools: [{ name, description, parameters }], transport: 'native' | 'text',
//     messages: [
//       { role: 'user', text, notes },
//       { role: 'assistant', text, toolCalls: [{ id, name, input }], thinking, raw },   // 上一次的 result.assistant 原样放回
//       { role: 'tool', results: [{ id, name, content, isError }], text, notes }         // 这一轮的回执；text 是附在回执后的话
//     ] }
//   notes：后补的话（字串列表），接在原话后面发。发出去的话一字不改，后补的另起一块（Anthropic、Gemini）
//   或接在原文后面（OpenAI 兼容），前缀缓存才吃得上（推1c，tuiyan-liangfen.md 3.9）。
// 回：{ ok, error, assistant, text, thinking, toolCalls, stop, truncated, usage, wire, transport, switched, protocolError }
//   ok=false：这一轮没拿到能接进对话的回答（error.code 说明为什么），assistant 为 null，不要接进对话。
//   ok=true：assistant 原样接到 messages 末尾；toolCalls 里带 invalid 的，回执要回一条错误。
//   switched：这一轮从原生工具改走了文字协议，调用方把 conversation.transport 记成 'text'，之后一直走文字。
// 录制（回合录制 v3）推1d 接；这一刀不进录制，也不接管线，游戏里还没有地方调它。
(function(global) {
  'use strict';

  var WIRES = { anthropic: 1, gemini: 1, openai: 1 };
  var DEFAULT_MAX_TOKENS = 8192;
  var REFUSAL_FINISH = /^(SAFETY|RECITATION|PROHIBITED_CONTENT|BLOCKLIST|SPII|IMAGE_SAFETY|LANGUAGE)$/;

  function copy(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
  function str(value) { return value == null ? '' : String(value); }
  function failure(code, message, extra) {
    var e = new Error(message || code);
    e.code = code;
    if (extra) Object.keys(extra).forEach(function(k) { e[k] = extra[k]; });
    return e;
  }

  // ─── 端点：按地址判是哪家的格式（与设置里拉模型列表同一判法，tm-api-models.js） ───
  function endpoint(cfg) {
    var raw = str(cfg.url).trim(), u;
    try { u = new URL(raw); } catch (_) { throw failure('config', 'API地址未配置'); }
    if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username || u.password || u.hash) {
      throw failure('config', 'API地址格式不安全（仅支持 http/https，且不可内嵌账密或片段）');
    }
    var host = u.hostname.toLowerCase(), path = u.pathname.replace(/\/+$/, '');
    var model = str(cfg.model).replace(/^models\//, '');
    var wire = 'openai';
    if (/\/chat\/completions$/.test(path)) wire = 'openai';
    else if (/:(?:stream)?generateContent$/i.test(path)) wire = 'gemini';
    else if (host === 'generativelanguage.googleapis.com' && !/\/openai(?:\/|$)/.test(path)) wire = 'gemini';
    else if (/\/messages$/.test(path) || host === 'api.anthropic.com') wire = 'anthropic';
    if (wire === 'openai') {
      if (!/\/chat\/completions$/.test(path)) u.pathname = path + '/chat/completions';
    } else if (wire === 'gemini') {
      if (/:streamGenerateContent$/i.test(path)) u.pathname = path.replace(/:streamGenerateContent$/i, ':generateContent');
      else if (!/:generateContent$/i.test(path)) {
        if (!model) throw failure('config', '未填写模型名');
        var base = path || '/v1beta';
        u.pathname = (/\/models$/.test(base) ? base : base + '/models') + '/' + model + ':generateContent';
      }
    } else if (!/\/messages$/.test(path)) {
      u.pathname = (path || '/v1') + '/messages';
    }
    var key = str(cfg.key), headers = { 'Content-Type': 'application/json' };
    if (wire === 'anthropic') {
      headers['x-api-key'] = key; headers['anthropic-version'] = '2023-06-01';
      if (host === 'api.anthropic.com') headers['anthropic-dangerous-direct-browser-access'] = 'true'; // 网页直连官方接口过跨域
    } else if (wire === 'gemini') {
      if (!u.searchParams.has('key')) headers['x-goog-api-key'] = key;
    } else headers.Authorization = 'Bearer ' + key;
    return { wire: wire, url: u.href, host: host, headers: headers, model: model };
  }

  function tierConfig(tier) {
    var cfg = null;
    if (typeof _getAITier === 'function') cfg = _getAITier(tier);
    var ai = (typeof P !== 'undefined' && P && P.ai) || {};
    if (!cfg) cfg = { key: ai.key || '', url: ai.url || '', model: ai.model || '', thinking: ai.thinking, thinkingProtocol: ai.thinkingProtocol };
    if (!cfg.key) throw failure('config', 'API未配置');
    if (!cfg.url) throw failure('config', 'API地址未配置');
    return cfg;
  }

  // ─── 对话自检：工具调用和结果一一对上，否则必被接口拒 ───
  function validate(conv) {
    if (!conv || typeof conv !== 'object') throw failure('conversation-invalid', '对话为空');
    var list = conv.messages;
    if (!Array.isArray(list) || !list.length) throw failure('conversation-invalid', '对话没有消息');
    if (!list[0] || list[0].role !== 'user') throw failure('conversation-invalid', '对话须以玩家（user）消息开头');
    if (list[list.length - 1].role === 'assistant') throw failure('conversation-invalid', '对话末尾是模型的话，没有要它回的');
    var names = {};
    (conv.tools || []).forEach(function(t) { if (t && t.name) names[t.name] = true; });
    for (var i = 0; i < list.length; i++) {
      var m = list[i] || {}, prev = list[i - 1] || {};
      if (m.notes != null && !Array.isArray(m.notes)) throw failure('conversation-invalid', '第 ' + (i + 1) + ' 条：notes 应是字串列表');
      if (m.role === 'user') { if (!joinText(m.text, m)) throw failure('conversation-invalid', '第 ' + (i + 1) + ' 条：消息为空'); continue; }
      if (m.role === 'assistant') {
        var calls = m.toolCalls || [], ids = {};
        if (!calls.length && !str(m.text).trim() && !(m.raw && m.raw.message)) throw failure('conversation-invalid', '第 ' + (i + 1) + ' 条：模型的话为空');
        calls.forEach(function(c) {
          if (!c || !c.id || !c.name) throw failure('conversation-invalid', '第 ' + (i + 1) + ' 条：工具调用缺编号或名字');
          if (ids[c.id]) throw failure('conversation-invalid', '第 ' + (i + 1) + ' 条：工具调用编号重复 ' + c.id);
          ids[c.id] = true;
        });
        var next = list[i + 1];
        if (calls.length && (!next || next.role !== 'tool')) throw failure('conversation-invalid', '第 ' + (i + 1) + ' 条：工具调用后面没有回执');
        continue;
      }
      if (m.role === 'tool') {
        var asked = (prev.role === 'assistant' && prev.toolCalls) || [];
        if (!asked.length) throw failure('conversation-invalid', '第 ' + (i + 1) + ' 条：回执前面没有工具调用');
        var got = {};
        (m.results || []).forEach(function(r) {
          if (!r || !r.id) throw failure('conversation-invalid', '第 ' + (i + 1) + ' 条：回执缺编号');
          if (got[r.id]) throw failure('conversation-invalid', '第 ' + (i + 1) + ' 条：回执编号重复 ' + r.id);
          if (!asked.some(function(c) { return c.id === r.id; })) throw failure('conversation-invalid', '第 ' + (i + 1) + ' 条：回执 ' + r.id + ' 没有对应的工具调用');
          got[r.id] = true;
        });
        asked.forEach(function(c) { if (!got[c.id]) throw failure('conversation-invalid', '第 ' + (i + 1) + ' 条：工具调用 ' + c.id + ' 没有回执'); });
        continue;
      }
      throw failure('conversation-invalid', '第 ' + (i + 1) + ' 条：不认识的角色 ' + str(m.role));
    }
    return names;
  }

  // 一条回执配上它对应的调用（Gemini 要工具名，原生编号要原样带回）
  function pairedCall(list, index, id) {
    var prev = list[index - 1];
    var calls = (prev && prev.toolCalls) || [];
    for (var i = 0; i < calls.length; i++) if (calls[i].id === id) return calls[i];
    return null;
  }
  function sameRaw(m, wire, transport) { return !!(m.raw && m.raw.wire === wire && m.raw.transport === transport && m.raw.message); }
  function resultText(r) { var t = str(r.content); return t.trim() ? t : '（无内容）'; }
  // 原话加后补的话，去掉空的（接口不收只含空白的块）
  function pieces(text, m) {
    var notes = Array.isArray(m && m.notes) ? m.notes : [];
    return [str(text)].concat(notes.map(str)).filter(function(t) { return t.trim(); });
  }
  function joinText(text, m) { return pieces(text, m).join('\n\n'); }

  // ─── 文字协议：中转不认原生工具时，工具清单写进系统词，调用写成 <tool_calls> 块 ───
  var textProtocol = {
    system: function(system, tools) {
      var lines = ['', '', '【调用工具的写法】本接口不认原生工具调用，改用文字：',
        '要调用工具，在回答末尾写一个 <tool_calls> 块，块里是一个 JSON 数组，每项 {"name":"工具名","input":{参数}}；一轮可以调几个。',
        '不调用工具时，不要写这个块。工具的结果会在下一条消息的 <tool_results> 块里交回，每条注明编号和工具名，按调用的先后排。',
        '可用的工具：'];
      (tools || []).forEach(function(t) {
        lines.push('- ' + t.name + '：' + str(t.description));
        lines.push('  参数：' + JSON.stringify(t.parameters || { type: 'object', properties: {} }));
      });
      return str(system) + lines.join('\n');
    },
    calls: function(calls) {
      return '<tool_calls>\n' + JSON.stringify((calls || []).map(function(c) { return { id: c.id, name: c.name, input: c.input }; })) + '\n</tool_calls>';
    },
    assistant: function(m) {
      var text = str(m.text);
      return (m.toolCalls || []).length ? (text ? text + '\n\n' : '') + textProtocol.calls(m.toolCalls) : text;
    },
    results: function(m, list, index) {
      var body = (m.results || []).map(function(r) {
        var call = pairedCall(list, index, r.id);
        return '<result id="' + r.id + '" name="' + str(r.name || (call && call.name)) + '"' + (r.isError ? ' error="true"' : '') + '>\n' + resultText(r) + '\n</result>';
      }).join('\n');
      return '<tool_results>\n' + body + '\n</tool_results>' + (str(m.text).trim() ? '\n\n' + m.text : '');
    },
    // 只认最后一个 <tool_calls> 块；块外的话是模型说的话
    parse: function(text, round) {
      var all = str(text), at = all.lastIndexOf('<tool_calls>');
      if (at < 0) return { text: all.trim(), calls: [] };
      var end = all.indexOf('</tool_calls>', at);
      var inner = all.slice(at + 12, end < 0 ? all.length : end).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
      var said = (all.slice(0, at) + (end < 0 ? '' : all.slice(end + 13))).trim();
      var parsed;
      try { parsed = JSON.parse(inner); }
      catch (e1) {
        try { parsed = typeof robustParseJSON === 'function' ? robustParseJSON(inner) : null; }
        catch (e2) { parsed = null; }
      }
      if (parsed && !Array.isArray(parsed) && Array.isArray(parsed.tool_calls)) parsed = parsed.tool_calls;
      if (parsed && !Array.isArray(parsed) && typeof parsed === 'object' && parsed.name) parsed = [parsed];
      if (!Array.isArray(parsed)) return { text: said, calls: [], error: end < 0 ? '<tool_calls> 块没有收尾' : '<tool_calls> 块里不是 JSON 数组' };
      var calls = parsed.map(function(c, i) {
        c = c || {};
        var input = c.input !== undefined ? c.input : c.arguments;
        if (typeof input === 'string') { try { input = JSON.parse(input); } catch (_) { input = null; } }
        return { id: 't' + round + '_' + (i + 1), name: str(c.name), input: input };
      });
      return { text: said, calls: calls };
    }
  };

  // ─── 各家的请求格式 ───
  function anthropicAssistant(m, transport) {
    if (sameRaw(m, 'anthropic', transport)) return { role: 'assistant', content: copy(m.raw.message.content) };
    if (transport === 'text') return { role: 'assistant', content: [{ type: 'text', text: textProtocol.assistant(m) }] };
    var content = [];
    if (str(m.text).trim()) content.push({ type: 'text', text: m.text });
    (m.toolCalls || []).forEach(function(c) { content.push({ type: 'tool_use', id: c.id, name: c.name, input: c.input && typeof c.input === 'object' ? c.input : {} }); });
    return { role: 'assistant', content: content };
  }
  function splitVolatileSystem(system) {
    var s = str(system);
    if (!s) return [];
    // 若系统词尾段带「层0·问天」或「本局心得清单」等跨回合易变段，拆成「静前缀 + 动尾段」，
    // 让 Anthropic 把缓存断点钉在静前缀上，新增问天指令或心得时不击穿前段缓存。
    var cut = -1;
    var markers = ['\n\n【层0·', '\n\n【本局心得清单】'];
    markers.forEach(function(m) {
      var idx = s.indexOf(m);
      if (idx > 0 && (cut < 0 || idx < cut)) cut = idx;
    });
    if (cut > 0) {
      var head = s.slice(0, cut);
      var tail = s.slice(cut + 2);
      if (head.trim() && tail.trim()) return [head, tail];
    }
    return [s];
  }
  function buildAnthropic(conv, transport, ctx) {
    var list = conv.messages, out = [];
    // 后补的话各占一块：发过的块一字不改，缓存按块往前找得到
    function texts(text, m) { return pieces(text, m).map(function(t) { return { type: 'text', text: t }; }); }
    list.forEach(function(m, i) {
      if (m.role === 'user') out.push({ role: 'user', content: texts(m.text, m) });
      else if (m.role === 'assistant') out.push(anthropicAssistant(m, transport));
      else if (transport === 'text') out.push({ role: 'user', content: texts(textProtocol.results(m, list, i), m) });
      else {
        // tool_result 块必须排在这条消息的最前面，附带的话放在后面
        var blocks = (m.results || []).map(function(r) {
          var b = { type: 'tool_result', tool_use_id: r.id, content: resultText(r) };
          if (r.isError) b.is_error = true;
          return b;
        });
        out.push({ role: 'user', content: blocks.concat(texts(m.text, m)) });
      }
    });
    var system = transport === 'text' ? textProtocol.system(conv.system, conv.tools) : str(conv.system);
    var body = { model: ctx.model, max_tokens: ctx.maxTokens, messages: out };
    if (ctx.temperature != null) body.temperature = ctx.temperature;
    if (system) {
      var sysParts = transport === 'text' ? [system] : splitVolatileSystem(system);
      body.system = sysParts.map(function(part) { return { type: 'text', text: part }; });
    }
    if (transport !== 'text' && (conv.tools || []).length) {
      body.tools = conv.tools.map(function(t) { return { name: t.name, description: str(t.description), input_schema: t.parameters || { type: 'object', properties: {} } }; });
    }
    // 前缀缓存（3.9）：三断点（≤4 上限）——工具清单末尾一处、静系统词一处、对话末尾一处；会话里撞过 400 就不再打
    if (!(typeof _aiCacheCtrlDisabled !== 'undefined' && _aiCacheCtrlDisabled)) {
      if (Array.isArray(body.tools) && body.tools.length) {
        body.tools[body.tools.length - 1].cache_control = { type: 'ephemeral' };
      }
      if (body.system && body.system.length) body.system[0].cache_control = { type: 'ephemeral' };
      var last = out[out.length - 1], blocks = last && last.content;
      if (Array.isArray(blocks) && blocks.length) blocks[blocks.length - 1] = Object.assign({}, blocks[blocks.length - 1], { cache_control: { type: 'ephemeral' } });
    }
    return body;
  }

  var OPENAI_REASONING = ['reasoning_content', 'reasoning', 'reasoning_details'];
  function openaiAssistantFromRaw(message) {
    var out = { role: 'assistant', content: message.content === undefined ? null : copy(message.content) };
    if (Array.isArray(message.tool_calls) && message.tool_calls.length) {
      out.tool_calls = message.tool_calls.map(function(tc) {
        var fn = tc.function || {};
        return { id: tc.id, type: 'function', function: { name: fn.name, arguments: typeof fn.arguments === 'string' ? fn.arguments : JSON.stringify(fn.arguments || {}) } };
      });
    }
    OPENAI_REASONING.forEach(function(k) { if (message[k] != null) out[k] = copy(message[k]); });
    return out;
  }
  function buildOpenAI(conv, transport, ctx) {
    var list = conv.messages;
    var system = transport === 'text' ? textProtocol.system(conv.system, conv.tools) : str(conv.system);
    var out = system ? [{ role: 'system', content: system }] : [];
    // 后补的话接在原文后面：按字节的前缀不变，各家的自动缓存照吃
    list.forEach(function(m, i) {
      if (m.role === 'user') out.push({ role: 'user', content: joinText(m.text, m) });
      else if (m.role === 'assistant') {
        if (sameRaw(m, 'openai', transport)) out.push(openaiAssistantFromRaw(m.raw.message));
        else if (transport === 'text') out.push({ role: 'assistant', content: textProtocol.assistant(m) });
        else {
          var a = { role: 'assistant', content: str(m.text) };
          if ((m.toolCalls || []).length) a.tool_calls = m.toolCalls.map(function(c) { return { id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.input && typeof c.input === 'object' ? c.input : {}) } }; });
          out.push(a);
        }
      } else if (transport === 'text') out.push({ role: 'user', content: joinText(textProtocol.results(m, list, i), m) });
      else {
        (m.results || []).forEach(function(r) { out.push({ role: 'tool', tool_call_id: r.id, content: resultText(r) }); });
        var said = joinText(m.text, m);
        if (said) out.push({ role: 'user', content: said });
      }
    });
    // 走 OpenAI 兼容接口的 Claude 模型也支持显式 cache_control（撞 400 由 stripCacheMarks 脱回纯字串并本会话停用）
    if (/claude/i.test(str(ctx.model)) && !(typeof _aiCacheCtrlDisabled !== 'undefined' && _aiCacheCtrlDisabled)) {
      if (out.length && out[0].role === 'system' && typeof out[0].content === 'string' && out[0].content) {
        var sysSegs = transport === 'text' ? [out[0].content] : splitVolatileSystem(out[0].content);
        out[0] = {
          role: 'system',
          content: sysSegs.map(function(part, idx) {
            return idx === 0 ? { type: 'text', text: part, cache_control: { type: 'ephemeral' } } : { type: 'text', text: part };
          })
        };
      }
      for (var ui = out.length - 1; ui >= 0; ui--) {
        if (out[ui] && out[ui].role === 'user' && typeof out[ui].content === 'string' && out[ui].content.trim()) {
          out[ui] = { role: 'user', content: [{ type: 'text', text: out[ui].content, cache_control: { type: 'ephemeral' } }] };
          break;
        }
      }
    }
    var body = { model: ctx.model, messages: out, max_tokens: ctx.maxTokens };
    if (ctx.temperature != null) body.temperature = ctx.temperature;
    // OpenAI 官方接口支持 prompt_cache_key 路由到同一 KV 缓存分片；三方中转不发以免撞 400
    if (ctx.host === 'api.openai.com' && str(ctx.cacheKey)) {
      body.prompt_cache_key = str(ctx.cacheKey).slice(0, 64);
    }
    // 不发 tool_choice：有工具时各家缺省就是 auto，由模型自己选调不调；也免了思考模式拒收 tool_choice
    if (transport !== 'text' && (conv.tools || []).length) {
      body.tools = conv.tools.map(function(t) { return { type: 'function', function: { name: t.name, description: str(t.description), parameters: t.parameters || { type: 'object', properties: {} } } }; });
    }
    return body;
  }

  function buildGemini(conv, transport, ctx) {
    var list = conv.messages, contents = [];
    // 后补的话各占一段：发过的段一字不改
    function texts(text, m) { return pieces(text, m).map(function(t) { return { text: t }; }); }
    list.forEach(function(m, i) {
      if (m.role === 'user') contents.push({ role: 'user', parts: texts(m.text, m) });
      else if (m.role === 'assistant') {
        if (sameRaw(m, 'gemini', transport)) contents.push(Object.assign({ role: 'model' }, copy(m.raw.message), { role: 'model' }));
        else if (transport === 'text') contents.push({ role: 'model', parts: [{ text: textProtocol.assistant(m) }] });
        else {
          var parts = [];
          if (str(m.text).trim()) parts.push({ text: m.text });
          (m.toolCalls || []).forEach(function(c) { parts.push({ functionCall: { name: c.name, args: c.input && typeof c.input === 'object' ? c.input : {} } }); });
          contents.push({ role: 'model', parts: parts });
        }
      } else if (transport === 'text') contents.push({ role: 'user', parts: texts(textProtocol.results(m, list, i), m) });
      else {
        var responses = (m.results || []).map(function(r) {
          var call = pairedCall(list, i, r.id) || {};
          var fr = { name: str(r.name || call.name), response: r.isError ? { error: resultText(r) } : { output: resultText(r) } };
          if (call.nativeId) fr.id = call.id; // 接口给过编号的才带回
          return { functionResponse: fr };
        });
        contents.push({ role: 'user', parts: responses.concat(texts(m.text, m)) });
      }
    });
    var system = transport === 'text' ? textProtocol.system(conv.system, conv.tools) : str(conv.system);
    var body = { contents: contents, generationConfig: { maxOutputTokens: ctx.maxTokens } };
    if (ctx.temperature != null) body.generationConfig.temperature = ctx.temperature;
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    if (transport !== 'text' && (conv.tools || []).length) {
      // Gemini REST v1beta 的 parameters（OpenAPI 子集）拒收 additionalProperties 与数组 type；
      // 正式 JSON Schema 须经 parametersJsonSchema 传，若旧中转不认再在 400 自愈里清洗回 parameters。
      body.tools = [{ functionDeclarations: conv.tools.map(function(t) { return { name: t.name, description: str(t.description), parametersJsonSchema: t.parameters || { type: 'object', properties: {} } }; }) }];
    }
    return body;
  }

  var BUILD = { anthropic: buildAnthropic, openai: buildOpenAI, gemini: buildGemini };

  // ─── 各家的回答：拆成说的话、思考、工具调用，原样留一份下一轮发回 ───
  function parseAnthropicBlocks(blocks) {
    var text = '', thinking = [], calls = [];
    (blocks || []).forEach(function(b) {
      if (!b || typeof b !== 'object') return;
      if (b.type === 'text' && typeof b.text === 'string') text += b.text;
      else if (b.type === 'thinking' && typeof b.thinking === 'string') thinking.push(b.thinking);
      else if (b.type === 'redacted_thinking') thinking.push('〔思考已加密〕');
      else if (b.type === 'tool_use' && b.name) calls.push({ id: str(b.id), name: b.name, input: b.input, nativeId: !!b.id });
    });
    return { text: text, thinking: thinking.join('\n'), calls: calls };
  }
  // 接回去的块只留各类型该有的字段；thinking 的 signature、redacted_thinking 的 data 一字不动
  function cleanAnthropicBlocks(blocks) {
    return (blocks || []).filter(function(b) { return b && typeof b === 'object' && b.type; }).map(function(b) {
      if (b.type === 'text') return { type: 'text', text: str(b.text) };
      if (b.type === 'thinking') return { type: 'thinking', thinking: str(b.thinking), signature: b.signature };
      if (b.type === 'redacted_thinking') return { type: 'redacted_thinking', data: b.data };
      if (b.type === 'tool_use') return { type: 'tool_use', id: b.id, name: b.name, input: b.input && typeof b.input === 'object' ? b.input : {} };
      return copy(b);
    }).filter(function(b) { return !(b.type === 'text' && !b.text.trim()); }); // 接口不收空白的 text 块
  }

  function decodeArguments(raw) {
    if (raw && typeof raw === 'object') return raw;
    if (raw == null || raw === '') return {};
    try { return JSON.parse(raw); } catch (_) { return undefined; }
  }

  function anthropicTermination(out, data, compatible) {
    var sr = str(data.stop_reason), u = data.usage || {};
    out.contextFull = sr === 'model_context_window_exceeded';
    out.stop = sr === 'refusal' ? 'refusal' : (sr === 'max_tokens' || out.contextFull) ? 'length' :
      compatible ? (out.calls.length ? 'tool_use' : 'end') :
      sr === 'tool_use' ? 'tool_use' : (sr === 'end_turn' || sr === 'stop_sequence') ? 'end' : 'other';
    out.usage = { input: +u.input_tokens || 0, output: +u.output_tokens || 0,
      cacheRead: +u.cache_read_input_tokens || 0, cacheWrite: +u.cache_creation_input_tokens || 0 };
  }

  function parseResponse(wire, data, round) {
    var out = { text: '', thinking: '', calls: [], stop: 'other', refused: false, truncated: false, contextFull: false, malformed: false, rawMessage: null, usage: null };
    if (!data || typeof data !== 'object') throw failure('response-invalid', '回答不是 JSON 对象');
    if (wire === 'anthropic') {
      if (!Array.isArray(data.content)) throw failure('response-invalid', '回答缺 content');
      var a = parseAnthropicBlocks(data.content);
      out.text = a.text; out.thinking = a.thinking; out.calls = a.calls;
      anthropicTermination(out, data, false);
      out.rawMessage = { role: 'assistant', content: cleanAnthropicBlocks(data.content) };
    } else if (wire === 'gemini') {
      var cand = data.candidates && data.candidates[0];
      if (!cand) {
        if (data.promptFeedback && data.promptFeedback.blockReason) { out.stop = 'refusal'; out.refused = true; return out; }
        throw failure('response-invalid', '回答缺 candidates');
      }
      var parts = (cand.content && Array.isArray(cand.content.parts)) ? cand.content.parts : [];
      var thoughts = [];
      parts.forEach(function(p, i) {
        if (!p || typeof p !== 'object') return;
        if (p.functionCall && p.functionCall.name) {
          var fc = p.functionCall;
          out.calls.push({ id: fc.id ? str(fc.id) : 'g' + round + '_' + (i + 1), name: fc.name, input: fc.args === undefined ? {} : fc.args, nativeId: !!fc.id });
        } else if (typeof p.text === 'string') {
          if (p.thought === true) thoughts.push(p.text); else out.text += p.text;
        }
      });
      out.thinking = thoughts.join('\n');
      var fr = str(cand.finishReason);
      out.stop = fr === 'MAX_TOKENS' ? 'length' : REFUSAL_FINISH.test(fr) ? 'refusal' :
        out.calls.length ? 'tool_use' : (fr === 'STOP' || !fr) ? 'end' : 'other';
      out.malformed = /^(MALFORMED_FUNCTION_CALL|UNEXPECTED_TOOL_CALL)$/.test(fr);
      out.rawMessage = { role: 'model', parts: copy(parts) }; // thoughtSignature 跟着各自的 part 原样带回
      var g = data.usageMetadata || {};
      var cachedG = +g.cachedContentTokenCount || 0;
      out.usage = { input: Math.max(0, (+g.promptTokenCount || 0) - cachedG), output: (+g.candidatesTokenCount || 0) + (+g.thoughtsTokenCount || 0), cacheRead: cachedG, cacheWrite: 0 };
    } else {
      var choice = data.choices && data.choices[0];
      if (!choice || !choice.message) {
        // 个别中转在 OpenAI 地址上回 Anthropic 式的 content[]
        if (Array.isArray(data.content)) {
          var x = parseAnthropicBlocks(data.content);
          out.text = x.text; out.thinking = x.thinking; out.calls = x.calls.map(function(c) { return Object.assign({}, c, { nativeId: false }); });
          anthropicTermination(out, data, true);
          out.refused = out.stop === 'refusal';
          out.truncated = out.stop === 'length';
          return out;
        }
        throw failure('response-invalid', '回答缺 choices');
      }
      var msg = choice.message;
      var content = msg.content;
      if (typeof content === 'string') out.text = content;
      else if (Array.isArray(content)) out.text = content.map(function(p) { return p && (p.type === 'text' || p.type === 'output_text') ? str(p.text) : ''; }).join('');
      out.thinking = typeof msg.reasoning_content === 'string' ? msg.reasoning_content : typeof msg.reasoning === 'string' ? msg.reasoning : '';
      var tcs = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
      tcs.forEach(function(tc, i) {
        var fn = (tc && tc.function) || {};
        if (!fn.name) return;
        out.calls.push({ id: tc.id ? str(tc.id) : 'o' + round + '_' + (i + 1), name: fn.name, input: decodeArguments(fn.arguments), nativeId: !!tc.id, rawArguments: fn.arguments });
      });
      if (!out.calls.length && msg.function_call && msg.function_call.name) {
        out.calls.push({ id: 'o' + round + '_1', name: msg.function_call.name, input: decodeArguments(msg.function_call.arguments), nativeId: false });
      }
      var fin = str(choice.finish_reason);
      out.stop = (fin === 'length' || fin === 'max_tokens') ? 'length' : fin === 'content_filter' || msg.refusal ? 'refusal' : out.calls.length ? 'tool_use' : (fin === 'stop' || !fin) ? 'end' : 'other';
      var raw = openaiAssistantFromRaw(msg);
      if (out.calls.some(function(c) { return !c.nativeId; })) {
        raw.tool_calls = out.calls.map(function(c) { return { id: c.id, type: 'function', function: { name: c.name, arguments: typeof c.rawArguments === 'string' ? c.rawArguments : JSON.stringify(c.input || {}) } }; });
        delete raw.function_call;
      }
      out.rawMessage = raw;
      var o = data.usage || {};
      var cachedO = +((o.prompt_tokens_details && o.prompt_tokens_details.cached_tokens) ||
        (o.input_tokens_details && o.input_tokens_details.cached_tokens) ||
        o.prompt_cache_hit_tokens || o.cache_read_input_tokens || o.cached_tokens || 0);
      var writeO = +(o.cache_creation_input_tokens || o.prompt_cache_write_tokens || 0);
      out.usage = { input: Math.max(0, (+o.prompt_tokens || 0) - cachedO), output: +o.completion_tokens || 0, cacheRead: cachedO, cacheWrite: writeO };
    }
    out.refused = out.stop === 'refusal';
    out.truncated = out.stop === 'length';
    return out;
  }

  // ─── 发一次：排队、首响应与总时长期限、429/5xx 重试、协议自愈（缓存标记、思考字段各脱一次） ───
  function stripCacheMarks(body, wire) {
    var found = false;
    function scrub(blocks) { (blocks || []).forEach(function(b) { if (b && b.cache_control) { delete b.cache_control; found = true; } }); }
    if (Array.isArray(body.tools)) scrub(body.tools);
    if (Array.isArray(body.system)) scrub(body.system);
    (body.messages || []).forEach(function(m) {
      if (!m || !Array.isArray(m.content)) return;
      var had = m.content.some(function(b) { return b && b.cache_control; });
      scrub(m.content);
      // OpenAI 兼容接口里专为 cache_control 包装的纯 text 数组块，脱标记后拍回纯字符串以防代理拒收数组型 content
      if (had && wire === 'openai' && m.content.every(function(b) { return b && b.type === 'text' && typeof b.text === 'string'; })) {
        m.content = m.content.map(function(b) { return b.text; }).join('\n\n');
      }
    });
    return found;
  }
  function stripReasoning(body) {
    var found = false;
    (body.messages || []).forEach(function(m) { OPENAI_REASONING.forEach(function(k) { if (m && m[k] !== undefined) { delete m[k]; found = true; } }); });
    return found;
  }
  function sanitizeGeminiSchema(node) {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map(sanitizeGeminiSchema);
    var out = {};
    Object.keys(node).forEach(function(k) {
      if (k === 'additionalProperties' || k === '$schema' || k === 'default' || k === 'title') return;
      var v = node[k];
      if (k === 'type' && Array.isArray(v)) {
        out.type = v.find(function(x) { return x && x !== 'null'; }) || 'string';
        return;
      }
      if (k === 'properties' && v && typeof v === 'object') {
        var props = {};
        Object.keys(v).forEach(function(pk) { props[pk] = sanitizeGeminiSchema(v[pk]); });
        if (Object.keys(props).length) out.properties = props;
        return;
      }
      if (k === 'items' && v && typeof v === 'object') { out.items = sanitizeGeminiSchema(v); return; }
      out[k] = copy(v);
    });
    return out;
  }
  function fallbackGeminiParameters(body) {
    var found = false;
    (body && Array.isArray(body.tools) ? body.tools : []).forEach(function(tg) {
      (tg && Array.isArray(tg.functionDeclarations) ? tg.functionDeclarations : []).forEach(function(fd) {
        if (fd && fd.parametersJsonSchema !== undefined) {
          var clean = sanitizeGeminiSchema(fd.parametersJsonSchema);
          delete fd.parametersJsonSchema;
          if (clean && clean.properties && Object.keys(clean.properties).length) fd.parameters = clean;
          found = true;
        }
      });
    });
    return found;
  }

  async function transmit(target, body, opts) {
    return _aiWithStreamScope(Object.assign({}, opts, { id: opts.id || 'conversation' }), function(scoped) {
      var configured = scoped._configuredRetries === true;
      var maxRetries = scoped.maxRetries == null ? 2 : Math.max(0, Math.min(configured ? 20 : 6, Math.floor(Number(scoped.maxRetries) || 0)));
      scoped.retryBudget = scoped.retryBudget || _aiCreateRetryBudget({ maxAttempts: maxRetries + 3, configuredRetries: configured, totalTimeoutMs: _aiTotalResponseTimeout(scoped) });
      var run = function() { return attempts(target, body, scoped, maxRetries); };
      return (typeof _aiQueue !== 'undefined' && _aiQueue && typeof _aiQueue.enqueue === 'function')
        ? _aiQueue.enqueue(run, scoped.priority || 'normal', { signal: scoped.signal, tier: scoped.tier, timeoutMs: _aiQueueWaitTimeout(scoped) })
        : run();
    });
  }

  async function attempts(target, body, scoped, maxRetries) {
    var retried = 0, repaired = {};
    var fetchImpl = typeof _tmAIFetch === 'function' ? _tmAIFetch : fetch;
    var firstWait = _aiFirstResponseTimeout(body.max_tokens || body.max_completion_tokens || (body.generationConfig && body.generationConfig.maxOutputTokens), scoped);
    while (true) {
      if (scoped._streamGuard) scoped._streamGuard();
      if (_aiRateGate.delay(scoped.tier)) await _aiRateGate.resume(scoped, scoped.signal);
      var beforeWire = typeof scoped._beforeWire === 'function' ? function() {
        if (scoped._streamGuard) scoped._streamGuard();
        scoped._beforeWire();
      } : null;
      if (beforeWire) beforeWire(); // 排队、限流、重试以后；原普通对话没有这个约束。
      _aiClaimRetryAttempt(scoped.retryBudget);
      var ctrl = new AbortController(), timedOut = false, reject, deadline = new Promise(function(_r, j) { reject = j; });
      deadline.catch(function() { return null; });
      var wait = _aiStartResponseWait(scoped, firstWait, function(e) { timedOut = e && e.name === 'TimeoutError'; reject(e); ctrl.abort(e); });
      var onAbort = function() { var e = _aiCancelledError(scoped.signal); reject(e); ctrl.abort(e); };
      if (scoped.signal) { if (scoped.signal.aborted) onAbort(); else scoped.signal.addEventListener('abort', onAbort, { once: true }); }
      try {
        var init = { method:'POST', headers:target.headers, body:JSON.stringify(body), signal:ctrl.signal,
          timeoutMs:firstWait, waitForCompleteResponse:true, totalResponseTimeoutMs:_aiTotalResponseTimeout(scoped) };
        if (beforeWire) init._beforeWire=beforeWire;
        var resp = await Promise.race([fetchImpl(target.url, init), deadline]);
        wait.headers(resp.ok, resp.status);
        if (resp.ok) {
          var data;
          try { data = await Promise.race([resp.json(), deadline]); }
          catch (jsonError) {
            if (ctrl.signal.aborted) throw jsonError;
            if (jsonError && jsonError.name === 'SyntaxError') throw failure('response-invalid', '回答不是合法 JSON');
            // 回答头到了、正文读到一半断了：请求已到对方那里，可能已花了钱。裁判按「断流」计次，和一个字没收到的「连不上」分开（3.12）
            throw failure('AI_STREAM_BROKEN', '回答读到一半断了');
          }
          if (scoped._streamGuard) scoped._streamGuard();
          return data;
        }
        var errText = '';
        try { errText = str(await Promise.race([resp.text(), deadline])); }
        catch (readError) { if (ctrl.signal.aborted) throw readError; errText = ''; }
        var quotaExhausted = typeof _isQuotaExhaustedResponse === 'function' ? _isQuotaExhaustedResponse(resp.status, errText) : (resp.status === 402);
        var backoff = (resp.status === 429 && quotaExhausted) ? null : _aiRateGate.observe(resp, scoped.tier, retried, target.url);
        if (((resp.status === 429 && !quotaExhausted) || resp.status >= 500) && retried < maxRetries) {
          wait.dispose();
          await _aiBudgetedRetryWait(backoff != null ? backoff : _aiRetryDelay(resp, retried), scoped.signal, scoped.retryBudget);
          retried++;
          continue;
        }
        var contextLength = _isContextLengthResponse(resp.status, errText);
        if (resp.status === 400 && !contextLength && !repaired.cache && stripCacheMarks(body, target.wire)) {
          repaired.cache = true;
          if (typeof _aiCacheCtrlDisabled !== 'undefined') _aiCacheCtrlDisabled = true; // 与旧调法同一个会话闸：代理不认缓存标记，整局不再打
          continue;
        }
        if (resp.status === 400 && !contextLength && !repaired.cacheKey && body.prompt_cache_key) {
          delete body.prompt_cache_key;
          repaired.cacheKey = true;
          continue;
        }
        if (resp.status === 400 && !contextLength && !repaired.reasoning && /reasoning/i.test(errText) && stripReasoning(body)) {
          repaired.reasoning = true;
          continue;
        }
        if (resp.status === 400 && !contextLength && !repaired.geminiSchema && /parametersJsonSchema|parameters_json_schema/i.test(errText) && fallbackGeminiParameters(body)) {
          repaired.geminiSchema = true;
          continue;
        }
        var retryAfter = backoff;
        var errExtra = { status: resp.status, retryAfterMs: retryAfter };
        if (quotaExhausted) errExtra.quotaExhausted = true;
        throw failure(contextLength ? 'context-length' : 'http', 'HTTP ' + resp.status, errExtra);
      } catch (e) {
        if (timedOut && !(scoped.signal && scoped.signal.aborted) && e && !e.code) e.code = 'AI_TIMEOUT';
        throw e;
      } finally {
        wait.dispose();
        if (scoped.signal) scoped.signal.removeEventListener('abort', onAbort);
      }
    }
  }

  function errorInfo(e) {
    var code = str(e && e.code), status = Number(e && e.status) || 0;
    var mapped = code === 'AI_ABORTED' || (e && e.name === 'AbortError') ? 'aborted'
      : (code === 'AI_TIMEOUT' || code === 'AI_REQUEST_DEADLINE' || (e && e.name === 'TimeoutError')) ? 'timeout'
      : code === 'AI_STREAM_BROKEN' ? 'broken'
      : code === 'AI_QUEUE_TIMEOUT' ? 'queue-timeout'
      : code === 'AI_STALE_WORLD' ? 'stale-world'
      : code === 'AI_RETRY_BUDGET' ? 'retry-budget'
      : code === 'AI_THINKING_CONFIG' ? 'config'
      : /^AI_MOBILE_/.test(code) ? 'network'
      : (code === 'context-length' || code === 'http' || code === 'config' || code === 'conversation-invalid' || code === 'response-invalid' || code === 'tool-unsupported') ? code
      : (!status && (e && e.name === 'TypeError' || /failed to fetch|network|ECONN|ENOTFOUND|fetch failed/i.test(str(e && e.message)))) ? 'network'
      : status ? 'http' : 'failed';
    // 只回分类、状态码和人话，不回请求正文、接口原话或密钥
    var human = mapped === 'conversation-invalid' || mapped === 'response-invalid' ? null : typeof _tmAiErrHuman === 'function' ? _tmAiErrHuman(e) : null;
    if (!human && e && e.quotaExhausted) human = 'AI 账户额度不足或欠费——请前往所用 API 平台查看余额充值，或更换密钥。';
    var info = { code: mapped, status: status, message: human || str(e && e.message).slice(0, 200) };
    if (e && e.quotaExhausted) info.quotaExhausted = true;
    if (e && e.retryAfterMs != null) info.retryAfterMs = e.retryAfterMs;
    return info;
  }

  function usageOf(usage) {
    var u = usage || { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    return { input: u.input, output: u.output, cacheRead: u.cacheRead, cacheWrite: u.cacheWrite, context: u.input + u.cacheRead + u.cacheWrite };
  }
  function recordUsage(raw, usage, id) {
    if (typeof TokenUsageTracker !== 'undefined' && TokenUsageTracker && typeof TokenUsageTracker.record === 'function') {
      TokenUsageTracker.record({ prompt_tokens: usage.context, completion_tokens: usage.output }, id || 'conversation');
    }
    if (raw && typeof _recordCacheStats === 'function') _recordCacheStats(raw);
  }
  function rawUsage(wire, data) { return wire === 'gemini' ? data && data.usageMetadata : data && data.usage; }

  function provenNative(conv) {
    return conv.messages.some(function(m) { return m.role === 'assistant' && m.raw && m.raw.transport === 'native' && (m.toolCalls || []).length; });
  }
  // 回答整段是一个工具调用的 JSON（或 <tool_calls> 块），且点了清单里的工具名
  function looksLikeTextToolCall(text, names) {
    var found = [], t = str(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    if (!t) return false;
    function take(v) {
      if (!v || typeof v !== 'object') return;
      if (Array.isArray(v)) { v.forEach(take); return; }
      if (Array.isArray(v.tool_calls)) { v.tool_calls.forEach(take); return; }
      if (typeof v.name === 'string') found.push(v.name);
    }
    var parsed = null;
    try { parsed = JSON.parse(t); }
    catch (_) {
      try { parsed = typeof robustParseJSON === 'function' ? robustParseJSON(t) : null; }
      catch (__) { parsed = null; }
    }
    take(parsed);
    if (/<tool_calls>/.test(t)) textProtocol.parse(t, 0).calls.forEach(function(c) { found.push(c.name); });
    return found.some(function(n) { return names[n]; });
  }
  // 中转静默丢弃了 body.tools：发了较长的原生工具清单（≥2000 字符），接口实报输入 token 却不到工具清单字数的 1/12（正常至少 1/4）
  function toolsSilentlyDropped(conv, parsed) {
    var tools = conv && Array.isArray(conv.tools) ? conv.tools : [];
    if (!tools.length || !parsed || !parsed.usage) return false;
    var ctxTok = (Number(parsed.usage.input) || 0) + (Number(parsed.usage.cacheRead) || 0) + (Number(parsed.usage.cacheWrite) || 0);
    if (ctxTok <= 0) return false;
    var toolsChars = 0;
    try { toolsChars = JSON.stringify(tools).length; } catch (_) { return false; }
    return toolsChars >= 2000 && ctxTok < Math.floor(toolsChars / 12);
  }

  async function round(conv, target, transport, ctx, opts) {
    var body = BUILD[target.wire](conv, transport, ctx);
    if (global.TM && global.TM.AIOptions) body = global.TM.AIOptions.apply(body, ctx.cfg, target.wire);
    var data = await transmit(target, body, opts);
    var parsed = parseResponse(target.wire, data, ctx.round);
    if (transport === 'text') {
      var tp = textProtocol.parse(parsed.text, ctx.round);
      parsed.text = tp.text; parsed.calls = tp.calls; parsed.protocolError = tp.error || null;
      if (parsed.stop === 'tool_use') parsed.stop = 'end';
      if (tp.calls.length && parsed.stop === 'end') parsed.stop = 'tool_use';
    }
    parsed.data = data;
    return parsed;
  }

  /**
   * 多轮调法：发整条对话，收一轮回答。
   * @param {object} conversation 中立格式的对话（见文件头）
   * @param {{tier?:string, maxTokens?:number, temperature?:number, signal?:AbortSignal, maxRetries?:number, id?:string, priority?:string, round?:number}} [opts]
   *   round：第几轮，用来给没有原生编号的调用编号；不给就按对话里模型说过几次算。对话压过前情的，由调用方给一个一直往上数的。
   */
  function callAIConversation(conversation, opts) {
    if (global.TM?.RefereeRehearsalStorage?.name) return Promise.reject(Object.assign(new Error('Offline rehearsal does not use the configured conversation transport'),{code:'REFEREE_OFFLINE_ONLY'}));
    opts = opts || {};
    return recorded(conversation, opts, function() { return converse(conversation, opts); });
  }
  // 回合录制：每一轮拿到的回答进录制，重放时照录下的回（种类 conversation，见 tm-turn-recorder.js）；不录不放时原样直通。
  // 裁判续办照推演日志放的回答也从这里过（run 交出日志里的那份）：续办的那一回合照录制重放，没有日志也原样复现
  function recorded(conversation, opts, run) {
    var recorder = global.TM && global.TM.TurnRecorder, c = conversation || {};
    return recorder ? recorder.call('conversation', [c.system, c.tools, c.messages, c.transport], { id: (opts && opts.id) || 'conversation' }, run) : run();
  }
  async function converse(conversation, opts) {
    var wire = null, transport = conversation && conversation.transport === 'text' ? 'text' : 'native', switched = null;
    try {
      var names = validate(conversation);
      var cfg = tierConfig(opts.tier);
      var target = endpoint(cfg);
      wire = target.wire;
      var ai = (typeof P !== 'undefined' && P && P.ai) || {};
      var temperature = opts.temperature != null ? Number(opts.temperature) : (typeof ai.temp === 'number' ? ai.temp : 0.7);
      var ctx = {
        cfg: cfg, model: target.model, host: target.host,
        cacheKey: str(opts.cacheKey || (conversation && conversation.cacheKey)),
        maxTokens: Math.max(1, Math.floor(Number(opts.maxTokens) || DEFAULT_MAX_TOKENS)),
        temperature: Number.isFinite(temperature) ? temperature : null,
        round: Number(opts.round) >= 1 ? Math.floor(Number(opts.round)) : conversation.messages.filter(function(m) { return m.role === 'assistant'; }).length + 1
      };
      var parsed;
      try { parsed = await round(conversation, target, transport, ctx, opts); }
      catch (e) {
        // 原生工具没走通过、又是请求本身被拒（400）：这条对话改走文字协议，这一轮重发
        if (transport === 'native' && Number(e && e.status) === 400 && e.code === 'http' && !provenNative(conversation) && (conversation.tools || []).length) {
          switched = { from: 'native', reason: 'http-400' };
          transport = 'text';
          parsed = await round(conversation, target, transport, ctx, opts);
        } else throw e;
      }
      // 中转收了工具清单却没交给模型：模型把调用写成了文字，或接口实报输入 token 远小于工具清单（静默丢弃了 body.tools）。
      // 没走通过原生的，改走文字协议重发这一轮；若模型已明确拒答、截断或工具格式畸形，直接按对应错误返回。
      var spent = null;
      var textLike = looksLikeTextToolCall(parsed.text, names);
      var stripped = !textLike && toolsSilentlyDropped(conversation, parsed);
      if (transport === 'native' && !switched && !parsed.refused && !parsed.truncated && !parsed.malformed &&
          !parsed.calls.length && !provenNative(conversation) && (conversation.tools || []).length && (textLike || stripped)) {
        spent = usageOf(parsed.usage);
        recordUsage(rawUsage(wire, parsed.data), spent, opts.id);
        switched = { from: 'native', reason: stripped ? 'tools-stripped' : 'tools-ignored' };
        transport = 'text';
        parsed = await round(conversation, target, transport, ctx, opts);
      }
      var usage = usageOf(parsed.usage);
      recordUsage(rawUsage(wire, parsed.data), usage, opts.id);
      // 计费的几项算上这一轮作废的那次请求（花了钱），循环按它记花费；context 只看最后一次请求，是上下文占了多少
      if (spent) ['input', 'output', 'cacheRead', 'cacheWrite'].forEach(function(k) { usage[k] += spent[k]; });
      var base = { wire: wire, transport: transport, switched: switched, usage: usage, thinking: parsed.thinking, stop: parsed.stop, truncated: parsed.truncated };
      if (parsed.truncated) {
        // 半截的调用一个也不执行，这一轮重发（3.12）
        return Object.assign(base, { ok: false, assistant: null, text: parsed.text, toolCalls: [], droppedToolCalls: parsed.calls.length,
          error: { code: 'ai-text-truncated', status: 0, contextFull: !!parsed.contextFull, message: parsed.contextFull ? '上下文已满，回答被截断' : '回答超出输出上限被截断' } });
      }
      if (parsed.refused) return Object.assign(base, { ok: false, assistant: null, text: parsed.text, toolCalls: [], error: { code: 'ai-text-refused', status: 0, message: '模型拒绝回答' } });
      if (parsed.malformed) return Object.assign(base, { ok: false, assistant: null, text: parsed.text, toolCalls: [], error: { code: 'tool-call-malformed', status: 0, message: '模型写出的工具调用格式不对' } });
      if (!parsed.calls.length && !str(parsed.text).trim() && !parsed.protocolError) {
        return Object.assign(base, { ok: false, assistant: null, text: '', toolCalls: [],
          error: { code: parsed.thinking ? 'ai-text-reasoning-only' : 'ai-text-empty', status: 0, message: parsed.thinking ? '这一轮只有思考，没有说话也没调工具' : '这一轮是空回答' } });
      }
      var toolCalls = parsed.calls.map(function(c) {
        var call = { id: c.id, name: c.name, input: c.input };
        if (c.nativeId) call.nativeId = true;
        if (!names[c.name]) call.invalid = 'unknown-tool';
        else if (c.input === undefined || c.input === null || typeof c.input !== 'object' || Array.isArray(c.input)) call.invalid = 'bad-input';
        if (call.invalid && (call.input === undefined || call.input === null || typeof call.input !== 'object')) call.input = {};
        return call;
      });
      var assistant = { role: 'assistant', text: parsed.text, toolCalls: toolCalls, thinking: parsed.thinking };
      if (parsed.rawMessage) assistant.raw = { wire: wire, transport: transport, message: parsed.rawMessage };
      return Object.assign(base, { ok: true, assistant: assistant, text: parsed.text, toolCalls: toolCalls, protocolError: parsed.protocolError || null });
    } catch (e) {
      return { ok: false, wire: wire, transport: transport, switched: switched, assistant: null, text: '', thinking: '', toolCalls: [], stop: 'error', truncated: false,
        usage: usageOf(null), error: errorInfo(e) };
    }
  }

  global.TM = global.TM || {};
  global.TM.AIConversation = { call: callAIConversation, recorded: recorded, endpoint: endpoint, textProtocol: textProtocol, DEFAULT_MAX_TOKENS: DEFAULT_MAX_TOKENS };
  global.callAIConversation = callAIConversation;
})(typeof window !== 'undefined' ? window : globalThis);
