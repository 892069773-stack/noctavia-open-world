// ===== MODULE: pbr_textures.js =====
/* ============================================================================
 * 《十一月的萧邦 · 夜曲》 (Nocturne 3D Open World) — ROUND 10 PHOTOREAL ART PASS
 * Hybrid Photogrammetry + Procedural PBR Texture, Macro-Variation & Decal Atlas Architect (WebGL2)
 *
 * Exports:
 *   window.NOCTURNE.PBR_LAYER_WORLD_SCALE  // Float32Array(31): metres per 1.0 UV tile synced to scanned assets
 *   window.NOCTURNE.createPBRTextures(gl) -> {
 *     albedoArray,       // TEXTURE_2D_ARRAY, 1024x1024x31, RGBA8 (linear PBR reflectance, 11 mips + up to 8x aniso)
 *     normalArray,       // TEXTURE_2D_ARRAY, 1024x1024x31, RGBA8 (RGB=OpenGL +X/+Y/+Z tangent normal, A=8-bit POM Height 0..255)
 *     ormArray,          // TEXTURE_2D_ARRAY, 1024x1024x31, RGBA8 (R=AO, G=Roughness, B=Metallic, A=PuddleMask/GlassMask)
 *     rainNormalTex,     // TEXTURE_2D, 256x256, RGBA8 (sharp seamless multi-ring expanding wave normals + height in A)
 *     petalTex,          // TEXTURE_2D, 256x256, RGBA8 (cupped pearlescent white rose petal + veins + soft alpha)
 *     mistTex,           // TEXTURE_2D, 256x256, RGBA8 (wispy turbulent FBM rain-curtain & drifting mist alpha puff)
 *     macroVariationTex, // TEXTURE_2D, 512x512, RGBA8 REPEAT (R=warm/cool tint, G=luma var, B=rough var, A=organic puddle/dampness clusters)
 *     decalAtlas,        // TEXTURE_2D, 2048x2048, RGBA8 CLAMP_TO_EDGE (linear PBR, 4x4 grid of 512x512 decals with 8px alpha guard)
 *     decalAtlasLayout,  // Metadata table of exact tile (col, row, u0, v0, u1, v1) rects for decalAtlas
 *     layerCount: 31,
 *     expectedCount,     // Number of embedded photogrammetry layers queued from window.NOCTURNE_PBR_ASSETS
 *     loadedCount,       // Number of embedded layers decoded & patched into GPU via texSubImage3D
 *     failedCount,       // Number of embedded layers that fell back to procedural (0 on healthy bundle)
 *     ready              // Promise resolving to this texture bundle once all async embedded layers settle
 *   }
 *
 * Frame-0 Zero-Stall Architecture:
 *   All 31 procedural PBR layers upload synchronously on Frame 0 (100% fallback safety).
 *   When offline-embedded `window.NOCTURNE_PBR_ASSETS` (CC0 Poly Haven scans) is present,
 *   all 14 photographic layers decode in parallel, convert sRGB->linear albedo, blend
 *   nocturnal wetness/puddle/moss/hardware masks, patch via gl.texSubImage3D, and rebuild mips.
 * ============================================================================ */
(function (global) {
  'use strict';

  const NOCTURNE = (global.NOCTURNE = global.NOCTURNE || {});
  NOCTURNE.INTERIOR_LAYER_FLAG = 32;
  NOCTURNE.PBR_LAYER_COUNT = 31;
  NOCTURNE.CHAR_ATLAS_FLAG = 64;

  // Shared 2048x2048 MakeHuman Character Atlas UV layout (OpenGL v=0 bottom -> v=1 top, synced with #165)
  NOCTURNE.CHAR_ATLAS_LAYOUT = {
    size: 2048,
    skin:      { u0: 0.00, v0: 0.000, u1: 0.75, v1: 0.750, subMat: 0 },
    eyes:      { u0: 0.75, v0: 0.000, u1: 1.00, v1: 0.250, subMat: 1 },
    teeth:     { u0: 0.75, v0: 0.250, u1: 1.00, v1: 0.500, subMat: 2 },
    eyebrows:  { u0: 0.75, v0: 0.500, u1: 1.00, v1: 0.625, subMat: 3 },
    eyelashes: { u0: 0.75, v0: 0.625, u1: 1.00, v1: 0.750, subMat: 3 },
    hairCards: { u0: 0.00, v0: 0.750, u1: 1.00, v1: 1.000, subMat: 4, cards: 4 }
  };

  // Per-preset linear skin/iris/hair/brow modulation tones (all 14 canonical presets + cast aliases)
  const CHAR_SKIN_TONES = {
    hero:           { tint: [0.96, 0.91, 0.87], age: 0.15, eyeTint: [0.34, 0.22, 0.14], hairTint: [0.09, 0.08, 0.09], browTint: [0.11, 0.09, 0.08], roughBias: -0.02 },
    gate_captain:   { tint: [0.92, 0.79, 0.69], age: 0.52, eyeTint: [0.28, 0.24, 0.18], hairTint: [0.22, 0.20, 0.19], browTint: [0.20, 0.18, 0.16], roughBias:  0.04 },
    mask_artisan:   { tint: [1.02, 0.95, 0.91], age: 0.20, eyeTint: [0.36, 0.22, 0.14], hairTint: [0.14, 0.09, 0.07], browTint: [0.16, 0.11, 0.09], roughBias: -0.03 },
    sacristan:      { tint: [0.90, 0.84, 0.78], age: 0.78, eyeTint: [0.40, 0.44, 0.46], hairTint: [0.56, 0.55, 0.53], browTint: [0.46, 0.44, 0.42], roughBias:  0.07 },
    watchmaker:     { tint: [0.88, 0.82, 0.75], age: 0.88, eyeTint: [0.34, 0.42, 0.48], hairTint: [0.64, 0.62, 0.59], browTint: [0.52, 0.50, 0.48], roughBias:  0.08 },
    archivist:      { tint: [0.98, 0.91, 0.86], age: 0.30, eyeTint: [0.28, 0.40, 0.34], hairTint: [0.22, 0.14, 0.10], browTint: [0.22, 0.15, 0.11], roughBias: -0.01 },
    florist:        { tint: [1.00, 0.90, 0.82], age: 0.18, eyeTint: [0.30, 0.44, 0.28], hairTint: [0.34, 0.18, 0.10], browTint: [0.28, 0.16, 0.10], roughBias: -0.03 },
    gondolier:      { tint: [0.88, 0.74, 0.62], age: 0.36, eyeTint: [0.28, 0.18, 0.11], hairTint: [0.10, 0.08, 0.07], browTint: [0.12, 0.09, 0.07], roughBias:  0.03 },
    bookseller:     { tint: [0.91, 0.82, 0.74], age: 0.62, eyeTint: [0.36, 0.28, 0.18], hairTint: [0.38, 0.35, 0.33], browTint: [0.32, 0.29, 0.27], roughBias:  0.05 },
    keeper:         { tint: [0.98, 0.93, 0.90], age: 0.14, eyeTint: [0.32, 0.38, 0.48], hairTint: [0.10, 0.09, 0.11], browTint: [0.13, 0.11, 0.12], roughBias: -0.02 },
    walker_m_young: { tint: [0.94, 0.86, 0.78], age: 0.22, eyeTint: [0.32, 0.22, 0.14], hairTint: [0.16, 0.12, 0.09], browTint: [0.16, 0.12, 0.09], roughBias:  0.00 },
    walker_m_mid:   { tint: [0.89, 0.78, 0.69], age: 0.54, eyeTint: [0.30, 0.36, 0.42], hairTint: [0.28, 0.24, 0.22], browTint: [0.24, 0.20, 0.18], roughBias:  0.04 },
    walker_f_young: { tint: [1.00, 0.92, 0.86], age: 0.18, eyeTint: [0.38, 0.26, 0.16], hairTint: [0.20, 0.13, 0.09], browTint: [0.19, 0.13, 0.10], roughBias: -0.02 },
    walker_f_mid:   { tint: [0.94, 0.85, 0.79], age: 0.48, eyeTint: [0.28, 0.38, 0.36], hairTint: [0.34, 0.28, 0.24], browTint: [0.28, 0.23, 0.20], roughBias:  0.03 }
  };
  CHAR_SKIN_TONES.lorenzo = CHAR_SKIN_TONES.gate_captain;
  CHAR_SKIN_TONES.sofia = CHAR_SKIN_TONES.mask_artisan;
  CHAR_SKIN_TONES.priest = CHAR_SKIN_TONES.sacristan;
  CHAR_SKIN_TONES.cathedral_priest = CHAR_SKIN_TONES.sacristan;
  CHAR_SKIN_TONES.lighthouse_keeper = CHAR_SKIN_TONES.sacristan;
  CHAR_SKIN_TONES.clara = CHAR_SKIN_TONES.archivist;
  CHAR_SKIN_TONES.librarian = CHAR_SKIN_TONES.archivist;
  CHAR_SKIN_TONES.violetta = CHAR_SKIN_TONES.florist;
  CHAR_SKIN_TONES.matteo = CHAR_SKIN_TONES.gondolier;
  CHAR_SKIN_TONES.silvia = CHAR_SKIN_TONES.keeper;
  CHAR_SKIN_TONES.cemetery_keeper = CHAR_SKIN_TONES.keeper;
  CHAR_SKIN_TONES.conductor = CHAR_SKIN_TONES.bookseller;
  CHAR_SKIN_TONES.pianist = CHAR_SKIN_TONES.hero;
  NOCTURNE.CHAR_SKIN_TONES = CHAR_SKIN_TONES;

  // Real-world metric scale (metres per 1.0 UV tile) synced to Round 13 2K-supersampled Poly Haven CC0 scans
  NOCTURNE.PBR_LAYER_WORLD_SCALE = new Float32Array([
    1.75, // L00: Venetian Belgian-block cobblestones (cobblestone_01)
    1.95, // L01: Istrian Gothic ashlar limestone (sandstone_blocks_05)
    2.00, // L02: Venetian terracotta coppi roof tiles (clay_roof_tiles_02)
    2.40, // L03: Gothic leaded stained glass / Venetian windows
    1.35, // L04: Forged dark wrought iron & lacquered ebony (rusty_metal_04)
    0.35, // L05: Carrara marble & luminous micro-pore skin detail
    1.55, // L06: Weathered European timber planks & wainscoting (weathered_planks)
    0.30, // L07: Tailored charcoal wool herringbone (poly_wool_herringbone)
    1.75, // L08: Interior herringbone oak parquet (herringbone_parquet)
    1.40, // L09: Interior pure Venetian marmorino lime wall plaster (plaster_grey_04)
    0.45, // L10: Venetian plush velvet drapery, rugs & upholstery (velour_velvet)
    0.60, // L11: Polished hammered brass & gold leaf
    2.00, // L12: Interior checkered veined European marble floor (floor_tiles_06)
    1.80, // L13: Library leather-bound bookshelves
    1.65, // L14: Aged dark oak cathedral doors + forged iron straps (dark_wooden_planks)
    1.20, // L15: Interior architectural ceiling & cornice plaster (white_plaster_02)
    1.55, // L16: Old Venetian terracotta clay brick (medieval_red_brick)
    1.70, // L17: Autumn park earth & fallen leaves (forest_ground_06)
    1.10, // L18: Gnarled Gothic tree bark (bark_brown_02)
    1.75, // L19: Peeling Venetian intonaco lime plaster (damaged_plaster)
    1.45, // L20: Patinated verdigris copper domes (green_metal_rust)
    0.30, // L21: Dedicated facial skin micro-pores & dermal redness
    0.40, // L22: Hair strands & iridescent raven plumage
    0.45, // L23: Cracked ivory plague mask & stitched leather
    0.45, // L24: Weathered oiled leather (Killer cloak, mask, harness, boots & upholstery)
    0.50, // L25: Tarnished antique brass (Killer goggles, rivets, crossguard & candlesticks)
    0.85, // L26: Forged dark iron / gondola lacquer (iron gates, Lantern_01 & gondolas)
    1.60, // L27: Venetian terrazzo & carved stone (palazzo terrazzo & campo wellheads/statues)
    2.10, // L28: Mossy wet alley cobblestones (narrow calli & campielli)
    2.20, // L29: Carved weathered Istrian ashlar stone (quays, bridge arches & palazzo rustication)
    2.40  // L30: Weathered teal-blue Venetian intonaco plaster (aged lagoon facades)
  ]);

  const TAU = Math.PI * 2.0;

  // Exact IEC 61966-2-1 sRGB byte [0..255] -> linear float [0..1] LUT (zero Math.pow in pixel loops!)
  const SRGB_TO_LIN_F32 = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255.0;
    SRGB_TO_LIN_F32[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  // Fast 2048-entry sine LUT: SIN_LUT[(cycles * SIN_LEN) & SIN_MASK] == sin(cycles * 2*PI)
  const SIN_BITS = 11;
  const SIN_LEN = 1 << SIN_BITS;
  const SIN_MASK = SIN_LEN - 1;
  const SIN_LUT = new Float32Array(SIN_LEN);
  for (let i = 0; i < SIN_LEN; i++) {
    SIN_LUT[i] = Math.sin((i / SIN_LEN) * TAU);
  }

  // Little-endian check for fast 32-bit packed RGBA writes
  const IS_LE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

  // --------------------------------------------------------------------------
  // Deterministic PRNG & Setup Utilities
  // --------------------------------------------------------------------------
  function makeRng(seed) {
    let s = seed >>> 0;
    return function next() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296.0;
    };
  }

  function hash2i(x, y, seed) {
    let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296.0;
  }

  function smoothstep(e0, e1, x) {
    let t = (x - e0) / (e1 - e0);
    if (t <= 0.0) return 0.0;
    if (t >= 1.0) return 1.0;
    return t * t * (3.0 - 2.0 * t);
  }

  // --------------------------------------------------------------------------
  // Fast Fused Periodic 2D Chaikin B-Spline Subdivision (C1-smooth, seamless)
  // --------------------------------------------------------------------------
  function upsample2D(src, n) {
    const n2 = n << 1;
    const m = n - 1;
    const dst = new Float32Array(n2 * n2);
    for (let y = 0; y < n; y++) {
      const rC = y * n;
      const rM = ((y - 1) & m) * n;
      const rP = ((y + 1) & m) * n;
      const d0 = (y << 1) * n2;
      const d1 = d0 + n2;
      for (let x = 0; x < n; x++) {
        const xm = (x - 1) & m;
        const xp = (x + 1) & m;

        const cC = src[rC + x];
        const cL = src[rC + xm];
        const cR = src[rC + xp];

        const mC = src[rM + x];
        const mL = src[rM + xm];
        const mR = src[rM + xp];

        const pC = src[rP + x];
        const pL = src[rP + xm];
        const pR = src[rP + xp];

        const hCL = cC * 0.75 + cL * 0.25;
        const hCR = cC * 0.75 + cR * 0.25;
        const hML = mC * 0.75 + mL * 0.25;
        const hMR = mC * 0.75 + mR * 0.25;
        const hPL = pC * 0.75 + pL * 0.25;
        const hPR = pC * 0.75 + pR * 0.25;

        const x2 = x << 1;
        dst[d0 + x2] = hCL * 0.75 + hML * 0.25;
        dst[d0 + x2 + 1] = hCR * 0.75 + hMR * 0.25;
        dst[d1 + x2] = hCL * 0.75 + hPL * 0.25;
        dst[d1 + x2 + 1] = hCR * 0.75 + hPR * 0.25;
      }
    }
    return dst;
  }

  function upsampleX(src, w, h) {
    const w2 = w << 1;
    const m = w - 1;
    const dst = new Float32Array(w2 * h);
    for (let y = 0; y < h; y++) {
      const sOff = y * w;
      const dOff = y * w2;
      for (let x = 0; x < w; x++) {
        const c = src[sOff + x] * 0.75;
        dst[dOff + (x << 1)] = c + src[sOff + ((x - 1) & m)] * 0.25;
        dst[dOff + (x << 1) + 1] = c + src[sOff + ((x + 1) & m)] * 0.25;
      }
    }
    return dst;
  }

  function upsampleY(src, w, h) {
    const h2 = h << 1;
    const m = h - 1;
    const dst = new Float32Array(w * h2);
    for (let y = 0; y < h; y++) {
      const sRow = y * w;
      const mRow = ((y - 1) & m) * w;
      const pRow = ((y + 1) & m) * w;
      const d0 = (y << 1) * w;
      const d1 = d0 + w;
      for (let x = 0; x < w; x++) {
        const c = src[sRow + x] * 0.75;
        dst[d0 + x] = c + src[mRow + x] * 0.25;
        dst[d1 + x] = c + src[pRow + x] * 0.25;
      }
    }
    return dst;
  }

  function normalizeField(arr, signed) {
    let mn = 1e9;
    let mx = -1e9;
    const len = arr.length;
    for (let i = 0; i < len; i++) {
      const v = arr[i];
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
    const inv = mx > mn ? 1.0 / (mx - mn) : 1.0;
    if (signed) {
      const s2 = inv * 2.0;
      for (let i = 0; i < len; i++) arr[i] = (arr[i] - mn) * s2 - 1.0;
    } else {
      for (let i = 0; i < len; i++) arr[i] = (arr[i] - mn) * inv;
    }
    return arr;
  }

  function makePeriodicFbm(size, seed, weightsBySize, signed) {
    let s = seed >>> 0;
    let n = 4;
    let buf = new Float32Array(n * n);
    const w0 = weightsBySize[4] || 0.0;
    if (w0 !== 0.0) {
      for (let i = 0; i < buf.length; i++) {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        buf[i] = (((t ^ (t >>> 14)) >>> 0) * 4.656612873077393e-10 - 1.0) * w0;
      }
    }
    while (n < size) {
      buf = upsample2D(buf, n);
      n <<= 1;
      const w = weightsBySize[n] || 0.0;
      if (w !== 0.0) {
        const len = buf.length;
        for (let i = 0; i < len; i++) {
          s = (s + 0x6d2b79f5) >>> 0;
          let t = Math.imul(s ^ (s >>> 15), 1 | s);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          buf[i] += (((t ^ (t >>> 14)) >>> 0) * 4.656612873077393e-10 - 1.0) * w;
        }
      }
    }
    return normalizeField(buf, !!signed);
  }

  function makeAnisoVertNoise(size, seed) {
    let s = seed >>> 0;
    let w = 16;
    let h = 4;
    let buf = new Float32Array(w * h);

    function inject(arr, amp) {
      const len = arr.length;
      for (let i = 0; i < len; i++) {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        arr[i] += (((t ^ (t >>> 14)) >>> 0) * 4.656612873077393e-10 - 1.0) * amp;
      }
    }

    inject(buf, 1.0);
    buf = upsampleX(buf, w, h); w <<= 1; inject(buf, 0.78);
    buf = upsampleY(upsampleX(buf, w, h), w << 1, h); w <<= 1; h <<= 1; inject(buf, 0.68);
    buf = upsampleY(upsampleX(buf, w, h), w << 1, h); w <<= 1; h <<= 1; inject(buf, 0.50);
    buf = upsampleY(upsampleX(buf, w, h), w << 1, h); w <<= 1; h <<= 1; inject(buf, 0.34);
    if (size >= 1024) {
      buf = upsampleY(upsampleX(buf, w, h), w << 1, h); w <<= 1; h <<= 1; inject(buf, 0.22);
    }
    while (w < size) { buf = upsampleX(buf, w, h); w <<= 1; }
    while (h < size) { buf = upsampleY(buf, w, h); h <<= 1; }
    return normalizeField(buf, false);
  }

  // --------------------------------------------------------------------------
  // Fast Periodic 3x3 Isotropic Scharr Heightfield -> OpenGL Tangent Normal (RGB) + 8-Bit POM Height (A)
  // Row y=0 corresponds to v=0 (bottom), y=size-1 corresponds to v=1 (top).
  // Rotational-invariance [3, 10, 3]/16 kernel sharpens 45-deg stone bevels & micro-chips with zero Nyquist aliasing.
  // --------------------------------------------------------------------------
  function heightToNormalAndDisp(heightBuf, normalU8, normalU32, size, strength) {
    const mask = size - 1;
    const scale = strength * (size / 512.0) * 0.0625;
    if (IS_LE && normalU32) {
      for (let y = 0; y < size; y++) {
        const yDn = ((y - 1) & mask) * size;
        const yC = y * size;
        const yUp = ((y + 1) & mask) * size;
        for (let x = 0; x < size; x++) {
          const xL = (x - 1) & mask;
          const xR = (x + 1) & mask;
          const idx = yC + x;

          const hTL = heightBuf[yUp + xL], hTC = heightBuf[yUp + x], hTR = heightBuf[yUp + xR];
          const hML = heightBuf[yC + xL],  hMC = heightBuf[idx],     hMR = heightBuf[yC + xR];
          const hBL = heightBuf[yDn + xL], hBC = heightBuf[yDn + x], hBR = heightBuf[yDn + xR];

          const nx = ((hTL - hTR) * 3.0 + (hML - hMR) * 10.0 + (hBL - hBR) * 3.0) * scale;
          const ny = ((hBL - hTL) * 3.0 + (hBC - hTC) * 10.0 + (hBR - hTR) * 3.0) * scale;
          const invLen = 127.5 / Math.sqrt(nx * nx + ny * ny + 1.0);

          let r = (nx * invLen + 128.0) | 0;
          let g = (ny * invLen + 128.0) | 0;
          let b = (invLen + 128.0) | 0;
          let a = (hMC * 255.0 + 0.5) | 0;
          if (r < 0) r = 0; else if (r > 255) r = 255;
          if (g < 0) g = 0; else if (g > 255) g = 255;
          if (b < 0) b = 0; else if (b > 255) b = 255;
          if (a < 0) a = 0; else if (a > 255) a = 255;

          normalU32[idx] = (a << 24) | (b << 16) | (g << 8) | r;
        }
      }
    } else {
      for (let y = 0; y < size; y++) {
        const yDn = ((y - 1) & mask) * size;
        const yC = y * size;
        const yUp = ((y + 1) & mask) * size;
        for (let x = 0; x < size; x++) {
          const xL = (x - 1) & mask;
          const xR = (x + 1) & mask;
          const idx = yC + x;

          const hTL = heightBuf[yUp + xL], hTC = heightBuf[yUp + x], hTR = heightBuf[yUp + xR];
          const hML = heightBuf[yC + xL],  hMC = heightBuf[idx],     hMR = heightBuf[yC + xR];
          const hBL = heightBuf[yDn + xL], hBC = heightBuf[yDn + x], hBR = heightBuf[yDn + xR];

          const nx = ((hTL - hTR) * 3.0 + (hML - hMR) * 10.0 + (hBL - hBR) * 3.0) * scale;
          const ny = ((hBL - hTL) * 3.0 + (hBC - hTC) * 10.0 + (hBR - hTR) * 3.0) * scale;
          const invLen = 127.5 / Math.sqrt(nx * nx + ny * ny + 1.0);

          const o = idx << 2;
          normalU8[o] = nx * invLen + 128.0;
          normalU8[o + 1] = ny * invLen + 128.0;
          normalU8[o + 2] = invLen + 128.0;
          normalU8[o + 3] = hMC * 255.0;
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // Helper: Precompute Irregular Periodic Cell Boundaries + O(1) Span LUT
  // --------------------------------------------------------------------------
  function buildSpanLUT(edges, count, lutSize) {
    const lut = new Uint8Array(lutSize);
    let span = 0;
    for (let i = 0; i < lutSize; i++) {
      const u = (i + 0.5) / lutSize;
      while (span < count - 1 && u >= edges[span + 1]) span++;
      lut[i] = span;
    }
    return lut;
  }

  function buildPeriodicRowSplits(rowCount, minCols, maxCols, seed) {
    const rng = makeRng(seed);
    const rows = new Array(rowCount);
    for (let r = 0; r < rowCount; r++) {
      const count = minCols + Math.floor(rng() * (maxCols - minCols + 1));
      const raw = new Float32Array(count);
      let sum = 0.0;
      for (let c = 0; c < count; c++) {
        const w = 0.74 + rng() * 0.52;
        raw[c] = w;
        sum += w;
      }
      const edges = new Float32Array(count + 1);
      const invW = new Float32Array(count);
      let acc = 0.0;
      edges[0] = 0.0;
      for (let c = 0; c < count; c++) {
        const width = raw[c] / sum;
        acc += width;
        edges[c + 1] = acc;
        invW[c] = 1.0 / width;
      }
      edges[count] = 1.0;
      rows[r] = {
        count,
        edges,
        invW,
        lut: buildSpanLUT(edges, count, 1024),
        phase: (r & 1) * 0.47 + rng() * 0.14
      };
    }
    return rows;
  }

  // ==========================================================================
  // LAYER 0: Wet Venetian Belgian-Block Arched Cobblestones (1024x1024)
  // ==========================================================================
  function generateLayer0Cobblestones(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;

    const NUM_ROWS = 10;
    const rowSplits = buildPeriodicRowSplits(NUM_ROWS, 7, 9, 1011);

    const archWaveX = new Float32Array(S);
    for (let x = 0; x < S; x++) {
      archWaveX[x] = Math.sin(x * invS * TAU * 2.0) * 0.28;
    }

    const MAX_COLS = 10;
    const STR = 8;
    const props = new Float32Array(NUM_ROWS * MAX_COLS * STR);
    for (let r = 0; r < NUM_ROWS; r++) {
      const cnt = rowSplits[r].count;
      for (let c = 0; c < cnt; c++) {
        const h1 = hash2i(c, r, 17);
        const h2 = hash2i(c, r, 53);
        const h3 = hash2i(c, r, 97);
        const h4 = hash2i(c, r, 139);
        const h5 = hash2i(c, r, 191);
        let sr, sg, sb;
        // Round 7: Deep rain-soaked Venetian basalt, trachyte & dark porphyry setts (linear PBR)
        if (h1 < 0.30) {
          sr = 0.048 + h2 * 0.024; sg = 0.055 + h2 * 0.026; sb = 0.070 + h2 * 0.030;
        } else if (h1 < 0.64) {
          sr = 0.062 + h2 * 0.028; sg = 0.066 + h2 * 0.028; sb = 0.076 + h2 * 0.030;
        } else if (h1 < 0.86) {
          sr = 0.078 + h2 * 0.028; sg = 0.074 + h2 * 0.026; sb = 0.070 + h2 * 0.024;
        } else {
          sr = 0.090 + h2 * 0.028; sg = 0.068 + h2 * 0.022; sb = 0.064 + h2 * 0.020;
        }
        const pOff = (r * MAX_COLS + c) * STR;
        props[pOff] = sr;
        props[pOff + 1] = sg;
        props[pOff + 2] = sb;
        props[pOff + 3] = 0.82 + h3 * 0.18;
        props[pOff + 4] = (h4 - 0.5) * 0.11;
        props[pOff + 5] = (h5 - 0.5) * 0.11;
        props[pOff + 6] = (h3 - 0.5) * 0.07;
      }
    }

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, v0 = 0.0, vBase = 0.0, wyRow = 0, wxRow = 0;
    let curRowIdx = 0;
    let rPhase = rowSplits[0].phase;
    let rLut = rowSplits[0].lut;
    let rEdges = rowSplits[0].edges;
    let rInvW = rowSplits[0].invW;
    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v0 = y * invS;
        vBase = v0 * NUM_ROWS;
        wyRow = ((y + 683) & mask) * S;
        wxRow = ((y + 211) & mask) * S;
      }
      const u0 = x * invS;

      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const wx = nLow[wxRow + ((x + 719) & mask)] * 2.0 - 1.0;
      const wy = nLow[wyRow + ((x + 341) & mask)] * 2.0 - 1.0;

      let vCourse = vBase + archWaveX[x] + wy * 0.072;
      if (vCourse < 0.0) vCourse += NUM_ROWS;
      else if (vCourse >= NUM_ROWS) vCourse -= NUM_ROWS;
      const rowIdx = vCourse | 0;
      const fv = vCourse - rowIdx;

      if (rowIdx !== curRowIdx) {
        curRowIdx = rowIdx;
        const rowInfo = rowSplits[rowIdx];
        rPhase = rowInfo.phase;
        rLut = rowInfo.lut;
        rEdges = rowInfo.edges;
        rInvW = rowInfo.invW;
      }
      let uShifted = u0 + rPhase + wx * 0.010;
      uShifted -= (uShifted | 0);
      if (uShifted < 0.0) uShifted += 1.0;

      let colIdx = rLut[(uShifted * 1024.0) & 1023];
      if (uShifted < rEdges[colIdx]) colIdx--;
      else if (uShifted >= rEdges[colIdx + 1]) colIdx++;

      const uStart = rEdges[colIdx];
      const fu = (uShifted - uStart) * rInvW[colIdx];
      const stoneW = rEdges[colIdx + 1] - uStart;

        const du = (fu < 0.5 ? fu : 1.0 - fu) * stoneW * NUM_ROWS;
        const dv = fv < 0.5 ? fv : 1.0 - fv;

        const edgeJitter = (md - 0.5) * 0.036 + (hi - 0.5) * 0.022;
        const dU = du - 0.072;
        const dV = dv - 0.072;
        const qx = 0.15 > dU ? 0.15 - dU : 0.0;
        const qy = 0.15 > dV ? 0.15 - dV : 0.0;
        let cornerCut = 0.0;
        if (qx > 0.0 && qy > 0.0) {
          cornerCut = (Math.sqrt(qx * qx + qy * qy) - (qx > qy ? qx : qy)) * 0.55;
        }
        const edgeDist = (dU < dV ? dU : dV) - cornerCut + edgeJitter;

        let t = (edgeDist + 0.016) * 20.0;
        const stoneMask = t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t);

        t = (edgeDist + 0.005) * 6.25;
        const bevel = t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t);

        const cx = fu * 2.0 - 1.0;
        const cy = fv * 2.0 - 1.0;
        let r2 = (cx * cx + cy * cy) * 0.44;
        if (r2 > 1.0) r2 = 1.0;

        const pOff = (rowIdx * MAX_COLS + colIdx) * STR;
        const wearDome = 1.0 - r2 * 0.20;
        const tilt = cx * props[pOff + 4] + cy * props[pOff + 5];
        // Hand-chiselled Belgian-block masegni micro-toolmarks + mineral feldspar/mica grain + 3-octave bevel edge chipping
        const chiselA = SIN_LUT[((u0 * 64.0 + v0 * 24.0 + (md - 0.5) * 1.6) * SIN_LEN) & SIN_MASK] * 0.021;
        const chiselB = SIN_LUT[((u0 * 112.0 - v0 * 48.0 + hi * 1.4) * SIN_LEN) & SIN_MASK] * 0.015;
        const hiB = nHigh[((y + 373) & mask) * S + ((x + 547) & mask)];
        const microMineral = (hi - 0.5) * 0.120 + (hiB - 0.5) * 0.064 + (md - 0.5) * 0.062 + chiselA + chiselB;

        // Multi-octave bevel edge chipping (coarse corner spalls + medium joint-lip fractures + micro crystal chips)
        let edgeChip = 0.0;
        if (edgeDist > -0.014 && edgeDist < 0.062) {
          const band = 1.0 - (edgeDist < 0.0 ? -edgeDist * 71.4 : edgeDist * 16.129);
          if (band > 0.0) {
            const oct1 = md > 0.60 ? (md - 0.60) * 0.42 : 0.0;
            const oct2 = hi > 0.64 ? (hi - 0.64) * 0.34 : 0.0;
            const oct3 = (hi > 0.54 && hiB > 0.68) ? (hiB - 0.68) * 0.28 : 0.0;
            edgeChip = band * (oct1 + oct2 + oct3);
          }
        }

        const mortarH = 0.045 + hi * 0.055 + md * 0.045;
        let stoneH = 0.23 + bevel * (0.75 * props[pOff + 3] * wearDome + tilt) + microMineral - edgeChip;
        if (stoneH < 0.0) stoneH = 0.0; else if (stoneH > 1.0) stoneH = 1.0;
        const h = mortarH + (stoneH - mortarH) * stoneMask;
        heightBuf[idx] = h;

        // Precision ORM.a puddle-basin mask:
        // Strictly 0 on raised stone crowns; crisp 0..255 pooling inside mortar joints, depressions & wheel ruts!
        const rutDistA = Math.abs(u0 - 0.24 + (lo - 0.5) * 0.07);
        const rutDistB = Math.abs(u0 - 0.76 + (md - 0.5) * 0.07);
        const rutDist = rutDistA < rutDistB ? rutDistA : rutDistB;
        let tRut = (0.15 - rutDist) * 9.5;
        const wheelRut = tRut <= 0.0 ? 0.0 : tRut >= 1.0 ? 1.0 : tRut * tRut * (3.0 - 2.0 * tRut);

        // Crown mask: drops sharply to 0.0 on raised stone tops (h >= 0.66) so stone crowns stand proud above puddles
        let tCrown = (0.66 - h) * 4.545;
        const basinAllowance = tCrown <= 0.0 ? 0.0 : tCrown >= 1.0 ? 1.0 : tCrown * tCrown * (3.0 - 2.0 * tCrown);

        const macroPoolField = lo * 0.60 + md * 0.24 + wheelRut * 0.36;
        t = (macroPoolField - 0.36) * 3.333;
        const poolArea = t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t);

        // Mortar troughs fill deeply (0.88..1.00) while low bevels & wheel-rut basins pool crisply (0..0.95), crowns strictly 0!
        const troughPool = (1.0 - stoneMask) * (0.88 + poolArea * 0.12);
        const rutDepressionPool = basinAllowance * poolArea * (0.68 + wheelRut * 0.32);
        let puddle = troughPool > rutDepressionPool ? troughPool : rutDepressionPool;
        if (stoneMask > 0.84 && h > 0.66) puddle = 0.0;

        // Crisp crystalline mineral grain + worn glistening wet stone crown highlight + chiselled bevel catchlight
        const mineralGrain = (hi - 0.5) * 0.038 + (hiB - 0.5) * 0.024 + (md - 0.5) * 0.020;
        const micaSpark = hi > 0.84 && hiB > 0.78 ? 0.026 : 0.0;
        const bevelEdge = bevel > 0.10 && bevel < 0.96 ? bevel * (1.0 - bevel) * 4.0 * 0.028 : 0.0;
        const wornHL = (wearDome > 0.82 ? (wearDome - 0.82) * 0.13 : 0.0) + bevelEdge - edgeChip * 0.08;
        let ar = props[pOff] + mineralGrain + wornHL + micaSpark;
        let ag = props[pOff + 1] + mineralGrain + wornHL + micaSpark;
        let ab = props[pOff + 2] + mineralGrain * 0.96 + wornHL * 1.08 + micaSpark * 1.15;

        const mmBase = lo * 0.6 + md * 0.4;
        const mmT = mmBase > 0.58 ? (mmBase >= 0.82 ? 1.0 : (mmBase - 0.58) * 4.167) : 0.0;
        const mortarMoss = (1.0 - stoneMask) * mmT * (1.0 - poolArea * 0.62);
        const mr = 0.015 + hi * 0.012;
        const mg = 0.019 + hi * 0.013 + mortarMoss * 0.048;
        const mb = 0.023 + hi * 0.013 - mortarMoss * 0.008;

        ar = mr + (ar - mr) * stoneMask;
        ag = mg + (ag - mg) * stoneMask;
        ab = mb + (ab - mb) * stoneMask;

        // Strong water-saturation darkening (~0.34x effective wet basalt depth in puddles) with cool specular tint
        const wetFactor = 1.0 - 0.50 * puddle;
        ar *= wetFactor;
        ag *= wetFactor * (1.0 + 0.03 * puddle);
        ab *= wetFactor * (1.0 + 0.09 * puddle);

        // Deep mortar/grout AO cavities (0.028..0.058 in recessed joints) + crisp bevel cavity rim
        const mAO = 0.028 + md * 0.030;
        const stoneAO = 0.66 + bevel * 0.34 - (1.0 - wearDome) * 0.10 - edgeChip * 0.48;
        let ao = mAO + (stoneAO - mAO) * stoneMask;
        if (ao < 0.025) ao = 0.025; else if (ao > 1.0) ao = 1.0;

        // Glossy rain-slicked worn stone crowns (0.15..0.30) vs rougher chipped flanks (0.38..0.52) vs pooled water (0.042..0.070)
        const crownGloss = wearDome > 0.80 ? (wearDome - 0.80) * 0.55 : 0.0;
        let sRough = 0.22 + props[pOff + 6] - crownGloss + (1.0 - wearDome) * 0.26 + (1.0 - bevel) * 0.14 + edgeChip * 0.28 + (md - 0.5) * 0.06 + (hiB - 0.5) * 0.03;
        if (sRough < 0.15) sRough = 0.15; else if (sRough > 0.50) sRough = 0.50;
        let mRough = 0.76 + (1.0 - hi) * 0.09 + (1.0 - md) * 0.04;
        if (mRough < 0.72) mRough = 0.72; else if (mRough > 0.88) mRough = 0.88;
        const baseRough = mRough + (sRough - mRough) * stoneMask;
        const rough = baseRough + ((0.042 + hi * 0.024) - baseRough) * (puddle * 0.92);
        const metal = 0.0;

        const o = idx << 2;
        albedoOut[o] = ar * 255.0;
        albedoOut[o + 1] = ag * 255.0;
        albedoOut[o + 2] = ab * 255.0;
        albedoOut[o + 3] = 255;

        ormOut[o] = ao * 255.0;
        ormOut[o + 1] = rough * 255.0;
        ormOut[o + 2] = metal * 255.0;
        ormOut[o + 3] = puddle * 255.0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 12.6);
  }

  // ==========================================================================
  // LAYER 1: Istrian Venetian Limestone & Canal Ashlar (Pietra d'Istria, 1024x1024)
  // Crisp dressed blocks, karst micro-pitting, acqua alta capillary tide-stain & salt crust
  // ==========================================================================
  function generateLayer1GothicAshlar(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    // Monumental multi-scale Venetian Istrian ashlar courses (tall dressed courses + slender tie courses)
    const courseWeights = [1.34, 0.74, 1.18, 0.84, 1.28, 0.78, 1.06, 0.78];
    const NUM_COURSES = courseWeights.length;
    const courseEdges = new Float32Array(NUM_COURSES + 1);
    const courseInvH = new Float32Array(NUM_COURSES);
    let cSum = 0.0;
    for (let i = 0; i < NUM_COURSES; i++) cSum += courseWeights[i];
    let cAcc = 0.0;
    for (let i = 0; i < NUM_COURSES; i++) {
      const h = courseWeights[i] / cSum;
      courseEdges[i] = cAcc;
      courseInvH[i] = 1.0 / h;
      cAcc += h;
    }
    courseEdges[NUM_COURSES] = 1.0;
    const courseLUT = buildSpanLUT(courseEdges, NUM_COURSES, 1024);

    const blockSplits = buildPeriodicRowSplits(NUM_COURSES, 3, 5, 2027);

    const MAX_B = 6;
    const STR = 6; // r, g, b, depth, roughBias, chiselSign
    const props = new Float32Array(NUM_COURSES * MAX_B * STR);
    for (let r = 0; r < NUM_COURSES; r++) {
      const cnt = blockSplits[r].count;
      for (let c = 0; c < cnt; c++) {
        const h1 = hash2i(c, r, 211);
        const h2 = hash2i(c, r, 257);
        const h3 = hash2i(c, r, 307);
        const h4 = hash2i(c, r, 353);
        // Round 8: Authentic cool pearl-ivory Venetian Istrian limestone (crisp on quays, Ponti, quoins & ogee frames)
        const base = 0.228 + h1 * 0.104;
        const warm = (h2 - 0.5) * 0.034;
        const pOff = (r * MAX_B + c) * STR;
        props[pOff] = base + warm * 0.78;
        props[pOff + 1] = base - 0.004 + warm * 0.34;
        props[pOff + 2] = base - 0.012 - warm * 0.68;
        props[pOff + 3] = 0.84 + h3 * 0.16;
        props[pOff + 4] = (h2 - 0.5) * 0.10;
        props[pOff + 5] = h4 < 0.5 ? 1.0 : -1.0; // alternating hand-pitched diagonal mason chisel stroke!
      }
    }

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, v0 = 0.0, chiselBase = 0.0, lowWallWave = 0.0, wyRow = 0, wxRow = 0, hiBRow = 0;
    let curCIdx = 0;
    let vStart = courseEdges[0], cH = courseEdges[1] - vStart, cInvH = courseInvH[0];
    let bPhase = blockSplits[0].phase;
    let bLut = blockSplits[0].lut;
    let bEdges = blockSplits[0].edges;
    let bInvW = blockSplits[0].invW;
    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v0 = y * invS;
        chiselBase = v0 * 224.0;
        // Seamless C-infinity periodic Venetian acqua alta capillary tide envelope peaking at lower courses
        lowWallWave = SIN_LUT[((((v0 - 0.14) * SIN_LEN) | 0) + 512) & SIN_MASK] * 0.5 + 0.5;
        wyRow = ((y + 683) & mask) * S;
        wxRow = ((y + 211) & mask) * S;
        hiBRow = ((y + 419) & mask) * S;
      }
      const u0 = x * invS;

        const lo = nLow[idx];
        const md = nMid[idx];
        const hi = nHigh[idx];
        const vt = nVert[idx];
        const wx = nLow[wxRow + ((x + 719) & mask)] * 2.0 - 1.0;
        const wy = nLow[wyRow + ((x + 341) & mask)] * 2.0 - 1.0;

        let vW = v0 + wy * 0.0038;
        if (vW < 0.0) vW += 1.0; else if (vW >= 1.0) vW -= 1.0;
        let cIdx = courseLUT[(vW * 1024.0) & 1023];
        if (vW < courseEdges[cIdx]) cIdx--;
        else if (vW >= courseEdges[cIdx + 1]) cIdx++;

        if (cIdx !== curCIdx) {
          curCIdx = cIdx;
          vStart = courseEdges[cIdx];
          cH = courseEdges[cIdx + 1] - vStart;
          cInvH = courseInvH[cIdx];
          const bInfo = blockSplits[cIdx];
          bPhase = bInfo.phase;
          bLut = bInfo.lut;
          bEdges = bInfo.edges;
          bInvW = bInfo.invW;
        }
        const fv = (vW - vStart) * cInvH;

        let uW = u0 + bPhase + wx * 0.0038;
        uW -= (uW | 0);
        if (uW < 0.0) uW += 1.0;
        let bIdx = bLut[(uW * 1024.0) & 1023];
        if (uW < bEdges[bIdx]) bIdx--;
        else if (uW >= bEdges[bIdx + 1]) bIdx++;

        const uStart = bEdges[bIdx];
        const bW = bEdges[bIdx + 1] - uStart;
        const fu = (uW - uStart) * bInvW[bIdx];

        const du = (fu < 0.5 ? fu : 1.0 - fu) * bW;
        const dv = (fv < 0.5 ? fv : 1.0 - fv) * cH;
        const dMin = du < dv ? du : dv;

        const dEdge = dMin - 0.0060 + (md - 0.5) * 0.0032 + (hi - 0.5) * 0.0020;

        let t = (dEdge + 0.0016) * 240.0;
        const blockMask = t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t);

        t = (dEdge + 0.0006) * 80.0;
        const bevel = t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t);

        const pOff = (cIdx * MAX_B + bIdx) * STR;
        // Crisp Venetian dressed-stone drafted perimeter margin + diagonal mason claw-chisel toolmarks
        const chiselSign = props[pOff + 5];
        const inDraftMargin = dEdge > 0.003 && dEdge < 0.020;
        const draftedScale = inDraftMargin ? 0.28 : 1.0;
        const diagTool = SIN_LUT[(((u0 * 144.0 + v0 * 96.0 * chiselSign + (md - 0.5) * 1.3 + 256.0)) * SIN_LEN) & SIN_MASK];
        const crossTool = SIN_LUT[((chiselBase + md * 1.5) * SIN_LEN) & SIN_MASK];
        const chisel = (diagTool * 0.011 * draftedScale + crossTool * 0.005) * (0.45 + 0.55 * hi);

        // Subtle Istrian karst rock-face pillowing + pinpoint limestone micro-pitting + fine calcitic vein
        const cxB = fu * 2.0 - 1.0;
        const cyB = fv * 2.0 - 1.0;
        let swellR = (cxB * cxB + cyB * cyB) * 0.35;
        if (swellR > 1.0) swellR = 1.0;
        const rockSwell = (1.0 - swellR) * 0.042;
        const hiB = nHigh[hiBRow + ((x + 613) & mask)];
        const microGrain = (hi - 0.5) * 0.064 + (hiB - 0.5) * 0.040 + (md - 0.5) * 0.040;
        // Multi-octave ashlar arris & corner bevel chipping (bed-joint spalls + corner fractures + micro chisel nicks)
        const bedSpall = dv < 0.024 && hi > 0.62 ? (0.024 - dv) * 41.667 * (hi - 0.62) * 0.52 : 0.0;
        const headSpall = du < 0.022 && md > 0.64 ? (0.022 - du) * 45.455 * (md - 0.64) * 0.44 : 0.0;
        const cornerChip = (du < 0.030 && dv < 0.030 && hiB > 0.56)
          ? (1.0 - (du > dv ? du : dv) * 33.333) * (hiB - 0.56) * 0.58
          : 0.0;
        const edgeSpall = bedSpall + headSpall + cornerChip;

        // Karst limestone weathering pits + sharp micro-pitting pinholes
        const pitRaw = hi * 0.62 + md * 0.38;
        let pit = 0.0;
        if (pitRaw > 0.72) {
          t = (pitRaw - 0.72) * 4.545;
          if (t > 1.0) t = 1.0;
          pit = t * t * (3.0 - 2.0 * t) * 0.21;
        }
        if (hi > 0.79 && hiB > 0.74) {
          pit += (hi - 0.79) * (hiB - 0.74) * 3.8;
          if (pit > 0.34) pit = 0.34;
        }

        // Subtle pale calcitic hair-vein characteristic of Istrian stone
        let vSin = SIN_LUT[((u0 * 10.0 + v0 * 7.0 * chiselSign + lo * 2.1 + md * 0.5 + 16.0) * SIN_LEN) & SIN_MASK];
        if (vSin < 0.0) vSin = -vSin;
        const calcVein = vSin < 0.055 ? (1.0 - vSin * 18.1818) * 0.026 : 0.0;

        const mortarH = 0.04 + hi * 0.05 + md * 0.04;
        let blockH = 0.24 + bevel * (0.71 * props[pOff + 3] + rockSwell) + (lo - 0.5) * 0.055 + microGrain + chisel - pit - edgeSpall;
        if (blockH < 0.0) blockH = 0.0; else if (blockH > 1.0) blockH = 1.0;
        heightBuf[idx] = mortarH + (blockH - mortarH) * blockMask;

        // Vertical rainwater runoff channels
        let rainStreak = 0.0;
        if (fv > 0.22 && vt > 0.36) {
          let tf = (fv - 0.22) * 1.2821;
          if (tf > 1.0) tf = 1.0;
          let tv = (vt - 0.36) * 2.1739;
          if (tv > 1.0) tv = 1.0;
          rainStreak += tf * tf * (3.0 - 2.0 * tf) * tv * tv * (3.0 - 2.0 * tv) * 0.88;
        }
        const vMix = vt * 0.78 + lo * 0.22;
        if (vMix > 0.44) {
          let ts = (vMix - 0.44) * 2.50;
          if (ts > 1.0) ts = 1.0;
          rainStreak += ts * ts * (3.0 - 2.0 * ts) * 0.58;
        }
        if (rainStreak > 1.0) rainStreak = 1.0;

        // Venetian acqua alta 3-zone capillary tide stain: dark lagoon saturation + salt-crust tide halo + creeping moss
        const dampRaw = lowWallWave * 0.70 + lo * 0.22 + vt * 0.20 - 0.11;
        let td = (dampRaw - 0.40) * 2.2727;
        const risingDamp = td <= 0.0 ? 0.0 : td >= 1.0 ? 1.0 : td * td * (3.0 - 2.0 * td);
        // Mineral sea-salt efflorescence crust right along the upper capillary tide meniscus!
        const tideHalo = risingDamp > 0.12 && risingDamp < 0.56
          ? (risingDamp - 0.12) * (0.56 - risingDamp) * 20.66 * (0.55 + md * 0.45)
          : 0.0;

        let mossMask = 0.0;
        const mRaw = lo * 0.54 + md * 0.30 + risingDamp * 0.42;
        if (mRaw > 0.40 && (dv < 0.044 || blockMask < 1.0 || risingDamp > 0.38)) {
          let nj = 0.0;
          if (dv < 0.044) {
            t = dv * 22.7273;
            nj = 1.0 - t * t * (3.0 - 2.0 * t);
          }
          t = (mRaw - 0.40) * 2.7778;
          if (t > 1.0) t = 1.0;
          mossMask = (nj * 0.90 + (1.0 - blockMask) * 0.78 + risingDamp * 0.54) * (t * t * (3.0 - 2.0 * t));
          if (mossMask > 1.0) mossMask = 1.0;
        }

        const mineral = (hi - 0.5) * 0.048 + (md - 0.5) * 0.036 + (lo - 0.5) * 0.030;
        let ar = props[pOff] + mineral + calcVein - pit * 0.28;
        let ag = props[pOff + 1] + mineral + calcVein - pit * 0.27;
        let ab = props[pOff + 2] + mineral * 0.94 + calcVein * 0.95 - pit * 0.25;

        // Crisp dressed drafted-edge bevel catchlight (makes quoins, Ponti & ogee frames pop!)
        if (dEdge > 0.003 && dEdge < 0.026) {
          let c1 = (dEdge - 0.003) * 100.0;
          if (c1 > 1.0) c1 = 1.0;
          let c2 = (dEdge - 0.013) * 76.923;
          if (c2 < 0.0) c2 = 0.0; else if (c2 > 1.0) c2 = 1.0;
          const chL = c1 * c1 * (3.0 - 2.0 * c1) * (1.0 - c2 * c2 * (3.0 - 2.0 * c2)) * 0.034;
          ar += chL; ag += chL; ab += chL * 0.98;
        }

        // Deep recessed lime-soot mortar reveal
        const mr = 0.056 + hi * 0.022;
        const mg = 0.054 + hi * 0.022;
        const mb = 0.050 + hi * 0.020;
        ar = mr + (ar - mr) * blockMask;
        ag = mg + (ag - mg) * blockMask;
        ab = mb + (ab - mb) * blockMask;

        // Vertical rainwater soot streaks + dark acqua alta capillary waterline saturation
        const streakDark = (1.0 - rainStreak * 0.38) * (1.0 - risingDamp * 0.42);
        ar *= streakDark;
        ag *= streakDark * (1.0 + rainStreak * 0.02 + risingDamp * 0.06);
        ab *= streakDark * (1.0 + rainStreak * 0.05 + risingDamp * 0.02);

        // Chalky Venetian sea-salt efflorescence band at top of capillary wick line
        if (tideHalo > 0.01) {
          const sh = tideHalo * 0.042 * blockMask;
          ar += sh * 0.96;
          ag += sh * 0.98;
          ab += sh * 0.92;
        }

        if (mossMask > 0.0) {
          const mm = mossMask * 0.84;
          ar += (0.030 + md * 0.018 - ar) * mm;
          ag += (0.084 + md * 0.032 - ag) * mm;
          ab += (0.028 + md * 0.016 - ab) * mm;
        }

        const mAO = 0.032 + md * 0.028;
        const courseUnderShadow = fv > 0.82 ? 1.0 - (fv - 0.82) * 2.55 : 1.0;
        const aoBase = mAO + ((0.68 + bevel * 0.32 - pit * 0.82 - edgeSpall * 0.55) * courseUnderShadow - mAO) * blockMask;
        let ao = aoBase * (1.0 - rainStreak * 0.24) * (1.0 - risingDamp * 0.20) * (1.0 - mossMask * 0.22);
        if (ao < 0.03) ao = 0.03; else if (ao > 1.0) ao = 1.0;
        // Realistic wet-vs-dry roughness contrast: glossy rainwater runoff streaks (0.20..0.30) vs rough dry sheltered stone (0.72..0.88)
        let stoneRough = 0.74 + props[pOff + 4] + (md - 0.5) * 0.08 - rainStreak * 0.46 - risingDamp * 0.30 + pit * 0.16 + edgeSpall * 0.18 + tideHalo * 0.14;
        if (stoneRough < 0.20) stoneRough = 0.20; else if (stoneRough > 0.88) stoneRough = 0.88;
        const rBase = 0.90 + (stoneRough - 0.90) * blockMask;
        const rough = rBase + (0.90 - rBase) * (mossMask * 0.80);
        const dampPuddle = (rainStreak * 0.38 + risingDamp * 0.28) * blockMask * (1.0 - mossMask * 0.85);

        const o = idx << 2;
        albedoOut[o] = ar * 255.0;
        albedoOut[o + 1] = ag * 255.0;
        albedoOut[o + 2] = ab * 255.0;
        albedoOut[o + 3] = 255;

        ormOut[o] = ao * 255.0;
        ormOut[o + 1] = rough * 255.0;
        ormOut[o + 2] = 0;
        ormOut[o + 3] = (dampPuddle > 0.52 ? 0.52 : dampPuddle) * 255.0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 12.2);
  }

  // ==========================================================================
  // LAYER 2: Moss-Covered Scalloped European Slate Roof Shingles (1024x1024)
  // ==========================================================================
  function generateLayer2MossySlateRoof(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    const ROWS = 8;
    const COLS = 8;

    const colLut0 = new Uint8Array(S);
    const colLut1 = new Uint8Array(S);
    const jointLut0 = new Float32Array(S);
    const jointLut1 = new Float32Array(S);
    const dropLut0 = new Float32Array(S);
    const dropLut1 = new Float32Array(S);
    const baseDropLut0 = new Float32Array(S);
    const baseDropLut1 = new Float32Array(S);

    for (let x = 0; x < S; x++) {
      const u0 = x * invS;
      for (let p = 0; p < 2; p++) {
        const ru = u0 * COLS + p * 0.5;
        const col = Math.floor(ru) & 7;
        const fx = (ru - Math.floor(ru)) - 0.5;
        const absFx = fx < 0.0 ? -fx : fx;
        const sideGap = smoothstep(0.43, 0.495, absFx);
        const arch = Math.max(0.0, 1.0 - 3.92 * fx * fx);
        const archPow = Math.pow(arch, 0.62);
        const drop = 0.34 * archPow * (1.0 - sideGap * 0.85);
        const baseDrop = 0.34 * archPow;
        const jMask = smoothstep(0.014, 0.065, 0.5 - absFx);
        if (p === 0) {
          colLut0[x] = col; jointLut0[x] = jMask; dropLut0[x] = drop; baseDropLut0[x] = baseDrop;
        } else {
          colLut1[x] = col; jointLut1[x] = jMask; dropLut1[x] = drop; baseDropLut1[x] = baseDrop;
        }
      }
    }

    const STR = 6;
    const props = new Float32Array(ROWS * COLS * STR);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const h1 = hash2i(c, r, 331);
        const h2 = hash2i(c, r, 389);
        const h3 = hash2i(c, r, 433);
        const h4 = hash2i(c, r, 479);
        const luma = 0.105 + h1 * 0.062;
        const pOff = (r * COLS + c) * STR;
        props[pOff] = luma * 0.84 + (h2 - 0.5) * 0.018;
        props[pOff + 1] = luma * 0.94 + (h3 - 0.5) * 0.018;
        props[pOff + 2] = luma * 1.18 + (h2 - 0.5) * 0.024;
        props[pOff + 3] = (h4 - 0.5) * 0.06;
        props[pOff + 4] = (h3 - 0.5) * 0.12;
        props[pOff + 5] = h1 * 0.5 + h4 * 0.5;
      }
    }

    const total = S * S;
    const mask = S - 1;
    const sShift = Math.log2(S) | 0;
    let eaveDampWave = 0.0, rowBase = 0, rowUpper = 1, fy = 0.0;
    let cUpLut = colLut1, jUpLut = jointLut1, dUpLut = dropLut1;
    let cBaseLut = colLut0, jBaseLut = jointLut0, bdBaseLut = baseDropLut0;
    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        const y = idx >>> sShift;
        const v0 = y * invS;
        const rv = v0 * ROWS;
        eaveDampWave = SIN_LUT[((((v0 - 0.14) * SIN_LEN) | 0) + 512) & SIN_MASK] * 0.5 + 0.5;
        rowBase = (rv | 0) & 7;
        rowUpper = (rowBase + 1) & 7;
        fy = rv - (rv | 0);
        cUpLut = (rowUpper & 1) ? colLut1 : colLut0;
        jUpLut = (rowUpper & 1) ? jointLut1 : jointLut0;
        dUpLut = (rowUpper & 1) ? dropLut1 : dropLut0;
        cBaseLut = (rowBase & 1) ? colLut1 : colLut0;
        jBaseLut = (rowBase & 1) ? jointLut1 : jointLut0;
        bdBaseLut = (rowBase & 1) ? baseDropLut1 : baseDropLut0;
      }
      const lo = nLow[idx];
        const md = nMid[idx];
        const hi = nHigh[idx];
        const vt = nVert[idx];

        const lipY = 1.0 - (dUpLut[x] + (hi - 0.5) * 0.032 + (md - 0.5) * 0.018);

        let activeRow, activeCol, jointMask, lipDist, underLipDist, isUpper;
        if (fy >= lipY) {
          isUpper = true;
          activeRow = rowUpper;
          activeCol = cUpLut[x];
          jointMask = jUpLut[x];
          lipDist = fy - lipY;
          underLipDist = 1.0;
        } else {
          isUpper = false;
          activeRow = rowBase;
          activeCol = cBaseLut[x];
          jointMask = jBaseLut[x];
          lipDist = fy + bdBaseLut[x];
          underLipDist = lipY - fy;
        }

        const pOff = (activeRow * COLS + activeCol) * STR;

        let lipBevel = 1.0;
        if (isUpper && lipDist < 0.075) {
          const tl = lipDist * 13.3333;
          lipBevel = tl * tl * (3.0 - 2.0 * tl);
        }

        let sawSlope = 1.0 - lipDist * 0.72;
        if (sawSlope < 0.0) sawSlope = 0.0; else if (sawSlope > 1.0) sawSlope = 1.0;
        const cleavageRipple = SIN_LUT[((x * invS * 96.0 + vt * 1.8 + (hi - 0.5) * 0.8) * SIN_LEN) & SIN_MASK] * 0.018;
        const slateCleavage = (vt - 0.5) * 0.070 + (hi - 0.5) * 0.058 + cleavageRipple;
        // Multi-octave scalloped slate lip edge chipping & delamination nicks
        const lipChip = (isUpper && lipDist < 0.068)
          ? (1.0 - lipDist * 14.706) * ((hi > 0.62 ? (hi - 0.62) * 0.36 : 0.0) + (md > 0.66 ? (md - 0.66) * 0.28 : 0.0))
          : 0.0;

        let slateH = 0.26 + (isUpper ? 0.17 * lipBevel : 0.0) + sawSlope * 0.52 + props[pOff + 3] + slateCleavage - lipChip;
        const jH = 0.07 + hi * 0.05;
        slateH = jH + (slateH - jH) * jointMask;

        let ledgeCrevice = 0.0;
        if (underLipDist < 0.24) {
          const t = underLipDist * 4.1667;
          ledgeCrevice = 1.0 - t * t * (3.0 - 2.0 * t);
        }
        const jointCrevice = 1.0 - jointMask;

        let tC = ((lo * 0.62 + md * 0.30 + props[pOff + 5] * 0.14 + eaveDampWave * 0.14) - 0.44) * 3.5714;
        const mossColony = tC <= 0.0 ? 0.0 : tC >= 1.0 ? 1.0 : tC * tC * (3.0 - 2.0 * tC);
        let tF = ((md * 0.65 + hi * 0.35) - 0.28) * 2.5;
        const mossFine = tF <= 0.0 ? 0.0 : tF >= 1.0 ? 1.0 : tF * tF * (3.0 - 2.0 * tF);

        let mossDensity = ledgeCrevice * (0.68 + md * 0.50) + jointCrevice * (0.56 + lo * 0.42) + mossColony * mossFine * 0.92;
        if (mossDensity > 1.0) mossDensity = 1.0;

        let tM = (mossDensity - 0.25) * 2.9412;
        const mossMask = tM <= 0.0 ? 0.0 : tM >= 1.0 ? 1.0 : tM * tM * (3.0 - 2.0 * tM);

        let hOut = slateH + mossMask * (0.11 + md * 0.09 + hi * 0.08);
        if (hOut < 0.0) hOut = 0.0; else if (hOut > 1.0) hOut = 1.0;
        heightBuf[idx] = hOut;

        // Vertical rainwater runoff streaks down dark wet slate shingles
        let tRun = (vt * 0.74 + lo * 0.26 - 0.42) * 2.6316;
        const rainRunoff = tRun <= 0.0 ? 0.0 : tRun >= 1.0 ? 1.0 : tRun * tRun * (3.0 - 2.0 * tRun);

        const cleavageTint = (vt - 0.5) * 0.036 + (hi - 0.5) * 0.028;
        let rimGlint = 0.0;
        if (isUpper && lipDist < 0.085) {
          let tr = (lipDist - 0.008) * 12.987;
          if (tr < 0.0) tr = 0.0; else if (tr > 1.0) tr = 1.0;
          rimGlint = (1.0 - tr * tr * (3.0 - 2.0 * tr)) * 0.044;
        }
        let sr = props[pOff] + cleavageTint + rimGlint * 0.9;
        let sg = props[pOff + 1] + cleavageTint + rimGlint * 0.95;
        let sb = props[pOff + 2] + cleavageTint * 1.08 + rimGlint * 1.14;

        let lipShadow = 1.0;
        if (!isUpper && underLipDist < 0.22) {
          const ts = underLipDist * 4.5455;
          lipShadow = ts * ts * (3.0 - 2.0 * ts) * 0.72 + 0.28;
        }
        const shadeMul = lipShadow * (0.28 + 0.72 * jointMask) * (1.0 - rainRunoff * 0.28) * (1.0 - eaveDampWave * 0.14);
        sr *= shadeMul; sg *= shadeMul; sb *= shadeMul * (1.0 + rainRunoff * 0.06);

        let ar = sr, ag = sg, ab = sb;
        let mossTip = 0.0;
        if (mossMask > 0.0) {
          let tt = ((hi * 0.55 + md * 0.45) - 0.34) * 2.0;
          mossTip = tt <= 0.0 ? 0.0 : tt >= 1.0 ? 1.0 : tt * tt * (3.0 - 2.0 * tt);
          const mr = 0.028 + 0.048 * mossTip + (lo - 0.5) * 0.016;
          const mg = 0.082 + 0.095 * mossTip + (lo - 0.5) * 0.026;
          const mb = 0.026 + 0.030 * mossTip + (lo - 0.5) * 0.012;
          ar = sr + (mr - sr) * mossMask;
          ag = sg + (mg - sg) * mossMask;
          ab = sb + (mb - sb) * mossMask;
        }

        let aoEdge = 1.0;
        if (!isUpper && underLipDist < 0.24) {
          const ta = underLipDist * 4.1667;
          aoEdge = ta * ta * (3.0 - 2.0 * ta);
        }
        const slateAO = (isUpper ? 0.74 + lipBevel * 0.26 - lipChip * 0.45 : 0.045 + aoEdge * 0.955) * (0.08 + 0.92 * jointMask);
        const ao = (slateAO + ((0.28 + mossTip * 0.44) - slateAO) * (mossMask * 0.86)) * (1.0 - rainRunoff * 0.16);

        let tw = ((lo * 0.52 + md * 0.28 + rainRunoff * 0.42) - 0.30) * 2.5;
        const wetSlateVar = tw <= 0.0 ? 0.0 : tw >= 1.0 ? 1.0 : tw * tw * (3.0 - 2.0 * tw);
        let slateRough = 0.44 - 0.28 * wetSlateVar + props[pOff + 4] + lipChip * 0.22 + (hi - 0.5) * 0.07;
        if (slateRough < 0.13) slateRough = 0.13; else if (slateRough > 0.56) slateRough = 0.56;
        const rough = slateRough + ((0.88 + (1.0 - mossTip) * 0.09) - slateRough) * mossMask;
        const invMoss = 1.0 - mossMask;
        const metal = 0.0;
        const puddle = invMoss * jointMask * (0.22 + wetSlateVar * 0.52);

        const o = idx << 2;
        albedoOut[o] = ar * 255.0;
        albedoOut[o + 1] = ag * 255.0;
        albedoOut[o + 2] = ab * 255.0;
        albedoOut[o + 3] = 255;

        ormOut[o] = ao * 255.0;
        ormOut[o + 1] = rough * 255.0;
        ormOut[o + 2] = metal * 255.0;
        ormOut[o + 3] = puddle * 255.0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 11.4);
  }

  // ==========================================================================
  // LAYER 3: Gothic Leaded Stained Glass & Venetian Mullions (1024x1024)
  // ORM.a = STRICT GLASS MASK (0=frame/mullion/lead, 255=glass pane)
  // ==========================================================================
  function generateLayer3GothicStainedGlass(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;

    const archSpring = 0.50;
    const archCenterX = 0.54;
    const archDyScale = 2.62;
    const archInner = 1.29;
    const archOuter = 1.38;
    const archInner2 = archInner * archInner;
    const archOuter2 = archOuter * archOuter;
    const invMoldThick = 1.0 / (archOuter - archInner);

    const bxArr = new Float32Array(S);
    const absBxArr = new Float32Array(S);
    const bayArr = new Uint8Array(S);
    for (let x = 0; x < S; x++) {
      const u = x * invS;
      bayArr[x] = u < 0.5 ? 0 : 1;
      const bu = u < 0.5 ? u * 2.0 : (u - 0.5) * 2.0;
      const bx = bu * 2.0 - 1.0;
      bxArr[x] = bx;
      absBxArr[x] = bx < 0.0 ? -bx : bx;
    }

    const PANE_DIM = 32;
    const paneLut1 = new Float32Array(PANE_DIM * PANE_DIM * 2);
    const paneLut2 = new Float32Array(PANE_DIM * PANE_DIM * 2);
    for (let bay = 0; bay < 2; bay++) {
      const bOff = bay * PANE_DIM * PANE_DIM;
      for (let a = 0; a < PANE_DIM; a++) {
        for (let b = 0; b < PANE_DIM; b++) {
          paneLut1[bOff + a * PANE_DIM + b] = hash2i(a, b, 521 + bay * 13);
          paneLut2[bOff + a * PANE_DIM + b] = hash2i(a, b, 613 + bay * 13);
        }
      }
    }

    const total = S * S;
    const mask = S - 1;
    const sShift = Math.log2(S) | 0;
    let v = 0.0, sillBar = true, dyArch2 = 0.0, v10 = 0.0, medDy = 0.0, medDy2 = 0.0;
    let spDy2 = 0.0, onTransom = false, inSubArchBand = false, subDy2 = 0.0, cyRoom2 = 0.0;
    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        const y = idx >>> sShift;
        v = y * invS;
        sillBar = v < 0.052 || v > 0.968;
        const dyArch = v > archSpring ? (v - archSpring) * archDyScale : 0.0;
        dyArch2 = dyArch * dyArch;
        v10 = v * 10.0;
        medDy = v - 0.725;
        medDy2 = medDy * medDy;
        const spDy = v - 0.855;
        spDy2 = spDy * spDy;
        onTransom = (v > 0.307 && v < 0.333) || (v > 0.577 && v < 0.603);
        inSubArchBand = v > 0.48 && v < 0.605;
        const subDy = v > 0.48 ? (v - 0.48) * 2.45 : 0.0;
        subDy2 = subDy * subDy;
        const cyRoom = (v - 0.38) * 1.22;
        cyRoom2 = cyRoom * cyRoom * 1.65;
      }
      const u = x * invS;
      const lo = nLow[idx];
        const md = nMid[idx];
        const hi = nHigh[idx];

        const bx = bxArr[x];
        const absBx = absBxArr[x];
        const sidePier = absBx > 0.865;

        let inArchOpening = false;
        let onMainArchMold = false;
        let archR2 = 0.0;
        if (!sidePier && !sillBar) {
          if (v <= archSpring) {
            inArchOpening = true;
          } else {
            const ax = absBx + archCenterX;
            archR2 = ax * ax + dyArch2;
            if (archR2 < archInner2) inArchOpening = true;
            else if (archR2 <= archOuter2) onMainArchMold = true;
          }
        }

        let inSpandrelLight = false;
        let onSpandrelRing = false;
        if (!sidePier && !sillBar && !inArchOpening && !onMainArchMold && v > 0.72) {
          const spDx = (absBx - 0.62) * 0.5;
          const spD2 = spDx * spDx + spDy2;
          if (spD2 < 0.0049) inSpandrelLight = true;
          else if (spD2 < 0.0081) onSpandrelRing = true;
        }

        let onMedRing = false;
        let inMedCore = false;
        let onMedSpoke = false;
        let medAngle = 0.0;
        let onCenterMullion = false;
        let onSubArch = false;

        if (inArchOpening) {
          const medDx = bx * 0.5;
          const medR2 = medDx * medDx + medDy2;
          if (medR2 <= 0.017424) {
            if (medR2 >= 0.011236) {
              onMedRing = true;
            } else {
              inMedCore = true;
              const medR = Math.sqrt(medR2);
              medAngle = Math.atan2(medDy, medDx);
              const spokeDist = Math.abs(Math.sin(medAngle * 3.0)) * medR;
              if (spokeDist < 0.0092 || medR < 0.022) onMedSpoke = true;
            }
          }
          if (v < 0.605 && absBx < 0.048) onCenterMullion = true;
          if (inSubArchBand && !onMedRing && !inMedCore) {
            const subX = (absBx > 0.44 ? absBx - 0.44 : 0.44 - absBx) + 0.19;
            const subR2 = subX * subX + subDy2;
            if (subR2 > 0.256 && subR2 < 0.336) onSubArch = true;
          }
        }

        const isHeavyFrame = sidePier || sillBar || onMainArchMold || onSpandrelRing || (!inArchOpening && !inSpandrelLight);
        const isIronTracery = inArchOpening && (onMedRing || onMedSpoke || onCenterMullion || onTransom || onSubArch);

        let ar, ag, ab, h, ao, rough, metal, glassMask;

        if (!isHeavyFrame && !isIronTracery) {
          const u14 = u * 14.0;
          const sA = u14 + v10;
          const sB = u14 - v10 + 16.0;
          const pIdA = sA | 0;
          const pIdB = sB | 0;
          const diagA = sA - pIdA;
          const diagB = sB - pIdB;
          const dA = diagA < 0.5 ? diagA : 1.0 - diagA;
          const dB = diagB < 0.5 ? diagB : 1.0 - diagB;
          const leadDist = dA < dB ? dA : dB;

          let leadMask = 0.0;
          if (leadDist < 0.056) {
            let tl = (leadDist - 0.030) * 38.4615;
            leadMask = tl <= 0.0 ? 1.0 : 1.0 - tl * tl * (3.0 - 2.0 * tl);
          }

          const pIdx = (bayArr[x] << 10) + ((pIdA & 31) << 5) + (pIdB & 31);
          const paneRand1 = paneLut1[pIdx];
          const paneRand2 = paneLut2[pIdx];

          const rGlowD2 = bx * bx * 0.42 + cyRoom2;
          const roomGlow = 1.0 / (1.0 + rGlowD2 + 0.45 * rGlowD2 * rGlowD2);
          const roomBokeh = 0.85 + 0.15 * lo + 0.08 * SIN_LUT[((v * 2.0 + lo * 0.48) * SIN_LEN) & SIN_MASK];

          let gr, gg, gb;
          if (inMedCore || inSpandrelLight) {
            const petalSector = inSpandrelLight ? 0 : (((((medAngle + Math.PI) * 0.9549297) | 0)) % 3);
            if (petalSector === 0) {
              // Rich rose/ruby jewel medallion
              gr = 0.86;
              gg = 0.12 + paneRand1 * 0.07;
              gb = 0.18 + paneRand2 * 0.06;
            } else if (petalSector === 1) {
              // Deep sapphire/cobalt medallion
              gr = 0.12 + paneRand1 * 0.06;
              gg = 0.28 + paneRand2 * 0.10;
              gb = 0.88;
            } else {
              // Warm amber-gold jewel medallion
              gr = 0.92;
              gg = 0.54 + paneRand1 * 0.12;
              gb = 0.10 + paneRand2 * 0.05;
            }
          } else {
            // Jewel-toned rose/sapphire/amber Gothic leaded glass mosaic
            const jewelSel = paneRand2;
            let warmth = roomGlow * 0.72 + 0.26 + (paneRand1 - 0.5) * 0.14;
            if (warmth < 0.0) warmth = 0.0; else if (warmth > 1.0) warmth = 1.0;
            if (jewelSel > 0.72) {
              // Deep ruby-rose quarry
              gr = (0.78 + 0.16 * warmth) * roomBokeh;
              gg = (0.10 + 0.08 * warmth) * roomBokeh;
              gb = (0.18 + 0.10 * warmth) * roomBokeh;
            } else if (jewelSel < 0.34) {
              // Rich sapphire-cobalt quarry
              gr = (0.10 + 0.08 * warmth) * roomBokeh;
              gg = (0.24 + 0.18 * warmth) * roomBokeh;
              gb = (0.76 + 0.18 * warmth) * roomBokeh;
            } else {
              // Luminous honey-amber quarry
              gr = (0.74 + 0.22 * warmth) * roomBokeh;
              gg = (0.38 + 0.24 * warmth) * roomBokeh + (paneRand1 - 0.5) * 0.04;
              gb = (0.08 + 0.10 * warmth) * roomBokeh;
            }
          }

          let camingShade = 1.0;
          if (leadDist < 0.17) {
            let tc = (leadDist - 0.046) * 8.0645;
            if (tc < 0.0) tc = 0.0;
            camingShade = 1.0 - (1.0 - tc * tc * (3.0 - 2.0 * tc)) * 0.34;
          }
          gr *= camingShade; gg *= camingShade; gb *= camingShade;

          const leadMix = (inMedCore || inSpandrelLight) ? 0.0 : leadMask;
          ar = gr + (0.026 - gr) * leadMix;
          ag = gg + (0.028 - gg) * leadMix;
          ab = gb + (0.036 - gb) * leadMix;

          const glassWave = 0.18 + (paneRand1 - 0.5) * 0.035 + (md - 0.5) * 0.03 + SIN_LUT[((u14 + paneRand2) * SIN_LEN) & SIN_MASK] * 0.012;
          h = glassWave + (0.56 - glassWave) * leadMix;
          const gAO = 0.94 * camingShade;
          ao = gAO + (0.40 - gAO) * leadMix;
          const gRough = 0.07 + hi * 0.06 + (1.0 - camingShade) * 0.16;
          rough = gRough + (0.50 - gRough) * leadMix;
          metal = 0.05 + 0.74 * leadMix;
          glassMask = 1.0 - leadMix;
        } else if (isIronTracery) {
          const ironSpec = (hi - 0.5) * 0.02 + (md - 0.5) * 0.015;
          ar = 0.045 + ironSpec;
          ag = 0.048 + ironSpec;
          ab = 0.058 + ironSpec;
          h = 0.76 + md * 0.06 + hi * 0.03;
          ao = 0.50 + md * 0.12;
          rough = 0.46 + md * 0.12;
          metal = 0.84;
          glassMask = 0.0;
        } else {
          const stoneGrain = (hi - 0.5) * 0.035 + (md - 0.5) * 0.03;
          ar = 0.155 + stoneGrain;
          ag = 0.160 + stoneGrain;
          ab = 0.172 + stoneGrain;
          let moldRidge = 0.0;
          if (onMainArchMold) {
            const mt = (Math.sqrt(archR2) - archInner) * invMoldThick;
            moldRidge = 4.0 * mt * (1.0 - mt) * 0.11;
          }
          h = 0.88 + moldRidge + md * 0.04 + hi * 0.025;
          ao = 0.46 + moldRidge * 1.4 + md * 0.08;
          rough = 0.68 + md * 0.12;
          metal = 0.0;
          glassMask = 0.0;
        }

        heightBuf[idx] = h < 0.0 ? 0.0 : h > 1.0 ? 1.0 : h;
        const o = idx << 2;
        albedoOut[o] = ar * 255.0;
        albedoOut[o + 1] = ag * 255.0;
        albedoOut[o + 2] = ab * 255.0;
        albedoOut[o + 3] = 255;

        ormOut[o] = ao * 255.0;
        ormOut[o + 1] = rough * 255.0;
        ormOut[o + 2] = metal * 255.0;
        ormOut[o + 3] = glassMask * 255.0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 5.8);
  }

  // ==========================================================================
  // LAYER 24: Weathered Oiled Leather (1024x1024, DRY)
  // Supple full-grain oiled leather pebbles, flexing creases & saddle-stitch welt
  // ==========================================================================
  function generateLayer24OiledLeather(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, v = 0.0, hiBRow = 0, wxRow = 0, wyRow = 0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v = y * invS;
        hiBRow = ((y + 271) & mask) * S;
        wxRow = ((y + 419) & mask) * S;
        wyRow = ((y + 709) & mask) * S;
      }
      const u = x * invS;

      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const hiB = nHigh[hiBRow + ((x + 389) & mask)];
      const wx = nLow[wxRow + ((x + 523) & mask)] * 2.0 - 1.0;
      const wy = nLow[wyRow + ((x + 193) & mask)] * 2.0 - 1.0;

      const dome = (hi > hiB ? hi : hiB) * 0.68 + md * 0.32;
      const pore = (hi < hiB ? hi : hiB) < 0.30 ? (0.30 - (hi < hiB ? hi : hiB)) * 2.1 : 0.0;

      let cA = SIN_LUT[((u * 6.0 + v * 4.0 + wx * 0.65 + md * 0.42 + 12.0) * SIN_LEN) & SIN_MASK];
      if (cA < 0.0) cA = -cA;
      let cB = SIN_LUT[((u * 4.0 - v * 7.0 + wy * 0.65 + md * 0.38 + 12.0) * SIN_LEN) & SIN_MASK];
      if (cB < 0.0) cB = -cB;
      const cMin = cA < cB ? cA : cB;
      let tc = (cMin - 0.014) * 28.0;
      const crease = (1.0 - (tc <= 0.0 ? 0.0 : tc >= 1.0 ? 1.0 : tc * tc * (3.0 - 2.0 * tc))) * (0.45 + 0.55 * md);

      const edgeWear = lo > 0.62 ? (lo - 0.62) * 1.4 : 0.0;
      let h = 0.54 + (dome - 0.5) * 0.16 + (lo - 0.5) * 0.08 - pore * 0.10 - crease * 0.20;
      if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
      heightBuf[idx] = h;

      // Rich warm oiled leather base (~0.24..0.38 linear, rubs warmer & brighter on raised folds)
      const base = 0.28 + (lo - 0.5) * 0.08 + (dome - 0.5) * 0.06 + edgeWear * 0.07 - crease * 0.12 - pore * 0.05;
      const ar = base * 1.12;
      const ag = base * 0.84;
      const ab = base * 0.62;

      let ao = 0.92 - pore * 0.22 - crease * 0.44 + (dome - 0.5) * 0.10;
      if (ao < 0.20) ao = 0.20; else if (ao > 1.0) ao = 1.0;
      let rough = 0.34 + (1.0 - dome) * 0.16 + pore * 0.16 + crease * 0.20 - edgeWear * 0.09 + (md - 0.5) * 0.05;
      if (rough < 0.24) rough = 0.24; else if (rough > 0.60) rough = 0.60;

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = 0;
      ormOut[o + 3] = 0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 5.2);
  }

  // ==========================================================================
  // LAYER 25: Tarnished Antique Brass (1024x1024, DRY)
  // Hammered/spun antique brass with sulfided oxide tarnish in crevices & brush grain
  // ==========================================================================
  function generateLayer25TarnishedBrass(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, v = 0.0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v = y * invS;
      }
      const idxT = x * S + y;
      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const brush = nVert[idxT];

      const spin = SIN_LUT[((v * 144.0 + lo * 0.45) * SIN_LEN) & SIN_MASK] * 0.018;
      const dimple = md < 0.42 ? (0.42 - md) * 0.16 : 0.0;
      let h = 0.56 + (lo - 0.5) * 0.09 + (brush - 0.5) * 0.07 + (hi - 0.5) * 0.04 + spin - dimple;
      if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
      heightBuf[idx] = h;

      let tRaw = (1.0 - lo) * 0.55 + (1.0 - md) * 0.45 + dimple * 1.4;
      let tarnish = 0.0;
      if (tRaw > 0.48) {
        let tt = (tRaw - 0.48) * 2.4;
        if (tt > 1.0) tt = 1.0;
        tarnish = tt * tt * (3.0 - 2.0 * tt) * 0.72;
      }

      const sheen = 0.90 + brush * 0.14 + (hi - 0.5) * 0.04;
      const ar = (0.78 * sheen) * (1.0 - tarnish * 0.54);
      const ag = (0.58 * sheen) * (1.0 - tarnish * 0.58);
      const ab = (0.24 * sheen) * (1.0 - tarnish * 0.62);

      let ao = 0.96 - dimple * 1.45 - tarnish * 0.32 + (hi - 0.5) * 0.04;
      if (ao < 0.22) ao = 0.22; else if (ao > 1.0) ao = 1.0;
      let rough = 0.13 + (1.0 - brush) * 0.07 + tarnish * 0.32 + dimple * 0.26 + (hi - 0.5) * 0.03;
      if (rough < 0.11) rough = 0.11; else if (rough > 0.54) rough = 0.54;
      const metal = 0.96 - tarnish * 0.28;

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = metal * 255.0;
      ormOut[o + 3] = 0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 5.8);
  }

  // ==========================================================================
  // LAYER 26: Forged Dark Iron & Gondola Black Lacquer (1024x1024, DRY)
  // Hammered wrought-iron gates/lantern cages & glossy black-lacquered gondola hulls
  // ==========================================================================
  function generateLayer26ForgedIronLacquer(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, mdBRow = 0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        mdBRow = ((y + 383) & mask) * S;
      }
      const idxT = x * S + y;
      const lo = nLow[idx];
      const md = nMid[idx];
      const mdB = nMid[mdBRow + ((x + 257) & mask)];
      const hi = nHigh[idx];
      const grainH = nVert[idxT];
      const grainV = nVert[idx];

      const hammer = (md * 0.6 + mdB * 0.4) < 0.45 ? (0.45 - (md * 0.6 + mdB * 0.4)) * 0.25 : 0.0;
      const brush = grainH * 0.55 + grainV * 0.25 + hi * 0.20;
      const rainSheen = grainV > 0.54 ? (grainV - 0.54) * 1.45 : 0.0;
      let h = 0.54 + (lo - 0.5) * 0.06 + (brush - 0.5) * 0.055 - hammer;
      if (h < 0.20) h = 0.20; else if (h > 0.82) h = 0.82;
      heightBuf[idx] = h;

      const base = (0.19 + brush * 0.085 + (lo - 0.5) * 0.03 - hammer * 0.38) * (1.0 - rainSheen * 0.14);
      let ao = 0.94 - hammer * 1.45 + (md - 0.5) * 0.06;
      if (ao < 0.30) ao = 0.30; else if (ao > 1.0) ao = 1.0;
      let rough = 0.19 + (1.0 - brush) * 0.11 + hammer * 0.56 - rainSheen * 0.08 + (hi - 0.5) * 0.04;
      if (rough < 0.11) rough = 0.11; else if (rough > 0.52) rough = 0.52;
      const metal = 0.93 - hammer * 0.46;

      const o = idx << 2;
      albedoOut[o] = base * 0.95 * 255.0;
      albedoOut[o + 1] = base * 0.98 * 255.0;
      albedoOut[o + 2] = base * 1.07 * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = metal * 255.0;
      ormOut[o + 3] = 0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 5.6);
  }

  // ==========================================================================
  // LAYER 27: Venetian Seminato Terrazzo & Carved Istrian Stone (1024x1024)
  // Crushed Verona/Carrara/slate marble chips in warm honed lime-cement matrix
  // ==========================================================================
  function generateLayer27VenetianTerrazzo(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;

    const CELLS = 16;
    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, v = 0.0, hiBRow = 0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v = y * invS;
        hiBRow = ((y + 313) & mask) * S;
      }
      const u = x * invS;
      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const hiB = nHigh[hiBRow + ((x + 499) & mask)];

      // Voronoi-like terrazzo marble aggregate chips
      const gx = u * CELLS;
      const gy = v * CELLS;
      const ix = gx | 0;
      const iy = gy | 0;
      const fx = gx - ix;
      const fy = gy - iy;
      let minD = 9.0;
      let chipId = 0.0;
      for (let dy = -1; dy <= 1; dy++) {
        const cy = (iy + dy) & (CELLS - 1);
        for (let dx = -1; dx <= 1; dx++) {
          const cx = (ix + dx) & (CELLS - 1);
          const jx = dx + 0.18 + 0.64 * hash2i(cx, cy, 401);
          const jy = dy + 0.18 + 0.64 * hash2i(cx, cy, 739);
          const ddx = fx - jx;
          const ddy = fy - jy;
          const d2 = ddx * ddx + ddy * ddy;
          if (d2 < minD) {
            minD = d2;
            chipId = hash2i(cx, cy, 991);
          }
        }
      }
      const d = Math.sqrt(minD);
      let tc = (0.36 - d) * 6.5;
      const chipMask = (tc <= 0.0 ? 0.0 : tc >= 1.0 ? 1.0 : tc * tc * (3.0 - 2.0 * tc)) * (chipId > 0.24 ? 1.0 : 0.0);

      // Select authentic Venetian marble chip hue (Carrara ivory, Verona terracotta, dark slate, ochre)
      let cr = 0.64, cg = 0.60, cb = 0.54;
      if (chipId > 0.78) { cr = 0.58; cg = 0.28; cb = 0.22; }
      else if (chipId > 0.56) { cr = 0.22; cg = 0.23; cb = 0.25; }
      else if (chipId > 0.38) { cr = 0.66; cg = 0.54; cb = 0.36; }

      const matrixTone = 0.46 + (lo - 0.5) * 0.08 + (md - 0.5) * 0.06 + (hi - 0.5) * 0.04;
      const mr = matrixTone * 1.03;
      const mg = matrixTone * 0.98;
      const mb = matrixTone * 0.89;

      const vein = 0.90 + 0.18 * (hi * 0.6 + hiB * 0.4);
      const ar = mr + (cr * vein - mr) * chipMask;
      const ag = mg + (cg * vein - mg) * chipMask;
      const ab = mb + (cb * vein - mb) * chipMask;

      let h = 0.48 + (md - 0.5) * 0.08 + (hi - 0.5) * 0.05 + chipMask * 0.14;
      if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
      heightBuf[idx] = h;

      const ao = 0.86 + (lo - 0.5) * 0.08 + chipMask * 0.08;
      let rough = 0.54 - chipMask * 0.26 + (md - 0.5) * 0.08;
      if (rough < 0.22) rough = 0.22; else if (rough > 0.68) rough = 0.68;
      const puddle = (1.0 - chipMask) * 0.18;

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = 0;
      ormOut[o + 3] = puddle * 255.0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 4.8);
  }

  // ==========================================================================
  // LAYER 28: Mossy Wet Alley Cobblestones (1024x1024)
  // Irregular Venetian calli basalt & trachyte setts with emerald moss seams
  // ==========================================================================
  function generateLayer28MossyAlleyCobble(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;

    const ROWS = 12;
    const COLS = 8;
    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, v = 0.0, wyRow = 0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v = y * invS;
        wyRow = ((y + 521) & mask) * S;
      }
      const u = x * invS;
      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const warp = nMid[wyRow + ((x + 317) & mask)] - 0.5;

      const gy = v * ROWS + warp * 0.16;
      const iy = Math.floor(gy);
      const fy = gy - iy;
      const rowOff = ((iy & 1) ? 0.48 : 0.0) + (hash2i(iy & 31, 13, 281) - 0.5) * 0.22;
      const gx = u * COLS + rowOff + (lo - 0.5) * 0.14;
      const ix = Math.floor(gx);
      const fx = gx - ix;

      const cId = hash2i(ix & 31, iy & 31, 419);
      const cHue = hash2i(ix & 31, iy & 31, 757);
      const dx = (fx - 0.5) * 2.0;
      const dy = (fy - 0.5) * 2.0;
      const boxD = Math.max(Math.abs(dx), Math.abs(dy));
      const radD = Math.sqrt(dx * dx + dy * dy);
      const edgeD = 1.0 - (boxD * 0.72 + radD * 0.28) + (md - 0.5) * 0.06 + (hi - 0.5) * 0.035;
      let tb = (edgeD - 0.06) * 5.8;
      const stoneMask = tb <= 0.0 ? 0.0 : tb >= 1.0 ? 1.0 : tb * tb * (3.0 - 2.0 * tb);
      let tbv = (edgeD - 0.08) * 3.6;
      const bevel = tbv <= 0.0 ? 0.0 : tbv >= 1.0 ? 1.0 : tbv * tbv * (3.0 - 2.0 * tbv);
      const edgeChip = (edgeD > 0.04 && edgeD < 0.22 && hi > 0.64) ? (0.22 - edgeD) * 5.55 * (hi - 0.64) * 0.42 : 0.0;
      const crownDome = Math.max(0.0, 1.0 - radD * radD * 0.36);

      const mossGrow = Math.max(0.0, Math.min(1.0, (1.0 - stoneMask) * (0.54 + lo * 0.58) + (lo - 0.58) * 0.62));
      let sr = 0.064 + cId * 0.044 + (hi - 0.5) * 0.026;
      let sg = 0.068 + cId * 0.042 + (hi - 0.5) * 0.025;
      let sb = 0.075 + cId * 0.040 + (hi - 0.5) * 0.023;
      if (cHue > 0.68) { sr *= 1.18; sg *= 1.06; sb *= 0.92; }
      else if (cHue < 0.28) { sr *= 0.90; sg *= 0.96; sb *= 1.10; }
      const micro = 0.86 + md * 0.20 + (hi - 0.5) * 0.16 + (crownDome > 0.78 ? (crownDome - 0.78) * 0.35 : 0.0);
      sr *= micro; sg *= micro; sb *= micro;

      const mr = 0.032 + hi * 0.020;
      const mg = 0.078 + md * 0.036;
      const mb = 0.026 + hi * 0.014;

      const ar = sr * stoneMask + (mr - sr * stoneMask) * mossGrow * 0.84;
      const ag = sg * stoneMask + (mg - sg * stoneMask) * mossGrow * 0.84;
      const ab = sb * stoneMask + (mb - sb * stoneMask) * mossGrow * 0.84;

      let h = 0.07 + stoneMask * (0.20 + bevel * (0.48 + cId * 0.16) * crownDome + (md - 0.5) * 0.10 + (hi - 0.5) * 0.06 - edgeChip) + mossGrow * 0.07;
      if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
      heightBuf[idx] = h;

      // Deep mortar/grout AO cavities (0.05..0.11 in alley joints) + crisp bevel cavity rim
      const jointAO = 0.05 + md * 0.04 + mossGrow * 0.08;
      let ao = jointAO + ((0.68 + bevel * 0.32 - edgeChip * 0.45) - jointAO) * stoneMask;
      if (ao < 0.04) ao = 0.04; else if (ao > 1.0) ao = 1.0;

      let puddle = (1.0 - stoneMask) * (0.90 - mossGrow * 0.25) + (stoneMask < 0.88 && lo > 0.50 ? (lo - 0.50) * 0.78 : 0.0);
      if (stoneMask > 0.86 && h > 0.64) puddle = 0.0;
      if (puddle < 0.0) puddle = 0.0; else if (puddle > 0.95) puddle = 0.95;

      let sRough = 0.20 + (1.0 - crownDome) * 0.24 + edgeChip * 0.25 + (md - 0.5) * 0.12 + mossGrow * 0.44;
      if (sRough < 0.16) sRough = 0.16; else if (sRough > 0.88) sRough = 0.88;
      const rough = sRough + (0.048 - sRough) * (puddle * 0.88);

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = 0;
      ormOut[o + 3] = puddle * 255.0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 11.4);
  }

  // ==========================================================================
  // LAYER 29: Carved Weathered Istrian Ashlar Stone (1024x1024)
  // Rusticated Venetian palazzo & bridge limestone blocks with lime mortar seams
  // ==========================================================================
  function generateLayer29WeatheredIstrianAshlar(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    const ROWS = 6;
    const COLS = 4;
    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, v = 0.0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v = y * invS;
      }
      const u = x * invS;
      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const vt = nVert[idx];

      const gy = v * ROWS + (md - 0.5) * 0.036;
      const iy = Math.floor(gy);
      const fy = gy - iy;
      const gx = u * COLS + ((iy & 1) ? 0.5 : 0.0) + (md - 0.5) * 0.036;
      const ix = Math.floor(gx);
      const fx = gx - ix;

      const bId = hash2i(ix & 15, iy & 15, 613);
      const bWarm = hash2i(ix & 15, iy & 15, 887);
      const edgeU = Math.min(fx, 1.0 - fx);
      const edgeV = Math.min(fy, 1.0 - fy);
      const seamD = Math.min(edgeU * 1.4, edgeV) + (hi - 0.5) * 0.012;
      let ts = (seamD - 0.022) * 26.0;
      const blockMask = ts <= 0.0 ? 0.0 : ts >= 1.0 ? 1.0 : ts * ts * (3.0 - 2.0 * ts);
      let tbv = (seamD - 0.030) * 10.5;
      const bevel = tbv <= 0.0 ? 0.0 : tbv >= 1.0 ? 1.0 : tbv * tbv * (3.0 - 2.0 * tbv);

      // Multi-octave rusticated bevel chipping & karst micro-pitting
      const arrisChip = (seamD < 0.085 && (hi > 0.66 || md > 0.70))
        ? (0.085 - (seamD > 0.0 ? seamD : 0.0)) * 11.76 * ((hi > 0.66 ? (hi - 0.66) * 0.46 : 0.0) + (md > 0.70 ? (md - 0.70) * 0.36 : 0.0))
        : 0.0;
      const pit = md < 0.25 ? (0.25 - md) * 1.25 : 0.0;
      let trs = (vt * 0.76 + lo * 0.24 - 0.44) * 2.55;
      const rainStreak = trs <= 0.0 ? 0.0 : trs >= 1.0 ? 1.0 : trs * trs * (3.0 - 2.0 * trs);

      const bevelHL = (bevel > 0.15 && bevel < 0.92) ? bevel * (1.0 - bevel) * 0.09 : 0.0;
      const baseTone = (0.36 + bId * 0.11 + (lo - 0.5) * 0.09 + (hi - 0.5) * 0.065 + bevelHL - pit * 0.15 - arrisChip * 0.10) * (1.0 - rainStreak * 0.28);
      const sr = baseTone * (1.03 + bWarm * 0.05);
      const sg = baseTone * (0.98 + bWarm * 0.02);
      const sb = baseTone * (0.87 - bWarm * 0.04) * (1.0 + rainStreak * 0.04);

      const mr = 0.085 + hi * 0.030;
      const mg = 0.082 + hi * 0.028;
      const mb = 0.075 + hi * 0.025;

      const ar = mr + (sr - mr) * blockMask;
      const ag = mg + (sg - mg) * blockMask;
      const ab = mb + (sb - mb) * blockMask;

      let h = 0.08 + blockMask * (0.20 + bevel * 0.56 + (md - 0.5) * 0.10 + (hi - 0.5) * 0.07 - pit * 0.20 - arrisChip);
      if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
      heightBuf[idx] = h;

      // Deep recessed mortar AO cavity (0.06..0.11) + under-course shadow lip
      const underShadow = fy > 0.84 ? 1.0 - (fy - 0.84) * 2.1 : 1.0;
      const mAO = 0.065 + md * 0.035;
      let ao = (mAO + ((0.68 + bevel * 0.32 - pit * 0.24 - arrisChip * 0.45) * underShadow - mAO) * blockMask) * (1.0 - rainStreak * 0.20);
      if (ao < 0.05) ao = 0.05; else if (ao > 1.0) ao = 1.0;

      // Glossy wet runoff streaks (0.22..0.34) vs rough dry carved limestone (0.68..0.90)
      let sRough = 0.68 + (md - 0.5) * 0.16 - rainStreak * 0.42 + pit * 0.14 + arrisChip * 0.16;
      if (sRough < 0.22) sRough = 0.22; else if (sRough > 0.90) sRough = 0.90;
      const rough = 0.88 + (sRough - 0.88) * blockMask;
      const puddle = (1.0 - blockMask) * 0.30 + rainStreak * blockMask * 0.36;

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = 0;
      ormOut[o + 3] = (puddle > 0.48 ? 0.48 : puddle) * 255.0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 10.6);
  }

  // ==========================================================================
  // LAYER 30: Weathered Teal-Blue Venetian Intonaco Plaster (1024x1024)
  // Aged mineral-washed Mediterranean teal plaster with craze cracks & lime salt
  // ==========================================================================
  function generateLayer30TealIntonacoPlaster(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, hiBRow = 0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        hiBRow = ((y + 397) & mask) * S;
      }
      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const vt = nVert[idx];
      const hiB = nHigh[hiBRow + ((x + 251) & mask)];

      // Troweled lime plaster undulations + hairline plaster cracks + subtle warm brick/lime peep-through
      const trowel = lo * 0.56 + md * 0.32 + hi * 0.12;
      const crack = Math.abs(md - 0.48) < 0.016 ? (1.0 - Math.abs(md - 0.48) * 62.5) : 0.0;
      const efflo = lo > 0.66 ? (lo - 0.66) * 1.45 : 0.0;
      const streak = vt > 0.58 ? (vt - 0.58) * 0.85 : 0.0;

      const base = 0.90 + (trowel - 0.5) * 0.24 + (hiB - 0.5) * 0.08 - streak * 0.18;
      let ar = (0.145 * base + efflo * 0.18) * (1.0 - crack * 0.45);
      let ag = (0.285 * base + efflo * 0.17) * (1.0 - crack * 0.45);
      let ab = (0.315 * base + efflo * 0.16) * (1.0 - crack * 0.45);
      if (ar < 0.04) ar = 0.04; else if (ar > 0.62) ar = 0.62;
      if (ag < 0.08) ag = 0.08; else if (ag > 0.68) ag = 0.68;
      if (ab < 0.10) ab = 0.10; else if (ab > 0.72) ab = 0.72;

      let h = 0.52 + (trowel - 0.5) * 0.24 + (hi - 0.5) * 0.08 - crack * 0.32;
      if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
      heightBuf[idx] = h;

      const ao = 0.54 + trowel * 0.36 - crack * 0.32 - streak * 0.12;
      let rough = 0.58 + (md - 0.5) * 0.20 + efflo * 0.14 - streak * 0.14;
      if (rough < 0.46) rough = 0.46; else if (rough > 0.94) rough = 0.94;
      const puddle = (1.0 - h) * 0.20 + streak * 0.24;

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = 0;
      ormOut[o + 3] = (puddle > 0.38 ? 0.38 : puddle) * 255.0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 5.2);
  }

  // ==========================================================================
  // LAYER 4: Forged Wrought Iron, Galvanized Street-Bin Metal & Ebony Lacquer (1024x1024)
  // Round 8: Crisp hammered/brushed dark metal micro-facets & subtle rain-streak roughness
  // (Shader promotes wrought-iron/bin roughness via clamp(R*2.4+0.18, 0.32..0.54) while
  // keeping concert-grand ebony piano wood sleek at R 0.055..0.13, ORM.b=0, ORM.a=0!)
  // ==========================================================================
  function generateLayer4PianoEbonyIron(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, vRingBase = 0.0, hiBRow = 0, mdBRow = 0;
    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        vRingBase = y * invS * 36.0;
        hiBRow = ((y + 347) & mask) * S;
        mdBRow = ((y + 521) & mask) * S;
      }
      const idxT = x * S + y;

      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const hiB = nHigh[hiBRow + ((x + 619) & mask)];
      const mdB = nMid[mdBRow + ((x + 283) & mask)];
      const grainH = nVert[idxT];
      const grainV = nVert[idx];

      // Fine brushed rolling grain + subtle hammered wrought-iron anvil dimples & galvanized spangle facets
      const brushWave = SIN_LUT[((vRingBase + lo * 1.0 + md * 0.24) * SIN_LEN) & SIN_MASK] * 0.5 + 0.5;
      const brushedGrain = brushWave * 0.32 + grainH * 0.52 + grainV * 0.16;

      // Hammered blacksmith dimple facets (smoothly sculpted craters so iron balconies & bins catch lantern glints!)
      const cellA = md * 0.62 + mdB * 0.38;
      let hammerDimple = 0.0;
      if (cellA < 0.44) {
        let th = (0.44 - cellA) * 3.846;
        if (th > 1.0) th = 1.0;
        hammerDimple = th * th * (3.0 - 2.0 * th) * 0.095;
      }
      const spangleFacet = (hi - hiB) * 0.036;
      const microScuff = (grainH - 0.5) * 0.056 + (grainV - 0.5) * 0.022 + (hi - 0.5) * 0.024;
      const forgePit = hi > 0.80 && grainH < 0.44 ? (hi - 0.80) * 0.11 : 0.0;

      let h = 0.54 + (lo - 0.5) * 0.050 + (brushedGrain - 0.5) * 0.044 + microScuff + spangleFacet - hammerDimple - forgePit;
      if (h < 0.36) h = 0.36; else if (h > 0.68) h = 0.68;
      heightBuf[idx] = h;

      // Subtle vertical rainwater-streak patina & roughness contrast across forged iron / galvanized bin metal
      let trs = (grainV * 0.74 + lo * 0.26 - 0.42) * 2.50;
      const rainStreak = trs <= 0.0 ? 0.0 : trs >= 1.0 ? 1.0 : trs * trs * (3.0 - 2.0 * trs);

      const base = (0.160 + brushedGrain * 0.072 + spangleFacet * 0.42 + (lo - 0.5) * 0.024 - hammerDimple * 0.32 - forgePit * 0.26) * (1.0 - rainStreak * 0.14);
      let ao = 0.92 + md * 0.07 - hammerDimple * 1.15 - forgePit * 0.95 - rainStreak * 0.06;
      if (ao < 0.74) ao = 0.74; else if (ao > 1.0) ao = 1.0;

      // Roughness spans 0.055..0.148 -> unlocks full 0.32..0.54 wrought-iron/bin specular range in render_engine.js
      // while keeping ebony piano wood glassy within 0.055..0.13!
      let rough = 0.092 + (1.0 - brushedGrain) * 0.034 + hammerDimple * 0.36 + (hi - 0.5) * 0.018 + forgePit * 0.25 - rainStreak * 0.046;
      if (rough < 0.055) rough = 0.055; else if (rough > 0.148) rough = 0.148;

      const o = idx << 2;
      albedoOut[o] = (base * 0.99 + brushedGrain * 0.008) * 255.0;
      albedoOut[o + 1] = (base * 0.99) * 255.0;
      albedoOut[o + 2] = (base * 1.04 + rainStreak * 0.006) * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = 0;
      ormOut[o + 3] = 0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 3.8);
  }

  // ==========================================================================
  // LAYER 5: Spotless Luminous Ivory-Porcelain / Skin-Safe Alabaster (1024x1024)
  // Zero dark cracks or marble blotches! POM height strictly flat/micro-smooth 126..130
  // (Richly veined Carrara/Nero architectural marble lives on Layer 12!)
  // ==========================================================================
  function generateLayer5CarraraMarble(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, hiRowB = 0, hiRowC = 0, midRowB = 0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        hiRowB = ((y + 389) & mask) * S;
        hiRowC = ((y + 733) & mask) * S;
        midRowB = ((y + 197) & mask) * S;
      }

      const lo = nLow[idx];
      const md = nMid[idx];
      const mdB = nMid[midRowB + ((x + 281) & mask)];
      const hi = nHigh[idx];
      const hiB = nHigh[hiRowB + ((x + 523) & mask)];
      const hiC = nHigh[hiRowC + ((x + 179) & mask)];

      // Round 10: Organic skin micro-pore dimples + fine epidermal cross-grain (zero cracks/pits, marble-safe!)
      const fineGrain = (hi - 0.5) * 0.48 + (hiB - 0.5) * 0.32 + (hiC - 0.5) * 0.20;
      const poreProd = hi * hiB;
      const microDimple = poreProd < 0.16 ? (0.16 - poreProd) * 1.85 : 0.0;
      const softSheen = (lo - 0.5) * 0.55 + (md - 0.5) * 0.45;

      // Strictly micro-smooth POM height inside [0.495, 0.509] -> exact byte range 126..130!
      let h = 0.5025 + fineGrain * 0.0085 - microDimple * 0.011 + softSheen * 0.003;
      if (h < 0.495) h = 0.495; else if (h > 0.509) h = 0.509;
      heightBuf[idx] = h;

      // Subtle living dermal capillary redness mottling + marble-safe luminous ivory (~0.640 linear)
      const capMottle = (md - mdB) * 0.5 + (lo - 0.5) * 0.35;
      const base = 0.640 + softSheen * 0.016 + fineGrain * 0.011 - microDimple * 0.014;
      const ar = base * (1.010 + capMottle * 0.022);
      const ag = base * (0.998 - capMottle * 0.006);
      const ab = base * (0.990 - capMottle * 0.016);

      // Gentle pore micro-cavity AO + subtle T-zone / cheek organic roughness variation (0.32..0.48)
      const ao = 0.986 + fineGrain * 0.014 - microDimple * 0.045 + (lo - 0.5) * 0.010;
      let rough = 0.39 + (lo - 0.5) * 0.095 + (mdB - 0.5) * 0.055 + microDimple * 0.08 + fineGrain * 0.03;
      if (rough < 0.32) rough = 0.32; else if (rough > 0.48) rough = 0.48;

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = 0;
      ormOut[o + 3] = 0;
    }

    // Crisp-yet-silky organic pore micro-normal (NXstd ~ 3.2..3.6; POM height stays strictly 126..130!)
    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 12.5);
  }

  // ==========================================================================
  // LAYER 6: Carved Italian Walnut, Aged Oak Woodgrain & Timber (1024x1024, DRY)
  // Round 9: Multi-harmonic cathedral growth rings, open-pore vessels & medullary rays
  // Strictly matte-satin roughness 0.74..0.95, ORM.a = 0 (guardhouse, mask-atelier & bark)
  // ==========================================================================
  function generateLayer6TimberBarkEarth(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, v = 0.0, wyRow = 0, wxRow = 0, hiBRow = 0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v = y * invS;
        wyRow = ((y + 683) & mask) * S;
        wxRow = ((y + 211) & mask) * S;
        hiBRow = ((y + 397) & mask) * S;
      }
      const u = x * invS;

      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const hiB = nHigh[hiBRow + ((x + 541) & mask)];
      const vt = nVert[idx];
      const wx = nLow[wxRow + ((x + 719) & mask)] * 2.0 - 1.0;
      const wy = nLow[wyRow + ((x + 341) & mask)] * 2.0 - 1.0;

      // Multi-harmonic Italian walnut cathedral growth rings + subtle organic grain swirl
      const ringPhase = u * 7.0 + v * 1.0 + wx * 0.42 + lo * 1.35 + (md - 0.5) * 0.18 + 8.0;
      const ring1 = SIN_LUT[(ringPhase * SIN_LEN) & SIN_MASK] * 0.5 + 0.5;
      const ring2 = SIN_LUT[((ringPhase * 2.0 + 0.35) * SIN_LEN) & SIN_MASK] * 0.5 + 0.5;
      const cathedral = ring1 * 0.68 + ring2 * 0.32;
      const latewood = cathedral * cathedral;

      // Crisp longitudinal open-pore walnut vessels & fine cross-grain medullary ray flecks
      const fineFiber = vt * 0.58 + cathedral * 0.30 + (hi - 0.5) * 0.12;
      const poreGroove = (vt < 0.34 && hi > 0.58) ? (0.34 - vt) * (hi - 0.58) * 3.8 : 0.0;
      const porePin = (hi > 0.76 && hiB > 0.66) ? (hi - 0.76) * 1.55 : 0.0;
      const rayFleck = (hiB > 0.78 && md > 0.56) ? (hiB - 0.78) * 0.42 : 0.0;
      const adzeRipple = SIN_LUT[((v * 28.0 + lo * 0.9) * SIN_LEN) & SIN_MASK] * 0.014;

      let h = 0.48 + (fineFiber - 0.5) * 0.24 + (latewood - 0.5) * 0.12 + (lo - 0.5) * 0.10 + adzeRipple - poreGroove * 0.36 - porePin * 0.18;
      if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
      heightBuf[idx] = h;

      // Rich hand-rubbed carved walnut / aged oak palette (warm deep heartwood vs darker latewood veins)
      const patina = 0.80 + lo * 0.18 + (cathedral - 0.5) * 0.24 + (vt - 0.5) * 0.14 + rayFleck * 0.18 - poreGroove * 0.32 - porePin * 0.12;
      let ar = 0.205 * patina + (hi - 0.5) * 0.016;
      let ag = 0.156 * patina + (hi - 0.5) * 0.013;
      let ab = 0.114 * patina + (hi - 0.5) * 0.010;

      // Very subtle damp-crevice patina only in deepest pockets (keeps indoor furniture pure walnut!)
      let tm = (lo * 0.65 + md * 0.35 - 0.76) * 4.545;
      const dampPatina = tm <= 0.0 ? 0.0 : tm >= 1.0 ? 1.0 : tm * tm * (3.0 - 2.0 * tm);
      if (dampPatina > 0.0) {
        const dm = dampPatina * 0.18;
        ar += (0.068 - ar) * dm;
        ag += (0.088 - ag) * dm;
        ab += (0.050 - ab) * dm;
      }

      let ao = (0.64 + fineFiber * 0.30 - poreGroove * 0.42 - porePin * 0.20) * (1.0 - dampPatina * 0.10);
      if (ao < 0.34) ao = 0.34; else if (ao > 1.0) ao = 1.0;
      let rough = 0.81 + (1.0 - latewood) * 0.08 + poreGroove * 0.14 + porePin * 0.06 - rayFleck * 0.10 + (md - 0.5) * 0.05;
      if (rough < 0.74) rough = 0.74; else if (rough > 0.95) rough = 0.95;

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = 0;
      ormOut[o + 3] = 0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 7.0);
  }

  // ==========================================================================
  // LAYER 7: Fine Wet Herringbone Melton Wool Overcoat Weave (1024x1024, DRY)
  // Round 9: Crisp micro-chevron Savile-Row herringbone twill + rain-damp sheen
  // Soft POM height strictly inside 120..136 (zero cloth POM swimming!)
  // ==========================================================================
  function generateLayer7OvercoatWoolVelvet(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;

    // 16 C0-continuous Savile-Row herringbone V-chevrons across tile (128 diagonal twill wales, 0 Nyquist striping!)
    const CHEVRONS = 16.0;
    const uTriArr = new Float32Array(S);
    const uWeftArr = new Float32Array(S);
    for (let x = 0; x < S; x++) {
      const u = x * invS;
      const cp = u * CHEVRONS;
      const cf = cp - (cp | 0);
      // Continuous triangular wave [0 -> 1 -> 0] creates authentic interlocking V-chevron herringbone peaks
      uTriArr[x] = (cf < 0.5 ? cf : 1.0 - cf) * 8.0;
      uWeftArr[x] = SIN_LUT[((u * 192.0) * SIN_LEN) & SIN_MASK] * 0.5 + 0.5;
    }

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, vTwill = 0.0, vWeft = 0.5, hiRowB = 0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        const v = y * invS;
        vTwill = v * 128.0;
        vWeft = SIN_LUT[((v * 192.0) * SIN_LEN) & SIN_MASK] * 0.5 + 0.5;
        hiRowB = ((y + 431) & mask) * S;
      }

      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const hiB = nHigh[hiRowB + ((x + 617) & mask)];

      // Crisp C0-continuous herringbone V-chevron twill blended into brushed melton wool fibers
      const twillPhase = uTriArr[x] + vTwill + (md - 0.5) * 0.32 + 256.0;
      const herringTwill = SIN_LUT[(twillPhase * SIN_LEN) & SIN_MASK] * 0.5 + 0.5;
      const fineWeft = uWeftArr[x] * 0.5 + vWeft * 0.5;
      const woolNap = hi * 0.48 + hiB * 0.30 + md * 0.22;
      const fabric = woolNap * 0.44 + herringTwill * 0.44 + fineWeft * 0.12;

      // Subtle rain-dampened wool patches (darker wet wool sheen vs matte dry nap)
      let td = (lo * 0.62 + md * 0.38 - 0.44) * 2.7778;
      const wetPatch = td <= 0.0 ? 0.0 : td >= 1.0 ? 1.0 : td * td * (3.0 - 2.0 * td);

      // Soft POM height strictly inside [0.471, 0.533] -> exact byte range 120..136!
      let h = 0.502 + (fabric - 0.5) * 0.052 + (lo - 0.5) * 0.014;
      if (h < 0.471) h = 0.471; else if (h > 0.533) h = 0.533;
      heightBuf[idx] = h;

      // Tailored dark charcoal-slate herringbone wool (neutral-cool for scarf/coat/cuff tints!)
      const luma = (0.128 + (herringTwill - 0.5) * 0.028 + (woolNap - 0.5) * 0.016 + (lo - 0.5) * 0.012) * (1.0 - wetPatch * 0.14);
      const ao = 0.87 + (fabric - 0.5) * 0.16 + (lo - 0.5) * 0.04;
      // Wet herringbone sheen dips cleanly to 0.66 against dry matte wool 0.88 (matches shader clamp 0.62..0.90!)
      let rough = 0.86 + (0.5 - herringTwill) * 0.08 - wetPatch * 0.16 + (md - 0.5) * 0.05;
      if (rough < 0.66) rough = 0.66; else if (rough > 0.90) rough = 0.90;

      const o = idx << 2;
      albedoOut[o] = luma * 246.0;
      albedoOut[o + 1] = luma * 250.0;
      albedoOut[o + 2] = luma * 265.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = 0;
      ormOut[o + 3] = 0;
    }

    // Crisp tactile herringbone wool micro-normal (reads razor-sharp on 1P sleeve cuff & 3P greatcoat!)
    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 2.4);
  }

  // ==========================================================================
  // LAYER 8: Herringbone Oak Parquet Flooring (1024x1024, DRY interior ORM.a = 0)
  // Exact 4:1 interlocking 45-degree European oak staves, seamless periodic on [0,1)^2
  // ==========================================================================
  function generateLayer8HerringboneParquet(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    // 16x16 periodic plank property table (r, g, b, heightBias, grainPhase, roughBias)
    const P_DIM = 16;
    const STR = 6;
    const pProps = new Float32Array(P_DIM * P_DIM * 2 * STR);
    for (let ori = 0; ori < 2; ori++) {
      for (let py = 0; py < P_DIM; py++) {
        for (let px = 0; px < P_DIM; px++) {
          const h1 = hash2i(px, py, 811 + ori * 53);
          const h2 = hash2i(px, py, 859 + ori * 71);
          const h3 = hash2i(px, py, 907 + ori * 89);
          // Warm aged European honey-chestnut / smoked oak stave variation (linear 0.18..0.32)
          const tone = 0.21 + h1 * 0.095;
          const off = ((ori * P_DIM + py) * P_DIM + px) * STR;
          pProps[off] = tone * 1.04 + (h2 - 0.5) * 0.032;
          pProps[off + 1] = tone * 0.65 + (h2 - 0.5) * 0.022;
          pProps[off + 2] = tone * 0.34 + (h2 - 0.5) * 0.015;
          pProps[off + 3] = 0.88 + h3 * 0.10;
          pProps[off + 4] = h2 * 16.0;
          pProps[off + 5] = (h3 - 0.5) * 0.08;
        }
      }
    }

    const N = 16.0; // 4 full chevron pairs across tile, period-16 guarantees exact wrap!
    for (let y = 0; y < S; y++) {
      const v = y * invS;
      const rowOff = y * S;
      for (let x = 0; x < S; x++) {
        const u = x * invS;
        const idx = rowOff + x;

        const lo = nLow[idx];
        const md = nMid[idx];
        const hi = nHigh[idx];

        const a = (u + v) * N;
        const b = (u - v + 2.0) * N;
        const ia = a | 0;
        const ib = b | 0;
        const fa = a - ia;
        const fb = b - ib;

        const m = (ia + ib) & 7;
        let ori, pidA, pidB, uLong, uWide;
        if (m < 4) {
          // Horizontal stave along +a (length 4, width 1)
          ori = 0;
          pidA = (ia - m) & 15;
          pidB = ib & 15;
          uLong = (m + fa) * 0.25;
          uWide = fb;
        } else {
          // Vertical stave along +b (length 4, width 1)
          ori = 1;
          pidA = ia & 15;
          pidB = (ib - (m - 4)) & 15;
          uLong = ((m - 4) + fb) * 0.25;
          uWide = fa;
        }

        // Distance to plank edges in stave-width units (length = 4 widths)
        const dLong = (uLong < 0.5 ? uLong : 1.0 - uLong) * 4.0;
        const dWide = uWide < 0.5 ? uWide : 1.0 - uWide;
        const dEdge = dLong < dWide ? dLong : dWide;

        // Crisp micro-chamfered oak plank joints
        let tSeam = (dEdge - 0.022) * 28.5714;
        const plankMask = tSeam <= 0.0 ? 0.0 : tSeam >= 1.0 ? 1.0 : tSeam * tSeam * (3.0 - 2.0 * tSeam);
        let tBev = (dEdge - 0.015) * 10.5263;
        const bevel = tBev <= 0.0 ? 0.0 : tBev >= 1.0 ? 1.0 : tBev * tBev * (3.0 - 2.0 * tBev);

        const pOff = ((ori * P_DIM + pidB) * P_DIM + pidA) * STR;

        // Directional oak grain + medullary ray flecks flowing strictly along each stave's 45-degree long axis!
        const gX = ((uWide * 420.0 + pProps[pOff + 4] * 37.0) | 0) & mask;
        const gY = ((uLong * 220.0 + pProps[pOff + 4] * 19.0) | 0) & mask;
        const fiber = nVert[gY * S + gX];
        const cathedral = SIN_LUT[((uWide * 5.2 + pProps[pOff + 4] + (fiber - 0.5) * 0.9 + lo * 0.6) * SIN_LEN) & SIN_MASK] * 0.5 + 0.5;
        const woodGrain = cathedral * 0.44 + fiber * 0.56;
        // Subtle quarter-sawn oak medullary ray sheen flecks
        const rayFleck = hi > 0.78 && fiber > 0.56 ? (hi - 0.78) * 1.6 : 0.0;

        // POM height: dark bevel grooves 0.16..0.24, hand-scraped satin oak staves 0.78..0.98
        const seamH = 0.15 + hi * 0.05;
        let staveH = 0.28 + bevel * (0.64 * pProps[pOff + 3]) + (woodGrain - 0.5) * 0.072 + (hi - 0.5) * 0.028;
        if (staveH < 0.0) staveH = 0.0; else if (staveH > 1.0) staveH = 1.0;
        heightBuf[idx] = seamH + (staveH - seamH) * plankMask;

        // Albedo: rich warm satin-varnished oak parquet (linear 0.18..0.32)
        const grainMod = 0.79 + woodGrain * 0.35 + rayFleck * 0.08 + (hi - 0.5) * 0.04;
        let ar = pProps[pOff] * grainMod;
        let ag = pProps[pOff + 1] * grainMod;
        let ab = pProps[pOff + 2] * grainMod;

        // Subtle darkened plank groove
        ar = 0.042 + (ar - 0.042) * plankMask;
        ag = 0.026 + (ag - 0.026) * plankMask;
        ab = 0.014 + (ab - 0.014) * plankMask;

        const ao = 0.18 + ((0.74 + bevel * 0.26 - (1.0 - woodGrain) * 0.08) - 0.18) * plankMask;
        let rough = 0.30 + pProps[pOff + 5] + (1.0 - woodGrain) * 0.12 - rayFleck * 0.08 + (md - 0.5) * 0.07;
        if (rough < 0.24) rough = 0.24; else if (rough > 0.46) rough = 0.46;
        rough = 0.78 + (rough - 0.78) * plankMask;

        const o = idx << 2;
        albedoOut[o] = ar * 255.0;
        albedoOut[o + 1] = ag * 255.0;
        albedoOut[o + 2] = ab * 255.0;
        albedoOut[o + 3] = 255;

        ormOut[o] = ao * 255.0;
        ormOut[o + 1] = rough * 255.0;
        ormOut[o + 2] = 0;
        ormOut[o + 3] = 0; // DRY interior!
      }
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 5.6);
  }

  // ==========================================================================
  // LAYER 9: Pure Hand-Troweled Venetian Marmorino Lime Wall Plaster (1024x1024, DRY)
  // Round 13: Crisp fine-grained architectural lime stucco fallback (zero cartoon diamond/dot stamps!)
  // ==========================================================================
  function generateLayer9DamaskWainscot(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, trowRow = 0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        trowRow = ((y + 311) & mask) * S;
      }

      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const trow = nMid[trowRow + ((x + 173) & mask)];

      // Fine hand-troweled Italian lime-sand mineral plaster (cleanly tintable by interiors.js!)
      const mineral = (lo - 0.5) * 0.085 + (md - 0.5) * 0.055 + (trow - 0.5) * 0.045 + (hi - 0.5) * 0.038;
      const ar = 0.445 + mineral * 0.72;
      const ag = 0.422 + mineral * 0.68;
      const ab = 0.376 + mineral * 0.62;

      let h = 0.50 + (lo - 0.5) * 0.14 + (md - 0.5) * 0.12 + (trow - 0.5) * 0.09 + (hi - 0.5) * 0.08;
      if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
      heightBuf[idx] = h;

      const ao = 0.88 + (lo - 0.5) * 0.08 + (md - 0.5) * 0.06;
      const rough = 0.78 + (md - 0.5) * 0.10 + (hi - 0.5) * 0.08 - (trow - 0.5) * 0.06;

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = 0;
      ormOut[o + 3] = 0; // DRY interior!
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 4.4);
  }

  // ==========================================================================
  // LAYER 10: Venetian Jacquard Silk-Velvet Damask, Cravat & Awning Fabric (1024x1024, DRY)
  // Round 9: Curved Baroque ogee-trellis & acanthus-floret jacquard weave + plush nap
  // ==========================================================================
  function generateLayer10CrimsonVelvetCarpet(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;

    const uWeaveArr = new Float32Array(S);
    const uOgeeArr = new Float32Array(S);
    const uSin12 = new Float32Array(S);
    for (let x = 0; x < S; x++) {
      const u = x * invS;
      uWeaveArr[x] = SIN_LUT[((u * 320.0) * SIN_LEN) & SIN_MASK] * 0.5 + 0.5;
      uOgeeArr[x] = u * 8.0;
      uSin12[x] = SIN_LUT[((u * 16.0) * SIN_LEN) & SIN_MASK];
    }

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, vWeave = 0.5, v8 = 0.0, vOgeeWave = 0.0, vSin16 = 0.0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        const v = y * invS;
        vWeave = SIN_LUT[((v * 320.0) * SIN_LEN) & SIN_MASK] * 0.5 + 0.5;
        v8 = v * 8.0;
        vOgeeWave = SIN_LUT[(v8 * SIN_LEN) & SIN_MASK] * 0.14;
        vSin16 = SIN_LUT[((v * 16.0) * SIN_LEN) & SIN_MASK];
      }

      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];

      // Fine jacquard warp/weft thread weave + plush velvet micro-pile nap
      const threadWarp = uWeaveArr[x];
      const threadWeft = vWeave;
      const pile = (threadWarp * 0.5 + threadWeft * 0.5) * 0.28 + hi * 0.72;
      const nap = lo * 0.54 + md * 0.46;

      // Curved Venetian Baroque ogee-trellis medallion brocade (seamless 8x8 repeat!)
      const uWarp = uOgeeArr[x] + vOgeeWave;
      let dA = uWarp + v8 + 16.0; dA -= (dA | 0);
      let dB = uWarp - v8 + 16.0; dB -= (dB | 0);
      const mA = dA < 0.5 ? dA : 1.0 - dA;
      const mB = dB < 0.5 ? dB : 1.0 - dB;
      const dLine = mA < mB ? mA : mB;
      let brocade = 0.0;
      // Double-bordered ogee scroll ribbon
      if (dLine < 0.072) {
        let tb = (dLine - 0.022) * 20.0;
        brocade = tb <= 0.0 ? 1.0 : 1.0 - tb * tb * (3.0 - 2.0 * tb);
      }
      // Sculpted Venetian acanthus/fleur-de-lis medallion centered inside each ogee cell
      const fx = dA - 0.5;
      const fy = dB - 0.5;
      const fR2 = fx * fx + fy * fy;
      if (fR2 < 0.048) {
        const petalWave = 0.024 + 0.014 * (uSin12[x] * vSin16);
        let tf = (fR2 - petalWave * 0.42) / (petalWave * 0.85 + 0.008);
        const fl = tf <= 0.0 ? 1.0 : tf >= 1.0 ? 0.0 : 1.0 - tf * tf * (3.0 - 2.0 * tf);
        if (fl > brocade) brocade = fl;
      }

      // Directionally woven jacquard threads: satin-warp ridges on brocade vs velvet pile on ground!
      const jacquardThread = brocade * (threadWarp * 0.65 + 0.35) + (1.0 - brocade) * pile;
      let h = 0.42 + jacquardThread * 0.14 + (nap - 0.5) * 0.16 + brocade * 0.22;
      if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
      heightBuf[idx] = h;

      // Deep Venetian crimson velvet + luminous antique-gold silk jacquard weave (linear)
      const vShade = 0.82 + nap * 0.26 + (pile - 0.5) * 0.10;
      let ar = 0.225 * vShade;
      let ag = 0.026 * vShade;
      let ab = 0.040 * vShade;

      if (brocade > 0.0) {
        const bm = brocade * (0.40 + 0.14 * threadWarp);
        ar += (0.46 - ar) * bm;
        ag += (0.28 - ag) * bm;
        ab += (0.075 - ab) * bm;
      }

      const ao = 0.66 + pile * 0.24 + brocade * 0.09;
      let rough = 0.86 - nap * 0.08 - brocade * (0.20 + threadWarp * 0.04) + (1.0 - pile) * 0.04;
      if (rough < 0.62) rough = 0.62; else if (rough > 0.90) rough = 0.90;
      const metal = brocade * 0.18;

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = metal * 255.0;
      ormOut[o + 3] = 0; // DRY!
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 5.0);
  }

  // ==========================================================================
  // LAYER 11: Filigree Engraved Antique Venetian Brass & Gold Patina (1024x1024, DRY)
  // Round 9: Chased Venetian Baroque filigree scrollwork, guilloche hatch & warm bronze tarnish
  // Close-up hero material for 1P lantern, cufflinks, NPC buttons & Lorenzo's halberd!
  // ==========================================================================
  function generateLayer11PolishedBrassGold(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    const uSin8 = new Float32Array(S);
    const uCos8 = new Float32Array(S);
    const uSin16 = new Float32Array(S);
    for (let x = 0; x < S; x++) {
      const u = x * invS;
      const i8 = ((u * 8.0) * SIN_LEN) | 0;
      uSin8[x] = SIN_LUT[i8 & SIN_MASK];
      uCos8[x] = SIN_LUT[(i8 + 512) & SIN_MASK];
      uSin16[x] = SIN_LUT[((u * 16.0) * SIN_LEN) & SIN_MASK];
    }

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, v = 0.0, fineSpinBase = 0.0, vSin8 = 0.0, vCos8 = 0.0, vSin16 = 0.0, borderBead = 0.0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v = y * invS;
        fineSpinBase = v * 192.0;
        const i8 = ((v * 8.0) * SIN_LEN) | 0;
        vSin8 = SIN_LUT[i8 & SIN_MASK];
        vCos8 = SIN_LUT[(i8 + 512) & SIN_MASK];
        vSin16 = SIN_LUT[((v * 16.0) * SIN_LEN) & SIN_MASK];
        // Subtle horizontal chased molding fillet & millegrain bead bands (4 repeats)
        let vf = v * 4.0; vf -= (vf | 0);
        let dv = vf < 0.5 ? vf : 1.0 - vf;
        borderBead = dv < 0.045 ? (1.0 - dv * 22.2222) : 0.0;
      }
      const u = x * invS;
      const idxT = x * S + y;

      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const brush = nVert[idxT]; // crisp horizontal lathe-spun / hand-brushed brass micro-grooves

      // Hand-chased Venetian Baroque filigree arabesque scrollwork (seamless 8x8 periodic!)
      const scrollA = uSin8[x] * vCos8 + uCos8[x] * vSin16 * 0.55;
      const scrollB = uCos8[x] * vSin8 - uSin16[x] * vCos8 * 0.55;
      const aA = scrollA < 0.0 ? -scrollA : scrollA;
      const aB = scrollB < 0.0 ? -scrollB : scrollB;
      const sDist = aA < aB ? aA : aB;
      let tEng = (sDist - 0.055) * 9.0909;
      const filigreeCut = (1.0 - (tEng <= 0.0 ? 0.0 : tEng >= 1.0 ? 1.0 : tEng * tEng * (3.0 - 2.0 * tEng))) * (1.0 - borderBead * 0.7);

      // Fine engine-turned guilloche diamond micro-hatching inside chased fields + millegrain beads on bands
      const gA = SIN_LUT[((u * 96.0 + v * 96.0) * SIN_LEN) & SIN_MASK];
      const gB = SIN_LUT[((u * 96.0 - v * 96.0 + 128.0) * SIN_LEN) & SIN_MASK];
      const guilloche = (gA * gB) * 0.016 * (0.35 + filigreeCut * 0.65);
      const millegrain = borderBead > 0.25 ? (SIN_LUT[((u * 64.0) * SIN_LEN) & SIN_MASK] * 0.5 + 0.5) * borderBead * 0.075 : 0.0;

      const hammer = (lo - 0.5) * 0.10 + (md - 0.5) * 0.08;
      const fineSpin = SIN_LUT[((fineSpinBase + lo * 0.55) * SIN_LEN) & SIN_MASK] * 0.014;
      const scratch = (brush - 0.5) * 0.082 + (hi - 0.5) * 0.036 + fineSpin;
      let h = 0.62 + hammer + scratch + guilloche + millegrain - filigreeCut * 0.14;
      if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
      heightBuf[idx] = h;

      // Dark sulfided antique bronze patina pooled cleanly inside chased filigree cuts & low hammered pockets
      let tarnish = filigreeCut * 0.72;
      const tRaw = (1.0 - lo) * 0.60 + (1.0 - md) * 0.40;
      if (tRaw > 0.58) {
        let tt = (tRaw - 0.58) * 2.7778;
        if (tt > 1.0) tt = 1.0;
        tarnish += tt * tt * (3.0 - 2.0 * tt) * 0.44;
      }
      if (tarnish > 1.0) tarnish = 1.0;

      const sheen = 0.94 + brush * 0.09 + millegrain * 0.75 + (hi - 0.5) * 0.030;
      const ar = (0.91 * sheen) * (1.0 - tarnish * 0.44);
      const ag = (0.72 * sheen) * (1.0 - tarnish * 0.48);
      const ab = (0.34 * sheen) * (1.0 - tarnish * 0.54);

      let ao = 0.97 - filigreeCut * 0.56 - tarnish * 0.22 + millegrain * 0.42 + (md - 0.5) * 0.05;
      if (ao < 0.24) ao = 0.24; else if (ao > 1.0) ao = 1.0;
      let rough = 0.095 + (1.0 - brush) * 0.055 + tarnish * 0.24 + filigreeCut * 0.08 + hi * 0.022 - millegrain * 0.35;
      if (rough < 0.085) rough = 0.085; else if (rough > 0.42) rough = 0.42;
      const metal = 0.98 - tarnish * 0.24;

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = metal * 255.0;
      ormOut[o + 3] = 0; // DRY!
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 5.8);
  }

  // ==========================================================================
  // LAYER 12: Black / White Chequered Marble Floor Tiles (1024x1024, DRY)
  // Alternating Bianco Carrara & Nero Marquina veined marble slabs, polished for SSR!
  // ==========================================================================
  function generateLayer12CheckeredMarble(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;

    const TILES = 4; // 4x4 slabs per tile (even -> seamless periodic checker!)
    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, v = 0.0, ty = 0, dv = 0.0, wyRow = 0, wxRow = 0;
    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v = y * invS;
        const vt = v * TILES;
        ty = vt | 0;
        const fv = vt - ty;
        dv = fv < 0.5 ? fv : 1.0 - fv;
        wyRow = ((y + 683) & mask) * S;
        wxRow = ((y + 211) & mask) * S;
      }
      const u = x * invS;
      const ut = u * TILES;
      const tx = ut | 0;
      const fu = ut - tx;
      const du = fu < 0.5 ? fu : 1.0 - fu;

      const lo = nLow[idx];
        const md = nMid[idx];
        const hi = nHigh[idx];
        const wx = nLow[wxRow + ((x + 719) & mask)] * 2.0 - 1.0;
        const wy = nLow[wyRow + ((x + 341) & mask)] * 2.0 - 1.0;

        const dEdge = du < dv ? du : dv;
        let tTile = (dEdge - 0.012) * 62.5;
        const tileMask = tTile <= 0.0 ? 0.0 : tTile >= 1.0 ? 1.0 : tTile * tTile * (3.0 - 2.0 * tTile);
        let tBev = (dEdge - 0.010) * 20.0;
        const bevel = tBev <= 0.0 ? 0.0 : tBev >= 1.0 ? 1.0 : tBev * tBev * (3.0 - 2.0 * tBev);

        const isWhite = ((tx + ty) & 1) === 0;
        // Per-tile phase shift so veins break authentically across grout joints!
        const tileShift = (tx * 0.37 + ty * 0.61);

        const c1 = (u * 2.0 + v + tileShift) + wx * 0.46 + wy * 0.24 + (md - 0.5) * 0.22 + 4.0;
        const sv1 = SIN_LUT[(c1 * SIN_LEN) & SIN_MASK];
        const t1 = 1.0 - (sv1 < 0.0 ? -sv1 : sv1);
        const t1_2 = t1 * t1;
        const t1_4 = t1_2 * t1_2;
        const vein1 = t1_4 * t1_4 * (0.45 + 0.55 * lo);

        const c2 = (u - v * 3.0 + tileShift * 1.7) + wy * 0.40 - wx * 0.28 + (hi - 0.5) * 0.15 + 8.0;
        const sv2 = SIN_LUT[(c2 * SIN_LEN) & SIN_MASK];
        const t2 = 1.0 - (sv2 < 0.0 ? -sv2 : sv2);
        const t2_2 = t2 * t2;
        const t2_4 = t2_2 * t2_2;
        const t2_8 = t2_4 * t2_4;
        const vein2 = t2_8 * t2_8 * (0.40 + 0.60 * md);

        const c3 = (u * 3.0 + v * 2.0 + tileShift * 1.1) - wx * 0.36 + wy * 0.32 + (md - 0.5) * 0.18 + 6.0;
        const sv3 = SIN_LUT[(c3 * SIN_LEN) & SIN_MASK];
        const t3 = 1.0 - (sv3 < 0.0 ? -sv3 : sv3);
        const t3_2 = t3 * t3;
        const t3_4 = t3_2 * t3_2;
        const t3_8 = t3_4 * t3_4;
        const goldVein = t3_8 * t3_8 * t3_2 * (0.35 + 0.65 * hi) * 0.68;

        let vein = vein1 * 0.88 + vein2 * 0.74;
        if (vein > 1.0) vein = 1.0;

        // POM height: recessed dark grout 0.16..0.24, crisp beveled marble slabs 0.82..0.98
        const groutH = 0.15 + hi * 0.05;
        const slabH = 0.30 + bevel * 0.65 - vein * 0.055 - goldVein * 0.03 + (hi - 0.5) * 0.016;
        heightBuf[idx] = groutH + (slabH - groutH) * tileMask;

        let ar, ag, ab;
        if (isWhite) {
          // Bianco Carrara white marble with cool grey-blue & warm Calacatta gold micro-veins (linear 0.54..0.64)
          const wBase = 0.638 - (1.0 - lo) * 0.05 + (hi - 0.5) * 0.018;
          ar = wBase + (0.27 - wBase) * (vein * 0.70);
          ag = (wBase + 0.004) + (0.30 - wBase) * (vein * 0.70);
          ab = (wBase + 0.012) + (0.36 - wBase) * (vein * 0.70);
          if (goldVein > 0.01) {
            const gm = goldVein * 0.50;
            ar += (0.56 - ar) * gm;
            ag += (0.45 - ag) * gm;
            ab += (0.28 - ab) * gm;
          }
        } else {
          // Nero Marquina deep obsidian-slate marble with razor-fine white calcite veins (linear)
          const bBase = 0.032 + lo * 0.014 + (hi - 0.5) * 0.008;
          const calcite = vein2 * 0.98 + vein1 * 0.36;
          const cm = calcite > 1.0 ? 1.0 : calcite;
          ar = bBase + (0.54 - bBase) * (cm * 0.68);
          ag = (bBase * 1.04) + (0.56 - bBase) * (cm * 0.68);
          ab = (bBase * 1.14) + (0.60 - bBase) * (cm * 0.68);
        }

        // Grout blend
        const gr = 0.11 + hi * 0.025;
        ar = gr + (ar - gr) * tileMask;
        ag = gr + (ag - gr) * tileMask;
        ab = (gr * 1.04) + (ab - gr * 1.04) * tileMask;

        const ao = 0.26 + ((0.78 + bevel * 0.22 - vein * 0.07) - 0.26) * tileMask;
        // Highly polished dry marble floor (roughness 0.14..0.24) for crisp Cathedral SSR!
        const slabRough = 0.14 + vein * 0.07 + (md - 0.5) * 0.04;
        const rough = 0.78 + (slabRough - 0.78) * tileMask;

        const o = idx << 2;
        albedoOut[o] = ar * 255.0;
        albedoOut[o + 1] = ag * 255.0;
        albedoOut[o + 2] = ab * 255.0;
        albedoOut[o + 3] = 255;

        ormOut[o] = ao * 255.0;
        ormOut[o + 1] = rough * 255.0;
        ormOut[o + 2] = 0;
        ormOut[o + 3] = 0; // DRY interior!
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 5.2);
  }

  // ==========================================================================
  // LAYER 13: Antique Leather Book Spines & Carved Bookshelf Wood (1024x1024, DRY)
  // 4 horizontal walnut shelves packed with gold-tooled 3D rounded leather volumes!
  // ==========================================================================
  function generateLayer13Bookshelf(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    const SHELVES = 4;
    const palette = [
      [0.24, 0.035, 0.038], // oxblood crimson leather (linear)
      [0.032, 0.11, 0.055], // British racing green
      [0.035, 0.058, 0.14], // midnight navy calfskin
      [0.26, 0.10, 0.038],  // cognac saddle leather
      [0.42, 0.31, 0.18],   // aged vellum parchment
      [0.065, 0.055, 0.052],// dark smoked charcoal
      [0.16, 0.042, 0.085], // deep plum morocco
      [0.17, 0.11, 0.048]   // antique umber
    ];

    // Precompute 16-18 books per shelf into direct S-entry horizontal lookup arrays (O(1) per pixel!)
    const shelfBookId = new Array(SHELVES);
    const shelfBookU = new Array(SHELVES);
    const shelfBooks = new Array(SHELVES);
    const rng = makeRng(13131);

    for (let sh = 0; sh < SHELVES; sh++) {
      const count = 15 + Math.floor(rng() * 4);
      const widths = new Float32Array(count);
      let wSum = 0.0;
      for (let b = 0; b < count; b++) {
        widths[b] = 0.65 + rng() * 0.72;
        wSum += widths[b];
      }
      const books = new Array(count);
      const idLut = new Uint8Array(S);
      const uLut = new Float32Array(S);
      let acc = 0.0;
      for (let b = 0; b < count; b++) {
        const x0 = acc;
        const bw = widths[b] / wSum;
        acc += bw;
        const pal = palette[Math.floor(rng() * palette.length)];
        const shade = 0.84 + rng() * 0.32;
        books[b] = {
          r: pal[0] * shade,
          g: pal[1] * shade,
          b: pal[2] * shade,
          topV: 0.70 + rng() * 0.25, // varied book heights!
          depth: 0.72 + rng() * 0.16,
          bandStyle: Math.floor(rng() * 3),
          hasTitlePlate: rng() > 0.32,
          rough: 0.44 + rng() * 0.22
        };
        const i0 = Math.floor(x0 * S);
        const i1 = b === count - 1 ? S : Math.floor(acc * S);
        const invSpan = 1.0 / Math.max(1, i1 - i0);
        for (let x = i0; x < i1; x++) {
          idLut[x] = b;
          uLut[x] = (x - i0 + 0.5) * invSpan;
        }
      }
      shelfBookId[sh] = idLut;
      shelfBookU[sh] = uLut;
      shelfBooks[sh] = books;
    }

    const total = S * S;
    const mask = S - 1;
    const sShift = Math.log2(S) | 0;
    let y = 0, fv = 0.0, isShelfBoard = true, edgeProf = 0.0, shelfShade = 0.78, underShelfShadow = 1.0;
    let idLut = shelfBookId[0], uLut = shelfBookU[0], books = shelfBooks[0];
    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        const sv = y * invS * SHELVES;
        const sh = (sv | 0) & 3;
        fv = sv - (sv | 0);
        idLut = shelfBookId[sh];
        uLut = shelfBookU[sh];
        books = shelfBooks[sh];
        isShelfBoard = fv < 0.135;
        edgeProf = isShelfBoard ? Math.sin((fv / 0.135) * Math.PI) : 0.0;
        shelfShade = 0.78 + edgeProf * 0.30;
        underShelfShadow = fv > 0.90 ? 1.0 - (fv - 0.90) * 5.5 : 1.0;
      }
      const lo = nLow[idx];
        const md = nMid[idx];
        const hi = nHigh[idx];

        let ar, ag, ab, h, ao, rough, metal;

        if (isShelfBoard) {
          // Protruding carved walnut bookshelf ledge (linear)
          const woodH = nVert[x * S + y];
          const woodVal = 0.12 + woodH * 0.055 + (lo - 0.5) * 0.02;
          ar = woodVal * 1.15 * shelfShade;
          ag = woodVal * 0.72 * shelfShade;
          ab = woodVal * 0.42 * shelfShade;
          h = 0.84 + edgeProf * 0.15 + (woodH - 0.5) * 0.025;
          ao = 0.62 + edgeProf * 0.36;
          rough = 0.42 + (1.0 - woodH) * 0.14;
          metal = 0.0;
        } else {
          const bk = books[idLut[x]];
          const bu = uLut[x];

          if (fv > bk.topV) {
            // Deep recessed dark walnut bookshelf cavity behind shorter volumes
            const cavWood = nVert[idx] * 0.024;
            ar = 0.032 + cavWood;
            ag = 0.022 + cavWood * 0.7;
            ab = 0.016 + cavWood * 0.5;
            h = 0.08 + hi * 0.03;
            ao = 0.20 * underShelfShadow;
            rough = 0.84;
            metal = 0.0;
          } else {
            // 3D rounded leather spine with raised cords & gold-leaf tooling!
            const bv = (fv - 0.135) / (bk.topV - 0.135);
            const sx = bu * 2.0 - 1.0;
            const absSx = sx < 0.0 ? -sx : sx;
            const edgeFade = 1.0 - sx * sx;
            const spineCurve = edgeFade > 0.0 ? Math.sqrt(edgeFade) : 0.0;

            let tg = (1.0 - absSx) * 6.25;
            const gapMask = tg <= 0.0 ? 0.0 : tg >= 1.0 ? 1.0 : tg * tg * (3.0 - 2.0 * tg);
            const topBevel = bv > 0.95 ? (1.0 - (bv - 0.95) * 14.0) : 1.0;

            let goldMask = 0.0;
            let ribLift = 0.0;
            let dR1 = bv - 0.16; if (dR1 < 0.0) dR1 = -dR1;
            let dR2 = bv - 0.36; if (dR2 < 0.0) dR2 = -dR2;
            let dR3 = bv - 0.64; if (dR3 < 0.0) dR3 = -dR3;
            let dR4 = bv - 0.84; if (dR4 < 0.0) dR4 = -dR4;
            let dRib = dR1 < dR2 ? dR1 : dR2;
            if (dR3 < dRib) dRib = dR3;
            if (dR4 < dRib) dRib = dR4;
            if (dRib < 0.024) {
              const rt = 1.0 - dRib * 41.6667;
              ribLift = rt * 0.095;
              goldMask = rt > 0.32 ? 0.94 : 0.0;
            }
            if (bk.hasTitlePlate && bv > 0.68 && bv < 0.80 && absSx < 0.70) {
              const onFrame = bv < 0.70 || bv > 0.78 || absSx > 0.56;
              if (onFrame) goldMask = 0.92;
              else if (bv > 0.728 && bv < 0.752 && absSx < 0.44) goldMask = 0.70;
            }

            // Crisp Moroccan pebbled calfskin leather micro-grain + worn rubbed spine-crest polish
            const leatherPebble = (hi - 0.5) * 0.032 + (md - 0.5) * 0.020;
            h = (0.20 + spineCurve * (0.57 * bk.depth) * topBevel + ribLift + leatherPebble * 0.65) * gapMask + 0.11 * (1.0 - gapMask);

            const baseShade = (0.72 + spineCurve * 0.34) * underShelfShadow * (0.55 + 0.45 * gapMask);
            let lr = (bk.r + leatherPebble * 0.85) * baseShade;
            let lg = (bk.g + leatherPebble * 0.85) * baseShade;
            let lb = (bk.b + leatherPebble * 0.85) * baseShade;

            if (goldMask > 0.0) {
              const gm = goldMask * gapMask;
              lr += (0.86 * baseShade - lr) * gm;
              lg += (0.65 * baseShade - lg) * gm;
              lb += (0.22 * baseShade - lb) * gm;
            }

            ar = lr; ag = lg; ab = lb;
            ao = (0.30 + spineCurve * 0.66) * gapMask * underShelfShadow;
            const wornRub = spineCurve * 0.10;
            rough = (bk.rough - wornRub) + (0.20 - (bk.rough - wornRub)) * goldMask + (hi - 0.5) * 0.09;
            metal = goldMask * 0.88;
          }
        }

        heightBuf[idx] = h < 0.0 ? 0.0 : h > 1.0 ? 1.0 : h;
        const o = idx << 2;
        albedoOut[o] = ar * 255.0;
        albedoOut[o + 1] = ag * 255.0;
        albedoOut[o + 2] = ab * 255.0;
        albedoOut[o + 3] = 255;

        ormOut[o] = ao * 255.0;
        ormOut[o + 1] = rough * 255.0;
        ormOut[o + 2] = metal * 255.0;
        ormOut[o + 3] = 0; // DRY interior!
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 6.8);
  }

  // ==========================================================================
  // LAYER 14: Heavy Carved Oak Door Planks & Forged Iron Hardware (1024x1024, DRY)
  // Round 9: Multi-harmonic aged oak cathedral grain, chamfered plank bevels,
  // anvil-peened iron hinge straps & 4-faceted hand-forged rivet studs (56 doors!)
  // ==========================================================================
  function generateLayer14StuddedOakDoor(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    const PLANKS = 6;
    const plankTone = new Float32Array(PLANKS);
    const plankHeight = new Float32Array(PLANKS);
    for (let p = 0; p < PLANKS; p++) {
      plankTone[p] = 0.82 + hash2i(p, 3, 1411) * 0.34;
      plankHeight[p] = 0.65 + hash2i(p, 7, 1453) * 0.10;
    }

    const studYs = [0.08, 0.22, 0.78, 0.92];
    const strapHalfWLut = new Float32Array(S);
    for (let x = 0; x < S; x++) {
      const u = x * invS;
      let sw = 0.036;
      if (u > 0.72 && u < 0.86) sw = 0.036 + Math.sin(((u - 0.72) / 0.14) * Math.PI) * 0.022;
      else if (u >= 0.86) { sw = 0.036 * (1.0 - (u - 0.86) / 0.08); if (sw < 0.0) sw = 0.0; }
      strapHalfWLut[x] = sw;
    }

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, v = 0.0, dStrap = 1.0, inStrapBand = false, inStudBand = false, studRowIdx = 0, adzeWave = 0.0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v = y * invS;
        let dA = v - 0.22; if (dA < 0.0) dA = -dA;
        let dB = v - 0.78; if (dB < 0.0) dB = -dB;
        dStrap = dA < dB ? dA : dB;
        inStrapBand = dStrap < 0.072;
        let nearStudY = 1.0;
        studRowIdx = 0;
        for (let sr = 0; sr < 4; sr++) {
          let d = v - studYs[sr]; if (d < 0.0) d = -d;
          if (d < nearStudY) { nearStudY = d; studRowIdx = sr; }
        }
        inStudBand = nearStudY < 0.022;
        adzeWave = SIN_LUT[((v * 32.0) * SIN_LEN) & SIN_MASK] * 0.012;
      }

      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const vt = nVert[idx];

      const pu = x * invS * PLANKS;
      const pIdx = pu | 0;
      const fu = pu - pIdx;
      const dJoint = fu < 0.5 ? fu : 1.0 - fu;

      // Crisp V-chamfer vertical oak plank grooves + subtle edge catchlight
      let tPlank = (dJoint - 0.018) * 31.25;
      const plankMask = tPlank <= 0.0 ? 0.0 : tPlank >= 1.0 ? 1.0 : tPlank * tPlank * (3.0 - 2.0 * tPlank);
      let tBev = (dJoint - 0.012) * 11.1111;
      const bevel = tBev <= 0.0 ? 0.0 : tBev >= 1.0 ? 1.0 : tBev * tBev * (3.0 - 2.0 * tBev);
      const chamferCatch = (bevel > 0.18 && bevel < 0.88) ? bevel * (1.0 - bevel) * 0.085 : 0.0;

      // Multi-harmonic carved aged oak cathedral rings + deep longitudinal split-checks & hand-adze ripple
      const ringP = fu * 5.2 + pIdx * 1.37 + (vt - 0.5) * 1.15 + lo * 0.65 + 4.0;
      const ring1 = SIN_LUT[(ringP * SIN_LEN) & SIN_MASK] * 0.5 + 0.5;
      const ring2 = SIN_LUT[((ringP * 2.0 + 0.4) * SIN_LEN) & SIN_MASK] * 0.5 + 0.5;
      const grain = vt * 0.56 + ring1 * 0.30 + ring2 * 0.14;
      const adzeCheck = (hi > 0.76 && vt < 0.40) ? (hi - 0.76) * 0.28 : 0.0;

      let h = 0.10 + (0.14 + bevel * (plankHeight[pIdx] - 0.14) + (grain - 0.5) * 0.115 + (hi - 0.5) * 0.048 + adzeWave - adzeCheck) * plankMask;
      const woodShade = (0.74 + grain * 0.38 + chamferCatch - adzeCheck * 0.72) * plankTone[pIdx];
      let ar = 0.026 + (0.185 * woodShade - 0.026) * plankMask;
      let ag = 0.018 + (0.112 * woodShade - 0.018) * plankMask;
      let ab = 0.011 + (0.060 * woodShade - 0.011) * plankMask;
      let ao = 0.16 + ((0.68 + bevel * 0.30 - adzeCheck * 0.85) - 0.16) * plankMask;
      let rough = 0.86 + ((0.50 + (1.0 - grain) * 0.24 + (md - 0.5) * 0.08 + adzeCheck * 0.35) - 0.86) * plankMask;
      let metal = 0.0;

      // Forged anvil-peened wrought-iron hinge strap with beveled rim & subtle iron-oxide crevice rust
      if (inStrapBand) {
        const strapHalfW = strapHalfWLut[x];
        if (dStrap < strapHalfW + 0.014 && strapHalfW > 0.002) {
          const edgeD = strapHalfW - dStrap;
          let ts = (edgeD + 0.005) * 100.0;
          const strapMask = ts <= 0.0 ? 0.0 : ts >= 1.0 ? 1.0 : ts * ts * (3.0 - 2.0 * ts);
          if (strapMask > 0.0) {
            let tsb = edgeD * 111.1111;
            const sb = tsb <= 0.0 ? 0.0 : tsb >= 1.0 ? 1.0 : tsb * tsb * (3.0 - 2.0 * tsb);
            const anvilPeen = (md < 0.45 ? (0.45 - md) * 0.14 : 0.0);
            const forgeDimple = (md - 0.5) * 0.055 + (hi - 0.5) * 0.030 - anvilPeen;
            const rimBead = (edgeD > 0.004 && edgeD < 0.011) ? 0.035 : 0.0;
            const ironH = 0.76 + sb * 0.12 + rimBead + forgeDimple;
            const rustEdge = (1.0 - sb) * 0.38 + (lo > 0.64 ? (lo - 0.64) * 0.46 : 0.0);
            const ironBase = 0.072 + hi * 0.032 + rimBead * 0.9 + (md - 0.5) * 0.022;
            h = h + (ironH - h) * strapMask;
            ar = ar + ((ironBase * 0.96 + rustEdge * 0.075) - ar) * strapMask;
            ag = ag + ((ironBase * 0.98 + rustEdge * 0.028) - ag) * strapMask;
            ab = ab + ((ironBase * 1.12) - ab) * strapMask;
            ao = ao + ((0.52 + sb * 0.40 - anvilPeen * 0.9) - ao) * strapMask;
            rough = rough + ((0.32 + md * 0.18 + rustEdge * 0.26 + anvilPeen * 0.8) - rough) * strapMask;
            metal = metal + ((0.90 - rustEdge * 0.30) - metal) * strapMask;
          } else {
            let tsh = (-edgeD) * 71.4286;
            const sh = 0.56 + 0.44 * (tsh <= 0.0 ? 0.0 : tsh >= 1.0 ? 1.0 : tsh * tsh * (3.0 - 2.0 * tsh));
            ao *= sh; ar *= sh; ag *= sh; ab *= sh;
          }
        }
      }

      // 4-faceted hand-forged iron clout rivet studs centered on each of the 6 planks
      if (inStudBand) {
        const sdx = (fu - 0.5) / PLANKS;
        const sdy = v - studYs[studRowIdx];
        const sr2 = sdx * sdx + sdy * sdy;
        const rad = 0.0145;
        if (sr2 < rad * rad) {
          const dome = Math.sqrt(1.0 - sr2 / (rad * rad));
          let adx = sdx < 0.0 ? -sdx : sdx;
          let ady = sdy < 0.0 ? -sdy : sdy;
          const pyramid = 1.0 - (adx + ady) / (rad * 1.35);
          const studShape = dome * 0.65 + (pyramid > 0.0 ? pyramid : 0.0) * 0.35;
          const studH = 0.84 + studShape * 0.16;
          const stBase = 0.074 + studShape * 0.062 + hi * 0.022;
          h = studH;
          ar = stBase * 0.95;
          ag = stBase * 0.98;
          ab = stBase * 1.12;
          ao = 0.52 + studShape * 0.48;
          rough = 0.28 + (1.0 - studShape) * 0.24;
          metal = 0.92;
        } else if (sr2 < (rad + 0.0065) * (rad + 0.0065)) {
          ao *= 0.56;
        }
      }

      heightBuf[idx] = h < 0.0 ? 0.0 : h > 1.0 ? 1.0 : h;
      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = metal * 255.0;
      ormOut[o + 3] = 0; // DRY!
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 8.2);
  }

  // ==========================================================================
  // LAYER 15: Fine Woven Linen / Glazed Porcelain / Translucent Candle Wax (1024x1024, DRY)
  // ==========================================================================
  function generateLayer15LinenPorcelainWax(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;

    const uWarpArr = new Float32Array(S);
    for (let x = 0; x < S; x++) {
      uWarpArr[x] = SIN_LUT[((x * invS * 256.0) * SIN_LEN) & SIN_MASK] * 0.5 + 0.5;
    }

    for (let y = 0; y < S; y++) {
      const vWeft = SIN_LUT[((y * invS * 256.0) * SIN_LEN) & SIN_MASK] * 0.5 + 0.5;
      const rowOff = y * S;
      for (let x = 0; x < S; x++) {
        const idx = rowOff + x;
        const lo = nLow[idx];
        const md = nMid[idx];
        const hi = nHigh[idx];

        // Delicate silky woven linen + soft hand-dipped wax/porcelain micro-undulation
        const weave = (uWarpArr[x] * 0.5 + vWeft * 0.5);
        let h = 0.56 + (weave - 0.5) * 0.045 + (lo - 0.5) * 0.08 + (md - 0.5) * 0.045 + (hi - 0.5) * 0.025;
        if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
        heightBuf[idx] = h;

        // Luminous warm ivory-cream in linear space (multiplies cleanly with vertex tints for candles, porcelain, pages, tablecloths)
        const luma = 0.72 + (weave - 0.5) * 0.026 + (lo - 0.5) * 0.028 + (hi - 0.5) * 0.018;
        const ar = luma * 1.02;
        const ag = luma * 0.99;
        const ab = luma * 0.935;

        const ao = 0.93 + weave * 0.04 + (lo - 0.5) * 0.04;
        const rough = 0.42 + (1.0 - weave) * 0.06 + (md - 0.5) * 0.08;

        const o = idx << 2;
        albedoOut[o] = ar * 255.0;
        albedoOut[o + 1] = ag * 255.0;
        albedoOut[o + 2] = ab * 255.0;
        albedoOut[o + 3] = 255;

        ormOut[o] = ao * 255.0;
        ormOut[o + 1] = rough * 255.0;
        ormOut[o + 2] = 0;
        ormOut[o + 3] = 0; // DRY interior!
      }
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 1.8);
  }

  // ==========================================================================
  // LAYER 16: Hand-Laid Wet Venetian Clay Brickwork & Lime Mortar (1024x1024)
  // Round 8: Sharp irregular hand-molded mattoni veneziani courses, recessed lime-mortar
  // joints, kiln-fired tonal variety, acqua alta dampness, salt bloom & rainwater streaks
  // ==========================================================================
  function generateLayer16LimestoneCliff(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    const ROWS = 16;
    const MAX_COLS = 9;
    const brickSplits = buildPeriodicRowSplits(ROWS, 7, 8, 1619);

    // Precompute hand-molded kiln-fired Venetian brick palette (terracotta, rose-clay, dark clinker, ochre)
    const STR = 6; // r, g, b, heightScale, roughBias, tilt
    const bProps = new Float32Array(ROWS * MAX_COLS * STR);
    for (let r = 0; r < ROWS; r++) {
      const cnt = brickSplits[r].count;
      for (let c = 0; c < cnt; c++) {
        const h1 = hash2i(c, r, 1601);
        const h2 = hash2i(c, r, 1627);
        const h3 = hash2i(c, r, 1657);
        const h4 = hash2i(c, r, 1693);
        let br, bg, bb;
        if (h1 < 0.42) {
          // Classic Venetian kiln terracotta
          br = 0.215 + h2 * 0.085; bg = 0.102 + h2 * 0.044; bb = 0.068 + h2 * 0.030;
        } else if (h1 < 0.72) {
          // Faded Venetian rose-ochre clay
          br = 0.250 + h2 * 0.080; bg = 0.140 + h2 * 0.052; bb = 0.098 + h2 * 0.038;
        } else if (h1 < 0.88) {
          // Warm weathered buff-sienna brick
          br = 0.205 + h2 * 0.065; bg = 0.145 + h2 * 0.048; bb = 0.105 + h2 * 0.036;
        } else {
          // Kiln-scorched dark Venetian clinker brick
          br = 0.118 + h2 * 0.052; bg = 0.074 + h2 * 0.034; bb = 0.058 + h2 * 0.026;
        }
        const pOff = (r * MAX_COLS + c) * STR;
        bProps[pOff] = br;
        bProps[pOff + 1] = bg;
        bProps[pOff + 2] = bb;
        bProps[pOff + 3] = 0.82 + h3 * 0.18;
        bProps[pOff + 4] = (h4 - 0.5) * 0.12;
        bProps[pOff + 5] = (h3 - 0.5) * 0.08;
      }
    }

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, v = 0.0, lowWallWave = 0.0, wyRow = 0, wxRow = 0, hiBRow = 0;
    let curRow = 0;
    let rPhase = brickSplits[0].phase;
    let rLut = brickSplits[0].lut;
    let rEdges = brickSplits[0].edges;
    let rInvW = brickSplits[0].invW;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v = y * invS;
        lowWallWave = SIN_LUT[((((v - 0.14) * SIN_LEN) | 0) + 512) & SIN_MASK] * 0.5 + 0.5;
        wyRow = ((y + 491) & mask) * S;
        wxRow = ((y + 173) & mask) * S;
        hiBRow = ((y + 359) & mask) * S;
      }
      const u = x * invS;

      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const hiB = nHigh[hiBRow + ((x + 547) & mask)];
      const vt = nVert[idx];
      const wx = nLow[wxRow + ((x + 613) & mask)] * 2.0 - 1.0;
      const wy = nLow[wyRow + ((x + 281) & mask)] * 2.0 - 1.0;

      // Subtle hand-laid course undulation (seamless across v=0/1)
      let vRow = v * ROWS + wy * 0.065;
      if (vRow < 0.0) vRow += ROWS; else if (vRow >= ROWS) vRow -= ROWS;
      const rowIdx = vRow | 0;
      const fv = vRow - rowIdx;

      if (rowIdx !== curRow) {
        curRow = rowIdx;
        const rInfo = brickSplits[rowIdx];
        rPhase = rInfo.phase;
        rLut = rInfo.lut;
        rEdges = rInfo.edges;
        rInvW = rInfo.invW;
      }

      let uW = u + rPhase + wx * 0.0055;
      uW -= (uW | 0);
      if (uW < 0.0) uW += 1.0;
      let colIdx = rLut[(uW * 1024.0) & 1023];
      if (uW < rEdges[colIdx]) colIdx--;
      else if (uW >= rEdges[colIdx + 1]) colIdx++;

      const uStart = rEdges[colIdx];
      const bW = rEdges[colIdx + 1] - uStart;
      const fu = (uW - uStart) * rInvW[colIdx];

      // Aspect-corrected distances to vertical head-joint and horizontal bed-joint
      const du = (fu < 0.5 ? fu : 1.0 - fu) * bW * ROWS;
      const dv = fv < 0.5 ? fv : 1.0 - fv;
      const edgeJit = (md - 0.5) * 0.042 + (hi - 0.5) * 0.028;
      const dU = du - 0.115;
      const dV = dv - 0.115;
      const dEdge = (dU < dV ? dU : dV) + edgeJit;

      let t = (dEdge + 0.024) * 16.6667;
      const brickMask = t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t);

      t = (dEdge + 0.008) * 6.25;
      const bevel = t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t);

      const pOff = (rowIdx * MAX_COLS + colIdx) * STR;
      // Hand-molded clay surface grain, sand-struck micro-pits & 3-octave weathered bevel/corner chipping
      const sandPit = (hi > 0.78 && hiB > 0.72) ? (hi - 0.78) * (hiB - 0.72) * 3.4 : 0.0;
      const clayGrain = (hi - 0.5) * 0.096 + (hiB - 0.5) * 0.052 + (md - 0.5) * 0.058 - sandPit;
      const chipCoarse = (dU < 0.08 && dV < 0.08 && md > 0.60) ? (md - 0.60) * 0.38 : 0.0;
      const chipMed = (dEdge < 0.068 && hi > 0.68) ? (0.068 - (dEdge > -0.02 ? dEdge : -0.02)) * 11.36 * (hi - 0.68) * 0.52 : 0.0;
      const chipFine = (dEdge < 0.036 && hiB > 0.66) ? (hiB - 0.66) * 0.24 : 0.0;
      const chipCorner = chipCoarse + chipMed + chipFine;
      const tilt = (fu - 0.5) * bProps[pOff + 5];

      const mortarH = 0.055 + hi * 0.050 + md * 0.042;
      let brickH = 0.24 + bevel * (0.71 * bProps[pOff + 3] + tilt) + clayGrain - chipCorner;
      if (brickH < 0.0) brickH = 0.0; else if (brickH > 1.0) brickH = 1.0;
      heightBuf[idx] = mortarH + (brickH - mortarH) * brickMask;

      // Vertical rainwater runoff streaks + Venetian acqua alta rising damp & salt-efflorescence halo
      t = (vt * 0.76 + lo * 0.24 - 0.42) * 2.50;
      const streak = t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t);

      t = (lowWallWave * 0.68 + lo * 0.22 + vt * 0.20 - 0.46) * 2.2727;
      const risingDamp = t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t);
      const saltBloom = risingDamp > 0.14 && risingDamp < 0.58
        ? (risingDamp - 0.14) * (0.58 - risingDamp) * 20.66 * (0.5 + md * 0.5)
        : 0.0;

      const kilnVar = (hi - 0.5) * 0.046 + (md - 0.5) * 0.036 + (lo - 0.5) * 0.032;
      let br = bProps[pOff] + kilnVar - chipCorner * 0.14;
      let bg = bProps[pOff + 1] + kilnVar * 0.72 - chipCorner * 0.10;
      let bb = bProps[pOff + 2] + kilnVar * 0.54 - chipCorner * 0.08;

      // Recessed weathered Venetian sand-lime mortar (calce)
      const mr = 0.145 + hi * 0.038 + (md - 0.5) * 0.028;
      const mg = 0.136 + hi * 0.036 + (md - 0.5) * 0.026;
      const mb = 0.118 + hi * 0.032 + (md - 0.5) * 0.022;

      let ar = mr + (br - mr) * brickMask;
      let ag = mg + (bg - mg) * brickMask;
      let ab = mb + (bb - mb) * brickMask;

      const wetStreakDark = (1.0 - streak * 0.38) * (1.0 - risingDamp * 0.40);
      ar *= wetStreakDark;
      ag *= wetStreakDark * (1.0 + streak * 0.02 + risingDamp * 0.04);
      ab *= wetStreakDark * (1.0 + streak * 0.05);

      if (saltBloom > 0.01) {
        const sb = saltBloom * 0.065;
        ar += sb * 0.96;
        ag += sb * 0.94;
        ab += sb * 0.86;
      }

      // Creeping dark emerald lagoon moss inside recessed mortar joints & damp lower courses
      t = (lo * 0.54 + md * 0.30 + risingDamp * 0.42 - 0.44) * 3.125;
      const mossField = t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t);
      let mossMask = ((1.0 - brickMask) * 0.88 + risingDamp * 0.42) * mossField;
      if (mossMask > 1.0) mossMask = 1.0;
      if (mossMask > 0.01) {
        const mm = mossMask * 0.78;
        ar += (0.028 + hi * 0.018 - ar) * mm;
        ag += (0.080 + hi * 0.030 - ag) * mm;
        ab += (0.026 + hi * 0.014 - ab) * mm;
      }

      const mAO = 0.036 + md * 0.030;
      const underCourse = fv > 0.78 ? 1.0 - (fv - 0.78) * 2.15 : 1.0;
      let ao = (mAO + ((0.68 + bevel * 0.32 - chipCorner * 0.52) * underCourse - mAO) * brickMask) * (1.0 - streak * 0.22) * (1.0 - risingDamp * 0.18);
      if (ao < 0.035) ao = 0.035; else if (ao > 1.0) ao = 1.0;

      let ws = (streak * 0.54 + risingDamp * 0.30) * brickMask * (1.0 - mossMask * 0.82);
      if (ws > 0.70) ws = 0.70;
      let bRough = 0.78 + bProps[pOff + 4] + (md - 0.5) * 0.08 - ws * 0.62 + chipCorner * 0.16 + saltBloom * 0.14;
      if (bRough < 0.18) bRough = 0.18; else if (bRough > 0.92) bRough = 0.92;
      const rBase = 0.90 + (bRough - 0.90) * brickMask;
      const rough = rBase + (0.92 - rBase) * (mossMask * 0.80);

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = 0;
      ormOut[o + 3] = ws * 255.0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 12.0);
  }

  // ==========================================================================
  // LAYER 17: Forest Mud & Damp Earth (1024x1024)
  // ==========================================================================
  function generateLayer17ForestMudEarth(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;

    for (let y = 0; y < S; y++) {
      const rowOff = y * S;
      const hiRowB = ((y + 313) & mask) * S;
      for (let x = 0; x < S; x++) {
        const u = x * invS;
        const idx = rowOff + x;

        const lo = nLow[idx];
        const md = nMid[idx];
        const hi = nHigh[idx];
        const hiB = nHigh[hiRowB + ((x + 577) & mask)];

        // Compacted damp forest path depressions (fast rational Gaussian replaces 2.1M Math.exp/pow calls)
        const dA = (u - 0.32 + (lo - 0.5) * 0.12) * 7.5;
        const dA2 = dA * dA;
        const rutA = dA2 > 14.0 ? 0.0 : 1.0 / (1.0 + dA2 + dA2 * dA2 * (0.5 + dA2 * 0.16667));
        const dB = (u - 0.68 + (md - 0.5) * 0.12) * 7.5;
        const dB2 = dB * dB;
        const rutB = dB2 > 14.0 ? 0.0 : 1.0 / (1.0 + dB2 + dB2 * dB2 * (0.5 + dB2 * 0.16667));
        const rut = rutA > rutB ? rutA : rutB;

        const clod = lo * 0.52 + md * 0.34 + hi * 0.14;
        const pebble = hi > 0.80 && hiB > 0.72 ? (hi - 0.80) * 1.45 : 0.0;
        let needleFleck = 0.0;
        if (hi > 0.75 && md < 0.42) {
          let tn = (hi - 0.75) * 6.6667;
          needleFleck = tn >= 1.0 ? 1.0 : tn * tn * (3.0 - 2.0 * tn);
        }

        let h = 0.48 + (clod - 0.5) * 0.38 + (hi - 0.5) * 0.10 - rut * 0.24 + pebble * 0.18;
        if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
        heightBuf[idx] = h;

        const puddleRaw = (1.0 - h) * 0.58 + rut * 0.36 + (1.0 - lo) * 0.24;
        let tp = (puddleRaw - 0.46) * 3.8462;
        const puddle = tp <= 0.0 ? 0.0 : tp >= 1.0 ? 1.0 : tp * tp * (3.0 - 2.0 * tp);

        // Rich dark humus & clay loam (linear 0.04..0.14)
        const earthTone = 0.72 + clod * 0.44 + (hi - 0.5) * 0.14;
        let ar = 0.095 * earthTone + pebble * 0.09 + needleFleck * 0.045;
        let ag = 0.068 * earthTone + pebble * 0.08 + needleFleck * 0.032;
        let ab = 0.044 * earthTone + pebble * 0.07 + needleFleck * 0.016;

        // Moss patches on higher undisturbed soil mounds
        let tm = (lo * 0.6 + md * 0.4 - 0.62) * 4.5455;
        const mossMask = (1.0 - rut) * (tm <= 0.0 ? 0.0 : tm >= 1.0 ? 1.0 : tm * tm * (3.0 - 2.0 * tm));
        if (mossMask > 0.01) {
          const mm = mossMask * 0.55;
          ar += (0.045 - ar) * mm;
          ag += (0.095 - ag) * mm;
          ab += (0.038 - ab) * mm;
        }

        const wetDark = 1.0 - puddle * 0.42;
        ar *= wetDark;
        ag *= wetDark;
        ab *= wetDark * (1.0 + puddle * 0.06);

        let ao = 0.54 + h * 0.42 - rut * 0.12;
        if (ao < 0.16) ao = 0.16; else if (ao > 1.0) ao = 1.0;
        const baseRough = 0.88 - clod * 0.10 - pebble * 0.12;
        const rough = baseRough + (0.10 - baseRough) * puddle * 0.88;

        const o = idx << 2;
        albedoOut[o] = ar * 255.0;
        albedoOut[o + 1] = ag * 255.0;
        albedoOut[o + 2] = ab * 255.0;
        albedoOut[o + 3] = 255;

        ormOut[o] = ao * 255.0;
        ormOut[o + 1] = rough * 255.0;
        ormOut[o + 2] = 0;
        ormOut[o + 3] = puddle * 255.0;
      }
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 7.6);
  }

  // ==========================================================================
  // LAYER 18: Cypress / Pine Bark & Foliage (1024x1024)
  // ==========================================================================
  function generateLayer18CypressBarkFoliage(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    for (let y = 0; y < S; y++) {
      const v = y * invS;
      const rowOff = y * S;
      const wxRow = ((y + 257) & mask) * S;
      for (let x = 0; x < S; x++) {
        const u = x * invS;
        const idx = rowOff + x;

        const lo = nLow[idx];
        const md = nMid[idx];
        const hi = nHigh[idx];
        const vt = nVert[idx];
        const wx = nLow[wxRow + ((x + 521) & mask)] * 2.0 - 1.0;

        // Deeply furrowed vertical cypress/pine bark ridges + scaly plate cross-checks (inlined smoothsteps)
        const ridgePhase = u * 11.0 + wx * 0.65 + (vt - 0.5) * 0.55 + 4.0;
        const ridgeSin = SIN_LUT[(ridgePhase * SIN_LEN) & SIN_MASK] * 0.5 + 0.5;
        let t = (ridgeSin * 0.68 + vt * 0.32 - 0.18) * 1.8519;
        const ridgePlate = t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t);

        let crossCheck = SIN_LUT[((v * 14.0 + lo * 1.4 + u * 2.0) * SIN_LEN) & SIN_MASK];
        if (crossCheck < 0.0) crossCheck = -crossCheck;
        t = (crossCheck - 0.04) * 8.3333;
        const plateCrack = 1.0 - (t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t));

        let h = 0.18 + ridgePlate * 0.66 + (vt - 0.5) * 0.14 + (hi - 0.5) * 0.08 - plateCrack * 0.18;
        if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
        heightBuf[idx] = h;

        const plateShade = 0.55 + ridgePlate * 0.55 - plateCrack * 0.25;
        let ar = (0.145 + vt * 0.045 + (hi - 0.5) * 0.025) * plateShade;
        let ag = (0.112 + vt * 0.036 + (hi - 0.5) * 0.020) * plateShade;
        let ab = (0.088 + vt * 0.028 + (hi - 0.5) * 0.016) * plateShade;

        t = (lo * 0.55 + md * 0.45 - 0.62) * 4.1667;
        const lichen = (t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t)) * ridgePlate;
        if (lichen > 0.01) {
          const lm = lichen * 0.48;
          ar += (0.115 - ar) * lm;
          ag += (0.145 - ag) * lm;
          ab += (0.095 - ab) * lm;
        }

        let ao = 0.24 + ridgePlate * 0.68 - plateCrack * 0.24;
        if (ao < 0.16) ao = 0.16; else if (ao > 1.0) ao = 1.0;
        let rough = 0.86 + (1.0 - ridgePlate) * 0.08 + (md - 0.5) * 0.06;
        if (rough < 0.76) rough = 0.76; else if (rough > 0.96) rough = 0.96;

        const o = idx << 2;
        albedoOut[o] = ar * 255.0;
        albedoOut[o + 1] = ag * 255.0;
        albedoOut[o + 2] = ab * 255.0;
        albedoOut[o + 3] = 255;

        ormOut[o] = ao * 255.0;
        ormOut[o + 1] = rough * 255.0;
        ormOut[o + 2] = 0;
        ormOut[o + 3] = 0;
      }
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 8.4);
  }

  // ==========================================================================
  // LAYER 19: Multi-Layered Venetian Intonaco Lime Plaster & Spalled Brick (1024x1024)
  // Round 8: 3-tier stratigraphy (marmorino plaster -> sandy arriccio rim -> weathered
  // Venetian clay brickwork & recessed lime mortar), hairline damp crazing & acqua alta patina
  // ==========================================================================
  function generateLayer19VenetianStucco(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    // Precompute per-brick kiln color & depth LUT (16 rows x 8 cols) for exposed spalled brickwork
    const BROWS = 16;
    const BCOLS = 8;
    const bTone = new Float32Array(BROWS * BCOLS * 4);
    for (let r = 0; r < BROWS; r++) {
      for (let c = 0; c < BCOLS; c++) {
        const h1 = hash2i(c, r, 1907);
        const h2 = hash2i(c, r, 1949);
        const p = (r * BCOLS + c) * 4;
        if (h1 < 0.45) {
          bTone[p] = 0.24 + h2 * 0.08; bTone[p + 1] = 0.105 + h2 * 0.04; bTone[p + 2] = 0.068 + h2 * 0.026;
        } else if (h1 < 0.78) {
          bTone[p] = 0.28 + h2 * 0.08; bTone[p + 1] = 0.145 + h2 * 0.05; bTone[p + 2] = 0.098 + h2 * 0.032;
        } else {
          bTone[p] = 0.14 + h2 * 0.05; bTone[p + 1] = 0.080 + h2 * 0.03; bTone[p + 2] = 0.062 + h2 * 0.022;
        }
        bTone[p + 3] = 0.80 + h1 * 0.20;
      }
    }

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, v = 0.0, lowWallWave = 0.0, bRow = 0, bDv = 0.0, rowPhase = 0.0, wxRow = 0, wyRow = 0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v = y * invS;
        lowWallWave = SIN_LUT[((((v - 0.14) * SIN_LEN) | 0) + 512) & SIN_MASK] * 0.5 + 0.5;
        const vB = v * BROWS;
        bRow = (vB | 0) & 15;
        const bFv = vB - (vB | 0);
        bDv = bFv < 0.5 ? bFv : 1.0 - bFv;
        rowPhase = (bRow & 1) * 0.5;
        wxRow = ((y + 389) & mask) * S;
        wyRow = ((y + 641) & mask) * S;
      }
      const u = x * invS;

      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const vt = nVert[idx];
      const wx = nLow[wxRow + ((x + 547) & mask)] * 2.0 - 1.0;
      const wy = nLow[wyRow + ((x + 229) & mask)] * 2.0 - 1.0;

      // Intersecting curved Venetian marmorino plasterer's trowel arcs
      const trowelA = SIN_LUT[((u * 6.0 + v * 4.0 + lo * 1.9) * SIN_LEN) & SIN_MASK];
      const trowelB = SIN_LUT[((u * 4.0 - v * 7.0 + md * 1.2 + 8.0) * SIN_LEN) & SIN_MASK];
      const trowel = (trowelA * 0.65 + trowelB * 0.35) * 0.036;

      // Jagged multi-layered plaster spalling field (concentrated organically in damp lower & weathered zones, ~14% area)
      const spallField = lo * 0.54 + md * 0.28 + hi * 0.08 + lowWallWave * 0.18;
      // Outer fractured intonaco coat (1 = intact fresco plaster, 0 = stripped)
      let t = (spallField - 0.625) * 20.0;
      const spallMask = 1.0 - (t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t));
      // Intermediate rough sandy lime arriccio under-coat step halo!
      t = (spallField - 0.675) * 22.2222;
      const arriccioMask = 1.0 - (t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t));
      const inArriccioRim = arriccioMask - spallMask;

      // Underlying hand-laid Venetian clay brick courses inside spalled patches
      let bFu = u * BCOLS + rowPhase + wx * 0.025;
      if (bFu < 0.0) bFu += BCOLS; else if (bFu >= BCOLS) bFu -= BCOLS;
      const bCol = (bFu | 0) & 7;
      const fU = bFu - (bFu | 0);
      const bDu = (fU < 0.5 ? fU : 1.0 - fU) * 2.0; // aspect match 16x8
      const bJoint = (bDv < bDu ? bDv : bDu) + (md - 0.5) * 0.032 + (hi - 0.5) * 0.018;
      t = (bJoint - 0.085) * 14.2857;
      const brickFace = t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t);
      t = (bJoint - 0.060) * 6.6667;
      const brickBevel = t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t);

      // Dual-axis domain-warped hairline plaster age crazing & damp settlement cracks (mip-continuous width)
      let cA = SIN_LUT[((u * 7.0 - v * 5.0 + wx * 0.90 + md * 0.72 + 16.0) * SIN_LEN) & SIN_MASK];
      if (cA < 0.0) cA = -cA;
      let cB = SIN_LUT[((u * 5.0 + v * 8.0 + wy * 0.90 + md * 0.62 + 16.0) * SIN_LEN) & SIN_MASK];
      if (cB < 0.0) cB = -cB;
      const cMin = cA < cB ? cA : cB;
      t = (cMin - 0.011) * 32.0;
      const crack = (1.0 - (t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t))) * (0.45 + 0.55 * md);

      const bP = (bRow * BCOLS + bCol) * 4;
      const brickH = 0.09 + brickFace * (0.28 * bTone[bP + 3] * (0.45 + 0.55 * brickBevel)) + (hi - 0.5) * 0.048;
      const arriccioH = 0.54 + (hi - 0.5) * 0.075 + (md - 0.5) * 0.055;
      const stuccoH = 0.80 + trowel + (md - 0.5) * 0.055 + (hi - 0.5) * 0.036 - crack * 0.22;
      let h = brickH + (arriccioH - brickH) * arriccioMask;
      h = h + (stuccoH - h) * spallMask;
      if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
      heightBuf[idx] = h;

      // Vertical rainwater soot streaks + seamless lower-wall acqua alta rising damp & mineral salt halo
      t = (vt * 0.76 + lo * 0.24 - 0.42) * 2.50;
      const rainStreak = t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t);

      t = (lowWallWave * 0.68 + lo * 0.24 + vt * 0.20 - 0.46) * 2.2727;
      const risingDamp = t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t);
      const saltLine = risingDamp > 0.14 && risingDamp < 0.54
        ? (risingDamp - 0.14) * (0.54 - risingDamp) * 25.0 * (0.5 + md * 0.5)
        : 0.0;

      // Warm mineral lime-wash patina (near-neutral warm ochre-ivory 0.42..0.56 so Venetian palazzo tints read rich!)
      const mineralShift = (lo - 0.5) * 0.095 + (md - 0.5) * 0.052 + (hi - 0.5) * 0.028 + trowel * 0.32;
      const warmPatina = (wx * 0.5 + 0.5) * 0.042;
      const sBase = 0.465 + mineralShift;
      let sr = sBase * (1.03 + warmPatina) - crack * 0.18;
      let sg = sBase * (0.97 + warmPatina * 0.45) - crack * 0.17;
      let sb = sBase * (0.87 - warmPatina * 0.55) - crack * 0.15;

      // Rough pale sandy arriccio under-coat rim
      const arrR = 0.34 + (hi - 0.5) * 0.06;
      const arrG = 0.30 + (hi - 0.5) * 0.05;
      const arrB = 0.24 + (hi - 0.5) * 0.04;

      // Exposed weathered Venetian clay brick + recessed dusty lime-mortar joints
      const mR = 0.115 + hi * 0.032, mG = 0.108 + hi * 0.030, mB = 0.092 + hi * 0.024;
      const br = mR + ((bTone[bP] + (hi - 0.5) * 0.042) - mR) * brickFace;
      const bg = mG + ((bTone[bP + 1] + (hi - 0.5) * 0.028) - mG) * brickFace;
      const bb = mB + ((bTone[bP + 2] + (hi - 0.5) * 0.020) - mB) * brickFace;

      let ar = br + (arrR - br) * arriccioMask;
      let ag = bg + (arrG - bg) * arriccioMask;
      let ab = bb + (arrB - bb) * arriccioMask;
      ar = ar + (sr - ar) * spallMask;
      ag = ag + (sg - ag) * spallMask;
      ab = ab + (sb - ab) * spallMask;

      const dampDark = (1.0 - rainStreak * 0.40) * (1.0 - risingDamp * 0.36);
      ar *= dampDark;
      ag *= dampDark * (1.0 + risingDamp * 0.05);
      ab *= dampDark * (1.0 + rainStreak * 0.04);

      if (saltLine > 0.01) {
        const sl = saltLine * 0.052 * spallMask;
        ar += sl; ag += sl * 0.98; ab += sl * 0.90;
      }

      // Creeping dark olive-emerald mildew/moss in rising damp plaster, cracks & spall borders
      const spallBorder = (spallMask > 0.04 && spallMask < 0.96) || inArriccioRim > 0.12 ? 1.0 : 0.0;
      t = (lo * 0.52 + md * 0.30 + risingDamp * 0.44 - 0.46) * 2.857;
      const mossField = t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t);
      let mossMask = (risingDamp * 0.68 + crack * 0.48 + spallBorder * 0.55) * mossField;
      if (mossMask > 1.0) mossMask = 1.0;
      if (mossMask > 0.01) {
        const mm = mossMask * 0.68;
        ar += (0.036 + md * 0.018 - ar) * mm;
        ag += (0.084 + md * 0.028 - ag) * mm;
        ab += (0.032 + md * 0.014 - ab) * mm;
      }

      // Deep overhanging cast-shadow AO along fractured plaster lip & brick mortar crevices
      const lipShadow = (1.0 - spallMask) * arriccioMask * 0.34 + (spallMask > 0.02 && spallMask < 0.92 ? 0.28 : 0.0);
      const brickAO = 0.08 + brickFace * (0.48 + brickBevel * 0.22);
      const arriccioAO = 0.62 - lipShadow * 0.55;
      const stuccoAO = 0.90 - crack * 0.56 - lipShadow * 0.40;
      let ao = brickAO + (arriccioAO - brickAO) * arriccioMask;
      ao = (ao + (stuccoAO - ao) * spallMask) * (1.0 - rainStreak * 0.22) * (1.0 - risingDamp * 0.16);
      if (ao < 0.07) ao = 0.07; else if (ao > 1.0) ao = 1.0;

      let sRough = 0.56 + (md - 0.5) * 0.14 - rainStreak * 0.24 - risingDamp * 0.12 + mossMask * 0.26 + saltLine * 0.14;
      if (sRough < 0.28) sRough = 0.28; else if (sRough > 0.90) sRough = 0.90;
      const bRough = 0.88 - brickFace * 0.16 - rainStreak * 0.14;
      let rough = bRough + (0.86 - bRough) * arriccioMask;
      rough = rough + (sRough - rough) * spallMask;
      const dampPuddle = (rainStreak * 0.32 + risingDamp * 0.18) * spallMask * (1.0 - mossMask * 0.82);

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = 0;
      ormOut[o + 3] = dampPuddle * 255.0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 8.8);
  }

  // ==========================================================================
  // LAYER 20: Aged Verdigris Copper & Dome Patina (1024x1024)
  // ==========================================================================
  function generateLayer20VerdigrisCopper(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    const BAYS = 8;
    const SEAMS_Y = 4;

    for (let y = 0; y < S; y++) {
      const v = y * invS;
      const lowPanelWave = SIN_LUT[((((v - 0.14) * SIN_LEN) | 0) + 512) & SIN_MASK] * 0.5 + 0.5;
      const sv = v * SEAMS_Y;
      const fv = sv - (sv | 0);
      const dv = fv < 0.5 ? fv : 1.0 - fv;
      let th = (dv - 0.018) * 33.3333;
      const horizSeam = 1.0 - (th <= 0.0 ? 0.0 : th >= 1.0 ? 1.0 : th * th * (3.0 - 2.0 * th));
      const rowOff = y * S;

      for (let x = 0; x < S; x++) {
        const u = x * invS;
        const idx = rowOff + x;

        const lo = nLow[idx];
        const md = nMid[idx];
        const hi = nHigh[idx];
        const vt = nVert[idx];

        const bu = u * BAYS;
        const fu = bu - (bu | 0);
        const du = fu < 0.5 ? fu : 1.0 - fu;
        // Standing-seam folded copper roof batten rib (inlined smoothstep)
        let tb = (du - 0.028) * 22.7273;
        const battenRib = 1.0 - (tb <= 0.0 ? 0.0 : tb >= 1.0 ? 1.0 : tb * tb * (3.0 - 2.0 * tb));

        const buckle = SIN_LUT[((u * 8.0 + lo * 0.7) * SIN_LEN) & SIN_MASK] * 0.038;
        let h = 0.44 + buckle + battenRib * 0.46 + horizSeam * 0.16 + (hi - 0.5) * 0.038;
        if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
        heightBuf[idx] = h;

        // Round 7: Stronger vertical rainwater bronze-soot runoff streaks + deep oxidized verdigris patina
        let tw = (vt * 0.76 + lo * 0.24 - 0.36) * 2.50;
        const washStreak = tw <= 0.0 ? 0.0 : tw >= 1.0 ? 1.0 : tw * tw * (3.0 - 2.0 * tw);
        let td = (lowPanelWave * 0.65 + lo * 0.25 + vt * 0.18 - 0.48) * 2.222;
        const lowerGrime = td <= 0.0 ? 0.0 : td >= 1.0 ? 1.0 : td * td * (3.0 - 2.0 * td);

        let verdigrisMask = 0.80 - battenRib * 0.64 - washStreak * 0.42 + (md - 0.5) * 0.28 + horizSeam * 0.18;
        if (verdigrisMask < 0.0) verdigrisMask = 0.0; else if (verdigrisMask > 1.0) verdigrisMask = 1.0;

        // Dark sulfided aged bronze base
        const brR = 0.125 + (hi - 0.5) * 0.022 + battenRib * 0.055;
        const brG = 0.082 + (hi - 0.5) * 0.016 + battenRib * 0.036;
        const brB = 0.054 + (hi - 0.5) * 0.012 + battenRib * 0.022;

        // Sea-foam / malachite Venetian verdigris patina
        const vgR = 0.105 + (lo - 0.5) * 0.038 + (hi - 0.5) * 0.018;
        const vgG = 0.305 + (lo - 0.5) * 0.068 + (md - 0.5) * 0.042;
        const vgB = 0.260 + (lo - 0.5) * 0.058 + (md - 0.5) * 0.036;

        const grimeDark = (1.0 - washStreak * 0.32) * (1.0 - lowerGrime * 0.28);
        const ar = (brR + (vgR - brR) * verdigrisMask) * grimeDark;
        const ag = (brG + (vgG - brG) * verdigrisMask) * grimeDark * (1.0 + lowerGrime * 0.04);
        const ab = (brB + (vgB - brB) * verdigrisMask) * grimeDark * (1.0 + washStreak * 0.05);

        const seamGroove = du < 0.11 ? (0.11 - du) * 5.8 : 0.0;
        let ao = (0.92 - horizSeam * 0.50 - seamGroove + battenRib * 0.14) * (1.0 - washStreak * 0.22) * (1.0 - lowerGrime * 0.16);
        if (ao < 0.08) ao = 0.08; else if (ao > 1.0) ao = 1.0;

        let rough = 0.16 + verdigrisMask * 0.58 - washStreak * 0.12 - battenRib * 0.04 + (md - 0.5) * 0.08;
        if (rough < 0.13) rough = 0.13; else if (rough > 0.86) rough = 0.86;
        const metal = 0.94 - verdigrisMask * 0.86;
        const wetStreak = (washStreak * 0.40 + battenRib * 0.12) * (1.0 - verdigrisMask * 0.55);

        const o = idx << 2;
        albedoOut[o] = ar * 255.0;
        albedoOut[o + 1] = ag * 255.0;
        albedoOut[o + 2] = ab * 255.0;
        albedoOut[o + 3] = 255;

        ormOut[o] = ao * 255.0;
        ormOut[o + 1] = rough * 255.0;
        ormOut[o + 2] = metal * 255.0;
        ormOut[o + 3] = wetStreak * 255.0;
      }
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 8.2);
  }

  // ==========================================================================
  // LAYER 21: High-res Skin & Facial Detail (1024x1024, DRY)
  // Near-neutral warm porcelain/skin base (multiplies cleanly with vTint.rgb)
  // ==========================================================================
  function generateLayer21SkinFacialDetail(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;

    for (let y = 0; y < S; y++) {
      const v = y * invS;
      const rowOff = y * S;
      const hiRowB = ((y + 373) & mask) * S;
      const midRowB = ((y + 521) & mask) * S;
      for (let x = 0; x < S; x++) {
        const u = x * invS;
        const idx = rowOff + x;

        const lo = nLow[idx];
        const md = nMid[idx];
        const hi = nHigh[idx];
        const hiB = nHigh[hiRowB + ((x + 499) & mask)];
        const mdB = nMid[midRowB + ((x + 281) & mask)];

        const poreCell = hi * 0.58 + hiB * 0.42;
        const porePit = poreCell > 0.74 ? (poreCell - 0.74) * 1.35 : 0.0;
        const dermalLines = (SIN_LUT[((u * 160.0 + v * 96.0 + md * 1.4) * SIN_LEN) & SIN_MASK]
                           * SIN_LUT[((u * 128.0 - v * 144.0 + mdB * 1.2 + 4.0) * SIN_LEN) & SIN_MASK]) * 0.012;

        let h = 0.504 + (md - 0.5) * 0.016 + (hi - 0.5) * 0.014 + dermalLines - porePit * 0.045;
        if (h < 0.475) h = 0.475; else if (h > 0.525) h = 0.525;
        heightBuf[idx] = h;

        let tc = (lo * 0.62 + mdB * 0.38 - 0.36) * 2.7778;
        const capillary = tc <= 0.0 ? 0.0 : tc >= 1.0 ? 1.0 : tc * tc * (3.0 - 2.0 * tc);
        const freckle = hi > 0.87 && md > 0.64 ? (hi - 0.87) * 0.42 : 0.0;
        const base = 0.835 + (lo - 0.5) * 0.032 + (md - 0.5) * 0.018 - porePit * 0.045 - freckle * 0.08;
        const ar = base * (1.015 + capillary * 0.028);
        const ag = base * (0.992 - capillary * 0.014);
        const ab = base * (0.976 - capillary * 0.022);

        let ao = 0.985 - porePit * 0.16 + (lo - 0.5) * 0.02;
        if (ao < 0.74) ao = 0.74; else if (ao > 1.0) ao = 1.0;
        let rough = 0.64 - capillary * 0.08 + (md - 0.5) * 0.08 + porePit * 0.14;
        if (rough < 0.50) rough = 0.50; else if (rough > 0.78) rough = 0.78;

        const o = idx << 2;
        albedoOut[o] = ar * 255.0;
        albedoOut[o + 1] = ag * 255.0;
        albedoOut[o + 2] = ab * 255.0;
        albedoOut[o + 3] = 255;

        ormOut[o] = ao * 255.0;
        ormOut[o + 1] = rough * 255.0;
        ormOut[o + 2] = 0;
        ormOut[o + 3] = 0;
      }
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 1.35);
  }

  // ==========================================================================
  // LAYER 22: Hair Strands & Iridescent Raven Plumage (1024x1024, DRY)
  // Near-neutral silver-slate base with midnight-blue/violet barbule variation
  // ==========================================================================
  function generateLayer22HairRavenPlumage(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    for (let y = 0; y < S; y++) {
      const v = y * invS;
      const rowOff = y * S;
      for (let x = 0; x < S; x++) {
        const u = x * invS;
        const idx = rowOff + x;

        const lo = nLow[idx];
        const md = nMid[idx];
        const hi = nHigh[idx];
        const vt = nVert[idx];

        const u6 = u * 6.0;
        const fu = u6 - (u6 | 0);
        let qd = fu - 0.5;
        if (qd < 0.0) qd = -qd;
        const quillDist = qd * 2.0;
        let tr = (quillDist - 0.02) * 16.6667;
        const rachis = 1.0 - (tr <= 0.0 ? 0.0 : tr >= 1.0 ? 1.0 : tr * tr * (3.0 - 2.0 * tr));
        const barbPhase = v * 88.0 + quillDist * 18.0 + md * 1.4;
        const barb = SIN_LUT[(barbPhase * SIN_LEN) & SIN_MASK] * 0.5 + 0.5;
        const strand = vt * 0.62 + barb * 0.28 + hi * 0.10;

        let h = 0.34 + strand * 0.44 + rachis * 0.18 + (lo - 0.5) * 0.08;
        if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
        heightBuf[idx] = h;

        const irid = SIN_LUT[((v * 3.0 + u * 2.0 + lo * 0.8) * SIN_LEN) & SIN_MASK] * 0.5 + 0.5;
        const luma = 0.58 + strand * 0.24 + rachis * 0.08;
        const ar = luma * (0.94 + irid * 0.04);
        const ag = luma * (0.96 - irid * 0.02);
        const ab = luma * (1.06 + irid * 0.06);

        let ao = 0.52 + strand * 0.42 + rachis * 0.06;
        if (ao < 0.32) ao = 0.32; else if (ao > 1.0) ao = 1.0;
        let rough = 0.38 - strand * 0.14 + (md - 0.5) * 0.08;
        if (rough < 0.22) rough = 0.22; else if (rough > 0.50) rough = 0.50;
        const metal = 0.12 + strand * 0.10;

        const o = idx << 2;
        albedoOut[o] = ar * 255.0;
        albedoOut[o + 1] = ag * 255.0;
        albedoOut[o + 2] = ab * 255.0;
        albedoOut[o + 3] = 255;

        ormOut[o] = ao * 255.0;
        ormOut[o + 1] = rough * 255.0;
        ormOut[o + 2] = metal * 255.0;
        ormOut[o + 3] = 0;
      }
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 4.6);
  }

  // ==========================================================================
  // LAYER 23: Stitched Kidskin Glove, Leather Greatcoat & Cracked Ivory Mask (1024x1024, DRY)
  // Round 9: Cellular full-grain kidskin leather pores, supple knuckle/coat creases,
  // double-needle waxed saddle-stitched seam ribs & craquelure fissures (1P hands & Killer!)
  // ==========================================================================
  function generateLayer23PlagueMaskLeather(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, v = 0.0, stitchV = 0.0, holeV = 0.0, dHSeam = 1.0;
    let wxRow = 0, wyRow = 0, hiBRow = 0, hiCRow = 0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v = y * invS;
        const sw = SIN_LUT[((v * 52.0) * SIN_LEN) & SIN_MASK] * 0.5 + 0.5;
        let ts = (sw - 0.34) * 2.6316;
        stitchV = ts <= 0.0 ? 0.0 : ts >= 1.0 ? 1.0 : ts * ts * (3.0 - 2.0 * ts);
        // Pinched awl puncture hole right between saddle-stitch threads
        holeV = sw < 0.14 ? (1.0 - sw * 7.1429) : 0.0;
        dHSeam = v - 0.50; if (dHSeam < 0.0) dHSeam = -dHSeam;
        wxRow = ((y + 389) & mask) * S;
        wyRow = ((y + 641) & mask) * S;
        hiBRow = ((y + 193) & mask) * S;
        hiCRow = ((y + 733) & mask) * S;
      }
      const u = x * invS;

      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const hiB = nHigh[hiBRow + ((x + 419) & mask)];
      const hiC = nHigh[hiCRow + ((x + 827) & mask)];
      const wx = nLow[wxRow + ((x + 547) & mask)] * 2.0 - 1.0;
      const wy = nLow[wyRow + ((x + 229) & mask)] * 2.0 - 1.0;

      // Tactile full-grain kidskin leather cellular pebble domes + micro-pore valleys
      const cellMax = hi > hiB ? (hi > hiC ? hi : hiC) : (hiB > hiC ? hiB : hiC);
      const cellMin = hi < hiB ? (hi < hiC ? hi : hiC) : (hiB < hiC ? hiB : hiC);
      const pebbleDome = (cellMax - cellMin * 0.42) * 0.72 + md * 0.28;
      const poreValley = cellMin < 0.28 ? (0.28 - cellMin) * 2.6 : 0.0;

      // Supple organic flexing leather creases / porcelain craquelure hairlines (mip-continuous & seamless!)
      let cA = SIN_LUT[((u * 7.0 + v * 5.0 + wx * 0.72 + md * 0.45 + 16.0) * SIN_LEN) & SIN_MASK];
      if (cA < 0.0) cA = -cA;
      let cB = SIN_LUT[((u * 5.0 - v * 8.0 + wy * 0.72 + md * 0.40 + 16.0) * SIN_LEN) & SIN_MASK];
      if (cB < 0.0) cB = -cB;
      const cMin = cA < cB ? cA : cB;
      let t = (cMin - 0.012) * 32.0;
      const crack = (1.0 - (t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t))) * (0.50 + 0.50 * md);

      // Tailored double-needle vertical glove/greatcoat saddle-stitched seam channels (symmetric -> seamless!)
      let ds1 = u - 0.045; if (ds1 < 0.0) ds1 = -ds1;
      let ds2 = u - 0.955; if (ds2 < 0.0) ds2 = -ds2;
      let ds3 = u - 0.068; if (ds3 < 0.0) ds3 = -ds3;
      let ds4 = u - 0.932; if (ds4 < 0.0) ds4 = -ds4;
      const dMainSeam = ds1 < ds2 ? ds1 : ds2;
      const dTopStitch = ds3 < ds4 ? ds3 : ds4;

      // Welted seam channel groove + subtle puffed leather shoulder on each side of seam
      t = (dMainSeam - 0.0025) * 90.0;
      const seamGroove = 1.0 - (t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t));
      const pucker = (dMainSeam > 0.004 && dMainSeam < 0.024) ? Math.sin((dMainSeam - 0.004) * 157.08) * 0.055 : 0.0;
      const stitchDot = (dTopStitch < 0.0055 ? stitchV * (1.0 - dTopStitch * 181.8) : 0.0);
      const awlHole = (dTopStitch < 0.0042 ? holeV * (1.0 - dTopStitch * 238.0) : 0.0);

      // Subtle horizontal panel welt seam at v = 0.50 with horizontal saddle-stitching
      let hGroove = 0.0, hStitch = 0.0;
      if (dHSeam < 0.020) {
        let thg = (dHSeam - 0.002) * 100.0;
        hGroove = 1.0 - (thg <= 0.0 ? 0.0 : thg >= 1.0 ? 1.0 : thg * thg * (3.0 - 2.0 * thg));
        let dHSt = dHSeam - 0.011; if (dHSt < 0.0) dHSt = -dHSt;
        if (dHSt < 0.0045) {
          const swH = SIN_LUT[((u * 52.0) * SIN_LEN) & SIN_MASK] * 0.5 + 0.5;
          let tsh = (swH - 0.34) * 2.6316;
          hStitch = (tsh <= 0.0 ? 0.0 : tsh >= 1.0 ? 1.0 : tsh * tsh * (3.0 - 2.0 * tsh)) * (1.0 - dHSt * 222.2);
        }
      }

      const totGroove = seamGroove > hGroove ? seamGroove : hGroove;
      const totStitch = stitchDot > hStitch ? stitchDot : hStitch;

      let h = 0.56 + (pebbleDome - 0.5) * 0.17 + (lo - 0.5) * 0.07 + pucker - poreValley * 0.08 - crack * 0.22 - totGroove * 0.16 - awlHole * 0.14 + totStitch * 0.18;
      if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
      heightBuf[idx] = h;

      // Near-neutral warm parchment-ivory leather base (~0.76) -> multiplies cleanly with dark kidskin glove,
      // Killer's oiled leather greatcoat AND cracked ivory Plague-Raven mask!
      const patina = 0.75 + (lo - 0.5) * 0.07 + (pebbleDome - 0.5) * 0.08 - poreValley * 0.06;
      const ar = patina * 1.03 - crack * 0.36 - totGroove * 0.22 - awlHole * 0.26 + totStitch * 0.13;
      const ag = patina * 0.99 - crack * 0.36 - totGroove * 0.22 - awlHole * 0.26 + totStitch * 0.12;
      const ab = patina * 0.92 - crack * 0.34 - totGroove * 0.20 - awlHole * 0.24 + totStitch * 0.09;

      let ao = 0.94 - poreValley * 0.20 - crack * 0.48 - totGroove * 0.42 - awlHole * 0.50 + (pebbleDome - 0.5) * 0.10;
      if (ao < 0.16) ao = 0.16; else if (ao > 1.0) ao = 1.0;
      // Supple rubbed leather pebble crowns catch satin specular (0.24..0.34) vs matte pores, creases & waxed thread (0.68)!
      let rough = 0.30 + (1.0 - pebbleDome) * 0.18 + poreValley * 0.18 + crack * 0.24 + totStitch * 0.28 + (md - 0.5) * 0.06;
      if (rough < 0.24) rough = 0.24; else if (rough > 0.74) rough = 0.74;

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = 0;
      ormOut[o + 3] = 0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 5.8);
  }

  // ==========================================================================
  // LAYER 24: Weathered Oiled Leather (1024x1024, DRY)
  // Supple full-grain oiled leather pebbles, flexing creases & saddle-stitch welt
  // ==========================================================================
  function generateLayer24OiledLeather(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, v = 0.0, hiBRow = 0, wxRow = 0, wyRow = 0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v = y * invS;
        hiBRow = ((y + 271) & mask) * S;
        wxRow = ((y + 419) & mask) * S;
        wyRow = ((y + 709) & mask) * S;
      }
      const u = x * invS;

      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const hiB = nHigh[hiBRow + ((x + 389) & mask)];
      const wx = nLow[wxRow + ((x + 523) & mask)] * 2.0 - 1.0;
      const wy = nLow[wyRow + ((x + 193) & mask)] * 2.0 - 1.0;

      const dome = (hi > hiB ? hi : hiB) * 0.68 + md * 0.32;
      const pore = (hi < hiB ? hi : hiB) < 0.30 ? (0.30 - (hi < hiB ? hi : hiB)) * 2.1 : 0.0;

      let cA = SIN_LUT[((u * 6.0 + v * 4.0 + wx * 0.65 + md * 0.42 + 12.0) * SIN_LEN) & SIN_MASK];
      if (cA < 0.0) cA = -cA;
      let cB = SIN_LUT[((u * 4.0 - v * 7.0 + wy * 0.65 + md * 0.38 + 12.0) * SIN_LEN) & SIN_MASK];
      if (cB < 0.0) cB = -cB;
      const cMin = cA < cB ? cA : cB;
      let tc = (cMin - 0.014) * 28.0;
      const crease = (1.0 - (tc <= 0.0 ? 0.0 : tc >= 1.0 ? 1.0 : tc * tc * (3.0 - 2.0 * tc))) * (0.45 + 0.55 * md);

      const edgeWear = lo > 0.62 ? (lo - 0.62) * 1.4 : 0.0;
      let h = 0.54 + (dome - 0.5) * 0.16 + (lo - 0.5) * 0.08 - pore * 0.10 - crease * 0.20;
      if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
      heightBuf[idx] = h;

      // Rich warm oiled leather base (~0.24..0.38 linear, rubs warmer & brighter on raised folds)
      const base = 0.28 + (lo - 0.5) * 0.08 + (dome - 0.5) * 0.06 + edgeWear * 0.07 - crease * 0.12 - pore * 0.05;
      const ar = base * 1.12;
      const ag = base * 0.84;
      const ab = base * 0.62;

      let ao = 0.92 - pore * 0.22 - crease * 0.44 + (dome - 0.5) * 0.10;
      if (ao < 0.20) ao = 0.20; else if (ao > 1.0) ao = 1.0;
      let rough = 0.34 + (1.0 - dome) * 0.16 + pore * 0.16 + crease * 0.20 - edgeWear * 0.09 + (md - 0.5) * 0.05;
      if (rough < 0.24) rough = 0.24; else if (rough > 0.60) rough = 0.60;

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = 0;
      ormOut[o + 3] = 0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 5.2);
  }

  // ==========================================================================
  // LAYER 25: Tarnished Antique Brass (1024x1024, DRY)
  // Hammered/spun antique brass with sulfided oxide tarnish in crevices & brush grain
  // ==========================================================================
  function generateLayer25TarnishedBrass(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, v = 0.0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v = y * invS;
      }
      const idxT = x * S + y;
      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const brush = nVert[idxT];

      const spin = SIN_LUT[((v * 144.0 + lo * 0.45) * SIN_LEN) & SIN_MASK] * 0.018;
      const dimple = md < 0.42 ? (0.42 - md) * 0.16 : 0.0;
      let h = 0.56 + (lo - 0.5) * 0.09 + (brush - 0.5) * 0.07 + (hi - 0.5) * 0.04 + spin - dimple;
      if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
      heightBuf[idx] = h;

      let tRaw = (1.0 - lo) * 0.55 + (1.0 - md) * 0.45 + dimple * 1.4;
      let tarnish = 0.0;
      if (tRaw > 0.48) {
        let tt = (tRaw - 0.48) * 2.4;
        if (tt > 1.0) tt = 1.0;
        tarnish = tt * tt * (3.0 - 2.0 * tt) * 0.72;
      }

      const sheen = 0.90 + brush * 0.14 + (hi - 0.5) * 0.04;
      const ar = (0.78 * sheen) * (1.0 - tarnish * 0.54);
      const ag = (0.58 * sheen) * (1.0 - tarnish * 0.58);
      const ab = (0.24 * sheen) * (1.0 - tarnish * 0.62);

      let ao = 0.96 - dimple * 1.45 - tarnish * 0.32 + (hi - 0.5) * 0.04;
      if (ao < 0.22) ao = 0.22; else if (ao > 1.0) ao = 1.0;
      let rough = 0.13 + (1.0 - brush) * 0.07 + tarnish * 0.32 + dimple * 0.26 + (hi - 0.5) * 0.03;
      if (rough < 0.11) rough = 0.11; else if (rough > 0.54) rough = 0.54;
      const metal = 0.96 - tarnish * 0.28;

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = metal * 255.0;
      ormOut[o + 3] = 0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 5.8);
  }

  // ==========================================================================
  // LAYER 26: Forged Dark Iron & Gondola Black Lacquer (1024x1024, DRY)
  // Hammered wrought-iron gates/lantern cages & glossy black-lacquered gondola hulls
  // ==========================================================================
  function generateLayer26ForgedIronLacquer(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, mdBRow = 0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        mdBRow = ((y + 383) & mask) * S;
      }
      const idxT = x * S + y;
      const lo = nLow[idx];
      const md = nMid[idx];
      const mdB = nMid[mdBRow + ((x + 257) & mask)];
      const hi = nHigh[idx];
      const grainH = nVert[idxT];
      const grainV = nVert[idx];

      const hammer = (md * 0.6 + mdB * 0.4) < 0.45 ? (0.45 - (md * 0.6 + mdB * 0.4)) * 0.25 : 0.0;
      const brush = grainH * 0.55 + grainV * 0.25 + hi * 0.20;
      const rainSheen = grainV > 0.54 ? (grainV - 0.54) * 1.45 : 0.0;
      let h = 0.54 + (lo - 0.5) * 0.06 + (brush - 0.5) * 0.055 - hammer;
      if (h < 0.20) h = 0.20; else if (h > 0.82) h = 0.82;
      heightBuf[idx] = h;

      const base = (0.19 + brush * 0.085 + (lo - 0.5) * 0.03 - hammer * 0.38) * (1.0 - rainSheen * 0.14);
      let ao = 0.94 - hammer * 1.45 + (md - 0.5) * 0.06;
      if (ao < 0.30) ao = 0.30; else if (ao > 1.0) ao = 1.0;
      let rough = 0.19 + (1.0 - brush) * 0.11 + hammer * 0.56 - rainSheen * 0.08 + (hi - 0.5) * 0.04;
      if (rough < 0.11) rough = 0.11; else if (rough > 0.52) rough = 0.52;
      const metal = 0.93 - hammer * 0.46;

      const o = idx << 2;
      albedoOut[o] = base * 0.95 * 255.0;
      albedoOut[o + 1] = base * 0.98 * 255.0;
      albedoOut[o + 2] = base * 1.07 * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = metal * 255.0;
      ormOut[o + 3] = 0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 5.6);
  }

  // ==========================================================================
  // LAYER 27: Venetian Seminato Terrazzo & Carved Istrian Stone (1024x1024)
  // Crushed Verona/Carrara/slate marble chips in warm honed lime-cement matrix
  // ==========================================================================
  function generateLayer27VenetianTerrazzo(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;

    const CELLS = 16;
    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, v = 0.0, hiBRow = 0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v = y * invS;
        hiBRow = ((y + 313) & mask) * S;
      }
      const u = x * invS;
      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const hiB = nHigh[hiBRow + ((x + 499) & mask)];

      // Voronoi-like terrazzo marble aggregate chips
      const gx = u * CELLS;
      const gy = v * CELLS;
      const ix = gx | 0;
      const iy = gy | 0;
      const fx = gx - ix;
      const fy = gy - iy;
      let minD = 9.0;
      let chipId = 0.0;
      for (let dy = -1; dy <= 1; dy++) {
        const cy = (iy + dy) & (CELLS - 1);
        for (let dx = -1; dx <= 1; dx++) {
          const cx = (ix + dx) & (CELLS - 1);
          const jx = dx + 0.18 + 0.64 * hash2i(cx, cy, 401);
          const jy = dy + 0.18 + 0.64 * hash2i(cx, cy, 739);
          const ddx = fx - jx;
          const ddy = fy - jy;
          const d2 = ddx * ddx + ddy * ddy;
          if (d2 < minD) {
            minD = d2;
            chipId = hash2i(cx, cy, 991);
          }
        }
      }
      const d = Math.sqrt(minD);
      let tc = (0.36 - d) * 6.5;
      const chipMask = (tc <= 0.0 ? 0.0 : tc >= 1.0 ? 1.0 : tc * tc * (3.0 - 2.0 * tc)) * (chipId > 0.24 ? 1.0 : 0.0);

      // Select authentic Venetian marble chip hue (Carrara ivory, Verona terracotta, dark slate, ochre)
      let cr = 0.64, cg = 0.60, cb = 0.54;
      if (chipId > 0.78) { cr = 0.58; cg = 0.28; cb = 0.22; }
      else if (chipId > 0.56) { cr = 0.22; cg = 0.23; cb = 0.25; }
      else if (chipId > 0.38) { cr = 0.66; cg = 0.54; cb = 0.36; }

      const matrixTone = 0.46 + (lo - 0.5) * 0.08 + (md - 0.5) * 0.06 + (hi - 0.5) * 0.04;
      const mr = matrixTone * 1.03;
      const mg = matrixTone * 0.98;
      const mb = matrixTone * 0.89;

      const vein = 0.90 + 0.18 * (hi * 0.6 + hiB * 0.4);
      const ar = mr + (cr * vein - mr) * chipMask;
      const ag = mg + (cg * vein - mg) * chipMask;
      const ab = mb + (cb * vein - mb) * chipMask;

      let h = 0.48 + (md - 0.5) * 0.08 + (hi - 0.5) * 0.05 + chipMask * 0.14;
      if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
      heightBuf[idx] = h;

      const ao = 0.86 + (lo - 0.5) * 0.08 + chipMask * 0.08;
      let rough = 0.54 - chipMask * 0.26 + (md - 0.5) * 0.08;
      if (rough < 0.22) rough = 0.22; else if (rough > 0.68) rough = 0.68;
      const puddle = (1.0 - chipMask) * 0.18;

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = 0;
      ormOut[o + 3] = puddle * 255.0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 4.8);
  }

  // ==========================================================================
  // LAYER 28: Mossy Wet Alley Cobblestones (1024x1024)
  // Irregular Venetian calli basalt & trachyte setts with emerald moss seams
  // ==========================================================================
  function generateLayer28MossyAlleyCobble(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;

    const ROWS = 12;
    const COLS = 8;
    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, v = 0.0, wyRow = 0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v = y * invS;
        wyRow = ((y + 521) & mask) * S;
      }
      const u = x * invS;
      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const warp = nMid[wyRow + ((x + 317) & mask)] - 0.5;

      const gy = v * ROWS + warp * 0.16;
      const iy = Math.floor(gy);
      const fy = gy - iy;
      const rowOff = ((iy & 1) ? 0.48 : 0.0) + (hash2i(iy & 31, 13, 281) - 0.5) * 0.22;
      const gx = u * COLS + rowOff + (lo - 0.5) * 0.14;
      const ix = Math.floor(gx);
      const fx = gx - ix;

      const cId = hash2i(ix & 31, iy & 31, 419);
      const cHue = hash2i(ix & 31, iy & 31, 757);
      const dx = (fx - 0.5) * 2.0;
      const dy = (fy - 0.5) * 2.0;
      const boxD = Math.max(Math.abs(dx), Math.abs(dy));
      const radD = Math.sqrt(dx * dx + dy * dy);
      const edgeD = 1.0 - (boxD * 0.72 + radD * 0.28) + (md - 0.5) * 0.06 + (hi - 0.5) * 0.035;
      let tb = (edgeD - 0.06) * 5.8;
      const stoneMask = tb <= 0.0 ? 0.0 : tb >= 1.0 ? 1.0 : tb * tb * (3.0 - 2.0 * tb);
      let tbv = (edgeD - 0.08) * 3.6;
      const bevel = tbv <= 0.0 ? 0.0 : tbv >= 1.0 ? 1.0 : tbv * tbv * (3.0 - 2.0 * tbv);
      const edgeChip = (edgeD > 0.04 && edgeD < 0.22 && hi > 0.64) ? (0.22 - edgeD) * 5.55 * (hi - 0.64) * 0.42 : 0.0;
      const crownDome = Math.max(0.0, 1.0 - radD * radD * 0.36);

      const mossGrow = Math.max(0.0, Math.min(1.0, (1.0 - stoneMask) * (0.54 + lo * 0.58) + (lo - 0.58) * 0.62));
      let sr = 0.064 + cId * 0.044 + (hi - 0.5) * 0.026;
      let sg = 0.068 + cId * 0.042 + (hi - 0.5) * 0.025;
      let sb = 0.075 + cId * 0.040 + (hi - 0.5) * 0.023;
      if (cHue > 0.68) { sr *= 1.18; sg *= 1.06; sb *= 0.92; }
      else if (cHue < 0.28) { sr *= 0.90; sg *= 0.96; sb *= 1.10; }
      const micro = 0.86 + md * 0.20 + (hi - 0.5) * 0.16 + (crownDome > 0.78 ? (crownDome - 0.78) * 0.35 : 0.0);
      sr *= micro; sg *= micro; sb *= micro;

      const mr = 0.032 + hi * 0.020;
      const mg = 0.078 + md * 0.036;
      const mb = 0.026 + hi * 0.014;

      const ar = sr * stoneMask + (mr - sr * stoneMask) * mossGrow * 0.84;
      const ag = sg * stoneMask + (mg - sg * stoneMask) * mossGrow * 0.84;
      const ab = sb * stoneMask + (mb - sb * stoneMask) * mossGrow * 0.84;

      let h = 0.07 + stoneMask * (0.20 + bevel * (0.48 + cId * 0.16) * crownDome + (md - 0.5) * 0.10 + (hi - 0.5) * 0.06 - edgeChip) + mossGrow * 0.07;
      if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
      heightBuf[idx] = h;

      // Deep mortar/grout AO cavities (0.05..0.11 in alley joints) + crisp bevel cavity rim
      const jointAO = 0.05 + md * 0.04 + mossGrow * 0.08;
      let ao = jointAO + ((0.68 + bevel * 0.32 - edgeChip * 0.45) - jointAO) * stoneMask;
      if (ao < 0.04) ao = 0.04; else if (ao > 1.0) ao = 1.0;

      let puddle = (1.0 - stoneMask) * (0.90 - mossGrow * 0.25) + (stoneMask < 0.88 && lo > 0.50 ? (lo - 0.50) * 0.78 : 0.0);
      if (stoneMask > 0.86 && h > 0.64) puddle = 0.0;
      if (puddle < 0.0) puddle = 0.0; else if (puddle > 0.95) puddle = 0.95;

      let sRough = 0.20 + (1.0 - crownDome) * 0.24 + edgeChip * 0.25 + (md - 0.5) * 0.12 + mossGrow * 0.44;
      if (sRough < 0.16) sRough = 0.16; else if (sRough > 0.88) sRough = 0.88;
      const rough = sRough + (0.048 - sRough) * (puddle * 0.88);

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = 0;
      ormOut[o + 3] = puddle * 255.0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 11.4);
  }

  // ==========================================================================
  // LAYER 29: Carved Weathered Istrian Ashlar Stone (1024x1024)
  // Rusticated Venetian palazzo & bridge limestone blocks with lime mortar seams
  // ==========================================================================
  function generateLayer29WeatheredIstrianAshlar(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    const ROWS = 6;
    const COLS = 4;
    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, v = 0.0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v = y * invS;
      }
      const u = x * invS;
      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const vt = nVert[idx];

      const gy = v * ROWS + (md - 0.5) * 0.036;
      const iy = Math.floor(gy);
      const fy = gy - iy;
      const gx = u * COLS + ((iy & 1) ? 0.5 : 0.0) + (md - 0.5) * 0.036;
      const ix = Math.floor(gx);
      const fx = gx - ix;

      const bId = hash2i(ix & 15, iy & 15, 613);
      const bWarm = hash2i(ix & 15, iy & 15, 887);
      const edgeU = Math.min(fx, 1.0 - fx);
      const edgeV = Math.min(fy, 1.0 - fy);
      const seamD = Math.min(edgeU * 1.4, edgeV) + (hi - 0.5) * 0.012;
      let ts = (seamD - 0.022) * 26.0;
      const blockMask = ts <= 0.0 ? 0.0 : ts >= 1.0 ? 1.0 : ts * ts * (3.0 - 2.0 * ts);
      let tbv = (seamD - 0.030) * 10.5;
      const bevel = tbv <= 0.0 ? 0.0 : tbv >= 1.0 ? 1.0 : tbv * tbv * (3.0 - 2.0 * tbv);

      // Multi-octave rusticated bevel chipping & karst micro-pitting
      const arrisChip = (seamD < 0.085 && (hi > 0.66 || md > 0.70))
        ? (0.085 - (seamD > 0.0 ? seamD : 0.0)) * 11.76 * ((hi > 0.66 ? (hi - 0.66) * 0.46 : 0.0) + (md > 0.70 ? (md - 0.70) * 0.36 : 0.0))
        : 0.0;
      const pit = md < 0.25 ? (0.25 - md) * 1.25 : 0.0;
      let trs = (vt * 0.76 + lo * 0.24 - 0.44) * 2.55;
      const rainStreak = trs <= 0.0 ? 0.0 : trs >= 1.0 ? 1.0 : trs * trs * (3.0 - 2.0 * trs);

      const bevelHL = (bevel > 0.15 && bevel < 0.92) ? bevel * (1.0 - bevel) * 0.09 : 0.0;
      const baseTone = (0.36 + bId * 0.11 + (lo - 0.5) * 0.09 + (hi - 0.5) * 0.065 + bevelHL - pit * 0.15 - arrisChip * 0.10) * (1.0 - rainStreak * 0.28);
      const sr = baseTone * (1.03 + bWarm * 0.05);
      const sg = baseTone * (0.98 + bWarm * 0.02);
      const sb = baseTone * (0.87 - bWarm * 0.04) * (1.0 + rainStreak * 0.04);

      const mr = 0.085 + hi * 0.030;
      const mg = 0.082 + hi * 0.028;
      const mb = 0.075 + hi * 0.025;

      const ar = mr + (sr - mr) * blockMask;
      const ag = mg + (sg - mg) * blockMask;
      const ab = mb + (sb - mb) * blockMask;

      let h = 0.08 + blockMask * (0.20 + bevel * 0.56 + (md - 0.5) * 0.10 + (hi - 0.5) * 0.07 - pit * 0.20 - arrisChip);
      if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
      heightBuf[idx] = h;

      // Deep recessed mortar AO cavity (0.06..0.11) + under-course shadow lip
      const underShadow = fy > 0.84 ? 1.0 - (fy - 0.84) * 2.1 : 1.0;
      const mAO = 0.065 + md * 0.035;
      let ao = (mAO + ((0.68 + bevel * 0.32 - pit * 0.24 - arrisChip * 0.45) * underShadow - mAO) * blockMask) * (1.0 - rainStreak * 0.20);
      if (ao < 0.05) ao = 0.05; else if (ao > 1.0) ao = 1.0;

      // Glossy wet runoff streaks (0.22..0.34) vs rough dry carved limestone (0.68..0.90)
      let sRough = 0.68 + (md - 0.5) * 0.16 - rainStreak * 0.42 + pit * 0.14 + arrisChip * 0.16;
      if (sRough < 0.22) sRough = 0.22; else if (sRough > 0.90) sRough = 0.90;
      const rough = 0.88 + (sRough - 0.88) * blockMask;
      const puddle = (1.0 - blockMask) * 0.30 + rainStreak * blockMask * 0.36;

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = 0;
      ormOut[o + 3] = (puddle > 0.48 ? 0.48 : puddle) * 255.0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 10.6);
  }

  // ==========================================================================
  // LAYER 30: Weathered Teal-Blue Venetian Intonaco Plaster (1024x1024)
  // Aged mineral-washed Mediterranean teal plaster with craze cracks & lime salt
  // ==========================================================================
  function generateLayer30TealIntonacoPlaster(S, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut) {
    const invS = 1.0 / S;
    const mask = S - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    const total = S * S;
    const sShift = Math.log2(S) | 0;
    let y = 0, hiBRow = 0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        hiBRow = ((y + 397) & mask) * S;
      }
      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const vt = nVert[idx];
      const hiB = nHigh[hiBRow + ((x + 251) & mask)];

      // Troweled lime plaster undulations + hairline plaster cracks + subtle warm brick/lime peep-through
      const trowel = lo * 0.56 + md * 0.32 + hi * 0.12;
      const crack = Math.abs(md - 0.48) < 0.016 ? (1.0 - Math.abs(md - 0.48) * 62.5) : 0.0;
      const efflo = lo > 0.66 ? (lo - 0.66) * 1.45 : 0.0;
      const streak = vt > 0.58 ? (vt - 0.58) * 0.85 : 0.0;

      const base = 0.90 + (trowel - 0.5) * 0.24 + (hiB - 0.5) * 0.08 - streak * 0.18;
      let ar = (0.145 * base + efflo * 0.18) * (1.0 - crack * 0.45);
      let ag = (0.285 * base + efflo * 0.17) * (1.0 - crack * 0.45);
      let ab = (0.315 * base + efflo * 0.16) * (1.0 - crack * 0.45);
      if (ar < 0.04) ar = 0.04; else if (ar > 0.62) ar = 0.62;
      if (ag < 0.08) ag = 0.08; else if (ag > 0.68) ag = 0.68;
      if (ab < 0.10) ab = 0.10; else if (ab > 0.72) ab = 0.72;

      let h = 0.52 + (trowel - 0.5) * 0.24 + (hi - 0.5) * 0.08 - crack * 0.32;
      if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;
      heightBuf[idx] = h;

      const ao = 0.54 + trowel * 0.36 - crack * 0.32 - streak * 0.12;
      let rough = 0.58 + (md - 0.5) * 0.20 + efflo * 0.14 - streak * 0.14;
      if (rough < 0.46) rough = 0.46; else if (rough > 0.94) rough = 0.94;
      const puddle = (1.0 - h) * 0.20 + streak * 0.24;

      const o = idx << 2;
      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = 0;
      ormOut[o + 3] = (puddle > 0.38 ? 0.38 : puddle) * 255.0;
    }

    heightToNormalAndDisp(heightBuf, normalOut, normalU32, S, 5.2);
  }

  // ==========================================================================
  // MACRO VARIATION TEXTURE (512x512, REPEAT, RGBA8)
  // Breaks visible tiling on large world surfaces using domain-warped 3-octave noise!
  //   R: warm/cool architectural mineral tint modulation (0.5 neutral)
  //   G: richer soot/damp grime weathering modulation (0.5 neutral, deep dark grime pockets)
  //   B: broader wet/grimy roughness modulation (0.5 neutral)
  //   A: organic street/alley depression puddle-basin map (smooth distinct 35-45% puddle pools vs glistening stone ridges)
  // ==========================================================================
  function generateMacroVariation(size, noise) {
    const ab = new ArrayBuffer(size * size * 4);
    const out = new Uint8ClampedArray(ab);
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const S1024 = 1024;
    const m1024 = S1024 - 1;

    for (let y = 0; y < size; y++) {
      const sy = (y << 1) & m1024;
      const syA = (sy + 317) & m1024;
      const syB = (sy + 701) & m1024;
      const syC = (sy + 509) & m1024;
      const r0 = sy * S1024;
      const rA = syA * S1024;
      const rB = syB * S1024;
      const rC = syC * S1024;
      const dstRow = y * size;

      for (let x = 0; x < size; x++) {
        const sx = (x << 1) & m1024;
        const sxA = (sx + 433) & m1024;
        const sxB = (sx + 787) & m1024;
        const sxC = (sx + 193) & m1024;

        const lo0 = nLow[r0 + sx];
        const md0 = nMid[r0 + sx];
        const hi0 = nHigh[r0 + sx];

        // Strong domain warp for organic curved Venetian alley/street depression puddle basins
        const wx = ((nLow[rA + sxA] - 0.5) * 116.0) | 0;
        const wy = ((nLow[rB + sxB] - 0.5) * 116.0) | 0;
        const pIdx = ((syC + wy) & m1024) * S1024 + ((sxC + wx) & m1024);

        const gWx = ((nLow[rB + sxB] - 0.5) * 72.0) | 0;
        const gWy = ((nLow[r0 + sx] - 0.5) * 72.0) | 0;
        const gIdx = ((syA + gWy) & m1024) * S1024 + ((sxA + gWx) & m1024);

        // Coherent organic puddle-basin heightfield: ~38-42% distinct smooth puddle pools (>0.6) separated by dry/glistening ridges (<0.2)
        const puddleRaw = nLow[pIdx] * 0.74 + nMid[pIdx] * 0.20 + nHigh[pIdx] * 0.06;
        let tp = (puddleRaw - 0.420) * 6.25; // smoothstep(0.420, 0.580, puddleRaw)
        const puddleCluster = tp <= 0.0 ? 0.0 : tp >= 1.0 ? 1.0 : tp * tp * (3.0 - 2.0 * tp);

        const tint = lo0 * 0.62 + nMid[rA + sxA] * 0.28 + nHigh[rB + sxB] * 0.10;

        // Balanced organic mineral grime/variation in .g (0.28..0.84 centered ~0.52 so Day cobbles have zero harsh dark smudges!)
        const grimeRaw = nLow[gIdx] * 0.66 + nMid[gIdx] * 0.24 + hi0 * 0.10;
        let tg = (grimeRaw - 0.20) * 1.6667;
        const grimeS = tg <= 0.0 ? 0.0 : tg >= 1.0 ? 1.0 : tg * tg * (3.0 - 2.0 * tg);
        let lumaOut = 0.28 + grimeS * 0.56 - puddleCluster * 0.06;
        if (lumaOut < 0.24) lumaOut = 0.24; else if (lumaOut > 0.90) lumaOut = 0.90;

        // Richer wet/grimy roughness modulation in .b (wide contrast 0.10..0.90, smoother in damp clusters)
        const roughRaw = nLow[rB + sxB] * 0.64 + md0 * 0.26 + nHigh[rA + sxA] * 0.10;
        let tr = (roughRaw - 0.18) * 1.5625;
        const roughS = tr <= 0.0 ? 0.0 : tr >= 1.0 ? 1.0 : tr * tr * (3.0 - 2.0 * tr);
        let roughOut = 0.14 + roughS * 0.76 - puddleCluster * 0.14;
        if (roughOut < 0.06) roughOut = 0.06; else if (roughOut > 0.94) roughOut = 0.94;

        const o = (dstRow + x) << 2;
        out[o] = (0.16 + tint * 0.68) * 255.0;
        out[o + 1] = lumaOut * 255.0;
        out[o + 2] = roughOut * 255.0;
        out[o + 3] = puddleCluster * 255.0;
      }
    }

    return new Uint8Array(ab);
  }

  // ==========================================================================
  // DECAL ATLAS (2048x2048, CLAMP_TO_EDGE, 4x4 Grid of 512x512 RGBA8 Decals)
  // Clean 4px zero-alpha bleed guard around every 512x512 tile!
  // ==========================================================================
  const DECAL_TILES = [
    // Row 0 (v = 0.00..0.25)
    { id: 'puddle_a',       col: 0, row: 0 },
    { id: 'puddle_b',       col: 1, row: 0 },
    { id: 'wall_grime_a',   col: 2, row: 0 },
    { id: 'wall_grime_b',   col: 3, row: 0 },
    // Row 1 (v = 0.25..0.50)
    { id: 'moss_creep_a',   col: 0, row: 1 },
    { id: 'moss_creep_b',   col: 1, row: 1 },
    { id: 'cracks_a',       col: 2, row: 1 },
    { id: 'cracks_b',       col: 3, row: 1 },
    // Row 2 (v = 0.50..0.75)
    { id: 'water_stain_a',  col: 0, row: 2 },
    { id: 'water_stain_b',  col: 1, row: 2 },
    { id: 'drain_grate_a',  col: 2, row: 2 },
    { id: 'drain_grate_b',  col: 3, row: 2 },
    // Row 3 (v = 0.75..1.00)
    { id: 'fallen_leaves',  col: 0, row: 3 },
    { id: 'rose_petals',    col: 1, row: 3 },
    { id: 'soot_scorch',    col: 2, row: 3 },
    { id: 'wet_tracks',     col: 3, row: 3 }
  ];

  function buildDecalAtlasLayout() {
    const tiles = {};
    for (let i = 0; i < DECAL_TILES.length; i++) {
      const t = DECAL_TILES[i];
      tiles[t.id] = {
        index: i,
        col: t.col,
        row: t.row,
        u0: t.col * 0.25,
        v0: t.row * 0.25,
        u1: (t.col + 1) * 0.25,
        v1: (t.row + 1) * 0.25
      };
    }
    return {
      atlasSize: 2048,
      tileSize: 512,
      cols: 4,
      rows: 4,
      tiles
    };
  }

  function generateDecalAtlas(noise) {
    const ATLAS = 2048;
    const T = 512;
    const invT = 1.0 / T;
    const S1024 = 1024;
    const m1024 = S1024 - 1;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    const ab = new ArrayBuffer(ATLAS * ATLAS * 4);
    const out = new Uint8ClampedArray(ab);
    const outU32 = IS_LE ? new Uint32Array(ab) : null;

    // Precompute 1D guard LUTs (8px zero-alpha bleed guard at 512px, 4px at 256px)
    const guardLut = new Float32Array(T);
    for (let i = 0; i < T; i++) {
      guardLut[i] = i < 8 ? i * 0.125 : i > T - 9 ? (T - 1 - i) * 0.125 : 1.0;
    }
    const H = 256;
    const invH = 1.0 / H;
    const guardLutH = new Float32Array(H);
    for (let i = 0; i < H; i++) {
      guardLutH[i] = i < 4 ? i * 0.25 : i > H - 5 ? (H - 1 - i) * 0.25 : 1.0;
    }
    const softBuf = new Uint8ClampedArray(H * H * 4);

    // Smooth 2x bilinear blit of soft organic decals (256x256 -> 512x512 tile inside 2048x2048 atlas)
    function blitSoft256To512(ox, oy) {
      if (outU32) {
        for (let y = 0; y < H; y++) {
          const y1 = y < H - 1 ? y + 1 : H - 1;
          const s0 = y * H;
          const s1 = y1 * H;
          const dRow0 = (oy + (y << 1)) * ATLAS + ox;
          const dRow1 = dRow0 + ATLAS;
          for (let x = 0; x < H; x++) {
            const x1 = x < H - 1 ? x + 1 : H - 1;
            const i00 = (s0 + x) << 2;
            const i10 = (s0 + x1) << 2;
            const i01 = (s1 + x) << 2;
            const i11 = (s1 + x1) << 2;
            const a00 = softBuf[i00 + 3], a10 = softBuf[i10 + 3], a01 = softBuf[i01 + 3], a11 = softBuf[i11 + 3];
            if ((a00 | a10 | a01 | a11) === 0) continue;
            const r00 = softBuf[i00], r10 = softBuf[i10], r01 = softBuf[i01], r11 = softBuf[i11];
            const g00 = softBuf[i00 + 1], g10 = softBuf[i10 + 1], g01 = softBuf[i01 + 1], g11 = softBuf[i11 + 1];
            const b00 = softBuf[i00 + 2], b10 = softBuf[i10 + 2], b01 = softBuf[i01 + 2], b11 = softBuf[i11 + 2];
            const dx = x << 1;
            outU32[dRow0 + dx] = (a00 << 24) | (b00 << 16) | (g00 << 8) | r00;
            outU32[dRow0 + dx + 1] = (((a00 + a10) >> 1) << 24) | (((b00 + b10) >> 1) << 16) | (((g00 + g10) >> 1) << 8) | ((r00 + r10) >> 1);
            outU32[dRow1 + dx] = (((a00 + a01) >> 1) << 24) | (((b00 + b01) >> 1) << 16) | (((g00 + g01) >> 1) << 8) | ((r00 + r01) >> 1);
            outU32[dRow1 + dx + 1] = (((a00 + a10 + a01 + a11) >> 2) << 24) | (((b00 + b10 + b01 + b11) >> 2) << 16) | (((g00 + g10 + g01 + g11) >> 2) << 8) | ((r00 + r10 + r01 + r11) >> 2);
          }
        }
      } else {
        for (let y = 0; y < H; y++) {
          const y1 = y < H - 1 ? y + 1 : H - 1;
          const s0 = y * H, s1 = y1 * H;
          const dRow0 = (oy + (y << 1)) * ATLAS + ox;
          const dRow1 = dRow0 + ATLAS;
          for (let x = 0; x < H; x++) {
            const x1 = x < H - 1 ? x + 1 : H - 1;
            const i00 = (s0 + x) << 2, i10 = (s0 + x1) << 2, i01 = (s1 + x) << 2, i11 = (s1 + x1) << 2;
            const dx = x << 1;
            const o00 = (dRow0 + dx) << 2, o10 = o00 + 4, o01 = (dRow1 + dx) << 2, o11 = o01 + 4;
            for (let c = 0; c < 4; c++) {
              const v00 = softBuf[i00 + c], v10 = softBuf[i10 + c], v01 = softBuf[i01 + c], v11 = softBuf[i11 + c];
              out[o00 + c] = v00;
              out[o10 + c] = (v00 + v10) >> 1;
              out[o01 + c] = (v00 + v01) >> 1;
              out[o11 + c] = (v00 + v10 + v01 + v11) >> 2;
            }
          }
        }
      }
    }

    // Precompute fallen_leaves (7x7) and rose_petals (6x6) cell properties once
    const leafProps = new Float32Array(49 * 5);
    for (let cy = 0; cy < 7; cy++) {
      for (let cx = 0; cx < 7; cx++) {
        const p = (cy * 7 + cx) * 5;
        const h1 = hash2i(cx, cy, 3101);
        leafProps[p] = h1;
        leafProps[p + 1] = hash2i(cx, cy, 3137);
        leafProps[p + 2] = hash2i(cx, cy, 3181);
        leafProps[p + 3] = Math.cos(h1 * TAU);
        leafProps[p + 4] = Math.sin(h1 * TAU);
      }
    }
    const petalProps = new Float32Array(36 * 5);
    for (let cy = 0; cy < 6; cy++) {
      for (let cx = 0; cx < 6; cx++) {
        const p = (cy * 6 + cx) * 5;
        const h1 = hash2i(cx, cy, 4111);
        petalProps[p] = h1;
        petalProps[p + 1] = hash2i(cx, cy, 4153);
        petalProps[p + 2] = hash2i(cx, cy, 4177);
        petalProps[p + 3] = Math.cos(h1 * TAU);
        petalProps[p + 4] = Math.sin(h1 * TAU);
      }
    }

    // 10 soft organic blotch decals (evaluated at 256x256 -> smooth 2x bilinear blit into 512x512 tiles)
    // + 6 razor-sharp geometric decals (native 512x512: cracks_a/b, drain_grate_a/b, fallen_leaves, rose_petals)
    function tilePuddleA(ox, oy, sx, sy) {
      for (let ly = 0; ly < H; ly++) {
        const dy = ((ly + 0.5) * invH - 0.5) * 2.15;
        const dy2 = dy * dy;
        const gy = guardLutH[ly];
        const sRow = ly * H;
        const nRow = (((ly << 2) + sy) & m1024) * S1024;
        for (let lx = 0; lx < H; lx++) {
          const dx = ((lx + 0.5) * invH - 0.5) * 2.15;
          const gx = guardLutH[lx];
          const g = gx < gy ? gx : gy;
          const nIdx = nRow + (((lx << 2) + sx) & m1024);
          const lo = nLow[nIdx], md = nMid[nIdx], hi = nHigh[nIdx];
          const d = Math.sqrt(dx * dx + dy2) + (lo - 0.5) * 0.44 + (md - 0.5) * 0.16;
          let t = (d - 0.56) * 3.5714;
          const a = (1.0 - (t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t))) * g;
          let t1 = (d - 0.50) * 4.5455;
          const r1 = t1 <= 0.0 ? 0.0 : t1 >= 1.0 ? 1.0 : t1 * t1 * (3.0 - 2.0 * t1);
          let t2 = (d - 0.72) * 8.3333;
          const rim = r1 * (1.0 - (t2 <= 0.0 ? 0.0 : t2 >= 1.0 ? 1.0 : t2 * t2 * (3.0 - 2.0 * t2)));
          const o = (sRow + lx) << 2;
          softBuf[o] = (0.042 + rim * 0.045 + hi * 0.015) * 255.0;
          softBuf[o + 1] = (0.050 + rim * 0.052 + hi * 0.015) * 255.0;
          softBuf[o + 2] = (0.072 + rim * 0.062 + hi * 0.018) * 255.0;
          softBuf[o + 3] = a * 235.0;
        }
      }
      blitSoft256To512(ox, oy);
    }

    function tilePuddleB(ox, oy, sx, sy) {
      for (let ly = 0; ly < H; ly++) {
        const dyBase = ((ly + 0.5) * invH - 0.5) * 3.10;
        const gy = guardLutH[ly];
        const sRow = ly * H;
        const nRow = (((ly << 2) + sy) & m1024) * S1024;
        for (let lx = 0; lx < H; lx++) {
          const u = (lx + 0.5) * invH;
          const dx = (u - 0.5) * 1.95;
          const gx = guardLutH[lx];
          const g = gx < gy ? gx : gy;
          const nIdx = nRow + (((lx << 2) + sx) & m1024);
          const lo = nLow[nIdx], md = nMid[nIdx], hi = nHigh[nIdx];
          const dy = dyBase + (lo - 0.5) * 0.35;
          const d = Math.sqrt(dx * dx + dy * dy) + (md - 0.5) * 0.24;
          let t = (d - 0.52) * 2.9412;
          const a = (1.0 - (t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : t * t * (3.0 - 2.0 * t))) * g;
          let t1 = (d - 0.46) * 3.8462;
          const r1 = t1 <= 0.0 ? 0.0 : t1 >= 1.0 ? 1.0 : t1 * t1 * (3.0 - 2.0 * t1);
          let t2 = (d - 0.72) * 7.1429;
          const rim = r1 * (1.0 - (t2 <= 0.0 ? 0.0 : t2 >= 1.0 ? 1.0 : t2 * t2 * (3.0 - 2.0 * t2)));
          const oil = 0.008 * SIN_LUT[((u * 6.0 + lo * 3.0) * SIN_LEN) & SIN_MASK];
          const o = (sRow + lx) << 2;
          softBuf[o] = (0.038 + rim * 0.036 + oil + hi * 0.012) * 255.0;
          softBuf[o + 1] = (0.046 + rim * 0.042 + hi * 0.014) * 255.0;
          softBuf[o + 2] = (0.066 + rim * 0.054 - oil + hi * 0.014) * 255.0;
          softBuf[o + 3] = a * 230.0;
        }
      }
      blitSoft256To512(ox, oy);
    }

    function tileWallGrimeA(ox, oy, sx, sy) {
      for (let ly = 0; ly < H; ly++) {
        const v = (ly + 0.5) * invH;
        const gy = guardLutH[ly];
        const sRow = ly * H;
        const nRow = (((ly << 2) + sy) & m1024) * S1024;
        for (let lx = 0; lx < H; lx++) {
          let au = (lx + 0.5) * invH - 0.5; if (au < 0.0) au = -au;
          let t1 = (au - 0.34) * 6.6667;
          const horizFade = 1.0 - (t1 <= 0.0 ? 0.0 : t1 >= 1.0 ? 1.0 : t1 * t1 * (3.0 - 2.0 * t1));
          const gx = guardLutH[lx];
          const g = gx < gy ? gx : gy;
          const nIdx = nRow + (((lx << 2) + sx) & m1024);
          const lo = nLow[nIdx], md = nMid[nIdx], hi = nHigh[nIdx], vt = nVert[nIdx];
          const heightLimit = 0.28 + lo * 0.34 + vt * 0.24;
          let t2 = (v - heightLimit * 0.35) / (heightLimit * 0.65);
          const vertFade = 1.0 - (t2 <= 0.0 ? 0.0 : t2 >= 1.0 ? 1.0 : t2 * t2 * (3.0 - 2.0 * t2));
          const dark = 0.032 + hi * 0.025;
          const o = (sRow + lx) << 2;
          softBuf[o] = dark * 255.0;
          softBuf[o + 1] = (dark * 1.08 + md * 0.014) * 255.0;
          softBuf[o + 2] = (dark * 0.92) * 255.0;
          softBuf[o + 3] = vertFade * horizFade * (0.55 + md * 0.45) * g * 224.0;
        }
      }
      blitSoft256To512(ox, oy);
    }

    function tileWallGrimeB(ox, oy, sx, sy) {
      for (let ly = 0; ly < H; ly++) {
        const v = (ly + 0.5) * invH;
        const gy = guardLutH[ly];
        const sRow = ly * H;
        const nRow = (((ly << 2) + sy) & m1024) * S1024;
        for (let lx = 0; lx < H; lx++) {
          let au = (lx + 0.5) * invH - 0.5; if (au < 0.0) au = -au;
          let t1 = (au - 0.32) * 5.8824;
          const horizFade = 1.0 - (t1 <= 0.0 ? 0.0 : t1 >= 1.0 ? 1.0 : t1 * t1 * (3.0 - 2.0 * t1));
          const gx = guardLutH[lx];
          const g = gx < gy ? gx : gy;
          const nIdx = nRow + (((lx << 2) + sx) & m1024);
          const lo = nLow[nIdx], md = nMid[nIdx], hi = nHigh[nIdx];
          const b0 = 0.18 + lo * 0.42;
          let t2 = (v - b0) / (0.62 + md * 0.25 - b0);
          const band = (1.0 - (t2 <= 0.0 ? 0.0 : t2 >= 1.0 ? 1.0 : t2 * t2 * (3.0 - 2.0 * t2))) * horizFade;
          let t3 = (lo * 0.55 + md * 0.45 - 0.32) * 2.5;
          const patch = t3 <= 0.0 ? 0.0 : t3 >= 1.0 ? 1.0 : t3 * t3 * (3.0 - 2.0 * t3);
          const o = (sRow + lx) << 2;
          softBuf[o] = (0.065 + hi * 0.038) * 255.0;
          softBuf[o + 1] = (0.082 + hi * 0.042) * 255.0;
          softBuf[o + 2] = (0.068 + hi * 0.034) * 255.0;
          softBuf[o + 3] = band * patch * g * 205.0;
        }
      }
      blitSoft256To512(ox, oy);
    }

    function tileMossA(ox, oy, sx, sy) {
      for (let ly = 0; ly < H; ly++) {
        const dy = ((ly + 0.5) * invH - 0.5) * 2.15;
        const dy2 = dy * dy;
        const gy = guardLutH[ly];
        const sRow = ly * H;
        const nRow = (((ly << 2) + sy) & m1024) * S1024;
        for (let lx = 0; lx < H; lx++) {
          const dx = ((lx + 0.5) * invH - 0.5) * 2.15;
          const r = Math.sqrt(dx * dx + dy2);
          const gx = guardLutH[lx];
          const g = gx < gy ? gx : gy;
          const nIdx = nRow + (((lx << 2) + sx) & m1024);
          const lo = nLow[nIdx], md = nMid[nIdx], hi = nHigh[nIdx];
          const frond = lo * 0.50 + md * 0.32 + hi * 0.18;
          let t1 = (frond - r * 0.52) * 3.8462;
          const f1 = t1 <= 0.0 ? 0.0 : t1 >= 1.0 ? 1.0 : t1 * t1 * (3.0 - 2.0 * t1);
          let t2 = (r - 0.66) * 3.5714;
          const a = f1 * (1.0 - (t2 <= 0.0 ? 0.0 : t2 >= 1.0 ? 1.0 : t2 * t2 * (3.0 - 2.0 * t2))) * g;
          let t3 = (hi * 0.6 + md * 0.4 - 0.35) * 2.0;
          const tip = t3 <= 0.0 ? 0.0 : t3 >= 1.0 ? 1.0 : t3 * t3 * (3.0 - 2.0 * t3);
          const o = (sRow + lx) << 2;
          softBuf[o] = (0.045 + tip * 0.058) * 255.0;
          softBuf[o + 1] = (0.105 + tip * 0.115) * 255.0;
          softBuf[o + 2] = (0.042 + tip * 0.038) * 255.0;
          softBuf[o + 3] = a * 245.0;
        }
      }
      blitSoft256To512(ox, oy);
    }

    function tileMossB(ox, oy, sx, sy) {
      for (let ly = 0; ly < H; ly++) {
        let av = (ly + 0.5) * invH - 0.22; if (av < 0.0) av = -av;
        const gy = guardLutH[ly];
        const sRow = ly * H;
        const nRow = (((ly << 2) + sy) & m1024) * S1024;
        for (let lx = 0; lx < H; lx++) {
          let au = (lx + 0.5) * invH - 0.5; if (au < 0.0) au = -au;
          let t1 = (au - 0.36) * 7.6923;
          const edgeX = 1.0 - (t1 <= 0.0 ? 0.0 : t1 >= 1.0 ? 1.0 : t1 * t1 * (3.0 - 2.0 * t1));
          const gx = guardLutH[lx];
          const g = gx < gy ? gx : gy;
          const nIdx = nRow + (((lx << 2) + sx) & m1024);
          const lo = nLow[nIdx], md = nMid[nIdx], hi = nHigh[nIdx];
          const s0 = 0.08 + lo * 0.18;
          let t2 = (av - s0) / (0.24 + md * 0.22 - s0);
          const strip = 1.0 - (t2 <= 0.0 ? 0.0 : t2 >= 1.0 ? 1.0 : t2 * t2 * (3.0 - 2.0 * t2));
          let t3 = (md * 0.6 + hi * 0.4 - 0.34) * 2.9412;
          const clump = t3 <= 0.0 ? 0.0 : t3 >= 1.0 ? 1.0 : t3 * t3 * (3.0 - 2.0 * t3);
          let t4 = (hi * 0.6 + md * 0.4 - 0.35) * 2.0;
          const tip = t4 <= 0.0 ? 0.0 : t4 >= 1.0 ? 1.0 : t4 * t4 * (3.0 - 2.0 * t4);
          const o = (sRow + lx) << 2;
          softBuf[o] = (0.048 + tip * 0.056) * 255.0;
          softBuf[o + 1] = (0.112 + tip * 0.110) * 255.0;
          softBuf[o + 2] = (0.040 + tip * 0.036) * 255.0;
          softBuf[o + 3] = edgeX * strip * clump * g * 242.0;
        }
      }
      blitSoft256To512(ox, oy);
    }

    function tileCracksA(ox, oy, sx, sy) {
      for (let ly = 0; ly < T; ly++) {
        const v = (ly + 0.5) * invT;
        const dv = v - 0.5;
        const dv2 = dv * dv;
        const gy = guardLut[ly];
        const aRow = (oy + ly) * ATLAS + ox;
        const nRow = (((ly << 1) + sy) & m1024) * S1024;
        for (let lx = 0; lx < T; lx++) {
          const u = (lx + 0.5) * invT;
          const du = u - 0.5;
          const r2 = du * du + dv2;
          if (r2 >= 0.2304) continue;
          const gx = guardLut[lx];
          const g = gx < gy ? gx : gy;
          const nIdx = nRow + (((lx << 1) + sx) & m1024);
          const lo = nLow[nIdx], md = nMid[nIdx], hi = nHigh[nIdx];
          let tf = (Math.sqrt(r2) - 0.28) * 5.0;
          const fade = 1.0 - (tf <= 0.0 ? 0.0 : tf >= 1.0 ? 1.0 : tf * tf * (3.0 - 2.0 * tf));
          const wx = u + (lo - 0.5) * 0.24 + (md - 0.5) * 0.07;
          const wy = v + (md - 0.5) * 0.20 + (hi - 0.5) * 0.04;
          let d1 = (wx - 0.5) * 0.85 - (wy - 0.5) * 0.52; if (d1 < 0.0) d1 = -d1;
          let d2 = 1.0;
          if (wy > 0.45) { d2 = (wx - 0.48) * 0.42 + (wy - 0.48) * 0.90; if (d2 < 0.0) d2 = -d2; }
          let d3 = 1.0;
          if (wy < 0.56) { d3 = (wx - 0.52) * 0.92 + (wy - 0.52) * 0.36; if (d3 < 0.0) d3 = -d3; }
          let dMin = d1 < d2 ? d1 : d2;
          if (d3 < dMin) dMin = d3;
          if (dMin >= 0.036) continue;
          let t1 = (dMin - 0.004) * 83.3333;
          const core = 1.0 - (t1 <= 0.0 ? 0.0 : t1 >= 1.0 ? 1.0 : t1 * t1 * (3.0 - 2.0 * t1));
          let t2 = (dMin - 0.012) * 41.6667;
          const chip = (1.0 - (t2 <= 0.0 ? 0.0 : t2 >= 1.0 ? 1.0 : t2 * t2 * (3.0 - 2.0 * t2))) * 0.45 * hi;
          let cc = core + chip; if (cc > 1.0) cc = 1.0;
          const o = (aRow + lx) << 2;
          out[o] = (0.018 + (1.0 - core) * 0.11) * 255.0;
          out[o + 1] = (0.018 + (1.0 - core) * 0.11) * 255.0;
          out[o + 2] = (0.022 + (1.0 - core) * 0.12) * 255.0;
          out[o + 3] = cc * fade * g * 246.0;
        }
      }
    }

    function tileCracksB(ox, oy, sx, sy) {
      for (let ly = 0; ly < T; ly++) {
        const v0 = (ly + 0.5) * invT - 0.5;
        const gy = guardLut[ly];
        const aRow = (oy + ly) * ATLAS + ox;
        const nRow = (((ly << 1) + sy) & m1024) * S1024;
        for (let lx = 0; lx < T; lx++) {
          const u0 = (lx + 0.5) * invT - 0.5;
          const nIdx = nRow + (((lx << 1) + sx) & m1024);
          const lo = nLow[nIdx], md = nMid[nIdx];
          const dx = u0 + (lo - 0.5) * 0.09;
          const dy = v0 + (md - 0.5) * 0.09;
          const r2 = dx * dx + dy * dy;
          if (r2 >= 0.2116) continue;
          const r = Math.sqrt(r2);
          let tf = (r - 0.22) * 4.1667;
          const fade = 1.0 - (tf <= 0.0 ? 0.0 : tf >= 1.0 ? 1.0 : tf * tf * (3.0 - 2.0 * tf));
          const ang = Math.atan2(dy, dx);
          let rays = Math.sin(ang * 2.5 + (lo - 0.5) * 1.4); if (rays < 0.0) rays = -rays;
          const dRay = rays * (r + 0.02);
          let ring = r - 0.16 - (md - 0.5) * 0.05; if (ring < 0.0) ring = -ring;
          if (dRay >= 0.013 && ring >= 0.012) continue;
          const gx = guardLut[lx];
          const g = gx < gy ? gx : gy;
          let t1 = (dRay - 0.003) * 100.0;
          const c1 = 1.0 - (t1 <= 0.0 ? 0.0 : t1 >= 1.0 ? 1.0 : t1 * t1 * (3.0 - 2.0 * t1));
          let t2 = (ring - 0.003) * 111.1111;
          const c2 = (1.0 - (t2 <= 0.0 ? 0.0 : t2 >= 1.0 ? 1.0 : t2 * t2 * (3.0 - 2.0 * t2))) * 0.72;
          const hi = nHigh[nIdx];
          const o = (aRow + lx) << 2;
          out[o] = (0.018 + hi * 0.016) * 255.0;
          out[o + 1] = (0.018 + hi * 0.016) * 255.0;
          out[o + 2] = (0.022 + hi * 0.018) * 255.0;
          out[o + 3] = (c1 > c2 ? c1 : c2) * fade * g * 242.0;
        }
      }
    }

    function tileWaterStainA(ox, oy, sx, sy) {
      for (let ly = 0; ly < H; ly++) {
        const v = (ly + 0.5) * invH;
        let t2 = (0.98 - v) * 8.3333;
        const topEntry = t2 <= 0.0 ? 0.0 : t2 >= 1.0 ? 1.0 : t2 * t2 * (3.0 - 2.0 * t2);
        const gy = guardLutH[ly];
        const sRow = ly * H;
        const nRow = (((ly << 2) + sy) & m1024) * S1024;
        for (let lx = 0; lx < H; lx++) {
          let au = (lx + 0.5) * invH - 0.5; if (au < 0.0) au = -au;
          let t1 = (au - 0.32) * 5.8824;
          const edgeX = 1.0 - (t1 <= 0.0 ? 0.0 : t1 >= 1.0 ? 1.0 : t1 * t1 * (3.0 - 2.0 * t1));
          const gx = guardLutH[lx];
          const g = gx < gy ? gx : gy;
          const nIdx = nRow + (((lx << 2) + sx) & m1024);
          const lo = nLow[nIdx], md = nMid[nIdx], hi = nHigh[nIdx], vt = nVert[nIdx];
          const dripLen = 0.18 + vt * 0.56 + lo * 0.18;
          let t3 = (v - (1.0 - dripLen)) / (dripLen * 0.65);
          const botFade = t3 <= 0.0 ? 0.0 : t3 >= 1.0 ? 1.0 : t3 * t3 * (3.0 - 2.0 * t3);
          let t4 = (vt * 0.75 + md * 0.25 - 0.40) * 2.6316;
          const streak = t4 <= 0.0 ? 0.0 : t4 >= 1.0 ? 1.0 : t4 * t4 * (3.0 - 2.0 * t4);
          const o = (sRow + lx) << 2;
          softBuf[o] = (0.036 + hi * 0.022) * 255.0;
          softBuf[o + 1] = (0.040 + hi * 0.022) * 255.0;
          softBuf[o + 2] = (0.048 + hi * 0.024) * 255.0;
          softBuf[o + 3] = edgeX * topEntry * botFade * streak * g * 222.0;
        }
      }
      blitSoft256To512(ox, oy);
    }

    function tileWaterStainB(ox, oy, sx, sy) {
      for (let ly = 0; ly < H; ly++) {
        const dy = ((ly + 0.5) * invH - 0.52) * 2.1;
        const dy2 = dy * dy;
        const gy = guardLutH[ly];
        const sRow = ly * H;
        const nRow = (((ly << 2) + sy) & m1024) * S1024;
        for (let lx = 0; lx < H; lx++) {
          const dx = ((lx + 0.5) * invH - 0.5) * 2.2;
          const r = Math.sqrt(dx * dx + dy2);
          const gx = guardLutH[lx];
          const g = gx < gy ? gx : gy;
          const nIdx = nRow + (((lx << 2) + sx) & m1024);
          const lo = nLow[nIdx], md = nMid[nIdx], vt = nVert[nIdx];
          let t1 = (r + (lo - 0.5) * 0.38 - 0.38) * 2.0;
          const a = (1.0 - (t1 <= 0.0 ? 0.0 : t1 >= 1.0 ? 1.0 : t1 * t1 * (3.0 - 2.0 * t1))) * (0.45 + vt * 0.55) * g;
          let t2 = (vt * 0.65 + md * 0.35 - 0.55) * 3.3333;
          const rust = t2 <= 0.0 ? 0.0 : t2 >= 1.0 ? 1.0 : t2 * t2 * (3.0 - 2.0 * t2);
          const o = (sRow + lx) << 2;
          softBuf[o] = (0.055 + rust * 0.135) * 255.0;
          softBuf[o + 1] = (0.045 + rust * 0.045) * 255.0;
          softBuf[o + 2] = (0.038 + rust * 0.012) * 255.0;
          softBuf[o + 3] = a * 202.0;
        }
      }
      blitSoft256To512(ox, oy);
    }

    function tileDrainA(ox, oy, sx, sy) {
      for (let ly = 0; ly < T; ly++) {
        let ay = (ly + 0.5) * invT - 0.5; if (ay < 0.0) ay = -ay;
        if (ay > 0.45) continue;
        const gy = guardLut[ly];
        const aRow = (oy + ly) * ATLAS + ox;
        const nRow = (((ly << 1) + sy) & m1024) * S1024;
        for (let lx = 0; lx < T; lx++) {
          const u = (lx + 0.5) * invT;
          let ax = u - 0.5; if (ax < 0.0) ax = -ax;
          const m = ax > ay ? ax : ay;
          if (m > 0.45) continue;
          const gx = guardLut[lx];
          const g = gx < gy ? gx : gy;
          let t1 = (m - 0.41) * 28.5714;
          const outerAlpha = (1.0 - (t1 <= 0.0 ? 0.0 : t1 >= 1.0 ? 1.0 : t1 * t1 * (3.0 - 2.0 * t1))) * g;
          const slotPos = (u - 0.16) * 10.2941176;
          const slotF = slotPos - Math.floor(slotPos);
          const o = (aRow + lx) << 2;
          if (m > 0.34 || ay < 0.028 || slotF < 0.25 || slotF > 0.75) {
            const nIdx = nRow + (((lx << 1) + sx) & m1024);
            let t2 = (nLow[nIdx] * 0.6 + nMid[nIdx] * 0.4 - 0.62) * 4.1667;
            const rust = (t2 <= 0.0 ? 0.0 : t2 >= 1.0 ? 1.0 : t2 * t2 * (3.0 - 2.0 * t2)) * 0.42;
            const rimHL = (m > 0.34 && m < 0.38) ? 0.055 : 0.0;
            const iron = 0.088 + nHigh[nIdx] * 0.038 + rimHL;
            out[o] = (iron + rust * 0.11) * 255.0;
            out[o + 1] = (iron + rust * 0.04) * 255.0;
            out[o + 2] = (iron * 1.12) * 255.0;
            out[o + 3] = outerAlpha * 252.0;
          } else {
            out[o] = 2; out[o + 1] = 3; out[o + 2] = 4;
            out[o + 3] = outerAlpha * 248.0;
          }
        }
      }
    }

    function tileDrainB(ox, oy, sx, sy) {
      for (let ly = 0; ly < T; ly++) {
        const dy = (ly + 0.5) * invT - 0.5;
        const dy2 = dy * dy;
        if (dy2 > 0.2025) continue;
        const gy = guardLut[ly];
        const aRow = (oy + ly) * ATLAS + ox;
        const nRow = (((ly << 1) + sy) & m1024) * S1024;
        for (let lx = 0; lx < T; lx++) {
          const dx = (lx + 0.5) * invT - 0.5;
          const r2 = dx * dx + dy2;
          if (r2 > 0.2025) continue;
          const r = Math.sqrt(r2);
          const gx = guardLut[lx];
          const g = gx < gy ? gx : gy;
          let t1 = (r - 0.41) * 28.5714;
          const alpha = (1.0 - (t1 <= 0.0 ? 0.0 : t1 >= 1.0 ? 1.0 : t1 * t1 * (3.0 - 2.0 * t1))) * g;
          let dr1 = r - 0.39; if (dr1 < 0.0) dr1 = -dr1;
          let dr2 = r - 0.25; if (dr2 < 0.0) dr2 = -dr2;
          let isSolid = dr1 < 0.032 || dr2 < 0.020 || r < 0.085;
          if (!isSolid) {
            const ang = Math.atan2(dy, dx);
            let sp = Math.sin(ang * 6.0); if (sp < 0.0) sp = -sp;
            isSolid = sp * r < 0.018;
          }
          const o = (aRow + lx) << 2;
          if (isSolid) {
            const hi = nHigh[nRow + (((lx << 1) + sx) & m1024)];
            const iron = 0.095 + hi * 0.042 + (dr1 < 0.015 ? 0.045 : 0.0);
            out[o] = (iron * 0.98) * 255.0;
            out[o + 1] = (iron * 1.00) * 255.0;
            out[o + 2] = (iron * 1.12) * 255.0;
            out[o + 3] = alpha * 252.0;
          } else {
            out[o] = 3; out[o + 1] = 4; out[o + 2] = 5;
            out[o + 3] = alpha * 246.0;
          }
        }
      }
    }

    function tileFallenLeaves(ox, oy, sx, sy) {
      for (let ly = 0; ly < T; ly++) {
        const v = (ly + 0.5) * invT;
        const dv = v - 0.5;
        const dv2 = dv * dv;
        if (dv2 >= 0.2209) continue;
        const v7 = v * 7.0;
        const cellY = v7 | 0;
        const cRow = cellY * 7;
        const gy = guardLut[ly];
        const aRow = (oy + ly) * ATLAS + ox;
        const nRow = (((ly << 1) + sy) & m1024) * S1024;
        for (let lx = 0; lx < T; lx++) {
          const u = (lx + 0.5) * invT;
          const du = u - 0.5;
          const r2 = du * du + dv2;
          if (r2 >= 0.2209) continue;
          const u7 = u * 7.0;
          const cellX = u7 | 0;
          const p = (cRow + cellX) * 5;
          if (leafProps[p] < 0.42) continue;
          const h2 = leafProps[p + 1], h3 = leafProps[p + 2], ca = leafProps[p + 3], sa = leafProps[p + 4];
          const lfx = (u7 - cellX) - (0.3 + h2 * 0.4);
          const lfy = (v7 - cellY) - (0.3 + h3 * 0.4);
          const rx = (lfx * ca - lfy * sa) * 3.5;
          const ry = (lfx * sa + lfy * ca) * 1.9;
          const ary = ry < 0.0 ? -ry : ry;
          let taper = 1.0 - (ary * 0.55 > 0.85 ? 0.85 : ary * 0.55);
          if (taper < 0.22) taper = 0.22;
          const qx = rx / taper;
          const d2 = qx * qx + ry * ry;
          if (d2 >= 0.85) continue;
          const d = Math.sqrt(d2);
          let tf = (Math.sqrt(r2) - 0.28) * 5.2632;
          const fade = 1.0 - (tf <= 0.0 ? 0.0 : tf >= 1.0 ? 1.0 : tf * tf * (3.0 - 2.0 * tf));
          const gx = guardLut[lx];
          const g = gx < gy ? gx : gy;
          let t1 = (d - 0.65) * 3.7037;
          const a = (1.0 - (t1 <= 0.0 ? 0.0 : t1 >= 1.0 ? 1.0 : t1 * t1 * (3.0 - 2.0 * t1))) * fade * g;
          const hi = nHigh[nRow + (((lx << 1) + sx) & m1024)];
          const vein = (rx > -0.09 && rx < 0.09) ? 0.80 : 1.0;
          const o = (aRow + lx) << 2;
          out[o] = (0.145 + h2 * 0.11 + hi * 0.03) * vein * 255.0;
          out[o + 1] = (0.055 + h3 * 0.05 + hi * 0.015) * vein * 255.0;
          out[o + 2] = (0.018 + hi * 0.010) * vein * 255.0;
          out[o + 3] = a * 235.0;
        }
      }
    }

    function tileRosePetals(ox, oy, sx, sy) {
      for (let ly = 0; ly < T; ly++) {
        const v = (ly + 0.5) * invT;
        const dv = v - 0.5;
        const dv2 = dv * dv;
        if (dv2 >= 0.2209) continue;
        const v6 = v * 6.0;
        const cellY = v6 | 0;
        const cRow = cellY * 6;
        const gy = guardLut[ly];
        const aRow = (oy + ly) * ATLAS + ox;
        for (let lx = 0; lx < T; lx++) {
          const u = (lx + 0.5) * invT;
          const du = u - 0.5;
          const r2 = du * du + dv2;
          if (r2 >= 0.2209) continue;
          const u6 = u * 6.0;
          const cellX = u6 | 0;
          const p = (cRow + cellX) * 5;
          if (petalProps[p] < 0.46) continue;
          const h2 = petalProps[p + 1], h3 = petalProps[p + 2], ca = petalProps[p + 3], sa = petalProps[p + 4];
          const lfx = (u6 - cellX) - (0.32 + h2 * 0.36);
          const lfy = (v6 - cellY) - (0.32 + h3 * 0.36);
          const rx = (lfx * ca - lfy * sa) * 3.1;
          const ry = (lfx * sa + lfy * ca) * 2.6;
          const rx2 = rx * rx * 5.0;
          const cleft = ry > 0.0 ? 0.22 * ry / (1.0 + rx2 + 0.5 * rx2 * rx2) : 0.0;
          const py2 = ry + cleft;
          let tt = (py2 + 0.85) * 0.83333;
          const taper = 0.55 + 0.55 * (tt <= 0.0 ? 0.0 : tt >= 1.0 ? 1.0 : tt * tt * (3.0 - 2.0 * tt));
          const qx = rx / taper;
          const d2 = qx * qx + py2 * py2;
          if (d2 >= 1.15) continue;
          const o = (aRow + lx) << 2;
          if (d2 >= 0.85) {
            out[o] = 188; out[o + 1] = 186; out[o + 2] = 196; out[o + 3] = 0;
            continue;
          }
          const d = Math.sqrt(d2);
          let tf = (Math.sqrt(r2) - 0.28) * 5.2632;
          const fade = 1.0 - (tf <= 0.0 ? 0.0 : tf >= 1.0 ? 1.0 : tf * tf * (3.0 - 2.0 * tf));
          const gx = guardLut[lx];
          const g = gx < gy ? gx : gy;
          let t1 = (d - 0.64) * 3.5714;
          const a = (1.0 - (t1 <= 0.0 ? 0.0 : t1 >= 1.0 ? 1.0 : t1 * t1 * (3.0 - 2.0 * t1))) * fade * g;
          const d6 = d * 0.6;
          const shade = 0.88 + 0.12 * (1.0 - (d6 > 1.0 ? 1.0 : d6));
          out[o] = (0.74 * shade) * 255.0;
          out[o + 1] = (0.73 * shade) * 255.0;
          out[o + 2] = (0.77 * shade) * 255.0;
          out[o + 3] = a * 235.0;
        }
      }
    }

    function tileSootScorch(ox, oy, sx, sy) {
      for (let ly = 0; ly < H; ly++) {
        const dy = ((ly + 0.5) * invH - 0.46) * 2.0;
        const dy2 = dy * dy;
        const gy = guardLutH[ly];
        const sRow = ly * H;
        const nRow = (((ly << 2) + sy) & m1024) * S1024;
        for (let lx = 0; lx < H; lx++) {
          const dx = ((lx + 0.5) * invH - 0.5) * 2.1;
          const r = Math.sqrt(dx * dx + dy2);
          const gx = guardLutH[lx];
          const g = gx < gy ? gx : gy;
          const nIdx = nRow + (((lx << 2) + sx) & m1024);
          const lo = nLow[nIdx], md = nMid[nIdx], hi = nHigh[nIdx], vt = nVert[nIdx];
          const plume = 0.58 + md * 0.28 + vt * 0.14;
          let t1 = (r + (lo - 0.5) * 0.36 - 0.22) * 1.5625;
          const a = (1.0 - (t1 <= 0.0 ? 0.0 : t1 >= 1.0 ? 1.0 : t1 * t1 * (3.0 - 2.0 * t1))) * plume * g;
          const o = (sRow + lx) << 2;
          softBuf[o] = (0.018 + hi * 0.015) * 255.0;
          softBuf[o + 1] = (0.018 + hi * 0.015) * 255.0;
          softBuf[o + 2] = (0.022 + hi * 0.016) * 255.0;
          softBuf[o + 3] = a * 230.0;
        }
      }
      blitSoft256To512(ox, oy);
    }

    function tileWetTracks(ox, oy, sx, sy) {
      for (let ly = 0; ly < H; ly++) {
        let av = (ly + 0.5) * invH - 0.5; if (av < 0.0) av = -av;
        let t1 = (av - 0.32) * 6.25;
        const fadeV = 1.0 - (t1 <= 0.0 ? 0.0 : t1 >= 1.0 ? 1.0 : t1 * t1 * (3.0 - 2.0 * t1));
        const gy = guardLutH[ly];
        const sRow = ly * H;
        const nRow = (((ly << 2) + sy) & m1024) * S1024;
        for (let lx = 0; lx < H; lx++) {
          const u = (lx + 0.5) * invH;
          const gx = guardLutH[lx];
          const g = gx < gy ? gx : gy;
          const nIdx = nRow + (((lx << 2) + sx) & m1024);
          const lo = nLow[nIdx], md = nMid[nIdx], hi = nHigh[nIdx];
          let dA = u - 0.34 + (lo - 0.5) * 0.03; if (dA < 0.0) dA = -dA;
          let dB = u - 0.66 + (lo - 0.5) * 0.03; if (dB < 0.0) dB = -dB;
          const dT = dA < dB ? dA : dB;
          let t2 = (dT - 0.035) * 16.6667;
          const a = (1.0 - (t2 <= 0.0 ? 0.0 : t2 >= 1.0 ? 1.0 : t2 * t2 * (3.0 - 2.0 * t2))) * fadeV * (0.55 + md * 0.45) * g;
          const o = (sRow + lx) << 2;
          softBuf[o] = (0.040 + hi * 0.016) * 255.0;
          softBuf[o + 1] = (0.044 + hi * 0.016) * 255.0;
          softBuf[o + 2] = (0.058 + hi * 0.020) * 255.0;
          softBuf[o + 3] = a * 208.0;
        }
      }
      blitSoft256To512(ox, oy);
    }

    tilePuddleA(0, 0, 0, 0);
    tilePuddleB(T, 0, 251, 179);
    tileWallGrimeA(T * 2, 0, 502, 358);
    tileWallGrimeB(T * 3, 0, 753, 537);
    tileMossA(0, T, 137, 293);
    tileMossB(T, T, 388, 472);
    tileCracksA(T * 2, T, 639, 651);
    tileCracksB(T * 3, T, 890, 830);
    tileWaterStainA(0, T * 2, 274, 586);
    tileWaterStainB(T, T * 2, 525, 765);
    tileDrainA(T * 2, T * 2, 776, 944);
    tileDrainB(T * 3, T * 2, 3, 99);
    tileFallenLeaves(0, T * 3, 411, 879);
    tileRosePetals(T, T * 3, 662, 34);
    tileSootScorch(T * 2, T * 3, 913, 213);
    tileWetTracks(T * 3, T * 3, 140, 392);

    return new Uint8Array(ab);
  }

  // ==========================================================================
  // STANDALONE 1: Sharp Multi-Stage Expanding Raindrop Wave Normals (256x256, REPEAT)
  // Round 7: ~2.2x crisper RMS-anchored XY slope amplitude with hyperbolic unit-normal
  // preservation (zero nz clipping) + 3-stage concentric ripple rings & crown dimples!
  // ==========================================================================
  function generateRainNormalMap(size) {
    const invS = 1.0 / size;
    const invTauLut = SIN_LEN / TAU;
    const rng = makeRng(7741);
    const DROP_COUNT = 28;
    const drops = new Array(DROP_COUNT);

    const gx = 7;
    const gy = 4;
    for (let i = 0; i < DROP_COUNT; i++) {
      const ix = i % gx;
      const iy = (i / gx) | 0;
      // 3 distinct physical lifecycle stages: 0=newborn impact crown, 1=mid-age multi-ring bullseye, 2=wide outer rings
      const stageRoll = (i * 5 + iy * 3) % 10;
      let stage, radius, sigma, k1, k2, k3, amp;
      if (stageRoll < 3) {
        stage = 0; // Newborn tight impact crown + concave splash dimple
        radius = 0.026 + rng() * 0.026;
        sigma = 0.015 + rng() * 0.008;
        k1 = 118.0 + rng() * 34.0;
        k2 = k1 * 1.94;
        k3 = k1 * 2.86;
        amp = 1.12 + rng() * 0.18;
      } else if (stageRoll < 7) {
        stage = 1; // Crisp mid-age expanding double/triple concentric rings
        radius = 0.058 + rng() * 0.056;
        sigma = 0.024 + rng() * 0.013;
        k1 = 76.0 + rng() * 28.0;
        k2 = k1 * 1.92;
        k3 = k1 * 2.84;
        amp = 0.94 + rng() * 0.22;
      } else {
        stage = 2; // Wide sweeping outer concentric capillary ripples
        radius = 0.122 + rng() * 0.068;
        sigma = 0.032 + rng() * 0.016;
        k1 = 56.0 + rng() * 22.0;
        k2 = k1 * 1.90;
        k3 = k1 * 2.80;
        amp = 0.64 + rng() * 0.20;
      }
      const cutoff = radius + sigma * 2.85;
      drops[i] = {
        cx: (ix + 0.14 + rng() * 0.72) / gx,
        cy: (iy + 0.14 + rng() * 0.72) / gy,
        stage,
        radius,
        invTwoSig2: 1.0 / (2.0 * sigma * sigma),
        cutoff2: cutoff * cutoff,
        k1,
        k2,
        k3,
        ph: rng() * TAU,
        amp
      };
    }

    const len = size * size;
    const heightBuf = new Float32Array(len);
    const gradX = new Float32Array(len);
    const gradY = new Float32Array(len);
    let maxAbs = 0.001;
    let gradSumSq = 0.0;
    let activeCount = 1;

    for (let y = 0; y < size; y++) {
      const v = y * invS;
      const rowOff = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * invS;
        let h = 0.0;
        let gxSum = 0.0;
        let gySum = 0.0;
        for (let i = 0; i < DROP_COUNT; i++) {
          const d = drops[i];
          let dx = u - d.cx;
          if (dx > 0.5) dx -= 1.0; else if (dx < -0.5) dx += 1.0;
          let dy = v - d.cy;
          if (dy > 0.5) dy -= 1.0; else if (dy < -0.5) dy += 1.0;
          const r2 = dx * dx + dy * dy;
          if (r2 > d.cutoff2) continue;
          const r = Math.sqrt(r2);
          const dr = r - d.radius;
          const env = Math.exp(-dr * dr * d.invTwoSig2);
          let core = 1.0;
          if (r < 0.014) {
            const tc = r * 71.4286;
            core = tc * tc * (3.0 - 2.0 * tc);
          }

          // Fast SIN_LUT for both sin and cos (cos(x) = sin(x + PI/2) -> +512)
          const i1 = ((dr * d.k1 + d.ph) * invTauLut + 1048576.0) | 0;
          const i2 = ((dr * d.k2 + d.ph * 1.43) * invTauLut + 1048576.0) | 0;
          const i3 = ((dr * d.k3 + d.ph * 1.97) * invTauLut + 1048576.0) | 0;
          const s1 = SIN_LUT[i1 & SIN_MASK];
          const c1 = SIN_LUT[(i1 + 512) & SIN_MASK];
          const s2 = SIN_LUT[i2 & SIN_MASK];
          const c2 = SIN_LUT[(i2 + 512) & SIN_MASK];
          const s3 = SIN_LUT[i3 & SIN_MASK];
          const c3 = SIN_LUT[(i3 + 512) & SIN_MASK];

          const wave = s1 * 0.68 + s2 * 0.24 + s3 * 0.08;
          const dWaveDr = c1 * d.k1 * 0.68 + c2 * d.k2 * 0.24 + c3 * d.k3 * 0.08;
          const dEnvDr = env * (-2.0 * dr * d.invTwoSig2);
          const wAmp = d.amp * core;
          h += wAmp * env * wave;
          let dHdr = wAmp * (dEnvDr * wave + env * dWaveDr);

          // Crisp newborn impact concave splash dimple + tight raised crown rim
          if (d.stage === 0 && r2 < 0.0018) {
            const cExp = Math.exp(-r2 * 2600.0);
            const cAmp = d.amp * 0.34;
            const ringTerm = 1.0 - r2 * 1900.0;
            h += cAmp * cExp * ringTerm;
            dHdr += cAmp * cExp * (-2.0 * r * (2600.0 * ringTerm + 1900.0));
          }
          if (r > 1e-4) {
            const invR = 1.0 / r;
            gxSum += dHdr * dx * invR;
            gySum += dHdr * dy * invR;
          }
        }
        const idx = rowOff + x;
        heightBuf[idx] = h;
        gradX[idx] = gxSum;
        gradY[idx] = gySum;
        const ah = h < 0.0 ? -h : h;
        if (ah > maxAbs) maxAbs = ah;
        const g2 = gxSum * gxSum + gySum * gySum;
        if (g2 > 1e-4) {
          gradSumSq += g2;
          activeCount++;
        }
      }
    }

    // RMS-anchored ~2.2x slope gain + smooth hyperbolic compression (strict unit normal, zero nz clipping!)
    const rmsGrad = Math.sqrt(gradSumSq / activeCount);
    const invMaxH = 0.46 / maxAbs;
    const slopeGain = 0.46 / (rmsGrad > 1e-4 ? rmsGrad : 1.0);
    const ab = new ArrayBuffer(len * 4);
    const out = new Uint8ClampedArray(ab);
    for (let i = 0; i < len; i++) {
      const sx = -gradX[i] * slopeGain;
      const sy = -gradY[i] * slopeGain;
      const g2 = sx * sx + sy * sy;
      const soft = g2 > 1e-6 ? 1.0 / Math.sqrt(1.0 + g2 * 0.24) : 1.0;
      const tx = sx * soft;
      const ty = sy * soft;
      const invLen = 1.0 / Math.sqrt(tx * tx + ty * ty + 1.0);
      const hv = 0.5 + heightBuf[i] * invMaxH;
      const o = i << 2;
      out[o] = (tx * invLen * 0.5 + 0.5) * 255.0;
      out[o + 1] = (ty * invLen * 0.5 + 0.5) * 255.0;
      out[o + 2] = (invLen * 0.5 + 0.5) * 255.0;
      out[o + 3] = (hv < 0.0 ? 0.0 : hv > 1.0 ? 1.0 : hv) * 255.0;
    }
    return new Uint8Array(ab);
  }

  // ==========================================================================
  // STANDALONE 2: Delicate Cupped Pearlescent White Rose Petal (256x256, CLAMP_TO_EDGE)
  // ==========================================================================
  function generateWhiteRosePetal(size) {
    const invS = 1.0 / (size - 1);
    const ab = new ArrayBuffer(size * size * 4);
    const out = new Uint8ClampedArray(ab);
    const petalNoise = makePeriodicFbm(size, 8821, { 4: 0.4, 8: 0.5, 16: 0.36, 32: 0.24, 64: 0.12 }, false);

    for (let y = 0; y < size; y++) {
      const py = y * invS * 2.0 - 1.0;
      const rowOff = y * size;
      const yNorm = y * invS;
      const borderY = smoothstep(0.0, 0.055, yNorm) * smoothstep(0.0, 0.055, 1.0 - yNorm);
      const asym = 0.034 * Math.sin(py * 2.4 + 0.55);
      const rufScale = 0.042 * smoothstep(-0.28, 0.76, py);
      const cleftY = 0.115 * smoothstep(0.14, 0.85, py);
      const rimY = smoothstep(0.02, 0.78, py) * 0.11;

      for (let x = 0; x < size; x++) {
        const px = x * invS * 2.0 - 1.0;
        const xNorm = x * invS;
        const idx = rowOff + x;
        const n = petalNoise[idx];

        const ruffling = (n - 0.5) * rufScale;
        const ex = px - asym;
        const cleft = cleftY * Math.exp(-(ex * ex) * 17.0);
        const ey = py + cleft + ruffling * 0.55;

        const tStem = smoothstep(-0.84, 0.22, ey);
        const scaleX = 0.21 + 0.60 * Math.pow(tStem, 0.68);
        const nx = ex / scaleX;
        const ny = (ey - 0.02) / 0.80;

        const dOval = Math.sqrt(nx * nx * (ey > 0.0 ? 0.93 : 1.08) + ny * ny);
        const sd = dOval - 1.0 + ruffling * 0.42;

        const borderGuard =
          smoothstep(0.0, 0.055, xNorm) *
          smoothstep(0.0, 0.055, 1.0 - xNorm) *
          borderY;
        const alphaCore = 1.0 - smoothstep(-0.075, 0.028, sd);
        const translucentEdge = 0.84 + 0.16 * (1.0 - smoothstep(-0.28, -0.02, sd));
        const alpha = alphaCore * translucentEdge * borderGuard;

        const vx = ex;
        const vy = py + 0.94;
        const ang = Math.atan2(vx, vy);
        const distStem = Math.sqrt(vx * vx + vy * vy);

        const v1 = 0.5 + 0.5 * Math.cos(ang * 26.0 + (n - 0.5) * 1.3);
        const v1_2 = v1 * v1;
        const vein1 = v1_2 * v1_2 * v1_2 * v1_2;

        const v2 = 0.5 + 0.5 * Math.cos(ang * 56.0 - distStem * 5.2 + n * 2.1);
        const v2_2 = v2 * v2;
        const v2_4 = v2_2 * v2_2;
        const vein2 = v2_4 * v2_4;

        const v3 = 0.5 + 0.5 * Math.cos(ang * 96.0 + distStem * 7.0 - n * 2.4);
        const v3_2 = v3 * v3;
        const vein3 = v3_2 * v3_2 * v3_2;

        const veinMask = smoothstep(0.14, 0.55, distStem) * (1.0 - smoothstep(1.36, 1.80, distStem));
        const veinStrength = (vein1 * 0.55 + vein2 * 0.30 + vein3 * 0.15) * veinMask;

        const d2c = dOval * dOval * 0.54;
        const cupShade = 0.85 + 0.15 * (d2c >= 1.0 ? 0.0 : 1.0 - d2c);
        const curledRim = smoothstep(-0.22, -0.02, sd) * rimY;
        const clawTint = Math.exp(-distStem * distStem * 5.4);
        const pearlSheen = 0.022 * Math.sin((px * 2.8 + py * 1.9 + n * 1.4));

        const r = (0.980 * cupShade + curledRim - veinStrength * 0.048 + pearlSheen * 0.4) * (1.0 - clawTint * 0.015);
        const g = (0.976 * cupShade + curledRim - veinStrength * 0.036 + pearlSheen * 0.6) * (1.0 - clawTint * 0.048);
        const b = (0.992 * cupShade + curledRim + veinStrength * 0.018 + pearlSheen) * (1.0 - clawTint * 0.135);

        const o = idx << 2;
        out[o] = r * 255.0;
        out[o + 1] = g * 255.0;
        out[o + 2] = b * 255.0;
        out[o + 3] = alpha * 255.0;
      }
    }

    return new Uint8Array(ab);
  }

  // ==========================================================================
  // STANDALONE 3: Wispy Turbulent FBM Rain-Curtain & Drifting Mist Puff (256x256)
  // Combines domain-warped billowing mist wisps + soft wind-swept rain-curtain filaments
  // ==========================================================================
  function generateMistCloudPuff(size) {
    const invS = 1.0 / (size - 1);
    const mask = size - 1;
    const ab = new ArrayBuffer(size * size * 4);
    const out = new Uint8ClampedArray(ab);

    const fbm1 = makePeriodicFbm(size, 9931, { 4: 1.0, 8: 0.78, 16: 0.52, 32: 0.30, 64: 0.16, 128: 0.08 }, false);
    const fbm2 = makePeriodicFbm(size, 9973, { 4: 0.65, 8: 0.85, 16: 0.60, 32: 0.34, 64: 0.18 }, false);
    const streakField = makeAnisoVertNoise(size, 9949);

    const lobes = [
      { cx: 0.00, cy: 0.00, invRx: 1.0 / 0.43, invRy: 1.0 / 0.41, w: 0.86 },
      { cx: -0.19, cy: -0.06, invRx: 1.0 / 0.32, invRy: 1.0 / 0.30, w: 0.74 },
      { cx: 0.20, cy: -0.03, invRx: 1.0 / 0.33, invRy: 1.0 / 0.31, w: 0.76 },
      { cx: -0.07, cy: 0.16, invRx: 1.0 / 0.31, invRy: 1.0 / 0.28, w: 0.70 },
      { cx: 0.13, cy: 0.14, invRx: 1.0 / 0.30, invRy: 1.0 / 0.27, w: 0.68 }
    ];

    for (let y = 0; y < size; y++) {
      const py = y * invS - 0.5;
      const py2 = py * py;
      const rowOff = y * size;
      for (let x = 0; x < size; x++) {
        const px = x * invS - 0.5;
        const idx = rowOff + x;

        const r2 = px * px + py2;
        if (r2 >= 0.2209) {
          const o = idx << 2;
          out[o] = 212;
          out[o + 1] = 224;
          out[o + 2] = 240;
          out[o + 3] = 0;
          continue;
        }

        const r = Math.sqrt(r2);
        let tf = (r - 0.20) * 3.7037;
        const outerFade = tf <= 0.0 ? 1.0 : 1.0 - tf * tf * (3.0 - 2.0 * tf);

        // Domain-warped wispy turbulent FBM
        const wx = ((fbm2[idx] - 0.5) * 28.0) | 0;
        const wy = ((fbm1[idx] - 0.5) * 28.0) | 0;
        const wIdx = ((y + wy) & mask) * size + ((x + wx) & mask);
        const n1 = fbm1[wIdx];
        const n2 = fbm2[idx];

        // Subtle wind-tilted rain-curtain filament modulation (slanted ~10 deg)
        const sX = ((x + ((y * 0.18) | 0) + (wx >> 1)) & mask);
        const curtain = streakField[rowOff + sX];

        let lobeSum = 0.0;
        for (let i = 0; i < 5; i++) {
          const lb = lobes[i];
          const dx = (px - lb.cx) * lb.invRx;
          const dy = (py - lb.cy) * lb.invRy;
          const d2 = dx * dx + dy * dy;
          if (d2 < 1.0) {
            const k = 1.0 - d2;
            lobeSum += lb.w * k * k;
          }
        }

        const wisp = 0.32 + 0.68 * (n1 * 0.52 + n2 * 0.26 + curtain * 0.22);
        let density = lobeSum * 0.68 * wisp * outerFade * outerFade;
        if (density < 0.0) density = 0.0; else if (density > 1.0) density = 1.0;
        const alpha = Math.sqrt(density) * 0.34 + density * 0.62;

        let tl = (py + (n1 - 0.5) * 0.26 + 0.34) * 1.51515;
        const topLight = tl <= 0.0 ? 0.0 : tl >= 1.0 ? 1.0 : tl * tl * (3.0 - 2.0 * tl);
        const cr = 0.74 + 0.20 * topLight + (n2 - 0.5) * 0.04;
        const cg = 0.80 + 0.16 * topLight + (n2 - 0.5) * 0.04;
        const cb = 0.90 + 0.10 * topLight + (n2 - 0.5) * 0.03;

        const o = idx << 2;
        out[o] = cr * 255.0;
        out[o + 1] = cg * 255.0;
        out[o + 2] = cb * 255.0;
        out[o + 3] = alpha * 255.0;
      }
    }

    return new Uint8Array(ab);
  }

  // ==========================================================================
  // WebGL2 Texture Upload Helpers
  // ==========================================================================
  function createTexture2DArray(gl, size, layers, anisoExt, maxAniso) {
    const levels = Math.floor(Math.log2(size)) + 1;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, size, size, layers);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (anisoExt && maxAniso > 1) {
      gl.texParameterf(gl.TEXTURE_2D_ARRAY, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
    }
    return tex;
  }

  function createTexture2D(gl, size, data, wrapMode, anisoExt, maxAniso, enableAniso) {
    const levels = Math.floor(Math.log2(size)) + 1;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, size, size);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapMode);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapMode);
    if (anisoExt && maxAniso > 1 && enableAniso) {
      gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
    }
    return tex;
  }

  // ==========================================================================
  // Round 10: Offline Embedded Photogrammetry Loader & Procedural Mask Blender
  // Reads window.NOCTURNE_PBR_ASSETS (data:image/jpeg;base64,...), decodes in
  // parallel, flips Y -> OpenGL UV (+v up, matching nor_gl +Y), converts
  // sRGB -> linear albedo, blends nocturnal puddle/wetness/moss/iron masks,
  // and patches albedoArray / normalArray / ormArray via gl.texSubImage3D.
  // ==========================================================================
  function loadDataUriImage(src) {
    return new Promise(function (resolve, reject) {
      if (typeof src !== 'string' || src.length < 32 || typeof Image === 'undefined') {
        reject(new Error('Invalid or unsupported image data URI'));
        return;
      }
      const img = new Image();
      img.decoding = 'async';
      img.onload = function () {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          resolve(img);
        } else {
          reject(new Error('Decoded image has zero dimensions'));
        }
      };
      img.onerror = function () {
        reject(new Error('Failed to decode embedded PBR JPEG'));
      };
      img.src = src;
    });
  }

  function readFlippedImagePixels(ctx, img, size) {
    ctx.setTransform(1, 0, 0, -1, 0, size);
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return ctx.getImageData(0, 0, size, size).data;
  }

  function compositeScannedLayer(layerIdx, S, albPx, norPx, ormPx, noise, albedoOut, normalOut, ormOut) {
    const total = S * S;
    const mask = S - 1;
    const invS = 1.0 / S;
    const sShift = Math.log2(S) | 0;
    const nLow = noise.nLow;
    const nMid = noise.nMid;
    const nHigh = noise.nHigh;
    const nVert = noise.nVert;

    // Optional per-layer precomputations
    const isL14 = layerIdx === 14;

    let strapHalfWLut = null;
    const studYs = isL14 ? [0.08, 0.22, 0.78, 0.92] : null;
    if (isL14) {
      strapHalfWLut = new Float32Array(S);
      for (let x = 0; x < S; x++) {
        const u = x * invS;
        let sw = 0.036;
        if (u > 0.72 && u < 0.86) sw = 0.036 + Math.sin(((u - 0.72) / 0.14) * Math.PI) * 0.022;
        else if (u >= 0.86) {
          sw = 0.036 * (1.0 - (u - 0.86) / 0.08);
          if (sw < 0.0) sw = 0.0;
        }
        strapHalfWLut[x] = sw;
      }
    }

    // Per-layer Scharr micro-relief & bevel edge-chipping normal sharpening gain (restores crisp sub-texel masonry/cobble/metal relief!)
    let scharrGain = 0.0;
    let chipMicroGain = 0.0;
    if (layerIdx === 0 || layerIdx === 1 || layerIdx === 2 || layerIdx === 16 || layerIdx === 28 || layerIdx === 29) {
      scharrGain = 0.0044;
      chipMicroGain = 0.42;
    } else if (layerIdx === 18 || layerIdx === 19 || layerIdx === 27 || layerIdx === 30) {
      scharrGain = 0.0028;
      chipMicroGain = 0.22;
    } else if (layerIdx === 6 || layerIdx === 8 || layerIdx === 20 || layerIdx === 25 || layerIdx === 26) {
      scharrGain = 0.0022;
      chipMicroGain = 0.14;
    }

    let y = 0, v = 0.0, yDn = 0, yC = 0, yUp = 0, lowWallWave = 0.0;
    let dStrap = 1.0, strapSign = 0.0, inStrapBand = false, inStudBand = false, studRowIdx = 0;

    for (let idx = 0; idx < total; idx++) {
      const x = idx & mask;
      if (x === 0) {
        y = idx >>> sShift;
        v = y * invS;
        yDn = ((y - 1) & mask) * S;
        yC = y * S;
        yUp = ((y + 1) & mask) * S;
        lowWallWave = SIN_LUT[((((v - 0.14) * SIN_LEN) | 0) + 512) & SIN_MASK] * 0.5 + 0.5;
        if (isL14) {
          const dyA = v - 0.22;
          const dyB = v - 0.78;
          const aA = dyA < 0.0 ? -dyA : dyA;
          const aB = dyB < 0.0 ? -dyB : dyB;
          if (aA < aB) {
            dStrap = aA;
            strapSign = dyA >= 0.0 ? 1.0 : -1.0;
          } else {
            dStrap = aB;
            strapSign = dyB >= 0.0 ? 1.0 : -1.0;
          }
          inStrapBand = dStrap < 0.074;
          let nearStudY = 1.0;
          studRowIdx = 0;
          for (let sr = 0; sr < 4; sr++) {
            let d = v - studYs[sr];
            if (d < 0.0) d = -d;
            if (d < nearStudY) {
              nearStudY = d;
              studRowIdx = sr;
            }
          }
          inStudBand = nearStudY < 0.022;
        }
      }

      const o = idx << 2;
      let ar = SRGB_TO_LIN_F32[albPx[o]];
      let ag = SRGB_TO_LIN_F32[albPx[o + 1]];
      let ab = SRGB_TO_LIN_F32[albPx[o + 2]];

      let nxB = norPx[o];
      let nyB = norPx[o + 1];
      let nzB = norPx[o + 2];
      if (nzB < 134) nzB = 134;

      let ao = ormPx[o] * 0.0039215686;
      let rough = ormPx[o + 1] * 0.0039215686;
      let h = ormPx[o + 2] * 0.0039215686;
      let metal = 0.0;
      let puddle = 0.0;

      const lo = nLow[idx];
      const md = nMid[idx];
      const hi = nHigh[idx];
      const vt = nVert[idx];

      // 3x3 isotropic Scharr height micro-relief + multi-octave bevel edge-chipping normal sharpener
      if (scharrGain > 0.0) {
        const xL = (x - 1) & mask;
        const xR = (x + 1) & mask;
        const hTL = ormPx[((yUp + xL) << 2) + 2], hTC = ormPx[((yUp + x) << 2) + 2], hTR = ormPx[((yUp + xR) << 2) + 2];
        const hML = ormPx[((yC + xL) << 2) + 2],                                     hMR = ormPx[((yC + xR) << 2) + 2];
        const hBL = ormPx[((yDn + xL) << 2) + 2], hBC = ormPx[((yDn + x) << 2) + 2], hBR = ormPx[((yDn + xR) << 2) + 2];

        let dHx = ((hTL - hTR) * 3.0 + (hML - hMR) * 10.0 + (hBL - hBR) * 3.0) * scharrGain;
        let dHy = ((hBL - hTL) * 3.0 + (hBC - hTC) * 10.0 + (hBR - hTR) * 3.0) * scharrGain;

        // Multi-octave bevel edge-chipping relief concentrated along masonry/cobble bevel transitions (h in [0.15..0.68])
        if (chipMicroGain > 0.0 && h > 0.14 && h < 0.72) {
          const bevelBand = (h < 0.43 ? (h - 0.14) : (0.72 - h)) * 3.448;
          const chipAmp = chipMicroGain * bevelBand * (0.45 + 0.55 * md);
          dHx += ((nHigh[yC + xL] - nHigh[yC + xR]) + (nMid[yC + xL] - nMid[yC + xR]) * 0.65) * chipAmp;
          dHy += ((nHigh[yDn + x] - nHigh[yUp + x]) + (nMid[yDn + x] - nMid[yUp + x]) * 0.65) * chipAmp;
        }

        const sNx = (nxB - 128.0) * 0.007843137 + dHx;
        const sNy = (nyB - 128.0) * 0.007843137 + dHy;
        const sNz = (nzB - 128.0) * 0.007843137;
        const invN = 127.5 / Math.sqrt(sNx * sNx + sNy * sNy + sNz * sNz + 1e-6);
        nxB = sNx * invN + 128.0;
        nyB = sNy * invN + 128.0;
        nzB = sNz * invN + 128.0;
        if (nzB < 134.0) nzB = 134.0;
      }

      if (layerIdx === 0) {
        // L0: Wet Belgian-block cobblestones — glossy rain-slicked basalt crowns + deep mortar AO cavities + mirror joint puddles!
        const wetDark = 0.76 - (1.0 - h) * 0.17;
        ar *= wetDark * 0.96;
        ag *= wetDark * 0.99;
        ab *= wetDark * 1.05;

        let tj = (0.45 - h) * 3.125;
        const jointPool = tj <= 0.0 ? 0.0 : tj >= 1.0 ? 1.0 : tj * tj * (3.0 - 2.0 * tj);
        let tr = (lo * 0.68 + md * 0.32 - 0.33) * 2.9412;
        const rutBasin = tr <= 0.0 ? 0.0 : tr >= 1.0 ? 1.0 : tr * tr * (3.0 - 2.0 * tr);
        let ts = (0.60 - h) * 2.8571;
        const shallowPool = (ts <= 0.0 ? 0.0 : ts >= 1.0 ? 1.0 : ts * ts * (3.0 - 2.0 * ts)) * rutBasin;
        puddle = jointPool * 0.94;
        if (shallowPool * 0.97 > puddle) puddle = shallowPool * 0.97;
        if (h > 0.64) puddle *= (1.0 - (h - 0.64) * 2.7778);
        if (puddle < 0.0) puddle = 0.0; else if (puddle > 0.98) puddle = 0.98;

        // Deep mortar/grout AO cavities (0.07..0.18 in recessed joints) while keeping raised crowns clean
        const jointCav = h < 0.38 ? (0.38 - h) * 2.6316 : 0.0;
        ao = ao * (1.0 - jointCav * 0.74);
        if (ao < 0.07) ao = 0.07;
        // Glossy rain-slicked stone crowns (0.18..0.32) vs grit flanks (0.46..0.78) vs pooled water joints (0.05..0.10)
        const crownPolish = h > 0.58 ? (h - 0.58) * 1.15 : 0.0;
        rough = rough * (0.76 - crownPolish * 0.34) + jointCav * 0.22;
        rough = rough + (0.055 - rough) * (puddle * 0.72);
        if (rough < 0.055) rough = 0.055; else if (rough > 0.88) rough = 0.88;
      } else if (layerIdx === 1) {
        // L1: Gothic ashlar limestone — deep mortar AO cavities, rainwater runoff streaks & wet-vs-dry roughness contrast!
        let trs = (vt * 0.76 + lo * 0.24 - 0.44) * 2.55;
        const runoff = trs <= 0.0 ? 0.0 : trs >= 1.0 ? 1.0 : trs * trs * (3.0 - 2.0 * trs);
        let trd = (lowWallWave * 0.68 + lo * 0.22 + vt * 0.16 - 0.48) * 2.3;
        const risingDamp = trd <= 0.0 ? 0.0 : trd >= 1.0 ? 1.0 : trd * trd * (3.0 - 2.0 * trd);
        const wetDark = (1.0 - runoff * 0.20) * (1.0 - risingDamp * 0.22);
        ar *= 0.90 * wetDark;
        ag *= 0.88 * wetDark * (1.0 + risingDamp * 0.03);
        ab *= 0.84 * wetDark * (1.0 + runoff * 0.04);
        const creviceMoss = (h < 0.26 && lo > 0.58) ? (0.26 - h) * 3.846 * (lo - 0.58) * 2.38 : 0.0;
        if (creviceMoss > 0.01) {
          const cm = creviceMoss > 0.30 ? 0.30 : creviceMoss;
          ar += (0.052 - ar) * cm;
          ag += (0.092 - ag) * cm;
          ab += (0.045 - ab) * cm;
        }
        const mortarCav = h < 0.30 ? (0.30 - h) * 3.333 : 0.0;
        ao = (0.22 + ao * 0.78) * (1.0 - mortarCav * 0.68) * (1.0 - runoff * 0.12);
        if (ao < 0.09) ao = 0.09;
        // Glossy wet runoff streaks (0.24..0.36) vs rough dry under-arch limestone (0.68..0.92)
        rough = rough * 0.94 - runoff * 0.38 - risingDamp * 0.24 + mortarCav * 0.16;
        if (rough < 0.24) rough = 0.24; else if (rough > 0.92) rough = 0.92;
        puddle = (1.0 - h) * 0.20 + runoff * 0.34 + risingDamp * 0.18;
        if (puddle > 0.52) puddle = 0.52;
      } else if (layerIdx === 2) {
        // L2: Mossy roof tiles — deep tile-overlap AO cavities, rain-slicked tile ridges & velvety emerald moss!
        let trs = (vt * 0.74 + lo * 0.26 - 0.42) * 2.55;
        const runoff = trs <= 0.0 ? 0.0 : trs >= 1.0 ? 1.0 : trs * trs * (3.0 - 2.0 * trs);
        const wetShade = 1.0 - runoff * 0.18;
        ar *= 0.88 * wetShade;
        ag *= 0.82 * wetShade;
        ab *= 0.76 * wetShade * (1.0 + runoff * 0.04);
        let tm = (0.50 - h) * 2.6316;
        const trough = tm <= 0.0 ? 0.0 : tm >= 1.0 ? 1.0 : tm * tm * (3.0 - 2.0 * tm);
        let mp = (lo * 0.62 + md * 0.38 - 0.36) * 2.6316;
        const mossPatch = mp <= 0.0 ? 0.0 : mp >= 1.0 ? 1.0 : mp * mp * (3.0 - 2.0 * mp);
        const mossW = trough * (0.20 + 0.50 * mossPatch);
        if (mossW > 0.01) {
          ar += (0.040 - ar) * mossW;
          ag += (0.092 - ag) * mossW;
          ab += (0.034 - ab) * mossW;
        }
        ao = (0.18 + ao * 0.82) * (1.0 - trough * 0.48);
        if (ao < 0.10) ao = 0.10;
        // Rain-slicked tile crowns (0.22..0.38) vs matte emerald moss cushions (0.86..0.94)
        const crownGloss = (1.0 - trough) * (0.16 + runoff * 0.24);
        rough = rough * 0.88 - crownGloss;
        rough = rough + (0.90 - rough) * (mossW * 0.85);
        if (rough < 0.22) rough = 0.22; else if (rough > 0.94) rough = 0.94;
        puddle = (trough * 0.42 + runoff * 0.26) * (1.0 - mossW * 0.75);
        if (puddle > 0.56) puddle = 0.56;
      } else if (layerIdx === 4) {
        // L4: Forged dark wrought iron & lacquered ebony — preserve render_engine isWroughtIron split!
        const luma = ar * 0.299 + ag * 0.587 + ab * 0.114;
        ar = (luma * 0.68 + ar * 0.32) * 0.38;
        ag = (luma * 0.68 + ag * 0.32) * 0.39;
        ab = (luma * 0.68 + ab * 0.32) * 0.42;
        nxB = 128 + ((nxB - 128) * 0.56);
        nyB = 128 + ((nyB - 128) * 0.56);
        if (nzB < 185) nzB = 185;
        h = 0.40 + h * 0.20;
        if (ao < 0.55) ao = 0.55;
        // Strict [0.062, 0.144] so wrought iron maps to [0.32..0.54] and piano stays glassy [0.06..0.13]!
        rough = 0.062 + rough * 0.082;
        metal = 0.0;
        puddle = 0.0;
      } else if (layerIdx === 6) {
        // L6: Weathered European timber planks & interior walnut wainscoting — DRY
        ar *= 0.88;
        ag *= 0.84;
        ab *= 0.80;
        ao = 0.36 + ao * 0.64;
        rough = 0.74 + (rough - 0.5) * 0.36;
        if (rough < 0.74) rough = 0.74; else if (rough > 0.95) rough = 0.95;
        puddle = 0.0;
      } else if (layerIdx === 7) {
        // L7: Tailored charcoal wool herringbone overcoat — strictly soft POM height [120..136], DRY
        ar *= 0.46;
        ag *= 0.46;
        ab *= 0.49;
        nxB = 128 + ((nxB - 128) * 0.72);
        nyB = 128 + ((nyB - 128) * 0.72);
        if (nzB < 190) nzB = 190;
        h = 0.471 + h * 0.062;
        if (ao < 0.45) ao = 0.45;
        rough = 0.68 + rough * 0.22;
        if (rough < 0.66) rough = 0.66; else if (rough > 0.90) rough = 0.90;
        puddle = 0.0;
      } else if (layerIdx === 8) {
        // L8: Interior herringbone oak parquet — warm candlelit satin walnut-oak contrast, DRY
        ar *= 0.84;
        ag *= 0.78;
        ab *= 0.69;
        h = 0.34 + h * 0.32;
        ao = 0.54 + ao * 0.46;
        rough = 0.23 + rough * 1.15 + (1.0 - ao) * 0.40;
        if (rough < 0.22) rough = 0.22; else if (rough > 0.74) rough = 0.74;
        puddle = 0.0;
      } else if (layerIdx === 9) {
        // L9 (Round 13): Pure crisp 1024x1024 Venetian marmorino lime plaster (ZERO diamond/dot overlay!)
        // Warm neutral antique parchment-ivory so interiors.js tints every room cleanly without mud!
        ar *= 1.18;
        ag *= 1.14;
        ab *= 1.06;
        h = 0.36 + h * 0.28;
        ao = 0.78 + ao * 0.22;
        rough = 0.66 + rough * 0.24;
        if (rough < 0.64) rough = 0.64; else if (rough > 0.88) rough = 0.88;
        metal = 0.0;
        puddle = 0.0;
      } else if (layerIdx === 10) {
        // L10 (Round 13 NEW): Plush Venetian velvet drapery, rugs & upholstery — neutral-warm tintable!
        const luma = ar * 0.299 + ag * 0.587 + ab * 0.114;
        const baseV = luma * 0.85;
        ar = (baseV + ar * 0.15) * 2.10;
        ag = (baseV + ag * 0.15) * 2.04;
        ab = (baseV + ab * 0.15) * 1.98;
        if (ar > 0.78) ar = 0.78;
        if (ag > 0.76) ag = 0.76;
        if (ab > 0.74) ab = 0.74;
        h = 0.42 + h * 0.16;
        ao = 0.62 + ao * 0.38;
        rough = 0.66 + rough * 0.22;
        if (rough < 0.64) rough = 0.64; else if (rough > 0.88) rough = 0.88;
        metal = 0.0;
        puddle = 0.0;
      } else if (layerIdx === 12) {
        // L12 (Round 13 NEW): Checkered veined European marble floor (floor_tiles_06) — polished DRY interior!
        ar = (ar - 0.16) * 1.14 + 0.16;
        ag = (ag - 0.16) * 1.14 + 0.16;
        ab = (ab - 0.16) * 1.14 + 0.16;
        if (ar < 0.025) ar = 0.025; else if (ar > 0.86) ar = 0.86;
        if (ag < 0.025) ag = 0.025; else if (ag > 0.86) ag = 0.86;
        if (ab < 0.025) ab = 0.025; else if (ab > 0.86) ab = 0.86;
        h = 0.30 + h * 0.40;
        ao = 0.74 + ao * 0.26;
        // Glossy polished marble slabs (0.11..0.24) vs recessed matte grout seams
        rough = 0.10 + rough * 0.24 + (1.0 - ao) * 0.45;
        if (rough < 0.10) rough = 0.10; else if (rough > 0.38) rough = 0.38;
        metal = 0.0;
        puddle = 0.0;
      } else if (layerIdx === 14) {
        // L14: Scanned aged dark oak vertical planks + procedural forged wrought-iron hinge straps & 4-faceted clout studs!
        ar *= 0.80;
        ag *= 0.77;
        ab *= 0.74;
        ao = 0.36 + ao * 0.64;
        rough = 0.44 + rough * 0.40;
        if (rough < 0.42) rough = 0.42; else if (rough > 0.88) rough = 0.88;
        puddle = 0.0;

        if (inStrapBand) {
          const strapHalfW = strapHalfWLut[x];
          if (dStrap < strapHalfW + 0.014 && strapHalfW > 0.002) {
            const edgeD = strapHalfW - dStrap;
            let ts = (edgeD + 0.005) * 100.0;
            const strapMask = ts <= 0.0 ? 0.0 : ts >= 1.0 ? 1.0 : ts * ts * (3.0 - 2.0 * ts);
            if (strapMask > 0.0) {
              let tsb = edgeD * 111.1111;
              const sb = tsb <= 0.0 ? 0.0 : tsb >= 1.0 ? 1.0 : tsb * tsb * (3.0 - 2.0 * tsb);
              const anvilPeen = md < 0.45 ? (0.45 - md) * 0.14 : 0.0;
              const rimBead = (edgeD > 0.004 && edgeD < 0.011) ? 0.035 : 0.0;
              const ironH = 0.78 + sb * 0.12 + rimBead - anvilPeen * 0.5;
              const rustEdge = (1.0 - sb) * 0.38 + (lo > 0.64 ? (lo - 0.64) * 0.46 : 0.0);
              const ironBase = 0.072 + hi * 0.032 + rimBead * 0.9 + (md - 0.5) * 0.022;
              h = h + (ironH - h) * strapMask;
              ar = ar + ((ironBase * 0.96 + rustEdge * 0.075) - ar) * strapMask;
              ag = ag + ((ironBase * 0.98 + rustEdge * 0.028) - ag) * strapMask;
              ab = ab + ((ironBase * 1.12) - ab) * strapMask;
              ao = ao + ((0.54 + sb * 0.38 - anvilPeen * 0.8) - ao) * strapMask;
              rough = rough + ((0.32 + md * 0.18 + rustEdge * 0.26 + anvilPeen * 0.7) - rough) * strapMask;
              metal = metal + ((0.90 - rustEdge * 0.30) - metal) * strapMask;
              const bevelSlope = (1.0 - sb) * strapSign * 0.65;
              const pNx = (hi - 0.5) * 0.24;
              const pNy = bevelSlope + (md - 0.5) * 0.22;
              const invL = 127.5 / Math.sqrt(pNx * pNx + pNy * pNy + 1.0);
              const iNx = pNx * invL + 128.0;
              const iNy = pNy * invL + 128.0;
              const iNz = invL + 128.0;
              nxB = nxB + (iNx - nxB) * strapMask;
              nyB = nyB + (iNy - nyB) * strapMask;
              nzB = nzB + (iNz - nzB) * strapMask;
            } else {
              let tsh = (-edgeD) * 71.4286;
              const sh = 0.56 + 0.44 * (tsh <= 0.0 ? 0.0 : tsh >= 1.0 ? 1.0 : tsh * tsh * (3.0 - 2.0 * tsh));
              ao *= sh; ar *= sh; ag *= sh; ab *= sh;
            }
          }
        }

        if (inStudBand) {
          const PLANKS = 6;
          const pu = x * invS * PLANKS;
          const fu = pu - (pu | 0);
          const sdx = (fu - 0.5) / PLANKS;
          const sdy = v - studYs[studRowIdx];
          const sr2 = sdx * sdx + sdy * sdy;
          const rad = 0.0145;
          if (sr2 < rad * rad) {
            const dome = Math.sqrt(1.0 - sr2 / (rad * rad));
            let adx = sdx < 0.0 ? -sdx : sdx;
            let ady = sdy < 0.0 ? -sdy : sdy;
            const pyramid = 1.0 - (adx + ady) / (rad * 1.35);
            const studShape = dome * 0.65 + (pyramid > 0.0 ? pyramid : 0.0) * 0.35;
            const stBase = 0.074 + studShape * 0.062 + hi * 0.022;
            h = 0.84 + studShape * 0.16;
            ar = stBase * 0.95;
            ag = stBase * 0.98;
            ab = stBase * 1.12;
            ao = 0.54 + studShape * 0.46;
            rough = 0.28 + (1.0 - studShape) * 0.24;
            metal = 0.92;
            const sNx = (sdx / rad) * 0.85;
            const sNy = (sdy / rad) * 0.85;
            const invSL = 127.5 / Math.sqrt(sNx * sNx + sNy * sNy + 0.65);
            nxB = sNx * invSL + 128.0;
            nyB = sNy * invSL + 128.0;
            nzB = 0.806 * invSL + 128.0;
          } else if (sr2 < (rad + 0.0065) * (rad + 0.0065)) {
            ao *= 0.56;
          }
        }
      } else if (layerIdx === 15) {
        // L15 (Round 13 NEW): Interior architectural ceiling & cornice plaster (white_plaster_02) — DRY!
        ar *= 1.24;
        ag *= 1.22;
        ab *= 1.18;
        if (ar > 0.86) ar = 0.86;
        if (ag > 0.85) ag = 0.85;
        if (ab > 0.82) ab = 0.82;
        h = 0.38 + h * 0.24;
        ao = 0.82 + ao * 0.18;
        rough = 0.70 + rough * 0.22;
        if (rough < 0.70) rough = 0.70; else if (rough > 0.92) rough = 0.92;
        metal = 0.0;
        puddle = 0.0;
      } else if (layerIdx === 16) {
        // L16: Weathered terracotta clay brick — deep mortar AO cavities, rainwater runoff streaks & wet/dry roughness contrast!
        let trs = (vt * 0.76 + lo * 0.24 - 0.44) * 2.55;
        const runoff = trs <= 0.0 ? 0.0 : trs >= 1.0 ? 1.0 : trs * trs * (3.0 - 2.0 * trs);
        let trd = (lowWallWave * 0.66 + lo * 0.22 + vt * 0.16 - 0.48) * 2.3;
        const risingDamp = trd <= 0.0 ? 0.0 : trd >= 1.0 ? 1.0 : trd * trd * (3.0 - 2.0 * trd);
        const wetDark = (1.0 - runoff * 0.24) * (1.0 - risingDamp * 0.22);
        ar *= 0.92 * wetDark;
        ag *= 0.86 * wetDark;
        ab *= 0.80 * wetDark * (1.0 + runoff * 0.04);
        const mortarCav = h < 0.34 ? (0.34 - h) * 2.941 : 0.0;
        ao = (0.18 + ao * 0.82) * (1.0 - mortarCav * 0.68) * (1.0 - runoff * 0.14);
        if (ao < 0.08) ao = 0.08;
        rough = rough * 0.94 - runoff * 0.44 - risingDamp * 0.22 + mortarCav * 0.16;
        if (rough < 0.22) rough = 0.22; else if (rough > 0.94) rough = 0.94;
        puddle = (1.0 - h) * 0.22 + runoff * 0.38 + risingDamp * 0.18;
        if (puddle > 0.54) puddle = 0.54;
      } else if (layerIdx === 17) {
        // L17: Autumn park earth & fallen leaves — damp nocturnal/dusk ground
        ar *= 0.78;
        ag *= 0.76;
        ab *= 0.76;
        ao = 0.22 + ao * 0.78;
        rough = rough * 0.90;
        if (rough < 0.46) rough = 0.46; else if (rough > 0.96) rough = 0.96;
        puddle = (1.0 - h) * 0.42;
        if (puddle > 0.48) puddle = 0.48;
      } else if (layerIdx === 18) {
        // L18: Gnarled Gothic tree bark — DRY furrowed bark with deep fissure AO
        ar *= 0.84;
        ag *= 0.82;
        ab *= 0.79;
        ao = 0.18 + ao * 0.82;
        rough = 0.76 + (rough - 0.5) * 0.36;
        if (rough < 0.74) rough = 0.74; else if (rough > 0.96) rough = 0.96;
        puddle = 0.0;
      } else if (layerIdx === 19) {
        // L19: Peeling intonaco lime plaster — crisp spall lip AO & vertical rainwater runoff streaks!
        let trs = (vt * 0.76 + lo * 0.24 - 0.45) * 2.55;
        const runoff = trs <= 0.0 ? 0.0 : trs >= 1.0 ? 1.0 : trs * trs * (3.0 - 2.0 * trs);
        const wetDark = 1.0 - runoff * 0.20;
        ar *= 0.94 * wetDark;
        ag *= 0.88 * wetDark;
        ab *= 0.79 * wetDark * (1.0 + runoff * 0.04);
        const spallCav = h < 0.32 ? (0.32 - h) * 3.125 : 0.0;
        ao = (0.28 + ao * 0.72) * (1.0 - spallCav * 0.48) * (1.0 - runoff * 0.12);
        if (ao < 0.14) ao = 0.14;
        rough = rough * 0.94 - runoff * 0.36 + spallCav * 0.12;
        if (rough < 0.28) rough = 0.28; else if (rough > 0.94) rough = 0.94;
        puddle = (1.0 - h) * 0.20 + runoff * 0.36;
        if (puddle > 0.48) puddle = 0.48;
      } else if (layerIdx === 20) {
        // L20: Patinated verdigris copper domes — true metallic bronze standing-seam ribs vs chalky malachite patina
        const u8 = x * invS * 8.0;
        const fu8 = u8 - (u8 | 0);
        const distRib = fu8 < 0.5 ? fu8 : 1.0 - fu8;
        const rib = distRib < 0.06 ? (1.0 - distRib * 16.6667) : 0.0;
        const ribSlope = distRib < 0.06 ? (fu8 < 0.5 ? 1.0 : -1.0) * (1.0 - distRib * 16.6667) * 52.0 : 0.0;
        let trs = (vt * 0.76 + lo * 0.24 - 0.42) * 2.55;
        const washStreak = trs <= 0.0 ? 0.0 : trs >= 1.0 ? 1.0 : trs * trs * (3.0 - 2.0 * trs);
        ar = ar * 0.82 * (1.0 + rib * 0.22) * (1.0 - washStreak * 0.14);
        ag = ag * 1.08 * (1.0 + rib * 0.16) * (1.0 - washStreak * 0.12);
        ab = ab * 1.02 * (1.0 + rib * 0.14) * (1.0 - washStreak * 0.10);
        nxB = nxB + ribSlope;
        if (nxB < 16) nxB = 16; else if (nxB > 240) nxB = 240;
        const seamCav = (distRib >= 0.06 && distRib < 0.12) ? (0.12 - distRib) * 16.6667 : 0.0;
        h = 0.34 + h * 0.36 + rib * 0.30;
        ao = (0.34 + ao * 0.66) * (1.0 - seamCav * 0.48);
        if (ao < 0.14) ao = 0.14;
        metal = 0.84 - rough * 0.76 + rib * 0.26 + washStreak * 0.18;
        if (metal < 0.08) metal = 0.08; else if (metal > 0.94) metal = 0.94;
        rough = 0.18 + rough * 0.62 - rib * 0.16 - washStreak * 0.14;
        if (rough < 0.15) rough = 0.15; else if (rough > 0.84) rough = 0.84;
        puddle = (1.0 - rib) * 0.20 + washStreak * 0.22;
        if (puddle > 0.42) puddle = 0.42;
      } else if (layerIdx === 24) {
        // L24: Weathered Oiled Leather — supple dark satin grain, DRY
        ar *= 0.90;
        ag *= 0.88;
        ab *= 0.85;
        ao = 0.36 + ao * 0.64;
        rough = 0.24 + rough * 0.40;
        if (rough < 0.22) rough = 0.22; else if (rough > 0.62) rough = 0.62;
        metal = 0.0;
        puddle = 0.0;
      } else if (layerIdx === 25) {
        // L25: Tarnished Antique Brass — true metallic burnished brass highs + deep sulfided oxide crevices, DRY
        const crest = h > 0.50 ? (h - 0.50) * 2.0 : 0.0;
        const crevice = h < 0.38 ? (0.38 - h) * 2.6316 : 0.0;
        ao = (0.34 + ao * 0.66) * (1.0 - crevice * 0.42);
        if (ao < 0.20) ao = 0.20;
        rough = 0.11 + rough * 0.44 - crest * 0.12 + crevice * 0.18;
        if (rough < 0.11) rough = 0.11; else if (rough > 0.54) rough = 0.54;
        metal = 0.96 - rough * 0.42 + crest * 0.06;
        if (metal < 0.64) metal = 0.64; else if (metal > 0.97) metal = 0.97;
        puddle = 0.0;
      } else if (layerIdx === 26) {
        // L26: Forged Dark Iron / Gondola Lacquer — true metallic wet-iron sheen & deep obsidian lacquer, DRY
        const crest = h > 0.50 ? (h - 0.50) * 2.0 : 0.0;
        const forgePit = h < 0.36 ? (0.36 - h) * 2.7778 : 0.0;
        ar *= 0.70;
        ag *= 0.73;
        ab *= 0.78;
        ao = (0.36 + ao * 0.64) * (1.0 - forgePit * 0.40);
        if (ao < 0.24) ao = 0.24;
        rough = 0.10 + rough * 0.44 - crest * 0.10 + forgePit * 0.16;
        if (rough < 0.10) rough = 0.10; else if (rough > 0.52) rough = 0.52;
        metal = 0.94 - rough * 0.42 + crest * 0.05;
        if (metal < 0.60) metal = 0.60; else if (metal > 0.95) metal = 0.95;
        puddle = 0.0;
      } else if (layerIdx === 27) {
        // L27: Terrazzo & Carved Stone — honed mineral aggregate gloss vs carved recess AO
        ar *= 0.94;
        ag *= 0.92;
        ab *= 0.89;
        const cav = h < 0.32 ? (0.32 - h) * 3.125 : 0.0;
        ao = (0.38 + ao * 0.62) * (1.0 - cav * 0.45);
        rough = 0.18 + rough * 0.56 + cav * 0.14;
        if (rough < 0.18) rough = 0.18; else if (rough > 0.74) rough = 0.74;
        metal = 0.0;
        puddle = (1.0 - h) * 0.26;
        if (puddle > 0.36) puddle = 0.36;
      } else if (layerIdx === 28) {
        // L28: Mossy Wet Alley Cobblestones — deep grout AO cavities, glossy wet stone crowns & pooled crevice water
        ar *= 0.75;
        ag *= 0.82;
        ab *= 0.80;
        const jointCav = h < 0.38 ? (0.38 - h) * 2.6316 : 0.0;
        ao = (0.20 + ao * 0.80) * (1.0 - jointCav * 0.72);
        if (ao < 0.07) ao = 0.07;
        puddle = (1.0 - h) * 0.88;
        if (h > 0.64) puddle *= (1.0 - (h - 0.64) * 2.7778);
        if (puddle < 0.0) puddle = 0.0; else if (puddle > 0.95) puddle = 0.95;
        const crownGloss = h > 0.58 ? (h - 0.58) * 0.95 : 0.0;
        rough = rough * (0.78 - crownGloss * 0.32) + jointCav * 0.18;
        rough = rough + (0.055 - rough) * (puddle * 0.74);
        if (rough < 0.055) rough = 0.055; else if (rough > 0.88) rough = 0.88;
        metal = 0.0;
      } else if (layerIdx === 29) {
        // L29: Carved Weathered Istrian Ashlar Stone — deep mortar joint AO, rainwater runoff streaks & wet/dry roughness
        let trs = (vt * 0.76 + lo * 0.24 - 0.44) * 2.55;
        const runoff = trs <= 0.0 ? 0.0 : trs >= 1.0 ? 1.0 : trs * trs * (3.0 - 2.0 * trs);
        const wetDark = 1.0 - runoff * 0.20;
        ar *= 0.92 * wetDark;
        ag *= 0.90 * wetDark;
        ab *= 0.86 * wetDark * (1.0 + runoff * 0.04);
        const mortarCav = h < 0.32 ? (0.32 - h) * 3.125 : 0.0;
        ao = (0.24 + ao * 0.76) * (1.0 - mortarCav * 0.68) * (1.0 - runoff * 0.12);
        if (ao < 0.09) ao = 0.09;
        rough = rough * 0.94 - runoff * 0.38 + mortarCav * 0.16;
        if (rough < 0.24) rough = 0.24; else if (rough > 0.92) rough = 0.92;
        metal = 0.0;
        puddle = (1.0 - h) * 0.24 + runoff * 0.34;
        if (puddle > 0.50) puddle = 0.50;
      } else if (layerIdx === 30) {
        // L30: Weathered Teal-Blue Intonaco Plaster — crack AO cavities & vertical rainwater runoff streaks
        let trs = (vt * 0.76 + lo * 0.24 - 0.44) * 2.55;
        const runoff = trs <= 0.0 ? 0.0 : trs >= 1.0 ? 1.0 : trs * trs * (3.0 - 2.0 * trs);
        const wetDark = 1.0 - runoff * 0.20;
        ar *= 0.72 * wetDark;
        ag *= 0.96 * wetDark;
        ab *= 1.02 * wetDark * (1.0 + runoff * 0.04);
        const crackCav = h < 0.32 ? (0.32 - h) * 3.125 : 0.0;
        ao = (0.28 + ao * 0.72) * (1.0 - crackCav * 0.55) * (1.0 - runoff * 0.12);
        if (ao < 0.12) ao = 0.12;
        rough = rough * 0.94 - runoff * 0.34 + crackCav * 0.12;
        if (rough < 0.28) rough = 0.28; else if (rough > 0.94) rough = 0.94;
        metal = 0.0;
        puddle = (1.0 - h) * 0.22 + runoff * 0.34;
        if (puddle > 0.48) puddle = 0.48;
      }

      if (h < 0.0) h = 0.0; else if (h > 1.0) h = 1.0;

      albedoOut[o] = ar * 255.0;
      albedoOut[o + 1] = ag * 255.0;
      albedoOut[o + 2] = ab * 255.0;
      albedoOut[o + 3] = 255;

      normalOut[o] = nxB;
      normalOut[o + 1] = nyB;
      normalOut[o + 2] = nzB;
      normalOut[o + 3] = h * 255.0;

      ormOut[o] = ao * 255.0;
      ormOut[o + 1] = rough * 255.0;
      ormOut[o + 2] = metal * 255.0;
      ormOut[o + 3] = puddle * 255.0;
    }
  }

  function startEmbeddedPhotogrammetryLoad(gl, SIZE, LAYER_COUNT, arrays, noise, result) {
    const embedded = global.NOCTURNE_PBR_ASSETS;
    if (!embedded || typeof embedded !== 'object' || typeof document === 'undefined') {
      result.expectedCount = 0;
      result.loadedCount = 0;
      result.failedCount = 0;
      result.ready = Promise.resolve(result);
      return;
    }

    const entries = [];
    const keys = Object.keys(embedded);
    for (let i = 0; i < keys.length; i++) {
      const layerIdx = parseInt(keys[i], 10);
      if (!(layerIdx >= 0 && layerIdx < LAYER_COUNT)) continue;
      const spec = embedded[keys[i]];
      if (!spec || typeof spec !== 'object') continue;
      entries.push({ layerIdx, spec });
    }

    result.expectedCount = entries.length;
    result.loadedCount = 0;
    result.failedCount = 0;

    if (entries.length === 0) {
      result.ready = Promise.resolve(result);
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      result.failedCount = entries.length;
      result.ready = Promise.resolve(result);
      return;
    }

    // Dedicated upload scratch buffers for async patching (freed once ready resolves!)
    const byteLen = SIZE * SIZE * 4;
    let albAB = new ArrayBuffer(byteLen);
    let norAB = new ArrayBuffer(byteLen);
    let ormAB = new ArrayBuffer(byteLen);
    let albOut = new Uint8ClampedArray(albAB);
    let norOut = new Uint8ClampedArray(norAB);
    let ormOut = new Uint8ClampedArray(ormAB);
    let albU8 = new Uint8Array(albAB);
    let norU8 = new Uint8Array(norAB);
    let ormU8 = new Uint8Array(ormAB);
    let noiseRef = noise;

    const tasks = entries.map(function (item) {
      const layerIdx = item.layerIdx;
      const spec = item.spec;
      return Promise.all([
        loadDataUriImage(spec.albedo),
        loadDataUriImage(spec.normal),
        loadDataUriImage(spec.ormh)
      ]).then(function (imgs) {
        if (gl.isContextLost && gl.isContextLost()) return;
        const albPx = readFlippedImagePixels(ctx, imgs[0], SIZE);
        const norPx = readFlippedImagePixels(ctx, imgs[1], SIZE);
        const ormPx = readFlippedImagePixels(ctx, imgs[2], SIZE);

        compositeScannedLayer(layerIdx, SIZE, albPx, norPx, ormPx, noiseRef, albOut, norOut, ormOut);

        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

        gl.bindTexture(gl.TEXTURE_2D_ARRAY, arrays.albedoArray);
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layerIdx, SIZE, SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, albU8);

        gl.bindTexture(gl.TEXTURE_2D_ARRAY, arrays.normalArray);
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layerIdx, SIZE, SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, norU8);

        gl.bindTexture(gl.TEXTURE_2D_ARRAY, arrays.ormArray);
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layerIdx, SIZE, SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, ormU8);

        gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
        result.loadedCount++;
      }).catch(function () {
        // Keep Frame-0 procedural fallback intact for this layer — never throw!
        result.failedCount++;
      });
    });

    result.ready = Promise.all(tasks).then(function () {
      if (result.loadedCount > 0 && !(gl.isContextLost && gl.isContextLost())) {
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, arrays.albedoArray);
        gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, arrays.normalArray);
        gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, arrays.ormArray);
        gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
      }
      // Release transient buffers & noise fields for GC
      albAB = norAB = ormAB = null;
      albOut = norOut = ormOut = null;
      albU8 = norU8 = ormU8 = null;
      noiseRef = null;
      canvas.width = 0;
      canvas.height = 0;
      return result;
    });
  }

  // ==========================================================================
  // Round 11: 2048x2048 MakeHuman Character PBR Atlas (Frame-0 Fallback + Async GPU Upgrade)
  // ==========================================================================
  function createMutableCharTexture2D(gl, size, data, anisoExt, maxAniso) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (anisoExt && maxAniso > 1) {
      gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
    }
    return tex;
  }

  function buildCharAtlasFallback256() {
    // Fast (<0.6ms) 256x256 procedural Character Atlas fallback matching the exact #165 UV layout
    const S = 256;
    const invS = 1.0 / S;
    const alb = new Uint8Array(S * S * 4);
    const nor = new Uint8Array(S * S * 4);
    const orm = new Uint8Array(S * S * 4);

    for (let y = 0; y < S; y++) {
      const v = (y + 0.5) * invS; // OpenGL v=0 bottom -> v=1 top
      for (let x = 0; x < S; x++) {
        const u = (x + 0.5) * invS;
        const o = (y * S + x) << 2;
        let r = 152, g = 104, b = 78, a = 255;
        let nr = 128, ng = 128, nb = 255, na = 128;
        let ao = 235, rough = 115, sss = 155;

        if (v >= 0.75) {
          // Hair cards [0..1, 0.75..1.0] (v=1 root -> v=0.75 wispy tip)
          const t = (1.0 - v) * 4.0;
          const cardU = (u * 4.0) - ((u * 4.0) | 0);
          const edge = Math.min(cardU, 1.0 - cardU) * 10.0;
          const tip = 1.0 - smoothstep(0.55, 0.96, t);
          const strand = 0.5 + 0.5 * Math.sin(cardU * 88.0 + t * 6.0);
          const alphaF = Math.min(1.0, edge) * tip * (0.65 + 0.35 * strand);
          r = g = b = (145 + strand * 48) | 0;
          a = (alphaF * 255.0) | 0;
          na = ((Math.imul(x * 7 + (y >> 2), 2654435761) >>> 24) * 0.5 + 64) | 0;
          ao = 215; rough = 96; sss = 200;
        } else if (u >= 0.75) {
          if (v < 0.25) {
            // Eyes [0.75..1.0, 0..0.25]: natural sclera + neutral iris + dark pupil
            const eu = (u - 0.75) * 4.0;
            const ev = v * 4.0;
            const d1 = Math.hypot(eu - 0.705, ev - 0.703);
            const d2 = Math.hypot(eu - 0.291, ev - 0.297);
            const d = d1 < d2 ? d1 : d2;
            if (d < 0.034) { r = g = b = 8; sss = 255; rough = 8; na = 225; }
            else if (d < 0.116) { r = g = b = 158; sss = 255; rough = 8; na = 190; }
            else { r = 188; g = 182; b = 176; sss = 0; rough = 26; na = 0; }
          } else if (v < 0.50) {
            // Teeth [0.75..1.0, 0.25..0.50]
            r = 188; g = 176; b = 154; ao = 210; rough = 42; sss = 200;
          } else {
            // Eyebrows & Eyelashes [0.75..1.0, 0.50..0.75]
            const lu = (u - 0.75) * 4.0;
            const lv = (v - 0.50) * 4.0;
            const band = Math.exp(-Math.pow((lv - 0.5) * 6.0, 2.0)) * Math.sin(lu * Math.PI);
            r = g = b = 148;
            a = Math.max(0, Math.min(255, (band * 220.0) | 0));
            ao = 210; rough = 132; sss = 80;
          }
        }
        alb[o] = r; alb[o + 1] = g; alb[o + 2] = b; alb[o + 3] = a;
        nor[o] = nr; nor[o + 1] = ng; nor[o + 2] = nb; nor[o + 3] = na;
        orm[o] = ao; orm[o + 1] = rough; orm[o + 2] = sss; orm[o + 3] = na;
      }
    }
    return { size: S, alb, nor, orm };
  }

  function startCharAtlasLoad(gl, charTex, result) {
    const spec = global.NOCTURNE_CHAR_ATLAS;
    if (!spec || typeof spec !== 'object' || typeof document === 'undefined' || !spec.albedo || !spec.normal || !spec.ormh) {
      result.charAtlasExpected = 0;
      result.charAtlasLoaded = false;
      result.charAtlasFailed = false;
      result.charAtlasReady = Promise.resolve(result);
      return result.charAtlasReady;
    }

    result.charAtlasExpected = 1;
    result.charAtlasLoaded = false;
    result.charAtlasFailed = false;

    const loads = [
      loadDataUriImage(spec.albedo),
      loadDataUriImage(spec.normal),
      loadDataUriImage(spec.ormh)
    ];
    const hasAlphaUri = typeof spec.alpha === 'string' && spec.alpha.length >= 32;
    if (hasAlphaUri) {
      loads.push(loadDataUriImage(spec.alpha));
    }

    result.charAtlasReady = Promise.all(loads).then(function (imgs) {
      if (gl.isContextLost && gl.isContextLost()) return result;

      const S = 2048;
      const canvas = document.createElement('canvas');
      canvas.width = S;
      canvas.height = S;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        result.charAtlasFailed = true;
        return result;
      }

      const albPx = readFlippedImagePixels(ctx, imgs[0], S);
      const norPx = readFlippedImagePixels(ctx, imgs[1], S);
      const ormPx = readFlippedImagePixels(ctx, imgs[2], S);
      const alpPx = hasAlphaUri ? readFlippedImagePixels(ctx, imgs[3], S) : null;

      // Release offscreen canvas immediately after reading pixels
      canvas.width = 0;
      canvas.height = 0;

      const byteLen = S * S * 4;
      const albU8 = new Uint8Array(byteLen);
      const norU8 = new Uint8Array(byteLen);
      const ormU8 = new Uint8Array(byteLen);

      const total = S * S;
      const mask = S - 1;
      const sShift = 11; // log2(2048)

      for (let idx = 0; idx < total; idx++) {
        const o = idx << 2;
        const x = idx & mask;
        const y = idx >>> sShift; // OpenGL row: 0=bottom (v=0) .. 2047=top (v=1)

        // Exact IEC sRGB -> linear albedo RGB + feathered cutout alpha
        albU8[o]     = (SRGB_TO_LIN_F32[albPx[o]]     * 255.0 + 0.5) | 0;
        albU8[o + 1] = (SRGB_TO_LIN_F32[albPx[o + 1]] * 255.0 + 0.5) | 0;
        albU8[o + 2] = (SRGB_TO_LIN_F32[albPx[o + 2]] * 255.0 + 0.5) | 0;
        albU8[o + 3] = alpPx ? alpPx[o] : albPx[o + 3];

        // OpenGL +X/+Y/+Z tangent normal + region-aware alpha (iris concavity / hair fiber shift / micro-height)
        const nr = norPx[o];
        const ng = norPx[o + 1];
        let nb = norPx[o + 2];
        if (nb < 134) nb = 134;

        const aoB = ormPx[o];
        const roughB = ormPx[o + 1];
        const sssOrIrisB = ormPx[o + 2];

        let detA;
        if (y >= 1536) {
          // Hair cards [0..1, 0.75..1.0]: per-strand Kajiya-Kay tangent-shift hash!
          detA = (((Math.imul(x * 7 + (y >> 4), 2654435761) >>> 24) * 0.55) + 58) | 0;
        } else if (x >= 1536 && y < 512) {
          // Eyes [0.75..1.0, 0.0..0.25]: concave iris refraction bowl depth from iris mask!
          detA = (sssOrIrisB * 0.85) | 0;
        } else {
          // Skin / Teeth / Brows / Lashes: gentle cavity height centered around 128
          detA = 128 + ((aoB - 200) >> 2);
          if (detA < 96) detA = 96; else if (detA > 160) detA = 160;
        }

        norU8[o]     = nr;
        norU8[o + 1] = ng;
        norU8[o + 2] = nb;
        norU8[o + 3] = detA;

        ormU8[o]     = aoB;
        ormU8[o + 1] = roughB;
        ormU8[o + 2] = sssOrIrisB;
        ormU8[o + 3] = detA;
      }

      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

      gl.bindTexture(gl.TEXTURE_2D, charTex.charAtlasAlbedo);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, albU8);
      gl.generateMipmap(gl.TEXTURE_2D);

      gl.bindTexture(gl.TEXTURE_2D, charTex.charAtlasNormal);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, norU8);
      gl.generateMipmap(gl.TEXTURE_2D);

      gl.bindTexture(gl.TEXTURE_2D, charTex.charAtlasOrm);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, ormU8);
      gl.generateMipmap(gl.TEXTURE_2D);

      gl.bindTexture(gl.TEXTURE_2D, null);
      result.charAtlasLoaded = true;
      return result;
    }).catch(function () {
      // Keep Frame-0 256x256 procedural character atlas intact — never throw!
      result.charAtlasFailed = true;
      return result;
    });

    return result.charAtlasReady;
  }

  // ==========================================================================
  // Public Entrypoint: window.NOCTURNE.createPBRTextures(gl)
  // ==========================================================================
  NOCTURNE.createPBRTextures = function createPBRTextures(gl) {
    const SIZE = 1024;
    const LAYER_COUNT = NOCTURNE.PBR_LAYER_COUNT;

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

    const anisoExt =
      gl.getExtension('EXT_texture_filter_anisotropic') ||
      gl.getExtension('MOZ_EXT_texture_filter_anisotropic') ||
      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    const maxAniso = anisoExt
      ? Math.min(8, gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1)
      : 1;

    const albedoArray = createTexture2DArray(gl, SIZE, LAYER_COUNT, anisoExt, maxAniso);
    const normalArray = createTexture2DArray(gl, SIZE, LAYER_COUNT, anisoExt, maxAniso);
    const ormArray = createTexture2DArray(gl, SIZE, LAYER_COUNT, anisoExt, maxAniso);

    // 4 shared seamless 1024x1024 periodic noise fields reused across all 24 layers, macroVariation & decalAtlas
    const noise = {
      nLow: makePeriodicFbm(SIZE, 1337, { 4: 1.0, 8: 0.72, 16: 0.36 }, false),
      nMid: makePeriodicFbm(SIZE, 2441, { 16: 0.85, 32: 0.70, 64: 0.42 }, false),
      nHigh: makePeriodicFbm(SIZE, 3557, { 64: 0.55, 128: 0.75, 256: 0.65, 512: 0.42 }, false),
      nVert: makeAnisoVertNoise(SIZE, 6883)
    };

    const byteLen = SIZE * SIZE * 4;
    const heightBuf = new Float32Array(SIZE * SIZE);
    const albedoAB = new ArrayBuffer(byteLen);
    const normalAB = new ArrayBuffer(byteLen);
    const ormAB = new ArrayBuffer(byteLen);

    const albedoOut = new Uint8ClampedArray(albedoAB);
    const normalOut = new Uint8ClampedArray(normalAB);
    const normalU32 = new Uint32Array(normalAB);
    const ormOut = new Uint8ClampedArray(ormAB);

    const albedoU8 = new Uint8Array(albedoAB);
    const normalU8 = new Uint8Array(normalAB);
    const ormU8 = new Uint8Array(ormAB);

    const generators = [
      generateLayer0Cobblestones,
      generateLayer1GothicAshlar,
      generateLayer2MossySlateRoof,
      generateLayer3GothicStainedGlass,
      generateLayer4PianoEbonyIron,
      generateLayer5CarraraMarble,
      generateLayer6TimberBarkEarth,
      generateLayer7OvercoatWoolVelvet,
      generateLayer8HerringboneParquet,
      generateLayer9DamaskWainscot,
      generateLayer10CrimsonVelvetCarpet,
      generateLayer11PolishedBrassGold,
      generateLayer12CheckeredMarble,
      generateLayer13Bookshelf,
      generateLayer14StuddedOakDoor,
      generateLayer15LinenPorcelainWax,
      generateLayer16LimestoneCliff,
      generateLayer17ForestMudEarth,
      generateLayer18CypressBarkFoliage,
      generateLayer19VenetianStucco,
      generateLayer20VerdigrisCopper,
      generateLayer21SkinFacialDetail,
      generateLayer22HairRavenPlumage,
      generateLayer23PlagueMaskLeather,
      generateLayer24OiledLeather,
      generateLayer25TarnishedBrass,
      generateLayer26ForgedIronLacquer,
      generateLayer27VenetianTerrazzo,
      generateLayer28MossyAlleyCobble,
      generateLayer29WeatheredIstrianAshlar,
      generateLayer30TealIntonacoPlaster
    ];

    for (let layer = 0; layer < LAYER_COUNT; layer++) {
      generators[layer](SIZE, noise, heightBuf, albedoOut, normalOut, normalU32, ormOut);

      gl.bindTexture(gl.TEXTURE_2D_ARRAY, albedoArray);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, SIZE, SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, albedoU8);

      gl.bindTexture(gl.TEXTURE_2D_ARRAY, normalArray);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, SIZE, SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, normalU8);

      gl.bindTexture(gl.TEXTURE_2D_ARRAY, ormArray);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, SIZE, SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, ormU8);
    }

    gl.bindTexture(gl.TEXTURE_2D_ARRAY, albedoArray);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);

    gl.bindTexture(gl.TEXTURE_2D_ARRAY, normalArray);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);

    gl.bindTexture(gl.TEXTURE_2D_ARRAY, ormArray);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);

    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);

    // Standalone 2D textures
    const rainData = generateRainNormalMap(256);
    const rainNormalTex = createTexture2D(gl, 256, rainData, gl.REPEAT, anisoExt, maxAniso, true);

    const petalData = generateWhiteRosePetal(256);
    const petalTex = createTexture2D(gl, 256, petalData, gl.CLAMP_TO_EDGE, anisoExt, maxAniso, false);

    const mistData = generateMistCloudPuff(256);
    const mistTex = createTexture2D(gl, 256, mistData, gl.CLAMP_TO_EDGE, anisoExt, maxAniso, false);

    const macroData = generateMacroVariation(512, noise);
    const macroVariationTex = createTexture2D(gl, 512, macroData, gl.REPEAT, anisoExt, maxAniso, true);

    const decalData = generateDecalAtlas(noise);
    const decalAtlas = createTexture2D(gl, 2048, decalData, gl.CLAMP_TO_EDGE, anisoExt, maxAniso, true);
    const decalAtlasLayout = buildDecalAtlasLayout();

    // Round 11: Frame-0 valid 256x256 character atlas fallback (upgraded async to 2048x2048 CC0 MakeHuman atlas)
    const charFb = buildCharAtlasFallback256();
    const charAtlasAlbedo = createMutableCharTexture2D(gl, charFb.size, charFb.alb, anisoExt, maxAniso);
    const charAtlasNormal = createMutableCharTexture2D(gl, charFb.size, charFb.nor, anisoExt, maxAniso);
    const charAtlasOrm = createMutableCharTexture2D(gl, charFb.size, charFb.orm, anisoExt, maxAniso);

    gl.bindTexture(gl.TEXTURE_2D, null);

    const result = {
      albedoArray,
      normalArray,
      ormArray,
      rainNormalTex,
      petalTex,
      mistTex,
      macroVariationTex,
      decalAtlas,
      decalAtlasLayout,
      charAtlasAlbedo,
      charAtlasNormal,
      charAtlasOrm,
      layerCount: LAYER_COUNT,
      expectedCount: 0,
      loadedCount: 0,
      failedCount: 0,
      charAtlasExpected: 0,
      charAtlasLoaded: false,
      charAtlasFailed: false,
      charAtlasReady: null,
      ready: null
    };

    startEmbeddedPhotogrammetryLoad(
      gl,
      SIZE,
      LAYER_COUNT,
      { albedoArray, normalArray, ormArray },
      noise,
      result
    );
    const envReady = result.ready;
    const charReady = startCharAtlasLoad(
      gl,
      { charAtlasAlbedo, charAtlasNormal, charAtlasOrm },
      result
    );
    result.ready = Promise.all([envReady, charReady]).then(function () {
      return result;
    });

    return result;
  };
})(typeof window !== 'undefined' ? window : globalThis);


