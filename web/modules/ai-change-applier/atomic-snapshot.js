// 原子写回按需写时复制（COW）快照器：
//   常规游玩事务（NPC 行动/日常/行程/问天/回合写回）几乎不修改 49MB GM.mapData 与 133MB P 剧本库，
//   但契约（smoke-ai-atomic-snapshot-contract）要求一旦修改仍须无损回滚并保真 Date/Map/循环引用/别名。
//   做法：动态小字段立即快照；大字段在事务窗口内挂按需写屏障，零写入（含只读）则零克隆，
//   首次写入前当场对大字段组做一次完整深拷再放行写入，提交后摘除屏障恢复原对象引用。

var ARRAY_MUTATORS = {
  push: 1, pop: 1, shift: 1, unshift: 1, splice: 1, sort: 1, reverse: 1, fill: 1, copyWithin: 1
};
var TYPED_ARRAY_MUTATORS = {
  set: 1, fill: 1, copyWithin: 1, reverse: 1, sort: 1
};

function _cloneObject(values) {
  if (typeof globalThis.deepClone === 'function') return globalThis.deepClone(values);
  return JSON.parse(JSON.stringify(values));
}

function _isTypedArray(v) {
  return typeof ArrayBuffer !== 'undefined' && typeof ArrayBuffer.isView === 'function' && ArrayBuffer.isView(v);
}

function _isObj(v) {
  return v !== null && typeof v === 'object';
}

function _collectRootRefs(rawMap) {
  var refs = [];
  if (!rawMap) return refs;
  var keys = Object.keys(rawMap);
  for (var i = 0; i < keys.length; i++) {
    var v = rawMap[keys[i]];
    if (!_isObj(v)) continue;
    refs.push(v);
    if (keys[i] === 'scenarios' && Array.isArray(v)) {
      for (var j = 0; j < v.length; j++) {
        var sc = v[j];
        if (!sc || typeof sc !== 'object') continue;
        if (_isObj(sc.map)) refs.push(sc.map);
        if (_isObj(sc.mapData)) refs.push(sc.mapData);
      }
    }
  }
  return refs;
}

export function createAtomicSnapshot(obj, runtimeKeys, lazyKeys) {
  var values = {};
  var descriptors = {};
  var lazyRaw = {};
  var lazyKeyList = [];
  var keyOrder = [];
  var hasLazyKey = Object.create(null);
  var i;
  if (Array.isArray(lazyKeys)) {
    for (i = 0; i < lazyKeys.length; i++) hasLazyKey[lazyKeys[i]] = 1;
  }
  var canProxy = typeof Proxy === 'function' && typeof Reflect !== 'undefined' && typeof WeakMap === 'function';

  Object.getOwnPropertyNames(obj || {}).forEach(function (key) {
    var descriptor = Object.getOwnPropertyDescriptor(obj, key);
    if (!descriptor || key === '_indices') return;
    // 嵌套事务碰到外层 COW 屏障：先让外层落盘并摘屏障，内层照常建立独立快照
    if (descriptor.get && descriptor.get._tmCowBarrier && typeof descriptor.get._tmCowBarrier.materialize === 'function') {
      descriptor.get._tmCowBarrier.materialize();
      descriptor = Object.getOwnPropertyDescriptor(obj, key);
      if (!descriptor) return;
    }
    keyOrder.push(key);
    var runtime = runtimeKeys && runtimeKeys.indexOf(key) >= 0;
    if (runtime || descriptor.get || descriptor.set || !descriptor.enumerable || typeof descriptor.value === 'function') {
      descriptors[key] = descriptor;
    } else if (canProxy && hasLazyKey[key] && _isObj(descriptor.value) && descriptor.configurable && descriptor.writable) {
      lazyRaw[key] = descriptor.value;
      lazyKeyList.push(key);
    } else {
      Object.defineProperty(values, key, { value: descriptor.value, enumerable: true, configurable: true, writable: true });
    }
  });

  var clonedValues = _cloneObject(values);
  var data = clonedValues;
  var peers = [];
  var lazy = {
    raw: lazyRaw,
    keys: lazyKeyList,
    cloned: null,
    materialized: false,
    active: true,
    barrierInstalled: false,
    proxyTouched: false,
    rawToProxy: canProxy ? new WeakMap() : null,
    proxyToRaw: canProxy ? new WeakMap() : null,
    replaced: Object.create(null)
  };

  function unwrapValue(v) {
    if (lazy.proxyToRaw && _isObj(v) && lazy.proxyToRaw.has(v)) return lazy.proxyToRaw.get(v);
    return v;
  }

  function unwrapArgs(args) {
    var out = new Array(args.length);
    for (var k = 0; k < args.length; k++) out[k] = unwrapValue(args[k]);
    return out;
  }

  function unwrapBarrier() {
    if (!lazy.barrierInstalled || !obj) return;
    lazy.barrierInstalled = false;
    for (var k = 0; k < lazy.keys.length; k++) {
      var key = lazy.keys[k];
      if (lazy.replaced[key]) continue;
      var curDesc = Object.getOwnPropertyDescriptor(obj, key);
      if (curDesc && curDesc.get && curDesc.get._tmCowBarrier === lazy) {
        Object.defineProperty(obj, key, {
          value: lazy.raw[key],
          writable: true,
          enumerable: true,
          configurable: true
        });
      }
    }
  }

  function materializeSelf() {
    if (lazy.materialized) return lazy.cloned;
    lazy.materialized = true;
    unwrapBarrier();
    lazy.cloned = _cloneObject(lazy.raw);
    return lazy.cloned;
  }

  function sharesRefWith(otherSnap) {
    if (!otherSnap || !otherSnap._lazy || !otherSnap._lazy.keys.length) return false;
    var mine = _collectRootRefs(lazy.raw);
    var theirs = _collectRootRefs(otherSnap._lazy.raw);
    for (var a = 0; a < mine.length; a++) {
      for (var b = 0; b < theirs.length; b++) {
        if (mine[a] === theirs[b]) return true;
      }
    }
    return false;
  }

  function materializeBeforeWrite() {
    if (lazy.materialized) return;
    // 若另一快照（如合成契约测试中 P.map === GM.mapData）与本大字段共享同一对象，
    // 写入前须先把对方大字段也定格，免得写入污染对方 before 快照与回滚基线。
    for (var p = 0; p < peers.length; p++) {
      var peer = peers[p];
      if (peer && !peer._lazy.materialized && sharesRefWith(peer)) {
        peer._materializeSelf();
      }
    }
    materializeSelf();
  }

  lazy.materialize = materializeBeforeWrite;

  function ensureSnapshot() {
    if (lazy.cloned) return lazy.cloned;
    lazy.cloned = _cloneObject(lazy.raw);
    return lazy.cloned;
  }

  function wrap(target) {
    if (!lazy.active || lazy.materialized || !_isObj(target)) return target;
    if (lazy.proxyToRaw.has(target)) return target;
    var existing = lazy.rawToProxy.get(target);
    if (existing) return existing;
    var proxy = new Proxy(target, {
      get: function (rawTarget, prop) {
        var desc = Object.getOwnPropertyDescriptor(rawTarget, prop);
        if (desc && !desc.configurable && !desc.writable && !desc.get) return desc.value;
        var val;
        if (rawTarget instanceof Map || rawTarget instanceof Set || rawTarget instanceof Date || rawTarget instanceof RegExp || _isTypedArray(rawTarget)) {
          val = Reflect.get(rawTarget, prop, rawTarget);
        } else {
          val = Reflect.get(rawTarget, prop, rawTarget);
        }
        if (!lazy.active || lazy.materialized) {
          if (typeof val === 'function' && (rawTarget instanceof Map || rawTarget instanceof Set || rawTarget instanceof Date || rawTarget instanceof RegExp || _isTypedArray(rawTarget))) {
            return val.bind(rawTarget);
          }
          return val;
        }
        if (typeof val === 'function') {
          if (rawTarget instanceof Date) {
            if (typeof prop === 'string' && prop.indexOf('set') === 0) {
              return function () { materializeBeforeWrite(); return val.apply(rawTarget, arguments); };
            }
            return val.bind(rawTarget);
          }
          if (rawTarget instanceof Map) {
            if (prop === 'set' || prop === 'delete' || prop === 'clear') {
              return function () { materializeBeforeWrite(); return val.apply(rawTarget, unwrapArgs(arguments)); };
            }
            if (prop === 'get') {
              return function (k) {
                var u = unwrapValue(k);
                var got = rawTarget.has(u) ? rawTarget.get(u) : rawTarget.get(k);
                return wrap(got);
              };
            }
            if (prop === 'has') {
              return function (k) { var u = unwrapValue(k); return rawTarget.has(u) || rawTarget.has(k); };
            }
            if (prop === 'forEach') {
              return function (cb, thisArg) {
                rawTarget.forEach(function (v, k) { cb.call(thisArg, wrap(v), wrap(k), proxy); });
              };
            }
            if (prop === 'values' || prop === 'entries' || prop === Symbol.iterator) {
              return function () {
                var it = val.call(rawTarget);
                return {
                  next: function () {
                    var step = it.next();
                    if (step.done) return step;
                    if (prop === 'values') return { done: false, value: wrap(step.value) };
                    return { done: false, value: [wrap(step.value[0]), wrap(step.value[1])] };
                  },
                  [Symbol.iterator]: function () { return this; }
                };
              };
            }
            return val.bind(rawTarget);
          }
          if (rawTarget instanceof Set) {
            if (prop === 'add' || prop === 'delete' || prop === 'clear') {
              return function () { materializeBeforeWrite(); return val.apply(rawTarget, unwrapArgs(arguments)); };
            }
            if (prop === 'has') {
              return function (k) { var u = unwrapValue(k); return rawTarget.has(u) || rawTarget.has(k); };
            }
            if (prop === 'forEach') {
              return function (cb, thisArg) {
                rawTarget.forEach(function (v) { cb.call(thisArg, wrap(v), wrap(v), proxy); });
              };
            }
            if (prop === 'values' || prop === 'keys' || prop === 'entries' || prop === Symbol.iterator) {
              return function () {
                var it = val.call(rawTarget);
                return {
                  next: function () {
                    var step = it.next();
                    if (step.done) return step;
                    if (prop === 'entries') return { done: false, value: [wrap(step.value[0]), wrap(step.value[1])] };
                    return { done: false, value: wrap(step.value) };
                  },
                  [Symbol.iterator]: function () { return this; }
                };
              };
            }
            return val.bind(rawTarget);
          }
          if (Array.isArray(rawTarget)) {
            if (ARRAY_MUTATORS[prop]) {
              return function () { materializeBeforeWrite(); return val.apply(rawTarget, unwrapArgs(arguments)); };
            }
            if (prop === 'indexOf' || prop === 'lastIndexOf' || prop === 'includes') {
              return function (search, fromIdx) {
                var u = unwrapValue(search);
                return arguments.length > 1 ? val.call(rawTarget, u, fromIdx) : val.call(rawTarget, u);
              };
            }
          }
          if (_isTypedArray(rawTarget)) {
            if (TYPED_ARRAY_MUTATORS[prop]) {
              return function () { materializeBeforeWrite(); return val.apply(rawTarget, unwrapArgs(arguments)); };
            }
            return val.bind(rawTarget);
          }
          if (rawTarget instanceof RegExp) return val.bind(rawTarget);
          return val;
        }
        return wrap(val);
      },
      set: function (rawTarget, prop, value) {
        if (lazy.active && !lazy.materialized) materializeBeforeWrite();
        return Reflect.set(rawTarget, prop, unwrapValue(value), rawTarget);
      },
      deleteProperty: function (rawTarget, prop) {
        if (lazy.active && !lazy.materialized) materializeBeforeWrite();
        return Reflect.deleteProperty(rawTarget, prop);
      },
      defineProperty: function (rawTarget, prop, descriptor) {
        if (lazy.active && !lazy.materialized) materializeBeforeWrite();
        var nextDesc = descriptor;
        if (descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value') && lazy.proxyToRaw.has(descriptor.value)) {
          nextDesc = Object.assign({}, descriptor, { value: lazy.proxyToRaw.get(descriptor.value) });
        }
        return Reflect.defineProperty(rawTarget, prop, nextDesc);
      },
      setPrototypeOf: function (rawTarget, proto) {
        if (lazy.active && !lazy.materialized) materializeBeforeWrite();
        return Reflect.setPrototypeOf(rawTarget, unwrapValue(proto));
      }
    });
    lazy.rawToProxy.set(target, proxy);
    lazy.proxyToRaw.set(proxy, target);
    return proxy;
  }

  // 在 live 目标的大字段上挂轻量访问器屏障：未读不建 Proxy，只读不克隆，首次写入前当场深拷。
  if (canProxy && lazy.keys.length && obj) {
    lazy.barrierInstalled = true;
    lazy.keys.forEach(function (key) {
      var getter = function () {
        if (!lazy.active || lazy.materialized) return lazy.raw[key];
        lazy.proxyTouched = true;
        return wrap(lazy.raw[key]);
      };
      getter._tmCowBarrier = lazy;
      var setter = function (nextVal) {
        lazy.replaced[key] = true;
        Object.defineProperty(obj, key, {
          value: unwrapValue(nextVal),
          writable: true,
          enumerable: true,
          configurable: true
        });
      };
      Object.defineProperty(obj, key, {
        configurable: true,
        enumerable: true,
        get: getter,
        set: setter
      });
    });

    // beforeGM / beforeP 上同组大字段用懒 getter，并按 keyOrder 保持原始键序（与 JSON.stringify 严格对齐）。
    data = {};
    for (i = 0; i < keyOrder.length; i++) {
      var dk = keyOrder[i];
      if (hasLazyKey[dk] && Object.prototype.hasOwnProperty.call(lazyRaw, dk)) {
        (function (k) {
          Object.defineProperty(data, k, {
            enumerable: true,
            configurable: true,
            get: function () { return ensureSnapshot()[k]; },
            set: function (v) { ensureSnapshot()[k] = v; }
          });
        })(dk);
      } else if (Object.prototype.hasOwnProperty.call(clonedValues, dk)) {
        Object.defineProperty(data, dk, {
          value: clonedValues[dk],
          enumerable: true,
          configurable: true,
          writable: true
        });
      }
    }
  }

  var snap = {
    data: data,
    descriptors: descriptors,
    _lazy: lazy,
    _materializeSelf: materializeSelf,
    linkPeer: function (peer) {
      if (peer && peers.indexOf(peer) < 0) peers.push(peer);
    },
    commit: function () {
      unwrapBarrier();
      if (lazy.proxyTouched && lazy.proxyToRaw && obj) {
        var topKeys = Object.keys(obj);
        for (var k = 0; k < topKeys.length; k++) {
          var tk = topKeys[k];
          var tv = obj[tk];
          if (_isObj(tv) && lazy.proxyToRaw.has(tv)) obj[tk] = lazy.proxyToRaw.get(tv);
        }
      }
      lazy.active = false;
    },
    restore: function (target) {
      unwrapBarrier();
      lazy.active = false;
      Object.getOwnPropertyNames(target || {}).forEach(function (key) {
        try { delete target[key]; } catch (_) { /* 不可删属性跳过 */ }
      });
      var lazySource = lazy.materialized ? lazy.cloned : lazy.raw;
      for (var o = 0; o < keyOrder.length; o++) {
        var ok = keyOrder[o];
        if (hasLazyKey[ok] && Object.prototype.hasOwnProperty.call(lazy.raw, ok)) {
          target[ok] = lazySource[ok];
        } else if (Object.prototype.hasOwnProperty.call(descriptors, ok)) {
          try { Object.defineProperty(target, ok, descriptors[ok]); }
          catch (_) {
            /* 不可重定义属性退回赋值 */
            if (Object.prototype.hasOwnProperty.call(descriptors[ok], 'value')) target[ok] = descriptors[ok].value;
          }
        } else if (Object.prototype.hasOwnProperty.call(data, ok)) {
          target[ok] = data[ok];
        }
      }
    }
  };
  return snap;
}
