// ===== MODULE: world_geometry.js =====
// ============================================================================
// 《十一月的萧邦 · 夜曲》 (Nocturne 3D Open World) — Round 5 AAA Architecture
// 32 Hollow Enterable Buildings, Exact Reveals, Chamfered Bevel Geometry,
// 16-Sided Hero Columns, 8-Sided Branches, Raised Dry Canal Quays,
// Solid Wall/OBB Colliders, 64m Spatial World Chunks & Museum-Grade Dynamic Actors
// Strict 18-float (72-byte) interleaved vertex format for WebGL2 PBR pipeline.
// ============================================================================
(function (root) {
  'use strict';

  const NS = (root.NOCTURNE = root.NOCTURNE || {});

  const INTERIOR_LAYER_FLAG = NS.INTERIOR_LAYER_FLAG || 32;
  if (NS.INTERIOR_LAYER_FLAG === undefined) NS.INTERIOR_LAYER_FLAG = INTERIOR_LAYER_FLAG;

  const WATER_Y = -1.25;
  const STRIDE = 18;
  const TWO_PI = Math.PI * 2;
  const WORLD_BOUNDS = 840;

  NS.WATER_Y = WATER_Y;
  NS.WORLD_BOUNDS = WORLD_BOUNDS;

  // Deterministic PRNG (Mulberry32)
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function mix(a, b, t) {
    return a + (b - a) * t;
  }

  // ==========================================================================
  // 1. DETERMINISTIC CANAL, BRIDGES, BUILDINGS MANIFEST & LOCAL FRAME HELPERS
  // ==========================================================================

  function canalCenterX(z) {
    return -135.0 - 24.0 * Math.sin(z * 0.008) - 0.0004 * z * z;
  }

  function canalCenterXDeriv(z) {
    return -24.0 * 0.008 * Math.cos(z * 0.008) - 0.0008 * z;
  }

  function canalHalfWidth(z) {
    const harborT = smoothstep(220.0, 320.0, z);
    return 13.5 + harborT * 14.0;
  }

  // Southern Venetian Lagoon shoreline Z(x) — curved natural Bacino di San Marco bay south of Piazza (+88m),
  // opening wide to the Harbor Esplanade seawall (+328m) on the West and Cypress Coastline (+328m) on the East!
  function seaEdgeZ(x) {
    if (x <= -195.0) return 328.0;
    if (x < -70.0) return mix(328.0, 88.0, smoothstep(-195.0, -70.0, x));
    if (x <= 95.0) return 88.0;
    if (x < 165.0) return mix(88.0, 328.0, smoothstep(95.0, 165.0, x));
    return 328.0;
  }

  // Winding Cliffside Via Sacra 5-segment switchback road from lower plain (195,-135) up to Hilltop Summit (340,+38m,-330)
  const VIA_SACRA_PTS = [
    [195.0, 0.20, -135.0],
    [258.0, 10.50, -162.0],
    [220.0, 22.00, -238.0],
    [292.0, 32.00, -268.0],
    [314.0, 37.50, -304.0],
    [340.0, 38.00, -330.0]
  ];

  function viaSacraInfo(x, z) {
    let bestD2 = 1e12;
    let bestY = 0.0;
    let bestS = 0.0;
    let accS = 0.0;
    for (let i = 0; i < VIA_SACRA_PTS.length - 1; i++) {
      const a = VIA_SACRA_PTS[i], b = VIA_SACRA_PTS[i + 1];
      const dx = b[0] - a[0], dz = b[2] - a[2];
      const len2 = dx * dx + dz * dz;
      const segLen = Math.sqrt(len2) || 1.0;
      const t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / len2, 0.0, 1.0);
      const px = a[0] + dx * t, pz = a[2] + dz * t;
      const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestY = mix(a[1], b[1], t);
        bestS = accS + segLen * t;
      }
      accS += segLen;
    }
    return { dist: Math.sqrt(bestD2), y: bestY, s: bestS };
  }

  // Quay promenade elevation (+1.45m cleanly above WATER_Y = -1.25 — ZERO flooding!)
  const QUAY_Y = 0.20;
  const QUAY_WIDTH = 6.5;

  // 4 True Triple-Arch Venetian Stone Bridges spanning the Grand Canal (z in [-440..+380])
  const BRIDGES = [
    { id: 'north_abbey', z: -240.0, cx: canalCenterX(-240.0), halfSpan: 18.5, halfWidth: 4.2, apex: 3.20 },
    { id: 'north',       z:  -80.0, cx: canalCenterX( -80.0), halfSpan: 18.0, halfWidth: 4.2, apex: 3.30 },
    { id: 'main',        z:   10.0, cx: canalCenterX(  10.0), halfSpan: 19.0, halfWidth: 4.8, apex: 3.55 },
    { id: 'south',       z:  170.0, cx: canalCenterX( 170.0), halfSpan: 19.0, halfWidth: 4.6, apex: 3.10 }
  ];

  // Round 8: 4 Authentic Venetian Narrow Side-Canals (Rii) & 11 Stepped Istrian-Stone Footbridges (Ponti)
  // Every Rio is > 10m clear of TRAM_CTRL & all 42 enterable BUILDINGS, with dry raised Fondamente (+0.20m).
  const _gcEast42 = canalCenterX(-42.0) + canalHalfWidth(-42.0);
  const _gcWest155 = canalCenterX(-155.0) - canalHalfWidth(-155.0);
  const _gcEast155 = canalCenterX(-155.0) + canalHalfWidth(-155.0);
  const VENETIAN_RII = [
    {
      id: 'rio_palazzo',
      name: '议事厅后水巷 (Canal del Consiglio)',
      dir: 'ew',
      coord: -42.0,
      halfW: 2.8,
      fondW: 3.0,
      min: _gcEast42 - 0.8,
      max: -73.5,
      quayJoin: _gcEast42 + QUAY_WIDTH,
      mouthSide: 'min',
      gcSide: 1,
      bedY: -3.25
    },
    {
      id: 'rio_mendicanti',
      name: '夜巡者水巷 (Canal dei Vigili)',
      dir: 'ew',
      coord: -155.0,
      halfW: 3.0,
      fondW: 3.0,
      min: -242.0,
      max: _gcWest155 + 0.8,
      quayJoin: _gcWest155 - QUAY_WIDTH,
      mouthSide: 'max',
      gcSide: -1,
      bedY: -3.25
    },
    {
      id: 'rio_santa_sofia',
      name: '灰鸦水巷 (Canal del Corvo)',
      dir: 'ew',
      coord: -155.0,
      halfW: 2.8,
      fondW: 3.0,
      min: _gcEast155 - 0.8,
      max: -80.0,
      quayJoin: _gcEast155 + QUAY_WIDTH,
      mouthSide: 'min',
      gcSide: 1,
      bedY: -3.25
    },
    {
      id: 'rio_osmarin',
      name: '琥珀水巷 (Canal d\'Ambra)',
      dir: 'ns',
      coord: 125.4,
      halfW: 2.9,
      fondW: 3.0,
      min: -38.0,
      max: 204.0,
      fondMax: 158.0,
      mouthSide: 'max',
      gcSide: 0,
      bedY: -3.25
    }
  ];

  const RIO_BRIDGES = [
    // Rio di Palazzo (z = -42.0): Canal-Mouth Ponte (carrying East Quay) + Interior Old-Town Ponte
    { id: 'ponte_palazzo_mouth',     rioId: 'rio_palazzo',     dir: 'ns', cx: _gcEast42 + QUAY_WIDTH * 0.5,  cz: -42.0,  halfSpan: 4.4, halfWidth: 3.10, apex: 1.42, isMouth: true },
    { id: 'ponte_palazzo_inner',     rioId: 'rio_palazzo',     dir: 'ns', cx: -81.3,                         cz: -42.0,  halfSpan: 4.3, halfWidth: 2.35, apex: 1.52, isMouth: false },
    // Rio dei Mendicanti (z = -155.0): Canal-Mouth Ponte (carrying West Quay) + 2 Interior West-Bank Ponti
    { id: 'ponte_mendicanti_mouth',  rioId: 'rio_mendicanti',  dir: 'ns', cx: _gcWest155 - QUAY_WIDTH * 0.5, cz: -155.0, halfSpan: 4.6, halfWidth: 3.10, apex: 1.44, isMouth: true },
    { id: 'ponte_mendicanti_e',      rioId: 'rio_mendicanti',  dir: 'ns', cx: -173.2,                        cz: -155.0, halfSpan: 4.5, halfWidth: 2.35, apex: 1.54, isMouth: false },
    { id: 'ponte_mendicanti_w',      rioId: 'rio_mendicanti',  dir: 'ns', cx: -216.0,                        cz: -155.0, halfSpan: 4.5, halfWidth: 2.35, apex: 1.48, isMouth: false },
    // Rio di Santa Sofia (z = -155.0): Canal-Mouth Ponte (carrying East Quay) + Interior Sighs-Canyon Ponte
    { id: 'ponte_santa_sofia_mouth', rioId: 'rio_santa_sofia', dir: 'ns', cx: _gcEast155 + QUAY_WIDTH * 0.5, cz: -155.0, halfSpan: 4.4, halfWidth: 3.10, apex: 1.42, isMouth: true },
    { id: 'ponte_santa_sofia_inner', rioId: 'rio_santa_sofia', dir: 'ns', cx: -90.5,                         cz: -155.0, halfSpan: 4.3, halfWidth: 2.35, apex: 1.50, isMouth: false },
    // Rio dell'Osmarin (x = +125.4): 3 Interior Quarter Ponti + Lagoon Promenade Ponte (z = +74.0)
    { id: 'ponte_osmarin_n',         rioId: 'rio_osmarin',     dir: 'ew', cx: 125.4,                         cz: -16.0,  halfSpan: 4.4, halfWidth: 2.35, apex: 1.48, isMouth: false },
    { id: 'ponte_osmarin_mid',       rioId: 'rio_osmarin',     dir: 'ew', cx: 125.4,                         cz:  16.0,  halfSpan: 4.4, halfWidth: 2.35, apex: 1.54, isMouth: false },
    { id: 'ponte_osmarin_s',         rioId: 'rio_osmarin',     dir: 'ew', cx: 125.4,                         cz:  52.0,  halfSpan: 4.4, halfWidth: 2.35, apex: 1.46, isMouth: false },
    { id: 'ponte_osmarin_prom',      rioId: 'rio_osmarin',     dir: 'ew', cx: 125.4,                         cz:  74.0,  halfSpan: 4.6, halfWidth: 2.85, apex: 1.40, isMouth: false }
  ];

  function isInRioGrandCanalMouth(side, z, pad) {
    const p = pad || 0.0;
    for (let i = 0; i < VENETIAN_RII.length; i++) {
      const r = VENETIAN_RII[i];
      if (r.gcSide === side && Math.abs(z - r.coord) < r.halfW + p) return true;
    }
    return false;
  }

  // Shared Piano Pavilion & Grand Piano coordinates (used by static + dynamic 88 keys)
  const PIANO_SPEC = {
    cx: 140.0,
    cz: -90.0,
    terraceY: 0.60,
    floorY: 1.35,
    pianoX: 140.0,
    pianoZ: -90.1,
    pianoAngle: 0.46,
    keyBaseY: 1.35 + 0.74,
    keyLocalZ: 0.86,
    keySpan: 1.24
  };

  const CONSERVATORY_BOUNDS = {
    cx: -50.0,
    cz: -265.0,
    halfW: 9.0,
    halfD: 11.0,
    maxY: 18.5
  };
  NS.CONSERVATORY_BOUNDS = CONSERVATORY_BOUNDS;

  // Authoritative Local-to-World Building Frame Transform (#32 Contract):
  // forward(yaw) = (sin(yaw), 0, -cos(yaw)) = +lz (front facade outward normal)
  // right(yaw)   = (cos(yaw), 0,  sin(yaw)) = +lx
  function buildingLocalToWorld(b, lx, ly, lz) {
    const sy = Math.sin(b.yaw), cy = Math.cos(b.yaw);
    return [
      b.cx + lx * cy + lz * sy,
      b.floorY + ly,
      b.cz + lx * sy - lz * cy
    ];
  }

  function worldToBuildingLocal(b, wx, wy, wz) {
    const sy = Math.sin(b.yaw), cy = Math.cos(b.yaw);
    const dx = wx - b.cx, dz = wz - b.cz;
    return [
      dx * cy + dz * sy,
      wy - b.floorY,
      dx * sy - dz * cy
    ];
  }

  NS.buildingLocalToWorld = buildingLocalToWorld;
  NS.worldToBuildingLocal = worldToBuildingLocal;

  // Build authoritative NOCTURNE.BUILDINGS manifest (all enterable: true!)
  function createBuildingsManifest() {
    const list = [];

    // 1. Venetian Gothic Cathedral Nave (North edge of 100x140m Grand Piazza San Marco)
    list.push({
      id: 'cathedral',
      kind: 'cathedral',
      interiorType: 'nave',
      cx: 0.0,
      cz: -78.8,
      yaw: Math.PI, // +lz points South (+Z) toward Piazza at z = -59.8
      width: 20.0,
      depth: 38.0,
      floorY: 1.04,
      interiorHeight: 20.6,
      wallThickness: 0.90,
      enterable: true,
      doors: [
        { id: 'door_cathedral_main', lx: 0.0, width: 3.8, height: 5.8, leaves: 2, archTop: true }
      ],
      windows: [
        { lx: 0.0, ly: 16.0, lz: 19.0, w: 6.8, h: 6.8, nx: 0, nz: 1, stained: true, arch: 'circle' },
        { lx: -6.2, ly: 4.2, lz: 19.0, w: 1.9, h: 5.2, nx: 0, nz: 1, stained: true },
        { lx:  6.2, ly: 4.2, lz: 19.0, w: 1.9, h: 5.2, nx: 0, nz: 1, stained: true },
        { lx: -10.0, ly: 15.4, lz: -12.0, w: 2.1, h: 5.2, nx: -1, nz: 0, stained: true },
        { lx: -10.0, ly: 15.4, lz:  -4.0, w: 2.1, h: 5.2, nx: -1, nz: 0, stained: true },
        { lx: -10.0, ly: 15.4, lz:   4.0, w: 2.1, h: 5.2, nx: -1, nz: 0, stained: true },
        { lx: -10.0, ly: 15.4, lz:  12.0, w: 2.1, h: 5.2, nx: -1, nz: 0, stained: true },
        { lx:  10.0, ly: 15.4, lz: -12.0, w: 2.1, h: 5.2, nx:  1, nz: 0, stained: true },
        { lx:  10.0, ly: 15.4, lz:  -4.0, w: 2.1, h: 5.2, nx:  1, nz: 0, stained: true },
        { lx:  10.0, ly: 15.4, lz:   4.0, w: 2.1, h: 5.2, nx:  1, nz: 0, stained: true },
        { lx:  10.0, ly: 15.4, lz:  12.0, w: 2.1, h: 5.2, nx:  1, nz: 0, stained: true },
        { lx: -3.6, ly: 8.5, lz: -19.0, w: 2.0, h: 8.4, nx: 0, nz: -1, stained: true },
        { lx:  0.0, ly: 8.5, lz: -19.0, w: 2.0, h: 8.4, nx: 0, nz: -1, stained: true },
        { lx:  3.6, ly: 8.5, lz: -19.0, w: 2.0, h: 8.4, nx: 0, nz: -1, stained: true }
      ]
    });

    // 2. 62m Venetian Campanile Clocktower at (-28, -60)
    list.push({
      id: 'campanile',
      kind: 'campanile',
      interiorType: 'watchmaker',
      cx: -28.0,
      cz: -60.0,
      yaw: Math.PI,
      width: 8.8,
      depth: 8.8,
      floorY: 0.12,
      interiorHeight: 6.0,
      wallThickness: 0.75,
      enterable: true,
      doors: [
        { id: 'door_campanile_main', lx: 0.0, width: 1.5, height: 2.9, leaves: 1, archTop: true }
      ],
      windows: [
        { lx: -4.4, ly: 3.6, lz: 0.0, w: 1.2, h: 2.4, nx: -1, nz: 0, stained: false },
        { lx:  4.4, ly: 3.6, lz: 0.0, w: 1.2, h: 2.4, nx:  1, nz: 0, stained: false }
      ]
    });

    // 3. Elysium Hilltop Cemetery Mausoleum Crypt at (+362, +38m, -352)
    list.push({
      id: 'mausoleum',
      kind: 'mausoleum',
      interiorType: 'crypt',
      cx: 362.0,
      cz: -352.0,
      yaw: -Math.PI * 0.75, // SW toward Hilltop Cemetery Plaza (340, -330)
      width: 8.4,
      depth: 9.4,
      floorY: 38.04,
      interiorHeight: 5.6,
      wallThickness: 0.65,
      enterable: true,
      doors: [
        { id: 'door_mausoleum_main', lx: 0.0, width: 1.85, height: 3.2, leaves: 2, archTop: true }
      ],
      windows: [
        { lx: -4.2, ly: 3.2, lz: 0.0, w: 0.95, h: 2.5, nx: -1, nz: 0, stained: true },
        { lx:  4.2, ly: 3.2, lz: 0.0, w: 0.95, h: 2.5, nx:  1, nz: 0, stained: true }
      ]
    });

    // 4. Grand Harbor Victorian Tram Station Waiting Room at (-255, +285)
    list.push({
      id: 'tram_station',
      kind: 'tram_station',
      interiorType: 'waiting_room',
      cx: -255.0,
      cz: 285.0,
      yaw: Math.PI * 0.5, // faces East (+X) onto Harbor Esplanade & Tram Platform
      width: 12.0,
      depth: 5.6,
      floorY: 0.24,
      interiorHeight: 4.1,
      wallThickness: 0.44,
      enterable: true,
      doors: [
        { id: 'door_tram_station_main', lx: 0.0, width: 1.8, height: 2.75, leaves: 2, archTop: false }
      ],
      windows: [
        { lx: -3.6, ly: 1.9, lz: 2.8, w: 2.4, h: 2.0, nx: 0, nz: 1, stained: false, arch: 'none' },
        { lx:  3.6, ly: 1.9, lz: 2.8, w: 2.4, h: 2.0, nx: 0, nz: 1, stained: false, arch: 'none' },
        { lx: -6.0, ly: 1.9, lz: 0.0, w: 2.2, h: 2.0, nx: -1, nz: 0, stained: false, arch: 'none' },
        { lx:  6.0, ly: 1.9, lz: 0.0, w: 2.2, h: 2.0, nx:  1, nz: 0, stained: false, arch: 'none' }
      ]
    });

    // 5. Harbor Stone Lighthouse Base Room on Breakwater Pier at (-145, +355)
    list.push({
      id: 'lighthouse',
      kind: 'lighthouse',
      interiorType: 'lighthouse_room',
      cx: -145.0,
      cz: 355.0,
      yaw: -Math.PI * 0.5, // faces West/NW toward Breakwater Causeway
      width: 5.8,
      depth: 5.8,
      floorY: 0.28,
      interiorHeight: 4.8,
      wallThickness: 0.55,
      enterable: true,
      doors: [
        { id: 'door_lighthouse_main', lx: 0.0, width: 1.3, height: 2.45, leaves: 1, archTop: true }
      ],
      windows: [
        { lx: 0.0, ly: 2.35, lz: -2.9, w: 0.9, h: 1.6, nx: 0, nz: -1, stained: false },
        { lx: 2.9, ly: 2.35, lz:  0.0, w: 0.9, h: 1.6, nx: 1, nz:  0, stained: false }
      ]
    });

    // 6. Black Victorian Glass Conservatory at (-50, -265)
    list.push({
      id: 'conservatory',
      kind: 'conservatory',
      interiorType: 'glasshouse',
      cx: -50.0,
      cz: -265.0,
      yaw: Math.PI, // faces South (+Z) toward Sunken Sculpture Gardens
      width: 18.0,
      depth: 22.0,
      floorY: 0.36,
      interiorHeight: 6.4,
      wallThickness: 0.45,
      enterable: true,
      doors: [
        { id: 'door_conservatory_main', lx: 0.0, width: 3.2, height: 4.4, leaves: 2, archTop: true }
      ],
      windows: [
        { lx: -5.6, ly: 3.4, lz: 11.0, w: 3.8, h: 4.6, nx: 0, nz: 1, stained: false, arch: 'none' },
        { lx:  5.6, ly: 3.4, lz: 11.0, w: 3.8, h: 4.6, nx: 0, nz: 1, stained: false, arch: 'none' },
        { lx: -5.6, ly: 3.4, lz: -11.0, w: 3.8, h: 4.6, nx: 0, nz: -1, stained: false, arch: 'none' },
        { lx:  0.0, ly: 3.4, lz: -11.0, w: 3.8, h: 4.6, nx: 0, nz: -1, stained: false, arch: 'none' },
        { lx:  5.6, ly: 3.4, lz: -11.0, w: 3.8, h: 4.6, nx: 0, nz: -1, stained: false, arch: 'none' },
        { lx: -9.0, ly: 3.4, lz: -6.5, w: 4.6, h: 4.6, nx: -1, nz: 0, stained: false, arch: 'none' },
        { lx: -9.0, ly: 3.4, lz:  0.0, w: 4.6, h: 4.6, nx: -1, nz: 0, stained: false, arch: 'none' },
        { lx: -9.0, ly: 3.4, lz:  6.5, w: 4.6, h: 4.6, nx: -1, nz: 0, stained: false, arch: 'none' },
        { lx:  9.0, ly: 3.4, lz: -6.5, w: 4.6, h: 4.6, nx:  1, nz: 0, stained: false, arch: 'none' },
        { lx:  9.0, ly: 3.4, lz:  0.0, w: 4.6, h: 4.6, nx:  1, nz: 0, stained: false, arch: 'none' },
        { lx:  9.0, ly: 3.4, lz:  6.5, w: 4.6, h: 4.6, nx:  1, nz: 0, stained: false, arch: 'none' }
      ]
    });

    // 7. Forsaken Old Abbey Chapel & Clockwork Asylum Wing Courtyard (-285, -210)
    list.push({
      id: 'old_abbey',
      kind: 'old_abbey',
      interiorType: 'abbey_chapel',
      cx: -302.0,
      cz: -210.0,
      yaw: Math.PI * 0.5, // faces East (+X) into Abbey Courtyard
      width: 14.0,
      depth: 22.0,
      floorY: 0.48,
      interiorHeight: 11.5,
      wallThickness: 0.70,
      enterable: true,
      doors: [
        { id: 'door_old_abbey_main', lx: 0.0, width: 2.6, height: 4.2, leaves: 2, archTop: true }
      ],
      windows: [
        { lx: -4.2, ly: 3.6, lz: 11.0, w: 1.5, h: 3.8, nx: 0, nz: 1, stained: true },
        { lx:  4.2, ly: 3.6, lz: 11.0, w: 1.5, h: 3.8, nx: 0, nz: 1, stained: true },
        { lx: -7.0, ly: 5.2, lz: -4.8, w: 1.6, h: 4.4, nx: -1, nz: 0, stained: true },
        { lx: -7.0, ly: 5.2, lz:  4.8, w: 1.6, h: 4.4, nx: -1, nz: 0, stained: true },
        { lx:  7.0, ly: 5.2, lz: -4.8, w: 1.6, h: 4.4, nx:  1, nz: 0, stained: true },
        { lx:  7.0, ly: 5.2, lz:  4.8, w: 1.6, h: 4.4, nx:  1, nz: 0, stained: true },
        { lx:  0.0, ly: 5.5, lz: -11.0, w: 2.2, h: 5.2, nx: 0, nz: -1, stained: true }
      ]
    });

    list.push({
      id: 'asylum_wing',
      kind: 'asylum_wing',
      interiorType: 'asylum_ward',
      cx: -268.0,
      cz: -228.0,
      yaw: Math.PI, // faces South (+Z) into Abbey Courtyard
      width: 18.0,
      depth: 11.0,
      floorY: 0.42,
      interiorHeight: 4.2,
      wallThickness: 0.55,
      enterable: true,
      doors: [
        { id: 'door_asylum_wing_main', lx: 0.0, width: 1.8, height: 2.8, leaves: 2, archTop: true }
      ],
      windows: [
        { lx: -5.2, ly: 2.0, lz: 5.5, w: 1.9, h: 2.2, nx: 0, nz: 1, stained: false },
        { lx:  5.2, ly: 2.0, lz: 5.5, w: 1.9, h: 2.2, nx: 0, nz: 1, stained: false },
        { lx: -4.8, ly: 2.0, lz: -5.5, w: 1.8, h: 2.1, nx: 0, nz: -1, stained: false },
        { lx:  4.8, ly: 2.0, lz: -5.5, w: 1.8, h: 2.1, nx: 0, nz: -1, stained: false }
      ]
    });

    // 8. Grand Piazza San Marco Colonnade Palazzos (x = ±60, porticoes to x = ±50) + Canalfront & Harbor Palazzos
    const plazaSpecs = [
      // West side of Piazza facing East (+X -> yaw = +PI/2)
      { cx: -60.0, cz:  32.0, w: 16.0, d: 11.0, stories: 4, yaw:  Math.PI * 0.5, type: 'cafe',        hasPortico: true },
      { cx: -60.0, cz:  10.0, w: 16.0, d: 11.0, stories: 3, yaw:  Math.PI * 0.5, type: 'music_salon', hasPortico: true },
      { cx: -60.0, cz: -12.0, w: 16.0, d: 11.0, stories: 4, yaw:  Math.PI * 0.5, type: 'bookshop',    hasPortico: true },
      // East side of Piazza facing West (-X -> yaw = -PI/2)
      { cx:  60.0, cz:  32.0, w: 16.0, d: 11.0, stories: 4, yaw: -Math.PI * 0.5, type: 'library',     hasPortico: true },
      { cx:  60.0, cz:  10.0, w: 16.0, d: 11.0, stories: 3, yaw: -Math.PI * 0.5, type: 'flower_shop', hasPortico: true },
      { cx:  60.0, cz: -12.0, w: 16.0, d: 11.0, stories: 4, yaw: -Math.PI * 0.5, type: 'watchmaker',  hasPortico: true },
      { cx:  60.0, cz: -34.0, w: 16.0, d: 11.0, stories: 3, yaw: -Math.PI * 0.5, type: 'cafe',        hasPortico: true },
      { cx:  60.0, cz:  54.0, w: 16.0, d: 11.0, stories: 4, yaw: -Math.PI * 0.5, type: 'apartment',   hasPortico: true },
      { cx: -60.0, cz:  54.0, w: 16.0, d: 11.0, stories: 4, yaw:  Math.PI * 0.5, type: 'apartment',   hasPortico: true },
      { cx: -60.0, cz: -34.0, w: 16.0, d: 11.0, stories: 3, yaw:  Math.PI * 0.5, type: 'watchmaker',  hasPortico: true }
    ];

    const canalTypes = ['cafe', 'bookshop', 'music_salon', 'library', 'flower_shop', 'watchmaker', 'apartment'];
    let pIdx = 0;

    const addPalazzoEntry = (cx, cz, w, d, stories, yaw, floorY, type, seed, extra) => {
      const id = 'palazzo_' + (pIdx++);
      const isDouble = (type === 'cafe' || type === 'library' || type === 'music_salon' || type === 'flower_shop');
      const winOff = w * 0.30;
      list.push(Object.assign({
        id,
        kind: 'palazzo',
        interiorType: type,
        cx, cz, yaw,
        width: w,
        depth: d,
        stories,
        seed,
        floorY,
        interiorHeight: 3.85,
        wallThickness: 0.55,
        enterable: true,
        doors: [
          {
            id: 'door_' + id,
            lx: 0.0,
            width: isDouble ? 1.56 : 1.24,
            height: 2.70,
            leaves: isDouble ? 2 : 1,
            archTop: true
          }
        ],
        windows: [
          { lx: -winOff, ly: 1.82, lz: d * 0.5, w: 1.80, h: 2.10, nx: 0, nz: 1, stained: false },
          { lx:  winOff, ly: 1.82, lz: d * 0.5, w: 1.80, h: 2.10, nx: 0, nz: 1, stained: false }
        ]
      }, extra || {}));
    };

    let seed = 4201;
    for (const ps of plazaSpecs) {
      addPalazzoEntry(ps.cx, ps.cz, ps.w, ps.d, ps.stories, ps.yaw, 0.08, ps.type, seed++, { hasPortico: !!ps.hasPortico });
    }

    // 20 Canalfront Venetian Palazzos along the expanded Grand Canal (z in [-210..+148])
    const canalZs = [-210, -172, -138, -108, -56, -24, 34, 66, 115, 148];
    for (let i = 0; i < canalZs.length; i++) {
      const z = canalZs[i];
      const cx = canalCenterX(z);
      const hw = canalHalfWidth(z);
      const slope = (canalCenterX(z + 4) - canalCenterX(z - 4)) / 8.0;
      const bankAng = Math.atan2(slope, 1.0);

      // East bank palazzo facing West (-X) onto canal quay
      const eX = cx + hw + 11.4;
      addPalazzoEntry(
        eX, z, 13.0, 9.6, 3 + (i % 3),
        -Math.PI * 0.5 - bankAng, 0.22,
        canalTypes[(i * 2) % canalTypes.length], seed++
      );

      // West bank palazzo facing East (+X) onto canal quay
      const wX = cx - hw - 11.4;
      addPalazzoEntry(
        wX, z, 13.2, 9.6, 3 + ((i + 1) % 3),
        Math.PI * 0.5 - bankAng, 0.22,
        canalTypes[(i * 2 + 3) % canalTypes.length], seed++
      );
    }

    // 4 Grand Harbor Esplanade Palazzos & Maritime Guild Houses (SW Harbor)
    const harborSpecs = [
      { cx: -292.0, cz: 266.0, w: 15.0, d: 10.0, stories: 3, yaw: Math.PI * 0.5, type: 'cafe' },
      { cx: -292.0, cz: 296.0, w: 15.0, d: 10.0, stories: 3, yaw: Math.PI * 0.5, type: 'apartment' },
      { cx: -322.0, cz: 248.0, w: 15.0, d: 10.0, stories: 4, yaw: Math.PI,       type: 'bookshop' },
      { cx: -346.0, cz: 248.0, w: 15.0, d: 10.0, stories: 3, yaw: Math.PI,       type: 'watchmaker' }
    ];
    for (const hs of harborSpecs) {
      addPalazzoEntry(hs.cx, hs.cz, hs.w, hs.d, hs.stories, hs.yaw, 0.24, hs.type, seed++);
    }

    // Round 9: +14 New Enterable Hollow Venetian Buildings (42 -> 56 Total Enterable Rooms!)
    // Includes North City Gate Guardhouse, Rio di Palazzo Mask Atelier, Strada Nuova shops,
    // Rio dell'Osmarin waterfront salons, Eastern Arsenale Vecchio, Rio dei Mendicanti & Western Santa Chiara!
    const round9Buildings = [
      {
        id: 'city_gate_guardhouse', doorId: 'door_city_gate_guardhouse',
        cx: -11.5, cz: -318.0, w: 9.8, d: 8.4, stories: 3, yaw: Math.PI * 0.5, floorY: 0.28,
        interiorHeight: 3.95, wallThickness: 0.55, type: 'guardhouse', doubleDoor: true, doorW: 1.72, doorH: 2.85, noRearWing: true
      },
      {
        id: 'mask_atelier', doorId: 'door_mask_atelier',
        cx: -87.6, cz: -31.1, w: 9.2, d: 8.4, stories: 4, yaw: 0.0, floorY: 0.22,
        interiorHeight: 4.0, wallThickness: 0.45, type: 'mask_shop', doubleDoor: true, noRearWing: true
      },
      {
        id: 'apothecary_shop', doorId: 'door_apothecary_shop',
        cx: 14.0, cz: -274.0, w: 10.2, d: 8.8, stories: 4, yaw: -Math.PI * 0.5, floorY: 0.22,
        interiorHeight: 4.0, wallThickness: 0.45, type: 'apothecary', doubleDoor: true, noRearWing: true
      },
      {
        id: 'strada_bacaro', doorId: 'door_strada_bacaro',
        cx: -14.0, cz: -274.0, w: 10.4, d: 8.8, stories: 4, yaw: Math.PI * 0.5, floorY: 0.22,
        interiorHeight: 4.0, wallThickness: 0.45, type: 'bacaro', doubleDoor: true, noRearWing: true
      },
      {
        id: 'strada_bookshop', doorId: 'door_strada_bookshop',
        cx: 14.0, cz: -236.0, w: 10.2, d: 8.8, stories: 4, yaw: -Math.PI * 0.5, floorY: 0.20,
        interiorHeight: 4.0, wallThickness: 0.45, type: 'bookshop', doubleDoor: false, noRearWing: true
      },
      {
        id: 'strada_cafe', doorId: 'door_strada_cafe',
        cx: -14.0, cz: -236.0, w: 10.2, d: 8.8, stories: 3, yaw: Math.PI * 0.5, floorY: 0.20,
        interiorHeight: 4.0, wallThickness: 0.45, type: 'cafe', doubleDoor: true, noRearWing: true
      },
      {
        id: 'osmarin_bacaro', doorId: 'door_osmarin_bacaro',
        cx: 114.2, cz: 8.2, w: 9.2, d: 8.8, stories: 4, yaw: Math.PI * 0.5, floorY: 0.20,
        interiorHeight: 4.0, wallThickness: 0.45, type: 'bacaro', doubleDoor: true, noRearWing: true
      },
      {
        id: 'osmarin_music_salon', doorId: 'door_osmarin_music_salon',
        cx: 136.8, cz: 26.6, w: 10.4, d: 8.8, stories: 4, yaw: -Math.PI * 0.5, floorY: 0.20,
        interiorHeight: 4.1, wallThickness: 0.45, type: 'music_salon', doubleDoor: true, noRearWing: true
      },
      {
        id: 'arsenale_guildhall', doorId: 'door_arsenale_guildhall',
        cx: 210.0, cz: 6.0, w: 12.6, d: 9.6, stories: 4, yaw: Math.PI, floorY: 0.20,
        interiorHeight: 4.3, wallThickness: 0.50, type: 'library', doubleDoor: true, noRearWing: true
      },
      {
        id: 'arsenale_tavern', doorId: 'door_arsenale_tavern',
        cx: 210.0, cz: 34.0, w: 11.4, d: 9.0, stories: 3, yaw: 0.0, floorY: 0.20,
        interiorHeight: 4.0, wallThickness: 0.45, type: 'bacaro', doubleDoor: true, noRearWing: true
      },
      {
        id: 'arsenale_watchmaker', doorId: 'door_arsenale_watchmaker',
        cx: 236.0, cz: 20.0, w: 10.4, d: 8.8, stories: 3, yaw: -Math.PI * 0.5, floorY: 0.20,
        interiorHeight: 4.0, wallThickness: 0.45, type: 'watchmaker', doubleDoor: false, noRearWing: true
      },
      {
        id: 'mendicanti_florist', doorId: 'door_mendicanti_florist',
        cx: -194.2, cz: -142.8, w: 10.0, d: 9.0, stories: 4, yaw: 0.0, floorY: 0.20,
        interiorHeight: 4.0, wallThickness: 0.45, type: 'flower_shop', doubleDoor: false, noRearWing: true
      },
      {
        id: 'santa_chiara_mask_shop', doorId: 'door_santa_chiara_mask_shop',
        cx: -302.0, cz: -46.0, w: 10.6, d: 8.8, stories: 4, yaw: Math.PI, floorY: 0.20,
        interiorHeight: 4.0, wallThickness: 0.45, type: 'mask_shop', doubleDoor: true, noRearWing: true
      },
      {
        id: 'santa_chiara_apothecary', doorId: 'door_santa_chiara_apothecary',
        cx: -302.0, cz: -18.0, w: 10.6, d: 8.8, stories: 4, yaw: 0.0, floorY: 0.20,
        interiorHeight: 4.0, wallThickness: 0.45, type: 'apothecary', doubleDoor: false, noRearWing: true
      }
    ];
    for (const rb of round9Buildings) {
      const winOff = rb.w * 0.30;
      const isDbl = !!rb.doubleDoor;
      list.push({
        id: rb.id,
        kind: 'palazzo',
        interiorType: rb.type,
        cx: rb.cx,
        cz: rb.cz,
        yaw: rb.yaw,
        width: rb.w,
        depth: rb.d,
        stories: rb.stories,
        floorY: rb.floorY,
        interiorHeight: rb.interiorHeight,
        wallThickness: rb.wallThickness || 0.45,
        seed: seed++,
        enterable: true,
        noRearWing: !!rb.noRearWing,
        doors: [
          {
            id: rb.doorId,
            lx: 0.0,
            width: rb.doorW || (isDbl ? 1.56 : 1.24),
            height: rb.doorH || 2.70,
            leaves: isDbl ? 2 : 1,
            archTop: true
          }
        ],
        windows: [
          { lx: -winOff, ly: 1.82, lz: rb.d * 0.5, w: 1.72, h: 2.05, nx: 0, nz: 1, stained: false },
          { lx:  winOff, ly: 1.82, lz: rb.d * 0.5, w: 1.72, h: 2.05, nx: 0, nz: 1, stained: false }
        ]
      });
    }

    // M2 Map Expansion: +36 Enterable Venetian Buildings (56 -> 92 Total Enterable Rooms!)
    // Distributed across North Terraferma/Strada Nuova (+8), East Arsenale Nuovo/San Pietro (+10),
    // West Santa Chiara/San Polo/Docklands (+10), SE Lido Promenade (+4), and NW Abbey Cloister Row (+4).
    const round10ExpandedBuildings = [];
    {
      const pushCanalPair = (idPrefix, z, eType, wType, eStories, wStories) => {
        const ccx = canalCenterX(z);
        const chw = canalHalfWidth(z);
        const slope = (canalCenterX(z + 4) - canalCenterX(z - 4)) / 8.0;
        const bankAng = Math.atan2(slope, 1.0);
        round10ExpandedBuildings.push({
          id: idPrefix + '_e', doorId: 'door_' + idPrefix + '_e',
          cx: ccx + chw + 11.4, cz: z, w: 13.0, d: 9.6, stories: eStories,
          yaw: -Math.PI * 0.5 - bankAng, floorY: 0.22, interiorHeight: 3.95, wallThickness: 0.50,
          type: eType, doubleDoor: true, noRearWing: true
        });
        round10ExpandedBuildings.push({
          id: idPrefix + '_w', doorId: 'door_' + idPrefix + '_w',
          cx: ccx - chw - 11.4, cz: z, w: 13.2, d: 9.6, stories: wStories,
          yaw: Math.PI * 0.5 - bankAng, floorY: 0.22, interiorHeight: 3.95, wallThickness: 0.50,
          type: wType, doubleDoor: (wType === 'cafe' || wType === 'library' || wType === 'music_salon' || wType === 'flower_shop' || wType === 'bacaro'), noRearWing: true
        });
      };
      // 1. North Terraferma & Northern Grand Canalfront (+8 buildings)
      pushCanalPair('terraferma_canal_n1', -400.0, 'bacaro', 'apartment', 3, 4);
      pushCanalPair('terraferma_canal_n2', -455.0, 'cafe',   'bookshop',  4, 3);
      round10ExpandedBuildings.push(
        { id: 'terraferma_inn_w',     doorId: 'door_terraferma_inn_w',     cx: -34.0, cz: -396.0, w: 11.6, d: 9.2, stories: 3, yaw:  Math.PI * 0.5, floorY: 0.22, interiorHeight: 3.95, type: 'bacaro',     doubleDoor: true,  noRearWing: true },
        { id: 'terraferma_customs_e', doorId: 'door_terraferma_customs_e', cx:  34.0, cz: -396.0, w: 11.6, d: 9.2, stories: 3, yaw: -Math.PI * 0.5, floorY: 0.22, interiorHeight: 3.95, type: 'guardhouse', doubleDoor: true,  noRearWing: true },
        { id: 'terraferma_stables_w', doorId: 'door_terraferma_stables_w', cx: -34.0, cz: -438.0, w: 11.2, d: 9.0, stories: 3, yaw:  Math.PI * 0.5, floorY: 0.22, interiorHeight: 3.95, type: 'apothecary', doubleDoor: false, noRearWing: true },
        { id: 'terraferma_guild_e',   doorId: 'door_terraferma_guild_e',   cx:  34.0, cz: -438.0, w: 11.2, d: 9.0, stories: 4, yaw: -Math.PI * 0.5, floorY: 0.22, interiorHeight: 4.00, type: 'library',    doubleDoor: true,  noRearWing: true }
      );

      // 2. East Arsenale Nuovo & San Pietro Quarter (+10 buildings)
      round10ExpandedBuildings.push(
        { id: 'arsenale_nuovo_shipwright', doorId: 'door_arsenale_nuovo_shipwright', cx: 296.0, cz: -52.0, w: 12.0, d: 9.2, stories: 3, yaw: Math.PI, floorY: 0.22, interiorHeight: 4.00, type: 'watchmaker',  doubleDoor: false, noRearWing: true },
        { id: 'arsenale_nuovo_sailmaker',  doorId: 'door_arsenale_nuovo_sailmaker',  cx: 336.0, cz: -52.0, w: 11.6, d: 9.0, stories: 4, yaw: Math.PI, floorY: 0.22, interiorHeight: 3.95, type: 'apartment',   doubleDoor: false, noRearWing: true },
        { id: 'san_pietro_chapel_house',   doorId: 'door_san_pietro_chapel_house',   cx: 376.0, cz: -52.0, w: 11.4, d: 9.0, stories: 4, yaw: Math.PI, floorY: 0.22, interiorHeight: 4.05, type: 'library',     doubleDoor: true,  noRearWing: true },
        { id: 'arsenale_nuovo_ropeloft',   doorId: 'door_arsenale_nuovo_ropeloft',   cx: 296.0, cz:   4.0, w: 11.6, d: 9.0, stories: 3, yaw: 0.0,     floorY: 0.22, interiorHeight: 3.95, type: 'bookshop',    doubleDoor: false, noRearWing: true },
        { id: 'arsenale_nuovo_bacaro',     doorId: 'door_arsenale_nuovo_bacaro',     cx: 336.0, cz:   4.0, w: 11.4, d: 9.0, stories: 3, yaw: 0.0,     floorY: 0.22, interiorHeight: 4.00, type: 'bacaro',      doubleDoor: true,  noRearWing: true },
        { id: 'san_pietro_apothecary',     doorId: 'door_san_pietro_apothecary',     cx: 376.0, cz:   4.0, w: 11.2, d: 9.0, stories: 4, yaw: 0.0,     floorY: 0.22, interiorHeight: 3.95, type: 'apothecary',  doubleDoor: false, noRearWing: true },
        { id: 'san_pietro_cafe',           doorId: 'door_san_pietro_cafe',           cx: 304.0, cz:  48.0, w: 11.4, d: 9.0, stories: 3, yaw: Math.PI, floorY: 0.22, interiorHeight: 3.95, type: 'cafe',        doubleDoor: true,  noRearWing: true },
        { id: 'san_pietro_mask_shop',      doorId: 'door_san_pietro_mask_shop',      cx: 348.0, cz:  48.0, w: 11.2, d: 9.0, stories: 4, yaw: Math.PI, floorY: 0.22, interiorHeight: 4.00, type: 'mask_shop',   doubleDoor: true,  noRearWing: true },
        { id: 'san_pietro_salon',          doorId: 'door_san_pietro_salon',          cx: 326.0, cz:  92.0, w: 11.6, d: 9.0, stories: 4, yaw: 0.0,     floorY: 0.22, interiorHeight: 4.05, type: 'music_salon', doubleDoor: true,  noRearWing: true },
        { id: 'san_pietro_florist',        doorId: 'door_san_pietro_florist',        cx: 372.0, cz:  92.0, w: 11.2, d: 9.0, stories: 3, yaw: 0.0,     floorY: 0.22, interiorHeight: 3.95, type: 'flower_shop', doubleDoor: true,  noRearWing: true }
      );

      // 3. West Santa Chiara, San Polo & Docklands (+10 buildings)
      round10ExpandedBuildings.push(
        { id: 'santa_chiara_cafe',     doorId: 'door_santa_chiara_cafe',     cx: -384.0, cz: -96.0, w: 11.4, d: 9.0, stories: 4, yaw:  Math.PI * 0.5, floorY: 0.22, interiorHeight: 3.95, type: 'cafe',        doubleDoor: true,  noRearWing: true },
        { id: 'santa_chiara_bookshop', doorId: 'door_santa_chiara_bookshop', cx: -384.0, cz: -54.0, w: 11.4, d: 9.0, stories: 3, yaw:  Math.PI * 0.5, floorY: 0.22, interiorHeight: 3.95, type: 'bookshop',    doubleDoor: false, noRearWing: true },
        { id: 'santa_chiara_salon',    doorId: 'door_santa_chiara_salon',    cx: -384.0, cz: -12.0, w: 11.4, d: 9.0, stories: 4, yaw:  Math.PI * 0.5, floorY: 0.22, interiorHeight: 4.05, type: 'music_salon', doubleDoor: true,  noRearWing: true },
        { id: 'san_polo_watchmaker',   doorId: 'door_san_polo_watchmaker',   cx: -384.0, cz:  32.0, w: 11.2, d: 9.0, stories: 3, yaw:  Math.PI * 0.5, floorY: 0.22, interiorHeight: 3.95, type: 'watchmaker',  doubleDoor: false, noRearWing: true },
        { id: 'san_polo_bacaro',       doorId: 'door_san_polo_bacaro',       cx: -384.0, cz:  76.0, w: 11.2, d: 9.0, stories: 4, yaw:  Math.PI * 0.5, floorY: 0.22, interiorHeight: 4.00, type: 'bacaro',      doubleDoor: true,  noRearWing: true },
        { id: 'san_polo_library',      doorId: 'door_san_polo_library',      cx: -304.0, cz:  68.0, w: 11.6, d: 9.2, stories: 4, yaw: -Math.PI * 0.5, floorY: 0.22, interiorHeight: 4.05, type: 'library',     doubleDoor: true,  noRearWing: true },
        { id: 'san_polo_florist',      doorId: 'door_san_polo_florist',      cx: -304.0, cz: 116.0, w: 11.2, d: 9.0, stories: 3, yaw: -Math.PI * 0.5, floorY: 0.22, interiorHeight: 3.95, type: 'flower_shop', doubleDoor: true,  noRearWing: true },
        { id: 'san_polo_apartment',    doorId: 'door_san_polo_apartment',    cx: -344.0, cz:  92.0, w: 11.4, d: 9.0, stories: 4, yaw:  Math.PI * 0.5, floorY: 0.22, interiorHeight: 3.95, type: 'apartment',   doubleDoor: false, noRearWing: true },
        { id: 'docklands_guild_n',     doorId: 'door_docklands_guild_n',     cx: -400.0, cz: 176.0, w: 11.6, d: 9.2, stories: 3, yaw:  Math.PI * 0.5, floorY: 0.22, interiorHeight: 3.95, type: 'guardhouse',  doubleDoor: true,  noRearWing: true },
        { id: 'docklands_apothecary_s',doorId: 'door_docklands_apothecary_s',cx: -400.0, cz: 214.0, w: 11.4, d: 9.0, stories: 3, yaw:  Math.PI * 0.5, floorY: 0.22, interiorHeight: 3.95, type: 'apothecary',  doubleDoor: false, noRearWing: true }
      );

      // 4. SE Lido Promenade & Cypress Edge (+4) + NW Abbey Cloister Row (+4)
      round10ExpandedBuildings.push(
        { id: 'lido_promenade_cafe',     doorId: 'door_lido_promenade_cafe',     cx:  154.0, cz:  116.0, w: 11.4, d: 9.0, stories: 3, yaw: -Math.PI * 0.5, floorY: 0.22, interiorHeight: 3.95, type: 'cafe',        doubleDoor: true,  noRearWing: true },
        { id: 'lido_cypress_villa',      doorId: 'door_lido_cypress_villa',      cx:  220.0, cz:  254.0, w: 12.0, d: 9.2, stories: 3, yaw:  Math.PI,       floorY: 0.24, interiorHeight: 3.95, type: 'apartment',   doubleDoor: false, noRearWing: true },
        { id: 'lido_music_pavilion',     doorId: 'door_lido_music_pavilion',     cx:  268.0, cz:  254.0, w: 12.0, d: 9.2, stories: 3, yaw:  Math.PI,       floorY: 0.24, interiorHeight: 4.05, type: 'music_salon', doubleDoor: true,  noRearWing: true },
        { id: 'lido_east_botanica',      doorId: 'door_lido_east_botanica',      cx:  336.0, cz:  176.0, w: 11.4, d: 9.0, stories: 3, yaw: -Math.PI * 0.5, floorY: 0.22, interiorHeight: 3.95, type: 'flower_shop', doubleDoor: true,  noRearWing: true },
        { id: 'abbey_cloister_library',  doorId: 'door_abbey_cloister_library',  cx: -358.0, cz: -244.0, w: 11.4, d: 9.0, stories: 4, yaw:  Math.PI * 0.5, floorY: 0.22, interiorHeight: 4.05, type: 'library',     doubleDoor: true,  noRearWing: true },
        { id: 'abbey_cloister_apothecary',doorId:'door_abbey_cloister_apothecary',cx:-358.0, cz: -214.0, w: 11.4, d: 9.0, stories: 4, yaw:  Math.PI * 0.5, floorY: 0.22, interiorHeight: 3.95, type: 'apothecary',  doubleDoor: false, noRearWing: true },
        { id: 'abbey_cloister_mask_shop',doorId: 'door_abbey_cloister_mask_shop',cx: -358.0, cz: -184.0, w: 11.4, d: 9.0, stories: 4, yaw:  Math.PI * 0.5, floorY: 0.22, interiorHeight: 4.00, type: 'mask_shop',   doubleDoor: true,  noRearWing: true },
        { id: 'abbey_cloister_bookshop', doorId: 'door_abbey_cloister_bookshop', cx: -394.0, cz: -214.0, w: 11.4, d: 9.0, stories: 3, yaw:  Math.PI * 0.5, floorY: 0.22, interiorHeight: 3.95, type: 'bookshop',    doubleDoor: false, noRearWing: true }
      );
    }
    for (const rb of round10ExpandedBuildings) {
      const winOff = rb.w * 0.30;
      const isDbl = !!rb.doubleDoor;
      list.push({
        id: rb.id,
        kind: 'palazzo',
        interiorType: rb.type,
        cx: rb.cx,
        cz: rb.cz,
        yaw: rb.yaw,
        width: rb.w,
        depth: rb.d,
        stories: rb.stories,
        floorY: rb.floorY,
        interiorHeight: rb.interiorHeight,
        wallThickness: rb.wallThickness || 0.45,
        seed: seed++,
        enterable: true,
        noRearWing: !!rb.noRearWing,
        doors: [
          {
            id: rb.doorId,
            lx: 0.0,
            width: rb.doorW || (isDbl ? 1.56 : 1.24),
            height: rb.doorH || 2.70,
            leaves: isDbl ? 2 : 1,
            archTop: true
          }
        ],
        windows: [
          { lx: -winOff, ly: 1.82, lz: rb.d * 0.5, w: 1.72, h: 2.05, nx: 0, nz: 1, stained: false },
          { lx:  winOff, ly: 1.82, lz: rb.d * 0.5, w: 1.72, h: 2.05, nx: 0, nz: 1, stained: false }
        ]
      });
    }

    return list;
  }

  const BUILDINGS = createBuildingsManifest();
  NS.BUILDINGS = BUILDINGS;

  // ==========================================================================
  // 2. DETERMINISTIC TERRAIN, RAISED DRY QUAYS, BRIDGES, PLATFORMS & TRAM SPLINE
  // ==========================================================================

  function getTerrainHeight(x, z) {
    let h = 0.0;

    // 1. Elevated marble terrace under Chopin Piano Pavilion (140, -90)
    const dPiano = Math.hypot(x - PIANO_SPEC.cx, z - PIANO_SPEC.cz);
    h += (PIANO_SPEC.terraceY - 0.04 * (1.0 - smoothstep(12.2, 13.6, dPiano))) * (1.0 - smoothstep(12.5, 25.0, dPiano));

    // 2. NE Elysium Hilltop Cemetery (+340, +38m, -330) & Winding Cliffside Via Sacra Switchbacks
    const dCem = Math.hypot(x - 340.0, z + 330.0);
    if (x > 145.0 && z < -95.0) {
      const cemFlat = 1.0 - smoothstep(34.0, 175.0, dCem);
      const cliffRough = (0.8 + 0.6 * Math.sin(x * 0.055) * Math.cos(z * 0.052)) * smoothstep(36.0, 75.0, dCem) * (1.0 - smoothstep(145.0, 195.0, dCem));
      const baseHill = 38.0 * Math.pow(cemFlat, 1.38) + cliffRough * 2.4;
      const vs = viaSacraInfo(x, z);
      const roadBlend = 1.0 - smoothstep(4.6, 14.5, vs.dist);
      h = Math.max(h, mix(baseHill, vs.y, roadBlend));
      // Flatten summit plateau cleanly around Angel & Mausoleum
      if (dCem < 32.0) {
        h = mix(h, 38.0, 1.0 - smoothstep(24.0, 32.0, dCem));
      }
      const dMaus = Math.hypot(x - 362.0, z + 352.0);
      if (dMaus < 8.6) {
        h = mix(h, 37.90, 1.0 - smoothstep(6.0, 8.6, dMaus));
      }
    }

    // 3. SE Dark Whispering Cypress & Pine Forest (+245, +185) rolling forest knolls
    const dWoods = Math.hypot(x - 245.0, z - 185.0);
    if (dWoods < 115.0) {
      const woodsMask = 1.0 - smoothstep(42.0, 115.0, dWoods);
      const parkRoll = 1.85 + 1.45 * Math.sin(x * 0.036) * Math.cos(z * 0.038) + 0.85 * Math.sin((x + z) * 0.022);
      const clearingFlatten = 1.0 - smoothstep(12.0, 30.0, dWoods);
      h += woodsMask * mix(Math.max(0.0, parkRoll), 1.55, clearingFlatten * 0.88);
    }
    // Flatten Lido Music Pavilion pad (268, 254, 12x9.2m, floorY=0.24) so SE woods skirt stays strictly below interior floor!
    const dLidoPad = Math.hypot(x - 268.0, z - 254.0);
    if (dLidoPad < 24.0) {
      h *= smoothstep(14.5, 24.0, dLidoPad);
    }

    // 4. Botanical Conservatory Sunken Sculpture Gardens (-50, -232)
    const dSunkenX = Math.abs(x + 50.0);
    const dSunkenZ = Math.abs(z + 232.0);
    if (dSunkenX < 22.0 && dSunkenZ < 17.0) {
      const sx = 1.0 - smoothstep(15.0, 22.0, dSunkenX);
      const sz = 1.0 - smoothstep(11.0, 17.0, dSunkenZ);
      h -= 0.56 * sx * sz;
    }

    // 5. Old Abbey / Clockwork Asylum Courtyard (-285, -210) gentle stone terrace
    const dAbbey = Math.hypot(x + 285.0, z + 210.0);
    if (dAbbey < 52.0) {
      h = Math.max(h, 0.25 * (1.0 - smoothstep(38.0, 52.0, dAbbey)));
    }

    // 6. Subtle organic cobblestone micro-undulation outside flat plazas/quays/building pads
    const cx = canalCenterX(z);
    const hw = canalHalfWidth(z);
    const distCanal = Math.abs(x - cx);
    const inPlaza = (Math.abs(x) < 68.0 && z > -96.0 && z < 88.0);
    const inGateAve = (Math.abs(x) < 55.0 && z < -168.0 && z > -525.0);
    const inArsenale = (x > 162.0 && x < 435.0 && z > -90.0 && z < 130.0);
    const inSantaChiara = (x < -270.0 && x > -450.0 && z > -265.0 && z < 250.0);
    const inLidoEdge = ((x > 145.0 && x < 310.0 && z > 235.0 && z < 280.0) || (x > 315.0 && x < 365.0 && z > 130.0 && z < 230.0));
    const inCons = (Math.hypot(x + 50.0, z + 265.0) < 34.0);
    const nearCanalQuay = (distCanal < hw + 22.0 && z > -795.0 && z < 340.0);
    const nearHarbor = (x < -195.0 && x > -425.0 && z > 155.0 && z < 335.0);
    if (!inPlaza && !inGateAve && !inArsenale && !inSantaChiara && !inLidoEdge && !inCons && !nearCanalQuay && !nearHarbor && dPiano > 18.0 && dCem > 45.0 && dAbbey > 42.0) {
      h += 0.05 * Math.sin(x * 0.065) * Math.cos(z * 0.065);
    }

    // 7. Physical Perimeter Natural Barriers (±775..840m) — Expanded 1,680m x 1,680m World!
    // North Mist Gorge shifted safely west to (x in [-102..-34], z < -782) so the North City Gate vista stays serene,
    // while northern perimeter foothills rise gently into misty dark terrain with zero stark cliff wall!
    if (z < -766.0) {
      const nRim = smoothstep(-768.0, -838.0, z);
      // Open flat lagoon corridor along the North Gate sightline (|x| < 80 -> 0 dirt berm!) so Isola di San Michele rises cleanly over misty lagoon water!
      const gateCorridorFade = smoothstep(26.0, 92.0, Math.abs(x));
      const ridgeVar = gateCorridorFade * Math.max(7.5, 11.5 + 4.5 * Math.sin(x * 0.038) + 2.5 * Math.cos(x * 0.09));
      if (Math.abs(x + 68.0) < 34.0) {
        const gT = (1.0 - smoothstep(14.0, 34.0, Math.abs(x + 68.0))) * smoothstep(-782.0, -818.0, z);
        h = mix(h + nRim * ridgeVar, -12.0, gT);
      } else if (distCanal > hw + 4.5 && dCem > 80.0) {
        h += nRim * ridgeVar;
      }
    }
    if (x > 775.0) {
      const eRim = smoothstep(775.0, 836.0, x);
      const sFade = 1.0 - smoothstep(295.0, 345.0, z);
      h += eRim * sFade * Math.max(10.0, 18.0 + 11.0 * Math.sin(z * 0.042) + 5.0 * Math.cos(z * 0.095));
    }
    if (x < -775.0 && z < 305.0) {
      const wRim = smoothstep(-775.0, -836.0, x);
      const wSouth = 1.0 - smoothstep(245.0, 305.0, z);
      h += wRim * wSouth * Math.max(9.0, 15.0 + 9.0 * Math.sin(z * 0.048));
    }

    // 8. Grand Canal channel carve (z in [-790..+350])
    const carveEdge = (z >= -786.0 && z <= 328.0) ? (hw + 1.2) : (hw - 0.15);
    if (distCanal < carveEdge && z >= -790.0 && z <= 350.0) {
      h = -3.85 + 0.35 * Math.cos((Math.min(distCanal, hw) / Math.max(hw, 1.0)) * Math.PI * 0.5);
    }

    // 8B. 4 Venetian Narrow Side-Canals (Rii) carved to -3.25m (automatically reveals animated SSR water!)
    for (let ri = 0; ri < VENETIAN_RII.length; ri++) {
      const r = VENETIAN_RII[ri];
      if (r.dir === 'ew') {
        if (x >= r.min - 0.15 && x <= r.max + 0.15 && Math.abs(z - r.coord) < r.halfW + 0.14) {
          h = Math.min(h, r.bedY);
        }
      } else {
        if (z >= r.min - 0.15 && z <= r.max + 0.15 && Math.abs(x - r.coord) < r.halfW + 0.14) {
          h = Math.min(h, r.bedY);
        }
      }
    }

    // 9. Open Southern Venetian Lagoon (z > seaEdgeZ(x))
    const sEdge = seaEdgeZ(x);
    if (z > sEdge) {
      const seaT = smoothstep(sEdge, sEdge + 18.0, z);
      h = mix(h, -4.2, seaT);
    }

    return h;
  }

  function getBridgeDeckHeight(x, z) {
    let best = -999.0;
    for (let i = 0; i < BRIDGES.length; i++) {
      const b = BRIDGES[i];
      const dz = Math.abs(z - b.z);
      if (dz > b.halfWidth - 0.02) continue;
      const dx = Math.abs(x - b.cx);
      if (dx > b.halfSpan) continue;
      const t = dx / b.halfSpan;
      const arch = Math.cos(t * Math.PI * 0.5);
      const y = QUAY_Y + b.apex * Math.pow(Math.max(0.0, arch), 1.45);
      if (y > best) best = y;
    }
    for (let i = 0; i < RIO_BRIDGES.length; i++) {
      const b = RIO_BRIDGES[i];
      const along = b.dir === 'ns' ? Math.abs(z - b.cz) : Math.abs(x - b.cx);
      const across = b.dir === 'ns' ? Math.abs(x - b.cx) : Math.abs(z - b.cz);
      if (across > b.halfWidth - 0.02 || along > b.halfSpan) continue;
      const t = along / b.halfSpan;
      const arch = Math.cos(t * Math.PI * 0.5);
      const y = QUAY_Y + b.apex * Math.pow(Math.max(0.0, arch), 1.35);
      if (y > best) best = y;
    }
    return best;
  }

  function getPlatformHeight(x, z) {
    let best = -999.0;

    // 1. Raised Dry Canal Quay Promenades on BOTH East & West banks (z in [-780, 302], with clean openings at Rio mouths!)
    if (z >= -780.0 && z <= 302.0) {
      const cx = canalCenterX(z);
      const hw = canalHalfWidth(z);
      const dC = Math.abs(x - cx);
      const side = x < cx ? -1 : 1;
      if (dC >= hw - 0.14 && dC <= hw + QUAY_WIDTH + 0.08 && !isInRioGrandCanalMouth(side, z, -0.02) && z <= seaEdgeZ(x < cx ? (cx - hw + 0.14) : (cx + hw - 0.14)) + 1.5) {
        best = Math.max(best, QUAY_Y);
      }
    }

    // 1C. Round 9: North City Gate Checkpoint Plaza (0, -336..-304, y = 0.28m) & Strada Nuova del Nord Paved Avenue!
    if (Math.abs(x) <= 26.5 && z >= -346.5 && z <= -303.5) {
      best = Math.max(best, 0.28);
    } else if (Math.abs(x) <= 10.5 && z >= -304.0 && z <= -172.0) {
      const tAve = smoothstep(-304.0, -280.0, z);
      best = Math.max(best, mix(0.28, 0.18, tAve));
    }
    // Campo dell'Arsenale & Campo Santa Chiara level dressed-stone squares
    if (x >= 186.0 && x <= 232.0 && z >= 6.0 && z <= 34.0) {
      best = Math.max(best, 0.16);
    }
    if (x >= -322.0 && x <= -282.0 && z >= -44.0 && z <= -20.0) {
      best = Math.max(best, 0.16);
    }

    // 1B. Raised Dry Venetian Side-Canal Fondamente (+0.20m) & Closed Headwall Aprons for all 4 Rii!
    for (let ri = 0; ri < VENETIAN_RII.length; ri++) {
      const r = VENETIAN_RII[ri];
      if (r.dir === 'ew') {
        const perp = Math.abs(z - r.coord);
        if (perp > r.halfW + r.fondW + 0.06) continue;
        const xStart = r.mouthSide === 'min' ? (r.quayJoin - 0.12) : (r.min - r.fondW - 0.06);
        const xEnd = r.mouthSide === 'min' ? (r.max + r.fondW + 0.06) : (r.quayJoin + 0.12);
        if (x < xStart || x > xEnd) continue;
        const onHeadApron = r.mouthSide === 'min' ? (x >= r.max - 0.04) : (x <= r.min + 0.04);
        if (onHeadApron || perp >= r.halfW - 0.06) {
          best = Math.max(best, QUAY_Y);
        }
      } else {
        const perp = Math.abs(x - r.coord);
        if (perp > r.halfW + r.fondW + 0.06) continue;
        const zEnd = r.fondMax !== undefined ? r.fondMax : r.max;
        if (z < r.min - r.fondW - 0.06 || z > zEnd + 0.06) continue;
        const onHeadApron = (z <= r.min + 0.04);
        if (onHeadApron || perp >= r.halfW - 0.06) {
          best = Math.max(best, QUAY_Y);
        }
      }
    }

    // 2. Chopin Piano Pavilion 3-stepped circular marble rotunda
    const dPiano = Math.hypot(x - PIANO_SPEC.cx, z - PIANO_SPEC.cz);
    if (dPiano < 13.0) {
      if (dPiano < 11.1) best = Math.max(best, PIANO_SPEC.floorY);
      else if (dPiano < 11.9) best = Math.max(best, PIANO_SPEC.terraceY + 0.50);
      else best = Math.max(best, PIANO_SPEC.terraceY + 0.25);
    }

    // 3. Cathedral Grand Stepped Parvis leading up to floorY = 1.04 at z = -59.8
    if (Math.abs(x) < 16.0 && z >= -60.0 && z <= -52.8) {
      const st = clamp((-52.8 - z) / 6.8, 0.0, 1.0);
      best = Math.max(best, st * 1.04);
    }

    // 4. Grand Harbor Timber Wharf Pier (x in [-228.0, -196.0], z in [302.0, 324.0])
    if (x >= -228.0 && x <= -196.0 && z >= 302.0 && z <= 324.0) {
      best = Math.max(best, 0.34);
    }

    // 5. Walkable Harbor Breakwater Stone Causeway connecting Wharf (-202, 318) -> Lighthouse (-145, 355)
    {
      const ax = -202.0, az = 318.0, bx = -145.0, bz = 355.0;
      const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz, len = Math.sqrt(len2);
      const t = ((x - ax) * dx + (z - az) * dz) / len2;
      if (t >= -0.02 && t <= 1.02) {
        const px = ax + dx * clamp(t, 0, 1), pz = az + dz * clamp(t, 0, 1);
        const perp = Math.hypot(x - px, z - pz);
        if (perp <= 2.15) {
          const arch = Math.sin(clamp(t, 0, 1) * Math.PI) * 0.42;
          best = Math.max(best, mix(0.34, 0.28, clamp(t, 0, 1)) + arch);
        }
      }
      void len;
    }

    // 6. Circular Stone Breakwater Deck around Harbor Lighthouse (-145, 355, r = 7.6m)
    if (Math.hypot(x + 145.0, z - 355.0) <= 7.6) {
      best = Math.max(best, 0.28);
    }

    // 6B. Conservatory South entrance parvis (-50, -254.0..-252.0)
    if (Math.abs(x + 50.0) <= 2.6 && z >= -254.2 && z <= -252.0) {
      best = Math.max(best, z <= -253.0 ? 0.36 : 0.18);
    }

    // 6C. Mausoleum exterior entry step apron (362, -352, yaw = -0.75*PI) bridging 37.90 -> 38.04
    if (Math.abs(x - 362.0) <= 8.0 && Math.abs(z + 352.0) <= 8.0) {
      const maus = BUILDINGS[2];
      if (maus && maus.id === 'mausoleum') {
        const mLoc = worldToBuildingLocal(maus, x, 0, z);
        if (Math.abs(mLoc[0]) <= 1.65 && mLoc[2] >= 4.7 && mLoc[2] <= 6.3) {
          best = Math.max(best, mLoc[2] <= 5.55 ? 38.04 : 37.97);
        }
      }
    }

    // 6D. Tram Station foundation plinth & platform apron at (-255, 285)
    if (x >= -258.2 && x <= -251.2 && z >= 278.8 && z <= 291.2) {
      if (x <= -252.2) best = Math.max(best, 0.24);
      else if (Math.abs(z - 285.0) <= 1.5) best = Math.max(best, 0.14);
    }

    // 6E. Old Abbey & Asylum Courtyard approach steps
    if (x >= -295.4 && x <= -293.6 && Math.abs(z + 210.0) <= 2.2) {
      best = Math.max(best, x <= -294.5 ? 0.48 : 0.36);
    }
    if (Math.abs(x + 268.0) <= 2.0 && z >= -222.6 && z <= -221.2) {
      best = Math.max(best, z <= -221.9 ? 0.42 : 0.33);
    }

    // 7. Enterable Building Interior Floors (matches interiors.js floorY + 0.02!)
    for (let i = 0; i < BUILDINGS.length; i++) {
      const b = BUILDINGS[i];
      if (!b.enterable) continue;
      const maxR = Math.hypot(b.width, b.depth) * 0.5 + 0.8;
      if (Math.abs(x - b.cx) > maxR || Math.abs(z - b.cz) > maxR) continue;
      const loc = worldToBuildingLocal(b, x, 0, z);
      if (Math.abs(loc[0]) <= b.width * 0.5 + 0.15 && Math.abs(loc[2]) <= b.depth * 0.5 + 0.15) {
        best = Math.max(best, b.floorY + 0.02);
      }
    }

    return best;
  }

  // Adaptive triangulated terrain grid over [-840..+840m] (1,680m x 1,680m expanded M2 world!):
  let _terrainGrid = null;
  function getTerrainGrid() {
    if (_terrainGrid) return _terrainGrid;
    const xs = [];
    const zs = [];
    for (let x = -840; x <= 840;) {
      xs.push(x);
      if (x >= -215 && x <= -100) x += 3.5;
      else if (x >= -65 && x <= 65) x += 3.5;
      else if (x >= 185 && x <= 375) x += 4.2;
      else if (x >= -395 && x <= -240) x += 5.5;
      else if (Math.abs(x) <= 480) x += 8.5;
      else x += 22.0;
    }
    if (xs[xs.length - 1] < 840) xs.push(840);

    for (let z = -840; z <= 840;) {
      zs.push(z);
      if (z >= -365 && z <= -135) z += 3.5;
      else if (z >= -90 && z <= 90) z += 3.5;
      else if (z >= 270 && z <= 365) z += 4.5;
      else if (Math.abs(z) <= 480) z += 8.5;
      else z += 22.0;
    }
    if (zs[zs.length - 1] < 840) zs.push(840);

    // Round 8: Insert crisp fine bracketing grid lines around ALL 4 Venetian Rii & Fondamente
    // so terrain interpolation NEVER droops any dry quay/street below WATER_Y!
    const extraX = [];
    const extraZ = [];
    for (let ri = 0; ri < VENETIAN_RII.length; ri++) {
      const r = VENETIAN_RII[ri];
      const hw = r.halfW, fw = r.fondW;
      if (r.dir === 'ew') {
        extraZ.push(
          r.coord - hw - fw - 0.35, r.coord - hw - 0.35, r.coord - hw + 0.25,
          r.coord,
          r.coord + hw - 0.25, r.coord + hw + 0.35, r.coord + hw + fw + 0.35
        );
        const head = r.mouthSide === 'min' ? r.max : r.min;
        const sgn = r.mouthSide === 'min' ? 1 : -1;
        extraX.push(head - sgn * 0.25, head + sgn * 0.35, head + sgn * (fw + 0.35));
      } else {
        extraX.push(
          r.coord - hw - fw - 0.35, r.coord - hw - 0.35, r.coord - hw + 0.25,
          r.coord,
          r.coord + hw - 0.25, r.coord + hw + 0.35, r.coord + hw + fw + 0.35
        );
        extraZ.push(r.min - fw - 0.35, r.min - 0.35, r.min + 0.25);
        if (r.fondMax !== undefined) extraZ.push(r.fondMax - 0.35, r.fondMax + 0.35);
      }
    }
    const mergeGridAxis = (base, extras) => {
      const all = base.concat(extras).filter(v => v >= -840 && v <= 840).sort((a, b) => a - b);
      const out = [];
      for (let i = 0; i < all.length; i++) {
        if (out.length === 0 || all[i] - out[out.length - 1] >= 0.32) out.push(all[i]);
      }
      return out;
    };
    const xsM = mergeGridAxis(xs, extraX);
    const zsM = mergeGridAxis(zs, extraZ);
    xs.length = 0; for (let i = 0; i < xsM.length; i++) xs.push(xsM[i]);
    zs.length = 0; for (let i = 0; i < zsM.length; i++) zs.push(zsM[i]);

    const nx = xs.length, nz = zs.length;
    const hGrid = new Float32Array(nx * nz);
    for (let iz = 0; iz < nz; iz++) {
      const z = zs[iz];
      for (let ix = 0; ix < nx; ix++) {
        hGrid[iz * nx + ix] = getTerrainHeight(xs[ix], z);
      }
    }
    _terrainGrid = { xs, zs, hGrid, nx, nz };
    return _terrainGrid;
  }

  function findGridCell(arr, val) {
    let lo = 0, hi = arr.length - 2;
    if (val <= arr[0]) return 0;
    if (val >= arr[hi + 1]) return hi;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (val < arr[mid]) hi = mid - 1;
      else if (val >= arr[mid + 1]) lo = mid + 1;
      else return mid;
    }
    return clamp(lo, 0, arr.length - 2);
  }

  function getTerrainMeshHeight(x, z) {
    const g = getTerrainGrid();
    const ix = findGridCell(g.xs, x);
    const iz = findGridCell(g.zs, z);
    const x0 = g.xs[ix], x1 = g.xs[ix + 1];
    const z0 = g.zs[iz], z1 = g.zs[iz + 1];
    const u = clamp((x - x0) / (x1 - x0), 0.0, 1.0);
    const v = clamp((z - z0) / (z1 - z0), 0.0, 1.0);
    const nx = g.nx;
    const y00 = g.hGrid[iz * nx + ix];
    const y10 = g.hGrid[iz * nx + (ix + 1)];
    const y01 = g.hGrid[(iz + 1) * nx + ix];
    const y11 = g.hGrid[(iz + 1) * nx + (ix + 1)];
    return v >= u
      ? (y00 + v * (y01 - y00) + u * (y11 - y01))
      : (y00 + u * (y10 - y00) + v * (y11 - y10));
  }

  const BELFRY_SPEC = {
    cx: -28.0,
    cz: -60.0,
    halfSize: 3.15,
    floorY: 41.34,
    minRefY: 25.0
  };

  function getWalkableHeight(x, z, refY) {
    if (
      refY !== undefined &&
      refY !== null &&
      refY > BELFRY_SPEC.minRefY &&
      Math.abs(x - BELFRY_SPEC.cx) <= 3.35 &&
      Math.abs(z - BELFRY_SPEC.cz) <= 3.35
    ) {
      return BELFRY_SPEC.floorY;
    }
    const th = getTerrainMeshHeight(x, z);
    const bh = getBridgeDeckHeight(x, z);
    const ph = getPlatformHeight(x, z);
    return Math.max(th, bh, ph);
  }

  // Closed Catmull-Rom Tram Loop circling Piazza South -> Main Bridge -> Harbor Tram Station -> West Old Town -> North Bridge -> Conservatory Gardens -> Chopin Rotunda -> Piazza
  const TRAM_CTRL = [
    [  68.0,   72.5],
    [   0.0,   73.0],
    [ -48.0,   73.0],
    [ -88.0,   52.0],
    [-106.0,   14.0],
    [-118.0,   10.0],
    [canalCenterX(10.0), 10.0],
    [-156.0,   10.0],
    [-168.0,   14.0],
    [-188.0,   50.0],
    [-210.0,  118.0],
    [-234.0,  200.0],
    [-245.0,  255.0],
    [-246.0,  285.0],
    [-264.0,  316.0],
    [-280.5,  298.0],
    [-274.0,  210.0],
    [-244.0,  100.0],
    [-212.0,  -35.0],
    [-182.0,  -80.0],
    [-146.0,  -80.0],
    [canalCenterX(-80.0), -80.0],
    [-101.0,  -80.0],
    [ -82.0,  -83.5],
    [ -68.0, -106.0],
    [ -64.0, -182.0],
    [ -44.0, -214.0],
    [  24.0, -172.0],
    [ 100.0, -110.0],
    [ 103.0,  -48.0],
    [  94.0,   32.0]
  ];

  function evalCatmullRom(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * (
      (2 * p1) +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3
    );
  }

  function evalCatmullRomDeriv(p0, p1, p2, p3, t) {
    const t2 = t * t;
    return 0.5 * (
      (-p0 + p2) +
      (4 * p0 - 10 * p1 + 8 * p2 - 2 * p3) * t +
      (-3 * p0 + 9 * p1 - 9 * p2 + 3 * p3) * t2
    );
  }

  function getTramPose(tNorm) {
    const n = TRAM_CTRL.length;
    let u = tNorm % 1.0;
    if (u < 0) u += 1.0;
    const scaled = u * n;
    const i1 = Math.floor(scaled) % n;
    const t = scaled - Math.floor(scaled);
    const i0 = (i1 - 1 + n) % n;
    const i2 = (i1 + 1) % n;
    const i3 = (i1 + 2) % n;

    const p0 = TRAM_CTRL[i0], p1 = TRAM_CTRL[i1], p2 = TRAM_CTRL[i2], p3 = TRAM_CTRL[i3];
    const x = evalCatmullRom(p0[0], p1[0], p2[0], p3[0], t);
    const z = evalCatmullRom(p0[1], p1[1], p2[1], p3[1], t);
    const dx = evalCatmullRomDeriv(p0[0], p1[0], p2[0], p3[0], t);
    const dz = evalCatmullRomDeriv(p0[1], p1[1], p2[1], p3[1], t);

    const y0 = getWalkableHeight(x, z);
    const len = Math.hypot(dx, dz) || 1.0;
    const fx = dx / len, fz = dz / len;
    const yF = getWalkableHeight(x + fx * 3.4, z + fz * 3.4);
    const yB = getWalkableHeight(x - fx * 3.4, z - fz * 3.4);
    const pitch = clamp(Math.atan2(yF - yB, 6.8), -0.38, 0.38);
    const sp = Math.sin(pitch);
    let y = Math.max(WATER_Y + 0.5, y0, 0.5 * (yF + yB));
    const checkZs = [-4.95, -3.4, -1.7, 0.0, 1.7, 3.4, 4.95];
    for (let ci = 0; ci < checkZs.length; ci++) {
      const lz = checkZs[ci];
      const gY = getWalkableHeight(x + fx * lz, z + fz * lz);
      const needY = gY - sp * lz;
      if (needY > y) y = needY;
    }

    const yaw = Math.atan2(dx, -dz);
    const headDx = fx * Math.cos(pitch);
    const headDy = Math.sin(pitch) - 0.14;
    const headDz = fz * Math.cos(pitch);
    const headCone = {
      x: x + fx * 5.0,
      y: y + 1.35 + Math.sin(pitch) * 4.8,
      z: z + fz * 5.0,
      r: 1.0, g: 0.86, b: 0.50,
      height: 8.5, radius: 2.35,
      dx: headDx, dy: headDy, dz: headDz,
      dirX: headDx, dirY: headDy, dirZ: headDz
    };
    return { x, y, z, yaw, pitch, headCone };
  }

  // Authoritative West-Quay Gondola Dock & Closed C^1 Grand Canal Cruise Spline
  const GONDOLA_DOCK = {
    mooredIdx: 4,
    x: canalCenterX(-4.0) - (canalHalfWidth(-4.0) - 2.35),
    y: WATER_Y + 0.06,
    z: -4.0,
    yaw: Math.atan2(-canalCenterXDeriv(-4.0), 1.0),
    quayX: canalCenterX(-4.0) - (canalHalfWidth(-4.0) + 1.8),
    quayZ: -4.0,
    quayY: QUAY_Y
  };

  // Closed periodic Catmull-Rom spline passing cleanly under North, Main & South bridges + Bridge of Sighs
  const GONDOLA_CTRL = [
    [ -0.45,  -4.0],
    [ -0.45,  10.0], // Main Bridge
    [ -0.45,  55.0],
    [ -0.45, 110.0],
    [ -0.45, 170.0], // South Bridge
    [ -0.80, 198.0],
    [ -3.20, 214.0],
    [ -5.50, 224.0],
    [ -3.89, 230.0],
    [  0.00, 232.0], // South Turnaround
    [  3.89, 230.0],
    [  5.50, 224.0],
    [  3.20, 214.0],
    [  0.80, 198.0],
    [  0.45, 170.0], // Northbound South Bridge
    [  0.45, 110.0],
    [  0.45,  55.0],
    [  0.45,  10.0], // Northbound Main Bridge
    [  0.45, -28.0], // Bridge of Sighs
    [  0.45, -80.0], // North Bridge
    [  0.45, -145.0],
    [  0.80, -195.0],
    [  3.60, -214.0],
    [  5.50, -222.0],
    [  3.89, -228.0],
    [  0.00, -230.0], // North Turnaround
    [ -3.89, -228.0],
    [ -5.50, -222.0],
    [ -3.60, -214.0],
    [ -0.80, -195.0],
    [ -0.45, -145.0],
    [ -0.45, -80.0], // Southbound North Bridge
    [ -0.45, -28.0]  // Southbound Bridge of Sighs
  ];

  let _gondolaArcLUT = null;
  function getGondolaArcLUT() {
    if (_gondolaArcLUT) return _gondolaArcLUT;
    const n = GONDOLA_CTRL.length;
    const stepsPerSeg = 12;
    const totalSamples = n * stepsPerSeg;
    const arcS = new Float64Array(totalSamples + 1);
    const paramT = new Float64Array(totalSamples + 1);
    let prevX = 0, prevZ = 0;
    for (let k = 0; k <= totalSamples; k++) {
      const u = (k / totalSamples) * n;
      const i1 = Math.floor(u) % n;
      const t = u - Math.floor(u);
      const p0 = GONDOLA_CTRL[(i1 - 1 + n) % n], p1 = GONDOLA_CTRL[i1];
      const p2 = GONDOLA_CTRL[(i1 + 1) % n], p3 = GONDOLA_CTRL[(i1 + 2) % n];
      const off = evalCatmullRom(p0[0], p1[0], p2[0], p3[0], t);
      const z = evalCatmullRom(p0[1], p1[1], p2[1], p3[1], t);
      const x = canalCenterX(z) + off;
      paramT[k] = k / totalSamples;
      if (k === 0) {
        arcS[0] = 0.0;
      } else {
        arcS[k] = arcS[k - 1] + Math.hypot(x - prevX, z - prevZ);
      }
      prevX = x;
      prevZ = z;
    }
    const totalLen = arcS[totalSamples] || 1.0;
    for (let k = 0; k <= totalSamples; k++) arcS[k] /= totalLen;
    _gondolaArcLUT = { arcS, paramT, totalSamples, totalLen };
    return _gondolaArcLUT;
  }

  function getGondolaCruisePose(tNorm) {
    const lut = getGondolaArcLUT();
    let sTarget = (tNorm || 0) % 1.0;
    if (sTarget < 0) sTarget += 1.0;

    let lo = 0, hi = lut.totalSamples - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lut.arcS[mid + 1] < sTarget) lo = mid + 1;
      else if (lut.arcS[mid] > sTarget) hi = mid - 1;
      else { lo = mid; break; }
    }
    const idx = clamp(lo, 0, lut.totalSamples - 1);
    const s0 = lut.arcS[idx], s1 = lut.arcS[idx + 1];
    const frac = s1 > s0 ? clamp((sTarget - s0) / (s1 - s0), 0.0, 1.0) : 0.0;
    const uNorm = mix(lut.paramT[idx], lut.paramT[idx + 1], frac);

    const n = GONDOLA_CTRL.length;
    const scaled = (uNorm % 1.0) * n;
    const i1 = Math.floor(scaled) % n;
    const t = scaled - Math.floor(scaled);
    const p0 = GONDOLA_CTRL[(i1 - 1 + n) % n], p1 = GONDOLA_CTRL[i1];
    const p2 = GONDOLA_CTRL[(i1 + 1) % n], p3 = GONDOLA_CTRL[(i1 + 2) % n];

    const uOff = evalCatmullRom(p0[0], p1[0], p2[0], p3[0], t);
    const z = evalCatmullRom(p0[1], p1[1], p2[1], p3[1], t);
    const du = evalCatmullRomDeriv(p0[0], p1[0], p2[0], p3[0], t);
    const dz = evalCatmullRomDeriv(p0[1], p1[1], p2[1], p3[1], t);
    const x = canalCenterX(z) + uOff;
    const dx = canalCenterXDeriv(z) * dz + du;

    const yaw = Math.atan2(-dx, dz);
    const phase = sTarget * TWO_PI * 18.0;
    const heave = Math.sin(phase) * 0.032 + Math.cos(phase * 0.5) * 0.014;
    const pitch = Math.sin(phase * 0.8 + 0.4) * 0.014;
    const turnCurv = clamp((uOff * dz) * 0.00045, -0.045, 0.045);
    const roll = Math.cos(phase * 0.9 + 0.9) * 0.022 + turnCurv;
    const y = WATER_Y + 0.06 + heave;

    let bridgeId = null;
    for (let bi = 0; bi < BRIDGES.length; bi++) {
      if (Math.abs(z - BRIDGES[bi].z) <= BRIDGES[bi].halfWidth + 2.0) {
        bridgeId = BRIDGES[bi].id;
        break;
      }
    }
    return { x, y, z, yaw, heave, pitch, roll, bridgeId };
  }

  const BELFRY_SPYGLASS = {
    x: BELFRY_SPEC.cx + 0.45,
    y: BELFRY_SPEC.floorY,
    z: BELFRY_SPEC.cz + 3.25
  };

  const BLACK_CATS = [
    { id: 'cat_cafe',       name: '咖啡馆檐下黑猫', x: -49.2, y: getWalkableHeight(-49.2,  29.0), z:  29.0, yaw:  1.35, phase: 0.4 },
    { id: 'cat_watchmaker', name: '钟表匠屋檐黑猫', x:  49.2, y: getWalkableHeight( 49.2,  -9.0), z:  -9.0, yaw: -1.45, phase: 1.9 },
    { id: 'cat_bookshop',   name: '旧书店窗台黑猫', x: -49.2, y: getWalkableHeight(-49.2, -15.0), z: -15.0, yaw:  1.25, phase: 3.1 },
    { id: 'cat_cathedral',  name: '大教堂门廊黑猫', x:  -8.2, y: getWalkableHeight( -8.2, -59.0), z: -59.0, yaw:  0.35, phase: 4.7 }
  ];

  NS.QUAY_Y = QUAY_Y;
  NS.BRIDGES = BRIDGES;
  NS.VENETIAN_RII = VENETIAN_RII;
  NS.RIO_BRIDGES = RIO_BRIDGES;
  NS.PIANO_SPEC = PIANO_SPEC;
  NS.BELFRY_SPEC = BELFRY_SPEC;
  NS.BELFRY_SPYGLASS = BELFRY_SPYGLASS;
  NS.BLACK_CATS = BLACK_CATS;
  NS.GONDOLA_DOCK = GONDOLA_DOCK;
  NS.TRAM_CTRL = TRAM_CTRL;
  NS.canalCenterX = canalCenterX;
  NS.canalHalfWidth = canalHalfWidth;
  NS.seaEdgeZ = seaEdgeZ;
  NS.viaSacraInfo = viaSacraInfo;
  NS.getTerrainHeight = getTerrainHeight;
  NS.getBridgeDeckHeight = getBridgeDeckHeight;
  NS.getWalkableHeight = getWalkableHeight;
  NS.getTramPose = getTramPose;
  NS.getGondolaCruisePose = getGondolaCruisePose;

  // Authoritative Hero Landmark Anchors
  const _pCos = Math.cos(PIANO_SPEC.pianoAngle);
  const _pSin = Math.sin(PIANO_SPEC.pianoAngle);
  NS.PIANO_POS = [
    PIANO_SPEC.pianoX - PIANO_SPEC.keyLocalZ * _pSin,
    PIANO_SPEC.keyBaseY,
    PIANO_SPEC.pianoZ + PIANO_SPEC.keyLocalZ * _pCos
  ];
  NS.PIANO_CENTER = [PIANO_SPEC.cx, PIANO_SPEC.floorY, PIANO_SPEC.cz];
  NS.ROSE_POS_1 = [-50.0, 0.6, -265.0];
  NS.ROSE_POS_2 = [0.0, 0.2, 18.0];
  NS.CEMETERY_POS = [326.0, 38.0, -318.0];
  NS.ANGEL_MONUMENT_POS = [326.0, 38.0, -318.0];
  NS.FINALE_SAFE_POST_POSE = {
    x: 323.40,
    y: 38.08,
    z: -315.44,
    yaw: Math.atan2(326.0 - 323.40, -(-318.0 - (-315.44)))
  };
  NS.HILLTOP_BRAZIERS = [
    [330.4, -313.6, 1.00],
    [321.6, -322.4, 1.00],
    [323.5, -306.8, 1.00],
    [315.2, -314.8, 1.00]
  ];
  NS.LIGHTHOUSE_POS = [-145.0, 29.0, 355.0];
  NS.SPIRE_ANCHORS = [
    [0.0, 48.2, -60.5],
    [-28.0, 62.0, -60.0],
    [-302.0, 28.0, -210.0],
    [-145.0, 32.0, 355.0]
  ];

  // 9 Iconic 《夜曲》 Landmarks across the Expanded 1,280m × 1,280m World
  NS.LANDMARKS = [
    {
      id: 'city_gate',
      name: '北境城门值守哨卡',
      quote: '1888年11月7日黄昏，金色余晖映照北境城门石拱，值守卫兵正核验入城名册……',
      x: 0.0,
      z: -318.0,
      yaw: 0.0,
      pitch: 0.06,
      prompt: '北境城门值守哨卡 · 与卫队长洛伦佐交谈或步入值班室'
    },
    {
      id: 'plaza',
      name: '月影主广场与钟楼',
      quote: '为你弹奏萧邦的夜曲，纪念我死去的爱情',
      x: 0.0,
      z: 42.0,
      yaw: 0.0,
      pitch: 0.08,
      prompt: '漫步诺克维亚宏伟主广场，推开大教堂或拱廊商铺的门'
    },
    {
      id: 'piano',
      name: '肖邦露天三角钢琴亭',
      quote: '而我为你隐姓埋名，在月光下弹琴',
      x: 140.0,
      z: -76.5,
      yaw: 0.0,
      pitch: 0.07,
      prompt: '按 [E] 弹奏肖邦三角钢琴 · 唤醒满天白玫瑰风暴'
    },
    {
      id: 'bridge',
      name: '黯潮运河低语石桥与老城',
      quote: '在长满青苔的屋顶，风在诉说秘密',
      x: canalCenterX(10.0),
      z: 10.0,
      yaw: 0.05,
      pitch: 0.01,
      prompt: '驻足黯潮运河三拱石桥，仰望横跨河面的低语石桥与两岸老店'
    },
    {
      id: 'conservatory',
      name: '纯黑玻璃花房 · 下沉白玫瑰园',
      quote: '我用凄美的字型，描绘后悔莫及的那爱情',
      x: -50.0,
      z: -245.0,
      yaw: 0.0,
      pitch: 0.06,
      prompt: '按 [E] 推开玻璃花房双扇门 · 步入白玫瑰园穹顶'
    },
    {
      id: 'abbey',
      name: '荒废古修道院与发条疗养院',
      quote: '风在幽暗的回廊低语，十一月的钟声在石墙间回荡',
      x: -285.0,
      z: -196.0,
      yaw: 0.0,
      pitch: 0.05,
      prompt: '探索修道院庭院与发条疗养院，寻找隐蔽忏悔室与档案线索'
    },
    {
      id: 'woods',
      name: '黑杉林幽谷与夜鸦秘境',
      quote: '那黑色的乌鸦，盘旋在枯萎的枝桠',
      x: 245.0,
      z: 185.0,
      yaw: -0.25,
      pitch: 0.08,
      prompt: '按 [E] 惊起栖息枯枝的夜鸦群，聆听十一月秋风'
    },
    {
      id: 'cemetery',
      name: '极乐山顶墓园 · 朝圣山道尽头',
      quote: '为你弹奏萧邦的夜曲，纪念我死去的爱情',
      x: 336.0,
      z: -326.0,
      yaw: -2.35,
      pitch: -0.10,
      prompt: '按 [E] 于天使碑前献白玫瑰，或推开山顶陵墓石门'
    },
    {
      id: 'harbor',
      name: '大港海堤长廊与灯塔栈桥',
      quote: '失去你，泪水混浊不清，失去你，我连笑容都有阴影',
      x: -238.0,
      z: 292.0,
      yaw: 0.65,
      pitch: 0.04,
      prompt: '按 [T] 搭乘电车，或沿防波堤栈桥步入海港灯塔'
    }
  ];

  // ==========================================================================
  // 3. HIGH-SPEED ZERO-NAN 18-FLOAT MESH BUILDER WITH CHAMFERED BEVEL BOXES
  // ==========================================================================

  class MeshBuilder {
    constructor(initialVerts = 16384, externalBuf = null) {
      if (externalBuf && externalBuf instanceof Float32Array) {
        this.buf = externalBuf;
        this.cap = externalBuf.length;
      } else {
        this.cap = Math.max(1024, initialVerts) * STRIDE;
        this.buf = new Float32Array(this.cap);
      }
      this.len = 0;
    }

    reset(externalBuf) {
      if (externalBuf && externalBuf instanceof Float32Array) {
        this.buf = externalBuf;
        this.cap = externalBuf.length;
      }
      this.len = 0;
    }

    ensure(floatsNeeded) {
      if (this.len + floatsNeeded <= this.cap) return;
      const newCap = Math.max(this.cap * 2, this.len + floatsNeeded + 18 * 4096);
      const next = new Float32Array(newCap);
      next.set(this.buf.subarray(0, this.len));
      this.buf = next;
      this.cap = newCap;
    }

    toFloat32Array() {
      return this.buf.slice(0, this.len);
    }

    get vertCount() {
      return (this.len / STRIDE) | 0;
    }

    _emitV(x, y, z, nx, ny, nz, tx, ty, tz, u, v, layer, ao, r, g, b, em) {
      const i = this.len;
      const d = this.buf;
      const ndt = nx * tx + ny * ty + nz * tz;
      let ox = tx - nx * ndt;
      let oy = ty - ny * ndt;
      let oz = tz - nz * ndt;
      let ol = Math.hypot(ox, oy, oz);
      if (ol < 1e-5) {
        if (Math.abs(ny) < 0.9) {
          ox = nz; oy = 0.0; oz = -nx;
        } else {
          ox = 0.0; oy = -nz; oz = ny;
        }
        ol = Math.hypot(ox, oy, oz) || 1.0;
      }
      const inv = 1.0 / ol;
      d[i] = x;      d[i + 1] = y;    d[i + 2] = z;
      d[i + 3] = nx; d[i + 4] = ny;   d[i + 5] = nz;
      d[i + 6] = ox * inv; d[i + 7] = oy * inv; d[i + 8] = oz * inv; d[i + 9] = 1.0;
      d[i + 10] = u; d[i + 11] = v;
      d[i + 12] = layer; d[i + 13] = ao;
      d[i + 14] = r; d[i + 15] = g;   d[i + 16] = b; d[i + 17] = em;
      this.len = i + STRIDE;
    }

    pushTri(
      ax, ay, az, bx, by, bz, cx, cy, cz,
      ua, va, ub, vb, uc, vc,
      layer, aoA, aoB, aoC, r, g, b, em
    ) {
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      const nl = Math.hypot(nx, ny, nz);
      if (nl < 1e-7) return;
      const invN = 1.0 / nl;
      nx *= invN; ny *= invN; nz *= invN;

      const du1 = ub - ua, dv1 = vb - va;
      const du2 = uc - ua, dv2 = vc - va;
      const det = du1 * dv2 - du2 * dv1;
      let tx, ty, tz;
      if (Math.abs(det) > 1e-6) {
        const invD = 1.0 / det;
        tx = (dv2 * e1x - dv1 * e2x) * invD;
        ty = (dv2 * e1y - dv1 * e2y) * invD;
        tz = (dv2 * e1z - dv1 * e2z) * invD;
      } else {
        tx = e1x; ty = e1y; tz = e1z;
      }

      this.ensure(STRIDE * 3);
      this._emitV(ax, ay, az, nx, ny, nz, tx, ty, tz, ua, va, layer, aoA, r, g, b, em);
      this._emitV(bx, by, bz, nx, ny, nz, tx, ty, tz, ub, vb, layer, aoB, r, g, b, em);
      this._emitV(cx, cy, cz, nx, ny, nz, tx, ty, tz, uc, vc, layer, aoC, r, g, b, em);
    }

    pushSmoothTri(
      ax, ay, az, nax, nay, naz, ua, va, aoA,
      bx, by, bz, nbx, nby, nbz, ub, vb, aoB,
      cx, cy, cz, ncx, ncy, ncz, uc, vc, aoC,
      layer, r, g, b, em
    ) {
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      const area2 = Math.hypot(
        e1y * e2z - e1z * e2y,
        e1z * e2x - e1x * e2z,
        e1x * e2y - e1y * e2x
      );
      if (area2 < 1e-7) return;

      const du1 = ub - ua, dv1 = vb - va;
      const du2 = uc - ua, dv2 = vc - va;
      const det = du1 * dv2 - du2 * dv1;
      let tx, ty, tz;
      if (Math.abs(det) > 1e-6) {
        const invD = 1.0 / det;
        tx = (dv2 * e1x - dv1 * e2x) * invD;
        ty = (dv2 * e1y - dv1 * e2y) * invD;
        tz = (dv2 * e1z - dv1 * e2z) * invD;
      } else {
        tx = e1x; ty = e1y; tz = e1z;
      }

      // Normalize vertex normals defensively
      const la = Math.hypot(nax, nay, naz) || 1.0;
      const lb = Math.hypot(nbx, nby, nbz) || 1.0;
      const lc = Math.hypot(ncx, ncy, ncz) || 1.0;
      this.ensure(STRIDE * 3);
      this._emitV(ax, ay, az, nax / la, nay / la, naz / la, tx, ty, tz, ua, va, layer, aoA, r, g, b, em);
      this._emitV(bx, by, bz, nbx / lb, nby / lb, nbz / lb, tx, ty, tz, ub, vb, layer, aoB, r, g, b, em);
      this._emitV(cx, cy, cz, ncx / lc, ncy / lc, ncz / lc, tx, ty, tz, uc, vc, layer, aoC, r, g, b, em);
    }

    pushQuad(
      x0, y0, z0, x1, y1, z1, x2, y2, z2, x3, y3, z3,
      layer, ao0, ao1, ao2, ao3, r, g, b, em, uvScale = 0.28, explicitUV = null
    ) {
      let u0 = 0, v0 = 0, u1 = 1, v1 = 0, u2 = 1, v2 = 1, u3 = 0, v3 = 1;
      if (explicitUV) {
        u0 = explicitUV[0]; v0 = explicitUV[1];
        u1 = explicitUV[2]; v1 = explicitUV[3];
        u2 = explicitUV[4]; v2 = explicitUV[5];
        u3 = explicitUV[6]; v3 = explicitUV[7];
      } else {
        // Round 10 Photoreal Metric UV Normalization: synced dynamically to NS.PBR_LAYER_WORLD_SCALE (#142 Poly Haven physical tile metres)!
        const ws = NS.PBR_LAYER_WORLD_SCALE;
        let effScale = uvScale;
        if (layer === 0) effScale = 1.0 / ((ws && ws[0]) || 2.20);
        else if (layer === 1) effScale = 1.0 / ((ws && ws[1]) || 2.80);
        else if (layer === 2) effScale = 1.0 / ((ws && ws[2]) || 2.50);
        else if (layer === 4) effScale = 1.0 / ((ws && ws[4]) || 1.50);
        else if (layer === 6) effScale = 1.0 / ((ws && ws[6]) || 2.00);
        else if (layer === 14) effScale = 1.0 / ((ws && ws[14]) || 2.00);
        else if (layer === 16) effScale = 1.0 / ((ws && ws[16]) || 2.00);
        else if (layer === 17) effScale = 1.0 / ((ws && ws[17]) || 2.10);
        else if (layer === 19) effScale = 1.0 / ((ws && ws[19]) || 2.20);
        else if (layer === 20) effScale = 1.0 / ((ws && ws[20]) || 1.60);
        const w = Math.hypot(x1 - x0, y1 - y0, z1 - z0) * effScale;
        const h = Math.hypot(x3 - x0, y3 - y0, z3 - z0) * effScale;
        u0 = 0; v0 = 0;
        u1 = w; v1 = 0;
        u2 = w; v2 = h;
        u3 = 0; v3 = h;
      }
      this.pushTri(x0, y0, z0, x1, y1, z1, x2, y2, z2, u0, v0, u1, v1, u2, v2, layer, ao0, ao1, ao2, r, g, b, em);
      this.pushTri(x0, y0, z0, x2, y2, z2, x3, y3, z3, u0, v0, u2, v2, u3, v3, layer, ao0, ao2, ao3, r, g, b, em);
    }

    // Round 10 Photoreal Residential Interior-Mapped Window Pane (Layer 3):
    // Encodes deterministic integer room seed in floor(uv) and maps [0.02..0.98]^2 cleanly across the pane
    // with em <= 0.34 (lit) or em = 0.0 (unlit dark reflective night glass) per #134 shader contract!
    pushWindowQuad(x0, y0, z0, x1, y1, z1, x2, y2, z2, x3, y3, z3, seedInt, isLit, emStrength = 0.24, r = 0.94, g = 0.76, b = 0.50) {
      const s = (Math.abs(seedInt | 0) % 4096);
      const cu = s & 63;
      const cv = (s >> 6) & 63;
      const em = isLit ? clamp(emStrength, 0.14, 0.34) : 0.0;
      const tr = isLit ? r : 0.14;
      const tg = isLit ? g : 0.17;
      const tb = isLit ? b : 0.21;
      this.pushQuad(
        x0, y0, z0, x1, y1, z1, x2, y2, z2, x3, y3, z3,
        3, 0.68, 0.68, 0.86, 0.86, tr, tg, tb, em, 1.0,
        [cu + 0.02, cv + 0.02, cu + 0.98, cv + 0.02, cu + 0.98, cv + 0.98, cu + 0.02, cv + 0.98]
      );
    }

    // CHAMFERED / BEVELLED ARCHITECTURAL BOX (eliminates harsh 90° edges on every box >= 0.3m!)
    // Local right-handed rotation around Y: x' = cx + lx*c - lz*s, z' = cz + lx*s + lz*c.
    pushBeveledBox(
      cx, yBot, cz, sx, sy, sz, yaw,
      layer, aoBot, aoTop, r, g, b, em, uvScale = 0.28, skipBottom = false, bevel = 0.055
    ) {
      const bv = Math.min(bevel, sx * 0.16, sy * 0.20, sz * 0.16);
      if (bv < 0.012 || Math.max(sx, sy, sz) < 0.28) {
        return this._pushSharpBox(cx, yBot, cz, sx, sy, sz, yaw, layer, aoBot, aoTop, r, g, b, em, uvScale, skipBottom);
      }

      const hx = sx * 0.5, hz = sz * 0.5;
      const ix = hx - bv, iz = hz - bv;
      const y0 = yBot, y1 = yBot + sy;
      const yb = skipBottom ? y0 : (y0 + bv);
      const yt = y1 - bv;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const P = (lx, ly, lz) => [cx + lx * c - lz * s, ly, cz + lx * s + lz * c];

      const Q = (a, bb, cc, dd, a0, a1, a2, a3) => {
        this.pushQuad(a[0], a[1], a[2], bb[0], bb[1], bb[2], cc[0], cc[1], cc[2], dd[0], dd[1], dd[2],
          layer, a0, a1, a2, a3, r, g, b, em, uvScale);
      };

      // Main 4 inset vertical faces (+Z, -Z, +X, -X)
      const f0 = P(-ix, yb,  hz), f1 = P( ix, yb,  hz), f2 = P( ix, yt,  hz), f3 = P(-ix, yt,  hz);
      const b0 = P( ix, yb, -hz), b1 = P(-ix, yb, -hz), b2 = P(-ix, yt, -hz), b3 = P( ix, yt, -hz);
      const r0 = P( hx, yb,  iz), r1 = P( hx, yb, -iz), r2 = P( hx, yt, -iz), r3 = P( hx, yt,  iz);
      const l0 = P(-hx, yb, -iz), l1 = P(-hx, yb,  iz), l2 = P(-hx, yt,  iz), l3 = P(-hx, yt, -iz);

      Q(f0, f1, f2, f3, aoBot, aoBot, aoTop, aoTop);
      Q(b0, b1, b2, b3, aoBot, aoBot, aoTop, aoTop);
      Q(r0, r1, r2, r3, aoBot, aoBot, aoTop, aoTop);
      Q(l0, l1, l2, l3, aoBot, aoBot, aoTop, aoTop);

      // 4 Vertical 45-degree corner chamfers
      Q(f1, r0, r3, f2, aoBot, aoBot, aoTop, aoTop);
      Q(r1, b0, b3, r2, aoBot, aoBot, aoTop, aoTop);
      Q(b1, l0, l3, b2, aoBot, aoBot, aoTop, aoTop);
      Q(l1, f0, f3, l2, aoBot, aoBot, aoTop, aoTop);

      // Top inset face (+Y) + 4 upper 45-degree bevel rims + 4 upper corner bevel triangles!
      const tFL = P(-ix, y1,  iz), tFR = P( ix, y1,  iz), tBR = P( ix, y1, -iz), tBL = P(-ix, y1, -iz);
      Q(tFL, tFR, tBR, tBL, aoTop, aoTop, aoTop, aoTop);
      Q(f3, f2, tFR, tFL, aoTop, aoTop, aoTop, aoTop);
      Q(r3, r2, tBR, tFR, aoTop, aoTop, aoTop, aoTop);
      Q(b3, b2, tBL, tBR, aoTop, aoTop, aoTop, aoTop);
      Q(l3, l2, tFL, tBL, aoTop, aoTop, aoTop, aoTop);

      this.pushTri(f2[0], f2[1], f2[2], r3[0], r3[1], r3[2], tFR[0], tFR[1], tFR[2], 0, 0, 1, 0, 0.5, 1, layer, aoTop, aoTop, aoTop, r, g, b, em);
      this.pushTri(r2[0], r2[1], r2[2], b3[0], b3[1], b3[2], tBR[0], tBR[1], tBR[2], 0, 0, 1, 0, 0.5, 1, layer, aoTop, aoTop, aoTop, r, g, b, em);
      this.pushTri(b2[0], b2[1], b2[2], l3[0], l3[1], l3[2], tBL[0], tBL[1], tBL[2], 0, 0, 1, 0, 0.5, 1, layer, aoTop, aoTop, aoTop, r, g, b, em);
      this.pushTri(l2[0], l2[1], l2[2], f3[0], f3[1], f3[2], tFL[0], tFL[1], tFL[2], 0, 0, 1, 0, 0.5, 1, layer, aoTop, aoTop, aoTop, r, g, b, em);

      if (!skipBottom) {
        const dFL = P(-ix, y0, iz), dFR = P(ix, y0, iz), dBR = P(ix, y0, -iz), dBL = P(-ix, y0, -iz);
        Q(dBL, dBR, dFR, dFL, aoBot, aoBot, aoBot, aoBot);
        Q(dFL, dFR, f1, f0, aoBot, aoBot, aoBot, aoBot);
        Q(dFR, dBR, r1, r0, aoBot, aoBot, aoBot, aoBot);
        Q(dBR, dBL, b1, b0, aoBot, aoBot, aoBot, aoBot);
        Q(dBL, dFL, l1, l0, aoBot, aoBot, aoBot, aoBot);
      }
    }

    _pushSharpBox(cx, yBot, cz, sx, sy, sz, yaw, layer, aoBot, aoTop, r, g, b, em, uvScale = 0.28, skipBottom = false) {
      const hx = sx * 0.5, hz = sz * 0.5;
      const y0 = yBot, y1 = yBot + sy;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const p = (lx, ly, lz) => [cx + lx * c - lz * s, ly, cz + lx * s + lz * c];

      const flb = p(-hx, y0,  hz), frb = p( hx, y0,  hz), frt = p( hx, y1,  hz), flt = p(-hx, y1,  hz);
      const blb = p(-hx, y0, -hz), brb = p( hx, y0, -hz), brt = p( hx, y1, -hz), blt = p(-hx, y1, -hz);

      this.pushQuad(flb[0], flb[1], flb[2], frb[0], frb[1], frb[2], frt[0], frt[1], frt[2], flt[0], flt[1], flt[2], layer, aoBot, aoBot, aoTop, aoTop, r, g, b, em, uvScale);
      this.pushQuad(brb[0], brb[1], brb[2], blb[0], blb[1], blb[2], blt[0], blt[1], blt[2], brt[0], brt[1], brt[2], layer, aoBot, aoBot, aoTop, aoTop, r, g, b, em, uvScale);
      this.pushQuad(frb[0], frb[1], frb[2], brb[0], brb[1], brb[2], brt[0], brt[1], brt[2], frt[0], frt[1], frt[2], layer, aoBot, aoBot, aoTop, aoTop, r, g, b, em, uvScale);
      this.pushQuad(blb[0], blb[1], blb[2], flb[0], flb[1], flb[2], flt[0], flt[1], flt[2], blt[0], blt[1], blt[2], layer, aoBot, aoBot, aoTop, aoTop, r, g, b, em, uvScale);
      this.pushQuad(flt[0], flt[1], flt[2], frt[0], frt[1], frt[2], brt[0], brt[1], brt[2], blt[0], blt[1], blt[2], layer, aoTop, aoTop, aoTop, aoTop, r, g, b, em, uvScale);
      if (!skipBottom) {
        this.pushQuad(blb[0], blb[1], blb[2], brb[0], brb[1], brb[2], frb[0], frb[1], frb[2], flb[0], flb[1], flb[2], layer, aoBot, aoBot, aoBot, aoBot, r, g, b, em, uvScale);
      }
    }

    // Architectural box automatically delegates to chamfered pushBeveledBox for all boxes >= 0.30m!
    pushBox(cx, yBot, cz, sx, sy, sz, yaw, layer, aoBot, aoTop, r, g, b, em, uvScale = 0.28, skipBottom = false, sharp = false) {
      if (!sharp && Math.max(sx, sy, sz) >= 0.30 && Math.min(sx, sy, sz) >= 0.08) {
        return this.pushBeveledBox(cx, yBot, cz, sx, sy, sz, yaw, layer, aoBot, aoTop, r, g, b, em, uvScale, skipBottom, 0.055);
      }
      return this._pushSharpBox(cx, yBot, cz, sx, sy, sz, yaw, layer, aoBot, aoTop, r, g, b, em, uvScale, skipBottom);
    }

    // Round 10 Photoreal Thin Residential Window Volume (Layer 3):
    // Emits canonical [cu+0.02..0.98, cv+0.02..0.98] per-window interior-mapped glass on all 4 vertical faces (em <= 0.34 or 0.0)
    // and dark wrought-iron frame cap on top/bottom so zero protruding window boxes show diamond stained-glass!
    pushWindowBox(cx, yBot, cz, sx, sy, sz, yaw, seedInt, isLit, emStrength = 0.24, r = 0.94, g = 0.76, b = 0.50) {
      const hx = sx * 0.5, hz = sz * 0.5;
      const y0 = yBot, y1 = yBot + sy;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const p = (lx, ly, lz) => [cx + lx * c - lz * s, ly, cz + lx * s + lz * c];
      const flb = p(-hx, y0,  hz), frb = p( hx, y0,  hz), frt = p( hx, y1,  hz), flt = p(-hx, y1,  hz);
      const blb = p(-hx, y0, -hz), brb = p( hx, y0, -hz), brt = p( hx, y1, -hz), blt = p(-hx, y1, -hz);
      this.pushWindowQuad(flb[0], flb[1], flb[2], frb[0], frb[1], frb[2], frt[0], frt[1], frt[2], flt[0], flt[1], flt[2], seedInt, isLit, emStrength, r, g, b);
      this.pushWindowQuad(brb[0], brb[1], brb[2], blb[0], blb[1], blb[2], blt[0], blt[1], blt[2], brt[0], brt[1], brt[2], seedInt + 1, isLit, emStrength, r, g, b);
      this.pushWindowQuad(frb[0], frb[1], frb[2], brb[0], brb[1], brb[2], brt[0], brt[1], brt[2], frt[0], frt[1], frt[2], seedInt + 2, isLit, emStrength, r, g, b);
      this.pushWindowQuad(blb[0], blb[1], blb[2], flb[0], flb[1], flb[2], flt[0], flt[1], flt[2], blt[0], blt[1], blt[2], seedInt + 3, isLit, emStrength, r, g, b);
      this.pushQuad(flt[0], flt[1], flt[2], frt[0], frt[1], frt[2], brt[0], brt[1], brt[2], blt[0], blt[1], blt[2], 4, 0.55, 0.55, 0.55, 0.55, 0.14, 0.16, 0.19, 0.0, 0.8);
    }

    // Sculpted surface of revolution: profile = [[radius, yOffset, ao], ...] ordered bottom -> top.
    pushLathe(cx, cy, cz, profile, segs, layer, r, g, b, em, smooth = true, yawOffset = 0.0, uvScale = 0.30) {
      const m = profile.length;
      if (m < 2 || segs < 3) return;

      const vs = new Float32Array(m);
      const nrArr = new Float32Array(m);
      const nyArr = new Float32Array(m);
      let accV = 0.0;
      for (let k = 0; k < m; k++) {
        if (k > 0) accV += Math.hypot(profile[k][0] - profile[k - 1][0], profile[k][1] - profile[k - 1][1]) * uvScale;
        vs[k] = accV;
        const k0 = Math.max(0, k - 1), k1 = Math.min(m - 1, k + 1);
        const dr = profile[k1][0] - profile[k0][0], dy = profile[k1][1] - profile[k0][1];
        const l = Math.hypot(dr, dy) || 1.0;
        nrArr[k] = dy / l;
        nyArr[k] = -dr / l;
      }

      const cosA = new Float32Array(segs + 1);
      const sinA = new Float32Array(segs + 1);
      for (let i = 0; i <= segs; i++) {
        const a = yawOffset + (i / segs) * TWO_PI;
        cosA[i] = Math.cos(a);
        sinA[i] = Math.sin(a);
      }

      for (let k = 0; k < m - 1; k++) {
        const r0 = profile[k][0], y0 = cy + profile[k][1], ao0 = profile[k][2];
        const r1 = profile[k + 1][0], y1 = cy + profile[k + 1][1], ao1 = profile[k + 1][2];
        const v0 = vs[k], v1 = vs[k + 1];
        const circum = Math.max(0.25, (r0 + r1) * Math.PI) * uvScale;

        for (let i = 0; i < segs; i++) {
          const c0 = cosA[i], s0 = sinA[i], c1 = cosA[i + 1], s1 = sinA[i + 1];
          const u0 = (i / segs) * circum, u1 = ((i + 1) / segs) * circum;
          const x00 = cx + r0 * c0, z00 = cz + r0 * s0;
          const x10 = cx + r0 * c1, z10 = cz + r0 * s1;
          const x01 = cx + r1 * c0, z01 = cz + r1 * s0;
          const x11 = cx + r1 * c1, z11 = cz + r1 * s1;

          if (smooth) {
            const nr0 = nrArr[k], ny0 = nyArr[k], nr1 = nrArr[k + 1], ny1 = nyArr[k + 1];
            if (r0 > 1e-4 || r1 > 1e-4) {
              this.pushSmoothTri(
                x00, y0, z00, nr0 * c0, ny0, nr0 * s0, u0, v0, ao0,
                x01, y1, z01, nr1 * c0, ny1, nr1 * s0, u0, v1, ao1,
                x11, y1, z11, nr1 * c1, ny1, nr1 * s1, u1, v1, ao1,
                layer, r, g, b, em
              );
              this.pushSmoothTri(
                x00, y0, z00, nr0 * c0, ny0, nr0 * s0, u0, v0, ao0,
                x11, y1, z11, nr1 * c1, ny1, nr1 * s1, u1, v1, ao1,
                x10, y0, z10, nr0 * c1, ny0, nr0 * s1, u1, v0, ao0,
                layer, r, g, b, em
              );
            }
          } else {
            this.pushTri(x00, y0, z00, x01, y1, z01, x11, y1, z11, u0, v0, u0, v1, u1, v1, layer, ao0, ao1, ao1, r, g, b, em);
            this.pushTri(x00, y0, z00, x11, y1, z11, x10, y0, z10, u0, v0, u1, v1, u1, v0, layer, ao0, ao1, ao0, r, g, b, em);
          }
        }
      }
    }

    // Swept circular tube along any 3D polyline with parallel-transport frame
    pushTube(pts, radii, segs, layer, aoStart, aoEnd, r, g, b, em, capEnds = true, uvScale = 0.35) {
      const n = pts.length;
      if (n < 2 || segs < 3) return;

      const Ts = new Array(n);
      for (let i = 0; i < n; i++) {
        const pPrev = pts[Math.max(0, i - 1)], pNext = pts[Math.min(n - 1, i + 1)];
        const tx = pNext[0] - pPrev[0], ty = pNext[1] - pPrev[1], tz = pNext[2] - pPrev[2];
        const l = Math.hypot(tx, ty, tz) || 1.0;
        Ts[i] = [tx / l, ty / l, tz / l];
      }

      const Rs = new Array(n), Us = new Array(n);
      {
        const T = Ts[0];
        let refX = 0, refY = 1, refZ = 0;
        if (Math.abs(T[1]) > 0.9) { refX = 1; refY = 0; refZ = 0; }
        let rx = refY * T[2] - refZ * T[1], ry = refZ * T[0] - refX * T[2], rz = refX * T[1] - refY * T[0];
        const rl = Math.hypot(rx, ry, rz) || 1.0;
        rx /= rl; ry /= rl; rz /= rl;
        Rs[0] = [rx, ry, rz];
        Us[0] = [T[1] * rz - T[2] * ry, T[2] * rx - T[0] * rz, T[0] * ry - T[1] * rx];
      }

      for (let i = 1; i < n; i++) {
        const T = Ts[i], prevR = Rs[i - 1];
        const dot = prevR[0] * T[0] + prevR[1] * T[1] + prevR[2] * T[2];
        let rx = prevR[0] - dot * T[0], ry = prevR[1] - dot * T[1], rz = prevR[2] - dot * T[2];
        const rl = Math.hypot(rx, ry, rz);
        Rs[i] = rl < 1e-4 ? prevR : [rx / rl, ry / rl, rz / rl];
        const R = Rs[i];
        Us[i] = [T[1] * R[2] - T[2] * R[1], T[2] * R[0] - T[0] * R[2], T[0] * R[1] - T[1] * R[0]];
      }

      const cosA = new Float32Array(segs + 1), sinA = new Float32Array(segs + 1);
      for (let j = 0; j <= segs; j++) {
        const a = (j / segs) * TWO_PI;
        cosA[j] = Math.cos(a);
        sinA[j] = Math.sin(a);
      }

      let vAcc = 0.0;
      for (let i = 0; i < n - 1; i++) {
        const c0 = pts[i], c1 = pts[i + 1], rad0 = radii[i], rad1 = radii[i + 1];
        const R0 = Rs[i], U0 = Us[i], R1 = Rs[i + 1], U1 = Us[i + 1];
        const ao0 = mix(aoStart, aoEnd, i / (n - 1)), ao1 = mix(aoStart, aoEnd, (i + 1) / (n - 1));
        const segLen = Math.hypot(c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2]);
        const v0 = vAcc, v1 = vAcc + segLen * uvScale;
        vAcc = v1;
        const circum = Math.max(0.2, (rad0 + rad1) * Math.PI) * uvScale;

        for (let j = 0; j < segs; j++) {
          const ca0 = cosA[j], sa0 = sinA[j], ca1 = cosA[j + 1], sa1 = sinA[j + 1];
          const u0 = (j / segs) * circum, u1 = ((j + 1) / segs) * circum;

          const n00x = R0[0] * ca0 + U0[0] * sa0, n00y = R0[1] * ca0 + U0[1] * sa0, n00z = R0[2] * ca0 + U0[2] * sa0;
          const n10x = R0[0] * ca1 + U0[0] * sa1, n10y = R0[1] * ca1 + U0[1] * sa1, n10z = R0[2] * ca1 + U0[2] * sa1;
          const n01x = R1[0] * ca0 + U1[0] * sa0, n01y = R1[1] * ca0 + U1[1] * sa0, n01z = R1[2] * ca0 + U1[2] * sa0;
          const n11x = R1[0] * ca1 + U1[0] * sa1, n11y = R1[1] * ca1 + U1[1] * sa1, n11z = R1[2] * ca1 + U1[2] * sa1;

          const x00 = c0[0] + n00x * rad0, y00 = c0[1] + n00y * rad0, z00 = c0[2] + n00z * rad0;
          const x10 = c0[0] + n10x * rad0, y10 = c0[1] + n10y * rad0, z10 = c0[2] + n10z * rad0;
          const x01 = c1[0] + n01x * rad1, y01 = c1[1] + n01y * rad1, z01 = c1[2] + n01z * rad1;
          const x11 = c1[0] + n11x * rad1, y11 = c1[1] + n11y * rad1, z11 = c1[2] + n11z * rad1;

          this.pushSmoothTri(
            x00, y00, z00, n00x, n00y, n00z, u0, v0, ao0,
            x10, y10, z10, n10x, n10y, n10z, u1, v0, ao0,
            x11, y11, z11, n11x, n11y, n11z, u1, v1, ao1,
            layer, r, g, b, em
          );
          this.pushSmoothTri(
            x00, y00, z00, n00x, n00y, n00z, u0, v0, ao0,
            x11, y11, z11, n11x, n11y, n11z, u1, v1, ao1,
            x01, y01, z01, n01x, n01y, n01z, u0, v1, ao1,
            layer, r, g, b, em
          );
        }
      }

      if (capEnds && radii[n - 1] > 0.012) {
        const cE = pts[n - 1], RE = Rs[n - 1], UE = Us[n - 1], radE = radii[n - 1];
        for (let j = 0; j < segs; j++) {
          const x0 = cE[0] + (RE[0] * cosA[j] + UE[0] * sinA[j]) * radE;
          const y0 = cE[1] + (RE[1] * cosA[j] + UE[1] * sinA[j]) * radE;
          const z0 = cE[2] + (RE[2] * cosA[j] + UE[2] * sinA[j]) * radE;
          const x1 = cE[0] + (RE[0] * cosA[j + 1] + UE[0] * sinA[j + 1]) * radE;
          const y1 = cE[1] + (RE[1] * cosA[j + 1] + UE[1] * sinA[j + 1]) * radE;
          const z1 = cE[2] + (RE[2] * cosA[j + 1] + UE[2] * sinA[j + 1]) * radE;
          this.pushTri(cE[0], cE[1], cE[2], x0, y0, z0, x1, y1, z1, 0.5, 0.5, 1, 0, 0, 1, layer, aoEnd, aoEnd, aoEnd, r, g, b, em);
        }
      }
    }

    // Upper-story proud Gothic/Venetian arched window surround (for non-enterable upper stories!)
    pushArchBay(
      wx, yBot, wz, yaw, bayW, bayH, recessDepth, pointed,
      wallLayer, r, g, b,
      hasGlass, glassEmissive, gr, gg, gb,
      archSegs = 12, drawBackdrop = true, windowSeed = -1
    ) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const P = (lx, ly, lz) => [wx + lx * c - lz * s, yBot + ly, wz + lx * s + lz * c];

      const hw = bayW * 0.5;
      const archR = hw;
      const springY = Math.max(0.25, bayH - (pointed ? archR * 1.28 : archR));
      const dOut = Math.max(0.24, recessDepth);
      const zBack = 0.04;

      const curve = [];
      for (let i = 0; i <= archSegs; i++) {
        const t = i / archSegs;
        let ax, ay;
        if (pointed) {
          if (t <= 0.5) {
            const ang = (t * 2.0) * (Math.PI / 3.0);
            ax = -hw + (2.0 * hw) * (1.0 - Math.cos(ang));
            ay = springY + (2.0 * hw) * Math.sin(ang) * 0.74;
          } else {
            const ang = ((1.0 - t) * 2.0) * (Math.PI / 3.0);
            ax = hw - (2.0 * hw) * (1.0 - Math.cos(ang));
            ay = springY + (2.0 * hw) * Math.sin(ang) * 0.74;
          }
        } else {
          const ang = Math.PI * (1.0 - t);
          ax = Math.cos(ang) * hw;
          ay = springY + Math.sin(ang) * hw;
        }
        curve.push([ax, ay]);
      }

      const outerPad = 0.22;
      for (let i = 0; i < archSegs; i++) {
        const c0 = curve[i], c1 = curve[i + 1];
        const dir0x = c0[0], dir0y = c0[1] - springY, l0 = Math.hypot(dir0x, dir0y) || 1;
        const dir1x = c1[0], dir1y = c1[1] - springY, l1 = Math.hypot(dir1x, dir1y) || 1;
        const o0x = c0[0] + (dir0x / l0) * outerPad, o0y = c0[1] + (dir0y / l0) * outerPad;
        const o1x = c1[0] + (dir1x / l1) * outerPad, o1y = c1[1] + (dir1y / l1) * outerPad;

        const f0 = P(c0[0], c0[1], dOut), f1 = P(c1[0], c1[1], dOut);
        const fo0 = P(o0x, o0y, dOut), fo1 = P(o1x, o1y, dOut);
        const b0 = P(c0[0], c0[1], zBack), b1 = P(c1[0], c1[1], zBack);
        const bo0 = P(o0x, o0y, 0.0), bo1 = P(o1x, o1y, 0.0);

        this.pushQuad(f0[0], f0[1], f0[2], f1[0], f1[1], f1[2], fo1[0], fo1[1], fo1[2], fo0[0], fo0[1], fo0[2], wallLayer, 0.78, 0.78, 0.90, 0.90, r * 1.07, g * 1.07, b * 1.08, 0.0, 0.45);
        this.pushQuad(fo0[0], fo0[1], fo0[2], fo1[0], fo1[1], fo1[2], bo1[0], bo1[1], bo1[2], bo0[0], bo0[1], bo0[2], wallLayer, 0.85, 0.85, 0.62, 0.62, r * 1.02, g * 1.02, b * 1.04, 0.0, 0.40);
        this.pushQuad(b0[0], b0[1], b0[2], b1[0], b1[1], b1[2], f1[0], f1[1], f1[2], f0[0], f0[1], f0[2], wallLayer, 0.36, 0.36, 0.68, 0.68, r * 0.86, g * 0.86, b * 0.90, 0.0, 0.40);
      }

      for (const side of [-1, 1]) {
        const xIn = side * hw, xOut = side * (hw + outerPad);
        const jInB0 = P(xIn, 0, zBack), jInB1 = P(xIn, springY, zBack);
        const jInF0 = P(xIn, 0, dOut), jInF1 = P(xIn, springY, dOut);
        const jOutF0 = P(xOut, 0, dOut), jOutF1 = P(xOut, springY, dOut);
        const jOutB0 = P(xOut, 0, 0.0), jOutB1 = P(xOut, springY, 0.0);

        if (side < 0) {
          this.pushQuad(jOutF0[0], jOutF0[1], jOutF0[2], jInF0[0], jInF0[1], jInF0[2], jInF1[0], jInF1[1], jInF1[2], jOutF1[0], jOutF1[1], jOutF1[2], wallLayer, 0.68, 0.72, 0.88, 0.86, r * 1.05, g * 1.05, b * 1.07, 0.0, 0.40);
          this.pushQuad(jInB0[0], jInB0[1], jInB0[2], jInB1[0], jInB1[1], jInB1[2], jInF1[0], jInF1[1], jInF1[2], jInF0[0], jInF0[1], jInF0[2], wallLayer, 0.36, 0.42, 0.70, 0.58, r * 0.88, g * 0.88, b * 0.92, 0.0, 0.35);
          this.pushQuad(jOutB0[0], jOutB0[1], jOutB0[2], jOutF0[0], jOutF0[1], jOutF0[2], jOutF1[0], jOutF1[1], jOutF1[2], jOutB1[0], jOutB1[1], jOutB1[2], wallLayer, 0.52, 0.72, 0.86, 0.65, r * 0.96, g * 0.96, b * 0.98, 0.0, 0.35);
        } else {
          this.pushQuad(jInF0[0], jInF0[1], jInF0[2], jOutF0[0], jOutF0[1], jOutF0[2], jOutF1[0], jOutF1[1], jOutF1[2], jInF1[0], jInF1[1], jInF1[2], wallLayer, 0.72, 0.68, 0.86, 0.88, r * 1.05, g * 1.05, b * 1.07, 0.0, 0.40);
          this.pushQuad(jInF0[0], jInF0[1], jInF0[2], jInF1[0], jInF1[1], jInF1[2], jInB1[0], jInB1[1], jInB1[2], jInB0[0], jInB0[1], jInB0[2], wallLayer, 0.58, 0.70, 0.42, 0.36, r * 0.88, g * 0.88, b * 0.92, 0.0, 0.35);
          this.pushQuad(jOutF0[0], jOutF0[1], jOutF0[2], jOutB0[0], jOutB0[1], jOutB0[2], jOutB1[0], jOutB1[1], jOutB1[2], jOutF1[0], jOutF1[1], jOutF1[2], wallLayer, 0.72, 0.52, 0.65, 0.86, r * 0.96, g * 0.96, b * 0.98, 0.0, 0.35);
        }
      }

      const sillDepth = dOut + 0.16;
      const sillC = P(0, -0.14, sillDepth * 0.5);
      this.pushBeveledBox(sillC[0], sillC[1], sillC[2], bayW + outerPad * 2.0 + 0.14, 0.15, sillDepth, yaw, wallLayer, 0.55, 0.88, r * 1.06, g * 1.06, b * 1.08, 0.0, 0.40, true, 0.03);

      if (hasGlass) {
        const gz = zBack + 0.025;
        const g0 = P(-hw + 0.01, 0.01, gz), g1 = P(hw - 0.01, 0.01, gz), g2 = P(hw - 0.01, springY, gz), g3 = P(-hw + 0.01, springY, gz);
        const isRes = (windowSeed >= 0);
        const cu = isRes ? (Math.abs(windowSeed | 0) & 63) : 0;
        const cv = isRes ? ((Math.abs(windowSeed | 0) >> 6) & 63) : 0;
        const uMin = isRes ? cu + 0.02 : 0.0, uMax = isRes ? cu + 0.98 : 1.0;
        const vMin = isRes ? cv + 0.02 : 0.0, vMid = isRes ? cv + 0.64 : 0.65;
        const effEm = isRes ? (glassEmissive > 0.01 ? clamp(glassEmissive, 0.14, 0.34) : 0.0) : glassEmissive;
        this.pushQuad(g0[0], g0[1], g0[2], g1[0], g1[1], g1[2], g2[0], g2[1], g2[2], g3[0], g3[1], g3[2],
          3, isRes ? 0.68 : 0.9, isRes ? 0.68 : 0.9, isRes ? 0.86 : 1.0, isRes ? 0.86 : 1.0, gr, gg, gb, effEm, 1.0,
          [uMin, vMin, uMax, vMin, uMax, vMid, uMin, vMid]);
        const centerG = P(0, springY, gz);
        for (let i = 0; i < archSegs; i++) {
          const pA = P(curve[i][0] * 0.99, curve[i][1], gz), pB = P(curve[i + 1][0] * 0.99, curve[i + 1][1], gz);
          const uMidC = isRes ? cu + 0.50 : 0.5;
          const uB = isRes ? clamp(cu + 0.50 + (curve[i + 1][0] / bayW) * 0.96, cu + 0.02, cu + 0.98) : (0.5 + curve[i + 1][0] / bayW);
          const vB = isRes ? clamp(cv + 0.64 + ((curve[i + 1][1] - springY) / bayH) * 0.96, cv + 0.64, cv + 0.98) : (0.65 + (curve[i + 1][1] - springY) / bayH);
          const uA = isRes ? clamp(cu + 0.50 + (curve[i][0] / bayW) * 0.96, cu + 0.02, cu + 0.98) : (0.5 + curve[i][0] / bayW);
          const vA = isRes ? clamp(cv + 0.64 + ((curve[i][1] - springY) / bayH) * 0.96, cv + 0.64, cv + 0.98) : (0.65 + (curve[i][1] - springY) / bayH);
          this.pushTri(centerG[0], centerG[1], centerG[2], pB[0], pB[1], pB[2], pA[0], pA[1], pA[2],
            uMidC, vMid, uB, vB, uA, vA,
            3, isRes ? 0.86 : 1.0, isRes ? 0.78 : 0.92, isRes ? 0.78 : 0.92, gr, gg, gb, effEm);
        }
        const mz = gz + 0.035;
        const m0 = P(-0.035, 0.01, mz), m1 = P(0.035, 0.01, mz), m2 = P(0.035, bayH * 0.85, mz), m3 = P(-0.035, bayH * 0.85, mz);
        this.pushQuad(m0[0], m0[1], m0[2], m1[0], m1[1], m1[2], m2[0], m2[1], m2[2], m3[0], m3[1], m3[2], 4, 0.5, 0.5, 0.75, 0.75, 0.16, 0.16, 0.20, 0.0, 1.0);
        const ty = springY * 0.55;
        const tzM = mz + 0.012;
        const t0 = P(-hw + 0.02, ty - 0.03, tzM), t1 = P(hw - 0.02, ty - 0.03, tzM), t2 = P(hw - 0.02, ty + 0.03, tzM), t3 = P(-hw + 0.02, ty + 0.03, tzM);
        this.pushQuad(t0[0], t0[1], t0[2], t1[0], t1[1], t1[2], t2[0], t2[1], t2[2], t3[0], t3[1], t3[2], 4, 0.55, 0.55, 0.72, 0.72, 0.16, 0.16, 0.20, 0.0, 1.0);
      } else if (drawBackdrop) {
        const gz = zBack + 0.02;
        const g0 = P(-hw + 0.01, 0.01, gz), g1 = P(hw - 0.01, 0.01, gz), g2 = P(hw - 0.01, springY, gz), g3 = P(-hw + 0.01, springY, gz);
        this.pushQuad(g0[0], g0[1], g0[2], g1[0], g1[1], g1[2], g2[0], g2[1], g2[2], g3[0], g3[1], g3[2], 6, 0.24, 0.24, 0.28, 0.28, 0.22, 0.20, 0.22, 0.0, 0.4);
      }

      const apex = curve[(archSegs / 2) | 0];
      const kz = dOut + 0.05;
      const k0 = P(apex[0] - 0.11, apex[1] - 0.12, kz), k1 = P(apex[0] + 0.11, apex[1] - 0.12, kz);
      const k2 = P(apex[0] + 0.13, apex[1] + 0.24, kz), k3 = P(apex[0] - 0.13, apex[1] + 0.24, kz);
      this.pushQuad(k0[0], k0[1], k0[2], k1[0], k1[1], k1[2], k2[0], k2[1], k2[2], k3[0], k3[1], k3[2], wallLayer, 0.72, 0.72, 0.96, 0.96, r * 1.12, g * 1.12, b * 1.12, 0.0, 0.5);
    }

    // Museum-Grade Sculpted Multi-Ring 3D White Rose (16 petals + curved stem + 2 serrated leaves!)
    pushWhiteRose(cx, cy, cz, scale = 1.0, yaw = 0.0, tiltX = 0.0, tiltZ = 0.0) {
      const cY = Math.cos(yaw), sY = Math.sin(yaw);
      const cX = Math.cos(tiltX), sX = Math.sin(tiltX);
      const cZ = Math.cos(tiltZ), sZ = Math.sin(tiltZ);
      const xf = (lx, ly, lz) => {
        lx *= scale; ly *= scale; lz *= scale;
        const y1 = ly * cX - lz * sX, z1 = ly * sX + lz * cX;
        const x2 = lx * cZ - y1 * sZ, y2 = lx * sZ + y1 * cZ;
        return [cx + x2 * cY - z1 * sY, cy + y2, cz + x2 * sY + z1 * cY];
      };

      this.pushTube([xf(-0.03, -0.26, 0.02), xf(0.015, -0.12, -0.01), xf(0, 0.01, 0)],
        [0.016 * scale, 0.018 * scale, 0.036 * scale], 4, 6, 0.40, 0.65, 0.14, 0.30, 0.16, 0.0, false);

      for (const side of [-1, 1]) {
        const lA = side > 0 ? 0.55 : 3.65, ca = Math.cos(lA), sa = Math.sin(lA), px = -sa, pz = ca;
        const lBase = xf(ca * 0.02, -0.13 + side * 0.025, sa * 0.02);
        const lL = xf(ca * 0.11 + px * 0.055, -0.09 + side * 0.02, sa * 0.11 + pz * 0.055);
        const lR = xf(ca * 0.11 - px * 0.055, -0.09 + side * 0.02, sa * 0.11 - pz * 0.055);
        const lTip = xf(ca * 0.22, -0.125 + side * 0.02, sa * 0.22);
        this.pushTri(lBase[0], lBase[1], lBase[2], lR[0], lR[1], lR[2], lL[0], lL[1], lL[2], 0.5, 0, 1, 0.5, 0, 0.5, 6, 0.45, 0.72, 0.72, 0.15, 0.34, 0.18, 0.0);
        this.pushTri(lL[0], lL[1], lL[2], lR[0], lR[1], lR[2], lTip[0], lTip[1], lTip[2], 0, 0.5, 1, 0.5, 0.5, 1, 6, 0.72, 0.72, 0.86, 0.17, 0.38, 0.20, 0.0);
      }

      const rings = [
        { count: 7, rBase: 0.068, rMid: 0.165, rTip: 0.235, hMid: 0.088, hTip: 0.112, wPet: 0.095, aOff: 0.0,  tr: 0.97, tg: 0.98, tb: 1.00, em: 0.06 },
        { count: 5, rBase: 0.042, rMid: 0.115, rTip: 0.148, hMid: 0.112, hTip: 0.162, wPet: 0.072, aOff: 0.48, tr: 1.00, tg: 0.97, tb: 0.95, em: 0.09 },
        { count: 4, rBase: 0.018, rMid: 0.060, rTip: 0.070, hMid: 0.105, hTip: 0.168, wPet: 0.046, aOff: 0.95, tr: 1.00, tg: 0.94, tb: 0.90, em: 0.11 }
      ];
      for (let ri = 0; ri < rings.length; ri++) {
        const rg = rings[ri];
        for (let i = 0; i < rg.count; i++) {
          const a = rg.aOff + (i / rg.count) * TWO_PI, ca = Math.cos(a), sa = Math.sin(a), px = -sa, pz = ca;
          const pB = xf(ca * rg.rBase, 0.015 + ri * 0.012, sa * rg.rBase);
          const pL = xf(ca * rg.rMid + px * rg.wPet, rg.hMid, sa * rg.rMid + pz * rg.wPet);
          const pR = xf(ca * rg.rMid - px * rg.wPet, rg.hMid, sa * rg.rMid - pz * rg.wPet);
          const pT = xf(ca * rg.rTip, rg.hTip, sa * rg.rTip);
          this.pushTri(pB[0], pB[1], pB[2], pR[0], pR[1], pR[2], pL[0], pL[1], pL[2], 0.5, 0, 1, 0.55, 0, 0.55, 5, 0.52, 0.90, 0.90, rg.tr, rg.tg, rg.tb, rg.em);
          this.pushTri(pL[0], pL[1], pL[2], pR[0], pR[1], pR[2], pT[0], pT[1], pT[2], 0, 0.55, 1, 0.55, 0.5, 1, 5, 0.90, 0.90, 1.0, rg.tr, rg.tg, rg.tb, rg.em * 1.15);
          if (ri < 2) {
            this.pushTri(pB[0], pB[1], pB[2], pL[0], pL[1], pL[2], pR[0], pR[1], pR[2], 0.5, 0, 0, 0.55, 1, 0.55, 5, 0.48, 0.80, 0.80, rg.tr * 0.92, rg.tg * 0.92, rg.tb * 0.95, rg.em * 0.5);
            this.pushTri(pR[0], pR[1], pR[2], pL[0], pL[1], pL[2], pT[0], pT[1], pT[2], 1, 0.55, 0, 0.55, 0.5, 1, 5, 0.80, 0.80, 0.94, rg.tr * 0.94, rg.tg * 0.94, rg.tb * 0.96, rg.em * 0.7);
          }
        }
      }
    }

    pushBrazier(cx, yBot, cz, lights, fireEmitters) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TWO_PI + 0.3, ca = Math.cos(a), sa = Math.sin(a);
        this.pushTube([
          [cx + ca * 0.56, yBot, cz + sa * 0.56],
          [cx + ca * 0.32, yBot + 0.65, cz + sa * 0.32],
          [cx + ca * 0.48, yBot + 1.25, cz + sa * 0.48]
        ], [0.045, 0.038, 0.036], 6, 4, 0.45, 0.88, 0.16, 0.18, 0.22, 0.0, true);
      }
      this.pushLathe(cx, yBot + 0.98, cz, [
        [0.12, 0.0, 0.45], [0.46, 0.14, 0.75], [0.58, 0.34, 0.90], [0.52, 0.36, 0.68], [0.10, 0.16, 0.55]
      ], 16, 4, 0.16, 0.17, 0.20, 0.0, true);
      // Glowing coal & ember bed (volumetric multi-tongue flame rendered by FIRE_FS via fireEmitters)
      this.pushLathe(cx, yBot + 1.18, cz, [[0.44, 0.0, 0.9], [0.34, 0.12, 1.0], [0.12, 0.18, 1.0]], 14, 15, 1.0, 0.44, 0.12, 3.6, true);
      if (fireEmitters) {
        fireEmitters.push({
          x: cx,
          y: yBot + 1.30,
          z: cz,
          scale: 1.05,
          radius: 0.44,
          height: 1.05,
          kind: 'brazier',
          seed: Math.abs(Math.round(cx * 31 + cz * 17)) + 11
        });
      }
      if (lights) lights.push({ x: cx, y: yBot + 1.95, z: cz, r: 1.0, g: 0.60, b: 0.22, radius: 15.5 });
    }

    pushGothicGargoyle(x, y, z, yaw) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const P = (lx, ly, lz) => [x + lx * c - lz * s, y + ly, z + lx * s + lz * c];
      this.pushTube([P(0, 0.15, -0.25), P(0, 0.52, 0.35), P(0, 0.62, 1.15), P(0, 0.44, 1.65)],
        [0.24, 0.30, 0.22, 0.14], 8, 1, 0.48, 0.88, 0.82, 0.84, 0.88, 0.0, true);
      for (const side of [-1, 1]) {
        const w0 = P(side * 0.16, 0.52, 0.45), w1 = P(side * 0.85, 1.15, 0.15), w2 = P(side * 0.65, 0.62, -0.35);
        this.pushTri(w0[0], w0[1], w0[2], w1[0], w1[1], w1[2], w2[0], w2[1], w2[2], 0, 0, 1, 1, 0, 1, 1, 0.65, 0.92, 0.72, 0.80, 0.82, 0.86, 0.0);
        this.pushTri(w0[0], w0[1], w0[2], w2[0], w2[1], w2[2], w1[0], w1[1], w1[2], 0, 0, 0, 1, 1, 1, 1, 0.55, 0.68, 0.85, 0.76, 0.78, 0.82, 0.0);
      }
    }

    // Zero-GC scratch matrix & safe CC0 baked-prop emitter (NOCTURNE.PROP_ASSETS)
    _writePropMat4(out, x, y, z, yaw, sx, sy, sz) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      out[0] = c * sx; out[1] = 0;  out[2] = -s * sx; out[3] = 0;
      out[4] = 0;      out[5] = sy; out[6] = 0;       out[7] = 0;
      out[8] = s * sz; out[9] = 0;  out[10] = c * sz; out[11] = 0;
      out[12] = x;     out[13] = y; out[14] = z;      out[15] = 1;
      return out;
    }

    _writePropMat4HorizX(out, x, y, z, yaw, sx, sy, sz) {
      // Rotates local +Y into horizontal +Z plane, then Y-rotates by yaw so axis points (sin(yaw), cos(yaw))
      const c = Math.cos(yaw), s = Math.sin(yaw);
      out[0] = c * sx; out[1] = 0;  out[2] = -s * sx; out[3] = 0;
      out[4] = s * sy; out[5] = 0;  out[6] = c * sy;  out[7] = 0;
      out[8] = 0;      out[9] = -sz; out[10] = 0;     out[11] = 0;
      out[12] = x;     out[13] = y; out[14] = z;      out[15] = 1;
      return out;
    }

    emitBakedProp(propId, x, y, z, yaw = 0, sx = 1, sy = 1, sz = 1, layerOverride = -1, tintRGB = null, aoScale = 1.0, emMask = 0.0) {
      const pa = NS.PROP_ASSETS;
      if (!pa || !pa.ready || !pa.emitPropToMeshBuilder) return false;
      const m = this._propMat || (this._propMat = new Float32Array(16));
      this._writePropMat4(m, x, y, z, yaw, sx, sy, sz);
      return pa.emitPropToMeshBuilder(propId, this, m, layerOverride, tintRGB, aoScale, emMask) > 0;
    }

    emitBakedPropHoriz(propId, x, y, z, yaw = 0, sx = 1, sy = 1, sz = 1, layerOverride = -1, tintRGB = null, aoScale = 1.0, emMask = 0.0) {
      const pa = NS.PROP_ASSETS;
      if (!pa || !pa.ready || !pa.emitPropToMeshBuilder) return false;
      const m = this._propMat || (this._propMat = new Float32Array(16));
      this._writePropMat4HorizX(m, x, y, z, yaw, sx, sy, sz);
      return pa.emitPropToMeshBuilder(propId, this, m, layerOverride, tintRGB, aoScale, emMask) > 0;
    }

    pushBarrel(cx, yBot, cz, scale = 1.0, horizontalYaw = null) {
      if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
        const sXZ = 1.18 * scale, sY = 1.12 * scale;
        if (horizontalYaw === null) {
          const rot = ((Math.abs(Math.round(cx * 7 + cz * 13)) % 8) * 0.45);
          if (this.emitBakedProp('wooden_barrel', cx, yBot - 0.001 * sY, cz, rot, sXZ, sY, sXZ, 6, [0.58, 0.44, 0.30], 1.0, 0.0)) return;
        } else {
          // Local barrel +Y spans [0..0.88] -> shift back -0.44*sY along axis so centered cleanly on (cx, yBot + 0.41*scale, cz)
          const c = Math.cos(horizontalYaw), s = Math.sin(horizontalYaw);
          const off = 0.44 * sY;
          const mYaw = Math.PI * 0.5 - horizontalYaw;
          if (this.emitBakedPropHoriz('wooden_barrel', cx - off * c, yBot + 0.41 * scale, cz - off * s, mYaw, sXZ, sY, sXZ, 6, [0.56, 0.42, 0.28], 1.0, 0.0)) return;
        }
      }
      if (horizontalYaw === null) {
        this.pushLathe(cx, yBot, cz, [
          [0.34 * scale, 0.0, 0.42], [0.43 * scale, 0.28 * scale, 0.78], [0.45 * scale, 0.52 * scale, 0.88],
          [0.43 * scale, 0.76 * scale, 0.84], [0.34 * scale, 1.02 * scale, 0.78], [0.02, 1.00 * scale, 0.65]
        ], 16, 6, 0.48, 0.34, 0.24, 0.0, true);
        for (const hy of [0.22, 0.78]) {
          this.pushLathe(cx, yBot + hy * scale, cz, [[0.445 * scale, 0, 0.68], [0.455 * scale, 0.07 * scale, 0.86]], 16, 4, 0.18, 0.20, 0.24, 0.0, false);
        }
      } else {
        const c = Math.cos(horizontalYaw), s = Math.sin(horizontalYaw), hL = 0.50 * scale;
        this.pushTube([
          [cx - hL * c, yBot + 0.42 * scale, cz - hL * s],
          [cx - hL * 0.45 * c, yBot + 0.42 * scale, cz - hL * 0.45 * s],
          [cx + hL * 0.45 * c, yBot + 0.42 * scale, cz + hL * 0.45 * s],
          [cx + hL * c, yBot + 0.42 * scale, cz + hL * s]
        ], [0.34 * scale, 0.44 * scale, 0.44 * scale, 0.34 * scale], 12, 6, 0.48, 0.84, 0.46, 0.32, 0.22, 0.0, true);
      }
    }

    pushCrate(cx, yBot, cz, sx, sy, sz, yaw) {
      if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
        const msx = sx / 1.09, msy = sy / 0.448, msz = sz / 0.53;
        if (this.emitBakedProp('wooden_crate', cx, yBot - 0.002 * msy, cz, -yaw, msx, msy, msz, 6, [0.62, 0.48, 0.32], 1.0, 0.0)) return;
      }
      this.pushBeveledBox(cx, yBot + 0.015, cz, sx, sy - 0.03, sz, yaw, 6, 0.45, 0.86, 0.46, 0.36, 0.26, 0.0, 0.55, true, 0.04);
      this.pushBeveledBox(cx, yBot + sy - 0.095, cz, sx + 0.06, 0.095, sz + 0.06, yaw, 6, 0.75, 0.94, 0.38, 0.29, 0.21, 0.0, 0.6, true, 0.02);
      this.pushBeveledBox(cx, yBot, cz, sx + 0.06, 0.095, sz + 0.06, yaw, 6, 0.40, 0.72, 0.38, 0.29, 0.21, 0.0, 0.6, true, 0.02);
    }

    // Round 13: Sculpted Multi-Tiered Mediterranean Cypress (fluted bark trunk + stepped Istrian stone root curbing + organic ruffled spire + 3 asymmetric foliage tufts!)
    pushCypressTree(cx, yBot, cz, height, radius, seed, withCurb = true) {
      const rand = mulberry32(seed);
      const leanX = (rand() - 0.5) * Math.min(0.45, height * 0.028);
      const leanZ = (rand() - 0.5) * Math.min(0.45, height * 0.028);
      const fR = 0.11 + rand() * 0.04;
      const fG = 0.18 + rand() * 0.06;
      const fB = 0.13 + rand() * 0.04;
      if (withCurb) {
        const curbR = Math.max(0.44, radius * 0.38);
        // Stepped Istrian stone tree-well curb collar + dark soil ring (strict >= 0.02m step -> 0 z-fight!)
        this.pushLathe(cx, yBot - 0.04, cz, [
          [curbR, 0.0, 0.40], [curbR - 0.02, 0.14, 0.76], [curbR - 0.10, 0.16, 0.82], [curbR - 0.12, 0.08, 0.45]
        ], 8, 1, 0.64, 0.62, 0.58, 0.0, false, (seed % 8) * 0.3);
        this.pushLathe(cx, yBot + 0.02, cz, [
          [radius * 0.32, 0.0, 0.28], [radius * 0.25, 0.22, 0.44], [radius * 0.21, 0.55, 0.52]
        ], 7, 18, 0.24, 0.19, 0.15, 0.0, false);
      }
      // Tapered bark trunk rising into lower crown
      this.pushTube([
        [cx, yBot, cz],
        [cx + leanX * 0.25, yBot + height * 0.22, cz + leanZ * 0.25],
        [cx + leanX * 0.55, yBot + height * 0.52, cz + leanZ * 0.55]
      ], [radius * 0.24, radius * 0.17, radius * 0.09], 7, 18, 0.28, 0.52, 0.26, 0.20, 0.16, 0.0, false);
      // Central organically-pinched multi-tier spire (10-sided smooth, natural cypress flame taper!)
      const rot0 = rand() * TWO_PI;
      this.pushLathe(cx + leanX * 0.5, yBot + height * 0.12, cz + leanZ * 0.5, [
        [radius * 0.24, 0.00, 0.34],
        [radius * 0.88, height * 0.08, 0.52],
        [radius * 0.72, height * 0.16, 0.46],
        [radius * 0.96, height * 0.26, 0.62],
        [radius * 0.76, height * 0.38, 0.58],
        [radius * 0.84, height * 0.48, 0.70],
        [radius * 0.62, height * 0.62, 0.78],
        [radius * 0.42, height * 0.74, 0.86],
        [radius * 0.18, height * 0.84, 0.94],
        [0.03, height * 0.88, 1.00]
      ], 10, 17, fR, fG, fB, 0.0, true, rot0, 0.55);
      // 3 asymmetric overlapping foliage bough tufts breaking the silhouette against Dusk twilight sky!
      for (let ti = 0; ti < 3; ti++) {
        const ang = rot0 + ti * (TWO_PI / 3.0) + (rand() - 0.5) * 0.55;
        const offR = radius * (0.34 + rand() * 0.18);
        const tx = cx + leanX * 0.4 + Math.cos(ang) * offR;
        const tz = cz + leanZ * 0.4 + Math.sin(ang) * offR;
        const yStart = yBot + height * (0.14 + ti * 0.16 + rand() * 0.04);
        const tuftH = height * (0.36 - ti * 0.05 + rand() * 0.06);
        const tuftR = radius * (0.56 - ti * 0.08 + rand() * 0.08);
        const shade = 0.84 + ti * 0.10;
        this.pushLathe(tx, yStart, tz, [
          [tuftR * 0.22, 0.0, 0.34],
          [tuftR * 0.94, tuftH * 0.24, 0.58],
          [tuftR * 0.78, tuftH * 0.52, 0.70],
          [tuftR * 0.46, tuftH * 0.80, 0.84],
          [0.03, tuftH, 0.96]
        ], 8, 17, fR * shade, fG * shade, fB * shade, 0.0, true, ang, 0.55);
      }
    }

    pushCandle(cx, yBot, cz, height = 0.45, radius = 0.085) {
      this.pushLathe(cx, yBot, cz, [
        [radius * 1.12, 0.0, 0.45], [radius * 1.02, 0.03, 0.72], [radius * 0.96, height * 0.85, 0.92],
        [radius * 1.04, height * 0.96, 0.98], [radius * 0.72, height, 0.82], [0.006, height - 0.02, 0.75]
      ], 10, 5, 0.98, 0.92, 0.80, 0.12, true);
      this.pushLathe(cx, yBot + height + 0.01, cz, [
        [0.005, 0.0, 1.0], [0.036, 0.045, 1.0], [0.026, 0.105, 1.0], [0.004, 0.165, 1.0]
      ], 10, 15, 1.0, 0.68, 0.22, 3.4, true);
    }

    // Round 10.1 Photoreal 14-Sided Smooth Blown-Glass 2700K Venetian Lantern Head & Brass/Iron Cage
    // Uses smooth L15 neutral frosted glass + pure 2700K golden-amber tint [1.0, 0.66, 0.22] (em ~2.4) — ZERO pink stained-glass diamonds & ZERO grey faceted lead bars!
    pushWarmLanternHead(x, yBot, z, h = 0.36, rad = 0.14, em = 2.4, withHood = true, withCage = true) {
      // Turned aged brass bottom saucer & finial
      this.pushLathe(x, yBot - 0.04, z, [
        [rad * 0.16, 0.0, 0.62], [rad * 0.42, 0.025, 0.78], [rad * 0.72, 0.055, 0.90], [rad * 0.64, 0.075, 0.84]
      ], 12, 11, 0.84, 0.66, 0.28, 0.02, true);
      // Smooth 14-sided curved blown-glass globe (L15 porcelain/frosted glass, warm 2700K incandescent glow!)
      this.pushLathe(x, yBot + 0.02, z, [
        [rad * 0.56, 0.0, 0.92],
        [rad * 0.88, h * 0.22, 0.98],
        [rad * 1.00, h * 0.48, 1.00],
        [rad * 0.95, h * 0.74, 0.98],
        [rad * 0.74, h * 0.94, 0.94],
        [rad * 0.48, h * 1.02, 0.88]
      ], 14, 15, 1.0, 0.66, 0.22, em, true);
      // 6 slender forged dark wrought-iron vertical cage ribs + brass mid-collar framing the blown glass
      if (withCage) {
        const ribR = rad * 1.08;
        for (let m = 0; m < 6; m++) {
          const a = (m / 6) * TWO_PI;
          const cm = Math.cos(a), sm = Math.sin(a);
          this.pushTube([
            [x + cm * rad * 0.66, yBot + 0.01, z + sm * rad * 0.66],
            [x + cm * ribR, yBot + h * 0.48, z + sm * ribR],
            [x + cm * rad * 0.86, yBot + h * 0.98, z + sm * rad * 0.86]
          ], [0.0085, 0.008, 0.0085], 4, 4, 0.52, 0.82, 0.14, 0.15, 0.18, 0.0, false);
        }
      }
      // Turned dark iron & antique brass domed chimney hood + finial
      if (withHood) {
        const hY = yBot + h;
        this.pushLathe(x, hY, z, [
          [rad * 1.24, 0.0, 0.64], [rad * 1.12, 0.04, 0.78], [rad * 0.70, 0.11, 0.88],
          [rad * 0.34, 0.17, 0.92], [rad * 0.42, 0.20, 0.86], [rad * 0.12, 0.27, 0.96]
        ], 14, 4, 0.15, 0.16, 0.19, 0.0, true);
        this.pushLathe(x, hY - 0.01, z, [
          [rad * 1.26, 0.0, 0.72], [rad * 1.20, 0.025, 0.90], [rad * 1.08, 0.04, 0.82]
        ], 14, 11, 0.86, 0.68, 0.28, 0.03, true);
      }
    }

    // Ornate Sculpted Venetian Victorian Wrought-Iron Streetlamp (Baked CC0 Cast-Iron Post + Istrian Plinth + Brass Collars + 2700K Blown-Glass Globe)
    pushStreetLamp(x, yBot, z, height, yaw, lights, cones, addCone = true) {
      const lampY = yBot + height + 0.42;
      if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
        const usePlinth = height >= 2.2;
        const pH = usePlinth ? 0.22 : 0.0;
        if (usePlinth) {
          this.pushBeveledBox(x, yBot, z, 0.74, 0.24, 0.74, yaw, 1, 0.32, 0.68, 0.52, 0.52, 0.53, 0.0, 0.45, true, 0.04);
          this.pushLathe(x, yBot + 0.245, z, [[0.30, 0.0, 0.58], [0.315, 0.03, 0.84], [0.27, 0.055, 0.78]], 10, 25, 0.88, 0.70, 0.30, 0.03, false);
        }
        // In street_lamp_tall, lantern glass cage center sits around local Y ≈ 3.35m (total height 3.89m)
        const sy = Math.max(0.45, (height + 0.42 - pH) / 3.35);
        const sxz = clamp(sy * 0.84, 0.82, 1.38);
        this.emitBakedProp('street_lamp_tall', x, yBot + pH, z, -yaw, sxz, sy, sxz, 26, [0.16, 0.17, 0.20], 1.0, 0.0);
        // Brass collar beneath lantern cradle (L25) + smooth 2700K incandescent blown-glass bulb (L15) inside cage!
        this.pushLathe(x, yBot + pH + 2.88 * sy, z, [[0.14 * sxz, 0.0, 0.72], [0.18 * sxz, 0.03 * sy, 0.88], [0.13 * sxz, 0.05 * sy, 0.78]], 10, 25, 0.90, 0.72, 0.32, 0.04, false);
        const bulbY0 = yBot + pH + 3.04 * sy;
        const bH = 0.46 * sy, bR = 0.175 * sxz;
        this.pushLathe(x, bulbY0, z, [
          [bR * 0.46, 0.0, 0.90], [bR * 0.88, bH * 0.26, 0.98], [bR, bH * 0.52, 1.00], [bR * 0.82, bH * 0.82, 0.96], [bR * 0.42, bH, 0.90]
        ], 10, 15, 1.0, 0.68, 0.24, 2.55, true);
        if (lights) lights.push({ x, y: lampY, z, r: 1.0, g: 0.70, b: 0.32, radius: 19.5 });
        if (cones && addCone) cones.push({ x, y: lampY - 0.1, z, r: 1.0, g: 0.72, b: 0.34, height: height + 0.3, radius: 2.55 });
        return;
      }
      // Fallback procedural streetlamp
      this.pushBeveledBox(x, yBot, z, 0.78, 0.24, 0.78, yaw, 1, 0.32, 0.68, 0.50, 0.51, 0.52, 0.0, 0.45, true, 0.04);
      this.pushLathe(x, yBot + 0.22, z, [
        [0.34, 0.0, 0.36], [0.28, 0.24, 0.64], [0.16, 0.62, 0.76], [0.19, 0.68, 0.82], [0.12, 0.86, 0.80],
        [0.09, height * 0.54, 0.86], [0.13, height * 0.57, 0.84], [0.085, height * 0.60, 0.88],
        [0.078, height * 0.90, 0.90], [0.14, height * 0.94, 0.88], [0.16, height - 0.20, 0.85]
      ], 16, 4, 0.20, 0.22, 0.26, 0.0, true);
      this.pushLathe(x, yBot + height + 0.04, z, [
        [0.12, 0.0, 0.90], [0.21, 0.14, 0.98], [0.25, 0.34, 1.00], [0.26, 0.50, 1.00], [0.21, 0.64, 0.96], [0.15, 0.73, 0.90]
      ], 16, 15, 1.0, 0.68, 0.24, 2.55, true);
      if (lights) lights.push({ x, y: lampY, z, r: 1.0, g: 0.70, b: 0.32, radius: 19.5 });
      if (cones && addCone) cones.push({ x, y: lampY - 0.1, z, r: 1.0, g: 0.72, b: 0.34, height: height + 0.3, radius: 2.55 });
    }

    pushRosePetal(cx, cy, cz, scale = 1.0, yaw = 0.0, tilt = 0.0) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const P = (lx, ly, lz) => [cx + (lx * c - lz * s) * scale, cy + ly * scale, cz + (lx * s + lz * c) * scale];
      const p0 = P(0.0, 0.004, -0.055);
      const p1 = P(-0.045, 0.012 + tilt * 0.01, -0.005);
      const p2 = P(0.0, 0.022 + tilt * 0.018, 0.058);
      const p3 = P(0.045, 0.012 + tilt * 0.01, -0.005);
      this.pushTri(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], 0.5, 0.0, 0.0, 0.55, 0.5, 1.0, 5, 0.78, 0.92, 0.98, 0.96, 0.96, 0.98, 0.04);
      this.pushTri(p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], 0.5, 0.0, 0.5, 1.0, 1.0, 0.55, 5, 0.78, 0.98, 0.92, 0.96, 0.96, 0.98, 0.04);
    }

    pushFlowerPlanter(cx, yBot, cz, yaw, rand) {
      // Sculpted octagonal stone urn planter with chamfered rim, soil & white roses
      this.pushBeveledBox(cx, yBot, cz, 0.88, 0.16, 0.88, yaw, 1, 0.38, 0.82, 0.84, 0.86, 0.90, 0.0, 0.38, true, 0.03);
      this.pushLathe(cx, yBot + 0.15, cz, [
        [0.24, 0.0, 0.45], [0.20, 0.14, 0.68], [0.40, 0.28, 0.82],
        [0.44, 0.58, 0.90], [0.50, 0.66, 0.95], [0.38, 0.62, 0.70]
      ], 12, 1, 0.86, 0.88, 0.92, 0.0, true, yaw);
      this.pushLathe(cx, yBot + 0.74, cz, [[0.36, 0.0, 0.55], [0.02, 0.03, 0.65]], 10, 6, 0.18, 0.15, 0.12, 0.0, true);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TWO_PI + (rand ? rand() * 0.4 : 0.2);
        const rr = i === 0 ? 0.02 : (0.16 + (i % 2) * 0.08);
        this.pushWhiteRose(cx + Math.cos(a) * rr, yBot + 0.96 + (i === 0 ? 0.08 : 0.0), cz + Math.sin(a) * rr, 0.74 + (i % 2) * 0.12, a, 0.24 * Math.sin(a), -0.24 * Math.cos(a));
      }
    }

    // Organic Multi-Level Branching Gothic Tree (twisted 8-sided trunks -> curved 5-seg boughs -> 4-seg branches -> tertiary twigs!)
    pushGothicTree(cx, yBot, cz, seed, scale = 1.0, isWillow = false, perches = null, colliders = null) {
      const rand = mulberry32(seed);
      const trunkH = (4.8 + rand() * 2.5) * scale;
      const leanX = (rand() - 0.5) * 1.25 * scale;
      const leanZ = (rand() - 0.5) * 1.25 * scale;
      const twistPh = rand() * TWO_PI;
      const baseR = (0.46 + rand() * 0.18) * scale;

      // 6-point sinuous gnarled trunk with flared buttress collar
      const trunkPts = [];
      const trunkRads = [baseR * 1.64, baseR * 1.06, baseR * 0.80, baseR * 0.62, baseR * 0.46, baseR * 0.28];
      for (let k = 0; k < 6; k++) {
        const t = k / 5;
        const gnarl = Math.sin(t * Math.PI * 1.65 + twistPh) * 0.28 * scale * Math.sin(t * Math.PI);
        trunkPts.push([
          cx + leanX * Math.pow(t, 1.15) + Math.cos(twistPh + t * 2.4) * gnarl,
          yBot + trunkH * t,
          cz + leanZ * Math.pow(t, 1.15) + Math.sin(twistPh + t * 2.4) * gnarl
        ]);
      }
      this.pushTube(trunkPts, trunkRads, 8, 18, 0.24, 0.78, 0.42, 0.38, 0.34, 0.0, false, 0.45);

      // 5 curved buttress root flares anchoring cleanly into soil
      for (let rt = 0; rt < 5; rt++) {
        const ra = (rt / 5) * TWO_PI + rand() * 0.55;
        const rLen = (1.05 + rand() * 0.65) * scale;
        const ca = Math.cos(ra), sa = Math.sin(ra);
        const curveSign = (rt % 2 === 0 ? 1 : -1) * 0.22;
        this.pushTube([
          [cx + ca * baseR * 0.42, yBot + 0.66 * scale, cz + sa * baseR * 0.42],
          [cx + ca * rLen * 0.52 - sa * rLen * curveSign, yBot + 0.18 * scale, cz + sa * rLen * 0.52 + ca * rLen * curveSign],
          [cx + ca * rLen, yBot - 0.08, cz + sa * rLen]
        ], [baseR * 0.44, baseR * 0.22, baseR * 0.08], 5, 18, 0.34, 0.22, 0.36, 0.32, 0.28, 0.0, false);
      }

      // 5 curved 5-point primary boughs + staggered curved secondary branches + fine tertiary twigs
      const numBoughs = 5;
      for (let b = 0; b < numBoughs; b++) {
        const startFrac = b < 2 ? (0.58 + rand() * 0.14) : (0.76 + rand() * 0.22);
        const fIdx = Math.min(4, Math.floor(startFrac * 5));
        const fT = startFrac * 5 - fIdx;
        const sx = mix(trunkPts[fIdx][0], trunkPts[fIdx + 1][0], fT);
        const sy = mix(trunkPts[fIdx][1], trunkPts[fIdx + 1][1], fT);
        const sz = mix(trunkPts[fIdx][2], trunkPts[fIdx + 1][2], fT);

        const az = (b / numBoughs) * TWO_PI + (rand() - 0.5) * 0.48;
        const bLen = (3.8 + rand() * 2.2) * scale;
        const elev = isWillow ? (0.42 + rand() * 0.26) : (0.52 + rand() * 0.40);
        const sweepCurve = (rand() - 0.5) * 0.95;
        const dx = Math.cos(az), dz = Math.sin(az), px = -dz, pz = dx;
        const rB = baseR * (0.34 + rand() * 0.08);

        const bPts = [];
        const bRads = [];
        for (let s = 0; s < 5; s++) {
          const t = s / 4;
          const reach = bLen * t;
          const gnarlLat = Math.sin(t * Math.PI * 1.4) * sweepCurve * 0.55 * scale + Math.sin(t * Math.PI * 2.5 + b) * 0.18 * scale;
          const lift = isWillow
            ? bLen * elev * (Math.sin(t * Math.PI * 0.72) * 0.92 - t * t * 0.46)
            : bLen * elev * (t * 0.85 + Math.sin(t * Math.PI) * 0.24);
          bPts.push([sx + dx * reach + px * gnarlLat, sy + lift, sz + dz * reach + pz * gnarlLat]);
          bRads.push(rB * mix(1.0, 0.15, Math.pow(t, 0.85)));
        }
        this.pushTube(bPts, bRads, 6, 18, 0.62, 0.88, 0.38, 0.34, 0.30, 0.0, false, 0.5);

        if (perches && b < 2) perches.push({ x: bPts[2][0], y: bPts[2][1] + rB * 0.4, z: bPts[2][2] });

        // 3 curved 4-point secondary branches staggered along primary bough
        const secStations = [1, 2, 3];
        for (let sb = 0; sb < secStations.length; sb++) {
          const stIdx = secStations[sb];
          const origin = bPts[stIdx];
          const secSign = (sb % 2 === 0 ? 1 : -1) * (b % 2 === 0 ? 1 : -1);
          const tAz = az + secSign * (0.44 + rand() * 0.46);
          const tLen = (2.2 + rand() * 1.4) * scale * (1.0 - sb * 0.14);
          const tDx = Math.cos(tAz), tDz = Math.sin(tAz), tPx = -tDz, tPz = tDx;
          const rS = bRads[stIdx] * 0.72;
          const sPts = [];
          const sRads = [];
          for (let k = 0; k < 4; k++) {
            const ft = k / 3;
            const sLat = Math.sin(ft * Math.PI) * secSign * 0.28 * scale;
            const sY = isWillow
              ? tLen * (0.14 * ft - 0.68 * ft * ft)
              : tLen * (0.42 * ft + Math.sin(ft * Math.PI) * 0.22 + rand() * 0.04 * ft);
            sPts.push([origin[0] + tDx * tLen * ft + tPx * sLat, origin[1] + sY, origin[2] + tDz * tLen * ft + tPz * sLat]);
            sRads.push(Math.max(0.018, rS * mix(1.0, 0.18, ft)));
          }
          this.pushTube(sPts, sRads, 4, 18, 0.74, 0.94, 0.35, 0.31, 0.28, 0.0, false, 0.6);

          // 2 fine curved tertiary fork twigs per secondary branch for delicate lace silhouettes
          for (let tw = 0; tw < 2; tw++) {
            const twOrig = sPts[tw === 0 ? 1 : 2];
            const twAz = tAz + (tw === 0 ? -1 : 1) * (0.42 + rand() * 0.48);
            const twLen = (1.05 + rand() * 0.75) * scale;
            const twDx = Math.cos(twAz), twDz = Math.sin(twAz);
            const twMidY = isWillow ? -twLen * 0.26 : twLen * (0.34 + rand() * 0.22);
            const twEndY = isWillow ? -twLen * 0.78 : twLen * (0.58 + rand() * 0.30);
            const rT = Math.max(0.016, sRads[tw === 0 ? 1 : 2] * 0.68);
            this.pushTube([
              twOrig,
              [twOrig[0] + twDx * twLen * 0.52, twOrig[1] + twMidY, twOrig[2] + twDz * twLen * 0.52],
              [twOrig[0] + twDx * twLen + (rand() - 0.5) * 0.18 * scale, twOrig[1] + twEndY, twOrig[2] + twDz * twLen + (rand() - 0.5) * 0.18 * scale]
            ], [rT, rT * 0.52, Math.max(0.011, rT * 0.16)], 4, 18, 0.80, 0.96, 0.32, 0.29, 0.26, 0.0, false, 0.6);
          }
        }
      }
      if (colliders) colliders.push({ x: cx, z: cz, r: baseR * 1.25 });
    }
  }

  // ==========================================================================
  // 4. HOLLOW BUILDING SHELL ENGINE (EXACT REVEALS + GLASS + WALL COLLIDERS!)
  // ==========================================================================

  // Evaluates exact #36 opening top curve y(u) across [u0, u1]:
  // - 'rect': flat at v1
  // - 'semi': semicircular arch radius r=(u1-u0)/2, springline v1-r, apex v1
  // - 'pointed': equilateral Gothic pointed arch, springline v1 - 0.8660254*w
  // - 'circle': circular Rose Window centered at (uMid, vMid), radius r=(u1-u0)/2
  function evalOpeningCurve(op, segs) {
    const w = op.u1 - op.u0;
    const uMid = 0.5 * (op.u0 + op.u1);
    const r = w * 0.5;
    const ptsTop = [];
    const ptsBot = [];

    if (op.shape === 'rect') {
      ptsTop.push([op.u0, op.v1], [op.u1, op.v1]);
      ptsBot.push([op.u0, op.v0], [op.u1, op.v0]);
      return { ptsTop, ptsBot, springY: op.v1, botSpringY: op.v0 };
    }
    if (op.shape === 'circle') {
      const vMid = 0.5 * (op.v0 + op.v1);
      for (let i = 0; i <= segs; i++) {
        const ang = Math.PI * (1.0 - i / segs); // PI -> 0 (left to right over top)
        ptsTop.push([uMid + Math.cos(ang) * r, vMid + Math.sin(ang) * r]);
        ptsBot.push([uMid + Math.cos(ang) * r, vMid - Math.sin(ang) * r]);
      }
      return { ptsTop, ptsBot, springY: vMid, botSpringY: vMid };
    }
    if (op.shape === 'pointed') {
      // Exact equilateral Gothic pointed arch matching #36:
      // arcs of radius w centered at (u0, springY) and (u1, springY) meeting at (uMid, v1)
      const springY = Math.max(op.v0 + 0.05, op.v1 - 0.8660254 * w);
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        if (t <= 0.5) {
          // Left arc centered at RIGHT jamb (u1, springY), radius w, sweeping from u0 (angle PI) up to uMid (angle 2*PI/3)
          const f = t * 2.0; // 0..1
          const ang = Math.PI - f * (Math.PI / 3.0);
          ptsTop.push([op.u1 + Math.cos(ang) * w, springY + Math.sin(ang) * w]);
        } else {
          // Right arc centered at LEFT jamb (u0, springY), radius w, sweeping from uMid (angle PI/3) down to u1 (angle 0)
          const f = (t - 0.5) * 2.0;
          const ang = (Math.PI / 3.0) * (1.0 - f);
          ptsTop.push([op.u0 + Math.cos(ang) * w, springY + Math.sin(ang) * w]);
        }
      }
      ptsBot.push([op.u0, op.v0], [op.u1, op.v0]);
      return { ptsTop, ptsBot, springY, botSpringY: op.v0 };
    }
    // Default: 'semi' semicircular arch radius r = w/2
    const springY = Math.max(op.v0 + 0.05, op.v1 - r);
    for (let i = 0; i <= segs; i++) {
      const ang = Math.PI * (1.0 - i / segs);
      ptsTop.push([uMid + Math.cos(ang) * r, springY + Math.sin(ang) * r]);
    }
    ptsBot.push([op.u0, op.v0], [op.u1, op.v0]);
    return { ptsTop, ptsBot, springY, botSpringY: op.v0 };
  }

  // Builds ONE complete hollow exterior wall face + full wallThickness reveals + exterior stone trims + glassVerts + wallColliders!
  // face: 'front' (+lz) | 'back' (-lz) | 'right' (+lx) | 'left' (-lx)
  // Verified outward W(u, v, d): +u points RIGHT when looking at the wall from OUTSIDE; d=0 outer -> d=t inner!
  function buildHollowWall(mb, glassMb, b, face, wallLayer, tr, tg, tb, wallColliders) {
    const hw = b.width * 0.5, hd = b.depth * 0.5, t = b.wallThickness, H = b.interiorHeight;
    let halfSpan, W;
    if (face === 'front') {
      halfSpan = hw;
      W = (u, v, d) => buildingLocalToWorld(b, -u, v, hd - d);
    } else if (face === 'back') {
      halfSpan = hw;
      W = (u, v, d) => buildingLocalToWorld(b, u, v, -hd + d);
    } else if (face === 'right') {
      halfSpan = hd;
      W = (u, v, d) => buildingLocalToWorld(b, hw - d, v, u);
    } else {
      halfSpan = hd;
      W = (u, v, d) => buildingLocalToWorld(b, -hw + d, v, -u);
    }

    // Collect openings belonging to this face in wall-local u coordinates!
    const openings = [];
    if (face === 'front' && Array.isArray(b.doors)) {
      for (const dr of b.doors) {
        const uC = -dr.lx; // front wall u = -lx
        openings.push({
          isDoor: true,
          u0: uC - dr.width * 0.5,
          u1: uC + dr.width * 0.5,
          v0: 0.0,
          v1: dr.height,
          shape: dr.archTop ? 'semi' : 'rect',
          stained: false
        });
      }
    }
    if (Array.isArray(b.windows)) {
      for (const wn of b.windows) {
        let match = false, uC = 0;
        if (face === 'front' && wn.nz > 0.5)  { match = true; uC = -wn.lx; }
        if (face === 'back'  && wn.nz < -0.5) { match = true; uC =  wn.lx; }
        if (face === 'right' && wn.nx > 0.5)  { match = true; uC =  wn.lz; }
        if (face === 'left'  && wn.nx < -0.5) { match = true; uC = -wn.lz; }
        if (!match) continue;
        const shape = wn.arch === 'none' ? 'rect' : wn.arch === 'circle' ? 'circle' : (wn.stained ? 'pointed' : 'semi');
        openings.push({
          isDoor: false,
          u0: uC - wn.w * 0.5,
          u1: uC + wn.w * 0.5,
          v0: wn.ly - wn.h * 0.5,
          v1: wn.ly + wn.h * 0.5,
          shape,
          stained: !!wn.stained
        });
      }
    }

    // Group horizontally-overlapping openings into vertical stacks (e.g. Cathedral front door + Rose Window at u = 0!)
    openings.sort((a, bb) => a.u0 - bb.u0 || a.v0 - bb.v0);
    const cols = [];
    for (const op of openings) {
      let placed = false;
      for (const col of cols) {
        if (op.u0 < col.u1 - 0.05 && op.u1 > col.u0 + 0.05) {
          col.u0 = Math.min(col.u0, op.u0);
          col.u1 = Math.max(col.u1, op.u1);
          col.items.push(op);
          placed = true;
          break;
        }
      }
      if (!placed) cols.push({ u0: op.u0, u1: op.u1, items: [op] });
    }
    cols.sort((a, bb) => a.u0 - bb.u0);

    // Wall-base grime & moss vertex-AO gradient (darker 0.28 at ground contact, blending smoothly to 0.90!)
    const wallAO = (v) => {
      if (v <= 0.05) return 0.28;
      if (v < 1.25) return mix(0.32, 0.84, v / 1.25);
      if (v > H - 0.35) return 0.72; // dark crease under cornice!
      return 0.90;
    };

    const wallUvS = (b.kind === 'palazzo') ? 0.32 : 0.26;
    const emitOuterRect = (ua, ub, va, vb) => {
      if (ub - ua < 1e-4 || vb - va < 1e-4) return;
      // Split across grime band at v = 1.15m so wall-base AO gradient renders smoothly!
      if (va < 1.10 && vb > 1.20) {
        emitOuterRect(ua, ub, va, 1.15);
        emitOuterRect(ua, ub, 1.15, vb);
        return;
      }
      const p0 = W(ua, va, 0), p1 = W(ub, va, 0), p2 = W(ub, vb, 0), p3 = W(ua, vb, 0);
      const aoB = wallAO(va), aoT = wallAO(vb);
      const grime = va < 0.15 ? 0.92 : 1.0;
      const su0 = ua * wallUvS, su1 = ub * wallUvS, sv0 = va * wallUvS, sv1 = vb * wallUvS;
      mb.pushQuad(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2],
        wallLayer, aoB, aoB, aoT, aoT, tr * grime, tg * (va < 0.15 ? 0.95 : 1.0), tb * grime, 0.0, wallUvS,
        [su0, sv0, su1, sv0, su1, sv1, su0, sv1]);
    };

    // Emit solid vertical wall strips between opening columns + openings themselves!
    let curU = -halfSpan;
    for (const col of cols) {
      if (col.u0 > curU + 1e-4) emitOuterRect(curU, col.u0, 0.0, H);

      col.items.sort((a, bb) => a.v0 - bb.v0);
      let curV = 0.0;
      for (const op of col.items) {
        if (op.v0 > curV + 1e-4) emitOuterRect(col.u0, col.u1, curV, op.v0);
        // Side cheek fills if this opening is narrower than column span (e.g. door 3.6m below 6.8m Rose Window!)
        if (op.u0 > col.u0 + 1e-4) emitOuterRect(col.u0, op.u0, op.v0, op.v1);
        if (op.u1 < col.u1 - 1e-4) emitOuterRect(op.u1, col.u1, op.v0, op.v1);

        const segs = op.shape === 'rect' ? 1 : (op.shape === 'circle' ? 24 : 14);
        const { ptsTop, ptsBot, springY, botSpringY } = evalOpeningCurve(op, segs);

        // 1. Exterior spandrels filling cleanly between curved arch/circle and bounding box [op.u0..op.u1] x [op.v0..op.v1]
        let archArc = 0.0;
        let outArchArc = 0.0;
        for (let i = 0; i < ptsTop.length - 1; i++) {
          const a = ptsTop[i], bb = ptsTop[i + 1];
          const segL = Math.hypot(bb[0] - a[0], bb[1] - a[1]);
          const p0 = W(a[0], a[1], 0), p1 = W(bb[0], bb[1], 0), p2 = W(bb[0], op.v1, 0), p3 = W(a[0], op.v1, 0);
          mb.pushQuad(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2],
            wallLayer, 0.80, 0.80, 0.88, 0.88, tr, tg, tb, 0.0, wallUvS,
            [a[0] * wallUvS, a[1] * wallUvS, bb[0] * wallUvS, bb[1] * wallUvS, bb[0] * wallUvS, op.v1 * wallUvS, a[0] * wallUvS, op.v1 * wallUvS]);

          // Top curved arch soffit reveal through FULL wallThickness (d = t -> d = 0, facing DOWN/IN into opening!)
          const r0 = W(a[0], a[1], t), r1 = W(bb[0], bb[1], t), r2 = W(bb[0], bb[1], 0), r3 = W(a[0], a[1], 0);
          const sA0 = archArc * wallUvS, sA1 = (archArc + segL) * wallUvS;
          mb.pushQuad(r0[0], r0[1], r0[2], r1[0], r1[1], r1[2], r2[0], r2[1], r2[2], r3[0], r3[1], r3[2],
            wallLayer, 0.36, 0.36, 0.68, 0.68, tr * 0.88, tg * 0.88, tb * 0.90, 0.0, wallUvS,
            [t * wallUvS, sA0, t * wallUvS, sA1, 0.0, sA1, 0.0, sA0]);

          // Exterior decorative projecting stone archivolt band + chamfered reveal lip strictly on d <= 0 (NEVER enters reveal!)
          if (op.shape !== 'rect') {
            const uMid = 0.5 * (op.u0 + op.u1);
            const cY = op.shape === 'circle' ? 0.5 * (op.v0 + op.v1) : springY;
            const d0x = a[0] - uMid, d0y = a[1] - cY, l0 = Math.hypot(d0x, d0y) || 1;
            const d1x = bb[0] - uMid, d1y = bb[1] - cY, l1 = Math.hypot(d1x, d1y) || 1;
            const pad = op.shape === 'circle' ? 0.32 : 0.16;
            const mOut = -0.095, bev = 0.032; // proud OUTSIDE d=0 with crisp chamfer!
            const aBevSpan = Math.hypot(bev, -mOut) * wallUvS;
            const aRetSpan = -mOut * wallUvS;
            const a0x = a[0] + (d0x / l0) * bev, a0y = a[1] + (d0y / l0) * bev;
            const a1x = bb[0] + (d1x / l1) * bev, a1y = bb[1] + (d1y / l1) * bev;
            const o0x = a[0] + (d0x / l0) * pad, o0y = a[1] + (d0y / l0) * pad;
            const o1x = bb[0] + (d1x / l1) * pad, o1y = bb[1] + (d1y / l1) * pad;
            const outSegL = Math.hypot(o1x - o0x, o1y - o0y);
            const sOut0 = outArchArc * wallUvS, sOut1 = (outArchArc + outSegL) * wallUvS;
            outArchArc += outSegL;
            const m0 = W(a0x, a0y, mOut), m1 = W(a1x, a1y, mOut), m2 = W(o1x, o1y, mOut), m3 = W(o0x, o0y, mOut);
            mb.pushQuad(m0[0], m0[1], m0[2], m1[0], m1[1], m1[2], m2[0], m2[1], m2[2], m3[0], m3[1], m3[2],
              wallLayer, 0.78, 0.78, 0.92, 0.92, tr * 1.07, tg * 1.07, tb * 1.09, 0.0, wallUvS,
              [a0x * wallUvS, a0y * wallUvS, a1x * wallUvS, a1y * wallUvS, o1x * wallUvS, o1y * wallUvS, o0x * wallUvS, o0y * wallUvS]);
            // Chamfered inner archivolt return (d = mOut -> d = 0)
            const c0 = W(a[0], a[1], 0), c1 = W(bb[0], bb[1], 0);
            mb.pushQuad(c0[0], c0[1], c0[2], c1[0], c1[1], c1[2], m1[0], m1[1], m1[2], m0[0], m0[1], m0[2],
              wallLayer, 0.68, 0.68, 0.86, 0.86, tr * 0.98, tg * 0.98, tb * 1.0, 0.0, wallUvS,
              [sA0, 0.0, sA1, 0.0, sA1, aBevSpan, sA0, aBevSpan]);
            // Outer archivolt return (d = mOut -> d = 0) with uniform world-metric UVs
            const co0 = W(o0x, o0y, 0), co1 = W(o1x, o1y, 0);
            mb.pushQuad(m3[0], m3[1], m3[2], m2[0], m2[1], m2[2], co1[0], co1[1], co1[2], co0[0], co0[1], co0[2],
              wallLayer, 0.82, 0.82, 0.64, 0.64, tr * 0.94, tg * 0.94, tb * 0.96, 0.0, wallUvS,
              [sOut0, 0.0, sOut1, 0.0, sOut1, aRetSpan, sOut0, aRetSpan]);
          }
          archArc += segL;
        }

        // Bottom curved spandrel & reveal for circular Rose Window!
        if (op.shape === 'circle') {
          let botArc = 0.0;
          for (let i = 0; i < ptsBot.length - 1; i++) {
            const a = ptsBot[i], bb = ptsBot[i + 1];
            const segL = Math.hypot(bb[0] - a[0], bb[1] - a[1]);
            const p0 = W(a[0], op.v0, 0), p1 = W(bb[0], op.v0, 0), p2 = W(bb[0], bb[1], 0), p3 = W(a[0], a[1], 0);
            mb.pushQuad(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2],
              wallLayer, 0.84, 0.84, 0.78, 0.78, tr, tg, tb, 0.0, wallUvS,
              [a[0] * wallUvS, op.v0 * wallUvS, bb[0] * wallUvS, op.v0 * wallUvS, bb[0] * wallUvS, bb[1] * wallUvS, a[0] * wallUvS, a[1] * wallUvS]);
            // Bottom inner circular soffit reveal facing UP into circle!
            const r0 = W(a[0], a[1], 0), r1 = W(bb[0], bb[1], 0), r2 = W(bb[0], bb[1], t), r3 = W(a[0], a[1], t);
            const sB0 = botArc * wallUvS, sB1 = (botArc + segL) * wallUvS;
            mb.pushQuad(r0[0], r0[1], r0[2], r1[0], r1[1], r1[2], r2[0], r2[1], r2[2], r3[0], r3[1], r3[2],
              wallLayer, 0.68, 0.68, 0.40, 0.40, tr * 0.88, tg * 0.88, tb * 0.90, 0.0, wallUvS,
              [sB0, 0.0, sB1, 0.0, sB1, t * wallUvS, sB0, t * wallUvS]);
            botArc += segL;
          }
        } else {
          // 2. Vertical Left & Right Reveal Jambs through exact wallThickness (d = 0..t) with proportional wall-aligned UVs & stone chamfers!
          if (springY > op.v0 + 0.01) {
            const sv0 = op.v0 * wallUvS, sv1 = springY * wallUvS, sdT = t * wallUvS;
            // Left jamb (u = op.u0, normal +u into opening: d=0 -> d=t -> springY -> d=0)
            const lj0 = W(op.u0, op.v0, 0), lj1 = W(op.u0, op.v0, t), lj2 = W(op.u0, springY, t), lj3 = W(op.u0, springY, 0);
            mb.pushQuad(lj0[0], lj0[1], lj0[2], lj1[0], lj1[1], lj1[2], lj2[0], lj2[1], lj2[2], lj3[0], lj3[1], lj3[2],
              wallLayer, 0.56, 0.36, 0.42, 0.72, tr * 0.88, tg * 0.88, tb * 0.90, 0.0, wallUvS,
              [0.0, sv0, sdT, sv0, sdT, sv1, 0.0, sv1]);
            // Right jamb (u = op.u1, normal -u into opening: d=t -> d=0 -> springY -> d=t)
            const rj0 = W(op.u1, op.v0, t), rj1 = W(op.u1, op.v0, 0), rj2 = W(op.u1, springY, 0), rj3 = W(op.u1, springY, t);
            mb.pushQuad(rj0[0], rj0[1], rj0[2], rj1[0], rj1[1], rj1[2], rj2[0], rj2[1], rj2[2], rj3[0], rj3[1], rj3[2],
              wallLayer, 0.36, 0.56, 0.72, 0.42, tr * 0.88, tg * 0.88, tb * 0.90, 0.0, wallUvS,
              [sdT, sv0, 0.0, sv0, 0.0, sv1, sdT, sv1]);

            // Exterior jamb surround pilaster trim with chamfered stone bevels strictly outside d <= 0 (clear of reveal!)
            const jPad = 0.145, mOut = -0.09, jBev = 0.028;
            const jBevSpan = Math.hypot(jBev, -mOut) * wallUvS;
            const jRetSpan = -mOut * wallUvS;
            const suL0 = (op.u0 - jPad) * wallUvS, suL1 = (op.u0 - jBev) * wallUvS;
            const el0 = W(op.u0 - jPad, op.v0, mOut), el1 = W(op.u0 - jBev, op.v0, mOut), el2 = W(op.u0 - jBev, springY, mOut), el3 = W(op.u0 - jPad, springY, mOut);
            mb.pushQuad(el0[0], el0[1], el0[2], el1[0], el1[1], el1[2], el2[0], el2[1], el2[2], el3[0], el3[1], el3[2],
              wallLayer, 0.48, 0.58, 0.86, 0.84, tr * 1.05, tg * 1.05, tb * 1.07, 0.0, wallUvS,
              [suL0, sv0, suL1, sv0, suL1, sv1, suL0, sv1]);
            // Left pilaster inner chamfered stone bevel + outer return (proportional world-metric UVs!)
            const cl0 = W(op.u0, op.v0, 0), cl3 = W(op.u0, springY, 0);
            mb.pushQuad(el1[0], el1[1], el1[2], cl0[0], cl0[1], cl0[2], cl3[0], cl3[1], cl3[2], el2[0], el2[1], el2[2],
              wallLayer, 0.58, 0.64, 0.88, 0.84, tr * 0.98, tg * 0.98, tb * 1.00, 0.0, wallUvS,
              [suL1, sv0, suL1 + jBevSpan, sv0, suL1 + jBevSpan, sv1, suL1, sv1]);
            const ol0 = W(op.u0 - jPad, op.v0, 0), ol3 = W(op.u0 - jPad, springY, 0);
            mb.pushQuad(ol0[0], ol0[1], ol0[2], el0[0], el0[1], el0[2], el3[0], el3[1], el3[2], ol3[0], ol3[1], ol3[2],
              wallLayer, 0.42, 0.50, 0.78, 0.72, tr * 0.94, tg * 0.94, tb * 0.96, 0.0, wallUvS,
              [0.0, sv0, jRetSpan, sv0, jRetSpan, sv1, 0.0, sv1]);

            const suR1 = (op.u1 + jBev) * wallUvS, suR2 = (op.u1 + jPad) * wallUvS;
            const er0 = W(op.u1 + jBev, op.v0, mOut), er1 = W(op.u1 + jPad, op.v0, mOut), er2 = W(op.u1 + jPad, springY, mOut), er3 = W(op.u1 + jBev, springY, mOut);
            mb.pushQuad(er0[0], er0[1], er0[2], er1[0], er1[1], er1[2], er2[0], er2[1], er2[2], er3[0], er3[1], er3[2],
              wallLayer, 0.58, 0.48, 0.84, 0.86, tr * 1.05, tg * 1.05, tb * 1.07, 0.0, wallUvS,
              [suR1, sv0, suR2, sv0, suR2, sv1, suR1, sv1]);
            // Right pilaster inner chamfered stone bevel + outer return (proportional world-metric UVs!)
            const cr0 = W(op.u1, op.v0, 0), cr3 = W(op.u1, springY, 0);
            mb.pushQuad(cr0[0], cr0[1], cr0[2], er0[0], er0[1], er0[2], er3[0], er3[1], er3[2], cr3[0], cr3[1], cr3[2],
              wallLayer, 0.64, 0.58, 0.84, 0.88, tr * 0.98, tg * 0.98, tb * 1.00, 0.0, wallUvS,
              [suR1 - jBevSpan, sv0, suR1, sv0, suR1, sv1, suR1 - jBevSpan, sv1]);
            const or0 = W(op.u1 + jPad, op.v0, 0), or3 = W(op.u1 + jPad, springY, 0);
            mb.pushQuad(er1[0], er1[1], er1[2], or0[0], or0[1], or0[2], or3[0], or3[1], or3[2], er2[0], er2[1], er2[2],
              wallLayer, 0.50, 0.42, 0.72, 0.78, tr * 0.94, tg * 0.94, tb * 0.96, 0.0, wallUvS,
              [jRetSpan, sv0, 0.0, sv0, 0.0, sv1, jRetSpan, sv1]);
          }

          // 3. Bottom Sill Reveal + Full 3D Bevelled Stone Windowsill with Rainwater Wash, Drip Lip, Corbels & Head Drip-Mold!
          if (!op.isDoor) {
            const s0 = W(op.u0, op.v0, 0), s1 = W(op.u1, op.v0, 0), s2 = W(op.u1, op.v0, t), s3 = W(op.u0, op.v0, t);
            mb.pushQuad(s0[0], s0[1], s0[2], s1[0], s1[1], s1[2], s2[0], s2[1], s2[2], s3[0], s3[1], s3[2],
              wallLayer, 0.78, 0.78, 0.50, 0.50, tr * 0.96, tg * 0.96, tb * 0.98, 0.0, wallUvS,
              [op.u0 * wallUvS, 0, op.u1 * wallUvS, 0, op.u1 * wallUvS, t * wallUvS, op.u0 * wallUvS, t * wallUvS]);

            // Full 3D bevelled projecting stone windowsill (sloped rain wash + bullnose lip + recessed drip throat + end returns!)
            const su0 = op.u0 - 0.18, su1 = op.u1 + 0.18;
            const dLip = -0.165, dBev = -0.145, dWall = -0.004;
            const yTopW = op.v0 - 0.002, yTopF = op.v0 - 0.020, yMidF = op.v0 - 0.095, yBotF = op.v0 - 0.125;
            const wA0 = W(su0, yTopW, dWall), wA1 = W(su1, yTopW, dWall);
            const wB0 = W(su0, yTopF, dLip),  wB1 = W(su1, yTopF, dLip);
            const wC0 = W(su0, yMidF, dLip),  wC1 = W(su1, yMidF, dLip);
            const wD0 = W(su0, yBotF, dBev),  wD1 = W(su1, yBotF, dBev);
            const wE0 = W(su0, yBotF, dWall), wE1 = W(su1, yBotF, dWall);
            // Sloped weathering top (+v)
            mb.pushQuad(wB0[0], wB0[1], wB0[2], wB1[0], wB1[1], wB1[2], wA1[0], wA1[1], wA1[2], wA0[0], wA0[1], wA0[2],
              wallLayer, 0.90, 0.90, 0.74, 0.74, tr * 1.10, tg * 1.10, tb * 1.11, 0.0, wallUvS);
            // Crisp vertical front fascia (-d)
            mb.pushQuad(wC0[0], wC0[1], wC0[2], wC1[0], wC1[1], wC1[2], wB1[0], wB1[1], wB1[2], wB0[0], wB0[1], wB0[2],
              wallLayer, 0.68, 0.68, 0.92, 0.92, tr * 1.08, tg * 1.08, tb * 1.09, 0.0, wallUvS);
            // Chamfered lower drip bevel (-d/-v)
            mb.pushQuad(wD0[0], wD0[1], wD0[2], wD1[0], wD1[1], wD1[2], wC1[0], wC1[1], wC1[2], wC0[0], wC0[1], wC0[2],
              wallLayer, 0.44, 0.44, 0.66, 0.66, tr * 0.96, tg * 0.96, tb * 0.98, 0.0, wallUvS);
            // Recessed under-sill drip throat (-v)
            mb.pushQuad(wE0[0], wE0[1], wE0[2], wE1[0], wE1[1], wE1[2], wD1[0], wD1[1], wD1[2], wD0[0], wD0[1], wD0[2],
              wallLayer, 0.30, 0.30, 0.40, 0.40, tr * 0.86, tg * 0.86, tb * 0.88, 0.0, wallUvS);
            // Left & right stone sill end-return caps (-u and +u)
            mb.pushQuad(wE0[0], wE0[1], wE0[2], wC0[0], wC0[1], wC0[2], wB0[0], wB0[1], wB0[2], wA0[0], wA0[1], wA0[2],
              wallLayer, 0.48, 0.62, 0.86, 0.72, tr * 0.98, tg * 0.98, tb * 1.00, 0.0, wallUvS);
            mb.pushQuad(wC1[0], wC1[1], wC1[2], wE1[0], wE1[1], wE1[2], wA1[0], wA1[1], wA1[2], wB1[0], wB1[1], wB1[2],
              wallLayer, 0.62, 0.48, 0.72, 0.86, tr * 0.98, tg * 0.98, tb * 1.00, 0.0, wallUvS);

            // Paired carved stone sill corbel consoles beneath elevated ground-floor windows
            if (op.v0 >= 0.45 && b.kind !== 'conservatory') {
              for (const cu of [op.u0 - 0.03, op.u1 + 0.03]) {
                const c0 = cu - 0.075, c1 = cu + 0.075;
                const cyT = yBotF - 0.002, cyB = yBotF - 0.20, cdT = -0.125, cdB = -0.055;
                const pFT0 = W(c0, cyT, cdT), pFT1 = W(c1, cyT, cdT), pFB0 = W(c0, cyB, cdB), pFB1 = W(c1, cyB, cdB);
                const pWT0 = W(c0, cyT, dWall), pWT1 = W(c1, cyT, dWall), pWB0 = W(c0, cyB, dWall), pWB1 = W(c1, cyB, dWall);
                // Sloped corbel front face (-d)
                mb.pushQuad(pFB0[0], pFB0[1], pFB0[2], pFB1[0], pFB1[1], pFB1[2], pFT1[0], pFT1[1], pFT1[2], pFT0[0], pFT0[1], pFT0[2],
                  wallLayer, 0.48, 0.48, 0.76, 0.76, tr * 1.02, tg * 1.02, tb * 1.04, 0.0, wallUvS);
                // Left & right corbel cheeks (-u and +u)
                mb.pushQuad(pWB0[0], pWB0[1], pWB0[2], pFB0[0], pFB0[1], pFB0[2], pFT0[0], pFT0[1], pFT0[2], pWT0[0], pWT0[1], pWT0[2],
                  wallLayer, 0.42, 0.50, 0.72, 0.56, tr * 0.94, tg * 0.94, tb * 0.96, 0.0, wallUvS);
                mb.pushQuad(pFB1[0], pFB1[1], pFB1[2], pWB1[0], pWB1[1], pWB1[2], pWT1[0], pWT1[1], pWT1[2], pFT1[0], pFT1[1], pFT1[2],
                  wallLayer, 0.50, 0.42, 0.56, 0.72, tr * 0.94, tg * 0.94, tb * 0.96, 0.0, wallUvS);
              }
            }

            // Sculpted projecting stone window drip-mold (label hood-mold) + horizontal label-stops (non-conservatory masonry)
            if (b.kind !== 'conservatory' && ptsTop.length >= 2) {
              const uMidD = 0.5 * (op.u0 + op.u1);
              const dM = -0.145;
              if (op.shape === 'rect') {
                // Chamfered horizontal stone lintel drip-hood crowning rectangular windows
                const lu0 = op.u0 - 0.22, lu1 = op.u1 + 0.22;
                const ly0 = op.v1 + 0.04, ly1 = op.v1 + 0.18, lyTop = op.v1 + 0.22;
                const lF0 = W(lu0, ly0, dM), lF1 = W(lu1, ly0, dM), lF2 = W(lu1, ly1, dM), lF3 = W(lu0, ly1, dM);
                const lW2 = W(lu1, lyTop, dWall), lW3 = W(lu0, lyTop, dWall), lW0 = W(lu0, ly0, dWall), lW1 = W(lu1, ly0, dWall);
                mb.pushQuad(lF0[0], lF0[1], lF0[2], lF1[0], lF1[1], lF1[2], lF2[0], lF2[1], lF2[2], lF3[0], lF3[1], lF3[2], wallLayer, 0.64, 0.64, 0.94, 0.94, tr * 1.10, tg * 1.10, tb * 1.12, 0.0, wallUvS);
                mb.pushQuad(lF3[0], lF3[1], lF3[2], lF2[0], lF2[1], lF2[2], lW2[0], lW2[1], lW2[2], lW3[0], lW3[1], lW3[2], wallLayer, 0.92, 0.92, 0.76, 0.76, tr * 1.08, tg * 1.08, tb * 1.10, 0.0, wallUvS);
                mb.pushQuad(lW0[0], lW0[1], lW0[2], lW1[0], lW1[1], lW1[2], lF1[0], lF1[1], lF1[2], lF0[0], lF0[1], lF0[2], wallLayer, 0.34, 0.34, 0.44, 0.44, tr * 0.88, tg * 0.88, tb * 0.90, 0.0, wallUvS);
                mb.pushQuad(lW0[0], lW0[1], lW0[2], lF0[0], lF0[1], lF0[2], lF3[0], lF3[1], lF3[2], lW3[0], lW3[1], lW3[2], wallLayer, 0.48, 0.60, 0.84, 0.72, tr * 0.98, tg * 0.98, tb * 1.00, 0.0, wallUvS);
                mb.pushQuad(lF1[0], lF1[1], lF1[2], lW1[0], lW1[1], lW1[2], lW2[0], lW2[1], lW2[2], lF2[0], lF2[1], lF2[2], wallLayer, 0.60, 0.48, 0.72, 0.84, tr * 0.98, tg * 0.98, tb * 1.00, 0.0, wallUvS);
              } else {
                // Curved arched Gothic/Venetian stone drip-mold tracing arch head + horizontal stone label-stops at springline!
                const hoodPts = [];
                hoodPts.push(W(op.u0 - 0.30, springY, dM * 0.82));
                for (let hi = 0; hi < ptsTop.length; hi++) {
                  const dxH = ptsTop[hi][0] - uMidD, dyH = ptsTop[hi][1] - springY;
                  const dlH = Math.hypot(dxH, dyH) || 1.0;
                  hoodPts.push(W(ptsTop[hi][0] + (dxH / dlH) * 0.185, ptsTop[hi][1] + (dyH / dlH) * 0.185, dM * 0.82));
                }
                hoodPts.push(W(op.u1 + 0.30, springY, dM * 0.82));
                mb.pushTube(hoodPts, hoodPts.map(() => 0.056), 5, wallLayer, 0.62, 0.94, tr * 1.10, tg * 1.10, tb * 1.12, 0.0, true, wallUvS);
              }
            }
          } else {
            // Curved stone doorway drip-mold hood-arch with label-stops above non-conservatory arched portals
            if (b.kind !== 'conservatory' && b.kind !== 'cathedral' && op.shape !== 'rect' && ptsTop.length >= 2) {
              const uMidD = 0.5 * (op.u0 + op.u1);
              const hoodPts = [];
              hoodPts.push(W(op.u0 - 0.32, springY, -0.12));
              for (let hi = 0; hi < ptsTop.length; hi++) {
                const dxH = ptsTop[hi][0] - uMidD, dyH = ptsTop[hi][1] - springY;
                const dlH = Math.hypot(dxH, dyH) || 1.0;
                hoodPts.push(W(ptsTop[hi][0] + (dxH / dlH) * 0.19, ptsTop[hi][1] + (dyH / dlH) * 0.19, -0.12));
              }
              hoodPts.push(W(op.u1 + 0.32, springY, -0.12));
              mb.pushTube(hoodPts, hoodPts.map(() => 0.062), 5, wallLayer, 0.66, 0.96, tr * 1.10, tg * 1.10, tb * 1.12, 0.0, true, wallUvS);
            }
            // Full-depth (d = 0..t) dressed granite/marble doorway threshold sill slab at y = [-0.18, -0.002] (zero Z-fighting with interiors.js trim, zero threshold gap!)
            const ty0 = op.v0 - 0.18, ty1 = op.v0 - 0.002;
            const tLayer = (b.kind === 'cathedral' || b.kind === 'mausoleum' || b.kind === 'conservatory') ? 5 : 1;
            const tR = tLayer === 5 ? 0.86 : 0.82, tG = tLayer === 5 ? 0.87 : 0.84, tB = tLayer === 5 ? 0.90 : 0.88;
            const st0 = W(op.u0, ty1, 0), st1 = W(op.u1, ty1, 0), st2 = W(op.u1, ty1, t), st3 = W(op.u0, ty1, t);
            const sb0 = W(op.u0, ty0, 0), sb1 = W(op.u1, ty0, 0), sb2 = W(op.u1, ty0, t), sb3 = W(op.u0, ty0, t);
            mb.pushQuad(st0[0], st0[1], st0[2], st1[0], st1[1], st1[2], st2[0], st2[1], st2[2], st3[0], st3[1], st3[2],
              tLayer, 0.86, 0.86, 0.74, 0.74, tR, tG, tB, 0.0, 0.36);
            mb.pushQuad(sb0[0], sb0[1], sb0[2], sb1[0], sb1[1], sb1[2], st1[0], st1[1], st1[2], st0[0], st0[1], st0[2],
              tLayer, 0.52, 0.52, 0.84, 0.84, tR * 0.92, tG * 0.92, tB * 0.94, 0.0, 0.36);
            mb.pushQuad(sb2[0], sb2[1], sb2[2], sb3[0], sb3[1], sb3[2], st3[0], st3[1], st3[2], st2[0], st2[1], st2[2],
              tLayer, 0.48, 0.48, 0.74, 0.74, tR * 0.88, tG * 0.88, tB * 0.90, 0.0, 0.36);
          }
        }

        // 4. REAL SEE-THROUGH WINDOW GLASS IN glassVerts AT REVEAL MID-PLANE + SCULPTED GOTHIC TRACERY / MULLIONS!
        // Round 10.1: Route guardhouse arched window exterior through L3 interior-mapped path (single-sided outward CCW ->
        // photoreal dark reflective / warm 2600K parallax glass from outside, 100% unobstructed view out from inside!),
        // and darken all other non-stained glassMb panes (gem = 0.0, dark smoked glass -> zero bright white frosted rain sheen!).
        if (!op.isDoor && glassMb) {
          const isGuardhouseWin = (!op.stained && b.id === 'city_gate_guardhouse');
          const gd = op.stained ? t * 0.58 : t * 0.5;
          const gr = op.stained ? 0.36 : 0.04;
          const gg = op.stained ? 0.54 : 0.05;
          const gb = op.stained ? 0.96 : 0.07;
          const gem = op.stained ? 0.56 : 0.0;
          const gLayer = op.stained ? 3 : 4;

          if (op.shape === 'circle') {
            // Deep jewel-toned Cathedral Rose Window stained glass (inner + outer rings, em = 0.58) + proud 3D dark Gothic stone tracery & hub!
            const uMid = 0.5 * (op.u0 + op.u1), vMid = 0.5 * (op.v0 + op.v1), rad = (op.u1 - op.u0) * 0.5;
            const rosePalette = [
              [0.64, 0.05, 0.10], // deep Ruby Crimson
              [0.06, 0.17, 0.66], // deep Chartres Sapphire
              [0.68, 0.34, 0.05]  // deep Burnt Amber
            ];
            for (let i = 0; i < 16; i++) {
              const a0 = (i / 16) * TWO_PI, a1 = ((i + 1) / 16) * TWO_PI;
              const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
              // Inner stained glass ring (0.18..0.52 * rad)
              const pI0 = W(uMid + c0 * rad * 0.18, vMid + s0 * rad * 0.18, gd);
              const pI1 = W(uMid + c1 * rad * 0.18, vMid + s1 * rad * 0.18, gd);
              const pM0 = W(uMid + c0 * rad * 0.52, vMid + s0 * rad * 0.52, gd);
              const pM1 = W(uMid + c1 * rad * 0.52, vMid + s1 * rad * 0.52, gd);
              const pO0 = W(uMid + c0 * rad, vMid + s0 * rad, gd);
              const pO1 = W(uMid + c1 * rad, vMid + s1 * rad, gd);
              const ic = rosePalette[i % 3];
              const oc = rosePalette[(i + 1) % 3];
              const uvIn = [
                0.5 + c0 * 0.09, 0.5 + s0 * 0.09,
                0.5 + c1 * 0.09, 0.5 + s1 * 0.09,
                0.5 + c1 * 0.25, 0.5 + s1 * 0.25,
                0.5 + c0 * 0.25, 0.5 + s0 * 0.25
              ];
              const uvOut = [
                0.5 + c0 * 0.25, 0.5 + s0 * 0.25,
                0.5 + c1 * 0.25, 0.5 + s1 * 0.25,
                0.5 + c1 * 0.48, 0.5 + s1 * 0.48,
                0.5 + c0 * 0.48, 0.5 + s0 * 0.48
              ];
              glassMb.pushQuad(pI0[0], pI0[1], pI0[2], pI1[0], pI1[1], pI1[2], pM1[0], pM1[1], pM1[2], pM0[0], pM0[1], pM0[2],
                3, 0.92, 0.92, 0.96, 0.96, ic[0], ic[1], ic[2], 0.58, 0.55, uvIn);
              glassMb.pushQuad(pI1[0], pI1[1], pI1[2], pI0[0], pI0[1], pI0[2], pM0[0], pM0[1], pM0[2], pM1[0], pM1[1], pM1[2],
                3, 0.92, 0.92, 0.96, 0.96, ic[0], ic[1], ic[2], 0.58, 0.55, uvIn);
              glassMb.pushQuad(pM0[0], pM0[1], pM0[2], pM1[0], pM1[1], pM1[2], pO1[0], pO1[1], pO1[2], pO0[0], pO0[1], pO0[2],
                3, 0.94, 0.94, 0.98, 0.98, oc[0], oc[1], oc[2], 0.58, 0.55, uvOut);
              glassMb.pushQuad(pM1[0], pM1[1], pM1[2], pM0[0], pM0[1], pM0[2], pO0[0], pO0[1], pO0[2], pO1[0], pO1[1], pO1[2],
                3, 0.94, 0.94, 0.98, 0.98, oc[0], oc[1], oc[2], 0.58, 0.55, uvOut);
            }

            // Proud 3D Dark Gothic Charcoal-Limestone Tracery (tracD well clear in front of glass plane)
            const tracD = Math.min(0.18, gd - 0.28);
            const stR = tr * 0.38, stG = tg * 0.38, stB = tb * 0.42;

            // Solid 3D Central Stone Hub Medallion (rHub = rad * 0.18) with sculpted rosette + chamfered front boss
            const rHub = rad * 0.18;
            const rBoss = rHub * 0.54;
            const hubCenterFront = W(uMid, vMid, tracD - 0.06);
            const hubCenterBack = W(uMid, vMid, tracD + 0.08);
            for (let i = 0; i < 16; i++) {
              const a0 = (i / 16) * TWO_PI, a1 = ((i + 1) / 16) * TWO_PI;
              const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
              const bF0 = W(uMid + c0 * rBoss, vMid + s0 * rBoss, tracD - 0.025);
              const bF1 = W(uMid + c1 * rBoss, vMid + s1 * rBoss, tracD - 0.025);
              const hF0 = W(uMid + c0 * rHub, vMid + s0 * rHub, tracD + 0.005);
              const hF1 = W(uMid + c1 * rHub, vMid + s1 * rHub, tracD + 0.005);
              const hB0 = W(uMid + c0 * rHub, vMid + s0 * rHub, tracD + 0.08);
              const hB1 = W(uMid + c1 * rHub, vMid + s1 * rHub, tracD + 0.08);
              const rosTone = (i % 2 === 0) ? 1.04 : 0.90;
              // Chamfered front boss cone & outer sculpted rosette ring
              mb.pushTri(hubCenterFront[0], hubCenterFront[1], hubCenterFront[2], bF0[0], bF0[1], bF0[2], bF1[0], bF1[1], bF1[2],
                0.5, 0.5, 0.5 + c0 * 0.25, 0.5 + s0 * 0.25, 0.5 + c1 * 0.25, 0.5 + s1 * 0.25,
                wallLayer, 0.78, 0.68, 0.68, stR * 1.06, stG * 1.06, stB * 1.06, 0.0);
              mb.pushQuad(bF0[0], bF0[1], bF0[2], hF0[0], hF0[1], hF0[2], hF1[0], hF1[1], hF1[2], bF1[0], bF1[1], bF1[2],
                wallLayer, 0.68, 0.58, 0.58, 0.68, stR * rosTone, stG * rosTone, stB * rosTone, 0.0, 0.40);
              // Medallion cylindrical side wall & rear cap
              mb.pushQuad(hF0[0], hF0[1], hF0[2], hB0[0], hB0[1], hB0[2], hB1[0], hB1[1], hB1[2], hF1[0], hF1[1], hF1[2],
                wallLayer, 0.62, 0.55, 0.55, 0.62, stR * 0.88, stG * 0.88, stB * 0.90, 0.0, 0.40);
              mb.pushTri(hubCenterBack[0], hubCenterBack[1], hubCenterBack[2], hB1[0], hB1[1], hB1[2], hB0[0], hB0[1], hB0[2],
                0.5, 0.5, 0.5 + c1 * 0.4, 0.5 + s1 * 0.4, 0.5 + c0 * 0.4, 0.5 + s0 * 0.4,
                wallLayer, 0.55, 0.55, 0.55, stR * 0.85, stG * 0.85, stB * 0.88, 0.0);
            }

            // 3 Concentric Molded Stone Tracery Rings (0.22 hub collar, 0.52 mid ring, 0.80 outer ring)
            for (const [ringFrac, ringTubeR] of [
              [0.22, Math.max(0.10, rad * 0.032)],
              [0.52, Math.max(0.115, rad * 0.036)],
              [0.80, Math.max(0.135, rad * 0.040)]
            ]) {
              const rrRing = rad * ringFrac;
              const rPts = [], rRads = [];
              for (let i = 0; i <= 32; i++) {
                const a = (i / 32) * TWO_PI;
                rPts.push(W(uMid + Math.cos(a) * rrRing, vMid + Math.sin(a) * rrRing, tracD));
                rRads.push(ringTubeR);
              }
              mb.pushTube(rPts, rRads, 8, wallLayer, 0.60, 0.76, stR, stG, stB, 0.0, false);
            }

            // 16 Thick Radial Stone Mullions/Spokes + 16 Outer Pointed Trefoil/Cusp Archlets
            const spokeR0 = Math.max(0.095, rad * 0.030);
            const spokeR1 = Math.max(0.125, rad * 0.038);
            const archR0 = Math.max(0.075, rad * 0.024);
            const archR1 = Math.max(0.090, rad * 0.028);
            for (let sp = 0; sp < 16; sp++) {
              const a = (sp / 16) * TWO_PI;
              mb.pushTube([
                W(uMid + Math.cos(a) * (rad * 0.18), vMid + Math.sin(a) * (rad * 0.18), tracD),
                W(uMid + Math.cos(a) * (rad * 0.99), vMid + Math.sin(a) * (rad * 0.99), tracD)
              ], [spokeR0, spokeR1], 6, wallLayer, 0.58, 0.74, stR, stG, stB, 0.0, false);

              // Pointed Gothic trefoil/cusp archlet between outer spokes (0.80 -> 0.96 -> 0.80 * rad)
              const aN = ((sp + 1) / 16) * TWO_PI;
              const aM = 0.5 * (a + aN);
              const aL = mix(a, aM, 0.42), aR = mix(aN, aM, 0.42);
              mb.pushTube([
                W(uMid + Math.cos(a) * (rad * 0.80), vMid + Math.sin(a) * (rad * 0.80), tracD),
                W(uMid + Math.cos(aL) * (rad * 0.90), vMid + Math.sin(aL) * (rad * 0.90), tracD),
                W(uMid + Math.cos(aM) * (rad * 0.96), vMid + Math.sin(aM) * (rad * 0.96), tracD),
                W(uMid + Math.cos(aR) * (rad * 0.90), vMid + Math.sin(aR) * (rad * 0.90), tracD),
                W(uMid + Math.cos(aN) * (rad * 0.80), vMid + Math.sin(aN) * (rad * 0.80), tracD)
              ], [archR0, archR0 * 1.08, archR1, archR0 * 1.08, archR0], 6, wallLayer, 0.56, 0.76, stR, stG, stB, 0.0, true);

              // Inner trefoil cusp nib descending from petal apex
              mb.pushTube([
                W(uMid + Math.cos(aM) * (rad * 0.95), vMid + Math.sin(aM) * (rad * 0.95), tracD),
                W(uMid + Math.cos(aM) * (rad * 0.86), vMid + Math.sin(aM) * (rad * 0.86), tracD)
              ], [archR0 * 0.78, archR0 * 0.52], 5, wallLayer, 0.55, 0.72, stR * 0.96, stG * 0.96, stB * 0.98, 0.0, true);
            }
          } else {
            // Rectangular base glass + arch fan glass (double-sided in glassVerts; stained lancets get deep jewel-toned bands without bloom washout!)
            if (op.stained) {
              const lancetPalette = [
                [0.05, 0.14, 0.54], // deep Chartres Sapphire
                [0.52, 0.05, 0.09], // deep Ruby Crimson
                [0.54, 0.27, 0.04]  // deep Burnt Amber
              ];
              const bands = 3;
              for (let bIdx = 0; bIdx < bands; bIdx++) {
                const bv0 = mix(op.v0, springY, bIdx / bands);
                const bv1 = mix(op.v0, springY, (bIdx + 1) / bands);
                const jc = lancetPalette[bIdx % lancetPalette.length];
                const g0 = W(op.u0, bv0, gd), g1 = W(op.u1, bv0, gd), g2 = W(op.u1, bv1, gd), g3 = W(op.u0, bv1, gd);
                glassMb.pushQuad(g0[0], g0[1], g0[2], g1[0], g1[1], g1[2], g2[0], g2[1], g2[2], g3[0], g3[1], g3[2], gLayer, 0.92, 0.92, 0.98, 0.98, jc[0], jc[1], jc[2], gem, 0.55);
                glassMb.pushQuad(g1[0], g1[1], g1[2], g0[0], g0[1], g0[2], g3[0], g3[1], g3[2], g2[0], g2[1], g2[2], gLayer, 0.92, 0.92, 0.98, 0.98, jc[0], jc[1], jc[2], gem, 0.55);
              }
            } else if (isGuardhouseWin) {
              // Route guardhouse arched window exterior through L3 interior-mapped path (em=0.22 <= 0.35, single-sided outward CCW!)
              // Strictly inside wall reveal (d = t*0.52), zero white frosted GLASS_FS pane, transparent from inside looking out!
              const gdL3 = t * 0.52;
              const winSeed = 4018 + (op.u0 < 0 ? 1 : 2);
              const cu = winSeed & 63, cv = (winSeed >> 6) & 63;
              const wSpan = Math.max(0.2, op.u1 - op.u0), hSpan = Math.max(0.2, op.v1 - op.v0);
              const vMidF = clamp(0.02 + ((springY - op.v0) / hSpan) * 0.96, 0.20, 0.80);
              const g0 = W(op.u0, op.v0, gdL3), g1 = W(op.u1, op.v0, gdL3), g2 = W(op.u1, springY, gdL3), g3 = W(op.u0, springY, gdL3);
              mb.pushQuad(g0[0], g0[1], g0[2], g1[0], g1[1], g1[2], g2[0], g2[1], g2[2], g3[0], g3[1], g3[2],
                3, 0.68, 0.68, 0.86, 0.86, 0.92, 0.72, 0.44, 0.22, 1.0,
                [cu + 0.02, cv + 0.02, cu + 0.98, cv + 0.02, cu + 0.98, cv + vMidF, cu + 0.02, cv + vMidF]);
              if (ptsTop.length > 2) {
                const cG = W(0.5 * (op.u0 + op.u1), springY, gdL3);
                for (let i = 0; i < ptsTop.length - 1; i++) {
                  const pA = W(ptsTop[i][0], ptsTop[i][1], gdL3), pB = W(ptsTop[i + 1][0], ptsTop[i + 1][1], gdL3);
                  const uA = cu + 0.02 + ((ptsTop[i][0] - op.u0) / wSpan) * 0.96;
                  const vA = cv + 0.02 + ((ptsTop[i][1] - op.v0) / hSpan) * 0.96;
                  const uB = cu + 0.02 + ((ptsTop[i + 1][0] - op.u0) / wSpan) * 0.96;
                  const vB = cv + 0.02 + ((ptsTop[i + 1][1] - op.v0) / hSpan) * 0.96;
                  mb.pushTri(cG[0], cG[1], cG[2], pB[0], pB[1], pB[2], pA[0], pA[1], pA[2],
                    cu + 0.50, cv + vMidF, uB, vB, uA, vA,
                    3, 0.86, 0.78, 0.78, 0.92, 0.72, 0.44, 0.22);
                }
              }
            } else {
              const g0 = W(op.u0, op.v0, gd), g1 = W(op.u1, op.v0, gd), g2 = W(op.u1, springY, gd), g3 = W(op.u0, springY, gd);
              glassMb.pushQuad(g0[0], g0[1], g0[2], g1[0], g1[1], g1[2], g2[0], g2[1], g2[2], g3[0], g3[1], g3[2], gLayer, 0.92, 0.92, 0.98, 0.98, gr, gg, gb, gem, 0.55);
              glassMb.pushQuad(g1[0], g1[1], g1[2], g0[0], g0[1], g0[2], g3[0], g3[1], g3[2], g2[0], g2[1], g2[2], gLayer, 0.92, 0.92, 0.98, 0.98, gr, gg, gb, gem, 0.55);
            }
            if (!isGuardhouseWin && ptsTop.length > 2) {
              const cG = W(0.5 * (op.u0 + op.u1), springY, gd);
              const archPal = op.stained ? [[0.58, 0.06, 0.11], [0.06, 0.17, 0.62], [0.62, 0.31, 0.05]] : null;
              for (let i = 0; i < ptsTop.length - 1; i++) {
                const pA = W(ptsTop[i][0], ptsTop[i][1], gd), pB = W(ptsTop[i + 1][0], ptsTop[i + 1][1], gd);
                const ac = archPal ? archPal[i % archPal.length] : [gr, gg, gb];
                const aEm = op.stained ? 0.54 : gem;
                glassMb.pushTri(cG[0], cG[1], cG[2], pB[0], pB[1], pB[2], pA[0], pA[1], pA[2], 0.5, 0.5, 1, 1, 0, 1, gLayer, 0.95, 0.92, 0.92, ac[0], ac[1], ac[2], aEm);
                glassMb.pushTri(cG[0], cG[1], cG[2], pA[0], pA[1], pA[2], pB[0], pB[1], pB[2], 0.5, 0.5, 0, 1, 1, 1, gLayer, 0.95, 0.92, 0.92, ac[0], ac[1], ac[2], aEm);
              }
            }
            const uMid = 0.5 * (op.u0 + op.u1), winW = op.u1 - op.u0;
            if (op.stained && op.shape === 'pointed' && winW >= 0.85) {
              // Sculpted 3D dark Gothic stone cusped mullions, pointed sub-arches & upper trefoil/oculus ring!
              const mulZ = Math.min(0.20, gd - 0.20);
              const mlR = tr * 0.42, mlG = tg * 0.42, mlB = tb * 0.46;
              const subSpring = mix(op.v0, springY, 0.88);
              const subApex = mix(springY, op.v1, 0.34);
              // Central dark stone shaft
              mb.pushTube([W(uMid, op.v0, mulZ), W(uMid, subSpring, mulZ)], [0.062, 0.056], 6, wallLayer, 0.56, 0.78, mlR, mlG, mlB, 0.0, false);
              // Twin pointed sub-arch tracery bars (left & right lancet sub-heads)
              for (const sDir of [-1, 1]) {
                const su0 = sDir < 0 ? op.u0 + 0.05 : uMid;
                const su1 = sDir < 0 ? uMid : op.u1 - 0.05;
                const suM = 0.5 * (su0 + su1);
                const subPts = [];
                for (let k = 0; k <= 8; k++) {
                  const f = k / 8;
                  const sx = mix(su0, su1, f);
                  const sy = subSpring + Math.sin(f * Math.PI) * (subApex - subSpring) * 0.95;
                  subPts.push(W(sx, sy, mulZ));
                }
                mb.pushTube(subPts, subPts.map(() => 0.048), 5, wallLayer, 0.58, 0.78, mlR, mlG, mlB, 0.0, true);
                // Cusp nib inside each sub-arch
                mb.pushTube([W(suM - 0.08, subSpring + (subApex - subSpring) * 0.58, mulZ), W(suM, subSpring + (subApex - subSpring) * 0.42, mulZ), W(suM + 0.08, subSpring + (subApex - subSpring) * 0.58, mulZ)], [0.030, 0.038, 0.030], 4, wallLayer, 0.56, 0.76, mlR, mlG, mlB, 0.0, true);
              }
              // Upper Gothic quatrefoil oculus tracery ring in arch head
              const ocY = mix(subApex, op.v1, 0.44);
              const ocR = clamp(Math.min(winW * 0.21, (op.v1 - subApex) * 0.34), 0.14, 0.42);
              const ocPts = [];
              for (let k = 0; k <= 16; k++) {
                const a = (k / 16) * TWO_PI;
                ocPts.push(W(uMid + Math.cos(a) * ocR, ocY + Math.sin(a) * ocR, mulZ));
              }
              mb.pushTube(ocPts, ocPts.map(() => 0.046), 5, wallLayer, 0.58, 0.78, mlR, mlG, mlB, 0.0, false);
              // 4 inner quatrefoil cusp lobes + slender horizontal iron saddle bars
              for (let q = 0; q < 4; q++) {
                const qa = (q / 4) * TWO_PI + Math.PI * 0.25;
                mb.pushTube([W(uMid + Math.cos(qa) * ocR, ocY + Math.sin(qa) * ocR, mulZ), W(uMid + Math.cos(qa) * ocR * 0.46, ocY + Math.sin(qa) * ocR * 0.46, mulZ)], [0.034, 0.024], 4, wallLayer, 0.56, 0.76, mlR, mlG, mlB, 0.0, true);
              }
              for (const fH of [0.33, 0.66]) {
                const vBar = mix(op.v0, subSpring, fH);
                mb.pushTube([W(op.u0 + 0.04, vBar, gd), W(op.u1 - 0.04, vBar, gd)], [0.020, 0.020], 4, 4, 0.60, 0.82, 0.14, 0.16, 0.20, 0.0, false);
              }
            } else {
              // Crisp slender wrought-iron window muntin cross proudly clear in front of glass plane!
              const gdM = isGuardhouseWin ? t * 0.44 : gd;
              const vCross = mix(op.v0, springY, 0.54);
              mb.pushTube([W(uMid, op.v0, gdM), W(uMid, op.v1 - 0.04, gdM)], [0.026, 0.026], 4, 4, 0.62, 0.84, 0.16, 0.18, 0.22, 0.0, false);
              mb.pushTube([W(op.u0, vCross, gdM), W(op.u1, vCross, gdM)], [0.024, 0.024], 4, 4, 0.62, 0.84, 0.16, 0.18, 0.22, 0.0, false);
            }
          }
        }

        curV = op.v1;
      }
      if (curV < H - 1e-4) emitOuterRect(col.u0, col.u1, curV, H);
      curU = col.u1;
    }
    if (curU < halfSpan - 1e-4) emitOuterRect(curU, halfSpan, 0.0, H);

    // 5. EMIT EXACT SOLID WALL COLLIDERS ALONG THIS WALL, LEAVING EXACT DOOR GAPS COMPLETELY OPEN!
    if (wallColliders) {
      const doorGaps = openings.filter(o => o.isDoor).sort((a, bb) => a.u0 - bb.u0);
      let segU = -halfSpan;
      const pushWallSeg = (ua, ub) => {
        if (ub - ua < 0.08) return;
        const pA = W(ua, 0, t * 0.5);
        const pB = W(ub, 0, t * 0.5);
        wallColliders.push({
          ax: pA[0], az: pA[2],
          bx: pB[0], bz: pB[2],
          thick: t,
          y0: b.floorY,
          y1: b.floorY + H
        });
      };
      for (const dg of doorGaps) {
        pushWallSeg(segU, dg.u0);
        segU = Math.max(segU, dg.u1);
      }
      pushWallSeg(segU, halfSpan);
    }
  }

  function buildAllFourHollowWalls(mb, glassMb, b, wallLayer, tr, tg, tb, wallColliders) {
    buildHollowWall(mb, glassMb, b, 'front', wallLayer, tr, tg, tb, wallColliders);
    buildHollowWall(mb, glassMb, b, 'back',  wallLayer, tr, tg, tb, wallColliders);
    buildHollowWall(mb, glassMb, b, 'right', wallLayer, tr, tg, tb, wallColliders);
    buildHollowWall(mb, glassMb, b, 'left',  wallLayer, tr, tg, tb, wallColliders);
  }

  // ==========================================================================
  // 5. ADAPTIVE HIGH-RES TERRAIN BUILDER (FINE 3M CANAL CORRIDOR, ZERO QUAY FLOOD!)
  // ==========================================================================

  function buildTerrainMesh() {
    const mb = new MeshBuilder(520000);
    const g = getTerrainGrid();
    const xs = g.xs, zs = g.zs, hGrid = g.hGrid;
    const nxCount = g.nx, nzCount = g.nz;
    const normX = new Float32Array(nxCount * nzCount);
    const normY = new Float32Array(nxCount * nzCount);
    const normZ = new Float32Array(nxCount * nzCount);

    const eps = 1.0;
    for (let iz = 0; iz < nzCount; iz++) {
      const z = zs[iz];
      for (let ix = 0; ix < nxCount; ix++) {
        const x = xs[ix], idx = iz * nxCount + ix;
        const gx = getTerrainHeight(x - eps, z) - getTerrainHeight(x + eps, z);
        const gy = 2.0 * eps;
        const gz = getTerrainHeight(x, z - eps) - getTerrainHeight(x, z + eps);
        const gl = Math.hypot(gx, gy, gz) || 1.0;
        normX[idx] = gx / gl; normY[idx] = gy / gl; normZ[idx] = gz / gl;
      }
    }

    const uvScale = 0.58;
    for (let iz = 0; iz < nzCount - 1; iz++) {
      const z0 = zs[iz], z1 = zs[iz + 1], zm = 0.5 * (z0 + z1);
      const canalX = canalCenterX(zm), canalHW = canalHalfWidth(zm);

      for (let ix = 0; ix < nxCount - 1; ix++) {
        const x0 = xs[ix], x1 = xs[ix + 1], xm = 0.5 * (x0 + x1);
        const i00 = iz * nxCount + ix, i10 = iz * nxCount + (ix + 1);
        const i01 = (iz + 1) * nxCount + ix, i11 = (iz + 1) * nxCount + (ix + 1);
        const y00 = hGrid[i00], y10 = hGrid[i10], y01 = hGrid[i01], y11 = hGrid[i11];
        const ym = 0.25 * (y00 + y10 + y01 + y11);
        const nyAvg = 0.25 * (normY[i00] + normY[i10] + normY[i01] + normY[i11]);

        let layer = 0, tr = 0.96, tg = 0.98, tb = 1.02, ao = 0.92;
        const dCem = Math.hypot(xm - 340.0, zm + 330.0);
        const dWoods = Math.hypot(xm - 245.0, zm - 185.0);
        const dCons = Math.hypot(xm + 50.0, zm + 265.0);
        const dAbbey = Math.hypot(xm + 285.0, zm + 210.0);
        const inCanal = (Math.abs(xm - canalX) < canalHW && zm > -786.0 && zm < seaEdgeZ(xm) + 2.0) || ym < WATER_Y - 0.15;
        const vsInfo = viaSacraInfo(xm, zm);
        const onViaSacra = vsInfo.dist < 3.6;
        const inCemHillside = (xm > 148.0 && zm < -96.0 && dCem > 29.0 && dCem < 180.0 && (ym > 0.36 || nyAvg < 0.985));

        const outsideNorthGate = (zm < -346.5 && Math.abs(xm) > 6.8 && Math.abs(xm - canalX) > canalHW + 8.5);
        if (inCanal) {
          // Dark murky Venetian green-brown algae lagoon/canal bed (darkest near Rii & quay walls, zero plastic teal!)
          let inRio = false;
          for (let ri = 0; ri < VENETIAN_RII.length; ri++) {
            const r = VENETIAN_RII[ri];
            if (r.dir === 'ew') {
              if (xm >= r.min - 0.5 && xm <= r.max + 0.5 && Math.abs(zm - r.coord) <= r.halfW + 0.5) { inRio = true; break; }
            } else {
              if (zm >= r.min - 0.5 && zm <= r.max + 0.5 && Math.abs(xm - r.coord) <= r.halfW + 0.5) { inRio = true; break; }
            }
          }
          const nearWall = inRio || (Math.abs(Math.abs(xm - canalX) - canalHW) < 3.2);
          layer = 17;
          tr = nearWall ? 0.08 : 0.11;
          tg = nearWall ? 0.15 : 0.19;
          tb = nearWall ? 0.09 : 0.13;
          ao = nearWall ? 0.20 : 0.28;
        } else if (zm < -748.0 && (nyAvg < 0.90 || ym > 1.6)) {
          // Dark misty nocturnal slate-limestone northern foothills (blends seamlessly into storm mist, 0 stark white cliff!)
          layer = 16; tr = 0.34; tg = 0.38; tb = 0.44; ao = 0.66;
        } else if (dCem <= 29.0) {
          // Hilltop Cemetery weathered stone terrace (grounded tone so summit rim never glows chalky white)
          layer = 28; tr = 0.62; tg = 0.64; tb = 0.62; ao = 0.84;
        } else if (onViaSacra) {
          // Stepped Via Sacra weathered mossy limestone ramp
          layer = 29; tr = 0.42; tg = 0.44; tb = 0.39; ao = 0.78;
        } else if (inCemHillside) {
          // NE Elysium Cemetery hillside: rich weathered dark olive-moss earth (L17) & dark stratified limestone ledges (L29)
          const strataWave = 0.5 + 0.5 * Math.sin(xm * 0.075 + zm * 0.062 + ym * 0.38);
          const isRockLedge = nyAvg < 0.84 || (nyAvg < 0.91 && strataWave > 0.70);
          const toneVar = 0.92 + 0.16 * strataWave;
          if (isRockLedge) {
            layer = 29;
            tr = 0.34 * toneVar;
            tg = 0.36 * toneVar;
            tb = 0.31 * toneVar;
            ao = clamp(0.68 + (nyAvg - 0.65) * 0.36, 0.68, 0.78);
          } else {
            layer = 17;
            tr = 0.33 * toneVar;
            tg = 0.36 * toneVar;
            tb = 0.29 * toneVar;
            ao = clamp(0.70 + (nyAvg - 0.80) * 0.68, 0.68, 0.84);
          }
        } else if (nyAvg < 0.78 || (Math.abs(xm) > 755.0 && !onViaSacra)) {
          // Layer 16: Wet Limestone Cliff / Escarpment slopes
          layer = 16; tr = 0.46; tg = 0.49; tb = 0.52; ao = 0.74;
        } else if (outsideNorthGate) {
          // Rain-darkened northern countryside earth/meadow framing Via Terraferma outside North City Gate
          layer = 17; tr = 0.36; tg = 0.40; tb = 0.36; ao = 0.76;
        } else if (dWoods < 86.0 && Math.abs(xm - 245.0 + Math.sin(zm * 0.045) * 10.0) > 4.6) {
          // Layer 17: Whispering Forest damp earth & moss
          layer = 17; tr = 0.66; tg = 0.62; tb = 0.56; ao = 0.84;
        } else if (dCons > 16.0 && dCons < 44.0 && Math.abs(xm + 50.0) > 4.2) {
          // Layer 17: Conservatory sunken garden beds
          layer = 17; tr = 0.56; tg = 0.62; tb = 0.54; ao = 0.84;
        } else if (dAbbey > 42.0 && dAbbey < 82.0) {
          // Layer 17: Old Abbey overgrown earth perimeter
          layer = 17; tr = 0.58; tg = 0.56; tb = 0.52; ao = 0.84;
        } else if (ym > 2.2) {
          // Layer 17: Hilltop & hillside earth outside Via Sacra
          layer = 17; tr = 0.36; tg = 0.38; tb = 0.31; ao = 0.76;
        } else if (ym < 1.8 && (Math.abs(xm) > 54.0 || zm < -98.0 || zm > 92.0) &&
                   Math.abs(xm) > 7.5 && Math.abs(zm) > 10.5 &&
                   Math.abs(xm - canalX) > canalHW + 5.6 &&
                   dCem > 32.0 && dCons > 38.0 && dAbbey > 44.0) {
          // Layer 28: Mossy Wet Alley Cobblestones in secondary calli & tight back-streets
          layer = 28; tr = 0.86; tg = 0.90; tb = 0.92; ao = 0.88;
        }

        // Slope-compensated UVs on steep rock slopes eliminate diagonal planar-UV zebra stretching!
        let u00, v00, u01, v01, u11, v11, u10, v10;
        if (layer === 16 || (layer === 29 && nyAvg < 0.88)) {
          const rockS = 0.14;
          u00 = x0 * rockS; v00 = (z0 * 0.45 + y00 * 0.85) * rockS;
          u01 = x0 * rockS; v01 = (z1 * 0.45 + y01 * 0.85) * rockS;
          u11 = x1 * rockS; v11 = (z1 * 0.45 + y11 * 0.85) * rockS;
          u10 = x1 * rockS; v10 = (z0 * 0.45 + y10 * 0.85) * rockS;
        } else {
          u00 = x0 * uvScale; v00 = z0 * uvScale;
          u01 = x0 * uvScale; v01 = z1 * uvScale;
          u11 = x1 * uvScale; v11 = z1 * uvScale;
          u10 = x1 * uvScale; v10 = z0 * uvScale;
        }
        mb.pushSmoothTri(
          x0, y00, z0, normX[i00], normY[i00], normZ[i00], u00, v00, ao,
          x0, y01, z1, normX[i01], normY[i01], normZ[i01], u01, v01, ao,
          x1, y11, z1, normX[i11], normY[i11], normZ[i11], u11, v11, ao,
          layer, tr, tg, tb, 0.0
        );
        mb.pushSmoothTri(
          x0, y00, z0, normX[i00], normY[i00], normZ[i00], u00, v00, ao,
          x1, y11, z1, normX[i11], normY[i11], normZ[i11], u11, v11, ao,
          x1, y10, z0, normX[i10], normY[i10], normZ[i10], u10, v10, ao,
          layer, tr, tg, tb, 0.0
        );
      }
    }
    return mb.toFloat32Array();
  }

  // ==========================================================================
  // 6. HOLLOW VENETIAN GOTHIC CATHEDRAL & HOLLOW-BASE 62M CAMPANILE CLOCKTOWER
  // ==========================================================================

  const _EXTERIOR_SEAT_ANCHORS = [];
  const _EXTERIOR_HIDING_ANCHORS = [];
  const _EXTERIOR_PROP_ANCHORS = [];

  function pushBenchWithAnchor(mb, obbColliders, bx, bz, byaw, seatIdPrefix) {
    const by = getWalkableHeight(bx, bz);
    const bc = Math.cos(byaw), bs = Math.sin(byaw);
    const useStone = (seatIdPrefix === 'cemetery' || seatIdPrefix === 'conservatory' || seatIdPrefix === 'abbey' || seatIdPrefix === 'harbor' || (_EXTERIOR_SEAT_ANCHORS.length % 2 === 0));
    if (useStone && NS.PROP_ASSETS && NS.PROP_ASSETS.ready &&
        mb.emitBakedProp('stone_bench', bx, by, bz, Math.PI * 0.5 - byaw, 1.85, 1.05, 1.12, 27, [0.76, 0.74, 0.70], 1.0, 0.0)) {
      // Sculpted Istrian carved stone bench baked directly into world chunk
    } else {
      const PB = (lx, ly, lz) => [bx + lx * bc - lz * bs, by + ly, bz + lx * bs + lz * bc];
      for (let sl = 0; sl < 4; sl++) {
        const sp = PB(-0.16 + sl * 0.105, 0.45, 0.0);
        mb.pushBeveledBox(sp[0], sp[1], sp[2], 0.088, 0.045, 2.16, byaw, 6, 0.58, 0.88, 0.40, 0.28, 0.22, 0.0, 0.60, true, 0.012);
      }
      for (let bk = 0; bk < 3; bk++) {
        const bp = PB(-0.21 - bk * 0.025, 0.58 + bk * 0.145, 0.0);
        mb.pushBeveledBox(bp[0], bp[1], bp[2], 0.042, 0.09, 2.16, byaw, 6, 0.64, 0.90, 0.38, 0.26, 0.20, 0.0, 0.60, true, 0.010);
      }
      for (const ez of [-0.94, 0.0, 0.94]) {
        mb.pushTube([PB(0.24, 0, ez), PB(0.22, 0.46, ez), PB(-0.20, 0.46, ez), PB(-0.27, 0.96, ez)], [0.030, 0.028, 0.026, 0.024], 6, 4, 0.48, 0.88, 0.16, 0.18, 0.22, 0.0, true);
        mb.pushTube([PB(-0.20, 0.46, ez), PB(-0.26, 0, ez)], [0.026, 0.030], 6, 4, 0.46, 0.82, 0.16, 0.18, 0.22, 0.0, false);
        if (ez !== 0.0) {
          mb.pushTube([PB(-0.23, 0.68, ez), PB(-0.02, 0.66, ez), PB(0.20, 0.63, ez), PB(0.22, 0.47, ez)], [0.022, 0.020, 0.024, 0.022], 6, 4, 0.62, 0.90, 0.18, 0.20, 0.24, 0.0, true);
        }
      }
    }
    obbColliders.push({ cx: bx, cz: bz, hx: 0.34, hz: 1.15, yaw: byaw, y0: by, y1: by + 1.05 });
    // Local +X points forward from backrest (-X). In player yaw convention, fwd = (sin(yaw), 0, -cos(yaw)).
    // PB(+1, 0, 0) direction in world XZ is (bc, bs) -> yaw = atan2(bc, -bs)
    const seatYaw = Math.atan2(bc, -bs);
    _EXTERIOR_SEAT_ANCHORS.push({
      id: seatIdPrefix + '_' + _EXTERIOR_SEAT_ANCHORS.length,
      kind: 'bench',
      x: bx, y: by + 0.47, z: bz, yaw: seatYaw,
      indoor: false, buildingId: null
    });
  }

  function buildCathedralAndCampanile(mb, glassMb, lights, cones, colliders, wallColliders, obbColliders, perches) {
    const cath = BUILDINGS.find(b => b.id === 'cathedral');
    const camp = BUILDINGS.find(b => b.id === 'campanile');
    const baseY = cath.floorY; // 1.04
    const fz = cath.cz + cath.depth * 0.5;   // -59.8 (exact front face)
    const bzBack = cath.cz - cath.depth * 0.5; // -97.8
    const halfW = cath.width * 0.5;          // 10.0
    const stoneR = 0.90, stoneG = 0.91, stoneB = 0.95;

    // 1. Grand Stepped Stone Parvis strictly OUTSIDE z >= fz + 0.04
    for (let st = 0; st < 4; st++) {
      const sy = st * 0.26;
      const zFront = (fz + 7.0) - st * 1.6;
      const zBack = (fz + 0.04) + st * 0.02;
      const stepD = zFront - zBack;
      if (stepD > 0.2) {
        mb.pushBeveledBox(0.0, sy, zBack + stepD * 0.5, 31.4 - st * 1.4, 0.26, stepD, 0,
          29, 0.45, 0.92, stoneR * 0.95, stoneG * 0.95, stoneB * 0.98, 0.0, 0.28, true, 0.035);
      }
    }
    if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
      // Sculpted Istrian Winged Lion Relief centered above Cathedral main portal canopy (+0.04m proud!)
      mb.emitBakedProp('lion_relief', 0.0, baseY + 5.75, fz + 0.19, 0.0, 1.85, 1.85, 1.35, 29, [0.84, 0.83, 0.79], 1.0, 0.0);
      // Flanking terracotta & carved Istrian urn planters with lush moss/foliage tufts at Cathedral Parvis steps
      for (const side of [-1, 1]) {
        const pxP = side * 14.2, pzP = fz + 7.35, pyP = getTerrainHeight(pxP, pzP);
        mb.emitBakedProp('planter_urn', pxP - 0.06, pyP + 0.008, pzP, side * 0.4, 1.24, 1.15, 1.24, 16, [0.82, 0.58, 0.44], 1.0, 0.0);
        mb.emitBakedProp('shrub_clump', pxP, pyP + 0.58, pzP, side * 0.9, 0.68, 0.86, 0.68, 17, [0.28, 0.42, 0.28], 1.0, 0.0);
        colliders.push({ x: pxP, z: pzP, r: 0.55 });
      }
    }

    // 2. HOLLOW CATHEDRAL NAVE SHELL
    buildAllFourHollowWalls(mb, glassMb, cath, 1, stoneR, stoneG, stoneB, wallColliders);

    // Exterior horizontal Gothic facade stringcourses strictly proud of fz
    for (const cy of [baseY + 8.9, baseY + 12.0, baseY + 20.6]) {
      mb.pushBeveledBox(0.0, cy, fz + 0.26, cath.width + 0.6, 0.48, 0.52, 0, 1, 0.52, 0.96, stoneR * 1.06, stoneG * 1.06, stoneB * 1.08, 0.0, 0.35, true, 0.05);
      for (const cxCorb of [-8.4, -6.6, -4.8, 4.8, 6.6, 8.4]) {
        mb.pushBeveledBox(cxCorb, cy - 0.36, fz + 0.16, 0.30, 0.38, 0.32, 0, 1, 0.44, 0.82, stoneR * 0.98, stoneG * 0.98, stoneB * 1.00, 0.0, 0.40, true, 0.03);
      }
    }

    // Exterior Stepped Gothic Portal Canopy Moulding
    {
      const emitPointedMoulding = (spanX, yBase, yApex, zOff, radBase, radApex, rMul, gMul, bMul) => {
        const pts = [], rads = [];
        const halfN = 10;
        for (let i = 0; i <= halfN * 2; i++) {
          const u = i / (halfN * 2);
          let x, y;
          if (u <= 0.5) {
            const f = u * 2.0;
            const curve = Math.sin(f * Math.PI * 0.5);
            x = mix(-spanX, 0.0, f);
            y = mix(yBase, yApex, Math.pow(curve, 0.78));
          } else {
            const f = (u - 0.5) * 2.0;
            const curve = Math.cos(f * Math.PI * 0.5);
            x = mix(0.0, spanX, f);
            y = mix(yBase, yApex, Math.pow(curve, 0.78));
          }
          pts.push([x, y, zOff]);
          const peakW = 1.0 - Math.abs(u * 2.0 - 1.0);
          rads.push(mix(radBase, radApex, peakW));
        }
        mb.pushTube(pts, rads, 8, 1, 0.75, 0.96, stoneR * rMul, stoneG * gMul, stoneB * bMul, 0.0, true);
      };
      emitPointedMoulding(4.4, baseY + 5.2, baseY + 9.5, fz + 0.34, 0.24, 0.30, 1.08, 1.08, 1.10);
      emitPointedMoulding(3.5, baseY + 5.1, baseY + 8.4, fz + 0.24, 0.18, 0.22, 1.04, 1.04, 1.06);
    }
    mb.pushBeveledBox(0.0, baseY + 9.45, fz + 0.34, 0.24, 1.35, 0.24, 0, 1, 0.82, 0.98, stoneR * 1.08, stoneG * 1.08, stoneB * 1.10, 0.0, 0.4, true, 0.03);
    mb.pushBeveledBox(0.0, baseY + 10.25, fz + 0.34, 0.82, 0.20, 0.18, 0, 1, 0.85, 0.98, stoneR * 1.08, stoneG * 1.08, stoneB * 1.10, 0.0, 0.4, true, 0.02);
    for (const cxOff of [-2.25, -2.65, 2.25, 2.65]) {
      mb.pushLathe(cxOff, baseY, fz + 0.18, [
        [0.22, 0.0, 0.42], [0.16, 0.38, 0.78], [0.13, 4.95, 0.90], [0.21, 5.25, 0.96]
      ], 10, 1, stoneR * 1.04, stoneG * 1.04, stoneB * 1.06, 0.0, true);
    }
    for (const mx of [-8.4, -4.8, 4.8, 8.4]) {
      mb.pushBeveledBox(mx, baseY + 9.35, fz + 0.18, 0.38, 11.2, 0.32, 0, 1, 0.65, 0.95, stoneR * 1.04, stoneG * 1.04, stoneB * 1.06, 0.0, 0.35, true, 0.04);
      mb.pushLathe(mx, baseY + 20.5, fz + 0.22, [[0.30, 0.0, 0.84], [0.18, 0.65, 0.92], [0.03, 1.55, 1.0]], 8, 1, stoneR * 1.08, stoneG * 1.08, stoneB * 1.10, 0.0, false, Math.PI * 0.25);
    }
    // Round 13: Venetian Gothic Blind Arcade Gallery (y = baseY + 9.38..11.98) + Flanking Tabernacle Statue Niches beside Rose Window!
    {
      const galCols = [-8.0, -6.0, -4.0, -2.0, 0.0, 2.0, 4.0, 6.0, 8.0];
      for (let gi = 0; gi < galCols.length; gi++) {
        const gx = galCols[gi];
        mb.pushLathe(gx, baseY + 9.38, fz + 0.24, [
          [0.18, 0.0, 0.56], [0.13, 0.22, 0.80], [0.11, 1.65, 0.90], [0.17, 1.88, 0.94]
        ], 8, 5, 0.90, 0.90, 0.92, 0.0, true);
        if (gi < galCols.length - 1) {
          const xM = 0.5 * (gx + galCols[gi + 1]);
          const aPts = [], aRads = [];
          for (let s = 0; s <= 6; s++) {
            const ang = Math.PI * (1.0 - s / 6);
            aPts.push([xM + Math.cos(ang) * 0.96, baseY + 11.15 + Math.sin(ang) * 0.72, fz + 0.24]);
            aRads.push(0.11);
          }
          mb.pushTube(aPts, aRads, 6, 1, 0.72, 0.94, stoneR * 1.06, stoneG * 1.06, stoneB * 1.08, 0.0, false);
        }
      }
      // Twin Flanking Sculpted Tabernacle Wall Niches & Carved Gothic Statues at x = ±6.6 beside Rose Window!
      for (const nx of [-6.6, 6.6]) {
        mb.pushBeveledBox(nx, baseY + 13.0, fz + 0.36, 1.62, 0.36, 0.70, 0, 1, 0.58, 0.92, stoneR * 1.04, stoneG * 1.04, stoneB * 1.06, 0.0, 0.40, true, 0.04);
        for (const cs of [-0.68, 0.68]) {
          mb.pushLathe(nx + cs, baseY + 13.36, fz + 0.38, [[0.14, 0.0, 0.60], [0.10, 0.22, 0.84], [0.09, 3.65, 0.92], [0.15, 3.92, 0.96]], 8, 5, 0.92, 0.92, 0.94, 0.0, true);
        }
        // Pointed Gothic tabernacle spire canopy over statue
        mb.pushLathe(nx, baseY + 17.25, fz + 0.38, [[0.90, 0.0, 0.78], [0.48, 1.15, 0.90], [0.05, 2.35, 1.0]], 6, 1, stoneR * 1.08, stoneG * 1.08, stoneB * 1.10, 0.0, false, Math.PI / 6);
        if (!mb.emitBakedProp('gothic_statue', nx, baseY + 13.36, fz + 0.48, 0.0, 0.62, 1.24, 0.54, 27, [0.84, 0.83, 0.79], 1.0, 0.0)) {
          mb.pushLathe(nx, baseY + 13.38, fz + 0.28, [
            [0.34, 0.0, 0.54], [0.38, 0.55, 0.78], [0.32, 1.35, 0.86], [0.36, 2.05, 0.92],
            [0.24, 2.45, 0.88], [0.14, 2.65, 0.84], [0.22, 2.88, 0.96], [0.08, 3.12, 1.0]
          ], 10, 5, 0.88, 0.88, 0.91, 0.0, true);
        }
      }
    }
    {
      const roseY = baseY + 16.0, roseR = 3.55, rPts = [], rRads = [], rOutPts = [], rOutRads = [];
      for (let i = 0; i <= 36; i++) {
        const a = (i / 36) * TWO_PI;
        rPts.push([Math.cos(a) * roseR, roseY + Math.sin(a) * roseR, fz + 0.24]);
        rRads.push(0.36);
        rOutPts.push([Math.cos(a) * (roseR + 0.36), roseY + Math.sin(a) * (roseR + 0.36), fz + 0.34]);
        rOutRads.push(0.20);
      }
      mb.pushTube(rPts, rRads, 8, 1, 0.60, 0.82, stoneR * 0.58, stoneG * 0.59, stoneB * 0.64, 0.0, false);
      mb.pushTube(rOutPts, rOutRads, 8, 1, 0.64, 0.84, stoneR * 0.58, stoneG * 0.59, stoneB * 0.64, 0.0, false);
    }

    // Central Pointed Gable Pediment & Verdigris Copper Nave Roof strictly ABOVE interiorHeight
    const roofBase = baseY + 20.68, roofPeak = baseY + 31.4;
    mb.pushTri(-halfW - 0.2, roofBase, fz + 0.08, halfW + 0.2, roofBase, fz + 0.08, 0.0, roofPeak, fz + 0.08, 0, 0, 5, 0, 2.5, 2.5, 1, 0.84, 0.84, 1.0, stoneR, stoneG, stoneB, 0.0);
    mb.pushTri(halfW + 0.2, roofBase, bzBack - 0.08, -halfW - 0.2, roofBase, bzBack - 0.08, 0.0, roofPeak, bzBack - 0.08, 0, 0, 5, 0, 2.5, 2.5, 1, 0.84, 0.84, 1.0, stoneR, stoneG, stoneB, 0.0);
    {
      const gPts = [], gRads = [];
      for (let i = 0; i <= 16; i++) {
        const u = i / 16;
        const x = mix(-halfW - 0.5, halfW + 0.5, u);
        const y = u <= 0.5 ? mix(roofBase - 0.1, roofPeak + 0.2, u * 2.0) : mix(roofPeak + 0.2, roofBase - 0.1, (u - 0.5) * 2.0);
        gPts.push([x, y, fz + 0.26]);
        gRads.push(mix(0.38, 0.44, 1.0 - Math.abs(u * 2.0 - 1.0)));
      }
      mb.pushTube(gPts, gRads, 10, 1, 0.82, 1.0, stoneR * 1.08, stoneG * 1.08, stoneB * 1.1, 0.0, true);
      // Round 13: Sculpted Gothic Stone Crockets stepping up both gable slopes + Central Gable Quatrefoil Medallion & Gilded Emblem!
      for (let ci = 1; ci <= 5; ci++) {
        const f = ci / 6.0;
        const gyC = mix(roofBase + 0.35, roofPeak - 0.15, f);
        for (const sgn of [-1, 1]) {
          const gxC = sgn * mix(halfW + 0.1, 0.95, f);
          mb.pushLathe(gxC, gyC, fz + 0.28, [[0.24, 0.0, 0.78], [0.18, 0.42, 0.92], [0.04, 1.05, 1.0]], 6, 1, stoneR * 1.08, stoneG * 1.08, stoneB * 1.10, 0.0, false);
        }
      }
      const ocY = roofBase + 4.1, ocR = 1.68;
      const ocPts = [];
      for (let oi = 0; oi <= 20; oi++) {
        const oa = (oi / 20) * TWO_PI;
        ocPts.push([Math.cos(oa) * ocR, ocY + Math.sin(oa) * ocR, fz + 0.22]);
      }
      mb.pushTube(ocPts, ocPts.map(() => 0.20), 6, 1, 0.70, 0.94, stoneR * 1.04, stoneG * 1.04, stoneB * 1.06, 0.0, false);
      for (let os = 0; os < 4; os++) {
        const oa = (os / 4) * Math.PI;
        mb.pushTube([
          [Math.cos(oa) * ocR, ocY + Math.sin(oa) * ocR, fz + 0.20],
          [-Math.cos(oa) * ocR, ocY - Math.sin(oa) * ocR, fz + 0.20]
        ], [0.10, 0.10], 5, 1, 0.72, 0.92, stoneR * 1.04, stoneG * 1.04, stoneB * 1.06, 0.0, false);
      }
      mb.pushLathe(0.0, ocY - 0.35, fz + 0.24, [[0.42, 0.0, 0.84], [0.56, 0.35, 0.98], [0.42, 0.70, 0.88]], 12, 11, 0.92, 0.74, 0.32, 0.14, true);
      // Carved Istrian roof-eave parapet cresting along nave front cornice
      for (let px = -9.0; px <= 9.01; px += 1.5) {
        mb.pushLathe(px, roofBase + 0.04, fz + 0.34, [[0.14, 0.0, 0.65], [0.10, 0.45, 0.88], [0.15, 0.76, 0.94]], 6, 5, 0.90, 0.90, 0.93, 0.0, true);
      }
      mb.pushBeveledBox(0.0, roofBase + 0.82, fz + 0.34, cath.width + 0.4, 0.16, 0.32, 0, 1, 0.74, 0.96, stoneR * 1.06, stoneG * 1.06, stoneB * 1.08, 0.0, 0.36, false, 0.025);
    }
    mb.pushBeveledBox(0, roofPeak, fz + 0.18, 0.36, 3.6, 0.36, 0, 1, 0.9, 1.0, 0.95, 0.92, 0.86, 0.0, 0.4, true, 0.04);
    mb.pushBeveledBox(0, roofPeak + 2.2, fz + 0.18, 1.9, 0.34, 0.30, 0, 1, 0.9, 1.0, 0.95, 0.92, 0.86, 0.0, 0.4, true, 0.04);

    // Layer 20: Verdigris Copper pitched nave roof
    mb.pushQuad(-halfW - 0.4, roofBase, fz + 0.1, 0.0, roofPeak, fz + 0.1, 0.0, roofPeak, bzBack - 0.1, -halfW - 0.4, roofBase, bzBack - 0.1, 20, 0.74, 0.98, 0.98, 0.74, 0.68, 0.90, 0.82, 0.0, 0.26);
    mb.pushQuad(0.0, roofPeak, fz + 0.1, halfW + 0.4, roofBase, fz + 0.1, halfW + 0.4, roofBase, bzBack - 0.1, 0.0, roofPeak, bzBack - 0.1, 20, 0.98, 0.74, 0.74, 0.98, 0.68, 0.90, 0.82, 0.0, 0.26);
    mb.pushBeveledBox(0.0, roofPeak - 0.12, cath.cz, 0.65, 0.82, cath.depth + 0.2, 0, 1, 0.85, 1.0, 0.94, 0.95, 1.0, 0.0, 0.35, true, 0.06);

    // 3. Flanking Side Aisles, Flying Buttresses, Rear Choir Octagonal Turrets & Gargoyles strictly OUTSIDE nave |x| >= 10.08
    for (const side of [-1, 1]) {
      const aisleX = side * 12.8; // width 5.4 -> x in [±10.1, ±15.5]
      mb.pushBeveledBox(aisleX, -0.25, cath.cz - 1.6, 5.4, baseY + 11.2, 32.0, 0, 1, 0.36, 0.86, stoneR * 0.90, stoneG * 0.91, stoneB * 0.95, 0.0, 0.24, true, 0.08);
      obbColliders.push({ cx: aisleX, cz: cath.cz - 1.6, hx: 2.75, hz: 16.05, yaw: 0, y0: 0, y1: baseY + 11.2 });
      const xIn = side * 10.08, xOut = side * 15.75;
      const aZ0 = cath.cz - 17.6, aZ1 = cath.cz + 14.4;
      if (side > 0) {
        mb.pushQuad(xIn, baseY + 13.0, aZ0, xIn, baseY + 13.0, aZ1, xOut, baseY + 10.9, aZ1, xOut, baseY + 10.9, aZ0, 20, 0.74, 0.74, 0.90, 0.90, 0.68, 0.88, 0.80, 0.0, 0.28);
      } else {
        mb.pushQuad(xOut, baseY + 10.9, aZ0, xOut, baseY + 10.9, aZ1, xIn, baseY + 13.0, aZ1, xIn, baseY + 13.0, aZ0, 20, 0.90, 0.90, 0.74, 0.74, 0.68, 0.88, 0.80, 0.0, 0.28);
      }

      // Corner rear octagonal choir turret + Verdigris Copper onion cupola (Layer 20)
      const turX = side * 12.6, turZ = bzBack + 1.8;
      mb.pushLathe(turX, -0.2, turZ, [[2.35, 0, 0.45], [2.15, baseY + 18.0, 0.82], [2.42, baseY + 21.8, 0.92]], 8, 1, stoneR * 1.02, stoneG * 1.02, stoneB * 1.05, 0.0, true, Math.PI / 8);
      mb.pushLathe(turX, baseY + 21.8, turZ, [[2.35, 0.0, 0.76], [2.65, 1.4, 0.88], [1.65, 3.4, 0.94], [0.48, 5.2, 0.98], [0.06, 6.8, 1.0]], 16, 20, 0.72, 0.92, 0.84, 0.0, true);
      obbColliders.push({ cx: turX, cz: turZ, hx: 2.35, hz: 2.35, yaw: 0, y0: 0, y1: baseY + 24 });

      for (let i = 0; i < 5; i++) {
        const bz = (fz - 5.7) - i * 7.2;
        const px = side * 16.5;
        mb.pushBeveledBox(px, -0.25, bz, 1.85, baseY + 14.7, 2.05, 0, 1, 0.36, 0.90, stoneR, stoneG, stoneB, 0.0, 0.28, true, 0.07);
        obbColliders.push({ cx: px, cz: bz, hx: 0.98, hz: 1.08, yaw: 0, y0: 0, y1: baseY + 14.5 });
        mb.pushLathe(px, baseY + 14.45, bz, [[1.12, 0.0, 0.80], [0.88, 0.65, 0.88], [0.94, 0.78, 0.90], [0.64, 1.4, 0.92], [0.38, 3.2, 0.96], [0.04, 6.2, 1.0]], 8, 1, stoneR * 1.06, stoneG * 1.06, stoneB * 1.08, 0.0, false, Math.PI * 0.25);
        mb.pushLathe(px, baseY + 20.62, bz, [[0.14, 0.0, 0.94], [0.22, 0.16, 1.0], [0.04, 0.58, 1.0]], 8, 1, stoneR * 1.08, stoneG * 1.08, stoneB * 1.10, 0.0, false);
        mb.pushBeveledBox(px + side * 0.52, baseY + 13.38, bz, 1.08, 0.46, 0.64, 0, 1, 0.42, 0.82, stoneR * 0.96, stoneG * 0.96, stoneB * 0.98, 0.0, 0.34, true, 0.04);
        mb.pushGothicGargoyle(px + side * 0.75, baseY + 13.8, bz, side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);

        const npX = side * 10.28;
        mb.pushBeveledBox(npX, baseY + 19.6, bz, 0.88, 1.65, 1.02, 0, 1, 0.54, 0.92, stoneR * 1.02, stoneG * 1.02, stoneB * 1.05, 0.0, 0.32, true, 0.04);
        mb.pushLathe(npX, baseY + 21.22, bz, [[0.56, 0.0, 0.84], [0.36, 0.75, 0.92], [0.03, 2.55, 1.0]], 8, 1, stoneR * 1.08, stoneG * 1.08, stoneB * 1.10, 0.0, false, Math.PI * 0.25);
        mb.pushBeveledBox(side * 10.38, baseY + 19.9, bz - 3.6, 0.55, 0.34, 0.46, 0, 1, 0.48, 0.85, stoneR * 0.98, stoneG * 0.98, stoneB * 1.0, 0.0, 0.35, true, 0.03);
        mb.pushGothicGargoyle(side * 10.45, baseY + 20.1, bz - 3.6, side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);

        for (const tier of [0, 1]) {
          const yStart = baseY + (tier === 0 ? 11.4 : 15.2), yEnd = baseY + (tier === 0 ? 15.6 : 19.6);
          const pts = [], rads = [];
          for (let s = 0; s <= 6; s++) {
            const t = s / 6;
            pts.push([mix(px - side * 0.5, side * 10.08, t), mix(yStart, yEnd, t) + Math.sin(t * Math.PI) * 1.35, bz]);
            rads.push(0.46 - tier * 0.08);
          }
          mb.pushTube(pts, rads, 8, 1, 0.65, 0.85, stoneR * 0.96, stoneG * 0.96, stoneB * 0.98, 0.0, false, 0.35);
        }

        if (i < 4) {
          const wz = bz - 3.6;
          const wyaw = side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
          mb.pushArchBay(side * 15.52, baseY + 2.4, wz, wyaw, 2.2, 6.2, 0.45, true, 1, stoneR, stoneG, stoneB, true, 1.9, 1.0, 0.72, 0.36, 8);
        }
      }
    }

    // 4. Twin Tall Fluted Gothic Spires strictly OUTSIDE nave walls (tx = ±13.1, tz = fz - 0.8)
    for (const side of [-1, 1]) {
      const tx = side * 13.1, tz = fz - 0.8;
      mb.pushBeveledBox(tx, -0.35, tz, 6.0, baseY + 28.85, 6.2, 0, 1, 0.34, 0.92, stoneR, stoneG, stoneB, 0.0, 0.24, true, 0.09);
      obbColliders.push({ cx: tx, cz: tz, hx: 3.1, hz: 3.2, yaw: 0, y0: 0, y1: baseY + 29 });
      for (const bx of [-2.95, 2.95]) {
        for (const bz of [-3.05, 3.05]) {
          mb.pushBeveledBox(tx + bx, -0.35, tz + bz, 0.96, baseY + 29.85, 0.96, 0, 1, 0.38, 0.95, stoneR * 1.05, stoneG * 1.05, stoneB * 1.08, 0.0, 0.30, true, 0.06);
          mb.pushLathe(tx + bx, baseY + 29.5, tz + bz, [[0.62, 0.0, 0.82], [0.36, 1.5, 0.92], [0.04, 4.4, 1.0]], 8, 1, stoneR * 1.08, stoneG * 1.08, stoneB * 1.1, 0.0, false, Math.PI * 0.25);
        }
      }
      mb.pushArchBay(tx, baseY + 14.2, tz + 3.12, 0, 2.3, 8.2, 0.56, true, 1, stoneR, stoneG, stoneB, true, 2.3, 1.0, 0.74, 0.36, 8);
      mb.pushArchBay(tx + side * 3.02, baseY + 14.2, tz, side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5, 2.3, 8.2, 0.56, true, 1, stoneR, stoneG, stoneB, true, 2.0, 1.0, 0.72, 0.34, 8);
      // Round 13: Horizontal Istrian stringcourse moldings & recessed Gothic blind lancet panels articulating both twin spire shafts!
      for (const tyBand of [baseY + 8.9, baseY + 12.0, baseY + 23.4]) {
        mb.pushBeveledBox(tx, tyBand, tz, 6.55, 0.46, 6.75, 0, 1, 0.54, 0.94, stoneR * 1.06, stoneG * 1.06, stoneB * 1.08, 0.0, 0.34, false, 0.04);
      }
      mb.pushArchBay(tx, baseY + 2.4, tz + 3.08, 0, 1.9, 5.6, 0.38, true, 1, stoneR * 0.96, stoneG * 0.96, stoneB * 0.98, false, 0.0, 0.25, 0.26, 0.30, 6);
      mb.pushBeveledBox(tx, baseY + 28.4, tz, 6.9, 0.85, 7.0, 0, 1, 0.65, 0.98, stoneR * 1.08, stoneG * 1.08, stoneB * 1.1, 0.0, 0.35, true, 0.07);
      mb.pushGothicGargoyle(tx + side * 2.6, baseY + 28.4, tz + 3.2, side * 0.45);
      mb.pushLathe(tx, baseY + 29.2, tz, [[2.9, 0.0, 0.80], [2.7, 4.8, 0.90], [3.0, 5.2, 0.85]], 16, 1, stoneR, stoneG, stoneB, 0.0, true, Math.PI / 8);
      // Layer 20: Verdigris Copper spire cones
      mb.pushLathe(tx, baseY + 34.4, tz, [[2.75, 0.0, 0.76], [1.75, 5.2, 0.88], [0.85, 10.0, 0.95], [0.08, 13.8, 1.0]], 16, 20, 0.70, 0.90, 0.82, 0.0, true, Math.PI / 8);

      const spireTop = baseY + 48.2;
      mb.pushLathe(tx, spireTop - 0.2, tz, [[0.22, 0, 0.9], [0.36, 0.28, 1.0], [0.16, 0.55, 0.95]], 12, 4, 0.92, 0.76, 0.32, 0.25, true);
      mb.pushBeveledBox(tx, spireTop + 0.4, tz, 0.20, 2.5, 0.20, 0, 4, 0.9, 1.0, 0.95, 0.78, 0.34, 0.3, 0.5, true, 0.02);
      mb.pushBeveledBox(tx, spireTop + 1.75, tz, 1.35, 0.20, 0.16, 0, 4, 0.9, 1.0, 0.95, 0.78, 0.34, 0.3, 0.5, true, 0.02);
      perches.push({ x: tx + side * 2.9, y: baseY + 34.0, z: tz + 3.0 });
      // Twin Carved Istrian Plinth Sentinel Statues flanking the Cathedral Parvis (x = ±13.8, z = -54.2)
      {
        const sx = side * 13.8, sz = -54.2, sy = getWalkableHeight(sx, sz);
        mb.pushBeveledBox(sx, sy, sz, 1.84, 0.28, 1.72, 0, 1, 0.42, 0.78, stoneR * 0.96, stoneG * 0.96, stoneB * 0.98, 0.0, 0.36, true, 0.04);
        mb.pushBeveledBox(sx, sy + 0.295, sz, 1.66, 0.92, 1.54, 0, 1, 0.54, 0.90, stoneR * 1.02, stoneG * 1.02, stoneB * 1.04, 0.0, 0.36, true, 0.03);
        mb.pushBeveledBox(sx, sy + 1.23, sz, 1.78, 0.14, 1.66, 0, 1, 0.68, 0.94, stoneR * 1.06, stoneG * 1.06, stoneB * 1.08, 0.0, 0.38, true, 0.03);
        mb.emitBakedProp('gothic_statue', sx, sy + 1.385, sz, 0.0, 0.88, 1.02, 0.88, 27, [0.80, 0.79, 0.76], 1.0, 0.0);
        colliders.push({ x: sx, z: sz, r: 0.98 });
      }
    }

    // 5. 62-METER VENETIAN CAMPANILE CLOCKTOWER AT (-28.0, -60.0) WITH HOLLOW ENTERABLE BASE CHAMBER
    const clx = camp.cx, clz = camp.cz, cShaftW = camp.width;
    buildAllFourHollowWalls(mb, glassMb, camp, 1, 0.92, 0.87, 0.84, wallColliders);
    {
      const chw = camp.width * 0.5, chd = camp.depth * 0.5;
      for (let ci = 0; ci < 9; ci++) {
        const qy = camp.floorY + 0.18 + ci * 0.62, qH = 0.48, qTh = 0.064, qG = 0.008;
        const lf = (ci & 1) === 0 ? 0.58 : 0.38, ls = (ci & 1) === 0 ? 0.38 : 0.58;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          mb.pushBeveledBox(clx + sx * 0.5 * (chw - lf + chw + qG + qTh), qy, clz + sz * (chd + qG + qTh * 0.5),
            lf + qG + qTh, qH, qTh, 0, 1, ci === 0 ? 0.38 : 0.54, 0.94, 0.96, 0.92, 0.90, 0.0, 0.38, false, 0.015);
          mb.pushBeveledBox(clx + sx * (chw + qG + qTh * 0.5), qy, clz + sz * 0.5 * (chd - ls + chd + qG - 0.004),
            qTh, qH, ls + qG - 0.004, 0, 1, ci === 0 ? 0.38 : 0.54, 0.94, 0.94, 0.90, 0.88, 0.0, 0.38, false, 0.015);
        }
      }
    }
    const belFloorY = BELFRY_SPEC.floorY; // 41.34
    const belY = belFloorY - 0.04;       // 41.30
    const upperStart = camp.floorY + camp.interiorHeight + 0.08;
    mb.pushBeveledBox(clx, upperStart, clz, cShaftW, (belY - 0.30) - upperStart, cShaftW, 0, 1, 0.55, 0.92, 0.92, 0.87, 0.84, 0.0, 0.22, false, 0.09);
    for (let face = 0; face < 4; face++) {
      const fyaw = face * Math.PI * 0.5, fc = Math.cos(fyaw), fs = Math.sin(fyaw);
      for (const off of [-3.4, -1.15, 1.15, 3.4]) {
        const px = clx + off * fc - (cShaftW * 0.5 + 0.14) * fs;
        const pz = clz + off * fs + (cShaftW * 0.5 + 0.14) * fc;
        mb.pushBeveledBox(px, upperStart, pz, 0.56, (belY - 0.50) - upperStart, 0.40, fyaw, 1, 0.52, 0.92, stoneR * 1.02, stoneG * 0.98, stoneB * 0.96, 0.0, 0.32, true, 0.05);
      }
    }
    for (const sy of [upperStart + 0.02, 15.0, 24.5, 31.0, belY - 0.70]) {
      mb.pushBeveledBox(clx, sy, clz, cShaftW + 1.15, 0.72, cShaftW + 1.15, 0, 1, 0.58, 0.96, stoneR * 1.08, stoneG * 1.06, stoneB * 1.08, 0.0, 0.35, false, 0.07);
    }

    const clockY = belY - 5.5, clockR = 2.65;
    for (let face = 0; face < 4; face++) {
      const fyaw = face * Math.PI * 0.5, fc = Math.cos(fyaw), fs = Math.sin(fyaw);
      const P = (lx, ly, lz) => [clx + lx * fc - lz * fs, clockY + ly, clz + lx * fs + lz * fc];
      const fDist = cShaftW * 0.5 + 0.26, cCenter = P(0, 0, fDist);
      for (let i = 0; i < 24; i++) {
        const a0 = (i / 24) * TWO_PI, a1 = ((i + 1) / 24) * TWO_PI;
        const p0 = P(Math.cos(a0) * clockR, Math.sin(a0) * clockR, fDist), p1 = P(Math.cos(a1) * clockR, Math.sin(a1) * clockR, fDist);
        mb.pushTri(cCenter[0], cCenter[1], cCenter[2], p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], 0.5, 0.5, 0.5 + Math.cos(a0) * 0.45, 0.5 + Math.sin(a0) * 0.45, 0.5 + Math.cos(a1) * 0.45, 0.5 + Math.sin(a1) * 0.45, 3, 1.0, 0.92, 0.92, 1.0, 0.80, 0.38, 3.1);
      }
      const ringPts = [], ringRads = [];
      for (let i = 0; i <= 24; i++) { const a = (i / 24) * TWO_PI; ringPts.push(P(Math.cos(a) * (clockR + 0.12), Math.sin(a) * (clockR + 0.12), fDist + 0.08)); ringRads.push(0.22); }
      mb.pushTube(ringPts, ringRads, 8, 4, 0.7, 0.9, 0.18, 0.18, 0.22, 0.0, false);
      for (let hr = 0; hr < 12; hr++) {
        const a = (hr / 12) * TWO_PI;
        mb.pushTube([P(Math.cos(a) * (clockR * 0.74), Math.sin(a) * (clockR * 0.74), fDist + 0.14), P(Math.cos(a) * (clockR * 0.94), Math.sin(a) * (clockR * 0.94), fDist + 0.14)], [0.06, 0.06], 4, 4, 0.5, 0.8, 0.12, 0.12, 0.14, 0.0, false);
      }
      mb.pushTube([P(0, 0, fDist + 0.20), P(Math.cos(1.82) * (clockR * 0.52), Math.sin(1.82) * (clockR * 0.52), fDist + 0.20)], [0.13, 0.05], 6, 4, 0.6, 0.9, 0.10, 0.10, 0.12, 0.0, true);
      mb.pushTube([P(0, 0, fDist + 0.26), P(Math.cos(Math.PI) * (clockR * 0.80), Math.sin(Math.PI) * (clockR * 0.80), fDist + 0.26)], [0.09, 0.04], 6, 4, 0.6, 0.9, 0.10, 0.10, 0.12, 0.0, true);
    }

    mb.pushBeveledBox(clx, belFloorY - 0.22, clz, 7.2, 0.22, 7.2, 0, 5, 0.72, 0.96, 0.90, 0.91, 0.94, 0.0, 0.36, true, 0.03);
    mb.pushQuad(clx - 2.6, belFloorY + 0.012, clz + 2.6, clx + 2.6, belFloorY + 0.012, clz + 2.6, clx + 2.6, belFloorY + 0.012, clz - 2.6, clx - 2.6, belFloorY + 0.012, clz - 2.6, 12, 0.88, 0.88, 0.88, 0.88, 0.86, 0.88, 0.92, 0.0, 0.55);
    // Glowing brass return-portal medallion matching belfryReturnPortal (clx - 2.2, belFloorY, clz - 2.2)
    mb.pushLathe(clx - 2.2, belFloorY + 0.006, clz - 2.2, [[0.56, 0.0, 0.82], [0.58, 0.025, 0.96], [0.44, 0.028, 0.92], [0.02, 0.012, 0.86]], 16, 11, 0.94, 0.76, 0.34, 0.45, true);
    mb.pushLathe(clx - 2.2, belFloorY + 0.012, clz - 2.2, [[0.42, 0.0, 0.95], [0.32, 0.018, 1.0], [0.02, 0.018, 0.95]], 16, 15, 1.0, 0.78, 0.34, 1.85, true);

    for (const sx of [-3.5, 3.5]) {
      for (const sz of [-3.5, 3.5]) {
        mb.pushBeveledBox(clx + sx, belY, clz + sz, 1.45, 7.6, 1.45, 0, 1, 0.65, 0.95, stoneR * 1.05, stoneG * 1.05, stoneB * 1.08, 0.0, 0.3, true, 0.07);
        obbColliders.push({ cx: clx + sx, cz: clz + sz, hx: 0.76, hz: 0.76, yaw: 0, y0: belY - 0.5, y1: belY + 7.5 });
      }
    }
    for (const off of [-1.55, 1.55]) {
      for (const side of [-3.5, 3.5]) {
        mb.pushLathe(clx + off, belY, clz + side, [[0.38, 0, 0.7], [0.28, 0.5, 0.9], [0.25, 5.4, 0.95], [0.40, 5.9, 0.9]], 16, 5, 0.94, 0.95, 0.98, 0.0, true);
        mb.pushLathe(clx + side, belY, clz + off, [[0.38, 0, 0.7], [0.28, 0.5, 0.9], [0.25, 5.4, 0.95], [0.40, 5.9, 0.9]], 16, 5, 0.94, 0.95, 0.98, 0.0, true);
      }
    }
    const balusterProfBel = [[0.09, 0.0, 0.52], [0.068, 0.12, 0.74], [0.105, 0.30, 0.92], [0.065, 0.54, 0.86], [0.085, 0.70, 0.92], [0.095, 0.77, 0.84]];
    const belfryBays = [
      { a: -2.76, b: -1.92, count: 2 },
      { a: -1.18, b:  1.18, count: 4 },
      { a:  1.92, b:  2.76, count: 2 }
    ];
    for (let face = 0; face < 4; face++) {
      const fyaw = face * Math.PI * 0.5, fc = Math.cos(fyaw), fs = Math.sin(fyaw);
      for (const bay of belfryBays) {
        const span = bay.b - bay.a, midU = 0.5 * (bay.a + bay.b);
        const pCurb = [clx + midU * fc - 3.45 * fs, belFloorY, clz + midU * fs + 3.45 * fc];
        const pRail = [clx + midU * fc - 3.45 * fs, belFloorY + 0.91, clz + midU * fs + 3.45 * fc];
        mb.pushBeveledBox(pCurb[0], pCurb[1], pCurb[2], span + 0.06, 0.14, 0.34, fyaw, 1, 0.58, 0.88, stoneR * 1.02, stoneG * 1.02, stoneB * 1.05, 0.0, 0.35, true, 0.025);
        mb.pushBeveledBox(pRail[0], pRail[1], pRail[2], span + 0.08, 0.14, 0.38, fyaw, 5, 0.78, 0.96, 0.93, 0.94, 0.97, 0.0, 0.38, false, 0.03);
        for (let bi = 1; bi <= bay.count; bi++) {
          const bu = mix(bay.a, bay.b, bi / (bay.count + 1));
          const bx = clx + bu * fc - 3.45 * fs, bz = clz + bu * fs + 3.45 * fc;
          mb.pushLathe(bx, belFloorY + 0.14, bz, balusterProfBel, 10, 5, 0.92, 0.93, 0.96, 0.0, true);
        }
      }
      const sLan = [clx + 2.75 * fc - 3.12 * fs, belFloorY + 2.25, clz + 2.75 * fs + 3.12 * fc];
      mb.pushWarmLanternHead(sLan[0], sLan[1], sLan[2], 0.32, 0.12, 2.45, true, true);
    }
    wallColliders.push({ ax: clx - 3.6, az: clz - 3.35, bx: clx + 3.6, bz: clz - 3.35, thick: 0.48, y0: belY - 0.5, y1: belY + 7.5 });
    wallColliders.push({ ax: clx - 3.6, az: clz + 3.35, bx: clx + 3.6, bz: clz + 3.35, thick: 0.48, y0: belY - 0.5, y1: belY + 7.5 });
    wallColliders.push({ ax: clx - 3.35, az: clz - 3.6, bx: clx - 3.35, bz: clz + 3.6, thick: 0.48, y0: belY - 0.5, y1: belY + 7.5 });
    wallColliders.push({ ax: clx + 3.35, az: clz - 3.6, bx: clx + 3.35, bz: clz + 3.6, thick: 0.48, y0: belY - 0.5, y1: belY + 7.5 });

    // Turned-Brass Venetian Harbour Spyglass mounted flush on South central balustrade
    {
      const sx = BELFRY_SPYGLASS.x, sy = belFloorY + 1.05, sz = BELFRY_SPYGLASS.z;
      mb.pushLathe(sx, sy, sz, [
        [0.14, 0.0, 0.74], [0.13, 0.025, 0.88], [0.065, 0.045, 0.90],
        [0.042, 0.16, 0.92], [0.058, 0.24, 0.95], [0.036, 0.27, 0.92]
      ], 12, 11, 0.92, 0.74, 0.32, 0.08, true);
      mb.pushTube([[sx - 0.085, sy + 0.42, sz], [sx - 0.085, sy + 0.27, sz], [sx + 0.085, sy + 0.27, sz], [sx + 0.085, sy + 0.42, sz]],
        [0.018, 0.018, 0.018, 0.018], 6, 11, 0.80, 0.94, 0.92, 0.74, 0.32, 0.08, true);
      const spyYaw = 0.14, spyPitch = -0.05;
      const dx = Math.sin(spyYaw) * Math.cos(spyPitch), dy = Math.sin(spyPitch), dz = Math.cos(spyYaw) * Math.cos(spyPitch);
      const pivot = [sx, sy + 0.41, sz];
      const SP = (t) => [pivot[0] + dx * t, pivot[1] + dy * t, pivot[2] + dz * t];
      mb.pushTube([SP(-0.42), SP(-0.28), SP(-0.08), SP(0.22), SP(0.46)], [0.024, 0.034, 0.044, 0.056, 0.064], 12, 11, 0.76, 0.96, 0.94, 0.76, 0.34, 0.10, true);
      mb.pushTube([SP(0.44), SP(0.47)], [0.052, 0.050], 10, 3, 0.90, 1.0, 0.58, 0.82, 1.0, 1.4, true);
      mb.pushTube([SP(-0.44), SP(-0.41)], [0.028, 0.024], 10, 11, 0.82, 0.95, 0.96, 0.80, 0.38, 0.12, true);
      obbColliders.push({ cx: sx, cz: sz, hx: 0.24, hz: 0.36, yaw: 0, y0: belFloorY, y1: belFloorY + 1.9 });
    }

    for (let face = 0; face < 4; face++) {
      const fyaw = face * Math.PI * 0.5, fc = Math.cos(fyaw), fs = Math.sin(fyaw);
      for (const baySpec of [{ c: -2.42, r: 0.95 }, { c: 0.0, r: 1.36 }, { c: 2.42, r: 0.95 }]) {
        const aPts = [], aRads = [];
        for (let s = 0; s <= 8; s++) {
          const ang = Math.PI * (1.0 - s / 8);
          const lx = baySpec.c + Math.cos(ang) * baySpec.r;
          const ly = belY + 5.85 + Math.sin(ang) * (baySpec.r === 1.36 ? 1.42 : 1.15);
          aPts.push([clx + lx * fc - 3.62 * fs, ly, clz + lx * fs + 3.62 * fc]);
          aRads.push(0.26);
        }
        mb.pushTube(aPts, aRads, 8, 1, 0.72, 0.92, stoneR * 1.04, stoneG * 1.04, stoneB * 1.08, 0.0, false);
      }
    }
    mb.pushBeveledBox(clx, belY + 5.25, clz, 6.2, 0.34, 0.38, 0, 6, 0.52, 0.84, 0.34, 0.24, 0.18, 0.0, 0.45, false, 0.03);
    for (const bxBell of [-1.85, 0.0, 1.85]) {
      mb.pushTube([[clx + bxBell, belY + 5.55, clz], [clx + bxBell, belY + 7.55, clz]], [0.06, 0.06], 6, 4, 0.55, 0.85, 0.16, 0.18, 0.22, 0.0, false);
    }
    mb.pushBeveledBox(clx, belY + 7.5, clz, cShaftW + 1.6, 1.25, cShaftW + 1.6, 0, 1, 0.65, 0.98, stoneR * 1.08, stoneG * 1.08, stoneB * 1.1, 0.0, 0.35, false, 0.08);
    // Layer 20: Verdigris Copper Belfry Pyramid Spire
    mb.pushBeveledBox(clx, belY + 8.65, clz, cShaftW + 1.85, 0.22, cShaftW + 1.85, 0, 20, 0.68, 0.95, 0.64, 0.86, 0.76, 0.0, 0.35, false, 0.03);
    mb.pushLathe(clx, belY + 8.8, clz, [[5.5, 0.0, 0.75], [3.5, 4.6, 0.88], [1.6, 9.2, 0.95], [0.12, 13.0, 1.0]], 4, 20, 0.72, 0.92, 0.82, 0.0, false, Math.PI * 0.25);

    const cTop = belY + 21.7;
    mb.pushLathe(clx, cTop - 0.1, clz, [[0.22, 0, 0.9], [0.48, 0.42, 1.0], [0.18, 0.85, 0.95]], 16, 4, 0.96, 0.78, 0.34, 0.45, true);
    mb.pushBeveledBox(clx, cTop + 0.7, clz, 0.24, 3.2, 0.24, 0, 4, 0.9, 1.0, 0.98, 0.82, 0.36, 0.5, 0.5, true, 0.03);
    mb.pushBeveledBox(clx, cTop + 2.35, clz, 1.7, 0.24, 0.19, 0, 4, 0.9, 1.0, 0.98, 0.82, 0.36, 0.5, 0.5, true, 0.03);

    lights.push({ x: 0, y: 5.5, z: fz + 3.0, r: 1.0, g: 0.70, b: 0.32, radius: 26.0 });
    lights.push({ x: 0, y: 18.5, z: fz + 3.4, r: 1.0, g: 0.68, b: 0.35, radius: 24.0 });
    lights.push({ x: clx, y: clockY, z: clz + 6.0, r: 1.0, g: 0.78, b: 0.38, radius: 26.0 });
    lights.push({ x: clx, y: belFloorY + 3.6, z: clz, r: 1.0, g: 0.66, b: 0.28, radius: 22.0 });
    cones.push({ x: 0, y: 24.0, z: fz + 14.0, r: 0.58, g: 0.74, b: 1.0, height: 24.0, radius: 6.5 });
    perches.push({ x: clx + 4.0, y: belY + 8.9, z: clz + 4.0 });
  }

  // ==========================================================================
  // 7. STEPPED MEMORIAL FOUNTAIN, VICTORY COLUMNS & GRAND PIAZZA SAN MARCO
  // ==========================================================================

  function buildStoneWellAndPlazaProps(mb, lights, cones, colliders, obbColliders, perches) {
    const wx = 0.0, wz = 18.0, wy = getTerrainHeight(wx, wz);

    // 24-sided Sculpted Stepped Memorial Fountain at Piazza center (0, 18)
    {
      const segs = 24;
      const emitWellRing = (r0b, y0b, r1b, y1b, aoB, aoT, shade = 1.0, uvS = 0.52, inside = false) => {
        for (let i = 0; i < segs; i++) {
          const a0 = (i / segs) * TWO_PI, a1 = ((i + 1) / segs) * TWO_PI;
          const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
          const p00 = [wx + r0b * c0, wy + y0b, wz + r0b * s0];
          const p10 = [wx + r0b * c1, wy + y0b, wz + r0b * s1];
          const p01 = [wx + r1b * c0, wy + y1b, wz + r1b * s0];
          const p11 = [wx + r1b * c1, wy + y1b, wz + r1b * s1];
          const arcW = Math.max(0.08, 0.5 * (r0b + r1b) * (TWO_PI / segs)) * uvS;
          const runH = Math.max(0.04, Math.hypot(r1b - r0b, y1b - y0b)) * uvS;
          const uOff = (i % 2) * 0.5;
          if (!inside) {
            mb.pushQuad(p00[0], p00[1], p00[2], p01[0], p01[1], p01[2], p11[0], p11[1], p11[2], p10[0], p10[1], p10[2],
              1, aoB, aoT, aoT, aoB, 0.90 * shade, 0.91 * shade, 0.95 * shade, 0.0, uvS,
              [uOff, 0, uOff, runH, uOff + arcW, runH, uOff + arcW, 0]);
          } else {
            mb.pushQuad(p10[0], p10[1], p10[2], p11[0], p11[1], p11[2], p01[0], p01[1], p01[2], p00[0], p00[1], p00[2],
              1, aoB, aoT, aoT, aoB, 0.84 * shade, 0.85 * shade, 0.90 * shade, 0.0, uvS,
              [uOff, 0, uOff, runH, uOff + arcW, runH, uOff + arcW, 0]);
          }
        }
      };
      // Three wide stepped octagonal/circular Istrian stone plinths
      emitWellRing(3.40, 0.00, 3.36, 0.19, 0.34, 0.78, 0.95, 0.45);
      emitWellRing(3.36, 0.19, 2.84, 0.22, 0.80, 0.86, 1.00, 0.45);
      emitWellRing(2.84, 0.22, 2.80, 0.42, 0.52, 0.86, 0.96, 0.45);
      emitWellRing(2.80, 0.42, 2.26, 0.44, 0.86, 0.92, 1.02, 0.45);
      emitWellRing(2.26, 0.44, 1.62, 0.44, 0.88, 0.78, 0.98, 0.45);
      // Molded fountain basin & coping rim
      emitWellRing(1.62, 0.44, 1.58, 0.56, 0.42, 0.72, 0.94, 0.52);
      emitWellRing(1.58, 0.56, 1.44, 0.64, 0.72, 0.80, 0.98, 0.52);
      emitWellRing(1.44, 0.64, 1.54, 1.18, 0.78, 0.88, 0.99, 0.52);
      emitWellRing(1.54, 1.18, 1.70, 1.32, 0.70, 0.86, 1.04, 0.58);
      emitWellRing(1.70, 1.32, 1.70, 1.46, 0.86, 0.95, 1.06, 0.58);
      emitWellRing(1.70, 1.46, 1.66, 1.49, 0.95, 0.98, 1.08, 0.58);
      emitWellRing(1.66, 1.49, 1.24, 1.49, 0.98, 0.94, 1.06, 0.58);
      emitWellRing(1.24, 1.49, 1.20, 1.42, 0.94, 0.82, 1.00, 0.58);
      emitWellRing(1.20, 1.42, 1.18, 0.65, 0.78, 0.36, 0.84, 0.50);
      // Shimmering basin water disc (layer 7)
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * TWO_PI, a1 = ((i + 1) / segs) * TWO_PI;
        mb.pushTri(wx, wy + 1.28, wz,
          wx + Math.cos(a1) * 1.19, wy + 1.28, wz + Math.sin(a1) * 1.19,
          wx + Math.cos(a0) * 1.19, wy + 1.28, wz + Math.sin(a0) * 1.19,
          0.5, 0.5, 0.5 + Math.cos(a1) * 0.4, 0.5 + Math.sin(a1) * 0.4, 0.5 + Math.cos(a0) * 0.4, 0.5 + Math.sin(a0) * 0.4,
          7, 0.82, 0.82, 0.82, 0.22, 0.34, 0.42, 0.08);
      }
      // Central tiered marble pedestal & Verdigris bronze urn
      mb.pushLathe(wx, wy + 0.65, wz, [
        [0.44, 0.0, 0.52], [0.34, 0.35, 0.72], [0.24, 0.95, 0.86], [0.88, 1.32, 0.94],
        [0.92, 1.44, 0.98], [0.22, 1.46, 0.88], [0.16, 2.15, 0.92], [0.46, 2.38, 0.96], [0.06, 2.75, 1.0]
      ], 16, 20, 0.70, 0.90, 0.82, 0.0, true);
    }

    const archPts = [], archRads = [];
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI * (1.0 - i / 16);
      archPts.push([wx + Math.cos(a) * 1.46, wy + 1.45 + Math.sin(a) * 2.25, wz]);
      archRads.push(0.056);
    }
    mb.pushTube(archPts, archRads, 8, 4, 0.65, 0.90, 0.20, 0.22, 0.26, 0.0, true);
    for (const side of [-1, 1]) {
      mb.pushTube([[wx + side * 1.44, wy + 1.80, wz], [wx + side * 1.76, wy + 2.35, wz], [wx + side * 1.48, wy + 2.85, wz], [wx + side * 1.12, wy + 3.05, wz]],
        [0.036, 0.032, 0.028, 0.022], 8, 4, 0.70, 0.92, 0.20, 0.22, 0.26, 0.0, true);
    }
    mb.pushLathe(wx, wy + 3.68, wz, [[0.14, 0, 0.8], [0.05, 0.22, 0.9], [0.015, 0.52, 1.0]], 12, 4, 0.22, 0.24, 0.28, 0.0, true);

    const roseAngles = [0.25, 0.52, 0.82, 1.25, 1.55, 2.05, 2.60, 4.95, 5.45];
    for (let i = 0; i < roseAngles.length; i++) {
      const a = roseAngles[i], rr = 1.42 + (i % 2) * 0.09;
      mb.pushWhiteRose(wx + Math.cos(a) * rr, wy + 1.53, wz + Math.sin(a) * rr, 0.92 + (i % 3) * 0.14, a + 0.5, 0.28 * Math.sin(a), -0.28 * Math.cos(a));
    }
    mb.pushCandle(wx + 2.02, wy + 0.44, wz + 1.08, 0.42, 0.08);
    mb.pushCandle(wx + 1.78, wy + 0.44, wz + 1.44, 0.28, 0.07);
    mb.pushCandle(wx - 1.96, wy + 0.44, wz + 1.14, 0.36, 0.075);
    mb.pushCandle(wx - 1.68, wy + 0.44, wz + 1.52, 0.22, 0.065);

    lights.push({ x: wx, y: wy + 2.1, z: wz + 1.1, r: 1.0, g: 0.68, b: 0.32, radius: 16.0 });
    colliders.push({ x: wx, z: wz, r: 2.75 });
    perches.push({ x: wx, y: wy + 3.75, z: wz });

    // Twin Monumental Victory Columns at x = ±14.0, z = 68.0 overlooking the South Lagoon Promenade
    for (const side of [-1, 1]) {
      const vx = side * 14.0, vz = 68.0, vy = getWalkableHeight(vx, vz);
      // 3-tier octagonal stepped Istrian stone plinth
      mb.pushLathe(vx, vy, vz, [
        [2.65, 0.0, 0.42], [2.58, 0.32, 0.78], [2.12, 0.34, 0.82],
        [2.05, 0.66, 0.86], [1.62, 0.68, 0.90], [1.56, 1.02, 0.94], [0.95, 1.04, 0.92]
      ], 8, 1, 0.90, 0.91, 0.95, 0.0, true, Math.PI / 8);
      // Tall marble column pedestal & fluted shaft (13.4m) + Corinthian capital
      mb.pushBeveledBox(vx, vy + 1.02, vz, 1.65, 1.85, 1.65, 0, 1, 0.56, 0.92, 0.92, 0.92, 0.96, 0.0, 0.32, true, 0.05);
      mb.pushLathe(vx, vy + 2.86, vz, [
        [0.84, 0.0, 0.62], [0.76, 0.38, 0.84], [0.68, 0.65, 0.90], [0.64, 5.5, 0.94],
        [0.58, 11.2, 0.96], [0.68, 11.55, 0.92], [0.88, 12.15, 0.98], [0.92, 12.38, 0.94]
      ], 16, 5, 0.93, 0.94, 0.97, 0.0, true);
      mb.pushBeveledBox(vx, vy + 15.22, vz, 1.72, 0.32, 1.72, 0, 1, 0.78, 0.96, 0.95, 0.94, 0.97, 0.0, 0.34, true, 0.04);
      // Gilded/Verdigris winged Lion / Victory emblem perched atop abacus
      mb.pushLathe(vx, vy + 15.54, vz, [
        [0.52, 0.0, 0.74], [0.58, 0.45, 0.88], [0.42, 0.98, 0.94], [0.54, 1.32, 0.98], [0.18, 1.65, 1.0]
      ], 12, 11, 0.92, 0.74, 0.30, 0.14, true);
      mb.pushBeveledBox(vx, vy + 16.35, vz, 1.82, 0.48, 0.28, side * 0.25, 11, 0.82, 0.96, 0.94, 0.76, 0.34, 0.16, 0.6, true, 0.04);
      // Base lanterns
      for (const lOff of [-1.25, 1.25]) {
        mb.pushWarmLanternHead(vx + lOff, vy + 1.06, vz + 1.25, 0.38, 0.13, 2.40, true, true);
      }
      lights.push({ x: vx, y: vy + 2.4, z: vz + 1.6, r: 1.0, g: 0.72, b: 0.34, radius: 15.0 });
      colliders.push({ x: vx, z: vz, r: 2.05 });
      perches.push({ x: vx, y: vy + 16.85, z: vz });
    }

    // South Lagoon Promenade Balustrade along z = 87.5 (leaving central [-7.5..+7.5] open to Lagoon Pier!)
    {
      const balProf = [[0.09, 0.0, 0.52], [0.068, 0.12, 0.74], [0.105, 0.30, 0.92], [0.065, 0.54, 0.86], [0.085, 0.70, 0.92], [0.095, 0.77, 0.84]];
      for (const seg of [[-50.5, -7.5], [7.5, 50.5]]) {
        const xA = seg[0], xB = seg[1], span = xB - xA, midX = 0.5 * (xA + xB);
        mb.pushBeveledBox(midX, 0.0, 87.5, span, 0.16, 0.38, 0, 1, 0.58, 0.88, 0.90, 0.91, 0.95, 0.0, 0.35, true, 0.025);
        mb.pushBeveledBox(midX, 0.93, 87.5, span, 0.14, 0.42, 0, 5, 0.78, 0.96, 0.93, 0.94, 0.97, 0.0, 0.38, false, 0.03);
        const nB = Math.floor(span / 0.85);
        for (let bi = 0; bi <= nB; bi++) {
          const bx = mix(xA + 0.5, xB - 0.5, bi / Math.max(1, nB));
          if (bi % 8 === 0) {
            mb.pushBeveledBox(bx, 0.0, 87.5, 0.52, 1.16, 0.52, 0, 1, 0.62, 0.94, 0.92, 0.93, 0.96, 0.0, 0.35, true, 0.03);
          } else {
            mb.pushLathe(bx, 0.16, 87.5, balProf, 8, 5, 0.92, 0.93, 0.96, 0.0, true);
          }
        }
        obbColliders.push({ cx: midX, cz: 87.5, hx: span * 0.5, hz: 0.28, yaw: 0, y0: 0, y1: 1.2 });
      }
    }

    const plazaLamps = [
      [-32.0,  56.0], [ 32.0,  56.0],
      [-32.0,  26.0], [ 32.0,  26.0],
      [-32.0,  -4.0], [ 32.0,  -4.0],
      [-32.0, -34.0], [ 32.0, -34.0],
      [-18.0,  44.0], [ 18.0,  44.0],
      [-18.0, -46.0], [ 18.0, -46.0],
      [ 46.0,  16.0], [-46.0,  16.0]
    ];
    for (let i = 0; i < plazaLamps.length; i++) {
      const lx = plazaLamps[i][0], lz = plazaLamps[i][1];
      mb.pushStreetLamp(lx, getTerrainHeight(lx, lz), lz, 6.2, i % 2 === 0 ? 0 : Math.PI, lights, cones, i < 8);
      colliders.push({ x: lx, z: lz, r: 0.48 });
    }

    // Plaza Colonnade Ornate Wrought-Iron & Slatted-Timber Café Benches (along x = ±47.4, clear of portico archways!)
    const randWell = mulberry32(2207);
    const hasProps = !!(NS.PROP_ASSETS && NS.PROP_ASSETS.ready);
    for (const side of [-1, 1]) {
      const colX = side * 47.4;
      const faceYaw = side > 0 ? Math.PI : 0.0; // -side direction faces inward toward Piazza center
      for (const bz of [43.0, 21.0, -1.0, -23.0]) {
        pushBenchWithAnchor(mb, obbColliders, colX, bz, side > 0 ? Math.PI : 0.0, 'piazza_col');
      }
      for (const pzPlanter of [62.0, 14.0, -18.0, -46.0]) {
        const pxPlanter = side * 46.2, pyPlanter = getTerrainHeight(pxPlanter, pzPlanter);
        if (hasProps) {
          mb.emitBakedProp('planter_urn', pxPlanter - 0.06, pyPlanter + 0.008, pzPlanter, side * 0.35, 1.26, 1.18, 1.26, 16, [0.80, 0.56, 0.43], 1.0, 0.0);
          mb.emitBakedProp('shrub_clump', pxPlanter, pyPlanter + 0.59, pzPlanter, side * 0.8 + pzPlanter * 0.05, 0.68, 0.88, 0.68, 17, [0.27, 0.42, 0.28], 1.0, 0.0);
        } else {
          mb.pushFlowerPlanter(pxPlanter, pyPlanter, pzPlanter, side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, randWell);
        }
        colliders.push({ x: pxPlanter, z: pzPlanter, r: 0.56 });
      }
      // Outdoor Venetian café groupings tucked cleanly between palazzo doorways & clear of z=21 sottoportego/nav paths and x=±48.2 walker loops!
      const cafeZs = [43.0, 27.0, -1.0, -23.0, -41.0];
      for (let cti = 0; cti < cafeZs.length; cti++) {
        const tz = cafeZs[cti];
        const tx = side * 42.6, ty = getTerrainHeight(tx, tz);
        if (hasProps) {
          mb.emitBakedProp('cafe_table', tx, ty + 0.004, tz, side * 0.25 + cti * 0.4, 1.08, 1.08, 1.08, 14, [0.54, 0.42, 0.32], 1.0, 0.0);
          // Paired slim wrought-iron bistro chairs north/south of table (leaving E/W walker & chase lanes open)
          for (const czDir of [-1, 1]) {
            const chz = tz + czDir * 0.66;
            const chYaw = czDir < 0 ? 0.0 : Math.PI;
            mb.pushBeveledBox(tx, ty + 0.43, chz, 0.38, 0.045, 0.38, chYaw, 26, 0.45, 0.82, 0.16, 0.18, 0.21, 0.0, 0.8, true, 0.01);
            mb.pushTube([
              [tx - 0.17, ty + 0.46, chz + czDir * 0.16],
              [tx - 0.14, ty + 0.82, chz + czDir * 0.20],
              [tx + 0.14, ty + 0.82, chz + czDir * 0.20],
              [tx + 0.17, ty + 0.46, chz + czDir * 0.16]
            ], [0.016, 0.016, 0.016, 0.016], 4, 26, 0.48, 0.86, 0.16, 0.18, 0.21, 0.0, false);
          }
          mb.pushLathe(tx, ty + 0.80, tz, [[0.06, 0.0, 0.9], [0.09, 0.11, 1.0], [0.08, 0.22, 1.0], [0.05, 0.25, 0.95]], 12, 15, 1.0, 0.68, 0.24, 2.35, true);
        } else {
          mb.pushLathe(tx, ty, tz, [[0.36, 0.0, 0.42], [0.09, 0.12, 0.68], [0.06, 0.72, 0.82], [0.16, 0.76, 0.72]], 12, 4, 0.16, 0.18, 0.22, 0.0, true);
          mb.pushLathe(tx, ty + 0.76, tz, [[0.52, 0.0, 0.78], [0.54, 0.05, 0.96], [0.02, 0.05, 0.94]], 16, 5, 0.92, 0.93, 0.96, 0.0, true);
          mb.pushLathe(tx, ty + 0.81, tz, [[0.065, 0.0, 0.9], [0.095, 0.12, 1.0], [0.085, 0.24, 1.0], [0.055, 0.27, 0.95]], 14, 15, 1.0, 0.68, 0.24, 2.45, true);
        }
        colliders.push({ x: tx, z: tz, r: 0.76 });
        if (cti >= 1 && cti <= 3) {
          lights.push({ x: tx, y: ty + 1.25, z: tz, r: 1.0, g: 0.68, b: 0.30, radius: 9.5 });
        }
      }
    }
    if (hasProps) {
      // Sculpted Piazza North/South archway urns & street drain grates at Piazzetta corners
      for (const [ux, uz] of [[-12.5, 68.0], [12.5, 68.0]]) {
        const uy = getTerrainHeight(ux, uz);
        mb.emitBakedProp('planter_urn', ux - 0.06, uy + 0.008, uz, 0.2, 1.24, 1.15, 1.24, 16, [0.80, 0.56, 0.43], 1.0, 0.0);
        mb.emitBakedProp('shrub_clump', ux, uy + 0.58, uz, 0.7, 0.68, 0.86, 0.68, 17, [0.27, 0.42, 0.28], 1.0, 0.0);
        colliders.push({ x: ux, z: uz, r: 0.55 });
      }
      for (const [gx, gz] of [[-8.5, 72.0], [8.5, 72.0], [-81.3, 18.0], [-81.3, -24.0]]) {
        const gy = getTerrainHeight(gx, gz);
        mb.emitBakedProp('drain_grate', gx, gy + 0.008, gz, 0.0, 0.56, 0.22, 0.74, 26, [0.18, 0.20, 0.23], 1.0, 0.0);
      }
    }
    for (let i = 0; i < 34; i++) {
      const a = randWell() * TWO_PI;
      const rad = 3.6 + randWell() * 3.8;
      const pxP = wx + Math.cos(a) * rad, pzP = wz + Math.sin(a) * rad;
      const pyP = getWalkableHeight(pxP, pzP) + 0.006;
      mb.pushRosePetal(pxP, pyP, pzP, 0.9 + randWell() * 0.65, randWell() * TWO_PI, (randWell() - 0.5) * 0.8);
    }

    // 7B. Vintage Venetian Newsstand Kiosk (Edicola) on SW Plaza Promenade (-24.0, 52.0)
    {
      const kx = -24.0, kz = 52.0, ky = getWalkableHeight(kx, kz), kyaw = -0.35;
      const kc = Math.cos(kyaw), ks = Math.sin(kyaw);
      const PK = (lx, ly, lz) => [kx + lx * kc - lz * ks, ky + ly, kz + lx * ks + lz * kc];
      mb.pushBeveledBox(kx, ky, kz, 2.06, 0.14, 1.62, kyaw, 1, 0.36, 0.84, 0.82, 0.84, 0.88, 0.0, 0.36, true, 0.03);
      mb.pushBeveledBox(kx, ky + 0.14, kz, 1.88, 1.02, 1.44, kyaw, 6, 0.42, 0.86, 0.18, 0.30, 0.24, 0.0, 0.48, true, 0.03);
      for (const sx of [-0.86, 0.86]) {
        for (const sz of [-0.64, 0.64]) {
          const pp = PK(sx, 0.14, sz);
          mb.pushBeveledBox(pp[0], pp[1], pp[2], 0.16, 2.38, 0.16, kyaw, 6, 0.48, 0.88, 0.22, 0.34, 0.27, 0.0, 0.52, true, 0.02);
        }
      }
      mb.pushWindowBox(kx, ky + 1.16, kz, 1.72, 1.12, 1.28, kyaw, 3745, true, 0.30, 0.94, 0.76, 0.48);
      const cntP = PK(0, 1.06, 0.82);
      mb.pushBeveledBox(cntP[0], cntP[1], cntP[2], 1.64, 0.09, 0.36, kyaw, 6, 0.58, 0.88, 0.42, 0.28, 0.20, 0.0, 0.55, true, 0.02);
      for (const nx of [-0.46, 0.0, 0.46]) {
        const np = PK(nx, 1.15, 0.84);
        mb.pushBeveledBox(np[0], np[1], np[2], 0.34, 0.08, 0.24, kyaw + (nx * 0.15), 15, 0.82, 0.95, 0.94, 0.90, 0.78, 0.05, 0.8, false, 0.008);
      }
      const awnP = PK(0, 2.26, 0.92);
      mb.pushBeveledBox(awnP[0], awnP[1], awnP[2], 1.96, 0.10, 0.68, kyaw, 7, 0.64, 0.90, 0.26, 0.10, 0.11, 0.0, 0.75, false, 0.02);
      mb.pushBeveledBox(kx, ky + 2.48, kz, 2.18, 0.18, 1.74, kyaw, 6, 0.62, 0.92, 0.20, 0.32, 0.26, 0.0, 0.50, false, 0.04);
      mb.pushLathe(kx, ky + 2.66, kz, [[1.32, 0.0, 0.74], [0.92, 0.52, 0.86], [0.36, 0.95, 0.94], [0.06, 1.24, 1.0]], 4, 20, 0.64, 0.86, 0.78, 0.0, false, kyaw + Math.PI * 0.25);
      mb.pushLathe(kx, ky + 3.86, kz, [[0.10, 0.0, 0.84], [0.14, 0.12, 0.96], [0.02, 0.42, 1.0]], 10, 11, 0.94, 0.76, 0.34, 0.12, true);
      lights.push({ x: cntP[0], y: ky + 1.85, z: cntP[2] + 0.35, r: 1.0, g: 0.72, b: 0.34, radius: 11.5 });
      obbColliders.push({ cx: kx, cz: kz, hx: 1.05, hz: 0.90, yaw: kyaw, y0: ky, y1: ky + 3.2 });
      _EXTERIOR_PROP_ANCHORS.push({ id: 'prop_kiosk_clipping', kind: 'clipping', x: cntP[0], y: ky + 1.15, z: cntP[2], indoor: false, buildingId: null });
    }

    // 7C. Plaza Promenade Benches around Memorial Fountain & South Lagoon
    for (const [bx, bz, byaw] of [
      [-14.5,  18.0, 0.0],
      [ 14.5,  18.0, Math.PI],
      [-26.0,  78.0, Math.PI * 0.5],
      [ 26.0,  78.0, Math.PI * 0.5],
      [-24.0, -34.0, Math.PI * 0.5],
      [ 24.0, -34.0, Math.PI * 0.5]
    ]) {
      pushBenchWithAnchor(mb, obbColliders, bx, bz, byaw, 'piazza_prom');
    }

    // 7D. Parked White-Rose Flower-Seller Cart at East Piazza Promenade (34.0, 24.0)
    {
      const fx = 34.0, fz = 24.0, fy = getWalkableHeight(fx, fz), fyaw = 0.18;
      const fc = Math.cos(fyaw), fs = Math.sin(fyaw);
      const PF = (lx, ly, lz) => [fx + lx * fc - lz * fs, fy + ly, fz + lx * fs + lz * fc];
      // Wooden cart bed & side rails
      mb.pushBeveledBox(fx, fy + 0.56, fz, 1.08, 0.12, 1.88, fyaw, 6, 0.48, 0.84, 0.44, 0.32, 0.22, 0.0, 0.55, true, 0.02);
      for (const sx of [-0.49, 0.49]) {
        const rp = PF(sx, 0.68, 0.0);
        mb.pushBeveledBox(rp[0], rp[1], rp[2], 0.06, 0.28, 1.86, fyaw, 6, 0.56, 0.88, 0.40, 0.28, 0.20, 0.0, 0.60, true, 0.012);
      }
      // Rear axle & twin 10-spoked wooden carriage wheels + front iron prop stand + pull handles
      mb.pushTube([PF(-0.62, 0.44, 0.18), PF(0.62, 0.44, 0.18)], [0.04, 0.04], 6, 4, 0.45, 0.72, 0.18, 0.20, 0.24, 0.0, true);
      for (const sx of [-0.58, 0.58]) {
        const wPts = [];
        for (let s = 0; s <= 16; s++) {
          const a = (s / 16) * TWO_PI;
          wPts.push(PF(sx, 0.44 + Math.sin(a) * 0.43, 0.18 + Math.cos(a) * 0.43));
        }
        mb.pushTube(wPts, wPts.map(() => 0.032), 6, 6, 0.52, 0.82, 0.36, 0.24, 0.17, 0.0, false);
        for (let sp = 0; sp < 8; sp++) {
          const sa = (sp / 8) * TWO_PI;
          mb.pushTube([PF(sx, 0.44, 0.18), PF(sx, 0.44 + Math.sin(sa) * 0.40, 0.18 + Math.cos(sa) * 0.40)], [0.016, 0.014], 4, 6, 0.55, 0.78, 0.42, 0.30, 0.21, 0.0, false);
        }
      }
      for (const sx of [-0.36, 0.36]) {
        mb.pushTube([PF(sx, 0.56, -0.76), PF(sx, 0.02, -0.76)], [0.028, 0.024], 5, 4, 0.42, 0.75, 0.16, 0.18, 0.22, 0.0, true);
        mb.pushTube([PF(sx, 0.58, 0.92), PF(sx, 0.66, 1.48)], [0.026, 0.022], 5, 6, 0.58, 0.84, 0.42, 0.30, 0.21, 0.0, true);
      }
      // 4 wrought-iron canopy corner posts + pitched striped awning canopy
      for (const sx of [-0.48, 0.48]) {
        for (const sz of [-0.86, 0.86]) {
          mb.pushTube([PF(sx, 0.68, sz), PF(sx, 2.02, sz)], [0.022, 0.020], 5, 4, 0.58, 0.88, 0.16, 0.18, 0.22, 0.0, false);
        }
      }
      const cAwn = PF(0, 2.02, 0);
      mb.pushBeveledBox(cAwn[0], cAwn[1], cAwn[2], 1.24, 0.14, 1.98, fyaw, 7, 0.68, 0.94, 0.13, 0.24, 0.16, 0.0, 0.80, false, 0.03);
      // Zinc flower buckets & overflowing white roses arranged on the cart bed
      for (const [bxL, bzL, nR] of [[-0.24, -0.50, 5], [0.24, -0.46, 5], [-0.22, 0.08, 6], [0.24, 0.12, 5], [0.0, 0.58, 6]]) {
        const bp = PF(bxL, 0.68, bzL);
        mb.pushLathe(bp[0], bp[1], bp[2], [[0.14, 0.0, 0.52], [0.19, 0.28, 0.82], [0.20, 0.30, 0.88]], 10, 11, 0.62, 0.66, 0.70, 0.0, true);
        for (let ri = 0; ri < nR; ri++) {
          const ra = (ri / nR) * TWO_PI + bzL;
          const rr = ri === 0 ? 0.02 : 0.12;
          mb.pushWhiteRose(bp[0] + Math.cos(ra) * rr, bp[1] + 0.44 + (ri % 2) * 0.08, bp[2] + Math.sin(ra) * rr, 0.78 + (ri % 2) * 0.12, ra, 0.20 * Math.sin(ra), -0.20 * Math.cos(ra));
        }
      }
      // Hanging warm brass lantern on front-left cart post
      const lp = PF(-0.56, 1.78, 0.86);
      mb.pushWarmLanternHead(lp[0], lp[1] - 0.04, lp[2], 0.24, 0.10, 2.35, true, true);
      lights.push({ x: lp[0], y: lp[1] + 0.12, z: lp[2], r: 1.0, g: 0.70, b: 0.32, radius: 9.5 });
      obbColliders.push({ cx: fx, cz: fz, hx: 0.66, hz: 1.08, yaw: fyaw, y0: fy, y1: fy + 2.2 });
    }

    // 7E. 19th-Century Victorian Black Lacquered Brougham Carriage at East Plaza Curb (26.0, y, 44.0, yaw = 0.22)
    {
      const cx = 26.0, cz = 44.0, cy = getWalkableHeight(cx, cz), cyaw = 0.22;
      const cc = Math.cos(cyaw), cs = Math.sin(cyaw);
      const PC = (lx, ly, lz) => [cx + lx * cc - lz * cs, cy + ly, cz + lx * cs + lz * cc];
      const qC = (a, b, c, d, layer, ao0, ao1, ao2, ao3, r, g, bCol, em = 0.0, uvS = 0.6) => {
        const p0 = PC(a[0], a[1], a[2]), p1 = PC(b[0], b[1], b[2]), p2 = PC(c[0], c[1], c[2]), p3 = PC(d[0], d[1], d[2]);
        mb.pushQuad(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2],
          layer, ao0, ao1, ao2, ao3, r, g, bCol, em, uvS);
      };

      // Undercarriage chassis frame, front/rear axles, elliptical leaf springs & twin draft shaft poles
      mb.pushBeveledBox(cx, cy + 0.44, cz, 1.04, 0.09, 2.38, cyaw, 4, 0.36, 0.68, 0.12, 0.13, 0.16, 0.0, 0.5, true, 0.015);
      mb.pushTube([PC(-0.74, 0.43,  0.86), PC(0.74, 0.43,  0.86)], [0.036, 0.036], 6, 4, 0.45, 0.72, 0.14, 0.15, 0.18, 0.0, true);
      mb.pushTube([PC(-0.78, 0.54, -0.78), PC(0.78, 0.54, -0.78)], [0.040, 0.040], 6, 4, 0.45, 0.72, 0.14, 0.15, 0.18, 0.0, true);
      for (const sx of [-0.46, 0.46]) {
        // C-scroll leaf spring suspension
        mb.pushTube([PC(sx, 0.44, 0.86), PC(sx, 0.66, 0.74), PC(sx, 0.64, 0.52)], [0.024, 0.022, 0.022], 5, 4, 0.5, 0.75, 0.16, 0.17, 0.21, 0.0, false);
        mb.pushTube([PC(sx, 0.55, -0.78), PC(sx, 0.72, -0.62), PC(sx, 0.68, -0.42)], [0.026, 0.024, 0.024], 5, 4, 0.5, 0.75, 0.16, 0.17, 0.21, 0.0, false);
        // Forward horse shaft poles
        mb.pushTube([PC(sx * 0.85, 0.54, 1.15), PC(sx * 0.76, 0.68, 1.98), PC(sx * 0.68, 0.76, 2.72)], [0.028, 0.024, 0.020], 6, 6, 0.54, 0.86, 0.22, 0.16, 0.12, 0.0, true);
      }

      // 4 Spoked Wooden Carriage Wheels (8 spokes + iron rims + brass hubs)
      const wheelSpecs = [
        { wx: -0.74, wz:  0.86, r: 0.43 },
        { wx:  0.74, wz:  0.86, r: 0.43 },
        { wx: -0.78, wz: -0.78, r: 0.54 },
        { wx:  0.78, wz: -0.78, r: 0.54 }
      ];
      for (const w of wheelSpecs) {
        const rimPts = [];
        for (let s = 0; s <= 14; s++) {
          const a = (s / 14) * TWO_PI;
          rimPts.push(PC(w.wx, w.r + Math.sin(a) * w.r, w.wz + Math.cos(a) * w.r));
        }
        mb.pushTube(rimPts, rimPts.map(() => 0.032), 6, 4, 0.52, 0.82, 0.12, 0.13, 0.16, 0.0, false);
        for (let sp = 0; sp < 8; sp++) {
          const sa = (sp / 8) * TWO_PI;
          mb.pushTube([PC(w.wx, w.r, w.wz), PC(w.wx, w.r + Math.sin(sa) * (w.r - 0.02), w.wz + Math.cos(sa) * (w.r - 0.02))],
            [0.018, 0.015], 4, 6, 0.55, 0.82, 0.36, 0.24, 0.16, 0.0, false);
        }
        const hubA = PC(w.wx - 0.06, w.r, w.wz), hubB = PC(w.wx + 0.06, w.r, w.wz);
        mb.pushTube([hubA, hubB], [0.055, 0.055], 8, 11, 0.72, 0.94, 0.90, 0.72, 0.30, 0.06, true);
      }

      // Curved Black Lacquered Brougham Passenger Cab + Lower Boat-Sided Belly (layer 4)
      const cabPos = PC(0, 0.64, -0.36);
      mb.pushBeveledBox(cabPos[0], cabPos[1], cabPos[2], 1.32, 0.68, 1.56, cyaw, 4, 0.42, 0.84, 0.05, 0.055, 0.075, 0.0, 0.45, false, 0.07);
      // Curved under-boot rocker panel & side boarding step
      const bootPos = PC(0, 0.60, 0.54);
      mb.pushBeveledBox(bootPos[0], bootPos[1], bootPos[2], 1.12, 0.44, 0.62, cyaw, 4, 0.42, 0.78, 0.05, 0.055, 0.075, 0.0, 0.45, false, 0.05);
      for (const side of [-1, 1]) {
        const stp = PC(side * 0.72, 0.40, -0.22);
        mb.pushBeveledBox(stp[0], stp[1], stp[2], 0.20, 0.045, 0.36, cyaw, 4, 0.50, 0.82, 0.18, 0.19, 0.22, 0.0, 0.5, true, 0.01);
        // Brass door handle
        const hdl = PC(side * 0.675, 1.18, -0.24);
        mb.pushBeveledBox(hdl[0], hdl[1], hdl[2], 0.03, 0.04, 0.14, cyaw, 11, 0.80, 0.95, 0.94, 0.76, 0.32, 0.08, 0.8, false, 0.005);
      }
      // Upper Cab Window Frame Posts + Rear Solid Quarter Panel (layer 4)
      const rearCab = PC(0, 1.30, -0.84);
      mb.pushBeveledBox(rearCab[0], rearCab[1], rearCab[2], 1.30, 0.78, 0.58, cyaw, 4, 0.65, 0.92, 0.06, 0.065, 0.085, 0.0, 0.45, true, 0.04);
      for (const pxL of [-0.62, 0.62]) {
        for (const pzL of [-0.54, 0.38]) {
          const postP = PC(pxL, 1.30, pzL);
          mb.pushBeveledBox(postP[0], postP[1], postP[2], 0.09, 0.78, 0.09, cyaw, 4, 0.68, 0.92, 0.06, 0.065, 0.085, 0.0, 0.5, true, 0.015);
        }
        // Horizontal window sill & sash mullion
        const sillP = PC(pxL, 1.30, -0.08);
        mb.pushBeveledBox(sillP[0], sillP[1], sillP[2], 0.08, 0.06, 0.88, cyaw, 4, 0.72, 0.90, 0.07, 0.075, 0.095, 0.0, 0.5, true, 0.01);
        const mulP = PC(pxL, 1.34, -0.08);
        mb.pushBeveledBox(mulP[0], mulP[1], mulP[2], 0.06, 0.72, 0.04, cyaw, 4, 0.72, 0.90, 0.08, 0.085, 0.11, 0.0, 0.5, true, 0.008);
      }
      // Warm glowing interior mullioned carriage windows (layer 3)
      qC([ 0.60, 1.35, -0.49], [ 0.60, 1.35,  0.34], [ 0.60, 2.02,  0.34], [ 0.60, 2.02, -0.49], 3, 0.86, 0.86, 0.96, 0.96, 1.0, 0.78, 0.40, 1.35, 0.8);
      qC([-0.60, 1.35,  0.34], [-0.60, 1.35, -0.49], [-0.60, 2.02, -0.49], [-0.60, 2.02,  0.34], 3, 0.86, 0.86, 0.96, 0.96, 1.0, 0.78, 0.40, 1.35, 0.8);
      qC([-0.55, 1.36,  0.39], [ 0.55, 1.36,  0.39], [ 0.55, 2.02,  0.39], [-0.55, 2.02,  0.39], 3, 0.86, 0.86, 0.96, 0.96, 1.0, 0.78, 0.40, 1.15, 0.8);

      // Rain-Glistening Convex Lacquered Cab Roof (layer 4, arched multi-ribbed camber)
      const roofProf = [[-0.68, 2.06], [-0.46, 2.15], [0.0, 2.19], [0.46, 2.15], [0.68, 2.06]];
      for (let rs = 0; rs < roofProf.length - 1; rs++) {
        qC([roofProf[rs][0], roofProf[rs][1], -1.16], [roofProf[rs + 1][0], roofProf[rs + 1][1], -1.16],
           [roofProf[rs + 1][0], roofProf[rs + 1][1], 0.45], [roofProf[rs][0], roofProf[rs][1], 0.45],
           4, 0.86, 0.96, 0.96, 0.86, 0.08, 0.09, 0.12, 0.0, 0.35);
      }
      // Roof front & rear curved drip fascia
      const fRoof = PC(0, 2.04, 0.45), rRoof = PC(0, 2.04, -1.16);
      mb.pushBeveledBox(fRoof[0], fRoof[1], fRoof[2], 1.36, 0.06, 0.08, cyaw, 4, 0.75, 0.92, 0.07, 0.08, 0.10, 0.0, 0.5, true, 0.015);
      mb.pushBeveledBox(rRoof[0], rRoof[1], rRoof[2], 1.36, 0.06, 0.08, cyaw, 4, 0.75, 0.92, 0.07, 0.08, 0.10, 0.0, 0.5, true, 0.015);

      // Elevated Front Coachman Driver Box Seat + Footboard
      const drvSeat = PC(0, 1.02, 0.88);
      mb.pushBeveledBox(drvSeat[0], drvSeat[1], drvSeat[2], 1.06, 0.34, 0.52, cyaw, 4, 0.58, 0.88, 0.07, 0.075, 0.095, 0.0, 0.5, true, 0.03);
      const drvCush = PC(0, 1.36, 0.86);
      mb.pushBeveledBox(drvCush[0], drvCush[1], drvCush[2], 0.96, 0.10, 0.42, cyaw, 10, 0.68, 0.92, 0.28, 0.08, 0.10, 0.0, 0.7, false, 0.025);
      const drvFoot = PC(0, 0.86, 1.24);
      mb.pushBeveledBox(drvFoot[0], drvFoot[1], drvFoot[2], 0.94, 0.06, 0.32, cyaw, 4, 0.55, 0.82, 0.10, 0.11, 0.13, 0.0, 0.5, true, 0.012);

      // Twin Glowing Brass Coach Lanterns mounted on the front cab pillars + 1 pooled warm light
      for (const side of [-1, 1]) {
        const bkt = PC(side * 0.68, 1.54, 0.44), lan = PC(side * 0.78, 1.54, 0.46);
        mb.pushTube([bkt, lan], [0.018, 0.016], 5, 11, 0.75, 0.92, 0.92, 0.74, 0.32, 0.08, true);
        mb.pushWarmLanternHead(lan[0], lan[1] - 0.10, lan[2], 0.28, 0.10, 2.40, true, true);
      }
      const lanGlowPos = PC(0, 1.75, 0.52);
      lights.push({ x: lanGlowPos[0], y: lanGlowPos[1], z: lanGlowPos[2], r: 1.0, g: 0.72, b: 0.32, radius: 13.5 });
      obbColliders.push({ cx, cz, hx: 0.92, hz: 1.75, yaw: cyaw, y0: cy, y1: cy + 2.35 });
    }

    // 7F. CROWN-AND-GUTTER COBBLESTONE STREET CAMBER, DRESSED ISTRIAN CURBSTONES, LISTE BANDS & CAST-IRON STORM GRATES!
    // Strictly <= 0.044m above terrain so C6 feet/rendered match stays <= 4.4cm (0 camera/foot traps, 0 tram interference!)
    {
      // 1. East & West Piazza Colonnade Sidewalk Curbstones (x = ±49.5) + Recessed Wet Gutter Channels + Storm Grates
      for (const side of [-1, 1]) {
        const curbX = side * 49.50;
        const gutterInX = side * 48.92;
        const curbOuterX = side * 49.78;
        const zSegs = 28, zA = -46.0, zB = 72.0;
        for (let s = 0; s < zSegs; s++) {
          const z0 = mix(zA, zB, s / zSegs), z1 = mix(zA, zB, (s + 1) / zSegs);
          const z0g = z0 + 0.015, z1g = z1 - 0.015;
          const gy = 0.0;
          const yCurb = gy + 0.042, yGut = gy + 0.008, yCrown = gy + 0.022;
          if (side > 0) {
            mb.pushQuad(curbX, yCurb, z0g, curbX, yCurb, z1g, curbOuterX, yCurb, z1g, curbOuterX, yCurb, z0g, 1, 0.52, 0.52, 0.64, 0.64, 0.50, 0.51, 0.53, 0.0, 0.45);
            mb.pushQuad(curbX - 0.03, yGut, z0g, curbX - 0.03, yGut, z1g, curbX, yCurb, z1g, curbX, yCurb, z0g, 1, 0.32, 0.32, 0.58, 0.58, 0.44, 0.46, 0.48, 0.0, 0.45);
            mb.pushQuad(curbOuterX, yGut, z1g, curbOuterX, yGut, z0g, curbOuterX, yCurb, z0g, curbOuterX, yCurb, z1g, 1, 0.34, 0.34, 0.58, 0.58, 0.44, 0.46, 0.48, 0.0, 0.45);
            mb.pushQuad(gutterInX, yCrown, z0, gutterInX, yCrown, z1, curbX - 0.03, yGut, z1, curbX - 0.03, yGut, z0, 0, 0.68, 0.68, 0.38, 0.38, 0.62, 0.65, 0.68, 0.0, 0.625);
          } else {
            mb.pushQuad(curbOuterX, yCurb, z0g, curbOuterX, yCurb, z1g, curbX, yCurb, z1g, curbX, yCurb, z0g, 1, 0.64, 0.64, 0.52, 0.52, 0.50, 0.51, 0.53, 0.0, 0.45);
            mb.pushQuad(curbX + 0.03, yGut, z1g, curbX + 0.03, yGut, z0g, curbX, yCurb, z0g, curbX, yCurb, z1g, 1, 0.32, 0.32, 0.58, 0.58, 0.44, 0.46, 0.48, 0.0, 0.45);
            mb.pushQuad(curbOuterX, yGut, z0g, curbOuterX, yGut, z1g, curbOuterX, yCurb, z1g, curbOuterX, yCurb, z0g, 1, 0.34, 0.34, 0.58, 0.58, 0.44, 0.46, 0.48, 0.0, 0.45);
            mb.pushQuad(curbX + 0.03, yGut, z0, curbX + 0.03, yGut, z1, gutterInX, yCrown, z1, gutterInX, yCrown, z0, 0, 0.38, 0.38, 0.68, 0.68, 0.62, 0.65, 0.68, 0.0, 0.625);
          }
          if (s % 4 === 2) {
            const gzM = 0.5 * (z0 + z1), gxM = side * 49.22;
            if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
              mb.emitBakedProp('drain_grate', gxM, 0.008, gzM, 0.0, 0.52, 0.22, 0.76, 26, [0.18, 0.20, 0.23], 1.0, 0.0);
            } else {
              mb.pushBeveledBox(gxM, 0.008, gzM, 0.36, 0.014, 0.54, 0, 4, 0.45, 0.78, 0.16, 0.18, 0.22, 0.0, 0.9, true, 0.004);
              for (let bar = -2; bar <= 2; bar++) {
                mb.pushBox(gxM, 0.022, gzM + bar * 0.088, 0.28, 0.008, 0.026, 0, 4, 0.65, 0.88, 0.22, 0.24, 0.28, 0.0, 1.0, true, true);
              }
            }
          }
        }
      }

      // 2. Grand Piazza San Marco Geometric Istrian-Stone 'Liste' Paving Bands Framing the Central Fountain (0, 18)
      for (const ringR of [7.2, 16.5, 30.0]) {
        const segsR = 24, halfW = 0.28;
        for (let i = 0; i < segsR; i++) {
          const a0 = (i / segsR) * TWO_PI, a1 = ((i + 1) / segsR) * TWO_PI;
          const rIn = ringR - halfW, rOut = ringR + halfW;
          const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
          const yBand = 0.015;
          mb.pushQuad(
            wx + rIn * c0, yBand, wz + rIn * s0,
            wx + rOut * c0, yBand, wz + rOut * s0,
            wx + rOut * c1, yBand, wz + rOut * s1,
            wx + rIn * c1, yBand, wz + rIn * s1,
            1, 0.62, 0.62, 0.62, 0.62, 0.56, 0.57, 0.58, 0.0, 0.45
          );
        }
      }
      const runnerSpans = [
        [0.0, -19.5, 0.68, 64.0], // North toward Cathedral Parvis (-51.5 .. 12.5)
        [0.0,  53.5, 0.68, 61.0], // South toward Lagoon Steps (23.0 .. 84.0)
        [-25.5, 18.0, 43.0, 0.68], // West to Colonnade Curb (-47.0 .. -4.0)
        [ 25.5, 18.0, 43.0, 0.68]  // East to Colonnade Curb (4.0 .. 47.0)
      ];
      for (const [rx, rz, rw, rd] of runnerSpans) {
        mb.pushBeveledBox(rx, 0.0, rz, rw, 0.018, rd, 0, 1, 0.52, 0.68, 0.56, 0.57, 0.58, 0.0, 0.45, true, 0.008);
      }

      // 3. ROUND 13: Expanded Piazza San Marco Geometric Istrian 'Liste' Paving Bays (strictly disjoint segments -> 0 z-fight!)
      const bayStrips = [
        // East & West colonnade longitudinal framing strips (|x|=36.5, split cleanly at z=-44, -24, 18, 56!)
        [-36.5, -34.0, 0.54, 18.8], [ 36.5, -34.0, 0.54, 18.8],
        [-36.5,  -3.2, 0.54, 40.4], [ 36.5,  -3.2, 0.54, 40.4],
        [-36.5,  37.0, 0.54, 36.8], [ 36.5,  37.0, 0.54, 36.8],
        [-36.5,  60.2, 0.54,  7.2], [ 36.5,  60.2, 0.54,  7.2],
        // North Cathedral Parvis transverse strips (z=-44 & -24, split around x=0 runner)
        [-23.6, -44.0, 44.8, 0.54], [ 23.6, -44.0, 44.8, 0.54],
        [-23.6, -24.0, 44.8, 0.54], [ 23.6, -24.0, 44.8, 0.54],
        // South Piazza bay transverse strip (z=+56, strictly south of r=30.0 ring at z=48)
        [-23.6,  56.0, 44.8, 0.54], [ 23.6,  56.0, 44.8, 0.54]
      ];
      for (const [bx, bz, bw, bd] of bayStrips) {
        mb.pushBeveledBox(bx, 0.0, bz, bw, 0.018, bd, 0, 1, 0.54, 0.70, 0.58, 0.59, 0.60, 0.0, 0.45, true, 0.008);
      }
      // 4 Carved Istrian-Stone Corner Diamond Medallions in North & South Piazza Bays
      for (const [mx, mz] of [[-24.0, -34.0], [24.0, -34.0], [-24.0, 62.0], [24.0, 62.0]]) {
        mb.pushBeveledBox(mx, 0.0, mz, 2.2, 0.016, 2.2, Math.PI * 0.25, 1, 0.54, 0.72, 0.62, 0.63, 0.64, 0.0, 0.45, true, 0.008);
        mb.pushBeveledBox(mx, 0.017, mz, 1.05, 0.010, 1.05, Math.PI * 0.25, 5, 0.62, 0.78, 0.72, 0.71, 0.69, 0.0, 0.55, true, 0.005);
      }
    }

    // 7G. ROUND 13: PIAZZA SAN MARCO STREET LIFE & ARCHITECTURAL FURNITURE!
    // 1. 4 Venetian Bronze Flagpole Standards ('Pili Portabandiera') with Plush Velvet Gonfalons (L10)
    {
      const piliCoords = [[-21.0, -38.0], [-14.0, -38.0], [14.0, -38.0], [21.0, -38.0]];
      const bannerCols = [
        [0.58, 0.11, 0.14], // Venetian Doge crimson velvet
        [0.14, 0.24, 0.42], // Adriatic navy-gold guild velvet
        [0.58, 0.11, 0.14], // Venetian Doge crimson velvet
        [0.18, 0.34, 0.24]  // San Marco forest-gold velvet
      ];
      for (let pi = 0; pi < piliCoords.length; pi++) {
        const [fx, fz] = piliCoords[pi];
        const fy = getTerrainHeight(fx, fz);
        // Stepped octagonal Istrian stone pedestal (y = 0..0.42)
        mb.pushLathe(fx, fy - 0.05, fz, [
          [0.74, 0.0, 0.36], [0.74, 0.22, 0.54], [0.60, 0.24, 0.62], [0.58, 0.44, 0.72], [0.46, 0.47, 0.76]
        ], 8, 1, 0.68, 0.69, 0.71, 0.0, true);
        // Sculpted Verdigris-Bronze Relief Drum ('Pilo' base, L20 + gilded bronze collars L11)
        mb.pushLathe(fx, fy + 0.42, fz, [
          [0.44, 0.0, 0.48], [0.48, 0.12, 0.66], [0.34, 0.26, 0.74], [0.30, 0.88, 0.82],
          [0.37, 1.02, 0.86], [0.24, 1.18, 0.90], [0.16, 1.32, 0.92]
        ], 10, 20, 0.66, 0.84, 0.76, 0.0, true);
        mb.pushLathe(fx, fy + 1.66, fz, [[0.18, 0.0, 0.72], [0.21, 0.06, 0.92], [0.13, 0.16, 0.96]], 10, 11, 0.92, 0.74, 0.30, 0.06, true);
        // Tall tapered vermilion-lacquered cedar mast (y = 1.8..13.5m)
        mb.pushTube([[fx, fy + 1.76, fz], [fx, fy + 7.5, fz], [fx, fy + 13.5, fz]], [0.088, 0.066, 0.044], 8, 6, 0.56, 0.92, 0.46, 0.16, 0.14, 0.0, true);
        // Gilded bronze finial orb & spear spire (y = 13.5..14.3m)
        mb.pushLathe(fx, fy + 13.48, fz, [[0.06, 0.0, 0.80], [0.16, 0.14, 0.96], [0.06, 0.28, 0.92], [0.015, 0.78, 1.0]], 8, 11, 0.96, 0.78, 0.32, 0.14, true);
        // Horizontal gilded yardarm crossbar (y = 12.15m, width = 1.38m)
        mb.pushTube([[fx - 0.68, fy + 12.15, fz + 0.12], [fx + 0.68, fy + 12.15, fz + 0.12]], [0.024, 0.024], 6, 11, 0.78, 0.96, 0.94, 0.76, 0.30, 0.10, true);
        // Hanging Rippling Plush Velvet Venetian Gonfalon Banner (L10, double-sided ±7mm -> 0 z-fight!)
        const bc = bannerCols[pi];
        const bTopY = fy + 12.10, bH = 4.65, bHW = 0.56, segsB = 5;
        for (let bs = 0; bs < segsB; bs++) {
          const t0 = bs / segsB, t1 = (bs + 1) / segsB;
          const y0 = bTopY - t0 * bH, y1 = bTopY - t1 * bH;
          const sway0 = Math.sin(t0 * Math.PI * 1.4 + pi * 1.1) * 0.14 + t0 * 0.16;
          const sway1 = Math.sin(t1 * Math.PI * 1.4 + pi * 1.1) * 0.14 + t1 * 0.16;
          const z0 = fz + 0.14 + sway0, z1 = fz + 0.14 + sway1;
          const w0 = bs === segsB - 1 ? bHW * 0.94 : bHW;
          const w1 = bs === segsB - 1 ? bHW * 0.62 : bHW * (1.0 - t1 * 0.06);
          const ao0 = mix(0.86, 0.64, t0), ao1 = mix(0.86, 0.64, t1);
          // Front face (+Z) and back face (-Z) separated by 14mm
          mb.pushQuad(fx - w1, y1, z1 + 0.007, fx + w1, y1, z1 + 0.007, fx + w0, y0, z0 + 0.007, fx - w0, y0, z0 + 0.007, 10, ao1, ao1, ao0, ao0, bc[0], bc[1], bc[2], 0.0, 0.85);
          mb.pushQuad(fx + w1, y1, z1 - 0.007, fx - w1, y1, z1 - 0.007, fx - w0, y0, z0 - 0.007, fx + w0, y0, z0 - 0.007, 10, ao1 * 0.9, ao1 * 0.9, ao0 * 0.9, ao0 * 0.9, bc[0] * 0.9, bc[1] * 0.9, bc[2] * 0.9, 0.0, 0.85);
        }
        // Gilded top & bottom embroidered banner fringe trim
        mb.pushBeveledBox(fx, bTopY - 0.06, fz + 0.14, bHW * 2.04, 0.10, 0.036, 0, 11, 0.78, 0.96, 0.94, 0.76, 0.30, 0.08, 0.8, false, 0.006);
        colliders.push({ x: fx, z: fz, r: 0.78 });
      }
    }

    // 2. 16 Carved Istrian-Stone Bollards & Draped Wrought-Iron Catenary Chains (Fountain corner arcs + Cathedral Parvis rails!)
    {
      const emitBollard = (bx, bz) => {
        const by = getTerrainHeight(bx, bz);
        mb.pushLathe(bx, by - 0.03, bz, [
          [0.21, 0.0, 0.36], [0.20, 0.14, 0.56], [0.15, 0.22, 0.64], [0.14, 0.72, 0.78],
          [0.17, 0.80, 0.84], [0.13, 0.90, 0.92], [0.02, 0.96, 0.96]
        ], 8, 1, 0.64, 0.65, 0.67, 0.0, true);
        mb.pushLathe(bx, by + 0.64, bz, [[0.155, 0.0, 0.52], [0.165, 0.05, 0.76], [0.155, 0.10, 0.60]], 8, 4, 0.16, 0.18, 0.22, 0.0, false);
        colliders.push({ x: bx, z: bz, r: 0.26 });
        return [bx, by + 0.69, bz];
      };
      const emitChainSpan = (pA, pB, sag = 0.24) => {
        const pts = [];
        for (let k = 0; k <= 5; k++) {
          const t = k / 5;
          pts.push([mix(pA[0], pB[0], t), mix(pA[1], pB[1], t) - Math.sin(t * Math.PI) * sag, mix(pA[2], pB[2], t)]);
        }
        mb.pushTube(pts, pts.map(() => 0.022), 5, 4, 0.48, 0.76, 0.15, 0.17, 0.21, 0.0, false);
      };
      // 4 diagonal Fountain corner chain arcs at r=10.2m (leaving wide N/S/E/W walkways completely open!)
      const quadBaseDegs = [32, 122, 212, 302];
      for (const bDeg of quadBaseDegs) {
        const arcPts = [];
        for (const dOff of [0, 13, 26]) {
          const rad = (bDeg + dOff) * Math.PI / 180;
          arcPts.push(emitBollard(wx + Math.cos(rad) * 10.2, wz + Math.sin(rad) * 10.2));
        }
        emitChainSpan(arcPts[0], arcPts[1], 0.22);
        emitChainSpan(arcPts[1], arcPts[2], 0.22);
      }
      // 2 Cathedral Parvis flanking chain rails (leaving central 21m parvis portal open!)
      for (const side of [-1, 1]) {
        const p0 = emitBollard(side * 10.5, -47.0);
        const p1 = emitBollard(side * 15.5, -47.0);
        emitChainSpan(p0, p1, 0.26);
      }
    }

    // 3. 2 Open-Air Venetian Colonnade Café Terraces (Caffè Florian West & Caffè Quadri East) + 8 Stone Planter Urns!
    {
      const cafeZs = [-14.0, 4.0, 28.0];
      for (const side of [-1, 1]) {
        const tx = side * 40.2;
        const stripeA = side < 0 ? [0.54, 0.16, 0.18] : [0.16, 0.34, 0.26]; // Florian burgundy vs Quadri bottle-green
        const stripeB = [0.84, 0.78, 0.66]; // Warm Venetian cream canvas (matte L7!)
        for (let ci = 0; ci < cafeZs.length; ci++) {
          const tz = cafeZs[ci];
          const ty = getTerrainHeight(tx, tz);
          // Cast-iron café pedestal & veined marble tabletop (L15)
          mb.pushLathe(tx, ty, tz, [[0.34, 0.0, 0.35], [0.22, 0.08, 0.58], [0.055, 0.14, 0.68], [0.05, 0.72, 0.78]], 8, 4, 0.15, 0.17, 0.20, 0.0, true);
          mb.pushLathe(tx, ty + 0.72, tz, [[0.54, 0.0, 0.72], [0.56, 0.03, 0.88], [0.54, 0.055, 0.94]], 10, 15, 0.88, 0.85, 0.80, 0.0, true);
          // Brass table candle-lantern (2700K smooth L15 glass!)
          mb.pushLathe(tx + 0.14, ty + 0.775, tz, [[0.06, 0.0, 0.75], [0.055, 0.04, 0.88]], 6, 11, 0.90, 0.72, 0.30, 0.05, true);
          mb.pushLathe(tx + 0.14, ty + 0.815, tz, [[0.045, 0.0, 0.95], [0.048, 0.14, 1.0]], 6, 15, 1.0, 0.76, 0.36, 1.9, true);
          // Central turned wooden parasol mast & octagonal matte L7 striped Venetian umbrella canopy
          mb.pushTube([[tx, ty + 0.77, tz], [tx, ty + 2.54, tz]], [0.032, 0.026], 6, 6, 0.54, 0.88, 0.42, 0.28, 0.18, 0.0, true);
          const uTopY = ty + 2.54, uRimY = ty + 2.16, uR = 1.46, uSegs = 8;
          for (let s = 0; s < uSegs; s++) {
            const a0 = (s / uSegs) * TWO_PI, a1 = ((s + 1) / uSegs) * TWO_PI;
            const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
            const col = (s % 2 === 0) ? stripeA : stripeB;
            const p0 = [tx + c0 * uR, uRimY, tz + s0 * uR], p1 = [tx + c1 * uR, uRimY, tz + s1 * uR];
            // Upper canopy face (outward CCW) + underside separated by 18mm (0 z-fight!)
            mb.pushTri(tx, uTopY, tz, p1[0], p1[1], p1[2], p0[0], p0[1], p0[2], 0.5, 0.0, 1.0, 1.0, 0.0, 1.0, 7, 0.92, 0.72, 0.72, col[0], col[1], col[2], 0.0);
            mb.pushTri(tx, uTopY - 0.022, tz, p0[0], p0[1] - 0.018, p0[2], p1[0], p1[1] - 0.018, p1[2], 0.5, 0.0, 0.0, 1.0, 1.0, 1.0, 7, 0.48, 0.56, 0.56, col[0] * 0.78, col[1] * 0.78, col[2] * 0.78, 0.0);
            // Vertical scalloped canvas valance flap around rim
            const vBot = uRimY - 0.16;
            mb.pushQuad(p0[0], vBot, p0[2], p1[0], vBot, p1[2], p1[0], uRimY, p1[2], p0[0], uRimY, p0[2], 7, 0.62, 0.62, 0.78, 0.78, col[0], col[1], col[2], 0.0, 0.8);
            mb.pushQuad(p1[0] - c1 * 0.014, vBot, p1[2] - s1 * 0.014, p0[0] - c0 * 0.014, vBot, p0[2] - s0 * 0.014, p0[0] - c0 * 0.014, uRimY - 0.018, p0[2] - s0 * 0.014, p1[0] - c1 * 0.014, uRimY - 0.018, p1[2] - s1 * 0.014, 7, 0.44, 0.44, 0.58, 0.58, col[0] * 0.76, col[1] * 0.76, col[2] * 0.76, 0.0, 0.8);
          }
          mb.pushLathe(tx, uTopY, tz, [[0.05, 0.0, 0.82], [0.06, 0.07, 0.96], [0.015, 0.17, 1.0]], 6, 11, 0.94, 0.76, 0.30, 0.08, true);
          // 2 Wrought-iron Viennese bistro chairs flanking each table (z ± 0.74m)
          for (const cDir of [-1, 1]) {
            const cz = tz + cDir * 0.74;
            mb.pushLathe(tx, ty + 0.42, cz, [[0.22, 0.0, 0.72], [0.22, 0.05, 0.90]], 8, 10, stripeA[0], stripeA[1], stripeA[2], 0.0, true);
            for (const lx of [-0.17, 0.17]) for (const lz of [-0.17, 0.17]) {
              mb.pushTube([[tx + lx, ty, cz + lz], [tx + lx * 0.85, ty + 0.43, cz + lz * 0.85]], [0.016, 0.015], 4, 4, 0.36, 0.70, 0.15, 0.17, 0.21, 0.0, false);
            }
            // Curved wrought-iron chair backrest hoop
            const bZ = cz + cDir * 0.20;
            mb.pushTube([
              [tx - 0.18, ty + 0.44, bZ], [tx - 0.17, ty + 0.84, bZ + cDir * 0.04],
              [tx, ty + 0.92, bZ + cDir * 0.05], [tx + 0.17, ty + 0.84, bZ + cDir * 0.04], [tx + 0.18, ty + 0.44, bZ]
            ], [0.016, 0.016, 0.018, 0.016, 0.016], 4, 4, 0.56, 0.86, 0.16, 0.18, 0.22, 0.0, false);
          }
          colliders.push({ x: tx, z: tz, r: 0.78 });
        }
        // 4 Carved Istrian-Stone Potted Cypress/Olive Planter Urns per terrace (avoiding z=18 runner!)
        for (const pz of [-20.0, -4.0, 14.5, 36.0]) {
          const py = getTerrainHeight(tx, pz);
          mb.pushBeveledBox(tx, py - 0.02, pz, 0.72, 0.22, 0.72, 0, 1, 0.38, 0.68, 0.64, 0.65, 0.67, 0.0, 0.45, true, 0.02);
          mb.pushLathe(tx, py + 0.20, pz, [
            [0.24, 0.0, 0.48], [0.34, 0.16, 0.66], [0.38, 0.44, 0.80], [0.42, 0.54, 0.88], [0.35, 0.56, 0.65]
          ], 8, 16, 0.64, 0.44, 0.34, 0.0, true);
          // Multi-tiered clipped Mediterranean evergreen foliage in planter (L17)
          mb.pushTube([[tx, py + 0.70, pz], [tx, py + 1.25, pz]], [0.06, 0.04], 5, 18, 0.44, 0.74, 0.46, 0.36, 0.26, 0.0, false);
          for (const [tyO, trB, trM, th] of [[0.92, 0.38, 0.44, 0.66], [1.44, 0.30, 0.34, 0.58], [1.90, 0.20, 0.22, 0.46]]) {
            mb.pushLathe(tx, py + tyO, pz, [
              [0.08, 0.0, 0.42], [trB, th * 0.28, 0.68], [trM, th * 0.58, 0.82], [trB * 0.45, th * 0.86, 0.90], [0.03, th, 0.94]
            ], 7, 17, 0.22, 0.36, 0.20, 0.0, true);
          }
          colliders.push({ x: tx, z: pz, r: 0.44 });
        }
      }
    }

    // 4. 2 Venetian Timber Artisan Market Stalls with Matte L7 Striped Canvas Awnings, Barrels & Crates!
    {
      const stallSpecs = [
        { cx: -38.5, cz:  44.0, dirX:  1, colA: [0.58, 0.16, 0.16], colB: [0.86, 0.80, 0.68] }, // West Mask & Book Stall
        { cx:  38.5, cz: -26.0, dirX: -1, colA: [0.16, 0.26, 0.44], colB: [0.84, 0.72, 0.42] }  // East Spice & Glass Stall
      ];
      for (const st of stallSpecs) {
        const sy = getTerrainHeight(st.cx, st.cz), d = st.dirX;
        const hw = 0.78, hd = 1.68;
        // 4 corner chamfered dark-oak posts (back taller 2.66m, front 2.28m)
        for (const px of [-hw, hw]) for (const pz of [-hd, hd]) {
          const isFront = (px * d > 0);
          mb.pushBeveledBox(st.cx + px, sy, st.cz + pz, 0.11, isFront ? 2.28 : 2.66, 0.11, 0, 6, 0.34, 0.76, 0.30, 0.22, 0.16, 0.0, 0.6, true, 0.015);
        }
        // Timber counter deck, rear rail & planked front/side skirts (L14 / L6)
        mb.pushBeveledBox(st.cx + d * 0.18, sy, st.cz, 1.12, 0.86, hd * 2.0 - 0.12, 0, 14, 0.32, 0.68, 0.38, 0.28, 0.20, 0.0, 0.75, true, 0.02);
        mb.pushBeveledBox(st.cx + d * 0.24, sy + 0.86, st.cz, 1.28, 0.075, hd * 2.08, 0, 6, 0.64, 0.88, 0.44, 0.32, 0.22, 0.0, 0.75, true, 0.015);
        // Sloped 6-stripe matte L7 Venetian canvas awning (double-sided 18mm thick -> 0 z-fight!)
        const xBack = st.cx - d * (hw + 0.22), xFront = st.cx + d * (hw + 0.56);
        const yBack = sy + 2.70, yFront = sy + 2.24;
        const nStripes = 6;
        for (let si = 0; si < nStripes; si++) {
          const z0 = mix(st.cz - hd - 0.16, st.cz + hd + 0.16, si / nStripes);
          const z1 = mix(st.cz - hd - 0.16, st.cz + hd + 0.16, (si + 1) / nStripes);
          const col = (si % 2 === 0) ? st.colA : st.colB;
          if (d > 0) {
            mb.pushQuad(xBack, yBack, z0, xBack, yBack, z1, xFront, yFront, z1, xFront, yFront, z0, 7, 0.82, 0.82, 0.90, 0.90, col[0], col[1], col[2], 0.0, 0.85);
            mb.pushQuad(xFront, yFront - 0.018, z0, xFront, yFront - 0.018, z1, xBack, yBack - 0.018, z1, xBack, yBack - 0.018, z0, 7, 0.48, 0.48, 0.58, 0.58, col[0] * 0.78, col[1] * 0.78, col[2] * 0.78, 0.0, 0.85);
            // Front hanging scalloped canvas valance
            mb.pushQuad(xFront, yFront - 0.24, z1, xFront, yFront - 0.24, z0, xFront, yFront, z0, xFront, yFront, z1, 7, 0.64, 0.64, 0.84, 0.84, col[0], col[1], col[2], 0.0, 0.85);
            mb.pushQuad(xFront - 0.014, yFront - 0.24, z0, xFront - 0.014, yFront - 0.24, z1, xFront - 0.014, yFront - 0.018, z1, xFront - 0.014, yFront - 0.018, z0, 7, 0.44, 0.44, 0.60, 0.60, col[0] * 0.78, col[1] * 0.78, col[2] * 0.78, 0.0, 0.85);
          } else {
            mb.pushQuad(xFront, yFront, z0, xFront, yFront, z1, xBack, yBack, z1, xBack, yBack, z0, 7, 0.90, 0.90, 0.82, 0.82, col[0], col[1], col[2], 0.0, 0.85);
            mb.pushQuad(xBack, yBack - 0.018, z0, xBack, yBack - 0.018, z1, xFront, yFront - 0.018, z1, xFront, yFront - 0.018, z0, 7, 0.58, 0.58, 0.48, 0.48, col[0] * 0.78, col[1] * 0.78, col[2] * 0.78, 0.0, 0.85);
            mb.pushQuad(xFront, yFront - 0.24, z0, xFront, yFront - 0.24, z1, xFront, yFront, z1, xFront, yFront, z0, 7, 0.64, 0.64, 0.84, 0.84, col[0], col[1], col[2], 0.0, 0.85);
            mb.pushQuad(xFront + 0.014, yFront - 0.24, z1, xFront + 0.014, yFront - 0.24, z0, xFront + 0.014, yFront - 0.018, z0, xFront + 0.014, yFront - 0.018, z1, 7, 0.44, 0.44, 0.60, 0.60, col[0] * 0.78, col[1] * 0.78, col[2] * 0.78, 0.0, 0.85);
          }
        }
        // Display crates, ceramic jars & 2 oak wine barrels beside the stall
        mb.pushBeveledBox(st.cx + d * 0.22, sy + 0.94, st.cz - 0.82, 0.48, 0.30, 0.56, 0.12, 6, 0.55, 0.84, 0.52, 0.38, 0.24, 0.0, 0.8, true, 0.015);
        mb.pushBeveledBox(st.cx + d * 0.16, sy + 0.94, st.cz + 0.62, 0.44, 0.26, 0.52, -0.16, 6, 0.55, 0.84, 0.48, 0.34, 0.22, 0.0, 0.8, true, 0.015);
        for (const [jx, jz, jc] of [[0.34, -0.10, [0.68, 0.34, 0.22]], [0.18, 0.16, [0.22, 0.44, 0.52]], [0.42, 0.96, [0.76, 0.58, 0.28]]]) {
          mb.pushLathe(st.cx + d * jx, sy + 0.94, st.cz + jz, [[0.08, 0.0, 0.62], [0.13, 0.14, 0.82], [0.07, 0.28, 0.90], [0.09, 0.34, 0.92]], 7, 16, jc[0], jc[1], jc[2], 0.0, true);
        }
        // Banded oak wine barrel flanking south end of stall
        const barX = st.cx + d * 0.26, barZ = st.cz + hd + 0.46;
        mb.pushLathe(barX, sy, barZ, [[0.25, 0.0, 0.38], [0.32, 0.24, 0.68], [0.33, 0.44, 0.78], [0.31, 0.66, 0.82], [0.25, 0.86, 0.74]], 9, 6, 0.44, 0.30, 0.20, 0.0, true);
        for (const hy of [0.24, 0.62]) {
          mb.pushLathe(barX, sy + hy, barZ, [[0.338, 0.0, 0.52], [0.348, 0.035, 0.76], [0.338, 0.07, 0.60]], 9, 4, 0.16, 0.18, 0.22, 0.0, false);
        }
        // Hanging warm Venetian market lantern under awning eaves
        mb.pushTube([[st.cx + d * 0.72, sy + 2.34, st.cz], [st.cx + d * 0.72, sy + 2.08, st.cz]], [0.014, 0.014], 4, 4, 0.60, 0.84, 0.16, 0.18, 0.22, 0.0, false);
        mb.pushWarmLanternHead(st.cx + d * 0.72, sy + 1.82, st.cz, 0.28, 0.10, 2.2, true, true);
        lights.push({ x: st.cx + d * 0.88, y: sy + 1.94, z: st.cz, r: 1.0, g: 0.72, b: 0.34, radius: 11.5 });
        obbColliders.push({ cx: st.cx, cz: st.cz + 0.12, hx: 1.04, hz: 2.18, yaw: 0, y0: sy, y1: sy + 2.75 });
      }
    }
  }

  // ==========================================================================
  // 8. CHOPIN GRAND PIANO PAVILION (16-SIDED FLUTED COLUMNS & CURVED S-RIM PIANO)
  // ==========================================================================

  function buildChopinPianoPavilion(mb, lights, cones, colliders, obbColliders, perches) {
    const cx = PIANO_SPEC.cx, cz = PIANO_SPEC.cz;
    const baseY = PIANO_SPEC.terraceY, floorY = PIANO_SPEC.floorY;

    mb.pushLathe(cx, baseY - 0.13, cz, [
      [13.0, 0.0, 0.36], [12.8, 0.38, 0.85], [12.0, 0.38, 0.88], [11.9, 0.63, 0.92], [11.2, 0.63, 0.94], [11.0, 0.88, 0.98], [0.05, 0.88, 0.95]
    ], 36, 5, 0.94, 0.95, 0.98, 0.0, false);

    mb.pushLathe(cx, floorY + 0.012, cz, [[8.6, 0.0, 0.85], [8.6, 0.02, 0.90], [7.7, 0.02, 0.90], [7.7, 0.0, 0.85]], 32, 4, 0.24, 0.26, 0.30, 0.0, false);

    const colR = 9.85, colH = 6.2, numCols = 12;
    const colProfile = [
      [0.54, 0.0, 0.38], [0.52, 0.30, 0.72], [0.44, 0.48, 0.82], [0.36, 0.62, 0.88],
      [0.34, 2.2, 0.92], [0.31, 4.8, 0.94], [0.28, 5.55, 0.92], [0.36, 5.75, 0.86], [0.50, 6.02, 0.94], [0.54, colH, 0.90]
    ];
    const balusterProfile = [[0.11, 0.0, 0.48], [0.08, 0.14, 0.72], [0.125, 0.34, 0.92], [0.075, 0.62, 0.85], [0.095, 0.82, 0.90], [0.11, 0.94, 0.82]];

    const colAngles = [];
    for (let i = 0; i < numCols; i++) {
      const a = (i + 0.5) * (TWO_PI / numCols);
      const distSouth = Math.abs(Math.atan2(Math.sin(a - Math.PI * 0.5), Math.cos(a - Math.PI * 0.5)));
      if (distSouth < 0.32) continue;
      colAngles.push(a);
    }

    for (let i = 0; i < colAngles.length; i++) {
      const a = colAngles[i], px = cx + Math.cos(a) * colR, pz = cz + Math.sin(a) * colR;
      mb.pushLathe(px, floorY, pz, colProfile, 16, 5, 0.95, 0.96, 0.99, 0.0, true);
      colliders.push({ x: px, z: pz, r: 0.56 });

      const aNext = colAngles[(i + 1) % colAngles.length];
      let dAng = aNext - a;
      if (dAng < 0) dAng += TWO_PI;
      if (dAng < 0.75) {
        for (let b = 1; b <= 3; b++) {
          const ba = a + (b / 4) * dAng;
          mb.pushLathe(cx + Math.cos(ba) * colR, floorY + 0.14, cz + Math.sin(ba) * colR, balusterProfile, 10, 5, 0.92, 0.93, 0.96, 0.0, true);
        }
        const rPts = [], bPts = [];
        for (let s = 0; s <= 4; s++) {
          const sa = a + (s / 4) * dAng;
          rPts.push([cx + Math.cos(sa) * colR, floorY + 1.12, cz + Math.sin(sa) * colR]);
          bPts.push([cx + Math.cos(sa) * colR, floorY + 0.10, cz + Math.sin(sa) * colR]);
        }
        mb.pushTube(rPts, [0.14, 0.14, 0.14, 0.14, 0.14], 8, 5, 0.85, 0.95, 0.95, 0.96, 0.99, 0.0, false);
        mb.pushTube(bPts, [0.16, 0.16, 0.16, 0.16, 0.16], 8, 5, 0.55, 0.72, 0.90, 0.91, 0.95, 0.0, false);
      }
    }

    const entY = floorY + colH;
    // Seamless 36-sided moulded neoclassical marble entablature ring (architrave + frieze + projecting cornice, ZERO seam overlap!)
    mb.pushLathe(cx, entY - 0.06, cz, [
      [colR - 0.44, 0.00, 0.58], [colR + 0.46, 0.00, 0.62], [colR + 0.48, 0.22, 0.78],
      [colR + 0.42, 0.26, 0.82], [colR + 0.42, 0.66, 0.88], [colR + 0.64, 0.78, 0.95],
      [colR + 0.64, 0.94, 0.98], [colR - 0.44, 0.94, 0.92], [colR - 0.44, 0.00, 0.58]
    ], 36, 5, 0.94, 0.95, 0.98, 0.0, false);

    // Garlanded white-rose climbing swags draped along the Chopin Rotunda frieze between columns!
    for (let i = 0; i < colAngles.length; i++) {
      const a = colAngles[i];
      const aNext = colAngles[(i + 1) % colAngles.length];
      let dAng = aNext - a;
      if (dAng < 0) dAng += TWO_PI;
      if (dAng > 0.75) continue; // Keep south entrance portal completely clear
      const swagPts = [], swagRads = [];
      const swagR = colR + 0.48;
      for (let s = 0; s <= 8; s++) {
        const f = s / 8;
        const sa = a + f * dAng;
        const dip = Math.sin(f * Math.PI) * 0.62;
        const sx = cx + Math.cos(sa) * swagR, sy = entY + 0.36 - dip, sz = cz + Math.sin(sa) * swagR;
        swagPts.push([sx, sy, sz]);
        swagRads.push(0.042 + Math.sin(f * Math.PI) * 0.018);
        if (s > 0 && s < 8 && (s % 2 === 1 || s === 4)) {
          mb.pushWhiteRose(sx + Math.cos(sa) * 0.07, sy - 0.02, sz + Math.sin(sa) * 0.07, 0.84 + (s === 4 ? 0.16 : 0.0), sa, 0.35 * Math.sin(sa), -0.35 * Math.cos(sa));
        }
      }
      mb.pushTube(swagPts, swagRads, 5, 6, 0.48, 0.84, 0.14, 0.30, 0.16, 0.0, false);
    }

    const domeBase = entY + 0.75, domeH = 6.6;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TWO_PI, ca = Math.cos(a), sa = Math.sin(a);
      const ribPts = [], ribRads = [];
      for (let s = 0; s <= 10; s++) {
        const t = s / 10, phi = t * Math.PI * 0.5;
        const clampedR = Math.max(1.35, (colR * Math.cos(phi) * (1.0 - 0.12 * Math.sin(t * Math.PI)) + 1.35 * t) * (1.0 - t * 0.14));
        ribPts.push([cx + ca * clampedR, domeBase + Math.sin(phi) * domeH, cz + sa * clampedR]);
        ribRads.push(0.11 - t * 0.03);
      }
      mb.pushTube(ribPts, ribRads, 8, 4, 0.75, 0.95, 0.18, 0.20, 0.25, 0.0, false);
    }
    for (const frac of [0.32, 0.64, 0.96]) {
      const phi = frac * Math.PI * 0.5;
      const rRing = Math.max(1.35, (colR * Math.cos(phi) * (1.0 - 0.12 * Math.sin(frac * Math.PI)) + 1.35 * frac) * (1.0 - frac * 0.14));
      const yRing = domeBase + Math.sin(phi) * domeH, rPts = [], rRads = [];
      for (let s = 0; s <= 28; s++) { const a = (s / 28) * TWO_PI; rPts.push([cx + Math.cos(a) * rRing, yRing, cz + Math.sin(a) * rRing]); rRads.push(0.085); }
      mb.pushTube(rPts, rRads, 6, 4, 0.80, 0.94, 0.18, 0.20, 0.25, 0.0, false);
    }
    mb.pushLathe(cx, domeBase + domeH - 0.1, cz, [[1.45, 0.0, 0.80], [1.22, 0.95, 0.90], [1.38, 1.15, 0.88], [0.62, 2.05, 0.96], [0.05, 3.55, 1.0]], 16, 4, 0.20, 0.22, 0.28, 0.0, true);
    perches.push({ x: cx, y: domeBase + domeH + 3.5, z: cz });

    // TRUE CURVED S-RIM CONCERT GRAND PIANO
    const px = PIANO_SPEC.pianoX, pz = PIANO_SPEC.pianoZ, pAng = PIANO_SPEC.pianoAngle;
    const pc = Math.cos(pAng), ps = Math.sin(pAng);
    const P = (lx, ly, lz) => [px + lx * pc - lz * ps, floorY + ly, pz + lx * ps + lz * pc];
    const rim2D = [
      [-0.78,  0.62], [-0.78, -0.20], [-0.78, -1.10], [-0.72, -1.52], [-0.48, -1.80], [-0.14, -1.92],
      [ 0.22, -1.82], [ 0.46, -1.56], [ 0.52, -1.16], [ 0.54, -0.78], [ 0.64, -0.38], [ 0.76,  0.05], [ 0.78, 0.40], [ 0.78, 0.62]
    ];
    const caseBot = 0.68, caseTop = 1.04, rLen = rim2D.length;
    for (let i = 0; i < rLen; i++) {
      const a = rim2D[i], b = rim2D[(i + 1) % rLen];
      const p0 = P(a[0], caseBot, a[1]), p1 = P(b[0], caseBot, b[1]), p2 = P(b[0], caseTop, b[1]), p3 = P(a[0], caseTop, a[1]);
      mb.pushQuad(p1[0], p1[1], p1[2], p0[0], p0[1], p0[2], p3[0], p3[1], p3[2], p2[0], p2[1], p2[2], 4, 0.55, 0.55, 0.94, 0.94, 0.14, 0.15, 0.18, 0.0, 0.55);
      const ia = [a[0] * 0.89, a[1] * 0.91 - 0.04], ib = [b[0] * 0.89, b[1] * 0.91 - 0.04];
      const ip2 = P(ib[0], caseTop, ib[1]), ip3 = P(ia[0], caseTop, ia[1]), ip0 = P(ia[0], caseBot + 0.14, ia[1]), ip1 = P(ib[0], caseBot + 0.14, ib[1]);
      mb.pushQuad(p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], ip3[0], ip3[1], ip3[2], ip2[0], ip2[1], ip2[2], 4, 0.92, 0.92, 0.88, 0.88, 0.16, 0.17, 0.20, 0.0, 0.6);
      mb.pushQuad(ip0[0], ip0[1], ip0[2], ip1[0], ip1[1], ip1[2], ip2[0], ip2[1], ip2[2], ip3[0], ip3[1], ip3[2], 4, 0.45, 0.45, 0.72, 0.72, 0.22, 0.18, 0.14, 0.0, 0.6);
    }

    const centerBelly = P(-0.04, caseBot + 0.16, -0.58), centerBot = P(-0.04, caseBot, -0.58);
    for (let i = 0; i < rLen; i++) {
      const a = rim2D[i], b = rim2D[(i + 1) % rLen];
      const ha = P(a[0] * 0.87, caseBot + 0.18, a[1] * 0.89 - 0.04), hb = P(b[0] * 0.87, caseBot + 0.18, b[1] * 0.89 - 0.04);
      mb.pushTri(centerBelly[0], centerBelly[1], centerBelly[2], ha[0], ha[1], ha[2], hb[0], hb[1], hb[2], 0.5, 0.5, 0.5 + a[0] * 0.4, 0.5 + a[1] * 0.3, 0.5 + b[0] * 0.4, 0.5 + b[1] * 0.3, 11, 0.82, 0.78, 0.78, 0.96, 0.78, 0.32, 0.12);
      const ba = P(a[0], caseBot, a[1]), bb = P(b[0], caseBot, b[1]);
      mb.pushTri(centerBot[0], centerBot[1], centerBot[2], bb[0], bb[1], bb[2], ba[0], ba[1], ba[2], 0.5, 0.5, 0, 1, 1, 1, 4, 0.35, 0.35, 0.35, 0.12, 0.12, 0.14, 0.0);
    }

    mb.pushTube([P(-0.58, caseBot + 0.25, 0.44), P(-0.22, caseBot + 0.25, -1.66)], [0.044, 0.036], 6, 11, 0.85, 0.98, 1.0, 0.80, 0.32, 0.22, true);
    mb.pushTube([P(0.18, caseBot + 0.25, 0.44), P(-0.56, caseBot + 0.25, -1.46)], [0.040, 0.032], 6, 11, 0.85, 0.98, 1.0, 0.80, 0.32, 0.22, true);
    mb.pushTube([P(0.50, caseBot + 0.25, 0.36), P(0.32, caseBot + 0.25, -1.10)], [0.034, 0.028], 6, 11, 0.85, 0.96, 1.0, 0.80, 0.32, 0.22, true);
    // Cast-iron gilded harp cross-struts, tuning pinblock & crimson felt hitch-pin rail visible under open lid
    mb.pushTube([P(-0.44, caseBot + 0.24, -0.45), P(0.44, caseBot + 0.24, -0.45)], [0.032, 0.032], 6, 11, 0.86, 0.98, 0.98, 0.78, 0.30, 0.18, true);
    const pinBlock = P(0.0, caseBot + 0.21, 0.46);
    mb.pushBeveledBox(pinBlock[0], pinBlock[1], pinBlock[2], 1.24, 0.04, 0.14, pAng, 11, 0.78, 0.94, 0.92, 0.74, 0.32, 0.10, 0.8, true, 0.01);
    const feltRail = P(-0.04, caseBot + 0.23, 0.36);
    mb.pushBox(feltRail[0], feltRail[1], feltRail[2], 1.18, 0.024, 0.045, pAng, 10, 0.75, 0.92, 0.68, 0.10, 0.14, 0.0, 0.9, true, true);
    // Overstrung treble & copper-wound bass strings + articulated felt hammers & damper rail
    for (let st = 0; st < 20; st++) {
      const t = st / 19;
      mb.pushTube([P(mix(-0.56, 0.58, t), caseBot + 0.225, 0.44), P(mix(-0.46, 0.54, t), caseBot + 0.225, mix(-1.72, -0.26, t * t * 0.80 + t * 0.20))],
        [0.009, 0.009], 4, 11, 0.92, 0.98, 0.98, 0.84, 0.46, 0.22, false);
    }
    for (let bs = 0; bs < 10; bs++) {
      const t = bs / 9;
      mb.pushTube([P(mix(-0.58, -0.18, t), caseBot + 0.245, 0.44), P(mix(0.05, 0.34, t), caseBot + 0.245, mix(-1.68, -1.02, t))],
        [0.012, 0.012], 4, 11, 0.90, 0.98, 0.92, 0.64, 0.28, 0.18, false);
    }
    // 26 visible piano hammers (walnut shanks + ivory wool hammerheads) + felt damper bar
    mb.pushTube([P(-0.58, caseBot + 0.27, 0.16), P(0.58, caseBot + 0.27, 0.16)], [0.018, 0.018], 6, 4, 0.75, 0.92, 0.16, 0.15, 0.18, 0.0, true);
    for (let hm = 0; hm < 26; hm++) {
      const hx = mix(-0.56, 0.56, hm / 25);
      const lift = (hm % 5 === 0) ? 0.028 : (hm % 7 === 0 ? 0.018 : 0.0);
      mb.pushTube([P(hx, caseBot + 0.20, 0.34), P(hx, caseBot + 0.235 + lift, 0.24)], [0.007, 0.007], 4, 6, 0.78, 0.92, 0.42, 0.30, 0.22, 0.0, false);
      const hh = P(hx, caseBot + 0.235 + lift, 0.23);
      mb.pushBox(hh[0], hh[1], hh[2], 0.018, 0.032, 0.036, pAng, 15, 0.88, 0.98, 0.96, 0.93, 0.86, 0.04, 1.2, false, true);
    }

    const kbPos = P(0.0, caseBot - 0.02, 0.86);
    mb.pushBeveledBox(kbPos[0], kbPos[1], kbPos[2], 1.54, 0.08, 0.46, pAng, 4, 0.52, 0.85, 0.14, 0.15, 0.18, 0.0, 0.6, false, 0.015);
    for (const side of [-1, 1]) {
      const ck = P(side * 0.705, caseBot + 0.065, 0.86);
      mb.pushBeveledBox(ck[0], ck[1], ck[2], 0.13, 0.22, 0.44, pAng, 4, 0.65, 0.92, 0.15, 0.16, 0.19, 0.0, 0.6, true, 0.02);
    }
    const fb = P(0.0, caseBot + 0.12, 0.675);
    mb.pushBeveledBox(fb[0], fb[1], fb[2], 1.26, 0.22, 0.09, pAng, 4, 0.68, 0.92, 0.14, 0.15, 0.18, 0.0, 0.6, true, 0.015);

    // Carved tilted Gothic music desk + brass openwork trim + illuminated 2-page sheet music
    const mdLedge = P(0.0, caseTop + 0.00, 0.46);
    mb.pushBeveledBox(mdLedge[0], mdLedge[1], mdLedge[2], 0.92, 0.036, 0.11, pAng, 4, 0.78, 0.94, 0.16, 0.16, 0.20, 0.0, 0.7, false, 0.01);
    {
      const qDesk = (x0, y0, z0, x1, y1, z1, x2, y2, z2, x3, y3, z3, layer, ao0, ao1, ao2, ao3, cr, cg, cb, em) => {
        const p0 = P(x0, y0, z0), p1 = P(x1, y1, z1), p2 = P(x2, y2, z2), p3 = P(x3, y3, z3);
        mb.pushQuad(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], layer, ao0, ao1, ao2, ao3, cr, cg, cb, em, 1.0);
      };
      const zb = 0.46, zt = 0.36, yb = caseTop + 0.03, yt = caseTop + 0.37;
      // Tilted carved ebony & brass music desk backing
      qDesk(-0.44, yb, zb, 0.44, yb, zb, 0.44, yt, zt, -0.44, yt, zt, 4, 0.78, 0.78, 0.94, 0.94, 0.16, 0.16, 0.20, 0.0);
      qDesk(0.44, yb, zb - 0.025, -0.44, yb, zb - 0.025, -0.44, yt, zt - 0.025, 0.44, yt, zt - 0.025, 4, 0.65, 0.65, 0.85, 0.85, 0.14, 0.15, 0.18, 0.0);
      mb.pushTube([P(-0.44, yt, zt), P(0.0, yt + 0.04, zt - 0.01), P(0.44, yt, zt)], [0.016, 0.020, 0.016], 6, 11, 0.86, 0.98, 0.96, 0.78, 0.32, 0.14, true);
      // Illuminated 2-page open Chopin Nocturne sheet music (slightly curved forward!)
      qDesk(-0.34, yb + 0.02, zb + 0.014, -0.02, yb + 0.02, zb + 0.024, -0.02, yt - 0.03, zt + 0.024, -0.34, yt - 0.03, zt + 0.014, 15, 0.92, 0.98, 1.0, 0.95, 1.0, 0.96, 0.86, 0.52);
      qDesk(0.02, yb + 0.02, zb + 0.024, 0.34, yb + 0.02, zb + 0.014, 0.34, yt - 0.03, zt + 0.014, 0.02, yt - 0.03, zt + 0.024, 15, 0.98, 0.92, 0.95, 1.0, 1.0, 0.96, 0.86, 0.52);
      // Brass page-holder clips
      for (const cxClip of [-0.30, 0.30]) {
        mb.pushTube([P(cxClip, yb + 0.01, zb + 0.028), P(cxClip, yb + 0.07, zb + 0.026)], [0.008, 0.007], 4, 11, 0.85, 0.96, 0.96, 0.78, 0.32, 0.15, true);
      }
    }

    // Brass Piano Banker's Lamp
    mb.pushTube([P(0.0, caseTop + 0.34, 0.40), P(0.0, caseTop + 0.50, 0.44), P(0.0, caseTop + 0.52, 0.56)], [0.018, 0.016, 0.016], 6, 11, 0.82, 0.96, 0.96, 0.78, 0.32, 0.12, true);
    mb.pushTube([P(-0.26, caseTop + 0.51, 0.56), P(0.26, caseTop + 0.51, 0.56)], [0.038, 0.038], 8, 11, 0.84, 0.96, 0.96, 0.78, 0.32, 0.15, true);
    mb.pushTube([P(-0.22, caseTop + 0.48, 0.57), P(0.22, caseTop + 0.48, 0.57)], [0.026, 0.026], 6, 3, 1.0, 1.0, 1.0, 0.82, 0.38, 4.0, true);
    const lampLightP = P(0.0, caseTop + 0.45, 0.65);
    lights.push({ x: lampLightP[0], y: lampLightP[1], z: lampLightP[2], r: 1.0, g: 0.76, b: 0.36, radius: 7.5 });

    // Raised curved lacquer lid
    const lidTilt = 0.62, cL = Math.cos(lidTilt), sL = Math.sin(lidTilt);
    const Plid = (lx, lz, thick) => {
      const dx = lx + 0.78;
      return P(-0.78 + dx * cL - thick * sL, caseTop + 0.03 + dx * sL + thick * cL, lz);
    };
    const lidCenterTop = Plid(-0.06, -0.58, 0.042), lidCenterBot = Plid(-0.06, -0.58, 0.0);
    for (let i = 0; i < rLen; i++) {
      const a = rim2D[i], b = rim2D[(i + 1) % rLen];
      const ta = Plid(a[0], a[1], 0.042), tb = Plid(b[0], b[1], 0.042), ba = Plid(a[0], a[1], 0.0), bb = Plid(b[0], b[1], 0.0);
      mb.pushTri(lidCenterTop[0], lidCenterTop[1], lidCenterTop[2], ta[0], ta[1], ta[2], tb[0], tb[1], tb[2], 0.5, 0.5, 0.5 + a[0] * 0.4, 0.5 + a[1] * 0.3, 0.5 + b[0] * 0.4, 0.5 + b[1] * 0.3, 4, 0.94, 0.96, 0.96, 0.14, 0.16, 0.20, 0.0);
      mb.pushTri(lidCenterBot[0], lidCenterBot[1], lidCenterBot[2], bb[0], bb[1], bb[2], ba[0], ba[1], ba[2], 0.5, 0.5, 0.5 + b[0] * 0.4, 0.5 + b[1] * 0.3, 0.5 + a[0] * 0.4, 0.5 + a[1] * 0.3, 4, 0.78, 0.85, 0.85, 0.18, 0.18, 0.22, 0.0);
      mb.pushQuad(bb[0], bb[1], bb[2], ba[0], ba[1], ba[2], ta[0], ta[1], ta[2], tb[0], tb[1], tb[2], 4, 0.82, 0.82, 0.92, 0.92, 0.18, 0.19, 0.22, 0.0, 0.8);
    }
    mb.pushTube([P(0.68, caseTop - 0.02, 0.12), Plid(0.66, 0.12, 0.0)], [0.024, 0.020], 6, 4, 0.75, 0.92, 0.18, 0.18, 0.22, 0.0, true);

    const legProf = [[0.032, 0.0, 0.45], [0.048, 0.08, 0.72], [0.052, 0.22, 0.82], [0.072, 0.54, 0.88], [0.092, 0.68, 0.78]];
    for (const lc of [[-0.64, 0.52], [0.64, 0.52], [-0.14, -1.62]]) {
      const lp = P(lc[0], 0.0, lc[1]);
      mb.pushLathe(lp[0], lp[1], lp[2], legProf, 12, 4, 0.14, 0.15, 0.18, 0.0, true);
    }
    // Sculpted ebony pedal lyre box, twin brass columns, diagonal braces & 3 flared brass pedals
    const lyrePos = P(0.0, 0.04, 0.26);
    mb.pushBeveledBox(lyrePos[0], lyrePos[1], lyrePos[2], 0.42, 0.12, 0.14, pAng, 4, 0.45, 0.78, 0.15, 0.15, 0.18, 0.0, 0.6, false, 0.018);
    const lyreHead = P(0.0, caseBot - 0.09, 0.26);
    mb.pushBeveledBox(lyreHead[0], lyreHead[1], lyreHead[2], 0.38, 0.09, 0.14, pAng, 4, 0.55, 0.82, 0.15, 0.15, 0.18, 0.0, 0.6, false, 0.015);
    for (const side of [-0.135, 0.135]) {
      mb.pushTube([P(side, 0.14, 0.26), P(side * 0.92, 0.38, 0.26), P(side, caseBot, 0.26)], [0.024, 0.020, 0.024], 8, 11, 0.68, 0.86, 0.92, 0.75, 0.32, 0.08, false);
      mb.pushTube([P(side * 0.9, 0.12, 0.22), P(side * 1.15, caseBot, -0.22)], [0.016, 0.016], 6, 4, 0.55, 0.75, 0.16, 0.16, 0.20, 0.0, false);
    }
    mb.pushTube([P(0.0, 0.15, 0.26), P(0.0, caseBot - 0.06, 0.26)], [0.014, 0.014], 6, 11, 0.65, 0.82, 0.94, 0.76, 0.32, 0.08, false);
    for (const ped of [-0.10, 0.0, 0.10]) {
      mb.pushTube([P(ped, 0.09, 0.28), P(ped, 0.075, 0.42)], [0.015, 0.020], 6, 11, 0.76, 0.95, 0.96, 0.78, 0.32, 0.16, true);
      const pp = P(ped, 0.068, 0.42);
      mb.pushBeveledBox(pp[0], pp[1], pp[2], 0.044, 0.022, 0.085, pAng, 11, 0.78, 0.96, 0.98, 0.80, 0.34, 0.18, 0.8, false, 0.008);
    }

    const benchP = P(0.0, 0.46, 1.38);
    mb.pushBeveledBox(benchP[0], benchP[1], benchP[2], 0.92, 0.09, 0.42, pAng, 7, 0.65, 0.92, 0.18, 0.16, 0.20, 0.0, 0.8, false, 0.02);
    for (const bx of [-0.38, 0.38]) for (const bz of [-0.15, 0.15]) {
      const blp = P(bx, 0.0, 1.38 + bz);
      mb.pushLathe(blp[0], blp[1], blp[2], [[0.024, 0, 0.45], [0.038, 0.46, 0.80]], 8, 4, 0.15, 0.15, 0.18, 0.0, true);
    }
    const pianoObbC = P(0.0, 0.0, -0.55);
    obbColliders.push({ cx: pianoObbC[0], cz: pianoObbC[2], hx: 0.95, hz: 1.66, yaw: pAng, y0: floorY, y1: floorY + 2.0 });
    obbColliders.push({ cx: benchP[0], cz: benchP[2], hx: 0.50, hz: 0.28, yaw: pAng, y0: floorY, y1: floorY + 0.65 });

    // Candles, roses, climbing rose vines & widened entrance marble urns
    const rand = mulberry32(1107);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TWO_PI + 0.18;
      const distSouth = Math.abs(Math.atan2(Math.sin(a - Math.PI * 0.5), Math.cos(a - Math.PI * 0.5)));
      const rad = distSouth < 0.45 ? 5.8 + (i % 2) * 3.8 : 3.2 + (i % 3) * 1.9;
      mb.pushCandle(cx + Math.cos(a) * rad, floorY, cz + Math.sin(a) * rad, 0.26 + rand() * 0.56, 0.072 + rand() * 0.03);
    }
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * TWO_PI + rand() * 0.2, ring = i % 3;
      const rad = ring === 0 ? 2.6 + rand() * 0.9 : ring === 1 ? 6.2 + rand() * 2.2 : 11.4 + rand() * 0.8;
      const ry = ring === 2 ? baseY + 0.52 : floorY + 0.06;
      mb.pushWhiteRose(cx + Math.cos(a) * rad, ry, cz + Math.sin(a) * rad, 0.92 + rand() * 0.45, rand() * TWO_PI, (rand() - 0.5) * 0.40, (rand() - 0.5) * 0.40);
    }
    const rOnPiano = P(0.68, caseTop + 0.04, 0.48);
    mb.pushWhiteRose(rOnPiano[0], rOnPiano[1], rOnPiano[2], 0.85, 0.8, 0.22, -0.18);
    // Ground-scattered fallen white rose petals across Chopin Rotunda marble floor & steps
    for (let i = 0; i < 42; i++) {
      const a = rand() * TWO_PI;
      const rad = 2.0 + rand() * 8.4;
      const pxP = cx + Math.cos(a) * rad, pzP = cz + Math.sin(a) * rad;
      const pyP = floorY + 0.006;
      mb.pushRosePetal(pxP, pyP, pzP, 0.85 + rand() * 0.6, rand() * TWO_PI, (rand() - 0.5) * 0.9);
    }

    for (let vi = 0; vi < 4; vi++) {
      const a = colAngles[[0, 2, 5, 7][vi] % colAngles.length];
      const colX = cx + Math.cos(a) * colR, colZ = cz + Math.sin(a) * colR;
      const vPts = [], vRads = [];
      for (let s = 0; s <= 12; s++) {
        const t = s / 12, va = a + t * TWO_PI * 2.0, vr = 0.37 - t * 0.04;
        const vx = colX + Math.cos(va) * vr, vy = floorY + 0.45 + t * 5.2, vz = colZ + Math.sin(va) * vr;
        vPts.push([vx, vy, vz]); vRads.push(0.032 * (1.0 - t * 0.35));
        if (s > 1 && s % 2 === 0) mb.pushWhiteRose(vx + Math.cos(va) * 0.08, vy, vz + Math.sin(va) * 0.08, 0.78 + (s % 3) * 0.10, va, 0.55 * Math.sin(va), -0.55 * Math.cos(va));
      }
      mb.pushTube(vPts, vRads, 6, 6, 0.45, 0.82, 0.14, 0.30, 0.16, 0.0, false);
    }

    for (const uSide of [-1, 1]) {
      const uA = Math.PI * 0.5 + uSide * 0.68;
      const ux = cx + Math.cos(uA) * (colR + 0.88), uz = cz + Math.sin(uA) * (colR + 0.88);
      mb.pushLathe(ux, floorY, uz, [[0.42, 0.0, 0.45], [0.36, 0.40, 0.80], [0.20, 0.54, 0.75], [0.42, 0.80, 0.92], [0.38, 1.02, 0.96], [0.46, 1.12, 0.98], [0.32, 1.09, 0.72]], 16, 5, 0.95, 0.96, 0.99, 0.0, true);
      for (let r = 0; r < 5; r++) {
        const ra = (r / 5) * TWO_PI;
        mb.pushWhiteRose(ux + Math.cos(ra) * 0.22, floorY + 1.16, uz + Math.sin(ra) * 0.22, 0.85, ra, 0.32, -0.22);
      }
      colliders.push({ x: ux, z: uz, r: 0.55 });
    }

    lights.push({ x: cx, y: floorY + 3.2, z: cz + 1.2, r: 0.62, g: 0.80, b: 1.0, radius: 18.0 });
    lights.push({ x: cx - 3.6, y: floorY + 1.4, z: cz + 2.8, r: 1.0, g: 0.64, b: 0.26, radius: 15.0 });
    lights.push({ x: cx + 3.8, y: floorY + 1.4, z: cz + 2.4, r: 1.0, g: 0.64, b: 0.26, radius: 15.0 });
    lights.push({ x: cx, y: floorY + 1.6, z: cz - 4.2, r: 1.0, g: 0.68, b: 0.32, radius: 16.0 });
    cones.push({ x: cx, y: domeBase + domeH * 0.65, z: cz + 0.2, r: 0.54, g: 0.72, b: 0.96, height: 11.0, radius: 4.2, topRatio: 0.44 });

    const lampLx0 = cx - 10.2, lampLx1 = cx + 10.2, lampLz = cz + 14.5;
    mb.pushStreetLamp(lampLx0, getTerrainHeight(lampLx0, lampLz), lampLz, 5.6, 0.3, lights, cones, true);
    mb.pushStreetLamp(lampLx1, getTerrainHeight(lampLx1, lampLz), lampLz, 5.6, -0.3, lights, cones, true);
    colliders.push({ x: lampLx0, z: lampLz, r: 0.48 });
    colliders.push({ x: lampLx1, z: lampLz, r: 0.48 });
  }

  // ==========================================================================
  // 9. RAISED DRY CANAL QUAYS (+0.18m, ZERO FLOOD!), 3 TRIPLE-ARCH BRIDGES & GONDOLAS
  // ==========================================================================

  function buildCanalQuaysAndBridges(mb, lights, cones, colliders, wallColliders, perches) {
    // 1. FULL-WIDTH RAISED DRY STONE QUAY PROMENADES (y = QUAY_Y = +0.20m, width = 6.5m on BOTH banks z in [-780..+302]!)
    // Round 8: Split each bank cleanly at exact Venetian Rio mouth edges so open canal water flows seamlessly from the Grand Canal into every Rio!
    for (const side of [-1, 1]) {
      const zBreaks = [];
      for (let z = -780; z <= 302; z += 4.0) zBreaks.push(Math.min(302.0, z));
      if (zBreaks[zBreaks.length - 1] < 302.0) zBreaks.push(302.0);
      for (let ri = 0; ri < VENETIAN_RII.length; ri++) {
        const r = VENETIAN_RII[ri];
        if (r.gcSide === side) {
          zBreaks.push(r.coord - r.halfW, r.coord + r.halfW);
        }
      }
      zBreaks.sort((a, b) => a - b);
      const cleanZ = [];
      for (let i = 0; i < zBreaks.length; i++) {
        if (cleanZ.length === 0 || zBreaks[i] - cleanZ[cleanZ.length - 1] > 0.08) cleanZ.push(zBreaks[i]);
      }

      for (let qi = 0; qi < cleanZ.length - 1; qi++) {
        const z0 = cleanZ[qi], z1 = cleanZ[qi + 1];
        const zMidQ = 0.5 * (z0 + z1);
        // Leave gleaming open canal water mouth wherever a Venetian Rio branches off this bank!
        if (isInRioGrandCanalMouth(side, zMidQ, -0.04)) continue;

        const cx0 = canalCenterX(z0), cx1 = canalCenterX(z1);
        const hw0 = canalHalfWidth(z0), hw1 = canalHalfWidth(z1);
        const xEdge0 = cx0 + side * (hw0 - 0.14), xEdge1 = cx1 + side * (hw1 - 0.14);
        const xPlinth0 = cx0 + side * (hw0 - 0.30), xPlinth1 = cx1 + side * (hw1 - 0.30);
        const xCurb0 = cx0 + side * (hw0 + 0.72), xCurb1 = cx1 + side * (hw1 + 0.72);
        const xBack0 = cx0 + side * (hw0 + QUAY_WIDTH + 0.08), xBack1 = cx1 + side * (hw1 + QUAY_WIDTH + 0.08);
        if (z1 > seaEdgeZ(xEdge0) + 1.5) continue;
        const yBot = WATER_Y - 2.65;
        const yWaterSub = WATER_Y + 0.08;
        const yWaterPlinthTop = WATER_Y + 0.58;
        const yWaterBevelBot = WATER_Y + 0.42;
        const nearBridgeOrSteps =
          Math.abs(zMidQ + 240.0) < 5.0 || Math.abs(zMidQ + 80.0) < 5.0 ||
          Math.abs(zMidQ - 10.0) < 5.2 || Math.abs(zMidQ - 170.0) < 5.2 ||
          isInRioGrandCanalMouth(side, zMidQ, 2.2) ||
          (side > 0 && (Math.abs(zMidQ + 120.0) < 2.2 || Math.abs(zMidQ - 42.0) < 2.2)) ||
          (side < 0 && (Math.abs(zMidQ + 40.0) < 2.2 || Math.abs(zMidQ - 120.0) < 2.2));

        // Round 10 Photoreal Canal Quays: dark wet weathered Istrian coping (zero bright white strip!)
        // + 3-tier tidal moss/algae waterline band (submerged dark -> green-brown algae -> damp masonry)!
        if (side > 0) {
          if (!nearBridgeOrSteps) {
            mb.pushQuad(xPlinth0, yBot, z0, xPlinth1, yBot, z1, xPlinth1, yWaterSub, z1, xPlinth0, yWaterSub, z0, 1, 0.14, 0.14, 0.26, 0.26, 0.13, 0.20, 0.14, 0.0, 0.45);
            mb.pushQuad(xPlinth0, yWaterSub, z0, xPlinth1, yWaterSub, z1, xPlinth1, yWaterBevelBot, z1, xPlinth0, yWaterBevelBot, z0, 17, 0.24, 0.24, 0.42, 0.42, 0.17, 0.29, 0.18, 0.0, 0.45);
            mb.pushQuad(xPlinth0, yWaterBevelBot, z0, xPlinth1, yWaterBevelBot, z1, xEdge1, yWaterPlinthTop, z1, xEdge0, yWaterPlinthTop, z0, 17, 0.36, 0.36, 0.48, 0.48, 0.22, 0.32, 0.22, 0.0, 0.45);
            mb.pushQuad(xEdge0, yWaterPlinthTop, z0, xEdge1, yWaterPlinthTop, z1, xEdge1, QUAY_Y + 0.02, z1, xEdge0, QUAY_Y + 0.02, z0, 29, 0.38, 0.38, 0.62, 0.62, 0.48, 0.50, 0.52, 0.0, 0.45);
          } else {
            mb.pushQuad(xEdge0, yBot, z0, xEdge1, yBot, z1, xEdge1, yWaterPlinthTop, z1, xEdge0, yWaterPlinthTop, z0, 17, 0.16, 0.16, 0.42, 0.42, 0.17, 0.29, 0.18, 0.0, 0.45);
            mb.pushQuad(xEdge0, yWaterPlinthTop, z0, xEdge1, yWaterPlinthTop, z1, xEdge1, QUAY_Y + 0.02, z1, xEdge0, QUAY_Y + 0.02, z0, 29, 0.38, 0.38, 0.62, 0.62, 0.48, 0.50, 0.52, 0.0, 0.45);
          }
          mb.pushQuad(xEdge0, QUAY_Y + 0.02, z0, xEdge1, QUAY_Y + 0.02, z1, xCurb1, QUAY_Y + 0.02, z1, xCurb0, QUAY_Y + 0.02, z0, 29, 0.48, 0.48, 0.64, 0.64, 0.44, 0.46, 0.48, 0.0, 0.45);
          mb.pushQuad(xCurb0, QUAY_Y, z0, xCurb1, QUAY_Y, z1, xBack1, QUAY_Y, z1, xBack0, QUAY_Y, z0, 0, 0.68, 0.68, 0.78, 0.78, 0.76, 0.78, 0.80, 0.0, 0.625);
          if (!isInRioGrandCanalMouth(side, zMidQ, 3.6)) {
            mb.pushQuad(xBack0, QUAY_Y, z0, xBack1, QUAY_Y, z1, xBack1 + 0.35, -0.05, z1, xBack0 + 0.35, -0.05, z0, 1, 0.56, 0.56, 0.34, 0.34, 0.44, 0.45, 0.47, 0.0, 0.45);
          }
        } else {
          if (!nearBridgeOrSteps) {
            mb.pushQuad(xPlinth1, yBot, z1, xPlinth0, yBot, z0, xPlinth0, yWaterSub, z0, xPlinth1, yWaterSub, z1, 1, 0.14, 0.14, 0.26, 0.26, 0.13, 0.20, 0.14, 0.0, 0.45);
            mb.pushQuad(xPlinth1, yWaterSub, z1, xPlinth0, yWaterSub, z0, xPlinth0, yWaterBevelBot, z0, xPlinth1, yWaterBevelBot, z1, 17, 0.24, 0.24, 0.42, 0.42, 0.17, 0.29, 0.18, 0.0, 0.45);
            mb.pushQuad(xPlinth1, yWaterBevelBot, z1, xPlinth0, yWaterBevelBot, z0, xEdge0, yWaterPlinthTop, z0, xEdge1, yWaterPlinthTop, z1, 17, 0.36, 0.36, 0.48, 0.48, 0.22, 0.32, 0.22, 0.0, 0.45);
            mb.pushQuad(xEdge1, yWaterPlinthTop, z1, xEdge0, yWaterPlinthTop, z0, xEdge0, QUAY_Y + 0.02, z0, xEdge1, QUAY_Y + 0.02, z1, 29, 0.38, 0.38, 0.62, 0.62, 0.48, 0.50, 0.52, 0.0, 0.45);
          } else {
            mb.pushQuad(xEdge1, yBot, z1, xEdge0, yBot, z0, xEdge0, yWaterPlinthTop, z0, xEdge1, yWaterPlinthTop, z1, 17, 0.16, 0.16, 0.42, 0.42, 0.17, 0.29, 0.18, 0.0, 0.45);
            mb.pushQuad(xEdge1, yWaterPlinthTop, z1, xEdge0, yWaterPlinthTop, z0, xEdge0, QUAY_Y + 0.02, z0, xEdge1, QUAY_Y + 0.02, z1, 29, 0.38, 0.38, 0.62, 0.62, 0.48, 0.50, 0.52, 0.0, 0.45);
          }
          mb.pushQuad(xCurb0, QUAY_Y + 0.02, z0, xCurb1, QUAY_Y + 0.02, z1, xEdge1, QUAY_Y + 0.02, z1, xEdge0, QUAY_Y + 0.02, z0, 29, 0.64, 0.64, 0.48, 0.48, 0.44, 0.46, 0.48, 0.0, 0.45);
          mb.pushQuad(xBack0, QUAY_Y, z0, xBack1, QUAY_Y, z1, xCurb1, QUAY_Y, z1, xCurb0, QUAY_Y, z0, 0, 0.78, 0.78, 0.68, 0.68, 0.76, 0.78, 0.80, 0.0, 0.625);
          if (!isInRioGrandCanalMouth(side, zMidQ, 3.6)) {
            mb.pushQuad(xBack0 - 0.35, -0.05, z0, xBack1 - 0.35, -0.05, z1, xBack1, QUAY_Y, z1, xBack0, QUAY_Y, z0, 1, 0.34, 0.34, 0.56, 0.56, 0.44, 0.45, 0.47, 0.0, 0.45);
          }
        }

        // Cast-iron quay rainwater scupper drain grates recessed cleanly on wet cobble margin (0 z-fight with curb!)
        if (!nearBridgeOrSteps && z0 >= -260 && z0 <= 160 && (qi % 4 === 2) && (z1 - z0) >= 2.0) {
          const gxQ = 0.5 * (xCurb0 + xCurb1) + side * 0.36;
          if ((qi % 8 === 2) && NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
            mb.emitBakedProp('drain_grate', gxQ, QUAY_Y + 0.008, zMidQ, 0.0, 0.46, 0.20, 0.64, 26, [0.18, 0.20, 0.23], 1.0, 0.0);
          } else {
            mb.pushBeveledBox(gxQ, QUAY_Y + 0.004, zMidQ, 0.32, 0.014, 0.46, 0, 4, 0.48, 0.80, 0.16, 0.18, 0.22, 0.0, 0.833, true, 0.003);
          }
        }

        // Periodic canal quay streetlamps placed cleanly on curb edge (strictly clear of Grand Bridges & Rio mouths!)
        if (z0 >= -260 && z0 < 164 && Math.abs(z0 - Math.round(z0)) < 0.05 && ((Math.round(z0) + 260) % 40 === 0) &&
            Math.abs(z0 + 240) > 12 && Math.abs(z0 + 80) > 12 && Math.abs(z0 - 10) > 12 && Math.abs(z0 - 170) > 12 &&
            !isInRioGrandCanalMouth(side, z0, 6.2)) {
          const lx = xCurb0 + side * 0.45, lz = z0;
          mb.pushStreetLamp(lx, QUAY_Y, lz, 5.4, side > 0 ? Math.PI : 0, lights, cones, Math.abs(z0) < 100);
          colliders.push({ x: lx, z: lz, r: 0.45 });
        }
      }
    }

    // 1B. CAST-IRON MOORING BOLLARDS & CATENARY SWAG CHAINS ALONG BOTH CANAL QUAYS
    {
      const stepLandings = [
        { side:  1, z: -120.0 },
        { side: -1, z:  -40.0 },
        { side:  1, z:   42.0 },
        { side: -1, z:  120.0 }
      ];
      const isNearQuayFeature = (side, z) => {
        if (Math.abs(z + 240.0) < 9.0 || Math.abs(z + 80.0) < 9.0 || Math.abs(z - 10.0) < 9.0 || Math.abs(z - 170.0) < 9.0) return true;
        if (isInRioGrandCanalMouth(side, z, 5.8)) return true;
        for (const sl of stepLandings) if (sl.side === side && Math.abs(z - sl.z) < 4.5) return true;
        if (side < 0 && Math.abs(z - GONDOLA_DOCK.z) < 4.5) return true; // Keep West Gondola Dock clear
        return false;
      };
      for (const side of [-1, 1]) {
        let prevB = null;
        for (let bz = -224.0; bz <= 156.0; bz += 16.0) {
          if (isNearQuayFeature(side, bz)) { prevB = null; continue; }
          const bcx = canalCenterX(bz), bhw = canalHalfWidth(bz);
          const bx = bcx + side * (bhw + 0.46);
          // Stone plinth collar + cast-iron mooring bollard with brass cap
          mb.pushLathe(bx, QUAY_Y, bz, [
            [0.24, 0.0, 0.42], [0.22, 0.08, 0.68], [0.15, 0.14, 0.78], [0.13, 0.54, 0.88],
            [0.19, 0.62, 0.94], [0.17, 0.72, 0.96], [0.06, 0.78, 0.92]
          ], 10, 4, 0.18, 0.20, 0.24, 0.0, true);
          mb.pushLathe(bx, QUAY_Y + 0.76, bz, [[0.09, 0.0, 0.80], [0.07, 0.05, 0.94], [0.015, 0.09, 1.0]], 8, 11, 0.92, 0.74, 0.32, 0.06, true);
          colliders.push({ x: bx, z: bz, r: 0.34 });
          if (prevB && Math.abs(bz - prevB[2]) <= 16.5) {
            const cPts = [], cRads = [];
            for (let s = 0; s <= 6; s++) {
              const t = s / 6;
              cPts.push([mix(prevB[0], bx, t), QUAY_Y + 0.64 - Math.sin(t * Math.PI) * 0.28, mix(prevB[2], bz, t)]);
              cRads.push(0.026);
            }
            mb.pushTube(cPts, cRads, 5, 4, 0.52, 0.78, 0.16, 0.18, 0.22, 0.0, false);
          }
          prevB = [bx, QUAY_Y, bz];
        }
      }

      // 1C. WARM QUAY-SIDE STONE WATER LANDING STEPS (GRADINI) WITH HANDRAILS, MOORING RINGS, FENDERS & LANTERNS
      for (const sl of stepLandings) {
        const scx = canalCenterX(sl.z), shw = canalHalfWidth(sl.z);
        const edgeX = scx + sl.side * (shw - 0.14);
        const stepDir = -sl.side; // steps descend inward toward canal water!
        const numSteps = 5;
        for (let st = 0; st < numSteps; st++) {
          const sx = edgeX + stepDir * (0.28 + st * 0.44);
          const syTop = QUAY_Y - st * 0.26;
          const syBot = WATER_Y - 0.60;
          mb.pushBeveledBox(sx, syBot, sl.z, 0.46, syTop - syBot, 3.0, 0, 29, 0.24, 0.66, 0.50, 0.52, 0.53, 0.0, 0.45, true, 0.025);
        }
        // Flanking stone step cheek piers & warm mooring lantern on top pier
        for (const zDir of [-1, 1]) {
          const pz = sl.z + zDir * 1.66;
          const pxTop = edgeX + sl.side * 0.32;
          mb.pushBeveledBox(pxTop, QUAY_Y, pz, 0.56, 0.96, 0.42, 0, 29, 0.38, 0.72, 0.54, 0.55, 0.56, 0.0, 0.45, true, 0.03);
          mb.pushTube([
            [pxTop, QUAY_Y + 0.94, pz],
            [edgeX + stepDir * 1.65, QUAY_Y - 0.25, pz]
          ], [0.026, 0.022], 5, 4, 0.62, 0.86, 0.16, 0.18, 0.22, 0.0, true);
          colliders.push({ x: pxTop, z: pz, r: 0.38 });
        }
        // Weathered timber fender piling + forged iron mooring ring beside water steps
        const pilX = edgeX + stepDir * 1.85, pilZ = sl.z + 2.05;
        mb.pushTube([[pilX, WATER_Y - 0.75, pilZ], [pilX, QUAY_Y + 0.92, pilZ]], [0.15, 0.13], 7, 6, 0.30, 0.76, 0.24, 0.18, 0.14, 0.0, true);
        const ringPts = [];
        for (let rs = 0; rs <= 8; rs++) {
          const ra = (rs / 8) * TWO_PI;
          ringPts.push([edgeX + stepDir * 0.08, QUAY_Y - 0.16 + Math.sin(ra) * 0.10, sl.z - 2.25 + Math.cos(ra) * 0.10]);
        }
        mb.pushTube(ringPts, ringPts.map(() => 0.024), 4, 26, 0.48, 0.82, 0.16, 0.18, 0.22, 0.0, false);
        if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
          mb.emitBakedProp('shrub_clump', edgeX + sl.side * 0.34, QUAY_Y + 0.015, sl.z + 2.18, sl.z * 0.1, 0.46, 0.40, 0.46, 17, [0.22, 0.36, 0.22], 1.0, 0.0);
        }
        const lanP = [edgeX + sl.side * 0.32, QUAY_Y + 0.96, sl.z - 1.66];
        mb.pushWarmLanternHead(lanP[0], lanP[1] + 0.04, lanP[2], 0.34, 0.14, 2.40, true, true);
        lights.push({ x: lanP[0], y: lanP[1] + 0.32, z: lanP[2], r: 1.0, g: 0.68, b: 0.30, radius: 11.0 });
      }
    }

    // 2. THREE TRUE ARCHED TRIPLE-SPAN VENETIAN GOTHIC STONE BRIDGES
    for (let bi = 0; bi < BRIDGES.length; bi++) {
      const b = BRIDGES[bi];
      const cx = b.cx, cz = b.z, hs = b.halfSpan, hw = b.halfWidth, apex = b.apex;
      const deckY = (dx) => QUAY_Y + apex * Math.pow(Math.max(0.0, Math.cos(clamp(dx / hs, -1, 1) * Math.PI * 0.5)), 1.45);

      const archDefs = [
        { ox: -9.8, rad: 3.4, springY: WATER_Y + 0.18 },
        { ox:  0.0, rad: 5.0, springY: WATER_Y + 0.18 },
        { ox:  9.8, rad: 3.4, springY: WATER_Y + 0.18 }
      ];
      for (const pierX of [-5.7, 5.7, -14.2, 14.2]) {
        const px = cx + pierX, topY = deckY(pierX);
        // Bevelled mossy canal-waterline stone pier footing plinth (dark green-brown tidal algae patina at waterline!)
        mb.pushBeveledBox(px, WATER_Y - 0.65, cz, 1.88, 1.24, hw * 2.04 + 0.34, 0, 17, 0.18, 0.44, 0.16, 0.28, 0.18, 0.0, 0.45, true, 0.09);
        mb.pushBeveledBox(px, WATER_Y - 1.4, cz, 1.55, topY - (WATER_Y - 1.4), hw * 2.04, 0, 1, 0.26, 0.64, 0.48, 0.49, 0.48, 0.0, 0.45, true, 0.08);
        for (const zDir of [-1, 1]) {
          mb.pushLathe(px, WATER_Y - 1.2, cz + zDir * (hw * 1.02), [[0.85, 0.0, 0.26], [0.82, topY - WATER_Y + 0.5, 0.64], [0.10, topY - WATER_Y + 1.15, 0.76]], 4, 1, 0.52, 0.53, 0.52, 0.0, false, Math.PI * 0.25);
        }
      }

      for (const ad of archDefs) {
        const segs = 10, archPtsS = [], archPtsN = [], archRads = [];
        for (let s = 0; s < segs; s++) {
          const a0 = Math.PI * (1.0 - s / segs), a1 = Math.PI * (1.0 - (s + 1) / segs);
          const lx0 = ad.ox + Math.cos(a0) * ad.rad, ly0 = ad.springY + Math.sin(a0) * (ad.rad * 0.64);
          const lx1 = ad.ox + Math.cos(a1) * ad.rad, ly1 = ad.springY + Math.sin(a1) * (ad.rad * 0.64);
          const top0 = deckY(lx0) + 0.02, top1 = deckY(lx1) + 0.02;
          if (s === 0) { archPtsS.push([cx + lx0, ly0 + 0.06, cz + hw + 0.08]); archPtsN.push([cx + lx0, ly0 + 0.06, cz - hw - 0.08]); archRads.push(0.14); }
          archPtsS.push([cx + lx1, ly1 + 0.06, cz + hw + 0.08]); archPtsN.push([cx + lx1, ly1 + 0.06, cz - hw - 0.08]); archRads.push(0.14);

          mb.pushQuad(cx + lx0, ly0, cz - hw, cx + lx0, ly0, cz + hw, cx + lx1, ly1, cz + hw, cx + lx1, ly1, cz - hw, 29, 0.22, 0.26, 0.26, 0.22, 0.46, 0.48, 0.50, 0.0, 0.45);
          mb.pushQuad(cx + lx0, ly0, cz + hw, cx + lx1, ly1, cz + hw, cx + lx1, top1, cz + hw, cx + lx0, top0, cz + hw, 29, 0.36, 0.36, 0.66, 0.66, 0.58, 0.58, 0.56, 0.0, 0.45);
          mb.pushQuad(cx + lx1, ly1, cz - hw, cx + lx0, ly0, cz - hw, cx + lx0, top0, cz - hw, cx + lx1, top1, cz - hw, 29, 0.36, 0.36, 0.66, 0.66, 0.58, 0.58, 0.56, 0.0, 0.45);
        }
        mb.pushTube(archPtsS, archRads, 6, 29, 0.48, 0.68, 0.62, 0.62, 0.60, 0.0, false);
        mb.pushTube(archPtsN, archRads, 6, 29, 0.48, 0.68, 0.62, 0.62, 0.60, 0.0, false);
        const crownY = ad.springY + ad.rad * 0.64;
        for (const zSign of [-1, 1]) mb.pushBeveledBox(cx + ad.ox, crownY - 0.16, cz + zSign * (hw + 0.12), 0.38, 0.55, 0.24, 0, 29, 0.48, 0.74, 0.64, 0.63, 0.60, 0.0, 0.45, true, 0.04);
      }

      const deckSegs = 12, curbPtsS = [], curbPtsN = [], railPtsS = [], railPtsN = [], curbRads = [], railRads = [];
      for (let s = 0; s <= deckSegs; s++) {
        const dx = mix(-hs, hs, s / deckSegs), y = deckY(dx);
        curbPtsS.push([cx + dx, y + 0.14, cz + hw - 0.24]); curbPtsN.push([cx + dx, y + 0.14, cz - hw + 0.24]);
        railPtsS.push([cx + dx, y + 1.08, cz + hw - 0.24]); railPtsN.push([cx + dx, y + 1.08, cz - hw + 0.24]);
        curbRads.push(0.24); railRads.push(0.20);
        if (s < deckSegs) {
          const dx1 = mix(-hs, hs, (s + 1) / deckSegs), y1 = deckY(dx1);
          mb.pushQuad(cx + dx, y, cz - hw, cx + dx, y, cz + hw, cx + dx1, y1, cz + hw, cx + dx1, y1, cz - hw, 0, 0.70, 0.70, 0.70, 0.70, 0.66, 0.68, 0.70, 0.0, 0.625);
          const xm = cx + 0.5 * (dx + dx1), ym = 0.5 * (y + y1);
          for (const zSign of [-1, 1]) {
            mb.pushLathe(xm, ym + 0.20, cz + zSign * (hw - 0.24), [[0.12, 0.0, 0.40], [0.135, 0.42, 0.70], [0.085, 0.72, 0.66], [0.12, 0.86, 0.64]], 10, 1, 0.56, 0.56, 0.54, 0.0, true);
          }
        }
      }
      mb.pushTube(curbPtsS, curbRads, 6, 1, 0.42, 0.64, 0.48, 0.49, 0.48, 0.0, false);
      mb.pushTube(curbPtsN, curbRads, 6, 1, 0.42, 0.64, 0.48, 0.49, 0.48, 0.0, false);
      mb.pushTube(railPtsS, railRads, 6, 1, 0.56, 0.74, 0.58, 0.58, 0.55, 0.0, false);
      mb.pushTube(railPtsN, railRads, 6, 1, 0.56, 0.74, 0.58, 0.58, 0.55, 0.0, false);

      // Solid balustrade wallColliders along North & South edges of every bridge!
      for (const zSign of [-1, 1]) {
        const pz = cz + zSign * (hw - 0.24);
        wallColliders.push({ ax: cx - hs, az: pz, bx: cx + hs, bz: pz, thick: 0.48, y0: QUAY_Y, y1: QUAY_Y + apex + 1.4 });
      }

      for (const xEnd of [-hs, hs]) {
        const nx = cx + xEnd, ny = deckY(xEnd);
        for (const zSign of [-1, 1]) {
          const nz = cz + zSign * (hw - 0.24);
          mb.pushBeveledBox(nx, ny - 0.20, nz, 0.72, 1.50, 0.72, 0, 1, 0.34, 0.68, 0.52, 0.52, 0.50, 0.0, 0.45, true, 0.05);
          mb.pushBeveledBox(nx, ny + 1.28, nz, 0.84, 0.16, 0.84, 0, 1, 0.50, 0.74, 0.58, 0.58, 0.55, 0.0, 0.45, true, 0.03);
          mb.pushLathe(nx, ny + 1.44, nz, [[0.18, 0, 0.56], [0.24, 0.18, 0.72], [0.16, 0.34, 0.74], [0.03, 0.44, 0.78]], 12, 1, 0.58, 0.58, 0.55, 0.0, true);
        }
      }

      for (const pxOff of [-6.0, 6.0]) {
        const py = deckY(pxOff);
        for (const zSign of [-1, 1]) {
          const lx = cx + pxOff, lz = cz + zSign * (hw - 0.24);
          mb.pushBeveledBox(lx, py, lz, 0.72, 1.32, 0.72, 0, 1, 0.40, 0.70, 0.54, 0.54, 0.52, 0.0, 0.45, true, 0.05);
          mb.pushStreetLamp(lx, py + 1.30, lz, 2.95, zSign > 0 ? 0 : Math.PI, lights, cones, bi < 2);
          if (bi === 0 && zSign < 0) perches.push({ x: lx, y: py + 5.6, z: lz });
        }
      }
    }

    // 3. 9 Curved Venetian Gondolas — weathered striped mooring posts (pali da casada) + brass caps + lantern descriptors
    const poleColors = [
      [0.48, 0.16, 0.17], // Aged Venetian crimson
      [0.16, 0.24, 0.38], // Muted Adriatic navy
      [0.66, 0.62, 0.54]  // Weathered ivory
    ];
    for (let i = 0; i < MOORED_GONDOLAS.length && i < 9; i++) {
      const g = MOORED_GONDOLAS[i];
      const c = Math.cos(g.yaw), s = Math.sin(g.yaw);
      const P = (lx, ly, lz) => [g.x + lx * c - lz * s, g.y + ly, g.z + lx * s + lz * c];
      const pCol = poleColors[i % 2];
      // Segmented Venetian striped mooring pole with turned brass cap finial
      for (let seg = 0; seg < 4; seg++) {
        const yA = -1.2 + seg * 0.88, yB = yA + 0.88;
        const tA = seg / 4, tB = (seg + 1) / 4;
        const pA = P(mix(1.15, 1.32, tA), yA, mix(1.6, 1.68, tA));
        const pB = P(mix(1.15, 1.32, tB), yB, mix(1.6, 1.68, tB));
        const col = (seg % 2 === 0) ? pCol : poleColors[2];
        mb.pushTube([pA, pB], [mix(0.135, 0.112, tA), mix(0.135, 0.112, tB)], 10, 6, mix(0.35, 0.85, tA), mix(0.35, 0.85, tB), col[0], col[1], col[2], 0.0, seg === 3);
      }
      const capP = P(1.32, 2.34, 1.68);
      mb.pushLathe(capP[0], capP[1], capP[2], [[0.125, 0.0, 0.72], [0.14, 0.05, 0.88], [0.09, 0.14, 0.94], [0.02, 0.24, 1.0]], 10, 25, 0.92, 0.74, 0.32, 0.08, true);
      if (g.hasLight && lights) {
        const lPos = P(0.18, 0.72, 3.15);
        lights.push({ x: lPos[0], y: lPos[1] + 0.35, z: lPos[2], r: 1.0, g: 0.68, b: 0.28, radius: 11.0 });
      }
    }

    // 3B. 4 Sculpted Wooden Canal Landing Jetties (Pontili / canal_pier) & 4 Additional Moored Lacquered Gondolas
    if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
      const pierSpecs = [
        { pz: -4.0,   side: -1 }, // Main Gondola Dock (dynamic boat moors right alongside)
        { pz: -145.0, side: -1 },
        { pz: 72.0,   side:  1 },
        { pz: 148.0,  side:  1 }
      ];
      for (let pi = 0; pi < pierSpecs.length; pi++) {
        const ps = pierSpecs[pi];
        const cxP = canalCenterX(ps.pz), hwP = canalHalfWidth(ps.pz);
        const px = cxP + ps.side * (hwP - 0.12);
        const pYaw = ps.side < 0 ? 0.0 : Math.PI;
        mb.emitBakedProp('canal_pier', px, WATER_Y - 2.95, ps.pz, pYaw, 0.88, 1.0, 0.90, 6, [0.58, 0.45, 0.32], 1.0, 0.0);
        // Weathered timber fender piling & damp quay edge tuft flanking each jetty
        const fPilX = cxP + ps.side * (hwP - 2.95);
        mb.pushTube([[fPilX, WATER_Y - 0.75, ps.pz + 1.45], [fPilX, QUAY_Y + 0.88, ps.pz + 1.45]], [0.14, 0.12], 7, 6, 0.32, 0.76, 0.24, 0.18, 0.14, 0.0, true);
        mb.emitBakedProp('shrub_clump', cxP + ps.side * (hwP + 0.24), QUAY_Y + 0.015, ps.pz - 1.95, ps.pz * 0.1, 0.44, 0.38, 0.44, 17, [0.22, 0.36, 0.22], 1.0, 0.0);
      }
      // 4 Static Lacquered CC0 Gondolas moored at quiet Grand Canal palazzo water-gates (strictly clear of MOORED_GONDOLAS, bridges & Rii!)
      const extraCanalBoats = [
        { bz: -185.0, side:  1 },
        { bz:  -62.0, side:  1 },
        { bz:   52.0, side: -1 },
        { bz:  128.0, side: -1 }
      ];
      for (let bi = 0; bi < extraCanalBoats.length; bi++) {
        const eb = extraCanalBoats[bi];
        if (isInRioGrandCanalMouth(eb.side, eb.bz, 5.0)) continue;
        const cxB = canalCenterX(eb.bz), hwB = canalHalfWidth(eb.bz);
        const bx = cxB + eb.side * (hwB - 2.25);
        const bYaw = eb.side < 0 ? 0.05 : -0.05;
        mb.emitBakedProp('gondola_hull', bx, WATER_Y - 0.14, eb.bz, -bYaw, 0.96, 0.96, 0.96, 26, [0.08, 0.09, 0.11], 1.0, 0.0);
        mb._pushSharpBox(bx, WATER_Y + 0.18, eb.bz - 0.2, 0.70, 0.24, 0.62, bYaw, 10, 0.56, 0.88, 0.66, 0.13, 0.15, 0.0, 0.7, true);
        mb.pushTube([
          [bx, WATER_Y + 0.70, eb.bz + 4.10],
          [bx, WATER_Y + 1.22, eb.bz + 4.28],
          [bx, WATER_Y + 1.44, eb.bz + 4.10]
        ], [0.044, 0.068, 0.038], 6, 25, 0.82, 0.98, 0.90, 0.76, 0.40, 0.04, true);
        // Carved Istrian water-steps (rive) descending from quay edge beside moored gondola + iron mooring ring!
        const rEdgeX = cxB + eb.side * (hwB - 0.12);
        const rStepDir = -eb.side;
        for (let st = 0; st < 3; st++) {
          const sx = rEdgeX + rStepDir * (0.20 + st * 0.36);
          const syTop = QUAY_Y - 0.18 - st * 0.24;
          mb.pushBeveledBox(sx, WATER_Y - 0.55, eb.bz - 2.2, 0.38, syTop - (WATER_Y - 0.55), 1.85, 0, 29, 0.22, 0.64, 0.48, 0.50, 0.52, 0.0, 0.45, true, 0.02);
        }
        const mRingPts = [];
        for (let rs = 0; rs <= 8; rs++) {
          const ra = (rs / 8) * TWO_PI;
          mRingPts.push([rEdgeX + rStepDir * 0.06, QUAY_Y - 0.14 + Math.sin(ra) * 0.09, eb.bz + 1.4 + Math.cos(ra) * 0.09]);
        }
        mb.pushTube(mRingPts, mRingPts.map(() => 0.022), 4, 26, 0.48, 0.82, 0.16, 0.18, 0.22, 0.0, false);
        // Mooring line tying bow to nearest quay palo/edge
        mb.pushTube([
          [bx + eb.side * 0.24, WATER_Y + 0.34, eb.bz + 2.1],
          [cxB + eb.side * (hwB - 0.52), WATER_Y + 0.78, eb.bz + 1.4]
        ], [0.018, 0.018], 4, 6, 0.50, 0.78, 0.56, 0.44, 0.30, 0.0, false);
      }
    }

    // 4. ROUND 13: 20 Pairs of Spiral-Painted Venetian Paline Mooring Posts (red-gold & indigo-ivory) + 12 Quayside Cargo/Bollard Clusters!
    {
      const palineZs = [
        -248.0, -225.0, -185.0, -162.0, -144.0, -124.0, -105.0, -90.0, -62.0, -50.0,
        -22.0, -4.0, 26.0, 46.0, 62.0, 74.0, 86.0, 108.0, 130.0, 152.0
      ];
      for (let pi = 0; pi < palineZs.length; pi++) {
        const pz = palineZs[pi];
        const cx = canalCenterX(pz), hw = canalHalfWidth(pz);
        const isRedGold = (pi % 2 === 0);
        const colA = isRedGold ? [0.64, 0.14, 0.14] : [0.14, 0.22, 0.44];
        const colB = isRedGold ? [0.88, 0.70, 0.28] : [0.88, 0.84, 0.72];
        for (const side of [-1, 1]) {
          if (isInRioGrandCanalMouth(side, pz, 2.8)) continue;
          const px = cx + side * (hw - 0.55);
          const tiltX = side * 0.04;
          // 5 spiral-alternating painted timber bands from submerged mudline up to finial collar
          for (let seg = 0; seg < 5; seg++) {
            const y0 = WATER_Y - 0.85 + seg * 0.64;
            const y1 = y0 + 0.64;
            const t0 = seg / 5, t1 = (seg + 1) / 5;
            const cSeg = (seg % 2 === 0) ? colA : colB;
            mb.pushTube(
              [[px + tiltX * t0, y0, pz], [px + tiltX * t1, y1, pz]],
              [mix(0.14, 0.115, t0), mix(0.14, 0.115, t1)],
              8, 6, mix(0.35, 0.86, t0), mix(0.35, 0.86, t1),
              cSeg[0], cSeg[1], cSeg[2], 0.0, seg === 4
            );
          }
          // Brass finial cap (layer 11)
          const topX = px + tiltX, topY = WATER_Y - 0.85 + 3.20;
          mb.pushLathe(topX, topY, pz, [[0.125, 0.0, 0.74], [0.14, 0.05, 0.90], [0.08, 0.14, 0.95], [0.02, 0.22, 1.0]], 8, 11, 0.92, 0.74, 0.32, 0.08, true);
          // Forged iron mooring ring (layer 4) on canal-facing side
          const ringY = QUAY_Y + 0.36, ringX = px + tiltX * 0.65 - side * 0.13;
          const rPts = [];
          for (let rs = 0; rs <= 8; rs++) {
            const ra = (rs / 8) * TWO_PI;
            rPts.push([ringX - side * 0.02, ringY + Math.sin(ra) * 0.085, pz + Math.cos(ra) * 0.085]);
          }
          mb.pushTube(rPts, rPts.map(() => 0.018), 5, 4, 0.60, 0.85, 0.16, 0.18, 0.22, 0.0, false);
          // Coiled hemp rope loops (layer 6) wrapped tightly around post collar
          const ropePts = [];
          for (let hs = 0; hs <= 12; hs++) {
            const ht = hs / 12, ha = ht * TWO_PI * 2.0;
            ropePts.push([px + tiltX * 0.62 + Math.cos(ha) * 0.145, QUAY_Y + 0.48 + ht * 0.14, pz + Math.sin(ha) * 0.145]);
          }
          mb.pushTube(ropePts, ropePts.map(() => 0.022), 5, 6, 0.64, 0.88, 0.62, 0.50, 0.34, 0.0, true);
          colliders.push({ x: px, z: pz, r: 0.18 });
        }
      }

      // 4B. 12 Curated Grand Canal Quayside Bollard, Oak Barrel & Wine Crate Clusters (tucked cleanly along canal curb!)
      const quayPropSpecs = [
        [-212.0, -1], [-172.0,  1], [-134.0, -1], [-96.0,  1],
        [ -56.0, -1], [ -14.0,  1], [  34.0, -1], [ 54.0,  1],
        [  78.0, -1], [  98.0,  1], [ 126.0, -1], [144.0,  1]
      ];
      for (let qi = 0; qi < quayPropSpecs.length; qi++) {
        const [qz, side] = quayPropSpecs[qi];
        if (isInRioGrandCanalMouth(side, qz, 6.2)) continue;
        if (Math.abs(qz + 240) < 10 || Math.abs(qz + 80) < 10 || Math.abs(qz - 10) < 10 || Math.abs(qz - 170) < 10) continue;
        const cxQ = canalCenterX(qz), hwQ = canalHalfWidth(qz);
        const qx = cxQ + side * (hwQ + 1.08);
        let clear = true;
        for (let ci = 0; ci < colliders.length; ci++) {
          if (Math.hypot(qx - colliders[ci].x, qz - colliders[ci].z) < 2.2) { clear = false; break; }
        }
        if (!clear) continue;
        // Carved Istrian stone quay mooring bollard + forged iron ring
        mb.pushLathe(qx, QUAY_Y - 0.02, qz, [
          [0.24, 0.0, 0.36], [0.22, 0.14, 0.54], [0.16, 0.24, 0.64], [0.15, 0.62, 0.76], [0.19, 0.72, 0.84], [0.05, 0.78, 0.88]
        ], 8, 1, 0.54, 0.56, 0.58, 0.0, true);
        // Banded oak wine barrel beside bollard (along Z quay edge, leaving 4.8m quay walkway wide open!)
        const bz = qz + 0.68, bx = qx + side * 0.10;
        mb.pushBarrel(bx, QUAY_Y, bz, 0.84, null);
        // Wooden merchant crate opposite side of bollard
        mb.pushCrate(qx + side * 0.14, QUAY_Y, qz - 0.62, 0.64, 0.44, 0.62, (qi % 3 - 1) * 0.18);
        if (qi % 3 === 0) {
          mb.pushBarrel(qx + side * 0.22, QUAY_Y, qz + 1.38, 0.78, (qi % 2 === 0 ? 0.35 : -0.45));
        }
        colliders.push({ x: qx, z: qz, r: 0.78 });
      }
    }

    // 5. ROUND 8: 4 VENETIAN NARROW SIDE-CANALS (RII), DRY FONDAMENTE, 11 STEPPED PONTI,
    //    SPIRALED PALI DA CASADA, PORTA D'ACQUA WATER-GATES & MOORED WOODEN SANDOLO SKIFFS!
    buildVenetianRiiAndPonti(mb, lights, cones, colliders, wallColliders, perches);
  }

  function buildVenetianRiiAndPonti(mb, lights, cones, colliders, wallColliders, perches) {
    const yBot = WATER_Y - 2.35;
    const yWaterSub = WATER_Y + 0.06;
    const yMossTop = WATER_Y + 0.58;
    const yCurbTop = QUAY_Y + 0.025;

    // Helper: emit a weathered Venetian mooring pole (Palo da Casada) with mossy waterline & brass finial
    const emitPaloDaCasada = (px, pz, colorMode, tiltX, tiltZ) => {
      const colA = colorMode === 0 ? [0.50, 0.16, 0.17] : (colorMode === 1 ? [0.16, 0.24, 0.38] : [0.16, 0.30, 0.24]);
      const colB = colorMode === 0 ? [0.68, 0.58, 0.36] : [0.66, 0.64, 0.56];
      for (let seg = 0; seg < 5; seg++) {
        const y0 = WATER_Y - 0.70 + seg * 0.58;
        const y1 = y0 + 0.58;
        const t0 = seg / 5, t1 = (seg + 1) / 5;
        const col = seg === 0 ? [0.18, 0.26, 0.18] : ((seg % 2 === 0) ? colA : colB);
        mb.pushTube(
          [[px + tiltX * t0, y0, pz + tiltZ * t0], [px + tiltX * t1, y1, pz + tiltZ * t1]],
          [mix(0.115, 0.092, t0), mix(0.115, 0.092, t1)],
          7, 6, mix(0.28, 0.78, t0), mix(0.28, 0.78, t1),
          col[0], col[1], col[2], 0.0, seg === 4
        );
      }
      const topY = WATER_Y - 0.70 + 2.90;
      mb.pushLathe(px + tiltX, topY, pz + tiltZ, [[0.105, 0, 0.74], [0.118, 0.04, 0.90], [0.068, 0.12, 0.95], [0.015, 0.20, 1.0]], 7, 11, 0.92, 0.75, 0.34, 0.08, true);
    };

    // Helper: emit a moored Venetian wooden Sandolo skiff resting in a quiet Rio
    const emitMooredSandolo = (sx, sz, yaw, hasLantern) => {
      const sy = WATER_Y + 0.04;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const P = (lx, ly, lz) => [sx + lx * c - lz * s, sy + ly, sz + lx * s + lz * c];
      if (!mb.emitBakedProp('gondola_hull', sx, sy - 0.12, sz, -yaw, 0.86, 0.72, 0.62, 26, [0.16, 0.12, 0.10], 1.0, 0.0)) {
        const stations = [
          { z: -2.55, w: 0.07, keel: 0.30, gun: 0.52 },
          { z: -1.70, w: 0.44, keel: -0.02, gun: 0.38 },
          { z: -0.60, w: 0.66, keel: -0.10, gun: 0.34 },
          { z:  0.60, w: 0.66, keel: -0.10, gun: 0.34 },
          { z:  1.70, w: 0.44, keel: -0.02, gun: 0.38 },
          { z:  2.55, w: 0.07, keel: 0.32, gun: 0.56 }
        ];
        for (let i = 0; i < stations.length - 1; i++) {
          const a = stations[i], b = stations[i + 1];
          const aKR = P(a.w * 0.62, a.keel, a.z), bKR = P(b.w * 0.62, b.keel, b.z);
          const aGR = P(a.w, a.gun, a.z),         bGR = P(b.w, b.gun, b.z);
          mb.pushQuad(aKR[0], aKR[1], aKR[2], bKR[0], bKR[1], bKR[2], bGR[0], bGR[1], bGR[2], aGR[0], aGR[1], aGR[2], 6, 0.34, 0.34, 0.78, 0.78, 0.24, 0.16, 0.12, 0.0, 0.55);
          const aKL = P(-a.w * 0.62, a.keel, a.z), bKL = P(-b.w * 0.62, b.keel, b.z);
          const aGL = P(-a.w, a.gun, a.z),         bGL = P(-b.w, b.gun, b.z);
          mb.pushQuad(bKL[0], bKL[1], bKL[2], aKL[0], aKL[1], aKL[2], aGL[0], aGL[1], aGL[2], bGL[0], bGL[1], bGL[2], 6, 0.34, 0.34, 0.78, 0.78, 0.24, 0.16, 0.12, 0.0, 0.55);
          const aFL = P(-a.w * 0.75, 0.10, a.z), aFR = P(a.w * 0.75, 0.10, a.z);
          const bFR = P(b.w * 0.75, 0.10, b.z),  bFL = P(-b.w * 0.75, 0.10, b.z);
          mb.pushQuad(aFL[0], aFL[1], aFL[2], bFL[0], bFL[1], bFL[2], bFR[0], bFR[1], bFR[2], aFR[0], aFR[1], aFR[2], 6, 0.44, 0.44, 0.44, 0.44, 0.32, 0.22, 0.15, 0.0, 0.6);
        }
      }
      // Wooden rowing thwarts & crimson draped canvas tarp + wooden oar + brass prow ferro
      for (const tz of [-0.75, 0.55]) {
        const tp = P(0, 0.24, tz);
        mb._pushSharpBox(tp[0], tp[1], tp[2], 0.90, 0.055, 0.24, yaw, 6, 0.52, 0.80, 0.36, 0.24, 0.16, 0.0, 0.7, true);
      }
      const crP = P(0.04, 0.12, -0.10);
      mb._pushSharpBox(crP[0], crP[1], crP[2], 0.48, 0.28, 0.42, yaw + 0.15, 10, 0.46, 0.78, 0.56, 0.15, 0.18, 0.0, 0.8, true);
      mb.pushTube([P(-0.20, 0.32, -1.5), P(0.16, 0.32, 1.4)], [0.022, 0.020], 4, 6, 0.56, 0.82, 0.48, 0.34, 0.22, 0.0, true);
      if (hasLantern) {
        const lp = P(0.0, 0.48, 2.05);
        mb.pushWarmLanternHead(lp[0], lp[1] + 0.02, lp[2], 0.26, 0.10, 2.35, true, true);
      }
    };

    // Helper: emit a decorative gated Venetian Porta d'Acqua (mossy wet steps dipping to WATER_Y + wrought-iron gate + mooring ring)
    const emitPortaDAcqua = (wx, wz, nx, nz) => {
      const yaw = Math.atan2(nx, nz);
      const c = Math.cos(yaw), s = Math.sin(yaw);
      // Local frame where +lz points OUT into the canal water along (nx, nz), +lx along canal wall!
      const LP = (lx, ly, lz) => [wx + lx * c + lz * s, ly, wz - lx * s + lz * c];
      // 4 wet mossy Istrian stone water steps stepping down from QUAY_Y - 0.18 to WATER_Y - 0.12
      for (let st = 0; st < 4; st++) {
        const sp = LP(0.0, WATER_Y - 0.55, 0.16 + st * 0.26);
        const topY = QUAY_Y - 0.14 - st * 0.34;
        const tMoss = st / 3;
        mb._pushSharpBox(sp[0], sp[1], sp[2], 1.72, Math.max(0.18, topY - sp[1]), 0.28, -yaw, 1,
          0.24, 0.72, mix(0.66, 0.34, tMoss), mix(0.68, 0.46, tMoss), mix(0.70, 0.36, tMoss), 0.0, 0.45, true);
      }
      // Flanking carved Istrian stone cheek posts + ornate wrought-iron arched water-gate grille (prevents walking into water!)
      for (const side of [-1, 1]) {
        const pp = LP(side * 0.92, QUAY_Y, 0.06);
        mb._pushSharpBox(pp[0], pp[1], pp[2], 0.26, 1.06, 0.26, -yaw, 1, 0.48, 0.88, 0.76, 0.78, 0.82, 0.0, 0.45, true);
      }
      // Forged iron water-gate bars & arched top rail
      for (let bi = -2; bi <= 2; bi++) {
        const pB = LP(bi * 0.28, QUAY_Y + 0.06, 0.06);
        const pT = LP(bi * 0.28, QUAY_Y + 0.92 + (1.0 - Math.abs(bi) * 0.22) * 0.26, 0.06);
        mb.pushTube([pB, pT], [0.018, 0.016], 4, 4, 0.52, 0.82, 0.14, 0.16, 0.20, 0.0, false);
      }
      mb.pushTube([LP(-0.84, QUAY_Y + 0.88, 0.06), LP(0.0, QUAY_Y + 1.24, 0.06), LP(0.84, QUAY_Y + 0.88, 0.06)], [0.024, 0.024, 0.024], 4, 4, 0.58, 0.88, 0.14, 0.16, 0.20, 0.0, false);
      // Forged iron mooring ring set into lower quay wall
      const rCtr = LP(0.95, WATER_Y + 0.72, 0.14);
      const rPts = [];
      for (let k = 0; k <= 6; k++) {
        const a = (k / 6) * TWO_PI;
        rPts.push([rCtr[0] + Math.cos(a) * c * 0.08, rCtr[1] + Math.sin(a) * 0.08, rCtr[2] - Math.cos(a) * s * 0.08]);
      }
      mb.pushTube(rPts, rPts.map(() => 0.016), 4, 4, 0.55, 0.82, 0.16, 0.18, 0.22, 0.0, false);
    };

    // Helper: emit canal-side Istrian stone curb + wrought-iron guardrail + solid wallCollider over [a0..a1],
    // automatically cutting clean open gaps at every Ponte crossing this Rio!
    const emitGuardedCanalBank = (r, side, segStart, segEnd) => {
      const cuts = [];
      for (let bi = 0; bi < RIO_BRIDGES.length; bi++) {
        const br = RIO_BRIDGES[bi];
        if (br.rioId !== r.id) continue;
        const cPos = r.dir === 'ew' ? br.cx : br.cz;
        cuts.push([cPos - br.halfWidth + 0.10, cPos + br.halfWidth - 0.10]);
      }
      cuts.sort((a, b) => a[0] - b[0]);
      const spans = [];
      let cur = segStart;
      for (let ci = 0; ci < cuts.length; ci++) {
        const c0 = cuts[ci][0], c1 = cuts[ci][1];
        if (c0 > cur + 0.35) spans.push([cur, Math.min(c0, segEnd)]);
        if (c1 > cur) cur = c1;
      }
      if (segEnd > cur + 0.35) spans.push([cur, segEnd]);

      const railOffset = r.halfW + 0.16;
      for (let si = 0; si < spans.length; si++) {
        const a0 = spans[si][0], a1 = spans[si][1];
        const len = a1 - a0;
        if (len < 0.4) continue;
        const mid = 0.5 * (a0 + a1);
        const railCoord = r.coord + side * railOffset;
        if (r.dir === 'ew') {
          // Low weathered dark wet Istrian stone canal curb (0.18m high x 0.24m wide — zero bright white edge!)
          mb._pushSharpBox(mid, QUAY_Y, railCoord, len, 0.18, 0.24, 0, 1, 0.36, 0.64, 0.38, 0.40, 0.42, 0.0, 0.45, true);
          // Wrought-iron top & mid horizontal safety rails (y = QUAY_Y + 0.88 & +0.52)
          mb.pushTube([[a0 + 0.06, QUAY_Y + 0.88, railCoord], [a1 - 0.06, QUAY_Y + 0.88, railCoord]], [0.028, 0.028], 4, 4, 0.55, 0.86, 0.15, 0.17, 0.22, 0.0, true);
          mb.pushTube([[a0 + 0.06, QUAY_Y + 0.52, railCoord], [a1 - 0.06, QUAY_Y + 0.52, railCoord]], [0.018, 0.018], 4, 4, 0.50, 0.80, 0.15, 0.17, 0.22, 0.0, false);
          const nPosts = Math.max(2, Math.round(len / 2.6) + 1);
          for (let pi = 0; pi < nPosts; pi++) {
            const px = mix(a0 + 0.12, a1 - 0.12, nPosts === 1 ? 0.5 : pi / (nPosts - 1));
            mb.pushTube([[px, QUAY_Y + 0.16, railCoord], [px, QUAY_Y + 0.94, railCoord]], [0.032, 0.024], 4, 4, 0.48, 0.86, 0.15, 0.17, 0.22, 0.0, true);
          }
          wallColliders.push({ ax: a0, az: railCoord, bx: a1, bz: railCoord, thick: 0.34, y0: QUAY_Y - 0.2, y1: QUAY_Y + 1.8 });
        } else {
          mb._pushSharpBox(railCoord, QUAY_Y, mid, 0.24, 0.18, len, 0, 1, 0.36, 0.64, 0.38, 0.40, 0.42, 0.0, 0.45, true);
          mb.pushTube([[railCoord, QUAY_Y + 0.88, a0 + 0.06], [railCoord, QUAY_Y + 0.88, a1 - 0.06]], [0.028, 0.028], 4, 4, 0.55, 0.86, 0.15, 0.17, 0.22, 0.0, true);
          mb.pushTube([[railCoord, QUAY_Y + 0.52, a0 + 0.06], [railCoord, QUAY_Y + 0.52, a1 - 0.06]], [0.018, 0.018], 4, 4, 0.50, 0.80, 0.15, 0.17, 0.22, 0.0, false);
          const nPosts = Math.max(2, Math.round(len / 2.6) + 1);
          for (let pi = 0; pi < nPosts; pi++) {
            const pz = mix(a0 + 0.12, a1 - 0.12, nPosts === 1 ? 0.5 : pi / (nPosts - 1));
            mb.pushTube([[railCoord, QUAY_Y + 0.16, pz], [railCoord, QUAY_Y + 0.94, pz]], [0.032, 0.024], 4, 4, 0.48, 0.86, 0.15, 0.17, 0.22, 0.0, true);
          }
          wallColliders.push({ ax: railCoord, az: a0, bx: railCoord, bz: a1, thick: 0.34, y0: QUAY_Y - 0.2, y1: QUAY_Y + 1.8 });
        }
      }
    };

    // A. BUILD CANAL MASONRY WALLS, MOSSY WATERLINE PLINTHS, DRY FONDAMENTE & WATER-CITY PROPS FOR ALL 4 RII
    for (let ri = 0; ri < VENETIAN_RII.length; ri++) {
      const r = VENETIAN_RII[ri];
      const hw = r.halfW, fw = r.fondW;

      if (r.dir === 'ew') {
        const wallStart = r.mouthSide === 'min' ? (r.min + 0.65) : r.min;
        const wallEnd   = r.mouthSide === 'min' ? r.max : (r.max - 0.65);
        const fondStart = r.mouthSide === 'min' ? r.quayJoin : r.min;
        const fondEnd   = r.mouthSide === 'min' ? r.max : r.quayJoin;
        const headX     = r.mouthSide === 'min' ? r.max : r.min;
        const headDir   = r.mouthSide === 'min' ? 1 : -1;
        const gcBackAt  = (zVal) => canalCenterX(zVal) + r.gcSide * (canalHalfWidth(zVal) + QUAY_WIDTH + 0.08);

        for (const side of [-1, 1]) {
          const zW = r.coord + side * hw;
          const zC = r.coord + side * (hw + 0.55);
          const zB = r.coord + side * (hw + fw);
          // Match exact curved outer boundary of Grand Canal Quay so 0 coplanar overlap occurs!
          const fSW = (r.mouthSide === 'min' && r.gcSide > 0) ? Math.max(fondStart, gcBackAt(zW) + 0.02) : fondStart;
          const fSC = (r.mouthSide === 'min' && r.gcSide > 0) ? Math.max(fondStart, gcBackAt(zC) + 0.02) : fondStart;
          const fSB = (r.mouthSide === 'min' && r.gcSide > 0) ? Math.max(fondStart, gcBackAt(zB) + 0.02) : fondStart;
          const fEW = (r.mouthSide === 'max' && r.gcSide < 0) ? Math.min(fondEnd, gcBackAt(zW) - 0.02) : fondEnd;
          const fEC = (r.mouthSide === 'max' && r.gcSide < 0) ? Math.min(fondEnd, gcBackAt(zC) - 0.02) : fondEnd;
          const fEB = (r.mouthSide === 'max' && r.gcSide < 0) ? Math.min(fondEnd, gcBackAt(zB) - 0.02) : fondEnd;
          const guardS = Math.max(fSW, fSC, fSB);
          const guardE = Math.min(fEW, fEC, fEB);
          // 1) Full canal wall (3-tier tidal algae/moss waterline + dark wet Istrian coping — zero bright white edge!)
          if (side < 0) {
            // North wall faces +Z (into water)
            mb.pushQuad(wallStart, yBot, zW, wallEnd, yBot, zW, wallEnd, yWaterSub, zW, wallStart, yWaterSub, zW, 1, 0.14, 0.14, 0.24, 0.24, 0.12, 0.19, 0.14, 0.0, 0.45);
            mb.pushQuad(wallStart, yWaterSub, zW, wallEnd, yWaterSub, zW, wallEnd, yMossTop, zW, wallStart, yMossTop, zW, 17, 0.24, 0.24, 0.44, 0.44, 0.16, 0.29, 0.18, 0.0, 0.45);
            mb.pushQuad(wallStart, yMossTop, zW, wallEnd, yMossTop, zW, wallEnd, yCurbTop, zW, wallStart, yCurbTop, zW, 29, 0.38, 0.38, 0.62, 0.62, 0.46, 0.48, 0.50, 0.0, 0.45);
            // Dry Fondamenta deck (+Y) with dark wet Istrian coping + rain-darkened masegni cobbles
            mb.pushQuad(fSC, yCurbTop, zC, fSW, yCurbTop, zW, fEW, yCurbTop, zW, fEC, yCurbTop, zC, 29, 0.60, 0.60, 0.46, 0.46, 0.42, 0.44, 0.46, 0.0, 0.45);
            mb.pushQuad(fSB, QUAY_Y, zB, fSC, QUAY_Y, zC, fEC, QUAY_Y, zC, fEB, QUAY_Y, zB, 0, 0.72, 0.72, 0.66, 0.66, 0.74, 0.76, 0.78, 0.0, 0.625);
            // Outer beveled skirt from Fondamenta down to city ground 0.0
            mb.pushQuad(fEB, QUAY_Y, zB, fSB, QUAY_Y, zB, fSB, -0.05, zB - 0.30, fEB, -0.05, zB - 0.30, 1, 0.56, 0.56, 0.32, 0.32, 0.42, 0.44, 0.46, 0.0, 0.45);
          } else {
            // South wall faces -Z (into water)
            mb.pushQuad(wallEnd, yBot, zW, wallStart, yBot, zW, wallStart, yWaterSub, zW, wallEnd, yWaterSub, zW, 1, 0.14, 0.14, 0.24, 0.24, 0.12, 0.19, 0.14, 0.0, 0.45);
            mb.pushQuad(wallEnd, yWaterSub, zW, wallStart, yWaterSub, zW, wallStart, yMossTop, zW, wallEnd, yMossTop, zW, 17, 0.24, 0.24, 0.44, 0.44, 0.16, 0.29, 0.18, 0.0, 0.45);
            mb.pushQuad(wallEnd, yMossTop, zW, wallStart, yMossTop, zW, wallStart, yCurbTop, zW, wallEnd, yCurbTop, zW, 29, 0.38, 0.38, 0.62, 0.62, 0.46, 0.48, 0.50, 0.0, 0.45);
            mb.pushQuad(fSW, yCurbTop, zW, fSC, yCurbTop, zC, fEC, yCurbTop, zC, fEW, yCurbTop, zW, 29, 0.46, 0.46, 0.60, 0.60, 0.42, 0.44, 0.46, 0.0, 0.45);
            mb.pushQuad(fSC, QUAY_Y, zC, fSB, QUAY_Y, zB, fEB, QUAY_Y, zB, fEC, QUAY_Y, zC, 0, 0.66, 0.66, 0.72, 0.72, 0.74, 0.76, 0.78, 0.0, 0.625);
            mb.pushQuad(fSB, QUAY_Y, zB, fEB, QUAY_Y, zB, fEB, -0.05, zB + 0.30, fSB, -0.05, zB + 0.30, 1, 0.56, 0.56, 0.32, 0.32, 0.42, 0.44, 0.46, 0.0, 0.45);
          }
          // Canal-side stone curb + iron guardrail + solid wallCollider (open at every Ponte!)
          emitGuardedCanalBank(r, side, guardS, guardE);
        }

        // 2) Closed Stone Headwall + Dry Headwall Fondamenta Apron + Guardrail & wallCollider
        const zN = r.coord - hw, zS = r.coord + hw;
        const zOutN = r.coord - (hw + fw), zOutS = r.coord + (hw + fw);
        if (headDir > 0) {
          // Headwall at x = r.max faces -X (into water)
          mb.pushQuad(headX, yBot, zN, headX, yBot, zS, headX, yWaterSub, zS, headX, yWaterSub, zN, 1, 0.14, 0.14, 0.24, 0.24, 0.12, 0.19, 0.14, 0.0, 0.45);
          mb.pushQuad(headX, yWaterSub, zN, headX, yWaterSub, zS, headX, yMossTop, zS, headX, yMossTop, zN, 17, 0.24, 0.24, 0.44, 0.44, 0.16, 0.29, 0.18, 0.0, 0.45);
          mb.pushQuad(headX, yMossTop, zN, headX, yMossTop, zS, headX, yCurbTop, zS, headX, yCurbTop, zN, 1, 0.38, 0.38, 0.62, 0.62, 0.40, 0.42, 0.44, 0.0, 0.45);
          mb.pushQuad(headX, QUAY_Y, zOutN, headX, QUAY_Y, zOutS, headX + fw, QUAY_Y, zOutS, headX + fw, QUAY_Y, zOutN, 0, 0.70, 0.70, 0.70, 0.70, 0.74, 0.76, 0.78, 0.0, 0.625);
          mb.pushQuad(headX + fw, QUAY_Y, zOutS, headX + fw, QUAY_Y, zOutN, headX + fw + 0.30, -0.05, zOutN, headX + fw + 0.30, -0.05, zOutS, 1, 0.56, 0.56, 0.32, 0.32, 0.42, 0.44, 0.46, 0.0, 0.45);
        } else {
          // Headwall at x = r.min faces +X (into water)
          mb.pushQuad(headX, yBot, zS, headX, yBot, zN, headX, yWaterSub, zN, headX, yWaterSub, zS, 1, 0.14, 0.14, 0.24, 0.24, 0.12, 0.19, 0.14, 0.0, 0.45);
          mb.pushQuad(headX, yWaterSub, zS, headX, yWaterSub, zN, headX, yMossTop, zN, headX, yMossTop, zS, 17, 0.24, 0.24, 0.44, 0.44, 0.16, 0.29, 0.18, 0.0, 0.45);
          mb.pushQuad(headX, yMossTop, zS, headX, yMossTop, zN, headX, yCurbTop, zN, headX, yCurbTop, zS, 1, 0.38, 0.38, 0.62, 0.62, 0.40, 0.42, 0.44, 0.0, 0.45);
          mb.pushQuad(headX - fw, QUAY_Y, zOutN, headX - fw, QUAY_Y, zOutS, headX, QUAY_Y, zOutS, headX, QUAY_Y, zOutN, 0, 0.70, 0.70, 0.70, 0.70, 0.74, 0.76, 0.78, 0.0, 0.625);
          mb.pushQuad(headX - fw, QUAY_Y, zOutN, headX - fw, QUAY_Y, zOutS, headX - fw - 0.30, -0.05, zOutS, headX - fw - 0.30, -0.05, zOutN, 1, 0.56, 0.56, 0.32, 0.32, 0.42, 0.44, 0.46, 0.0, 0.45);
        }
        const hRailX = headX + headDir * 0.18;
        mb._pushSharpBox(hRailX, QUAY_Y, r.coord, 0.28, 0.92, hw * 2.0 + 0.36, 0, 1, 0.36, 0.64, 0.42, 0.44, 0.46, 0.0, 0.45, true);
        wallColliders.push({ ax: hRailX, az: zN - 0.18, bx: hRailX, bz: zS + 0.18, thick: 0.36, y0: QUAY_Y - 0.2, y1: QUAY_Y + 1.8 });

        // 3) Spiraled Candy-Cane Pali da Casada mooring poles & Porta d'Acqua water-gates inside this EW Rio!
        const innerLen = Math.abs(fondEnd - fondStart);
        const nPoles = Math.max(3, Math.floor(innerLen / 11.5));
        for (let pi = 0; pi < nPoles; pi++) {
          const px = mix(fondStart + 3.2, fondEnd - 3.2, nPoles === 1 ? 0.5 : pi / (nPoles - 1));
          let nearBr = false;
          for (let bi = 0; bi < RIO_BRIDGES.length; bi++) {
            if (RIO_BRIDGES[bi].rioId === r.id && Math.abs(px - RIO_BRIDGES[bi].cx) < RIO_BRIDGES[bi].halfWidth + 2.2) nearBr = true;
          }
          if (nearBr) continue;
          const pSide = (pi % 2 === 0) ? -1 : 1;
          emitPaloDaCasada(px, r.coord + pSide * (hw - 0.42), (pi + ri) % 3, 0.03 * pSide, -0.06 * pSide);
          if (pi % 2 === 0) {
            emitPortaDAcqua(px + 2.6, r.coord - pSide * hw, 0, pSide);
          }
        }
      } else {
        // NS Rio (Rio dell'Osmarin at x = +125.4 flowing South from z = -38.0 into Southern Venetian Lagoon!)
        const zStart = r.min;
        const zFondEnd = r.fondMax !== undefined ? r.fondMax : 158.0;
        for (const side of [-1, 1]) {
          const xW = r.coord + side * hw;
          const xC = r.coord + side * (hw + 0.55);
          const xB = r.coord + side * (hw + fw);
          if (side < 0) {
            // West wall faces +X (into water) — 3-tier tidal algae band + dark wet Istrian coping!
            mb.pushQuad(xW, yBot, zFondEnd, xW, yBot, zStart, xW, yWaterSub, zStart, xW, yWaterSub, zFondEnd, 1, 0.14, 0.14, 0.24, 0.24, 0.12, 0.19, 0.14, 0.0, 0.45);
            mb.pushQuad(xW, yWaterSub, zFondEnd, xW, yWaterSub, zStart, xW, yMossTop, zStart, xW, yMossTop, zFondEnd, 17, 0.24, 0.24, 0.44, 0.44, 0.16, 0.29, 0.18, 0.0, 0.45);
            mb.pushQuad(xW, yMossTop, zFondEnd, xW, yMossTop, zStart, xW, yCurbTop, zStart, xW, yCurbTop, zFondEnd, 1, 0.38, 0.38, 0.62, 0.62, 0.40, 0.42, 0.44, 0.0, 0.45);
            mb.pushQuad(xC, yCurbTop, zStart, xC, yCurbTop, zFondEnd, xW, yCurbTop, zFondEnd, xW, yCurbTop, zStart, 1, 0.60, 0.60, 0.46, 0.46, 0.36, 0.38, 0.40, 0.0, 0.45);
            mb.pushQuad(xB, QUAY_Y, zStart, xB, QUAY_Y, zFondEnd, xC, QUAY_Y, zFondEnd, xC, QUAY_Y, zStart, 0, 0.72, 0.72, 0.66, 0.66, 0.74, 0.76, 0.78, 0.0, 0.625);
            mb.pushQuad(xB, QUAY_Y, zStart, xB, QUAY_Y, zFondEnd, xB - 0.30, -0.05, zFondEnd, xB - 0.30, -0.05, zStart, 1, 0.56, 0.56, 0.32, 0.32, 0.42, 0.44, 0.46, 0.0, 0.45);
          } else {
            // East wall faces -X (into water)
            mb.pushQuad(xW, yBot, zStart, xW, yBot, zFondEnd, xW, yWaterSub, zFondEnd, xW, yWaterSub, zStart, 1, 0.14, 0.14, 0.24, 0.24, 0.12, 0.19, 0.14, 0.0, 0.45);
            mb.pushQuad(xW, yWaterSub, zStart, xW, yWaterSub, zFondEnd, xW, yMossTop, zFondEnd, xW, yMossTop, zStart, 17, 0.24, 0.24, 0.44, 0.44, 0.16, 0.29, 0.18, 0.0, 0.45);
            mb.pushQuad(xW, yMossTop, zStart, xW, yMossTop, zFondEnd, xW, yCurbTop, zFondEnd, xW, yCurbTop, zStart, 1, 0.38, 0.38, 0.62, 0.62, 0.40, 0.42, 0.44, 0.0, 0.45);
            mb.pushQuad(xW, yCurbTop, zStart, xW, yCurbTop, zFondEnd, xC, yCurbTop, zFondEnd, xC, yCurbTop, zStart, 1, 0.46, 0.46, 0.60, 0.60, 0.36, 0.38, 0.40, 0.0, 0.45);
            mb.pushQuad(xC, QUAY_Y, zStart, xC, QUAY_Y, zFondEnd, xB, QUAY_Y, zFondEnd, xB, QUAY_Y, zStart, 0, 0.66, 0.66, 0.72, 0.72, 0.74, 0.76, 0.78, 0.0, 0.625);
            mb.pushQuad(xB, QUAY_Y, zFondEnd, xB, QUAY_Y, zStart, xB + 0.30, -0.05, zStart, xB + 0.30, -0.05, zFondEnd, 1, 0.56, 0.56, 0.32, 0.32, 0.42, 0.44, 0.46, 0.0, 0.45);
          }
          // South Lagoon Molo pier-head end cap + glowing harbor lantern beacon!
          const moloX = r.coord + side * (hw + fw * 0.5);
          mb._pushSharpBox(moloX, yBot, zFondEnd + 0.15, fw + 0.16, QUAY_Y + 0.04 - yBot, 0.36, 0, 1, 0.22, 0.58, 0.42, 0.44, 0.46, 0.0, 0.45, true);
          mb._pushSharpBox(moloX, QUAY_Y, zFondEnd - 0.18, 0.68, 1.15, 0.68, 0, 1, 0.38, 0.68, 0.46, 0.48, 0.50, 0.0, 0.45, true);
          mb.pushWarmLanternHead(moloX, QUAY_Y + 1.18, zFondEnd - 0.18, 0.38, 0.15, 2.45, true, true);
          colliders.push({ x: moloX, z: zFondEnd - 0.18, r: 0.48 });

          emitGuardedCanalBank(r, side, zStart, zFondEnd - 0.45);
        }
        // Closed North Headwall at z = -38.0 + Dry North Headwall Apron + Stone Balustrade
        const xW = r.coord - hw, xE = r.coord + hw;
        const xOutW = r.coord - (hw + fw), xOutE = r.coord + (hw + fw);
        mb.pushQuad(xW, yBot, zStart, xE, yBot, zStart, xE, yWaterSub, zStart, xW, yWaterSub, zStart, 1, 0.14, 0.14, 0.24, 0.24, 0.12, 0.19, 0.14, 0.0, 0.45);
        mb.pushQuad(xW, yWaterSub, zStart, xE, yWaterSub, zStart, xE, yMossTop, zStart, xW, yMossTop, zStart, 17, 0.24, 0.24, 0.44, 0.44, 0.16, 0.29, 0.18, 0.0, 0.45);
        mb.pushQuad(xW, yMossTop, zStart, xE, yMossTop, zStart, xE, yCurbTop, zStart, xW, yCurbTop, zStart, 1, 0.38, 0.38, 0.62, 0.62, 0.40, 0.42, 0.44, 0.0, 0.45);
        mb.pushQuad(xOutW, QUAY_Y, zStart - fw, xOutW, QUAY_Y, zStart, xOutE, QUAY_Y, zStart, xOutE, QUAY_Y, zStart - fw, 0, 0.70, 0.70, 0.70, 0.70, 0.74, 0.76, 0.78, 0.0, 0.625);
        mb.pushQuad(xOutE, QUAY_Y, zStart - fw, xOutW, QUAY_Y, zStart - fw, xOutW, -0.05, zStart - fw - 0.30, xOutE, -0.05, zStart - fw - 0.30, 1, 0.56, 0.56, 0.32, 0.32, 0.42, 0.44, 0.46, 0.0, 0.45);
        mb._pushSharpBox(r.coord, QUAY_Y, zStart - 0.18, hw * 2.0 + 0.36, 0.92, 0.28, 0, 1, 0.36, 0.64, 0.42, 0.44, 0.46, 0.0, 0.45, true);
        wallColliders.push({ ax: xW - 0.18, az: zStart - 0.18, bx: xE + 0.18, bz: zStart - 0.18, thick: 0.36, y0: QUAY_Y - 0.2, y1: QUAY_Y + 1.8 });

        // Spiraled Pali da Casada & Porta d'Acqua along Rio dell'Osmarin!
        for (let pi = 0; pi < 12; pi++) {
          const pz = mix(zStart + 5.0, zFondEnd - 6.0, pi / 11);
          let nearBr = false;
          for (let bi = 0; bi < RIO_BRIDGES.length; bi++) {
            if (RIO_BRIDGES[bi].rioId === r.id && Math.abs(pz - RIO_BRIDGES[bi].cz) < RIO_BRIDGES[bi].halfWidth + 2.5) nearBr = true;
          }
          if (nearBr) continue;
          const pSide = (pi % 2 === 0) ? -1 : 1;
          emitPaloDaCasada(r.coord + pSide * (hw - 0.42), pz, pi % 3, -0.06 * pSide, 0.02);
          if (pi % 3 === 1 && pz < 80) {
            emitPortaDAcqua(r.coord - pSide * hw, pz + 3.0, pSide, 0);
          }
        }
      }
    }

    // B. 6 MOORED VENETIAN WOODEN SANDOLO SKIFFS INSIDE THE 4 RII (clear of all 11 Ponti!)
    emitMooredSandolo(-92.0, -43.2, Math.PI * 0.5 + 0.05, true);    // Rio di Palazzo (Hero venice_rio view!)
    emitMooredSandolo(-98.5, -156.2, -Math.PI * 0.5 - 0.04, true); // Rio di Santa Sofia
    emitMooredSandolo(-158.0, -156.3, Math.PI * 0.5 - 0.06, true); // Rio dei Mendicanti East
    emitMooredSandolo(-196.0, -153.8, -Math.PI * 0.5 + 0.04, false);// Rio dei Mendicanti West
    emitMooredSandolo(124.2, 2.0, 0.06, true);                     // Rio dell'Osmarin North-Mid
    emitMooredSandolo(126.6, 36.0, Math.PI - 0.05, true);          // Rio dell'Osmarin South-Mid

    // C. BUILD ALL 11 STEPPED ARCHED ISTRIAN-STONE FOOTBRIDGES (PONTI)
    for (let bi = 0; bi < RIO_BRIDGES.length; bi++) {
      const br = RIO_BRIDGES[bi];
      const rio = VENETIAN_RII.find(x => x.id === br.rioId);
      const rioHW = rio ? rio.halfW : 2.8;
      const hs = br.halfSpan, hw = br.halfWidth, apex = br.apex;
      const deckY = (along) => QUAY_Y + apex * Math.pow(Math.max(0.0, Math.cos(clamp(along / hs, -1, 1) * Math.PI * 0.5)), 1.35);
      const archRad = Math.min(hs - 0.85, rioHW - 0.06);
      const springY = WATER_Y + 0.14;
      const archRise = archRad * 0.66;
      const isNS = (br.dir === 'ns');

      // 1) Open semicircular Istrian-stone vault soffit + spandrel cheeks + molded stone archivolt rings
      const archSegs = 8;
      const ringA = [], ringB = [], ringRads = [];
      for (let s = 0; s < archSegs; s++) {
        const a0 = Math.PI * (1.0 - s / archSegs), a1 = Math.PI * (1.0 - (s + 1) / archSegs);
        const l0 = Math.cos(a0) * archRad, y0 = springY + Math.sin(a0) * archRise;
        const l1 = Math.cos(a1) * archRad, y1 = springY + Math.sin(a1) * archRise;
        const t0 = deckY(l0) + 0.02, t1 = deckY(l1) + 0.02;
        if (isNS) {
          if (s === 0) { ringA.push([br.cx - hw - 0.05, y0 + 0.04, br.cz + l0]); ringB.push([br.cx + hw + 0.05, y0 + 0.04, br.cz + l0]); ringRads.push(0.11); }
          ringA.push([br.cx - hw - 0.05, y1 + 0.04, br.cz + l1]); ringB.push([br.cx + hw + 0.05, y1 + 0.04, br.cz + l1]); ringRads.push(0.11);
          // Downward-facing vault soffit (-Y inward!)
          mb.pushQuad(br.cx - hw, y0, br.cz + l0, br.cx + hw, y0, br.cz + l0, br.cx + hw, y1, br.cz + l1, br.cx - hw, y1, br.cz + l1, 1, 0.22, 0.22, 0.28, 0.28, 0.42, 0.45, 0.46, 0.0, 0.45);
          // East spandrel (+X) & West spandrel (-X) — weathered damp Istrian masonry
          mb.pushQuad(br.cx + hw, y1, br.cz + l1, br.cx + hw, y0, br.cz + l0, br.cx + hw, t0, br.cz + l0, br.cx + hw, t1, br.cz + l1, 1, 0.34, 0.34, 0.66, 0.66, 0.52, 0.52, 0.50, 0.0, 0.45);
          mb.pushQuad(br.cx - hw, y0, br.cz + l0, br.cx - hw, y1, br.cz + l1, br.cx - hw, t1, br.cz + l1, br.cx - hw, t0, br.cz + l0, 1, 0.34, 0.34, 0.66, 0.66, 0.52, 0.52, 0.50, 0.0, 0.45);
        } else {
          if (s === 0) { ringA.push([br.cx + l0, y0 + 0.04, br.cz - hw - 0.05]); ringB.push([br.cx + l0, y0 + 0.04, br.cz + hw + 0.05]); ringRads.push(0.11); }
          ringA.push([br.cx + l1, y1 + 0.04, br.cz - hw - 0.05]); ringB.push([br.cx + l1, y1 + 0.04, br.cz + hw + 0.05]); ringRads.push(0.11);
          // Downward-facing vault soffit (-Y inward!)
          mb.pushQuad(br.cx + l0, y0, br.cz + hw, br.cx + l0, y0, br.cz - hw, br.cx + l1, y1, br.cz - hw, br.cx + l1, y1, br.cz + hw, 1, 0.22, 0.22, 0.28, 0.28, 0.42, 0.45, 0.46, 0.0, 0.45);
          // South spandrel (+Z) & North spandrel (-Z)
          mb.pushQuad(br.cx + l0, y0, br.cz + hw, br.cx + l1, y1, br.cz + hw, br.cx + l1, t1, br.cz + hw, br.cx + l0, t0, br.cz + hw, 1, 0.34, 0.34, 0.66, 0.66, 0.52, 0.52, 0.50, 0.0, 0.45);
          mb.pushQuad(br.cx + l1, y1, br.cz - hw, br.cx + l0, y0, br.cz - hw, br.cx + l0, t0, br.cz - hw, br.cx + l1, t1, br.cz - hw, 1, 0.34, 0.34, 0.66, 0.66, 0.52, 0.52, 0.50, 0.0, 0.45);
        }
      }
      mb.pushTube(ringA, ringRads, 5, 1, 0.48, 0.68, 0.58, 0.57, 0.54, 0.0, false);
      mb.pushTube(ringB, ringRads, 5, 1, 0.48, 0.68, 0.58, 0.57, 0.54, 0.0, false);
      // Carved weathered Istrian keystone at crown of both arch faces
      const crownY = springY + archRise;
      for (const sgn of [-1, 1]) {
        if (isNS) mb._pushSharpBox(br.cx + sgn * (hw + 0.09), crownY - 0.14, br.cz, 0.18, 0.42, 0.30, 0, 1, 0.48, 0.74, 0.62, 0.61, 0.58, 0.0, 0.45, true);
        else mb._pushSharpBox(br.cx, crownY - 0.14, br.cz + sgn * (hw + 0.09), 0.30, 0.42, 0.18, 0, 1, 0.48, 0.74, 0.62, 0.61, 0.58, 0.0, 0.45, true);
      }

      // 2) Solid masonry abutment flank cheeks between arch springers (±archRad) and bridge ends (±hs)
      for (const endSgn of [-1, 1]) {
        const aIn = endSgn * archRad, aOut = endSgn * hs;
        const yInTop = deckY(aIn) + 0.02, yOutTop = QUAY_Y + 0.02;
        const aLo = Math.min(aIn, aOut), aHi = Math.max(aIn, aOut);
        const yLoTop = aIn < aOut ? yInTop : yOutTop;
        const yHiTop = aIn < aOut ? yOutTop : yInTop;
        if (isNS) {
          mb.pushQuad(br.cx + hw, QUAY_Y - 0.06, br.cz + aHi, br.cx + hw, QUAY_Y - 0.06, br.cz + aLo, br.cx + hw, yLoTop, br.cz + aLo, br.cx + hw, yHiTop, br.cz + aHi, 1, 0.38, 0.38, 0.68, 0.68, 0.50, 0.50, 0.48, 0.0, 0.45);
          mb.pushQuad(br.cx - hw, QUAY_Y - 0.06, br.cz + aLo, br.cx - hw, QUAY_Y - 0.06, br.cz + aHi, br.cx - hw, yHiTop, br.cz + aHi, br.cx - hw, yLoTop, br.cz + aLo, 1, 0.38, 0.38, 0.68, 0.68, 0.50, 0.50, 0.48, 0.0, 0.45);
        } else {
          mb.pushQuad(br.cx + aLo, QUAY_Y - 0.06, br.cz + hw, br.cx + aHi, QUAY_Y - 0.06, br.cz + hw, br.cx + aHi, yHiTop, br.cz + hw, br.cx + aLo, yLoTop, br.cz + hw, 1, 0.38, 0.38, 0.68, 0.68, 0.50, 0.50, 0.48, 0.0, 0.45);
          mb.pushQuad(br.cx + aHi, QUAY_Y - 0.06, br.cz - hw, br.cx + aLo, QUAY_Y - 0.06, br.cz - hw, br.cx + aLo, yLoTop, br.cz - hw, br.cx + aHi, yHiTop, br.cz - hw, 1, 0.38, 0.38, 0.68, 0.68, 0.50, 0.50, 0.48, 0.0, 0.45);
        }
      }

      // 3) Stepped Istrian-Stone Bridge Deck + Carved Parapet Walls + Coping Rails + Crest Lanterns
      const deckSegs = 12;
      const paraPtsA = [], paraPtsB = [], paraRads = [];
      for (let s = 0; s <= deckSegs; s++) {
        const l0 = mix(-hs, hs, s / deckSegs);
        const y0 = deckY(l0);
        const pOff = hw - 0.18;
        if (isNS) {
          paraPtsA.push([br.cx - pOff, y0 + 0.96, br.cz + l0]);
          paraPtsB.push([br.cx + pOff, y0 + 0.96, br.cz + l0]);
        } else {
          paraPtsA.push([br.cx + l0, y0 + 0.96, br.cz - pOff]);
          paraPtsB.push([br.cx + l0, y0 + 0.96, br.cz + pOff]);
        }
        paraRads.push(0.14);

        if (s < deckSegs) {
          const l1 = mix(-hs, hs, (s + 1) / deckSegs);
          const y1 = deckY(l1);
          const lm = 0.5 * (l0 + l1), ym = 0.5 * (y0 + y1);
          const segLen = l1 - l0;
          if (isNS) {
            // Walkable arched deck surface (+Y) matching getBridgeDeckHeight 100%!
            mb.pushQuad(br.cx - hw, y0, br.cz + l0, br.cx - hw, y1, br.cz + l1, br.cx + hw, y1, br.cz + l1, br.cx + hw, y0, br.cz + l0, 0, 0.72, 0.72, 0.72, 0.72, 0.74, 0.76, 0.78, 0.0, 0.625);
            // Weathered wet Istrian-stone Venetian stair nosing strip on every step!
            if (s > 0 && s < deckSegs - 1) {
              mb._pushSharpBox(br.cx, ym - 0.02, br.cz + lm, (hw - 0.34) * 2.0, 0.045, 0.16, 0, 1, 0.54, 0.74, 0.62, 0.61, 0.58, 0.0, 0.45, true);
            }
            // Side solid weathered Istrian-stone parapet wall segments (left & right)
            for (const sgn of [-1, 1]) {
              const px = br.cx + sgn * pOff;
              mb._pushSharpBox(px, Math.min(y0, y1) - 0.02, br.cz + lm, 0.24, 0.94 + Math.abs(y1 - y0) * 0.5, segLen + 0.03, 0, 1, 0.38, 0.68, 0.54, 0.53, 0.50, 0.0, 0.45, true);
            }
          } else {
            mb.pushQuad(br.cx + l0, y0, br.cz - hw, br.cx + l0, y0, br.cz + hw, br.cx + l1, y1, br.cz + hw, br.cx + l1, y1, br.cz - hw, 0, 0.72, 0.72, 0.72, 0.72, 0.74, 0.76, 0.78, 0.0, 0.625);
            if (s > 0 && s < deckSegs - 1) {
              mb._pushSharpBox(br.cx + lm, ym - 0.02, br.cz, 0.16, 0.045, (hw - 0.34) * 2.0, 0, 1, 0.54, 0.74, 0.62, 0.61, 0.58, 0.0, 0.45, true);
            }
            for (const sgn of [-1, 1]) {
              const pz = br.cz + sgn * pOff;
              mb._pushSharpBox(br.cx + lm, Math.min(y0, y1) - 0.02, pz, segLen + 0.03, 0.94 + Math.abs(y1 - y0) * 0.5, 0.24, 0, 1, 0.38, 0.68, 0.54, 0.53, 0.50, 0.0, 0.45, true);
            }
          }
        }
      }
      // Molded weathered Istrian-stone coping handrails crowning both parapets
      mb.pushTube(paraPtsA, paraRads, 5, 1, 0.56, 0.74, 0.58, 0.57, 0.54, 0.0, true);
      mb.pushTube(paraPtsB, paraRads, 5, 1, 0.56, 0.74, 0.58, 0.57, 0.54, 0.0, true);

      // 4) Carved Stone End Newel Posts + Warm Wrought-Iron Bridge Crest Lantern(s)
      const pOff = hw - 0.18;
      for (const endSgn of [-1, 1]) {
        for (const sideSgn of [-1, 1]) {
          const nx = isNS ? (br.cx + sideSgn * pOff) : (br.cx + endSgn * hs);
          const nz = isNS ? (br.cz + endSgn * hs) : (br.cz + sideSgn * pOff);
          mb._pushSharpBox(nx, QUAY_Y - 0.04, nz, 0.44, 1.16, 0.44, 0, 1, 0.38, 0.70, 0.54, 0.53, 0.50, 0.0, 0.45, true);
        }
      }
      const lanSides = br.isMouth ? [1] : [-1, 1];
      for (let li = 0; li < lanSides.length; li++) {
        const sgn = lanSides[li];
        const lx = isNS ? (br.cx + sgn * pOff) : br.cx;
        const lz = isNS ? br.cz : (br.cz + sgn * pOff);
        const ly = QUAY_Y + apex + 1.02;
        mb.pushTube([[lx, ly - 0.08, lz], [lx, ly + 1.25, lz]], [0.042, 0.032], 6, 4, 0.55, 0.88, 0.14, 0.16, 0.20, 0.0, false);
        mb.pushWarmLanternHead(lx, ly + 1.24, lz, 0.36, 0.14, 2.45, true, true);
        if (li === 0 && lights.length < 185) {
          lights.push({ x: lx, y: ly + 1.45, z: lz, r: 1.0, g: 0.68, b: 0.28, radius: 13.0 });
        }
        if (bi === 1 && li === 0 && perches) perches.push({ x: lx, y: ly + 1.85, z: lz });
      }

      // 5) Solid Bridge Parapet wallColliders so neither player nor 12.18 m/s Killer ever slips off a Ponte!
      for (const sideSgn of [-1, 1]) {
        if (isNS) {
          const wx = br.cx + sideSgn * pOff;
          wallColliders.push({ ax: wx, az: br.cz - hs, bx: wx, bz: br.cz + hs, thick: 0.36, y0: QUAY_Y - 0.1, y1: QUAY_Y + apex + 1.4 });
        } else {
          const wz = br.cz + sideSgn * pOff;
          wallColliders.push({ ax: br.cx - hs, az: wz, bx: br.cx + hs, bz: wz, thick: 0.36, y0: QUAY_Y - 0.1, y1: QUAY_Y + apex + 1.4 });
        }
      }
    }
  }

  const MOORED_GONDOLAS = (function () {
    const list = [];
    const gondolaZs = [-210, -145, -105, -52, -4, 34, 72, 112, 148];
    for (let i = 0; i < gondolaZs.length; i++) {
      if (i === GONDOLA_DOCK.mooredIdx) {
        list.push({
          x: GONDOLA_DOCK.x,
          y: GONDOLA_DOCK.y,
          z: GONDOLA_DOCK.z,
          yaw: GONDOLA_DOCK.yaw,
          hasLight: true
        });
        continue;
      }
      const gz = gondolaZs[i], side = i % 2 === 0 ? 1 : -1;
      const gx = canalCenterX(gz) + side * (canalHalfWidth(gz) - 2.35);
      list.push({
        x: gx,
        y: WATER_Y + 0.06,
        z: gz,
        yaw: (i % 3 - 1) * 0.12 + (side > 0 ? 0.04 : -0.04),
        hasLight: i < 5
      });
    }
    // 2 Harbor Wharf Gondolas near SW Harbor Wharf
    list.push({ x: -194.2, y: WATER_Y + 0.06, z: 308.0, yaw: 1.45, hasLight: true });
    list.push({ x: -194.2, y: WATER_Y + 0.06, z: 319.0, yaw: 0.22, hasLight: true });
    return list;
  })();

  const HARBOR_SAILBOAT = { x: -180.0, y: WATER_Y + 0.08, z: 306.0, yaw: -0.58 };

  function buildGondola(mb, gx, gy, gz, yaw, time = 0.0, idx = 0) {
    const phase = time * 1.15 + idx * 1.37;
    const heave = Math.sin(phase) * 0.058 + Math.sin(time * 0.72 + idx * 2.1) * 0.026 + Math.cos(time * 1.88 + idx * 0.7) * 0.010;
    const pitch = Math.sin(phase * 0.85 + 0.6) * 0.026 + Math.cos(time * 1.52 + idx * 1.4) * 0.009;
    const roll = Math.cos(phase * 1.05 + 1.1) * 0.040 + Math.sin(time * 1.74 + idx * 2.3) * 0.012;
    const yawSway = Math.sin(time * 0.44 + idx * 1.9) * 0.024;
    const cY = Math.cos(yaw + yawSway), sY = Math.sin(yaw + yawSway);
    const cBase = Math.cos(yaw), sBase = Math.sin(yaw);
    const cP = Math.cos(pitch), sP = Math.sin(pitch);
    const cR = Math.cos(roll), sR = Math.sin(roll);
    const P = (lx, ly, lz) => {
      const x1 = lx * cR - ly * sR, y1 = lx * sR + ly * cR;
      const y2 = y1 * cP - lz * sP, z2 = y1 * sP + lz * cP;
      return [gx + x1 * cY - z2 * sY, gy + heave + y2, gz + x1 * sY + z2 * cY];
    };
    const GP = (lx, ly, lz) => [gx + lx * cBase - lz * sBase, gy + ly, gz + lx * sBase + lz * cBase];
    const qLoc = (a, b, c, d, layer, ao0, ao1, ao2, ao3, cr, cg, cb, em = 0.0, uvS = 0.55) => {
      const p0 = P(a[0], a[1], a[2]), p1 = P(b[0], b[1], b[2]), p2 = P(c[0], c[1], c[2]), p3 = P(d[0], d[1], d[2]);
      mb.pushQuad(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2],
        layer, ao0, ao1, ao2, ao3, cr, cg, cb, em, uvS);
    };
    const prismLoc = (cx, y0, cz, sx, sy, sz, layer, aoB, aoT, cr, cg, cb, em = 0.0) => {
      const x0 = cx - sx * 0.5, x1 = cx + sx * 0.5, z0 = cz - sz * 0.5, z1 = cz + sz * 0.5, y1 = y0 + sy;
      qLoc([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], layer, aoB, aoB, aoT, aoT, cr, cg, cb, em);
      qLoc([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], layer, aoB, aoB, aoT, aoT, cr, cg, cb, em);
      qLoc([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], layer, aoB, aoB, aoT, aoT, cr, cg, cb, em);
      qLoc([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], layer, aoB, aoB, aoT, aoT, cr, cg, cb, em);
      qLoc([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], layer, aoT, aoT, aoT, aoT, cr, cg, cb, em);
    };

    const zPos = [-4.6, -3.5, -2.2, -0.8, 0.6, 2.0, 3.3, 4.3, 5.1];
    const halfW = [0.06, 0.38, 0.62, 0.74, 0.74, 0.62, 0.38, 0.14, 0.04];
    const keelY = [0.68, 0.16, -0.10, -0.14, -0.14, -0.10, 0.08, 0.42, 0.98];
    const gunY  = [0.95, 0.56, 0.42, 0.36, 0.36, 0.42, 0.56, 0.85, 1.32];
    for (let i = 0; i < zPos.length - 1; i++) {
      const k0 = P(0, keelY[i], zPos[i]), k1 = P(0, keelY[i + 1], zPos[i + 1]);
      const l0 = P(-halfW[i], gunY[i], zPos[i]), l1 = P(-halfW[i + 1], gunY[i + 1], zPos[i + 1]);
      const r0 = P( halfW[i], gunY[i], zPos[i]), r1 = P( halfW[i + 1], gunY[i + 1], zPos[i + 1]);
      mb.pushQuad(k0[0], k0[1], k0[2], r0[0], r0[1], r0[2], r1[0], r1[1], r1[2], k1[0], k1[1], k1[2], 4, 0.45, 0.88, 0.88, 0.45, 0.14, 0.15, 0.18, 0.0, 0.55);
      mb.pushQuad(l0[0], l0[1], l0[2], k0[0], k0[1], k0[2], k1[0], k1[1], k1[2], l1[0], l1[1], l1[2], 4, 0.88, 0.45, 0.45, 0.88, 0.14, 0.15, 0.18, 0.0, 0.55);
      const d0 = P(-halfW[i] * 0.72, gunY[i] - 0.18, zPos[i]), d1 = P(halfW[i] * 0.72, gunY[i] - 0.18, zPos[i]);
      const d2 = P(halfW[i + 1] * 0.72, gunY[i + 1] - 0.18, zPos[i + 1]), d3 = P(-halfW[i + 1] * 0.72, gunY[i + 1] - 0.18, zPos[i + 1]);
      mb.pushQuad(d0[0], d0[1], d0[2], d3[0], d3[1], d3[2], d2[0], d2[1], d2[2], d1[0], d1[1], d1[2], 6, 0.55, 0.55, 0.55, 0.55, 0.36, 0.24, 0.18, 0.0, 0.5);
    }
    // Iconic Venetian ferro prow ornament
    mb.pushTube([P(0, 1.0, 4.9), P(0, 1.55, 5.25), P(0, 1.82, 5.02)], [0.06, 0.09, 0.05], 6, 11, 0.85, 1.0, 0.88, 0.86, 0.82, 0.06, true);
    // Velvet passenger seat & backrest pitched/rolled with hull
    prismLoc(0, 0.26, -0.3, 0.90, 0.32, 0.72, 10, 0.65, 0.92, 0.72, 0.14, 0.16, 0.0);
    prismLoc(0, 0.56, -0.60, 0.90, 0.34, 0.12, 10, 0.72, 0.95, 0.68, 0.13, 0.15, 0.0);
    // Brass prow lantern post + wind-swaying glowing glass globe + brass cupola cap
    const lanSwayX = Math.sin(time * 1.85 + idx * 1.4) * 0.022 - roll * 0.25;
    const lanSwayZ = Math.cos(time * 1.55 + idx * 0.9) * 0.018 + pitch * 0.25;
    mb.pushTube([P(0.18, 0.44, 3.15), P(0.18, 0.78, 3.15), P(0.18 + lanSwayX * 0.4, 0.98, 3.15 + lanSwayZ * 0.4)], [0.025, 0.022, 0.018], 5, 11, 0.70, 0.90, 0.94, 0.76, 0.32, 0.08, false);
    const lPos = P(0.18 + lanSwayX, 0.74, 3.15 + lanSwayZ);
    mb.pushLathe(lPos[0], lPos[1], lPos[2], [[0.06, 0, 0.9], [0.12, 0.12, 1.0], [0.10, 0.28, 1.0], [0.04, 0.36, 0.9]], 12, 15, 1.0, 0.66, 0.22, 2.55, true);
    const lCap = P(0.18 + lanSwayX, 1.08, 3.15 + lanSwayZ);
    mb.pushLathe(lCap[0], lCap[1], lCap[2], [[0.13, 0, 0.78], [0.05, 0.09, 0.92], [0.015, 0.16, 1.0]], 12, 11, 0.94, 0.76, 0.32, 0.12, true);
    // Dynamic catenary hemp mooring line linking bobbing hull to static mooring post
    const cleat = P(0.24, 0.48, 3.18);
    const postTie = GP(1.25, 0.92, 1.64);
    const ropePts = [];
    for (let r = 0; r <= 4; r++) {
      const rt = r / 4;
      ropePts.push([mix(cleat[0], postTie[0], rt), mix(cleat[1], postTie[1], rt) - Math.sin(rt * Math.PI) * 0.18, mix(cleat[2], postTie[2], rt)]);
    }
    mb.pushTube(ropePts, [0.018, 0.016, 0.016, 0.016, 0.018], 4, 6, 0.42, 0.65, 0.28, 0.22, 0.16, 0.0, false);
  }

  function buildHarborSailboat(mb, time = 0.0) {
    const bx = HARBOR_SAILBOAT.x, by = HARBOR_SAILBOAT.y, bz = HARBOR_SAILBOAT.z, bYaw = HARBOR_SAILBOAT.yaw;
    const phase = time * 0.85 + 2.4;
    const heave = Math.sin(phase) * 0.078 + Math.cos(time * 0.52) * 0.032 + Math.sin(time * 1.48) * 0.012;
    const pitch = Math.sin(phase * 0.78 + 0.4) * 0.024 + Math.cos(time * 1.35) * 0.008;
    const roll = Math.cos(phase * 0.95 + 0.9) * 0.036 + Math.sin(time * 1.62 + 0.5) * 0.010;
    const yawSway = Math.sin(time * 0.36 + 1.1) * 0.022;
    const bc = Math.cos(bYaw + yawSway), bs = Math.sin(bYaw + yawSway);
    const cP = Math.cos(pitch), sP = Math.sin(pitch);
    const cR = Math.cos(roll), sR = Math.sin(roll);
    const PB = (lx, ly, lz) => {
      const x1 = lx * cR - ly * sR, y1 = lx * sR + ly * cR;
      const y2 = y1 * cP - lz * sP, z2 = y1 * sP + lz * cP;
      return [bx + x1 * bc - z2 * bs, by + heave + y2, bz + x1 * bs + z2 * bc];
    };
    const qLoc = (a, b, c, d, layer, ao0, ao1, ao2, ao3, cr, cg, cb, em = 0.0, uvS = 0.45) => {
      const p0 = PB(a[0], a[1], a[2]), p1 = PB(b[0], b[1], b[2]), p2 = PB(c[0], c[1], c[2]), p3 = PB(d[0], d[1], d[2]);
      mb.pushQuad(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2],
        layer, ao0, ao1, ao2, ao3, cr, cg, cb, em, uvS);
    };
    const prismLoc = (cx, y0, cz, sx, sy, sz, layer, aoB, aoT, cr, cg, cb, em = 0.0) => {
      const x0 = cx - sx * 0.5, x1 = cx + sx * 0.5, z0 = cz - sz * 0.5, z1 = cz + sz * 0.5, y1 = y0 + sy;
      qLoc([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], layer, aoB, aoB, aoT, aoT, cr, cg, cb, em);
      qLoc([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], layer, aoB, aoB, aoT, aoT, cr, cg, cb, em);
      qLoc([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], layer, aoB, aoB, aoT, aoT, cr, cg, cb, em);
      qLoc([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], layer, aoB, aoB, aoT, aoT, cr, cg, cb, em);
      qLoc([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], layer, aoT, aoT, aoT, aoT, cr, cg, cb, em);
    };

    const zS = [-5.4, -4.0, -2.0, 0.2, 2.4, 4.4, 6.2], wS = [0.45, 1.35, 1.72, 1.78, 1.48, 0.85, 0.06];
    const kS = [0.22, -0.25, -0.38, -0.38, -0.28, 0.05, 0.85], gS = [1.85, 1.42, 1.15, 1.10, 1.24, 1.56, 2.15];
    for (let i = 0; i < zS.length - 1; i++) {
      const k0 = PB(0, kS[i], zS[i]), k1 = PB(0, kS[i + 1], zS[i + 1]);
      const r0 = PB(wS[i], gS[i], zS[i]), r1 = PB(wS[i + 1], gS[i + 1], zS[i + 1]);
      const l0 = PB(-wS[i], gS[i], zS[i]), l1 = PB(-wS[i + 1], gS[i + 1], zS[i + 1]);
      mb.pushQuad(k0[0], k0[1], k0[2], r0[0], r0[1], r0[2], r1[0], r1[1], r1[2], k1[0], k1[1], k1[2], 6, 0.38, 0.84, 0.84, 0.38, 0.32, 0.24, 0.19, 0.0, 0.35);
      mb.pushQuad(l0[0], l0[1], l0[2], k0[0], k0[1], k0[2], k1[0], k1[1], k1[2], l1[0], l1[1], l1[2], 6, 0.84, 0.38, 0.38, 0.84, 0.32, 0.24, 0.19, 0.0, 0.35);
      mb.pushQuad(l0[0], l0[1], l0[2], l1[0], l1[1], l1[2], r1[0], r1[1], r1[2], r0[0], r0[1], r0[2], 6, 0.72, 0.72, 0.72, 0.72, 0.38, 0.29, 0.22, 0.0, 0.35);
    }
    prismLoc(0, 1.25, -3.2, 2.15, 0.95, 2.6, 6, 0.65, 0.88, 0.36, 0.24, 0.18, 0.0);
    const slP = PB(0, 2.15, -4.9);
    mb.pushLathe(slP[0], slP[1], slP[2], [[0.10, 0, 0.9], [0.18, 0.18, 1.0], [0.14, 0.38, 1.0], [0.06, 0.48, 0.95]], 14, 15, 1.0, 0.66, 0.22, 2.60, true);
    const slCap = PB(0, 2.62, -4.9);
    mb.pushLathe(slCap[0], slCap[1], slCap[2], [[0.16, 0, 0.80], [0.05, 0.12, 0.94], [0.015, 0.22, 1.0]], 12, 11, 0.94, 0.76, 0.32, 0.12, true);
    mb.pushTube([PB(0, 1.1, 0.8), PB(0, 14.4, 0.5)], [0.22, 0.07], 8, 6, 0.55, 0.95, 0.34, 0.26, 0.20, 0.0, true);
    mb.pushTube([PB(0, 1.3, -3.1), PB(0, 10.2, -3.4)], [0.16, 0.055], 8, 6, 0.55, 0.95, 0.34, 0.26, 0.20, 0.0, true);
    mb.pushTube([PB(0, 1.8, 5.4), PB(0, 3.1, 9.6)], [0.14, 0.05], 8, 6, 0.65, 0.92, 0.34, 0.26, 0.20, 0.0, true);
    mb.pushTube([PB(0, 3.2, 0.8), PB(0.15, 3.4, -3.0)], [0.10, 0.07], 6, 6, 0.7, 0.85, 0.34, 0.26, 0.20, 0.0, true);
    mb.pushTube([PB(0, 11.4, 0.6), PB(0.35, 12.6, -2.5)], [0.09, 0.06], 6, 6, 0.75, 0.92, 0.34, 0.26, 0.20, 0.0, true);
    const sailBelly = 0.66 + Math.sin(time * 1.38) * 0.12 + Math.cos(time * 2.25) * 0.04;
    const jibBelly = 0.35 + Math.sin(time * 1.55 + 0.8) * 0.09;
    const s0 = PB(0.05, 3.4, 0.65), s1 = PB(0.18, 3.55, -2.85), s2 = PB(0.35, 12.4, -2.35), s3 = PB(0.05, 11.2, 0.55), sMid = PB(sailBelly, 7.6, -1.05);
    for (const [a, bb, cc] of [[s0, s1, sMid], [s1, s2, sMid], [s2, s3, sMid], [s3, s0, sMid]]) {
      mb.pushTri(a[0], a[1], a[2], bb[0], bb[1], bb[2], cc[0], cc[1], cc[2], 0, 0, 1, 0, 0.5, 0.5, 7, 0.76, 0.84, 0.92, 0.62, 0.66, 0.74, 0.0);
      mb.pushTri(bb[0], bb[1], bb[2], a[0], a[1], a[2], cc[0], cc[1], cc[2], 1, 0, 0, 0, 0.5, 0.5, 7, 0.66, 0.64, 0.80, 0.54, 0.58, 0.66, 0.0);
    }
    const j0 = PB(0, 2.9, 8.8), j1 = PB(jibBelly, 3.2, 1.4), j2 = PB(0, 12.8, 0.6);
    mb.pushTri(j0[0], j0[1], j0[2], j1[0], j1[1], j1[2], j2[0], j2[1], j2[2], 0, 0, 1, 0, 0.5, 1, 7, 0.75, 0.80, 0.94, 0.60, 0.64, 0.72, 0.0);
    mb.pushTri(j1[0], j1[1], j1[2], j0[0], j0[1], j0[2], j2[0], j2[1], j2[2], 1, 0, 0, 0, 0.5, 1, 7, 0.68, 0.65, 0.84, 0.52, 0.56, 0.64, 0.0);
    mb.pushTube([PB(0, 14.0, 0.5), PB(0, 3.0, 9.2)], [0.024, 0.024], 4, 4, 0.6, 0.8, 0.20, 0.22, 0.26, 0.0, false);
    mb.pushTube([PB(0, 14.0, 0.5), PB(0, 9.8, -3.4)], [0.024, 0.024], 4, 4, 0.6, 0.8, 0.20, 0.22, 0.26, 0.0, false);
  }

  // ==========================================================================
  // 10. STRICT PROCEDURAL BRIDGES OF SIGHS, GOTHIC BRACING ARCHES & PALAZZOS
  // ==========================================================================

  // Strict OBB point-containment & face-projection helpers for verified skybridges
  function _volToLocal(v, wx, wz) {
    const c = Math.cos(v.yaw || 0), s = Math.sin(v.yaw || 0);
    const dx = wx - v.cx, dz = wz - v.cz;
    return [dx * c + dz * s, -dx * s + dz * c];
  }
  function _volToWorld(v, lx, lz) {
    const c = Math.cos(v.yaw || 0), s = Math.sin(v.yaw || 0);
    return [v.cx + lx * c - lz * s, v.cz + lx * s + lz * c];
  }
  function _pointInsideVol(v, wx, wy, wz, marginXZ = 0.0) {
    if (wy < v.y0 - 0.05 || wy > v.y1 + 0.05) return false;
    const loc = _volToLocal(v, wx, wz);
    return Math.abs(loc[0]) <= (v.hx - marginXZ) && Math.abs(loc[1]) <= (v.hz - marginXZ);
  }

  // Strictly verified Venetian Ponte dei Sospiri OR Gothic Overhead Stone Bracing Arch:
  // ONLY emits when two ACTUAL opposing multi-story building walls are separated by
  // 3.4m <= gap <= 8.2m, embedding BOTH ends +0.65m deep inside the solid masonry volumes!
  function buildVerifiedSkybridge(mb, glassMb, volA, volB, opts) {
    if (!volA || !volB || volA.id === volB.id) return null;
    const o = opts || {};
    const kind = o.kind === 'brace_arch' ? 'brace_arch' : 'sighs';
    const embed = Math.max(0.65, o.embed || 0.65);
    const width = kind === 'brace_arch' ? (o.width || 1.15) : (o.width || 2.55);
    const height = kind === 'brace_arch' ? (o.height || 1.65) : (o.height || 3.35);
    const roofRise = kind === 'brace_arch' ? 0.12 : 0.88;

    // Candidate wall faces of volA and volB (outward normals & face centers in world XZ)
    const getFaces = (v) => {
      const c = Math.cos(v.yaw || 0), s = Math.sin(v.yaw || 0);
      const axX = [c, s], axZ = [-s, c];
      return [
        { nx:  axX[0], nz:  axX[1], tx:  axZ[0], tz:  axZ[1], halfSpan: v.hz, depth: v.hx, cx: v.cx + axX[0] * v.hx, cz: v.cz + axX[1] * v.hx },
        { nx: -axX[0], nz: -axX[1], tx:  axZ[0], tz:  axZ[1], halfSpan: v.hz, depth: v.hx, cx: v.cx - axX[0] * v.hx, cz: v.cz - axX[1] * v.hx },
        { nx:  axZ[0], nz:  axZ[1], tx:  axX[0], tz:  axX[1], halfSpan: v.hx, depth: v.hz, cx: v.cx + axZ[0] * v.hz, cz: v.cz + axZ[1] * v.hz },
        { nx: -axZ[0], nz: -axZ[1], tx:  axX[0], tz:  axX[1], halfSpan: v.hx, depth: v.hz, cx: v.cx - axZ[0] * v.hz, cz: v.cz - axZ[1] * v.hz }
      ];
    };

    const facesA = getFaces(volA), facesB = getFaces(volB);
    let best = null;
    for (let i = 0; i < 4; i++) {
      const fa = facesA[i];
      for (let j = 0; j < 4; j++) {
        const fb = facesB[j];
        // Faces must oppose each other cleanly (dot <= -0.94 -> within ~19 degrees of parallel!)
        const ndot = fa.nx * fb.nx + fa.nz * fb.nz;
        if (ndot > -0.94) continue;
        // Signed separation along fa's outward normal
        const dcx = fb.cx - fa.cx, dcz = fb.cz - fa.cz;
        const gap = dcx * fa.nx + dcz * fa.nz;
        if (gap < 3.4 || gap > 8.2) continue;
        // Compute overlapping tangential interval along fa's tangent axis
        const tMidB = dcx * fa.tx + dcz * fa.tz;
        const lo = Math.max(-fa.halfSpan, tMidB - fb.halfSpan);
        const hi = Math.min( fa.halfSpan, tMidB + fb.halfSpan);
        const overlap = hi - lo;
        const minNeed = width + 0.9;
        if (overlap < minNeed) continue;
        // Choose requested tangential offset if provided, else midpoint of overlap
        const tPref = o.tBias !== undefined ? clamp(mix(lo + width * 0.5 + 0.35, hi - width * 0.5 - 0.35, o.tBias), lo + width * 0.5 + 0.35, hi - width * 0.5 - 0.35) : 0.5 * (lo + hi);
        const ax = fa.cx + fa.tx * tPref, az = fa.cz + fa.tz * tPref;
        const bx = ax + fa.nx * gap, bz = az + fa.nz * gap;
        // Verify both embedded endpoints (+0.65m inward) lie solidly inside volA and volB!
        const exA = ax - fa.nx * embed, ezA = az - fa.nz * embed;
        const exB = bx + fa.nx * embed, ezB = bz + fa.nz * embed;
        if (fa.depth < embed + 0.35 || fb.depth < embed + 0.35) continue;
        // Score prefers tighter parallel alignment & generous overlap
        const score = overlap - Math.abs(gap - 4.6) * 0.35 + (-ndot) * 2.0;
        if (!best || score > best.score) {
          best = { fa, fb, gap, ax, az, bx, bz, exA, ezA, exB, ezB, score };
        }
      }
    }
    if (!best) return null;

    // Elevation check: pedestrian clearance >= 4.4m, strictly above any enterable building interiorHeight,
    // and strictly below both eaves with >= 0.65m masonry header above the bridge roof!
    const minBaseY = Math.max(volA.y0, volB.y0);
    const minIntA = volA.interiorHeight ? (volA.y0 + volA.interiorHeight + 0.45) : (volA.y0 + 4.5);
    const minIntB = volB.interiorHeight ? (volB.y0 + volB.interiorHeight + 0.45) : (volB.y0 + 4.5);
    const yMin = Math.max(minBaseY + 4.5, minIntA, minIntB);
    const yMax = Math.min(volA.y1, volB.y1) - (height + roofRise + 0.55);
    if (yMax < yMin) return null;
    const yBridge = o.y !== undefined ? clamp(o.y, yMin, yMax) : clamp(minBaseY + (kind === 'brace_arch' ? 5.6 : 5.35), yMin, yMax);

    // Final 3D volumetric embedding verification at all 4 corners of BOTH embedded ends!
    const dirX = best.fa.nx, dirZ = best.fa.nz;
    const sideX = -dirZ, sideZ = dirX;
    for (const sy of [yBridge + 0.2, yBridge + height - 0.2]) {
      for (const sx of [-width * 0.42, width * 0.42]) {
        if (!_pointInsideVol(volA, best.exA + sideX * sx, sy, best.ezA + sideZ * sx, 0.05)) return null;
        if (!_pointInsideVol(volB, best.exB + sideX * sx, sy, best.ezB + sideZ * sx, 0.05)) return null;
      }
    }

    // Tram clearance gate: never clip the vintage tram pantograph (y <= tramY + 6.35)
    if (o.tramSamples) {
      const mx = 0.5 * (best.ax + best.bx), mz = 0.5 * (best.az + best.bz);
      for (let ti = 0; ti < o.tramSamples.length; ti++) {
        const tp = o.tramSamples[ti];
        if (Math.hypot(mx - tp[0], mz - tp[1]) < best.gap * 0.5 + 3.6 && yBridge < tp[2] + 6.45) {
          return null;
        }
      }
    }

    // Emit museum-grade dark weathered Istrian-limestone Venetian Bridge of Sighs OR Gothic Bracing Arch!
    const x0 = best.exA, z0 = best.ezA, x1 = best.exB, z1 = best.ezB;
    const dx = x1 - x0, dz = z1 - z0;
    const totalLen = Math.hypot(dx, dz) || 1.0;
    const mx = 0.5 * (x0 + x1), mz = 0.5 * (z0 + z1);
    const yaw = Math.atan2(-dx, dz); // aligns local +lz along (dx, dz) per pushBeveledBox convention
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const PB = (lx, ly, lz) => [mx + lx * c - lz * s, yBridge + ly, mz + lx * s + lz * c];
    const hw = width * 0.5, hl = totalLen * 0.5;
    // Dark weathered Istrian limestone (strictly <= 0.48 tint!)
    const stR = 0.44, stG = 0.45, stB = 0.48;
    const dkR = 0.36, dkG = 0.37, dkB = 0.41;

    if (kind === 'brace_arch') {
      const nArch = 8;
      const archRise = Math.min(1.05, best.gap * 0.22);
      for (let i = 0; i < nArch; i++) {
        const t0 = i / nArch, t1 = (i + 1) / nArch;
        const zA = mix(-hl, hl, t0), zB = mix(-hl, hl, t1);
        const aA = Math.sin(t0 * Math.PI) * archRise, aB = Math.sin(t1 * Math.PI) * archRise;
        const topY = archRise + 0.58;
        const p00 = PB(-hw, aA, zA), p10 = PB(hw, aA, zA), p01 = PB(-hw, aB, zB), p11 = PB(hw, aB, zB);
        const t00 = PB(-hw, topY, zA), t10 = PB(hw, topY, zA), t01 = PB(-hw, topY, zB), t11 = PB(hw, topY, zB);
        // Arch soffit underside (deep AO)
        mb.pushQuad(p00[0], p00[1], p00[2], p10[0], p10[1], p10[2], p11[0], p11[1], p11[2], p01[0], p01[1], p01[2], 1, 0.24, 0.24, 0.28, 0.28, dkR, dkG, dkB, 0.0, 0.38);
        // Top weathered stone coping
        mb.pushQuad(t01[0], t01[1], t01[2], t11[0], t11[1], t11[2], t10[0], t10[1], t10[2], t00[0], t00[1], t00[2], 1, 0.68, 0.68, 0.72, 0.72, stR, stG, stB, 0.0, 0.38);
        // Spandrel stone flanks (+lx and -lx)
        mb.pushQuad(p10[0], p10[1], p10[2], p11[0], p11[1], p11[2], t11[0], t11[1], t11[2], t10[0], t10[1], t10[2], 1, 0.36, 0.36, 0.72, 0.72, stR, stG, stB, 0.0, 0.38);
        mb.pushQuad(p01[0], p01[1], p01[2], p00[0], p00[1], p00[2], t00[0], t00[1], t00[2], t01[0], t01[1], t01[2], 1, 0.36, 0.36, 0.72, 0.72, stR, stG, stB, 0.0, 0.38);
      }
      // Carved keystone + stepped springer corbels at both embedded walls
      const kP = PB(0, archRise - 0.08, 0);
      mb.pushBeveledBox(kP[0], kP[1], kP[2], width + 0.16, 0.74, 0.42, yaw, 1, 0.42, 0.80, stR * 1.04, stG * 1.04, stB * 1.04, 0.0, 0.40, true, 0.03);
      for (const ez of [-hl + embed * 0.55, hl - embed * 0.55]) {
        const sp = PB(0, -0.52, ez);
        mb.pushBeveledBox(sp[0], sp[1], sp[2], width + 0.24, 0.78, 0.62, yaw, 1, 0.32, 0.68, dkR, dkG, dkB, 0.0, 0.38, true, 0.03);
      }
      // Optional hanging wrought-iron chain & unlit/dim medieval iron lantern ring at center
      const chTop = PB(0, archRise, 0), chBot = PB(0, archRise - 0.82, 0);
      mb.pushTube([chTop, chBot], [0.022, 0.022], 5, 4, 0.45, 0.70, 0.16, 0.18, 0.22, 0.0, false);
      mb.pushLathe(chBot[0], chBot[1] - 0.28, chBot[2], [[0.06, 0, 0.55], [0.14, 0.12, 0.78], [0.12, 0.26, 0.75], [0.05, 0.32, 0.65]], 6, 4, 0.18, 0.20, 0.24, 0.0, false);
    } else {
      // Authentic Venetian Ponte dei Sospiri (dark weathered Istrian limestone, Baroque scroll corbels,
      // recessed dark-stone quatrefoil lattice windows with dim moody candle-amber em <= 0.20, pitched lead roof!)
      const nArch = 8;
      const archRise = Math.min(0.68, best.gap * 0.15);
      const clearHL = Math.max(1.2, best.gap * 0.5);
      const numWins = best.gap >= 5.6 ? 3 : 2;
      const winStep = (clearHL * 2.0 - 1.1) / numWins;

      for (let i = 0; i < nArch; i++) {
        const t0 = i / nArch, t1 = (i + 1) / nArch;
        const zA = mix(-hl, hl, t0), zB = mix(-hl, hl, t1);
        const aA = Math.sin(t0 * Math.PI) * archRise, aB = Math.sin(t1 * Math.PI) * archRise;
        const yTopA = aA + height, yTopB = aB + height;
        const p00 = PB(-hw, aA, zA), p10 = PB(hw, aA, zA), p01 = PB(-hw, aB, zB), p11 = PB(hw, aB, zB);
        // Dark ribbed arch soffit underside
        mb.pushQuad(p00[0], p00[1], p00[2], p10[0], p10[1], p10[2], p11[0], p11[1], p11[2], p01[0], p01[1], p01[2], 1, 0.24, 0.24, 0.28, 0.28, dkR, dkG, dkB, 0.0, 0.36);
        // Solid weathered limestone enclosed walls on both flanks (deep bottom AO -> weathered top)
        for (const side of [-1, 1]) {
          const sx = side * hw;
          const w0 = PB(sx, aA, zA), w1 = PB(sx, aB, zB), w2 = PB(sx, yTopB, zB), w3 = PB(sx, yTopA, zA);
          if (side > 0) mb.pushQuad(w0[0], w0[1], w0[2], w1[0], w1[1], w1[2], w2[0], w2[1], w2[2], w3[0], w3[1], w3[2], 1, 0.34, 0.34, 0.76, 0.76, stR, stG, stB, 0.0, 0.38);
          else mb.pushQuad(w1[0], w1[1], w1[2], w0[0], w0[1], w0[2], w3[0], w3[1], w3[2], w2[0], w2[1], w2[2], 1, 0.34, 0.34, 0.76, 0.76, stR, stG, stB, 0.0, 0.38);
        }
        // Pitched dark weathered lead/slate roof (Layer 2) with overhanging eaves
        const rPeakA = yTopA + roofRise, rPeakB = yTopB + roofRise;
        const rLA = PB(-hw - 0.22, yTopA - 0.02, zA), rLB = PB(-hw - 0.22, yTopB - 0.02, zB);
        const rCA = PB(0.0, rPeakA, zA), rCB = PB(0.0, rPeakB, zB);
        const rRA = PB(hw + 0.22, yTopA - 0.02, zA), rRB = PB(hw + 0.22, yTopB - 0.02, zB);
        mb.pushQuad(rLA[0], rLA[1], rLA[2], rCA[0], rCA[1], rCA[2], rCB[0], rCB[1], rCB[2], rLB[0], rLB[1], rLB[2], 2, 0.56, 0.84, 0.84, 0.56, 0.38, 0.42, 0.46, 0.0, 0.32);
        mb.pushQuad(rCA[0], rCA[1], rCA[2], rRA[0], rRA[1], rRA[2], rRB[0], rRB[1], rRB[2], rCB[0], rCB[1], rCB[2], 2, 0.84, 0.56, 0.56, 0.84, 0.38, 0.42, 0.46, 0.0, 0.32);
      }

      // Molded lower stringcourse & upper dentil cornice bands + underside transverse stone ribs
      for (const side of [-1, 1]) {
        const sx = side * (hw + 0.08);
        const cPtsBot = [], cPtsTop = [], cR = [];
        for (let i = 0; i <= nArch; i++) {
          const t = i / nArch, z = mix(-hl, hl, t), a = Math.sin(t * Math.PI) * archRise;
          cPtsBot.push(PB(sx, a + 0.82, z));
          cPtsTop.push(PB(sx, a + height - 0.14, z));
          cR.push(0.11);
        }
        mb.pushTube(cPtsBot, cR, 4, 1, 0.42, 0.72, stR * 0.96, stG * 0.96, stB * 0.98, 0.0, false);
        mb.pushTube(cPtsTop, cR, 4, 1, 0.54, 0.82, stR * 1.02, stG * 1.02, stB * 1.04, 0.0, false);
      }
      // Small recessed dark-stone quatrefoil lattice windows (dim moody candle-amber em = 0.18 <= 0.22!)
      for (let wi = 0; wi < numWins; wi++) {
        const wz = -((numWins - 1) * 0.5) * winStep + wi * winStep;
        const tW = clamp((wz + hl) / (2.0 * hl), 0.12, 0.88);
        const aW = Math.sin(tW * Math.PI) * archRise;
        const winY = aW + 1.18, winH = 0.96, winW = 0.68;
        for (const side of [-1, 1]) {
          const sx = side * (hw + 0.03);
          // Carved dark stone window frame + projecting sill & hood
          const fP = PB(side * (hw + 0.06), winY - 0.10, wz);
          mb.pushBeveledBox(fP[0], fP[1], fP[2], 0.14, 0.12, winW + 0.26, yaw, 1, 0.42, 0.78, stR, stG, stB, 0.0, 0.42, true, 0.02);
          const hP = PB(side * (hw + 0.07), winY + winH + 0.02, wz);
          mb.pushBeveledBox(hP[0], hP[1], hP[2], 0.16, 0.12, winW + 0.30, yaw, 1, 0.46, 0.82, stR, stG, stB, 0.0, 0.42, true, 0.02);
          for (const jz of [-winW * 0.5 - 0.07, winW * 0.5 + 0.07]) {
            const jP = PB(side * (hw + 0.05), winY, wz + jz);
            mb.pushBeveledBox(jP[0], jP[1], jP[2], 0.12, winH + 0.04, 0.14, yaw, 1, 0.40, 0.74, stR, stG, stB, 0.0, 0.42, true, 0.02);
          }
          // Photoreal recessed skybridge window pane (canonical per-window seed, em <= 0.20, ~25% dimly candlelit!)
          const g0 = PB(sx, winY, wz - winW * 0.48), g1 = PB(sx, winY, wz + winW * 0.48);
          const g2 = PB(sx, winY + winH, wz + winW * 0.48), g3 = PB(sx, winY + winH, wz - winW * 0.48);
          const sbSeed = Math.abs(Math.round((x0 + x1) * 7 + (z0 + z1) * 11)) + wi * 13 + (side > 0 ? 1 : 2);
          const sbLit = (sbSeed % 4) === 0;
          if (side > 0) mb.pushWindowQuad(g0[0], g0[1], g0[2], g1[0], g1[1], g1[2], g2[0], g2[1], g2[2], g3[0], g3[1], g3[2], sbSeed, sbLit, 0.18, 0.90, 0.72, 0.46);
          else mb.pushWindowQuad(g1[0], g1[1], g1[2], g0[0], g0[1], g0[2], g3[0], g3[1], g3[2], g2[0], g2[1], g2[2], sbSeed, sbLit, 0.18, 0.90, 0.72, 0.46);
          // Carved dark-stone quatrefoil / diagonal lattice stone bars over the pane!
          const lxOut = side * (hw + 0.065);
          mb.pushTube([PB(lxOut, winY + 0.04, wz), PB(lxOut, winY + winH - 0.04, wz)], [0.036, 0.036], 4, 1, 0.36, 0.68, dkR, dkG, dkB, 0.0, false);
          mb.pushTube([PB(lxOut, winY + winH * 0.5, wz - winW * 0.44), PB(lxOut, winY + winH * 0.5, wz + winW * 0.44)], [0.036, 0.036], 4, 1, 0.36, 0.68, dkR, dkG, dkB, 0.0, false);
          mb.pushTube([PB(lxOut, winY + 0.14, wz - winW * 0.34), PB(lxOut, winY + winH - 0.14, wz + winW * 0.34)], [0.026, 0.026], 4, 1, 0.34, 0.64, dkR, dkG, dkB, 0.0, false);
          mb.pushTube([PB(lxOut, winY + 0.14, wz + winW * 0.34), PB(lxOut, winY + winH - 0.14, wz - winW * 0.34)], [0.026, 0.026], 4, 1, 0.34, 0.64, dkR, dkG, dkB, 0.0, false);
        }
      }

      // Carved Baroque stepped stone scroll corbels anchoring BOTH ends solidly into the opposing walls!
      for (const endS of [-1, 1]) {
        const wallZ = endS * (clearHL + 0.05);
        for (const side of [-1, 1]) {
          const sx = side * (hw - 0.22);
          // 3-step Baroque stone console corbel stepping down the wall face
          const c1 = PB(sx, -0.45, wallZ - endS * 0.28);
          mb.pushBeveledBox(c1[0], c1[1], c1[2], 0.46, 0.55, 0.92, yaw, 1, 0.34, 0.72, stR, stG, stB, 0.0, 0.38, true, 0.03);
          const c2 = PB(sx, -0.92, wallZ - endS * 0.14);
          mb.pushBeveledBox(c2[0], c2[1], c2[2], 0.40, 0.52, 0.62, yaw, 1, 0.30, 0.66, dkR, dkG, dkB, 0.0, 0.38, true, 0.03);
          const c3 = PB(sx, -1.32, wallZ - endS * 0.04);
          mb.pushBeveledBox(c3[0], c3[1], c3[2], 0.34, 0.44, 0.38, yaw, 1, 0.26, 0.60, dkR, dkG, dkB, 0.0, 0.38, true, 0.02);
        }
        // Sculpted stone abutment pilaster collar framing where the bridge pierces each masonry wall
        const colP = PB(0, -0.15, wallZ);
        mb.pushBeveledBox(colP[0], colP[1], colP[2], width + 0.42, height + 0.38, 0.52, yaw, 1, 0.38, 0.78, stR, stG, stB, 0.0, 0.36, true, 0.04);
      }
    }

    return {
      id: o.id || ('skybridge_' + volA.id + '_' + volB.id),
      kind,
      aId: volA.id,
      bId: volB.id,
      x0, y0: yBridge, z0,
      x1, y1: yBridge, z1,
      wallAx: best.ax, wallAz: best.az,
      wallBx: best.bx, wallBz: best.bz,
      gap: Number(best.gap.toFixed(2)),
      embedA: embed,
      embedB: embed,
      width,
      height
    };
  }

  function buildAllPalazzos(mb, glassMb, wallColliders, colliders, obbColliders) {
    // Round 9: Rich authentic nocturnal Venetian palazzo palettes (terracotta-sienna, warm ochre, faded rosso, aged Istrian ivory, rose-limestone!)
    const palettes = [
      [0.68, 0.56, 0.46], // Warm Venetian ochre-limestone
      [0.65, 0.40, 0.30], // Weathered Venetian terracotta-sienna
      [0.64, 0.62, 0.56], // Aged Istrian pearl-ivory
      [0.62, 0.36, 0.36], // Faded Rosso Veneziano dusty rose
      [0.54, 0.56, 0.58], // Adriatic sea-mist stone
      [0.68, 0.52, 0.34]  // Golden Venetian amber stucco
    ];

    for (let bi = 0; bi < BUILDINGS.length; bi++) {
      const b = BUILDINGS[bi];
      if (b.kind !== 'palazzo') continue;

      const rand = mulberry32(b.seed || (4201 + bi));
      const pal = palettes[(rand() * palettes.length) | 0];
      const r = pal[0], g = pal[1], bCol = pal[2];
      const stories = b.stories || 3;
      const floorH = 3.55;
      const gfH = b.interiorHeight; // 3.85m hollow ground floor!
      const totalH = gfH + (stories - 1) * floorH;
      const hw = b.width * 0.5, hd = b.depth * 0.5;
      const archYaw = b.yaw + Math.PI; // Verified exact identity: pushArchBay(+Z) == buildingLocalToWorld(+lz)!
      const P = (lx, ly, lz) => buildingLocalToWorld(b, lx, ly, lz);
      const qLoc = (a, bb, cc, dd, layer, ao0, ao1, ao2, ao3, cr, cg, cb, em = 0.0, uvS = 0.55) => {
        const p0 = P(a[0], a[1], a[2]), p1 = P(bb[0], bb[1], bb[2]), p2 = P(cc[0], cc[1], cc[2]), p3 = P(dd[0], dd[1], dd[2]);
        mb.pushQuad(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2],
          layer, ao0, ao1, ao2, ao3, cr, cg, cb, em, uvS);
      };
      const boxLoc = (cxL, yBotL, czL, sx, sy, sz, layer, aoB, aoT, cr, cg, cb, em = 0.0, uvS = 0.55) => {
        const x0 = cxL - sx * 0.5, x1 = cxL + sx * 0.5;
        const z0 = czL - sz * 0.5, z1 = czL + sz * 0.5;
        const y0 = yBotL, y1 = yBotL + sy;
        qLoc([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], layer, aoB, aoB, aoT, aoT, cr, cg, cb, em, uvS);
        qLoc([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], layer, aoB, aoB, aoT, aoT, cr * 0.94, cg * 0.94, cb * 0.96, em, uvS);
        qLoc([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], layer, aoB, aoB, aoT, aoT, cr * 0.96, cg * 0.96, cb * 0.98, em, uvS);
        qLoc([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], layer, aoB, aoB, aoT, aoT, cr * 0.96, cg * 0.96, cb * 0.98, em, uvS);
        qLoc([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], layer, aoT, aoT, aoT, aoT, cr * 1.04, cg * 1.04, cb * 1.05, em, uvS);
        qLoc([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], layer, aoB, aoB, aoB, aoB, cr * 0.85, cg * 0.85, cb * 0.88, em, uvS);
      };

      // 1. HOLLOW GROUND FLOOR (ly = 0..3.85): 4 perimeter walls with real arched doorway + 2 real glass display windows
      const gfStoneLayer = (bi < 14) ? 29 : 1;
      buildAllFourHollowWalls(mb, glassMb, b, gfStoneLayer, r, g, bCol, wallColliders);

      // Subtle beveled doorstep apron outside front door (skip on hasPortico palazzos where portico paving slab already covers hd..hd+4.5!)
      if (!b.hasPortico) {
        const stepP = P(0, -0.08, hd + 0.36);
        mb.pushBeveledBox(stepP[0], stepP[1], stepP[2], b.doors[0].width + 0.7, 0.10, 0.72, archYaw, 1, 0.45, 0.90, r * 0.94, g * 0.94, bCol * 0.96, 0.0, 0.35, true, 0.02);
      }

      // 1A. WALK-UNDER ARCHED COLONNADE PORTICO (Column-only colliders! Piazza fronts |x|=54.5..50.0)
      const portD = 4.5;
      if (b.hasPortico) {
        const colZ = hd + portD - 0.40;
        const colXs = [-hw + 1.2, -2.6, 2.6, hw - 1.2];
        const colProf = [
          [0.44, 0.0, 0.40], [0.42, 0.45, 0.74], [0.34, 0.62, 0.84], [0.31, 2.55, 0.92],
          [0.27, 3.25, 0.90], [0.36, 3.45, 0.88], [0.46, 3.70, 0.95]
        ];
        // Portico stone paving curb slab (flush walk-under plinth, y <= +0.025)
        const portSlabP = P(0.0, -0.06, hd + portD * 0.5);
        mb.pushBeveledBox(portSlabP[0], portSlabP[1], portSlabP[2], b.width + 0.1, 0.085, portD, archYaw, 1, 0.70, 0.92, r * 0.92, g * 0.93, bCol * 0.96, 0.0, 0.36, false, 0.015);
        for (const cxL of colXs) {
          const cp = P(cxL, 0.02, colZ);
          mb.pushLathe(cp[0], cp[1], cp[2], colProf, 12, 1, 0.92, 0.93, 0.96, 0.0, true);
          if (colliders) colliders.push({ x: cp[0], z: cp[2], r: 0.42 });
        }
        // 3 Arched stone portico spans between columns + end side arches
        for (let ai = 0; ai < colXs.length - 1; ai++) {
          const xA = colXs[ai], xB = colXs[ai + 1], span = xB - xA, rad = span * 0.46;
          const aPts = [], aRads = [];
          for (let s = 0; s <= 10; s++) {
            const ang = Math.PI * (1.0 - s / 10);
            const lx = 0.5 * (xA + xB) + Math.cos(ang) * rad;
            const ly = 2.68 + Math.sin(ang) * 0.96;
            aPts.push(P(lx, ly, colZ));
            aRads.push(0.22);
          }
          mb.pushTube(aPts, aRads, 6, 1, 0.68, 0.92, 0.90, 0.91, 0.95, 0.0, false);
        }
        // Overhead portico entablature slab & coffered ceiling (strictly >= gfH - 0.14 so doorway is 100% clear)
        const entP = P(0.0, gfH - 0.12, hd + portD * 0.5);
        mb.pushBeveledBox(entP[0], entP[1], entP[2], b.width + 0.36, 0.32, portD + 0.12, archYaw, 29, 0.56, 0.94, r * 1.05, g * 1.05, bCol * 1.07, 0.0, 0.34, true, 0.04);
        if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
          // Real CC0 wrought-iron hanging lantern suspended cleanly inside the central portico arch ceiling!
          const hlP = P(0.0, gfH - 0.78, hd + portD * 0.52);
          mb.emitBakedProp('lantern_hanging', hlP[0], hlP[1], hlP[2], Math.PI - b.yaw, 0.78, 0.78, 0.78, 26, [0.16, 0.17, 0.20], 1.0, 0.0);
          mb.pushLathe(hlP[0], hlP[1] + 0.14, hlP[2], [
            [0.035, 0.0, 0.90], [0.068, 0.08, 0.98], [0.060, 0.18, 0.98], [0.030, 0.23, 0.90]
          ], 8, 15, 1.0, 0.70, 0.26, 2.65, true);
        }

        // Above-portico terrace balustrade OR cantilevered upper piano-nobile loggia
        if (bi % 2 === 0) {
          const balZ = hd + portD - 0.18;
          boxLoc(0.0, gfH + 0.20, balZ, b.width + 0.1, 0.12, 0.28, 1, 0.50, 0.80, 0.56, 0.57, 0.60, 0.0, 0.42);
          boxLoc(0.0, gfH + 0.96, balZ, b.width + 0.1, 0.12, 0.32, 1, 0.62, 0.86, 0.60, 0.61, 0.64, 0.0, 0.42);
          if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
            const nSeg = 8;
            const segW = (b.width - 0.4) / nSeg;
            for (let si = 0; si < nSeg; si++) {
              const bxL = -0.5 * (b.width - 0.4) + (si + 0.5) * segW;
              const bp = P(bxL, gfH + 0.325, balZ);
              mb.emitBakedProp('balcony_railing', bp[0], bp[1], bp[2], Math.PI * 0.5 - b.yaw, 1.15, 0.62, segW / 1.04, 1, [0.70, 0.71, 0.74], 1.0, 0.0);
            }
          } else {
            for (let bI = -6; bI <= 6; bI++) {
              const bp = P(bI * 1.15, gfH + 0.32, balZ);
              mb.pushLathe(bp[0], bp[1], bp[2], [[0.08, 0, 0.45], [0.10, 0.28, 0.78], [0.06, 0.50, 0.76], [0.09, 0.64, 0.82]], 8, 1, 0.58, 0.59, 0.62, 0.0, true);
            }
          }
        } else {
          // Cantilevered piano-nobile loggia overhanging portico
          const ovD = 3.1;
          const ovP = P(0.0, gfH + 0.20, hd + ovD * 0.5);
          mb.pushBeveledBox(ovP[0], ovP[1], ovP[2], b.width - 0.6, floorH - 0.22, ovD, archYaw, 19, 0.64, 0.92, r, g, bCol, 0.0, 0.34, true, 0.05);
          if (bi < 10 && NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
            // Sculpted Istrian Winged Lion crest mounted proud of piano-nobile loggia center
            const lrP = P(0.0, gfH + 0.55, hd + ovD + 0.11);
            mb.emitBakedProp('lion_relief', lrP[0], lrP[1], lrP[2], Math.PI - b.yaw, 1.35, 1.35, 1.0, 29, [0.80, 0.79, 0.75], 1.0, 0.0);
          }
        }
      }

      // 1B. GROUND-FLOOR STORYTELLING: WALL BRACKET LANTERNS, TAILORED HANGING SHOP SIGNS & AWNINGS
      const doorW = b.doors[0].width;
      const winOff = b.width * 0.30;
      const iType = b.interiorType || 'cafe';

      for (const side of [-1, 1]) {
        const lanX = side * (doorW * 0.5 + 0.48);
        const lanZ = hd + 0.36;
        if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
          const scBase = P(lanX, 1.62, hd + 0.325);
          mb.emitBakedProp('wall_sconce', scBase[0], scBase[1], scBase[2], Math.PI - b.yaw, 0.78, 0.78, 0.78, 26, [0.16, 0.17, 0.20], 1.0, 0.0);
          const lBulb = P(lanX, 1.62 + 0.78 * 0.82, hd + 0.325 + 0.78 * 0.19);
          mb.pushLathe(lBulb[0], lBulb[1], lBulb[2], [
            [0.045, 0.0, 0.90], [0.085, 0.09, 0.98], [0.075, 0.21, 0.98], [0.035, 0.27, 0.90]
          ], 8, 15, 1.0, 0.68, 0.24, 2.35, true);
        } else {
          boxLoc(lanX, 1.80, hd + 0.022, 0.11, 0.44, 0.026, 4, 0.48, 0.84, 0.16, 0.18, 0.22, 0.0, 0.9);
          mb.pushTube([P(lanX, 2.02, hd + 0.03), P(lanX, 2.34, hd + 0.18), P(lanX, 2.51, lanZ)], [0.024, 0.020, 0.018], 5, 4, 0.55, 0.86, 0.16, 0.18, 0.22, 0.0, true);
          mb.pushTube([P(lanX, 1.84, hd + 0.03), P(lanX, 2.04, hd + 0.18), P(lanX, 2.26, hd + 0.16), P(lanX, 2.42, hd + 0.28)], [0.016, 0.014, 0.014, 0.012], 4, 4, 0.55, 0.84, 0.16, 0.18, 0.22, 0.0, true);
          const lBulb = P(lanX, 1.98, lanZ);
          mb.pushWarmLanternHead(lBulb[0], lBulb[1], lBulb[2], 0.28, 0.11, 2.35, true, true);
        }
      }

      // Round 10.1: Weathered matte dark canvas awnings (L7, ZERO Baroque damask L10!) strictly on commercial cafés/shops —
      // civic/stone buildings (guardhouse, library, watchmaker, apothecary, apartment) keep bare carved stone arch drip-molds!
      const awningPalettes = {
        cafe:        [[0.26, 0.10, 0.11], [0.54, 0.50, 0.44]],
        bacaro:      [[0.28, 0.11, 0.11], [0.52, 0.47, 0.39]],
        mask_shop:   [[0.20, 0.12, 0.22], [0.54, 0.50, 0.44]],
        flower_shop: [[0.12, 0.22, 0.16], [0.54, 0.52, 0.47]],
        bookshop:    [[0.13, 0.17, 0.24], [0.52, 0.48, 0.42]],
        music_salon: [[0.22, 0.11, 0.18], [0.52, 0.46, 0.36]]
      };
      const awPal = awningPalettes[iType] || null;
      const awBaseZ = b.hasPortico ? (hd + portD - 0.14) : (hd + 0.03);
      if (awPal) {
        for (const side of [-1, 1]) {
          const awCx = side * winOff, awW = 2.28, nStripes = 6;
          const yWall = 3.60, yLip = 3.06, zWall = awBaseZ, zLip = awBaseZ + 1.02;
          for (let s = 0; s < nStripes; s++) {
            const xA = awCx - awW * 0.5 + (s / nStripes) * awW;
            const xB = awCx - awW * 0.5 + ((s + 1) / nStripes) * awW;
            const col = awPal[s & 1];
            qLoc([xB, yLip, zLip], [xA, yLip, zLip], [xA, yWall, zWall], [xB, yWall, zWall], 7, 0.72, 0.72, 0.84, 0.84, col[0], col[1], col[2], 0.0, 0.9);
            qLoc([xA, yLip - 0.02, zLip], [xB, yLip - 0.02, zLip], [xB, yWall - 0.02, zWall], [xA, yWall - 0.02, zWall], 7, 0.44, 0.44, 0.54, 0.54, col[0] * 0.72, col[1] * 0.72, col[2] * 0.74, 0.0, 0.9);
            qLoc([xB, yLip - 0.18, zLip], [xA, yLip - 0.18, zLip], [xA, yLip, zLip], [xB, yLip, zLip], 7, 0.60, 0.60, 0.78, 0.78, col[0] * 0.95, col[1] * 0.95, col[2] * 0.95, 0.0, 0.9);
            qLoc([xA, yLip - 0.18, zLip - 0.015], [xB, yLip - 0.18, zLip - 0.015], [xB, yLip, zLip - 0.015], [xA, yLip, zLip - 0.015], 7, 0.48, 0.48, 0.60, 0.60, col[0] * 0.72, col[1] * 0.72, col[2] * 0.74, 0.0, 0.9);
          }
          mb.pushTube([P(awCx - awW * 0.5, yLip, zLip), P(awCx + awW * 0.5, yLip, zLip)], [0.022, 0.022], 6, 4, 0.65, 0.85, 0.16, 0.18, 0.22, 0.0, true);
          for (const armS of [-1, 1]) {
            const ax = awCx + armS * (awW * 0.5 - 0.06);
            mb.pushTube([P(ax, yLip - 0.36, awBaseZ), P(ax, yLip - 0.02, zLip - 0.04)], [0.020, 0.018], 5, 4, 0.58, 0.84, 0.16, 0.18, 0.22, 0.0, true);
          }
        }
      } else if (iType === 'apartment' && !b.hasPortico) {
        const canW = doorW + 0.95;
        boxLoc(0.0, 3.04, hd + 0.52, canW, 0.08, 0.96, 4, 0.60, 0.88, 0.16, 0.18, 0.22, 0.0, 0.7);
        for (const armS of [-1, 1]) {
          const ax = armS * (canW * 0.44);
          mb.pushTube([P(ax, 2.74, hd + 0.03), P(ax, 3.04, hd + 0.88)], [0.024, 0.020], 5, 4, 0.58, 0.85, 0.16, 0.18, 0.22, 0.0, true);
        }
      }

      {
        const sSide = (bi % 2 === 0) ? 1 : -1;
        const sx = b.hasPortico ? (sSide * 2.55) : (sSide * Math.max(doorW * 0.5 + 0.42, Math.min(doorW * 0.5 + 0.96, winOff - 1.38)));
        const signWallZ = b.hasPortico ? (hd + portD - 0.22) : hd;
        const barY = 3.36, signY = 2.98;
        if (iType === 'apartment') {
          boxLoc(0.0, 3.22, signWallZ + 0.08, 0.92, 0.48, 0.12, 11, 0.78, 0.94, 0.86, 0.70, 0.32, 0.08, 0.9);
          boxLoc(0.0, 3.28, signWallZ + 0.14, 0.68, 0.32, 0.04, 4, 0.70, 0.88, 0.16, 0.18, 0.22, 0.0, 0.9);
        } else {
          boxLoc(sx, barY - 0.10, signWallZ + 0.022, 0.10, 0.54, 0.026, 4, 0.52, 0.86, 0.16, 0.18, 0.22, 0.0, 0.9);
          mb.pushTube([P(sx, barY, signWallZ + 0.03), P(sx, barY, signWallZ + 0.98), P(sx, barY + 0.08, signWallZ + 1.07), P(sx, barY + 0.14, signWallZ + 1.00)], [0.026, 0.022, 0.016, 0.011], 6, 4, 0.62, 0.92, 0.16, 0.18, 0.22, 0.0, true);
          mb.pushTube([P(sx, barY + 0.36, signWallZ + 0.03), P(sx, barY + 0.28, signWallZ + 0.28), P(sx, barY + 0.12, signWallZ + 0.36), P(sx, barY + 0.02, signWallZ + 0.60)], [0.018, 0.015, 0.014, 0.014], 5, 4, 0.65, 0.90, 0.16, 0.18, 0.22, 0.0, true);
          mb.pushTube([P(sx, barY + 0.16, signWallZ + 0.06), P(sx, barY + 0.22, signWallZ + 0.18), P(sx, barY + 0.08, signWallZ + 0.24), P(sx, barY + 0.02, signWallZ + 0.14)], [0.013, 0.012, 0.012, 0.010], 4, 4, 0.62, 0.88, 0.18, 0.20, 0.24, 0.0, true);
          for (const czOff of [0.34, 0.82]) {
            mb.pushTube([P(sx, barY, signWallZ + czOff), P(sx, signY + 0.20, signWallZ + czOff)], [0.012, 0.012], 4, 4, 0.65, 0.85, 0.18, 0.20, 0.24, 0.0, false);
          }
          const signCz = signWallZ + 0.58;
          boxLoc(sx, signY - 0.22, signCz, 0.06, 0.44, 0.62, 4, 0.65, 0.90, 0.16, 0.18, 0.22, 0.0, 0.8);
          boxLoc(sx, signY - 0.18, signCz, 0.096, 0.36, 0.52, 11, 0.78, 0.96, 0.92, 0.74, 0.32, 0.14, 1.0);
          if (iType === 'cafe') {
            const cupP = P(sx, signY + 0.04, signCz);
            mb.pushLathe(cupP[0], cupP[1], cupP[2], [[0.14, 0.0, 0.8], [0.07, 0.03, 0.85], [0.11, 0.16, 0.96], [0.12, 0.18, 1.0]], 10, 11, 0.96, 0.78, 0.34, 0.20, true);
          } else if (iType === 'music_salon') {
            mb.pushTube([P(sx, signY + 0.02, signCz - 0.12), P(sx, signY + 0.22, signCz - 0.14), P(sx, signY + 0.26, signCz), P(sx, signY + 0.22, signCz + 0.14), P(sx, signY + 0.02, signCz + 0.12)],
              [0.016, 0.016, 0.020, 0.016, 0.016], 6, 11, 0.82, 0.98, 0.98, 0.80, 0.34, 0.25, true);
          } else if (iType === 'bookshop') {
            qLoc([sx + 0.062, signY - 0.08, signCz - 0.18], [sx + 0.062, signY - 0.08, signCz + 0.18], [sx + 0.062, signY + 0.16, signCz + 0.18], [sx + 0.062, signY + 0.16, signCz - 0.18], 15, 0.9, 0.9, 1.0, 1.0, 0.98, 0.94, 0.84, 0.35, 1.0);
            qLoc([sx - 0.062, signY - 0.08, signCz + 0.18], [sx - 0.062, signY - 0.08, signCz - 0.18], [sx - 0.062, signY + 0.16, signCz - 0.18], [sx - 0.062, signY + 0.16, signCz + 0.18], 15, 0.9, 0.9, 1.0, 1.0, 0.98, 0.94, 0.84, 0.35, 1.0);
          } else if (iType === 'library') {
            boxLoc(sx, signY - 0.14, signCz, 0.118, 0.26, 0.34, 3, 0.90, 1.0, 1.0, 0.84, 0.44, 1.15, 1.0);
          } else if (iType === 'flower_shop') {
            const flP = P(sx, signY + 0.02, signCz);
            mb.pushWhiteRose(flP[0], flP[1], flP[2], 0.72, b.yaw, 0.0, 0.0);
          } else if (iType === 'watchmaker') {
            const wP = P(sx, signY - 0.02, signCz);
            mb.pushLathe(wP[0], wP[1], wP[2], [[0.18, -0.04, 0.85], [0.20, 0.0, 1.0], [0.18, 0.04, 0.85]], 12, 15, 1.0, 0.78, 0.36, 1.45, true);
          } else if (iType === 'mask_shop') {
            // Sculpted ivory Venetian Bauta mask crest on mask-atelier hanging sign!
            const mP = P(sx, signY - 0.04, signCz);
            mb.pushLathe(mP[0], mP[1], mP[2], [[0.06, -0.14, 0.78], [0.16, 0.0, 0.96], [0.14, 0.16, 1.0], [0.04, 0.22, 0.92]], 8, 5, 0.96, 0.94, 0.88, 0.25, true);
          } else if (iType === 'apothecary') {
            // Glowing emerald alembic flask emblem for apothecary!
            const aP = P(sx, signY - 0.10, signCz);
            mb.pushLathe(aP[0], aP[1], aP[2], [[0.06, 0.0, 0.88], [0.16, 0.08, 1.0], [0.05, 0.20, 0.96], [0.06, 0.30, 0.90]], 12, 15, 0.24, 0.92, 0.56, 1.85, true);
          } else if (iType === 'bacaro') {
            // Mini hanging oak wine cask & brass hoop for Bacaro wine tavern!
            const bP = P(sx, signY - 0.12, signCz);
            mb.pushLathe(bP[0], bP[1], bP[2], [[0.12, 0.0, 0.60], [0.16, 0.14, 0.88], [0.12, 0.28, 0.82]], 8, 6, 0.40, 0.26, 0.16, 0.0, true);
          } else if (iType === 'guardhouse') {
            // Gilded Venetian Lion lantern emblem for North City Gate Guardhouse!
            const gP = P(sx, signY - 0.08, signCz);
            mb.pushLathe(gP[0], gP[1], gP[2], [[0.12, 0.0, 0.85], [0.18, 0.14, 1.0], [0.10, 0.28, 0.95]], 8, 11, 0.96, 0.78, 0.34, 0.55, false);
          }
        }
      }

      // 1C. Damp Mossy Istrian-Stone Acqua Alta Ground Plinth Collar on Side & Rear Walls (clear of front door/windows!)
      {
        const plR = 0.42, plG = 0.49, plB = 0.43;
        for (const sSide of [-1, 1]) {
          boxLoc(sSide * (hw + 0.03), -0.06, 0.0, 0.10, 0.98, b.depth - 0.12, 1, 0.22, 0.62, plR, plG, plB, 0.0, 0.36);
        }
        boxLoc(0.0, -0.06, -hd - 0.03, b.width - 0.12, 0.98, 0.10, 1, 0.22, 0.62, plR, plG, plB, 0.0, 0.36);
      }

      // 2. UPPER STORIES STRICTLY ABOVE interiorHeight (Layer 19 Venetian Stucco or Layer 30 Weathered Teal-Blue Intonaco!)
      const upBase = b.floorY + gfH + 0.06;
      const upH = totalH - (gfH + 0.08);
      const isTealPal = (bi % 5 === 4);
      const palUpLayer = isTealPal ? 30 : 19;
      const palUr = isTealPal ? 0.78 : r, palUg = isTealPal ? 0.86 : g, palUb = isTealPal ? 0.88 : bCol;
      mb.pushBeveledBox(b.cx, upBase, b.cz, b.width, upH, b.depth, archYaw, palUpLayer, 0.56, 0.88, palUr, palUg, palUb, 0.0, 0.34, true, 0.07);

      // Complex Multi-Volume Architectural Silhouettes:
      // A) L-Shaped Rear Wing (bi % 2 === 0, sculpted dark ashlar limestone ground + upper masonry + cornice + windows — ZERO stark-white blank corner slabs!)
      // Keep Calle dei Sospiri canal-north canyon (palazzo_16, palazzo_14, palazzo_12) unobstructed for the continuous dark canyon!
      if (bi % 2 === 0 && !b.noRearWing && b.id !== 'palazzo_16' && b.id !== 'palazzo_14' && b.id !== 'palazzo_12') {
        const wSide = (bi % 4 === 0) ? -1 : 1;
        const wingW = 5.4, wingD = 4.2;
        const wingP = P(wSide * (hw - wingW * 0.5 + 0.2), 0.0, -hd - wingD * 0.5 + 0.2);
        const dCanW = Math.abs(wingP[0] - canalCenterX(wingP[2])) - canalHalfWidth(wingP[2]);
        if (dCanW > 7.5) {
          const wingH = totalH * 0.86;
          // Dark weathered Gothic ashlar ground story (L1, tint 0.44..0.52)
          mb.pushBeveledBox(wingP[0], b.floorY - 0.1, wingP[2], wingW, gfH + 0.14, wingD, archYaw, 1, 0.32, 0.76, 0.46, 0.47, 0.50, 0.0, 0.34, true, 0.05);
          // Molded stringcourse band (offset rearward & vertically clear of main palazzo stringcourse -> 0 z-fight!)
          const wingStrP = P(wSide * (hw - wingW * 0.5 + 0.2), 0.0, -hd - wingD * 0.5 - 0.12);
          mb.pushBeveledBox(wingStrP[0], b.floorY + gfH + 0.07, wingStrP[2], wingW + 0.20, 0.18, wingD - 0.36, archYaw, 1, 0.38, 0.78, 0.44, 0.45, 0.48, 0.0, 0.36, false, 0.03);
          // Weathered soot-darkened upper ashlar masonry (L1, tint <= 0.52) + cornice
          mb.pushBeveledBox(wingP[0], b.floorY + gfH + 0.25, wingP[2], wingW, wingH - gfH - 0.25, wingD, archYaw, 1, 0.42, 0.82, 0.48, 0.49, 0.52, 0.0, 0.34, true, 0.05);
          mb.pushBeveledBox(wingP[0], b.floorY + wingH - 0.24, wingP[2], wingW + 0.34, 0.26, wingD + 0.34, archYaw, 1, 0.44, 0.84, 0.44, 0.45, 0.49, 0.0, 0.36, false, 0.03);
          // Photoreal recessed upper window panes on rear wing flank (~17% dimly lit, em <= 0.24, interior-mapped!)
          for (let wfl = 1; wfl < Math.min(stories, 4); wfl++) {
            const wWy = b.floorY + gfH + 0.72 + (wfl - 1) * floorH;
            if (wWy + 1.5 > b.floorY + wingH - 0.5) break;
            const wpR = P(wSide * (hw - wingW * 0.5 + 0.2), wWy - b.floorY, -hd - wingD + 0.16);
            const litW = ((bi * 7 + wfl * 3) % 6) === 0;
            mb.pushWindowBox(wpR[0], wpR[1], wpR[2], 1.05, 1.52, 0.10, archYaw, 500 + bi * 17 + wfl * 5, litW, 0.22, 0.92, 0.74, 0.48);
          }
          mb.pushLathe(wingP[0], b.floorY + wingH, wingP[2], [[wingW * 0.64, 0, 0.66], [0.16, 2.4, 0.90]], 4, 2, 0.48, 0.58, 0.54, 0.0, false, archYaw + Math.PI * 0.25);
          if (obbColliders) obbColliders.push({ cx: wingP[0], cz: wingP[2], hx: wingW * 0.5, hz: wingD * 0.5, yaw: archYaw, y0: b.floorY, y1: b.floorY + wingH });
        }
      }

      // B) Corner Octagonal Turret + Verdigris Copper Onion/Bell Cupola (bi % 3 === 0)
      if (bi % 3 === 0) {
        const tSide = (bi % 6 === 0) ? -1 : 1;
        const turP = P(tSide * (hw - 0.25), gfH + 0.15, hd - 0.35);
        const turShaftH = totalH - gfH + 2.6;
        mb.pushLathe(turP[0], turP[1], turP[2], [
          [0.85, 0.0, 0.48], [1.62, 0.85, 0.76], [1.56, turShaftH - 0.4, 0.88], [1.74, turShaftH, 0.95]
        ], 8, 19, r * 1.02, g * 1.02, bCol * 1.04, 0.0, true, archYaw + Math.PI / 8);
        mb.pushLathe(turP[0], turP[1] + turShaftH, turP[2], [
          [1.68, 0.0, 0.74], [1.92, 0.95, 0.88], [1.18, 2.25, 0.94], [0.36, 3.45, 0.98], [0.05, 4.55, 1.0]
        ], 16, 20, 0.70, 0.90, 0.82, 0.0, true);
        mb.pushBeveledBox(turP[0], turP[1] + turShaftH + 4.5, turP[2], 0.10, 1.1, 0.10, 0, 11, 0.88, 1.0, 0.94, 0.76, 0.32, 0.15, 0.8, true, 0.01);
      }

      // C) Overhanging Oriel Bay Window on central piano nobile (bi % 2 === 1, 3-bay palazzos only -> 0 window overlap!)
      const numBays = b.width >= 11.2 ? 3 : 2;
      const hasOriel = (bi % 2 === 1 && !b.hasPortico && numBays === 3);
      if (hasOriel) {
        const orP = P(0.0, gfH + 0.55, hd + 0.58);
        mb.pushBeveledBox(orP[0], orP[1] - 0.35, orP[2], 2.15, 0.38, 0.88, archYaw, 1, 0.48, 0.86, 0.90, 0.91, 0.94, 0.0, 0.36, true, 0.05);
        mb.pushBeveledBox(orP[0], orP[1], orP[2], 2.38, floorH - 0.65, 1.04, archYaw, 19, 0.64, 0.92, r * 1.04, g * 1.04, bCol * 1.06, 0.0, 0.36, true, 0.05);
        const ogP = P(0.0, gfH + 0.85, hd + 1.11);
        const orLit = ((bi * 5 + 1) % 5) === 0;
        mb.pushWindowBox(ogP[0], ogP[1], ogP[2], 1.56, 1.95, 0.08, archYaw, 900 + bi * 13, orLit, 0.28, 0.94, 0.76, 0.50);
        mb.pushLathe(orP[0], orP[1] + floorH - 0.65, orP[2], [[1.48, 0, 0.78], [0.12, 0.92, 0.98]], 4, 20, 0.68, 0.88, 0.80, 0.0, false, archYaw + Math.PI * 0.25);
      }

      // 2A. ALTERNATING LONG-AND-SHORT RUSTICATED ISTRIAN-STONE CORNER QUOINS ON ALL 4 EXTERIOR CORNERS!
      // Monumental Venetian Baroque course scale (qPitch=0.86, qH=0.68), strictly proud (+0.008..+0.070m), skipping hidden back faces & stringcourses!
      {
        const qPitch = 0.86, qH = 0.68, qThick = 0.062, qGap = 0.008;
        const stringYs = [];
        for (let fl = 1; fl <= stories; fl++) {
          const syL = fl === 1 ? gfH + 0.02 : gfH + (fl - 1) * floorH;
          stringYs.push([syL - 0.05, syL + (fl === stories ? 0.56 : 0.34)]);
        }
        const emitQuoinBox = (cxL, yBotL, czL, sx, sy, sz, skipMask, aoB, aoT, cr, cg, cb) => {
          const x0 = cxL - sx * 0.5, x1 = cxL + sx * 0.5, z0 = czL - sz * 0.5, z1 = czL + sz * 0.5, y0 = yBotL, y1 = yBotL + sy;
          if (!(skipMask & 1)) qLoc([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], 29, aoB, aoB, aoT, aoT, cr, cg, cb, 0.0, 0.38); // +lz
          if (!(skipMask & 2)) qLoc([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], 29, aoB, aoB, aoT, aoT, cr * 0.94, cg * 0.94, cb * 0.96, 0.0, 0.38); // -lz
          if (!(skipMask & 4)) qLoc([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], 29, aoB, aoB, aoT, aoT, cr * 0.96, cg * 0.96, cb * 0.98, 0.0, 0.38); // +lx
          if (!(skipMask & 8)) qLoc([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], 29, aoB, aoB, aoT, aoT, cr * 0.96, cg * 0.96, cb * 0.98, 0.0, 0.38); // -lx
          qLoc([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], 29, aoT, aoT, aoT, aoT, cr * 1.04, cg * 1.04, cb * 1.06, 0.0, 0.38); // +ly
          qLoc([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], 29, aoB * 0.8, aoB * 0.8, aoB * 0.8, aoB * 0.8, cr * 0.84, cg * 0.84, cb * 0.88, 0.0, 0.38); // -ly
        };
        const nCourses = Math.floor((totalH - 0.16) / qPitch);
        for (let ci = 0; ci < nCourses; ci++) {
          const qy = 0.16 + ci * qPitch;
          if (qy + qH > totalH - 0.06) break;
          let hitsString = false;
          for (let si = 0; si < stringYs.length; si++) {
            if (qy + qH > stringYs[si][0] && qy < stringYs[si][1]) { hitsString = true; break; }
          }
          if (hitsString) continue;
          const longFront = (ci & 1) === 0;
          const lenF = longFront ? 0.58 : 0.36;
          const lenS = longFront ? 0.36 : 0.58;
          const aoLo = ci === 0 ? 0.28 : 0.44;
          const qr = 0.46, qg = 0.47, qb = 0.51;
          for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
              const xOuter = hw + qGap + qThick;
              const xInner = hw - lenF;
              // Skip wall-facing inner face of Z-wing (-lz when sz>0, +lz when sz<0)
              emitQuoinBox(sx * 0.5 * (xInner + xOuter), qy, sz * (hd + qGap + qThick * 0.5), xOuter - xInner, qH, qThick, sz > 0 ? 2 : 1, aoLo, 0.74, qr, qg, qb);
              const zOuter = hd + qGap - 0.004;
              const zInner = hd - lenS;
              // Skip wall-facing inner face of X-wing (-lx when sx>0, +lx when sx<0)
              emitQuoinBox(sx * (hw + qGap + qThick * 0.5), qy, sz * 0.5 * (zInner + zOuter), qThick, qH, zOuter - zInner, sx > 0 ? 8 : 4, aoLo, 0.74, qr * 0.96, qg * 0.96, qb * 0.98);
            }
          }
        }
      }

      // 2B. ALLEYWAY MOSSY WALL BUTTRESSES & CAST-IRON RAINWATER DOWNSPOUTS (clear of corner quoins, rear windows & buttresses!)
      for (const side of [-1, 1]) {
        // Cast-iron rainwater downspout tucked neatly inward of rear corner quoins (-lz)
        const dsX = side * (hw - 0.92), dsZ = -hd - 0.08;
        mb.pushTube([P(dsX, 0.18, dsZ), P(dsX, totalH + 0.45, dsZ)], [0.062, 0.056], 6, 4, 0.42, 0.86, 0.16, 0.18, 0.22, 0.0, false);
        // Flared collector hopper at cornice & wall collar brackets
        const hpP = P(dsX, totalH + 0.32, dsZ);
        mb.pushLathe(hpP[0], hpP[1], hpP[2], [[0.06, 0.0, 0.70], [0.15, 0.18, 0.90], [0.16, 0.24, 0.92]], 8, 4, 0.18, 0.20, 0.24, 0.0, false);
        for (const brY of [1.6, 3.6, gfH + 2.4]) {
          if (brY < totalH) boxLoc(dsX, brY, dsZ + 0.02, 0.16, 0.08, 0.12, 4, 0.55, 0.82, 0.16, 0.18, 0.22, 0.0, 0.8);
        }
        // Mossy chamfered stone wall buttress on rear alleyway wall (-lz, tinted mossy-damp near base!)
        const btX = side * (hw * 0.58);
        boxLoc(btX, 0.0, -hd - 0.22, 0.72, 1.45, 0.44, 1, 0.28, 0.72, r * 0.78, g * 0.88, bCol * 0.78, 0.0, 0.34);
        boxLoc(btX, 1.45, -hd - 0.14, 0.58, 2.35, 0.28, 1, 0.66, 0.88, r * 0.92, g * 0.95, bCol * 0.94, 0.0, 0.34);
      }

      // Molded chamfered stone stringcourses between every floor + projecting dentil roof cornice (weathered Istrian limestone!)
      for (let fl = 1; fl <= stories; fl++) {
        const sy = b.floorY + (fl === 1 ? gfH + 0.02 : gfH + (fl - 1) * floorH);
        const overhang = fl === stories ? 0.88 : 0.42;
        mb.pushBeveledBox(b.cx, sy, b.cz, b.width + overhang, fl === stories ? 0.52 : 0.28, b.depth + overhang, archYaw,
          1, 0.42, 0.84, 0.72, 0.71, 0.67, 0.0, 0.34, false, 0.04);
      }
      // Carved Istrian dentil cornice teeth beneath front eaves catching nocturnal moonlight!
      {
        const nDent = 9;
        const turX = (bi % 3 === 0) ? ((bi % 2 === 0 ? 1 : -1) * (hw - 0.25)) : 1e9;
        for (let di = 0; di < nDent; di++) {
          const dx = mix(-hw + 0.6, hw - 0.6, di / (nDent - 1));
          if (Math.abs(dx - turX) < 1.65) continue;
          boxLoc(dx, totalH - 0.22, hd + 0.22, 0.22, 0.22, 0.24, 1, 0.46, 0.88, 0.82, 0.80, 0.75, 0.0, 0.48);
        }
      }

      // Upper-story glowing Venetian arched windows (Layer 3 for 3D Interior Room Parallax!), Shutters, Corbels, Hood Cornices, Balconies & Flowerboxes!
      const bayStep = (b.width - 2.0) / numBays;
      const shutterColors = [
        [0.14, 0.26, 0.18], // Venetian sage-pine green
        [0.34, 0.14, 0.14], // Deep oxblood burgundy
        [0.16, 0.20, 0.28], // Charcoal slate blue
        [0.24, 0.18, 0.14]  // Weathered walnut
      ];
      const shCol = shutterColors[bi % shutterColors.length];

      for (let fl = 1; fl < stories; fl++) {
        const wy = gfH + 0.65 + (fl - 1) * floorH;
        for (let k = 0; k < numBays; k++) {
          if (hasOriel && fl === 1 && k === 1) continue; // Oriel bay occupies central piano-nobile bay (0 z-fight!)
          const lx = -((numBays - 1) * 0.5) * bayStep + k * bayStep;
          const wPos = P(lx, wy, hd);
          const isLit = rand() < 0.30;
          const em = isLit ? (0.20 + rand() * 0.13) : 0.0;
          const winSeed = 1200 + bi * 31 + fl * 7 + k * 3;
          const wr = isLit ? (0.94 + rand() * 0.05) : 0.12;
          const wg = isLit ? (0.72 + rand() * 0.08) : 0.15;
          const wb = isLit ? (0.39 + rand() * 0.09) : 0.20;
          mb.pushArchBay(wPos[0], wPos[1], wPos[2], archYaw, 1.44, 2.25, 0.34, fl === 1, 1, r, g, bCol,
            true, em, wr, wg, wb, 10, true, winSeed);

          // Bevelled projecting stone window drip-mold hood cornice with rainwater wash slope & paired carved end consoles
          {
            const hW = 2.08, hH0 = wy + 2.26, hH1 = wy + 2.38, hH2 = wy + 2.46;
            const z0 = hd + 0.01, z1 = hd + 0.34, z2 = hd + 0.44;
            const xL = lx - hW * 0.5, xR = lx + hW * 0.5;
            // Lower cornice frieze molding
            boxLoc(lx, hH0, hd + 0.17, 1.92, 0.10, 0.30, 1, 0.54, 0.84, r * 1.03, g * 1.03, bCol * 1.05, 0.0, 0.42);
            // Projecting bevelled drip-mold crown (front fascia, sloped wash top, recessed drip underside, end caps!)
            qLoc([xR, hH1, z2], [xL, hH1, z2], [xL, hH2 - 0.02, z2], [xR, hH2 - 0.02, z2], 1, 0.72, 0.72, 0.96, 0.96, r * 1.10, g * 1.10, bCol * 1.12, 0.0, 0.42);
            qLoc([xR, hH2 - 0.02, z2], [xL, hH2 - 0.02, z2], [xL, hH2 + 0.03, z0], [xR, hH2 + 0.03, z0], 1, 0.94, 0.94, 0.78, 0.78, r * 1.10, g * 1.10, bCol * 1.12, 0.0, 0.42);
            qLoc([xL, hH1, z2], [xR, hH1, z2], [xR, hH1, z1], [xL, hH1, z1], 1, 0.38, 0.38, 0.32, 0.32, r * 0.86, g * 0.86, bCol * 0.88, 0.0, 0.42);
            qLoc([xL, hH1, z2], [xL, hH1, z0], [xL, hH2 + 0.03, z0], [xL, hH2 - 0.02, z2], 1, 0.56, 0.50, 0.80, 0.88, r * 1.00, g * 1.00, bCol * 1.02, 0.0, 0.42);
            qLoc([xR, hH1, z0], [xR, hH1, z2], [xR, hH2 - 0.02, z2], [xR, hH2 + 0.03, z0], 1, 0.50, 0.56, 0.88, 0.80, r * 1.00, g * 1.00, bCol * 1.02, 0.0, 0.42);
            // Paired carved stone hood-console end brackets supporting the drip-mold
            for (const cS of [-0.88, 0.88]) {
              boxLoc(lx + cS, hH0 - 0.14, hd + 0.15, 0.14, 0.14, 0.24, 1, 0.46, 0.82, r * 1.04, g * 1.04, bCol * 1.06, 0.0, 0.45);
            }
          }

          // Paneled wooden window shutters flanking each upper window + wrought-iron hinge straps (varied open & half-ajar 3D relief!)
          for (const shSide of [-1, 1]) {
            const isAjar = ((bi + fl + k + (shSide > 0 ? 1 : 0)) % 3 === 0);
            const shX = lx + shSide * (isAjar ? 1.14 : 1.24);
            const shZ = hd + (isAjar ? 0.14 : 0.05);
            if (isAjar) {
              // Half-ajar louvered Venetian scuro catching Dusk raking sunlight!
              const xIn = lx + shSide * 0.96, xOut = lx + shSide * 1.38;
              const zIn = hd + 0.04, zOut = hd + 0.28;
              const xL = shSide > 0 ? xIn : xOut, xR = shSide > 0 ? xOut : xIn;
              const zL = shSide > 0 ? zIn : zOut, zR = shSide > 0 ? zOut : zIn;
              qLoc([xR, wy + 0.02, zR], [xL, wy + 0.02, zL], [xL, wy + 1.58, zL], [xR, wy + 1.58, zR], 6, 0.56, 0.52, 0.88, 0.84, shCol[0], shCol[1], shCol[2], 0.0, 0.80);
              qLoc([xL, wy + 0.02, zL - 0.04], [xR, wy + 0.02, zR - 0.04], [xR, wy + 1.58, zR - 0.04], [xL, wy + 1.58, zL - 0.04], 6, 0.42, 0.46, 0.72, 0.76, shCol[0] * 0.82, shCol[1] * 0.82, shCol[2] * 0.84, 0.0, 0.80);
            } else {
              boxLoc(shX, wy + 0.02, shZ, 0.52, 1.56, 0.07, 6, 0.56, 0.88, shCol[0], shCol[1], shCol[2], 0.0, 0.75);
              // Recessed inner louver panel relief (+0.022m proud of shutter face at shZ+0.035 -> 0 z-fight!)
              boxLoc(shX, wy + 0.14, shZ + 0.042, 0.36, 1.30, 0.03, 6, 0.48, 0.80, shCol[0] * 0.82, shCol[1] * 0.82, shCol[2] * 0.84, 0.0, 0.95);
              // Top & bottom forged iron hinge straps (proud of louver panel front at shZ+0.050 -> +0.020m clear!)
              for (const hOff of [0.22, 1.28]) {
                boxLoc(shX - shSide * 0.12, wy + hOff, shZ + 0.070, 0.26, 0.045, 0.022, 4, 0.55, 0.82, 0.16, 0.18, 0.22, 0.0, 1.0);
              }
            }
          }

          if (fl === 1 && (k === 0 || k === numBays - 1)) {
            // Carved stone balcony slab + heavy under-balcony stone corbel brackets
            const balP = P(lx, wy - 0.18, hd + 0.56);
            mb.pushBeveledBox(balP[0], balP[1], balP[2], 1.86, 0.16, 0.98, archYaw, 1, 0.55, 0.92, r * 1.08, g * 1.08, bCol * 1.10, 0.0, 0.4, true, 0.03);
            for (const cOff of [-0.68, 0.68]) {
              boxLoc(lx + cOff, wy - 0.46, hd + 0.36, 0.20, 0.28, 0.62, 1, 0.48, 0.84, r * 1.02, g * 1.02, bCol * 1.04, 0.0, 0.45);
            }
            // Sculpted forged-iron balcony balustrade (CC0 balcony_railing on hero Piazza/Canal & front balconies; lean tubes on outer returns)
            if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
              const rFront = P(lx, wy - 0.004, hd + 0.96);
              mb.emitBakedProp('balcony_railing', rFront[0], rFront[1], rFront[2], Math.PI * 0.5 - b.yaw, 0.90, 0.78, 1.72 / 1.04, 26, [0.16, 0.17, 0.20], 1.0, 0.0);
              if (bi < 20) {
                for (const sideS of [-0.88, 0.88]) {
                  const rSide = P(lx + sideS, wy - 0.004, hd + 0.52);
                  mb.emitBakedProp('balcony_railing', rSide[0], rSide[1], rSide[2], Math.PI - b.yaw, 0.90, 0.78, 0.88 / 1.04, 26, [0.16, 0.17, 0.20], 1.0, 0.0);
                }
              } else {
                for (const sideS of [-0.88, 0.88]) {
                  mb.pushTube([P(lx + sideS, wy + 0.78, hd + 0.06), P(lx + sideS, wy + 0.78, hd + 0.96)], [0.028, 0.028], 4, 4, 0.68, 0.88, 0.16, 0.17, 0.20, 0.0, false);
                  mb.pushTube([P(lx + sideS, wy - 0.02, hd + 0.48), P(lx + sideS, wy + 0.78, hd + 0.48)], [0.018, 0.018], 4, 4, 0.60, 0.84, 0.16, 0.17, 0.20, 0.0, false);
                }
              }
            } else {
              mb.pushTube([P(lx - 0.88, wy + 0.78, hd + 0.06), P(lx - 0.88, wy + 0.78, hd + 0.98), P(lx + 0.88, wy + 0.78, hd + 0.98), P(lx + 0.88, wy + 0.78, hd + 0.06)],
                [0.036, 0.038, 0.038, 0.036], 6, 4, 0.75, 0.92, 0.20, 0.22, 0.26, 0.0, false);
              mb.pushTube([P(lx - 0.88, wy + 0.10, hd + 0.06), P(lx - 0.88, wy + 0.10, hd + 0.98), P(lx + 0.88, wy + 0.10, hd + 0.98), P(lx + 0.88, wy + 0.10, hd + 0.06)],
                [0.024, 0.024, 0.024, 0.024], 5, 4, 0.60, 0.82, 0.20, 0.22, 0.26, 0.0, false);
              for (const pk of [-0.78, -0.52, -0.26, 0.0, 0.26, 0.52, 0.78]) {
                mb.pushTube([P(lx + pk, wy - 0.02, hd + 0.98), P(lx + pk, wy + 0.78, hd + 0.98)], [0.022, 0.022], 5, 4, 0.65, 0.85, 0.20, 0.22, 0.26, 0.0, false);
              }
              for (const sideS of [-0.88, 0.88]) {
                for (const zPk of [0.34, 0.66]) {
                  mb.pushTube([P(lx + sideS, wy - 0.02, hd + zPk), P(lx + sideS, wy + 0.78, hd + zPk)], [0.020, 0.020], 5, 4, 0.65, 0.85, 0.20, 0.22, 0.26, 0.0, false);
                }
              }
            }
            // Blooming balcony flowerbox mounted on front balustrade
            boxLoc(lx, wy + 0.02, hd + 1.04, 1.18, 0.22, 0.28, 16, 0.55, 0.84, 0.72, 0.42, 0.30, 0.0, 0.65);
            if (bi < 10 && k === 0 && NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
              const fbSh = P(lx, wy + 0.24, hd + 1.04);
              mb.emitBakedProp('shrub_clump', fbSh[0], fbSh[1], fbSh[2], -b.yaw, 0.86, 0.72, 0.24, 17, [0.24, 0.42, 0.24], 1.0, 0.0);
            } else {
              boxLoc(lx, wy + 0.20, hd + 1.04, 1.10, 0.12, 0.24, 6, 0.48, 0.76, 0.13, 0.26, 0.14, 0.0, 0.85);
            }
            for (const rOff of [-0.36, 0.0, 0.36]) {
              const rp = P(lx + rOff, wy + 0.32, hd + 1.08);
              mb.pushWhiteRose(rp[0], rp[1], rp[2], 0.62, b.yaw + rOff, 0.22, 0.0);
            }
          } else if (fl === 1 && k === 1 && (bi % 2 === 0) && !b.hasPortico) {
            // Round 9: Carved Istrian-Stone Piano-Nobile Trifora Central Balcony with Turned Stone Balusters & Colonnettes!
            const balP = P(lx, wy - 0.18, hd + 0.52);
            mb.pushBeveledBox(balP[0], balP[1], balP[2], 2.55, 0.16, 0.90, archYaw, 1, 0.54, 0.92, 0.82, 0.80, 0.75, 0.0, 0.42, true, 0.03);
            for (const cOff of [-1.02, 0.0, 1.02]) {
              boxLoc(lx + cOff, wy - 0.48, hd + 0.34, 0.22, 0.30, 0.56, 1, 0.46, 0.84, 0.78, 0.76, 0.72, 0.0, 0.45);
            }
            boxLoc(lx, wy + 0.72, hd + 0.88, 2.52, 0.11, 0.22, 1, 0.68, 0.96, 0.86, 0.84, 0.79, 0.0, 0.44);
            for (const bOff of [-1.06, -0.53, 0.0, 0.53, 1.06]) {
              const bp = P(lx + bOff, wy - 0.02, hd + 0.88);
              mb.pushLathe(bp[0], bp[1], bp[2], [[0.085, 0, 0.48], [0.105, 0.32, 0.86], [0.065, 0.56, 0.82], [0.095, 0.74, 0.90]], 7, 1, 0.84, 0.82, 0.77, 0.0, true);
            }
            for (const colS of [-0.78, 0.78]) {
              const cp = P(lx + colS, wy, hd + 0.12);
              mb.pushLathe(cp[0], cp[1], cp[2], [[0.09, 0, 0.62], [0.065, 0.18, 0.86], [0.060, 1.95, 0.90], [0.10, 2.18, 0.94]], 7, 1, 0.88, 0.86, 0.81, 0.0, true);
            }
          } else {
            // Carved stone corbels supporting standard upper windowsill
            for (const cOff of [-0.66, 0.66]) {
              boxLoc(lx + cOff, wy - 0.34, hd + 0.18, 0.18, 0.20, 0.28, 1, 0.50, 0.84, r * 1.02, g * 1.02, bCol * 1.04, 0.0, 0.45);
            }
            // Blooming window flowerbox on selected upper sills (center 2nd floor + alternating 3rd floor bays)
            if ((fl === 1 && k === 1) || (fl === 2 && ((bi + k) % 2 === 0))) {
              boxLoc(lx, wy + 0.01, hd + 0.22, 1.20, 0.20, 0.26, 6, 0.55, 0.84, 0.34, 0.24, 0.18, 0.0, 0.65);
              boxLoc(lx, wy + 0.18, hd + 0.22, 1.12, 0.10, 0.22, 6, 0.48, 0.76, 0.13, 0.26, 0.14, 0.0, 0.85);
              for (const rOff of [-0.34, 0.0, 0.34]) {
                const rp = P(lx + rOff, wy + 0.29, hd + 0.27);
                mb.pushWhiteRose(rp[0], rp[1], rp[2], 0.58, b.yaw + rOff, 0.24, 0.0);
              }
            }
          }
        }
        // Back facade interior-mapped windows (~16% lit, em <= 0.30, dark reflective glass when unlit!)
        for (let bwi = 0; bwi < 2; bwi++) {
          const lx = bwi === 0 ? -b.width * 0.24 : b.width * 0.24;
          const isLit = rand() < 0.16;
          const p0 = P(lx - 0.65, wy, -hd - 0.04), p1 = P(lx + 0.65, wy, -hd - 0.04);
          const p2 = P(lx + 0.65, wy + 2.1, -hd - 0.04), p3 = P(lx - 0.65, wy + 2.1, -hd - 0.04);
          mb.pushWindowQuad(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2],
            2200 + bi * 23 + fl * 5 + bwi, isLit, 0.15 + rand() * 0.15, 0.92, 0.74, 0.48);
          // Framed stone jambs, sill, corbels & hood cornice on rear face (-lz, jambs embedded -0.035m inside wall -> 0 z-fight!)
          for (const jSide of [-1, 1]) {
            boxLoc(lx + jSide * 0.72, wy, -hd - 0.055, 0.16, 2.12, 0.18, 1, 0.55, 0.86, r * 1.05, g * 1.05, bCol * 1.07, 0.0, 0.42);
          }
          boxLoc(lx, wy - 0.14, -hd - 0.12, 1.68, 0.14, 0.24, 1, 0.58, 0.90, r * 1.08, g * 1.08, bCol * 1.09, 0.0, 0.42);
          boxLoc(lx, wy + 2.12, -hd - 0.12, 1.74, 0.16, 0.26, 1, 0.65, 0.94, r * 1.08, g * 1.08, bCol * 1.10, 0.0, 0.42);
          // Slim wrought-iron window cross mullions
          mb.pushTube([P(lx, wy + 0.02, -hd - 0.06), P(lx, wy + 2.08, -hd - 0.06)], [0.024, 0.024], 4, 4, 0.62, 0.84, 0.16, 0.18, 0.22, 0.0, false);
          mb.pushTube([P(lx - 0.64, wy + 1.08, -hd - 0.06), P(lx + 0.64, wy + 1.08, -hd - 0.06)], [0.022, 0.022], 4, 4, 0.62, 0.84, 0.16, 0.18, 0.22, 0.0, false);
        }
      }

      // 2C. ROUND 13 EXPOSED SIDE-WALL (±lx) VENETIAN ARTICULATION — KILLS EVERY BLANK 10m PALAZZO SIDE SLAB!
      // Adds ground-floor Istrian blind archways + barred inferriata windows + Venetian iron tie-rod anchors (catene),
      // upper-story interior-mapped windows with carved stone surrounds + louvered scuri shutters + canal-side Juliet balconies!
      if (!b.hasPortico) {
        const sideZs = b.depth >= 8.6 ? [-b.depth * 0.22, b.depth * 0.22] : [0.0];
        for (const sSide of [-1, 1]) {
          // Verify side face is exposed (not directly abutting another enterable building!)
          const probeW = P(sSide * (hw + 1.4), 1.5, 0.0);
          let sideClear = true;
          for (let bj = 0; bj < BUILDINGS.length; bj++) {
            if (bj === bi) continue;
            const b2 = BUILDINGS[bj];
            if (Math.abs(probeW[0] - b2.cx) > b2.width + 4.0 && Math.abs(probeW[2] - b2.cz) > b2.depth + 4.0) continue;
            const loc2 = worldToBuildingLocal(b2, probeW[0], probeW[1], probeW[2]);
            if (Math.abs(loc2[0]) < b2.width * 0.5 + 0.65 && Math.abs(loc2[2]) < b2.depth * 0.5 + 0.65) {
              sideClear = false;
              break;
            }
          }
          if (!sideClear) continue;

          const xWall = sSide * (hw + 0.042);
          const xOut = sSide * (hw + 0.11);
          // 1) Ground-floor carved Istrian blind arches, barred Venetian inferriata side windows & iron tie-rod star anchors!
          for (let si = 0; si < sideZs.length; si++) {
            const lzC = sideZs[si];
            const hwS = 0.58;
            const gLit = ((bi * 7 + si * 3 + (sSide > 0 ? 1 : 0)) % 6) === 0;
            const gw0 = P(xWall, 1.38, lzC - hwS), gw1 = P(xWall, 1.38, lzC + hwS);
            const gw2 = P(xWall, 2.78, lzC + hwS), gw3 = P(xWall, 2.78, lzC - hwS);
            if (sSide > 0) {
              mb.pushWindowQuad(gw0[0], gw0[1], gw0[2], gw1[0], gw1[1], gw1[2], gw2[0], gw2[1], gw2[2], gw3[0], gw3[1], gw3[2],
                2500 + bi * 23 + si * 5 + 1, gLit, 0.20, 0.92, 0.74, 0.46);
            } else {
              mb.pushWindowQuad(gw1[0], gw1[1], gw1[2], gw0[0], gw0[1], gw0[2], gw3[0], gw3[1], gw3[2], gw2[0], gw2[1], gw2[2],
                2500 + bi * 23 + si * 5 + 2, gLit, 0.20, 0.92, 0.74, 0.46);
            }
            // Istrian stone sill, jamb pilasters & arched drip-hood archivolt
            boxLoc(xOut, 1.24, lzC, 0.20, 0.14, hwS * 2.0 + 0.34, 1, 0.44, 0.84, 0.72, 0.71, 0.67, 0.0, 0.42);
            for (const jS of [-1, 1]) {
              boxLoc(sSide * (hw + 0.075), 1.38, lzC + jS * (hwS + 0.08), 0.14, 1.44, 0.16, 1, 0.46, 0.84, 0.70, 0.69, 0.66, 0.0, 0.42);
            }
            const aPtsS = [];
            for (let ai = 0; ai <= 8; ai++) {
              const ang = Math.PI * (1.0 - ai / 8);
              aPtsS.push(P(sSide * (hw + 0.095), 2.74 + Math.sin(ang) * 0.56, lzC + Math.cos(ang) * (hwS + 0.12)));
            }
            mb.pushTube(aPtsS, aPtsS.map(() => 0.075), 5, 1, 0.56, 0.90, 0.74, 0.73, 0.69, 0.0, false);
            // Curved forged-iron Venetian belly-grille bars (inferriata)
            for (let gb = -1; gb <= 1; gb++) {
              const bzG = lzC + gb * 0.28;
              mb.pushTube([P(sSide * (hw + 0.07), 1.38, bzG), P(sSide * (hw + 0.19), 1.72, bzG), P(sSide * (hw + 0.07), 2.76, bzG)],
                [0.015, 0.015, 0.015], 4, 4, 0.48, 0.78, 0.14, 0.16, 0.20, 0.0, false);
            }
          }
          // Forged-iron Venetian masonry tie-rod anchor plates (catene) between ground and upper stories!
          for (const tyCat of [gfH - 0.36, gfH + floorH - 0.36]) {
            if (tyCat > totalH - 0.5) continue;
            for (const czCat of (b.depth >= 9.0 ? [-b.depth * 0.36, 0.0, b.depth * 0.36] : [0.0])) {
              mb.pushTube([P(sSide * (hw + 0.06), tyCat - 0.24, czCat - 0.08), P(sSide * (hw + 0.06), tyCat + 0.24, czCat + 0.08)], [0.024, 0.024], 4, 4, 0.52, 0.84, 0.14, 0.15, 0.18, 0.0, true);
              mb.pushTube([P(sSide * (hw + 0.06), tyCat + 0.24, czCat - 0.08), P(sSide * (hw + 0.06), tyCat - 0.24, czCat + 0.08)], [0.024, 0.024], 4, 4, 0.52, 0.84, 0.14, 0.15, 0.18, 0.0, true);
            }
          }

          // 2) Upper-story Venetian shuttered windows, Istrian hood cornices & piano-nobile Juliet balconies on exposed side walls!
          for (let fl = 1; fl < stories; fl++) {
            const wy = gfH + 0.65 + (fl - 1) * floorH;
            for (let si = 0; si < sideZs.length; si++) {
              const lzC = sideZs[si];
              const hwU = 0.54, winHU = 1.92;
              const uLit = ((bi * 11 + fl * 5 + si * 3 + (sSide > 0 ? 2 : 0)) % 6) === 0;
              const u0 = P(xWall, wy, lzC - hwU), u1 = P(xWall, wy, lzC + hwU);
              const u2 = P(xWall, wy + winHU, lzC + hwU), u3 = P(xWall, wy + winHU, lzC - hwU);
              if (sSide > 0) {
                mb.pushWindowQuad(u0[0], u0[1], u0[2], u1[0], u1[1], u1[2], u2[0], u2[1], u2[2], u3[0], u3[1], u3[2],
                  2650 + bi * 29 + fl * 7 + si * 3 + 1, uLit, 0.18 + (bi % 3) * 0.04, 0.92, 0.74, 0.46);
              } else {
                mb.pushWindowQuad(u1[0], u1[1], u1[2], u0[0], u0[1], u0[2], u3[0], u3[1], u3[2], u2[0], u2[1], u2[2],
                  2650 + bi * 29 + fl * 7 + si * 3 + 2, uLit, 0.18 + (bi % 3) * 0.04, 0.92, 0.74, 0.46);
              }
              // Istrian stone jambs, sill, paired corbels & projecting hood cornice
              for (const jS of [-1, 1]) {
                boxLoc(sSide * (hw + 0.07), wy, lzC + jS * (hwU + 0.08), 0.13, winHU + 0.02, 0.15, 1, 0.50, 0.86, 0.72, 0.71, 0.68, 0.0, 0.42);
              }
              boxLoc(xOut, wy - 0.13, lzC, 0.22, 0.13, hwU * 2.0 + 0.38, 1, 0.48, 0.86, 0.74, 0.73, 0.69, 0.0, 0.42);
              boxLoc(sSide * (hw + 0.13), wy + winHU + 0.02, lzC, 0.26, 0.16, hwU * 2.0 + 0.48, 1, 0.54, 0.90, 0.76, 0.75, 0.70, 0.0, 0.42);
              // Varied open & half-ajar louvered wooden scuri shutters flanking side windows!
              for (const shS of [-1, 1]) {
                const ajarS = ((bi + fl + si + (shS > 0 ? 1 : 0)) % 3 === 0);
                if (ajarS) {
                  const zIn = lzC + shS * (hwU + 0.12), zOut = lzC + shS * (hwU + 0.46);
                  const xIn = sSide * (hw + 0.045), xOutS = sSide * (hw + 0.26);
                  const zA = shS > 0 ? zIn : zOut, zB = shS > 0 ? zOut : zIn;
                  const xA = shS > 0 ? xIn : xOutS, xB = shS > 0 ? xOutS : xIn;
                  if (sSide > 0) {
                    qLoc([xA, wy + 0.04, zA], [xB, wy + 0.04, zB], [xB, wy + winHU - 0.04, zB], [xA, wy + winHU - 0.04, zA], 6, 0.54, 0.50, 0.86, 0.82, shCol[0], shCol[1], shCol[2], 0.0, 0.85);
                  } else {
                    qLoc([xB, wy + 0.04, zB], [xA, wy + 0.04, zA], [xA, wy + winHU - 0.04, zA], [xB, wy + winHU - 0.04, zB], 6, 0.50, 0.54, 0.82, 0.86, shCol[0], shCol[1], shCol[2], 0.0, 0.85);
                  }
                } else {
                  boxLoc(sSide * (hw + 0.055), wy + 0.04, lzC + shS * (hwU + 0.34), 0.06, winHU - 0.08, 0.40, 6, 0.50, 0.84, shCol[0], shCol[1], shCol[2], 0.0, 0.80);
                }
              }
              // Wrought-iron Side Juliet Balcony with carved stone corbels & terracotta flowerbox on piano nobile (fl === 1, si === 0)!
              if (fl === 1 && si === 0) {
                const balX = sSide * (hw + 0.34);
                boxLoc(balX, wy - 0.16, lzC, 0.64, 0.14, 1.56, 1, 0.48, 0.86, 0.74, 0.73, 0.69, 0.0, 0.42);
                for (const cZ of [-0.56, 0.56]) {
                  boxLoc(sSide * (hw + 0.24), wy - 0.40, lzC + cZ, 0.44, 0.24, 0.18, 1, 0.42, 0.80, 0.70, 0.69, 0.66, 0.0, 0.45);
                }
                const rOutX = sSide * (hw + 0.60);
                if (bi < 16 && NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
                  const rSideFront = P(rOutX, wy - 0.004, lzC);
                  mb.emitBakedProp('balcony_railing', rSideFront[0], rSideFront[1], rSideFront[2], Math.PI - b.yaw, 0.85, 0.72, 1.44 / 1.04, 26, [0.16, 0.17, 0.20], 1.0, 0.0);
                  for (const eZ of [-0.72, 0.72]) {
                    mb.pushTube([P(sSide * hw, wy + 0.70, lzC + eZ), P(rOutX, wy + 0.70, lzC + eZ)], [0.026, 0.026], 4, 4, 0.66, 0.88, 0.16, 0.17, 0.20, 0.0, false);
                  }
                } else {
                  mb.pushTube([P(sSide * hw, wy + 0.70, lzC - 0.72), P(rOutX, wy + 0.70, lzC - 0.72), P(rOutX, wy + 0.70, lzC + 0.72), P(sSide * hw, wy + 0.70, lzC + 0.72)],
                    [0.028, 0.030, 0.030, 0.028], 5, 4, 0.66, 0.88, 0.16, 0.18, 0.22, 0.0, false);
                  for (const pkZ of [-0.56, -0.28, 0.0, 0.28, 0.56]) {
                    mb.pushTube([P(rOutX, wy - 0.02, lzC + pkZ), P(rOutX, wy + 0.70, lzC + pkZ)], [0.018, 0.018], 4, 4, 0.58, 0.84, 0.16, 0.18, 0.22, 0.0, false);
                  }
                }
                // Terracotta flowerbox + foliage + white rose accent
                boxLoc(sSide * (hw + 0.64), wy + 0.02, lzC, 0.22, 0.18, 0.92, 16, 0.52, 0.84, 0.66, 0.34, 0.24, 0.0, 0.85);
                boxLoc(sSide * (hw + 0.64), wy + 0.18, lzC, 0.20, 0.11, 0.86, 17, 0.42, 0.74, 0.14, 0.28, 0.16, 0.0, 0.90);
              }
            }
          }
        }
      }

      // 3. Steeply Pitched Mossy Scalloped-Slate Mansard OR Setback Penthouse + Balustrade + Multi-Gable Roof!
      const hasSetback = (bi % 3 === 1);
      let roofBot = totalH + 0.53;
      if (hasSetback) {
        // Roof perimeter balustrade + setback penthouse attic (weathered Istrian limestone, never stark white!)
        const sbW = b.width * 0.64, sbD = b.depth * 0.64, sbH = 2.65;
        boxLoc(0.0, roofBot, hd + 0.15, b.width + 0.4, 0.82, 0.24, 1, 0.54, 0.84, 0.54, 0.55, 0.58, 0.0, 0.42);
        mb.pushBeveledBox(b.cx, b.floorY + roofBot, b.cz, sbW, sbH, sbD, archYaw, 19, 0.56, 0.86, r * 0.96, g * 0.96, bCol * 0.98, 0.0, 0.34, true, 0.05);
        mb.pushBeveledBox(b.cx, b.floorY + roofBot + sbH, b.cz, sbW + 0.52, 0.32, sbD + 0.52, archYaw, 1, 0.58, 0.86, 0.54, 0.55, 0.58, 0.0, 0.36, false, 0.03);
        roofBot += sbH + 0.37;
      }
      const roofH = 3.2 + rand() * 1.4;
      const rhw = (hasSetback ? hw * 0.64 : hw) + 0.55;
      const rhd = (hasSetback ? hd * 0.64 : hd) + 0.55;
      const thw = rhw * 0.62, thd = rhd * 0.42;
      // Round 10 Photoreal Venetian Coppi Clay-Tile Roofs (L2): natural weathered terracotta/mossy-clay variation + subtle mid-ridge sag + rounded ridge/hip caps!
      const roofPal = [
        [0.92, 0.82, 0.74], // Aged Venetian terracotta coppi
        [0.82, 0.74, 0.66], // Weathered umber clay tile
        [0.74, 0.76, 0.70], // Moss-dusted lagoon clay
        [0.86, 0.72, 0.62]  // Warm burnt sienna coppi
      ][bi % 4];
      const mr = roofPal[0] * (0.94 + rand() * 0.10), mg = roofPal[1] * (0.94 + rand() * 0.10), mbC = roofPal[2] * (0.94 + rand() * 0.10);
      const rSag = 0.10 + (bi % 4) * 0.025;
      const eSag = rSag * 0.35;

      const bFR = P( rhw, roofBot,  rhd), bFM = P(0.0, roofBot - eSag,  rhd), bFL = P(-rhw, roofBot,  rhd);
      const bBL = P(-rhw, roofBot, -rhd), bBM = P(0.0, roofBot - eSag, -rhd), bBR = P( rhw, roofBot, -rhd);
      const tFR = P( thw, roofBot + roofH,  thd), tFM = P(0.0, roofBot + roofH - rSag,  thd), tFL = P(-thw, roofBot + roofH,  thd);
      const tBL = P(-thw, roofBot + roofH, -thd), tBM = P(0.0, roofBot + roofH - rSag, -thd), tBR = P( thw, roofBot + roofH, -thd);
      // 2-span sagged front & back slopes + side slopes + split crown deck (0 cracks!)
      mb.pushQuad(bFR[0], bFR[1], bFR[2], bFM[0], bFM[1], bFM[2], tFM[0], tFM[1], tFM[2], tFR[0], tFR[1], tFR[2], 2, 0.60, 0.56, 0.90, 0.92, mr, mg, mbC, 0.0, 0.50);
      mb.pushQuad(bFM[0], bFM[1], bFM[2], bFL[0], bFL[1], bFL[2], tFL[0], tFL[1], tFL[2], tFM[0], tFM[1], tFM[2], 2, 0.56, 0.60, 0.92, 0.90, mr, mg, mbC, 0.0, 0.50);
      mb.pushQuad(bFL[0], bFL[1], bFL[2], bBL[0], bBL[1], bBL[2], tBL[0], tBL[1], tBL[2], tFL[0], tFL[1], tFL[2], 2, 0.60, 0.60, 0.92, 0.92, mr, mg, mbC, 0.0, 0.50);
      mb.pushQuad(bBL[0], bBL[1], bBL[2], bBM[0], bBM[1], bBM[2], tBM[0], tBM[1], tBM[2], tBL[0], tBL[1], tBL[2], 2, 0.60, 0.56, 0.90, 0.92, mr, mg, mbC, 0.0, 0.50);
      mb.pushQuad(bBM[0], bBM[1], bBM[2], bBR[0], bBR[1], bBR[2], tBR[0], tBR[1], tBR[2], tBM[0], tBM[1], tBM[2], 2, 0.56, 0.60, 0.92, 0.90, mr, mg, mbC, 0.0, 0.50);
      mb.pushQuad(bBR[0], bBR[1], bBR[2], bFR[0], bFR[1], bFR[2], tFR[0], tFR[1], tFR[2], tBR[0], tBR[1], tBR[2], 2, 0.60, 0.60, 0.92, 0.92, mr, mg, mbC, 0.0, 0.50);
      mb.pushQuad(tBL[0], tBL[1], tBL[2], tBM[0], tBM[1], tBM[2], tFM[0], tFM[1], tFM[2], tFL[0], tFL[1], tFL[2], 2, 0.88, 0.84, 0.84, 0.88, mr * 0.92, mg * 0.92, mbC * 0.94, 0.0, 0.50);
      mb.pushQuad(tBM[0], tBM[1], tBM[2], tBR[0], tBR[1], tBR[2], tFR[0], tFR[1], tFR[2], tFM[0], tFM[1], tFM[2], 2, 0.84, 0.88, 0.88, 0.84, mr * 0.92, mg * 0.92, mbC * 0.94, 0.0, 0.50);
      // Sculpted rounded terracotta coppi ridge caps (colmi) along top crest (4 clean segments -> 0 bend twists!) & all 4 hip corners!
      const capR = mr * 0.90, capG = mg * 0.84, capB = mbC * 0.80;
      mb.pushTube([tFR, tFM, tFL], [0.14, 0.14, 0.14], 5, 2, 0.72, 0.88, capR, capG, capB, 0.0, true);
      mb.pushTube([tBL, tBM, tBR], [0.14, 0.14, 0.14], 5, 2, 0.72, 0.88, capR, capG, capB, 0.0, true);
      mb.pushTube([tFL, tBL], [0.14, 0.14], 5, 2, 0.72, 0.88, capR, capG, capB, 0.0, true);
      mb.pushTube([tBR, tFR], [0.14, 0.14], 5, 2, 0.72, 0.88, capR, capG, capB, 0.0, true);
      // Round 13: Ornate Venetian Wrought-Iron Rooftop Ridge Cresting & Spear Finials (delicate Dusk roofline silhouette!)
      {
        const cTopL = P(-thw * 0.94, roofBot + roofH + 0.54, thd);
        const cTopM = P(0.0, roofBot + roofH - rSag + 0.54, thd);
        const cTopR = P( thw * 0.94, roofBot + roofH + 0.54, thd);
        mb.pushTube([cTopR, cTopM, cTopL], [0.022, 0.022, 0.022], 4, 4, 0.66, 0.90, 0.16, 0.18, 0.22, 0.0, false);
        for (let fi = 0; fi < 5; fi++) {
          const fu = mix(-0.92, 0.92, fi / 4);
          const sagY = (1.0 - Math.abs(fu)) * rSag;
          const baseF = P(fu * thw, roofBot + roofH - sagY + 0.08, thd);
          const tipF  = P(fu * thw, roofBot + roofH - sagY + ((fi === 0 || fi === 2 || fi === 4) ? 0.98 : 0.72), thd);
          mb.pushTube([baseF, tipF], [0.024, 0.008], 4, 4, 0.64, 0.94, 0.16, 0.18, 0.22, 0.0, true);
        }
      }
      for (const hip of [[bFR, tFR], [bFL, tFL], [bBL, tBL], [bBR, tBR]]) {
        const hEnd = [mix(hip[0][0], hip[1][0], 0.96), mix(hip[0][1], hip[1][1], 0.96), mix(hip[0][2], hip[1][2], 0.96)];
        mb.pushTube([hip[0], hEnd], [0.115, 0.115], 4, 2, 0.62, 0.86, capR, capG, capB, 0.0, false);
      }

      // Multi-gable front cross-pediments (bi % 2 === 1)
      if (bi % 2 === 1 && !hasSetback) {
        for (const gxL of [-hw * 0.36, hw * 0.36]) {
          const gp = P(gxL, roofBot, hd * 0.68);
          mb.pushLathe(gp[0], gp[1], gp[2], [[2.45, 0, 0.78], [0.08, 2.55, 0.98]], 4, 2, mr * 0.96, mg * 0.96, mbC * 0.98, 0.0, false, archYaw + Math.PI * 0.25);
        }
      }

      const numDormers = b.width > 12.8 ? 2 : 1;
      for (let d = 0; d < numDormers; d++) {
        const dlx = numDormers === 2 ? (d === 0 ? -b.width * 0.24 : b.width * 0.24) : 0.0;
        const dp = P(dlx, roofBot + 0.35, rhd * 0.72);
        mb.pushBeveledBox(dp[0], dp[1], dp[2], 1.48, 1.85, 1.65, archYaw, 1, 0.72, 0.92, r * 0.96, g * 0.96, bCol * 0.98, 0.0, 0.4, true, 0.04);
        const dw = P(dlx, roofBot + 0.58, rhd * 0.72 + 0.85);
        const dormLit = ((bi * 3 + d) % 6) === 0;
        mb.pushWindowBox(dw[0], dw[1], dw[2], 0.85, 1.25, 0.08, archYaw, 2900 + bi * 11 + d, dormLit, 0.24, 0.92, 0.74, 0.46);
        mb.pushLathe(dp[0], dp[1] + 1.82, dp[2], [[1.15, 0, 0.78], [0.08, 0.95, 1.0]], 4, 2, mr, mg, mbC, 0.0, false, archYaw + Math.PI * 0.25);
      }

      for (let ch = 0; ch < 3; ch++) {
        const chP = P((ch - 1) * (hasSetback ? 1.8 : b.width * 0.24), roofBot + roofH * 0.72, (ch === 1 ? 0.16 : -0.14) * b.depth);
        mb.pushLathe(chP[0], chP[1], chP[2], [[0.42, 0.0, 0.62], [0.30, 1.32, 0.82], [0.68, 2.24, 0.94], [0.56, 2.40, 0.88]], 8, 16, 0.64, 0.34, 0.26, 0.0, false);
      }
    }
    // NOTE: All legacy hardcoded/floating skybridges removed! Authentic embedded Bridges of Sighs
    // and Gothic bracing arches are now built exclusively by buildVerifiedSkybridge() in buildGothicUrbanLabyrinth().
  }

  // ==========================================================================
  // 10B. 170+ BUILDING GOTHIC-VENETIAN URBAN LABYRINTH, PROCURATIE, DARK ALLEYS,
  //      WALK-THROUGH SOTTOPORTEGHI & VERIFIED BRIDGES OF SIGHS
  // ==========================================================================

  function buildGothicUrbanLabyrinth(mb, glassMb, lights, cones, colliders, wallColliders, obbColliders, perches, eaveDripSpans) {
    const rand = mulberry32(77019);
    const urbanVolumes = [];
    const allVolumes = [];
    const skybridges = [];
    const sottoporteghi = [];
    const alleyCorridors = [];
    const alleySpots = [];

    // 1. Seed allVolumes with all 42 enterable NOCTURNE.BUILDINGS for exact clearance & skybridge anchoring
    for (let bi = 0; bi < BUILDINGS.length; bi++) {
      const b = BUILDINGS[bi];
      let topY = b.floorY + (b.interiorHeight || 4.0);
      if (b.kind === 'palazzo') {
        topY = b.floorY + b.interiorHeight + ((b.stories || 3) - 1) * 3.55;
      } else if (b.id === 'asylum_wing') {
        topY = b.floorY + b.interiorHeight + 3.8;
      } else if (b.id === 'campanile') {
        topY = b.floorY + 41.0;
      }
      allVolumes.push({
        id: b.id,
        cx: b.cx, cz: b.cz,
        hx: b.width * 0.5, hz: b.depth * 0.5,
        yaw: b.yaw + Math.PI, // pushBeveledBox frame
        y0: b.floorY, y1: topY,
        interiorHeight: b.interiorHeight || 0,
        isEnterable: true,
        kind: b.kind
      });
    }

    // 2. Precompute Tram 600-point polyline & existing NAV_GRAPH edges for bulletproof clearance
    const tramSamples = [];
    for (let i = 0; i < 600; i++) {
      const tp = getTramPose(i / 600);
      tramSamples.push([tp.x, tp.z, tp.y]);
    }

    const navNodeById = {};
    const navSegs = [];
    if (NS.NAV_GRAPH && Array.isArray(NS.NAV_GRAPH.nodes)) {
      for (let i = 0; i < NS.NAV_GRAPH.nodes.length; i++) {
        navNodeById[NS.NAV_GRAPH.nodes[i].id] = NS.NAV_GRAPH.nodes[i];
      }
      for (let i = 0; i < NS.NAV_GRAPH.edges.length; i++) {
        const a = navNodeById[NS.NAV_GRAPH.edges[i][0]];
        const b = navNodeById[NS.NAV_GRAPH.edges[i][1]];
        if (a && b) navSegs.push([a.x, a.z, b.x, b.z, a.id, b.id]);
      }
    }

    const walkerSegs = [];
    if (Array.isArray(NS.WALKER_LOOPS)) {
      for (let i = 0; i < NS.WALKER_LOOPS.length; i++) {
        const wps = NS.WALKER_LOOPS[i].waypoints || [];
        for (let j = 0; j < wps.length; j++) {
          const a = wps[j], b = wps[(j + 1) % wps.length];
          walkerSegs.push([a[0], a[1], b[0], b[1]]);
        }
      }
    }
    // Also mirror AMBIENT_SPECS patrol segments from src/npcs.js so urban blocks never block ambient citizens
    const ambientLoops = [
      [[-27.2, 32.0], [-24.5, 22.0], [-24.5, 6.0], [-27.2, 16.0]],
      [[-52.0, -34.0], [-53.2, -22.0], [-54.2, -14.0], [-51.5, -26.0]],
      [[-143.5, 153.2], [-140.2, 157.0], [-139.6, 149.2], [-143.2, 145.8]],
      [[-124.0, 155.0], [-118.0, 158.0], [-128.0, 159.5], [-133.5, 153.5]],
      [[-34.0, -142.0], [-27.5, -139.5], [-34.0, -136.0], [-40.5, -139.5]],
      [[76.0, -49.5], [84.5, -47.5], [76.0, -45.5], [67.5, -47.5]],
      [[4.5, -272.0], [4.5, -238.0], [-4.5, -238.0], [-4.5, -272.0]],
      [[48.0, -36.0], [52.0, 12.0], [48.0, 42.0], [46.0, -6.0]],
      [[176.0, 22.0], [198.0, 22.0], [198.0, 44.0], [176.0, 44.0]],
      [[-286.0, -42.0], [-286.0, -8.0], [-306.0, -8.0], [-306.0, -42.0]]
    ];
    for (let i = 0; i < ambientLoops.length; i++) {
      const wps = ambientLoops[i];
      for (let j = 0; j < wps.length; j++) {
        const a = wps[j], b = wps[(j + 1) % wps.length];
        walkerSegs.push([a[0], a[1], b[0], b[1]]);
      }
    }

    const existingCollCount = colliders.length;
    const existingObbCount = obbColliders.length;

    // 2D SAT oriented rectangle overlap test with optional inflation margin
    const obbsOverlap2D = (aCx, aCz, aHx, aHz, aYaw, bCx, bCz, bHx, bHz, bYaw, pad = 0.0) => {
      const dx = bCx - aCx, dz = bCz - aCz;
      const maxR = Math.hypot(aHx + pad, aHz + pad) + Math.hypot(bHx, bHz);
      if (dx * dx + dz * dz > maxR * maxR) return false;
      const ca = Math.cos(aYaw), sa = Math.sin(aYaw);
      const cb = Math.cos(bYaw), sb = Math.sin(bYaw);
      const axes = [
        [ca, sa], [-sa, ca],
        [cb, sb], [-sb, cb]
      ];
      const ahx = aHx + pad, ahz = aHz + pad;
      for (let i = 0; i < 4; i++) {
        const ax = axes[i][0], az = axes[i][1];
        const dist = Math.abs(dx * ax + dz * az);
        const rA = ahx * Math.abs(ca * ax + sa * az) + ahz * Math.abs(-sa * ax + ca * az);
        const rB = bHx * Math.abs(cb * ax + sb * az) + bHz * Math.abs(-sb * ax + cb * az);
        if (dist >= rA + rB) return false;
      }
      return true;
    };

    const pointToRectDist = (px, pz, cx, cz, hx, hz, yaw) => {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const dx = px - cx, dz = pz - cz;
      const lx = dx * c + dz * s, lz = -dx * s + dz * c;
      const ex = Math.max(0, Math.abs(lx) - hx);
      const ez = Math.max(0, Math.abs(lz) - hz);
      return Math.hypot(ex, ez);
    };

    const canPlaceUrbanBlock = (spec) => {
      const cx = spec.cx, cz = spec.cz, w = spec.w, d = spec.d, yaw = spec.yaw || 0.0;
      const hx = w * 0.5, hz = d * 0.5;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const samplePts = [
        [cx, cz],
        [cx + hx * c - hz * s, cz + hx * s + hz * c],
        [cx - hx * c - hz * s, cz - hx * s + hz * c],
        [cx + hx * c + hz * s, cz + hx * s - hz * c],
        [cx - hx * c + hz * s, cz - hx * s - hz * c],
        [cx + hx * c, cz + hx * s], [cx - hx * c, cz - hx * s],
        [cx - hz * s, cz + hz * c], [cx + hz * s, cz - hz * c]
      ];

      // 1. World bounds, sea water & terrain sanity (M2: Expanded ±755m urban bounds!)
      for (let i = 0; i < samplePts.length; i++) {
        const px = samplePts[i][0], pz = samplePts[i][1];
        if (Math.abs(px) > 755 || Math.abs(pz) > 755) return false;
        const h = getTerrainMeshHeight(px, pz);
        if (h < -0.08 || h > 5.5) return false; // Stay on flat urban terraces, never in sea/canal/steep cliff
        if (pz > seaEdgeZ(px) - 7.0) return false;
        // Grand Canal + both 6.5m stone quays
        if (pz > -775.0 && pz < 238.0) {
          const cc = canalCenterX(pz), chw = canalHalfWidth(pz);
          if (Math.abs(px - cc) < chw + QUAY_WIDTH + 0.55) return false;
        }
        // Keep North City Gate Checkpoint, Strada Nuova boulevard, Via Terraferma, Campo dell'Arsenale & Campo Santa Chiara clear!
        if (Math.abs(px) < 27.5 && pz < -303.0 && pz > -356.0) return false;
        if (Math.abs(px) < 8.8 && pz < -170.0 && pz > -338.0) return false;
        if (Math.abs(px) < 9.5 && pz <= -346.0 && pz > -474.0) return false;
        if (px > 184.0 && px < 232.0 && pz > 8.0 && pz < 32.0) return false;
        if (Math.hypot(px - 180.0, pz - 20.0) < 15.5) return false;
        if (px > -322.0 && px < -282.0 && pz > -42.0 && pz < -22.0) return false;
        // Keep all 4 canal bridge approaches & ramps clear
        for (let bi = 0; bi < BRIDGES.length; bi++) {
          const br = BRIDGES[bi];
          if (Math.abs(pz - br.z) < 8.8 && Math.abs(px - br.cx) < br.halfSpan + 10.5) return false;
        }
        // Round 8: Keep all 4 Venetian side-canals (Rii), their dry Fondamente & all 11 Ponti approaches clear!
        for (let ri = 0; ri < VENETIAN_RII.length; ri++) {
          const r = VENETIAN_RII[ri];
          const clearHalf = r.halfW + r.fondW + 0.35;
          if (r.dir === 'ew') {
            const xLo = r.mouthSide === 'max' ? (r.min - r.fondW - 0.35) : r.min;
            const xHi = r.mouthSide === 'min' ? (r.max + r.fondW + 0.35) : r.max;
            if (px >= xLo && px <= xHi && Math.abs(pz - r.coord) < clearHalf) return false;
          } else {
            const zLo = r.min - r.fondW - 0.35;
            const zHi = r.max;
            if (pz >= zLo && pz <= zHi && Math.abs(px - r.coord) < clearHalf) return false;
          }
        }
        for (let bi = 0; bi < RIO_BRIDGES.length; bi++) {
          const br = RIO_BRIDGES[bi];
          const along = br.dir === 'ns' ? Math.abs(pz - br.cz) : Math.abs(px - br.cx);
          const across = br.dir === 'ns' ? Math.abs(px - br.cx) : Math.abs(pz - br.cz);
          if (along < br.halfSpan + 1.8 && across < br.halfWidth + 1.2) return false;
        }
        // Monumental open Grand Piazza San Marco & Cathedral/Campanile square
        if (!spec.isProcuratie && Math.abs(px) < 51.0 && pz > -56.5 && pz < 71.5) return false;
        if (px > -43.5 && px < 43.5 && pz > -104.5 && pz < -42.0) return false;
        // Chopin Rotunda + Parterre Garden
        if (Math.hypot(px - PIANO_SPEC.cx, pz - PIANO_SPEC.cz) < 34.5) return false;
        // Black Conservatory + Sunken Sculpture Garden + FULL Botanical Pergola + East rose beds & benches!
        if (px > -72.0 && px < -28.0 && pz > -285.0 && pz < -223.0) return false;
        if (px > -62.0 && px < -27.2 && pz > -238.0 && pz < -92.0) return false;
        // Abbey Courtyard + Approach
        if (Math.hypot(px + 283.0, pz + 210.0) < 15.2) return false;
        if (Math.hypot(px + 246.0, pz + 210.0) < 6.2) return false;
        // Harbor Wharf, Tram Station & Breakwater Causeway
        if (px > -268.0 && px < -128.0 && pz > 256.0) return false;
        // Dark Whispering Woods clearing & tree grove
        if (Math.hypot(px - 245.0, pz - 185.0) < 74.0) return false;
        // Elysium Cemetery & Via Sacra Hillside Road
        if (Math.hypot(px - 340.0, pz + 330.0) < 60.0) return false;
        if (viaSacraInfo(px, pz).dist < 9.5) return false;
      }

      // 2. Tram swept envelope clearance (including overhead barbacani allowance + traction poles!)
      const tramPad = spec.overhang ? 4.45 : 3.95;
      for (let ti = 0; ti < tramSamples.length; ti++) {
        const tp = tramSamples[ti];
        if (pointToRectDist(tp[0], tp[1], cx, cz, hx, hz, yaw) < tramPad) return false;
      }

      // 3. All 42 enterable BUILDINGS + front doorway/window apron clearance!
      if (!spec.isProcuratie) {
        for (let bi = 0; bi < BUILDINGS.length; bi++) {
          const b = BUILDINGS[bi];
          const bYaw = b.yaw + Math.PI;
          const bPad = spec.tightPalazzo ? 0.65 : 1.15;
          if (obbsOverlap2D(cx, cz, hx, hz, yaw, b.cx, b.cz, b.width * 0.5, b.depth * 0.5, bYaw, bPad)) return false;
          // Front door + shopfront window apron (+lz in building local coords!)
          const apronD = b.hasPortico ? 6.6 : 4.2;
          const aP = buildingLocalToWorld(b, 0.0, 0.0, b.depth * 0.5 + apronD * 0.5);
          if (obbsOverlap2D(cx, cz, hx, hz, yaw, aP[0], aP[2], b.width * 0.5 + 0.5, apronD * 0.5, bYaw, 0.4)) return false;
          // Rear L-wing footprint on even palazzos (excluding canal-north canyon & noRearWing palazzos)
          if (b.kind === 'palazzo' && (bi % 2 === 0) && !b.noRearWing && b.id !== 'palazzo_16' && b.id !== 'palazzo_14' && b.id !== 'palazzo_12') {
            const wSide = (bi % 4 === 0) ? -1 : 1;
            const wP = buildingLocalToWorld(b, wSide * (b.width * 0.5 - 2.5), 0.0, -b.depth * 0.5 - 1.9);
            if (obbsOverlap2D(cx, cz, hx, hz, yaw, wP[0], wP[2], 2.9, 2.3, bYaw, 0.5)) return false;
          }
        }
      }

      // 4. Existing urbanVolumes (zero overlap!)
      const selfPad = spec.minGap !== undefined ? spec.minGap : 0.35;
      for (let ui = 0; ui < urbanVolumes.length; ui++) {
        const u = urbanVolumes[ui];
        if (obbsOverlap2D(cx, cz, hx, hz, yaw, u.cx, u.cz, u.hx, u.hz, u.yaw, selfPad)) return false;
      }

      // 5. Existing streetlamps, trees, benches, bollards, landmarks, checkpoints & cast anchors
      if (!spec.isProcuratie) {
        for (let ci = 0; ci < existingCollCount; ci++) {
          const co = colliders[ci];
          if (!co) continue;
          if (pointToRectDist(co.x, co.z, cx, cz, hx, hz, yaw) < (co.r || 0.4) + 0.45) return false;
        }
        for (let oi = 0; oi < existingObbCount; oi++) {
          const ob = obbColliders[oi];
          if (!ob) continue;
          if (obbsOverlap2D(cx, cz, hx, hz, yaw, ob.cx, ob.cz, ob.hx, ob.hz, ob.yaw || 0, 0.45)) return false;
        }
        // Protect NAV_GRAPH main corridors (unless this block is a walk-through sottoportego straddling the lane!)
        if (!spec.sottoportego && !spec.skipNavCheck) {
          for (let ni = 0; ni < navSegs.length; ni++) {
            const sg = navSegs[ni];
            const mx = 0.5 * (sg[0] + sg[2]), mz = 0.5 * (sg[1] + sg[3]);
            const sLen = Math.hypot(sg[2] - sg[0], sg[3] - sg[1]);
            const steps = Math.max(2, Math.ceil(sLen / 3.2));
            if (Math.hypot(cx - mx, cz - mz) > sLen * 0.5 + Math.hypot(hx, hz) + 3.0) continue;
            for (let k = 0; k <= steps; k++) {
              const t = k / steps;
              const sx = sg[0] + (sg[2] - sg[0]) * t, sz = sg[1] + (sg[3] - sg[1]) * t;
              if (pointToRectDist(sx, sz, cx, cz, hx, hz, yaw) < 1.95) return false;
            }
          }
        }
        for (let wi = 0; wi < walkerSegs.length; wi++) {
          const sg = walkerSegs[wi];
          const sLen = Math.hypot(sg[2] - sg[0], sg[3] - sg[1]);
          const steps = Math.max(2, Math.ceil(sLen / 3.5));
          for (let k = 0; k <= steps; k++) {
            const t = k / steps;
            const sx = sg[0] + (sg[2] - sg[0]) * t, sz = sg[1] + (sg[3] - sg[1]) * t;
            if (pointToRectDist(sx, sz, cx, cz, hx, hz, yaw) < 1.85) return false;
          }
        }
        // Protect LANDMARKS, CHAPTER_CHECKPOINTS, CAST_ANCHORS & (-90,-92) hero alley center!
        if (pointToRectDist(-90.0, -92.0, cx, cz, hx, hz, yaw) < 1.85) return false;
        const lms = NS.LANDMARKS || [];
        for (let li = 0; li < lms.length; li++) {
          if (pointToRectDist(lms[li].x, lms[li].z, cx, cz, hx, hz, yaw) < 3.5) return false;
        }
        for (const ck of Object.values(NS.CHAPTER_CHECKPOINTS || {})) {
          if (pointToRectDist(ck.x, ck.z, cx, cz, hx, hz, yaw) < 3.0) return false;
        }
      }

      return true;
    };

    // 3. Round 10 Photoreal Lived-In Venetian Intonaco Tenement & Sottoportego Sculptor
    // Desaturated mineral Venetian plaster & clay-brick pigments so scanned Poly Haven L19/L16/L2 maps read photoreal!
    const wallTints = [
      [0.64, 0.44, 0.36], // 0: Weathered Venetian terracotta-sienna
      [0.68, 0.58, 0.42], // 1: Warm Venetian ochre-ochra
      [0.60, 0.42, 0.42], // 2: Faded Rosso Veneziano dusty rose
      [0.62, 0.60, 0.56], // 3: Aged Istrian limestone-ivory
      [0.64, 0.46, 0.40], // 4: Weathered Venetian red clay brick (natural tint over scanned L16!)
      [0.64, 0.50, 0.38], // 5: Burnt sienna-amber intonaco
      [0.48, 0.53, 0.51]  // 6: Sea-mist Venetian sage-slate
    ];
    const upperStuccoTints = [
      [0.68, 0.48, 0.39],
      [0.72, 0.61, 0.45],
      [0.64, 0.45, 0.45],
      [0.66, 0.64, 0.59],
      [0.68, 0.49, 0.42],
      [0.68, 0.53, 0.41],
      [0.52, 0.56, 0.54]
    ];
    const shutterTints = [
      [0.18, 0.32, 0.25], // Weathered Venetian emerald
      [0.20, 0.28, 0.34], // Muted Adriatic slate-teal
      [0.36, 0.19, 0.19], // Aged Venetian oxblood
      [0.24, 0.30, 0.22]  // Weathered lagoon olive
    ];
    const awningPairs = [
      [[0.52, 0.18, 0.19], [0.76, 0.72, 0.64]], // Weathered Venetian crimson & linen
      [[0.18, 0.31, 0.23], [0.76, 0.73, 0.65]], // Muted pine green & ecru
      [[0.18, 0.24, 0.36], [0.72, 0.62, 0.38]], // Aged Adriatic navy & ochre
      [[0.50, 0.28, 0.20], [0.75, 0.70, 0.60]]  // Weathered terracotta & parchment
    ];

    const emitGothicTenement = (spec) => {
      const cx = spec.cx, cz = spec.cz, w = spec.w, d = spec.d, yaw = spec.yaw || 0.0;
      const hx = w * 0.5, hz = d * 0.5;
      const blockIdx = urbanVolumes.length;
      const stories = spec.stories || (3 + ((rand() * 3) | 0)); // 3..5 stories (13m..22.5m!)
      const gfH = spec.sottoportego ? (spec.sottoportego.height || 3.78) : (3.92 + (blockIdx % 3) * 0.14);
      const floorH = 3.38 + ((blockIdx * 7) % 5) * 0.09; // Organic varied story heights!
      // Subtle aged Venetian cornice-height micro-variation (±0.38m) & upper masonry settlement offset (±0.06m)!
      const heightVar = (((blockIdx * 11) % 7) - 3) * 0.125;
      const totalH = Math.max(gfH + 3.2, gfH + (stories - 1) * floorH + heightVar);
      const baseY = getTerrainMeshHeight(cx, cz);
      const c = Math.cos(yaw), s = Math.sin(yaw);
      let uOffX = 0.0, uOffZ = 0.0;
      const P = (lx, ly, lz) => [cx + (lx + uOffX) * c - (lz + uOffZ) * s, baseY + ly, cz + (lx + uOffX) * s + (lz + uOffZ) * c];
      const qT = (a, b, cc, dd, layer, ao0, ao1, ao2, ao3, cr, cg, cb, em = 0.0, uvS = 0.45) => {
        const p0 = P(a[0], a[1], a[2]), p1 = P(b[0], b[1], b[2]), p2 = P(cc[0], cc[1], cc[2]), p3 = P(dd[0], dd[1], dd[2]);
        mb.pushQuad(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2],
          layer, ao0, ao1, ao2, ao3, cr, cg, cb, em, uvS);
      };

      const rawPal = spec.palIdx !== undefined ? spec.palIdx : ((blockIdx * 3 + ((rand() * 7) | 0)) % wallTints.length);
      const palIdx = ((rawPal + ((blockIdx & 1) ? 2 : 0)) % wallTints.length);
      const gt = palIdx === 6 ? [0.76, 0.84, 0.87] : wallTints[palIdx];
      const useBrick = (palIdx === 4);
      const useStone = (palIdx === 3 || spec.useStucco === false);
      const useTeal = (palIdx === 6);
      const gfLayer = useBrick ? 16 : (useStone ? 29 : (useTeal ? 30 : 19));
      const upLayer = useBrick ? 16 : (useStone ? 29 : (useTeal ? 30 : 19));
      const ut = useTeal ? [0.78, 0.86, 0.88] : upperStuccoTints[palIdx];
      const istrian = [0.64, 0.62, 0.58];
      const mossPlinth = [0.32, 0.39, 0.33];
      const shtCol = shutterTints[(blockIdx + palIdx) % shutterTints.length];
      const roofStyle = spec.roofStyle !== undefined ? spec.roofStyle : ((rand() * 4) | 0);
      // All Venetian tenement roofs use scanned Coppi Clay Tiles (L2) with weathered terracotta/mossy variation!
      const roofTintPal = [
        [0.92, 0.80, 0.70],
        [0.82, 0.72, 0.64],
        [0.72, 0.74, 0.68],
        [0.86, 0.70, 0.60]
      ][(blockIdx + palIdx) % 4];
      const mr = roofTintPal[0] * (0.94 + rand() * 0.10);
      const mg = roofTintPal[1] * (0.94 + rand() * 0.10);
      const mbC = roofTintPal[2] * (0.94 + rand() * 0.10);

      // A. Ground Floor: 1.25m Damp Mossy Istrian-Stone Acqua Alta Plinth + Venetian Intonaco/Brick Base OR Sottoportego!
      if (spec.sottoportego) {
        const tun = spec.sottoportego;
        const axis = tun.axis === 'x' ? 'x' : 'z';
        const tunW = clamp(tun.width || 3.55, 3.25, (axis === 'z' ? w : d) - 2.6);
        const htw = tunW * 0.5;
        if (axis === 'z') {
          const pierW = (w - tunW) * 0.5;
          for (const side of [-1, 1]) {
            const pcx = side * (htw + pierW * 0.5);
            const wp = P(pcx, -0.42, 0);
            mb._pushSharpBox(wp[0], wp[1], wp[2], pierW + 0.06, 1.67, d + 0.06, yaw, 1, 0.22, 0.56, mossPlinth[0], mossPlinth[1], mossPlinth[2], 0.0, 0.34, true);
            mb._pushSharpBox(wp[0], baseY + 1.26, wp[2], pierW, gfH - 1.24, d, yaw, gfLayer, 0.40, 0.76, gt[0], gt[1], gt[2], 0.0, 0.34, true);
            obbColliders.push({ cx: wp[0], cz: wp[2], hx: pierW * 0.5, hz: hz, yaw, y0: baseY - 0.5, y1: baseY + gfH + 0.2 });
          }
          qT([-htw, gfH - 0.04, -hz], [htw, gfH - 0.04, -hz], [htw, gfH - 0.04, hz], [-htw, gfH - 0.04, hz], 1, 0.20, 0.20, 0.20, 0.20, istrian[0] * 0.65, istrian[1] * 0.65, istrian[2] * 0.68, 0.0, 0.38);
          for (const rz of [-hz + 0.28, 0.0, hz - 0.28]) {
            const aPts = [], aRads = [];
            for (let si = 0; si <= 6; si++) {
              const ang = Math.PI * (1.0 - si / 6);
              aPts.push(P(Math.cos(ang) * (htw - 0.08), gfH - 1.05 + Math.sin(ang) * 0.96, rz));
              aRads.push(0.16);
            }
            mb.pushTube(aPts, aRads, 4, 1, 0.30, 0.64, istrian[0], istrian[1], istrian[2], 0.0, false);
          }
        } else {
          const pierD = (d - tunW) * 0.5;
          for (const side of [-1, 1]) {
            const pcz = side * (htw + pierD * 0.5);
            const wp = P(0, -0.42, pcz);
            mb._pushSharpBox(wp[0], wp[1], wp[2], w + 0.06, 1.67, pierD + 0.06, yaw, 1, 0.22, 0.56, mossPlinth[0], mossPlinth[1], mossPlinth[2], 0.0, 0.34, true);
            mb._pushSharpBox(wp[0], baseY + 1.26, wp[2], w, gfH - 1.24, pierD, yaw, gfLayer, 0.40, 0.76, gt[0], gt[1], gt[2], 0.0, 0.34, true);
            obbColliders.push({ cx: wp[0], cz: wp[2], hx: hx, hz: pierD * 0.5, yaw, y0: baseY - 0.5, y1: baseY + gfH + 0.2 });
          }
          qT([-hx, gfH - 0.04, -htw], [hx, gfH - 0.04, -htw], [hx, gfH - 0.04, htw], [-hx, gfH - 0.04, htw], 1, 0.20, 0.20, 0.20, 0.20, istrian[0] * 0.65, istrian[1] * 0.65, istrian[2] * 0.68, 0.0, 0.38);
          for (const rx of [-hx + 0.28, 0.0, hx - 0.28]) {
            const aPts = [], aRads = [];
            for (let si = 0; si <= 6; si++) {
              const ang = Math.PI * (1.0 - si / 6);
              aPts.push(P(rx, gfH - 1.05 + Math.sin(ang) * 0.96, Math.cos(ang) * (htw - 0.08)));
              aRads.push(0.16);
            }
            mb.pushTube(aPts, aRads, 4, 1, 0.30, 0.64, istrian[0], istrian[1], istrian[2], 0.0, false);
          }
        }
        obbColliders.push({ cx, cz, hx, hz, yaw, y0: baseY + gfH - 0.08, y1: baseY + totalH });
        const lP = P(0, gfH - 0.55, 0);
        if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
          mb.emitBakedProp('lantern_hanging', lP[0], lP[1] - 0.25, lP[2], -yaw, 0.76, 0.76, 0.76, 26, [0.16, 0.17, 0.20], 1.0, 0.0);
          mb.pushLathe(lP[0], lP[1] - 0.11, lP[2], [
            [0.035, 0.0, 0.90], [0.068, 0.08, 0.98], [0.060, 0.18, 0.98], [0.030, 0.23, 0.90]
          ], 8, 15, 1.0, 0.70, 0.26, 2.75, true);
        } else {
          mb.pushTube([P(0, gfH - 0.04, 0), P(0, gfH - 0.30, 0)], [0.018, 0.018], 5, 4, 0.40, 0.65, 0.16, 0.18, 0.22, 0.0, false);
          mb.pushWarmLanternHead(lP[0], lP[1] - 0.30, lP[2], 0.28, 0.11, 2.75, true, true);
        }
        if (lights.length < 180) {
          lights.push({ x: lP[0], y: lP[1] - 0.18, z: lP[2], r: 1.0, g: 0.64, b: 0.25, radius: 12.5 });
        }
        sottoporteghi.push({
          id: spec.id || ('sotto_' + sottoporteghi.length),
          name: tun.name || '拱廊石窟暗道',
          x: cx, y: baseY, z: cz,
          yaw: axis === 'z' ? yaw : (yaw + Math.PI * 0.5),
          width: tunW, height: gfH, length: axis === 'z' ? d : w
        });
      } else {
        // 1.25m Damp Mossy Istrian-Stone Acqua Alta Water-Plinth + Water-Table Cap + Warm Plaster/Brick Ground Story!
        mb._pushSharpBox(cx, baseY - 0.42, cz, w + 0.08, 1.67, d + 0.08, yaw, 1, 0.22, 0.56, mossPlinth[0], mossPlinth[1], mossPlinth[2], 0.0, 0.34, true);
        mb._pushSharpBox(cx, baseY + 1.255, cz, w + 0.15, 0.09, d + 0.15, yaw, 1, 0.56, 0.86, istrian[0], istrian[1], istrian[2], 0.0, 0.40, false);
        mb._pushSharpBox(cx, baseY + 1.35, cz, w, gfH - 1.33, d, yaw, gfLayer, 0.44, 0.78, gt[0], gt[1], gt[2], 0.0, 0.34, true);
        obbColliders.push({ cx, cz, hx, hz, yaw, y0: baseY - 0.5, y1: baseY + totalH });

        // Rusticated Istrian Corner Quoins on alternating buildings (crisp Venetian palazzo edge craft!)
        if (blockIdx % 2 === 0) {
          for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
              for (let qi = 0; qi < 2; qi++) {
                const qy = 1.60 + qi * 1.05;
                if (qy + 0.45 > gfH - 0.15) break;
                const qLongX = (qi % 2 === 0);
                const qp = P(sx * (hx - (qLongX ? 0.22 : 0.10)), qy, sz * (hz - (qLongX ? 0.10 : 0.22)));
                mb._pushSharpBox(qp[0], qp[1], qp[2], qLongX ? 0.54 : 0.30, 0.40, qLongX ? 0.30 : 0.54, yaw, 29, 0.48, 0.84, istrian[0], istrian[1], istrian[2], 0.0, 0.44, true);
              }
            }
          }
        }

        // Rich Ground-Floor Venetian Street Life (ZERO blank ground walls!) on primary street / Fondamenta faces!
        const emitGroundStreetLife = (faceDir, variantSeed) => {
          const isX = (faceDir === '+x' || faceDir === '-x');
          const sign = (faceDir === '+x' || faceDir === '+z') ? 1 : -1;
          const span = isX ? d : w;
          const faceDist = isX ? hx : hz;
          const fYaw = isX ? (yaw + (sign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5)) : (yaw + (sign > 0 ? 0.0 : Math.PI));
          // Local face helper: (u along face right, y up from baseY, out > 0 outward from wall!)
          const FP = (u, y, out) => isX
            ? P(sign * (faceDist + out), y, -sign * u)
            : P(sign * u, y, sign * (faceDist + out));
          const fq = (u0, y0, u1, y1, out, layer, aoB, aoT, cr, cg, cb, em, uvS = 0.72) => {
            const p0 = FP(u0, y0, out), p1 = FP(u1, y0, out), p2 = FP(u1, y1, out), p3 = FP(u0, y1, out);
            mb.pushQuad(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2],
              layer, aoB, aoB, aoT, aoT, cr, cg, cb, em, uvS);
          };

          // 1) Carved Istrian-Stone Arched House Portal (recessed dark studded-oak door L14, stone step & glowing fanlight!)
          const doorU = -span * 0.24;
          const dHalf = 0.62;
          const stP = FP(doorU, 0.0, 0.16);
          mb._pushSharpBox(stP[0], stP[1], stP[2], 1.50, 0.17, 0.30, fYaw, 1, 0.44, 0.86, istrian[0], istrian[1], istrian[2], 0.0, 0.44, true);
          for (const js of [-1, 1]) {
            const jP = FP(doorU + js * (dHalf + 0.07), 0.17, 0.065);
            mb._pushSharpBox(jP[0], jP[1], jP[2], 0.15, 2.02, 0.11, fYaw, 1, 0.48, 0.86, istrian[0], istrian[1], istrian[2], 0.0, 0.44, true);
          }
          // Stepped carved stone portal lintel, fanlight hood & sculpted Istrian keystone crown!
          const lhP = FP(doorU, 2.19, 0.08);
          mb._pushSharpBox(lhP[0], lhP[1], lhP[2], 1.62, 0.18, 0.15, fYaw, 1, 0.54, 0.90, istrian[0] * 1.04, istrian[1] * 1.04, istrian[2] * 1.04, 0.0, 0.44, false);
          const ksP = FP(doorU, 2.26, 0.105);
          mb._pushSharpBox(ksP[0], ksP[1], ksP[2], 0.24, 0.30, 0.14, fYaw, 1, 0.64, 0.96, 0.90, 0.88, 0.82, 0.0, 0.50, false);
          // Dark oak studded door leaf (strictly proud +0.055m of mossy plinth +0.04m -> 0 z-fight!)
          fq(doorU - dHalf, 0.17, doorU + dHalf, 1.98, 0.055, 14, 0.44, 0.72, 0.34, 0.24, 0.18, 0.0, 0.625);
          // Photoreal transom fanlight above door (~33% dimly lit, em <= 0.25, else dark reflective glass!)
          {
            const trLit = (variantSeed % 3 === 0);
            const t0 = FP(doorU - dHalf + 0.06, 2.00, 0.058), t1 = FP(doorU + dHalf - 0.06, 2.00, 0.058);
            const t2 = FP(doorU + dHalf - 0.06, 2.17, 0.058), t3 = FP(doorU - dHalf + 0.06, 2.17, 0.058);
            mb.pushWindowQuad(t0[0], t0[1], t0[2], t1[0], t1[1], t1[2], t2[0], t2[1], t2[2], t3[0], t3[1], t3[2], 3100 + variantSeed * 7, trLit, 0.25, 0.95, 0.74, 0.44);
          }
          // Brass door knocker/handle glint
          const kP = FP(doorU + 0.36, 1.08, 0.078);
          mb._pushSharpBox(kP[0], kP[1], kP[2], 0.05, 0.16, 0.035, fYaw, 11, 0.72, 0.96, 0.90, 0.72, 0.32, 0.08, 1.0, false);

          // 2) Warm Glowing Bacaro / Osteria / Mask-Shop / Bakery Shopfront OR Barred Venetian Inferriata Window!
          if (span >= 7.6) {
            const shopU = span * 0.20;
            const isShop = ((variantSeed % 4) !== 3);
            if (isShop) {
              const sHalf = 1.06;
              // Photoreal Bacaro/Osteria vitrine window (~30% open late-night warm dim room em <= 0.32, ~70% dark reflective night glass!)
              const shopLit = (variantSeed % 5 < 2);
              const shopEm = shopLit ? (0.26 + (variantSeed % 2) * 0.07) : 0.0;
              const s0 = FP(shopU - sHalf, 0.96, 0.055), s1 = FP(shopU + sHalf, 0.96, 0.055);
              const s2 = FP(shopU + sHalf, 2.66, 0.055), s3 = FP(shopU - sHalf, 2.66, 0.055);
              mb.pushWindowQuad(s0[0], s0[1], s0[2], s1[0], s1[1], s1[2], s2[0], s2[1], s2[2], s3[0], s3[1], s3[2], 3400 + variantSeed * 11, shopLit, shopEm, 0.96, 0.75, 0.43);
              // Dark walnut shopfront surround mullions & sill
              const silP = FP(shopU, 0.84, 0.09);
              mb._pushSharpBox(silP[0], silP[1], silP[2], sHalf * 2.0 + 0.24, 0.12, 0.16, fYaw, 1, 0.46, 0.84, istrian[0], istrian[1], istrian[2], 0.0, 0.44, true);
              for (const ms of [-sHalf - 0.06, 0.0, sHalf + 0.06]) {
                const mP = FP(shopU + ms, 0.96, 0.072);
                mb._pushSharpBox(mP[0], mP[1], mP[2], 0.10, 1.72, 0.055, fYaw, 6, 0.42, 0.76, 0.22, 0.15, 0.11, 0.0, 0.8, true);
              }
              // Round 10.1: Architectural Venetian Shopfront Header — dark oiled-walnut fascia + projecting carved Istrian stone drip-cornice & end corbels (ZERO red damask strip along alley walls!)
              const fasP = FP(shopU, 2.685, 0.105);
              mb._pushSharpBox(fasP[0], fasP[1], fasP[2], sHalf * 2.0 + 0.32, 0.20, 0.14, fYaw, 6, 0.44, 0.78, 0.22, 0.15, 0.11, 0.0, 0.75, false);
              const hoodP = FP(shopU, 2.89, 0.18);
              mb._pushSharpBox(hoodP[0], hoodP[1], hoodP[2], sHalf * 2.0 + 0.44, 0.12, 0.30, fYaw, 1, 0.48, 0.84, istrian[0] * 0.94, istrian[1] * 0.94, istrian[2] * 0.96, 0.0, 0.44, false);
              for (const cs of [-1, 1]) {
                const cbP = FP(shopU + cs * (sHalf + 0.15), 2.54, 0.13);
                mb._pushSharpBox(cbP[0], cbP[1], cbP[2], 0.12, 0.345, 0.20, fYaw, 1, 0.42, 0.80, istrian[0] * 0.90, istrian[1] * 0.90, istrian[2] * 0.92, 0.0, 0.48, false);
              }
              // Projecting Wrought-Iron Hanging Tavern / Shop Sign (y = 3.22..3.52, clear above heads!)
              if (variantSeed % 2 === 0) {
                const sgU = shopU - sHalf - 0.38;
                mb.pushTube([FP(sgU, 3.44, 0.02), FP(sgU, 3.44, 0.66)], [0.022, 0.020], 4, 4, 0.50, 0.80, 0.14, 0.16, 0.20, 0.0, false);
                const sbP = FP(sgU, 3.04, 0.38);
                mb._pushSharpBox(sbP[0], sbP[1], sbP[2], 0.045, 0.36, 0.46, fYaw, 11, 0.56, 0.86, 0.58, 0.44, 0.22, 0.06, 0.9, false);
              }
              // Lived-in street-side prop tucked flush 0.28m against wall (oak wine cask OR menu chalkboard!)
              const propU = shopU + sHalf + 0.36;
              if (Math.abs(propU) < span * 0.45) {
                if (variantSeed % 2 === 0) {
                  const bp = FP(propU, 0.0, 0.26);
                  mb.pushLathe(bp[0], bp[1], bp[2], [[0.20, 0.0, 0.34], [0.24, 0.36, 0.72], [0.20, 0.72, 0.84], [0.02, 0.73, 0.78]], 7, 6, 0.36, 0.24, 0.16, 0.0, true);
                } else {
                  const mp = FP(propU, 0.02, 0.20);
                  mb._pushSharpBox(mp[0], mp[1], mp[2], 0.48, 0.92, 0.08, fYaw, 6, 0.42, 0.78, 0.20, 0.15, 0.12, 0.0, 0.85, true);
                  fq(propU - 0.18, 0.28, propU + 0.18, 0.84, 0.25, 4, 0.52, 0.74, 0.14, 0.16, 0.18, 0.0, 0.9);
                }
              }
            } else {
              // Artisan Ground-Floor Barred Venetian Belly-Grille (Inferriata) Window (~20% dimly lit, em <= 0.22)!
              const wH = 0.68;
              const infLit = (variantSeed % 5 === 0);
              const i0 = FP(shopU - wH, 1.38, 0.048), i1 = FP(shopU + wH, 1.38, 0.048);
              const i2 = FP(shopU + wH, 2.74, 0.048), i3 = FP(shopU - wH, 2.74, 0.048);
              mb.pushWindowQuad(i0[0], i0[1], i0[2], i1[0], i1[1], i1[2], i2[0], i2[1], i2[2], i3[0], i3[1], i3[2], 3700 + variantSeed * 13, infLit, 0.20, 0.90, 0.72, 0.46);
              const silP = FP(shopU, 1.26, 0.08);
              mb._pushSharpBox(silP[0], silP[1], silP[2], wH * 2.0 + 0.24, 0.12, 0.16, fYaw, 1, 0.44, 0.82, istrian[0], istrian[1], istrian[2], 0.0, 0.44, true);
              for (let bi = -2; bi <= 2; bi++) {
                const bu = shopU + bi * 0.28;
                mb.pushTube([FP(bu, 1.38, 0.08), FP(bu, 1.72, 0.22), FP(bu, 2.72, 0.08)], [0.016, 0.016, 0.016], 4, 4, 0.48, 0.78, 0.14, 0.16, 0.20, 0.0, false);
              }
            }
          }

          // 3) Corner Capitello Votive Wall-Shrine (arched stone niche + glowing votive candle on ~30% of blocks!)
          if ((variantSeed % 3 === 0) && sign > 0) {
            const cu = span * 0.42;
            const cP = FP(cu, 2.18, 0.12);
            mb._pushSharpBox(cP[0], cP[1], cP[2], 0.44, 0.09, 0.24, fYaw, 1, 0.46, 0.84, istrian[0], istrian[1], istrian[2], 0.0, 0.5, false);
            const nP = FP(cu, 2.27, 0.10);
            mb._pushSharpBox(nP[0], nP[1], nP[2], 0.36, 0.54, 0.18, fYaw, 1, 0.42, 0.80, istrian[0] * 0.92, istrian[1] * 0.92, istrian[2] * 0.92, 0.0, 0.5, true);
            const flP = FP(cu, 2.34, 0.21);
            mb.pushLathe(flP[0], flP[1], flP[2], [[0.035, 0, 0.90], [0.045, 0.09, 1.0], [0.012, 0.19, 1.0]], 10, 15, 1.0, 0.68, 0.22, 2.8, true);
          }
        };

        // Always dress the 2 primary opposing street/Fondamenta faces so ZERO ground walls look bare!
        const primaryEW = (spec.streetAxis === 'z') || (spec.streetAxis !== 'x' && w >= d);
        if (primaryEW) {
          emitGroundStreetLife('+z', blockIdx * 3 + 1);
          emitGroundStreetLife('-z', blockIdx * 3 + 2);
        } else {
          emitGroundStreetLife('+x', blockIdx * 3 + 1);
          emitGroundStreetLife('-x', blockIdx * 3 + 2);
        }
      }

      // B. Molded Istrian Stone Stringcourse + Overhanging Venetian Barbacani Upper Stories (+0.48m cantilever!)
      const ovX = (spec.overhang === 'x' || spec.overhang === 'both') ? 0.48 : 0.0;
      const ovZ = (spec.overhang === 'z' || spec.overhang === 'both') ? 0.48 : 0.0;
      const upW = w + ovX * 2.0, upD = d + ovZ * 2.0;
      const upHx = upW * 0.5, upHz = upD * 0.5;

      // Ground-to-upper Istrian stone stringcourse molding
      mb._pushSharpBox(cx, baseY + gfH + 0.01, cz, w + 0.30, 0.22, d + 0.30, yaw, 1, 0.36, 0.78, istrian[0], istrian[1], istrian[2], 0.0, 0.36, false);

      // Carved dark timber barbacani cantilever corbel beams under overhanging upper floors!
      if (ovX > 0.1) {
        const nCorb = Math.max(2, Math.floor(d / 3.8));
        for (let ci = 0; ci < nCorb; ci++) {
          const czL = mix(-hz + 1.0, hz - 1.0, nCorb === 1 ? 0.5 : ci / (nCorb - 1));
          for (const side of [-1, 1]) {
            const cp = P(side * (hx + ovX * 0.45), gfH - 0.28, czL);
            mb._pushSharpBox(cp[0], cp[1], cp[2], ovX + 0.22, 0.48, 0.24, yaw, 6, 0.26, 0.58, 0.24, 0.18, 0.14, 0.0, 0.6, true);
          }
        }
      }
      if (ovZ > 0.1) {
        const nCorb = Math.max(2, Math.floor(w / 3.8));
        for (let ci = 0; ci < nCorb; ci++) {
          const cxL = mix(-hx + 1.0, hx - 1.0, nCorb === 1 ? 0.5 : ci / (nCorb - 1));
          for (const side of [-1, 1]) {
            const cp = P(cxL, gfH - 0.28, side * (hz + ovZ * 0.45));
            mb._pushSharpBox(cp[0], cp[1], cp[2], 0.24, 0.48, ovZ + 0.22, yaw, 6, 0.26, 0.58, 0.24, 0.18, 0.14, 0.0, 0.6, true);
          }
        }
      }

      // Upper stories Venetian plaster/brick volume with subtle aged subsidence lean (±0.06m) & varied eaves cornice!
      const leanX = (((blockIdx * 17) % 9) - 4) * 0.015;
      const leanZ = (((blockIdx * 23) % 9) - 4) * 0.015;
      uOffX = leanX;
      uOffZ = leanZ;
      const upCx = cx + leanX * c - leanZ * s;
      const upCz = cz + leanX * s + leanZ * c;
      const upY0 = baseY + gfH + 0.23;
      const upH = totalH - gfH - 0.23;
      mb._pushSharpBox(upCx, upY0, upCz, upW, upH, upD, yaw, upLayer, 0.44, 0.80, ut[0], ut[1], ut[2], 0.0, 0.40, !(ovX > 0.1 || ovZ > 0.1));

      // Subtle Spalled Exposed Red-Brick Plaster Patches (L16) on Venetian Intonaco upper facades!
      if (upLayer === 19) {
        const pyPatch = gfH + 0.65 + (blockIdx % 2) * floorH;
        const pxOff = ((blockIdx % 3) - 1) * 1.4;
        const pzF = upHz + 0.018;
        qT([pxOff - 0.75, pyPatch, pzF], [pxOff + 0.75, pyPatch, pzF], [pxOff + 0.62, pyPatch + 1.15, pzF], [pxOff - 0.68, pyPatch + 1.05, pzF], 16, 0.46, 0.48, 0.66, 0.64, 0.62, 0.36, 0.28, 0.0, 0.74);
        const pxF = upHx + 0.018;
        qT([pxF, pyPatch + 0.4, pxOff + 0.65], [pxF, pyPatch + 0.4, pxOff - 0.65], [pxF, pyPatch + 1.45, pxOff - 0.58], [pxF, pyPatch + 1.38, pxOff + 0.58], 16, 0.46, 0.48, 0.66, 0.64, 0.62, 0.36, 0.28, 0.0, 0.74);
      }

      // Mid-level Istrian stone belt course on tall 4-5 story blocks + multi-tier projecting eaves cornice!
      const corniceH = 0.24 + (blockIdx % 4) * 0.08;
      const corniceOv = 0.44 + ((blockIdx * 5) % 4) * 0.10;
      if (stories >= 4) {
        mb._pushSharpBox(upCx, baseY + gfH + floorH * 2.0, upCz, upW + 0.24, 0.18, upD + 0.24, yaw, 1, 0.40, 0.74, istrian[0] * 0.94, istrian[1] * 0.94, istrian[2] * 0.94, 0.0, 0.45, false);
        mb._pushSharpBox(upCx, baseY + totalH - 0.34, upCz, upW + corniceOv * 0.30, 0.085, upD + corniceOv * 0.30, yaw, 1, 0.36, 0.72, istrian[0] * 0.96, istrian[1] * 0.96, istrian[2] * 0.96, 0.0, 0.45, false);
      }
      if (blockIdx % 3 === 0) {
        // Stepped brick eaves corbel frieze beneath main limestone cornice
        mb._pushSharpBox(upCx, baseY + totalH - 0.24, upCz, upW + corniceOv * 0.52, 0.18, upD + corniceOv * 0.52, yaw, 16, 0.36, 0.68, 0.60, 0.38, 0.30, 0.0, 0.74, false);
      }
      mb._pushSharpBox(upCx, baseY + totalH - 0.04, upCz, upW + corniceOv, corniceH, upD + corniceOv, yaw, 1, 0.38, 0.76, istrian[0] * 0.92, istrian[1] * 0.92, istrian[2] * 0.92, 0.0, 0.45, false);

      // C. Authentic Venetian Upper Windows: Ogee-Arch Bifora + Louvered Scuri Shutters + Juliet Balconies with Flowerpots!
      const primaryEW = (spec.streetAxis === 'z') || (spec.streetAxis !== 'x' && w >= d);
      const emitFaceWindows = (faceDir) => {
        const isX = (faceDir === '+x' || faceDir === '-x');
        const isPrimaryFace = primaryEW ? !isX : isX;
        const sign = (faceDir === '+x' || faceDir === '+z') ? 1 : -1;
        const span = isX ? upD : upW;
        const nBays = span >= 10.5 ? 3 : (span >= 6.4 ? 2 : 1);
        const step = (span - 2.2) / nBays;
        const maxFl = Math.min(stories, 5);
        for (let fl = 1; fl < maxFl; fl++) {
          const wy = gfH + 0.78 + (fl - 1) * floorH;
          if (wy + 1.65 > totalH - 0.25) break;
          for (let bI = 0; bI < nBays; bI++) {
            const off = -((nBays - 1) * 0.5) * step + bI * step;
            const isBifora = (fl === 1 && bI === Math.floor(nBays * 0.5));
            const hasBalcony = isBifora && isPrimaryFace;
            const isLit = rand() < (isBifora ? 0.30 : 0.22);
            const winW = isBifora ? 1.48 : 0.98;
            const winH = isBifora ? 1.72 : 1.56;
            const hwW = winW * 0.5;
            const cr = isLit ? (0.94 + rand() * 0.05) : 0.12;
            const cg = isLit ? (0.71 + rand() * 0.08) : 0.15;
            const cb = isLit ? (0.38 + rand() * 0.09) : 0.20;
            const em = isLit ? (0.19 + rand() * 0.14) : 0.0;
            const winSeed = (blockIdx * 97 + fl * 19 + bI * 5 + (isX ? 3 : 0) + (sign > 0 ? 1 : 2)) & 4095;
            const hasShutters = !isBifora && ((fl + bI + blockIdx) % 2 === 0);

            if (!isX) {
              const fz = sign * (upHz + 0.042);
              if (isPrimaryFace && fl <= 2) {
                // Dark recessed timber window frame reveal behind glass (+0.018m proud of wall, -0.024m behind glass -> 0 z-fight!)
                const bzF = sign * (upHz + 0.018);
                const r0 = P(off - hwW - 0.08, wy - 0.02, bzF), r1 = P(off + hwW + 0.08, wy - 0.02, bzF);
                const r2 = P(off + hwW + 0.08, wy + winH + 0.04, bzF), r3 = P(off - hwW - 0.08, wy + winH + 0.04, bzF);
                if (sign > 0) qT(r0, r1, r2, r3, 6, 0.22, 0.22, 0.30, 0.30, 0.14, 0.11, 0.09, 0.0, 0.7);
                else qT(r1, r0, r3, r2, 6, 0.22, 0.22, 0.30, 0.30, 0.14, 0.11, 0.09, 0.0, 0.7);
              }
              const w0 = P(off - hwW, wy, fz), w1 = P(off + hwW, wy, fz), w2 = P(off + hwW, wy + winH, fz), w3 = P(off - hwW, wy + winH, fz);
              if (sign > 0) mb.pushWindowQuad(w0[0], w0[1], w0[2], w1[0], w1[1], w1[2], w2[0], w2[1], w2[2], w3[0], w3[1], w3[2], winSeed, isLit, em, cr, cg, cb);
              else mb.pushWindowQuad(w1[0], w1[1], w1[2], w0[0], w0[1], w0[2], w3[0], w3[1], w3[2], w2[0], w2[1], w2[2], winSeed, isLit, em, cr, cg, cb);
              // Istrian stone sill (omitted when Juliet balcony slab sits right beneath -> 0 coplanar z-fight!) & hood cap
              if (!hasBalcony) {
                const sP = P(off, wy - 0.11, sign * (upHz + 0.105));
                mb._pushSharpBox(sP[0], sP[1], sP[2], winW + 0.30, 0.11, 0.17, yaw, 29, 0.42, 0.80, istrian[0], istrian[1], istrian[2], 0.0, 0.44, true);
                if (fl === 1 && isPrimaryFace && (bI === 0)) {
                  const fbP = P(off, wy + 0.01, sign * (upHz + 0.12));
                  mb._pushSharpBox(fbP[0], fbP[1], fbP[2], winW * 0.84, 0.16, 0.16, yaw, 16, 0.48, 0.84, 0.68, 0.34, 0.22, 0.0, 0.9, true);
                  if ((spec.district === 'canal_north' || spec.district === 'canal_south') && NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
                    const shP = P(off, wy + 0.18, sign * (upHz + 0.14));
                    mb.emitBakedProp('shrub_clump', shP[0], shP[1], shP[2], yaw, 0.68, 0.60, 0.20, 17, [0.24, 0.42, 0.24], 1.0, 0.0);
                  } else {
                    const fliP = P(off, wy + 0.17, sign * (upHz + 0.14));
                    mb._pushSharpBox(fliP[0], fliP[1], fliP[2], winW * 0.92, 0.14, 0.18, yaw, 6, 0.36, 0.72, 0.16, 0.34, 0.18, 0.0, 0.9, false);
                  }
                }
              }
              if (isPrimaryFace && !isBifora) {
                const mP = P(off, wy + winH * 0.50, sign * (upHz + 0.056));
                mb._pushSharpBox(mP[0], mP[1], mP[2], winW - 0.04, 0.05, 0.032, yaw, 6, 0.42, 0.76, 0.20, 0.14, 0.10, 0.0, 0.9, false);
              }
              const hP = P(off, wy + winH + 0.02, sign * (upHz + 0.11));
              mb._pushSharpBox(hP[0], hP[1], hP[2], winW + 0.34, 0.13, 0.18, yaw, 1, 0.46, 0.84, istrian[0], istrian[1], istrian[2], 0.0, 0.44, false);
              if (isPrimaryFace && fl === 1 && !isBifora) {
                const hCrown = P(off, wy + winH + 0.165, sign * (upHz + 0.125));
                mb._pushSharpBox(hCrown[0], hCrown[1], hCrown[2], winW + 0.42, 0.065, 0.20, yaw, 1, 0.54, 0.88, istrian[0] * 1.04, istrian[1] * 1.04, istrian[2] * 1.04, 0.0, 0.44, false);
              }
              if (isBifora) {
                // Slender white Istrian colonnette dividing Venetian ogee-arch Bifora + pointed finial peak!
                const colP = P(off, wy, sign * (upHz + 0.085));
                mb._pushSharpBox(colP[0], colP[1], colP[2], 0.095, winH, 0.11, yaw, 1, 0.64, 0.94, 0.90, 0.88, 0.82, 0.0, 0.6, true);
                const pkP = P(off, wy + winH + 0.16, sign * (upHz + 0.10));
                mb._pushSharpBox(pkP[0], pkP[1], pkP[2], 0.52, 0.22, 0.16, yaw, 1, 0.56, 0.92, 0.88, 0.86, 0.80, 0.0, 0.5, true);
                if (hasBalcony) {
                  // Wrought-iron & stone Juliet balcony (Poggetto, stepped +2cm off facade wall -> 0 z-fight!) + flowerpot & ivy!
                  const jz = sign * (upHz + 0.44);
                  const jp = P(off, wy - 0.14, sign * (upHz + 0.245));
                  mb._pushSharpBox(jp[0], jp[1], jp[2], winW + 0.42, 0.11, 0.45, yaw, 1, 0.38, 0.78, istrian[0] * 0.92, istrian[1] * 0.92, istrian[2] * 0.92, 0.0, 0.44, false);
                  if (sign > 0 && (spec.district === 'canal_north' || spec.district === 'canal_south' || spec.district === 'piazza' || (spec.id && (spec.id.startsWith('sighs_') || spec.id.startsWith('sn_')))) && NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
                    const bfP = P(off, wy - 0.015, jz);
                    mb.emitBakedProp('balcony_railing', bfP[0], bfP[1], bfP[2], Math.PI * 0.5 - yaw, 0.80, 0.68, (winW + 0.32) / 1.04, 26, [0.16, 0.17, 0.20], 1.0, 0.0);
                    for (const bs of [-1, 1]) {
                      mb.pushTube([P(off + bs * (hwW + 0.16), wy + 0.64, sign * upHz), P(off + bs * (hwW + 0.16), wy + 0.64, jz)], [0.024, 0.024], 4, 4, 0.45, 0.76, 0.14, 0.16, 0.20, 0.0, false);
                    }
                  } else {
                    mb.pushTube([P(off - hwW - 0.16, wy + 0.64, sign * upHz), P(off - hwW - 0.16, wy + 0.64, jz), P(off + hwW + 0.16, wy + 0.64, jz), P(off + hwW + 0.16, wy + 0.64, sign * upHz)],
                      [0.026, 0.026, 0.026, 0.026], 4, 4, 0.45, 0.76, 0.14, 0.16, 0.20, 0.0, false);
                    for (const pk of [-0.46, 0.0, 0.46]) {
                      mb.pushTube([P(off + pk, wy - 0.02, jz), P(off + pk, wy + 0.64, jz)], [0.016, 0.016], 4, 4, 0.45, 0.76, 0.14, 0.16, 0.20, 0.0, false);
                    }
                  }
                  const fp = P(off + hwW * 0.52, wy - 0.025, sign * (upHz + 0.31));
                  mb._pushSharpBox(fp[0], fp[1], fp[2], 0.24, 0.20, 0.20, yaw, 16, 0.52, 0.84, 0.72, 0.36, 0.22, 0.0, 0.9, true);
                  const iv = P(off + hwW * 0.52, wy + 0.18, sign * (upHz + 0.33));
                  mb._pushSharpBox(iv[0], iv[1], iv[2], 0.32, 0.18, 0.22, yaw, 6, 0.36, 0.72, 0.16, 0.34, 0.18, 0.0, 0.9, false);
                }
              } else if (hasShutters) {
                // Ultra-lean crisp Venetian louvered wooden shutters (Scuri: flat open or half-ajar, 4 tris/leaf!)
                const shY0 = wy + 0.02, shY1 = wy + winH - 0.02;
                for (const ss of [-1, 1]) {
                  const isAjar = ((fl + bI) % 3 === 0 && ss > 0);
                  const uIn = off + ss * (hwW + 0.03);
                  const uOut = off + ss * (hwW + (isAjar ? 0.31 : 0.39));
                  const zIn = sign * (upHz + 0.062);
                  const zOut = sign * (upHz + (isAjar ? 0.24 : 0.062));
                  const xL = ss > 0 ? uIn : uOut, xR = ss > 0 ? uOut : uIn;
                  const zL = ss > 0 ? zIn : zOut, zR = ss > 0 ? zOut : zIn;
                  if (sign > 0) {
                    qT([xL, shY0, zL], [xR, shY0, zR], [xR, shY1, zR], [xL, shY1, zL], 6, 0.44, 0.48, 0.78, 0.76, shtCol[0], shtCol[1], shtCol[2], 0.0, 0.9);
                    qT([xR, shY0, zR - 0.025], [xL, shY0, zL - 0.025], [xL, shY1, zL - 0.025], [xR, shY1, zR - 0.025], 6, 0.34, 0.38, 0.64, 0.62, shtCol[0] * 0.82, shtCol[1] * 0.82, shtCol[2] * 0.82, 0.0, 0.9);
                  } else {
                    qT([xR, shY0, zR], [xL, shY0, zL], [xL, shY1, zL], [xR, shY1, zR], 6, 0.44, 0.48, 0.78, 0.76, shtCol[0], shtCol[1], shtCol[2], 0.0, 0.9);
                    qT([xL, shY0, zL + 0.025], [xR, shY0, zR + 0.025], [xR, shY1, zR + 0.025], [xL, shY1, zL + 0.025], 6, 0.34, 0.38, 0.64, 0.62, shtCol[0] * 0.82, shtCol[1] * 0.82, shtCol[2] * 0.82, 0.0, 0.9);
                  }
                }
              }
            } else {
              const fx = sign * (upHx + 0.042);
              const w0 = P(fx, wy, off + hwW), w1 = P(fx, wy, off - hwW), w2 = P(fx, wy + winH, off - hwW), w3 = P(fx, wy + winH, off + hwW);
              if (sign > 0) mb.pushWindowQuad(w0[0], w0[1], w0[2], w1[0], w1[1], w1[2], w2[0], w2[1], w2[2], w3[0], w3[1], w3[2], winSeed, isLit, em, cr, cg, cb);
              else mb.pushWindowQuad(w1[0], w1[1], w1[2], w0[0], w0[1], w0[2], w3[0], w3[1], w3[2], w2[0], w2[1], w2[2], winSeed, isLit, em, cr, cg, cb);
              if (!hasBalcony) {
                const sP = P(sign * (upHx + 0.10), wy - 0.11, off);
                mb._pushSharpBox(sP[0], sP[1], sP[2], 0.16, 0.11, winW + 0.28, yaw, 1, 0.42, 0.80, istrian[0], istrian[1], istrian[2], 0.0, 0.44, true);
              }
              const hP = P(sign * (upHx + 0.11), wy + winH + 0.02, off);
              mb._pushSharpBox(hP[0], hP[1], hP[2], 0.18, 0.13, winW + 0.34, yaw, 1, 0.46, 0.84, istrian[0], istrian[1], istrian[2], 0.0, 0.44, false);
              if (isPrimaryFace && fl === 1 && !isBifora) {
                const hCrown = P(sign * (upHx + 0.125), wy + winH + 0.165, off);
                mb._pushSharpBox(hCrown[0], hCrown[1], hCrown[2], 0.20, 0.065, winW + 0.42, yaw, 1, 0.54, 0.88, istrian[0] * 1.04, istrian[1] * 1.04, istrian[2] * 1.04, 0.0, 0.44, false);
              }
              if (isBifora) {
                const colP = P(sign * (upHx + 0.085), wy, off);
                mb._pushSharpBox(colP[0], colP[1], colP[2], 0.11, winH, 0.095, yaw, 1, 0.64, 0.94, 0.90, 0.88, 0.82, 0.0, 0.6, true);
                const pkP = P(sign * (upHx + 0.10), wy + winH + 0.16, off);
                mb._pushSharpBox(pkP[0], pkP[1], pkP[2], 0.16, 0.22, 0.52, yaw, 1, 0.56, 0.92, 0.88, 0.86, 0.80, 0.0, 0.5, true);
                if (hasBalcony) {
                  const jx = sign * (upHx + 0.44);
                  const jp = P(sign * (upHx + 0.245), wy - 0.14, off);
                  mb._pushSharpBox(jp[0], jp[1], jp[2], 0.45, 0.11, winW + 0.42, yaw, 1, 0.38, 0.78, istrian[0] * 0.92, istrian[1] * 0.92, istrian[2] * 0.92, 0.0, 0.44, false);
                  if (sign > 0 && (spec.district === 'canal_north' || spec.district === 'canal_south' || spec.district === 'piazza' || (spec.id && (spec.id.startsWith('sighs_') || spec.id.startsWith('sn_')))) && NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
                    const bfP = P(jx, wy - 0.015, off);
                    mb.emitBakedProp('balcony_railing', bfP[0], bfP[1], bfP[2], -yaw, 0.80, 0.68, (winW + 0.32) / 1.04, 26, [0.16, 0.17, 0.20], 1.0, 0.0);
                    for (const bs of [-1, 1]) {
                      mb.pushTube([P(sign * upHx, wy + 0.64, off + bs * (hwW + 0.16)), P(jx, wy + 0.64, off + bs * (hwW + 0.16))], [0.024, 0.024], 4, 4, 0.45, 0.76, 0.14, 0.16, 0.20, 0.0, false);
                    }
                  } else {
                    mb.pushTube([P(sign * upHx, wy + 0.64, off - hwW - 0.16), P(jx, wy + 0.64, off - hwW - 0.16), P(jx, wy + 0.64, off + hwW + 0.16), P(sign * upHx, wy + 0.64, off + hwW + 0.16)],
                      [0.026, 0.026, 0.026, 0.026], 4, 4, 0.45, 0.76, 0.14, 0.16, 0.20, 0.0, false);
                    for (const pk of [-0.46, 0.0, 0.46]) {
                      mb.pushTube([P(jx, wy - 0.02, off + pk), P(jx, wy + 0.64, off + pk)], [0.016, 0.016], 4, 4, 0.45, 0.76, 0.14, 0.16, 0.20, 0.0, false);
                    }
                  }
                  const fp = P(sign * (upHx + 0.31), wy - 0.025, off + hwW * 0.52);
                  mb._pushSharpBox(fp[0], fp[1], fp[2], 0.20, 0.20, 0.24, yaw, 16, 0.52, 0.84, 0.72, 0.36, 0.22, 0.0, 0.9, true);
                  const iv = P(sign * (upHx + 0.33), wy + 0.18, off + hwW * 0.52);
                  mb._pushSharpBox(iv[0], iv[1], iv[2], 0.22, 0.18, 0.32, yaw, 6, 0.36, 0.72, 0.16, 0.34, 0.18, 0.0, 0.9, false);
                }
              } else if (hasShutters) {
                const shY0 = wy + 0.02, shY1 = wy + winH - 0.02;
                for (const ss of [-1, 1]) {
                  const isAjar = ((fl + bI) % 3 === 0 && ss > 0);
                  const uIn = off + ss * (hwW + 0.03);
                  const uOut = off + ss * (hwW + (isAjar ? 0.31 : 0.39));
                  const xIn = sign * (upHx + 0.062);
                  const xOut = sign * (upHx + (isAjar ? 0.24 : 0.062));
                  const zA = ss > 0 ? uOut : uIn, zB = ss > 0 ? uIn : uOut;
                  const xA = ss > 0 ? xOut : xIn, xB = ss > 0 ? xIn : xOut;
                  if (sign > 0) {
                    qT([xA, shY0, zA], [xB, shY0, zB], [xB, shY1, zB], [xA, shY1, zA], 6, 0.44, 0.48, 0.78, 0.76, shtCol[0], shtCol[1], shtCol[2], 0.0, 0.9);
                    qT([xB - 0.025, shY0, zB], [xA - 0.025, shY0, zA], [xA - 0.025, shY1, zA], [xB - 0.025, shY1, zB], 6, 0.34, 0.38, 0.64, 0.62, shtCol[0] * 0.82, shtCol[1] * 0.82, shtCol[2] * 0.82, 0.0, 0.9);
                  } else {
                    qT([xB, shY0, zB], [xA, shY0, zA], [xA, shY1, zA], [xB, shY1, zB], 6, 0.44, 0.48, 0.78, 0.76, shtCol[0], shtCol[1], shtCol[2], 0.0, 0.9);
                    qT([xA + 0.025, shY0, zA], [xB + 0.025, shY0, zB], [xB + 0.025, shY1, zB], [xA + 0.025, shY1, zA], 6, 0.34, 0.38, 0.64, 0.62, shtCol[0] * 0.82, shtCol[1] * 0.82, shtCol[2] * 0.82, 0.0, 0.9);
                  }
                }
              }
            }
          }
        }
      };
      emitFaceWindows('+z');
      emitFaceWindows('-z');
      emitFaceWindows('+x');
      emitFaceWindows('-x');

      // D. Weathered Copper/Iron Rainwater Downspout on 1 corner (vertical Gothic damp detail!)
      {
        const dsX = hx + 0.06, dsZ = hz - 0.45;
        mb.pushTube([P(dsX, 0.12, dsZ), P(dsX, totalH + 0.12, dsZ)], [0.052, 0.048], 4, 4, 0.32, 0.72, 0.16, 0.18, 0.22, 0.0, false);
      }

      // E. Photoreal Venetian Coppi Clay-Tile Rooflines (L2) with Organic Mid-Span Sag, Terracotta Ridge/Hip Caps & Bell Chimneys!
      const rBot = totalH + corniceH - 0.04;
      const rHx = upHx + 0.34, rHz = upHz + 0.34;
      const roofH = 2.4 + rand() * 1.4;
      const roofLayer = 2; // Strictly L2 Coppi Clay Roof Tiles (never L16 brick!)
      const rSag = 0.08 + ((blockIdx * 13) % 7) * 0.020; // Authentic centuries-old mid-ridge purlin sag (8..20cm!)
      const eSag = rSag * 0.32;
      const capR = mr * 0.88, capG = mg * 0.82, capB = mbC * 0.78;
      if (roofStyle === 0 || roofStyle === 1) {
        const alongZ = d >= w;
        if (alongZ) {
          // 2-span sagged East & West coppi roof slopes (continuous seam at z = 0)
          qT([ rHx, rBot,  rHz], [ rHx, rBot - eSag, 0], [0, rBot + roofH - rSag, 0], [0, rBot + roofH,  rHz], roofLayer, 0.56, 0.52, 0.84, 0.88, mr, mg, mbC, 0.0, 0.50);
          qT([ rHx, rBot - eSag, 0], [ rHx, rBot, -rHz], [0, rBot + roofH, -rHz], [0, rBot + roofH - rSag, 0], roofLayer, 0.52, 0.56, 0.88, 0.84, mr, mg, mbC, 0.0, 0.50);
          qT([-rHx, rBot, -rHz], [-rHx, rBot - eSag, 0], [0, rBot + roofH - rSag, 0], [0, rBot + roofH, -rHz], roofLayer, 0.56, 0.52, 0.84, 0.88, mr, mg, mbC, 0.0, 0.50);
          qT([-rHx, rBot - eSag, 0], [-rHx, rBot,  rHz], [0, rBot + roofH,  rHz], [0, rBot + roofH - rSag, 0], roofLayer, 0.52, 0.56, 0.88, 0.84, mr, mg, mbC, 0.0, 0.50);
          // Rounded terracotta coppi ridge cap (colmo) following the sagged ridge!
          mb.pushTube([P(0, rBot + roofH + 0.04, -rHz), P(0, rBot + roofH - rSag + 0.04, 0), P(0, rBot + roofH + 0.04, rHz)], [0.15, 0.15, 0.15], 5, 2, 0.70, 0.88, capR, capG, capB, 0.0, true);
          const gA0 = P(-rHx, rBot, rHz), gA1 = P(rHx, rBot, rHz), gAp = P(0, rBot + roofH, rHz);
          mb.pushTri(gA0[0], gA0[1], gA0[2], gA1[0], gA1[1], gA1[2], gAp[0], gAp[1], gAp[2], 0, 0, 1, 0, 0.5, 1, upLayer, 0.52, 0.52, 0.76, ut[0], ut[1], ut[2], 0.0);
          const gB0 = P(rHx, rBot, -rHz), gB1 = P(-rHx, rBot, -rHz), gBp = P(0, rBot + roofH, -rHz);
          mb.pushTri(gB0[0], gB0[1], gB0[2], gB1[0], gB1[1], gB1[2], gBp[0], gBp[1], gBp[2], 0, 0, 1, 0, 0.5, 1, upLayer, 0.52, 0.52, 0.76, ut[0], ut[1], ut[2], 0.0);
          if (roofStyle === 1) {
            for (const es of [-1, 1]) {
              for (let st = 0; st < 3; st++) {
                const frac = (st + 1) / 3.6;
                const sw = rHx * 2.0 * (1.0 - frac * 0.82);
                const sp = P(0, rBot + roofH * frac * 0.85, es * (rHz - 0.14));
                mb._pushSharpBox(sp[0], sp[1], sp[2], sw, 0.55, 0.36, yaw, 1, 0.44, 0.76, istrian[0], istrian[1], istrian[2], 0.0, 0.45, true);
              }
            }
          }
        } else {
          qT([-rHx, rBot,  rHz], [0, rBot - eSag,  rHz], [0, rBot + roofH - rSag, 0], [-rHx, rBot + roofH, 0], roofLayer, 0.56, 0.52, 0.84, 0.88, mr, mg, mbC, 0.0, 0.50);
          qT([0, rBot - eSag,  rHz], [ rHx, rBot,  rHz], [ rHx, rBot + roofH, 0], [0, rBot + roofH - rSag, 0], roofLayer, 0.52, 0.56, 0.88, 0.84, mr, mg, mbC, 0.0, 0.50);
          qT([ rHx, rBot, -rHz], [0, rBot - eSag, -rHz], [0, rBot + roofH - rSag, 0], [ rHx, rBot + roofH, 0], roofLayer, 0.56, 0.52, 0.84, 0.88, mr, mg, mbC, 0.0, 0.50);
          qT([0, rBot - eSag, -rHz], [-rHx, rBot, -rHz], [-rHx, rBot + roofH, 0], [0, rBot + roofH - rSag, 0], roofLayer, 0.52, 0.56, 0.88, 0.84, mr, mg, mbC, 0.0, 0.50);
          mb.pushTube([P(-rHx, rBot + roofH + 0.04, 0), P(0, rBot + roofH - rSag + 0.04, 0), P(rHx, rBot + roofH + 0.04, 0)], [0.15, 0.15, 0.15], 5, 2, 0.70, 0.88, capR, capG, capB, 0.0, true);
          const gA0 = P(rHx, rBot, rHz), gA1 = P(rHx, rBot, -rHz), gAp = P(rHx, rBot + roofH, 0);
          mb.pushTri(gA0[0], gA0[1], gA0[2], gA1[0], gA1[1], gA1[2], gAp[0], gAp[1], gAp[2], 0, 0, 1, 0, 0.5, 1, upLayer, 0.52, 0.52, 0.76, ut[0], ut[1], ut[2], 0.0);
          const gB0 = P(-rHx, rBot, -rHz), gB1 = P(-rHx, rBot, rHz), gBp = P(-rHx, rBot + roofH, 0);
          mb.pushTri(gB0[0], gB0[1], gB0[2], gB1[0], gB1[1], gB1[2], gBp[0], gBp[1], gBp[2], 0, 0, 1, 0, 0.5, 1, upLayer, 0.52, 0.52, 0.76, ut[0], ut[1], ut[2], 0.0);
        }
      } else {
        const tHx = rHx * 0.55, tHz = rHz * 0.55;
        const rTop = rBot + roofH;
        qT([-rHx, rBot,  rHz], [ rHx, rBot,  rHz], [ tHx, rTop,  tHz], [-tHx, rTop,  tHz], roofLayer, 0.56, 0.56, 0.86, 0.86, mr, mg, mbC, 0.0, 0.50);
        qT([ rHx, rBot,  rHz], [ rHx, rBot, -rHz], [ tHx, rTop, -tHz], [ tHx, rTop,  tHz], roofLayer, 0.56, 0.56, 0.86, 0.86, mr, mg, mbC, 0.0, 0.50);
        qT([ rHx, rBot, -rHz], [-rHx, rBot, -rHz], [-tHx, rTop, -tHz], [ tHx, rTop, -tHz], roofLayer, 0.56, 0.56, 0.86, 0.86, mr, mg, mbC, 0.0, 0.50);
        qT([-rHx, rBot, -rHz], [-rHx, rBot,  rHz], [-tHx, rTop,  tHz], [-tHx, rTop, -tHz], roofLayer, 0.56, 0.56, 0.86, 0.86, mr, mg, mbC, 0.0, 0.50);
        qT([-tHx, rTop,  tHz], [ tHx, rTop,  tHz], [ tHx, rTop, -tHz], [-tHx, rTop, -tHz], roofLayer, 0.80, 0.80, 0.80, 0.80, mr * 0.9, mg * 0.9, mbC * 0.9, 0.0, 0.50);
        // Sculpted terracotta ridge perimeter (4 clean straight segments -> 0 corner twist!) & 4 hip cap tubes (colmi)!
        const rcFL = P(-tHx, rTop + 0.03, tHz), rcFR = P(tHx, rTop + 0.03, tHz), rcBR = P(tHx, rTop + 0.03, -tHz), rcBL = P(-tHx, rTop + 0.03, -tHz);
        mb.pushTube([rcFL, rcFR], [0.13, 0.13], 4, 2, 0.70, 0.86, capR, capG, capB, 0.0, true);
        mb.pushTube([rcFR, rcBR], [0.13, 0.13], 4, 2, 0.70, 0.86, capR, capG, capB, 0.0, true);
        mb.pushTube([rcBR, rcBL], [0.13, 0.13], 4, 2, 0.70, 0.86, capR, capG, capB, 0.0, true);
        mb.pushTube([rcBL, rcFL], [0.13, 0.13], 4, 2, 0.70, 0.86, capR, capG, capB, 0.0, true);
        for (const hs of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
          mb.pushTube([P(hs[0] * rHx, rBot, hs[1] * rHz), P(hs[0] * tHx, rTop, hs[1] * tHz)], [0.12, 0.12], 4, 2, 0.60, 0.84, capR, capG, capB, 0.0, false);
        }
      }

      // Authentic Venetian Flared Bell-Top Brick Chimneys (Camini a Campana, L16 brick!)
      for (let ch = 0; ch < 2; ch++) {
        const chP = P((ch === 0 ? -0.26 : 0.26) * w, rBot + roofH * 0.58, (ch === 0 ? 0.18 : -0.18) * d);
        mb.pushLathe(chP[0], chP[1], chP[2], [[0.34, 0.0, 0.50], [0.24, 1.10, 0.72], [0.56, 1.92, 0.88], [0.46, 2.08, 0.80]], 4, 16, 0.64, 0.35, 0.26, 0.0, false);
      }
      // Classic Venetian Wooden Rooftop Altana Viewing Terrace (on ~25% of blocks!)
      if ((blockIdx % 4 === 1) && w >= 8.0 && d >= 8.4) {
        const altY = rBot + roofH + 0.28;
        const altW = 3.2, altD = 2.4;
        for (const px of [-1.3, 1.3]) {
          for (const pz of [-0.95, 0.95]) {
            const pPos = P(px, rBot + roofH * 0.45, pz);
            mb._pushSharpBox(pPos[0], pPos[1], pPos[2], 0.28, roofH * 0.55 + 0.32, 0.28, yaw, 16, 0.48, 0.80, 0.60, 0.32, 0.24, 0.0, 0.5, true);
          }
        }
        const dPos = P(0, altY, 0);
        mb._pushSharpBox(dPos[0], dPos[1], dPos[2], altW, 0.10, altD, yaw, 6, 0.62, 0.88, 0.36, 0.25, 0.17, 0.0, 0.7, false);
        mb.pushTube([P(-altW * 0.48, altY + 0.92, -altD * 0.48), P(altW * 0.48, altY + 0.92, -altD * 0.48), P(altW * 0.48, altY + 0.92, altD * 0.48), P(-altW * 0.48, altY + 0.92, altD * 0.48), P(-altW * 0.48, altY + 0.92, -altD * 0.48)],
          [0.04, 0.04, 0.04, 0.04, 0.04], 4, 6, 0.64, 0.88, 0.34, 0.24, 0.16, 0.0, false);
      }

      // Push eave drip spans for narrow alley rainwater drip streams!
      if (eaveDripSpans && (urbanVolumes.length % 2 === 0)) {
        const p0 = P(-rHx - 0.35, rBot,  rHz + 0.35), p1 = P( rHx + 0.35, rBot,  rHz + 0.35);
        const p2 = P( rHx + 0.35, rBot, -rHz - 0.35), p3 = P(-rHx - 0.35, rBot, -rHz - 0.35);
        eaveDripSpans.push(
          { x0: p0[0], z0: p0[2], x1: p1[0], z1: p1[2], y: baseY + rBot },
          { x0: p2[0], z0: p2[2], x1: p3[0], z1: p3[2], y: baseY + rBot }
        );
      }

      const vol = {
        id: spec.id || ('urban_' + urbanVolumes.length),
        cx, cz, hx, hz, yaw,
        y0: baseY, y1: baseY + totalH,
        interiorHeight: 0,
        isEnterable: false,
        kind: spec.sottoportego ? 'sottoportego' : 'tenement',
        district: spec.district || 'old_town'
      };
      urbanVolumes.push(vol);
      allVolumes.push(vol);
      return vol;
    };

    // Helper: Emit sparse dim amber wrought-iron alley wall sconce (28-36m spacing!)
    const placedAlleyLights = [];
    const tryAddAlleySconce = (wx, wz, nyaw, wallOffset = 0.25, force = false) => {
      const minSp = force ? 14.0 : 28.0;
      for (let i = 0; i < placedAlleyLights.length; i++) {
        if (Math.hypot(wx - placedAlleyLights[i][0], wz - placedAlleyLights[i][1]) < minSp) return;
      }
      const gy = getTerrainMeshHeight(wx, wz);
      const ly = gy + 3.25;
      if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
        const sc = 0.78;
        const wallX = wx + Math.sin(nyaw) * wallOffset;
        const wallZ = wz - Math.cos(nyaw) * wallOffset;
        // Anchor backplate +0.043m proud of wall/trim; lantern extends out in (-sin(nyaw), +cos(nyaw)) => mYaw = -nyaw
        const ax = wallX - Math.sin(nyaw) * (0.295 * sc);
        const az = wallZ + Math.cos(nyaw) * (0.295 * sc);
        mb.emitBakedProp('wall_sconce', ax, ly - 0.80, az, -nyaw, sc, sc, sc, 26, [0.16, 0.17, 0.20], 1.0, 0.0);
        const gx = ax - Math.sin(nyaw) * (0.19 * sc);
        const gz = az + Math.cos(nyaw) * (0.19 * sc);
        mb.pushLathe(gx, ly - 0.80 + 0.82 * sc, gz, [
          [0.045, 0.0, 0.90], [0.085, 0.09, 0.98], [0.075, 0.21, 0.98], [0.035, 0.27, 0.90]
        ], 8, 15, 1.0, 0.68, 0.24, 2.35, true);
      } else {
        mb.pushWarmLanternHead(wx, ly - 0.24, wz, 0.30, 0.115, 2.35, true, true);
        mb.pushTube([[wx, ly + 0.28, wz], [wx + Math.sin(nyaw) * wallOffset, ly + 0.32, wz - Math.cos(nyaw) * wallOffset]], [0.02, 0.02], 5, 4, 0.45, 0.72, 0.16, 0.18, 0.22, 0.0, false);
      }
      if (lights.length < 168) {
        lights.push({ x: wx, y: ly, z: wz, r: 0.96, g: 0.56, b: 0.22, radius: 13.5 });
      }
      placedAlleyLights.push([wx, wz]);
    };

    // Helper: Emit hidden Venetian Campiello carved stone courtyard well (Vera da Pozzo)
    const emitCampielloWell = (wx, wz) => {
      const wy = getTerrainMeshHeight(wx, wz);
      if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
        mb.pushLathe(wx, wy, wz, [
          [1.36, 0.0, 0.36], [1.34, 0.15, 0.72], [1.22, 0.17, 0.82], [0.10, 0.17, 0.76]
        ], 8, 29, 0.64, 0.63, 0.60, 0.0, false, Math.PI / 8);
        mb.emitBakedProp('stone_well', wx, wy + 0.188, wz, 0.35, 1.42, 1.38, 1.42, 27, [0.76, 0.74, 0.70], 1.0, 0.0);
        mb.pushWhiteRose(wx + 0.82, wy + 1.18, wz + 0.22, 0.76, 0.4, 0.2, 0.0);
      } else {
        mb.pushLathe(wx, wy, wz, [[1.32, 0, 0.30], [1.28, 0.18, 0.55], [0.96, 0.22, 0.48], [0.92, 0.96, 0.76], [1.14, 1.08, 0.84], [1.08, 1.18, 0.78]], 10, 1, 0.48, 0.50, 0.54, 0.0, true);
        mb.pushTube([[wx - 0.94, wy + 1.12, wz], [wx - 0.94, wy + 2.45, wz], [wx, wy + 2.95, wz], [wx + 0.94, wy + 2.45, wz], [wx + 0.94, wy + 1.12, wz]], [0.04, 0.036, 0.036, 0.036, 0.04], 5, 4, 0.45, 0.75, 0.16, 0.18, 0.22, 0.0, false);
        mb.pushWhiteRose(wx + 0.78, wy + 1.22, wz + 0.22, 0.76, 0.4, 0.2, 0.0);
      }
      colliders.push({ x: wx, z: wz, r: 1.38 });
    };

    // ========================================================================
    // QUARTER 0: CONTINUOUS PIAZZA SAN MARCO PROCURATIE ARCADE CONNECTORS
    // Closes all 6.0m gaps between palazzo_0..9 with walk-through vaulted
    // Sottoporteghi (3.8m wide x 3.85m high) + connected 3-story upper galleries!
    // ========================================================================
    {
      const procZs = [-23.0, -1.0, 21.0, 43.0];
      for (const side of [-1, 1]) {
        const px = side * 60.0;
        const faceYaw = side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
        const archYaw = faceYaw + Math.PI;
        for (let pi = 0; pi < procZs.length; pi++) {
          const pz = procZs[pi];
          const baseY = 0.08;
          const gfH = 3.85, totalH = 14.5;
          const gapW = 6.0, depthD = 11.0, portD = 4.5;
          const tunW = 3.85, pierW = (gapW - tunW) * 0.5;
          const c = Math.cos(faceYaw), s = Math.sin(faceYaw);
          const LP = (lx, ly, lz) => [px + lx * c + lz * s, baseY + ly, pz + lx * s - lz * c];

          // Left & right stone piers framing the 3.85m walk-through Sottoportego tunnel
          for (const ps of [-1, 1]) {
            const pPos = LP(ps * (tunW * 0.5 + pierW * 0.5), -0.05, 0.0);
            mb.pushBeveledBox(pPos[0], pPos[1], pPos[2], pierW, gfH + 0.10, depthD, archYaw, 1, 0.30, 0.74, 0.50, 0.51, 0.55, 0.0, 0.34, true, 0.04);
            obbColliders.push({ cx: pPos[0], cz: pPos[2], hx: depthD * 0.5, hz: pierW * 0.5, yaw: 0.0, y0: baseY - 0.3, y1: baseY + gfH + 0.1 });
          }
          // Portico front colonnade pier & matching overhead arch bridging into flanking palazzo porticoes!
          const colZ = depthD * 0.5 + portD - 0.40;
          const aPts = [], aRads = [];
          for (let si = 0; si <= 8; si++) {
            const ang = Math.PI * (1.0 - si / 8);
            aPts.push(LP(Math.cos(ang) * 2.55, 2.68 + Math.sin(ang) * 0.96, colZ));
            aRads.push(0.22);
          }
          mb.pushTube(aPts, aRads, 6, 1, 0.52, 0.80, 0.54, 0.55, 0.59, 0.0, false);
          // Portico overhead entablature slab cleanly abutting flanking palazzo entablatures (0 coplanar overlap / 0 z-fight!)
          const entP = LP(0.0, gfH - 0.12, depthD * 0.5 + portD * 0.5);
          mb.pushBeveledBox(entP[0], entP[1], entP[2], gapW - 0.40, 0.32, portD + 0.12, archYaw, 1, 0.46, 0.82, 0.54, 0.55, 0.59, 0.0, 0.34, true, 0.03);
          // Portico walk-under stone paving slab cleanly abutting flanking palazzo paving slabs (0 overlap / 0 z-fight!)
          const slP = LP(0.0, -0.06, depthD * 0.5 + portD * 0.5);
          mb.pushBeveledBox(slP[0], slP[1], slP[2], gapW - 0.14, 0.085, portD, archYaw, 1, 0.60, 0.84, 0.52, 0.53, 0.56, 0.0, 0.36, false, 0.015);
          // Vaulted Sottoportego stone ribs inside the tunnel + CC0 hanging lantern!
          for (const rz of [-depthD * 0.5 + 0.35, 0.0, depthD * 0.5 - 0.35]) {
            const rPts = [], rRads = [];
            for (let si = 0; si <= 8; si++) {
              const ang = Math.PI * (1.0 - si / 8);
              rPts.push(LP(Math.cos(ang) * (tunW * 0.5 - 0.06), 2.75 + Math.sin(ang) * 0.95, rz));
              rRads.push(0.16);
            }
            mb.pushTube(rPts, rRads, 5, 29, 0.26, 0.56, 0.48, 0.49, 0.52, 0.0, false);
          }
          if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
            const slP = LP(0.0, 2.98, 0.0);
            mb.emitBakedProp('lantern_hanging', slP[0], slP[1], slP[2], faceYaw, 0.74, 0.74, 0.74, 26, [0.16, 0.17, 0.20], 1.0, 0.0);
            mb.pushLathe(slP[0], slP[1] + 0.13, slP[2], [
              [0.032, 0.0, 0.90], [0.062, 0.08, 0.98], [0.056, 0.17, 0.98], [0.028, 0.22, 0.90]
            ], 8, 15, 1.0, 0.70, 0.26, 2.70, true);
            if ((pi % 2 === 1) && lights.length < 184) {
              lights.push({ x: slP[0], y: slP[1] + 0.08, z: slP[2], r: 1.0, g: 0.65, b: 0.26, radius: 11.5 });
            }
          }
          // Connected 3-story upper Procuratie gallery abutting palazzo walls cleanly without coplanar z-fighting!
          mb.pushBeveledBox(px, baseY + gfH + 0.08, pz, gapW - 0.04, totalH - gfH - 0.08, depthD - 0.12, archYaw, 19, 0.48, 0.82, 0.56, 0.50, 0.46, 0.0, 0.34, false, 0.05);
          mb.pushBeveledBox(px, baseY + totalH - 0.04, pz, gapW - 0.92, 0.42, depthD + 0.58, archYaw, 1, 0.46, 0.82, 0.52, 0.53, 0.56, 0.0, 0.34, false, 0.04);
          // Two arched upper Procuratie windows facing Piazza + two facing rear dark alley (~33% warmly lit, interior-mapped!)
          for (let fl = 1; fl <= 2; fl++) {
            const wy = gfH + 0.72 + (fl - 1) * 3.55;
            for (const fSign of [-1, 1]) {
              const wp = LP(0.0, wy, fSign * (depthD * 0.5 - 0.01));
              const isLit = ((pi * 3 + fl + (side > 0 ? 1 : 0) + (fSign > 0 ? 0 : 2)) % 3) === 0;
              mb.pushWindowBox(wp[0], wp[1], wp[2], 1.45, 2.05, 0.14, archYaw, 3900 + pi * 17 + fl * 5 + (side > 0 ? 2 : 0) + (fSign > 0 ? 1 : 0), isLit, 0.28, 0.95, 0.74, 0.42);
            }
          }
          // Pitched mossy slate roof matching Piazza Procuratie silhouette
          mb.pushLathe(px, baseY + totalH + 0.38, pz, [[4.6, 0, 0.64], [1.4, 2.8, 0.92]], 4, 2, 0.48, 0.58, 0.54, 0.0, false, Math.PI * 0.25);
          // Overhead tunnel ceiling collider (y0 = baseY + 3.72) -> triggers isSottoportego=true while 100% walk-through!
          obbColliders.push({ cx: px, cz: pz, hx: depthD * 0.5, hz: gapW * 0.5, yaw: 0.0, y0: baseY + 3.72, y1: baseY + totalH });
          const vol = {
            id: 'procuratie_' + (side < 0 ? 'w' : 'e') + '_' + pi,
            cx: px, cz: pz, hx: depthD * 0.5, hz: gapW * 0.5, yaw: 0.0,
            y0: baseY, y1: baseY + totalH, interiorHeight: 0, isEnterable: false,
            kind: 'procuratie_sottoportego', district: 'piazza'
          };
          urbanVolumes.push(vol);
          allVolumes.push(vol);
          sottoporteghi.push({
            id: 'sotto_procuratie_' + (side < 0 ? 'w' : 'e') + '_' + pi,
            name: side < 0 ? '西拱廊暗巷石窟道' : '东拱廊暗巷石窟道',
            x: px, y: baseY, z: pz, yaw: faceYaw, width: tunW, height: gfH, length: depthD
          });
        }
      }
    }

    // ========================================================================
    // QUARTER 1: HERO (-90, -92) CALLE DEI SOSPIRI (BRIDGE OF SIGHS CANYON!)
    // & NORTH-EAST OLD TOWN / NORTH-OF-CATHEDRAL LABYRINTH
    // ========================================================================
    let sighsPalW = null, sighsPalE = null;
    {
      // Signature twin 5-story Gothic palaces tightly framing (-90.0, -92.0) in a 4.0m dark canyon!
      sighsPalW = emitGothicTenement({
        id: 'sighs_palace_w', cx: -96.2, cz: -93.4, w: 8.4, d: 11.4, yaw: 0.0,
        stories: 5, palIdx: 0, useStucco: false, overhang: 'x', roofStyle: 1, district: 'canal_north'
      });
      sighsPalE = emitGothicTenement({
        id: 'sighs_palace_e', cx: -84.7, cz: -97.6, w: 6.6, d: 11.4, yaw: 0.0,
        stories: 5, palIdx: 3, useStucco: false, overhang: 'x', roofStyle: 0, district: 'canal_north'
      });
      // Immediately anchor our signature carved limestone Bridge of Sighs overhead at z ≈ -95.0!
      const heroBridge = buildVerifiedSkybridge(mb, glassMb, sighsPalW, sighsPalE, {
        id: 'bridge_of_sighs_hero_90_92', kind: 'sighs', width: 2.65, height: 3.35, y: 5.35, embed: 0.65, tBias: 0.50, tramSamples
      });
      if (heroBridge) skybridges.push(heroBridge);

      // Dim warm amber alley sconce tucked on the West palace wall near (-90, -92)
      tryAddAlleySconce(-91.75, -90.8, Math.PI * 0.5, 0.26, true);
      // Alley barrels tucked strictly against walls (clear of 4.0m center lane!)
      const bY90 = getTerrainMeshHeight(-91.5, -89.2);
      mb.pushBarrel(-91.52, bY90, -89.2, 0.92, null);
      mb.pushCrate(-88.45, getTerrainMeshHeight(-88.45, -94.2), -94.2, 0.78, 0.72, 0.78, 0.12);
      alleyCorridors.push({ id: 'calle_dei_sospiri', x0: -90.0, z0: -87.0, x1: -90.0, z1: -101.0, width: 4.0, wallHeight: 18.8 });

      // Continue the narrow dark canyon NORTH of (-90, -92) with flanking palaces, bracing arch & Sottoportego!
      const northHeroSpecs = [
        // Tight East flank opposite palazzo_16 (-96.5, -108) -> creates unbroken 3.8m dark canyon continuing north!
        { id: 'sighs_north_e1', cx: -83.8, cz: -112.0, w: 7.6, d: 11.4, yaw: 0.0, stories: 4, palIdx: 1, overhang: 'x', roofStyle: 2, district: 'canal_north', tightPalazzo: true, skipNavCheck: true },
        // Walk-through vaulted Sottoportego piercing north-south at (-89.5, -125.0)!
        { id: 'sotto_north_canyon', cx: -89.5, cz: -125.0, w: 13.0, d: 8.6, yaw: 0.0, stories: 4, palIdx: 2, useStucco: false, roofStyle: 1, district: 'canal_north', tightPalazzo: true, skipNavCheck: true,
          sottoportego: { axis: 'z', width: 3.6, height: 3.80, name: '黑河拱廊石窟暗道' } },
        // Flanking canyon blocks north of Sottoportego hugging BOTH Fondamente of Rio di Santa Sofia (z = -155.0)!
        { id: 'cn_block_e2', cx: -83.4, cz: -141.6, w: 8.0, d: 10.6, yaw: 0.0, stories: 5, palIdx: 4, overhang: 'x', roofStyle: 0, streetAxis: 'z', district: 'canal_north', tightPalazzo: true, skipNavCheck: true },
        { id: 'cn_block_w2', cx: -97.2, cz: -167.2, w: 8.4, d: 10.2, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'x', roofStyle: 1, streetAxis: 'z', district: 'canal_north', tightPalazzo: true, skipNavCheck: true },
        { id: 'cn_block_e3', cx: -83.6, cz: -167.2, w: 8.2, d: 10.2, yaw: 0.0, stories: 4, palIdx: 2, overhang: 'x', roofStyle: 2, streetAxis: 'z', district: 'canal_north', tightPalazzo: true, skipNavCheck: true },
        { id: 'cn_block_e4', cx: -84.4, cz: -180.0, w: 8.4, d: 10.4, yaw: 0.0, stories: 5, palIdx: 1, overhang: 'x', roofStyle: 0, district: 'canal_north', tightPalazzo: true, skipNavCheck: true },
        { id: 'cn_block_w3', cx: -101.2, cz: -191.5, w: 8.8, d: 10.8, yaw: 0.0, stories: 4, palIdx: 2, overhang: 'x', roofStyle: 1, district: 'canal_north', tightPalazzo: true, skipNavCheck: true },
        { id: 'cn_block_e5', cx: -87.4, cz: -191.5, w: 9.2, d: 11.2, yaw: 0.0, stories: 4, palIdx: 4, overhang: 'x', roofStyle: 3, district: 'canal_north', tightPalazzo: true, skipNavCheck: true },
        // East of Tram north of Cathedral (x = -52..+56, z = -182..-112): Dark Abbey-North Urban Maze!
        { id: 'catn_0', cx: -48.0, cz: -120.0, w: 10.6, d: 10.4, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'both', roofStyle: 1, district: 'north_quarter' },
        { id: 'catn_1', cx: -33.4, cz: -120.0, w: 10.4, d: 10.6, yaw: 0.0, stories: 5, palIdx: 2, overhang: 'x', roofStyle: 0, district: 'north_quarter' },
        { id: 'catn_2', cx: -18.8, cz: -120.0, w: 10.4, d: 10.4, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'both', roofStyle: 2, district: 'north_quarter' },
        { id: 'catn_3', cx:  -3.6, cz: -120.0, w: 11.6, d: 9.8, yaw: 0.0, stories: 4, palIdx: 1, roofStyle: 1, district: 'north_quarter',
          sottoportego: { axis: 'z', width: 3.6, height: 3.80, name: '圣殿后巷拱顶穿堂' } },
        { id: 'catn_4', cx:  12.2, cz: -120.0, w: 10.8, d: 10.6, yaw: 0.0, stories: 5, palIdx: 4, overhang: 'x', roofStyle: 0, district: 'north_quarter' },
        { id: 'catn_5', cx:  27.0, cz: -120.0, w: 10.6, d: 10.4, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'both', roofStyle: 2, district: 'north_quarter' },
        { id: 'catn_6', cx:  41.8, cz: -120.0, w: 10.4, d: 10.6, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'x', roofStyle: 1, district: 'north_quarter' },
        { id: 'catn_7', cx:  56.6, cz: -120.0, w: 10.6, d: 10.4, yaw: 0.0, stories: 5, palIdx: 1, overhang: 'both', roofStyle: 0, district: 'north_quarter' },
        { id: 'catn_8', cx: -48.0, cz: -135.2, w: 10.4, d: 11.0, yaw: 0.0, stories: 5, palIdx: 2, overhang: 'both', roofStyle: 0, district: 'north_quarter' },
        { id: 'catn_9', cx: -33.4, cz: -135.2, w: 10.6, d: 10.8, yaw: 0.0, stories: 4, palIdx: 4, overhang: 'z', roofStyle: 1, district: 'north_quarter' },
        { id: 'catn_10', cx: -18.8, cz: -135.2, w: 10.4, d: 11.0, yaw: 0.0, stories: 5, palIdx: 0, overhang: 'x', roofStyle: 2, district: 'north_quarter' },
        { id: 'catn_11', cx:  -3.6, cz: -135.2, w: 11.2, d: 10.8, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'z', roofStyle: 0, district: 'north_quarter' },
        { id: 'catn_12', cx:  12.2, cz: -135.2, w: 10.6, d: 11.0, yaw: 0.0, stories: 4, palIdx: 1, overhang: 'both', roofStyle: 1, district: 'north_quarter' },
        { id: 'catn_13', cx:  27.0, cz: -135.2, w: 10.6, d: 10.8, yaw: 0.0, stories: 5, palIdx: 2, overhang: 'x', roofStyle: 2, district: 'north_quarter' },
        { id: 'catn_14', cx:  41.8, cz: -135.2, w: 10.4, d: 10.8, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'z', roofStyle: 0, district: 'north_quarter' },
        { id: 'catn_15', cx: -48.0, cz: -151.0, w: 10.4, d: 11.2, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'x', roofStyle: 1, district: 'north_quarter' },
        { id: 'catn_16', cx: -33.4, cz: -151.0, w: 10.6, d: 11.0, yaw: 0.0, stories: 5, palIdx: 1, overhang: 'both', roofStyle: 0, district: 'north_quarter' },
        { id: 'catn_17', cx: -18.8, cz: -151.0, w: 10.4, d: 11.2, yaw: 0.0, stories: 4, palIdx: 4, overhang: 'x', roofStyle: 2, district: 'north_quarter' },
        { id: 'catn_18', cx:  -3.6, cz: -151.0, w: 10.8, d: 11.0, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'z', roofStyle: 1, district: 'north_quarter' },
        { id: 'catn_19', cx:  12.2, cz: -151.0, w: 10.6, d: 10.8, yaw: 0.0, stories: 5, palIdx: 2, overhang: 'both', roofStyle: 0, district: 'north_quarter' },
        { id: 'catn_20', cx: -26.0, cz: -168.0, w: 11.0, d: 11.0, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'both', roofStyle: 1, district: 'north_quarter' },
        { id: 'catn_21', cx: -10.8, cz: -168.0, w: 10.8, d: 11.0, yaw: 0.0, stories: 4, palIdx: 1, overhang: 'x', roofStyle: 0, district: 'north_quarter' },
        { id: 'catn_22', cx:   4.2, cz: -166.5, w: 10.4, d: 10.2, yaw: 0.0, stories: 4, palIdx: 4, overhang: 'x', roofStyle: 2, district: 'north_quarter' }
      ];
      for (const sp of northHeroSpecs) {
        if (canPlaceUrbanBlock(sp)) emitGothicTenement(sp);
      }
      // Hidden Campiello courtyard well in North Quarter
      emitCampielloWell(-11.2, -127.6);
    }

    // ========================================================================
    // QUARTER 2: WEST OLD TOWN LABYRINTH (BETWEEN PIAZZA WEST PROCURATIE & CANAL!)
    // Dense 3-to-5 story Gothic tenements with 3.6-4.4m claustrophobic alleys,
    // 90-degree blind ambush corners, hidden Campiello & walk-through Sottoportego!
    // ========================================================================
    {
      const westOldTownSpecs = [
        // Column A (just west of Piazza West Procuratie -> hugs BOTH Fondamente of Rio di Palazzo at z = -42.0!)
        { id: 'wot_a0', cx: -75.0, cz: -53.8, w: 8.4, d: 10.2, yaw: 0.0, stories: 4, palIdx: 2, overhang: 'both', roofStyle: 1, streetAxis: 'z', district: 'west_old_town', skipNavCheck: true },
        { id: 'wot_a1', cx: -75.0, cz: -31.1, w: 8.4, d:  8.8, yaw: 0.0, stories: 5, palIdx: 0, overhang: 'both', roofStyle: 0, streetAxis: 'z', district: 'west_old_town', skipNavCheck: true },
        { id: 'wot_a2', cx: -75.0, cz: -17.4, w: 8.4, d: 11.6, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'x', roofStyle: 2, district: 'west_old_town' },
        { id: 'wot_a3', cx: -75.0, cz:  -1.0, w: 8.4, d: 11.4, yaw: 0.0, stories: 5, palIdx: 1, overhang: 'both', roofStyle: 1, district: 'west_old_town', tightPalazzo: true },
        { id: 'wot_a4', cx: -75.0, cz:  11.8, w: 8.4, d:  8.6, yaw: 0.0, stories: 4, palIdx: 4, overhang: 'x', roofStyle: 0, district: 'west_old_town', skipNavCheck: true },
        { id: 'wot_a5', cx: -75.0, cz:  32.6, w: 8.4, d: 11.4, yaw: 0.0, stories: 4, palIdx: 2, overhang: 'both', roofStyle: 2, district: 'west_old_town', tightPalazzo: true, skipNavCheck: true },
        { id: 'wot_a6', cx: -75.0, cz:  47.2, w: 8.4, d: 10.2, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'x', roofStyle: 1, district: 'west_old_town', tightPalazzo: true },

        // Column B (center spine x=-87.6 -> hugs Rio di Palazzo North Fondamenta; South slot -31.1 is enterable mask_atelier!)
        { id: 'wot_b0', cx: -87.6, cz: -53.8, w: 8.6, d: 10.2, yaw: 0.0, stories: 5, palIdx: 1, overhang: 'both', roofStyle: 0, streetAxis: 'z', district: 'west_old_town', skipNavCheck: true },
        // Walk-through Sottoportego piercing West Old Town canyon!
        { id: 'wot_sotto_1', cx: -87.6, cz: -17.4, w: 8.8, d: 11.4, yaw: 0.0, stories: 5, palIdx: 0, useStucco: false, roofStyle: 1, district: 'west_old_town', skipNavCheck: true,
          sottoportego: { axis: 'x', width: 3.55, height: 3.78, name: '旧城幽暗穿堂拱廊' } },
        { id: 'wot_b3', cx: -87.6, cz:  -1.0, w: 8.6, d: 11.4, yaw: 0.0, stories: 4, palIdx: 4, overhang: 'both', roofStyle: 2, district: 'west_old_town' },
        { id: 'wot_b4', cx: -87.6, cz:  11.8, w: 8.6, d:  8.8, yaw: 0.0, stories: 5, palIdx: 2, overhang: 'x', roofStyle: 0, district: 'west_old_town', skipNavCheck: true },
        { id: 'wot_b5', cx: -88.2, cz:  32.6, w: 8.6, d: 11.0, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'both', roofStyle: 1, district: 'west_old_town', skipNavCheck: true },

        // Column C (canal-back spine x=-100.4 -> South Fondamenta of Rio di Palazzo & tight dark Venetian lanes!)
        { id: 'wot_c1', cx: -100.4, cz: -31.1, w: 8.2, d: 8.8, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'x', roofStyle: 2, streetAxis: 'z', district: 'west_old_town', tightPalazzo: true, skipNavCheck: true },
        { id: 'wot_c2', cx: -101.2, cz:  -8.5, w: 8.4, d: 10.8, yaw: 0.0, stories: 5, palIdx: 1, overhang: 'both', roofStyle: 0, district: 'west_old_town', tightPalazzo: true, skipNavCheck: true },
        { id: 'wot_c3', cx: -102.0, cz:  34.5, w: 8.4, d: 10.6, yaw: 0.0, stories: 4, palIdx: 4, overhang: 'x', roofStyle: 1, district: 'west_old_town', tightPalazzo: true, skipNavCheck: true },
        { id: 'wot_c4', cx: -112.0, cz:  50.0, w: 9.0, d: 11.0, yaw: 0.03, stories: 4, palIdx: 2, overhang: 'both', roofStyle: 0, district: 'west_old_town', tightPalazzo: true },
        { id: 'wot_c5', cx: -108.0, cz:  68.0, w: 9.4, d: 11.0, yaw: -0.03, stories: 4, palIdx: 3, overhang: 'x', roofStyle: 2, district: 'west_old_town', tightPalazzo: true },
        { id: 'wot_c6', cx: -120.0, cz:  88.0, w: 9.2, d: 11.2, yaw: 0.04, stories: 5, palIdx: 0, overhang: 'both', roofStyle: 1, district: 'west_old_town', tightPalazzo: true },
        { id: 'wot_c7', cx: -110.0, cz:  88.0, w: 8.8, d: 10.8, yaw: -0.03, stories: 4, palIdx: 1, overhang: 'x', roofStyle: 0, district: 'west_old_town', tightPalazzo: true },
        { id: 'wot_c8', cx: -128.0, cz: 132.0, w: 9.0, d: 11.0, yaw: 0.04, stories: 4, palIdx: 4, overhang: 'x', roofStyle: 2, district: 'west_old_town', tightPalazzo: true }
      ];
      for (const sp of westOldTownSpecs) {
        if (canPlaceUrbanBlock(sp)) emitGothicTenement(sp);
      }
      // Hidden Campiello courtyard well tucked off the main x=-81.3 alley spine into the side cross-lane at (-76.2, -25.1)
      emitCampielloWell(-76.2, -25.1);
      tryAddAlleySconce(-79.3, -14.0, Math.PI * 0.5, 0.25, true);
      tryAddAlleySconce(-83.0,  14.0, -Math.PI * 0.5, 0.25, false);
      tryAddAlleySconce(-79.3, -31.0, Math.PI * 0.5, 0.25, false);
      alleyCorridors.push(
        { id: 'calle_west_main', x0: -81.3, z0: -38.0, x1: -81.3, z1: 16.0, width: 4.2, wallHeight: 17.5 },
        { id: 'calle_west_procuratie', x0: -68.2, z0: -38.0, x1: -68.2, z1: 48.0, width: 4.0, wallHeight: 16.0 }
      );
    }

    // ========================================================================
    // QUARTER 3: EAST PIAZZA BACK-ALLEY LABYRINTH (x = +69..+94, z = -44..+62)
    // Razor-tight 3.8m dark alley behind East Procuratie, linked by the 4 East
    // Procuratie Sottoporteghi & framed before the East Tram corridor!
    // ========================================================================
    {
      const eastBackSpecs = [
        { id: 'ep_0', cx: 74.2, cz: -34.0, w: 8.6, d: 12.2, yaw: 0.0, stories: 4, palIdx: 1, overhang: 'both', roofStyle: 0, district: 'east_old_town' },
        { id: 'ep_1', cx: 74.2, cz: -17.4, w: 8.6, d: 11.8, yaw: 0.0, stories: 5, palIdx: 3, overhang: 'x', roofStyle: 1, district: 'east_old_town' },
        { id: 'ep_2', cx: 74.2, cz:  -1.0, w: 8.6, d: 11.8, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'both', roofStyle: 2, district: 'east_old_town' },
        { id: 'ep_3', cx: 74.2, cz:  15.6, w: 8.6, d: 11.8, yaw: 0.0, stories: 5, palIdx: 2, overhang: 'x', roofStyle: 0, district: 'east_old_town',
          sottoportego: { axis: 'x', width: 3.55, height: 3.78, name: '月影东巷石拱穿堂' } },
        { id: 'ep_4', cx: 74.2, cz:  32.2, w: 8.6, d: 11.8, yaw: 0.0, stories: 4, palIdx: 4, overhang: 'both', roofStyle: 1, district: 'east_old_town' },
        { id: 'ep_5', cx: 74.2, cz:  48.8, w: 8.6, d: 11.6, yaw: 0.0, stories: 4, palIdx: 1, overhang: 'x', roofStyle: 2, district: 'east_old_town' },
        // Second row East of Back-Alley (x = 87.2 -> creates 4.2m dark canyon at x = 80.7!)
        { id: 'ep_6', cx: 87.2, cz: -30.0, w: 8.6, d: 11.4, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'x', roofStyle: 1, district: 'east_old_town' },
        { id: 'ep_7', cx: 87.2, cz: -14.0, w: 8.6, d: 11.4, yaw: 0.0, stories: 5, palIdx: 4, overhang: 'both', roofStyle: 0, district: 'east_old_town' },
        { id: 'ep_8', cx: 87.2, cz:   2.2, w: 8.6, d: 11.4, yaw: 0.0, stories: 4, palIdx: 2, overhang: 'x', roofStyle: 2, district: 'east_old_town' },
        { id: 'ep_9', cx: 87.2, cz:  18.4, w: 8.6, d: 11.4, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'both', roofStyle: 1, district: 'east_old_town' },
        { id: 'ep_10', cx: 86.2, cz: 34.4, w: 8.2, d: 10.6, yaw: 0.0, stories: 4, palIdx: 1, overhang: 'x', roofStyle: 0, district: 'east_old_town' },
        // East of Tram (x = +110..+156, z = -34..+66): Venetian Canal-Quarter flanking BOTH Fondamente of Rio dell'Osmarin (x = +125.4)!
        { id: 'ep_11', cx: 114.2, cz: -27.5, w: 9.0, d: 10.4, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'both', roofStyle: 1, streetAxis: 'x', district: 'east_old_town' },
        { id: 'ep_12', cx: 136.8, cz: -27.5, w: 9.2, d: 10.4, yaw: 0.0, stories: 5, palIdx: 2, overhang: 'x', roofStyle: 0, streetAxis: 'x', district: 'east_old_town' },
        { id: 'ep_13', cx: 150.2, cz: -27.5, w: 9.4, d: 10.4, yaw: 0.03, stories: 4, palIdx: 5, overhang: 'both', roofStyle: 2, streetAxis: 'x', district: 'east_old_town' },
        { id: 'ep_14', cx: 114.2, cz:  -4.0, w: 9.0, d: 10.8, yaw: 0.0, stories: 5, palIdx: 4, overhang: 'x', roofStyle: 0, streetAxis: 'x', district: 'east_old_town' },
        { id: 'ep_15', cx: 136.8, cz:  -4.0, w: 9.2, d: 10.8, yaw: 0.0, stories: 4, palIdx: 1, overhang: 'both', roofStyle: 1, streetAxis: 'x', district: 'east_old_town' },
        { id: 'ep_16', cx: 150.2, cz:  -4.0, w: 9.4, d: 10.8, yaw: -0.03, stories: 4, palIdx: 6, overhang: 'x', roofStyle: 2, streetAxis: 'x', district: 'east_old_town' },
        // (114.2, 8.2) is enterable osmarin_bacaro; (136.8, 26.6) is enterable osmarin_music_salon!
        { id: 'ep_18', cx: 136.8, cz:   8.2, w: 9.2, d:  8.8, yaw: 0.0, stories: 5, palIdx: 0, overhang: 'x', roofStyle: 0, streetAxis: 'x', district: 'east_old_town' },
        { id: 'ep_19', cx: 114.2, cz:  26.6, w: 9.0, d: 10.6, yaw: 0.0, stories: 4, palIdx: 1, overhang: 'both', roofStyle: 2, streetAxis: 'x', district: 'east_old_town' },
        { id: 'ep_21', cx: 114.2, cz:  41.2, w: 9.0, d: 10.4, yaw: 0.0, stories: 5, palIdx: 2, overhang: 'both', roofStyle: 0, streetAxis: 'x', district: 'east_old_town' },
        { id: 'ep_22', cx: 136.8, cz:  41.2, w: 9.2, d: 10.4, yaw: 0.0, stories: 4, palIdx: 5, overhang: 'x', roofStyle: 2, streetAxis: 'x', district: 'east_old_town' },
        { id: 'ep_23', cx: 114.2, cz:  61.8, w: 9.0, d:  9.2, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'x', roofStyle: 1, streetAxis: 'x', district: 'east_old_town' },
        { id: 'ep_24', cx: 136.8, cz:  61.8, w: 9.2, d:  9.2, yaw: 0.0, stories: 4, palIdx: 6, overhang: 'both', roofStyle: 0, streetAxis: 'x', district: 'east_old_town' }
      ];
      for (const sp of eastBackSpecs) {
        if (canPlaceUrbanBlock(sp)) emitGothicTenement(sp);
      }
      tryAddAlleySconce(69.6, 2.0, Math.PI * 0.5, 0.25, false);
      tryAddAlleySconce(80.7, -14.0, -Math.PI * 0.5, 0.25, false);
      alleyCorridors.push(
        { id: 'calle_east_procuratie', x0: 67.7, z0: -34.0, x1: 67.7, z1: 48.0, width: 4.0, wallHeight: 16.5 },
        { id: 'calle_east_inner', x0: 80.7, z0: -30.0, x1: 80.7, z1: 30.0, width: 4.2, wallHeight: 17.0 }
      );
    }

    // ========================================================================
    // QUARTER 4: WEST-OF-CANAL OLD TOWN & CLOCKWORK QUARTER (45+ DENSE BLOCKS!)
    // Packed layered Venetian urban blocks with tight 3.6-4.4m alleys, 90-deg
    // ambush corners, hidden Campielli & 3 walk-through Sottoporteghi!
    // ========================================================================
    {
      // Dense structured grid with intentional Venetian street offsets (3.8-4.4m canyons!)
      // Zone 4A: Inner West Bank (x = -238..-160, z = -205..-88) — hugs BOTH Fondamente of Rio dei Mendicanti (z = -155.0)!
      const wColsNorth = [-166.0, -180.4, -194.8, -209.2, -223.6, -238.0];
      const wRowsNorth = [-198.0, -182.6, -167.4, -142.8, -127.6, -112.4, -97.6];
      for (let ri = 0; ri < wRowsNorth.length; ri++) {
        for (let ci = 0; ci < wColsNorth.length; ci++) {
          // Leave two tiny hidden Campiello courtyards open + (ri===3 && ci===2) for enterable mendicanti_florist!
          if ((ri === 2 && ci === 2) || (ri === 4 && ci === 4) || (ri === 3 && ci === 2)) continue;
          const jitterX = ((ri & 1) ? 0.65 : -0.55);
          const nearRioRow = (ri === 2 || ri === 3);
          const sp = {
            id: 'wb_n_' + ri + '_' + ci,
            cx: wColsNorth[ci] + jitterX,
            cz: wRowsNorth[ri],
            w: 10.2, d: 10.8, yaw: nearRioRow ? 0.0 : (((ri + ci) % 5 === 0) ? 0.028 : 0.0),
            stories: 3 + ((ri + ci * 2) % 3),
            palIdx: (ri * 3 + ci) % 7,
            overhang: ((ri + ci) % 2 === 0) ? 'x' : 'both',
            roofStyle: (ri + ci) % 4,
            streetAxis: nearRioRow ? 'z' : undefined,
            district: 'west_bank',
            tightPalazzo: true
          };
          // Pierce 2 dramatic walk-through Sottoporteghi in the West-Bank North labyrinth!
          if (ri === 3 && ci === 1) {
            sp.sottoportego = { axis: 'z', width: 3.6, height: 3.78, name: '西岸钟表暗巷穿堂' };
          } else if (ri === 5 && ci === 3) {
            sp.sottoportego = { axis: 'x', width: 3.6, height: 3.78, name: '黑河西岸石窟拱廊' };
          }
          if (canPlaceUrbanBlock(sp)) emitGothicTenement(sp);
        }
      }
      emitCampielloWell(-194.2, -167.4);

      // Zone 4B: Central & South West Bank (x = -268..-166, z = -64..+145)
      const wColsSouth = [-170.0, -184.4, -198.8, -213.2, -227.6, -242.0, -256.4];
      const wRowsSouth = [-58.0, -42.4, -26.8, -11.2, 24.0, 40.0, 56.0, 72.0, 88.0, 104.0, 120.0, 136.0];
      for (let ri = 0; ri < wRowsSouth.length; ri++) {
        for (let ci = 0; ci < wColsSouth.length; ci++) {
          if ((ri === 1 && ci === 1) || (ri === 7 && ci === 4)) continue; // Hidden Campiello squares!
          const sp = {
            id: 'wb_s_' + ri + '_' + ci,
            cx: wColsSouth[ci] + ((ri & 1) ? -0.7 : 0.7),
            cz: wRowsSouth[ri],
            w: 10.2, d: 11.4, yaw: 0.0,
            stories: 3 + ((ri * 2 + ci) % 3),
            palIdx: (ri + ci * 2) % 5,
            overhang: ((ri + ci) % 2 === 0) ? 'both' : 'x',
            roofStyle: (ri * 2 + ci) % 4,
            district: 'west_bank',
            tightPalazzo: true
          };
          if (ri === 2 && ci === 0) {
            sp.sottoportego = { axis: 'z', width: 3.55, height: 3.78, name: '黑河西区幽深拱廊' };
          } else if (ri === 6 && ci === 2) {
            sp.sottoportego = { axis: 'x', width: 3.55, height: 3.78, name: '运河西坊石拱暗道' };
          }
          if (canPlaceUrbanBlock(sp)) emitGothicTenement(sp);
        }
      }
      emitCampielloWell(-185.0, -42.4);
      tryAddAlleySconce(-173.2, -135.6, Math.PI * 0.5, 0.25, false);
      tryAddAlleySconce(-191.6, -26.8, Math.PI * 0.5, 0.25, false);
      tryAddAlleySconce(-206.0, 56.0, Math.PI * 0.5, 0.25, false);
    }

    // ========================================================================
    // QUARTER 5: NORTH-WEST ABBEY CLOISTER QUARTER & SOUTH-WEST DOCKLANDS MAZE
    // ========================================================================
    {
      // 5A. NW Abbey & Asylum Cloister Quarter (x = -345..-250, z = -255..-150)
      const abbeySpecs = [
        { id: 'abb_0', cx: -252.0, cz: -244.0, w: 10.4, d: 10.6, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'both', roofStyle: 1, district: 'abbey' },
        { id: 'abb_1', cx: -266.6, cz: -244.0, w: 10.4, d: 10.6, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'x', roofStyle: 0, district: 'abbey' },
        { id: 'abb_2', cx: -281.2, cz: -244.0, w: 10.4, d: 10.6, yaw: 0.0, stories: 5, palIdx: 2, overhang: 'both', roofStyle: 1, district: 'abbey' },
        { id: 'abb_3', cx: -295.8, cz: -244.0, w: 10.4, d: 10.6, yaw: 0.0, stories: 4, palIdx: 1, overhang: 'x', roofStyle: 2, district: 'abbey' },
        { id: 'abb_4', cx: -310.4, cz: -244.0, w: 10.4, d: 10.6, yaw: 0.0, stories: 5, palIdx: 0, overhang: 'both', roofStyle: 0, district: 'abbey' },
        { id: 'abb_5', cx: -325.0, cz: -244.0, w: 10.4, d: 10.6, yaw: 0.0, stories: 4, palIdx: 4, overhang: 'x', roofStyle: 1, district: 'abbey' },
        { id: 'abb_6', cx: -325.0, cz: -228.0, w: 10.4, d: 11.4, yaw: 0.0, stories: 5, palIdx: 2, overhang: 'both', roofStyle: 0, district: 'abbey' },
        { id: 'abb_7', cx: -325.0, cz: -212.0, w: 10.4, d: 11.4, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'x', roofStyle: 1, district: 'abbey' },
        { id: 'abb_8', cx: -325.0, cz: -196.0, w: 10.4, d: 11.4, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'both', roofStyle: 2, district: 'abbey' },
        { id: 'abb_9', cx: -325.0, cz: -180.0, w: 10.4, d: 11.4, yaw: 0.0, stories: 5, palIdx: 1, overhang: 'x', roofStyle: 0, district: 'abbey' },
        { id: 'abb_10', cx: -310.4, cz: -180.0, w: 10.4, d: 11.4, yaw: 0.0, stories: 4, palIdx: 4, overhang: 'both', roofStyle: 1, district: 'abbey' },
        { id: 'abb_11', cx: -295.8, cz: -180.0, w: 10.4, d: 11.4, yaw: 0.0, stories: 4, palIdx: 2, overhang: 'x', roofStyle: 2, district: 'abbey' },
        { id: 'abb_12', cx: -281.2, cz: -180.0, w: 10.4, d: 11.4, yaw: 0.0, stories: 5, palIdx: 0, overhang: 'both', roofStyle: 0, district: 'abbey' },
        { id: 'abb_13', cx: -266.6, cz: -180.0, w: 10.4, d: 11.4, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'x', roofStyle: 1, district: 'abbey',
          sottoportego: { axis: 'z', width: 3.6, height: 3.80, name: '修道院暗巷拱门' } },
        { id: 'abb_14', cx: -252.0, cz: -180.0, w: 10.4, d: 11.4, yaw: 0.0, stories: 4, palIdx: 1, overhang: 'both', roofStyle: 0, district: 'abbey' },
        { id: 'abb_15', cx: -310.4, cz: -164.0, w: 10.4, d: 11.2, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'x', roofStyle: 1, district: 'abbey' },
        { id: 'abb_16', cx: -295.8, cz: -164.0, w: 10.4, d: 11.2, yaw: 0.0, stories: 5, palIdx: 4, overhang: 'both', roofStyle: 2, district: 'abbey' },
        { id: 'abb_17', cx: -281.2, cz: -164.0, w: 10.4, d: 11.2, yaw: 0.0, stories: 4, palIdx: 2, overhang: 'x', roofStyle: 0, district: 'abbey' },
        { id: 'abb_18', cx: -266.6, cz: -164.0, w: 10.4, d: 11.2, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'both', roofStyle: 1, district: 'abbey' },
        { id: 'abb_19', cx: -252.0, cz: -164.0, w: 10.4, d: 11.2, yaw: 0.0, stories: 5, palIdx: 1, overhang: 'x', roofStyle: 0, district: 'abbey' }
      ];
      for (const sp of abbeySpecs) {
        if (canPlaceUrbanBlock(sp)) emitGothicTenement(sp);
      }

      // 5B. SW Docklands & Maritime Warehouse Quarter (x = -365..-298, z = +168..+308)
      const dockCols = [-306.0, -320.4, -334.8, -349.2, -363.6];
      const dockRows = [176.0, 192.0, 208.0, 224.0, 266.0, 282.0, 298.0];
      for (let ri = 0; ri < dockRows.length; ri++) {
        for (let ci = 0; ci < dockCols.length; ci++) {
          if (ri === 2 && ci === 2) continue; // Dockyard Campiello
          const sp = {
            id: 'dock_' + ri + '_' + ci,
            cx: dockCols[ci],
            cz: dockRows[ri],
            w: 10.2, d: 11.4, yaw: 0.0,
            stories: 3 + ((ri + ci) % 2),
            palIdx: (ri * 2 + ci) % 5,
            overhang: ((ri + ci) % 2 === 0) ? 'x' : 'both',
            roofStyle: (ri + ci) % 3,
            district: 'docklands',
            tightPalazzo: true
          };
          if (ri === 3 && ci === 1) {
            sp.sottoportego = { axis: 'z', width: 3.6, height: 3.78, name: '码头货仓石窟暗道' };
          }
          if (canPlaceUrbanBlock(sp)) emitGothicTenement(sp);
        }
      }
      tryAddAlleySconce(-313.2, 208.0, Math.PI * 0.5, 0.25, false);
      tryAddAlleySconce(-288.5, -172.0, Math.PI * 0.5, 0.25, false);
    }

    // ========================================================================
    // QUARTER 6 (ROUND 9): STRADA NUOVA DEL NORD, EASTERN ARSENALE VECCHIO &
    // WESTERN SANTA CHIARA OUTER CANAL SESTIERE!
    // ========================================================================
    {
      const outerDistrictSpecs = [
        // 6A. Strada Nuova del Nord flanking the gaslit avenue between Cathedral North Quarter & North City Gate!
        { id: 'sn_w0', cx: -14.5, cz: -292.0, w: 10.0, d: 11.0, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'x', roofStyle: 1, streetAxis: 'x', district: 'city_gate' },
        { id: 'sn_e0', cx:  14.5, cz: -292.0, w: 10.0, d: 11.0, yaw: 0.0, stories: 4, palIdx: 2, overhang: 'x', roofStyle: 0, streetAxis: 'x', district: 'city_gate' },
        { id: 'sn_w1', cx: -14.5, cz: -255.0, w: 10.0, d: 11.2, yaw: 0.0, stories: 5, palIdx: 1, overhang: 'both', roofStyle: 2, streetAxis: 'x', district: 'city_gate' },
        { id: 'sn_e1', cx:  14.5, cz: -255.0, w: 10.0, d: 11.2, yaw: 0.0, stories: 4, palIdx: 4, overhang: 'both', roofStyle: 1, streetAxis: 'x', district: 'city_gate' },
        { id: 'sn_w2', cx: -14.5, cz: -214.0, w: 10.2, d: 11.2, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'x', roofStyle: 0, streetAxis: 'x', district: 'city_gate' },
        { id: 'sn_e2', cx:  14.5, cz: -214.0, w: 10.2, d: 11.2, yaw: 0.0, stories: 5, palIdx: 5, overhang: 'x', roofStyle: 2, streetAxis: 'x', district: 'city_gate' },
        { id: 'sn_w3', cx: -14.5, cz: -194.0, w: 10.2, d: 11.0, yaw: 0.0, stories: 4, palIdx: 6, overhang: 'both', roofStyle: 1, streetAxis: 'x', district: 'city_gate' },
        { id: 'sn_e3', cx:  14.5, cz: -194.0, w: 10.2, d: 11.0, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'both', roofStyle: 0, streetAxis: 'x', district: 'city_gate' },
        // Second-row blocks behind Strada Nuova East (forming narrow side-alleys!)
        { id: 'sn_e4', cx:  29.2, cz: -292.0, w: 10.2, d: 11.2, yaw: 0.03, stories: 4, palIdx: 1, overhang: 'x', roofStyle: 1, district: 'city_gate' },
        { id: 'sn_e5', cx:  29.2, cz: -274.0, w: 10.2, d: 11.2, yaw: -0.02, stories: 5, palIdx: 4, overhang: 'both', roofStyle: 0, district: 'city_gate' },
        { id: 'sn_e6', cx:  29.2, cz: -255.0, w: 10.2, d: 11.2, yaw: 0.02, stories: 4, palIdx: 2, overhang: 'x', roofStyle: 2, district: 'city_gate' },
        { id: 'sn_e7', cx:  29.2, cz: -236.0, w: 10.2, d: 11.2, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'both', roofStyle: 1, district: 'city_gate' },
        // East flank of North City Gate Checkpoint Plaza (balancing City Gate Guardhouse on West!)
        { id: 'sn_gate_e', cx: 14.5, cz: -318.0, w: 10.0, d: 10.6, yaw: 0.0, stories: 4, palIdx: 4, overhang: 'x', roofStyle: 1, streetAxis: 'x', district: 'city_gate' },

        // 6B. Eastern Arsenale Vecchio Shipyard Quarter (x = +168..+268, z = -26..+66)
        { id: 'ars_0', cx: 194.0, cz:  -8.0, w: 10.4, d: 11.0, yaw: 0.0, stories: 4, palIdx: 4, overhang: 'both', roofStyle: 1, streetAxis: 'z', district: 'arsenale' },
        { id: 'ars_1', cx: 210.0, cz: -14.0, w: 10.6, d: 10.8, yaw: 0.02, stories: 5, palIdx: 0, overhang: 'x', roofStyle: 0, streetAxis: 'z', district: 'arsenale' },
        { id: 'ars_2', cx: 226.0, cz:  -8.0, w: 10.4, d: 11.0, yaw: -0.02, stories: 4, palIdx: 2, overhang: 'both', roofStyle: 2, streetAxis: 'z', district: 'arsenale' },
        { id: 'ars_3', cx: 242.0, cz:  -4.0, w: 10.4, d: 11.0, yaw: 0.0, stories: 4, palIdx: 5, overhang: 'x', roofStyle: 1, district: 'arsenale' },
        { id: 'ars_4', cx: 194.0, cz:  48.0, w: 10.4, d: 11.0, yaw: 0.0, stories: 4, palIdx: 1, overhang: 'both', roofStyle: 0, streetAxis: 'z', district: 'arsenale' },
        { id: 'ars_5', cx: 210.0, cz:  52.0, w: 10.6, d: 10.8, yaw: -0.02, stories: 4, palIdx: 4, overhang: 'x', roofStyle: 1, district: 'arsenale',
          sottoportego: { axis: 'z', width: 3.6, height: 3.80, name: '古船坞南巷石拱穿堂' } },
        { id: 'ars_6', cx: 226.0, cz:  48.0, w: 10.4, d: 11.0, yaw: 0.02, stories: 5, palIdx: 3, overhang: 'both', roofStyle: 2, streetAxis: 'z', district: 'arsenale' },
        { id: 'ars_7', cx: 242.0, cz:  44.0, w: 10.4, d: 11.0, yaw: 0.0, stories: 4, palIdx: 6, overhang: 'x', roofStyle: 0, district: 'arsenale' },
        { id: 'ars_8', cx: 266.0, cz:   4.0, w: 10.8, d: 11.6, yaw: 0.0, stories: 3, palIdx: 4, overhang: 'x', roofStyle: 1, district: 'arsenale' },
        { id: 'ars_9', cx: 266.0, cz:  36.0, w: 10.8, d: 11.6, yaw: 0.0, stories: 3, palIdx: 0, overhang: 'x', roofStyle: 2, district: 'arsenale' },

        // 6C. Western Santa Chiara Outer Canal Sestiere (x = -376..-276, z = -124..+28)
        { id: 'sc_0',  cx: -282.0, cz: -64.0, w: 10.2, d: 11.0, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'both', roofStyle: 1, district: 'santa_chiara' },
        { id: 'sc_1',  cx: -298.0, cz: -64.0, w: 10.2, d: 11.0, yaw: 0.02, stories: 5, palIdx: 2, overhang: 'x', roofStyle: 0, district: 'santa_chiara' },
        { id: 'sc_2',  cx: -314.0, cz: -64.0, w: 10.2, d: 11.0, yaw: -0.02, stories: 4, palIdx: 1, overhang: 'both', roofStyle: 2, district: 'santa_chiara' },
        { id: 'sc_3',  cx: -332.0, cz: -46.0, w: 10.2, d: 11.0, yaw: 0.0, stories: 4, palIdx: 4, overhang: 'x', roofStyle: 1, district: 'santa_chiara',
          sottoportego: { axis: 'x', width: 3.6, height: 3.80, name: '苍月西坊石窟拱道' } },
        { id: 'sc_4',  cx: -332.0, cz: -30.0, w: 10.2, d: 11.0, yaw: 0.0, stories: 5, palIdx: 5, overhang: 'both', roofStyle: 0, district: 'santa_chiara' },
        { id: 'sc_5',  cx: -332.0, cz: -14.0, w: 10.2, d: 11.0, yaw: 0.02, stories: 4, palIdx: 3, overhang: 'x', roofStyle: 2, district: 'santa_chiara' },
        { id: 'sc_6',  cx: -282.0, cz:   2.0, w: 10.2, d: 11.0, yaw: 0.0, stories: 4, palIdx: 6, overhang: 'both', roofStyle: 1, district: 'santa_chiara' },
        { id: 'sc_7',  cx: -298.0, cz:   2.0, w: 10.2, d: 11.0, yaw: -0.02, stories: 4, palIdx: 0, overhang: 'x', roofStyle: 0, district: 'santa_chiara' },
        { id: 'sc_8',  cx: -314.0, cz:   2.0, w: 10.2, d: 11.0, yaw: 0.0, stories: 5, palIdx: 2, overhang: 'both', roofStyle: 1, district: 'santa_chiara' },
        { id: 'sc_9',  cx: -350.0, cz: -46.0, w: 10.4, d: 11.2, yaw: 0.03, stories: 4, palIdx: 1, overhang: 'x', roofStyle: 2, district: 'santa_chiara' },
        { id: 'sc_10', cx: -350.0, cz: -30.0, w: 10.4, d: 11.2, yaw: -0.03, stories: 4, palIdx: 4, overhang: 'both', roofStyle: 0, district: 'santa_chiara' },
        { id: 'sc_11', cx: -350.0, cz: -14.0, w: 10.4, d: 11.2, yaw: 0.0, stories: 4, palIdx: 5, overhang: 'x', roofStyle: 1, district: 'santa_chiara' }
      ];
      for (const sp of outerDistrictSpecs) {
        if (canPlaceUrbanBlock(sp)) emitGothicTenement(sp);
      }
    }

    // ========================================================================
    // QUARTER 7 (M2 EXPANSION): NORTH TERRAFERMA, ARSENALE NUOVO / SAN PIETRO,
    // SANTA CHIARA / SAN POLO / DOCKLANDS, ABBEY CLOISTER & LIDO INFILL!
    // ========================================================================
    {
      const m2InfillSpecs = [
        // 7A. North Terraferma Suburb flanking Via Terraferma & Northern Canal
        { id: 'tf_w0', cx: -34.0, cz: -378.0, w: 10.4, d: 10.6, yaw: 0.0, stories: 3, palIdx: 0, overhang: 'x', roofStyle: 1, district: 'city_gate' },
        { id: 'tf_e0', cx:  34.0, cz: -378.0, w: 10.4, d: 10.6, yaw: 0.0, stories: 3, palIdx: 2, overhang: 'x', roofStyle: 0, district: 'city_gate' },
        { id: 'tf_w1', cx: -34.0, cz: -418.0, w: 10.4, d: 10.8, yaw: 0.0, stories: 4, palIdx: 4, overhang: 'both', roofStyle: 2, district: 'city_gate' },
        { id: 'tf_e1', cx:  34.0, cz: -418.0, w: 10.4, d: 10.8, yaw: 0.0, stories: 3, palIdx: 1, overhang: 'both', roofStyle: 1, district: 'city_gate' },
        { id: 'tf_w2', cx: -52.0, cz: -396.0, w: 10.4, d: 11.0, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'x', roofStyle: 0, district: 'city_gate' },
        { id: 'tf_w3', cx: -52.0, cz: -438.0, w: 10.4, d: 11.0, yaw: 0.0, stories: 3, palIdx: 5, overhang: 'both', roofStyle: 1, district: 'city_gate' },
        { id: 'tf_e2', cx:  52.0, cz: -396.0, w: 10.4, d: 11.0, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'x', roofStyle: 2, district: 'city_gate' },
        { id: 'tf_e3', cx:  52.0, cz: -438.0, w: 10.4, d: 11.0, yaw: 0.0, stories: 3, palIdx: 4, overhang: 'both', roofStyle: 0, district: 'city_gate' },
        { id: 'tf_cw0', cx: -214.0, cz: -428.0, w: 10.0, d: 10.4, yaw: 0.0, stories: 4, palIdx: 2, overhang: 'x', roofStyle: 1, district: 'city_gate' },
        { id: 'tf_ce0', cx: -190.0, cz: -428.0, w: 10.0, d: 10.4, yaw: 0.0, stories: 3, palIdx: 6, overhang: 'x', roofStyle: 0, district: 'city_gate' },

        // 7B. East Arsenale Nuovo & San Pietro Quarter infill
        { id: 'sp_0', cx: 296.0, cz: -70.0, w: 10.8, d: 10.8, yaw: 0.0, stories: 4, palIdx: 4, overhang: 'x', roofStyle: 1, district: 'arsenale' },
        { id: 'sp_1', cx: 316.0, cz: -52.0, w: 10.4, d: 10.4, yaw: 0.0, stories: 3, palIdx: 0, overhang: 'both', roofStyle: 0, district: 'arsenale' },
        { id: 'sp_2', cx: 356.0, cz: -52.0, w: 10.4, d: 10.4, yaw: 0.0, stories: 4, palIdx: 2, overhang: 'x', roofStyle: 2, district: 'arsenale' },
        { id: 'sp_3', cx: 396.0, cz: -52.0, w: 10.6, d: 10.8, yaw: 0.0, stories: 4, palIdx: 1, overhang: 'both', roofStyle: 1, district: 'arsenale' },
        { id: 'sp_4', cx: 316.0, cz:   4.0, w: 10.4, d: 10.4, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'x', roofStyle: 0, district: 'arsenale' },
        { id: 'sp_5', cx: 356.0, cz:   4.0, w: 10.4, d: 10.4, yaw: 0.0, stories: 3, palIdx: 5, overhang: 'both', roofStyle: 1, district: 'arsenale',
          sottoportego: { axis: 'z', width: 3.6, height: 3.80, name: '雾港东巷拱廊穿堂' } },
        { id: 'sp_6', cx: 396.0, cz:   4.0, w: 10.6, d: 10.8, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'x', roofStyle: 2, district: 'arsenale' },
        { id: 'sp_7', cx: 326.0, cz:  48.0, w: 10.4, d: 10.6, yaw: 0.0, stories: 4, palIdx: 4, overhang: 'both', roofStyle: 0, district: 'arsenale' },
        { id: 'sp_8', cx: 372.0, cz:  48.0, w: 10.6, d: 10.8, yaw: 0.0, stories: 4, palIdx: 2, overhang: 'x', roofStyle: 1, district: 'arsenale' },
        { id: 'sp_9', cx: 348.0, cz:  92.0, w: 10.4, d: 10.6, yaw: 0.0, stories: 3, palIdx: 1, overhang: 'both', roofStyle: 2, district: 'arsenale' },
        { id: 'sp_10', cx: 394.0, cz:  92.0, w: 10.6, d: 10.8, yaw: 0.0, stories: 4, palIdx: 6, overhang: 'x', roofStyle: 0, district: 'arsenale' },
        { id: 'sp_11', cx: 396.0, cz: -14.0, w: 10.4, d: 10.8, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'both', roofStyle: 1, district: 'arsenale' },

        // 7C. West Santa Chiara, San Polo & Expanded Docklands infill
        { id: 'scw_0', cx: -384.0, cz: -74.0, w: 10.2, d: 10.8, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'x', roofStyle: 1, district: 'santa_chiara' },
        { id: 'scw_1', cx: -384.0, cz: -32.0, w: 10.2, d: 10.8, yaw: 0.0, stories: 4, palIdx: 2, overhang: 'both', roofStyle: 0, district: 'santa_chiara',
          sottoportego: { axis: 'x', width: 3.6, height: 3.80, name: '苍月西街石拱道' } },
        { id: 'scw_2', cx: -384.0, cz:  10.0, w: 10.2, d: 10.8, yaw: 0.0, stories: 5, palIdx: 4, overhang: 'x', roofStyle: 2, district: 'santa_chiara' },
        { id: 'scw_3', cx: -384.0, cz:  54.0, w: 10.2, d: 10.8, yaw: 0.0, stories: 4, palIdx: 1, overhang: 'both', roofStyle: 1, district: 'santa_chiara' },
        { id: 'scw_4', cx: -404.0, cz: -74.0, w: 10.4, d: 11.0, yaw: 0.0, stories: 4, palIdx: 5, overhang: 'x', roofStyle: 0, district: 'santa_chiara' },
        { id: 'scw_5', cx: -404.0, cz: -32.0, w: 10.4, d: 11.0, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'both', roofStyle: 2, district: 'santa_chiara' },
        { id: 'scw_6', cx: -404.0, cz:  10.0, w: 10.4, d: 11.0, yaw: 0.0, stories: 4, palIdx: 6, overhang: 'x', roofStyle: 1, district: 'santa_chiara' },
        { id: 'scw_7', cx: -404.0, cz:  54.0, w: 10.4, d: 11.0, yaw: 0.0, stories: 3, palIdx: 0, overhang: 'both', roofStyle: 0, district: 'santa_chiara' },
        { id: 'spolo_0', cx: -344.0, cz: 50.0, w: 10.4, d: 10.8, yaw: 0.0, stories: 4, palIdx: 2, overhang: 'x', roofStyle: 1, district: 'santa_chiara' },
        { id: 'spolo_1', cx: -344.0, cz: 70.0, w: 10.4, d: 10.8, yaw: 0.0, stories: 4, palIdx: 4, overhang: 'both', roofStyle: 0, district: 'santa_chiara' },
        { id: 'spolo_2', cx: -344.0, cz: 116.0, w: 10.4, d: 10.8, yaw: 0.0, stories: 4, palIdx: 1, overhang: 'x', roofStyle: 2, district: 'santa_chiara' },
        { id: 'spolo_3', cx: -304.0, cz:  92.0, w: 10.4, d: 10.8, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'both', roofStyle: 1, district: 'santa_chiara' },
        { id: 'dock_w0', cx: -400.0, cz: 195.0, w: 10.4, d: 10.8, yaw: 0.0, stories: 3, palIdx: 4, overhang: 'x', roofStyle: 0, district: 'docklands' },

        // 7D. NW Abbey Cloister Row & SE Lido Edge infill
        { id: 'abbc_0', cx: -358.0, cz: -230.0, w: 10.2, d: 10.4, yaw: 0.0, stories: 4, palIdx: 3, overhang: 'x', roofStyle: 1, district: 'abbey' },
        { id: 'abbc_1', cx: -358.0, cz: -198.0, w: 10.2, d: 10.4, yaw: 0.0, stories: 4, palIdx: 0, overhang: 'both', roofStyle: 0, district: 'abbey' },
        { id: 'abbc_2', cx: -394.0, cz: -236.0, w: 10.4, d: 10.8, yaw: 0.0, stories: 4, palIdx: 2, overhang: 'x', roofStyle: 2, district: 'abbey' },
        { id: 'abbc_3', cx: -394.0, cz: -192.0, w: 10.4, d: 10.8, yaw: 0.0, stories: 4, palIdx: 4, overhang: 'both', roofStyle: 1, district: 'abbey' },
        { id: 'lido_0', cx:  162.0, cz:  148.0, w: 10.2, d: 10.6, yaw: 0.0, stories: 3, palIdx: 1, overhang: 'x', roofStyle: 0, district: 'woods' },
        { id: 'lido_1', cx:  336.0, cz:  144.0, w: 10.4, d: 10.6, yaw: 0.0, stories: 3, palIdx: 5, overhang: 'both', roofStyle: 2, district: 'woods' },
        { id: 'lido_2', cx:  336.0, cz:  208.0, w: 10.4, d: 10.6, yaw: 0.0, stories: 3, palIdx: 2, overhang: 'x', roofStyle: 1, district: 'woods' },
        { id: 'lido_3', cx:  244.0, cz:  254.0, w: 10.2, d: 10.4, yaw: 0.0, stories: 3, palIdx: 0, overhang: 'both', roofStyle: 0, district: 'woods' }
      ];
      for (const sp of m2InfillSpecs) {
        if (canPlaceUrbanBlock(sp)) emitGothicTenement(sp);
      }
    }

    // ========================================================================
    // 4. AUTOMATIC NARROW-ALLEY CORRIDOR DETECTION & VERIFIED SKYBRIDGE / BRACING ARCH PASS
    // Scans all pairs of actual opposing multi-story building walls separated by
    // 3.4m <= gap <= 8.2m -> records narrow alley corridors & builds strictly
    // embedded Venetian Bridges of Sighs & Gothic Overhead Stone Bracing Arches!
    // ========================================================================
    {
      const usedPairs = new Set();
      if (sighsPalW && sighsPalE) usedPairs.add(sighsPalW.id + '|' + sighsPalE.id);
      const bridgeCenters = [];
      for (let i = 0; i < skybridges.length; i++) {
        bridgeCenters.push([0.5 * (skybridges[i].x0 + skybridges[i].x1), 0.5 * (skybridges[i].z0 + skybridges[i].z1)]);
      }

      let sighsCount = skybridges.length;
      let braceCount = 0;

      for (let i = 0; i < urbanVolumes.length; i++) {
        const a = urbanVolumes[i];
        if (a.kind === 'procuratie_sottoportego') continue;
        for (let j = i + 1; j < urbanVolumes.length; j++) {
          const b = urbanVolumes[j];
          if (b.kind === 'procuratie_sottoportego') continue;
          const distC = Math.hypot(a.cx - b.cx, a.cz - b.cz);
          if (distC > 24.0 || distC < 5.0) continue;
          const pKey = a.id + '|' + b.id;
          if (usedPairs.has(pKey)) continue;

          // Detect narrow dark alley canyon between parallel axis-aligned neighbors (gap 3.1m..5.0m!)
          if (Math.abs((a.yaw || 0) - (b.yaw || 0)) < 0.05) {
            const dx = Math.abs(a.cx - b.cx), dz = Math.abs(a.cz - b.cz);
            const gapX = dx - (a.hx + b.hx), gapZ = dz - (a.hz + b.hz);
            const ovX = Math.min(a.cx + a.hx, b.cx + b.hx) - Math.max(a.cx - a.hx, b.cx - b.hx);
            const ovZ = Math.min(a.cz + a.hz, b.cz + b.hz) - Math.max(a.cz - a.hz, b.cz - b.hz);

            let isAlley = false, mx = 0, mz = 0, wAlley = 0, ax0 = 0, az0 = 0, ax1 = 0, az1 = 0;
            if (gapX >= 3.0 && gapX <= 5.0 && ovZ >= 5.5) {
              isAlley = true;
              wAlley = gapX;
              mx = a.cx < b.cx ? (a.cx + a.hx + gapX * 0.5) : (b.cx + b.hx + gapX * 0.5);
              az0 = Math.max(a.cz - a.hz, b.cz - b.hz);
              az1 = Math.min(a.cz + a.hz, b.cz + b.hz);
              mz = 0.5 * (az0 + az1);
              ax0 = mx; ax1 = mx;
            } else if (gapZ >= 3.0 && gapZ <= 5.0 && ovX >= 5.5) {
              isAlley = true;
              wAlley = gapZ;
              mz = a.cz < b.cz ? (a.cz + a.hz + gapZ * 0.5) : (b.cz + b.hz + gapZ * 0.5);
              ax0 = Math.max(a.cx - a.hx, b.cx - b.hx);
              ax1 = Math.min(a.cx + a.hx, b.cx + b.hx);
              mx = 0.5 * (ax0 + ax1);
              az0 = mz; az1 = mz;
            }

            if (isAlley) {
              alleyCorridors.push({
                id: 'alley_' + a.id + '_' + b.id,
                x0: Number(ax0.toFixed(1)), z0: Number(az0.toFixed(1)),
                x1: Number(ax1.toFixed(1)), z1: Number(az1.toFixed(1)),
                width: Number(wAlley.toFixed(2)),
                wallHeight: Number(Math.min(a.y1 - a.y0, b.y1 - b.y0).toFixed(1)),
                district: a.district
              });

              // Curated overhead Bridge of Sighs or Gothic Stone Bracing Arch (spaced >= 22m apart!)
              let tooClose = false;
              for (let k = 0; k < bridgeCenters.length; k++) {
                if (Math.hypot(mx - bridgeCenters[k][0], mz - bridgeCenters[k][1]) < 22.0) {
                  tooClose = true; break;
                }
              }
              if (!tooClose && wAlley >= 3.4 && wAlley <= 8.2 && (sighsCount < 11 || braceCount < 18)) {
                const wantSighs = (sighsCount < 11) && (((i + j) % 3) === 0);
                const kind = wantSighs ? 'sighs' : 'brace_arch';
                const br = buildVerifiedSkybridge(mb, glassMb, a, b, {
                  id: (wantSighs ? 'sighs_' : 'brace_') + a.id + '_' + b.id,
                  kind,
                  y: Math.max(a.y0, b.y0) + (wantSighs ? 5.45 : 5.25 + ((i + j) % 3) * 0.65),
                  embed: 0.65,
                  tramSamples
                });
                if (br) {
                  skybridges.push(br);
                  bridgeCenters.push([mx, mz]);
                  usedPairs.add(pKey);
                  if (wantSighs) sighsCount++; else braceCount++;
                }
              }
            }
          }
        }
      }

      // 4B. ROUND 8: OVERHEAD VENETIAN ALLEY & RIO CLOTHESLINES (PANNI STESI, y = 7.2..9.8m!)
      // Double-sided linen sheets separated by 12mm along normal (ZERO z-fight, ZERO tram hit!)
      const linenPalette = [
        [0.92, 0.89, 0.82], // Bleached Venetian linen ivory
        [0.78, 0.42, 0.34], // Washed terracotta apron
        [0.54, 0.64, 0.74], // Pale Adriatic indigo shirt
        [0.88, 0.82, 0.66], // Warm cream bedsheet
        [0.64, 0.32, 0.34]  // Faded Venetian rose scarf
      ];
      const clothLines = [];
      const emitClothesline = (ax, az, bx, bz, yAnchor, seed) => {
        const dx = bx - ax, dz = bz - az;
        const span = Math.hypot(dx, dz);
        if (span < 3.0 || span > 14.5) return;
        const mx = 0.5 * (ax + bx), mz = 0.5 * (az + bz);
        // Guarantee strictly clear of Tram envelope even at y >= 7.2m!
        for (let ti = 0; ti < tramSamples.length; ti++) {
          if (Math.hypot(mx - tramSamples[ti][0], mz - tramSamples[ti][1]) < 4.8) return;
        }
        // Keep spaced >= 14m from other clotheslines and >= 3.5m from skybridges
        for (let ci = 0; ci < clothLines.length; ci++) {
          if (Math.hypot(mx - clothLines[ci][0], mz - clothLines[ci][1]) < 14.0) return;
        }
        for (let bi = 0; bi < bridgeCenters.length; bi++) {
          if (Math.hypot(mx - bridgeCenters[bi][0], mz - bridgeCenters[bi][1]) < 4.0) return;
        }
        const ux = dx / span, uz = dz / span;
        const nx = -uz, nz = ux; // perpendicular sheet normal
        const sag = clamp(span * 0.055, 0.22, 0.68);
        const rPts = [];
        for (let k = 0; k <= 4; k++) {
          const t = k / 4;
          rPts.push([mix(ax, bx, t), yAnchor - Math.sin(t * Math.PI) * sag, mix(az, bz, t)]);
        }
        mb.pushTube(rPts, [0.015, 0.014, 0.014, 0.014, 0.015], 4, 6, 0.52, 0.80, 0.52, 0.44, 0.34, 0.0, false);

        const nItems = Math.min(5, Math.max(3, Math.floor(span / 1.8)));
        for (let gi = 0; gi < nItems; gi++) {
          const t = mix(0.18, 0.82, nItems === 1 ? 0.5 : gi / (nItems - 1));
          const gx = mix(ax, bx, t), gz = mix(az, bz, t);
          const gyTop = yAnchor - Math.sin(t * Math.PI) * sag - 0.02;
          const gw = 0.48 + ((seed + gi * 3) % 4) * 0.14;
          const gh = 0.72 + ((seed + gi * 5) % 4) * 0.22;
          const col = linenPalette[(seed + gi) % linenPalette.length];
          const sway = (((seed + gi) % 2 === 0) ? 1 : -1) * 0.09;
          const hwG = gw * 0.5;
          // Front & back quads strictly offset ±6mm (12mm total separation -> 0 coplanar z-fight!)
          const oF = 0.006, oB = -0.006;
          const t0F = [gx - ux * hwG + nx * oF, gyTop, gz - uz * hwG + nz * oF];
          const t1F = [gx + ux * hwG + nx * oF, gyTop, gz + uz * hwG + nz * oF];
          const b1F = [gx + ux * hwG + nx * (oF + sway), gyTop - gh, gz + uz * hwG + nz * (oF + sway)];
          const b0F = [gx - ux * hwG + nx * (oF + sway), gyTop - gh, gz - uz * hwG + nz * (oF + sway)];
          mb.pushQuad(b0F[0], b0F[1], b0F[2], b1F[0], b1F[1], b1F[2], t1F[0], t1F[1], t1F[2], t0F[0], t0F[1], t0F[2], 15, 0.62, 0.62, 0.88, 0.88, col[0], col[1], col[2], 0.0, 0.9);
          const t0B = [gx - ux * hwG + nx * oB, gyTop, gz - uz * hwG + nz * oB];
          const t1B = [gx + ux * hwG + nx * oB, gyTop, gz + uz * hwG + nz * oB];
          const b1B = [gx + ux * hwG + nx * (oB + sway), gyTop - gh, gz + uz * hwG + nz * (oB + sway)];
          const b0B = [gx - ux * hwG + nx * (oB + sway), gyTop - gh, gz - uz * hwG + nz * (oB + sway)];
          mb.pushQuad(b1B[0], b1B[1], b1B[2], b0B[0], b0B[1], b0B[2], t0B[0], t0B[1], t0B[2], t1B[0], t1B[1], t1B[2], 15, 0.56, 0.56, 0.82, 0.82, col[0] * 0.92, col[1] * 0.92, col[2] * 0.92, 0.0, 0.9);
        }
        clothLines.push([mx, mz]);
      };

      // Hero clotheslines strung directly over the 4 Venetian Rii between real Fondamenta facades!
      emitClothesline(-87.6, -48.6, -87.6, -35.6, 8.2, 11); // Rio di Palazzo (Hero venice_rio view!)
      emitClothesline(-75.2, -48.6, -75.2, -35.6, 7.6, 23); // Rio di Palazzo East
      emitClothesline(118.8,  -4.0, 132.0,  -4.0, 8.4, 31); // Rio dell'Osmarin North
      emitClothesline(118.8,  26.6, 132.0,  26.6, 7.9, 43); // Rio dell'Osmarin South
      emitClothesline(118.8,  41.2, 132.0,  41.2, 8.8, 53); // Rio dell'Osmarin Lower
      emitClothesline(-166.0, -162.0, -166.0, -148.2, 8.3, 61); // Rio dei Mendicanti East
      emitClothesline(-195.0, -162.0, -195.0, -148.2, 7.8, 71); // Rio dei Mendicanti Mid
      emitClothesline(-83.6, -162.0, -83.6, -147.0, 8.1, 79);   // Rio di Santa Sofia

      // Automatic narrow-alley Panni Stesi across dense Venetian back-streets (~28 more lines!)
      for (let ci = 0; ci < alleyCorridors.length && clothLines.length < 38; ci++) {
        const ac = alleyCorridors[ci];
        if (!ac || ac.width < 3.0 || ac.width > 5.4) continue;
        const mx = 0.5 * (ac.x0 + ac.x1), mz = 0.5 * (ac.z0 + ac.z1);
        const isNS = Math.abs(ac.x1 - ac.x0) < Math.abs(ac.z1 - ac.z0);
        const halfW = ac.width * 0.5 + 0.15;
        if (isNS) emitClothesline(mx - halfW, mz, mx + halfW, mz, 7.4 + (ci % 4) * 0.65, ci * 7 + 5);
        else emitClothesline(mx, mz - halfW, mx, mz + halfW, 7.4 + (ci % 4) * 0.65, ci * 7 + 5);
      }

      // 4C. ROUND 13: OVERHEAD VENETIAN FESTIVAL CLOTH PENNANT FESTOONS (L7) & BRACKETED GUILD BANNERS (L10)!
      // Spanned cleanly at y = 6.2..7.6m (strictly clear of Tram & skybridges, double-sided ±6mm -> 0 z-fight!)
      const pennantPalette = [
        [0.62, 0.16, 0.18], // Venetian crimson canvas
        [0.82, 0.66, 0.32], // Antique gold ochre
        [0.88, 0.84, 0.76], // Warm Venetian ivory
        [0.18, 0.28, 0.46], // Adriatic slate navy
        [0.20, 0.38, 0.28]  // Bottle green
      ];
      const pennantLines = [];
      const emitPennantFestoon = (ax, az, bx, bz, yAnchor, seed) => {
        const dx = bx - ax, dz = bz - az;
        const span = Math.hypot(dx, dz);
        if (span < 3.0 || span > 15.0) return;
        const mx = 0.5 * (ax + bx), mz = 0.5 * (az + bz);
        for (let ti = 0; ti < tramSamples.length; ti++) {
          if (Math.hypot(mx - tramSamples[ti][0], mz - tramSamples[ti][1]) < 4.8) return;
        }
        for (let bi = 0; bi < bridgeCenters.length; bi++) {
          if (Math.hypot(mx - bridgeCenters[bi][0], mz - bridgeCenters[bi][1]) < 3.2) return;
        }
        for (let ci = 0; ci < clothLines.length; ci++) {
          if (Math.hypot(mx - clothLines[ci][0], mz - clothLines[ci][1]) < 3.5) return;
        }
        for (let pi = 0; pi < pennantLines.length; pi++) {
          if (Math.hypot(mx - pennantLines[pi][0], mz - pennantLines[pi][1]) < 8.5) return;
        }
        const ux = dx / span, uz = dz / span;
        const nx = -uz, nz = ux;
        const sag = clamp(span * 0.065, 0.24, 0.62);
        const rPts = [];
        for (let k = 0; k <= 5; k++) {
          const t = k / 5;
          rPts.push([mix(ax, bx, t), yAnchor - Math.sin(t * Math.PI) * sag, mix(az, bz, t)]);
        }
        mb.pushTube(rPts, [0.015, 0.014, 0.014, 0.014, 0.014, 0.015], 4, 6, 0.52, 0.80, 0.44, 0.36, 0.28, 0.0, false);

        const nFlags = Math.min(11, Math.max(5, Math.floor(span / 0.88)));
        for (let fi = 0; fi < nFlags; fi++) {
          const t0 = mix(0.10, 0.90, fi / nFlags);
          const t1 = mix(0.10, 0.90, (fi + 0.86) / nFlags);
          const tm = 0.5 * (t0 + t1);
          const x0 = mix(ax, bx, t0), z0 = mix(az, bz, t0), y0 = yAnchor - Math.sin(t0 * Math.PI) * sag - 0.01;
          const x1 = mix(ax, bx, t1), z1 = mix(az, bz, t1), y1 = yAnchor - Math.sin(t1 * Math.PI) * sag - 0.01;
          const xm = mix(ax, bx, tm), zm = mix(az, bz, tm);
          const tipLen = 0.54 + ((seed + fi * 3) % 3) * 0.12;
          const sway = (((seed + fi) % 2 === 0) ? 1 : -1) * 0.08;
          const ym = 0.5 * (y0 + y1) - tipLen;
          const col = pennantPalette[(seed + fi) % pennantPalette.length];
          const oF = 0.006, oB = -0.006;
          // Front & back triangular matte L7 canvas pennants separated by 12mm
          mb.pushTri(
            x0 + nx * oF, y0, z0 + nz * oF,
            xm + nx * (oF + sway), ym, zm + nz * (oF + sway),
            x1 + nx * oF, y1, z1 + nz * oF,
            0.0, 0.0, 0.5, 1.0, 1.0, 0.0,
            7, 0.86, 0.64, 0.86, col[0], col[1], col[2], 0.0
          );
          mb.pushTri(
            x1 + nx * oB, y1, z1 + nz * oB,
            xm + nx * (oB + sway), ym, zm + nz * (oB + sway),
            x0 + nx * oB, y0, z0 + nz * oB,
            1.0, 0.0, 0.5, 1.0, 0.0, 0.0,
            7, 0.78, 0.56, 0.78, col[0] * 0.88, col[1] * 0.88, col[2] * 0.88, 0.0
          );
        }
        pennantLines.push([mx, mz]);
      };

      // Hero overhead Venetian cloth pennant strings across signature Calli & Rii!
      emitPennantFestoon(-92.2, -104.0, -87.4, -104.0, 6.8, 13); // Alley of Sighs North
      emitPennantFestoon(-92.2,  -88.0, -87.4,  -88.0, 7.1, 29); // Alley of Sighs South
      emitPennantFestoon(-84.2,  -22.0, -78.2,  -22.0, 6.7, 37); // West Canyon Calle North
      emitPennantFestoon(-84.2,   -6.0, -78.2,   -6.0, 7.0, 41); // West Canyon Calle Mid
      emitPennantFestoon(-84.2,   12.0, -78.2,   12.0, 6.6, 47); // West Canyon Calle South
      emitPennantFestoon( 77.6,  -12.0,  83.8,  -12.0, 6.9, 53); // East Procuratie Alley North
      emitPennantFestoon( 77.6,    8.0,  83.8,    8.0, 7.2, 59); // East Procuratie Alley South
      emitPennantFestoon(-95.0,  -48.6, -95.0,  -35.6, 7.4, 67); // Rio di Palazzo West
      emitPennantFestoon(118.8,   11.0, 132.0,   11.0, 7.5, 73); // Rio dell'Osmarin Mid
      emitPennantFestoon(-180.5, -162.0, -180.5, -148.2, 7.3, 83); // Rio dei Mendicanti Center
      for (let ci = 0; ci < alleyCorridors.length && pennantLines.length < 24; ci++) {
        const ac = alleyCorridors[ci];
        if (!ac || ac.width < 3.0 || ac.width > 6.2) continue;
        const mx = 0.5 * (ac.x0 + ac.x1), mz = 0.5 * (ac.z0 + ac.z1);
        const isNS = Math.abs(ac.x1 - ac.x0) < Math.abs(ac.z1 - ac.z0);
        const halfW = ac.width * 0.5 + 0.14;
        const yP = 6.45 + (ci % 3) * 0.55;
        if (isNS) emitPennantFestoon(mx - halfW, mz + 2.2, mx + halfW, mz + 2.2, yP, ci * 11 + 17);
        else emitPennantFestoon(mx + 2.2, mz - halfW, mx + 2.2, mz + halfW, yP, ci * 11 + 17);
      }

      // Vertical Wrought-Iron Bracketed Velvet Guild Banners projecting off alley facades (y = 4.7..6.1m)
      let guildBanners = 0;
      for (let ci = 0; ci < alleyCorridors.length && guildBanners < 20; ci++) {
        const ac = alleyCorridors[ci];
        if (!ac || ac.width < 3.2 || ac.width > 6.5) continue;
        const mx = 0.5 * (ac.x0 + ac.x1), mz = 0.5 * (ac.z0 + ac.z1);
        let nearTram = false;
        for (let ti = 0; ti < tramSamples.length; ti++) {
          if (Math.hypot(mx - tramSamples[ti][0], mz - tramSamples[ti][1]) < 5.0) { nearTram = true; break; }
        }
        if (nearTram) continue;
        const isNS = Math.abs(ac.x1 - ac.x0) < Math.abs(ac.z1 - ac.z0);
        const side = (ci % 2 === 0) ? -1 : 1;
        const halfW = ac.width * 0.5;
        const yBar = 6.15 + (ci % 2) * 0.45;
        const bx0 = isNS ? (mx + side * halfW) : mx;
        const bz0 = isNS ? mz : (mz + side * halfW);
        const ux = isNS ? -side : 0, uz = isNS ? 0 : -side;
        const nx = -uz, nz = ux;
        const armLen = 0.84;
        const bx1 = bx0 + ux * armLen, bz1 = bz0 + uz * armLen;
        // Forged iron wall bracket + diagonal strut + brass finial tip
        mb.pushTube([[bx0 - ux * 0.08, yBar, bz0 - uz * 0.08], [bx1, yBar, bz1]], [0.020, 0.016], 4, 4, 0.55, 0.85, 0.14, 0.16, 0.20, 0.0, true);
        mb.pushTube([[bx0 - ux * 0.06, yBar - 0.52, bz0 - uz * 0.06], [bx0 + ux * 0.52, yBar - 0.02, bz0 + uz * 0.52]], [0.016, 0.014], 4, 4, 0.48, 0.78, 0.14, 0.16, 0.20, 0.0, false);
        mb.pushLathe(bx1, yBar - 0.02, bz1, [[0.032, 0.0, 0.82], [0.042, 0.04, 0.96], [0.018, 0.08, 0.90]], 5, 11, 0.94, 0.76, 0.30, 0.08, true);
        // Plush velvet vertical swallowtail guild banner (L10, double-sided ±7mm -> 0 z-fight!)
        const col = pennantPalette[(ci * 3 + 1) % pennantPalette.length];
        const bA = 0.14, bB = armLen - 0.08, bH = 1.38;
        const pAx = bx0 + ux * bA, pAz = bz0 + uz * bA;
        const pBx = bx0 + ux * bB, pBz = bz0 + uz * bB;
        const oF = 0.007, oB = -0.007;
        mb.pushQuad(
          pAx + nx * oF, yBar - bH, pAz + nz * oF,
          pBx + nx * oF, yBar - bH, pBz + nz * oF,
          pBx + nx * oF, yBar - 0.02, pBz + nz * oF,
          pAx + nx * oF, yBar - 0.02, pAz + nz * oF,
          10, 0.62, 0.62, 0.86, 0.86, col[0], col[1], col[2], 0.0, 0.9
        );
        mb.pushQuad(
          pBx + nx * oB, yBar - bH, pBz + nz * oB,
          pAx + nx * oB, yBar - bH, pAz + nz * oB,
          pAx + nx * oB, yBar - 0.02, pAz + nz * oB,
          pBx + nx * oB, yBar - 0.02, pBz + nz * oB,
          10, 0.56, 0.56, 0.80, 0.80, col[0] * 0.88, col[1] * 0.88, col[2] * 0.88, 0.0, 0.9
        );
        guildBanners++;
      }
    }

    // ========================================================================
    // 5. CURATED DARK-ALLEY HIDING ALCOVES, BENCHES, DECOY BOTTLES & NAV LINKS
    // Every single anchor is validated collision-free against all walls/OBBs!
    // ========================================================================
    const isSpotWalkable = (px, pz, rClear = 0.65) => {
      const h = getWalkableHeight(px, pz);
      if (h < WATER_Y + 0.4) return false;
      for (let i = 0; i < obbColliders.length; i++) {
        const o = obbColliders[i];
        if (o.y0 >= h + 1.8 || o.y1 <= h + 0.15) continue;
        if (pointToRectDist(px, pz, o.cx, o.cz, o.hx, o.hz, o.yaw || 0) < rClear) return false;
      }
      for (let i = 0; i < colliders.length; i++) {
        const co = colliders[i];
        if (Math.hypot(px - co.x, pz - co.z) < (co.r || 0.4) + rClear) return false;
      }
      for (let i = 0; i < BUILDINGS.length; i++) {
        const b = BUILDINGS[i];
        const loc = worldToBuildingLocal(b, px, h, pz);
        if (Math.abs(loc[0]) < b.width * 0.5 + rClear && Math.abs(loc[2]) < b.depth * 0.5 + rClear) return false;
      }
      return true;
    };

    // Dark-alley hiding wardrobes / stone alcoves + benches + pickable decoy bottles!
    const alleyHideSpecs = [
      { id: 'hide_alley_sighs',     x: -91.35, z: -96.8,  yaw:  Math.PI * 0.5, wallSide: -1 },
      { id: 'hide_west_canyon_1',   x: -82.10, z: -34.0,  yaw:  Math.PI * 0.5, wallSide: -1 },
      { id: 'hide_west_canyon_2',   x: -79.10, z:  -1.0,  yaw: -Math.PI * 0.5, wallSide:  1 },
      { id: 'hide_east_procuratie', x:  69.25, z: -17.4,  yaw: -Math.PI * 0.5, wallSide:  1 },
      { id: 'hide_north_quarter',   x: -40.70, z: -135.2, yaw:  Math.PI * 0.5, wallSide: -1 },
      { id: 'hide_west_bank_1',     x: -173.2, z: -142.8, yaw:  Math.PI * 0.5, wallSide: -1 },
      { id: 'hide_west_bank_2',     x: -191.6, z:  -26.8, yaw:  Math.PI * 0.5, wallSide: -1 },
      { id: 'hide_abbey_alley',     x: -288.5, z: -180.0, yaw:  Math.PI * 0.5, wallSide: -1 },
      { id: 'hide_dock_alley',      x: -313.2, z:  192.0, yaw:  Math.PI * 0.5, wallSide: -1 }
    ];
    for (const hs of alleyHideSpecs) {
      if (!isSpotWalkable(hs.x, hs.z, 0.52)) continue;
      const hy = getWalkableHeight(hs.x, hs.z);
      // Sculpted Dark-Oak Venetian Shuttered Cabinet / Confessional Alcove (~0.42m deep, flush against alley wall, 0 z-fight!)
      const fd = -hs.wallSide; // +1 faces +X into alley, -1 faces -X into alley
      const cabD = 0.40, cabW = 1.14;
      const wx = hs.x + hs.wallSide * 0.44;
      const frontX = wx + fd * (cabD * 0.5);
      // 1) Stepped stone & dark-oak moisture plinth base (y = 0.00..0.14)
      mb.pushBeveledBox(wx, hy - 0.04, hs.z, cabD + 0.06, 0.18, cabW + 0.10, 0, 1, 0.24, 0.58, 0.36, 0.37, 0.41, 0.0, 0.45, true, 0.02);
      // 2) Dark walnut main carcass body (y = 0.145..2.115, L6 dark timber, 5mm stepped clearance from plinth & cornice!)
      mb.pushBeveledBox(wx, hy + 0.145, hs.z, cabD, 1.97, cabW, 0, 6, 0.28, 0.64, 0.22, 0.16, 0.13, 0.0, 0.65, true, 0.02);
      // 3) Proud outer corner pilasters & center mullion stile (disjoint from rails -> 0 coplanar z-fight!)
      const stileX = frontX + fd * 0.028;
      for (const szOff of [-cabW * 0.5 + 0.045, 0.0, cabW * 0.5 - 0.045]) {
        mb._pushSharpBox(stileX, hy + 0.16, hs.z + szOff, 0.040, 1.94, 0.082, 0, 6, 0.30, 0.68, 0.18, 0.13, 0.10, 0.0, 0.80, true);
      }
      // 4) Twin Recessed Dark-Oak Doors (rails strictly span between stiles -> 0 intersections, 0 z-fight!)
      for (const dSide of [-1, 1]) {
        const dz = hs.z + dSide * 0.275;
        // Top, mid & bottom recessed cross-rails strictly between outer & center stiles (0.43m wide, step-recessed 10mm!)
        for (const ry of [0.16, 1.00, 2.02]) {
          mb._pushSharpBox(frontX + fd * 0.022, hy + ry, dz, 0.030, 0.080, 0.43, 0, 6, 0.30, 0.68, 0.19, 0.14, 0.11, 0.0, 0.80, true);
        }
        // Lower raised dark-oak recessed panel (L14 studded oak plank texture, cleanly stepped!)
        mb._pushSharpBox(frontX + fd * 0.020, hy + 0.26, dz, 0.018, 0.72, 0.40, 0, 14, 0.32, 0.70, 0.34, 0.25, 0.19, 0.0, 0.90, true);
        // Upper dark recessed shadow backing behind shutter louvers (strictly inside frontX + 0.008..0.016)
        mb._pushSharpBox(frontX + fd * 0.012, hy + 1.10, dz, 0.008, 0.89, 0.40, 0, 4, 0.16, 0.32, 0.08, 0.09, 0.11, 0.0, 0.90, true);
        // 5 angled dark-oak Venetian shutter louver slats (proud of backing at frontX + 0.022..0.042!)
        for (let sl = 0; sl < 5; sl++) {
          const sy = hy + 1.17 + sl * 0.155;
          mb._pushSharpBox(frontX + fd * 0.032, sy, dz, 0.020, 0.068, 0.38, 0, 6, 0.34, 0.72, 0.26, 0.19, 0.15, 0.0, 0.90, false);
        }
        // Forged black-iron strap hinges strictly proud of stiles (frontX + 0.052..0.064)
        for (const hY of [0.44, 1.78]) {
          mb._pushSharpBox(frontX + fd * 0.058, hy + hY, hs.z + dSide * 0.43, 0.012, 0.048, 0.18, 0, 4, 0.42, 0.74, 0.14, 0.16, 0.20, 0.0, 1.0, false);
        }
        // Tarnished antique-brass pull handle & escutcheon plate flanking center mullion (frontX + 0.052..0.062)
        const pZ = hs.z + dSide * 0.095;
        mb._pushSharpBox(frontX + fd * 0.057, hy + 0.99, pZ, 0.010, 0.11, 0.032, 0, 11, 0.65, 0.92, 0.84, 0.66, 0.28, 0.04, 1.0, false);
        mb.pushLathe(frontX + fd * 0.072, hy + 1.02, pZ, [[0.014, 0, 0.70], [0.022, 0.025, 0.95], [0.012, 0.05, 0.82]], 6, 11, 0.90, 0.72, 0.32, 0.06, false);
      }
      // 5) Carved projecting cornice crown + pitched weathered lead/slate rain-hood cap (y = 2.12..2.41, 10mm stepped!)
      mb.pushBeveledBox(wx + fd * 0.03, hy + 2.12, hs.z, cabD + 0.12, 0.09, cabW + 0.14, 0, 6, 0.36, 0.74, 0.20, 0.15, 0.12, 0.0, 0.60, false, 0.02);
      const hoodBackX = wx - fd * (cabD * 0.5 + 0.01);
      const hoodFrontX = frontX + fd * 0.13;
      const hz0 = hs.z - (cabW * 0.5 + 0.09), hz1 = hs.z + (cabW * 0.5 + 0.09);
      const yBackTop = hy + 2.42, yFrontEave = hy + 2.22;
      // Sloped lead roof top + front fascia lip + side triangular cheek panels (verified outward CCW for both fd=+1 and fd=-1!)
      if (fd > 0) {
        mb.pushQuad(hoodFrontX, yFrontEave, hz1, hoodFrontX, yFrontEave, hz0, hoodBackX, yBackTop, hz0, hoodBackX, yBackTop, hz1, 2, 0.48, 0.48, 0.78, 0.78, 0.34, 0.39, 0.43, 0.0, 0.45);
        mb.pushQuad(hoodFrontX, yFrontEave - 0.04, hz1, hoodFrontX, yFrontEave - 0.04, hz0, hoodFrontX, yFrontEave, hz0, hoodFrontX, yFrontEave, hz1, 2, 0.40, 0.40, 0.68, 0.68, 0.32, 0.36, 0.40, 0.0, 0.45);
        mb.pushTri(hoodBackX, yFrontEave, hz1, hoodFrontX, yFrontEave, hz1, hoodBackX, yBackTop, hz1, 0, 0, 1, 0, 0, 1, 2, 0.42, 0.46, 0.72, 0.34, 0.38, 0.42, 0.0);
        mb.pushTri(hoodFrontX, yFrontEave, hz0, hoodBackX, yFrontEave, hz0, hoodBackX, yBackTop, hz0, 0, 0, 1, 0, 1, 1, 2, 0.46, 0.42, 0.72, 0.34, 0.38, 0.42, 0.0);
      } else {
        mb.pushQuad(hoodFrontX, yFrontEave, hz0, hoodFrontX, yFrontEave, hz1, hoodBackX, yBackTop, hz1, hoodBackX, yBackTop, hz0, 2, 0.48, 0.48, 0.78, 0.78, 0.34, 0.39, 0.43, 0.0, 0.45);
        mb.pushQuad(hoodFrontX, yFrontEave - 0.04, hz0, hoodFrontX, yFrontEave - 0.04, hz1, hoodFrontX, yFrontEave, hz1, hoodFrontX, yFrontEave, hz0, 2, 0.40, 0.40, 0.68, 0.68, 0.32, 0.36, 0.40, 0.0, 0.45);
        mb.pushTri(hoodFrontX, yFrontEave, hz1, hoodBackX, yFrontEave, hz1, hoodBackX, yBackTop, hz1, 0, 0, 1, 0, 1, 1, 2, 0.46, 0.42, 0.72, 0.34, 0.38, 0.42, 0.0);
        mb.pushTri(hoodBackX, yFrontEave, hz0, hoodFrontX, yFrontEave, hz0, hoodBackX, yBackTop, hz0, 0, 0, 1, 0, 0, 1, 2, 0.42, 0.46, 0.72, 0.34, 0.38, 0.42, 0.0);
      }
      _EXTERIOR_HIDING_ANCHORS.push({
        id: hs.id, kind: 'wardrobe', x: hs.x, y: hy, z: hs.z, yaw: hs.yaw, indoor: false, buildingId: null
      });
    }

    // 5B. ROUND 8: 90–105 COLLIDER-VERIFIED VENETIAN STREET TRASH-BIN HIDING ANCHORS (NS.TRASH_BIN_ANCHORS)
    // Dynamic hinged-lid 3D bin meshes are rendered by src/world_interactions.js at each anchor (0 static overlap!).
    // Every anchor is verified: dry, flush off wall, >= 1.65m clear adjacent walking/Killer lane, 0 solid hits, >= 3.8m clear of tram & >= 3.2m clear of doors!
    const trashBinAnchors = [];
    {
      const doorWorlds = [];
      for (let bi = 0; bi < BUILDINGS.length; bi++) {
        const b = BUILDINGS[bi];
        if (!Array.isArray(b.doors)) continue;
        for (let di = 0; di < b.doors.length; di++) {
          const d = b.doors[di];
          const dp = buildingLocalToWorld(b, d.lx || 0, 0, b.depth * 0.5);
          doorWorlds.push([dp[0], dp[2]]);
        }
      }
      const distPointToSeg2D = (px, pz, ax, az, bx, bz) => {
        const abx = bx - ax, abz = bz - az, len2 = abx * abx + abz * abz;
        const t = len2 > 1e-8 ? clamp(((px - ax) * abx + (pz - az) * abz) / len2, 0, 1) : 0;
        return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
      };
      const pointClearOfSolids = (px, pz, py, rClear) => {
        if (py < WATER_Y + 0.55) return false;
        for (let i = 0; i < wallColliders.length; i++) {
          const w = wallColliders[i];
          if (w.lintel || w.y1 <= py + 0.15 || w.y0 >= py + 1.8) continue;
          const halfT = (w.thick !== undefined ? w.thick : 0.35) * 0.5;
          if (distPointToSeg2D(px, pz, w.ax, w.az, w.bx, w.bz) < halfT + rClear) return false;
        }
        for (let i = 0; i < obbColliders.length; i++) {
          const o = obbColliders[i];
          if (o.disabled || o.y0 >= py + 1.8 || o.y1 <= py + 0.15) continue;
          if (pointToRectDist(px, pz, o.cx, o.cz, o.hx, o.hz, o.yaw || 0) < rClear) return false;
        }
        for (let i = 0; i < colliders.length; i++) {
          const co = colliders[i];
          if (!co || co.disabled) continue;
          if (Math.hypot(px - co.x, pz - co.z) < (co.r || 0.4) + rClear) return false;
        }
        for (let i = 0; i < BUILDINGS.length; i++) {
          const b = BUILDINGS[i];
          const loc = worldToBuildingLocal(b, px, py, pz);
          if (Math.abs(loc[0]) < b.width * 0.5 + rClear && Math.abs(loc[2]) < b.depth * 0.5 + rClear) return false;
        }
        return true;
      };
      const tryPlaceTrashBin = (id, bx, bz, yaw, minSpacing = 11.2) => {
        if (Math.abs(bx) > 390 || Math.abs(bz) > 350) return false;
        if (getBridgeDeckHeight(bx, bz) > -500.0) return false; // Never place on bridge decks/ramps!
        const by = getWalkableHeight(bx, bz);
        if (by < WATER_Y + 0.55 || by > 42.0) return false;
        // Center of bin clear of walls/OBBs/circles/buildings (r = 0.48m covers 0.86x0.66m bin footprint!)
        if (!pointClearOfSolids(bx, bz, by, 0.48)) return false;
        // Verify >= 1.65m clear adjacent walking & Killer chase lane in front of the bin (+fx, +fz)!
        const fx = Math.sin(yaw), fz = -Math.cos(yaw);
        for (const stepDist of [1.05, 1.72]) {
          const sx = bx + fx * stepDist, sz = bz + fz * stepDist;
          const sy = getWalkableHeight(sx, sz);
          if (Math.abs(sy - by) > 0.65 || !pointClearOfSolids(sx, sz, sy, 0.54)) return false;
        }
        // Clear of Tram swept corridor (>= 4.0m)
        for (let ti = 0; ti < tramSamples.length; ti++) {
          if (Math.hypot(bx - tramSamples[ti][0], bz - tramSamples[ti][1]) < 4.0) return false;
        }
        // Clear of all 42 enterable doorways (>= 3.4m)
        for (let di = 0; di < doorWorlds.length; di++) {
          if (Math.hypot(bx - doorWorlds[di][0], bz - doorWorlds[di][1]) < 3.4) return false;
        }
        // Clear of existing exterior hiding spots (minimum spacing)
        for (let hi = 0; hi < _EXTERIOR_HIDING_ANCHORS.length; hi++) {
          const ex = _EXTERIOR_HIDING_ANCHORS[hi];
          if (Math.hypot(bx - ex.x, bz - ex.z) < minSpacing) return false;
        }
        // Keep hero camera spots & landmarks cleanly framed
        const lms = NS.LANDMARKS || [];
        for (let li = 0; li < lms.length; li++) {
          if (Math.hypot(bx - lms[li].x, bz - lms[li].z) < 2.2) return false;
        }
        const anchor = {
          id,
          kind: 'trash_bin',
          x: Number(bx.toFixed(2)),
          y: Number(by.toFixed(3)),
          z: Number(bz.toFixed(2)),
          yaw: Number(yaw.toFixed(3)),
          indoor: false,
          buildingId: null,
          staticMesh: false
        };
        trashBinAnchors.push(anchor);
        _EXTERIOR_HIDING_ANCHORS.push(anchor);
        return true;
      };

      // Phase 1: 30 Curated Hero Landmark, Piazza, Cathedral, Campanile, Rio Bridgehead & Quay Trash Bins!
      const curatedBins = [
        // Piazza San Marco, Cathedral Flanks & Campanile (crucial for escaping Cathedral / Piazza chases!)
        ['cathedral_sw',       -19.5,  -55.0,  Math.PI],
        ['cathedral_se',        19.5,  -55.0,  Math.PI],
        ['cathedral_west_mid', -20.5,  -78.0, -Math.PI * 0.5],
        ['cathedral_east_mid',  20.5,  -78.0,  Math.PI * 0.5],
        ['cathedral_north_w',  -18.0, -101.5,  0.0],
        ['campanile_west',      27.8,  -35.0, -Math.PI * 0.5],
        ['campanile_east',      44.2,  -35.0,  Math.PI * 0.5],
        ['piazza_west_n',      -49.2,  -30.0,  Math.PI * 0.5],
        ['piazza_west_mid',    -49.2,    6.0,  Math.PI * 0.5],
        ['piazza_west_s',      -49.2,   48.0,  Math.PI * 0.5],
        ['piazza_east_n',       49.2,  -30.0, -Math.PI * 0.5],
        ['piazza_east_mid',     49.2,    6.0, -Math.PI * 0.5],
        ['piazza_east_s',       49.2,   48.0, -Math.PI * 0.5],
        ['piazza_south_w',     -42.0,   64.0,  0.0],
        ['piazza_south_e',      42.0,   64.0,  0.0],
        // Hero Alleys & 4 Venetian Rii Bridgeheads!
        ['rio_palazzo_n_e',    -74.5,  -47.4,  Math.PI],
        ['rio_palazzo_s_w',    -99.2,  -36.4,  0.0],
        ['rio_palazzo_head',   -71.4,  -42.0,  Math.PI * 0.5],
        ['calle_sighs_s',      -88.3,  -88.5, -Math.PI * 0.5],
        ['rio_sofia_s',        -84.5, -147.8,  0.0],
        ['rio_mendicanti_e',  -167.2, -148.8,  0.0],
        ['rio_mendicanti_w',  -210.0, -161.2,  Math.PI],
        ['rio_osmarin_n',      119.8,  -26.0,  Math.PI * 0.5],
        ['rio_osmarin_mid',    131.0,    9.0, -Math.PI * 0.5],
        ['rio_osmarin_s',      119.8,   41.0,  Math.PI * 0.5],
        // Grand Canal Quays, Conservatory, Abbey, Chopin & Harbor!
        ['canal_quay_e_n',    canalCenterX(-115) + canalHalfWidth(-115) + 5.6, -115.0, -Math.PI * 0.5],
        ['canal_quay_e_s',    canalCenterX(  60) + canalHalfWidth(  60) + 5.6,   60.0, -Math.PI * 0.5],
        ['canal_quay_w_n',    canalCenterX(-115) - canalHalfWidth(-115) - 5.6, -115.0,  Math.PI * 0.5],
        ['canal_quay_w_s',    canalCenterX(  60) - canalHalfWidth(  60) - 5.6,   60.0,  Math.PI * 0.5],
        ['conservatory_e',     -39.6, -252.0,  Math.PI * 0.5],
        ['abbey_courtyard',   -276.0, -221.2,  Math.PI],
        ['harbor_station',    -250.6,  277.8,  Math.PI * 0.5],
        ['harbor_esplanade',  -238.5,  302.0,  0.0],
        ['chopin_approach',    109.5,  -54.0,  Math.PI],
        // Round 9: North City Gate, Strada Nuova del Nord, Arsenale Vecchio & Santa Chiara Trash Bins!
        ['city_gate_e',          8.2, -318.0, -Math.PI * 0.5],
        ['strada_nuova_w',      -8.2, -288.0,  Math.PI * 0.5],
        ['strada_nuova_e',       8.2, -252.0, -Math.PI * 0.5],
        ['strada_nuova_s',      -8.2, -214.0,  Math.PI * 0.5],
        ['arsenale_n',         200.0,   11.6,  Math.PI],
        ['arsenale_s',         222.0,   28.4,  0.0],
        ['santa_chiara_n',    -292.0,  -40.8,  Math.PI],
        ['santa_chiara_s',    -312.0,  -23.2,  0.0]
      ];
      for (let i = 0; i < curatedBins.length; i++) {
        const cb = curatedBins[i];
        tryPlaceTrashBin('hide_bin_' + cb[0], cb[1], cb[2], cb[3], 9.5);
      }

      // Phase 2: Systematic Venetian Corner & Alley Wall-Hugger Sweep across ALL urban quarters up to 104 bins!
      const wallProbeCandidates = [];
      for (let ui = 0; ui < urbanVolumes.length; ui++) {
        const u = urbanVolumes[ui];
        if (!u || u.kind === 'procuratie_sottoportego') continue;
        const cU = Math.cos(u.yaw || 0), sU = Math.sin(u.yaw || 0);
        const UP = (lx, lz) => [u.cx + lx * cU - lz * sU, u.cz + lx * sU + lz * cU];
        const off = 0.62;
        // 4 corner-offset wall-flush spots facing strictly outward from the building!
        const slots = [
          [ UP( u.hx + off,  u.hz * 0.52), (u.yaw || 0) + Math.PI * 0.5 ],
          [ UP(-u.hx - off, -u.hz * 0.52), (u.yaw || 0) - Math.PI * 0.5 ],
          [ UP( u.hx * 0.52,  u.hz + off), (u.yaw || 0) + Math.PI ],
          [ UP(-u.hx * 0.52, -u.hz - off), (u.yaw || 0) ]
        ];
        for (let si = 0; si < slots.length; si++) {
          wallProbeCandidates.push({
            id: 'hide_bin_' + u.id + '_' + si,
            x: slots[si][0][0],
            z: slots[si][0][1],
            yaw: slots[si][1]
          });
        }
      }
      // Also probe exterior side walls of our 36 enterable Venetian Palazzos!
      for (let bi = 0; bi < BUILDINGS.length; bi++) {
        const b = BUILDINGS[bi];
        if (!b || b.kind !== 'palazzo') continue;
        for (const side of [-1, 1]) {
          const p = buildingLocalToWorld(b, side * (b.width * 0.5 + 0.65), 0, b.depth * 0.15);
          const pOut = buildingLocalToWorld(b, side * (b.width * 0.5 + 1.65), 0, b.depth * 0.15);
          const yaw = Math.atan2(pOut[0] - p[0], -(pOut[2] - p[2]));
          wallProbeCandidates.push({ id: 'hide_bin_' + b.id + (side < 0 ? '_l' : '_r'), x: p[0], z: p[2], yaw });
        }
      }

      // First pass: comfortable 16.5m coverage across the entire map; second pass: fill down to 11.5m to hit ~114–118 bins!
      for (const spacing of [16.5, 11.5]) {
        for (let ci = 0; ci < wallProbeCandidates.length && trashBinAnchors.length < 118; ci++) {
          const cand = wallProbeCandidates[ci];
          tryPlaceTrashBin(cand.id, cand.x, cand.z, cand.yaw, spacing);
        }
      }
    }

    const alleyPropSpecs = [
      { id: 'prop_alley_bottle_1', kind: 'bottle', x: -88.8, z: -90.5 },
      { id: 'prop_alley_bottle_2', kind: 'bottle', x: -80.7, z: -10.5 },
      { id: 'prop_alley_bottle_3', kind: 'bottle', x:  80.7, z:   8.5 },
      { id: 'prop_alley_bottle_4', kind: 'bottle', x: -26.0, z: -127.6 },
      { id: 'prop_alley_bottle_5', kind: 'bottle', x: -187.6, z: -143.4 },
      { id: 'prop_alley_bottle_6', kind: 'bottle', x: -288.5, z: -172.0 }
    ];
    for (const ps of alleyPropSpecs) {
      if (!isSpotWalkable(ps.x, ps.z, 0.45)) continue;
      const py = getWalkableHeight(ps.x, ps.z);
      _EXTERIOR_PROP_ANCHORS.push({
        id: ps.id, kind: ps.kind, type: ps.kind, x: ps.x, y: py, z: ps.z, indoor: false, buildingId: null
      });
    }

    // Curated NOCTURNE.ALLEY_SPOTS for ?spot=city_gate, ?spot=venice_rio, ?spot=alley_sighs, ?spot=dark_alley, ?spot=sottoportego & QA drawer!
    const rawAlleySpots = [
      { id: 'city_gate',            name: '北境城门值守哨卡',     x:   0.0,  z: -318.0, yaw: 0.0,             pitch: 0.06, district: 'city_gate' },
      { id: 'venice_rio',           name: '诺克维亚水巷与低语石桥', x: -95.6,  z: -37.7,  yaw: 1.24,            pitch: 0.04, district: 'west_old_town' },
      { id: 'rio_osmarin',          name: '琥珀水巷与石拱桥',     x: 120.8,  z:   4.0,  yaw: 2.86,            pitch: 0.03, district: 'east_old_town' },
      { id: 'rio_mendicanti',       name: '夜巡者水巷与西岸石桥', x: -183.5, z: -150.5, yaw: 1.26,            pitch: 0.04, district: 'west_bank' },
      { id: 'arsenale',             name: '古船坞双塔',           x: 196.0,  z:  20.0,  yaw: -Math.PI * 0.5,  pitch: 0.05, district: 'arsenale' },
      { id: 'santa_chiara',         name: '苍月西城水坊',         x: -296.0, z: -32.0,  yaw: 0.0,             pitch: 0.05, district: 'santa_chiara' },
      { id: 'alley_sighs',          name: '阴暗暗巷与低语石桥',   x: -90.0,  z: -92.0,  yaw: 0.0,             pitch: 0.10, district: 'canal_north' },
      { id: 'dark_alley',           name: '黑河幽深拱廊迷巷',     x: -81.3,  z:  -6.5,  yaw: 0.0,             pitch: 0.05, district: 'west_old_town' },
      { id: 'sottoportego',         name: '拱廊石窟暗道',         x: -89.5,  z: -125.0, yaw: 0.0,             pitch: 0.04, district: 'canal_north' },
      { id: 'sottoportego_piazza',  name: '月影西拱廊暗道',       x: -60.0,  z:  21.0,  yaw: -Math.PI * 0.5,  pitch: 0.03, district: 'piazza' },
      { id: 'alley_east_procuratie',name: '月影东后暗巷',         x:  80.7,  z:  -6.0,  yaw: 0.0,             pitch: 0.05, district: 'east_old_town' },
      { id: 'alley_north_canyon',   name: '圣殿北侧深巷',         x: -26.1,  z: -135.2, yaw: 0.0,             pitch: 0.06, district: 'north_quarter' },
      { id: 'alley_west_bank',      name: '黑河西岸钟表迷巷',     x: -173.2, z: -135.6, yaw: 0.0,             pitch: 0.06, district: 'west_bank' },
      { id: 'alley_abbey_cloister', name: '修道院幽冥回廊暗巷',   x: -288.5, z: -172.0, yaw: Math.PI * 0.5,   pitch: 0.05, district: 'abbey' },
      { id: 'alley_docklands',      name: '港口仓库阴暗窄巷',     x: -313.2, z:  192.0, yaw: 0.0,             pitch: 0.05, district: 'docklands' }
    ];
    for (const sp of rawAlleySpots) {
      if (isSpotWalkable(sp.x, sp.z, 0.35)) {
        alleySpots.push({
          id: sp.id, name: sp.name,
          x: sp.x, y: getWalkableHeight(sp.x, sp.z), z: sp.z,
          yaw: sp.yaw, pitch: sp.pitch, district: sp.district
        });
      }
    }

    // Export & append validated dark-alley NAV_GRAPH ambush nodes so Killer A* stalks through dark alleys & Sottoporteghi!
    if (NS.NAV_GRAPH && Array.isArray(NS.NAV_GRAPH.nodes)) {
      const existingNodeIds = new Set(NS.NAV_GRAPH.nodes.map(n => n.id));
      const alleyNavNodes = [
        { id: 'alley_sighs_s',     x: -90.0,  z:  -86.0, district: 'canal_north' },
        { id: 'alley_sighs_mid',   x: -90.0,  z:  -95.0, district: 'canal_north' },
        { id: 'alley_sighs_n',     x: -89.5,  z: -112.0, district: 'canal_north' },
        { id: 'alley_sotto_north', x: -89.5,  z: -125.0, district: 'canal_north' },
        { id: 'alley_north_exit',  x: -89.5,  z: -146.5, district: 'canal_north' },
        { id: 'alley_north_bend',  x: -76.0,  z: -146.5, district: 'canal_north' },
        { id: 'alley_wot_n',       x: -81.3,  z:  -42.0, district: 'west_old_town' },
        { id: 'alley_wot_mid',     x: -81.3,  z:   -9.0, district: 'west_old_town' },
        { id: 'alley_wot_s',       x: -81.3,  z:   21.0, district: 'west_old_town' },
        { id: 'alley_east_n',      x:  80.7,  z:  -22.0, district: 'east_old_town' },
        { id: 'alley_east_s',      x:  80.7,  z:   15.6, district: 'east_old_town' },
        { id: 'alley_east_sotto',  x:  68.0,  z:   15.6, district: 'east_old_town' },
        { id: 'alley_east_proc',   x:  68.0,  z:   21.0, district: 'east_old_town' },
        { id: 'piazza_east_sotto', x:  52.0,  z:   21.0, district: 'piazza' },
        { id: 'alley_wb_n',          x: -173.2, z: -135.6, district: 'west_bank' },
        { id: 'alley_wb_s',          x: -173.2, z:  -92.0, district: 'west_bank' },
        { id: 'ponte_palazzo_n',     x:  -81.3, z:  -46.8, district: 'west_old_town' },
        { id: 'ponte_palazzo_s',     x:  -81.3, z:  -37.2, district: 'west_old_town' },
        { id: 'ponte_sofia_mid',     x:  -90.5, z: -155.0, district: 'canal_north' },
        { id: 'ponte_sofia_n',       x:  -90.5, z: -161.0, district: 'canal_north' },
        { id: 'ponte_mendicanti_e',  x: -173.2, z: -155.0, district: 'west_bank' },
        { id: 'ponte_mendicanti_en', x: -173.2, z: -161.2, district: 'west_bank' },
        { id: 'ponte_osmarin_n',     x:  125.4, z:  -16.0, district: 'east_old_town' },
        { id: 'ponte_osmarin_mid',   x:  125.4, z:   16.0, district: 'east_old_town' },
        { id: 'ponte_osmarin_s',     x:  125.4, z:   52.0, district: 'east_old_town' },
        { id: 'ponte_osmarin_prom',  x:  125.4, z:   74.0, district: 'east_old_town' },
        { id: 'osmarin_west_n',      x:  120.8, z:  -16.0, district: 'east_old_town' },
        { id: 'osmarin_n_head',      x:  118.0, z:  -44.0, district: 'east_old_town' },
        { id: 'osmarin_west_mid',    x:  120.8, z:   16.0, district: 'east_old_town' },
        { id: 'osmarin_west_s',      x:  120.8, z:   52.0, district: 'east_old_town' },
        { id: 'osmarin_west_prom',   x:  120.8, z:   70.0, district: 'east_old_town' },
        { id: 'osmarin_east_mid',    x:  130.0, z:   16.0, district: 'east_old_town' }
      ];
      for (const nd of alleyNavNodes) {
        if (!existingNodeIds.has(nd.id) && isSpotWalkable(nd.x, nd.z, 0.55)) {
          NS.NAV_GRAPH.nodes.push({ id: nd.id, x: nd.x, y: getWalkableHeight(nd.x, nd.z), z: nd.z, district: nd.district });
          existingNodeIds.add(nd.id);
        }
      }
      const existingEdgeKeys = new Set(NS.NAV_GRAPH.edges.map(e => e[0] < e[1] ? (e[0] + '|' + e[1]) : (e[1] + '|' + e[0])));
      const alleyNavEdges = [
        ['canal_north_east', 'alley_sighs_s'],
        ['alley_sighs_s', 'alley_sighs_mid'],
        ['alley_sighs_mid', 'alley_sighs_n'],
        ['alley_sighs_n', 'alley_sotto_north'],
        ['alley_sotto_north', 'alley_north_exit'],
        ['alley_north_exit', 'alley_north_bend'],
        ['alley_north_bend', 'conservatory_approach'],
        ['alley_north_exit', 'ponte_sofia_mid'],
        ['ponte_sofia_mid', 'ponte_sofia_n'],
        ['canal_north_lane', 'ponte_palazzo_n'],
        ['ponte_palazzo_n', 'alley_wot_n'],
        ['alley_wot_n', 'ponte_palazzo_s'],
        ['ponte_palazzo_s', 'alley_wot_mid'],
        ['alley_wot_mid', 'alley_wot_s'],
        ['alley_wot_s', 'piazza_west_alley'],
        ['chopin_gate_west', 'alley_east_n'],
        ['alley_east_n', 'alley_east_s'],
        ['alley_east_s', 'alley_east_sotto'],
        ['alley_east_sotto', 'alley_east_proc'],
        ['alley_east_proc', 'piazza_east_sotto'],
        ['piazza_east_sotto', 'piazza_east'],
        ['canal_north_west', 'alley_wb_s'],
        ['alley_wb_s', 'alley_wb_n'],
        ['alley_wb_n', 'ponte_mendicanti_e'],
        ['ponte_mendicanti_e', 'ponte_mendicanti_en'],
        ['ponte_mendicanti_e', 'mendicanti_fond_e'],
        ['lagoon_east_prom', 'ponte_osmarin_prom'],
        ['ponte_osmarin_prom', 'woods_approach'],
        ['osmarin_west_n', 'ponte_osmarin_n'],
        ['osmarin_west_n', 'osmarin_west_mid'],
        ['osmarin_west_mid', 'ponte_osmarin_mid'],
        ['ponte_osmarin_mid', 'osmarin_east_mid'],
        ['osmarin_west_mid', 'osmarin_west_s'],
        ['osmarin_west_s', 'ponte_osmarin_s'],
        ['osmarin_west_s', 'osmarin_west_prom'],
        ['osmarin_west_prom', 'ponte_osmarin_prom'],
        ['osmarin_west_n', 'osmarin_n_head'],
        ['osmarin_n_head', 'chopin_approach']
      ];
      for (const ed of alleyNavEdges) {
        if (!existingNodeIds.has(ed[0]) || !existingNodeIds.has(ed[1])) continue;
        const ek = ed[0] < ed[1] ? (ed[0] + '|' + ed[1]) : (ed[1] + '|' + ed[0]);
        if (!existingEdgeKeys.has(ek)) {
          NS.NAV_GRAPH.edges.push(ed);
          existingEdgeKeys.add(ek);
        }
      }
    }

    NS.URBAN_VOLUMES = urbanVolumes;
    NS.SKYBRIDGES = skybridges;
    NS.SOTTOPORTEGHI = sottoporteghi;
    NS.ALLEY_CORRIDORS = alleyCorridors;
    NS.ALLEY_SPOTS = alleySpots;
    NS.TRASH_BIN_ANCHORS = trashBinAnchors;

    return { urbanVolumes, skybridges, sottoporteghi, alleyCorridors, alleySpots, trashBinAnchors, totalArchitecturalVolumes: allVolumes.length };
  }

  // ==========================================================================
  // 11. HOLLOW BLACK VICTORIAN GLASS CONSERVATORY (INTERIOR EMPTY FOR INTERIORS-ARCH!)
  // ==========================================================================

  function buildBlackConservatory(mb, glassMb, lights, cones, colliders, wallColliders, obbColliders) {
    const b = BUILDINGS.find(x => x.id === 'conservatory');
    const cx = b.cx, cz = b.cz, floorY = b.floorY, H = b.interiorHeight;
    const hw = b.width * 0.5, hd = b.depth * 0.5;

    // 1. Hollow Exterior Wrought-Iron & Stone Knee-Wall Shell (ly = 0..6.0) with tall floor-to-eaves transparent glass panels!
    // Interior box (|lx| <= 7.55, |lz| <= 9.55, 0 <= ly <= 6.0) is kept 100% EMPTY for interiors-arch!
    buildAllFourHollowWalls(mb, glassMb, b, 4, 0.24, 0.26, 0.32, wallColliders);

    // Exterior dressed-stone plinth skirt below floorY (y = -0.15..floorY - 0.02, strictly below interior box!)
    mb.pushBeveledBox(cx, -0.15, cz, b.width + 1.0, floorY + 0.13, b.depth + 1.0, 0, 1, 0.35, 0.84, 0.78, 0.80, 0.86, 0.0, 0.30, true, 0.05);
    // Exterior entrance steps outside South door (+lz = +10 -> z = -148.0.. -146.4)
    mb.pushBeveledBox(cx, 0.0, cz + hd + 0.55, 4.4, 0.36, 1.1, 0, 1, 0.42, 0.92, 0.84, 0.86, 0.90, 0.0, 0.32, true, 0.04);
    mb.pushBeveledBox(cx, 0.0, cz + hd + 1.25, 4.8, 0.18, 0.7, 0, 1, 0.42, 0.90, 0.84, 0.86, 0.90, 0.0, 0.32, true, 0.03);

    // 2. Soaring Ribbed Black Wrought-Iron & Wet Dark Glass Victorian Barrel-Vault + Central Dome seated FLUSH at ly = 6.00 (zero eave gap!)
    const eaveY = floorY + H;
    // 4 hollow perimeter wrought-iron eave cornice beams (inset Z-beams inside X-beams -> 0 corner z-fighting!)
    for (const zSign of [-1, 1]) {
      mb.pushBeveledBox(cx, eaveY - 0.10, cz + zSign * hd, b.width + 0.60, 0.22, 0.62, 0, 4, 0.65, 0.92, 0.18, 0.20, 0.26, 0.0, 0.4, false, 0.03);
    }
    for (const xSign of [-1, 1]) {
      mb.pushBeveledBox(cx + xSign * hw, eaveY - 0.10, cz, 0.62, 0.22, b.depth - 0.64, 0, 4, 0.65, 0.92, 0.18, 0.20, 0.26, 0.0, 0.4, false, 0.03);
    }
    const vaultH = 5.4;
    const vaultSegs = 10;
    const numBaysZ = 5;
    for (let bz = 0; bz <= numBaysZ; bz++) {
      const zCur = cz - hd + (bz / numBaysZ) * b.depth;
      const ribPts = [], ribRads = [];
      for (let s = 0; s <= vaultSegs; s++) {
        const ang = Math.PI * (1.0 - s / vaultSegs);
        ribPts.push([cx + Math.cos(ang) * hw, eaveY + Math.sin(ang) * vaultH, zCur]);
        ribRads.push(0.14);
      }
      mb.pushTube(ribPts, ribRads, 8, 4, 0.72, 0.96, 0.14, 0.16, 0.22, 0.0, false);

      if (bz < numBaysZ) {
        const zNext = cz - hd + ((bz + 1) / numBaysZ) * b.depth;
        for (let s = 0; s < vaultSegs; s++) {
          const a0 = Math.PI * (1.0 - s / vaultSegs), a1 = Math.PI * (1.0 - (s + 1) / vaultSegs);
          const x0 = cx + Math.cos(a0) * hw, y0 = eaveY + Math.sin(a0) * vaultH;
          const x1 = cx + Math.cos(a1) * hw, y1 = eaveY + Math.sin(a1) * vaultH;
          glassMb.pushQuad(x0, y0, zCur, x0, y0, zNext, x1, y1, zNext, x1, y1, zCur, 4, 0.88, 0.88, 0.96, 0.96, 0.12, 0.22, 0.30, 0.14, 0.26);
        }
      }
    }
    // Front & Back curved dark-glass lunette gable ends above eaveY
    for (const zSign of [-1, 1]) {
      const ze = cz + zSign * hd;
      const cPt = [cx, eaveY, ze];
      for (let s = 0; s < vaultSegs; s++) {
        const a0 = Math.PI * (1.0 - s / vaultSegs), a1 = Math.PI * (1.0 - (s + 1) / vaultSegs);
        const p0 = [cx + Math.cos(a0) * hw, eaveY + Math.sin(a0) * vaultH, ze];
        const p1 = [cx + Math.cos(a1) * hw, eaveY + Math.sin(a1) * vaultH, ze];
        if (zSign > 0) glassMb.pushTri(cPt[0], cPt[1], cPt[2], p1[0], p1[1], p1[2], p0[0], p0[1], p0[2], 0.5, 0, 1, 1, 0, 1, 4, 0.88, 0.95, 0.95, 0.12, 0.22, 0.30, 0.14);
        else glassMb.pushTri(cPt[0], cPt[1], cPt[2], p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], 0.5, 0, 0, 1, 1, 1, 4, 0.88, 0.95, 0.95, 0.12, 0.22, 0.30, 0.14);
      }
    }
    // Central Ribbed Victorian Cupola Lantern Crown atop barrel vault (Layer 20 Verdigris Copper)
    mb.pushLathe(cx, eaveY + vaultH - 0.15, cz, [
      [3.4, 0.0, 0.78], [3.2, 2.2, 0.90], [3.5, 2.4, 0.88], [1.8, 4.0, 0.96], [0.06, 6.2, 1.0]
    ], 16, 20, 0.68, 0.88, 0.80, 0.0, true);

    // Ornate Exterior South Portico Arch strictly OUTSIDE z = cz + hd + 1.5
    const entZ = cz + hd + 1.45;
    for (const side of [-2.4, 2.4]) {
      mb.pushLathe(cx + side, 0.0, entZ, [[0.36, 0, 0.45], [0.22, 0.4, 0.80], [0.18, 4.9, 0.90], [0.34, 5.3, 0.92]], 16, 4, 0.16, 0.18, 0.22, 0.0, true);
      colliders.push({ x: cx + side, z: entZ, r: 0.42 });
    }
    mb.pushTube([[cx - 2.4, 5.2, entZ], [cx - 1.3, 6.5, entZ], [cx, 7.3, entZ], [cx + 1.3, 6.5, entZ], [cx + 2.4, 5.2, entZ]],
      [0.16, 0.14, 0.18, 0.14, 0.16], 8, 4, 0.78, 0.96, 0.16, 0.18, 0.24, 0.0, true);

    // Sunken Sculpture Gardens & White Rose Borders South of Conservatory (cz + hd + 2 .. +16)
    const rand = mulberry32(8801);
    for (let i = 0; i < 24; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const rx = cx + side * (3.4 + rand() * 1.8);
      const rz = cz + hd + 2.4 + Math.floor(i / 2) * 1.15;
      mb.pushWhiteRose(rx, getTerrainHeight(rx, rz) + 0.22 + (i % 2) * 0.14, rz, 1.05 + rand() * 0.45, rand() * TWO_PI, (rand() - 0.5) * 0.3, (rand() - 0.5) * 0.3);
    }
    for (let i = 0; i < 28; i++) {
      const rx = cx + (rand() - 0.5) * 6.0;
      const rz = cz + hd + 1.8 + rand() * 13.5;
      mb.pushRosePetal(rx, getWalkableHeight(rx, rz) + 0.006, rz, 0.9 + rand() * 0.65, rand() * TWO_PI, (rand() - 0.5) * 0.8);
    }

    // Sunken Sculpture Pedestals, Garden Benches & Hiding Alcove
    for (const side of [-1, 1]) {
      for (const szOff of [5.5, 11.5]) {
        const sx = cx + side * 6.8, sz = cz + hd + szOff, sy = getTerrainHeight(sx, sz);
        mb.pushBeveledBox(sx, sy, sz, 1.05, 1.25, 1.05, 0, 1, 0.45, 0.90, 0.86, 0.88, 0.92, 0.0, 0.36, true, 0.04);
        // Molded Carrara marble plinth base (Layer 5)
        mb.pushBeveledBox(sx, sy + 1.25, sz, 0.86, 0.09, 0.86, 0, 5, 0.58, 0.92, 0.88, 0.90, 0.94, 0.0, 0.42, true, 0.025);
        mb.pushBeveledBox(sx, sy + 1.34, sz, 0.68, 0.07, 0.68, 0, 5, 0.66, 0.95, 0.88, 0.90, 0.94, 0.0, 0.42, true, 0.02);
        const urnY = sy + 1.41;
        // 24-segment classical fluted Medici/campana marble urn (14 smooth profile stations, y = 0..1.08m)
        mb.pushLathe(sx, urnY, sz, [
          [0.29, 0.00, 0.48],
          [0.30, 0.05, 0.66],
          [0.23, 0.11, 0.58],
          [0.14, 0.21, 0.72],
          [0.19, 0.27, 0.88],
          [0.15, 0.32, 0.74],
          [0.30, 0.43, 0.84],
          [0.39, 0.56, 0.92],
          [0.36, 0.72, 0.88],
          [0.31, 0.86, 0.84],
          [0.38, 0.98, 0.95],
          [0.46, 1.05, 0.98],
          [0.43, 1.08, 0.92],
          [0.34, 0.96, 0.56]
        ], 24, 5, 0.88, 0.90, 0.94, 0.0, true);
        // 24-flute vertical rib accents around swelling campana belly
        for (let f = 0; f < 24; f++) {
          const fa = (f / 24) * TWO_PI;
          const ca = Math.cos(fa), sa = Math.sin(fa);
          mb.pushTube([
            [sx + ca * 0.295, urnY + 0.43, sz + sa * 0.295],
            [sx + ca * 0.392, urnY + 0.56, sz + sa * 0.392],
            [sx + ca * 0.362, urnY + 0.72, sz + sa * 0.362],
            [sx + ca * 0.318, urnY + 0.83, sz + sa * 0.318]
          ], [0.015, 0.022, 0.020, 0.014], 4, 5, 0.62, 0.92, 0.84, 0.86, 0.90, 0.0, true);
        }
        // 2 scrolled marble/bronze side handles on ±X
        for (const hSide of [-1, 1]) {
          mb.pushTube([
            [sx + hSide * 0.34, urnY + 0.48, sz],
            [sx + hSide * 0.49, urnY + 0.54, sz],
            [sx + hSide * 0.53, urnY + 0.68, sz],
            [sx + hSide * 0.46, urnY + 0.80, sz],
            [sx + hSide * 0.33, urnY + 0.84, sz]
          ], [0.026, 0.032, 0.028, 0.026, 0.022], 8, 5, 0.60, 0.92, 0.84, 0.86, 0.90, 0.0, true);
        }
        // Dark recessed soil bed + bouquet of 5 sculpted 3D White Roses
        mb.pushLathe(sx, urnY + 0.96, sz, [[0.34, 0.0, 0.48], [0.18, 0.035, 0.60], [0.02, 0.05, 0.65]], 16, 6, 0.16, 0.13, 0.10, 0.0, true);
        mb.pushWhiteRose(sx, urnY + 1.15, sz, 0.92, 0.3, 0.0, 0.0);
        for (let rIdx = 0; rIdx < 4; rIdx++) {
          const ra = rIdx * Math.PI * 0.5 + 0.4;
          mb.pushWhiteRose(sx + Math.cos(ra) * 0.19, urnY + 1.07, sz + Math.sin(ra) * 0.19, 0.76, ra, 0.28 * Math.sin(ra), -0.28 * Math.cos(ra));
        }
        colliders.push({ x: sx, z: sz, r: 0.72 });
      }
      pushBenchWithAnchor(mb, obbColliders, cx + side * 6.8, cz + hd + 8.5, side > 0 ? Math.PI : 0.0, 'cons_garden');
    }
    // Conservatory hedge hiding alcove
    {
      const hx = cx - 11.2, hz = cz + hd + 4.0, hy = getTerrainHeight(hx, hz);
      mb.pushBeveledBox(hx - 1.2, hy, hz, 0.85, 2.2, 3.2, 0, 6, 0.40, 0.82, 0.12, 0.24, 0.15, 0.0, 0.5, true, 0.06);
      colliders.push({ x: hx - 1.2, z: hz, r: 1.2 });
      _EXTERIOR_HIDING_ANCHORS.push({ id: 'hide_conservatory_hedge', kind: 'alcove', x: hx, y: hy, z: hz, yaw: Math.PI * 0.5, indoor: false, buildingId: null });
      _EXTERIOR_PROP_ANCHORS.push({ id: 'prop_cons_umbrella', kind: 'umbrella', x: cx + 4.2, y: getTerrainHeight(cx + 4.2, cz + hd + 3.0), z: cz + hd + 3.0, indoor: false, buildingId: null });
    }

    const cLampLx0 = cx - 8.8, cLampLx1 = cx + 8.8, cLampLz = cz + hd + 5.8;
    mb.pushStreetLamp(cLampLx0, getTerrainMeshHeight(cLampLx0, cLampLz), cLampLz, 5.4, 0.2, lights, cones, true);
    mb.pushStreetLamp(cLampLx1, getTerrainMeshHeight(cLampLx1, cLampLz), cLampLz, 5.4, -0.2, lights, cones, true);
    colliders.push({ x: cLampLx0, z: cLampLz, r: 0.48 });
    colliders.push({ x: cLampLx1, z: cLampLz, r: 0.48 });

    // Ornate Wrought-Iron Arched Entry Gate at Sunken Garden South Entrance (gZ = cz + hd + 14.5 = -239.5)
    {
      const gZ = cz + hd + 14.5, gY = getTerrainHeight(cx, gZ);
      const pHalf = 2.45; // 4.9m center-to-center -> 3.9m clear walkable opening!
      for (const side of [-1, 1]) {
        const px = cx + side * pHalf;
        mb.pushBeveledBox(px, gY, gZ, 1.05, 0.36, 1.05, 0, 1, 0.36, 0.84, 0.84, 0.86, 0.90, 0.0, 0.34, true, 0.04);
        mb.pushBeveledBox(px, gY + 0.36, gZ, 0.86, 2.85, 0.86, 0, 1, 0.48, 0.90, 0.86, 0.88, 0.92, 0.0, 0.34, true, 0.04);
        mb.pushBeveledBox(px, gY + 3.20, gZ, 1.04, 0.26, 1.04, 0, 1, 0.68, 0.96, 0.90, 0.92, 0.96, 0.0, 0.38, true, 0.03);
        mb.pushLathe(px, gY + 3.46, gZ, [
          [0.24, 0.00, 0.72],
          [0.22, 0.07, 0.80],
          [0.14, 0.14, 0.76],
          [0.22, 0.22, 0.88],
          [0.28, 0.34, 0.95],
          [0.24, 0.46, 0.98],
          [0.12, 0.54, 0.98],
          [0.02, 0.60, 1.00]
        ], 24, 5, 0.92, 0.93, 0.97, 0.0, true);
        colliders.push({ x: px, z: gZ, r: 0.62 });

        mb.pushWarmLanternHead(px, gY + 2.38, gZ + 0.54, 0.34, 0.14, 2.40, true, true);
        lights.push({ x: px, y: gY + 2.6, z: gZ + 0.65, r: 1.0, g: 0.70, b: 0.32, radius: 11.0 });

        const leafLen = 1.65;
        const leafYaw = side * 1.38;
        const lxEnd = px - side * Math.cos(leafYaw) * leafLen;
        const lzEnd = gZ - Math.sin(Math.abs(leafYaw)) * leafLen;
        mb.pushTube([[px - side * 0.44, gY + 2.05, gZ], [lxEnd, gY + 2.05, lzEnd]], [0.034, 0.032], 5, 4, 0.70, 0.90, 0.16, 0.18, 0.22, 0.0, true);
        mb.pushTube([[px - side * 0.44, gY + 0.38, gZ], [lxEnd, gY + 0.38, lzEnd]], [0.030, 0.028], 5, 4, 0.55, 0.80, 0.16, 0.18, 0.22, 0.0, true);
        for (let pk = 0; pk < 5; pk++) {
          const f = (pk + 0.5) / 5;
          const kx = mix(px - side * 0.44, lxEnd, f), kz = mix(gZ, lzEnd, f);
          mb.pushTube([[kx, gY + 0.38, kz], [kx, gY + 2.28, kz]], [0.024, 0.010], 4, 4, 0.58, 0.92, 0.16, 0.18, 0.22, 0.0, true);
        }

        const wIn = px + side * 0.46, wOut = cx + side * 6.5;
        mb.pushBeveledBox((wIn + wOut) * 0.5, gY, gZ, Math.abs(wOut - wIn), 0.42, 0.42, 0, 1, 0.42, 0.84, 0.84, 0.86, 0.90, 0.0, 0.34, true, 0.03);
        mb.pushTube([[wIn, gY + 1.85, gZ], [wOut, gY + 1.85, gZ]], [0.036, 0.036], 5, 4, 0.72, 0.90, 0.16, 0.18, 0.22, 0.0, true);
        for (let wp = 0; wp < 6; wp++) {
          const wx = mix(wIn, wOut, (wp + 0.5) / 6);
          mb.pushTube([[wx, gY + 0.42, gZ], [wx, gY + 2.08, gZ]], [0.024, 0.010], 4, 4, 0.58, 0.92, 0.16, 0.18, 0.22, 0.0, true);
        }
        wallColliders.push({ ax: Math.min(wIn, wOut), az: gZ, bx: Math.max(wIn, wOut), bz: gZ, thick: 0.42, y0: gY, y1: gY + 2.2 });
      }

      const archPts = [], archPtsInner = [], archRads = [], archRadsIn = [];
      for (let s = 0; s <= 16; s++) {
        const a = Math.PI * (1.0 - s / 16);
        const axA = cx + Math.cos(a) * pHalf;
        const ayA = gY + 3.35 + Math.sin(a) * 1.95;
        archPts.push([axA, ayA, gZ]);
        archRads.push(0.056);
        archPtsInner.push([cx + Math.cos(a) * (pHalf - 0.22), gY + 3.22 + Math.sin(a) * 1.72, gZ]);
        archRadsIn.push(0.036);
      }
      mb.pushTube(archPts, archRads, 6, 4, 0.75, 0.96, 0.16, 0.18, 0.22, 0.0, false);
      mb.pushTube(archPtsInner, archRadsIn, 5, 4, 0.72, 0.92, 0.16, 0.18, 0.22, 0.0, false);
      mb.pushLathe(cx, gY + 5.22, gZ, [[0.24, -0.06, 0.85], [0.28, 0.0, 0.98], [0.24, 0.06, 0.85]], 12, 11, 0.94, 0.76, 0.34, 0.12, true);
      mb.pushWhiteRose(cx, gY + 5.36, gZ + 0.10, 0.88, 0.0, 0.22, 0.0);
    }
  }

  // ==========================================================================
  // 11B. FORSAKEN OLD ABBEY & CLOCKWORK ASYLUM COURTYARD (-285, -210)
  // ==========================================================================

  function buildOldAbbeyAndAsylum(mb, glassMb, lights, cones, colliders, wallColliders, obbColliders, perches) {
    const abbey = BUILDINGS.find(x => x.id === 'old_abbey');
    const asylum = BUILDINGS.find(x => x.id === 'asylum_wing');
    const stoneR = 0.84, stoneG = 0.85, stoneB = 0.89;

    if (abbey) {
      buildAllFourHollowWalls(mb, glassMb, abbey, 1, stoneR, stoneG, stoneB, wallColliders);
      const aYaw = abbey.yaw + Math.PI;
      const stepP = buildingLocalToWorld(abbey, 0, -0.32, abbey.depth * 0.5 + 0.68);
      mb.pushBeveledBox(stepP[0], stepP[1], stepP[2], 4.2, 0.44, 1.35, aYaw, 1, 0.40, 0.88, stoneR, stoneG, stoneB, 0.0, 0.34, true, 0.03);
      // Abbey pitched copper/slate nave roof + bell-cote spire
      const rBase = abbey.floorY + abbey.interiorHeight + 0.05;
      mb.pushBeveledBox(abbey.cx, rBase, abbey.cz, abbey.depth + 0.8, 0.45, abbey.width + 0.8, 0, 1, 0.65, 0.95, stoneR * 1.05, stoneG * 1.05, stoneB * 1.08, 0.0, 0.36, false, 0.05);
      mb.pushLathe(abbey.cx, rBase + 0.42, abbey.cz, [[abbey.width * 0.62, 0, 0.72], [0.4, 5.4, 0.98]], 4, 20, 0.68, 0.88, 0.80, 0.0, false, aYaw + Math.PI * 0.25);
      const bellP = buildingLocalToWorld(abbey, 0, rBase + 0.45, abbey.depth * 0.5 - 1.2);
      mb.pushBeveledBox(bellP[0], bellP[1], bellP[2], 2.8, 4.6, 2.2, aYaw, 1, 0.62, 0.94, stoneR * 1.04, stoneG * 1.04, stoneB * 1.06, 0.0, 0.34, true, 0.04);
      mb.pushLathe(bellP[0], bellP[1] + 4.6, bellP[2], [[1.75, 0, 0.78], [0.06, 4.2, 1.0]], 4, 20, 0.68, 0.90, 0.82, 0.0, false, aYaw + Math.PI * 0.25);
      perches.push({ x: bellP[0], y: bellP[1] + 8.9, z: bellP[2] });
      // Abbey side flying buttresses
      for (const side of [-1, 1]) {
        for (const bzL of [-6.0, 0.0, 6.0]) {
          const bp = buildingLocalToWorld(abbey, side * (abbey.width * 0.5 + 1.2), -0.1, bzL);
          const tp = buildingLocalToWorld(abbey, side * (abbey.width * 0.5 + 0.05), abbey.interiorHeight - 1.2, bzL);
          mb.pushBeveledBox(bp[0], abbey.floorY - 0.2, bp[2], 1.15, abbey.interiorHeight * 0.75, 1.15, aYaw, 1, 0.38, 0.88, stoneR, stoneG, stoneB, 0.0, 0.34, true, 0.04);
          mb.pushTube([[bp[0], abbey.floorY + abbey.interiorHeight * 0.72, bp[2]], [tp[0], tp[1], tp[2]]], [0.28, 0.24], 6, 1, 0.62, 0.90, stoneR, stoneG, stoneB, 0.0, false);
          colliders.push({ x: bp[0], z: bp[2], r: 0.75 });
        }
      }
      const lp = buildingLocalToWorld(abbey, 0, 4.2, abbey.depth * 0.5 + 2.2);
      lights.push({ x: lp[0], y: lp[1], z: lp[2], r: 1.0, g: 0.68, b: 0.32, radius: 18.0 });
    }

    if (asylum) {
      buildAllFourHollowWalls(mb, glassMb, asylum, 1, 0.80, 0.82, 0.86, wallColliders);
      const sYaw = asylum.yaw + Math.PI;
      const stepP = buildingLocalToWorld(asylum, 0, -0.28, asylum.depth * 0.5 + 0.60);
      mb.pushBeveledBox(stepP[0], stepP[1], stepP[2], 3.4, 0.38, 1.2, sYaw, 1, 0.40, 0.88, 0.84, 0.86, 0.90, 0.0, 0.34, true, 0.03);
      // 2nd story (Weathered dark stucco) + barred asylum windows + mansard roof + corner clockwork turret
      const upBase = asylum.floorY + asylum.interiorHeight + 0.05;
      mb.pushBeveledBox(asylum.cx, upBase, asylum.cz, asylum.width, 3.8, asylum.depth, sYaw, 19, 0.52, 0.84, 0.54, 0.52, 0.50, 0.0, 0.34, true, 0.06);
      for (let wi = 0; wi < 4; wi++) {
        const lx = [-5.8, -2.0, 2.0, 5.8][wi];
        const wp = buildingLocalToWorld(asylum, lx, asylum.interiorHeight + 0.85, asylum.depth * 0.5 + 0.06);
        mb.pushWindowBox(wp[0], wp[1], wp[2], 1.25, 2.05, 0.12, sYaw, 4010 + wi * 7, wi === 1, 0.22, 0.88, 0.74, 0.50);
      }
      const rTop = upBase + 3.8;
      mb.pushLathe(asylum.cx, rTop, asylum.cz, [[asylum.width * 0.56, 0, 0.72], [0.35, 3.6, 0.96]], 4, 2, 0.52, 0.64, 0.60, 0.0, false, sYaw + Math.PI * 0.25);
      // Clockwork Asylum SE corner octagonal turret + Layer 20 Verdigris cupola (strictly outside interior clear box!)
      const turP = buildingLocalToWorld(asylum, asylum.width * 0.5 + 0.92, 0.0, asylum.depth * 0.5 + 0.92);
      mb.pushLathe(turP[0], asylum.floorY, turP[2], [[1.42, 0, 0.36], [1.34, 8.6, 0.78], [1.48, 9.0, 0.86]], 8, 1, 0.52, 0.53, 0.56, 0.0, true, Math.PI / 8);
      mb.pushLathe(turP[0], asylum.floorY + 9.0, turP[2], [[1.46, 0, 0.76], [1.62, 1.0, 0.88], [0.85, 2.6, 0.95], [0.06, 4.4, 1.0]], 16, 20, 0.68, 0.90, 0.82, 0.0, true);
      colliders.push({ x: turP[0], z: turP[2], r: 1.48 });
    }

    // Abbey Courtyard Centerpiece: Broken Clockwork Sundial Fountain, Cloister Benches, Lamps & Hiding Alcove
    const cx = -283.0, cz = -210.0, cy = getTerrainHeight(cx, cz);
    mb.pushLathe(cx, cy, cz, [[1.75, 0, 0.40], [1.45, 0.45, 0.78], [0.65, 0.65, 0.84], [0.42, 1.55, 0.92], [1.15, 1.85, 0.96], [0.10, 2.05, 0.90]], 12, 1, 0.80, 0.82, 0.86, 0.0, true);
    mb.pushWhiteRose(cx, cy + 2.08, cz, 0.92, 0.4, 0.12, -0.08);
    colliders.push({ x: cx, z: cz, r: 1.70 });
    pushBenchWithAnchor(mb, obbColliders, -274.0, -206.0, Math.PI, 'abbey_court');
    pushBenchWithAnchor(mb, obbColliders, -284.0, -219.5, -Math.PI * 0.5, 'abbey_court');
    for (const [lx, lz] of [[-276.0, -215.0], [-289.0, -202.0], [-266.0, -214.0]]) {
      mb.pushStreetLamp(lx, getTerrainHeight(lx, lz), lz, 5.4, 0.3, lights, cones, true);
      colliders.push({ x: lx, z: lz, r: 0.45 });
    }
    // Abbey Courtyard Confessional / Cloister Hiding Alcove + Props
    {
      const hx = -296.0, hz = -196.0, hy = getTerrainHeight(hx, hz);
      mb.pushBeveledBox(hx - 1.0, hy, hz, 0.85, 2.8, 2.8, 0, 1, 0.42, 0.86, 0.78, 0.80, 0.84, 0.0, 0.34, true, 0.05);
      colliders.push({ x: hx - 1.0, z: hz, r: 1.1 });
      _EXTERIOR_HIDING_ANCHORS.push({ id: 'hide_abbey_cloister', kind: 'alcove', x: hx, y: hy, z: hz, yaw: Math.PI * 0.5, indoor: false, buildingId: null });
      _EXTERIOR_PROP_ANCHORS.push({ id: 'prop_abbey_bell', kind: 'bell', x: -281.5, y: cy + 0.50, z: cz + 1.2, indoor: false, buildingId: null });
    }
  }

  // ==========================================================================
  // 12. DARK WHISPERING CYPRESS & PINE FOREST (+245, +185) & CITY GOTHIC TREES
  // ==========================================================================

  function buildGothicWoodsAndTrees(mb, lights, cones, colliders, obbColliders, perches) {
    // 20 twisted Gothic trees + 14 tall Italian Cypresses in Dark Whispering Forest (+245, +185)
    const woodsTrees = [
      [218, 152, 1.22, false], [232, 146, 1.14, true ], [256, 148, 1.28, false],
      [272, 162, 1.16, false], [214, 178, 1.24, true ], [268, 186, 1.20, false],
      [224, 204, 1.18, false], [248, 212, 1.30, true ], [278, 206, 1.10, false],
      [198, 170, 1.12, false], [206, 198, 1.08, true ], [288, 182, 1.20, false],
      [236, 134, 1.14, false], [262, 134, 1.08, true ], [242, 228, 1.16, false],
      [216, 138, 1.02, false], [292, 154, 1.18, true ], [296, 218, 1.14, false],
      [196, 216, 1.08, false], [264, 232, 1.16, false]
    ];
    const woodsCypresses = [
      [226, 166, 12.5, 1.15], [262, 168, 13.0, 1.20], [228, 196, 11.8, 1.10],
      [260, 198, 12.4, 1.15], [202, 154, 13.2, 1.22], [282, 166, 11.6, 1.08],
      [284, 194, 12.8, 1.18], [212, 212, 11.4, 1.06], [254, 224, 12.2, 1.14],
      [238, 160, 10.8, 1.02], [252, 172, 11.2, 1.05], [274, 146, 12.6, 1.18],
      [220, 222, 11.0, 1.05], [298, 184, 13.4, 1.24]
    ];
    const cemTrees = [
      [310, -310, 1.15, true ], [368, -308, 1.10, false], [314, -354, 1.20, false],
      [372, -346, 1.08, true ], [296, -288, 1.05, false], [282, -270, 1.02, false]
    ];
    const cityTrees = [
      [-68, -252, 1.08, true ], [-32, -252, 1.12, false], [-66, -278, 1.05, false],
      [120,  -88, 1.12, true ], [168, -104, 1.10, false], [ 98,   68, 1.06, false],
      [-235, 248, 1.10, false], [-268, 232, 1.08, true ]
    ];

    let seed = 7100;
    for (const t of woodsTrees.concat(cemTrees, cityTrees)) {
      mb.pushGothicTree(t[0], getTerrainMeshHeight(t[0], t[1]), t[1], seed++, t[2], t[3], perches, colliders);
    }
    for (let ci = 0; ci < woodsCypresses.length; ci++) {
      const cp = woodsCypresses[ci];
      mb.pushCypressTree(cp[0], getTerrainMeshHeight(cp[0], cp[1]), cp[1], cp[2], cp[3], 8400 + ci);
      colliders.push({ x: cp[0], z: cp[1], r: 0.72 });
    }

    // Forest Shrine at Whispering Forest clearing (shifted 8m ahead of ?spot=woods camera at (245,185) so LOS & NAV node are 100% clear!)
    const wx = 243.0, wz = 177.2, wy = getTerrainMeshHeight(wx, wz);
    mb.pushLathe(wx, wy, wz, [[1.35, 0.0, 0.36], [1.10, 0.32, 0.80], [0.62, 0.45, 0.84], [0.46, 1.40, 0.90], [0.82, 1.60, 0.92], [0.76, 1.78, 0.96]], 16, 1, 0.82, 0.86, 0.86, 0.0, true);
    mb.pushWhiteRose(wx, wy + 1.82, wz, 1.05, 0.4, 0.12, -0.08);
    colliders.push({ x: wx, z: wz, r: 1.32 });

    for (const bn of [[237, 191, 0.4], [253, 191, -0.4], [238, 178, 0.2], [252, 198, -0.5]]) {
      pushBenchWithAnchor(mb, obbColliders, bn[0], bn[1], bn[2], 'woods');
    }
    // Hollow ancient cypress trunk hiding alcove + forest bottle prop
    {
      const hx = 255.0, hz = 179.0, hy = getTerrainHeight(hx, hz);
      mb.pushBeveledBox(hx + 1.1, hy, hz, 0.95, 2.6, 2.4, 0.2, 18, 0.38, 0.82, 0.34, 0.28, 0.24, 0.0, 0.45, true, 0.08);
      colliders.push({ x: hx + 1.1, z: hz, r: 1.15 });
      _EXTERIOR_HIDING_ANCHORS.push({ id: 'hide_woods_hollow', kind: 'alcove', x: hx, y: hy, z: hz, yaw: -Math.PI * 0.5, indoor: false, buildingId: null });
      _EXTERIOR_PROP_ANCHORS.push({ id: 'prop_woods_bottle', kind: 'bottle', x: wx + 1.2, y: wy + 0.45, z: wz - 0.9, indoor: false, buildingId: null });
    }

    const woodLamps = [[236, 196], [254, 196], [236, 174], [254, 174], [218, 158], [245, 216]];
    for (let i = 0; i < woodLamps.length; i++) {
      const lx = woodLamps[i][0], lz = woodLamps[i][1];
      mb.pushStreetLamp(lx, getTerrainHeight(lx, lz), lz, 5.6, i * 0.8, lights, cones, i < 4);
      colliders.push({ x: lx, z: lz, r: 0.45 });
    }
  }

  // ==========================================================================
  // 13. NE ELYSIUM HILLTOP CEMETERY (+38m) WITH HOLLOW ENTERABLE MAUSOLEUM CRYPT
  // ==========================================================================

  function buildElysiumCemetery(mb, glassMb, lights, cones, colliders, wallColliders, obbColliders, perches, fireEmitters) {
    // 1. HERO SCULPTED GOTHIC WINGED MARBLE ANGEL MONUMENT at (+326, +38m, -318)
    const ax = NS.ANGEL_MONUMENT_POS[0], az = NS.ANGEL_MONUMENT_POS[2], sumY = getTerrainMeshHeight(ax, az), angelYaw = -2.35;
    const ac = Math.cos(angelYaw), as = Math.sin(angelYaw);
    const PA = (lx, ly, lz) => [ax + lx * ac - lz * as, sumY + ly, az + lx * as + lz * ac];

    // Flush Venetian memorial courtyard stone medallion paving ring (r = 1.96..4.68m, +0.014m high — zero collision or foot-height trap!)
    {
      const mSegs = 24, yMed = sumY + 0.014;
      for (let i = 0; i < mSegs; i++) {
        const a0 = (i / mSegs) * TWO_PI, a1 = ((i + 1) / mSegs) * TWO_PI;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const isStone = (i & 1) === 0;
        const cr = isStone ? 0.88 : 0.72, cg = isStone ? 0.90 : 0.75, cb = isStone ? 0.94 : 0.80;
        // Inner memorial border band (r = 1.96..2.55)
        mb.pushQuad(ax + 1.96 * c0, yMed, az + 1.96 * s0, ax + 2.55 * c0, yMed, az + 2.55 * s0, ax + 2.55 * c1, yMed, az + 2.55 * s1, ax + 1.96 * c1, yMed, az + 1.96 * s1, 1, 0.82, 0.86, 0.86, 0.82, cr, cg, cb, 0.0, 0.42);
        // Outer memorial compass border ring (r = 4.25..4.68)
        mb.pushQuad(ax + 4.25 * c0, yMed, az + 4.25 * s0, ax + 4.68 * c0, yMed, az + 4.68 * s0, ax + 4.68 * c1, yMed, az + 4.68 * s1, ax + 4.25 * c1, yMed, az + 4.25 * s1, 1, 0.88, 0.84, 0.84, 0.88, 0.90, 0.92, 0.96, 0.0, 0.42);
      }
    }

    mb.pushLathe(ax, sumY, az, [
      [1.94, 0.0, 0.36], [1.88, 0.30, 0.82], [1.66, 0.32, 0.86], [1.60, 0.64, 0.90],
      [1.40, 0.70, 0.78], [1.32, 2.15, 0.90], [1.58, 2.35, 0.85], [1.52, 2.52, 0.95], [0.85, 2.58, 0.92]
    ], 16, 1, 0.90, 0.92, 0.96, 0.0, false, Math.PI / 8);

    // Inscribed Hilltop Marble Angel Epitaph Pedestal Relief Tablet, Bronze Frame & Rose Offering Ledge (facing SW front -lz)
    let epitaphPlaque = null;
    {
      const eTab = PA(0.0, 0.76, -1.38);
      mb.pushBeveledBox(eTab[0], eTab[1], eTab[2], 1.56, 1.38, 0.24, angelYaw, 5, 0.62, 0.94, 0.92, 0.93, 0.96, 0.0, 0.42, true, 0.03);
      const ePlq = PA(0.0, 0.94, -1.50);
      mb.pushBeveledBox(ePlq[0], ePlq[1], ePlq[2], 1.18, 0.96, 0.08, angelYaw, 11, 0.78, 0.98, 0.82, 0.65, 0.30, 0.04, 0.8, false, 0.015);

      // Sculpted bronze corner rosettes framing the engraved epitaph tablet
      for (const rx of [-0.555, 0.555]) {
        for (const ry of [0.975, 1.865]) {
          const rp = PA(rx, ry, -1.542);
          mb.pushTube([PA(rx, ry, -1.535), PA(rx, ry, -1.562)], [0.036, 0.018], 8, 11, 0.76, 0.98, 0.92, 0.74, 0.34, 0.08, true);
          mb.pushLathe(rp[0], rp[1], rp[2] - 0.0, [[0.042, -0.01, 0.78], [0.046, 0.0, 0.92], [0.024, 0.015, 0.96]], 8, 11, 0.94, 0.76, 0.34, 0.08, true);
        }
      }
      // Carved upper bronze & marble laurel/white-rose wreath relief crowning the epitaph tablet
      for (const side of [-1, 1]) {
        const wPts = [], wRads = [];
        for (let s = 0; s <= 6; s++) {
          const t = s / 6;
          const lx = side * mix(0.06, 0.54, t);
          const ly = 2.04 - Math.pow(t, 1.45) * 0.14;
          const lz = -1.535 + t * 0.012;
          wPts.push(PA(lx, ly, lz));
          wRads.push(mix(0.036, 0.018, t));
          if (s > 0 && s < 6) {
            const lf = PA(lx, ly + (s % 2 === 0 ? 0.045 : -0.042), lz - 0.012);
            mb.pushLathe(lf[0], lf[1], lf[2], [[0.012, -0.01, 0.75], [0.028, 0.015, 0.92], [0.008, 0.04, 0.96]], 6, 11, 0.88, 0.70, 0.30, 0.05, true);
          }
        }
        mb.pushTube(wPts, wRads, 6, 11, 0.75, 0.95, 0.92, 0.74, 0.32, 0.06, true);
      }
      const crownRose = PA(0.0, 2.05, -1.548);
      mb.pushWhiteRose(crownRose[0], crownRose[1], crownRose[2], 0.62, angelYaw, -0.45, 0.0);

      // Authoritative epitaphPlaque quad descriptor (mapped cleanly 4mm proud of ePlq front face)
      const plqCenter = PA(0.0, 1.42, -1.544);
      epitaphPlaque = {
        center: plqCenter,
        right:  [-ac, 0.0, -as],
        up:     [0.0, 1.0, 0.0],
        normal: [as, 0.0, -ac],
        width:  1.12,
        height: 0.90
      };

      const eLedge = PA(0.0, 0.68, -1.56);
      mb.pushBeveledBox(eLedge[0], eLedge[1], eLedge[2], 1.72, 0.16, 0.36, angelYaw, 5, 0.56, 0.92, 0.90, 0.92, 0.96, 0.0, 0.42, true, 0.025);
      for (const side of [-0.62, 0.0, 0.62]) {
        const rP = PA(side, 0.88, -1.65);
        mb.pushWhiteRose(rP[0], rP[1], rP[2], 0.74, angelYaw + side, 0.24, 0.0);
      }
      // Corner carved marble pilasters around the epitaph pedestal
      for (let cp = 0; cp < 4; cp++) {
        const pa = angelYaw + Math.PI * 0.25 + cp * Math.PI * 0.5;
        const cpx = ax + Math.cos(pa) * 1.44, cpz = az + Math.sin(pa) * 1.44;
        mb.pushBeveledBox(cpx, sumY + 0.70, cpz, 0.34, 1.52, 0.34, pa, 5, 0.52, 0.92, 0.90, 0.92, 0.96, 0.0, 0.40, true, 0.03);
      }
    }

    // 16-sided Pleated Carrara Marble Drapery, Bowed Head & Halo (emissive = 0.0!)
    {
      const drSegs = 16;
      const robeProf = [
        [0.74, 0.00, 0.40], [0.64, 0.45, 0.62], [0.50, 1.05, 0.76], [0.40, 1.62, 0.84],
        [0.35, 1.92, 0.86], [0.49, 2.22, 0.92], [0.36, 2.52, 0.86], [0.18, 2.66, 0.74]
      ];
      for (let k = 0; k < robeProf.length - 1; k++) {
        const r0 = robeProf[k][0], y0 = sumY + 2.55 + robeProf[k][1], ao0 = robeProf[k][2];
        const r1 = robeProf[k + 1][0], y1 = sumY + 2.55 + robeProf[k + 1][1], ao1 = robeProf[k + 1][2];
        const pleat0 = k < 5 ? 0.042 : 0.012, pleat1 = k + 1 < 5 ? 0.042 : 0.012;
        for (let i = 0; i < drSegs; i++) {
          const a0 = (i / drSegs) * TWO_PI, a1 = ((i + 1) / drSegs) * TWO_PI;
          const p0a = r0 + Math.sin(a0 * 8.0) * pleat0, p0b = r0 + Math.sin(a1 * 8.0) * pleat0;
          const p1a = r1 + Math.sin(a0 * 8.0) * pleat1, p1b = r1 + Math.sin(a1 * 8.0) * pleat1;
          const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
          const foldAoA = ao0 * (0.86 + 0.14 * Math.sin(a0 * 8.0)), foldAoB = ao0 * (0.86 + 0.14 * Math.sin(a1 * 8.0));
          mb.pushSmoothTri(ax + p0a * c0, y0, az + p0a * s0, c0, 0.12, s0, i / drSegs, k * 0.3, foldAoA, ax + p1a * c0, y1, az + p1a * s0, c0, 0.12, s0, i / drSegs, (k + 1) * 0.3, ao1, ax + p1b * c1, y1, az + p1b * s1, c1, 0.12, s1, (i + 1) / drSegs, (k + 1) * 0.3, ao1, 5, 0.88, 0.90, 0.95, 0.0);
          mb.pushSmoothTri(ax + p0a * c0, y0, az + p0a * s0, c0, 0.12, s0, i / drSegs, k * 0.3, foldAoA, ax + p1b * c1, y1, az + p1b * s1, c1, 0.12, s1, (i + 1) / drSegs, (k + 1) * 0.3, ao1, ax + p0b * c1, y0, az + p0b * s1, c1, 0.12, s1, (i + 1) / drSegs, k * 0.3, foldAoB, 5, 0.88, 0.90, 0.95, 0.0);
        }
      }
      const headP = PA(0.0, 5.20, -0.07);
      mb.pushLathe(headP[0], headP[1], headP[2], [[0.14, 0.0, 0.72], [0.22, 0.14, 0.90], [0.23, 0.30, 0.95], [0.16, 0.44, 0.94], [0.04, 0.50, 0.96]], 16, 5, 0.89, 0.91, 0.96, 0.0, true);
      const haloPts = [], haloRads = [];
      for (let h = 0; h <= 16; h++) { const ha = (h / 16) * TWO_PI; haloPts.push(PA(Math.cos(ha) * 0.42, 5.56 + Math.sin(ha) * 0.42, 0.12)); haloRads.push(0.036); }
      mb.pushTube(haloPts, haloRads, 6, 5, 0.82, 0.96, 0.92, 0.93, 0.97, 0.0, false);
    }

    for (const side of [-1, 1]) {
      mb.pushTube([PA(side * 0.44, 4.72, 0.0), PA(side * 0.38, 4.30, -0.22), PA(side * 0.07, 4.46, -0.36)], [0.115, 0.095, 0.070], 8, 5, 0.68, 0.90, 0.88, 0.90, 0.95, 0.0, true);
    }
    mb.pushTube([PA(0.0, 4.42, -0.36), PA(0.0, 4.66, -0.40)], [0.075, 0.042], 8, 5, 0.82, 0.94, 0.90, 0.92, 0.96, 0.0, true);

    for (const side of [-1, 1]) {
      for (const tier of [
        { spanMax: 2.08, yArch: 1.38, chordScale: 1.00, zBase: 0.16, zSweepMax: 0.82, yOff: 4.78, aoMul: 1.00 },
        { spanMax: 1.48, yArch: 0.92, chordScale: 0.68, zBase: 0.08, zSweepMax: 0.56, yOff: 4.64, aoMul: 0.86 }
      ]) {
        const segsW = 9, topPts = [], botPts = [], midPts = [];
        for (let s = 0; s <= segsW; s++) {
          const t = s / segsW, span = 0.20 + t * tier.spanMax;
          const yTop = tier.yOff + Math.sin(t * Math.PI * 0.84) * tier.yArch - t * t * 0.22;
          const chord = (0.52 + Math.sin(t * Math.PI * 0.92) * 0.98) * tier.chordScale * (1.0 - Math.pow(t, 2.5) * 0.84);
          const yBot = yTop - chord, zSweep = tier.zBase + Math.pow(t, 1.35) * tier.zSweepMax, thick = 0.082 * (1.0 - t * 0.62);
          topPts.push(PA(side * span, yTop, zSweep));
          midPts.push(PA(side * span, 0.5 * (yTop + yBot), zSweep - thick));
          botPts.push(PA(side * span * (1.0 - 0.03 * (s % 2)), yBot, zSweep + 0.05));
        }
        mb.pushTube(topPts, topPts.map((_, idx) => 0.11 * tier.chordScale * (1.0 - (idx / segsW) * 0.62)), 8, 5, 0.72 * tier.aoMul, 0.94 * tier.aoMul, 0.90, 0.92, 0.96, 0.0, true);
        for (let s = 0; s < segsW; s++) {
          const t0 = topPts[s], t1 = topPts[s + 1], m0 = midPts[s], m1 = midPts[s + 1], b0 = botPts[s], b1 = botPts[s + 1];
          const aoU = (0.88 - (s / segsW) * 0.06) * tier.aoMul, aoL = (0.50 + (s / segsW) * 0.18) * tier.aoMul;
          if (side > 0) {
            mb.pushQuad(t0[0], t0[1], t0[2], t1[0], t1[1], t1[2], m1[0], m1[1], m1[2], m0[0], m0[1], m0[2], 5, aoU, aoU, 0.80 * tier.aoMul, 0.80 * tier.aoMul, 0.88, 0.90, 0.95, 0.0, 0.6);
            mb.pushQuad(m0[0], m0[1], m0[2], m1[0], m1[1], m1[2], b1[0], b1[1], b1[2], b0[0], b0[1], b0[2], 5, 0.80 * tier.aoMul, 0.80 * tier.aoMul, aoL, aoL, 0.85, 0.88, 0.94, 0.0, 0.6);
            mb.pushQuad(t1[0], t1[1], t1[2], t0[0], t0[1], t0[2], b0[0], b0[1], b0[2], b1[0], b1[1], b1[2], 5, aoU * 0.9, aoU * 0.9, aoL * 0.85, aoL * 0.85, 0.84, 0.86, 0.92, 0.0, 0.6);
          } else {
            mb.pushQuad(t1[0], t1[1], t1[2], t0[0], t0[1], t0[2], m0[0], m0[1], m0[2], m1[0], m1[1], m1[2], 5, aoU, aoU, 0.80 * tier.aoMul, 0.80 * tier.aoMul, 0.88, 0.90, 0.95, 0.0, 0.6);
            mb.pushQuad(m1[0], m1[1], m1[2], m0[0], m0[1], m0[2], b0[0], b0[1], b0[2], b1[0], b1[1], b1[2], 5, 0.80 * tier.aoMul, 0.80 * tier.aoMul, aoL, aoL, 0.85, 0.88, 0.94, 0.0, 0.6);
            mb.pushQuad(t0[0], t0[1], t0[2], t1[0], t1[1], t1[2], b1[0], b1[1], b1[2], b0[0], b0[1], b0[2], 5, aoU * 0.9, aoU * 0.9, aoL * 0.85, aoL * 0.85, 0.84, 0.86, 0.92, 0.0, 0.6);
          }
        }
      }
    }

    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TWO_PI + 0.2;
      // Leave SW front epitaph offering arc clear so viewer at (192, -183) has unobstructed sightline to epitaph tablet!
      const dFront = Math.abs(Math.atan2(Math.sin(a - 2.356), Math.cos(a - 2.356)));
      if (dFront > 0.52) {
        mb.pushCandle(ax + Math.cos(a) * 1.76, sumY + 0.30, az + Math.sin(a) * 1.76, 0.30 + (i % 3) * 0.16, 0.072);
        mb.pushWhiteRose(ax + Math.cos(a + 0.26) * 1.50, sumY + 0.66, az + Math.sin(a + 0.26) * 1.50, 0.96, a, 0.22, -0.18);
      }
    }
    // Braziers placed cleanly from HILLTOP_BRAZIERS
    for (const br of NS.HILLTOP_BRAZIERS) {
      mb.pushBrazier(br[0], getTerrainMeshHeight(br[0], br[1]), br[1], lights, fireEmitters);
      colliders.push({ x: br[0], z: br[1], r: 0.65 });
    }
    const cypresses = [
      [318.0, -330.0, 11.5, 1.10], [324.0, -346.0, 12.2, 1.15], [344.0, -356.0, 10.8, 1.04], [368.0, -338.0, 11.4, 1.12],
      [362.0, -318.0, 10.2, 1.00], [348.0, -306.0, 10.6, 1.06], [334.0, -304.0, 9.6, 0.94], [314.0, -320.0, 9.8, 0.98]
    ];
    for (let ci = 0; ci < cypresses.length; ci++) {
      const cp = cypresses[ci];
      mb.pushCypressTree(cp[0], getTerrainMeshHeight(cp[0], cp[1]), cp[1], cp[2], cp[3], 9300 + ci);
      colliders.push({ x: cp[0], z: cp[1], r: 0.72 });
    }
    lights.push({ x: ax + 1.5, y: sumY + 4.4, z: az + 1.5, r: 0.72, g: 0.84, b: 1.0, radius: 18.0 });
    lights.push({ x: ax - 1.2, y: sumY + 2.55, z: az + 1.8, r: 1.0, g: 0.68, b: 0.30, radius: 12.0 });
    colliders.push({ x: ax, z: az, r: 2.65 });
    perches.push({ x: ax, y: sumY + 5.85, z: az });

    // 2. HOLLOW ENTERABLE GOTHIC STONE MAUSOLEUM CRYPT at (+362, +38.04, -352) facing SW + Rusticated Corner Quoins
    const maus = BUILDINGS.find(b => b.id === 'mausoleum');
    buildAllFourHollowWalls(mb, glassMb, maus, 1, 0.86, 0.88, 0.92, wallColliders);
    {
      const mhw = maus.width * 0.5, mhd = maus.depth * 0.5;
      const PM = (lx, ly, lz) => buildingLocalToWorld(maus, lx, ly, lz);
      const qM = (a, bb, cc, dd, ao0, ao1, ao2, ao3, cr, cg, cb) => {
        const p0 = PM(a[0], a[1], a[2]), p1 = PM(bb[0], bb[1], bb[2]), p2 = PM(cc[0], cc[1], cc[2]), p3 = PM(dd[0], dd[1], dd[2]);
        mb.pushQuad(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], 1, ao0, ao1, ao2, ao3, cr, cg, cb, 0.0, 0.38);
      };
      const boxM = (cxL, yBotL, czL, sx, sy, sz, aoB, aoT, cr, cg, cb) => {
        const x0 = cxL - sx * 0.5, x1 = cxL + sx * 0.5, z0 = czL - sz * 0.5, z1 = czL + sz * 0.5, y0 = yBotL, y1 = yBotL + sy;
        qM([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], aoB, aoB, aoT, aoT, cr, cg, cb);
        qM([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], aoB, aoB, aoT, aoT, cr * 0.94, cg * 0.94, cb * 0.96);
        qM([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], aoB, aoB, aoT, aoT, cr * 0.96, cg * 0.96, cb * 0.98);
        qM([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], aoB, aoB, aoT, aoT, cr * 0.96, cg * 0.96, cb * 0.98);
        qM([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], aoT, aoT, aoT, aoT, cr * 1.04, cg * 1.04, cb * 1.06);
        qM([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], aoB, aoB, aoB, aoB, cr * 0.84, cg * 0.84, cb * 0.88);
      };
      for (let ci = 0; ci < 8; ci++) {
        const qy = 0.22 + ci * 0.62, qH = 0.48, qTh = 0.065, qG = 0.008;
        const lf = (ci & 1) === 0 ? 0.56 : 0.36, ls = (ci & 1) === 0 ? 0.36 : 0.56;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          boxM(sx * 0.5 * (mhw - lf + mhw + qG + qTh), qy, sz * (mhd + qG + qTh * 0.5), lf + qG + qTh, qH, qTh, 0.52, 0.94, 0.92, 0.94, 0.98);
          boxM(sx * (mhw + qG + qTh * 0.5), qy, sz * 0.5 * (mhd - ls + mhd + qG - 0.004), qTh, qH, ls + qG - 0.004, 0.52, 0.94, 0.90, 0.92, 0.96);
        }
      }
    }
    // Exterior 2-tier dressed stone entry step apron outside mausoleum portal (23.90 -> 23.97 -> 24.04)
    {
      const mYaw = maus.yaw + Math.PI;
      const mStep1 = buildingLocalToWorld(maus, 0, -0.22, maus.depth * 0.5 + 0.425);
      const mStep2 = buildingLocalToWorld(maus, 0, -0.22, maus.depth * 0.5 + 1.20);
      mb.pushBeveledBox(mStep1[0], mStep1[1], mStep1[2], 2.6, 0.22, 0.85, mYaw, 1, 0.48, 0.90, 0.84, 0.86, 0.90, 0.0, 0.32, true, 0.03);
      mb.pushBeveledBox(mStep2[0], mStep2[1], mStep2[2], 3.0, 0.15, 0.70, mYaw, 1, 0.45, 0.88, 0.82, 0.84, 0.88, 0.0, 0.32, true, 0.025);
    }
    const mRoofY = maus.floorY + maus.interiorHeight + 0.05;
    mb.pushLathe(maus.cx, mRoofY, maus.cz, [[6.4, 0, 0.75], [0.15, 4.6, 1.0]], 4, 20, 0.68, 0.88, 0.80, 0.0, false, maus.yaw + Math.PI * 0.25);
    mb.pushBeveledBox(maus.cx, mRoofY + 4.45, maus.cz, 0.28, 2.4, 0.28, maus.yaw, 1, 0.85, 1.0, 0.92, 0.94, 0.98, 0.0, 0.4, true, 0.03);
    mb.pushBeveledBox(maus.cx, mRoofY + 5.75, maus.cz, 1.35, 0.26, 0.22, maus.yaw, 1, 0.85, 1.0, 0.92, 0.94, 0.98, 0.0, 0.4, true, 0.03);

    // 3. Sculpted Crosses, Obelisks & Headstones around (+340, -330)
    const monuments = [
      { x: 318.0, z: -334.0, type: 'obelisk', h: 5.4 }, { x: 344.0, z: -312.0, type: 'obelisk', h: 4.8 },
      { x: 332.0, z: -348.0, type: 'cross',   h: 3.6 }, { x: 356.0, z: -322.0, type: 'cross',   h: 3.4 },
      { x: 320.0, z: -310.0, type: 'cross',   h: 3.2 }, { x: 336.0, z: -316.0, type: 'stone',   h: 1.8 },
      { x: 350.0, z: -318.0, type: 'stone',   h: 1.9 }, { x: 324.0, z: -338.0, type: 'stone',   h: 1.7 },
      { x: 358.0, z: -330.0, type: 'stone',   h: 2.0 }, { x: 338.0, z: -342.0, type: 'stone',   h: 1.6 }
    ];
    for (let i = 0; i < monuments.length; i++) {
      const m = monuments[i], my = getTerrainMeshHeight(m.x, m.z);
      if (m.type === 'obelisk') {
        mb.pushLathe(m.x, my, m.z, [[1.10, 0.0, 0.38], [0.95, 0.65, 0.82], [0.62, 0.82, 0.86], [0.36, m.h - 0.75, 0.95], [0.02, m.h, 1.0]], 4, 1, 0.88, 0.90, 0.95, 0.0, false, Math.PI * 0.25);
        colliders.push({ x: m.x, z: m.z, r: 1.05 });
        perches.push({ x: m.x, y: my + m.h + 0.1, z: m.z });
      } else if (m.type === 'cross') {
        mb.pushBeveledBox(m.x, my, m.z, 1.25, 0.55, 1.25, 0.4, 1, 0.40, 0.84, 0.86, 0.88, 0.92, 0.0, 0.35, true, 0.05);
        mb.pushBeveledBox(m.x, my + 0.55, m.z, 0.36, m.h, 0.32, 0.4, 1, 0.60, 0.96, 0.90, 0.92, 0.96, 0.0, 0.4, true, 0.03);
        mb.pushBeveledBox(m.x, my + m.h * 0.72, m.z, 1.55, 0.32, 0.28, 0.4, 1, 0.72, 0.96, 0.90, 0.92, 0.96, 0.0, 0.4, true, 0.03);
        mb.pushWhiteRose(m.x + 0.35, my + 0.62, m.z + 0.35, 0.92, i, 0.2, -0.15);
        obbColliders.push({ cx: m.x, cz: m.z, hx: 0.65, hz: 0.65, yaw: 0.4, y0: my, y1: my + m.h + 0.6 });
        perches.push({ x: m.x, y: my + m.h + 0.65, z: m.z });
      } else {
        const syaw = -2.35 + (i % 3 - 1) * 0.14;
        mb.pushBeveledBox(m.x, my, m.z, 0.95, m.h * 0.72, 0.28, syaw, 1, 0.40, 0.88, 0.84, 0.86, 0.90, 0.0, 0.4, true, 0.03);
        mb.pushLathe(m.x, my + m.h * 0.70, m.z, [[0.52, 0, 0.84], [0.05, 0.45, 0.96]], 4, 1, 0.86, 0.88, 0.92, 0.0, false, syaw);
        mb.pushWhiteRose(m.x - 0.35, my + 0.12, m.z + 0.35, 0.85, i * 1.1, 0.2, 0.1);
        obbColliders.push({ cx: m.x, cz: m.z, hx: 0.50, hz: 0.20, yaw: syaw, y0: my, y1: my + m.h });
      }
    }
    // Twin Carved Gothic Guardian Statues on Stepped Stone Plinths inside Elysium Cemetery
    if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
      for (const [gxS, gzS, gyaw] of [[329.5, -327.0, 0.78], [351.0, -342.0, -2.35]]) {
        const gyS = getTerrainMeshHeight(gxS, gzS);
        mb.pushBeveledBox(gxS, gyS - 0.08, gzS, 1.72, 0.34, 1.62, gyaw, 1, 0.42, 0.80, 0.82, 0.84, 0.88, 0.0, 0.36, true, 0.04);
        mb.pushBeveledBox(gxS, gyS + 0.275, gzS, 1.50, 0.72, 1.42, gyaw, 1, 0.54, 0.90, 0.86, 0.88, 0.92, 0.0, 0.36, true, 0.03);
        mb.emitBakedProp('gothic_statue', gxS, gyS + 1.01, gzS, -gyaw, 0.80, 0.94, 0.80, 27, [0.82, 0.83, 0.86], 1.0, 0.0);
        colliders.push({ x: gxS, z: gzS, r: 0.95 });
      }
      // Gnarled dead trees & creeping moss tufts in Elysium Cemetery (Campiello / San Michele / Conservatory corners)
      const cemTrees = [
        [315.5, -322.0,  0.80, 1.05],
        [358.5, -313.5, -2.40, 0.98],
        [346.0, -353.0,  2.85, 1.08],
        [-66.5, -258.0,  0.65, 0.95],
        [-33.5, -258.0, -0.65, 0.95],
        [229.0,  182.0,  1.20, 1.12],
        [261.0,  192.0, -1.35, 1.06]
      ];
      for (let dti = 0; dti < cemTrees.length; dti++) {
        const [tx, tz, tyaw, tsc] = cemTrees[dti];
        const ty = getTerrainMeshHeight(tx, tz) - 0.04;
        mb.emitBakedProp('dead_tree', tx, ty, tz, tyaw, tsc, tsc, tsc, 18, [0.44, 0.40, 0.36], 1.0, 0.0);
        colliders.push({ x: tx, z: tz, r: 0.55 });
      }
      const cemShrubs = [
        [318.8, -333.2, 0.4], [336.9, -315.2, 1.2], [350.8, -317.2, 2.1],
        [324.8, -337.2, 0.8], [358.8, -329.2, 1.7], [338.8, -341.2, 2.6],
        [-53.6, -239.5, 0.2], [-46.4, -239.5, 1.9]
      ];
      for (let si = 0; si < cemShrubs.length; si++) {
        const [sxS, szS, syaw] = cemShrubs[si];
        const syS = getTerrainMeshHeight(sxS, szS) + 0.01;
        mb.emitBakedProp('shrub_clump', sxS, syS, szS, syaw, 0.74, 0.78, 0.74, 17, [0.23, 0.37, 0.23], 1.0, 0.0);
      }
    }

    // 4. Grand Wrought-Iron Cemetery Perimeter Fence around (+340, -330)
    const rimR = 28.5, fenceSegs = 22;
    const plinthPts = [], topRailPts = [], midRailPts = [], plinthRads = [], railTopRads = [], railMidRads = [];
    const flushFenceArc = () => {
      if (plinthPts.length >= 2) {
        mb.pushTube(plinthPts, plinthRads, 6, 1, 0.48, 0.80, 0.82, 0.84, 0.88, 0.0, true);
        mb.pushTube(topRailPts, railTopRads, 6, 4, 0.75, 0.90, 0.16, 0.18, 0.22, 0.0, false);
        mb.pushTube(midRailPts, railMidRads, 6, 4, 0.70, 0.85, 0.16, 0.18, 0.22, 0.0, false);
      }
      plinthPts.length = 0; topRailPts.length = 0; midRailPts.length = 0;
      plinthRads.length = 0; railTopRads.length = 0; railMidRads.length = 0;
    };
    for (let i = 0; i < fenceSegs; i++) {
      const a0 = (i / fenceSegs) * TWO_PI, a1 = ((i + 1) / fenceSegs) * TWO_PI, aMid = 0.5 * (a0 + a1);
      const signedDGate = Math.atan2(Math.sin(aMid - 2.356), Math.cos(aMid - 2.356));
      const dGate = Math.abs(signedDGate);
      const dMausGate = Math.abs(Math.atan2(Math.sin(aMid + Math.PI * 0.25), Math.cos(aMid + Math.PI * 0.25)));
      const p0x = 340.0 + Math.cos(a0) * rimR, p0z = -330.0 + Math.sin(a0) * rimR;
      const p1x = 340.0 + Math.cos(a1) * rimR, p1z = -330.0 + Math.sin(a1) * rimR;
      const y0 = getTerrainMeshHeight(p0x, p0z), y1 = getTerrainMeshHeight(p1x, p1z);

      if (dGate < 0.38 || dMausGate < 0.34) {
        flushFenceArc();
        if (dGate < 0.38 && dGate > 0.14) {
          const gx = signedDGate < 0 ? p0x : p1x, gz = signedDGate < 0 ? p0z : p1z, gy = getTerrainMeshHeight(gx, gz);
          mb.pushBeveledBox(gx, gy, gz, 1.35, 3.6, 1.35, 0.78, 1, 0.42, 0.92, 0.88, 0.90, 0.94, 0.0, 0.35, true, 0.06);
          mb.pushStreetLamp(gx, gy + 3.55, gz, 1.65, 0.78, lights, cones, true);
          colliders.push({ x: gx, z: gz, r: 0.95 });
        }
        continue;
      }
      if (plinthPts.length === 0) {
        plinthPts.push([p0x, y0 + 0.32, p0z]); plinthRads.push(0.22);
        topRailPts.push([p0x, y0 + 2.05, p0z]); railTopRads.push(0.045);
        midRailPts.push([p0x, y0 + 0.82, p0z]); railMidRads.push(0.040);
      }
      plinthPts.push([p1x, y1 + 0.32, p1z]); plinthRads.push(0.22);
      topRailPts.push([p1x, y1 + 2.05, p1z]); railTopRads.push(0.045);
      midRailPts.push([p1x, y1 + 0.82, p1z]); railMidRads.push(0.040);
      if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
        const dxF = p1x - p0x, dzF = p1z - p0z;
        const segLen = Math.hypot(dxF, dzF) || 1.0;
        const fYaw = Math.atan2(-dzF, dxF);
        if (i === 2 || i === 13) {
          // Decorative closed Gothic Arch Gate portal framed cleanly within perimeter fence wallCollider
          const mx = 0.5 * (p0x + p1x), mz = 0.5 * (p0z + p1z), my = 0.5 * (y0 + y1);
          mb.emitBakedProp('gothic_arch_gate', mx, my + 0.12, mz, fYaw, 1.18, 1.05, 1.0, 26, [0.18, 0.20, 0.23], 1.0, 0.0);
          for (const tF of [0.14, 0.86]) {
            mb.emitBakedProp('iron_fence', mix(p0x, p1x, tF), mix(y0, y1, tF) + 0.30, mix(p0z, p1z, tF), fYaw, (segLen * 0.25) / 1.64, 1.24, 1.0, 26, [0.16, 0.17, 0.20], 1.0, 0.0);
          }
        } else {
          for (let k = 0; k < 3; k++) {
            const tF = (k + 0.5) / 3;
            mb.emitBakedProp('iron_fence', mix(p0x, p1x, tF), mix(y0, y1, tF) + 0.30, mix(p0z, p1z, tF), fYaw, (segLen / 3) / 1.64, 1.24, 1.0, 26, [0.16, 0.17, 0.20], 1.0, 0.0);
          }
        }
      } else {
        for (let pk = 0; pk < 5; pk++) {
          const t = (pk + 0.5) / 5;
          const px = mix(p0x, p1x, t), pz = mix(p0z, p1z, t), py = mix(y0, y1, t);
          mb.pushTube([[px, py + 0.36, pz], [px, py + 2.42, pz]], [0.032, 0.012], 4, 4, 0.62, 0.95, 0.16, 0.18, 0.22, 0.0, true);
        }
      }
      if (i % 2 === 0) mb.pushBeveledBox(p0x, y0, p0z, 0.78, 2.65, 0.78, a0, 1, 0.45, 0.90, 0.86, 0.88, 0.92, 0.0, 0.35, true, 0.05);
      wallColliders.push({ ax: p0x, az: p0z, bx: p1x, bz: p1z, thick: 0.45, y0: Math.min(y0, y1), y1: Math.max(y0, y1) + 2.6 });
    }
    flushFenceArc();

    // Cemetery benches & hiding alcove behind mausoleum hedge
    pushBenchWithAnchor(mb, obbColliders, 338.0, -338.0, -0.78, 'cemetery');
    pushBenchWithAnchor(mb, obbColliders, 349.0, -319.0, 2.35, 'cemetery');
    {
      const hx = 353.0, hz = -356.0, hy = getTerrainMeshHeight(hx, hz);
      mb.pushBeveledBox(hx - 1.0, hy, hz, 0.85, 2.2, 2.8, 0.4, 6, 0.40, 0.82, 0.12, 0.22, 0.15, 0.0, 0.5, true, 0.06);
      colliders.push({ x: hx - 1.0, z: hz, r: 1.0 });
      _EXTERIOR_HIDING_ANCHORS.push({ id: 'hide_cemetery_hedge', kind: 'alcove', x: hx, y: hy, z: hz, yaw: Math.PI * 0.5, indoor: false, buildingId: null });
      _EXTERIOR_PROP_ANCHORS.push({ id: 'prop_cemetery_candle', kind: 'candle', x: 336.0, y: getTerrainMeshHeight(336, -326), z: -326.0, indoor: false, buildingId: null });
    }

    // 5. Ornate Wrought-Iron Arched Entry Gate at Via Sacra Summit Approach (314, 37.5, -304)
    {
      const gxC = 314.0, gzC = -304.0, gyC = getTerrainMeshHeight(gxC, gzC);
      const dxG = 314.0 - 292.0, dzG = -304.0 - (-268.0);
      const lenG = Math.hypot(dxG, dzG) || 1.0;
      const fX = -dxG / lenG, fZ = -dzG / lenG; // Down-ramp direction (SW toward leg 3)
      const pX = -fZ, pZ = fX;                // Perpendicular span across road
      const gYaw = Math.atan2(dxG, -dzG);
      const halfSpan = 2.55;
      for (const side of [-1, 1]) {
        const px = gxC + side * pX * halfSpan, pz = gzC + side * pZ * halfSpan;
        const py = getTerrainMeshHeight(px, pz);
        mb.pushBeveledBox(px, py - 0.25, pz, 1.05, 0.55, 1.05, gYaw, 1, 0.36, 0.84, 0.84, 0.86, 0.90, 0.0, 0.34, true, 0.04);
        mb.pushBeveledBox(px, py + 0.30, pz, 0.86, 2.95, 0.86, gYaw, 1, 0.48, 0.90, 0.88, 0.90, 0.94, 0.0, 0.34, true, 0.04);
        mb.pushBeveledBox(px, py + 3.24, pz, 1.04, 0.26, 1.04, gYaw, 1, 0.68, 0.96, 0.90, 0.92, 0.96, 0.0, 0.38, true, 0.03);
        mb.pushLathe(px, py + 3.50, pz, [[0.20, 0, 0.76], [0.28, 0.26, 0.92], [0.06, 0.76, 1.0]], 10, 1, 0.90, 0.92, 0.96, 0.0, true);
        const lpx = px + fX * 0.54, lpz = pz + fZ * 0.54;
        mb.pushWarmLanternHead(lpx, py + 2.40, lpz, 0.34, 0.14, 2.40, true, true);
        lights.push({ x: lpx, y: py + 2.65, z: lpz, r: 1.0, g: 0.68, b: 0.30, radius: 12.0 });
        colliders.push({ x: px, z: pz, r: 0.60 });

        const hingeX = px - side * pX * 0.44, hingeZ = pz - side * pZ * 0.44;
        const tipX = hingeX - fX * 1.48 - side * pX * 0.28;
        const tipZ = hingeZ - fZ * 1.48 - side * pZ * 0.28;
        mb.pushTube([[hingeX, py + 2.02, hingeZ], [tipX, py + 2.02, tipZ]], [0.032, 0.030], 5, 4, 0.68, 0.90, 0.16, 0.18, 0.22, 0.0, true);
        mb.pushTube([[hingeX, py + 0.40, hingeZ], [tipX, py + 0.40, tipZ]], [0.028, 0.026], 5, 4, 0.55, 0.82, 0.16, 0.18, 0.22, 0.0, true);
        for (let pk = 0; pk < 5; pk++) {
          const f = (pk + 0.5) / 5;
          const kx = mix(hingeX, tipX, f), kz = mix(hingeZ, tipZ, f);
          mb.pushTube([[kx, py + 0.40, kz], [kx, py + 2.26, kz]], [0.022, 0.010], 4, 4, 0.58, 0.92, 0.16, 0.18, 0.22, 0.0, true);
        }
      }
      const gArchPts = [], gArchIn = [], gRads = [], gRadsIn = [];
      for (let s = 0; s <= 16; s++) {
        const a = Math.PI * (1.0 - s / 16);
        const u = Math.cos(a) * halfSpan;
        const h = Math.sin(a) * 1.90;
        gArchPts.push([gxC + pX * u, gyC + 3.35 + h, gzC + pZ * u]);
        gRads.push(0.056);
        gArchIn.push([gxC + pX * (u * 0.90), gyC + 3.22 + h * 0.86, gzC + pZ * (u * 0.90)]);
        gRadsIn.push(0.036);
      }
      mb.pushTube(gArchPts, gRads, 6, 4, 0.75, 0.96, 0.16, 0.18, 0.22, 0.0, false);
      mb.pushTube(gArchIn, gRadsIn, 5, 4, 0.72, 0.92, 0.16, 0.18, 0.22, 0.0, false);
      mb.pushBeveledBox(gxC, gyC + 5.25, gzC, 0.14, 0.95, 0.14, gYaw, 4, 0.80, 0.98, 0.18, 0.20, 0.24, 0.0, 0.6, false, 0.015);
      mb.pushBeveledBox(gxC, gyC + 5.75, gzC, 0.58, 0.12, 0.12, gYaw, 4, 0.82, 0.98, 0.18, 0.20, 0.24, 0.0, 0.6, false, 0.015);
    }
    return epitaphPlaque;
  }

  // ==========================================================================
  // 14. HARBOR WHARF, WALKABLE LIGHTHOUSE CAUSEWAY, HOLLOW LIGHTHOUSE & TRAM STATION
  // ==========================================================================

  function buildHarborAndTramInfrastructure(mb, glassMb, lights, cones, colliders, wallColliders, obbColliders, perches) {
    // 1. AAA VENETIAN RAINY TIMBER WHARF PIER (x in [-228, -196], z in [302, 324], y = +0.34m)
    const pierY = 0.34;
    const randH = mulberry32(6012);
    for (const szB of [304.0, 310.0, 316.0, 322.0]) {
      mb.pushBeveledBox(-212.0, pierY - 0.44, szB, 31.2, 0.26, 0.36, 0, 6, 0.34, 0.62, 0.30, 0.24, 0.19, 0.0, 0.35, true, 0.03);
    }
    mb.pushQuad(-228.0, pierY - 0.045, 302.1, -228.0, pierY - 0.045, 323.9, -196.0, pierY - 0.045, 323.9, -196.0, pierY - 0.045, 302.1,
      6, 0.24, 0.24, 0.24, 0.24, 0.20, 0.16, 0.13, 0.0, 0.35);
    const numPlanks = 40, pStart = -228.0, pEnd = -196.0, pPitch = (pEnd - pStart) / numPlanks;
    for (let i = 0; i < numPlanks; i++) {
      const px = pStart + (i + 0.5) * pPitch, jitterY = (randH() - 0.5) * 0.012, shade = 0.84 + randH() * 0.26;
      mb.pushBeveledBox(px, pierY - 0.115 + jitterY, 313.0, pPitch - 0.065, 0.14, 21.50, 0, 6, 0.46, 0.88, 0.44 * shade, 0.35 * shade, 0.28 * shade, 0.0, 0.38, true, 0.02);
    }
    for (const edgeZ of [302.05, 323.95]) {
      mb.pushBeveledBox(-212.0, pierY - 0.015, edgeZ, 32.0, 0.24, 0.36, 0, 6, 0.55, 0.90, 0.36, 0.28, 0.22, 0.0, 0.40, true, 0.03);
    }

    const pileXs = [-226, -217, -207, -197], pileZs = [302.6, 313.0, 323.4];
    for (let xi = 0; xi < pileXs.length; xi++) {
      const px = pileXs[xi];
      for (let zi = 0; zi < pileZs.length; zi++) {
        const pz = pileZs[zi];
        const topExt = (zi !== 1 && xi > 0) ? (pierY + 0.72) : (pierY - 0.02);
        mb.pushLathe(px, WATER_Y - 1.5, pz, [[0.34, 0, 0.28], [0.30, topExt - (WATER_Y - 1.5) - 0.12, 0.78], [0.27, topExt - (WATER_Y - 1.5), 0.90]], 12, 6, 0.36, 0.28, 0.22, 0.0, true);
        if (xi < pileXs.length - 1 && zi !== 1) {
          const nx = pileXs[xi + 1];
          mb.pushTube([[px, WATER_Y - 0.25, pz], [nx, pierY - 0.25, pz]], [0.10, 0.10], 6, 6, 0.35, 0.65, 0.32, 0.25, 0.20, 0.0, false);
          mb.pushTube([[nx, WATER_Y - 0.25, pz], [px, pierY - 0.25, pz]], [0.10, 0.10], 6, 6, 0.35, 0.65, 0.32, 0.25, 0.20, 0.0, false);
        }
      }
    }

    // 1B. WALKABLE STONE & TIMBER HARBOR BREAKWATER CAUSEWAY connecting Wharf (-202, 318) -> Lighthouse (-145, 355)
    {
      const cbSegs = 24, ax = -202.0, az = 318.0, bx = -145.0, bz = 355.0, cbHW = 2.05;
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1.0;
      const tx = dx / len, tz = dz / len, nx = -tz, nz = tx;
      const cbY = (t) => mix(0.34, 0.28, t) + Math.sin(t * Math.PI) * 0.42;
      const railL = [], railR = [], rRads = [];
      const railSegs = 21; // Terminate rails/colliders cleanly at t = 0.875 before Lighthouse deck (r = 7.6m) & door_lighthouse_main
      const tPierEdge = 6.0 / 57.0; // Wharf east edge at x = -196.0 -> zero overlap with raised timber planks!
      for (let s = 0; s <= cbSegs; s++) {
        const t = s / cbSegs;
        const cx0 = mix(ax, bx, t), cz0 = mix(az, bz, t), y0 = cbY(t);
        if (s <= railSegs) {
          railL.push([cx0 - nx * (cbHW - 0.14), y0 + 0.98, cz0 - nz * (cbHW - 0.14)]);
          railR.push([cx0 + nx * (cbHW - 0.14), y0 + 0.98, cz0 + nz * (cbHW - 0.14)]);
          rRads.push(0.068);
        }
        if (s >= 2 && s < railSegs) {
          const ts0 = s === 2 ? tPierEdge : t;
          const ts1 = (s + 1) / cbSegs;
          const xS0 = mix(ax, bx, ts0), zS0 = mix(az, bz, ts0), yS0 = s === 2 ? (pierY + 0.056) : cbY(ts0);
          const xS1 = mix(ax, bx, ts1), zS1 = mix(az, bz, ts1), yS1 = cbY(ts1);
          const l0 = [xS0 - nx * cbHW, yS0, zS0 - nz * cbHW], r0 = [xS0 + nx * cbHW, yS0, zS0 + nz * cbHW];
          const l1 = [xS1 - nx * cbHW, yS1, zS1 - nz * cbHW], r1 = [xS1 + nx * cbHW, yS1, zS1 + nz * cbHW];
          if (s === 2) {
            mb.pushQuad(r0[0], pierY - 0.14, r0[2], l0[0], pierY - 0.14, l0[2], l0[0], l0[1], l0[2], r0[0], r0[1], r0[2], 1, 0.42, 0.42, 0.80, 0.80, 0.72, 0.76, 0.80, 0.0, 0.36);
          }
          mb.pushQuad(l0[0], l0[1], l0[2], r0[0], r0[1], r0[2], r1[0], r1[1], r1[2], l1[0], l1[1], l1[2], 1, 0.88, 0.88, 0.88, 0.88, 0.82, 0.84, 0.88, 0.0, 0.36);
          mb.pushQuad(r0[0], r0[1] - 0.35, r0[2], r1[0], r1[1] - 0.35, r1[2], r1[0], r1[1], r1[2], r0[0], r0[1], r0[2], 1, 0.45, 0.45, 0.80, 0.80, 0.72, 0.76, 0.80, 0.0, 0.36);
          mb.pushQuad(l1[0], l1[1] - 0.35, l1[2], l0[0], l0[1] - 0.35, l0[2], l0[0], l0[1], l0[2], l1[0], l1[1], l1[2], 1, 0.45, 0.45, 0.80, 0.80, 0.72, 0.76, 0.80, 0.0, 0.36);
        }
        if (s % 2 === 0 && s > 0 && s <= railSegs) {
          for (const side of [-1, 1]) {
            const px = cx0 + nx * side * (cbHW - 0.14), pz = cz0 + nz * side * (cbHW - 0.14);
            mb.pushTube([[px, WATER_Y - 1.4, pz], [px, y0 + 1.05, pz]], [0.18, 0.10], 8, 6, 0.32, 0.88, 0.34, 0.26, 0.20, 0.0, true);
          }
        }
      }
      mb.pushTube(railL, rRads, 6, 6, 0.78, 0.90, 0.38, 0.29, 0.22, 0.0, true);
      mb.pushTube(railR, rRads, 6, 6, 0.78, 0.90, 0.38, 0.29, 0.22, 0.0, true);
      const tEnd = railSegs / cbSegs;
      const ex = mix(ax, bx, tEnd), ez = mix(az, bz, tEnd);
      wallColliders.push({ ax: ax - nx * cbHW, az: az - nz * cbHW, bx: ex - nx * cbHW, bz: ez - nz * cbHW, thick: 0.28, y0: 0.0, y1: 1.9 });
      wallColliders.push({ ax: ax + nx * cbHW, az: az + nz * cbHW, bx: ex + nx * cbHW, bz: ez + nz * cbHW, thick: 0.28, y0: 0.0, y1: 1.9 });
    }

    // Harbor Esplanade Seawall along West Coastline (z = 328, x in [-488 .. -229]) + West Sea Return Wall (x = -484)
    for (let sx = -488.0; sx < -229.0; sx += 16.0) {
      const segW = Math.min(16.0, -229.0 - sx);
      const mx = sx + segW * 0.5;
      mb.pushBeveledBox(mx, WATER_Y - 1.2, 328.2, segW, 2.2, 1.4, 0, 1, 0.34, 0.88, 0.80, 0.82, 0.86, 0.0, 0.32, true, 0.04);
      mb.pushBeveledBox(mx, 0.96, 328.2, segW, 0.18, 1.56, 0, 1, 0.72, 0.94, 0.88, 0.90, 0.94, 0.0, 0.36, true, 0.02);
      wallColliders.push({ ax: sx, az: 328.2, bx: sx + segW, bz: 328.2, thick: 1.4, y0: -0.5, y1: 2.2 });
      if (sx >= -408.0 && ((Math.round(sx) + 408) % 48) === 0) {
        mb.pushStreetLamp(mx, getTerrainMeshHeight(mx, 326.2), 326.2, 5.4, Math.PI, lights, cones, false);
        colliders.push({ x: mx, z: 326.2, r: 0.48 });
      }
    }
    for (let sz = 256.0; sz < 328.0; sz += 18.0) {
      const segL = Math.min(18.0, 328.0 - sz);
      const mz = sz + segL * 0.5;
      mb.pushBeveledBox(-484.0, 0.2, mz, 1.6, 2.4, segL, 0, 1, 0.36, 0.90, 0.76, 0.80, 0.84, 0.0, 0.32, true, 0.04);
      wallColliders.push({ ax: -484.0, az: sz, bx: -484.0, bz: sz + segL, thick: 1.6, y0: -0.5, y1: 2.8 });
    }

    // 16-sided Carved Iron Bollards on Harbor Wharf Pier
    const bollardPts = [[-224.0, 302.6], [-212.0, 302.6], [-196.8, 303.4], [-196.8, 314.0], [-196.8, 323.0], [-214.0, 323.2]];
    for (let bi = 0; bi < bollardPts.length; bi++) {
      const bx = bollardPts[bi][0], bz = bollardPts[bi][1];
      mb.pushBeveledBox(bx, pierY, bz, 0.72, 0.12, 0.72, 0.0, 1, 0.40, 0.86, 0.80, 0.82, 0.86, 0.0, 0.36, true, 0.03);
      mb.pushLathe(bx, pierY + 0.11, bz, [[0.28, 0.0, 0.42], [0.21, 0.12, 0.68], [0.18, 0.44, 0.84], [0.27, 0.56, 0.94], [0.24, 0.68, 0.96], [0.12, 0.72, 0.90]], 16, 4, 0.18, 0.20, 0.24, 0.0, true);
      mb.pushLathe(bx, pierY + 0.82, bz, [[0.14, 0.0, 0.78], [0.12, 0.06, 0.94], [0.02, 0.11, 1.0]], 12, 11, 0.90, 0.72, 0.32, 0.06, true);
      colliders.push({ x: bx, z: bz, r: 0.38 });
      if (bi % 2 === 0) {
        mb.pushLathe(bx - 0.55, pierY, bz + (bz > 313 ? -0.45 : 0.45), [[0.38, 0.0, 0.48], [0.36, 0.14, 0.84], [0.16, 0.16, 0.74], [0.14, 0.02, 0.45]], 12, 6, 0.64, 0.52, 0.36, 0.0, true);
      }
    }
    for (const cp of [
      [[-224.0, pierY + 0.42, 302.6], [-212.0, pierY + 0.42, 302.6], 0.32],
      [[-212.0, pierY + 0.42, 302.6], [-196.8, pierY + 0.42, 303.4], 0.28],
      [[-196.8, pierY + 0.42, 323.0], [-194.2, WATER_Y + 0.70, 319.0], 0.30]
    ]) {
      const a = cp[0], b = cp[1], sag = cp[2], cPts = [];
      for (let s = 0; s <= 6; s++) { const t = s / 6; cPts.push([mix(a[0], b[0], t), mix(a[1], b[1], t) - Math.sin(t * Math.PI) * sag, mix(a[2], b[2], t)]); }
      mb.pushTube(cPts, [0.036, 0.034, 0.032, 0.032, 0.032, 0.034, 0.036], 6, 6, 0.55, 0.78, 0.62, 0.50, 0.34, 0.0, false);
    }

    mb.pushBarrel(-224.5, pierY, 304.2, 1.05, null);
    mb.pushBarrel(-223.4, pierY, 303.8, 0.98, null);
    mb.pushBarrel(-224.0, pierY + 1.02, 304.0, 0.92, null);
    mb.pushBarrel(-222.2, pierY, 304.3, 1.00, 0.45);
    mb.pushCrate(-218.2, pierY, 304.2, 1.45, 1.05, 1.25, 0.18);
    mb.pushCrate(-216.7, pierY, 303.9, 1.05, 0.82, 1.05, -0.24);
    mb.pushCrate(-218.0, pierY + 1.07, 304.1, 0.88, 0.74, 0.88, 0.52);

    mb.pushBarrel(-220.5, pierY, 321.4, 1.02, null);
    mb.pushBarrel(-219.4, pierY, 321.8, 0.96, 1.2);
    mb.pushCrate(-215.4, pierY, 321.2, 1.50, 1.12, 1.28, -0.14);
    mb.pushCrate(-213.9, pierY, 321.6, 0.96, 0.85, 0.96, 0.35);
    colliders.push({ x: -223.5, z: 304.0, r: 1.4 });
    obbColliders.push({ cx: -217.6, cz: 304.0, hx: 1.35, hz: 0.8, yaw: 0, y0: pierY, y1: pierY + 1.8 });
    obbColliders.push({ cx: -214.8, cz: 321.4, hx: 1.45, hz: 0.8, yaw: 0, y0: pierY, y1: pierY + 1.3 });

    // Harbor Esplanade Benches, Hiding Alcove & Pickup Prop
    pushBenchWithAnchor(mb, obbColliders, -242.0, 294.0, Math.PI * 0.5, 'harbor');
    pushBenchWithAnchor(mb, obbColliders, -225.0, 294.0, Math.PI * 0.5, 'harbor');
    _EXTERIOR_HIDING_ANCHORS.push({ id: 'hide_harbor_crates', kind: 'alcove', x: -220.5, y: pierY, z: 304.5, yaw: 0.0, indoor: false, buildingId: null });
    _EXTERIOR_PROP_ANCHORS.push({ id: 'prop_harbor_bottle', kind: 'bottle', x: -215.2, y: pierY + 0.84, z: 304.2, indoor: false, buildingId: null });

    for (const g of [{ x: -222.5, z: 302.8, yaw: 0.25 }, { x: -198.4, z: 303.6, yaw: -0.45 }, { x: -198.4, z: 322.6, yaw: -2.65 }]) {
      const gc = Math.cos(g.yaw), gs = Math.sin(g.yaw), ax = g.x + gc * 1.15, az = g.z + gs * 1.15;
      mb.pushTube([[g.x, pierY, g.z], [g.x, pierY + 4.4, g.z], [g.x + gc * 0.55, pierY + 5.25, g.z + gs * 0.55], [ax, pierY + 5.05, az]], [0.13, 0.085, 0.065, 0.045], 8, 4, 0.45, 0.90, 0.18, 0.20, 0.24, 0.0, true);
      mb.pushTube([[ax, pierY + 5.05, az], [ax, pierY + 4.42, az]], [0.022, 0.022], 5, 4, 0.7, 0.85, 0.22, 0.22, 0.26, 0.0, false);
      mb.pushWarmLanternHead(ax, pierY + 3.64, az, 0.54, 0.22, 2.60, true, true);
      lights.push({ x: ax, y: pierY + 4.0, z: az, r: 1.0, g: 0.70, b: 0.30, radius: 19.5 });
      cones.push({ x: ax, y: pierY + 3.9, z: az, r: 1.0, g: 0.72, b: 0.34, height: 4.8, radius: 2.35 });
    }
    perches.push({ x: -198.4, y: pierY + 5.4, z: 303.6 });

    // Harbor Gantry Crane (tip at [-197.0, pierY + 10.6, 319.0])
    mb.pushBeveledBox(-204.0, pierY, 322.2, 1.35, 2.2, 1.35, 0.3, 4, 0.48, 0.82, 0.20, 0.22, 0.26, 0.0, 0.4, true, 0.05);
    mb.pushTube([[-204.0, pierY + 2.0, 322.2], [-197.0, pierY + 10.6, 319.0]], [0.22, 0.14], 8, 4, 0.65, 0.95, 0.20, 0.22, 0.26, 0.0, true);
    mb.pushTube([[-197.0, pierY + 10.6, 319.0], [-197.0, pierY + 4.2, 319.0]], [0.032, 0.032], 5, 4, 0.7, 0.8, 0.26, 0.26, 0.30, 0.0, false);
    obbColliders.push({ cx: -204.0, cz: 322.2, hx: 0.75, hz: 0.75, yaw: 0.3, y0: pierY, y1: pierY + 2.3 });

    // Harbor moored gondolas: static mooring posts + lantern lights (bobbing vessels built in buildDynamicVerts!)
    for (let i = 9; i < MOORED_GONDOLAS.length; i++) {
      const g = MOORED_GONDOLAS[i];
      const c = Math.cos(g.yaw), s = Math.sin(g.yaw);
      const P = (lx, ly, lz) => [g.x + lx * c - lz * s, g.y + ly, g.z + lx * s + lz * c];
      mb.pushTube([P(1.15, -1.2, 1.6), P(1.32, 2.35, 1.68)], [0.13, 0.11], 8, 6, 0.35, 0.85, 0.44, 0.26, 0.22, 0.0, true);
      if (g.hasLight && lights) {
        const lPos = P(0.18, 0.72, 3.15);
        lights.push({ x: lPos[0], y: lPos[1] + 0.35, z: lPos[2], r: 1.0, g: 0.68, b: 0.28, radius: 11.0 });
      }
    }

    // 2. Anchored Classic Gothic Sailboat lantern light & mast raven perch (vessel animated in buildDynamicVerts!)
    {
      const bx = HARBOR_SAILBOAT.x, by = HARBOR_SAILBOAT.y, bz = HARBOR_SAILBOAT.z, bYaw = HARBOR_SAILBOAT.yaw;
      const bc = Math.cos(bYaw), bs = Math.sin(bYaw);
      const slP = [bx + 0 * bc - (-4.9) * bs, by + 2.15, bz + 0 * bs + (-4.9) * bc];
      lights.push({ x: slP[0], y: slP[1] + 0.4, z: slP[2], r: 1.0, g: 0.68, b: 0.28, radius: 14.0 });
      perches.push({ x: bx, y: by + 14.5, z: bz });
    }

    // 3. SOARING CIRCULAR STONE HARBOR LIGHTHOUSE WITH HOLLOW ENTERABLE BASE ROOM!
    {
      const lh = BUILDINGS.find(b => b.id === 'lighthouse');
      const lx = lh.cx, lz = lh.cz;
      // Circular stone breakwater foundation deck strictly BELOW floorY = 0.28 (top at y = 0.25!)
      mb.pushLathe(lx, WATER_Y - 1.8, lz, [[7.4, 0.0, 0.30], [6.6, 2.2, 0.65], [6.2, 3.30, 0.88], [0.1, 3.30, 0.86]], 24, 1, 0.78, 0.82, 0.86, 0.0, false);
      // Hollow 5.4x5.4 stone base room (ly = 0..4.6, real arched West doorway facing causeway footbridge!)
      buildAllFourHollowWalls(mb, glassMb, lh, 1, 0.88, 0.90, 0.95, wallColliders);
      // Soaring 24-sided circular tapered Lighthouse Tower starting strictly ABOVE interiorHeight (y = 4.94..29.6m!)
      const towerBase = lh.floorY + lh.interiorHeight + 0.06;
      mb.pushBeveledBox(lx, towerBase - 0.04, lz, 5.8, 0.42, 5.8, 0, 1, 0.65, 0.94, 0.92, 0.94, 0.97, 0.0, 0.32, false, 0.06);
      mb.pushLathe(lx, towerBase + 0.35, lz, [
        [3.15, 0.0, 0.56], [2.95, 5.2, 0.86], [3.12, 5.5, 0.88], [2.88, 5.8, 0.84],
        [2.52, 13.5, 0.92], [2.72, 13.9, 0.90], [2.46, 14.3, 0.88], [2.38, 17.5, 0.92],
        [3.18, 18.5, 0.86], [3.22, 18.95, 0.96], [2.15, 19.0, 0.88]
      ], 24, 1, 0.88, 0.90, 0.95, 0.0, true);
      for (let w = 0; w < 3; w++) {
        const wa = 2.4 + w * 0.6, wy = towerBase + 2.8 + w * 4.8, wr = 3.05 - w * 0.22;
        mb.pushWindowBox(lx + Math.cos(wa) * wr, wy, lz + Math.sin(wa) * wr, 0.52, 1.35, 0.16, -wa + Math.PI * 0.5, 4030 + w * 5, w === 1, 0.28, 0.94, 0.76, 0.48);
      }
      const gPts = [], gRads = [];
      for (let s = 0; s <= 24; s++) { const a = (s / 24) * TWO_PI; gPts.push([lx + Math.cos(a) * 3.08, towerBase + 20.1, lz + Math.sin(a) * 3.08]); gRads.push(0.06); }
      mb.pushTube(gPts, gRads, 6, 4, 0.80, 0.95, 0.16, 0.18, 0.22, 0.0, false);
      const beaconY = towerBase + 19.35;
      mb.pushLathe(lx, beaconY, lz, [[1.95, 0.0, 0.95], [1.98, 2.65, 1.0], [1.85, 2.85, 0.95]], 20, 15, 1.0, 0.80, 0.36, 4.2, true);
      for (let m = 0; m < 8; m++) {
        const ma = (m / 8) * TWO_PI;
        mb.pushTube([[lx + Math.cos(ma) * 2.04, beaconY, lz + Math.sin(ma) * 2.04], [lx + Math.cos(ma) * 2.04, beaconY + 2.9, lz + Math.sin(ma) * 2.04]], [0.09, 0.08], 6, 4, 0.75, 0.95, 0.16, 0.18, 0.22, 0.0, false);
      }
      // Layer 20: Verdigris Copper Lighthouse Dome
      mb.pushLathe(lx, beaconY + 2.85, lz, [[2.32, 0.0, 0.76], [1.75, 1.25, 0.88], [0.85, 2.35, 0.95], [0.06, 4.4, 1.0]], 16, 20, 0.68, 0.88, 0.80, 0.0, true);
      NS.LIGHTHOUSE_POS = [lx, beaconY + 1.4, lz];
      lights.push({ x: lx, y: beaconY + 1.4, z: lz, r: 1.0, g: 0.84, b: 0.42, radius: 42.0 });
      cones.push({ x: lx, y: beaconY + 1.2, z: lz, r: 1.0, g: 0.86, b: 0.46, height: 44.0, radius: 6.8, sweep: true });
    }

    // 4. HOLLOW ENTERABLE VICTORIAN HARBOR TRAM STATION WAITING ROOM at (-149, 149)!
    {
      const ts = BUILDINGS.find(b => b.id === 'tram_station');
      buildAllFourHollowWalls(mb, glassMb, ts, 1, 0.84, 0.86, 0.90, wallColliders);
      // Exterior foundation plinth strictly below floorY + front platform step apron (0.00 -> 0.13 -> 0.22 -> 0.26)
      mb.pushBeveledBox(ts.cx, -0.1, ts.cz, ts.depth + 0.6, ts.floorY + 0.08, ts.width + 0.6, 0, 1, 0.40, 0.86, 0.80, 0.82, 0.86, 0.0, 0.30, true, 0.04);
      mb.pushBeveledBox(ts.cx + ts.depth * 0.5 + 0.55, -0.04, ts.cz, 0.72, 0.17, 2.5, 0, 1, 0.42, 0.88, 0.82, 0.84, 0.88, 0.0, 0.32, true, 0.025);
      // Overhanging mossy-slate canopy roof strictly ABOVE interiorHeight & cleanly clear of tram pantograph loop!
      const rY = ts.floorY + ts.interiorHeight + 0.05;
      mb.pushBeveledBox(ts.cx + 0.35, rY, ts.cz, ts.depth + 1.4, 0.24, ts.width + 0.6, 0, 4, 0.72, 0.92, 0.18, 0.20, 0.24, 0.0, 0.4, false, 0.04);
      mb.pushLathe(ts.cx + 0.2, rY + 0.22, ts.cz, [[4.4, 0, 0.76], [0.25, 2.1, 0.98]], 4, 2, 0.70, 0.84, 0.78, 0.0, false, Math.PI * 0.25);
      // Exterior hanging platform lamps under front awning
      for (const zOff of [-3.0, 3.0]) {
        mb.pushWarmLanternHead(ts.cx + ts.depth * 0.5 + 0.85, rY - 0.62, ts.cz + zOff, 0.34, 0.15, 2.45, true, true);
      }
      lights.push({ x: ts.cx + ts.depth * 0.5 + 1.5, y: rY - 0.3, z: ts.cz, r: 1.0, g: 0.72, b: 0.34, radius: 18.0 });
    }

    // 5. Continuous Twin Steel Tram Rails + Overhead Traction Poles (strictly clear of bridge decks, tram sweep, ?spot=plaza, ?spot=harbor & building footprints!)
    const railSteps = 180, gauge = 0.72;
    const tramTrackPts = [];
    for (let ti = 0; ti < railSteps; ti++) tramTrackPts.push(getTramPose(ti / railSteps));
    const isNearBridge = (qx, qz) => {
      for (let bi = 0; bi < BRIDGES.length; bi++) {
        const b = BRIDGES[bi];
        if (Math.abs(qz - b.z) <= b.halfWidth + 2.5 && Math.abs(qx - b.cx) <= b.halfSpan + 5.5) return true;
      }
      return false;
    };
    const isInsideAnyBuilding = (qx, qz, pad) => {
      for (let bi = 0; bi < BUILDINGS.length; bi++) {
        const b = BUILDINGS[bi];
        const loc = worldToBuildingLocal(b, qx, 0, qz);
        if (Math.abs(loc[0]) < b.width * 0.5 + pad && Math.abs(loc[2]) < b.depth * 0.5 + pad) return true;
      }
      return false;
    };
    const isPoleClearOfTram = (qx, qz) => {
      for (let ti = 0; ti < tramTrackPts.length; ti++) {
        if (Math.hypot(qx - tramTrackPts[ti].x, qz - tramTrackPts[ti].z) < 2.55) return false;
      }
      return true;
    };
    for (let i = 0; i < railSteps; i++) {
      const p0 = tramTrackPts[i], p1 = tramTrackPts[(i + 1) % railSteps];
      const r0x = Math.cos(p0.yaw), r0z = Math.sin(p0.yaw), r1x = Math.cos(p1.yaw), r1z = Math.sin(p1.yaw);
      const ry0 = Math.max(WATER_Y + 0.5, getWalkableHeight(p0.x, p0.z)) + 0.04;
      const ry1 = Math.max(WATER_Y + 0.5, getWalkableHeight(p1.x, p1.z)) + 0.04;
      for (const side of [-gauge, gauge]) {
        mb.pushTube([[p0.x + r0x * side, ry0, p0.z + r0z * side], [p1.x + r1x * side, ry1, p1.z + r1z * side]], [0.055, 0.055], 4, 4, 0.72, 0.88, 0.48, 0.52, 0.58, 0.0, false);
      }
      if (i % 11 === 0) {
        const px = p0.x + r0x * 2.95, pz = p0.z + r0z * 2.95;
        const inPlazaVista = (Math.abs(px) < 42.0 && pz > 40.0 && pz < 86.0);
        const inHarborVista = (px < -210.0 && pz > 270.0 && pz < 332.0);
        if (!inPlazaVista && !inHarborVista && !isNearBridge(p0.x, p0.z) && !isNearBridge(px, pz) && !isInsideAnyBuilding(px, pz, 1.5) && isPoleClearOfTram(px, pz)) {
          const py = getWalkableHeight(px, pz);
          if (py > WATER_Y + 0.8) {
            const armY = Math.max(py, p0.y) + 6.55;
            const poleTop = armY + 0.35;
            mb.pushTube([[px, py, pz], [px, poleTop, pz]], [0.11, 0.075], 8, 4, 0.45, 0.88, 0.18, 0.20, 0.24, 0.0, true);
            mb.pushTube([[px, armY, pz], [p0.x, armY, p0.z]], [0.055, 0.04], 6, 4, 0.75, 0.90, 0.18, 0.20, 0.24, 0.0, true);
            colliders.push({ x: px, z: pz, r: 0.22 });
          }
        }
      }
    }
  }

  // ==========================================================================
  // 15. PHYSICAL PERIMETER BARRIERS (±460..495m) & 3,000m LAYERED HORIZONS
  // ==========================================================================

  function pushCraggyCliffMassif(mb, cx, cy, cz, spanX, spanZ, height, yaw, seed, boundsOpt) {
    const rand = mulberry32(seed >>> 0);
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const nx = 8, nz = 5;

    // 3 asymmetric sub-peak centers + continuous craggy ridge spine
    const p0u = -0.22 + (rand() - 0.5) * 0.14, p0v = (rand() - 0.5) * 0.16, p0h = 0.86 + rand() * 0.14, p0w = 0.24 + rand() * 0.06;
    const p1u =  0.18 + (rand() - 0.5) * 0.14, p1v = (rand() - 0.5) * 0.18, p1h = 0.72 + rand() * 0.22, p1w = 0.22 + rand() * 0.06;
    const p2u =  0.00 + (rand() - 0.5) * 0.18, p2v = (rand() - 0.5) * 0.14, p2h = 0.78 + rand() * 0.18, p2w = 0.28 + rand() * 0.08;
    const phA = rand() * TWO_PI, phB = rand() * TWO_PI;

    const isOliveLimestone = !!(boundsOpt && boundsOpt.oliveLimestone);
    // Dark misty slate-limestone tint, or rich weathered dark olive-moss limestone on NE monastery hillside
    const baseR = isOliveLimestone ? (0.31 + rand() * 0.08) : (0.38 + rand() * 0.14);
    const baseG = isOliveLimestone ? (0.34 + rand() * 0.08) : (0.42 + rand() * 0.14);
    const baseB = isOliveLimestone ? (0.28 + rand() * 0.07) : (0.48 + rand() * 0.14);
    const uvScale = isOliveLimestone ? 0.11 : 0.06;
    const rockLayer = isOliveLimestone ? 29 : 16;

    const verts = new Array((nx + 1) * (nz + 1));
    for (let iz = 0; iz <= nz; iz++) {
      const v = iz / nz - 0.5;
      for (let ix = 0; ix <= nx; ix++) {
        const u = ix / nx - 0.5;
        const isEdge = (ix === 0 || ix === nx || iz === 0 || iz === nz);

        const envU = Math.max(0.0, Math.cos(u * Math.PI));
        const envV = Math.max(0.0, Math.cos(v * Math.PI));
        const edgeEnv = Math.pow(envU * envV, 0.56);

        const ridgeV = Math.exp(-Math.pow((v - 0.06 * Math.sin(u * 5.0 + phA)) / 0.26, 2.0));
        const pk0 = p0h * Math.exp(-((u - p0u) * (u - p0u) / (p0w * p0w) + (v - p0v) * (v - p0v) / 0.09));
        const pk1 = p1h * Math.exp(-((u - p1u) * (u - p1u) / (p1w * p1w) + (v - p1v) * (v - p1v) / 0.09));
        const pk2 = p2h * Math.exp(-((u - p2u) * (u - p2u) / (p2w * p2w) + (v - p2v) * (v - p2v) / 0.10));
        const rawElev = Math.max(0.58 * ridgeV, pk0, pk1, pk2);

        const crag = 1.0 + 0.22 * Math.sin(u * 13.0 + phA) * Math.cos(v * 9.0 + phB) + 0.14 * Math.cos((u - v) * 17.0 + phB);
        const hFrac = clamp(rawElev * edgeEnv * crag, 0.0, 1.15);
        // Stepped limestone strata ledges
        const strataFrac = hFrac + 0.055 * Math.sin(hFrac * 18.0);
        let ly = isEdge ? -2.4 : strataFrac * height;

        const lx = u * spanX + (isEdge ? 0.0 : Math.sin(v * 9.0 + ix * 1.7 + phA) * spanX * 0.045);
        const lz = v * spanZ + (isEdge ? 0.0 : Math.cos(u * 8.0 + iz * 2.1 + phB) * spanZ * 0.075);

        let wx = cx + lx * cosY - lz * sinY;
        let wz = cz + lx * sinY + lz * cosY;

        let wasClamped = false;
        if (boundsOpt) {
          if (boundsOpt.minX !== undefined && wx < boundsOpt.minX) { wx = boundsOpt.minX; wasClamped = true; }
          if (boundsOpt.maxX !== undefined && wx > boundsOpt.maxX) { wx = boundsOpt.maxX; wasClamped = true; }
          if (boundsOpt.minZ !== undefined && wz < boundsOpt.minZ) { wz = boundsOpt.minZ; wasClamped = true; }
          if (boundsOpt.maxZ !== undefined && wz > boundsOpt.maxZ) { wz = boundsOpt.maxZ; wasClamped = true; }
        }
        if (wasClamped) ly = Math.min(ly, -1.8);

        const groundY = getTerrainHeight(clamp(wx, -828.0, 828.0), clamp(wz, -828.0, 828.0));
        const wy = (isEdge || wasClamped) ? (Math.min(cy, groundY) - 2.4) : (Math.max(cy, groundY - 2.0) + ly);
        const hNorm = clamp(ly / Math.max(1.0, height), 0.0, 1.0);
        const ao = mix(0.32, isOliveLimestone ? 0.82 : 0.94, Math.pow(hNorm, 0.72));

        verts[iz * (nx + 1) + ix] = [wx, wy, wz, wx * uvScale, (wz * 0.45 + wy * 0.85) * uvScale, ao];
      }
    }

    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const p00 = verts[iz * (nx + 1) + ix];
        const p10 = verts[iz * (nx + 1) + ix + 1];
        const p01 = verts[(iz + 1) * (nx + 1) + ix];
        const p11 = verts[(iz + 1) * (nx + 1) + ix + 1];
        const fTone = 0.92 + 0.14 * ((ix * 7 + iz * 13) % 5) / 4.0;
        const r = isOliveLimestone ? clamp(baseR * fTone, 0.28, 0.42) : clamp(baseR * fTone, 0.44, 0.68);
        const g = isOliveLimestone ? clamp(baseG * fTone, 0.31, 0.45) : clamp(baseG * fTone, 0.48, 0.72);
        const b = isOliveLimestone ? clamp(baseB * fTone, 0.26, 0.38) : clamp(baseB * fTone, 0.56, 0.80);
        mb.pushTri(
          p00[0], p00[1], p00[2], p01[0], p01[1], p01[2], p11[0], p11[1], p11[2],
          p00[3], p00[4], p01[3], p01[4], p11[3], p11[4],
          rockLayer, p00[5], p01[5], p11[5], r, g, b, 0.0
        );
        mb.pushTri(
          p00[0], p00[1], p00[2], p11[0], p11[1], p11[2], p10[0], p10[1], p10[2],
          p00[3], p00[4], p11[3], p11[4], p10[3], p10[4],
          rockLayer, p00[5], p11[5], p10[5], r * 0.97, g * 0.97, b * 0.98, 0.0
        );
      }
    }
  }

  function buildNorthCityGateAndOuterDistricts(mb, lights, cones, colliders, wallColliders, obbColliders, perches, fireEmitters) {
    // ========================================================================
    // A. MONUMENTAL FORTIFIED VENETIAN NORTH CITY GATE (PORTA TERRAFERMA)
    //    & NIGHT-WATCH CHECKPOINT AT (0.0, 0.28, -336.0 -> -304.0)
    // ========================================================================
    const pY = 0.28;
    const istrian = [0.82, 0.80, 0.75];
    const brick = [0.62, 0.32, 0.24];
    const mossStone = [0.42, 0.49, 0.43];

    // 1. Dressed wet-cobble Checkpoint Plaza deck (x in [-26.5..+26.5], z in [-346.5..-303.5], 12mm below 0.28 stone thresholds -> 0 z-fight!)
    //    & Strada Nuova del Nord gaslit paved avenue connecting (0,-303.5) South to (0,-172)!
    const pDeckY = pY - 0.012;
    mb.pushQuad(-26.5, pDeckY, -346.5, -26.5, pDeckY, -303.5, 26.5, pDeckY, -303.5, 26.5, pDeckY, -346.5, 0, 0.90, 0.90, 0.92, 0.92, 0.90, 0.92, 0.96, 0.0, 0.56);
    // Beveled stone plaza perimeter curb skirts down to ground
    mb.pushQuad(-26.5, pDeckY, -303.5, -26.5, -0.04, -303.0, 26.5, -0.04, -303.0, 26.5, pDeckY, -303.5, 1, 0.78, 0.44, 0.44, 0.78, 0.80, 0.82, 0.86, 0.0, 0.36);
    for (let az = -303.5; az < -172.0; az += 11.0) {
      const z0 = az, z1 = Math.min(-172.0, az + 11.0);
      const y0 = mix(pDeckY, 0.18, smoothstep(-303.5, -280.0, z0));
      const y1 = mix(pDeckY, 0.18, smoothstep(-303.5, -280.0, z1));
      mb.pushQuad(-10.2, y0, z0, -10.2, y1, z1, 10.2, y1, z1, 10.2, y0, z0, 0, 0.90, 0.90, 0.90, 0.90, 0.90, 0.92, 0.96, 0.0, 0.56);
      // Raised Istrian sidewalk curbs along Strada Nuova flanks
      for (const sgn of [-1, 1]) {
        const cx = sgn * 8.6;
        mb.pushQuad(cx - 0.85, y0 + 0.022, z0, cx - 0.85, y1 + 0.022, z1, cx + 0.85, y1 + 0.022, z1, cx + 0.85, y0 + 0.022, z0, 1, 0.86, 0.86, 0.86, 0.86, istrian[0], istrian[1], istrian[2], 0.0, 0.38);
      }
    }
    // Alternating gaslit Venetian streetlamps lining Strada Nuova del Nord & Checkpoint Plaza!
    for (let li = 0; li < 6; li++) {
      const lz = -306.0 + li * 24.0;
      const side = (li % 2 === 0) ? -1 : 1;
      const lx = side * 8.2;
      const ly = getWalkableHeight(lx, lz);
      mb.pushStreetLamp(lx, ly, lz, 5.2, side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5, lights, cones, li < 2);
      colliders.push({ x: lx, z: lz, r: 0.45 });
    }

    // 2. Fortified Gatehouse Archway Mass (z = -336.0, open 6.8m wide x 7.4m high vaulted stone passage!)
    const gz = -336.0;
    for (const side of [-1, 1]) {
      const px = side * 8.7; // Spans [-14.0..-3.4] and [+3.4..+14.0]
      // Damp mossy Istrian base plinth + main masonry bastion pier
      mb.pushBeveledBox(px, pY - 0.30, gz, 10.6, 2.2, 9.2, 0, 1, 0.24, 0.62, mossStone[0], mossStone[1], mossStone[2], 0.0, 0.32, true, 0.05);
      mb.pushBeveledBox(px, pY + 1.90, gz, 10.4, 11.2, 8.8, 0, 1, 0.44, 0.84, istrian[0] * 0.90, istrian[1] * 0.90, istrian[2] * 0.92, 0.0, 0.30, true, 0.06);
      obbColliders.push({ cx: px, cz: gz, hx: 5.3, hz: 4.6, yaw: 0.0, y0: pY - 0.5, y1: pY + 14.0 });
    }
    // Vaulted archway stone soffit & molded archivolt rings on North & South facades (6.8m wide x 7.4m high!)
    const archW = 3.4, archSpring = pY + 4.4, archRise = 3.0;
    const archSegs = 10;
    for (const zSign of [-1, 1]) {
      const fz = gz + zSign * 4.42;
      const aPts = [], aRads = [];
      for (let s = 0; s <= archSegs; s++) {
        const ang = Math.PI * (1.0 - s / archSegs);
        aPts.push([Math.cos(ang) * archW, archSpring + Math.sin(ang) * archRise, fz]);
        aRads.push(0.28);
      }
      mb.pushTube(aPts, aRads, 6, 1, 0.66, 0.94, istrian[0] * 1.05, istrian[1] * 1.05, istrian[2] * 1.04, 0.0, false);
    }
    // Downward-facing stone barrel vault soffit ceiling inside the 9.0m deep gateway tunnel!
    for (let s = 0; s < archSegs; s++) {
      const a0 = Math.PI * (1.0 - s / archSegs), a1 = Math.PI * (1.0 - (s + 1) / archSegs);
      const x0 = Math.cos(a0) * archW, y0 = archSpring + Math.sin(a0) * archRise;
      const x1 = Math.cos(a1) * archW, y1 = archSpring + Math.sin(a1) * archRise;
      mb.pushQuad(x0, y0, gz + 4.4, x0, y0, gz - 4.4, x1, y1, gz - 4.4, x1, y1, gz + 4.4, 1, 0.24, 0.24, 0.30, 0.30, 0.58, 0.60, 0.64, 0.0, 0.34);
    }
    // Upper Gatehouse Gallery above Arch (y = 7.4..13.2) + Carved Winged-Lion Tympanum + Glowing Watch Windows + Battlements!
    mb.pushBeveledBox(0.0, pY + 7.42, gz, 28.4, 5.7, 9.0, 0, 16, 0.44, 0.84, brick[0], brick[1], brick[2], 0.0, 0.30, false, 0.06);
    mb.pushBeveledBox(0.0, pY + 12.85, gz, 29.4, 0.48, 9.8, 0, 1, 0.52, 0.90, istrian[0], istrian[1], istrian[2], 0.0, 0.34, false, 0.04);
    // Overhead archway lintel OBB strictly above pedestrian/Killer height (y0 = pY + 7.2)
    obbColliders.push({ cx: 0.0, cz: gz, hx: 3.5, hz: 4.6, yaw: 0.0, y0: pY + 7.2, y1: pY + 14.2 });
    // Carved Venetian Gothic Relief Tympanum & Sculpted Istrian Winged Lion Crest on South & North Faces
    for (const zSign of [-1, 1]) {
      const fz = gz + zSign * 4.66;
      mb.pushBeveledBox(0.0, pY + 8.1, fz, 4.2, 2.2, 0.48, 0, 29, 0.60, 0.94, istrian[0] * 1.04, istrian[1] * 1.04, istrian[2] * 1.02, 0.0, 0.42, true, 0.03);
      if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
        mb.emitBakedProp('lion_relief', 0.0, pY + 8.48, fz + zSign * 0.28, zSign > 0 ? 0.0 : Math.PI, 2.25, 2.25, 1.45, 29, [0.88, 0.85, 0.78], 1.0, 0.0);
      } else {
        mb.pushBeveledBox(0.0, pY + 8.55, fz + zSign * 0.25, 1.55, 1.15, 0.14, 0, 11, 0.72, 0.98, 0.94, 0.76, 0.32, 0.16, 0.8, false, 0.02);
      }
      // Dim interior-mapped arched watch-gallery windows flanking the crest
      for (let wi = 0; wi < 2; wi++) {
        const wx = wi === 0 ? -4.6 : 4.6;
        mb.pushWindowBox(wx, pY + 8.6, gz + zSign * 4.55, 1.18, 2.05, 0.18, 0, 4050 + wi * 9 + (zSign > 0 ? 1 : 2), wi === 0 && zSign > 0, 0.30, 0.94, 0.76, 0.48);
      }
      // Crenellated Venetian swallowtail battlements crowning the gallery
      for (let mx = -12.6; mx <= 12.6; mx += 2.1) {
        if (Math.abs(mx) > 7.2) continue;
        mb._pushSharpBox(mx, pY + 13.34, gz + zSign * 4.55, 1.25, 1.32, 0.56, 0, 16, 0.52, 0.88, brick[0], brick[1], brick[2], 0.0, 0.38, true);
      }
    }
    // Raised Forged-Iron Portcullis Grille (y = 4.65..7.45, cleanly 2.4m above heads!) + Twin Haul Chains
    for (let px = -3.0; px <= 3.01; px += 0.60) {
      mb.pushTube([[px, pY + 4.65, gz], [px, pY + 7.45, gz]], [0.048, 0.045], 5, 4, 0.48, 0.86, 0.14, 0.16, 0.20, 0.0, true);
      // Forged spike tooth at bottom of each portcullis bar
      mb.pushLathe(px, pY + 4.38, gz, [[0.008, 0.0, 0.88], [0.055, 0.27, 0.72]], 4, 4, 0.14, 0.16, 0.20, 0.0, false);
    }
    for (const py of [5.05, 5.95, 6.85]) {
      mb.pushTube([[-3.35, pY + py, gz], [3.35, pY + py, gz]], [0.052, 0.052], 5, 4, 0.52, 0.86, 0.14, 0.16, 0.20, 0.0, true);
    }
    // Twin glowing wrought-iron hanging gateway lanterns under the stone vault
    for (const lzOff of [-2.8, 2.8]) {
      mb.pushTube([[0.0, pY + 7.36, gz + lzOff], [0.0, pY + 6.38, gz + lzOff]], [0.022, 0.022], 5, 4, 0.45, 0.75, 0.14, 0.16, 0.20, 0.0, false);
      mb.pushWarmLanternHead(0.0, pY + 5.72, gz + lzOff, 0.44, 0.18, 2.50, true, true);
    }

    // 3. Twin 23m Fortified Crenellated Venetian Watchtowers flanking the Gatehouse at x = ±10.2, z = -336.0!
    for (const side of [-1, 1]) {
      const tx = side * 10.2;
      mb.pushBeveledBox(tx, pY + 13.0, gz, 7.6, 6.2, 7.6, 0, 16, 0.46, 0.86, brick[0], brick[1], brick[2], 0.0, 0.30, true, 0.06);
      // Machicolation Istrian corbel crown + recessed watch-chamber + battlements + verdigris spirelet
      mb.pushBeveledBox(tx, pY + 19.2, gz, 8.4, 0.78, 8.4, 0, 1, 0.50, 0.92, istrian[0], istrian[1], istrian[2], 0.0, 0.34, false, 0.04);
      mb.pushBeveledBox(tx, pY + 19.98, gz, 7.8, 2.2, 7.8, 0, 16, 0.54, 0.88, brick[0] * 0.96, brick[1] * 0.96, brick[2] * 0.96, 0.0, 0.32, true, 0.05);
      for (const sgn of [-1, 1]) {
        mb.pushWindowBox(tx, pY + 15.2, gz + sgn * 3.84, 0.92, 2.1, 0.14, 0, 4065 + (tx > 0 ? 7 : 0) + (sgn > 0 ? 1 : 2), tx < 0 && sgn > 0, 0.28, 0.94, 0.74, 0.46);
        for (const mOff of [-3.0, -1.0, 1.0, 3.0]) {
          mb._pushSharpBox(tx + mOff, pY + 22.18, gz + sgn * 3.85, 1.08, 1.25, 0.52, 0, 16, 0.56, 0.90, brick[0], brick[1], brick[2], 0.0, 0.38, true);
          mb._pushSharpBox(tx + sgn * 3.85, pY + 22.18, gz + mOff, 0.52, 1.25, 1.08, 0, 16, 0.56, 0.90, brick[0], brick[1], brick[2], 0.0, 0.38, true);
        }
      }
      mb.pushLathe(tx, pY + 22.15, gz, [[3.8, 0.0, 0.72], [0.22, 3.6, 0.98]], 4, 20, 0.60, 0.82, 0.74, 0.0, false, Math.PI * 0.25);
      mb.pushTube([[tx, pY + 25.6, gz], [tx, pY + 28.2, gz]], [0.06, 0.03], 5, 11, 0.80, 1.0, 0.94, 0.76, 0.32, 0.10, true);
      if (perches) perches.push({ x: tx, y: pY + 25.9, z: gz });
    }

    // 4. Flanking Fortified Venetian Curtain Walls along z = -336.0 (clear of Grand Canal & Elysium cliffs!)
    const wallSpans = [[-116.0, -14.2], [14.2, 144.0]];
    for (const [xA, xB] of wallSpans) {
      const span = xB - xA, mx = 0.5 * (xA + xB);
      mb._pushSharpBox(mx, -0.4, gz, span, 2.0, 3.6, 0, 1, 0.28, 0.64, mossStone[0], mossStone[1], mossStone[2], 0.0, 0.32, true);
      mb._pushSharpBox(mx, 1.6, gz, span, 7.58, 3.2, 0, 16, 0.42, 0.82, brick[0], brick[1], brick[2], 0.0, 0.30, true);
      mb._pushSharpBox(mx, 9.185, gz, span + 0.4, 0.435, 3.7, 0, 1, 0.56, 0.90, istrian[0], istrian[1], istrian[2], 0.0, 0.34, false);
      for (let bx = xA + 6.0; bx < xB - 4.0; bx += 14.0) {
        mb._pushSharpBox(bx, 0.0, gz + 1.85, 1.4, 9.16, 0.85, 0, 1, 0.42, 0.84, istrian[0] * 0.88, istrian[1] * 0.88, istrian[2] * 0.90, 0.0, 0.34, true);
      }
      for (let mx2 = xA + 2.0; mx2 < xB - 2.0; mx2 += 3.2) {
        mb._pushSharpBox(mx2, 9.62, gz + 1.50, 1.45, 1.15, 0.55, 0, 16, 0.54, 0.88, brick[0], brick[1], brick[2], 0.0, 0.38, true);
      }
      wallColliders.push({ ax: xA, az: gz, bx: xB, bz: gz, thick: 3.6, y0: -1.0, y1: 11.0 });
      // Corner bastion turrets terminating each wall wing
      const endX = xA < 0 ? xA : xB;
      mb.pushLathe(endX, -0.4, gz, [[3.6, 0.0, 0.34], [3.4, 11.4, 0.84], [3.8, 12.0, 0.90], [3.5, 13.4, 0.88]], 8, 16, brick[0], brick[1], brick[2], 0.0, true);
      mb.pushLathe(endX, 13.0, gz, [[3.6, 0.0, 0.74], [0.2, 3.2, 0.98]], 8, 20, 0.60, 0.82, 0.74, 0.0, false);
      colliders.push({ x: endX, z: gz, r: 3.7 });
    }

    // 5. 4 Sculpted Wrought-Iron Tripod Fire-Basket Braziers (openwork iron cage + charred oak logs + live fireEmitters!), Curfew Barriers & Watch-Porch!
    const brazierCoords = [[-4.3, -330.6], [4.3, -330.6], [-4.3, -341.4], [4.3, -341.4]];
    for (let bi = 0; bi < brazierCoords.length; bi++) {
      const bx = brazierCoords[bi][0], bz = brazierCoords[bi][1];
      // Stepped octagonal Istrian stone plinth base
      mb.pushLathe(bx, pY - 0.02, bz, [
        [0.58, 0.0, 0.38], [0.56, 0.16, 0.68], [0.46, 0.20, 0.74], [0.44, 0.28, 0.80]
      ], 8, 1, istrian[0] * 0.82, istrian[1] * 0.82, istrian[2] * 0.84, 0.0, false, Math.PI / 8);
      // 3 Forged-iron scrolled tripod legs + lower stretcher ring
      const stPts = [];
      for (let s = 0; s <= 12; s++) {
        const a = (s / 12) * TWO_PI;
        stPts.push([bx + Math.cos(a) * 0.34, pY + 0.58, bz + Math.sin(a) * 0.34]);
      }
      mb.pushTube(stPts, stPts.map(() => 0.024), 5, 4, 0.45, 0.78, 0.14, 0.15, 0.18, 0.0, false);
      for (let leg = 0; leg < 3; leg++) {
        const la = (leg / 3) * TWO_PI + 0.35;
        const cl = Math.cos(la), sl = Math.sin(la);
        mb.pushTube([
          [bx + cl * 0.44, pY + 0.26, bz + sl * 0.44],
          [bx + cl * 0.36, pY + 0.58, bz + sl * 0.36],
          [bx + cl * 0.28, pY + 0.92, bz + sl * 0.28],
          [bx + cl * 0.48, pY + 1.18, bz + sl * 0.48],
          [bx + cl * 0.58, pY + 1.48, bz + sl * 0.58]
        ], [0.048, 0.038, 0.036, 0.034, 0.032], 6, 4, 0.42, 0.84, 0.14, 0.15, 0.18, 0.0, true);
      }
      // Shallow forged-iron ash-pan dish + openwork 8-rib fire-basket cage + twin riveted iron hoops
      mb.pushLathe(bx, pY + 0.96, bz, [
        [0.08, 0.0, 0.36], [0.36, 0.08, 0.60], [0.46, 0.22, 0.76], [0.40, 0.24, 0.56], [0.06, 0.12, 0.44]
      ], 14, 4, 0.13, 0.14, 0.17, 0.0, true);
      for (const [hr, hy] of [[0.50, 1.24], [0.58, 1.48]]) {
        const hPts = [];
        for (let s = 0; s <= 16; s++) {
          const a = (s / 16) * TWO_PI;
          hPts.push([bx + Math.cos(a) * hr, pY + hy, bz + Math.sin(a) * hr]);
        }
        mb.pushTube(hPts, hPts.map(() => 0.028), 5, 4, 0.52, 0.86, 0.15, 0.16, 0.19, 0.0, false);
      }
      for (let rb = 0; rb < 8; rb++) {
        const ra = (rb / 8) * TWO_PI;
        const cr = Math.cos(ra), sr = Math.sin(ra);
        mb.pushTube([
          [bx + cr * 0.36, pY + 1.06, bz + sr * 0.36],
          [bx + cr * 0.50, pY + 1.26, bz + sr * 0.50],
          [bx + cr * 0.57, pY + 1.54, bz + sr * 0.57]
        ], [0.018, 0.018, 0.016], 4, 4, 0.48, 0.82, 0.15, 0.16, 0.19, 0.0, true);
      }
      // 4 Crossed charred oak timber logs + deep glowing ember coal bed nested inside the iron basket
      for (let lg = 0; lg < 4; lg++) {
        const la = lg * 0.82 + bi * 0.4;
        const cl = Math.cos(la), sl = Math.sin(la);
        mb.pushTube([
          [bx - cl * 0.36, pY + 1.24 + (lg % 2) * 0.05, bz - sl * 0.36],
          [bx + cl * 0.38, pY + 1.38 + (lg % 2) * 0.06, bz + sl * 0.38]
        ], [0.055, 0.048], 6, 6, 0.24, 0.46, 0.16, 0.10, 0.07, 0.0, true);
      }
      mb.pushLathe(bx, pY + 1.18, bz, [[0.38, 0.0, 0.86], [0.30, 0.12, 0.98], [0.10, 0.20, 1.0]], 12, 15, 1.0, 0.38, 0.09, 3.0, true);
      colliders.push({ x: bx, z: bz, r: 0.62 });
      if (bi < 2) lights.push({ x: bx, y: pY + 1.95, z: bz, r: 1.0, g: 0.58, b: 0.22, radius: 18.0 });
      if (fireEmitters) fireEmitters.push({ x: bx, y: pY + 1.46, z: bz, radius: 0.40, intensity: 1.35 });
    }
    // Twin wooden curfew inspection barriers at z = -326.0 leaving a wide 5.0m clear central lane (x in [-2.5..+2.5])!
    for (const side of [-1, 1]) {
      const bx = side * 3.85, bz = -326.0;
      mb._pushSharpBox(bx, pY + 0.72, bz, 2.55, 0.18, 0.14, side * 0.12, 6, 0.48, 0.84, 0.36, 0.24, 0.16, 0.0, 0.7, false);
      mb._pushSharpBox(bx, pY + 0.36, bz, 2.45, 0.12, 0.10, side * 0.12, 6, 0.44, 0.80, 0.32, 0.21, 0.14, 0.0, 0.7, false);
      for (const legOff of [-0.95, 0.95]) {
        const lx = bx + legOff * Math.cos(side * 0.12), lz = bz + legOff * Math.sin(side * 0.12);
        mb.pushTube([[lx, pY, lz - 0.26], [lx, pY + 0.92, lz], [lx, pY, lz + 0.26]], [0.045, 0.045, 0.045], 4, 6, 0.40, 0.76, 0.28, 0.19, 0.13, 0.0, false);
      }
      obbColliders.push({ cx: bx, cz: bz, hx: 1.30, hz: 0.32, yaw: side * 0.12, y0: pY, y1: pY + 1.1 });
    }
    // Dry overhanging timber watch-porch awning sheltering Gate Captain Lorenzo at (-4.2, 0.28, -321.5)!
    // Solid 0.12m-thick 6-face outward-CCW slate+oak canopy slab (visible from below!) + lantern shifted cleanly beside Lorenzo!
    {
      const czA = -321.5;
      const xBack = -6.16, xFront = -3.52;
      const zN = czA - 1.65, zS = czA + 1.65;
      const yBackB = pY + 3.24, yBackT = pY + 3.36;
      const yFrontB = pY + 2.86, yFrontT = pY + 2.98;
      // 2 rear heavy oak posts at x = -6.02 (0.23m east of guardhouse awning & 1.82m west of Lorenzo -> 0 overlap!)
      for (const pz of [czA - 1.35, czA + 1.35]) {
        mb._pushSharpBox(-6.02, pY - 0.02, pz, 0.28, 0.22, 0.28, 0, 1, 0.36, 0.76, istrian[0] * 0.85, istrian[1] * 0.85, istrian[2] * 0.88, 0.0, 0.42, true);
        mb.pushTube([[-6.02, pY + 0.18, pz], [-6.02, yBackB + 0.04, pz]], [0.09, 0.082], 6, 6, 0.42, 0.78, 0.26, 0.18, 0.13, 0.0, true);
        // Diagonal oak knee-brace connecting solidly into canopy underside
        mb.pushTube([[-6.02, pY + 2.38, pz], [-3.88, pY + 2.92, pz]], [0.062, 0.054], 5, 6, 0.48, 0.82, 0.26, 0.18, 0.13, 0.0, false);
      }
      // Rear oak header & front eaves purlin tying knee-braces together underneath the solid canopy
      mb.pushTube([[-6.02, pY + 3.16, zN + 0.12], [-6.02, pY + 3.16, zS - 0.12]], [0.07, 0.07], 5, 6, 0.46, 0.78, 0.24, 0.16, 0.11, 0.0, true);
      mb.pushTube([[-3.88, pY + 2.88, zN + 0.10], [-3.88, pY + 2.88, zS - 0.10]], [0.058, 0.058], 5, 6, 0.46, 0.78, 0.24, 0.16, 0.11, 0.0, true);
      // 3 exposed carved oak underside rafters visible when looking up during Lorenzo conversation
      for (const rz of [czA - 0.95, czA, czA + 0.95]) {
        mb.pushTube([[-6.04, yBackB - 0.03, rz], [-3.62, yFrontB - 0.02, rz]], [0.046, 0.042], 4, 6, 0.44, 0.74, 0.24, 0.16, 0.11, 0.0, false);
      }
      // Solid 0.12m-thick canopy slab: top slate (L2) + carved dark oak underside & 4 beveled fascia edges (L6)
      mb.pushQuad(xFront, yFrontT, zS, xFront, yFrontT, zN, xBack, yBackT, zN, xBack, yBackT, zS, 2, 0.58, 0.58, 0.86, 0.86, 0.34, 0.40, 0.45, 0.0, 0.45);
      mb.pushQuad(xFront, yFrontB, zN, xFront, yFrontB, zS, xBack, yBackB, zS, xBack, yBackB, zN, 6, 0.44, 0.44, 0.56, 0.56, 0.24, 0.16, 0.11, 0.0, 0.55);
      mb.pushQuad(xFront, yFrontB, zS, xFront, yFrontB, zN, xFront, yFrontT, zN, xFront, yFrontT, zS, 6, 0.50, 0.50, 0.76, 0.76, 0.26, 0.18, 0.12, 0.0, 0.65);
      mb.pushQuad(xBack, yBackB, zN, xBack, yBackB, zS, xBack, yBackT, zS, xBack, yBackT, zN, 6, 0.46, 0.46, 0.72, 0.72, 0.26, 0.18, 0.12, 0.0, 0.65);
      mb.pushQuad(xBack, yBackB, zS, xFront, yFrontB, zS, xFront, yFrontT, zS, xBack, yBackT, zS, 6, 0.48, 0.48, 0.74, 0.74, 0.26, 0.18, 0.12, 0.0, 0.65);
      mb.pushQuad(xFront, yFrontB, zN, xBack, yBackB, zN, xBack, yBackT, zN, xFront, yFrontT, zN, 6, 0.48, 0.48, 0.74, 0.74, 0.26, 0.18, 0.12, 0.0, 0.65);
      // Hanging warm checkpoint watch-lantern shifted cleanly beside Lorenzo at (-4.15, pY+2.38, -320.45) — 1.05m clear of halberd!
      // Round 10.1: Smooth 14-sided brass/iron cage lantern with blown warm 2700K glass (ZERO grey faceted 6-sided octahedron!)
      const lxL = -4.15, lzL = -320.45;
      const yCeilL = yFrontB + ((xFront - lxL) / (xFront - xBack)) * (yBackB - yFrontB);
      mb.pushTube([[lxL, yCeilL + 0.02, lzL], [lxL, pY + 2.74, lzL]], [0.016, 0.016], 6, 4, 0.52, 0.80, 0.14, 0.16, 0.20, 0.0, false);
      mb.pushWarmLanternHead(lxL, pY + 2.18, lzL, 0.32, 0.13, 2.45, true, true);
      lights.push({ x: lxL, y: pY + 2.38, z: lzL, r: 1.0, g: 0.72, b: 0.32, radius: 14.0 });
    }
    // 5B. Atmospheric Outer Northern Approach Causeway (Via Terraferma, z = -346.5..-468) + Misty Cypress Avenue framing the Portcullis Vista!
    {
      for (let az = -346.5; az > -468.0; az -= 13.5) {
        const z0 = az, z1 = Math.max(-468.0, az - 13.5);
        const y0 = mix(pDeckY, 0.06, smoothstep(-346.5, -390.0, z0));
        const y1 = mix(pDeckY, 0.06, smoothstep(-346.5, -390.0, z1));
        mb.pushQuad(-5.1, y1, z1, -5.1, y0, z0, 5.1, y0, z0, 5.1, y1, z1, 0, 0.82, 0.84, 0.84, 0.82, 0.78, 0.82, 0.88, 0.0, 0.52);
        for (const sgn of [-1, 1]) {
          const kx = sgn * 5.35;
          mb.pushQuad(kx - 0.38, y1 + 0.03, z1, kx - 0.38, y0 + 0.03, z0, kx + 0.38, y0 + 0.03, z0, kx + 0.38, y1 + 0.03, z1, 1, 0.74, 0.74, 0.74, 0.74, mossStone[0] * 1.15, mossStone[1] * 1.15, mossStone[2] * 1.18, 0.0, 0.40);
        }
      }
      // 4 receding warm road lanterns leading the eye into the northern storm mist
      const outerLamps = [[-6.2, -366.0], [6.2, -392.0], [-6.2, -418.0], [6.2, -444.0]];
      for (let li = 0; li < outerLamps.length; li++) {
        const lx = outerLamps[li][0], lz = outerLamps[li][1];
        const ly = getTerrainHeight(lx, lz);
        mb.pushStreetLamp(lx, ly, lz, 5.0, lx < 0 ? Math.PI * 0.5 : -Math.PI * 0.5, lights, cones, li < 1);
        colliders.push({ x: lx, z: lz, r: 0.45 });
      }
      // Low sculpted Istrian-stone causeway parapet walls & milestone bollards flanking Via Terraferma!
      for (let bz = -356.0; bz >= -456.0; bz -= 12.5) {
        const by = getTerrainHeight(5.8, bz);
        for (const sgn of [-1, 1]) {
          const px = sgn * 5.65;
          mb.pushBeveledBox(px, by - 0.10, bz, 0.44, 0.74, 0.44, 0, 1, 0.36, 0.78, istrian[0] * 0.86, istrian[1] * 0.86, istrian[2] * 0.88, 0.0, 0.40, true, 0.03);
          mb.pushLathe(px, by + 0.64, bz, [[0.14, 0.0, 0.72], [0.17, 0.12, 0.90], [0.06, 0.24, 0.96]], 8, 1, istrian[0] * 0.92, istrian[1] * 0.92, istrian[2] * 0.94, 0.0, true);
          if (bz > -452.0) {
            mb.pushBeveledBox(px, by - 0.08, bz - 6.25, 0.26, 0.48, 11.9, 0, 1, 0.34, 0.74, mossStone[0] * 1.15, mossStone[1] * 1.15, mossStone[2] * 1.16, 0.0, 0.38, true, 0.025);
          }
        }
      }
      // 24 lush multi-tiered nocturnal Mediterranean cypress silhouettes flanking Via Terraferma (z = -356..-530, |x| >= 10.2m!)
      const cypressSpots = [
        [-10.8, -358, 13.2], [11.2, -360, 14.0], [-14.5, -370, 15.4], [14.8, -374, 12.6],
        [-10.4, -382, 13.8], [10.6, -386, 14.8], [-17.8, -394, 16.2], [18.2, -398, 15.0],
        [-11.2, -408, 14.4], [11.0, -412, 13.6], [-21.5, -420, 16.8], [20.4, -424, 15.8],
        [-10.8, -434, 14.6], [11.6, -438, 15.2], [-18.4, -450, 16.0], [17.6, -454, 14.4],
        [-12.6, -472, 15.6], [13.2, -478, 16.4], [-22.0, -498, 17.5], [21.5, -506, 17.0],
        [-28.0, -460, 14.8], [27.5, -466, 15.5], [-16.0, -526, 16.2], [16.5, -528, 16.8]
      ];
      for (let ci = 0; ci < cypressSpots.length; ci++) {
        const cx = cypressSpots[ci][0], cz = cypressSpots[ci][1], hC = cypressSpots[ci][2];
        const cy = getTerrainHeight(cx, cz) - 0.15;
        const rCrown = 1.40 + (ci % 4) * 0.24;
        mb.pushCypressTree(cx, cy, cz, hC, rCrown, 7700 + ci * 31);
        colliders.push({ x: cx, z: cz, r: 0.65 });
      }
    }
    // Hooded Oak Curfew Proclamation Notice Board at (+5.6, 0.28, -321.0)
    {
      const nx = 5.6, nz = -321.0;
      for (const lzOff of [-0.82, 0.82]) {
        mb.pushTube([[nx, pY, nz + lzOff], [nx, pY + 2.35, nz + lzOff]], [0.07, 0.06], 5, 6, 0.40, 0.78, 0.26, 0.18, 0.13, 0.0, true);
      }
      mb._pushSharpBox(nx, pY + 1.02, nz, 0.14, 1.16, 1.72, 0, 6, 0.44, 0.80, 0.24, 0.16, 0.11, 0.0, 0.7, true);
      mb._pushSharpBox(nx - 0.08, pY + 1.24, nz - 0.32, 0.02, 0.68, 0.52, 0, 15, 0.86, 0.98, 0.92, 0.86, 0.72, 0.18, 0.9, false);
      mb._pushSharpBox(nx - 0.08, pY + 1.28, nz + 0.34, 0.02, 0.58, 0.46, 0, 15, 0.86, 0.98, 0.88, 0.82, 0.68, 0.18, 0.9, false);
      mb._pushSharpBox(nx, pY + 2.28, nz, 0.52, 0.14, 2.02, 0, 2, 0.58, 0.88, 0.34, 0.40, 0.44, 0.0, 0.45, false);
      colliders.push({ x: nx, z: nz, r: 0.92 });
    }

    // ========================================================================
    // B. EASTERN ARSENALE VECCHIO SHIPYARD & TWIN BRICK ARSENALE TOWERS
    //    (x = +165..+285, z = -30..+85) + CAMPO DELL'ARSENALE
    // ========================================================================
    {
      const aY = 0.16;
      // Dressed-stone Campo dell'Arsenale square (x in [186..232], z in [6..34])
      mb.pushQuad(186.0, aY, 6.0, 186.0, aY, 34.0, 232.0, aY, 34.0, 232.0, aY, 6.0, 0, 0.90, 0.90, 0.90, 0.90, 0.90, 0.92, 0.96, 0.0, 0.56);
      // Twin Iconic Red-Brick Arsenale Gate Towers (Torri dell'Arsenale) at x = 180.0, z = 12.0 & 28.0!
      for (const tz of [12.0, 28.0]) {
        mb.pushBeveledBox(180.0, -0.35, tz, 6.2, 2.0, 6.2, 0, 1, 0.28, 0.68, mossStone[0], mossStone[1], mossStone[2], 0.0, 0.32, true, 0.05);
        mb.pushBeveledBox(180.0, 1.65, tz, 5.8, 15.6, 5.8, 0, 16, 0.44, 0.86, brick[0], brick[1], brick[2], 0.0, 0.30, true, 0.06);
        mb.pushBeveledBox(180.0, 17.25, tz, 6.4, 0.55, 6.4, 0, 1, 0.56, 0.92, istrian[0], istrian[1], istrian[2], 0.0, 0.36, false, 0.04);
        for (const sgn of [-1, 1]) {
          for (const mo of [-2.2, 0.0, 2.2]) {
            mb._pushSharpBox(180.0 + mo, 17.80, tz + sgn * 2.85, 0.96, 1.12, 0.48, 0, 16, 0.54, 0.88, brick[0], brick[1], brick[2], 0.0, 0.38, true);
            mb._pushSharpBox(180.0 + sgn * 2.85, 17.80, tz + mo, 0.48, 1.12, 0.96, 0, 16, 0.54, 0.88, brick[0], brick[1], brick[2], 0.0, 0.38, true);
          }
          mb.pushWindowBox(180.0 + sgn * 2.94, 11.2, tz, 0.14, 1.95, 0.98, 0, 4080 + (tz > 20 ? 5 : 0) + (sgn > 0 ? 1 : 2), tz < 20 && sgn < 0, 0.26, 0.92, 0.74, 0.46);
        }
        mb.pushLathe(180.0, 17.80, tz, [[2.6, 0, 0.72], [0.16, 2.8, 0.98]], 4, 20, 0.60, 0.82, 0.74, 0.0, false, Math.PI * 0.25);
        obbColliders.push({ cx: 180.0, cz: tz, hx: 3.15, hz: 3.15, yaw: 0.0, y0: -0.5, y1: 18.5 });
      }
      // Sculpted Istrian Triumphal Arch (Porta Magna) spanning 10m open between Twin Arsenale Towers (y = 6.2..9.6)!
      mb.pushBeveledBox(180.0, 6.8, 20.0, 2.6, 2.8, 10.6, 0, 29, 0.54, 0.92, istrian[0], istrian[1], istrian[2], 0.0, 0.34, false, 0.05);
      mb.pushBeveledBox(180.0, 9.6, 20.0, 3.0, 0.42, 11.2, 0, 29, 0.62, 0.96, istrian[0] * 1.04, istrian[1] * 1.04, istrian[2] * 1.02, 0.0, 0.36, false, 0.03);
      obbColliders.push({ cx: 180.0, cz: 20.0, hx: 1.5, hz: 5.2, yaw: 0.0, y0: 6.7, y1: 10.2 });
      // Carved Stone Campo dell'Arsenale Well (Vera da Pozzo) at (210, 20) + 2 Streetlamps + Dockside Cargo + Shipyard Crane!
      if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
        for (const xSign of [-1, 1]) {
          mb.emitBakedProp('lion_relief', 180.0 + xSign * 1.38, 7.35, 20.0, xSign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, 2.0, 2.0, 1.3, 29, [0.84, 0.83, 0.78], 1.0, 0.0);
        }
        for (const uz of [9.5, 30.5]) {
          mb.emitBakedProp('planter_urn', 188.0 - 0.06, aY + 0.008, uz, 0.2, 1.22, 1.14, 1.22, 16, [0.80, 0.56, 0.43], 1.0, 0.0);
          mb.emitBakedProp('shrub_clump', 188.0, aY + 0.57, uz, uz * 0.1, 0.66, 0.84, 0.66, 17, [0.27, 0.42, 0.28], 1.0, 0.0);
          colliders.push({ x: 188.0, z: uz, r: 0.55 });
        }
        mb.emitBakedProp('drain_grate', 198.0, aY + 0.008, 12.0, 0.0, 0.54, 0.22, 0.72, 26, [0.18, 0.20, 0.23], 1.0, 0.0);
        mb.emitBakedProp('drain_grate', 222.0, aY + 0.008, 28.0, 0.0, 0.54, 0.22, 0.72, 26, [0.18, 0.20, 0.23], 1.0, 0.0);
        mb.pushLathe(210.0, aY, 20.0, [[1.48, 0, 0.36], [1.44, 0.18, 0.72], [1.30, 0.20, 0.82], [0.10, 0.20, 0.76]], 8, 29, istrian[0], istrian[1], istrian[2], 0.0, false, Math.PI / 8);
        mb.emitBakedProp('stone_well', 210.0, aY + 0.218, 20.0, 0.4, 1.56, 1.50, 1.56, 27, [0.76, 0.74, 0.70], 1.0, 0.0);
      } else {
        mb.pushLathe(210.0, aY, 20.0, [[1.48, 0, 0.32], [1.42, 0.20, 0.56], [1.05, 0.24, 0.50], [1.00, 1.02, 0.78], [1.24, 1.16, 0.86], [1.16, 1.26, 0.80]], 12, 1, istrian[0], istrian[1], istrian[2], 0.0, true);
        mb.pushTube([[208.95, aY + 1.20, 20.0], [208.95, aY + 2.65, 20.0], [210.0, aY + 3.20, 20.0], [211.05, aY + 2.65, 20.0], [211.05, aY + 1.20, 20.0]], [0.042, 0.038, 0.038, 0.038, 0.042], 5, 4, 0.45, 0.78, 0.15, 0.17, 0.21, 0.0, false);
      }
      colliders.push({ x: 210.0, z: 20.0, r: 1.54 });
      mb.pushBarrel(190.5, aY, 10.5, 0.92, null);
      mb.pushBarrel(191.6, aY, 11.2, 0.88, 0.42);
      mb.pushCrate(242.0, aY, 26.5, 1.12, 0.84, 0.92, 0.22);
      mb.pushBarrel(243.4, aY, 26.2, 0.94, null);
      for (const [lx, lz] of [[194.0, 14.0], [224.0, 26.0]]) {
        mb.pushStreetLamp(lx, aY, lz, 5.2, 0.0, lights, cones, false);
        colliders.push({ x: lx, z: lz, r: 0.45 });
      }
      // Heavy Arsenale Timber Shipyard Crane Gantry at (256, 20)
      mb.pushBeveledBox(256.0, -0.2, 20.0, 3.2, 1.4, 3.2, 0, 1, 0.38, 0.82, istrian[0] * 0.88, istrian[1] * 0.88, istrian[2] * 0.90, 0.0, 0.34, true, 0.05);
      mb.pushTube([[256.0, 1.2, 20.0], [256.0, 12.6, 20.0]], [0.36, 0.24], 8, 6, 0.42, 0.78, 0.26, 0.18, 0.13, 0.0, true);
      mb.pushTube([[256.0, 9.8, 20.0], [266.5, 13.8, 20.0]], [0.22, 0.12], 6, 6, 0.50, 0.84, 0.28, 0.19, 0.13, 0.0, true);
      mb.pushTube([[256.0, 6.2, 20.0], [262.0, 12.0, 20.0]], [0.16, 0.14], 6, 6, 0.48, 0.80, 0.26, 0.18, 0.13, 0.0, false);
      colliders.push({ x: 256.0, z: 20.0, r: 1.9 });
    }

    // ========================================================================
    // C. WESTERN SANTA CHIARA OUTER CANAL SESTIERE CAMPO (-302, -32)
    // ========================================================================
    {
      const scY = 0.16;
      mb.pushQuad(-322.0, scY, -44.0, -322.0, scY, -20.0, -282.0, scY, -20.0, -282.0, scY, -44.0, 0, 0.90, 0.90, 0.90, 0.90, 0.90, 0.92, 0.96, 0.0, 0.56);
      if (NS.PROP_ASSETS && NS.PROP_ASSETS.ready) {
        mb.pushLathe(-302.0, scY, -32.0, [[1.38, 0, 0.36], [1.34, 0.16, 0.72], [1.20, 0.18, 0.82], [0.10, 0.18, 0.76]], 8, 29, istrian[0], istrian[1], istrian[2], 0.0, false, Math.PI / 8);
        mb.emitBakedProp('stone_well', -302.0, scY + 0.198, -32.0, -0.25, 1.44, 1.40, 1.44, 27, [0.76, 0.74, 0.70], 1.0, 0.0);
        for (const uz of [-24.0, -40.0]) {
          mb.emitBakedProp('planter_urn', -316.0 - 0.06, scY + 0.008, uz, 0.4, 1.22, 1.14, 1.22, 16, [0.80, 0.56, 0.43], 1.0, 0.0);
          mb.emitBakedProp('shrub_clump', -316.0, scY + 0.57, uz, uz * 0.1, 0.66, 0.84, 0.66, 17, [0.27, 0.42, 0.28], 1.0, 0.0);
          colliders.push({ x: -316.0, z: uz, r: 0.55 });
        }
        mb.emitBakedProp('drain_grate', -296.0, scY + 0.008, -26.0, 0.0, 0.54, 0.22, 0.72, 26, [0.18, 0.20, 0.23], 1.0, 0.0);
      } else {
        mb.pushLathe(-302.0, scY, -32.0, [[1.38, 0, 0.30], [1.32, 0.18, 0.56], [0.98, 0.22, 0.50], [0.94, 0.98, 0.78], [1.16, 1.10, 0.86], [1.10, 1.20, 0.80]], 10, 1, istrian[0], istrian[1], istrian[2], 0.0, true);
        mb.pushTube([[-302.98, scY + 1.14, -32.0], [-302.98, scY + 2.50, -32.0], [-302.0, scY + 3.00, -32.0], [-301.02, scY + 2.50, -32.0], [-301.02, scY + 1.14, -32.0]], [0.04, 0.036, 0.036, 0.036, 0.04], 5, 4, 0.45, 0.76, 0.15, 0.17, 0.21, 0.0, false);
      }
      mb.pushBarrel(-288.0, scY, -23.5, 0.90, null);
      mb.pushCrate(-289.2, scY, -23.8, 0.92, 0.68, 0.78, -0.25);
      colliders.push({ x: -302.0, z: -32.0, r: 1.44 });
      for (const [lx, lz] of [[-290.0, -26.0], [-314.0, -38.0]]) {
        mb.pushStreetLamp(lx, scY, lz, 5.2, 0.0, lights, cones, false);
        colliders.push({ x: lx, z: lz, r: 0.45 });
      }
    }
  }

  function buildDistant360Skyline(mb, colliders, wallColliders) {
    // A. PHYSICAL PERIMETER BARRIERS EXPANDED TO ±840m (1,680m x 1,680m WORLD!)
    // 1) North Mist Gorge & Collapsed Stone Viaduct Bridge (shifted safely west to x in [-104..-34], clear of North City Gate vista!)
    {
      for (const side of [-1, 1]) {
        const xA = side < 0 ? -104.0 : -56.0, xB = side < 0 ? -80.0 : -34.0;
        const mx = 0.5 * (xA + xB), span = Math.abs(xB - xA);
        mb.pushBeveledBox(mx, -4.0, -794.0, span, 11.5, 4.2, 0, 1, 0.34, 0.86, 0.62, 0.66, 0.72, 0.0, 0.30, true, 0.08);
        if (wallColliders) wallColliders.push({ ax: xA, az: -792.0, bx: xB, bz: -792.0, thick: 4.0, y0: -4.0, y1: 12.0 });
      }
      const gorgeY = getTerrainHeight(-68.0, -782.0);
      mb.pushBeveledBox(-69.0, gorgeY - 0.3, -782.0, 70.0, 1.35, 0.85, 0, 1, 0.40, 0.88, 0.70, 0.72, 0.76, 0.0, 0.34, true, 0.04);
      mb.pushTube([[-104.0, gorgeY + 1.15, -782.0], [-34.0, gorgeY + 1.15, -782.0]], [0.05, 0.05], 5, 4, 0.70, 0.90, 0.16, 0.18, 0.22, 0.0, false);
      if (wallColliders) {
        wallColliders.push({ ax: -104.0, az: -782.0, bx: -34.0, bz: -782.0, thick: 1.2, y0: -6.0, y1: 14.0 });
        wallColliders.push({ ax: -104.0, az: -786.0, bx: -104.0, bz: -782.0, thick: 1.2, y0: -6.0, y1: 14.0 });
        wallColliders.push({ ax: -34.0, az: -786.0, bx: -34.0, bz: -782.0, thick: 1.2, y0: -6.0, y1: 14.0 });
      }
      pushCraggyCliffMassif(mb, -104.0, -4.0, -816.0, 48.0, 20.0, 15.0, 0.0, 7101, { maxX: -82.0, maxZ: -798.0 });
      pushCraggyCliffMassif(mb,  -36.0, -4.0, -816.0, 40.0, 20.0, 14.0, 0.0, 7102, { minX: -56.0, maxX: -22.0, maxZ: -798.0 });
    }

    // 2) Wrought-Iron Estate Perimeter Walls & Locked Stone Tollhouse Gates (expanded to z = -786 & x = +792!)
    const emitEstateWallAndGate = (xA, zA, xB, zB, gateT = 0.5) => {
      const dx = xB - xA, dz = zB - zA, len = Math.hypot(dx, dz) || 1.0;
      const yaw = Math.atan2(-dx, dz);
      const tx = dx / len, tz = dz / len;
      const gatePos = len * gateT;
      for (let s = 0; s < len - 2.0; s += 8.0) {
        if (Math.abs(s + 4.0 - gatePos) < 5.5) continue;
        const p0x = xA + tx * s, p0z = zA + tz * s;
        const p1x = xA + tx * Math.min(len, s + 8.0), p1z = zA + tz * Math.min(len, s + 8.0);
        const mx = 0.5 * (p0x + p1x), mz = 0.5 * (p0z + p1z);
        const my = getTerrainHeight(mx, mz);
        mb.pushBeveledBox(mx, my - 0.5, mz, 0.72, 1.35, 8.05, yaw, 1, 0.40, 0.86, 0.80, 0.82, 0.86, 0.0, 0.34, true, 0.04);
        mb.pushBeveledBox(p0x, my - 0.5, p0z, 0.95, 3.2, 0.95, yaw, 1, 0.44, 0.90, 0.86, 0.88, 0.92, 0.0, 0.34, true, 0.04);
        mb.pushTube([[p0x, my + 2.4, p0z], [p1x, my + 2.4, p1z]], [0.045, 0.045], 5, 4, 0.72, 0.90, 0.16, 0.18, 0.22, 0.0, false);
        for (let k = 1; k < 6; k++) {
          const kx = mix(p0x, p1x, k / 6), kz = mix(p0z, p1z, k / 6);
          mb.pushTube([[kx, my + 0.85, kz], [kx, my + 2.65, kz]], [0.028, 0.014], 4, 4, 0.62, 0.92, 0.16, 0.18, 0.22, 0.0, true);
        }
        if (wallColliders) wallColliders.push({ ax: p0x, az: p0z, bx: p1x, bz: p1z, thick: 0.9, y0: my - 1.0, y1: my + 3.5 });
      }
      const gx = xA + tx * gatePos, gz = zA + tz * gatePos, gy = getTerrainHeight(gx, gz);
      const nx = -tz, nz = tx;
      mb.pushBeveledBox(gx + nx * 3.8, gy - 0.4, gz + nz * 3.8, 4.4, 4.2, 4.8, yaw, 19, 0.46, 0.90, 0.80, 0.76, 0.72, 0.0, 0.36, true, 0.05);
      mb.pushLathe(gx + nx * 3.8, gy + 3.8, gz + nz * 3.8, [[3.4, 0, 0.76], [0.2, 2.2, 0.96]], 4, 2, 0.64, 0.78, 0.74, 0.0, false, yaw + Math.PI * 0.25);
      mb.pushBeveledBox(gx, gy + 0.1, gz, 0.35, 3.2, 9.6, yaw, 4, 0.55, 0.90, 0.16, 0.18, 0.22, 0.0, 0.5, true, 0.02);
      if (wallColliders) wallColliders.push({ ax: gx - tx * 5.2, az: gz - tz * 5.2, bx: gx + tx * 5.2, bz: gz + tz * 5.2, thick: 1.0, y0: gy - 1.0, y1: gy + 4.0 });
    };
    const nGateZ = -786.0;
    const nCanC = canalCenterX(nGateZ), nCanHW = canalHalfWidth(nGateZ) + 3.0;
    const nCanL = nCanC - nCanHW, nCanR = nCanC + nCanHW;
    emitEstateWallAndGate(-804.0, nGateZ, nCanL, nGateZ, 0.52);
    // North Grand Canal Stone Watergate Lock & Iron Portcullis Boom dynamically aligned over Grand Canal at z = -786!
    for (const px of [nCanL + 0.5, nCanR - 0.5]) {
      mb.pushBeveledBox(px, -0.4, nGateZ, 2.6, 5.2, 3.4, 0, 1, 0.40, 0.90, 0.76, 0.80, 0.84, 0.0, 0.34, true, 0.06);
    }
    mb.pushBeveledBox(nCanC, 2.8, nGateZ, (nCanR - nCanL), 1.4, 1.2, 0, 1, 0.45, 0.90, 0.76, 0.80, 0.84, 0.0, 0.34, true, 0.04);
    for (let bx = nCanL + 2.5; bx <= nCanR - 2.5; bx += 2.2) {
      mb.pushTube([[bx, WATER_Y - 0.6, nGateZ], [bx, 2.6, nGateZ]], [0.06, 0.06], 5, 4, 0.70, 0.92, 0.16, 0.18, 0.22, 0.0, true);
    }
    if (wallColliders) wallColliders.push({ ax: nCanL, az: nGateZ, bx: nCanR, bz: nGateZ, thick: 1.4, y0: -1.5, y1: 4.5 });
    emitEstateWallAndGate(nCanR, nGateZ, -104.0, nGateZ, 0.50);
    emitEstateWallAndGate(-34.0, nGateZ, 785.0, nGateZ, 0.45);
    emitEstateWallAndGate(792.0, -780.0, 792.0, 326.0, 0.52);

    // 3) Broad Multi-Ridged Wet Limestone Escarpment Massifs (Layer 16) framing expanded ±814m N/E/W perimeter + Coastal Surf Shelves
    {
      let mIdx = 0;
      for (let rx = -800.0; rx <= 800.0; rx += 36.0) {
        const rz = -814.0;
        if ((rx >= nCanL - 6.0 && rx <= nCanR + 6.0) || (rx >= -108.0 && rx <= 32.0)) continue;
        const hRock = 12.5 + (mIdx % 4) * 2.0;
        const spanX = clamp(hRock * (3.6 + (mIdx % 3) * 0.45), 54.0, 82.0);
        const spanZ = 22.0 + (mIdx % 3) * 4.5;
        const bounds = { maxZ: -794.0 };
        if (rx < nCanL - 6.0 && rx > nCanL - 60.0) bounds.maxX = nCanL - 6.0;
        if (rx > nCanR + 6.0 && rx < -108.0) { bounds.minX = nCanR + 6.0; bounds.maxX = -108.0; }
        if (rx > 32.0 && rx < 84.0) bounds.minX = 32.0;
        const ry = Math.max(0.0, getTerrainHeight(clamp(rx, -820, 820), clamp(rz, -820, 820)) - 2.0);
        pushCraggyCliffMassif(mb, rx, ry, rz, spanX, spanZ, hRock, 0.0, 8200 + mIdx * 17, bounds);
        if (colliders) colliders.push({ x: rx, z: rz, r: 10.5 });
        mIdx++;
      }
      for (let rz = -768.0; rz <= 320.0; rz += 36.0) {
        for (const side of [1, -1]) {
          if (side < 0 && rz < -748.0) continue;
          const rx = side * 816.0;
          const hRock = 14.0 + (mIdx % 4) * 2.4;
          const spanX = clamp(hRock * (3.5 + (mIdx % 3) * 0.45), 58.0, 86.0);
          const spanZ = 22.0 + (mIdx % 3) * 4.5;
          const bounds = side > 0 ? { minX: 796.0, maxZ: 336.0 } : { maxX: -796.0, minZ: -780.0, maxZ: 336.0 };
          const ry = Math.max(0.0, getTerrainHeight(clamp(rx, -820, 820), clamp(rz, -820, 820)) - 2.0);
          pushCraggyCliffMassif(mb, rx, ry, rz, spanX, spanZ, hRock, Math.PI * 0.5, 8600 + mIdx * 19, bounds);
          if (colliders) colliders.push({ x: rx, z: rz, r: 10.5 });
          mIdx++;
        }
      }
      // East Coastline broad low craggy rock shelves (z = 342, extended cleanly to x = 802!)
      for (let ex = 166.0; ex <= 802.0; ex += 28.0) {
        const seY = getTerrainHeight(ex, 342.0);
        const hShelf = 5.0 + (mIdx % 3) * 1.4;
        const spanX = clamp(hShelf * 4.4, 24.0, 36.0);
        const spanZ = 15.0 + (mIdx % 2) * 3.0;
        pushCraggyCliffMassif(mb, ex, seY - 1.5, 342.0, spanX, spanZ, hShelf, 0.0, 9100 + mIdx * 23, { minX: 160.0, minZ: 334.0 });
        if (colliders) colliders.push({ x: ex, z: 342.0, r: 8.5 });
        mIdx++;
      }
      // S/SW Lagoon offshore coastal surf rock shelves
      for (let i = 0; i < 20; i++) {
        const a = mix(0.84, Math.PI - 0.84, i / 19);
        const r = 810.0 + (i % 3) * 24.0;
        const rx = Math.cos(a) * r, rz = Math.sin(a) * r;
        const shoreZ = seaEdgeZ(rx);
        if (Math.abs(rx) <= 810.0 && rz <= shoreZ + 14.0) continue;
        const rH = 4.5 + (i % 3) * 1.6;
        const spanX = clamp(rH * 4.2, 24.0, 36.0);
        const spanZ = 14.0 + (i % 2) * 4.0;
        const minSurfZ = Math.max(342.0, shoreZ + 10.0);
        pushCraggyCliffMassif(mb, rx, WATER_Y - 1.5, rz, spanX, spanZ, rH, a + Math.PI * 0.5, 9500 + i * 29, { minZ: minSurfZ });
      }
    }

    // B. ROUND 13 SCULPTED 360° VENETIAN LAGOON ARCHIPELAGO HORIZON (ZERO smooth bare cone/pyramid hills!)
    // Replaces crude triangular mountain walls with:
    //  1) Hero Northern Lagoon Sanctuary (Isola di San Michele / San Giorgio Maggiore) framing the North City Gate vista!
    //  2) 24 Multi-Tiered Lagoon Islands (Salute twin domes, Murano campanili, Giudecca cloisters, seawalls & cypress groves)!
    //  3) Ultra-subtle distant misty Pre-Alpine horizon band (160 jagged segments, low h=14..42m, strictly distant & atmospheric!)
    {
      // 1) HERO NORTHERN LAGOON MONASTERY ISLAND (z = -905, x = 0 — directly framed through the North City Gate archway!)
      const ix = 0.0, iz = -905.0, iy = 2.0;
      // Wide terraced Istrian-stone island seawall & red-brick Venetian monastery enclosure
      mb.pushBeveledBox(ix, iy - 5.0, iz, 138.0, 8.6, 48.0, 0.0, 29, 0.34, 0.78, 0.52, 0.53, 0.56, 0.0, 0.18, true, 0.22);
      mb.pushBeveledBox(ix, iy + 3.6, iz + 18.0, 130.0, 6.2, 4.0, 0.0, 16, 0.42, 0.80, 0.56, 0.34, 0.28, 0.0, 0.22, true, 0.10);
      // Central Palladian Abbey Basilica Nave + White Istrian Temple Pediment + Ribbed Verdigris Baroque Dome & Cupola Lantern!
      mb.pushBeveledBox(ix - 6.0, iy + 3.6, iz - 2.0, 38.0, 16.5, 24.0, 0.0, 16, 0.44, 0.82, 0.58, 0.36, 0.30, 0.0, 0.20, true, 0.14);
      mb.pushBeveledBox(ix - 6.0, iy + 3.6, iz + 11.2, 22.0, 15.8, 3.6, 0.0, 29, 0.54, 0.90, 0.78, 0.76, 0.72, 0.0, 0.22, true, 0.10);
      // Triangular Palladian limestone pediment
      mb.pushTri(ix - 17.5, iy + 19.4, iz + 13.1, ix + 5.5, iy + 19.4, iz + 13.1, ix - 6.0, iy + 25.2, iz + 13.1,
        0, 0, 4, 0, 2, 1.5, 29, 0.76, 0.76, 0.94, 0.80, 0.78, 0.74, 0.0);
      // Octagonal drum + ribbed verdigris dome + cupola spire (h ~ 47m)
      mb.pushLathe(ix - 6.0, iy + 19.8, iz - 2.0, [
        [13.5, 0.0, 0.62], [12.8, 7.0, 0.82], [13.6, 7.8, 0.88],
        [11.4, 8.6, 0.86], [10.8, 14.5, 0.92], [8.2, 19.5, 0.96], [3.6, 23.0, 0.98], [2.2, 27.5, 1.0], [0.2, 31.8, 1.0]
      ], 14, 20, 0.46, 0.64, 0.58, 0.0, true);
      // Slender Red-Brick Venetian Campanile Bell-Tower (offset right at x = +34, h ~ 62m!)
      const tX = ix + 34.0, tZ = iz + 4.0;
      mb.pushBeveledBox(tX, iy + 3.6, tZ, 9.6, 39.0, 9.6, 0.0, 16, 0.44, 0.86, 0.60, 0.34, 0.26, 0.0, 0.20, true, 0.14);
      mb.pushBeveledBox(tX, iy + 42.6, tZ, 10.6, 1.4, 10.6, 0.0, 1, 0.60, 0.92, 0.78, 0.76, 0.72, 0.0, 0.24, false, 0.08);
      mb.pushBeveledBox(tX, iy + 44.0, tZ, 8.8, 6.4, 8.8, 0.0, 1, 0.66, 0.94, 0.78, 0.76, 0.72, 0.0, 0.24, false, 0.08);
      mb.pushLathe(tX, iy + 50.4, tZ, [[6.8, 0.0, 0.78], [0.25, 13.5, 1.0]], 4, 20, 0.48, 0.68, 0.60, 0.0, false, Math.PI * 0.25);
      // Warm distant belfry glow & monastery windows
      mb.pushWindowBox(tX, iy + 45.2, tZ + 4.5, 3.6, 4.2, 0.4, 0.0, 4092, true, 0.34, 0.96, 0.76, 0.44);
      // Flanking terracotta & teal-blue monastery cloister wings (West & East)
      for (const [wxOff, ww, wh] of [[-46.0, 38.0, 11.5], [16.0, 22.0, 10.2], [54.0, 26.0, 11.0]]) {
        const useTealWing = (wxOff > 20.0);
        mb.pushBeveledBox(ix + wxOff, iy + 3.6, iz - 4.0, ww, wh, 16.0, 0.0, useTealWing ? 30 : 19, 0.46, 0.82, useTealWing ? 0.74 : 0.60, useTealWing ? 0.82 : 0.48, useTealWing ? 0.85 : 0.40, 0.0, 0.22, true, 0.12);
        mb.pushLathe(ix + wxOff, iy + 3.6 + wh, iz - 4.0, [[ww * 0.68, 0.0, 0.70], [1.2, 5.2, 0.92]], 4, 2, 0.64, 0.44, 0.34, 0.0, false, Math.PI * 0.25);
      }
      // 20 Sculpted Mediterranean Cypresses lining the Northern Island Sanctuary shoreline!
      const sanCypress = [
        -64, -56, -48, -36, -28, -22, 10, 18, 26, 42, 50, 58, 66,
        -52, -32, -16, 22, 46, 62, -40
      ];
      for (let sci = 0; sci < sanCypress.length; sci++) {
        const cxS = ix + sanCypress[sci];
        const czS = iz + (sci < 13 ? 14.5 : -14.0) + (sci % 3 - 1) * 3.5;
        mb.pushCypressTree(cxS, iy + 3.4, czS, 18.0 + (sci % 5) * 3.8, 2.3 + (sci % 3) * 0.45, 9100 + sci * 23, false);
      }

      // 2) Ultra-Low Atmospheric Distant Horizon Rim (160 fine irregular segments, h=14..42m, strictly NE/NW background haze — ZERO huge cones!)
      const hSegs = 160;
      const rInH = 2150.0, rPeakH = 3150.0;
      for (let i = 0; i < hSegs; i++) {
        const a0 = (i / hSegs) * TWO_PI, a1 = ((i + 1) / hSegs) * TWO_PI;
        const evalLowBand = (a) => {
          // Open Adriatic lagoon to South (sin > 0.10) AND gentle mist dip right behind San Michele North Gate axis (-PI/2)
          const southSea = smoothstep(-0.08, 0.42, Math.sin(a));
          const northAxisDip = 1.0 - 0.55 * Math.exp(-Math.pow(Math.atan2(Math.sin(a + Math.PI * 0.5), Math.cos(a + Math.PI * 0.5)) / 0.22, 2.0));
          const raw = 0.52 + 0.22 * Math.sin(a * 9.0 + 0.6) + 0.16 * Math.cos(a * 17.0 - 1.1) + 0.11 * Math.sin(a * 31.0 + 2.3) + 0.07 * Math.cos(a * 53.0);
          return (14.0 + 30.0 * clamp(raw, 0.15, 1.05)) * (1.0 - southSea * 0.88) * northAxisDip;
        };
        const h0 = evalLowBand(a0), h1 = evalLowBand(a1);
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        mb.pushQuad(c0 * rInH, -6.0, s0 * rInH, c1 * rInH, -6.0, s1 * rInH, c1 * rPeakH, h1, s1 * rPeakH, c0 * rPeakH, h0, s0 * rPeakH,
          16, 0.34, 0.34, 0.72, 0.72, 0.18, 0.20, 0.28, 0.0, 0.02);
      }
    }

    // 3) 24 Multi-Tiered Distant Venetian Lagoon Islands (Salute Twin Domes, San Giorgio, Murano & Giudecca Seawalls + Cypress Groves, r = 910..1,560m)
    const rand = mulberry32(3609);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TWO_PI + 0.16;
      // Keep the Hero San Michele axis (-PI/2 ± 0.14 rad) clear for clean framing!
      const dNorthAxis = Math.abs(Math.atan2(Math.sin(a + Math.PI * 0.5), Math.cos(a + Math.PI * 0.5)));
      if (dNorthAxis < 0.15) continue;
      const dist = 920.0 + (i % 4) * 165.0;
      const dx = Math.cos(a) * dist, dz = Math.sin(a) * dist;
      const yBase = WATER_Y - 0.4;
      const tx = -Math.sin(a), tz = Math.cos(a);
      const kind = i % 3;
      // Terraced Istrian-stone lagoon seawall & earthen island platform
      mb.pushBeveledBox(dx, yBase - 1.5, dz, 78.0, 4.4, 34.0, a + Math.PI * 0.5, 1, 0.34, 0.76, 0.44, 0.46, 0.50, 0.0, 0.16, true, 0.20);
      if (kind === 0) {
        // Santa Maria della Salute Twin Baroque Dome Island Silhouette
        mb.pushLathe(dx, yBase + 2.8, dz, [
          [18.0, 0.0, 0.52], [17.0, 14.5, 0.80], [17.8, 15.6, 0.86], [14.2, 16.8, 0.88],
          [13.4, 24.5, 0.92], [10.0, 30.8, 0.95], [4.4, 35.8, 0.96], [2.4, 41.8, 0.98], [0.2, 46.8, 1.0]
        ], 12, 20, 0.48, 0.64, 0.60, 0.0, true);
        // Secondary apse dome offset beside main dome
        mb.pushLathe(dx + tx * 21.0, yBase + 2.8, dz + tz * 21.0, [
          [10.2, 0.0, 0.52], [9.6, 11.0, 0.80], [8.0, 17.5, 0.90], [4.8, 22.0, 0.95], [1.6, 26.0, 0.98], [0.2, 29.0, 1.0]
        ], 10, 20, 0.48, 0.64, 0.60, 0.0, true);
      } else if (kind === 1) {
        // Murano / Torcello Venetian Brick Campanile & Terracotta Basilica
        mb.pushBeveledBox(dx, yBase + 2.8, dz, 8.2, 34.0, 8.2, a, 16, 0.44, 0.84, 0.56, 0.34, 0.28, 0.0, 0.18, true, 0.12);
        mb.pushBeveledBox(dx, yBase + 36.8, dz, 9.0, 4.8, 9.0, a, 1, 0.62, 0.90, 0.72, 0.70, 0.68, 0.0, 0.20, false, 0.08);
        mb.pushLathe(dx, yBase + 41.6, dz, [[6.2, 0, 0.78], [0.2, 11.5, 1.0]], 4, 20, 0.48, 0.66, 0.58, 0.0, false, a + Math.PI * 0.25);
        for (let b = -1; b <= 1; b += 2) {
          const bx = dx + tx * b * 20.0, bz = dz + tz * b * 20.0, bh = 12.0 + rand() * 8.0;
          mb.pushBeveledBox(bx, yBase + 2.8, bz, 18.0, bh, 13.0, a, 19, 0.42, 0.78, 0.56, 0.46, 0.40, 0.0, 0.16, true, 0.12);
          mb.pushLathe(bx, yBase + 2.8 + bh, bz, [[12.5, 0, 0.75], [0.4, 5.8, 0.95]], 4, 2, 0.58, 0.42, 0.34, 0.0, false, a + Math.PI * 0.25);
        }
      } else {
        // Giudecca Waterfront Venetian Palazzo Row & Flared Chimneys
        for (let b = -1; b <= 1; b++) {
          const bx = dx + tx * b * 19.5, bz = dz + tz * b * 19.5, bh = 11.0 + rand() * 9.0;
          mb.pushBeveledBox(bx, yBase + 2.8, bz, 17.0, bh, 12.0, a, 19, 0.42, 0.78, 0.54 + (b === 0 ? 0.08 : 0.0), 0.44, 0.38, 0.0, 0.16, true, 0.12);
          mb.pushLathe(bx, yBase + 2.8 + bh, bz, [[11.4, 0, 0.75], [0.4, 5.2, 0.94]], 4, 2, 0.56, 0.40, 0.34, 0.0, false, a + Math.PI * 0.25);
        }
      }
      // Dense Mediterranean cypress groves framing every distant lagoon island!
      for (const cOff of [-32.0, -25.0, 26.0, 33.0]) {
        const cxT = dx + tx * cOff, czT = dz + tz * cOff;
        const ch = 15.0 + (Math.abs(cOff) > 28 ? 4.0 : 8.5);
        mb.pushCypressTree(cxT, yBase + 2.6, czT, ch, 2.2, 8800 + i * 17 + (cOff > 0 ? 5 : 1), false);
      }
      // Subtle warm distant lagoon village windows visible across the mist
      mb.pushWindowBox(dx - Math.cos(a) * 14.0, yBase + 9.5, dz - Math.sin(a) * 14.0, 2.8, 3.6, 0.5, a + Math.PI * 0.5, 4090 + (i % 6), (i % 3) === 0, 0.32, 0.92, 0.74, 0.46);
    }

    // 6 Anchored Ghost Tall-Ship Silhouettes in the Open Venetian Lagoon (r = 460..920m)
    const shipAngles = [0.85, 1.28, 1.65, 2.05, 2.45, 2.85];
    for (let si = 0; si < shipAngles.length; si++) {
      const sa = shipAngles[si], sRad = 465.0 + (si % 3) * 135.0;
      const sx = Math.cos(sa) * sRad, sz = Math.sin(sa) * sRad;
      const sYaw = sa + Math.PI * 0.5 + (si % 2 ? 0.3 : -0.25);
      const sc = Math.cos(sYaw), ss = Math.sin(sYaw);
      const PS = (lx, ly, lz) => [sx + lx * sc - lz * ss, WATER_Y + ly, sz + lx * ss + lz * sc];
      mb.pushBox(sx, WATER_Y - 0.6, sz, 5.4, 3.2, 24.0, sYaw, 6, 0.42, 0.78, 0.18, 0.14, 0.12, 0.0, 0.2, true, true);
      const poop = PS(0, 2.0, -7.8);
      mb.pushBox(poop[0], poop[1], poop[2], 4.8, 1.6, 6.8, sYaw, 6, 0.52, 0.84, 0.20, 0.16, 0.14, 0.0, 0.2, true, true);
      mb.pushTube([PS(0, 2.0, 11.0), PS(0, 4.8, 18.0)], [0.20, 0.09], 4, 6, 0.55, 0.85, 0.24, 0.18, 0.14, 0.0, false);
      for (const [mz, mh] of [[-6.5, 20.0], [0.5, 25.0], [7.2, 19.0]]) {
        mb.pushTube([PS(0, 2.0, mz), PS(0, 2.0 + mh, mz)], [0.28, 0.10], 4, 6, 0.52, 0.88, 0.22, 0.17, 0.13, 0.0, false);
        for (const yh of [mh * 0.48, mh * 0.78]) {
          const sp = mh * 0.28 * (yh < mh * 0.6 ? 1.0 : 0.72);
          mb.pushTube([PS(-sp, 2.0 + yh, mz), PS(sp, 2.0 + yh, mz)], [0.10, 0.10], 4, 6, 0.62, 0.86, 0.24, 0.18, 0.14, 0.0, false);
        }
        if (mz === 0.5) {
          const lp = PS(0, 2.0 + mh + 0.5, mz);
          mb.pushBox(lp[0], lp[1], lp[2], 0.65, 0.85, 0.65, sYaw, 15, 0.95, 1.0, 1.0, 0.68, 0.24, 2.8, 0.8, true, true);
        }
      }
      const sl = PS(0, 3.2, -11.2);
      mb.pushBox(sl[0], sl[1], sl[2], 0.65, 0.75, 0.65, sYaw, 15, 0.95, 1.0, 1.0, 0.66, 0.22, 2.6, 0.8, true, true);
    }

    // 8 Outer Harbor Navigation Buoys in Southern Lagoon Channel
    const buoyCoords = [
      [-230, 345], [-195, 375], [-135, 390], [-65, 360], [10, 355], [75, 370], [-290, 355], [140, 385]
    ];
    for (let bi = 0; bi < buoyCoords.length; bi++) {
      const bx = buoyCoords[bi][0], bz = buoyCoords[bi][1];
      const isEmerald = (bi % 2 === 1);
      mb.pushLathe(bx, WATER_Y - 0.35, bz, [
        [0.95, 0.0, 0.45], [1.02, 0.42, 0.78], [0.58, 0.85, 0.86], [0.28, 1.95, 0.92], [0.16, 2.25, 0.95]
      ], 6, 4, isEmerald ? 0.16 : 0.58, isEmerald ? 0.36 : 0.18, 0.18, 0.0, false);
      mb.pushLathe(bx, WATER_Y + 1.92, bz, [[0.14, 0.0, 0.95], [0.18, 0.16, 1.0], [0.06, 0.34, 0.95]], 12, 15,
        isEmerald ? 0.24 : 1.0, isEmerald ? 0.96 : 0.66, isEmerald ? 0.56 : 0.22, 2.8, true);
    }
  }

  // ==========================================================================
  // 15B. R1 PARKLAND, BOTANICAL PERGOLA & VIA SACRA HILLSIDE ARCHITECTURE
  // ==========================================================================

  function distPointToSegXZ(px, pz, ax, az, bx, bz) {
    const abx = bx - ax, abz = bz - az;
    const len2 = abx * abx + abz * abz;
    if (len2 < 1e-8) return Math.hypot(px - ax, pz - az);
    const t = clamp(((px - ax) * abx + (pz - az) * abz) / len2, 0.0, 1.0);
    return Math.hypot(px - (ax + t * abx), pz - (az + t * abz));
  }

  function buildChopinParterreGarden(mb, lights, colliders, wallColliders, obbColliders) {
    const cx = PIANO_SPEC.cx, cz = PIANO_SPEC.cz; // (140.0, -90.0)
    const rand = mulberry32(4109);
    const stoneR = 0.90, stoneG = 0.91, stoneB = 0.95;

    const ambRotundaLoop = [
      [cx, cz + 13.5], [cx + 8.5, cz + 15.5], [cx, cz + 17.5], [cx - 8.5, cz + 15.5]
    ];
    const chopinTrees = [[120.0, -88.0], [168.0, -104.0]];
    const chopinLamps = [[cx - 10.2, cz + 14.5], [cx + 10.2, cz + 14.5]];
    const pianoSpots = [[cx + 2.6, cz + 10.2], [cx, cz + 12.5]];

    const isClearChopin = (x, z, minTree = 2.6, minPatrol = 2.0, minLamp = 1.9) => {
      if (Math.hypot(x - cx, z - cz) < 13.8) return false;
      for (const tr of chopinTrees) {
        if (Math.hypot(x - tr[0], z - tr[1]) < minTree) return false;
      }
      for (let i = 0; i < ambRotundaLoop.length; i++) {
        const a = ambRotundaLoop[i], b = ambRotundaLoop[(i + 1) % ambRotundaLoop.length];
        if (distPointToSegXZ(x, z, a[0], a[1], b[0], b[1]) < minPatrol) return false;
      }
      for (const sp of pianoSpots) {
        if (Math.hypot(x - sp[0], z - sp[1]) < 2.2) return false;
      }
      for (const lp of chopinLamps) {
        if (Math.hypot(x - lp[0], z - lp[1]) < minLamp) return false;
      }
      return true;
    };

    // Helper: classical marble pedestal (stepped plinth + 10-sided fluted shaft) topped with Urn or Gilded Lyre
    const emitMarblePedestal = (px, pz, faceYaw, isLyre, addRoses = false) => {
      const py = getTerrainMeshHeight(px, pz);
      mb.pushBeveledBox(px, py - 0.06, pz, 0.78, 0.24, 0.78, faceYaw, 5, 0.42, 0.88, stoneR, stoneG, stoneB, 0.0, 0.36, true, 0.03);
      mb.pushLathe(px, py + 0.17, pz, [
        [0.32, 0.00, 0.52], [0.24, 0.14, 0.74], [0.21, 0.88, 0.88],
        [0.27, 1.02, 0.94], [0.33, 1.14, 0.96], [0.26, 1.18, 0.92]
      ], 10, 5, 0.93, 0.94, 0.98, 0.0, true, faceYaw);
      const topY = py + 1.35;
      if (isLyre) {
        const c = Math.cos(faceYaw), s = Math.sin(faceYaw);
        const PL = (lx, ly, lz) => [px + lx * c - lz * s, topY + ly, pz + lx * s + lz * c];
        mb.pushBeveledBox(px, topY, pz, 0.38, 0.12, 0.24, faceYaw, 5, 0.70, 0.94, 0.94, 0.95, 0.98, 0.0, 0.4, true, 0.02);
        mb.pushTube([
          PL(-0.18, 0.56, 0.0), PL(-0.24, 0.36, 0.0), PL(-0.16, 0.14, 0.0),
          PL(0.0, 0.10, 0.0), PL(0.16, 0.14, 0.0), PL(0.24, 0.36, 0.0), PL(0.18, 0.56, 0.0)
        ], [0.026, 0.028, 0.030, 0.034, 0.030, 0.028, 0.026], 6, 11, 0.78, 0.98, 0.94, 0.76, 0.34, 0.08, true);
        mb.pushTube([PL(-0.22, 0.52, 0.0), PL(0.22, 0.52, 0.0)], [0.022, 0.022], 6, 11, 0.82, 0.98, 0.96, 0.78, 0.34, 0.10, true);
        for (const sx of [-0.09, -0.03, 0.03, 0.09]) {
          mb.pushTube([PL(sx, 0.12, 0.0), PL(sx, 0.52, 0.0)], [0.008, 0.008], 4, 11, 0.88, 0.98, 0.98, 0.84, 0.42, 0.12, false);
        }
      } else {
        mb.pushLathe(px, topY, pz, [
          [0.18, 0.00, 0.56], [0.12, 0.14, 0.74], [0.27, 0.32, 0.88],
          [0.24, 0.50, 0.94], [0.31, 0.58, 0.98], [0.18, 0.55, 0.76]
        ], 10, 5, 0.94, 0.95, 0.98, 0.0, true);
        if (addRoses) {
          for (let ri = 0; ri < 3; ri++) {
            const ra = (ri / 3) * TWO_PI + faceYaw;
            mb.pushWhiteRose(px + Math.cos(ra) * 0.11, topY + 0.64, pz + Math.sin(ra) * 0.11, 0.68, ra, 0.24, 0.0);
          }
        }
      }
      colliders.push({ x: px, z: pz, r: 0.54 });
    };

    // 1. Curved Low Istrian-Stone Garden Balustrades at r = 16.2m with 4 wide walkable cardinal openings
    // South opening clears [PI/2 - 0.48, PI/2 + 0.48] and amb_rotunda (+/-0.59 rad); N/E/W open +/-0.24 rad.
    const balR = 16.2;
    const balusterProf = [
      [0.085, 0.00, 0.50], [0.062, 0.10, 0.72], [0.095, 0.26, 0.90],
      [0.058, 0.46, 0.86], [0.078, 0.58, 0.92], [0.088, 0.63, 0.84]
    ];
    const quadArcs = [
      { a0: 0.24, a1: Math.PI * 0.5 - 0.63 },
      { a0: Math.PI * 0.5 + 0.63, a1: Math.PI - 0.24 },
      { a0: -Math.PI + 0.24, a1: -Math.PI * 0.5 - 0.24 },
      { a0: -Math.PI * 0.5 + 0.24, a1: -0.24 }
    ];
    let pedIdx = 0;
    for (let qi = 0; qi < quadArcs.length; qi++) {
      const arc = quadArcs[qi];
      const segs = 4;
      const railPts = [], railRads = [];
      for (let s = 0; s <= segs; s++) {
        const a = mix(arc.a0, arc.a1, s / segs);
        const px = cx + Math.cos(a) * balR, pz = cz + Math.sin(a) * balR;
        const py = getTerrainMeshHeight(px, pz);
        railPts.push([px, py + 0.94, pz]);
        railRads.push(0.125);
        if (s < segs) {
          const aN = mix(arc.a0, arc.a1, (s + 1) / segs);
          const nx = cx + Math.cos(aN) * balR, nz = cz + Math.sin(aN) * balR;
          const ny = getTerrainMeshHeight(nx, nz);
          const mx = 0.5 * (px + nx), mz = 0.5 * (pz + nz), my = Math.min(py, ny) - 0.04;
          const chordL = Math.hypot(nx - px, nz - pz);
          const cYaw = Math.atan2(nz - pz, nx - px);
          mb.pushBeveledBox(mx, my, mz, chordL + 0.08, 0.24, 0.36, cYaw, 1, 0.42, 0.86, stoneR * 0.96, stoneG * 0.96, stoneB * 0.99, 0.0, 0.34, true, 0.025);
          wallColliders.push({ ax: px, az: pz, bx: nx, bz: nz, thick: 0.42, y0: Math.min(py, ny) - 0.2, y1: Math.max(py, ny) + 1.25 });
        }
      }
      mb.pushTube(railPts, railRads, 6, 5, 0.78, 0.96, 0.93, 0.94, 0.98, 0.0, true);

      // 5 turned marble balusters per quadrant arc
      for (let bi = 1; bi <= 5; bi++) {
        const ba = mix(arc.a0, arc.a1, bi / 6);
        const bx = cx + Math.cos(ba) * balR, bz = cz + Math.sin(ba) * balR;
        const by = getTerrainMeshHeight(bx, bz);
        mb.pushLathe(bx, by + 0.19, bz, balusterProf, 8, 5, 0.92, 0.93, 0.96, 0.0, true);
      }

      // 8 classical marble end-pier pedestals flanking the 4 cardinal openings
      for (const endA of [arc.a0, arc.a1]) {
        const ex = cx + Math.cos(endA) * balR, ez = cz + Math.sin(endA) * balR;
        emitMarblePedestal(ex, ez, endA - Math.PI * 0.5, (pedIdx % 2) === 1, (pedIdx % 2) === 0);
        pedIdx++;
      }
    }

    // 4 outer diagonal accent pedestals at r = 23.8m (clear of existing cityTrees [54,-66] & [94,-78])
    for (let di = 0; di < 4; di++) {
      const ang = [0.42, 2.72, -2.36, -1.04][di];
      const px = cx + Math.cos(ang) * 23.8, pz = cz + Math.sin(ang) * 23.8;
      if (isClearChopin(px, pz, 2.8, 2.2, 2.0)) {
        emitMarblePedestal(px, pz, ang + Math.PI * 0.5, (di % 2) === 0, (di % 2) === 1);
      }
    }

    // 2. Symmetrical Stone-Curbed Parterre Beds, Boxwood Topiary Hedges & 32 White-Rose Bushes (r = 17.6..22.8m)
    const bedAngles = [
      { a0: 0.30, a1: 0.76 },
      { a0: Math.PI - 0.76, a1: Math.PI - 0.30 },
      { a0: -Math.PI + 0.34, a1: -Math.PI * 0.5 - 0.30 },
      { a0: -Math.PI * 0.5 + 0.30, a1: -0.94 }
    ];
    let roseCount = 0;
    for (let qi = 0; qi < bedAngles.length; qi++) {
      const ba = bedAngles[qi];
      const rIn = 17.8, rOut = 21.8, rMid = 0.5 * (rIn + rOut);
      const aMid = 0.5 * (ba.a0 + ba.a1);
      const bx = cx + Math.cos(aMid) * rMid, bz = cz + Math.sin(aMid) * rMid;
      if (!isClearChopin(bx, bz, 3.0, 2.4, 2.2)) continue;

      const subSegs = 2;
      for (let s = 0; s < subSegs; s++) {
        const sa0 = mix(ba.a0, ba.a1, s / subSegs);
        const sa1 = mix(ba.a0, ba.a1, (s + 1) / subSegs);
        const sMid = 0.5 * (sa0 + sa1);
        const mx = cx + Math.cos(sMid) * rMid, mz = cz + Math.sin(sMid) * rMid;
        if (!isClearChopin(mx, mz, 2.8, 2.2, 2.0)) continue;
        const my = getTerrainMeshHeight(mx, mz);
        const arcW = rMid * Math.abs(sa1 - sa0) - 0.16;
        const bedYaw = sMid;
        // Stone planter curb + dark garden loam + clipped low boxwood border hedge
        mb.pushBeveledBox(mx, my - 0.04, mz, rOut - rIn, 0.28, arcW, bedYaw, 1, 0.42, 0.86, stoneR * 0.94, stoneG * 0.94, stoneB * 0.97, 0.0, 0.34, true, 0.03);
        mb.pushBeveledBox(mx, my + 0.21, mz, rOut - rIn - 0.34, 0.08, arcW - 0.34, bedYaw, 6, 0.45, 0.72, 0.16, 0.13, 0.11, 0.0, 0.65, true, 0.02);
        mb.pushBeveledBox(mx, my + 0.24, mz, rOut - rIn - 0.75, 0.38, arcW - 0.75, bedYaw, 6, 0.42, 0.82, 0.11, 0.21, 0.15, 0.0, 0.55, true, 0.04);
      }

      // 2 sculpted 8-sided tiered boxwood topiary cones per quadrant
      for (const tFrac of [0.22, 0.78]) {
        const ta = mix(ba.a0, ba.a1, tFrac);
        const tr = 20.6;
        const tx = cx + Math.cos(ta) * tr, tz = cz + Math.sin(ta) * tr;
        if (isClearChopin(tx, tz, 2.6, 2.2, 2.0)) {
          const ty = getTerrainMeshHeight(tx, tz);
          const th = 1.55 + (qi % 2) * 0.38;
          mb.pushLathe(tx, ty + 0.24, tz, [
            [0.24, 0.00, 0.42], [0.56, th * 0.22, 0.68], [0.46, th * 0.48, 0.80],
            [0.50, th * 0.56, 0.84], [0.34, th * 0.80, 0.92], [0.06, th, 1.00]
          ], 8, 6, 0.11, 0.21, 0.15, 0.0, true, ta);
        }
      }

      // 8 white-rose bushes per quadrant (32 total) + scattered petals
      for (let ri = 0; ri < 8; ri++) {
        const ra = mix(ba.a0 + 0.04, ba.a1 - 0.04, (ri + 0.5) / 8);
        const rr = 18.6 + (ri % 2) * 1.45;
        const rx = cx + Math.cos(ra) * rr, rz = cz + Math.sin(ra) * rr;
        if (isClearChopin(rx, rz, 2.4, 2.0, 1.8)) {
          const ry = getTerrainMeshHeight(rx, rz) + 0.46 + (ri % 2) * 0.18;
          mb.pushWhiteRose(rx, ry, rz, 0.88 + rand() * 0.28, rand() * TWO_PI, (rand() - 0.5) * 0.28, (rand() - 0.5) * 0.28);
          roseCount++;
        }
        const pa = ra + (rand() - 0.5) * 0.12;
        const pr = 14.4 + rand() * 2.4;
        const pxP = cx + Math.cos(pa) * pr, pzP = cz + Math.sin(pa) * pr;
        if (isClearChopin(pxP, pzP, 1.5, 0.5, 0.8)) {
          mb.pushRosePetal(pxP, getTerrainMeshHeight(pxP, pzP) + 0.006, pzP, 0.9 + rand() * 0.5, rand() * TWO_PI, (rand() - 0.5) * 0.7);
        }
      }
    }
    // Top up to 32 white roses if any bed rose was skipped
    let extraIdx = 0;
    while (roseCount < 32 && extraIdx < 24) {
      const ba = bedAngles[extraIdx % bedAngles.length];
      const ra = mix(ba.a0 + 0.06, ba.a1 - 0.06, ((extraIdx * 0.37) % 1.0));
      const rr = 19.2 + (extraIdx % 3) * 0.6;
      const rx = cx + Math.cos(ra) * rr, rz = cz + Math.sin(ra) * rr;
      extraIdx++;
      if (isClearChopin(rx, rz, 2.4, 2.0, 1.8)) {
        const ry = getTerrainMeshHeight(rx, rz) + 0.56;
        mb.pushWhiteRose(rx, ry, rz, 0.92, rand() * TWO_PI, 0.15, -0.12);
        roseCount++;
      }
    }

    // 3. 4 Wrought-Iron & Slatted-Timber Park Benches on diagonal axes at r = 19.8m facing inward
    for (const bAng of [0.54, 2.60, -2.356, -1.14]) {
      const bx = cx + Math.cos(bAng) * 19.8, bz = cz + Math.sin(bAng) * 19.8;
      if (!isClearChopin(bx, bz, 2.8, 2.4, 2.0)) continue;
      const by = getTerrainMeshHeight(bx, bz);
      const bYaw = bAng - Math.PI * 0.5; // local +Z backrest points radially outward, -Z faces inward toward piano
      const bc = Math.cos(bYaw), bs = Math.sin(bYaw);
      const PB = (lx, ly, lz) => [bx + lx * bc - lz * bs, by + ly, bz + lx * bs + lz * bc];
      for (let sl = 0; sl < 3; sl++) {
        const sp = PB(0.0, 0.44, -0.14 + sl * 0.14);
        mb.pushBeveledBox(sp[0], sp[1], sp[2], 2.1, 0.045, 0.10, bYaw, 6, 0.58, 0.88, 0.40, 0.28, 0.22, 0.0, 0.60, true, 0.012);
      }
      for (let bk = 0; bk < 2; bk++) {
        const bp = PB(0.0, 0.62 + bk * 0.16, 0.21 + bk * 0.025);
        mb.pushBeveledBox(bp[0], bp[1], bp[2], 2.1, 0.10, 0.045, bYaw, 6, 0.64, 0.90, 0.38, 0.26, 0.20, 0.0, 0.60, true, 0.010);
      }
      for (const ex of [-0.90, 0.90]) {
        mb.pushTube([PB(ex, 0, -0.22), PB(ex, 0.45, -0.20), PB(ex, 0.45, 0.20), PB(ex, 0.90, 0.26)], [0.03, 0.028, 0.026, 0.024], 5, 4, 0.48, 0.88, 0.16, 0.18, 0.22, 0.0, true);
        mb.pushTube([PB(ex, 0.45, 0.20), PB(ex, 0, 0.24)], [0.026, 0.030], 5, 4, 0.46, 0.82, 0.16, 0.18, 0.22, 0.0, false);
      }
      obbColliders.push({ cx: bx, cz: bz, hx: 1.12, hz: 0.36, yaw: bYaw, y0: by, y1: by + 1.05 });
      _EXTERIOR_SEAT_ANCHORS.push({
        id: 'chopin_' + _EXTERIOR_SEAT_ANCHORS.length,
        kind: 'bench',
        x: bx, y: by + 0.45, z: bz, yaw: Math.atan2(bs, bc),
        indoor: false, buildingId: null
      });
    }

    // 4. 4 Warm Iron Garden Lampposts at r = 24.4m (h = 4.4m, addCone = false, 2 point lights enabled at 14m radius)
    const lampAngles = [0.36, 2.78, -2.26, -1.18];
    let enabledLights = 0;
    for (let li = 0; li < lampAngles.length; li++) {
      const la = lampAngles[li];
      const lx = cx + Math.cos(la) * 24.4, lz = cz + Math.sin(la) * 24.4;
      if (!isClearChopin(lx, lz, 2.8, 2.2, 2.0)) continue;
      const ly = getTerrainMeshHeight(lx, lz);
      const useLight = (li % 2 === 0 && enabledLights < 2);
      const tempLights = useLight ? [] : null;
      mb.pushStreetLamp(lx, ly, lz, 4.4, la, tempLights, null, false);
      if (useLight && tempLights.length > 0) {
        tempLights[0].radius = 14.0;
        lights.push(tempLights[0]);
        enabledLights++;
      }
      colliders.push({ x: lx, z: lz, r: 0.48 });
    }
  }

  function buildBotanicalPergola(mb, lights, colliders, obbColliders) {
    const rand = mulberry32(5209);
    const tramSamples = [];
    for (let i = 0; i < 200; i++) {
      const p = getTramPose(i / 200);
      tramSamples.push([p.x, p.z]);
    }
    const cityTrees = [
      [-68, -252], [-32, -252], [-66, -278],
      [120,  -88], [168, -104], [ 98,   68],
      [-235, 248], [-268, 232]
    ];
    const consObstacles = [
      [-50.0, -239.5], [-52.45, -239.5], [-47.55, -239.5],
      [-58.8, -252.0], [-41.2, -252.0]
    ];
    const ambConsLoop = [
      [-50.0, -248.0], [-43.5, -245.5], [-50.0, -242.0], [-56.5, -245.5]
    ];

    const isClearOfTramAndProps = (x, z, minTramDist = 3.8, minTreeDist = 2.6) => {
      for (let i = 0; i < tramSamples.length; i++) {
        if (Math.hypot(x - tramSamples[i][0], z - tramSamples[i][1]) < minTramDist) return false;
      }
      for (let i = 0; i < cityTrees.length; i++) {
        if (Math.hypot(x - cityTrees[i][0], z - cityTrees[i][1]) < minTreeDist) return false;
      }
      for (let i = 0; i < consObstacles.length; i++) {
        if (Math.hypot(x - consObstacles[i][0], z - consObstacles[i][1]) < minTreeDist) return false;
      }
      for (let i = 0; i < ambConsLoop.length; i++) {
        const a = ambConsLoop[i], b = ambConsLoop[(i + 1) % ambConsLoop.length];
        if (distPointToSegXZ(x, z, a[0], a[1], b[0], b[1]) < 2.0) return false;
      }
      for (let i = 0; i < BUILDINGS.length; i++) {
        const b = BUILDINGS[i];
        const maxR = Math.hypot(b.width, b.depth) * 0.5 + 2.5;
        if (Math.abs(x - b.cx) > maxR || Math.abs(z - b.cz) > maxR) continue;
        const loc = worldToBuildingLocal(b, x, 0, z);
        if (Math.abs(loc[0]) < b.width * 0.5 + 1.8 && Math.abs(loc[2]) < b.depth * 0.5 + 1.8) return false;
      }
      return true;
    };

    // Route: (-36, -96) North to (-36, -160), then across tram curve to (-50, -235.5) at Conservatory South Gate (-50, -239.5)
    const centers = [
      [-36.0,  -96.0],
      [-36.0, -112.0],
      [-36.0, -128.0],
      [-36.0, -144.0],
      [-36.0, -160.0],
      [-38.0, -176.0],
      [-42.0, -196.0],
      [-46.0, -216.0],
      [-50.0, -235.5]
    ];

    const stations = [];
    for (let i = 0; i < centers.length; i++) {
      const c = centers[i];
      const prev = centers[Math.max(0, i - 1)], next = centers[Math.min(centers.length - 1, i + 1)];
      let tx = i === centers.length - 1 ? 0.0 : (next[0] - prev[0]);
      let tz = i === centers.length - 1 ? -1.0 : (next[1] - prev[1]);
      const tl = Math.hypot(tx, tz) || 1.0;
      tx /= tl; tz /= tl;
      const nx = -tz, nz = tx; // Right-hand normal (+X when heading North -Z)
      const isCrossing = (c[1] <= -175.0 && c[1] >= -222.0);
      const isTransition = (c[1] < -222.0 && c[1] >= -236.0);
      const halfSpan = isCrossing ? 4.2 : 3.4;
      const springH = isCrossing ? 6.32 : (isTransition ? 5.20 : 4.35);
      const crownH = isCrossing ? 6.85 : (isTransition ? 6.20 : 5.65);

      const baseGroundY = getTerrainMeshHeight(c[0], c[1]);
      const st = {
        cx: c[0], cz: c[1], tx, tz, nx, nz,
        isCrossing, halfSpan,
        springY: baseGroundY + springH,
        crownY: baseGroundY + crownH,
        leftEnd: null, rightEnd: null,
        leftPost: null, rightPost: null
      };

      for (const side of [-1, 1]) {
        let px = c[0] + nx * side * halfSpan;
        let pz = c[1] + nz * side * halfSpan;
        let foundClear = isClearOfTramAndProps(px, pz, 3.8, 2.6);
        if (!foundClear) {
          for (const shift of [0.65, 1.25, 1.85, -0.65]) {
            const sx = c[0] + nx * side * (halfSpan + shift);
            const sz = c[1] + nz * side * (halfSpan + shift);
            if (isClearOfTramAndProps(sx, sz, 3.8, 2.6)) {
              px = sx; pz = sz; foundClear = true; break;
            }
          }
        }
        const eavePt = [px, st.springY, pz];
        if (side < 0) st.leftEnd = eavePt;
        else st.rightEnd = eavePt;

        if (foundClear) {
          const py = getTerrainMeshHeight(px, pz);
          if (side < 0) st.leftPost = [px, py, pz];
          else st.rightPost = [px, py, pz];

          // Dressed stone plinth base + twin wrought-iron lattice column
          mb.pushBeveledBox(px, py - 0.04, pz, 0.64, 0.54, 0.64, 0, 1, 0.38, 0.86, 0.84, 0.86, 0.90, 0.0, 0.34, true, 0.03);
          for (const pOff of [-0.14, 0.14]) {
            const lx = px + tx * pOff, lz = pz + tz * pOff;
            mb.pushTube([[lx, py + 0.50, lz], [lx, st.springY, lz]], [0.075, 0.068], 6, 4, 0.45, 0.88, 0.16, 0.18, 0.22, 0.0, true);
          }
          for (const ry of [1.45, 2.65, 3.75]) {
            if (py + ry < st.springY - 0.2) {
              mb.pushTube([
                [px - tx * 0.14, py + ry, pz - tz * 0.14],
                [px + tx * 0.14, py + ry, pz + tz * 0.14]
              ], [0.028, 0.028], 4, 4, 0.60, 0.86, 0.16, 0.18, 0.22, 0.0, false);
            }
          }
          colliders.push({ x: px, z: pz, r: 0.42 });

          // Climbing vine runner spiralling up column + clustered white roses
          const vPts = [], vRads = [];
          for (let vs = 0; vs <= 8; vs++) {
            const f = vs / 8;
            const va = f * TWO_PI * 1.4 + i;
            const vr = 0.22 - f * 0.04;
            const vx = px + Math.cos(va) * vr, vy = mix(py + 0.52, st.springY, f), vz = pz + Math.sin(va) * vr;
            vPts.push([vx, vy, vz]);
            vRads.push(0.032 * (1.0 - f * 0.3));
            if (vs === 3 || vs === 6) {
              mb.pushWhiteRose(vx + Math.cos(va) * 0.07, vy, vz + Math.sin(va) * 0.07, 0.78, va, 0.35 * Math.sin(va), -0.35 * Math.cos(va));
            }
          }
          mb.pushTube(vPts, vRads, 5, 6, 0.46, 0.82, 0.14, 0.30, 0.16, 0.0, false);
        }
      }

      // Soaring pointed/elliptical wrought-iron arch rib spanning across pergola aisle (y >= 4.35m, or 6.35m at tram crossing)
      const archSegs = 10;
      const archPts = [], archRads = [];
      for (let s = 0; s <= archSegs; s++) {
        const f = s / archSegs;
        const u = f * 2.0 - 1.0; // -1 .. +1
        const ax = mix(st.leftEnd[0], st.rightEnd[0], f);
        const az = mix(st.leftEnd[2], st.rightEnd[2], f);
        const lift = (st.crownY - st.springY) * Math.pow(Math.max(0.0, Math.cos(u * Math.PI * 0.5)), st.isCrossing ? 0.52 : 0.75);
        const ay = st.springY + lift;
        archPts.push([ax, ay, az]);
        archRads.push(s === 0 || s === archSegs ? 0.075 : 0.065);
        if (s === 2 || s === 5 || s === 8) {
          mb.pushWhiteRose(ax, ay + 0.10, az, 0.76 + (s === 5 ? 0.14 : 0.0), rand() * TWO_PI, 0.25, 0.0);
        }
      }
      mb.pushTube(archPts, archRads, 6, 4, 0.72, 0.94, 0.16, 0.18, 0.22, 0.0, true);

      // Suspended warm globe lantern on alternating non-crossing arch shoulders (3 spaced point lights)
      if (i === 1 || i === 3 || i === 5 || i === 8) {
        const lSide = (i % 2 === 0) ? -1 : 1;
        const endPt = lSide < 0 ? st.leftEnd : st.rightEnd;
        const lx = mix(c[0], endPt[0], 0.72), lz = mix(c[1], endPt[2], 0.72);
        const ly = st.springY - 0.12;
        mb.pushTube([[lx, st.springY + 0.35, lz], [lx, ly + 0.34, lz]], [0.016, 0.016], 5, 4, 0.7, 0.9, 0.18, 0.20, 0.24, 0.0, false);
        mb.pushWarmLanternHead(lx, ly - 0.18, lz, 0.32, 0.13, 2.45, true, true);
        if (i === 1 || i === 5 || i === 8) {
          lights.push({ x: lx, y: ly, z: lz, r: 1.0, g: 0.70, b: 0.32, radius: 15.0 });
        }
      }

      stations.push(st);
    }

    // Continuous longitudinal eave purlins, upper lattice purlins & overhead vine swags between stations
    for (let i = 0; i < stations.length - 1; i++) {
      const a = stations[i], b = stations[i + 1];
      mb.pushTube([a.leftEnd, b.leftEnd], [0.068, 0.068], 6, 4, 0.72, 0.88, 0.16, 0.18, 0.22, 0.0, false);
      mb.pushTube([a.rightEnd, b.rightEnd], [0.068, 0.068], 6, 4, 0.72, 0.88, 0.16, 0.18, 0.22, 0.0, false);

      const midCrownA = [a.cx, a.crownY, a.cz], midCrownB = [b.cx, b.crownY, b.cz];
      mb.pushTube([midCrownA, midCrownB], [0.058, 0.058], 6, 4, 0.78, 0.94, 0.16, 0.18, 0.22, 0.0, false);
      for (const sFrac of [0.35, 0.65]) {
        const pA = [mix(a.cx, a.leftEnd[0], sFrac), mix(a.crownY, a.springY, sFrac * 0.45), mix(a.cz, a.leftEnd[2], sFrac)];
        const pB = [mix(b.cx, b.leftEnd[0], sFrac), mix(b.crownY, b.springY, sFrac * 0.45), mix(b.cz, b.leftEnd[2], sFrac)];
        mb.pushTube([pA, pB], [0.040, 0.040], 5, 4, 0.74, 0.90, 0.16, 0.18, 0.22, 0.0, false);
        const qA = [mix(a.cx, a.rightEnd[0], sFrac), mix(a.crownY, a.springY, sFrac * 0.45), mix(a.cz, a.rightEnd[2], sFrac)];
        const qB = [mix(b.cx, b.rightEnd[0], sFrac), mix(b.crownY, b.springY, sFrac * 0.45), mix(b.cz, b.rightEnd[2], sFrac)];
        mb.pushTube([qA, qB], [0.040, 0.040], 5, 4, 0.74, 0.90, 0.16, 0.18, 0.22, 0.0, false);
      }

      // Entwined climbing vine runner along eave purlins + mid-bay white rose
      for (const side of [-1, 1]) {
        const p0 = side < 0 ? a.leftEnd : a.rightEnd;
        const p1 = side < 0 ? b.leftEnd : b.rightEnd;
        const vPts = [], vRads = [];
        for (let k = 0; k <= 4; k++) {
          const f = k / 4;
          const vx = mix(p0[0], p1[0], f) + Math.sin(f * Math.PI * 2 + i) * 0.08;
          const vy = mix(p0[1], p1[1], f) - ((a.isCrossing || b.isCrossing) ? 0.0 : Math.sin(f * Math.PI) * 0.22);
          const vz = mix(p0[2], p1[2], f) + Math.cos(f * Math.PI * 2 + i) * 0.08;
          vPts.push([vx, vy, vz]);
          vRads.push(0.032);
          if (k === 2) mb.pushWhiteRose(vx, vy - 0.06, vz, 0.74, rand() * TWO_PI, 0.35, 0.0);
        }
        mb.pushTube(vPts, vRads, 5, 6, 0.50, 0.84, 0.14, 0.30, 0.16, 0.0, false);
      }
    }

    // 2. Stone-Curbed Rose Parterre Flowerbeds strictly on East flank of N-S pergola (x in [-14.4, -12.2]) + Conservatory approach
    const emitRoseBed = (bx, bz, wX, lenZ, yaw) => {
      if (!isClearOfTramAndProps(bx, bz, 3.8, 2.6)) return;
      const by = getTerrainMeshHeight(bx, bz);
      mb.pushBeveledBox(bx, by - 0.04, bz, wX, 0.28, lenZ, yaw, 1, 0.42, 0.86, 0.86, 0.88, 0.92, 0.0, 0.34, true, 0.03);
      mb.pushBeveledBox(bx, by + 0.20, bz, wX - 0.32, 0.08, lenZ - 0.32, yaw, 6, 0.45, 0.72, 0.16, 0.13, 0.11, 0.0, 0.65, true, 0.02);
      mb.pushBeveledBox(bx, by + 0.24, bz, wX - 0.72, 0.34, lenZ - 0.72, yaw, 6, 0.42, 0.82, 0.11, 0.21, 0.15, 0.0, 0.55, true, 0.04);
      const c = Math.cos(yaw), s = Math.sin(yaw);
      for (let ri = 0; ri < 3; ri++) {
        const lz = mix(-lenZ * 0.32, lenZ * 0.32, ri / 2);
        const rx = bx - lz * s, rz = bz + lz * c;
        mb.pushWhiteRose(rx, by + 0.62, rz, 0.84 + (ri % 2) * 0.12, rand() * TWO_PI, 0.18, -0.14);
      }
    };

    for (const bz of [-104.0, -118.0, -132.0, -146.0]) {
      emitRoseBed(-30.0, bz, 2.2, 5.8, 0.0);
    }
    for (const [bx, bz] of [[-38.2, -242.0], [-61.8, -242.0]]) {
      emitRoseBed(bx, bz, 2.2, 4.8, 0.0);
    }

    // 2 Wrought-Iron & Slatted-Timber Garden Benches along East flank of N-S pergola
    for (const bz of [-111.0, -139.0]) {
      const bx = -31.2;
      if (!isClearOfTramAndProps(bx, bz, 3.8, 2.6)) continue;
      pushBenchWithAnchor(mb, obbColliders, bx, bz, Math.PI, 'pergola');
    }
  }

  function buildViaSacraHillside(mb, lights, colliders, wallColliders, obbColliders) {
    // Winding 5-segment Cliffside Switchback Road from Lower Plain (195,0.2,-135) up to Hilltop Summit (340,38,-330)
    const gatePos = VIA_SACRA_PTS[4]; // [314, 37.5, -304]
    const subLanes = [[-2.25, -0.75], [-0.75, 0.75], [0.75, 2.25]];
    const placedViaWalls = [];
    let treeSeed = 9500;

    for (let segIdx = 0; segIdx < VIA_SACRA_PTS.length - 1; segIdx++) {
      const a = VIA_SACRA_PTS[segIdx], b = VIA_SACRA_PTS[segIdx + 1];
      const dx = b[0] - a[0], dz = b[2] - a[2];
      const segLen = Math.hypot(dx, dz) || 1.0;
      const tx = dx / segLen, tz = dz / segLen;
      const nx = -tz, nz = tx; // Right-hand perpendicular normal
      const axisYaw = Math.atan2(-tx, tz);
      const toW = (s, perp) => [a[0] + tx * s + nx * perp, a[2] + tz * s + nz * perp];

      // 1. Stepped Processional Stone Paving along the switchback segment
      const sEnd = segIdx === VIA_SACRA_PTS.length - 2 ? segLen - 22.0 : segLen - 1.5;
      for (let s = 1.5; s < sEnd; s += 2.6) {
        const s0 = s, s1 = Math.min(sEnd, s + 2.52);
        for (const [p0, p1] of subLanes) {
          const c00 = toW(s0, p0), c10 = toW(s0, p1), c01 = toW(s1, p0), c11 = toW(s1, p1);
          const y00 = getTerrainMeshHeight(c00[0], c00[1]) + 0.042;
          const y10 = getTerrainMeshHeight(c10[0], c10[1]) + 0.042;
          const y01 = getTerrainMeshHeight(c01[0], c01[1]) + 0.042;
          const y11 = getTerrainMeshHeight(c11[0], c11[1]) + 0.042;
          mb.pushQuad(c00[0], y00, c00[1], c01[0], y01, c01[1], c11[0], y11, c11[1], c10[0], y10, c10[1],
            29, 0.76, 0.76, 0.82, 0.82, 0.45, 0.47, 0.42, 0.0, 0.42);
          mb.pushQuad(c01[0], y01 - 0.24, c01[1], c11[0], y11 - 0.24, c11[1], c11[0], y11, c11[1], c01[0], y01, c01[1],
            29, 0.38, 0.38, 0.72, 0.72, 0.37, 0.39, 0.35, 0.0, 0.42);
        }
      }

      // 2. Mossy Limestone Retaining Walls & Cliff Escarpment Curbs along switchback flanks (skipping turns, hairpins & gate -> 0 overlap/z-fight!)
      for (const side of [-1, 1]) {
        const wp = side * 4.2;
        for (let s = 8.5; s < segLen - 10.5; s += 4.6) {
          const pA = toW(s, wp), pB = toW(Math.min(segLen - 10.5, s + 4.2), wp);
          const segSpan = Math.hypot(pB[0] - pA[0], pB[1] - pA[1]);
          if (segSpan < 1.5) continue;
          const pM = [0.5 * (pA[0] + pB[0]), 0.5 * (pA[1] + pB[1])];
          if (Math.hypot(pM[0] - gatePos[0], pM[1] - gatePos[2]) < 7.0) continue;
          if (viaSacraInfo(pM[0], pM[1]).dist < 3.85) continue;
          let hitsPrevVia = false;
          for (let vi = 0; vi < placedViaWalls.length; vi++) {
            const minSep = placedViaWalls[vi][2] === segIdx ? 4.45 : 5.20;
            if (Math.hypot(pM[0] - placedViaWalls[vi][0], pM[1] - placedViaWalls[vi][1]) < minSep) { hitsPrevVia = true; break; }
          }
          if (hitsPrevVia) continue;
          placedViaWalls.push([pM[0], pM[1], segIdx]);
          const yA = getTerrainMeshHeight(pA[0], pA[1]), yB = getTerrainMeshHeight(pB[0], pB[1]);
          const yBot = Math.min(yA, yB) - 0.45, yTop = Math.max(yA, yB) + 0.76 + (segIdx % 2) * 0.018;
          mb.pushBeveledBox(pM[0], yBot, pM[1], 0.62, yTop - yBot, segSpan - 0.16, axisYaw, 29, 0.32, 0.76, 0.38, 0.40, 0.35, 0.0, 0.34, true, 0.04);
          mb.pushBeveledBox(pM[0], yTop + 0.01, pM[1], 0.74, 0.14, segSpan - 0.12, axisYaw, 29, 0.56, 0.82, 0.45, 0.47, 0.42, 0.0, 0.38, true, 0.025);
          wallColliders.push({ ax: pA[0], az: pA[1], bx: pB[0], bz: pB[1], thick: 0.64, y0: yBot, y1: yTop + 0.5 });
        }
      }

      // 3. Switchback Turn Lanterns, Votive Shrines, Cloister Arches & Cypresses
      const turnPt = toW(segLen * 0.5, (segIdx % 2 === 0 ? 1 : -1) * 4.8);
      if (viaSacraInfo(turnPt[0], turnPt[1]).dist > 3.6 && Math.hypot(turnPt[0] - gatePos[0], turnPt[1] - gatePos[2]) > 5.5) {
        const ly = getTerrainMeshHeight(turnPt[0], turnPt[1]);
        mb.pushStreetLamp(turnPt[0], ly, turnPt[1], 5.0, axisYaw, lights, null, false);
        colliders.push({ x: turnPt[0], z: turnPt[1], r: 0.45 });
      }
      if (segIdx < 4) {
        const shSide = (segIdx % 2 === 0) ? -1 : 1;
        const sp = toW(segLen * 0.34, shSide * 4.6);
        if (viaSacraInfo(sp[0], sp[1]).dist > 3.8 && Math.hypot(sp[0] - gatePos[0], sp[1] - gatePos[2]) > 6.5) {
          const sy = getTerrainMeshHeight(sp[0], sp[1]);
          const faceYaw = shSide > 0 ? (axisYaw - Math.PI * 0.5) : (axisYaw + Math.PI * 0.5);
          mb.pushBeveledBox(sp[0], sy - 0.40, sp[1], 1.50, 0.64, 1.24, faceYaw, 1, 0.34, 0.84, 0.80, 0.83, 0.85, 0.0, 0.34, true, 0.03);
          mb.pushBeveledBox(sp[0], sy + 0.24, sp[1], 1.18, 1.58, 0.86, faceYaw, 1, 0.48, 0.90, 0.84, 0.87, 0.89, 0.0, 0.34, true, 0.03);
          mb.pushCandle(sp[0], sy + 1.82, sp[1], 0.28, 0.06);
          mb.pushWhiteRose(sp[0], sy + 0.68, sp[1], 0.72, faceYaw, 0.2, 0.0);
          lights.push({ x: sp[0], y: sy + 1.55, z: sp[1], r: 1.0, g: 0.68, b: 0.30, radius: 12.0 });
          colliders.push({ x: sp[0], z: sp[1], r: 0.88 });
        }
      }
      if (segIdx === 1 || segIdx === 2) {
        const cSide = (segIdx === 1) ? -1 : 1;
        const aPt = toW(segLen * 0.45, cSide * 7.2), bPt = toW(segLen * 0.60, cSide * 7.2);
        if (viaSacraInfo(aPt[0], aPt[1]).dist > 5.0 && viaSacraInfo(bPt[0], bPt[1]).dist > 5.0) {
          const y0 = getTerrainMeshHeight(aPt[0], aPt[1]), y1 = getTerrainMeshHeight(bPt[0], bPt[1]);
          mb.pushBeveledBox(aPt[0], y0 - 0.4, aPt[1], 0.82, 3.6, 0.82, axisYaw, 1, 0.36, 0.88, 0.76, 0.80, 0.78, 0.0, 0.34, true, 0.04);
          mb.pushBeveledBox(bPt[0], y1 - 0.4, bPt[1], 0.82, 3.6, 0.82, axisYaw, 1, 0.36, 0.88, 0.76, 0.80, 0.78, 0.0, 0.34, true, 0.04);
          mb.pushTube([[aPt[0], y0 + 3.1, aPt[1]], [0.5 * (aPt[0] + bPt[0]), Math.max(y0, y1) + 4.3, 0.5 * (aPt[1] + bPt[1])], [bPt[0], y1 + 3.1, bPt[1]]], [0.24, 0.26, 0.24], 6, 1, 0.62, 0.92, 0.76, 0.80, 0.78, 0.0, true);
          colliders.push({ x: aPt[0], z: aPt[1], r: 0.54 });
          colliders.push({ x: bPt[0], z: bPt[1], r: 0.54 });
        }
      }
      for (const [frac, perp, hC] of [[0.22, -9.8, 10.6], [0.55, 10.4, 11.4], [0.76, -10.8, 11.8], [0.88, 9.6, 10.0]]) {
        const cp = toW(segLen * frac, perp);
        if (viaSacraInfo(cp[0], cp[1]).dist < 5.5) continue;
        const cy = getTerrainMeshHeight(cp[0], cp[1]) - 0.15;
        mb.pushCypressTree(cp[0], cy, cp[1], hC, 1.08, treeSeed++);
        colliders.push({ x: cp[0], z: cp[1], r: 0.65 });
      }
    }
    if (obbColliders) {
      pushBenchWithAnchor(mb, obbColliders, 252.0, -165.0, -0.7, 'viasacra');
      pushBenchWithAnchor(mb, obbColliders, 286.0, -271.0, 0.6, 'viasacra');
    }

    // 4. ROUND 13 ELYSIUM HILLSIDE TERRACES, CYPRESS GROVES, STONE PINES & HILLSIDE BELVEDERE CHAPEL!
    // Transforms the bald grey-tan Elysium slope visible behind Piazza San Marco (Title Screen, Day & Dusk)
    // into a lush cypress-cloaked terraced Venetian monastery hillside (strictly clear of Via Sacra & all 92 buildings!).
    {
      const cemCx = 340.0, cemCz = -330.0;
      const randH = mulberry32(9817);
      const isHillClear = (x, z, viaPad = 9.5) => {
        if (x < 155.0 || x > 440.0 || z > -95.0 || z < -455.0) return false;
        if (Math.hypot(x - cemCx, z - cemCz) < 42.0) return false;
        if (viaSacraInfo(x, z).dist < viaPad) return false;
        const h = getTerrainHeight(x, z);
        if (h < 1.2) return false;
        for (let bi = 0; bi < BUILDINGS.length; bi++) {
          const b = BUILDINGS[bi];
          if (Math.hypot(x - b.cx, z - b.cz) < Math.max(b.width, b.depth) * 0.7 + 12.0) return false;
        }
        return true;
      };

      // A) 4 Curved Tiers of Weathered Istrian-Stone Retaining Terrace Walls stepping up the Piazza-facing SW/W slope
      const terraceRadii = [54.0, 82.0, 112.0, 144.0];
      for (let ti = 0; ti < terraceRadii.length; ti++) {
        const tr = terraceRadii[ti];
        const segs = 16;
        const aStart = 1.62, aEnd = 3.22; // W / SW / S arc facing Piazza San Marco & Cathedral!
        for (let si = 0; si < segs; si++) {
          const a0 = mix(aStart, aEnd, si / segs);
          const a1 = mix(aStart, aEnd, (si + 1) / segs);
          const aM = 0.5 * (a0 + a1);
          const x0 = cemCx + Math.cos(a0) * tr, z0 = cemCz + Math.sin(a0) * tr;
          const x1 = cemCx + Math.cos(a1) * tr, z1 = cemCz + Math.sin(a1) * tr;
          const xm = 0.5 * (x0 + x1), zm = 0.5 * (z0 + z1);
          if (!isHillClear(xm, zm, 10.5)) continue;
          const y0 = getTerrainMeshHeight(x0, z0), y1 = getTerrainMeshHeight(x1, z1);
          const ym = getTerrainMeshHeight(xm, zm);
          const chordL = Math.hypot(x1 - x0, z1 - z0);
          const wYaw = Math.atan2(x1 - x0, z1 - z0);
          const wallH = 2.6 + (ti % 2) * 0.6;
          // Recessed mossy stratified limestone retaining masonry + weathered olive-stone coping cap
          mb.pushBeveledBox(xm, Math.min(y0, y1) - 1.2, zm, 1.05, wallH + 1.2, chordL - 0.18, wYaw, 29, 0.30, 0.74, 0.36, 0.38, 0.33, 0.0, 0.32, true, 0.05);
          mb.pushBeveledBox(xm, ym + wallH - 0.12, zm, 1.24, 0.24, chordL - 0.08, wYaw, 29, 0.54, 0.80, 0.44, 0.45, 0.40, 0.0, 0.36, false, 0.03);
          // Stone buttress pier at every second terrace segment (crowned +0.16m proud of coping cap -> 0 slope z-fighting!)
          if (si % 2 === 0) {
            const bx = xm + Math.cos(aM) * 0.55, bz = zm + Math.sin(aM) * 0.55;
            const pierBot = Math.min(y0, y1) - 1.2;
            const pierH = (ym + wallH + 0.28) - pierBot;
            mb.pushBeveledBox(bx, pierBot, bz, 0.85, pierH, 0.85, wYaw, 29, 0.32, 0.78, 0.40, 0.42, 0.37, 0.0, 0.36, true, 0.04);
          }
          wallColliders.push({ ax: x0, az: z0, bx: x1, bz: z1, thick: 1.15, y0: Math.min(y0, y1) - 1.0, y1: ym + wallH + 0.5 });
        }
      }

      // B) 68 Lush Multi-Tiered Mediterranean Cypress Groves + 12 Broad Italian Umbrella Stone-Pines clothing the bald slope!
      for (let ci = 0; ci < 84; ci++) {
        const ang = mix(1.42, 3.42, (ci * 0.6180339887) % 1.0);
        const rad = mix(46.0, 162.0, ((ci * 0.381966 + 0.17) % 1.0));
        const tx = cemCx + Math.cos(ang) * rad;
        const tz = cemCz + Math.sin(ang) * rad;
        if (!isHillClear(tx, tz, 9.5)) continue;
        // Clear Belvedere terrace pad at (268, -322)
        if (Math.hypot(tx - 268.0, tz + 322.0) < 11.5) continue;
        const ty = getTerrainMeshHeight(tx, tz) - 0.30;
        if (ci % 6 === 0) {
          // Broad Italian Umbrella Stone-Pine (Pinus pinea — sculpted crooked trunk + wide tiered dark canopy umbrella!)
          const pH = 11.5 + randH() * 4.5;
          const pR = 3.2 + randH() * 1.4;
          const leanX = (randH() - 0.5) * 1.4, leanZ = (randH() - 0.5) * 1.4;
          mb.pushTube([
            [tx, ty, tz],
            [tx + leanX * 0.45, ty + pH * 0.45, tz + leanZ * 0.45],
            [tx + leanX, ty + pH * 0.82, tz + leanZ]
          ], [0.42, 0.30, 0.20], 7, 18, 0.34, 0.68, 0.34, 0.24, 0.18, 0.0, false);
          mb.pushLathe(tx + leanX, ty + pH * 0.68, tz + leanZ, [
            [pR * 0.35, 0.0, 0.32],
            [pR * 1.00, pH * 0.12, 0.54],
            [pR * 0.94, pH * 0.24, 0.72],
            [pR * 0.62, pH * 0.32, 0.86],
            [0.12, pH * 0.36, 0.96]
          ], 10, 17, 0.12 + randH() * 0.04, 0.20 + randH() * 0.05, 0.13 + randH() * 0.04, 0.0, true, randH() * TWO_PI, 0.45);
          colliders.push({ x: tx, z: tz, r: 0.68 });
        } else {
          const cH = 10.5 + randH() * 7.5;
          const cR = 1.25 + randH() * 0.65;
          mb.pushCypressTree(tx, ty, tz, cH, cR, 14000 + ci * 29);
          colliders.push({ x: tx, z: tz, r: 0.65 });
        }
      }

      // C) Romantic Venetian Hillside Belvedere Chapel / Villa Loggia on the mid-slope shoulder at (268, -322) facing Piazza San Marco!
      {
        const vx = 268.0, vz = -322.0;
        const vy = getTerrainMeshHeight(vx, vz);
        const vyaw = Math.atan2(0.0 - vx, 20.0 - vz); // Faces SW directly toward Piazza San Marco!
        const vc = Math.cos(vyaw), vs = Math.sin(vyaw);
        const PV = (lx, ly, lz) => [vx + lx * vc + lz * vs, vy + ly, vz - lx * vs + lz * vc];
        // Heavy weathered-limestone terraced hillside podium sinking deeply into the slope (0 floating corners!)
        mb.pushBeveledBox(vx, vy - 5.2, vz, 13.4, 6.2, 11.4, vyaw, 29, 0.28, 0.74, 0.42, 0.43, 0.39, 0.0, 0.30, true, 0.08);
        mb.pushBeveledBox(vx, vy + 0.96, vz, 14.0, 0.32, 12.0, vyaw, 29, 0.50, 0.82, 0.52, 0.52, 0.48, 0.0, 0.34, false, 0.04);
        // Warm Venetian ochre-terracotta plaster chapel/villa body + pitched coppi clay-tile roof + white corner quoins
        mb.pushBeveledBox(vx, vy + 1.26, vz, 10.4, 6.8, 8.6, vyaw, 19, 0.46, 0.86, 0.70, 0.52, 0.40, 0.0, 0.32, true, 0.06);
        mb.pushBeveledBox(vx, vy + 8.02, vz, 11.2, 0.36, 9.4, vyaw, 1, 0.54, 0.90, 0.78, 0.76, 0.71, 0.0, 0.36, false, 0.04);
        mb.pushLathe(vx, vy + 8.36, vz, [[7.8, 0.0, 0.70], [0.22, 3.6, 0.96]], 4, 2, 0.78, 0.56, 0.42, 0.0, false, vyaw + Math.PI * 0.25);
        // Slender Venetian Bell-Cote Campanile Turret on the villa roof + warm glowing chapel window!
        const bcP = PV(4.2, 8.1, -2.4);
        mb.pushBeveledBox(bcP[0], bcP[1], bcP[2], 2.2, 6.2, 2.2, vyaw, 16, 0.52, 0.88, 0.64, 0.36, 0.28, 0.0, 0.34, true, 0.04);
        mb.pushLathe(bcP[0], bcP[1] + 6.2, bcP[2], [[1.65, 0.0, 0.76], [0.10, 2.8, 1.0]], 4, 20, 0.56, 0.78, 0.70, 0.0, false, vyaw + Math.PI * 0.25);
        const wP = PV(0.0, 3.6, 4.36);
        mb.pushWindowBox(wP[0], wP[1], wP[2], 1.65, 2.45, 0.14, vyaw, 4088, true, 0.26, 0.94, 0.76, 0.46);
        // 4 Classic Venetian Cypresses framing the Belvedere Villa (strictly outside hx=7.0, hz=6.0 OBB + foliage radius!)
        for (const [cxL, czL, chL] of [[-10.4, 3.6, 15.2], [-10.0, -4.4, 13.8], [10.6, 3.2, 16.0], [10.2, -4.4, 14.2]]) {
          const cpV = PV(cxL, 0.0, czL);
          const cyV = getTerrainMeshHeight(cpV[0], cpV[2]) - 0.35;
          mb.pushCypressTree(cpV[0], cyV, cpV[2], chL, 1.55, 14800 + Math.round(cxL * 10 + czL));
        }
        obbColliders.push({ cx: vx, cz: vz, hx: 7.0, hz: 6.0, yaw: vyaw, y0: vy - 3.0, y1: vy + 10.0 });
      }

      // D) 10 Sculpted Mossy Limestone Escarpment Crags breaking up the bare hillside contour
      const cragPts = [
        [208, -286, 6.5], [228, -318, 7.2], [250, -350, 7.0], [286, -242, 6.2],
        [264, -196, 5.8], [234, -172, 5.4], [295, -206, 6.4], [312, -238, 6.8],
        [218, -256, 5.6], [244, -278, 6.0]
      ];
      for (let ri = 0; ri < cragPts.length; ri++) {
        const [rx, rz, rh] = cragPts[ri];
        if (!isHillClear(rx, rz, 11.5)) continue;
        const ry = getTerrainMeshHeight(rx, rz) - 1.8;
        pushCraggyCliffMassif(mb, rx, ry, rz, 16.0 + (ri % 3) * 4.0, 10.0 + (ri % 2) * 3.0, rh, (ri * 0.72), 14500 + ri * 37, { oliveLimestone: true });
      }
    }
  }

  // ==========================================================================
  // 16. 80m SPATIAL CHUNK SORTER FOR FRUSTUM CULLING
  // ==========================================================================

  function sortIntoSpatialChunks(src, cellSize = 80.0) {
    const triFloats = STRIDE * 3;
    const triCount = (src.length / triFloats) | 0;
    const buckets = new Map();

    // Pass 1: count triangles per spatial cell
    const triKey = new Array(triCount);
    for (let t = 0; t < triCount; t++) {
      const o = t * triFloats;
      const cx = (src[o] + src[o + 18] + src[o + 36]) / 3.0;
      const cz = (src[o + 2] + src[o + 20] + src[o + 38]) / 3.0;
      let key;
      if (Math.hypot(cx, cz) > 880.0) {
        const sector = Math.floor(((Math.atan2(cz, cx) + Math.PI) / TWO_PI) * 8) & 7;
        key = 'sky_' + sector;
      } else {
        const gx = Math.floor(cx / cellSize);
        const gz = Math.floor(cz / cellSize);
        key = gx + '_' + gz;
      }
      triKey[t] = key;
      let b = buckets.get(key);
      if (!b) {
        b = { key, tris: 0, writeFloat: 0, startVert: 0, minX: 1e9, minY: 1e9, minZ: 1e9, maxX: -1e9, maxY: -1e9, maxZ: -1e9 };
        buckets.set(key, b);
      }
      b.tris++;
    }

    // Pass 2: assign contiguous ranges
    const out = new Float32Array(triCount * triFloats);
    const chunks = [];
    let vertCursor = 0;
    for (const b of buckets.values()) {
      b.startVert = vertCursor;
      b.writeFloat = vertCursor * STRIDE;
      vertCursor += b.tris * 3;
    }

    // Pass 3: copy triangles and compute tight AABBs
    for (let t = 0; t < triCount; t++) {
      const b = buckets.get(triKey[t]);
      const srcOff = t * triFloats;
      const dstOff = b.writeFloat;
      for (let k = 0; k < triFloats; k++) out[dstOff + k] = src[srcOff + k];
      b.writeFloat = dstOff + triFloats;

      for (let v = 0; v < 3; v++) {
        const vo = srcOff + v * STRIDE;
        const x = src[vo], y = src[vo + 1], z = src[vo + 2];
        if (x < b.minX) b.minX = x; if (x > b.maxX) b.maxX = x;
        if (y < b.minY) b.minY = y; if (y > b.maxY) b.maxY = y;
        if (z < b.minZ) b.minZ = z; if (z > b.maxZ) b.maxZ = z;
      }
    }

    for (const b of buckets.values()) {
      chunks.push({
        id: 'chunk_' + b.key,
        start: b.startVert,
        count: b.tris * 3,
        min: [b.minX, b.minY, b.minZ],
        max: [b.maxX, b.maxY, b.maxZ]
      });
    }

    return { verts: out, chunks };
  }

  // ==========================================================================
  // 17. AUTHORITATIVE SINGLE-SOURCE REGISTRIES & STATIC WORLD MASTER BUILDER
  // ==========================================================================

  NS.NAV_GRAPH = (function () {
    const rawNodes = [
      { id: 'piazza_center',       x:   0.0, z:  10.0, district: 'piazza' },
      { id: 'piazza_south',        x:   0.0, z:  66.0, district: 'piazza' },
      { id: 'piazza_north',        x:   0.0, z: -47.0, district: 'piazza' },
      { id: 'piazza_nw_corner',    x: -42.0, z: -47.0, district: 'piazza' },
      { id: 'piazza_ne_exit',      x:  46.0, z: -47.0, district: 'piazza' },
      { id: 'piazza_se_exit',      x:  46.0, z:  66.0, district: 'piazza' },
      { id: 'piazza_west',         x: -44.0, z:  21.0, district: 'piazza' },
      { id: 'piazza_west_alley',   x: -82.0, z:  21.0, district: 'piazza' },
      { id: 'piazza_east',         x:  44.0, z:  12.0, district: 'piazza' },
      { id: 'chopin_gate_west',    x:  74.0, z: -47.0, district: 'chopin' },
      { id: 'chopin_approach',     x:  92.0, z: -42.0, district: 'chopin' },
      { id: 'chopin_rotunda',      x: 140.0, z: -74.0, district: 'chopin' },
      { id: 'canal_main_east',     x: canalCenterX(10.0) + canalHalfWidth(10.0) + 8.5, z: 10.0, district: 'canal' },
      { id: 'canal_main_east_n',   x: canalCenterX(10.0) + canalHalfWidth(10.0) + 10.0, z: -2.0, district: 'canal' },
      { id: 'canal_main_east_qn',  x: canalCenterX(-4.0) + canalHalfWidth(-4.0) + 3.4,  z: -4.0, district: 'canal' },
      { id: 'canal_main_east_s',   x: canalCenterX(10.0) + canalHalfWidth(10.0) + 10.0, z: 21.0, district: 'canal' },
      { id: 'canal_main_east_qs',  x: canalCenterX(23.0) + canalHalfWidth(23.0) + 3.4,  z: 23.0, district: 'canal' },
      { id: 'bridge_main',         x: canalCenterX(10.0), z: 10.0, district: 'bridge' },
      { id: 'canal_main_west',     x: canalCenterX(10.0) - canalHalfWidth(10.0) - 8.5, z: 10.0, district: 'canal' },
      { id: 'canal_main_west_n',   x: canalCenterX(10.0) - canalHalfWidth(10.0) - 10.0, z: -2.0, district: 'canal' },
      { id: 'canal_main_west_qn',  x: canalCenterX(-4.0) - canalHalfWidth(-4.0) - 3.4,  z: -4.0, district: 'canal' },
      { id: 'canal_main_west_s',   x: canalCenterX(10.0) - canalHalfWidth(10.0) - 10.0, z: 21.0, district: 'canal' },
      { id: 'canal_main_west_qs',  x: canalCenterX(23.0) - canalHalfWidth(23.0) - 3.4,  z: 23.0, district: 'canal' },
      { id: 'canal_north_lane',    x: -82.0, z: -47.0, district: 'canal' },
      { id: 'conservatory_approach', x: -76.0, z: -120.0, district: 'conservatory' },
      { id: 'canal_east_n40',      x: canalCenterX(-40.0) + canalHalfWidth(-40.0) + 3.4, z: -40.0, district: 'canal' },
      { id: 'canal_north_east_qs', x: canalCenterX(-67.0) + canalHalfWidth(-67.0) + 3.4, z: -67.0, district: 'canal' },
      { id: 'canal_north_east_s',  x: canalCenterX(-80.0) + canalHalfWidth(-80.0) + 10.0, z: -69.0, district: 'canal' },
      { id: 'canal_north_east',    x: canalCenterX(-80.0) + canalHalfWidth(-80.0) + 8.5, z: -80.0, district: 'canal' },
      { id: 'bridge_north',        x: canalCenterX(-80.0), z: -80.0, district: 'bridge' },
      { id: 'canal_north_west',    x: canalCenterX(-80.0) - canalHalfWidth(-80.0) - 8.5, z: -80.0, district: 'canal' },
      { id: 'canal_north_west_s',  x: canalCenterX(-80.0) - canalHalfWidth(-80.0) - 10.0, z: -69.0, district: 'canal' },
      { id: 'canal_north_west_qs', x: canalCenterX(-67.0) - canalHalfWidth(-67.0) - 3.4, z: -67.0, district: 'canal' },
      { id: 'canal_north_west_n',  x: canalCenterX(-80.0) - canalHalfWidth(-80.0) - 10.0, z: -92.0, district: 'canal' },
      { id: 'canal_north_west_qn', x: canalCenterX(-94.0) - canalHalfWidth(-94.0) - 3.4, z: -94.0, district: 'canal' },
      { id: 'canal_west_n40',      x: canalCenterX(-40.0) - canalHalfWidth(-40.0) - 3.4, z: -40.0, district: 'canal' },
      { id: 'canal_west_n155',     x: canalCenterX(-155.0) - canalHalfWidth(-155.0) - 3.4, z: -155.0, district: 'canal' },
      { id: 'canal_west_n205',     x: canalCenterX(-205.0) - canalHalfWidth(-205.0) - 3.4, z: -205.0, district: 'canal' },
      { id: 'canal_abbey_west_qs', x: canalCenterX(-226.0) - canalHalfWidth(-226.0) - 3.4, z: -226.0, district: 'canal' },
      { id: 'canal_abbey_west_s',  x: canalCenterX(-240.0) - canalHalfWidth(-240.0) - 12.0, z: -228.0, district: 'canal' },
      { id: 'canal_abbey_east',    x: canalCenterX(-240.0) + canalHalfWidth(-240.0) + 8.5, z: -240.0, district: 'canal' },
      { id: 'bridge_abbey',        x: canalCenterX(-240.0), z: -240.0, district: 'bridge' },
      { id: 'canal_abbey_west',    x: canalCenterX(-240.0) - canalHalfWidth(-240.0) - 8.5, z: -240.0, district: 'canal' },
      { id: 'canal_east_55',       x: canalCenterX(55.0) + canalHalfWidth(55.0) + 3.4, z: 55.0, district: 'canal' },
      { id: 'canal_mid_east',      x: canalCenterX(100.0) + canalHalfWidth(100.0) + 3.4, z: 100.0, district: 'canal' },
      { id: 'canal_east_138',      x: canalCenterX(138.0) + canalHalfWidth(138.0) + 3.4, z: 138.0, district: 'canal' },
      { id: 'canal_south_east_qn', x: canalCenterX(157.0) + canalHalfWidth(157.0) + 3.4, z: 157.0, district: 'canal' },
      { id: 'canal_south_east_n',  x: canalCenterX(170.0) + canalHalfWidth(170.0) + 10.0, z: 159.0, district: 'canal' },
      { id: 'canal_south_east',    x: canalCenterX(170.0) + canalHalfWidth(170.0) + 8.5, z: 170.0, district: 'canal' },
      { id: 'bridge_south',        x: canalCenterX(170.0), z: 170.0, district: 'bridge' },
      { id: 'canal_south_west',    x: canalCenterX(170.0) - canalHalfWidth(170.0) - 8.5, z: 170.0, district: 'canal' },
      { id: 'canal_south_west_n',  x: canalCenterX(170.0) - canalHalfWidth(170.0) - 10.0, z: 159.0, district: 'canal' },
      { id: 'canal_south_west_qn', x: canalCenterX(157.0) - canalHalfWidth(157.0) - 3.4, z: 157.0, district: 'canal' },
      { id: 'canal_west_125',      x: canalCenterX(125.0) - canalHalfWidth(125.0) - 3.4, z: 125.0, district: 'canal' },
      { id: 'canal_west_90',       x: canalCenterX(90.0) - canalHalfWidth(90.0) - 3.4, z: 90.0, district: 'canal' },
      { id: 'canal_west_55',       x: canalCenterX(55.0) - canalHalfWidth(55.0) - 3.4, z: 55.0, district: 'canal' },
      { id: 'conservatory_gate',   x: -50.0, z: -236.0, district: 'conservatory' },
      { id: 'conservatory_front',  x: -50.0, z: -251.0, district: 'conservatory' },
      { id: 'abbey_approach',      x: -246.0, z: -210.0, district: 'abbey' },
      { id: 'abbey_asylum_apron',  x: -268.0, z: -214.0, district: 'abbey' },
      { id: 'abbey_courtyard',     x: -277.5, z: -210.0, district: 'abbey' },
      { id: 'old_abbey',           x: -288.0, z: -210.0, district: 'abbey' },
      { id: 'harbor_esplanade',    x: -248.0, z: 285.0, district: 'harbor' },
      { id: 'harbor_wharf',        x: -212.0, z: 313.0, district: 'harbor' },
      { id: 'harbor_causeway_entry', x: -202.0, z: 318.0, district: 'harbor' },
      { id: 'harbor_lighthouse',   x: -152.0, z: 351.0, district: 'harbor' },
      { id: 'lagoon_east_prom',    x: 88.0, z: 74.0, district: 'woods' },
      { id: 'woods_approach',      x: 152.0, z: 74.0, district: 'woods' },
      { id: 'woods_edge',          x: 165.0, z: 120.0, district: 'woods' },
      { id: 'woods_clearing',      x: 245.0, z: 185.0, district: 'woods' },
      { id: 'via_sacra_base',      x: VIA_SACRA_PTS[0][0], z: VIA_SACRA_PTS[0][2], district: 'viasacra' },
      { id: 'via_sacra_turn1',     x: VIA_SACRA_PTS[1][0], z: VIA_SACRA_PTS[1][2], district: 'viasacra' },
      { id: 'via_sacra_turn2',     x: VIA_SACRA_PTS[2][0], z: VIA_SACRA_PTS[2][2], district: 'viasacra' },
      { id: 'via_sacra_turn3',     x: VIA_SACRA_PTS[3][0], z: VIA_SACRA_PTS[3][2], district: 'viasacra' },
      { id: 'via_sacra_gate',      x: VIA_SACRA_PTS[4][0], z: VIA_SACRA_PTS[4][2], district: 'viasacra' },
      { id: 'cemetery_gate_se',        x: 324.0, z: -303.5, district: 'cemetery' },
      { id: 'cemetery_east_entry',     x: 334.0, z: -312.0, district: 'cemetery' },
      { id: 'cemetery_courtyard_e',    x: 341.0, z: -315.5, district: 'cemetery' },
      { id: 'cemetery_mausoleum_gate', x: 342.0, z: -326.0, district: 'cemetery' },
      { id: 'cemetery_mausoleum_front',x: 353.0, z: -342.0, district: 'cemetery' },
      { id: 'cemetery_summit',     x: 332.0, z: -322.0, district: 'cemetery' },
      // Round 9: North City Gate, Strada Nuova del Nord, Arsenale Vecchio & Santa Chiara Nav Backbone!
      { id: 'city_gate_outer',     x:   0.0, z: -343.0, district: 'city_gate' },
      { id: 'city_gate_arch',      x:   0.0, z: -336.0, district: 'city_gate' },
      { id: 'city_gate_plaza',     x:   0.0, z: -322.0, district: 'city_gate' },
      { id: 'strada_nuova_n',      x:   0.0, z: -292.0, district: 'city_gate' },
      { id: 'strada_nuova_mid',    x:   0.0, z: -255.0, district: 'city_gate' },
      { id: 'strada_nuova_s',      x:   0.0, z: -215.0, district: 'city_gate' },
      { id: 'strada_nuova_south',  x:   0.0, z: -178.0, district: 'north_quarter' },
      { id: 'arsenale_gate',       x: 180.0, z:   20.0, district: 'arsenale' },
      { id: 'arsenale_campo',      x: 202.0, z:   20.0, district: 'arsenale' },
      { id: 'arsenale_east',       x: 222.0, z:   20.0, district: 'arsenale' },
      { id: 'santa_chiara_east',   x: -272.0, z:  -32.0, district: 'santa_chiara' },
      { id: 'santa_chiara_campo',  x: -295.0, z:  -32.0, district: 'santa_chiara' },

      // M2 Expansion: North Terraferma & Northern Grand Canalfront
      { id: 'terraferma_ave_0',    x:    0.0, z: -372.0, district: 'city_gate' },
      { id: 'terraferma_ave_1',    x:    0.0, z: -406.0, district: 'city_gate' },
      { id: 'terraferma_ave_2',    x:    0.0, z: -448.0, district: 'city_gate' },
      { id: 'terraferma_w_cross',  x:  -24.0, z: -406.0, district: 'city_gate' },
      { id: 'terraferma_w_n',      x:  -24.0, z: -396.0, district: 'city_gate' },
      { id: 'terraferma_w_s',      x:  -24.0, z: -438.0, district: 'city_gate' },
      { id: 'terraferma_w_cross2', x:  -24.0, z: -448.0, district: 'city_gate' },
      { id: 'terraferma_e_cross',  x:   24.0, z: -406.0, district: 'city_gate' },
      { id: 'terraferma_e_n',      x:   24.0, z: -396.0, district: 'city_gate' },
      { id: 'terraferma_e_s',      x:   24.0, z: -438.0, district: 'city_gate' },
      { id: 'terraferma_e_cross2', x:   24.0, z: -448.0, district: 'city_gate' },
      { id: 'terraferma_link_w',   x: -102.0, z: -456.0, district: 'city_gate' },
      { id: 'terraferma_quay_mid', x: -184.0, z: -432.0, district: 'city_gate' },
      { id: 'canal_east_n138',     x: canalCenterX(-138.0) + canalHalfWidth(-138.0) + 3.4, z: -138.0, district: 'canal' },
      { id: 'canal_east_n155',     x: canalCenterX(-155.0) + canalHalfWidth(-155.0) + 3.25, z: -155.0, district: 'canal' },
      { id: 'canal_east_n172',     x: canalCenterX(-172.0) + canalHalfWidth(-172.0) + 3.4, z: -172.0, district: 'canal' },
      { id: 'canal_east_n210',     x: canalCenterX(-210.0) + canalHalfWidth(-210.0) + 3.4, z: -210.0, district: 'canal' },
      { id: 'canal_east_n290',     x: canalCenterX(-290.0) + canalHalfWidth(-290.0) + 3.4, z: -290.0, district: 'canal' },
      { id: 'canal_east_n350',     x: canalCenterX(-350.0) + canalHalfWidth(-350.0) + 3.4, z: -350.0, district: 'canal' },
      { id: 'canal_east_n400',     x: canalCenterX(-400.0) + canalHalfWidth(-400.0) + 3.4, z: -400.0, district: 'canal' },
      { id: 'canal_east_n432',     x: canalCenterX(-432.0) + canalHalfWidth(-432.0) + 3.4, z: -432.0, district: 'canal' },
      { id: 'canal_east_n455',     x: canalCenterX(-455.0) + canalHalfWidth(-455.0) + 3.4, z: -455.0, district: 'canal' },
      { id: 'canal_west_n290',     x: canalCenterX(-290.0) - canalHalfWidth(-290.0) - 3.4, z: -290.0, district: 'canal' },
      { id: 'canal_west_n350',     x: canalCenterX(-350.0) - canalHalfWidth(-350.0) - 3.4, z: -350.0, district: 'canal' },
      { id: 'canal_west_n400',     x: canalCenterX(-400.0) - canalHalfWidth(-400.0) - 3.4, z: -400.0, district: 'canal' },
      { id: 'canal_west_n455',     x: canalCenterX(-455.0) - canalHalfWidth(-455.0) - 3.4, z: -455.0, district: 'canal' },
      { id: 'mendicanti_fond_e',   x: -173.2, z: -149.8, district: 'west_bank' },
      { id: 'mendicanti_fond_mid', x: -194.2, z: -149.8, district: 'west_bank' },

      // M2 Expansion: East Arsenale Nuovo & San Pietro Quarter
      { id: 'arsenale_pass_s',     x: 222.0, z:  30.0, district: 'arsenale' },
      { id: 'arsenale_pass',       x: 244.0, z:  30.0, district: 'arsenale' },
      { id: 'arsenale_nuovo_gate', x: 278.0, z:  28.0, district: 'arsenale' },
      { id: 'arsenale_nuovo_st_w', x: 278.0, z: -24.0, district: 'arsenale' },
      { id: 'arsenale_nuovo_st_m', x: 336.0, z: -24.0, district: 'arsenale' },
      { id: 'arsenale_sp5_n',      x: 356.0, z: -24.0, district: 'arsenale' },
      { id: 'arsenale_nuovo_st_e', x: 376.0, z: -24.0, district: 'arsenale' },
      { id: 'arsenale_sp5_s',      x: 356.0, z:  26.0, district: 'arsenale' },
      { id: 'san_pietro_campo_w',  x: 292.0, z:  26.0, district: 'arsenale' },
      { id: 'san_pietro_campo_m',  x: 342.0, z:  26.0, district: 'arsenale' },
      { id: 'san_pietro_mask_alley_e', x: 360.0, z: 48.0, district: 'arsenale' },
      { id: 'san_pietro_campo_e',  x: 374.0, z:  26.0, district: 'arsenale' },
      { id: 'san_pietro_south_w',  x: 284.0, z:  70.0, district: 'arsenale' },
      { id: 'san_pietro_south_m',  x: 348.0, z:  70.0, district: 'arsenale' },
      { id: 'san_pietro_south_e',  x: 372.0, z:  70.0, district: 'arsenale' },

      // M2 Expansion: West Santa Chiara, San Polo & Docklands
      { id: 'santa_chiara_link',   x: -264.0, z: -18.0, district: 'santa_chiara' },
      { id: 'santa_chiara_bypass', x: -302.0, z: -24.0, district: 'santa_chiara' },
      { id: 'santa_chiara_cross',  x: -322.0, z: -24.0, district: 'santa_chiara' },
      { id: 'santa_chiara_w_ave1', x: -368.0, z: -96.0, district: 'santa_chiara' },
      { id: 'santa_chiara_w_ave2', x: -368.0, z: -54.0, district: 'santa_chiara' },
      { id: 'santa_chiara_w_ave3', x: -368.0, z: -12.0, district: 'santa_chiara' },
      { id: 'santa_chiara_w_ave4', x: -368.0, z:  32.0, district: 'santa_chiara' },
      { id: 'santa_chiara_w_ave5', x: -368.0, z:  76.0, district: 'santa_chiara' },
      { id: 'san_polo_n',          x: -292.0, z:  32.0, district: 'santa_chiara' },
      { id: 'san_polo_e_n',        x: -322.0, z:  68.0, district: 'santa_chiara' },
      { id: 'san_polo_e_s',        x: -322.0, z: 116.0, district: 'santa_chiara' },
      { id: 'docklands_pass_ne',   x: -248.0, z: 256.0, district: 'docklands' },
      { id: 'docklands_pass_e',    x: -268.0, z: 256.0, district: 'docklands' },
      { id: 'docklands_harbor_st', x: -334.0, z: 256.0, district: 'docklands' },
      { id: 'docklands_corner',    x: -380.0, z: 252.0, district: 'docklands' },
      { id: 'docklands_w_s',       x: -380.0, z: 214.0, district: 'docklands' },
      { id: 'docklands_w_n',       x: -380.0, z: 176.0, district: 'docklands' },
      { id: 'docklands_w_link',    x: -376.0, z: 126.0, district: 'docklands' },

      // M2 Expansion: SE Lido Promenade & NW Abbey Cloister Row
      { id: 'lido_west_cafe',      x:  143.0, z: 116.0, district: 'woods' },
      { id: 'lido_west_walk',      x:  150.0, z: 196.0, district: 'woods' },
      { id: 'lido_south_w',        x:  176.0, z: 268.0, district: 'woods' },
      { id: 'lido_south_1',        x:  220.0, z: 268.0, district: 'woods' },
      { id: 'lido_south_2',        x:  268.0, z: 268.0, district: 'woods' },
      { id: 'lido_south_e',        x:  316.0, z: 268.0, district: 'woods' },
      { id: 'lido_east_botanica',  x:  318.0, z: 176.0, district: 'woods' },
      { id: 'lido_east_link',      x:  350.0, z: 116.0, district: 'woods' },
      { id: 'abbey_cloister_ne',   x: -246.0, z: -260.0, district: 'abbey' },
      { id: 'abbey_cloister_n',    x: -342.0, z: -260.0, district: 'abbey' },
      { id: 'abbey_cloister_1',    x: -342.0, z: -244.0, district: 'abbey' },
      { id: 'abbey_cloister_2',    x: -342.0, z: -214.0, district: 'abbey' },
      { id: 'abbey_cloister_3',    x: -342.0, z: -184.0, district: 'abbey' },
      { id: 'abbey_cloister_s',    x: -342.0, z: -152.0, district: 'abbey' },
      { id: 'abbey_cloister_sw',   x: -374.0, z: -152.0, district: 'abbey' },
      { id: 'abbey_cloister_w',    x: -374.0, z: -214.0, district: 'abbey' }
    ];
    const nodes = rawNodes.map(n => ({
      id: n.id,
      x: n.x,
      y: getWalkableHeight(n.x, n.z),
      z: n.z,
      district: n.district
    }));
    const edges = [
      ['piazza_center', 'piazza_south'],
      ['piazza_center', 'piazza_north'],
      ['piazza_center', 'piazza_west'],
      ['piazza_center', 'piazza_east'],
      ['piazza_west', 'piazza_west_alley'],
      ['piazza_west_alley', 'canal_main_east'],
      ['canal_main_east', 'bridge_main'],
      ['bridge_main', 'canal_main_west'],
      ['piazza_north', 'piazza_nw_corner'],
      ['piazza_nw_corner', 'canal_north_lane'],
      ['canal_north_lane', 'conservatory_approach'],
      ['conservatory_approach', 'conservatory_gate'],
      ['canal_north_lane', 'canal_north_east'],
      ['canal_north_east', 'canal_north_east_s'],
      ['canal_north_east_s', 'canal_north_east_qs'],
      ['canal_north_east_qs', 'canal_east_n40'],
      ['canal_east_n40', 'canal_main_east_qn'],
      ['canal_main_east_qn', 'canal_main_east_n'],
      ['canal_main_east_n', 'canal_main_east'],
      ['canal_north_east', 'bridge_north'],
      ['bridge_north', 'canal_north_west'],
      ['canal_north_west', 'canal_north_west_s'],
      ['canal_north_west_s', 'canal_north_west_qs'],
      ['canal_north_west_qs', 'canal_west_n40'],
      ['canal_west_n40', 'canal_main_west_qn'],
      ['canal_main_west_qn', 'canal_main_west_n'],
      ['canal_main_west_n', 'canal_main_west'],
      ['canal_north_west', 'canal_north_west_n'],
      ['canal_north_west_n', 'canal_north_west_qn'],
      ['canal_north_west_qn', 'canal_west_n155'],
      ['canal_west_n155', 'canal_west_n205'],
      ['canal_west_n205', 'canal_abbey_west_qs'],
      ['canal_abbey_west_qs', 'canal_abbey_west_s'],
      ['canal_abbey_west_s', 'canal_abbey_west'],
      ['conservatory_gate', 'conservatory_front'],
      ['conservatory_gate', 'canal_abbey_east'],
      ['canal_abbey_east', 'bridge_abbey'],
      ['bridge_abbey', 'canal_abbey_west'],
      ['canal_abbey_west', 'abbey_approach'],
      ['abbey_approach', 'abbey_asylum_apron'],
      ['abbey_asylum_apron', 'abbey_courtyard'],
      ['abbey_asylum_apron', 'old_abbey'],
      ['abbey_approach', 'abbey_courtyard'],
      ['canal_main_east', 'canal_main_east_s'],
      ['canal_main_east_s', 'canal_main_east_qs'],
      ['canal_main_east_qs', 'canal_east_55'],
      ['canal_east_55', 'canal_mid_east'],
      ['canal_mid_east', 'canal_east_138'],
      ['canal_east_138', 'canal_south_east_qn'],
      ['canal_south_east_qn', 'canal_south_east_n'],
      ['canal_south_east_n', 'canal_south_east'],
      ['canal_south_east', 'bridge_south'],
      ['bridge_south', 'canal_south_west'],
      ['canal_main_west', 'canal_main_west_s'],
      ['canal_main_west_s', 'canal_main_west_qs'],
      ['canal_main_west_qs', 'canal_west_55'],
      ['canal_west_55', 'canal_west_90'],
      ['canal_west_90', 'canal_west_125'],
      ['canal_west_125', 'canal_south_west_qn'],
      ['canal_south_west_qn', 'canal_south_west_n'],
      ['canal_south_west_n', 'canal_south_west'],
      ['canal_south_west', 'harbor_esplanade'],
      ['harbor_esplanade', 'harbor_wharf'],
      ['harbor_wharf', 'harbor_causeway_entry'],
      ['harbor_causeway_entry', 'harbor_lighthouse'],
      ['piazza_south', 'piazza_se_exit'],
      ['piazza_east', 'piazza_se_exit'],
      ['piazza_se_exit', 'lagoon_east_prom'],
      ['lagoon_east_prom', 'woods_approach'],
      ['woods_approach', 'woods_edge'],
      ['woods_edge', 'woods_clearing'],
      ['piazza_north', 'piazza_ne_exit'],
      ['piazza_east', 'piazza_ne_exit'],
      ['piazza_ne_exit', 'chopin_gate_west'],
      ['chopin_gate_west', 'chopin_approach'],
      ['chopin_approach', 'chopin_rotunda'],
      ['chopin_rotunda', 'via_sacra_base'],
      ['via_sacra_base', 'via_sacra_turn1'],
      ['via_sacra_turn1', 'via_sacra_turn2'],
      ['via_sacra_turn2', 'via_sacra_turn3'],
      ['via_sacra_turn3', 'via_sacra_gate'],
      ['via_sacra_gate', 'cemetery_gate_se'],
      ['cemetery_gate_se', 'cemetery_east_entry'],
      ['cemetery_east_entry', 'cemetery_courtyard_e'],
      ['cemetery_courtyard_e', 'cemetery_mausoleum_gate'],
      ['cemetery_mausoleum_gate', 'cemetery_mausoleum_front'],
      ['cemetery_mausoleum_gate', 'cemetery_summit'],
      ['city_gate_outer', 'city_gate_arch'],
      ['city_gate_arch', 'city_gate_plaza'],
      ['city_gate_plaza', 'strada_nuova_n'],
      ['strada_nuova_n', 'strada_nuova_mid'],
      ['strada_nuova_mid', 'strada_nuova_s'],
      ['strada_nuova_s', 'strada_nuova_south'],
      ['strada_nuova_s', 'conservatory_gate'],
      ['strada_nuova_south', 'conservatory_approach'],
      ['arsenale_gate', 'arsenale_campo'],
      ['arsenale_campo', 'arsenale_east'],
      ['woods_approach', 'arsenale_gate'],
      ['santa_chiara_east', 'santa_chiara_campo'],

      // M2 Expansion: North Terraferma & Northern Canalfront
      ['city_gate_outer', 'terraferma_ave_0'],
      ['terraferma_ave_0', 'terraferma_ave_1'],
      ['terraferma_ave_1', 'terraferma_ave_2'],
      ['terraferma_ave_1', 'terraferma_w_cross'],
      ['terraferma_w_cross', 'terraferma_w_n'],
      ['terraferma_w_cross', 'terraferma_w_cross2'],
      ['terraferma_ave_2', 'terraferma_w_cross2'],
      ['terraferma_w_cross2', 'terraferma_w_s'],
      ['terraferma_ave_1', 'terraferma_e_cross'],
      ['terraferma_e_cross', 'terraferma_e_n'],
      ['terraferma_e_cross', 'terraferma_e_cross2'],
      ['terraferma_ave_2', 'terraferma_e_cross2'],
      ['terraferma_e_cross2', 'terraferma_e_s'],
      ['terraferma_w_n', 'terraferma_w_s'],
      ['terraferma_w_cross2', 'terraferma_link_w'],
      ['terraferma_link_w', 'terraferma_quay_mid'],
      ['terraferma_quay_mid', 'canal_east_n432'],
      ['canal_north_east', 'canal_east_n138'],
      ['canal_east_n138', 'canal_east_n155'],
      ['canal_east_n155', 'canal_east_n172'],
      ['canal_east_n172', 'canal_east_n210'],
      ['canal_east_n210', 'canal_abbey_east'],
      ['canal_abbey_east', 'canal_east_n290'],
      ['canal_east_n290', 'canal_east_n350'],
      ['canal_east_n350', 'canal_east_n400'],
      ['canal_east_n400', 'canal_east_n432'],
      ['canal_east_n432', 'canal_east_n455'],
      ['canal_abbey_west', 'canal_west_n290'],
      ['canal_west_n290', 'canal_west_n350'],
      ['canal_west_n350', 'canal_west_n400'],
      ['canal_west_n400', 'canal_west_n455'],
      ['mendicanti_fond_e', 'mendicanti_fond_mid'],

      // M2 Expansion: East Arsenale Nuovo & San Pietro
      ['arsenale_east', 'arsenale_pass_s'],
      ['arsenale_pass_s', 'arsenale_pass'],
      ['arsenale_pass', 'arsenale_nuovo_gate'],
      ['arsenale_nuovo_gate', 'arsenale_nuovo_st_w'],
      ['arsenale_nuovo_st_w', 'arsenale_nuovo_st_m'],
      ['arsenale_nuovo_st_m', 'arsenale_sp5_n'],
      ['arsenale_sp5_n', 'arsenale_nuovo_st_e'],
      ['arsenale_sp5_n', 'arsenale_sp5_s'],
      ['arsenale_sp5_s', 'san_pietro_campo_m'],
      ['arsenale_nuovo_gate', 'san_pietro_campo_w'],
      ['san_pietro_campo_w', 'san_pietro_campo_m'],
      ['san_pietro_campo_m', 'san_pietro_campo_e'],
      ['san_pietro_campo_w', 'san_pietro_south_w'],
      ['san_pietro_south_w', 'san_pietro_south_m'],
      ['san_pietro_campo_m', 'san_pietro_mask_alley_e'],
      ['san_pietro_mask_alley_e', 'san_pietro_south_m'],
      ['san_pietro_campo_e', 'san_pietro_south_e'],
      ['san_pietro_south_m', 'san_pietro_south_e'],

      // M2 Expansion: West Santa Chiara, San Polo & Docklands
      ['canal_main_west', 'santa_chiara_link'],
      ['santa_chiara_link', 'santa_chiara_east'],
      ['santa_chiara_east', 'santa_chiara_bypass'],
      ['santa_chiara_bypass', 'santa_chiara_cross'],
      ['santa_chiara_cross', 'santa_chiara_w_ave2'],
      ['santa_chiara_w_ave1', 'santa_chiara_w_ave2'],
      ['santa_chiara_w_ave2', 'santa_chiara_w_ave3'],
      ['santa_chiara_w_ave3', 'santa_chiara_w_ave4'],
      ['santa_chiara_w_ave4', 'santa_chiara_w_ave5'],
      ['santa_chiara_east', 'san_polo_n'],
      ['san_polo_n', 'san_polo_e_n'],
      ['san_polo_e_n', 'san_polo_e_s'],
      ['san_polo_e_n', 'santa_chiara_w_ave5'],
      ['harbor_esplanade', 'docklands_pass_ne'],
      ['docklands_pass_ne', 'docklands_pass_e'],
      ['docklands_pass_e', 'docklands_harbor_st'],
      ['docklands_harbor_st', 'docklands_corner'],
      ['docklands_corner', 'docklands_w_s'],
      ['docklands_w_s', 'docklands_w_n'],
      ['docklands_w_n', 'docklands_w_link'],
      ['docklands_w_link', 'santa_chiara_w_ave5'],

      // M2 Expansion: SE Lido Promenade & NW Abbey Cloister Row
      ['woods_approach', 'lido_west_cafe'],
      ['lido_west_cafe', 'lido_west_walk'],
      ['lido_west_walk', 'lido_south_w'],
      ['lido_south_w', 'lido_south_1'],
      ['lido_south_1', 'lido_south_2'],
      ['lido_south_2', 'lido_south_e'],
      ['lido_south_e', 'lido_east_botanica'],
      ['lido_east_botanica', 'lido_east_link'],
      ['lido_east_link', 'san_pietro_south_m'],
      ['abbey_approach', 'abbey_cloister_ne'],
      ['abbey_cloister_ne', 'abbey_cloister_n'],
      ['abbey_cloister_n', 'abbey_cloister_1'],
      ['abbey_cloister_1', 'abbey_cloister_2'],
      ['abbey_cloister_2', 'abbey_cloister_3'],
      ['abbey_cloister_3', 'abbey_cloister_s'],
      ['abbey_cloister_s', 'abbey_approach'],
      ['abbey_cloister_s', 'abbey_cloister_sw'],
      ['abbey_cloister_sw', 'abbey_cloister_w']
    ];
    return { nodes, edges };
  })();

  NS.CAST_ANCHORS = (function () {
    const byId = {};
    for (let i = 0; i < BUILDINGS.length; i++) byId[BUILDINGS[i].id] = BUILDINGS[i];
    const mkIndoor = (id, name, role, locationLabel, bId, lx, lz, yawLocal) => {
      const b = byId[bId];
      const w = buildingLocalToWorld(b, lx, 0, lz);
      const t = buildingLocalToWorld(b, lx + Math.sin(yawLocal), 0, lz - Math.cos(yawLocal));
      const yaw = Math.atan2(t[0] - w[0], -(t[2] - w[2]));
      return {
        id, name, role, locationLabel,
        indoor: true, buildingId: bId,
        x: w[0], y: b.floorY, z: w[2], yaw, floorOffset: 0.0
      };
    };
    return {
      conductor: mkIndoor('conductor', '夜车车长', '午夜有轨电车司乘长', '港口电车站候车厅', 'tram_station', 1.6, -0.4, Math.PI),
      librarian: mkIndoor('librarian', '旧城图书管理员', '肖邦手稿守护者', '月影主广场东侧图书馆', 'palazzo_3', 0.0, -1.6, Math.PI),
      florist: mkIndoor('florist', '白玫瑰花匠', '十一月花语女主人', '月影主广场白玫瑰花店', 'palazzo_4', 1.2, -1.2, Math.PI),
      watchmaker: mkIndoor('watchmaker', '钟楼老钟表匠', '停摆钟表匠', '月影钟楼底层工坊', 'campanile', 0.0, -1.4, Math.PI),
      gondolier: {
        id: 'gondolier', name: '夜航黑木窄舟船夫', role: '黯潮运河摆渡人', locationLabel: '黯潮运河西岸码头',
        indoor: false, buildingId: null,
        x: GONDOLA_DOCK.quayX, y: QUAY_Y, z: GONDOLA_DOCK.z + 1.2, yaw: Math.PI * 0.5, floorOffset: 0.0
      },
      lighthouse_keeper: mkIndoor('lighthouse_keeper', '老守塔人', '防波堤守灯人', '港口防波堤石灯塔', 'lighthouse', 0.4, -0.8, Math.PI),
      cemetery_keeper: {
        id: 'cemetery_keeper', name: '山顶墓园守墓人', role: '哀悼石天使祭台看护者', locationLabel: '东北山顶墓园天使纪念碑',
        indoor: false, buildingId: null,
        x: 329.5, y: getWalkableHeight(329.5, -321.5), z: -321.5, yaw: 0.78, floorOffset: 0.0
      },
      cathedral_priest: mkIndoor('cathedral_priest', '圣诺克大教堂神父', '哥特圣殿祷告者', '圣诺克大教堂中殿', 'cathedral', 0.0, -9.5, Math.PI),
      gate_captain: {
        id: 'gate_captain', name: '洛伦佐', role: '北境城门守夜卫队长', locationLabel: '北境城门值守哨卡',
        indoor: false, buildingId: null,
        x: -4.2, y: 0.28, z: -321.5, yaw: 1.15, floorOffset: 0.0
      },
      mask_artisan: mkIndoor('mask_artisan', '索菲娅', '诺克维亚假面雕刻师', '水巷假面工坊', 'mask_atelier', 0.4, -0.6, Math.PI)
    };
  })();

  NS.WALKER_LOOPS = [
    {
      id: 'walker_piazza_center',
      district: 'piazza',
      walkSpeed: 1.55,
      waypoints: [[-22.0, 46.0], [22.0, 46.0], [22.0, -28.0], [-22.0, -28.0]]
    },
    {
      id: 'walker_piazza_west_portico',
      district: 'piazza',
      walkSpeed: 1.45,
      waypoints: [[-52.2, 54.0], [-52.2, 10.0], [-52.2, -34.0], [-48.2, -34.0], [-48.2, 54.0]]
    },
    {
      id: 'walker_piazza_east_portico',
      district: 'piazza',
      walkSpeed: 1.45,
      waypoints: [[52.2, -34.0], [52.2, 10.0], [52.2, 54.0], [48.2, 54.0], [48.2, -34.0]]
    },
    {
      id: 'walker_canal_east_quay',
      district: 'canal',
      walkSpeed: 1.50,
      waypoints: [
        [canalCenterX(-110) + canalHalfWidth(-110) + 3.2, -110.0],
        [canalCenterX( -30) + canalHalfWidth( -30) + 3.2,  -30.0],
        [canalCenterX(  70) + canalHalfWidth(  70) + 3.2,   70.0],
        [canalCenterX(  10) + canalHalfWidth(  10) + 3.2,   10.0]
      ]
    },
    {
      id: 'walker_canal_west_quay',
      district: 'canal',
      walkSpeed: 1.50,
      waypoints: [
        [canalCenterX( 130) - canalHalfWidth( 130) - 3.2,  130.0],
        [canalCenterX(  40) - canalHalfWidth(  40) - 3.2,   40.0],
        [canalCenterX( -60) - canalHalfWidth( -60) - 3.2,  -60.0],
        [canalCenterX(  10) - canalHalfWidth(  10) - 3.2,   10.0]
      ]
    },
    {
      id: 'walker_chopin_rotunda',
      district: 'chopin',
      walkSpeed: 1.35,
      waypoints: [[140.0, -76.5], [148.5, -74.5], [140.0, -72.5], [131.5, -74.5]]
    },
    {
      id: 'walker_conservatory_gardens',
      district: 'conservatory',
      walkSpeed: 1.40,
      waypoints: [[-50.0, -248.0], [-43.5, -245.5], [-50.0, -242.0], [-56.5, -245.5]]
    },
    {
      id: 'walker_abbey_courtyard',
      district: 'abbey',
      walkSpeed: 1.35,
      waypoints: [[-276.0, -204.0], [-290.0, -204.0], [-290.0, -216.0], [-276.0, -216.0]]
    },
    {
      id: 'walker_harbor_esplanade',
      district: 'harbor',
      walkSpeed: 1.50,
      waypoints: [[-244.0, 272.0], [-244.0, 314.0], [-212.0, 314.0], [-238.0, 290.0]]
    },
    {
      id: 'walker_whispering_forest',
      district: 'woods',
      walkSpeed: 1.40,
      waypoints: [[232.0, 174.0], [258.0, 174.0], [258.0, 198.0], [232.0, 198.0]]
    }
  ];

  NS.KILLER_PATROL_ROUTES = {
    1: [
      { x: -36.0, y: getWalkableHeight(-36.0, -98.0), z: -98.0 },
      { x: canalCenterX(-80.0) + canalHalfWidth(-80.0) + 5.5, y: QUAY_Y, z: -80.0 },
      { x: canalCenterX(-80.0), y: getWalkableHeight(canalCenterX(-80.0), -80.0), z: -80.0 },
      { x: canalCenterX(-80.0) - canalHalfWidth(-80.0) - 5.5, y: QUAY_Y, z: -80.0 },
      { x: canalCenterX(-40.0) - canalHalfWidth(-40.0) - 3.5, y: QUAY_Y, z: -40.0 },
      { x: canalCenterX(10.0) - canalHalfWidth(10.0) - 5.5, y: QUAY_Y, z: 10.0 },
      { x: canalCenterX(10.0), y: getWalkableHeight(canalCenterX(10.0), 10.0), z: 10.0 },
      { x: canalCenterX(10.0) + canalHalfWidth(10.0) + 5.5, y: QUAY_Y, z: 10.0 },
      { x: -82.0, y: getWalkableHeight(-82.0, 21.0), z: 21.0 },
      { x: -44.0, y: getWalkableHeight(-44.0, 21.0), z: 21.0 },
      { x: -46.0, y: 0.0, z: -42.0 }
    ],
    2: [
      { x: 95.0, y: getWalkableHeight(95.0, -125.0), z: -125.0 },
      { x: 118.0, y: getWalkableHeight(118.0, -92.0), z: -92.0 },
      { x: -24.0, y: getWalkableHeight(-24.0, -165.0), z: -165.0 },
      { x: -50.0, y: getWalkableHeight(-50.0, -242.0), z: -242.0 }
    ],
    3: [
      { x: -250.0, y: getWalkableHeight(-250.0, -175.0), z: -175.0 },
      { x: -283.0, y: getWalkableHeight(-283.0, -210.0), z: -210.0 },
      { x: canalCenterX(-240.0) - canalHalfWidth(-240.0) - 5.5, y: QUAY_Y, z: -240.0 },
      { x: canalCenterX(-240.0), y: getWalkableHeight(canalCenterX(-240.0), -240.0), z: -240.0 },
      { x: canalCenterX(-240.0) - canalHalfWidth(-240.0) - 5.5, y: QUAY_Y, z: -240.0 },
      { x: canalCenterX(-205.0) - canalHalfWidth(-205.0) - 3.4, y: QUAY_Y, z: -205.0 },
      { x: canalCenterX(-155.0) - canalHalfWidth(-155.0) - 3.4, y: QUAY_Y, z: -155.0 },
      { x: canalCenterX(-80.0) - canalHalfWidth(-80.0) - 5.5, y: QUAY_Y, z: -80.0 },
      { x: canalCenterX(-40.0) - canalHalfWidth(-40.0) - 3.4, y: QUAY_Y, z: -40.0 },
      { x: canalCenterX(10.0) - canalHalfWidth(10.0) - 5.5, y: QUAY_Y, z: 10.0 },
      { x: canalCenterX(90.0) - canalHalfWidth(90.0) - 3.4, y: QUAY_Y, z: 90.0 },
      { x: canalCenterX(170.0) - canalHalfWidth(170.0) - 5.5, y: QUAY_Y, z: 170.0 },
      { x: -248.0, y: getWalkableHeight(-248.0, 260.0), z: 260.0 },
      { x: canalCenterX(170.0) - canalHalfWidth(170.0) - 5.5, y: QUAY_Y, z: 170.0 },
      { x: canalCenterX(90.0) - canalHalfWidth(90.0) - 3.4, y: QUAY_Y, z: 90.0 },
      { x: canalCenterX(10.0) - canalHalfWidth(10.0) - 5.5, y: QUAY_Y, z: 10.0 },
      { x: canalCenterX(-40.0) - canalHalfWidth(-40.0) - 3.4, y: QUAY_Y, z: -40.0 },
      { x: canalCenterX(-80.0) - canalHalfWidth(-80.0) - 5.5, y: QUAY_Y, z: -80.0 },
      { x: canalCenterX(-155.0) - canalHalfWidth(-155.0) - 3.4, y: QUAY_Y, z: -155.0 },
      { x: canalCenterX(-205.0) - canalHalfWidth(-205.0) - 3.4, y: QUAY_Y, z: -205.0 },
      { x: canalCenterX(-240.0) - canalHalfWidth(-240.0) - 5.5, y: QUAY_Y, z: -240.0 }
    ],
    4: [
      { x: 215.0, y: getWalkableHeight(215.0, 165.0), z: 165.0 },
      { x: 152.0, y: getWalkableHeight(152.0, 74.0), z: 74.0 },
      { x: 88.0, y: getWalkableHeight(88.0, 74.0), z: 74.0 },
      { x: 46.0, y: getWalkableHeight(46.0, 66.0), z: 66.0 },
      { x: 0.0, y: getWalkableHeight(0.0, 66.0), z: 66.0 },
      { x: -44.0, y: getWalkableHeight(-44.0, 21.0), z: 21.0 },
      { x: -82.0, y: getWalkableHeight(-82.0, 21.0), z: 21.0 },
      { x: canalCenterX(10.0) + canalHalfWidth(10.0) + 5.5, y: QUAY_Y, z: 10.0 },
      { x: canalCenterX(55.0) + canalHalfWidth(55.0) + 3.4, y: QUAY_Y, z: 55.0 },
      { x: canalCenterX(100.0) + canalHalfWidth(100.0) + 3.4, y: QUAY_Y, z: 100.0 },
      { x: canalCenterX(138.0) + canalHalfWidth(138.0) + 3.4, y: QUAY_Y, z: 138.0 },
      { x: canalCenterX(170.0) + canalHalfWidth(170.0) + 5.5, y: QUAY_Y, z: 170.0 },
      { x: canalCenterX(170.0), y: getWalkableHeight(canalCenterX(170.0), 170.0), z: 170.0 },
      { x: canalCenterX(170.0) - canalHalfWidth(170.0) - 5.5, y: QUAY_Y, z: 170.0 },
      { x: -248.0, y: getWalkableHeight(-248.0, 285.0), z: 285.0 },
      { x: -212.0, y: 0.34, z: 313.0 },
      { x: -248.0, y: getWalkableHeight(-248.0, 285.0), z: 285.0 },
      { x: canalCenterX(170.0) - canalHalfWidth(170.0) - 5.5, y: QUAY_Y, z: 170.0 },
      { x: canalCenterX(170.0), y: getWalkableHeight(canalCenterX(170.0), 170.0), z: 170.0 },
      { x: canalCenterX(170.0) + canalHalfWidth(170.0) + 5.5, y: QUAY_Y, z: 170.0 },
      { x: canalCenterX(138.0) + canalHalfWidth(138.0) + 3.4, y: QUAY_Y, z: 138.0 },
      { x: canalCenterX(100.0) + canalHalfWidth(100.0) + 3.4, y: QUAY_Y, z: 100.0 },
      { x: canalCenterX(55.0) + canalHalfWidth(55.0) + 3.4, y: QUAY_Y, z: 55.0 },
      { x: canalCenterX(10.0) + canalHalfWidth(10.0) + 5.5, y: QUAY_Y, z: 10.0 },
      { x: -82.0, y: getWalkableHeight(-82.0, 21.0), z: 21.0 },
      { x: -44.0, y: getWalkableHeight(-44.0, 21.0), z: 21.0 },
      { x: 0.0, y: getWalkableHeight(0.0, 66.0), z: 66.0 },
      { x: 46.0, y: getWalkableHeight(46.0, 66.0), z: 66.0 },
      { x: 88.0, y: getWalkableHeight(88.0, 74.0), z: 74.0 },
      { x: 152.0, y: getWalkableHeight(152.0, 74.0), z: 74.0 }
    ],
    5: [
      { x: VIA_SACRA_PTS[1][0], y: VIA_SACRA_PTS[1][1], z: VIA_SACRA_PTS[1][2] },
      { x: VIA_SACRA_PTS[2][0], y: VIA_SACRA_PTS[2][1], z: VIA_SACRA_PTS[2][2] },
      { x: VIA_SACRA_PTS[3][0], y: VIA_SACRA_PTS[3][1], z: VIA_SACRA_PTS[3][2] },
      { x: VIA_SACRA_PTS[4][0], y: VIA_SACRA_PTS[4][1], z: VIA_SACRA_PTS[4][2] },
      { x: VIA_SACRA_PTS[3][0], y: VIA_SACRA_PTS[3][1], z: VIA_SACRA_PTS[3][2] },
      { x: VIA_SACRA_PTS[2][0], y: VIA_SACRA_PTS[2][1], z: VIA_SACRA_PTS[2][2] }
    ]
  };

  NS.CHAPTER_CHECKPOINTS = {
    1: { x: 0.0, y: 0.28, z: -324.0, yaw: 0.0 },
    2: { x: 0.0, y: getWalkableHeight(0.0, 42.0), z: 42.0, yaw: 0.0 },
    3: { x: -87.6, y: QUAY_Y, z: -37.7, yaw: Math.PI },
    4: { x: -50.0, y: getWalkableHeight(-50.0, -236.0), z: -236.0, yaw: 0.0 },
    5: { x: -246.0, y: getWalkableHeight(-246.0, -210.0), z: -210.0, yaw: -Math.PI * 0.5 },
    6: { x: 0.0, y: getWalkableHeight(0.0, 62.0), z: 62.0, yaw: Math.PI * 0.5 },
    7: { x: VIA_SACRA_PTS[0][0], y: VIA_SACRA_PTS[0][1], z: VIA_SACRA_PTS[0][2], yaw: -2.4 }
  };

  NS.SEAT_ANCHORS = NS.SEAT_ANCHORS || [];
  NS.HIDING_SPOT_ANCHORS = NS.HIDING_SPOT_ANCHORS || [];
  NS.PROP_ANCHORS = NS.PROP_ANCHORS || [];
  NS.ALLEY_SPOTS = NS.ALLEY_SPOTS || [
    { id: 'city_gate',    name: '北境城门值守哨卡',     x:   0.0, y: 0.28, z: -318.0, yaw: 0.0, pitch: 0.06, district: 'city_gate' },
    { id: 'venice_rio',   name: '诺克维亚水巷与低语石桥', x: -95.6, y: getWalkableHeight(-95.6, -37.7), z: -37.7, yaw: 1.24, pitch: 0.04, district: 'west_old_town' },
    { id: 'alley_sighs',  name: '阴暗暗巷与低语石桥',   x: -90.0, y: getWalkableHeight(-90.0, -92.0), z: -92.0, yaw: 0.0,  pitch: 0.10, district: 'canal_north' },
    { id: 'dark_alley',   name: '黑河幽深拱廊迷巷',     x: -81.3, y: getWalkableHeight(-81.3,  -6.5), z:  -6.5, yaw: 0.0,  pitch: 0.05, district: 'west_old_town' },
    { id: 'sottoportego', name: '拱廊石窟暗道',         x: -89.5, y: getWalkableHeight(-89.5, -125.0), z: -125.0, yaw: 0.0, pitch: 0.04, district: 'canal_north' }
  ];
  NS.TRASH_BIN_ANCHORS = NS.TRASH_BIN_ANCHORS || [];

  NS.buildStaticWorld = function buildStaticWorld() {
    _EXTERIOR_SEAT_ANCHORS.length = 0;
    _EXTERIOR_HIDING_ANCHORS.length = 0;
    _EXTERIOR_PROP_ANCHORS.length = 0;

    const worldMb = new MeshBuilder(1350000);
    const glassMb = new MeshBuilder(18000);
    const lights = [];
    const colliders = [];
    const wallColliders = [];
    const obbColliders = [];
    const ravenPerches = [];
    const volumetricCones = [];
    const fireEmitters = [];
    const eaveDripSpans = [];

    const terrainVerts = buildTerrainMesh();
    buildCathedralAndCampanile(worldMb, glassMb, lights, volumetricCones, colliders, wallColliders, obbColliders, ravenPerches);
    buildStoneWellAndPlazaProps(worldMb, lights, volumetricCones, colliders, obbColliders, ravenPerches);
    buildChopinPianoPavilion(worldMb, lights, volumetricCones, colliders, obbColliders, ravenPerches);
    buildChopinParterreGarden(worldMb, lights, colliders, wallColliders, obbColliders);
    buildBotanicalPergola(worldMb, lights, colliders, obbColliders);
    buildCanalQuaysAndBridges(worldMb, lights, volumetricCones, colliders, wallColliders, ravenPerches);
    buildAllPalazzos(worldMb, glassMb, wallColliders, colliders, obbColliders);
    buildBlackConservatory(worldMb, glassMb, lights, volumetricCones, colliders, wallColliders, obbColliders);
    buildOldAbbeyAndAsylum(worldMb, glassMb, lights, volumetricCones, colliders, wallColliders, obbColliders, ravenPerches);
    buildGothicWoodsAndTrees(worldMb, lights, volumetricCones, colliders, obbColliders, ravenPerches);
    const epitaphPlaque = buildElysiumCemetery(worldMb, glassMb, lights, volumetricCones, colliders, wallColliders, obbColliders, ravenPerches, fireEmitters);
    buildViaSacraHillside(worldMb, lights, colliders, wallColliders, obbColliders);
    buildHarborAndTramInfrastructure(worldMb, glassMb, lights, volumetricCones, colliders, wallColliders, obbColliders, ravenPerches);
    buildNorthCityGateAndOuterDistricts(worldMb, lights, volumetricCones, colliders, wallColliders, obbColliders, ravenPerches, fireEmitters);
    const labyrinthInfo = buildGothicUrbanLabyrinth(worldMb, glassMb, lights, volumetricCones, colliders, wallColliders, obbColliders, ravenPerches, eaveDripSpans);
    buildDistant360Skyline(worldMb, colliders, wallColliders);

    // Extra exterior pickups across Piazza & Chopin Rotunda
    _EXTERIOR_PROP_ANCHORS.push(
      { id: 'prop_piazza_espresso', kind: 'espresso', x: -45.2, y: getWalkableHeight(-45.2, 32.0) + 0.80, z: 32.0, indoor: false, buildingId: null },
      { id: 'prop_chopin_music_box', kind: 'music_box', x: PIANO_SPEC.cx + 4.0, y: PIANO_SPEC.floorY, z: PIANO_SPEC.cz + 6.0, indoor: false, buildingId: null },
      { id: 'prop_piazza_watch', kind: 'watch', x: -24.5, y: getWalkableHeight(-24.5, -54.0), z: -54.0, indoor: false, buildingId: null }
    );
    for (let pi = 0; pi < _EXTERIOR_PROP_ANCHORS.length; pi++) {
      _EXTERIOR_PROP_ANCHORS[pi].type = _EXTERIOR_PROP_ANCHORS[pi].kind;
    }
    NS._EXTERIOR_SEAT_ANCHORS = _EXTERIOR_SEAT_ANCHORS.slice();
    NS._EXTERIOR_HIDING_ANCHORS = _EXTERIOR_HIDING_ANCHORS.slice();
    NS._EXTERIOR_PROP_ANCHORS = _EXTERIOR_PROP_ANCHORS.slice();
    const prevIntSeats = Array.isArray(NS.SEAT_ANCHORS) ? NS.SEAT_ANCHORS.filter(s => s && s.indoor) : [];
    const prevIntHide = Array.isArray(NS.HIDING_SPOT_ANCHORS) ? NS.HIDING_SPOT_ANCHORS.filter(s => s && s.indoor) : [];
    const prevIntProps = Array.isArray(NS.PROP_ANCHORS) ? NS.PROP_ANCHORS.filter(s => s && s.indoor) : [];
    NS.SEAT_ANCHORS = _EXTERIOR_SEAT_ANCHORS.concat(prevIntSeats);
    NS.HIDING_SPOT_ANCHORS = _EXTERIOR_HIDING_ANCHORS.concat(prevIntHide);
    NS.PROP_ANCHORS = _EXTERIOR_PROP_ANCHORS.concat(prevIntProps);

    // Sort worldVerts into tight ~80m spatial chunks for WebGL frustum culling!
    const rawWorld = worldMb.buf.subarray(0, worldMb.len);
    const { verts: worldVerts, chunks: worldChunks } = sortIntoSpatialChunks(rawWorld, 80.0);

    const gondolaLanterns = [];
    for (let i = 0; i < MOORED_GONDOLAS.length; i++) {
      const g = MOORED_GONDOLAS[i];
      const c = Math.cos(g.yaw), s = Math.sin(g.yaw);
      const lx = 0.18, ly = 1.07, lz = 3.15;
      gondolaLanterns.push({
        x: g.x + lx * c - lz * s,
        y: g.y + ly,
        z: g.z + lx * s + lz * c,
        color: [1.0, 0.68, 0.28],
        radius: 11.0
      });
    }
    {
      const sb = HARBOR_SAILBOAT;
      const bc = Math.cos(sb.yaw), bs = Math.sin(sb.yaw);
      gondolaLanterns.push({
        x: sb.x - (-4.9) * bs,
        y: sb.y + 2.55,
        z: sb.z + (-4.9) * bc,
        color: [1.0, 0.68, 0.28],
        radius: 14.0
      });
    }

    // Append exterior-offset eaveDripSpans (~0.42m outward past roof cornices & Chopin Rotunda entablature so uSkyOccTex never self-culls!)
    {
      const pushRectEaves = (cx, cz, hx, hz, yaw, y) => {
        const c = Math.cos(yaw), s = Math.sin(yaw);
        const P = (lx, lz) => [cx + lx * c + lz * s, cz + lx * s - lz * c];
        const p0 = P(-hx,  hz), p1 = P( hx,  hz), p2 = P( hx, -hz), p3 = P(-hx, -hz);
        eaveDripSpans.push(
          { x0: p0[0], z0: p0[1], x1: p1[0], z1: p1[1], y },
          { x0: p1[0], z0: p1[1], x1: p2[0], z1: p2[1], y },
          { x0: p2[0], z0: p2[1], x1: p3[0], z1: p3[1], y },
          { x0: p3[0], z0: p3[1], x1: p0[0], z1: p0[1], y }
        );
      };
      for (let bi = 0; bi < BUILDINGS.length; bi++) {
        const b = BUILDINGS[bi];
        if (b.kind === 'palazzo') {
          const stories = b.stories || 3;
          const roofBot = b.floorY + b.interiorHeight + (stories - 1) * 3.55 + 0.53;
          pushRectEaves(b.cx, b.cz, b.width * 0.5 + 0.96, b.depth * 0.5 + 0.96, b.yaw, roofBot);
        } else if (b.id === 'cathedral') {
          const baseY = b.floorY;
          const naveY = baseY + 20.68;
          eaveDripSpans.push(
            { x0: -10.8, z0: -97.8, x1: -10.8, z1: -63.8, y: naveY },
            { x0:  10.8, z0: -97.8, x1:  10.8, z1: -63.8, y: naveY }
          );
          const aisleY = baseY + 10.9;
          const aisleBays = [[-93.1, -88.3], [-85.9, -81.1], [-78.7, -73.9], [-71.5, -66.7]];
          for (const [z0, z1] of aisleBays) {
            eaveDripSpans.push(
              { x0: -16.2, z0, x1: -16.2, z1, y: aisleY },
              { x0:  16.2, z0, x1:  16.2, z1, y: aisleY }
            );
          }
        } else if (b.id === 'old_abbey' || b.id === 'asylum_wing') {
          const rY = b.floorY + b.interiorHeight + (b.id === 'asylum_wing' ? 3.85 : 0.45);
          pushRectEaves(b.cx, b.cz, b.width * 0.5 + 0.65, b.depth * 0.5 + 0.65, b.yaw, rY);
        } else if (b.id === 'conservatory') {
          const eaveY = b.floorY + b.interiorHeight;
          pushRectEaves(b.cx, b.cz, b.width * 0.5 + 0.74, b.depth * 0.5 + 0.74, b.yaw, eaveY);
        } else if (b.id === 'tram_station') {
          const rY = b.floorY + b.interiorHeight + 0.05;
          pushRectEaves(b.cx + 0.35, b.cz, (b.depth + 1.4) * 0.5 + 0.42, (b.width + 0.6) * 0.5 + 0.42, 0.0, rY);
        } else if (b.id === 'mausoleum') {
          const mRoofY = b.floorY + b.interiorHeight + 0.05;
          pushRectEaves(b.cx, b.cz, 4.68, 4.68, b.yaw, mRoofY);
        }
      }
      // Chopin Rotunda entablature perimeter (outer cornice R = 10.49m -> drip R = 10.94m)
      const pCx = PIANO_SPEC.cx, pCz = PIANO_SPEC.cz, pY = PIANO_SPEC.floorY + 6.94, pR = 10.94;
      for (let i = 0; i < 16; i++) {
        const a0 = (i / 16) * TWO_PI, a1 = ((i + 1) / 16) * TWO_PI;
        eaveDripSpans.push({
          x0: pCx + Math.cos(a0) * pR, z0: pCz + Math.sin(a0) * pR,
          x1: pCx + Math.cos(a1) * pR, z1: pCz + Math.sin(a1) * pR,
          y: pY
        });
      }
    }

    return {
      terrainVerts,
      worldVerts,
      worldChunks,
      glassVerts: glassMb.toFloat32Array(),
      lights,
      gondolaLanterns,
      colliders,
      wallColliders,
      obbColliders,
      ravenPerches,
      volumetricCones,
      eaveDripSpans,
      fireEmitters,
      epitaphPlaque,
      buildings: BUILDINGS,
      belfrySpyglass: BELFRY_SPYGLASS,
      blackCats: BLACK_CATS,
      urbanVolumes: labyrinthInfo.urbanVolumes,
      skybridges: labyrinthInfo.skybridges,
      sottoporteghi: labyrinthInfo.sottoporteghi,
      alleyCorridors: labyrinthInfo.alleyCorridors,
      alleySpots: labyrinthInfo.alleySpots,
      trashBinAnchors: labyrinthInfo.trashBinAnchors,
      venetianRii: VENETIAN_RII,
      rioBridges: RIO_BRIDGES,
      totalArchitecturalVolumes: labyrinthInfo.totalArchitecturalVolumes
    };
  };

  // ==========================================================================
  // 18. DYNAMIC ACTORS (88-KEY PIANO, BOBBING VESSELS, VINTAGE TRAM, RAVENS & FALLBACK PROTAGONIST)
  // ==========================================================================

  const _dynMb = new MeshBuilder(24576);

  const PIANO_KEYS = (function () {
    const keys = [];
    const blackPattern = [false, true, false, true, false, false, true, false, true, false, true, false];
    let whiteIdx = 0;
    const whiteW = PIANO_SPEC.keySpan / 52;
    for (let k = 0; k < 88; k++) {
      const isBlack = blackPattern[(k + 9) % 12];
      if (!isBlack) {
        keys.push({ idx: k, isBlack: false, lx: -PIANO_SPEC.keySpan * 0.5 + (whiteIdx + 0.5) * whiteW, w: whiteW * 0.90 });
        whiteIdx++;
      } else {
        keys.push({ idx: k, isBlack: true, lx: -PIANO_SPEC.keySpan * 0.5 + whiteIdx * whiteW, w: whiteW * 0.60 });
      }
    }
    return keys;
  })();
  NS.PIANO_KEYS = PIANO_KEYS;

  // Fallback protagonist (honors state.showPlayer === false when game_app.js uses src/character.js!)
  function buildArticulatedProtagonist(mb, px, py, pz, yaw, speed, walkPhase, time, lanternOn, wind) {
    const sinY = Math.sin(yaw), cosY = Math.cos(yaw);
    const fx = sinY, fz = -cosY, rx = cosY, rz = sinY;
    const moveFactor = clamp(speed / 5.5, 0.0, 1.35);
    const stride = Math.sin(walkPhase) * 0.55 * moveFactor;
    const bob = Math.abs(Math.cos(walkPhase)) * 0.055 * moveFactor;
    const sway = Math.sin(walkPhase) * 0.04 * moveFactor;
    const leanFwd = 0.07 * moveFactor;
    const P = (lx, ly, lz) => [px + lx * rx + lz * fx, py + ly + bob, pz + lx * rz + lz * fz];

    for (const side of [-1, 1]) {
      const sAng = side * stride, kneeBend = Math.max(0.0, -sAng * 0.65);
      const hip = P(side * 0.13, 0.88, 0.0);
      const knee = P(side * 0.135, 0.46 + kneeBend * 0.06, Math.sin(sAng) * 0.24);
      const ankle = P(side * 0.13, 0.10 + Math.max(0, Math.sin(sAng)) * 0.06, Math.sin(sAng) * 0.40 - kneeBend * 0.12);
      const toe = P(side * 0.13, 0.06 + Math.max(0, Math.sin(sAng)) * 0.05, Math.sin(sAng) * 0.40 - kneeBend * 0.12 + 0.16);
      mb.pushTube([hip, knee, ankle], [0.092, 0.076, 0.062], 8, 7, 0.48, 0.68, 0.16, 0.17, 0.21, 0.0, false);
      mb.pushTube([ankle, toe], [0.064, 0.048], 8, 4, 0.40, 0.72, 0.12, 0.13, 0.16, 0.0, true);
    }

    const skirtSegs = 16;
    const rings = [
      { y: 0.20, rX: 0.40 + moveFactor * 0.05, rZ: 0.34 + moveFactor * 0.09, backBillow: -0.22 - wind * 0.14 - moveFactor * 0.18, ao: 0.48 },
      { y: 0.56, rX: 0.31, rZ: 0.26, backBillow: -0.09 - wind * 0.06 - moveFactor * 0.08, ao: 0.72 },
      { y: 0.94, rX: 0.22, rZ: 0.18, backBillow: -0.01, ao: 0.86 }
    ];
    const ringPts = [], ringNorms = [];
    for (let rIdx = 0; rIdx < rings.length; rIdx++) {
      const rg = rings[rIdx], ptsR = [], nrmR = [];
      const flutterAmp = rIdx === 0 ? (0.045 + wind * 0.035 + moveFactor * 0.04) : (rIdx === 1 ? 0.02 : 0.0);
      for (let i = 0; i <= skirtSegs; i++) {
        const a = (i / skirtSegs) * TWO_PI, ca = Math.cos(a), sa = Math.sin(a), backWeight = Math.max(0.0, -sa);
        const wave = Math.sin(time * (4.2 + moveFactor * 3.0) + a * 2.0 + rIdx) * flutterAmp * (0.35 + backWeight);
        ptsR.push(P(ca * rg.rX + sway * (1.0 - rIdx * 0.4) + wave * 0.4, rg.y, sa * rg.rZ + backWeight * rg.backBillow + wave));
        const nx = ca * rx + sa * fx, nz = ca * rz + sa * fz, nl = Math.hypot(nx, 0.20, nz) || 1.0;
        nrmR.push([nx / nl, 0.20 / nl, nz / nl]);
      }
      ringPts.push(ptsR); ringNorms.push(nrmR);
    }
    for (let rIdx = 0; rIdx < rings.length - 1; rIdx++) {
      const ao0 = rings[rIdx].ao, ao1 = rings[rIdx + 1].ao;
      for (let i = 0; i < skirtSegs; i++) {
        const p00 = ringPts[rIdx][i], p10 = ringPts[rIdx][i + 1], p01 = ringPts[rIdx + 1][i], p11 = ringPts[rIdx + 1][i + 1];
        const n00 = ringNorms[rIdx][i], n10 = ringNorms[rIdx][i + 1], n01 = ringNorms[rIdx + 1][i], n11 = ringNorms[rIdx + 1][i + 1];
        mb.pushSmoothTri(p00[0], p00[1], p00[2], n00[0], n00[1], n00[2], i / skirtSegs, rIdx * 0.4, ao0, p10[0], p10[1], p10[2], n10[0], n10[1], n10[2], (i + 1) / skirtSegs, rIdx * 0.4, ao0, p11[0], p11[1], p11[2], n11[0], n11[1], n11[2], (i + 1) / skirtSegs, (rIdx + 1) * 0.4, ao1, 7, 0.16, 0.17, 0.21, 0.0);
        mb.pushSmoothTri(p00[0], p00[1], p00[2], n00[0], n00[1], n00[2], i / skirtSegs, rIdx * 0.4, ao0, p11[0], p11[1], p11[2], n11[0], n11[1], n11[2], (i + 1) / skirtSegs, (rIdx + 1) * 0.4, ao1, p01[0], p01[1], p01[2], n01[0], n01[1], n01[2], i / skirtSegs, (rIdx + 1) * 0.4, ao1, 7, 0.16, 0.17, 0.21, 0.0);
      }
    }

    const torsoBase = P(0, 0.92, 0.0);
    mb.pushLathe(torsoBase[0], torsoBase[1], torsoBase[2], [[0.19, 0.0, 0.72], [0.24, 0.36, 0.90], [0.26, 0.56, 0.95], [0.14, 0.70, 0.88]], 16, 7, 0.17, 0.18, 0.22, 0.0, true, yaw);
    const capeBase = P(0, 1.24, -0.01);
    mb.pushLathe(capeBase[0], capeBase[1], capeBase[2], [[0.365, 0.00, 0.56], [0.340, 0.10, 0.82], [0.295, 0.22, 0.94], [0.205, 0.29, 0.92]], 16, 7, 0.14, 0.15, 0.19, 0.0, true, yaw);
    const collarBase = P(0, 1.50, leanFwd * 0.2 - 0.025);
    mb.pushLathe(collarBase[0], collarBase[1], collarBase[2], [[0.215, 0.0, 0.62], [0.195, 0.12, 0.84], [0.178, 0.22, 0.90]], 16, 7, 0.13, 0.14, 0.18, 0.0, true);
    const neckP = P(0, 1.56, leanFwd * 0.25);
    mb.pushLathe(neckP[0], neckP[1], neckP[2], [[0.132, 0.0, 0.74], [0.142, 0.07, 0.90], [0.115, 0.14, 0.86]], 12, 10, 0.70, 0.12, 0.15, 0.02, true);
    const headBase = P(0, 1.66, leanFwd * 0.4 + 0.015);
    mb.pushLathe(headBase[0], headBase[1], headBase[2], [[0.068, 0.0, 0.68], [0.108, 0.13, 0.88], [0.065, 0.24, 0.86]], 12, 5, 0.78, 0.68, 0.60, 0.0, true);
    const hairBase = P(0, 1.67, leanFwd * 0.4 - 0.022);
    mb.pushLathe(hairBase[0], hairBase[1], hairBase[2], [[0.100, 0.0, 0.48], [0.115, 0.12, 0.68], [0.100, 0.21, 0.76]], 12, 7, 0.10, 0.10, 0.13, 0.0, true);
    const hatBase = P(0, 1.85, leanFwd * 0.45);
    mb.pushLathe(hatBase[0], hatBase[1], hatBase[2], [[0.245, -0.015, 0.68], [0.258, 0.008, 0.92], [0.134, 0.028, 0.84], [0.120, 0.135, 0.95], [0.02, 0.172, 0.94]], 16, 7, 0.14, 0.15, 0.19, 0.0, true);

    const lSwing = stride * 0.85;
    mb.pushTube([P(-0.28, 1.44, 0.0), P(-0.33, 1.15, -Math.sin(lSwing) * 0.14 - 0.02), P(-0.31, 0.92, -Math.sin(lSwing) * 0.24 + 0.02)], [0.076, 0.066, 0.056], 8, 7, 0.70, 0.88, 0.16, 0.17, 0.21, 0.0, false);
    const rHd = P(0.33, 1.11 + Math.sin(time * 2.4) * 0.015, 0.45);
    mb.pushTube([P(0.28, 1.44, 0.0), P(0.34, 1.18, 0.15), P(0.33, 1.12, 0.36), rHd], [0.076, 0.066, 0.056, 0.042], 8, 7, 0.70, 0.90, 0.16, 0.17, 0.21, 0.0, true);
    const swingX = Math.sin(time * 2.8 + walkPhase * 0.5) * (0.02 + moveFactor * 0.04);
    const lanBase = [rHd[0] + swingX * rx, rHd[1] - 0.37, rHd[2] + swingX * rz];
    mb.pushLathe(lanBase[0], lanBase[1] + 0.035, lanBase[2], [[0.078, 0.0, 0.95], [0.098, 0.10, 1.0], [0.090, 0.19, 1.0]], 12, 15, 1.0, 0.66, 0.22, lanternOn ? 2.8 : 0.12, true);
    mb.pushLathe(lanBase[0], lanBase[1] + 0.22, lanBase[2], [[0.125, 0.0, 0.74], [0.085, 0.06, 0.90], [0.024, 0.12, 1.0]], 12, 11, 0.90, 0.72, 0.30, 0.0, true);
  }

  function buildAudioReactivePianoKeys(mb, fftData, time, pianoPlaying, pianoKeyStates) {
    const px = PIANO_SPEC.pianoX, pz = PIANO_SPEC.pianoZ;
    const pc = Math.cos(PIANO_SPEC.pianoAngle), ps = Math.sin(PIANO_SPEC.pianoAngle);
    const baseY = PIANO_SPEC.keyBaseY, keyZ = PIANO_SPEC.keyLocalZ;

    let fftMax = 0.0;
    const fftLen = fftData ? fftData.length : 0;
    for (let i = 0; i < Math.min(fftLen, 96); i++) if (fftData[i] > fftMax) fftMax = fftData[i];
    const fftScale = fftMax > 1.5 ? (1.0 / 255.0) : 1.0;
    const hasAudio = fftMax > 0.01;
    const nyquistHz = 24000.0;

    for (let i = 0; i < PIANO_KEYS.length; i++) {
      const k = PIANO_KEYS[i];
      let amp = 0.0;
      if (hasAudio && fftLen > 1) {
        // Logarithmic MIDI-pitch mapping (A0 = 27.5 Hz .. C8 = 4186.01 Hz) with fractional bin interpolation
        const freq = 27.5 * Math.pow(2.0, i / 12.0);
        const exactBin = clamp((freq / nyquistHz) * fftLen, 0.0, fftLen - 1.0001);
        const b0 = Math.floor(exactBin);
        const b1 = Math.min(fftLen - 1, b0 + 1);
        const frac = exactBin - b0;
        const fund = mix((fftData[b0] || 0) * fftScale, (fftData[b1] || 0) * fftScale, frac);
        // Blend subtle 2nd harmonic for crisp bass/midrange note separation across 256-pt FFT bins
        const harmBin = Math.min(fftLen - 1, Math.floor(clamp((freq * 2.0 / nyquistHz) * fftLen, 0, fftLen - 1)));
        const harm = (fftData[harmBin] || 0) * fftScale;
        const rawAmp = clamp(fund * 0.78 + harm * 0.22, 0.0, 1.0);
        amp = rawAmp > 0.24 ? (rawAmp - 0.24) / 0.76 : rawAmp * 0.22;
      } else if (pianoPlaying) {
        // Multi-voice Chopin Nocturne cadence: rolling left-hand arpeggio (bass) + singing right-hand melody/trill
        const lhPhrase = Math.sin(time * 3.8 - i * 0.42) * Math.sin(time * 1.25 + i * 0.21);
        const rhPhrase = Math.sin(time * 6.4 - i * 0.28 + 1.1) * Math.cos(time * 2.15 - i * 0.14);
        const wBass = i < 38 ? 1.0 : 0.15;
        const wTreb = i >= 36 ? 1.0 : 0.15;
        const wave = Math.max(lhPhrase * wBass, rhPhrase * wTreb);
        amp = wave > 0.44 ? (wave - 0.44) / 0.56 : 0.0;
      }
      if (pianoKeyStates && i < pianoKeyStates.length) {
        const uiAmp = clamp(pianoKeyStates[i], 0.0, 1.0);
        if (uiAmp > amp) amp = uiAmp;
      }

      const lx = k.lx, lz = k.isBlack ? (keyZ - 0.055) : keyZ, lenZ = k.isBlack ? 0.105 : 0.165, hY = k.isBlack ? 0.022 : 0.018;
      // Cap key depression strictly <= hY * 0.55 with rear-hinged tilt so keys NEVER sink below the keybed!
      const depress = clamp(amp, 0.0, 1.0) * (hY * 0.55);
      const isStrong = amp > 0.42;
      const keyBotY = baseY + (k.isBlack ? 0.015 : 0.001);
      const yTopRear = keyBotY + hY;
      const yTopFront = keyBotY + hY - depress;
      const yBotRear = keyBotY;
      const yBotFront = keyBotY;
      const wx = px + lx * pc - lz * ps, wz = pz + lx * ps + lz * pc;
      const layer = k.isBlack ? 4 : 5;
      const cr = isStrong ? mix(k.isBlack ? 0.20 : 0.98, 0.52, amp) : (k.isBlack ? 0.10 : 0.98);
      const cg = isStrong ? mix(k.isBlack ? 0.22 : 0.96, 0.80, amp) : (k.isBlack ? 0.11 : 0.96);
      const cb = isStrong ? 1.0 : (k.isBlack ? 0.14 : 0.92);
      const em = isStrong ? (1.2 + amp * 2.2) : (k.isBlack ? 0.0 : 0.06);

      const hx = k.w * 0.5, hz = lenZ * 0.5;
      const P = (ox, oy, oz) => [wx + ox * pc - oz * ps, oy, wz + ox * ps + oz * pc];
      const tl0 = P(-hx, yTopFront,  hz), tr0 = P(hx, yTopFront,  hz);
      const tr1 = P( hx, yTopRear,  -hz), tl1 = P(-hx, yTopRear, -hz);
      const fl0 = P(-hx, yBotFront,  hz), fr0 = P(hx, yBotFront,  hz);
      const fr1 = P( hx, yBotRear,  -hz), fl1 = P(-hx, yBotRear, -hz);
      // Top face, Front face, Right side face, Left side face, and Back face
      mb.pushQuad(tl0[0], tl0[1], tl0[2], tr0[0], tr0[1], tr0[2], tr1[0], tr1[1], tr1[2], tl1[0], tl1[1], tl1[2], layer, 0.92, 0.92, 0.88, 0.88, cr, cg, cb, em, 2.0);
      mb.pushQuad(fl0[0], fl0[1], fl0[2], fr0[0], fr0[1], fr0[2], tr0[0], tr0[1], tr0[2], tl0[0], tl0[1], tl0[2], layer, 0.72, 0.72, 0.92, 0.92, cr * 0.92, cg * 0.92, cb * 0.95, em * 0.75, 2.0);
      mb.pushQuad(fr0[0], fr0[1], fr0[2], fr1[0], fr1[1], fr1[2], tr1[0], tr1[1], tr1[2], tr0[0], tr0[1], tr0[2], layer, 0.62, 0.62, 0.84, 0.84, cr * 0.82, cg * 0.82, cb * 0.86, em * 0.5, 2.0);
      mb.pushQuad(fl1[0], fl1[1], fl1[2], fl0[0], fl0[1], fl0[2], tl0[0], tl0[1], tl0[2], tl1[0], tl1[1], tl1[2], layer, 0.62, 0.62, 0.84, 0.84, cr * 0.82, cg * 0.82, cb * 0.86, em * 0.5, 2.0);
      mb.pushQuad(fr1[0], fr1[1], fr1[2], fl1[0], fl1[1], fl1[2], tl1[0], tl1[1], tl1[2], tr1[0], tr1[1], tr1[2], layer, 0.56, 0.56, 0.78, 0.78, cr * 0.76, cg * 0.76, cb * 0.80, em * 0.4, 2.0);
    }
  }

  function buildVintageMidnightTram(mb, pose) {
    const tx = pose.x, ty = pose.y, tz = pose.z;
    const sinY = Math.sin(pose.yaw), cosY = Math.cos(pose.yaw);
    const fx = sinY, fz = -cosY, rx = cosY, rz = sinY;
    const pitch = pose.pitch || 0.0, cP = Math.cos(pitch), sP = Math.sin(pitch);

    const P = (lx, ly, lz) => {
      const lyP = ly * cP + lz * sP, lzP = -ly * sP + lz * cP;
      return [tx + lx * rx + lzP * fx, ty + lyP, tz + lx * rz + lzP * fz];
    };
    const qLoc = (a, b, c, d, layer, ao0, ao1, ao2, ao3, cr, cg, cb, em, uvS = 0.55) => {
      const p0 = P(a[0], a[1], a[2]), p1 = P(b[0], b[1], b[2]), p2 = P(c[0], c[1], c[2]), p3 = P(d[0], d[1], d[2]);
      mb.pushQuad(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], layer, ao0, ao1, ao2, ao3, cr, cg, cb, em, uvS);
    };
    const prismLoc = (cx, y0, cz, sx, sy, sz, layer, aoB, aoT, cr, cg, cb, em, skipBot = true) => {
      const x0 = cx - sx * 0.5, x1 = cx + sx * 0.5, z0 = cz - sz * 0.5, z1 = cz + sz * 0.5, y1 = y0 + sy;
      qLoc([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], layer, aoB, aoB, aoT, aoT, cr, cg, cb, em);
      qLoc([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], layer, aoB, aoB, aoT, aoT, cr, cg, cb, em);
      qLoc([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], layer, aoB, aoB, aoT, aoT, cr, cg, cb, em);
      qLoc([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], layer, aoB, aoB, aoT, aoT, cr, cg, cb, em);
      qLoc([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], layer, aoT, aoT, aoT, aoT, cr, cg, cb, em);
      if (!skipBot) qLoc([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], layer, aoB, aoB, aoB, aoB, cr, cg, cb, em);
    };

    // 1. Twin Bogies, 8 Circular Wheels & Brass Cowcatchers
    prismLoc(0, 0.36, 0, 1.98, 0.30, 8.6, 4, 0.32, 0.62, 0.15, 0.16, 0.20, 0.0, false);
    for (const bogieZ of [-2.45, 2.45]) {
      prismLoc(-0.84, 0.22, bogieZ, 0.12, 0.36, 1.95, 4, 0.36, 0.70, 0.18, 0.20, 0.24, 0.0);
      prismLoc( 0.84, 0.22, bogieZ, 0.12, 0.36, 1.95, 4, 0.36, 0.70, 0.18, 0.20, 0.24, 0.0);
      for (const wOff of [-0.66, 0.66]) {
        const wz = bogieZ + wOff;
        mb.pushTube([P(-0.80, 0.34, wz), P(0.80, 0.34, wz)], [0.055, 0.055], 6, 4, 0.40, 0.65, 0.22, 0.24, 0.28, 0.0, false);
        for (const wx of [-0.73, 0.73]) {
          const wR = 0.33, wT = 0.07;
          for (let s = 0; s < 10; s++) {
            const a0 = (s / 10) * TWO_PI, a1 = ((s + 1) / 10) * TWO_PI;
            const y0 = 0.34 + Math.sin(a0) * wR, z0 = wz + Math.cos(a0) * wR, y1 = 0.34 + Math.sin(a1) * wR, z1 = wz + Math.cos(a1) * wR;
            qLoc([wx - wT, y0, z0], [wx + wT, y0, z0], [wx + wT, y1, z1], [wx - wT, y1, z1], 4, 0.55, 0.55, 0.72, 0.72, 0.32, 0.34, 0.38, 0.0, 1.0);
            const sideSign = wx > 0 ? 1 : -1, xOut = wx + sideSign * wT;
            const cW = P(xOut, 0.34, wz), pA = P(xOut, y0, z0), pB = P(xOut, y1, z1);
            if (sideSign > 0) mb.pushTri(cW[0], cW[1], cW[2], pB[0], pB[1], pB[2], pA[0], pA[1], pA[2], 0.5, 0.5, 1, 0, 0, 1, 4, 0.68, 0.50, 0.50, 0.24, 0.26, 0.30, 0.0);
            else mb.pushTri(cW[0], cW[1], cW[2], pA[0], pA[1], pA[2], pB[0], pB[1], pB[2], 0.5, 0.5, 0, 1, 1, 0, 4, 0.68, 0.50, 0.50, 0.24, 0.26, 0.30, 0.0);
          }
        }
      }
    }
    for (const endDir of [-1, 1]) {
      const zBase = endDir * 4.35, zTip = endDir * 5.05;
      for (let bar = -3; bar <= 3; bar++) mb.pushTube([P(bar * 0.24, 0.62, zBase), P(bar * 0.16, 0.18, zTip)], [0.024, 0.022], 4, 11, 0.52, 0.85, 0.88, 0.70, 0.30, 0.0, false);
      mb.pushTube([P(-0.56, 0.18, zTip), P(0.56, 0.18, zTip)], [0.032, 0.032], 5, 11, 0.70, 0.88, 0.92, 0.74, 0.32, 0.0, true);
    }

    // 2. Curved 5-Segment Vestibule Hull + Riveted Side Skirts + Mahogany Trim Molding + Brass Rub-Rails
    const hullLoop = [
      [ 1.16, -3.75], [ 1.16,  3.75], [ 1.02,  4.32], [ 0.56,  4.68], [ 0.00,  4.80], [-0.56,  4.68], [-1.02,  4.32],
      [-1.16,  3.75], [-1.16, -3.75], [-1.02, -4.32], [-0.56, -4.68], [ 0.00, -4.80], [ 0.56, -4.68], [ 1.02, -4.32]
    ];
    for (let i = 0; i < hullLoop.length; i++) {
      const a = hullLoop[i], b = hullLoop[(i + 1) % hullLoop.length];
      qLoc([a[0], 0.64, a[1]], [b[0], 0.64, b[1]], [b[0], 0.94, b[1]], [a[0], 0.94, a[1]], 4, 0.45, 0.45, 0.76, 0.76, 0.24, 0.14, 0.14, 0.0, 0.45);
      // Lower riveted skirt flange band
      qLoc([a[0] * 1.020, 0.62, a[1] * 1.006], [b[0] * 1.020, 0.62, b[1] * 1.006], [b[0] * 1.020, 0.72, b[1] * 1.006], [a[0] * 1.020, 0.72, a[1] * 1.006], 4, 0.48, 0.48, 0.78, 0.78, 0.18, 0.18, 0.22, 0.0, 0.6);
      qLoc([a[0], 0.94, a[1]], [b[0], 0.94, b[1]], [b[0], 1.76, b[1]], [a[0], 1.76, a[1]], 4, 0.68, 0.68, 0.92, 0.92, 0.58, 0.14, 0.13, 0.0, 0.45);
      // Mahogany sill trim molding & brass rub-rail
      qLoc([a[0] * 1.026, 1.75, a[1] * 1.008], [b[0] * 1.026, 1.75, b[1] * 1.008], [b[0] * 1.026, 1.83, b[1] * 1.008], [a[0] * 1.026, 1.83, a[1] * 1.008], 4, 0.76, 0.76, 0.94, 0.94, 0.34, 0.14, 0.12, 0.0, 0.6);
      qLoc([a[0] * 1.032, 1.83, a[1] * 1.010], [b[0] * 1.032, 1.83, b[1] * 1.010], [b[0] * 1.032, 1.89, b[1] * 1.010], [a[0] * 1.032, 1.89, a[1] * 1.010], 11, 0.85, 0.85, 0.98, 0.98, 0.96, 0.78, 0.32, 0.08, 0.6);
      // Upper mahogany cornice molding
      qLoc([a[0] * 1.016, 2.86, a[1] * 1.005], [b[0] * 1.016, 2.86, b[1] * 1.005], [b[0] * 1.016, 2.94, b[1] * 1.005], [a[0] * 1.016, 2.94, a[1] * 1.005], 4, 0.78, 0.78, 0.92, 0.92, 0.34, 0.14, 0.12, 0.0, 0.6);
      qLoc([a[0], 2.90, a[1]], [b[0], 2.90, b[1]], [b[0], 3.12, b[1]], [a[0], 3.12, a[1]], 4, 0.78, 0.78, 0.92, 0.92, 0.48, 0.13, 0.12, 0.0, 0.5);
    }
    // Discrete riveted side-skirt vertical seam ribs + brass rivets along both tram flanks
    for (const side of [-1, 1]) {
      for (let rz = -3.4; rz <= 3.45; rz += 0.85) {
        prismLoc(side * 1.175, 0.64, rz, 0.032, 0.30, 0.045, 4, 0.50, 0.80, 0.18, 0.18, 0.22, 0.0);
        for (const ry of [0.68, 0.78, 0.88]) {
          prismLoc(side * 1.19, ry, rz, 0.018, 0.022, 0.022, 11, 0.82, 0.96, 0.92, 0.74, 0.32, 0.06);
        }
      }
    }

    // 3. Real Open 3D Warm-Lit Lacquered Wood Cabin (Layer 4!), Benches & Hanging Brass Globes
    qLoc([-1.10, 0.88, -4.2], [1.10, 0.88, -4.2], [1.10, 0.88, 4.2], [-1.10, 0.88, 4.2], 4, 0.72, 0.72, 0.72, 0.72, 0.66, 0.42, 0.22, 0.32);
    qLoc([-1.10, 2.94,  4.2], [1.10, 2.94,  4.2], [1.10, 2.94, -4.2], [-1.10, 2.94, -4.2], 4, 0.94, 0.94, 0.94, 0.94, 1.0, 0.74, 0.36, 0.95);
    qLoc([ 1.09, 0.88,  3.75], [ 1.09, 0.88, -3.75], [ 1.09, 1.86, -3.75], [ 1.09, 1.86,  3.75], 4, 0.75, 0.75, 0.95, 0.95, 0.96, 0.64, 0.30, 0.72);
    qLoc([-1.09, 0.88, -3.75], [-1.09, 0.88,  3.75], [-1.09, 1.86,  3.75], [-1.09, 1.86, -3.75], 4, 0.75, 0.75, 0.95, 0.95, 0.96, 0.64, 0.30, 0.72);
    for (const bulkZ of [-3.55, 3.55]) {
      for (const sideX of [-0.74, 0.74]) prismLoc(sideX, 0.88, bulkZ, 0.62, 2.04, 0.12, 4, 0.72, 0.92, 0.90, 0.60, 0.28, 0.62);
      prismLoc(0.0, 2.54, bulkZ, 0.92, 0.38, 0.12, 4, 0.80, 0.92, 0.90, 0.60, 0.28, 0.62);
    }
    for (const side of [-1, 1]) {
      prismLoc(side * 0.74, 1.24, 0.0, 0.44, 0.11, 6.4, 4, 0.45, 0.75, 0.38, 0.22, 0.13, 0.04);
      prismLoc(side * 0.94, 1.35, 0.0, 0.10, 0.56, 6.4, 4, 0.48, 0.78, 0.34, 0.19, 0.11, 0.04);
      for (const lz of [-2.6, -0.9, 0.9, 2.6]) prismLoc(side * 0.64, 0.88, lz, 0.08, 0.36, 0.08, 4, 0.40, 0.65, 0.18, 0.16, 0.16, 0.0);
      mb.pushTube([P(side * 0.56, 2.74, -3.2), P(side * 0.56, 2.74, 3.2)], [0.024, 0.024], 4, 11, 0.80, 0.95, 0.96, 0.78, 0.32, 0.15, false);
    }
    for (const gz of [-2.2, 0.0, 2.2]) {
      mb.pushTube([P(0.0, 2.94, gz), P(0.0, 2.68, gz)], [0.025, 0.025], 4, 11, 0.85, 0.95, 0.96, 0.78, 0.32, 0.15, false);
      const gp = P(0.0, 2.40, gz);
      mb.pushLathe(gp[0], gp[1], gp[2], [[0.06, 0, 0.95], [0.20, 0.14, 1.0], [0.18, 0.28, 1.0], [0.05, 0.36, 0.95]], 8, 5, 1.0, 0.82, 0.40, 3.2, true);
    }

    // 4. Framed Multi-Pane Passenger Windows Backed by Warm Cabin Glow + Amber Transoms + Curved Windshields
    for (let p = 0; p <= 5; p++) {
      const pz = -3.65 + p * 1.46;
      for (const side of [-1, 1]) prismLoc(side * 1.11, 1.86, pz, 0.14, 1.06, 0.16, 4, 0.65, 0.90, 0.34, 0.14, 0.12, 0.0);
      if (p < 5) {
        const z0 = pz + 0.08, z1 = pz + 1.38, zM = 0.5 * (z0 + z1);
        for (const side of [-1, 1]) {
          // Mahogany outer window sash frame (top, bottom, center vertical mullion, and sub-muntin)
          prismLoc(side * 1.12, 2.62, zM, 0.09, 0.07, z1 - z0, 4, 0.72, 0.92, 0.34, 0.14, 0.12, 0.0);
          prismLoc(side * 1.12, 1.86, zM, 0.09, 0.05, z1 - z0, 4, 0.68, 0.88, 0.34, 0.14, 0.12, 0.0);
          prismLoc(side * 1.12, 1.88, zM, 0.065, 0.76, 0.048, 4, 0.70, 0.88, 0.36, 0.15, 0.12, 0.0);
          prismLoc(side * 1.12, 2.68, zM, 0.055, 0.22, 0.036, 4, 0.70, 0.88, 0.36, 0.15, 0.12, 0.0);
          mb.pushTube([P(side * 1.10, 2.08, z0), P(side * 1.10, 2.08, z1)], [0.016, 0.016], 4, 11, 0.82, 0.95, 0.94, 0.76, 0.32, 0.08, false);
        }
        // Framed lower multi-pane window glass (em 0.58 > 0.45 so moving tram stays warm cabin glass, never apartment parallax!)
        qLoc([ 1.105, 1.91, z0], [ 1.105, 1.91, z1], [ 1.105, 2.62, z1], [ 1.105, 2.62, z0], 3, 0.86, 0.86, 0.96, 0.96, 0.92, 0.72, 0.44, 0.58, 0.9);
        qLoc([-1.105, 1.91, z1], [-1.105, 1.91, z0], [-1.105, 2.62, z0], [-1.105, 2.62, z1], 3, 0.86, 0.86, 0.96, 0.96, 0.92, 0.72, 0.44, 0.58, 0.9);
        // Upper amber stained transom panes (divided by center muntin!)
        qLoc([ 1.105, 2.69, z0], [ 1.105, 2.69, z1], [ 1.105, 2.89, z1], [ 1.105, 2.89, z0], 3, 0.92, 0.92, 1.0, 1.0, 0.98, 0.72, 0.32, 0.88, 0.8);
        qLoc([-1.105, 2.69, z1], [-1.105, 2.69, z0], [-1.105, 2.89, z0], [-1.105, 2.89, z1], 3, 0.92, 0.92, 1.0, 1.0, 0.98, 0.72, 0.32, 0.88, 0.8);
      }
    }
    for (const endDir of [-1, 1]) {
      const vPts = [[1.06, endDir * 3.80], [0.94, endDir * 4.28], [0.50, endDir * 4.62], [-0.50, endDir * 4.62], [-0.94, endDir * 4.28], [-1.06, endDir * 3.80]];
      for (let i = 0; i < vPts.length; i++) {
        prismLoc(vPts[i][0], 1.86, vPts[i][1], 0.11, 1.06, 0.11, 4, 0.68, 0.90, 0.34, 0.14, 0.12, 0.0);
        if (i < vPts.length - 1) {
          const a = vPts[i], b = vPts[i + 1];
          mb.pushTube([P(a[0], 2.66, a[1]), P(b[0], 2.66, b[1])], [0.032, 0.032], 4, 4, 0.72, 0.90, 0.36, 0.15, 0.12, 0.0, false);
          mb.pushTube([P(a[0], 1.88, a[1]), P(b[0], 1.88, b[1])], [0.028, 0.028], 4, 4, 0.68, 0.88, 0.36, 0.15, 0.12, 0.0, false);
          if (endDir > 0) {
            qLoc([a[0], 1.90, a[1]], [b[0], 1.90, b[1]], [b[0], 2.64, b[1]], [a[0], 2.64, a[1]], 3, 0.88, 0.88, 0.96, 0.96, 0.92, 0.72, 0.44, 0.56, 0.9);
            qLoc([a[0], 2.68, a[1]], [b[0], 2.68, b[1]], [b[0], 2.90, b[1]], [a[0], 2.90, a[1]], 3, 0.92, 0.92, 1.0, 1.0, 0.98, 0.72, 0.32, 0.88, 0.8);
          } else {
            qLoc([b[0], 1.90, b[1]], [a[0], 1.90, a[1]], [a[0], 2.64, a[1]], [b[0], 2.64, b[1]], 3, 0.88, 0.88, 0.96, 0.96, 0.92, 0.72, 0.44, 0.56, 0.9);
            qLoc([b[0], 2.68, b[1]], [a[0], 2.68, a[1]], [a[0], 2.90, a[1]], [b[0], 2.90, b[1]], 3, 0.92, 0.92, 1.0, 1.0, 0.98, 0.72, 0.32, 0.88, 0.8);
          }
        }
      }
    }

    // 5. Curved Clerestory Roof, Diamond Pantograph, Brass Headlamp & Ruby Tail Lamp
    const roofProf = [[-1.28, 3.08], [-1.14, 3.24], [-0.74, 3.36], [0.74, 3.36], [1.14, 3.24], [1.28, 3.08]];
    for (let s = 0; s < roofProf.length - 1; s++) {
      qLoc([roofProf[s][0], roofProf[s][1], -4.65], [roofProf[s + 1][0], roofProf[s + 1][1], -4.65], [roofProf[s + 1][0], roofProf[s + 1][1], 4.65], [roofProf[s][0], roofProf[s][1], 4.65], 4, 0.80, 0.88, 0.88, 0.80, 0.18, 0.20, 0.24, 0.0, 0.4);
    }
    for (const endDir of [-1, 1]) {
      const zE = endDir * 4.65, cCap = P(0, 3.18, zE + endDir * 0.22);
      for (let s = 0; s < roofProf.length - 1; s++) {
        const p0 = P(roofProf[s][0], roofProf[s][1], zE), p1 = P(roofProf[s + 1][0], roofProf[s + 1][1], zE);
        if (endDir > 0) mb.pushTri(cCap[0], cCap[1], cCap[2], p1[0], p1[1], p1[2], p0[0], p0[1], p0[2], 0.5, 0.5, 1, 0, 0, 0, 4, 0.88, 0.80, 0.80, 0.18, 0.20, 0.24, 0.0);
        else mb.pushTri(cCap[0], cCap[1], cCap[2], p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], 0.5, 0.5, 0, 0, 1, 0, 4, 0.88, 0.80, 0.80, 0.18, 0.20, 0.24, 0.0);
      }
    }
    prismLoc(0, 3.35, 0, 1.46, 0.34, 7.2, 4, 0.76, 0.92, 0.24, 0.14, 0.14, 0.0);
    for (let tv = 0; tv < 6; tv++) {
      const tz0 = -3.25 + tv * 1.10, tz1 = tz0 + 0.86;
      qLoc([ 0.745, 3.40, tz0], [ 0.745, 3.40, tz1], [ 0.745, 3.64, tz1], [ 0.745, 3.64, tz0], 5, 0.95, 0.95, 1.0, 1.0, 1.0, 0.76, 0.34, 1.35, 0.8);
      qLoc([-0.745, 3.40, tz1], [-0.745, 3.40, tz0], [-0.745, 3.64, tz0], [-0.745, 3.64, tz1], 5, 0.95, 0.95, 1.0, 1.0, 1.0, 0.76, 0.34, 1.35, 0.8);
    }
    const clRoof = [[-0.86, 3.68], [-0.48, 3.82], [0.48, 3.82], [0.86, 3.68]];
    for (let s = 0; s < clRoof.length - 1; s++) {
      qLoc([clRoof[s][0], clRoof[s][1], -3.75], [clRoof[s + 1][0], clRoof[s + 1][1], -3.75], [clRoof[s + 1][0], clRoof[s + 1][1], 3.75], [clRoof[s][0], clRoof[s][1], 3.75], 4, 0.84, 0.94, 0.94, 0.84, 0.16, 0.18, 0.22, 0.0, 0.45);
    }

    prismLoc(0, 3.80, 0, 0.96, 0.12, 1.35, 4, 0.76, 0.92, 0.24, 0.26, 0.30, 0.0);
    for (const side of [-0.34, 0.34]) {
      mb.pushTube([P(side, 3.92, -0.52), P(side, 4.92, -1.12), P(side, 5.75, 0.0)], [0.030, 0.026, 0.026], 4, 4, 0.75, 0.95, 0.34, 0.36, 0.42, 0.0, false);
      mb.pushTube([P(side, 3.92,  0.52), P(side, 4.92,  1.12), P(side, 5.75, 0.0)], [0.030, 0.026, 0.026], 4, 4, 0.75, 0.95, 0.34, 0.36, 0.42, 0.0, false);
    }
    mb.pushTube([P(-0.82, 5.75, 0.0), P(0.82, 5.75, 0.0)], [0.040, 0.040], 4, 4, 0.85, 0.98, 0.54, 0.56, 0.62, 0.0, true);

    // 14-Sided Recessed Brass Headlamp Bezel + Inner Reflector Cone + Warm Bulb
    mb.pushTube([P(0, 1.24, 4.70), P(0, 1.24, 4.92)], [0.28, 0.30], 14, 11, 0.78, 0.96, 0.96, 0.78, 0.32, 0.12, false);
    mb.pushTube([P(0, 1.24, 4.90), P(0, 1.24, 4.84)], [0.26, 0.21], 14, 11, 0.86, 0.98, 0.98, 0.82, 0.36, 0.18, false);
    const headBulb = P(0.0, 1.06, 4.89);
    mb.pushLathe(headBulb[0], headBulb[1], headBulb[2], [[0.12, 0, 0.95], [0.20, 0.18, 1.0], [0.12, 0.36, 0.95]], 14, 5, 1.0, 0.88, 0.54, 4.6, true);
    const tailBase = P(0.0, 1.14, -4.84);
    mb.pushLathe(tailBase[0], tailBase[1], tailBase[2], [[0.09, 0, 0.9], [0.13, 0.10, 1.0], [0.08, 0.20, 0.9]], 10, 5, 1.0, 0.22, 0.18, 3.4, true);
    // Framed Illuminated Destination Boards (front & rear roof headers)
    for (const endDir of [-1, 1]) {
      const bz = endDir * 4.70;
      prismLoc(0, 2.91, bz, 1.04, 0.24, 0.08, 11, 0.80, 0.96, 0.94, 0.76, 0.32, 0.12);
      if (endDir > 0) qLoc([0.46, 2.94, bz + 0.045], [-0.46, 2.94, bz + 0.045], [-0.46, 3.11, bz + 0.045], [0.46, 3.11, bz + 0.045], 15, 0.95, 0.95, 1.0, 1.0, 1.0, 0.88, 0.56, 2.2, 0.8);
      else qLoc([-0.46, 2.94, bz - 0.045], [0.46, 2.94, bz - 0.045], [0.46, 3.11, bz - 0.045], [-0.46, 3.11, bz - 0.045], 15, 0.95, 0.95, 1.0, 1.0, 1.0, 0.88, 0.56, 2.2, 0.8);
    }
  }

  function buildArticulatedRaven(mb, rv, time, idx) {
    const x = rv.x ?? (rv.pos ? rv.pos[0] : 0), y = rv.y ?? (rv.pos ? rv.pos[1] : 14), z = rv.z ?? (rv.pos ? rv.pos[2] : 0);
    const yaw = rv.yaw ?? rv.heading ?? 0, pitch = rv.pitch ?? 0, perched = !!rv.perched, sc = rv.scale ?? 1.0;
    const flapPhase = rv.flapPhase ?? rv.wingPhase ?? (time * 7.2 + idx * 1.7);
    const rawFlapAmp = rv.flapAmp ?? (perched ? 0.06 : 1.0);
    // Natural glide-and-flap envelope when airborne so ravens soar smoothly between wingbeats
    const glideCycle = perched ? 1.0 : smoothstep(-0.35, 0.35, Math.sin(time * 0.68 + idx * 1.93));
    const flapAmp = perched ? rawFlapAmp : rawFlapAmp * mix(0.16, 1.0, glideCycle);
    const bankRoll = perched ? 0.0 : (rv.bank ?? (Math.sin(time * 0.55 + idx * 1.7) * 0.24));
    const headTurn = rv.headTurn ?? (perched ? Math.sin(time * 1.35 + idx * 2.3) * 0.45 : Math.sin(time * 0.8 + idx) * 0.08);
    const headNod = perched ? Math.sin(time * 2.05 + idx * 1.1) * 0.12 : 0.0;
    const sinY = Math.sin(yaw), cosY = Math.cos(yaw), fx = sinY, fz = -cosY, rx = cosY, rz = sinY;
    const cP = Math.cos(pitch), sP = Math.sin(pitch);
    const cB = Math.cos(bankRoll), sB = Math.sin(bankRoll);
    const yLift = perched ? 0.12 : 0.0;
    const P = (lx, ly, lz) => {
      lx *= sc; ly = (ly + yLift) * sc; lz *= sc;
      // Bank around local Z, then pitch around local X, then yaw around world Y
      const bx = lx * cB - ly * sB, by = lx * sB + ly * cB;
      const ly2 = by * cP + lz * sP, lz2 = -by * sP + lz * cP;
      return [x + bx * rx + lz2 * fx, y + ly2, z + bx * rz + lz2 * fz];
    };
    const cHT = Math.cos(headTurn), sHT = Math.sin(headTurn);
    const cHN = Math.cos(headNod), sHN = Math.sin(headNod);
    const PH = (lx, ly, lz) => {
      const dx = lx, dy = ly - 0.11, dz = lz - 0.18;
      const dy1 = dy * cHN + dz * sHN, dz1 = -dy * sHN + dz * cHN;
      const dx2 = dx * cHT + dz1 * sHT, dz2 = -dx * sHT + dz1 * cHT;
      return P(dx2, 0.11 + dy1, 0.18 + dz2);
    };

    // Sculpted raven torso + chest + neck
    mb.pushTube([P(0, -0.02, -0.26), P(0, 0.02, -0.02), P(0, 0.06, 0.12), P(0, 0.12, 0.20)],
      [0.036 * sc, 0.115 * sc, 0.105 * sc, 0.056 * sc], 6, 7, 0.46, 0.90, 0.07, 0.08, 0.11, 0.0, false);

    // Splayed feathered tail fan (subtle aerodynamic tail pitch response)
    const tailY = perched ? -0.02 : (-0.02 - Math.sin(flapPhase) * 0.03 * flapAmp);
    const tL = P(-0.17, tailY, -0.58), tC = P(0, tailY + 0.01, -0.63), tR = P(0.17, tailY, -0.58), tB = P(0, -0.01, -0.20);
    mb.pushTri(tB[0], tB[1], tB[2], tR[0], tR[1], tR[2], tC[0], tC[1], tC[2], 0.5, 0, 1, 1, 0.5, 1, 7, 0.6, 0.8, 0.85, 0.07, 0.08, 0.11, 0.0);
    mb.pushTri(tB[0], tB[1], tB[2], tC[0], tC[1], tC[2], tL[0], tL[1], tL[2], 0.5, 0, 0.5, 1, 0, 1, 7, 0.6, 0.85, 0.8, 0.07, 0.08, 0.11, 0.0);
    mb.pushTri(tB[0], tB[1], tB[2], tC[0], tC[1], tC[2], tR[0], tR[1], tR[2], 0.5, 0, 0.5, 1, 1, 1, 7, 0.5, 0.7, 0.7, 0.05, 0.06, 0.09, 0.0);
    mb.pushTri(tB[0], tB[1], tB[2], tL[0], tL[1], tL[2], tC[0], tC[1], tC[2], 0.5, 0, 0, 1, 0.5, 1, 7, 0.5, 0.7, 0.7, 0.05, 0.06, 0.09, 0.0);

    // Articulated head & distinct hooked dark-horn beak
    mb.pushTube([PH(0, 0.11, 0.18), PH(0, 0.155, 0.27), PH(0, 0.15, 0.34)], [0.055 * sc, 0.068 * sc, 0.044 * sc], 6, 7, 0.65, 0.92, 0.08, 0.09, 0.12, 0.0, true);
    mb.pushTube([PH(0, 0.15, 0.32), PH(0, 0.142, 0.44), PH(0, 0.120, 0.51)], [0.032 * sc, 0.018 * sc, 0.005 * sc], 5, 4, 0.65, 0.94, 0.18, 0.18, 0.21, 0.0, true);

    // Legs & gripping talons (perched talons grip perch; flying legs tucked smoothly under tail)
    for (const side of [-1, 1]) {
      if (perched) {
        const hip = P(side * 0.055, -0.02, -0.01), ankle = P(side * 0.062, -0.115, 0.02);
        mb.pushTube([hip, ankle], [0.018 * sc, 0.013 * sc], 4, 4, 0.55, 0.80, 0.16, 0.15, 0.14, 0.0, false);
        mb.pushTube([ankle, P(side * 0.09, -0.122, 0.08)], [0.010 * sc, 0.005 * sc], 3, 4, 0.60, 0.85, 0.16, 0.15, 0.14, 0.0, true);
        mb.pushTube([ankle, P(side * 0.04, -0.122, 0.09)], [0.010 * sc, 0.005 * sc], 3, 4, 0.60, 0.85, 0.16, 0.15, 0.14, 0.0, true);
        mb.pushTube([ankle, P(side * 0.06, -0.122, -0.04)], [0.010 * sc, 0.005 * sc], 3, 4, 0.60, 0.85, 0.16, 0.15, 0.14, 0.0, true);
      } else {
        mb.pushTube([P(side * 0.045, -0.03, -0.06), P(side * 0.045, -0.045, -0.22)], [0.014 * sc, 0.008 * sc], 4, 4, 0.55, 0.78, 0.15, 0.14, 0.13, 0.0, true);
      }
    }

    // Articulated wings: sleek folded wing-tuck when perched vs curved 3-segment corvid wingbeat
    if (perched) {
      const tuck = Math.max(0.0, Math.sin(flapPhase * 0.75 + idx)) * flapAmp * 0.25;
      for (const side of [-1, 1]) {
        const shF = P(side * 0.08, 0.07, 0.10), shB = P(side * 0.07, 0.05, -0.14);
        const wrF = P(side * (0.125 + tuck * 0.14), 0.07 + tuck * 0.10, -0.03);
        const wrB = P(side * (0.115 + tuck * 0.12), 0.02 + tuck * 0.08, -0.24);
        const tp  = P(side * (0.065 + tuck * 0.20), -0.03 + tuck * 0.16, -0.48);
        if (side > 0) {
          mb.pushQuad(shF[0], shF[1], shF[2], shB[0], shB[1], shB[2], wrB[0], wrB[1], wrB[2], wrF[0], wrF[1], wrF[2], 7, 0.75, 0.70, 0.86, 0.90, 0.08, 0.09, 0.13, 0.0, 1.0);
          mb.pushTri(wrF[0], wrF[1], wrF[2], wrB[0], wrB[1], wrB[2], tp[0], tp[1], tp[2], 0, 0, 0, 1, 1, 0.5, 7, 0.88, 0.82, 0.95, 0.09, 0.10, 0.14, 0.0);
        } else {
          mb.pushQuad(shB[0], shB[1], shB[2], shF[0], shF[1], shF[2], wrF[0], wrF[1], wrF[2], wrB[0], wrB[1], wrB[2], 7, 0.70, 0.75, 0.90, 0.86, 0.08, 0.09, 0.13, 0.0, 1.0);
          mb.pushTri(wrB[0], wrB[1], wrB[2], wrF[0], wrF[1], wrF[2], tp[0], tp[1], tp[2], 0, 1, 0, 0, 1, 0.5, 7, 0.82, 0.88, 0.95, 0.09, 0.10, 0.14, 0.0);
        }
      }
    } else {
      const innerAng = Math.sin(flapPhase) * 0.64 * flapAmp + 0.10;
      const midAng = Math.sin(flapPhase - 0.42) * 0.80 * flapAmp - 0.02;
      const outerAng = Math.sin(flapPhase - 0.88) * 0.96 * flapAmp - 0.14;
      for (const side of [-1, 1]) {
        const shF = P(side * 0.08, 0.05, 0.14), shB = P(side * 0.08, 0.03, -0.18);
        const elX = side * (0.08 + Math.cos(innerAng) * 0.34), elY = 0.05 + Math.sin(innerAng) * 0.34;
        const elF = P(elX, elY, 0.15), elB = P(elX, elY - 0.02, -0.20);
        const wrX = elX + side * Math.cos(midAng) * 0.38, wrY = elY + Math.sin(midAng) * 0.38;
        const wrF = P(wrX, wrY, 0.08), wrB = P(wrX, wrY - 0.02, -0.23);
        const tp  = P(wrX + side * Math.cos(outerAng) * 0.46, wrY + Math.sin(outerAng) * 0.46, -0.24);
        if (side > 0) {
          mb.pushQuad(shF[0], shF[1], shF[2], shB[0], shB[1], shB[2], elB[0], elB[1], elB[2], elF[0], elF[1], elF[2], 7, 0.75, 0.70, 0.88, 0.92, 0.09, 0.10, 0.14, 0.0, 1.0);
          mb.pushQuad(elF[0], elF[1], elF[2], elB[0], elB[1], elB[2], wrB[0], wrB[1], wrB[2], wrF[0], wrF[1], wrF[2], 7, 0.86, 0.82, 0.92, 0.96, 0.09, 0.10, 0.14, 0.0, 1.0);
          mb.pushTri(wrF[0], wrF[1], wrF[2], wrB[0], wrB[1], wrB[2], tp[0], tp[1], tp[2], 0, 0, 0, 1, 1, 0.5, 7, 0.90, 0.86, 0.98, 0.10, 0.11, 0.15, 0.0);
          mb.pushQuad(shB[0], shB[1], shB[2], shF[0], shF[1], shF[2], elF[0], elF[1], elF[2], elB[0], elB[1], elB[2], 7, 0.55, 0.58, 0.72, 0.70, 0.07, 0.08, 0.11, 0.0, 1.0);
          mb.pushQuad(elB[0], elB[1], elB[2], elF[0], elF[1], elF[2], wrF[0], wrF[1], wrF[2], wrB[0], wrB[1], wrB[2], 7, 0.66, 0.70, 0.78, 0.74, 0.07, 0.08, 0.11, 0.0, 1.0);
          mb.pushTri(wrB[0], wrB[1], wrB[2], wrF[0], wrF[1], wrF[2], tp[0], tp[1], tp[2], 0, 1, 0, 0, 1, 0.5, 7, 0.70, 0.72, 0.82, 0.08, 0.09, 0.12, 0.0);
        } else {
          mb.pushQuad(shB[0], shB[1], shB[2], shF[0], shF[1], shF[2], elF[0], elF[1], elF[2], elB[0], elB[1], elB[2], 7, 0.70, 0.75, 0.92, 0.88, 0.09, 0.10, 0.14, 0.0, 1.0);
          mb.pushQuad(elB[0], elB[1], elB[2], elF[0], elF[1], elF[2], wrF[0], wrF[1], wrF[2], wrB[0], wrB[1], wrB[2], 7, 0.82, 0.86, 0.96, 0.92, 0.09, 0.10, 0.14, 0.0, 1.0);
          mb.pushTri(wrB[0], wrB[1], wrB[2], wrF[0], wrF[1], wrF[2], tp[0], tp[1], tp[2], 0, 1, 0, 0, 1, 0.5, 7, 0.86, 0.90, 0.98, 0.10, 0.11, 0.15, 0.0);
          mb.pushQuad(shF[0], shF[1], shF[2], shB[0], shB[1], shB[2], elB[0], elB[1], elB[2], elF[0], elF[1], elF[2], 7, 0.58, 0.55, 0.70, 0.72, 0.07, 0.08, 0.11, 0.0, 1.0);
          mb.pushQuad(elF[0], elF[1], elF[2], elB[0], elB[1], elB[2], wrB[0], wrB[1], wrB[2], wrF[0], wrF[1], wrF[2], 7, 0.70, 0.66, 0.74, 0.78, 0.07, 0.08, 0.11, 0.0, 1.0);
          mb.pushTri(wrF[0], wrF[1], wrF[2], wrB[0], wrB[1], wrB[2], tp[0], tp[1], tp[2], 0, 0, 0, 1, 1, 0.5, 7, 0.72, 0.70, 0.82, 0.08, 0.09, 0.12, 0.0);
        }
      }
    }
  }

  function buildSwingingBelfryBells(mb, time, st) {
    const clx = BELFRY_SPEC.cx, clz = BELFRY_SPEC.cz;
    const pivotY = BELFRY_SPEC.floorY + 5.11; // 46.45m, cleanly overhead
    const ringEnergy = clamp((st && st.bellRingEnergy) || 0.0, 0.0, 1.0);
    const ringPhase = (st && st.bellRingPhase !== undefined) ? st.bellRingPhase : (time * 3.15);
    const bells = [
      { bx: 0.0,   scale: 1.00, freq: 1.15, phase: 0.0, isGreat: true },
      { bx: -1.85, scale: 0.72, freq: 1.38, phase: 1.7, isGreat: false },
      { bx:  1.85, scale: 0.72, freq: 1.38, phase: 3.4, isGreat: false }
    ];
    const segs = 16;
    // Ornate Great Cast-Bronze Cathedral Bell profile (R_mouth = 0.96m, H = 1.95m, with cast relief molding ridges)
    const greatBellProf = [
      [0.96, -1.95, 0.50],
      [0.90, -1.86, 0.64],
      [0.86, -1.78, 0.72],
      [0.72, -1.48, 0.80],
      [0.62, -1.10, 0.86],
      [0.57, -0.68, 0.90],
      [0.52, -0.34, 0.92],
      [0.34, -0.14, 0.94],
      [0.14, -0.02, 0.90]
    ];
    const sideBellProf = [
      [0.92, -2.00, 0.52],
      [0.82, -1.78, 0.68],
      [0.64, -1.35, 0.80],
      [0.54, -0.78, 0.88],
      [0.48, -0.28, 0.92],
      [0.24, -0.06, 0.94],
      [0.10,  0.02, 0.90]
    ];

    for (let bi = 0; bi < bells.length; bi++) {
      const b = bells[bi];
      const ang = b.isGreat
        ? (Math.sin(time * b.freq) * 0.035 * (1.0 - ringEnergy) + Math.sin(ringPhase) * (0.035 + 0.585 * ringEnergy))
        : (Math.sin(time * b.freq + b.phase) * (0.035 + 0.14 * ringEnergy));
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const cx = clx + b.bx, sc = b.scale;
      const P = (lx, ly, lz) => [cx + lx, pivotY + ly * ca - lz * sa, clz + ly * sa + lz * ca];
      const N = (nx, ny, nz) => [nx, ny * ca - nz * sa, ny * sa + nz * ca];

      // Heavy bolted oak timber headstock yoke rotating with the bell (layer 6) + iron strap brackets (layer 4)
      const yL = P(-0.62 * sc, 0.08 * sc, 0), yR = P(0.62 * sc, 0.08 * sc, 0);
      mb.pushTube([yL, yR], [0.16 * sc, 0.16 * sc], 6, 6, 0.54, 0.86, 0.30, 0.20, 0.14, 0.0, true);
      if (b.isGreat) {
        mb.pushTube([P(-0.34, 0.16, 0), P(0.34, 0.16, 0)], [0.19, 0.19], 6, 6, 0.58, 0.88, 0.28, 0.18, 0.12, 0.0, true);
        for (const bxStrap of [-0.30, 0.0, 0.30]) {
          mb.pushTube([P(bxStrap, -0.08, 0), P(bxStrap, 0.26, 0)], [0.048, 0.048], 5, 4, 0.48, 0.84, 0.14, 0.15, 0.18, 0.0, true);
        }
      }

      // Smooth cast-bronze bell body rotated around X-axis at pivotY
      const prof = b.isGreat ? greatBellProf : sideBellProf;
      const m = prof.length;
      for (let k = 0; k < m - 1; k++) {
        const r0 = prof[k][0] * sc, y0 = prof[k][1] * sc, ao0 = prof[k][2];
        const r1 = prof[k + 1][0] * sc, y1 = prof[k + 1][1] * sc, ao1 = prof[k + 1][2];
        const dr = r1 - r0, dy = y1 - y0, nl = Math.hypot(dr, dy) || 1.0;
        const nr = dy / nl, ny = -dr / nl;
        // Aged cast bronze + subtle verdigris crown accent on upper shoulder (k >= m - 3)
        const isCrown = b.isGreat && k >= m - 3;
        const isRimBand = b.isGreat && k === 1;
        const brR = isCrown ? 0.42 : (isRimBand ? 0.82 : 0.72);
        const brG = isCrown ? 0.54 : (isRimBand ? 0.64 : 0.54);
        const brB = isCrown ? 0.42 : (isRimBand ? 0.32 : 0.27);
        const brEm = isRimBand ? (0.04 + ringEnergy * 0.28) : 0.02;
        for (let i = 0; i < segs; i++) {
          const a0 = (i / segs) * TWO_PI, a1 = ((i + 1) / segs) * TWO_PI;
          const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
          const p00 = P(r0 * c0, y0, r0 * s0), p10 = P(r0 * c1, y0, r0 * s1);
          const p01 = P(r1 * c0, y1, r1 * s0), p11 = P(r1 * c1, y1, r1 * s1);
          const n0 = N(nr * c0, ny, nr * s0), n1 = N(nr * c1, ny, nr * s1);
          const u0 = i / segs, u1 = (i + 1) / segs, v0 = k / (m - 1), v1 = (k + 1) / (m - 1);
          mb.pushSmoothTri(
            p00[0], p00[1], p00[2], n0[0], n0[1], n0[2], u0, v0, ao0,
            p01[0], p01[1], p01[2], n0[0], n0[1], n0[2], u0, v1, ao1,
            p11[0], p11[1], p11[2], n1[0], n1[1], n1[2], u1, v1, ao1,
            11, brR, brG, brB, brEm
          );
          mb.pushSmoothTri(
            p00[0], p00[1], p00[2], n0[0], n0[1], n0[2], u0, v0, ao0,
            p11[0], p11[1], p11[2], n1[0], n1[1], n1[2], u1, v1, ao1,
            p10[0], p10[1], p10[2], n1[0], n1[1], n1[2], u1, v0, ao0,
            11, brR, brG, brB, brEm
          );
        }
      }
      // Multi-tier cast relief molding rings & Latin rim inscription molding on Great Cathedral Bell
      if (b.isGreat) {
        for (const [ringR, ringY, tubeR, rCol] of [
          [0.91, -1.78, 0.032, [0.84, 0.66, 0.32]],
          [0.63, -1.06, 0.024, [0.80, 0.62, 0.30]],
          [0.54, -0.34, 0.026, [0.46, 0.58, 0.44]]
        ]) {
          const rPts = [];
          for (let rs = 0; rs <= 12; rs++) {
            const ra = (rs / 12) * TWO_PI;
            rPts.push(P(Math.cos(ra) * ringR, ringY, Math.sin(ra) * ringR));
          }
          mb.pushTube(rPts, rPts.map(() => tubeR), 4, 11, 0.74, 0.94, rCol[0], rCol[1], rCol[2], 0.04, false);
        }
      }
      // Dynamic forged-iron clapper (layer 4) lagging slightly in phase to strike the soundbow
      const cAng = b.isGreat
        ? (ang * 1.28 - Math.cos(ringPhase) * (0.04 + 0.16 * ringEnergy))
        : (ang * 1.32 + Math.cos(time * b.freq + b.phase) * 0.05);
      const cTop = P(0, -0.32 * sc, 0);
      const cBob = [cx, pivotY - 1.82 * sc * Math.cos(cAng), clz - 1.82 * sc * Math.sin(cAng)];
      mb.pushTube([cTop, cBob], [0.034 * sc, 0.095 * sc], 6, 4, 0.42, 0.82, 0.14, 0.15, 0.18, 0.0, true);
    }

    // Golden Acoustic Shimmer: 3 expanding/pulsing golden emissive halo rings rippling outward from soundbow
    if (ringEnergy > 0.02) {
      const sbY = pivotY - 1.72;
      for (let ri = 0; ri < 3; ri++) {
        const waveT = (time * 0.95 + ri * 0.333) % 1.0;
        const rad = 1.05 + waveT * 2.55;
        const fade = (1.0 - waveT) * ringEnergy;
        const em = (2.8 + 1.7 * (1.0 - waveT)) * ringEnergy;
        const hPts = [];
        for (let hs = 0; hs <= 16; hs++) {
          const ha = (hs / 16) * TWO_PI;
          hPts.push([clx + Math.cos(ha) * rad, sbY - waveT * 0.38, clz + Math.sin(ha) * rad]);
        }
        mb.pushTube(hPts, hPts.map(() => 0.024 + 0.020 * fade), 4, 3, 0.92, 1.0, 1.0, 0.84, 0.38, em, false);
      }
    }
  }

  function buildArticulatedBlackCat(mb, cat, time) {
    const cx = cat.x, cy = cat.y, cz = cat.z, yaw = cat.yaw, ph = cat.phase || 0.0;
    const cY = Math.cos(yaw), sY = Math.sin(yaw);
    const P = (lx, ly, lz) => [cx + lx * cY - lz * sY, cy + ly, cz + lx * sY + lz * cY];

    // Sleek obsidian haunches, arched feline spine & poised chest (layer 7 velvet-fur)
    mb.pushTube([P(0, 0.09, -0.18), P(0, 0.15, -0.05), P(0, 0.19, 0.08), P(0, 0.25, 0.16)],
      [0.068, 0.076, 0.066, 0.054], 6, 7, 0.45, 0.88, 0.055, 0.058, 0.075, 0.0, true);
    // Seated forelegs
    for (const side of [-1, 1]) {
      mb.pushTube([P(side * 0.036, 0.20, 0.13), P(side * 0.036, 0.02, 0.16)], [0.024, 0.018], 4, 7, 0.55, 0.80, 0.055, 0.058, 0.075, 0.0, true);
    }
    // Head + muzzle + subtly turning gaze
    const headTurn = Math.sin(time * 0.9 + ph) * 0.16;
    const cH = Math.cos(headTurn), sH = Math.sin(headTurn);
    const PH = (lx, ly, lz) => {
      const dx = lx * cH - lz * sH, dz = lx * sH + lz * cH;
      return P(dx, 0.31 + ly, 0.18 + dz);
    };
    mb.pushLathe(PH(0, -0.05, 0)[0], PH(0, -0.05, 0)[1], PH(0, -0.05, 0)[2],
      [[0.042, 0.0, 0.65], [0.062, 0.05, 0.88], [0.054, 0.10, 0.92], [0.018, 0.12, 0.90]], 8, 7, 0.06, 0.06, 0.08, 0.0, true);
    // Pointed triangular ears with animated ear twitch
    const twitchImp = Math.pow(Math.max(0.0, Math.sin(time * 2.7 + ph)), 14.0) * 0.025;
    for (const side of [-1, 1]) {
      const eTw = side > 0 ? twitchImp : -twitchImp * 0.4;
      const eA = PH(side * 0.022, 0.045, 0.0), eB = PH(side * 0.055, 0.035, -0.015), eTip = PH(side * 0.048 + eTw, 0.115 - Math.abs(eTw) * 0.5, 0.01);
      mb.pushTri(eA[0], eA[1], eA[2], eB[0], eB[1], eB[2], eTip[0], eTip[1], eTip[2], 0, 0, 1, 0, 0.5, 1, 7, 0.72, 0.72, 0.94, 0.06, 0.06, 0.08, 0.0);
      mb.pushTri(eB[0], eB[1], eB[2], eA[0], eA[1], eA[2], eTip[0], eTip[1], eTip[2], 1, 0, 0, 0, 0.5, 1, 7, 0.72, 0.72, 0.94, 0.06, 0.06, 0.08, 0.0);
    }
    // Softly glowing amber-gold eyes (layer 11, emissive 1.1, gentle blink)
    const blink = Math.sin(time * 0.55 + ph * 2.1) > 0.96 ? 0.15 : 1.0;
    for (const side of [-1, 1]) {
      const eL = PH(side * 0.024 - 0.008, 0.014, 0.058), eR = PH(side * 0.024 + 0.008, 0.014, 0.058);
      const eT = PH(side * 0.024, 0.014 + 0.011 * blink, 0.056), eD = PH(side * 0.024, 0.014 - 0.008 * blink, 0.056);
      mb.pushTri(eL[0], eL[1], eL[2], eD[0], eD[1], eD[2], eR[0], eR[1], eR[2], 0, 0.5, 0.5, 0, 1, 0.5, 11, 0.95, 0.95, 0.95, 1.0, 0.76, 0.24, 1.1);
      mb.pushTri(eL[0], eL[1], eL[2], eR[0], eR[1], eR[2], eT[0], eT[1], eT[2], 0, 0.5, 1, 0.5, 0.5, 1, 11, 0.95, 0.95, 0.95, 1.0, 0.76, 0.24, 1.1);
    }
    // Animated sinusoidal tail curl (pushTube S-curve)
    const tSw = Math.sin(time * 1.9 + ph) * 0.08;
    const tSw2 = Math.cos(time * 2.4 + ph * 1.3) * 0.11;
    mb.pushTube([
      P(0.0, 0.08, -0.20),
      P(tSw * 0.6, 0.07, -0.32),
      P(tSw + 0.04, 0.14, -0.40),
      P(tSw2 + 0.08, 0.27, -0.38)
    ], [0.022, 0.019, 0.016, 0.012], 5, 7, 0.55, 0.88, 0.055, 0.058, 0.075, 0.0, true);
  }

  function buildActiveGondola(mb, gPose, time, st) {
    const gx = gPose.x, gy = gPose.y, gz = gPose.z, yaw = gPose.yaw;
    const heave = gPose.heave || 0.0;
    const pitch = gPose.pitch || 0.0;
    const roll = gPose.roll || 0.0;
    const cY = Math.cos(yaw), sY = Math.sin(yaw);
    const cP = Math.cos(pitch), sP = Math.sin(pitch);
    const cR = Math.cos(roll), sR = Math.sin(roll);
    const P = (lx, ly, lz) => {
      const x1 = lx * cR - ly * sR, y1 = lx * sR + ly * cR;
      const y2 = y1 * cP - lz * sP, z2 = y1 * sP + lz * cP;
      return [gx + x1 * cY - z2 * sY, gy + y2, gz + x1 * sY + z2 * cY];
    };
    const qLoc = (a, b, c, d, layer, ao0, ao1, ao2, ao3, cr, cg, cb, em = 0.0, uvS = 0.55) => {
      const p0 = P(a[0], a[1], a[2]), p1 = P(b[0], b[1], b[2]), p2 = P(c[0], c[1], c[2]), p3 = P(d[0], d[1], d[2]);
      mb.pushQuad(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2],
        layer, ao0, ao1, ao2, ao3, cr, cg, cb, em, uvS);
    };
    const prismLoc = (cx, y0, cz, sx, sy, sz, layer, aoB, aoT, cr, cg, cb, em = 0.0) => {
      const x0 = cx - sx * 0.5, x1 = cx + sx * 0.5, z0 = cz - sz * 0.5, z1 = cz + sz * 0.5, y1 = y0 + sy;
      qLoc([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], layer, aoB, aoB, aoT, aoT, cr, cg, cb, em);
      qLoc([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], layer, aoB, aoB, aoT, aoT, cr, cg, cb, em);
      qLoc([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], layer, aoB, aoB, aoT, aoT, cr, cg, cb, em);
      qLoc([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], layer, aoB, aoB, aoT, aoT, cr, cg, cb, em);
      qLoc([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], layer, aoT, aoT, aoT, aoT, cr, cg, cb, em);
    };

    // Sculpted Venetian hull, deck, ferro prow ornament & crimson velvet passenger armchair
    const zPos = [-4.6, -3.5, -2.2, -0.8, 0.6, 2.0, 3.3, 4.3, 5.1];
    const halfW = [0.06, 0.38, 0.62, 0.74, 0.74, 0.62, 0.38, 0.14, 0.04];
    const keelY = [0.68, 0.16, -0.10, -0.14, -0.14, -0.10, 0.08, 0.42, 0.98];
    const gunY  = [0.95, 0.56, 0.42, 0.36, 0.36, 0.42, 0.56, 0.85, 1.32];
    for (let i = 0; i < zPos.length - 1; i++) {
      const k0 = P(0, keelY[i], zPos[i]), k1 = P(0, keelY[i + 1], zPos[i + 1]);
      const l0 = P(-halfW[i], gunY[i], zPos[i]), l1 = P(-halfW[i + 1], gunY[i + 1], zPos[i + 1]);
      const r0 = P( halfW[i], gunY[i], zPos[i]), r1 = P( halfW[i + 1], gunY[i + 1], zPos[i + 1]);
      mb.pushQuad(k0[0], k0[1], k0[2], r0[0], r0[1], r0[2], r1[0], r1[1], r1[2], k1[0], k1[1], k1[2], 4, 0.45, 0.88, 0.88, 0.45, 0.14, 0.15, 0.18, 0.0, 0.55);
      mb.pushQuad(l0[0], l0[1], l0[2], k0[0], k0[1], k0[2], k1[0], k1[1], k1[2], l1[0], l1[1], l1[2], 4, 0.88, 0.45, 0.45, 0.88, 0.14, 0.15, 0.18, 0.0, 0.55);
      const d0 = P(-halfW[i] * 0.72, gunY[i] - 0.18, zPos[i]), d1 = P(halfW[i] * 0.72, gunY[i] - 0.18, zPos[i]);
      const d2 = P(halfW[i + 1] * 0.72, gunY[i + 1] - 0.18, zPos[i + 1]), d3 = P(-halfW[i + 1] * 0.72, gunY[i + 1] - 0.18, zPos[i + 1]);
      mb.pushQuad(d0[0], d0[1], d0[2], d3[0], d3[1], d3[2], d2[0], d2[1], d2[2], d1[0], d1[1], d1[2], 6, 0.55, 0.55, 0.55, 0.55, 0.36, 0.24, 0.18, 0.0, 0.5);
    }
    mb.pushTube([P(0, 1.0, 4.9), P(0, 1.55, 5.25), P(0, 1.82, 5.02)], [0.06, 0.09, 0.05], 6, 11, 0.85, 1.0, 0.88, 0.86, 0.82, 0.06, true);
    prismLoc(0, 0.26, -0.3, 0.90, 0.32, 0.72, 10, 0.65, 0.92, 0.72, 0.14, 0.16, 0.0);
    prismLoc(0, 0.56, -0.60, 0.90, 0.34, 0.12, 10, 0.72, 0.95, 0.68, 0.13, 0.15, 0.0);

    // Brass prow lantern post + glowing glass lantern
    const lanSwayX = Math.sin(time * 2.1) * 0.018 - roll * 0.25;
    const lanSwayZ = Math.cos(time * 1.7) * 0.015 + pitch * 0.25;
    mb.pushTube([P(0.18, 0.44, 3.15), P(0.18, 0.78, 3.15), P(0.18 + lanSwayX * 0.4, 0.98, 3.15 + lanSwayZ * 0.4)], [0.025, 0.022, 0.018], 5, 11, 0.70, 0.90, 0.94, 0.76, 0.32, 0.08, false);
    const lPos = P(0.18 + lanSwayX, 0.74, 3.15 + lanSwayZ);
    mb.pushLathe(lPos[0], lPos[1], lPos[2], [[0.06, 0, 0.9], [0.12, 0.12, 1.0], [0.10, 0.28, 1.0], [0.04, 0.36, 0.9]], 12, 15, 1.0, 0.66, 0.22, 2.65, true);
    const lCap = P(0.18 + lanSwayX, 1.08, 3.15 + lanSwayZ);
    mb.pushLathe(lCap[0], lCap[1], lCap[2], [[0.13, 0, 0.78], [0.05, 0.09, 0.92], [0.015, 0.16, 1.0]], 12, 11, 0.94, 0.76, 0.32, 0.12, true);

    // Carved walnut forcola (oarlock) + animated sweeping sculling oar (remo)
    const forcBase = P(0.60, 0.44, -2.18);
    mb.pushTube([forcBase, P(0.66, 0.68, -2.16), P(0.64, 0.76, -2.12)], [0.045, 0.038, 0.028], 6, 6, 0.55, 0.88, 0.38, 0.24, 0.16, 0.0, true);
    const strokePh = time * 2.2 + (st.gondolaT || 0) * 90.0;
    const oarSweep = Math.sin(strokePh) * 0.38;
    const oarDip = Math.cos(strokePh) * 0.22;
    const pivX = 0.64, pivY = 0.68, pivZ = -2.16;
    const oarGrip = [pivX - 0.52 + Math.sin(strokePh) * 0.14, pivY + 0.58 - oarDip * 0.42, pivZ - 0.78 - oarSweep * 0.45];
    const oarMid  = [pivX, pivY, pivZ];
    const oarShaftEnd = [pivX + 0.78 - Math.sin(strokePh) * 0.18, pivY - 0.72 + oarDip * 0.55, pivZ + 1.08 + oarSweep * 0.65];
    const oarBladeTip = [pivX + 1.08 - Math.sin(strokePh) * 0.24, pivY - 0.98 + oarDip * 0.72, pivZ + 1.48 + oarSweep * 0.88];
    mb.pushTube([P(oarGrip[0], oarGrip[1], oarGrip[2]), P(oarMid[0], oarMid[1], oarMid[2]), P(oarShaftEnd[0], oarShaftEnd[1], oarShaftEnd[2])],
      [0.022, 0.026, 0.024], 6, 6, 0.60, 0.85, 0.48, 0.34, 0.22, 0.0, true);
    const bA = P(oarShaftEnd[0] - 0.04, oarShaftEnd[1] - 0.06, oarShaftEnd[2]);
    const bB = P(oarShaftEnd[0] + 0.04, oarShaftEnd[1] + 0.06, oarShaftEnd[2]);
    const bC = P(oarBladeTip[0] + 0.05, oarBladeTip[1] + 0.07, oarBladeTip[2]);
    const bD = P(oarBladeTip[0] - 0.05, oarBladeTip[1] - 0.07, oarBladeTip[2]);
    mb.pushQuad(bA[0], bA[1], bA[2], bB[0], bB[1], bB[2], bC[0], bC[1], bC[2], bD[0], bD[1], bD[2], 6, 0.65, 0.72, 0.78, 0.70, 0.50, 0.36, 0.24, 0.0, 0.6);

    // Standing Gondolier at stern (striped Venetian shirt, crimson sash, straw boater, rowing arms)
    {
      const gX = 0.06, gY = 0.34, gZ = -2.92;
      const lean = Math.sin(strokePh) * 0.08;
      for (const side of [-1, 1]) {
        mb.pushTube([P(gX + side * 0.11, gY + 0.02, gZ), P(gX + side * 0.11, gY + 0.44, gZ + 0.04), P(gX + side * 0.10, gY + 0.82, gZ)],
          [0.055, 0.068, 0.078], 8, 7, 0.48, 0.76, 0.11, 0.12, 0.15, 0.0, true);
      }
      const sashP = P(gX, gY + 0.80, gZ + lean * 0.3);
      mb.pushLathe(sashP[0], sashP[1], sashP[2], [[0.15, 0.0, 0.72], [0.16, 0.12, 0.86], [0.15, 0.16, 0.84]], 10, 10, 0.70, 0.12, 0.16, 0.0, true);
      const chestP = P(gX, gY + 0.94, gZ + lean * 0.6);
      mb.pushLathe(chestP[0], chestP[1], chestP[2], [[0.15, 0.0, 0.76], [0.19, 0.26, 0.90], [0.18, 0.42, 0.94], [0.09, 0.50, 0.88]], 12, 10, 0.92, 0.92, 0.94, 0.0, true);
      const bandP = P(gX, gY + 1.12, gZ + lean * 0.6);
      mb.pushLathe(bandP[0], bandP[1], bandP[2], [[0.185, 0.0, 0.85], [0.192, 0.08, 0.92]], 12, 10, 0.12, 0.16, 0.32, 0.0, false);
      const headP = P(gX, gY + 1.46, gZ + lean * 0.8 + 0.02);
      mb.pushLathe(headP[0], headP[1], headP[2], [[0.065, 0.0, 0.70], [0.105, 0.12, 0.90], [0.06, 0.22, 0.88]], 12, 5, 0.80, 0.68, 0.58, 0.0, true);
      const hatP = P(gX, gY + 1.64, gZ + lean * 0.8 + 0.02);
      mb.pushLathe(hatP[0], hatP[1], hatP[2], [[0.23, 0.0, 0.78], [0.24, 0.02, 0.94], [0.12, 0.03, 0.88], [0.115, 0.11, 0.95], [0.02, 0.11, 0.95]], 14, 15, 0.92, 0.82, 0.56, 0.0, true);
      mb.pushLathe(hatP[0], hatP[1] + 0.03, hatP[2], [[0.124, 0.0, 0.85], [0.124, 0.032, 0.92]], 12, 10, 0.72, 0.12, 0.15, 0.0, false);
      mb.pushTube([P(gX + 0.20, gY + 1.36, gZ + lean), P(gX + 0.24, gY + 1.16, gZ + 0.24), P(oarGrip[0], oarGrip[1], oarGrip[2])], [0.062, 0.052, 0.042], 6, 10, 0.75, 0.90, 0.92, 0.92, 0.94, 0.0, true);
      mb.pushTube([P(gX - 0.20, gY + 1.36, gZ + lean), P(gX - 0.10, gY + 1.16, gZ + 0.28), P(oarGrip[0] - 0.08, oarGrip[1] + 0.05, oarGrip[2] - 0.10)], [0.062, 0.052, 0.042], 6, 10, 0.75, 0.90, 0.92, 0.92, 0.94, 0.0, true);
    }

    // Seated Protagonist on the crimson velvet passenger seat (3P view)
    if (!(st.gondolaFirstPerson || st.firstPerson || st.hideSeatedPlayer)) {
      const pZ = -0.32, pY = 0.56;
      for (const side of [-1, 1]) {
        mb.pushTube([P(side * 0.12, pY + 0.04, pZ + 0.06), P(side * 0.13, pY - 0.04, pZ + 0.44), P(side * 0.13, pY - 0.34, pZ + 0.50)],
          [0.085, 0.070, 0.055], 8, 7, 0.50, 0.78, 0.16, 0.17, 0.21, 0.0, true);
      }
      const torsoP = P(0, pY + 0.02, pZ - 0.04);
      mb.pushLathe(torsoP[0], torsoP[1], torsoP[2], [[0.24, 0.0, 0.65], [0.22, 0.28, 0.88], [0.25, 0.50, 0.94], [0.14, 0.64, 0.88]], 14, 7, 0.16, 0.17, 0.22, 0.0, true);
      const capeP = P(0, pY + 0.32, pZ - 0.06);
      mb.pushLathe(capeP[0], capeP[1], capeP[2], [[0.34, 0.0, 0.60], [0.28, 0.20, 0.92], [0.19, 0.28, 0.92]], 14, 7, 0.14, 0.15, 0.19, 0.0, true);
      const scarfP = P(0, pY + 0.58, pZ - 0.02);
      mb.pushLathe(scarfP[0], scarfP[1], scarfP[2], [[0.13, 0.0, 0.76], [0.14, 0.07, 0.90], [0.11, 0.13, 0.86]], 12, 10, 0.70, 0.12, 0.15, 0.02, true);
      const headP = P(0, pY + 0.68, pZ);
      mb.pushLathe(headP[0], headP[1], headP[2], [[0.068, 0.0, 0.68], [0.106, 0.13, 0.88], [0.065, 0.23, 0.86]], 12, 5, 0.78, 0.68, 0.60, 0.0, true);
      const hatP = P(0, pY + 0.86, pZ);
      mb.pushLathe(hatP[0], hatP[1], hatP[2], [[0.24, -0.01, 0.70], [0.25, 0.01, 0.92], [0.13, 0.03, 0.84], [0.115, 0.13, 0.95], [0.02, 0.16, 0.94]], 14, 7, 0.14, 0.15, 0.19, 0.0, true);
      // Warm hand-lantern resting beside her on the forward thwart
      const seatLan = P(-0.28, pY + 0.02, pZ + 0.42);
      mb.pushLathe(seatLan[0], seatLan[1], seatLan[2], [[0.065, 0, 0.95], [0.088, 0.09, 1.0], [0.078, 0.18, 1.0]], 12, 15, 1.0, 0.66, 0.22, 2.55, true);
    }
  }

  NS.buildDynamicVerts = function buildDynamicVerts(state, ravens, fftData, outBuf) {
    const st = state || {};
    const time = st.time ?? 0.0;
    if (outBuf && outBuf instanceof Float32Array) _dynMb.reset(outBuf);
    else _dynMb.len = 0;

    const camPos = st._frameCamPos || st.lastCamPos || null;
    const fovDeg = st._frameFovDeg || 60.0;
    const fovScale = clamp(60.0 / Math.max(12.0, fovDeg), 1.0, 5.0);
    const hasCam = !!(camPos && camPos.length >= 3);
    const distXZ = (x, z) => (hasCam ? Math.hypot(x - camPos[0], z - camPos[2]) : 0.0);

    // Honors state.showPlayer === false (when game_app.js uses src/character.js!)
    const drawPlayer = st.hidePlayer ? false : (st.showPlayer !== undefined ? !!st.showPlayer : (st.mode !== 'glide' && st.mode !== 'raven' && st.mode !== 'tram' && st.mode !== 'cinema' && st.mode !== 'gondola'));
    if (drawPlayer) {
      const px = st.px ?? st.playerX ?? st.x ?? (st.player ? st.player.x : undefined) ?? 0.0;
      const pz = st.pz ?? st.playerZ ?? st.z ?? (st.player ? st.player.z : undefined) ?? 26.0;
      const py = st.py ?? st.playerY ?? st.y ?? (st.player ? st.player.y : undefined) ?? getWalkableHeight(px, pz);
      const pyaw = st.pyaw ?? st.playerYaw ?? st.yaw ?? (st.player ? st.player.yaw : undefined) ?? 0.0;
      const speed = st.speed ?? st.moveSpeed ?? (st.player ? st.player.speed : undefined) ?? 0.0;
      const walkPhase = st.walkPhase ?? st.stridePhase ?? (st.player ? st.player.walkPhase : undefined) ?? 0.0;
      buildArticulatedProtagonist(_dynMb, px, py, pz, pyaw, speed, walkPhase, time, st.lanternOn !== undefined ? !!st.lanternOn : true, st.wind ?? st.weather ?? 0.65);
    }

    if (distXZ(PIANO_SPEC.pianoX, PIANO_SPEC.pianoZ) <= 45.0 * fovScale) {
      buildAudioReactivePianoKeys(_dynMb, fftData, time, !!(st.pianoPlaying || st.playingPiano), st.pianoKeyStates);
    }
    buildSwingingBelfryBells(_dynMb, time, st);

    // Gently bobbing moored canal & harbor gondolas (culled beyond 165m * fovScale)
    const gondolaCullDist = 165.0 * fovScale;
    for (let gi = 0; gi < MOORED_GONDOLAS.length; gi++) {
      if (st.mode === 'gondola' && gi === GONDOLA_DOCK.mooredIdx) continue;
      const g = MOORED_GONDOLAS[gi];
      if (distXZ(g.x, g.z) > gondolaCullDist) continue;
      buildGondola(_dynMb, g.x, g.y, g.z, g.yaw, time, gi);
    }
    let gondolaPose = null;
    if (st.mode === 'gondola') {
      gondolaPose = st.gondolaPose || getGondolaCruisePose(st.gondolaT ?? st.gondolaProgress ?? ((time * 0.008) % 1.0));
      buildActiveGondola(_dynMb, gondolaPose, time, st);
    }
    buildHarborSailboat(_dynMb, time);

    const tramPose = getTramPose(st.tramT ?? st.tramProgress ?? ((time * 0.0085) % 1.0));
    buildVintageMidnightTram(_dynMb, tramPose);

    // 4 Articulated Sheltering Black Cats (culled beyond 45m * fovScale)
    const catCullDist = 45.0 * fovScale;
    for (let ci = 0; ci < BLACK_CATS.length; ci++) {
      const cat = BLACK_CATS[ci];
      if (distXZ(cat.x, cat.z) <= catCullDist) {
        buildArticulatedBlackCat(_dynMb, cat, time);
      }
    }

    const wind = st.wind ?? st.weather ?? 0.65;

    // 1. Harbor Pier Crane Hanging Swaying Beacon Lantern (completes crane cable tip at [-197.0, pierY + 4.20 = 4.54, 319.0])
    {
      const cx = -197.0, cy = 4.54, cz = 319.0;
      const sx = Math.sin(time * 1.65 + 0.4) * (0.09 + wind * 0.06) + Math.cos(time * 2.9) * 0.025;
      const sz = Math.cos(time * 1.42 + 0.9) * (0.07 + wind * 0.05);
      _dynMb.pushTube([[cx, cy, cz], [cx + sx * 0.5, cy - 0.35, cz + sz * 0.5], [cx + sx, cy - 0.70, cz + sz]], [0.018, 0.016, 0.016], 4, 4, 0.6, 0.85, 0.22, 0.24, 0.28, 0.0, false);
      _dynMb.pushLathe(cx + sx, cy - 1.04, cz + sz, [[0.08, 0.0, 0.9], [0.16, 0.12, 1.0], [0.14, 0.28, 1.0], [0.06, 0.35, 0.92]], 12, 15, 1.0, 0.66, 0.22, 2.65, true);
      _dynMb.pushLathe(cx + sx, cy - 0.70, cz + sz, [[0.18, 0.0, 0.75], [0.07, 0.10, 0.92], [0.02, 0.18, 1.0]], 12, 11, 0.94, 0.76, 0.32, 0.12, true);
    }

    // 2. Wind-Swaying Brass Hanging Lanterns inside Chopin Rotunda Ceiling Ring + Flickering Candle Flame Tongues
    if (distXZ(PIANO_SPEC.cx, PIANO_SPEC.cz) <= 75.0 * fovScale) {
      const pCx = PIANO_SPEC.cx, pCz = PIANO_SPEC.cz, pFy = PIANO_SPEC.floorY;
      for (let li = 0; li < 4; li++) {
        const a = (li + 0.5) * (TWO_PI / 4) + 0.26;
        const hx = pCx + Math.cos(a) * 8.45, hy = pFy + 6.18, hz = pCz + Math.sin(a) * 8.45;
        const swX = Math.sin(time * 1.45 + li * 1.7) * (0.06 + wind * 0.045);
        const swZ = Math.cos(time * 1.28 + li * 2.1) * (0.05 + wind * 0.04);
        _dynMb.pushTube([[hx, hy, hz], [hx + swX * 0.5, hy - 0.42, hz + swZ * 0.5], [hx + swX, hy - 0.84, hz + swZ]], [0.014, 0.014, 0.014], 4, 11, 0.75, 0.95, 0.94, 0.76, 0.32, 0.08, false);
        _dynMb.pushLathe(hx + swX, hy - 1.14, hz + swZ, [[0.06, 0.0, 0.9], [0.13, 0.10, 1.0], [0.11, 0.24, 1.0], [0.05, 0.31, 0.92]], 12, 15, 1.0, 0.66, 0.22, 2.55, true);
        _dynMb.pushLathe(hx + swX, hy - 0.84, hz + swZ, [[0.14, 0.0, 0.76], [0.05, 0.09, 0.92], [0.015, 0.16, 1.0]], 12, 11, 0.94, 0.76, 0.32, 0.12, true);
      }
      // Deterministic flickering flame tips riding the 18 Chopin Rotunda candles
      const rCand = mulberry32(1107);
      for (let ci = 0; ci < 18; ci++) {
        const a = (ci / 18) * TWO_PI + 0.18;
        const distSouth = Math.abs(Math.atan2(Math.sin(a - Math.PI * 0.5), Math.cos(a - Math.PI * 0.5)));
        const rad = distSouth < 0.45 ? 5.8 + (ci % 2) * 3.8 : 3.2 + (ci % 3) * 1.9;
        const ch = 0.26 + rCand() * 0.56;
        rCand();
        const fx = pCx + Math.cos(a) * rad, fy = pFy + ch + 0.025, fz = pCz + Math.sin(a) * rad;
        const flick = 1.0 + Math.sin(time * 8.4 + ci * 2.3) * 0.18 + Math.cos(time * 13.7 + ci * 1.1) * 0.08;
        const swayX = Math.sin(time * 4.8 + ci * 1.9) * (0.014 + wind * 0.012);
        const swayZ = Math.cos(time * 4.1 + ci * 2.7) * (0.012 + wind * 0.010);
        const pB = [fx, fy, fz], pT = [fx + swayX, fy + 0.165 * flick, fz + swayZ];
        const wF = 0.032 * flick;
        _dynMb.pushTri(fx - wF, fy + 0.05, fz, fx + wF, fy + 0.05, fz, pT[0], pT[1], pT[2], 0, 0.4, 1, 0.4, 0.5, 1, 3, 1, 1, 1, 1.0, 0.84, 0.38, 4.8);
        _dynMb.pushTri(fx + wF, fy + 0.05, fz, fx - wF, fy + 0.05, fz, pT[0], pT[1], pT[2], 1, 0.4, 0, 0.4, 0.5, 1, 3, 1, 1, 1, 1.0, 0.84, 0.38, 4.8);
        _dynMb.pushTri(fx, fy + 0.05, fz - wF, fx, fy + 0.05, fz + wF, pT[0], pT[1], pT[2], 0, 0.4, 1, 0.4, 0.5, 1, 3, 1, 1, 1, 1.0, 0.84, 0.38, 4.8);
        _dynMb.pushTri(pB[0], pB[1], pB[2], fx + wF, fy + 0.05, fz, fx - wF, fy + 0.05, fz, 0.5, 0, 1, 0.4, 0, 0.4, 3, 1, 1, 1, 1.0, 0.72, 0.28, 4.4);
      }
      // 20 Wind-swirling fallen white rose petals drifting around Chopin Rotunda ONLY during moonlit_petals weather (R2)
      if (st.weatherId === 'moonlit_petals') {
        for (let pi = 0; pi < 20; pi++) {
          const orbA = time * (0.36 + (pi % 4) * 0.09) + pi * 0.94;
          const orbR = 3.2 + (pi % 5) * 1.45 + Math.sin(time * 0.8 + pi) * 0.45;
          const pxP = pCx + Math.cos(orbA) * orbR, pzP = pCz + Math.sin(orbA) * orbR;
          const pyP = pFy + 0.45 + ((pi * 0.37 + time * 0.22) % 2.4) + Math.sin(time * 2.4 + pi) * 0.18;
          _dynMb.pushRosePetal(pxP, pyP, pzP, 0.95 + (pi % 3) * 0.16, orbA + time * 1.4, Math.sin(time * 3.1 + pi) * 0.8);
        }
      }
    }

    // 3. Wind-Rippled Velvet Banners flanking Cathedral Parvis (multi-segment cloth wave!)
    for (const side of [-1, 1]) {
      const bx = side * 16.5, by = 5.10, bz = -55.0;
      _dynMb.pushTube([[bx - 0.42, by, bz], [bx + 0.42, by, bz]], [0.022, 0.022], 5, 11, 0.78, 0.96, 0.94, 0.76, 0.32, 0.10, true);
      const segs = 5, bH = 2.15, bW = 0.72;
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs, t1 = (s + 1) / segs;
        const y0 = by - t0 * bH, y1 = by - t1 * bH;
        const w0 = (0.04 + t0 * 0.22) * (0.65 + wind * 0.55);
        const w1 = (0.04 + t1 * 0.22) * (0.65 + wind * 0.55);
        const z0 = bz + Math.sin(time * 3.4 - t0 * 4.2 + side) * w0;
        const z1 = bz + Math.sin(time * 3.4 - t1 * 4.2 + side) * w1;
        const x0L = bx - bW * 0.5 + Math.cos(time * 2.2 - t0 * 2.8) * w0 * 0.28;
        const x0R = bx + bW * 0.5 + Math.cos(time * 2.2 - t0 * 2.8) * w0 * 0.28;
        const x1L = bx - bW * 0.5 + Math.cos(time * 2.2 - t1 * 2.8) * w1 * 0.28;
        const x1R = bx + bW * 0.5 + Math.cos(time * 2.2 - t1 * 2.8) * w1 * 0.28;
        _dynMb.pushQuad(x1L, y1, z1, x1R, y1, z1, x0R, y0, z0, x0L, y0, z0, 10, 0.78, 0.78, 0.92, 0.92, 0.52, 0.12, 0.16, 0.02, 0.9);
        _dynMb.pushQuad(x1R, y1, z1, x1L, y1, z1, x0L, y0, z0, x0R, y0, z0, 10, 0.68, 0.68, 0.82, 0.82, 0.44, 0.10, 0.14, 0.02, 0.9);
      }
    }

    if (Array.isArray(ravens)) {
      const maxRavens = Math.min(ravens.length, 24);
      for (let i = 0; i < maxRavens; i++) if (ravens[i]) buildArticulatedRaven(_dynMb, ravens[i], time, i);
    } else if (ravens == null) {
      for (let i = 0; i < 8; i++) {
        const spd = 0.22 + (i % 3) * 0.05;
        const a = time * spd + i * 0.8;
        const rad = (i < 4 ? 26.0 + i * 4.0 : 22.0 + (i - 4) * 5.0) + Math.sin(time * 0.4 + i) * 1.8;
        const cx = i < 4 ? 0.0 : 245.0, cz = i < 4 ? -40.0 : 185.0;
        const alt = 16.0 + (i % 4) * 3.5 + Math.sin(time * 0.75 + i * 1.6) * 1.4;
        const climbPitch = 0.06 + Math.cos(time * 0.75 + i * 1.6) * 0.12;
        buildArticulatedRaven(_dynMb, {
          x: cx + Math.cos(a) * rad, y: alt, z: cz + Math.sin(a) * rad,
          yaw: Math.atan2(-Math.sin(a), -Math.cos(a)), pitch: climbPitch,
          bank: 0.28 + Math.sin(time * 0.9 + i) * 0.08,
          flapPhase: time * 7.0 + i * 1.3, perched: false, scale: 1.05
        }, time, i);
      }
    }

    return { verts: _dynMb.buf, vertCount: _dynMb.vertCount, tramPose, gondolaPose };
  };

})(typeof window !== 'undefined' ? window : globalThis);


