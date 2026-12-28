// Explicit optional capability boundary shared by old/new editors. No project database is loaded here.
(function (root) {
  'use strict';
  var workbench = null;
  var atlas = null;
  root.TM = root.TM || {};
  root.TM.AuthoringExtensions = {
    registerWorkbench: function (api) {
      if (workbench && workbench !== api) throw Error('Workbench provider already registered');
      if (!api || !Array.isArray(api.specs) || typeof api.dispatch !== 'function')
        throw Error('Invalid workbench capability');
      workbench = api;
    },
    getWorkbench: function () {
      return workbench;
    },
    // 舆图引擎（剧本工坊新界面「舆图」章用的那一套）：宿主页登记了，国师的地图工具就经它改图
    registerAtlas: function (engine) {
      if (atlas && atlas !== engine) throw Error('Atlas engine already registered');
      if (!engine || typeof engine.plan !== 'function' || typeof engine.index !== 'function' || typeof engine.mapsOf !== 'function')
        throw Error('Invalid atlas engine');
      atlas = engine;
    },
    getAtlas: function () {
      return atlas;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
