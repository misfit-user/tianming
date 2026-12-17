// Message-owned authoring progress. A pure projection of native plan/tool events;
// never runs a tool, makes a draft change, or assigns work to a message by proximity.
(function (global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var PHASES = {
    '': '待开始', decompose: '正在拆解任务', goalPlan: '等待批准计划',
    working: '执行中', goalPaused: '已暂停', goalMissing: '等待批准补缺',
    question: '等待答复', review: '等待审阅草稿', applied: '草稿已应用',
    completed: '流程已结束', interrupted: '已中断', failed: '执行失败',
    blocked: '暂时无法继续', discarded: '草稿已放弃', applying: '正在应用草稿',
    superseded: '已由后续请求接续'
  };
  var ROW_TEXT = {
    pending: '待处理', running: '进行中', completed: '已完成',
    waiting: '等待', paused: '已暂停', interrupted: '已中断',
    failed: '失败', blocked: '受阻', removed: '已移除', unfinished: '未完成',
    discarded: '未完成，已放弃', superseded: '已交给后续委托'
  };
  var OVERLAY = {
    goalPlan: 'waiting', question: 'waiting', review: 'waiting',
    goalPaused: 'paused', goalMissing: 'waiting', interrupted: 'interrupted',
    failed: 'failed', blocked: 'blocked', applying: 'waiting', discarded: 'discarded',
    superseded: 'superseded', completed: 'unfinished', applied: 'unfinished'
  };
  var OPEN_BY_DEFAULT = {
    decompose: true, goalPlan: true, working: true, goalPaused: true, goalMissing: true,
    question: true, review: true, applying: true
  };
  var MAX_STEPS = 120, MAX_TODOS = 20, MAX_SCOPES = 128, MAX_REMOVED = 120;
  var painted = new WeakMap();
  function owns(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function validText(v, max) { return typeof v === 'string' && v.length <= max && !!v.trim(); }
  function reason(v) { return typeof v === 'string' ? v.slice(0, 400).trim() : ''; }
  function nativeStatus(v) { return v === 'pending' || v === 'in_progress' || v === 'completed'; }
  function patch(obj, fields) { return Object.assign({}, obj, fields); }
  function create(messageId, kind) {
    if (!validText(messageId, 256)) return null;
    return {
      v: 1, id: messageId, origin: messageId, kind: validText(kind, 48) ? kind : '',
      phase: '', reason: '', steps: [], retiredSteps: [], todos: [], activeIndex: null, nextId: 1
    };
  }
  function phase(s, p, note) {
    return s.phase === p && s.reason === note ? s : patch(s, { phase: p, reason: note });
  }
  function pool(rows, key) {
    var byKey = new Map();
    rows.forEach(function (row) {
      var k = row[key], list = byKey.get(k);
      if (!list) { list = []; byKey.set(k, list); }
      list.push(row);
    });
    return byKey;
  }
  function take(byKey, k) {
    var list = byKey.get(k);
    return list && list.shift();
  }
  function appendRetired(existing, current, kept) {
    var removed = current.filter(function (row) { return !kept.has(row.id); });
    return removed.length ? existing.concat(removed).slice(-MAX_REMOVED) : existing;
  }
  function sameRows(a, b) {
    return a.length === b.length && a.every(function (row, i) { return row === b[i]; });
  }
  function reducePlan(s, e) {
    if (!Array.isArray(e.steps) || e.steps.length > MAX_STEPS || !e.steps.every(function (value) {
      return validText(value, 4096);
    })) return s;
    // Match exact source labels, in occurrence order for genuinely duplicate labels.
    // Never transfer status or identity to a replacement with a different label.
    var byLabel = pool(s.steps, 'label'), kept = new Set(), next = s.nextId;
    var active = s.activeIndex == null ? null : s.steps[s.activeIndex - 1], activeIndex = null;
    var rows = e.steps.map(function (label, i) {
      var previous = take(byLabel, label);
      var row = previous || { id: 'p' + next++, label: label, status: 'pending' };
      kept.add(row.id);
      if (active && active.id === row.id) activeIndex = i + 1;
      return row;
    });
    var updated = sameRows(rows, s.steps) ? s : patch(s, {
      steps: rows, retiredSteps: appendRetired(s.retiredSteps, s.steps, kept), nextId: next, activeIndex: activeIndex
    });
    if (!rows.length) return updated;
    if (e.awaitingApproval === true) return phase(updated, 'goalPlan', updated.phase === 'goalPlan' ? updated.reason : '');
    if (e.awaitingApproval === false && (!updated.phase || updated.phase === 'decompose' || updated.phase === 'goalPlan')) {
      return phase(updated, 'working', '');
    }
    return updated;
  }
  function reduceStep(s, e) {
    if (!Number.isInteger(e.index) || e.index < 1 || e.index > s.steps.length) return s;
    var row = s.steps[e.index - 1];
    // Duplicated/late start notifications cannot undo an attested completion.
    if (row.status === 'completed') return s;
    if (e.type === 'finish') {
      var done = s.steps.slice();
      done[e.index - 1] = patch(row, { status: 'completed' });
      return patch(s, { steps: done, activeIndex: s.activeIndex === e.index ? null : s.activeIndex });
    }
    if (s.activeIndex === e.index && row.status === 'in_progress') return phase(s, 'working', s.phase === 'working' ? s.reason : '');
    var rows = s.steps.slice();
    if (s.activeIndex != null && rows[s.activeIndex - 1] && rows[s.activeIndex - 1].status === 'in_progress') {
      // Moving the execution cursor is not proof that the previous step completed.
      rows[s.activeIndex - 1] = patch(rows[s.activeIndex - 1], { status: 'pending' });
    }
    rows[e.index - 1] = patch(row, { status: 'in_progress' });
    return patch(s, { steps: rows, activeIndex: e.index, phase: 'working', reason: '' });
  }
  function reduceTodo(s, e) {
    if (!validText(e.scope, 256) || !Array.isArray(e.items) || e.items.length > MAX_TODOS) return s;
    if (!e.items.every(function (item) {
      return item && validText(item.content, 120) && nativeStatus(item.status) &&
        (item.activeForm == null || (typeof item.activeForm === 'string' && item.activeForm.length <= 60));
    })) return s;
    var index = s.todos.findIndex(function (scope) { return scope.scope === e.scope; });
    if (index < 0 && (!e.items.length || s.todos.length >= MAX_SCOPES)) return s;
    var old = index < 0 ? { scope: e.scope, rows: [], retired: [] } : s.todos[index];
    var byContent = pool(old.rows, 'label'), kept = new Set(), next = s.nextId;
    var rows = e.items.map(function (item) {
      var previous = take(byContent, item.content), form = item.activeForm || '';
      var row = previous && previous.status === item.status && previous.activeForm === form ? previous : {
        id: previous ? previous.id : 't' + next++, label: item.content, status: item.status, activeForm: form
      };
      kept.add(row.id);
      return row;
    });
    if (index >= 0 && sameRows(rows, old.rows)) return s;
    var groups = s.todos.slice(), current = {
      scope: e.scope, rows: rows, retired: appendRetired(old.retired, old.rows, kept)
    };
    if (index < 0) groups.push(current);
    else groups[index] = current;
    return patch(s, { todos: groups, nextId: next });
  }
  function reduce(previous, event) {
    if (!previous || !event || previous.v !== 1) return previous;
    if (event.type === 'phase') {
      if (typeof event.phase !== 'string' || !event.phase || !owns(PHASES, event.phase)) return previous;
      return phase(previous, event.phase, owns(event, 'reason') ? reason(event.reason) :
        (previous.phase === event.phase ? previous.reason : ''));
    }
    if (event.type === 'plan') return reducePlan(previous, event);
    if (event.type === 'start' || event.type === 'finish') return reduceStep(previous, event);
    if (event.type === 'todo') return reduceTodo(previous, event);
    return previous;
  }
  // Whitelist persisted projection fields. No fallback to latest owner, DOM order,
  // unverified completion, or other archived content if the projection is corrupt.
  function hydrate(raw, expectedOrigin) {
    if (!raw || raw.v !== 1 || (expectedOrigin != null && raw.id !== expectedOrigin) || raw.id !== raw.origin) return null;
    var state = create(raw.id, raw.kind);
    if (!state || typeof raw.phase !== 'string' || !owns(PHASES, raw.phase)) return null;
    var ids = new Set(), largest = 0;
    function rows(input, max, prefix) {
      if (!Array.isArray(input) || input.length > max) throw new Error('rows');
      return input.map(function (r) {
        if (!r || typeof r.id !== 'string' || !/^[pt][1-9][0-9]{0,9}$/.test(r.id) || r.id[0] !== prefix ||
          ids.has(r.id) || !validText(r.label, prefix === 'p' ? 4096 : 120) || !nativeStatus(r.status)) throw new Error('row');
        ids.add(r.id); largest = Math.max(largest, Number(r.id.slice(1)));
        var clean = { id: r.id, label: r.label, status: r.status };
        if (prefix === 't') {
          if (typeof r.activeForm !== 'string' || r.activeForm.length > 60) throw new Error('form');
          clean.activeForm = r.activeForm;
        }
        return clean;
      });
    }
    try {
      state.steps = rows(raw.steps, MAX_STEPS, 'p');
      state.retiredSteps = rows(raw.retiredSteps, MAX_REMOVED, 'p');
      if (!Array.isArray(raw.todos) || raw.todos.length > MAX_SCOPES) return null;
      var scopes = new Set();
      state.todos = raw.todos.map(function (group) {
        if (!group || !validText(group.scope, 256) || scopes.has(group.scope)) throw new Error('scope');
        scopes.add(group.scope);
        return { scope: group.scope, rows: rows(group.rows, MAX_TODOS, 't'), retired: rows(group.retired, MAX_REMOVED, 't') };
      });
      var active = state.steps.findIndex(function (row) { return row.status === 'in_progress'; });
      if ((active < 0 ? null : active + 1) !== raw.activeIndex ||
          state.steps.filter(function (row) { return row.status === 'in_progress'; }).length > 1 ||
          !Number.isSafeInteger(raw.nextId) || raw.nextId <= largest || raw.nextId > 9999999999) return null;
      state.activeIndex = raw.activeIndex;
      state.nextId = raw.nextId;
      state.phase = raw.phase;
      state.reason = reason(raw.reason);
      return state;
    } catch (_) { return null; }
  }
  function add(parent, tag, name, marker) {
    var node = parent.ownerDocument.createElement(tag);
    if (name) node.className = name;
    if (marker) node.setAttribute(marker, '');
    parent.appendChild(node);
    return node;
  }
  function setText(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }
  function setAttr(node, name, value) {
    if (value == null) { if (node.hasAttribute(name)) node.removeAttribute(name); }
    else if (node.getAttribute(name) !== value) node.setAttribute(name, value);
  }
  function header(parent, name, marker) { return add(parent, 'div', name, marker); }
  function skeleton(owner, state, opts) {
    var card = owner.ownerDocument.createElement('details');
    card.className = 'tm-aa-task-card';
    card.setAttribute('data-task-progress', '');
    card.setAttribute('data-task-id', state.id);
    var summary = add(card, 'summary', 'tm-aa-task-summary');
    setText(add(summary, 'span', 'tm-aa-task-title'), '任务清单');
    var live = add(summary, 'span', 'tm-aa-task-summary-meta');
    live.setAttribute('aria-live', 'polite');
    var status = add(live, 'span', 'tm-aa-task-status', 'data-task-status');
    var count = add(live, 'span', 'tm-aa-task-count', 'data-task-count');
    var body = add(card, 'div', 'tm-aa-task-body');
    var why = header(body, 'tm-aa-task-reason', 'data-task-reason');
    var primary = add(body, 'ol', 'tm-aa-task-list');
    var todo = add(body, 'section', 'tm-aa-task-todos', 'data-task-todo');
    var todoLabel = header(todo, 'tm-aa-task-todo-label', 'data-task-todo-count');
    var todoList = add(todo, 'ol', 'tm-aa-task-list tm-aa-task-todo-list');
    var removed = add(body, 'section', 'tm-aa-task-removed', 'data-task-removed');
    setText(header(removed, 'tm-aa-task-removed-label'), '已移出清单');
    var removedList = add(removed, 'ol', 'tm-aa-task-list tm-aa-task-removed-list');
    var explicitOpen = !!(opts && typeof opts.defaultOpen === 'boolean');
    card.open = explicitOpen ? opts.defaultOpen : (!state.phase || !!OPEN_BY_DEFAULT[state.phase]);
    var view = {
      card: card, status: status, count: count, why: why, primary: primary, todo: todo,
      todoLabel: todoLabel, todoList: todoList, removed: removed, removedList: removedList, rows: new Map(),
      openOverridden: explicitOpen, lastOpen: card.open
    };
    // Native summary handles both click and keyboard. Let the browser toggle it;
    // subsequent paints must not overwrite that explicit choice.
    summary.addEventListener('click', function () { view.openOverridden = true; });
    painted.set(card, view);
    owner.appendChild(card);
    return view;
  }
  var DIAL_MARKS = Object.freeze({
    running: 'M8 2.15a5.85 5.85 0 0 1 5.85 5.85',
    completed: 'm5.25 8.1 1.8 1.85 3.75-3.9',
    waiting: 'M8 5.1v3.1l2 1.15', paused: 'M6.5 5.55v4.9m3-4.9v4.9',
    interrupted: 'm6 6 4 4m0-4L6 10', failed: 'M8 5.1v3.65m0 1.9v.15',
    blocked: 'M6.6 7.65V6.5a1.4 1.4 0 1 1 2.8 0v1.15m-3.6 0h4.4v3.25H5.8z',
    removed: 'M5.6 8h4.8', unfinished: 'M5.6 8h4.8', discarded: 'M5.6 8h4.8',
    superseded: 'M5.3 8h5.4M8.55 5.85 10.7 8l-2.15 2.15'
  });
  function rowView(doc) {
    var el = doc.createElement('li'), svgNs = 'http://www.w3.org/2000/svg';
    el.className = 'tm-aa-task-row';
    var glyph = add(el, 'span', 'tm-aa-task-glyph');
    glyph.setAttribute('aria-hidden', 'true');
    var icon = doc.createElementNS(svgNs, 'svg');
    icon.setAttribute('viewBox', '0 0 16 16');icon.setAttribute('focusable', 'false');
    var dial = doc.createElementNS(svgNs, 'circle');
    dial.setAttribute('class', 'tm-aa-task-dial');dial.setAttribute('cx', '8');dial.setAttribute('cy', '8');dial.setAttribute('r', '5.85');
    var mark = doc.createElementNS(svgNs, 'path');mark.setAttribute('class', 'tm-aa-task-mark');
    icon.appendChild(dial);icon.appendChild(mark);glyph.appendChild(icon);
    return {
      el: el, glyph: glyph, mark: mark,
      label: add(el, 'span', 'tm-aa-task-label'),
      status: add(el, 'span', 'tm-aa-task-row-status')
    };
  }
  function countDone(rows) {
    return rows.filter(function (entry) { return entry.row.status === 'completed'; }).length + '/' + rows.length;
  }
  function taskPhaseLabel(state, opts) {
    return opts && opts.archiveReadOnly && OPEN_BY_DEFAULT[state.phase] ?
      '仅供回看 · '+PHASES[state.phase].replace(/^等待/,'原待') : PHASES[state.phase];
  }
  function paint(log, state, opts) {
    if (!log || typeof log.querySelectorAll !== 'function' || !state || state.id !== state.origin || !validText(state.origin, 256)) return null;
    // Never interpolate untrusted IDs into selectors or attach to a neighboring bubble.
    var owners = log.querySelectorAll('.tm-aa-msg-user[data-work-message-id]'), owner = null;
    for (var i = 0; i < owners.length; i++) {
      if (owners[i].getAttribute('data-work-message-id') !== state.origin) continue;
      if (owner) return null;
      owner = owners[i];
    }
    if (!owner) return null;
    var macro = [], todos = [], removed = [];
    state.steps.forEach(function (r) { macro.push({ row: r, source: 'plan' }); });
    state.retiredSteps.forEach(function (r) { removed.push({ row: r, source: 'plan' }); });
    state.todos.forEach(function (group) {
      group.rows.forEach(function (r) { todos.push({ row: r, source: 'todo', scope: group.scope }); });
      group.retired.forEach(function (r) { removed.push({ row: r, source: 'todo', scope: group.scope }); });
    });
    if (!macro.length && !todos.length && !removed.length && !(state.kind === 'orchestrate' && state.phase)) return null;
    var view = null;
    for (var c = owner.firstElementChild; c; c = c.nextElementSibling) {
      if (c.tagName !== 'DETAILS' || !c.hasAttribute('data-task-progress') || c.getAttribute('data-task-id') !== state.id) continue;
      view = painted.get(c) || null;
      if (!view) return null; // An unmanaged lookalike is never overwritten.
      break;
    }
    view = view || skeleton(owner, state, opts);
    if (view.card.open !== view.lastOpen) view.openOverridden = true;
    if (!view.openOverridden && OPEN_BY_DEFAULT[state.phase]) view.card.open = true;
    view.lastOpen = view.card.open;
    var main = macro.length ? macro : todos, secondary = macro.length ? todos : [];
    var count = main.length ? countDone(main) : '', todoCount = secondary.length ? countDone(secondary) : '';
    setAttr(view.card, 'data-phase', state.phase);
    setAttr(view.status, 'data-task-status', state.phase);
    setText(view.status, taskPhaseLabel(state, opts));
    setAttr(view.count, 'data-task-count', count);
    setText(view.count, count ? '完成 ' + count : '');
    view.count.hidden = !count;
    view.why.hidden = !state.reason;
    setText(view.why, state.reason);
    view.primary.hidden = !main.length;
    view.todo.hidden = !secondary.length;
    setAttr(view.todoLabel, 'data-task-todo-count', todoCount);
    setText(view.todoLabel, todoCount ? '步骤内工具清单 · 完成 ' + todoCount : '');
    view.removed.hidden = !removed.length;
    var doc = owner.ownerDocument, focus = doc.activeElement, used = new Set();
    function paintList(list, entries, mode) {
      var cursor = list.firstChild;
      entries.forEach(function (entry, i) {
        var source = entry.row, row = view.rows.get(source.id);
        if (!row) { row = rowView(doc); view.rows.set(source.id, row); }
        used.add(source.id);
        var n = row.el, order = String(i + 1);
        var status = mode === 'removed' ? 'removed' : (source.status === 'in_progress' ? OVERLAY[state.phase] || 'running' : source.status);
        setAttr(n, 'data-task-row-id', source.id);
        setAttr(n, 'data-task-source', entry.source);
        setAttr(n, 'data-task-scope', entry.scope == null ? null : entry.scope);
        setAttr(n, 'data-task-order', mode === 'primary' ? order : null);
        setAttr(n, 'data-task-todo-order', mode === 'secondary' ? order : null);
        setAttr(n, 'data-task-state', status);
        setAttr(n, 'data-task-native-state', source.status);
        setAttr(row.mark, 'd', owns(DIAL_MARKS,status) ? DIAL_MARKS[status] : null);
        setAttr(row.glyph, 'title', ROW_TEXT[status]);
        setText(row.label, source.label);
        setAttr(row.label, 'title', status === 'running' && source.activeForm && source.activeForm !== source.label ?
          source.label+'（'+source.activeForm+'）' : source.label);
        setText(row.status, ROW_TEXT[status]);
        // Minimal keyed reconciliation, keeps the summary and unchanged rows in place.
        if (n === cursor) cursor = cursor.nextSibling;
        else if (typeof list.moveBefore === 'function' && n.isConnected && list.isConnected) list.moveBefore(n, cursor);
        else list.insertBefore(n, cursor);
      });
    }
    paintList(view.primary, main, 'primary');
    paintList(view.todoList, secondary, 'secondary');
    paintList(view.removedList, removed, 'removed');
    view.rows.forEach(function (row, id) {
      if (!used.has(id)) { row.el.remove(); view.rows.delete(id); }
    });
    if (focus && doc.activeElement !== focus && view.card.contains(focus) && typeof focus.focus === 'function') {
      try { focus.focus({ preventScroll: true }); } catch (_) { focus.focus(); }
    }
    return view.card;
  }
  TM.AuthoringTaskCards = { create: create, reduce: reduce, hydrate: hydrate, paint: paint };
})(typeof window !== 'undefined' ? window : globalThis);
