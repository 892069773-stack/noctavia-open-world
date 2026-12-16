/* ============================================================================
 * Noctavia: Seven Chapters of Rain (十一月的萧邦 · 夜曲) — Modular Asset & Script Bootstrapper
 *
 * 1. Displays a minimal midnight loading overlay while fetching `./assets/manifest.json`
 *    and all binary textures, foley SFX, voice clips, and the original《夜曲》score in parallel.
 * 2. Reconstructs the exact in-memory globals expected by synchronous `atob(...)` and
 *    `Image` decoders across the 15 WebGL2 engine modules:
 *      - window.NOCTURNE_APP_MODE = 'full'
 *      - window.NOCTURNE_EMBEDDED_M4A_B64 (raw Base64 string, no data: prefix)
 *      - window.NOCTURNE_PBR_ASSETS
 *      - window.NOCTURNE_CHAR_ATLAS
 *      - window.NOCTURNE_AUDIO_ASSETS
 *      - window.NOCTURNE_VOICE_ASSETS
 * 3. Sequentially loads all 15 `./src/*.js` modules in strict dependency order and
 *    removes the bootstrap overlay as soon as `game_app.js` boots.
 * ============================================================================ */
(function (global) {
  'use strict';

  var BUILD_VERSION = '20261216-r3';
  var BUILD_TAG = (function () {
    var base = BUILD_VERSION;
    try {
      if (typeof document !== 'undefined' && document.currentScript) {
        var attr = document.currentScript.getAttribute('data-build');
        if (attr) {
          var cleanAttr = String(attr).replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 48);
          if (cleanAttr) base = cleanAttr;
        }
      }
      if (global && global.location && global.location.search) {
        var params = new URLSearchParams(global.location.search);
        var rawV = params.get('v');
        if (rawV) {
          var cleanV = String(rawV).replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 48);
          if (cleanV && cleanV !== base) {
            return base + '-' + cleanV;
          }
        }
      }
    } catch (_) {}
    return base;
  })();
  global.NOCTAVIA_BUILD_VERSION = BUILD_TAG;

  function withVersion(url) {
    if (!url || typeof url !== 'string') return url;
    var sep = url.indexOf('?') === -1 ? '?' : '&';
    return url + sep + 'v=' + BUILD_TAG;
  }

  var MANIFEST_URL = './assets/manifest.json';
  var FETCH_CONCURRENCY = 12;
  var FALLBACK_SCRIPTS = [
    './src/pbr_textures.js',
    './src/prop_assets.js',
    './src/world_geometry.js',
    './src/interiors.js',
    './src/human_assets.js',
    './src/character.js',
    './src/render_engine.js',
    './src/weather_director.js',
    './src/npcs.js',
    './src/killer_assets.js',
    './src/killer_ai.js',
    './src/world_interactions.js',
    './src/quest_story.js',
    './src/map_nav.js',
    './src/game_app.js'
  ];

  function createBootstrapOverlay() {
    var overlay = document.createElement('div');
    overlay.id = 'noctaviaBootstrapOverlay';
    overlay.setAttribute('aria-live', 'polite');
    overlay.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:99999',
      'display:flex',
      'flex-direction:column',
      'align-items:center',
      'justify-content:center',
      'padding:24px',
      'background:radial-gradient(circle at 50% 42%, #0c1222 0%, #05070e 68%, #020307 100%)',
      'color:#e2e8f0',
      'font-family:"Noto Serif SC","Songti SC",Georgia,system-ui,-apple-system,sans-serif',
      'letter-spacing:0.04em',
      'user-select:none'
    ].join(';');

    var card = document.createElement('div');
    card.style.cssText = [
      'width:min(400px, 84vw)',
      'display:flex',
      'flex-direction:column',
      'gap:12px',
      'align-items:center',
      'text-align:center'
    ].join(';');

    var eyebrow = document.createElement('div');
    eyebrow.textContent = 'NOCTAVIA · WEBGL2 OPEN WORLD';
    eyebrow.style.cssText = 'font-size:10px;letter-spacing:0.28em;color:rgba(243,201,139,0.72);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;';

    var title = document.createElement('div');
    title.textContent = '十一月的萧邦 · 夜曲';
    title.style.cssText = 'font-size:20px;font-weight:600;color:#f8fafc;letter-spacing:0.12em;text-shadow:0 2px 18px rgba(245,158,11,0.22);';

    var track = document.createElement('div');
    track.style.cssText = [
      'width:100%',
      'height:3px',
      'margin-top:6px',
      'border-radius:999px',
      'background:rgba(148,163,184,0.16)',
      'overflow:hidden',
      'box-shadow:inset 0 1px 2px rgba(0,0,0,0.6)'
    ].join(';');

    var fill = document.createElement('div');
    fill.style.cssText = [
      'width:2%',
      'height:100%',
      'border-radius:999px',
      'background:linear-gradient(90deg, #92400e 0%, #f59e0b 55%, #fde68a 100%)',
      'box-shadow:0 0 12px rgba(245,158,11,0.55)',
      'transition:width 90ms ease-out'
    ].join(';');
    track.appendChild(fill);

    var metaRow = document.createElement('div');
    metaRow.style.cssText = 'width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;color:rgba(203,213,225,0.72);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;';

    var statusEl = document.createElement('span');
    statusEl.textContent = '正在唤醒诺克维亚雨夜材质与原声...';
    statusEl.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';

    var pctEl = document.createElement('span');
    pctEl.textContent = '0%';
    pctEl.style.cssText = 'color:#fde68a;font-variant-numeric:tabular-nums;flex-shrink:0;';

    metaRow.appendChild(statusEl);
    metaRow.appendChild(pctEl);

    card.appendChild(eyebrow);
    card.appendChild(title);
    card.appendChild(track);
    card.appendChild(metaRow);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    return {
      overlay: overlay,
      setProgress: function (ratio, label) {
        var clamped = Math.max(0, Math.min(1, ratio || 0));
        var pct = Math.round(clamped * 100);
        fill.style.width = Math.max(2, pct) + '%';
        pctEl.textContent = pct + '%';
        if (label) statusEl.textContent = label;
      },
      setError: function (message) {
        fill.style.background = '#ef4444';
        fill.style.width = '100%';
        statusEl.style.whiteSpace = 'normal';
        statusEl.style.textAlign = 'left';
        statusEl.style.color = '#fca5a5';
        statusEl.textContent = message;
        pctEl.textContent = 'ERR';
      },
      remove: function () {
        if (overlay && overlay.parentNode) {
          overlay.parentNode.removeChild(overlay);
        }
      }
    };
  }

  function uint8ToBase64(bytes) {
    var CHUNK = 0x8000;
    var parts = [];
    for (var i = 0; i < bytes.length; i += CHUNK) {
      parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK)));
    }
    return btoa(parts.join(''));
  }

  async function fetchArrayBufferWithRetry(url, attempts) {
    var lastErr = null;
    for (var attempt = 0; attempt < attempts; attempt++) {
      try {
        var res = await fetch(url);
        if (!res.ok) {
          throw new Error('HTTP ' + res.status + ' for ' + url);
        }
        return await res.arrayBuffer();
      } catch (err) {
        lastErr = err;
        if (attempt + 1 < attempts) {
          await new Promise(function (r) { setTimeout(r, 120 * (attempt + 1)); });
        }
      }
    }
    throw lastErr || new Error('Failed to fetch ' + url);
  }

  function hydrateGlobals(node, assetMap) {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node)) {
      var arr = new Array(node.length);
      for (var i = 0; i < node.length; i++) {
        arr[i] = hydrateGlobals(node[i], assetMap);
      }
      return arr;
    }
    if (Object.prototype.hasOwnProperty.call(node, '$asset') && Object.keys(node).length === 1) {
      var id = node.$asset;
      if (!Object.prototype.hasOwnProperty.call(assetMap, id)) {
        throw new Error('Missing hydrated asset payload: ' + id);
      }
      return assetMap[id];
    }
    var out = {};
    var keys = Object.keys(node);
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      out[key] = hydrateGlobals(node[key], assetMap);
    }
    return out;
  }

  function loadScriptSequential(src) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = src;
      script.async = false;
      script.onload = function () { resolve(); };
      script.onerror = function () { reject(new Error('Failed to load module script: ' + src)); };
      document.body.appendChild(script);
    });
  }

  async function bootNoctavia() {
    var ui = createBootstrapOverlay();

    try {
      if (global.location && global.location.protocol === 'file:') {
        throw new Error('请通过本地 HTTP 服务启动（例如 python3 -m http.server 8080），浏览器禁止 file:// 直接读取二进制资源。');
      }

      ui.setProgress(0.02, '正在读取资源清单...');
      var manifestUrl = withVersion(MANIFEST_URL);
      var manifestRes = await fetch(manifestUrl, { cache: 'no-cache' });
      if (!manifestRes.ok) {
        throw new Error('Manifest HTTP ' + manifestRes.status + ' (' + manifestUrl + ')');
      }
      var manifest = await manifestRes.json();

      var files = Array.isArray(manifest.files) ? manifest.files : [];
      var totalBytes = manifest.totalBytes || files.reduce(function (acc, f) { return acc + (f.bytes || 0); }, 0) || 1;
      var loadedBytes = 0;
      var loadedCount = 0;
      var assetMap = Object.create(null);

      // Parallel worker pool for binary asset fetching & Base64 reconstruction
      var cursor = 0;
      var workerCount = Math.min(FETCH_CONCURRENCY, Math.max(1, files.length));
      var workers = [];

      for (var w = 0; w < workerCount; w++) {
        workers.push((async function () {
          while (cursor < files.length) {
            var idx = cursor++;
            var entry = files[idx];
            var buf = await fetchArrayBufferWithRetry(entry.path, 2);
            var b64 = uint8ToBase64(new Uint8Array(buf));
            assetMap[entry.id] = entry.rawBase64
              ? b64
              : ('data:' + entry.mime + ';base64,' + b64);

            loadedBytes += (entry.bytes || buf.byteLength || 0);
            loadedCount += 1;
            var assetRatio = Math.min(1, loadedBytes / totalBytes);
            ui.setProgress(
              0.04 + assetRatio * 0.74,
              '载入高精度贴图与夜曲原声 (' + loadedCount + '/' + files.length + ')'
            );
          }
        })());
      }

      await Promise.all(workers);

      // Reconstruct exact globals expected by all 15 modules
      ui.setProgress(0.80, '正在组装 PBR 材质与音频缓冲...');
      var hydrated = hydrateGlobals(manifest.globals || {}, assetMap);

      global.NOCTURNE_APP_MODE = manifest.appMode || 'full';
      global.NOCTURNE_EMBEDDED_M4A_B64 = hydrated.NOCTURNE_EMBEDDED_M4A_B64 || '';
      global.NOCTURNE_PBR_ASSETS = hydrated.NOCTURNE_PBR_ASSETS || {};
      global.NOCTURNE_CHAR_ATLAS = hydrated.NOCTURNE_CHAR_ATLAS || {};
      global.NOCTURNE_AUDIO_ASSETS = hydrated.NOCTURNE_AUDIO_ASSETS || {};
      global.NOCTURNE_VOICE_ASSETS = hydrated.NOCTURNE_VOICE_ASSETS || {};

      // Sequentially load all 15 engine modules in exact dependency order
      var scripts = Array.isArray(manifest.scripts) && manifest.scripts.length > 0
        ? manifest.scripts
        : FALLBACK_SCRIPTS;

      for (var s = 0; s < scripts.length; s++) {
        var modPath = scripts[s];
        var modLabel = modPath.replace(/\?.*$/, '').replace(/^.*\//, '');
        ui.setProgress(
          0.80 + ((s + 1) / scripts.length) * 0.20,
          '初始化引擎模块 ' + (s + 1) + '/' + scripts.length + ' · ' + modLabel
        );
        await loadScriptSequential(withVersion(modPath));
      }

      // Idempotent boot safeguard if game_app.js has not already invoked startOpenWorld()
      if (!global.__NOCTURNE_BOOTED__ && global.NOCTURNE && typeof global.NOCTURNE.startOpenWorld === 'function') {
        global.__NOCTURNE_BOOTED__ = true;
        global.NOCTURNE.startOpenWorld();
      }

      global.NOCTURNE_BOOTSTRAP_READY = true;
      ui.remove();
    } catch (err) {
      console.error('[NoctaviaBootstrap] Boot failed:', err);
      ui.setError('启动失败: ' + (err && err.message ? err.message : String(err)));
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootNoctavia, { once: true });
  } else {
    bootNoctavia();
  }
})(typeof window !== 'undefined' ? window : globalThis);
