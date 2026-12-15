// ===== MODULE: map_nav.js =====
// ============================================================================
// 《十一月的萧邦 · 夜曲》 (Nocturne 3D Open World) — Round 13 AAA Cartography & Nav
// Standalone Venetian Renaissance Cartography, A* Street-Following Routing,
// Top-Right Minimap, Top-Center Compass Bar, Full-Screen Interactive Map,
// [Q] Quest Radar Ping & 3D Guiding Trail Projection.
//
// CRITICAL INVARIANT: ZERO Killer marker, dot, cone, blip, or legend entry
// on ANY map or compass! (Killer's crimson lantern in 3D alleys is his sole tell.)
//
// Public API: window.NOCTURNE.MapNav.create(deps)
// ============================================================================
(function (root) {
  'use strict';

  const NS = (root.NOCTURNE = root.NOCTURNE || {});

  const TWO_PI = Math.PI * 2;
  const HALF_PI = Math.PI * 0.5;
  const DEG2RAD = Math.PI / 180;

  // Offscreen high-DPI cartographic tile covers [-680..+680]m (1360m x 1360m)
  // enclosing all 92 enterable buildings, 256 urban volumes, Grand Canal, 4 Rii,
  // 15 bridges, Via Sacra, Hilltop Cemetery, Harbor Lighthouse & Terraferma.
  const DEFAULT_TILE_SIZE = 2048;
  const TILE_WORLD_HALF = 680.0;
  const TILE_WORLD_SPAN = TILE_WORLD_HALF * 2.0;

  // Full-screen map zoom range & default framing of the Venetian city core
  const FULL_ZOOM_MIN = 0.6;
  const FULL_ZOOM_MAX = 4.0;
  const FULL_BASE_HALF_SPAN = 470.0; // world meters along shorter screen axis at zoom=1.0

  // [Q] Quest Ping defaults
  const DEFAULT_PING_DURATION = 6.0;

  // Authoritative Noctavia District Labels (positioned cleanly clear of landmark medallions!)
  const DISTRICTS = [
    { id: 'city_gate',    name: '北境城门',     sub: 'NORTH GATEHOUSE',         x:    0.0, z: -386.0, tier: 1 },
    { id: 'piazza',       name: '月影主广场',   sub: 'MOONSHADOW PIAZZA',       x:    0.0, z:  -18.0, tier: 1 },
    { id: 'venice_rii',   name: '诺克维亚水巷', sub: 'DUSKTIDE CANAL · CANALI', x: -168.0, z: -116.0, tier: 1 },
    { id: 'mask_quarter', name: '苍月假面水坊', sub: 'MASK ATELIER QUARTER',    x: -242.0, z:  -46.0, tier: 1 },
    { id: 'conservatory', name: '黑玻璃花房',   sub: 'ROSE CONSERVATORY',       x:  -50.0, z: -186.0, tier: 1 },
    { id: 'arsenale',     name: '古船坞双塔',   sub: 'OLD SHIPYARD TOWERS',     x:  268.0, z:   14.0, tier: 1 },
    { id: 'cemetery',     name: '山顶墓园',     sub: 'ELYSIAN CEMETERY',        x:  342.0, z: -382.0, tier: 1 },
    // Secondary Noctavia quarter labels (crisp on full map & medium zoom)
    { id: 'piano_garden', name: '肖邦钢琴亭',   sub: 'CHOPIN ROTUNDA',          x:  152.0, z: -130.0, tier: 2 },
    { id: 'old_abbey',    name: '荒废古修道院', sub: 'ANCIENT ABBEY',           x: -295.0, z: -266.0, tier: 2 },
    { id: 'harbor_pier',  name: '大港海堤灯塔', sub: 'HARBOR · LIGHTHOUSE',     x: -268.0, z:  228.0, tier: 2 },
    { id: 'cypress_woods',name: '黑杉幽谷',     sub: 'CYPRESS HOLLOW',          x:  252.0, z:  126.0, tier: 2 },
    { id: 'lagoon_water', name: '诺克维亚雾湾', sub: 'BAY OF NOCTAVIA',         x:   16.0, z:  162.0, tier: 2, isWater: true }
  ];

  // Secondary notable Noctavia POI vector markers (supplementing the 9 LANDMARKS)
  const EXTRA_POIS = [
    { id: 'poi_cathedral',    name: '圣诺克大教堂',     x:   0.0, z:  -78.8, icon: 'church', buildingId: 'cathedral' },
    { id: 'poi_campanile',    name: '月影钟楼',         x: -28.0, z:  -60.0, icon: 'clock',  buildingId: 'campanile' },
    { id: 'poi_mask_atelier', name: '假面雕刻工坊',     x: -87.6, z:  -31.1, icon: 'mask',   buildingId: 'mask_atelier' },
    { id: 'poi_gondola_dock', name: '黯潮运河渡口码头', x: -158.0, z:  10.0, icon: 'boat',   buildingId: null },
    { id: 'poi_arsenale',     name: '古船坞双塔广场',   x: 210.0, z:   20.0, icon: 'shop',   buildingId: 'arsenale_guildhall' }
  ];

  // Friendly Chinese display names for enterable building kinds / IDs
  const BUILDING_TYPE_LABELS = {
    nave: '圣诺克大教堂',
    watchmaker: '钟表工坊',
    crypt: '山顶墓园陵墓',
    waiting_room: '大港电车候车厅',
    lighthouse_room: '防波堤石灯塔',
    glasshouse: '纯黑玻璃花房',
    abbey_chapel: '荒废古修道院',
    asylum_ward: '发条疗养院',
    guardhouse: '北境城门值班室',
    mask_shop: '诺克维亚假面工坊',
    apothecary: '诺克维亚药房',
    bacaro: '诺克维亚小酒馆',
    bookshop: '旧城书店',
    cafe: '运河咖啡馆',
    music_salon: '古典音乐沙龙',
    library: '旧城图书馆',
    flower_shop: '白玫瑰花店',
    apartment: '诺克维亚水岸宅邸'
  };

  // Via Sacra switchback centerline matching world_geometry.js
  const VIA_SACRA_PTS = [
    [195.0, 0.20, -135.0],
    [258.0, 10.50, -162.0],
    [220.0, 22.00, -238.0],
    [292.0, 32.00, -268.0],
    [314.0, 37.50, -304.0],
    [340.0, 38.00, -330.0]
  ];

  function clamp(v, lo, hi) {
    if (!Number.isFinite(v)) return lo;
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    if (!Number.isFinite(a)) return Number.isFinite(b) ? b : 0.0;
    if (!Number.isFinite(b) || !Number.isFinite(t)) return a;
    return a + (b - a) * t;
  }

  function wrapAngle(a) {
    if (!Number.isFinite(a)) return 0.0;
    return Math.atan2(Math.sin(a), Math.cos(a));
  }

  function landmarkIconKind(id) {
    if (!id) return 'shop';
    if (id === 'city_gate') return 'gate';
    if (id === 'plaza') return 'church';
    if (id === 'piano') return 'piano';
    if (id === 'bridge') return 'boat';
    if (id === 'conservatory') return 'rose';
    if (id === 'abbey') return 'abbey';
    if (id === 'woods') return 'woods';
    if (id === 'cemetery') return 'tomb';
    if (id === 'harbor') return 'boat';
    return 'shop';
  }

  // ==========================================================================
  // CRISP VECTOR ICON RENDERER (Zero Emoji Blur, Retina Sharp at Any Scale)
  // ==========================================================================
  function drawVectorIcon(ctx, kind, x, y, r, strokeColor, fillColor) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = strokeColor;
    ctx.fillStyle = fillColor || strokeColor;
    ctx.lineWidth = Math.max(1.1, r * 0.24);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    switch (kind) {
      case 'church': {
        // Gothic Venetian Cross
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.95);
        ctx.lineTo(0, r * 0.95);
        ctx.moveTo(-r * 0.65, -r * 0.28);
        ctx.lineTo(r * 0.65, -r * 0.28);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -r * 0.28, r * 0.2, 0, TWO_PI);
        ctx.fill();
        break;
      }
      case 'clock': {
        // Campanile Clockface
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.86, 0, TWO_PI);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -r * 0.56);
        ctx.moveTo(0, 0);
        ctx.lineTo(r * 0.44, r * 0.14);
        ctx.stroke();
        break;
      }
      case 'mask': {
        // Venetian Carnival Mask (eyes + sweeping bridge)
        ctx.beginPath();
        ctx.moveTo(-r * 0.92, -r * 0.12);
        ctx.quadraticCurveTo(-r * 0.48, -r * 0.72, 0, -r * 0.34);
        ctx.quadraticCurveTo(r * 0.48, -r * 0.72, r * 0.92, -r * 0.12);
        ctx.quadraticCurveTo(r * 0.78, r * 0.58, 0, r * 0.26);
        ctx.quadraticCurveTo(-r * 0.78, r * 0.58, -r * 0.92, -r * 0.12);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(-r * 0.36, -r * 0.05, r * 0.16, 0, TWO_PI);
        ctx.arc(r * 0.36, -r * 0.05, r * 0.16, 0, TWO_PI);
        ctx.fill();
        break;
      }
      case 'rose': {
        // Stylized White Rose Rosette (4 petals + core)
        for (let k = 0; k < 4; k++) {
          const a = k * HALF_PI + Math.PI * 0.25;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * r * 0.34, Math.sin(a) * r * 0.34, r * 0.42, 0, TWO_PI);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.24, 0, TWO_PI);
        ctx.fill();
        break;
      }
      case 'tomb': {
        // Hilltop Mausoleum / Skull-Tomb Silhouette
        ctx.beginPath();
        ctx.moveTo(-r * 0.68, r * 0.78);
        ctx.lineTo(-r * 0.68, -r * 0.15);
        ctx.arc(0, -r * 0.15, r * 0.68, Math.PI, 0, false);
        ctx.lineTo(r * 0.68, r * 0.78);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.52);
        ctx.lineTo(0, r * 0.42);
        ctx.moveTo(-r * 0.34, -r * 0.12);
        ctx.lineTo(r * 0.34, -r * 0.12);
        ctx.stroke();
        break;
      }
      case 'gate': {
        // Arched Venetian City Gate
        ctx.beginPath();
        ctx.moveTo(-r * 0.85, r * 0.75);
        ctx.lineTo(-r * 0.85, -r * 0.65);
        ctx.lineTo(r * 0.85, -r * 0.65);
        ctx.lineTo(r * 0.85, r * 0.75);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-r * 0.42, r * 0.75);
        ctx.lineTo(-r * 0.42, r * 0.05);
        ctx.arc(0, r * 0.05, r * 0.42, Math.PI, 0, false);
        ctx.lineTo(r * 0.42, r * 0.75);
        ctx.stroke();
        break;
      }
      case 'boat': {
        // Venetian Gondola / Harbor Crescent Hull + Prow
        ctx.beginPath();
        ctx.moveTo(-r * 0.92, r * 0.02);
        ctx.quadraticCurveTo(0, r * 0.96, r * 0.92, -r * 0.18);
        ctx.lineTo(r * 0.66, r * 0.34);
        ctx.quadraticCurveTo(0, r * 0.56, -r * 0.72, r * 0.22);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-r * 0.82, r * 0.78);
        ctx.quadraticCurveTo(0, r * 0.58, r * 0.82, r * 0.78);
        ctx.stroke();
        break;
      }
      case 'piano': {
        // Musical Eighth Note / Grand Piano Symbol
        ctx.beginPath();
        ctx.moveTo(-r * 0.25, r * 0.52);
        ctx.lineTo(-r * 0.25, -r * 0.72);
        ctx.lineTo(r * 0.62, -r * 0.92);
        ctx.lineTo(r * 0.62, r * 0.26);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(-r * 0.45, r * 0.55, r * 0.26, 0, TWO_PI);
        ctx.arc(r * 0.42, r * 0.30, r * 0.26, 0, TWO_PI);
        ctx.fill();
        break;
      }
      case 'abbey': {
        // Pointed Gothic Abbey Arch
        ctx.beginPath();
        ctx.moveTo(-r * 0.68, r * 0.78);
        ctx.lineTo(-r * 0.68, -r * 0.05);
        ctx.quadraticCurveTo(-r * 0.65, -r * 0.75, 0, -r * 0.95);
        ctx.quadraticCurveTo(r * 0.65, -r * 0.75, r * 0.68, -r * 0.05);
        ctx.lineTo(r * 0.68, r * 0.78);
        ctx.closePath();
        ctx.stroke();
        break;
      }
      case 'woods': {
        // Twin Stylized Mediterranean Cypress Trees
        ctx.beginPath();
        ctx.moveTo(-r * 0.35, -r * 0.88);
        ctx.lineTo(-r * 0.78, r * 0.52);
        ctx.lineTo(r * 0.08, r * 0.52);
        ctx.closePath();
        ctx.moveTo(r * 0.38, -r * 0.55);
        ctx.lineTo(0, r * 0.62);
        ctx.lineTo(r * 0.76, r * 0.62);
        ctx.closePath();
        ctx.stroke();
        break;
      }
      case 'shop':
      default: {
        // Venetian Guild / Shop Emblem (chamfered diamond)
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.84);
        ctx.lineTo(r * 0.84, 0);
        ctx.lineTo(0, r * 0.84);
        ctx.lineTo(-r * 0.84, 0);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.24, 0, TWO_PI);
        ctx.fill();
        break;
      }
    }
    ctx.restore();
  }

  // Draw an ornate 8-point Venetian antique compass rose
  function drawCompassRose(ctx, cx, cy, radius, alpha) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = alpha !== undefined ? alpha : 0.65;

    // Outer filigree rings
    ctx.strokeStyle = 'rgba(222, 192, 136, 0.55)';
    ctx.lineWidth = Math.max(0.9, radius * 0.032);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TWO_PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.86, 0, TWO_PI);
    ctx.stroke();

    // Minor diagonal points (NE, SE, SW, NW)
    const minorLen = radius * 0.68;
    const minorBase = radius * 0.14;
    for (let i = 0; i < 4; i++) {
      const a = i * HALF_PI + Math.PI * 0.25;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, -minorLen);
      ctx.lineTo(minorBase, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fillStyle = 'rgba(222, 192, 136, 0.52)';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, -minorLen);
      ctx.lineTo(-minorBase, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fillStyle = 'rgba(130, 108, 72, 0.42)';
      ctx.fill();
      ctx.restore();
    }

    // Major cardinal points (N, E, S, W)
    const majorLen = radius * 0.96;
    const majorBase = radius * 0.19;
    for (let i = 0; i < 4; i++) {
      const a = i * HALF_PI;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, -majorLen);
      ctx.lineTo(majorBase, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fillStyle = i === 0 ? 'rgba(248, 212, 132, 0.92)' : 'rgba(222, 192, 136, 0.72)';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, -majorLen);
      ctx.lineTo(-majorBase, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fillStyle = 'rgba(96, 78, 52, 0.68)';
      ctx.fill();
      ctx.restore();
    }

    // Center gold stud
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.11, 0, TWO_PI);
    ctx.fillStyle = '#f6d49c';
    ctx.fill();

    // Cardinal N glyph
    ctx.fillStyle = 'rgba(248, 220, 156, 0.9)';
    ctx.font = 'bold ' + Math.max(9, Math.round(radius * 0.34)) + 'px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('N', 0, -radius * 1.06);
    ctx.restore();
  }

  // Chamfered Venetian octagonal clipping path inside [x, y, w, h]
  function traceChamferRect(ctx, x, y, w, h, cut) {
    const c = Math.min(cut, w * 0.25, h * 0.25);
    ctx.beginPath();
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + w - c, y);
    ctx.lineTo(x + w, y + c);
    ctx.lineTo(x + w, y + h - c);
    ctx.lineTo(x + w - c, y + h);
    ctx.lineTo(x + c, y + h);
    ctx.lineTo(x, y + h - c);
    ctx.lineTo(x, y + c);
    ctx.closePath();
  }

  // ==========================================================================
  // FACTORY: NOCTURNE.MapNav.create(deps)
  // ==========================================================================
  function create(deps) {
    const d = deps || {};
    const sw = d.staticWorld || null;

    // Resolve world geometry sources cleanly with NOCTURNE global fallbacks
    const getBuildings = () => d.buildings || (sw && sw.buildings) || NS.BUILDINGS || [];
    const getUrbanVolumes = () => d.urbanVolumes || (sw && sw.urbanVolumes) || NS.URBAN_VOLUMES || [];
    const getSkybridges = () => d.skybridges || (sw && sw.skybridges) || NS.SKYBRIDGES || [];
    const getSottoporteghi = () => d.sottoporteghi || (sw && sw.sottoporteghi) || NS.SOTTOPORTEGHI || [];
    const getAlleyCorridors = () => d.alleyCorridors || (sw && sw.alleyCorridors) || NS.ALLEY_CORRIDORS || [];
    const getBridges = () => d.bridges || (sw && sw.bridges) || NS.BRIDGES || [];
    const getVenetianRii = () => d.venetianRii || (sw && sw.venetianRii) || NS.VENETIAN_RII || [];
    const getRioBridges = () => d.rioBridges || (sw && sw.rioBridges) || NS.RIO_BRIDGES || [];
    const getLandmarks = () => d.landmarks || NS.LANDMARKS || [];
    const getNavGraph = () => d.navGraph || NS.NAV_GRAPH || { nodes: [], edges: [] };
    const getWorldBounds = () => d.worldBounds || NS.WORLD_BOUNDS || 840;

    const canalCenterXFn = d.canalCenterX || NS.canalCenterX || ((z) => -135.0 - 24.0 * Math.sin(z * 0.008) - 0.0004 * z * z);
    const canalHalfWidthFn = d.canalHalfWidth || NS.canalHalfWidth || ((z) => {
      const t = clamp((z - 220.0) / 100.0, 0, 1);
      return 13.5 + (t * t * (3 - 2 * t)) * 14.0;
    });
    const seaEdgeZFn = d.seaEdgeZ || NS.seaEdgeZ || ((x) => {
      if (x <= -195.0) return 328.0;
      if (x < -70.0) {
        const t = clamp((x + 195.0) / 125.0, 0, 1);
        return lerp(328.0, 88.0, t * t * (3 - 2 * t));
      }
      if (x <= 95.0) return 88.0;
      if (x < 165.0) {
        const t = clamp((x - 95.0) / 70.0, 0, 1);
        return lerp(88.0, 328.0, t * t * (3 - 2 * t));
      }
      return 328.0;
    });
    const getWalkableHeightFn = d.getWalkableHeight || NS.getWalkableHeight || (() => 0.2);
    const getTramPoseFn = d.getTramPose || NS.getTramPose || null;
    const buildingLocalToWorldFn = d.buildingLocalToWorld || NS.buildingLocalToWorld || ((b, lx, ly, lz) => {
      const sy = Math.sin(b.yaw || 0), cy = Math.cos(b.yaw || 0);
      return [
        b.cx + lx * cy + lz * sy,
        (b.floorY || 0) + ly,
        b.cz + lx * sy - lz * cy
      ];
    });
    const worldToBuildingLocalFn = d.worldToBuildingLocal || NS.worldToBuildingLocal || ((b, wx, wy, wz) => {
      const sy = Math.sin(b.yaw || 0), cy = Math.cos(b.yaw || 0);
      const dx = wx - b.cx, dz = wz - b.cz;
      return [
        dx * cy + dz * sy,
        wy - (b.floorY || 0),
        dx * sy - dz * cy
      ];
    });

    const tileSize = clamp(Math.round(d.tileSize || DEFAULT_TILE_SIZE), 512, 4096);
    const minimapShape = d.minimapShape === 'circle' ? 'circle' : 'chamfer';
    const createCanvasFn = typeof d.createCanvas === 'function'
      ? d.createCanvas
      : (w, h) => {
          if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
            const c = document.createElement('canvas');
            c.width = w;
            c.height = h;
            return c;
          }
          if (typeof OffscreenCanvas !== 'undefined') {
            return new OffscreenCanvas(w, h);
          }
          return null;
        };

    // ========================================================================
    // PRECOMPUTED BUILDING GEOMETRY CACHE (Zero Per-Frame Trig!)
    // ========================================================================
    let _bldgCache = [];
    let _bldgById = Object.create(null);
    let _bldgSourceLen = -1;

    function ensureBuildingCache() {
      const bldgs = getBuildings();
      if (_bldgSourceLen === bldgs.length && _bldgCache.length === bldgs.length) return;
      _bldgSourceLen = bldgs.length;
      _bldgCache = new Array(bldgs.length);
      _bldgById = Object.create(null);

      for (let i = 0; i < bldgs.length; i++) {
        const b = bldgs[i];
        const hw = b.width * 0.5;
        const hd = b.depth * 0.5;
        const c0 = buildingLocalToWorldFn(b, -hw, 0,  hd);
        const c1 = buildingLocalToWorldFn(b,  hw, 0,  hd);
        const c2 = buildingLocalToWorldFn(b,  hw, 0, -hd);
        const c3 = buildingLocalToWorldFn(b, -hw, 0, -hd);
        const r0 = buildingLocalToWorldFn(b, -hw, 0, 0);
        const r1 = buildingLocalToWorldFn(b,  hw, 0, 0);

        const doors = [];
        const rawDoors = Array.isArray(b.doors) ? b.doors : [];
        for (let di = 0; di < rawDoors.length; di++) {
          const dr = rawDoors[di];
          const dw = dr.width || 1.4;
          const pL = buildingLocalToWorldFn(b, (dr.lx || 0) - dw * 0.5, 0, hd);
          const pR = buildingLocalToWorldFn(b, (dr.lx || 0) + dw * 0.5, 0, hd);
          const pMid = buildingLocalToWorldFn(b, dr.lx || 0, 0, hd);
          const pOut = buildingLocalToWorldFn(b, dr.lx || 0, 0, hd + 2.2);
          const pIn = buildingLocalToWorldFn(b, dr.lx || 0, 0, hd - 1.6);
          const ox = pOut[0] - pMid[0], oz = pOut[2] - pMid[2];
          const olen = Math.hypot(ox, oz) || 1;
          doors.push({
            id: dr.id,
            lx: dr.lx || 0,
            width: dw,
            ax: pL[0], az: pL[2],
            bx: pR[0], bz: pR[2],
            cx: pMid[0], cz: pMid[2],
            outX: pOut[0], outZ: pOut[2],
            inX: pIn[0], inZ: pIn[2],
            nx: ox / olen, nz: oz / olen
          });
        }

        const primaryDoor = doors.length > 0 ? doors[0] : null;
        const rec = {
          b,
          id: b.id,
          label: BUILDING_TYPE_LABELS[b.interiorType] || b.id,
          kind: b.kind || 'palazzo',
          interiorType: b.interiorType || 'apartment',
          cx: b.cx,
          cz: b.cz,
          floorY: b.floorY || 0,
          width: b.width,
          depth: b.depth,
          hw,
          hd,
          wt: b.wallThickness || 0.5,
          yaw: b.yaw || 0,
          radius: Math.hypot(hw, hd) + 0.8,
          corners: [
            [c0[0], c0[2]],
            [c1[0], c1[2]],
            [c2[0], c2[2]],
            [c3[0], c3[2]]
          ],
          ridgeA: [r0[0], r0[2]],
          ridgeB: [r1[0], r1[2]],
          doors,
          primaryDoor
        };
        _bldgCache[i] = rec;
        _bldgById[b.id] = rec;
      }
    }

    function findContainingBuilding(wx, wz) {
      ensureBuildingCache();
      for (let i = 0; i < _bldgCache.length; i++) {
        const rec = _bldgCache[i];
        if (Math.abs(wx - rec.cx) > rec.radius || Math.abs(wz - rec.cz) > rec.radius) continue;
        const loc = worldToBuildingLocalFn(rec.b, wx, rec.floorY, wz);
        if (Math.abs(loc[0]) <= rec.hw + 0.25 && Math.abs(loc[2]) <= rec.hd + 0.25) {
          return rec;
        }
      }
      return null;
    }

    // ========================================================================
    // WATER & BRIDGE PREDICATES (Ensures A* Never Cuts Across Open Water!)
    // ========================================================================
    function isPointOnBridgeOrCauseway(x, z) {
      const bridges = getBridges();
      for (let i = 0; i < bridges.length; i++) {
        const b = bridges[i];
        if (Math.abs(z - b.z) <= b.halfWidth + 1.2 && Math.abs(x - b.cx) <= b.halfSpan + 2.0) {
          return true;
        }
      }
      const rioBridges = getRioBridges();
      for (let i = 0; i < rioBridges.length; i++) {
        const b = rioBridges[i];
        const along = b.dir === 'ns' ? Math.abs(z - b.cz) : Math.abs(x - b.cx);
        const across = b.dir === 'ns' ? Math.abs(x - b.cx) : Math.abs(z - b.cz);
        if (across <= b.halfWidth + 1.2 && along <= b.halfSpan + 1.6) {
          return true;
        }
      }
      // Harbor timber wharf + breakwater stone causeway to lighthouse (-202,318)->(-145,355)
      if (x >= -230 && x <= -194 && z >= 300 && z <= 326) return true;
      if (Math.hypot(x + 145.0, z - 355.0) <= 9.0) return true;
      const ax = -202.0, az = 318.0, dx = 57.0, dz = 37.0, len2 = dx * dx + dz * dz;
      const t = ((x - ax) * dx + (z - az) * dz) / len2;
      if (t >= -0.05 && t <= 1.05) {
        const px = ax + dx * clamp(t, 0, 1);
        const pz = az + dz * clamp(t, 0, 1);
        if (Math.hypot(x - px, z - pz) <= 3.5) return true;
      }
      return false;
    }

    function isPointInOpenWater(x, z) {
      if (isPointOnBridgeOrCauseway(x, z)) return false;
      // Grand Canal
      if (z >= -786.0 && z <= 338.0) {
        const ccx = canalCenterXFn(z);
        const chw = canalHalfWidthFn(z);
        if (Math.abs(x - ccx) < chw - 0.6) return true;
      }
      // 4 Venetian Rii
      const rii = getVenetianRii();
      for (let i = 0; i < rii.length; i++) {
        const r = rii[i];
        if (r.dir === 'ew') {
          if (x >= r.min && x <= r.max && Math.abs(z - r.coord) < r.halfW - 0.2) return true;
        } else {
          if (z >= r.min && z <= r.max && Math.abs(x - r.coord) < r.halfW - 0.2) return true;
        }
      }
      // Open Southern Venetian Lagoon
      if (z > seaEdgeZFn(x) + 1.4) return true;
      return false;
    }

    function segmentCrossesOpenWater(x0, z0, x1, z1) {
      const dist = Math.hypot(x1 - x0, z1 - z0);
      if (dist < 1.5) return false;
      const steps = clamp(Math.ceil(dist / 3.8), 3, 24);
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        if (isPointInOpenWater(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)) return true;
      }
      return false;
    }

    // ========================================================================
    // PRE-ALLOCATED ZERO-GC A* PATHFINDER OVER NAV_GRAPH
    // ========================================================================
    let _navNodes = [];
    let _navAdj = [];
    let _navNodeCount = -1;
    let _navEdgeCount = -1;

    // Typed-array A* scratch buffers (resized only if NAV_GRAPH grows)
    let _gScore = new Float32Array(0);
    let _fScore = new Float32Array(0);
    let _parentIdx = new Int32Array(0);
    let _closedStamp = new Int32Array(0);
    let _openStamp = new Int32Array(0);
    let _heapNode = new Int32Array(0);
    let _heapF = new Float32Array(0);
    let _searchStamp = 1;

    // Candidate connector scratch arrays (zero allocation per search)
    const MAX_CONNECT = 8;
    const _startCandIdx = new Int32Array(MAX_CONNECT);
    const _startCandCost = new Float32Array(MAX_CONNECT);
    const _goalCandIdx = new Int32Array(MAX_CONNECT);
    const _goalCandCost = new Float32Array(MAX_CONNECT);
    let _goalPenaltyByNode = new Float32Array(0);
    let _goalStampByNode = new Int32Array(0);

    // Pre-allocated path polyline pools
    const MAX_PATH_PTS = 256;
    const _fullPathPts = [];
    const _prunedPathPts = [];
    for (let i = 0; i < MAX_PATH_PTS; i++) {
      _fullPathPts.push({ x: 0, y: 0, z: 0 });
      _prunedPathPts.push({ x: 0, y: 0, z: 0 });
    }
    let _fullPathLen = 0;
    let _prunedPathLen = 0;

    // Reusable view array for getCurrentPath()
    const _publicPathView = [];

    // Pre-allocated Catmull-Rom 3D guiding trail pool (zero GC!)
    const MAX_TRAIL_PTS = 96;
    const _trailPool = [];
    for (let i = 0; i < MAX_TRAIL_PTS; i++) {
      _trailPool.push({ x: 0, y: 0, z: 0, t: 0, alpha: 0 });
    }
    const _trailOut = [];
    _trailOut.alpha = 0;

    function ensureNavGraph() {
      const ng = getNavGraph();
      const nodes = (ng && Array.isArray(ng.nodes)) ? ng.nodes : [];
      const edges = (ng && Array.isArray(ng.edges)) ? ng.edges : [];
      if (nodes.length === _navNodeCount && edges.length === _navEdgeCount) return;

      _navNodeCount = nodes.length;
      _navEdgeCount = edges.length;
      _navNodes = new Array(nodes.length);
      _navAdj = new Array(nodes.length);
      const idToIdx = Object.create(null);

      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        _navNodes[i] = {
          id: n.id,
          x: n.x,
          y: Number.isFinite(n.y) ? n.y : getWalkableHeightFn(n.x, n.z),
          z: n.z,
          district: n.district || ''
        };
        _navAdj[i] = [];
        idToIdx[n.id] = i;
      }

      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        const a = idToIdx[e[0]];
        const b = idToIdx[e[1]];
        if (a === undefined || b === undefined || a === b) continue;
        const na = _navNodes[a], nb = _navNodes[b];
        const dx = nb.x - na.x, dz = nb.z - na.z, dy = nb.y - na.y;
        const cost = Math.hypot(dx, dz) + Math.abs(dy) * 0.45;
        _navAdj[a].push(b, cost);
        _navAdj[b].push(a, cost);
      }

      const cap = Math.max(16, nodes.length + 4);
      _gScore = new Float32Array(cap);
      _fScore = new Float32Array(cap);
      _parentIdx = new Int32Array(cap);
      _closedStamp = new Int32Array(cap);
      _openStamp = new Int32Array(cap);
      _heapNode = new Int32Array(cap * 4);
      _heapF = new Float32Array(cap * 4);
      _goalPenaltyByNode = new Float32Array(cap);
      _goalStampByNode = new Int32Array(cap);
    }

    function findTopNavCandidates(x, z, outIdx, outCost) {
      let count = 0;
      const nLen = _navNodes.length;
      for (let i = 0; i < nLen; i++) {
        const nd = _navNodes[i];
        const dist = Math.hypot(nd.x - x, nd.z - z);
        // Insertion into sorted top-K (by raw distance first, then penalize water)
        let score = dist;
        if (count < MAX_CONNECT || score < outCost[count - 1]) {
          if (segmentCrossesOpenWater(x, z, nd.x, nd.z)) {
            score += 650.0;
          }
          if (count < MAX_CONNECT || score < outCost[count - 1]) {
            let pos = count < MAX_CONNECT ? count : MAX_CONNECT - 1;
            if (count < MAX_CONNECT) count++;
            while (pos > 0 && score < outCost[pos - 1]) {
              outCost[pos] = outCost[pos - 1];
              outIdx[pos] = outIdx[pos - 1];
              pos--;
            }
            outCost[pos] = score;
            outIdx[pos] = i;
          }
        }
      }
      return count;
    }

    function pushFullPoint(x, y, z) {
      if (_fullPathLen >= MAX_PATH_PTS) return;
      if (_fullPathLen > 0) {
        const prev = _fullPathPts[_fullPathLen - 1];
        if (Math.hypot(x - prev.x, z - prev.z) < 0.35 && Math.abs(y - prev.y) < 0.35) return;
      }
      const p = _fullPathPts[_fullPathLen++];
      p.x = x;
      p.y = y;
      p.z = z;
    }

    // Temporary backtrack indices array (reused)
    const _revIdxBuf = new Int32Array(512);

    function computeAStarRoute(sx, sy, sz, gx, gy, gz, startBldgId) {
      ensureNavGraph();
      ensureBuildingCache();
      _fullPathLen = 0;

      const totalDirectDist = Math.hypot(gx - sx, gz - sz);
      const startRec = startBldgId ? _bldgById[startBldgId] : findContainingBuilding(sx, sz);
      const goalRec = findContainingBuilding(gx, gz);

      // Same building or very close unobstructed direct segment
      if (startRec && goalRec && startRec.id === goalRec.id) {
        pushFullPoint(sx, sy, sz);
        pushFullPoint(gx, gy, gz);
        return;
      }

      // Compute outdoor street entry/exit anchors if start or goal is inside an enterable building
      let effSX = sx, effSY = sy, effSZ = sz;
      let effGX = gx, effGY = gy, effGZ = gz;
      let hasStartDoor = false;
      let hasGoalDoor = false;
      let sDoorMidX = sx, sDoorMidZ = sz;
      let gDoorMidX = gx, gDoorMidZ = gz;

      if (startRec && startRec.primaryDoor) {
        hasStartDoor = true;
        sDoorMidX = startRec.primaryDoor.cx;
        sDoorMidZ = startRec.primaryDoor.cz;
        effSX = startRec.primaryDoor.outX;
        effSZ = startRec.primaryDoor.outZ;
        effSY = getWalkableHeightFn(effSX, effSZ, sy);
      }
      if (goalRec && goalRec.primaryDoor) {
        hasGoalDoor = true;
        gDoorMidX = goalRec.primaryDoor.cx;
        gDoorMidZ = goalRec.primaryDoor.cz;
        effGX = goalRec.primaryDoor.outX;
        effGZ = goalRec.primaryDoor.outZ;
        effGY = getWalkableHeightFn(effGX, effGZ, gy);
      }

      const effDist = Math.hypot(effGX - effSX, effGZ - effSZ);
      if (
        _navNodes.length === 0 ||
        (effDist < 22.0 && !segmentCrossesOpenWater(effSX, effSZ, effGX, effGZ))
      ) {
        pushFullPoint(sx, sy, sz);
        if (hasStartDoor) {
          pushFullPoint(sDoorMidX, sy, sDoorMidZ);
          pushFullPoint(effSX, effSY, effSZ);
        }
        if (hasGoalDoor) {
          pushFullPoint(effGX, effGY, effGZ);
          pushFullPoint(gDoorMidX, gy, gDoorMidZ);
        }
        pushFullPoint(gx, gy, gz);
        return;
      }

      // Connect virtual start & goal to top-K non-water-crossing NAV_GRAPH nodes
      const sCount = findTopNavCandidates(effSX, effSZ, _startCandIdx, _startCandCost);
      const gCount = findTopNavCandidates(effGX, effGZ, _goalCandIdx, _goalCandCost);

      if (sCount === 0 || gCount === 0) {
        pushFullPoint(sx, sy, sz);
        pushFullPoint(gx, gy, gz);
        return;
      }

      _searchStamp++;
      if (_searchStamp >= 0x7ffffff0) {
        _closedStamp.fill(0);
        _openStamp.fill(0);
        _goalStampByNode.fill(0);
        _searchStamp = 1;
      }
      const stamp = _searchStamp;

      for (let i = 0; i < gCount; i++) {
        const gi = _goalCandIdx[i];
        _goalStampByNode[gi] = stamp;
        _goalPenaltyByNode[gi] = _goalCandCost[i];
      }

      // Binary min-heap A* (virtual goal is reached with total cost g[u] + goalCost[u])
      let heapSize = 0;
      const heapPush = (node, f) => {
        if (heapSize >= _heapNode.length) return;
        let idx = heapSize++;
        _heapNode[idx] = node;
        _heapF[idx] = f;
        while (idx > 0) {
          const p = (idx - 1) >> 1;
          if (_heapF[p] <= _heapF[idx]) break;
          const tn = _heapNode[p]; _heapNode[p] = _heapNode[idx]; _heapNode[idx] = tn;
          const tf = _heapF[p]; _heapF[p] = _heapF[idx]; _heapF[idx] = tf;
          idx = p;
        }
      };

      const heapPop = () => {
        const top = _heapNode[0];
        heapSize--;
        if (heapSize > 0) {
          _heapNode[0] = _heapNode[heapSize];
          _heapF[0] = _heapF[heapSize];
          let idx = 0;
          while (true) {
            const l = (idx << 1) + 1;
            const r = l + 1;
            let best = idx;
            if (l < heapSize && _heapF[l] < _heapF[best]) best = l;
            if (r < heapSize && _heapF[r] < _heapF[best]) best = r;
            if (best === idx) break;
            const tn = _heapNode[idx]; _heapNode[idx] = _heapNode[best]; _heapNode[best] = tn;
            const tf = _heapF[idx]; _heapF[idx] = _heapF[best]; _heapF[best] = tf;
            idx = best;
          }
        }
        return top;
      };

      for (let i = 0; i < sCount; i++) {
        const si = _startCandIdx[i];
        const sc = _startCandCost[i];
        const nd = _navNodes[si];
        const h = Math.hypot(effGX - nd.x, effGZ - nd.z);
        _gScore[si] = sc;
        _fScore[si] = sc + h;
        _parentIdx[si] = -1;
        _openStamp[si] = stamp;
        heapPush(si, sc + h);
      }

      let bestGoalNode = -1;
      let bestGoalTotal = Infinity;

      while (heapSize > 0) {
        const u = heapPop();
        if (_closedStamp[u] === stamp) continue;
        if (_fScore[u] >= bestGoalTotal) break;
        _closedStamp[u] = stamp;

        if (_goalStampByNode[u] === stamp) {
          const candTotal = _gScore[u] + _goalPenaltyByNode[u];
          if (candTotal < bestGoalTotal) {
            bestGoalTotal = candTotal;
            bestGoalNode = u;
          }
        }

        const adj = _navAdj[u];
        const gu = _gScore[u];
        for (let i = 0; i < adj.length; i += 2) {
          const v = adj[i];
          if (_closedStamp[v] === stamp) continue;
          const w = adj[i + 1];
          const ng = gu + w;
          if (_openStamp[v] !== stamp || ng < _gScore[v]) {
            _openStamp[v] = stamp;
            _gScore[v] = ng;
            _parentIdx[v] = u;
            const nv = _navNodes[v];
            const nf = ng + Math.hypot(effGX - nv.x, effGZ - nv.z);
            _fScore[v] = nf;
            heapPush(v, nf);
          }
        }
      }

      // Assemble final street-following world polyline
      pushFullPoint(sx, sy, sz);
      if (hasStartDoor) {
        pushFullPoint(sDoorMidX, sy, sDoorMidZ);
        pushFullPoint(effSX, effSY, effSZ);
      }

      if (bestGoalNode !== -1 && (bestGoalTotal < totalDirectDist + 520.0 || segmentCrossesOpenWater(effSX, effSZ, effGX, effGZ))) {
        let revLen = 0;
        let cur = bestGoalNode;
        while (cur !== -1 && revLen < _revIdxBuf.length) {
          _revIdxBuf[revLen++] = cur;
          cur = _parentIdx[cur];
        }
        // Skip first nav node if backtracking away from second nav node without water crossing
        let startFrom = revLen - 1;
        if (revLen >= 2) {
          const n0 = _navNodes[_revIdxBuf[revLen - 1]];
          const n1 = _navNodes[_revIdxBuf[revLen - 2]];
          const d01 = Math.hypot(n1.x - n0.x, n1.z - n0.z);
          const ds1 = Math.hypot(n1.x - effSX, n1.z - effSZ);
          const ds0 = Math.hypot(n0.x - effSX, n0.z - effSZ);
          if (ds1 < d01 && ds0 < 28.0 && !segmentCrossesOpenWater(effSX, effSZ, n1.x, n1.z)) {
            startFrom = revLen - 2;
          }
        }
        // Skip last nav node if overshooting past goal
        let endAt = 0;
        if (startFrom >= 1) {
          const nLast = _navNodes[_revIdxBuf[0]];
          const nPrev = _navNodes[_revIdxBuf[1]];
          const dpL = Math.hypot(nLast.x - nPrev.x, nLast.z - nPrev.z);
          const dgP = Math.hypot(effGX - nPrev.x, effGZ - nPrev.z);
          const dgL = Math.hypot(effGX - nLast.x, effGZ - nLast.z);
          if (dgP < dpL && dgL < 28.0 && !segmentCrossesOpenWater(nPrev.x, nPrev.z, effGX, effGZ)) {
            endAt = 1;
          }
        }
        for (let i = startFrom; i >= endAt; i--) {
          const nd = _navNodes[_revIdxBuf[i]];
          pushFullPoint(nd.x, nd.y, nd.z);
        }
      }

      if (hasGoalDoor) {
        pushFullPoint(effGX, effGY, effGZ);
        pushFullPoint(gDoorMidX, gy, gDoorMidZ);
      }
      pushFullPoint(gx, gy, gz);
    }

    // Smoothly prune passed waypoints as the player walks along _fullPathPts
    let _lastPruneDist = 0;

    function updatePrunedPath(px, py, pz) {
      _prunedPathLen = 0;
      _lastPruneDist = 0;
      if (_fullPathLen === 0) return;
      if (_fullPathLen === 1) {
        const dst = _prunedPathPts[0];
        dst.x = _fullPathPts[0].x;
        dst.y = _fullPathPts[0].y;
        dst.z = _fullPathPts[0].z;
        _prunedPathLen = 1;
        return;
      }

      // Scan all remaining segments so walking / riding tram smoothly prunes passed vertices
      let bestSeg = 0;
      let bestDist2 = Infinity;
      let bestT = 0;
      const segCount = _fullPathLen - 1;

      for (let i = 0; i < segCount; i++) {
        const a = _fullPathPts[i], b = _fullPathPts[i + 1];
        const dx = b.x - a.x, dz = b.z - a.z;
        const len2 = dx * dx + dz * dz;
        const t = len2 > 1e-4 ? clamp(((px - a.x) * dx + (pz - a.z) * dz) / len2, 0, 1) : 0;
        const cx = a.x + dx * t, cz = a.z + dz * t;
        const d2 = (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
        // Prefer later segment on near-ties so path never snaps backward
        if (d2 <= bestDist2 + 0.25) {
          bestDist2 = d2;
          bestSeg = i;
          bestT = t;
        }
      }
      _lastPruneDist = Math.sqrt(bestDist2);

      // Start pruned route right at player position
      const p0 = _prunedPathPts[_prunedPathLen++];
      p0.x = px;
      p0.y = py;
      p0.z = pz;

      // Advance past vertices already traversed
      let startIdx = bestSeg + 1;
      if (bestT > 0.88 && startIdx + 1 < _fullPathLen) {
        startIdx++;
      }
      for (let i = startIdx; i < _fullPathLen && _prunedPathLen < MAX_PATH_PTS; i++) {
        const src = _fullPathPts[i];
        const dst = _prunedPathPts[_prunedPathLen++];
        dst.x = src.x;
        dst.y = src.y;
        dst.z = src.z;
      }
    }

    // Build smooth Catmull-Rom 3D guiding trail waypoints (y = ground + 0.95m)
    function rebuildGuidingTrail(alpha, maxTrailDist) {
      _trailOut.length = 0;
      _trailOut.alpha = alpha;
      if (alpha <= 0.001 || _prunedPathLen < 2) return _trailOut;

      const capDist = maxTrailDist || 96.0;
      const stepDist = 2.4;
      let accDist = 0;
      let outCount = 0;

      const sampleCatmull = (p0, p1, p2, p3, t) => {
        const t2 = t * t;
        const t3 = t2 * t;
        return 0.5 * (
          (2 * p1) +
          (-p0 + p2) * t +
          (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
          (-p0 + 3 * p1 - 3 * p2 + p3) * t3
        );
      };

      // Emit smooth points starting ~1.4m ahead of player so trail doesn't obscure 1P camera
      for (let seg = 0; seg < _prunedPathLen - 1 && outCount < MAX_TRAIL_PTS && accDist < capDist; seg++) {
        const p0 = _prunedPathPts[Math.max(0, seg - 1)];
        const p1 = _prunedPathPts[seg];
        const p2 = _prunedPathPts[seg + 1];
        const p3 = _prunedPathPts[Math.min(_prunedPathLen - 1, seg + 2)];
        const segLen = Math.hypot(p2.x - p1.x, p2.z - p1.z);
        if (segLen < 0.25) continue;
        const subSteps = Math.max(1, Math.ceil(segLen / stepDist));
        for (let s = (seg === 0 ? 1 : 0); s <= subSteps && outCount < MAX_TRAIL_PTS; s++) {
          if (seg > 0 && s === 0) continue;
          const u = s / subSteps;
          const x = sampleCatmull(p0.x, p1.x, p2.x, p3.x, u);
          const z = sampleCatmull(p0.z, p1.z, p2.z, p3.z, u);
          const refY = lerp(p1.y, p2.y, u);
          const segStepD = (segLen / subSteps);
          accDist += segStepD;
          if (accDist < 1.2) continue;
          if (accDist > capDist) break;
          const groundY = getWalkableHeightFn(x, z, refY);
          const safeGround = Number.isFinite(groundY) ? groundY : refY;
          const pt = _trailPool[outCount];
          pt.x = x;
          pt.y = safeGround + 0.95;
          pt.z = z;
          pt.t = clamp(accDist / capDist, 0, 1);
          // Graceful taper at start and far tail of ribbon
          const headFade = clamp((accDist - 1.2) / 3.5, 0, 1);
          const tailFade = 1.0 - clamp((accDist - capDist * 0.72) / (capDist * 0.28), 0, 1);
          pt.alpha = alpha * headFade * tailFade;
          _trailOut.push(pt);
          outCount++;
        }
      }

      // Ensure final point lands cleanly near short targets (< capDist)
      if (_prunedPathLen >= 2 && accDist <= capDist && outCount > 0 && outCount < MAX_TRAIL_PTS) {
        const last = _prunedPathPts[_prunedPathLen - 1];
        const prev = _trailOut[outCount - 1];
        if (Math.hypot(last.x - prev.x, last.z - prev.z) > 1.2) {
          const gY = getWalkableHeightFn(last.x, last.z, last.y);
          const pt = _trailPool[outCount];
          pt.x = last.x;
          pt.y = (Number.isFinite(gY) ? gY : last.y) + 0.95;
          pt.z = last.z;
          pt.t = 1.0;
          pt.alpha = alpha;
          _trailOut.push(pt);
        }
      }
      return _trailOut;
    }

    // ========================================================================
    // HIGH-DPI OFFSCREEN VENETIAN CARTOGRAPHY TILE BAKER
    // ========================================================================
    let _tileCanvas = null;
    let _tileDirty = true;
    let _tileReady = false;
    let _tileBakeMs = 0;

    function worldToTileX(wx) {
      return ((wx + TILE_WORLD_HALF) / TILE_WORLD_SPAN) * tileSize;
    }

    function worldToTileY(wz) {
      return ((wz + TILE_WORLD_HALF) / TILE_WORLD_SPAN) * tileSize;
    }

    function bakeCartographyTile() {
      if (!_tileDirty && _tileReady) return;
      ensureBuildingCache();

      if (!_tileCanvas) {
        _tileCanvas = createCanvasFn(tileSize, tileSize);
      }
      if (!_tileCanvas || typeof _tileCanvas.getContext !== 'function') {
        _tileDirty = false;
        _tileReady = false;
        return;
      }

      const ctx = _tileCanvas.getContext('2d');
      if (!ctx) {
        _tileDirty = false;
        _tileReady = false;
        return;
      }

      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const S = tileSize;
      const pxPerM = S / TILE_WORLD_SPAN;
      const toX = worldToTileX;
      const toY = worldToTileY;

      // 1. Warm Antique Venetian Parchment-Slate Landmass Base (uniform outer edge for seamless tiling)
      ctx.fillStyle = '#2d2720';
      ctx.fillRect(0, 0, S, S);
      const landGrad = ctx.createRadialGradient(S * 0.48, S * 0.46, S * 0.04, S * 0.5, S * 0.5, S * 0.50);
      landGrad.addColorStop(0, '#463d31');
      landGrad.addColorStop(0.62, '#383127');
      landGrad.addColorStop(1, '#2d2720');
      ctx.fillStyle = landGrad;
      ctx.fillRect(0, 0, S, S);

      // Subtle engraved antique vellum grain lines (no visible circular discs!)
      ctx.save();
      ctx.strokeStyle = 'rgba(218, 194, 152, 0.025)';
      ctx.lineWidth = 1.0;
      for (let gy = 24; gy < S; gy += 36) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(S, gy);
        ctx.stroke();
      }
      ctx.restore();

      // 2. Whispering Cypress Woods (SE) — dark Venetian pine-olive canopy wash
      {
        const wx = toX(245), wy = toY(185);
        const woodsG = ctx.createRadialGradient(wx, wy, 18 * pxPerM, wx, wy, 118 * pxPerM);
        woodsG.addColorStop(0, 'rgba(30, 52, 39, 0.85)');
        woodsG.addColorStop(0.65, 'rgba(33, 52, 41, 0.52)');
        woodsG.addColorStop(1, 'rgba(33, 52, 41, 0)');
        ctx.fillStyle = woodsG;
        ctx.beginPath();
        ctx.arc(wx, wy, 118 * pxPerM, 0, TWO_PI);
        ctx.fill();

        // Delicate ink-drawn cypress dots in the forest clearing perimeter
        ctx.fillStyle = 'rgba(54, 86, 62, 0.55)';
        for (let i = 0; i < 64; i++) {
          const ang = i * 2.39996;
          const rad = 24 + Math.sqrt(i / 64) * 76;
          const tx = 245 + Math.cos(ang) * rad;
          const tz = 185 + Math.sin(ang) * rad;
          if (tz > seaEdgeZFn(tx) - 8) continue;
          ctx.beginPath();
          ctx.arc(toX(tx), toY(tz), (1.7 + (i % 3) * 0.5) * pxPerM, 0, TWO_PI);
          ctx.fill();
        }
      }

      // 3. NE Elysium Hilltop Cemetery Topographic Elevation Contours (+38m hill)
      {
        const hx = toX(340), hy = toY(-330);
        const hillG = ctx.createRadialGradient(hx, hy, 22 * pxPerM, hx, hy, 170 * pxPerM);
        hillG.addColorStop(0, 'rgba(92, 78, 60, 0.58)');
        hillG.addColorStop(0.55, 'rgba(72, 60, 46, 0.30)');
        hillG.addColorStop(1, 'rgba(54, 46, 36, 0)');
        ctx.fillStyle = hillG;
        ctx.beginPath();
        ctx.arc(hx, hy, 170 * pxPerM, 0, TWO_PI);
        ctx.fill();

        // Crisp concentric topographic contour rings (antique cartography feel!)
        const radii = [148, 120, 94, 68, 44, 28];
        ctx.strokeStyle = 'rgba(196, 168, 122, 0.22)';
        ctx.lineWidth = Math.max(1.0, 0.9 * pxPerM);
        for (let ri = 0; ri < radii.length; ri++) {
          const rad = radii[ri];
          ctx.beginPath();
          for (let k = 0; k <= 48; k++) {
            const a = (k / 48) * TWO_PI;
            const wobble = 1.0 + 0.055 * Math.sin(a * 3 + ri) + 0.03 * Math.cos(a * 5 - ri);
            const px = toX(340 + Math.cos(a) * rad * wobble);
            const py = toY(-330 + Math.sin(a) * rad * wobble);
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
        }

        // Winding Via Sacra Mountain Switchback Road
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let i = 0; i < VIA_SACRA_PTS.length; i++) {
          const px = toX(VIA_SACRA_PTS[i][0]), py = toY(VIA_SACRA_PTS[i][2]);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = '#251e17';
        ctx.lineWidth = 7.4 * pxPerM;
        ctx.stroke();
        ctx.strokeStyle = '#6f614d';
        ctx.lineWidth = 5.0 * pxPerM;
        ctx.stroke();
        ctx.setLineDash([4 * pxPerM, 4 * pxPerM]);
        ctx.strokeStyle = 'rgba(222, 194, 144, 0.35)';
        ctx.lineWidth = 1.0 * pxPerM;
        ctx.stroke();
        ctx.restore();
      }

      // 4. Dressed-Stone Venetian Plazas, Campi, Avenues & Gardens
      const fillStoneRect = (x0, z0, x1, z1, fill, stroke) => {
        const px = toX(x0), py = toY(z0), pw = (x1 - x0) * pxPerM, ph = (z1 - z0) * pxPerM;
        ctx.fillStyle = fill || '#554a3b';
        ctx.fillRect(px, py, pw, ph);
        if (stroke) {
          ctx.strokeStyle = stroke;
          ctx.lineWidth = Math.max(1.0, 0.9 * pxPerM);
          ctx.strokeRect(px, py, pw, ph);
        }
      };

      // Grand Piazza San Marco & Piazzetta
      fillStoneRect(-54, -64, 54, 86, '#584d3e', 'rgba(202, 178, 136, 0.34)');
      // Geometric Piazza Venetian stone paving cross-lines
      ctx.save();
      ctx.strokeStyle = 'rgba(218, 192, 146, 0.14)';
      ctx.lineWidth = Math.max(0.8, 0.65 * pxPerM);
      for (let gx = -44; gx <= 44; gx += 11) {
        ctx.beginPath();
        ctx.moveTo(toX(gx), toY(-56));
        ctx.lineTo(toX(gx), toY(84));
        ctx.stroke();
      }
      for (let gz = -52; gz <= 80; gz += 12) {
        ctx.beginPath();
        ctx.moveTo(toX(-48), toY(gz));
        ctx.lineTo(toX(48), toY(gz));
        ctx.stroke();
      }
      ctx.restore();

      // North City Gate Checkpoint Plaza & Strada Nuova del Nord Avenue
      fillStoneRect(-26.5, -346.5, 26.5, -303.5, '#594e3f', 'rgba(202, 178, 136, 0.30)');
      fillStoneRect(-10.5, -455.0, 10.5, -172.0, '#504638', 'rgba(186, 162, 122, 0.22)');

      // Campo dell'Arsenale & Campo Santa Chiara & Abbey Courtyard & Harbor Esplanade
      fillStoneRect(184, 5, 234, 35, '#54493a', 'rgba(202, 178, 136, 0.25)');
      fillStoneRect(-322, -44, -282, -20, '#54493a', 'rgba(202, 178, 136, 0.25)');
      fillStoneRect(-308, -238, -258, -184, '#4e4437', 'rgba(190, 168, 130, 0.24)');
      fillStoneRect(-276, 250, -210, 326, '#554a3b', 'rgba(202, 178, 136, 0.28)');

      // Sunken Botanical Rose Garden (-50, -232)
      fillStoneRect(-70, -250, -30, -215, '#304136', 'rgba(170, 198, 166, 0.28)');

      // Chopin Piano Pavilion Circular Marble Rotunda (140, -90)
      {
        const rx = toX(140), ry = toY(-90);
        ctx.fillStyle = '#635746';
        ctx.beginPath();
        ctx.arc(rx, ry, 14.5 * pxPerM, 0, TWO_PI);
        ctx.fill();
        ctx.strokeStyle = 'rgba(226, 198, 148, 0.55)';
        ctx.lineWidth = Math.max(1.0, 1.1 * pxPerM);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(rx, ry, 9.5 * pxPerM, 0, TWO_PI);
        ctx.stroke();
      }

      // 5. Alley Corridors (carved warm stone Venetian calli beneath urban blocks)
      const alleys = getAlleyCorridors();
      if (alleys.length > 0) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#4e4436';
        for (let i = 0; i < alleys.length; i++) {
          const al = alleys[i];
          ctx.lineWidth = Math.max(2.0, (al.width || 4.0) * pxPerM);
          ctx.beginPath();
          ctx.moveTo(toX(al.x0), toY(al.z0));
          ctx.lineTo(toX(al.x1), toY(al.z1));
          ctx.stroke();
        }
        ctx.restore();
      }

      // 6. Raised Dry Canal Quays & Rio Fondamente (pale antique sandstone embankments)
      {
        ctx.save();
        // Grand Canal East & West Quays
        const drawQuayStrip = (sideSign) => {
          ctx.beginPath();
          for (let z = -TILE_WORLD_HALF; z <= 326; z += 8) {
            const cx = canalCenterXFn(z);
            const hw = canalHalfWidthFn(z);
            const x = cx + sideSign * (hw + 6.5);
            if (z === -TILE_WORLD_HALF) ctx.moveTo(toX(x), toY(z));
            else ctx.lineTo(toX(x), toY(z));
          }
          for (let z = 326; z >= -TILE_WORLD_HALF; z -= 8) {
            const cx = canalCenterXFn(z);
            const hw = canalHalfWidthFn(z);
            const x = cx + sideSign * (hw - 0.3);
            ctx.lineTo(toX(x), toY(z));
          }
          ctx.closePath();
          ctx.fillStyle = '#5f5342';
          ctx.fill();
        };
        drawQuayStrip(-1);
        drawQuayStrip(1);

        // Rio Fondamente aprons
        const rii = getVenetianRii();
        ctx.fillStyle = '#5b4f3f';
        for (let i = 0; i < rii.length; i++) {
          const r = rii[i];
          const fw = r.fondW || 3.0;
          if (r.dir === 'ew') {
            fillStoneRect(r.min - fw, r.coord - r.halfW - fw, r.max + fw, r.coord + r.halfW + fw, '#5b4f3f', null);
          } else {
            const zEnd = r.fondMax !== undefined ? r.fondMax : r.max;
            fillStoneRect(r.coord - r.halfW - fw, r.min - fw, r.coord + r.halfW + fw, zEnd, '#5b4f3f', null);
          }
        }
        ctx.restore();
      }

      // 7. WATER CHANNELS: Southern Venetian Lagoon + Grand Canal + 4 Venetian Rii
      // Rendered in deep Adriatic teal-navy with crisp light coastal double-shorelines!
      {
        ctx.save();
        // 7A. Southern Venetian Lagoon (Bacino di San Marco)
        ctx.beginPath();
        ctx.moveTo(toX(-TILE_WORLD_HALF), toY(TILE_WORLD_HALF));
        for (let x = -TILE_WORLD_HALF; x <= TILE_WORLD_HALF; x += 6) {
          ctx.lineTo(toX(x), toY(seaEdgeZFn(x)));
        }
        ctx.lineTo(toX(TILE_WORLD_HALF), toY(TILE_WORLD_HALF));
        ctx.closePath();
        const seaGrad = ctx.createLinearGradient(0, toY(88), 0, toY(TILE_WORLD_HALF));
        seaGrad.addColorStop(0, '#183f56');
        seaGrad.addColorStop(0.22, '#123145');
        seaGrad.addColorStop(1, '#0b1e2c');
        ctx.fillStyle = seaGrad;
        ctx.fill();

        // Crisp coastal shoreline glow + bathymetry wave contour along Lagoon edge
        ctx.beginPath();
        for (let x = -TILE_WORLD_HALF; x <= TILE_WORLD_HALF; x += 6) {
          const px = toX(x), py = toY(seaEdgeZFn(x));
          if (x === -TILE_WORLD_HALF) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = 'rgba(138, 192, 212, 0.78)';
        ctx.lineWidth = Math.max(1.4, 1.5 * pxPerM);
        ctx.stroke();

        // Subtle inner bathymetry ripple 6m offshore
        ctx.beginPath();
        for (let x = -TILE_WORLD_HALF; x <= TILE_WORLD_HALF; x += 8) {
          const px = toX(x), py = toY(seaEdgeZFn(x) + 7.5);
          if (x === -TILE_WORLD_HALF) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = 'rgba(126, 184, 206, 0.24)';
        ctx.lineWidth = Math.max(0.9, 0.9 * pxPerM);
        ctx.stroke();

        // 7B. Grand Canal curving water polygon
        ctx.beginPath();
        for (let z = -TILE_WORLD_HALF; z <= 345; z += 6) {
          const x = canalCenterXFn(z) - canalHalfWidthFn(z);
          if (z === -TILE_WORLD_HALF) ctx.moveTo(toX(x), toY(z));
          else ctx.lineTo(toX(x), toY(z));
        }
        for (let z = 345; z >= -TILE_WORLD_HALF; z -= 6) {
          const x = canalCenterXFn(z) + canalHalfWidthFn(z);
          ctx.lineTo(toX(x), toY(z));
        }
        ctx.closePath();
        ctx.fillStyle = '#13354a';
        ctx.fill();

        // Crisp light coastal shorelines along Grand Canal banks
        ctx.strokeStyle = 'rgba(138, 192, 212, 0.72)';
        ctx.lineWidth = Math.max(1.2, 1.2 * pxPerM);
        ctx.stroke();

        // Inner canal mid-channel deep teal sheen
        ctx.beginPath();
        for (let z = -TILE_WORLD_HALF; z <= 340; z += 8) {
          const px = toX(canalCenterXFn(z)), py = toY(z);
          if (z === -TILE_WORLD_HALF) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = 'rgba(10, 26, 38, 0.45)';
        ctx.lineWidth = 8.0 * pxPerM;
        ctx.stroke();

        // 7C. 4 Authentic Venetian Narrow Side-Canals (Rii)
        const rii = getVenetianRii();
        for (let i = 0; i < rii.length; i++) {
          const r = rii[i];
          let x0, z0, x1, z1;
          if (r.dir === 'ew') {
            x0 = r.min; x1 = r.max;
            z0 = r.coord - r.halfW; z1 = r.coord + r.halfW;
          } else {
            x0 = r.coord - r.halfW; x1 = r.coord + r.halfW;
            z0 = r.min; z1 = r.max;
          }
          const rx = toX(x0), ry = toY(z0), rw = (x1 - x0) * pxPerM, rh = (z1 - z0) * pxPerM;
          ctx.fillStyle = '#153a50';
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeStyle = 'rgba(142, 196, 216, 0.65)';
          ctx.lineWidth = Math.max(1.0, 0.95 * pxPerM);
          ctx.strokeRect(rx, ry, rw, rh);
        }

        // 7D. Harbor Timber Wharf Pier + Breakwater Stone Causeway + Lighthouse Deck (on top of water!)
        fillStoneRect(-228, 302, -196, 324, '#6a5842', 'rgba(220, 192, 146, 0.65)');
        ctx.strokeStyle = '#241c15';
        ctx.lineWidth = 6.2 * pxPerM;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(toX(-202), toY(318));
        ctx.lineTo(toX(-145), toY(355));
        ctx.stroke();
        ctx.strokeStyle = '#756651';
        ctx.lineWidth = 4.2 * pxPerM;
        ctx.stroke();

        ctx.fillStyle = '#6f614c';
        ctx.beginPath();
        ctx.arc(toX(-145), toY(355), 8.0 * pxPerM, 0, TWO_PI);
        ctx.fill();
        ctx.strokeStyle = 'rgba(228, 202, 152, 0.72)';
        ctx.lineWidth = Math.max(1.2, 1.1 * pxPerM);
        ctx.stroke();

        // Subtle decorative antique wave hatch marks in open Southern Lagoon
        ctx.strokeStyle = 'rgba(128, 184, 206, 0.14)';
        ctx.lineWidth = Math.max(0.8, 0.75 * pxPerM);
        for (let wy = 130; wy <= 500; wy += 34) {
          for (let wx = -480; wx <= 480; wx += 74) {
            const ox = wx + ((wy * 7) % 36);
            if (wy < seaEdgeZFn(ox) + 22) continue;
            ctx.beginPath();
            ctx.moveTo(toX(ox - 10), toY(wy));
            ctx.quadraticCurveTo(toX(ox - 5), toY(wy - 2.6), toX(ox), toY(wy));
            ctx.quadraticCurveTo(toX(ox + 5), toY(wy - 2.6), toX(ox + 10), toY(wy));
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 8. Vintage Tram Loop Track (delicate antique bronze railway line)
      if (typeof getTramPoseFn === 'function') {
        ctx.save();
        ctx.setLineDash([4.0 * pxPerM, 3.2 * pxPerM]);
        ctx.strokeStyle = 'rgba(228, 184, 114, 0.42)';
        ctx.lineWidth = Math.max(1.1, 1.3 * pxPerM);
        ctx.beginPath();
        for (let k = 0; k <= 128; k++) {
          const tp = getTramPoseFn(k / 128);
          if (!tp) continue;
          const px = toX(tp.x), py = toY(tp.z);
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }

      // 9. Urban Volumes (~256 Venetian Tenements & Palazzi — dark rooftop bevel shading!)
      const uVols = getUrbanVolumes();
      for (let i = 0; i < uVols.length; i++) {
        const v = uVols[i];
        const hw = v.hx || 4.0, hd = v.hz || 4.0;
        const c = Math.cos(v.yaw || 0), s = Math.sin(v.yaw || 0);
        const P = (lx, lz) => [toX(v.cx + lx * c + lz * s), toY(v.cz + lx * s - lz * c)];
        const p0 = P(-hw,  hd), p1 = P( hw,  hd), p2 = P( hw, -hd), p3 = P(-hw, -hd);
        const rA = P(-hw, 0), rB = P(hw, 0);

        // Drop shadow offset SE
        const sh = 1.6 * pxPerM;
        ctx.fillStyle = 'rgba(10, 8, 6, 0.42)';
        ctx.beginPath();
        ctx.moveTo(p0[0] + sh, p0[1] + sh);
        ctx.lineTo(p1[0] + sh, p1[1] + sh);
        ctx.lineTo(p2[0] + sh, p2[1] + sh);
        ctx.lineTo(p3[0] + sh, p3[1] + sh);
        ctx.closePath();
        ctx.fill();

        // Dark roof base
        ctx.fillStyle = v.kind === 'sottoportego' || v.kind === 'procuratie_sottoportego' ? '#322a23' : '#2c241e';
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.lineTo(p3[0], p3[1]);
        ctx.closePath();
        ctx.fill();

        // Sunlit roof bevel half (NW slope)
        ctx.fillStyle = 'rgba(120, 96, 72, 0.26)';
        ctx.beginPath();
        ctx.moveTo(p3[0], p3[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.lineTo(rB[0], rB[1]);
        ctx.lineTo(rA[0], rA[1]);
        ctx.closePath();
        ctx.fill();

        // Subtle roof ridge & outline
        ctx.strokeStyle = 'rgba(136, 118, 92, 0.44)';
        ctx.lineWidth = Math.max(0.75, 0.65 * pxPerM);
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.lineTo(p3[0], p3[1]);
        ctx.closePath();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(20, 16, 12, 0.48)';
        ctx.beginPath();
        ctx.moveTo(rA[0], rA[1]);
        ctx.lineTo(rB[0], rB[1]);
        ctx.stroke();
      }

      // 10. ALL 92 Enterable Buildings (Rich Rooftop Bevel Shading + Doorway Notches!)
      for (let i = 0; i < _bldgCache.length; i++) {
        const rec = _bldgCache[i];
        const cs = rec.corners;
        const p0x = toX(cs[0][0]), p0y = toY(cs[0][1]);
        const p1x = toX(cs[1][0]), p1y = toY(cs[1][1]);
        const p2x = toX(cs[2][0]), p2y = toY(cs[2][1]);
        const p3x = toX(cs[3][0]), p3y = toY(cs[3][1]);
        const rAx = toX(rec.ridgeA[0]), rAy = toY(rec.ridgeA[1]);
        const rBx = toX(rec.ridgeB[0]), rBy = toY(rec.ridgeB[1]);

        // Ground shadow
        const sh = 2.0 * pxPerM;
        ctx.fillStyle = 'rgba(8, 6, 4, 0.52)';
        ctx.beginPath();
        ctx.moveTo(p0x + sh, p0y + sh);
        ctx.lineTo(p1x + sh, p1y + sh);
        ctx.lineTo(p2x + sh, p2y + sh);
        ctx.lineTo(p3x + sh, p3y + sh);
        ctx.closePath();
        ctx.fill();

        // Architectural roof fill by building kind
        let roofBase = '#4b3428';
        let roofHi = 'rgba(182, 134, 92, 0.28)';
        let outline = 'rgba(222, 192, 140, 0.72)';
        if (rec.id === 'cathedral') {
          roofBase = '#5c4630';
          roofHi = 'rgba(228, 192, 130, 0.34)';
          outline = 'rgba(244, 214, 152, 0.90)';
        } else if (rec.id === 'campanile') {
          roofBase = '#68482d';
          roofHi = 'rgba(244, 198, 128, 0.36)';
          outline = 'rgba(248, 218, 154, 0.92)';
        } else if (rec.id === 'conservatory') {
          roofBase = '#28434a';
          roofHi = 'rgba(136, 206, 222, 0.30)';
          outline = 'rgba(170, 222, 232, 0.85)';
        } else if (rec.id === 'old_abbey' || rec.id === 'asylum_wing' || rec.id === 'mausoleum') {
          roofBase = '#443c38';
          roofHi = 'rgba(178, 166, 152, 0.26)';
          outline = 'rgba(216, 198, 168, 0.78)';
        } else if (rec.interiorType === 'mask_shop' || rec.interiorType === 'guardhouse') {
          roofBase = '#5a362a';
          roofHi = 'rgba(220, 152, 108, 0.32)';
          outline = 'rgba(242, 204, 140, 0.86)';
        }

        ctx.fillStyle = roofBase;
        ctx.beginPath();
        ctx.moveTo(p0x, p0y);
        ctx.lineTo(p1x, p1y);
        ctx.lineTo(p2x, p2y);
        ctx.lineTo(p3x, p3y);
        ctx.closePath();
        ctx.fill();

        // Sunlit roof pitch bevel
        ctx.fillStyle = roofHi;
        ctx.beginPath();
        ctx.moveTo(p3x, p3y);
        ctx.lineTo(p2x, p2y);
        ctx.lineTo(rBx, rBy);
        ctx.lineTo(rAx, rAy);
        ctx.closePath();
        ctx.fill();

        // Roof ridge line
        ctx.strokeStyle = 'rgba(24, 16, 12, 0.55)';
        ctx.lineWidth = Math.max(0.9, 0.85 * pxPerM);
        ctx.beginPath();
        ctx.moveTo(rAx, rAy);
        ctx.lineTo(rBx, rBy);
        ctx.stroke();

        // Cathedral cross-transept detail
        if (rec.id === 'cathedral') {
          const cx = toX(rec.cx), cy = toY(rec.cz);
          ctx.strokeStyle = 'rgba(248, 220, 158, 0.65)';
          ctx.lineWidth = Math.max(1.2, 1.3 * pxPerM);
          ctx.beginPath();
          ctx.moveTo(cx, toY(rec.cz - rec.hd * 0.72));
          ctx.lineTo(cx, toY(rec.cz + rec.hd * 0.72));
          ctx.moveTo(toX(rec.cx - rec.hw * 0.72), toY(rec.cz - 2));
          ctx.lineTo(toX(rec.cx + rec.hw * 0.72), toY(rec.cz - 2));
          ctx.stroke();
        }

        // Crisp gilded architectural footprint border
        ctx.strokeStyle = outline;
        ctx.lineWidth = Math.max(1.0, 0.9 * pxPerM);
        ctx.beginPath();
        ctx.moveTo(p0x, p0y);
        ctx.lineTo(p1x, p1y);
        ctx.lineTo(p2x, p2y);
        ctx.lineTo(p3x, p3y);
        ctx.closePath();
        ctx.stroke();

        // Doorway threshold notches (cut visibly into front facade!)
        for (let di = 0; di < rec.doors.length; di++) {
          const dr = rec.doors[di];
          const dax = toX(dr.ax), daz = toY(dr.az);
          const dbx = toX(dr.bx), dbz = toY(dr.bz);
          ctx.strokeStyle = '#f3d59c';
          ctx.lineWidth = Math.max(2.0, 1.9 * pxPerM);
          ctx.lineCap = 'butt';
          ctx.beginPath();
          ctx.moveTo(dax, daz);
          ctx.lineTo(dbx, dbz);
          ctx.stroke();
          // Tiny outward entrance notch tick
          ctx.strokeStyle = '#fde68a';
          ctx.lineWidth = Math.max(1.2, 1.1 * pxPerM);
          ctx.beginPath();
          ctx.moveTo(toX(dr.cx), toY(dr.cz));
          ctx.lineTo(toX(dr.cx + dr.nx * 1.6), toY(dr.cz + dr.nz * 1.6));
          ctx.stroke();
        }
      }

      // 11. Walk-Through Sottoporteghi & Overhead Skybridges (Bridges of Sighs!)
      {
        ctx.save();
        const sottos = getSottoporteghi();
        ctx.setLineDash([2.2 * pxPerM, 2.2 * pxPerM]);
        ctx.strokeStyle = 'rgba(232, 206, 158, 0.52)';
        ctx.lineWidth = Math.max(1.2, 1.4 * pxPerM);
        for (let i = 0; i < sottos.length; i++) {
          const st = sottos[i];
          const hl = (st.length || 7.0) * 0.5;
          const fx = Math.sin(st.yaw || 0), fz = -Math.cos(st.yaw || 0);
          ctx.beginPath();
          ctx.moveTo(toX(st.x - fx * hl), toY(st.z - fz * hl));
          ctx.lineTo(toX(st.x + fx * hl), toY(st.z + fz * hl));
          ctx.stroke();
        }

        const skys = getSkybridges();
        ctx.setLineDash([1.6 * pxPerM, 1.6 * pxPerM]);
        ctx.strokeStyle = 'rgba(244, 214, 154, 0.72)';
        for (let i = 0; i < skys.length; i++) {
          const sb = skys[i];
          ctx.lineWidth = Math.max(1.5, (sb.width || 2.4) * 0.75 * pxPerM);
          ctx.beginPath();
          ctx.moveTo(toX(sb.x0), toY(sb.z0));
          ctx.lineTo(toX(sb.x1), toY(sb.z1));
          ctx.stroke();
        }
        ctx.restore();
      }

      // 12. Gold Venetian Stone Bridge Arches (4 Grand Canal + 11 Rio Footbridges!)
      {
        ctx.save();
        const bridges = getBridges();
        for (let i = 0; i < bridges.length; i++) {
          const b = bridges[i];
          const x0 = toX(b.cx - b.halfSpan);
          const x1 = toX(b.cx + b.halfSpan);
          const y0 = toY(b.z - b.halfWidth);
          const bh = b.halfWidth * 2 * pxPerM;
          // Shadow on canal water
          ctx.fillStyle = 'rgba(6, 14, 22, 0.50)';
          ctx.fillRect(x0 + 2 * pxPerM, y0 + 2.4 * pxPerM, x1 - x0, bh);
          // Warm gold-ochre Istrian stone deck
          ctx.fillStyle = '#c8a56a';
          ctx.fillRect(x0, y0, x1 - x0, bh);
          // Dark bridge parapets + central arch crest highlight
          ctx.strokeStyle = '#362719';
          ctx.lineWidth = Math.max(1.3, 1.2 * pxPerM);
          ctx.strokeRect(x0, y0, x1 - x0, bh);
          ctx.strokeStyle = 'rgba(255, 240, 200, 0.55)';
          ctx.lineWidth = Math.max(1.0, 0.9 * pxPerM);
          ctx.beginPath();
          ctx.moveTo(toX(b.cx), y0 + 1);
          ctx.lineTo(toX(b.cx), y0 + bh - 1);
          ctx.stroke();
        }

        const rBridges = getRioBridges();
        for (let i = 0; i < rBridges.length; i++) {
          const b = rBridges[i];
          let x0, y0, bw, bh;
          if (b.dir === 'ns') {
            x0 = toX(b.cx - b.halfWidth);
            y0 = toY(b.cz - b.halfSpan);
            bw = b.halfWidth * 2 * pxPerM;
            bh = b.halfSpan * 2 * pxPerM;
          } else {
            x0 = toX(b.cx - b.halfSpan);
            y0 = toY(b.cz - b.halfWidth);
            bw = b.halfSpan * 2 * pxPerM;
            bh = b.halfWidth * 2 * pxPerM;
          }
          ctx.fillStyle = '#c9a66c';
          ctx.fillRect(x0, y0, bw, bh);
          ctx.strokeStyle = '#38291a';
          ctx.lineWidth = Math.max(1.0, 0.9 * pxPerM);
          ctx.strokeRect(x0, y0, bw, bh);
        }
        ctx.restore();
      }

      // 13. Subtle Antique Cartographic Graticule, Rhumb Lines & Southern Lagoon Compass Rose
      {
        ctx.save();
        ctx.strokeStyle = 'rgba(222, 196, 148, 0.068)';
        ctx.lineWidth = 1.0;
        const step = 120;
        for (let g = -600; g <= 600; g += step) {
          ctx.beginPath();
          ctx.moveTo(toX(g), 0);
          ctx.lineTo(toX(g), S);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, toY(g));
          ctx.lineTo(S, toY(g));
          ctx.stroke();
        }

        // Delicate rhumb lines radiating from Southern Lagoon Compass Rose (18, 240)
        const roseX = toX(18), roseY = toY(240);
        ctx.strokeStyle = 'rgba(222, 196, 148, 0.055)';
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * TWO_PI;
          ctx.beginPath();
          ctx.moveTo(roseX + Math.cos(a) * 32 * pxPerM, roseY + Math.sin(a) * 32 * pxPerM);
          ctx.lineTo(roseX + Math.cos(a) * 520 * pxPerM, roseY + Math.sin(a) * 520 * pxPerM);
          ctx.stroke();
        }
        drawCompassRose(ctx, roseX, roseY, 44 * pxPerM, 0.42);
        ctx.restore();
      }

      _tileDirty = false;
      _tileReady = true;
      _tileBakeMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    }

    // ========================================================================
    // RUNTIME STATE (ZERO-ALLOCATION HOT PATHS)
    // ========================================================================
    let _clock = 0;
    let _pingTimer = 0;
    let _pingDuration = DEFAULT_PING_DURATION;
    let _pingSource = 'manual';
    let _pingOverrideTarget = null; // optional [x,y,z] override for one ping

    // Smoothly tracked minimap camera state
    let _mmCenterX = 0;
    let _mmCenterZ = 0;
    let _mmHalfRange = 98.0;
    let _mmInited = false;

    // Last full-screen map canvas dimensions (used by hitTestFullMap)
    let _lastFullW = 1024;
    let _lastFullH = 680;

    // Custom blue user waypoint pin
    let _customPin = null; // { x, y, z, label }

    // Path caching keys to avoid recomputing A* every single frame
    let _pathCachedPX = 1e9;
    let _pathCachedPZ = 1e9;
    let _pathCachedTX = 1e9;
    let _pathCachedTZ = 1e9;
    let _pathCachedBldgId = '';
    let _pathDirty = true;

    // Last known active target (quest objective OR custom pin)
    let _hasTarget = false;
    let _targetX = 0;
    let _targetY = 0;
    let _targetZ = 0;
    let _targetLabel = '';
    let _targetIsCustomPin = false;
    let _targetKind = 'quest';

    // Last player pose snapshot
    let _px = 0, _py = 0.2, _pz = 0, _yaw = 0;
    let _curBldgId = null;
    let _playerMode = 'firstperson';

    // Reusable output objects (zero per-frame allocations!)
    const _goldColor = [1.0, 0.84, 0.34];
    const _pinColor = [0.28, 0.78, 1.0];
    const _trailPayloadOut = {
      points: _trailOut,
      alpha: 0,
      pulse: 0,
      color: _goldColor
    };
    const _screenPosOut = { sx: 0, sy: 0, ndcX: 0, ndcY: 0, inFront: false, onScreen: false };
    const _worldMarkerOut = {
      active: false,
      pingActive: false,
      visible: false,
      x: 0, y: 0, z: 0,
      groundY: 0,
      worldY: 0,
      alpha: 0,
      height: 16.0,
      color: _goldColor,
      distance: 0,
      bearing: 0,
      relAngle: 0,
      elevationDelta: 0,
      label: '',
      kind: 'quest',
      pingAlpha: 0,
      pulse: 0,
      isCustomPin: false,
      screenPos: null
    };
    const _pingStateOut = {
      active: false,
      timer: 0,
      duration: DEFAULT_PING_DURATION,
      alpha: 0,
      progress: 0,
      source: 'manual',
      trailPointsCount: 0,
      hasTarget: false,
      killerDotDrawn: false
    };

    // Extract normalized player & objective data from flexible frameState shapes
    // STRICTLY ignores any killer/killerAI/killerState/killerPos fields!
    function syncFromFrameState(fs) {
      if (!fs) return;
      const p = fs.player || null;
      const px = Number.isFinite(fs.px) ? fs.px : (Number.isFinite(fs.playerX) ? fs.playerX : (p && Number.isFinite(p.x) ? p.x : _px));
      const py = Number.isFinite(fs.py) ? fs.py : (Number.isFinite(fs.playerY) ? fs.playerY : (p && Number.isFinite(p.y) ? p.y : _py));
      const pz = Number.isFinite(fs.pz) ? fs.pz : (Number.isFinite(fs.playerZ) ? fs.playerZ : (p && Number.isFinite(p.z) ? p.z : _pz));
      const yaw = Number.isFinite(fs.yaw) ? fs.yaw : (Number.isFinite(fs.playerYaw) ? fs.playerYaw : (p && Number.isFinite(p.yaw) ? p.yaw : _yaw));
      _px = px;
      _py = py;
      _pz = pz;
      _yaw = yaw;
      if (Number.isFinite(fs.time)) _clock = fs.time;
      if (typeof fs.mode === 'string') _playerMode = fs.mode;

      if (fs.currentBuilding) {
        _curBldgId = typeof fs.currentBuilding === 'string' ? fs.currentBuilding : (fs.currentBuilding.id || null);
      } else if (fs.currentBuilding === null) {
        _curBldgId = null;
      }

      // Resolve active objective: explicit ping override > active quest breadcrumbTarget > custom pin
      let found = false;
      let tx = 0, ty = 0, tz = 0, tLabel = '', isPin = false, kind = 'quest';

      const qs = fs.questState || null;
      const storyActive = fs.storyModeActive !== undefined
        ? !!fs.storyModeActive
        : (qs ? !!qs.storyModeActive : false);
      const questCompleted = qs ? !!qs.completed : false;

      if (_pingTimer > 0 && _pingOverrideTarget) {
        tx = _pingOverrideTarget[0];
        ty = _pingOverrideTarget[1];
        tz = _pingOverrideTarget[2];
        tLabel = _pingOverrideTarget[3] || '指引目标';
        kind = 'quest';
        isPin = false;
        found = true;
      } else if (fs.questTarget) {
        if (Array.isArray(fs.questTarget) && fs.questTarget.length >= 3) {
          tx = fs.questTarget[0]; ty = fs.questTarget[1]; tz = fs.questTarget[2];
          tLabel = (qs && (qs.nextTargetName || qs.title)) || '任务目标';
          found = true;
        } else if (Number.isFinite(fs.questTarget.x) && Number.isFinite(fs.questTarget.z)) {
          tx = fs.questTarget.x;
          tz = fs.questTarget.z;
          ty = Number.isFinite(fs.questTarget.y) ? fs.questTarget.y : getWalkableHeightFn(tx, tz);
          tLabel = fs.questTarget.label || fs.questTarget.name || '任务目标';
          found = true;
        }
      } else if (
        qs &&
        Array.isArray(qs.breadcrumbTarget) &&
        qs.breadcrumbTarget.length >= 3 &&
        (storyActive || fs.showQuestBreadcrumb) &&
        !questCompleted
      ) {
        tx = qs.breadcrumbTarget[0];
        ty = Number.isFinite(qs.breadcrumbTarget[1]) ? qs.breadcrumbTarget[1] : getWalkableHeightFn(tx, qs.breadcrumbTarget[2]);
        tz = qs.breadcrumbTarget[2];
        tLabel = qs.nextTargetName || qs.title || '任务目标';
        found = true;
      } else if (_customPin) {
        tx = _customPin.x;
        ty = _customPin.y;
        tz = _customPin.z;
        tLabel = _customPin.label || '自定义标记';
        isPin = true;
        kind = 'pin';
        found = true;
      }

      _hasTarget = found;
      if (found) {
        _targetX = tx;
        _targetY = Number.isFinite(ty) ? ty : getWalkableHeightFn(tx, tz);
        _targetZ = tz;
        _targetLabel = tLabel;
        _targetIsCustomPin = isPin;
        _targetKind = kind;
      }
    }

    function computePingAlpha() {
      if (_pingTimer <= 0 || _pingDuration <= 0) return 0;
      const elapsed = _pingDuration - _pingTimer;
      // Instant responsive flash on [Q] press (0.82 -> 1.0 over 120ms), graceful fade-out at end
      const fadeIn = 0.82 + 0.18 * clamp(elapsed / 0.12, 0, 1);
      const fadeOut = clamp(_pingTimer / Math.min(1.25, _pingDuration * 0.35), 0, 1);
      return fadeIn * fadeOut;
    }

    function refreshPathIfNeeded() {
      if (!_hasTarget) {
        _fullPathLen = 0;
        _prunedPathLen = 0;
        return;
      }
      const pMoved = Math.hypot(_px - _pathCachedPX, _pz - _pathCachedPZ);
      const tMoved = Math.hypot(_targetX - _pathCachedTX, _targetZ - _pathCachedTZ);
      const bChanged = (_curBldgId || '') !== _pathCachedBldgId;

      if (!_pathDirty && _fullPathLen >= 2 && tMoved <= 2.0 && !bChanged) {
        updatePrunedPath(_px, _py, _pz);
        // Only re-run A* if player deviated meaningfully off the active golden street path
        if (_lastPruneDist <= 11.0 && pMoved <= 36.0) {
          return;
        }
      }

      if (_pathDirty || _fullPathLen === 0 || pMoved > 5.0 || tMoved > 2.0 || bChanged || _lastPruneDist > 11.0) {
        computeAStarRoute(_px, _py, _pz, _targetX, _targetY, _targetZ, _curBldgId);
        _pathCachedPX = _px;
        _pathCachedPZ = _pz;
        _pathCachedTX = _targetX;
        _pathCachedTZ = _targetZ;
        _pathCachedBldgId = _curBldgId || '';
        _pathDirty = false;
      }
      updatePrunedPath(_px, _py, _pz);
    }

    function refreshWorldMarker(fs) {
      if (!_hasTarget) {
        _worldMarkerOut.active = false;
        _worldMarkerOut.pingActive = _pingTimer > 0;
        _worldMarkerOut.visible = false;
        _worldMarkerOut.screenPos = null;
        return null;
      }
      const dx = _targetX - _px;
      const dz = _targetZ - _pz;
      const dy = _targetY - _py;
      const horizDist = Math.hypot(dx, dz);
      const dist3D = Math.hypot(horizDist, dy);
      const bearing = Math.atan2(dx, -dz);
      const relAngle = wrapAngle(bearing - _yaw);
      const pingAlpha = computePingAlpha();

      _worldMarkerOut.active = true;
      _worldMarkerOut.pingActive = _pingTimer > 0;
      _worldMarkerOut.visible = true;
      _worldMarkerOut.x = _targetX;
      _worldMarkerOut.groundY = _targetY;
      _worldMarkerOut.y = _targetY + 2.25;
      _worldMarkerOut.worldY = _targetY + 2.25;
      _worldMarkerOut.z = _targetZ;
      _worldMarkerOut.alpha = pingAlpha;
      _worldMarkerOut.height = _targetIsCustomPin ? 14.0 : 18.0;
      _worldMarkerOut.color = _targetIsCustomPin ? _pinColor : _goldColor;
      _worldMarkerOut.distance = dist3D;
      _worldMarkerOut.bearing = bearing;
      _worldMarkerOut.relAngle = relAngle;
      _worldMarkerOut.elevationDelta = dy;
      _worldMarkerOut.label = _targetLabel;
      _worldMarkerOut.kind = _targetKind;
      _worldMarkerOut.pingAlpha = pingAlpha;
      _worldMarkerOut.pulse = 0.5 + 0.5 * Math.sin(_clock * (pingAlpha > 0 ? 6.5 : 3.2));
      _worldMarkerOut.isCustomPin = _targetIsCustomPin;

      // Optional 3D -> 2D projection if caller provides column-major viewProjMatrix
      const vp = fs && fs.viewProjMatrix;
      if (vp && vp.length >= 16) {
        const vw = fs.viewportW || 1280;
        const vh = fs.viewportH || 720;
        const wx = _worldMarkerOut.x, wy = _worldMarkerOut.y, wz = _worldMarkerOut.z;
        const cx = vp[0] * wx + vp[4] * wy + vp[8] * wz + vp[12];
        const cy = vp[1] * wx + vp[5] * wy + vp[9] * wz + vp[13];
        const cw = vp[3] * wx + vp[7] * wy + vp[11] * wz + vp[15];
        const inFront = cw > 0.05;
        const invW = inFront ? (1.0 / cw) : (1.0 / Math.max(0.05, Math.abs(cw)));
        const ndcX = cx * invW;
        const ndcY = cy * invW;
        _screenPosOut.ndcX = ndcX;
        _screenPosOut.ndcY = ndcY;
        _screenPosOut.sx = (ndcX * 0.5 + 0.5) * vw;
        _screenPosOut.sy = (0.5 - ndcY * 0.5) * vh;
        _screenPosOut.inFront = inFront;
        _screenPosOut.onScreen = inFront && Math.abs(ndcX) <= 1.0 && Math.abs(ndcY) <= 1.0;
        _worldMarkerOut.screenPos = _screenPosOut;
      } else {
        _worldMarkerOut.screenPos = null;
      }
      return _worldMarkerOut;
    }

    // ========================================================================
    // PUBLIC API: triggerPing / update / getPingState / getGuidingTrailPoints
    // ========================================================================
    function triggerPing(opts) {
      const o = opts || {};
      const dur = Number.isFinite(o.duration) ? clamp(o.duration, 1.0, 20.0) : DEFAULT_PING_DURATION;
      _pingDuration = dur;
      _pingTimer = dur;
      _pingSource = typeof o.source === 'string' ? o.source : 'manual';
      if (Array.isArray(o.target) && o.target.length >= 3) {
        _pingOverrideTarget = [o.target[0], o.target[1], o.target[2], o.label || '指引目标'];
        _pathDirty = true;
      } else {
        _pingOverrideTarget = null;
      }
      if (o.frameState) {
        syncFromFrameState(o.frameState);
      }
      refreshPathIfNeeded();
      rebuildGuidingTrail(computePingAlpha(), 100.0);
      return getPingState();
    }

    function update(dt, frameState) {
      const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.25);
      _clock += safeDt;

      if (_pingTimer > 0) {
        _pingTimer = Math.max(0, _pingTimer - safeDt);
        if (_pingTimer <= 0) {
          _pingOverrideTarget = null;
        }
      }

      if (frameState) {
        syncFromFrameState(frameState);
      }

      const pingAlpha = computePingAlpha();
      // Smoothly update minimap follow center & adaptive zoom radius (zooms out smoothly during [Q] ping to reveal nearby/mid-range targets!)
      const baseHalfR = _curBldgId
        ? 28.0
        : (_playerMode === 'raven' ? 165.0 : 96.0);
      let targetHalfR = baseHalfR;
      if (pingAlpha > 0.01 && _hasTarget) {
        const distToTarget = Math.hypot(_targetX - _px, _targetZ - _pz);
        const pingZoomHalfR = clamp(Math.max(baseHalfR, distToTarget * 1.20), baseHalfR, _curBldgId ? 78.0 : 215.0);
        targetHalfR = lerp(baseHalfR, pingZoomHalfR, Math.min(1.0, pingAlpha * 1.15));
      }
      if (!_mmInited) {
        _mmCenterX = _px;
        _mmCenterZ = _pz;
        _mmHalfRange = targetHalfR;
        _mmInited = true;
      } else {
        const kPos = 1.0 - Math.exp(-safeDt * 7.5);
        const kZoom = 1.0 - Math.exp(-safeDt * (pingAlpha > 0.01 ? 10.5 : 6.2));
        _mmCenterX += (_px - _mmCenterX) * kPos;
        _mmCenterZ += (_pz - _mmCenterZ) * kPos;
        _mmHalfRange += (targetHalfR - _mmHalfRange) * kZoom;
      }

      refreshPathIfNeeded();
      const forceTrail = !!(frameState && frameState.forceTrail);
      rebuildGuidingTrail(forceTrail ? Math.max(pingAlpha, 1.0) : pingAlpha, 100.0);
      refreshWorldMarker(frameState);
    }

    function getPingState() {
      const active = _pingTimer > 0;
      const alpha = computePingAlpha();
      _pingStateOut.active = active;
      _pingStateOut.timer = _pingTimer;
      _pingStateOut.duration = _pingDuration;
      _pingStateOut.alpha = alpha;
      _pingStateOut.progress = active && _pingDuration > 0 ? clamp(1.0 - _pingTimer / _pingDuration, 0, 1) : 0;
      _pingStateOut.source = _pingSource;
      _pingStateOut.trailPointsCount = _trailOut.length;
      _pingStateOut.hasTarget = _hasTarget;
      _pingStateOut.killerDotDrawn = false; // HARD INVARIANT: ALWAYS FALSE!
      return _pingStateOut;
    }

    function getGuidingTrailPoints(frameState) {
      if (frameState) {
        syncFromFrameState(frameState);
        refreshPathIfNeeded();
        const alpha = frameState.forceTrail ? Math.max(computePingAlpha(), 1.0) : computePingAlpha();
        rebuildGuidingTrail(alpha, 100.0);
      }
      _trailOut.pulse = 0.5 + 0.5 * Math.sin(_clock * 6.5);
      _trailOut.color = _targetIsCustomPin ? _pinColor : _goldColor;
      return _trailOut;
    }

    // Convenience payload matching render_engine.js renderFrame({ guidingTrail }) directly (zero-GC!)
    function getRenderTrailPayload(frameState) {
      const pts = getGuidingTrailPoints(frameState);
      _trailPayloadOut.points = pts;
      _trailPayloadOut.alpha = pts.length >= 2 ? (pts.alpha || 0) : 0;
      _trailPayloadOut.pulse = pts.pulse || 0;
      _trailPayloadOut.color = _targetIsCustomPin ? _pinColor : _goldColor;
      return _trailPayloadOut;
    }

    function getQuestWorldMarker(frameState) {
      if (frameState) {
        syncFromFrameState(frameState);
      }
      return refreshWorldMarker(frameState);
    }

    // ========================================================================
    // SHARED DYNAMIC DRAW HELPERS (Route Ribbon, Player Arrow, Beacons)
    // ========================================================================
    function drawTileBlit(ctx, dstW, dstH, centerX, centerZ, halfRangeX, halfRangeZ) {
      // Seamless Venetian parchment landmass + Adriatic Lagoon sea continuation outside cached tile
      ctx.fillStyle = '#2d2720';
      ctx.fillRect(0, 0, dstW, dstH);

      const wx0 = centerX - halfRangeX;
      const wz0 = centerZ - halfRangeZ;
      const wx1 = centerX + halfRangeX;
      const wz1 = centerZ + halfRangeZ;

      // Seamless Southern Lagoon horizontal sea continuation (z >= 328) so ultrawide / 0.6x zoom has ZERO seam!
      if (wz1 > 328.0) {
        const seaTopY = ((328.0 - wz0) / (wz1 - wz0)) * dstH;
        const y0 = Math.max(0, seaTopY);
        const seaG = ctx.createLinearGradient(0, seaTopY, 0, dstH);
        seaG.addColorStop(0, '#123145');
        seaG.addColorStop(1, '#0b1e2c');
        ctx.fillStyle = seaG;
        ctx.fillRect(0, y0, dstW, dstH - y0);
        if (seaTopY >= 0 && seaTopY <= dstH) {
          ctx.strokeStyle = 'rgba(138, 192, 212, 0.72)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(0, seaTopY);
          ctx.lineTo(dstW, seaTopY);
          ctx.stroke();
        }
      }

      bakeCartographyTile();
      if (!_tileReady || !_tileCanvas) return;

      const cwx0 = clamp(wx0, -TILE_WORLD_HALF, TILE_WORLD_HALF);
      const cwz0 = clamp(wz0, -TILE_WORLD_HALF, TILE_WORLD_HALF);
      const cwx1 = clamp(wx1, -TILE_WORLD_HALF, TILE_WORLD_HALF);
      const cwz1 = clamp(wz1, -TILE_WORLD_HALF, TILE_WORLD_HALF);
      if (cwx1 <= cwx0 || cwz1 <= cwz0) return;

      const sx = worldToTileX(cwx0);
      const sy = worldToTileY(cwz0);
      const sw = worldToTileX(cwx1) - sx;
      const sh = worldToTileY(cwz1) - sy;

      const dx = ((cwx0 - wx0) / (wx1 - wx0)) * dstW;
      const dy = ((cwz0 - wz0) / (wz1 - wz0)) * dstH;
      const dw = ((cwx1 - cwx0) / (wx1 - wx0)) * dstW;
      const dh = ((cwz1 - cwz0) / (wz1 - wz0)) * dstH;

      ctx.drawImage(_tileCanvas, sx, sy, sw, sh, dx, dy, dw, dh);
    }

    function drawGoldenRoute(ctx, toX, toY, scale, isPin, pingAlpha, isMinimap) {
      if (_prunedPathLen < 2) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const buildSubpath = () => {
        ctx.beginPath();
        for (let i = 0; i < _prunedPathLen; i++) {
          const p = _prunedPathPts[i];
          const px = toX(p.x), py = toY(p.z);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
      };

      if (isMinimap) {
        // Subtle, uncluttered hairline street dotted trace on minimap so the radiant [Q] target spot ("亮点") dominates at a glance!
        buildSubpath();
        ctx.strokeStyle = 'rgba(14, 10, 6, 0.34)';
        ctx.lineWidth = 2.1 * scale;
        ctx.stroke();

        buildSubpath();
        ctx.setLineDash([3.6 * scale, 4.2 * scale]);
        ctx.lineDashOffset = -_clock * 10.0 * scale;
        const routeA = (0.26 + 0.18 * pingAlpha).toFixed(2);
        ctx.strokeStyle = isPin
          ? ('rgba(125, 211, 252, ' + routeA + ')')
          : ('rgba(246, 210, 124, ' + routeA + ')');
        ctx.lineWidth = 1.15 * scale;
        ctx.stroke();
        ctx.restore();
        return;
      }

      // Outer luminous aura (full-screen map)
      buildSubpath();
      ctx.strokeStyle = isPin
        ? ('rgba(56, 189, 248, ' + (0.24 + 0.20 * pingAlpha).toFixed(2) + ')')
        : ('rgba(245, 188, 72, ' + (0.24 + 0.26 * pingAlpha).toFixed(2) + ')');
      ctx.lineWidth = (4.2 + pingAlpha * 1.6) * scale;
      ctx.stroke();

      // Solid golden inner road guide
      buildSubpath();
      ctx.strokeStyle = isPin
        ? 'rgba(125, 211, 252, 0.82)'
        : ('rgba(251, 208, 108, ' + (0.74 + 0.22 * pingAlpha).toFixed(2) + ')');
      ctx.lineWidth = (1.85 + pingAlpha * 0.5) * scale;
      ctx.stroke();

      // Animated flowing bright gold dashes moving toward objective
      buildSubpath();
      ctx.setLineDash([5.5 * scale, 5.5 * scale]);
      ctx.lineDashOffset = -_clock * (18.0 + pingAlpha * 24.0) * scale;
      ctx.strokeStyle = isPin ? '#e0f2fe' : '#fffbeb';
      ctx.lineWidth = 1.25 * scale;
      ctx.stroke();
      ctx.restore();
    }

    function drawPlayerArrowAndFOV(ctx, ux, uy, yaw, scale, fovRadius) {
      const heading = Math.atan2(-Math.cos(yaw), Math.sin(yaw));
      ctx.save();
      ctx.translate(ux, uy);

      // Translucent Golden FOV Vision Cone
      const coneR = fovRadius * scale;
      const fovGrad = ctx.createRadialGradient(0, 0, 1.5 * scale, 0, 0, coneR);
      fovGrad.addColorStop(0, 'rgba(253, 224, 146, 0.42)');
      fovGrad.addColorStop(0.65, 'rgba(245, 198, 104, 0.16)');
      fovGrad.addColorStop(1, 'rgba(245, 198, 104, 0.0)');
      ctx.fillStyle = fovGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, coneR, heading - 0.56, heading + 0.56);
      ctx.closePath();
      ctx.fill();

      // Crisp Renaissance Compass-Chevron Player Arrow
      ctx.rotate(heading + HALF_PI);
      const sz = 6.2 * scale;
      ctx.beginPath();
      ctx.moveTo(0, -sz * 1.15);
      ctx.lineTo(sz * 0.78, sz * 0.82);
      ctx.lineTo(0, sz * 0.36);
      ctx.lineTo(-sz * 0.78, sz * 0.82);
      ctx.closePath();
      ctx.fillStyle = '#fffbeb';
      ctx.fill();
      ctx.strokeStyle = '#24170c';
      ctx.lineWidth = Math.max(1.2, 1.35 * scale);
      ctx.stroke();

      // Inner gold core dot
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(0, -sz * 0.1, sz * 0.22, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
    }

    // Radiant, high-contrast luminous beacon dot ("亮点") specifically engineered for instant [Q] visibility on the top-right minimap!
    function drawMinimapLuminousDot(ctx, bx, by, scale, isPin, pingAlpha) {
      ctx.save();
      const activePing = clamp(pingAlpha, 0, 1);
      const pulse = 0.5 + 0.5 * Math.sin(_clock * (activePing > 0.01 ? 8.2 : 3.8));

      // 1. Soft dark contrast cushion beneath glow so the bright spot pops over bright stone/bridges
      ctx.fillStyle = 'rgba(10, 7, 4, ' + (0.42 + 0.22 * activePing).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(bx, by, (6.8 + 3.2 * activePing) * scale, 0, TWO_PI);
      ctx.fill();

      // 2. Multi-stop glowing golden/cyan halo
      const haloR = (activePing > 0.01 ? (16.5 + pulse * 7.5) * (0.78 + 0.30 * activePing) : (9.2 + pulse * 2.6)) * scale;
      const halo = ctx.createRadialGradient(bx, by, 0.6 * scale, bx, by, haloR);
      if (isPin) {
        halo.addColorStop(0.0, 'rgba(224, 242, 254, ' + (0.55 + 0.43 * activePing).toFixed(2) + ')');
        halo.addColorStop(0.30, 'rgba(56, 189, 248, ' + (0.38 + 0.46 * activePing).toFixed(2) + ')');
        halo.addColorStop(0.66, 'rgba(14, 165, 233, ' + (0.14 + 0.22 * activePing).toFixed(2) + ')');
        halo.addColorStop(1.0, 'rgba(14, 165, 233, 0.0)');
      } else {
        halo.addColorStop(0.0, 'rgba(255, 253, 224, ' + (0.62 + 0.36 * activePing).toFixed(2) + ')');
        halo.addColorStop(0.28, 'rgba(253, 224, 71, ' + (0.44 + 0.44 * activePing).toFixed(2) + ')');
        halo.addColorStop(0.64, 'rgba(245, 158, 11, ' + (0.16 + 0.24 * activePing).toFixed(2) + ')');
        halo.addColorStop(1.0, 'rgba(245, 158, 11, 0.0)');
      }
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(bx, by, haloR, 0, TWO_PI);
      ctx.fill();

      // 3. Crisp expanding [Q] radar pulse rings (or gentle idle breath ring)
      if (activePing > 0.01) {
        const ringCount = 3;
        for (let i = 0; i < ringCount; i++) {
          const phase = ((_clock * 1.42 + i / ringCount) % 1.0);
          const rad = (4.8 + phase * 30.0) * scale;
          const a = Math.pow(1.0 - phase, 1.25) * activePing * 0.96;
          ctx.strokeStyle = isPin
            ? ('rgba(125, 211, 252, ' + a.toFixed(2) + ')')
            : ('rgba(254, 240, 138, ' + a.toFixed(2) + ')');
          ctx.lineWidth = Math.max(0.9, (2.35 - phase * 1.25) * scale);
          ctx.beginPath();
          ctx.arc(bx, by, rad, 0, TWO_PI);
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = isPin
          ? ('rgba(56, 189, 248, ' + (0.36 + 0.34 * pulse).toFixed(2) + ')')
          : ('rgba(251, 208, 102, ' + (0.42 + 0.38 * pulse).toFixed(2) + ')');
        ctx.lineWidth = 1.35 * scale;
        ctx.beginPath();
        ctx.arc(bx, by, (5.8 + pulse * 3.4) * scale, 0, TWO_PI);
        ctx.stroke();
      }

      // 4. Subtle crisp starflare glint rays during active [Q] ping
      const coreR = (3.9 + activePing * 1.7 + pulse * (0.35 + 0.55 * activePing)) * scale;
      if (activePing > 0.04) {
        const rayLen = coreR * (2.05 + 0.45 * pulse);
        ctx.strokeStyle = isPin
          ? ('rgba(224, 242, 254, ' + (0.72 * activePing).toFixed(2) + ')')
          : ('rgba(255, 254, 235, ' + (0.82 * activePing).toFixed(2) + ')');
        ctx.lineWidth = Math.max(1.0, 1.15 * scale);
        ctx.beginPath();
        ctx.moveTo(bx - rayLen, by);
        ctx.lineTo(bx + rayLen, by);
        ctx.moveTo(bx, by - rayLen);
        ctx.lineTo(bx, by + rayLen);
        ctx.stroke();
      }

      // 5. High-contrast golden/cyan outer corona ring + pure incandescent white-gold core dot ("亮点")
      ctx.fillStyle = isPin ? '#38bdf8' : '#fde047';
      ctx.strokeStyle = '#1c1105';
      ctx.lineWidth = Math.max(1.0, 1.15 * scale);
      ctx.beginPath();
      ctx.arc(bx, by, coreR, 0, TWO_PI);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = activePing > 0.05 ? '#ffffff' : '#fefce8';
      ctx.beginPath();
      ctx.arc(bx, by, coreR * 0.62, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
    }

    function drawMinimapDistancePill(ctx, lx, ly, distMeters, scale, isPin, pingAlpha, clampW, clampH, pad) {
      const distStr = Math.max(1, Math.round(distMeters)) + 'm';
      ctx.save();
      ctx.font = '700 ' + Math.max(8, Math.round(9.2 * scale)) + 'px ui-monospace, SFMono-Regular, Menlo, monospace';
      const tw = ctx.measureText(distStr).width + 8.5 * scale;
      const th = 12.6 * scale;
      const minX = pad + 5 * scale + tw * 0.5;
      const maxX = clampW - pad - 5 * scale - tw * 0.5;
      const minY = pad + 14 * scale + th * 0.5;
      const maxY = clampH - pad - 5 * scale - th * 0.5;
      const px = clamp(lx, minX, maxX);
      const py = clamp(ly, minY, maxY);

      ctx.fillStyle = 'rgba(14, 11, 7, ' + (0.80 + 0.14 * pingAlpha).toFixed(2) + ')';
      ctx.strokeStyle = isPin
        ? ('rgba(125, 211, 252, ' + (0.65 + 0.30 * pingAlpha).toFixed(2) + ')')
        : ('rgba(253, 224, 104, ' + (0.68 + 0.30 * pingAlpha).toFixed(2) + ')');
      ctx.lineWidth = Math.max(0.9, 1.0 * scale);
      ctx.beginPath();
      ctx.rect(px - tw * 0.5, py - th * 0.5, tw, th);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isPin ? '#e0f2fe' : '#fef9c3';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(distStr, px, py + 0.5 * scale);
      ctx.restore();
    }

    function drawPulsingBeacon(ctx, bx, by, scale, isPin, pingAlpha, showRings) {
      ctx.save();
      const pulse = 0.5 + 0.5 * Math.sin(_clock * (pingAlpha > 0 ? 7.0 : 3.6));

      // Expanding dramatic [Q] radar rings
      if (pingAlpha > 0.01 && showRings) {
        const ringCount = 3;
        for (let i = 0; i < ringCount; i++) {
          const phase = ((_clock * 1.35 + i / ringCount) % 1.0);
          const rad = (5.0 + phase * 30.0) * scale;
          const a = (1.0 - phase) * pingAlpha * 0.92;
          ctx.strokeStyle = isPin
            ? ('rgba(56, 189, 248, ' + a.toFixed(2) + ')')
            : ('rgba(253, 224, 118, ' + a.toFixed(2) + ')');
          ctx.lineWidth = (2.4 - phase * 1.2) * scale;
          ctx.beginPath();
          ctx.arc(bx, by, rad, 0, TWO_PI);
          ctx.stroke();
        }
        // Luminous radial halo flare
        const haloR = (14.0 + pulse * 6.0) * scale;
        const g = ctx.createRadialGradient(bx, by, 1, bx, by, haloR);
        g.addColorStop(0, isPin ? 'rgba(125, 211, 252, 0.55)' : 'rgba(254, 240, 138, 0.62)');
        g.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(bx, by, haloR, 0, TWO_PI);
        ctx.fill();
      } else {
        // Gentle idle pulsing ring
        ctx.strokeStyle = isPin
          ? ('rgba(56, 189, 248, ' + (0.35 + 0.35 * pulse).toFixed(2) + ')')
          : ('rgba(246, 204, 112, ' + (0.42 + 0.42 * pulse).toFixed(2) + ')');
        ctx.lineWidth = 1.4 * scale;
        ctx.beginPath();
        ctx.arc(bx, by, (6.0 + pulse * 4.0) * scale, 0, TWO_PI);
        ctx.stroke();
      }

      // Crisp Diamond Quest / Pin Glyph
      const dR = (4.6 + pingAlpha * 1.4) * scale;
      ctx.beginPath();
      ctx.moveTo(bx, by - dR * 1.25);
      ctx.lineTo(bx + dR, by);
      ctx.lineTo(bx, by + dR * 1.25);
      ctx.lineTo(bx - dR, by);
      ctx.closePath();
      ctx.fillStyle = isPin ? '#38bdf8' : '#fde047';
      ctx.fill();
      ctx.strokeStyle = '#241508';
      ctx.lineWidth = Math.max(1.1, 1.2 * scale);
      ctx.stroke();

      // White specular jewel center
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(bx, by, dR * 0.28, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
    }

    // ========================================================================
    // 1. TOP-RIGHT MINIMAP: renderMinimap(ctx, w, h, frameState)
    // ========================================================================
    function renderMinimap(ctx, w, h, frameState) {
      if (!ctx || w <= 0 || h <= 0) return;
      ensureBuildingCache();
      if (frameState) {
        syncFromFrameState(frameState);
        if (!_mmInited) {
          _mmCenterX = _px;
          _mmCenterZ = _pz;
          _mmHalfRange = _curBldgId ? 28.0 : (_playerMode === 'raven' ? 165.0 : 96.0);
          _mmInited = true;
        }
        refreshPathIfNeeded();
      }

      const scale = Math.min(w, h) / 180.0;
      const cx = w * 0.5;
      const cy = h * 0.5;
      const pad = 3.0 * scale;
      const innerW = w - pad * 2;
      const innerH = h - pad * 2;
      const cut = 14.0 * scale;
      const pingAlpha = computePingAlpha();

      const aspect = w / h;
      const halfRangeZ = _mmHalfRange;
      const halfRangeX = _mmHalfRange * aspect;
      const toX = (wx) => ((wx - _mmCenterX) / halfRangeX * 0.5 + 0.5) * w;
      const toY = (wz) => ((wz - _mmCenterZ) / halfRangeZ * 0.5 + 0.5) * h;

      ctx.save();
      ctx.clearRect(0, 0, w, h);

      // Clip to chamfered Venetian medallion or circle
      if (minimapShape === 'circle') {
        ctx.beginPath();
        ctx.arc(cx, cy, Math.min(innerW, innerH) * 0.5, 0, TWO_PI);
        ctx.closePath();
      } else {
        traceChamferRect(ctx, pad, pad, innerW, innerH, cut);
      }
      ctx.save();
      ctx.clip();

      // Base cached Venetian Cartography tile
      drawTileBlit(ctx, w, h, _mmCenterX, _mmCenterZ, halfRangeX, halfRangeZ);

      // Subtle atmospheric inner parchment vignette
      const vig = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.28, cx, cy, Math.max(w, h) * 0.62);
      vig.addColorStop(0, 'rgba(18, 14, 10, 0.0)');
      vig.addColorStop(1, 'rgba(10, 8, 6, 0.42)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      // INDOOR ENHANCEMENT: Softly dim outer streets (never black void!) + crisp interior room plan & EXIT arrow!
      const curBldgRec = _curBldgId ? _bldgById[_curBldgId] : null;
      if (curBldgRec) {
        ctx.fillStyle = 'rgba(12, 10, 8, 0.22)';
        ctx.fillRect(0, 0, w, h);

        // Draw highlighted interior building room floorplan
        const cs = curBldgRec.corners;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(toX(cs[0][0]), toY(cs[0][1]));
        ctx.lineTo(toX(cs[1][0]), toY(cs[1][1]));
        ctx.lineTo(toX(cs[2][0]), toY(cs[2][1]));
        ctx.lineTo(toX(cs[3][0]), toY(cs[3][1]));
        ctx.closePath();
        ctx.fillStyle = 'rgba(78, 63, 45, 0.94)';
        ctx.fill();
        ctx.strokeStyle = '#f5d491';
        ctx.lineWidth = Math.max(2.2, 2.5 * scale);
        ctx.stroke();

        // Subtle parquet room floor grid inside current building
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = 'rgba(232, 204, 152, 0.16)';
        ctx.lineWidth = 0.8 * scale;
        const bx = toX(curBldgRec.cx), by = toY(curBldgRec.cz);
        const span = Math.max(curBldgRec.width, curBldgRec.depth) * (w / (halfRangeX * 2));
        for (let g = -span; g <= span; g += 8 * scale) {
          ctx.beginPath();
          ctx.moveTo(bx + g, by - span);
          ctx.lineTo(bx + g, by + span);
          ctx.moveTo(bx - span, by + g);
          ctx.lineTo(bx + span, by + g);
          ctx.stroke();
        }
        ctx.restore();

        // Carve doorway opening through wall + animated emerald EXIT arrow pointing outdoors!
        const exitPulse = 0.5 + 0.5 * Math.sin(_clock * 5.0);
        for (let di = 0; di < curBldgRec.doors.length; di++) {
          const dr = curBldgRec.doors[di];
          const ax = toX(dr.ax), az = toY(dr.az);
          const bx2 = toX(dr.bx), bz2 = toY(dr.bz);
          const mx = toX(dr.cx), mz = toY(dr.cz);
          const ox = toX(dr.outX), oz = toY(dr.outZ);

          // Punch open doorway gap through wall border, then glow threshold
          ctx.strokeStyle = '#4e3f2d';
          ctx.lineWidth = Math.max(3.6, 4.0 * scale);
          ctx.lineCap = 'butt';
          ctx.beginPath();
          ctx.moveTo(ax, az);
          ctx.lineTo(bx2, bz2);
          ctx.stroke();

          ctx.strokeStyle = '#34d399';
          ctx.lineWidth = 2.6 * scale;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(ax, az);
          ctx.lineTo(bx2, bz2);
          ctx.stroke();

          // Outward pulsing exit arrow
          const ang = Math.atan2(oz - mz, ox - mx);
          const arrX = mx + Math.cos(ang) * (9.5 + exitPulse * 3.2) * scale;
          const arrY = mz + Math.sin(ang) * (9.5 + exitPulse * 3.2) * scale;
          ctx.strokeStyle = '#6ee7b7';
          ctx.lineWidth = 2.0 * scale;
          ctx.beginPath();
          ctx.moveTo(mx, mz);
          ctx.lineTo(arrX, arrY);
          ctx.stroke();

          ctx.fillStyle = '#6ee7b7';
          ctx.strokeStyle = '#06281c';
          ctx.lineWidth = 0.8 * scale;
          ctx.beginPath();
          ctx.moveTo(arrX + Math.cos(ang) * 4.6 * scale, arrY + Math.sin(ang) * 4.6 * scale);
          ctx.lineTo(arrX + Math.cos(ang + 2.35) * 4.2 * scale, arrY + Math.sin(ang + 2.35) * 4.2 * scale);
          ctx.lineTo(arrX + Math.cos(ang - 2.35) * 4.2 * scale, arrY + Math.sin(ang - 2.35) * 4.2 * scale);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      // Live Door Open/Closed Pips (nearby doors)
      const liveDoors = frameState && Array.isArray(frameState.doors) ? frameState.doors : null;
      if (liveDoors) {
        const doorR = curBldgRec ? 2.5 * scale : 1.55 * scale;
        for (let i = 0; i < liveDoors.length; i++) {
          const dr = liveDoors[i];
          const dx = toX(dr.cx), dy = toY(dr.cz);
          if (dx < -4 || dx > w + 4 || dy < -4 || dy > h + 4) continue;
          ctx.fillStyle = dr.open > 0.35 ? '#34d399' : '#f5c76b';
          ctx.beginPath();
          ctx.arc(dx, dy, doorR, 0, TWO_PI);
          ctx.fill();
        }
      }

      // Subtle A* Street-Following Dotted Route Trace (toned down on minimap so the radiant [Q] target spot pops cleanly!)
      drawGoldenRoute(ctx, toX, toY, scale, _targetIsCustomPin, pingAlpha, true);

      // Re-stamp crisp emerald Indoor Exit Arrow OVER route so exit doorway is always unmistakable
      if (curBldgRec) {
        const exitPulse = 0.5 + 0.5 * Math.sin(_clock * 5.0);
        ctx.save();
        for (let di = 0; di < curBldgRec.doors.length; di++) {
          const dr = curBldgRec.doors[di];
          const mx = toX(dr.cx), mz = toY(dr.cz);
          const ox = toX(dr.outX), oz = toY(dr.outZ);
          const ang = Math.atan2(oz - mz, ox - mx);
          const arrX = mx + Math.cos(ang) * (10.5 + exitPulse * 3.0) * scale;
          const arrY = mz + Math.sin(ang) * (10.5 + exitPulse * 3.0) * scale;
          ctx.fillStyle = '#34d399';
          ctx.strokeStyle = '#052e16';
          ctx.lineWidth = 1.1 * scale;
          ctx.beginPath();
          ctx.moveTo(arrX + Math.cos(ang) * 5.2 * scale, arrY + Math.sin(ang) * 5.2 * scale);
          ctx.lineTo(arrX + Math.cos(ang + 2.35) * 4.6 * scale, arrY + Math.sin(ang + 2.35) * 4.6 * scale);
          ctx.lineTo(arrX + Math.cos(ang - 2.35) * 4.6 * scale, arrY + Math.sin(ang - 2.35) * 4.6 * scale);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      // Subtle Venetian District Name inside minimap (closest district within view)
      if (!curBldgRec) {
        ctx.save();
        ctx.font = '600 ' + Math.max(8, Math.round(9.5 * scale)) + 'px "PingFang SC", "Noto Serif SC", Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < DISTRICTS.length; i++) {
          const dist = DISTRICTS[i];
          if (dist.tier > 1) continue;
          const dx = toX(dist.x), dy = toY(dist.z);
          if (dx < 16 * scale || dx > w - 16 * scale || dy < 16 * scale || dy > h - 18 * scale) continue;
          ctx.fillStyle = 'rgba(12, 10, 8, 0.62)';
          ctx.fillText(dist.name, dx + 0.8, dy + 0.8);
          ctx.fillStyle = 'rgba(232, 208, 162, 0.56)';
          ctx.fillText(dist.name, dx, dy);
        }
        ctx.restore();
      }

      // Nearby Landmarks & Key POIs with Crisp Vector Icons
      if (!curBldgRec) {
        const lms = getLandmarks();
        const visitedSet = frameState && (frameState.visitedLandmarks || frameState.litShrines);
        for (let i = 0; i < lms.length; i++) {
          const lm = lms[i];
          const lx = toX(lm.x), ly = toY(lm.z);
          if (lx < -10 || lx > w + 10 || ly < -10 || ly > h + 10) continue;
          const visited = visitedSet && (typeof visitedSet.has === 'function' ? visitedSet.has(lm.id) : (Array.isArray(visitedSet) && visitedSet.indexOf(lm.id) >= 0));
          ctx.fillStyle = 'rgba(18, 15, 12, 0.78)';
          ctx.beginPath();
          ctx.arc(lx, ly, 6.2 * scale, 0, TWO_PI);
          ctx.fill();
          ctx.strokeStyle = visited ? 'rgba(251, 191, 36, 0.88)' : 'rgba(222, 194, 146, 0.62)';
          ctx.lineWidth = 1.0 * scale;
          ctx.stroke();
          drawVectorIcon(ctx, landmarkIconKind(lm.id), lx, ly, 4.1 * scale, visited ? '#fde68a' : '#e7d5b5', visited ? '#f59e0b' : '#d6c09a');
        }
        for (let i = 0; i < EXTRA_POIS.length; i++) {
          const poi = EXTRA_POIS[i];
          const px2 = toX(poi.x), py2 = toY(poi.z);
          if (px2 < -8 || px2 > w + 8 || py2 < -8 || py2 > h + 8) continue;
          ctx.fillStyle = 'rgba(20, 17, 14, 0.72)';
          ctx.beginPath();
          ctx.arc(px2, py2, 5.0 * scale, 0, TWO_PI);
          ctx.fill();
          drawVectorIcon(ctx, poi.icon, px2, py2, 3.3 * scale, 'rgba(232, 206, 162, 0.82)', 'rgba(214, 182, 128, 0.82)');
        }
      }

      // Moving Vintage Tram Indicator
      const tramPose = frameState && frameState.tramPose;
      if (tramPose && Number.isFinite(tramPose.x) && Number.isFinite(tramPose.z)) {
        const tx = toX(tramPose.x), ty = toY(tramPose.z);
        if (tx >= -8 && tx <= w + 8 && ty >= -8 && ty <= h + 8) {
          ctx.save();
          ctx.translate(tx, ty);
          ctx.rotate((tramPose.yaw || 0));
          ctx.fillStyle = '#fb923c';
          ctx.strokeStyle = '#1f130a';
          ctx.lineWidth = 1.0 * scale;
          ctx.fillRect(-2.4 * scale, -4.4 * scale, 4.8 * scale, 8.8 * scale);
          ctx.strokeRect(-2.4 * scale, -4.4 * scale, 4.8 * scale, 8.8 * scale);
          ctx.restore();
        }
      }

      // Named Story NPCs (ZERO Killer — strictly NPC cast only!)
      const npcMarkers = frameState && Array.isArray(frameState.npcMarkers) ? frameState.npcMarkers : null;
      if (npcMarkers) {
        for (let i = 0; i < npcMarkers.length; i++) {
          const m = npcMarkers[i];
          if (!m || m.isKiller || m.role === 'killer' || m.id === 'killer') continue;
          if (curBldgRec && m.indoor && m.buildingId !== curBldgRec.id) continue;
          const mx = toX(m.x), my = toY(m.z);
          if (mx < -6 || mx > w + 6 || my < -6 || my > h + 6) continue;
          const hasQuest = !!(m.hasQuestPrompt || m.hasUnreadQuestDialogue);
          if (hasQuest) {
            ctx.fillStyle = 'rgba(253, 224, 71, 0.28)';
            ctx.beginPath();
            ctx.arc(mx, my, 5.2 * scale, 0, TWO_PI);
            ctx.fill();
          }
          ctx.fillStyle = hasQuest ? '#fde047' : 'rgba(204, 224, 244, 0.82)';
          ctx.strokeStyle = '#18120c';
          ctx.lineWidth = 0.9 * scale;
          ctx.beginPath();
          ctx.arc(mx, my, (hasQuest ? 2.7 : 1.9) * scale, 0, TWO_PI);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Subtle Hiding Shelters within 45m
      const hidingSpots = frameState && Array.isArray(frameState.hidingSpots) ? frameState.hidingSpots : null;
      if (hidingSpots) {
        for (let i = 0; i < hidingSpots.length; i++) {
          const hs = hidingSpots[i];
          if (!hs) continue;
          if (curBldgRec && (!hs.indoor || hs.buildingId !== curBldgRec.id)) continue;
          if (!curBldgRec && hs.indoor) continue;
          if (Math.hypot(hs.x - _px, hs.z - _pz) > 45.0) continue;
          const hx = toX(hs.x), hy = toY(hs.z);
          if (hx < -4 || hx > w + 4 || hy < -4 || hy > h + 4) continue;
          ctx.fillStyle = 'rgba(45, 212, 191, 0.65)';
          ctx.beginPath();
          ctx.arc(hx, hy, 1.55 * scale, 0, TWO_PI);
          ctx.fill();
        }
      }

      // Custom User Pin (drawn even if active quest takes priority)
      if (_customPin && !_targetIsCustomPin) {
        const px2 = toX(_customPin.x), py2 = toY(_customPin.z);
        if (px2 >= pad + 8 && px2 <= w - pad - 8 && py2 >= pad + 8 && py2 <= h - pad - 8) {
          drawMinimapLuminousDot(ctx, px2, py2, scale * 0.88, true, 0);
        }
      }

      // Active Quest Luminous Beacon Dot ("亮点") — inside minimap OR clamped to inner perimeter rim!
      let edgeBeacon = null;
      if (_hasTarget) {
        const bx = toX(_targetX), by = toY(_targetZ);
        const targetDistM = Math.round(Math.hypot(_targetX - _px, _targetZ - _pz));
        const margin = 14.5 * scale;
        let inBounds = false;
        if (minimapShape === 'circle') {
          inBounds = Math.hypot(bx - cx, by - cy) <= Math.min(innerW, innerH) * 0.5 - margin;
        } else {
          const dxAbs = Math.abs(bx - cx), dyAbs = Math.abs(by - cy);
          const halfBoxW = innerW * 0.5 - margin, halfBoxH = innerH * 0.5 - margin;
          const chamferLim = halfBoxW + halfBoxH - Math.max(4.0 * scale, cut - margin * 0.6);
          inBounds = dxAbs <= halfBoxW && dyAbs <= halfBoxH && (dxAbs + dyAbs) <= chamferLim;
        }

        if (inBounds) {
          drawMinimapLuminousDot(ctx, bx, by, scale, _targetIsCustomPin, pingAlpha);
          if (pingAlpha > 0.08 && targetDistM >= 8) {
            const labelOffY = (by > h - pad - 28 * scale) ? (-14.5 * scale) : (14.5 * scale);
            drawMinimapDistancePill(ctx, bx, by + labelOffY, targetDistM, scale, _targetIsCustomPin, pingAlpha, w, h, pad);
          }
        } else {
          // Clamp cleanly onto the minimap inner rim (100% visible inside the frame + clear of top 'N' crest badge!)
          const dirX = bx - cx, dirY = by - cy;
          const ang = Math.atan2(dirY, dirX);
          const cosA = Math.cos(ang), sinA = Math.sin(ang);
          let ex, ey;
          if (minimapShape === 'circle') {
            const rLim = Math.min(innerW, innerH) * 0.5 - 14.5 * scale;
            ex = cx + cosA * rLim;
            ey = cy + sinA * rLim;
          } else {
            const rx = innerW * 0.5 - 15.0 * scale;
            const ry = innerH * 0.5 - 15.0 * scale;
            const chamferSum = rx + ry - Math.max(5.0 * scale, cut * 0.72);
            const tX = Math.abs(cosA) > 1e-4 ? rx / Math.abs(cosA) : 1e9;
            const tY = Math.abs(sinA) > 1e-4 ? ry / Math.abs(sinA) : 1e9;
            const tC = (Math.abs(cosA) + Math.abs(sinA)) > 1e-4 ? chamferSum / (Math.abs(cosA) + Math.abs(sinA)) : 1e9;
            const tMin = Math.min(tX, tY, tC);
            ex = cx + cosA * tMin;
            ey = cy + sinA * tMin;
          }
          // Keep clear of top 'N' crest badge so the luminous dot never hides behind it
          if (ey < pad + 18.0 * scale && Math.abs(ex - cx) < 13.5 * scale) {
            ey = pad + 18.5 * scale;
          }
          edgeBeacon = { ex, ey, ang, dist: targetDistM };
        }
      }

      // Player Arrow & Translucent Golden FOV Vision Cone
      drawPlayerArrowAndFOV(ctx, toX(_px), toY(_pz), _yaw, scale, 26.0);

      // End interior map clip
      ctx.restore();

      // Ornate Venetian Medallion Frame Bezel + Dramatic Glowing Golden Rim when [Q] Ping is Active!
      ctx.save();
      if (minimapShape === 'circle') {
        ctx.beginPath();
        ctx.arc(cx, cy, Math.min(innerW, innerH) * 0.5, 0, TWO_PI);
      } else {
        traceChamferRect(ctx, pad, pad, innerW, innerH, cut);
      }
      if (pingAlpha > 0.01) {
        const rimPulse = 0.65 + 0.35 * Math.sin(_clock * 8.0);
        ctx.save();
        ctx.shadowColor = _targetIsCustomPin ? 'rgba(56, 189, 248, 0.72)' : 'rgba(253, 210, 88, 0.75)';
        ctx.shadowBlur = (5.0 + 4.5 * rimPulse) * scale * pingAlpha;
        ctx.strokeStyle = _targetIsCustomPin
          ? ('rgba(125, 211, 252, ' + (0.62 + 0.30 * rimPulse * pingAlpha).toFixed(2) + ')')
          : ('rgba(246, 218, 134, ' + (0.62 + 0.30 * rimPulse * pingAlpha).toFixed(2) + ')');
        ctx.lineWidth = (1.9 + 0.7 * pingAlpha) * scale;
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.strokeStyle = 'rgba(218, 186, 128, 0.68)';
        ctx.lineWidth = 1.6 * scale;
        ctx.stroke();
      }

      // Inner antique hairline trim
      if (minimapShape === 'circle') {
        ctx.beginPath();
        ctx.arc(cx, cy, Math.min(innerW, innerH) * 0.5 - 2.5 * scale, 0, TWO_PI);
      } else {
        traceChamferRect(ctx, pad + 2.4 * scale, pad + 2.4 * scale, innerW - 4.8 * scale, innerH - 4.8 * scale, Math.max(4, cut - 2 * scale));
      }
      ctx.strokeStyle = 'rgba(24, 18, 12, 0.72)';
      ctx.lineWidth = 1.0 * scale;
      ctx.stroke();

      // North Crest Badge on top bezel
      ctx.fillStyle = '#1a1510';
      ctx.beginPath();
      ctx.arc(cx, pad + 4.5 * scale, 6.8 * scale, 0, TWO_PI);
      ctx.fill();
      ctx.strokeStyle = 'rgba(232, 198, 134, 0.82)';
      ctx.lineWidth = 1.0 * scale;
      ctx.stroke();
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold ' + Math.max(8, Math.round(8.5 * scale)) + 'px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('N', cx, pad + 5.0 * scale);

      // Edge-Clamped Inner-Rim Luminous Quest Beacon + Directional Pointer + Distance Badge (100% visible inside top-right minimap!)
      if (edgeBeacon) {
        const edgePing = pingAlpha > 0.01 ? Math.max(pingAlpha, 0.75) : 0.0;
        drawMinimapLuminousDot(ctx, edgeBeacon.ex, edgeBeacon.ey, scale * 1.02, _targetIsCustomPin, edgePing);
        // Crisp directional chevron pointing outward toward off-map target
        ctx.save();
        ctx.translate(edgeBeacon.ex, edgeBeacon.ey);
        ctx.rotate(edgeBeacon.ang);
        ctx.fillStyle = _targetIsCustomPin ? '#bae6fd' : '#fffbeb';
        ctx.strokeStyle = '#1c1105';
        ctx.lineWidth = Math.max(0.9, 1.0 * scale);
        ctx.beginPath();
        ctx.moveTo(11.4 * scale, 0);
        ctx.lineTo(5.8 * scale, -4.0 * scale);
        ctx.lineTo(7.0 * scale, 0);
        ctx.lineTo(5.8 * scale, 4.0 * scale);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Crisp distance badge ("142m") tucked cleanly inward from the inner-rim beacon dot
        if (pingAlpha > 0.02 || edgeBeacon.dist >= 12) {
          const inX = edgeBeacon.ex - Math.cos(edgeBeacon.ang) * 18.5 * scale;
          const inY = edgeBeacon.ey - Math.sin(edgeBeacon.ang) * 16.5 * scale;
          drawMinimapDistancePill(ctx, inX, inY, edgeBeacon.dist, scale, _targetIsCustomPin, Math.max(pingAlpha, 0.35), w, h, pad);
        }
      }

      // Indoor pill tag at bottom bezel when inside a building
      if (curBldgRec) {
        const tagText = '室内 · ' + curBldgRec.label;
        ctx.font = '600 ' + Math.max(8, Math.round(8.5 * scale)) + 'px "PingFang SC", sans-serif';
        const tw = Math.min(innerW - 20 * scale, ctx.measureText(tagText).width + 12 * scale);
        const th = 14.0 * scale;
        const tx = cx - tw * 0.5;
        const ty = h - pad - th - 3 * scale;
        ctx.fillStyle = 'rgba(18, 15, 11, 0.86)';
        ctx.strokeStyle = 'rgba(110, 231, 183, 0.72)';
        ctx.lineWidth = 1.0 * scale;
        ctx.beginPath();
        ctx.rect(tx, ty, tw, th);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#a7f3d0';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tagText, cx, ty + th * 0.5 + 0.5);
      }

      ctx.restore();
      ctx.restore();
    }

    // ========================================================================
    // 2. TOP-CENTER AAA COMPASS BAR: renderCompass(ctx, w, h, frameState)
    // ========================================================================
    const CARDINALS = [
      { deg: 0,   label: 'N',  major: true, north: true },
      { deg: 45,  label: 'NE', major: false },
      { deg: 90,  label: 'E',  major: true },
      { deg: 135, label: 'SE', major: false },
      { deg: 180, label: 'S',  major: true },
      { deg: 225, label: 'SW', major: false },
      { deg: 270, label: 'W',  major: true },
      { deg: 315, label: 'NW', major: false }
    ];

    function renderCompass(ctx, w, h, frameState) {
      if (!ctx || w <= 0 || h <= 0) return;
      if (frameState) {
        syncFromFrameState(frameState);
      }

      const scale = h / 38.0;
      const cx = w * 0.5;
      const halfFovRad = 78.0 * DEG2RAD; // ±78° horizontal compass span
      const usableHalfW = w * 0.44;
      const pingAlpha = computePingAlpha();

      ctx.save();
      ctx.clearRect(0, 0, w, h);

      // Translucent Venetian dark-glass ribbon with soft horizontal edge fade
      const bgGrad = ctx.createLinearGradient(0, 0, w, 0);
      bgGrad.addColorStop(0.0, 'rgba(12, 11, 10, 0.0)');
      bgGrad.addColorStop(0.12, 'rgba(16, 14, 12, 0.62)');
      bgGrad.addColorStop(0.5, pingAlpha > 0.01 ? 'rgba(34, 26, 14, 0.78)' : 'rgba(18, 16, 14, 0.72)');
      bgGrad.addColorStop(0.88, 'rgba(16, 14, 12, 0.62)');
      bgGrad.addColorStop(1.0, 'rgba(12, 11, 10, 0.0)');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 2 * scale, w, h - 4 * scale);

      // Subtle antique gold hairline top & bottom borders (brightening during [Q] ping!)
      const lineGrad = ctx.createLinearGradient(0, 0, w, 0);
      const borderA = (0.38 + 0.48 * pingAlpha).toFixed(2);
      lineGrad.addColorStop(0.0, 'rgba(224, 192, 130, 0)');
      lineGrad.addColorStop(0.18, 'rgba(224, 192, 130, ' + borderA + ')');
      lineGrad.addColorStop(0.5, pingAlpha > 0.01 ? 'rgba(254, 232, 136, 0.95)' : 'rgba(242, 212, 152, 0.62)');
      lineGrad.addColorStop(0.82, 'rgba(224, 192, 130, ' + borderA + ')');
      lineGrad.addColorStop(1.0, 'rgba(224, 192, 130, 0)');
      ctx.strokeStyle = lineGrad;
      ctx.lineWidth = Math.max(1.0, (1.0 + 0.5 * pingAlpha) * scale);
      ctx.beginPath();
      ctx.moveTo(0, 2.5 * scale);
      ctx.lineTo(w, 2.5 * scale);
      ctx.moveTo(0, h - 2.5 * scale);
      ctx.lineTo(w, h - 2.5 * scale);
      ctx.stroke();

      // Golden [Q] ping sweep pulse across center
      if (pingAlpha > 0.01) {
        const sweepW = w * (0.28 + 0.22 * (1.0 - (_pingTimer / Math.max(0.1, _pingDuration))));
        const sg = ctx.createLinearGradient(cx - sweepW, 0, cx + sweepW, 0);
        sg.addColorStop(0, 'rgba(253, 224, 71, 0)');
        sg.addColorStop(0.5, 'rgba(253, 224, 71, ' + (0.22 * pingAlpha).toFixed(2) + ')');
        sg.addColorStop(1, 'rgba(253, 224, 71, 0)');
        ctx.fillStyle = sg;
        ctx.fillRect(cx - sweepW, 3 * scale, sweepW * 2, h - 6 * scale);
      }

      const angleToX = (rel) => cx + (rel / halfFovRad) * usableHalfW;
      const edgeAlpha = (rel) => {
        const norm = Math.abs(rel) / halfFovRad;
        return clamp(1.0 - Math.max(0, (norm - 0.72) / 0.28), 0, 1);
      };

      // Degree tick marks (every 15°, with fine 5° ticks)
      const yawDeg = ((_yaw / DEG2RAD) % 360 + 360) % 360;
      const baseDeg = Math.floor(yawDeg / 5) * 5;
      for (let dOff = -80; dOff <= 80; dOff += 5) {
        const deg = ((baseDeg + dOff) % 360 + 360) % 360;
        const rel = wrapAngle(deg * DEG2RAD - _yaw);
        if (Math.abs(rel) > halfFovRad) continue;
        const x = angleToX(rel);
        const a = edgeAlpha(rel);
        if (a <= 0.02) continue;
        const is45 = (deg % 45) === 0;
        const is15 = (deg % 15) === 0;
        const tickH = is45 ? 5.5 * scale : (is15 ? 4.2 * scale : 2.5 * scale);
        ctx.strokeStyle = 'rgba(228, 206, 166, ' + ((is15 ? 0.50 : 0.24) * a).toFixed(2) + ')';
        ctx.lineWidth = Math.max(0.8, (is15 ? 1.0 : 0.75) * scale);
        ctx.beginPath();
        ctx.moveTo(x, 3.0 * scale);
        ctx.lineTo(x, 3.0 * scale + tickH);
        ctx.stroke();
      }

      // Cardinal & Intercardinal Labels (N · NE · E · SE · S · SW · W · NW)
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < CARDINALS.length; i++) {
        const c = CARDINALS[i];
        const rel = wrapAngle(c.deg * DEG2RAD - _yaw);
        if (Math.abs(rel) > halfFovRad) continue;
        const x = angleToX(rel);
        const a = edgeAlpha(rel);
        if (a <= 0.03) continue;
        ctx.font = (c.major ? '700 ' : '600 ') + Math.round((c.north ? 12.0 : c.major ? 10.5 : 9.0) * scale) + 'px Georgia, "Times New Roman", serif';
        ctx.fillStyle = c.north
          ? ('rgba(253, 224, 134, ' + (0.95 * a).toFixed(2) + ')')
          : ('rgba(232, 218, 192, ' + ((c.major ? 0.85 : 0.58) * a).toFixed(2) + ')');
        ctx.fillText(c.label, x, 14.0 * scale);
      }

      // Nearby Landmarks subtle icons on lower compass track (< 260m)
      const lms = getLandmarks();
      for (let i = 0; i < lms.length; i++) {
        const lm = lms[i];
        const dist = Math.hypot(lm.x - _px, lm.z - _pz);
        if (dist > 260.0 || dist < 6.0) continue;
        const bearing = Math.atan2(lm.x - _px, -(lm.z - _pz));
        const rel = wrapAngle(bearing - _yaw);
        if (Math.abs(rel) > halfFovRad * 0.94) continue;
        const x = angleToX(rel);
        const distFade = clamp(1.0 - (dist - 120.0) / 140.0, 0.25, 0.85);
        const a = edgeAlpha(rel) * distFade;
        if (a <= 0.05) continue;
        ctx.save();
        ctx.globalAlpha = a;
        drawVectorIcon(ctx, landmarkIconKind(lm.id), x, 27.0 * scale, 4.4 * scale, '#d8c5a0', '#c7ab78');
        ctx.restore();
      }

      // Helper to render a clamped target diamond (Quest Gold or Custom Blue Pin)
      const drawCompassTarget = (tx, ty, tz, isPin, boostAlpha) => {
        const dx = tx - _px, dz = tz - _pz, dy = ty - _py;
        const dist = Math.round(Math.hypot(dx, dz));
        const bearing = Math.atan2(dx, -dz);
        const rel = wrapAngle(bearing - _yaw);
        const clamped = Math.abs(rel) > halfFovRad * 0.92;
        const relClamped = clamp(rel, -halfFovRad * 0.92, halfFovRad * 0.92);
        const x = angleToX(relClamped);
        const y = 24.5 * scale;
        const pulse = 0.5 + 0.5 * Math.sin(_clock * (boostAlpha > 0 ? 7.2 : 3.5));

        ctx.save();
        // Expanding golden aura ring on [Q] ping
        if (boostAlpha > 0.01) {
          const haloR = (11.0 + pulse * 6.5) * scale;
          const g = ctx.createRadialGradient(x, y, 1, x, y, haloR);
          g.addColorStop(0, isPin ? 'rgba(56, 189, 248, 0.65)' : 'rgba(253, 224, 71, 0.72)');
          g.addColorStop(1, 'rgba(253, 224, 71, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, haloR, 0, TWO_PI);
          ctx.fill();
        }

        // Diamond glyph
        const dR = (4.6 + boostAlpha * 1.4) * scale;
        ctx.beginPath();
        ctx.moveTo(x, y - dR * 1.15);
        ctx.lineTo(x + dR, y);
        ctx.lineTo(x, y + dR * 1.15);
        ctx.lineTo(x - dR, y);
        ctx.closePath();
        ctx.fillStyle = isPin ? '#38bdf8' : '#fde047';
        ctx.fill();
        ctx.strokeStyle = '#1b1106';
        ctx.lineWidth = Math.max(1.0, 1.1 * scale);
        ctx.stroke();

        // Off-angle side chevron (◀ / ▶) when target is behind player
        if (clamped) {
          const sgn = rel > 0 ? 1 : -1;
          ctx.fillStyle = isPin ? '#7dd3fc' : '#fef08a';
          ctx.beginPath();
          ctx.moveTo(x + sgn * (dR + 6.5 * scale), y);
          ctx.lineTo(x + sgn * (dR + 2.2 * scale), y - 3.2 * scale);
          ctx.lineTo(x + sgn * (dR + 2.2 * scale), y + 3.2 * scale);
          ctx.closePath();
          ctx.fill();
        }

        // Vertical elevation arrow (▲ above / ▼ below when |dy| > 2.5m)
        if (Math.abs(dy) > 2.5) {
          const up = dy > 0;
          const ey = up ? (y - dR - 3.8 * scale) : (y + dR + 3.8 * scale);
          ctx.fillStyle = isPin ? '#bae6fd' : '#fef08a';
          ctx.beginPath();
          if (up) {
            ctx.moveTo(x, ey - 2.6 * scale);
            ctx.lineTo(x + 3.0 * scale, ey + 1.6 * scale);
            ctx.lineTo(x - 3.0 * scale, ey + 1.6 * scale);
          } else {
            ctx.moveTo(x, ey + 2.6 * scale);
            ctx.lineTo(x + 3.0 * scale, ey - 1.6 * scale);
            ctx.lineTo(x - 3.0 * scale, ey - 1.6 * scale);
          }
          ctx.closePath();
          ctx.fill();
        }

        // Crisp distance badge next to diamond (e.g. "142m")
        const distStr = dist + 'm';
        ctx.font = '700 ' + Math.round(9.5 * scale) + 'px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = x > w * 0.78 ? 'right' : 'left';
        ctx.textBaseline = 'middle';
        const txOff = x > w * 0.78 ? -(dR + 4.5 * scale) : (dR + 4.5 * scale);
        ctx.fillStyle = 'rgba(12, 10, 8, 0.78)';
        ctx.fillText(distStr, x + txOff + 0.8, y + 0.8);
        ctx.fillStyle = isPin ? '#bae6fd' : (boostAlpha > 0.1 ? '#fef9c3' : '#fde68a');
        ctx.fillText(distStr, x + txOff, y);
        ctx.restore();
      };

      // Custom User Pin (if placed separately from active quest)
      if (_customPin && !_targetIsCustomPin) {
        drawCompassTarget(_customPin.x, _customPin.y, _customPin.z, true, 0);
      }

      // Active Quest Objective Gold Diamond (or Custom Pin if active target)
      if (_hasTarget) {
        drawCompassTarget(_targetX, _targetY, _targetZ, _targetIsCustomPin, pingAlpha);
      }

      // Center Facing Reticle Caret
      ctx.fillStyle = 'rgba(253, 224, 146, 0.92)';
      ctx.beginPath();
      ctx.moveTo(cx, 6.2 * scale);
      ctx.lineTo(cx - 3.6 * scale, 1.5 * scale);
      ctx.lineTo(cx + 3.6 * scale, 1.5 * scale);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    // ========================================================================
    // 3. FULL-SCREEN INTERACTIVE VENETIAN MAP + PAN/ZOOM/HIT-TEST HELPERS
    // ========================================================================
    function clampFullMapView(viewState) {
      const vs = viewState || {};
      const zoom = clamp(Number.isFinite(vs.zoom) ? vs.zoom : 1.0, FULL_ZOOM_MIN, FULL_ZOOM_MAX);
      const wb = Math.min(getWorldBounds(), 680);
      const centerX = clamp(Number.isFinite(vs.centerX) ? vs.centerX : 0.0, -wb, wb);
      const centerZ = clamp(Number.isFinite(vs.centerZ) ? vs.centerZ : -45.0, -wb, wb);
      return {
        centerX,
        centerZ,
        zoom,
        hoverX: vs.hoverX,
        hoverZ: vs.hoverZ,
        hoveredId: vs.hoveredId || null,
        showDistricts: vs.showDistricts !== false,
        showLegend: vs.showLegend !== false,
        mode: vs.mode || 'story',
        width: vs.width,
        height: vs.height
      };
    }

    function computeFullMapHalfRanges(view, w, h) {
      const halfShort = FULL_BASE_HALF_SPAN / view.zoom;
      if (w >= h) {
        return { halfX: halfShort * (w / Math.max(1, h)), halfZ: halfShort };
      }
      return { halfX: halfShort, halfZ: halfShort * (h / Math.max(1, w)) };
    }

    function screenToWorldFullMap(nx, ny, viewState, w, h) {
      const vw = w || (viewState && viewState.width) || _lastFullW || 1024;
      const vh = h || (viewState && viewState.height) || _lastFullH || 680;
      const view = clampFullMapView(viewState);
      const ranges = computeFullMapHalfRanges(view, vw, vh);
      return {
        wx: view.centerX + (nx * 2.0 - 1.0) * ranges.halfX,
        wz: view.centerZ + (ny * 2.0 - 1.0) * ranges.halfZ
      };
    }

    function worldToScreenFullMap(wx, wz, viewState, w, h) {
      const vw = w || (viewState && viewState.width) || _lastFullW || 1024;
      const vh = h || (viewState && viewState.height) || _lastFullH || 680;
      const view = clampFullMapView(viewState);
      const ranges = computeFullMapHalfRanges(view, vw, vh);
      return {
        sx: ((wx - view.centerX) / ranges.halfX * 0.5 + 0.5) * vw,
        sy: ((wz - view.centerZ) / ranges.halfZ * 0.5 + 0.5) * vh
      };
    }

    function hitTestFullMap(nx, ny, viewState) {
      ensureBuildingCache();
      const vw = (viewState && viewState.width) || _lastFullW || 1024;
      const vh = (viewState && viewState.height) || _lastFullH || 680;
      const view = clampFullMapView(viewState);
      const ranges = computeFullMapHalfRanges(view, vw, vh);
      const wx = view.centerX + (nx * 2.0 - 1.0) * ranges.halfX;
      const wz = view.centerZ + (ny * 2.0 - 1.0) * ranges.halfZ;
      const metersPerPx = (ranges.halfZ * 2.0) / Math.max(1, vh);
      const hitRadiusM = clamp(18.0 * metersPerPx, 6.0, 32.0);
      const isFreeRoam = view.mode === 'freeroam';

      // 1. Custom Pin hit-test (click near existing pin to toggle/clear)
      if (_customPin) {
        const dPin = Math.hypot(_customPin.x - wx, _customPin.z - wz);
        if (dPin <= hitRadiusM) {
          return {
            wx, wz,
            hitKind: 'custom_pin',
            isCustomPin: true,
            landmark: null,
            building: null,
            poi: null,
            distMeters: dPin,
            canFastTravel: isFreeRoam
          };
        }
      }

      // 2. Iconic Landmarks hit-test
      const lms = getLandmarks();
      let bestLm = null;
      let bestLmD = hitRadiusM * 1.15;
      for (let i = 0; i < lms.length; i++) {
        const lm = lms[i];
        const dist = Math.hypot(lm.x - wx, lm.z - wz);
        if (dist < bestLmD) {
          bestLmD = dist;
          bestLm = lm;
        }
      }
      if (bestLm) {
        return {
          wx: bestLm.x,
          wz: bestLm.z,
          hitKind: 'landmark',
          isCustomPin: false,
          landmark: bestLm,
          building: null,
          poi: null,
          distMeters: bestLmD,
          canFastTravel: isFreeRoam
        };
      }

      // 3. Notable POIs hit-test
      let bestPoi = null;
      let bestPoiD = hitRadiusM * 0.9;
      for (let i = 0; i < EXTRA_POIS.length; i++) {
        const poi = EXTRA_POIS[i];
        const dist = Math.hypot(poi.x - wx, poi.z - wz);
        if (dist < bestPoiD) {
          bestPoiD = dist;
          bestPoi = poi;
        }
      }
      if (bestPoi) {
        return {
          wx: bestPoi.x,
          wz: bestPoi.z,
          hitKind: 'poi',
          isCustomPin: false,
          landmark: null,
          building: bestPoi.buildingId ? (_bldgById[bestPoi.buildingId] ? _bldgById[bestPoi.buildingId].b : null) : null,
          poi: bestPoi,
          distMeters: bestPoiD,
          canFastTravel: isFreeRoam
        };
      }

      // 4. Enterable Building Footprint hit-test
      const bRec = findContainingBuilding(wx, wz);
      if (bRec) {
        return {
          wx, wz,
          hitKind: 'building',
          isCustomPin: false,
          landmark: null,
          building: {
            id: bRec.id,
            label: bRec.label,
            cx: bRec.cx,
            cz: bRec.cz,
            interiorType: bRec.interiorType
          },
          poi: null,
          distMeters: Math.hypot(bRec.cx - wx, bRec.cz - wz),
          canFastTravel: isFreeRoam
        };
      }

      return {
        wx, wz,
        hitKind: 'ground',
        isCustomPin: false,
        landmark: null,
        building: null,
        poi: null,
        distMeters: 0,
        canFastTravel: isFreeRoam && !isPointInOpenWater(wx, wz)
      };
    }

    function renderFullMap(ctx, w, h, viewState, frameState) {
      if (!ctx || w <= 0 || h <= 0) return;
      ensureBuildingCache();
      _lastFullW = w;
      _lastFullH = h;

      if (frameState) {
        syncFromFrameState(frameState);
        refreshPathIfNeeded();
      }

      const view = clampFullMapView(viewState);
      const ranges = computeFullMapHalfRanges(view, w, h);
      const toX = (wx) => ((wx - view.centerX) / ranges.halfX * 0.5 + 0.5) * w;
      const toY = (wz) => ((wz - view.centerZ) / ranges.halfZ * 0.5 + 0.5) * h;
      const uiScale = clamp(Math.min(w, h) / 640.0, 0.72, 1.65);
      const pingAlpha = computePingAlpha();

      ctx.save();
      ctx.clearRect(0, 0, w, h);

      // 1. Pre-rendered Venetian Cartography Base
      drawTileBlit(ctx, w, h, view.centerX, view.centerZ, ranges.halfX, ranges.halfZ);

      // Soft warm antique parchment vignette framing the map
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.34, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      vig.addColorStop(0, 'rgba(14, 11, 8, 0.0)');
      vig.addColorStop(1, 'rgba(10, 8, 6, 0.46)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      // 2. A* Street-Following Golden Route Line
      drawGoldenRoute(ctx, toX, toY, uiScale * 1.15, _targetIsCustomPin, Math.max(pingAlpha, 0.25));

      // 3. Clean District Names (Crisp Screen-Space Typography, Zoom-Adaptive)
      if (view.showDistricts) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < DISTRICTS.length; i++) {
          const dist = DISTRICTS[i];
          if (dist.tier > 1 && view.zoom < 0.85) continue;
          const sx = toX(dist.x), sy = toY(dist.z);
          if (sx < -80 || sx > w + 80 || sy < -40 || sy > h + 40) continue;

          const fontSize = Math.round((dist.tier === 1 ? 14.5 : 11.5) * uiScale * (0.92 + 0.08 * Math.min(view.zoom, 2.0)));
          ctx.font = '700 ' + fontSize + 'px "PingFang SC", "Noto Serif SC", Georgia, serif';
          ctx.fillStyle = 'rgba(10, 8, 6, 0.78)';
          ctx.fillText(dist.name, sx + 1.2, sy + 1.2);
          ctx.fillStyle = dist.isWater ? 'rgba(148, 206, 224, 0.62)' : 'rgba(244, 222, 174, 0.84)';
          ctx.fillText(dist.name, sx, sy);

          // Delicate Renaissance Italian cartographic subtitle
          const subSize = Math.max(7, Math.round(7.5 * uiScale));
          ctx.font = '600 ' + subSize + 'px Georgia, "Times New Roman", serif';
          ctx.fillStyle = dist.isWater ? 'rgba(136, 192, 212, 0.42)' : 'rgba(218, 192, 146, 0.48)';
          ctx.fillText(dist.sub, sx, sy + fontSize * 0.84);
        }
        ctx.restore();
      }

      // 4. Secondary Notable Venetian POIs (when zoom >= 1.1)
      if (view.zoom >= 1.05) {
        ctx.save();
        for (let i = 0; i < EXTRA_POIS.length; i++) {
          const poi = EXTRA_POIS[i];
          const sx = toX(poi.x), sy = toY(poi.z);
          if (sx < -20 || sx > w + 20 || sy < -20 || sy > h + 20) continue;
          const isHov = view.hoveredId === poi.id;
          ctx.fillStyle = 'rgba(20, 16, 12, 0.82)';
          ctx.beginPath();
          ctx.arc(sx, sy, (isHov ? 9.5 : 7.5) * uiScale, 0, TWO_PI);
          ctx.fill();
          ctx.strokeStyle = isHov ? '#fde68a' : 'rgba(216, 186, 134, 0.68)';
          ctx.lineWidth = 1.2 * uiScale;
          ctx.stroke();
          drawVectorIcon(ctx, poi.icon, sx, sy, 4.8 * uiScale, '#ecd5aa', '#d9b575');
          if (view.zoom >= 1.55 || isHov) {
            ctx.font = '600 ' + Math.round(10 * uiScale) + 'px "PingFang SC", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillStyle = 'rgba(12, 10, 8, 0.85)';
            ctx.fillText(poi.name, sx + 1, sy + 10 * uiScale + 1);
            ctx.fillStyle = '#f3dfc0';
            ctx.fillText(poi.name, sx, sy + 10 * uiScale);
          }
        }
        ctx.restore();
      }

      // 5. All 9 Iconic Landmarks (with Visited Halo, Vector Icons & Hover Highlight)
      const lms = getLandmarks();
      const visitedSet = frameState && (frameState.visitedLandmarks || frameState.litShrines);
      for (let i = 0; i < lms.length; i++) {
        const lm = lms[i];
        const sx = toX(lm.x), sy = toY(lm.z);
        if (sx < -30 || sx > w + 30 || sy < -30 || sy > h + 30) continue;
        const visited = visitedSet && (typeof visitedSet.has === 'function' ? visitedSet.has(lm.id) : (Array.isArray(visitedSet) && visitedSet.indexOf(lm.id) >= 0));
        const isHov = view.hoveredId === lm.id;
        const badgeR = (isHov ? 12.0 : 9.8) * uiScale;

        // Visited or hover warm golden aura
        if (visited || isHov) {
          ctx.fillStyle = isHov ? 'rgba(253, 224, 71, 0.28)' : 'rgba(245, 178, 72, 0.22)';
          ctx.beginPath();
          ctx.arc(sx, sy, badgeR + 4.5 * uiScale, 0, TWO_PI);
          ctx.fill();
        }

        // Medallion disk
        ctx.fillStyle = isHov ? '#2c2114' : 'rgba(22, 18, 14, 0.88)';
        ctx.beginPath();
        ctx.arc(sx, sy, badgeR, 0, TWO_PI);
        ctx.fill();
        ctx.strokeStyle = isHov ? '#fef08a' : (visited ? '#fbbf24' : 'rgba(226, 198, 148, 0.78)');
        ctx.lineWidth = (isHov ? 2.0 : 1.4) * uiScale;
        ctx.stroke();

        drawVectorIcon(
          ctx,
          landmarkIconKind(lm.id),
          sx, sy,
          5.8 * uiScale,
          isHov ? '#fef9c3' : (visited ? '#fde68a' : '#ebdcc2'),
          isHov ? '#fbbf24' : (visited ? '#f59e0b' : '#d6bc8e')
        );

        // Crisp Landmark Short Name Pill
        const shortName = lm.name.split('·')[0].trim();
        ctx.font = (isHov ? '700 ' : '600 ') + Math.round(10.5 * uiScale) + 'px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const ly = sy + badgeR + 3.5 * uiScale;
        const tw = ctx.measureText(shortName).width + 10 * uiScale;
        const th = 15.0 * uiScale;
        ctx.fillStyle = isHov ? 'rgba(34, 25, 14, 0.92)' : 'rgba(16, 13, 10, 0.76)';
        ctx.fillRect(sx - tw * 0.5, ly, tw, th);
        if (isHov) {
          ctx.strokeStyle = 'rgba(253, 224, 118, 0.75)';
          ctx.lineWidth = 1.0;
          ctx.strokeRect(sx - tw * 0.5, ly, tw, th);
        }
        ctx.fillStyle = isHov ? '#fef9c3' : (visited ? '#fde68a' : '#e6d8be');
        ctx.fillText(shortName, sx, ly + 2.2 * uiScale);

        if (isHov && view.mode === 'freeroam') {
          ctx.font = '600 ' + Math.round(9 * uiScale) + 'px "PingFang SC", sans-serif';
          ctx.fillStyle = '#6ee7b7';
          ctx.fillText('点击快速传送', sx, ly + th + 2.5 * uiScale);
        }
      }

      // 6. Named Story NPCs (ZERO Killer!) & Vintage Tram
      const npcMarkers = frameState && Array.isArray(frameState.npcMarkers) ? frameState.npcMarkers : null;
      if (npcMarkers) {
        for (let i = 0; i < npcMarkers.length; i++) {
          const m = npcMarkers[i];
          if (!m || m.isKiller || m.role === 'killer' || m.id === 'killer') continue;
          const sx = toX(m.x), sy = toY(m.z);
          if (sx < -12 || sx > w + 12 || sy < -12 || sy > h + 12) continue;
          const hasQuest = !!(m.hasQuestPrompt || m.hasUnreadQuestDialogue);
          ctx.fillStyle = hasQuest ? '#fde047' : '#cbd5e1';
          ctx.strokeStyle = '#18120c';
          ctx.lineWidth = 1.2 * uiScale;
          ctx.beginPath();
          ctx.arc(sx, sy, (hasQuest ? 4.4 : 3.0) * uiScale, 0, TWO_PI);
          ctx.fill();
          ctx.stroke();

          if (view.zoom >= 1.7 && m.name) {
            ctx.font = '600 ' + Math.round(9.5 * uiScale) + 'px "PingFang SC", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillStyle = 'rgba(12, 10, 8, 0.85)';
            ctx.fillText(m.name, sx + 0.8, sy - 6 * uiScale + 0.8);
            ctx.fillStyle = hasQuest ? '#fef08a' : '#e2e8f0';
            ctx.fillText(m.name, sx, sy - 6 * uiScale);
          }
        }
      }

      const tramPose = frameState && frameState.tramPose;
      if (tramPose && Number.isFinite(tramPose.x) && Number.isFinite(tramPose.z)) {
        const tx = toX(tramPose.x), ty = toY(tramPose.z);
        if (tx >= -14 && tx <= w + 14 && ty >= -14 && ty <= h + 14) {
          ctx.save();
          ctx.translate(tx, ty);
          ctx.rotate(tramPose.yaw || 0);
          ctx.fillStyle = '#fb923c';
          ctx.strokeStyle = '#1c1108';
          ctx.lineWidth = 1.2 * uiScale;
          ctx.fillRect(-3.4 * uiScale, -6.4 * uiScale, 6.8 * uiScale, 12.8 * uiScale);
          ctx.strokeRect(-3.4 * uiScale, -6.4 * uiScale, 6.8 * uiScale, 12.8 * uiScale);
          ctx.restore();
        }
      }

      // 7. Custom User Blue Waypoint Pin
      if (_customPin) {
        const px2 = toX(_customPin.x), py2 = toY(_customPin.z);
        drawPulsingBeacon(ctx, px2, py2, uiScale * 1.15, true, _targetIsCustomPin ? Math.max(pingAlpha, 0.35) : 0, true);
        const pinDist = Math.round(Math.hypot(_customPin.x - _px, _customPin.z - _pz));
        const pinTag = (_customPin.label || '自定义标记') + ' · ' + pinDist + 'm';
        ctx.font = '600 ' + Math.round(10 * uiScale) + 'px "PingFang SC", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        const tw = ctx.measureText(pinTag).width + 10 * uiScale;
        ctx.fillStyle = 'rgba(10, 24, 38, 0.88)';
        ctx.fillRect(px2 - tw * 0.5, py2 - 24 * uiScale, tw, 15 * uiScale);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
        ctx.lineWidth = 1.0;
        ctx.strokeRect(px2 - tw * 0.5, py2 - 24 * uiScale, tw, 15 * uiScale);
        ctx.fillStyle = '#bae6fd';
        ctx.fillText(pinTag, px2, py2 - 11.5 * uiScale);
      }

      // 8. Active Quest Beacon (if quest target, not custom pin)
      if (_hasTarget && !_targetIsCustomPin) {
        const bx = toX(_targetX), by = toY(_targetZ);
        drawPulsingBeacon(ctx, bx, by, uiScale * 1.35, false, Math.max(pingAlpha, 0.55), true);
        const qDist = Math.round(Math.hypot(_targetX - _px, _targetZ - _pz));
        const qTag = '◆ ' + (_targetLabel || '当前任务目标') + ' · ' + qDist + 'm';
        ctx.font = '700 ' + Math.round(10.5 * uiScale) + 'px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        const tw = ctx.measureText(qTag).width + 12 * uiScale;
        ctx.fillStyle = 'rgba(30, 21, 8, 0.92)';
        ctx.fillRect(bx - tw * 0.5, by - 27 * uiScale, tw, 17 * uiScale);
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.88)';
        ctx.lineWidth = 1.1;
        ctx.strokeRect(bx - tw * 0.5, by - 27 * uiScale, tw, 17 * uiScale);
        ctx.fillStyle = '#fef08a';
        ctx.fillText(qTag, bx, by - 12.5 * uiScale);
      }

      // 9. Player Position Arrow & FOV Cone
      drawPlayerArrowAndFOV(ctx, toX(_px), toY(_pz), _yaw, uiScale * 1.25, 32.0);

      // 10. Ornate Double-Gold Renaissance Map Frame, Compass Rose & Dynamic Metric Scale Bar
      const inset = 10.0 * uiScale;
      ctx.strokeStyle = 'rgba(218, 186, 128, 0.65)';
      ctx.lineWidth = 1.6 * uiScale;
      ctx.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
      ctx.strokeStyle = 'rgba(218, 186, 128, 0.25)';
      ctx.lineWidth = 0.9 * uiScale;
      ctx.strokeRect(inset + 4 * uiScale, inset + 4 * uiScale, w - (inset + 4 * uiScale) * 2, h - (inset + 4 * uiScale) * 2);

      // Top-Right Compass Rose
      drawCompassRose(ctx, w - 48 * uiScale, 50 * uiScale, 24 * uiScale, 0.85);

      // Bottom-Right Dynamic Scale Bar
      {
        const metersPerPx = (ranges.halfZ * 2.0) / Math.max(1, h);
        const niceMeters = metersPerPx > 1.3 ? 200 : (metersPerPx > 0.65 ? 100 : 50);
        const barPx = niceMeters / metersPerPx;
        const bx1 = w - 24 * uiScale;
        const bx0 = bx1 - barPx;
        const by = h - 24 * uiScale;
        ctx.fillStyle = 'rgba(14, 12, 10, 0.72)';
        ctx.fillRect(bx0 - 8 * uiScale, by - 18 * uiScale, barPx + 16 * uiScale, 24 * uiScale);
        ctx.strokeStyle = '#e8cca0';
        ctx.lineWidth = 1.6 * uiScale;
        ctx.beginPath();
        ctx.moveTo(bx0, by - 5 * uiScale);
        ctx.lineTo(bx0, by);
        ctx.lineTo(bx1, by);
        ctx.lineTo(bx1, by - 5 * uiScale);
        ctx.stroke();
        ctx.font = '600 ' + Math.round(9.5 * uiScale) + 'px ui-monospace, monospace';
        ctx.fillStyle = '#f2dfb8';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(niceMeters + 'm  ·  ' + view.zoom.toFixed(1) + 'x', (bx0 + bx1) * 0.5, by - 4 * uiScale);
      }

      // 11. Antique Cartographic Legend (EXPLICITLY ZERO KILLER ENTRY!)
      if (view.showLegend) {
        const lx = inset + 12 * uiScale;
        const lw = 158 * uiScale;
        const lh = 132 * uiScale;
        const ly = h - inset - lh - 12 * uiScale;

        ctx.fillStyle = 'rgba(16, 13, 10, 0.84)';
        ctx.fillRect(lx, ly, lw, lh);
        ctx.strokeStyle = 'rgba(218, 186, 128, 0.52)';
        ctx.lineWidth = 1.1 * uiScale;
        ctx.strokeRect(lx, ly, lw, lh);

        ctx.font = '700 ' + Math.round(10.5 * uiScale) + 'px "PingFang SC", Georgia, serif';
        ctx.fillStyle = '#f5d491';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText('诺克维亚海图图例', lx + 10 * uiScale, ly + 8 * uiScale);

        const rows = [
          { kind: 'player',   label: '玩家当前位置与视野' },
          { kind: 'quest',    label: '当前任务目标与金线' },
          { kind: 'landmark', label: '诺克维亚地标' },
          { kind: 'npc',      label: '城镇人物与线索' },
          { kind: 'pin',      label: '自定义标记点 (点击)' },
          { kind: 'bridge',   label: '运河石桥与水岸入口' }
        ];
        ctx.font = '500 ' + Math.round(9.5 * uiScale) + 'px "PingFang SC", sans-serif';
        ctx.textBaseline = 'middle';

        for (let i = 0; i < rows.length; i++) {
          const ry = ly + (31 + i * 16.5) * uiScale;
          const ix = lx + 18 * uiScale;
          const row = rows[i];

          if (row.kind === 'player') {
            ctx.fillStyle = '#fffbeb';
            ctx.beginPath();
            ctx.moveTo(ix, ry - 4.5 * uiScale);
            ctx.lineTo(ix + 3.6 * uiScale, ry + 3.8 * uiScale);
            ctx.lineTo(ix, ry + 1.5 * uiScale);
            ctx.lineTo(ix - 3.6 * uiScale, ry + 3.8 * uiScale);
            ctx.closePath();
            ctx.fill();
          } else if (row.kind === 'quest') {
            ctx.fillStyle = '#fde047';
            ctx.beginPath();
            ctx.moveTo(ix, ry - 4.5 * uiScale);
            ctx.lineTo(ix + 4.0 * uiScale, ry);
            ctx.lineTo(ix, ry + 4.5 * uiScale);
            ctx.lineTo(ix - 4.0 * uiScale, ry);
            ctx.closePath();
            ctx.fill();
          } else if (row.kind === 'landmark') {
            drawVectorIcon(ctx, 'church', ix, ry, 4.2 * uiScale, '#ebdcc2', '#d6bc8e');
          } else if (row.kind === 'npc') {
            ctx.fillStyle = '#fde047';
            ctx.beginPath();
            ctx.arc(ix, ry, 3.0 * uiScale, 0, TWO_PI);
            ctx.fill();
          } else if (row.kind === 'pin') {
            ctx.fillStyle = '#38bdf8';
            ctx.beginPath();
            ctx.moveTo(ix, ry - 4.2 * uiScale);
            ctx.lineTo(ix + 3.8 * uiScale, ry);
            ctx.lineTo(ix, ry + 4.2 * uiScale);
            ctx.lineTo(ix - 3.8 * uiScale, ry);
            ctx.closePath();
            ctx.fill();
          } else if (row.kind === 'bridge') {
            ctx.fillStyle = '#c8a56a';
            ctx.fillRect(ix - 5 * uiScale, ry - 2.4 * uiScale, 10 * uiScale, 4.8 * uiScale);
          }

          ctx.fillStyle = '#dfd2bc';
          ctx.fillText(row.label, lx + 30 * uiScale, ry + 0.5);
        }
      }

      ctx.restore();
    }

    // ========================================================================
    // CUSTOM WAYPOINT PIN & CACHE MANAGEMENT
    // ========================================================================
    function setCustomPin(x, z, label) {
      if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
      const wb = getWorldBounds();
      const cx = clamp(x, -wb, wb);
      const cz = clamp(z, -wb, wb);
      const cy = getWalkableHeightFn(cx, cz);
      _customPin = {
        x: cx,
        y: Number.isFinite(cy) ? cy : 0.2,
        z: cz,
        label: typeof label === 'string' && label.length > 0 ? label : '自定义标记'
      };
      _pathDirty = true;
      return _customPin;
    }

    function clearCustomPin() {
      _customPin = null;
      _pathDirty = true;
    }

    function getCustomPin() {
      return _customPin ? { x: _customPin.x, y: _customPin.y, z: _customPin.z, label: _customPin.label } : null;
    }

    function invalidateCache() {
      _tileDirty = true;
      _pathDirty = true;
      _bldgSourceLen = -1;
      _navNodeCount = -1;
      _navEdgeCount = -1;
    }

    function getCurrentPath() {
      _publicPathView.length = 0;
      for (let i = 0; i < _prunedPathLen; i++) {
        _publicPathView.push(_prunedPathPts[i]);
      }
      return _publicPathView;
    }

    function getTileSpec() {
      return {
        tileSize,
        worldMin: -TILE_WORLD_HALF,
        worldMax: TILE_WORLD_HALF,
        worldSpan: TILE_WORLD_SPAN,
        metersPerPixel: TILE_WORLD_SPAN / tileSize,
        ready: _tileReady,
        bakeMs: _tileBakeMs
      };
    }

    function getDebugState() {
      ensureBuildingCache();
      ensureNavGraph();
      return {
        killerDotDrawn: false, // HARD INVARIANT: ALWAYS FALSE!
        pingActive: _pingTimer > 0,
        pingTimer: _pingTimer,
        pingDuration: _pingDuration,
        pingAlpha: computePingAlpha(),
        trailPointsCount: _trailOut.length,
        pathNodeCount: _prunedPathLen,
        navNodeCount: _navNodes.length,
        navEdgeCount: _navEdgeCount,
        buildingCount: _bldgCache.length,
        tileReady: _tileReady,
        tileSize,
        hasCustomPin: !!_customPin,
        hasTarget: _hasTarget,
        activeTarget: _hasTarget ? [_targetX, _targetY, _targetZ] : null,
        compassActive: true
      };
    }

    // Pre-warm building & nav caches right away (tile bakes lazily on first canvas draw)
    ensureBuildingCache();
    ensureNavGraph();

    return {
      // Required Public Contract
      triggerPing,
      update,
      renderMinimap,
      renderCompass,
      renderFullMap,
      getPingState,
      getGuidingTrailPoints,
      getQuestWorldMarker,
      hitTestFullMap,
      setCustomPin,
      clearCustomPin,
      invalidateCache,

      // Convenience / QA Helpers
      getRenderTrailPayload,
      getCustomPin,
      getCurrentPath,
      clampFullMapView,
      screenToWorldFullMap,
      worldToScreenFullMap,
      getTileSpec,
      getDebugState
    };
  }

  NS.MapNav = {
    create,
    DISTRICTS,
    EXTRA_POIS,
    TILE_WORLD_HALF,
    DEFAULT_TILE_SIZE,
    FULL_ZOOM_MIN,
    FULL_ZOOM_MAX,
    DEFAULT_PING_DURATION
  };
})(typeof window !== 'undefined' ? window : globalThis);


