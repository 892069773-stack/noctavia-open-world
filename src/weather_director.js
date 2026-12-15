// ===== MODULE: weather_director.js =====
(function () {
  'use strict';

  const N = (window.NOCTURNE = window.NOCTURNE || {});

  // Zero top-level DOM queries: safe for both nocturne_open_world.html and nocturne_preview.html.

  const WEATHER_ORDER = [
    'rain_mist',
    'thunder_tempest',
    'venetian_fog',
    'moonlit_petals',
    'clear_sky'
  ];

  const TIME_OF_DAY_ORDER = ['day', 'dusk', 'night'];

  function normalizeVec3(x, y, z) {
    const len = Math.hypot(x, y, z);
    if (!(len > 1e-6) || !Number.isFinite(len)) return [0.0, 1.0, 0.0];
    return [x / len, y / len, z / len];
  }

  const TIME_OF_DAY_PRESETS = {
    day: {
      id: 'day',
      label: '白天',
      subtitle: 'Autumn Noctavian Daylight',
      celestialDir: normalizeVec3(0.66, 0.62, 0.42),
      celestialColor: [5.72, 5.20, 4.42],
      daylight: 1.0,
      dusk: 0.0,
      skyZenith: [0.045, 0.205, 0.75],
      skyMid: [0.155, 0.460, 0.91],
      skyHorizon: [0.64, 0.83, 0.97],
      ambientSky: [0.140, 0.270, 0.515],
      ambientGround: [0.118, 0.092, 0.070],
      fogTint: [0.48, 0.68, 0.92],
      lampScale: 0.02
    },
    dusk: {
      id: 'dusk',
      label: '黄昏',
      subtitle: 'Golden Hour Noctavia',
      celestialDir: normalizeVec3(-0.78, 0.23, 0.58),
      celestialColor: [5.48, 2.55, 0.94],
      daylight: 0.0,
      dusk: 1.0,
      skyZenith: [0.022, 0.052, 0.230],
      skyMid: [0.155, 0.165, 0.390],
      skyHorizon: [0.60, 0.34, 0.38],
      ambientSky: [0.074, 0.122, 0.300],
      ambientGround: [0.034, 0.026, 0.054],
      fogTint: [0.132, 0.145, 0.298],
      lampScale: 0.88
    },
    night: {
      id: 'night',
      label: '夜晚',
      subtitle: 'Moonlit November Noctavia',
      celestialDir: normalizeVec3(0.42, 0.52, -0.74),
      celestialColor: [0.92, 1.16, 1.74],
      daylight: 0.0,
      dusk: 0.0,
      skyZenith: [0.0018, 0.0042, 0.0135],
      skyMid: [0.0062, 0.0128, 0.0320],
      skyHorizon: [0.0135, 0.0215, 0.0420],
      ambientSky: [0.029, 0.047, 0.088],
      ambientGround: [0.012, 0.012, 0.016],
      fogTint: [0.0045, 0.0092, 0.0210],
      lampScale: 1.0
    }
  };

  const WEATHER_STATES = {
    clear_sky: {
      id: 'clear_sky',
      label: '晴朗微风',
      subtitle: 'Clear Calm Breeze',
      weatherIntensity: 0.0,
      rainDensity: 0.0,
      windSpeed: 0.18,
      windVec: [1.2, -0.8],
      fogDensity: 0.12,
      mistAlpha: 0.18,
      puddleWetness: 0.08,
      petalSwirl: 0.0,
      cloudCover: 0.36,
      cloudParting: 0.72,
      moonGlow: 1.00,
      lightningRate: 0.0,
      eaveDripRate: 0.0,
      lensRain: 0.0,
      coneBoost: 0.72,
      fogBoost: 0.32,
      rainStreakWidth: 0.85,
      rainSheetOpacity: 0.0,
      runnelStrength: 0.0,
      puddleRippleAmp: 0.0,
      windGustTurbulence: 0.14,
      puddleCoverage: 0.0,
      rainShutterMin: 0.18,
      rainShutterMax: 0.18,
      rainShutterLength: 0.18,
      lightConeRainScatter: 0.0,
      lanternRainScatter: 0.0,
      unlitRainOpacity: 0.0
    },
    rain_mist: {
      id: 'rain_mist',
      label: '十一月夜雨',
      subtitle: 'November Rain & Canal Mist',
      weatherIntensity: 0.78,
      rainDensity: 0.76,
      windSpeed: 0.55,
      windVec: [3.6, 2.0],
      fogDensity: 0.54,
      mistAlpha: 0.78,
      puddleWetness: 0.93,
      petalSwirl: 0.0,
      cloudCover: 0.76,
      cloudParting: 0.20,
      moonGlow: 0.86,
      lightningRate: 0.0,
      eaveDripRate: 0.85,
      lensRain: 0.68,
      coneBoost: 1.18,
      fogBoost: 0.82,
      rainStreakWidth: 0.88,
      rainSheetOpacity: 0.24,
      runnelStrength: 0.76,
      puddleRippleAmp: 0.92,
      windGustTurbulence: 0.44,
      puddleCoverage: 0.46,
      rainShutterMin: 0.18,
      rainShutterMax: 0.50,
      rainShutterLength: 0.38,
      lightConeRainScatter: 1.34,
      lanternRainScatter: 1.42,
      unlitRainOpacity: 0.008
    },
    thunder_tempest: {
      id: 'thunder_tempest',
      label: '午夜雷暴',
      subtitle: 'Midnight Thunder-Tempest',
      weatherIntensity: 1.00,
      rainDensity: 1.00,
      windSpeed: 1.00,
      windVec: [8.8, 4.6],
      fogDensity: 0.52,
      mistAlpha: 0.74,
      puddleWetness: 1.00,
      petalSwirl: 0.0,
      cloudCover: 0.96,
      cloudParting: 0.04,
      moonGlow: 0.30,
      lightningRate: 1.24,
      eaveDripRate: 1.00,
      lensRain: 0.88,
      coneBoost: 1.28,
      fogBoost: 0.90,
      rainStreakWidth: 1.06,
      rainSheetOpacity: 0.36,
      runnelStrength: 1.00,
      puddleRippleAmp: 1.14,
      windGustTurbulence: 0.96,
      puddleCoverage: 0.58,
      rainShutterMin: 0.26,
      rainShutterMax: 0.68,
      rainShutterLength: 0.60,
      lightConeRainScatter: 1.68,
      lanternRainScatter: 1.72,
      unlitRainOpacity: 0.012
    },
    venetian_fog: {
      id: 'venetian_fog',
      label: '雾城寒霭',
      subtitle: 'Dense Noctavian Fog',
      weatherIntensity: 0.22,
      rainDensity: 0.06,
      windSpeed: 0.24,
      windVec: [1.4, 0.8],
      fogDensity: 0.96,
      mistAlpha: 1.38,
      puddleWetness: 0.78,
      petalSwirl: 0.0,
      cloudCover: 0.84,
      cloudParting: 0.14,
      moonGlow: 0.48,
      lightningRate: 0.0,
      eaveDripRate: 0.35,
      lensRain: 0.14,
      coneBoost: 2.28,
      fogBoost: 2.65,
      rainStreakWidth: 0.85,
      rainSheetOpacity: 0.22,
      runnelStrength: 0.28,
      puddleRippleAmp: 0.22,
      windGustTurbulence: 0.18,
      puddleCoverage: 0.34,
      rainShutterMin: 0.18,
      rainShutterMax: 0.26,
      rainShutterLength: 0.20,
      lightConeRainScatter: 0.68,
      lanternRainScatter: 0.74,
      unlitRainOpacity: 0.005
    },
    moonlit_petals: {
      id: 'moonlit_petals',
      label: '雨霁月华·白玫瑰之夜',
      subtitle: 'Storm-Break Moonlit Petals',
      weatherIntensity: 0.08,
      rainDensity: 0.00,
      windSpeed: 0.42,
      windVec: [2.4, -1.6],
      fogDensity: 0.18,
      mistAlpha: 0.35,
      puddleWetness: 0.86,
      petalSwirl: 1.00,
      cloudCover: 0.22,
      cloudParting: 0.94,
      moonGlow: 1.55,
      lightningRate: 0.0,
      eaveDripRate: 0.22,
      lensRain: 0.00,
      coneBoost: 1.15,
      fogBoost: 0.38,
      rainStreakWidth: 0.85,
      rainSheetOpacity: 0.00,
      runnelStrength: 0.14,
      puddleRippleAmp: 0.08,
      windGustTurbulence: 0.32,
      puddleCoverage: 0.38,
      rainShutterMin: 0.18,
      rainShutterMax: 0.18,
      rainShutterLength: 0.18,
      lightConeRainScatter: 0.00,
      lanternRainScatter: 0.00,
      unlitRainOpacity: 0.000
    }
  };

  const SCALAR_KEYS = [
    'weatherIntensity',
    'rainDensity',
    'windSpeed',
    'fogDensity',
    'mistAlpha',
    'puddleWetness',
    'petalSwirl',
    'cloudCover',
    'cloudParting',
    'moonGlow',
    'lightningRate',
    'eaveDripRate',
    'lensRain',
    'coneBoost',
    'fogBoost',
    'rainStreakWidth',
    'rainSheetOpacity',
    'runnelStrength',
    'puddleRippleAmp',
    'windGustTurbulence',
    'puddleCoverage',
    'rainShutterMin',
    'rainShutterMax',
    'rainShutterLength',
    'lightConeRainScatter',
    'lanternRainScatter',
    'unlitRainOpacity'
  ];

  // Landmark spire lightning strike targets: dynamically read from NOCTURNE.SPIRE_ANCHORS with safe fallback
  const FALLBACK_SPIRE_ANCHORS = [
    [0.0, 42.0, -26.0],
    [-21.8, 56.0, -24.5],
    [-88.0, 28.0, 154.0]
  ];

  function getSpireAnchors() {
    if (Array.isArray(N.SPIRE_ANCHORS) && N.SPIRE_ANCHORS.length > 0) {
      return N.SPIRE_ANCHORS;
    }
    return FALLBACK_SPIRE_ANCHORS;
  }

  // Story act -> canonical weather state mapping (Acts 1-2 peaceful Golden Dusk, Act 3+ Nightfall storm)
  const ACT_NUMBER_TO_WEATHER = {
    1: 'clear_sky',
    2: 'clear_sky',
    3: 'thunder_tempest',
    4: 'venetian_fog',
    5: 'venetian_fog',
    6: 'moonlit_petals'
  };

  const ACT_ID_TO_WEATHER = {
    act_1: 'clear_sky',
    act_2: 'clear_sky',
    act_3: 'thunder_tempest',
    act_4: 'venetian_fog',
    act_5: 'venetian_fog',
    act_1_sacristan: 'clear_sky',
    act_2_watchmaker: 'clear_sky',
    act_3_parchment: 'thunder_tempest',
    act_4_conservatory: 'venetian_fog',
    act_5_piano: 'venetian_fog',
    act_6_finale: 'moonlit_petals',
    finale_victory: 'moonlit_petals',
    free_roam_epilogue: 'moonlit_petals'
  };

  const THUNDER_QUEUE_CAP = 8;

  function clamp(v, lo, hi) {
    if (!Number.isFinite(v)) return lo;
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    const sa = Number.isFinite(a) ? a : 0.0;
    const sb = Number.isFinite(b) ? b : sa;
    const st = Number.isFinite(t) ? t : 0.0;
    return sa + (sb - sa) * st;
  }

  function smoothstep01(t) {
    const x = clamp(t, 0.0, 1.0);
    return x * x * (3.0 - 2.0 * x);
  }

  function copyPresetInto(dst, src) {
    for (let i = 0; i < SCALAR_KEYS.length; i++) {
      const k = SCALAR_KEYS[i];
      dst[k] = src[k];
    }
    dst.windVec[0] = src.windVec[0];
    dst.windVec[1] = src.windVec[1];
  }

  function copyParamsInto(dst, src) {
    for (let i = 0; i < SCALAR_KEYS.length; i++) {
      const k = SCALAR_KEYS[i];
      dst[k] = src[k];
    }
    dst.windVec[0] = src.windVec[0];
    dst.windVec[1] = src.windVec[1];
  }

  function makeParamBuffer(src) {
    const buf = {
      weatherIntensity: 0,
      rainDensity: 0,
      windSpeed: 0,
      windVec: [0, 0],
      fogDensity: 0,
      mistAlpha: 0,
      puddleWetness: 0,
      petalSwirl: 0,
      cloudCover: 0,
      cloudParting: 0,
      moonGlow: 0,
      lightningRate: 0,
      eaveDripRate: 0,
      lensRain: 0,
      coneBoost: 1,
      fogBoost: 1,
      rainStreakWidth: 0.88,
      rainSheetOpacity: 0.24,
      runnelStrength: 0.72,
      puddleRippleAmp: 0.85,
      windGustTurbulence: 0.44,
      puddleCoverage: 0.42,
      rainShutterMin: 0.18,
      rainShutterMax: 0.50,
      rainShutterLength: 0.38,
      dropShutterLength: 0.38,
      lightConeRainScatter: 1.28,
      lanternRainScatter: 1.35,
      unlitRainOpacity: 0.008
    };
    copyPresetInto(buf, src);
    return buf;
  }

  // Physical 3-stroke lightning envelope: stepped-leader pre-flash + blinding main return stroke + re-strike & Mie cloud afterglow (~0.58s total), output in [0, 1.95]
  const LIGHTNING_ENVELOPE_DURATION = 0.58;
  function evalLightningEnvelope(age, peak) {
    if (!Number.isFinite(age) || !Number.isFinite(peak) || age < 0.0 || age >= LIGHTNING_ENVELOPE_DURATION) return 0.0;
    let val = 0.0;
    if (age < 0.018) {
      // Stepped-leader ionization shimmer
      const u = age / 0.018;
      val = peak * (0.14 + 0.28 * (u * u));
    } else if (age < 0.046) {
      // Main return-stroke surge
      const u = (age - 0.018) / 0.028;
      val = peak * lerp(0.42, 1.05, u * u * (3.0 - 2.0 * u));
    } else if (age < 0.165) {
      val = peak * 1.05 * Math.exp(-(age - 0.046) * 13.8);
    } else if (age < 0.205) {
      // Secondary dart-leader re-strike
      const u = (age - 0.165) / 0.040;
      const s = u * u * (3.0 - 2.0 * u);
      val = peak * lerp(0.20, 0.90, s);
    } else if (age < 0.295) {
      val = peak * 0.90 * Math.exp(-(age - 0.205) * 11.5);
    } else if (age < 0.330) {
      // Tertiary cloud-sheet scatter pulse
      const u = (age - 0.295) / 0.035;
      val = peak * lerp(0.32, 0.54, u * (2.0 - u));
    } else {
      // Smooth atmospheric Mie cloud-deck afterglow decay
      const t3 = (age - 0.330) / (LIGHTNING_ENVELOPE_DURATION - 0.330);
      val = 0.54 * peak * Math.exp(-t3 * 3.8) * (1.0 - t3 * t3);
    }
    return clamp(val, 0.0, 1.95);
  }

  function extractVec3(src, outArr) {
    if (!src) return false;
    if (typeof src.length === 'number' && src.length >= 3) {
      const x = Number(src[0]), y = Number(src[1]), z = Number(src[2]);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        outArr[0] = x; outArr[1] = y; outArr[2] = z;
        return true;
      }
    } else if (typeof src === 'object') {
      const x = Number(src.x), y = Number(src.y), z = Number(src.z);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        outArr[0] = x; outArr[1] = y; outArr[2] = z;
        return true;
      }
    }
    return false;
  }

  const TOD_VEC3_KEYS = [
    'celestialDir',
    'celestialColor',
    'skyZenith',
    'skyMid',
    'skyHorizon',
    'ambientSky',
    'ambientGround',
    'fogTint'
  ];

  const TOD_SCALAR_KEYS = ['daylight', 'dusk', 'lampScale'];

  function copyTodPresetInto(dst, src) {
    for (let i = 0; i < TOD_VEC3_KEYS.length; i++) {
      const k = TOD_VEC3_KEYS[i];
      dst[k][0] = src[k][0];
      dst[k][1] = src[k][1];
      dst[k][2] = src[k][2];
    }
    for (let i = 0; i < TOD_SCALAR_KEYS.length; i++) {
      const k = TOD_SCALAR_KEYS[i];
      dst[k] = src[k];
    }
  }

  function makeTodParamBuffer(src) {
    const buf = {
      celestialDir: [0, 1, 0],
      celestialColor: [1, 1, 1],
      daylight: 0,
      dusk: 0,
      skyZenith: [0, 0, 0],
      skyMid: [0, 0, 0],
      skyHorizon: [0, 0, 0],
      ambientSky: [0, 0, 0],
      ambientGround: [0, 0, 0],
      fogTint: [0, 0, 0],
      lampScale: 1
    };
    copyTodPresetInto(buf, src);
    return buf;
  }

  N.WEATHER_ORDER = WEATHER_ORDER;
  N.WEATHER_STATES = WEATHER_STATES;
  N.TIME_OF_DAY_ORDER = TIME_OF_DAY_ORDER;
  N.TIME_OF_DAY_PRESETS = TIME_OF_DAY_PRESETS;

  N.createWeatherDirector = function createWeatherDirector(opts) {
    const cfg = opts || {};
    const initialId = WEATHER_STATES[cfg.initialState] ? cfg.initialState : 'rain_mist';
    const transitionDuration = (typeof cfg.transitionSeconds === 'number' && cfg.transitionSeconds > 0.05)
      ? cfg.transitionSeconds
      : 3.5;

    // Seeded deterministic PRNG (Mulberry32)
    let rngState = (typeof cfg.seed === 'number' && Number.isFinite(cfg.seed))
      ? (cfg.seed >>> 0)
      : 0x11072005;
    if (rngState === 0) rngState = 0x11072005;

    function nextRand() {
      rngState = (rngState + 0x6d2b79f5) | 0;
      let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    let currentId = initialId;
    let targetId = initialId;
    let blend = 1.0;
    let manualLock = false;
    let lastIntensityScale = 1.0;

    // Time-of-Day state ('day' | 'dusk' | 'night'), smooth 2.0s crossfade & deterministic ToD <-> Weather coupling
    const initialTodId = TIME_OF_DAY_PRESETS[cfg.initialTimeOfDay] ? cfg.initialTimeOfDay : 'night';
    const todTransitionDuration = (typeof cfg.todTransitionSeconds === 'number' && cfg.todTransitionSeconds > 0.05)
      ? cfg.todTransitionSeconds
      : 2.0;
    let todCurrentId = initialTodId;
    let todTargetId = initialTodId;
    let todBlend = 1.0;
    const todFromParams = makeTodParamBuffer(TIME_OF_DAY_PRESETS[initialTodId]);
    const todOutParams = makeTodParamBuffer(TIME_OF_DAY_PRESETS[initialTodId]);
    let lastNightWeather = (initialId === 'rain_mist' || initialId === 'thunder_tempest' || initialId === 'venetian_fog' || initialId === 'moonlit_petals')
      ? initialId
      : 'rain_mist';
    const manualWeatherByTod = { day: null, dusk: null, night: null };

    // Lantern Risk/Reward (lantern-design): Story-Mode storm-cloud moon occlusion overlay.
    // Independent of the weather preset: storyDarkness 0..1 fades over ~6s toward
    // target = storyModeFlag ? storyActDarkness : 0 (Free-Roam is ALWAYS 0 -> scenic, unchanged).
    let storyModeFlag = false;
    let storyActDarkness = 0.0;
    let storyDarkness = 0.0;
    let storyDarkForce = -1.0; // QA override (>= 0 forces target)
    const STORY_DARK_FADE_SEC = 6.0;
    const STORY_ACT_DARKNESS = [0.0, 0.0, 0.0, 1.0, 1.0, 1.0, 1.0, 0.8];

    // Preallocated parameter buffers (zero per-frame heap allocations)
    const fromParams = makeParamBuffer(WEATHER_STATES[initialId]);
    const baseParams = makeParamBuffer(WEATHER_STATES[initialId]);
    const outParams = makeParamBuffer(WEATHER_STATES[initialId]);

    // Lightning state
    let lightningActive = false;
    let lightningAge = 0.0;
    let lightningPeak = 1.55;
    let lightningFlash = 0.0;
    let lightningSeed = 1107.0;
    let flashType = 0; // 0 = cloud-to-cloud sheet flash, 1 = spire-strike bolt
    const initAnchors = getSpireAnchors();
    const initA0 = initAnchors[0] || FALLBACK_SPIRE_ANCHORS[0];
    const lightningPos = [initA0[0], initA0[1], initA0[2]];
    let nextStrikeCountdown = initialId === 'thunder_tempest' ? 1.15 : 4.5;
    let strikeSeq = 0;

    // Last known camera position for distance calculations on manual strikes
    let hasCamPos = false;
    const lastCamPos = [0.0, 2.0, 20.0];
    const tmpPos = [0.0, 0.0, 0.0];

    // Fixed-size preallocated delayed thunder queue
    const thunderQueue = [];
    for (let i = 0; i < THUNDER_QUEUE_CAP; i++) {
      thunderQueue.push({
        active: false,
        needsCamResolve: false,
        delayRemaining: 0.0,
        dist: 450.0,
        pos: [0.0, 42.0, -26.0]
      });
    }

    // Preallocated state return object
    const stateOut = {
      currentId: currentId,
      targetId: targetId,
      blend: blend,
      label: WEATHER_STATES[currentId].label,
      states: WEATHER_STATES,
      params: outParams,
      timeOfDay: todTargetId,
      timeOfDayCurrent: todCurrentId,
      timeOfDayBlend: todBlend,
      todParams: todOutParams,
      rainStreakWidth: outParams.rainStreakWidth,
      rainSheetOpacity: outParams.rainSheetOpacity,
      runnelStrength: outParams.runnelStrength,
      puddleRippleAmp: outParams.puddleRippleAmp,
      windGustTurbulence: outParams.windGustTurbulence,
      puddleCoverage: outParams.puddleCoverage,
      rainShutterMin: outParams.rainShutterMin,
      rainShutterMax: outParams.rainShutterMax,
      rainShutterLength: outParams.rainShutterLength,
      dropShutterLength: outParams.rainShutterLength,
      lightConeRainScatter: outParams.lightConeRainScatter,
      lanternRainScatter: outParams.lanternRainScatter,
      unlitRainOpacity: outParams.unlitRainOpacity,
      lightningFlash: 0.0,
      lightningPos: lightningPos,
      lightningSeed: lightningSeed,
      lightningAge: 0.0,
      flashType: 0,
      manualLock: false
    };

    function applyIntensityScale(scale) {
      const s = Number.isFinite(scale) ? clamp(scale, 0.05, 1.5) : 1.0;
      copyParamsInto(outParams, baseParams);
      // Scale atmospheric particle/mist channels without fighting preset crossfades
      outParams.rainDensity = baseParams.rainDensity * s;
      outParams.petalSwirl = baseParams.petalSwirl * s;
      outParams.mistAlpha = baseParams.mistAlpha * s;
      outParams.eaveDripRate = baseParams.eaveDripRate * s;
      outParams.lensRain = baseParams.lensRain * s;
      // Keep rainStreakWidth strictly in razor-thin hairline range [0.85..1.35] regardless of intensity slider
      outParams.rainStreakWidth = clamp(baseParams.rainStreakWidth, 0.85, 1.35);
      outParams.rainSheetOpacity = clamp(baseParams.rainSheetOpacity * (0.35 + 0.65 * s), 0.0, 0.55);
      outParams.runnelStrength = clamp(baseParams.runnelStrength * (0.40 + 0.60 * s), 0.0, 1.25);
      outParams.puddleRippleAmp = clamp(baseParams.puddleRippleAmp * (0.35 + 0.65 * s), 0.0, 1.25);
      outParams.windGustTurbulence = clamp(baseParams.windGustTurbulence, 0.0, 1.20);
      // Round 7 physical 1/60s camera-shutter droplet length [0.18..0.68m], organic puddle coverage, and 3D light-cone rain scattering
      outParams.puddleCoverage = clamp(baseParams.puddleCoverage * (0.72 + 0.28 * s), 0.0, 0.65);
      outParams.rainShutterMin = clamp(baseParams.rainShutterMin, 0.18, 0.68);
      outParams.rainShutterMax = clamp(Math.max(outParams.rainShutterMin, baseParams.rainShutterMax), 0.18, 0.68);
      outParams.rainShutterLength = clamp(baseParams.rainShutterLength, outParams.rainShutterMin, outParams.rainShutterMax);
      outParams.dropShutterLength = outParams.rainShutterLength;
      outParams.rainShutterScale = clamp(outParams.rainShutterLength / 0.38, 0.45, 1.80);
      outParams.dropletShutterScale = outParams.rainShutterScale;
      outParams.lightConeRainScatter = clamp(baseParams.lightConeRainScatter * (0.45 + 0.55 * s), 0.0, 2.20);
      outParams.rainLightScatter = outParams.lightConeRainScatter;
      outParams.lanternRainScatter = clamp(baseParams.lanternRainScatter * (0.45 + 0.55 * s), 0.0, 2.20);
      outParams.unlitRainOpacity = baseParams.unlitRainOpacity > 0.0
        ? clamp(baseParams.unlitRainOpacity * (0.55 + 0.45 * s), 0.004, 0.014)
        : 0.0;
      // Story darkness overlay: storm deck swallows the moon; ambient/moon/sky fill floor drops to 7%.
      const d = storyDarkness;
      outParams.storyDarkness = d;
      outParams.moonGlow = baseParams.moonGlow * (1.0 - 0.94 * d);
      outParams.cloudCover = lerp(baseParams.cloudCover, 1.0, d);
      outParams.cloudParting = baseParams.cloudParting * (1.0 - d);
      outParams.ambientFloor = lerp(1.0, 0.07, d);
      outParams.interiorAmbientFloor = lerp(1.0, 0.12, d);
    }

    function storyDarkTarget() {
      if (storyDarkForce >= 0.0) return storyDarkForce;
      return storyModeFlag ? storyActDarkness : 0.0;
    }

    function setStoryMode(active) {
      storyModeFlag = !!active;
    }

    function setStoryAct(actIndex, completed) {
      const n = Math.floor(Number(actIndex) || 0);
      if (completed || n < 1) {
        storyActDarkness = 0.0;
      } else {
        storyActDarkness = STORY_ACT_DARKNESS[n < STORY_ACT_DARKNESS.length ? n : STORY_ACT_DARKNESS.length - 1];
      }
      return storyActDarkness;
    }

    // QA / scripted override: value in [0,1] forces darkness target; null/undefined/negative releases.
    function setStoryDarkness(value, setOpts) {
      const v = Number(value);
      storyDarkForce = (value === null || value === undefined || !Number.isFinite(v) || v < 0) ? -1.0 : clamp(v, 0.0, 1.0);
      if (setOpts && setOpts.immediate) {
        storyDarkness = storyDarkTarget();
      }
      applyIntensityScale(lastIntensityScale);
      syncStateOut();
      return storyDarkness;
    }

    function syncStateOut() {
      const activePreset = WEATHER_STATES[targetId] || WEATHER_STATES[currentId];
      stateOut.currentId = currentId;
      stateOut.targetId = targetId;
      stateOut.blend = blend;
      stateOut.label = activePreset.label;
      stateOut.timeOfDay = todTargetId;
      stateOut.timeOfDayCurrent = todCurrentId;
      stateOut.timeOfDayBlend = todBlend;
      stateOut.todParams = todOutParams;
      stateOut.rainStreakWidth = outParams.rainStreakWidth;
      stateOut.rainSheetOpacity = outParams.rainSheetOpacity;
      stateOut.runnelStrength = outParams.runnelStrength;
      stateOut.puddleRippleAmp = outParams.puddleRippleAmp;
      stateOut.windGustTurbulence = outParams.windGustTurbulence;
      stateOut.puddleCoverage = outParams.puddleCoverage;
      stateOut.rainShutterMin = outParams.rainShutterMin;
      stateOut.rainShutterMax = outParams.rainShutterMax;
      stateOut.rainShutterLength = outParams.rainShutterLength;
      stateOut.dropShutterLength = outParams.rainShutterLength;
      stateOut.lightConeRainScatter = outParams.lightConeRainScatter;
      stateOut.lanternRainScatter = outParams.lanternRainScatter;
      stateOut.unlitRainOpacity = outParams.unlitRainOpacity;
      stateOut.lightningFlash = lightningFlash;
      stateOut.lightningSeed = lightningSeed;
      stateOut.lightningAge = lightningAge;
      stateOut.flashType = flashType;
      stateOut.manualLock = manualLock;
      stateOut.storyDarkness = storyDarkness;
      stateOut.storyDarkTarget = storyDarkTarget();
      stateOut.moonHidden = storyDarkness > 0.5;
      stateOut.storyModeFlag = storyModeFlag;
    }

    function enqueueThunder(lx, ly, lz) {
      let slot = null;
      let oldestIdx = 0;
      let minDelay = Infinity;
      for (let i = 0; i < THUNDER_QUEUE_CAP; i++) {
        if (!thunderQueue[i].active) {
          slot = thunderQueue[i];
          break;
        }
        if (thunderQueue[i].delayRemaining < minDelay) {
          minDelay = thunderQueue[i].delayRemaining;
          oldestIdx = i;
        }
      }
      if (!slot) slot = thunderQueue[oldestIdx];

      slot.active = true;
      slot.pos[0] = lx;
      slot.pos[1] = ly;
      slot.pos[2] = lz;

      if (hasCamPos) {
        const dx = lx - lastCamPos[0];
        const dy = ly - lastCamPos[1];
        const dz = lz - lastCamPos[2];
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        slot.dist = dist;
        slot.delayRemaining = clamp(dist / 343.0, 0.25, 2.8);
        slot.needsCamResolve = false;
      } else {
        slot.dist = 320.0;
        slot.delayRemaining = 0.93;
        slot.needsCamResolve = true;
      }
    }

    function chooseStrikeTarget(worldPos) {
      if (extractVec3(worldPos, tmpPos)) {
        lightningPos[0] = tmpPos[0];
        lightningPos[1] = tmpPos[1];
        lightningPos[2] = tmpPos[2];
        flashType = 1;
        lightningPeak = 1.72;
        return;
      }

      strikeSeq++;
      const cx = hasCamPos ? lastCamPos[0] : 0.0;
      const cz = hasCamPos ? lastCamPos[2] : 20.0;

      // Alternate between high storm cloud-deck bolts (visible in w10 sky framing) and iconic spire strikes
      const isSpire = (strikeSeq % 2 === 0);
      if (isSpire) {
        const anchors = getSpireAnchors();
        let bestIdx = 0;
        let secondIdx = anchors.length > 1 ? 1 : 0;
        if (hasCamPos && anchors.length > 1) {
          let bestD2 = Infinity;
          let secondD2 = Infinity;
          for (let i = 0; i < anchors.length; i++) {
            const a = anchors[i];
            if (!a || a.length < 3) continue;
            const dx = a[0] - cx;
            const dz = a[2] - cz;
            const d2 = dx * dx + dz * dz;
            if (d2 < bestD2) {
              secondD2 = bestD2;
              secondIdx = bestIdx;
              bestD2 = d2;
              bestIdx = i;
            } else if (d2 < secondD2) {
              secondD2 = d2;
              secondIdx = i;
            }
          }
        }
        const anchorIdx = ((strikeSeq >> 1) % 2 === 0) ? bestIdx : secondIdx;
        const anchor = anchors[anchorIdx] || FALLBACK_SPIRE_ANCHORS[0];
        lightningPos[0] = anchor[0] + (nextRand() - 0.5) * 3.0;
        lightningPos[1] = anchor[1] + (nextRand() - 0.5) * 2.5;
        lightningPos[2] = anchor[2] + (nextRand() - 0.5) * 3.0;
        flashType = 1;
        lightningPeak = 1.55 + nextRand() * 0.22; // up to 1.77 <= 1.8
      } else {
        // High storm cloud deck target (first storm-deck strike reliably frames in w10 NNE skyward cone)
        if (strikeSeq <= 3 || nextRand() < 0.65) {
          const spreadX = (nextRand() - 0.30) * 58.0;
          const fwdZ = -34.0 - nextRand() * 52.0;
          lightningPos[0] = cx + spreadX;
          lightningPos[1] = 84.0 + nextRand() * 34.0;
          lightningPos[2] = cz + fwdZ;
        } else {
          const angle = nextRand() * Math.PI * 2.0;
          const radius = 65.0 + nextRand() * 140.0;
          lightningPos[0] = cx + Math.cos(angle) * radius;
          lightningPos[1] = 86.0 + nextRand() * 40.0;
          lightningPos[2] = cz + Math.sin(angle) * radius;
        }
        flashType = 0;
        lightningPeak = 1.35 + nextRand() * 0.35;
      }
    }

    function triggerLightningStrike(worldPos) {
      chooseStrikeTarget(worldPos);
      lightningSeed = Math.round((10.0 + nextRand() * 980.0) * 100.0) / 100.0;
      lightningActive = true;
      lightningAge = 0.0;
      lightningFlash = evalLightningEnvelope(0.0, lightningPeak);
      enqueueThunder(lightningPos[0], lightningPos[1], lightningPos[2]);
      syncStateOut();
      return stateOut;
    }

    function setWeather(stateId, setOpts) {
      const targetPreset = WEATHER_STATES[stateId];
      if (!targetPreset) return false;

      const o = setOpts || {};
      const source = (o.source === 'story' || o.source === 'tod') ? o.source : 'manual';

      if (o.unlock === true) {
        manualLock = false;
        manualWeatherByTod.day = null;
        manualWeatherByTod.dusk = null;
        manualWeatherByTod.night = null;
      } else if (source === 'manual') {
        if (o.lock !== false) {
          manualLock = true;
          manualWeatherByTod[todTargetId] = stateId;
        } else {
          manualLock = false;
          manualWeatherByTod[todTargetId] = null;
        }
        if (todTargetId === 'night' && stateId !== 'clear_sky') {
          lastNightWeather = stateId;
        }
      } else if (source === 'story') {
        if (o.lock === true) {
          manualLock = true;
        } else if (manualLock && !o.force) {
          syncStateOut();
          return false;
        }
      } else if (source === 'tod') {
        // Automatic ToD <-> weather coupling preserves manualLock state unless explicitly overridden
      }

      if (o.immediate) {
        currentId = stateId;
        targetId = stateId;
        blend = 1.0;
        copyPresetInto(fromParams, targetPreset);
        copyPresetInto(baseParams, targetPreset);
        applyIntensityScale(lastIntensityScale);
        if (stateId !== 'thunder_tempest') {
          lightningActive = false;
          lightningAge = 0.0;
          lightningFlash = 0.0;
        }
      } else if (stateId !== targetId) {
        // Snapshot current interpolated baseParams as new blend origin for seamless mid-fade pivots
        copyParamsInto(fromParams, baseParams);
        if (blend >= 1.0) {
          currentId = targetId;
        }
        targetId = stateId;
        blend = 0.0;
      }

      if (stateId === 'thunder_tempest') {
        nextStrikeCountdown = Math.min(nextStrikeCountdown, 0.95);
      }

      syncStateOut();
      if (typeof cfg.onWeatherChange === 'function') {
        cfg.onWeatherChange(stateOut);
      }
      return true;
    }

    function onStoryActChanged(actNum) {
      if (manualLock) return false;
      let mapped = null;
      if (typeof actNum === 'number' && Number.isFinite(actNum)) {
        const n = Math.floor(actNum);
        if (n >= 6) mapped = 'moonlit_petals';
        else if (n >= 1) mapped = ACT_NUMBER_TO_WEATHER[n] || null;
      } else if (typeof actNum === 'string') {
        mapped = ACT_ID_TO_WEATHER[actNum] || null;
        if (!mapped) {
          const parsed = parseInt(actNum, 10);
          if (Number.isFinite(parsed)) {
            if (parsed >= 6) mapped = 'moonlit_petals';
            else if (parsed >= 1) mapped = ACT_NUMBER_TO_WEATHER[parsed] || null;
          }
        }
      }
      if (!mapped) return false;
      return setWeather(mapped, { source: 'story' });
    }

    function setTimeOfDay(todId, setOpts) {
      const targetPreset = TIME_OF_DAY_PRESETS[todId];
      if (!targetPreset) return false;

      const o = setOpts || {};
      if (o.resetWeatherOverrides) {
        manualWeatherByTod.day = null;
        manualWeatherByTod.dusk = null;
        manualWeatherByTod.night = null;
      }

      if (o.immediate) {
        todCurrentId = todId;
        todTargetId = todId;
        todBlend = 1.0;
        copyTodPresetInto(todFromParams, targetPreset);
        copyTodPresetInto(todOutParams, targetPreset);
      } else if (todId !== todTargetId) {
        copyTodPresetInto(todFromParams, todOutParams);
        if (todBlend >= 1.0) {
          todCurrentId = todTargetId;
        }
        todTargetId = todId;
        todBlend = 0.0;
      }

      if (!o.keepWeather) {
        const overridden = manualWeatherByTod[todId];
        if (overridden && WEATHER_STATES[overridden]) {
          setWeather(overridden, { source: 'tod', immediate: !!o.immediate });
        } else if (todId === 'day' || todId === 'dusk') {
          setWeather('clear_sky', { source: 'tod', immediate: !!o.immediate });
        } else if (todId === 'night') {
          const nightW = (lastNightWeather && WEATHER_STATES[lastNightWeather] && lastNightWeather !== 'clear_sky')
            ? lastNightWeather
            : 'rain_mist';
          setWeather(nightW, { source: 'tod', immediate: !!o.immediate });
        }
      }

      syncStateOut();
      if (typeof cfg.onTimeOfDayChange === 'function') {
        cfg.onTimeOfDayChange(stateOut);
      }
      return true;
    }

    function getTimeOfDay() {
      return todTargetId;
    }

    function cycleWeather() {
      const idx = WEATHER_ORDER.indexOf(targetId);
      const nextId = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
      setWeather(nextId, { source: 'manual', lock: true });
      return nextId;
    }

    function update(dt, time, camPos, audio, intensityScale) {
      const safeDt = (typeof dt === 'number' && Number.isFinite(dt) && dt > 0.0)
        ? (dt > 0.5 ? 0.5 : dt)
        : 0.0;

      if (extractVec3(camPos, lastCamPos)) {
        hasCamPos = true;
      }

      const scaleArg = (typeof intensityScale === 'number' && Number.isFinite(intensityScale))
        ? intensityScale
        : 1.0;
      lastIntensityScale = clamp(scaleArg, 0.05, 1.5);

      // 1. Crossfade preset parameters smoothly (~3.5s)
      if (blend < 1.0) {
        blend = Math.min(1.0, blend + safeDt / transitionDuration);
        const s = smoothstep01(blend);
        const targetPreset = WEATHER_STATES[targetId];
        for (let i = 0; i < SCALAR_KEYS.length; i++) {
          const k = SCALAR_KEYS[i];
          baseParams[k] = lerp(fromParams[k], targetPreset[k], s);
        }
        baseParams.windVec[0] = lerp(fromParams.windVec[0], targetPreset.windVec[0], s);
        baseParams.windVec[1] = lerp(fromParams.windVec[1], targetPreset.windVec[1], s);

        if (blend >= 1.0) {
          currentId = targetId;
          copyPresetInto(baseParams, targetPreset);
          copyPresetInto(fromParams, targetPreset);
        }
      }

      // 1b. Story darkness overlay fade (~6s), Free-Roam target always 0
      const sdTarget = storyDarkTarget();
      if (storyDarkness !== sdTarget) {
        const step = safeDt / STORY_DARK_FADE_SEC;
        storyDarkness = storyDarkness < sdTarget
          ? Math.min(sdTarget, storyDarkness + step)
          : Math.max(sdTarget, storyDarkness - step);
      }

      // 1c. Smooth Time-of-Day crossfade (~2.0s)
      if (todBlend < 1.0) {
        todBlend = Math.min(1.0, todBlend + safeDt / todTransitionDuration);
        const ts = smoothstep01(todBlend);
        const todTargetPreset = TIME_OF_DAY_PRESETS[todTargetId];
        for (let i = 0; i < TOD_VEC3_KEYS.length; i++) {
          const k = TOD_VEC3_KEYS[i];
          todOutParams[k][0] = lerp(todFromParams[k][0], todTargetPreset[k][0], ts);
          todOutParams[k][1] = lerp(todFromParams[k][1], todTargetPreset[k][1], ts);
          todOutParams[k][2] = lerp(todFromParams[k][2], todTargetPreset[k][2], ts);
        }
        // Renormalize celestialDir on sphere during crossfade
        const cdx = todOutParams.celestialDir[0];
        const cdy = todOutParams.celestialDir[1];
        const cdz = todOutParams.celestialDir[2];
        const cdLen = Math.hypot(cdx, cdy, cdz);
        if (cdLen > 1e-6 && Number.isFinite(cdLen)) {
          todOutParams.celestialDir[0] = cdx / cdLen;
          todOutParams.celestialDir[1] = cdy / cdLen;
          todOutParams.celestialDir[2] = cdz / cdLen;
        } else {
          todOutParams.celestialDir[0] = 0.0;
          todOutParams.celestialDir[1] = 1.0;
          todOutParams.celestialDir[2] = 0.0;
        }

        for (let i = 0; i < TOD_SCALAR_KEYS.length; i++) {
          const k = TOD_SCALAR_KEYS[i];
          todOutParams[k] = lerp(todFromParams[k], todTargetPreset[k], ts);
        }

        if (todBlend >= 1.0) {
          todCurrentId = todTargetId;
          copyTodPresetInto(todOutParams, todTargetPreset);
          copyTodPresetInto(todFromParams, todTargetPreset);
        }
      }

      // 2. Apply user intensityScale cleanly onto output params
      applyIntensityScale(lastIntensityScale);

      // 3. Storm scheduler in thunder_tempest (or when lightningRate > 0.35)
      if (targetId === 'thunder_tempest' || baseParams.lightningRate > 0.35) {
        const rate = Math.max(0.25, baseParams.lightningRate);
        nextStrikeCountdown -= safeDt * rate;
        if (nextStrikeCountdown <= 0.0) {
          triggerLightningStrike(null);
          nextStrikeCountdown = 3.6 + nextRand() * 4.2;
        }
      } else {
        // Keep a short primed countdown for the next time a storm hits
        nextStrikeCountdown = 1.15;
      }

      // 4. Advance active lightning flash envelope
      if (lightningActive) {
        lightningAge += safeDt;
        if (lightningAge >= LIGHTNING_ENVELOPE_DURATION) {
          lightningActive = false;
          lightningFlash = 0.0;
        } else {
          lightningFlash = evalLightningEnvelope(lightningAge, lightningPeak);
        }
      } else {
        lightningFlash = 0.0;
      }

      // 5. Process delayed spatial thunder callbacks
      for (let i = 0; i < THUNDER_QUEUE_CAP; i++) {
        const slot = thunderQueue[i];
        if (!slot.active) continue;

        if (slot.needsCamResolve && hasCamPos) {
          const dx = slot.pos[0] - lastCamPos[0];
          const dy = slot.pos[1] - lastCamPos[1];
          const dz = slot.pos[2] - lastCamPos[2];
          slot.dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
          slot.delayRemaining = clamp(slot.dist / 343.0, 0.25, 2.8);
          slot.needsCamResolve = false;
        }

        slot.delayRemaining -= safeDt;
        if (slot.delayRemaining <= 0.0) {
          slot.active = false;
          if (audio && typeof audio.playThunder === 'function') {
            audio.playThunder(slot.dist, slot.pos);
          }
        }
      }

      syncStateOut();
      return stateOut;
    }

    function getState() {
      syncStateOut();
      return stateOut;
    }

    // Initialize output params with initial intensityScale
    applyIntensityScale(lastIntensityScale);
    syncStateOut();
    // Zero-alloc shared reference so world_interactions / quest_story can read storyDarkness & storyModeFlag
    N.WEATHER_STATE = stateOut;

    return {
      setWeather: setWeather,
      setTimeOfDay: setTimeOfDay,
      getTimeOfDay: getTimeOfDay,
      onStoryActChanged: onStoryActChanged,
      triggerLightningStrike: triggerLightningStrike,
      cycleWeather: cycleWeather,
      update: update,
      getState: getState,
      setStoryMode: setStoryMode,
      setStoryAct: setStoryAct,
      setStoryDarkness: setStoryDarkness
    };
  };
})();


