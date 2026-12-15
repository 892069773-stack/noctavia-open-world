// ===== MODULE: quest_story.js =====
(function () {
  'use strict';

  const N = (window.NOCTURNE = window.NOCTURNE || {});

  // ===========================================================================
  // 《十一月的萧邦 · 十一月凶影》 — 7-Chapter Steam AAA Horror-Mystery Campaign
  // Pure state/dialogue/puzzle module: ZERO top-level or runtime DOM queries.
  // Dynamically consumes NOCTURNE.LANDMARKS, BUILDINGS, CAST_ANCHORS,
  // CONSERVATORY_BOUNDS, PIANO_CENTER, ANGEL_MONUMENT_POS, CHAPTER_CHECKPOINTS.
  // ===========================================================================

  const TOTAL_CHAPTERS = 7;

  const PIANO_NOTE_TABLE = Object.freeze([
    { note: 'C4',  label: 'C4',        solfege: '1',   freq: 261.63, isBlack: false, keyHint: 'A' },
    { note: 'C#4', label: 'C♯4 / D♭4', solfege: '♯1',  freq: 277.18, isBlack: true,  keyHint: 'W' },
    { note: 'D4',  label: 'D4',        solfege: '2',   freq: 293.66, isBlack: false, keyHint: 'S' },
    { note: 'D#4', label: 'D♯4 / E♭4', solfege: '♯2',  freq: 311.13, isBlack: true,  keyHint: 'E' },
    { note: 'E4',  label: 'E4',        solfege: '3',   freq: 329.63, isBlack: false, keyHint: 'D' },
    { note: 'F4',  label: 'F4',        solfege: '4',   freq: 349.23, isBlack: false, keyHint: 'F' },
    { note: 'F#4', label: 'F♯4 / G♭4', solfege: '♯4',  freq: 369.99, isBlack: true,  keyHint: 'T' },
    { note: 'G4',  label: 'G4',        solfege: '5',   freq: 392.00, isBlack: false, keyHint: 'G' },
    { note: 'G#4', label: 'G♯4 / A♭4', solfege: '♯5',  freq: 415.30, isBlack: true,  keyHint: 'Y' },
    { note: 'A4',  label: 'A4',        solfege: '6',   freq: 440.00, isBlack: false, keyHint: 'H' },
    { note: 'A#4', label: 'A♯4 / B♭4', solfege: '♯6',  freq: 466.16, isBlack: true,  keyHint: 'U' },
    { note: 'B4',  label: 'B4',        solfege: '7',   freq: 493.88, isBlack: false, keyHint: 'J' },
    { note: 'C5',  label: 'C5',        solfege: '1̇',  freq: 523.25, isBlack: false, keyHint: 'K' },
    { note: 'C#5', label: 'C♯5 / D♭5', solfege: '♯1̇', freq: 554.37, isBlack: true,  keyHint: 'O' },
    { note: 'D5',  label: 'D5',        solfege: '2̇',  freq: 587.33, isBlack: false, keyHint: 'L' },
    { note: 'D#5', label: 'D♯5 / E♭5', solfege: '♯2̇', freq: 622.25, isBlack: true,  keyHint: 'P' }
  ]);

  const NOTE_ALIAS_MAP = Object.freeze({
    'C4': 'C4', 'C#4': 'C#4', 'DB4': 'C#4',
    'D4': 'D4', 'D#4': 'D#4', 'EB4': 'D#4',
    'E4': 'E4', 'F4': 'F4',
    'F#4': 'F#4', 'GB4': 'F#4',
    'G4': 'G4', 'G#4': 'G#4', 'AB4': 'G#4',
    'A4': 'A4', 'A#4': 'A#4', 'BB4': 'A#4',
    'B4': 'B4', 'C5': 'C5',
    'C#5': 'C#5', 'DB5': 'C#5',
    'D5': 'D5', 'D#5': 'D#5', 'EB5': 'D#5'
  });

  const NOTE_FREQ_MAP = Object.freeze(
    PIANO_NOTE_TABLE.reduce((acc, item) => {
      acc[item.note] = item.freq;
      return acc;
    }, {})
  );

  const PIANO_TARGET_NOTES = Object.freeze(['D#4', 'F#4', 'A#4', 'C#5', 'C5', 'A#4']);

  function getAnchorFromCast(id, fallback) {
    const ca = N.CAST_ANCHORS;
    if (ca && !Array.isArray(ca) && ca[id]) {
      const a = ca[id];
      return {
        id: id,
        name: a.name || fallback.name,
        role: a.role || fallback.role,
        crest: fallback.crest,
        locationLabel: a.locationLabel || fallback.locationLabel,
        buildingId: a.buildingId !== undefined ? a.buildingId : fallback.buildingId,
        indoor: a.indoor !== undefined ? !!a.indoor : fallback.indoor,
        pos: [Number(a.x) || fallback.pos[0], Number.isFinite(a.y) ? a.y : fallback.pos[1], Number(a.z) || fallback.pos[2]]
      };
    }
    if (Array.isArray(ca)) {
      const found = ca.find((x) => x && x.id === id);
      if (found) {
        return {
          id: id,
          name: found.name || fallback.name,
          role: found.role || fallback.role,
          crest: fallback.crest,
          locationLabel: found.locationLabel || fallback.locationLabel,
          buildingId: found.buildingId !== undefined ? found.buildingId : fallback.buildingId,
          indoor: found.indoor !== undefined ? !!found.indoor : fallback.indoor,
          pos: [Number(found.x) || fallback.pos[0], Number.isFinite(found.y) ? found.y : fallback.pos[1], Number(found.z) || fallback.pos[2]]
        };
      }
    }
    return fallback;
  }

  function findBuildingById(id) {
    const bldgs = Array.isArray(N.BUILDINGS) ? N.BUILDINGS : [];
    for (let i = 0; i < bldgs.length; i++) {
      if (bldgs[i] && bldgs[i].id === id) return bldgs[i];
    }
    return null;
  }

  function findLandmarkById(id) {
    const lms = Array.isArray(N.LANDMARKS) ? N.LANDMARKS : [];
    for (let i = 0; i < lms.length; i++) {
      if (lms[i] && lms[i].id === id) return lms[i];
    }
    return null;
  }

  function buildCastMeta() {
    const gateCaptain = getAnchorFromCast('gate_captain', {
      id: 'gate_captain',
      name: '洛伦佐',
      role: '北境城门守夜卫队长',
      crest: '北境铁戟与巡夜灯',
      locationLabel: '北境城门值守哨卡',
      buildingId: null,
      indoor: false,
      pos: [-4.2, 0.28, -321.5]
    });
    const maskBldg = findBuildingById('mask_atelier');
    const maskArtisan = getAnchorFromCast('mask_artisan', {
      id: 'mask_artisan',
      name: '索菲娅',
      role: '诺克维亚假面雕刻师',
      crest: '白喙假面刻刀',
      locationLabel: '水巷假面工坊',
      buildingId: 'mask_atelier',
      indoor: true,
      pos: maskBldg ? [maskBldg.cx, (maskBldg.floorY || 0.10) + 0.02, maskBldg.cz] : [18.0, 0.12, -24.0]
    });
    const priest = getAnchorFromCast('cathedral_priest', {
      id: 'cathedral_priest',
      name: '巴尔达萨雷',
      role: '圣诺克大教堂神父 · 老圣器监护人',
      crest: '圣器钥环',
      locationLabel: '圣诺克大教堂 · 祭坛',
      buildingId: 'cathedral',
      indoor: true,
      pos: [0.0, 1.04, -69.3]
    });
    const watchmaker = getAnchorFromCast('watchmaker', {
      id: 'watchmaker',
      name: '马可',
      role: '钟楼首席老钟表匠',
      crest: '黄铜游标尺',
      locationLabel: '月影钟楼底层工坊',
      buildingId: 'campanile',
      indoor: true,
      pos: [-28.0, 0.12, -58.6]
    });
    const librarian = getAnchorFromCast('librarian', {
      id: 'librarian',
      name: '克拉拉',
      role: '十一月古籍管理员',
      crest: '火漆印章',
      locationLabel: '月影主广场东侧图书馆',
      buildingId: 'palazzo_3',
      indoor: true,
      pos: [58.4, 0.08, 32.0]
    });
    const florist = getAnchorFromCast('florist', {
      id: 'florist',
      name: '维奥莱塔',
      role: '白玫瑰花匠',
      crest: '白玫瑰花束',
      locationLabel: '月影主广场白玫瑰花坊',
      buildingId: 'palazzo_4',
      indoor: true,
      pos: [58.8, 0.08, 11.2]
    });
    const gondolier = getAnchorFromCast('gondolier', {
      id: 'gondolier',
      name: '恩佐',
      role: '黯潮运河摆渡人 · 船夫',
      crest: '黄铜泊岸灯',
      locationLabel: '黯潮运河西岸码头',
      buildingId: null,
      indoor: false,
      pos: [-149.0, 0.20, -10.8]
    });
    const keeper = getAnchorFromCast('cemetery_keeper', {
      id: 'cemetery_keeper',
      name: '西尔维娅',
      role: '山顶墓园守墓人',
      crest: '银白花环灯',
      locationLabel: '东北山顶墓园天使纪念碑',
      buildingId: null,
      indoor: false,
      pos: [329.5, 38.0, -321.5]
    });
    const conductor = getAnchorFromCast('conductor', {
      id: 'conductor',
      name: '夜车车长',
      role: '午夜有轨电车司乘长',
      crest: '黄铜票钳',
      locationLabel: '港口电车站候车厅',
      buildingId: 'tram_station',
      indoor: true,
      pos: [-254.6, 0.24, 283.4]
    });
    const lighthouseKeeper = getAnchorFromCast('lighthouse_keeper', {
      id: 'lighthouse_keeper',
      name: '老守塔人',
      role: '防波堤守灯人',
      crest: '海岸油灯',
      locationLabel: '港口防波堤石灯塔',
      buildingId: 'lighthouse',
      indoor: true,
      pos: [-144.2, 0.28, 355.4]
    });

    // Expose both live CAST_ANCHORS keys and legacy alias keys
    return {
      gate_captain: gateCaptain,
      mask_artisan: maskArtisan,
      cathedral_priest: priest,
      sacristan: priest,
      watchmaker: watchmaker,
      librarian: librarian,
      archivist: librarian,
      bookseller: librarian,
      florist: florist,
      pianist: florist,
      gondolier: gondolier,
      cemetery_keeper: keeper,
      keeper: keeper,
      conductor: conductor,
      lighthouse_keeper: lighthouseKeeper
    };
  }

  function getAngelPos() {
    if (Array.isArray(N.ANGEL_MONUMENT_POS) && N.ANGEL_MONUMENT_POS.length >= 3) {
      return N.ANGEL_MONUMENT_POS;
    }
    if (Array.isArray(N.CEMETERY_POS) && N.CEMETERY_POS.length >= 3) {
      return N.CEMETERY_POS;
    }
    const lm = findLandmarkById('cemetery');
    return lm ? [lm.x - 10.0, 38.0, lm.z + 8.0] : [326.0, 38.0, -318.0];
  }

  function getFinaleSafePoseDyn() {
    if (N.FINALE_SAFE_POST_POSE && Number.isFinite(N.FINALE_SAFE_POST_POSE.x)) {
      return N.FINALE_SAFE_POST_POSE;
    }
    const ap = getAngelPos();
    return {
      x: ap[0] - 2.6,
      y: ap[1] + 0.08,
      z: ap[2] + 2.56,
      yaw: Math.atan2(2.6, -(-2.56))
    };
  }

  function getHilltopBraziersDyn() {
    if (Array.isArray(N.HILLTOP_BRAZIERS) && N.HILLTOP_BRAZIERS.length > 0) {
      return N.HILLTOP_BRAZIERS;
    }
    const ap = getAngelPos();
    return [
      [ap[0] + 4.4, ap[2] + 4.4, 1.0],
      [ap[0] - 4.4, ap[2] - 4.4, 1.0],
      [ap[0] - 2.5, ap[2] + 11.2, 1.0],
      [ap[0] - 10.8, ap[2] + 3.2, 1.0]
    ];
  }

  function getConservatoryFountainPos() {
    const cb = N.CONSERVATORY_BOUNDS;
    if (cb && Number.isFinite(cb.cx) && Number.isFinite(cb.cz)) {
      const b = findBuildingById('conservatory');
      return [cb.cx, b ? (b.floorY + 0.02) : 0.38, cb.cz];
    }
    if (Array.isArray(N.ROSE_POS_1) && N.ROSE_POS_1.length >= 3) {
      return [N.ROSE_POS_1[0], 0.38, N.ROSE_POS_1[2]];
    }
    return [-50.0, 0.38, -265.0];
  }

  function getChopinPianoPos() {
    if (Array.isArray(N.PIANO_CENTER) && N.PIANO_CENTER.length >= 3) {
      return N.PIANO_CENTER;
    }
    if (Array.isArray(N.PIANO_POS) && N.PIANO_POS.length >= 3) {
      return [N.PIANO_POS[0], N.PIANO_POS[1] - 0.74, N.PIANO_POS[2]];
    }
    const lm = findLandmarkById('piano');
    return lm ? [lm.x, 1.35, lm.z - 13.5] : [140.0, 1.35, -90.0];
  }

  function getOldAbbeyCluePos() {
    const b = findBuildingById('old_abbey');
    if (b) return [b.cx, b.floorY + 0.02, b.cz];
    const lm = findLandmarkById('abbey');
    return lm ? [lm.x - 17.0, 0.48, lm.z - 14.0] : [-302.0, 0.48, -210.0];
  }

  function getClockworkAsylumCluePos() {
    const b = findBuildingById('clockwork_asylum');
    if (b) return [b.cx, (b.floorY || 0.38) + 0.02, b.cz];
    return [-258.0, 0.42, -214.0];
  }

  function getGuardhouseLedgerPos() {
    const b = findBuildingById('city_gate_guardhouse');
    if (b) return [b.cx, (b.floorY !== undefined ? b.floorY : 0.28) + 0.02, b.cz];
    return [-11.5, 0.30, -318.0];
  }

  function getMaskAtelierMoldPos(castMeta) {
    const b = findBuildingById('mask_atelier');
    if (b) {
      const yw = b.yaw || 0;
      return [b.cx - Math.sin(yw) * 1.1, (b.floorY !== undefined ? b.floorY : 0.10) + 0.02, b.cz + Math.cos(yw) * 1.1];
    }
    if (castMeta && castMeta.mask_artisan) {
      const p = castMeta.mask_artisan.pos;
      return [p[0] + 0.9, p[1], p[2] - 0.6];
    }
    return [18.9, 0.12, -24.6];
  }

  const ANGEL_MIN_CLEAR_RADIUS = 3.50;
  const NPC_MIN_PLAYER_SEP = 0.82;

  const CLUE_ICONS = Object.freeze({
    clue_curfew_ledger: 'ledger',
    clue_harbor_manifest: 'compass',
    clue_torn_score: 'music',
    clue_campanile_bell_log: 'bell',
    clue_stopped_watch: 'watch',
    clue_raven_mask_mold: 'mask',
    clue_undertaker_profile: 'lantern',
    clue_rose_key: 'key',
    clue_eb_minor_annotation: 'music',
    clue_white_rose: 'rose',
    clue_hidden_ink: 'candle',
    clue_complete_score: 'piano'
  });

  const CHAPTER_CARDS = Object.freeze({
    1: {
      actNum: 1,
      chapterBadge: '夜的第一章 · 暮色序章',
      title: '黄昏城门与黑绒马车',
      subtitle: '一八八八年十一月七日 · 黄昏十七时四十分 · 北境城门哨卡',
      mood: 'dusk_serenity',
      voiceKey: 'narrator_act1_dusk',
      quote: '“打字机尚未敲下第一行血色，蒙着黑绒布的马车已在黄昏驶入水巷。”'
    },
    2: {
      actNum: 2,
      chapterBadge: '夜的第二章 · 停摆时刻',
      title: '停摆钟楼与镀金怀表',
      subtitle: '大教堂祭坛残谱 · 指针停驻 11:07:21 的不在场刻度',
      mood: 'dusk_mystery',
      voiceKey: null,
      quote: '“消失的钟声与停驻 11:07:21 的表针——证据被锁进黄铜齿轮的死巷。”'
    },
    3: {
      actNum: 3,
      chapterBadge: '夜的第三章 · 血色开场',
      title: '暴雨宵禁与白喙假面',
      subtitle: '暮色骤暗 · 持红灯的白喙送葬人踏入诺克维亚死巷',
      mood: 'storm_dread',
      voiceKey: 'narrator_act3_curfew',
      quote: '“邪恶在十一月的暴雨下血色开场，碎裂的白喙石膏像在暗巷沉默哭诉。”'
    },
    4: {
      actNum: 4,
      chapterBadge: '夜的第四章 · 符号假象',
      title: '黑玻璃花房与四季星盘',
      subtitle: '秋风 · 寒霜 · 残雪 · 纯黑温室下的白玫瑰徽章',
      mood: 'gothic_conservatory',
      voiceKey: null,
      quote: '“星盘上的四季符号通往凋零的次序，唯有纯黑玻璃下的白玫瑰不曾撒谎。”'
    },
    5: {
      actNum: 5,
      chapterBadge: '夜的第五章 · 灰烬密卷',
      title: '荒废修道院与烛火密卷',
      subtitle: '融化的火漆蜡印 · 烛焰烘烤下逐行浮现的银墨证词',
      mood: 'candle_secret',
      voiceKey: null,
      quote: '“融化的蜡印与隐形的银墨——烛火继续推向接近事实的那下一行。”'
    },
    6: {
      actNum: 6,
      chapterBadge: '夜的第六章 · 残酷乐章',
      title: '迷雾渡船与残酷乐章',
      subtitle: '浓雾锁河 · 东岸露天琴亭的降E小调六音夜曲',
      mood: 'venetian_fog',
      voiceKey: null,
      quote: '“如果邪恶是华丽残酷的乐章，它的终场，将在迷雾对岸的琴键上亲手写上。”'
    },
    7: {
      actNum: 7,
      chapterBadge: '夜的第七章 · 终场落笔',
      title: '幽冥山顶与终场夜曲',
      subtitle: '朝圣山道尽头的大理石天使碑 · 亲手写上华丽残酷乐章的终场',
      mood: 'moonlit_finale',
      voiceKey: 'narrator_act7_finale',
      quote: '“夜的第七章落笔于山巅天使碑前——月光风干最后一行忧伤，黑色的墨染上安详。”'
    },
    epilogue: {
      actNum: 7,
      chapterBadge: '夜的第七章 · 终章落幕',
      title: '雨霁月华 · 十一月的夜曲',
      subtitle: '乌云散尽 · 银白月华与白玫瑰长明',
      mood: 'epilogue_peace',
      voiceKey: null,
      quote: '“华丽残酷的乐章已写下终场，整座诺克维亚在《夜曲》余韵中重归安详。”'
    }
  });

  const CLUE_DEFS = Object.freeze({
    clue_curfew_ledger: {
      id: 'clue_curfew_ledger',
      title: '北境城门黄昏入城登记簿 · 异常批注',
      subtitle: '夜的第一章线索 · 北境城门西侧值班室',
      description: '1888年11月7日黄昏 17:40 的入城登记簿，末行朱笔批注：“受圣诺克大教堂巴尔达萨雷神父之邀前来的琴师予以放行；另，钟楼工坊马可先生亦托转呈停摆旧表清单。”',
      actIndex: 1,
      icon: 'ledger',
      source: '北境城门卫队长 · 洛伦佐 & 城门值班台账'
    },
    clue_harbor_manifest: {
      id: 'clue_harbor_manifest',
      title: '北门黄昏车马异闻录',
      subtitle: '夜的第一章札记 · 北境城门哨卡问询所得',
      description: '洛伦佐回忆道：今日日落前半小时，月影钟楼的报时大钟毫无征兆地停摆；与此同时，一辆蒙着黑绒布的马车运载白石膏箱驶向了内城水巷工坊区。',
      actIndex: 1,
      icon: 'compass',
      bonus: true,
      source: '北境城门卫队长 · 洛伦佐'
    },
    clue_torn_score: {
      id: 'clue_torn_score',
      title: '被尘封的十一月手稿残页',
      subtitle: '夜的第二章线索 · 圣诺克大教堂祭坛',
      description: '半页泛黄的五线谱残页，页缘以银灰墨水记着一段钟楼往事：“十一月第七夜，钟楼指针停在 11:07:21——去广场西北角钟楼底层工坊问老钟表匠马可。”',
      actIndex: 2,
      icon: 'music',
      source: '大教堂神父 · 巴尔达萨雷'
    },
    clue_campanile_bell_log: {
      id: 'clue_campanile_bell_log',
      title: '月影钟楼停摆记事',
      subtitle: '夜的第二章札记 · 大教堂与钟楼问询所得',
      description: '七年前的十一月七日夜，大钟停在十一点零七分二十一秒的一瞬，主钟铜壁曾与一首降E小调钢琴夜曲产生奇异共鸣，自此每逢该夜钟摆便拒绝走动。',
      actIndex: 2,
      icon: 'bell',
      bonus: true,
      source: '大教堂神父巴尔达萨雷 & 老钟表匠马可'
    },
    clue_stopped_watch: {
      id: 'clue_stopped_watch',
      title: '停在 11:07:21 的镀金怀表',
      subtitle: '夜的第二章线索 · 月影钟楼底层工坊',
      description: '表盖弹开后露出内侧暗红铭文：“为你弹奏萧邦的夜曲，纪念我死去的爱情——白喙假面出自水巷假面雕刻工坊索菲娅之手。”',
      actIndex: 2,
      icon: 'watch',
      source: '老钟表匠 · 马可'
    },
    clue_raven_mask_mold: {
      id: 'clue_raven_mask_mold',
      title: '碎裂的白喙乌鸦石膏母模',
      subtitle: '夜的第三章线索 · 水巷假面雕刻工坊',
      description: '石膏母模额心烙着“十一月七日”暗记，背面夹着夜巡密档：唯有北城纯黑玻璃花房的白玫瑰与修道院残谱能破除送葬人的执念。',
      actIndex: 3,
      icon: 'mask',
      source: '诺克维亚假面雕刻师 · 索菲娅'
    },
    clue_undertaker_profile: {
      id: 'clue_undertaker_profile',
      title: '持红灯送葬人的习性侧写',
      subtitle: '夜的第三章札记 · 假面工坊追问所得',
      description: '索菲娅心有余悸地描述：定制白喙乌鸦面具的黑衣人提着一盏刺目的猩红风灯，对明火与奔跑声极为敏感；若遇其巡猎，按 [X] 罩暗提灯或躲入室内与掩体方可避其锋芒。',
      actIndex: 3,
      icon: 'lantern',
      bonus: true,
      source: '诺克维亚假面雕刻师 · 索菲娅'
    },
    clue_rose_key: {
      id: 'clue_rose_key',
      title: '纯黑温室黄铜钥匙',
      subtitle: '夜的第四章线索 · 纯黑玻璃花房通行凭据',
      description: '一枚雕有玫瑰刺纹的古铜钥匙，可开启北城纯黑维多利亚玻璃花房中央的白玫瑰四季星盘。',
      actIndex: 4,
      icon: 'key',
      source: '古籍管理员克拉拉 & 花匠维奥莱塔'
    },
    clue_eb_minor_annotation: {
      id: 'clue_eb_minor_annotation',
      title: '降E小调夜曲指法批注',
      subtitle: '夜的第四章札记 · 古籍阁与白玫瑰花坊',
      description: '古籍批注将四季铜阀「秋风 → 寒霜 → 残雪 → 白玫瑰」对应于肖邦夜曲的呼吸起伏，末尾记下唤醒东岸琴亭的六个音：D♯4 → F♯4 → A♯4 → C♯5 → C5 → A♯4。',
      actIndex: 4,
      icon: 'music',
      bonus: true,
      source: '古籍管理员克拉拉 & 花匠维奥莱塔'
    },
    clue_white_rose: {
      id: 'clue_white_rose',
      title: '永不凋零的纯黑温室白玫瑰',
      subtitle: '夜的第四章线索 · 北城纯黑玻璃花房',
      description: '花瓣上凝着十一月微冷的夜露，花萼暗格指向西北荒废古修道院与发条疗养院中的无字羊皮夜曲残卷。',
      actIndex: 4,
      icon: 'rose',
      source: '纯黑玻璃花房星盘'
    },
    clue_hidden_ink: {
      id: 'clue_hidden_ink',
      title: '修道院与疗养院烛火显影残谱',
      subtitle: '夜的第五章线索 · 荒废修道院 & 发条疗养院',
      description: '经温热烛火烘烤显影的夜曲密卷：“乘迷雾黑木窄舟横渡黯潮运河，前往东岸露天肖邦钢琴亭以 降E小调 六音唤散暴风雨。”',
      actIndex: 5,
      icon: 'candle',
      source: '修道院密函祭台 / 疗养院残响'
    },
    clue_complete_score: {
      id: 'clue_complete_score',
      title: '完整的《十一月夜曲》第七章手稿',
      subtitle: '夜的第六章线索 · 露天萧邦钢琴亭 & 黯潮运河渡口',
      description: '六个音符落下的一瞬，完整乐谱合拢并指向东北朝圣山道尽头的极乐山顶墓园天使纪念碑——唯有在夜的第七章完成献礼方能放逐凶影。',
      actIndex: 6,
      icon: 'piano',
      source: '肖邦露天钢琴亭'
    }
  });

  const KEEPSAKE_DEFS = Object.freeze({
    keepsake_silver_rose_watch: {
      id: 'keepsake_silver_rose_watch',
      title: '《夜的第七章 · 银质白玫瑰怀表信物》',
      subtitle: '夜的第七章信物 · 极乐山顶天使碑',
      description: '钟声回荡，十一月凶影被彻底放逐。乌云散尽后的银白月华凝于表壳，白玫瑰微光在黑色大衣衣襟间长明，夜的第七章在《夜曲》中染上安详。',
      actIndex: 7,
      source: '极乐山顶天使碑 & 守墓人西尔维娅'
    }
  });

  function buildChapterDefinitions(castMeta) {
    const gatePos = castMeta.gate_captain.pos;
    const priestPos = castMeta.cathedral_priest.pos;
    const watchPos = castMeta.watchmaker.pos;
    const maskPos = castMeta.mask_artisan.pos;
    const floristPos = castMeta.florist.pos;
    const rosePos = getConservatoryFountainPos();
    const abbeyPos = getOldAbbeyCluePos();
    const pianoPos = getChopinPianoPos();
    const angelPos = getAngelPos();

    return [
      null,
      {
        actIndex: 1,
        actId: 'act_1',
        title: '夜的第一章 · 黄昏城门与黑绒马车',
        subtitle: '夜的第一章 · 一八八八年十一月七日 黄昏',
        objective: '在金色黄昏中的北境城门哨卡向卫队长洛伦佐报备，并核验西侧值班室的入城登记簿踏入诺克维亚雾城',
        hint: '黄昏微风柔和，水城秩序井然。靠近城门拱廊下的卫队长洛伦佐按 [E] 交谈，或按 [Q] 开启寻路指引。',
        weatherTarget: 'clear_sky',
        breadcrumbDefault: gatePos.slice(),
        targetName: '北境城门卫队长 · 洛伦佐'
      },
      {
        actIndex: 2,
        actId: 'act_2',
        title: '夜的第二章 · 停摆钟楼与镀金怀表',
        subtitle: '夜的第二章 · 停驻 11:07:21',
        objective: '趁暮色尚明沿北门长街南下圣诺克大教堂拜访巴尔达萨雷神父，再赴广场西北钟楼工坊校准马可的镀金怀表',
        hint: '大教堂位于月影主广场北端，钟楼工坊位于主广场西北角；按 [Q] 可随时在右上角小地图高亮显示目标点。',
        weatherTarget: 'clear_sky',
        breadcrumbDefault: priestPos.slice(),
        watchBreadcrumb: watchPos.slice(),
        targetName: '大教堂神父 · 巴尔达萨雷'
      },
      {
        actIndex: 3,
        actId: 'act_3',
        title: '夜的第三章 · 暴雨宵禁与白喙假面',
        subtitle: '夜的第三章 · 水巷假面工坊与夜巡密档',
        objective: '避开水巷深处的猩红风灯，穿行拱桥与暗巷前往水巷假面雕刻工坊，向索菲娅追查白喙乌鸦假面母模',
        hint: '暴雨宵禁已降临！看见水巷红灯逼近时按 [X] 罩暗提灯或翻入街角垃圾桶躲避，按 [Q] 在右上角小地图点亮目标前往假面雕刻工坊。',
        weatherTarget: 'thunder_tempest',
        breadcrumbDefault: maskPos.slice(),
        targetName: '水巷假面雕刻师 · 索菲娅'
      },
      {
        actIndex: 4,
        actId: 'act_4',
        title: '夜的第四章 · 黑玻璃花房与四季星盘',
        subtitle: '夜的第四章 · 四季白玫瑰星盘',
        objective: '赴主广场东侧古籍阁与白玫瑰花坊问清六音旋律与四季花语，再潜入北城纯黑玻璃花房解开白玫瑰星盘机关',
        hint: '先拜访广场东侧古籍管理员克拉拉与花匠维奥莱塔，再进入北城纯黑玻璃花房中央按「秋风 → 寒霜 → 残雪 → 白玫瑰」依次开启。',
        weatherTarget: 'thunder_tempest',
        breadcrumbDefault: floristPos.slice(),
        roseBreadcrumb: rosePos.slice(),
        targetName: '白玫瑰花匠 · 维奥莱塔'
      },
      {
        actIndex: 5,
        actId: 'act_5',
        title: '夜的第五章 · 荒废修道院与烛火密卷',
        subtitle: '夜的第五章 · 烛火显影银墨证词',
        objective: '潜行前往城西北荒废古修道院或发条疗养院（或携卷宗回访古籍阁克拉拉），以烛火显影三枚夜曲火漆印',
        hint: '在修道院祭坛、发条疗养院档案台或古籍阁克拉拉处开启羊皮密卷，移动烛火照亮「纯黑玻璃」、「白玫瑰」、「降E小调六音」。',
        weatherTarget: 'thunder_tempest',
        breadcrumbDefault: abbeyPos.slice(),
        targetName: '荒废古修道院 · 密函祭台'
      },
      {
        actIndex: 6,
        actId: 'act_6',
        title: '夜的第六章 · 迷雾渡船与残酷乐章',
        subtitle: '夜的第六章 · 降E小调六音',
        objective: '前往黯潮运河西岸渡口搭乘恩佐的黑木窄舟穿越浓雾，抵达东岸露天肖邦钢琴亭奏响六音《夜曲》主题',
        hint: '在露天琴亭按 [E] 依次弹奏 D♯4 → F♯4 → A♯4 → C♯5 → C5 → A♯4；迷路时按 [Q] 查看右上角地图亮标，遇险可按 [R] 激发提灯强光震慑凶影！',
        weatherTarget: 'venetian_fog',
        breadcrumbDefault: pianoPos.slice(),
        targetName: '东岸露天肖邦钢琴亭'
      },
      {
        actIndex: 7,
        actId: 'act_7',
        title: '夜的第七章 · 幽冥山顶与终场夜曲',
        subtitle: '夜的第七章 · 终场落笔',
        objective: '沿城东北朝圣山道登上极乐山顶墓园，在大理石天使纪念碑或守墓人西尔维娅处亲手写下夜的第七章终场献礼、放逐凶影',
        hint: '极乐山顶墓园位于东北高地；按 [Q] 查看右上角地图亮标拾级而上，靠近天使纪念碑或西尔维娅按 [E] 献上白玫瑰与完整《夜曲》手稿！',
        weatherTarget: 'moonlit_petals',
        breadcrumbDefault: angelPos.slice(),
        targetName: '极乐山顶墓园 · 天使纪念碑'
      }
    ];
  }

  function buildEpilogueDef() {
    const pianoPos = getChopinPianoPos();
    return {
      actIndex: TOTAL_CHAPTERS,
      actId: 'free_roam_epilogue',
      title: '夜的第七章已成 · 雨霁月华自由漫游',
      subtitle: '终章落幕 · 十一月的夜曲',
      objective: '夜的第七章已写下终场，凶影散尽、白玫瑰飘落。可随时化身夜鸦 [V]、乘船、抚琴或切换四象天象。',
      hint: '在自由漫游中按 [V] 化身夜鸦翱翔整座诺克维亚，或于 [G] 面板切换天象。',
      weatherTarget: 'moonlit_petals',
      breadcrumbDefault: pianoPos.slice()
    };
  }

  function buildAnchorDefs(castMeta) {
    const ledgerPos = getGuardhouseLedgerPos();
    const moldPos = getMaskAtelierMoldPos(castMeta);
    const rosePos = getConservatoryFountainPos();
    const abbeyPos = getOldAbbeyCluePos();
    const asylumPos = getClockworkAsylumCluePos();
    const pianoPos = getChopinPianoPos();
    const angelPos = getAngelPos();

    return [
      {
        id: 'guardhouse_ledger',
        actIndex: 1,
        puzzleId: null,
        title: '北境城门黄昏值班室 · 入城登记台账',
        label: '北境城门入城登记簿',
        prompt: '[E] 检视值班室桌上的《北境城门入城登记簿》',
        buildingId: 'city_gate_guardhouse',
        indoor: true,
        x: ledgerPos[0],
        y: ledgerPos[1],
        z: ledgerPos[2],
        radius: 3.8
      },
      {
        id: 'mask_mold_clue',
        actIndex: 3,
        puzzleId: null,
        title: '诺克维亚假面雕刻工坊 · 碎裂白喙乌鸦母模',
        label: '碎裂白喙假面母模',
        prompt: '[E] 检视雕台上的碎裂白喙乌鸦石膏母模与夜巡密档',
        buildingId: 'mask_atelier',
        indoor: true,
        x: moldPos[0],
        y: moldPos[1],
        z: moldPos[2],
        radius: 3.8
      },
      {
        id: 'conservatory_rose_fountain',
        actIndex: 4,
        puzzleId: 'rose_mechanism',
        title: '纯黑玻璃花房 · 白玫瑰星盘喷泉',
        label: '白玫瑰星盘机关',
        prompt: '[E] 检视纯黑玻璃下的白玫瑰星盘机关',
        buildingId: 'conservatory',
        indoor: true,
        x: rosePos[0],
        y: rosePos[1],
        z: rosePos[2],
        radius: 3.4
      },
      {
        id: 'abbey_asylum_dossier',
        actIndex: 5,
        puzzleId: 'parchment_reader',
        title: '荒废古修道院 · 祭坛羊皮密函',
        label: '修道院密函祭台',
        prompt: '[E] 检视修道院祭坛上的无字羊皮夜曲残卷',
        buildingId: 'old_abbey',
        indoor: true,
        x: abbeyPos[0],
        y: abbeyPos[1],
        z: abbeyPos[2],
        radius: 3.6
      },
      {
        id: 'asylum_nocturne_archive',
        actIndex: 5,
        puzzleId: 'parchment_reader',
        title: '发条疗养院 · 十一月病历与夜曲残谱',
        label: '疗养院夜曲密档台',
        prompt: '[E] 以烛火检视疗养院封存的《十一月夜曲》残谱',
        buildingId: 'clockwork_asylum',
        indoor: true,
        x: asylumPos[0],
        y: asylumPos[1],
        z: asylumPos[2],
        radius: 3.8
      },
      {
        id: 'chopin_piano_quest',
        actIndex: 6,
        puzzleId: 'piano_motif',
        title: '萧邦露天钢琴亭 · 乌木三角钢琴',
        label: '萧邦露天三角钢琴',
        prompt: '[E] 坐上琴凳奏响《夜曲》六音主题',
        epiloguePrompt: '[E] 在月光下自由演奏肖邦三角钢琴',
        allowInEpilogue: true,
        buildingId: null,
        indoor: false,
        x: pianoPos[0],
        y: pianoPos[1],
        z: pianoPos[2],
        radius: 3.8
      },
      {
        id: 'angel_epitaph_finale',
        actIndex: 7,
        puzzleId: 'finale_ritual',
        title: '极乐山顶 · 大理石天使铭文碑',
        label: '极乐山顶天使碑',
        prompt: '[E] 在天使碑前献上白玫瑰与《夜曲》手稿 · 放逐凶影',
        buildingId: null,
        indoor: false,
        x: angelPos[0],
        y: angelPos[1],
        z: angelPos[2],
        radius: 4.5,
        minInteractRadius: 4.5
      }
    ];
  }

  const VALVE_SEQUENCE_TARGET = Object.freeze(['autumn', 'frost', 'snow', 'white_rose']);
  const VALVE_ID_MAP = Object.freeze({
    1: 'autumn', '1': 'autumn', autumn: 'autumn', '秋风': 'autumn',
    2: 'frost',  '2': 'frost',  frost: 'frost',   '寒霜': 'frost',
    3: 'snow',   '3': 'snow',   snow: 'snow',     '残雪': 'snow',
    4: 'white_rose', '4': 'white_rose', white_rose: 'white_rose', rose: 'white_rose', '白玫瑰': 'white_rose'
  });

  function normalizeNoteName(raw) {
    if (typeof raw !== 'string') return '';
    const cleaned = raw.trim().toUpperCase().replace('♯', '#').replace('♭', 'B');
    return NOTE_ALIAS_MAP[cleaned] || '';
  }

  function createInitialPuzzles() {
    return {
      time_cipher: {
        id: 'time_cipher',
        type: 'time_cipher',
        actIndex: 2,
        title: '老钟表匠的午夜密码',
        subtitle: '将三枚黄铜表针拨至十一月钟楼停摆的时刻',
        hint: '“十一月的第七夜，钟楼敲响十一点零七分，二十一秒余韵未散”',
        target: { hour: 11, minute: 7, second: 21 },
        current: { hour: 0, minute: 0, second: 0 },
        attempts: 0,
        solved: false
      },
      rose_mechanism: {
        id: 'rose_mechanism',
        type: 'rose_mechanism',
        actIndex: 4,
        title: '纯黑玻璃花房 · 四季白玫瑰星盘',
        subtitle: '按时序旋转喷泉池畔的四枚黄铜花瓣阀门',
        hint: '依据碑文次序依次启动：1. 秋风 → 2. 寒霜 → 3. 残雪 → 4. 白玫瑰',
        targetSequence: ['autumn', 'frost', 'snow', 'white_rose'],
        valves: [
          { index: 1, id: 'autumn',     label: '秋风',   inscription: 'I · 十一月的秋风吹过枯枝' },
          { index: 2, id: 'frost',      label: '寒霜',   inscription: 'II · 石阶泛起午夜的寒霜' },
          { index: 3, id: 'snow',       label: '残雪',   inscription: 'III · 青苔屋檐覆着微冷残雪' },
          { index: 4, id: 'white_rose', label: '白玫瑰', inscription: 'IV · 纯黑玻璃下永不凋零的白玫瑰' }
        ],
        enteredSequence: [],
        solved: false
      },
      parchment_reader: {
        id: 'parchment_reader',
        type: 'parchment_reader',
        actIndex: 5,
        title: '修道院与疗养院 · 烛火显影羊皮残谱',
        subtitle: '在羊皮纸上移动烛火，依次唤醒三处隐形热感火漆印记',
        hint: '以烛火照亮三处密印：「纯黑玻璃」、「白玫瑰」、「降E小调六音」。',
        requiredSeals: ['纯黑玻璃', '白玫瑰', '降E小调六音'],
        fullVerse: '“当纯黑玻璃下的白玫瑰再度绽放，以 降E小调 的六个音符唤醒墓园之月”',
        seals: [
          { index: 0, id: 'seal_glass', label: '纯黑玻璃', verse: '“当纯黑玻璃下的……”', x: 0.24, y: 0.34, revealed: false },
          { index: 1, id: 'seal_rose',  label: '白玫瑰',   verse: '“……白玫瑰再度绽放，以七瓣残香为引……”', x: 0.52, y: 0.56, revealed: false },
          { index: 2, id: 'seal_motif', label: '降E小调六音', verse: '“……以 降E小调 的六个音符唤醒墓园之月。”', x: 0.76, y: 0.40, revealed: false }
        ],
        cursor: { x: 0.15, y: 0.5 },
        solved: false
      },
      piano_motif: {
        id: 'piano_motif',
        type: 'piano_motif',
        actIndex: 6,
        title: '月光下的萧邦夜曲 · 露天钢琴',
        subtitle: '弹奏降E小调六音夜曲主题，唤醒山顶月光指引',
        hint: '依次弹奏：D♯4 (E♭4) → F♯4 (G♭4) → A♯4 (B♭4) → C♯5 (D♭5) → C5 → A♯4 (B♭4)',
        targetNotes: PIANO_TARGET_NOTES.slice(),
        displayNotes: ['E♭4', 'G♭4', 'B♭4', 'D♭5', 'C5', 'B♭4'],
        noteTable: PIANO_NOTE_TABLE,
        enteredNotes: [],
        guideEnabled: true,
        solved: false
      }
    };
  }

  function createQuestStory(opts) {
    const CAST_META = buildCastMeta();
    const ACT_DEFINITIONS = buildChapterDefinitions(CAST_META);
    const EPILOGUE_DEF = buildEpilogueDef();
    const ANCHOR_DEFS = buildAnchorDefs(CAST_META);
    const ANGEL_MONUMENT_POS = getAngelPos();
    const FINALE_SAFE_POST_POSE = getFinaleSafePoseDyn();
    const HILLTOP_BRAZIERS = getHilltopBraziersDyn();

    const services = {
      weatherDirector: (opts && opts.weatherDirector) || null,
      audio: (opts && opts.audio) || null,
      npcs: (opts && opts.npcs) || null,
      killerAI: (opts && opts.killerAI) || null,
      state: (opts && opts.state) || null,
      onEffect: (opts && typeof opts.onEffect === 'function') ? opts.onEffect : null
    };

    const st = {
      actIndex: 1,
      actId: 'act_1',
      completed: false,
      storyModeActive: false,
      clues: [],
      clueIds: new Set(),
      keepsakes: [],
      keepsakeIds: new Set(),
      activePuzzleId: null,
      activePractice: false,
      practicePuzzle: null,
      dialogue: null,
      puzzles: createInitialPuzzles(),
      pianoConcert: {
        isFreePlay: false,
        allowSolveAct4: false,
        allowSolveAct5: false,
        allowSolveAct6: false,
        source: 'rotunda_grand',
        kind: 'grand'
      },
      cutsceneActive: false,
      cutscenePreMode: 'firstperson',
      cutsceneTime: 0.0,
      cutsceneDuration: 10.0,
      _inSmokeTest: false,
      lastFeedback: null,
      activeBark: null,
      _barkExpiryTime: 0.0,
      _simClock: 0.0,
      _barkCooldownByNpc: Object.create(null),
      flags: {
        act1TalkedGateCaptain: false,
        act1TalkedSacristan: false,
        act2TalkedWatchmaker: false,
        act3TalkedMaskArtisan: false,
        act4TalkedClara: false,
        act2TalkedArchivist: false,
        act3TalkedFlorist: false,
        act4TalkedGondolier: false,
        act7TalkedKeeper: false,
        metNpcs: new Set(),
        talkedByAct: Object.create(null),
        weatherVisited: ['clear_sky']
      }
    };

    const _breadcrumbScratch = [0, 0, 0];
    const _nearestInteractableScratch = { anchor: null, dist: Infinity };

    // ========================================================================
    // Lantern risk/reward: light-gated clues (lantern-design, brief #166)
    // Story clue hotspots, ledgers, puzzle mechanisms and the light-traces placed by
    // world_interactions (NOCTURNE.LIGHT_CLUES) are only readable inside the lantern's
    // lit cone or under a lamp pool while Story-Mode darkness is active.
    // ========================================================================
    N.__questActRef = st;
    const LIGHT_GATED_ANCHORS = {
      guardhouse_ledger: true,
      mask_mold_clue: true,
      conservatory_rose_fountain: true,
      abbey_asylum_dossier: true,
      asylum_nocturne_archive: true
    };
    const lightGate = { checks: 0, blocked: 0, revealed: 0, tracesFound: 0 };
    function isAnchorLit(a) {
      if (!a || st._inSmokeTest) return true;
      const reveal = N.lanternIsPointRevealed;
      if (typeof reveal !== 'function') return true;
      const LS = N.LANTERN_STATE;
      if (!LS || !LS.active) return true;
      return !!reveal(a.x, a.y, a.z, !!a.indoor);
    }
    function findLightClue(id) {
      const arr = N.LIGHT_CLUES;
      if (!Array.isArray(arr)) return null;
      for (let i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
      return null;
    }
    function darkAnchorPrompt(label) {
      return '[E] ' + label + ' · 太暗了，看不清 (点亮提灯 X 或站到灯下)';
    }
    const _safePoseScratch = {
      x: FINALE_SAFE_POST_POSE.x,
      y: FINALE_SAFE_POST_POSE.y,
      z: FINALE_SAFE_POST_POSE.z,
      yaw: FINALE_SAFE_POST_POSE.yaw,
      adjusted: false
    };

    function queryGroundY(x, z, fallbackY) {
      if (typeof N.getWalkableHeight === 'function') {
        const gy = N.getWalkableHeight(x, z, fallbackY !== undefined ? fallbackY + 0.5 : undefined);
        if (Number.isFinite(gy)) return gy;
      }
      return Number.isFinite(fallbackY) ? fallbackY : FINALE_SAFE_POST_POSE.y;
    }

    function resolveSafePlayerSeparation(px, py, pz, curYaw, forceHilltopSafe) {
      let x = Number.isFinite(px) ? px : FINALE_SAFE_POST_POSE.x;
      let y = Number.isFinite(py) ? py : FINALE_SAFE_POST_POSE.y;
      let z = Number.isFinite(pz) ? pz : FINALE_SAFE_POST_POSE.z;
      let yaw = Number.isFinite(curYaw) ? curYaw : FINALE_SAFE_POST_POSE.yaw;
      let adjusted = false;

      const ax = ANGEL_MONUMENT_POS[0];
      const az = ANGEL_MONUMENT_POS[2];
      const dAngel = Math.hypot(x - ax, z - az);
      const nearHilltop = forceHilltopSafe || (y >= (ANGEL_MONUMENT_POS[1] - 6.0) && dAngel <= 32.0);

      if (nearHilltop && dAngel < ANGEL_MIN_CLEAR_RADIUS) {
        x = FINALE_SAFE_POST_POSE.x;
        z = FINALE_SAFE_POST_POSE.z;
        yaw = FINALE_SAFE_POST_POSE.yaw;
        adjusted = true;
      }

      if (nearHilltop) {
        for (let i = 0; i < HILLTOP_BRAZIERS.length; i++) {
          const br = HILLTOP_BRAZIERS[i];
          const dx = x - br[0], dz = z - br[1];
          const d = Math.hypot(dx, dz);
          if (d < br[2]) {
            if (d > 1e-5) {
              x = br[0] + (dx / d) * br[2];
              z = br[1] + (dz / d) * br[2];
            } else {
              x = br[0] - br[2];
            }
            adjusted = true;
          }
        }
      }

      const liveNpcs = (services.npcs && typeof services.npcs.getNPCs === 'function')
        ? services.npcs.getNPCs()
        : null;
      if (liveNpcs && liveNpcs.length > 0) {
        for (let i = 0; i < liveNpcs.length; i++) {
          const n = liveNpcs[i];
          if (!n || Math.abs(y - n.y) > 2.4) continue;
          const minSep = Math.max(NPC_MIN_PLAYER_SEP, (n.radius || 0.46) + 0.36);
          const dx = x - n.x, dz = z - n.z;
          const d = Math.hypot(dx, dz);
          if (d < minSep) {
            if (d > 1e-5) {
              x = n.x + (dx / d) * minSep;
              z = n.z + (dz / d) * minSep;
            } else {
              x = n.x - minSep * 0.7071;
              z = n.z + minSep * 0.7071;
            }
            adjusted = true;
          }
        }
      } else {
        const kPos = CAST_META.cemetery_keeper.pos;
        if (Math.abs(y - kPos[1]) <= 3.0) {
          const dx = x - kPos[0], dz = z - kPos[2];
          const d = Math.hypot(dx, dz);
          if (d < NPC_MIN_PLAYER_SEP) {
            if (d > 1e-5) {
              x = kPos[0] + (dx / d) * NPC_MIN_PLAYER_SEP;
              z = kPos[2] + (dz / d) * NPC_MIN_PLAYER_SEP;
            } else {
              x = FINALE_SAFE_POST_POSE.x;
              z = FINALE_SAFE_POST_POSE.z;
            }
            adjusted = true;
          }
        }
      }

      if (nearHilltop && Math.hypot(x - ax, z - az) < ANGEL_MIN_CLEAR_RADIUS) {
        x = FINALE_SAFE_POST_POSE.x;
        z = FINALE_SAFE_POST_POSE.z;
        yaw = FINALE_SAFE_POST_POSE.yaw;
        adjusted = true;
      }

      if (adjusted || forceHilltopSafe) {
        y = queryGroundY(x, z, nearHilltop ? ANGEL_MONUMENT_POS[1] : y);
      }

      _safePoseScratch.x = x;
      _safePoseScratch.y = y;
      _safePoseScratch.z = z;
      _safePoseScratch.yaw = yaw;
      _safePoseScratch.adjusted = adjusted;
      return _safePoseScratch;
    }

    function applyPostCutsceneRestoration(optsRest) {
      const o = optsRest || {};
      const appSt = services.state;
      const restoreMode = (o.restoreMode === 'firstperson' || o.restoreMode === 'walk')
        ? o.restoreMode
        : ((st.cutscenePreMode === 'firstperson' || st.cutscenePreMode === 'walk') ? st.cutscenePreMode : 'firstperson');

      st.cutsceneActive = false;
      st.cutsceneTime = 0.0;

      if (appSt && !st._inSmokeTest) {
        if (appSt.finaleCutscene && appSt.finaleCutscene.active) {
          appSt.finaleCutscene.active = false;
          appSt.finaleCutscene.time = 0.0;
          appSt.finaleCutscene.lastShot = -1;
        }
        appSt.hidePlayer = false;
        const safe = resolveSafePlayerSeparation(appSt.px, appSt.py, appSt.pz, appSt.yaw, !!o.forceHilltopSafe);
        if (safe.adjusted) {
          appSt.px = safe.x;
          appSt.py = safe.y;
          appSt.pz = safe.z;
          appSt.yaw = safe.yaw;
        }
        if (restoreMode === 'firstperson' || restoreMode === 'walk') {
          appSt.mode = restoreMode;
        }
      } else {
        resolveSafePlayerSeparation(
          FINALE_SAFE_POST_POSE.x,
          FINALE_SAFE_POST_POSE.y,
          FINALE_SAFE_POST_POSE.z,
          FINALE_SAFE_POST_POSE.yaw,
          true
        );
      }

      return {
        cutsceneActive: false,
        restoreMode: restoreMode,
        restoreFirstPerson: restoreMode === 'firstperson',
        safePlayerPos: [_safePoseScratch.x, _safePoseScratch.y, _safePoseScratch.z],
        safePlayerYaw: _safePoseScratch.yaw
      };
    }

    function syncCastMetaWithLiveNpcs() {
      if (!services.npcs || typeof services.npcs.getNPCs !== 'function') return;
      const list = services.npcs.getNPCs();
      if (!Array.isArray(list)) return;
      for (let i = 0; i < list.length; i++) {
        const n = list[i];
        if (!n || !n.id || !CAST_META[n.id]) continue;
        CAST_META[n.id].pos[0] = n.x;
        CAST_META[n.id].pos[1] = n.y;
        CAST_META[n.id].pos[2] = n.z;
      }
      if (N.CHAPTER_CHECKPOINTS && typeof N.CHAPTER_CHECKPOINTS === 'object') {
        const cpKeys = Object.keys(N.CHAPTER_CHECKPOINTS);
        for (let i = 0; i < cpKeys.length; i++) {
          const cp = N.CHAPTER_CHECKPOINTS[cpKeys[i]];
          if (!cp || !Number.isFinite(cp.x) || !Number.isFinite(cp.z)) continue;
          const safe = resolveSafePlayerSeparation(cp.x, cp.y !== undefined ? cp.y : queryGroundY(cp.x, cp.z, 0), cp.z, cp.yaw || 0, false);
          if (safe.adjusted) {
            cp.x = safe.x;
            cp.y = safe.y;
            cp.z = safe.z;
          }
        }
      }
    }

    syncCastMetaWithLiveNpcs();

    function setServices(next) {
      if (!next) return;
      if (next.weatherDirector !== undefined) services.weatherDirector = next.weatherDirector;
      if (next.audio !== undefined) services.audio = next.audio;
      if (next.npcs !== undefined) services.npcs = next.npcs;
      if (next.killerAI !== undefined) services.killerAI = next.killerAI;
      if (next.state !== undefined) services.state = next.state;
      if (typeof next.onEffect === 'function') services.onEffect = next.onEffect;
      syncCastMetaWithLiveNpcs();
    }

    function emitEffect(payload) {
      if (payload && typeof payload.roseBurst === 'number' && services.state) {
        services.state.roseBurst = Math.max(services.state.roseBurst || 0, payload.roseBurst);
      }
      if (services.onEffect) {
        try {
          services.onEffect(payload);
        } catch (_e) {}
      }
    }

    function recordWeatherVisited(wId) {
      if (wId && st.flags.weatherVisited.indexOf(wId) === -1) {
        st.flags.weatherVisited.push(wId);
      }
    }

    function syncWeatherForAct(actNum, explicitWeatherId) {
      const wd = services.weatherDirector;
      const targetWeather = explicitWeatherId || (ACT_DEFINITIONS[actNum] ? ACT_DEFINITIONS[actNum].weatherTarget : 'clear_sky');
      recordWeatherVisited(targetWeather);
      if (wd && typeof wd.setWeather === 'function') {
        wd.setWeather(targetWeather, {
          source: 'story',
          unlock: targetWeather === 'moonlit_petals' || actNum >= 3
        });
      }
      return targetWeather;
    }

    const ACT_BADGE_LABELS = ['', '夜的第一章', '夜的第二章', '夜的第三章', '夜的第四章', '夜的第五章', '夜的第六章', '夜的第七章'];

    function getChapterCard(actNum, isCompleted) {
      if (isCompleted) return Object.assign({}, CHAPTER_CARDS.epilogue);
      const card = CHAPTER_CARDS[actNum] || CHAPTER_CARDS[1];
      return card ? Object.assign({}, card) : null;
    }

    function formatDirectionDistanceHint(targetPos) {
      if (!Array.isArray(targetPos) || targetPos.length < 3) return '按 [Q] 点亮寻路指引';
      const appSt = services.state;
      const px = (appSt && Number.isFinite(appSt.px)) ? appSt.px : 0.0;
      const pz = (appSt && Number.isFinite(appSt.pz)) ? appSt.pz : -326.0;
      const dx = targetPos[0] - px;
      const dz = targetPos[2] - pz;
      const dist = Math.round(Math.hypot(dx, dz));
      if (dist <= 5) return '近在咫尺 · 约 ' + Math.max(1, dist) + ' 米';
      const ang = Math.atan2(dx, -dz);
      const dirs = ['正北', '东北', '正东', '东南', '正南', '西南', '正西', '西北'];
      const idx = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8;
      return dirs[idx] + '方向 · 约 ' + dist + ' 米';
    }

    function computeNextTargetInfo() {
      if (st.completed) {
        return { name: '肖邦露天钢琴亭 · 自由月夜漫游', pos: EPILOGUE_DEF.breadcrumbDefault.slice() };
      }
      if (st.actIndex === 1) {
        return st.flags.act1TalkedGateCaptain
          ? { name: '北境城门 · 西侧值班室台账', pos: getGuardhouseLedgerPos() }
          : { name: '北境城门卫队长 · 洛伦佐', pos: getLiveNpcPos('gate_captain').slice() };
      }
      if (st.actIndex === 2) {
        return st.flags.act1TalkedSacristan
          ? { name: '月影钟楼底层工坊 · 老钟表匠马可', pos: getLiveNpcPos('watchmaker').slice() }
          : { name: '圣诺克大教堂 · 巴尔达萨雷神父', pos: getLiveNpcPos('cathedral_priest').slice() };
      }
      if (st.actIndex === 3) {
        return st.flags.act3TalkedMaskArtisan
          ? { name: '水巷假面雕刻工坊 · 雕台碎裂母模', pos: getMaskAtelierMoldPos(CAST_META) }
          : { name: '水巷假面雕刻工坊 · 索菲娅', pos: getLiveNpcPos('mask_artisan').slice() };
      }
      if (st.actIndex === 4) {
        if (!st.clueIds.has('clue_rose_key')) {
          return { name: '主广场东侧古籍阁 · 克拉拉', pos: getLiveNpcPos('librarian').slice() };
        }
        return st.flags.act3TalkedFlorist
          ? { name: '北城纯黑玻璃花房 · 四季白玫瑰星盘', pos: getConservatoryFountainPos() }
          : { name: '主广场东侧白玫瑰花坊 · 维奥莱塔', pos: getLiveNpcPos('florist').slice() };
      }
      if (st.actIndex === 5) {
        return { name: '城西北荒废古修道院 · 密函祭台', pos: getOldAbbeyCluePos() };
      }
      if (st.actIndex === 6) {
        return !st.flags.act4TalkedGondolier
          ? { name: '黯潮运河西岸渡口 · 船夫恩佐与东岸肖邦琴亭', pos: getChopinPianoPos() }
          : { name: '东岸露天肖邦钢琴亭 · 乌木三角钢琴', pos: getChopinPianoPos() };
      }
      if (st.actIndex === 7) {
        return { name: '东北极乐山顶墓园 · 大理石天使纪念碑', pos: getAngelPos().slice() };
      }
      return { name: '月影主广场', pos: [0, 0.1, 0] };
    }

    function buildStructuredFeedback(optsFb) {
      const o = optsFb || {};
      const clueEntry = o.clue || null;
      const keepsakeEntry = o.keepsake || null;
      const actChanged = !!o.actChanged;
      const def = st.completed ? EPILOGUE_DEF : (ACT_DEFINITIONS[st.actIndex] || ACT_DEFINITIONS[1]);
      const nextTarget = computeNextTargetInfo();
      let objectiveText = def.objective;
      if (!st.completed && st.actIndex === 1 && st.flags.act1TalkedGateCaptain) {
        objectiveText = '步入北境城门西侧值班室，检视桌上的《北境城门入城登记簿》完成黄昏入城核验';
      } else if (!st.completed && st.actIndex === 2 && st.flags.act1TalkedSacristan) {
        objectiveText = '前往主广场西北角的月影钟楼底层工坊，与老钟表匠马可校准镀金怀表密码 (11:07:21)';
      } else if (!st.completed && st.actIndex === 3 && st.flags.act3TalkedMaskArtisan) {
        objectiveText = '在假面雕刻工坊内检视碎裂的白喙乌鸦石膏母模，揭开十一月七日送葬人夜巡密档';
      } else if (!st.completed && st.actIndex === 4 && st.flags.act3TalkedFlorist) {
        objectiveText = '潜入北城纯黑玻璃花房，按「秋风 → 寒霜 → 残雪 → 白玫瑰」依次开启四季星盘机关';
      }

      let npcPointDir = null;
      if (o.fromNpcId && Array.isArray(nextTarget.pos)) {
        const np = getLiveNpcPos(o.fromNpcId);
        const dx = nextTarget.pos[0] - np[0];
        const dz = nextTarget.pos[2] - np[2];
        const dl = Math.hypot(dx, dz);
        if (dl > 0.5) npcPointDir = [dx / dl, 0, dz / dl];
      }

      const acq = clueEntry
        ? {
            id: clueEntry.id,
            title: clueEntry.title,
            summary: clueEntry.description,
            subtitle: clueEntry.subtitle,
            icon: clueEntry.icon || CLUE_ICONS[clueEntry.id] || 'scroll'
          }
        : (keepsakeEntry
          ? {
              id: keepsakeEntry.id,
              title: keepsakeEntry.title,
              summary: keepsakeEntry.description,
              subtitle: keepsakeEntry.subtitle,
              icon: 'rose_watch',
              isKeepsake: true
            }
          : null);

      const fb = {
        timestamp: st._simClock,
        clueAcquired: acq,
        questUpdated: {
          actIndex: st.actIndex,
          actId: st.actId,
          completed: st.completed,
          chapterBadge: st.completed ? '夜的第七章 · 落幕' : (ACT_BADGE_LABELS[st.actIndex] || ('夜的第' + st.actIndex + '章')),
          headline: o.headline || def.title,
          nextObjective: objectiveText,
          nextTargetName: nextTarget.name,
          nextTargetPos: nextTarget.pos.slice(),
          distanceHint: formatDirectionDistanceHint(nextTarget.pos)
        },
        worldReaction: {
          unlockDoorId: o.unlockDoorId || null,
          npcPointDir: npcPointDir,
          autoPingQuest: o.autoPingQuest !== undefined ? !!o.autoPingQuest : !st.completed,
          chime: o.chime || (actChanged ? 'chapter' : (acq ? 'clue' : 'omen')),
          chapterCard: actChanged ? getChapterCard(st.actIndex, st.completed) : (o.chapterCard || null)
        }
      };
      st.lastFeedback = fb;
      if (o.fromNpcId && npcPointDir && services.npcs && typeof services.npcs.setNpcGesture === 'function') {
        services.npcs.setNpcGesture(o.fromNpcId, 'pointing', {
          duration: 4.2,
          pointTarget: nextTarget.pos,
          facePlayer: false
        });
      }
      if (o.emit !== false) {
        emitEffect({
          type: 'quest_feedback',
          feedback: fb,
          clueUnlocked: clueEntry || null,
          keepsakeUnlocked: keepsakeEntry || null,
          actChanged: actChanged,
          actIndex: st.actIndex,
          actId: st.actId
        });
      }
      return fb;
    }

    function unlockClue(clueId) {
      if (st.clueIds.has(clueId)) return null;
      const def = CLUE_DEFS[clueId];
      if (!def) return null;
      const entry = {
        id: def.id,
        title: def.title,
        subtitle: def.subtitle,
        description: def.description,
        actIndex: def.actIndex,
        icon: def.icon || CLUE_ICONS[clueId] || 'scroll',
        bonus: !!def.bonus,
        source: def.source,
        unlockedAt: st.actIndex
      };
      st.clueIds.add(clueId);
      st.clues.push(entry);
      emitEffect({ type: 'clue_unlocked', clue: entry, toast: '✦ 获得线索：' + entry.title });
      return entry;
    }

    function unlockKeepsake(keepsakeId) {
      if (st.keepsakeIds.has(keepsakeId)) return null;
      const def = KEEPSAKE_DEFS[keepsakeId];
      if (!def) return null;
      const entry = {
        id: def.id,
        title: def.title,
        subtitle: def.subtitle,
        description: def.description,
        actIndex: def.actIndex,
        source: def.source,
        unlockedAt: st.actIndex
      };
      st.keepsakeIds.add(keepsakeId);
      st.keepsakes.push(entry);
      emitEffect({ type: 'keepsake_unlocked', keepsake: entry, toast: '获得珍贵信物：' + entry.title });
      return entry;
    }

    function advanceToAct(nextActIndex) {
      if (nextActIndex > TOTAL_CHAPTERS) {
        st.actIndex = TOTAL_CHAPTERS;
        st.actId = 'free_roam_epilogue';
        st.completed = true;
        st.activePuzzleId = null;
        if (services.killerAI && typeof services.killerAI.banish === 'function') {
          services.killerAI.banish();
        }
        emitEffect({ type: 'story_completed', actIndex: TOTAL_CHAPTERS, actId: st.actId, toast: '夜的第七章完结 · 凶影已放逐，整座诺克维亚奏响《夜曲》' });
        return;
      }
      const def = ACT_DEFINITIONS[nextActIndex];
      if (!def) return;
      st.actIndex = def.actIndex;
      st.actId = def.actId;
      st.completed = false;
      const wd = services.weatherDirector;
      const card = getChapterCard(def.actIndex, false);
      if (def.actIndex < 3) {
        if (wd && typeof wd.setTimeOfDay === 'function') {
          wd.setTimeOfDay('dusk');
        }
        syncWeatherForAct(def.actIndex);
        if (services.killerAI && typeof services.killerAI.banish === 'function') {
          services.killerAI.banish();
        }
        emitEffect({ type: 'act_changed', actIndex: st.actIndex, actId: st.actId, title: def.title, chapterCard: card });
      } else {
        // Nightfall Trigger at Act 3 (or higher): Midnight + Torrential Storm + Curfew Lockdown + Plague-Raven Killer Emergence!
        if (wd && typeof wd.setTimeOfDay === 'function') {
          wd.setTimeOfDay('night');
        }
        syncWeatherForAct(def.actIndex, def.actIndex === 3 ? 'thunder_tempest' : undefined);
        if (st.storyModeActive && services.killerAI && typeof services.killerAI.resetForChapter === 'function') {
          const pPos = services.state ? [services.state.px, services.state.py, services.state.pz] : null;
          services.killerAI.resetForChapter(def.actIndex, { playerPos: pPos });
        }
        emitEffect({
          type: 'act_changed',
          actIndex: st.actIndex,
          actId: st.actId,
          title: def.title,
          chapterCard: card,
          nightfall: def.actIndex === 3,
          curfewLockdown: def.actIndex === 3
        });
      }
    }

    function getLiveNpcPos(npcId) {
      if (services.npcs && typeof services.npcs.getNPCs === 'function') {
        const list = services.npcs.getNPCs();
        for (let i = 0; i < list.length; i++) {
          if (list[i].id === npcId) {
            _breadcrumbScratch[0] = list[i].x;
            _breadcrumbScratch[1] = list[i].y;
            _breadcrumbScratch[2] = list[i].z;
            return _breadcrumbScratch;
          }
        }
      }
      const m = CAST_META[npcId];
      if (m) {
        _breadcrumbScratch[0] = m.pos[0];
        _breadcrumbScratch[1] = m.pos[1];
        _breadcrumbScratch[2] = m.pos[2];
        return _breadcrumbScratch;
      }
      _breadcrumbScratch[0] = 0;
      _breadcrumbScratch[1] = 0.1;
      _breadcrumbScratch[2] = 0;
      return _breadcrumbScratch;
    }

    function computeBreadcrumbTarget() {
      if (st.completed) {
        return EPILOGUE_DEF.breadcrumbDefault.slice();
      }
      if (st.actIndex === 1) {
        return st.flags.act1TalkedGateCaptain
          ? getGuardhouseLedgerPos()
          : getLiveNpcPos('gate_captain').slice();
      }
      if (st.actIndex === 2) {
        return st.flags.act1TalkedSacristan
          ? getLiveNpcPos('watchmaker').slice()
          : getLiveNpcPos('cathedral_priest').slice();
      }
      if (st.actIndex === 3) {
        return st.flags.act3TalkedMaskArtisan
          ? getMaskAtelierMoldPos(CAST_META)
          : getLiveNpcPos('mask_artisan').slice();
      }
      if (st.actIndex === 4) {
        return st.flags.act3TalkedFlorist
          ? getConservatoryFountainPos()
          : getLiveNpcPos('florist').slice();
      }
      if (st.actIndex === 5) return getOldAbbeyCluePos();
      if (st.actIndex === 6) return getChopinPianoPos();
      if (st.actIndex === 7) return getAngelPos().slice();
      return [0, 0.1, 0];
    }

    function serializePuzzle(p) {
      if (!p) return null;
      const isPractice = !!p.practiceMode;
      if (p.id === 'time_cipher') {
        return {
          id: p.id,
          type: p.type,
          actIndex: p.actIndex,
          title: p.title,
          subtitle: p.subtitle,
          hint: p.hint,
          practiceMode: isPractice,
          solved: p.solved,
          progress: p.solved ? 1 : 0,
          target: { hour: p.target.hour, minute: p.target.minute, second: p.target.second },
          current: { hour: p.current.hour, minute: p.current.minute, second: p.current.second },
          attempts: p.attempts
        };
      }
      if (p.id === 'parchment_reader') {
        let revealedCount = 0;
        for (let i = 0; i < p.seals.length; i++) {
          if (p.seals[i].revealed) revealedCount++;
        }
        return {
          id: p.id,
          type: p.type,
          actIndex: p.actIndex,
          title: p.title,
          subtitle: p.subtitle,
          hint: p.hint,
          practiceMode: isPractice,
          solved: p.solved,
          progress: revealedCount / p.seals.length,
          revealedCount: revealedCount,
          totalSeals: p.seals.length,
          requiredSeals: p.requiredSeals.slice(),
          fullVerse: p.fullVerse,
          cursor: { x: p.cursor.x, y: p.cursor.y },
          seals: p.seals.map((s) => ({
            index: s.index,
            id: s.id,
            label: s.label,
            verse: s.verse,
            x: s.x,
            y: s.y,
            revealed: s.revealed
          }))
        };
      }
      if (p.id === 'rose_mechanism') {
        return {
          id: p.id,
          type: p.type,
          actIndex: p.actIndex,
          title: p.title,
          subtitle: p.subtitle,
          hint: p.hint,
          practiceMode: isPractice,
          solved: p.solved,
          progress: p.enteredSequence.length / p.targetSequence.length,
          targetSequence: p.targetSequence.slice(),
          enteredSequence: p.enteredSequence.slice(),
          valves: p.valves.map((v) => ({
            index: v.index,
            id: v.id,
            label: v.label,
            inscription: v.inscription,
            activated: p.enteredSequence.indexOf(v.id) !== -1
          }))
        };
      }
      if (p.id === 'piano_motif') {
        let matchLen = 0;
        const target = p.targetNotes;
        const entered = p.enteredNotes;
        for (let len = Math.min(entered.length, target.length); len >= 1; len--) {
          let ok = true;
          for (let j = 0; j < len; j++) {
            if (entered[entered.length - len + j] !== target[j]) {
              ok = false;
              break;
            }
          }
          if (ok) {
            matchLen = len;
            break;
          }
        }
        const pc = st.pianoConcert || {};
        const allowSolve = isPractice ? false : (!!(pc.allowSolveAct6 || pc.allowSolveAct4 || pc.allowSolveAct5) && !st.completed && st.actIndex === 6 && !p.solved);
        const isFreePlay = isPractice ? true : !allowSolve;
        const pianoSource = isPractice ? 'journal_practice' : (pc.source || 'rotunda_grand');
        const pianoKind = isPractice ? 'grand' : (pc.kind || (pianoSource === 'cafe_upright' ? 'upright' : 'grand'));
        const freeTitle = isPractice
          ? p.title
          : (pianoSource === 'salon_grand'
            ? '肖邦音乐沙龙 · 乌木三角钢琴'
            : (pianoSource === 'cafe_upright' ? '广场夜色咖啡馆 · 复古立式钢琴' : p.title));
        const freeSubtitle = isPractice
          ? '手稿重温演练模式 · 奏响降E小调六音夜曲主题（不影响主线剧情进度与信物）'
          : ((!st.completed && st.actIndex < 6)
            ? '自由音乐会演奏模式 · 完成夜的第五章修道院密卷后解锁主线共鸣'
            : '自由音乐会演奏模式 · 可自由弹奏《十一月的萧邦》或点击「自动独奏《夜曲》主题」');
        return {
          id: p.id,
          type: p.type,
          actIndex: p.actIndex,
          title: isFreePlay ? freeTitle : p.title,
          subtitle: isFreePlay ? freeSubtitle : p.subtitle,
          hint: p.hint,
          practiceMode: isPractice,
          solved: p.solved,
          progress: p.solved ? 1 : (matchLen / target.length),
          matchedSteps: p.solved ? target.length : matchLen,
          targetNotes: target.slice(),
          displayNotes: p.displayNotes.slice(),
          enteredNotes: entered.slice(),
          guideEnabled: p.guideEnabled,
          noteTable: p.noteTable,
          pianoConcertMode: isPractice ? 'practice' : (isFreePlay ? 'freeplay' : 'quest'),
          isFreePlay: isFreePlay,
          allowSolveAct4: allowSolve,
          allowSolveAct5: allowSolve,
          allowSolveAct6: allowSolve,
          pianoSource: pianoSource,
          pianoKind: pianoKind
        };
      }
      return null;
    }

    function getInteractables(actState) {
      const refAct = (actState && typeof actState.actIndex === 'number') ? actState.actIndex : st.actIndex;
      const refCompleted = (actState && typeof actState.completed === 'boolean') ? actState.completed : st.completed;

      return ANCHOR_DEFS.map((a) => {
        const isCurrentAct = !refCompleted && refAct === a.actIndex;
        const isEpiloguePlayable = !!a.allowInEpilogue && refCompleted;
        const p = a.puzzleId && st.puzzles[a.puzzleId] ? st.puzzles[a.puzzleId] : null;
        return {
          id: a.id,
          actIndex: a.actIndex,
          puzzleId: a.puzzleId,
          title: a.title,
          label: a.label,
          prompt: isEpiloguePlayable && a.epiloguePrompt ? a.epiloguePrompt : a.prompt,
          buildingId: a.buildingId,
          indoor: a.indoor,
          x: a.x,
          y: a.y,
          z: a.z,
          pos: [a.x, a.y, a.z],
          radius: a.radius,
          active: isCurrentAct || isEpiloguePlayable,
          unlocked: refCompleted || refAct >= a.actIndex,
          solved: p ? !!p.solved : refCompleted
        };
      });
    }

    function getNearestInteractable(px, py, pz, maxDist) {
      const limit = typeof maxDist === 'number' ? maxDist : 3.6;
      let best = null;
      let bestD = Infinity;
      for (let i = 0; i < ANCHOR_DEFS.length; i++) {
        const a = ANCHOR_DEFS[i];
        const isCurrentAct = !st.completed && st.actIndex === a.actIndex;
        const isEpiloguePlayable = !!a.allowInEpilogue && st.completed;
        if (!isCurrentAct && !isEpiloguePlayable) continue;
        const dx = px - a.x;
        const dz = pz - a.z;
        const dy = typeof py === 'number' ? (py - a.y) : 0;
        const d = Math.hypot(dx, dz);
        const effRadius = a.minInteractRadius ? Math.max(limit, a.minInteractRadius) : Math.min(limit, a.radius);
        if (d <= effRadius && Math.abs(dy) <= 3.5 && d < bestD) {
          bestD = d;
          best = a;
        }
      }
      // Light-traces (blood trails, chalk crow sigils, torn pages) for the current act
      let bestTrace = null;
      const traces = N.LIGHT_CLUES;
      if (Array.isArray(traces) && st.storyModeActive && !st.completed) {
        let bestTD = Math.min(2.4, bestD);
        for (let i = 0; i < traces.length; i++) {
          const c0 = traces[i];
          if (c0.act !== st.actIndex || c0.found) continue;
          const d = Math.hypot(px - c0.x, pz - c0.z);
          if (d <= bestTD && Math.abs((typeof py === 'number' ? py : c0.y) - c0.y) <= 2.5) {
            bestTD = d;
            bestTrace = c0;
          }
        }
        if (bestTrace) {
          const litT = isAnchorLit(bestTrace);
          return {
            id: bestTrace.id,
            kind: 'quest_anchor',
            lightClue: true,
            actIndex: bestTrace.act,
            puzzleId: null,
            title: bestTrace.title,
            label: litT ? bestTrace.label : '地上的痕迹',
            prompt: litT ? ('[E] 检视 · ' + bestTrace.label) : '[E] 地上似乎有什么…… 太暗了，看不清 (点亮提灯 X)',
            tooDark: !litT,
            x: bestTrace.x,
            y: bestTrace.y,
            z: bestTrace.z,
            dist: bestTD
          };
        }
      }
      if (!best) return null;
      const isEpilogue = !!best.allowInEpilogue && st.completed;
      const gated = !!LIGHT_GATED_ANCHORS[best.id];
      const lit = !gated || isAnchorLit(best);
      const basePrompt = isEpilogue && best.epiloguePrompt ? best.epiloguePrompt : best.prompt;
      return {
        id: best.id,
        kind: 'quest_anchor',
        actIndex: best.actIndex,
        puzzleId: best.puzzleId,
        title: best.title,
        label: best.label,
        prompt: lit ? basePrompt : darkAnchorPrompt(best.label),
        tooDark: !lit,
        x: best.x,
        y: best.y,
        z: best.z,
        dist: bestD
      };
    }

    function computeActiveNpcIds() {
      if (st.completed) return [];
      if (st.actIndex === 1) return ['gate_captain'];
      if (st.actIndex === 2) return ['cathedral_priest', 'sacristan', 'watchmaker'];
      if (st.actIndex === 3) return ['mask_artisan'];
      if (st.actIndex === 4) return ['florist', 'pianist', 'librarian', 'archivist'];
      if (st.actIndex === 5) return ['librarian', 'archivist', 'bookseller'];
      if (st.actIndex === 6) return ['gondolier', 'pianist'];
      if (st.actIndex === 7) return ['cemetery_keeper', 'keeper'];
      return [];
    }

    function computeUnreadNpcIds() {
      if (st.completed) return [];
      const actTalked = st.flags.talkedByAct[st.actIndex] || Object.create(null);
      if (st.actIndex === 1) {
        return (!st.flags.act1TalkedGateCaptain && !actTalked.gate_captain) ? ['gate_captain'] : [];
      }
      if (st.actIndex === 2) {
        const out = [];
        if (!st.flags.act1TalkedSacristan && !actTalked.cathedral_priest) out.push('cathedral_priest', 'sacristan');
        if (!st.puzzles.time_cipher.solved && !actTalked.watchmaker) out.push('watchmaker');
        return out;
      }
      if (st.actIndex === 3) {
        return (!st.flags.act3TalkedMaskArtisan && !actTalked.mask_artisan) ? ['mask_artisan'] : [];
      }
      if (st.actIndex === 4) {
        const out = [];
        if (!st.clueIds.has('clue_rose_key') && !actTalked.librarian) out.push('librarian', 'archivist');
        if (!st.flags.act3TalkedFlorist && !actTalked.florist) out.push('florist', 'pianist');
        return out;
      }
      if (st.actIndex === 5) {
        return (!st.flags.act2TalkedArchivist && !actTalked.librarian) ? ['librarian', 'archivist', 'bookseller'] : [];
      }
      if (st.actIndex === 6) {
        return (!st.flags.act4TalkedGondolier && !actTalked.gondolier) ? ['gondolier'] : [];
      }
      if (st.actIndex === 7) {
        return (!st.flags.act7TalkedKeeper && !actTalked.cemetery_keeper) ? ['cemetery_keeper', 'keeper'] : [];
      }
      return [];
    }

    function getQuestState() {
      const def = st.completed ? EPILOGUE_DEF : ACT_DEFINITIONS[st.actIndex];
      let objective = def.objective;
      let hint = def.hint;
      if (!st.completed && st.actIndex === 1 && st.flags.act1TalkedGateCaptain) {
        objective = '步入北境城门西侧值班室，检视桌上的《北境城门入城登记簿》完成入城核验';
        hint = '推开北境城门西侧值班室木门按 [E] 检视值班台账，或再次与洛伦佐交谈直接签发入城手令。';
      } else if (!st.completed && st.actIndex === 2 && st.flags.act1TalkedSacristan) {
        objective = '前往月影主广场西北角的钟楼底层工坊，校准老钟表匠马可的镀金怀表密码 (11:07:21)';
        hint = '钟楼位于主广场西北角，按 [Q] 可点亮右上角地图目标点，靠近马可按 [E] 交谈并拨准怀表指针。';
      } else if (!st.completed && st.actIndex === 3 && st.flags.act3TalkedMaskArtisan) {
        objective = '在水巷假面雕刻工坊内检视碎裂的白喙乌鸦石膏母模，揭开十一月七日送葬人秘档';
        hint = '靠近索菲娅身旁雕台按 [E] 检视碎裂母模，或在与索菲娅的对话中选择比对怀表铭文。';
      } else if (!st.completed && st.actIndex === 4 && st.flags.act3TalkedFlorist) {
        objective = '潜入北城纯黑玻璃花房，开启中央喷泉的四季白玫瑰星盘机关';
        hint = '按 [Q] 查看右上角地图亮标前往北城纯黑玻璃花房，依次激活：「秋风 → 寒霜 → 残雪 → 白玫瑰」。';
      }
      const activeSource = (st.activePractice && st.practicePuzzle)
        ? st.practicePuzzle
        : (st.activePuzzleId ? st.puzzles[st.activePuzzleId] : null);
      const activeP = activeSource ? serializePuzzle(activeSource) : null;
      const liveCutsceneActive = !!(
        st.cutsceneActive ||
        (services.state && services.state.finaleCutscene && services.state.finaleCutscene.active)
      );
      const activeNpcIds = computeActiveNpcIds();
      const unreadNpcIds = computeUnreadNpcIds();
      const nextTarget = computeNextTargetInfo();
      return {
        totalChapters: TOTAL_CHAPTERS,
        totalClues: Object.keys(CLUE_DEFS).length,
        chapter: st.actIndex,
        actIndex: st.actIndex,
        actId: st.actId,
        title: def.title,
        subtitle: def.subtitle,
        objective: objective,
        hint: hint,
        chapterCard: getChapterCard(st.actIndex, st.completed),
        nextTargetName: nextTarget.name,
        nextTargetPos: nextTarget.pos,
        completed: st.completed,
        storyModeActive: st.storyModeActive,
        activeNpcIds: activeNpcIds,
        unreadNpcIds: unreadNpcIds,
        cutsceneActive: liveCutsceneActive,
        cutscenePreMode: st.cutscenePreMode,
        finaleSafePose: FINALE_SAFE_POST_POSE,
        clues: st.clues.slice(),
        keepsakes: st.keepsakes.slice(),
        activePuzzle: activeP,
        activeDialogue: st.dialogue ? Object.assign({}, st.dialogue) : null,
        activeBark: st.activeBark ? Object.assign({}, st.activeBark) : null,
        lastFeedback: st.lastFeedback,
        breadcrumbTarget: computeBreadcrumbTarget(),
        worldInteractables: getInteractables({ actIndex: st.actIndex, completed: st.completed }),
        weatherTarget: def.weatherTarget,
        weatherStatesVisited: st.flags.weatherVisited.slice(),
        pianoQuestActIndex: 6,
        flags: {
          act1TalkedGateCaptain: st.flags.act1TalkedGateCaptain,
          act1TalkedSacristan: st.flags.act1TalkedSacristan,
          act2TalkedWatchmaker: st.flags.act2TalkedWatchmaker,
          act3TalkedMaskArtisan: st.flags.act3TalkedMaskArtisan,
          act4TalkedClara: st.flags.act4TalkedClara,
          act2TalkedArchivist: st.flags.act2TalkedArchivist,
          act3TalkedFlorist: st.flags.act3TalkedFlorist,
          act4TalkedGondolier: st.flags.act4TalkedGondolier,
          act7TalkedKeeper: st.flags.act7TalkedKeeper
        }
      };
    }

    function triggerFinaleCutscene(optsCut) {
      const o = optsCut || {};
      const appSt = services.state;
      const preMode = (o.preMode === 'firstperson' || o.preMode === 'walk')
        ? o.preMode
        : (appSt && (appSt.mode === 'firstperson' || appSt.mode === 'walk') ? appSt.mode : st.cutscenePreMode || 'firstperson');
      st.cutsceneActive = true;
      st.cutscenePreMode = preMode;
      st.cutsceneTime = 0.0;
      const safeY = queryGroundY(FINALE_SAFE_POST_POSE.x, FINALE_SAFE_POST_POSE.z, FINALE_SAFE_POST_POSE.y);
      emitEffect({
        type: 'finale_cutscene_started',
        cutsceneActive: true,
        preMode: preMode,
        restoreFirstPerson: preMode === 'firstperson',
        safePlayerPos: [FINALE_SAFE_POST_POSE.x, safeY, FINALE_SAFE_POST_POSE.z],
        safePlayerYaw: FINALE_SAFE_POST_POSE.yaw
      });
      return {
        ok: true,
        cutsceneActive: true,
        preMode: preMode,
        safePlayerPos: [FINALE_SAFE_POST_POSE.x, safeY, FINALE_SAFE_POST_POSE.z],
        safePlayerYaw: FINALE_SAFE_POST_POSE.yaw
      };
    }

    function endFinaleCutscene(optsEnd) {
      const res = applyPostCutsceneRestoration(optsEnd);
      emitEffect({
        type: 'finale_cutscene_ended',
        cutsceneActive: false,
        restoreMode: res.restoreMode,
        restoreFirstPerson: res.restoreFirstPerson,
        safePlayerPos: res.safePlayerPos,
        safePlayerYaw: res.safePlayerYaw
      });
      return {
        ok: true,
        cutsceneActive: false,
        restoreMode: res.restoreMode,
        restoreFirstPerson: res.restoreFirstPerson,
        safePlayerPos: res.safePlayerPos,
        safePlayerYaw: res.safePlayerYaw,
        actIndex: st.actIndex,
        actId: st.actId,
        completed: st.completed
      };
    }

    function setCutsceneActive(active, optsSet) {
      if (active) return triggerFinaleCutscene(optsSet);
      return endFinaleCutscene(optsSet);
    }

    function triggerFinaleVictory(sourceLabel, optsFin) {
      const o = optsFin || {};
      const skipCutscene = !!(o.skipCutscene || st._inSmokeTest);
      const fromQaSolve = !!o.fromQaSolve;
      const appSt = services.state;
      const preMode = (appSt && (appSt.mode === 'firstperson' || appSt.mode === 'walk'))
        ? appSt.mode
        : (st.cutscenePreMode || 'firstperson');
      const willRunCutscene = (!skipCutscene && !fromQaSolve);

      if (services.killerAI && typeof services.killerAI.banish === 'function') {
        services.killerAI.banish();
      }

      if (st.completed) {
        if (!willRunCutscene) {
          applyPostCutsceneRestoration({ restoreMode: preMode });
        }
        return {
          ok: true,
          alreadyCompleted: true,
          actIndex: st.actIndex,
          actId: st.actId,
          completed: true,
          cutsceneActive: st.cutsceneActive,
          preMode: preMode,
          keepsakeUnlocked: KEEPSAKE_DEFS.keepsake_silver_rose_watch
        };
      }

      st.cutscenePreMode = preMode;
      st.cutsceneActive = willRunCutscene;
      st.cutsceneTime = 0.0;

      const safeY = queryGroundY(FINALE_SAFE_POST_POSE.x, FINALE_SAFE_POST_POSE.z, FINALE_SAFE_POST_POSE.y);
      const safePos = [FINALE_SAFE_POST_POSE.x, safeY, FINALE_SAFE_POST_POSE.z];

      syncWeatherForAct(TOTAL_CHAPTERS, 'moonlit_petals');
      const ks = unlockKeepsake('keepsake_silver_rose_watch');
      advanceToAct(TOTAL_CHAPTERS + 1); // -> free_roam_epilogue

      if (!willRunCutscene) {
        applyPostCutsceneRestoration({ restoreMode: preMode });
      }

      const finFb = buildStructuredFeedback({
        keepsake: ks || KEEPSAKE_DEFS.keepsake_silver_rose_watch,
        actChanged: true,
        headline: '夜的第七章完结 · 乌云散尽月华重临',
        autoPingQuest: false,
        chime: 'chapter',
        chapterCard: getChapterCard(TOTAL_CHAPTERS, true),
        emit: false
      });

      emitEffect({
        type: 'finale_climax',
        storyStage: 3,
        roseBurst: 2.8,
        chordBloom: true,
        sanctuaryLights: true,
        skipCutscene: skipCutscene,
        fromQaSolve: fromQaSolve,
        cutsceneActive: st.cutsceneActive,
        preMode: preMode,
        restoreFirstPerson: preMode === 'firstperson',
        safePlayerPos: safePos,
        safePlayerYaw: FINALE_SAFE_POST_POSE.yaw,
        source: sourceLabel || 'angel_epitaph_finale',
        feedback: finFb,
        chapterCard: finFb.worldReaction.chapterCard,
        toast: '钟声放逐十一月凶影 · 《夜曲》随白玫瑰月华奏响'
      });

      if (appSt && appSt.finaleCutscene) {
        st.cutsceneActive = !!appSt.finaleCutscene.active;
      }

      return {
        ok: true,
        storyStage: 3,
        actIndex: st.actIndex,
        actId: st.actId,
        completed: st.completed,
        cutsceneActive: st.cutsceneActive,
        preMode: preMode,
        restoreFirstPerson: preMode === 'firstperson',
        safePlayerPos: safePos,
        safePlayerYaw: FINALE_SAFE_POST_POSE.yaw,
        keepsakeUnlocked: ks,
        feedback: finFb,
        feedbackPayload: finFb,
        weatherState: 'moonlit_petals',
        roseBurst: 2.8
      };
    }

    function openActivePuzzle(puzzleId) {
      st.activePractice = false;
      st.practicePuzzle = null;
      let targetId = puzzleId || null;
      if (!targetId) {
        if (st.completed) targetId = 'piano_motif';
        else if (st.actIndex === 2) targetId = 'time_cipher';
        else if (st.actIndex === 4) targetId = 'rose_mechanism';
        else if (st.actIndex === 5) targetId = 'parchment_reader';
        else if (st.actIndex === 6) targetId = 'piano_motif';
        else if (st.actIndex === 7) targetId = 'finale_ritual';
      }

      if (!targetId) {
        return {
          ok: false,
          actIndex: st.actIndex,
          actId: st.actId,
          message: st.actIndex === 1
            ? '夜的第一章请与北境城门卫队长洛伦佐对话或步入西侧值班室检视入城登记簿。'
            : (st.actIndex === 3 ? '夜的第三章请前往水巷假面雕刻工坊与索菲娅对话或检视碎裂假面母模。' : '当前阶段尚无可用机关。'),
          puzzle: null
        };
      }

      if (targetId === 'finale_ritual') {
        if (!st.completed && st.actIndex < 7) {
          return {
            ok: false,
            locked: true,
            error: 'Finale requires completing Chapters 1–6 first',
            actIndex: st.actIndex,
            actId: st.actId,
            puzzle: null
          };
        }
        st.activePuzzleId = null;
        return {
          ok: true,
          actIndex: st.actIndex,
          actId: st.actId,
          puzzle: {
            id: 'finale_ritual',
            type: 'finale_ritual',
            actIndex: 7,
            title: '夜的第七章 · 极乐山顶天使碑终场仪式',
            subtitle: '献上纯黑玻璃白玫瑰与完整《夜曲》手稿，亲手写下残酷乐章的终场',
            hint: '点击“献上信物”即可敲响圣钟、落笔夜的第七章并奏响《夜曲》。',
            solved: st.completed
          }
        };
      }

      const p = st.puzzles[targetId];
      if (!p) {
        return { ok: false, error: 'Unknown puzzle: ' + targetId, puzzle: null };
      }
      if (!st.completed && st.actIndex < p.actIndex) {
        return {
          ok: false,
          locked: true,
          error: 'Puzzle requires reaching Chapter ' + p.actIndex + ' first',
          actIndex: st.actIndex,
          actId: st.actId,
          puzzle: null
        };
      }
      st.activePuzzleId = targetId;
      if (targetId === 'piano_motif') {
        const allowSolve = !st.completed && st.actIndex === 6 && !p.solved;
        st.pianoConcert = {
          isFreePlay: !allowSolve,
          allowSolveAct4: allowSolve,
          allowSolveAct5: allowSolve,
          allowSolveAct6: allowSolve,
          source: 'rotunda_grand',
          kind: 'grand'
        };
      }
      const serialized = serializePuzzle(p);
      emitEffect({ type: 'puzzle_opened', puzzle: serialized });
      return {
        ok: true,
        actIndex: st.actIndex,
        actId: st.actId,
        puzzle: serialized
      };
    }

    function openPianoConcertUI(optsPiano) {
      st.activePractice = false;
      st.practicePuzzle = null;
      const cfg = optsPiano || {};
      const source = cfg.source || 'rotunda_grand';
      const kind = cfg.kind || (source === 'cafe_upright' ? 'upright' : 'grand');
      const p = st.puzzles.piano_motif;
      const isRotundaSource = (source === 'rotunda_grand' || source === 'chopin_piano_quest' || source === 'rotunda');
      const canQuestSolve = !st.completed && st.actIndex === 6 && !p.solved;
      const isQuestAttempt = canQuestSolve && (isRotundaSource || cfg.isQuestAttempt === true);

      st.pianoConcert = {
        isFreePlay: !isQuestAttempt,
        allowSolveAct4: !!isQuestAttempt,
        allowSolveAct5: !!isQuestAttempt,
        allowSolveAct6: !!isQuestAttempt,
        source: source,
        kind: kind
      };
      st.activePuzzleId = 'piano_motif';
      const serialized = serializePuzzle(p);
      emitEffect({ type: 'puzzle_opened', puzzle: serialized });
      return {
        ok: true,
        actIndex: st.actIndex,
        actId: st.actId,
        isFreePlay: !isQuestAttempt,
        allowSolveAct4: !!isQuestAttempt,
        allowSolveAct5: !!isQuestAttempt,
        allowSolveAct6: !!isQuestAttempt,
        source: source,
        kind: kind,
        puzzle: serialized
      };
    }

    function openPracticePuzzle(puzzleId) {
      const validIds = ['time_cipher', 'parchment_reader', 'rose_mechanism', 'piano_motif'];
      if (validIds.indexOf(puzzleId) === -1) {
        return { ok: false, error: 'Unknown practice puzzle: ' + puzzleId, puzzle: null };
      }
      const orig = st.puzzles[puzzleId];
      if (!st.completed && !(orig && orig.solved)) {
        return {
          ok: false,
          locked: true,
          error: '需先完成对应主线谜题或通关终章后方可重温演练',
          actIndex: st.actIndex,
          actId: st.actId,
          puzzle: null
        };
      }
      const clone = createInitialPuzzles()[puzzleId];
      clone.practiceMode = true;
      st.activePractice = true;
      st.practicePuzzle = clone;
      st.activePuzzleId = puzzleId;
      if (puzzleId === 'piano_motif') {
        st.pianoConcert = {
          isFreePlay: true,
          allowSolveAct4: false,
          allowSolveAct5: false,
          source: 'journal_practice',
          kind: 'grand',
          practiceMode: true
        };
      }
      const serialized = serializePuzzle(clone);
      emitEffect({ type: 'puzzle_opened', puzzle: serialized, practiceMode: true });
      const res = {
        ok: true,
        practiceMode: true,
        actIndex: st.actIndex,
        actId: st.actId,
        puzzle: serialized
      };
      if (puzzleId === 'piano_motif') {
        res.isFreePlay = true;
        res.allowSolveAct4 = false;
        res.allowSolveAct5 = false;
        res.source = 'journal_practice';
        res.kind = 'grand';
      }
      return res;
    }

    function closeActivePuzzle() {
      const prev = st.activePuzzleId || (st.practicePuzzle && st.practicePuzzle.id) || null;
      st.activePractice = false;
      st.practicePuzzle = null;
      st.activePuzzleId = null;
      if (prev) emitEffect({ type: 'puzzle_closed', puzzleId: prev });
      return { ok: true, closedId: prev };
    }

    function submitPuzzleInput(puzzleId, payload) {
      const pId = puzzleId || st.activePuzzleId;
      if (!pId) return { ok: false, error: 'No active puzzle' };

      if (pId === 'finale_ritual') {
        if (!st.completed && st.actIndex < 7) {
          return {
            ok: false,
            locked: true,
            error: 'Finale requires completing Chapters 1–6 first',
            actIndex: st.actIndex
          };
        }
        return triggerFinaleVictory('finale_ritual');
      }

      const isPractice = !!(st.activePractice && st.practicePuzzle && st.practicePuzzle.id === pId);
      const p = isPractice ? st.practicePuzzle : st.puzzles[pId];
      if (!p) return { ok: false, error: 'Unknown puzzle: ' + pId };

      const allowFreePlayPiano = (pId === 'piano_motif' && st.activePuzzleId === 'piano_motif');
      if (!isPractice && !st.completed && st.actIndex < p.actIndex && !allowFreePlayPiano) {
        return {
          ok: false,
          locked: true,
          error: 'Puzzle requires reaching Chapter ' + p.actIndex + ' first',
          actIndex: st.actIndex
        };
      }

      const data = payload || {};

      // 1. Watchmaker Time-Cipher (Chapter 1)
      if (pId === 'time_cipher') {
        if (data.reset) {
          p.current = { hour: 0, minute: 0, second: 0 };
          p.attempts = 0;
          if (isPractice) p.solved = false;
          return {
            ok: true, solved: p.solved, practiceMode: isPractice, puzzleId: pId,
            feedback: '怀表指针已归零。',
            actIndex: st.actIndex, actId: st.actId, completed: st.completed, puzzle: serializePuzzle(p)
          };
        }
        const hRaw = data.hour !== undefined ? data.hour : data.h;
        const mRaw = data.minute !== undefined ? data.minute : data.m;
        const sRaw = data.second !== undefined ? data.second : data.s;
        if (hRaw !== undefined) p.current.hour = Math.max(0, Math.min(23, Math.round(Number(hRaw) || 0)));
        if (mRaw !== undefined) p.current.minute = Math.max(0, Math.min(59, Math.round(Number(mRaw) || 0)));
        if (sRaw !== undefined) p.current.second = Math.max(0, Math.min(59, Math.round(Number(sRaw) || 0)));
        p.attempts++;

        const matched = (
          p.current.hour === p.target.hour &&
          p.current.minute === p.target.minute &&
          p.current.second === p.target.second
        );

        if (matched && !p.solved) {
          p.solved = true;
          if (isPractice) {
            if (services.audio && typeof services.audio.playChopinChord === 'function') {
              services.audio.playChopinChord(false, CAST_META.watchmaker.pos);
            }
            emitEffect({ type: 'practice_solved', puzzleId: 'time_cipher', toast: '怀表密码重温演练完成' });
            return {
              ok: true, solved: true, justSolved: true, practiceMode: true, puzzleId: pId,
              feedback: '重温演练完成 · 线索与信物已完整保留',
              actIndex: st.actIndex, actId: st.actId, completed: st.completed, puzzle: serializePuzzle(p)
            };
          }
          if (!st.clueIds.has('clue_curfew_ledger')) unlockClue('clue_curfew_ledger');
          if (!st.clueIds.has('clue_torn_score')) unlockClue('clue_torn_score');
          const clue = unlockClue('clue_stopped_watch');
          advanceToAct(3);
          st.activePuzzleId = null;
          const fb = buildStructuredFeedback({
            clue: clue || CLUE_DEFS.clue_stopped_watch,
            actChanged: true,
            fromNpcId: 'watchmaker',
            unlockDoorId: 'door_mask_atelier',
            chime: 'omen',
            headline: '夜的第三章开启 · 暴雨宵禁与白喙假面',
            emit: false
          });
          emitEffect({
            type: 'puzzle_solved',
            puzzleId: 'time_cipher',
            storyStage: 2,
            nightfall: true,
            curfewLockdown: true,
            feedback: fb,
            chapterCard: fb.worldReaction.chapterCard,
            toast: '怀表于 11:07:21 鸣响 · 暮色骤暗、暴雨倾盆，全城拉响宵禁，水巷深处亮起了猩红风灯！'
          });
          return {
            ok: true, solved: true, puzzleId: pId,
            feedback: '齿轮咬合发出低鸣，11:07:21 指向了水巷假面雕刻工坊索菲娅手中的白喙母模！',
            feedbackPayload: fb,
            clueUnlocked: clue, weatherState: 'thunder_tempest',
            actIndex: st.actIndex, actId: st.actId, completed: st.completed, puzzle: serializePuzzle(p)
          };
        }

        return {
          ok: true, solved: p.solved, practiceMode: isPractice, puzzleId: pId,
          feedback: p.solved
            ? '怀表已经校准于 11:07:21。'
            : '黄铜齿轮微颤却未扣合——再核对「十一月第七夜、十一点零七分、二十一秒」。',
          actIndex: st.actIndex, actId: st.actId, completed: st.completed, puzzle: serializePuzzle(p)
        };
      }

      // 2. Candlelight Parchment Reader (Chapter 2)
      if (pId === 'parchment_reader') {
        if (data.reset) {
          for (let i = 0; i < p.seals.length; i++) p.seals[i].revealed = false;
          p.cursor = { x: 0.15, y: 0.5 };
          if (isPractice) p.solved = false;
          return {
            ok: true, solved: p.solved, practiceMode: isPractice, puzzleId: pId,
            feedback: '羊皮信笺已复位，可重新移动烛火显影。',
            actIndex: st.actIndex, actId: st.actId, completed: st.completed, puzzle: serializePuzzle(p)
          };
        }
        if (data.revealAll) {
          for (let i = 0; i < p.seals.length; i++) p.seals[i].revealed = true;
        }
        if (typeof data.sealIndex === 'number' && p.seals[data.sealIndex]) {
          p.seals[data.sealIndex].revealed = true;
        }
        if (typeof data.seal === 'string') {
          for (let i = 0; i < p.seals.length; i++) {
            if (p.seals[i].label === data.seal || p.seals[i].id === data.seal) p.seals[i].revealed = true;
          }
        }
        if (Array.isArray(data.seals)) {
          for (let k = 0; k < data.seals.length; k++) {
            const item = data.seals[k];
            for (let i = 0; i < p.seals.length; i++) {
              if (p.seals[i].label === item || p.seals[i].id === item || p.seals[i].index === item) {
                p.seals[i].revealed = true;
              }
            }
          }
        }
        if (typeof data.x === 'number' && typeof data.y === 'number') {
          p.cursor.x = Math.max(0, Math.min(1, data.x));
          p.cursor.y = Math.max(0, Math.min(1, data.y));
          for (let i = 0; i < p.seals.length; i++) {
            const d = Math.hypot(p.cursor.x - p.seals[i].x, p.cursor.y - p.seals[i].y);
            if (d <= 0.14) p.seals[i].revealed = true;
          }
        }

        let allRevealed = true;
        for (let i = 0; i < p.seals.length; i++) {
          if (!p.seals[i].revealed) { allRevealed = false; break; }
        }

        if (allRevealed && !p.solved) {
          p.solved = true;
          if (isPractice) {
            if (services.audio && typeof services.audio.playChopinChord === 'function') {
              services.audio.playChopinChord(false, CAST_META.librarian.pos);
            }
            emitEffect({ type: 'practice_solved', puzzleId: 'parchment_reader', toast: '烛火密信重温演练完成' });
            return {
              ok: true, solved: true, justSolved: true, practiceMode: true, puzzleId: pId,
              feedback: '重温演练完成 · 线索与信物已完整保留',
              actIndex: st.actIndex, actId: st.actId, completed: st.completed, puzzle: serializePuzzle(p)
            };
          }
          const clue1 = unlockClue('clue_hidden_ink');
          advanceToAct(6);
          st.activePuzzleId = null;
          const fb = buildStructuredFeedback({
            clue: clue1 || CLUE_DEFS.clue_hidden_ink,
            actChanged: true,
            fromNpcId: 'librarian',
            chime: 'chapter',
            headline: '夜的第六章开启 · 迷雾渡船与残酷乐章',
            emit: false
          });
          emitEffect({
            type: 'puzzle_solved',
            puzzleId: 'parchment_reader',
            feedback: fb,
            chapterCard: fb.worldReaction.chapterCard,
            toast: '烛火显影全篇修道院残谱 · 诺克维亚运河寒霭漫起，前往东岸肖邦露天琴亭！'
          });
          return {
            ok: true, solved: true, puzzleId: pId,
            feedback: p.fullVerse,
            feedbackPayload: fb,
            cluesUnlocked: [clue1].filter(Boolean),
            weatherState: 'venetian_fog',
            actIndex: st.actIndex, actId: st.actId, completed: st.completed, puzzle: serializePuzzle(p)
          };
        }

        return {
          ok: true, solved: p.solved, practiceMode: isPractice, puzzleId: pId,
          feedback: '烛火映出了部分隐形银墨，继续寻找其余火漆印记。',
          actIndex: st.actIndex, actId: st.actId, completed: st.completed, puzzle: serializePuzzle(p)
        };
      }

      // 3. Conservatory White-Rose Astrolabe (Chapter 3)
      if (pId === 'rose_mechanism') {
        let wrongStep = false;
        let didReset = false;
        if (Array.isArray(data.sequence)) {
          p.enteredSequence = [];
          for (let i = 0; i < data.sequence.length; i++) {
            const vId = VALVE_ID_MAP[data.sequence[i]];
            if (vId && p.enteredSequence.indexOf(vId) === -1) p.enteredSequence.push(vId);
          }
          if (p.enteredSequence.length === VALVE_SEQUENCE_TARGET.length) {
            for (let i = 0; i < VALVE_SEQUENCE_TARGET.length; i++) {
              if (p.enteredSequence[i] !== VALVE_SEQUENCE_TARGET[i]) { wrongStep = true; break; }
            }
          } else {
            wrongStep = true;
          }
          if (wrongStep) p.enteredSequence = [];
        } else if (data.valve !== undefined) {
          const vId = VALVE_ID_MAP[data.valve];
          if (!vId) {
            return { ok: false, error: 'Unknown valve: ' + data.valve, puzzle: serializePuzzle(p) };
          }
          const expectedNext = VALVE_SEQUENCE_TARGET[p.enteredSequence.length];
          if (vId === expectedNext) {
            p.enteredSequence.push(vId);
          } else {
            wrongStep = true;
            p.enteredSequence = (vId === VALVE_SEQUENCE_TARGET[0]) ? [vId] : [];
          }
        } else if (data.reset) {
          p.enteredSequence = [];
          if (isPractice) p.solved = false;
          didReset = true;
        }

        let complete = p.enteredSequence.length === VALVE_SEQUENCE_TARGET.length;
        if (complete) {
          for (let i = 0; i < VALVE_SEQUENCE_TARGET.length; i++) {
            if (p.enteredSequence[i] !== VALVE_SEQUENCE_TARGET[i]) { complete = false; break; }
          }
        }

        if (complete && !p.solved) {
          p.solved = true;
          if (isPractice) {
            if (services.audio && typeof services.audio.playChopinChord === 'function') {
              services.audio.playChopinChord(false, getConservatoryFountainPos());
            }
            emitEffect({ type: 'practice_solved', puzzleId: 'rose_mechanism', toast: '星盘玫瑰重温演练完成' });
            return {
              ok: true, solved: true, justSolved: true, practiceMode: true, puzzleId: pId,
              feedback: '重温演练完成 · 线索与信物已完整保留',
              actIndex: st.actIndex, actId: st.actId, completed: st.completed, puzzle: serializePuzzle(p)
            };
          }
          if (!st.clueIds.has('clue_rose_key')) unlockClue('clue_rose_key');
          const clue = unlockClue('clue_white_rose');
          advanceToAct(5);
          st.activePuzzleId = null;
          const fb = buildStructuredFeedback({
            clue: clue || CLUE_DEFS.clue_white_rose,
            actChanged: true,
            unlockDoorId: 'door_old_abbey',
            chime: 'chapter',
            headline: '夜的第五章开启 · 荒废修道院与烛火密卷',
            emit: false
          });
          emitEffect({
            type: 'puzzle_solved',
            puzzleId: 'rose_mechanism',
            feedback: fb,
            chapterCard: fb.worldReaction.chapterCard,
            toast: '黑玻璃喷泉水幕分开 · 取得永不凋零的白玫瑰，前往荒废修道院与疗养院寻回残谱！'
          });
          return {
            ok: true, solved: true, puzzleId: pId,
            feedback: '四重铜阀依序合拢，黑曜石水盆中央托起纯白玫瑰，花萼暗格指向西北荒废古修道院与发条疗养院！',
            feedbackPayload: fb,
            clueUnlocked: clue, weatherState: 'thunder_tempest',
            actIndex: st.actIndex, actId: st.actId, completed: st.completed, puzzle: serializePuzzle(p)
          };
        }

        return {
          ok: true, solved: p.solved, practiceMode: isPractice, wrongStep: wrongStep, puzzleId: pId,
          feedback: didReset
            ? '星盘铜阀已重置，请重新按「秋风 → 寒霜 → 残雪 → 白玫瑰」依次开启。'
            : (wrongStep
              ? '水压逆流，铜阀弹回原位——请按「秋风 → 寒霜 → 残雪 → 白玫瑰」的顺序启动。'
              : '阀门发出低沉水鸣 (' + p.enteredSequence.length + ' / 4)，请继续开启下一枚。'),
          actIndex: st.actIndex, actId: st.actId, completed: st.completed, puzzle: serializePuzzle(p)
        };
      }

      // 4. Chopin Open-Air Grand Piano Motif (Chapter 4)
      if (pId === 'piano_motif') {
        if (data.reset) {
          p.enteredNotes = [];
          if (isPractice) p.solved = false;
          return {
            ok: true, solved: p.solved, practiceMode: isPractice, puzzleId: pId,
            feedback: '琴键记录已重置，请重新奏出六个夜曲主题音符。',
            actIndex: st.actIndex, actId: st.actId, completed: st.completed, puzzle: serializePuzzle(p)
          };
        }
        if (typeof data.guideEnabled === 'boolean') {
          p.guideEnabled = data.guideEnabled;
        }

        const incoming = [];
        if (Array.isArray(data.notes)) {
          for (let i = 0; i < data.notes.length; i++) {
            const norm = normalizeNoteName(data.notes[i]);
            if (norm) incoming.push(norm);
          }
        } else if (typeof data.note === 'string') {
          const norm = normalizeNoteName(data.note);
          if (norm) incoming.push(norm);
        }

        for (let i = 0; i < incoming.length; i++) {
          const n = incoming[i];
          p.enteredNotes.push(n);
          if (p.enteredNotes.length > 24) p.enteredNotes.shift();
          if (incoming.length === 1 && services.audio && typeof services.audio.playPianoNote === 'function') {
            const freq = NOTE_FREQ_MAP[n];
            if (freq) services.audio.playPianoNote(freq, 0.85, 1.8);
          }
        }

        let matched = false;
        if (p.enteredNotes.length >= PIANO_TARGET_NOTES.length) {
          const off = p.enteredNotes.length - PIANO_TARGET_NOTES.length;
          matched = true;
          for (let i = 0; i < PIANO_TARGET_NOTES.length; i++) {
            if (p.enteredNotes[off + i] !== PIANO_TARGET_NOTES[i]) {
              matched = false;
              break;
            }
          }
        }

        if (isPractice) {
          if (matched && !p.solved) {
            p.solved = true;
            if (services.audio && typeof services.audio.playChopinChord === 'function') {
              services.audio.playChopinChord(true, getChopinPianoPos());
            }
            emitEffect({
              type: 'practice_solved', puzzleId: 'piano_motif', chordBloom: true, pianoSolo: true,
              toast: '《十一月夜曲》重温演练完成 · 线索与信物已完整保留'
            });
            return {
              ok: true, solved: true, justSolved: true, practiceMode: true, puzzleId: pId,
              feedback: '重温演练完成 · 线索与信物已完整保留',
              chordBloom: true, actIndex: st.actIndex, actId: st.actId, completed: st.completed, puzzle: serializePuzzle(p)
            };
          }
          return {
            ok: true, solved: p.solved, justSolved: false, practiceMode: true, puzzleId: pId,
            feedback: p.solved ? '重温演练完成 · 可点击「重弹」再次体验。' : '重温演练中：继续奏完降E小调六音夜曲主题。',
            actIndex: st.actIndex, actId: st.actId, completed: st.completed, puzzle: serializePuzzle(p)
          };
        }

        const allowSolve = !!(st.pianoConcert && (st.pianoConcert.allowSolveAct6 || st.pianoConcert.allowSolveAct4 || st.pianoConcert.allowSolveAct5)) && !p.solved && st.actIndex === 6 && !st.completed;
        if (matched && allowSolve) {
          p.solved = true;
          const clue = unlockClue('clue_complete_score');
          advanceToAct(7);
          st.activePuzzleId = null;
          const fb = buildStructuredFeedback({
            clue: clue || CLUE_DEFS.clue_complete_score,
            actChanged: true,
            chime: 'chapter',
            headline: '夜的第七章开启 · 幽冥山顶与终场夜曲',
            emit: false
          });
          if (services.audio && typeof services.audio.playChopinChord === 'function') {
            services.audio.playChopinChord(true, getChopinPianoPos());
          }
          emitEffect({
            type: 'puzzle_solved',
            puzzleId: 'piano_motif',
            chordBloom: true,
            pianoSolo: true,
            feedback: fb,
            chapterCard: fb.worldReaction.chapterCard,
            toast: '奏响《十一月夜曲》主题 · 完整乐谱指向东北朝圣山道尽头的极乐山顶墓园！'
          });
          return {
            ok: true, solved: true, justSolved: true, puzzleId: pId,
            feedback: '最后一个 B♭4 音符落下时，完整的《十一月夜曲》手稿指向东北朝圣山道尽头的极乐山顶墓园。',
            feedbackPayload: fb,
            clueUnlocked: clue, chordBloom: true,
            actIndex: st.actIndex, actId: st.actId, completed: st.completed, puzzle: serializePuzzle(p)
          };
        }

        return {
          ok: true, solved: p.solved, justSolved: false, puzzleId: pId,
          feedback: (st.completed || p.solved)
            ? '夜曲余韵在月光水面上缓缓回荡。'
            : (!allowSolve
              ? '自由琴音在雨夜中回荡（完成夜的第五章烛火密卷后，露天钢琴将共鸣夜的第六章主线）。'
              : '琴音在薄雾中回响，继续奏完降E小调六音主题。'),
          actIndex: st.actIndex, actId: st.actId, completed: st.completed, puzzle: serializePuzzle(p)
        };
      }

      return { ok: false, error: 'Unhandled puzzle: ' + pId };
    }

    function playPianoKey(noteName) {
      const norm = normalizeNoteName(noteName);
      if (!norm) return { ok: false, error: 'Invalid note: ' + noteName };
      const freq = NOTE_FREQ_MAP[norm];
      if (services.audio && typeof services.audio.playPianoNote === 'function' && freq) {
        services.audio.playPianoNote(freq, 0.85, 1.8);
      }
      if (st.activePuzzleId === 'piano_motif') {
        return submitPuzzleInput('piano_motif', { note: norm });
      }
      return { ok: true, note: norm, freq: freq };
    }

    function canonicalNpcRole(npcId) {
      if (npcId === 'gate_captain') return 'gate_captain';
      if (npcId === 'mask_artisan') return 'mask_artisan';
      if (npcId === 'cathedral_priest' || npcId === 'sacristan') return 'sacristan';
      if (npcId === 'watchmaker') return 'watchmaker';
      if (npcId === 'librarian' || npcId === 'archivist' || npcId === 'bookseller') return 'archivist';
      if (npcId === 'florist' || npcId === 'pianist') return 'florist';
      if (npcId === 'gondolier') return 'gondolier';
      if (npcId === 'cemetery_keeper' || npcId === 'keeper') return 'keeper';
      return npcId;
    }

    function completeAct1CurfewCheckpoint(sourceTag) {
      st.flags.act1TalkedGateCaptain = true;
      const clue = unlockClue('clue_curfew_ledger');
      let actChanged = false;
      if (!st.completed && st.actIndex === 1) {
        advanceToAct(2);
        actChanged = true;
      }
      const fb = buildStructuredFeedback({
        clue: clue || CLUE_DEFS.clue_curfew_ledger,
        actChanged: actChanged,
        fromNpcId: 'gate_captain',
        unlockDoorId: 'door_city_gate_guardhouse',
        chime: actChanged ? 'chapter' : 'clue',
        headline: actChanged ? '夜的第二章开启 · 停摆钟楼与镀金怀表' : '已核验北境城门入城登记簿',
        emit: false
      });
      if (actChanged) {
        emitEffect({
          type: 'checkpoint_cleared',
          source: sourceTag || 'guardhouse_ledger',
          clueUnlocked: clue,
          feedback: fb,
          chapterCard: fb.worldReaction.chapterCard,
          toast: '核验北境城门入城登记簿 · 获准漫步金色黄昏中的诺克维亚雾城！'
        });
      }
      return { clue: clue, feedback: fb, actChanged: actChanged };
    }

    function completeAct3MaskDeduction(sourceTag) {
      st.flags.act3TalkedMaskArtisan = true;
      const clue = unlockClue('clue_raven_mask_mold');
      let actChanged = false;
      if (!st.completed && st.actIndex === 3) {
        advanceToAct(4);
        actChanged = true;
      }
      const fb = buildStructuredFeedback({
        clue: clue || CLUE_DEFS.clue_raven_mask_mold,
        actChanged: actChanged,
        fromNpcId: 'mask_artisan',
        unlockDoorId: 'door_conservatory',
        chime: actChanged ? 'chapter' : 'clue',
        headline: actChanged ? '夜的第四章开启 · 黑玻璃花房与四季星盘' : '已拼合白喙乌鸦石膏母模',
        emit: false
      });
      if (actChanged) {
        emitEffect({
          type: 'mask_deduction_solved',
          source: sourceTag || 'mask_mold_clue',
          clueUnlocked: clue,
          feedback: fb,
          chapterCard: fb.worldReaction.chapterCard,
          toast: '拼合碎裂白喙乌鸦母模 · 揭开十一月七日纯黑玻璃花房秘约！'
        });
      }
      return { clue: clue, feedback: fb, actChanged: actChanged };
    }

    // ========================================================================
    // Round 13 In-World NPC Proximity Barks (4.2m .. 13.5m, Zero Acts 1-2 Spoilers!)
    // ========================================================================
    const PRIMARY_CAST_LIST = [
      'gate_captain', 'cathedral_priest', 'watchmaker', 'mask_artisan',
      'librarian', 'florist', 'gondolier', 'cemetery_keeper', 'conductor', 'lighthouse_keeper'
    ];

    function parseActNum(actIdOrNum) {
      if (typeof actIdOrNum === 'number' && Number.isFinite(actIdOrNum)) return actIdOrNum;
      if (typeof actIdOrNum === 'string') {
        if (actIdOrNum === 'free_roam_epilogue') return 8;
        const m = actIdOrNum.match(/(\d+)/);
        if (m) return Number(m[1]);
      }
      return st.completed ? 8 : st.actIndex;
    }

    function selectBarkForNpc(npcId, actNum, isTalked) {
      const roleKey = canonicalNpcRole(npcId);
      const isEpilogue = (actNum > TOTAL_CHAPTERS || st.completed);

      if (roleKey === 'gate_captain') {
        if (isEpilogue) {
          return { text: '“先生！北境城门外的乌云全散了，月光落满铁闸——今夜的诺克维亚任你自由漫步。”', voiceKey: null, gesture: 'beckon' };
        }
        if (actNum === 1) {
          return isTalked
            ? { text: '“西侧值班室桌上摊开着《入城登记簿》，核验一眼就能顺北门长街进城了！”', voiceKey: 'lorenzo_act1_pass', gesture: 'point' }
            : { text: '“站住！例行黄昏入城登记——远道而来的先生，请到城门拱廊下出示你的通行手令。”', voiceKey: 'lorenzo_bark_dusk', gesture: 'beckon' };
        }
        if (actNum === 2) {
          return { text: '“趁着黄昏天色尚暖，顺北门长街一直往南走，便是圣诺克大教堂与钟楼工坊！”', voiceKey: null, gesture: 'point' };
        }
        return { text: '“暴雨突降、全城宵禁！水巷里出现了持红灯的乌鸦面具凶影，切记按 [X] 罩暗提灯！”', voiceKey: 'lorenzo_bark_storm', gesture: 'warn' };
      }

      if (roleKey === 'sacristan') {
        if (isEpilogue) {
          return { text: '“听啊，雨声与执念都已随圣钟散去，玫瑰花窗外只剩澄澈的月光。”', voiceKey: null, gesture: 'solemn' };
        }
        if (actNum <= 2) {
          return isTalked
            ? { text: '“带着那页十一月残谱去主广场西北角的钟楼底层吧，老钟表匠马可正等着你。”', voiceKey: 'priest_act2_lore', gesture: 'point' }
            : { text: '“嘘……年轻的琴师，请到祭坛烛光下来。你听见月影钟楼停摆后的寂静了吗？”', voiceKey: 'priest_bark_dusk', gesture: 'beckon' };
        }
        return { text: '“教堂圣殿之内灯火安宁，外头雨夜凶险——若迷失方向，记得按 [Q] 倾听指引。”', voiceKey: null, gesture: 'solemn' };
      }

      if (roleKey === 'watchmaker') {
        if (isEpilogue) {
          return { text: '“停摆七年的钟摆重新走动了——多亏了你奏响的那首《十一月夜曲》！”', voiceKey: null, gesture: 'talk' };
        }
        if (actNum <= 2) {
          return { text: '“进来吧，年轻人！我正对着这只停在十一点零七分二十一秒的镀金怀表发愁呢。”', voiceKey: 'marco_bark_dusk', gesture: 'beckon' };
        }
        return { text: '“表盖暗铭指向西侧水巷的假面雕刻工坊——外头拉响了宵禁，穿巷时千万留神红灯！”', voiceKey: null, gesture: 'point' };
      }

      if (roleKey === 'mask_artisan') {
        if (isEpilogue) {
          return { text: '“工坊墙上的假面在月色里安安静静的，再也没有白喙乌鸦的噩梦了。”', voiceKey: null, gesture: 'talk' };
        }
        if (actNum < 3) {
          return { text: '“黄昏光线正好，雕台上的白瓷假面石膏还没干透……先去大教堂和钟楼逛逛吧。”', voiceKey: null, gesture: 'talk' };
        }
        if (actNum === 3) {
          return { text: '“快进来把门掩上！外头雨夜有红灯巡游……你手里拿的，难道是那只停摆的怀表？”', voiceKey: 'sofia_bark_storm', gesture: 'warn' };
        }
        return { text: '“母模夹层里的夜巡密档指向主广场东侧古籍阁与北城纯黑玻璃花房，快去！”', voiceKey: 'sofia_act3_mold', gesture: 'point' };
      }

      if (roleKey === 'archivist') {
        if (isEpilogue) {
          return { text: '“羊皮卷上的隐形银墨终于化作了今夜月光下的琴声。”', voiceKey: null, gesture: 'talk' };
        }
        if (actNum < 3) {
          return { text: '“黄昏时分的古籍阁最是清静，等查清大教堂与钟楼的旧物，随时来翻阅馆藏。”', voiceKey: null, gesture: 'talk' };
        }
        if (actNum === 5) {
          return { text: '“把无字羊皮残卷凑到烛台火光下——唯有温热烛焰能唤醒三枚隐形火漆印！”', voiceKey: 'clara_act5_open', gesture: 'beckon' };
        }
        return { text: '“这边！古籍阁门内安全——快把索菲娅的密档拿来，与我馆藏的修道院残卷比对！”', voiceKey: 'clara_bark', gesture: 'beckon' };
      }

      if (roleKey === 'florist') {
        if (isEpilogue) {
          return { text: '“花篮里的白玫瑰沾着雨后月光，像刚从肖邦的琴声里醒来一样。”', voiceKey: null, gesture: 'talk' };
        }
        if (actNum < 3) {
          return { text: '“十一月黄昏的微风带着水汽，店里的白玫瑰刚剪下花刺，欢迎随时驻足。”', voiceKey: null, gesture: 'beckon' };
        }
        return { text: '“先生，请进白玫瑰花坊避雨……你也是为了北城纯黑玻璃花房的星盘而来的吗？”', voiceKey: 'violetta_bark', gesture: 'beckon' };
      }

      if (roleKey === 'gondolier') {
        if (isEpilogue) {
          return { text: '“雨霁月明，黯潮运河像一面银镜——随时上船，我载你夜游诺克维亚！”', voiceKey: null, gesture: 'beckon' };
        }
        if (actNum < 3) {
          return { text: '“金色暮光洒在黯潮运河水面上，先生若想乘黑木窄舟赏景，随时招呼一声！”', voiceKey: null, gesture: 'beckon' };
        }
        return { text: '“浓雾锁住黯潮运河了！先生，快搭我的黑木窄舟横渡黑河，东岸肖邦琴亭就在雾霭对岸！”', voiceKey: 'enzo_bark_fog', gesture: 'point' };
      }

      if (roleKey === 'keeper') {
        if (isEpilogue) {
          return { text: '“银白月华落满天使石碑，愿这枚白玫瑰怀表伴你走过每一个宁静的夜晚。”', voiceKey: null, gesture: 'solemn' };
        }
        if (actNum < 7) {
          return { text: '“山顶天使纪念碑仍在等待纯黑温室的白玫瑰与完整的《十一月夜曲》终章手稿……”', voiceKey: null, gesture: 'solemn' };
        }
        return { text: '“你终于带着白玫瑰与完整夜曲登上极乐山顶了……快到大理石天使碑前完成终章献礼吧。”', voiceKey: 'silvia_bark_finale', gesture: 'beckon' };
      }

      return actNum < 3
        ? { text: '“暮色里的诺克维亚格外安详，沿着石桥漫步便能望见月影钟楼的尖顶。”', voiceKey: null, gesture: 'talk' }
        : { text: '“雨夜宵禁切莫在明处久留——屋檐之内皆可避险，按 [Q] 可辨明去路！”', voiceKey: null, gesture: 'warn' };
    }

    function hasTalkedInSet(npcId, actNum, talkedSet) {
      if (talkedSet) {
        if (typeof talkedSet.has === 'function' && talkedSet.has(npcId)) return true;
        if (Array.isArray(talkedSet) && talkedSet.indexOf(npcId) !== -1) return true;
        if (typeof talkedSet === 'object' && talkedSet[npcId]) return true;
      }
      const byAct = st.flags.talkedByAct[actNum];
      return !!(byAct && byAct[npcId]);
    }

    function getProximityBark(px, py, pz, actId, talkedSet, optsBark) {
      if (!Number.isFinite(px) || !Number.isFinite(pz)) return null;
      if (st.dialogue || st.activePuzzleId || st.cutsceneActive) return null;
      const oB = optsBark || {};
      const minD = typeof oB.minDist === 'number' ? oB.minDist : 4.0;
      const maxD = typeof oB.maxDist === 'number' ? oB.maxDist : 13.5;
      const cooldownSec = typeof oB.cooldownSec === 'number' ? oB.cooldownSec : 16.0;
      const actNum = parseActNum(actId !== undefined && actId !== null ? actId : st.actIndex);
      const unreadIds = computeUnreadNpcIds();

      // If current bark is still fresh & player remains within 14.5m of that NPC, keep returning it smoothly
      if (!oB.force && st.activeBark && st._simClock < st._barkExpiryTime) {
        const curP = getLiveNpcPos(st.activeBark.npcId);
        const curD = Math.hypot(px - curP[0], pz - curP[2]);
        if (curD <= maxD + 1.2 && Math.abs((Number.isFinite(py) ? py : curP[1]) - curP[1]) <= 3.2) {
          st.activeBark.distance = curD;
          return Object.assign({}, st.activeBark);
        }
      }

      const liveList = (services.npcs && typeof services.npcs.getNPCs === 'function') ? services.npcs.getNPCs() : null;
      let bestId = null;
      let bestScore = Infinity;
      let bestDist = Infinity;
      let bestPos = null;
      let bestHeadAnchorY = 2.0;

      for (let i = 0; i < PRIMARY_CAST_LIST.length; i++) {
        const id = PRIMARY_CAST_LIST[i];
        const meta = CAST_META[id];
        if (!meta) continue;
        let nx = meta.pos[0], ny = meta.pos[1], nz = meta.pos[2], hAnchor = ny + 2.02;
        if (liveList) {
          for (let k = 0; k < liveList.length; k++) {
            if (liveList[k].id === id) {
              nx = liveList[k].x; ny = liveList[k].y; nz = liveList[k].z;
              hAnchor = liveList[k].headAnchorY || (ny + 2.02);
              break;
            }
          }
        }
        const yRef = Number.isFinite(py) ? py : ny;
        if (Math.abs(yRef - ny) > 3.0) continue;
        const d = Math.hypot(px - nx, pz - nz);
        if (d < minD || d > maxD) continue;

        const lastTime = st._barkCooldownByNpc[id];
        if (!oB.force && lastTime !== undefined && (st._simClock - lastTime) < cooldownSec) continue;

        const isUnread = unreadIds.indexOf(id) !== -1;
        // Prioritize unread current-act Story NPCs strongly over background NPCs
        const score = d - (isUnread ? 6.0 : 0.0);
        if (score < bestScore) {
          bestScore = score;
          bestDist = d;
          bestId = id;
          bestPos = [nx, ny, nz];
          bestHeadAnchorY = hAnchor;
        }
      }

      if (!bestId) return null;
      const meta = CAST_META[bestId];
      const talked = hasTalkedInSet(bestId, actNum, talkedSet);
      const spec = selectBarkForNpc(bestId, actNum, talked);
      if (!spec || !spec.text) return null;

      const isUnread = unreadIds.indexOf(bestId) !== -1;
      const barkObj = {
        npcId: bestId,
        speaker: meta.name,
        role: meta.role,
        locationLabel: meta.locationLabel,
        text: spec.text,
        voiceKey: spec.voiceKey || null,
        gesture: spec.gesture || 'beckon',
        actIndex: actNum > TOTAL_CHAPTERS ? TOTAL_CHAPTERS : actNum,
        distance: bestDist,
        x: bestPos[0],
        y: bestPos[1],
        z: bestPos[2],
        headAnchorY: bestHeadAnchorY,
        hasUnreadQuestDialogue: isUnread,
        prompt: isUnread ? ('✦ [E] 与' + meta.name + '交谈') : ('[E] 与' + meta.name + '交谈'),
        durationSec: 4.8
      };

      st._barkCooldownByNpc[bestId] = st._simClock;
      st.activeBark = barkObj;
      st._barkExpiryTime = st._simClock + barkObj.durationSec;
      N._activeProximityBark = barkObj;

      if (services.npcs && typeof services.npcs.setNpcGesture === 'function') {
        services.npcs.setNpcGesture(bestId, barkObj.gesture, { duration: 4.0, facePlayer: true });
      }
      emitEffect({ type: 'proximity_bark', bark: barkObj });
      return Object.assign({}, barkObj);
    }

    N._questProximityBarkFn = getProximityBark;

    // ========================================================================
    // Round 13 Multi-Beat Interactive Choice Dialogue Scenes (Acts 1..7 + Epilogue)
    // ========================================================================
    function decorateChoices(rawChoices) {
      const list = Array.isArray(rawChoices) ? rawChoices : [];
      return list.map((ch, idx) => ({
        label: ch.label,
        tone: ch.tone || (idx === 0 ? 'confirm' : 'investigate'),
        shortcutKey: String(idx + 1),
        nextBeatId: ch.nextBeatId || null,
        unlockBonusClue: ch.unlockBonusClue || null,
        action: ch.action || (ch.nextBeatId ? 'goto_beat' : 'close')
      }));
    }

    function makeBeat(meta, b) {
      return {
        id: b.id,
        speaker: b.speaker || meta.name,
        role: b.role || meta.role,
        mood: b.mood || 'intrigue',
        text: b.text,
        voiceKey: b.voiceKey || null,
        cameraShot: b.cameraShot || 'medium',
        gesture: b.gesture || 'talk',
        choices: decorateChoices(b.choices)
      };
    }

    function markNpcTalkedThisAct(npcId) {
      if (!st.flags.talkedByAct[st.actIndex]) {
        st.flags.talkedByAct[st.actIndex] = Object.create(null);
      }
      st.flags.talkedByAct[st.actIndex][npcId] = true;
    }

    function buildNpcDialogueScene(npcId) {
      const meta = CAST_META[npcId];
      if (!meta) return null;
      st.flags.metNpcs.add(npcId);
      markNpcTalkedThisAct(npcId);
      const roleKey = canonicalNpcRole(npcId);

      // 0A. North City Gate Captain Lorenzo (Act 1 Golden Dusk Arrival -> Act 3+ Storm Warning)
      if (roleKey === 'gate_captain') {
        if (st.completed) {
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            beats: [
              makeBeat(meta, {
                id: 'lorenzo_epilogue_1',
                mood: 'serene_moon',
                voiceKey: null,
                cameraShot: 'medium',
                gesture: 'solemn',
                text: '“北境城门外的暴雨终于停了，铁闸与石拱上落满银白月光与玫瑰花瓣。那尊潜入内城的白喙送葬人，真的随你的琴声消散了。”',
                choices: [
                  { label: '询问水城今夜是否已解除宵禁', tone: 'investigate', nextBeatId: 'lorenzo_epilogue_2' },
                  { label: '向卫队长洛伦佐致意道别', tone: 'farewell', action: 'close' }
                ]
              }),
              makeBeat(meta, {
                id: 'lorenzo_epilogue_2',
                mood: 'serene_moon',
                cameraShot: 'closeup',
                gesture: 'point',
                text: '“铁闸全部敞开了！黑木窄舟在月色里复航，露天琴亭的灯也亮着——今夜整座诺克维亚都是属于你的《夜曲》。”',
                choices: [{ label: '迈步走入月色水城', tone: 'confirm', action: 'close' }]
              })
            ]
          };
        }
        if (st.actIndex === 1) {
          st.flags.act1TalkedGateCaptain = true;
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            beats: [
              makeBeat(meta, {
                id: 'lorenzo_a1_open',
                mood: 'warm_dusk',
                voiceKey: 'lorenzo_act1_open',
                cameraShot: 'medium',
                gesture: 'beckon',
                text: '“日安，远道而来的先生！一八八八年十一月七日黄昏，北境城门一切安宁——看你一身黑衣与行囊里的琴谱，莫非就是圣诺克大教堂巴尔达萨雷神父特意报备过的那位青年琴师？”',
                choices: [
                  { label: '出示大教堂受邀手令，请洛伦佐当场签发入城通行', tone: 'confirm', nextBeatId: 'lorenzo_a1_pass' },
                  { label: '追问为何入城前听不见月影钟楼的黄昏报时声', tone: 'investigate', nextBeatId: 'lorenzo_a1_bells', unlockBonusClue: 'clue_harbor_manifest' },
                  { label: '询问今日黄昏可曾有其他异乡车马入城', tone: 'observe', nextBeatId: 'lorenzo_a1_carriage', unlockBonusClue: 'clue_harbor_manifest' }
                ]
              }),
              makeBeat(meta, {
                id: 'lorenzo_a1_bells',
                mood: 'intrigue',
                cameraShot: 'closeup',
                gesture: 'talk',
                text: '“你的耳朵真尖！半个时辰前夕阳刚沉到寒湾海平线上，主广场西北角那座走了百年的月影大钟忽然哑了，老钟表匠马可急得直派学徒往城门递话。神父交代过，你一进城便先去大教堂找他。”',
                choices: [
                  { label: '出示琴师手令，当场核验《入城登记簿》进城', tone: 'confirm', nextBeatId: 'lorenzo_a1_pass' },
                  { label: '我亲自去西侧城门值班室检视那本《入城登记簿》', tone: 'observe', action: 'hint_guardhouse' }
                ]
              }),
              makeBeat(meta, {
                id: 'lorenzo_a1_carriage',
                mood: 'intrigue',
                cameraShot: 'over_shoulder',
                gesture: 'point',
                text: '“日落前确实有一辆蒙着黑天鹅绒的马车赶在换岗前入了城，车夫一句话也不肯多说，只载着几口白石膏木箱拐进了内城水巷工坊区……来，先看一眼你的手令吧。”',
                choices: [
                  { label: '递上大教堂手令，完成入城登记', tone: 'confirm', nextBeatId: 'lorenzo_a1_pass' },
                  { label: '我亲自步入西侧值班室翻阅登记台账', tone: 'observe', action: 'hint_guardhouse' }
                ]
              }),
              makeBeat(meta, {
                id: 'lorenzo_a1_pass',
                mood: 'warm_dusk',
                voiceKey: 'lorenzo_act1_pass',
                cameraShot: 'closeup',
                gesture: 'point',
                text: '“火漆印鉴分毫不差！我已在值班台账末行签下放行朱批——顺着北门长街往南穿过石桥，主广场北端便是圣诺克大教堂。若不识水城街巷，随时按 [Q] 唤出寻路指引。”',
                choices: [
                  { label: '收好签批手令，踏入金色黄昏中的诺克维亚（开启夜的第二章）', tone: 'confirm', action: 'complete_act1_checkpoint' },
                  { label: '先亲自去西侧城门值班室看一眼台账原件', tone: 'observe', action: 'close' }
                ]
              })
            ]
          };
        }
        if (st.actIndex === 2) {
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            beats: [
              makeBeat(meta, {
                id: 'lorenzo_a2_open',
                mood: 'warm_dusk',
                voiceKey: 'lorenzo_act1_pass',
                cameraShot: 'medium',
                gesture: 'point',
                text: '“入城通行已经替你签妥了。趁着暮色温和、街灯初亮，顺北门长街一直往南便是圣诺克大教堂与钟楼底层工坊，巴尔达萨雷神父正等着你呢。”',
                choices: [
                  { label: '请洛伦佐再指点一次大教堂与钟楼方位', tone: 'investigate', action: 'hint_current_act' },
                  { label: '点头致谢，沿北门长街南下', tone: 'confirm', action: 'close' }
                ]
              })
            ]
          };
        }
        return {
          title: meta.locationLabel,
          opensPuzzle: null,
          beats: [
            makeBeat(meta, {
              id: 'lorenzo_a3_storm',
              mood: 'omen',
              voiceKey: 'lorenzo_bark_storm',
              cameraShot: 'closeup',
              gesture: 'warn',
              text: '“十一点零七分的闷雷一响，整座寒湾的暴雨全砸下来了！市政厅已紧急拉响宵禁——哨兵看见水巷深处有提猩红风灯的白喙怪人巡游，你穿巷时切记按 [X] 罩暗提灯！”',
              choices: [
                { label: '询问眼下调查该往何处推进', tone: 'investigate', action: 'hint_current_act' },
                { label: '记下忠告，隐入雨夜街巷', tone: 'confirm', action: 'close' }
              ]
            })
          ]
        };
      }

      // 1. Cathedral Priest Baldassare (Act 2 Torn Nocturne Score)
      if (roleKey === 'sacristan') {
        if (st.completed) {
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            beats: [
              makeBeat(meta, {
                id: 'priest_epilogue_1',
                mood: 'serene_moon',
                cameraShot: 'medium',
                gesture: 'solemn',
                text: '“听啊，雨声与凶影都已随圣钟散尽，大教堂彩绘玫瑰窗透进澄澈的银色月光。你终于替那位逝去的姑娘补完了停在十一月的《夜曲》。”',
                choices: [
                  { label: '重温《十一月夜曲》残稿背后的往事', tone: 'investigate', nextBeatId: 'priest_epilogue_2' },
                  { label: '合十告辞，继续月夜漫游', tone: 'farewell', action: 'close' }
                ]
              }),
              makeBeat(meta, {
                id: 'priest_epilogue_2',
                mood: 'melancholy',
                cameraShot: 'closeup',
                gesture: 'talk',
                text: '“七年前他穿着黑色大衣站在柱廊下，说白玫瑰只在十一月的夜里开过一次。如今白玫瑰在山顶重放，他的灵魂也终于安息了。”',
                choices: [{ label: '静静颔首告别', tone: 'confirm', action: 'close' }]
              })
            ]
          };
        }
        if (st.actIndex === 1) {
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            beats: [
              makeBeat(meta, {
                id: 'priest_a1_early',
                mood: 'reverent',
                cameraShot: 'medium',
                gesture: 'solemn',
                text: '“愿暮光庇佑你，年轻的琴师。请先回北境城门向卫队长洛伦佐办妥黄昏入城核验，再来祭坛取这页封存了七年的《夜曲》残稿吧。”',
                choices: [{ label: '先返回北境城门完成入城登记', tone: 'confirm', action: 'close' }]
              })
            ]
          };
        }
        if (st.actIndex === 2) {
          st.flags.act1TalkedSacristan = true;
          const clue = unlockClue('clue_torn_score');
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            clueUnlocked: clue,
            beats: [
              makeBeat(meta, {
                id: 'priest_a2_open',
                mood: 'reverent',
                voiceKey: 'priest_act2_open',
                cameraShot: 'medium',
                gesture: 'solemn',
                text: '“欢迎来到圣诺克大教堂，年轻的琴师。暮色渐沉，方才钟楼大钟忽然哑默——祭坛银烛台下压着这页发黄的《十一月夜曲》残稿，页缘只留下一行字：‘十一月第七夜，指针停驻于 11:07:21’。”',
                choices: [
                  { label: '追问七年前的十一月七日夜究竟发生了什么', tone: 'investigate', nextBeatId: 'priest_a2_past', unlockBonusClue: 'clue_campanile_bell_log' },
                  { label: '询问这串时刻 11:07:21 与谁有关', tone: 'confront', nextBeatId: 'priest_a2_watchmaker' },
                  { label: '郑重收下《十一月手稿残页》，立刻前往钟楼工坊', tone: 'confirm', action: 'finish_priest_act2' }
                ]
              }),
              makeBeat(meta, {
                id: 'priest_a2_past',
                mood: 'melancholy',
                cameraShot: 'closeup',
                gesture: 'talk',
                text: '“七年前的今夜十一点零七分二十一秒，一位痴恋白玫瑰花匠的乐师在钟声里失去了挚爱，整座月影钟楼的铜摆都在那一刻震断了音簧……自那以后，半页曲谱留在了祭坛，而他的镀金怀表则交给了老钟表匠马可。”',
                choices: [
                  { label: '询问老钟表匠马可的工坊位置', tone: 'investigate', nextBeatId: 'priest_a2_watchmaker' },
                  { label: '收妥残页，动身赶往钟楼底层工坊', tone: 'confirm', action: 'finish_priest_act2' }
                ]
              }),
              makeBeat(meta, {
                id: 'priest_a2_watchmaker',
                mood: 'intrigue',
                voiceKey: 'priest_act2_lore',
                cameraShot: 'over_shoulder',
                gesture: 'point',
                text: '“步出教堂正门往主广场西北角望去，高耸的月影钟楼底层便是马可的钟表工坊。趁暮色未尽，快带这页残谱去拨开那只怀表的秘密吧！”',
                choices: [
                  { label: '收下《十一月手稿残页》，前往钟楼底层工坊', tone: 'confirm', action: 'finish_priest_act2' }
                ]
              })
            ]
          };
        }
        return {
          title: meta.locationLabel,
          opensPuzzle: null,
          beats: [
            makeBeat(meta, {
              id: 'priest_a3_sanctuary',
              mood: 'reverent',
              cameraShot: 'medium',
              gesture: 'solemn',
              text: '“大教堂的圣烛彻夜长明，门外那盏猩红风灯不敢踏入圣殿半步。水巷穿行时善用 [X] 敛去提灯火光，按 [Q] 可看清前路。”',
              choices: [
                { label: '重温残谱背后的十一月往事', tone: 'investigate', action: 'lore_sacristan' },
                { label: '向神父致谢离开', tone: 'confirm', action: 'close' }
              ]
            })
          ]
        };
      }

      // 2. Master Watchmaker Marco (Act 2 Time-Cipher 11:07:21 -> Triggers Act 3 Nightfall!)
      if (roleKey === 'watchmaker') {
        if (st.completed) {
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            beats: [
              makeBeat(meta, {
                id: 'marco_epilogue',
                mood: 'serene_moon',
                cameraShot: 'medium',
                gesture: 'talk',
                text: '“听见头顶钟楼清亮的摆声了吗？停摆七年的擒纵轮在你的琴声里重新咬合，暴风雨也彻底散尽了！”',
                choices: [{ label: '向老钟表匠马可致敬', tone: 'confirm', action: 'close' }]
              })
            ]
          };
        }
        if (st.actIndex < 2) {
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            beats: [
              makeBeat(meta, {
                id: 'marco_a1_early',
                mood: 'warm_dusk',
                cameraShot: 'medium',
                gesture: 'talk',
                text: '“工坊的煤气灯刚点上——请先在北境城门完成洛伦佐卫队长的入城登记，再来瞧瞧这只古怪的镀金怀表！”',
                choices: [{ label: '先完成北境城门入城登记', tone: 'confirm', action: 'close' }]
              })
            ]
          };
        }
        if (st.actIndex === 2) {
          st.flags.act2TalkedWatchmaker = true;
          if (!st.clueIds.has('clue_torn_score')) unlockClue('clue_torn_score');
          openActivePuzzle('time_cipher');
          return {
            title: meta.locationLabel,
            opensPuzzle: 'time_cipher',
            beats: [
              makeBeat(meta, {
                id: 'marco_a2_open',
                mood: 'intrigue',
                voiceKey: 'marco_act2_open',
                cameraShot: 'medium',
                gesture: 'beckon',
                text: '“你果然带着巴尔达萨雷神父的残稿来了！瞧工作台上这只双盖镀金怀表——三枚表针被一道暗簧死死锁住，唯有拨准当年钟楼停摆的精确时刻，内盖的秘密铭文才会弹开！”',
                choices: [
                  { label: '立刻俯身拨动三枚黄铜表针 (校准 11:07:21)', tone: 'confirm', action: 'open_puzzle' },
                  { label: '细问表壳上的划痕与送表人的来历', tone: 'investigate', nextBeatId: 'marco_a2_examine', unlockBonusClue: 'clue_campanile_bell_log' },
                  { label: '请马可再核对一次残稿上的停摆时刻', tone: 'observe', nextBeatId: 'marco_a2_cipher_hint' }
                ]
              }),
              makeBeat(meta, {
                id: 'marco_a2_examine',
                mood: 'omen',
                cameraShot: 'closeup',
                gesture: 'warn',
                text: '“怪就怪在这里——傍晚天还没黑透时，窗外石阶上忽然多了一只沾着白石膏粉的信封，里头装着这只怀表。我总觉得一旦拨开这组密码，外头的天色就要变了……你准备好了吗？”',
                choices: [
                  { label: '准备好了，亲手拨准怀表密码盘 (11:07:21)', tone: 'confirm', action: 'open_puzzle' },
                  { label: '再确认一次时、分、秒的数字', tone: 'observe', nextBeatId: 'marco_a2_cipher_hint' }
                ]
              }),
              makeBeat(meta, {
                id: 'marco_a2_cipher_hint',
                mood: 'intrigue',
                cameraShot: 'closeup',
                gesture: 'point',
                text: '“记准残谱上的三个数字：十一时、零七分、二十一秒——将时针拨至 11，分针拨至 7，秒针拨至 21，暗簧自会应声开启！”',
                choices: [
                  { label: '开启怀表密码盘 (11:07:21)', tone: 'confirm', action: 'open_puzzle' }
                ]
              })
            ]
          };
        }
        return {
          title: meta.locationLabel,
          opensPuzzle: null,
          beats: [
            makeBeat(meta, {
              id: 'marco_a3_after',
              mood: 'urgent_whisper',
              cameraShot: 'closeup',
              gesture: 'point',
              text: '“怀表内盖的暗铭写得清清楚楚：那副白喙假面出自内城水巷的假面雕刻工坊索菲娅之手！外头暴雨宵禁，千万避开水巷里的红灯！”',
              choices: [
                { label: '重温已校准的怀表表盘', tone: 'observe', action: 'open_puzzle' },
                { label: '掩门离开钟楼工坊', tone: 'confirm', action: 'close' }
              ]
            })
          ]
        };
      }

      // 0B. Venetian Mask-Artisan Sofia (Act 3 Cracked White-Beaked Raven Mold)
      if (roleKey === 'mask_artisan') {
        if (st.completed) {
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            beats: [
              makeBeat(meta, {
                id: 'sofia_epilogue',
                mood: 'serene_moon',
                cameraShot: 'medium',
                gesture: 'talk',
                text: '“工坊墙上的雕花假面都在月光下安静下来了。白喙乌鸦的噩梦已经终结，愿这首《夜曲》永远留在诺克维亚水巷。”',
                choices: [{ label: '向索菲娅微笑道别', tone: 'confirm', action: 'close' }]
              })
            ]
          };
        }
        if (st.actIndex < 3) {
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            beats: [
              makeBeat(meta, {
                id: 'sofia_dusk_early',
                mood: 'warm_dusk',
                cameraShot: 'medium',
                gesture: 'talk',
                text: '“雕台上的白石膏还没干透……趁着黄昏天色尚明，先去圣诺克大教堂与钟楼工坊拜访神父和马可先生吧。”',
                choices: [{ label: '先去大教堂与钟楼工坊调查', tone: 'confirm', action: 'close' }]
              })
            ]
          };
        }
        if (st.actIndex === 3) {
          st.flags.act3TalkedMaskArtisan = true;
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            beats: [
              makeBeat(meta, {
                id: 'sofia_a3_open',
                mood: 'urgent_whisper',
                voiceKey: 'sofia_act3_open',
                cameraShot: 'medium',
                gesture: 'warn',
                text: '“快把门闩插上！外头水巷石桥上全是那盏红灯的倒影……等等，你手里那只停在 11:07:21 的怀表？！三天前有个嗓音嘶哑的黑衣送葬人闯进工坊，逼我用裂纹白石膏与黑铁包尖铸了一副白喙乌鸦面具！”',
                choices: [
                  { label: '出示怀表内盖铭文，与雕台上的碎裂母模当场比对（推进主线）', tone: 'confirm', nextBeatId: 'sofia_a3_mold' },
                  { label: '追问那名持红灯送葬人的体貌与弱点', tone: 'investigate', nextBeatId: 'sofia_a3_profile', unlockBonusClue: 'clue_undertaker_profile' },
                  { label: '询问他为何执着于十一月七日与白玫瑰', tone: 'confront', nextBeatId: 'sofia_a3_motive' }
                ]
              }),
              makeBeat(meta, {
                id: 'sofia_a3_profile',
                mood: 'urgent_whisper',
                cameraShot: 'closeup',
                gesture: 'warn',
                text: '“他左手提着一盏血红色的风灯，斗篷下全是冷铁与枯玫瑰的气味！他看不见黑暗里的静物，却对提灯明火和急促脚步声敏锐得可怕——遇险时按 [X] 罩暗提灯，或按 [R] 激发强光刺瞎他的视线才能脱身！”',
                choices: [
                  { label: '记下保命要诀，立刻比对碎裂石膏母模夹层', tone: 'confirm', nextBeatId: 'sofia_a3_mold' }
                ]
              }),
              makeBeat(meta, {
                id: 'sofia_a3_motive',
                mood: 'melancholy',
                cameraShot: 'closeup',
                gesture: 'talk',
                text: '“他夺走面具前砸碎了雕台上的石膏母模，嘴里反复念着：‘纯黑玻璃下的白玫瑰凋谢之夜，谁也不许弹完那首夜曲’……但他没发现母模夹层里掉出了一页夜巡密档！”',
                choices: [
                  { label: '取出母模夹层里的夜巡密档进行拼合', tone: 'confirm', nextBeatId: 'sofia_a3_mold' }
                ]
              }),
              makeBeat(meta, {
                id: 'sofia_a3_mold',
                mood: 'omen',
                voiceKey: 'sofia_act3_mold',
                cameraShot: 'closeup',
                gesture: 'point',
                text: '“看！碎裂母模额心烙着‘十一月七日’暗记，密档背面画着北城纯黑玻璃花房的星盘草图！快去主广场东侧的古籍阁找克拉拉取温室钥匙，再去隔壁白玫瑰花坊问清维奥莱塔的开启花语！”',
                choices: [
                  { label: '收妥《白喙母模与夜巡密档》，赶往主广场东侧（开启夜的第四章）', tone: 'confirm', action: 'complete_act3_mask_deduction' },
                  { label: '先留在工坊亲自检视雕台上的碎裂母模', tone: 'observe', action: 'close' }
                ]
              })
            ]
          };
        }
        return {
          title: meta.locationLabel,
          opensPuzzle: null,
          beats: [
            makeBeat(meta, {
              id: 'sofia_a4_after',
              mood: 'urgent_whisper',
              voiceKey: 'sofia_act3_mold',
              cameraShot: 'medium',
              gesture: 'point',
              text: '“夜巡密档已经交给你了——快去主广场东侧古籍阁找克拉拉与白玫瑰花匠维奥莱塔，再去北城纯黑玻璃花房开启星盘！”',
              choices: [
                { label: '询问眼下线索方位', tone: 'investigate', action: 'hint_current_act' },
                { label: '推门潜入雨夜', tone: 'confirm', action: 'close' }
              ]
            })
          ]
        };
      }

      // 3. Librarian / Archivist Clara (Act 4 Rose Key & Act 5 Candlelight Parchment)
      if (roleKey === 'archivist') {
        if (st.completed) {
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            beats: [
              makeBeat(meta, {
                id: 'clara_epilogue',
                mood: 'serene_moon',
                cameraShot: 'medium',
                gesture: 'talk',
                text: '“那一夜的隐形银墨终于不再只是悲伤的密语——暴雨与凶影皆已散尽，它化作了整座诺克维亚月光下的《十一月夜曲》。”',
                choices: [{ label: '微笑向克拉拉告别', tone: 'confirm', action: 'close' }]
              })
            ]
          };
        }
        if (st.actIndex < 4) {
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            beats: [
              makeBeat(meta, {
                id: 'clara_early',
                mood: st.actIndex < 3 ? 'warm_dusk' : 'intrigue',
                cameraShot: 'medium',
                gesture: 'talk',
                text: st.actIndex < 3
                  ? '“黄昏安好，先生。古籍暗格需要钟楼旧表与手稿的印证——请先去大教堂和钟楼工坊拜访巴尔达萨雷神父与马可先生吧。”'
                  : '“外头拉响了暴雨宵禁！请先去水巷假面雕刻工坊找索菲娅查清白喙母模的夜巡密档，再来古籍阁比对馆藏。”',
                choices: [{ label: '继续调查前序线索', tone: 'confirm', action: 'close' }]
              })
            ]
          };
        }
        if (st.actIndex === 4) {
          st.flags.act4TalkedClara = true;
          const kClue = unlockClue('clue_rose_key');
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            clueUnlocked: kClue,
            beats: [
              makeBeat(meta, {
                id: 'clara_a4_open',
                mood: 'intrigue',
                voiceKey: 'clara_act4_open',
                cameraShot: 'medium',
                gesture: 'beckon',
                text: '“索菲娅的夜巡密档果然与馆藏孤本吻合！北城那座纯黑维多利亚玻璃花房自七年前起便封锁至今——收下这枚雕有荆棘纹的《纯黑温室黄铜钥匙》吧！”',
                choices: [
                  { label: '追问孤本页缘关于降E小调夜曲的批注', tone: 'investigate', nextBeatId: 'clara_a4_notes', unlockBonusClue: 'clue_eb_minor_annotation' },
                  { label: '询问开启纯黑玻璃花房星盘还需要什么线索', tone: 'observe', nextBeatId: 'clara_a4_next' },
                  { label: '收下黄铜钥匙，立刻前往隔壁白玫瑰花坊', tone: 'confirm', action: 'finish_clara_act4' }
                ]
              }),
              makeBeat(meta, {
                id: 'clara_a4_notes',
                mood: 'melancholy',
                cameraShot: 'closeup',
                gesture: 'talk',
                text: '“孤本扉页记着那位作曲家的手迹：‘唯有走过十一月的凋零四序，黑玻璃下的白玫瑰才会托出修道院密卷的去向。’至于四序的真名，隔壁白玫瑰花坊的维奥莱塔比谁都清楚。”',
                choices: [
                  { label: '前往隔壁白玫瑰花坊拜访维奥莱塔', tone: 'confirm', action: 'finish_clara_act4' }
                ]
              }),
              makeBeat(meta, {
                id: 'clara_a4_next',
                mood: 'intrigue',
                cameraShot: 'over_shoulder',
                gesture: 'point',
                text: '“花坊就在主广场东侧廊柱南邻几步之遥。向维奥莱塔问清四枚黄铜花瓣阀门的次序后，按 [Q] 对照右上角地图亮标直奔北城纯黑玻璃花房即可！”',
                choices: [
                  { label: '动身前往白玫瑰花坊与北城玻璃花房', tone: 'confirm', action: 'finish_clara_act4' }
                ]
              })
            ]
          };
        }
        if (st.actIndex === 5) {
          st.flags.act2TalkedArchivist = true;
          openActivePuzzle('parchment_reader');
          return {
            title: meta.locationLabel,
            opensPuzzle: 'parchment_reader',
            beats: [
              makeBeat(meta, {
                id: 'clara_a5_open',
                mood: 'intrigue',
                voiceKey: 'clara_act5_open',
                cameraShot: 'closeup',
                gesture: 'beckon',
                text: '“你真的从纯黑玻璃花房捧回了那朵永不凋零的白玫瑰！这卷从城西北荒废古修道院与发条疗养院寻回的无字羊皮残谱是用热感银墨写就的——快移动烛火照亮三枚隐形火漆印！”',
                choices: [
                  { label: '移近烛台，亲手烘烤显影修道院羊皮残谱', tone: 'confirm', action: 'open_puzzle' },
                  { label: '询问荒废古修道院与发条疗养院的来历', tone: 'investigate', nextBeatId: 'clara_a5_abbey' }
                ]
              }),
              makeBeat(meta, {
                id: 'clara_a5_abbey',
                mood: 'omen',
                cameraShot: 'medium',
                gesture: 'talk',
                text: '“当年乐师失心之后便被关在城西北的发条疗养院与古修道院之间，把终章琴谱拆成三道火漆密语：‘纯黑玻璃’、‘白玫瑰’与‘降E小调六音’。来，借烛光将它们全部唤醒吧！”',
                choices: [
                  { label: '在烛火下显影三枚夜曲火漆印', tone: 'confirm', action: 'open_puzzle' }
                ]
              })
            ]
          };
        }
        return {
          title: meta.locationLabel,
          opensPuzzle: null,
          beats: [
            makeBeat(meta, {
              id: 'clara_a6_after',
              mood: 'intrigue',
              cameraShot: 'medium',
              gesture: 'point',
              text: '“修道院残谱已经全部显影——快去黯潮运河西岸渡口搭乘恩佐的黑木窄舟穿越浓雾，在东岸露天肖邦钢琴亭奏响六音主题！”',
              choices: [{ label: '感谢提醒，赶往黯潮运河渡口', tone: 'confirm', action: 'close' }]
            })
          ]
        };
      }

      // 4. Florist Violetta (Act 4 Seasonal Rose Sequence & 6-Note Chopin Motif)
      if (roleKey === 'florist') {
        if (st.completed) {
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            beats: [
              makeBeat(meta, {
                id: 'violetta_epilogue',
                mood: 'serene_moon',
                cameraShot: 'medium',
                gesture: 'talk',
                text: '“暴风雨彻底停了，篮里的每一朵白玫瑰都在银色月光里重新舒展花瓣。愿你永远记得这一夜的《十一月夜曲》。”',
                choices: [
                  { label: '轻听维奥莱塔哼唱六音夜曲主题', tone: 'investigate', action: 'play_motif_preview' },
                  { label: '微笑道别', tone: 'confirm', action: 'close' }
                ]
              })
            ]
          };
        }
        if (st.actIndex < 4) {
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            beats: [
              makeBeat(meta, {
                id: 'violetta_early',
                mood: st.actIndex < 3 ? 'warm_dusk' : 'melancholy',
                cameraShot: 'medium',
                gesture: 'talk',
                text: st.actIndex < 3
                  ? '“十一月的黄昏微风清凉，白玫瑰正含苞待放。等你先去大教堂和钟楼工坊拜访过马可先生，有空再来店里听花语吧。”'
                  : '“水巷外头风雨交加，又出现了提红灯的白喙人影……等你从假面雕刻工坊索菲娅那里查明母模密档再来找我吧。”',
                choices: [{ label: '稍后再来拜访', tone: 'confirm', action: 'close' }]
              })
            ]
          };
        }
        st.flags.act3TalkedFlorist = true;
        if (st.actIndex === 4) {
          const kClue = unlockClue('clue_rose_key');
          emitEffect({ type: 'motif_revealed', motif: 'Eb4-Gb4-Bb4-Db5-C5-Bb4' });
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            clueUnlocked: kClue,
            motif: 'Eb4-Gb4-Bb4-Db5-C5-Bb4',
            beats: [
              makeBeat(meta, {
                id: 'violetta_a4_open',
                mood: 'melancholy',
                voiceKey: 'violetta_act4_open',
                cameraShot: 'medium',
                gesture: 'beckon',
                text: '“你查清白喙乌鸦面具的来历了？北城那座纯黑玻璃花房是我姐姐生前照料白玫瑰的地方——喷泉池畔的四枚黄铜花瓣阀门，必须遵循「秋风 → 寒霜 → 残雪 → 白玫瑰」的时序依次旋转！”',
                choices: [
                  { label: '请维奥莱塔轻奏那六个唤醒露天钢琴的《夜曲》音符', tone: 'investigate', nextBeatId: 'violetta_a4_motif', unlockBonusClue: 'clue_eb_minor_annotation' },
                  { label: '追问白玫瑰花萼里藏着什么线索', tone: 'observe', nextBeatId: 'violetta_a4_calyx' },
                  { label: '牢记四季花语次序，立即前往北城纯黑玻璃花房', tone: 'confirm', action: 'finish_violetta_act4' }
                ]
              }),
              makeBeat(meta, {
                id: 'violetta_a4_motif',
                mood: 'melancholy',
                cameraShot: 'closeup',
                gesture: 'solemn',
                text: '“听好了，那六个降E小调的夜曲音符是：E♭4 — G♭4 — B♭4 — D♭5 — C5 — B♭4（即琴键上的 D♯4 → F♯4 → A♯4 → C♯5 → C5 → A♯4）。我已经替你记在调查手账里了。”',
                choices: [
                  { label: '试听这组六音旋律回响', tone: 'investigate', action: 'play_motif_preview' },
                  { label: '收妥钥匙与旋律，动身前往北城纯黑玻璃花房', tone: 'confirm', action: 'finish_violetta_act4' }
                ]
              }),
              makeBeat(meta, {
                id: 'violetta_a4_calyx',
                mood: 'intrigue',
                cameraShot: 'closeup',
                gesture: 'point',
                text: '“黑曜石水盆中央托着唯一一朵永不凋零的白玫瑰，花萼暗格里封着城西北荒废古修道院与发条疗养院的密卷指引。按 [Q] 查看右上角地图亮标往北走，很快就能望见花房的黑玻璃穹顶！”',
                choices: [
                  { label: '立即前往北城纯黑玻璃花房开启星盘', tone: 'confirm', action: 'finish_violetta_act4' }
                ]
              })
            ]
          };
        }
        return {
          title: meta.locationLabel,
          opensPuzzle: null,
          beats: [
            makeBeat(meta, {
              id: 'violetta_a5_after',
              mood: 'melancholy',
              cameraShot: 'medium',
              gesture: 'talk',
              text: '“记住那六个音：D♯4 → F♯4 → A♯4 → C♯5 → C5 → A♯4。东岸露天肖邦钢琴亭就在迷雾运河对岸等着你。”',
              choices: [
                { label: '再次试听六音主题旋律', tone: 'investigate', action: 'play_motif_preview' },
                { label: '点头继续前行', tone: 'confirm', action: 'close' }
              ]
            })
          ]
        };
      }

      // 5. Gondolier Enzo (Act 6 Venetian Fog Grand Canal Crossing)
      if (roleKey === 'gondolier') {
        st.flags.act4TalkedGondolier = true;
        if (st.completed) {
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            beats: [
              makeBeat(meta, {
                id: 'enzo_epilogue',
                mood: 'serene_moon',
                cameraShot: 'medium',
                gesture: 'beckon',
                text: '“你看黯潮运河水面，风暴与凶影散尽后的月色倒影比白昼还要澄澈！随时踏上船头，我载你再游一程夜色。”',
                choices: [
                  { label: '踏上黑木窄舟夜游月光运河', tone: 'confirm', action: 'embark_gondola' },
                  { label: '在石岸上继续漫步', tone: 'farewell', action: 'close' }
                ]
              })
            ]
          };
        }
        if (st.actIndex < 3) {
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            beats: [
              makeBeat(meta, {
                id: 'enzo_dusk',
                mood: 'warm_dusk',
                cameraShot: 'medium',
                gesture: 'beckon',
                text: '“黯潮运河两岸的水灯刚在金色黄昏里点亮，水面平静如镜。先生若想乘黑木窄舟横渡东西两岸，或是打听城中去处，尽管吩咐！”',
                choices: [
                  { label: '搭乘黑木窄舟泛舟暮色黯潮运河', tone: 'confirm', action: 'embark_gondola' },
                  { label: '打听眼下该往何处拜访', tone: 'investigate', action: 'hint_current_act' },
                  { label: '暂不乘船，沿河岸漫步', tone: 'farewell', action: 'close' }
                ]
              })
            ]
          };
        }
        return {
          title: meta.locationLabel,
          opensPuzzle: null,
          beats: [
            makeBeat(meta, {
              id: 'enzo_a6_fog',
              mood: st.actIndex >= 6 ? 'omen' : 'urgent_whisper',
              voiceKey: 'enzo_bark_fog',
              cameraShot: 'medium',
              gesture: 'point',
              text: st.actIndex >= 6
                ? '“诺克维亚的寒霭已经锁住整条黯潮运河！东岸露天肖邦钢琴亭就在雾霭对岸，陆路石桥附近有红灯徘徊——快上我的黑木窄舟，从水道悄无声息渡过去！”'
                : '“黯潮运河的水灯点了一百年，可今晚这场雷暴邪门得很——若被岸上的猩红风灯缠住，随时跳上我的黑木窄舟从水路脱身！”',
              choices: [
                { label: '立刻踏上黑木窄舟，划桨横渡迷雾黯潮运河', tone: 'confirm', action: 'embark_gondola' },
                { label: '询问东岸露天肖邦钢琴亭与朝圣山道的方位', tone: 'investigate', nextBeatId: 'enzo_a6_route' },
                { label: '留在西岸继续探索', tone: 'farewell', action: 'close' }
              ]
            }),
            makeBeat(meta, {
              id: 'enzo_a6_route',
              mood: 'intrigue',
              cameraShot: 'over_shoulder',
              gesture: 'point',
              text: '“渡过运河东岸往东北走，圆柱穹顶下便是肖邦露天钢琴亭；待你奏响那六个降E小调音符，再顺着东北朝圣山道拾级而上，便能直抵极乐山顶墓园！”',
              choices: [
                { label: '登船启航，直奔东岸露天钢琴亭', tone: 'confirm', action: 'embark_gondola' },
                { label: '记下航线，自行沿石桥前往', tone: 'observe', action: 'close' }
              ]
            })
          ]
        };
      }

      // 6. Hilltop Cemetery Keeper Silvia (Act 7 Moonlit White-Rose Finale)
      if (roleKey === 'keeper') {
        if (st.completed) {
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            beats: [
              makeBeat(meta, {
                id: 'silvia_epilogue',
                mood: 'serene_moon',
                cameraShot: 'medium',
                gesture: 'solemn',
                text: '“乌云已经彻底散去，十一月凶影已被圣钟放逐，银白月光照亮了大理石天使纪念碑与白玫瑰。整座诺克维亚现在都属于你的自由夜曲。”',
                choices: [{ label: '在银白月华下与西尔维娅道别', tone: 'confirm', action: 'close' }]
              })
            ]
          };
        }
        if (st.actIndex < 7) {
          return {
            title: meta.locationLabel,
            opensPuzzle: null,
            beats: [
              makeBeat(meta, {
                id: 'silvia_early',
                mood: 'solemn',
                cameraShot: 'medium',
                gesture: 'solemn',
                text: '“山顶这尊大理石天使纪念碑仍在等待两样圣物：一朵北城纯黑玻璃花房的白玫瑰，以及在东岸露天钢琴亭奏响后合拢的《十一月夜曲》终章手稿。”',
                choices: [
                  { label: '询问眼下还缺少哪一步线索', tone: 'investigate', action: 'hint_current_act' },
                  { label: '沿朝圣山道下山继续追寻', tone: 'confirm', action: 'close' }
                ]
              })
            ]
          };
        }
        st.flags.act7TalkedKeeper = true;
        return {
          title: meta.locationLabel,
          opensPuzzle: null,
          beats: [
            makeBeat(meta, {
              id: 'silvia_a7_open',
              mood: 'reverent',
              voiceKey: 'silvia_bark_finale',
              cameraShot: 'medium',
              gesture: 'solemn',
              text: '“你终于带着纯黑玻璃花房的白玫瑰与完整的《十一月夜曲》手稿登上极乐山顶了……风停了，大理石天使纪念碑正在等你献上最后的安魂曲。”',
              choices: [
                { label: '献上白玫瑰与《夜曲》手稿，写下夜的第七章终场并放逐凶影', tone: 'confirm', action: 'trigger_finale_from_keeper' },
                { label: '询问天使碑下埋藏的最后一段往事', tone: 'investigate', nextBeatId: 'silvia_a7_memory' }
              ]
            }),
            makeBeat(meta, {
              id: 'silvia_a7_memory',
              mood: 'melancholy',
              cameraShot: 'closeup',
              gesture: 'talk',
              text: '“那个戴白喙面具的送葬人，不过是被困在十一月七日悲恸里的残影。当白玫瑰回到碑前、钟声与夜曲合鸣，他便能放下红灯，化作漫天月色花瓣离去了。”',
              choices: [
                { label: '走上前献上白玫瑰与手稿，落笔夜的第七章、奏响《夜曲》', tone: 'confirm', action: 'trigger_finale_from_keeper' }
              ]
            })
          ]
        };
      }

      // 7. Side-cast atmospheric NPCs (Night-Tram Conductor / Breakwater Lighthouse Keeper)
      return {
        title: meta.locationLabel,
        opensPuzzle: null,
        beats: [
          makeBeat(meta, {
            id: 'sidecast_open',
            mood: st.completed ? 'serene_moon' : (st.actIndex < 3 ? 'warm_dusk' : 'urgent_whisper'),
            cameraShot: 'medium',
            gesture: st.actIndex < 3 || st.completed ? 'talk' : 'warn',
            text: st.completed
              ? '“听，海风与轨道间都在月光下回响着那首《十一月的萧邦》。”'
              : (st.actIndex < 3
                ? '“黄昏的海风温和，有轨电车与防波堤灯塔都在如常运转——趁暮色正好，去月影主广场逛逛吧！”'
                : '“十一月的雨夜拉响了宵禁！水巷里那盏猩红风灯听得见急促脚步与明火——进屋避险最稳妥，按 [Q] 可辨明主线去向！”'),
            choices: [
              { label: '打听眼下主线线索的方位', tone: 'investigate', action: 'hint_current_act' },
              { label: '点头道别', tone: 'confirm', action: 'close' }
            ]
          })
        ]
      };
    }

    function computeCameraFramingForBeat(npcId, shotType) {
      if (services.npcs && typeof services.npcs.getDialogueCameraFraming === 'function') {
        const pPos = services.state ? [services.state.px, services.state.py, services.state.pz] : null;
        return services.npcs.getDialogueCameraFraming(npcId, pPos, shotType || 'medium');
      }
      return null;
    }

    function applyBeatToDialogueState(npcId, scene, beatIdx) {
      const meta = CAST_META[npcId];
      const beats = scene.beats;
      const idx = Math.max(0, Math.min(beats.length - 1, beatIdx | 0));
      const beat = beats[idx];
      const camFrame = computeCameraFramingForBeat(npcId, beat.cameraShot);

      if (services.npcs && typeof services.npcs.setNpcGesture === 'function') {
        services.npcs.setNpcGesture(npcId, beat.gesture || 'speaking', { duration: 6.0, facePlayer: true });
      }
      if (services.npcs && typeof services.npcs.setTalkingNpc === 'function') {
        services.npcs.setTalkingNpc(npcId, beat.text || '');
      }

      st.activeBark = null;
      N._activeProximityBark = null;

      st.dialogue = {
        npcId: npcId,
        speaker: beat.speaker || meta.name,
        role: beat.role || meta.role,
        title: scene.title || meta.locationLabel,
        mood: beat.mood || 'intrigue',
        text: beat.text,
        voiceKey: beat.voiceKey || null,
        cameraShot: beat.cameraShot || 'medium',
        cameraFraming: camFrame,
        gesture: beat.gesture || 'talk',
        beatId: beat.id,
        beatIndex: idx,
        totalBeats: beats.length,
        beats: beats,
        choices: beat.choices.slice(),
        opensPuzzle: scene.opensPuzzle || null,
        actIndex: st.actIndex,
        actId: st.actId,
        completed: st.completed
      };
      return st.dialogue;
    }

    function interactNPC(npcId) {
      if (!CAST_META[npcId]) {
        return { ok: false, error: 'Unknown NPC: ' + npcId };
      }
      const scene = buildNpcDialogueScene(npcId);
      if (!scene || !Array.isArray(scene.beats) || scene.beats.length === 0) {
        return { ok: false, error: 'No dialogue for NPC: ' + npcId };
      }
      const dlg = applyBeatToDialogueState(npcId, scene, 0);
      if (!st._inSmokeTest) N.__questDialogueOpen = true;

      let openFeedback = null;
      if (scene.clueUnlocked) {
        openFeedback = buildStructuredFeedback({
          clue: scene.clueUnlocked,
          actChanged: false,
          fromNpcId: npcId,
          chime: 'clue',
          emit: true
        });
      }

      emitEffect({ type: 'dialogue_opened', dialogue: dlg, feedback: openFeedback });
      const activeP = (st.activePractice && st.practicePuzzle)
        ? serializePuzzle(st.practicePuzzle)
        : (st.activePuzzleId ? serializePuzzle(st.puzzles[st.activePuzzleId]) : null);
      return {
        ok: true,
        npcId: npcId,
        speaker: dlg.speaker,
        role: dlg.role,
        title: dlg.title,
        mood: dlg.mood,
        text: dlg.text,
        voiceKey: dlg.voiceKey,
        cameraShot: dlg.cameraShot,
        cameraFraming: dlg.cameraFraming,
        gesture: dlg.gesture,
        beatId: dlg.beatId,
        beatIndex: dlg.beatIndex,
        totalBeats: dlg.totalBeats,
        beats: dlg.beats,
        choices: dlg.choices.slice(),
        opensPuzzle: dlg.opensPuzzle || null,
        puzzle: activeP,
        clueUnlocked: scene.clueUnlocked || null,
        keepsakeUnlocked: scene.keepsakeUnlocked || null,
        motif: scene.motif || null,
        feedback: openFeedback,
        feedbackPayload: openFeedback,
        finaleTriggered: !!scene.finaleTriggered,
        actIndex: st.actIndex,
        actId: st.actId,
        completed: st.completed
      };
    }

    function chooseDialogueOption(npcId, choiceIndex) {
      const targetNpc = npcId || (st.dialogue && st.dialogue.npcId);
      if (!targetNpc || !CAST_META[targetNpc]) {
        return { ok: false, error: 'Unknown NPC: ' + targetNpc };
      }
      let dlg = (st.dialogue && st.dialogue.npcId === targetNpc) ? st.dialogue : null;
      if (!dlg) {
        const scene = buildNpcDialogueScene(targetNpc);
        dlg = applyBeatToDialogueState(targetNpc, scene, 0);
      }
      const choices = (dlg && dlg.choices) || [];
      const chosen = choices[choiceIndex] || choices[0] || { label: '离开', action: 'close' };
      const act = chosen.action || (chosen.nextBeatId ? 'goto_beat' : 'close');

      let bonusClue = null;
      if (chosen.unlockBonusClue) {
        bonusClue = unlockClue(chosen.unlockBonusClue);
      }

      // Multi-beat branch transition within the active scene!
      if (chosen.nextBeatId && Array.isArray(dlg.beats)) {
        let nextIdx = -1;
        for (let i = 0; i < dlg.beats.length; i++) {
          if (dlg.beats[i].id === chosen.nextBeatId) { nextIdx = i; break; }
        }
        if (nextIdx >= 0) {
          const nextDlg = applyBeatToDialogueState(targetNpc, {
            title: dlg.title,
            opensPuzzle: dlg.opensPuzzle,
            beats: dlg.beats
          }, nextIdx);
          const beatFb = bonusClue
            ? buildStructuredFeedback({ clue: bonusClue, actChanged: false, fromNpcId: targetNpc, autoPingQuest: false, chime: 'clue', emit: true })
            : null;
          emitEffect({ type: 'dialogue_beat_changed', dialogue: nextDlg, bonusClue: bonusClue, feedback: beatFb });
          return {
            ok: true,
            npcId: targetNpc,
            speaker: nextDlg.speaker,
            role: nextDlg.role,
            title: nextDlg.title,
            mood: nextDlg.mood,
            text: nextDlg.text,
            voiceKey: nextDlg.voiceKey,
            cameraShot: nextDlg.cameraShot,
            cameraFraming: nextDlg.cameraFraming,
            gesture: nextDlg.gesture,
            beatId: nextDlg.beatId,
            beatIndex: nextDlg.beatIndex,
            totalBeats: nextDlg.totalBeats,
            beats: nextDlg.beats,
            choices: nextDlg.choices.slice(),
            clueUnlocked: bonusClue,
            feedback: beatFb,
            feedbackPayload: beatFb,
            closeDialogue: false,
            actIndex: st.actIndex,
            actId: st.actId,
            completed: st.completed
          };
        }
      }

      function closeWithFeedback(optsClose) {
        const oc = optsClose || {};
        st.dialogue = null;
        N.__questDialogueOpen = false;
        const fb = oc.feedback || buildStructuredFeedback({
          clue: oc.clue || bonusClue || null,
          keepsake: oc.keepsake || null,
          actChanged: !!oc.actChanged,
          fromNpcId: targetNpc,
          unlockDoorId: oc.unlockDoorId || null,
          autoPingQuest: oc.autoPingQuest !== undefined ? oc.autoPingQuest : !st.completed,
          chime: oc.chime || (oc.actChanged ? 'chapter' : ((oc.clue || bonusClue) ? 'clue' : 'omen')),
          emit: true
        });
        emitEffect({ type: 'dialogue_closed', npcId: targetNpc, feedback: fb });
        return fb;
      }

      if (act === 'close') {
        const fb = closeWithFeedback({ autoPingQuest: !st.completed });
        return {
          ok: true, npcId: targetNpc, closeDialogue: true,
          clueUnlocked: bonusClue,
          feedback: fb, feedbackPayload: fb,
          actIndex: st.actIndex, actId: st.actId, completed: st.completed
        };
      }

      if (act === 'finish_priest_act2') {
        const fb = closeWithFeedback({
          clue: CLUE_DEFS.clue_torn_score,
          unlockDoorId: 'door_campanile',
          chime: 'clue'
        });
        return {
          ok: true, npcId: targetNpc, closeDialogue: true,
          clueUnlocked: CLUE_DEFS.clue_torn_score,
          feedback: fb, feedbackPayload: fb,
          actIndex: st.actIndex, actId: st.actId, completed: st.completed
        };
      }

      if (act === 'finish_clara_act4') {
        const fb = closeWithFeedback({
          clue: CLUE_DEFS.clue_rose_key,
          unlockDoorId: 'door_palazzo_4',
          chime: 'clue'
        });
        return {
          ok: true, npcId: targetNpc, closeDialogue: true,
          clueUnlocked: CLUE_DEFS.clue_rose_key,
          feedback: fb, feedbackPayload: fb,
          actIndex: st.actIndex, actId: st.actId, completed: st.completed
        };
      }

      if (act === 'finish_violetta_act4') {
        const fb = closeWithFeedback({
          clue: bonusClue || CLUE_DEFS.clue_rose_key,
          unlockDoorId: 'door_conservatory',
          chime: 'clue'
        });
        return {
          ok: true, npcId: targetNpc, closeDialogue: true,
          clueUnlocked: bonusClue || CLUE_DEFS.clue_rose_key,
          feedback: fb, feedbackPayload: fb,
          actIndex: st.actIndex, actId: st.actId, completed: st.completed
        };
      }

      if (act === 'trigger_finale_from_keeper') {
        st.dialogue = null;
        N.__questDialogueOpen = false;
        const finRes = triggerFinaleVictory('keeper_silvia');
        emitEffect({ type: 'dialogue_closed', npcId: targetNpc, feedback: finRes.feedback });
        return {
          ok: true, npcId: targetNpc, closeDialogue: true,
          finaleTriggered: true,
          keepsakeUnlocked: finRes.keepsakeUnlocked,
          feedback: finRes.feedback,
          feedbackPayload: finRes.feedback,
          actIndex: st.actIndex, actId: st.actId, completed: st.completed
        };
      }

      if (act === 'embark_gondola') {
        const fb = closeWithFeedback({ chime: 'clue' });
        emitEffect({ type: 'embark_gondola', npcId: targetNpc, feedback: fb, toast: '踏上黯潮运河黑木窄舟 · 恩佐划桨穿雾启航' });
        return {
          ok: true, npcId: targetNpc, closeDialogue: true, embarkGondola: true,
          feedback: fb, feedbackPayload: fb,
          actIndex: st.actIndex, actId: st.actId, completed: st.completed
        };
      }

      if (act === 'open_puzzle') {
        const pRes = openActivePuzzle(dlg.opensPuzzle || null);
        st.dialogue = null;
        N.__questDialogueOpen = false;
        return {
          ok: true, npcId: targetNpc, closeDialogue: true,
          opensPuzzle: pRes.puzzle ? pRes.puzzle.id : null,
          puzzle: pRes.puzzle,
          clueUnlocked: bonusClue,
          actIndex: st.actIndex, actId: st.actId, completed: st.completed
        };
      }

      if (act === 'complete_act1_checkpoint') {
        const cRes = completeAct1CurfewCheckpoint('gate_captain_dialogue');
        const fb = closeWithFeedback({ feedback: cRes.feedback });
        return {
          ok: true, npcId: targetNpc, closeDialogue: true,
          clueUnlocked: cRes.clue || bonusClue,
          feedback: fb, feedbackPayload: fb,
          actIndex: st.actIndex, actId: st.actId, completed: st.completed
        };
      }

      if (act === 'complete_act3_mask_deduction') {
        const mRes = completeAct3MaskDeduction('mask_artisan_dialogue');
        const fb = closeWithFeedback({ feedback: mRes.feedback });
        return {
          ok: true, npcId: targetNpc, closeDialogue: true,
          clueUnlocked: mRes.clue || bonusClue,
          feedback: fb, feedbackPayload: fb,
          actIndex: st.actIndex, actId: st.actId, completed: st.completed
        };
      }

      let replyText = '';
      let replyGesture = 'talk';
      let replyVoiceKey = null;
      if (act === 'hint_guardhouse') {
        replyText = '“城门值班室就在哨卡西侧石拱门内，桌上摊开着今日黄昏十七时四十分的《入城登记簿》，炉上还温着热摩卡咖啡。核验完毕便可南下进城！”';
        replyGesture = 'point';
      } else if (act === 'lore_mask_atelier') {
        replyText = '“那个持红灯的送葬人反复念叨着：‘十一月七日，纯黑玻璃下的白玫瑰谢了，修道院的夜曲也断了弦’——核验雕台上的碎裂母模就能看到他留下的密档！”';
        replyGesture = 'warn';
      } else if (act === 'lore_sacristan') {
        replyText = '“那位年轻琴师总穿着一件黑色大衣站在教堂柱廊下。他说送给姑娘的白色玫瑰只在十一月夜里开过一次，后来便随停摆的钟声一同沉入寂静。”';
        replyGesture = 'solemn';
      } else if (act === 'hint_watchmaker') {
        replyText = st.actIndex < 3
          ? '“步出大教堂正门往主广场西北侧望去，月影钟楼底层工坊便是老钟表匠马可的居所。黄昏街巷宁静，请慢行。”'
          : '“步出大教堂正门往主广场西北侧走，月影钟楼底层工坊便是马可的居所。雨夜宵禁，留意水巷红灯。”';
        replyGesture = 'point';
        replyVoiceKey = st.actIndex < 3 ? 'priest_act2_lore' : null;
      } else if (act === 'hint_time_cipher') {
        replyText = '“记住三个数字：十一时、零七分、二十一秒——那是《十一月的萧邦》停驻的时刻。”';
      } else if (act === 'lore_abbey') {
        replyText = '“城西北的荒废古修道院与发条疗养院至今留有高耸石拱与暗龛——若在雨夜听见沉重脚步，躲入室内与掩体便可安然无恙。”';
      } else if (act === 'play_motif_preview') {
        const previewNotes = PIANO_TARGET_NOTES;
        if (services.audio && typeof services.audio.playPianoNote === 'function') {
          for (let i = 0; i < previewNotes.length; i++) {
            const f = NOTE_FREQ_MAP[previewNotes[i]];
            if (f) {
              setTimeout(() => {
                if (services.audio && typeof services.audio.playPianoNote === 'function') {
                  services.audio.playPianoNote(f, 0.72, 1.4);
                }
              }, i * 280);
            }
          }
        }
        replyText = '微风拂过琴弦，降E小调的六个音符穿透夜色清晰浮现：E♭4 — G♭4 — B♭4 — D♭5 — C5 — B♭4。';
        replyGesture = 'solemn';
      } else if (act === 'hint_current_act') {
        const qs = getQuestState();
        replyText = '“眼下的方向很明确——' + qs.objective + '。若在街巷间迷失，随时按 [Q] 点亮寻路指引。”';
        replyGesture = 'point';
      } else {
        replyText = '“请顺着月光与琴声指引的方向继续前行。”';
      }

      const replyBeat = makeBeat(CAST_META[targetNpc], {
        id: 'reply_' + act,
        mood: dlg.mood || 'intrigue',
        voiceKey: replyVoiceKey,
        cameraShot: 'closeup',
        gesture: replyGesture,
        text: replyText,
        choices: [{ label: '明白了，动身前往下一处线索（点亮指引）', tone: 'confirm', action: 'close' }]
      });
      const nextDlg = applyBeatToDialogueState(targetNpc, {
        title: CAST_META[targetNpc].locationLabel,
        opensPuzzle: null,
        beats: [replyBeat]
      }, 0);
      return {
        ok: true,
        npcId: targetNpc,
        speaker: nextDlg.speaker,
        role: nextDlg.role,
        title: nextDlg.title,
        mood: nextDlg.mood,
        text: replyText,
        voiceKey: nextDlg.voiceKey,
        cameraShot: nextDlg.cameraShot,
        cameraFraming: nextDlg.cameraFraming,
        gesture: nextDlg.gesture,
        beatId: nextDlg.beatId,
        beatIndex: 0,
        totalBeats: 1,
        beats: nextDlg.beats,
        choices: nextDlg.choices.slice(),
        clueUnlocked: bonusClue,
        closeDialogue: false,
        actIndex: st.actIndex,
        actId: st.actId,
        completed: st.completed
      };
    }

    function closeDialogue() {
      const had = !!st.dialogue;
      st.dialogue = null;
      N.__questDialogueOpen = false;
      if (had) emitEffect({ type: 'dialogue_closed' });
      return { ok: true };
    }

    function interactWorldAnchor(anchorId) {
      let anchor = null;
      for (let i = 0; i < ANCHOR_DEFS.length; i++) {
        if (ANCHOR_DEFS[i].id === anchorId) {
          anchor = ANCHOR_DEFS[i];
          break;
        }
      }
      if (!anchor && typeof anchorId === 'string' && anchorId.indexOf('lightclue_') === 0) {
        const trace = findLightClue(anchorId);
        if (!trace) return { ok: false, error: 'Unknown light clue: ' + anchorId };
        lightGate.checks++;
        if (!isAnchorLit(trace)) {
          lightGate.blocked++;
          return {
            ok: false, locked: true, tooDark: true, anchorId: anchorId,
            message: '太暗了……地上似乎有痕迹，却什么也看不清 · 点亮提灯 (X) 或站到路灯下再检视',
            actIndex: st.actIndex
          };
        }
        lightGate.revealed++;
        const firstTime = !trace.found;
        if (typeof N.lanternMarkClueFound === 'function') N.lanternMarkClueFound(anchorId);
        else trace.found = true;
        if (firstTime) lightGate.tracesFound++;
        emitEffect({ type: 'light_clue_found', clueId: anchorId, title: trace.title, text: trace.text, toast: trace.title + '：' + trace.text });
        return { ok: true, lore: true, lightClue: true, anchorId: anchorId, title: trace.title, text: trace.text, firstTime: firstTime, actIndex: st.actIndex };
      }
      if (!anchor) return { ok: false, error: 'Unknown anchor: ' + anchorId };

      if (LIGHT_GATED_ANCHORS[anchor.id]) {
        lightGate.checks++;
        if (!isAnchorLit(anchor)) {
          lightGate.blocked++;
          return {
            ok: false, locked: true, tooDark: true, anchorId: anchor.id,
            message: '太暗了，看不清「' + anchor.label + '」· 点亮提灯 (X) 或站到灯下再检视',
            actIndex: st.actIndex
          };
        }
        lightGate.revealed++;
      }

      if (anchor.id === 'guardhouse_ledger') {
        const cRes = completeAct1CurfewCheckpoint('guardhouse_ledger');
        emitEffect({ type: 'quest_feedback', feedback: cRes.feedback, clueUnlocked: cRes.clue, actChanged: cRes.actChanged });
        return {
          ok: true, solved: true, anchorId: anchor.id,
          clueUnlocked: cRes.clue,
          feedback: cRes.feedback,
          feedbackPayload: cRes.feedback,
          actIndex: st.actIndex, actId: st.actId, completed: st.completed
        };
      }

      if (anchor.id === 'mask_mold_clue') {
        if (st.actIndex < 3 && !st.completed) {
          return {
            ok: false, locked: true, anchorId: anchor.id,
            message: '石膏母模上的铭文晦涩难辨，请先完成北境城门入城核验并在钟楼工坊校准 11:07:21 怀表密码。',
            actIndex: st.actIndex
          };
        }
        const mRes = completeAct3MaskDeduction('mask_mold_clue');
        emitEffect({ type: 'quest_feedback', feedback: mRes.feedback, clueUnlocked: mRes.clue, actChanged: mRes.actChanged });
        return {
          ok: true, solved: true, anchorId: anchor.id,
          clueUnlocked: mRes.clue,
          feedback: mRes.feedback,
          feedbackPayload: mRes.feedback,
          actIndex: st.actIndex, actId: st.actId, completed: st.completed
        };
      }

      if (anchor.id === 'conservatory_rose_fountain') {
        if (st.actIndex < 4 && !st.completed) {
          return {
            ok: false, locked: true, anchorId: anchor.id,
            message: '喷泉基座上的铜锁紧闭，请先前往水巷假面工坊查明夜巡密档并向克拉拉/维奥莱塔取得线索。',
            actIndex: st.actIndex
          };
        }
        return openActivePuzzle('rose_mechanism');
      }

      if (anchor.id === 'abbey_asylum_dossier' || anchor.id === 'asylum_nocturne_archive') {
        if (st.actIndex < 5 && !st.completed) {
          return {
            ok: false, locked: true, anchorId: anchor.id,
            message: '密档铁盒尚未开启，请先在纯黑玻璃花房解开四季白玫瑰星盘。',
            actIndex: st.actIndex
          };
        }
        return openActivePuzzle('parchment_reader');
      }

      if (anchor.id === 'chopin_piano_quest') {
        if (st.actIndex < 6 && !st.completed) {
          return {
            ok: false, locked: true, anchorId: anchor.id,
            message: '露天钢琴琴盖垂落，需先在荒废修道院或发条疗养院以烛火显影夜曲残谱。',
            actIndex: st.actIndex
          };
        }
        return openActivePuzzle('piano_motif');
      }

      if (anchor.id === 'angel_epitaph_finale') {
        if (st.actIndex < 7 && !st.completed) {
          return {
            ok: false, locked: true, anchorId: anchor.id,
            message: '天使大理石碑前烛火未明，需集齐纯黑温室白玫瑰与完整《夜曲》手稿。',
            actIndex: st.actIndex
          };
        }
        return triggerFinaleVictory('angel_epitaph_finale');
      }

      return { ok: false, error: 'Unhandled anchor: ' + anchorId };
    }

    // One-call-per-chapter deterministic QA solver for Chapters 1..7
    function solveCurrentPuzzle() {
      if (st.completed) {
        return {
          ok: true, alreadyCompleted: true,
          actIndex: st.actIndex, actId: st.actId, completed: true
        };
      }

      if (st.actIndex === 1) {
        interactNPC('gate_captain');
        closeDialogue();
        return interactWorldAnchor('guardhouse_ledger');
      }
      if (st.actIndex === 2) {
        if (!st.flags.act1TalkedSacristan) interactNPC('cathedral_priest');
        closeDialogue();
        openActivePuzzle('time_cipher');
        return submitPuzzleInput('time_cipher', { hour: 11, minute: 7, second: 21 });
      }
      if (st.actIndex === 3) {
        interactNPC('mask_artisan');
        closeDialogue();
        return interactWorldAnchor('mask_mold_clue');
      }
      if (st.actIndex === 4) {
        if (!st.flags.act3TalkedFlorist) interactNPC('florist');
        closeDialogue();
        openActivePuzzle('rose_mechanism');
        return submitPuzzleInput('rose_mechanism', { sequence: ['autumn', 'frost', 'snow', 'white_rose'] });
      }
      if (st.actIndex === 5) {
        st.flags.act2TalkedArchivist = true;
        openActivePuzzle('parchment_reader');
        return submitPuzzleInput('parchment_reader', { revealAll: true });
      }
      if (st.actIndex === 6) {
        openActivePuzzle('piano_motif');
        return submitPuzzleInput('piano_motif', { notes: PIANO_TARGET_NOTES.slice() });
      }
      if (st.actIndex === 7) {
        return triggerFinaleVictory('solveCurrentPuzzle', { fromQaSolve: true });
      }

      return { ok: false, error: 'Invalid actIndex: ' + st.actIndex };
    }

    function jumpToChapter(targetChapter, optsJump) {
      const jo = optsJump || {};
      const ch = Number(targetChapter);
      if (!Number.isFinite(ch) || ch < 1) {
        return { ok: false, error: 'Invalid chapter: ' + targetChapter };
      }
      resetQuest({ storyModeActive: jo.storyModeActive !== undefined ? !!jo.storyModeActive : st.storyModeActive });
      const capped = Math.min(TOTAL_CHAPTERS + 1, Math.floor(ch));
      for (let step = 1; step < capped; step++) {
        solveCurrentPuzzle();
      }
      closeDialogue();
      closeActivePuzzle();
      const cpMap = N.CHAPTER_CHECKPOINTS || {};
      const cp = cpMap[st.actIndex] || { x: 0.0, y: 0.28, z: -324.0, yaw: 0.0 };
      return {
        ok: true,
        actIndex: st.actIndex,
        actId: st.actId,
        completed: st.completed,
        checkpoint: { x: cp.x, y: cp.y, z: cp.z, yaw: cp.yaw || 0 },
        questState: getQuestState()
      };
    }

    function getAvailablePuzzles() {
      const ids = ['time_cipher', 'rose_mechanism', 'parchment_reader', 'piano_motif'];
      return ids.map((id) => {
        const p = st.puzzles[id];
        return {
          id: p.id,
          type: p.type,
          title: p.title,
          actIndex: p.actIndex,
          unlocked: st.completed || st.actIndex >= p.actIndex,
          active: !st.completed && st.actIndex === p.actIndex,
          solved: p.solved
        };
      });
    }

    function resetQuest(optsReset) {
      const ro = optsReset || {};
      st.actIndex = 1;
      st.actId = 'act_1';
      st.completed = false;
      if (ro.storyModeActive !== undefined) st.storyModeActive = !!ro.storyModeActive;
      st.clues = [];
      st.clueIds = new Set();
      st.keepsakes = [];
      st.keepsakeIds = new Set();
      st.activePuzzleId = null;
      st.activePractice = false;
      st.practicePuzzle = null;
      st.dialogue = null;
      st.puzzles = createInitialPuzzles();
      st.pianoConcert = {
        isFreePlay: false,
        allowSolveAct4: false,
        allowSolveAct5: false,
        allowSolveAct6: false,
        source: 'rotunda_grand',
        kind: 'grand'
      };
      st.cutsceneActive = false;
      st.cutscenePreMode = 'firstperson';
      st.cutsceneTime = 0.0;
      st.lastFeedback = null;
      st.activeBark = null;
      st._barkExpiryTime = 0.0;
      st._barkCooldownByNpc = Object.create(null);
      N._activeProximityBark = null;
      st.flags.act1TalkedGateCaptain = false;
      st.flags.act1TalkedSacristan = false;
      st.flags.act2TalkedWatchmaker = false;
      st.flags.act3TalkedMaskArtisan = false;
      st.flags.act4TalkedClara = false;
      st.flags.act2TalkedArchivist = false;
      st.flags.act3TalkedFlorist = false;
      st.flags.act4TalkedGondolier = false;
      st.flags.act7TalkedKeeper = false;
      st.flags.metNpcs = new Set();
      st.flags.talkedByAct = Object.create(null);
      st.flags.weatherVisited = ['clear_sky'];
      N.__questDialogueOpen = false;
      if (services.weatherDirector && typeof services.weatherDirector.setTimeOfDay === 'function') {
        services.weatherDirector.setTimeOfDay('dusk', { immediate: true });
      }
      if (services.weatherDirector && typeof services.weatherDirector.setWeather === 'function') {
        services.weatherDirector.setWeather('clear_sky', { source: 'story', unlock: true, immediate: true });
      }
      if (services.killerAI && typeof services.killerAI.banish === 'function') {
        services.killerAI.banish();
      }
      return getQuestState();
    }

    function startStoryMode() {
      const qs = resetQuest({ storyModeActive: true });
      const card = getChapterCard(1, false);
      const fb = buildStructuredFeedback({
        actChanged: true,
        chapterCard: card,
        autoPingQuest: true,
        chime: 'chapter',
        headline: '夜的第一章 · 黄昏城门与黑绒马车',
        emit: false
      });
      emitEffect({
        type: 'story_mode_started',
        storyStage: 1,
        actIndex: 1,
        actId: 'act_1',
        chapterCard: card,
        feedback: fb,
        toast: '已开启剧情模式：金色黄昏抵达北境城门 · 按 [Q] 开启寻路指引，靠近人物按 [E] 交谈'
      });
      return qs;
    }

    function runFullQuestSmokeTest() {
      st._inSmokeTest = true;
      try {
        resetQuest({ storyModeActive: true });
        const actsCompleted = [];
        const checks = [];

        // Ch1: Golden Dusk North City Gate (Proximity Bark + Multi-Beat Lorenzo Choice + Bonus Clue + Pass Sign-off) -> act_2
        const gp = CAST_META.gate_captain.pos;
        const bark1 = getProximityBark(gp[0] + 6.5, gp[1], gp[2] + 3.0, 1, null, { force: true });
        const a1Capt = interactNPC('gate_captain');
        const a1BellBranch = chooseDialogueOption('gate_captain', 1); // ask about silent Campanile -> clue_harbor_manifest
        const a1PassBeat = chooseDialogueOption('gate_captain', 0);   // show pass -> lorenzo_a1_pass
        const a1Done = chooseDialogueOption('gate_captain', 0);       // complete_act1_checkpoint -> act_2 + feedback
        checks.push({
          step: 'act_1',
          ok: !!(
            bark1 && bark1.npcId === 'gate_captain' && bark1.voiceKey === 'lorenzo_bark_dusk' &&
            a1Capt.ok && Array.isArray(a1Capt.beats) && a1Capt.beats.length >= 3 &&
            a1BellBranch.ok && !a1BellBranch.closeDialogue && st.clueIds.has('clue_harbor_manifest') &&
            a1PassBeat.ok && !a1PassBeat.closeDialogue &&
            a1Done.ok && a1Done.closeDialogue && a1Done.feedback && a1Done.feedback.worldReaction.autoPingQuest === true &&
            st.clueIds.has('clue_curfew_ledger') && st.actIndex === 2
          )
        });
        actsCompleted.push('act_1');

        // Ch2: Cathedral Father Baldassare Multi-Beat + Watchmaker Marco Time-Cipher (11:07:21) -> Nightfall Storm & act_3
        const a2Npc = interactNPC('cathedral_priest');
        const a2Past = chooseDialogueOption('cathedral_priest', 0); // ask about 7 years ago -> clue_campanile_bell_log
        const a2LeavePriest = chooseDialogueOption('cathedral_priest', 1);
        const a2Watch = interactNPC('watchmaker');
        const a2Solve = submitPuzzleInput('time_cipher', { hour: 11, minute: 7, second: 21 });
        checks.push({
          step: 'act_2',
          ok: !!(
            a2Npc.ok && a2Past.ok && st.clueIds.has('clue_campanile_bell_log') &&
            a2LeavePriest.closeDialogue &&
            a2Watch.opensPuzzle === 'time_cipher' && a2Solve.solved &&
            a2Solve.feedbackPayload && a2Solve.feedbackPayload.worldReaction.chapterCard &&
            st.clueIds.has('clue_torn_score') && st.clueIds.has('clue_stopped_watch') && st.actIndex === 3
          )
        });
        actsCompleted.push('act_2');

        // Ch3: Mask-Artisan Sofia Multi-Beat Confrontation + Undertaker Profile + Cracked Mold Deduction -> act_4
        const a3Sofia = interactNPC('mask_artisan');
        const a3Profile = chooseDialogueOption('mask_artisan', 1); // ask about red-lantern undertaker -> clue_undertaker_profile
        const a3MoldBeat = chooseDialogueOption('mask_artisan', 0); // advance to sofia_a3_mold
        const a3Deduct = chooseDialogueOption('mask_artisan', 0);   // complete_act3_mask_deduction -> act_4
        checks.push({
          step: 'act_3',
          ok: !!(
            a3Sofia.ok && a3Profile.ok && st.clueIds.has('clue_undertaker_profile') &&
            a3MoldBeat.ok && !a3MoldBeat.closeDialogue &&
            a3Deduct.ok && a3Deduct.closeDialogue && a3Deduct.feedback &&
            st.clueIds.has('clue_raven_mask_mold') && st.actIndex === 4
          )
        });
        actsCompleted.push('act_3');

        // Ch4: Clara, Florist Violetta Multi-Beat + Conservatory White-Rose Astrolabe -> act_5
        const a4Clara = interactNPC('librarian');
        closeDialogue();
        const a4Florist = interactNPC('florist');
        const a4MotifBeat = chooseDialogueOption('florist', 0); // unlock clue_eb_minor_annotation
        chooseDialogueOption('florist', 1); // finish_violetta_act4
        const a4Anchor = interactWorldAnchor('conservatory_rose_fountain');
        const a4Solve = submitPuzzleInput('rose_mechanism', { sequence: ['autumn', 'frost', 'snow', 'white_rose'] });
        checks.push({
          step: 'act_4',
          ok: !!(
            a4Clara.ok && a4Florist.ok && a4Florist.motif === 'Eb4-Gb4-Bb4-Db5-C5-Bb4' &&
            a4MotifBeat.ok && st.clueIds.has('clue_eb_minor_annotation') &&
            a4Anchor.ok && a4Solve.solved && a4Solve.feedbackPayload &&
            st.clueIds.has('clue_rose_key') && st.clueIds.has('clue_white_rose') && st.actIndex === 5
          )
        });
        actsCompleted.push('act_4');

        // Ch5: Old Abbey & Clockwork Asylum Nocturnal Score Recovery (Candlelight Parchment) -> venetian_fog & act_6
        const a5Anchor = interactWorldAnchor('abbey_asylum_dossier');
        const s0 = submitPuzzleInput('parchment_reader', { seal: '纯黑玻璃' });
        const s1 = submitPuzzleInput('parchment_reader', { seal: '白玫瑰' });
        const s2 = submitPuzzleInput('parchment_reader', { seal: '降E小调六音' });
        checks.push({
          step: 'act_5',
          ok: !!(a5Anchor.ok && !s0.solved && !s1.solved && s2.solved && s2.feedbackPayload && st.clueIds.has('clue_hidden_ink') && st.actIndex === 6)
        });
        actsCompleted.push('act_5');

        // Ch6: Gondola Crossing + Open-Air Chopin Grand Piano Motif -> act_7
        const a6Gond = interactNPC('gondolier');
        closeDialogue();
        const a6Anchor = interactWorldAnchor('chopin_piano_quest');
        const a6Solve = submitPuzzleInput('piano_motif', { notes: ['D#4', 'F#4', 'A#4', 'C#5', 'C5', 'A#4'] });
        checks.push({
          step: 'act_6',
          ok: !!(a6Gond.ok && a6Anchor.ok && a6Solve.solved && a6Solve.feedbackPayload && st.clueIds.has('clue_complete_score') && st.actIndex === 7)
        });
        actsCompleted.push('act_6');

        // Ch7: Hilltop Marble Angel / Keeper Silvia Finale -> moonlit_petals + keepsake_silver_rose_watch + free_roam_epilogue
        const a7Keeper = interactNPC('cemetery_keeper');
        const a7Finale = chooseDialogueOption('cemetery_keeper', 0);
        const finalState = getQuestState();
        checks.push({
          step: 'act_7',
          ok: !!(a7Keeper.ok && a7Finale.ok && a7Finale.finaleTriggered && finalState.completed && st.keepsakeIds.has('keepsake_silver_rose_watch') && finalState.actId === 'free_roam_epilogue')
        });
        actsCompleted.push('act_7');

        closeDialogue();

        const wdVisited = st.flags.weatherVisited.slice();
        const expectedWeather = ['clear_sky', 'thunder_tempest', 'venetian_fog', 'moonlit_petals'];
        const allWeatherVisited = expectedWeather.every((w) => wdVisited.indexOf(w) !== -1);
        checks.push({ step: 'weather_states', ok: allWeatherVisited });

        const passed = checks.every((c) => c.ok);
        return {
          passed: passed,
          totalChapters: TOTAL_CHAPTERS,
          actsCompleted: actsCompleted,
          cluesCollected: finalState.clues.map((c) => c.id),
          keepsakesUnlocked: finalState.keepsakes.map((k) => k.id),
          weatherStatesVisited: wdVisited,
          finalState: finalState,
          checks: checks
        };
      } finally {
        st._inSmokeTest = false;
        N.__questDialogueOpen = false;
      }
    }

    function update(dt, _time, playerPos) {
      if (typeof dt === 'number' && dt > 0) {
        st._simClock += Math.min(0.25, dt);
      } else if (typeof _time === 'number' && Number.isFinite(_time)) {
        st._simClock = Math.max(st._simClock, _time);
      }
      if (st.activeBark && st._simClock >= st._barkExpiryTime) {
        st.activeBark = null;
        N._activeProximityBark = null;
      }
      const appSt = services.state;
      // Story-Mode darkness by act (act 1 city-gate prologue keeps the moon; acts 2-6 storm-dark; act 7 0.8; victory 0)
      const wdDark = services.weatherDirector;
      if (wdDark && typeof wdDark.setStoryAct === 'function') {
        wdDark.setStoryAct(st.actIndex, st.completed || !st.storyModeActive);
      }
      if (appSt && appSt.finaleCutscene) {
        const fc = appSt.finaleCutscene;
        if (fc.active) {
          if (!st.cutsceneActive) {
            st.cutsceneActive = true;
            if (fc.preMode === 'firstperson' || fc.preMode === 'walk') {
              st.cutscenePreMode = fc.preMode;
            }
          }
          st.cutsceneTime = fc.time || 0.0;
        } else if (st.cutsceneActive) {
          const restoreMode = (fc.preMode === 'firstperson' || fc.preMode === 'walk')
            ? fc.preMode
            : st.cutscenePreMode;
          endFinaleCutscene({ restoreMode: restoreMode });
        }
      } else if (st.cutsceneActive && typeof dt === 'number' && dt > 0) {
        st.cutsceneTime += dt;
        if (st.cutsceneTime >= st.cutsceneDuration) {
          endFinaleCutscene({ restoreMode: st.cutscenePreMode });
        }
      }

      if (!playerPos) return;
      _nearestInteractableScratch.anchor = null;
      _nearestInteractableScratch.dist = Infinity;
      const px = playerPos[0];
      const py = playerPos[1];
      const pz = playerPos[2];
      for (let i = 0; i < ANCHOR_DEFS.length; i++) {
        const a = ANCHOR_DEFS[i];
        const isCurrentAct = !st.completed && st.actIndex === a.actIndex;
        const isEpiloguePlayable = !!a.allowInEpilogue && st.completed;
        if (!isCurrentAct && !isEpiloguePlayable) continue;
        const dx = px - a.x;
        const dz = pz - a.z;
        const dy = py - a.y;
        const d = Math.hypot(dx, dz);
        if (d <= a.radius && Math.abs(dy) <= 3.5 && d < _nearestInteractableScratch.dist) {
          _nearestInteractableScratch.dist = d;
          _nearestInteractableScratch.anchor = a;
        }
      }
    }

    const LQA = (N.LANTERN_QA = N.LANTERN_QA || {});
    LQA.forceStoryDark = function (v) {
      const wd = services.weatherDirector;
      if (wd && typeof wd.setStoryDarkness === 'function') return wd.setStoryDarkness(v, { immediate: true });
      return null;
    };
    LQA.clueRevealTest = function (anchorId) {
      let a = null;
      for (let i = 0; i < ANCHOR_DEFS.length; i++) if (ANCHOR_DEFS[i].id === anchorId) { a = ANCHOR_DEFS[i]; break; }
      if (!a) a = findLightClue(anchorId);
      if (!a) return { ok: false, error: 'unknown ' + anchorId };
      const lit = isAnchorLit(a);
      return { ok: true, id: anchorId, revealed: lit, gated: !!LIGHT_GATED_ANCHORS[anchorId] || anchorId.indexOf('lightclue_') === 0, x: a.x, y: a.y, z: a.z, indoor: !!a.indoor };
    };
    LQA.lightGateStats = function () { return Object.assign({}, lightGate); };

    return {
      totalChapters: TOTAL_CHAPTERS,
      CHAPTER_CARDS: CHAPTER_CARDS,
      PIANO_NOTE_TABLE: PIANO_NOTE_TABLE,
      PIANO_TARGET_NOTES: PIANO_TARGET_NOTES,
      CAST_META: CAST_META,
      FINALE_SAFE_POST_POSE: FINALE_SAFE_POST_POSE,
      setServices: setServices,
      update: update,
      getQuestState: getQuestState,
      getChapterCard: getChapterCard,
      getLastFeedback: function () { return st.lastFeedback; },
      getProximityBark: getProximityBark,
      startStoryMode: startStoryMode,
      isCutsceneActive: function () {
        return !!(st.cutsceneActive || (services.state && services.state.finaleCutscene && services.state.finaleCutscene.active));
      },
      setCutsceneActive: setCutsceneActive,
      triggerFinaleCutscene: triggerFinaleCutscene,
      endFinaleCutscene: endFinaleCutscene,
      getFinaleSafePose: function () { return FINALE_SAFE_POST_POSE; },
      resolveSafePlayerSeparation: resolveSafePlayerSeparation,
      getInteractables: getInteractables,
      getNearestInteractable: getNearestInteractable,
      interactWorldAnchor: interactWorldAnchor,
      interactNPC: interactNPC,
      chooseDialogueOption: chooseDialogueOption,
      closeDialogue: closeDialogue,
      getDialogueState: function () { return st.dialogue ? Object.assign({}, st.dialogue) : null; },
      isInDialogueOrPuzzle: function () { return !!(st.dialogue || st.activePuzzleId || st.activePractice); },
      getAvailablePuzzles: getAvailablePuzzles,
      openActivePuzzle: openActivePuzzle,
      openPracticePuzzle: openPracticePuzzle,
      openPianoConcertUI: openPianoConcertUI,
      closeActivePuzzle: closeActivePuzzle,
      submitPuzzleInput: submitPuzzleInput,
      solveCurrentPuzzle: solveCurrentPuzzle,
      solveCurrentActForQA: solveCurrentPuzzle,
      jumpToChapter: jumpToChapter,
      playPianoKey: playPianoKey,
      resetQuest: resetQuest,
      exportSaveState: function () {
        return {
          version: 1,
          actIndex: st.actIndex,
          actId: st.actId,
          completed: !!st.completed,
          storyModeActive: !!st.storyModeActive,
          clueIds: Array.from(st.clueIds || []),
          keepsakeIds: Array.from(st.keepsakeIds || []),
          solvedPuzzles: Object.keys(st.puzzles || {}).filter(function (id) {
            return !!(st.puzzles[id] && st.puzzles[id].solved);
          }),
          flags: {
            act1TalkedGateCaptain: !!st.flags.act1TalkedGateCaptain,
            act1TalkedSacristan: !!st.flags.act1TalkedSacristan,
            act2TalkedWatchmaker: !!st.flags.act2TalkedWatchmaker,
            act3TalkedMaskArtisan: !!st.flags.act3TalkedMaskArtisan,
            act4TalkedClara: !!st.flags.act4TalkedClara,
            act2TalkedArchivist: !!st.flags.act2TalkedArchivist,
            act3TalkedFlorist: !!st.flags.act3TalkedFlorist,
            act4TalkedGondolier: !!st.flags.act4TalkedGondolier,
            act7TalkedKeeper: !!st.flags.act7TalkedKeeper,
            metNpcs: Array.from(st.flags.metNpcs || []),
            talkedByAct: JSON.parse(JSON.stringify(st.flags.talkedByAct || {})),
            weatherVisited: Array.isArray(st.flags.weatherVisited) ? st.flags.weatherVisited.slice() : ['clear_sky']
          }
        };
      },
      importSaveState: function (snap) {
        if (!snap || typeof snap !== 'object') return getQuestState();
        resetQuest({ storyModeActive: snap.storyModeActive !== false });
        const targetAct = Math.max(1, Math.min(TOTAL_CHAPTERS, Number(snap.actIndex) || 1));
        st.actIndex = targetAct;
        st.completed = !!snap.completed;
        st.actId = st.completed ? 'free_roam_epilogue' : ((ACT_DEFINITIONS[targetAct] && ACT_DEFINITIONS[targetAct].actId) || ('act_' + targetAct));
        st.clues = [];
        st.clueIds = new Set();
        if (Array.isArray(snap.clueIds)) {
          for (let i = 0; i < snap.clueIds.length; i++) {
            const cid = snap.clueIds[i];
            const def = CLUE_DEFS[cid];
            if (def && !st.clueIds.has(cid)) {
              st.clueIds.add(cid);
              st.clues.push({
                id: def.id, title: def.title, subtitle: def.subtitle, description: def.description,
                actIndex: def.actIndex, icon: def.icon || CLUE_ICONS[cid] || 'scroll',
                bonus: !!def.bonus, source: def.source, unlockedAt: def.actIndex || targetAct
              });
            }
          }
        }
        st.keepsakes = [];
        st.keepsakeIds = new Set();
        if (Array.isArray(snap.keepsakeIds)) {
          for (let i = 0; i < snap.keepsakeIds.length; i++) {
            const kid = snap.keepsakeIds[i];
            const kdef = KEEPSAKE_DEFS[kid];
            if (kdef && !st.keepsakeIds.has(kid)) {
              st.keepsakeIds.add(kid);
              st.keepsakes.push({
                id: kdef.id, title: kdef.title, subtitle: kdef.subtitle, description: kdef.description,
                actIndex: kdef.actIndex, source: kdef.source, unlockedAt: kdef.actIndex || targetAct
              });
            }
          }
        }
        if (Array.isArray(snap.solvedPuzzles)) {
          for (let i = 0; i < snap.solvedPuzzles.length; i++) {
            const pid = snap.solvedPuzzles[i];
            if (st.puzzles[pid]) st.puzzles[pid].solved = true;
          }
        }
        if (snap.flags && typeof snap.flags === 'object') {
          const f = snap.flags;
          st.flags.act1TalkedGateCaptain = !!f.act1TalkedGateCaptain;
          st.flags.act1TalkedSacristan = !!f.act1TalkedSacristan;
          st.flags.act2TalkedWatchmaker = !!f.act2TalkedWatchmaker;
          st.flags.act3TalkedMaskArtisan = !!f.act3TalkedMaskArtisan;
          st.flags.act4TalkedClara = !!f.act4TalkedClara;
          st.flags.act2TalkedArchivist = !!f.act2TalkedArchivist;
          st.flags.act3TalkedFlorist = !!f.act3TalkedFlorist;
          st.flags.act4TalkedGondolier = !!f.act4TalkedGondolier;
          st.flags.act7TalkedKeeper = !!f.act7TalkedKeeper;
          st.flags.metNpcs = new Set(Array.isArray(f.metNpcs) ? f.metNpcs : []);
          st.flags.talkedByAct = (f.talkedByAct && typeof f.talkedByAct === 'object')
            ? JSON.parse(JSON.stringify(f.talkedByAct))
            : Object.create(null);
          if (Array.isArray(f.weatherVisited) && f.weatherVisited.length > 0) {
            st.flags.weatherVisited = f.weatherVisited.slice();
          }
        }
        const wd = services.weatherDirector;
        if (st.completed) {
          if (wd && typeof wd.setTimeOfDay === 'function') wd.setTimeOfDay('night', { immediate: true });
          if (wd && typeof wd.setWeather === 'function') wd.setWeather('moonlit_petals', { source: 'story', unlock: true, immediate: true });
          if (services.killerAI && typeof services.killerAI.banish === 'function') services.killerAI.banish();
        } else if (st.actIndex < 3) {
          if (wd && typeof wd.setTimeOfDay === 'function') wd.setTimeOfDay('dusk', { immediate: true });
          syncWeatherForAct(st.actIndex);
          if (services.killerAI && typeof services.killerAI.banish === 'function') services.killerAI.banish();
        } else {
          if (wd && typeof wd.setTimeOfDay === 'function') wd.setTimeOfDay('night', { immediate: true });
          syncWeatherForAct(st.actIndex, st.actIndex === 3 ? 'thunder_tempest' : undefined);
        }
        return getQuestState();
      },
      runFullQuestSmokeTest: runFullQuestSmokeTest,
      getAllCastNPCMeta: function () { return CAST_META; }
    };
  }

  N.createQuestStory = createQuestStory;
})();


