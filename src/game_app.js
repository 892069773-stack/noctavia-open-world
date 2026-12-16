// ===== MODULE: game_app.js =====
(function () {
  'use strict';

  const N = (window.NOCTURNE = window.NOCTURNE || {});

  // ===========================================================================
  // 1. SYNCHRONIZED 《夜曲 - 周杰伦》 LYRICS (00:00 – 03:45 / 225.01s, matching nocturne_clean.m4a)
  // ===========================================================================
  const DEFAULT_AUDIO_DURATION = 225.01;

  const LYRICS = [
    [0.0,   '♪ 十一月的萧邦 · 夜曲 (古典吉他与吟唱前奏) ♪'],
    [11.5,  '♪ 雨落诺克维亚钟楼 · 十一月的萧邦序幕 ♪'],
    [22.4,  '一群嗜血的蚂蚁 被腐肉所吸引'],
    [25.6,  '我面无表情 看孤独的风景'],
    [28.8,  '失去你 爱恨开始分明'],
    [31.8,  '失去你 还有什么事好关心'],
    [34.9,  '当鸽子不再象征和平'],
    [37.8,  '我终于被提醒 广场上喂食的是秃鹰'],
    [41.1,  '我用漂亮的押韵 形容被掠夺一空的爱情'],
    [46.2,  '啊 乌云开始遮蔽 夜色不干净'],
    [49.4,  '公园里 葬礼的回音 在漫天飞行'],
    [52.6,  '送你的 白色玫瑰 在纯黑的环境凋零'],
    [55.7,  '乌鸦在树枝上诡异的很安静'],
    [58.8,  '静静听 我黑色的大衣 想温暖你'],
    [62.0,  '日渐冰冷的回忆 走过的 走过的生命'],
    [65.1,  '啊 四周弥漫雾气 我在空旷的墓地 老去后还爱你'],
    [68.4,  '为你弹奏肖邦的夜曲 纪念我死去的爱情'],
    [74.2,  '跟夜风一样的声音 心碎得很好听'],
    [80.0,  '手在键盘敲很轻 我给的思念很小心'],
    [85.8,  '你埋葬的地方叫幽冥'],
    [91.6,  '为你弹奏肖邦的夜曲 纪念我死去的爱情'],
    [97.4,  '而我为你隐姓埋名 在月光下弹琴'],
    [103.2, '对你心跳的感应 还是如此温热亲近'],
    [108.4, '怀念你那鲜红的唇印'],
    [112.4, '♪ 肖邦夜曲 · 古典吉他与月光钢琴变奏间奏 ♪'],
    [122.8, '那些断翅的蜻蜓 散落在这森林'],
    [126.2, '而我的眼睛 没有丝毫同情'],
    [129.6, '失去你 泪水混浊不清'],
    [132.4, '失去你 我连笑容都有阴影'],
    [135.2, '风在长满青苔的屋顶 嘲笑我的伤心'],
    [139.2, '像一口没有水的枯井'],
    [142.8, '我用凄美的字型 描绘后悔莫及的那爱情'],
    [148.0, '啊 乌云开始遮蔽 夜色不干净'],
    [151.8, '送你的 白色玫瑰 在纯黑的环境凋零'],
    [156.2, '为你弹奏肖邦的夜曲 纪念我死去的爱情'],
    [161.4, '跟夜风一样的声音 心碎得很好听'],
    [166.6, '手在键盘敲很轻 我给的思念很小心'],
    [171.8, '你埋葬的地方叫幽冥'],
    [177.0, '为你弹奏肖邦的夜曲 纪念我死去的爱情'],
    [182.2, '而我为你隐姓埋名 在月光下弹琴'],
    [188.0, '对你心跳的感应 还是如此温热亲近'],
    [193.2, '怀念你那鲜红的唇印'],
    [198.0, '为你弹奏肖邦的夜曲 纪念我死去的爱情'],
    [203.5, '而我为你隐姓埋名 在月光下弹琴'],
    [209.5, '静静听 我黑色的大衣 想温暖你'],
    [214.8, '我在空旷的墓地 老去后还爱你'],
    [220.0, '♪ 尾奏 · 肖邦夜曲钢琴与吉他渐隐于诺克维亚夜雨 ♪']
  ];

  const INTERIOR_TITLES = {
    nave: '圣诺克大教堂 · 中殿',
    cafe: '诺克维亚午夜雨巷咖啡馆',
    library: '十一月古籍藏书阁',
    music_salon: '肖邦沙龙钢琴厅',
    bookshop: '旧城手稿书屋',
    flower_shop: '纯黑街角白玫瑰花店',
    watchmaker: '老钟表匠工坊',
    apartment: '诺克维亚拱廊公寓门厅',
    crypt: '幽冥山顶大理石墓室',
    waiting_room: '午夜有轨电车候车厅',
    lighthouse_room: '雾海灯塔值守室',
    glasshouse: '纯黑维多利亚玻璃花房',
    abbey_chapel: '荒废修道院旧礼拜堂',
    asylum_ward: '旧城暗影疗养院病房',
    guardhouse: '北境城门雨夜查岗值班室',
    mask_shop: '诺克维亚假面雕刻工坊',
    apothecary: '诺克维亚古法草药炼金铺',
    bacaro: '诺克维亚河畔传统酒馆'
  };

  const BUILDING_DISPLAY_NAMES = {
    city_gate_guardhouse: '北境城门雨夜查岗值班室',
    mask_atelier: '水巷假面雕刻工坊',
    apothecary_shop: '北街古法草药铺',
    strada_bacaro: '北街老雾城酒馆',
    strada_bookshop: '北街旧日手稿书屋',
    strada_cafe: '北街雨夜咖啡馆',
    osmarin_bacaro: '琥珀水巷河畔酒馆',
    osmarin_music_salon: '琥珀水巷沙龙琴厅',
    arsenale_guildhall: '古船坞公会藏书馆',
    arsenale_tavern: '古船坞水手酒馆',
    arsenale_watchmaker: '古船坞钟表匠工坊',
    mendicanti_florist: '夜巡者水巷白玫瑰花店',
    santa_chiara_mask_shop: '苍月西坊假面雕刻坊',
    santa_chiara_apothecary: '苍月西坊草药炼金铺'
  };

  const INTERIOR_QUOTES = {
    nave: '“管风琴与烛火在彩绘玻璃下低鸣，十一月的夜雨被隔绝在石墙之外”',
    cafe: '“壁炉微暖，立式钢琴旁留着一杯尚未凉透的诺克维亚午夜咖啡”',
    library: '“满壁皮面古籍与幽绿台灯，静静收藏着写给十一月的诗行”',
    music_salon: '“天鹅绒与烛台环绕的沙龙，似乎仍回荡着肖邦夜曲的余音”',
    bookshop: '“木梯与泛黄书页间，时间停留在被雨声浸透的旧城夜晚”',
    flower_shop: '“成束白色玫瑰在昏黄灯影下静静盛放，散发出微凉花香”',
    watchmaker: '“无数古老钟摆滴答交错，却再也拨不回失去的那段时光”',
    apartment: '“拱廊门厅的橡木阶梯通往寂静楼上，伞架仍滴着十一月的雨水”',
    crypt: '“烛火在石龛间摇曳，你埋葬的地方叫幽冥”',
    waiting_room: '“褪色时刻表与复古售票窗，静候下一班环城午夜电车”',
    lighthouse_room: '“海图、缆绳与盘旋而上的石阶，守望着雾海深处的暗礁”',
    glasshouse: '“送你的白色玫瑰，在纯黑玻璃穹顶下静静绽放”',
    abbey_chapel: '“残破石拱与潮湿经卷间，风穿过空荡钟龛低语着往日祈祷”',
    asylum_ward: '“惨白油灯与铁架病床静默伫立，残留着十一月失踪案的尘封病历”',
    guardhouse: '“炉上摩卡壶微沸，宵禁通行簿与长戟静守着诺克维亚北境城门雨夜”',
    mask_shop: '“满壁镀金狂欢节假面与石膏雕模，仿佛仍在凝视雨巷深处的来客”',
    apothecary: '“琉璃蒸馏瓶与百味药柜幽光浮动，弥漫着苦艾与松脂的微凉气息”',
    bacaro: '“橡木酒桶与铜锅映着烛火微光，为夜雨行旅留出一席暖意”'
  };

  function clamp(v, lo, hi) {
    if (!Number.isFinite(v)) return lo;
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    if (!Number.isFinite(a)) return Number.isFinite(b) ? b : 0.0;
    if (!Number.isFinite(b) || !Number.isFinite(t)) return a;
    return a + (b - a) * t;
  }

  // ===========================================================================
  // 2. SPATIAL WEB AUDIO ENGINE: 《夜曲》 + 4 ACOUSTIC PROFILES + SURFACE FOLEY
  // ===========================================================================
  const ACOUSTIC_PROFILES = {
    outdoor: {
      irSeconds: 0.55,
      irDecay: 3.4,
      irDamp: 0.28,
      reverbGain: 0.035,
      dryGain: 1.0,
      musicLPFreq: 22000,
      rainLPFreq: 22000,
      rainBPFreq: 1100,
      rainBPQ: 0.55,
      rainMult: 1.0
    },
    wood_interior: {
      irSeconds: 0.65,
      irDecay: 2.9,
      irDamp: 0.52,
      reverbGain: 0.20,
      dryGain: 0.88,
      musicLPFreq: 5200,
      rainLPFreq: 560,
      rainBPFreq: 900,
      rainBPQ: 0.58,
      rainMult: 0.28
    },
    cathedral_crypt: {
      irSeconds: 3.10,
      irDecay: 2.35,
      irDamp: 0.72,
      reverbGain: 0.42,
      dryGain: 0.74,
      musicLPFreq: 9600,
      rainLPFreq: 480,
      rainBPFreq: 820,
      rainBPQ: 0.58,
      rainMult: 0.20
    },
    glasshouse: {
      irSeconds: 0.95,
      irDecay: 2.5,
      irDamp: 0.16,
      reverbGain: 0.16,
      dryGain: 0.86,
      musicLPFreq: 11000,
      rainLPFreq: 5200,
      rainBPFreq: 3800,
      rainBPQ: 1.25,
      rainMult: 0.68
    }
  };

  const FOOTSTEP_SURFACES = {
    marble:       { freq: 920, clickFreq: 1950, Q: 5.5, noiseBand: 2400, splashMix: 0.00, decay: 0.095, gain: 0.055 },
    wood:         { freq: 215, clickFreq: 540,  Q: 3.2, noiseBand: 780,  splashMix: 0.00, decay: 0.115, gain: 0.062 },
    dry_oak:      { freq: 215, clickFreq: 540,  Q: 3.2, noiseBand: 780,  splashMix: 0.00, decay: 0.115, gain: 0.062 },
    dry_cobble:   { freq: 540, clickFreq: 1480, Q: 3.9, noiseBand: 2100, splashMix: 0.00, decay: 0.075, gain: 0.052 },
    bridge_stone: { freq: 380, clickFreq: 1120, Q: 3.8, noiseBand: 1450, splashMix: 0.14, decay: 0.085, gain: 0.058 },
    earth:        { freq: 145, clickFreq: 320,  Q: 1.4, noiseBand: 1650, splashMix: 0.00, decay: 0.105, gain: 0.050 },
    wet_cobble:   { freq: 580, clickFreq: 1620, Q: 4.1, noiseBand: 3600, splashMix: 0.48, decay: 0.080, gain: 0.056 }
  };

  function classifyFootstepSurface(px, py, pz, currentBuilding, weatherParams) {
    if (currentBuilding) {
      const bid = currentBuilding.id || '';
      const it = currentBuilding.b ? currentBuilding.b.interiorType : '';
      if (
        bid === 'cathedral' || bid === 'mausoleum' || bid === 'conservatory' ||
        it === 'nave' || it === 'crypt' || it === 'glasshouse'
      ) {
        return 'marble';
      }
      return 'wood';
    }

    const pSpec = N.PIANO_SPEC || { cx: 76.0, cz: -63.0 };
    if (Math.hypot(px - pSpec.cx, pz - pSpec.cz) <= 13.0) {
      return 'marble';
    }

    const dock = N.GONDOLA_DOCK;
    if (dock && Math.hypot(px - dock.x, pz - dock.z) <= 3.6) {
      return 'wood';
    }

    const wp = weatherParams || (N.WEATHER_STATE && N.WEATHER_STATE.params) || null;
    const isDry = wp ? (wp.rainDensity < 0.12 && wp.puddleWetness < 0.45) : false;

    if (typeof N.getBridgeDeckHeight === 'function') {
      const bh = N.getBridgeDeckHeight(px, pz);
      if (Number.isFinite(bh) && bh > -100 && Math.abs(py - bh) <= 1.25) {
        return isDry ? 'dry_cobble' : 'wet_cobble';
      }
    }

    return isDry ? 'dry_cobble' : 'wet_cobble';
  }
  N.classifyFootstepSurface = classifyFootstepSurface;

  function nearestWaterPoint(x, z) {
    const waterY = typeof N.WATER_Y === 'number' ? N.WATER_Y : -1.25;
    const cx = typeof N.canalCenterX === 'function'
      ? N.canalCenterX(z)
      : (-135.0 - 24.0 * Math.sin(z * 0.008) - 0.0004 * z * z);
    const dCanal = Math.abs(x - cx);
    const seaZ = typeof N.seaEdgeZ === 'function' ? N.seaEdgeZ(x) : 230.0;
    const dSea = Math.max(0, seaZ - z);
    if (dSea < dCanal && z > seaZ - 60.0) {
      return [x, waterY + 0.5, Math.max(z, seaZ), dSea];
    }
    return [cx, waterY + 0.5, z, dCanal];
  }

  class NocturneAudioEngine {
    constructor(opts) {
      this.opts = opts || {};
      this.ctx = null;
      this.analyser = null;
      this.musicGain = null;
      this.musicLP = null;
      this.dryGain = null;
      this.reverbBus = null;
      this.reverbNode = null;
      this.reverbNodes = null;
      this.reverbSendGains = null;
      this.impulseResponses = null;
      this.reverbGain = null;
      this.sfxBus = null;
      this.sfxDryGain = null;
      this.sfxWetGain = null;
      this.rainBP = null;
      this.rainLP = null;
      this.rainGain = null;
      this.glassRainBP = null;
      this.glassRainGain = null;
      this.doorRainBP = null;
      this.doorRainGain = null;
      this.doorRainPanner = null;
      this.waterGainNode = null;
      this.waterPanner = null;
      this.rotundaBP = null;
      this.rotundaGain = null;
      this.rotundaPanner = null;
      this.diegeticMaster = null;
      this.watchmakerGain = null;
      this.watchmakerPanner = null;
      this.cathedralGain = null;
      this.cathedralShimmerGain = null;
      this.cathedralPanner = null;
      this.salonGain = null;
      this.salonSwellGain = null;
      this.salonPanner = null;
      this.harborLapGain = null;
      this.harborLapPanner = null;
      this.harborBuoyGain = null;
      this.harborBuoyPanner = null;
      this.alleyWindGain = null;
      this.alleyWindBP = null;
      this.alleyGutterGain = null;
      this.rainBodyGain = null;
      this.killerPanner = null;
      this._ambientNoiseBuf = null;
      this._nextWatchTickTime = 0;
      this._watchTickStep = 0;
      this._nextWatchPendulumTime = 0;
      this._watchPendulumStep = 0;
      this._nextWatchChimeTime = 0;
      this._nextHarborBuoyTime = 0;
      this._nextAlleyDripTime = 0;
      this._nextPatterTime = 0;
      this._nextLanternPingTime = 0;
      this._nextKillerBreathTime = 0;
      this._nextCleaverScrapeTime = 0;
      this._killerLastPos = [0, 0, 0];
      this._killerStrideAccum = 0;
      this._killerHasLastPos = false;
      this._alleyDripSeed = 11079;
      this.stealthActive = false;
      this.lanternHeld = true;
      this.inTrashBin = false;
      this.rainVolMult = 1.0;
      this._nextBinRainTime = 0;
      this._noiseBuf = null;
      this._thunderNoiseBuf = null;
      this._activePianoVoices = [];
      this._activeThunderVoices = [];
      this._footstepSide = 1;
      this.chaseAudioActive = false;
      this.heartbeatBpm = 65;
      this._stage2Active = false;
      this._stage2Master = null;
      this._stage2DroneOscs = [];
      this._stage2Voices = [];
      this._stage2BeatAccum = 0;
      this._stage2ChaseAccum = 0;
      this._stage2ChaseStep = 0;
      this.audioBuffer = null;
      this.srcNode = null;
      this.playing = false;
      this.startCtxTime = 0;
      this.pauseOffset = 0;
      this.duration = DEFAULT_AUDIO_DURATION;
      this.musicEpoch = 0;
      this.volume = 0.92;
      this.mode = 'walk';
      this.pianoModalActive = false;
      this.weatherIntensity = 0.82;
      this.rainDensity = 0.82;
      this.rainLevel = 0.025 + this.weatherIntensity * 0.048; // ~0.0644
      this.indoorMix = 0.0;
      this.largeRoom = false;
      this.isGlasshouse = false;
      this.activeReverbProfile = 'outdoor';
      this.musicLPFreq = ACOUSTIC_PROFILES.outdoor.musicLPFreq;
      this.rainLPFreq = ACOUSTIC_PROFILES.outdoor.rainLPFreq;
      this.rainBPFreq = ACOUSTIC_PROFILES.outdoor.rainBPFreq;
      this.rainBPQ = ACOUSTIC_PROFILES.outdoor.rainBPQ;
      this.rainGainVal = this.rainLevel;
      this.reverbGainVal = ACOUSTIC_PROFILES.outdoor.reverbGain;
      this.dryGainVal = ACOUSTIC_PROFILES.outdoor.dryGain;
      this.waterGainVal = 0.0;
      this.doorBleedVal = 0.0;
      this.watchmakerGainVal = 0.0;
      this.cathedralGainVal = 0.0;
      this.salonGainVal = 0.0;
      this.harborLapGainVal = 0.0;
      this.harborBuoyGainVal = 0.0;
      this.alleyEnclosureVal = 0.0;
      this.isSottoportego = false;
      this.alleyWindGainVal = 0.0;
      this.diegeticMasterVal = 1.0;
      this.lastFootstepSurface = 'wet_cobble';
      this.fftData = new Uint8Array(128);
      this.bassEnergy = 0.0;
      this.pianoEnergy = 0.0;
      this.highEnergy = 0.0;
      this.decoded = false;
      this.decoding = false;
      this.decodePromise = null;
      this.resumePromise = null;
      this.useFallbackSynth = false;
      this.fallbackTimer = 0;

      // R1: Decoded CC0 AudioBuffer Foley, Rain & Thunder state
      this.foleyBuffers = {
        rain_outdoor: null,
        rain_indoor: null,
        thunder: [],
        footsteps: {
          wet_cobble: [],
          dry_cobble: [],
          wood: [],
          marble: [],
          killer_stomp: []
        },
        exertion_breath: [],
        exertion_gasp: [],
        blade_draw: [],
        cloak_rustle: [],
        door_bash: [],
        lagoon_water: [],
        raven_caw: []
      };
      this.foleyReady = false;
      this.foleyDecoded = false;
      this.foleyDecoding = false;
      this.foleyDecodePromise = null;
      this._foleyLastIndices = {
        thunder: -1,
        wet_cobble: -1,
        dry_cobble: -1,
        wood: -1,
        marble: -1,
        killer_stomp: -1,
        exertion_breath: -1,
        exertion_gasp: -1,
        blade_draw: -1,
        cloak_rustle: -1,
        door_bash: -1,
        lagoon_water: -1,
        raven_caw: -1
      };
      this._foleyDecodedCounts = {
        rain_outdoor: 0,
        rain_indoor: 0,
        thunder: 0,
        wet_cobble: 0,
        dry_cobble: 0,
        wood: 0,
        marble: 0,
        killer_stomp: 0,
        exertion_breath: 0,
        exertion_gasp: 0,
        blade_draw: 0,
        cloak_rustle: 0,
        door_bash: 0,
        lagoon_water: 0,
        raven_caw: 0
      };
      this._foleyFailedCounts = {
        rain_outdoor: 0,
        rain_indoor: 0,
        thunder: 0,
        wet_cobble: 0,
        dry_cobble: 0,
        wood: 0,
        marble: 0,
        killer_stomp: 0,
        exertion_breath: 0,
        exertion_gasp: 0,
        blade_draw: 0,
        cloak_rustle: 0,
        door_bash: 0,
        lagoon_water: 0,
        raven_caw: 0
      };
      this._lastExertionBreathAt = -10.0;
      this._lastCloakRustleAt = -10.0;
      this._lastBladeDrawAt = -10.0;
      this._waterFallbackSrc = null;
      this._waterDecodedSrc = null;
      this._waterFilterLP = null;
      this._foleyLastPlaybackMode = 'none';
      this._foleyLastSurface = 'wet_cobble';
      this._foleyLastSliceIndex = -1;
      this._rainFallbackSrc = null;
      this._rainOutdoorSrc = null;
      this._rainIndoorSrc = null;
      this._rainIndoorGain = null;
      this._rainBodyLP = null;
    }

    hasEmbeddedPayload() {
      const b64 = window.NOCTURNE_EMBEDDED_M4A_B64;
      return typeof b64 === 'string' && b64.length > 1000 && !b64.startsWith('__NOCTURNE');
    }

    // Synchronous context creation so resumeNow() always runs inside a user gesture call stack!
    ensureContext() {
      if (this.ctx) return this.ctx;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) {
        this.useFallbackSynth = true;
        return null;
      }
      this.ctx = new AC();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.82;
      this.fftData = new Uint8Array(this.analyser.frequencyBinCount);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.volume;

      // Dedicated music low-pass occlusion filter tracking active acoustic room
      this.musicLP = this.ctx.createBiquadFilter();
      this.musicLP.type = 'lowpass';
      this.musicLP.frequency.value = this.musicLPFreq;
      this.musicLP.Q.value = 0.707;
      this.musicGain.connect(this.musicLP);

      // Parallel Dry + Environment-Profiled Convolution Reverb
      this.dryGain = this.ctx.createGain();
      this.dryGain.gain.value = this.dryGainVal;
      this.musicLP.connect(this.dryGain);
      this.dryGain.connect(this.analyser);

      this.reverbBus = this.ctx.createGain();
      this.reverbBus.gain.value = 1.0;
      this.musicLP.connect(this.reverbBus);

      // SFX bus routed through dryGain + environment reverbBus -> analyser
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 1.0;
      this.sfxDryGain = this.ctx.createGain();
      this.sfxDryGain.gain.value = 1.0;
      this.sfxWetGain = this.ctx.createGain();
      this.sfxWetGain.gain.value = 1.35;
      this.sfxBus.connect(this.sfxDryGain);
      this.sfxDryGain.connect(this.dryGain);
      this.sfxBus.connect(this.sfxWetGain);
      this.sfxWetGain.connect(this.reverbBus);

      try {
        this.reverbGain = this.ctx.createGain();
        this.reverbGain.gain.value = this.reverbGainVal;
        this.reverbGain.connect(this.analyser);

        // 3 distinct core IRs (outdoor 0.55s, wood_interior 0.65s, cathedral_crypt 3.1s) + glasshouse 0.95s
        this.impulseResponses = {
          outdoor: this._buildImpulseResponse(this.ctx, ACOUSTIC_PROFILES.outdoor.irSeconds, ACOUSTIC_PROFILES.outdoor.irDecay, ACOUSTIC_PROFILES.outdoor.irDamp, 48271),
          wood_interior: this._buildImpulseResponse(this.ctx, ACOUSTIC_PROFILES.wood_interior.irSeconds, ACOUSTIC_PROFILES.wood_interior.irDecay, ACOUSTIC_PROFILES.wood_interior.irDamp, 61903),
          cathedral_crypt: this._buildImpulseResponse(this.ctx, ACOUSTIC_PROFILES.cathedral_crypt.irSeconds, ACOUSTIC_PROFILES.cathedral_crypt.irDecay, ACOUSTIC_PROFILES.cathedral_crypt.irDamp, 77341),
          glasshouse: this._buildImpulseResponse(this.ctx, ACOUSTIC_PROFILES.glasshouse.irSeconds, ACOUSTIC_PROFILES.glasshouse.irDecay, ACOUSTIC_PROFILES.glasshouse.irDamp, 91457)
        };
        this.reverbNodes = {};
        this.reverbSendGains = {};
        const keys = ['outdoor', 'wood_interior', 'cathedral_crypt', 'glasshouse'];
        for (let i = 0; i < keys.length; i++) {
          const k = keys[i];
          const conv = this.ctx.createConvolver();
          conv.buffer = this.impulseResponses[k];
          const g = this.ctx.createGain();
          g.gain.value = k === this.activeReverbProfile ? 1.0 : 0.0;
          this.reverbBus.connect(g);
          g.connect(conv);
          conv.connect(this.reverbGain);
          this.reverbNodes[k] = conv;
          this.reverbSendGains[k] = g;
        }
        this.reverbNode = this.reverbNodes[this.activeReverbProfile] || this.reverbNodes.outdoor;
      } catch (_) {
        this.reverbNode = null;
        this.reverbNodes = null;
        this.reverbSendGains = null;
        this.reverbGain = null;
      }

      // Subtle spatial Chopin Rotunda harmonic resonance at [76, 2.2, -63]
      try {
        this.rotundaBP = this.ctx.createBiquadFilter();
        this.rotundaBP.type = 'bandpass';
        this.rotundaBP.frequency.value = 920;
        this.rotundaBP.Q.value = 1.6;
        this.rotundaGain = this.ctx.createGain();
        this.rotundaGain.gain.value = 0.0;
        const pC = (typeof N.PIANO_CENTER !== 'undefined' && Array.isArray(N.PIANO_CENTER)) ? N.PIANO_CENTER : [76.0, 1.35, -63.0];
        this.rotundaPanner = this._createSpatialPanner(pC[0], pC[1] + 1.4, pC[2], 3.0, 40.0, 1.4);
        this.musicLP.connect(this.rotundaBP);
        this.rotundaBP.connect(this.rotundaGain);
        if (this.rotundaPanner) {
          this.rotundaGain.connect(this.rotundaPanner);
          this.rotundaPanner.connect(this.ctx.destination);
        } else {
          this.rotundaGain.connect(this.ctx.destination);
        }
      } catch (_) {}

      this._buildNoiseBuffer();
      this.analyser.connect(this.ctx.destination);
      this._startStereoRainAmbience();
      this._startSpatialWaterAmbience();
      this._initDiegeticSoundscapes();
      this._applyAcousticNodes(true);
      this.decodeFoleyAssets();
      return this.ctx;
    }

    _ensureAmbientNoiseBuf() {
      if (!this.ctx || this._ambientNoiseBuf) return this._ambientNoiseBuf;
      const secs = 4;
      const len = Math.floor(this.ctx.sampleRate * secs);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      let b0 = 0, b1 = 0;
      let seed = 519283;
      for (let i = 0; i < len; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const w = (seed / 4294967295) * 2 - 1;
        b0 = 0.985 * b0 + 0.015 * w;
        b1 = 0.86 * b1 + 0.14 * b0;
        d[i] = b1 * 1.8;
      }
      const fade = Math.min(2048, len >> 3);
      for (let i = 0; i < fade; i++) {
        const t = i / fade;
        d[i] = d[i] * t + d[len - fade + i] * (1 - t);
      }
      this._ambientNoiseBuf = buf;
      return buf;
    }

    _resolveSpatialAnchors() {
      const blds = Array.isArray(N.BUILDINGS) ? N.BUILDINGS : [];
      const lms = Array.isArray(N.LANDMARKS) ? N.LANDMARKS : [];
      const findB = (id) => blds.find((b) => b && b.id === id);
      const findLm = (id) => lms.find((l) => l && l.id === id);
      const watchB = findB('palazzo_5') || blds.find((b) => b && b.interiorType === 'watchmaker');
      const cathB = findB('cathedral');
      const salonB = findB('palazzo_1') || blds.find((b) => b && b.interiorType === 'music_salon');
      const harborLm = findLm('harbor');
      const lh = Array.isArray(N.LIGHTHOUSE_POS) ? N.LIGHTHOUSE_POS : [-145.0, 29.0, 355.0];
      const dock = N.GONDOLA_DOCK || { x: -80.08, quayX: -84.23, z: -4.0 };
      const watchPos = watchB ? [watchB.cx, (watchB.floorY || 0.08) + 1.32, watchB.cz] : [60.0, 1.4, -12.0];
      const cathPos = cathB ? [cathB.cx, (cathB.floorY || 1.04) + 3.46, cathB.cz] : [0.0, 4.5, -78.8];
      const cathHalfW = cathB ? Math.max(6.0, (cathB.width || 20.0) * 0.45) : 9.0;
      const cathHalfD = cathB ? Math.max(10.0, (cathB.depth || 38.0) * 0.5) : 19.0;
      const salonPos = salonB ? [salonB.cx, (salonB.floorY || 0.08) + 1.37, salonB.cz] : [-60.0, 1.45, 10.0];
      const harborPos = harborLm ? [harborLm.x, -1.1, harborLm.z] : [-238.0, -1.1, 292.0];
      const buoyPos = [lh[0], 1.5, lh[2]];
      return { watchPos, cathPos, cathHalfW, cathHalfD, salonPos, harborPos, buoyPos, dock };
    }

    _initDiegeticSoundscapes() {
      if (!this.ctx || this.diegeticMaster) return;
      try {
        const ctx = this.ctx;
        this.diegeticMaster = ctx.createGain();
        this.diegeticMaster.gain.value = this.diegeticMasterVal;
        this.diegeticMaster.connect(ctx.destination);

        const anc = this._resolveSpatialAnchors();
        const ambBuf = this._ensureAmbientNoiseBuf();

        // 1. Watchmaker's Workshop (dynamic palazzo_5)
        this.watchmakerGain = ctx.createGain();
        this.watchmakerGain.gain.value = 0.0;
        this.watchmakerPanner = this._createSpatialPanner(anc.watchPos[0], anc.watchPos[1], anc.watchPos[2], 2.2, 16.0, 1.35);
        if (this.watchmakerPanner) {
          this.watchmakerGain.connect(this.watchmakerPanner);
          this.watchmakerPanner.connect(this.diegeticMaster);
        } else {
          this.watchmakerGain.connect(this.diegeticMaster);
        }

        // 2. Cathedral Nave (dynamic cathedral): E-flat minor pipe-organ pedal breath + candle-wax shimmer
        this.cathedralGain = ctx.createGain();
        this.cathedralGain.gain.value = 0.0;
        this.cathedralPanner = this._createSpatialPanner(anc.cathPos[0], anc.cathPos[1], anc.cathPos[2], 5.0, 42.0, 1.0);
        const cathLP = ctx.createBiquadFilter();
        cathLP.type = 'lowpass';
        cathLP.frequency.value = 165.0;
        cathLP.Q.value = 0.85;
        const cathBellowsLfo = ctx.createOscillator();
        const cathBellowsDepth = ctx.createGain();
        cathBellowsLfo.type = 'sine';
        cathBellowsLfo.frequency.value = 0.09;
        cathBellowsDepth.gain.value = 38.0;
        cathBellowsLfo.connect(cathBellowsDepth);
        cathBellowsDepth.connect(cathLP.frequency);
        cathBellowsLfo.start();

        const organVoiceDefs = [
          [38.89, 'sine', 0.42],
          [39.04, 'triangle', 0.24],
          [58.27, 'sine', 0.34],
          [58.42, 'triangle', 0.18],
          [77.78, 'sine', 0.18],
          [92.50, 'sine', 0.18]
        ];
        for (let i = 0; i < organVoiceDefs.length; i++) {
          const [freq, type, amp] = organVoiceDefs[i];
          const osc = ctx.createOscillator();
          const og = ctx.createGain();
          osc.type = type;
          osc.frequency.value = freq;
          og.gain.value = amp;
          osc.connect(og);
          og.connect(cathLP);
          osc.start();
        }
        cathLP.connect(this.cathedralGain);

        if (ambBuf) {
          const waxSrc = ctx.createBufferSource();
          waxSrc.buffer = ambBuf;
          waxSrc.loop = true;
          const waxBP = ctx.createBiquadFilter();
          waxBP.type = 'bandpass';
          waxBP.frequency.value = 1750.0;
          waxBP.Q.value = 2.2;
          this.cathedralShimmerGain = ctx.createGain();
          this.cathedralShimmerGain.gain.value = 0.12; // scaled by cathedralGain <= 0.040 -> <= 0.0048 (< 0.006)
          waxSrc.connect(waxBP);
          waxBP.connect(this.cathedralShimmerGain);
          this.cathedralShimmerGain.connect(this.cathedralGain);
          waxSrc.start();
        }
        if (this.cathedralPanner) {
          this.cathedralGain.connect(this.cathedralPanner);
          this.cathedralPanner.connect(this.diegeticMaster);
        } else {
          this.cathedralGain.connect(this.diegeticMaster);
        }

        // 3. Music Salon (dynamic palazzo_1): warm solo-violin harmonic sustain swell in E-flat minor
        this.salonGain = ctx.createGain();
        this.salonGain.gain.value = 0.0;
        this.salonPanner = this._createSpatialPanner(anc.salonPos[0], anc.salonPos[1], anc.salonPos[2], 2.0, 13.0, 1.4);
        const salonBP = ctx.createBiquadFilter();
        salonBP.type = 'bandpass';
        salonBP.frequency.value = 1380.0;
        salonBP.Q.value = 1.1;
        const salonLP = ctx.createBiquadFilter();
        salonLP.type = 'lowpass';
        salonLP.frequency.value = 2400.0;
        salonLP.Q.value = 0.707;

        this.salonSwellGain = ctx.createGain();
        this.salonSwellGain.gain.value = 0.62;
        const bowLfo = ctx.createOscillator();
        const bowDepth = ctx.createGain();
        bowLfo.type = 'sine';
        bowLfo.frequency.value = 0.16;
        bowDepth.gain.value = 0.34;
        bowLfo.connect(bowDepth);
        bowDepth.connect(this.salonSwellGain.gain);
        bowLfo.start();

        const vibLfo = ctx.createOscillator();
        const vibDepth = ctx.createGain();
        vibLfo.type = 'sine';
        vibLfo.frequency.value = 5.2;
        vibDepth.gain.value = 2.2;
        vibLfo.connect(vibDepth);
        vibLfo.start();

        const violinDefs = [
          [311.13, 'sawtooth', 0.24],
          [311.13, 'triangle', 0.28],
          [466.16, 'sawtooth', 0.20],
          [466.16, 'triangle', 0.22],
          [369.99, 'triangle', 0.09]
        ];
        for (let i = 0; i < violinDefs.length; i++) {
          const [freq, type, amp] = violinDefs[i];
          const osc = ctx.createOscillator();
          const vg = ctx.createGain();
          osc.type = type;
          osc.frequency.value = freq;
          vibDepth.connect(osc.frequency);
          vg.gain.value = amp;
          osc.connect(vg);
          vg.connect(salonBP);
          osc.start();
        }
        salonBP.connect(salonLP);
        salonLP.connect(this.salonSwellGain);
        this.salonSwellGain.connect(this.salonGain);
        if (this.salonPanner) {
          this.salonGain.connect(this.salonPanner);
          this.salonPanner.connect(this.diegeticMaster);
        } else {
          this.salonGain.connect(this.diegeticMaster);
        }

        // 4A. Harbor Wharf & Gondola Cruise wooden hull water-lap
        this.harborLapGain = ctx.createGain();
        this.harborLapGain.gain.value = 0.0;
        this.harborLapPanner = this._createSpatialPanner(anc.harborPos[0], -1.1, anc.harborPos[2], 3.5, 42.0, 1.25);
        if (ambBuf) {
          const lapSrc = ctx.createBufferSource();
          lapSrc.buffer = ambBuf;
          lapSrc.loop = true;
          const lapBP = ctx.createBiquadFilter();
          lapBP.type = 'bandpass';
          lapBP.frequency.value = 320.0;
          lapBP.Q.value = 1.65;
          const lapLP = ctx.createBiquadFilter();
          lapLP.type = 'lowpass';
          lapLP.frequency.value = 540.0;
          const lapModGain = ctx.createGain();
          lapModGain.gain.value = 0.65;
          const lapLfo = ctx.createOscillator();
          const lapLfoDepth = ctx.createGain();
          lapLfo.type = 'sine';
          lapLfo.frequency.value = 0.42;
          lapLfoDepth.gain.value = 0.35;
          lapLfo.connect(lapLfoDepth);
          lapLfoDepth.connect(lapModGain.gain);
          lapLfo.start();
          lapSrc.connect(lapBP);
          lapBP.connect(lapLP);
          lapLP.connect(lapModGain);
          lapModGain.connect(this.harborLapGain);
          lapSrc.start();
        }
        if (this.harborLapPanner) {
          this.harborLapGain.connect(this.harborLapPanner);
          this.harborLapPanner.connect(this.diegeticMaster);
        } else {
          this.harborLapGain.connect(this.diegeticMaster);
        }

        // 4B. Distant Harbor Bell-Buoy Chime (dynamic lighthouse / harbor beacon)
        this.harborBuoyGain = ctx.createGain();
        this.harborBuoyGain.gain.value = 0.0;
        this.harborBuoyPanner = this._createSpatialPanner(anc.buoyPos[0], anc.buoyPos[1], anc.buoyPos[2], 10.0, 85.0, 1.0);
        if (this.harborBuoyPanner) {
          this.harborBuoyGain.connect(this.harborBuoyPanner);
          this.harborBuoyPanner.connect(this.diegeticMaster);
        } else {
          this.harborBuoyGain.connect(this.diegeticMaster);
        }

        // 5. Narrow-Alley Acoustic Enclosure: Hollow Wind-Tunnel Draft Whistle
        this.alleyWindGain = ctx.createGain();
        this.alleyWindGain.gain.value = 0.0;
        if (ambBuf) {
          const wSrc = ctx.createBufferSource();
          wSrc.buffer = ambBuf;
          wSrc.loop = true;
          this.alleyWindBP = ctx.createBiquadFilter();
          this.alleyWindBP.type = 'bandpass';
          this.alleyWindBP.frequency.value = 340.0;
          this.alleyWindBP.Q.value = 5.4;
          const wLP = ctx.createBiquadFilter();
          wLP.type = 'lowpass';
          wLP.frequency.value = 980.0;
          const wLfo = ctx.createOscillator();
          const wLfoDepth = ctx.createGain();
          wLfo.type = 'sine';
          wLfo.frequency.value = 0.19;
          wLfoDepth.gain.value = 62.0;
          wLfo.connect(wLfoDepth);
          wLfoDepth.connect(this.alleyWindBP.frequency);
          wLfo.start();
          wSrc.connect(this.alleyWindBP);
          this.alleyWindBP.connect(wLP);
          wLP.connect(this.alleyWindGain);
          this.alleyWindGain.connect(this.diegeticMaster);
          wSrc.start();

          // 5B. Alley Gutter & Copper Downspout Bubbling Water-Gurgle
          this.alleyGutterGain = ctx.createGain();
          this.alleyGutterGain.gain.value = 0.0;
          const gSrc = ctx.createBufferSource();
          gSrc.buffer = ambBuf;
          gSrc.loop = true;
          const gBP = ctx.createBiquadFilter();
          gBP.type = 'bandpass';
          gBP.frequency.value = 620.0;
          gBP.Q.value = 3.8;
          const gLfo = ctx.createOscillator();
          const gLfoDepth = ctx.createGain();
          gLfo.type = 'sine';
          gLfo.frequency.value = 2.6;
          gLfoDepth.gain.value = 185.0;
          gLfo.connect(gLfoDepth);
          gLfoDepth.connect(gBP.frequency);
          gLfo.start();
          gSrc.connect(gBP);
          gBP.connect(this.alleyGutterGain);
          this.alleyGutterGain.connect(this.diegeticMaster);
          gSrc.start();
        }

        // 6. Persistent 3D HRTF Spatial Panner for the Plague-Raven Killer
        this.killerPanner = this._createSpatialPanner(0, 1.6, 0, 2.2, 68.0, 1.32);
        if (this.killerPanner) {
          this.killerPanner.connect(this.ctx.destination);
        }
      } catch (_) {}
    }

    _scheduleRaindropPatter(when) {
      if (!this.ctx || !this.sfxBus) return;
      try {
        this._alleyDripSeed = (this._alleyDripSeed * 1664525 + 1013904223) >>> 0;
        const r1 = (this._alleyDripSeed & 0xffff) / 65535;
        this._alleyDripSeed = (this._alleyDripSeed * 1664525 + 1013904223) >>> 0;
        const r2 = (this._alleyDripSeed & 0xffff) / 65535;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        const f0 = 1450 + r1 * 2150;
        const amp = (0.005 + 0.011 * clamp(this.rainDensity, 0.1, 1.0)) * (1.0 - this.indoorMix * 0.85) * (this.isSottoportego ? 0.35 : 1.0);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f0, when);
        osc.frequency.exponentialRampToValueAtTime(f0 * 1.68, when + 0.013);
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(amp, when + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, when + 0.018);
        let dest = this.sfxBus;
        let pan = null;
        if (typeof this.ctx.createStereoPanner === 'function') {
          pan = this.ctx.createStereoPanner();
          pan.pan.value = (r2 * 2.0 - 1.0) * 0.88;
          pan.connect(this.sfxBus);
          dest = pan;
        }
        osc.connect(g);
        g.connect(dest);
        osc.onended = () => {
          try { osc.disconnect(); g.disconnect(); if (pan) pan.disconnect(); } catch (_) {}
        };
        osc.start(when);
        osc.stop(when + 0.024);
      } catch (_) {}
    }

    _scheduleLanternRainPing(when) {
      if (!this.ctx || !this.sfxBus) return;
      try {
        this._alleyDripSeed = (this._alleyDripSeed * 1664525 + 1013904223) >>> 0;
        const r1 = (this._alleyDripSeed & 0xffff) / 65535;
        const osc = this.ctx.createOscillator();
        const bp = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        const f0 = 3350 + r1 * 1550;
        const stealthScale = this.stealthActive ? 0.25 : 1.0;
        const amp = 0.0065 * clamp(this.rainDensity, 0.15, 1.0) * stealthScale;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f0, when);
        osc.frequency.exponentialRampToValueAtTime(f0 * 0.92, when + 0.042);
        bp.type = 'bandpass';
        bp.frequency.value = f0;
        bp.Q.value = 16.0;
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(amp, when + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, when + 0.046);
        let dest = this.sfxBus;
        let pan = null;
        if (typeof this.ctx.createStereoPanner === 'function') {
          pan = this.ctx.createStereoPanner();
          pan.pan.value = 0.36; // Right-hand brass lantern hood
          pan.connect(this.sfxBus);
          dest = pan;
        }
        osc.connect(bp);
        bp.connect(g);
        g.connect(dest);
        osc.onended = () => {
          try { osc.disconnect(); bp.disconnect(); g.disconnect(); if (pan) pan.disconnect(); } catch (_) {}
        };
        osc.start(when);
        osc.stop(when + 0.052);
      } catch (_) {}
    }

    _scheduleBinRainPing(when) {
      if (!this.ctx || !this.sfxBus) return;
      try {
        this._alleyDripSeed = (this._alleyDripSeed * 1664525 + 1013904223) >>> 0;
        const r1 = (this._alleyDripSeed & 0xffff) / 65535;
        this._alleyDripSeed = (this._alleyDripSeed * 1664525 + 1013904223) >>> 0;
        const r2 = (this._alleyDripSeed & 0xffff) / 65535;
        const osc = this.ctx.createOscillator();
        const bp = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        const f0 = 1850 + r1 * 2050;
        const amp = (0.011 + 0.014 * clamp(this.rainDensity, 0.15, 1.0));
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f0, when);
        osc.frequency.exponentialRampToValueAtTime(f0 * 0.78, when + 0.055);
        bp.type = 'bandpass';
        bp.frequency.value = f0 * 0.92;
        bp.Q.value = 11.5;
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(amp, when + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, when + 0.062);
        let dest = this.sfxBus;
        let pan = null;
        if (typeof this.ctx.createStereoPanner === 'function') {
          pan = this.ctx.createStereoPanner();
          pan.pan.value = (r2 * 2.0 - 1.0) * 0.65;
          pan.connect(this.sfxBus);
          dest = pan;
        }
        osc.connect(bp);
        bp.connect(g);
        g.connect(dest);
        osc.onended = () => {
          try { osc.disconnect(); bp.disconnect(); g.disconnect(); if (pan) pan.disconnect(); } catch (_) {}
        };
        osc.start(when);
        osc.stop(when + 0.068);
      } catch (_) {}
    }

    playTrashBinHide(isEnter, worldPos) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const vol = clamp(this.volume, 0.2, 1.2);
      try {
        // 1. Hollow galvanized-metal lid clank (dual inharmonic metallic modes)
        const freqs = isEnter ? [420, 1680, 2850] : [360, 1520, 2640];
        freqs.forEach((f, idx) => {
          const o = this.ctx.createOscillator();
          const bp = this.ctx.createBiquadFilter();
          const g = this.ctx.createGain();
          const t0 = now + (isEnter ? (idx === 0 ? 0.0 : 0.055) : 0.0);
          o.type = idx === 0 ? 'triangle' : 'sawtooth';
          o.frequency.setValueAtTime(f, t0);
          o.frequency.exponentialRampToValueAtTime(f * (isEnter ? 0.68 : 0.82), t0 + 0.14);
          bp.type = 'bandpass';
          bp.frequency.value = f;
          bp.Q.value = idx === 0 ? 3.5 : 8.5;
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime((idx === 0 ? 0.18 : 0.085) * vol, t0 + 0.005);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + (idx === 0 ? 0.18 : 0.12));
          o.connect(bp);
          bp.connect(g);
          this._connectSfx(g, worldPos);
          o.onended = () => { try { o.disconnect(); bp.disconnect(); g.disconnect(); } catch (_) {} };
          o.start(t0);
          o.stop(t0 + 0.20);
        });
        // 2. Muffled body thud + fabric/refuse rustle
        const thud = this.ctx.createOscillator();
        const tg = this.ctx.createGain();
        const tThud = now + (isEnter ? 0.04 : 0.02);
        thud.type = 'sine';
        thud.frequency.setValueAtTime(98, tThud);
        thud.frequency.exponentialRampToValueAtTime(36, tThud + 0.12);
        tg.gain.setValueAtTime(0.0001, tThud);
        tg.gain.linearRampToValueAtTime(0.16 * vol, tThud + 0.008);
        tg.gain.exponentialRampToValueAtTime(0.0001, tThud + 0.14);
        thud.connect(tg);
        this._connectSfx(tg, worldPos);
        thud.onended = () => { try { thud.disconnect(); tg.disconnect(); } catch (_) {} };
        thud.start(tThud);
        thud.stop(tThud + 0.16);

        this._buildNoiseBuffer();
        if (this._noiseBuf) {
          const ns = this.ctx.createBufferSource();
          ns.buffer = this._noiseBuf;
          const nbp = this.ctx.createBiquadFilter();
          nbp.type = 'bandpass';
          nbp.frequency.value = 1150;
          nbp.Q.value = 1.4;
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.0001, now);
          ng.gain.linearRampToValueAtTime(0.095 * vol, now + 0.02);
          ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
          ns.connect(nbp);
          nbp.connect(ng);
          this._connectSfx(ng, worldPos);
          ns.onended = () => { try { ns.disconnect(); nbp.disconnect(); ng.disconnect(); } catch (_) {} };
          ns.start(now, Math.random() * 0.08, 0.19);
        }
      } catch (_) {}
    }

    _scheduleAlleyEaveDrip(when) {
      if (!this.ctx || !this.sfxBus) return;
      try {
        this._alleyDripSeed = (this._alleyDripSeed * 1664525 + 1013904223) >>> 0;
        const r1 = (this._alleyDripSeed & 0xffff) / 65535;
        this._alleyDripSeed = (this._alleyDripSeed * 1664525 + 1013904223) >>> 0;
        const r2 = (this._alleyDripSeed & 0xffff) / 65535;
        const baseFreq = 860 + r1 * 620;
        const lvl = (0.012 + 0.022 * this.alleyEnclosureVal) * clamp(this.rainDensity, 0.15, 1.0) * (this.isSottoportego ? 1.28 : 1.0);
        let dest = this.sfxBus;
        let pan = null;
        if (typeof this.ctx.createStereoPanner === 'function') {
          pan = this.ctx.createStereoPanner();
          pan.pan.value = (r2 * 2.0 - 1.0) * 0.82;
          pan.connect(this.sfxBus);
          dest = pan;
        }
        // Primary water-droplet plink + wet stone wall echo tap (+44ms)
        for (let tap = 0; tap < 2; tap++) {
          const t0 = when + tap * (0.038 + r1 * 0.016);
          const amp = tap === 0 ? lvl : lvl * (0.42 + 0.25 * this.alleyEnclosureVal);
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sine';
          const f0 = baseFreq * (tap === 0 ? 1.0 : 0.96);
          osc.frequency.setValueAtTime(f0, t0);
          osc.frequency.exponentialRampToValueAtTime(f0 * 1.85, t0 + 0.024);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(amp, t0 + 0.003);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.048);
          osc.connect(g);
          g.connect(dest);
          osc.onended = () => {
            try { osc.disconnect(); g.disconnect(); if (tap === 1 && pan) pan.disconnect(); } catch (_) {}
          };
          osc.start(t0);
          osc.stop(t0 + 0.056);
        }
      } catch (_) {}
    }

    _scheduleWatchmakerTick(when, isMainOdd) {
      if (!this.ctx || !this.watchmakerGain) return;
      try {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(isMainOdd ? 2850.0 : 2320.0, when);
        osc.frequency.exponentialRampToValueAtTime(isMainOdd ? 1320.0 : 1080.0, when + 0.008);
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(0.42, when + 0.0015);
        g.gain.exponentialRampToValueAtTime(0.0001, when + 0.0095);
        osc.connect(g);
        g.connect(this.watchmakerGain);
        osc.onended = () => {
          try { osc.disconnect(); g.disconnect(); } catch (_) {}
        };
        osc.start(when);
        osc.stop(when + 0.014);

        if (this._noiseBuf) {
          const ns = this.ctx.createBufferSource();
          ns.buffer = this._noiseBuf;
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = isMainOdd ? 2850.0 : 2320.0;
          bp.Q.value = 4.2;
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.0001, when);
          ng.gain.linearRampToValueAtTime(0.28, when + 0.001);
          ng.gain.exponentialRampToValueAtTime(0.0001, when + 0.0085);
          ns.connect(bp);
          bp.connect(ng);
          ng.connect(this.watchmakerGain);
          ns.onended = () => {
            try { ns.disconnect(); bp.disconnect(); ng.disconnect(); } catch (_) {}
          };
          ns.start(when, 0.02, 0.012);
        }
      } catch (_) {}
    }

    _scheduleWatchmakerPendulum(when, isTock) {
      if (!this.ctx || !this.watchmakerGain) return;
      try {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(isTock ? 118.0 : 140.0, when);
        osc.frequency.exponentialRampToValueAtTime(isTock ? 72.0 : 88.0, when + 0.065);
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(0.55, when + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, when + 0.095);
        osc.connect(g);
        g.connect(this.watchmakerGain);
        osc.onended = () => {
          try { osc.disconnect(); g.disconnect(); } catch (_) {}
        };
        osc.start(when);
        osc.stop(when + 0.11);
      } catch (_) {}
    }

    _scheduleWatchmakerChime(when) {
      if (!this.ctx || !this.watchmakerGain) return;
      try {
        const freqs = [311.13, 466.16]; // Eb4 + Bb4 warm brass chime resonance
        for (let i = 0; i < freqs.length; i++) {
          const t0 = when + i * 0.14;
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freqs[i], t0);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(0.32 / (i + 1), t0 + 0.08);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.85);
          osc.connect(g);
          g.connect(this.watchmakerGain);
          osc.onended = () => {
            try { osc.disconnect(); g.disconnect(); } catch (_) {}
          };
          osc.start(t0);
          osc.stop(t0 + 1.9);
        }
      } catch (_) {}
    }

    _scheduleHarborBuoyChime(when) {
      if (!this.ctx || !this.harborBuoyGain) return;
      try {
        const partials = [
          [311.13, 0.45, 1.8],
          [466.16, 0.28, 1.6],
          [749.80, 0.14, 1.1]
        ];
        for (let i = 0; i < partials.length; i++) {
          const [freq, amp, dec] = partials[i];
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, when);
          g.gain.setValueAtTime(0.0001, when);
          g.gain.linearRampToValueAtTime(amp, when + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0001, when + dec);
          osc.connect(g);
          g.connect(this.harborBuoyGain);
          osc.onended = () => {
            try { osc.disconnect(); g.disconnect(); } catch (_) {}
          };
          osc.start(when);
          osc.stop(when + dec + 0.05);
        }
      } catch (_) {}
    }

    _updateDiegeticSchedulers() {
      if (!this.ctx || this.ctx.state !== 'running' || this.volume <= 0.001) return;
      const now = this.ctx.currentTime;

      if (this.watchmakerGainVal > 0.002 && this.watchmakerGain) {
        if (this._nextWatchTickTime < now - 0.15) this._nextWatchTickTime = now;
        let guard = 0;
        while (this._nextWatchTickTime < now + 0.12 && guard < 4) {
          this._scheduleWatchmakerTick(this._nextWatchTickTime, (this._watchTickStep++ & 1) === 1);
          this._nextWatchTickTime += 0.25; // 4 Hz
          guard++;
        }

        if (this._nextWatchPendulumTime < now - 0.15) this._nextWatchPendulumTime = now;
        guard = 0;
        while (this._nextWatchPendulumTime < now + 0.12 && guard < 2) {
          this._scheduleWatchmakerPendulum(this._nextWatchPendulumTime, (this._watchPendulumStep++ & 1) === 1);
          this._nextWatchPendulumTime += 1.0; // 1 Hz
          guard++;
        }

        if (this._nextWatchChimeTime < now - 0.15) this._nextWatchChimeTime = now + 0.6;
        if (this._nextWatchChimeTime < now + 0.12) {
          this._scheduleWatchmakerChime(this._nextWatchChimeTime);
          this._nextWatchChimeTime += 6.5;
        }
      }

      if (this.harborBuoyGainVal > 0.002 && this.harborBuoyGain) {
        if (this._nextHarborBuoyTime < now - 0.15) this._nextHarborBuoyTime = now + 0.35;
        if (this._nextHarborBuoyTime < now + 0.12) {
          this._scheduleHarborBuoyChime(this._nextHarborBuoyTime);
          this._nextHarborBuoyTime += 7.2;
        }
      }

      if (this.alleyEnclosureVal > 0.20 && this.rainDensity > 0.10 && this.indoorMix < 0.35) {
        if (this._nextAlleyDripTime < now - 0.15) this._nextAlleyDripTime = now + 0.18;
        let guard = 0;
        while (this._nextAlleyDripTime < now + 0.12 && guard < 2) {
          this._scheduleAlleyEaveDrip(this._nextAlleyDripTime);
          this._alleyDripSeed = (this._alleyDripSeed * 1664525 + 1013904223) >>> 0;
          const jitter = ((this._alleyDripSeed & 0xffff) / 65535);
          const rate = clamp(this.alleyEnclosureVal * (0.55 + 0.65 * this.rainDensity), 0.2, 1.3);
          this._nextAlleyDripTime += (0.26 + jitter * 0.62) / rate;
          guard++;
        }
      }

      // Close-field individual puddle/cobble raindrop patters (Layer 2)
      if (this.rainDensity > 0.14 && this.indoorMix < 0.30) {
        if (this._nextPatterTime < now - 0.12) this._nextPatterTime = now + 0.05;
        let pGuard = 0;
        while (this._nextPatterTime < now + 0.10 && pGuard < 3) {
          this._scheduleRaindropPatter(this._nextPatterTime);
          this._alleyDripSeed = (this._alleyDripSeed * 1664525 + 1013904223) >>> 0;
          const rj = (this._alleyDripSeed & 0xffff) / 65535;
          this._nextPatterTime += (0.045 + rj * 0.115) / clamp(this.rainDensity, 0.25, 1.2);
          pGuard++;
        }
      }

      // Metallic tin-lid rain-patter resonance overhead when hidden inside a street trash bin
      if (this.inTrashBin && this.rainDensity > 0.12 && this.indoorMix < 0.25) {
        if (this._nextBinRainTime < now - 0.12) this._nextBinRainTime = now + 0.04;
        let bGuard = 0;
        while (this._nextBinRainTime < now + 0.10 && bGuard < 3) {
          this._scheduleBinRainPing(this._nextBinRainTime);
          this._alleyDripSeed = (this._alleyDripSeed * 1664525 + 1013904223) >>> 0;
          const rj = (this._alleyDripSeed & 0xffff) / 65535;
          this._nextBinRainTime += (0.055 + rj * 0.13) / clamp(this.rainDensity, 0.25, 1.2);
          bGuard++;
        }
      }

      // Metallic brass lantern hood raindrop pings (Layer 3)
      if (this.lanternHeld && !this.isSottoportego && this.rainDensity > 0.20 && this.indoorMix < 0.20) {
        if (this._nextLanternPingTime < now - 0.15) this._nextLanternPingTime = now + 0.22;
        if (this._nextLanternPingTime < now + 0.12) {
          this._scheduleLanternRainPing(this._nextLanternPingTime);
          this._alleyDripSeed = (this._alleyDripSeed * 1664525 + 1013904223) >>> 0;
          const rj = (this._alleyDripSeed & 0xffff) / 65535;
          this._nextLanternPingTime += (0.34 + rj * 0.78) / clamp(this.rainDensity, 0.3, 1.2);
        }
      }
    }

    _buildImpulseResponse(ctx, seconds, decay, damping, seedBase) {
      const len = Math.max(64, Math.floor(ctx.sampleRate * seconds));
      const buf = ctx.createBuffer(2, len, ctx.sampleRate);
      const damp = clamp(damping !== undefined ? damping : 0.45, 0.05, 0.92);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        let seed = ((seedBase || 48271) + ch * 50903) >>> 0;
        let lp = 0;
        for (let i = 0; i < len; i++) {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          const w = (seed / 4294967295) * 2 - 1;
          const t = i / len;
          const env = Math.pow(1.0 - t, decay);
          const lpAlpha = clamp(0.18 + damp * (0.35 + 0.45 * t), 0.1, 0.94);
          lp = lp * lpAlpha + w * (1.0 - lpAlpha);
          let early = 0;
          const tSec = i / ctx.sampleRate;
          if (Math.abs(tSec - (0.015 + ch * 0.003)) < 0.5 / ctx.sampleRate) early = 0.34;
          else if (Math.abs(tSec - (0.033 - ch * 0.002)) < 0.5 / ctx.sampleRate) early = 0.22;
          else if (Math.abs(tSec - (0.058 + ch * 0.004)) < 0.5 / ctx.sampleRate) early = 0.14;
          d[i] = lp * env * 0.38 + early * (1.0 - damp * 0.35);
        }
      }
      return buf;
    }

    _buildNoiseBuffer() {
      if (!this.ctx || this._noiseBuf) return;
      const len = Math.floor(this.ctx.sampleRate * 0.30);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      let seed = 2463534242;
      for (let i = 0; i < len; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        d[i] = (seed / 4294967295) * 2 - 1;
      }
      this._noiseBuf = buf;
    }

    _createSpatialPanner(x, y, z, refDist, maxDist, rolloff) {
      if (!this.ctx || typeof this.ctx.createPanner !== 'function') return null;
      try {
        const p = this.ctx.createPanner();
        p.panningModel = 'HRTF';
        p.distanceModel = 'inverse';
        p.refDistance = refDist || 3.0;
        p.maxDistance = maxDist || 65.0;
        p.rolloffFactor = rolloff !== undefined ? rolloff : 1.15;
        this._setPannerPos(p, x, y, z, true);
        return p;
      } catch (_) {
        return null;
      }
    }

    _setPannerPos(p, x, y, z, immediate) {
      if (!p || !this.ctx) return;
      const now = this.ctx.currentTime;
      if (p.positionX) {
        if (immediate) {
          p.positionX.value = x;
          p.positionY.value = y;
          p.positionZ.value = z;
        } else {
          p.positionX.setTargetAtTime(x, now, 0.06);
          p.positionY.setTargetAtTime(y, now, 0.06);
          p.positionZ.setTargetAtTime(z, now, 0.06);
        }
      } else if (typeof p.setPosition === 'function') {
        p.setPosition(x, y, z);
      }
    }

    _updateListener(camPos, lookAt, immediate) {
      if (!this.ctx || !this.ctx.listener || !camPos || !lookAt) return;
      const L = this.ctx.listener;
      const now = this.ctx.currentTime;
      const cx = camPos[0] || 0, cy = camPos[1] || 1.6, cz = camPos[2] || 0;
      let fx = (lookAt[0] || 0) - cx;
      let fy = (lookAt[1] || 1.6) - cy;
      let fz = (lookAt[2] || -1) - cz;
      const fl = Math.hypot(fx, fy, fz) || 1.0;
      fx /= fl; fy /= fl; fz /= fl;
      if (L.positionX) {
        if (immediate) {
          L.positionX.value = cx; L.positionY.value = cy; L.positionZ.value = cz;
          L.forwardX.value = fx; L.forwardY.value = fy; L.forwardZ.value = fz;
          L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
        } else {
          L.positionX.setTargetAtTime(cx, now, 0.05);
          L.positionY.setTargetAtTime(cy, now, 0.05);
          L.positionZ.setTargetAtTime(cz, now, 0.05);
          L.forwardX.setTargetAtTime(fx, now, 0.05);
          L.forwardY.setTargetAtTime(fy, now, 0.05);
          L.forwardZ.setTargetAtTime(fz, now, 0.05);
          L.upX.setTargetAtTime(0, now, 0.05);
          L.upY.setTargetAtTime(1, now, 0.05);
          L.upZ.setTargetAtTime(0, now, 0.05);
        }
      } else if (typeof L.setPosition === 'function' && typeof L.setOrientation === 'function') {
        L.setPosition(cx, cy, cz);
        L.setOrientation(fx, fy, fz, 0, 1, 0);
      }
    }

    resumeNow() {
      const ctx = this.ensureContext();
      if (!ctx) return Promise.resolve();
      this.decodeFoleyAssets();
      if (ctx.state === 'suspended') {
        try {
          this.resumePromise = ctx.resume().catch(() => {});
          return this.resumePromise;
        } catch (_) {
          return Promise.resolve();
        }
      }
      return Promise.resolve();
    }

    async ensureDecoded() {
      this.ensureContext();
      if (!this.ctx) return;
      const musicP = (!this.decoded)
        ? (this.decodePromise || (this.decodePromise = this._decodeInternal()))
        : Promise.resolve();
      const foleyP = (!this.foleyDecoded)
        ? this.decodeFoleyAssets()
        : Promise.resolve();
      await Promise.all([musicP, foleyP]);
    }

    async init() {
      this.ensureContext();
      return this.ensureDecoded();
    }

    async _decodeDataUriToBuffer(dataUri) {
      if (!this.ctx || typeof dataUri !== 'string') return null;
      const commaIdx = dataUri.indexOf(',');
      const b64 = commaIdx >= 0 ? dataUri.slice(commaIdx + 1) : dataUri;
      if (!b64 || b64.length < 16 || b64.startsWith('__NOCTURNE')) return null;
      const binStr = atob(b64);
      const len = binStr.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) bytes[i] = binStr.charCodeAt(i);
      return await this.ctx.decodeAudioData(bytes.buffer.slice(0));
    }

    decodeFoleyAssets() {
      this.ensureContext();
      if (!this.ctx) return Promise.resolve(false);
      if (this.foleyDecoded) return Promise.resolve(this.foleyReady);
      if (this.foleyDecodePromise) return this.foleyDecodePromise;

      const assets = window.NOCTURNE_AUDIO_ASSETS;
      if (!assets || typeof assets !== 'object') {
        this.foleyDecoded = true;
        this.foleyReady = false;
        return Promise.resolve(false);
      }

      this.foleyDecoding = true;
      this.foleyDecodePromise = (async () => {
        const tasks = [];
        const decodeSingle = async (uri, key, onOk) => {
          try {
            const buf = await this._decodeDataUriToBuffer(uri);
            if (buf) {
              this._foleyDecodedCounts[key] = (this._foleyDecodedCounts[key] || 0) + 1;
              onOk(buf);
            } else {
              this._foleyFailedCounts[key] = (this._foleyFailedCounts[key] || 0) + 1;
            }
          } catch (_) {
            this._foleyFailedCounts[key] = (this._foleyFailedCounts[key] || 0) + 1;
          }
        };

        if (assets.rain_outdoor) {
          tasks.push(decodeSingle(assets.rain_outdoor, 'rain_outdoor', (buf) => {
            this.foleyBuffers.rain_outdoor = buf;
          }));
        }
        if (assets.rain_indoor) {
          tasks.push(decodeSingle(assets.rain_indoor, 'rain_indoor', (buf) => {
            this.foleyBuffers.rain_indoor = buf;
          }));
        }
        if (Array.isArray(assets.thunder)) {
          const tSlots = new Array(assets.thunder.length);
          assets.thunder.forEach((uri, idx) => {
            tasks.push(decodeSingle(uri, 'thunder', (buf) => { tSlots[idx] = buf; }));
          });
          tasks.push(Promise.resolve().then(() => { /* finalized below */ }));
          this._pendingThunderSlots = tSlots;
        }
        const fs = assets.footsteps || {};
        const bankNames = ['wet_cobble', 'dry_cobble', 'wood', 'marble', 'killer_stomp'];
        const bankSlots = {};
        for (let bi = 0; bi < bankNames.length; bi++) {
          const bName = bankNames[bi];
          const list = Array.isArray(fs[bName]) ? fs[bName] : [];
          bankSlots[bName] = new Array(list.length);
          list.forEach((uri, idx) => {
            tasks.push(decodeSingle(uri, bName, (buf) => { bankSlots[bName][idx] = buf; }));
          });
        }

        const additiveKeys = ['exertion_breath', 'exertion_gasp', 'blade_draw', 'cloak_rustle', 'door_bash', 'lagoon_water', 'raven_caw'];
        const additiveSlots = {};
        const sfxFallback = (assets.sfx && typeof assets.sfx === 'object') ? assets.sfx : ((assets.foley && typeof assets.foley === 'object') ? assets.foley : null);
        for (let ai = 0; ai < additiveKeys.length; ai++) {
          const aKey = additiveKeys[ai];
          const rawVal = assets[aKey] !== undefined ? assets[aKey] : (sfxFallback ? sfxFallback[aKey] : undefined);
          const list = typeof rawVal === 'string' ? [rawVal] : (Array.isArray(rawVal) ? rawVal : []);
          additiveSlots[aKey] = new Array(list.length);
          list.forEach((uri, idx) => {
            if (typeof uri === 'string' && uri.length > 0) {
              tasks.push(decodeSingle(uri, aKey, (buf) => { additiveSlots[aKey][idx] = buf; }));
            }
          });
        }

        await Promise.all(tasks);

        if (this._pendingThunderSlots) {
          this.foleyBuffers.thunder = this._pendingThunderSlots.filter(Boolean);
          this._pendingThunderSlots = null;
        }
        for (let bi = 0; bi < bankNames.length; bi++) {
          const bName = bankNames[bi];
          this.foleyBuffers.footsteps[bName] = bankSlots[bName].filter(Boolean);
        }
        let hasAdditive = false;
        for (let ai = 0; ai < additiveKeys.length; ai++) {
          const aKey = additiveKeys[ai];
          this.foleyBuffers[aKey] = additiveSlots[aKey].filter(Boolean);
          if (this.foleyBuffers[aKey].length > 0) hasAdditive = true;
        }

        this.foleyDecoding = false;
        this.foleyDecoded = true;
        this.foleyReady = !!(
          this.foleyBuffers.rain_outdoor ||
          this.foleyBuffers.rain_indoor ||
          this.foleyBuffers.thunder.length > 0 ||
          this.foleyBuffers.footsteps.wet_cobble.length > 0 ||
          hasAdditive
        );
        if (this.foleyBuffers.rain_outdoor || this.foleyBuffers.rain_indoor) {
          this._activateDecodedRainAmbience();
        }
        if (this.foleyBuffers.lagoon_water.length > 0) {
          this._activateDecodedWaterAmbience();
        }
        return this.foleyReady;
      })();

      return this.foleyDecodePromise;
    }

    _activateDecodedRainAmbience() {
      if (!this.ctx || !this.rainBP || !this.rainGain) return;
      const hasOutdoor = !!this.foleyBuffers.rain_outdoor;
      const hasIndoor = !!this.foleyBuffers.rain_indoor;
      if (!hasOutdoor && !hasIndoor) return;

      if (this._rainOutdoorSrc && hasOutdoor) {
        try { this._rainOutdoorSrc.stop(); } catch (_) {}
        try { this._rainOutdoorSrc.disconnect(); } catch (_) {}
        this._rainOutdoorSrc = null;
      }
      if (this._rainIndoorSrc && hasIndoor) {
        try { this._rainIndoorSrc.stop(); } catch (_) {}
        try { this._rainIndoorSrc.disconnect(); } catch (_) {}
        this._rainIndoorSrc = null;
      }

      const startT = this.ctx.currentTime;
      if (hasOutdoor) {
        try {
          const outSrc = this.ctx.createBufferSource();
          outSrc.buffer = this.foleyBuffers.rain_outdoor;
          outSrc.loop = true;
          outSrc.connect(this.rainBP);
          if (this._rainBodyLP) outSrc.connect(this._rainBodyLP);
          if (this.doorRainBP) outSrc.connect(this.doorRainBP);
          if (!hasIndoor && this.glassRainBP) outSrc.connect(this.glassRainBP);
          outSrc.start(startT);
          this._rainOutdoorSrc = outSrc;
          if (this._rainFallbackSrc) {
            try { this._rainFallbackSrc.stop(); } catch (_) {}
            try { this._rainFallbackSrc.disconnect(); } catch (_) {}
            this._rainFallbackSrc = null;
          }
        } catch (_) {}
      }

      if (hasIndoor && this._rainIndoorGain) {
        try {
          const inSrc = this.ctx.createBufferSource();
          inSrc.buffer = this.foleyBuffers.rain_indoor;
          inSrc.loop = true;
          inSrc.connect(this._rainIndoorGain);
          if (this.glassRainBP) inSrc.connect(this.glassRainBP);
          inSrc.start(startT);
          this._rainIndoorSrc = inSrc;
        } catch (_) {}
      }

      this._applyAcousticNodes(true);
    }

    async _decodeInternal() {
      if (this.decoded || this.decoding) return;
      this.decoding = true;

      if (this.hasEmbeddedPayload()) {
        try {
          if (this.opts.onStatus) this.opts.onStatus('正在解码原声...');
          const b64 = window.NOCTURNE_EMBEDDED_M4A_B64;
          const binStr = atob(b64);
          const len = binStr.length;
          const bytes = new Uint8Array(len);
          for (let i = 0; i < len; i++) bytes[i] = binStr.charCodeAt(i);
          this.audioBuffer = await this.ctx.decodeAudioData(bytes.buffer.slice(0));
          this.duration = this.audioBuffer.duration || DEFAULT_AUDIO_DURATION;
          this.decoded = true;
          this.useFallbackSynth = false;
          if (this.opts.onDecoded) this.opts.onDecoded(this.duration);
          if (this.opts.onStatus) this.opts.onStatus('(《夜曲》原声实录已就绪)');
        } catch (err) {
          console.warn('[NocturneAudio] decodeAudioData failed, using ambient fallback:', err);
          this.useFallbackSynth = true;
          if (this.opts.onStatus) this.opts.onStatus('(雨夜合成器声景)');
        }
      } else {
        this.useFallbackSynth = true;
      }
      this.decoding = false;
    }

    _startStereoRainAmbience() {
      if (!this.ctx) return;
      try {
        const ctx = this.ctx;

        this.rainBP = ctx.createBiquadFilter();
        this.rainBP.type = 'bandpass';
        this.rainBP.frequency.value = this.rainBPFreq;
        this.rainBP.Q.value = this.rainBPQ;

        this.rainLP = ctx.createBiquadFilter();
        this.rainLP.type = 'lowpass';
        this.rainLP.frequency.value = this.rainLPFreq;

        this.rainGain = ctx.createGain();
        this.rainGain.gain.value = this.rainGainVal;

        this.rainBP.connect(this.rainLP);
        this.rainLP.connect(this.rainGain);
        this.rainGain.connect(ctx.destination);

        // Layer 1B: Warm low-mid downpour weight & cobble-wash body (280 Hz lowpass)
        const rainBodyLP = ctx.createBiquadFilter();
        rainBodyLP.type = 'lowpass';
        rainBodyLP.frequency.value = 340.0;
        rainBodyLP.Q.value = 0.65;
        this._rainBodyLP = rainBodyLP;
        this.rainBodyGain = ctx.createGain();
        this.rainBodyGain.gain.value = this.rainGainVal * 0.55;
        rainBodyLP.connect(this.rainBodyGain);
        this.rainBodyGain.connect(ctx.destination);

        // Dedicated indoor/window rain crossfade gain
        this._rainIndoorGain = ctx.createGain();
        this._rainIndoorGain.gain.value = 0.0;
        this._rainIndoorGain.connect(ctx.destination);

        // Glasshouse bright rain-shimmer tap centered around 2800-5800 Hz
        this.glassRainBP = ctx.createBiquadFilter();
        this.glassRainBP.type = 'bandpass';
        this.glassRainBP.frequency.value = 4200;
        this.glassRainBP.Q.value = 1.4;
        this.glassRainGain = ctx.createGain();
        this.glassRainGain.gain.value = 0.0;
        this.glassRainBP.connect(this.glassRainGain);
        this.glassRainGain.connect(ctx.destination);

        // Open-doorway exterior rain bleed spatial emitter
        this.doorRainBP = ctx.createBiquadFilter();
        this.doorRainBP.type = 'bandpass';
        this.doorRainBP.frequency.value = 2400;
        this.doorRainBP.Q.value = 0.7;
        this.doorRainGain = ctx.createGain();
        this.doorRainGain.gain.value = 0.0;
        this.doorRainPanner = this._createSpatialPanner(0, 1.5, 0, 1.5, 18.0, 1.4);
        this.doorRainBP.connect(this.doorRainGain);
        if (this.doorRainPanner) {
          this.doorRainGain.connect(this.doorRainPanner);
          this.doorRainPanner.connect(ctx.destination);
        } else {
          this.doorRainGain.connect(ctx.destination);
        }

        if (this.foleyBuffers.rain_outdoor || this.foleyBuffers.rain_indoor) {
          this._activateDecodedRainAmbience();
          return;
        }

        // Procedural fallback rain buffer ONLY until CC0 AudioBuffer rain decodes (or if decode fails)
        const seconds = 4;
        const len = Math.floor(ctx.sampleRate * seconds);
        const buf = ctx.createBuffer(2, len, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const d = buf.getChannelData(ch);
          let b0 = 0, b1 = 0, b2 = 0;
          let seed = ch === 0 ? 133791 : 842107;
          for (let i = 0; i < len; i++) {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            const w = (seed / 4294967295) * 2 - 1;
            b0 = 0.985 * b0 + 0.015 * w;
            b1 = 0.84 * b1 + 0.16 * (w - b0);
            b2 = 0.55 * b2 + 0.45 * b1;
            const drop = (seed & 0xfff) === 0 ? (w * 0.45) : 0;
            d[i] = (b2 * 0.24 + drop) * 0.85;
          }
          const fade = Math.min(2048, len >> 3);
          for (let i = 0; i < fade; i++) {
            const t = i / fade;
            d[i] = d[i] * t + d[len - fade + i] * (1 - t);
          }
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.connect(this.rainBP);
        src.connect(rainBodyLP);
        src.connect(this.glassRainBP);
        src.connect(this.doorRainBP);
        this._rainFallbackSrc = src;
        src.start();
      } catch (_) {}
    }

    _activateDecodedWaterAmbience() {
      if (!this.ctx || !this._waterFilterLP || !this.waterGainNode) return;
      const clips = this.foleyBuffers.lagoon_water;
      if (!clips || clips.length === 0) return;
      if (this._waterDecodedSrc) {
        try { this._waterDecodedSrc.stop(); } catch (_) {}
        try { this._waterDecodedSrc.disconnect(); } catch (_) {}
        this._waterDecodedSrc = null;
      }
      try {
        const src = this.ctx.createBufferSource();
        src.buffer = clips[0];
        src.loop = true;
        src.connect(this._waterFilterLP);
        src.start(this.ctx.currentTime);
        this._waterDecodedSrc = src;
        if (this._waterFallbackSrc) {
          try { this._waterFallbackSrc.stop(); } catch (_) {}
          try { this._waterFallbackSrc.disconnect(); } catch (_) {}
          this._waterFallbackSrc = null;
        }
      } catch (_) {}
    }

    _startSpatialWaterAmbience() {
      if (!this.ctx) return;
      try {
        const ctx = this.ctx;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 760;
        this._waterFilterLP = lp;

        this.waterGainNode = ctx.createGain();
        this.waterGainNode.gain.value = 0.0;
        this.waterPanner = this._createSpatialPanner(-72, -0.75, 0, 5.0, 58.0, 1.35);

        lp.connect(this.waterGainNode);
        if (this.waterPanner) {
          this.waterGainNode.connect(this.waterPanner);
          this.waterPanner.connect(ctx.destination);
        } else {
          this.waterGainNode.connect(ctx.destination);
        }

        if (this.foleyBuffers.lagoon_water && this.foleyBuffers.lagoon_water.length > 0) {
          this._activateDecodedWaterAmbience();
          return;
        }

        const seconds = 4;
        const len = Math.floor(ctx.sampleRate * seconds);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = buf.getChannelData(0);
        let b0 = 0, b1 = 0;
        let seed = 774123;
        for (let i = 0; i < len; i++) {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          const w = (seed / 4294967295) * 2 - 1;
          b0 = 0.992 * b0 + 0.008 * w;
          b1 = 0.91 * b1 + 0.09 * b0;
          const t = (i / len) * Math.PI * 2;
          const lap = 0.55 + 0.45 * Math.sin(t * 2.0) * Math.cos(t * 1.0 + 0.4);
          d[i] = b1 * 2.4 * lap;
        }
        const fade = Math.min(2048, len >> 3);
        for (let i = 0; i < fade; i++) {
          const t = i / fade;
          d[i] = d[i] * t + d[len - fade + i] * (1 - t);
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.connect(lp);
        this._waterFallbackSrc = src;
        src.start();
      } catch (_) {}
    }

    setWeatherRain(intensity) {
      this.weatherIntensity = clamp(intensity, 0.1, 2.0);
      this.rainLevel = 0.025 + this.weatherIntensity * 0.048;
      this.updateEnvironment({ immediate: false });
    }

    setIndoorAcoustics(indoorFactor, isGrandHall, isGlasshouse) {
      const clamped = clamp(indoorFactor || 0, 0, 1);
      const profile = clamped < 0.25
        ? 'outdoor'
        : (isGlasshouse ? 'glasshouse' : (isGrandHall ? 'cathedral_crypt' : 'wood_interior'));
      this.indoorMix = clamped;
      this.largeRoom = !!isGrandHall;
      this.isGlasshouse = !!isGlasshouse;
      this.activeReverbProfile = profile;
      this.updateEnvironment({
        indoorBlend: clamped,
        isGrandHall: !!isGrandHall,
        isGlasshouse: !!isGlasshouse,
        immediate: false
      });
    }

    updateEnvironment(opts) {
      const o = opts || {};
      const immediate = !!o.immediate;
      const dt = o.dt || 0.016;
      const mode = o.mode !== undefined ? o.mode : 'walk';
      const pianoModalActive = !!o.pianoModalActive;
      this.mode = mode;
      this.pianoModalActive = pianoModalActive;
      if (o.stealth !== undefined) this.stealthActive = !!o.stealth;
      if (o.lanternHeld !== undefined) this.lanternHeld = !!o.lanternHeld;
      if (o.inTrashBin !== undefined) this.inTrashBin = !!o.inTrashBin;

      if (o.weather !== undefined && Number.isFinite(o.weather)) {
        this.weatherIntensity = clamp(o.weather, 0.05, 2.0);
      }
      if (o.rainDensity !== undefined && Number.isFinite(o.rainDensity)) {
        const rd = clamp(o.rainDensity, 0, 1);
        this.rainDensity = rd;
        this.rainLevel = rd <= 0.01 ? 0.0 : (0.014 + rd * 0.056);
      } else if (o.weather !== undefined && Number.isFinite(o.weather)) {
        this.rainLevel = 0.025 + this.weatherIntensity * 0.048;
      }

      const bldg = o.currentBuilding;
      let isGrandHall = !!o.isGrandHall;
      let isGlasshouse = !!o.isGlasshouse;
      if (bldg && bldg.b) {
        const it = bldg.b.interiorType;
        isGrandHall = (it === 'nave' || it === 'crypt');
        isGlasshouse = (it === 'glasshouse');
      } else if (bldg === null) {
        isGrandHall = false;
        isGlasshouse = false;
      }

      let indoorBlend = this.indoorMix;
      if (o.indoorBlend !== undefined && Number.isFinite(o.indoorBlend)) {
        indoorBlend = clamp(o.indoorBlend, 0, 1);
      } else if (bldg !== undefined) {
        indoorBlend = bldg ? 1.0 : 0.0;
      }

      const profileKey = (indoorBlend < 0.25)
        ? 'outdoor'
        : (isGlasshouse ? 'glasshouse' : (isGrandHall ? 'cathedral_crypt' : 'wood_interior'));
      const prof = ACOUSTIC_PROFILES[profileKey];
      const outProf = ACOUSTIC_PROFILES.outdoor;

      this.indoorMix = indoorBlend;
      this.largeRoom = isGrandHall;
      this.isGlasshouse = isGlasshouse && indoorBlend >= 0.25;
      this.activeReverbProfile = profileKey;

      // Open-doorway exterior rain bleed when indoors near an open portal
      let doorBleed = 0.0;
      let bestDoor = null;
      const doors = Array.isArray(o.doors) ? o.doors : null;
      const pPos = o.playerPos || o.camPos;
      if (doors && pPos && indoorBlend > 0.1) {
        let bestScore = 0;
        for (let i = 0; i < doors.length; i++) {
          const d = doors[i];
          if (!d || d.open <= 0.01) continue;
          const dist = Math.hypot((pPos[0] || 0) - d.cx, (pPos[2] || 0) - d.cz);
          if (dist > 14.0) continue;
          const s = clamp(d.open, 0, 1) * clamp(1.0 - dist / 14.0, 0, 1);
          if (s > bestScore) { bestScore = s; bestDoor = d; }
        }
        doorBleed = bestScore;
      } else if (o.nearestDoor && o.nearestDoor.open > 0.01 && pPos && indoorBlend > 0.1) {
        const d = o.nearestDoor;
        const dist = Math.hypot((pPos[0] || 0) - d.cx, (pPos[2] || 0) - d.cz);
        doorBleed = clamp(d.open, 0, 1) * clamp(1.0 - dist / 14.0, 0, 1);
        bestDoor = d;
      }
      this.doorBleedVal = doorBleed;

      const rawAlleyEnc = (o.alleyEnclosure !== undefined && Number.isFinite(o.alleyEnclosure))
        ? clamp(o.alleyEnclosure, 0.0, 1.0)
        : 0.0;
      const effAlleyEnc = rawAlleyEnc * (1.0 - indoorBlend);
      const isSotto = !!(o.isSottoportego && indoorBlend < 0.35);
      this.isSottoportego = isSotto;

      const alleyReverbBoost = effAlleyEnc * 0.13 + (isSotto ? 0.075 : 0.0);
      const targetReverb = lerp(outProf.reverbGain + alleyReverbBoost, prof.reverbGain, indoorBlend);
      const targetDry = lerp(outProf.dryGain - effAlleyEnc * 0.06, prof.dryGain, indoorBlend);
      const targetMusicLP = lerp(outProf.musicLPFreq, prof.musicLPFreq, indoorBlend);

      const alleyRainLP = this.inTrashBin ? 1750 : (isSotto ? 2100 : lerp(outProf.rainLPFreq, 6400, effAlleyEnc * 0.68));
      const alleyRainMult = this.inTrashBin ? 0.64 : (isSotto ? 0.56 : lerp(outProf.rainMult, 0.84, effAlleyEnc * 0.45));
      let targetRainLP = lerp(alleyRainLP, prof.rainLPFreq, indoorBlend);
      let targetRainMult = lerp(alleyRainMult, prof.rainMult, indoorBlend);
      if (indoorBlend > 0.1 && doorBleed > 0.005 && !isGlasshouse) {
        targetRainLP = lerp(targetRainLP, 4200, doorBleed * 0.45);
        targetRainMult = lerp(targetRainMult, 0.85, doorBleed * 0.45);
      }
      const targetRainGain = this.rainLevel * targetRainMult;
      const targetRainBP = lerp(outProf.rainBPFreq + effAlleyEnc * 260, prof.rainBPFreq, indoorBlend);
      const targetRainBPQ = lerp(outProf.rainBPQ + effAlleyEnc * 0.32, prof.rainBPQ, indoorBlend);
      const targetAlleyWindGain = effAlleyEnc * (0.013 + 0.015 * clamp(this.weatherIntensity, 0.2, 1.5));

      // Spatial water gain (attenuated by distance to canal/harbor and indoors)
      let targetWaterGain = this.waterGainVal;
      if (o.camPos) {
        const wp = nearestWaterPoint(o.camPos[0], o.camPos[2]);
        const distW = wp[3];
        const prox = clamp(1.0 - distW / 54.0, 0.0, 1.0);
        targetWaterGain = prox * prox * (0.048 + 0.022 * clamp(this.weatherIntensity, 0.2, 1.5)) * lerp(1.0, 0.22, indoorBlend);
        if (this.waterPanner) {
          this._setPannerPos(this.waterPanner, wp[0], wp[1], wp[2], immediate);
        }
      }

      // 4 Spatialized E-flat Minor Diegetic Zones + Ducking & Volume Coupling
      const refPos = pPos || o.camPos || [0, 0, 0];
      const rx = refPos[0] || 0;
      const rz = refPos[2] || 0;
      const getDoorOpenForBuilding = (bId) => {
        if (doors) {
          let maxOpen = 0;
          for (let i = 0; i < doors.length; i++) {
            const d = doors[i];
            if (d && d.buildingId === bId && d.open > maxOpen) maxOpen = d.open;
          }
          return clamp(maxOpen, 0, 1);
        }
        if (o.nearestDoor && o.nearestDoor.buildingId === bId) {
          return clamp(o.nearestDoor.open || 0, 0, 1);
        }
        return 0;
      };

      // Zone 1: Watchmaker's Workshop (dynamic palazzo_5)
      const anc = this._resolveSpatialAnchors();
      const inWatchmaker = !!(bldg && bldg.id === 'palazzo_5');
      const dWatch = Math.hypot(rx - anc.watchPos[0], rz - anc.watchPos[2]);
      const watchDoorOpen = getDoorOpenForBuilding('palazzo_5');
      const proxWatch = inWatchmaker
        ? 1.0
        : (dWatch < 14.0 ? clamp(1.0 - Math.max(0, dWatch - 2.5) / 11.5, 0, 1) * lerp(0.25, 0.72, watchDoorOpen) : 0.0);
      const targetWatchmakerGain = proxWatch * 0.038;

      // Zone 2: Cathedral Nave (dynamic cathedral)
      const inCathedral = !!(bldg && bldg.id === 'cathedral');
      const cathDoorOpen = getDoorOpenForBuilding('cathedral');
      const dxCath = Math.max(0, Math.abs(rx - anc.cathPos[0]) - anc.cathHalfW);
      const dzCath = Math.max(0, Math.abs(rz - anc.cathPos[2]) - anc.cathHalfD);
      const dCathFootprint = Math.hypot(dxCath, dzCath);
      const proxCathedral = inCathedral
        ? 1.0
        : (dCathFootprint < 24.0 ? lerp(0.15, 0.55, cathDoorOpen) * clamp(1.0 - dCathFootprint / 24.0, 0, 1) : 0.0);
      const targetCathedralGain = proxCathedral * 0.038;

      // Zone 3: Music Salon (dynamic palazzo_1)
      const inSalon = !!(bldg && bldg.id === 'palazzo_1');
      const dSalon = Math.hypot(rx - anc.salonPos[0], rz - anc.salonPos[2]);
      const salonDoorOpen = getDoorOpenForBuilding('palazzo_1');
      const salonProx = clamp(1.0 - dSalon / 11.5, 0, 1);
      const proxSalon = inSalon ? salonProx : (salonProx * salonDoorOpen * 0.35);
      const targetSalonGain = proxSalon * 0.034;

      // Zone 4: Harbor Wharf & Gondola Cruise (water-lap + bell-buoy)
      const dock = anc.dock;
      const wharfSpots = [
        anc.harborPos,
        [dock.x !== undefined ? dock.x : -80.08, -1.1, dock.z !== undefined ? dock.z : -4.0],
        [anc.buoyPos[0], -1.1, anc.buoyPos[2] - 25.0]
      ];
      let bestWharfDist = 1e9;
      let bestWharfPos = wharfSpots[0];
      for (let wi = 0; wi < wharfSpots.length; wi++) {
        const ws = wharfSpots[wi];
        const dw = Math.hypot(rx - ws[0], rz - ws[2]);
        if (dw < bestWharfDist) {
          bestWharfDist = dw;
          bestWharfPos = ws;
        }
      }
      const isGondolaMode = (mode === 'gondola');
      const proxHarborLap = isGondolaMode
        ? 1.0
        : clamp(1.0 - bestWharfDist / 36.0, 0, 1) * lerp(1.0, 0.22, indoorBlend);
      const targetHarborLapGain = proxHarborLap * 0.038;
      if (this.harborLapPanner) {
        if (isGondolaMode) {
          const hx = o.camPos ? o.camPos[0] : rx;
          const hz = o.camPos ? o.camPos[2] : rz;
          this._setPannerPos(this.harborLapPanner, hx, -1.1, hz, immediate);
        } else {
          this._setPannerPos(this.harborLapPanner, bestWharfPos[0], bestWharfPos[1], bestWharfPos[2], immediate);
        }
      }

      const dHarborBuoy = Math.hypot(rx - anc.buoyPos[0], rz - anc.buoyPos[2]);
      let proxHarborBuoy = clamp(1.0 - dHarborBuoy / 70.0, 0, 1);
      if (isGondolaMode && rz > 40.0) {
        proxHarborBuoy = Math.max(proxHarborBuoy, clamp((rz - 40.0) / 80.0, 0.25, 1.0));
      }
      proxHarborBuoy *= lerp(1.0, 0.22, indoorBlend);
      const targetHarborBuoyGain = proxHarborBuoy * 0.026;

      const volScale = clamp(this.volume / 0.92, 0.0, 1.2);
      const duckFactor = (this.playing ? (0.68 - 0.22 * clamp(this.pianoEnergy, 0, 1)) : 1.0) * (this.pianoModalActive ? 0.25 : 1.0);
      const targetDiegeticMaster = volScale * duckFactor;

      if (immediate) {
        this.reverbGainVal = targetReverb;
        this.dryGainVal = targetDry;
        this.musicLPFreq = targetMusicLP;
        this.rainLPFreq = targetRainLP;
        this.rainBPFreq = targetRainBP;
        this.rainBPQ = targetRainBPQ;
        this.rainGainVal = targetRainGain;
        this.waterGainVal = targetWaterGain;
        this.watchmakerGainVal = targetWatchmakerGain;
        this.cathedralGainVal = targetCathedralGain;
        this.salonGainVal = targetSalonGain;
        this.harborLapGainVal = targetHarborLapGain;
        this.harborBuoyGainVal = targetHarborBuoyGain;
        this.alleyEnclosureVal = effAlleyEnc;
        this.alleyWindGainVal = targetAlleyWindGain;
        this.diegeticMasterVal = targetDiegeticMaster;
      } else {
        const k = Math.min(1.0, dt * 6.5);
        this.reverbGainVal = lerp(this.reverbGainVal, targetReverb, k);
        this.dryGainVal = lerp(this.dryGainVal, targetDry, k);
        this.musicLPFreq = lerp(this.musicLPFreq, targetMusicLP, k);
        this.rainLPFreq = lerp(this.rainLPFreq, targetRainLP, k);
        this.rainBPFreq = lerp(this.rainBPFreq, targetRainBP, k);
        this.rainBPQ = lerp(this.rainBPQ, targetRainBPQ, k);
        this.rainGainVal = lerp(this.rainGainVal, targetRainGain, k);
        this.waterGainVal = lerp(this.waterGainVal, targetWaterGain, k);
        this.watchmakerGainVal = lerp(this.watchmakerGainVal, targetWatchmakerGain, k);
        this.cathedralGainVal = lerp(this.cathedralGainVal, targetCathedralGain, k);
        this.salonGainVal = lerp(this.salonGainVal, targetSalonGain, k);
        this.harborLapGainVal = lerp(this.harborLapGainVal, targetHarborLapGain, k);
        this.harborBuoyGainVal = lerp(this.harborBuoyGainVal, targetHarborBuoyGain, k);
        this.alleyEnclosureVal = lerp(this.alleyEnclosureVal, effAlleyEnc, k);
        this.alleyWindGainVal = lerp(this.alleyWindGainVal, targetAlleyWindGain, k);
        this.diegeticMasterVal = lerp(this.diegeticMasterVal, targetDiegeticMaster, k);
      }

      if (this.ctx) {
        if (o.camPos && o.lookAt) {
          this._updateListener(o.camPos, o.lookAt, immediate);
        }
        if (bestDoor && this.doorRainPanner) {
          this._setPannerPos(this.doorRainPanner, bestDoor.cx, (bestDoor.y0 || 0) + 1.4, bestDoor.cz, immediate);
        }
        this._applyAcousticNodes(immediate, o.camPos);
        this._updateDiegeticSchedulers();
      }
    }

    _applyAcousticNodes(immediate, camPos) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const tau = immediate ? 0.008 : 0.14;
      const setParam = (param, val) => {
        if (!param) return;
        if (immediate) param.value = val;
        else param.setTargetAtTime(val, now, tau);
      };

      setParam(this.musicLP && this.musicLP.frequency, this.musicLPFreq);
      setParam(this.dryGain && this.dryGain.gain, this.dryGainVal);
      setParam(this.reverbGain && this.reverbGain.gain, this.reverbGainVal);
      setParam(this.rainLP && this.rainLP.frequency, this.rainLPFreq);
      setParam(this.rainBP && this.rainBP.frequency, this.rainBPFreq);
      setParam(this.rainBP && this.rainBP.Q, this.rainBPQ);
      const rm = clamp(this.rainVolMult !== undefined ? this.rainVolMult : 1.0, 0.0, 2.0);
      const hasIndoorRain = !!this._rainIndoorSrc;
      const outGainScale = hasIndoorRain ? lerp(1.0, 0.25, this.indoorMix) : 1.0;
      setParam(this.rainGain && this.rainGain.gain, this.rainGainVal * rm * outGainScale);
      setParam(this.rainBodyGain && this.rainBodyGain.gain, this.rainGainVal * rm * outGainScale * lerp(0.58, 0.24, this.indoorMix));
      if (this._rainIndoorGain) {
        const indoorTarget = hasIndoorRain ? (this.rainLevel * rm * this.indoorMix * (this.isGlasshouse ? 1.2 : 0.85) * 1.35) : 0.0;
        setParam(this._rainIndoorGain.gain, indoorTarget);
      }
      setParam(this.glassRainGain && this.glassRainGain.gain, this.isGlasshouse ? this.rainLevel * 0.42 * rm : 0.0);
      setParam(this.doorRainGain && this.doorRainGain.gain, this.indoorMix * this.doorBleedVal * this.rainLevel * 0.85 * rm);
      setParam(this.waterGainNode && this.waterGainNode.gain, this.waterGainVal);
      setParam(this.diegeticMaster && this.diegeticMaster.gain, this.diegeticMasterVal);
      setParam(this.watchmakerGain && this.watchmakerGain.gain, this.watchmakerGainVal);
      setParam(this.cathedralGain && this.cathedralGain.gain, this.cathedralGainVal);
      setParam(this.salonGain && this.salonGain.gain, this.salonGainVal);
      setParam(this.harborLapGain && this.harborLapGain.gain, this.harborLapGainVal);
      setParam(this.harborBuoyGain && this.harborBuoyGain.gain, this.harborBuoyGainVal);
      setParam(this.alleyWindGain && this.alleyWindGain.gain, this.alleyWindGainVal * rm);
      setParam(this.alleyWindBP && this.alleyWindBP.frequency, 310 + this.alleyEnclosureVal * 115 - (this.isSottoportego ? 45 : 0));
      setParam(this.alleyGutterGain && this.alleyGutterGain.gain, this.alleyEnclosureVal * clamp(this.rainDensity, 0, 1) * 0.018 * rm * (1.0 - this.indoorMix));

      if (this.reverbSendGains) {
        const keys = ['outdoor', 'wood_interior', 'cathedral_crypt', 'glasshouse'];
        for (let i = 0; i < keys.length; i++) {
          const k = keys[i];
          const g = this.reverbSendGains[k];
          if (g) setParam(g.gain, k === this.activeReverbProfile ? 1.0 : 0.0);
        }
        if (this.reverbNodes && this.reverbNodes[this.activeReverbProfile]) {
          this.reverbNode = this.reverbNodes[this.activeReverbProfile];
        }
      }

      if (this.rotundaGain && camPos) {
        const pC = (typeof N.PIANO_CENTER !== 'undefined' && Array.isArray(N.PIANO_CENTER)) ? N.PIANO_CENTER : [76.0, 1.35, -63.0];
        const distP = Math.hypot((camPos[0] || 0) - pC[0], (camPos[2] || 0) - pC[2]);
        const rotundaPresence = clamp(1.0 - distP / 34.0, 0.0, 1.0) * 0.14 * (1.0 - this.indoorMix * 0.8);
        setParam(this.rotundaGain.gain, rotundaPresence);
      }
    }

    getMetrics() {
      const wg = Number(this.watchmakerGainVal.toFixed(5));
      const cg = Number(this.cathedralGainVal.toFixed(5));
      const sg = Number(this.salonGainVal.toFixed(5));
      const hlg = Number(this.harborLapGainVal.toFixed(5));
      const hbg = Number(this.harborBuoyGainVal.toFixed(5));
      const zones = [
        ['watchmaker', wg],
        ['cathedral', cg],
        ['salon', sg],
        ['harbor_gondola', Math.max(hlg, hbg)]
      ];
      let activeZone = null;
      let maxZoneGain = 0.001;
      for (let i = 0; i < zones.length; i++) {
        if (zones[i][1] > maxZoneGain) {
          maxZoneGain = zones[i][1];
          activeZone = zones[i][0];
        }
      }
      return {
        musicLPFreq: Math.round(this.musicLPFreq),
        rainLPFreq: Math.round(this.rainLPFreq),
        rainDensity: Number(this.rainDensity.toFixed(4)),
        rainGain: Number(this.rainGainVal.toFixed(5)),
        reverbGain: Number(this.reverbGainVal.toFixed(4)),
        activeReverbProfile: this.activeReverbProfile,
        lastFootstepSurface: this.lastFootstepSurface,
        waterGain: Number(this.waterGainVal.toFixed(5)),
        alleyEnclosure: Number(this.alleyEnclosureVal.toFixed(3)),
        isSottoportego: !!this.isSottoportego,
        alleyWindGain: Number(this.alleyWindGainVal.toFixed(5)),
        isGlasshouse: !!this.isGlasshouse,
        foley: {
          ready: !!this.foleyReady,
          decoded: !!this.foleyDecoded,
          decodedRain: !!(this.foleyBuffers.rain_outdoor && this.foleyBuffers.rain_indoor),
          decodedOutdoorRain: !!this.foleyBuffers.rain_outdoor,
          decodedIndoorRain: !!this.foleyBuffers.rain_indoor,
          decodedThunderCount: this.foleyBuffers.thunder.length,
          decodedFootstepBanks: {
            wet_cobble: this.foleyBuffers.footsteps.wet_cobble.length,
            dry_cobble: this.foleyBuffers.footsteps.dry_cobble.length,
            wood: this.foleyBuffers.footsteps.wood.length,
            marble: this.foleyBuffers.footsteps.marble.length,
            killer_stomp: this.foleyBuffers.footsteps.killer_stomp.length
          },
          decodedAdditive: {
            exertion_breath: this.foleyBuffers.exertion_breath.length,
            exertion_gasp: this.foleyBuffers.exertion_gasp.length,
            blade_draw: this.foleyBuffers.blade_draw.length,
            cloak_rustle: this.foleyBuffers.cloak_rustle.length,
            door_bash: this.foleyBuffers.door_bash.length,
            lagoon_water: this.foleyBuffers.lagoon_water.length,
            raven_caw: this.foleyBuffers.raven_caw.length
          },
          failedCounts: Object.assign({}, this._foleyFailedCounts),
          lastPlaybackMode: this._foleyLastPlaybackMode,
          lastSurface: this._foleyLastSurface,
          lastSliceIndex: this._foleyLastSliceIndex,
          fallbackRainActive: !!this._rainFallbackSrc
        },
        diegeticZones: {
          watchmakerGain: wg,
          cathedralGain: cg,
          salonGain: sg,
          harborLapGain: hlg,
          harborBuoyGain: hbg,
          activeZone
        }
      };
    }

    seekSync(sec) {
      const dur = this.duration > 0 ? this.duration : DEFAULT_AUDIO_DURATION;
      const wrapped = ((Number(sec) % dur) + dur) % dur;
      this.pauseOffset = wrapped;
      if (!this.ctx) return;
      this.startCtxTime = this.ctx.currentTime;
      if (this.playing && this.audioBuffer && this.ctx.state === 'running') {
        if (this.srcNode) {
          try { this.srcNode.onended = null; this.srcNode.stop(); } catch (_) {}
          this.srcNode = null;
        }
        try {
          const src = this.ctx.createBufferSource();
          src.buffer = this.audioBuffer;
          src.loop = true;
          src.loopStart = 0;
          src.loopEnd = this.audioBuffer.duration;
          src.connect(this.musicGain);
          src.start(0, wrapped % this.audioBuffer.duration);
          this.srcNode = src;
        } catch (_) {}
      }
    }

    async play(offset) {
      const myEpoch = ++this.musicEpoch;
      const resumeP = this.resumeNow();
      await this.ensureDecoded();
      await resumeP;
      if (myEpoch !== this.musicEpoch) return;
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') {
        try { await this.ctx.resume(); } catch (_) {}
      }
      if (myEpoch !== this.musicEpoch) return;
      if (typeof offset === 'number' && Number.isFinite(offset)) {
        this.pauseOffset = Math.max(0, Math.min(Math.max(0.1, this.duration - 0.1), offset));
      }
      if (this.srcNode) {
        try { this.srcNode.onended = null; this.srcNode.stop(); } catch (_) {}
        this.srcNode = null;
      }
      if (this.audioBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.audioBuffer;
        src.loop = true;
        src.loopStart = 0;
        src.loopEnd = this.audioBuffer.duration;
        src.connect(this.musicGain);
        this.startCtxTime = this.ctx.currentTime;
        src.start(0, this.pauseOffset % this.audioBuffer.duration);
        this.srcNode = src;
      } else {
        this.startCtxTime = this.ctx.currentTime;
      }
      this.playing = true;
      if (this.opts.onPlayState) this.opts.onPlayState(true);
    }

    pause() {
      this.musicEpoch++;
      if (!this.playing) return;
      this.pauseOffset = this.getCurrentTime();
      if (this.srcNode) {
        try { this.srcNode.onended = null; this.srcNode.stop(); } catch (_) {}
        this.srcNode = null;
      }
      this.playing = false;
      if (this.opts.onPlayState) this.opts.onPlayState(false);
    }

    stopMusic() {
      this.musicEpoch++;
      this.pause();
      this.seekSync(0);
      this.playing = false;
      if (this.opts.onPlayState) this.opts.onPlayState(false);
    }

    // Strict Stage 2 Horror Drone + Spatial Heartbeat (65..165 BPM) + 158-BPM Procedural Chase Score
    _cleanupStage2Voices() {
      for (let i = 0; i < this._stage2Voices.length; i++) {
        const v = this._stage2Voices[i];
        if (!v) continue;
        if (v.timerId) { clearTimeout(v.timerId); v.timerId = null; }
        for (let j = 0; j < v.nodes.length; j++) {
          const nd = v.nodes[j];
          if (!nd) continue;
          if (typeof nd.stop === 'function') { try { nd.stop(); } catch (_) {} }
          if (typeof nd.disconnect === 'function') { try { nd.disconnect(); } catch (_) {} }
        }
      }
      this._stage2Voices.length = 0;
    }

    stopStage2HorrorAudio() {
      this.chaseAudioActive = false;
      this.heartbeatBpm = 65;
      this._stage2Active = false;
      this._stage2BeatAccum = 0;
      this._stage2ChaseAccum = 0;
      this._stage2ChaseStep = 0;
      this._cleanupStage2Voices();
      for (let i = 0; i < this._stage2DroneOscs.length; i++) {
        const nd = this._stage2DroneOscs[i];
        if (!nd) continue;
        if (typeof nd.stop === 'function') { try { nd.stop(); } catch (_) {} }
        if (typeof nd.disconnect === 'function') { try { nd.disconnect(); } catch (_) {} }
      }
      this._stage2DroneOscs.length = 0;
      if (this._stage2Master) {
        try {
          if (this.ctx) this._stage2Master.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.02);
          this._stage2Master.disconnect();
        } catch (_) {}
        this._stage2Master = null;
      }
    }

    _ensureStage2Master() {
      if (!this.ctx || this.ctx.state !== 'running') return null;
      if (this._stage2Master) return this._stage2Master;
      try {
        const master = this.ctx.createGain();
        master.gain.value = clamp(this.volume, 0.2, 1.2) * 0.85;
        master.connect(this.ctx.destination);
        this._stage2Master = master;

        // Low ominous dread drone (sub bass + beating tritone harmonic)
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 145.0;
        const droneGain = this.ctx.createGain();
        droneGain.gain.value = 0.14;
        lp.connect(droneGain);
        droneGain.connect(master);

        const freqs = [41.20, 42.90, 58.27];
        for (let i = 0; i < freqs.length; i++) {
          const osc = this.ctx.createOscillator();
          const og = this.ctx.createGain();
          osc.type = i === 1 ? 'sawtooth' : 'triangle';
          osc.frequency.value = freqs[i];
          og.gain.value = i === 1 ? 0.25 : 0.45;
          osc.connect(og);
          og.connect(lp);
          osc.start();
          this._stage2DroneOscs.push(osc, og);
        }
        this._stage2DroneOscs.push(lp, droneGain);
        this._stage2Active = true;
        return master;
      } catch (_) {
        return null;
      }
    }

    _triggerHeartbeatPulse(adrenaline) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const master = this._ensureStage2Master();
      if (!master) return;
      const now = this.ctx.currentTime;
      const amp = 0.14 + clamp(adrenaline || 0, 0, 1) * 0.18;
      const lubDub = [0.0, 0.15];
      for (let i = 0; i < lubDub.length; i++) {
        const t = now + lubDub[i];
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(i === 0 ? 64.0 : 52.0, t);
        osc.frequency.exponentialRampToValueAtTime(28.0, t + 0.11);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(amp * (i === 0 ? 1.0 : 0.72), t + 0.014);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
        osc.connect(g);
        g.connect(master);
        const voice = { nodes: [osc, g], timerId: null };
        this._stage2Voices.push(voice);
        osc.onended = () => {
          const idx = this._stage2Voices.indexOf(voice);
          if (idx !== -1) this._stage2Voices.splice(idx, 1);
          try { osc.disconnect(); g.disconnect(); } catch (_) {}
        };
        osc.start(t);
        osc.stop(t + 0.15);
      }
    }

    _triggerChaseStep(stepIdx) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const master = this._ensureStage2Master();
      if (!master) return;
      const now = this.ctx.currentTime;
      const nodes = [];
      const voice = { nodes: nodes, timerId: null };
      while (this._stage2Voices.length > 24) {
        const old = this._stage2Voices.shift();
        if (old) {
          if (old.timerId) { clearTimeout(old.timerId); old.timerId = null; }
          for (let j = 0; j < old.nodes.length; j++) {
            try { if (old.nodes[j].stop) old.nodes[j].stop(); } catch (_) {}
            try { if (old.nodes[j].disconnect) old.nodes[j].disconnect(); } catch (_) {}
          }
        }
      }
      this._stage2Voices.push(voice);
      try {
        // 1. Pounding 162-BPM industrial taiko chase drum + metallic anvil offbeat
        if (stepIdx % 2 === 0 || stepIdx % 8 === 5 || stepIdx % 8 === 7) {
          const drum = this.ctx.createOscillator();
          const dg = this.ctx.createGain();
          drum.type = 'sine';
          const isAccent = (stepIdx % 4 === 0);
          drum.frequency.setValueAtTime(isAccent ? 128 : 92, now);
          drum.frequency.exponentialRampToValueAtTime(28, now + 0.15);
          dg.gain.setValueAtTime(0.0001, now);
          dg.gain.linearRampToValueAtTime(isAccent ? 0.30 : 0.19, now + 0.005);
          dg.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
          drum.connect(dg);
          dg.connect(master);
          drum.start(now);
          drum.stop(now + 0.18);
          nodes.push(drum, dg);
        }
        if (stepIdx % 4 === 2) {
          // Industrial iron anvil offbeat hit
          [980, 1475, 2210].forEach((af, ai) => {
            const ao = this.ctx.createOscillator();
            const ag = this.ctx.createGain();
            ao.type = 'square';
            ao.frequency.setValueAtTime(af, now);
            ag.gain.setValueAtTime(0.0001, now);
            ag.gain.linearRampToValueAtTime(0.032 / (ai + 1), now + 0.002);
            ag.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
            ao.connect(ag);
            ag.connect(master);
            ao.start(now);
            ao.stop(now + 0.075);
            nodes.push(ao, ag);
          });
        }
        // 2. Screeching staccato horror strings + jagged muted-brass tritone braaam slam
        const stringNotes = [622.25, 659.25, 739.99, 622.25, 932.33, 880.0, 659.25, 622.25];
        const sf = stringNotes[stepIdx % stringNotes.length];
        const strOsc = this.ctx.createOscillator();
        const bp = this.ctx.createBiquadFilter();
        const sg = this.ctx.createGain();
        strOsc.type = 'sawtooth';
        strOsc.frequency.setValueAtTime(sf, now);
        strOsc.frequency.linearRampToValueAtTime(sf * (stepIdx % 4 === 3 ? 1.055 : 0.985), now + 0.12);
        bp.type = 'bandpass';
        bp.frequency.value = 1950;
        bp.Q.value = 1.9;
        sg.gain.setValueAtTime(0.0001, now);
        sg.gain.linearRampToValueAtTime(0.078, now + 0.010);
        sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
        strOsc.connect(bp);
        bp.connect(sg);
        sg.connect(master);
        strOsc.start(now);
        strOsc.stop(now + 0.15);
        nodes.push(strOsc, bp, sg);

        if (stepIdx % 4 === 0) {
          const slamNotes = [58.27, 82.41, 116.54]; // jagged tritone muted-brass slam (Bb1-E2-Bb2)
          const bLP = this.ctx.createBiquadFilter();
          bLP.type = 'lowpass';
          bLP.frequency.setValueAtTime(520, now);
          bLP.frequency.exponentialRampToValueAtTime(160, now + 0.28);
          bLP.connect(master);
          nodes.push(bLP);
          for (let k = 0; k < slamNotes.length; k++) {
            const po = this.ctx.createOscillator();
            const pg = this.ctx.createGain();
            po.type = k === 0 ? 'sawtooth' : 'triangle';
            po.frequency.setValueAtTime(slamNotes[k], now);
            pg.gain.setValueAtTime(0.0001, now);
            pg.gain.linearRampToValueAtTime(0.085, now + 0.006);
            pg.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
            po.connect(pg);
            pg.connect(bLP);
            po.start(now);
            po.stop(now + 0.30);
            nodes.push(po, pg);
          }
        }
        voice.timerId = setTimeout(() => {
          const idx = this._stage2Voices.indexOf(voice);
          if (idx !== -1) this._stage2Voices.splice(idx, 1);
          for (let j = 0; j < nodes.length; j++) {
            try { nodes[j].disconnect(); } catch (_) {}
          }
        }, 360);
      } catch (_) {}
    }

    updateStage2HorrorAudio(dt, killerState, bpm, adrenaline, storyStage) {
      const st = String(killerState || 'PATROL');
      const isThreat = (storyStage === 2) || st === 'STALK' || st === 'SEARCH' || st === 'INVESTIGATE' || st === 'CHASE' || st === 'CLEAVER_LUNGE' || st === 'LUNGE' || st === 'DOOR_BASH';
      if (!isThreat || st === 'BANISHED' || st === 'PATROL' || st === 'STUN') {
        if (this._stage2Active || this.chaseAudioActive) {
          this.stopStage2HorrorAudio();
        }
        return;
      }
      const isChase = (st === 'CHASE' || st === 'CLEAVER_LUNGE' || st === 'LUNGE' || st === 'DOOR_BASH');
      this.chaseAudioActive = isChase;
      this.heartbeatBpm = clamp(Math.round(bpm || (isChase ? 162 : 108)), 65, 168);

      if (!this.ctx || this.ctx.state !== 'running') return;
      this._ensureStage2Master();
      if (this._stage2Master) {
        this._stage2Master.gain.setTargetAtTime(clamp(this.volume, 0.2, 1.2) * (isChase ? 0.98 : 0.68), this.ctx.currentTime, 0.05);
      }

      const beatPeriod = 60.0 / this.heartbeatBpm;
      this._stage2BeatAccum += dt;
      if (this._stage2BeatAccum >= beatPeriod) {
        this._stage2BeatAccum = 0;
        this._triggerHeartbeatPulse(adrenaline);
      }

      if (isChase) {
        const chaseStepPeriod = 60.0 / 162.0 / 2.0; // 162 BPM industrial eighth-note drive
        this._stage2ChaseAccum += dt;
        if (this._stage2ChaseAccum >= chaseStepPeriod) {
          this._stage2ChaseAccum -= chaseStepPeriod;
          this._triggerChaseStep(this._stage2ChaseStep++);
        }
      } else {
        this._stage2ChaseAccum = 0;
      }
    }

    // 3D HRTF Spatialized Killer Audio: Stomps, Cleaver Drag Screech, Raspy Mask Breath, Door Bash, Spot Stinger & Injury Tinnitus
    _connectKillerSpatial(node, worldPos) {
      if (!this.ctx || !node) return;
      if (this.killerPanner) {
        if (worldPos && worldPos.length >= 3) {
          this._setPannerPos(this.killerPanner, worldPos[0], worldPos[1], worldPos[2], true);
        }
        node.connect(this.killerPanner);
        if (this.reverbBus) node.connect(this.reverbBus);
      } else {
        this._connectSfx(node, worldPos);
      }
    }

    playKillerStomp(worldPos, speedOrRunning, isRunningOpt) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const isRunning = (isRunningOpt !== undefined) ? !!isRunningOpt : (typeof speedOrRunning === 'number' ? speedOrRunning > 4.8 : !!speedOrRunning);
      const lvl = (isRunning ? 0.26 : 0.16) * clamp(this.volume, 0.2, 1.2);
      const stompClips = this.foleyBuffers.footsteps.killer_stomp;
      if (stompClips && stompClips.length > 0) {
        try {
          const len = stompClips.length;
          const lastIdx = this._foleyLastIndices.killer_stomp;
          const idx = (len > 1 && lastIdx >= 0)
            ? (lastIdx + 1 + Math.floor(Math.random() * (len - 1))) % len
            : Math.floor(Math.random() * len);
          this._foleyLastIndices.killer_stomp = idx;
          this._foleyLastPlaybackMode = 'buffer';
          this._foleyLastSurface = 'killer_stomp';
          this._foleyLastSliceIndex = idx;

          const src = this.ctx.createBufferSource();
          src.buffer = stompClips[idx];
          src.playbackRate.value = (isRunning ? 1.03 : 0.90) * (0.94 + Math.random() * 0.10);
          const g = this.ctx.createGain();
          g.gain.value = (isRunning ? 0.42 : 0.28) * clamp(this.volume, 0.2, 1.2) * (0.90 + Math.random() * 0.18);
          src.connect(g);
          this._connectKillerSpatial(g, worldPos);
          src.onended = () => { try { src.disconnect(); g.disconnect(); } catch (_) {} };
          src.start(now);
          return;
        } catch (_) {}
      }
      this._foleyLastPlaybackMode = 'fallback';
      this._foleyLastSurface = 'killer_stomp';
      this._foleyLastSliceIndex = -1;
      try {
        // Fallback: Heavy sub-bass boot thump
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(isRunning ? 92 : 76, now);
        osc.frequency.exponentialRampToValueAtTime(24, now + 0.14);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(lvl, now + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
        osc.connect(g);
        this._connectKillerSpatial(g, worldPos);
        osc.onended = () => { try { osc.disconnect(); g.disconnect(); } catch (_) {} };
        osc.start(now);
        osc.stop(now + 0.18);

        // Wet cobble gravel + puddle splash
        this._buildNoiseBuffer();
        if (this._noiseBuf) {
          const ns = this.ctx.createBufferSource();
          ns.buffer = this._noiseBuf;
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = isRunning ? 1450 : 950;
          bp.Q.value = 1.1;
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.0001, now);
          ng.gain.linearRampToValueAtTime(lvl * 0.52, now + 0.006);
          ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
          ns.connect(bp);
          bp.connect(ng);
          this._connectKillerSpatial(ng, worldPos);
          ns.onended = () => { try { ns.disconnect(); bp.disconnect(); ng.disconnect(); } catch (_) {} };
          ns.start(now, Math.random() * 0.08, 0.13);
        }
      } catch (_) {}
    }

    playCleaverScrape(worldPos, intensity) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const mag = clamp(intensity !== undefined ? intensity : 0.85, 0.25, 1.4);
      const dur = 0.42 + mag * 0.26;
      try {
        const outG = this.ctx.createGain();
        outG.gain.setValueAtTime(0.0001, now);
        outG.gain.linearRampToValueAtTime(0.085 * mag * clamp(this.volume, 0.2, 1.2), now + 0.045);
        outG.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2450, now);
        bp.frequency.linearRampToValueAtTime(3650, now + dur);
        bp.Q.value = 6.5;
        bp.connect(outG);
        this._connectKillerSpatial(outG, worldPos);

        const freqs = [2190, 2940, 4120];
        const mod = this.ctx.createOscillator();
        const modG = this.ctx.createGain();
        mod.type = 'sawtooth';
        mod.frequency.value = 54;
        modG.gain.value = 135;
        mod.connect(modG);
        mod.start(now);
        mod.stop(now + dur + 0.04);

        for (let i = 0; i < freqs.length; i++) {
          const osc = this.ctx.createOscillator();
          const og = this.ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freqs[i], now);
          osc.frequency.exponentialRampToValueAtTime(freqs[i] * (1.16 + i * 0.06), now + dur);
          modG.connect(osc.frequency);
          og.gain.value = 0.45 / (i + 1);
          osc.connect(og);
          og.connect(bp);
          osc.onended = () => {
            try { osc.disconnect(); og.disconnect(); if (i === 0) { mod.disconnect(); modG.disconnect(); bp.disconnect(); outG.disconnect(); } } catch (_) {}
          };
          osc.start(now);
          osc.stop(now + dur + 0.03);
        }
      } catch (_) {}
    }

    _triggerKillerBreath(worldPos, isChase) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      try {
        this._buildNoiseBuffer();
        if (!this._noiseBuf) return;
        const dur = isChase ? 0.28 : 0.46;
        const ns = this.ctx.createBufferSource();
        ns.buffer = this._noiseBuf;
        ns.loop = true;
        const f1 = this.ctx.createBiquadFilter();
        f1.type = 'bandpass';
        f1.frequency.setValueAtTime(isChase ? 680 : 490, now);
        f1.frequency.linearRampToValueAtTime(isChase ? 1120 : 620, now + dur * 0.5);
        f1.frequency.linearRampToValueAtTime(420, now + dur);
        f1.Q.value = 3.8;
        const g = this.ctx.createGain();
        const amp = (isChase ? 0.14 : 0.09) * clamp(this.volume, 0.2, 1.2);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(amp, now + dur * 0.32);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        ns.connect(f1);
        f1.connect(g);
        this._connectKillerSpatial(g, worldPos);
        ns.onended = () => { try { ns.disconnect(); f1.disconnect(); g.disconnect(); } catch (_) {} };
        ns.start(now);
        ns.stop(now + dur + 0.03);
      } catch (_) {}
    }

    _playAdditiveFoley(bankKey, opts) {
      if (!this.ctx || this.ctx.state !== 'running') return false;
      if (this.volume <= 0.001) return false;
      const clips = this.foleyBuffers[bankKey];
      if (!Array.isArray(clips) || clips.length === 0) return false;
      const o = opts || {};
      try {
        const len = clips.length;
        const lastIdx = typeof this._foleyLastIndices[bankKey] === 'number' ? this._foleyLastIndices[bankKey] : -1;
        const idx = (len > 1 && lastIdx >= 0)
          ? (lastIdx + 1 + Math.floor(Math.random() * (len - 1))) % len
          : Math.floor(Math.random() * len);
        this._foleyLastIndices[bankKey] = idx;
        this._foleyLastPlaybackMode = 'buffer';
        this._foleyLastSurface = bankKey;
        this._foleyLastSliceIndex = idx;

        const src = this.ctx.createBufferSource();
        src.buffer = clips[idx];
        const rateBase = typeof o.rate === 'number' ? o.rate : 1.0;
        const rateJitter = typeof o.jitter === 'number' ? o.jitter : 0.06;
        src.playbackRate.value = rateBase * (1.0 - rateJitter * 0.5 + Math.random() * rateJitter);
        const g = this.ctx.createGain();
        const baseGain = typeof o.gain === 'number' ? o.gain : 0.25;
        g.gain.value = clamp(baseGain * clamp(this.volume, 0.0, 1.2), 0.0, 1.2);
        src.connect(g);
        if (o.killerSpatial) {
          this._connectKillerSpatial(g, o.worldPos);
        } else if (o.worldPos) {
          this._connectSfx(g, o.worldPos);
        } else {
          g.connect(this.sfxBus || this.ctx.destination);
        }
        src.onended = () => { try { src.disconnect(); g.disconnect(); } catch (_) {} };
        const maxDur = typeof o.maxDur === 'number' && o.maxDur > 0 ? o.maxDur : undefined;
        if (maxDur) src.start(this.ctx.currentTime, 0, maxDur);
        else src.start(this.ctx.currentTime);
        return true;
      } catch (_) {
        return false;
      }
    }

    playExertionBreath(worldPos, staminaVal, isExhausted) {
      if (!this.ctx || this.ctx.state !== 'running' || this.volume <= 0.001) return false;
      const now = this.ctx.currentTime;
      if (now - (this._lastExertionBreathAt || -10.0) < 0.55) return false;
      this._lastExertionBreathAt = now;
      const stNorm = clamp(((typeof staminaVal === 'number' && Number.isFinite(staminaVal)) ? staminaVal : 25.0) / 38.0, 0.0, 1.0);
      const vol = clamp(this.volume, 0.0, 1.2);
      const gain = (isExhausted ? 0.17 : lerp(0.14, 0.075, stNorm)) * vol;
      if (this._playAdditiveFoley('exertion_breath', {
        gain: isExhausted ? 0.20 : lerp(0.16, 0.09, stNorm),
        rate: isExhausted ? 0.92 : 1.04,
        maxDur: 0.52
      })) {
        return true;
      }
      try {
        this._buildNoiseBuffer();
        if (!this._noiseBuf) return false;
        const dest = this.sfxBus || this.ctx.destination;
        const dur = isExhausted ? 0.36 : 0.24;
        const ns = this.ctx.createBufferSource();
        ns.buffer = this._noiseBuf;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(isExhausted ? 620 : 820, now);
        bp.frequency.exponentialRampToValueAtTime(isExhausted ? 380 : 540, now + dur);
        bp.Q.value = 2.6;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(gain, now + dur * 0.28);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        ns.connect(bp);
        bp.connect(g);
        g.connect(dest);
        ns.onended = () => { try { ns.disconnect(); bp.disconnect(); g.disconnect(); } catch (_) {} };
        ns.start(now, Math.random() * 0.04, dur + 0.02);
        return true;
      } catch (_) {
        return false;
      }
    }

    playExertionGasp(worldPos) {
      if (!this.ctx || this.ctx.state !== 'running' || this.volume <= 0.001) return false;
      const now = this.ctx.currentTime;
      this._lastExertionBreathAt = now;
      if (this._playAdditiveFoley('exertion_gasp', { gain: 0.24, rate: 0.98, maxDur: 0.72 })) {
        return true;
      }
      try {
        const dest = this.sfxBus || this.ctx.destination;
        const vol = clamp(this.volume, 0.0, 1.2);
        this._buildNoiseBuffer();
        if (!this._noiseBuf) return false;
        [0.0, 0.16].forEach((off, idx) => {
          const t0 = now + off;
          const dur = idx === 0 ? 0.14 : 0.26;
          const ns = this.ctx.createBufferSource();
          ns.buffer = this._noiseBuf;
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(idx === 0 ? 640 : 1120, t0);
          bp.frequency.exponentialRampToValueAtTime(idx === 0 ? 1380 : 420, t0 + dur);
          bp.Q.value = 3.0;
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.0001, t0);
          ng.gain.linearRampToValueAtTime((idx === 0 ? 0.20 : 0.15) * vol, t0 + 0.03);
          ng.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
          ns.connect(bp); bp.connect(ng); ng.connect(dest);
          ns.onended = () => { try { ns.disconnect(); bp.disconnect(); ng.disconnect(); } catch (_) {} };
          ns.start(t0, Math.random() * 0.05, dur + 0.02);
        });
        return true;
      } catch (_) {
        return false;
      }
    }

    playBladeDraw(worldPos) {
      if (!this.ctx || this.ctx.state !== 'running' || this.volume <= 0.001) return false;
      const now = this.ctx.currentTime;
      if (now - (this._lastBladeDrawAt || -10.0) < 0.35) return false;
      this._lastBladeDrawAt = now;
      if (this._playAdditiveFoley('blade_draw', { gain: 0.24, rate: 1.0, worldPos, killerSpatial: !!worldPos })) {
        return true;
      }
      try {
        const vol = clamp(this.volume, 0.0, 1.2);
        this._buildNoiseBuffer();
        if (this._noiseBuf) {
          const ns = this.ctx.createBufferSource();
          ns.buffer = this._noiseBuf;
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(2100, now);
          bp.frequency.exponentialRampToValueAtTime(5200, now + 0.22);
          bp.Q.value = 4.5;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.11 * vol, now + 0.03);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
          ns.connect(bp); bp.connect(g);
          if (worldPos) this._connectKillerSpatial(g, worldPos);
          else g.connect(this.sfxBus || this.ctx.destination);
          ns.onended = () => { try { ns.disconnect(); bp.disconnect(); g.disconnect(); } catch (_) {} };
          ns.start(now, 0, 0.28);
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    playCloakRustle(worldPos, intensity) {
      if (!this.ctx || this.ctx.state !== 'running' || this.volume <= 0.001) return false;
      const now = this.ctx.currentTime;
      if (now - (this._lastCloakRustleAt || -10.0) < 0.42) return false;
      this._lastCloakRustleAt = now;
      const mag = clamp(intensity !== undefined ? intensity : 0.85, 0.25, 1.3);
      if (this._playAdditiveFoley('cloak_rustle', { gain: 0.16 * mag, rate: 1.0, worldPos })) {
        return true;
      }
      try {
        const vol = clamp(this.volume, 0.0, 1.2);
        this._buildNoiseBuffer();
        if (!this._noiseBuf) return false;
        const ns = this.ctx.createBufferSource();
        ns.buffer = this._noiseBuf;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(880, now);
        bp.frequency.exponentialRampToValueAtTime(460, now + 0.18);
        bp.Q.value = 1.4;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.085 * mag * vol, now + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.20);
        ns.connect(bp); bp.connect(g);
        this._connectSfx(g, worldPos);
        ns.onended = () => { try { ns.disconnect(); bp.disconnect(); g.disconnect(); } catch (_) {} };
        ns.start(now, Math.random() * 0.06, 0.22);
        return true;
      } catch (_) {
        return false;
      }
    }

    playDoorBash(worldPos, isBreakOpen) {
      return this.playKillerDoorBash(worldPos, isBreakOpen);
    }

    playRavenCaw(worldPos) {
      if (!this.ctx || this.ctx.state !== 'running' || this.volume <= 0.001) return false;
      if (this._playAdditiveFoley('raven_caw', { gain: 0.22, rate: 0.98, worldPos })) {
        return true;
      }
      return this.playRavenCry(worldPos);
    }

    playKillerDoorBash(worldPos, isBreakOpen) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const vol = clamp(this.volume, 0.2, 1.2);
      this._playAdditiveFoley('door_bash', {
        gain: isBreakOpen ? 0.38 : 0.28,
        rate: isBreakOpen ? 0.94 : 1.0,
        worldPos,
        killerSpatial: true
      });
      try {
        // Massive oak door slam thud
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(isBreakOpen ? 118 : 96, now);
        osc.frequency.exponentialRampToValueAtTime(22, now + 0.24);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime((isBreakOpen ? 0.42 : 0.32) * vol, now + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
        osc.connect(g);
        this._connectKillerSpatial(g, worldPos);
        osc.onended = () => { try { osc.disconnect(); g.disconnect(); } catch (_) {} };
        osc.start(now);
        osc.stop(now + 0.30);

        // Cracking wood-splinter bursts
        this._buildNoiseBuffer();
        if (this._noiseBuf) {
          const cracks = isBreakOpen ? [0.0, 0.032, 0.075, 0.13] : [0.0, 0.038];
          for (let ci = 0; ci < cracks.length; ci++) {
            const t0 = now + cracks[ci];
            const ns = this.ctx.createBufferSource();
            ns.buffer = this._noiseBuf;
            const bp = this.ctx.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.value = 1650 + ci * 580;
            bp.Q.value = 2.4;
            const ng = this.ctx.createGain();
            ng.gain.setValueAtTime(0.0001, t0);
            ng.gain.linearRampToValueAtTime((isBreakOpen ? 0.28 : 0.20) * vol / (1 + ci * 0.25), t0 + 0.003);
            ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.085);
            ns.connect(bp);
            bp.connect(ng);
            this._connectKillerSpatial(ng, worldPos);
            ns.onended = () => { try { ns.disconnect(); bp.disconnect(); ng.disconnect(); } catch (_) {} };
            ns.start(t0, Math.random() * 0.08, 0.095);
          }
        }
      } catch (_) {}
    }

    playKillerSpotStinger(worldPos) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const vol = clamp(this.volume, 0.2, 1.2);
      try {
        const master = this.ctx.createGain();
        master.gain.value = 0.85 * vol;
        master.connect(this.ctx.destination);
        // Piercing microtonal bowed-metal / waterphone shriek cluster
        const shrieks = [
          [740, 1340, 0.58, 0.095],
          [785, 1415, 0.62, 0.085],
          [1560, 2680, 0.48, 0.060]
        ];
        shrieks.forEach(([f0, f1, dur, amp]) => {
          const o = this.ctx.createOscillator();
          const bp = this.ctx.createBiquadFilter();
          const g = this.ctx.createGain();
          o.type = 'sawtooth';
          o.frequency.setValueAtTime(f0, now);
          o.frequency.exponentialRampToValueAtTime(f1, now + dur * 0.55);
          o.frequency.exponentialRampToValueAtTime(f1 * 0.84, now + dur);
          bp.type = 'bandpass';
          bp.frequency.value = f1 * 0.85;
          bp.Q.value = 3.2;
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(amp, now + 0.018);
          g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
          o.connect(bp);
          bp.connect(g);
          g.connect(master);
          o.onended = () => { try { o.disconnect(); bp.disconnect(); g.disconnect(); } catch (_) {} };
          o.start(now);
          o.stop(now + dur + 0.04);
        });
        // Deep brass tritone braaam impact
        [55.0, 58.27].forEach((bf) => {
          const bo = this.ctx.createOscillator();
          const lp = this.ctx.createBiquadFilter();
          const bg = this.ctx.createGain();
          bo.type = 'sawtooth';
          bo.frequency.setValueAtTime(bf, now);
          bo.frequency.exponentialRampToValueAtTime(bf * 0.82, now + 0.72);
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(420, now);
          lp.frequency.exponentialRampToValueAtTime(110, now + 0.72);
          bg.gain.setValueAtTime(0.0001, now);
          bg.gain.linearRampToValueAtTime(0.24, now + 0.012);
          bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);
          bo.connect(lp);
          lp.connect(bg);
          bg.connect(master);
          bo.onended = () => { try { bo.disconnect(); lp.disconnect(); bg.disconnect(); } catch (_) {} };
          bo.start(now);
          bo.stop(now + 0.78);
        });
        if (worldPos) {
          this.playBladeDraw(worldPos);
          this.playCleaverScrape(worldPos, 1.15);
        }
        if (this.foleyBuffers.raven_caw && this.foleyBuffers.raven_caw.length > 0) {
          this._playAdditiveFoley('raven_caw', { gain: 0.16, rate: 0.94, worldPos, killerSpatial: !!worldPos });
        }
      } catch (_) {}
    }

    playInjurySlashAndTinnitus() {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const vol = clamp(this.volume, 0.2, 1.2);
      try {
        const master = this.ctx.createGain();
        master.gain.value = vol;
        master.connect(this.ctx.destination);
        // 1. Brutal blade slash & visceral gut impact
        const sub = this.ctx.createOscillator();
        const sg = this.ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(110, now);
        sub.frequency.exponentialRampToValueAtTime(24, now + 0.24);
        sg.gain.setValueAtTime(0.0001, now);
        sg.gain.linearRampToValueAtTime(0.42, now + 0.005);
        sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
        sub.connect(sg);
        sg.connect(master);
        sub.onended = () => { try { sub.disconnect(); sg.disconnect(); } catch (_) {} };
        sub.start(now);
        sub.stop(now + 0.30);

        this._buildNoiseBuffer();
        if (this._noiseBuf) {
          const sl = this.ctx.createBufferSource();
          sl.buffer = this._noiseBuf;
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(3800, now);
          bp.frequency.exponentialRampToValueAtTime(520, now + 0.16);
          bp.Q.value = 1.6;
          const slg = this.ctx.createGain();
          slg.gain.setValueAtTime(0.0001, now);
          slg.gain.linearRampToValueAtTime(0.32, now + 0.006);
          slg.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
          sl.connect(bp);
          bp.connect(slg);
          slg.connect(master);
          sl.onended = () => { try { sl.disconnect(); bp.disconnect(); slg.disconnect(); } catch (_) {} };
          sl.start(now, 0, 0.20);
        }

        // 2. High-pitched inner-ear ringing tinnitus (4180 Hz + faint 6240 Hz overtone fading over 4.2s)
        [[4180, 0.042, 4.2], [6240, 0.014, 3.1]].forEach(([freq, amp, dur]) => {
          const to = this.ctx.createOscillator();
          const tg = this.ctx.createGain();
          to.type = 'sine';
          to.frequency.setValueAtTime(freq, now);
          tg.gain.setValueAtTime(0.0001, now);
          tg.gain.linearRampToValueAtTime(amp, now + 0.08);
          tg.gain.exponentialRampToValueAtTime(0.0001, now + dur);
          to.connect(tg);
          tg.connect(master);
          to.onended = () => { try { to.disconnect(); tg.disconnect(); } catch (_) {} };
          to.start(now);
          to.stop(now + dur + 0.05);
        });
      } catch (_) {}
    }

    _ensureDreadAmbienceNodes() {
      if (!this.ctx || this.ctx.state !== 'running') return;
      if (this._whisperGain && this._gutterGain) return;
      this._buildNoiseBuffer();
      if (!this._noiseBuf) return;
      try {
        const dest = this.sfxBus || this.ctx.destination;
        // Whisper bed: dual moving-bandpass vocal formant noise (soft eerie whispers at high dread)
        const wSrc = this.ctx.createBufferSource();
        wSrc.buffer = this._noiseBuf;
        wSrc.loop = true;
        const wBp = this.ctx.createBiquadFilter();
        wBp.type = 'bandpass';
        wBp.frequency.value = 1480;
        wBp.Q.value = 4.2;
        const wLfo = this.ctx.createOscillator();
        const wLfoG = this.ctx.createGain();
        wLfo.type = 'sine';
        wLfo.frequency.value = 0.42;
        wLfoG.gain.value = 380;
        wLfo.connect(wLfoG);
        wLfoG.connect(wBp.frequency);
        const wGain = this.ctx.createGain();
        wGain.gain.value = 0.0001;
        wSrc.connect(wBp);
        wBp.connect(wGain);
        wGain.connect(dest);
        wSrc.start();
        wLfo.start();
        this._whisperGain = wGain;

        // Guttering flame hiss: high-pass sizzle while lantern recovers after flare
        const gSrc = this.ctx.createBufferSource();
        gSrc.buffer = this._noiseBuf;
        gSrc.loop = true;
        const gHp = this.ctx.createBiquadFilter();
        gHp.type = 'bandpass';
        gHp.frequency.value = 3400;
        gHp.Q.value = 1.6;
        const gGain = this.ctx.createGain();
        gGain.gain.value = 0.0001;
        gSrc.connect(gHp);
        gHp.connect(gGain);
        gGain.connect(dest);
        gSrc.start();
        this._gutterGain = gGain;
      } catch (_) {}
    }

    updateDreadLanternAudio(dt, heartbeat01, whisper01, gutter01) {
      const hb = clamp(heartbeat01 || 0, 0, 1);
      const wh = clamp(whisper01 || 0, 0, 1);
      const gu = clamp(gutter01 || 0, 0, 1);
      this._dreadPulseEnv = Math.max(0.0, (this._dreadPulseEnv || 0.0) - dt * 2.8);
      if (hb > 0.04) {
        const bpm = 64 + hb * 74;
        const period = 60.0 / bpm;
        this._dreadBeatAccum = (this._dreadBeatAccum || 0.0) + dt;
        if (this._dreadBeatAccum >= period) {
          this._dreadBeatAccum -= period;
          this._dreadPulseEnv = clamp(0.35 + hb * 0.65, 0, 1);
          if (this.ctx && this.ctx.state === 'running' && !this.chaseAudioActive) {
            this._triggerHeartbeatPulse(hb * 0.85);
          }
        }
      } else {
        this._dreadBeatAccum = 0.0;
      }
      if (this.ctx && this.ctx.state === 'running') {
        if (wh > 0.01 || gu > 0.01) this._ensureDreadAmbienceNodes();
        const now = this.ctx.currentTime;
        const vol = clamp(this.volume, 0.2, 1.2);
        if (this._whisperGain) {
          this._whisperGain.gain.setTargetAtTime(wh > 0.01 ? (0.0001 + wh * 0.068 * vol) : 0.0001, now, 0.14);
        }
        if (this._gutterGain) {
          this._gutterGain.gain.setTargetAtTime(gu > 0.01 ? (0.0001 + gu * 0.052 * vol) : 0.0001, now, 0.08);
        }
      }
      return this._dreadPulseEnv;
    }

    playLanternFlare(worldPos) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const vol = clamp(this.volume, 0.2, 1.2);
      try {
        this._buildNoiseBuffer();
        if (this._noiseBuf) {
          const ns = this.ctx.createBufferSource();
          ns.buffer = this._noiseBuf;
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(3200, now);
          bp.frequency.exponentialRampToValueAtTime(420, now + 0.42);
          bp.Q.value = 1.1;
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.0001, now);
          ng.gain.linearRampToValueAtTime(0.24 * vol, now + 0.018);
          ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
          ns.connect(bp); bp.connect(ng);
          this._connectSfx(ng, worldPos);
          ns.onended = () => { try { ns.disconnect(); bp.disconnect(); ng.disconnect(); } catch (_) {} };
          ns.start(now); ns.stop(now + 0.50);
        }
        [1840, 2760, 4120].forEach((f, idx) => {
          const o = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          o.type = 'sine';
          o.frequency.setValueAtTime(f, now);
          o.frequency.exponentialRampToValueAtTime(f * 0.94, now + 0.55);
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime((0.085 * vol) / (idx + 1), now + 0.008);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
          o.connect(g);
          this._connectSfx(g, worldPos);
          o.onended = () => { try { o.disconnect(); g.disconnect(); } catch (_) {} };
          o.start(now); o.stop(now + 0.58);
        });
      } catch (_) {}
    }

    playStumbleScuff(worldPos) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const vol = clamp(this.volume, 0.2, 1.2);
      try {
        this._buildNoiseBuffer();
        if (this._noiseBuf) {
          const ns = this.ctx.createBufferSource();
          ns.buffer = this._noiseBuf;
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(1150, now);
          bp.frequency.exponentialRampToValueAtTime(340, now + 0.22);
          bp.Q.value = 1.3;
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.0001, now);
          ng.gain.linearRampToValueAtTime(0.20 * vol, now + 0.015);
          ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
          ns.connect(bp); bp.connect(ng);
          this._connectSfx(ng, worldPos);
          ns.onended = () => { try { ns.disconnect(); bp.disconnect(); ng.disconnect(); } catch (_) {} };
          ns.start(now); ns.stop(now + 0.26);
        }
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(148, now + 0.04);
        o.frequency.exponentialRampToValueAtTime(78, now + 0.21);
        g.gain.setValueAtTime(0.0001, now + 0.04);
        g.gain.linearRampToValueAtTime(0.11 * vol, now + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.23);
        o.connect(g);
        this._connectSfx(g, worldPos);
        o.onended = () => { try { o.disconnect(); g.disconnect(); } catch (_) {} };
        o.start(now + 0.04); o.stop(now + 0.25);
      } catch (_) {}
    }

    playPanicGasp() {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const vol = clamp(this.volume, 0.2, 1.2);
      try {
        const dest = this.sfxBus || this.ctx.destination;
        this._buildNoiseBuffer();
        if (this._noiseBuf) {
          const ns = this.ctx.createBufferSource();
          ns.buffer = this._noiseBuf;
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(780, now);
          bp.frequency.exponentialRampToValueAtTime(2150, now + 0.24);
          bp.Q.value = 3.2;
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.0001, now);
          ng.gain.linearRampToValueAtTime(0.24 * vol, now + 0.06);
          ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
          ns.connect(bp); bp.connect(ng); ng.connect(dest);
          ns.onended = () => { try { ns.disconnect(); bp.disconnect(); ng.disconnect(); } catch (_) {} };
          ns.start(now); ns.stop(now + 0.36);
        }
      } catch (_) {}
    }

    playOilRefill() {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const vol = clamp(this.volume, 0.2, 1.2);
      try {
        const dest = this.sfxBus || this.ctx.destination;
        [0.0, 0.13, 0.26].forEach((dt0, idx) => {
          const o = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          o.type = 'sine';
          const f0 = 320 + idx * 95;
          o.frequency.setValueAtTime(f0, now + dt0);
          o.frequency.exponentialRampToValueAtTime(f0 * 1.48, now + dt0 + 0.085);
          g.gain.setValueAtTime(0.0001, now + dt0);
          g.gain.linearRampToValueAtTime(0.095 * vol, now + dt0 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, now + dt0 + 0.105);
          o.connect(g); g.connect(dest);
          o.onended = () => { try { o.disconnect(); g.disconnect(); } catch (_) {} };
          o.start(now + dt0); o.stop(now + dt0 + 0.11);
        });
      } catch (_) {}
    }

    playLanternToggle(dimming) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const vol = clamp(this.volume, 0.2, 1.2);
      try {
        const dest = this.sfxBus || this.ctx.destination;
        // 1. Mechanical brass shutter clack / latch snap
        const clackFreqs = dimming ? [2250, 4420] : [1920, 3180];
        clackFreqs.forEach((f, idx) => {
          const o = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          o.type = 'triangle';
          o.frequency.setValueAtTime(f, now);
          o.frequency.exponentialRampToValueAtTime(dimming ? f * 0.48 : f * 1.18, now + 0.032);
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.075 * vol / (idx + 1), now + 0.003);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);
          o.connect(g);
          g.connect(dest);
          o.onended = () => { try { o.disconnect(); g.disconnect(); } catch (_) {} };
          o.start(now);
          o.stop(now + 0.048);
        });
        // 2. Candle flame pffft blowout (dimming) OR flint match-strike + flame flare (relighting)
        this._buildNoiseBuffer();
        if (this._noiseBuf) {
          const t0 = now + 0.026;
          const ns = this.ctx.createBufferSource();
          ns.buffer = this._noiseBuf;
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          const ng = this.ctx.createGain();
          if (dimming) {
            bp.frequency.setValueAtTime(1650, t0);
            bp.frequency.exponentialRampToValueAtTime(340, t0 + 0.14);
            bp.Q.value = 1.4;
            ng.gain.setValueAtTime(0.0001, t0);
            ng.gain.linearRampToValueAtTime(0.095 * vol, t0 + 0.015);
            ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
          } else {
            bp.frequency.setValueAtTime(4600, t0);
            bp.frequency.exponentialRampToValueAtTime(520, t0 + 0.19);
            bp.Q.value = 1.9;
            ng.gain.setValueAtTime(0.0001, t0);
            ng.gain.linearRampToValueAtTime(0.088 * vol, t0 + 0.012);
            ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.21);
          }
          ns.connect(bp);
          bp.connect(ng);
          ng.connect(dest);
          ns.onended = () => { try { ns.disconnect(); bp.disconnect(); ng.disconnect(); } catch (_) {} };
          ns.start(t0, 0, 0.22);
        }
      } catch (_) {}
    }

    playKillerCleaverScrape(worldPos, speedVal) {
      return this.playCleaverScrape(worldPos, clamp((typeof speedVal === 'number' ? speedVal / 6.0 : 0.9), 0.35, 1.35));
    }

    playKillerCleaverSwing(worldPos) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const vol = clamp(this.volume, 0.2, 1.2);
      try {
        this._buildNoiseBuffer();
        if (this._noiseBuf) {
          const ns = this.ctx.createBufferSource();
          ns.buffer = this._noiseBuf;
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(1450, now);
          bp.frequency.exponentialRampToValueAtTime(280, now + 0.22);
          bp.Q.value = 1.6;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.26 * vol, now + 0.03);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
          ns.connect(bp);
          bp.connect(g);
          this._connectKillerSpatial(g, worldPos);
          ns.onended = () => { try { ns.disconnect(); bp.disconnect(); g.disconnect(); } catch (_) {} };
          ns.start(now, 0, 0.26);
        }
        this.playBladeDraw(worldPos);
        this.playCleaverScrape(worldPos, 1.25);
      } catch (_) {}
    }

    playKillerSlashHit(worldPos) {
      return this.playInjurySlashAndTinnitus(worldPos);
    }

    playBottleShatter(worldPos) {
      return this.playGlassShatter(worldPos);
    }

    playGlassShatter(worldPos) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const vol = clamp(this.volume, 0.2, 1.2);
      try {
        this._buildNoiseBuffer();
        if (this._noiseBuf) {
          const ns = this.ctx.createBufferSource();
          ns.buffer = this._noiseBuf;
          const hp = this.ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.value = 2600;
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.0001, now);
          ng.gain.linearRampToValueAtTime(0.24 * vol, now + 0.004);
          ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
          ns.connect(hp);
          hp.connect(ng);
          this._connectSfx(ng, worldPos);
          ns.onended = () => { try { ns.disconnect(); hp.disconnect(); ng.disconnect(); } catch (_) {} };
          ns.start(now, 0, 0.18);
        }
        // 7 cascading glass-shard chimes
        const shardFreqs = [3620, 4480, 5240, 6190, 7050, 5680, 8240];
        for (let i = 0; i < shardFreqs.length; i++) {
          const t0 = now + i * 0.028 + (i % 2) * 0.012;
          const o = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          o.type = 'sine';
          o.frequency.setValueAtTime(shardFreqs[i], t0);
          o.frequency.exponentialRampToValueAtTime(shardFreqs[i] * 0.94, t0 + 0.09);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime((0.055 * vol) / (1 + i * 0.22), t0 + 0.002);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);
          o.connect(g);
          this._connectSfx(g, worldPos);
          o.onended = () => { try { o.disconnect(); g.disconnect(); } catch (_) {} };
          o.start(t0);
          o.stop(t0 + 0.12);
        }
      } catch (_) {}
    }

    updateKillerSpatialAudio(dt, a1, a2, a3, a4, a5, a6) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      let kx, ky, kz, st, distToPlayer;
      if (typeof a1 === 'number') {
        // Direct signature from killer_ai.js: (dt, x, y, z, speed, state, dist, injured)
        kx = a1; ky = a2; kz = a3;
        st = String(a5 || 'PATROL');
        distToPlayer = (typeof a6 === 'number') ? a6 : 25.0;
      } else {
        st = String(a1 || 'PATROL');
        if (!a2 || a2.length < 3) return;
        kx = a2[0]; ky = a2[1]; kz = a2[2];
        distToPlayer = (typeof a3 === 'number') ? a3 : 25.0;
      }
      if (st === 'BANISHED') {
        this._killerHasLastPos = false;
        return;
      }
      if (this.killerPanner) {
        this._setPannerPos(this.killerPanner, kx, ky + 1.55, kz, false);
      }
      if (distToPlayer > 58.0) return;
      const isChasing = (st === 'CHASE' || st === 'CLEAVER_LUNGE' || st === 'LUNGE');
      const now = this.ctx.currentTime;
      // Raspy plague-mask breathing within 28m
      if (distToPlayer < 28.0 && now >= this._nextKillerBreathTime) {
        this._triggerKillerBreath([kx, ky + 1.75, kz], isChasing);
        this._nextKillerBreathTime = now + (isChasing ? 0.62 : 1.35);
      }
    }

    playRavenCry(worldPos) {
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') this.resumeNow();
      if (this.ctx.state !== 'running') return false;
      if (this._playAdditiveFoley('raven_caw', { gain: 0.22, rate: 0.98, worldPos })) {
        return true;
      }
      const now = this.ctx.currentTime;
      try {
        [0, 0.24].forEach((off, idx) => {
          const t = now + off;
          const dur = idx === 0 ? 0.22 : 0.30;
          const osc = this.ctx.createOscillator();
          const mod = this.ctx.createOscillator();
          const modG = this.ctx.createGain();
          const bp = this.ctx.createBiquadFilter();
          const g = this.ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(idx === 0 ? 390 : 345, t);
          osc.frequency.exponentialRampToValueAtTime(195, t + dur);
          mod.type = 'sine';
          mod.frequency.value = 34;
          modG.gain.value = 42;
          mod.connect(modG);
          modG.connect(osc.frequency);
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(1180, t);
          bp.frequency.exponentialRampToValueAtTime(760, t + dur);
          bp.Q.value = 2.1;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.11, t + 0.025);
          g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          osc.connect(bp);
          bp.connect(g);
          this._connectSfx(g, worldPos);
          osc.start(t);
          mod.start(t);
          osc.stop(t + dur + 0.02);
          mod.stop(t + dur + 0.02);
        });
        return true;
      } catch (_) {
        return false;
      }
    }

    playRavenMorph(entering) {
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') this.resumeNow();
      if (this.ctx.state !== 'running') return false;
      const now = this.ctx.currentTime;
      try {
        this._buildNoiseBuffer();
        if (this._noiseBuf) {
          const src = this.ctx.createBufferSource();
          src.buffer = this._noiseBuf;
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(entering ? 360 : 1200, now);
          bp.frequency.exponentialRampToValueAtTime(entering ? 1400 : 320, now + 0.28);
          bp.Q.value = 1.4;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.14, now + 0.04);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.30);
          src.connect(bp);
          bp.connect(g);
          g.connect(this.sfxBus || this.ctx.destination);
          src.start(now, 0, 0.30);
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    playKillerJumpscare() {
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') this.resumeNow();
      if (this.ctx.state !== 'running') return false;
      const now = this.ctx.currentTime;
      try {
        const master = this.ctx.createGain();
        master.gain.value = 1.0;
        master.connect(this.ctx.destination);
        [155.56, 164.81, 466.16, 493.88, 932.33].forEach((f) => {
          const o = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          o.type = 'sawtooth';
          o.frequency.setValueAtTime(f, now);
          o.frequency.exponentialRampToValueAtTime(f * 0.72, now + 0.65);
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.08, now + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.70);
          o.connect(g);
          g.connect(master);
          o.start(now);
          o.stop(now + 0.72);
        });
        return true;
      } catch (_) {
        return false;
      }
    }

    stopVoiceClip() {
      try {
        if (this._activeVoiceSrc) {
          this._activeVoiceSrc.onended = null;
          this._activeVoiceSrc.stop();
          this._activeVoiceSrc.disconnect();
        }
      } catch (_) {}
      this._activeVoiceSrc = null;
      this._voicePlaying = false;
      this._activeVoiceKey = null;
      const dot = document.getElementById('dlgVoiceDot');
      if (dot) dot.classList.add('hidden');
    }

    async playVoiceClip(voiceKey, opts) {
      if (!voiceKey) return false;
      this.ensureContext();
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') this.resumeNow();
      const assets = window.NOCTURNE_VOICE_ASSETS;
      if (!assets || typeof assets !== 'object') return false;
      let rawEntry = assets[voiceKey];
      if (!rawEntry && assets.clips && typeof assets.clips === 'object') {
        rawEntry = assets.clips[voiceKey];
      }
      if (!rawEntry) return false;
      const uri = (typeof rawEntry === 'string')
        ? rawEntry
        : (rawEntry.dataUri || rawEntry.uri || rawEntry.data || (rawEntry.b64 ? ('data:' + (rawEntry.mime || 'audio/mp4') + ';base64,' + rawEntry.b64) : null));
      if (!uri) return false;

      if (!this._voiceBufferCache) this._voiceBufferCache = Object.create(null);
      const token = (this._voiceToken = (this._voiceToken || 0) + 1);
      this.stopVoiceClip();
      try {
        let buf = this._voiceBufferCache[voiceKey];
        if (!buf) {
          buf = await this._decodeDataUriToBuffer(uri);
          if (buf) this._voiceBufferCache[voiceKey] = buf;
        }
        if (!buf || token !== this._voiceToken || !this.ctx) return false;
        if (this.ctx.state !== 'running') return false;
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        const gain = this.ctx.createGain();
        const vol = clamp((opts && typeof opts.gain === 'number' ? opts.gain : 0.92) * clamp(this.volume, 0.35, 1.25), 0.15, 1.35);
        gain.gain.value = vol;
        src.connect(gain);
        gain.connect(this.ctx.destination);
        this._activeVoiceSrc = src;
        this._voicePlaying = true;
        this._activeVoiceKey = voiceKey;
        const dot = document.getElementById('dlgVoiceDot');
        if (dot && !(opts && opts.isBark)) dot.classList.remove('hidden');
        src.onended = () => {
          try { src.disconnect(); gain.disconnect(); } catch (_) {}
          if (this._activeVoiceSrc === src) {
            this._activeVoiceSrc = null;
            this._voicePlaying = false;
            this._activeVoiceKey = null;
            if (dot) dot.classList.add('hidden');
          }
          if (opts && typeof opts.onEnded === 'function') opts.onEnded();
        };
        src.start();
        return true;
      } catch (_) {
        return false;
      }
    }

    playCompassChime() {
      this.ensureContext();
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') this.resumeNow();
      if (this.ctx.state !== 'running') return false;
      const now = this.ctx.currentTime;
      const vol = clamp(this.volume, 0.25, 1.2);
      try {
        const dest = this.sfxBus || this.ctx.destination;
        const freqs = [587.33, 880.0, 1174.66]; // D5 - A5 - D6 luminous brass compass resonance
        freqs.forEach((f, idx) => {
          const t0 = now + idx * 0.045;
          const o = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          o.type = idx === 0 ? 'triangle' : 'sine';
          o.frequency.setValueAtTime(f, t0);
          o.frequency.exponentialRampToValueAtTime(f * 0.996, t0 + 0.65);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime((0.052 - idx * 0.011) * vol, t0 + 0.014);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.68);
          o.connect(g);
          g.connect(dest);
          o.onended = () => { try { o.disconnect(); g.disconnect(); } catch (_) {} };
          o.start(t0);
          o.stop(t0 + 0.72);
        });
        return true;
      } catch (_) {
        return false;
      }
    }

    playFeedbackChime(kind) {
      this.ensureContext();
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') this.resumeNow();
      if (this.ctx.state !== 'running') return false;
      const now = this.ctx.currentTime;
      const vol = clamp(this.volume, 0.25, 1.2);
      try {
        const dest = this.sfxBus || this.ctx.destination;
        let notes;
        if (kind === 'chapter') {
          notes = [[155.56, 0.0, 1.35, 0.075, 'triangle'], [311.13, 0.06, 1.25, 0.065, 'sine'], [466.16, 0.14, 1.15, 0.052, 'sine'], [622.25, 0.24, 1.05, 0.042, 'sine']];
        } else if (kind === 'omen') {
          notes = [[146.83, 0.0, 1.2, 0.075, 'sawtooth'], [207.65, 0.12, 1.1, 0.055, 'triangle'], [293.66, 0.24, 0.9, 0.04, 'sine']];
        } else {
          // 'clue' — luminous Eb minor / Gb major Venetian celesta arpeggio
          notes = [[622.25, 0.0, 0.55, 0.058, 'sine'], [739.99, 0.075, 0.58, 0.052, 'sine'], [932.33, 0.15, 0.65, 0.048, 'triangle'], [1244.51, 0.24, 0.78, 0.036, 'sine']];
        }
        for (let i = 0; i < notes.length; i++) {
          const [freq, dt0, dur, amp, type] = notes[i];
          const t0 = now + dt0;
          const o = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          o.type = type;
          o.frequency.setValueAtTime(freq, t0);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(amp * vol, t0 + 0.018);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
          o.connect(g);
          g.connect(dest);
          o.onended = () => { try { o.disconnect(); g.disconnect(); } catch (_) {} };
          o.start(t0);
          o.stop(t0 + dur + 0.04);
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    playDoorUnlockClank() {
      this.ensureContext();
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') this.resumeNow();
      if (this.ctx.state !== 'running') return false;
      const now = this.ctx.currentTime;
      const vol = clamp(this.volume, 0.25, 1.2);
      try {
        const dest = this.sfxBus || this.ctx.destination;
        [0.0, 0.11, 0.21].forEach((dt0, idx) => {
          const t0 = now + dt0;
          const o = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          o.type = 'triangle';
          const baseF = idx === 0 ? 1120 : (idx === 1 ? 740 : 1860);
          o.frequency.setValueAtTime(baseF, t0);
          o.frequency.exponentialRampToValueAtTime(baseF * 0.55, t0 + 0.065);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(0.075 * vol, t0 + 0.004);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.075);
          o.connect(g);
          g.connect(dest);
          o.onended = () => { try { o.disconnect(); g.disconnect(); } catch (_) {} };
          o.start(t0);
          o.stop(t0 + 0.085);
        });
        return true;
      } catch (_) {
        return false;
      }
    }

    async toggle() {
      if (this.playing) this.pause();
      else {
        this.resumeNow();
        await this.play();
      }
    }

    setVolume(v) {
      this.volume = clamp(v, 0, 1.5);
      if (this.musicGain && this.ctx) {
        this.musicGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
      }
      const volScale = clamp(this.volume / 0.92, 0.0, 1.2);
      const duckFactor = (this.playing ? (0.68 - 0.22 * clamp(this.pianoEnergy, 0, 1)) : 1.0) * (this.pianoModalActive ? 0.25 : 1.0);
      this.diegeticMasterVal = volScale * duckFactor;
      if (this.diegeticMaster && this.ctx) {
        this.diegeticMaster.gain.setTargetAtTime(this.diegeticMasterVal, this.ctx.currentTime, 0.05);
      }
    }

    setRainVolumeMult(mult) {
      this.rainVolMult = clamp(Number(mult) || 0, 0.0, 2.0);
      if (this.ctx) this._applyAcousticNodes(false);
    }

    getCurrentTime() {
      if (!this.ctx) return this.pauseOffset;
      if (!this.playing) return this.pauseOffset;
      const t = this.pauseOffset + (this.ctx.currentTime - this.startCtxTime);
      return this.duration > 0 ? ((t % this.duration) + this.duration) % this.duration : t;
    }

    _connectSfx(node, worldPos) {
      const dest = this.sfxBus || this.analyser || this.ctx.destination;
      if (worldPos && Array.isArray(worldPos) && worldPos.length >= 3) {
        const p = this._createSpatialPanner(worldPos[0], worldPos[1], worldPos[2], 2.5, 55.0, 1.15);
        if (p) {
          node.connect(p);
          p.connect(dest);
          return;
        }
      }
      node.connect(dest);
    }

    // Surface-aware AudioBuffer footsteps ('wet_cobble', 'dry_cobble', 'wood', 'marble') with procedural fallback on decode failure
    playFootstep(surfaceType, speedNorm, isSprint, isStealth) {
      let bank = surfaceType;
      let useEarthLP = false;
      if (bank === 'dry_oak') bank = 'wood';
      else if (bank === 'bridge_stone') bank = (this.rainDensity < 0.12) ? 'dry_cobble' : 'wet_cobble';
      else if (bank === 'earth') { bank = 'dry_cobble'; useEarthLP = true; }
      if (!this.foleyBuffers.footsteps[bank]) bank = 'wet_cobble';

      this.lastFootstepSurface = bank;
      this._foleyLastSurface = bank;
      if (!this.ctx || this.ctx.state !== 'running') return;

      const now = this.ctx.currentTime;
      const spd = clamp(speedNorm !== undefined ? speedNorm : 0.65, 0.25, 1.35);
      const sprintBoost = isSprint ? 1.25 : 1.0;
      const stealthAtten = isStealth ? 0.28 : 1.0;
      this._footstepSide = -this._footstepSide;

      const clips = this.foleyBuffers.footsteps[bank];
      if (clips && clips.length > 0) {
        try {
          const len = clips.length;
          const lastIdx = this._foleyLastIndices[bank];
          const idx = (len > 1 && lastIdx >= 0)
            ? (lastIdx + 1 + Math.floor(Math.random() * (len - 1))) % len
            : Math.floor(Math.random() * len);
          this._foleyLastIndices[bank] = idx;
          this._foleyLastPlaybackMode = 'buffer';
          this._foleyLastSliceIndex = idx;

          const dest = this.sfxBus || this.analyser || this.ctx.destination;
          const cleanupNodes = [];
          let outNode = dest;
          if (typeof this.ctx.createStereoPanner === 'function') {
            const pan = this.ctx.createStereoPanner();
            pan.pan.value = this._footstepSide * 0.14;
            pan.connect(dest);
            cleanupNodes.push(pan);
            outNode = pan;
          }
          if (isStealth || useEarthLP) {
            const lp = this.ctx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.value = isStealth ? 1150 : 1400;
            lp.connect(outNode);
            cleanupNodes.push(lp);
            outNode = lp;
          }

          const src = this.ctx.createBufferSource();
          src.buffer = clips[idx];
          src.playbackRate.value = (isSprint ? 1.04 : 0.96) * (0.93 + Math.random() * 0.14);

          const gainNode = this.ctx.createGain();
          const gainVar = 0.88 + Math.random() * 0.24;
          const baseLvl = (bank === 'marble' ? 0.23 : 0.26) * spd * sprintBoost * stealthAtten * gainVar * clamp(this.volume, 0.2, 1.2);
          gainNode.gain.value = baseLvl;

          src.connect(gainNode);
          gainNode.connect(outNode);
          cleanupNodes.push(src, gainNode);
          src.onended = () => {
            for (let i = 0; i < cleanupNodes.length; i++) {
              try { cleanupNodes[i].disconnect(); } catch (_) {}
            }
          };
          src.start(now);
          return;
        } catch (_) {}
      }

      const fallbackKey = FOOTSTEP_SURFACES[surfaceType] ? surfaceType : (FOOTSTEP_SURFACES[bank] ? bank : 'wet_cobble');
      const cfg = FOOTSTEP_SURFACES[fallbackKey];
      this._foleyLastPlaybackMode = 'fallback';
      this._foleyLastSliceIndex = -1;
      const surf = fallbackKey;
      const pitchJitter = 0.94 + Math.random() * 0.12;

      try {
        this._buildNoiseBuffer();
        const dest = this.sfxBus || this.analyser || this.ctx.destination;
        let outNode = dest;
        if (typeof this.ctx.createStereoPanner === 'function') {
          const pan = this.ctx.createStereoPanner();
          pan.pan.value = this._footstepSide * 0.14;
          pan.connect(dest);
          outNode = pan;
        }
        if (isStealth) {
          const muffleLP = this.ctx.createBiquadFilter();
          muffleLP.type = 'lowpass';
          muffleLP.frequency.value = 1150;
          muffleLP.connect(outNode);
          outNode = muffleLP;
        }

        // 1. Heel-body impact resonance
        const bodyOsc = this.ctx.createOscillator();
        const bodyGain = this.ctx.createGain();
        bodyOsc.type = surf === 'dry_oak' ? 'triangle' : 'sine';
        bodyOsc.frequency.setValueAtTime(cfg.freq * (isStealth ? 0.88 : 1.25) * pitchJitter, now);
        bodyOsc.frequency.exponentialRampToValueAtTime(Math.max(48, cfg.freq * 0.42), now + cfg.decay);
        bodyGain.gain.setValueAtTime(0.0001, now);
        bodyGain.gain.linearRampToValueAtTime(cfg.gain * spd * sprintBoost * stealthAtten, now + 0.006);
        bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + cfg.decay + 0.02);
        bodyOsc.connect(bodyGain);
        bodyGain.connect(outNode);
        bodyOsc.start(now);
        bodyOsc.stop(now + cfg.decay + 0.03);

        // 2. Surface texture transient click/crunch
        if (this._noiseBuf) {
          const nSrc = this.ctx.createBufferSource();
          nSrc.buffer = this._noiseBuf;
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = cfg.noiseBand * (isStealth ? 0.65 : 1.0) * pitchJitter;
          bp.Q.value = cfg.Q;
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.0001, now);
          ng.gain.linearRampToValueAtTime(cfg.gain * 0.72 * spd * sprintBoost * stealthAtten, now + 0.004);
          ng.gain.exponentialRampToValueAtTime(0.0001, now + cfg.decay * 0.85);
          nSrc.connect(bp);
          bp.connect(ng);
          ng.connect(outNode);
          nSrc.start(now, Math.random() * 0.08, cfg.decay + 0.02);

          // 2B. Melton-wool black overcoat fabric rustle & brass lantern chain micro-clink
          const rustleSrc = this.ctx.createBufferSource();
          rustleSrc.buffer = this._noiseBuf;
          const rBP = this.ctx.createBiquadFilter();
          rBP.type = 'bandpass';
          rBP.frequency.value = 620 * pitchJitter;
          rBP.Q.value = 1.3;
          const rg = this.ctx.createGain();
          const rAmp = (isStealth ? 0.008 : 0.015) * spd * sprintBoost;
          rg.gain.setValueAtTime(0.0001, now);
          rg.gain.linearRampToValueAtTime(rAmp, now + 0.024);
          rg.gain.exponentialRampToValueAtTime(0.0001, now + 0.105);
          rustleSrc.connect(rBP);
          rBP.connect(rg);
          rg.connect(dest);
          rustleSrc.start(now, Math.random() * 0.08, 0.12);

          if (!isStealth && this.lanternHeld) {
            const clinkT = now + 0.014;
            const cOsc = this.ctx.createOscillator();
            const cg = this.ctx.createGain();
            cOsc.type = 'sine';
            cOsc.frequency.setValueAtTime(5180 * pitchJitter, clinkT);
            cOsc.frequency.exponentialRampToValueAtTime(4260 * pitchJitter, clinkT + 0.036);
            cg.gain.setValueAtTime(0.0001, clinkT);
            cg.gain.linearRampToValueAtTime(0.0055 * spd * sprintBoost, clinkT + 0.002);
            cg.gain.exponentialRampToValueAtTime(0.0001, clinkT + 0.040);
            cOsc.connect(cg);
            if (typeof this.ctx.createStereoPanner === 'function') {
              const cp = this.ctx.createStereoPanner();
              cp.pan.value = 0.28;
              cg.connect(cp);
              cp.connect(dest);
            } else {
              cg.connect(dest);
            }
            cOsc.start(clinkT);
            cOsc.stop(clinkT + 0.044);
          }

          // 3. Wet puddle splash tail on wet cobbles / damp bridge stone (muffled in stealth crouch)
          if (cfg.splashMix > 0.04 && !isStealth) {
            const splashT = now + 0.016;
            const sSrc = this.ctx.createBufferSource();
            sSrc.buffer = this._noiseBuf;
            const hp = this.ctx.createBiquadFilter();
            hp.type = 'bandpass';
            hp.frequency.value = 3900 * pitchJitter;
            hp.Q.value = 1.2;
            const sg = this.ctx.createGain();
            const splashLvl = cfg.gain * cfg.splashMix * clamp(this.weatherIntensity, 0.25, 1.5) * spd;
            sg.gain.setValueAtTime(0.0001, splashT);
            sg.gain.linearRampToValueAtTime(Math.max(0.001, splashLvl), splashT + 0.012);
            sg.gain.exponentialRampToValueAtTime(0.0001, splashT + 0.11);
            sSrc.connect(hp);
            hp.connect(sg);
            sg.connect(outNode);
            sSrc.start(splashT, Math.random() * 0.10, 0.13);
          }

          // 4. Narrow-Alley Stone Canyon Slapback Echo (2-tap stereo masonry bounce, subdued in stealth crouch)
          if (this.alleyEnclosureVal > 0.14 && this.indoorMix < 0.35 && !isStealth) {
            const enc = this.alleyEnclosureVal;
            const vaultBoost = this.isSottoportego ? 1.45 : 1.0;
            for (let tap = 0; tap < 2; tap++) {
              const delayS = tap === 0 ? (0.032 + (1.0 - enc) * 0.018) : (0.072 + (1.0 - enc) * 0.024);
              const echoT = now + delayS;
              const eSrc = this.ctx.createBufferSource();
              eSrc.buffer = this._noiseBuf;
              const eBP = this.ctx.createBiquadFilter();
              eBP.type = 'bandpass';
              eBP.frequency.value = (tap === 0 ? 1480 : 980) * pitchJitter;
              eBP.Q.value = tap === 0 ? 1.8 : 2.3;
              const eg = this.ctx.createGain();
              const eAmp = cfg.gain * spd * sprintBoost * enc * vaultBoost * (tap === 0 ? 0.42 : 0.24);
              eg.gain.setValueAtTime(0.0001, echoT);
              eg.gain.linearRampToValueAtTime(Math.max(0.0008, eAmp), echoT + 0.005);
              eg.gain.exponentialRampToValueAtTime(0.0001, echoT + cfg.decay * 1.15);
              eSrc.connect(eBP);
              eBP.connect(eg);
              if (typeof this.ctx.createStereoPanner === 'function') {
                const ep = this.ctx.createStereoPanner();
                ep.pan.value = (tap === 0 ? -this._footstepSide : this._footstepSide) * 0.65;
                eg.connect(ep);
                ep.connect(dest);
              } else {
                eg.connect(dest);
              }
              eSrc.start(echoT, Math.random() * 0.06, cfg.decay * 1.25);
            }
          }
        }
      } catch (_) {}
    }

    // Procedural heavy oak door creak + metallic brass latch click / close thud!
    playDoorSound(opening, worldPos) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      try {
        // 1. Brass latch clack (short high metallic dual-tone)
        const latchT = opening ? now : now + 0.34;
        [1680, 2640].forEach((f, idx) => {
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(f * (opening ? 1.0 : 0.86), latchT);
          osc.frequency.exponentialRampToValueAtTime(f * 0.52, latchT + 0.045);
          g.gain.setValueAtTime(0.0001, latchT);
          g.gain.linearRampToValueAtTime(0.036 / (idx + 1), latchT + 0.005);
          g.gain.exponentialRampToValueAtTime(0.0001, latchT + 0.055);
          osc.connect(g);
          this._connectSfx(g, worldPos);
          osc.start(latchT);
          osc.stop(latchT + 0.065);
        });

        // 2. Resonant wooden hinge creak (FM-modulated narrow bandpass sawtooth)
        const creakStart = now + (opening ? 0.045 : 0.02);
        const creakDur = opening ? 0.42 : 0.32;
        const osc = this.ctx.createOscillator();
        const mod = this.ctx.createOscillator();
        const modGain = this.ctx.createGain();
        const filt = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(opening ? 175 : 220, creakStart);
        osc.frequency.linearRampToValueAtTime(opening ? 248 : 148, creakStart + creakDur * 0.55);
        osc.frequency.linearRampToValueAtTime(opening ? 192 : 128, creakStart + creakDur);

        mod.type = 'sine';
        mod.frequency.setValueAtTime(opening ? 24 : 18, creakStart);
        modGain.gain.value = 16;
        mod.connect(modGain);
        modGain.connect(osc.frequency);

        filt.type = 'bandpass';
        filt.frequency.value = 640;
        filt.Q.value = 4.2;

        g.gain.setValueAtTime(0.0001, creakStart);
        g.gain.linearRampToValueAtTime(0.028, creakStart + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0001, creakStart + creakDur);

        osc.connect(filt);
        filt.connect(g);
        this._connectSfx(g, worldPos);
        osc.start(creakStart);
        mod.start(creakStart);
        osc.stop(creakStart + creakDur + 0.02);
        mod.stop(creakStart + creakDur + 0.02);

        // 3. Soft heavy oak thud on close
        if (!opening) {
          const thudT = now + 0.34;
          const th = this.ctx.createOscillator();
          const tg = this.ctx.createGain();
          th.type = 'sine';
          th.frequency.setValueAtTime(98, thudT);
          th.frequency.exponentialRampToValueAtTime(38, thudT + 0.13);
          tg.gain.setValueAtTime(0.0001, thudT);
          tg.gain.linearRampToValueAtTime(0.075, thudT + 0.01);
          tg.gain.exponentialRampToValueAtTime(0.0001, thudT + 0.15);
          th.connect(tg);
          this._connectSfx(tg, worldPos);
          th.start(thudT);
          th.stop(thudT + 0.16);
        }
      } catch (_) {}
    }

    playChopinChord(bright, worldPos) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const pos = worldPos || (Array.isArray(N.PIANO_CENTER) ? [N.PIANO_CENTER[0], N.PIANO_CENTER[1] + 1.4, N.PIANO_CENTER[2]] : [76.0, 2.5, -63.0]);
      const notes = bright
        ? [207.65, 246.94, 311.13, 369.99, 466.16, 622.25, 830.61]
        : [155.56, 207.65, 246.94, 311.13, 415.30, 466.16, 622.25];
      notes.forEach((freq, idx) => {
        const now = this.ctx.currentTime + idx * 0.072;
        const osc = this.ctx.createOscillator();
        const overtone = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        overtone.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        overtone.frequency.setValueAtTime(freq * 2.0, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.055, now + 0.018);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 2.8);
        osc.connect(g);
        overtone.connect(g);
        this._connectSfx(g, pos);
        osc.start(now);
        overtone.start(now);
        osc.stop(now + 2.9);
        overtone.stop(now + 2.9);
      });
    }

    _cleanupVoice(list, voice) {
      if (!voice || voice.cleaned) return;
      voice.cleaned = true;
      if (voice.timerId) {
        clearTimeout(voice.timerId);
        voice.timerId = null;
      }
      const idx = list.indexOf(voice);
      if (idx !== -1) list.splice(idx, 1);
      try {
        for (let i = 0; i < voice.nodes.length; i++) {
          const nd = voice.nodes[i];
          if (!nd) continue;
          if (typeof nd.stop === 'function') {
            try { nd.stop(); } catch (_) {}
          }
          if (typeof nd.disconnect === 'function') {
            try { nd.disconnect(); } catch (_) {}
          }
        }
      } catch (_) {}
    }

    playPianoNote(freqHz, velocity, durationSec) {
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') {
        this.resumeNow();
      }
      const freq = clamp(Number(freqHz) || 311.13, 55.0, 2400.0);
      const vel = clamp(velocity !== undefined ? Number(velocity) : 0.85, 0.05, 1.2);
      const dur = clamp(durationSec !== undefined ? Number(durationSec) : 1.8, 0.25, 4.5);

      while (this._activePianoVoices.length >= 12) {
        this._cleanupVoice(this._activePianoVoices, this._activePianoVoices[0]);
      }

      const now = this.ctx.currentTime;
      const dest = this.sfxBus || this.analyser || this.ctx.destination;
      const nodes = [];
      const voice = { nodes: nodes, cleaned: false, timerId: null };
      this._activePianoVoices.push(voice);

      try {
        const master = this.ctx.createGain();
        const peak = 0.095 * vel;
        master.gain.setValueAtTime(0.0001, now);
        master.gain.linearRampToValueAtTime(peak, now + 0.007);
        master.gain.exponentialRampToValueAtTime(peak * 0.42, now + Math.min(0.24, dur * 0.35));
        master.gain.exponentialRampToValueAtTime(0.0001, now + dur);

        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(Math.min(7200, freq * (4.2 + vel * 2.4)), now);
        lp.frequency.exponentialRampToValueAtTime(Math.max(480, freq * 1.8), now + dur * 0.75);
        lp.Q.value = 0.65;

        const osc1 = this.ctx.createOscillator();
        osc1.type = 'triangle';
        osc1.frequency.setValueAtTime(freq, now);

        const osc2 = this.ctx.createOscillator();
        const g2 = this.ctx.createGain();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(freq * 2.0, now);
        g2.gain.value = 0.34;

        const osc3 = this.ctx.createOscillator();
        const g3 = this.ctx.createGain();
        osc3.type = 'sine';
        osc3.frequency.setValueAtTime(freq * 3.0, now);
        g3.gain.value = 0.14;

        // Subtle felt-hammer transient thump
        const hammer = this.ctx.createOscillator();
        const hg = this.ctx.createGain();
        hammer.type = 'sine';
        hammer.frequency.setValueAtTime(Math.min(1800, freq * 2.6), now);
        hammer.frequency.exponentialRampToValueAtTime(freq, now + 0.024);
        hg.gain.setValueAtTime(0.0001, now);
        hg.gain.linearRampToValueAtTime(0.18 * vel, now + 0.003);
        hg.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

        osc1.connect(lp);
        osc2.connect(g2); g2.connect(lp);
        osc3.connect(g3); g3.connect(lp);
        hammer.connect(hg); hg.connect(lp);
        lp.connect(master);
        master.connect(dest);

        nodes.push(osc1, osc2, g2, osc3, g3, hammer, hg, lp, master);
        osc1.onended = () => this._cleanupVoice(this._activePianoVoices, voice);
        voice.timerId = setTimeout(() => this._cleanupVoice(this._activePianoVoices, voice), Math.ceil((dur + 0.15) * 1000));

        osc1.start(now);
        osc2.start(now);
        osc3.start(now);
        hammer.start(now);
        osc1.stop(now + dur + 0.05);
        osc2.stop(now + dur + 0.05);
        osc3.stop(now + dur + 0.05);
        hammer.stop(now + 0.045);
        return true;
      } catch (_) {
        this._cleanupVoice(this._activePianoVoices, voice);
        return false;
      }
    }

    _ensureThunderNoiseBuf() {
      if (!this.ctx || this._thunderNoiseBuf) return this._thunderNoiseBuf;
      const secs = 3.2;
      const len = Math.floor(this.ctx.sampleRate * secs);
      const buf = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        let seed = ch === 0 ? 918273 : 372819;
        let b0 = 0, b1 = 0;
        for (let i = 0; i < len; i++) {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          const w = (seed / 4294967295) * 2 - 1;
          b0 = 0.96 * b0 + 0.04 * w;
          b1 = 0.88 * b1 + 0.12 * b0;
          d[i] = b1 * 2.2;
        }
      }
      this._thunderNoiseBuf = buf;
      return buf;
    }

    playThunder(distMeters, worldPos, intensity) {
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') {
        this.resumeNow();
      }
      const dist = clamp(distMeters !== undefined ? Number(distMeters) : 450.0, 25.0, 1200.0);
      while (this._activeThunderVoices.length >= 2) {
        this._cleanupVoice(this._activeThunderVoices, this._activeThunderVoices[0]);
      }

      const tClips = this.foleyBuffers.thunder;
      const now = this.ctx.currentTime;
      const atten = clamp(1.0 - (dist - 50.0) / 700.0, 0.24, 1.0);
      const intScale = clamp(intensity !== undefined ? Number(intensity) : 1.0, 0.3, 1.5);

      if (tClips && tClips.length > 0) {
        const tLen = tClips.length;
        const lastIdx = this._foleyLastIndices.thunder;
        const idx = (tLen > 1 && lastIdx >= 0)
          ? (lastIdx + 1 + Math.floor(Math.random() * (tLen - 1))) % tLen
          : Math.floor(Math.random() * tLen);
        this._foleyLastIndices.thunder = idx;
        const buf = tClips[idx];
        const rate = 0.90 + Math.random() * 0.18;
        const dur = Math.min(4.5, (buf.duration || 3.4) / rate);
        const nodes = [];
        const voice = { nodes: nodes, cleaned: false, timerId: null };
        this._activeThunderVoices.push(voice);

        try {
          const src = this.ctx.createBufferSource();
          src.buffer = buf;
          src.playbackRate.value = rate;

          const lp = this.ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = lerp(16000.0, 1400.0, clamp((dist - 40.0) / 500.0, 0.0, 1.0));
          lp.Q.value = 0.707;

          const env = this.ctx.createGain();
          env.gain.value = clamp(0.46 * atten * intScale * clamp(this.volume, 0.2, 1.2), 0.05, 0.95);

          src.connect(lp);
          lp.connect(env);
          const dest = this.sfxBus || this.analyser || this.ctx.destination;
          let pan = null;
          if (worldPos && Array.isArray(worldPos) && worldPos.length >= 3) {
            pan = this._createSpatialPanner(worldPos[0], worldPos[1], worldPos[2], 18.0, 450.0, 0.65);
          }
          if (pan) {
            env.connect(pan);
            pan.connect(dest);
            nodes.push(pan);
          } else {
            env.connect(dest);
          }

          nodes.push(src, lp, env);
          src.onended = () => this._cleanupVoice(this._activeThunderVoices, voice);
          voice.timerId = setTimeout(() => this._cleanupVoice(this._activeThunderVoices, voice), Math.ceil((dur + 0.25) * 1000));
          src.start(now);
          return true;
        } catch (_) {
          this._cleanupVoice(this._activeThunderVoices, voice);
        }
      }

      const buf = this._ensureThunderNoiseBuf();
      if (!buf) return false;

      const dur = clamp(2.1 + (dist / 450.0) * 0.9, 1.9, 3.1);
      const nodes = [];
      const voice = { nodes: nodes, cleaned: false, timerId: null };
      this._activeThunderVoices.push(voice);

      try {
        const src = this.ctx.createBufferSource();
        src.buffer = buf;

        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        const topFreq = lerp(140.0, 68.0, clamp((dist - 40.0) / 500.0, 0.0, 1.0));
        lp.frequency.setValueAtTime(topFreq, now);
        lp.frequency.exponentialRampToValueAtTime(56.0, now + dur * 0.9);
        lp.Q.value = 1.15;

        const env = this.ctx.createGain();
        const peak = 0.34 * atten;
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(peak * (dist < 240 ? 1.15 : 0.72), now + 0.045);
        env.gain.linearRampToValueAtTime(peak * 0.48, now + 0.28);
        env.gain.linearRampToValueAtTime(peak * 0.78, now + 0.56);
        env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

        src.connect(lp);
        lp.connect(env);
        const dest = this.sfxBus || this.analyser || this.ctx.destination;
        let pan = null;
        if (worldPos && Array.isArray(worldPos) && worldPos.length >= 3) {
          pan = this._createSpatialPanner(worldPos[0], worldPos[1], worldPos[2], 14.0, 650.0, 0.75);
        }
        if (pan) {
          env.connect(pan);
          pan.connect(dest);
          nodes.push(pan);
        } else {
          env.connect(dest);
        }

        nodes.push(src, lp, env);
        src.onended = () => this._cleanupVoice(this._activeThunderVoices, voice);
        voice.timerId = setTimeout(() => this._cleanupVoice(this._activeThunderVoices, voice), Math.ceil((dur + 0.2) * 1000));

        src.start(now, 0, dur);
        return true;
      } catch (_) {
        this._cleanupVoice(this._activeThunderVoices, voice);
        return false;
      }
    }

    playTramBell(worldPos) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      [0, 0.24].forEach(delay => {
        const now = this.ctx.currentTime + delay;
        [880, 1318.5, 2110].forEach((f, i) => {
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(f, now);
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.04 / (i + 1), now + 0.006);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
          osc.connect(g);
          this._connectSfx(g, worldPos);
          osc.start(now);
          osc.stop(now + 1.15);
        });
      });
    }

    playRavenScatter(worldPos) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      if (this._playAdditiveFoley('raven_caw', { gain: 0.18, rate: 1.06, worldPos })) {
        this._playAdditiveFoley('cloak_rustle', { gain: 0.14, rate: 1.12, worldPos });
        return;
      }
      const now = this.ctx.currentTime;
      for (let k = 0; k < 4; k++) {
        const t = now + k * 0.11;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(240 + k * 25, t);
        osc.frequency.exponentialRampToValueAtTime(110, t + 0.16);
        const filt = this.ctx.createBiquadFilter();
        filt.type = 'bandpass';
        filt.frequency.value = 620;
        filt.Q.value = 2.4;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.032, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        osc.connect(filt);
        filt.connect(g);
        this._connectSfx(g, worldPos);
        osc.start(t);
        osc.stop(t + 0.24);
      }
    }

    // Crisp mechanical brass pocket-watch escapement tick for Time-Cipher puzzle
    playTickSfx(pitchMul) {
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') this.resumeNow();
      if (this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const pm = clamp(pitchMul || 1.0, 0.65, 1.5);
      try {
        this._buildNoiseBuffer();
        const dest = this.sfxBus || this.analyser || this.ctx.destination;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(2200 * pm, now);
        osc.frequency.exponentialRampToValueAtTime(860 * pm, now + 0.022);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.042, now + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.026);
        osc.connect(g);
        g.connect(dest);
        osc.start(now);
        osc.stop(now + 0.03);

        if (this._noiseBuf) {
          const ns = this.ctx.createBufferSource();
          ns.buffer = this._noiseBuf;
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 4200 * pm;
          bp.Q.value = 3.5;
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.0001, now);
          ng.gain.linearRampToValueAtTime(0.030, now + 0.0015);
          ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);
          ns.connect(bp);
          bp.connect(ng);
          ng.connect(dest);
          ns.start(now, Math.random() * 0.05, 0.022);
        }
      } catch (_) {}
    }

    // Synthesized WebAudio multi-partial bronze cathedral bell toll (5.5s decay + cathedral reverb send)
    playCathedralBell(worldPos) {
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') this.resumeNow();
      if (this.ctx.state !== 'running') return false;
      const now = this.ctx.currentTime;
      const bSpec = N.BELFRY_SPEC;
      const pos = worldPos || (bSpec ? [bSpec.cx, (bSpec.floorY || 39.34) + 3.6, bSpec.cz] : [-28.0, 43.0, -60.0]);
      try {
        const master = this.ctx.createGain();
        master.gain.setValueAtTime(1.0, now);

        const partials = [
          [110.0, 0.20, 5.5, 'sine'],
          [220.0, 0.24, 5.2, 'sine'],
          [261.6, 0.16, 4.6, 'triangle'],
          [329.6, 0.12, 4.2, 'sine'],
          [440.0, 0.16, 3.8, 'sine'],
          [587.3, 0.075, 2.3, 'sine'],
          [880.0, 0.055, 1.5, 'sine'],
          [1174.7, 0.035, 0.95, 'sine'],
          [1568.0, 0.022, 0.48, 'sine']
        ];
        for (let i = 0; i < partials.length; i++) {
          const [freq, amp, dec, type] = partials[i];
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(freq, now);
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(amp, now + 0.012);
          g.gain.exponentialRampToValueAtTime(amp * 0.32, now + Math.min(0.45, dec * 0.2));
          g.gain.exponentialRampToValueAtTime(0.0001, now + dec);
          osc.connect(g);
          g.connect(master);
          osc.start(now);
          osc.stop(now + dec + 0.06);
        }

        // Heavy forged-iron clapper strike transient
        const strike = this.ctx.createOscillator();
        const sg = this.ctx.createGain();
        strike.type = 'triangle';
        strike.frequency.setValueAtTime(168.0, now);
        strike.frequency.exponentialRampToValueAtTime(64.0, now + 0.095);
        sg.gain.setValueAtTime(0.0001, now);
        sg.gain.linearRampToValueAtTime(0.18, now + 0.005);
        sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
        strike.connect(sg);
        sg.connect(master);
        strike.start(now);
        strike.stop(now + 0.12);

        this._connectSfx(master, pos);
        if (this.reverbNodes && this.reverbNodes.cathedral_crypt && this.reverbGain) {
          const cathSend = this.ctx.createGain();
          cathSend.gain.value = 0.42;
          master.connect(cathSend);
          cathSend.connect(this.reverbNodes.cathedral_crypt);
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    // Warm 26Hz AM purr rumble + melodic feline meow formant glide (520 -> 680 -> 410 Hz)
    playCatPurrMeow(worldPos) {
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') this.resumeNow();
      if (this.ctx.state !== 'running') return false;
      const now = this.ctx.currentTime;
      try {
        const master = this.ctx.createGain();
        master.gain.value = 1.0;

        // 1. 26Hz AM purr rumble
        const purrOsc = this.ctx.createOscillator();
        const purrLfo = this.ctx.createOscillator();
        const purrLfoGain = this.ctx.createGain();
        const purrLp = this.ctx.createBiquadFilter();
        const purrGain = this.ctx.createGain();

        purrOsc.type = 'sawtooth';
        purrOsc.frequency.setValueAtTime(52.0, now);
        purrLfo.type = 'sine';
        purrLfo.frequency.setValueAtTime(26.0, now);
        purrLfoGain.gain.value = 0.022;

        purrLp.type = 'lowpass';
        purrLp.frequency.value = 220.0;
        purrLp.Q.value = 1.1;

        purrGain.gain.setValueAtTime(0.0001, now);
        purrGain.gain.linearRampToValueAtTime(0.048, now + 0.08);
        purrGain.gain.setValueAtTime(0.044, now + 0.52);
        purrGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.84);

        purrLfo.connect(purrLfoGain);
        purrLfoGain.connect(purrGain.gain);
        purrOsc.connect(purrLp);
        purrLp.connect(purrGain);
        purrGain.connect(master);

        purrOsc.start(now);
        purrLfo.start(now);
        purrOsc.stop(now + 0.88);
        purrLfo.stop(now + 0.88);

        // 2. Gentle melodic feline meow formant glide (520 -> 680 -> 410 Hz)
        const meowT = now + 0.06;
        const meowOsc = this.ctx.createOscillator();
        const formant = this.ctx.createBiquadFilter();
        const meowGain = this.ctx.createGain();

        meowOsc.type = 'triangle';
        meowOsc.frequency.setValueAtTime(520.0, meowT);
        meowOsc.frequency.exponentialRampToValueAtTime(680.0, meowT + 0.14);
        meowOsc.frequency.exponentialRampToValueAtTime(410.0, meowT + 0.38);

        formant.type = 'bandpass';
        formant.frequency.setValueAtTime(980.0, meowT);
        formant.frequency.exponentialRampToValueAtTime(1420.0, meowT + 0.14);
        formant.frequency.exponentialRampToValueAtTime(760.0, meowT + 0.38);
        formant.Q.value = 2.6;

        meowGain.gain.setValueAtTime(0.0001, meowT);
        meowGain.gain.linearRampToValueAtTime(0.11, meowT + 0.045);
        meowGain.gain.exponentialRampToValueAtTime(0.065, meowT + 0.22);
        meowGain.gain.exponentialRampToValueAtTime(0.0001, meowT + 0.40);

        meowOsc.connect(formant);
        formant.connect(meowGain);
        meowGain.connect(master);
        meowOsc.start(meowT);
        meowOsc.stop(meowT + 0.42);

        this._connectSfx(master, worldPos);
        return true;
      } catch (_) {
        return false;
      }
    }

    updateFFT(dt, worldTime) {
      if (this.analyser && this.playing && this.ctx && this.ctx.state === 'running') {
        if (this.useFallbackSynth) {
          this.fallbackTimer += dt;
          if (this.fallbackTimer > 0.44) {
            this.fallbackTimer = 0;
            const scale = [207.65, 246.94, 277.18, 311.13, 369.99, 415.30, 493.88, 622.25];
            const f = scale[Math.floor(Math.random() * scale.length)];
            const now = this.ctx.currentTime;
            const o = this.ctx.createOscillator(), g = this.ctx.createGain();
            o.type = 'triangle';
            o.frequency.value = f;
            g.gain.setValueAtTime(0.001, now);
            g.gain.linearRampToValueAtTime(0.075, now + 0.02);
            g.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
            o.connect(g);
            g.connect(this.musicGain);
            o.start(now);
            o.stop(now + 1.55);
          }
        }
        this.analyser.getByteFrequencyData(this.fftData);
        let b = 0, m = 0, h = 0;
        for (let i = 1; i <= 8; i++) b += this.fftData[i];
        for (let i = 9; i <= 38; i++) m += this.fftData[i];
        for (let i = 39; i <= 92; i++) h += this.fftData[i];
        this.bassEnergy = this.bassEnergy * 0.8 + (b / (8 * 255)) * 0.2;
        this.pianoEnergy = this.pianoEnergy * 0.78 + (m / (30 * 255)) * 0.22;
        this.highEnergy = this.highEnergy * 0.8 + (h / (54 * 255)) * 0.2;
      } else {
        const t = worldTime || 0;
        for (let i = 0; i < this.fftData.length; i++) {
          const w = 0.5 + 0.5 * Math.sin(t * 2.1 + i * 0.29) * Math.cos(t * 0.85 - i * 0.13);
          const env = Math.exp(-Math.pow((i - 22) / 28, 2));
          this.fftData[i] = Math.floor(18 + 68 * w * env);
        }
        this.bassEnergy = 0.12 + 0.06 * Math.sin(t * 1.4);
        this.pianoEnergy = 0.18 + 0.10 * Math.sin(t * 2.3 + 0.6);
        this.highEnergy = 0.10 + 0.05 * Math.cos(t * 1.9);
      }
    }

    getEnergy() {
      let sum = 0;
      const len = Math.min(this.fftData.length, 64);
      for (let i = 0; i < len; i++) sum += this.fftData[i];
      const spectrumAvg = len > 0 ? sum / (len * 255) : 0;
      return {
        bass: this.bassEnergy,
        piano: this.pianoEnergy,
        high: this.highEnergy,
        spectrumAvg
      };
    }

    fmtTime(sec) {
      const s = Math.max(0, Math.floor(sec || 0));
      return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    }
  }
  N.NocturneAudioEngine = NocturneAudioEngine;

  // ===========================================================================
  // 3. BUILDING FRAMES, DOOR METADATA & SOLID COLLISION / CAMERA SWEEP SOLVERS
  // ===========================================================================
  function getLandmarks() {
    if (Array.isArray(N.LANDMARKS) && N.LANDMARKS.length > 0) return N.LANDMARKS;
    throw new Error('NOCTURNE.LANDMARKS missing — world_geometry.js must load before game_app.js');
  }

  function findLandmark(landmarks, id) {
    return landmarks.find(l => l.id === id) || landmarks[0];
  }

  function yawTowards(fromX, fromZ, toX, toZ) {
    // Contract: forward = (sin(yaw), 0, -cos(yaw))
    return Math.atan2(toX - fromX, -(toZ - fromZ));
  }

  function safeWalkableY(x, z, refY) {
    if (typeof N.getWalkableHeight === 'function') {
      const y = N.getWalkableHeight(x, z, refY);
      if (Number.isFinite(y)) return y;
    }
    if (typeof N.getTerrainHeight === 'function') {
      const y = N.getTerrainHeight(x, z);
      if (Number.isFinite(y)) return y;
    }
    return 0.0;
  }

  function safeGondolaPose(tNorm) {
    if (typeof N.getGondolaCruisePose === 'function') {
      const p = N.getGondolaCruisePose(tNorm);
      if (p && Number.isFinite(p.x)) return p;
    }
    const z = -12.0;
    const x = typeof N.canalCenterX === 'function' ? N.canalCenterX(z) : -70.0;
    return { x, y: (typeof N.WATER_Y === 'number' ? N.WATER_Y : -1.25) + 0.06, z, yaw: 0, heave: 0, pitch: 0, roll: 0, bridgeId: null };
  }

  function safeTramPose(tNorm) {
    if (typeof N.getTramPose === 'function') {
      const p = N.getTramPose(tNorm);
      if (p && Number.isFinite(p.x)) return p;
    }
    const a = tNorm * Math.PI * 2;
    return { x: Math.cos(a) * 112, y: 0.4, z: Math.sin(a) * 112, yaw: Math.atan2(-Math.sin(a), -Math.cos(a)) };
  }

  function getPianoCenter() {
    if (Array.isArray(N.PIANO_POS) && N.PIANO_POS.length >= 3) {
      return [N.PIANO_POS[0] + 0.4, N.PIANO_POS[1] - 0.74, N.PIANO_POS[2] - 0.7];
    }
    const lm = findLandmark(getLandmarks(), 'piano');
    return [lm.x, safeWalkableY(lm.x, lm.z - 12.5), lm.z - 12.5];
  }

  // Derive exact orthonormal local-to-world basis per building using authoritative buildingLocalToWorld()
  function buildBuildingIndex(buildings) {
    const list = Array.isArray(buildings) ? buildings : [];
    const byId = Object.create(null);
    const enriched = [];

    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      let ox = b.cx, oy = b.floorY || 0, oz = b.cz;
      let rx = Math.cos(b.yaw || 0), rz = Math.sin(b.yaw || 0);
      let fx = Math.sin(b.yaw || 0), fz = -Math.cos(b.yaw || 0);

      if (typeof N.buildingLocalToWorld === 'function') {
        const p0 = N.buildingLocalToWorld(b, 0, 0, 0);
        const pX = N.buildingLocalToWorld(b, 1, 0, 0);
        const pZ = N.buildingLocalToWorld(b, 0, 0, 1);
        ox = p0[0]; oy = p0[1]; oz = p0[2];
        rx = pX[0] - ox; rz = pX[2] - oz;
        fx = pZ[0] - ox; fz = pZ[2] - oz;
        const rLen = Math.hypot(rx, rz) || 1;
        const fLen = Math.hypot(fx, fz) || 1;
        rx /= rLen; rz /= rLen;
        fx /= fLen; fz /= fLen;
      }

      const hw = (b.width || 10) * 0.5;
      const hd = (b.depth || 10) * 0.5;
      const wt = b.wallThickness || 0.45;
      const corners = [
        [ox - rx * hw - fx * hd, oz - rz * hw - fz * hd],
        [ox + rx * hw - fx * hd, oz + rz * hw - fz * hd],
        [ox + rx * hw + fx * hd, oz + rz * hw + fz * hd],
        [ox - rx * hw + fx * hd, oz - rz * hw + fz * hd]
      ];
      const rec = {
        b,
        id: b.id,
        ox, oy, oz,
        rx, rz,
        fx, fz,
        hw, hd, wt,
        innerHW: Math.max(0.5, hw - wt * 0.92),
        innerHD: Math.max(0.5, hd - wt * 0.92),
        yMin: oy - 0.6,
        yMax: oy + (b.interiorHeight || 4.0) + 0.6,
        maxRad: Math.hypot(hw, hd) + 1.0,
        corners,
        displayName: BUILDING_DISPLAY_NAMES[b.id] || INTERIOR_TITLES[b.interiorType] || b.label || b.id,
        quote: INTERIOR_QUOTES[b.interiorType] || '“十一月的夜雨在窗外淅沥落下，室内烛火微暖”'
      };
      enriched.push(rec);
      byId[b.id] = rec;
    }

    function findBuildingAt(x, y, z) {
      for (let i = 0; i < enriched.length; i++) {
        const r = enriched[i];
        if (!r.b.enterable) continue;
        const dx = x - r.ox;
        const dz = z - r.oz;
        if (dx * dx + dz * dz > r.maxRad * r.maxRad) continue;
        if (y < r.yMin || y > r.yMax) continue;
        const lx = dx * r.rx + dz * r.rz;
        const lz = dx * r.fx + dz * r.fz;
        if (Math.abs(lx) <= r.innerHW && Math.abs(lz) <= r.innerHD) {
          return r;
        }
      }
      return null;
    }

    return { list: enriched, byId, findBuildingAt };
  }

  const DOOR_OPEN_MAX = (100 * Math.PI) / 180;

  function updateDoorDynamics(d) {
    if (!d || !d.leafSpecs || !d.leafOBBs) return;
    const openVal = clamp(d.open || 0, 0, 1);
    const halfT = (d.leafThickness || 0.07) * 0.5;
    for (let li = 0; li < d.leafSpecs.length; li++) {
      const ls = d.leafSpecs[li];
      const obb = d.leafOBBs[li];
      const th = ls.swing * openVal * DOOR_OPEN_MAX;
      const c = Math.cos(th), s = Math.sin(th);
      const ax = ls.a0x * c - ls.a0z * s;
      const az = ls.a0x * s + ls.a0z * c;
      const nx = ls.n0x * c - ls.n0z * s;
      const nz = ls.n0x * s + ls.n0z * c;
      const halfW = ls.width * 0.5;
      obb.cx = ls.hx + ax * halfW + nx * halfT;
      obb.cz = ls.hz + az * halfW + nz * halfT;
      obb.rx = ax; obb.rz = az;
      obb.fx = nx; obb.fz = nz;
    }
    if (d.leafSpecs.length > 0 && d.leafOBBs.length > 0) {
      const ls0 = d.leafSpecs[0];
      const obb0 = d.leafOBBs[0];
      const latchSpan = Math.max(0.1, ls0.width - 0.12);
      d.handleX = ls0.hx + obb0.rx * latchSpan + obb0.fx * halfT;
      d.handleZ = ls0.hz + obb0.rz * latchSpan + obb0.fz * halfT;
    }
  }

  function collectNearestDoorOccluders(doors, camX, camZ, outList) {
    outList.length = 0;
    if (!Array.isArray(doors) || doors.length === 0) return outList;
    const topD2 = [1e12, 1e12, 1e12, 1e12];
    const topIdx = [-1, -1, -1, -1];
    for (let i = 0; i < doors.length; i++) {
      const d = doors[i];
      if (!d) continue;
      const dx = d.cx - camX, dz = d.cz - camZ;
      const d2 = dx * dx + dz * dz;
      if (d2 > 32.0 * 32.0) continue;
      if (d2 < topD2[3]) {
        let slot = 3;
        while (slot > 0 && d2 < topD2[slot - 1]) {
          topD2[slot] = topD2[slot - 1];
          topIdx[slot] = topIdx[slot - 1];
          slot--;
        }
        topD2[slot] = d2;
        topIdx[slot] = i;
      }
    }
    if (!collectNearestDoorOccluders._pool) {
      collectNearestDoorOccluders._pool = [
        { x: 0, y: 0, z: 0, nx: 0, nz: 0, halfW: 0.75, open: 0, buildingId: null },
        { x: 0, y: 0, z: 0, nx: 0, nz: 0, halfW: 0.75, open: 0, buildingId: null },
        { x: 0, y: 0, z: 0, nx: 0, nz: 0, halfW: 0.75, open: 0, buildingId: null },
        { x: 0, y: 0, z: 0, nx: 0, nz: 0, halfW: 0.75, open: 0, buildingId: null }
      ];
    }
    const pool = collectNearestDoorOccluders._pool;
    for (let k = 0; k < 4; k++) {
      const idx = topIdx[k];
      if (idx < 0) break;
      const d = doors[idx];
      const item = pool[k];
      item.x = d.cx;
      item.y = d.y0 + 1.2;
      item.z = d.cz;
      item.nx = d.outX;
      item.nz = d.outZ;
      item.halfW = d.width * 0.5;
      item.open = d.open;
      item.buildingId = d.buildingId;
      outList.push(item);
    }
    return outList;
  }

  // Enrich door descriptors from interiors.doors with exact doorway span [ax,az]->[bx,bz], center & handle
  function buildDoorRuntime(rawDoors, bldgIndex) {
    const list = Array.isArray(rawDoors) ? rawDoors : [];
    const doors = [];
    const doorStates = Object.create(null);

    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      const rec = bldgIndex.byId[d.buildingId] || null;
      let ax, az, bx, bz, cx, cz, outX, outZ;
      let y0 = d.y0 !== undefined ? d.y0 : (rec ? rec.oy : 0);
      let w = d.width || 1.2;
      let h = d.height || 2.5;
      const wallThickness = rec ? rec.wt : 0.45;
      const interiorHeight = rec ? (rec.b.interiorHeight || 4.0) : (h + 1.0);

      // Prefer exact opening coordinates from authoritative BUILDINGS.doors via buildingLocalToWorld
      let spec = null;
      if (rec && Array.isArray(rec.b.doors)) {
        spec = rec.b.doors.find(sd => sd.id === d.id) || (rec.b.doors.length === 1 ? rec.b.doors[0] : null);
      }

      if (rec && spec && typeof N.buildingLocalToWorld === 'function') {
        // Align revealZ with interiors.js inner face (d = t => depth*0.5 - wt)
        const revealZ = rec.b.depth * 0.5 - rec.wt;
        const sw = spec.width || w;
        const pA = N.buildingLocalToWorld(rec.b, spec.lx - sw * 0.5, 0, revealZ);
        const pB = N.buildingLocalToWorld(rec.b, spec.lx + sw * 0.5, 0, revealZ);
        ax = pA[0]; az = pA[2];
        bx = pB[0]; bz = pB[2];
        cx = (ax + bx) * 0.5;
        cz = (az + bz) * 0.5;
        outX = rec.fx;
        outZ = rec.fz;
        w = sw;
        h = spec.height || h;
      } else {
        // Fallback from hingeX/hingeZ/closedYaw
        const ang = d.closedYaw || 0;
        const spanX = Math.cos(ang);
        const spanZ = Math.sin(ang);
        const fullW = (d.leaves === 2) ? w * 2.0 : w;
        ax = d.hingeX;
        az = d.hingeZ;
        bx = d.hingeX + spanX * fullW;
        bz = d.hingeZ + spanZ * fullW;
        cx = (ax + bx) * 0.5;
        cz = (az + bz) * 0.5;
        outX = d.nx !== undefined ? -d.nx : Math.sin(ang);
        outZ = d.nz !== undefined ? -d.nz : -Math.cos(ang);
      }

      const leafThickness = 0.07;
      const leafSpecs = [];
      if (Array.isArray(d.hinges) && d.hinges.length > 0) {
        for (let li = 0; li < d.hinges.length; li++) {
          const hs = d.hinges[li];
          const cy = Math.cos(hs.closedYaw || 0), sy = Math.sin(hs.closedYaw || 0);
          leafSpecs.push({
            hx: hs.x, hz: hs.z,
            a0x: cy, a0z: sy,
            n0x: outX, n0z: outZ,
            swing: hs.swing || -1,
            width: hs.width || (w / (d.leaves || 1))
          });
        }
      } else {
        const leavesN = d.leaves === 2 ? 2 : 1;
        const dxSpan = bx - ax, dzSpan = bz - az;
        const spanLen = Math.hypot(dxSpan, dzSpan) || w;
        const ux = dxSpan / spanLen, uz = dzSpan / spanLen;
        const lw = spanLen / leavesN;
        for (let li = 0; li < leavesN; li++) {
          const isFirst = li === 0;
          const a0x = isFirst ? ux : -ux, a0z = isFirst ? uz : -uz;
          const r90x = -a0z, r90z = a0x;
          const inDot = r90x * (-outX) + r90z * (-outZ);
          leafSpecs.push({
            hx: isFirst ? ax : bx,
            hz: isFirst ? az : bz,
            a0x, a0z,
            n0x: outX, n0z: outZ,
            swing: inDot >= 0 ? 1 : -1,
            width: lw
          });
        }
      }

      const leafOBBs = leafSpecs.map(ls => ({
        cx: ls.hx + ls.a0x * (ls.width * 0.5) + ls.n0x * (leafThickness * 0.5),
        cz: ls.hz + ls.a0z * (ls.width * 0.5) + ls.n0z * (leafThickness * 0.5),
        hx: ls.width * 0.5,
        hz: leafThickness * 0.5,
        rx: ls.a0x, rz: ls.a0z,
        fx: ls.n0x, fz: ls.n0z,
        y0, y1: y0 + h,
        rad: Math.hypot(ls.width * 0.5, leafThickness * 0.5)
      }));

      doorStates[d.id] = 0.0;
      const doorObj = {
        raw: d,
        id: d.id,
        buildingId: d.buildingId,
        label: d.label || (rec ? rec.displayName : '室内大厅'),
        y0,
        y1: y0 + h,
        width: w,
        height: h,
        wallThickness,
        interiorHeight,
        leafThickness,
        leafSpecs,
        leafOBBs,
        leaves: d.leaves || 1,
        ax, az, bx, bz,
        cx, cz,
        outX, outZ,
        inX: d.inX !== undefined ? d.inX : (cx - outX * 1.2),
        inZ: d.inZ !== undefined ? d.inZ : (cz - outZ * 1.2),
        outPtX: d.outX !== undefined ? d.outX : (cx + outX * 1.8),
        outPtZ: d.outZ !== undefined ? d.outZ : (cz + outZ * 1.8),
        handleX: cx,
        handleY: y0 + Math.min(1.15, h * 0.45),
        handleZ: cz,
        nx: d.nx !== undefined ? d.nx : -outX,
        nz: d.nz !== undefined ? d.nz : -outZ,
        open: 0.0,
        target: 0.0,
        autoCloseTimer: 0.0,
        bashedCooldown: 0.0,
        qaPinned: false
      };
      updateDoorDynamics(doorObj);
      doors.push(doorObj);
    }

    return { doors, doorStates };
  }

  // Merge all solid colliders (static world + interiors) into one fast collision world
  function createCollisionWorld(staticWorld, interiors, doorRuntime) {
    const wallColliders = [];
    const obbColliders = [];
    const circleColliders = [];

    const pushWallDedup = (src) => {
      if (!Array.isArray(src)) return;
      for (let i = 0; i < src.length; i++) {
        const w = src[i];
        if (!w) continue;
        const wy0 = w.y0 !== undefined ? w.y0 : -999;
        const wy1 = w.y1 !== undefined ? w.y1 : 999;
        let dup = false;
        for (let j = 0; j < wallColliders.length; j++) {
          const e = wallColliders[j];
          const ey0 = e.y0 !== undefined ? e.y0 : -999;
          const ey1 = e.y1 !== undefined ? e.y1 : 999;
          if (Math.abs(ey0 - wy0) > 0.10 || Math.abs(ey1 - wy1) > 0.10) continue;
          const sameDir = Math.hypot(e.ax - w.ax, e.az - w.az) < 0.08 && Math.hypot(e.bx - w.bx, e.bz - w.bz) < 0.08;
          const revDir = !sameDir && Math.hypot(e.ax - w.bx, e.az - w.bz) < 0.08 && Math.hypot(e.bx - w.ax, e.bz - w.az) < 0.08;
          if (sameDir || revDir) {
            if (!e.buildingId && w.buildingId) e.buildingId = w.buildingId;
            dup = true;
            break;
          }
        }
        if (!dup) wallColliders.push(w);
      }
    };

    const pushAll = (dst, src) => {
      if (!Array.isArray(src)) return;
      for (let i = 0; i < src.length; i++) {
        if (src[i]) dst.push(src[i]);
      }
    };

    pushWallDedup(staticWorld && staticWorld.wallColliders);
    pushWallDedup(interiors && interiors.wallColliders);

    // Add doorway lintel colliders above [d.y0 + d.height, d.y0 + interiorHeight] so camera sweeps hit headers without blocking walking players
    const runtimeDoors = doorRuntime && Array.isArray(doorRuntime.doors) ? doorRuntime.doors : [];
    for (let i = 0; i < runtimeDoors.length; i++) {
      const d = runtimeDoors[i];
      if (!d || d.interiorHeight <= d.height + 0.05) continue;
      const halfT = (d.wallThickness || 0.45) * 0.5;
      wallColliders.push({
        ax: d.ax + d.outX * halfT,
        az: d.az + d.outZ * halfT,
        bx: d.bx + d.outX * halfT,
        bz: d.bz + d.outZ * halfT,
        thick: d.wallThickness || 0.45,
        y0: d.y1,
        y1: d.y0 + d.interiorHeight,
        buildingId: d.buildingId,
        lintel: true
      });
    }

    pushAll(obbColliders, staticWorld && staticWorld.obbColliders);
    pushAll(obbColliders, interiors && interiors.obbColliders);
    pushAll(circleColliders, staticWorld && staticWorld.colliders);
    pushAll(circleColliders, interiors && interiors.colliders);

    // Precompute OBB orthonormal axes for fast push-out and raycast
    const obbs = obbColliders.map(o => {
      const y = o.yaw || 0;
      const rx = Math.cos(y), rz = Math.sin(y);
      const fx = Math.sin(y), fz = -Math.cos(y);
      return {
        cx: o.cx, cz: o.cz,
        hx: Math.max(0.05, o.hx || 0.5),
        hz: Math.max(0.05, o.hz || 0.5),
        rx, rz, fx, fz,
        y0: o.y0 !== undefined ? o.y0 : -999,
        y1: o.y1 !== undefined ? o.y1 : 999,
        rad: Math.hypot(o.hx || 0.5, o.hz || 0.5)
      };
    });

    const walls = wallColliders.map(w => {
      const abx = w.bx - w.ax;
      const abz = w.bz - w.az;
      const len2 = abx * abx + abz * abz;
      const len = Math.sqrt(len2) || 1e-6;
      const ux = len > 1e-5 ? abx / len : 1.0;
      const uz = len > 1e-5 ? abz / len : 0.0;
      const halfT = (w.thick !== undefined ? w.thick : 0.35) * 0.5;
      return {
        ax: w.ax, az: w.az,
        bx: w.bx, bz: w.bz,
        cx: (w.ax + w.bx) * 0.5,
        cz: (w.az + w.bz) * 0.5,
        ux, uz,
        vx: -uz, vz: ux,
        hx: len * 0.5,
        hz: halfT,
        abx, abz, len2, len,
        nx: -abz / len, nz: abx / len,
        halfT,
        lintel: !!w.lintel,
        minX: Math.min(w.ax, w.bx) - halfT,
        maxX: Math.max(w.ax, w.bx) + halfT,
        minZ: Math.min(w.az, w.bz) - halfT,
        maxZ: Math.max(w.az, w.bz) + halfT,
        y0: w.y0 !== undefined ? w.y0 : -999,
        y1: w.y1 !== undefined ? w.y1 : 999
      };
    });

    function pushOutSegment(px, pz, ax, az, abx, abz, len2, nx, nz, minDist) {
      let t = len2 > 1e-8 ? ((px - ax) * abx + (pz - az) * abz) / len2 : 0;
      t = clamp(t, 0, 1);
      const qx = ax + abx * t;
      const qz = az + abz * t;
      const dx = px - qx;
      const dz = pz - qz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= minDist * minDist) return null;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2);
        const push = minDist - d;
        return [px + (dx / d) * push, pz + (dz / d) * push, true];
      }
      return [px + nx * minDist, pz + nz * minDist, true];
    }

    function pushOutOBB(px, pz, o, radius) {
      const dx = px - o.cx;
      const dz = pz - o.cz;
      const bound = o.rad + radius;
      if (dx * dx + dz * dz > bound * bound) return null;
      const lx = dx * o.rx + dz * o.rz;
      const lz = dx * o.fx + dz * o.fz;
      const clx = clamp(lx, -o.hx, o.hx);
      const clz = clamp(lz, -o.hz, o.hz);
      const ex = lx - clx;
      const ez = lz - clz;
      const d2 = ex * ex + ez * ez;
      if (d2 >= radius * radius) return null;

      let nlx = lx, nlz = lz;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2);
        const push = radius - d;
        nlx = lx + (ex / d) * push;
        nlz = lz + (ez / d) * push;
      } else {
        // Center inside OBB: eject through nearest face
        const penX = o.hx - Math.abs(lx);
        const penZ = o.hz - Math.abs(lz);
        if (penX < penZ) {
          nlx = (lx >= 0 ? o.hx + radius : -(o.hx + radius));
        } else {
          nlz = (lz >= 0 ? o.hz + radius : -(o.hz + radius));
        }
      }
      return [o.cx + nlx * o.rx + nlz * o.fx, o.cz + nlx * o.rz + nlz * o.fz, true];
    }

    // Dynamic Streetcar (tram) live OBB collider (exact world_geometry.js:6548-6549 basis, skipped when mode === 'tram')
    const _tramOBB = {
      cx: 0, cz: 0,
      rx: 1, rz: 0, fx: 0, fz: -1,
      hx: 1.20, hz: 5.05,
      y0: -0.1, y1: 3.4,
      rad: Math.hypot(1.20, 5.05)
    };
    let _tramStateRef = null;
    function setTramState(st) {
      _tramStateRef = st || null;
    }
    function getLiveTramOBB() {
      if (!_tramStateRef || _tramStateRef.mode === 'tram') return null;
      const tp = safeTramPose(_tramStateRef.tramProgress || 0);
      if (!tp || !Number.isFinite(tp.x)) return null;
      const sy = Math.sin(tp.yaw), cy = Math.cos(tp.yaw);
      _tramOBB.cx = tp.x;
      _tramOBB.cz = tp.z;
      _tramOBB.rx = cy;
      _tramOBB.rz = sy;
      _tramOBB.fx = sy;
      _tramOBB.fz = -cy;
      _tramOBB.y0 = tp.y - 0.1;
      _tramOBB.y1 = tp.y + 3.4;
      return _tramOBB;
    }

    // Solve circle collision against ALL solid walls, closed doors, OBBs, dynamic tram, and circles (4 iterations)
    function resolveCircle(x, y, z, radius, height) {
      let px = x, pz = z;
      let hit = false;
      const py0 = y + 0.16;
      const py1 = y + (height || 1.85) - 0.08;
      const doors = doorRuntime ? doorRuntime.doors : [];
      const tramOBB = getLiveTramOBB();

      for (let iter = 0; iter < 4; iter++) {
        let iterHit = false;

        // 1. Wall segments
        for (let i = 0; i < walls.length; i++) {
          const w = walls[i];
          if (w.y1 <= py0 || w.y0 >= py1) continue;
          if (px < w.minX - radius || px > w.maxX + radius || pz < w.minZ - radius || pz > w.maxZ + radius) continue;
          const res = pushOutSegment(px, pz, w.ax, w.az, w.abx, w.abz, w.len2, w.nx, w.nz, radius + w.halfT);
          if (res) { px = res[0]; pz = res[1]; hit = true; iterHit = true; }
        }

        // 2. Closed doorway portal + dynamic rotated swung-leaf OBBs when open > 0
        for (let i = 0; i < doors.length; i++) {
          const d = doors[i];
          if (d.y1 <= py0 || d.y0 >= py1) continue;
          if (d.open < 0.55) {
            const abx = d.bx - d.ax, abz = d.bz - d.az;
            const len2 = abx * abx + abz * abz;
            const len = Math.sqrt(len2) || 1;
            const res = pushOutSegment(px, pz, d.ax, d.az, abx, abz, len2, -abz / len, abx / len, radius + 0.14);
            if (res) { px = res[0]; pz = res[1]; hit = true; iterHit = true; }
          }
          if (d.open > 0.005 && d.leafOBBs) {
            for (let li = 0; li < d.leafOBBs.length; li++) {
              const res = pushOutOBB(px, pz, d.leafOBBs[li], radius);
              if (res) { px = res[0]; pz = res[1]; hit = true; iterHit = true; }
            }
          }
        }

        // 3. OBB props & interior furniture
        for (let i = 0; i < obbs.length; i++) {
          const o = obbs[i];
          if (o.y1 <= py0 || o.y0 >= py1) continue;
          const res = pushOutOBB(px, pz, o, radius);
          if (res) { px = res[0]; pz = res[1]; hit = true; iterHit = true; }
        }

        // 3B. Dynamic Moving Streetcar (tram) OBB
        if (tramOBB && tramOBB.y1 > py0 && tramOBB.y0 < py1) {
          const res = pushOutOBB(px, pz, tramOBB, radius);
          if (res) { px = res[0]; pz = res[1]; hit = true; iterHit = true; }
        }

        // 4. Cylindrical trees, lamps, columns
        for (let i = 0; i < circleColliders.length; i++) {
          const c = circleColliders[i];
          if (!c || c.disabled || !(c.r > 0)) continue;
          if (c.y1 !== undefined && c.y1 <= py0) continue;
          if (c.y0 !== undefined && c.y0 >= py1) continue;
          const minR = (c.r || 0.4) + radius;
          const dx = px - c.x;
          const dz = pz - c.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < minR * minR) {
            if (d2 > 1e-8) {
              const d = Math.sqrt(d2);
              px = c.x + (dx / d) * minR;
              pz = c.z + (dz / d) * minR;
            } else {
              px = c.x + minR;
            }
            hit = true;
            iterHit = true;
          }
        }

        if (!iterHit) break;
      }

      return { x: px, z: pz, hit };
    }

    // True 3D slab intersection against an oriented box [cx, cz, rx, rz, fx, fz, hx, hz, y0, y1]
    function raycastOBB3D(ax, ay, az, dx, dy, dz, cx, cz, rx, rz, fx, fz, hx, hz, y0, y1, padU, padV, padY) {
      let tMin = 0.0;
      let tMax = 1.0;

      const yLo = y0 - padY;
      const yHi = y1 + padY;
      if (Math.abs(dy) < 1e-7) {
        if (ay < yLo || ay > yHi) return 2.0;
      } else {
        let ty1 = (yLo - ay) / dy;
        let ty2 = (yHi - ay) / dy;
        if (ty1 > ty2) { const tmp = ty1; ty1 = ty2; ty2 = tmp; }
        tMin = Math.max(tMin, ty1);
        tMax = Math.min(tMax, ty2);
        if (tMin > tMax) return 2.0;
      }

      const rox = ax - cx, roz = az - cz;
      const lox = rox * rx + roz * rz;
      const loz = rox * fx + roz * fz;
      const ldx = dx * rx + dz * rz;
      const ldz = dx * fx + dz * fz;

      const ex = hx + padU;
      if (Math.abs(ldx) < 1e-7) {
        if (lox < -ex || lox > ex) return 2.0;
      } else {
        let tx1 = (-ex - lox) / ldx;
        let tx2 = (ex - lox) / ldx;
        if (tx1 > tx2) { const tmp = tx1; tx1 = tx2; tx2 = tmp; }
        tMin = Math.max(tMin, tx1);
        tMax = Math.min(tMax, tx2);
        if (tMin > tMax) return 2.0;
      }

      const ez = hz + padV;
      if (Math.abs(ldz) < 1e-7) {
        if (loz < -ez || loz > ez) return 2.0;
      } else {
        let tz1 = (-ez - loz) / ldz;
        let tz2 = (ez - loz) / ldz;
        if (tz1 > tz2) { const tmp = tz1; tz1 = tz2; tz2 = tmp; }
        tMin = Math.max(tMin, tz1);
        tMax = Math.min(tMax, tz2);
        if (tMin > tMax) return 2.0;
      }

      return (tMin >= 0.0 && tMin <= 1.0) ? tMin : 2.0;
    }

    // True 3D slab intersection against a vertical cylinder [cx, cz, rad, y0, y1]
    function raycastCylinder3D(ax, ay, az, dx, dy, dz, cx, cz, rad, y0, y1, camRad) {
      let tMin = 0.0;
      let tMax = 1.0;

      const yLo = (y0 !== undefined ? y0 : -999) - camRad;
      const yHi = (y1 !== undefined ? y1 : 999) + camRad;
      if (Math.abs(dy) < 1e-7) {
        if (ay < yLo || ay > yHi) return 2.0;
      } else {
        let ty1 = (yLo - ay) / dy;
        let ty2 = (yHi - ay) / dy;
        if (ty1 > ty2) { const tmp = ty1; ty1 = ty2; ty2 = tmp; }
        tMin = Math.max(tMin, ty1);
        tMax = Math.min(tMax, ty2);
        if (tMin > tMax) return 2.0;
      }

      const fx = ax - cx, fz = az - cz;
      const a = dx * dx + dz * dz;
      const r2 = rad * rad;
      if (a < 1e-10) {
        return (fx * fx + fz * fz <= r2) ? tMin : 2.0;
      }
      const b = 2.0 * (fx * dx + fz * dz);
      const c = fx * fx + fz * fz - r2;
      const disc = b * b - 4.0 * a * c;
      if (disc < 0) return 2.0;
      const sq = Math.sqrt(disc);
      const tc1 = (-b - sq) / (2.0 * a);
      const tc2 = (-b + sq) / (2.0 * a);
      tMin = Math.max(tMin, tc1);
      tMax = Math.min(tMax, tc2);
      if (tMin > tMax) return 2.0;
      return (tMin >= 0.0 && tMin <= 1.0) ? tMin : 2.0;
    }

    // Swept 3D camera raycast from A=[ax,ay,az] to B=[bx,by,bz] returning safe fraction in [0, 1]
    function sweepCameraRay(ax, ay, az, bx, by, bz, camRad) {
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const minY = Math.min(ay, by) - camRad;
      const maxY = Math.max(ay, by) + camRad;
      let bestT = 1.0;

      // 1. Solid walls & doorway lintels (true 3D slab test!)
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        if (w.y1 < minY || w.y0 > maxY) continue;
        const padU = w.lintel ? 0.02 : camRad;
        const t = raycastOBB3D(ax, ay, az, dx, dy, dz, w.cx, w.cz, w.ux, w.uz, w.vx, w.vz, w.hx, w.hz, w.y0, w.y1, padU, camRad, camRad);
        if (t < bestT) bestT = t;
      }

      // 2. Closed doorway portal + dynamic rotated swung-leaf OBBs when open > 0
      const doors = doorRuntime ? doorRuntime.doors : [];
      for (let i = 0; i < doors.length; i++) {
        const d = doors[i];
        if (d.y1 < minY || d.y0 > maxY) continue;
        if (d.open < 0.55) {
          const ddx = d.bx - d.ax, ddz = d.bz - d.az;
          const dLen = Math.hypot(ddx, ddz) || 1.0;
          const ux = ddx / dLen, uz = ddz / dLen;
          const t = raycastOBB3D(
            ax, ay, az, dx, dy, dz,
            (d.ax + d.bx) * 0.5, (d.az + d.bz) * 0.5,
            ux, uz, -uz, ux,
            dLen * 0.5, 0.14, d.y0, d.y1,
            camRad, camRad, camRad
          );
          if (t < bestT) bestT = t;
        }
        if (d.open > 0.005 && d.leafOBBs) {
          for (let li = 0; li < d.leafOBBs.length; li++) {
            const lo = d.leafOBBs[li];
            const t = raycastOBB3D(
              ax, ay, az, dx, dy, dz,
              lo.cx, lo.cz, lo.rx, lo.rz, lo.fx, lo.fz,
              lo.hx, lo.hz, lo.y0, lo.y1,
              camRad, camRad, camRad
            );
            if (t < bestT) bestT = t;
          }
        }
      }

      // 3. OBB props & interior furniture
      for (let i = 0; i < obbs.length; i++) {
        const o = obbs[i];
        if (o.y1 < minY || o.y0 > maxY) continue;
        const t = raycastOBB3D(
          ax, ay, az, dx, dy, dz,
          o.cx, o.cz, o.rx, o.rz, o.fx, o.fz,
          o.hx, o.hz, o.y0, o.y1,
          camRad, camRad, camRad
        );
        if (t < bestT) bestT = t;
      }

      // 3B. Dynamic Moving Streetcar (tram) OBB
      const tramOBB = getLiveTramOBB();
      if (tramOBB && tramOBB.y1 >= minY && tramOBB.y0 <= maxY) {
        const t = raycastOBB3D(
          ax, ay, az, dx, dy, dz,
          tramOBB.cx, tramOBB.cz, tramOBB.rx, tramOBB.rz, tramOBB.fx, tramOBB.fz,
          tramOBB.hx, tramOBB.hz, tramOBB.y0, tramOBB.y1,
          camRad, camRad, camRad
        );
        if (t < bestT) bestT = t;
      }

      // 4. Substantial pillars / tree trunks with 3D y0/y1 bounds
      for (let i = 0; i < circleColliders.length; i++) {
        const c = circleColliders[i];
        if ((c.r || 0) < 0.55) continue;
        if (c.y1 !== undefined && c.y1 < minY) continue;
        if (c.y0 !== undefined && c.y0 > maxY) continue;
        const t = raycastCylinder3D(ax, ay, az, dx, dy, dz, c.x, c.z, c.r + camRad * 0.85, c.y0, c.y1, camRad);
        if (t < bestT) bestT = t;
      }

      return bestT;
    }

    return {
      walls,
      obbs,
      circleColliders,
      setTramState,
      getLiveTramOBB,
      resolveCircle,
      sweepCameraRay
    };
  }

  // Single authoritative First-Person view check (prevents FPV skull clipping across every cutscene/mode transition!)
  function computeIsFirstPerson(st) {
    if (!st) return false;
    if (st.titleMenuActive) return false;
    if (st.openingCutscene && st.openingCutscene.active) return false;
    if (st.finaleCutscene && st.finaleCutscene.active) return false;
    if (st.pianoSoloTimer > 0) return false;
    if (st.spyglass && st.spyglass.active) return false;
    if (st.qaCameraOverride) return false;
    if (st.killerCapturedTimer > 0) return false;
    if (st.dialogueCam && st.dialogueCam.blend > 0.20) return false;
    if (st.mode === 'walk' || st.mode === 'raven' || st.mode === 'glide' || st.mode === 'tram' || st.mode === 'cinema') return false;
    if (st.mode === 'gondola') return !!st.gondolaFirstPerson;
    if ((st.seated || st.hiding) && st.preSitMode === 'walk') return false;
    return st.mode === 'firstperson';
  }

    // Zero-GC live Player-vs-NPC capsule separation (>= 0.86m horizontal clearance for every humanoid NPC!)
  function enforceNpcClearance(state, npcManager, collisionWorld, playerRadius, playerHeight, minNpcDist) {
    if (!npcManager) return false;
    const list = (typeof npcManager.getColliders === 'function')
      ? npcManager.getColliders()
      : (typeof npcManager.getNPCs === 'function' ? npcManager.getNPCs() : null);
    if (!Array.isArray(list) || list.length === 0) return false;

    const minFloor = (minNpcDist !== undefined ? minNpcDist : 0.86);
    let pushed = false;
    for (let pass = 0; pass < 2; pass++) {
      let passPush = false;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (!c) continue;
        // Skip small ground cats (r < 0.22 or explicit cat flag)
        const rawR = (c.r !== undefined ? c.r : (c.radius !== undefined ? c.radius : 0.44));
        if (c.isCat || c.kind === 'cat' || (c.id && String(c.id).indexOf('cat_') === 0) || rawR < 0.22) continue;
        const ny = c.y0 !== undefined ? c.y0 : (c.y !== undefined ? c.y : state.py);
        if (Math.abs((state.py || 0) - ny) > 1.85) continue;
        const req = Math.max(minFloor, rawR + (playerRadius || 0.32));
        const dx = state.px - c.x;
        const dz = state.pz - c.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < req * req) {
          let ux, uz;
          if (d2 > 1e-6) {
            const d = Math.sqrt(d2);
            ux = dx / d;
            uz = dz / d;
          } else {
            // Exact overlap: push backward along player facing direction
            ux = -Math.sin(state.yaw || 0);
            uz = Math.cos(state.yaw || 0);
          }
          state.px = c.x + ux * (req + 0.01);
          state.pz = c.z + uz * (req + 0.01);
          pushed = true;
          passPush = true;
        }
      }
      if (!passPush) break;
      if (collisionWorld && typeof collisionWorld.resolveCircle === 'function') {
        const col = collisionWorld.resolveCircle(state.px, state.py, state.pz, playerRadius || 0.32, playerHeight || 1.85);
        state.px = col.x;
        state.pz = col.z;
      }
    }
    return pushed;
  }

  // Shared solid substepped movement solver (used by startOpenWorld, startPreview, and NOCTURNE_QA)
  function solveSolidMove(state, dx, dz, collisionWorld, bldgIndex, WATER_Y, playerRadius, playerHeight, npcManager) {
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-6) {
      if (npcManager) enforceNpcClearance(state, npcManager, collisionWorld, playerRadius, playerHeight, 0.82);
      return { moved: 0, blocked: false };
    }

    const steps = Math.max(1, Math.min(24, Math.ceil(dist / 0.16)));
    const sdx = dx / steps;
    const sdz = dz / steps;
    const startX = state.px;
    const startZ = state.pz;
    const worldLimit = typeof N.WORLD_BOUNDS === 'number' ? N.WORLD_BOUNDS : 492.0;
    let anyHit = false;

    const groundAt = (gx, gz, refY) => {
      const b = bldgIndex.findBuildingAt(gx, refY, gz);
      return b ? (b.oy + 0.02) : safeWalkableY(gx, gz, refY);
    };

    for (let s = 0; s < steps; s++) {
      let tx = clamp(state.px + sdx, -worldLimit, worldLimit);
      let tz = clamp(state.pz + sdz, -worldLimit, worldLimit);

      const col = collisionWorld.resolveCircle(tx, state.py, tz, playerRadius, playerHeight);
      tx = col.x;
      tz = col.z;
      if (col.hit) anyHit = true;

      const b = bldgIndex.findBuildingAt(tx, state.py + 0.5, tz);
      const gh = b ? (b.oy + 0.02) : safeWalkableY(tx, tz, state.py + 0.5);
      const validFloor = b ? true : (gh > WATER_Y + 0.08 && (gh - state.py) <= 0.85);

      if (validFloor) {
        state.px = tx;
        state.pz = tz;
        state.py = b ? gh : lerp(state.py, gh, 0.55);
      } else {
        const gx = groundAt(tx, state.pz, state.py + 0.5);
        const gz = groundAt(state.px, tz, state.py + 0.5);
        if (gx > WATER_Y + 0.08 && (gx - state.py) <= 0.85) {
          state.px = tx;
          state.py = lerp(state.py, gx, 0.55);
        } else if (gz > WATER_Y + 0.08 && (gz - state.py) <= 0.85) {
          state.pz = tz;
          state.py = lerp(state.py, gz, 0.55);
        }
        anyHit = true;
      }
      if (npcManager && enforceNpcClearance(state, npcManager, collisionWorld, playerRadius, playerHeight, 0.82)) {
        anyHit = true;
      }
    }

    const moved = Math.hypot(state.px - startX, state.pz - startZ);
    state.currentBuilding = bldgIndex.findBuildingAt(state.px, state.py + 0.5, state.pz);
    return { moved, blocked: anyHit && moved < dist * 0.45 };
  }

  // Shared 3D spring-arm camera solver (swept shoulder/boom down to 0.24m, actual camPos building probe, smooth ceiling clamp)
  function computeWalkCameraPose(state, collisionWorld, bldgIndex, WATER_Y, dt, yawOverride) {
    const yaw = yawOverride !== undefined ? yawOverride : state.yaw;
    const fwdX = Math.sin(yaw), fwdZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw), rightZ = Math.sin(yaw);

    const isIndoor = !!state.currentBuilding;
    state.indoorBlend += ((isIndoor ? 1.0 : 0.0) - state.indoorBlend) * Math.min(1.0, dt * 5.0);
    const isNave = state.currentBuilding && state.currentBuilding.b.interiorType === 'nave';

    const maxIndoorDist = isNave ? 4.8 : 3.0;
    const desiredDist = lerp(state.camDist, Math.min(state.camDist, maxIndoorDist), state.indoorBlend);
    const effShoulder = lerp(state.shoulderOffset, Math.min(state.shoulderOffset, isNave ? 0.55 : 0.36), state.indoorBlend);
    const targetFov = lerp(state.fovDeg, isNave ? 55 : 50, state.indoorBlend);
    state.smoothFovDeg += (targetFov - state.smoothFovDeg) * Math.min(1.0, dt * 5.0);

    // Step 1: Sweep shoulder offset from player chest so lookAt never crosses a wall or jamb
    const headX = state.px;
    const headY = state.py + state.lookOffsetY;
    const headZ = state.pz;
    const rawLookX = headX + rightX * effShoulder;
    const rawLookZ = headZ + rightZ * effShoulder;
    const shoulderT = collisionWorld.sweepCameraRay(headX, headY, headZ, rawLookX, headY, rawLookZ, 0.24);
    const safeShoulderT = shoulderT < 1.0 ? Math.max(0.0, shoulderT - 0.08) : 1.0;

    let lookX = lerp(headX, rawLookX, safeShoulderT);
    let lookY = headY;
    let lookZ = lerp(headZ, rawLookZ, safeShoulderT);

    // Step 2: 3D boom sweep; allow safeDist down to 0.24m and gracefully narrow shoulder when cramped
    const cp = Math.cos(state.pitch);
    const dirX = -fwdX * cp;
    const dirY = -Math.sin(state.pitch);
    const dirZ = -fwdZ * cp;
    const wantCamX = lookX + dirX * desiredDist;
    const wantCamY = lookY + dirY * desiredDist;
    const wantCamZ = lookZ + dirZ * desiredDist;

    const boomT = collisionWorld.sweepCameraRay(lookX, lookY, lookZ, wantCamX, wantCamY, wantCamZ, 0.26);
    let safeDist = desiredDist * (boomT < 1.0 ? Math.max(0.0, boomT - 0.04) : 1.0);

    if (safeDist < 1.1 && safeShoulderT > 0.05) {
      const narrowT = safeShoulderT * clamp((safeDist - 0.24) / 0.86, 0.15, 1.0);
      const nLookX = lerp(headX, rawLookX, narrowT);
      const nLookZ = lerp(headZ, rawLookZ, narrowT);
      const nBoomT = collisionWorld.sweepCameraRay(
        nLookX, lookY, nLookZ,
        nLookX + dirX * desiredDist, lookY + dirY * desiredDist, nLookZ + dirZ * desiredDist,
        0.26
      );
      const nSafeDist = desiredDist * (nBoomT < 1.0 ? Math.max(0.0, nBoomT - 0.04) : 1.0);
      lookX = nLookX;
      lookZ = nLookZ;
      safeDist = nSafeDist;
    }
    safeDist = Math.max(0.24, Math.min(desiredDist, safeDist));

    if (safeDist < state.smoothCamDist) {
      state.smoothCamDist = safeDist;
    } else {
      state.smoothCamDist += (safeDist - state.smoothCamDist) * Math.min(1.0, dt * 7.0);
    }

    const camX = lookX + dirX * state.smoothCamDist;
    const camZ = lookZ + dirZ * state.smoothCamDist;
    const rawCamY = lookY + dirY * state.smoothCamDist;

    // Probe camBldg at actual (camX, rawCamY, camZ); also guard indoor ceiling escape if player is inside
    let camBldg = bldgIndex.findBuildingAt(camX, rawCamY, camZ);
    if (!camBldg && state.currentBuilding && rawCamY > state.currentBuilding.oy) {
      const fallbackB = bldgIndex.findBuildingAt(camX, state.currentBuilding.oy + 0.5, camZ);
      if (fallbackB && fallbackB.id === state.currentBuilding.id) camBldg = fallbackB;
    }

    const camFloor = camBldg ? (camBldg.oy + 0.42) : Math.max(WATER_Y + 0.72, safeWalkableY(camX, camZ, state.py + 0.5) + 0.55);
    let camY = Math.max(camFloor, rawCamY);

    if (camBldg) {
      const ceilLimit = camBldg.oy + (camBldg.b.interiorHeight || 4.0) - 0.32;
      const softStart = ceilLimit - 0.35;
      if (camY > softStart && ceilLimit > camFloor + 0.4) {
        const over = camY - softStart;
        camY = softStart + 0.35 * (over / (over + 0.35));
      }
      if (camY > ceilLimit) camY = Math.max(camFloor, ceilLimit);
      if (lookY > ceilLimit - 0.15) lookY = Math.max(camFloor, ceilLimit - 0.15);
    }

    return { camX, camY, camZ, lookX, lookY, lookZ, fovDeg: state.smoothFovDeg, camBldg };
  }

  // ===========================================================================
  // 4. HERO SCENIC, DARK ALLEY & INTERIOR QA SPOT CONFIGS
  // ===========================================================================
  function resolveAlleySpotEntry(spotId) {
    const list = Array.isArray(N.ALLEY_SPOTS) ? N.ALLEY_SPOTS : [];
    if (list.length === 0) return null;
    const exact = list.find(s => s && s.id === spotId);
    if (exact) return exact;
    if (spotId === 'alley_sighs') {
      return list.find(s => s && /sigh|bridge_of_sighs|canal_alley|90_92/i.test(String(s.id || '')))
        || list.reduce((best, s) => {
          if (!s || !Number.isFinite(s.x) || !Number.isFinite(s.z)) return best;
          const d = Math.hypot(s.x + 90.0, s.z + 92.0);
          return (!best || d < best.d) ? { s, d } : best;
        }, null)?.s || null;
    }
    if (spotId === 'venice_rio') {
      return list.find(s => s && /venice_rio|rio|ponte/i.test(String(s.id || '') + ' ' + String(s.name || ''))) || null;
    }
    if (spotId === 'sottoportego') {
      return list.find(s => s && /sotto|tunnel|vault|arch/i.test(String(s.id || '') + ' ' + String(s.name || ''))) || null;
    }
    if (spotId === 'dark_alley') {
      return list.find(s => s && /dark_alley|canyon|labyrinth|old_town|alley/i.test(String(s.id || '')) && !/sigh|sotto/i.test(String(s.id || '')))
        || list.find(s => s && s.id !== 'alley_sighs')
        || list[0];
    }
    return null;
  }

  function probeAlleyEnclosure(px, py, pz, collisionWorld, isIndoor, out) {
    out.enclosure = 0.0;
    out.isSottoportego = false;
    out.corridorWidth = 99.0;
    if (isIndoor || !collisionWorld || typeof collisionWorld.sweepCameraRay !== 'function') return out;
    const probeY = py + 1.75;
    const maxR = 5.6;
    // Check 4 opposing axes: X, Z, +45deg, -45deg to detect narrow urban canyons cleanly at any orientation
    const dirs = [
      [1.0, 0.0],
      [0.0, 1.0],
      [0.7071, 0.7071],
      [0.7071, -0.7071]
    ];
    let minWidth = 99.0;
    let tightPairs = 0;
    for (let i = 0; i < dirs.length; i++) {
      const dx = dirs[i][0] * maxR;
      const dz = dirs[i][1] * maxR;
      const tPos = collisionWorld.sweepCameraRay(px, probeY, pz, px + dx, probeY, pz + dz, 0.12);
      const tNeg = collisionWorld.sweepCameraRay(px, probeY, pz, px - dx, probeY, pz - dz, 0.12);
      if (tPos < 0.96 && tNeg < 0.96) {
        const w = (tPos + tNeg) * maxR;
        if (w < minWidth) minWidth = w;
        if (w < 8.8) tightPairs++;
      }
    }
    // Check overhead vaulted stone ceiling (< 4.6m above eye -> sottoportego covered passage)
    const upT = collisionWorld.sweepCameraRay(px, probeY, pz, px, probeY + 4.4, pz, 0.12);
    const isSotto = upT < 0.94;
    let enc = 0.0;
    if (minWidth < 9.5) {
      enc = clamp(1.0 - (minWidth - 3.0) / 6.0, 0.0, 1.0);
      if (tightPairs >= 2) enc = clamp(enc + 0.14, 0.0, 1.0);
    }
    if (isSotto) {
      enc = clamp(Math.max(enc, 0.65) + 0.30, 0.0, 1.0);
    }
    out.enclosure = enc;
    out.isSottoportego = isSotto;
    out.corridorWidth = minWidth;
    return out;
  }

  function computeHeroSpotConfig(spotId, landmarks, interiors, bldgIndex, doorRuntime) {
    const plaza = findLandmark(landmarks, 'plaza');
    const piano = findLandmark(landmarks, 'piano');
    const bridge = findLandmark(landmarks, 'bridge');
    const conservatory = findLandmark(landmarks, 'conservatory');
    const abbey = findLandmark(landmarks, 'abbey');
    const woods = findLandmark(landmarks, 'woods');
    const cemetery = findLandmark(landmarks, 'cemetery');
    const harbor = findLandmark(landmarks, 'harbor');

    // Check authoritative interior spots exported by interiors.js (`cathedral_in`, `cafe_in`, `library_in`, `crypt_in`, etc.)
    const intSpots = (interiors && Array.isArray(interiors.spots)) ? interiors.spots : [];
    const matchedInterior = intSpots.find(s => s.id === spotId);
    if (matchedInterior) {
      const isNave = spotId === 'cathedral_in' || spotId === 'cathedral_altar' || spotId === 'cathedral_vault';
      const isCrypt = spotId === 'crypt_in' || spotId === 'lighthouse_in';
      return {
        mode: 'walk',
        px: matchedInterior.x,
        py: matchedInterior.y,
        pz: matchedInterior.z,
        yaw: matchedInterior.yaw !== undefined ? matchedInterior.yaw : 0,
        pitch: matchedInterior.pitch !== undefined ? matchedInterior.pitch : 0.02,
        camDist: isNave ? 4.4 : (isCrypt ? 2.1 : 2.55),
        shoulderOffset: isNave ? 0.55 : (isCrypt ? 0.25 : 0.35),
        fovDeg: isNave ? 56 : 52,
        lookOffsetY: 1.55,
        roseBurst: 0.0,
        isInteriorSpot: true,
        landmark: plaza
      };
    }

    // Fallback interior spot synthesis from BUILDINGS if interiors.spots hasn't populated a specific alias
    if (spotId === 'cathedral_in' || spotId === 'cafe_in' || spotId === 'library_in' || spotId === 'crypt_in') {
      const wantTypes = {
        cathedral_in: ['nave'],
        cafe_in: ['cafe'],
        library_in: ['library', 'music_salon', 'bookshop'],
        crypt_in: ['crypt']
      }[spotId];
      const rec = bldgIndex.list.find(r => r.b.enterable && wantTypes.includes(r.b.interiorType));
      if (rec) {
        const localZ = Math.max(0.5, rec.hd - rec.wt - 2.2);
        const pos = typeof N.buildingLocalToWorld === 'function'
          ? N.buildingLocalToWorld(rec.b, 0, 0.02, localZ)
          : [rec.ox + rec.fx * localZ, rec.oy + 0.02, rec.oz + rec.fz * localZ];
        const yaw = yawTowards(pos[0], pos[2], rec.ox, rec.oz);
        const isNave = spotId === 'cathedral_in';
        return {
          mode: 'walk',
          px: pos[0], py: pos[1], pz: pos[2],
          yaw,
          pitch: isNave ? 0.06 : 0.0,
          camDist: isNave ? 4.4 : 2.6,
          shoulderOffset: isNave ? 0.5 : 0.32,
          fovDeg: isNave ? 56 : 52,
          lookOffsetY: 1.55,
          roseBurst: 0.0,
          isInteriorSpot: true,
          landmark: plaza
        };
      }
    }

    // Street-into-lit-interior doorway hero spot (`?spot=doorway`)!
    if (spotId === 'doorway' && doorRuntime && doorRuntime.doors.length > 0) {
      // Prefer a warm Plaza Café / Music Salon / Cathedral doorway!
      let door = doorRuntime.doors.find(d => {
        const r = bldgIndex.byId[d.buildingId];
        return r && r.b.interiorType === 'cafe';
      }) || doorRuntime.doors.find(d => {
        const r = bldgIndex.byId[d.buildingId];
        return r && (r.b.interiorType === 'nave' || r.b.interiorType === 'music_salon' || r.b.interiorType === 'library');
      }) || doorRuntime.doors[0];

      const rec = bldgIndex.byId[door.buildingId];
      // Stand just outside the wet doorway threshold looking straight through the mid-swung/open door into the lit interior!
      const px = door.cx + door.outX * 2.45;
      const pz = door.cz + door.outZ * 2.45;
      const targetX = rec ? rec.ox : (door.cx - door.outX * 4.0);
      const targetZ = rec ? rec.oz : (door.cz - door.outZ * 4.0);
      const yaw = yawTowards(px, pz, targetX, targetZ);
      return {
        mode: 'walk',
        px, pz,
        yaw,
        pitch: 0.02,
        camDist: 3.5,
        shoulderOffset: 0.72,
        fovDeg: 54,
        lookOffsetY: 1.55,
        roseBurst: 0.15,
        openDoorId: door.id,
        openDoorVal: 0.72,
        landmark: plaza
      };
    }

    switch (spotId) {
      case 'plaza': {
        const px = plaza.x - 3.8;
        const pz = plaza.z + 10.5;
        const yaw = yawTowards(px, pz, -6.0, -32.0);
        return {
          mode: 'firstperson',
          px, pz,
          yaw,
          pitch: 0.08,
          camDist: 7.6,
          shoulderOffset: 1.55,
          fovDeg: 62,
          lookOffsetY: 1.68,
          roseBurst: 0.0,
          landmark: plaza
        };
      }
      case 'piano': {
        const pCenter = getPianoCenter();
        const px = pCenter[0] + 2.6;
        const pz = pCenter[2] + 10.2;
        const yaw = yawTowards(px, pz, pCenter[0] - 0.4, pCenter[2]);
        return {
          mode: 'walk',
          px, pz,
          yaw,
          pitch: 0.01,
          camDist: 6.0,
          shoulderOffset: 1.45,
          fovDeg: 55,
          lookOffsetY: 2.1,
          roseBurst: 0.28,
          landmark: piano
        };
      }
      case 'bridge': {
        const px = bridge.x - 16.0, pz = bridge.z + 12.0;
        const yaw = yawTowards(px, pz, bridge.x + 2.0, bridge.z - 2.0);
        return {
          mode: 'walk',
          px, pz,
          yaw,
          pitch: -0.06,
          camDist: 6.2,
          shoulderOffset: 2.1,
          fovDeg: 56,
          lookOffsetY: 2.1,
          roseBurst: 0.20,
          landmark: bridge
        };
      }
      case 'cemetery': {
        const cemTarget = N.CEMETERY_POS || N.ANGEL_MONUMENT_POS || [cemetery.x - 10.0, 38.0, cemetery.z + 8.0];
        const px = cemetery.x - 2.5;
        const pz = cemetery.z + 3.0;
        const yaw = yawTowards(px, pz, cemTarget[0] - 4.0, cemTarget[2] + 3.0);
        return {
          mode: 'walk',
          px, pz,
          yaw,
          pitch: -0.09,
          camDist: 6.2,
          shoulderOffset: 1.85,
          fovDeg: 56,
          lookOffsetY: 1.85,
          roseBurst: 0.28,
          landmark: cemetery
        };
      }
      case 'conservatory': {
        const cb = N.CONSERVATORY_BOUNDS || { cx: -50.0, cz: -265.0 };
        const rawTarget = N.ROSE_POS_1 || [cb.cx, 0.6, cb.cz];
        const cTarget = (Array.isArray(rawTarget) && Math.hypot(rawTarget[0] - conservatory.x, rawTarget[2] - conservatory.z) < 40.0)
          ? rawTarget
          : [cb.cx, 0.6, cb.cz];
        const px = conservatory.x - 1.5;
        const pz = conservatory.z + 4.0;
        const yaw = yawTowards(px, pz, cTarget[0], cTarget[2]);
        return {
          mode: 'walk',
          px, pz,
          yaw,
          pitch: 0.13,
          camDist: 7.8,
          shoulderOffset: 1.25,
          fovDeg: 61,
          lookOffsetY: 2.5,
          roseBurst: 0.30,
          landmark: conservatory
        };
      }
      case 'abbey': {
        const px = Number.isFinite(abbey && abbey.x) ? abbey.x : -285.0;
        const pz = Number.isFinite(abbey && abbey.z) ? abbey.z : -196.0;
        const abbeyRec = bldgIndex && bldgIndex.byId ? bldgIndex.byId['old_abbey'] : null;
        const tgtX = abbeyRec ? abbeyRec.ox : -302.0;
        const tgtZ = abbeyRec ? abbeyRec.oz : -210.0;
        const yaw = yawTowards(px, pz, tgtX, tgtZ);
        return {
          mode: 'firstperson',
          px,
          pz,
          yaw,
          pitch: 0.06,
          camDist: 6.4,
          shoulderOffset: 1.25,
          fovDeg: 62,
          lookOffsetY: 1.85,
          roseBurst: 0.18,
          alleyLabel: (abbey && abbey.name) ? abbey.name : '荒废古修道院与发条疗养院',
          landmark: abbey || plaza
        };
      }
      case 'woods': {
        const px = woods.x;
        const pz = woods.z;
        return {
          mode: 'walk',
          px, pz,
          yaw: woods.yaw !== undefined ? woods.yaw : -0.22,
          pitch: 0.05,
          camDist: 7.2,
          shoulderOffset: 1.15,
          fovDeg: 56,
          lookOffsetY: 2.1,
          roseBurst: 0.25,
          landmark: woods
        };
      }
      case 'harbor': {
        const px = harbor.x + 4.5;
        const pz = harbor.z + 0.5;
        const lh = N.LIGHTHOUSE_POS || [-145.0, 29.0, 355.0];
        const yaw = yawTowards(px, pz, lh[0] - 6.0, lh[2] - 6.0);
        return {
          mode: 'walk',
          px, pz,
          yaw,
          pitch: 0.05,
          camDist: 6.4,
          shoulderOffset: 1.45,
          fovDeg: 58,
          lookOffsetY: 2.1,
          roseBurst: 0.20,
          landmark: harbor
        };
      }
      case 'tram': {
        return {
          mode: 'tram',
          tramProgress: 0.015,
          yaw: Math.PI - 0.65,
          pitch: -0.07,
          camDist: 10.6,
          shoulderOffset: 0.0,
          fovDeg: 54,
          roseBurst: 0.20,
          landmark: harbor
        };
      }
      case 'belfry': {
        const bSpec = N.BELFRY_SPEC || { cx: -28.0, cz: -60.0, floorY: 39.34 };
        const px = (bSpec.cx !== undefined ? bSpec.cx : -28.0) - 0.15;
        const pz = (bSpec.cz !== undefined ? bSpec.cz : -60.0) + 2.52;
        const py = bSpec.floorY || 39.34;
        const yaw = 2.74;
        return {
          mode: 'walk',
          px,
          py,
          pz,
          yaw,
          pitch: -0.32,
          camDist: 1.35,
          shoulderOffset: 0.26,
          fovDeg: 78,
          lookOffsetY: 1.64,
          roseBurst: 0.22,
          landmark: plaza
        };
      }
      case 'gondola': {
        const gp = safeGondolaPose(0.0);
        return {
          mode: 'gondola',
          px: gp.x,
          py: gp.y + 0.56,
          pz: gp.z,
          gondolaT: 0.0,
          yaw: 0.0,
          pitch: -0.04,
          camDist: 7.4,
          shoulderOffset: 0.0,
          fovDeg: 54,
          roseBurst: 0.20,
          landmark: bridge
        };
      }
      case 'city_gate': {
        const lmGate = Array.isArray(landmarks) ? landmarks.find(l => l && l.id === 'city_gate') : null;
        const cp1 = (N.CHAPTER_CHECKPOINTS && N.CHAPTER_CHECKPOINTS[1]) || null;
        const px = (cp1 && Math.abs(cp1.z) > 200) ? cp1.x : (lmGate ? lmGate.x : 0.0);
        const pz = (cp1 && Math.abs(cp1.z) > 200) ? cp1.z : (lmGate ? lmGate.z : -324.0);
        const py = (cp1 && Math.abs(cp1.z) > 200 && Number.isFinite(cp1.y)) ? cp1.y : 0.28;
        return {
          mode: 'firstperson',
          px, py, pz,
          yaw: 0.0,
          pitch: 0.04,
          camDist: 5.5,
          shoulderOffset: 0.85,
          fovDeg: 62,
          lookOffsetY: 1.68,
          roseBurst: 0.0,
          alleyLabel: (lmGate && lmGate.name) ? lmGate.name : '北境城门值守哨卡',
          landmark: lmGate || plaza
        };
      }
      case 'venice_rio': {
        const s = resolveAlleySpotEntry('venice_rio');
        const px = (s && Number.isFinite(s.x)) ? s.x : 120.5;
        const pz = (s && Number.isFinite(s.z)) ? s.z : -18.0;
        const py = (s && Number.isFinite(s.y)) ? s.y : undefined;
        const yaw = (s && Number.isFinite(s.yaw)) ? s.yaw : 0.35;
        const pitch = (s && Number.isFinite(s.pitch)) ? s.pitch : 0.04;
        return {
          mode: 'firstperson',
          px, py, pz,
          yaw,
          pitch,
          camDist: 4.8,
          shoulderOffset: 0.55,
          fovDeg: 62,
          lookOffsetY: 1.68,
          roseBurst: 0.0,
          alleyLabel: (s && s.name) ? s.name : '诺克维亚水巷与低语石桥',
          landmark: bridge
        };
      }
      case 'alley_sighs': {
        const s = resolveAlleySpotEntry('alley_sighs');
        const px = (s && Number.isFinite(s.x)) ? s.x : -90.0;
        const pz = (s && Number.isFinite(s.z)) ? s.z : -92.0;
        const py = (s && Number.isFinite(s.y)) ? s.y : undefined;
        const yaw = (s && Number.isFinite(s.yaw)) ? s.yaw : 0.38;
        const pitch = (s && Number.isFinite(s.pitch)) ? s.pitch : 0.08;
        return {
          mode: 'firstperson',
          px, py, pz,
          yaw,
          pitch,
          camDist: 4.8,
          shoulderOffset: 0.55,
          fovDeg: 62,
          lookOffsetY: 1.68,
          roseBurst: 0.0,
          alleyLabel: (s && s.name) ? s.name : '阴暗暗巷与低语石桥',
          landmark: bridge
        };
      }
      case 'dark_alley': {
        const s = resolveAlleySpotEntry('dark_alley');
        const px = (s && Number.isFinite(s.x)) ? s.x : -102.0;
        const pz = (s && Number.isFinite(s.z)) ? s.z : -68.0;
        const py = (s && Number.isFinite(s.y)) ? s.y : undefined;
        const yaw = (s && Number.isFinite(s.yaw)) ? s.yaw : 0.0;
        const pitch = (s && Number.isFinite(s.pitch)) ? s.pitch : 0.04;
        return {
          mode: 'firstperson',
          px, py, pz,
          yaw,
          pitch,
          camDist: 4.2,
          shoulderOffset: 0.45,
          fovDeg: 62,
          lookOffsetY: 1.68,
          roseBurst: 0.0,
          alleyLabel: (s && s.name) ? s.name : '黑河幽深拱廊迷巷',
          landmark: bridge
        };
      }
      case 'sottoportego': {
        const s = resolveAlleySpotEntry('sottoportego');
        const px = (s && Number.isFinite(s.x)) ? s.x : -106.0;
        const pz = (s && Number.isFinite(s.z)) ? s.z : -82.0;
        const py = (s && Number.isFinite(s.y)) ? s.y : undefined;
        const yaw = (s && Number.isFinite(s.yaw)) ? s.yaw : 0.0;
        const pitch = (s && Number.isFinite(s.pitch)) ? s.pitch : 0.03;
        return {
          mode: 'firstperson',
          px, py, pz,
          yaw,
          pitch,
          camDist: 3.6,
          shoulderOffset: 0.35,
          fovDeg: 62,
          lookOffsetY: 1.68,
          roseBurst: 0.0,
          alleyLabel: (s && s.name) ? s.name : '拱廊石窟暗道',
          landmark: bridge
        };
      }
      default: {
        const dynAlley = resolveAlleySpotEntry(spotId);
        if (dynAlley && Number.isFinite(dynAlley.x) && Number.isFinite(dynAlley.z)) {
          return {
            mode: 'firstperson',
            px: dynAlley.x,
            py: Number.isFinite(dynAlley.y) ? dynAlley.y : undefined,
            pz: dynAlley.z,
            yaw: Number.isFinite(dynAlley.yaw) ? dynAlley.yaw : 0.0,
            pitch: Number.isFinite(dynAlley.pitch) ? dynAlley.pitch : 0.05,
            camDist: 4.4,
            shoulderOffset: 0.48,
            fovDeg: 62,
            lookOffsetY: 1.68,
            roseBurst: 0.0,
            alleyLabel: dynAlley.name || spotId,
            landmark: bridge
          };
        }
        const dynLm = Array.isArray(landmarks) ? landmarks.find(l => l && l.id === spotId) : null;
        if (dynLm && Number.isFinite(dynLm.x) && Number.isFinite(dynLm.z)) {
          return {
            mode: 'firstperson',
            px: dynLm.x,
            pz: dynLm.z,
            yaw: Number.isFinite(dynLm.yaw) ? dynLm.yaw : 0.0,
            pitch: Number.isFinite(dynLm.pitch) ? dynLm.pitch : 0.05,
            camDist: 6.4,
            shoulderOffset: 1.25,
            fovDeg: 60,
            lookOffsetY: 1.85,
            roseBurst: 0.15,
            alleyLabel: dynLm.name || spotId,
            landmark: dynLm
          };
        }
        return computeHeroSpotConfig('plaza', landmarks, interiors, bldgIndex, doorRuntime);
      }
    }
  }

  // ===========================================================================
  // 5. RAVENS & COMBINED EXTERIOR/INTERIOR SCENE LIGHT COLLECTOR
  // ===========================================================================
  function createRavens(ravenPerches) {
    const ravens = [];
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const rad = 18.0 + (i % 4) * 8.0;
      const baseY = 18.0 + (i % 5) * 4.5;
      ravens.push({
        kind: 'circling',
        ang, rad, baseY,
        x: 2.0 + Math.cos(ang) * rad,
        y: baseY,
        z: -24.0 + Math.sin(ang) * rad,
        yaw: Math.atan2(-Math.sin(ang), -Math.cos(ang)),
        pitch: 0.0,
        flying: true,
        perched: false,
        flyT: i * 0.7,
        flapPhase: i * 1.1,
        flapAmp: 0.72,
        headTurn: 0.0,
        scale: 0.95 + (i % 3) * 0.16
      });
    }
    const perches = Array.isArray(ravenPerches) ? ravenPerches : [];
    for (let i = 0; i < perches.length; i++) {
      const p = perches[i];
      const baseYaw = (i * 1.73) % (Math.PI * 2);
      ravens.push({
        kind: 'perched',
        x: p.x, y: p.y, z: p.z,
        homeX: p.x, homeY: p.y, homeZ: p.z,
        baseYaw,
        yaw: baseYaw,
        pitch: 0.0,
        flying: false,
        perched: true,
        flyT: 0,
        flapPhase: i * 0.9,
        flapAmp: 0.05,
        headTurn: 0.0,
        scale: 0.95 + (i % 2) * 0.15
      });
    }
    return ravens;
  }

  function updateRavens(ravens, dt, time, px, pz) {
    const invDt = 1.0 / Math.max(dt, 1e-4);
    const T_FLIGHT = 10.5;
    for (let i = 0; i < ravens.length; i++) {
      const rv = ravens[i];
      if (rv.kind === 'circling') {
        const prevX = rv.x, prevY = rv.y, prevZ = rv.z;
        rv.ang += dt * (0.26 + (i % 3) * 0.055);
        rv.x = 2.0 + Math.cos(rv.ang) * rv.rad;
        rv.z = -24.0 + Math.sin(rv.ang) * rv.rad;
        rv.y = rv.baseY + Math.sin(time * 0.95 + i) * 1.5;
        const vx = (rv.x - prevX) * invDt;
        const vy = (rv.y - prevY) * invDt;
        const vz = (rv.z - prevZ) * invDt;
        const horiz = Math.hypot(vx, vz);
        rv.yaw = horiz > 0.05 ? Math.atan2(vx, -vz) : Math.atan2(-Math.sin(rv.ang), -Math.cos(rv.ang));
        rv.pitch = clamp(-Math.atan2(vy, Math.max(0.15, horiz)), -0.55, 0.55);
        rv.flapAmp = clamp(0.58 + vy * 0.25, 0.28, 1.0);
        rv.headTurn = 0.0;
        rv.perched = false;
        rv.flying = true;
        rv.flapPhase += dt * (6.2 + (i % 3) * 0.8);
      } else {
        const dPlayer = Math.hypot(rv.x - px, rv.z - pz);
        if (!rv.flying && dPlayer < 13.0) {
          rv.flying = true;
          rv.flyT = 0;
        }
        if (rv.flying) {
          rv.flyT += dt;
          const u = Math.min(1.0, rv.flyT / T_FLIGHT);
          const phi0 = rv.baseYaw !== undefined ? rv.baseYaw : rv.yaw;
          const fwdX = Math.sin(phi0), fwdZ = -Math.cos(phi0);
          const rightX = Math.cos(phi0), rightZ = Math.sin(phi0);
          const turnSide = (i % 2 === 0 ? 1 : -1);
          const loopR = 11.5 + (i % 4) * 2.5;
          const theta = u * Math.PI * 2.0;

          // Smooth closed takeoff -> soaring orbit -> return-to-perch glide arc (zero pop/teleport!)
          const lat = (1.0 - Math.cos(theta)) * loopR * turnSide;
          const fwd = Math.sin(theta) * loopR * (1.0 + 0.16 * Math.sin(u * Math.PI));
          const nx = rv.homeX + rightX * lat + fwdX * fwd;
          const nz = rv.homeZ + rightZ * lat + fwdZ * fwd;
          const arc = Math.sin(u * Math.PI);
          const ny = rv.homeY + arc * (0.72 + 0.28 * arc) * (11.5 + (i % 3) * 2.5);

          const vx = (nx - rv.x) * invDt;
          const vy = (ny - rv.y) * invDt;
          const vz = (nz - rv.z) * invDt;
          const horiz = Math.hypot(vx, vz);
          if (horiz > 0.05) {
            rv.yaw = Math.atan2(vx, -vz);
          }
          rv.pitch = clamp(-Math.atan2(vy, Math.max(0.15, horiz)), -0.72, 0.72);
          // Climb fast -> soar/glide gently on return arc -> flare for landing
          rv.flapAmp = u < 0.40 ? 1.0 : (u < 0.86 ? 0.34 : 0.82);
          rv.headTurn = 0.0;
          rv.x = nx;
          rv.y = ny;
          rv.z = nz;
          rv.perched = false;
          rv.flapPhase += dt * (4.8 + 5.2 * rv.flapAmp);

          if (rv.flyT >= T_FLIGHT) {
            rv.flying = false;
            rv.perched = true;
            rv.x = rv.homeX;
            rv.y = rv.homeY;
            rv.z = rv.homeZ;
            rv.yaw = phi0;
            rv.pitch = 0.0;
            rv.flapAmp = 0.05;
            rv.headTurn = 0.0;
          }
        } else {
          rv.perched = true;
          rv.headTurn = Math.sin(time * 1.35 + i * 2.1) * 0.28 + Math.sin(time * 3.1 + i * 0.7) * 0.12;
          rv.yaw = (rv.baseYaw !== undefined ? rv.baseYaw : rv.yaw) + rv.headTurn * 0.35;
          rv.pitch = 0.04 * Math.sin(time * 1.6 + i * 1.3);
          rv.flapAmp = 0.04 + 0.03 * Math.max(0.0, Math.sin(time * 2.2 + i * 1.9));
          rv.flapPhase += dt * 0.8;
        }
      }
    }
  }

  const _ravenOut = [];
  const _ravenFlying = [];
  const _ravenCircling = [];
  const _ravenPerched = [];

  function selectActiveRavens(ravens, px, pz) {
    if (ravens.length <= 24) return ravens;
    _ravenOut.length = 0;
    _ravenFlying.length = 0;
    _ravenCircling.length = 0;
    _ravenPerched.length = 0;

    for (let i = 0; i < ravens.length; i++) {
      const rv = ravens[i];
      if (rv.kind === 'circling') {
        _ravenCircling.push(rv);
      } else {
        const dx = rv.x - px, dz = rv.z - pz;
        rv._d2 = dx * dx + dz * dz;
        if (rv.flying) _ravenFlying.push(rv);
        else _ravenPerched.push(rv);
      }
    }

    // 1. NEVER evict actively flying ravens mid-flight!
    if (_ravenFlying.length > 24) {
      _ravenFlying.sort((a, b) => a._d2 - b._d2);
    }
    for (let i = 0; i < _ravenFlying.length && _ravenOut.length < 24; i++) {
      _ravenOut.push(_ravenFlying[i]);
    }

    // 2. Circling ambient ravens (up to 8, respecting 24 total cap)
    for (let i = 0; i < _ravenCircling.length && i < 8 && _ravenOut.length < 24; i++) {
      _ravenOut.push(_ravenCircling[i]);
    }

    // 3. Nearest perched ravens fill remaining slots
    _ravenPerched.sort((a, b) => a._d2 - b._d2);
    for (let i = 0; i < _ravenPerched.length && _ravenOut.length < 24; i++) {
      _ravenOut.push(_ravenPerched[i]);
    }
    return _ravenOut;
  }

  // Pre-allocated zero-GC scratch arrays & pooled light entries for per-frame collection
  const _lightsScratch = [];
  const _allConesScratch = [];
  const _playerLightScratch = { x: 0, y: 0, z: 0, r: 1.65, g: 1.16, b: 0.56, radius: 27.0, indoor: false, buildingId: undefined, isPlayerLantern: true };
  const _playerBeamLightScratch = { x: 0, y: 0, z: 0, r: 1.48, g: 1.04, b: 0.52, radius: 26.5, indoor: false, buildingId: undefined, isPlayerBeam: true };
  const _tramHeadLightScratch = { x: 0, y: 0, z: 0, r: 1.65, g: 1.18, b: 0.56, radius: 28.0 };
  const _tramCabinLightScratch = { x: 0, y: 0, z: 0, r: 1.25, g: 0.85, b: 0.40, radius: 18.0 };
  const _gondolaActiveLightScratch = { x: 0, y: 0, z: 0, r: 1.85, g: 1.28, b: 0.52, radius: 22.0 };
  const _gondolaLanternPool = [];
  const _pianoKeyLightScratch = { x: 0, y: 0, z: 0, r: 0.78, g: 0.94, b: 1.22, radius: 13.5 };
  const _rotundaModLightScratch = { x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, radius: 18.0 };
  const _bellPulseLightScratch = { x: -28.0, y: 42.6, z: -60.0, r: 0, g: 0, b: 0, radius: 24.0 };

  function collectSceneLights(staticLights, interiorLights, shrineLights, state, tramPose, character, currentBuilding, gondolaLanterns, audio, extra) {
    const out = _lightsScratch;
    out.length = 0;

    // 1. Protagonist lantern light from articulated character.js (suppressed when hiding, raven, or tram; dimmed to tiny smoldering ember in X stealth!)
    if (state.mode !== 'tram' && state.mode !== 'raven' && state.mode !== 'glide' && !state.hiding) {
      const ll = (character && typeof character.getLanternLight === 'function') ? character.getLanternLight() : null;
      if (ll && Number.isFinite(ll.x)) {
        _playerLightScratch.x = ll.x;
        _playerLightScratch.y = ll.y;
        _playerLightScratch.z = ll.z;
        _playerLightScratch.r = ll.r;
        _playerLightScratch.g = ll.g;
        _playerLightScratch.b = ll.b;
        _playerLightScratch.radius = (typeof ll.radius === 'number') ? (state.stealth ? ll.radius : Math.max(ll.radius, 26.5)) : (state.stealth ? 1.5 : 27.0);
      } else {
        const rightX = Math.cos(state.yaw), rightZ = Math.sin(state.yaw);
        const fwdX = Math.sin(state.yaw), fwdZ = -Math.cos(state.yaw);
        _playerLightScratch.x = state.px + rightX * 0.42 + fwdX * 0.35;
        _playerLightScratch.y = state.py + (state.stealth ? 0.96 : 1.38);
        _playerLightScratch.z = state.pz + rightZ * 0.42 + fwdZ * 0.35;
        _playerLightScratch.r = state.stealth ? 0.12 : 1.72;
        _playerLightScratch.g = state.stealth ? 0.032 : 1.20;
        _playerLightScratch.b = state.stealth ? 0.014 : 0.56;
        _playerLightScratch.radius = state.stealth ? 1.25 : 27.0;
      }
      const ls = (extra && extra.lanternState) ? extra.lanternState : null;
      if (ls && (ls.active || (ls.flare01 || 0) > 0.001)) {
        if (typeof ls.lightRadius === 'number') {
          _playerLightScratch.radius = state.stealth ? ls.lightRadius : Math.max(ls.lightRadius, 26.5);
        }
        const mul = (typeof ls.lightMul === 'number') ? ls.lightMul : 1.0;
        const fl = clamp(ls.flare01 || 0, 0, 1);
        if (fl > 0.01) {
          const baseR = Math.max(_playerLightScratch.r, 1.55);
          const baseG = Math.max(_playerLightScratch.g, 1.12);
          const baseB = Math.max(_playerLightScratch.b, 0.56);
          _playerLightScratch.r = lerp(baseR, 1.65, fl) * mul;
          _playerLightScratch.g = lerp(baseG, 1.48, fl) * mul;
          _playerLightScratch.b = lerp(baseB, 1.22, fl) * mul;
        } else {
          _playerLightScratch.r *= mul;
          _playerLightScratch.g *= mul;
          _playerLightScratch.b *= mul;
        }
      }
      _playerLightScratch.isPlayerLantern = true;
      _playerLightScratch.indoor = !!currentBuilding;
      _playerLightScratch.buildingId = currentBuilding ? currentBuilding.id : undefined;
      if (_playerLightScratch.radius > 0.1) out.push(_playerLightScratch);

      // Forward-projected road & alley fill light when lantern is ON (makes streets & trash bins crystal clear 20m+ ahead!)
      if (!state.stealth && _playerLightScratch.radius > 4.0) {
        const fwdX = Math.sin(state.yaw), fwdZ = -Math.cos(state.yaw);
        const reach = currentBuilding ? 2.6 : 4.8;
        _playerBeamLightScratch.x = state.px + fwdX * reach;
        _playerBeamLightScratch.y = state.py + (currentBuilding ? 1.68 : 2.05);
        _playerBeamLightScratch.z = state.pz + fwdZ * reach;
        _playerBeamLightScratch.r = 1.48;
        _playerBeamLightScratch.g = 1.05;
        _playerBeamLightScratch.b = 0.52;
        _playerBeamLightScratch.radius = currentBuilding ? 20.5 : 27.5;
        _playerBeamLightScratch.indoor = !!currentBuilding;
        _playerBeamLightScratch.buildingId = currentBuilding ? currentBuilding.id : undefined;
        _playerBeamLightScratch.isPlayerBeam = true;
        out.push(_playerBeamLightScratch);
      }
    }

    // 1B. Held candle & Killer storm-lantern lights
    if (extra && extra.worldInteractions && typeof extra.worldInteractions.getLights === 'function') {
      extra.worldInteractions.getLights(out);
    }
    if (extra && extra.killerActive && extra.killerAI && typeof extra.killerAI.getLights === 'function') {
      extra.killerAI.getLights(out);
    }

    // 2. Vintage Midnight Tram headlamp + interior cabin glow
    _tramHeadLightScratch.x = tramPose.x + Math.sin(tramPose.yaw) * 4.8;
    _tramHeadLightScratch.y = tramPose.y + 1.65;
    _tramHeadLightScratch.z = tramPose.z - Math.cos(tramPose.yaw) * 4.8;
    out.push(_tramHeadLightScratch);

    _tramCabinLightScratch.x = tramPose.x;
    _tramCabinLightScratch.y = tramPose.y + 2.2;
    _tramCabinLightScratch.z = tramPose.z;
    out.push(_tramCabinLightScratch);

    // 3. Gondola canal lanterns (if exported by staticWorld.gondolaLanterns, with wave bobbing & active cruise lantern)
    if (state.mode === 'gondola' && state.gondolaPose) {
      const gp = state.gondolaPose;
      const cY = Math.cos(gp.yaw || 0), sY = Math.sin(gp.yaw || 0);
      _gondolaActiveLightScratch.x = gp.x + 0.18 * cY - 3.15 * sY;
      _gondolaActiveLightScratch.y = gp.y + 0.96;
      _gondolaActiveLightScratch.z = gp.z + 0.18 * sY + 3.15 * cY;
      out.push(_gondolaActiveLightScratch);
    }
    if (Array.isArray(gondolaLanterns) && gondolaLanterns.length > 0) {
      const t = state.time || 0;
      const mooredIdx = (N.GONDOLA_DOCK && typeof N.GONDOLA_DOCK.mooredIdx === 'number') ? N.GONDOLA_DOCK.mooredIdx : 3;
      while (_gondolaLanternPool.length < gondolaLanterns.length) {
        _gondolaLanternPool.push({ x: 0, y: 0, z: 0, r: 1.55, g: 1.08, b: 0.44, radius: 16.0 });
      }
      for (let i = 0; i < gondolaLanterns.length; i++) {
        const gl = gondolaLanterns[i];
        if (!gl) continue;
        if (state.mode === 'gondola' && i === mooredIdx) continue;
        const gx = gl.x !== undefined ? gl.x : (gl.pos ? gl.pos[0] : 0);
        const gy = gl.y !== undefined ? gl.y : (gl.pos ? gl.pos[1] : -0.45);
        const gz = gl.z !== undefined ? gl.z : (gl.pos ? gl.pos[2] : 0);
        const bob = Math.sin(t * 1.45 + (gl.phase !== undefined ? gl.phase : i * 1.37)) * 0.055;
        const slot = _gondolaLanternPool[i];
        slot.x = gx;
        slot.y = gy + bob;
        slot.z = gz;
        slot.r = gl.r !== undefined ? gl.r : 1.55;
        slot.g = gl.g !== undefined ? gl.g : 1.08;
        slot.b = gl.b !== undefined ? gl.b : 0.44;
        slot.radius = gl.radius !== undefined ? gl.radius : 16.0;
        out.push(slot);
      }
    }

    // 4. Chopin Rotunda piano key-light energy modulation from fftData / audio.getEnergy()
    let pianoEnergy = 0.0;
    if (audio && typeof audio.getEnergy === 'function') {
      const en = audio.getEnergy();
      pianoEnergy = clamp(en.piano * 0.65 + en.spectrumAvg * 0.55, 0.0, 1.5);
    } else if (audio && audio.fftData && audio.fftData.length > 0) {
      let sum = 0;
      const len = Math.min(audio.fftData.length, 64);
      for (let i = 0; i < len; i++) sum += audio.fftData[i];
      pianoEnergy = clamp((sum / (len * 255)) * 1.1, 0.0, 1.5);
    }
    const pianoMod = 0.92 + pianoEnergy * 0.58;
    const pCenter = getPianoCenter();
    const pPos = Array.isArray(N.PIANO_POS) ? N.PIANO_POS : pCenter;
    _pianoKeyLightScratch.x = pPos[0];
    _pianoKeyLightScratch.y = pPos[1] + 1.45;
    _pianoKeyLightScratch.z = pPos[2];
    _pianoKeyLightScratch.r = 0.78 * pianoMod;
    _pianoKeyLightScratch.g = 0.94 * pianoMod;
    _pianoKeyLightScratch.b = 1.22 * pianoMod;
    _pianoKeyLightScratch.radius = 13.5 + pianoEnergy * 4.5;
    out.push(_pianoKeyLightScratch);

    // 4B. Belfry Great Bronze Bell warm golden acoustic light pulse
    if (state.bellRingEnergy > 0.02) {
      const e = clamp(state.bellRingEnergy, 0.0, 1.0);
      const pulse = 0.78 + 0.22 * Math.sin(state.bellRingPhase || 0.0);
      const bSpec = N.BELFRY_SPEC || { cx: -28.0, cz: -60.0, floorY: 39.34 };
      _bellPulseLightScratch.x = bSpec.cx;
      _bellPulseLightScratch.y = (bSpec.floorY || 39.34) + 3.25;
      _bellPulseLightScratch.z = bSpec.cz;
      _bellPulseLightScratch.r = 2.35 * e * pulse;
      _bellPulseLightScratch.g = 1.75 * e * pulse;
      _bellPulseLightScratch.b = 0.68 * e * pulse;
      _bellPulseLightScratch.radius = 20.0 + e * 14.0;
      out.push(_bellPulseLightScratch);
    }

    // 5. Lit shrines + interior lights + exterior world lights (modulate Rotunda key-light non-destructively)
    if (Array.isArray(shrineLights)) {
      for (let i = 0; i < shrineLights.length; i++) out.push(shrineLights[i]);
    }
    if (Array.isArray(interiorLights)) {
      for (let i = 0; i < interiorLights.length; i++) out.push(interiorLights[i]);
    }
    if (Array.isArray(staticLights)) {
      let usedMod = false;
      for (let i = 0; i < staticLights.length; i++) {
        const L = staticLights[i];
        if (!usedMod && L && !L.indoor && Math.hypot(L.x - pCenter[0], L.z - pCenter[2]) < 3.6 && L.b >= L.r) {
          usedMod = true;
          _rotundaModLightScratch.x = L.x;
          _rotundaModLightScratch.y = L.y;
          _rotundaModLightScratch.z = L.z;
          _rotundaModLightScratch.r = L.r * pianoMod;
          _rotundaModLightScratch.g = L.g * pianoMod;
          _rotundaModLightScratch.b = L.b * pianoMod;
          _rotundaModLightScratch.radius = (L.radius || 18.0) + pianoEnergy * 3.0;
          out.push(_rotundaModLightScratch);
        } else {
          out.push(L);
        }
      }
    }
    return out;
  }

  // Build combined dynamic vertex stream:
  // [worldDynamic + doors + (tp character) + <=28m NPCs] -> shadowFarDynVertCount, then [28m..75m NPCs] and [fpViewmodel]
  const _combinedResScratch = {
    verts: null,
    vertCount: 0,
    fpViewVertOffset: 0,
    fpViewVertCount: 0,
    shadowFarDynVertCount: 0,
    tramPose: null
  };

  function buildCombinedDynamicStream(state, activeRavens, fftData, doorStates, character, dynBufRef, npcManager, camPos, currentBuilding, fovDeg, isFirstPersonExplicit, extra) {
    const hasCharacter = !!(character && typeof character.writeVerts === 'function');
    const isFP = (isFirstPersonExplicit !== undefined) ? !!isFirstPersonExplicit : computeIsFirstPerson(state);
    // Tell world_geometry.js NOT to draw the legacy protagonist when character.js is active, in FP, or in raven!
    state.showPlayer = !hasCharacter && !isFP && !state.hidePlayer && (state.mode !== 'raven' && state.mode !== 'glide' && state.mode !== 'tram' && state.mode !== 'cinema' && state.mode !== 'gondola');

    let buf = dynBufRef.buf;
    const dynRes = N.buildDynamicVerts(state, activeRavens, fftData, buf);
    if (dynRes && dynRes.verts) buf = dynRes.verts;
    let floatCursor = (dynRes && typeof dynRes.vertCount === 'number') ? dynRes.vertCount * 18 : 0;
    const tramPose = (dynRes && dynRes.tramPose) ? dynRes.tramPose : safeTramPose(state.tramProgress);

    const ensureCap = (needFloats) => {
      if (buf.length < needFloats) {
        const next = new Float32Array(Math.max(needFloats + 120000, Math.ceil(buf.length * 1.5)));
        next.set(buf.subarray(0, floatCursor));
        buf = next;
      }
    };

    // 1. Append animated hinged door leaves
    if (typeof N.writeDoorVerts === 'function' && doorStates) {
      ensureCap(floatCursor + Math.max(180000, (N.doorVertFloatsMax || 0) + 16384));
      const written = N.writeDoorVerts(doorStates, buf, floatCursor);
      if (typeof written === 'number' && written > 0) floatCursor += written;
    }

    // 1B. Append world_interactions props/projectiles/shards (pass isFP + camPos/camFwd for 60m frustum culling & 1P bin occlusion skip)
    if (extra && extra.worldInteractions && typeof extra.worldInteractions.writeVerts === 'function') {
      ensureCap(floatCursor + (extra.worldInteractions.maxFloats || 60000) + 16384);
      const wiWritten = extra.worldInteractions.writeVerts(buf, floatCursor, isFP, camPos, extra.camFwd || null);
      if (typeof wiWritten === 'number' && wiWritten > 0) floatCursor += wiWritten;
    }

    // 1C. Append Killer AI 2.15m rig + dragging sparks when active
    if (extra && extra.killerActive && extra.killerAI && typeof extra.killerAI.writeVerts === 'function') {
      ensureCap(floatCursor + (extra.killerAI.maxFloats || 260000) + 16384);
      const kWritten = extra.killerAI.writeVerts(buf, floatCursor);
      if (typeof kWritten === 'number' && kWritten > 0) floatCursor += kWritten;
    }

    // 1D. Append Playable 3D Raven + wingtip vortex trails when mode === 'raven'
    if (state.mode === 'raven' && extra && extra.playerRaven && typeof extra.playerRaven.writeVerts === 'function') {
      ensureCap(floatCursor + (extra.playerRaven.maxFloats || 240000) + 24000);
      const rWritten = extra.playerRaven.writeVerts(buf, floatCursor);
      if (typeof rWritten === 'number' && rWritten > 0) floatCursor += rWritten;
      if (typeof extra.writeWingtipTrails === 'function') {
        const tWritten = extra.writeWingtipTrails(buf, floatCursor);
        if (typeof tWritten === 'number' && tWritten > 0) floatCursor += tWritten;
      }
    } else if (!isFP && state.mode !== 'raven' && state.ravenMorphBurstT > 0.005 && extra && typeof extra.writeMorphBurstFeathers === 'function') {
      ensureCap(floatCursor + 8192);
      const fWritten = extra.writeMorphBurstFeathers(buf, floatCursor);
      if (typeof fWritten === 'number' && fWritten > 0) floatCursor += fWritten;
    }

    // 2. Append third-person character ONLY when strictly NOT first-person, NOT raven, and NOT hidden
    const shouldRenderCharacter = hasCharacter && !state.hidePlayer && state.mode !== 'raven' && state.mode !== 'glide' && state.mode !== 'tram' && state.mode !== 'cinema' && state.mode !== 'gondola';
    if (shouldRenderCharacter && !isFP) {
      const charNeed = Math.max(420000, (character.maxFloats || 380000) + 16384);
      ensureCap(floatCursor + charNeed);
      const written = character.writeVerts(buf, floatCursor, false);
      if (typeof written === 'number' && written > 0) floatCursor += written;
    }

    // 3. Append articulated NPCs (<=28m near NPCs first, then 28m..75m NPCs)
    let shadowFarDynVertCount = Math.floor(floatCursor / 18);
    if (npcManager && typeof npcManager.writeVerts === 'function') {
      const npcStartFloats = floatCursor;
      const npcNeed = Math.max(340000, (npcManager.maxFloats || 324000) + 16384);
      ensureCap(floatCursor + npcNeed);
      const npcRes = npcManager.writeVerts(buf, floatCursor, camPos, currentBuilding, fovDeg);
      if (npcRes && typeof npcRes.floatsWritten === 'number' && npcRes.floatsWritten > 0) {
        const nearEnd = (typeof npcRes.shadowNearEndFloats === 'number') ? npcRes.shadowNearEndFloats : npcRes.floatsWritten;
        shadowFarDynVertCount = Math.floor((npcStartFloats + nearEnd) / 18);
        floatCursor += npcRes.floatsWritten;
      }
    }

    // 4. Append first-person handheld viewmodel ONLY when strictly isFP === true (0 TP head/body tris!)
    let fpViewVertOffset = 0;
    let fpViewVertCount = 0;
    if (shouldRenderCharacter && isFP) {
      const charStartVert = Math.floor(floatCursor / 18);
      const charNeed = Math.max(64000, (character.maxFloats || 380000) + 16384);
      ensureCap(floatCursor + charNeed);
      const written = character.writeVerts(buf, floatCursor, true);
      if (typeof written === 'number' && written > 0) {
        floatCursor += written;
        fpViewVertOffset = charStartVert;
        fpViewVertCount = Math.floor(written / 18);
      }
    }

    dynBufRef.buf = buf;
    _combinedResScratch.verts = buf;
    _combinedResScratch.vertCount = Math.floor(floatCursor / 18);
    _combinedResScratch.fpViewVertOffset = fpViewVertOffset;
    _combinedResScratch.fpViewVertCount = fpViewVertCount;
    _combinedResScratch.shadowFarDynVertCount = shadowFarDynVertCount;
    _combinedResScratch.tramPose = tramPose;
    return _combinedResScratch;
  }

  // Helper to build static world + interiors + render engine consistently across Full & Preview modes
  function initWorldSubsystems(gl, canvas) {
    const textures = N.createPBRTextures(gl);
    const staticWorld = N.buildStaticWorld();
    const interiors = (typeof N.buildInteriors === 'function') ? (N.buildInteriors(staticWorld) || {}) : {};

    // Attach interior geometry/chunks onto staticWorld so render_engine can read from either arg or staticWorld
    // (glassVerts is concatenated once inside render_engine.js from sw.glassVerts + intSrc.glassVerts)
    if (interiors.interiorVerts) staticWorld.interiorVerts = interiors.interiorVerts;
    if (interiors.interiorChunks) staticWorld.interiorChunks = interiors.interiorChunks;

    const engine = N.createRenderEngine(gl, canvas, textures, staticWorld, interiors);
    const bldgIndex = buildBuildingIndex(N.BUILDINGS || staticWorld.buildings || []);
    const doorRuntime = buildDoorRuntime(interiors.doors || [], bldgIndex);
    const collisionWorld = createCollisionWorld(staticWorld, interiors, doorRuntime);
    const character = (typeof N.createCharacter === 'function') ? N.createCharacter() : null;

    return { textures, staticWorld, interiors, engine, bldgIndex, doorRuntime, collisionWorld, character };
  }

  // ===========================================================================
  // 6. FULL OPEN-WORLD APPLICATION (`nocturne_open_world.html`)
  // ===========================================================================
  N.startOpenWorld = function startOpenWorld() {
    const canvas = document.getElementById('worldCanvas');
    if (!canvas) return;

    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true
    });
    if (!gl) {
      const banner = document.getElementById('regionQuote');
      if (banner) banner.textContent = '当前浏览器不支持 WebGL2，请使用新版 Chrome / Edge / Safari 体验。';
      return;
    }

    const params = new URLSearchParams(window.location.search || '');
    const spotParam = (params.get('spot') || '').toLowerCase().trim();
    const modeParam = (params.get('mode') || '').toLowerCase().trim();
    const qaMode = params.get('qa') === '1' || params.get('qa') === 'true';
    const qualityParam = (params.get('quality') || '').toLowerCase().trim();
    const rscaleParam = (params.get('rscale') || '').toLowerCase().trim();

    const WATER_Y = typeof N.WATER_Y === 'number' ? N.WATER_Y : -1.25;
    const LANDMARKS = getLandmarks();

    // Initialize all Round 5-10 AAA subsystems (24-layer scanned CC0 + procedural PBR, World, Interiors, Character, RenderEngine)
    const {
      textures,
      staticWorld,
      interiors,
      engine,
      bldgIndex,
      doorRuntime,
      collisionWorld,
      character
    } = initWorldSubsystems(gl, canvas);

    // Initialize Open-World Narrative, NPC & Weather Subsystems
    const npcManager = (typeof N.createNPCManager === 'function')
      ? N.createNPCManager({
          buildings: N.BUILDINGS || staticWorld.buildings,
          getWalkableHeight: N.getWalkableHeight,
          doorStates: doorRuntime.doorStates,
          colliders: staticWorld.colliders,
          wallColliders: collisionWorld.walls,
          obbColliders: staticWorld.obbColliders
        })
      : null;

    if (npcManager && typeof npcManager.getColliders === 'function' && collisionWorld && Array.isArray(collisionWorld.circleColliders)) {
      const npcCols = npcManager.getColliders();
      for (let i = 0; i < npcCols.length; i++) {
        collisionWorld.circleColliders.push(npcCols[i]);
      }
    }

    let syncWeatherDrawerUI = function () {};
    let clearStaleLightningToast = function () {};
    const weatherDirector = (typeof N.createWeatherDirector === 'function')
      ? N.createWeatherDirector({
          initialState: 'rain_mist',
          initialTimeOfDay: 'night',
          onWeatherChange: (nextId) => {
            clearStaleLightningToast(nextId);
            syncWeatherDrawerUI();
          },
          onTimeOfDayChange: () => {
            syncWeatherDrawerUI();
          }
        })
      : null;

    const playerRadius = (character && character.radius) ? character.radius : 0.32;
    const playerHeight = (character && character.height) ? character.height : 1.85;

    let currentQuality = ['medium', 'high', 'ultra'].includes(qualityParam) ? qualityParam : 'ultra';
    let currentRenderScale = ['auto', 'quality', 'native2x'].includes(rscaleParam) ? rscaleParam : 'auto';
    let userLockedQuality = !!qualityParam;
    let lowFpsTimer = 0.0;

    const fxOptions = {
      taa: true,
      pom: true,
      ssao: true,
      ssr: true,
      godRays: true,
      lensRain: true,
      bloom: true,
      contactShadows: true,
      autoExposure: true
    };
    let pendingHistoryReset = true;
    if (textures && textures.ready && typeof textures.ready.then === 'function') {
      textures.ready.then(() => {
        pendingHistoryReset = true;
      }).catch(() => {});
    }

    function applyFxOptions() {
      pendingHistoryReset = true;
      if (typeof engine.setOptions === 'function') {
        engine.setOptions(Object.assign({}, fxOptions));
      }
      const map = [
        ['fxTaa', 'taa'],
        ['fxPom', 'pom'],
        ['fxSsao', 'ssao'],
        ['fxContactShadows', 'contactShadows'],
        ['fxSsr', 'ssr'],
        ['fxGodRays', 'godRays'],
        ['fxAutoExposure', 'autoExposure'],
        ['fxLensRain', 'lensRain'],
        ['fxBloom', 'bloom'],
        ['setFxSsr', 'ssr'],
        ['setFxSsao', 'ssao'],
        ['setFxGodRays', 'godRays'],
        ['setFxTaa', 'taa'],
        ['setFxLensRain', 'lensRain']
      ];
      for (let i = 0; i < map.length; i++) {
        const el = document.getElementById(map[i][0]);
        if (el) el.checked = !!fxOptions[map[i][1]];
      }
    }

    if (typeof engine.setQuality === 'function') {
      engine.setQuality(currentQuality);
    }
    if (typeof engine.setRenderScale === 'function') {
      engine.setRenderScale(currentRenderScale);
    }
    applyFxOptions();

    // Ground height helper aware of enterable building floors (+0.02m interior parquet/marble!) and Belfry refY
    function getGroundHeight(x, z, refY) {
      const yProbe = refY !== undefined ? refY : 0.5;
      const b = bldgIndex.findBuildingAt(x, yProbe, z);
      if (b) return b.oy + 0.02;
      return safeWalkableY(x, z, refY);
    }

    // Authoritative particle anchors from world_geometry.js
    const lmCons = findLandmark(LANDMARKS, 'conservatory');
    const lmCem = findLandmark(LANDMARKS, 'cemetery');
    const pianoCenter = getPianoCenter();
    const pianoPos = N.PIANO_POS || [pianoCenter[0], pianoCenter[1] + 0.74, pianoCenter[2] + 0.7];
    const rosePos1 = N.ROSE_POS_1 || [lmCons.x, safeWalkableY(lmCons.x, lmCons.z - 18.0) + 0.6, lmCons.z - 18.0];
    const rosePos2 = N.ROSE_POS_2 || [0.0, safeWalkableY(0.0, 10.0) + 0.2, 10.0];
    const cemeteryPos = N.CEMETERY_POS || [lmCem.x - 11.0, safeWalkableY(lmCem.x - 11.0, lmCem.z + 9.0), lmCem.z + 9.0];

    const ravens = createRavens(staticWorld.ravenPerches);
    const shrineLights = [];
    const litShrines = new Set();
    const dynamicCones = [];

    // Initial Hero / Interior Spot Config
    const initSpot = computeHeroSpotConfig(spotParam || 'plaza', LANDMARKS, interiors, bldgIndex, doorRuntime);
    const startX = initSpot.px !== undefined ? initSpot.px : -3.8;
    const startZ = initSpot.pz !== undefined ? initSpot.pz : 36.5;
    const startY = initSpot.py !== undefined ? initSpot.py : getGroundHeight(startX, startZ, 1.0);
    const initBuilding = bldgIndex.findBuildingAt(startX, startY + 0.5, startZ);

    // If initial spot requests an open door (e.g. `?spot=doorway`), set it immediately!
    if (initSpot.openDoorId) {
      const d = doorRuntime.doors.find(item => item.id === initSpot.openDoorId);
      if (d) {
        d.open = d.target = initSpot.openDoorVal !== undefined ? initSpot.openDoorVal : 0.78;
        d.qaPinned = true;
        doorRuntime.doorStates[d.id] = d.open;
        updateDoorDynamics(d);
      }
    }

    function normalizeMode(m) {
      if (m === undefined || m === null || String(m).trim() === '') return 'firstperson';
      const s = String(m).toLowerCase().trim();
      if (s === 'fps' || s === 'firstperson') return 'firstperson';
      if (s === 'glide' || s === 'raven') return 'raven';
      if (s === 'orbit' || s === 'cinema') return 'cinema';
      if (s === 'tram' || s === 'walk' || s === 'gondola') return s;
      return 'firstperson';
    }

    const WORLD_BOUNDS = typeof N.WORLD_BOUNDS === 'number' ? N.WORLD_BOUNDS : 492.0;
    const initMode = modeParam ? normalizeMode(modeParam) : normalizeMode(initSpot.mode || 'firstperson');
    const initialMode = initMode;

    const state = {
      mode: initMode,
      px: startX,
      py: startY,
      pz: startZ,
      vx: 0, vy: 0, vz: 0,
      speed: 0,
      isSprinting: false,
      stealth: false,
      stealthCrouchBlend: 0.0,
      stealthSlipTimer: 0.0,
      activeHideKind: null,
      hideSpotYaw: null,
      injured: false,
      injuryTimer: 0.0,
      injuryFlash: 0.0,
      killerProximity: 0.0,
      _prevKillerState: 'PATROL',
      hiding: false,
      seated: false,
      preSitMode: initMode,
      stamina: 100.0,
      staminaExhausted: false,
      _exertionBreathTimer: 0.0,
      adrenalinePulse: 0.0,
      killerCapturedTimer: 0.0,
      ravenSpeed: 24.0,
      ravenBank: 0.0,
      ravenFlapDrive: 0.0,
      ravenDiving: false,
      ravenCryPulse: 0.0,
      ravenMorphBurstT: 0.0,
      weatherId: 'rain_mist',
      timeOfDay: 'night',
      yaw: initSpot.yaw !== undefined ? initSpot.yaw : 0.0,
      pyaw: initSpot.yaw !== undefined ? initSpot.yaw : 0.0,
      _prevYaw: initSpot.yaw !== undefined ? initSpot.yaw : 0.0,
      dYaw: 0.0,
      pitch: initSpot.pitch !== undefined ? initSpot.pitch : 0.08,
      camDist: initSpot.camDist !== undefined ? initSpot.camDist : 7.6,
      smoothCamDist: initSpot.camDist !== undefined ? initSpot.camDist : 7.6,
      shoulderOffset: initSpot.shoulderOffset !== undefined ? initSpot.shoulderOffset : 1.55,
      lookOffsetY: initSpot.lookOffsetY !== undefined ? initSpot.lookOffsetY : 1.68,
      fovDeg: initMode === 'firstperson' ? 62 : (initSpot.fovDeg || 60),
      smoothFovDeg: initMode === 'firstperson' ? 62 : (initSpot.fovDeg || 60),
      fpReachScale: 1.0,
      walkPhase: 0,
      tramProgress: initSpot.tramProgress !== undefined ? initSpot.tramProgress : 0.015,
      tramT: initSpot.tramProgress !== undefined ? initSpot.tramProgress : 0.015,
      gondolaT: initSpot.gondolaT !== undefined ? initSpot.gondolaT : 0.0,
      gondolaSpeed: 1.0,
      gondolaFirstPerson: false,
      gondolaPose: null,
      weather: 0.82,
      wind: 0.82,
      roseBurst: initSpot.roseBurst !== undefined ? initSpot.roseBurst : 0.0,
      pianoSoloTimer: 0.0,
      playingPiano: false,
      pianoPlaying: false,
      showPlayer: false,
      lanternOn: true,
      hudVisible: true,
      titleMenuActive: (!qaMode || params.get('menu') === '1'),
      openingCutscene: { active: false, kind: null, time: 0.0, duration: 6.2, bolt1Fired: false, bolt2Fired: false },
      minimapOpen: true,
      shownStealthTipOnce: false,
      transientAlertText: '',
      transientAlertTimer: 0.0,
      baseFovDeg: 62.0,
      mouseSensitivity: 1.0,
      fpsLimit: 60,
      language: 'zh-CN',
      rainVolMult: 1.0,
      time: 0.0,
      fpsSmooth: 60.0,
      nearestLandmark: initSpot.landmark || LANDMARKS[0],
      nearestDist: 0.0,
      currentBuilding: initBuilding,
      indoorBlend: initBuilding ? 1.0 : 0.0,
      alleyEnclosure: 0.0,
      isSottoportego: false,
      alleyCorridorWidth: 99.0,
      nearestDoor: null,
      nearestDoorDist: 999,
      doorInteract: null,
      stepDist: 0,
      _wasMoving: false,
      qaCameraOverride: null,
      bellRingEnergy: 0.0,
      bellRingPhase: 0.0,
      spyglass: { active: false, fov: 20.0, yaw: 2.82, pitch: -0.04 },
      catsPetted: new Set(),
      pianoKeyStates: new Float32Array(88),
      pianoAutoPlaying: false,
      hidePlayer: false,
      finaleCutscene: { active: false, time: 0.0, duration: 10.0, lastShot: -1, preMode: 'firstperson' },
      dialogueCam: { active: false, blend: 0.0, npcId: null, shot: 'medium_closeup', camPos: [startX, startY + 1.65, startZ], lookAt: [startX, startY + 1.55, startZ - 2.0], fovDeg: 44.0 },
      _minimapPeekTimer: 0.0,
      _minimapWasPeek: false,
      unreadJournalCount: 0,
      feedbackBanner: { active: false, timer: 0.0, duration: 4.5, kicker: '', headline: '', subline: '', kind: 'clue' },
      chapterCard: { active: false, timer: 0.0, duration: 3.4, actLabel: '', title: '', subtitle: '' },
      barkState: { active: false, timer: 0.0, speaker: '', text: '', lastKey: null, cooldownByKey: Object.create(null) },
      _pendingDialogueFeedback: null,
      _frameCamPos: [startX, startY + (initMode === 'firstperson' ? 1.68 : 2.0), startZ + (initMode === 'firstperson' ? 0.0 : 6.0)],
      _frameLookAt: [startX, startY + 1.6, startZ],
      _frameFovDeg: initMode === 'firstperson' ? 62 : (initSpot.fovDeg || 60),
      lastCamPos: [startX, startY + (initMode === 'firstperson' ? 1.68 : 2.0), startZ + (initMode === 'firstperson' ? 0.0 : 6.0)],
      lastLookAt: [startX, startY + 1.6, startZ]
    };
    if (collisionWorld && typeof collisionWorld.setTramState === 'function') {
      collisionWorld.setTramState(state);
    }

    // Audio Engine
    const seekBar = document.getElementById('seekBar');
    const timeCurEl = document.getElementById('timeCur');
    const timeDurEl = document.getElementById('timeDur');
    const btnPlayPause = document.getElementById('btnPlayPause');
    const audioLoadStateEl = document.getElementById('audioLoadState');

    const audio = new NocturneAudioEngine({
      onDecoded: (dur) => {
        if (seekBar) seekBar.max = dur.toFixed(1);
        if (timeDurEl) timeDurEl.textContent = audio.fmtTime(dur);
      },
      onPlayState: (isPlaying) => {
        if (btnPlayPause) btnPlayPause.textContent = isPlaying ? '❚❚' : '▶';
      },
      onStatus: (msg) => {
        if (audioLoadStateEl) audioLoadStateEl.textContent = msg;
      }
    });

    if (seekBar) seekBar.max = DEFAULT_AUDIO_DURATION.toFixed(1);
    if (timeDurEl) timeDurEl.textContent = audio.fmtTime(DEFAULT_AUDIO_DURATION);
    if (audioLoadStateEl) {
      audioLoadStateEl.textContent = audio.hasEmbeddedPayload() ? '(《夜曲》原声已内嵌)' : '(雨夜声景就绪)';
    }

    const _alleyProbeScratch = { enclosure: 0.0, isSottoportego: false, corridorWidth: 99.0 };
    const _audioPlayerPosScratch = [0, 0, 0];
    let _alleyProbeFrame = 0;

    function refreshAlleyEnclosure(immediate) {
      probeAlleyEnclosure(state.px, state.py, state.pz, collisionWorld, !!state.currentBuilding, _alleyProbeScratch);
      if (immediate) {
        state.alleyEnclosure = _alleyProbeScratch.enclosure;
      } else {
        state.alleyEnclosure = lerp(state.alleyEnclosure, _alleyProbeScratch.enclosure, 0.28);
      }
      state.isSottoportego = _alleyProbeScratch.isSottoportego;
      state.alleyCorridorWidth = _alleyProbeScratch.corridorWidth;
    }

    function syncAudioEnvironment(dt, immediate, wdParams) {
      const hasWd = !!wdParams;
      if (immediate) refreshAlleyEnclosure(true);
      _audioPlayerPosScratch[0] = state.px;
      _audioPlayerPosScratch[1] = state.py;
      _audioPlayerPosScratch[2] = state.pz;
      audio.updateEnvironment({
        dt: dt || 0.016,
        immediate: !!immediate,
        mode: state.mode,
        pianoModalActive: activeModal === 'puzzle' && !!(currentPuzzleData && currentPuzzleData.type === 'piano_motif'),
        currentBuilding: state.currentBuilding,
        indoorBlend: state.indoorBlend,
        alleyEnclosure: state.alleyEnclosure,
        isSottoportego: state.isSottoportego,
        stealth: !!state.stealth,
        lanternHeld: state.mode !== 'tram' && state.mode !== 'raven' && !state.hiding,
        inTrashBin: !!(state.hiding && state.activeHideKind === 'trash_bin'),
        weather: hasWd ? wdParams.weatherIntensity : state.weather,
        rainDensity: hasWd ? wdParams.rainDensity : undefined,
        camPos: state.lastCamPos,
        lookAt: state.lastLookAt,
        playerPos: _audioPlayerPosScratch,
        doors: doorRuntime.doors,
        nearestDoor: state.nearestDoor
      });
    }

    function triggerStrideFootsteps(movedDist, speedVal, isSprinting) {
      if (movedDist > 0.005) {
        const strideLen = state.stealth ? 0.62 : (isSprinting ? 0.92 : 0.76);
        const wdP = weatherDirector ? weatherDirector.getState().params : null;
        const surface = classifyFootstepSurface(state.px, state.py, state.pz, state.currentBuilding, wdP);
        const speedNorm = clamp((speedVal || 5.0) / 7.5, 0.35, 1.35);
        if (!state._wasMoving) {
          state.stepDist = 0;
          audio.playFootstep(surface, speedNorm, isSprinting, !!state.stealth);
        } else {
          state.stepDist += movedDist;
          if (state.stepDist >= strideLen) {
            state.stepDist -= strideLen;
            audio.playFootstep(surface, speedNorm, isSprinting, !!state.stealth);
          }
        }
        state._wasMoving = true;
      } else {
        state._wasMoving = false;
        state.stepDist = 0;
      }
    }

    audio.lastFootstepSurface = classifyFootstepSurface(state.px, state.py, state.pz, state.currentBuilding, weatherDirector ? weatherDirector.getState().params : null);

    // Round 8 Door Sync: attach forceOpenDoor onto doorRuntime BEFORE createKillerAI so Killer DOOR_OPEN / DOOR_BASH syncs colliders & visuals atomically!
    doorRuntime.forceOpenDoor = function forceOpenDoor(d, isBash) {
      if (!d) return;
      d.target = 1.0;
      d.open = Math.max(d.open || 0, isBash ? 1.0 : 0.88);
      d.autoCloseTimer = 8.5;
      d._killerHoldTimer = 8.5;
      d.bashedCooldown = isBash ? 5.0 : 3.5;
      if (doorRuntime.doorStates) doorRuntime.doorStates[d.id] = d.open;
      updateDoorDynamics(d);
    };

    const playerRaven = (typeof N.createPlayerRaven === 'function') ? N.createPlayerRaven() : null;
    const killerAI = (typeof N.createKillerAI === 'function')
      ? N.createKillerAI({
          collisionWorld,
          bldgIndex,
          doorRuntime,
          navGraph: N.NAV_GRAPH,
          patrolRoutes: N.KILLER_PATROL_ROUTES,
          getWalkableHeight: N.getWalkableHeight,
          audio
        })
      : null;
    const worldInteractions = (typeof N.createWorldInteractions === 'function')
      ? N.createWorldInteractions({
          staticWorld,
          interiors,
          collisionWorld,
          getGroundHeight,
          killerAI,
          audio
        })
      : null;

    // Round 13 AAA Venetian Cartography, Compass Bar, [Q] Ping & Full-Screen Map
    const mapNav = (N.MapNav && typeof N.MapNav.create === 'function')
      ? N.MapNav.create({ staticWorld, tileSize: 2048, minimapShape: 'chamfer' })
      : null;
    const _mapFrameState = {
      px: startX, py: startY, pz: startZ, yaw: state.yaw, time: 0.0, mode: state.mode,
      currentBuilding: initBuilding, storyModeActive: false, questState: null,
      doors: doorRuntime.doors, npcMarkers: null, tramPose: null, hidingSpots: null,
      visitedLandmarks: litShrines, viewportW: window.innerWidth || 1280, viewportH: window.innerHeight || 720
    };
    const fullMapView = {
      centerX: 0, centerZ: 0, zoom: 1.0, hoveredId: null,
      showDistricts: true, showLegend: true, mode: 'freeroam'
    };

    let storyModeActive = false;
    let storyStage = 0; // 0 = Free-Roam, 1 = Story Investigation (0 music), 2 = Stalk/Chase (Stage 2 horror score), 3 = Victory 《夜曲》

    let cachedQuestState = null;
    let hasWhiteRoseKeepsake = false;
    let activeModal = null; // null | 'dialogue' | 'journal' | 'puzzle'
    let currentPuzzleData = null;
    let activeDialogueNpcId = null;
    let pendingModalCloseTimer = null;

    const questStory = (typeof N.createQuestStory === 'function')
      ? N.createQuestStory({
          weatherDirector: weatherDirector,
          audio: audio,
          npcs: npcManager,
          killerAI: killerAI,
          state: state,
          onEffect: (eff) => {
            if (!eff) return;
            if (eff.toast) showToast(eff.toast);
            if (eff.type === 'story_mode_started') {
              storyModeActive = true;
              storyStage = 1;
              syncModeChrome();
            }
            const effFb = eff.feedback || eff.feedbackPayload || (eff.type === 'quest_feedback' ? eff : null);
            if (effFb && (effFb.clueAcquired || effFb.questUpdated || effFb.worldReaction)) {
              if (typeof applyQuestFeedbackPayload === 'function') {
                applyQuestFeedbackPayload(effFb);
              }
            }
            if (storyModeActive && typeof saveGameProgress === 'function' && (
              eff.type === 'clue_unlocked' ||
              eff.type === 'keepsake_unlocked' ||
              eff.type === 'act_changed' ||
              eff.type === 'quest_feedback' ||
              eff.type === 'dialogue_closed' ||
              eff.type === 'light_clue_found' ||
              eff.type === 'puzzle_solved' ||
              eff.type === 'story_completed' ||
              eff.type === 'finale_climax'
            )) {
              if (eff.type === 'finale_climax') storyStage = 3;
              saveGameProgress(eff.type, {
                showBadge: (eff.type === 'act_changed' || eff.type === 'clue_unlocked' || eff.type === 'story_completed')
              });
            }
            if (eff.type === 'embark_gondola') {
              closeAllModals(false);
              setMode('gondola');
            }
            if (eff.type === 'finale_climax') {
              storyStage = 3;
              state.adrenalinePulse = 0.0;
              audio.stopStage2HorrorAudio();
              if (killerAI && typeof killerAI.banish === 'function') killerAI.banish();
              const bSpec = N.BELFRY_SPEC;
              audio.playCathedralBell(bSpec ? [bSpec.cx, (bSpec.floorY || 39.34) + 3.6, bSpec.cz] : undefined);
              if (weatherDirector && typeof weatherDirector.setWeather === 'function') {
                weatherDirector.setWeather('moonlit_petals', { source: 'story', unlock: true, immediate: !!eff.fromQaSolve });
              }
              if (storyModeActive || eff.storyStage === 3) {
                audio.resumeNow();
                audio.play(0).catch(() => {});
              }
              syncModeChrome();
              state.roseBurst = Math.max(state.roseBurst, eff.roseBurst || 2.0);
              if (!litShrines.has('cemetery_finale')) {
                litShrines.add('cemetery_finale');
                shrineLights.push({
                  x: cemeteryPos[0], y: cemeteryPos[1] + 4.2, z: cemeteryPos[2],
                  r: 2.2, g: 1.9, b: 1.35, radius: 42.0
                });
                dynamicCones.push({
                  x: cemeteryPos[0], y: cemeteryPos[1] + 16.0, z: cemeteryPos[2],
                  r: 1.15, g: 1.05, b: 0.92, height: 16.5, radius: 7.2
                });
              }
              if (!eff.skipCutscene && !eff.fromQaSolve) {
                startFinaleCutscene();
              }
            } else if (eff.type === 'puzzle_solved' && eff.puzzleId === 'piano_motif') {
              state.roseBurst = Math.max(state.roseBurst, eff.roseBurst || 2.0);
            }
            if (eff.type === 'finale_cutscene_ended' && !inSkipFinale && eff.restoreMode) {
              const targetM = eff.restoreMode === 'firstperson' ? 'firstperson' : 'walk';
              if (state.finaleCutscene && state.finaleCutscene.active) {
                state.finaleCutscene.active = false;
                state.finaleCutscene.time = 0.0;
                state.finaleCutscene.lastShot = -1;
              }
              if (state.mode !== targetM) {
                setMode(targetM);
              }
            }
            refreshQuestSnapshot();
            syncWeatherDrawerUI();
          }
        })
      : null;

    function refreshQuestSnapshot() {
      if (!questStory) return null;
      cachedQuestState = questStory.getQuestState();
      hasWhiteRoseKeepsake = Array.isArray(cachedQuestState.keepsakes) && cachedQuestState.keepsakes.length > 0;
      updateQuestTrackerUI(cachedQuestState);
      if (activeModal === 'journal') renderJournalModal(cachedQuestState);
      return cachedQuestState;
    }

    syncAudioEnvironment(0.016, true, weatherDirector ? weatherDirector.getState().params : null);

    let toastTimer = null;
    let toastHideTimer = null;
    let lastToastIsLightning = false;
    function showToast(msg, isLightning, durationMs) {
      const el = document.getElementById('toastBanner');
      if (!el) return;
      lastToastIsLightning = !!isLightning;
      if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
      if (toastHideTimer) { clearTimeout(toastHideTimer); toastHideTimer = null; }
      el.textContent = msg;
      el.classList.remove('hidden');
      el.style.opacity = '1';
      const holdMs = (typeof durationMs === 'number' && durationMs > 400) ? durationMs : 2800;
      toastTimer = setTimeout(() => {
        el.style.opacity = '0';
        toastHideTimer = setTimeout(() => {
          el.classList.add('hidden');
          lastToastIsLightning = false;
        }, 350);
      }, holdMs);
    }

    clearStaleLightningToast = function (nextWeatherId) {
      const resolvedId = (nextWeatherId && typeof nextWeatherId === 'object')
        ? (nextWeatherId.targetId || nextWeatherId.currentId || '')
        : nextWeatherId;
      if (resolvedId === 'thunder_tempest') return;
      const el = document.getElementById('toastBanner');
      if (!el) return;
      const txt = el.textContent || '';
      if (lastToastIsLightning || txt.indexOf('闪电') !== -1 || txt.indexOf('雷鸣') !== -1) {
        if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
        if (toastHideTimer) { clearTimeout(toastHideTimer); toastHideTimer = null; }
        el.textContent = '';
        el.style.opacity = '0';
        el.classList.add('hidden');
        lastToastIsLightning = false;
      }
    };

    function updateRegionBanner() {
      const tEl = document.getElementById('regionTitle');
      const qEl = document.getElementById('regionQuote');
      const badgeEl = document.getElementById('indoorBadge');
      if (state.currentBuilding) {
        if (tEl) tEl.textContent = state.currentBuilding.displayName;
        if (qEl) qEl.textContent = state.currentBuilding.quote;
        if (badgeEl) badgeEl.classList.remove('hidden');
      } else {
        let nearAlley = null;
        const alleyList = Array.isArray(N.ALLEY_SPOTS) ? N.ALLEY_SPOTS : null;
        if (alleyList) {
          let bestAd = 18.0;
          for (let i = 0; i < alleyList.length; i++) {
            const a = alleyList[i];
            if (!a) continue;
            const d = Math.hypot(state.px - a.x, state.pz - a.z);
            if (d < bestAd) { bestAd = d; nearAlley = a; }
          }
        }
        if (nearAlley) {
          if (tEl) tEl.textContent = nearAlley.name || '诺克维亚幽深暗巷';
          if (qEl) qEl.textContent = state.isSottoportego
            ? '石砌拱廊暗道滴水回响 · 步履轻悄谨防暗影伏击'
            : '高耸古宅夹峙的幽暗雨巷 · 按 X 熄灯可隐入暗影';
          if (badgeEl) badgeEl.classList.add('hidden');
        } else {
          const lm = state.nearestLandmark || LANDMARKS[0];
          if (tEl) tEl.textContent = lm.name.replace(/^\d+\.\s*/, '');
          if (qEl) qEl.textContent = lm.quote;
          if (badgeEl) badgeEl.classList.add('hidden');
        }
      }
    }

    const fpReticleEl = document.getElementById('fpReticle');
    function updateFpReticle(inReach) {
      if (!fpReticleEl) return;
      const inMenuOrIntro = !!(state.titleMenuActive || (state.openingCutscene && state.openingCutscene.active));
      const show = state.mode === 'firstperson' && state.hudVisible && !inMenuOrIntro && !activeModal;
      fpReticleEl.classList.toggle('hidden', !show);
      if (!show) return;
      const dot = fpReticleEl.firstElementChild;
      if (dot) {
        dot.style.borderColor = inReach ? 'rgba(246, 212, 156, 0.95)' : 'rgba(226, 236, 252, 0.65)';
        dot.style.boxShadow = inReach ? '0 0 12px rgba(243, 201, 139, 0.72)' : '0 0 6px rgba(0, 0, 0, 0.7)';
        dot.style.transform = inReach ? 'scale(1.28)' : 'scale(1.0)';
      }
    }

    let _intentionalPointerUnlock = false;
    function getPointerLockedEl() {
      return document.pointerLockElement || document.webkitPointerLockElement || null;
    }
    function releasePointerLockSafe() {
      _intentionalPointerUnlock = true;
      setTimeout(() => { _intentionalPointerUnlock = false; }, 180);
      try {
        if (getPointerLockedEl()) {
          if (typeof document.exitPointerLock === 'function') document.exitPointerLock();
          else if (typeof document.webkitExitPointerLock === 'function') document.webkitExitPointerLock();
        }
      } catch (_) {}
    }

    function nearestDryQuaySpot(wx, wz) {
      const minDryY = typeof N.QUAY_Y === 'number' ? N.QUAY_Y : 0.20;
      const dock = N.GONDOLA_DOCK;
      if (dock && Math.abs(wz - dock.z) <= 18.0 && wx <= (typeof N.canalCenterX === 'function' ? N.canalCenterX(wz) : -135.0)) {
        return { x: dock.quayX, y: dock.quayY !== undefined ? dock.quayY : minDryY, z: dock.quayZ };
      }
      const zClamped = clamp(wz, -420.0, 360.0);
      const cx = typeof N.canalCenterX === 'function' ? N.canalCenterX(zClamped) : -135.0;
      const hw = typeof N.canalHalfWidth === 'function' ? N.canalHalfWidth(zClamped) : 13.0;
      const side = (wx >= cx) ? 1 : -1;
      let qx = clamp(cx + side * (hw + 2.6), -WORLD_BOUNDS + 4, WORLD_BOUNDS - 4);
      let qy = getGroundHeight(qx, zClamped, 0.5);
      for (let step = 0; step < 6 && qy < minDryY; step++) {
        qx = clamp(qx + side * 1.8, -WORLD_BOUNDS + 4, WORLD_BOUNDS - 4);
        qy = getGroundHeight(qx, zClamped, 0.5);
      }
      qy = Math.max(minDryY, qy);
      return { x: qx, y: qy, z: zClamped };
    }

    function snapRavenToDryGround() {
      const waterFloor = WATER_Y + 0.15;
      const b = bldgIndex.findBuildingAt(state.px, state.py + 0.5, state.pz);
      if (b) {
        state.py = b.oy + 0.02;
        return;
      }
      let gh = safeWalkableY(state.px, state.pz, state.py + 0.5);
      if (!Number.isFinite(gh) || gh <= waterFloor) {
        // Probe radial dry ground or nearest canal quay
        let foundDry = false;
        for (let rad = 3.0; rad <= 36.0 && !foundDry; rad += 3.0) {
          for (let ai = 0; ai < 12; ai++) {
            const ang = (ai / 12) * Math.PI * 2;
            const tx = clamp(state.px + Math.cos(ang) * rad, -WORLD_BOUNDS + 4, WORLD_BOUNDS - 4);
            const tz = clamp(state.pz + Math.sin(ang) * rad, -WORLD_BOUNDS + 4, WORLD_BOUNDS - 4);
            const gy = safeWalkableY(tx, tz, 1.0);
            if (Number.isFinite(gy) && gy > waterFloor && !bldgIndex.findBuildingAt(tx, gy + 0.5, tz)) {
              state.px = tx; state.pz = tz; state.py = gy;
              foundDry = true;
              break;
            }
          }
        }
        if (!foundDry) {
          const dry = nearestDryQuaySpot(state.px, state.pz);
          state.px = dry.x; state.pz = dry.z; state.py = dry.y;
        }
      } else {
        // Descend safely to walkable ground if hovering over roofs/parapets
        const groundY = safeWalkableY(state.px, state.pz, 1.0);
        if (Math.abs(state.py - groundY) > 1.8 && groundY > waterFloor) {
          state.py = groundY;
        } else {
          state.py = gh;
        }
      }
    }

    // =========================================================================
    // Round 9: Steam AAA Launch Title Screen, Settings, i18n, Opening Cutscenes & Minimap
    // =========================================================================
    const ACT_SHORT_LABELS = ['', '夜的第一章', '夜的第二章', '夜的第三章', '夜的第四章', '夜的第五章', '夜的第六章', '夜的第七章'];
    const I18N_DICT = {
      'zh-CN': {
        menuSubtitle: '诺克维亚雾城雨夜开放世界 · 恐怖解谜追逃与纯净鉴赏',
        menuStoryTitle: '🩸 剧情模式 · 夜的七章',
        menuStoryDesc: '1888 诺克维亚悬疑追逃 · 从「夜的第一章」至「夜的第七章」奏响终场《夜曲》',
        menuFreeTitle: '🎹 自由模式 · 夜曲漫游',
        menuFreeDesc: '纯净诺克维亚雾城鉴赏 · 全程奏响《夜曲》实录原声',
        menuSetTitle: '⚙ 游戏设置 · SETTINGS',
        menuSetDesc: '帧率上限 · 渲染采样 · 画质特效 · 简/繁/英 · FOV与音频',
        menuFooter: 'WebGL2 实时渲染 · 92 栋可进入诺克维亚建筑 · 自动本地存档 · 按 Esc 或右上角按钮随时暂停',
        settingsHeader: '⚙ 游戏设置 · SETTINGS',
        closeSettings: '关闭并保存 (Esc)',
        setFps: '帧率上限 (FPS Limit)',
        setRscale: '渲染采样 (Render Scale)',
        setQual: '画质等级 (Graphics Preset)',
        setLang: '界面语言 (Language)',
        setFx: '电影特效开关 (Visual FX)',
        setFov: '视野 FOV (55°–85°)',
        setSens: '鼠标灵敏度',
        setVol: '主音量',
        setRainVol: '雨夜环境音',
        fpsUnlimited: '不限帧率',
        rscaleAuto: '自动稳帧',
        rscaleQuality: '原生 1x',
        rscaleNative2x: 'Retina 2x',
        qualMed: '中',
        qualHigh: '高',
        qualUltra: '极致 3A',
        btnMainMenu: '☰ 主菜单',
        storyMenuPill: '⏸ 暂停 [Esc]',
        skipOpening: '跳过序幕 (Space)',
        mapCollapsed: '🗺 地图 [M]',
        lanternLit: '[X] 熄灯',
        lanternDim: '[X] 开灯',
        staminaLabel: '体力 · STAMINA',
        staminaExhausted: '力竭',
        storyBtnIdle: '🩸 开启剧情模式：夜的七章',
        storyBtnDone: '🌹 夜的第七章已落幕 · 《夜曲》终场奏响',
        storyBtnActPrefix: '🩸 夜的第 ',
        storyBtnActSuffix: ' 章调查中',
        stealthTipOnce: '提示：按 [Q] 开启寻路指引与地图亮标，按 [M] 查看诺克维亚详图，靠近人物按 [E] 交谈'
      },
      'zh-TW': {
        menuSubtitle: '諾克維亞霧城雨夜開放世界 · 恐怖解謎追逃與純淨鑑賞',
        menuStoryTitle: '🩸 劇情模式 · 夜的七章',
        menuStoryDesc: '1888 諾克維亞懸疑追逃 · 從「夜的第一章」至「夜的第七章」奏響終場《夜曲》',
        menuFreeTitle: '🎹 自由模式 · 夜曲漫遊',
        menuFreeDesc: '純淨諾克維亞霧城鑑賞 · 全程奏響《夜曲》實錄原聲',
        menuSetTitle: '⚙ 遊戲設定 · SETTINGS',
        menuSetDesc: '幀率上限 · 渲染取樣 · 畫質特效 · 簡/繁/英 · FOV與音訊',
        menuFooter: 'WebGL2 即時渲染 · 92 棟可進入諾克維亞建築 · 內嵌《夜曲》完整原聲 · 按 Esc 返回主選單',
        settingsHeader: '⚙ 遊戲設定 · SETTINGS',
        closeSettings: '關閉並儲存 (Esc)',
        setFps: '幀率上限 (FPS Limit)',
        setRscale: '渲染取樣 (Render Scale)',
        setQual: '畫質等級 (Graphics Preset)',
        setLang: '介面語言 (Language)',
        setFx: '電影特效開關 (Visual FX)',
        setFov: '視野 FOV (55°–85°)',
        setSens: '滑鼠靈敏度',
        setVol: '主音量',
        setRainVol: '雨夜環境音',
        fpsUnlimited: '不限幀率',
        rscaleAuto: '自動穩幀',
        rscaleQuality: '原生 1x',
        rscaleNative2x: 'Retina 2x',
        qualMed: '中',
        qualHigh: '高',
        qualUltra: '極致 3A',
        btnMainMenu: '☰ 主選單',
        storyMenuPill: '⏸ 暫停 [Esc]',
        skipOpening: '跳過序幕 (Space)',
        mapCollapsed: '🗺 地圖 [M]',
        lanternLit: '[X] 熄燈',
        lanternDim: '[X] 開燈',
        staminaLabel: '體力 · STAMINA',
        staminaExhausted: '力竭',
        storyBtnIdle: '🩸 開啟劇情模式：夜的七章',
        storyBtnDone: '🌹 夜的第七章已落幕 · 《夜曲》終場奏響',
        storyBtnActPrefix: '🩸 夜的第 ',
        storyBtnActSuffix: ' 章調查中',
        stealthTipOnce: '提示：按 [Q] 開啟尋路指引與地圖亮標，按 [M] 查看諾克維亞詳圖，靠近人物按 [E] 交談'
      },
      en: {
        menuSubtitle: 'Rainy Noctavia Open World · Gothic Horror Mystery & Pure Exploration',
        menuStoryTitle: '🩸 STORY MODE · SEVEN CHAPTERS OF THE NIGHT',
        menuStoryDesc: '1888 Noctavia Noir Mystery · Chapter I to Chapter VII of the Night',
        menuFreeTitle: '🎹 FREE ROAM · NOCTURNE STROLL',
        menuFreeDesc: 'Pure Noctavia Canal Showcase · Full Original Nocturne Audio',
        menuSetTitle: '⚙ SETTINGS',
        menuSetDesc: 'FPS Limit · Render Scale · Graphics FX · Language · FOV & Audio',
        menuFooter: 'Real-Time WebGL2 · 92 Enterable Noctavian Buildings · Full Embedded Nocturne · Esc for Menu',
        settingsHeader: '⚙ SETTINGS',
        closeSettings: 'Save & Close (Esc)',
        setFps: 'FPS Limit',
        setRscale: 'Render Scale',
        setQual: 'Graphics Preset',
        setLang: 'Language',
        setFx: 'Cinematic Visual FX',
        setFov: 'Field of View (55°–85°)',
        setSens: 'Mouse Sensitivity',
        setVol: 'Master Volume',
        setRainVol: 'Rain Ambience',
        fpsUnlimited: 'Unlimited',
        rscaleAuto: 'Auto 60',
        rscaleQuality: 'Native 1x',
        rscaleNative2x: 'Retina 2x',
        qualMed: 'Medium',
        qualHigh: 'High',
        qualUltra: 'Ultra AAA',
        btnMainMenu: '☰ Menu',
        storyMenuPill: '⏸ Pause [Esc]',
        skipOpening: 'Skip Intro (Space)',
        mapCollapsed: '🗺 Map [M]',
        lanternLit: '[X] Dim',
        lanternDim: '[X] Light',
        staminaLabel: 'STAMINA',
        staminaExhausted: 'EXHAUSTED',
        storyBtnIdle: '🩸 Start Story: Seven Chapters of the Night',
        storyBtnDone: '🌹 Chapter VII Complete · Nocturne Finale',
        storyBtnActPrefix: '🩸 Chapter ',
        storyBtnActSuffix: ' of the Night',
        stealthTipOnce: 'Tip: Press [Q] for quest guide ping, [M] for the full Noctavia map, and [E] to speak with locals.'
      }
    };

    function tr(key) {
      const pack = I18N_DICT[state.language] || I18N_DICT['zh-CN'];
      return pack[key] !== undefined ? pack[key] : (I18N_DICT['zh-CN'][key] || key);
    }

    function triggerStealthAlert(msg, cssClass, durationSec) {
      state.transientAlertText = msg || '';
      state.transientAlertClass = cssClass || 'eye-alert';
      state.transientAlertTimer = Math.min(2.35, Math.max(0.8, durationSec || 2.1));
    }

    function clearTransientOverlays(opts) {
      const o = opts || {};
      if (!o.keepToast) {
        if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
        if (toastHideTimer) { clearTimeout(toastHideTimer); toastHideTimer = null; }
        const tEl = document.getElementById('toastBanner');
        if (tEl) { tEl.textContent = ''; tEl.style.opacity = '0'; tEl.classList.add('hidden'); }
        lastToastIsLightning = false;
      }
      state.barkState.active = false;
      state.barkState.timer = 0.0;
      state.barkState.speaker = '';
      state.barkState.text = '';
      const barkEl = document.getElementById('npcBarkBar');
      if (barkEl) barkEl.classList.add('hidden');
      const mkrEl = document.getElementById('npcWorldMarker');
      if (mkrEl) mkrEl.classList.add('hidden');
      if (!o.keepFeedback) {
        state.feedbackBanner.active = false;
        state.feedbackBanner.timer = 0.0;
        const fbEl = document.getElementById('questFeedbackBanner');
        if (fbEl) { fbEl.classList.remove('is-visible'); fbEl.classList.add('hidden'); }
      }
      if (!o.keepChapterCard) {
        state.chapterCard.active = false;
        state.chapterCard.timer = 0.0;
        const ccEl = document.getElementById('chapterTitleCard');
        if (ccEl) { ccEl.classList.remove('is-visible'); ccEl.classList.add('hidden'); }
      }
      if (!o.keepVoice) {
        audio.stopVoiceClip();
      }
    }

    function syncMinimapUI() {
      const wrap = document.getElementById('minimapWrap');
      const pill = document.getElementById('btnMinimapCollapsed');
      const footerHint = document.getElementById('minimapFooterHint');
      const isStoryActive = !!(storyModeActive && storyStage < 3);
      if (wrap) wrap.classList.toggle('hidden', !state.minimapOpen);
      if (pill) pill.classList.toggle('hidden', !!state.minimapOpen);
      if (footerHint) {
        footerHint.textContent = isStoryActive
          ? '[M] 诺克维亚详图 · [Q] 寻路指引'
          : '[M] 详图 · [Q] 指引 · 点图瞬移';
      }
      if (!state.minimapOpen) {
        const lmDrawer = document.getElementById('landmarkDrawer');
        if (lmDrawer) lmDrawer.classList.add('hidden');
      }
    }

    function toggleMinimap(forceOpen) {
      const next = (typeof forceOpen === 'boolean') ? forceOpen : !state.minimapOpen;
      state.minimapOpen = next;
      state._minimapPeekTimer = 0.0;
      state._minimapWasPeek = false;
      syncMinimapUI();
      return { ok: true, minimapOpen: state.minimapOpen };
    }

    function syncMapFrameState(tramPose) {
      _mapFrameState.px = state.px;
      _mapFrameState.py = state.py;
      _mapFrameState.pz = state.pz;
      _mapFrameState.yaw = state.yaw;
      _mapFrameState.time = state.time;
      _mapFrameState.mode = state.mode;
      _mapFrameState.currentBuilding = state.currentBuilding;
      _mapFrameState.storyModeActive = !!(storyModeActive && storyStage < 3);
      _mapFrameState.questState = cachedQuestState;
      _mapFrameState.doors = doorRuntime.doors;
      _mapFrameState.npcMarkers = (npcManager && typeof npcManager.getMinimapMarkers === 'function')
        ? npcManager.getMinimapMarkers()
        : null;
      _mapFrameState.tramPose = tramPose || safeTramPose(state.tramProgress);
      _mapFrameState.hidingSpots = (worldInteractions && typeof worldInteractions.getHidingSpots === 'function')
        ? worldInteractions.getHidingSpots()
        : null;
      _mapFrameState.visitedLandmarks = litShrines;
      _mapFrameState.viewportW = canvas.clientWidth || window.innerWidth || 1280;
      _mapFrameState.viewportH = canvas.clientHeight || window.innerHeight || 720;
      return _mapFrameState;
    }

    function triggerQuestPing(opts) {
      const o = opts || {};
      syncMapFrameState();
      const duration = (typeof o.duration === 'number' && o.duration > 0.5) ? o.duration : 6.0;
      let pingSt = { active: false, killerDotDrawn: false, trailPointsCount: 0 };
      if (mapNav && typeof mapNav.triggerPing === 'function') {
        pingSt = mapNav.triggerPing({
          duration: duration,
          source: o.source || 'manual',
          target: o.target,
          label: o.label,
          frameState: _mapFrameState
        }) || pingSt;
      }
      if (!o.silent) {
        audio.playCompassChime();
      }
      // Temporarily peek collapsed Story minimap for 5.5s, then fold cleanly back
      if (!state.minimapOpen && !(state.titleMenuActive || (state.openingCutscene && state.openingCutscene.active))) {
        state._minimapWasPeek = true;
        state._minimapPeekTimer = (typeof o.peekDuration === 'number' && o.peekDuration > 0.5) ? o.peekDuration : Math.min(5.5, duration);
        state.minimapOpen = true;
        syncMinimapUI();
      } else if (state._minimapWasPeek) {
        state._minimapPeekTimer = Math.max(state._minimapPeekTimer || 0, Math.min(5.5, duration));
      }
      const mmCard = document.getElementById('minimapCard');
      if (mmCard) mmCard.classList.add('minimap-ping-active');
      const pingBtn = document.getElementById('btnQuestPing');
      if (pingBtn) pingBtn.classList.add('ping-active');
      if (state.minimapOpen && typeof drawMiniMap === 'function') {
        drawMiniMap(_mapFrameState.tramPose);
      }
      if (!o.silent && o.source === 'manual') {
        const tgt = mapNav && typeof mapNav.getQuestWorldMarker === 'function' ? mapNav.getQuestWorldMarker(_mapFrameState) : null;
        if (tgt && tgt.label) {
          showToast('🧭 右上角地图已点亮目标 · ' + tgt.label + ' (' + Math.round(tgt.distance || 0) + 'm)', false, 2400);
        } else if (cachedQuestState && cachedQuestState.objective) {
          showToast('🧭 已在右上角小地图高亮显示目标亮点', false, 2200);
        }
      }
      return pingSt;
    }

    function openFullMap(forceOpen) {
      const el = document.getElementById('fullMapModal');
      if (!el) return { ok: false, open: false };
      const next = (typeof forceOpen === 'boolean') ? forceOpen : (activeModal !== 'fullmap');
      if (next) {
        if (state.titleMenuActive) closeMainMenu();
        if (state.openingCutscene && state.openingCutscene.active) skipOpeningCutscene(true);
        clearPendingModalClose();
        if (dialogueModalEl) dialogueModalEl.classList.add('hidden');
        if (journalModalEl) journalModalEl.classList.add('hidden');
        if (puzzleModalEl) puzzleModalEl.classList.add('hidden');
        const setModalEl = document.getElementById('steamSettingsModal');
        if (setModalEl) setModalEl.classList.add('hidden');
        if (questStory) {
          questStory.closeDialogue();
          questStory.closeActivePuzzle();
        }
        enterModalState('fullmap');
        const isStory = !!(storyModeActive && storyStage < 3);
        fullMapView.mode = isStory ? 'story' : 'freeroam';
        fullMapView.centerX = state.px;
        fullMapView.centerZ = state.pz;
        fullMapView.zoom = clamp(fullMapView.zoom || 1.15, 0.6, 4.0);
        fullMapView.hoveredId = null;
        if (mapNav && typeof mapNav.clampFullMapView === 'function') {
          mapNav.clampFullMapView(fullMapView);
        }
        const subEl = document.getElementById('fullMapSubtitle');
        if (subEl) {
          subEl.textContent = isStory
            ? '左键设自定义蓝标 · 滚轮缩放 · 拖拽平移 · [Q] 寻路指引'
            : '点击地标瞬移 · 空白处设自定义蓝标 · 滚轮缩放 · 拖拽平移';
        }
        el.classList.remove('hidden');
        renderFullMapNow();
      } else {
        el.classList.add('hidden');
        if (activeModal === 'fullmap') activeModal = null;
        dragging = false;
        state._prevYaw = state.yaw;
        state.dYaw = 0.0;
        pendingHistoryReset = true;
        lastMs = performance.now();
      }
      updateStoryHudUI();
      return { ok: true, open: activeModal === 'fullmap', mode: fullMapView.mode };
    }

    function setFpsLimit(limit, fromUser) {
      const n = Number(limit);
      state.fpsLimit = (n === 30 || n === 60) ? n : 0;
      if (fromUser) state._fpsLimitExplicit = true;
      document.querySelectorAll('.fps-limit-btn').forEach(btn => {
        btn.classList.toggle('active', Number(btn.dataset.fps) === state.fpsLimit);
      });
      return { ok: true, fpsLimit: state.fpsLimit };
    }

    function setLanguage(lang) {
      const norm = (lang === 'zh-TW' || lang === 'en') ? lang : 'zh-CN';
      state.language = norm;
      const setText = (id, key) => {
        const el = document.getElementById(id);
        if (el) el.textContent = tr(key);
      };
      setText('menuSubtitle', 'menuSubtitle');
      setText('lblMenuStoryTitle', 'menuStoryTitle');
      setText('lblMenuStoryDesc', 'menuStoryDesc');
      setText('lblMenuFreeTitle', 'menuFreeTitle');
      setText('lblMenuFreeDesc', 'menuFreeDesc');
      setText('lblMenuSetTitle', 'menuSetTitle');
      setText('lblMenuSetDesc', 'menuSetDesc');
      setText('menuFooterHint', 'menuFooter');
      setText('lblSettingsHeader', 'settingsHeader');
      setText('btnCloseSettings', 'closeSettings');
      setText('lblSetFps', 'setFps');
      setText('lblSetRscale', 'setRscale');
      setText('lblSetQual', 'setQual');
      setText('lblSetLang', 'setLang');
      setText('lblSetFx', 'setFx');
      setText('lblSetFov', 'setFov');
      setText('lblSetSens', 'setSens');
      setText('lblSetVol', 'setVol');
      setText('lblSetRainVol', 'setRainVol');
      setText('btnOpenMainMenu', 'btnMainMenu');
      setText('btnStoryEscMenu', 'storyMenuPill');
      setText('btnSkipOpening', 'skipOpening');
      setText('btnMinimapCollapsed', 'mapCollapsed');
      const unlimBtn = document.querySelector('.fps-limit-btn[data-fps="0"]');
      if (unlimBtn) unlimBtn.textContent = tr('fpsUnlimited');
      const rsMap = { auto: 'rscaleAuto', native1x: 'rscaleQuality', quality: 'rscaleQuality', native2x: 'rscaleNative2x' };
      document.querySelectorAll('.set-rscale-btn').forEach(b => {
        const k = rsMap[b.dataset.rscale];
        if (k) b.textContent = tr(k);
      });
      const qMap = { medium: 'qualMed', high: 'qualHigh', ultra: 'qualUltra' };
      document.querySelectorAll('.set-qual-btn').forEach(b => {
        const k = qMap[b.dataset.quality];
        if (k) b.textContent = tr(k);
      });
      document.querySelectorAll('.lang-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.lang === norm);
      });
      if (typeof syncContinueButtonsUI === 'function') syncContinueButtonsUI();
      updateStoryHudUI();
      return { ok: true, language: state.language };
    }

    function syncModeChrome() {
      const inMenu = !!state.titleMenuActive;
      const inOpening = !!(state.openingCutscene && state.openingCutscene.active);
      const inMenuOrIntro = inMenu || inOpening;
      const isStoryActive = !!(storyModeActive && storyStage < 3);
      const titleEl = document.getElementById('steamTitleScreen');
      if (titleEl) titleEl.classList.toggle('hidden', !inMenu);
      const ocEl = document.getElementById('openingCutsceneOverlay');
      if (ocEl) ocEl.classList.toggle('hidden', !inOpening);
      const introPill = document.getElementById('introOverlay');
      if (introPill && (inMenuOrIntro || qaMode || isStoryActive)) {
        introPill.classList.add('hidden');
      }
      const inDialogue = (activeModal === 'dialogue');
      const showTopHud = state.hudVisible && !inMenuOrIntro && !inDialogue;
      ['hudTopLeft', 'hudTopRight', 'centerPrompts'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('hidden', !showTopHud);
      });
      const cpEl = document.getElementById('centerPrompts');
      if (cpEl) cpEl.classList.toggle('story-bottom', isStoryActive);
      const barkElChrome = document.getElementById('npcBarkBar');
      if (barkElChrome) barkElChrome.classList.toggle('story-bottom', isStoryActive);
      // R3: Immersive Story Mode UI — hide sandbox/debug top toolbar clutter during active Story Mode
      const sandboxHeader = document.getElementById('sandboxHeaderCard');
      if (sandboxHeader) sandboxHeader.classList.toggle('hidden', isStoryActive);
      const sandboxBar = document.getElementById('sandboxModeBar');
      if (sandboxBar) sandboxBar.classList.toggle('hidden', isStoryActive);
      const btnToggleLm = document.getElementById('btnToggleLandmarks');
      if (btnToggleLm) btnToggleLm.classList.toggle('hidden', isStoryActive);
      const lmDrawer = document.getElementById('landmarkDrawer');
      if (lmDrawer && isStoryActive) lmDrawer.classList.add('hidden');
      if (isStoryActive && fxDrawer && !fxDrawer.classList.contains('hidden')) {
        fxDrawer.classList.add('hidden');
        const btnFx = document.getElementById('btnToggleFx');
        if (btnFx) {
          btnFx.style.borderColor = 'rgba(255, 255, 255, 0.15)';
          btnFx.style.color = '';
        }
      }
      const storyEscBtn = document.getElementById('btnStoryEscMenu');
      if (storyEscBtn) storyEscBtn.classList.toggle('hidden', !(showTopHud && isStoryActive));

      const showMusicChrome = state.hudVisible && !inMenuOrIntro && !isStoryActive;
      ['hudBottom', 'lyricBox'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('hidden', !showMusicChrome);
      });
      const restoreBtn = document.getElementById('btnShowHud');
      if (restoreBtn) restoreBtn.classList.toggle('hidden', state.hudVisible || inMenuOrIntro);
      syncQuestTrackerVisibility();
      syncMinimapUI();
      updateFpReticle(false);
      updateStoryHudUI();
    }

    const SAVE_STORAGE_KEY = 'nocturne_story_save_v1';
    const SETTINGS_STORAGE_KEY = 'nocturne_settings_v1';
    let _autoSaveBadgeTimer = null;
    let _periodicSaveAccum = 0.0;

    function formatSaveTime(ts) {
      if (!ts) return '';
      try {
        const d = new Date(ts);
        const pad = (n) => String(n).padStart(2, '0');
        return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
      } catch (_) {
        return '';
      }
    }

    function flashAutoSaveBadge(label) {
      const el = document.getElementById('autoSaveBadge');
      const txt = document.getElementById('autoSaveBadgeText');
      if (!el) return;
      if (txt) txt.textContent = label || '已自动存档';
      el.classList.remove('hidden');
      requestAnimationFrame(() => el.classList.add('is-visible'));
      if (_autoSaveBadgeTimer) clearTimeout(_autoSaveBadgeTimer);
      _autoSaveBadgeTimer = setTimeout(() => {
        el.classList.remove('is-visible');
        setTimeout(() => { el.classList.add('hidden'); }, 320);
      }, 2100);
    }

    function readSavedGameRaw() {
      try {
        const raw = window.localStorage ? window.localStorage.getItem(SAVE_STORAGE_KEY) : null;
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return null;
        return parsed;
      } catch (_) {
        return null;
      }
    }

    function clearSavedGame() {
      try {
        if (window.localStorage) window.localStorage.removeItem(SAVE_STORAGE_KEY);
      } catch (_) {}
      syncContinueButtonsUI();
      return { ok: true, hasSave: false };
    }

    function syncContinueButtonsUI() {
      const saved = readSavedGameRaw();
      const btnCont = document.getElementById('btnMenuContinue');
      const lblContTitle = document.getElementById('lblMenuContinueTitle');
      const lblContDesc = document.getElementById('lblMenuContinueDesc');
      const lblStoryTitle = document.getElementById('lblMenuStoryTitle');
      if (btnCont) {
        if (saved) {
          btnCont.classList.remove('hidden');
          const rawTitle = String(saved.chapterTitle || '').trim();
          const badgeTxt = String(saved.chapterBadge || ACT_SHORT_LABELS[saved.actIndex || 1] || ('夜的第' + (saved.actIndex || 1) + '章')).trim();
          const chapLabel = rawTitle
            ? (rawTitle.indexOf('夜的第') === 0 || rawTitle.indexOf('第') === 0 || rawTitle.indexOf('终章') === 0 ? rawTitle : (badgeTxt + ' · ' + rawTitle))
            : badgeTxt;
          if (lblContTitle) lblContTitle.textContent = '▶ 继续剧情 · ' + chapLabel;
          if (lblContDesc) {
            const medTxt = saved.medkitCount ? (' · 急救药 ×' + saved.medkitCount) : '';
            lblContDesc.textContent = '线索 ' + (saved.clueCount || 0) + '/12' + medTxt + ' · 上次存档 ' + formatSaveTime(saved.savedAt);
          }
          if (lblStoryTitle) lblStoryTitle.textContent = state.language === 'en' ? '🩸 RESTART STORY · SEVEN CHAPTERS OF THE NIGHT' : (state.language === 'zh-TW' ? '🩸 重新開始劇情 · 夜的七章' : '🩸 重新开始剧情 · 夜的七章');
        } else {
          btnCont.classList.add('hidden');
          if (lblStoryTitle) lblStoryTitle.textContent = tr('menuStoryTitle');
        }
      }
      const btnLoadPause = document.getElementById('btnPauseLoadLast');
      const hintLoadPause = document.getElementById('pauseLoadBtnHint');
      const pauseLastTxt = document.getElementById('pauseLastSaveText');
      if (btnLoadPause) {
        btnLoadPause.disabled = !saved;
      }
      const savedBadgeNorm = saved ? String(saved.chapterBadge || '').replace(/^第([一二三四五六七])章$/, '夜的第$1章').replace(/^终章$/, '夜的第七章') : '';
      if (hintLoadPause) {
        hintLoadPause.textContent = saved ? ((savedBadgeNorm || ACT_SHORT_LABELS[saved.actIndex || 1] || ('夜的第' + (saved.actIndex || 1) + '章')) + ' · 恢复') : '暂无存档';
      }
      if (pauseLastTxt) {
        pauseLastTxt.textContent = saved
          ? ('上次存档：' + formatSaveTime(saved.savedAt) + ' (' + (savedBadgeNorm || ACT_SHORT_LABELS[saved.actIndex || 1] || ('夜的第' + (saved.actIndex || 1) + '章')) + ' · 线索 ' + (saved.clueCount || 0) + '/12)')
          : '尚未生成本地存档（点击下方按钮或推进剧情自动保存）';
      }
    }

    function saveUserSettings() {
      try {
        if (!window.localStorage) return;
        const payload = {
          version: 1,
          quality: currentQuality,
          fpsLimit: state.fpsLimit,
          renderScale: currentRenderScale,
          language: state.language,
          baseFovDeg: state.baseFovDeg,
          mouseSensitivity: state.mouseSensitivity,
          masterVol: audio.masterVol,
          rainVolMult: state.rainVolMult
        };
        window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(payload));
      } catch (_) {}
    }

    function loadUserSettings() {
      try {
        const raw = window.localStorage ? window.localStorage.getItem(SETTINGS_STORAGE_KEY) : null;
        if (!raw) return false;
        const s = JSON.parse(raw);
        if (!s || typeof s !== 'object') return false;
        if (s.quality) setQuality(s.quality, true);
        if (typeof s.fpsLimit === 'number') setFpsLimit(s.fpsLimit, false);
        if (s.renderScale) setRenderScale(s.renderScale, false);
        if (s.language) setLanguage(s.language);
        if (typeof s.baseFovDeg === 'number') { state.baseFovDeg = clamp(s.baseFovDeg, 50, 90); state.fovDeg = state.baseFovDeg; }
        if (typeof s.mouseSensitivity === 'number') state.mouseSensitivity = clamp(s.mouseSensitivity, 0.3, 2.5);
        if (typeof s.masterVol === 'number' && typeof audio.setVolume === 'function') { audio.masterVol = clamp(s.masterVol, 0, 1.2); audio.setVolume(audio.masterVol); }
        if (typeof s.rainVolMult === 'number') state.rainVolMult = clamp(s.rainVolMult, 0, 1.5);
        return true;
      } catch (_) {
        return false;
      }
    }

    function saveGameProgress(reason, opts) {
      const o = opts || {};
      if (!questStory || typeof questStory.exportSaveState !== 'function') return { ok: false, error: 'no_quest' };
      refreshQuestSnapshot();
      const qSnap = questStory.exportSaveState();
      const invSnap = (worldInteractions && typeof worldInteractions.exportSaveState === 'function')
        ? worldInteractions.exportSaveState()
        : null;
      const openDoorIds = [];
      if (doorRuntime && Array.isArray(doorRuntime.doors)) {
        for (let i = 0; i < doorRuntime.doors.length; i++) {
          const d = doorRuntime.doors[i];
          if (d && (d.open > 0.5 || d.target > 0.5)) openDoorIds.push(d.id);
        }
      }
      const qs = cachedQuestState || questStory.getQuestState();
      const actNum = qSnap.actIndex || 1;
      const chapBadges = ['', '夜的第一章', '夜的第二章', '夜的第三章', '夜的第四章', '夜的第五章', '夜的第六章', '夜的第七章'];
      const payload = {
        version: 1,
        reason: reason || 'manual',
        savedAt: Date.now(),
        storyModeActive: !!storyModeActive,
        storyStage: storyModeActive ? storyStage : 0,
        actIndex: actNum,
        chapterBadge: qSnap.completed ? '夜的第七章 · 已完结' : (chapBadges[actNum] || ('夜的第' + actNum + '章')),
        chapterTitle: qs ? (qs.title || '') : '',
        clueCount: Array.isArray(qSnap.clueIds) ? qSnap.clueIds.length : 0,
        medkitCount: invSnap ? (invSnap.medkitCount || 0) : 0,
        player: {
          px: Number(state.px.toFixed(3)),
          py: Number(state.py.toFixed(3)),
          pz: Number(state.pz.toFixed(3)),
          yaw: Number(state.yaw.toFixed(4)),
          pitch: Number(state.pitch.toFixed(4)),
          mode: (state.mode === 'walk' || state.mode === 'firstperson') ? state.mode : 'firstperson',
          stealth: !!state.stealth,
          stamina: Number(clamp(state.stamina || 100, 10, 100).toFixed(1)),
          injured: !!state.injured,
          minimapOpen: !!state.minimapOpen,
          unreadJournalCount: state.unreadJournalCount || 0
        },
        timeOfDay: (weatherDirector && typeof weatherDirector.getTimeOfDay === 'function') ? weatherDirector.getTimeOfDay() : (state.timeOfDay || 'night'),
        weatherId: state.weatherId || 'clear_sky',
        openDoorIds: openDoorIds,
        quest: qSnap,
        inventory: invSnap
      };
      try {
        if (window.localStorage) {
          window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
        }
      } catch (err) {
        return { ok: false, error: String(err) };
      }
      saveUserSettings();
      syncContinueButtonsUI();
      updatePauseModalInfo();
      if (reason === 'manual' && !o.silent) {
        const statusTag = document.getElementById('pauseSaveStatusTag');
        if (statusTag) statusTag.textContent = '✓ 已保存 · ' + formatSaveTime(payload.savedAt).split(' ')[1];
        showToast('💾 进度已保存 · ' + payload.chapterBadge + ' (' + formatSaveTime(payload.savedAt) + ')');
        flashAutoSaveBadge('已手动保存 · ' + payload.chapterBadge);
      } else if (o.showBadge && !qaMode) {
        flashAutoSaveBadge('已自动存档 · ' + payload.chapterBadge);
      }
      return { ok: true, savedAt: payload.savedAt, actIndex: payload.actIndex, clueCount: payload.clueCount, medkitCount: payload.medkitCount };
    }

    function loadGameProgress(opts) {
      const o = opts || {};
      const saved = readSavedGameRaw();
      if (!saved) {
        if (!o.silent) showToast('暂无可读取的本地存档');
        return { ok: false, error: 'no_save' };
      }
      closeAllModals(false);
      clearTransientOverlays();
      state.paused = false;
      state._settingsReturnToPause = false;
      state.titleMenuActive = false;
      if (state.openingCutscene) {
        state.openingCutscene.active = false;
        state.openingCutscene.kind = null;
      }
      const ocEl = document.getElementById('openingCutsceneOverlay');
      const sCard = document.getElementById('openingStoryCard');
      const fCard = document.getElementById('openingFreeCard');
      if (ocEl) ocEl.classList.add('hidden');
      if (sCard) sCard.classList.add('hidden');
      if (fCard) fCard.classList.add('hidden');

      const wasStory = saved.storyModeActive !== false;
      storyModeActive = wasStory;
      if (wasStory && questStory && typeof questStory.importSaveState === 'function') {
        questStory.importSaveState(saved.quest);
      }
      refreshQuestSnapshot();
      const actNum = (saved.quest && saved.quest.actIndex) || saved.actIndex || 1;
      const isDone = !!(saved.quest && saved.quest.completed);
      storyStage = !wasStory ? 0 : (isDone ? 3 : (actNum >= 3 ? 2 : 1));

      if (worldInteractions && typeof worldInteractions.importSaveState === 'function' && saved.inventory) {
        if (worldInteractions.getState().seated) worldInteractions.standUp();
        if (worldInteractions.getState().hiding) worldInteractions.exitHide();
        worldInteractions.importSaveState(saved.inventory);
      }
      state.seated = false;
      state.hiding = false;
      state.activeHideKind = null;
      state.hideSpotYaw = null;

      if (doorRuntime && Array.isArray(doorRuntime.doors)) {
        const openSet = new Set(Array.isArray(saved.openDoorIds) ? saved.openDoorIds : []);
        for (let i = 0; i < doorRuntime.doors.length; i++) {
          const d = doorRuntime.doors[i];
          if (!d) continue;
          const isOpen = openSet.has(d.id) ? 1.0 : 0.0;
          d.open = isOpen;
          d.target = isOpen;
          doorRuntime.doorStates[d.id] = isOpen;
          updateDoorDynamics(d);
        }
      }

      const p = saved.player || {};
      const safeBound = Math.max(100.0, WORLD_BOUNDS - 4.0);
      const defCp = (N.CHAPTER_CHECKPOINTS && N.CHAPTER_CHECKPOINTS[actNum]) || { x: 0.0, y: 0.28, z: -324.0, yaw: 0.0 };
      state.px = Number.isFinite(p.px) ? clamp(p.px, -safeBound, safeBound) : defCp.x;
      state.pz = Number.isFinite(p.pz) ? clamp(p.pz, -safeBound, safeBound) : defCp.z;
      state.py = Number.isFinite(p.py) ? p.py : getGroundHeight(state.px, state.pz, (defCp.y || 0.28) + 0.5);
      state.yaw = Number.isFinite(p.yaw) ? Math.atan2(Math.sin(p.yaw), Math.cos(p.yaw)) : (defCp.yaw || 0.0);
      state._prevYaw = state.yaw;
      state.dYaw = 0.0;
      state.pitch = Number.isFinite(p.pitch) ? clamp(p.pitch, -1.22, 1.22) : 0.03;
      state.vx = 0; state.vy = 0; state.vz = 0; state.speed = 0;
      state.stealth = !!p.stealth;
      state.stealthCrouchBlend = state.stealth ? 1.0 : 0.0;
      state.stamina = Number.isFinite(p.stamina) ? clamp(p.stamina, 15, 100) : 100.0;
      state.staminaExhausted = false;
      state.injured = !!p.injured;
      state.injuryTimer = 0.0;
      state.injuryFlash = 0.0;
      state.killerCapturedTimer = 0.0;
      state.adrenalinePulse = 0.0;
      state.minimapOpen = (typeof p.minimapOpen === 'boolean') ? p.minimapOpen : !wasStory;
      state.unreadJournalCount = p.unreadJournalCount || 0;
      state.shownStealthTipOnce = true;

      state.currentBuilding = bldgIndex.findBuildingAt(state.px, state.py + 0.85, state.pz);
      state.indoorBlend = state.currentBuilding ? 1.0 : 0.0;
      enforceWorldAndNpcSafePose();
      if (!state.currentBuilding && (!Number.isFinite(state.py) || state.py <= WATER_Y + 0.08)) {
        state.px = defCp.x;
        state.pz = defCp.z;
        state.py = getGroundHeight(defCp.x, defCp.z, (defCp.y || 0.28) + 0.5);
        state.yaw = defCp.yaw || 0.0;
        state._prevYaw = state.yaw;
        enforceWorldAndNpcSafePose();
      }
      setMode((p.mode === 'walk' || p.mode === 'firstperson') ? p.mode : 'firstperson');

      if (weatherDirector) {
        const tod = saved.timeOfDay || (actNum < 3 && wasStory ? 'dusk' : 'night');
        const wid = saved.weatherId || (actNum < 3 && wasStory ? 'clear_sky' : 'thunder_tempest');
        if (typeof weatherDirector.setTimeOfDay === 'function') {
          weatherDirector.setTimeOfDay(tod, { immediate: true });
        }
        if (typeof weatherDirector.setWeather === 'function') {
          weatherDirector.setWeather(wid, { source: wasStory ? 'story' : 'manual', unlock: true, immediate: true });
        }
        state.timeOfDay = tod;
        state.weatherId = wid;
      }

      audio.stopStage2HorrorAudio();
      if (!wasStory || isDone) {
        if (killerAI && typeof killerAI.banish === 'function') killerAI.banish();
        audio.resumeNow();
        audio.play().catch(() => {});
      } else {
        audio.stopMusic();
        if (actNum < 3) {
          if (killerAI && typeof killerAI.banish === 'function') killerAI.banish();
        } else if (killerAI) {
          if (!state.injured && typeof killerAI.healInjury === 'function') killerAI.healInjury();
          if (typeof killerAI.resetForChapter === 'function') {
            killerAI.resetForChapter(actNum, { playerPos: [state.px, state.py, state.pz] });
          }
        }
      }

      pendingHistoryReset = true;
      const cam = state.mode === 'firstperson' ? computeFirstPersonCamera(1.0) : computeWalkCamera(1.0);
      state.lastCamPos[0] = cam.camX; state.lastCamPos[1] = cam.camY; state.lastCamPos[2] = cam.camZ;
      state.lastLookAt[0] = cam.lookX; state.lastLookAt[1] = cam.lookY; state.lastLookAt[2] = cam.lookZ;
      state._frameCamPos[0] = cam.camX; state._frameCamPos[1] = cam.camY; state._frameCamPos[2] = cam.camZ;
      state._frameLookAt[0] = cam.lookX; state._frameLookAt[1] = cam.lookY; state._frameLookAt[2] = cam.lookZ;
      updateCharacterController(0.016, weatherDirector ? weatherDirector.getState().params : null, computeIsFirstPerson(state));
      syncWeatherDrawerUI();
      syncModeChrome();
      updateRegionBanner();
      syncContinueButtonsUI();
      if (!o.silent) {
        showToast('📂 已读取存档 · ' + (saved.chapterBadge || ('第' + actNum + '章')) + (saved.chapterTitle ? ('：' + saved.chapterTitle) : ''));
      }
      return {
        ok: true,
        actIndex: actNum,
        clueCount: saved.clueCount || 0,
        medkitCount: saved.medkitCount || 0,
        pos: [state.px, state.py, state.pz]
      };
    }

    function updatePauseModalInfo() {
      const subEl = document.getElementById('pauseModeSubtitle');
      const metaEl = document.getElementById('pauseProgressMeta');
      refreshQuestSnapshot();
      const wiNow = worldInteractions ? worldInteractions.getState() : null;
      const lsNow = (worldInteractions && typeof worldInteractions.getLanternState === 'function') ? worldInteractions.getLanternState() : null;
      if (storyModeActive) {
        const qs = cachedQuestState || (questStory ? questStory.getQuestState() : null);
        const actNum = qs ? (qs.actIndex || 1) : 1;
        const clueCnt = (qs && Array.isArray(qs.clues)) ? qs.clues.length : 0;
        const medCnt = wiNow ? (wiNow.medkitCount || 0) : 0;
        const oilPct = lsNow && typeof lsNow.oil === 'number' ? Math.round(lsNow.oil * 100) : 100;
        if (subEl) subEl.textContent = '剧情模式 · 凶手追击、体力与灯油消耗已完全静止';
        if (metaEl) {
          const chapTxt = (qs && qs.title) ? qs.title : (ACT_SHORT_LABELS[actNum] || ('夜的第' + actNum + '章'));
          metaEl.textContent = chapTxt +
            ' · 线索 ' + clueCnt + '/12 · 急救药 ×' + medCnt + ' · 灯油 ' + oilPct + '%';
        }
      } else {
        if (subEl) subEl.textContent = '自由观赏模式 · 世界时间已静止';
        if (metaEl) metaEl.textContent = '自由漫游诺克维亚雾城 · 可随时保存设置或切换至剧情模式';
      }
      syncContinueButtonsUI();
    }

    function openPauseMenu(forceOpen) {
      const el = document.getElementById('pauseMenuModal');
      if (!el) return { ok: false, paused: false };
      if (state.titleMenuActive || (state.openingCutscene && state.openingCutscene.active)) {
        return { ok: false, paused: false };
      }
      const next = (typeof forceOpen === 'boolean') ? forceOpen : !state.paused;
      if (next) {
        if (activeModal && activeModal !== 'pause') {
          closeAllModals(true);
        }
        releasePointerLockSafe();
        clearActiveKeys();
        dragging = false;
        state.paused = true;
        state._settingsReturnToPause = false;
        activeModal = 'pause';
        audio.stopStage2HorrorAudio();
        if (storyModeActive && state.killerCapturedTimer <= 0) {
          saveGameProgress('pause_autosave', { silent: true });
        }
        const statusTag = document.getElementById('pauseSaveStatusTag');
        if (statusTag) statusTag.textContent = storyModeActive ? '✓ 已自动保存' : '自由模式';
        updatePauseModalInfo();
        el.classList.remove('hidden');
      } else {
        state.paused = false;
        state._settingsReturnToPause = false;
        el.classList.add('hidden');
        if (activeModal === 'pause') activeModal = null;
        dragging = false;
        state._prevYaw = state.yaw;
        state.dYaw = 0.0;
        pendingHistoryReset = true;
        lastMs = performance.now();
      }
      updateStoryHudUI();
      return { ok: true, paused: !!state.paused };
    }

    function openMainMenu() {
      if (storyModeActive && state.killerCapturedTimer <= 0) {
        saveGameProgress('exit_menu', { silent: true });
      }
      state.paused = false;
      state._settingsReturnToPause = false;
      closeAllModals(false);
      clearTransientOverlays();
      if (state.openingCutscene && state.openingCutscene.active) {
        state.openingCutscene.active = false;
        const sCard = document.getElementById('openingStoryCard');
        const fCard = document.getElementById('openingFreeCard');
        if (sCard) sCard.classList.add('hidden');
        if (fCard) fCard.classList.add('hidden');
      }
      releasePointerLockSafe();
      clearActiveKeys();
      if (weatherDirector && typeof weatherDirector.setTimeOfDay === 'function') {
        weatherDirector.setTimeOfDay('night', { immediate: true, resetWeatherOverrides: true });
      }
      if (weatherDirector && typeof weatherDirector.setWeather === 'function') {
        weatherDirector.setWeather('rain_mist', { source: 'manual', lock: false, immediate: true });
      }
      state.weatherId = 'rain_mist';
      state.timeOfDay = 'night';
      syncWeatherDrawerUI();
      state.titleMenuActive = true;
      pendingHistoryReset = true;
      syncContinueButtonsUI();
      syncModeChrome();
      return { ok: true, titleMenuActive: true };
    }

    function closeMainMenu() {
      state.titleMenuActive = false;
      pendingHistoryReset = true;
      syncModeChrome();
      return { ok: true, titleMenuActive: false };
    }

    function syncSettingsModalUI() {
      document.querySelectorAll('.fps-limit-btn').forEach(b => {
        b.classList.toggle('active', Number(b.dataset.fps) === state.fpsLimit);
      });
      document.querySelectorAll('.set-rscale-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.rscale === currentRenderScale);
      });
      document.querySelectorAll('.set-qual-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.quality === currentQuality);
      });
      document.querySelectorAll('.lang-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.lang === state.language);
      });
      applyFxOptions();
      const fovS = document.getElementById('setFovSlider');
      const fovV = document.getElementById('setFovVal');
      if (fovS) fovS.value = String(Math.round(state.baseFovDeg || 62));
      if (fovV) fovV.textContent = Math.round(state.baseFovDeg || 62) + '°';
      const sensS = document.getElementById('setSensSlider');
      const sensV = document.getElementById('setSensVal');
      if (sensS) sensS.value = String((state.mouseSensitivity || 1.0).toFixed(1));
      if (sensV) sensV.textContent = (state.mouseSensitivity || 1.0).toFixed(1) + 'x';
      const mvS = document.getElementById('setMasterVol');
      const mvV = document.getElementById('setMasterVolVal');
      if (mvS) mvS.value = String((audio.masterVol !== undefined ? audio.masterVol : 0.92).toFixed(2));
      if (mvV) mvV.textContent = Math.round((audio.masterVol !== undefined ? audio.masterVol : 0.92) * 100) + '%';
      const rvS = document.getElementById('setRainVol');
      const rvV = document.getElementById('setRainVolVal');
      if (rvS) rvS.value = String((state.rainVolMult !== undefined ? state.rainVolMult : 1.0).toFixed(2));
      if (rvV) rvV.textContent = Math.round((state.rainVolMult !== undefined ? state.rainVolMult : 1.0) * 100) + '%';
    }

    function openSettingsModal(forceOpen) {
      const el = document.getElementById('steamSettingsModal');
      if (!el) return { ok: false, open: false };
      const next = (typeof forceOpen === 'boolean') ? forceOpen : (activeModal !== 'settings');
      if (next) {
        clearPendingModalClose();
        if (dialogueModalEl) dialogueModalEl.classList.add('hidden');
        if (journalModalEl) journalModalEl.classList.add('hidden');
        if (puzzleModalEl) puzzleModalEl.classList.add('hidden');
        const pauseEl0 = document.getElementById('pauseMenuModal');
        if (pauseEl0) pauseEl0.classList.add('hidden');
        releasePointerLockSafe();
        clearActiveKeys();
        dragging = false;
        activeModal = 'settings';
        syncSettingsModalUI();
        el.classList.remove('hidden');
      } else {
        saveUserSettings();
        el.classList.add('hidden');
        if (activeModal === 'settings') activeModal = null;
        if (state._settingsReturnToPause) {
          state._settingsReturnToPause = false;
          openPauseMenu(true);
          return { ok: true, open: false, returnedToPause: true };
        }
        dragging = false;
        state._prevYaw = state.yaw;
        state.dYaw = 0.0;
        pendingHistoryReset = true;
        lastMs = performance.now();
      }
      updateStoryHudUI();
      return { ok: true, open: activeModal === 'settings' };
    }

    function skipOpeningCutscene(silent) {
      const oc = state.openingCutscene;
      if (!oc || !oc.active) return { ok: true, openingCutsceneActive: false };
      const kind = oc.kind;
      oc.active = false;
      oc.kind = null;
      const ocEl = document.getElementById('openingCutsceneOverlay');
      const sCard = document.getElementById('openingStoryCard');
      const fCard = document.getElementById('openingFreeCard');
      if (ocEl) ocEl.classList.add('hidden');
      if (sCard) sCard.classList.add('hidden');
      if (fCard) fCard.classList.add('hidden');
      state.hidePlayer = false;
      dragging = false;
      clearActiveKeys();
      state._prevYaw = state.yaw;
      state.dYaw = 0.0;
      lastMs = performance.now();
      pendingHistoryReset = true;
      if (state.mode === 'firstperson') {
        const fpCam = computeFirstPersonCamera(0.016);
        state.lastCamPos[0] = fpCam.camX; state.lastCamPos[1] = fpCam.camY; state.lastCamPos[2] = fpCam.camZ;
        state.lastLookAt[0] = fpCam.lookX; state.lastLookAt[1] = fpCam.lookY; state.lastLookAt[2] = fpCam.lookZ;
        state._frameCamPos[0] = fpCam.camX; state._frameCamPos[1] = fpCam.camY; state._frameCamPos[2] = fpCam.camZ;
        state._frameLookAt[0] = fpCam.lookX; state._frameLookAt[1] = fpCam.lookY; state._frameLookAt[2] = fpCam.lookZ;
        updateCharacterController(0.016, weatherDirector ? weatherDirector.getState().params : null, true);
      }
      syncModeChrome();
      if (kind === 'story' && !silent && !state.shownStealthTipOnce && !qaMode) {
        state.shownStealthTipOnce = true;
        showToast(tr('stealthTipOnce'), false, 4500);
        triggerQuestPing({ duration: 5.0, peekDuration: 5.0, source: 'auto', silent: true });
      }
      return { ok: true, openingCutsceneActive: false };
    }

    function startFreeRoamMode(opts) {
      const o = opts || {};
      const withIntro = !!o.withIntro;
      closeAllModals(false);
      clearTransientOverlays();
      state.titleMenuActive = false;
      storyModeActive = false;
      storyStage = 0;
      state.minimapOpen = true;
      state.stealth = false;
      state.stealthCrouchBlend = 0.0;
      state.stealthSlipTimer = 0.0;
      state.activeHideKind = null;
      state.hideSpotYaw = null;
      state.injured = false;
      state.injuryTimer = 0.0;
      state.injuryFlash = 0.0;
      state.adrenalinePulse = 0.0;
      state.killerCapturedTimer = 0.0;
      state.stamina = 100.0;
      state.staminaExhausted = false;
      state._exertionBreathTimer = 0.0;
      state.transientAlertTimer = 0.0;
      state.transientAlertText = '';
      if (worldInteractions) {
        if (worldInteractions.getState().seated) worldInteractions.standUp();
        if (worldInteractions.getState().hiding) worldInteractions.exitHide();
        state.seated = false;
        state.hiding = false;
      }
      audio.stopStage2HorrorAudio();
      if (killerAI && typeof killerAI.banish === 'function') killerAI.banish();
      const plaza = computeHeroSpotConfig('plaza', LANDMARKS, interiors, bldgIndex, doorRuntime);
      state.px = plaza.px;
      state.pz = plaza.pz;
      state.py = getGroundHeight(plaza.px, plaza.pz, (plaza.py || 0) + 0.5);
      state.yaw = plaza.yaw;
      state._prevYaw = state.yaw;
      state.pitch = plaza.pitch || 0.02;
      setMode('firstperson');
      resetWingtipTrails();
      state.ravenMorphBurstT = 0.0;
      if (weatherDirector && typeof weatherDirector.setTimeOfDay === 'function') {
        weatherDirector.setTimeOfDay('night', { immediate: true, resetWeatherOverrides: true });
      }
      if (weatherDirector && typeof weatherDirector.setWeather === 'function') {
        weatherDirector.setWeather('rain_mist', { source: 'manual', lock: false, immediate: true });
      }
      state.weatherId = 'rain_mist';
      state.timeOfDay = 'night';
      audio.resumeNow();
      audio.play().catch(() => {});
      const sCard = document.getElementById('openingStoryCard');
      const fCard = document.getElementById('openingFreeCard');
      if (withIntro) {
        state.openingCutscene = { active: true, kind: 'free', time: 0.0, duration: 3.6, bolt1Fired: false, bolt2Fired: false };
        if (sCard) sCard.classList.add('hidden');
        if (fCard) fCard.classList.remove('hidden');
        pendingHistoryReset = true;
      } else {
        state.openingCutscene = { active: false, kind: null, time: 0.0, duration: 3.6, bolt1Fired: false, bolt2Fired: false };
        if (sCard) sCard.classList.add('hidden');
        if (fCard) fCard.classList.add('hidden');
      }
      refreshQuestSnapshot();
      syncWeatherDrawerUI();
      syncModeChrome();
      updateRegionBanner();
      return {
        ok: true,
        storyModeActive: false,
        storyStage: 0,
        mode: state.mode,
        openingCutsceneActive: !!(state.openingCutscene && state.openingCutscene.active),
        audioPlaying: !!audio.playing
      };
    }

    function startStoryMode(opts) {
      const o = opts || {};
      const withIntro = !!o.withIntro;
      closeAllModals(false);
      clearTransientOverlays();
      state.titleMenuActive = false;
      storyModeActive = true;
      storyStage = 1;
      state.minimapOpen = false;
      state.stealth = false;
      state.stealthCrouchBlend = 0.0;
      state.stealthSlipTimer = 0.0;
      state.activeHideKind = null;
      state.hideSpotYaw = null;
      state.injured = false;
      state.injuryTimer = 0.0;
      state.injuryFlash = 0.0;
      state._prevKillerState = 'PATROL';
      state.adrenalinePulse = 0.0;
      state.killerCapturedTimer = 0.0;
      state.stamina = 100.0;
      state.staminaExhausted = false;
      state._exertionBreathTimer = 0.0;
      state.transientAlertTimer = 0.0;
      state.transientAlertText = '';
      if (worldInteractions) {
        if (worldInteractions.getState().seated) worldInteractions.standUp();
        if (worldInteractions.getState().hiding) worldInteractions.exitHide();
        state.seated = false;
        state.hiding = false;
      }
      audio.stopStage2HorrorAudio();
      audio.stopMusic();
      const cp1 = (N.CHAPTER_CHECKPOINTS && N.CHAPTER_CHECKPOINTS[1]) || { x: 0.0, y: 0.28, z: -324.0, yaw: 0.0 };
      state.px = cp1.x;
      state.pz = cp1.z;
      state.py = getGroundHeight(cp1.x, cp1.z, (cp1.y || 0.28) + 0.5);
      state.yaw = cp1.yaw !== undefined ? cp1.yaw : 0.0;
      state._prevYaw = state.yaw;
      state.dYaw = 0.0;
      state.pitch = 0.04;
      enforceWorldAndNpcSafePose();
      setMode('firstperson');
      resetWingtipTrails();
      state.ravenMorphBurstT = 0.0;
      if (questStory && typeof questStory.startStoryMode === 'function') {
        questStory.startStoryMode();
      }
      if (killerAI && typeof killerAI.banish === 'function') {
        killerAI.banish();
      }
      if (weatherDirector && typeof weatherDirector.setTimeOfDay === 'function') {
        weatherDirector.setTimeOfDay('dusk', { immediate: true, resetWeatherOverrides: true });
      }
      if (weatherDirector && typeof weatherDirector.setWeather === 'function') {
        weatherDirector.setWeather('clear_sky', { source: 'story', unlock: true, immediate: true });
      }
      state.weatherId = 'clear_sky';
      state.timeOfDay = 'dusk';
      const sCard = document.getElementById('openingStoryCard');
      const fCard = document.getElementById('openingFreeCard');
      if (withIntro) {
        state.openingCutscene = { active: true, kind: 'story', time: 0.0, duration: 6.2, bolt1Fired: false, bolt2Fired: false };
        if (sCard) sCard.classList.remove('hidden');
        if (fCard) fCard.classList.add('hidden');
        pendingHistoryReset = true;
      } else {
        state.openingCutscene = { active: false, kind: null, time: 0.0, duration: 6.2, bolt1Fired: false, bolt2Fired: false };
        if (sCard) sCard.classList.add('hidden');
        if (fCard) fCard.classList.add('hidden');
        if (!state.shownStealthTipOnce && !qaMode) {
          state.shownStealthTipOnce = true;
          showToast(tr('stealthTipOnce'), false, 4500);
        }
      }
      refreshQuestSnapshot();
      syncWeatherDrawerUI();
      syncModeChrome();
      updateRegionBanner();
      return {
        ok: true,
        storyModeActive,
        storyStage,
        mode: state.mode,
        openingCutsceneActive: !!(state.openingCutscene && state.openingCutscene.active),
        minimapOpen: state.minimapOpen,
        audioPlaying: !!audio.playing,
        actId: cachedQuestState ? cachedQuestState.actId : 'act_1'
      };
    }

    function toggleStealth(forceVal, silent) {
      if (state.mode === 'raven' || state.mode === 'tram' || state.mode === 'gondola' || state.mode === 'cinema') {
        if (!silent) showToast('当前形态无法切换熄灯潜行');
        return false;
      }
      const next = (typeof forceVal === 'boolean') ? forceVal : !state.stealth;
      if (next !== state.stealth) {
        state.stealth = next;
        if (state.stealth) {
          // Silent 1.20s corner-slip burst (6.8 -> 4.45 m/s, 0 sprint noise!) when toggling X while moving or chased
          const inDanger = (storyStage === 2) || !!(storyModeActive && killerAI && typeof killerAI.isChasing === 'function' && killerAI.isChasing());
          if (state.speed > 1.2 || inDanger) {
            state.stealthSlipTimer = 1.20;
          }
        } else {
          state.stealthSlipTimer = 0.0;
        }
        audio.resumeNow();
        audio.playLanternToggle(state.stealth);
        audio.playCloakRustle([state.px, state.py + 1.0, state.pz], state.stealth ? 0.92 : 0.72);
      }
      updateStoryHudUI();
      if (!silent) {
        const isPeacefulDusk = !!(storyModeActive && storyStage < 2 && cachedQuestState && (cachedQuestState.actIndex || 1) <= 2);
        if (isPeacefulDusk) {
          showToast(state.stealth ? '已收起手提灯并放轻脚步 (X 点亮)' : '已重新点亮黄铜手提灯 (X 收起)');
        } else {
          showToast(state.stealth ? '已熄灯下蹲潜伏 · 拐角静步疾滑并隐入暗影 (X 亮灯)' : '已重燃手提灯 · 46m 内易被凶影察觉 (X 熄灯)');
        }
      }
      return state.stealth;
    }

    function summonKillerChase() {
      audio.resumeNow();
      closeAllModals(false);
      if (state.mode === 'raven' || state.mode === 'tram' || state.mode === 'gondola' || state.mode === 'cinema') {
        setMode('firstperson');
      }
      if (!storyModeActive || storyStage >= 3) {
        storyModeActive = true;
        storyStage = 2;
        audio.stopMusic();
        if (questStory && typeof questStory.startStoryMode === 'function') {
          const qs = questStory.getQuestState();
          if (!qs || qs.completed) questStory.startStoryMode();
        }
      } else {
        storyStage = 2;
      }
      state.injured = false;
      state.injuryTimer = 0.0;
      state.injuryFlash = 0.0;
      state.killerCapturedTimer = 0.0;
      if (killerAI) {
        if (typeof killerAI.healInjury === 'function') killerAI.healInjury();
        if (typeof killerAI.forceChase === 'function') {
          killerAI.forceChase({ targetPos: [state.px, state.py, state.pz] });
        } else if (typeof killerAI.notifyNoise === 'function') {
          killerAI.notifyNoise(state.px, state.py, state.pz, 60.0, 'summon');
        }
        const kSt = killerAI.getState();
        const kPos = kSt ? [kSt.x, kSt.y + 1.6, kSt.z] : [state.px, state.py + 1.6, state.pz];
        audio.playKillerSpotStinger(kPos);
        state._prevKillerState = (kSt && kSt.state) ? kSt.state : 'CHASE';
      }
      state.adrenalinePulse = Math.max(state.adrenalinePulse || 0, 0.82);
      updateStoryHudUI();
      showToast('💀 十一月送葬人已现身附近暗巷！疾跑 (Shift) 或拐角按 X 熄灯甩脱！');
      return { ok: true, storyModeActive, killer: killerAI ? killerAI.getState() : null };
    }

    let lastCinemaShotIdx = -1;
    let inSkipFinale = false;
    function setMode(m) {
      m = normalizeMode(m);
      if (m === 'raven') {
        if (state.currentBuilding) {
          showToast('室内无法化身夜鸦');
          return { ok: false, reason: 'indoor' };
        }
        if (storyModeActive && killerAI && killerAI.isChasing()) {
          showToast('凶影追猎中·无法化身夜鸦');
          return { ok: false, reason: 'chase' };
        }
      }
      if (state.spyglass && state.spyglass.active) {
        state.spyglass.active = false;
      }
      if (worldInteractions) {
        const wiSt = worldInteractions.getState();
        if (wiSt.seated) worldInteractions.standUp();
        if (wiSt.hiding) worldInteractions.exitHide();
        state.seated = false;
        state.hiding = false;
      }
      if (state.finaleCutscene && state.finaleCutscene.active) {
        state.finaleCutscene.active = false;
        state.finaleCutscene.time = 0.0;
        state.finaleCutscene.lastShot = -1;
        if (questStory && typeof questStory.isCutsceneActive === 'function' && questStory.isCutsceneActive() && typeof questStory.setCutsceneActive === 'function') {
          inSkipFinale = true;
          questStory.setCutsceneActive(false, { restoreMode: m === 'firstperson' ? 'firstperson' : 'walk' });
          inSkipFinale = false;
        }
      }
      state.hidePlayer = false;
      if (state.mode === 'raven' && m !== 'raven') {
        audio.playRavenMorph(false);
        resetWingtipTrails();
        state.ravenMorphBurstT = computeIsFirstPerson({ mode: m, gondolaFirstPerson: state.gondolaFirstPerson }) ? 0.0 : 0.45;
        snapRavenToDryGround();
        enforceNpcClearance(state, npcManager, collisionWorld, playerRadius, playerHeight, 0.82);
      }
      if (state.mode === 'tram' && m !== 'tram') {
        const tp = safeTramPose(state.tramProgress);
        state.px = tp.x + Math.cos(tp.yaw) * 3.4;
        state.pz = tp.z + Math.sin(tp.yaw) * 3.4;
        state.py = Math.max(WATER_Y + 0.5, getGroundHeight(state.px, state.pz, tp.y + 0.5));
        enforceNpcClearance(state, npcManager, collisionWorld, playerRadius, playerHeight, 0.82);
      }
      if (state.mode === 'gondola' && m !== 'gondola') {
        const dry = nearestDryQuaySpot(state.px, state.pz);
        state.px = dry.x;
        state.pz = dry.z;
        state.py = Math.max(WATER_Y + 0.5, getGroundHeight(dry.x, dry.z, 0.5));
        enforceNpcClearance(state, npcManager, collisionWorld, playerRadius, playerHeight, 0.82);
        state.gondolaPose = null;
      }
      if (m === 'cinema' || state.mode === 'cinema') {
        lastCinemaShotIdx = -1;
      }
      if (state.mode === 'firstperson' && m !== 'firstperson') {
        releasePointerLockSafe();
      }
      state.mode = m;
      if (m === 'walk' || m === 'firstperson') {
        state.preSitMode = m;
      }
      pendingHistoryReset = true;
      state.pianoSoloTimer = 0;
      state.playingPiano = false;
      if (m === 'walk') {
        state.lookOffsetY = 1.7;
        state.pitch = clamp(state.pitch, -0.78, 0.58);
        enforceWorldAndNpcSafePose();
      } else if (m === 'firstperson') {
        state.pitch = clamp(state.pitch, -1.25, 1.25);
        state.fovDeg = 62;
        enforceWorldAndNpcSafePose();
        const fpCam = computeFirstPersonCamera(0.016);
        state.lastCamPos[0] = fpCam.camX; state.lastCamPos[1] = fpCam.camY; state.lastCamPos[2] = fpCam.camZ;
        state.lastLookAt[0] = fpCam.lookX; state.lastLookAt[1] = fpCam.lookY; state.lastLookAt[2] = fpCam.lookZ;
        state._frameCamPos[0] = fpCam.camX; state._frameCamPos[1] = fpCam.camY; state._frameCamPos[2] = fpCam.camZ;
        state._frameLookAt[0] = fpCam.lookX; state._frameLookAt[1] = fpCam.lookY; state._frameLookAt[2] = fpCam.lookZ;
        updateCharacterController(0.016, weatherDirector ? weatherDirector.getState().params : null, true);
      } else if (m === 'raven') {
        state.stealth = false;
        state.currentBuilding = null;
        state.indoorBlend = 0.0;
        const groundY = getGroundHeight(state.px, state.pz, state.py + 0.5);
        state.py = Math.max(state.py + 2.4, Math.max(WATER_Y + 2.5, groundY + 2.6));
        state.ravenSpeed = 24.0;
        state.ravenBank = 0.0;
        state.ravenFlapDrive = 0.8;
        state.ravenDiving = false;
        state.ravenMorphBurstT = 0.65;
        state.pitch = clamp(state.pitch, -0.85, 0.75);
        state.fovDeg = 64;
        resetWingtipTrails();
        audio.playRavenMorph(true);
        showToast('化身夜鸦翱翔 · W/Space 振翅爬升 · Shift 俯冲 · E 鸦鸣');
      } else if (m === 'gondola') {
        state.gondolaSpeed = 1.0;
        const gp = safeGondolaPose(state.gondolaT);
        state.gondolaPose = gp;
        state.px = gp.x;
        state.py = gp.y + 0.56;
        state.pz = gp.z;
        state.currentBuilding = null;
        state.indoorBlend = 0.0;
        state.yaw = 0.0;
        state.pitch = clamp(state.pitch, -0.75, 0.55);
        state.fovDeg = state.gondolaFirstPerson ? 60 : 54;
      }
      const isFPView = m === 'firstperson' || (m === 'gondola' && state.gondolaFirstPerson);
      updateFpReticle(false);
      canvas.style.cursor = isFPView ? 'crosshair' : 'grab';
      document.querySelectorAll('.mode-btn').forEach(b => {
        const bMode = normalizeMode(b.dataset.mode);
        const act = bMode === m;
        b.style.borderColor = act ? 'rgba(243, 201, 139, 0.88)' : 'rgba(198, 212, 240, 0.16)';
        b.style.background = act ? 'rgba(243, 201, 139, 0.16)' : 'rgba(7, 10, 18, 0.74)';
        b.style.color = act ? '#f6d49c' : 'rgba(236, 242, 252, 0.92)';
      });
      return { ok: true, mode: state.mode };
    }

    function setQuality(q, fromUser) {
      currentQuality = q;
      if (fromUser) userLockedQuality = true;
      lowFpsTimer = 0.0;
      pendingHistoryReset = true;
      if (typeof engine.setQuality === 'function') {
        engine.setQuality(q);
      }
      if (q === 'medium') {
        fxOptions.taa = false;
        fxOptions.pom = false;
        fxOptions.ssao = true;
        fxOptions.ssr = false;
        fxOptions.godRays = false;
        fxOptions.lensRain = false;
        fxOptions.bloom = true;
      } else {
        fxOptions.taa = true;
        fxOptions.pom = true;
        fxOptions.ssao = true;
        fxOptions.ssr = true;
        fxOptions.godRays = true;
        fxOptions.lensRain = true;
        fxOptions.bloom = true;
      }
      applyFxOptions();
      document.querySelectorAll('.qual-btn').forEach(b => {
        const act = b.dataset.quality === q;
        b.style.borderColor = act ? 'rgba(147, 197, 253, 0.85)' : 'rgba(198, 212, 240, 0.15)';
        b.style.background = act ? 'rgba(147, 197, 253, 0.18)' : 'transparent';
        b.style.color = act ? '#bfdbfe' : 'rgba(182, 196, 222, 0.78)';
      });
      document.querySelectorAll('.set-qual-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.quality === q);
      });
    }

    function setRenderScale(mode, announce) {
      const m = ['auto', 'native1x', 'quality', 'native2x'].includes(mode) ? mode : 'auto';
      currentRenderScale = m;
      pendingHistoryReset = true;
      if (typeof engine.setRenderScale === 'function') {
        engine.setRenderScale(m);
      }
      const labels = { auto: '自适应 60帧', native1x: '原生 1x', quality: '画质 1.45x', native2x: '原生 2x' };
      const badge = document.getElementById('rscaleBadge');
      if (badge) badge.textContent = labels[m] || m;
      document.querySelectorAll('.rscale-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.rscale === m);
      });
      document.querySelectorAll('.set-rscale-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.rscale === m);
      });
      if (announce) {
        showToast('Retina 渲染分辨率已切换：' + (labels[m] || m));
      }
    }

    const fxDrawer = document.getElementById('fxDrawer');
    const questTrackerEl = document.getElementById('questTracker');
    const questBodyEl = document.getElementById('questBody');
    let questCollapsed = false;
    let breadcrumbEnabled = true;

    function syncQuestTrackerVisibility() {
      if (!questTrackerEl) return;
      const fxOpen = !!(fxDrawer && !fxDrawer.classList.contains('hidden'));
      const inMenuOrIntro = !!(state.titleMenuActive || (state.openingCutscene && state.openingCutscene.active));
      questTrackerEl.classList.toggle('hidden', !storyModeActive || !state.hudVisible || inMenuOrIntro || fxOpen);
    }

    function toggleQuestCollapse(forceState) {
      questCollapsed = (typeof forceState === 'boolean') ? forceState : !questCollapsed;
      if (questBodyEl) questBodyEl.classList.toggle('hidden', questCollapsed);
      const btn = document.getElementById('btnToggleQuest');
      if (btn) btn.textContent = questCollapsed ? '▸' : '▾';
    }

    function toggleFxDrawer() {
      if (!fxDrawer) return;
      if (storyModeActive && storyStage < 3) return;
      fxDrawer.classList.toggle('hidden');
      const open = !fxDrawer.classList.contains('hidden');
      const btn = document.getElementById('btnToggleFx');
      if (btn) {
        btn.style.borderColor = open ? 'rgba(243, 201, 139, 0.75)' : 'rgba(255, 255, 255, 0.15)';
        btn.style.color = open ? '#f6d49c' : '';
      }
      syncQuestTrackerVisibility();
    }

    let pendingScreenshot = false;
    function requestPhotoScreenshot() { pendingScreenshot = true; }
    function executePhotoScreenshot() {
      pendingScreenshot = false;
      try {
        const flash = document.getElementById('shutterFlash');
        if (flash) {
          flash.style.opacity = '0.55';
          setTimeout(() => { flash.style.opacity = '0'; }, 120);
        }
        const dataUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        const tag = state.currentBuilding ? state.currentBuilding.id : ((state.nearestLandmark && state.nearestLandmark.id) || 'nocturne');
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        link.download = 'nocturne_3d_' + tag + '_' + stamp + '.png';
        link.href = dataUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showToast('已保存 3A 高清实景摄影截图 (PNG)');
      } catch (err) {
        console.warn('[PhotoMode] Screenshot capture failed:', err);
        showToast('截图保存失败，请检查浏览器权限');
      }
    }

    // Solid substepped player movement solver (shared by real-time WASD AND NOCTURNE_QA.walkTo!)
    function movePlayerSolid(dx, dz) {
      return solveSolidMove(state, dx, dz, collisionWorld, bldgIndex, WATER_Y, playerRadius, playerHeight, npcManager);
    }

    // Shared safe-pose enforcer across teleport, mode transitions, minimap click, tram exit & finale skip
    function enforceWorldAndNpcSafePose() {
      const col = collisionWorld.resolveCircle(state.px, state.py, state.pz, playerRadius, playerHeight);
      state.px = col.x;
      state.pz = col.z;
      const pushClearOfAngel = () => {
        if (state.py >= 18.0 && !(state.finaleCutscene && state.finaleCutscene.active)) {
          const ax = cemeteryPos[0], az = cemeteryPos[2];
          const dx = state.px - ax, dz = state.pz - az;
          const dAngel = Math.hypot(dx, dz);
          if (dAngel < 3.50) {
            if (dAngel > 1e-5) {
              state.px = ax + (dx / dAngel) * 3.502;
              state.pz = az + (dz / dAngel) * 3.502;
            } else {
              state.px = ax - 2.476;
              state.pz = az + 2.476;
            }
          }
        }
      };
      pushClearOfAngel();
      enforceNpcClearance(state, npcManager, collisionWorld, playerRadius, playerHeight, 0.82);
      pushClearOfAngel();
      const refY = Number.isFinite(state.py) ? (state.py + 0.5) : 1.0;
      const b = bldgIndex.findBuildingAt(state.px, refY, state.pz) ||
        bldgIndex.findBuildingAt(state.px, safeWalkableY(state.px, state.pz, refY) + 0.5, state.pz);
      state.py = b ? (b.oy + 0.02) : getGroundHeight(state.px, state.pz, refY);
      state.currentBuilding = bldgIndex.findBuildingAt(state.px, state.py + 0.5, state.pz);
      state.indoorBlend = state.currentBuilding ? 1.0 : 0.0;
    }

    function teleportToLandmark(lm) {
      const spotId = (typeof lm === 'string') ? lm : (lm && lm.id ? lm.id : 'plaza');
      const cfg = computeHeroSpotConfig(spotId, LANDMARKS, interiors, bldgIndex, doorRuntime);
      const lmObj = (typeof lm === 'object' && lm) ? lm : (cfg.landmark || LANDMARKS[0]);
      const keepFP = state.mode === 'firstperson' && cfg.mode !== 'tram' && cfg.mode !== 'gondola';
      setMode(keepFP ? 'firstperson' : (cfg.mode || 'walk'));
      if (cfg.px !== undefined) {
        state.px = cfg.px;
        state.pz = cfg.pz;
        state.py = cfg.py !== undefined ? cfg.py : getGroundHeight(cfg.px, cfg.pz, 1.0);
      } else {
        state.px = lmObj.x;
        state.pz = lmObj.z;
        state.py = getGroundHeight(lmObj.x, lmObj.z, 1.0);
      }
      if (state.mode === 'walk' || state.mode === 'firstperson') {
        enforceWorldAndNpcSafePose();
      } else {
        enforceNpcClearance(state, npcManager, collisionWorld, playerRadius, playerHeight, 0.82);
      }
      state.vx = 0;
      state.vz = 0;
      state.yaw = cfg.yaw !== undefined ? cfg.yaw : (lmObj.yaw || 0);
      state._prevYaw = state.yaw;
      state.pitch = cfg.pitch !== undefined ? cfg.pitch : (lmObj.pitch || 0.08);
      if (state.mode === 'firstperson') state.pitch = clamp(state.pitch, -1.25, 1.25);
      state.camDist = cfg.camDist || 7.6;
      state.smoothCamDist = state.camDist;
      state.shoulderOffset = cfg.shoulderOffset !== undefined ? cfg.shoulderOffset : 1.25;
      state.lookOffsetY = cfg.lookOffsetY || 1.9;
      state.fovDeg = state.mode === 'firstperson' ? 62 : (cfg.fovDeg || 56);
      state.smoothFovDeg = state.fovDeg;
      state.roseBurst = Math.max(state.roseBurst, 0.85);
      state.nearestLandmark = lmObj;
      clearTransientOverlays({ keepToast: true, keepFeedback: true, keepChapterCard: true });
      state.currentBuilding = bldgIndex.findBuildingAt(state.px, state.py + 0.5, state.pz);
      state.indoorBlend = state.currentBuilding ? 1.0 : 0.0;
      pendingHistoryReset = true;
      const cam = state.mode === 'firstperson' ? computeFirstPersonCamera(1.0) : computeWalkCamera(1.0);
      state.lastCamPos[0] = cam.camX; state.lastCamPos[1] = cam.camY; state.lastCamPos[2] = cam.camZ;
      state.lastLookAt[0] = cam.lookX; state.lastLookAt[1] = cam.lookY; state.lastLookAt[2] = cam.lookZ;
      updateCharacterController(0.016, weatherDirector ? weatherDirector.getState().params : null, computeIsFirstPerson(state));
      syncAudioEnvironment(0.016, true);
      updateRegionBanner();
      const destLabel = String(
        (lm && typeof lm === 'object' && lm.name) ||
        cfg.alleyLabel ||
        (Array.isArray(N.ALLEY_SPOTS) && (N.ALLEY_SPOTS.find(s => s && s.id === spotId) || {}).name) ||
        (lmObj && lmObj.name) ||
        spotId
      ).replace(/^\d+\.\s*/, '');
      showToast('已传送至 · ' + destLabel);
    }

    function findNearestDoor() {
      let best = null, bestD = 1e9;
      const doors = doorRuntime.doors;
      for (let i = 0; i < doors.length; i++) {
        const d = doors[i];
        const dy = Math.abs(state.py - d.y0);
        if (dy > 3.5) continue;
        const dist = Math.hypot(state.px - d.cx, state.pz - d.cz);
        if (dist < bestD) { bestD = dist; best = d; }
      }
      state.nearestDoor = best;
      state.nearestDoorDist = bestD;
      return { door: best, dist: bestD };
    }

    function toggleDoor(d, forceTarget) {
      if (!d) return;
      d.qaPinned = false;
      const nextTarget = (forceTarget !== undefined) ? forceTarget : (d.target < 0.5 ? 1.0 : 0.0);
      const isSlam = nextTarget < 0.5 && (state.isSprinting || (storyModeActive && killerAI && killerAI.isChasing()));

      // Player-in-doorway crush guard before latching closed
      if (nextTarget < 0.5) {
        const distDoor = Math.hypot(state.px - d.cx, state.pz - d.cz);
        if (distDoor < 0.75) {
          const nx = d.outX || 0, nz = d.outZ || 1;
          const side = ((state.px - d.cx) * nx + (state.pz - d.cz) * nz) >= 0 ? 1 : -1;
          state.px = d.cx + nx * side * 0.86;
          state.pz = d.cz + nz * side * 0.86;
          enforceWorldAndNpcSafePose();
        }
      }

      d.target = nextTarget;
      d.autoCloseTimer = 0.0;
      if (isSlam) {
        d.open = 0.0;
        doorRuntime.doorStates[d.id] = 0.0;
        updateDoorDynamics(d);
        if (killerAI && typeof killerAI.notifyNoise === 'function') {
          killerAI.notifyNoise(d.cx, d.y0 || 0, d.cz, 24.0, 'door_slam');
        }
      }
      audio.playDoorSound(nextTarget >= 0.5, [d.cx, (d.y0 || 0) + 1.2, d.cz]);
      state.doorInteract = {
        type: 'door',
        t0to1: 0.0,
        dur: 0.65,
        handTarget: [d.handleX, d.handleY, d.handleZ]
      };
      showToast(isSlam ? ('猛力甩门阻挡 · ' + d.label) : (nextTarget >= 0.5 ? ('推开门扉 · ' + d.label) : ('轻轻合上门扉 · ' + d.label)));
    }

    function updateDoors(dt) {
      const doors = doorRuntime.doors;
      for (let i = 0; i < doors.length; i++) {
        const d = doors[i];
        if ((d.bashedCooldown || 0) > 0) {
          d.bashedCooldown = Math.max(0, d.bashedCooldown - dt);
        }
        if ((d._killerHoldTimer || 0) > 0) {
          d._killerHoldTimer = Math.max(0, d._killerHoldTimer - dt);
          d.autoCloseTimer = d._killerHoldTimer;
        }
        // Auto-close gently behind player once player moves > 3.8m away for 4.5s (skip while Killer hold or bashedCooldown active)
        if (!d.qaPinned && d.target > 0.5 && (d.bashedCooldown || 0) <= 0 && (d._killerHoldTimer || 0) <= 0) {
          const dist = Math.hypot(state.px - d.cx, state.pz - d.cz);
          if (dist > 3.8) {
            d.autoCloseTimer += dt;
            if (d.autoCloseTimer > 4.5) {
              const playerInFrame = Math.hypot(state.px - d.cx, state.pz - d.cz) < 0.75;
              if (!playerInFrame) {
                d.target = 0.0;
                d.autoCloseTimer = 0.0;
                audio.playDoorSound(false, [d.cx, (d.y0 || 0) + 1.2, d.cz]);
              }
            }
          } else {
            d.autoCloseTimer = 0.0;
          }
        }
        const diff = d.target - d.open;
        let synced = false;
        if (Math.abs(diff) > 0.001) {
          const speed = ((d.bashedCooldown || 0) > 0 || (d._killerHoldTimer || 0) > 0) ? 5.2 : 2.35;
          const step = Math.sign(diff) * Math.min(Math.abs(diff), dt * speed);
          d.open = clamp(d.open + step, 0, 1);
          doorRuntime.doorStates[d.id] = d.open;
          updateDoorDynamics(d);
          synced = true;
        }
        if (!synced && doorRuntime.doorStates[d.id] !== d.open) {
          doorRuntime.doorStates[d.id] = d.open;
          updateDoorDynamics(d);
        }
      }

      if (state.doorInteract) {
        state.doorInteract.t0to1 += dt / (state.doorInteract.dur || 0.65);
        if (state.doorInteract.t0to1 >= 1.0) {
          state.doorInteract = null;
        }
      }
    }

    // =========================================================================
    // Gothic-Noir Quest Tracker, Weather Drawer, Dialogue, Journal & Puzzle UIs
    // =========================================================================
    const dialogueModalEl = document.getElementById('dialogueModal');
    const journalModalEl = document.getElementById('journalModal');
    const puzzleModalEl = document.getElementById('puzzleModal');

    function clearActiveKeys() {
      const ks = Object.keys(keys);
      for (let i = 0; i < ks.length; i++) keys[ks[i]] = false;
      state.vx = 0;
      state.vz = 0;
      state.speed = 0;
      state.isSprinting = false;
    }

    function formatCompassDelta(tx, tz) {
      const dx = tx - state.px;
      const dz = tz - state.pz;
      const dist = Math.round(Math.hypot(dx, dz));
      if (dist <= 4) return '近在咫尺';
      const ang = Math.atan2(dx, -dz); // 0 = North (-Z), +PI/2 = East (+X)
      const dirs = ['正北', '东北', '正东', '东南', '正南', '西南', '正西', '西北'];
      const idx = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8;
      return dirs[idx] + ' ' + dist + 'm';
    }

    function updateQuestTrackerUI(qs) {
      if (!qs) return;
      const badge = document.getElementById('questActBadge');
      const title = document.getElementById('questTitleText');
      const obj = document.getElementById('questObjText');
      const hint = document.getElementById('questHintText');
      const distTag = document.getElementById('questDistTag');
      if (badge) {
        badge.textContent = qs.completed ? '夜的第七章 · 落幕' : (ACT_SHORT_LABELS[qs.actIndex] || ('夜的第' + qs.actIndex + '章'));
      }
      if (title) {
        const cleanTitle = (qs.title || '').replace(/^(?:夜的第[一二三四五六七]章|第[一二三四五六七][幕章]|终章)\s*·\s*/, '');
        title.textContent = cleanTitle;
      }
      if (obj) obj.textContent = qs.objective || '';
      if (hint) hint.textContent = qs.hint || '';
      if (distTag) {
        if (breadcrumbEnabled && Array.isArray(qs.breadcrumbTarget)) {
          distTag.textContent = formatCompassDelta(qs.breadcrumbTarget[0], qs.breadcrumbTarget[2]);
          distTag.classList.remove('hidden');
        } else {
          distTag.classList.add('hidden');
        }
      }
    }

    syncWeatherDrawerUI = function () {
      if (!weatherDirector) return;
      const ws = weatherDirector.getState();
      const target = ws.targetId || ws.currentId;
      const badge = document.getElementById('weatherStateBadge');
      if (badge) badge.textContent = ws.label || target;
      document.querySelectorAll('.weather-pill').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.weather === target);
      });
      const tod = ws.timeOfDay || 'night';
      const todLabels = { day: '白天', dusk: '黄昏', night: '夜晚' };
      const todBadge = document.getElementById('todStateBadge');
      if (todBadge) todBadge.textContent = todLabels[tod] || tod;
      document.querySelectorAll('.tod-btn, .tod-pill').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tod === tod);
      });
    };

    function clearPendingModalClose() {
      if (pendingModalCloseTimer !== null) {
        clearTimeout(pendingModalCloseTimer);
        pendingModalCloseTimer = null;
      }
    }

    function scheduleModalAutoClose(delayMs) {
      clearPendingModalClose();
      pendingModalCloseTimer = setTimeout(() => {
        pendingModalCloseTimer = null;
        closeAllModals(activeModal === 'puzzle');
      }, delayMs);
    }

    function closeAllModals(syncStory) {
      clearPendingModalClose();
      cancelPianoAutoPlay();
      stopPuzzleAnimLoop();
      const prev = activeModal;
      activeModal = null;
      activeDialogueNpcId = null;
      currentPuzzleData = null;
      if (npcManager && typeof npcManager.setTalkingNpc === 'function') {
        npcManager.setTalkingNpc(null);
      }
      if (dialogueModalEl) dialogueModalEl.classList.add('hidden');
      if (journalModalEl) journalModalEl.classList.add('hidden');
      if (puzzleModalEl) puzzleModalEl.classList.add('hidden');
      const setModalEl = document.getElementById('steamSettingsModal');
      if (setModalEl) setModalEl.classList.add('hidden');
      const fmEl = document.getElementById('fullMapModal');
      if (fmEl) fmEl.classList.add('hidden');
      const pmEl = document.getElementById('pauseMenuModal');
      if (pmEl) pmEl.classList.add('hidden');
      if (prev === 'pause') state.paused = false;
      const lbTop = document.getElementById('dialogueLetterboxTop');
      const lbBot = document.getElementById('dialogueLetterboxBottom');
      if (lbTop) lbTop.classList.remove('is-open');
      if (lbBot) lbBot.classList.remove('is-open');
      state.dialogueCam.active = false;
      state.dialogueCam.npcId = null;
      audio.stopVoiceClip();
      if (syncStory && questStory) {
        if (prev === 'dialogue') questStory.closeDialogue();
        if (prev === 'puzzle') questStory.closeActivePuzzle();
      }
      if (prev === 'dialogue') {
        syncModeChrome();
        if (state._pendingDialogueFeedback) {
          const pendingFb = state._pendingDialogueFeedback;
          state._pendingDialogueFeedback = null;
          applyQuestFeedbackPayload(pendingFb);
        }
      }
      if (prev) {
        dragging = false;
        state._prevYaw = state.yaw;
        state.dYaw = 0.0;
        pendingHistoryReset = true;
        lastMs = performance.now();
      }
    }

    function enterModalState(modalName) {
      clearPendingModalClose();
      if (state.spyglass && state.spyglass.active) state.spyglass.active = false;
      if (state.finaleCutscene && state.finaleCutscene.active) skipFinaleCutscene(true);
      releasePointerLockSafe();
      clearActiveKeys();
      dragging = false;
      activeModal = modalName;
    }

    let _dlgTypewriter = { fullText: '', shownChars: 0, active: false, rate: 40.0 };
    let _lastFeedbackSig = '';
    let _lastFeedbackAtMs = 0;

    function finishDialogueTypewriterIfActive() {
      if (!_dlgTypewriter.active) return false;
      _dlgTypewriter.active = false;
      _dlgTypewriter.shownChars = _dlgTypewriter.fullText.length;
      const txtEl = document.getElementById('dlgText');
      if (txtEl) txtEl.textContent = _dlgTypewriter.fullText;
      return true;
    }

    function computeDialogueCameraTarget(npcId, shotType, framingOverride) {
      let raw = framingOverride || null;
      if (!raw && npcManager && typeof npcManager.getDialogueCameraFraming === 'function' && npcId) {
        raw = npcManager.getDialogueCameraFraming(npcId, [state.px, state.py, state.pz], shotType || 'medium');
      }
      let camX, camY, camZ, lookX, lookY, lookZ, fovDeg;
      if (raw && Array.isArray(raw.camPos) && Array.isArray(raw.lookAt)) {
        camX = raw.camPos[0]; camY = raw.camPos[1]; camZ = raw.camPos[2];
        lookX = raw.lookAt[0]; lookY = raw.lookAt[1]; lookZ = raw.lookAt[2];
        fovDeg = typeof raw.fovDeg === 'number' ? raw.fovDeg : 45.0;
      } else {
        const list = (npcManager && typeof npcManager.getNPCs === 'function') ? npcManager.getNPCs() : [];
        const npc = list.find(n => n && n.id === npcId);
        if (!npc) return null;
        const headY = (typeof npc.eyeY === 'number') ? npc.eyeY : ((npc.y || 0) + 1.56);
        lookX = npc.x;
        lookY = headY - 0.08;
        lookZ = npc.z;
        let dx = state.px - npc.x;
        let dz = state.pz - npc.z;
        const dl = Math.hypot(dx, dz);
        if (dl < 0.05) { dx = 0; dz = 1; } else { dx /= dl; dz /= dl; }
        const dist = shotType === 'closeup' ? 1.55 : (shotType === 'over_shoulder' ? 2.10 : 1.85);
        camX = lookX + dx * dist - dz * 0.20;
        camY = headY + 0.02;
        camZ = lookZ + dz * dist + dx * 0.20;
        fovDeg = shotType === 'closeup' ? 42.0 : 46.0;
      }
      // Defensive obstacle sweep from NPC head -> camera target so posts/pillars/doors NEVER occlude the face!
      if (collisionWorld && typeof collisionWorld.sweepCameraRay === 'function') {
        const tBest = collisionWorld.sweepCameraRay(lookX, lookY + 0.04, lookZ, camX, camY, camZ, 0.16);
        if (tBest < 0.92) {
          const baseDx = camX - lookX;
          const baseDz = camZ - lookZ;
          const baseDist = Math.max(1.35, Math.hypot(baseDx, baseDz));
          const baseAng = Math.atan2(baseDx, baseDz);
          let chosenT = tBest;
          let chosenX = lerp(lookX, camX, Math.max(0.55, tBest - 0.05));
          let chosenZ = lerp(lookZ, camZ, Math.max(0.55, tBest - 0.05));
          const offsets = [0.35, -0.35, 0.72, -0.72, 1.08, -1.08];
          for (let i = 0; i < offsets.length; i++) {
            const ang = baseAng + offsets[i];
            const cx = lookX + Math.sin(ang) * baseDist;
            const cz = lookZ + Math.cos(ang) * baseDist;
            const tCand = collisionWorld.sweepCameraRay(lookX, lookY + 0.04, lookZ, cx, camY, cz, 0.16);
            if (tCand > chosenT) {
              chosenT = tCand;
              chosenX = lerp(lookX, cx, tCand < 1.0 ? Math.max(0.55, tCand - 0.05) : 1.0);
              chosenZ = lerp(lookZ, cz, tCand < 1.0 ? Math.max(0.55, tCand - 0.05) : 1.0);
              if (tCand >= 0.98) break;
            }
          }
          camX = chosenX;
          camZ = chosenZ;
        }
      }
      const bldg = bldgIndex.findBuildingAt(camX, camY, camZ);
      if (bldg) {
        const ceilY = bldg.oy + (bldg.b.interiorHeight || 4.0) - 0.28;
        if (camY > ceilY) camY = ceilY;
      }
      return { camX, camY, camZ, lookX, lookY, lookZ, fovDeg };
    }

    function showChapterTitleCard(card) {
      if (!card || qaMode || activeModal === 'dialogue') return;
      const el = document.getElementById('chapterTitleCard');
      if (!el) return;
      const actEl = document.getElementById('ctcActLabel');
      const titleEl = document.getElementById('ctcTitle');
      const subEl = document.getElementById('ctcSubtitle');
      const quoteEl = document.getElementById('ctcQuote');
      const badge = card.chapterBadge || (card.actNum ? (ACT_SHORT_LABELS[card.actNum] || ('夜的第' + card.actNum + '章')) : '');
      if (actEl) actEl.textContent = badge;
      if (titleEl) titleEl.textContent = card.title || '';
      if (subEl) subEl.textContent = card.subtitle || '';
      if (quoteEl) {
        quoteEl.textContent = card.quote || '';
        quoteEl.style.display = card.quote ? '' : 'none';
      }
      state.chapterCard.active = true;
      state.chapterCard.timer = 4.2;
      state.chapterCard.duration = 4.2;
      state.chapterCard.actLabel = badge;
      state.chapterCard.title = card.title || '';
      state.chapterCard.subtitle = card.subtitle || '';
      el.classList.remove('hidden');
      requestAnimationFrame(() => el.classList.add('is-visible'));
      if (card.voiceKey && activeModal !== 'dialogue') {
        audio.playVoiceClip(card.voiceKey, { gain: 0.86 });
      }
    }

    function applyQuestFeedbackPayload(fb) {
      if (!fb || typeof fb !== 'object') return false;
      const clue = fb.clueAcquired || null;
      const qu = fb.questUpdated || null;
      const wr = fb.worldReaction || null;
      if (!clue && !qu && !wr) return false;

      // Never cover an active cinematic dialogue close-up with banner/chapter-card — queue until dialogue exits!
      if (activeModal === 'dialogue') {
        const prev = state._pendingDialogueFeedback;
        state._pendingDialogueFeedback = prev
          ? {
              clueAcquired: clue || prev.clueAcquired,
              questUpdated: qu || prev.questUpdated,
              worldReaction: wr || prev.worldReaction
            }
          : fb;
        return true;
      }

      const sig = [
        clue ? (clue.id || clue.title) : '',
        qu ? (qu.actIndex + ':' + (qu.headline || qu.nextObjective || '')) : '',
        wr ? (wr.unlockDoorId || (wr.chapterCard && wr.chapterCard.title) || '') : ''
      ].join('|');
      const nowMs = performance.now();
      if (sig === _lastFeedbackSig && (nowMs - _lastFeedbackAtMs) < 420) {
        return false;
      }
      _lastFeedbackSig = sig;
      _lastFeedbackAtMs = nowMs;

      // 1. Audio resonant chime
      const chimeKind = (wr && wr.chime) ? wr.chime : (clue ? 'clue' : 'chapter');
      audio.playFeedbackChime(chimeKind);

      // 2. Animated center-top Clue + Quest Update banner
      const banner = document.getElementById('questFeedbackBanner');
      const kickerEl = document.getElementById('qfbKicker');
      const headEl = document.getElementById('qfbHeadline');
      const subEl = document.getElementById('qfbSubline');
      const kickerTxt = (clue && qu)
        ? '✦ 线索收录 · 任务更新'
        : (clue ? '✦ 线索收录 · 已记入手稿' : '✦ 任务目标更新');
      const headTxt = clue
        ? ('「' + (clue.title || '新线索') + '」')
        : ((qu && (qu.headline || qu.chapterBadge)) || '新的调查线索');
      const subParts = [];
      if (clue && clue.summary && !qu) subParts.push(clue.summary);
      if (qu && qu.nextObjective) subParts.push('下一步：' + qu.nextObjective);
      if (qu && Array.isArray(qu.nextTargetPos) && qu.nextTargetPos.length >= 3) {
        subParts.push('[' + formatCompassDelta(qu.nextTargetPos[0], qu.nextTargetPos[2]) + ']');
      } else if (qu && qu.distanceHint) {
        subParts.push('[' + qu.distanceHint + ']');
      }
      const subTxt = subParts.join(' · ');
      state.feedbackBanner.active = true;
      state.feedbackBanner.timer = 4.6;
      state.feedbackBanner.duration = 4.6;
      state.feedbackBanner.kicker = kickerTxt;
      state.feedbackBanner.headline = headTxt;
      state.feedbackBanner.subline = subTxt;
      state.feedbackBanner.kind = chimeKind;
      if (banner) {
        if (kickerEl) kickerEl.textContent = kickerTxt;
        if (headEl) headEl.textContent = headTxt;
        if (subEl) subEl.textContent = subTxt;
        banner.classList.remove('hidden');
        banner.classList.add('is-visible');
      }

      // 3. Flash [J] Journal unread badge when a clue is acquired
      if (clue) {
        state.unreadJournalCount = (state.unreadJournalCount || 0) + 1;
        const jBadge = document.getElementById('journalNewBadge');
        if (jBadge) {
          jBadge.textContent = '+' + state.unreadJournalCount;
          jBadge.classList.remove('hidden');
        }
      }

      // 4. World reaction: unlock door + clank SFX, chapter card
      if (wr && wr.unlockDoorId && doorRuntime && Array.isArray(doorRuntime.doors)) {
        const dObj = doorRuntime.doors.find(d => d.id === wr.unlockDoorId || d.buildingId === wr.unlockDoorId);
        if (dObj) {
          dObj.target = Math.max(dObj.target || 0, 0.72);
          dObj.open = Math.max(dObj.open || 0, 0.35);
          if (doorRuntime.doorStates) doorRuntime.doorStates[dObj.id] = dObj.open;
          updateDoorDynamics(dObj);
          audio.playDoorUnlockClank();
        }
      }
      if (wr && wr.chapterCard) {
        showChapterTitleCard(wr.chapterCard);
      }

      // 5. Auto-trigger 4.5s [Q] Quest Ping so golden trail + compass + minimap point straight to next destination!
      if (!wr || wr.autoPingQuest !== false) {
        const tgtPos = (qu && Array.isArray(qu.nextTargetPos)) ? qu.nextTargetPos : undefined;
        const tgtLbl = (qu && qu.nextTargetName) ? qu.nextTargetName : undefined;
        triggerQuestPing({
          duration: 4.5,
          peekDuration: 4.5,
          source: 'auto',
          silent: true,
          target: tgtPos,
          label: tgtLbl
        });
      }
      return true;
    }

    const MOOD_BADGE_MAP = {
      warm: { label: '温和', bg: 'rgba(243,201,139,0.18)', border: 'rgba(243,201,139,0.50)', color: '#fde68a' },
      calm: { label: '从容', bg: 'rgba(148,163,184,0.18)', border: 'rgba(148,163,184,0.45)', color: '#e2e8f0' },
      friendly: { label: '热忱', bg: 'rgba(52,211,153,0.16)', border: 'rgba(52,211,153,0.45)', color: '#a7f3d0' },
      official: { label: '公务', bg: 'rgba(251,191,36,0.16)', border: 'rgba(251,191,36,0.45)', color: '#fef08a' },
      guarded: { label: '戒备', bg: 'rgba(251,146,60,0.18)', border: 'rgba(251,146,60,0.50)', color: '#fed7aa' },
      stern: { label: '肃然', bg: 'rgba(251,146,60,0.18)', border: 'rgba(251,146,60,0.50)', color: '#fed7aa' },
      tense: { label: '紧迫', bg: 'rgba(244,63,94,0.18)', border: 'rgba(244,63,94,0.55)', color: '#fecdd3' },
      urgent: { label: '急切', bg: 'rgba(244,63,94,0.22)', border: 'rgba(244,63,94,0.62)', color: '#fecdd3' },
      whisper: { label: '低语', bg: 'rgba(99,102,241,0.20)', border: 'rgba(129,140,248,0.52)', color: '#c7d2fe' },
      secret: { label: '密谈', bg: 'rgba(99,102,241,0.20)', border: 'rgba(129,140,248,0.52)', color: '#c7d2fe' },
      solemn: { label: '肃穆', bg: 'rgba(148,163,184,0.22)', border: 'rgba(203,213,225,0.45)', color: '#f1f5f9' },
      sorrow: { label: '哀婉', bg: 'rgba(56,189,248,0.16)', border: 'rgba(56,189,248,0.45)', color: '#bae6fd' },
      fear: { label: '惊惧', bg: 'rgba(225,29,72,0.22)', border: 'rgba(244,63,94,0.62)', color: '#ffe4e6' }
    };

    function openDialogueModal(dlg) {
      if (!dlg || !dialogueModalEl) return;
      clearPendingModalClose();
      if (journalModalEl) journalModalEl.classList.add('hidden');
      if (puzzleModalEl) puzzleModalEl.classList.add('hidden');
      const fmEl = document.getElementById('fullMapModal');
      if (fmEl) fmEl.classList.add('hidden');
      enterModalState('dialogue');
      clearTransientOverlays({ keepVoice: true });
      activeDialogueNpcId = dlg.npcId || null;
      if (npcManager && typeof npcManager.setTalkingNpc === 'function') {
        npcManager.setTalkingNpc(activeDialogueNpcId, dlg.text || '');
      }
      if (dlg.gesture && activeDialogueNpcId && npcManager && typeof npcManager.setNpcGesture === 'function') {
        npcManager.setNpcGesture(activeDialogueNpcId, dlg.gesture, { duration: 4.5, facePlayer: true });
      }

      // Engage smooth obstacle-checked Cinematic Dialogue Camera & letterbox bars
      const camTgt = computeDialogueCameraTarget(activeDialogueNpcId, dlg.cameraShot || 'medium', dlg.cameraFraming);
      if (camTgt) {
        state.dialogueCam.active = true;
        state.dialogueCam.npcId = activeDialogueNpcId;
        state.dialogueCam.shot = dlg.cameraShot || 'medium';
        state.dialogueCam.camPos[0] = camTgt.camX;
        state.dialogueCam.camPos[1] = camTgt.camY;
        state.dialogueCam.camPos[2] = camTgt.camZ;
        state.dialogueCam.lookAt[0] = camTgt.lookX;
        state.dialogueCam.lookAt[1] = camTgt.lookY;
        state.dialogueCam.lookAt[2] = camTgt.lookZ;
        state.dialogueCam.fovDeg = camTgt.fovDeg;
        if (qaMode) {
          state.dialogueCam.blend = 1.0;
          state._frameCamPos[0] = camTgt.camX; state._frameCamPos[1] = camTgt.camY; state._frameCamPos[2] = camTgt.camZ;
          state._frameLookAt[0] = camTgt.lookX; state._frameLookAt[1] = camTgt.lookY; state._frameLookAt[2] = camTgt.lookZ;
          state._frameFovDeg = camTgt.fovDeg;
          state.lastCamPos[0] = camTgt.camX; state.lastCamPos[1] = camTgt.camY; state.lastCamPos[2] = camTgt.camZ;
          state.lastLookAt[0] = camTgt.lookX; state.lastLookAt[1] = camTgt.lookY; state.lastLookAt[2] = camTgt.lookZ;
          pendingHistoryReset = true;
        }
      }
      const lbTop = document.getElementById('dialogueLetterboxTop');
      const lbBot = document.getElementById('dialogueLetterboxBottom');
      if (lbTop) lbTop.classList.add('is-open');
      if (lbBot) lbBot.classList.add('is-open');
      const barkEl = document.getElementById('npcBarkBar');
      if (barkEl) barkEl.classList.add('hidden');
      const mkrEl = document.getElementById('npcWorldMarker');
      if (mkrEl) mkrEl.classList.add('hidden');

      const meta = (questStory && questStory.CAST_META && dlg.npcId) ? questStory.CAST_META[dlg.npcId] : null;
      const crestEl = document.getElementById('dlgCrest');
      const spkEl = document.getElementById('dlgSpeaker');
      const roleEl = document.getElementById('dlgRole');
      const moodEl = document.getElementById('dlgMoodBadge');
      const locEl = document.getElementById('dlgLocation');
      const txtEl = document.getElementById('dlgText');
      const choicesEl = document.getElementById('dlgChoices');

      if (crestEl) crestEl.textContent = (meta && meta.crest) ? meta.crest : '诺克维亚旅人';
      if (spkEl) spkEl.textContent = dlg.speaker || '';
      if (roleEl) roleEl.textContent = dlg.role || '';
      if (moodEl) {
        const mk = dlg.mood ? String(dlg.mood).toLowerCase() : '';
        const mInfo = MOOD_BADGE_MAP[mk];
        if (mInfo) {
          moodEl.textContent = mInfo.label;
          moodEl.style.background = mInfo.bg;
          moodEl.style.borderColor = mInfo.border;
          moodEl.style.color = mInfo.color;
          moodEl.classList.remove('hidden');
        } else {
          moodEl.classList.add('hidden');
        }
      }
      const beatNote = (typeof dlg.beatIndex === 'number' && typeof dlg.totalBeats === 'number' && dlg.totalBeats > 1)
        ? (' · ' + (dlg.beatIndex + 1) + '/' + dlg.totalBeats)
        : '';
      if (locEl) locEl.textContent = (dlg.title || '') + beatNote;

      // Typewriter text reveal (instant-completed in qaMode so QA screenshots show full prose immediately!)
      const fullStr = dlg.text || '';
      if (txtEl) {
        if (qaMode || fullStr.length <= 2) {
          _dlgTypewriter.fullText = fullStr;
          _dlgTypewriter.shownChars = fullStr.length;
          _dlgTypewriter.active = false;
          txtEl.textContent = fullStr;
        } else {
          _dlgTypewriter.fullText = fullStr;
          _dlgTypewriter.shownChars = 0;
          _dlgTypewriter.active = true;
          _dlgTypewriter.rate = 42.0;
          txtEl.textContent = '';
        }
      }

      // Play offline spoken Chinese voice clip if provided
      audio.stopVoiceClip();
      if (dlg.voiceKey) {
        audio.playVoiceClip(dlg.voiceKey);
      }

      if (choicesEl) {
        choicesEl.innerHTML = '';
        const list = Array.isArray(dlg.choices) && dlg.choices.length > 0
          ? dlg.choices
          : [{ label: '继续', action: 'close' }];
        list.forEach((ch, idx) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          const isPrimary = idx === 0;
          btn.className = isPrimary
            ? 'w-full text-left px-3.5 py-2 rounded-xl bg-amber-200/90 text-slate-950 hover:bg-amber-100 font-semibold text-xs cursor-pointer transition flex items-center justify-between gap-2'
            : 'w-full text-left px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 text-slate-100 text-xs cursor-pointer transition flex items-center justify-between gap-2';
          const keyBadge = '<span class="font-mono text-xs px-1.5 py-0.5 rounded ' +
            (isPrimary ? 'bg-slate-950/20 text-slate-950 font-bold' : 'bg-amber-300/20 text-amber-200 border border-amber-300/35') +
            '">' + (ch.shortcutKey || String(idx + 1)) + '</span>';
          const bonusTag = ch.unlockBonusClue
            ? '<span class="text-xs px-1.5 py-0.5 rounded ' + (isPrimary ? 'bg-slate-900/15 text-slate-900' : 'bg-amber-300/15 text-amber-200') + ' shrink-0">✦ 追问线索</span>'
            : '';
          btn.innerHTML = '<span class="flex items-center gap-2 min-w-0">' + keyBadge + '<span class="truncate">' + (ch.label || '继续') + '</span></span>' + bonusTag;
          btn.addEventListener('click', () => handleDialogueChoice(idx));
          choicesEl.appendChild(btn);
        });
      }

      dialogueModalEl.classList.remove('hidden');
      syncModeChrome();
    }

    const dlgTextElForSkip = document.getElementById('dlgText');
    if (dlgTextElForSkip) {
      dlgTextElForSkip.addEventListener('click', () => finishDialogueTypewriterIfActive());
    }

    function handleDialogueChoice(choiceIndex) {
      if (!questStory || !activeDialogueNpcId) {
        closeAllModals(true);
        return;
      }
      const npcIdBefore = activeDialogueNpcId;
      const res = questStory.chooseDialogueOption(npcIdBefore, choiceIndex);
      refreshQuestSnapshot();
      syncWeatherDrawerUI();
      const fbPayload = res && (res.feedback || res.feedbackPayload);
      if (!res || res.closeDialogue) {
        if (res && res.opensPuzzle && res.puzzle) {
          openPuzzleModal(res.puzzle);
        } else {
          closeAllModals(false);
        }
        if (fbPayload && typeof fbPayload === 'object') {
          applyQuestFeedbackPayload(fbPayload);
        }
        return res;
      }
      if (fbPayload && typeof fbPayload === 'object') {
        applyQuestFeedbackPayload(fbPayload);
      }
      openDialogueModal({
        npcId: res.npcId || npcIdBefore,
        speaker: res.speaker,
        role: res.role || ((questStory.CAST_META[npcIdBefore] || {}).role || ''),
        title: res.title,
        text: res.text,
        mood: res.mood,
        voiceKey: res.voiceKey,
        cameraShot: res.cameraShot,
        cameraFraming: res.cameraFraming,
        gesture: res.gesture,
        beatIndex: res.beatIndex,
        totalBeats: res.totalBeats,
        choices: res.choices
      });
      return res;
    }

    function renderJournalModal(qs) {
      if (!qs) return;
      const clueCountEl = document.getElementById('journalClueCount');
      const cluesListEl = document.getElementById('journalCluesList');
      const ksCountEl = document.getElementById('journalKeepsakeCount');
      const ksListEl = document.getElementById('journalKeepsakesList');
      const actTitleEl = document.getElementById('journalActTitle');
      const actObjEl = document.getElementById('journalActObjective');
      const actHintEl = document.getElementById('journalActHint');
      const actsListEl = document.getElementById('journalActsList');

      const clues = qs.clues || [];
      const keepsakes = qs.keepsakes || [];
      if (clueCountEl) clueCountEl.textContent = clues.length + ' / ' + (qs.totalClues || 12);
      if (ksCountEl) ksCountEl.textContent = keepsakes.length + ' / 1';
      if (actTitleEl) actTitleEl.textContent = qs.title || '';
      if (actObjEl) actObjEl.textContent = qs.objective || '';
      if (actHintEl) actHintEl.textContent = qs.hint || '';

      if (cluesListEl) {
        if (clues.length === 0) {
          cluesListEl.innerHTML = '<div class="rounded-xl bg-black/30 border border-white/10 p-3 nocturne-muted">尚未收录调查证物。请先在北境城门值守哨卡与卫队长洛伦佐交谈，并核验西侧值班室入城登记簿。</div>';
        } else {
          cluesListEl.innerHTML = clues.map(c => (
            '<div class="rounded-xl bg-black/35 border border-amber-200/20 p-2.5 space-y-1">' +
            '<div class="flex items-center justify-between gap-2"><span class="font-semibold nocturne-gold">' + c.title + '</span><span class="text-xs nocturne-muted">' + c.source + '</span></div>' +
            '<div class="text-xs text-slate-200 leading-relaxed">' + c.description + '</div>' +
            '</div>'
          )).join('');
        }
      }

      if (ksListEl) {
        if (keepsakes.length === 0) {
          ksListEl.innerHTML = '<div class="rounded-xl bg-black/30 border border-white/10 p-3 nocturne-muted">「夜的第七章」终场信物尚未解锁——集齐夜的七章证物前往极乐山顶天使碑写下终场并奏响《夜曲》。</div>';
        } else {
          ksListEl.innerHTML = keepsakes.map(k => (
            '<div class="rounded-xl bg-amber-300/12 border border-amber-300/40 p-2.5 space-y-1">' +
            '<div class="font-semibold text-amber-200">' + k.title + '</div>' +
            '<div class="text-xs text-slate-100 leading-relaxed">' + k.description + '</div>' +
            '</div>'
          )).join('');
        }
      }

      if (actsListEl) {
        const actTitles = [
          '夜的第一章 · 黄昏城门与黑绒马车',
          '夜的第二章 · 停摆钟楼与镀金怀表 (11:07:21)',
          '夜的第三章 · 暴雨宵禁与白喙假面',
          '夜的第四章 · 黑玻璃花房与四季星盘',
          '夜的第五章 · 荒废修道院与烛火密卷',
          '夜的第六章 · 迷雾渡船与残酷乐章',
          '夜的第七章 · 幽冥山顶与终场夜曲'
        ];
        actsListEl.innerHTML = actTitles.map((t, i) => {
          const num = i + 1;
          const done = qs.completed || qs.actIndex > num;
          const cur = !qs.completed && qs.actIndex === num;
          const cls = done
            ? 'border-emerald-400/35 bg-emerald-400/10 text-emerald-200'
            : (cur ? 'border-amber-300/50 bg-amber-300/15 text-amber-100 font-semibold' : 'border-white/10 bg-black/25 nocturne-muted');
          const tag = done ? '已完成' : (cur ? '进行中' : '未开启');
          return '<div class="rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2 ' + cls + '"><span>' + t + '</span><span class="shrink-0">' + tag + '</span></div>';
        }).join('');
      }

      const replaySec = document.getElementById('journalReplaySection');
      const resetConfirmBox = document.getElementById('journalResetConfirmBox');
      if (resetConfirmBox) resetConfirmBox.classList.add('hidden');
      if (replaySec) {
        const showReplay = !!(qs && qs.completed && qs.actId === 'free_roam_epilogue');
        replaySec.classList.toggle('hidden', !showReplay);
      }
    }

    function openJournalModal() {
      if (!journalModalEl) return;
      clearPendingModalClose();
      if (dialogueModalEl) dialogueModalEl.classList.add('hidden');
      if (puzzleModalEl) puzzleModalEl.classList.add('hidden');
      if (questStory) {
        questStory.closeDialogue();
        questStory.closeActivePuzzle();
      }
      enterModalState('journal');
      state.unreadJournalCount = 0;
      const jBadge = document.getElementById('journalNewBadge');
      if (jBadge) jBadge.classList.add('hidden');
      const qs = refreshQuestSnapshot() || (questStory ? questStory.getQuestState() : null);
      renderJournalModal(qs);
      journalModalEl.classList.remove('hidden');
    }

    function showPuzzleFeedback(msg, isSuccess) {
      const fb = document.getElementById('puzzleFeedback');
      if (!fb) return;
      if (!msg) {
        fb.classList.add('hidden');
        return;
      }
      fb.textContent = msg;
      fb.classList.remove('hidden');
      fb.style.borderColor = isSuccess ? 'rgba(52, 211, 153, 0.55)' : 'rgba(243, 201, 139, 0.35)';
      fb.style.color = isSuccess ? '#a7f3d0' : '#fde6b8';
    }

    // =========================================================================
    // High-DPI <canvas> Interactive Puzzle Renderers & Loop (R2)
    // =========================================================================
    let puzzleAnimRaf = null;
    let puzzleAnimLastMs = 0;

    const cipherState = {
      hour: 0,
      minute: 0,
      second: 0,
      draggingHand: null, // 'hour' | 'minute' | 'second'
      hintRevealed: false,
      gearAngle: 0
    };

    const parchmentRuntime = {
      cursorX: 0.18,
      cursorY: 0.50,
      hovering: false,
      thermal: [0, 0, 0],
      smoke: [],
      baseCanvas: null
    };

    const roseRuntime = {
      ringAngles: [0.95, -1.25, 1.55],
      targetAngles: [0.95, -1.25, 1.55],
      unfurl: 0.0,
      pulse: 0.0
    };

    const pianoRuntime = {
      activeNotes: Object.create(null), // note -> timestamp ms
      ripples: [],
      hitWhite: [],
      hitBlack: []
    };

    function prepHiDpiCanvas(canvasEl, cssW, cssH) {
      if (!canvasEl) return null;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const tw = Math.round(cssW * dpr);
      const th = Math.round(cssH * dpr);
      if (canvasEl.width !== tw || canvasEl.height !== th) {
        canvasEl.width = tw;
        canvasEl.height = th;
      }
      const ctx = canvasEl.getContext('2d');
      if (!ctx) return null;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return ctx;
    }

    function drawGearShape(ctx, cx, cy, teeth, rOuter, rInner, angle, fillStyle, strokeStyle) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.beginPath();
      const step = (Math.PI * 2) / teeth;
      for (let i = 0; i < teeth; i++) {
        const a0 = i * step;
        const a1 = a0 + step * 0.22;
        const a2 = a0 + step * 0.45;
        const a3 = a0 + step * 0.68;
        if (i === 0) ctx.moveTo(Math.cos(a0) * rInner, Math.sin(a0) * rInner);
        else ctx.lineTo(Math.cos(a0) * rInner, Math.sin(a0) * rInner);
        ctx.lineTo(Math.cos(a1) * rOuter, Math.sin(a1) * rOuter);
        ctx.lineTo(Math.cos(a2) * rOuter, Math.sin(a2) * rOuter);
        ctx.lineTo(Math.cos(a3) * rInner, Math.sin(a3) * rInner);
      }
      ctx.closePath();
      ctx.fillStyle = fillStyle;
      ctx.fill();
      if (strokeStyle) {
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
      // Cutout spokes
      ctx.fillStyle = 'rgba(10, 14, 24, 0.72)';
      for (let s = 0; s < 4; s++) {
        const sa = (s * Math.PI) / 2;
        ctx.beginPath();
        ctx.arc(Math.cos(sa) * rInner * 0.54, Math.sin(sa) * rInner * 0.54, rInner * 0.22, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawCipherWatchCanvas(nowSec) {
      const cv = document.getElementById('cipherWatchCanvas');
      if (!cv) return;
      const W = 420, H = 300;
      const ctx = prepHiDpiCanvas(cv, W, H);
      if (!ctx) return;

      const cx = 210, cy = 160, R = 114;
      ctx.clearRect(0, 0, W, H);

      // Subtle nocturnal velvet backdrop
      const bg = ctx.createRadialGradient(cx, cy, 20, cx, cy, 220);
      bg.addColorStop(0, '#18130d');
      bg.addColorStop(0.65, '#0b0e18');
      bg.addColorStop(1, '#04060c');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Pocket watch bow ring & knurled winding crown at top
      ctx.save();
      ctx.strokeStyle = '#d4a65a';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(cx, 25, 16, Math.PI * 0.92, Math.PI * 2.08);
      ctx.stroke();
      const crownGrad = ctx.createLinearGradient(cx - 12, 0, cx + 12, 0);
      crownGrad.addColorStop(0, '#7c5823');
      crownGrad.addColorStop(0.5, '#f6d49c');
      crownGrad.addColorStop(1, '#6d4b1b');
      ctx.fillStyle = crownGrad;
      ctx.fillRect(cx - 10, 32, 20, 14);
      ctx.fillRect(cx - 7, 45, 14, 8);
      ctx.restore();

      // Outer brass pocket-watch bezel
      const bezelGrad = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      bezelGrad.addColorStop(0, '#f3d08a');
      bezelGrad.addColorStop(0.28, '#9b7232');
      bezelGrad.addColorStop(0.55, '#fce3ad');
      bezelGrad.addColorStop(0.82, '#7d5921');
      bezelGrad.addColorStop(1, '#d8aa5d');
      ctx.beginPath();
      ctx.arc(cx, cy, R + 12, 0, Math.PI * 2);
      ctx.fillStyle = bezelGrad;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, R + 4, 0, Math.PI * 2);
      ctx.fillStyle = '#0a0d16';
      ctx.fill();
      ctx.strokeStyle = 'rgba(246, 212, 156, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Skeleton cutaway dark interior & exposed animated brass gears
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R - 20, 0, Math.PI * 2);
      ctx.clip();
      const skGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, R - 18);
      skGrad.addColorStop(0, '#171c2b');
      skGrad.addColorStop(1, '#080b13');
      ctx.fillStyle = skGrad;
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

      const spin = nowSec * 0.55;
      drawGearShape(ctx, cx - 38, cy - 10, 16, 36, 29, spin, '#b8893c', '#f3c98b');
      drawGearShape(ctx, cx + 40, cy - 12, 14, 30, 24, -spin * 1.15, '#9d722f', '#e7bc74');
      drawGearShape(ctx, cx, cy - 4, 18, 28, 22, spin * 0.75, '#cca052', '#fde6b8');

      // Oscillating skeleton balance wheel at 6 o'clock
      const balX = cx, balY = cy + 48, balR = 26;
      const balOsc = Math.sin(nowSec * 6.2) * 0.65;
      ctx.save();
      ctx.translate(balX, balY);
      ctx.rotate(balOsc);
      ctx.strokeStyle = '#f3c98b';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, balR, 0, Math.PI * 2);
      ctx.stroke();
      for (let sp = 0; sp < 3; sp++) {
        const a = (sp * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * balR, Math.sin(a) * balR);
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
      // Hairspring spiral
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.78)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      for (let t = 0; t < 44; t++) {
        const ang = t * 0.35;
        const rr = 2 + (t / 44) * 14;
        if (t === 0) ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
        else ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      }
      ctx.stroke();
      ctx.restore();

      // Moon-phase sub-dial at 12 o'clock
      const mpX = cx, mpY = cy - 48, mpR = 22;
      ctx.save();
      ctx.beginPath();
      ctx.arc(mpX, mpY, mpR, 0, Math.PI * 2);
      ctx.fillStyle = '#0b1838';
      ctx.fill();
      ctx.strokeStyle = '#d4a65a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 240, 190, 0.85)';
      [[-9, -6], [10, -8], [-6, 8], [8, 6]].forEach(([sx, sy]) => {
        ctx.fillRect(mpX + sx, mpY + sy, 1.6, 1.6);
      });
      ctx.beginPath();
      ctx.arc(mpX + 2, mpY - 1, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#fde68a';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(mpX - 3, mpY - 3, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = '#0b1838';
      ctx.fill();
      ctx.restore();

      // Engraved brass skeleton bridges & ruby jewel bearings
      ctx.strokeStyle = '#c89b52';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx - 72, cy + 44);
      ctx.quadraticCurveTo(cx, cy + 20, cx + 72, cy + 44);
      ctx.stroke();
      [[cx - 38, cy - 10], [cx + 40, cy - 12], [balX, balY]].forEach(([jx, jy]) => {
        ctx.beginPath();
        ctx.arc(jx, jy, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = '#ef4444';
        ctx.fill();
        ctx.strokeStyle = '#fde6b8';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      });
      ctx.restore();

      // Chapter ring & outer 0..60 railway minute/second track
      ctx.beginPath();
      ctx.arc(cx, cy, R - 18, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(243, 201, 139, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, R + 1, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(243, 201, 139, 0.45)';
      ctx.lineWidth = 1.0;
      ctx.stroke();

      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * Math.PI * 2 - Math.PI * 0.5;
        const isFive = (i % 5 === 0);
        const r0 = isFive ? (R - 9) : (R - 5);
        const r1 = R;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.strokeStyle = isFive ? '#fde6b8' : 'rgba(226, 232, 240, 0.48)';
        ctx.lineWidth = isFive ? 1.8 : 0.9;
        ctx.stroke();
      }

      // Roman numerals I..XII
      const romans = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
      ctx.font = 'bold 12px Georgia, "Times New Roman", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f6d49c';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 - Math.PI * 0.5;
        const nr = R - 28;
        ctx.fillText(romans[i], cx + Math.cos(a) * nr, cy + Math.sin(a) * nr);
      }

      // Ornate Breguet Hour, Minute, and Blued-Steel Second Hands
      const hAng = (((cipherState.hour % 12) + cipherState.minute / 60) * 30) * Math.PI / 180;
      const mAng = ((cipherState.minute + cipherState.second / 60) * 6) * Math.PI / 180;
      const sAng = (cipherState.second * 6) * Math.PI / 180;

      // Hour hand (gold Breguet moon tip)
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(hAng);
      ctx.strokeStyle = '#f3c98b';
      ctx.fillStyle = '#f3c98b';
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 10);
      ctx.lineTo(0, -54);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -40, 6.2, 0, Math.PI * 2);
      ctx.lineWidth = 2.0;
      ctx.stroke();
      ctx.restore();

      // Minute hand (long silver-ivory Breguet hand)
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(mAng);
      ctx.strokeStyle = '#f1f5f9';
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 14);
      ctx.lineTo(0, -84);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -64, 4.6, 0, Math.PI * 2);
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();

      // Second hand (blued steel with crescent counterweight)
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(sAng);
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 22);
      ctx.lineTo(0, -96);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 18, 3.8, 0, Math.PI * 2);
      ctx.fillStyle = '#3b82f6';
      ctx.fill();
      ctx.restore();

      // Center brass cap & ruby pin
      ctx.beginPath();
      ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = '#f6d49c';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#dc2626';
      ctx.fill();
    }

    function updateCipherWatchHands(h, m, s, playSound) {
      const hh = ((Math.round(h) % 24) + 24) % 24;
      const mm = ((Math.round(m) % 60) + 60) % 60;
      const ss = ((Math.round(s) % 60) + 60) % 60;
      const changed = (hh !== cipherState.hour || mm !== cipherState.minute || ss !== cipherState.second);
      cipherState.hour = hh;
      cipherState.minute = mm;
      cipherState.second = ss;

      const pad2 = n => String(n | 0).padStart(2, '0');
      const rEl = document.getElementById('cipherReadout');
      const hv = document.getElementById('cipherHourVal');
      const mv = document.getElementById('cipherMinVal');
      const sv = document.getElementById('cipherSecVal');
      if (rEl) rEl.textContent = pad2(hh) + ' : ' + pad2(mm) + ' : ' + pad2(ss);
      if (hv) hv.textContent = pad2(hh);
      if (mv) mv.textContent = pad2(mm);
      if (sv) sv.textContent = pad2(ss);
      const hIn = document.getElementById('cipherHour');
      const mIn = document.getElementById('cipherMinute');
      const sIn = document.getElementById('cipherSecond');
      if (hIn) hIn.value = String(hh);
      if (mIn) mIn.value = String(mm);
      if (sIn) sIn.value = String(ss);

      if (changed && playSound) {
        audio.playTickSfx(0.95 + (ss % 3) * 0.06);
      }
      drawCipherWatchCanvas(performance.now() * 0.001);
    }

    // 2. Candlelight Parchment Canvas (deckle edges, ink blots, staff watermark, flame + rising smoke + thermal reveal)
    function ensureParchmentBaseCanvas() {
      if (parchmentRuntime.baseCanvas) return parchmentRuntime.baseCanvas;
      const W = 680, H = 260;
      const off = document.createElement('canvas');
      off.width = W;
      off.height = H;
      const ctx = off.getContext('2d');

      // Dark antique mahogany table background
      const desk = ctx.createRadialGradient(W * 0.5, H * 0.5, 40, W * 0.5, H * 0.5, 380);
      desk.addColorStop(0, '#1f160f');
      desk.addColorStop(1, '#090706');
      ctx.fillStyle = desk;
      ctx.fillRect(0, 0, W, H);

      // Deckle-edge torn Venetian parchment polygon
      const x0 = 42, x1 = W - 42, y0 = 18, y1 = H - 18;
      ctx.save();
      ctx.beginPath();
      const segsH = 44, segsV = 18;
      for (let i = 0; i <= segsH; i++) {
        const u = i / segsH;
        const x = lerp(x0, x1, u);
        const y = y0 + Math.sin(u * 29.0) * 3.2 + Math.cos(u * 61.0) * 1.8;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      for (let i = 1; i <= segsV; i++) {
        const v = i / segsV;
        const y = lerp(y0, y1, v);
        const x = x1 + Math.sin(v * 23.0 + 1.2) * 3.8 + Math.cos(v * 47.0) * 2.0;
        ctx.lineTo(x, y);
      }
      for (let i = segsH - 1; i >= 0; i--) {
        const u = i / segsH;
        const x = lerp(x0, x1, u);
        const y = y1 + Math.cos(u * 31.0 + 2.1) * 3.5 + Math.sin(u * 53.0) * 1.9;
        ctx.lineTo(x, y);
      }
      for (let i = segsV - 1; i >= 1; i--) {
        const v = i / segsV;
        const y = lerp(y0, y1, v);
        const x = x0 + Math.cos(v * 19.0 + 0.7) * 3.5;
        ctx.lineTo(x, y);
      }
      ctx.closePath();

      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 18;
      const paperGrad = ctx.createRadialGradient(W * 0.48, H * 0.48, 30, W * 0.5, H * 0.5, 320);
      paperGrad.addColorStop(0, '#c8ae82');
      paperGrad.addColorStop(0.62, '#a7885a');
      paperGrad.addColorStop(0.92, '#7b5c34');
      paperGrad.addColorStop(1, '#4a321a');
      ctx.fillStyle = paperGrad;
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.clip();

      // Parchment fiber grain speckles & aged watermarks
      let seed = 110721;
      const nextR = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let i = 0; i < 1400; i++) {
        const gx = x0 + nextR() * (x1 - x0);
        const gy = y0 + nextR() * (y1 - y0);
        const a = 0.03 + nextR() * 0.06;
        ctx.fillStyle = nextR() > 0.5 ? ('rgba(58, 36, 16, ' + a.toFixed(3) + ')') : ('rgba(255, 240, 210, ' + (a * 0.8).toFixed(3) + ')');
        ctx.fillRect(gx, gy, 1.5 + nextR() * 2.5, 1 + nextR() * 1.5);
      }

      // Faint 5-line musical staff watermark across upper & lower parchment
      ctx.strokeStyle = 'rgba(72, 46, 22, 0.16)';
      ctx.lineWidth = 0.9;
      for (const staffY of [66, 178]) {
        for (let ln = 0; ln < 5; ln++) {
          ctx.beginPath();
          ctx.moveTo(x0 + 24, staffY + ln * 6);
          ctx.lineTo(x1 - 24, staffY + ln * 6);
          ctx.stroke();
        }
      }

      // Aged sepia ink blots & burnt corner scorch marks
      for (const [bx, by, br] of [[106, 52, 16], [568, 212, 22], [588, 44, 18], [86, 214, 14]]) {
        const bg = ctx.createRadialGradient(bx, by, 1, bx, by, br);
        bg.addColorStop(0, 'rgba(34, 19, 8, 0.45)');
        bg.addColorStop(0.65, 'rgba(54, 30, 14, 0.18)');
        bg.addColorStop(1, 'rgba(54, 30, 14, 0.0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(34, 18, 6, 0.65)';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();

      parchmentRuntime.baseCanvas = off;
      return off;
    }

    function drawParchmentCanvas(dt, nowSec) {
      const cv = document.getElementById('parchmentCanvas');
      if (!cv) return;
      const W = 680, H = 260;
      const ctx = prepHiDpiCanvas(cv, W, H);
      if (!ctx) return;

      const base = ensureParchmentBaseCanvas();
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(base, 0, 0, W, H);

      const liveP = questStory ? questStory.getQuestState().activePuzzle : null;
      const p = (liveP && liveP.type === 'parchment_reader')
        ? liveP
        : (currentPuzzleData && currentPuzzleData.type === 'parchment_reader' ? currentPuzzleData : null);
      const seals = (p && Array.isArray(p.seals)) ? p.seals : [
        { index: 0, label: '纯黑玻璃', verse: '“当纯黑玻璃下的……”', x: 0.24, y: 0.34, revealed: false },
        { index: 1, label: '白玫瑰', verse: '“……白玫瑰再度绽放，以七瓣残香为引……”', x: 0.52, y: 0.56, revealed: false },
        { index: 2, label: '降E小调六音', verse: '“……以 降E小调 的六个音符唤醒墓园之月。”', x: 0.76, y: 0.40, revealed: false }
      ];

      const fx = parchmentRuntime.cursorX * W;
      const fy = parchmentRuntime.cursorY * H;

      // Update thermal dwell warming around candle position
      for (let i = 0; i < seals.length; i++) {
        const s = seals[i];
        if (s.revealed) {
          parchmentRuntime.thermal[i] = 1.0;
          continue;
        }
        const d = Math.hypot(parchmentRuntime.cursorX - s.x, parchmentRuntime.cursorY - s.y);
        if (d <= 0.145) {
          parchmentRuntime.thermal[i] = Math.min(1.0, parchmentRuntime.thermal[i] + dt * 1.85);
          if (parchmentRuntime.thermal[i] >= 0.98 && questStory && !p.solved) {
            const res = questStory.submitPuzzleInput('parchment_reader', { sealIndex: i });
            if (res && res.puzzle) {
              currentPuzzleData = res.puzzle;
              renderParchmentState(res.puzzle);
              showPuzzleFeedback(res.feedback, !!res.solved);
              refreshQuestSnapshot();
              if (res.solved) scheduleModalAutoClose(850);
            }
          }
        } else {
          parchmentRuntime.thermal[i] = Math.max(0.0, parchmentRuntime.thermal[i] - dt * 0.28);
        }
      }

      // Draw silver-ink calligraphy & 3 crimson wax seals (warmed progressively by flame)
      ctx.save();
      for (let i = 0; i < seals.length; i++) {
        const s = seals[i];
        const sx = s.x * W, sy = s.y * H;
        const heat = s.revealed ? 1.0 : parchmentRuntime.thermal[i];

        // Faint unheated silver-ink outline vs glowing warmed crimson wax seal & golden verse
        ctx.save();
        ctx.beginPath();
        ctx.arc(sx, sy, 23, 0, Math.PI * 2);
        const waxAlpha = 0.25 + heat * 0.72;
        const waxGrad = ctx.createRadialGradient(sx - 4, sy - 4, 2, sx, sy, 23);
        waxGrad.addColorStop(0, 'rgba(220, 48, 48, ' + waxAlpha.toFixed(2) + ')');
        waxGrad.addColorStop(0.7, 'rgba(136, 18, 24, ' + waxAlpha.toFixed(2) + ')');
        waxGrad.addColorStop(1, 'rgba(68, 8, 12, ' + (waxAlpha * 0.85).toFixed(2) + ')');
        ctx.fillStyle = waxGrad;
        ctx.fill();
        ctx.strokeStyle = heat > 0.5 ? 'rgba(253, 230, 184, 0.9)' : 'rgba(216, 224, 238, 0.35)';
        ctx.lineWidth = heat > 0.5 ? 1.8 : 1.0;
        ctx.stroke();

        // Inner stamped seal ring & label
        ctx.beginPath();
        ctx.arc(sx, sy, 16, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255, 215, 160, ' + (0.22 + heat * 0.65).toFixed(2) + ')';
        ctx.lineWidth = 1.0;
        ctx.stroke();

        ctx.font = 'bold 12px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = heat > 0.35 ? '#fef3c7' : 'rgba(220, 228, 240, 0.48)';
        ctx.fillText(s.label, sx, sy + 36);

        // Thermal progress arc when warming
        if (!s.revealed && heat > 0.04) {
          ctx.beginPath();
          ctx.arc(sx, sy, 26, -Math.PI * 0.5, -Math.PI * 0.5 + heat * Math.PI * 2);
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.92)';
          ctx.lineWidth = 2.2;
          ctx.stroke();
        }

        // Calligraphy verse appearing on parchment when warmed
        if (heat > 0.18) {
          ctx.font = 'italic 13px Georgia, "Songti SC", serif';
          ctx.fillStyle = 'rgba(255, 243, 204, ' + Math.min(1, heat * 1.1).toFixed(2) + ')';
          ctx.shadowColor = 'rgba(245, 158, 11, 0.75)';
          ctx.shadowBlur = 8;
          ctx.fillText(s.verse, sx, sy - 34);
          ctx.shadowBlur = 0;
        }
        ctx.restore();
      }
      ctx.restore();

      // Darkness & warm flickering candlelight vignette mask
      const flick = 1.0 + Math.sin(nowSec * 14.3) * 0.05 + Math.cos(nowSec * 23.1) * 0.03;
      const glowR = 135 * flick;
      const darkMask = ctx.createRadialGradient(fx, fy, 12, fx, fy, glowR * 1.55);
      darkMask.addColorStop(0.0, 'rgba(255, 216, 138, 0.24)');
      darkMask.addColorStop(0.35, 'rgba(245, 162, 68, 0.10)');
      darkMask.addColorStop(0.68, 'rgba(12, 8, 5, 0.58)');
      darkMask.addColorStop(1.0, 'rgba(6, 4, 3, 0.86)');
      ctx.fillStyle = darkMask;
      ctx.fillRect(0, 0, W, H);

      // Update & draw soft animated rising smoke wisp above candle flame
      if (parchmentRuntime.smoke.length < 22 && Math.random() < 0.42) {
        parchmentRuntime.smoke.push({
          x: fx + (Math.random() - 0.5) * 3.0,
          y: fy - 14,
          vx: (Math.random() - 0.5) * 8.0,
          vy: -24 - Math.random() * 14,
          r: 3.5 + Math.random() * 3.5,
          life: 0,
          maxLife: 1.05 + Math.random() * 0.45
        });
      }
      for (let i = parchmentRuntime.smoke.length - 1; i >= 0; i--) {
        const sm = parchmentRuntime.smoke[i];
        sm.life += dt;
        if (sm.life >= sm.maxLife) {
          parchmentRuntime.smoke.splice(i, 1);
          continue;
        }
        const u = sm.life / sm.maxLife;
        sm.x += (sm.vx + Math.sin(nowSec * 4.5 + i) * 10.0) * dt;
        sm.y += sm.vy * dt;
        const alpha = Math.sin(u * Math.PI) * 0.24;
        const rad = sm.r * (1.0 + u * 2.4);
        const sg = ctx.createRadialGradient(sm.x, sm.y, 0.5, sm.x, sm.y, rad);
        sg.addColorStop(0, 'rgba(226, 232, 240, ' + alpha.toFixed(3) + ')');
        sg.addColorStop(1, 'rgba(203, 213, 225, 0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(sm.x, sm.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      // Candle flame teardrop at cursor
      ctx.save();
      ctx.translate(fx + Math.sin(nowSec * 16.0) * 1.1, fy);
      const flGrad = ctx.createRadialGradient(0, -4, 1, 0, -4, 14 * flick);
      flGrad.addColorStop(0, '#ffffff');
      flGrad.addColorStop(0.32, '#fde68a');
      flGrad.addColorStop(0.7, 'rgba(245, 158, 11, 0.65)');
      flGrad.addColorStop(1, 'rgba(234, 88, 12, 0)');
      ctx.fillStyle = flGrad;
      ctx.beginPath();
      ctx.moveTo(0, -16 * flick);
      ctx.quadraticCurveTo(8, -3, 0, 5);
      ctx.quadraticCurveTo(-8, -3, 0, -16 * flick);
      ctx.fill();
      ctx.restore();
    }

    function renderParchmentState(p) {
      if (!p) return;
      const progEl = document.getElementById('parchmentProgress');
      const versesEl = document.getElementById('parchmentVerses');
      const seals = p.seals || [];
      if (progEl) progEl.textContent = '已显影 ' + (p.revealedCount || 0) + ' / ' + seals.length;
      if (versesEl) {
        const rev = seals.filter(s => s.revealed).map(s => '<div>• ' + s.verse + '</div>');
        versesEl.innerHTML = rev.length > 0 ? rev.join('') : '<div class="nocturne-muted">移动烛火至三枚火漆印处烘烤显影，银墨诗句将渐渐浮现……</div>';
      }
      drawParchmentCanvas(0.016, performance.now() * 0.001);
    }

    // 3. Conservatory White-Rose Lunar Prism Astrolabe Canvas (3 concentric rings + 16-petal unfurling Midnight White Rose)
    function drawRoseAstrolabeCanvas(dt, nowSec) {
      const cv = document.getElementById('roseAstrolabeCanvas');
      if (!cv) return;
      const W = 460, H = 340;
      const ctx = prepHiDpiCanvas(cv, W, H);
      if (!ctx) return;

      const liveP = questStory ? questStory.getQuestState().activePuzzle : null;
      const p = (liveP && liveP.type === 'rose_mechanism')
        ? liveP
        : (currentPuzzleData && currentPuzzleData.type === 'rose_mechanism' ? currentPuzzleData : null);
      const entered = (p && Array.isArray(p.enteredSequence)) ? p.enteredSequence : [];

      const ringKeys = ['autumn', 'frost', 'snow'];
      const defaultOffsets = [0.95, -1.25, 1.55];
      for (let i = 0; i < 3; i++) {
        const locked = entered.indexOf(ringKeys[i]) !== -1;
        roseRuntime.targetAngles[i] = locked ? 0.0 : defaultOffsets[i] + Math.sin(nowSec * 0.4 + i) * 0.04;
        roseRuntime.ringAngles[i] += (roseRuntime.targetAngles[i] - roseRuntime.ringAngles[i]) * Math.min(1.0, dt * 6.5);
      }
      const targetUnfurl = entered.length / 4.0;
      roseRuntime.unfurl += (targetUnfurl - roseRuntime.unfurl) * Math.min(1.0, dt * 4.5);

      const cx = W * 0.5, cy = H * 0.5;
      ctx.clearRect(0, 0, W, H);

      // Black-glass conservatory nocturnal backdrop
      const bg = ctx.createRadialGradient(cx, cy, 18, cx, cy, 230);
      bg.addColorStop(0, '#0f1c2e');
      bg.addColorStop(0.55, '#070b14');
      bg.addColorStop(1, '#020307');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Gothic stained-glass conservatory radial ribs
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1.2;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 44, cy + Math.sin(a) * 44);
        ctx.lineTo(cx + Math.cos(a) * 165, cy + Math.sin(a) * 165);
        ctx.stroke();
      }
      ctx.restore();

      // Top lunar beam source channeling down through aligned prism apertures
      const moonBeamAlpha = 0.14 + roseRuntime.unfurl * 0.55;
      const beamGrad = ctx.createLinearGradient(cx, 0, cx, cy);
      beamGrad.addColorStop(0, 'rgba(186, 230, 253, ' + moonBeamAlpha.toFixed(2) + ')');
      beamGrad.addColorStop(1, 'rgba(243, 201, 139, ' + (moonBeamAlpha * 0.7).toFixed(2) + ')');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(cx - 16, 0);
      ctx.lineTo(cx + 16, 0);
      ctx.lineTo(cx + 6, cy);
      ctx.lineTo(cx - 6, cy);
      ctx.closePath();
      ctx.fill();

      // 3 Concentric Silver-Moonlight Prism Rings (Outer: autumn, Mid: frost, Inner: snow)
      const rings = [
        { id: 'autumn', label: 'I · 秋风', rIn: 120, rOut: 146, tint: 'rgba(245, 158, 11, 0.25)', activeTint: 'rgba(251, 191, 36, 0.55)' },
        { id: 'frost',  label: 'II · 寒霜', rIn: 88,  rOut: 112, tint: 'rgba(125, 211, 252, 0.22)', activeTint: 'rgba(147, 197, 253, 0.58)' },
        { id: 'snow',   label: 'III · 残雪', rIn: 56,  rOut: 80,  tint: 'rgba(226, 232, 240, 0.22)', activeTint: 'rgba(241, 245, 249, 0.62)' }
      ];

      rings.forEach((rg, idx) => {
        const locked = entered.indexOf(rg.id) !== -1;
        const ang = roseRuntime.ringAngles[idx];
        const rMid = (rg.rIn + rg.rOut) * 0.5;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang);

        // Ring body
        ctx.beginPath();
        ctx.arc(0, 0, rg.rOut, 0, Math.PI * 2);
        ctx.arc(0, 0, rg.rIn, 0, Math.PI * 2, true);
        ctx.fillStyle = locked ? rg.activeTint : rg.tint;
        ctx.fill();
        ctx.strokeStyle = locked ? '#fde68a' : 'rgba(212, 166, 90, 0.65)';
        ctx.lineWidth = locked ? 2.0 : 1.3;
        ctx.stroke();

        // Engraved degree notches
        const ticks = 24 - idx * 4;
        for (let t = 0; t < ticks; t++) {
          const ta = (t / ticks) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ta) * (rg.rIn + 2), Math.sin(ta) * (rg.rIn + 2));
          ctx.lineTo(Math.cos(ta) * (rg.rIn + 7), Math.sin(ta) * (rg.rIn + 7));
          ctx.strokeStyle = locked ? 'rgba(254, 243, 199, 0.85)' : 'rgba(226, 232, 240, 0.42)';
          ctx.lineWidth = 1.0;
          ctx.stroke();
        }

        // Silver moonlight prism lens at local 12 o'clock (aligns with moonbeam at angle = 0)
        ctx.beginPath();
        ctx.arc(0, -rMid, 9.5, 0, Math.PI * 2);
        ctx.fillStyle = locked ? '#e0f2fe' : '#1e293b';
        ctx.fill();
        ctx.strokeStyle = locked ? '#fde68a' : '#94a3b8';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        if (locked) {
          ctx.beginPath();
          ctx.arc(0, -rMid, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
        }

        // Ring label at bottom of ring
        ctx.font = 'bold 12px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = locked ? '#fef3c7' : 'rgba(226, 236, 252, 0.86)';
        ctx.fillText(rg.label, 0, rMid);

        ctx.restore();
      });

      // Central White-Rose Focal Lock Basin & 16-Petal Blooming Midnight White Rose
      const roseLocked = entered.indexOf('white_rose') !== -1;
      const openStage = clamp(roseRuntime.unfurl, 0.0, 1.0);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 50, 0, Math.PI * 2);
      const basinGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 50);
      basinGrad.addColorStop(0, roseLocked ? 'rgba(254, 249, 195, 0.48)' : 'rgba(15, 23, 42, 0.92)');
      basinGrad.addColorStop(1, 'rgba(3, 7, 18, 0.96)');
      ctx.fillStyle = basinGrad;
      ctx.fill();
      ctx.strokeStyle = roseLocked ? '#fde68a' : 'rgba(212, 166, 90, 0.72)';
      ctx.lineWidth = roseLocked ? 2.4 : 1.5;
      ctx.stroke();

      // 16 sculpted white rose petals unfurling in 2 whorls (outer 8 + inner 8)
      const totalPetals = 16;
      const goldenAngle = 2.39996;
      for (let pIdx = totalPetals - 1; pIdx >= 0; pIdx--) {
        const tier = pIdx / (totalPetals - 1); // 0 = innermost, 1 = outermost
        const ang = pIdx * goldenAngle + nowSec * 0.14 * (0.3 + openStage);
        const reach = lerp(7.0, 29.0, tier) * (0.28 + 0.72 * openStage);
        const pW = lerp(6.0, 14.0, tier) * (0.45 + 0.55 * openStage);
        const pH = lerp(8.0, 17.0, tier) * (0.45 + 0.55 * openStage);

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(pW, reach * 0.45, 0, reach + pH * 0.38);
        ctx.quadraticCurveTo(-pW, reach * 0.45, 0, 0);
        const lum = Math.round(215 + 38 * (1 - tier * 0.5) * (0.5 + 0.5 * openStage));
        const pGrad = ctx.createLinearGradient(0, 0, 0, reach + pH * 0.35);
        pGrad.addColorStop(0, 'rgb(' + (lum - 35) + ',' + (lum - 28) + ',' + (lum - 12) + ')');
        pGrad.addColorStop(1, 'rgb(' + lum + ',' + lum + ',255)');
        ctx.fillStyle = pGrad;
        ctx.fill();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.48)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.restore();
      }

      // Luminous silver-gold heart of the Midnight White Rose
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5 + openStage * 3.5, 0, Math.PI * 2);
      ctx.fillStyle = roseLocked ? '#fef08a' : '#e2e8f0';
      ctx.fill();
      ctx.restore();
    }

    function renderRoseValvesState(p) {
      if (!p) return;
      const progEl = document.getElementById('roseProgress');
      const grid = document.getElementById('roseValveGrid');
      const entered = p.enteredSequence || [];
      if (progEl) progEl.textContent = '已开启 ' + entered.length + ' / 4';
      if (grid) {
        grid.innerHTML = '';
        (p.valves || []).forEach(v => {
          const orderIdx = entered.indexOf(v.id);
          const active = orderIdx !== -1;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.dataset.valve = v.id;
          btn.className = 'rounded-xl px-2.5 py-2 text-left border transition cursor-pointer ' + (
            active
              ? 'bg-amber-300/20 border-amber-300/75 text-amber-100'
              : 'bg-black/35 border-white/15 hover:bg-white/10 text-slate-100'
          );
          btn.innerHTML =
            '<div class="flex items-center justify-between gap-1.5"><span class="text-xs font-semibold">' + v.label + '</span>' +
            '<span class="text-xs font-mono px-1.5 py-0.5 rounded ' + (active ? 'bg-amber-200 text-slate-950 font-bold' : 'bg-white/10 nocturne-muted') + '">' +
            (active ? ('第 ' + (orderIdx + 1) + ' 步') : '未启') + '</span></div>';
          btn.addEventListener('click', () => {
            if (!questStory) return;
            const res = questStory.submitPuzzleInput('rose_mechanism', { valve: v.id });
            if (res && res.puzzle) {
              currentPuzzleData = res.puzzle;
              renderRoseValvesState(res.puzzle);
            }
            showPuzzleFeedback(res && res.feedback, !!(res && res.solved));
            refreshQuestSnapshot();
            if (res && res.solved) {
              scheduleModalAutoClose(750);
            }
          });
          grid.appendChild(btn);
        });
      }
      drawRoseAstrolabeCanvas(0.016, performance.now() * 0.001);
    }

    // 4. Chopin Piano Motif Canvas (5-line Treble Staff + Gilded Chopin Op.9 Fallboard + Red Velvet Keybed + 3D Keys)
    const PIANO_KEY_MAP = Object.create(null);

    function drawPianoMotifCanvas(nowSec) {
      const cv = document.getElementById('pianoMotifCanvas');
      if (!cv) return;
      const W = 680, H = 280;
      const ctx = prepHiDpiCanvas(cv, W, H);
      if (!ctx) return;

      const liveP = questStory ? questStory.getQuestState().activePuzzle : null;
      const p = (liveP && liveP.type === 'piano_motif')
        ? liveP
        : (currentPuzzleData && currentPuzzleData.type === 'piano_motif' ? currentPuzzleData : null);
      const table = (p && p.noteTable) || (questStory ? questStory.PIANO_NOTE_TABLE : []);
      const matched = (p && p.matchedSteps) || 0;
      const targetNotes = (p && p.targetNotes) || ['D#4', 'F#4', 'A#4', 'C#5', 'C5', 'A#4'];
      const displayNotes = (p && p.displayNotes) || ['E♭4', 'G♭4', 'B♭4', 'D♭5', 'C5', 'B♭4'];
      const guideOn = p ? !!p.guideEnabled : true;
      const nextExpected = (p && !p.solved && matched < targetNotes.length) ? targetNotes[matched] : null;

      ctx.clearRect(0, 0, W, H);

      // Ebony lacquer piano casing
      const caseGrad = ctx.createLinearGradient(0, 0, 0, H);
      caseGrad.addColorStop(0, '#0a0d16');
      caseGrad.addColorStop(0.45, '#111622');
      caseGrad.addColorStop(1, '#05070c');
      ctx.fillStyle = caseGrad;
      ctx.fillRect(0, 0, W, H);

      // A. Illuminated Aged 5-Line Treble-Clef Musical Staff (y = 8..76)
      const msX = 20, msY = 8, msW = W - 40, msH = 68;
      const sheetGrad = ctx.createLinearGradient(msX, msY, msX, msY + msH);
      sheetGrad.addColorStop(0, '#2c2216');
      sheetGrad.addColorStop(0.5, '#3a2d1d');
      sheetGrad.addColorStop(1, '#241b11');
      ctx.fillStyle = sheetGrad;
      ctx.fillRect(msX, msY, msW, msH);
      ctx.strokeStyle = 'rgba(243, 201, 139, 0.42)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(msX, msY, msW, msH);

      // 5 Staff lines
      const staffTop = msY + 20, lineGap = 7.5;
      ctx.strokeStyle = 'rgba(243, 201, 139, 0.36)';
      ctx.lineWidth = 1.0;
      for (let ln = 0; ln < 5; ln++) {
        const y = staffTop + ln * lineGap;
        ctx.beginPath();
        ctx.moveTo(msX + 16, y);
        ctx.lineTo(msX + msW - 16, y);
        ctx.stroke();
      }

      // Stylized treble clef glyph on left of staff
      ctx.font = '38px Georgia, "Times New Roman", serif';
      ctx.fillStyle = '#f3c98b';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('𝄞', msX + 22, staffTop + lineGap * 2.1);

      // Flat key signature hint + 6 Nocturne motif notes (E♭4, G♭4, B♭4, D♭5, C5, B♭4)
      // Staff vertical steps from bottom line E4 = step 0: E4=0, G4=2, B4=4, C5=5, D5=6
      const staffStep = [0, 2, 4, 6, 5, 4];
      const staffXs = [150, 238, 326, 414, 502, 590];
      const bottomLineY = staffTop + lineGap * 4;
      for (let i = 0; i < 6; i++) {
        const nx = staffXs[i];
        const ny = bottomLineY - staffStep[i] * (lineGap * 0.5);
        const isHit = (i < matched) || (p && p.solved);
        const isNext = !isHit && guideOn && i === matched;
        const pulse = isNext ? (0.65 + 0.35 * Math.sin(nowSec * 5.2)) : 1.0;

        if (isHit) {
          const halo = ctx.createRadialGradient(nx, ny, 1, nx, ny, 18);
          halo.addColorStop(0, 'rgba(253, 224, 71, 0.78)');
          halo.addColorStop(1, 'rgba(245, 158, 11, 0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(nx, ny, 18, 0, Math.PI * 2);
          ctx.fill();
        }

        // Stem
        const stemUp = staffStep[i] < 4;
        ctx.strokeStyle = isHit ? '#fde047' : (isNext ? ('rgba(243, 201, 139, ' + pulse.toFixed(2) + ')') : 'rgba(226, 232, 240, 0.45)');
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        if (stemUp) {
          ctx.moveTo(nx + 5.5, ny);
          ctx.lineTo(nx + 5.5, ny - 20);
        } else {
          ctx.moveTo(nx - 5.5, ny);
          ctx.lineTo(nx - 5.5, ny + 20);
        }
        ctx.stroke();

        // Notehead
        ctx.save();
        ctx.translate(nx, ny);
        ctx.rotate(-0.28);
        ctx.beginPath();
        ctx.ellipse(0, 0, 6.2, 4.4, 0, 0, Math.PI * 2);
        ctx.fillStyle = isHit ? '#fde047' : (isNext ? ('rgba(246, 212, 156, ' + pulse.toFixed(2) + ')') : 'rgba(226, 232, 240, 0.45)');
        ctx.fill();
        ctx.restore();

        // Flat accidental (all except C5 at i === 4)
        if (i !== 4) {
          ctx.font = 'bold 12px Georgia, serif';
          ctx.fillStyle = isHit ? '#fef08a' : 'rgba(243, 201, 139, 0.72)';
          ctx.textAlign = 'right';
          ctx.fillText('♭', nx - 8, ny + 1);
        }

        // Note label beneath staff
        ctx.font = 'bold 12px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = isHit ? '#fef08a' : (isNext ? '#f3c98b' : 'rgba(203, 213, 225, 0.65)');
        ctx.fillText(displayNotes[i] || '', nx, msY + msH - 8);
      }

      // B. Lacquered Fallboard with Gilded "Frédéric Chopin · Op. 9" Lettering (y = 78..106)
      const fbGrad = ctx.createLinearGradient(0, 78, 0, 106);
      fbGrad.addColorStop(0, '#181e2c');
      fbGrad.addColorStop(0.5, '#0b0e17');
      fbGrad.addColorStop(1, '#05070c');
      ctx.fillStyle = fbGrad;
      ctx.fillRect(0, 78, W, 28);
      ctx.font = 'italic bold 14px Georgia, "Times New Roman", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e7be74';
      ctx.fillText('Frédéric Chopin  ·  Op. 9', W * 0.5, 92);

      // C. Plush Crimson-Red Velvet Keybed Rail (y = 106..118)
      const velGrad = ctx.createLinearGradient(0, 106, 0, 118);
      velGrad.addColorStop(0, '#450a14');
      velGrad.addColorStop(0.45, '#881327');
      velGrad.addColorStop(1, '#3b0710');
      ctx.fillStyle = velGrad;
      ctx.fillRect(14, 106, W - 28, 12);

      // D. 3D Beveled Ivory & Ebony Keys (y = 118..272)
      const whiteNotes = table.filter(n => !n.isBlack);
      const kbLeft = 18, kbRight = W - 40; // Reserve slight right overhang for D#5!
      const totalWhite = Math.max(1, whiteNotes.length);
      const whiteW = (kbRight - kbLeft) / totalWhite;
      const whiteH = 152, keyTop = 118;
      const blackW = whiteW * 0.58, blackH = 94;
      const nowMs = performance.now();

      pianoRuntime.hitWhite = [];
      pianoRuntime.hitBlack = [];

      // Draw Ivory White Keys
      whiteNotes.forEach((item, idx) => {
        const kx = kbLeft + idx * whiteW;
        const hitAt = pianoRuntime.activeNotes[item.note] || 0;
        const press = Math.max(0, 1 - (nowMs - hitAt) / 210);
        const drop = press * 3.5;
        const guided = !!(guideOn && nextExpected === item.note);

        const wGrad = ctx.createLinearGradient(kx, keyTop + drop, kx, keyTop + whiteH);
        if (press > 0.05) {
          wGrad.addColorStop(0, '#fde68a');
          wGrad.addColorStop(1, '#d97706');
        } else {
          wGrad.addColorStop(0, '#fbf8f1');
          wGrad.addColorStop(0.84, '#e6decb');
          wGrad.addColorStop(1, '#bfb39c');
        }
        ctx.fillStyle = wGrad;
        ctx.fillRect(kx + 1.2, keyTop + drop, whiteW - 2.4, whiteH - drop);
        ctx.strokeStyle = guided ? '#f59e0b' : 'rgba(15, 23, 42, 0.72)';
        ctx.lineWidth = guided ? 2.2 : 1.0;
        ctx.strokeRect(kx + 1.2, keyTop + drop, whiteW - 2.4, whiteH - drop);

        // Front bevel face
        ctx.fillStyle = press > 0.05 ? '#b45309' : '#9c8f78';
        ctx.fillRect(kx + 1.2, keyTop + whiteH - 6, whiteW - 2.4, 6);

        if (guided) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
          ctx.fillRect(kx + 2, keyTop + whiteH - 36, whiteW - 4, 28);
        }

        ctx.font = 'bold 12px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#1e293b';
        ctx.fillText(item.note, kx + whiteW * 0.5, keyTop + whiteH - 25);
        ctx.font = '12px ui-monospace, monospace';
        ctx.fillStyle = '#475569';
        ctx.fillText(item.keyHint, kx + whiteW * 0.5, keyTop + whiteH - 11);

        pianoRuntime.hitWhite.push({ note: item.note, x0: kx, x1: kx + whiteW, y0: keyTop, y1: keyTop + whiteH });
      });

      // Draw Ebony Black Keys
      let wCursor = 0;
      table.forEach(item => {
        if (!item.isBlack) {
          wCursor++;
          return;
        }
        const cxK = kbLeft + wCursor * whiteW;
        const bx = cxK - blackW * 0.5;
        const hitAt = pianoRuntime.activeNotes[item.note] || 0;
        const press = Math.max(0, 1 - (nowMs - hitAt) / 210);
        const drop = press * 3.0;
        const guided = !!(guideOn && nextExpected === item.note);

        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.fillRect(bx + 2, keyTop + 4, blackW, blackH);

        const bGrad = ctx.createLinearGradient(bx, keyTop + drop, bx, keyTop + blackH);
        if (press > 0.05) {
          bGrad.addColorStop(0, '#d97706');
          bGrad.addColorStop(1, '#78350f');
        } else {
          bGrad.addColorStop(0, '#2a3246');
          bGrad.addColorStop(0.82, '#0c101a');
          bGrad.addColorStop(1, '#030408');
        }
        ctx.fillStyle = bGrad;
        ctx.fillRect(bx, keyTop + drop, blackW, blackH - drop);
        ctx.strokeStyle = guided ? '#fde047' : 'rgba(198, 214, 242, 0.35)';
        ctx.lineWidth = guided ? 2.0 : 1.0;
        ctx.strokeRect(bx, keyTop + drop, blackW, blackH - drop);

        ctx.font = 'bold 12px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = guided ? '#fef08a' : '#e2e8f0';
        ctx.fillText(item.note.replace('#', '♯'), cxK, keyTop + blackH - 24);
        ctx.font = '12px ui-monospace, monospace';
        ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
        ctx.fillText(item.keyHint, cxK, keyTop + blackH - 10);

        pianoRuntime.hitBlack.push({ note: item.note, x0: bx, x1: bx + blackW, y0: keyTop, y1: keyTop + blackH, cx: cxK, cy: keyTop + blackH * 0.5 });
      });

      // Golden resonance ripples
      for (let i = pianoRuntime.ripples.length - 1; i >= 0; i--) {
        const rp = pianoRuntime.ripples[i];
        const age = (nowMs - rp.t0) * 0.001;
        if (age > 0.65) {
          pianoRuntime.ripples.splice(i, 1);
          continue;
        }
        const u = age / 0.65;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, 8 + u * 34, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(253, 224, 71, ' + ((1 - u) * 0.75).toFixed(2) + ')';
        ctx.lineWidth = 2.0 * (1 - u * 0.5);
        ctx.stroke();
      }
    }

    function renderPianoMotifState(p) {
      if (!p) return;
      const dotsEl = document.getElementById('pianoProgressDots');
      const guideBtn = document.getElementById('btnPianoGuide');
      const matched = p.matchedSteps || 0;
      const display = p.displayNotes || ['E♭4', 'G♭4', 'B♭4', 'D♭5', 'C5', 'B♭4'];

      if (dotsEl) {
        dotsEl.innerHTML = display.map((label, idx) => {
          const hit = idx < matched;
          const next = !p.solved && idx === matched;
          const cls = hit
            ? 'bg-emerald-400/25 border-emerald-300/75 text-emerald-100'
            : (next ? 'bg-amber-300/25 border-amber-300/80 text-amber-100 font-semibold' : 'bg-white/10 border-white/15 nocturne-muted');
          return '<span class="px-2 py-0.5 rounded-md border text-xs ' + cls + '">' + label + '</span>';
        }).join('');
      }
      if (guideBtn) {
        guideBtn.textContent = p.guideEnabled ? '音名指引：开启' : '音名指引：关闭';
      }

      const table = p.noteTable || (questStory ? questStory.PIANO_NOTE_TABLE : []);
      Object.keys(PIANO_KEY_MAP).forEach(k => delete PIANO_KEY_MAP[k]);
      table.forEach(item => {
        if (item && item.keyHint) PIANO_KEY_MAP[item.keyHint.toLowerCase()] = item.note;
      });
      drawPianoMotifCanvas(performance.now() * 0.001);
    }

    function stopPuzzleAnimLoop() {
      if (puzzleAnimRaf !== null) {
        cancelAnimationFrame(puzzleAnimRaf);
        puzzleAnimRaf = null;
      }
    }

    function startPuzzleAnimLoop() {
      stopPuzzleAnimLoop();
      puzzleAnimLastMs = performance.now();
      const tick = (nowMs) => {
        if (activeModal !== 'puzzle') {
          puzzleAnimRaf = null;
          return;
        }
        const dt = Math.min(0.05, Math.max(0.001, (nowMs - puzzleAnimLastMs) * 0.001));
        puzzleAnimLastMs = nowMs;
        const nowSec = nowMs * 0.001;
        const pType = currentPuzzleData ? currentPuzzleData.type : '';
        if (pType === 'time_cipher') drawCipherWatchCanvas(nowSec);
        else if (pType === 'parchment_reader') drawParchmentCanvas(dt, nowSec);
        else if (pType === 'rose_mechanism') drawRoseAstrolabeCanvas(dt, nowSec);
        else if (pType === 'piano_motif') drawPianoMotifCanvas(nowSec);
        puzzleAnimRaf = requestAnimationFrame(tick);
      };
      puzzleAnimRaf = requestAnimationFrame(tick);
    }

    const NOTE_BASE_SEMITONE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    function noteToMidi(noteNameOrMidi) {
      if (typeof noteNameOrMidi === 'number' && Number.isFinite(noteNameOrMidi)) {
        return Math.round(noteNameOrMidi);
      }
      const s = String(noteNameOrMidi || '').trim().toUpperCase();
      const m = /^([A-G])([#♯B♭]?)(-?\d)$/.exec(s);
      if (!m) return -1;
      let semi = NOTE_BASE_SEMITONE[m[1]];
      if (m[2] === '#' || m[2] === '♯') semi += 1;
      else if (m[2] === 'B' || m[2] === '♭') semi -= 1;
      const oct = parseInt(m[3], 10);
      return (oct + 1) * 12 + semi;
    }
    function midiToFreq(midi) {
      return 440.0 * Math.pow(2.0, (midi - 69) / 12.0);
    }
    function pulsePianoKey3D(noteNameOrMidi, amp) {
      if (!state.pianoKeyStates) return;
      const midi = noteToMidi(noteNameOrMidi);
      if (midi < 21 || midi > 108) return;
      const idx = midi - 21;
      const val = clamp(amp !== undefined ? amp : 1.0, 0.0, 1.0);
      if (val > state.pianoKeyStates[idx]) {
        state.pianoKeyStates[idx] = val;
      }
    }

    let pianoAutoTimers = [];
    let currentPianoConcertMeta = { isFreePlay: false, allowSolveAct5: false, source: 'rotunda_grand', kind: 'grand' };

    const PIANO_AUTO_SOLO_SEQ = [
      // Bar 1: 《夜曲》 Eb minor 6-note motif + rolling left-hand arpeggio
      { t: 0,    rh: 'D#4', lh: ['D#2', 'A#2', 'F#3'], vel: 0.90, dur: 1.9 },
      { t: 320,  rh: 'F#4', lh: ['A#2'],               vel: 0.84, dur: 1.6 },
      { t: 640,  rh: 'A#4', lh: ['F#3', 'A#3'],        vel: 0.92, dur: 1.8 },
      { t: 960,  rh: 'C#5', lh: ['C#3', 'G#3'],        vel: 0.96, dur: 1.9 },
      { t: 1320, rh: 'C5',  lh: ['G#2', 'D#3'],        vel: 0.90, dur: 1.7 },
      { t: 1680, rh: 'A#4', lh: ['F#3'],               vel: 0.86, dur: 1.8 },
      // Bar 2: Expressive Chopin lyrical descent & sigh
      { t: 2120, rh: 'G#4', lh: ['G#2', 'D#3', 'B3'],  vel: 0.88, dur: 1.8 },
      { t: 2440, rh: 'A#4', lh: ['D#3'],               vel: 0.82, dur: 1.5 },
      { t: 2740, rh: 'F#4', lh: ['B2', 'F#3'],         vel: 0.85, dur: 1.7 },
      { t: 3080, rh: 'D#4', lh: ['A#2', 'F#3'],        vel: 0.82, dur: 1.8 },
      { t: 3440, rh: 'C#4', lh: ['C#3', 'G#3'],        vel: 0.78, dur: 1.6 },
      { t: 3760, rh: 'D#4', lh: ['A#2'],               vel: 0.84, dur: 1.6 },
      // Bar 3: Cadential swell & Eb minor resolution
      { t: 4120, rh: 'F#4', lh: ['B2', 'F#3', 'A#3'],  vel: 0.86, dur: 1.8 },
      { t: 4440, rh: 'A#4', lh: ['A#2', 'F#3'],        vel: 0.90, dur: 1.7 },
      { t: 4780, rh: 'G#4', lh: ['G#2', 'D#3'],        vel: 0.84, dur: 1.6 },
      { t: 5100, rh: 'F#4', lh: ['A#2', 'F3'],         vel: 0.80, dur: 1.7 },
      { t: 5460, rh: 'D#4', lh: ['D#2', 'A#2', 'F#3'], vel: 0.92, dur: 2.6 }
    ];

    function syncPianoAutoBtnUI() {
      const btn = document.getElementById('btnPianoAutoPlay');
      if (!btn) return;
      btn.textContent = state.pianoAutoPlaying ? '■ 停止自动独奏' : '♫ 自动独奏《夜曲》主题';
    }

    function cancelPianoAutoPlay() {
      for (let i = 0; i < pianoAutoTimers.length; i++) {
        clearTimeout(pianoAutoTimers[i]);
      }
      pianoAutoTimers.length = 0;
      state.pianoAutoPlaying = false;
      syncPianoAutoBtnUI();
    }

    function triggerPianoKeyUI(noteName, opts) {
      const o = opts || {};
      if (!o.keepAutoPlay && state.pianoAutoPlaying) {
        cancelPianoAutoPlay();
      }
      audio.resumeNow();
      pulsePianoKey3D(noteName, o.amp !== undefined ? o.amp : 1.0);
      if (!questStory) return;
      pianoRuntime.activeNotes[noteName] = performance.now();
      let rx = 340, ry = 195;
      const bHit = pianoRuntime.hitBlack.find(k => k.note === noteName);
      const wHit = pianoRuntime.hitWhite.find(k => k.note === noteName);
      if (bHit) { rx = bHit.cx; ry = bHit.cy; }
      else if (wHit) { rx = (wHit.x0 + wHit.x1) * 0.5; ry = (wHit.y0 + wHit.y1) * 0.5; }
      pianoRuntime.ripples.push({ x: rx, y: ry, t0: performance.now() });

      const res = questStory.playPianoKey(noteName);
      if (res && res.puzzle) {
        currentPuzzleData = res.puzzle;
        renderPianoMotifState(res.puzzle);
        showPuzzleFeedback(res.feedback, !!res.justSolved);
      }
      refreshQuestSnapshot();
      if (res && res.justSolved) {
        state.roseBurst = Math.max(state.roseBurst, 2.2);
        if (!(currentPuzzleData && currentPuzzleData.practiceMode && o.keepAutoPlay)) {
          scheduleModalAutoClose(o.keepAutoPlay ? 1500 : 850);
        }
      }
    }

    function startPianoAutoPlay() {
      cancelPianoAutoPlay();
      if (!questStory) return;
      audio.resumeNow();
      if (activeModal !== 'puzzle' || !currentPuzzleData || currentPuzzleData.type !== 'piano_motif') {
        const qs = questStory.getQuestState();
        const pianoAct = (typeof qs.pianoQuestActIndex === 'number') ? qs.pianoQuestActIndex : 6;
        const isQuest = !qs.completed && (qs.actIndex === pianoAct || qs.actId === 'act_6') && !(qs.activePuzzle && qs.activePuzzle.type === 'piano_motif' && qs.activePuzzle.solved);
        const openRes = questStory.openPianoConcertUI({
          source: 'rotunda',
          kind: 'grand',
          isQuestAttempt: isQuest
        });
        if (openRes && openRes.puzzle) {
          currentPianoConcertMeta = {
            isFreePlay: !!openRes.isFreePlay,
            allowSolveAct5: !!openRes.allowSolveAct5,
            source: openRes.source,
            kind: openRes.kind
          };
          openPuzzleModal(openRes.puzzle);
        }
      }
      if (currentPianoConcertMeta.allowSolveAct5 || (currentPuzzleData && currentPuzzleData.practiceMode)) {
        const rst = questStory.submitPuzzleInput('piano_motif', { reset: true });
        if (rst && rst.puzzle) {
          currentPuzzleData = rst.puzzle;
          renderPianoMotifState(rst.puzzle);
        }
      }
      state.pianoAutoPlaying = true;
      state.roseBurst = Math.max(state.roseBurst, 1.5);
      syncPianoAutoBtnUI();

      for (let i = 0; i < PIANO_AUTO_SOLO_SEQ.length; i++) {
        const step = PIANO_AUTO_SOLO_SEQ[i];
        const tid = setTimeout(() => {
          if (!state.pianoAutoPlaying || activeModal !== 'puzzle') return;
          if (Array.isArray(step.lh)) {
            for (let j = 0; j < step.lh.length; j++) {
              const lNote = step.lh[j];
              pulsePianoKey3D(lNote, 0.78);
              const midi = noteToMidi(lNote);
              if (midi >= 21 && typeof audio.playPianoNote === 'function') {
                audio.playPianoNote(midiToFreq(midi), (step.vel || 0.85) * 0.62, step.dur || 1.6);
              }
            }
          }
          if (step.rh) {
            triggerPianoKeyUI(step.rh, { keepAutoPlay: true, amp: clamp(step.vel || 0.9, 0.6, 1.0) });
          }
        }, step.t);
        pianoAutoTimers.push(tid);
      }
      const endTid = setTimeout(() => {
        state.pianoAutoPlaying = false;
        syncPianoAutoBtnUI();
      }, 6100);
      pianoAutoTimers.push(endTid);
    }

    function openPuzzleModal(puzzle) {
      if (!puzzle || !puzzleModalEl) return;
      clearPendingModalClose();
      if (dialogueModalEl) dialogueModalEl.classList.add('hidden');
      if (journalModalEl) journalModalEl.classList.add('hidden');
      if (questStory) questStory.closeDialogue();
      enterModalState('puzzle');
      currentPuzzleData = puzzle;

      const tEl = document.getElementById('puzzleTitle');
      const sEl = document.getElementById('puzzleSubtitle');
      const hEl = document.getElementById('puzzleHint');
      if (tEl) tEl.textContent = puzzle.title || '机关解谜';
      if (sEl) sEl.textContent = puzzle.subtitle || '';
      if (hEl) hEl.textContent = puzzle.hint || '';
      showPuzzleFeedback('', false);

      ['puzzleTimeCipher', 'puzzleParchmentReader', 'puzzleRoseMechanism', 'puzzlePianoMotif', 'puzzleFinaleView'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.add('hidden');
      });

      if (puzzle.type === 'time_cipher') {
        const view = document.getElementById('puzzleTimeCipher');
        if (view) view.classList.remove('hidden');
        cipherState.hintRevealed = !!puzzle.solved;
        const hintDrawer = document.getElementById('cipherHintDrawer');
        if (hintDrawer) hintDrawer.classList.toggle('hidden', !cipherState.hintRevealed);
        const cur = puzzle.current || { hour: 0, minute: 0, second: 0 };
        updateCipherWatchHands(cur.hour, cur.minute, cur.second, false);
      } else if (puzzle.type === 'parchment_reader') {
        const view = document.getElementById('puzzleParchmentReader');
        if (view) view.classList.remove('hidden');
        parchmentRuntime.thermal = [0, 0, 0];
        parchmentRuntime.smoke = [];
        renderParchmentState(puzzle);
      } else if (puzzle.type === 'rose_mechanism') {
        const view = document.getElementById('puzzleRoseMechanism');
        if (view) view.classList.remove('hidden');
        renderRoseValvesState(puzzle);
      } else if (puzzle.type === 'piano_motif') {
        const view = document.getElementById('puzzlePianoMotif');
        if (view) view.classList.remove('hidden');
        if (puzzle.practiceMode) {
          currentPianoConcertMeta = {
            isFreePlay: true,
            allowSolveAct5: false,
            source: 'journal_practice',
            kind: 'grand',
            practiceMode: true
          };
        } else if (questStory) {
          const qs = questStory.getQuestState();
          const pianoAct = (typeof qs.pianoQuestActIndex === 'number') ? qs.pianoQuestActIndex : 6;
          const allowAct6 = !qs.completed && qs.actIndex === pianoAct && !puzzle.solved;
          if (!currentPianoConcertMeta || currentPianoConcertMeta.source === 'rotunda_grand' || currentPianoConcertMeta.source === 'journal_practice') {
            currentPianoConcertMeta = {
              isFreePlay: !allowAct6,
              allowSolveAct5: allowAct6,
              source: 'rotunda_grand',
              kind: 'grand'
            };
          }
        }
        syncPianoAutoBtnUI();
        renderPianoMotifState(puzzle);
      } else if (puzzle.type === 'finale_ritual') {
        const view = document.getElementById('puzzleFinaleView');
        if (view) view.classList.remove('hidden');
      }

      puzzleModalEl.classList.remove('hidden');
      startPuzzleAnimLoop();
    }

    function updateStoryHudUI() {
      const btnStory = document.getElementById('btnStartStoryMode');
      if (btnStory) {
        if (storyModeActive && storyStage < 3) {
          const actIdxNow = cachedQuestState ? (cachedQuestState.actIndex || 1) : 1;
          btnStory.textContent = state.language === 'en'
            ? (tr('storyBtnActPrefix') + actIdxNow + tr('storyBtnActSuffix'))
            : ('🩸 ' + (ACT_SHORT_LABELS[actIdxNow] || ('夜的第' + actIdxNow + '章')) + (state.language === 'zh-TW' ? ' · 調查中' : ' · 调查中'));
          btnStory.classList.add('story-active');
        } else if (storyModeActive && storyStage >= 3) {
          btnStory.textContent = tr('storyBtnDone');
          btnStory.classList.remove('story-active');
        } else {
          btnStory.textContent = tr('storyBtnIdle');
          btnStory.classList.remove('story-active');
        }
      }
      const btnSummon = document.getElementById('btnSummonKiller');
      if (btnSummon) {
        btnSummon.classList.toggle('hidden', !(storyModeActive && storyStage < 3));
      }
      const btnStealth = document.getElementById('btnStealth');
      if (btnStealth) {
        btnStealth.textContent = state.stealth ? '已熄灯潜伏 (X)' : '熄灯潜行 (X)';
        btnStealth.style.borderColor = state.stealth ? 'rgba(56, 189, 248, 0.90)' : 'rgba(198, 212, 240, 0.16)';
        btnStealth.style.background = state.stealth ? 'rgba(12, 74, 110, 0.56)' : 'rgba(7, 10, 18, 0.74)';
        btnStealth.style.color = state.stealth ? '#bae6fd' : 'rgba(236, 242, 252, 0.92)';
      }
      const ravenBtn = document.querySelector('.mode-btn[data-mode="raven"]');
      if (ravenBtn) {
        const locked = !!(state.currentBuilding || (storyModeActive && killerAI && killerAI.isChasing()));
        ravenBtn.style.opacity = locked ? '0.52' : '1.0';
      }
      const heldEl = document.getElementById('heldItemSlot');
      if (heldEl) heldEl.classList.add('hidden');
      const wiSt = worldInteractions ? worldInteractions.getState() : null;
      const held = wiSt ? wiSt.heldItem : null;
      const medkitCount = (wiSt && typeof wiSt.medkitCount === 'number') ? wiSt.medkitCount : 0;
      const hbEl = document.getElementById('heartbeatBadge');
      const kSt = killerAI ? killerAI.getState() : null;
      const kStateStr = kSt ? String(kSt.state || 'PATROL') : 'PATROL';
      const isKillerHunting = !!(storyModeActive && storyStage < 3 && kSt && (kStateStr === 'STALK' || kStateStr === 'SEARCH' || kStateStr === 'INVESTIGATE' || kStateStr === 'CHASE' || kStateStr === 'CLEAVER_LUNGE' || kStateStr === 'LUNGE' || kStateStr === 'DOOR_BASH'));
      if (hbEl) {
        if (storyModeActive && (isKillerHunting || state.injured)) {
          hbEl.classList.remove('hidden');
          const tag = state.injured
            ? (medkitCount > 0 ? '🩸 负伤 · 按 [C] 或点右下角药包疗伤' : '🩸 负伤 · 进商铺/房间捡急救药包恢复')
            : (
              (kStateStr === 'CHASE' || kStateStr === 'CLEAVER_LUNGE' || kStateStr === 'LUNGE') ? '凶影狂追' : (
                kStateStr === 'DOOR_BASH' ? '凶影破门' : (
                  (kStateStr === 'SEARCH' || kStateStr === 'INVESTIGATE') ? '暗巷嗅探' : '尾随迫近'
                )
              )
            );
          hbEl.textContent = '❤ ' + Math.round((kSt && kSt.heartbeatBpm) || (state.injured ? 136 : 92)) + ' BPM · ' + tag;
        } else {
          hbEl.classList.add('hidden');
        }
      }
      // Round 9: NEVER park #stealthEyePill dead-center — flash ONLY transient <2.4s combat alert!
      const inMenuOrIntro = !!(state.titleMenuActive || (state.openingCutscene && state.openingCutscene.active));
      const eyeEl = document.getElementById('stealthEyePill');
      if (eyeEl) {
        const showTransient = !!(storyModeActive && storyStage < 3 && state.hudVisible && !activeModal && !inMenuOrIntro && !(state.finaleCutscene && state.finaleCutscene.active) && (state.transientAlertTimer || 0) > 0.01 && state.transientAlertText);
        eyeEl.classList.toggle('hidden', !showTransient);
        if (showTransient) {
          eyeEl.classList.remove('eye-exposed', 'eye-hidden', 'eye-alert');
          eyeEl.classList.add(state.transientAlertClass || 'eye-alert');
          eyeEl.textContent = state.transientAlertText;
        }
      }
      const lsHud = (worldInteractions && typeof worldInteractions.getLanternState === 'function') ? worldInteractions.getLanternState() : null;
      const inStoryBot = !!(storyModeActive && storyStage < 3);
      // Round 9/11/13: Persistent bottom-right action row ([Q] Ping + [R] Flare + [X] Lantern) + Story-Mode Dread/Oil HUD
      const actionRow = document.getElementById('bottomRightActionRow');
      const questPingBtn = document.getElementById('btnQuestPing');
      const lanternBadge = document.getElementById('lanternCornerBadge');
      const showLanternBadge = !!(state.hudVisible && !activeModal && !inMenuOrIntro && !(state.finaleCutscene && state.finaleCutscene.active) && !(state.spyglass && state.spyglass.active) && (state.mode === 'firstperson' || state.mode === 'walk') && !state.hiding);
      const showQuestPingBtn = !!(state.hudVisible && !activeModal && !inMenuOrIntro && !(state.finaleCutscene && state.finaleCutscene.active) && !(state.spyglass && state.spyglass.active));
      const pingStNow = (mapNav && typeof mapNav.getPingState === 'function') ? mapNav.getPingState() : null;
      const pingActiveNow = !!(pingStNow && pingStNow.active);
      if (actionRow) {
        actionRow.classList.toggle('hidden', !(showLanternBadge || showQuestPingBtn));
        actionRow.classList.toggle('story-bottom', inStoryBot);
      }
      const basketThrowBtn = document.getElementById('btnBasketThrow');
      const basketThrowIcon = document.getElementById('basketThrowIcon');
      const basketThrowLbl = document.getElementById('basketThrowLabel');
      if (basketThrowBtn) {
        basketThrowBtn.classList.toggle('hidden', !showLanternBadge);
        const hasHeld = !!(held && held.type);
        basketThrowBtn.classList.toggle('has-item', hasHeld);
        if (hasHeld) {
          const shortIcons = {
            bottle: '🍾', bell: '🔔', watch: '⏱', music_box: '🎶',
            umbrella: '☂️', espresso: '☕', stamina_vial: '🧪', candle: '🕯️', book: '📖', clipping: '🗞️'
          };
          const shortNames = {
            bottle: '丢酒瓶', bell: '丢手铃', watch: '丢怀表', music_box: '丢八音盒',
            umbrella: held.active ? '收雨伞' : '撑雨伞',
            espresso: '喝咖啡', stamina_vial: '喝药剂',
            candle: held.active ? '熄蜡烛' : '点蜡烛',
            book: '读手记', clipping: '读剪报'
          };
          if (basketThrowIcon) basketThrowIcon.textContent = shortIcons[held.type] || '🧺';
          if (basketThrowLbl) basketThrowLbl.textContent = shortNames[held.type] || ((held.actionLabel || '使用') + (held.label || '道具'));
        } else {
          if (basketThrowIcon) basketThrowIcon.textContent = '🧺';
          if (basketThrowLbl) basketThrowLbl.textContent = '道具篮';
        }
      }
      const basketMedBtn = document.getElementById('btnBasketMedkit');
      const basketMedLbl = document.getElementById('basketMedkitLabel');
      if (basketMedBtn) {
        const showMed = !!(showLanternBadge && (medkitCount > 0 || state.injured));
        basketMedBtn.classList.toggle('hidden', !showMed);
        basketMedBtn.classList.toggle('has-medkit', medkitCount > 0);
        basketMedBtn.classList.toggle('need-heal', !!(state.injured && medkitCount > 0));
        if (basketMedLbl) {
          basketMedLbl.textContent = medkitCount > 0
            ? ((state.injured ? '疗伤 ×' : '急救药 ×') + medkitCount)
            : '无急救药';
        }
      }
      if (questPingBtn) {
        questPingBtn.classList.toggle('hidden', !showQuestPingBtn);
        questPingBtn.classList.toggle('ping-active', pingActiveNow);
      }
      const mmCardEl = document.getElementById('minimapCard');
      if (mmCardEl) mmCardEl.classList.toggle('minimap-ping-active', pingActiveNow);
      const compassWrap = document.getElementById('compassBarWrap');
      if (compassWrap) {
        const showCompass = !!(state.hudVisible && !activeModal && !inMenuOrIntro && !(state.finaleCutscene && state.finaleCutscene.active) && !(state.spyglass && state.spyglass.active));
        compassWrap.classList.toggle('hidden', !showCompass);
        compassWrap.classList.toggle('freeroam-compass', !inStoryBot);
      }
      if (lanternBadge) {
        lanternBadge.classList.toggle('hidden', !showLanternBadge);
        if (showLanternBadge) {
          lanternBadge.classList.toggle('lantern-lit', !state.stealth);
          lanternBadge.classList.toggle('lantern-dim', !!state.stealth);
          const lIcon = document.getElementById('lanternCornerIcon');
          const lLbl = document.getElementById('lanternCornerLabel');
          if (lIcon) lIcon.textContent = state.stealth ? '🌑' : '🏮';
          if (lLbl) lLbl.textContent = state.stealth ? tr('lanternDim') : tr('lanternLit');
        }
      }
      const riskHud = document.getElementById('lanternRiskHud');
      const flareBtn = document.getElementById('btnLanternFlare');
      const showRisk = !!(showLanternBadge && lsHud && lsHud.active);
      if (riskHud) {
        riskHud.classList.toggle('hidden', !showRisk);
        if (showRisk) {
          riskHud.classList.toggle('story-bottom', inStoryBot);
          const stumbleEl = document.getElementById('stumbleWarnPill');
          if (stumbleEl) stumbleEl.classList.toggle('hidden', !((lsHud.stumbleRisk01 || 0) > 0.5));
          const hintEl = document.getElementById('lanternHintLine');
          if (hintEl) {
            const hTxt = lsHud.hint || '';
            hintEl.classList.toggle('hidden', !hTxt);
            if (hTxt && hintEl.textContent !== hTxt) hintEl.textContent = hTxt;
          }
          const cardEl = document.getElementById('lanternGaugesCard');
          if (cardEl) {
            cardEl.classList.remove('hidden');
            cardEl.classList.toggle('dread-pulse', (lsHud.dreadStage || 0) >= 2);
          }
          const dPct = Math.round(clamp(lsHud.dread || 0, 0, 1) * 100);
          const dFill = document.getElementById('dreadBarFill');
          const dTxt = document.getElementById('dreadPctText');
          if (dFill) {
            dFill.style.width = dPct + '%';
            dFill.style.backgroundColor = (lsHud.dreadStage || 0) >= 3 ? '#e11d48' : ((lsHud.dreadStage || 0) >= 2 ? '#f43f5e' : '#fb7185');
          }
          if (dTxt) dTxt.textContent = dPct + '%';
          const oPct = Math.round(clamp(lsHud.oil !== undefined ? lsHud.oil : 1, 0, 1) * 100);
          const oFill = document.getElementById('oilBarFill');
          const oTxt = document.getElementById('oilPctText');
          if (oFill) {
            oFill.style.width = oPct + '%';
            oFill.style.backgroundColor = lsHud.oilEmpty ? '#ef4444' : (lsHud.oilLow ? '#f97316' : '#f59e0b');
          }
          if (oTxt) oTxt.textContent = oPct + '%';
        }
      }
      if (flareBtn) {
        const showFlare = !!(showLanternBadge && lsHud && (lsHud.active || (lsHud.flare01 || 0) > 0.01));
        flareBtn.classList.toggle('hidden', !showFlare);
        if (showFlare) {
          flareBtn.classList.toggle('story-bottom', inStoryBot);
          const isBurst = lsHud.flareState === 'flaring' || (lsHud.flare01 || 0) > 0.05;
          const isCool = lsHud.flareState === 'guttering' || !lsHud.flareReady;
          flareBtn.classList.toggle('flare-burst', isBurst);
          flareBtn.classList.toggle('flare-cooling', !isBurst && isCool);
          const ringEl = document.getElementById('flareRingIcon');
          if (ringEl) {
            const deg = Math.round(clamp(lsHud.flareRecharge01 !== undefined ? lsHud.flareRecharge01 : 1, 0, 1) * 360);
            ringEl.style.background = 'conic-gradient(' + (isBurst ? '#ffffff' : '#fde047') + ' ' + deg + 'deg, rgba(255,255,255,0.14) 0deg)';
          }
          const lblEl = document.getElementById('flareBtnLabel');
          if (lblEl) {
            lblEl.textContent = isBurst ? '[R] 眩光!' : (isCool ? '[R] 蓄能' : '[R] 强光');
          }
        }
      }
      const staminaEl = document.getElementById('staminaHudPill');
      const showStamina = !!(showLanternBadge && (state.mode === 'firstperson' || state.mode === 'walk'));
      if (staminaEl) {
        staminaEl.classList.toggle('hidden', !showStamina);
        if (showStamina) {
          const curStam = (typeof state.stamina === 'number' && Number.isFinite(state.stamina)) ? clamp(state.stamina, 0.0, 100.0) : 100.0;
          const isExhausted = !!state.staminaExhausted;
          const isLow = isExhausted || curStam < 30.0;
          const isIdleFull = !isExhausted && !state.isSprinting && !state.darkRunning && curStam >= 99.5;
          staminaEl.classList.toggle('is-idle-full', isIdleFull);
          staminaEl.classList.toggle('is-low', isLow && !isExhausted);
          staminaEl.classList.toggle('is-exhausted', isExhausted);

          const stLbl = document.getElementById('staminaLabelText');
          const stVal = document.getElementById('staminaValueText');
          const stFill = document.getElementById('staminaBarFill');
          if (stLbl) stLbl.textContent = tr('staminaLabel');
          const pctInt = Math.round(curStam);
          if (stVal) {
            stVal.textContent = isExhausted ? (tr('staminaExhausted') + ' · ' + pctInt + '%') : (pctInt + '%');
            stVal.style.color = isExhausted ? '#fda4af' : (isLow ? '#fbbf24' : '#fde68a');
          }
          if (stFill) {
            stFill.style.width = curStam.toFixed(1) + '%';
            stFill.style.background = isExhausted
              ? 'linear-gradient(90deg, #be123c 0%, #fb7185 100%)'
              : (isLow
                ? 'linear-gradient(90deg, #ea580c 0%, #fbbf24 100%)'
                : 'linear-gradient(90deg, #d9a441 0%, #fde68a 100%)');
          }

          const hasHint = !!(showRisk && lsHud && lsHud.hint);
          const hasStumble = !!(showRisk && lsHud && (lsHud.stumbleRisk01 || 0) > 0.5);
          const showActionRow = !!(showLanternBadge || showQuestPingBtn);
          const layoutKey = (inStoryBot ? '1' : '0') + '|' + (showRisk ? '1' : '0') + '|' + (hasHint ? '1' : '0') + '|' + (hasStumble ? '1' : '0') + '|' + (showActionRow ? '1' : '0') + '|' + (window.innerHeight || 900);
          if (staminaEl.dataset.layoutKey !== layoutKey) {
            staminaEl.dataset.layoutKey = layoutKey;
            let bottomPx = inStoryBot ? 22 : 86;
            if (showRisk && riskHud) {
              const rH = riskHud.offsetHeight || 68;
              bottomPx = (inStoryBot ? 68 : 132) + rH + 8;
            } else if (showActionRow && actionRow) {
              const aH = actionRow.offsetHeight || 34;
              bottomPx = (inStoryBot ? 22 : 86) + aH + 8;
            }
            staminaEl.style.bottom = bottomPx + 'px';
          }
        }
      }
      const adrEl = document.getElementById('adrenalineVignette');
      if (adrEl) {
        adrEl.style.opacity = String(clamp(state.adrenalinePulse || 0, 0, 0.92).toFixed(3));
      }
      const injEl = document.getElementById('injurySlashOverlay');
      if (injEl) {
        const heartPulse = 0.5 + 0.5 * Math.sin(state.time * 6.0);
        const injOp = state.injured
          ? Math.max(0.24 + 0.30 * Math.pow(heartPulse, 1.5), (state.injuryFlash || 0) * 0.65)
          : ((state.injuryFlash || 0) * 0.65);
        injEl.style.opacity = String(clamp(injOp, 0, 0.72).toFixed(3));
      }
      const binEl = document.getElementById('binPeepOverlay');
      if (binEl) {
        binEl.style.opacity = (state.hiding && state.activeHideKind === 'trash_bin') ? '1' : '0';
      }
      const stEl = document.getElementById('stealthVignette');
      if (stEl) {
        stEl.style.opacity = (state.stealth || (state.hiding && state.activeHideKind !== 'trash_bin')) ? (state.hiding ? '0.72' : '0.48') : '0';
      }
    }

    // Bind Quest, Weather, Dialogue, Journal & Puzzle DOM controls
    const btnToggleQuest = document.getElementById('btnToggleQuest');
    if (btnToggleQuest) btnToggleQuest.addEventListener('click', () => toggleQuestCollapse());

    const btnStartStoryMode = document.getElementById('btnStartStoryMode');
    if (btnStartStoryMode) {
      btnStartStoryMode.addEventListener('click', () => {
        audio.resumeNow();
        startStoryMode({ withIntro: true });
      });
    }

    const btnSummonKiller = document.getElementById('btnSummonKiller');
    if (btnSummonKiller) {
      btnSummonKiller.addEventListener('click', () => {
        summonKillerChase();
      });
    }

    const btnStealth = document.getElementById('btnStealth');
    if (btnStealth) {
      btnStealth.addEventListener('click', () => {
        toggleStealth();
      });
    }

    const heldItemSlot = document.getElementById('heldItemSlot');
    if (heldItemSlot) {
      heldItemSlot.addEventListener('click', () => {
        if (!worldInteractions) return;
        const wiSt = worldInteractions.getState();
        if (!wiSt || !wiSt.heldItem) return;
        const itemType = wiSt.heldItem.type;
        const res = worldInteractions.useOrThrowHeldItem({
          px: state.px, py: state.py, pz: state.pz,
          camYaw: state.yaw, camPitch: state.pitch,
          indoor: !!state.currentBuilding,
          stamina: state.stamina
        });
        if (res) {
          if (typeof res.staminaRestore === 'number') {
            const curStam0 = (typeof state.stamina === 'number' && Number.isFinite(state.stamina)) ? state.stamina : 100.0;
            state.stamina = Math.min(100.0, curStam0 + res.staminaRestore);
            if (state.stamina >= 30.0) state.staminaExhausted = false;
            if (state.injured && (itemType === 'espresso' || itemType === 'stamina_vial')) {
              state.injured = false;
              state.injuryTimer = 0.0;
              state.injuryFlash = 0.0;
              if (killerAI && typeof killerAI.healInjury === 'function') killerAI.healInjury();
            }
          }
          if (res.toast) showToast(res.toast);
          updateStoryHudUI();
        }
      });
    }

    const btnOpenJournal = document.getElementById('btnOpenJournal');
    if (btnOpenJournal) btnOpenJournal.addEventListener('click', openJournalModal);

    const btnToggleBreadcrumb = document.getElementById('btnToggleBreadcrumb');
    if (btnToggleBreadcrumb) {
      btnToggleBreadcrumb.addEventListener('click', () => {
        breadcrumbEnabled = !breadcrumbEnabled;
        refreshQuestSnapshot();
        if (breadcrumbEnabled) {
          state.roseBurst = Math.max(state.roseBurst, 0.9);
          showToast('已开启月光花瓣指引 · 雷达金环脉冲已激活');
        } else {
          showToast('已隐藏指引脉冲');
        }
      });
    }

    document.querySelectorAll('.rscale-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        setRenderScale(btn.dataset.rscale, true);
      });
    });
    setRenderScale(currentRenderScale, false);

    document.querySelectorAll('.weather-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!weatherDirector) return;
        const wId = btn.dataset.weather;
        clearStaleLightningToast(wId);
        weatherDirector.setWeather(wId, { source: 'manual', lock: true });
        syncWeatherDrawerUI();
        const ws = weatherDirector.getState();
        showToast('诺克维亚天象已切换：' + ws.label);
      });
    });

    function setTimeOfDayUI(todId, announce) {
      if (!weatherDirector || typeof weatherDirector.setTimeOfDay !== 'function') return false;
      const ok = weatherDirector.setTimeOfDay(todId);
      syncWeatherDrawerUI();
      if (ok && announce) {
        const labels = { day: '白天 · 秋日晴光', dusk: '黄昏 · 雾城暮色', night: '夜晚 · 十一月深宵' };
        showToast('诺克维亚天时已切换：' + (labels[todId] || todId));
      }
      return ok;
    }
    document.querySelectorAll('.tod-btn, .tod-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        setTimeOfDayUI(btn.dataset.tod, true);
      });
    });
    syncWeatherDrawerUI();

    const btnTestLightning = document.getElementById('btnTestLightning');
    if (btnTestLightning) {
      btnTestLightning.addEventListener('click', () => {
        audio.resumeNow();
        if (weatherDirector) {
          weatherDirector.triggerLightningStrike();
          showToast('尖塔闪电划破夜空 · 空间雷鸣随即抵达', true);
        }
      });
    }

    const btnCloseDialogue = document.getElementById('btnCloseDialogue');
    if (btnCloseDialogue) btnCloseDialogue.addEventListener('click', () => closeAllModals(true));

    const btnCloseJournal = document.getElementById('btnCloseJournal');
    if (btnCloseJournal) btnCloseJournal.addEventListener('click', () => closeAllModals(false));

    function openPracticePuzzleById(puzzleId) {
      if (!questStory || typeof questStory.openPracticePuzzle !== 'function') {
        return { ok: false, error: 'openPracticePuzzle unavailable' };
      }
      closeAllModals(activeModal === 'puzzle');
      const res = questStory.openPracticePuzzle(puzzleId);
      refreshQuestSnapshot();
      if (res && res.ok && res.puzzle) {
        if (puzzleId === 'piano_motif') {
          currentPianoConcertMeta = {
            isFreePlay: true,
            allowSolveAct5: false,
            source: 'journal_practice',
            kind: 'grand',
            practiceMode: true
          };
        }
        openPuzzleModal(res.puzzle);
      } else if (res && res.error) {
        showToast(res.error);
      }
      return res;
    }

    const btnJournalReplayFinale = document.getElementById('btnJournalReplayFinale');
    if (btnJournalReplayFinale) {
      btnJournalReplayFinale.addEventListener('click', () => {
        closeAllModals(false);
        audio.resumeNow();
        startFinaleCutscene();
      });
    }

    document.querySelectorAll('[data-practice-puzzle]').forEach(btn => {
      btn.addEventListener('click', () => {
        const pId = btn.dataset.practicePuzzle;
        openPracticePuzzleById(pId);
      });
    });

    const btnJournalResetStory = document.getElementById('btnJournalResetStory');
    const journalResetConfirmBox = document.getElementById('journalResetConfirmBox');
    const btnJournalResetCancel = document.getElementById('btnJournalResetCancel');
    const btnJournalResetConfirm = document.getElementById('btnJournalResetConfirm');
    if (btnJournalResetStory && journalResetConfirmBox) {
      btnJournalResetStory.addEventListener('click', () => {
        journalResetConfirmBox.classList.toggle('hidden');
      });
    }
    if (btnJournalResetCancel && journalResetConfirmBox) {
      btnJournalResetCancel.addEventListener('click', () => {
        journalResetConfirmBox.classList.add('hidden');
      });
    }
    if (btnJournalResetConfirm) {
      btnJournalResetConfirm.addEventListener('click', () => {
        if (!questStory) return;
        if (storyModeActive) {
          startStoryMode({ withIntro: true });
          showToast('已重置《夜的七章》调查剧情 · 回到夜的第一章');
        } else {
          questStory.resetQuest();
          closeAllModals(false);
          refreshQuestSnapshot();
          syncWeatherDrawerUI();
          showToast('已重置《夜的七章》主线剧情');
        }
      });
    }

    const btnClosePuzzle = document.getElementById('btnClosePuzzle');
    if (btnClosePuzzle) btnClosePuzzle.addEventListener('click', () => closeAllModals(true));

    // Watchmaker Time-Cipher controls (High-DPI draggable pocket-watch hands + +/- steppers + [提示])
    function readCipherInputs() {
      const h = parseInt((document.getElementById('cipherHour') || {}).value || '0', 10) || 0;
      const m = parseInt((document.getElementById('cipherMinute') || {}).value || '0', 10) || 0;
      const s = parseInt((document.getElementById('cipherSecond') || {}).value || '0', 10) || 0;
      return { hour: h, minute: m, second: s };
    }
    ['cipherHour', 'cipherMinute', 'cipherSecond'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', () => {
        const v = readCipherInputs();
        updateCipherWatchHands(v.hour, v.minute, v.second, true);
      });
    });
    document.querySelectorAll('.cipher-step').forEach(btn => {
      btn.addEventListener('click', () => {
        const dial = btn.dataset.dial;
        const delta = parseInt(btn.dataset.delta || '0', 10);
        const cur = readCipherInputs();
        if (dial === 'hour') cur.hour = (cur.hour + delta + 24) % 24;
        if (dial === 'minute') cur.minute = (cur.minute + delta + 60) % 60;
        if (dial === 'second') cur.second = (cur.second + delta + 60) % 60;
        updateCipherWatchHands(cur.hour, cur.minute, cur.second, true);
      });
    });

    const btnCipherHint = document.getElementById('btnCipherHint');
    if (btnCipherHint) {
      btnCipherHint.addEventListener('click', () => {
        cipherState.hintRevealed = !cipherState.hintRevealed;
        const drawerEl = document.getElementById('cipherHintDrawer');
        if (drawerEl) drawerEl.classList.toggle('hidden', !cipherState.hintRevealed);
      });
    }

    const cipherWatchCanvas = document.getElementById('cipherWatchCanvas');
    if (cipherWatchCanvas) {
      const getDialCoords = (e) => {
        const rect = cipherWatchCanvas.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 420;
        const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 300;
        const dx = x - 210, dy = y - 160;
        let ang = Math.atan2(dx, -dy);
        if (ang < 0) ang += Math.PI * 2;
        return { dist: Math.hypot(dx, dy), ang };
      };
      const applyHandAngle = (hand, ang) => {
        const norm = ang / (Math.PI * 2);
        const cur = readCipherInputs();
        if (hand === 'hour') {
          const h12 = Math.round(norm * 12) % 12;
          cur.hour = (cur.hour >= 12 && h12 < 12) ? h12 : h12;
        } else if (hand === 'minute') {
          cur.minute = Math.round(norm * 60) % 60;
        } else if (hand === 'second') {
          cur.second = Math.round(norm * 60) % 60;
        }
        updateCipherWatchHands(cur.hour, cur.minute, cur.second, true);
      };
      cipherWatchCanvas.addEventListener('pointerdown', e => {
        if (activeModal !== 'puzzle') return;
        audio.resumeNow();
        const { dist, ang } = getDialCoords(e);
        if (dist > 135) return;
        const hAng = (((cipherState.hour % 12) + cipherState.minute / 60) / 12) * Math.PI * 2;
        const mAng = ((cipherState.minute + cipherState.second / 60) / 60) * Math.PI * 2;
        const sAng = (cipherState.second / 60) * Math.PI * 2;
        const angDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
        const dH = angDiff(ang, hAng);
        const dM = angDiff(ang, mAng);
        const dS = angDiff(ang, sAng);
        if (dist < 56 && dH < 0.55) cipherState.draggingHand = 'hour';
        else if (dist > 84 && dS < 0.45) cipherState.draggingHand = 'second';
        else if (dM <= dH && dM <= dS) cipherState.draggingHand = 'minute';
        else if (dS <= dH && dS <= dM) cipherState.draggingHand = 'second';
        else cipherState.draggingHand = 'hour';
        try { cipherWatchCanvas.setPointerCapture(e.pointerId); } catch (_) {}
        applyHandAngle(cipherState.draggingHand, ang);
      });
      cipherWatchCanvas.addEventListener('pointermove', e => {
        if (!cipherState.draggingHand || activeModal !== 'puzzle') return;
        const { ang } = getDialCoords(e);
        applyHandAngle(cipherState.draggingHand, ang);
      });
      const stopWatchDrag = () => { cipherState.draggingHand = null; };
      cipherWatchCanvas.addEventListener('pointerup', stopWatchDrag);
      cipherWatchCanvas.addEventListener('pointercancel', stopWatchDrag);
    }

    const btnCipherConfirm = document.getElementById('btnCipherConfirm');
    if (btnCipherConfirm) {
      btnCipherConfirm.addEventListener('click', () => {
        if (!questStory) return;
        const cur = readCipherInputs();
        const res = questStory.submitPuzzleInput('time_cipher', cur);
        showPuzzleFeedback(res && res.feedback, !!(res && res.solved));
        refreshQuestSnapshot();
        if (res && res.solved) {
          audio.playTramBell(state.lastCamPos);
          scheduleModalAutoClose(750);
        }
      });
    }

    // Candlelight Parchment Canvas controls (cursor flame + thermal dwell + click instant warm)
    const parchmentCanvas = document.getElementById('parchmentCanvas');
    if (parchmentCanvas) {
      parchmentCanvas.addEventListener('pointermove', e => {
        if (activeModal !== 'puzzle') return;
        const rect = parchmentCanvas.getBoundingClientRect();
        parchmentRuntime.cursorX = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
        parchmentRuntime.cursorY = clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
        parchmentRuntime.hovering = true;
      });
      parchmentCanvas.addEventListener('pointerdown', e => {
        if (activeModal !== 'puzzle' || !questStory) return;
        const rect = parchmentCanvas.getBoundingClientRect();
        const nx = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
        const ny = clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
        parchmentRuntime.cursorX = nx;
        parchmentRuntime.cursorY = ny;
        const res = questStory.submitPuzzleInput('parchment_reader', { x: nx, y: ny });
        if (res && res.puzzle) {
          currentPuzzleData = res.puzzle;
          renderParchmentState(res.puzzle);
        }
        if (res && res.solved) {
          showPuzzleFeedback(res.feedback, true);
          refreshQuestSnapshot();
          scheduleModalAutoClose(850);
        }
      });
    }

    // Conservatory White-Rose Lunar Prism Astrolabe Canvas click hit-testing
    const roseAstrolabeCanvas = document.getElementById('roseAstrolabeCanvas');
    if (roseAstrolabeCanvas) {
      roseAstrolabeCanvas.addEventListener('pointerdown', e => {
        if (activeModal !== 'puzzle' || !questStory) return;
        audio.resumeNow();
        const rect = roseAstrolabeCanvas.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 460;
        const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 340;
        const r = Math.hypot(x - 230, y - 170);
        let valve = null;
        if (r <= 52) valve = 'white_rose';
        else if (r <= 83) valve = 'snow';
        else if (r <= 116) valve = 'frost';
        else if (r <= 152) valve = 'autumn';
        if (!valve) return;
        const res = questStory.submitPuzzleInput('rose_mechanism', { valve });
        if (res && res.puzzle) {
          currentPuzzleData = res.puzzle;
          renderRoseValvesState(res.puzzle);
        }
        showPuzzleFeedback(res && res.feedback, !!(res && res.solved));
        refreshQuestSnapshot();
        if (res && res.solved) {
          scheduleModalAutoClose(750);
        }
      });
    }

    // Conservatory Rose Mechanism Reset
    const btnRoseReset = document.getElementById('btnRoseReset');
    if (btnRoseReset) {
      btnRoseReset.addEventListener('click', () => {
        if (!questStory) return;
        const res = questStory.submitPuzzleInput('rose_mechanism', { reset: true });
        if (res && res.puzzle) {
          currentPuzzleData = res.puzzle;
          renderRoseValvesState(res.puzzle);
        }
        showPuzzleFeedback(res && res.feedback, false);
      });
    }

    // Chopin Piano Motif Canvas pointer hit-testing + Guide & Reset
    const pianoMotifCanvas = document.getElementById('pianoMotifCanvas');
    if (pianoMotifCanvas) {
      pianoMotifCanvas.addEventListener('pointerdown', e => {
        if (activeModal !== 'puzzle') return;
        const rect = pianoMotifCanvas.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 680;
        const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 280;
        for (let i = 0; i < pianoRuntime.hitBlack.length; i++) {
          const k = pianoRuntime.hitBlack[i];
          if (x >= k.x0 && x <= k.x1 && y >= k.y0 && y <= k.y1) {
            triggerPianoKeyUI(k.note);
            return;
          }
        }
        for (let i = 0; i < pianoRuntime.hitWhite.length; i++) {
          const k = pianoRuntime.hitWhite[i];
          if (x >= k.x0 && x <= k.x1 && y >= k.y0 && y <= k.y1) {
            triggerPianoKeyUI(k.note);
            return;
          }
        }
      });
    }

    const btnPianoGuide = document.getElementById('btnPianoGuide');
    if (btnPianoGuide) {
      btnPianoGuide.addEventListener('click', () => {
        if (!questStory) return;
        const qs = questStory.getQuestState();
        const curGuide = qs.activePuzzle ? !!qs.activePuzzle.guideEnabled : true;
        const res = questStory.submitPuzzleInput('piano_motif', { guideEnabled: !curGuide });
        if (res && res.puzzle) {
          currentPuzzleData = res.puzzle;
          renderPianoMotifState(res.puzzle);
        }
      });
    }
    const btnPianoAutoPlay = document.getElementById('btnPianoAutoPlay');
    if (btnPianoAutoPlay) {
      btnPianoAutoPlay.addEventListener('click', () => {
        if (state.pianoAutoPlaying) cancelPianoAutoPlay();
        else startPianoAutoPlay();
      });
    }
    const btnPianoReset = document.getElementById('btnPianoReset');
    if (btnPianoReset) {
      btnPianoReset.addEventListener('click', () => {
        cancelPianoAutoPlay();
        if (!questStory) return;
        const res = questStory.submitPuzzleInput('piano_motif', { reset: true });
        if (res && res.puzzle) {
          currentPuzzleData = res.puzzle;
          renderPianoMotifState(res.puzzle);
        }
        showPuzzleFeedback(res && res.feedback, false);
      });
    }

    // Hilltop Finale Confirm
    const btnFinaleConfirm = document.getElementById('btnFinaleConfirm');
    if (btnFinaleConfirm) {
      btnFinaleConfirm.addEventListener('click', () => {
        if (!questStory || activeModal !== 'puzzle' || !currentPuzzleData || currentPuzzleData.type !== 'finale_ritual') return;
        audio.resumeNow();
        closeAllModals(false);
        questStory.submitPuzzleInput('finale_ritual', {});
        refreshQuestSnapshot();
        syncWeatherDrawerUI();
      });
    }

    function ringBelfryBell() {
      const bSpec = N.BELFRY_SPEC || { cx: -28.0, cz: -60.0, floorY: 39.34 };
      state.bellRingEnergy = 1.0;
      state.bellRingPhase = 0.0;
      state.roseBurst = Math.max(state.roseBurst, 1.4);
      audio.resumeNow();
      audio.playCathedralBell([bSpec.cx, (bSpec.floorY || 39.34) + 3.6, bSpec.cz]);
      let startled = 0;
      for (let i = 0; i < ravens.length; i++) {
        const rv = ravens[i];
        if (rv.kind === 'perched' && !rv.flying && Math.hypot(rv.x - bSpec.cx, rv.z - bSpec.cz) <= 55.0) {
          rv.flying = true;
          rv.flyT = 0;
          startled++;
        }
      }
      audio.playRavenScatter([bSpec.cx, (bSpec.floorY || 39.34) + 3.6, bSpec.cz]);
      showToast(startled > 0
        ? ('十一月午夜大钟鸣响 · 金色余韵惊起 ' + startled + ' 只夜鸦掠过诺克维亚')
        : '十一月午夜大钟鸣响 · 金色回响荡漾诺克维亚夜空');
      return { ok: true, startled, bellRingEnergy: state.bellRingEnergy };
    }

    function enterSpyglass() {
      state.spyglass.active = true;
      state.spyglass.fov = 20.0;
      state.spyglass.yaw = state.yaw;
      state.spyglass.pitch = clamp(state.pitch, -0.42, 0.28);
      if (Math.abs(state.spyglass.pitch) > 0.25) state.spyglass.pitch = -0.04;
      state.hidePlayer = true;
      pendingHistoryReset = true;
      showToast('黄铜望远镜已开启 · W/S 或滚轮缩放 · 拖拽/AD 环视诺克维亚 · [E]/Esc 退出');
      return { ok: true, spyglass: Object.assign({}, state.spyglass) };
    }

    function exitSpyglass() {
      if (!state.spyglass.active) return { ok: false };
      state.spyglass.active = false;
      state.hidePlayer = false;
      dragging = false;
      clearActiveKeys();
      state._prevYaw = state.yaw;
      state.dYaw = 0.0;
      lastMs = performance.now();
      pendingHistoryReset = true;
      showToast('已收起黄铜望远镜');
      return { ok: true, spyglass: Object.assign({}, state.spyglass) };
    }

    function petBlackCat(cat) {
      if (!cat) return { ok: false };
      state.catsPetted.add(cat.id);
      audio.resumeNow();
      audio.playCatPurrMeow([cat.x, (cat.y || 0) + 0.35, cat.z]);
      state.roseBurst = Math.max(state.roseBurst, 0.45);
      const total = Array.isArray(staticWorld.blackCats) ? staticWorld.blackCats.length : 4;
      showToast('轻抚屋檐下的黑猫 · 解锁诺克维亚夜色伙伴 (' + state.catsPetted.size + '/' + total + ')');
      return { ok: true, id: cat.id, name: cat.name, count: state.catsPetted.size, total };
    }

    function computeFinaleCutsceneCamera(sec) {
      const t = clamp(Number(sec) || 0, 0.0, 10.0);
      const ease = (u) => {
        const c = clamp(u, 0.0, 1.0);
        return c * c * (3.0 - 2.0 * c);
      };
      const ax = cemeteryPos[0], sumY = cemeteryPos[1], az = cemeteryPos[2];
      const angelYaw = -2.35;
      const ac = Math.cos(angelYaw), as = Math.sin(angelYaw);
      const PA = (lx, ly, lz) => [ax + lx * ac - lz * as, sumY + ly, az + lx * as + lz * ac];

      if (t < 3.3) {
        const s = ease(t / 3.3);
        const cam = PA(lerp(0.62, 1.05, s), lerp(1.38, 1.54, s), lerp(-3.65, -3.30, s));
        const look = PA(lerp(-0.12, 0.0, s), lerp(1.26, 1.38, s), lerp(-1.54, -1.50, s));
        return { shotIdx: 0, camX: cam[0], camY: cam[1], camZ: cam[2], lookX: look[0], lookY: look[1], lookZ: look[2], fovDeg: lerp(46, 44, s) };
      }
      if (t < 6.6) {
        const s = ease((t - 3.3) / 3.3);
        const cam = PA(lerp(1.65, -0.85, s), lerp(2.55, 5.95, s), lerp(-5.20, -6.10, s));
        const look = PA(0.0, lerp(3.20, 5.15, s), lerp(-0.35, 0.0, s));
        return { shotIdx: 1, camX: cam[0], camY: cam[1], camZ: cam[2], lookX: look[0], lookY: look[1], lookZ: look[2], fovDeg: lerp(48, 52, s) };
      }
      const s = ease((t - 6.6) / 3.4);
      const camX = lerp(ax - 6.5, ax - 17.5, s);
      const camY = lerp(sumY + 7.2, sumY + 12.2, s);
      const camZ = lerp(az + 6.5, az + 17.5, s);
      const lookX = lerp(ax - 35.0, 12.0, s);
      const lookY = lerp(sumY + 1.5, 6.5, s);
      const lookZ = lerp(az + 28.0, -24.0, s);
      return { shotIdx: 2, camX, camY, camZ, lookX, lookY, lookZ, fovDeg: lerp(54, 60, s) };
    }

    function ensureFinaleSanctuaryEffects() {
      if (!litShrines.has('cemetery_finale')) {
        litShrines.add('cemetery_finale');
        shrineLights.push({
          x: cemeteryPos[0], y: cemeteryPos[1] + 4.2, z: cemeteryPos[2],
          r: 2.2, g: 1.9, b: 1.35, radius: 42.0
        });
        dynamicCones.push({
          x: cemeteryPos[0], y: cemeteryPos[1] + 16.0, z: cemeteryPos[2],
          r: 1.15, g: 1.05, b: 0.92, height: 16.5, radius: 7.2
        });
      }
    }

    function startFinaleCutscene() {
      closeAllModals(false);
      releasePointerLockSafe();
      if (state.spyglass && state.spyglass.active) state.spyglass.active = false;
      clearActiveKeys();
      state.qaCameraOverride = null;
      ensureFinaleSanctuaryEffects();
      state.finaleCutscene.active = true;
      state.finaleCutscene.time = 0.0;
      state.finaleCutscene.lastShot = 0;
      state.finaleCutscene.preMode = (state.mode === 'walk' || state.mode === 'firstperson') ? state.mode : 'walk';
      if (questStory && typeof questStory.setCutsceneActive === 'function') {
        questStory.setCutsceneActive(true, { preMode: state.finaleCutscene.preMode });
      }
      state.currentBuilding = null;
      state.indoorBlend = 0.0;
      state.roseBurst = Math.max(state.roseBurst, 2.2);
      const shot0 = computeFinaleCutsceneCamera(0.0);
      state.lastCamPos[0] = shot0.camX; state.lastCamPos[1] = shot0.camY; state.lastCamPos[2] = shot0.camZ;
      state.lastLookAt[0] = shot0.lookX; state.lastLookAt[1] = shot0.lookY; state.lastLookAt[2] = shot0.lookZ;
      state._frameCamPos[0] = shot0.camX;
      state._frameCamPos[1] = shot0.camY;
      state._frameCamPos[2] = shot0.camZ;
      state._frameLookAt[0] = shot0.lookX;
      state._frameLookAt[1] = shot0.lookY;
      state._frameLookAt[2] = shot0.lookZ;
      state._frameFovDeg = shot0.fovDeg;
      pendingHistoryReset = true;
      showToast('幽冥天使碑终章演出 · 按 Space / Esc 跳过');
      return state.finaleCutscene;
    }

    function skipFinaleCutscene(silent) {
      if (!state.finaleCutscene || !state.finaleCutscene.active) return false;
      clearActiveKeys();
      const restoreMode = (state.finaleCutscene.preMode === 'firstperson') ? 'firstperson' : 'walk';
      state.finaleCutscene.active = false;
      state.finaleCutscene.time = 0.0;
      state.finaleCutscene.lastShot = -1;
      state.hidePlayer = false;
      if (questStory && typeof questStory.setCutsceneActive === 'function') {
        inSkipFinale = true;
        questStory.setCutsceneActive(false, { restoreMode, forceHilltopSafe: true });
        inSkipFinale = false;
      }
      const ax = cemeteryPos[0], az = cemeteryPos[2];
      // Guarantee clean standing spot facing the Angel monument clear of pedestal (>=3.50m) & keeper NPC (>=0.82m)!
      const dAngel = Math.hypot(state.px - ax, state.pz - az);
      if (dAngel < 3.50 || state.py < 18.0) {
        const safePose = (questStory && typeof questStory.getFinaleSafePose === 'function')
          ? questStory.getFinaleSafePose()
          : null;
        if (safePose && Number.isFinite(safePose.x) && Number.isFinite(safePose.z)) {
          state.px = safePose.x;
          state.pz = safePose.z;
          state.py = getGroundHeight(state.px, state.pz, Number.isFinite(safePose.y) ? (safePose.y + 0.5) : (cemeteryPos[1] + 0.5));
          state.yaw = Number.isFinite(safePose.yaw) ? safePose.yaw : yawTowards(state.px, state.pz, ax, az);
        } else {
          state.px = ax - 2.60;
          state.pz = az + 2.56;
          state.py = getGroundHeight(state.px, state.pz, cemeteryPos[1] + 0.5);
          state.yaw = yawTowards(state.px, state.pz, ax, az);
        }
        state._prevYaw = state.yaw;
      }
      if (weatherDirector && typeof weatherDirector.setWeather === 'function') {
        weatherDirector.setWeather('moonlit_petals', { source: 'story', unlock: true, immediate: true });
      }
      syncWeatherDrawerUI();
      // Atomically restore preMode (including firstperson!) via setMode so HUD, reticle, FOV & FP state stay 100% synced
      setMode(restoreMode);
      enforceWorldAndNpcSafePose();
      pendingHistoryReset = true;
      const cam = (state.mode === 'firstperson') ? computeFirstPersonCamera(1.0) : computeWalkCamera(1.0);
      state.lastCamPos[0] = cam.camX; state.lastCamPos[1] = cam.camY; state.lastCamPos[2] = cam.camZ;
      state.lastLookAt[0] = cam.lookX; state.lastLookAt[1] = cam.lookY; state.lastLookAt[2] = cam.lookZ;
      state._frameCamPos[0] = cam.camX;
      state._frameCamPos[1] = cam.camY;
      state._frameCamPos[2] = cam.camZ;
      state._frameLookAt[0] = cam.lookX;
      state._frameLookAt[1] = cam.lookY;
      state._frameLookAt[2] = cam.lookZ;
      state._frameFovDeg = cam.fovDeg;
      const wdP = weatherDirector ? weatherDirector.getState().params : null;
      updateCharacterController(0.016, wdP, computeIsFirstPerson(state));
      syncAudioEnvironment(0.016, true, wdP);
      updateRegionBanner();
      refreshQuestSnapshot();
      if (!silent) showToast('乌云散尽 · 已进入《十一月夜曲》月夜自由漫游');
      return true;
    }

    // [E] Priority Resolver:
    // Priority: Mode Exits (Gondola/Spyglass) > StandUp/ExitHide > Active-Chase Hiding Spot > Door (<= 3.25m) > Belfry Portals > Named NPC / Quest Anchor (<= 3.1m) > Hiding Spot > World Item > Seat > Pianos > Bell / Spyglass > Gondola Dock > Black Cats > Landmark
    function resolveContextInteractable() {
      if (state.pianoSoloTimer > 0 || (state.finaleCutscene && state.finaleCutscene.active) || state.killerCapturedTimer > 0) return null;
      if (state.mode === 'gondola') {
        return { kind: 'gondola_disembark', dist: 0 };
      }
      if (state.spyglass && state.spyglass.active) {
        return { kind: 'spyglass_exit', dist: 0 };
      }
      if (state.mode === 'raven') {
        return { kind: 'raven_cry', dist: 0 };
      }
      if (state.hiding) {
        return { kind: 'exit_hide', dist: 0 };
      }
      if (state.seated) {
        return { kind: 'stand_up', dist: 0 };
      }

      const chasing = !!(storyModeActive && killerAI && killerAI.isChasing());
      if (chasing && worldInteractions) {
        const hideNear = worldInteractions.getNearestHidingSpot(state.px, state.py, state.pz, 2.8);
        if (hideNear) {
          return { kind: 'hiding_spot', spot: hideNear, dist: hideNear.dist };
        }
      }

      const { door, dist: doorDist } = findNearestDoor();
      if (door && doorDist <= 3.25) {
        return { kind: 'door', door: door, dist: doorDist };
      }

      const bPortal = interiors && interiors.belfryPortal;
      if (bPortal && state.py < 15.0 && (!state.currentBuilding || state.currentBuilding.id === 'campanile')) {
        const bpDist = Math.hypot(state.px - bPortal.x, state.pz - bPortal.z);
        if (bpDist <= 2.4 && Math.abs(state.py - bPortal.y) <= 2.5) {
          return { kind: 'belfry_portal', portal: bPortal, dist: bpDist };
        }
      }
      const bRetPortal = interiors && interiors.belfryReturnPortal;
      if (bRetPortal && state.py > 25.0) {
        const brDist = Math.hypot(state.px - bRetPortal.x, state.pz - bRetPortal.z);
        if (brDist <= 2.8 && Math.abs(state.py - bRetPortal.y) <= 2.5) {
          return { kind: 'belfry_return_portal', portal: bRetPortal, dist: brDist };
        }
      }

      const npcNear = npcManager ? npcManager.getNearestInteractable(state.px, state.py, state.pz, 3.1) : null;
      const anchorNear = questStory ? questStory.getNearestInteractable(state.px, state.py, state.pz, 3.8) : null;
      if (npcNear && anchorNear) {
        if (anchorNear.dist <= npcNear.dist) {
          return { kind: 'quest_anchor', anchor: anchorNear, dist: anchorNear.dist };
        }
        return { kind: 'npc', npc: npcNear, dist: npcNear.dist };
      }
      if (npcNear) return { kind: 'npc', npc: npcNear, dist: npcNear.dist };
      if (anchorNear) return { kind: 'quest_anchor', anchor: anchorNear, dist: anchorNear.dist };

      if (!chasing && worldInteractions) {
        const hideNear = worldInteractions.getNearestHidingSpot(state.px, state.py, state.pz, 2.4);
        if (hideNear) {
          return { kind: 'hiding_spot', spot: hideNear, dist: hideNear.dist };
        }
      }

      if (worldInteractions) {
        const itemNear = worldInteractions.getNearestItem(state.px, state.py, state.pz, 2.3);
        if (itemNear) {
          return { kind: 'world_item', item: itemNear, dist: itemNear.dist };
        }
        const seatNear = worldInteractions.getNearestSeat(state.px, state.py, state.pz, 2.2);
        if (seatNear) {
          return { kind: 'seat', seat: seatNear, dist: seatNear.dist };
        }
      }

      // Anytime Rotunda Grand Piano (dynamic center)
      if (!state.currentBuilding) {
        const dRot = Math.hypot(state.px - pianoCenter[0], state.pz - pianoCenter[2]);
        if (dRot <= 3.8 && Math.abs(state.py - pianoCenter[1]) <= 2.5) {
          return { kind: 'rotunda_piano', dist: dRot };
        }
      }

      // Anytime Interior Pianos (Cafe Upright & Music Salon Grand) - never hijacking nearer NPCs like Julian!
      if (state.currentBuilding && interiors && Array.isArray(interiors.pianoSpots)) {
        let bestSpot = null;
        let bestSpotDist = 2.4;
        for (let i = 0; i < interiors.pianoSpots.length; i++) {
          const sp = interiors.pianoSpots[i];
          if (!sp || sp.buildingId !== state.currentBuilding.id) continue;
          const d = Math.hypot(state.px - sp.x, state.pz - sp.z);
          if (d <= bestSpotDist && Math.abs(state.py - sp.y) <= 2.4) {
            if (!npcNear || d < npcNear.dist - 0.6) {
              bestSpotDist = d;
              bestSpot = sp;
            }
          }
        }
        if (bestSpot) {
          return { kind: 'interior_piano', spot: bestSpot, dist: bestSpotDist };
        }
      }

      // Campanile Belfry Overlook Instruments: Great Bell & Brass Spyglass
      if (state.py > 36.0) {
        const bSpec = N.BELFRY_SPEC || { cx: -28.0, cz: -60.0, floorY: 39.34 };
        const retDist = bRetPortal ? Math.hypot(state.px - bRetPortal.x, state.pz - bRetPortal.z) : 99.0;
        const dBell = retDist > 1.4 ? Math.hypot(state.px - bSpec.cx, state.pz - bSpec.cz) : 99.0;
        const spyObj = staticWorld.belfrySpyglass || N.BELFRY_SPYGLASS || {
          x: (bSpec.cx !== undefined ? bSpec.cx : -28.0) + 0.45,
          y: bSpec.floorY || 39.34,
          z: (bSpec.cz !== undefined ? bSpec.cz : -60.0) + 3.25
        };
        const dSpy = Math.hypot(state.px - spyObj.x, state.pz - spyObj.z);
        const bellHit = dBell <= 2.7;
        const spyHit = dSpy <= 2.3;
        if (bellHit && spyHit) {
          return dSpy < dBell
            ? { kind: 'belfry_spyglass', spyglass: spyObj, dist: dSpy }
            : { kind: 'belfry_bell', dist: dBell };
        }
        if (spyHit) return { kind: 'belfry_spyglass', spyglass: spyObj, dist: dSpy };
        if (bellHit) return { kind: 'belfry_bell', dist: dBell };
      }

      const dock = N.GONDOLA_DOCK;
      if (dock && !state.currentBuilding) {
        const dQuay = Math.hypot(state.px - dock.quayX, state.pz - dock.quayZ);
        const dBoat = Math.hypot(state.px - dock.x, state.pz - dock.z);
        const dDock = Math.min(dQuay, dBoat);
        if (dDock <= 4.2 && Math.abs(state.py - (dock.quayY || 0.18)) <= 2.2) {
          return { kind: 'gondola_dock', dock: dock, dist: dDock };
        }
      }

      // Lowest interactive priority: Sheltered Black Cats
      const cats = staticWorld.blackCats || N.BLACK_CATS;
      if (Array.isArray(cats) && !state.currentBuilding) {
        let bestCat = null;
        let bestCatD = 2.2;
        for (let i = 0; i < cats.length; i++) {
          const cat = cats[i];
          if (Math.abs(state.py - cat.y) > 2.2) continue;
          const d = Math.hypot(state.px - cat.x, state.pz - cat.z);
          if (d <= bestCatD) {
            bestCatD = d;
            bestCat = cat;
          }
        }
        if (bestCat) {
          return { kind: 'black_cat', cat: bestCat, dist: bestCatD };
        }
      }

      return null;
    }

    function teleportToBelfry(up) {
      if (state.spyglass && state.spyglass.active) state.spyglass.active = false;
      state.hidePlayer = false;
      if (state.mode !== 'walk' && state.mode !== 'firstperson') setMode('walk');
      const bSpec = N.BELFRY_SPEC || { cx: -28.0, cz: -60.0, floorY: 39.34 };
      if (up) {
        state.px = (bSpec.cx !== undefined ? bSpec.cx : -28.0) - 0.15;
        state.pz = (bSpec.cz !== undefined ? bSpec.cz : -60.0) + 2.52;
        state.py = bSpec.floorY || 39.34;
        state.yaw = 2.74;
        state.pitch = -0.32;
        state.camDist = 1.35;
        state.smoothCamDist = 1.35;
        state.shoulderOffset = 0.26;
        state.fovDeg = 78;
        state.smoothFovDeg = 78;
        state.lookOffsetY = 1.64;
        showToast('已登临月影钟楼观景台 · 俯瞰青苔屋顶与黯潮运河');
      } else {
        state.px = bSpec.cx !== undefined ? bSpec.cx : -28.0;
        state.pz = (bSpec.cz !== undefined ? bSpec.cz : -60.0) + 1.8;
        state.py = 0.14;
        state.yaw = Math.PI;
        state.pitch = 0.02;
        state.camDist = 3.0;
        state.smoothCamDist = 3.0;
        state.shoulderOffset = 0.36;
        state.fovDeg = 52;
        state.smoothFovDeg = 52;
        showToast('已返回钟楼底层工坊');
      }
      state._prevYaw = state.yaw;
      state.vx = 0; state.vz = 0; state.speed = 0;
      enforceWorldAndNpcSafePose();
      pendingHistoryReset = true;
      const cam = state.mode === 'firstperson' ? computeFirstPersonCamera(1.0) : computeWalkCamera(1.0);
      state.lastCamPos[0] = cam.camX; state.lastCamPos[1] = cam.camY; state.lastCamPos[2] = cam.camZ;
      state.lastLookAt[0] = cam.lookX; state.lastLookAt[1] = cam.lookY; state.lastLookAt[2] = cam.lookZ;
      updateCharacterController(0.016, weatherDirector ? weatherDirector.getState().params : null, computeIsFirstPerson(state));
      syncAudioEnvironment(0.016, true);
      updateRegionBanner();
    }

    // Contextual [E] Interaction
    function triggerLandmarkAction() {
      if (activeModal) return null;
      if (state.finaleCutscene && state.finaleCutscene.active) return null;
      if (state.killerCapturedTimer > 0) return null;
      audio.resumeNow();
      if (typeof audio.ensureDecoded === 'function') {
        audio.ensureDecoded().then(() => {
          if (!audio.playing && audio.ctx && audio.ctx.state === 'running' && (!storyModeActive || storyStage >= 3)) {
            audio.play();
          }
        }).catch(() => {});
      }

      const target = resolveContextInteractable();
      if (target && target.kind === 'gondola_disembark') {
        setMode(state.mode === 'firstperson' ? 'firstperson' : 'walk');
        showToast('已靠岸离开黑木窄舟 · 返回诺克维亚石岸');
        return target;
      }
      if (target && target.kind === 'spyglass_exit') {
        exitSpyglass();
        return target;
      }
      if (target && target.kind === 'raven_cry') {
        state.ravenCryPulse = 1.0;
        audio.playRavenCry([state.px, state.py, state.pz]);
        showToast('夜鸦长鸣回荡诺克维亚上空');
        return target;
      }
      if (target && target.kind === 'exit_hide' && worldInteractions) {
        const wasBin = state.activeHideKind === 'trash_bin';
        const res = worldInteractions.exitHide();
        if (res) {
          state.hiding = false;
          state.activeHideKind = null;
          state.hideSpotYaw = null;
          state.px = res.x;
          state.py = res.y;
          state.pz = res.z;
          if (Number.isFinite(res.yaw)) { state.yaw = res.yaw; state._prevYaw = res.yaw; }
          pendingHistoryReset = true;
          audio.playCloakRustle([state.px, state.py + 0.9, state.pz], 0.85);
          updateStoryHudUI();
          showToast(wasBin ? '推开垃圾桶盖轻悄爬出' : '已离开藏身处');
        }
        return target;
      }
      if (target && target.kind === 'stand_up' && worldInteractions) {
        const res = worldInteractions.standUp();
        if (res) {
          state.seated = false;
          state.px = res.x;
          state.py = res.y;
          state.pz = res.z;
          pendingHistoryReset = true;
          audio.playCloakRustle([state.px, state.py + 0.9, state.pz], 0.85);
          updateStoryHudUI();
          showToast('已起身');
        }
        return target;
      }
      if (target && target.kind === 'hiding_spot' && worldInteractions) {
        const res = worldInteractions.enterHide(target.spot.id);
        if (res) {
          resetWingtipTrails();
          state.ravenMorphBurstT = 0.0;
          state.preSitMode = state.mode === 'walk' ? 'walk' : 'firstperson';
          state.hiding = true;
          state.seated = false;
          const wiStNow = worldInteractions.getState();
          const hideKind = (wiStNow && wiStNow.activeHideKind) || (target.spot && target.spot.kind) || (res.kind) || 'wardrobe';
          state.activeHideKind = hideKind;
          state.px = res.x;
          state.py = res.y;
          state.pz = res.z;
          const spotYaw = (res.yaw !== undefined && Number.isFinite(res.yaw)) ? res.yaw : state.yaw;
          state.hideSpotYaw = spotYaw;
          state.yaw = spotYaw;
          state._prevYaw = state.yaw;
          audio.playCloakRustle([state.px, state.py + 0.9, state.pz], 0.95);
          if (hideKind === 'trash_bin') {
            state.pitch = 0.02;
          }
          pendingHistoryReset = true;
          audio.playCloakRustle([state.px, state.py + 0.9, state.pz], 0.85);
          updateStoryHudUI();
          showToast(hideKind === 'trash_bin'
            ? '翻入街角垃圾桶屏息躲藏 · 透过铁盖缝隙观察 (E 推开桶盖爬出)'
            : ('屏息躲入' + (target.spot.label || '暗影藏身处') + ' (E 离开)'));
        }
        return target;
      }
      if (target && target.kind === 'world_item' && worldInteractions) {
        const res = worldInteractions.pickupNearest(state.px, state.py, state.pz, !!state.currentBuilding, {
          injured: !!state.injured,
          stamina: state.stamina
        });
        if (res) {
          if (res.healedInjury) {
            state.injured = false;
            state.injuryTimer = 0.0;
            state.injuryFlash = 0.0;
            if (killerAI && typeof killerAI.healInjury === 'function') killerAI.healInjury();
          }
          if (typeof res.staminaRestore === 'number') {
            const curS = (typeof state.stamina === 'number' && Number.isFinite(state.stamina)) ? state.stamina : 100.0;
            state.stamina = Math.min(100.0, curS + res.staminaRestore);
            if (state.stamina >= 30.0) state.staminaExhausted = false;
          }
          updateStoryHudUI();
          if (storyModeActive) saveGameProgress('item_pickup', { silent: true });
          if (res.toast) {
            showToast(res.toast);
          } else if (res.picked) {
            showToast('已收入右下角道具篮：' + (res.label || res.type) + ' · 按 [Z] 或点击篮子丢出');
          }
        }
        return target;
      }
      if (target && target.kind === 'seat' && worldInteractions) {
        const res = worldInteractions.sit(target.seat.id);
        if (res) {
          resetWingtipTrails();
          state.ravenMorphBurstT = 0.0;
          state.preSitMode = state.mode === 'walk' ? 'walk' : 'firstperson';
          state.seated = true;
          state.hiding = false;
          state.px = res.x;
          state.py = res.y;
          state.pz = res.z;
          state.yaw = res.yaw !== undefined ? res.yaw : state.yaw;
          state._prevYaw = state.yaw;
          pendingHistoryReset = true;
          audio.playCloakRustle([state.px, state.py + 0.9, state.pz], 0.85);
          updateStoryHudUI();
          showToast('坐下歇息 · 体力加速恢复 (E / W 起身)');
        }
        return target;
      }
      if (target && target.kind === 'door') {
        toggleDoor(target.door);
        return target;
      }
      if (target && target.kind === 'belfry_portal') {
        teleportToBelfry(true);
        return target;
      }
      if (target && target.kind === 'belfry_return_portal') {
        teleportToBelfry(false);
        return target;
      }
      if (target && target.kind === 'belfry_bell') {
        ringBelfryBell();
        return target;
      }
      if (target && target.kind === 'belfry_spyglass') {
        enterSpyglass();
        return target;
      }
      if (target && target.kind === 'gondola_dock') {
        setMode('gondola');
        showToast('踏上黑木窄舟 · 沿黯潮运河夜航巡游 (F 切换第一人称)');
        return target;
      }
      if (target && target.kind === 'black_cat') {
        petBlackCat(target.cat);
        return target;
      }
      if (target && (target.kind === 'interior_piano' || target.kind === 'rotunda_piano') && questStory) {
        const isRotunda = target.kind === 'rotunda_piano';
        const qs = questStory.getQuestState();
        const pianoAct = (typeof qs.pianoQuestActIndex === 'number') ? qs.pianoQuestActIndex : 6;
        const isQuest = isRotunda && !qs.completed && (qs.actIndex === pianoAct || qs.actId === 'act_6') && !(qs.activePuzzle && qs.activePuzzle.type === 'piano_motif' && qs.activePuzzle.solved);
        if (storyModeActive && storyStage < 3 && !isQuest) {
          showToast('夜的七章调查中 · 完成第五章修道院密卷后方能在此奏响《夜曲》');
          return target;
        }
        const res = questStory.openPianoConcertUI({
          source: isRotunda ? 'rotunda' : target.spot.buildingId,
          kind: isRotunda ? 'grand' : target.spot.kind,
          isQuestAttempt: isQuest
        });
        refreshQuestSnapshot();
        syncWeatherDrawerUI();
        if (res && res.puzzle) {
          currentPianoConcertMeta = {
            isFreePlay: !!res.isFreePlay,
            allowSolveAct5: !!res.allowSolveAct5,
            source: res.source,
            kind: res.kind
          };
          openPuzzleModal(res.puzzle);
        }
        return target;
      }

      if (target && target.kind === 'npc' && questStory) {
        const res = questStory.interactNPC(target.npc.id);
        refreshQuestSnapshot();
        syncWeatherDrawerUI();
        if (res && res.ok) {
          openDialogueModal(res);
          const fb0 = res.feedback || res.feedbackPayload;
          if (fb0 && typeof fb0 === 'object') applyQuestFeedbackPayload(fb0);
        }
        return target;
      }

      if (target && target.kind === 'quest_anchor' && questStory) {
        if (target.anchor.id === 'chopin_piano_quest' && typeof questStory.openPianoConcertUI === 'function') {
          const qs = questStory.getQuestState();
          const isQuest = !qs.completed && ((qs.activePuzzle && qs.activePuzzle.type === 'piano_motif' && !qs.activePuzzle.solved) || qs.actIndex === 6 || qs.actId === 'act_6');
          const res = questStory.openPianoConcertUI({
            source: 'rotunda',
            kind: 'grand',
            isQuestAttempt: isQuest
          });
          refreshQuestSnapshot();
          syncWeatherDrawerUI();
          if (res && res.puzzle) {
            currentPianoConcertMeta = {
              isFreePlay: !!res.isFreePlay,
              allowSolveAct5: !!res.allowSolveAct5,
              source: res.source,
              kind: res.kind
            };
            openPuzzleModal(res.puzzle);
          }
          return target;
        }
        const res = questStory.interactWorldAnchor(target.anchor.id);
        refreshQuestSnapshot();
        syncWeatherDrawerUI();
        if (res && (res.locked || res.tooDark)) {
          showToast(res.message || (res.tooDark ? '四周太暗，请点亮提灯或站到路灯下查看' : '当前尚无法开启此处机关'));
          return target;
        }
        if (res && res.puzzle) {
          openPuzzleModal(res.puzzle);
          return target;
        }
        return target;
      }

      if (!target) return null;

      // 3. Otherwise trigger nearest iconic landmark interaction
      const lm = (target && target.landmark) ? target.landmark : (state.nearestLandmark || LANDMARKS[0]);
      if (lm.id === 'piano') {
        if (storyModeActive && storyStage < 3) {
          showToast('夜的七章调查中 · 抵达「夜的第七章」落笔终场后方能奏响《夜曲》');
          return target;
        }
        audio.playChopinChord(true, [pianoCenter[0], pianoCenter[1] + 1.2, pianoCenter[2]]);
        state.pianoSoloTimer = 14.0;
        state.playingPiano = true;
        state.roseBurst = 2.6;
        if (!litShrines.has('piano')) {
          litShrines.add('piano');
          shrineLights.push({
            x: pianoPos[0], y: pianoPos[1] + 2.2, z: pianoPos[2],
            r: 1.8, g: 1.38, b: 0.78, radius: 30.0
          });
          dynamicCones.push({
            x: pianoPos[0], y: pianoPos[1] + 10.5, z: pianoPos[2],
            r: 0.72, g: 0.84, b: 1.05, height: 12.5, radius: 6.5
          });
        }
        showToast('为你弹奏肖邦的夜曲 · 唤醒漫天白玫瑰');
      } else if (lm.id === 'harbor') {
        const tp = safeTramPose(state.tramProgress);
        audio.playTramBell([tp.x, tp.y + 2.0, tp.z]);
        setMode(state.mode === 'tram' ? 'walk' : 'tram');
        showToast(state.mode === 'tram' ? '已登上环城午夜有轨电车' : '已下车返回码头');
      } else if (lm.id === 'woods' || lm.id === 'plaza') {
        audio.playRavenScatter([state.px, state.py + 3.0, state.pz]);
        audio.playChopinChord(false, [state.px, state.py + 1.5, state.pz]);
        state.roseBurst = 1.65;
        let startled = 0;
        ravens.forEach(rv => {
          if (rv.kind === 'perched' && !rv.flying && Math.hypot(rv.x - state.px, rv.z - state.pz) < 65) {
            rv.flying = true;
            rv.flyT = 0;
            startled++;
          }
        });
        showToast(startled > 0 ? '惊起 ' + startled + ' 只黑夜乌鸦盘旋升空' : '钟楼夜风拂过 · 白玫瑰飘散');
      } else {
        audio.playChopinChord(true);
        state.roseBurst = 2.1;
        if (!litShrines.has(lm.id)) {
          litShrines.add(lm.id);
          const sy = safeWalkableY(lm.x, lm.z);
          shrineLights.push({
            x: lm.x, y: sy + 3.4, z: lm.z,
            r: 2.55, g: 1.72, b: 0.78, radius: 36.0
          });
          dynamicCones.push({
            x: lm.x, y: sy + 14.0, z: lm.z,
            r: 0.96, g: 0.76, b: 0.44, height: 14.5, radius: 5.8
          });
          showToast('已点亮地标烛火圣坛 · ' + lm.name.replace(/^\d+\.\s*/, ''));
        } else {
          showToast('白玫瑰花瓣在月色下再次绽放');
        }
      }
      return target;
    }

    function toggleHud() {
      state.hudVisible = !state.hudVisible;
      if (!state.hudVisible) {
        closeAllModals(true);
      }
      syncModeChrome();
    }

    // Input handling with strict modal isolation & Tab preventDefault
    const keys = {};
    window.addEventListener('keydown', e => {
      const k = (e && typeof e.key === 'string') ? e.key.toLowerCase() : '';
      if (!k) return;
      if (activeModal === 'pause') {
        if (k === 'escape' && !e.repeat) {
          e.preventDefault();
          openPauseMenu(false);
        }
        return;
      }
      if (activeModal === 'settings') {
        if (k === 'escape') {
          e.preventDefault();
          openSettingsModal(false);
        }
        return;
      }

      if (state.openingCutscene && state.openingCutscene.active) {
        if ((k === ' ' || k === 'escape') && !e.repeat) {
          e.preventDefault();
          clearActiveKeys();
          skipOpeningCutscene(false);
        }
        return;
      }

      if (state.titleMenuActive) {
        if (k === 'escape' && !e.repeat) {
          e.preventDefault();
          closeMainMenu();
        }
        return;
      }

      if (k === 'tab') {
        e.preventDefault();
        if (activeModal === 'journal') {
          closeAllModals(false);
        } else {
          openJournalModal();
        }
        return;
      }

      if (activeModal) {
        if (k === 'escape') {
          e.preventDefault();
          closeAllModals(true);
          return;
        }
        if (activeModal === 'puzzle' && currentPuzzleData && currentPuzzleData.type === 'piano_motif') {
          const mappedNote = PIANO_KEY_MAP[k];
          if (mappedNote && !e.repeat) {
            e.preventDefault();
            triggerPianoKeyUI(mappedNote);
          }
          return;
        }
        if (activeModal === 'dialogue') {
          if ((k === '1' || k === '2' || k === '3') && !e.repeat) {
            e.preventDefault();
            handleDialogueChoice(parseInt(k, 10) - 1);
            return;
          }
          if ((k === 'e' || k === 'enter' || k === ' ') && !e.repeat) {
            e.preventDefault();
            if (typeof finishDialogueTypewriterIfActive === 'function' && finishDialogueTypewriterIfActive()) {
              return;
            }
            handleDialogueChoice(0);
            return;
          }
          return;
        }
        if (activeModal === 'fullmap') {
          if (k === 'm' && !e.repeat) {
            e.preventDefault();
            openFullMap(false);
            return;
          }
          if (k === 'q' && !e.repeat) {
            e.preventDefault();
            triggerQuestPing({ source: 'manual' });
            renderFullMapNow();
            return;
          }
          return;
        }
        if (activeModal === 'journal' && k === 'j' && !e.repeat) {
          e.preventDefault();
          closeAllModals(false);
          return;
        }
        return;
      }

      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (state.killerCapturedTimer > 0) {
        e.preventDefault();
        return;
      }
      if (state.finaleCutscene && state.finaleCutscene.active) {
        if (k === ' ' || k === 'escape') {
          e.preventDefault();
          if (e.repeat) return;
          clearActiveKeys();
          skipFinaleCutscene(false);
          return;
        }
        if (k === 'j') {
          if (e.repeat) return;
          clearActiveKeys();
          skipFinaleCutscene(true);
          openJournalModal();
          return;
        }
        return;
      }
      if (state.spyglass && state.spyglass.active) {
        keys[k] = true;
        if (k === 'e' || k === 'escape') {
          e.preventDefault();
          exitSpyglass();
        }
        return;
      }
      keys[k] = true;
      if (k === '1') setMode('walk');
      else if (k === '2') {
        if (state.mode === 'gondola') {
          state.gondolaFirstPerson = !state.gondolaFirstPerson;
          pendingHistoryReset = true;
          showToast(state.gondolaFirstPerson ? '黑木窄舟第一人称乘船视角' : '黑木窄舟第三人称全景视角');
        } else {
          setMode('firstperson');
        }
      }
      else if (k === 'f') {
        if (state.mode === 'gondola') {
          state.gondolaFirstPerson = !state.gondolaFirstPerson;
          pendingHistoryReset = true;
          showToast(state.gondolaFirstPerson ? '黑木窄舟第一人称乘船视角' : '黑木窄舟第三人称全景视角');
        } else {
          setMode(state.mode === 'firstperson' ? 'walk' : 'firstperson');
        }
      }
      else if (k === 'b') {
        const entering = state.mode !== 'gondola';
        setMode(entering ? 'gondola' : 'walk');
        showToast(entering ? '踏上黑木窄舟 · 沿黯潮运河夜航巡游 (F 切换第一人称)' : '已靠岸离开黑木窄舟');
      }
      else if (k === 'v') {
        if (state.mode === 'raven') setMode('firstperson');
        else setMode('raven');
      }
      else if (k === 'x' && !e.repeat) {
        toggleStealth();
      }
      else if (k === 'r' && !e.repeat) {
        triggerLanternFlare();
      }
      else if (k === 'q' && !e.repeat) {
        triggerQuestPing({ source: 'manual' });
      }
      else if (k === 'z' && !e.repeat) {
        triggerBasketThrowOrUse();
      }
      else if (k === 'u' && !e.repeat) {
        const wiNowU = worldInteractions ? worldInteractions.getState() : null;
        if (state.injured && wiNowU && (wiNowU.medkitCount || 0) > 0) {
          triggerUseMedkit();
        } else {
          toggleQuestCollapse();
        }
      }
      else if (k === 't') {
        const tp = safeTramPose(state.tramProgress);
        audio.playTramBell([tp.x, tp.y + 2.0, tp.z]);
        setMode(state.mode === 'tram' ? 'walk' : 'tram');
      }
      else if (k === 'c' && !e.repeat) {
        const wiNow = worldInteractions ? worldInteractions.getState() : null;
        const hasMed = !!(wiNow && (wiNow.medkitCount || 0) > 0);
        if ((storyModeActive && storyStage < 3) || state.injured || hasMed) {
          triggerUseMedkit();
        } else {
          setMode(state.mode === 'cinema' ? 'walk' : 'cinema');
        }
      }
      else if (k === 'g') {
        if (!(storyModeActive && storyStage < 3)) toggleFxDrawer();
      }
      else if (k === 'p') requestPhotoScreenshot();
      else if (k === 'h') toggleHud();
      else if (k === 'm' && !e.repeat) openFullMap();
      else if (k === 'j') openJournalModal();
      else if (k === 'e') triggerLandmarkAction();
      else if (k === 'escape' && !e.repeat) {
        if (state.pianoSoloTimer > 0) {
          state.pianoSoloTimer = 0;
          state.playingPiano = false;
        } else if (fxDrawer && !fxDrawer.classList.contains('hidden')) {
          toggleFxDrawer();
        } else {
          openPauseMenu(true);
        }
      }
    });
    window.addEventListener('keyup', e => {
      const k = (e && typeof e.key === 'string') ? e.key.toLowerCase() : '';
      if (!k) return;
      if (k === 'meta') {
        clearActiveKeys();
      } else {
        keys[k] = false;
      }
    });
    window.addEventListener('blur', () => {
      clearActiveKeys();
      dragging = false;
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        clearActiveKeys();
        dragging = false;
      } else {
        lastMs = performance.now();
        pendingHistoryReset = true;
      }
    });

    let dragging = false, lx = 0, ly = 0;
    let pointerLocked = false;
    let _plockWarmupMoves = 0;
    let _plockEnteredAtMs = 0;
    let _lastPlockEventTs = -1;

    function syncPointerLockState() {
      const wasLocked = pointerLocked;
      pointerLocked = (getPointerLockedEl() === canvas);
      if (pointerLocked) {
        dragging = false;
        if (!wasLocked) {
          _plockWarmupMoves = 2;
          _plockEnteredAtMs = performance.now();
          state._prevYaw = state.yaw;
          state.dYaw = 0.0;
          pendingHistoryReset = true;
        }
      } else if (wasLocked) {
        dragging = false;
        _plockWarmupMoves = 0;
        pendingHistoryReset = true;
      }
      canvas.style.cursor = pointerLocked ? 'none' : (state.mode === 'firstperson' ? 'crosshair' : 'grab');
      // Safari / Browser 1P Esc UX: pressing Esc exits Pointer Lock without firing keydown Escape — auto-open Pause Menu!
      if (wasLocked && !pointerLocked && !_intentionalPointerUnlock && !qaMode && !activeModal && !state.titleMenuActive && !(state.openingCutscene && state.openingCutscene.active) && !(state.finaleCutscene && state.finaleCutscene.active)) {
        openPauseMenu(true);
      }
    }
    document.addEventListener('pointerlockchange', syncPointerLockState);
    document.addEventListener('webkitpointerlockchange', syncPointerLockState);
    document.addEventListener('pointerlockerror', () => { pointerLocked = false; dragging = false; });
    document.addEventListener('webkitpointerlockerror', () => { pointerLocked = false; dragging = false; });

    canvas.addEventListener('click', () => {
      const canLock = (
        state.mode === 'firstperson' &&
        !pointerLocked &&
        !activeModal &&
        !state.titleMenuActive &&
        !(state.openingCutscene && state.openingCutscene.active) &&
        !(state.finaleCutscene && state.finaleCutscene.active) &&
        state.killerCapturedTimer <= 0
      );
      const reqFn = canvas.requestPointerLock || canvas.webkitRequestPointerLock;
      if (canLock && typeof reqFn === 'function') {
        dragging = false;
        try {
          const res = reqFn.call(canvas);
          if (res && typeof res.catch === 'function') res.catch(() => {});
        } catch (_) {}
      }
    });

    function applyPointerLockedLookDelta(e) {
      if (state.mode !== 'firstperson' || getPointerLockedEl() !== canvas) return false;
      if (activeModal || state.titleMenuActive || (state.openingCutscene && state.openingCutscene.active) || (state.finaleCutscene && state.finaleCutscene.active)) {
        return true;
      }
      // Deduplicate when both pointermove and mousemove fire for the same OS input tick in Safari/WebKit
      const ts = (e && typeof e.timeStamp === 'number') ? e.timeStamp : -1;
      if (ts > 0 && Math.abs(ts - _lastPlockEventTs) < 0.05) return true;
      _lastPlockEventTs = ts;

      const rawDx = (e && Number.isFinite(e.movementX)) ? e.movementX : ((e && Number.isFinite(e.webkitMovementX)) ? e.webkitMovementX : 0);
      const rawDy = (e && Number.isFinite(e.movementY)) ? e.movementY : ((e && Number.isFinite(e.webkitMovementY)) ? e.webkitMovementY : 0);
      if (rawDx === 0 && rawDy === 0) return true;

      // Drop Safari macOS synthetic cursor-to-center warp delta right after entering Pointer Lock (~60ms / first 2 moves)
      const sinceLockMs = performance.now() - _plockEnteredAtMs;
      if (_plockWarmupMoves > 0) {
        _plockWarmupMoves--;
        if (sinceLockMs < 85 || Math.abs(rawDx) > 24 || Math.abs(rawDy) > 24) {
          return true;
        }
      } else if (sinceLockMs < 60 && (Math.abs(rawDx) > 48 || Math.abs(rawDy) > 48)) {
        return true;
      }
      // Reject abnormal OS warp outliers and clamp per-event look deltas
      if (Math.abs(rawDx) > 360 || Math.abs(rawDy) > 360) return true;
      const dx = clamp(rawDx, -120, 120);
      const dy = clamp(rawDy, -120, 120);
      const sensMult = clamp(Number.isFinite(state.mouseSensitivity) ? state.mouseSensitivity : 1.0, 0.25, 3.0);
      const nextYaw = state.yaw + dx * 0.0036 * sensMult;
      state.yaw = Number.isFinite(nextYaw) ? Math.atan2(Math.sin(nextYaw), Math.cos(nextYaw)) : 0.0;
      const nextPitch = state.pitch - dy * 0.0032 * sensMult;
      state.pitch = Number.isFinite(nextPitch) ? clamp(nextPitch, -1.22, 1.22) : 0.0;
      return true;
    }

    canvas.addEventListener('pointerdown', e => {
      if (getPointerLockedEl() === canvas) {
        dragging = false;
      } else {
        dragging = true;
        lx = Number.isFinite(e.clientX) ? e.clientX : 0;
        ly = Number.isFinite(e.clientY) ? e.clientY : 0;
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      }
      if (state.pianoSoloTimer > 0) {
        state.pianoSoloTimer = 0;
        state.playingPiano = false;
      }
    });
    canvas.addEventListener('pointermove', e => {
      if (state.titleMenuActive || (state.openingCutscene && state.openingCutscene.active) || activeModal) return;
      if (applyPointerLockedLookDelta(e)) return;
      if (!dragging) return;
      if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
      const sensMult = clamp(Number.isFinite(state.mouseSensitivity) ? state.mouseSensitivity : 1.0, 0.25, 3.0);
      const dClientX = clamp(e.clientX - lx, -180, 180);
      const dClientY = clamp(e.clientY - ly, -180, 180);
      lx = e.clientX;
      ly = e.clientY;
      if (state.spyglass && state.spyglass.active) {
        const sens = 0.0042 * sensMult * clamp(state.spyglass.fov / 36.0, 0.35, 1.0);
        state.spyglass.yaw += dClientX * sens;
        state.spyglass.pitch = clamp(state.spyglass.pitch - dClientY * sens * 0.85, -0.45, 0.35);
        return;
      }
      const isFP = state.mode === 'firstperson';
      const pLo = isFP ? -1.22 : -0.78;
      const pHi = isFP ? 1.22 : 0.58;
      const nextYaw = state.yaw + dClientX * 0.0052 * sensMult;
      state.yaw = Number.isFinite(nextYaw) ? Math.atan2(Math.sin(nextYaw), Math.cos(nextYaw)) : 0.0;
      state.pitch = clamp(state.pitch - dClientY * 0.0044 * sensMult, pLo, pHi);
      if (!isFP) state.lookOffsetY += (1.68 - state.lookOffsetY) * 0.15;
    });
    // Safari WebKit fallback when Pointer Lock delivers deltas on mousemove instead of pointermove
    document.addEventListener('mousemove', e => {
      if (getPointerLockedEl() === canvas) {
        applyPointerLockedLookDelta(e);
      }
    });
    canvas.addEventListener('pointerup', () => { dragging = false; });
    canvas.addEventListener('pointercancel', () => { dragging = false; });
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      if (state.spyglass && state.spyglass.active) {
        state.spyglass.fov = clamp(state.spyglass.fov + e.deltaY * 0.015, 12.0, 36.0);
        return;
      }
      if (state.mode !== 'firstperson') {
        state.camDist = clamp(state.camDist + e.deltaY * 0.008, 2.2, 18.0);
      }
    }, { passive: false });

    // Populate 7-Landmark + Round 7 Dark-Alley Fast-Travel Drawer
    const drawer = document.getElementById('landmarkDrawer');
    if (drawer) {
      drawer.innerHTML = '';
      LANDMARKS.forEach(lm => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/10 transition cursor-pointer truncate flex items-center justify-between gap-2';
        btn.innerHTML = '<span class="truncate">' + lm.name + '</span><span class="text-amber-200/75 text-xs shrink-0">传送</span>';
        btn.addEventListener('click', () => {
          teleportToLandmark(lm);
          drawer.classList.add('hidden');
        });
        drawer.appendChild(btn);
      });

      const sep = document.createElement('div');
      sep.className = 'border-t border-white/10 my-1 pt-1 px-2 text-xs text-slate-400';
      sep.textContent = '暗巷迷宫 · 低语石桥';
      drawer.appendChild(sep);

      const hasCityGateLm = LANDMARKS.some(l => l.id === 'city_gate');
      const alleyQuickSpots = [
        ...(hasCityGateLm ? [] : [{ id: 'city_gate', label: '北境城门值守哨卡', tag: '城门' }]),
        { id: 'venice_rio', label: '诺克维亚水巷与低语石桥', tag: '水巷' },
        { id: 'alley_sighs', label: '阴暗暗巷与低语石桥', tag: '低语桥' },
        { id: 'dark_alley', label: '黑河幽深拱廊迷巷', tag: '暗巷' },
        { id: 'sottoportego', label: '拱廊石窟暗道', tag: '石窟' }
      ];
      alleyQuickSpots.forEach(sp => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/10 transition cursor-pointer truncate flex items-center justify-between gap-2';
        btn.innerHTML = '<span class="truncate">' + sp.label + '</span><span class="text-sky-200/80 text-xs shrink-0">' + sp.tag + '</span>';
        btn.addEventListener('click', () => {
          teleportToLandmark(sp.id);
          showToast('已抵达 ' + sp.label);
          drawer.classList.add('hidden');
        });
        drawer.appendChild(btn);
      });
    }

    const btnToggleLandmarks = document.getElementById('btnToggleLandmarks');
    if (btnToggleLandmarks && drawer) {
      btnToggleLandmarks.addEventListener('click', () => drawer.classList.toggle('hidden'));
    }
    document.querySelectorAll('.mode-btn').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
    document.querySelectorAll('.qual-btn').forEach(b => b.addEventListener('click', () => {
      setQuality(b.dataset.quality, true);
      const label = b.dataset.quality === 'ultra' ? '极致 3A' : (b.dataset.quality === 'high' ? '高画质' : '流畅中画质');
      showToast('渲染画质已切换：' + label);
    }));

    const btnToggleFx = document.getElementById('btnToggleFx');
    if (btnToggleFx) btnToggleFx.addEventListener('click', toggleFxDrawer);
    const btnPhotoShot = document.getElementById('btnPhotoShot');
    if (btnPhotoShot) btnPhotoShot.addEventListener('click', requestPhotoScreenshot);
    const btnDrawerPhoto = document.getElementById('btnDrawerPhoto');
    if (btnDrawerPhoto) btnDrawerPhoto.addEventListener('click', requestPhotoScreenshot);

    [
      ['fxTaa', 'taa', 'TAA 时间抗锯齿'],
      ['fxPom', 'pom', 'POM 石板浮雕'],
      ['fxSsao', 'ssao', 'SSAO 环境遮蔽'],
      ['fxContactShadows', 'contactShadows', '屏幕空间接触阴影'],
      ['fxSsr', 'ssr', 'SSR 实时镜面反射'],
      ['fxGodRays', 'godRays', '体积月光丁达尔'],
      ['fxAutoExposure', 'autoExposure', '室内外自动曝光'],
      ['fxLensRain', 'lensRain', '镜头雨滴折射'],
      ['fxBloom', 'bloom', '电影级泛光']
    ].forEach(([elId, key, label]) => {
      const cb = document.getElementById(elId);
      if (!cb) return;
      cb.addEventListener('change', () => {
        fxOptions[key] = !!cb.checked;
        if (typeof engine.setOptions === 'function') {
          engine.setOptions(Object.assign({}, fxOptions));
        }
        showToast(label + (fxOptions[key] ? '：已开启' : '：已关闭'));
      });
    });

    const btnHideHud = document.getElementById('btnHideHud');
    const btnShowHud = document.getElementById('btnShowHud');
    const interactPromptEl = document.getElementById('interactPrompt');
    if (btnHideHud) btnHideHud.addEventListener('click', toggleHud);
    if (btnShowHud) btnShowHud.addEventListener('click', toggleHud);
    if (interactPromptEl) interactPromptEl.addEventListener('click', triggerLandmarkAction);

    // Round 9: Steam Launch Title Screen, Settings Modal, Collapsible Minimap & Lantern Corner Badge bindings
    const btnMenuContinue = document.getElementById('btnMenuContinue');
    if (btnMenuContinue) btnMenuContinue.addEventListener('click', () => {
      audio.resumeNow();
      loadGameProgress({ fromMenu: true });
    });
    const btnMenuStory = document.getElementById('btnMenuStory');
    if (btnMenuStory) btnMenuStory.addEventListener('click', () => {
      audio.resumeNow();
      startStoryMode({ withIntro: true });
      setTimeout(() => { if (storyModeActive) saveGameProgress('new_story', { silent: true }); }, 60);
    });
    const btnMenuFree = document.getElementById('btnMenuFree');
    if (btnMenuFree) btnMenuFree.addEventListener('click', () => {
      audio.resumeNow();
      startFreeRoamMode({ withIntro: true });
    });
    const btnMenuSettings = document.getElementById('btnMenuSettings');
    if (btnMenuSettings) btnMenuSettings.addEventListener('click', () => {
      state._settingsReturnToPause = false;
      openSettingsModal(true);
    });
    const btnCloseSettings = document.getElementById('btnCloseSettings');
    if (btnCloseSettings) btnCloseSettings.addEventListener('click', () => openSettingsModal(false));
    const btnOpenMainMenu = document.getElementById('btnOpenMainMenu');
    if (btnOpenMainMenu) btnOpenMainMenu.addEventListener('click', () => openMainMenu());
    const btnFreePause = document.getElementById('btnFreePause');
    if (btnFreePause) btnFreePause.addEventListener('click', () => openPauseMenu(true));
    const btnStoryEscMenu = document.getElementById('btnStoryEscMenu');
    if (btnStoryEscMenu) btnStoryEscMenu.addEventListener('click', () => openPauseMenu(true));
    const btnPauseResume = document.getElementById('btnPauseResume');
    if (btnPauseResume) btnPauseResume.addEventListener('click', () => openPauseMenu(false));
    const btnPauseSaveNow = document.getElementById('btnPauseSaveNow');
    if (btnPauseSaveNow) btnPauseSaveNow.addEventListener('click', () => saveGameProgress('manual', { silent: false }));
    const btnPauseLoadLast = document.getElementById('btnPauseLoadLast');
    if (btnPauseLoadLast) btnPauseLoadLast.addEventListener('click', () => loadGameProgress({ fromPause: true }));
    const btnPauseSettings = document.getElementById('btnPauseSettings');
    if (btnPauseSettings) btnPauseSettings.addEventListener('click', () => {
      state._settingsReturnToPause = true;
      openSettingsModal(true);
    });
    const btnPauseExitMenu = document.getElementById('btnPauseExitMenu');
    if (btnPauseExitMenu) btnPauseExitMenu.addEventListener('click', () => openMainMenu());

    window.addEventListener('pagehide', () => {
      saveUserSettings();
      if (storyModeActive && state.killerCapturedTimer <= 0) {
        saveGameProgress('pagehide', { silent: true });
      }
    });
    window.addEventListener('beforeunload', () => {
      saveUserSettings();
      if (storyModeActive && state.killerCapturedTimer <= 0) {
        saveGameProgress('beforeunload', { silent: true });
      }
    });
    const btnSkipOpening = document.getElementById('btnSkipOpening');
    if (btnSkipOpening) btnSkipOpening.addEventListener('click', () => skipOpeningCutscene(false));
    const lanternCornerBtn = document.getElementById('lanternCornerBadge');
    if (lanternCornerBtn) lanternCornerBtn.addEventListener('click', () => toggleStealth());
    function triggerLanternFlare() {
      if (!worldInteractions || typeof worldInteractions.flareLantern !== 'function') return null;
      if (state.mode !== 'walk' && state.mode !== 'firstperson') return null;
      if (state.hiding) return null;
      const fr = worldInteractions.flareLantern({ px: state.px, py: state.py, pz: state.pz, yaw: state.yaw });
      if (fr && fr.ok) {
        if (fr.exitStealth) toggleStealth(false, true);
        audio.resumeNow();
        audio.playLanternFlare([state.px, state.py + 1.35, state.pz]);
        state._flareAudioConsumed = true;
        if (fr.toast) showToast(fr.toast);
        updateStoryHudUI();
      } else if (fr && fr.toast) {
        showToast(fr.toast);
      }
      return fr;
    }
    function triggerBasketThrowOrUse() {
      if (!worldInteractions) return null;
      audio.resumeNow();
      const wiSt = worldInteractions.getState();
      if (wiSt && wiSt.heldItem) {
        const itemType = wiSt.heldItem.type;
        const res = worldInteractions.useOrThrowHeldItem({
          px: state.px, py: state.py, pz: state.pz,
          camYaw: state.yaw, camPitch: state.pitch,
          indoor: !!state.currentBuilding,
          stamina: state.stamina
        });
        if (res) {
          if (typeof res.staminaRestore === 'number') {
            const curStam1 = (typeof state.stamina === 'number' && Number.isFinite(state.stamina)) ? state.stamina : 100.0;
            state.stamina = Math.min(100.0, curStam1 + res.staminaRestore);
            if (state.stamina >= 30.0) state.staminaExhausted = false;
          }
          if (res.healedInjury || (state.injured && (itemType === 'espresso' || itemType === 'stamina_vial' || itemType === 'medkit'))) {
            state.injured = false;
            state.injuryTimer = 0.0;
            state.injuryFlash = 0.0;
            if (killerAI && typeof killerAI.healInjury === 'function') killerAI.healInjury();
          }
          if (res.toast) showToast(res.toast);
          updateStoryHudUI();
        }
        return res;
      }
      showToast('右下角道具篮为空 · 靠近路面酒瓶/手铃按 [E] 拾取后按 [Z] 或点击丢出');
      return { ok: false, empty: true };
    }

    function triggerUseMedkit() {
      if (!worldInteractions || typeof worldInteractions.useMedkit !== 'function') return null;
      audio.resumeNow();
      const res = worldInteractions.useMedkit({
        px: state.px, py: state.py, pz: state.pz,
        injured: !!state.injured,
        stamina: state.stamina
      });
      if (res && res.ok) {
        state.injured = false;
        state.injuryTimer = 0.0;
        state.injuryFlash = 0.0;
        if (killerAI && typeof killerAI.healInjury === 'function') killerAI.healInjury();
        if (typeof res.staminaRestore === 'number') {
          const curStam2 = (typeof state.stamina === 'number' && Number.isFinite(state.stamina)) ? state.stamina : 100.0;
          state.stamina = Math.min(100.0, curStam2 + res.staminaRestore);
          if (state.stamina >= 30.0) state.staminaExhausted = false;
        }
        if (res.toast) showToast(res.toast);
        updateStoryHudUI();
      } else if (res && res.toast) {
        showToast(res.toast);
      }
      return res;
    }

    const btnBasketThrow = document.getElementById('btnBasketThrow');
    if (btnBasketThrow) {
      btnBasketThrow.addEventListener('click', (ev) => {
        ev.stopPropagation();
        triggerBasketThrowOrUse();
      });
    }
    const btnBasketMedkit = document.getElementById('btnBasketMedkit');
    if (btnBasketMedkit) {
      btnBasketMedkit.addEventListener('click', (ev) => {
        ev.stopPropagation();
        triggerUseMedkit();
      });
    }
    const btnLanternFlare = document.getElementById('btnLanternFlare');
    if (btnLanternFlare) btnLanternFlare.addEventListener('click', () => triggerLanternFlare());
    const btnQuestPing = document.getElementById('btnQuestPing');
    if (btnQuestPing) btnQuestPing.addEventListener('click', () => triggerQuestPing({ source: 'manual' }));
    const btnQuestPingTracker = document.getElementById('btnQuestPingTracker');
    if (btnQuestPingTracker) btnQuestPingTracker.addEventListener('click', () => triggerQuestPing({ source: 'manual' }));
    const btnOpenFullMap = document.getElementById('btnOpenFullMap');
    if (btnOpenFullMap) btnOpenFullMap.addEventListener('click', () => openFullMap(true));
    const btnCloseFullMap = document.getElementById('btnCloseFullMap');
    if (btnCloseFullMap) btnCloseFullMap.addEventListener('click', () => openFullMap(false));
    const btnMinimapCollapsed = document.getElementById('btnMinimapCollapsed');
    if (btnMinimapCollapsed) btnMinimapCollapsed.addEventListener('click', () => toggleMinimap(true));
    const btnMinimapClose = document.getElementById('btnMinimapClose');
    if (btnMinimapClose) btnMinimapClose.addEventListener('click', () => toggleMinimap(false));

    document.querySelectorAll('.fps-limit-btn').forEach(b => {
      b.addEventListener('click', () => {
        setFpsLimit(Number(b.dataset.fps), true);
        showToast('帧率上限：' + (state.fpsLimit > 0 ? (state.fpsLimit + ' FPS') : tr('fpsUnlimited')));
      });
    });
    document.querySelectorAll('.set-rscale-btn').forEach(b => {
      b.addEventListener('click', () => setRenderScale(b.dataset.rscale, true));
    });
    document.querySelectorAll('.set-qual-btn').forEach(b => {
      b.addEventListener('click', () => {
        setQuality(b.dataset.quality, true);
        showToast('画质等级已切换：' + b.textContent);
      });
    });
    document.querySelectorAll('.lang-btn').forEach(b => {
      b.addEventListener('click', () => {
        setLanguage(b.dataset.lang);
      });
    });
    [
      ['setFxSsr', 'ssr'],
      ['setFxSsao', 'ssao'],
      ['setFxGodRays', 'godRays'],
      ['setFxTaa', 'taa'],
      ['setFxLensRain', 'lensRain']
    ].forEach(([elId, key]) => {
      const cb = document.getElementById(elId);
      if (!cb) return;
      cb.addEventListener('change', () => {
        fxOptions[key] = !!cb.checked;
        applyFxOptions();
      });
    });
    const setFovSlider = document.getElementById('setFovSlider');
    if (setFovSlider) {
      setFovSlider.addEventListener('input', e => {
        const v = clamp(parseFloat(e.target.value) || 62, 55, 85);
        state.baseFovDeg = v;
        state.fovDeg = v;
        const lbl = document.getElementById('setFovVal');
        if (lbl) lbl.textContent = Math.round(v) + '°';
      });
    }
    const setSensSlider = document.getElementById('setSensSlider');
    if (setSensSlider) {
      setSensSlider.addEventListener('input', e => {
        const v = clamp(parseFloat(e.target.value) || 1.0, 0.4, 2.2);
        state.mouseSensitivity = v;
        const lbl = document.getElementById('setSensVal');
        if (lbl) lbl.textContent = v.toFixed(1) + 'x';
      });
    }
    const setMasterVol = document.getElementById('setMasterVol');
    if (setMasterVol) {
      setMasterVol.addEventListener('input', e => {
        const v = clamp(parseFloat(e.target.value), 0, 1.2);
        audio.setVolume(v);
        const slv = document.getElementById('sliderVol');
        if (slv) slv.value = String(v);
        const lbl = document.getElementById('setMasterVolVal');
        if (lbl) lbl.textContent = Math.round(v * 100) + '%';
      });
    }
    const setRainVol = document.getElementById('setRainVol');
    if (setRainVol) {
      setRainVol.addEventListener('input', e => {
        const v = clamp(parseFloat(e.target.value), 0, 1.5);
        state.rainVolMult = v;
        if (typeof audio.setRainVolumeMult === 'function') audio.setRainVolumeMult(v);
        const lbl = document.getElementById('setRainVolVal');
        if (lbl) lbl.textContent = Math.round(v * 100) + '%';
      });
    }

    // Round 13 AAA Venetian Cartography Mini-Map, Top-Center Compass Bar & Full-Screen Interactive Map (ZERO Killer Dot!)
    const mmCanvas = document.getElementById('minimapCanvas');
    const mmCtx = mmCanvas ? mmCanvas.getContext('2d') : null;
    const compassCanvas = document.getElementById('compassBarCanvas');
    const compassCtx = compassCanvas ? compassCanvas.getContext('2d') : null;
    const fullMapCanvas = document.getElementById('fullMapCanvas');
    const fullMapCtx = fullMapCanvas ? fullMapCanvas.getContext('2d') : null;

    if (mmCanvas) {
      mmCanvas.addEventListener('click', e => {
        const isStoryActive = !!(storyModeActive && storyStage < 3);
        // In Story Mode, clicking the minimap opens the full-screen Venetian cartography modal (NEVER teleports!)
        if (isStoryActive) {
          openFullMap(true);
          return;
        }
        // In Free-Roam, clicking near a landmark teleports, otherwise opens full map or fast-travels
        const rect = mmCanvas.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
        const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
        const span = state.currentBuilding ? 56.0 : 210.0;
        const wx = state.px + (nx - 0.5) * span;
        const wz = state.pz + (ny - 0.5) * span;
        let snapped = null, bestD = 26.0;
        LANDMARKS.forEach(lm => {
          const d = Math.hypot(lm.x - wx, lm.z - wz);
          if (d < bestD) { bestD = d; snapped = lm; }
        });
        if (snapped) {
          teleportToLandmark(snapped);
        } else {
          openFullMap(true);
        }
      });
    }

    function drawMiniMap(tramPose) {
      if (!mmCtx || !mmCanvas || !mapNav) return;
      syncMapFrameState(tramPose);
      mapNav.renderMinimap(mmCtx, mmCanvas.width, mmCanvas.height, _mapFrameState);
    }

    function drawCompassBar(tramPose) {
      if (!compassCtx || !compassCanvas || !mapNav) return;
      syncMapFrameState(tramPose);
      mapNav.renderCompass(compassCtx, compassCanvas.width, compassCanvas.height, _mapFrameState);
    }

    function renderFullMapNow() {
      if (!fullMapCtx || !fullMapCanvas || !mapNav) return;
      const dpr = Math.min(2.0, window.devicePixelRatio || 1.0);
      const cw = Math.max(320, Math.round(fullMapCanvas.clientWidth || 920));
      const ch = Math.max(240, Math.round(fullMapCanvas.clientHeight || 540));
      const tw = Math.round(cw * dpr);
      const th = Math.round(ch * dpr);
      if (fullMapCanvas.width !== tw || fullMapCanvas.height !== th) {
        fullMapCanvas.width = tw;
        fullMapCanvas.height = th;
      }
      fullMapView.width = tw;
      fullMapView.height = th;
      fullMapView.mode = (storyModeActive && storyStage < 3) ? 'story' : 'freeroam';
      if (typeof mapNav.clampFullMapView === 'function') {
        mapNav.clampFullMapView(fullMapView);
      }
      syncMapFrameState();
      mapNav.renderFullMap(fullMapCtx, tw, th, fullMapView, _mapFrameState);
      const zoomLbl = document.getElementById('fullMapZoomLabel');
      if (zoomLbl) zoomLbl.textContent = (fullMapView.zoom || 1.0).toFixed(1) + 'x';
    }

    // Full-Screen Map interactive zoom, drag-pan, hover tooltip, custom blue pin & Free-Roam fast travel
    if (fullMapCanvas) {
      let fmDragging = false;
      let fmMovedPx = 0;
      let fmLastX = 0;
      let fmLastY = 0;
      const hoverInfoEl = document.getElementById('fullMapHoverInfo');

      const updateFullMapHover = (clientX, clientY) => {
        if (!mapNav || typeof mapNav.hitTestFullMap !== 'function') return null;
        const rect = fullMapCanvas.getBoundingClientRect();
        const nx = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
        const ny = clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 1);
        const hit = mapNav.hitTestFullMap(nx, ny, fullMapView);
        if (hit) {
          fullMapView.hoveredId = (hit.landmark && hit.landmark.id) || (hit.poi && hit.poi.id) || (hit.building && hit.building.id) || null;
          if (hoverInfoEl) {
            const isStory = fullMapView.mode === 'story';
            if (hit.isCustomPin) {
              hoverInfoEl.textContent = '自定义蓝色标点 · 点击移除';
            } else if (hit.landmark) {
              const nm = String(hit.landmark.name || hit.landmark.id).replace(/^\d+\.\s*/, '');
              hoverInfoEl.textContent = isStory
                ? ('地标：' + nm + ' · 点击设为指引标点')
                : ('地标：' + nm + ' · 点击瞬移前往');
            } else if (hit.building) {
              const bn = hit.building.displayName || hit.building.name || hit.building.id;
              hoverInfoEl.textContent = '建筑：' + bn + ' · 点击设自定义标点';
            } else {
              hoverInfoEl.textContent = '诺克维亚坐标 (' + Math.round(hit.wx) + ', ' + Math.round(hit.wz) + ') · 点击设自定义蓝标';
            }
          }
        }
        return hit;
      };

      fullMapCanvas.addEventListener('pointerdown', e => {
        fmDragging = true;
        fmMovedPx = 0;
        fmLastX = e.clientX;
        fmLastY = e.clientY;
        try { fullMapCanvas.setPointerCapture(e.pointerId); } catch (_) {}
      });
      fullMapCanvas.addEventListener('pointermove', e => {
        if (fmDragging) {
          const dx = e.clientX - fmLastX;
          const dy = e.clientY - fmLastY;
          fmMovedPx += Math.hypot(dx, dy);
          fmLastX = e.clientX;
          fmLastY = e.clientY;
          const rect = fullMapCanvas.getBoundingClientRect();
          const worldSpan = 1360.0 / Math.max(0.6, fullMapView.zoom || 1.0);
          const scaleMPerPx = worldSpan / Math.max(240, Math.min(rect.width, rect.height));
          fullMapView.centerX -= dx * scaleMPerPx;
          fullMapView.centerZ -= dy * scaleMPerPx;
          if (mapNav && typeof mapNav.clampFullMapView === 'function') {
            mapNav.clampFullMapView(fullMapView);
          }
          renderFullMapNow();
        } else {
          updateFullMapHover(e.clientX, e.clientY);
          renderFullMapNow();
        }
      });
      const finishFmDrag = e => {
        if (!fmDragging) return;
        fmDragging = false;
        if (fmMovedPx < 6.0 && mapNav) {
          const hit = updateFullMapHover(e.clientX, e.clientY);
          if (hit) {
            if (hit.isCustomPin) {
              mapNav.clearCustomPin();
              showToast('已清除地图自定义标点', false, 1800);
              renderFullMapNow();
            } else if (fullMapView.mode !== 'story' && hit.canFastTravel && hit.landmark) {
              openFullMap(false);
              teleportToLandmark(hit.landmark);
            } else {
              const pinLabel = (hit.landmark && String(hit.landmark.name || '').replace(/^\d+\.\s*/, ''))
                || (hit.building && (hit.building.displayName || hit.building.name))
                || '自定义标点';
              mapNav.setCustomPin(hit.wx, hit.wz, pinLabel);
              audio.playCompassChime();
              showToast('📍 已在地图设立蓝标 · ' + pinLabel + ' (按 [Q] 可寻路前往)', false, 2600);
              renderFullMapNow();
            }
          }
        }
      };
      fullMapCanvas.addEventListener('pointerup', finishFmDrag);
      fullMapCanvas.addEventListener('pointercancel', () => { fmDragging = false; });
      fullMapCanvas.addEventListener('wheel', e => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.18 : (1.0 / 1.18);
        fullMapView.zoom = clamp((fullMapView.zoom || 1.0) * factor, 0.6, 4.0);
        if (mapNav && typeof mapNav.clampFullMapView === 'function') {
          mapNav.clampFullMapView(fullMapView);
        }
        renderFullMapNow();
      }, { passive: false });
    }
    const btnMapZoomIn = document.getElementById('btnMapZoomIn');
    if (btnMapZoomIn) btnMapZoomIn.addEventListener('click', () => {
      fullMapView.zoom = clamp((fullMapView.zoom || 1.0) * 1.25, 0.6, 4.0);
      renderFullMapNow();
    });
    const btnMapZoomOut = document.getElementById('btnMapZoomOut');
    if (btnMapZoomOut) btnMapZoomOut.addEventListener('click', () => {
      fullMapView.zoom = clamp((fullMapView.zoom || 1.0) / 1.25, 0.6, 4.0);
      renderFullMapNow();
    });
    const btnMapCenter = document.getElementById('btnMapCenter');
    if (btnMapCenter) btnMapCenter.addEventListener('click', () => {
      fullMapView.centerX = state.px;
      fullMapView.centerZ = state.pz;
      fullMapView.zoom = Math.max(1.2, fullMapView.zoom || 1.2);
      renderFullMapNow();
    });
    const btnMapClearPin = document.getElementById('btnMapClearPin');
    if (btnMapClearPin) btnMapClearPin.addEventListener('click', () => {
      if (mapNav && typeof mapNav.clearCustomPin === 'function') {
        mapNav.clearCustomPin();
        renderFullMapNow();
        showToast('已清除地图自定义标点', false, 1800);
      }
    });

    // Bottom Audio Player & 48-Bar Live FFT Spectrum
    const fftCanvas = document.getElementById('fftCanvas');
    const fftCtx = fftCanvas ? fftCanvas.getContext('2d') : null;
    const fftPeaks = new Float32Array(48);
    let userSeeking = false;

    if (btnPlayPause) {
      btnPlayPause.addEventListener('click', async () => {
        audio.resumeNow();
        if (storyModeActive && storyStage < 3) {
          showToast('夜的七章调查中 · 抵达「夜的第七章」落笔终场后方能奏响《夜曲》');
          return;
        }
        await audio.toggle();
      });
    }
    if (seekBar) {
      seekBar.addEventListener('pointerdown', () => { userSeeking = true; });
      seekBar.addEventListener('input', e => {
        if (timeCurEl) timeCurEl.textContent = audio.fmtTime(parseFloat(e.target.value));
      });
      seekBar.addEventListener('change', async e => {
        userSeeking = false;
        if (storyModeActive && storyStage < 3) {
          showToast('夜的七章调查中 · 抵达「夜的第七章」落笔终场后方能奏响《夜曲》');
          return;
        }
        await audio.play(parseFloat(e.target.value));
      });
    }
    const slWeather = document.getElementById('slWeather');
    const slVol = document.getElementById('slVol');
    if (slWeather) {
      slWeather.addEventListener('input', e => {
        state.weather = parseFloat(e.target.value);
        if (weatherDirector) {
          const ws = weatherDirector.update(0, state.time, state.lastCamPos, audio, state.weather / 0.82);
          syncAudioEnvironment(0.016, false, ws.params);
        } else {
          audio.setWeatherRain(state.weather);
        }
      });
    }
    if (slVol) {
      slVol.addEventListener('input', e => { audio.setVolume(parseFloat(e.target.value)); });
    }

    const introOverlay = document.getElementById('introOverlay');
    if (qaMode && introOverlay) introOverlay.classList.add('hidden');

    let unlockingAudio = false;
    function hideUnlockPillIfRunning() {
      if (audio.ctx && audio.ctx.state === 'running') {
        if (introOverlay) {
          introOverlay.style.opacity = '0';
          setTimeout(() => introOverlay.classList.add('hidden'), 420);
        }
        window.removeEventListener('pointerdown', unlockAndPlayAudio);
        window.removeEventListener('keydown', unlockAndPlayAudio);
      }
    }

    async function unlockAndPlayAudio() {
      const resumeP = audio.resumeNow();
      if (unlockingAudio) {
        await resumeP;
        hideUnlockPillIfRunning();
        return;
      }
      unlockingAudio = true;
      try {
        await Promise.all([resumeP, audio.ensureDecoded()]);
        if (audio.ctx && audio.ctx.state === 'running') {
          if (!audio.playing && !state.titleMenuActive && (!storyModeActive || storyStage >= 3)) await audio.play();
          hideUnlockPillIfRunning();
        }
      } finally {
        unlockingAudio = false;
      }
    }

    const btnEnterWorld = document.getElementById('btnEnterWorld');
    if (btnEnterWorld) btnEnterWorld.addEventListener('click', unlockAndPlayAudio);
    if (!qaMode) {
      window.addEventListener('pointerdown', unlockAndPlayAudio);
      window.addEventListener('keydown', unlockAndPlayAudio);
    }
    unlockAndPlayAudio().catch(() => {});

    function updateLyricsAndSpectrum(dt) {
      const cur = audio.getCurrentTime();
      if (seekBar && !userSeeking) seekBar.value = cur.toFixed(1);
      if (timeCurEl) timeCurEl.textContent = audio.fmtTime(cur);

      let idx = 0;
      for (let i = 0; i < LYRICS.length; i++) {
        if (cur >= LYRICS[i][0]) idx = i;
        else break;
      }
      const lCur = document.getElementById('lyricCurrent');
      const lNext = document.getElementById('lyricNext');
      if (lCur) {
        lCur.textContent = LYRICS[idx][1];
        const inChorus = audio.playing && ((cur >= 68.0 && cur <= 112.0) || (cur >= 156.0 && cur <= 218.0));
        lCur.classList.toggle('lyric-chorus', inChorus);
      }
      if (lNext) lNext.textContent = (idx + 1 < LYRICS.length) ? LYRICS[idx + 1][1] : LYRICS[0][1];

      if (fftCtx && fftCanvas) {
        const W = fftCanvas.width, H = fftCanvas.height;
        fftCtx.clearRect(0, 0, W, H);
        const bars = 48;
        const bw = W / bars;
        for (let i = 0; i < bars; i++) {
          const bin = Math.min(audio.fftData.length - 1, 1 + Math.floor(i * 1.9));
          const v = (audio.fftData[bin] || 0) / 255.0;
          const bh = Math.max(2.5, v * (H - 5));
          fftPeaks[i] = Math.max(bh, fftPeaks[i] - dt * 26.0);
          const t = i / (bars - 1);
          const r = Math.round(243 * (1 - t) + 138 * t);
          const g = Math.round(201 * (1 - t) + 188 * t);
          const b = Math.round(139 * (1 - t) + 255 * t);
          fftCtx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + (audio.playing ? 0.90 : 0.48) + ')';
          fftCtx.fillRect(i * bw + 0.8, H - bh, Math.max(1.8, bw - 1.6), bh);
          fftCtx.fillStyle = 'rgba(255, 245, 220, 0.72)';
          fftCtx.fillRect(i * bw + 0.8, H - fftPeaks[i] - 1.5, Math.max(1.8, bw - 1.6), 1.4);
        }
      }
    }

    // Preallocate generous dynamic buffer & scratch state BEFORE initial setMode(state.mode) call (no TDZ! +655k headroom over 8.14M peak)
    const dynBufRef = { buf: new Float32Array(8800000) };
    const doorOccludersScratch = [];
    const playerPosScratch = [0, 0, 0];
    const charWindScratch = [0, 0];
    const _charGroundHeightFn = (x, z) => getGroundHeight(x, z, state.py + 0.5);
    const _charInteractScratch = { type: 'door', t0to1: 0.0, handTarget: null };
    const _charUpdateInput = {
      x: 0, y: 0, z: 0,
      yaw: 0, speed: 0, sprint: false,
      mode: 'firstperson', firstPerson: true,
      seated: false, stealth: false, hiding: false, heldItem: null,
      camPos: null, camYaw: 0, camPitch: 0, dYaw: 0,
      fpReachScale: 1.0, doorPush: 0.0, indoor: false,
      rainIntensity: 0.82,
      hasWhiteRoseKeepsake: false,
      wind: charWindScratch,
      groundHeight: _charGroundHeightFn,
      interact: null
    };
    const _wiPlayerStateScratch = {
      px: 0, py: 0, pz: 0,
      yaw: 0, camYaw: 0, camPitch: 0,
      indoor: false, rainIntensity: 0, stamina: 100
    };
    const _killerCtxScratch = {
      x: 0, y: 0, z: 0,
      stealth: false, hiding: false, ravenMode: false,
      sprinting: false, lanternOn: true, inSafeZone: false, calmTimer: 0
    };

    const TRAIL_MAX = 8;
    const _trailL = new Float32Array(TRAIL_MAX * 3);
    const _trailR = new Float32Array(TRAIL_MAX * 3);
    let _trailCount = 0;
    let _trailAccum = 0.0;
    function resetWingtipTrails() {
      _trailCount = 0;
      _trailAccum = 0.0;
    }
    function updateWingtipTrails(dt, tipL, tipR) {
      if (!tipL || !tipR) return;
      if (_trailCount > 0) {
        const lastIdx = (_trailCount - 1) * 3;
        const dL = Math.hypot(tipL[0] - _trailL[lastIdx], tipL[1] - _trailL[lastIdx + 1], tipL[2] - _trailL[lastIdx + 2]);
        const dR = Math.hypot(tipR[0] - _trailR[lastIdx], tipR[1] - _trailR[lastIdx + 1], tipR[2] - _trailR[lastIdx + 2]);
        if (dL > 3.0 || dR > 3.0) {
          _trailCount = 0;
          _trailAccum = 0.0;
        }
      }
      _trailAccum += dt;
      if (_trailAccum < 0.014 && _trailCount > 0) return;
      _trailAccum = 0.0;
      if (_trailCount < TRAIL_MAX) {
        const idx = _trailCount * 3;
        _trailL[idx] = tipL[0]; _trailL[idx + 1] = tipL[1]; _trailL[idx + 2] = tipL[2];
        _trailR[idx] = tipR[0]; _trailR[idx + 1] = tipR[1]; _trailR[idx + 2] = tipR[2];
        _trailCount++;
      } else {
        _trailL.copyWithin(0, 3);
        _trailR.copyWithin(0, 3);
        const idx = (TRAIL_MAX - 1) * 3;
        _trailL[idx] = tipL[0]; _trailL[idx + 1] = tipL[1]; _trailL[idx + 2] = tipL[2];
        _trailR[idx] = tipR[0]; _trailR[idx + 1] = tipR[1]; _trailR[idx + 2] = tipR[2];
      }
      // Hard arc-length cap <= 0.85m walking backward from newest to oldest
      if (_trailCount > 1) {
        let arcL = 0.0, arcR = 0.0;
        let cutIdx = 0;
        for (let i = _trailCount - 1; i >= 1; i--) {
          const i1 = i * 3, i0 = (i - 1) * 3;
          arcL += Math.hypot(_trailL[i1] - _trailL[i0], _trailL[i1 + 1] - _trailL[i0 + 1], _trailL[i1 + 2] - _trailL[i0 + 2]);
          arcR += Math.hypot(_trailR[i1] - _trailR[i0], _trailR[i1 + 1] - _trailR[i0 + 1], _trailR[i1 + 2] - _trailR[i0 + 2]);
          if (arcL > 0.85 || arcR > 0.85) {
            cutIdx = i;
            break;
          }
        }
        if (cutIdx > 0) {
          const keep = _trailCount - cutIdx;
          _trailL.copyWithin(0, cutIdx * 3, _trailCount * 3);
          _trailR.copyWithin(0, cutIdx * 3, _trailCount * 3);
          _trailCount = keep;
        }
      }
    }
    function writeWingtipTrails(outF32, off) {
      if (state.mode !== 'raven' || _trailCount < 2) return 0;
      const stride = 18;
      const segs = _trailCount - 1;
      const need = segs * 2 * 6 * stride;
      if (outF32.length < off + need) return 0;
      let o = off;
      const emitSide = (arr) => {
        for (let i = 0; i < segs; i++) {
          const i0 = i * 3, i1 = (i + 1) * 3;
          const ax = arr[i0], ay = arr[i0 + 1], az = arr[i0 + 2];
          const bx = arr[i1], by = arr[i1 + 1], bz = arr[i1 + 2];
          const dx = bx - ax, dy = by - ay, dz = bz - az;
          const segLen = Math.hypot(dx, dy, dz);
          if (segLen > 0.35 || segLen < 1e-4) continue;
          const horizLen = Math.hypot(dx, dz) || 1.0;
          const fade = (i + 1) / _trailCount;
          const hw = 0.012 * fade;
          const px = (-dz / horizLen) * hw, pz = (dx / horizLen) * hw;
          const ao = 0.32 * fade;
          const tx = dx / segLen, ty = dy / segLen, tz = dz / segLen;
          // Independent disconnected fading wisp quad tapering to 0.0 at both tail and tip
          const t0x = ax + dx * 0.08, t0y = ay + dy * 0.08, t0z = az + dz * 0.08;
          const t1x = ax + dx * 0.92, t1y = ay + dy * 0.92, t1z = az + dz * 0.92;
          const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5, mz = (az + bz) * 0.5;
          const push = (vx, vy, vz, u, v) => {
            outF32[o] = vx; outF32[o + 1] = vy; outF32[o + 2] = vz;
            outF32[o + 3] = 0; outF32[o + 4] = 1; outF32[o + 5] = 0;
            outF32[o + 6] = tx; outF32[o + 7] = ty; outF32[o + 8] = tz; outF32[o + 9] = 1;
            outF32[o + 10] = u; outF32[o + 11] = v; outF32[o + 12] = 22; outF32[o + 13] = ao;
            outF32[o + 14] = 0.035; outF32[o + 15] = 0.040; outF32[o + 16] = 0.068; outF32[o + 17] = 0.0;
            o += stride;
          };
          push(t0x, t0y, t0z, 0.5, 0); push(mx + px, my, mz + pz, 1, 0.5); push(mx - px, my, mz - pz, 0, 0.5);
          push(mx - px, my, mz - pz, 0, 0.5); push(mx + px, my, mz + pz, 1, 0.5); push(t1x, t1y, t1z, 0.5, 1);
        }
      };
      emitSide(_trailL);
      emitSide(_trailR);
      return o - off;
    }
    function writeMorphBurstFeathers(outF32, off) {
      if (state.mode === 'raven' || !(state.ravenMorphBurstT > 0.005)) return 0;
      const stride = 18;
      const count = 24;
      if (outF32.length < off + count * 6 * stride) return 0;
      let o = off;
      const prog = clamp(1.0 - state.ravenMorphBurstT / 0.45, 0.0, 1.0);
      const fade = Math.sin(Math.PI * clamp(state.ravenMorphBurstT / 0.45, 0.0, 1.0));
      const emitV = (px, py, pz, nx, ny, nz, tx, ty, tz, u, v) => {
        outF32[o] = px; outF32[o + 1] = py; outF32[o + 2] = pz;
        outF32[o + 3] = nx; outF32[o + 4] = ny; outF32[o + 5] = nz;
        outF32[o + 6] = tx; outF32[o + 7] = ty; outF32[o + 8] = tz;
        outF32[o + 9] = 1.0;
        outF32[o + 10] = u; outF32[o + 11] = v; outF32[o + 12] = 22; outF32[o + 13] = 0.45;
        outF32[o + 14] = 0.015; outF32[o + 15] = 0.017; outF32[o + 16] = 0.025; outF32[o + 17] = 0.0;
        o += stride;
      };
      for (let pi = 0; pi < count; pi++) {
        const seed = pi * 2.399963;
        const ang = seed + prog * (3.8 + (pi % 3) * 0.9);
        const rad = (0.28 + 1.45 * prog) * (0.7 + 0.3 * ((pi * 37 % 10) / 10));
        const cy = state.py + 1.05 + (prog - 0.35) * 1.1 + Math.sin(seed * 3.1 + prog * 4.0) * 0.30;
        const cx = state.px + Math.cos(ang) * rad;
        const cz = state.pz + Math.sin(ang) * rad;
        const len = (0.06 + 0.03 * (pi % 3)) * fade;
        const wid = 0.014 * fade;
        const dirX = -Math.sin(ang), dirY = 0.45, dirZ = Math.cos(ang);
        const dl = Math.hypot(dirX, dirY, dirZ) || 1;
        const fx = dirX / dl, fy = dirY / dl, fz = dirZ / dl;
        const rx = Math.cos(ang + state.time * 5.0), ry = 0.25, rz = Math.sin(ang + state.time * 5.0);
        const rl = Math.hypot(rx, ry, rz) || 1;
        const sx = (rx / rl) * wid, sy = (ry / rl) * wid, sz = (rz / rl) * wid;
        const nx = fy * sz - fz * sy, ny = fz * sx - fx * sz, nz = fx * sy - fy * sx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        const unx = nx / nl, uny = ny / nl, unz = nz / nl;
        const p0x = cx - fx * len, p0y = cy - fy * len, p0z = cz - fz * len;
        const p1x = cx + fx * len, p1y = cy + fy * len, p1z = cz + fz * len;
        const pLx = cx - sx, pLy = cy - sy, pLz = cz - sz;
        const pRx = cx + sx, pRy = cy + sy, pRz = cz + sz;
        emitV(p0x, p0y, p0z, unx, uny, unz, fx, fy, fz, 0.5, 0);
        emitV(pRx, pRy, pRz, unx, uny, unz, fx, fy, fz, 1, 0.5);
        emitV(p1x, p1y, p1z, unx, uny, unz, fx, fy, fz, 0.5, 1);
        emitV(p0x, p0y, p0z, unx, uny, unz, fx, fy, fz, 0.5, 0);
        emitV(p1x, p1y, p1z, unx, uny, unz, fx, fy, fz, 0.5, 1);
        emitV(pLx, pLy, pLz, unx, uny, unz, fx, fy, fz, 0, 0.5);
      }
      return o - off;
    }
    const _sceneExtraScratch = {
      worldInteractions,
      killerAI,
      killerActive: false,
      playerRaven,
      writeWingtipTrails,
      writeMorphBurstFeathers
    };

    let _lastCanvasCssW = 0;
    let _lastCanvasCssH = 0;
    let _lastCanvasDpr = 0;
    function handleResize() {
      _lastCanvasCssW = canvas.clientWidth | 0;
      _lastCanvasCssH = canvas.clientHeight | 0;
      _lastCanvasDpr = window.devicePixelRatio || 1;
      if (typeof engine.resize === 'function') engine.resize();
      pendingHistoryReset = true;
    }
    window.addEventListener('resize', handleResize);
    handleResize();

    // Initialize UI immediately on Frame 0
    setMode(state.mode);
    setQuality(currentQuality, false);
    setFpsLimit(state.fpsLimit, false);
    setLanguage(state.language);
    refreshQuestSnapshot();
    syncWeatherDrawerUI();
    syncModeChrome();
    updateRegionBanner();
    const coordEl = document.getElementById('coordReadout');
    if (coordEl) coordEl.textContent = '(' + Math.round(state.px) + ', ' + Math.round(state.pz) + ')';
    drawMiniMap(safeTramPose(state.tramProgress));
    updateLyricsAndSpectrum(0.016);
    const _renderFrameParams = {};
    const _camFwdScratch = [0, 0, -1];
    const gondolaWakeScratch = [0, 0, 0, 0];
    const _chorusLightScratch = { x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, radius: 26.0 };
    const _chorusConeScratch = { x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, height: 14.5, radius: 5.8 };
    const _lastValidPose = {
      px: Number.isFinite(state.px) ? state.px : 0.0,
      py: Number.isFinite(state.py) ? state.py : 0.28,
      pz: Number.isFinite(state.pz) ? state.pz : -324.0,
      yaw: Number.isFinite(state.yaw) ? state.yaw : 0.0,
      pitch: Number.isFinite(state.pitch) ? clamp(state.pitch, -1.22, 1.22) : 0.04,
      camX: Number.isFinite(state._frameCamPos[0]) ? state._frameCamPos[0] : 0.0,
      camY: Number.isFinite(state._frameCamPos[1]) ? state._frameCamPos[1] : 1.96,
      camZ: Number.isFinite(state._frameCamPos[2]) ? state._frameCamPos[2] : -324.0,
      lookX: Number.isFinite(state._frameLookAt[0]) ? state._frameLookAt[0] : 0.0,
      lookY: Number.isFinite(state._frameLookAt[1]) ? state._frameLookAt[1] : 1.96,
      lookZ: Number.isFinite(state._frameLookAt[2]) ? state._frameLookAt[2] : -328.0,
      fovDeg: Number.isFinite(state._frameFovDeg) ? state._frameFovDeg : 62.0
    };
    let lastMs = performance.now();
    let lastRenderedMs = 0;
    let hudAccum = 0.0;

    // Compute camera pose cleanly with 3D swept wall/lintel/OBB/door collision & indoor zoom/FOV/ceiling adaptation
    function computeWalkCamera(dt) {
      return computeWalkCameraPose(state, collisionWorld, bldgIndex, WATER_Y, dt);
    }

    // Eye-level First-Person camera solver (1.68m eye height, +/-0.022m stride bob, ceiling clamp, 0.14m eye collision buffer & FP viewmodel reach probe)
    function computeFirstPersonCamera(dt) {
      const wiStCam = worldInteractions ? worldInteractions.getState() : null;
      const isBinHide = !!(state.hiding && ((state.activeHideKind === 'trash_bin') || (wiStCam && wiStCam.activeHideKind === 'trash_bin')));
      let spotYaw = state.yaw;
      if (isBinHide) {
        spotYaw = Number.isFinite(state.hideSpotYaw)
          ? state.hideSpotYaw
          : ((wiStCam && wiStCam.activeHideSpot && Number.isFinite(wiStCam.activeHideSpot.yaw)) ? wiStCam.activeHideSpot.yaw : state.yaw);
        const relYaw = Math.atan2(Math.sin(state.yaw - spotYaw), Math.cos(state.yaw - spotYaw));
        const clampedRel = clamp(relYaw, -0.96, 0.96); // +/-55 deg peep-slit head look around street-facing spotYaw
        state.yaw = spotYaw + clampedRel;
      }
      const yaw = Number.isFinite(state.yaw) ? state.yaw : 0.0;
      const pitch = clamp(Number.isFinite(state.pitch) ? state.pitch : 0.0, isBinHide ? -0.32 : (state.hiding ? -0.55 : -1.22), isBinHide ? 0.36 : (state.hiding ? 0.55 : 1.22));
      state.pitch = pitch;
      const fwdX = Math.sin(yaw), fwdZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw), rightZ = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);

      const isIndoor = !!state.currentBuilding;
      state.indoorBlend += ((isIndoor ? 1.0 : 0.0) - state.indoorBlend) * Math.min(1.0, (dt || 0.016) * 5.0);
      state.smoothFovDeg += ((state.baseFovDeg || 62.0) - state.smoothFovDeg) * Math.min(1.0, (dt || 0.016) * 8.0);

      const targetCrouch = (state.stealth && !state.seated && !state.hiding) ? (state.darkRunning ? 0.30 : 1.0) : 0.0;
      state.stealthCrouchBlend = lerp(state.stealthCrouchBlend || 0.0, targetCrouch, Math.min(1.0, (dt || 0.016) * 9.5));

      const safeSpeed = Number.isFinite(state.speed) ? state.speed : 0.0;
      const safeWalkPhase = Number.isFinite(state.walkPhase) ? state.walkPhase : 0.0;
      const moveAlpha = clamp(safeSpeed / 5.5, 0.0, 1.0);
      const bobScale = lerp(1.0, 0.52, state.stealthCrouchBlend);
      const strideBobY = safeSpeed > 0.25
        ? Math.sin(safeWalkPhase * 2.0) * 0.022 * moveAlpha * bobScale
        : Math.sin((Number.isFinite(state.time) ? state.time : 0.0) * 1.45) * 0.004;

      let eyeX = state.px;
      let eyeZ = state.pz;
      let rawEyeY = state.py + lerp(1.68, 1.24, state.stealthCrouchBlend) + strideBobY;
      if (isBinHide) {
        // Position 1P peep-slit camera right at the front cracked-lid lip looking outward along street-facing spotYaw!
        eyeX = state.px + Math.sin(spotYaw) * 0.38;
        eyeZ = state.pz - Math.cos(spotYaw) * 0.38;
        rawEyeY = state.py + 1.08;
      } else if (state.hiding) {
        rawEyeY = state.py + 1.46;
      } else if (state.seated) {
        const seatY = (wiStCam && wiStCam.activeSeat) ? (wiStCam.activeSeat.y + wiStCam.activeSeat.seatHeight + 0.70) : (state.py + 1.15);
        rawEyeY = seatY + Math.sin(state.time * 1.45) * 0.003;
      }

      // Vertical sweep against lintels/overhangs with 0.14m eye radius buffer
      const chestY = isBinHide ? (state.py + 0.90) : (state.py + lerp(1.25, 0.96, state.stealthCrouchBlend));
      const vertT = collisionWorld.sweepCameraRay(eyeX, chestY, eyeZ, eyeX, rawEyeY, eyeZ, 0.14);
      let eyeY = vertT < 1.0 ? lerp(chestY, rawEyeY, Math.max(0.0, vertT - 0.02)) : rawEyeY;

      // Eye-level horizontal collision buffer (~0.16m) against walls, closed doors, OBBs (shelves/paintings/piano/tram)
      const eyeCol = collisionWorld.resolveCircle(eyeX, eyeY - 0.16, eyeZ, 0.16, 0.36);
      if (eyeCol.hit) {
        const pushDist = Math.hypot(eyeCol.x - eyeX, eyeCol.z - eyeZ);
        if (pushDist > 1e-4 && pushDist < 2.4) {
          const eyeGround = bldgIndex.findBuildingAt(eyeCol.x, state.py + 0.5, eyeCol.z)
            ? state.py
            : safeWalkableY(eyeCol.x, eyeCol.z, state.py + 0.5);
          if (eyeGround > WATER_Y + 0.1) {
            eyeX = eyeCol.x;
            eyeZ = eyeCol.z;
          }
        }
      }

      // Direct eye-vs-NPC head clearance guard (>= 0.82m from any humanoid NPC head!)
      if (npcManager) {
        const nList = (typeof npcManager.getColliders === 'function')
          ? npcManager.getColliders()
          : (typeof npcManager.getNPCs === 'function' ? npcManager.getNPCs() : null);
        if (Array.isArray(nList)) {
          for (let i = 0; i < nList.length; i++) {
            const nc = nList[i];
            if (!nc) continue;
            const rawR = nc.r !== undefined ? nc.r : (nc.radius !== undefined ? nc.radius : 0.44);
            if (nc.isCat || nc.kind === 'cat' || (nc.id && String(nc.id).indexOf('cat_') === 0) || rawR < 0.22) continue;
            const ny = nc.y0 !== undefined ? nc.y0 : (nc.y !== undefined ? nc.y : state.py);
            if (Math.abs(state.py - ny) > 1.85) continue;
            const req = Math.max(0.86, rawR + 0.36);
            const dx = eyeX - nc.x;
            const dz = eyeZ - nc.z;
            const d2 = dx * dx + dz * dz;
            if (d2 < req * req) {
              const d = Math.sqrt(d2);
              const ux = d > 1e-5 ? dx / d : -fwdX;
              const uz = d > 1e-5 ? dz / d : -fwdZ;
              eyeX = nc.x + ux * req;
              eyeZ = nc.z + uz * req;
            }
          }
        }
      }

      // Forward short-ray 0.18m buffer (0.13m radius) so nearPlane=0.055m never clips adjacent props/walls (skipped inside trash-bin peep slit)
      if (!isBinHide) {
        const fwdBufT = collisionWorld.sweepCameraRay(
          eyeX, eyeY, eyeZ,
          eyeX + fwdX * cp * 0.18, eyeY + sp * 0.18, eyeZ + fwdZ * cp * 0.18,
          0.13
        );
        if (fwdBufT < 1.0) {
          const backOff = (1.0 - fwdBufT) * 0.18;
          eyeX -= fwdX * cp * backOff;
          eyeY -= sp * backOff;
          eyeZ -= fwdZ * cp * backOff;
        }
      }

      // Indoor ceiling/floor clamp & outdoor floor clamp
      let camBldg = bldgIndex.findBuildingAt(eyeX, eyeY, eyeZ) || state.currentBuilding;
      if (camBldg) {
        const ceilLimit = camBldg.oy + (camBldg.b.interiorHeight || 4.0) - 0.18;
        if (eyeY > ceilLimit) eyeY = Math.max(state.py + 0.90, ceilLimit);
        const indoorFloor = camBldg.oy + 0.55;
        if (eyeY < indoorFloor) eyeY = indoorFloor;
      } else {
        const groundFloor = Math.max(WATER_Y + 0.72, safeWalkableY(eyeX, eyeZ, state.py + 0.5) + 0.55);
        if (eyeY < groundFloor) eyeY = groundFloor;
      }

      // Viewmodel forward/right pullback probe (upper & lower lantern rays -> fpReachScale in [0.45, 1.0])
      const tLanHi = collisionWorld.sweepCameraRay(
        eyeX, eyeY - 0.08, eyeZ,
        eyeX + rightX * 0.25 + fwdX * cp * 0.48,
        eyeY - 0.08 + sp * 0.36,
        eyeZ + rightZ * 0.25 + fwdZ * cp * 0.48,
        0.11
      );
      const tLanLo = collisionWorld.sweepCameraRay(
        eyeX, eyeY - 0.26, eyeZ,
        eyeX + rightX * 0.25 + fwdX * cp * 0.48,
        eyeY - 0.26 + sp * 0.36,
        eyeZ + rightZ * 0.25 + fwdZ * cp * 0.48,
        0.11
      );
      const tLan = Math.min(tLanHi, tLanLo);
      const tFwd = collisionWorld.sweepCameraRay(
        eyeX, eyeY, eyeZ,
        eyeX + fwdX * cp * 0.48,
        eyeY + sp * 0.48,
        eyeZ + fwdZ * cp * 0.48,
        0.10
      );
      state.fpReachScale = clamp(Math.min(tLan, tFwd), 0.45, 1.0);

      const lookDist = 4.0;
      const shake01 = state._lanternShake01 || 0.0;
      let sYaw = yaw, sPitch = pitch;
      if (shake01 > 0.005) {
        const st = state.time || 0;
        sYaw += (Math.sin(st * 47.0) * 0.65 + Math.cos(st * 53.3) * 0.35) * 0.012 * shake01;
        sPitch = clamp(sPitch + (Math.cos(st * 44.5) * 0.60 + Math.sin(st * 56.1) * 0.40) * 0.012 * shake01, -1.25, 1.25);
      }
      const sCp = Math.cos(sPitch), sSp = Math.sin(sPitch);
      const lookX = eyeX + Math.sin(sYaw) * sCp * lookDist;
      const lookY = eyeY + sSp * lookDist;
      const lookZ = eyeZ - Math.cos(sYaw) * sCp * lookDist;

      return { camX: eyeX, camY: eyeY, camZ: eyeZ, lookX, lookY, lookZ, fovDeg: state.smoothFovDeg, camBldg };
    }

    // 《夜曲》 225.01s (03:45) Full-Track Verse/Chorus-Synced Cinematic Auto-Tour Choreography
    function computeCinemaShot(mt) {
      const songDur = audio.duration || DEFAULT_AUDIO_DURATION;
      const t = ((mt % songDur) + songDur) % songDur;
      const ease = (u) => {
        const c = clamp(u, 0.0, 1.0);
        return c * c * (3.0 - 2.0 * c);
      };
      const canalX = (z) => (typeof N.canalCenterX === 'function' ? N.canalCenterX(z) : (-72.0 - 16.0 * Math.sin(z * 0.012) - 0.00085 * z * z));

      let shotIdx = 0;
      let camX = 0, camY = 3, camZ = 24, lookX = 0, lookY = 4, lookZ = 0, fovDeg = 54;

      const cathBldg = bldgIndex && bldgIndex.byId ? bldgIndex.byId['cathedral'] : null;
      const cathX = cathBldg ? cathBldg.ox : 0.0;
      const cathZ = cathBldg ? cathBldg.oz : -78.8;
      const cathHalfD = (cathBldg && cathBldg.b && cathBldg.b.depth) ? cathBldg.b.depth * 0.5 : 19.0;

      if (t < 22.0) {
        // Shot 0 (0–22s, Intro Guitar & Hum): Slow low-angle crane rising across wet Plaza toward Cathedral Rose Window & Rose Fountain
        shotIdx = 0;
        const s = ease(t / 22.0);
        camX = lerp(-8.4, 5.2, s);
        camY = lerp(1.30, 5.5, s);
        camZ = lerp(31.5, 15.8, s);
        lookX = lerp(rosePos2[0], cathX, s * 0.65);
        lookY = lerp(rosePos2[1] + 1.15, 11.6, s);
        lookZ = lerp(rosePos2[2], cathZ + cathHalfD, s);
        fovDeg = lerp(56, 51, s);
      } else if (t < 46.0) {
        // Shot 1 (22–46s, Verse 1): Canal Bridge & Bobbing Gondola lantern glide with smooth parallax over water reflections
        shotIdx = 1;
        const s = ease((t - 22.0) / 24.0);
        const z = lerp(29.0, -26.0, s);
        const arc = Math.sin(s * Math.PI);
        camX = canalX(z) + lerp(2.0, 5.2, s);
        camY = 2.3 + 3.5 * arc;
        camZ = z;
        const lookAheadZ = z - 14.0;
        lookX = canalX(lookAheadZ) - 1.2 * (1.0 - s);
        lookY = 0.65 + 1.1 * arc;
        lookZ = lookAheadZ;
        fovDeg = 54;
      } else if (t < 68.0) {
        // Shot 2 (46–68s, Pre-Chorus 1): Sweeping approach through open Cathedral Portal into candlelit Nave & stained-glass vault
        shotIdx = 2;
        const u = (t - 46.0) / 22.0;
        const s = ease(u);
        const cathDoor = doorRuntime.doors.find(d => d.id === 'door_cathedral_main');
        if (cathDoor && !cathDoor.qaPinned) {
          cathDoor.target = 1.0;
          if (u > 0.12 && cathDoor.open < 0.88) {
            cathDoor.open = 1.0;
            doorRuntime.doorStates[cathDoor.id] = 1.0;
            updateDoorDynamics(cathDoor);
          }
        }
        camX = lerp(cathX + 0.55, cathX - 0.35, s);
        camY = lerp(2.75, 4.6, s);
        camZ = lerp(cathZ + cathHalfD + 8.0, cathZ + 1.0, s);
        lookX = cathX;
        lookY = lerp(4.1, 8.6, s);
        lookZ = lerp(cathZ - 1.0, cathZ - cathHalfD + 2.0, s);
        fovDeg = lerp(54, 58, s);
      } else if (t < 92.0) {
        // Shot 3 (68–92s, Chorus 1 Pt.1): Chopin Piano Rotunda sweeping orbit around glowing grand piano & swirling white rose petals
        shotIdx = 3;
        const u = (t - 68.0) / 24.0;
        const pGround = pianoCenter[1];
        if (u < 0.78) {
          const s = ease(u / 0.78);
          const ang = lerp(Math.PI * 0.48, -Math.PI * 1.45, s);
          const rad = lerp(5.5, 6.4, Math.sin(s * Math.PI));
          camX = pianoCenter[0] + Math.cos(ang) * rad;
          camZ = pianoCenter[2] + Math.sin(ang) * rad;
          camY = pGround + lerp(1.35, 2.85, Math.sin(s * Math.PI));
          fovDeg = lerp(50, 53, s);
        } else {
          const s = ease((u - 0.78) / 0.22);
          const ang = Math.PI * 0.52;
          const rad = lerp(6.4, 14.2, s);
          camX = pianoCenter[0] + Math.cos(ang) * rad;
          camZ = pianoCenter[2] + Math.sin(ang) * rad;
          camY = pGround + lerp(1.6, 4.0, s);
          fovDeg = lerp(53, 56, s);
        }
        lookX = pianoCenter[0];
        lookY = pGround + 1.05;
        lookZ = pianoCenter[2];
        state.roseBurst = Math.max(state.roseBurst, 0.75);
      } else if (t < 112.0) {
        // Shot 4 (92–112s, Chorus 1 Pt.2): Black Glass Conservatory exterior-to-glasshouse white rose view (clear of glass dome)
        shotIdx = 4;
        const s = ease((t - 92.0) / 20.0);
        const consDoor = doorRuntime.doors.find(d => d.id === 'door_conservatory_main');
        if (consDoor && !consDoor.qaPinned) {
          consDoor.target = 1.0;
        }
        const cb = N.CONSERVATORY_BOUNDS || { cx: -50, cz: -265 };
        camX = lerp(cb.cx + 22.0, cb.cx + 15.0, s);
        camY = lerp(2.35, 3.85, s);
        camZ = lerp(cb.cz + 28.0, cb.cz + 18.0, s);
        lookX = rosePos1[0];
        lookY = lerp(rosePos1[1] + 1.6, rosePos1[1] + 1.15, s);
        lookZ = rosePos1[2];
        fovDeg = lerp(53, 48, s);
      } else if (t < 134.0) {
        // Shot 5 (112–134s, Interlude / Verse 2 Breakdown): Open Palazzo Cafe doorway glide into warm fireplace interior
        shotIdx = 5;
        const u = (t - 112.0) / 22.0;
        const s = ease(u);
        const cafeDoor = doorRuntime.doors.find(d => d.buildingId === 'palazzo_0') || doorRuntime.doors[0];
        if (cafeDoor) {
          const cafeBldg = bldgIndex.byId[cafeDoor.buildingId];
          if (!cafeDoor.qaPinned) {
            cafeDoor.target = 1.0;
            if (u > 0.08 && cafeDoor.open < 0.88) {
              cafeDoor.open = 1.0;
              doorRuntime.doorStates[cafeDoor.id] = 1.0;
              updateDoorDynamics(cafeDoor);
            }
          }
          const baseY = cafeBldg ? cafeBldg.oy : 0.08;
          camX = lerp(cafeDoor.cx + cafeDoor.outX * 4.4, cafeDoor.cx - cafeDoor.outX * 2.1, s);
          camZ = lerp(cafeDoor.cz + cafeDoor.outZ * 4.4, cafeDoor.cz - cafeDoor.outZ * 2.1, s);
          camY = baseY + lerp(1.72, 1.58, s);
          lookX = cafeDoor.cx - cafeDoor.outX * 5.0;
          lookZ = cafeDoor.cz - cafeDoor.outZ * 5.0;
          lookY = baseY + lerp(1.52, 1.42, s);
          fovDeg = lerp(52, 55, s);
        }
      } else if (t < 156.0) {
        // Shot 6 (134–156s, Verse 2 Full Beat): Raven Woods misty nocturnal canopy & perched/circling ravens
        shotIdx = 6;
        const s = ease((t - 134.0) / 22.0);
        const lmWoods = findLandmark(LANDMARKS, 'woods');
        const wx = lmWoods.x, wz = lmWoods.z;
        const wy = safeWalkableY(wx, wz);
        camX = lerp(wx - 15.5, wx + 11.5, s);
        camZ = lerp(wz + 17.5, wz - 7.5, s);
        camY = Math.max(safeWalkableY(camX, camZ) + 1.8, wy + lerp(3.4, 6.2, s));
        lookX = wx + lerp(-2.0, 2.5, s);
        lookY = wy + lerp(2.8, 3.6, s);
        lookZ = wz + lerp(1.5, -2.5, s);
        fovDeg = lerp(55, 52, s);
      } else if (t < 178.0) {
        // Shot 7 (156–178s, Chorus 2 Pt.1): Vintage Midnight Tram crossing canal bridge & wet street reflections
        shotIdx = 7;
        const s = ease((t - 156.0) / 22.0);
        const tp = safeTramPose(state.tramProgress);
        const ang = tp.yaw + lerp(-0.62, 0.48, s);
        const dist = lerp(9.4, 11.2, Math.sin(s * Math.PI));
        camX = tp.x - Math.sin(ang) * dist;
        camZ = tp.z + Math.cos(ang) * dist;
        camY = Math.max(safeWalkableY(camX, camZ) + 1.5, tp.y + lerp(2.8, 4.4, s));
        lookX = tp.x;
        lookY = tp.y + 1.85;
        lookZ = tp.z;
        fovDeg = lerp(54, 51, s);
      } else if (t < 198.0) {
        // Shot 8 (178–198s, Chorus 2 Pt.2 / Bridge): Hilltop Cemetery mist, Weeping Angel & Mausoleum Crypt
        shotIdx = 8;
        const s = ease((t - 178.0) / 20.0);
        const mausDoor = doorRuntime.doors.find(d => d.id === 'door_mausoleum_main');
        if (mausDoor && !mausDoor.qaPinned) {
          mausDoor.target = 1.0;
        }
        const cemGround = cemeteryPos[1];
        camX = lerp(cemeteryPos[0] - 28.0, cemeteryPos[0] - 12.0, s);
        camZ = lerp(cemeteryPos[2] + 22.0, cemeteryPos[2] + 16.0, s);
        camY = Math.max(safeWalkableY(camX, camZ) + 1.4, cemGround + lerp(2.1, 6.2, s));
        lookX = lerp(cemeteryPos[0], cemeteryPos[0] + 3.2, s);
        lookY = cemGround + lerp(3.4, 3.9, s);
        lookZ = lerp(cemeteryPos[2], cemeteryPos[2] - 3.2, s);
        fovDeg = lerp(50, 54, s);
      } else if (t < 213.0) {
        // Shot 9 (198–213s, Final Chorus Peak): Harbor Pier, Lighthouse sweeping beacon & Wharf reflections
        shotIdx = 9;
        const s = ease((t - 198.0) / 15.0);
        const lh = N.LIGHTHOUSE_POS || [-145.0, 29.0, 355.0];
        camX = lerp(lh[0] - 24.0, lh[0] + 16.0, s);
        camY = lerp(5.0, 9.2, s);
        camZ = lerp(lh[2] + 26.0, lh[2] + 14.0, s);
        lookX = lerp(lh[0] - 8.0, lh[0], s * 0.78);
        lookY = lerp(2.8, 8.8, s);
        lookZ = lerp(lh[2] + 4.0, lh[2], s);
        fovDeg = 55;
        state.roseBurst = Math.max(state.roseBurst, 0.75);
      } else {
        // Shot 10 (213–225.01s, Outro Piano/Guitar Fade): High lyrical glide across Chopin Rotunda & Rose Fountain toward Cathedral spire
        shotIdx = 10;
        const s = ease((t - 213.0) / Math.max(1.0, songDur - 213.0));
        camX = lerp(38.0, 7.5, s);
        camY = lerp(13.5, 7.8, s);
        camZ = lerp(-38.0, 34.0, s);
        lookX = lerp(pianoCenter[0] * 0.35, 0.0, s);
        lookY = lerp(3.2, 4.8, s);
        lookZ = lerp(rosePos2[2], -8.0, s);
        fovDeg = lerp(56, 52, s);
        state.roseBurst = Math.max(state.roseBurst, 0.65);
      }

      return { shotIdx, camX, camY, camZ, lookX, lookY, lookZ, fovDeg };
    }

    function updateCharacterController(dt, wdParams, isFirstPersonExplicit) {
      if (!character || typeof character.update !== 'function') return;
      const isFP = (isFirstPersonExplicit !== undefined) ? !!isFirstPersonExplicit : computeIsFirstPerson(state);
      if (state.currentBuilding) {
        charWindScratch[0] = 0.0;
        charWindScratch[1] = 0.0;
      } else if (wdParams && wdParams.windVec) {
        charWindScratch[0] = wdParams.windVec[0] * 0.16;
        charWindScratch[1] = wdParams.windVec[1] * 0.16;
      } else {
        const wMag = 0.35 + state.weather * 0.65;
        charWindScratch[0] = Math.cos(state.time * 0.32) * wMag;
        charWindScratch[1] = Math.sin(state.time * 0.24) * wMag;
      }
      let doorPush = 0.0;
      if (state.doorInteract) {
        const dt01 = clamp(state.doorInteract.t0to1 || 0, 0, 1);
        const sUp = clamp(dt01 / 0.25, 0, 1);
        const sDn = clamp((dt01 - 0.75) / 0.25, 0, 1);
        doorPush = (sUp * sUp * (3 - 2 * sUp)) * (1 - sDn * sDn * (3 - 2 * sDn));
        _charInteractScratch.t0to1 = state.doorInteract.t0to1;
        _charInteractScratch.handTarget = state.doorInteract.handTarget;
        _charUpdateInput.interact = _charInteractScratch;
      } else {
        _charUpdateInput.interact = null;
      }
      _charUpdateInput.x = state.px;
      _charUpdateInput.y = state.py;
      _charUpdateInput.z = state.pz;
      _charUpdateInput.yaw = state.yaw;
      _charUpdateInput.speed = state.speed;
      _charUpdateInput.sprint = state.isSprinting;
      _charUpdateInput.mode = state.mode;
      _charUpdateInput.firstPerson = isFP;
      _charUpdateInput.seated = !!state.seated;
      _charUpdateInput.stealth = !!state.stealth;
      _charUpdateInput.lanternStealth = !!state.stealth;
      _charUpdateInput.lanternDimmed = !!state.stealth;
      _charUpdateInput.hiding = !!state.hiding;
      _charUpdateInput.heldItem = worldInteractions ? worldInteractions.getState().heldItem : null;
      _charUpdateInput.camPos = state._frameCamPos;
      _charUpdateInput.camYaw = state.yaw;
      _charUpdateInput.camPitch = state.pitch;
      _charUpdateInput.dYaw = state.dYaw;
      _charUpdateInput.fpReachScale = state.fpReachScale;
      _charUpdateInput.doorPush = doorPush;
      _charUpdateInput.indoor = !!state.currentBuilding;
      _charUpdateInput.rainIntensity = state.currentBuilding ? 0.0 : (wdParams ? wdParams.rainDensity : state.weather);
      _charUpdateInput.hasWhiteRoseKeepsake = hasWhiteRoseKeepsake;
      character.update(dt, _charUpdateInput);
    }

    function frame(nowMs) {
      if (state.fpsLimit > 0 && (!qaMode || state._fpsLimitExplicit) && lastRenderedMs > 0) {
        const minInterval = (1000.0 / state.fpsLimit) - 1.5;
        if (nowMs - lastRenderedMs < minInterval) {
          requestAnimationFrame(frame);
          return;
        }
      }
      lastRenderedMs = nowMs;
      const rawDeltaSec = Number.isFinite(nowMs - lastMs) ? (nowMs - lastMs) * 0.001 : 0.016;
      const rawDt = Math.min(0.05, Math.max(0.001, rawDeltaSec));
      lastMs = Number.isFinite(nowMs) ? nowMs : performance.now();
      const isSimPaused = !!(state.paused || activeModal === 'pause' || (activeModal === 'settings' && state._settingsReturnToPause));
      const dt = isSimPaused ? 0.0 : rawDt;
      if (!Number.isFinite(state.time)) state.time = 0.0;
      if (!Number.isFinite(state.fpsSmooth)) state.fpsSmooth = 60.0;
      state.time += dt;
      state.fpsSmooth = state.fpsSmooth * 0.92 + (1.0 / rawDt) * 0.08;
      if (storyModeActive && !isSimPaused && !state.titleMenuActive && state.killerCapturedTimer <= 0 && !state.injured) {
        _periodicSaveAccum += dt;
        if (_periodicSaveAccum >= 20.0) {
          _periodicSaveAccum = 0.0;
          saveGameProgress('periodic_autosave', { silent: true });
        }
      }
      state.roseBurst = Math.max(0.0, state.roseBurst - dt * 0.30);
      if (state.transientAlertTimer > 0) {
        state.transientAlertTimer = Math.max(0.0, state.transientAlertTimer - dt);
      }

      if (state.bellRingEnergy > 0.0005) {
        state.bellRingEnergy *= Math.exp(-dt * 0.65);
        if (state.bellRingEnergy < 0.001) state.bellRingEnergy = 0.0;
        state.bellRingPhase += dt * 3.1;
      }
      if (state.pianoKeyStates) {
        const keyDecay = Math.exp(-dt * 7.5);
        for (let ki = 0; ki < 88; ki++) {
          if (state.pianoKeyStates[ki] > 0.001) {
            state.pianoKeyStates[ki] *= keyDecay;
            if (state.pianoKeyStates[ki] < 0.002) state.pianoKeyStates[ki] = 0.0;
          }
        }
      }

      audio.updateFFT(dt, state.time);
      updateDoors(dt);

      state.tramProgress = (state.tramProgress + dt * 0.0105) % 1.0;
      updateRavens(ravens, dt, state.time, state.px, state.pz);

      // Sanitize player coordinates/angles BEFORE simulation so NaN/Inf can never enter movement or camera math
      if (!Number.isFinite(state.px) || !Number.isFinite(state.py) || !Number.isFinite(state.pz)) {
        state.px = _lastValidPose.px;
        state.py = _lastValidPose.py;
        state.pz = _lastValidPose.pz;
        state.vx = 0;
        state.vz = 0;
        state.speed = 0;
        pendingHistoryReset = true;
      }
      if (!Number.isFinite(state.vx)) state.vx = 0;
      if (!Number.isFinite(state.vz)) state.vz = 0;
      if (!Number.isFinite(state.speed)) state.speed = 0;
      if (!Number.isFinite(state.walkPhase)) state.walkPhase = 0;
      if (!Number.isFinite(state.indoorBlend)) state.indoorBlend = state.currentBuilding ? 1.0 : 0.0;
      if (!Number.isFinite(state.smoothFovDeg)) state.smoothFovDeg = state.baseFovDeg || 62.0;
      if (!Number.isFinite(state.stealthCrouchBlend)) state.stealthCrouchBlend = state.stealth ? 1.0 : 0.0;
      if (!Number.isFinite(state.smoothCamDist)) state.smoothCamDist = state.camDist || 7.6;
      if (!Number.isFinite(state.tramProgress)) state.tramProgress = 0.015;
      if (!Number.isFinite(state.gondolaT)) state.gondolaT = 0.0;
      if (!Number.isFinite(state.yaw)) {
        state.yaw = _lastValidPose.yaw;
        state._prevYaw = _lastValidPose.yaw;
        pendingHistoryReset = true;
      }
      if (!Number.isFinite(state.pitch)) {
        state.pitch = _lastValidPose.pitch;
        pendingHistoryReset = true;
      } else {
        state.pitch = clamp(state.pitch, -1.22, 1.22);
      }

      const fwdX = Math.sin(state.yaw), fwdZ = -Math.cos(state.yaw);
      const rightX = Math.cos(state.yaw), rightZ = Math.sin(state.yaw);

      const modalBlocked = !!activeModal;
      const inF = modalBlocked ? 0 : ((keys['w'] || keys['arrowup'] ? 1 : 0) - (keys['s'] || keys['arrowdown'] ? 1 : 0));
      const inR = modalBlocked ? 0 : ((keys['d'] || keys['arrowright'] ? 1 : 0) - (keys['a'] || keys['arrowleft'] ? 1 : 0));

      const rawDyYaw = state.yaw - (Number.isFinite(state._prevYaw) ? state._prevYaw : state.yaw);
      const dyYaw = Number.isFinite(rawDyYaw) ? Math.atan2(Math.sin(rawDyYaw), Math.cos(rawDyYaw)) : 0.0;
      if (Math.abs(dyYaw) > 0.45) pendingHistoryReset = true;
      state.dYaw = dt > 1e-5 ? clamp(dyYaw / dt, -10.0, 10.0) : 0.0;
      state._prevYaw = state.yaw;

      let camX, camY, camZ, lookX, lookY, lookZ;
      let fovDeg = state.fovDeg;
      state.hidePlayer = false;

      if (state.killerCapturedTimer > 0) {
        state.killerCapturedTimer = Math.max(0.0, state.killerCapturedTimer - dt);
        state.speed = 0;
        state.hidePlayer = false;
        const kStCap = killerAI ? killerAI.getState() : null;
        if (kStCap) {
          const kYaw = kStCap.yaw || 0;
          camX = kStCap.x + Math.sin(kYaw) * 1.15;
          camY = kStCap.y + 1.72;
          camZ = kStCap.z - Math.cos(kYaw) * 1.15;
          lookX = kStCap.x;
          lookY = kStCap.y + 1.88;
          lookZ = kStCap.z;
          fovDeg = 46;
        } else {
          camX = state.px; camY = state.py + 1.65; camZ = state.pz;
          lookX = state.px + fwdX; lookY = state.py + 1.65; lookZ = state.pz + fwdZ;
          fovDeg = 48;
        }
        if (state.killerCapturedTimer <= 0.0001) {
          const curChap = cachedQuestState ? Math.max(1, Math.min(7, cachedQuestState.actIndex || 1)) : 1;
          const cp = (N.CHAPTER_CHECKPOINTS && N.CHAPTER_CHECKPOINTS[curChap]) || { x: 0.0, y: 0.28, z: -324.0, yaw: 0.0 };
          state.px = cp.x;
          state.pz = cp.z;
          state.py = getGroundHeight(cp.x, cp.z, (cp.y || 0) + 0.5);
          state.yaw = cp.yaw !== undefined ? cp.yaw : 0.0;
          state._prevYaw = state.yaw;
          state.stealth = false;
          state.stealthSlipTimer = 0.0;
          state.hiding = false;
          state.activeHideKind = null;
          state.hideSpotYaw = null;
          state.seated = false;
          state.stamina = 100.0;
          state.staminaExhausted = false;
          state._exertionBreathTimer = 0.0;
          state.adrenalinePulse = 0.0;
          if (storyModeActive) storyStage = 1;
          audio.stopStage2HorrorAudio();
          if (killerAI && typeof killerAI.resetForChapter === 'function') {
            killerAI.resetForChapter(curChap, { playerPos: [state.px, state.py, state.pz] });
          }
          setMode('firstperson');
          pendingHistoryReset = true;
          showToast('惊险脱身 · 已回到第 ' + curChap + ' 章安全检查点');
        }
      } else if (state.titleMenuActive) {
        state.hidePlayer = true;
        state.speed = 0;
        state.currentBuilding = null;
        state.indoorBlend = 0.0;
        const menuAng = state.time * 0.065 - 0.55;
        const menuRad = 54.0 + Math.sin(state.time * 0.12) * 6.0;
        camX = Math.sin(menuAng) * menuRad;
        camZ = -18.0 + Math.cos(menuAng) * menuRad;
        camY = 13.5 + Math.sin(state.time * 0.18) * 2.2;
        lookX = -6.0 + Math.sin(menuAng * 0.5) * 14.0;
        lookY = 5.2;
        lookZ = -48.0;
        fovDeg = 52;
      } else if (state.openingCutscene && state.openingCutscene.active) {
        state.openingCutscene.time += dt;
        const oc = state.openingCutscene;
        const ocT = oc.time;
        state.speed = 0;
        state.currentBuilding = null;
        state.indoorBlend = 0.0;
        if (ocT >= oc.duration) {
          skipOpeningCutscene(false);
          const cam = computeFirstPersonCamera(dt);
          camX = cam.camX; camY = cam.camY; camZ = cam.camZ;
          lookX = cam.lookX; lookY = cam.lookY; lookZ = cam.lookZ;
          fovDeg = cam.fovDeg;
        } else {
          const eyeX = state.px;
          const eyeY = state.py + 1.68;
          const eyeZ = state.pz;
          const eyeLookX = eyeX + Math.sin(state.yaw) * 10.0;
          const eyeLookY = eyeY + Math.sin(state.pitch) * 10.0;
          const eyeLookZ = eyeZ - Math.cos(state.yaw) * 10.0;
          if (oc.kind === 'story') {
            // Peaceful Golden Dusk opening at North City Gate: zero opening lightning strikes or thunderclaps.
            // 6.2s 3D descending spiral orbital camera around North City Gatehouse (verified 0-collision against twin towers/guardhouse/braziers) blending seamlessly into 1P eye!
            const gateCX = state.px;
            const gateCZ = state.pz + 4.0;
            const gateY = state.py;
            const p = clamp(ocT / 4.4, 0.0, 1.0);
            const s = p * p * (3.0 - 2.0 * p);
            const orbAng = lerp(1.55, -0.45, s);
            const orbRad = lerp(18.5, 5.6, s);
            const rawCamX = gateCX + Math.sin(orbAng) * orbRad;
            const rawCamY = gateY + lerp(12.5, 2.35, s);
            const rawCamZ = gateCZ + Math.cos(orbAng) * orbRad;
            const rawLookX = gateCX - lerp(0.5, 1.2, s);
            const rawLookY = gateY + lerp(5.2, 1.78, s);
            const rawLookZ = state.pz - lerp(11.0, 9.0, s);
            const b = clamp((ocT - 4.4) / 1.8, 0.0, 1.0);
            const bs = b * b * (3.0 - 2.0 * b);
            camX = lerp(rawCamX, eyeX, bs);
            camY = lerp(rawCamY, eyeY, bs);
            camZ = lerp(rawCamZ, eyeZ, bs);
            lookX = lerp(rawLookX, eyeLookX, bs);
            lookY = lerp(rawLookY, eyeLookY, bs);
            lookZ = lerp(rawLookZ, eyeLookZ, bs);
            fovDeg = lerp(52.0, state.baseFovDeg || 62.0, bs);
            state.hidePlayer = b > 0.62;
          } else {
            // Free-Roam 3.6s gentle crane glide over wet Piazza into 1P eye
            const u = clamp(ocT / 3.6, 0.0, 1.0);
            const us = u * u * (3.0 - 2.0 * u);
            const backX = -Math.sin(state.yaw);
            const backZ = Math.cos(state.yaw);
            const sideX = Math.cos(state.yaw);
            const sideZ = Math.sin(state.yaw);
            const pull = lerp(14.5, 0.0, us);
            const sway = Math.sin((1.0 - us) * 1.45) * 5.2 * (1.0 - us);
            camX = eyeX + backX * pull + sideX * sway;
            camY = eyeY + lerp(7.0, 0.0, us);
            camZ = eyeZ + backZ * pull + sideZ * sway;
            lookX = lerp(eyeLookX, eyeLookX, us);
            lookY = lerp(eyeY + 2.2, eyeLookY, us);
            lookZ = lerp(eyeLookZ - 4.0, eyeLookZ, us);
            fovDeg = lerp(52.0, state.baseFovDeg || 62.0, us);
            state.hidePlayer = us > 0.65;
          }
        }
      } else if (state.finaleCutscene && state.finaleCutscene.active) {
        state.finaleCutscene.time += dt;
        const fcT = state.finaleCutscene.time;
        if (fcT >= state.finaleCutscene.duration) {
          skipFinaleCutscene(false);
          const cam = (state.mode === 'firstperson') ? computeFirstPersonCamera(dt) : computeWalkCamera(dt);
          camX = cam.camX; camY = cam.camY; camZ = cam.camZ;
          lookX = cam.lookX; lookY = cam.lookY; lookZ = cam.lookZ;
          fovDeg = cam.fovDeg;
        } else {
          const shot = computeFinaleCutsceneCamera(fcT);
          if (shot.shotIdx !== state.finaleCutscene.lastShot) {
            pendingHistoryReset = true;
            state.finaleCutscene.lastShot = shot.shotIdx;
          }
          if (fcT >= 3.3 && weatherDirector) {
            const ws = weatherDirector.getState();
            if (ws && ws.targetId !== 'moonlit_petals') {
              weatherDirector.setWeather('moonlit_petals', { source: 'story', unlock: true });
              syncWeatherDrawerUI();
            }
            state.roseBurst = Math.max(state.roseBurst, 2.0);
          }
          state.hidePlayer = shot.shotIdx > 0;
          if (shot.shotIdx === 0) {
            const angelYaw = -2.35, ac = Math.cos(angelYaw), as = Math.sin(angelYaw);
            state.px = cemeteryPos[0] - 1.08 * ac + 2.18 * as;
            state.pz = cemeteryPos[2] - 1.08 * as - 2.18 * ac;
            state.py = cemeteryPos[1];
            state.yaw = yawTowards(state.px, state.pz, cemeteryPos[0], cemeteryPos[2]);
          }
          state.speed = 0;
          state.currentBuilding = null;
          state.indoorBlend = 0.0;
          camX = shot.camX; camY = shot.camY; camZ = shot.camZ;
          lookX = shot.lookX; lookY = shot.lookY; lookZ = shot.lookZ;
          fovDeg = shot.fovDeg;
        }
      } else if (state.spyglass && state.spyglass.active) {
        state.hidePlayer = true;
        state.speed = 0;
        if (!modalBlocked) {
          if (inF !== 0) state.spyglass.fov = clamp(state.spyglass.fov - inF * dt * 16.0, 12.0, 36.0);
          if (inR !== 0) state.spyglass.yaw += inR * dt * 1.15;
        }
        const bSpecSpy = N.BELFRY_SPEC || { cx: -28.0, cz: -60.0, floorY: 39.34 };
        const spyObj = staticWorld.belfrySpyglass || N.BELFRY_SPYGLASS || {
          x: (bSpecSpy.cx !== undefined ? bSpecSpy.cx : -28.0) + 0.45,
          y: bSpecSpy.floorY || 39.34,
          z: (bSpecSpy.cz !== undefined ? bSpecSpy.cz : -60.0) + 3.25
        };
        const cp = Math.cos(state.spyglass.pitch);
        const sp = Math.sin(state.spyglass.pitch);
        const dirX = Math.sin(state.spyglass.yaw) * cp;
        const dirY = sp;
        const dirZ = -Math.cos(state.spyglass.yaw) * cp;
        camX = spyObj.x + dirX * 0.62;
        camY = (spyObj.y || 39.34) + 1.52;
        camZ = spyObj.z + dirZ * 0.62;
        lookX = camX + dirX * 24.0;
        lookY = camY + dirY * 24.0;
        lookZ = camZ + dirZ * 24.0;
        fovDeg = state.spyglass.fov;
      } else if (state.pianoSoloTimer > 0) {
        state.pianoSoloTimer = Math.max(0, state.pianoSoloTimer - dt);
        state.playingPiano = state.pianoSoloTimer > 0;
        const orb = state.time * 0.42;
        const pCenterX = pianoCenter[0], pCenterZ = pianoCenter[2];
        const pGround = safeWalkableY(pCenterX, pCenterZ);
        state.px = pianoPos[0] - 0.65;
        state.pz = pianoPos[2] + 1.15;
        state.py = pGround;
        state.speed = 0;
        state.yaw = yawTowards(state.px, state.pz, pCenterX, pCenterZ);
        lookX = pCenterX;
        lookY = pGround + 1.45;
        lookZ = pCenterZ;
        const rad = 8.4 + Math.sin(orb * 0.7) * 1.4;
        camX = pCenterX + Math.cos(orb) * rad;
        camZ = pCenterZ + Math.sin(orb) * rad;
        camY = pGround + 3.0 + Math.sin(orb * 1.2) * 0.8;
        fovDeg = 50;
      } else if (state.mode === 'walk' || state.mode === 'firstperson') {
        if (state.seated && !modalBlocked && (inF !== 0 || inR !== 0 || keys[' '])) {
          const stood = worldInteractions ? worldInteractions.standUp() : null;
          state.seated = false;
          if (stood) {
            state.px = stood.x; state.py = stood.y; state.pz = stood.z;
          }
          pendingHistoryReset = true;
          audio.playCloakRustle([state.px, state.py + 0.9, state.pz], 0.85);
          updateStoryHudUI();
        }
        const STAMINA_MAX = 100.0;
        if (state.hiding || state.seated) {
          state.isSprinting = false;
          state.darkRunning = false;
          state.vx = 0; state.vz = 0; state.speed = 0;
          state.stealthSlipTimer = 0.0;
          const curStam = (typeof state.stamina === 'number' && Number.isFinite(state.stamina)) ? state.stamina : STAMINA_MAX;
          const regenRate = 25.0 * (state.staminaExhausted ? 0.78 : 1.0);
          state.stamina = Math.min(STAMINA_MAX, curStam + dt * regenRate);
          if (state.staminaExhausted && state.stamina >= 30.0) {
            state.staminaExhausted = false;
          }
          state._exertionBreathTimer = Math.max(0.0, (state._exertionBreathTimer || 0.0) - dt);
        } else {
          if (state.stealthSlipTimer > 0) {
            state.stealthSlipTimer = Math.max(0.0, state.stealthSlipTimer - dt);
          }
          const prevLS = (worldInteractions && typeof worldInteractions.getLanternState === 'function')
            ? worldInteractions.getLanternState()
            : null;
          const curStam = (typeof state.stamina === 'number' && Number.isFinite(state.stamina)) ? state.stamina : STAMINA_MAX;
          const moving = (inF !== 0 || inR !== 0);
          const canSprint = !state.staminaExhausted && curStam > 0.0;
          const wantSprint = !modalBlocked && !!keys['shift'] && !state.stealth && canSprint;
          const wantDarkRun = !modalBlocked && state.stealth && !!keys['shift'] && moving && canSprint && (!prevLS || !prevLS.active || !!prevLS.darkRunAllowed);
          state.isSprinting = wantSprint && moving;
          state.darkRunning = wantDarkRun;
          if (state.isSprinting) {
            state.stamina = Math.max(0.0, curStam - dt * 16.5);
          } else if (state.darkRunning) {
            state.stamina = Math.max(0.0, curStam - dt * 11.5);
          } else {
            const baseRegen = !moving ? (state.stealth ? 25.0 : 22.0) : 12.5;
            const regenRate = baseRegen * (state.staminaExhausted ? 0.78 : 1.0);
            state.stamina = Math.min(STAMINA_MAX, curStam + dt * regenRate);
          }
          if (state.stamina <= 0.0) {
            state.stamina = 0.0;
            if (!state.staminaExhausted) {
              state.staminaExhausted = true;
              state.isSprinting = false;
              state.darkRunning = false;
              audio.playExertionGasp([state.px, state.py + 1.5, state.pz]);
              state._exertionBreathTimer = 0.75;
            }
          } else if (state.staminaExhausted && state.stamina >= 30.0) {
            state.staminaExhausted = false;
          }
          if (!modalBlocked && !(state.titleMenuActive) && !(state.openingCutscene && state.openingCutscene.active)) {
            state._exertionBreathTimer = Math.max(0.0, (state._exertionBreathTimer || 0.0) - dt);
            const needExertionCue = state.staminaExhausted || ((state.isSprinting || state.darkRunning) && state.stamina < 38.0);
            if (needExertionCue && state._exertionBreathTimer <= 0.0) {
              audio.playExertionBreath([state.px, state.py + 1.5, state.pz], state.stamina, !!state.staminaExhausted);
              state._exertionBreathTimer = state.staminaExhausted
                ? clamp(0.62 + (state.stamina / 30.0) * 0.48, 0.58, 1.15)
                : clamp(0.56 + (state.stamina / 38.0) * 0.25, 0.55, 0.85);
            }
          }
          // Round 8/11 movement tuning: 12.50 m/s outdoor sprint (7.20 m/s indoor), 4.45 m/s stealth crouch + 1.20s silent corner slipstream (6.80 -> 4.45 m/s), plus Story-Dark unlit darkRun + stumble speedMul & exhaustion fatigue
          const slipAlpha = state.stealth ? clamp((state.stealthSlipTimer || 0) / 1.20, 0.0, 1.0) : 0.0;
          const stealthSpd = lerp(4.45, 6.80, slipAlpha);
          const baseWalk = state.stealth ? stealthSpd : (state.currentBuilding ? 4.4 : 6.2);
          const baseSprint = state.currentBuilding ? 7.2 : 12.5;
          const unlitSprintSpd = (prevLS && prevLS.active && typeof prevLS.darkRunSpeed === 'number')
            ? prevLS.darkRunSpeed
            : (state.currentBuilding ? 5.6 : 9.4);
          let moveSpd = state.isSprinting ? baseSprint : (state.darkRunning ? unlitSprintSpd : baseWalk);
          if (state.staminaExhausted && !state.isSprinting && !state.darkRunning) {
            moveSpd *= 0.86;
          }
          if (prevLS && typeof prevLS.speedMul === 'number') {
            moveSpd *= prevLS.speedMul;
          }
          const len = Math.hypot(inF, inR) || 1.0;
          const tx = moving ? (fwdX * (inF / len) + rightX * (inR / len)) * moveSpd : 0;
          const tz = moving ? (fwdZ * (inF / len) + rightZ * (inR / len)) * moveSpd : 0;
          state.vx += (tx - state.vx) * Math.min(1.0, dt * 11.0);
          state.vz += (tz - state.vz) * Math.min(1.0, dt * 11.0);

          const prevX = state.px, prevZ = state.pz;
          movePlayerSolid(state.vx * dt, state.vz * dt);
          // If moving streetcar (tram) sweeps onto an idle/slow player, push them laterally clear of the hull
          const tramOBB = (collisionWorld && typeof collisionWorld.getLiveTramOBB === 'function')
            ? collisionWorld.getLiveTramOBB()
            : null;
          if (tramOBB && (state.py + playerHeight - 0.08) > tramOBB.y0 && (state.py + 0.16) < tramOBB.y1) {
            const tdx = state.px - tramOBB.cx;
            const tdz = state.pz - tramOBB.cz;
            const bound = tramOBB.rad + playerRadius;
            if (tdx * tdx + tdz * tdz <= bound * bound) {
              const lx = tdx * tramOBB.rx + tdz * tramOBB.rz;
              const lz = tdx * tramOBB.fx + tdz * tramOBB.fz;
              if (Math.abs(lx) < tramOBB.hx + playerRadius && Math.abs(lz) < tramOBB.hz + playerRadius) {
                const side = lx >= 0 ? 1 : -1;
                const nlx = side * (tramOBB.hx + playerRadius + 0.12);
                state.px = tramOBB.cx + nlx * tramOBB.rx + lz * tramOBB.fx;
                state.pz = tramOBB.cz + nlx * tramOBB.rz + lz * tramOBB.fz;
                enforceWorldAndNpcSafePose();
              }
            }
          }
          const actualMoved = Math.hypot(state.px - prevX, state.pz - prevZ);
          state.speed = dt > 1e-6 ? (actualMoved / dt) : 0.0;
          if (dt > 1e-6 && actualMoved < Math.hypot(state.vx, state.vz) * dt * 0.35) {
            state.vx *= 0.25;
            state.vz *= 0.25;
          }
          if (dt > 1e-6 && Number.isFinite(actualMoved)) {
            state.walkPhase += actualMoved * 1.45;
          }
          if (dt > 1e-6 && (!state.stealth || state.darkRunning || state.speed > 2.2)) {
            triggerStrideFootsteps(actualMoved, state.speed, state.isSprinting || state.darkRunning);
          }
          if (moving && state.mode === 'walk') {
            state.lookOffsetY += (1.65 - state.lookOffsetY) * Math.min(1.0, dt * 4.0);
            state.shoulderOffset += (0.75 - state.shoulderOffset) * Math.min(1.0, dt * 3.0);
          }
        }

        const cam = state.mode === 'firstperson' ? computeFirstPersonCamera(dt) : computeWalkCamera(dt);
        camX = cam.camX; camY = cam.camY; camZ = cam.camZ;
        lookX = cam.lookX; lookY = cam.lookY; lookZ = cam.lookZ;
        fovDeg = cam.fovDeg;
        // Safety invariant: even in tight third-person corners, NEVER allow camera inside protagonist's skull!
        if (state.mode === 'walk') {
          const dHead = Math.hypot(camX - state.px, camY - (state.py + 1.62), camZ - state.pz);
          if (dHead < 0.78) state.hidePlayer = true;
        }
      } else if (state.mode === 'raven' || state.mode === 'glide') {
        state.mode = 'raven';
        if (storyModeActive && killerAI && killerAI.isChasing()) {
          setMode('firstperson');
          showToast('凶影追猎中·无法化身夜鸦');
          const cam = computeFirstPersonCamera(dt);
          camX = cam.camX; camY = cam.camY; camZ = cam.camZ;
          lookX = cam.lookX; lookY = cam.lookY; lookZ = cam.lookZ;
          fovDeg = cam.fovDeg;
        } else {
          const diving = !modalBlocked && !!keys['shift'];
          const flapping = !modalBlocked && (keys['w'] || keys['arrowup'] || keys[' ']);
          const braking = !modalBlocked && (keys['s'] || keys['arrowdown']);
          state.ravenDiving = diving;
          const targetSpd = diving ? 52.0 : (flapping ? 34.0 : (braking ? 18.0 : 24.0));
          state.ravenSpeed += (targetSpd - (state.ravenSpeed || 24.0)) * Math.min(1.0, dt * 3.6);
          const turnRate = (!modalBlocked ? (inR * 1.65) : 0.0);
          if (turnRate !== 0) state.yaw += turnRate * dt;
          const targetBank = clamp(-inR * 0.733 - clamp(state.dYaw * 0.22, -0.45, 0.45), -0.733, 0.733);
          state.ravenBank += (targetBank - (state.ravenBank || 0)) * Math.min(1.0, dt * 6.5);
          state.ravenFlapDrive = flapping ? 1.0 : (diving ? 0.15 : 0.45);
          state.ravenCryPulse = Math.max(0.0, (state.ravenCryPulse || 0.0) - dt * 1.4);
          state.ravenMorphBurstT = Math.max(0.0, (state.ravenMorphBurstT || 0.0) - dt);

          const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
          const rFwdX = Math.sin(state.yaw), rFwdZ = -Math.cos(state.yaw);
          const spd = state.ravenSpeed;
          const climbInput = !modalBlocked ? ((keys[' '] ? 16.0 : 0.0) - (keys['control'] ? 14.0 : 0.0)) : 0.0;
          const diveSink = diving ? -12.0 : 0.0;
          const subSteps = 3;
          const subDt = dt / subSteps;
          const rBound = WORLD_BOUNDS - 6.0;
          for (let si = 0; si < subSteps; si++) {
            const stepX = rFwdX * cp * spd * subDt;
            const stepZ = rFwdZ * cp * spd * subDt;
            const stepY = (sp * spd + climbInput + diveSink) * subDt;
            let nx = clamp(state.px + stepX, -rBound, rBound);
            let nz = clamp(state.pz + stepZ, -rBound, rBound);
            const rCol = collisionWorld.resolveCircle(nx, state.py, nz, 0.45, 0.6);
            if (rCol && rCol.hit) {
              nx = clamp(rCol.x, -rBound, rBound);
              nz = clamp(rCol.z, -rBound, rBound);
            }
            state.px = nx;
            state.pz = nz;
            const floorY = Math.max(WATER_Y + 1.2, safeWalkableY(state.px, state.pz, state.py + 0.5) + 0.85);
            state.py = clamp(state.py + stepY, floorY, 165.0);
          }
          state.speed = spd;
          state.currentBuilding = null;
          state.indoorBlend = Math.max(0, state.indoorBlend - dt * 5.0);

          if (playerRaven && typeof playerRaven.update === 'function') {
            playerRaven.update(dt, {
              x: state.px, y: state.py, z: state.pz,
              yaw: state.yaw, pitch: state.pitch, bank: state.ravenBank,
              speed: state.ravenSpeed, flapDrive: state.ravenFlapDrive,
              gliding: !flapping && !diving, diving,
              cryPulse: state.ravenCryPulse, morphBurstT: state.ravenMorphBurstT,
              time: state.time
            });
            if (typeof playerRaven.getWingtipPositions === 'function') {
              const tips = playerRaven.getWingtipPositions();
              if (tips && tips.left && tips.right) {
                updateWingtipTrails(dt, tips.left, tips.right);
              }
            }
          }

          lookX = state.px + rFwdX * 3.8;
          lookY = state.py + 0.14 + sp * 1.4;
          lookZ = state.pz + rFwdZ * 3.8;
          const gDist = 2.4;
          camX = state.px - rFwdX * cp * gDist;
          camZ = state.pz - rFwdZ * cp * gDist;
          camY = Math.max(WATER_Y + 0.95, safeWalkableY(camX, camZ, state.py + 0.5) + 0.70, state.py - sp * gDist + 0.62);
          fovDeg = clamp(62 + (spd - 22.0) * 0.42, 60, 76);
        }
      } else if (state.mode === 'gondola') {
        if (inF !== 0) {
          state.gondolaSpeed = clamp(state.gondolaSpeed + inF * dt * 1.15, 0.0, 2.2);
        }
        if (inR !== 0) {
          state.yaw += inR * dt * 1.35;
        }
        state.gondolaT = (state.gondolaT + dt * 0.0085 * state.gondolaSpeed) % 1.0;
        if (state.gondolaT < 0) state.gondolaT += 1.0;
        const gp = safeGondolaPose(state.gondolaT);
        state.gondolaPose = gp;
        state.px = gp.x;
        state.py = gp.y + 0.56;
        state.pz = gp.z;
        state.speed = 3.2 * state.gondolaSpeed;
        state.currentBuilding = null;
        state.indoorBlend = 0.0;

        // Gondola bow points along (-sin(gp.yaw), +cos(gp.yaw)); convert to camera yaw convention (+sin(yaw), -cos(yaw))
        const lookYaw = gp.yaw + Math.PI + state.yaw;
        const cp = Math.cos(state.pitch);
        const sp = Math.sin(state.pitch);
        if (state.gondolaFirstPerson) {
          camX = gp.x;
          camY = gp.y + 1.48;
          camZ = gp.z;
          lookX = camX + Math.sin(lookYaw) * cp * 6.0;
          lookY = camY + sp * 6.0;
          lookZ = camZ - Math.cos(lookYaw) * cp * 6.0;
          fovDeg = 60;
        } else {
          lookX = gp.x;
          lookY = gp.y + 1.25;
          lookZ = gp.z;
          const dist = clamp(state.camDist, 4.4, 14.0);
          camX = lookX - Math.sin(lookYaw) * cp * dist;
          camZ = lookZ + Math.cos(lookYaw) * cp * dist;
          camY = Math.max(WATER_Y + 0.85, lookY - sp * dist + 1.15);
          fovDeg = 54;
        }
      } else if (state.mode === 'tram') {
        const tp = safeTramPose(state.tramProgress);
        state.px = tp.x; state.py = tp.y + 1.2; state.pz = tp.z;
        state.speed = 0;
        state.currentBuilding = null;
        state.indoorBlend = 0.0;
        const orbitYaw = tp.yaw + state.yaw;
        const cp = Math.cos(state.pitch);
        lookX = tp.x; lookY = tp.y + 2.2; lookZ = tp.z;
        const dist = Math.max(7.8, state.camDist);
        camX = lookX - Math.sin(orbitYaw) * cp * dist;
        camZ = lookZ + Math.cos(orbitYaw) * cp * dist;
        camY = Math.max(safeWalkableY(camX, camZ) + 1.2, lookY - Math.sin(state.pitch) * dist + 1.1);
      } else {
        const mt = audio.playing ? audio.getCurrentTime() : state.time;
        const shot = computeCinemaShot(mt);
        if (shot.shotIdx !== lastCinemaShotIdx) {
          pendingHistoryReset = true;
          lastCinemaShotIdx = shot.shotIdx;
        }
        camX = shot.camX;
        camY = shot.camY;
        camZ = shot.camZ;
        lookX = shot.lookX;
        lookY = shot.lookY;
        lookZ = shot.lookZ;
        fovDeg = shot.fovDeg;

        const camBldg = bldgIndex.findBuildingAt(camX, camY, camZ);
        state.currentBuilding = camBldg;
        state.indoorBlend = camBldg ? 1.0 : 0.0;
        if (camBldg) {
          const ceilLimit = camBldg.oy + (camBldg.b.interiorHeight || 4.0) - 0.32;
          if (camY > ceilLimit) camY = ceilLimit;
        } else {
          camY = Math.max(WATER_Y + 1.0, safeWalkableY(camX, camZ, camY) + 1.0, camY);
        }
        state.px = lookX;
        state.pz = lookZ;
        state.py = camBldg ? (camBldg.oy + 0.02) : Math.max(WATER_Y + 0.4, safeWalkableY(state.px, state.pz, camY));
        state.speed = 0;
      }

      // Round 13: Smooth Obstacle-Safe Cinematic Dialogue Camera Blend
      const dc = state.dialogueCam;
      if (dc) {
        const wantDlg = !!(dc.active && activeModal === 'dialogue' && dc.npcId);
        if (wantDlg) {
          dc.blend = qaMode ? 1.0 : Math.min(1.0, dc.blend + dt * 5.2);
          const liveTgt = computeDialogueCameraTarget(dc.npcId, dc.shot || 'medium', null);
          if (liveTgt) {
            const trackK = qaMode ? 1.0 : Math.min(1.0, dt * 8.0);
            dc.camPos[0] = lerp(dc.camPos[0], liveTgt.camX, trackK);
            dc.camPos[1] = lerp(dc.camPos[1], liveTgt.camY, trackK);
            dc.camPos[2] = lerp(dc.camPos[2], liveTgt.camZ, trackK);
            dc.lookAt[0] = lerp(dc.lookAt[0], liveTgt.lookX, trackK);
            dc.lookAt[1] = lerp(dc.lookAt[1], liveTgt.lookY, trackK);
            dc.lookAt[2] = lerp(dc.lookAt[2], liveTgt.lookZ, trackK);
            dc.fovDeg = lerp(dc.fovDeg, liveTgt.fovDeg, trackK);
          }
        } else if (dc.blend > 0.0001) {
          dc.blend = qaMode ? 0.0 : Math.max(0.0, dc.blend - dt * 6.0);
        }
        if (dc.blend > 0.002) {
          const s = dc.blend * dc.blend * (3.0 - 2.0 * dc.blend);
          camX = lerp(camX, dc.camPos[0], s);
          camY = lerp(camY, dc.camPos[1], s);
          camZ = lerp(camZ, dc.camPos[2], s);
          lookX = lerp(lookX, dc.lookAt[0], s);
          lookY = lerp(lookY, dc.lookAt[1], s);
          lookZ = lerp(lookZ, dc.lookAt[2], s);
          fovDeg = lerp(fovDeg, dc.fovDeg, s);
          if (dc.blend > 0.28) state.hidePlayer = true;
        }
      }

      if (state.qaCameraOverride) {
        camX = state.qaCameraOverride.pos[0];
        camY = state.qaCameraOverride.pos[1];
        camZ = state.qaCameraOverride.pos[2];
        lookX = state.qaCameraOverride.lookAt[0];
        lookY = state.qaCameraOverride.lookAt[1];
        lookZ = state.qaCameraOverride.lookAt[2];
      }

      // Detect dynamic canvas CSS/DPR shifts (e.g. Safari Pointer-Lock top banner appearance/dismissal) & reset TAA history
      const curCw = canvas.clientWidth | 0;
      const curCh = canvas.clientHeight | 0;
      const curDpr = window.devicePixelRatio || 1;
      if (curCw > 0 && curCh > 0 && (curCw !== _lastCanvasCssW || curCh !== _lastCanvasCssH || curDpr !== _lastCanvasDpr)) {
        _lastCanvasCssW = curCw;
        _lastCanvasCssH = curCh;
        _lastCanvasDpr = curDpr;
        if (typeof engine.resize === 'function') engine.resize();
        pendingHistoryReset = true;
      }

      // Per-frame finite & non-degenerate camera/player pose guard before render_engine
      if (!Number.isFinite(state.px) || !Number.isFinite(state.py) || !Number.isFinite(state.pz)) {
        state.px = _lastValidPose.px;
        state.py = _lastValidPose.py;
        state.pz = _lastValidPose.pz;
        state.vx = 0; state.vz = 0; state.speed = 0;
        pendingHistoryReset = true;
      } else {
        _lastValidPose.px = state.px;
        _lastValidPose.py = state.py;
        _lastValidPose.pz = state.pz;
      }
      if (!Number.isFinite(state.yaw)) state.yaw = _lastValidPose.yaw;
      else _lastValidPose.yaw = state.yaw;
      if (!Number.isFinite(state.pitch)) state.pitch = _lastValidPose.pitch;
      else {
        state.pitch = clamp(state.pitch, -1.22, 1.22);
        _lastValidPose.pitch = state.pitch;
      }
      if (!Number.isFinite(fovDeg) || fovDeg < 10.0 || fovDeg > 110.0) {
        fovDeg = _lastValidPose.fovDeg || 62.0;
        pendingHistoryReset = true;
      } else {
        _lastValidPose.fovDeg = fovDeg;
      }
      if (!Number.isFinite(camX) || !Number.isFinite(camY) || !Number.isFinite(camZ)) {
        camX = _lastValidPose.camX;
        camY = _lastValidPose.camY;
        camZ = _lastValidPose.camZ;
        pendingHistoryReset = true;
      }
      if (!Number.isFinite(lookX) || !Number.isFinite(lookY) || !Number.isFinite(lookZ)) {
        const sCp = Math.cos(state.pitch), sSp = Math.sin(state.pitch);
        lookX = camX + Math.sin(state.yaw) * sCp * 4.0;
        lookY = camY + sSp * 4.0;
        lookZ = camZ - Math.cos(state.yaw) * sCp * 4.0;
        pendingHistoryReset = true;
      }
      let cfDx = lookX - camX, cfDy = lookY - camY, cfDz = lookZ - camZ;
      let cfLen = Math.hypot(cfDx, cfDy, cfDz);
      // Guarantee non-zero look vector AND non-collinearity with world up [0, 1, 0] so viewMat never goes singular!
      if (!(cfLen > 0.08) || Math.abs(cfDy) > cfLen * 0.992) {
        const safeP = clamp(state.pitch, -1.22, 1.22);
        const sCp = Math.cos(safeP), sSp = Math.sin(safeP);
        lookX = camX + Math.sin(state.yaw) * sCp * 4.0;
        lookY = camY + sSp * 4.0;
        lookZ = camZ - Math.cos(state.yaw) * sCp * 4.0;
        cfDx = lookX - camX; cfDy = lookY - camY; cfDz = lookZ - camZ;
        cfLen = Math.hypot(cfDx, cfDy, cfDz) || 1.0;
        pendingHistoryReset = true;
      }
      _lastValidPose.camX = camX; _lastValidPose.camY = camY; _lastValidPose.camZ = camZ;
      _lastValidPose.lookX = lookX; _lastValidPose.lookY = lookY; _lastValidPose.lookZ = lookZ;

      state._frameCamPos[0] = camX;
      state._frameCamPos[1] = camY;
      state._frameCamPos[2] = camZ;
      state._frameLookAt[0] = lookX;
      state._frameLookAt[1] = lookY;
      state._frameLookAt[2] = lookZ;
      state._frameFovDeg = fovDeg;
      state.lastCamPos[0] = camX; state.lastCamPos[1] = camY; state.lastCamPos[2] = camZ;
      state.lastLookAt[0] = lookX; state.lastLookAt[1] = lookY; state.lastLookAt[2] = lookZ;
      _camFwdScratch[0] = cfDx / cfLen;
      _camFwdScratch[1] = cfDy / cfLen;
      _camFwdScratch[2] = cfDz / cfLen;
      _sceneExtraScratch.camFwd = _camFwdScratch;
      playerPosScratch[0] = state.px;
      playerPosScratch[1] = state.py;
      playerPosScratch[2] = state.pz;

      // Authoritative per-frame First-Person boolean (locks character.update, character.writeVerts & renderFrame together!)
      const isFirstPerson = computeIsFirstPerson(state);

      // 4-State Weather Director + Story-Mode Darkness Gate + Spatial Thunder
      if (weatherDirector && typeof weatherDirector.setStoryMode === 'function') {
        weatherDirector.setStoryMode(!!(storyModeActive && storyStage < 3));
      }
      const wdState = weatherDirector
        ? weatherDirector.update(dt, state.time, state._frameCamPos, audio, state.weather / 0.82)
        : null;
      const wdParams = wdState ? wdState.params : null;
      const storyDarkness = (wdState && typeof wdState.storyDarkness === 'number')
        ? wdState.storyDarkness
        : ((wdParams && typeof wdParams.storyDarkness === 'number') ? wdParams.storyDarkness : 0.0);

      // Narrow-alley wall-flanking acoustic enclosure probe (zero-GC, every 3rd frame)
      if ((_alleyProbeFrame++ % 3) === 0) {
        refreshAlleyEnclosure(false);
      }

      // Spatial 3D WebAudio adaptation (4 acoustic profiles + narrow-alley enclosure + musicLP + decoupled rainDensity + water/door emitters)
      syncAudioEnvironment(dt, false, wdParams);

      // Update Quest & Articulated Cast NPCs (pass current-frame camPos & fovDeg!)
      if (questStory) questStory.update(dt, state.time, playerPosScratch);

      // Update World Interactions (seats, hiding spots, thrown bottles/bells/watches, held candle & Lantern Risk/Reward state)
      let LS = null;
      if (worldInteractions) {
        const isGroundMode = (state.mode === 'walk' || state.mode === 'firstperson');
        _wiPlayerStateScratch.px = state.px;
        _wiPlayerStateScratch.py = state.py;
        _wiPlayerStateScratch.pz = state.pz;
        _wiPlayerStateScratch.yaw = state.yaw;
        _wiPlayerStateScratch.camYaw = state.yaw;
        _wiPlayerStateScratch.camPitch = state.pitch;
        _wiPlayerStateScratch.indoor = !!state.currentBuilding;
        _wiPlayerStateScratch.rainIntensity = state.currentBuilding ? 0.0 : (wdParams ? wdParams.rainDensity : state.weather);
        _wiPlayerStateScratch.stamina = state.stamina;
        _wiPlayerStateScratch.camPos = state._frameCamPos;
        _wiPlayerStateScratch.camFwd = _camFwdScratch;
        _wiPlayerStateScratch.storyMode = !!(storyModeActive && storyStage < 3);
        _wiPlayerStateScratch.storyDarkness = storyDarkness;
        _wiPlayerStateScratch.lanternLit = !state.stealth && !state.hiding && isGroundMode;
        _wiPlayerStateScratch.stealth = !!state.stealth;
        _wiPlayerStateScratch.sprinting = !!state.isSprinting;
        _wiPlayerStateScratch.darkRunning = !!state.darkRunning;
        _wiPlayerStateScratch.speed = state.speed || 0;
        _wiPlayerStateScratch.moving = (state.speed || 0) > 0.25;
        _wiPlayerStateScratch.hiding = !!state.hiding;
        worldInteractions.update(dt, state.time, _wiPlayerStateScratch);
        state.stamina = (typeof _wiPlayerStateScratch.stamina === 'number' && Number.isFinite(_wiPlayerStateScratch.stamina))
          ? clamp(_wiPlayerStateScratch.stamina, 0.0, 100.0)
          : state.stamina;
        if (state.staminaExhausted && state.stamina >= 30.0) {
          state.staminaExhausted = false;
        }
        const wiNow = worldInteractions.getState();
        state.hiding = !!wiNow.hiding;
        state.activeHideKind = state.hiding ? (wiNow.activeHideKind || state.activeHideKind || 'wardrobe') : null;
        state.seated = !!wiNow.seated;
        if (typeof worldInteractions.getLanternState === 'function') {
          LS = worldInteractions.getLanternState();
        }
      }
      state._lanternShake01 = (LS && LS.active) ? (LS.shake01 || 0.0) : 0.0;
      if (LS) {
        if (LS.forceShutter && !state.stealth) {
          toggleStealth(true, true);
        }
        if (LS.toast) {
          showToast(LS.toast);
        }
        if (LS.justStumbled) audio.playStumbleScuff(playerPosScratch);
        if (LS.justPanicked) audio.playPanicGasp();
        if (LS.justFlared) {
          if (!state._flareAudioConsumed) audio.playLanternFlare(playerPosScratch);
          state._flareAudioConsumed = false;
        }
        if (LS.justRefilled) audio.playOilRefill();
        state._dreadPulse = audio.updateDreadLanternAudio(
          dt,
          LS.active ? (LS.heartbeat01 || 0.0) : 0.0,
          LS.active ? (LS.whisper01 || 0.0) : 0.0,
          LS.gutter01 || 0.0
        );
      } else {
        state._dreadPulse = audio.updateDreadLanternAudio(dt, 0, 0, 0);
      }
      if (character && typeof character.setLanternFx === 'function') {
        character.setLanternFx(
          LS ? (LS.flare01 || 0.0) : 0.0,
          LS ? (LS.gutter01 || 0.0) : 0.0,
          LS ? (LS.shake01 || 0.0) : 0.0,
          LS && LS.oil !== undefined ? LS.oil : 1.0
        );
      }

      // Update Killer AI + Stage 2 Dread / Chase Audio, 3D Spatial Killer SFX & 2-Stage Injury/Capture
      if (state.injuryFlash > 0) {
        state.injuryFlash = Math.max(0.0, state.injuryFlash - dt * 1.15);
      }
      const killerActiveNow = !!(storyModeActive && storyStage < 3 && killerAI);
      if (!isSimPaused && killerActiveNow && state.killerCapturedTimer <= 0) {
        const wiNow = worldInteractions ? worldInteractions.getState() : null;
        _killerCtxScratch.x = state.px;
        _killerCtxScratch.y = state.py;
        _killerCtxScratch.z = state.pz;
        _killerCtxScratch.stealth = !!state.stealth;
        _killerCtxScratch.lanternStealth = !!state.stealth;
        _killerCtxScratch.lanternDimmed = !!state.stealth;
        _killerCtxScratch.hiding = !!state.hiding;
        _killerCtxScratch.ravenMode = (state.mode === 'raven');
        _killerCtxScratch.sprinting = !!(state.isSprinting || state.darkRunning);
        _killerCtxScratch.darkRunning = !!state.darkRunning;
        _killerCtxScratch.speed = state.speed || 0;
        _killerCtxScratch.playerSpeed = state.speed || 0;
        _killerCtxScratch.playerIndoor = !!state.currentBuilding;
        _killerCtxScratch.alleyEnclosure = state.alleyEnclosure || 0;
        _killerCtxScratch.isSottoportego = !!state.isSottoportego;
        _killerCtxScratch.lanternOn = (state.lanternOn !== false) && !state.stealth && !state.hiding && (!LS || !LS.active || !!LS.emitting);
        const inDialogueOrPuzzle = (
          activeModal === 'dialogue' ||
          activeModal === 'puzzle' ||
          !!(questStory && typeof questStory.getDialogueState === 'function' && questStory.getDialogueState()) ||
          !!(questStory && typeof questStory.isInDialogueOrPuzzle === 'function' && questStory.isInDialogueOrPuzzle()) ||
          !!state.titleMenuActive ||
          !!(state.openingCutscene && state.openingCutscene.active) ||
          !!(state.finaleCutscene && state.finaleCutscene.active)
        );
        _killerCtxScratch.inDialogue = inDialogueOrPuzzle;
        _killerCtxScratch.inSafeZone = inDialogueOrPuzzle;
        _killerCtxScratch.calmTimer = wiNow ? (wiNow.calmTimer || 0) : 0;
        const kRes = killerAI.update(dt, state.time, _killerCtxScratch);
        if (kRes) {
          const kStStr = String(kRes.state || 'PATROL');
          const kFull = killerAI.getState();
          const kPos = kFull ? [kFull.x, kFull.y, kFull.z] : [state.px, state.py, state.pz];
          const kDist = (typeof kRes.dist === 'number') ? kRes.dist : Math.hypot(kPos[0] - state.px, kPos[2] - state.pz);
          state.killerProximity = clamp(1.0 - (kDist - 4.0) / 34.0, 0.0, 1.0);
          state.adrenalinePulse = Math.max(kRes.adrenaline || 0.0, state.injured ? 0.42 : 0.0);

          const nowChase = (kStStr === 'CHASE' || kStStr === 'CLEAVER_LUNGE' || kStStr === 'LUNGE' || !!kRes.lunging);
          const wasChase = (state._prevKillerState === 'CHASE' || state._prevKillerState === 'CLEAVER_LUNGE' || state._prevKillerState === 'LUNGE');
          if (kRes.justLostPlayerInStealth) {
            triggerStealthAlert('✓ 拐角熄灯已甩脱凶影锁定！', 'eye-hidden', 2.2);
            showToast('✓ 拐角熄灯已甩脱凶影锁定！');
          } else if (nowChase && !wasChase) {
            triggerStealthAlert('🔴 已被凶影锁定追猎 · 疾跑 (Shift) 或拐角按 X 熄灯甩脱！', 'eye-alert', 2.2);
          } else if (kStStr === 'DOOR_BASH' && state._prevKillerState !== 'DOOR_BASH') {
            triggerStealthAlert('🔴 凶影正在狂砸门扉！快寻找后门或藏身处！', 'eye-alert', 2.2);
          } else if (kStStr === 'SEARCH' && state._prevKillerState !== 'SEARCH') {
            triggerStealthAlert('⚠ 凶影失去了你的灯光 · 正在暗巷嗅探！', 'eye-alert', 2.2);
            showToast(kRes.statusHint || '⚠ 凶影失去了你的灯光 · 正在黑暗中挥灯嗅探...');
          }
          state._prevKillerState = kStStr;

          if (kStStr === 'STALK' || kStStr === 'SEARCH' || kStStr === 'INVESTIGATE' || nowChase || kStStr === 'DOOR_BASH') {
            storyStage = 2;
          } else if (storyStage === 2) {
            storyStage = 1;
          }
          audio.updateStage2HorrorAudio(dt, kStStr, kRes.heartbeatBpm || 65, state.adrenalinePulse, storyStage);

          // 2-Stage Hit System synced with killer_ai.js (#89: justInflictedInjury / injured / knockbackVec / bloodFlash)
          const justHit = !!(kRes.justInflictedInjury || (kRes.justHitPlayer && !kRes.captured));
          if (justHit && !qaMode) {
            state.injured = true;
            state.injuryFlash = Math.max(state.injuryFlash || 0, kRes.bloodFlash || 1.0);
            state.injuryTimer = 12.0;
            state.adrenalinePulse = 1.0;
            // Apply authoritative knockbackVec from killer_ai.js (or fallback push away)
            if (Array.isArray(kRes.knockbackVec) && kRes.knockbackVec.length >= 2) {
              movePlayerSolid(kRes.knockbackVec[0] * 0.22, kRes.knockbackVec[1] * 0.22);
            } else {
              const kbDx = state.px - kPos[0], kbDz = state.pz - kPos[2];
              const kbLen = Math.hypot(kbDx, kbDz) || 1.0;
              movePlayerSolid((kbDx / kbLen) * 1.45, (kbDz / kbLen) * 1.45);
            }
            state.pitch = clamp(state.pitch + 0.14, -1.2, 1.2);
            showToast('🩸 负伤流血！甩脱凶影潜伏 12 秒或饮用咖啡恢复！');
            updateStoryHudUI();
          } else if (kRes.injured !== undefined) {
            if (state.injured && !kRes.injured) {
              showToast('呼吸渐稳 · 伤势已暂缓');
              updateStoryHudUI();
            }
            state.injured = !!kRes.injured;
            if (typeof kRes.bloodFlash === 'number' && kRes.bloodFlash > state.injuryFlash) {
              state.injuryFlash = kRes.bloodFlash;
            }
          }

          if (kRes.captured && !qaMode) {
            state.killerCapturedTimer = 0.9;
            state.adrenalinePulse = 1.0;
            state.injured = false;
            state.injuryTimer = 0.0;
            state.injuryFlash = 1.0;
            audio.playKillerJumpscare([kPos[0], kPos[1] + 1.6, kPos[2]]);
            showToast('被十一月凶影捕获！');
          }
        }
      } else if (storyStage !== 2) {
        state.adrenalinePulse = Math.max(0.0, (state.adrenalinePulse || 0.0) - dt * 2.5);
        state.killerProximity = Math.max(0.0, (state.killerProximity || 0.0) - dt * 1.8);
        if (audio.chaseAudioActive) audio.stopStage2HorrorAudio();
      }

      if (npcManager) {
        npcManager.update(
          dt, state.time, playerPosScratch, state._frameCamPos,
          wdParams ? wdParams.windVec : null,
          cachedQuestState,
          wdParams ? wdParams.rainDensity : 0,
          state._frameFovDeg
        );
      }

      // Live NPC separation guard in walk/firstperson so patrolling NPCs never overlap stationary FP camera!
      if ((state.mode === 'firstperson' || state.mode === 'walk') && !(state.finaleCutscene && state.finaleCutscene.active)) {
        if (enforceNpcClearance(state, npcManager, collisionWorld, playerRadius, playerHeight, 0.82) && isFirstPerson) {
          const recam = computeFirstPersonCamera(0.016);
          camX = recam.camX; camY = recam.camY; camZ = recam.camZ;
          lookX = recam.lookX; lookY = recam.lookY; lookZ = recam.lookZ;
          state._frameCamPos[0] = camX; state._frameCamPos[1] = camY; state._frameCamPos[2] = camZ;
          state._frameLookAt[0] = lookX; state._frameLookAt[1] = lookY; state._frameLookAt[2] = lookZ;
          state.lastCamPos[0] = camX; state.lastCamPos[1] = camY; state.lastCamPos[2] = camZ;
          state.lastLookAt[0] = lookX; state.lastLookAt[1] = lookY; state.lastLookAt[2] = lookZ;
        }
      }

      // Update articulated character skeleton, foot IK & Verlet coat/scarf (explicit isFirstPerson!)
      updateCharacterController(dt, wdParams, isFirstPerson);

      if (state.mode !== 'raven' && state.ravenMorphBurstT > 0) {
        state.ravenMorphBurstT = Math.max(0.0, state.ravenMorphBurstT - dt);
      }

      // Sync shared dynamic actor state keys for world_geometry.js
      state.pyaw = state.yaw;
      state.tramT = state.tramProgress;
      state.wind = wdParams ? wdParams.windSpeed : state.weather;
      state.lanternOn = state.mode !== 'tram' && !state.hiding && state.mode !== 'raven';
      state.pianoPlaying = state.playingPiano || state.pianoAutoPlaying || audio.playing;
      state.weatherId = (wdState && wdState.currentId) ? wdState.currentId : (state.weatherId || 'rain_mist');

      _sceneExtraScratch.worldInteractions = worldInteractions;
      _sceneExtraScratch.lanternState = LS;
      _sceneExtraScratch.killerAI = killerAI;
      _sceneExtraScratch.killerActive = killerActiveNow;
      _sceneExtraScratch.playerRaven = playerRaven;
      _sceneExtraScratch.writeWingtipTrails = writeWingtipTrails;

      // Build Combined Dynamic Geometry (explicit isFirstPerson passed into character.writeVerts!)
      const activeRavens = selectActiveRavens(ravens, state.px, state.pz);
      const combined = buildCombinedDynamicStream(
        state, activeRavens, audio.fftData, doorRuntime.doorStates, character, dynBufRef,
        npcManager, state._frameCamPos, state.currentBuilding, state._frameFovDeg, isFirstPerson, _sceneExtraScratch
      );
      const tramPose = combined.tramPose;

      // 《夜曲》 Chorus-1 (01:08–01:52) & Chorus-2/Finale (02:36–03:38) Audio-Reactive Choreography
      const songT = audio.playing ? audio.getCurrentTime() : 0.0;
      let chorusWindow = 0.0;
      if (audio.playing) {
        if (songT >= 68.0 && songT <= 112.0) {
          const fadeIn = clamp((songT - 68.0) / 2.2, 0, 1);
          const fadeOut = clamp((112.0 - songT) / 2.5, 0, 1);
          chorusWindow = Math.min(fadeIn, fadeOut);
        } else if (songT >= 156.0 && songT <= 218.0) {
          const fadeIn = clamp((songT - 156.0) / 2.2, 0, 1);
          const fadeOut = clamp((218.0 - songT) / 2.8, 0, 1);
          chorusWindow = Math.min(fadeIn, fadeOut);
        }
      }
      const peakLift = audio.playing ? Math.max(0.0, (audio.pianoEnergy - 0.34) * 1.45) : 0.0;
      const chorusIntensity = Math.min(1.0, chorusWindow * 0.85 + peakLift * 0.45);

      // Smooth automatic FPS downgrade protection (NEVER during headless QA or user-locked quality)
      if (!qaMode && !userLockedQuality && state.time > 5.0 && currentQuality !== 'medium') {
        if (state.fpsSmooth < 24.0) {
          lowFpsTimer += dt;
          if (lowFpsTimer > 3.2) {
            const nextQ = currentQuality === 'ultra' ? 'high' : 'medium';
            setQuality(nextQ, false);
            showToast('帧率偏低，已自动平滑切换至 ' + (nextQ === 'high' ? '高画质' : '流畅中画质'));
          }
        } else if (state.fpsSmooth >= 27.0) {
          lowFpsTimer = Math.max(0.0, lowFpsTimer - dt * 1.5);
        }
      }

      // Collect Scene Lights (zero-GC pooled array)
      const activeLights = collectSceneLights(
        staticWorld.lights, interiors.lights, shrineLights, state, tramPose, character, state.currentBuilding, staticWorld.gondolaLanterns, audio, _sceneExtraScratch
      );
      if (chorusIntensity > 0.05) {
        _chorusLightScratch.x = pianoPos[0];
        _chorusLightScratch.y = pianoPos[1] + 2.6;
        _chorusLightScratch.z = pianoPos[2];
        _chorusLightScratch.r = 1.15 * chorusIntensity;
        _chorusLightScratch.g = 1.25 * chorusIntensity;
        _chorusLightScratch.b = 1.65 * chorusIntensity;
        _chorusLightScratch.radius = 26.0 + chorusIntensity * 12.0;
        activeLights.push(_chorusLightScratch);
      }

      const baseCones = Array.isArray(staticWorld.volumetricCones) ? staticWorld.volumetricCones : [];
      const allCones = _allConesScratch;
      allCones.length = 0;
      if (tramPose && tramPose.headCone) allCones.push(tramPose.headCone);
      if (chorusIntensity > 0.08) {
        _chorusConeScratch.x = pianoCenter[0];
        _chorusConeScratch.y = pianoCenter[1] + 13.5;
        _chorusConeScratch.z = pianoCenter[2];
        _chorusConeScratch.r = 0.72 + chorusIntensity * 0.35;
        _chorusConeScratch.g = 0.85 + chorusIntensity * 0.32;
        _chorusConeScratch.b = 1.12 + chorusIntensity * 0.42;
        _chorusConeScratch.height = 14.5;
        _chorusConeScratch.radius = 5.8 + chorusIntensity * 1.6;
        allCones.push(_chorusConeScratch);
      }
      for (let i = 0; i < dynamicCones.length; i++) allCones.push(dynamicCones[i]);
      for (let i = 0; i < baseCones.length; i++) allCones.push(baseCones[i]);
      if (killerActiveNow && killerAI && typeof killerAI.getCones === 'function') {
        killerAI.getCones(allCones);
      }

      if (state.mode === 'gondola' && state.gondolaPose && state.gondolaSpeed > 0.02) {
        gondolaWakeScratch[0] = state.gondolaPose.x;
        gondolaWakeScratch[1] = state.gondolaPose.z;
        gondolaWakeScratch[2] = -Math.sin(state.gondolaPose.yaw || 0);
        gondolaWakeScratch[3] = Math.cos(state.gondolaPose.yaw || 0);
      } else {
        gondolaWakeScratch[0] = 0;
        gondolaWakeScratch[1] = 0;
        gondolaWakeScratch[2] = 0;
        gondolaWakeScratch[3] = 0;
      }

      const spyglassActiveFlag = (state.spyglass && state.spyglass.active) ? 1 : 0;
      const spyglassZoomVal = spyglassActiveFlag ? clamp((36.0 - state.spyglass.fov) / 24.0, 0.0, 1.0) : 0.0;

      const effectivePiano = Math.min(1.45, audio.pianoEnergy + chorusIntensity * 0.28);
      const effectiveRoseBurst = Math.max(state.roseBurst, chorusIntensity * 0.55);
      const doorOccluders = collectNearestDoorOccluders(doorRuntime.doors, camX, camZ, doorOccludersScratch);

      // Render AAA WebGL2 Multi-Pass Frame (zero-GC preallocated params object + Round 6 photoreal rain/curtain/runnel uniforms!)
      const isActiveFP = isFirstPerson || (state.mode === 'gondola' && !!state.gondolaFirstPerson);
      const rf = _renderFrameParams;
      rf.time = state.time;
      rf.dt = rawDt;
      rf.camPos = state._frameCamPos;
      rf.lookAt = state._frameLookAt;
      rf.fovDeg = state._frameFovDeg;
      rf.nearPlane = isActiveFP ? 0.055 : 0.20;
      rf.camIndoor = state.indoorBlend;
      rf.firstPerson = isActiveFP;
      rf.spyglassActive = spyglassActiveFlag;
      rf.spyglassZoom = spyglassZoomVal;
      rf.gondolaWake = gondolaWakeScratch;
      rf.fpViewVertOffset = combined.fpViewVertOffset || 0;
      rf.fpViewVertCount = combined.fpViewVertCount || 0;
      rf.shadowFarDynVertCount = combined.shadowFarDynVertCount;
      rf.waterY = WATER_Y;
      rf.indoor = !!state.currentBuilding;
      rf.buildingId = state.currentBuilding ? state.currentBuilding.id : null;
      rf.resetHistory = pendingHistoryReset;
      rf.bass = audio.bassEnergy;
      rf.piano = effectivePiano;
      rf.high = audio.highEnergy;
      rf.chorus = chorusIntensity;
      rf.weather = wdParams ? wdParams.weatherIntensity : state.weather;
      rf.weatherDirector = weatherDirector;
      rf.todParams = wdState ? wdState.todParams : null;
      rf.rainDensity = wdParams ? wdParams.rainDensity : state.weather;
      rf.rainStreakWidth = (wdParams && wdParams.rainStreakWidth !== undefined) ? wdParams.rainStreakWidth : 1.05;
      rf.rainSheetOpacity = (wdParams && wdParams.rainSheetOpacity !== undefined) ? wdParams.rainSheetOpacity : 0.34;
      rf.runnelStrength = (wdParams && wdParams.runnelStrength !== undefined) ? wdParams.runnelStrength : 0.65;
      rf.puddleRippleAmp = (wdParams && wdParams.puddleRippleAmp !== undefined) ? wdParams.puddleRippleAmp : 0.85;
      rf.windGustTurbulence = (wdParams && wdParams.windGustTurbulence !== undefined) ? wdParams.windGustTurbulence : 0.35;
      rf.eaveDripRate = wdParams ? wdParams.eaveDripRate : state.weather;
      rf.puddleWetness = wdParams ? wdParams.puddleWetness : (0.45 + 0.55 * state.weather);
      rf.cloudCover = wdParams ? wdParams.cloudCover : 0.72;
      rf.cloudParting = wdParams ? wdParams.cloudParting : 0.20;
      rf.moonGlow = wdParams ? wdParams.moonGlow : 0.90;
      rf.fogDensity = wdParams ? wdParams.fogDensity : 0.60;
      rf.mistAlpha = wdParams ? wdParams.mistAlpha : 1.0;
      rf.coneBoost = wdParams ? wdParams.coneBoost : 1.0;
      rf.petalBoost = wdParams ? wdParams.petalSwirl : 0.45;
      rf.weatherId = state.weatherId;
      rf.chaseActive = !!(killerActiveNow && killerAI && killerAI.isChasing());
      rf.adrenalinePulse = state.adrenalinePulse || 0.0;
      rf.lanternDimmed = !!state.stealth;
      rf.stealthFactor = state.stealthCrouchBlend || (state.stealth ? 1.0 : 0.0);
      rf.uStoryDark = storyDarkness;
      rf.uDread = LS ? (LS.vignette || 0.0) : 0.0;
      rf.uDreadPulse = state._dreadPulse || 0.0;
      rf.uFlare = LS ? (LS.flare01 || 0.0) : 0.0;
      rf.killerInjured = state.injured ? Math.max(0.45, state.injuryFlash || 0.0) : (state.injuryFlash || 0.0);
      rf.killerProximity = state.killerProximity || 0.0;
      rf.puddleCoverage = (wdParams && wdParams.puddleCoverage !== undefined) ? wdParams.puddleCoverage : undefined;
      rf.rainShutterLength = (wdParams && (wdParams.rainShutterLength !== undefined || wdParams.rainShutterScale !== undefined))
        ? (wdParams.rainShutterLength !== undefined ? wdParams.rainShutterLength : wdParams.rainShutterScale)
        : undefined;
      rf.rainLightScatter = (wdParams && (wdParams.rainLightScatter !== undefined || wdParams.lightConeRainScatter !== undefined))
        ? (wdParams.rainLightScatter !== undefined ? wdParams.rainLightScatter : wdParams.lightConeRainScatter)
        : undefined;
      rf.conservatoryBounds = N.CONSERVATORY_BOUNDS || null;
      rf.lensRain = wdParams ? wdParams.lensRain : state.weather;
      rf.lightningFlash = wdState ? wdState.lightningFlash : 0.0;
      rf.lightningPos = wdState ? wdState.lightningPos : null;
      rf.windVec = wdParams ? wdParams.windVec : null;
      rf.roseBurst = effectiveRoseBurst;
      rf.dynVerts = combined.verts;
      rf.dynVertCount = combined.vertCount;
      rf.activeLights = activeLights;
      rf.doorOccluders = doorOccluders;
      rf.volumetricCones = allCones;
      rf.pianoPos = pianoPos;
      rf.rosePos1 = rosePos1;
      rf.rosePos2 = rosePos2;
      rf.cemeteryPos = cemeteryPos;
      // Round 15: [Q] Quest Ping illuminates ONLY the top-right minimap bright spot (zero 3D golden ribbon in world!)
      if (mapNav) {
        syncMapFrameState(tramPose);
        mapNav.update(dt, _mapFrameState);
      }
      rf.guidingTrail = null;
      rf.questBeacon = null;
      // Temporary Story-Mode minimap peek auto-fold after [Q] ping expires
      if (state._minimapWasPeek && state._minimapPeekTimer > 0) {
        state._minimapPeekTimer = Math.max(0.0, state._minimapPeekTimer - dt);
        if (state._minimapPeekTimer <= 0.0001) {
          state._minimapWasPeek = false;
          if (storyModeActive && storyStage < 3) {
            state.minimapOpen = false;
            syncMinimapUI();
          }
        }
      }
      engine.renderFrame(rf);
      pendingHistoryReset = false;

      if (pendingScreenshot) {
        executePhotoScreenshot();
      }

      // Round 13: Advance Dialogue Typewriter, Feedback Banner, Chapter Card & Proximity Bark timers
      if (_dlgTypewriter.active && activeModal === 'dialogue') {
        _dlgTypewriter.shownChars = Math.min(_dlgTypewriter.fullText.length, _dlgTypewriter.shownChars + dt * _dlgTypewriter.rate);
        const txtEl = document.getElementById('dlgText');
        if (txtEl) txtEl.textContent = _dlgTypewriter.fullText.slice(0, Math.floor(_dlgTypewriter.shownChars));
        if (_dlgTypewriter.shownChars >= _dlgTypewriter.fullText.length) _dlgTypewriter.active = false;
      }
      if (state.feedbackBanner.active) {
        state.feedbackBanner.timer = Math.max(0.0, state.feedbackBanner.timer - dt);
        if (state.feedbackBanner.timer <= 0.001) {
          state.feedbackBanner.active = false;
          const banner = document.getElementById('questFeedbackBanner');
          if (banner) {
            banner.classList.remove('is-visible');
            setTimeout(() => { if (!state.feedbackBanner.active) banner.classList.add('hidden'); }, 360);
          }
        }
      }
      if (state.chapterCard.active) {
        state.chapterCard.timer = Math.max(0.0, state.chapterCard.timer - dt);
        if (state.chapterCard.timer <= 0.001) {
          state.chapterCard.active = false;
          const cardEl = document.getElementById('chapterTitleCard');
          if (cardEl) {
            cardEl.classList.remove('is-visible');
            setTimeout(() => { if (!state.chapterCard.active) cardEl.classList.add('hidden'); }, 620);
          }
        }
      }
      if (state.barkState.active) {
        state.barkState.timer = Math.max(0.0, state.barkState.timer - dt);
        if (state.barkState.timer <= 0.001 || activeModal) {
          state.barkState.active = false;
          const barkEl = document.getElementById('npcBarkBar');
          if (barkEl) barkEl.classList.add('hidden');
        }
      }

      // Update HUD (~12 Hz)
      hudAccum += dt;
      if (hudAccum >= 0.08) {
        hudAccum = 0;
        let bestLm = LANDMARKS[0], bestD = 1e9;
        for (let i = 0; i < LANDMARKS.length; i++) {
          const lm = LANDMARKS[i];
          const d = Math.hypot(lm.x - state.px, lm.z - state.pz);
          if (d < bestD) { bestD = d; bestLm = lm; }
        }
        state.nearestLandmark = bestLm;
        state.nearestDist = bestD;
        updateRegionBanner();

        const fpsEl = document.getElementById('fpsBadge');
        if (fpsEl) fpsEl.textContent = Math.round(state.fpsSmooth) + ' FPS';
        if (coordEl) coordEl.textContent = '(' + Math.round(state.px) + ', ' + Math.round(state.pz) + ')';

        const inMenuOrIntro = !!(state.titleMenuActive || (state.openingCutscene && state.openingCutscene.active));
        // Contextual [E] Prompt: Door / NPC / Quest Anchor / Prop / Piano / Dock (no generic idle landmark fallback!)
        const ctxTarget = inMenuOrIntro ? null : resolveContextInteractable();
        updateFpReticle(!!ctxTarget);
        if (interactPromptEl) {
          const txtEl = document.getElementById('interactText');
          if (ctxTarget && !qaMode && !inMenuOrIntro) {
            interactPromptEl.classList.remove('hidden');
            if (txtEl) {
              if (ctxTarget.kind === 'gondola_disembark') {
                txtEl.textContent = '靠岸下船 · 离开黑木窄舟 (B / F 切换第一人称)';
              } else if (ctxTarget.kind === 'spyglass_exit') {
                txtEl.textContent = '退出黄铜望远镜视角 (W/S 缩放 · 拖拽环视)';
              } else if (ctxTarget.kind === 'raven_cry') {
                txtEl.textContent = '发出夜鸦长鸣 · V 变回人形';
              } else if (ctxTarget.kind === 'exit_hide') {
                txtEl.textContent = (state.activeHideKind === 'trash_bin') ? '推开垃圾桶盖爬出' : '离开暗影藏身处';
              } else if (ctxTarget.kind === 'stand_up') {
                txtEl.textContent = '起身离开座椅';
              } else if (ctxTarget.kind === 'hiding_spot') {
                txtEl.textContent = (ctxTarget.spot && ctxTarget.spot.prompt) ? ctxTarget.spot.prompt.replace(/^\[E\]\s*/, '') : '屏息躲入藏身处';
              } else if (ctxTarget.kind === 'world_item') {
                txtEl.textContent = (ctxTarget.item && ctxTarget.item.prompt) ? ctxTarget.item.prompt.replace(/^\[E\]\s*/, '') : '拾取道具';
              } else if (ctxTarget.kind === 'seat') {
                txtEl.textContent = (ctxTarget.seat && ctxTarget.seat.prompt) ? ctxTarget.seat.prompt.replace(/^\[E\]\s*/, '') : '坐下歇息';
              } else if (ctxTarget.kind === 'door') {
                const d = ctxTarget.door;
                const willSlam = d.target < 0.5 && (state.isSprinting || (storyModeActive && killerAI && killerAI.isChasing()));
                txtEl.textContent = d.target < 0.5
                  ? ((willSlam ? '猛推冲门 · ' : (state.currentBuilding ? '推门外出 · ' : '推门进入 · ')) + d.label)
                  : ('合上门扉 · ' + d.label);
              } else if (ctxTarget.kind === 'belfry_portal' || ctxTarget.kind === 'belfry_return_portal') {
                txtEl.textContent = ctxTarget.portal.label;
              } else if (ctxTarget.kind === 'belfry_bell') {
                txtEl.textContent = '鸣响十一月午夜晚钟';
              } else if (ctxTarget.kind === 'belfry_spyglass') {
                txtEl.textContent = '使用黄铜望远镜远眺夜色';
              } else if (ctxTarget.kind === 'rotunda_piano' || ctxTarget.kind === 'interior_piano') {
                txtEl.textContent = ctxTarget.kind === 'interior_piano' && ctxTarget.spot.kind === 'upright'
                  ? '坐到立式钢琴前自由演奏《夜曲》'
                  : '坐到三角钢琴前演奏《夜曲》';
              } else if (ctxTarget.kind === 'gondola_dock') {
                txtEl.textContent = '搭乘雾城黑木窄舟夜航巡游 (B)';
              } else if (ctxTarget.kind === 'black_cat') {
                txtEl.textContent = '轻抚' + ctxTarget.cat.name;
              } else if (ctxTarget.kind === 'npc') {
                txtEl.textContent = String(ctxTarget.npc.prompt || '').replace(/^\[E\]\s*/, '');
              } else if (ctxTarget.kind === 'quest_anchor') {
                txtEl.textContent = String(ctxTarget.anchor.prompt || '').replace(/^\[E\]\s*/, '');
              } else if (ctxTarget.kind === 'landmark') {
                txtEl.textContent = String(ctxTarget.landmark.prompt || '').replace(/^\[E\]\s*/, '');
              }
            }
          } else {
            interactPromptEl.classList.add('hidden');
          }
        }
        updateStoryHudUI();

        const distTag = document.getElementById('questDistTag');
        if (distTag && breadcrumbEnabled && cachedQuestState && Array.isArray(cachedQuestState.breadcrumbTarget)) {
          distTag.textContent = formatCompassDelta(cachedQuestState.breadcrumbTarget[0], cachedQuestState.breadcrumbTarget[2]);
        }

        if (state.minimapOpen && !inMenuOrIntro) {
          drawMiniMap(tramPose);
        }
        if (state.hudVisible && !inMenuOrIntro && !activeModal) {
          drawCompassBar(tramPose);
        }
        if (activeModal === 'fullmap') {
          renderFullMapNow();
        }

        // Round 13: In-World Proximity Barks + Floating World-Space Unread Story NPC Marker
        const barkEl = document.getElementById('npcBarkBar');
        const mkrEl = document.getElementById('npcWorldMarker');
        const allowWorldPrompts = !!(state.hudVisible && !inMenuOrIntro && !activeModal && !(state.finaleCutscene && state.finaleCutscene.active) && !(state.spyglass && state.spyglass.active));
        if (allowWorldPrompts && questStory && typeof questStory.getProximityBark === 'function' && !state.barkState.active) {
          const bark = questStory.getProximityBark(state.px, state.py, state.pz);
          if (bark && bark.text) {
            state.barkState.active = true;
            state.barkState.timer = bark.durationSec || 4.8;
            state.barkState.speaker = bark.speaker || '';
            state.barkState.text = bark.text;
            if (barkEl) {
              const bSpk = document.getElementById('npcBarkSpeaker');
              const bTxt = document.getElementById('npcBarkText');
              const cleanBark = String(bark.text || '').trim().replace(/^[「“"『]+|[」”"』]+$/g, '');
              if (bSpk) bSpk.textContent = (bark.speaker || '') + '：';
              if (bTxt) bTxt.textContent = '「' + cleanBark + '」';
              barkEl.classList.toggle('story-bottom', !!(storyModeActive && storyStage < 3));
              barkEl.classList.remove('hidden');
            }
            if (bark.voiceKey && !audio._voicePlaying) {
              audio.playVoiceClip(bark.voiceKey, { isBark: true, gain: 0.78 });
            }
          }
        } else if (!allowWorldPrompts && barkEl) {
          barkEl.classList.add('hidden');
        }

        if (mkrEl) {
          let showedMarker = false;
          if (allowWorldPrompts && !qaMode && npcManager && typeof npcManager.getInteractionBeacons === 'function') {
            const beacons = npcManager.getInteractionBeacons(state.px, state.py, state.pz, 28.0);
            if (Array.isArray(beacons) && beacons.length > 0) {
              let bestB = null;
              for (let bi = 0; bi < beacons.length; bi++) {
                const b = beacons[bi];
                if (!b || !(b.hasUnreadQuestDialogue || b.hasQuestPrompt)) continue;
                if (state.currentBuilding && b.buildingId && b.buildingId !== state.currentBuilding.id) continue;
                if (!state.currentBuilding && b.indoor) continue;
                bestB = b;
                break;
              }
              if (bestB) {
                const wx = bestB.x;
                const wy = (typeof bestB.headAnchorY === 'number') ? (bestB.headAnchorY + 0.16) : ((bestB.y || 0) + 2.15);
                const wz = bestB.z;
                const cp = state._frameCamPos, la = state._frameLookAt;
                let fx = la[0] - cp[0], fy = la[1] - cp[1], fz = la[2] - cp[2];
                const fl = Math.hypot(fx, fy, fz) || 1;
                fx /= fl; fy /= fl; fz /= fl;
                let rx = -fz, ry = 0, rz = fx;
                const rl = Math.hypot(rx, rz) || 1;
                rx /= rl; rz /= rl;
                const ux = ry * fz - rz * fy;
                const uy = rz * fx - rx * fz;
                const uz = rx * fy - ry * fx;
                const dx = wx - cp[0], dy = wy - cp[1], dz = wz - cp[2];
                const vz = dx * fx + dy * fy + dz * fz;
                if (vz > 0.75 && vz < 29.0) {
                  const vx = dx * rx + dy * ry + dz * rz;
                  const vy = dx * ux + dy * uy + dz * uz;
                  const vw = canvas.clientWidth || window.innerWidth || 1280;
                  const vh = canvas.clientHeight || window.innerHeight || 720;
                  const fScale = 1.0 / Math.tan((state._frameFovDeg || 60) * Math.PI / 360.0);
                  const aspect = vw / Math.max(1, vh);
                  const ndcX = (vx / vz) * (fScale / aspect);
                  const ndcY = (vy / vz) * fScale;
                  const sx = (ndcX * 0.5 + 0.5) * vw;
                  const sy = (0.5 - ndcY * 0.5) * vh;
                  if (sx > 64 && sx < vw - 64 && sy > 52 && sy < vh - 110) {
                    const mTxt = document.getElementById('npcWorldMarkerText');
                    if (mTxt) {
                      const distM = Math.round(Math.hypot(wx - state.px, wz - state.pz));
                      mTxt.textContent = '[E] 交谈 · ' + (bestB.name || bestB.speaker || '') + (distM >= 4 ? (' (' + distM + 'm)') : '');
                    }
                    mkrEl.style.left = Math.round(sx) + 'px';
                    mkrEl.style.top = Math.round(sy) + 'px';
                    mkrEl.classList.remove('hidden');
                    showedMarker = true;
                  }
                }
              }
            }
          }
          if (!showedMarker) mkrEl.classList.add('hidden');
        }
        if (!(storyModeActive && storyStage < 3) && !inMenuOrIntro) {
          updateLyricsAndSpectrum(0.08);
        }

        if (fxDrawer && !fxDrawer.classList.contains('hidden') && typeof engine.getStats === 'function') {
          const st = engine.getStats();
          const bEl = document.getElementById('engineStatsBadge');
          const dEl = document.getElementById('engineDetailLine');
          const rBadge = document.getElementById('rscaleBadge');
          if (bEl && st) bEl.textContent = String(st.quality || currentQuality).toUpperCase();
          if (rBadge && st) {
            const labels = { auto: '自适应 60帧', quality: '画质 1.45x', native2x: '原生 2x' };
            const baseLbl = labels[st.renderScaleMode || currentRenderScale] || currentRenderScale;
            const pct = (typeof st.renderScale === 'number' && (st.renderScaleMode || currentRenderScale) === 'auto')
              ? (' ' + Math.round(st.renderScale * 100) + '%')
              : '';
            rBadge.textContent = baseLbl + pct;
          }
          if (dEl && st) {
            const trisK = st.triangles ? Math.round(st.triangles / 1000) + 'k tris' : '';
            const dc = st.drawCalls ? st.drawCalls + ' calls' : '';
            const resArr = Array.isArray(st.resolution) && st.resolution.length >= 2 ? st.resolution : null;
            const dispArr = Array.isArray(st.displayResolution) && st.displayResolution.length >= 2 ? st.displayResolution : null;
            const resTag = resArr
              ? (dispArr && (dispArr[0] !== resArr[0] || dispArr[1] !== resArr[1])
                ? (resArr[0] + 'x' + resArr[1] + '→' + dispArr[0] + 'x' + dispArr[1])
                : (resArr[0] + 'x' + resArr[1]))
              : '';
            const msTag = (typeof st.frameTimeAvgMs === 'number' && st.frameTimeAvgMs > 0) ? (st.frameTimeAvgMs.toFixed(1) + 'ms') : '';
            const fbo = st.fboMode || 'HDR';
            dEl.textContent = [fbo, resTag, msTag, dc, trisK].filter(Boolean).join(' · ');
          }
        }
      }

      requestAnimationFrame(frame);
    }

    // Authoritative Scripted QA API (`window.NOCTURNE_QA`) per Round 5 Contract #32!
    window.NOCTURNE_QA = {
      teleport(x, z, yaw, pitch, py) {
        if (state.titleMenuActive) closeMainMenu();
        if (state.openingCutscene && state.openingCutscene.active) skipOpeningCutscene(true);
        if (state.spyglass && state.spyglass.active) state.spyglass.active = false;
        clearTransientOverlays({ keepToast: true, keepFeedback: true, keepChapterCard: true });
        state.killerCapturedTimer = 0.0;
        resetWingtipTrails();
        state.ravenMorphBurstT = 0.0;
        if (state.finaleCutscene && state.finaleCutscene.active) {
          state.finaleCutscene.active = false;
          state.finaleCutscene.time = 0.0;
          state.finaleCutscene.lastShot = -1;
          if (questStory && typeof questStory.isCutsceneActive === 'function' && questStory.isCutsceneActive() && typeof questStory.setCutsceneActive === 'function') {
            inSkipFinale = true;
            questStory.setCutsceneActive(false, { restoreMode: state.mode === 'firstperson' ? 'firstperson' : 'walk' });
            inSkipFinale = false;
          }
        }
        state.hidePlayer = false;
        if (state.mode !== 'walk' && state.mode !== 'firstperson') setMode('walk');
        state.px = Number(x);
        state.pz = Number(z);
        const bSpec = N.BELFRY_SPEC;
        const inBelfryXY = bSpec && Math.abs(state.px - bSpec.cx) <= 3.25 && Math.abs(state.pz - bSpec.cz) <= 3.25;
        let refY = (typeof py === 'number' && Number.isFinite(py))
          ? (py + 0.5)
          : (inBelfryXY && state.py > (bSpec.minRefY || 25.0) ? state.py + 0.5 : undefined);
        const b = bldgIndex.findBuildingAt(state.px, refY !== undefined ? refY : 1.0, state.pz) || bldgIndex.findBuildingAt(state.px, safeWalkableY(state.px, state.pz, refY) + 0.5, state.pz);
        state.py = b ? (b.oy + 0.02) : safeWalkableY(state.px, state.pz, refY);
        state.vx = 0; state.vz = 0; state.speed = 0;
        if (typeof yaw === 'number' && Number.isFinite(yaw)) {
          state.yaw = yaw;
          state._prevYaw = yaw;
        }
        if (typeof pitch === 'number' && Number.isFinite(pitch)) {
          state.pitch = state.mode === 'firstperson' ? clamp(pitch, -1.25, 1.25) : pitch;
        }
        state.currentBuilding = bldgIndex.findBuildingAt(state.px, state.py + 0.5, state.pz);
        state.indoorBlend = state.currentBuilding ? 1.0 : 0.0;
        enforceWorldAndNpcSafePose();
        pendingHistoryReset = true;
        const cam = state.mode === 'firstperson' ? computeFirstPersonCamera(1.0) : computeWalkCamera(1.0);
        state.lastCamPos[0] = cam.camX; state.lastCamPos[1] = cam.camY; state.lastCamPos[2] = cam.camZ;
        state.lastLookAt[0] = cam.lookX; state.lastLookAt[1] = cam.lookY; state.lastLookAt[2] = cam.lookZ;
        state._frameCamPos[0] = cam.camX; state._frameCamPos[1] = cam.camY; state._frameCamPos[2] = cam.camZ;
        state._frameLookAt[0] = cam.lookX; state._frameLookAt[1] = cam.lookY; state._frameLookAt[2] = cam.lookZ;
        updateCharacterController(0.016, weatherDirector ? weatherDirector.getState().params : null, computeIsFirstPerson(state));
        syncAudioEnvironment(0.016, true);
        updateRegionBanner();
        return this.state();
      },
      openDoor(id, openVal) {
        const d = doorRuntime.doors.find(item => item.id === id);
        if (!d) return { ok: false, error: 'Door not found: ' + id };
        const val = (typeof openVal === 'number' && Number.isFinite(openVal)) ? clamp(openVal, 0, 1) : 1.0;
        d.open = val;
        d.target = val;
        d.qaPinned = true;
        doorRuntime.doorStates[d.id] = val;
        updateDoorDynamics(d);
        return { ok: true, id: d.id, open: d.open, buildingId: d.buildingId, label: d.label };
      },
      closeDoor(id) {
        return this.openDoor(id, 0.0);
      },
      walkTo(tx, tz, maxSteps) {
        if (state.mode !== 'walk' && state.mode !== 'firstperson') setMode('walk');
        const start = [state.px, state.py, state.pz];
        const limit = maxSteps || 180;
        let stuckCount = 0;
        let blocked = false;
        for (let i = 0; i < limit; i++) {
          const dx = tx - state.px;
          const dz = tz - state.pz;
          const rem = Math.hypot(dx, dz);
          if (rem < 0.14) break;
          state.yaw = yawTowards(state.px, state.pz, tx, tz);
          const stepLen = Math.min(rem, 0.16);
          const res = movePlayerSolid((dx / rem) * stepLen, (dz / rem) * stepLen);
          state.speed = res.moved / 0.016;
          triggerStrideFootsteps(res.moved, state.speed, false);
          if (state.mode === 'firstperson') {
            const fpCam = computeFirstPersonCamera(0.016);
            state.lastCamPos[0] = fpCam.camX; state.lastCamPos[1] = fpCam.camY; state.lastCamPos[2] = fpCam.camZ;
            state.lastLookAt[0] = fpCam.lookX; state.lastLookAt[1] = fpCam.lookY; state.lastLookAt[2] = fpCam.lookZ;
            state._frameCamPos[0] = fpCam.camX; state._frameCamPos[1] = fpCam.camY; state._frameCamPos[2] = fpCam.camZ;
            state._frameLookAt[0] = fpCam.lookX; state._frameLookAt[1] = fpCam.lookY; state._frameLookAt[2] = fpCam.lookZ;
          }
          updateCharacterController(0.016);
          if (res.moved < 0.008) {
            stuckCount++;
            if (stuckCount >= 4) { blocked = true; break; }
          } else {
            stuckCount = 0;
          }
        }
        state.speed = 0;
        state.currentBuilding = bldgIndex.findBuildingAt(state.px, state.py + 0.5, state.pz);
        state.indoorBlend = state.currentBuilding ? 1.0 : 0.0;
        pendingHistoryReset = true;
        const cam = state.mode === 'firstperson' ? computeFirstPersonCamera(1.0) : computeWalkCamera(1.0);
        state.lastCamPos[0] = cam.camX; state.lastCamPos[1] = cam.camY; state.lastCamPos[2] = cam.camZ;
        state.lastLookAt[0] = cam.lookX; state.lastLookAt[1] = cam.lookY; state.lastLookAt[2] = cam.lookZ;
        state._frameCamPos[0] = cam.camX; state._frameCamPos[1] = cam.camY; state._frameCamPos[2] = cam.camZ;
        state._frameLookAt[0] = cam.lookX; state._frameLookAt[1] = cam.lookY; state._frameLookAt[2] = cam.lookZ;
        updateCharacterController(0.016);
        syncAudioEnvironment(0.016, true);
        updateRegionBanner();
        return {
          start,
          target: [tx, tz],
          final: [state.px, state.py, state.pz],
          distRemaining: Math.hypot(tx - state.px, tz - state.pz),
          blocked,
          indoor: !!state.currentBuilding,
          buildingId: state.currentBuilding ? state.currentBuilding.id : null
        };
      },
      step(fwd, right, seconds) {
        const dur = seconds || 0.5;
        const steps = Math.max(1, Math.ceil(dur / 0.02));
        const dt = dur / steps;
        const fx = Math.sin(state.yaw), fz = -Math.cos(state.yaw);
        const rx = Math.cos(state.yaw), rz = Math.sin(state.yaw);
        let blocked = false;
        for (let i = 0; i < steps; i++) {
          const r = movePlayerSolid((fx * (fwd || 0) + rx * (right || 0)) * 5.0 * dt, (fz * (fwd || 0) + rz * (right || 0)) * 5.0 * dt);
          if (r.blocked) blocked = true;
          triggerStrideFootsteps(r.moved, r.moved / dt, false);
          if (state.mode === 'firstperson') {
            const fpCam = computeFirstPersonCamera(dt);
            state.lastCamPos[0] = fpCam.camX; state.lastCamPos[1] = fpCam.camY; state.lastCamPos[2] = fpCam.camZ;
            state.lastLookAt[0] = fpCam.lookX; state.lastLookAt[1] = fpCam.lookY; state.lastLookAt[2] = fpCam.lookZ;
            state._frameCamPos[0] = fpCam.camX; state._frameCamPos[1] = fpCam.camY; state._frameCamPos[2] = fpCam.camZ;
            state._frameLookAt[0] = fpCam.lookX; state._frameLookAt[1] = fpCam.lookY; state._frameLookAt[2] = fpCam.lookZ;
          }
          updateCharacterController(dt);
        }
        if (state.mode === 'firstperson' || state.mode === 'walk') {
          const cam = state.mode === 'firstperson' ? computeFirstPersonCamera(0.016) : computeWalkCamera(0.016);
          state.lastCamPos[0] = cam.camX; state.lastCamPos[1] = cam.camY; state.lastCamPos[2] = cam.camZ;
          state.lastLookAt[0] = cam.lookX; state.lastLookAt[1] = cam.lookY; state.lastLookAt[2] = cam.lookZ;
          state._frameCamPos[0] = cam.camX; state._frameCamPos[1] = cam.camY; state._frameCamPos[2] = cam.camZ;
          state._frameLookAt[0] = cam.lookX; state._frameLookAt[1] = cam.lookY; state._frameLookAt[2] = cam.lookZ;
          updateCharacterController(0.016);
        }
        syncAudioEnvironment(0.016, true);
        return { final: [state.px, state.py, state.pz], blocked, indoor: !!state.currentBuilding, buildingId: state.currentBuilding ? state.currentBuilding.id : null };
      },
      getDoors() {
        return doorRuntime.doors.map(d => ({
          id: d.id,
          buildingId: d.buildingId,
          label: d.label,
          cx: d.cx, cz: d.cz, y0: d.y0,
          inX: d.inX, inZ: d.inZ,
          outPtX: d.outPtX, outPtZ: d.outPtZ,
          outX: d.outX, outZ: d.outZ,
          open: d.open,
          dist: Math.hypot(state.px - d.cx, state.pz - d.cz)
        }));
      },
      getBuildings() {
        return bldgIndex.list.map(r => ({
          id: r.id,
          kind: r.b.kind,
          interiorType: r.b.interiorType,
          displayName: r.displayName,
          cx: r.ox, cz: r.oz, floorY: r.oy,
          width: r.b.width, depth: r.b.depth, yaw: r.b.yaw
        }));
      },
      setCamera(pos, lookAt) {
        if (!Array.isArray(pos) || !Array.isArray(lookAt) || pos.length < 3 || lookAt.length < 3) return null;
        state.qaCameraOverride = {
          pos: [Number(pos[0]), Number(pos[1]), Number(pos[2])],
          lookAt: [Number(lookAt[0]), Number(lookAt[1]), Number(lookAt[2])]
        };
        state.lastCamPos = state.qaCameraOverride.pos.slice();
        state.lastLookAt = state.qaCameraOverride.lookAt.slice();
        pendingHistoryReset = true;
        return this.state();
      },
      clearCameraOverride() {
        state.qaCameraOverride = null;
        pendingHistoryReset = true;
        return this.state();
      },
      setMode(m) {
        const target = normalizeMode(m);
        setMode(target);
        if (state.mode === 'firstperson') {
          enforceWorldAndNpcSafePose();
          const cam = computeFirstPersonCamera(1.0);
          state.lastCamPos[0] = cam.camX; state.lastCamPos[1] = cam.camY; state.lastCamPos[2] = cam.camZ;
          state.lastLookAt[0] = cam.lookX; state.lastLookAt[1] = cam.lookY; state.lastLookAt[2] = cam.lookZ;
          state._frameCamPos[0] = cam.camX; state._frameCamPos[1] = cam.camY; state._frameCamPos[2] = cam.camZ;
          state._frameLookAt[0] = cam.lookX; state._frameLookAt[1] = cam.lookY; state._frameLookAt[2] = cam.lookZ;
          updateCharacterController(0.016, weatherDirector ? weatherDirector.getState().params : null, true);
        } else if (state.mode === 'walk') {
          enforceWorldAndNpcSafePose();
          const cam = computeWalkCamera(1.0);
          state.lastCamPos[0] = cam.camX; state.lastCamPos[1] = cam.camY; state.lastCamPos[2] = cam.camZ;
          state.lastLookAt[0] = cam.lookX; state.lastLookAt[1] = cam.lookY; state.lastLookAt[2] = cam.lookZ;
          state._frameCamPos[0] = cam.camX; state._frameCamPos[1] = cam.camY; state._frameCamPos[2] = cam.camZ;
          state._frameLookAt[0] = cam.lookX; state._frameLookAt[1] = cam.lookY; state._frameLookAt[2] = cam.lookZ;
          updateCharacterController(0.016, weatherDirector ? weatherDirector.getState().params : null, false);
        } else if (state.mode === 'raven') {
          if (playerRaven && typeof playerRaven.update === 'function') {
            playerRaven.update(0.016, {
              x: state.px, y: state.py, z: state.pz,
              yaw: state.yaw, pitch: state.pitch, bank: state.ravenBank || 0,
              speed: state.ravenSpeed || 24.0, flapDrive: 0.6,
              gliding: false, diving: false, cryPulse: 0, morphBurstT: state.ravenMorphBurstT || 0, time: state.time
            });
          }
          const rFwdX = Math.sin(state.yaw), rFwdZ = -Math.cos(state.yaw);
          const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
          const gDist = 2.4;
          const camX = state.px - rFwdX * cp * gDist;
          const camZ = state.pz - rFwdZ * cp * gDist;
          const camY = Math.max(WATER_Y + 0.95, safeWalkableY(camX, camZ, state.py + 0.5) + 0.70, state.py - sp * gDist + 0.62);
          state.lastLookAt = [state.px + rFwdX * 3.8, state.py + 0.14 + sp * 1.4, state.pz + rFwdZ * 3.8];
          state.lastCamPos = [camX, camY, camZ];
        } else if (state.mode === 'gondola') {
          const gp = safeGondolaPose(state.gondolaT);
          state.gondolaPose = gp;
          state.px = gp.x; state.py = gp.y + 0.56; state.pz = gp.z;
          const lookYaw = gp.yaw + Math.PI + state.yaw;
          const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
          if (state.gondolaFirstPerson) {
            state.lastCamPos = [gp.x, gp.y + 1.48, gp.z];
            state.lastLookAt = [gp.x + Math.sin(lookYaw) * cp * 6.0, gp.y + 1.48 + sp * 6.0, gp.z - Math.cos(lookYaw) * cp * 6.0];
          } else {
            const dist = clamp(state.camDist, 4.4, 14.0);
            const lx = gp.x, ly = gp.y + 1.25, lz = gp.z;
            state.lastLookAt = [lx, ly, lz];
            state.lastCamPos = [
              lx - Math.sin(lookYaw) * cp * dist,
              Math.max(WATER_Y + 0.85, ly - sp * dist + 1.15),
              lz + Math.cos(lookYaw) * cp * dist
            ];
          }
        }
        pendingHistoryReset = true;
        return this.state();
      },
      setGondolaProgress(tNorm) {
        const u = ((Number(tNorm) || 0) % 1.0 + 1.0) % 1.0;
        state.gondolaT = u;
        if (state.mode === 'gondola') {
          const gp = safeGondolaPose(u);
          state.gondolaPose = gp;
          state.px = gp.x; state.py = gp.y + 0.56; state.pz = gp.z;
          const lookYaw = gp.yaw + Math.PI + state.yaw;
          const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
          if (state.gondolaFirstPerson) {
            state.lastCamPos = [gp.x, gp.y + 1.48, gp.z];
            state.lastLookAt = [gp.x + Math.sin(lookYaw) * cp * 6.0, gp.y + 1.48 + sp * 6.0, gp.z - Math.cos(lookYaw) * cp * 6.0];
          } else {
            const dist = clamp(state.camDist, 4.4, 14.0);
            const lx = gp.x, ly = gp.y + 1.25, lz = gp.z;
            state.lastLookAt = [lx, ly, lz];
            state.lastCamPos = [
              lx - Math.sin(lookYaw) * cp * dist,
              Math.max(WATER_Y + 0.85, ly - sp * dist + 1.15),
              lz + Math.cos(lookYaw) * cp * dist
            ];
          }
          pendingHistoryReset = true;
        }
        return this.state();
      },
      setTime(sec) {
        const t = Number(sec);
        if (Number.isFinite(t)) {
          state.time = t;
          state.tramProgress = ((t * 0.0105) % 1.0 + 1.0) % 1.0;
          state.tramT = state.tramProgress;
          audio.seekSync(t);
          if (state.mode === 'cinema') {
            const shot = computeCinemaShot(t);
            lastCinemaShotIdx = shot.shotIdx;
            let camX = shot.camX, camY = shot.camY, camZ = shot.camZ;
            const camBldg = bldgIndex.findBuildingAt(camX, camY, camZ);
            state.currentBuilding = camBldg;
            state.indoorBlend = camBldg ? 1.0 : 0.0;
            if (camBldg) {
              const ceilLimit = camBldg.oy + (camBldg.b.interiorHeight || 4.0) - 0.32;
              if (camY > ceilLimit) camY = ceilLimit;
            } else {
              camY = Math.max(WATER_Y + 1.0, safeWalkableY(camX, camZ) + 1.0, camY);
            }
            state.px = shot.lookX;
            state.pz = shot.lookZ;
            state.py = camBldg ? (camBldg.oy + 0.02) : Math.max(WATER_Y + 0.4, safeWalkableY(state.px, state.pz));
            state.lastCamPos = [camX, camY, camZ];
            state.lastLookAt = [shot.lookX, shot.lookY, shot.lookZ];
            pendingHistoryReset = true;
          }
          syncAudioEnvironment(0.016, true);
          updateRegionBanner();
        }
        return this.state();
      },
      state() {
        const st = (typeof engine.getStats === 'function') ? engine.getStats() : null;
        const isIndoor = !!state.currentBuilding;
        const bridgeY = (typeof N.getBridgeDeckHeight === 'function') ? N.getBridgeDeckHeight(state.px, state.pz) : -999;
        const skyCovered = isIndoor || (Number.isFinite(bridgeY) && bridgeY > state.py + 0.5);
        const isFP = state.mode === 'firstperson' || (state.mode === 'gondola' && !!state.gondolaFirstPerson);
        const wiSt = worldInteractions ? worldInteractions.getState() : null;
        const kSt = killerAI ? killerAI.getState() : null;
        const ws = weatherDirector ? weatherDirector.getState() : null;
        const curWeatherId = state.weatherId || (ws ? ws.currentId : 'rain_mist');
        return {
          x: state.px,
          y: state.py,
          z: state.pz,
          yaw: state.yaw,
          pitch: state.pitch,
          camPos: state.lastCamPos,
          lookAt: state.lastLookAt,
          mode: state.mode,
          initialMode,
          firstPerson: isFP,
          gondolaFirstPerson: !!state.gondolaFirstPerson,
          gondolaT: state.gondolaT,
          gondolaBridgeId: state.gondolaPose ? state.gondolaPose.bridgeId : null,
          nearPlane: isFP ? 0.055 : 0.20,
          eyePos: isFP && state.lastCamPos ? state.lastCamPos.slice() : [state.px, state.py + 1.68, state.pz],
          pointerLocked: document.pointerLockElement === canvas,
          indoor: isIndoor,
          isIndoor,
          skyCovered,
          buildingId: state.currentBuilding ? state.currentBuilding.id : null,
          buildingName: state.currentBuilding ? state.currentBuilding.displayName : null,
          fps: Math.round(state.fpsSmooth),
          quality: currentQuality,
          frameTimeMs: st ? st.frameTimeMs : null,
          frameTimeAvgMs: st ? st.frameTimeAvgMs : null,
          frameTimeP95Ms: st ? st.frameTimeP95Ms : null,
          resolution: st ? st.resolution : [canvas.width, canvas.height],
          dpr: st ? st.dpr : (window.devicePixelRatio || 1),
          glErrors: st ? st.glErrors : [],
          charDebug: (character && typeof character.debugState === 'function') ? character.debugState() : null,
          fxOptions: Object.assign({}, fxOptions),
          audioState: audio.ctx ? audio.ctx.state : 'uninitialized',
          audioDecoded: audio.decoded,
          audioPlaying: !!audio.playing,
          audioStage: storyStage,
          storyModeActive: !!storyModeActive,
          chaseAudioActive: !!audio.chaseAudioActive,
          heartbeatBpm: kSt ? kSt.heartbeatBpm : 65,
          stealth: !!state.stealth,
          stealthCrouchBlend: Number((state.stealthCrouchBlend || 0).toFixed(3)),
          stealthSlipTimer: Number((state.stealthSlipTimer || 0).toFixed(3)),
          injured: !!state.injured,
          killerProximity: Number((state.killerProximity || 0).toFixed(3)),
          hiding: !!state.hiding,
          activeHideKind: state.activeHideKind || null,
          seated: !!state.seated,
          stamina: Number(((typeof state.stamina === 'number' && Number.isFinite(state.stamina)) ? state.stamina : 100.0).toFixed(2)),
          staminaExhausted: !!state.staminaExhausted,
          isSprinting: !!(state.isSprinting || state.darkRunning),
          darkRunning: !!state.darkRunning,
          inDialogue: !!(
            activeModal === 'dialogue' ||
            activeModal === 'puzzle' ||
            !!(questStory && typeof questStory.getDialogueState === 'function' && questStory.getDialogueState()) ||
            !!(questStory && typeof questStory.isInDialogueOrPuzzle === 'function' && questStory.isInDialogueOrPuzzle()) ||
            !!state.titleMenuActive ||
            !!(state.openingCutscene && state.openingCutscene.active) ||
            !!(state.finaleCutscene && state.finaleCutscene.active)
          ),
          killerMode: kSt ? (kSt.mode || kSt.state || 'PATROL') : 'PATROL',
          killerDist: kSt ? (typeof kSt.distToPlayer === 'number' ? kSt.distToPlayer : kSt.dist) : null,
          killerEffectiveSightRange: (kSt && typeof kSt.effectiveSightRange === 'number') ? kSt.effectiveSightRange : null,
          killerDotOnMap: false,
          heldItem: (wiSt && wiSt.heldItem) ? { type: wiSt.heldItem.type, label: wiSt.heldItem.label, active: !!wiSt.heldItem.active } : null,
          ravenUnlocked: !(isIndoor || (storyModeActive && killerAI && killerAI.isChasing())),
          petalDrawCount: st && typeof st.petalDrawCount === 'number' ? st.petalDrawCount : 0,
          rainDrawCount: st && typeof st.rainDrawCount === 'number' ? st.rainDrawCount : 0,
          worldBounds: WORLD_BOUNDS,
          audioDuration: audio.duration,
          audioMetrics: audio.getMetrics(),
          alleyEnclosure: Number((state.alleyEnclosure || 0).toFixed(3)),
          isSottoportego: !!state.isSottoportego,
          alleyCorridorWidth: Number((state.alleyCorridorWidth || 99).toFixed(2)),
          doorCount: doorRuntime.doors.length,
          buildingCount: bldgIndex.list.length,
          weatherState: curWeatherId,
          weatherId: curWeatherId,
          timeOfDay: ws ? (ws.timeOfDay || 'night') : 'night',
          todParams: ws ? ws.todParams : null,
          questAct: cachedQuestState ? cachedQuestState.actId : null,
          titleMenuActive: !!state.titleMenuActive,
          openingCutsceneActive: !!(state.openingCutscene && state.openingCutscene.active),
          openingCutsceneKind: state.openingCutscene ? state.openingCutscene.kind : null,
          minimapOpen: !!state.minimapOpen,
          fpsLimit: state.fpsLimit,
          language: state.language,
          baseFovDeg: state.baseFovDeg,
          mouseSensitivity: state.mouseSensitivity,
          pbrAssetsLoaded: textures ? (textures.loadedCount || 0) : 0,
          pbrAssetsExpected: textures ? (textures.expectedCount || 0) : 0,
          pbrAssetsFailed: textures ? (textures.failedCount || 0) : 0,
          charAtlasLoaded: !!(textures && textures.charAtlasLoaded),
          pbrAssetsReady: !!(textures && ((textures.expectedCount || 0) === 0 || (textures.loadedCount || 0) + (textures.failedCount || 0) >= (textures.expectedCount || 0))),
          stats: st
        };
      },
      getQuestState() {
        return refreshQuestSnapshot();
      },
      getNPCs() {
        return npcManager ? npcManager.getNPCs() : [];
      },
      interactNPC(npcId) {
        if (!questStory) return { ok: false, error: 'questStory unavailable' };
        const res = questStory.interactNPC(npcId);
        refreshQuestSnapshot();
        syncWeatherDrawerUI();
        if (res && res.ok) {
          openDialogueModal(res);
          const fb0 = res.feedback || res.feedbackPayload;
          if (fb0 && typeof fb0 === 'object') applyQuestFeedbackPayload(fb0);
        }
        return res;
      },
      selectDialogueChoice(idx) {
        const res = handleDialogueChoice(typeof idx === 'number' ? idx : 0);
        return {
          ok: true,
          activeModal,
          dialogueNpcId: activeDialogueNpcId,
          result: res || null,
          feedback: this.getFeedbackBannerState(),
          questState: refreshQuestSnapshot()
        };
      },
      triggerQuestPing(opts) {
        const ping = triggerQuestPing(opts || { source: 'qa' });
        return Object.assign({ ok: true }, ping, { mapDebug: this.getMapDebugState() });
      },
      openFullMap(forceOpen) {
        return openFullMap(forceOpen);
      },
      getMapDebugState() {
        const dbg = (mapNav && typeof mapNav.getDebugState === 'function')
          ? mapNav.getDebugState()
          : { killerDotDrawn: false, pingActive: false, trailPointsCount: 0, compassActive: false };
        const cw = document.getElementById('compassBarWrap');
        return Object.assign({}, dbg, {
          killerDotDrawn: false,
          fullMapOpen: activeModal === 'fullmap',
          minimapOpen: !!state.minimapOpen,
          compassActive: !!(compassCanvas && cw && !cw.classList.contains('hidden'))
        });
      },
      getFeedbackBannerState() {
        const bEl = document.getElementById('questFeedbackBanner');
        return {
          active: !!state.feedbackBanner.active,
          visible: !!(bEl && !bEl.classList.contains('hidden')),
          timer: Number((state.feedbackBanner.timer || 0).toFixed(2)),
          kicker: state.feedbackBanner.kicker,
          headline: state.feedbackBanner.headline,
          subline: state.feedbackBanner.subline,
          kind: state.feedbackBanner.kind,
          chapterCardActive: !!state.chapterCard.active,
          unreadJournalCount: state.unreadJournalCount || 0
        };
      },
      getDialogueCameraState() {
        return {
          active: !!(state.dialogueCam && state.dialogueCam.active),
          blend: Number(((state.dialogueCam && state.dialogueCam.blend) || 0).toFixed(3)),
          npcId: state.dialogueCam ? state.dialogueCam.npcId : null,
          camPos: state.dialogueCam ? state.dialogueCam.camPos.slice() : [0, 0, 0],
          lookAt: state.dialogueCam ? state.dialogueCam.lookAt.slice() : [0, 0, 0],
          fovDeg: state.dialogueCam ? state.dialogueCam.fovDeg : 60
        };
      },
      openActivePuzzle(puzzleId) {
        if (!questStory) return { ok: false, error: 'questStory unavailable' };
        const res = questStory.openActivePuzzle(puzzleId);
        refreshQuestSnapshot();
        if (res && res.ok && res.puzzle) openPuzzleModal(res.puzzle);
        return res;
      },
      openPracticePuzzle(puzzleId) {
        return openPracticePuzzleById(puzzleId);
      },
      solveCurrentPuzzle() {
        if (!questStory) return { ok: false, error: 'questStory unavailable' };
        const res = questStory.solveCurrentPuzzle();
        refreshQuestSnapshot();
        syncWeatherDrawerUI();
        if (res && (res.solved || res.completed || res.ok)) {
          closeAllModals(false);
        }
        return res;
      },
      runFullQuestSmokeTest() {
        if (!questStory) return { passed: false, error: 'questStory unavailable' };
        const res = questStory.runFullQuestSmokeTest();
        closeAllModals(false);
        refreshQuestSnapshot();
        syncWeatherDrawerUI();
        return res;
      },
      setWeather(stateId, opts) {
        if (!weatherDirector) return null;
        clearStaleLightningToast(stateId);
        weatherDirector.setWeather(stateId, opts || { source: 'manual', lock: true });
        syncWeatherDrawerUI();
        return this.getWeather();
      },
      getWeather() {
        if (!weatherDirector) return null;
        const st = weatherDirector.getState();
        if (!st) return null;
        const p = st.params || {};
        return Object.assign({}, st, {
          params: Object.assign({}, p, {
            windVec: Array.isArray(p.windVec) ? p.windVec.slice() : [0, 0]
          }),
          lightningPos: Array.isArray(st.lightningPos) ? st.lightningPos.slice() : [0, 0, 0]
        });
      },
      setTimeOfDay(id, opts) {
        if (!weatherDirector || typeof weatherDirector.setTimeOfDay !== 'function') return null;
        const ok = weatherDirector.setTimeOfDay(id, opts);
        syncWeatherDrawerUI();
        const st = weatherDirector.getState();
        return {
          ok,
          timeOfDay: st ? st.timeOfDay : null,
          weatherId: st ? st.targetId : null,
          todParams: st ? st.todParams : null
        };
      },
      getTimeOfDay() {
        return (weatherDirector && typeof weatherDirector.getTimeOfDay === 'function')
          ? weatherDirector.getTimeOfDay()
          : 'night';
      },
      getAudioMetrics() {
        return audio.getMetrics();
      },
      async ensureAudioDecoded() {
        await audio.resumeNow();
        await audio.ensureDecoded();
        return audio.getMetrics();
      },
      isInSafeZone() {
        const inDlg = (
          activeModal === 'dialogue' ||
          activeModal === 'puzzle' ||
          !!(questStory && typeof questStory.getDialogueState === 'function' && questStory.getDialogueState()) ||
          !!(questStory && typeof questStory.isInDialogueOrPuzzle === 'function' && questStory.isInDialogueOrPuzzle()) ||
          !!state.titleMenuActive ||
          !!(state.openingCutscene && state.openingCutscene.active) ||
          !!(state.finaleCutscene && state.finaleCutscene.active)
        );
        return { inDialogue: inDlg, inNpcSafeZone: false, inSafeZone: !!inDlg };
      },
      triggerLightning(worldPos) {
        if (!weatherDirector) return null;
        weatherDirector.triggerLightningStrike(worldPos);
        return this.getWeather();
      },
      triggerFinaleCutscene() {
        startFinaleCutscene();
        return {
          active: !!(state.finaleCutscene && state.finaleCutscene.active),
          time: state.finaleCutscene ? state.finaleCutscene.time : 0,
          camPos: state.lastCamPos,
          lookAt: state.lastLookAt
        };
      },
      setFinaleCutsceneTime(sec) {
        if (!state.finaleCutscene.active) startFinaleCutscene();
        const t = clamp(Number(sec) || 0, 0.0, 10.0);
        state.finaleCutscene.time = t;
        const shot = computeFinaleCutsceneCamera(t);
        state.finaleCutscene.lastShot = shot.shotIdx;
        if (t >= 3.3 && weatherDirector) {
          weatherDirector.setWeather('moonlit_petals', { source: 'story', unlock: true, immediate: true });
          syncWeatherDrawerUI();
        }
        state.roseBurst = t >= 3.3 ? 2.0 : Math.max(state.roseBurst, 1.4);
        state.hidePlayer = shot.shotIdx > 0;
        if (shot.shotIdx === 0) {
          const angelYaw = -2.35, ac = Math.cos(angelYaw), as = Math.sin(angelYaw);
          state.px = cemeteryPos[0] - 1.08 * ac + 2.18 * as;
          state.pz = cemeteryPos[2] - 1.08 * as - 2.18 * ac;
          state.py = cemeteryPos[1];
          state.yaw = yawTowards(state.px, state.pz, cemeteryPos[0], cemeteryPos[2]);
        }
        state.lastCamPos[0] = shot.camX; state.lastCamPos[1] = shot.camY; state.lastCamPos[2] = shot.camZ;
        state.lastLookAt[0] = shot.lookX; state.lastLookAt[1] = shot.lookY; state.lastLookAt[2] = shot.lookZ;
        state._frameCamPos[0] = shot.camX;
        state._frameCamPos[1] = shot.camY;
        state._frameCamPos[2] = shot.camZ;
        state._frameLookAt[0] = shot.lookX;
        state._frameLookAt[1] = shot.lookY;
        state._frameLookAt[2] = shot.lookZ;
        state._frameFovDeg = shot.fovDeg;
        pendingHistoryReset = true;
        return {
          active: true,
          time: t,
          shotIdx: shot.shotIdx,
          camPos: state.lastCamPos,
          lookAt: state.lastLookAt,
          fovDeg: shot.fovDeg,
          weatherState: weatherDirector ? weatherDirector.getState().currentId : null
        };
      },
      skipFinaleCutscene() {
        const skipped = skipFinaleCutscene(false);
        return {
          skipped,
          active: !!(state.finaleCutscene && state.finaleCutscene.active),
          mode: state.mode,
          actId: cachedQuestState ? cachedQuestState.actId : null,
          state: this.state()
        };
      },
      getSpyglassState() {
        return {
          active: !!(state.spyglass && state.spyglass.active),
          fov: state.spyglass ? state.spyglass.fov : 20.0,
          yaw: state.spyglass ? state.spyglass.yaw : state.yaw,
          pitch: state.spyglass ? state.spyglass.pitch : state.pitch
        };
      },
      getBelfryState() {
        return {
          x: state.px,
          y: state.py,
          z: state.pz,
          yaw: state.yaw,
          pitch: state.pitch,
          fovDeg: state._frameFovDeg,
          bellRingEnergy: state.bellRingEnergy,
          bellRingPhase: state.bellRingPhase,
          spyglass: this.getSpyglassState()
        };
      },
      ringBelfryBell() {
        return ringBelfryBell();
      },
      getRenderScale() {
        return currentRenderScale;
      },
      setRenderScale(mode) {
        setRenderScale(mode, false);
        return currentRenderScale;
      },
      getQuality() {
        return currentQuality;
      },
      setQuality(q) {
        setQuality(q, true);
        return currentQuality;
      },
      getPianoKeyStates() {
        if (!state.pianoKeyStates) return [];
        const activeIndices = [];
        let maxAmp = 0;
        for (let i = 0; i < state.pianoKeyStates.length; i++) {
          const v = state.pianoKeyStates[i];
          if (v > 0.01) activeIndices.push(i);
          if (v > maxAmp) maxAmp = v;
        }
        return {
          activeCount: activeIndices.length,
          activeIndices,
          maxAmp: Number(maxAmp.toFixed(3)),
          pianoAutoPlaying: !!state.pianoAutoPlaying,
          values: Array.from(state.pianoKeyStates)
        };
      },
      getPianoSpots() {
        return (interiors && Array.isArray(interiors.pianoSpots)) ? interiors.pianoSpots.slice() : [];
      },
      playPianoAutoDemo() {
        startPianoAutoPlay();
        return {
          ok: true,
          pianoAutoPlaying: !!state.pianoAutoPlaying,
          isFreePlay: !!currentPianoConcertMeta.isFreePlay,
          allowSolveAct5: !!currentPianoConcertMeta.allowSolveAct5
        };
      },
      getBlackCats() {
        const list = staticWorld.blackCats || N.BLACK_CATS || [];
        return list.map(c => ({
          id: c.id,
          name: c.name,
          x: c.x,
          y: c.y,
          z: c.z,
          yaw: c.yaw,
          petted: state.catsPetted.has(c.id)
        }));
      },
      interactNearest() {
        const res = triggerLandmarkAction();
        return {
          ok: !!res,
          kind: res ? res.kind : null,
          target: res || null
        };
      },
      startStoryMode(opts) {
        const res = startStoryMode(opts);
        updateCharacterController(0.016, weatherDirector ? weatherDirector.getState().params : null, computeIsFirstPerson(state));
        syncAudioEnvironment(0.016, true);
        return Object.assign({}, res, {
          killerState: this.getKillerState(),
          state: this.state()
        });
      },
      openMainMenu() {
        const res = openMainMenu();
        return Object.assign({}, res, { state: this.state() });
      },
      closeMainMenu() {
        const res = closeMainMenu();
        return Object.assign({}, res, { state: this.state() });
      },
      startStoryFromMenu(opts) {
        const o = Object.assign({ withIntro: true }, opts || {});
        const res = startStoryMode(o);
        updateCharacterController(0.016, weatherDirector ? weatherDirector.getState().params : null, computeIsFirstPerson(state));
        syncAudioEnvironment(0.016, true);
        return Object.assign({}, res, {
          killerState: this.getKillerState(),
          state: this.state()
        });
      },
      startFreeRoamFromMenu(opts) {
        const o = Object.assign({ withIntro: true }, opts || {});
        const res = startFreeRoamMode(o);
        updateCharacterController(0.016, weatherDirector ? weatherDirector.getState().params : null, computeIsFirstPerson(state));
        syncAudioEnvironment(0.016, true);
        return Object.assign({}, res, { state: this.state() });
      },
      openSettingsModal(openBool) {
        const res = openSettingsModal(openBool);
        return Object.assign({}, res, { state: this.state() });
      },
      setLanguage(lang) {
        const res = setLanguage(lang);
        return Object.assign({}, res, { state: this.state() });
      },
      setFpsLimit(limit) {
        const res = setFpsLimit(limit, true);
        return Object.assign({}, res, { state: this.state() });
      },
      toggleMinimap(forceBool) {
        const res = toggleMinimap(forceBool);
        return Object.assign({}, res, { state: this.state() });
      },
      skipOpeningCutscene() {
        const res = skipOpeningCutscene(false);
        return Object.assign({}, res, { state: this.state() });
      },
      waitForAssets() {
        const snap = () => ({
          loaded: textures ? (textures.loadedCount || 0) : 0,
          expected: textures ? (textures.expectedCount || 0) : 0,
          failed: textures ? (textures.failedCount || 0) : 0,
          charAtlasLoaded: !!(textures && textures.charAtlasLoaded),
          ready: true
        });
        if (textures && textures.ready && typeof textures.ready.then === 'function') {
          return textures.ready.then(() => {
            pendingHistoryReset = true;
            return snap();
          });
        }
        return Promise.resolve(snap());
      },
      getKillerState() {
        return killerAI ? killerAI.getState() : null;
      },
      spawnKillerChaseTest(opts) {
        const o = opts || {};
        storyModeActive = true;
        storyStage = 2;
        if (state.mode === 'raven') setMode('firstperson');
        if (killerAI) {
          let killerPos = o.killerPos;
          const hasFraming = !killerPos && (o.inFront || (typeof o.distance === 'number' && o.distance > 0));
          if (hasFraming) {
            const d = (typeof o.distance === 'number' && o.distance > 0) ? o.distance : 2.8;
            const kx = state.px + Math.sin(state.yaw) * d;
            const kz = state.pz - Math.cos(state.yaw) * d;
            killerPos = [kx, getGroundHeight(kx, kz, state.py + 1.0), kz];
          }
          const targetPos = o.targetPos || [state.px, state.py, state.pz];
          let targetArg;
          if (killerPos) {
            targetArg = { killerPos, targetPos };
            if (hasFraming || Number.isFinite(o.holdSeconds)) {
              targetArg.holdSeconds = Number.isFinite(o.holdSeconds) ? o.holdSeconds : 0.8;
            }
          } else {
            targetArg = targetPos;
          }
          killerAI.forceChase(targetArg);
          const kRes = killerAI.update(0.016, state.time, {
            x: state.px, y: state.py, z: state.pz,
            stealth: !!state.stealth, hiding: !!state.hiding, ravenMode: false,
            sprinting: !!state.isSprinting, lanternOn: !state.stealth && !state.hiding,
            inDialogue: false, inSafeZone: false
          });
          if (kRes) {
            state.adrenalinePulse = kRes.adrenaline || 0.75;
            audio.updateStage2HorrorAudio(0.016, kRes.state, kRes.heartbeatBpm || 138, kRes.adrenaline || 0.75, 2);
          }
        }
        syncModeChrome();
        updateStoryHudUI();
        return {
          ok: true,
          storyModeActive,
          storyStage,
          chaseAudioActive: !!audio.chaseAudioActive,
          audioPlaying: !!audio.playing,
          killerState: this.getKillerState(),
          state: this.state()
        };
      },
      inflictTestInjury() {
        state.injured = true;
        state.injuryFlash = 0.0;
        updateStoryHudUI();
        return { injured: state.injured };
      },
      giveMedkit(count) {
        const res = (worldInteractions && typeof worldInteractions.giveMedkitForQA === 'function')
          ? worldInteractions.giveMedkitForQA(count)
          : null;
        updateStoryHudUI();
        return res;
      },
      useMedkit() {
        return triggerUseMedkit();
      },
      throwBasketItem() {
        return triggerBasketThrowOrUse();
      },
      getItems() {
        return (worldInteractions && typeof worldInteractions.getItems === 'function') ? worldInteractions.getItems() : [];
      },
      getHidingSpots() {
        return (worldInteractions && typeof worldInteractions.getHidingSpots === 'function') ? worldInteractions.getHidingSpots() : [];
      },
      openPauseMenu(forceBool) {
        return openPauseMenu(forceBool);
      },
      isPaused() {
        return !!state.paused;
      },
      saveGame(reason) {
        return saveGameProgress(reason || 'manual', { silent: false });
      },
      loadGame() {
        return loadGameProgress({ silent: false });
      },
      hasSavedGame() {
        return !!readSavedGameRaw();
      },
      getSavedGameMeta() {
        return readSavedGameRaw();
      },
      clearSavedGame() {
        return clearSavedGame();
      },
      testRavenFlight(opts) {
        const o = opts || {};
        if (o.teleportOutdoors || state.currentBuilding) {
          this.teleport(0, 42, 0, 0.04, 0);
        }
        const mRes = setMode('raven');
        if (mRes && mRes.ok === false) {
          return Object.assign({}, mRes, { mode: state.mode, state: this.state() });
        }
        const dur = Number.isFinite(o.seconds) ? clamp(o.seconds, 0.02, 2.0) : 0.25;
        const steps = Math.max(1, Math.ceil(dur / 0.02));
        const dtStep = dur / steps;
        for (let i = 0; i < steps; i++) {
          state.time += dtStep;
          const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
          const fx = Math.sin(state.yaw), fz = -Math.cos(state.yaw);
          const spd = o.dive ? 52.0 : 32.0;
          state.ravenSpeed = spd;
          state.ravenBank = o.bank !== undefined ? clamp(o.bank, -0.733, 0.733) : 0.35;
          const rBound = WORLD_BOUNDS - 6.0;
          let nx = clamp(state.px + fx * cp * spd * dtStep, -rBound, rBound);
          let nz = clamp(state.pz + fz * cp * spd * dtStep, -rBound, rBound);
          const rCol = collisionWorld.resolveCircle(nx, state.py, nz, 0.45, 0.6);
          if (rCol && rCol.hit) {
            nx = clamp(rCol.x, -rBound, rBound);
            nz = clamp(rCol.z, -rBound, rBound);
          }
          state.px = nx;
          state.pz = nz;
          const floorY = Math.max(WATER_Y + 1.2, safeWalkableY(state.px, state.pz, state.py + 0.5) + 0.85);
          state.py = clamp(state.py + (sp * spd + (o.climb ? 8.0 : 0.0)) * dtStep, floorY, 165.0);
          if (playerRaven) {
            playerRaven.update(dtStep, {
              x: state.px, y: state.py, z: state.pz,
              yaw: state.yaw, pitch: state.pitch, bank: state.ravenBank,
              speed: state.ravenSpeed, flapDrive: 0.9,
              gliding: false, diving: !!o.dive, cryPulse: 0, morphBurstT: state.ravenMorphBurstT, time: state.time
            });
            const tips = playerRaven.getWingtipPositions();
            if (tips && tips.left && tips.right) updateWingtipTrails(dtStep, tips.left, tips.right);
          }
        }
        const rFwdX = Math.sin(state.yaw), rFwdZ = -Math.cos(state.yaw);
        const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
        const gDist = 2.4;
        const camX = state.px - rFwdX * cp * gDist;
        const camZ = state.pz - rFwdZ * cp * gDist;
        const camY = Math.max(WATER_Y + 0.95, safeWalkableY(camX, camZ, state.py + 0.5) + 0.70, state.py - sp * gDist + 0.62);
        state.lastLookAt = [state.px + rFwdX * 3.8, state.py + 0.14 + sp * 1.4, state.pz + rFwdZ * 3.8];
        state.lastCamPos = [camX, camY, camZ];
        return {
          ok: true,
          mode: state.mode,
          pos: [state.px, state.py, state.pz],
          speed: state.ravenSpeed,
          bank: state.ravenBank,
          wingtips: playerRaven ? playerRaven.getWingtipPositions() : null,
          trailPoints: _trailCount,
          state: this.state()
        };
      },
      testSitNearest(opts) {
        if (!worldInteractions) return { ok: false, error: 'worldInteractions unavailable' };
        const o = opts || {};
        if (state.mode === 'raven') setMode('firstperson');
        resetWingtipTrails();
        state.ravenMorphBurstT = 0.0;
        let seat = worldInteractions.getNearestSeat(state.px, state.py, state.pz, o.maxDist || 8.0);
        if (!seat) {
          const allSeats = worldInteractions.getSeats();
          if (allSeats.length > 0) {
            let best = allSeats[0], bestD = 1e9;
            for (let i = 0; i < allSeats.length; i++) {
              const s = allSeats[i];
              const d = Math.hypot(s.x - state.px, s.z - state.pz);
              if (d < bestD) { bestD = d; best = s; }
            }
            this.teleport(best.x, best.z, best.yaw || 0, 0, best.y);
            seat = worldInteractions.getNearestSeat(state.px, state.py, state.pz, 4.0);
          }
        }
        if (!seat) return { ok: false, error: 'No seat available' };
        const res = worldInteractions.sit(seat.id);
        if (!res) return { ok: false, error: 'sit() failed' };
        state.preSitMode = state.mode === 'walk' ? 'walk' : 'firstperson';
        state.seated = true;
        state.hiding = false;
        state.px = res.x; state.py = res.y; state.pz = res.z;
        state.yaw = res.yaw !== undefined ? res.yaw : state.yaw;
        state._prevYaw = state.yaw;
        const fpCam = computeFirstPersonCamera(0.016);
        state.lastCamPos = [fpCam.camX, fpCam.camY, fpCam.camZ];
        state.lastLookAt = [fpCam.lookX, fpCam.lookY, fpCam.lookZ];
        updateCharacterController(0.016, weatherDirector ? weatherDirector.getState().params : null, computeIsFirstPerson(state));
        updateStoryHudUI();
        return { ok: true, seated: state.seated, seat: res, eyePos: state.lastCamPos.slice(), state: this.state() };
      },
      testPickupAndThrow(itemType) {
        if (!worldInteractions) return { ok: false, error: 'worldInteractions unavailable' };
        if (state.mode === 'raven') setMode('firstperson');
        const picked = worldInteractions.pickupByType(itemType || 'bottle');
        if (!picked) return { ok: false, error: 'pickupByType failed' };
        const used = worldInteractions.useOrThrowHeldItem({
          px: state.px, py: state.py, pz: state.pz,
          camYaw: state.yaw, camPitch: state.pitch,
          indoor: !!state.currentBuilding, stamina: state.stamina
        });
        for (let i = 0; i < 36; i++) {
          worldInteractions.update(0.03, state.time + i * 0.03, {
            px: state.px, py: state.py, pz: state.pz,
            yaw: state.yaw, camYaw: state.yaw, camPitch: state.pitch,
            indoor: !!state.currentBuilding, rainIntensity: 0.4, stamina: state.stamina
          });
        }
        updateStoryHudUI();
        return {
          ok: true,
          picked,
          used,
          killerState: this.getKillerState(),
          state: this.state()
        };
      },
      completeStoryVictoryAudioCheck() {
        storyModeActive = true;
        storyStage = 3;
        state.adrenalinePulse = 0.0;
        state.killerCapturedTimer = 0.0;
        audio.stopStage2HorrorAudio();
        if (killerAI && typeof killerAI.banish === 'function') killerAI.banish();
        if (weatherDirector && typeof weatherDirector.setWeather === 'function') {
          weatherDirector.setWeather('moonlit_petals', { source: 'story', unlock: true, immediate: true });
        }
        state.weatherId = 'moonlit_petals';
        if (questStory && typeof questStory.getQuestState === 'function') {
          const qs = questStory.getQuestState();
          if (qs && !qs.completed && typeof questStory.runFullQuestSmokeTest === 'function') {
            questStory.runFullQuestSmokeTest();
          }
        }
        audio.resumeNow();
        audio.pauseOffset = 0;
        audio.playing = true;
        if (typeof audio.play === 'function') {
          audio.play(0).catch(() => {});
        }
        if (audio.opts && typeof audio.opts.onPlayState === 'function') audio.opts.onPlayState(true);
        refreshQuestSnapshot();
        syncWeatherDrawerUI();
        syncModeChrome();
        return {
          ok: true,
          storyModeActive,
          storyStage,
          audioStage: storyStage,
          audioPlaying: !!audio.playing,
          chaseAudioActive: !!audio.chaseAudioActive,
          audioDuration: audio.duration,
          weatherId: state.weatherId,
          killerState: this.getKillerState(),
          state: this.state()
        };
      },
      getSeats() {
        return worldInteractions ? worldInteractions.getSeats() : [];
      },
      getWorldItems() {
        return worldInteractions ? worldInteractions.getItems() : [];
      },
      getHidingSpots() {
        return worldInteractions ? worldInteractions.getHidingSpots() : [];
      },
      setStealth(enabled) {
        toggleStealth(!!enabled, true);
        state.stealthCrouchBlend = state.stealth ? 1.0 : 0.0;
        if (state.mode === 'firstperson') {
          const cam = computeFirstPersonCamera(1.0);
          state.lastCamPos[0] = cam.camX; state.lastCamPos[1] = cam.camY; state.lastCamPos[2] = cam.camZ;
          state.lastLookAt[0] = cam.lookX; state.lastLookAt[1] = cam.lookY; state.lastLookAt[2] = cam.lookZ;
          state._frameCamPos[0] = cam.camX; state._frameCamPos[1] = cam.camY; state._frameCamPos[2] = cam.camZ;
          state._frameLookAt[0] = cam.lookX; state._frameLookAt[1] = cam.lookY; state._frameLookAt[2] = cam.lookZ;
        }
        updateCharacterController(0.016, weatherDirector ? weatherDirector.getState().params : null, computeIsFirstPerson(state));
        return { ok: true, stealth: state.stealth, state: this.state() };
      },
      summonKillerChase() {
        return summonKillerChase();
      },
      getAlleySpots() {
        return Array.isArray(N.ALLEY_SPOTS) ? N.ALLEY_SPOTS.slice() : [];
      },
      get lantern() {
        return N.LANTERN_QA || null;
      },
      flareLantern() {
        return triggerLanternFlare();
      },
      setNpcFacialOverride(npcId, opts) {
        if (npcManager && typeof npcManager.setFacialOverride === 'function') {
          return npcManager.setFacialOverride(npcId, opts);
        }
        return null;
      },
      teleportTo(spotOrLandmarkId) {
        if (state.titleMenuActive) closeMainMenu();
        if (state.openingCutscene && state.openingCutscene.active) skipOpeningCutscene(true);
        const lm = LANDMARKS.find(l => l.id === spotOrLandmarkId);
        teleportToLandmark(lm || spotOrLandmarkId);
        return this.state();
      }
    };

    // Preserve legacy debug hook alongside NOCTURNE_QA
    window.__NOCTURNE_DEBUG = {
      state,
      audio,
      fxOptions,
      weatherDirector,
      npcs: npcManager,
      questStory,
      getQuality: () => currentQuality,
      setQuality: (q) => setQuality(q, true),
      getRenderScale: () => currentRenderScale,
      setRenderScale: (m) => setRenderScale(m, false),
      setOptions: (o) => { Object.assign(fxOptions, o); applyFxOptions(); },
      getStats: () => (typeof engine.getStats === 'function' ? engine.getStats() : null),
      captureScreenshot: requestPhotoScreenshot,
      teleportTo: (id) => teleportToLandmark(LANDMARKS.find(l => l.id === id) || id)
    };

    loadUserSettings();
    syncContinueButtonsUI();
    requestAnimationFrame(frame);
  };

  // ===========================================================================
  // 7. COMPACT INLINE PREVIEW WIDGET (`nocturne_preview.html`, <= 400px tall)
  // ===========================================================================
  N.startPreview = function startPreview() {
    const canvas = document.getElementById('previewCanvas');
    if (!canvas) return;

    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true
    });
    if (!gl) return;

    const WATER_Y = typeof N.WATER_Y === 'number' ? N.WATER_Y : -1.25;
    const LANDMARKS = getLandmarks();

    const {
      textures,
      staticWorld,
      interiors,
      engine,
      bldgIndex,
      doorRuntime,
      collisionWorld,
      character
    } = initWorldSubsystems(gl, canvas);

    const playerRadius = (character && character.radius) ? character.radius : 0.32;
    const playerHeight = (character && character.height) ? character.height : 1.85;

    if (typeof engine.setQuality === 'function') {
      engine.setQuality('high');
    }
    if (typeof engine.setRenderScale === 'function') {
      engine.setRenderScale('auto');
    }

    const lmCons = findLandmark(LANDMARKS, 'conservatory');
    const lmCem = findLandmark(LANDMARKS, 'cemetery');
    const pianoCenter = getPianoCenter();
    const pianoPos = N.PIANO_POS || [pianoCenter[0], pianoCenter[1] + 0.74, pianoCenter[2] + 0.7];
    const rosePos1 = N.ROSE_POS_1 || [lmCons.x, safeWalkableY(lmCons.x, lmCons.z - 18.0) + 0.6, lmCons.z - 18.0];
    const rosePos2 = N.ROSE_POS_2 || [0.0, safeWalkableY(0.0, 10.0) + 0.2, 10.0];
    const cemeteryPos = N.CEMETERY_POS || [lmCem.x - 11.0, safeWalkableY(lmCem.x - 11.0, lmCem.z + 9.0), lmCem.z + 9.0];
    const ravens = createRavens(staticWorld.ravenPerches);

    const previewSpots = ['plaza', 'piano', 'bridge', 'cemetery', 'tram'];
    const spotLabels = ['月影主广场与钟楼', '肖邦露天三角钢琴亭', '青苔屋顶黯潮石桥', '幽冥雾境山顶墓园', '环城午夜有轨电车'];

    const params = new URLSearchParams(window.location.search || '');
    const reqSpot = (params.get('spot') || '').toLowerCase();
    let activeIdx = previewSpots.indexOf(reqSpot);
    if (activeIdx < 0) activeIdx = 1;

    const state = {
      mode: 'walk',
      px: 0, py: 0, pz: 0,
      vx: 0, vy: 0, vz: 0, speed: 0, isSprinting: false,
      yaw: 0, pyaw: 0, pitch: 0.01, camDist: 6.0, smoothCamDist: 6.0, shoulderOffset: 1.45, lookOffsetY: 2.1, fovDeg: 52, smoothFovDeg: 52,
      walkPhase: 0, tramProgress: 0.015, tramT: 0.015, weather: 0.82, weatherId: 'rain_mist', wind: 0.82, roseBurst: 0.0,
      playingPiano: false, pianoPlaying: true, showPlayer: false, lanternOn: true, time: 0, fpsSmooth: 60,
      currentBuilding: null, indoorBlend: 0.0,
      _frameCamPos: [0, 2.0, 6.0], _frameFovDeg: 52,
      stepDist: 0, _wasMoving: false,
      qaCameraOverride: null, lastCamPos: null, lastLookAt: null
    };
    if (collisionWorld && typeof collisionWorld.setTramState === 'function') {
      collisionWorld.setTramState(state);
    }

    let pendingHistoryReset = true;
    if (textures && textures.ready && typeof textures.ready.then === 'function') {
      textures.ready.then(() => {
        pendingHistoryReset = true;
      }).catch(() => {});
    }

    function getGroundHeight(x, z) {
      const b = bldgIndex.findBuildingAt(x, state.py + 0.5, z);
      return b ? (b.oy + 0.02) : safeWalkableY(x, z);
    }

    function jumpPreviewSpot(idx) {
      activeIdx = clamp(idx, 0, previewSpots.length - 1);
      const cfg = computeHeroSpotConfig(previewSpots[activeIdx], LANDMARKS, interiors, bldgIndex, doorRuntime);
      state.mode = cfg.mode || 'walk';
      if (cfg.px !== undefined) {
        state.px = cfg.px;
        state.pz = cfg.pz;
        state.py = cfg.py !== undefined ? cfg.py : getGroundHeight(cfg.px, cfg.pz);
      }
      if (cfg.tramProgress !== undefined) state.tramProgress = cfg.tramProgress;
      state.yaw = cfg.yaw !== undefined ? cfg.yaw : 0;
      state.pitch = cfg.pitch !== undefined ? cfg.pitch : 0.0;
      state.camDist = cfg.camDist || 6.4;
      state.smoothCamDist = state.camDist;
      state.shoulderOffset = cfg.shoulderOffset !== undefined ? cfg.shoulderOffset : 1.35;
      state.lookOffsetY = cfg.lookOffsetY || 2.1;
      state.fovDeg = previewSpots[activeIdx] === 'piano' ? 52 : (cfg.fovDeg || 55);
      state.smoothFovDeg = state.fovDeg;
      state.currentBuilding = bldgIndex.findBuildingAt(state.px, state.py + 0.5, state.pz);
      state.indoorBlend = state.currentBuilding ? 1.0 : 0.0;
      state.roseBurst = cfg.roseBurst !== undefined ? cfg.roseBurst : 0.28;
      if (state.mode === 'tram') {
        const tp = safeTramPose(state.tramProgress);
        state.px = tp.x; state.py = tp.y + 1.2; state.pz = tp.z;
        const orbitYaw = tp.yaw + state.yaw;
        const cp = Math.cos(state.pitch);
        const lx = tp.x, ly = tp.y + 2.2, lz = tp.z;
        state.lastLookAt = [lx, ly, lz];
        state.lastCamPos = [
          lx - Math.sin(orbitYaw) * cp * 10.2,
          Math.max(safeWalkableY(lx, lz) + 1.2, ly - Math.sin(state.pitch) * 10.2 + 1.1),
          lz + Math.cos(orbitYaw) * cp * 10.2
        ];
      } else {
        const cam = computeWalkCameraPose(state, collisionWorld, bldgIndex, WATER_Y, 1.0, state.yaw);
        state.lastCamPos = [cam.camX, cam.camY, cam.camZ];
        state.lastLookAt = [cam.lookX, cam.lookY, cam.lookZ];
      }
      if (typeof audio !== 'undefined') {
        audio.lastFootstepSurface = classifyFootstepSurface(state.px, state.py, state.pz, state.currentBuilding);
        syncPreviewAudio(0.016, true);
      }
      pendingHistoryReset = true;

      const locEl = document.getElementById('locName');
      if (locEl) locEl.textContent = spotLabels[activeIdx];
      document.querySelectorAll('.sp-btn').forEach(b => {
        const isAct = parseInt(b.dataset.spot, 10) === activeIdx;
        b.classList.toggle('bg-[var(--primary)]', isAct);
        b.classList.toggle('text-[var(--primary-foreground)]', isAct);
        b.classList.toggle('border-[var(--primary)]', isAct);
        b.classList.toggle('font-semibold', isAct);
        b.classList.toggle('bg-[var(--secondary)]', !isAct);
        b.classList.toggle('text-[var(--secondary-foreground)]', !isAct);
        b.classList.toggle('border-[var(--border)]', !isAct);
        b.style.outline = '';
        b.style.fontWeight = '';
      });
    }

    const btnPlay = document.getElementById('btnPlay');
    const tRead = document.getElementById('tRead');
    const audio = new NocturneAudioEngine({
      onPlayState: (isPlaying) => {
        if (btnPlay) btnPlay.textContent = isPlaying ? '❚❚ 暂停《夜曲》' : '▶ 播放《夜曲》原声';
      }
    });

    function syncPreviewAudio(dt, immediate) {
      audio.updateEnvironment({
        dt: dt || 0.016,
        immediate: !!immediate,
        currentBuilding: state.currentBuilding,
        indoorBlend: state.indoorBlend,
        weather: state.weather,
        camPos: state.lastCamPos,
        lookAt: state.lastLookAt,
        playerPos: [state.px, state.py, state.pz],
        doors: doorRuntime.doors
      });
    }

    function triggerPreviewFootsteps(movedDist, speedVal, isSprinting) {
      if (movedDist > 0.005) {
        const strideLen = isSprinting ? 0.92 : 0.76;
        const surface = classifyFootstepSurface(state.px, state.py, state.pz, state.currentBuilding);
        const speedNorm = clamp((speedVal || 5.0) / 7.5, 0.35, 1.35);
        if (!state._wasMoving) {
          state.stepDist = 0;
          audio.playFootstep(surface, speedNorm, isSprinting);
        } else {
          state.stepDist += movedDist;
          if (state.stepDist >= strideLen) {
            state.stepDist -= strideLen;
            audio.playFootstep(surface, speedNorm, isSprinting);
          }
        }
        state._wasMoving = true;
      } else {
        state._wasMoving = false;
        state.stepDist = 0;
      }
    }

    if (btnPlay) {
      btnPlay.addEventListener('click', async () => {
        audio.resumeNow();
        if (!audio.decoded && audio.hasEmbeddedPayload()) btnPlay.textContent = '解码中...';
        await audio.toggle();
      });
    }

    document.querySelectorAll('.sp-btn').forEach(b => {
      b.addEventListener('click', () => jumpPreviewSpot(parseInt(b.dataset.spot, 10)));
    });

    const keys = {};
    window.addEventListener('keydown', e => {
      const k = e.key.toLowerCase();
      keys[k] = true;
      if (k === 'w' || k === 'a' || k === 's' || k === 'd' || k === 'arrowup' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowright' || k === 'e') {
        audio.resumeNow();
        audio.ensureDecoded();
      }
      if (k === 'e') {
        audio.playChopinChord(true);
        state.roseBurst = 2.0;
      }
    });
    window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

    let dragging = false, lx = 0, ly = 0, userMoved = false;
    canvas.addEventListener('pointerdown', e => {
      audio.resumeNow();
      audio.ensureDecoded();
      dragging = true;
      userMoved = true;
      lx = e.clientX;
      ly = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    });
    canvas.addEventListener('pointermove', e => {
      if (!dragging) return;
      state.yaw += (e.clientX - lx) * 0.0055;
      state.pitch = clamp(state.pitch - (e.clientY - ly) * 0.0045, -0.75, 0.55);
      lx = e.clientX;
      ly = e.clientY;
    });
    canvas.addEventListener('pointerup', () => { dragging = false; });
    canvas.addEventListener('pointercancel', () => { dragging = false; });

    function syncPreviewCanvasChips() {
      // Honor Antigravity host semantic tokens (--card / --foreground / --primary) when present
      // (both Light & Dark host themes achieve >12:1 contrast via .hud-chip CSS).
      // Only when opened standalone without host CSS tokens injected, apply readable light-on-dark-glass
      // styling over the midnight WebGL2 canvas so text never falls back to black-on-dark.
      const rootCS = getComputedStyle(document.documentElement);
      const hasHostTokens = !!(rootCS.getPropertyValue('--card').trim() && rootCS.getPropertyValue('--foreground').trim());
      document.querySelectorAll('.hud-chip').forEach((el) => {
        if (hasHostTokens) {
          el.style.background = '';
          el.style.borderColor = '';
          el.style.color = '';
          el.style.textShadow = '';
        } else {
          el.style.background = 'rgba(8, 12, 22, 0.78)';
          el.style.borderColor = 'rgba(246, 212, 156, 0.30)';
          el.style.color = '#f8fafc';
          el.style.textShadow = '0 1px 8px rgba(0, 0, 0, 0.85)';
        }
      });
      const locEl = document.getElementById('locName');
      if (locEl) locEl.style.color = hasHostTokens ? '' : '#f6d49c';
      const fpsEl = document.getElementById('fps');
      if (fpsEl) fpsEl.style.color = hasHostTokens ? '' : '#cbd5e1';
      const lyricEl = document.getElementById('lyricLine');
      if (lyricEl) lyricEl.style.color = hasHostTokens ? '' : '#f8fafc';
    }

    function handleResize() {
      if (typeof engine.resize === 'function') engine.resize();
      syncPreviewCanvasChips();
    }
    window.addEventListener('resize', handleResize);
    window.addEventListener('themechange', handleResize);
    handleResize();
    jumpPreviewSpot(activeIdx);
    audio.lastFootstepSurface = classifyFootstepSurface(state.px, state.py, state.pz, state.currentBuilding);
    syncPreviewAudio(0.016, true);

    const dynBufRef = { buf: new Float32Array(4600000) };
    const doorOccludersScratch = [];
    let lastMs = performance.now();
    let uiAccum = 0;

    function frame(nowMs) {
      const prevDeltaSec = Number.isFinite(nowMs - lastMs) ? (nowMs - lastMs) * 0.001 : 0.016;
      const dt = Math.min(0.05, Math.max(0.001, prevDeltaSec));
      lastMs = Number.isFinite(nowMs) ? nowMs : performance.now();
      if (!Number.isFinite(state.time)) state.time = 0.0;
      if (!Number.isFinite(state.fpsSmooth)) state.fpsSmooth = 60.0;
      if (!Number.isFinite(state.walkPhase)) state.walkPhase = 0.0;
      if (!Number.isFinite(state.speed)) state.speed = 0.0;
      state.time += dt;
      state.fpsSmooth = state.fpsSmooth * 0.92 + (1.0 / dt) * 0.08;
      state.roseBurst = Math.max(0.0, state.roseBurst - dt * 0.28);

      audio.updateFFT(dt, state.time);
      state.tramProgress = (state.tramProgress + dt * 0.011) % 1.0;
      updateRavens(ravens, dt, state.time, state.px, state.pz);

      const idleSway = userMoved ? 0 : Math.sin(state.time * 0.25) * 0.07;
      const viewYaw = state.yaw + idleSway;
      const fwdX = Math.sin(viewYaw), fwdZ = -Math.cos(viewYaw);
      const rightX = Math.cos(viewYaw), rightZ = Math.sin(viewYaw);

      const inF = (keys['w'] || keys['arrowup'] ? 1 : 0) - (keys['s'] || keys['arrowdown'] ? 1 : 0);
      const inR = (keys['d'] || keys['arrowright'] ? 1 : 0) - (keys['a'] || keys['arrowleft'] ? 1 : 0);
      if ((inF || inR) && (state.mode === 'walk' || state.mode === 'firstperson')) {
        userMoved = true;
        const spd = keys['shift'] ? 10.5 : 6.5;
        const len = Math.hypot(inF, inR) || 1.0;
        const prevX = state.px, prevZ = state.pz;
        solveSolidMove(
          state,
          (fwdX * (inF / len) + rightX * (inR / len)) * spd * dt,
          (fwdZ * (inF / len) + rightZ * (inR / len)) * spd * dt,
          collisionWorld, bldgIndex, WATER_Y, playerRadius, playerHeight
        );
        const actualMoved = Math.hypot(state.px - prevX, state.pz - prevZ);
        state.speed = dt > 1e-6 ? (actualMoved / dt) : 0.0;
        if (Number.isFinite(actualMoved)) state.walkPhase += actualMoved * 1.45;
        triggerPreviewFootsteps(actualMoved, state.speed, !!keys['shift']);
      } else {
        state.speed = 0;
        state._wasMoving = false;
        state.stepDist = 0;
        state.currentBuilding = (state.mode === 'tram') ? null : bldgIndex.findBuildingAt(state.px, state.py + 0.5, state.pz);
      }

      let camX, camY, camZ, lookX, lookY, lookZ;
      let frameFovDeg = state.fovDeg;
      if (state.mode === 'tram') {
        const tp = safeTramPose(state.tramProgress);
        state.px = tp.x; state.py = tp.y + 1.2; state.pz = tp.z;
        state.currentBuilding = null;
        state.indoorBlend = 0.0;
        const orbitYaw = tp.yaw + viewYaw;
        const cp = Math.cos(state.pitch);
        lookX = tp.x; lookY = tp.y + 2.2; lookZ = tp.z;
        camX = lookX - Math.sin(orbitYaw) * cp * 10.2;
        camZ = lookZ + Math.cos(orbitYaw) * cp * 10.2;
        camY = Math.max(safeWalkableY(camX, camZ) + 1.2, lookY - Math.sin(state.pitch) * 10.2 + 1.1);
      } else if (state.mode === 'firstperson') {
        const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
        camX = state.px; camY = state.py + 1.68; camZ = state.pz;
        lookX = camX + fwdX * cp * 4.0;
        lookY = camY + sp * 4.0;
        lookZ = camZ + fwdZ * cp * 4.0;
        frameFovDeg = 62;
      } else {
        const cam = computeWalkCameraPose(state, collisionWorld, bldgIndex, WATER_Y, dt, viewYaw);
        camX = cam.camX; camY = cam.camY; camZ = cam.camZ;
        lookX = cam.lookX; lookY = cam.lookY; lookZ = cam.lookZ;
        frameFovDeg = cam.fovDeg;
      }

      if (state.qaCameraOverride) {
        camX = state.qaCameraOverride.pos[0];
        camY = state.qaCameraOverride.pos[1];
        camZ = state.qaCameraOverride.pos[2];
        lookX = state.qaCameraOverride.lookAt[0];
        lookY = state.qaCameraOverride.lookAt[1];
        lookZ = state.qaCameraOverride.lookAt[2];
      }
      if (!state._frameCamPos) state._frameCamPos = [0, 0, 0];
      state._frameCamPos[0] = camX;
      state._frameCamPos[1] = camY;
      state._frameCamPos[2] = camZ;
      state._frameFovDeg = frameFovDeg;
      state.lastCamPos = [camX, camY, camZ];
      state.lastLookAt = [lookX, lookY, lookZ];
      syncPreviewAudio(dt, false);

      const isPrevFP = state.mode === 'firstperson' && !state.qaCameraOverride;
      if (character && typeof character.update === 'function') {
        character.update(dt, {
          x: state.px, y: state.py, z: state.pz,
          yaw: state.yaw, speed: state.speed, sprint: !!keys['shift'],
          mode: state.mode,
          firstPerson: isPrevFP,
          camPos: state._frameCamPos,
          camYaw: viewYaw,
          camPitch: state.pitch,
          dYaw: 0,
          fpReachScale: 1.0,
          indoor: !!state.currentBuilding,
          rainIntensity: state.currentBuilding ? 0.0 : state.weather,
          wind: state.currentBuilding ? [0.0, 0.0] : [Math.cos(state.time * 0.3) * 0.7, Math.sin(state.time * 0.24) * 0.7],
          groundHeight: getGroundHeight,
          interact: null
        });
      }

      state.pyaw = state.yaw;
      state.tramT = state.tramProgress;
      state.wind = state.weather;
      state.lanternOn = state.mode !== 'tram';
      state.pianoPlaying = true;

      const activeRavens = selectActiveRavens(ravens, state.px, state.pz);
      const combined = buildCombinedDynamicStream(
        state, activeRavens, audio.fftData, doorRuntime.doorStates, character, dynBufRef,
        null, state._frameCamPos, state.currentBuilding, state._frameFovDeg, isPrevFP
      );
      const tramPose = combined.tramPose;

      const activeLights = collectSceneLights(staticWorld.lights, interiors.lights, [], state, tramPose, character, state.currentBuilding, staticWorld.gondolaLanterns, audio);
      const baseCones = Array.isArray(staticWorld.volumetricCones) ? staticWorld.volumetricCones : [];
      const allCones = _allConesScratch;
      allCones.length = 0;
      if (tramPose && tramPose.headCone) allCones.push(tramPose.headCone);
      for (let i = 0; i < baseCones.length; i++) allCones.push(baseCones[i]);
      const doorOccluders = collectNearestDoorOccluders(doorRuntime.doors, camX, camZ, doorOccludersScratch);

      state.weatherId = 'rain_mist';
      engine.renderFrame({
        time: state.time,
        dt,
        camPos: state._frameCamPos,
        lookAt: [lookX, lookY, lookZ],
        fovDeg: state._frameFovDeg,
        nearPlane: isPrevFP ? 0.055 : 0.20,
        camIndoor: state.indoorBlend,
        firstPerson: isPrevFP,
        fpViewVertOffset: combined.fpViewVertOffset || 0,
        fpViewVertCount: combined.fpViewVertCount || 0,
        shadowFarDynVertCount: combined.shadowFarDynVertCount,
        waterY: WATER_Y,
        indoor: !!state.currentBuilding,
        buildingId: state.currentBuilding ? state.currentBuilding.id : null,
        resetHistory: pendingHistoryReset,
        bass: audio.bassEnergy,
        piano: audio.pianoEnergy,
        high: audio.highEnergy,
        weather: state.weather,
        weatherId: 'rain_mist',
        chaseActive: false,
        adrenalinePulse: 0.0,
        conservatoryBounds: N.CONSERVATORY_BOUNDS || null,
        rainDensity: state.weather,
        rainStreakWidth: 1.0,
        rainSheetOpacity: 0.30,
        runnelStrength: 0.65,
        puddleRippleAmp: 0.85,
        windGustTurbulence: 0.30,
        eaveDripRate: state.weather,
        puddleWetness: 0.45 + 0.55 * state.weather,
        cloudCover: 0.72,
        cloudParting: 0.20,
        moonGlow: 0.90,
        fogDensity: 0.60,
        mistAlpha: 1.0,
        coneBoost: 1.0,
        petalBoost: 0.0,
        lensRain: state.weather,
        lightningFlash: 0.0,
        windVec: [3.6, 2.0],
        roseBurst: 0.0,
        dynVerts: combined.verts,
        dynVertCount: combined.vertCount,
        activeLights,
        doorOccluders,
        volumetricCones: allCones,
        pianoPos,
        rosePos1,
        rosePos2,
        cemeteryPos
      });
      pendingHistoryReset = false;

      uiAccum += dt;
      if (uiAccum >= 0.1) {
        uiAccum = 0;
        const fpsEl = document.getElementById('fps');
        if (fpsEl) fpsEl.textContent = Math.round(state.fpsSmooth) + ' FPS';
        const cur = audio.getCurrentTime();
        if (tRead) tRead.textContent = audio.fmtTime(cur);
        const lyricEl = document.getElementById('lyricLine');
        if (lyricEl) {
          if (audio.playing) {
            let idx = 0;
            for (let i = 0; i < LYRICS.length; i++) {
              if (cur >= LYRICS[i][0]) idx = i;
              else break;
            }
            lyricEl.textContent = LYRICS[idx][1];
          } else {
            lyricEl.textContent = '为你弹奏肖邦的夜曲 纪念我死去的爱情';
          }
        }
      }

      requestAnimationFrame(frame);
    }

    window.__NOCTURNE_PREVIEW = { state, audio, jumpPreviewSpot };
    window.NOCTURNE_QA = {
      setCamera(pos, lookAt) {
        if (!Array.isArray(pos) || !Array.isArray(lookAt) || pos.length < 3 || lookAt.length < 3) return null;
        state.qaCameraOverride = {
          pos: [Number(pos[0]), Number(pos[1]), Number(pos[2])],
          lookAt: [Number(lookAt[0]), Number(lookAt[1]), Number(lookAt[2])]
        };
        state.lastCamPos = state.qaCameraOverride.pos.slice();
        state.lastLookAt = state.qaCameraOverride.lookAt.slice();
        pendingHistoryReset = true;
        return this.state();
      },
      clearCameraOverride() {
        state.qaCameraOverride = null;
        pendingHistoryReset = true;
        return this.state();
      },
      setMode(m) {
        const s = String(m || 'walk').toLowerCase().trim();
        state.mode = (s === 'orbit') ? 'cinema' : ((s === 'fps' || s === 'firstperson') ? 'firstperson' : s);
        pendingHistoryReset = true;
        return this.state();
      },
      setTime(sec) {
        const t = Number(sec);
        if (Number.isFinite(t)) {
          state.time = t;
          state.tramProgress = ((t * 0.011) % 1.0 + 1.0) % 1.0;
          state.tramT = state.tramProgress;
          audio.seekSync(t);
          syncPreviewAudio(0.016, true);
        }
        return this.state();
      },
      jumpSpot(idxOrName) {
        let idx = typeof idxOrName === 'number' ? idxOrName : previewSpots.indexOf(String(idxOrName || '').toLowerCase());
        if (idx < 0) idx = 0;
        jumpPreviewSpot(idx);
        syncPreviewAudio(0.016, true);
        return this.state();
      },
      stats() {
        return (typeof engine.getStats === 'function') ? engine.getStats() : null;
      },
      getAudioMetrics() {
        return audio.getMetrics();
      },
      async ensureAudioDecoded() {
        await audio.resumeNow();
        await audio.ensureDecoded();
        return audio.getMetrics();
      },
      waitForAssets() {
        const snap = () => ({
          loaded: textures ? (textures.loadedCount || 0) : 0,
          expected: textures ? (textures.expectedCount || 0) : 0,
          failed: textures ? (textures.failedCount || 0) : 0,
          charAtlasLoaded: !!(textures && textures.charAtlasLoaded),
          ready: true
        });
        if (textures && textures.ready && typeof textures.ready.then === 'function') {
          return textures.ready.then(() => {
            pendingHistoryReset = true;
            return snap();
          });
        }
        return Promise.resolve(snap());
      },
      state() {
        const st = this.stats();
        return {
          x: state.px,
          y: state.py,
          z: state.pz,
          yaw: state.yaw,
          pitch: state.pitch,
          camPos: state.lastCamPos || null,
          lookAt: state.lastLookAt || null,
          mode: state.mode,
          indoor: !!state.currentBuilding,
          isIndoor: !!state.currentBuilding,
          skyCovered: !!state.currentBuilding,
          buildingId: state.currentBuilding ? state.currentBuilding.id : null,
          spot: previewSpots[activeIdx],
          fps: Math.round(state.fpsSmooth),
          quality: st ? st.quality : 'high',
          frameTimeMs: st ? st.frameTimeMs : null,
          frameTimeAvgMs: st ? st.frameTimeAvgMs : null,
          frameTimeP95Ms: st ? st.frameTimeP95Ms : null,
          resolution: st ? st.resolution : [canvas.width, canvas.height],
          dpr: st ? st.dpr : (window.devicePixelRatio || 1),
          glErrors: st ? st.glErrors : [],
          pbrAssetsLoaded: textures ? (textures.loadedCount || 0) : 0,
          pbrAssetsExpected: textures ? (textures.expectedCount || 0) : 0,
          pbrAssetsFailed: textures ? (textures.failedCount || 0) : 0,
          charAtlasLoaded: !!(textures && textures.charAtlasLoaded),
          audioState: audio.ctx ? audio.ctx.state : 'uninitialized',
          audioDecoded: audio.decoded,
          audioDuration: audio.duration,
          audioMetrics: audio.getMetrics(),
          stats: st
        };
      }
    };
    requestAnimationFrame(frame);
  };
})();



// Auto-boot full open-world application when loaded in full mode
if (typeof window !== 'undefined' && window.NOCTURNE_APP_MODE === 'full' && window.NOCTURNE && typeof window.NOCTURNE.startOpenWorld === 'function' && !window.__NOCTURNE_BOOTED__) {
  window.__NOCTURNE_BOOTED__ = true;
  window.NOCTURNE.startOpenWorld();
}
