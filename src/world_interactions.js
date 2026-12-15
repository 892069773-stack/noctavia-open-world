// ===== MODULE: world_interactions.js =====
/* ============================================================================
 * 《十一月的萧邦 · 夜曲》 — World Interactions (R6, R8)
 *
 *  • 50+ Interactive Seats ([E] 坐下): benches, Cathedral pews, Café chairs,
 *    Library desks, Conservatory benches, Park seats. Handles sit/standUp,
 *    safe 0.35m front clearance via collisionWorld, active-seat collider bypass,
 *    and stamina/heartbeat recovery.
 *  • Hiding Spots ([E]): confessionals, wardrobes, stone alcoves; suppresses
 *    1P lantern and tracks enterHide / exitHide.
 *  • Pick Up, Hold, Use & Throw ([E] / [Q]): bottle, bell, watch, music_box,
 *    umbrella, espresso, book, clipping, candle, stamina_vial.
 *    - Throwables arc under gravity, shatter/ring on impact, notify Killer AI
 *      (notifyNoise), or stun Killer for 3.0s on direct bottle hit (< 2.4m).
 *    - Zero top-level DOM queries; zero per-frame heap allocations in steady loop.
 * ============================================================================ */
(function (root) {
  'use strict';

  const NS = (root.NOCTURNE = root.NOCTURNE || {});
  const STRIDE = 18;
  const PI = Math.PI;
  const TAU = Math.PI * 2;
  const getInteriorFlag = () => (NS.INTERIOR_LAYER_FLAG || 32);

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  const MAX_MEDKITS = 3;

  const ITEM_META = {
    bottle:       { label: '玻璃酒瓶',   throwable: true,  keyHint: 'Z', actionLabel: '丢出', pickupHint: '按 [Z] 丢出玻璃酒瓶 · 碎裂声响引开凶影，直击可致眩晕', toast: '掷出玻璃酒瓶 · 碎裂声响引开凶影' },
    bell:         { label: '黄铜手铃',   throwable: true,  keyHint: 'Z', actionLabel: '丢出', pickupHint: '按 [Z] 丢出黄铜手铃 · 清脆铃声持续诱开凶影', toast: '掷出黄铜手铃 · 清脆铃声诱敌' },
    watch:        { label: '滴答怀表',   throwable: true,  keyHint: 'Z', actionLabel: '丢出', pickupHint: '按 [Z] 丢出滴答怀表 · 发条声响诱饵吸引凶影', toast: '掷出上弦怀表 · 声响诱饵生效' },
    music_box:    { label: '八音盒',     throwable: true,  keyHint: 'Z', actionLabel: '丢出', pickupHint: '按 [Z] 丢出八音盒 · 残响旋律持续吸引注意', toast: '掷出八音盒 · 残响旋律吸引注意' },
    medkit:       { label: '急救药包',   consumable: true, isMedkit: true, keyHint: 'C', actionLabel: '治疗', pickupHint: '受伤时按 [C] 或点击右下角药包恢复', toast: '使用急救药包 · 伤势止血痊愈·体力充沛!' },
    umbrella:     { label: '黑丝雨伞',   toggle: true,     keyHint: 'Z', actionLabel: '撑伞', pickupHint: '按 [Z] 撑开或收起黑丝雨伞', toast: '撑开黑丝雨伞 · 遮挡夜雨' },
    espresso:     { label: '热浓缩咖啡', consumable: true, keyHint: 'Z', actionLabel: '饮用', pickupHint: '按 [Z] 饮下恢复体力并平复伤势', toast: '饮下热浓缩咖啡 · 体力恢复·伤势平复' },
    stamina_vial: { label: '镇定活力剂', consumable: true, keyHint: 'Z', actionLabel: '饮用', pickupHint: '按 [Z] 饮下止血并恢复充沛体力', toast: '饮下活力药剂 · 体力充沛·负伤止血' },
    candle:       { label: '黄铜蜡烛',   toggle: true,     keyHint: 'Z', actionLabel: '点亮', pickupHint: '按 [Z] 点亮或熄灭黄铜蜡烛', toast: '点亮蜡烛 · 照亮幽暗角落' },
    book:         { label: '旧日手记',   lore: true,       keyHint: 'Z', actionLabel: '阅读', pickupHint: '按 [Z] 在灯光下翻阅手记', title: '《十一月修道院手记》', text: '“每逢浓雾与骤雨之夜，戴白喙面具的送葬人便沿着运河巡游。唯有熄灭灯笼、躲入告解室，或掷出玻璃声响，方能逃过他的耳目。”' },
    clipping:     { label: '泛黄剪报',   lore: true,       keyHint: 'Z', actionLabel: '阅读', pickupHint: '按 [Z] 在灯光下阅读剪报', title: '《诺克维亚晚报 · 旧案剪报》', text: '“十一月七日夜，钟楼与温室花房先后传出异响。目击者称黑袍人拖着锈蚀长镰消失于低语石桥雾影之中，山顶墓园的安魂曲尚未奏响。”' }
  };
  NS.ITEM_META = ITEM_META;

  // Precomputed simple box/prism/cylinder vertex templates in local space for fast world-item rendering
  function emitBox(out, o, cx, cy, cz, hx, hy, hz, yaw, mat, ao, em, intOff) {
    const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0);
    const xf = (lx, ly, lz) => [cx + lx * c + lz * s, cy + ly, cz - lx * s + lz * c];
    const nf = (lx, ly, lz) => [lx * c + lz * s, ly, -lx * s + lz * c];
    const p000 = xf(-hx, -hy, -hz), p100 = xf(hx, -hy, -hz), p110 = xf(hx, hy, -hz), p010 = xf(-hx, hy, -hz);
    const p001 = xf(-hx, -hy, hz),  p101 = xf(hx, -hy, hz),  p111 = xf(hx, hy, hz),  p011 = xf(-hx, hy, hz);
    const lay = mat[0] + intOff;
    const tx = c, tz = -s;
    const pushQuad = (a, b, d, e, nx, ny, nz) => {
      const n = nf(nx, ny, nz);
      const pv = (p, u, v) => {
        out[o] = p[0]; out[o + 1] = p[1]; out[o + 2] = p[2];
        out[o + 3] = n[0]; out[o + 4] = n[1]; out[o + 5] = n[2];
        out[o + 6] = tx; out[o + 7] = 0; out[o + 8] = tz; out[o + 9] = 1;
        out[o + 10] = u; out[o + 11] = v; out[o + 12] = lay; out[o + 13] = ao;
        out[o + 14] = mat[1]; out[o + 15] = mat[2]; out[o + 16] = mat[3]; out[o + 17] = em;
        o += STRIDE;
      };
      pv(a, 0, 0); pv(b, 1, 0); pv(d, 1, 1);
      pv(a, 0, 0); pv(d, 1, 1); pv(e, 0, 1);
    };
    pushQuad(p001, p101, p111, p011, 0, 0, 1);
    pushQuad(p100, p000, p010, p110, 0, 0, -1);
    pushQuad(p101, p100, p110, p111, 1, 0, 0);
    pushQuad(p000, p001, p011, p010, -1, 0, 0);
    pushQuad(p011, p111, p110, p010, 0, 1, 0);
    pushQuad(p000, p100, p101, p001, 0, -1, 0);
    return o;
  }

  function emitPrism(out, o, cx, cy, cz, rBot, rTop, h, sides, mat, ao, em, intOff) {
    const lay = mat[0] + intOff;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * TAU, a1 = ((i + 1) / sides) * TAU;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const b0 = [cx + rBot * c0, cy, cz + rBot * s0];
      const b1 = [cx + rBot * c1, cy, cz + rBot * s1];
      const t1 = [cx + rTop * c1, cy + h, cz + rTop * s1];
      const t0 = [cx + rTop * c0, cy + h, cz + rTop * s0];
      const nx = Math.cos((a0 + a1) * 0.5), nz = Math.sin((a0 + a1) * 0.5);
      const pv = (p, u, v) => {
        out[o] = p[0]; out[o + 1] = p[1]; out[o + 2] = p[2];
        out[o + 3] = nx; out[o + 4] = 0.15; out[o + 5] = nz;
        out[o + 6] = -nz; out[o + 7] = 0; out[o + 8] = nx; out[o + 9] = 1;
        out[o + 10] = u; out[o + 11] = v; out[o + 12] = lay; out[o + 13] = ao;
        out[o + 14] = mat[1]; out[o + 15] = mat[2]; out[o + 16] = mat[3]; out[o + 17] = em;
        o += STRIDE;
      };
      pv(b0, 0, 0); pv(t1, 1, 1); pv(b1, 1, 0);
      pv(b0, 0, 0); pv(t0, 0, 1); pv(t1, 1, 1);
      // top cap tri (outward +Y CCW)
      const tc = [cx, cy + h, cz];
      const pvTop = (p) => {
        out[o] = p[0]; out[o + 1] = p[1]; out[o + 2] = p[2];
        out[o + 3] = 0; out[o + 4] = 1; out[o + 5] = 0;
        out[o + 6] = 1; out[o + 7] = 0; out[o + 8] = 0; out[o + 9] = 1;
        out[o + 10] = 0.5; out[o + 11] = 0.5; out[o + 12] = lay; out[o + 13] = ao;
        out[o + 14] = mat[1]; out[o + 15] = mat[2]; out[o + 16] = mat[3]; out[o + 17] = em;
        o += STRIDE;
      };
      pvTop(tc); pvTop(t1); pvTop(t0);
    }
    return o;
  }

  function renderPropMesh(out, o, type, x, y, z, yaw, time, intOff, active) {
    if (type === 'bottle') {
      o = emitPrism(out, o, x, y, z, 0.042, 0.042, 0.14, 8, [5, 0.12, 0.34, 0.18], 0.9, 0.1, intOff);
      o = emitPrism(out, o, x, y + 0.14, z, 0.040, 0.016, 0.06, 8, [5, 0.12, 0.34, 0.18], 0.9, 0.1, intOff);
      o = emitPrism(out, o, x, y + 0.20, z, 0.015, 0.015, 0.06, 6, [6, 0.45, 0.30, 0.18], 0.9, 0.0, intOff);
    } else if (type === 'bell') {
      o = emitPrism(out, o, x, y, z, 0.055, 0.025, 0.09, 8, [11, 1.05, 0.88, 0.52], 0.95, 0.08, intOff);
      o = emitPrism(out, o, x, y + 0.09, z, 0.014, 0.012, 0.09, 6, [6, 0.38, 0.22, 0.14], 0.9, 0.0, intOff);
    } else if (type === 'watch') {
      o = emitPrism(out, o, x, y, z, 0.042, 0.042, 0.018, 8, [11, 1.05, 0.90, 0.56], 0.95, 0.15, intOff);
      o = emitPrism(out, o, x, y + 0.018, z, 0.034, 0.034, 0.004, 8, [15, 0.94, 0.90, 0.78], 0.95, 0.15, intOff);
    } else if (type === 'music_box') {
      o = emitBox(out, o, x, y + 0.032, z, 0.065, 0.032, 0.048, yaw, [6, 0.44, 0.24, 0.15], 0.9, 0.0, intOff);
      o = emitBox(out, o, x, y + 0.068, z, 0.068, 0.006, 0.050, yaw, [11, 0.98, 0.82, 0.46], 0.95, 0.10, intOff);
    } else if (type === 'umbrella') {
      o = emitPrism(out, o, x, y, z, 0.026, 0.010, 0.56, 8, [7, 0.16, 0.17, 0.21], 0.85, 0.0, intOff);
      o = emitPrism(out, o, x, y + 0.56, z, 0.011, 0.009, 0.11, 6, [6, 0.42, 0.26, 0.15], 0.9, 0.0, intOff);
    } else if (type === 'espresso') {
      o = emitPrism(out, o, x, y, z, 0.068, 0.072, 0.012, 8, [15, 0.96, 0.94, 0.90], 0.94, 0.08, intOff);
      o = emitPrism(out, o, x, y + 0.012, z, 0.030, 0.040, 0.058, 8, [15, 0.96, 0.94, 0.90], 0.92, 0.08, intOff);
      o = emitPrism(out, o, x, y + 0.068, z, 0.034, 0.034, 0.004, 8, [4, 0.16, 0.09, 0.05], 0.88, 0.0, intOff);
    } else if (type === 'candle') {
      o = emitPrism(out, o, x, y, z, 0.058, 0.052, 0.015, 8, [11, 1.02, 0.86, 0.50], 0.92, 0.05, intOff);
      o = emitPrism(out, o, x, y + 0.015, z, 0.018, 0.016, 0.14, 8, [15, 0.96, 0.92, 0.82], 0.95, 0.35, intOff);
      o = emitPrism(out, o, x, y + 0.16, z, 0.010, 0.002, 0.036, 6, [5, 1.0, 0.72, 0.28], 1.0, active !== false ? 5.2 : 0.4, intOff);
    } else if (type === 'book') {
      o = emitBox(out, o, x, y + 0.020, z, 0.085, 0.020, 0.115, yaw, [23, 0.30, 0.16, 0.13], 0.88, 0.05, intOff);
      o = emitBox(out, o, x, y + 0.022, z, 0.078, 0.014, 0.108, yaw, [15, 0.92, 0.86, 0.72], 0.92, 0.05, intOff);
    } else if (type === 'clipping') {
      o = emitBox(out, o, x, y + 0.006, z, 0.095, 0.005, 0.125, yaw, [15, 0.88, 0.82, 0.68], 0.94, 0.12, intOff);
    } else if (type === 'stamina_vial') {
      o = emitPrism(out, o, x, y, z, 0.026, 0.024, 0.095, 8, [5, 0.22, 0.78, 0.45], 0.95, 0.95 + 0.25 * Math.sin((time || 0) * 3.5), intOff);
      o = emitPrism(out, o, x, y + 0.095, z, 0.014, 0.012, 0.025, 6, [11, 1.0, 0.86, 0.50], 0.95, 0.1, intOff);
    } else if (type === 'medkit') {
      // Crisp cream/ivory Venetian apothecary medical case (~0.24m x 0.14m x 0.18m) + bright crimson cross (top & front/back) + brass clasps + glowing amber tonic bottle
      const cyw = Math.cos(yaw || 0), syw = Math.sin(yaw || 0);
      const pxAt = (lx, lz) => x + lx * cyw + lz * syw;
      const pzAt = (lx, lz) => z - lx * syw + lz * cyw;
      const crossEm = 0.55 + 0.07 * Math.sin((time || 0) * 3.2);
      const M_CASE_BASE = [6, 0.30, 0.17, 0.11];
      const M_IVORY     = [15, 0.97, 0.94, 0.88];
      const M_IVORY_LID = [15, 0.99, 0.96, 0.90];
      const M_CRIMSON   = [10, 0.92, 0.10, 0.12];
      const M_BRASS     = [11, 1.02, 0.86, 0.48];

      // 1. Leather/mahogany protective base plinth & mid clasp band
      o = emitBox(out, o, x, y + 0.008, z, 0.122, 0.008, 0.092, yaw, M_CASE_BASE, 0.88, 0.04, intOff);
      o = emitBox(out, o, x, y + 0.060, z, 0.118, 0.044, 0.088, yaw, M_IVORY, 0.97, 0.18, intOff);
      o = emitBox(out, o, x, y + 0.109, z, 0.121, 0.005, 0.091, yaw, M_CASE_BASE, 0.92, 0.05, intOff);
      o = emitBox(out, o, x, y + 0.129, z, 0.119, 0.015, 0.089, yaw, M_IVORY_LID, 0.99, 0.22, intOff);

      // 2. Top bright crimson medical cross emblem (3 strictly disjoint boxes -> 0 z-fight, em ~ 0.55)
      o = emitBox(out, o, x, y + 0.1465, z, 0.046, 0.0025, 0.014, yaw, M_CRIMSON, 1.0, crossEm, intOff);
      o = emitBox(out, o, pxAt(0,  0.030), y + 0.1465, pzAt(0,  0.030), 0.014, 0.0025, 0.016, yaw, M_CRIMSON, 1.0, crossEm, intOff);
      o = emitBox(out, o, pxAt(0, -0.030), y + 0.1465, pzAt(0, -0.030), 0.014, 0.0025, 0.016, yaw, M_CRIMSON, 1.0, crossEm, intOff);

      // 3. Front (+Z) & Rear (-Z) bright crimson medical cross emblems (disjoint bars -> unmistakable from every approach angle!)
      for (let side = -1; side <= 1; side += 2) {
        const fzOff = side * 0.0905;
        o = emitBox(out, o, pxAt(0, fzOff), y + 0.060, pzAt(0, fzOff), 0.032, 0.010, 0.0025, yaw, M_CRIMSON, 1.0, crossEm, intOff);
        o = emitBox(out, o, pxAt(0, fzOff), y + 0.080, pzAt(0, fzOff), 0.010, 0.010, 0.0025, yaw, M_CRIMSON, 1.0, crossEm, intOff);
        o = emitBox(out, o, pxAt(0, fzOff), y + 0.040, pzAt(0, fzOff), 0.010, 0.010, 0.0025, yaw, M_CRIMSON, 1.0, crossEm, intOff);
      }

      // 4. Twin gleaming brass front latch clasps & top brass carry handle
      o = emitBox(out, o, pxAt(-0.068, 0.094), y + 0.109, pzAt(-0.068, 0.094), 0.013, 0.012, 0.003, yaw, M_BRASS, 0.98, 0.22, intOff);
      o = emitBox(out, o, pxAt( 0.068, 0.094), y + 0.109, pzAt( 0.068, 0.094), 0.013, 0.012, 0.003, yaw, M_BRASS, 0.98, 0.22, intOff);
      o = emitBox(out, o, pxAt(0, -0.062), y + 0.153, pzAt(0, -0.062), 0.040, 0.004, 0.005, yaw, M_BRASS, 0.98, 0.18, intOff);

      // 5. Small glowing amber tonic bottle nestled beside the medical case
      const bx = pxAt(0.154, 0.018), bz = pzAt(0.154, 0.018);
      const tonicEm = 0.72 + 0.14 * Math.sin((time || 0) * 3.6);
      o = emitPrism(out, o, bx, y, bz, 0.023, 0.022, 0.078, 8, [5, 1.00, 0.64, 0.18], 0.98, tonicEm, intOff);
      o = emitPrism(out, o, bx, y + 0.078, bz, 0.021, 0.010, 0.022, 8, [5, 1.00, 0.64, 0.18], 0.98, 0.52, intOff);
      o = emitPrism(out, o, bx, y + 0.100, bz, 0.011, 0.010, 0.016, 6, M_CRIMSON, 0.96, 0.30, intOff);
    } else {
      o = emitBox(out, o, x, y + 0.04, z, 0.05, 0.04, 0.05, yaw, [11, 0.95, 0.82, 0.48], 0.9, 0.2, intOff);
    }
    return o;
  }

  // Sculpted 3D dark-alley hiding wardrobe (weathered Venetian shuttered wooden cabinet with rain-hood)
  function renderAlleyHidingMesh(out, o, x, y, z, yaw) {
    // Main dark walnut cabinet body (centered at y + 0.94)
    o = emitBox(out, o, x, y + 0.94, z, 0.40, 0.94, 0.27, yaw, [6, 0.26, 0.16, 0.10], 0.78, 0.0, 0);
    // Sloped weathered rain-hood cornice cap
    o = emitBox(out, o, x, y + 1.92, z, 0.45, 0.05, 0.32, yaw, [6, 0.20, 0.13, 0.08], 0.72, 0.0, 0);
    // Twin shutter door frames + brass latch glint on front (-Z in local yaw)
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const fx = Math.sin(yaw), fz = -Math.cos(yaw);
    o = emitBox(out, o, x + fx * 0.275 - c * 0.18, y + 0.96, z + fz * 0.275 - s * 0.18, 0.16, 0.80, 0.018, yaw, [6, 0.32, 0.20, 0.12], 0.82, 0.0, 0);
    o = emitBox(out, o, x + fx * 0.275 + c * 0.18, y + 0.96, z + fz * 0.275 + s * 0.18, 0.16, 0.80, 0.018, yaw, [6, 0.32, 0.20, 0.12], 0.82, 0.0, 0);
    o = emitBox(out, o, x + fx * 0.295, y + 0.96, z + fz * 0.295, 0.035, 0.055, 0.015, yaw, [11, 0.96, 0.80, 0.44], 0.92, 0.18, 0);
    return o;
  }

  // Sculpted 3D dark-alley sittable wooden crate-bench / Istrian stone rest bench
  function renderAlleySeatMesh(out, o, x, y, z, yaw, seatH) {
    const h = seatH || 0.45;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    // Twin stone/timber leg supports + weathered plank top
    o = emitBox(out, o, x - c * 0.34, y + h * 0.46, z - s * 0.34, 0.08, h * 0.46, 0.17, yaw, [2, 0.38, 0.37, 0.35], 0.76, 0.0, 0);
    o = emitBox(out, o, x + c * 0.34, y + h * 0.46, z + s * 0.34, 0.08, h * 0.46, 0.17, yaw, [2, 0.38, 0.37, 0.35], 0.76, 0.0, 0);
    o = emitBox(out, o, x, y + h - 0.035, z, 0.46, 0.04, 0.20, yaw, [6, 0.34, 0.22, 0.14], 0.86, 0.0, 0);
    return o;
  }

  // Right-handed oriented box helper (+R = (cos yaw, 0, sin yaw), +F = (sin yaw, 0, -cos yaw) = -Z_local, optional lid pitch & skipBottom)
  function emitOrientedBox(out, o, ox, oy, oz, hx, hy, hz, yaw, lidPitch, mat, ao, em, skipBottom) {
    const cy = Math.cos(yaw || 0), sy = Math.sin(yaw || 0);
    const cp = Math.cos(lidPitch || 0), sp = Math.sin(lidPitch || 0);
    // Orthonormal right-handed basis [R, U, B] with det = +1
    const rx = cy, ry = 0, rz = sy;
    const b0x = -sy, b0z = cy;
    const ux = b0x * sp, uy = cp, uz = b0z * sp;
    const bx = b0x * cp, by = -sp, bz = b0z * cp;
    const xf = (lx, ly, lz) => [
      ox + rx * lx + ux * ly + bx * lz,
      oy + ry * lx + uy * ly + by * lz,
      oz + rz * lx + uz * ly + bz * lz
    ];
    const nf = (lx, ly, lz) => [
      rx * lx + ux * ly + bx * lz,
      ry * lx + uy * ly + by * lz,
      rz * lx + uz * ly + bz * lz
    ];
    const p000 = xf(-hx, -hy, -hz), p100 = xf(hx, -hy, -hz), p110 = xf(hx, hy, -hz), p010 = xf(-hx, hy, -hz);
    const p001 = xf(-hx, -hy, hz),  p101 = xf(hx, -hy, hz),  p111 = xf(hx, hy, hz),  p011 = xf(-hx, hy, hz);
    const lay = mat[0];
    const pushQ = (a, b, d, e, nx, ny, nz, tx, ty, tz) => {
      const n = nf(nx, ny, nz);
      const t = nf(tx, ty, tz);
      const pv = (p, u, v) => {
        out[o] = p[0]; out[o + 1] = p[1]; out[o + 2] = p[2];
        out[o + 3] = n[0]; out[o + 4] = n[1]; out[o + 5] = n[2];
        out[o + 6] = t[0]; out[o + 7] = t[1]; out[o + 8] = t[2]; out[o + 9] = 1;
        out[o + 10] = u; out[o + 11] = v; out[o + 12] = lay; out[o + 13] = ao;
        out[o + 14] = mat[1]; out[o + 15] = mat[2]; out[o + 16] = mat[3]; out[o + 17] = em;
        o += STRIDE;
      };
      pv(a, 0, 0); pv(b, 1, 0); pv(d, 1, 1);
      pv(a, 0, 0); pv(d, 1, 1); pv(e, 0, 1);
    };
    pushQ(p001, p101, p111, p011, 0, 0, 1, 1, 0, 0);
    pushQ(p100, p000, p010, p110, 0, 0, -1, -1, 0, 0);
    pushQ(p101, p100, p110, p111, 1, 0, 0, 0, 0, -1);
    pushQ(p000, p001, p011, p010, -1, 0, 0, 0, 0, 1);
    pushQ(p011, p111, p110, p010, 0, 1, 0, 1, 0, 0);
    if (!skipBottom) {
      pushQ(p000, p100, p101, p001, 0, -1, 0, 1, 0, 0);
    }
    return o;
  }

  // Round 8 Sculpted 3D Venetian Dark-Emerald / Weathered Galvanized-Iron Wheeled Street Refuse Bin (~0.86m x 1.16m x 0.66m)
  // Lid cracks open 8° (0.14 rad) when isOccupied === true so player peers out through the dark peep-slit!
  function renderVenetianTrashBinMesh(out, o, x, y, z, yaw, isOccupied, sackSide) {
    const cy = Math.cos(yaw || 0), sy = Math.sin(yaw || 0);
    const bx = -sy, bz = cy; // +Z local (back toward wall; -Z local is front facing street)
    const placeLocal = (lx, ly, lz) => [x + cy * lx + bx * lz, y + ly, z + sy * lx + bz * lz];

    const M_WHEEL  = [4, 0.13, 0.14, 0.16];
    const M_IRON   = [26, 0.36, 0.39, 0.43]; // Wet galvanized iron bands & grab handles
    const M_BODY   = [4, 0.21, 0.41, 0.31];  // Lifted Venetian municipal emerald enameled iron
    const M_RIB    = [26, 0.48, 0.58, 0.53]; // Bright galvanized vertical stiffening ribs
    const M_LID    = [26, 0.64, 0.70, 0.75]; // Reflective brushed galvanized-steel domed lid
    const M_GLINT  = [25, 0.98, 0.88, 0.64]; // Polished brass front rim-plate glint
    const M_BRASS_STRIP  = [25, 0.96, 0.86, 0.62]; // Reflective brass corner strips & municipal crest frame
    const M_IVORY_PLAQUE = [15, 0.96, 0.93, 0.85]; // Enameled ivory Venetian municipal escutcheon
    const M_SACK   = [7, 0.12, 0.13, 0.15];

    // 1. 4 Swivel caster wheels at base corners (y = 0..0.092m)
    const wheelCoords = [[-0.33, -0.23], [0.33, -0.23], [-0.33, 0.23], [0.33, 0.23]];
    for (let wi = 0; wi < 4; wi++) {
      const wp = placeLocal(wheelCoords[wi][0], 0.046, wheelCoords[wi][1]);
      o = emitOrientedBox(out, o, wp[0], wp[1], wp[2], 0.030, 0.046, 0.050, yaw, 0, M_WHEEL, 0.58, 0.0, true);
    }

    // 2. Heavy galvanized lower chassis plinth (y = 0.092..0.152m)
    o = emitOrientedBox(out, o, x, y + 0.122, z, 0.415, 0.030, 0.310, yaw, 0, M_IRON, 0.76, 0.02, false);

    // 3. Main Venetian emerald dumpster tub (y = 0.152..1.012m)
    o = emitOrientedBox(out, o, x, y + 0.582, z, 0.402, 0.430, 0.296, yaw, 0, M_BODY, 0.92, 0.04, true);

    // 4. Corrugated vertical stiffening ribs on front (-Z), back (+Z) & side (±X) faces (flanking central municipal crest)
    for (let ri = -1; ri <= 1; ri += 2) {
      const pf = placeLocal(ri * 0.26, 0.585, -0.307);
      o = emitOrientedBox(out, o, pf[0], pf[1], pf[2], 0.024, 0.370, 0.010, yaw, 0, M_RIB, 0.95, 0.06, true);
      const pb = placeLocal(ri * 0.20, 0.585, 0.307);
      o = emitOrientedBox(out, o, pb[0], pb[1], pb[2], 0.024, 0.370, 0.010, yaw, 0, M_RIB, 0.93, 0.05, true);
      const ps = placeLocal(ri * 0.409, 0.585, -0.155);
      o = emitOrientedBox(out, o, ps[0], ps[1], ps[2], 0.007, 0.165, 0.020, yaw, 0, M_RIB, 0.94, 0.06, false);
    }

    // 4B. Twin reflective brass corner strips on front & sides (catches 26.5m lantern beam from 20–25m down dark rainy alleys!)
    for (let sx = -1; sx <= 1; sx += 2) {
      const pFrontStrip = placeLocal(sx * 0.388, 0.582, -0.326);
      o = emitOrientedBox(out, o, pFrontStrip[0], pFrontStrip[1], pFrontStrip[2], 0.024, 0.418, 0.005, yaw, 0, M_BRASS_STRIP, 0.98, 0.16, false);
      for (let sz = -1; sz <= 1; sz += 2) {
        const pSideStrip = placeLocal(sx * 0.424, 0.510, sz * 0.258);
        o = emitOrientedBox(out, o, pSideStrip[0], pSideStrip[1], pSideStrip[2], 0.005, 0.345, 0.024, yaw, 0, M_BRASS_STRIP, 0.98, 0.16, false);
      }
    }

    // 4C. Crisp Ivory-and-Brass Venetian Municipal Crest Plaque on front (-Z) & side (±X) panels
    const crestF1 = placeLocal(0, 0.585, -0.304);
    o = emitOrientedBox(out, o, crestF1[0], crestF1[1], crestF1[2], 0.138, 0.096, 0.006, yaw, 0, M_BRASS_STRIP, 0.98, 0.16, false);
    const crestF2 = placeLocal(0, 0.585, -0.313);
    o = emitOrientedBox(out, o, crestF2[0], crestF2[1], crestF2[2], 0.114, 0.074, 0.003, yaw, 0, M_IVORY_PLAQUE, 0.99, 0.18, false);
    const crestF3 = placeLocal(0, 0.594, -0.318);
    o = emitOrientedBox(out, o, crestF3[0], crestF3[1], crestF3[2], 0.074, 0.018, 0.002, yaw, 0, M_BRASS_STRIP, 0.99, 0.20, false);
    for (let sx = -1; sx <= 1; sx += 2) {
      const crestS1 = placeLocal(sx * 0.408, 0.585, 0.025);
      o = emitOrientedBox(out, o, crestS1[0], crestS1[1], crestS1[2], 0.005, 0.072, 0.094, yaw, 0, M_BRASS_STRIP, 0.98, 0.16, false);
      const crestS2 = placeLocal(sx * 0.415, 0.585, 0.025);
      o = emitOrientedBox(out, o, crestS2[0], crestS2[1], crestS2[2], 0.003, 0.052, 0.072, yaw, 0, M_IVORY_PLAQUE, 0.99, 0.17, false);
    }

    // 5. Twin horizontal forged-iron belly bands & top rolled iron rim collar
    o = emitOrientedBox(out, o, x, y + 0.395, z, 0.418, 0.020, 0.320, yaw, 0, M_IRON, 0.92, 0.04, false);
    o = emitOrientedBox(out, o, x, y + 0.775, z, 0.418, 0.020, 0.320, yaw, 0, M_IRON, 0.94, 0.04, false);
    o = emitOrientedBox(out, o, x, y + 1.036, z, 0.432, 0.024, 0.330, yaw, 0, M_IRON, 0.96, 0.05, false);

    // 6. Twin side forged-iron grab handles (±0.452m X, y = 0.89m)
    const hl = placeLocal(-0.452, 0.89, 0);
    const hr = placeLocal( 0.452, 0.89, 0);
    o = emitOrientedBox(out, o, hl[0], hl[1], hl[2], 0.018, 0.020, 0.125, yaw, 0, M_IRON, 0.95, 0.05, false);
    o = emitOrientedBox(out, o, hr[0], hr[1], hr[2], 0.018, 0.020, 0.125, yaw, 0, M_IRON, 0.95, 0.05, false);

    // 7. Domed hinged galvanized-metal lid (pivots open 8° = 0.14 rad around rear hinge lz = +0.320 when occupied!)
    const theta = isOccupied ? 0.14 : 0.0;
    const ct = Math.cos(theta), st = Math.sin(theta);
    const hingePos = (dlx, dly, dlz) => {
      const rly = dly * ct - dlz * st;
      const rlz = 0.320 + dly * st + dlz * ct;
      return placeLocal(dlx, 1.062 + rly, rlz);
    };

    const lidMain = hingePos(0, 0.018, -0.320);
    o = emitOrientedBox(out, o, lidMain[0], lidMain[1], lidMain[2], 0.436, 0.018, 0.334, yaw, theta, M_LID, 0.98, 0.09, !isOccupied);

    const lidDome = hingePos(0, 0.056, -0.320);
    o = emitOrientedBox(out, o, lidDome[0], lidDome[1], lidDome[2], 0.355, 0.020, 0.245, yaw, theta, M_LID, 0.99, 0.10, true);

    const lidGrip = hingePos(0, 0.088, -0.440);
    o = emitOrientedBox(out, o, lidGrip[0], lidGrip[1], lidGrip[2], 0.095, 0.012, 0.022, yaw, theta, M_BRASS_STRIP, 0.98, 0.14, true);

    // Prominent polished brass rim-plate glint along front lip of lid
    const lidGlint = hingePos(0, 0.018, -0.662);
    o = emitOrientedBox(out, o, lidGlint[0], lidGlint[1], lidGlint[2], 0.185, 0.013, 0.009, yaw, theta, M_GLINT, 0.99, 0.18, false);

    // 8. Tied dark rain-slicked refuse sack tucked beside the bin (when clear of adjacent wall)
    if (sackSide) {
      const sp = placeLocal(sackSide * 0.54, 0.0, -0.04);
      o = emitPrism(out, o, sp[0], sp[1], sp[2], 0.145, 0.060, 0.34, 6, M_SACK, 0.76, 0.0, 0);
      o = emitPrism(out, o, sp[0], sp[1] + 0.34, sp[2], 0.036, 0.065, 0.055, 5, [7, 0.15, 0.15, 0.17], 0.84, 0.0, 0);
    }
    return o;
  }

  NS.createWorldInteractions = function createWorldInteractions(opts) {
    const o = opts || {};
    const staticWorld = o.staticWorld || {};
    const interiors = o.interiors || {};
    const collisionWorld = o.collisionWorld || null;
    const killerAI = o.killerAI || null;
    const audio = o.audio || null;
    const getGroundHeight = typeof o.getGroundHeight === 'function'
      ? o.getGroundHeight
      : (typeof NS.getWalkableHeight === 'function' ? NS.getWalkableHeight : () => 0.0);

    // ========================================================================
    // Round 7 Solid Building Collider Validator & Dark-Alley Prop Seeder
    // ========================================================================
    const waterFloorBase = (typeof NS.WATER_Y === 'number' ? NS.WATER_Y : -1.25) + 0.25;
    const rawWalls = (collisionWorld && Array.isArray(collisionWorld.walls))
      ? collisionWorld.walls
      : (Array.isArray(staticWorld.wallColliders) ? staticWorld.wallColliders : []);
    const rawObbs = (collisionWorld && Array.isArray(collisionWorld.obbs))
      ? collisionWorld.obbs
      : (Array.isArray(staticWorld.obbColliders) ? staticWorld.obbColliders : []);
    const rawCircles = (collisionWorld && Array.isArray(collisionWorld.circleColliders))
      ? collisionWorld.circleColliders
      : (Array.isArray(staticWorld.colliders) ? staticWorld.colliders : []);

    const normWalls = rawWalls.map((w) => {
      if (w.len2 !== undefined && w.halfT !== undefined && w.minX !== undefined) return w;
      const abx = w.bx - w.ax, abz = w.bz - w.az;
      const len2 = abx * abx + abz * abz;
      const halfT = (w.halfT !== undefined ? w.halfT : (w.thick !== undefined ? w.thick : 0.35) * 0.5);
      return {
        ax: w.ax, az: w.az, bx: w.bx, bz: w.bz, abx, abz, len2, halfT,
        minX: Math.min(w.ax, w.bx) - halfT,
        maxX: Math.max(w.ax, w.bx) + halfT,
        minZ: Math.min(w.az, w.bz) - halfT,
        maxZ: Math.max(w.az, w.bz) + halfT,
        y0: w.y0 !== undefined ? w.y0 : -999,
        y1: w.y1 !== undefined ? w.y1 : 999,
        lintel: !!w.lintel
      };
    });

    const normObbs = rawObbs.map((ob) => {
      if (ob.rx !== undefined && ob.fx !== undefined && ob.rad !== undefined) return ob;
      const yw = ob.yaw || 0;
      const hx = Math.max(0.05, ob.hx || 0.5), hz = Math.max(0.05, ob.hz || 0.5);
      return {
        cx: ob.cx, cz: ob.cz, hx, hz,
        rx: Math.cos(yw), rz: Math.sin(yw),
        fx: Math.sin(yw), fz: -Math.cos(yw),
        y0: ob.y0 !== undefined ? ob.y0 : -999,
        y1: ob.y1 !== undefined ? ob.y1 : 999,
        rad: Math.hypot(hx, hz),
        disabled: !!ob.disabled
      };
    });

    // When onlyBuildingSolids === true (for existing static benches/wardrobes that have their own small furniture OBB),
    // ignore low/small furniture OBBs (< 1.85m tall above floor and < 1.75m half-extent) while catching all solid walls & building blocks!
    function hitsSolidCollider(px, py, pz, radius, height, onlyBuildingSolids) {
      const py0 = py + 0.16;
      const py1 = py + (height || 1.75);
      for (let i = 0; i < normWalls.length; i++) {
        const w = normWalls[i];
        if (w.lintel || w.y1 <= py0 || w.y0 >= py1) continue;
        const minD = w.halfT + radius;
        if (px < w.minX - radius || px > w.maxX + radius || pz < w.minZ - radius || pz > w.maxZ + radius) continue;
        let t = w.len2 > 1e-8 ? ((px - w.ax) * w.abx + (pz - w.az) * w.abz) / w.len2 : 0;
        t = clamp(t, 0, 1);
        const dx = px - (w.ax + w.abx * t);
        const dz = pz - (w.az + w.abz * t);
        if (dx * dx + dz * dz < minD * minD) return true;
      }
      for (let i = 0; i < normObbs.length; i++) {
        const ob = normObbs[i];
        if (ob.disabled || ob.y1 <= py0 || ob.y0 >= py1) continue;
        if (onlyBuildingSolids && (ob.y1 - py) < 1.85 && Math.max(ob.hx, ob.hz) < 1.75) continue;
        const dx = px - ob.cx, dz = pz - ob.cz;
        const bound = ob.rad + radius;
        if (dx * dx + dz * dz > bound * bound) continue;
        const lx = dx * ob.rx + dz * ob.rz;
        const lz = dx * ob.fx + dz * ob.fz;
        const ex = lx - clamp(lx, -ob.hx, ob.hx);
        const ez = lz - clamp(lz, -ob.hz, ob.hz);
        if (ex * ex + ez * ez < radius * radius) return true;
      }
      if (!onlyBuildingSolids) {
        for (let i = 0; i < rawCircles.length; i++) {
          const c = rawCircles[i];
          if (!c || c.disabled) continue;
          if (c.y1 !== undefined && c.y1 <= py0) continue;
          if (c.y0 !== undefined && c.y0 >= py1) continue;
          const mr = (c.r || 0.32) + radius;
          const dx = px - c.x, dz = pz - c.z;
          if (dx * dx + dz * dz < mr * mr) return true;
        }
      }
      return false;
    }

    function snapOutdoorAnchorClear(px, py, pz, radius, onlyBuildingSolids) {
      const bound = (typeof NS.WORLD_BOUNDS === 'number' ? NS.WORLD_BOUNDS : 640.0) - 3.5;
      const checkAt = (tx, tz) => {
        if (!Number.isFinite(tx) || !Number.isFinite(tz) || Math.abs(tx) > bound || Math.abs(tz) > bound) return null;
        const gy = getGroundHeight(tx, tz, Number.isFinite(py) ? py + 1.0 : 1.2);
        if (!Number.isFinite(gy) || gy <= waterFloorBase) return null;
        if (hitsSolidCollider(tx, gy, tz, radius, 1.75, onlyBuildingSolids)) return null;
        return gy;
      };
      const gy0 = checkAt(px, pz);
      if (gy0 !== null) return { x: px, y: gy0, z: pz, snapped: false };

      for (let dist = 0.65; dist <= 16.0; dist += 0.75) {
        for (let di = 0; di < 16; di++) {
          const ang = (di / 16) * TAU + dist * 0.19;
          const tx = px + Math.cos(ang) * dist;
          const tz = pz + Math.sin(ang) * dist;
          const gy = checkAt(tx, tz);
          if (gy !== null) return { x: tx, y: gy, z: tz, snapped: true };
        }
      }
      return null;
    }

    // 1. Collect, deduplicate & collider-validate Seats (50+)
    const seats = [];
    const seenSeatIds = new Set();
    const addSeats = (arr) => {
      if (!Array.isArray(arr)) return;
      for (let i = 0; i < arr.length; i++) {
        const s = arr[i];
        if (!s || !s.id || seenSeatIds.has(s.id)) continue;
        let sx = Number(s.x) || 0;
        let sz = Number(s.z) || 0;
        let sy = Number.isFinite(s.y) ? s.y : getGroundHeight(sx, sz);
        const indoor = !!s.indoor;
        if (!indoor) {
          const cl = snapOutdoorAnchorClear(sx, sy, sz, 0.34, true);
          if (!cl) continue;
          sx = cl.x; sy = cl.y; sz = cl.z;
        }
        seenSeatIds.add(s.id);
        seats.push({
          id: s.id,
          kind: s.kind || 'bench',
          label: s.label || '长椅',
          x: sx,
          y: sy,
          z: sz,
          yaw: Number(s.yaw) || 0,
          seatHeight: Number.isFinite(s.seatHeight) ? s.seatHeight : 0.45,
          buildingId: s.buildingId || null,
          indoor,
          proceduralMesh: !!s.proceduralMesh,
          bypassedObbs: [],
          bypassedCircles: []
        });
      }
    };
    addSeats(NS.SEAT_ANCHORS);
    addSeats(staticWorld.seats);
    addSeats(interiors.seats);

    // 2. Collect, deduplicate & collider-validate Hiding Spots (incl. 85+ Round 8 Venetian Street Trash Bins!)
    const hidingSpots = [];
    const seenHideIds = new Set();
    let trashBinCount = 0;

    // Collect enterable building doorway centers so procedural/snapped trash bins never block a doorway
    const doorCenters = [];
    if (Array.isArray(NS.BUILDINGS)) {
      for (let bi = 0; bi < NS.BUILDINGS.length; bi++) {
        const b = NS.BUILDINGS[bi];
        if (!b || !b.enterable || !Array.isArray(b.doors)) continue;
        for (let di = 0; di < b.doors.length; di++) {
          const bd = b.doors[di];
          if (typeof NS.buildingLocalToWorld === 'function') {
            const dp = NS.buildingLocalToWorld(b, bd.lx || 0, 0, (b.depth || 8) * 0.5);
            doorCenters.push([dp[0], dp[2], (bd.width || 1.6) * 0.5 + 1.55]);
          }
        }
      }
    }
    function isTooCloseToDoor(px, pz) {
      for (let i = 0; i < doorCenters.length; i++) {
        const dc = doorCenters[i];
        if (Math.hypot(px - dc[0], pz - dc[1]) < dc[2]) return true;
      }
      return false;
    }

    const canRegisterRuntimeBinObbs = !!(
      collisionWorld &&
      Array.isArray(collisionWorld.obbs) &&
      collisionWorld.obbs !== staticWorld.obbColliders
    );

    function registerHideRecord(h, forceKind) {
      if (!h || !h.id || seenHideIds.has(h.id)) return false;
      const kind = forceKind || h.kind || 'alcove';
      const isTrashBin = (kind === 'trash_bin');
      const yaw = Number(h.yaw) || 0;
      let hx = Number(h.x) || 0, hz = Number(h.z) || 0;
      let hy = Number.isFinite(h.y) ? h.y : getGroundHeight(hx, hz);
      const indoor = isTrashBin ? false : !!h.indoor;
      if (!indoor) {
        const clearRad = isTrashBin ? 0.38 : 0.36;
        const cl = snapOutdoorAnchorClear(hx, hy, hz, clearRad, !isTrashBin);
        if (!cl) return false;
        hx = cl.x; hy = cl.y; hz = cl.z;
        if (isTrashBin && isTooCloseToDoor(hx, hz)) return false;
      }
      const exitDist = isTrashBin ? 0.92 : 0.95;
      let ex = Number.isFinite(h.exitX) ? h.exitX : (hx + Math.sin(yaw) * exitDist);
      let ez = Number.isFinite(h.exitZ) ? h.exitZ : (hz - Math.cos(yaw) * exitDist);
      let ey = Number.isFinite(h.exitY) ? h.exitY : hy;
      if (!indoor) {
        const clExit = snapOutdoorAnchorClear(ex, ey, ez, 0.34, false);
        if (!clExit && isTrashBin) return false;
        if (clExit) { ex = clExit.x; ey = clExit.y; ez = clExit.z; }
      }

      let sackSide = 0;
      if (isTrashBin) {
        const cy = Math.cos(yaw), sy = Math.sin(yaw);
        const bx = -sy, bz = cy;
        const rx1 = hx + cy * 0.54 + bx * (-0.04), rz1 = hz + sy * 0.54 + bz * (-0.04);
        const lx1 = hx - cy * 0.54 + bx * (-0.04), lz1 = hz - sy * 0.54 + bz * (-0.04);
        if (!hitsSolidCollider(rx1, hy, rz1, 0.20, 0.65, false)) sackSide = 1;
        else if (!hitsSolidCollider(lx1, hy, lz1, 0.20, 0.65, false)) sackSide = -1;
      }

      let binObb = null;
      const binObbY1 = hy + 1.14;
      if (isTrashBin && canRegisterRuntimeBinObbs) {
        binObb = {
          cx: hx, cz: hz,
          hx: 0.40, hz: 0.30,
          rx: Math.cos(yaw), rz: Math.sin(yaw),
          fx: Math.sin(yaw), fz: -Math.cos(yaw),
          y0: hy, y1: binObbY1,
          rad: Math.hypot(0.40, 0.30),
          disabled: false,
          isFurniture: true,
          isTrashBin: true,
          hideSpotId: h.id
        };
        collisionWorld.obbs.push(binObb);
      }

      const defaultLabel = isTrashBin
        ? '诺克维亚街角铁皮垃圾桶'
        : (kind === 'confessional' ? '木制告解室' : (kind === 'wardrobe' ? '雕花衣柜' : '石砌暗龛'));

      seenHideIds.add(h.id);
      hidingSpots.push({
        id: h.id,
        kind,
        label: h.label || defaultLabel,
        exitLabel: isTrashBin ? '推开垃圾桶盖爬出' : '离开暗影藏身处',
        x: Number(hx.toFixed(2)),
        y: Number(hy.toFixed(2)),
        z: Number(hz.toFixed(2)),
        yaw,
        exitX: Number(ex.toFixed(2)),
        exitY: Number(ey.toFixed(2)),
        exitZ: Number(ez.toFixed(2)),
        buildingId: h.buildingId || null,
        indoor,
        proceduralMesh: isTrashBin ? (h.staticMesh !== true) : !!h.proceduralMesh,
        sackSide,
        binObb,
        binObbY1
      });
      if (isTrashBin) trashBinCount++;
      return true;
    }

    const addHidingSpots = (arr, forceKind) => {
      if (!Array.isArray(arr)) return;
      for (let i = 0; i < arr.length; i++) {
        registerHideRecord(arr[i], forceKind);
      }
    };
    addHidingSpots(NS.TRASH_BIN_ANCHORS, 'trash_bin');
    addHidingSpots(staticWorld.trashBins, 'trash_bin');
    addHidingSpots(NS.HIDING_SPOT_ANCHORS);
    addHidingSpots(staticWorld.hidingSpots);
    addHidingSpots(interiors.hidingSpots);

    // 3. Collect, deduplicate & collider-validate Interactive World Props
    const items = [];
    const seenItemIds = new Set();
    const addProps = (arr) => {
      if (!Array.isArray(arr)) return;
      for (let i = 0; i < arr.length; i++) {
        const p = arr[i];
        if (!p || !p.id || seenItemIds.has(p.id)) continue;
        const type = p.type || p.kind || 'bottle';
        const meta = ITEM_META[type] || ITEM_META.bottle;
        let px = Number(p.x) || 0, pz = Number(p.z) || 0;
        let py = Number.isFinite(p.y) ? p.y : getGroundHeight(px, pz);
        const indoor = !!p.indoor;
        if (!indoor) {
          // Note: tabletop outdoor items may sit slightly above ground (p.y > gy + 0.35); only snap ground-level outdoor items if embedded in solid buildings
          const isTabletop = Number.isFinite(p.y) && (p.y - getGroundHeight(px, pz, p.y + 0.5)) > 0.38;
          if (!isTabletop) {
            const cl = snapOutdoorAnchorClear(px, py, pz, 0.24, true);
            if (!cl) continue;
            px = cl.x; py = cl.y; pz = cl.z;
          } else if (hitsSolidCollider(px, py, pz, 0.20, 1.2, true)) {
            const cl = snapOutdoorAnchorClear(px, py, pz, 0.26, false);
            if (!cl) continue;
            px = cl.x; py = cl.y; pz = cl.z;
          }
        }
        seenItemIds.add(p.id);
        items.push({
          id: p.id,
          type,
          label: p.label || meta.label,
          title: p.title || meta.title || meta.label,
          text: p.text || meta.text || '',
          x: px,
          y: py,
          z: pz,
          yaw: Number(p.yaw) || 0,
          buildingId: p.buildingId || null,
          indoor,
          picked: false,
          respawnTimer: 0
        });
      }
    };
    addProps(NS.PROP_ANCHORS);
    addProps(staticWorld.propAnchors);
    addProps(interiors.propAnchors);

    // 3B. Guarantee 56+ indoor First-Aid Kits (medkit) across enterable convenience shops, pharmacies, cafes, taverns, workshops & apartments!
    // Uses physical counter/tabletop anchors from interiors.js first, and deterministically tops up inside staticWorld.buildings / NS.BUILDINGS if < 56.
    let indoorMedkitCount = 0;
    const medkitBuildings = new Set();
    for (let i = 0; i < items.length; i++) {
      if (items[i].indoor && items[i].type === 'medkit') {
        indoorMedkitCount++;
        if (items[i].buildingId) medkitBuildings.add(items[i].buildingId);
      }
    }
    if (indoorMedkitCount < 56) {
      const bldgSource = (Array.isArray(staticWorld.buildings) && staticWorld.buildings.length)
        ? staticWorld.buildings
        : (Array.isArray(NS.BUILDINGS) ? NS.BUILDINGS : []);
      const bldgL2W = typeof NS.buildingLocalToWorld === 'function'
        ? NS.buildingLocalToWorld
        : function (b, lx, ly, lz) {
            const c = Math.cos(b.yaw || 0), s = Math.sin(b.yaw || 0);
            return [(b.cx || 0) + lx * c + lz * s, (b.floorY || 0) + ly, (b.cz || 0) + lx * s - lz * c];
          };
      const enterableBldgs = bldgSource.filter((b) => b && b.enterable !== false && b.interiorType !== 'nave' && b.interiorType !== 'crypt');
      for (let pass = 0; pass < 2 && indoorMedkitCount < 56; pass++) {
        for (let bi = 0; bi < enterableBldgs.length && indoorMedkitCount < 56; bi++) {
          const b = enterableBldgs[bi];
          if (pass === 0 && medkitBuildings.has(b.id)) continue;
          const floorY = Number.isFinite(b.floorY) ? b.floorY : 0;
          const wt = Number.isFinite(b.wallThickness) ? b.wallThickness : 0.55;
          const halfW = Math.max(1.2, (b.width || 10) * 0.5 - wt - 0.85);
          const halfD = Math.max(1.2, (b.depth || 10) * 0.5 - wt - 0.85);
          const doorLx = (Array.isArray(b.doors) && b.doors[0] && Number.isFinite(b.doors[0].lx)) ? b.doors[0].lx : 0;
          let placedX = null, placedY = floorY + 0.86, placedZ = null, placedYaw = Number(b.yaw) || 0;

          // First preference: sit beside an existing indoor counter/tabletop prop anchor in the same building
          for (let ii = 0; ii < items.length; ii++) {
            const ref = items[ii];
            if (!ref.indoor || ref.buildingId !== b.id || ref.type === 'medkit') continue;
            if (ref.y < floorY + 0.40 || ref.y > floorY + 1.25) continue;
            const side = (pass === 0 ? 1 : -1) * 0.28;
            const cx = ref.x + Math.cos(ref.yaw || 0) * side;
            const cz = ref.z + Math.sin(ref.yaw || 0) * side;
            if (!isTooCloseToDoor(cx, cz) && !hitsSolidCollider(cx, ref.y + 0.12, cz, 0.14, 0.35, true)) {
              placedX = cx; placedY = ref.y; placedZ = cz; placedYaw = ref.yaw || placedYaw;
              break;
            }
          }

          // Fallback: deterministic indoor counter/table height spot (floorY + 0.86m) clear of doors & walls
          if (placedX === null) {
            const probes = pass === 0
              ? [[clamp(-halfW * 0.48, -3.2, 3.2), -halfD * 0.42], [clamp(halfW * 0.48, -3.2, 3.2), -halfD * 0.42], [0, -halfD * 0.35]]
              : [[clamp(halfW * 0.52, -3.2, 3.2), halfD * 0.12], [clamp(-halfW * 0.52, -3.2, 3.2), halfD * 0.12]];
            for (let pi = 0; pi < probes.length; pi++) {
              const lx = probes[pi][0], lz = probes[pi][1];
              if (Math.abs(lx - doorLx) < 1.1 && lz > halfD - 1.6) continue;
              const wp = bldgL2W(b, lx, 0.86, lz);
              if (!Number.isFinite(wp[0]) || !Number.isFinite(wp[2])) continue;
              if (hitsSolidCollider(wp[0], floorY + 0.92, wp[2], 0.22, 0.65, true)) continue;
              placedX = wp[0]; placedY = wp[1]; placedZ = wp[2];
              break;
            }
          }

          if (placedX !== null) {
            const id = 'medkit_in_' + b.id + '_' + pass;
            if (!seenItemIds.has(id)) {
              seenItemIds.add(id);
              items.push({
                id,
                type: 'medkit',
                label: ITEM_META.medkit.label,
                title: ITEM_META.medkit.label,
                text: '',
                x: Number(placedX.toFixed(3)),
                y: Number(placedY.toFixed(3)),
                z: Number(placedZ.toFixed(3)),
                yaw: placedYaw,
                buildingId: b.id,
                indoor: true,
                picked: false,
                respawnTimer: 0
              });
              indoorMedkitCount++;
              medkitBuildings.add(b.id);
            }
          }
        }
      }
    }

    // 4. Dynamically populate NOCTURNE.ALLEY_SPOTS & NOCTURNE.SOTTOPORTEGHI with collider-verified dark-alley wardrobes, benches & survival items!
    const alleySpots = [].concat(
      Array.isArray(NS.ALLEY_SPOTS) ? NS.ALLEY_SPOTS : [],
      Array.isArray(NS.SOTTOPORTEGHI) ? NS.SOTTOPORTEGHI : []
    );
    const ALLEY_ITEM_CYCLE = ['bottle', 'candle', 'bottle', 'umbrella', 'stamina_vial', 'bell', 'bottle', 'espresso'];
    let proceduralHideCount = 0;
    let proceduralSeatCount = 0;
    for (let i = 0; i < alleySpots.length; i++) {
      const sp = alleySpots[i];
      if (!sp || !Number.isFinite(sp.x) || !Number.isFinite(sp.z)) continue;
      const ayaw = Number(sp.yaw) || 0;
      const rx = Math.cos(ayaw), rz = Math.sin(ayaw);
      const fx = Math.sin(ayaw), fz = -Math.cos(ayaw);
      const baseRefY = Number.isFinite(sp.y) ? sp.y : 0;

      // (a) Every 2nd alley spot: place a dark-alley wooden shuttered wardrobe hiding spot tucked safely along the alley side
      if ((i % 2) === 0 && proceduralHideCount < 14) {
        const hideId = 'alley_hide_' + (sp.id || i);
        if (!seenHideIds.has(hideId)) {
          const candX = sp.x + rx * 0.72;
          const candZ = sp.z + rz * 0.72;
          const cl = snapOutdoorAnchorClear(candX, baseRefY, candZ, 0.44, false);
          if (cl && Math.hypot(cl.x - sp.x, cl.z - sp.z) < 7.5) {
            let tooClose = false;
            for (let hi = 0; hi < hidingSpots.length; hi++) {
              if (Math.hypot(hidingSpots[hi].x - cl.x, hidingSpots[hi].z - cl.z) < 6.0) { tooClose = true; break; }
            }
            const faceYaw = ayaw - PI * 0.5;
            const exCand = snapOutdoorAnchorClear(cl.x + Math.sin(faceYaw) * 0.92, cl.y, cl.z - Math.cos(faceYaw) * 0.92, 0.36, false);
            if (!tooClose && exCand) {
              seenHideIds.add(hideId);
              hidingSpots.push({
                id: hideId,
                kind: 'wardrobe',
                label: '暗巷百叶木柜',
                x: Number(cl.x.toFixed(2)),
                y: Number(cl.y.toFixed(2)),
                z: Number(cl.z.toFixed(2)),
                yaw: faceYaw,
                exitX: Number(exCand.x.toFixed(2)),
                exitY: Number(exCand.y.toFixed(2)),
                exitZ: Number(exCand.z.toFixed(2)),
                buildingId: null,
                indoor: false,
                proceduralMesh: true
              });
              proceduralHideCount++;
            }
          }
        }
      }

      // (b) Odd alley spots: place a sittable dark-alley wooden crate/stone bench
      if ((i % 2) === 1 && proceduralSeatCount < 14) {
        const seatId = 'alley_seat_' + (sp.id || i);
        if (!seenSeatIds.has(seatId)) {
          const candX = sp.x - rx * 0.68;
          const candZ = sp.z - rz * 0.68;
          const cl = snapOutdoorAnchorClear(candX, baseRefY, candZ, 0.44, false);
          if (cl && Math.hypot(cl.x - sp.x, cl.z - sp.z) < 7.5) {
            let tooClose = false;
            for (let si = 0; si < seats.length; si++) {
              if (Math.hypot(seats[si].x - cl.x, seats[si].z - cl.z) < 6.0) { tooClose = true; break; }
            }
            const faceYaw = ayaw + PI * 0.5;
            const standCheck = snapOutdoorAnchorClear(cl.x + Math.sin(faceYaw) * 0.58, cl.y, cl.z - Math.cos(faceYaw) * 0.58, 0.34, false);
            if (!tooClose && standCheck) {
              seenSeatIds.add(seatId);
              seats.push({
                id: seatId,
                kind: 'bench',
                label: '暗巷木箱长凳',
                x: Number(cl.x.toFixed(2)),
                y: Number(cl.y.toFixed(2)),
                z: Number(cl.z.toFixed(2)),
                yaw: faceYaw,
                seatHeight: 0.45,
                buildingId: null,
                indoor: false,
                proceduralMesh: true,
                bypassedObbs: [],
                bypassedCircles: []
              });
              proceduralSeatCount++;
            }
          }
        }
      }

      // (c) Place a survival pickup (bottle, candle, umbrella, tonic, bell, espresso) along the alley corridor
      if (i < 24) {
        const itemId = 'alley_prop_' + (sp.id || i);
        if (!seenItemIds.has(itemId)) {
          const pType = ALLEY_ITEM_CYCLE[i % ALLEY_ITEM_CYCLE.length];
          const meta = ITEM_META[pType] || ITEM_META.bottle;
          const candX = sp.x + fx * 1.45 + rx * ((i % 2 === 0 ? -1 : 1) * 0.45);
          const candZ = sp.z + fz * 1.45 + rz * ((i % 2 === 0 ? -1 : 1) * 0.45);
          const cl = snapOutdoorAnchorClear(candX, baseRefY, candZ, 0.30, false);
          if (cl && Math.hypot(cl.x - sp.x, cl.z - sp.z) < 8.0) {
            let tooClose = false;
            for (let ii = 0; ii < items.length; ii++) {
              if (Math.hypot(items[ii].x - cl.x, items[ii].z - cl.z) < 3.0) { tooClose = true; break; }
            }
            if (!tooClose) {
              seenItemIds.add(itemId);
              items.push({
                id: itemId,
                type: pType,
                label: meta.label,
                title: meta.title || meta.label,
                text: meta.text || '',
                x: Number(cl.x.toFixed(2)),
                y: Number(cl.y.toFixed(2)),
                z: Number(cl.z.toFixed(2)),
                yaw: ayaw,
                buildingId: null,
                indoor: false,
                picked: false,
                respawnTimer: 0
              });
            }
          }
        }
      }
    }

    // 5. Round 8 Guarantee: ensure >= 90 collider-verified Venetian street trash bins (trash_bin) across all urban districts!
    // Uses @world-arch's TRASH_BIN_ANCHORS / HIDING_SPOT_ANCHORS first, and deterministically tops up along building walls if < 90.
    if (trashBinCount < 90) {
      const candidateVolumes = [].concat(
        Array.isArray(NS.URBAN_VOLUMES) ? NS.URBAN_VOLUMES : [],
        Array.isArray(staticWorld.urbanVolumes) ? staticWorld.urbanVolumes : [],
        Array.isArray(NS.BUILDINGS) ? NS.BUILDINGS : []
      );
      let synthIdx = 0;
      const tryPlaceFlushWallBin = (wx, wz, outYaw) => {
        if (trashBinCount >= 92) return false;
        if (isTooCloseToDoor(wx, wz)) return false;
        const gy = getGroundHeight(wx, wz, 1.5);
        if (!Number.isFinite(gy) || gy <= waterFloorBase || gy > 22.0) return false;
        if (hitsSolidCollider(wx, gy, wz, 0.43, 1.75, false)) return false;
        // Require >= 1.75m open walking corridor in front of the bin so it never chokes narrow alleys!
        const fx = Math.sin(outYaw), fz = -Math.cos(outYaw);
        const front1X = wx + fx * 0.95, front1Z = wz + fz * 0.95;
        const front2X = wx + fx * 1.70, front2Z = wz + fz * 1.70;
        const gyF1 = getGroundHeight(front1X, front1Z, gy + 0.8);
        const gyF2 = getGroundHeight(front2X, front2Z, gy + 0.8);
        if (!Number.isFinite(gyF1) || gyF1 <= waterFloorBase || Math.abs(gyF1 - gy) > 0.85) return false;
        if (!Number.isFinite(gyF2) || gyF2 <= waterFloorBase || Math.abs(gyF2 - gy) > 0.95) return false;
        if (hitsSolidCollider(front1X, gyF1, front1Z, 0.38, 1.75, false)) return false;
        if (hitsSolidCollider(front2X, gyF2, front2Z, 0.36, 1.75, false)) return false;
        for (let hi = 0; hi < hidingSpots.length; hi++) {
          if (Math.hypot(hidingSpots[hi].x - wx, hidingSpots[hi].z - wz) < 7.5) return false;
        }
        return registerHideRecord({
          id: 'hide_bin_auto_' + (synthIdx++),
          kind: 'trash_bin',
          label: '诺克维亚街角铁皮垃圾桶',
          x: wx, y: gy, z: wz, yaw: outYaw,
          exitX: front1X, exitY: gyF1, exitZ: front1Z,
          indoor: false, buildingId: null
        }, 'trash_bin');
      };

      for (let vi = 0; vi < candidateVolumes.length && trashBinCount < 92; vi++) {
        const v = candidateVolumes[vi];
        if (!v) continue;
        const cx = v.cx !== undefined ? v.cx : v.x;
        const cz = v.cz !== undefined ? v.cz : v.z;
        const hw = (v.width !== undefined ? v.width : (v.hx ? v.hx * 2 : 10)) * 0.5;
        const hd = (v.depth !== undefined ? v.depth : (v.hz ? v.hz * 2 : 10)) * 0.5;
        if (!Number.isFinite(cx) || !Number.isFinite(cz) || Math.hypot(cx, cz) > 395.0) continue;
        const vyaw = v.yaw || 0;
        const c = Math.cos(vyaw), s = Math.sin(vyaw);
        const fx = Math.sin(vyaw), fz = -Math.cos(vyaw);
        // Probe 4 corner-flank wall positions (~0.56m proud of wall face, inset 1.2m from corner quoin)
        const insetW = Math.max(0.4, hw - 1.25);
        const insetD = Math.max(0.4, hd - 1.25);
        const sideIdx = vi % 4;
        const sides = [
          [cx + fx * (hd + 0.56) + c * insetW * ((vi % 2) ? 1 : -1), cz + fz * (hd + 0.56) + s * insetW * ((vi % 2) ? 1 : -1), vyaw],
          [cx - fx * (hd + 0.56) - c * insetW * ((vi % 2) ? 1 : -1), cz - fz * (hd + 0.56) - s * insetW * ((vi % 2) ? 1 : -1), vyaw + PI],
          [cx + c * (hw + 0.56) + fx * insetD * ((vi % 2) ? 1 : -1), cz + s * (hw + 0.56) + fz * insetD * ((vi % 2) ? 1 : -1), vyaw + PI * 0.5],
          [cx - c * (hw + 0.56) - fx * insetD * ((vi % 2) ? 1 : -1), cz - s * (hw + 0.56) - fz * insetD * ((vi % 2) ? 1 : -1), vyaw - PI * 0.5]
        ];
        for (let k = 0; k < 4 && trashBinCount < 92; k++) {
          const pr = sides[(sideIdx + k) % 4];
          if (tryPlaceFlushWallBin(pr[0], pr[1], pr[2])) break;
        }
      }

      // Secondary pass over normObbs if urbanVolumes wasn't exported on NS
      for (let oi = 0; oi < normObbs.length && trashBinCount < 92; oi++) {
        const ob = normObbs[oi];
        if (!ob || ob.disabled || (ob.y1 - ob.y0) < 4.5 || ob.hx < 2.2 || ob.hz < 2.2) continue;
        if (Math.hypot(ob.cx, ob.cz) > 395.0) continue;
        const oyaw = Math.atan2(ob.rz, ob.rx);
        const insetW = Math.max(0.4, ob.hx - 1.15);
        const wx = ob.cx + ob.fx * (ob.hz + 0.56) + ob.rx * insetW * ((oi % 2) ? 1 : -1);
        const wz = ob.cz + ob.fz * (ob.hz + 0.56) + ob.rz * insetW * ((oi % 2) ? 1 : -1);
        tryPlaceFlushWallBin(wx, wz, oyaw);
      }
    }

    // Runtime state
    const projectiles = [];
    const activeDecoys = [];
    const shards = [];

    const st = {
      seated: false,
      activeSeatId: null,
      activeSeat: null,
      hiding: false,
      activeHideSpotId: null,
      activeHideSpot: null,
      heldItem: null,
      medkitCount: 0,
      _qaMedkitLock: false,
      umbrellaOpen: false,
      calmTimer: 0,
      rainPatterTimer: 0,
      lastTime: 0,
      lastPlayerPos: [0, 0, 0],
      lastPlayerInjured: false,
      playerMoving: false,
      playerSprinting: false,
      playerSpeed: 0,
      firstPerson: false,
      camPos: [0, 1.62, 0],
      camFwd: [0, 0, -1],
      hasCamPose: false,
      lastVisibleStaticCount: 0,
      lastTotalStaticCount: 0
    };


    // ========================================================================
    // LANTERN RISK / REWARD SYSTEM (lantern-design, brief #166)
    // Story Mode only (LS.active). Free-Roam: inert scenic option, zero penalties.
    //  - Lamp-pool coverage grid (168 street lamps + 184 interior lights)
    //  - Dread meter -> panic gasp position ping to the Killer
    //  - Unlit-run stumble (noise ping 26m + 0.8s slowdown)
    //  - 1.5s lantern flare (stun Killer <= 6m front cone 1.8s; 60m beacon; 6s gutter recharge)
    //  - Limited lamp oil (5 min lit burn) + 30 oil-can pickups (auto-collect on walk-over)
    //  - Light-gated story traces (blood trails, chalk crow sigils, torn diary pages)
    // Zero per-frame heap allocations in the steady loop (preallocated LS / scratch / results).
    // ========================================================================
    const LT = {
      ACTIVE_DARK: 0.35,        // storyDarkness threshold for story-dark rules
      LIT_RADIUS: 26.5,         // bright warm handheld lantern pool (m) so alleys & trash bins read clearly!
      LIT_MUL: 1.85,            // elevated handheld lantern intensity multiplier when lit
      SPUTTER_RADIUS: 12.5,     // low-oil sputter radius
      GUTTER_RADIUS: 7.0,       // just after flare
      FLARE_RADIUS: 34.0,       // high-reach flare burst radius
      EMBER_RADIUS: 1.45,       // X shutter ember (<= 1.6m stealth dark!)
      EMBER_MUL: 0.06,          // X shutter ember multiplier (<= 0.08 stealth dark!)
      FLARE_DUR: 1.5,
      GUTTER_DUR: 6.0,
      FLARE_RANGE: 6.0,
      FLARE_CONE_COS: 0.5,      // +-60 deg
      FLARE_STUN: 1.8,
      FLARE_BEACON: 60.0,
      FLARE_OIL: 0.10,
      FLARE_DREAD_RELIEF: 0.35,
      OIL_BURN_PER_SEC: 1.0 / 300.0,
      OIL_LOW: 0.15,
      OIL_CAN_REFILL: 0.45,
      OIL_CAN_RESPAWN: 90.0,
      OIL_ACT_MERCY: 0.5,
      DREAD_RISE: 0.035,        // /s unlit away from lamps (~28.5s calm -> panic)
      DREAD_KILLER_GAIN: 2.0,   // x(1 + gain*prox)
      DREAD_HUNT_MUL: 1.35,     // Killer STALK / SEARCH / CHASE / INVESTIGATE
      DREAD_HIDE_MUL: 0.40,     // inside bin / wardrobe
      DREAD_FALL_LIT: 0.08,
      DREAD_FALL_LAMP: 0.14,
      DREAD_FALL_CALM: 0.12,
      DREAD_FALL_INACTIVE: 0.25,
      PANIC_DUR: 2.2,
      PANIC_COOLDOWN: 10.0,
      PANIC_AFTER: 0.72,
      PANIC_PING: 48.0,
      PANIC_PING_HIDING: 30.0,
      STUMBLE_GRACE: 1.2,       // matches the 1.2s X corner-slip
      STUMBLE_RATE: 0.28,
      STUMBLE_DREAD_RATE: 0.35,
      STUMBLE_SLOW: 0.8,
      STUMBLE_SPEEDMUL: 0.35,
      STUMBLE_PING: 26.0,
      DARK_RUN_SPEED: 7.4,
      DARK_RUN_SPEED_INDOOR: 5.0,
      UNLIT_RUN_SPEED: 5.6,     // any unlit movement faster than this counts as running
      REVEAL_FRACTION: 0.54,    // clue reveal radius = lightRadius * 0.54 (26.5m -> ~14.3m)
      REVEAL_FWD_DOT: 0.15,
      LAMP_REVEAL: 0.45
    };

    const HINT = {
      NONE: '',
      PANIC: '惊恐失声！凶影循声而来 · 快点亮提灯或冲向路灯!',
      DREAD: '黑暗令你心悸加剧 · 点亮提灯 (X) 或站到路灯下平复',
      STUMBLE: '黑暗中狂奔极易滑倒 · 放慢脚步或点灯',
      OIL_EMPTY: '灯油耗尽 · 寻找街角灯油罐 (路灯下仍可辨认线索)',
      OIL_LOW: '灯油将尽 · 寻找街角灯油罐',
      GUTTER: '提灯强光后正在复燃…',
      DARK: '熄灯潜行 · 只能看清 3–5 米轮廓，线索无法辨认',
      LAMP: '路灯光圈 · 驱散恐惧但极易暴露位置',
      LIT: '提灯照亮 · 可辨认线索，但凶影远远就能望见'
    };

    const LS = {
      active: false,
      storyMode: false,
      storyDarkness: 0,
      emitting: true,
      lanternLit: true,
      lampLit01: 0,
      underLamp: false,
      revealLit: true,
      lightRadius: 26.5,
      lightMul: 1.85,
      dread: 0,
      dreadStage: 0,
      vignette: 0,
      heartbeat01: 0,
      whisper01: 0,
      shake01: 0,
      panic: false,
      panicTimer: 0,
      justPanicked: false,
      flareState: 'ready',
      flare01: 0,
      gutter01: 0,
      flareReady: true,
      flareRecharge01: 1,
      justFlared: false,
      justFlareStunned: false,
      oil: 1.0,
      oilLow: false,
      oilEmpty: false,
      justRefilled: false,
      oilCansCollected: 0,
      forceShutter: false,
      speedMul: 1.0,
      stumbleTimer: 0,
      stumbleRisk01: 0,
      justStumbled: false,
      darkRunAllowed: false,
      darkRunSpeed: LT.DARK_RUN_SPEED,
      hint: '',
      toast: '',
      lightCluesFound: 0,
      counters: { flares: 0, flareStuns: 0, panics: 0, stumbles: 0, refills: 0 }
    };

    const lr = {
      wasStory: false,
      forceStory: null,       // QA override (true/false/null)
      forceDark: -1,          // QA override for storyDarkness when no weather director
      oil: 1.0,
      flareT: -1,
      gutterT: -1,
      flareHit: false,
      panicCooldown: 0,
      darkRunTime: 0,
      stumbleMeter: 0,
      stumbleThreshold: 0.8,
      rng: 0x5eed1e55 >>> 0,
      px: 0, py: 0, pz: 0,
      yaw: 0,
      stealth: false,
      indoor: false,
      lastActIndex: -1,
      shutterSent: false,
      pendFlared: false,
      pendStunned: false
    };
    function lrRand() {
      lr.rng = (lr.rng + 0x6d2b79f5) >>> 0;
      let t = lr.rng;
      t = Math.imul(t ^ (t >>> 15), 1 | t);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    function smooth01(e0, e1, x) {
      const t = clamp((x - e0) / (e1 - e0), 0, 1);
      return t * t * (3 - 2 * t);
    }

    // --- Lamp pool coverage grid -------------------------------------------
    const LAMP_CELL = 12.0;
    const lampLights = [];
    const lampGrid = new Map();
    function lampCellKey(cx, cz) { return (cx + 4096) * 8192 + (cz + 4096); }
    function addLampLight(L, isIndoor) {
      if (!L || !Number.isFinite(L.x) || !Number.isFinite(L.z)) return;
      const rad = Number.isFinite(L.radius) ? L.radius : 12.0;
      const inten = Number.isFinite(L.intensity) ? clamp(L.intensity, 0.7, 1.25) : 1.0;
      const pool = isIndoor ? clamp(rad * 0.55 * inten, 2.2, 7.5) : clamp(rad * 0.42, 2.2, 8.5);
      const rec = { x: L.x, y: Number.isFinite(L.y) ? L.y : 3.0, z: L.z, pool, indoor: !!isIndoor };
      const idx = lampLights.length;
      lampLights.push(rec);
      const c0x = Math.floor((rec.x - pool) / LAMP_CELL), c1x = Math.floor((rec.x + pool) / LAMP_CELL);
      const c0z = Math.floor((rec.z - pool) / LAMP_CELL), c1z = Math.floor((rec.z + pool) / LAMP_CELL);
      for (let cx = c0x; cx <= c1x; cx++) {
        for (let cz = c0z; cz <= c1z; cz++) {
          const key = lampCellKey(cx, cz);
          let arr = lampGrid.get(key);
          if (!arr) { arr = []; lampGrid.set(key, arr); }
          arr.push(idx);
        }
      }
    }
    if (Array.isArray(staticWorld.lights)) {
      for (let i = 0; i < staticWorld.lights.length; i++) addLampLight(staticWorld.lights[i], !!staticWorld.lights[i].indoor);
    }
    if (Array.isArray(interiors.lights)) {
      for (let i = 0; i < interiors.lights.length; i++) addLampLight(interiors.lights[i], true);
    }
    // Coverage 0..1 of static lamp pools at a point. indoorFlag: true/false filters, undefined = any.
    function lampCoverage(x, y, z, indoorFlag) {
      const arr = lampGrid.get(lampCellKey(Math.floor(x / LAMP_CELL), Math.floor(z / LAMP_CELL)));
      if (!arr) return 0;
      let best = 0;
      for (let i = 0; i < arr.length; i++) {
        const L = lampLights[arr[i]];
        if (indoorFlag === true && !L.indoor) continue;
        if (indoorFlag === false && L.indoor) continue;
        const dx = x - L.x, dz = z - L.z;
        const dyx = Math.abs(y - L.y) - 2.6; // lamp heads 3-6m up still pool on the cobbles below
        const dy = dyx > 0 ? dyx : 0;
        const d = Math.sqrt(dx * dx + dz * dz + dy * dy);
        if (d >= L.pool) continue;
        const cov = 1.0 - smooth01(L.pool * 0.55, L.pool, d);
        if (cov > best) { best = cov; if (best >= 0.999) break; }
      }
      return best;
    }

    // --- Zero-alloc mesh emitters for oil cans & light clues ----------------
    const _bxC = new Float64Array(24);
    // face table: 4 corner indices (bit0=x, bit1=y, bit2=z) + local normal + tangent axis (0 = local X, 1 = local Z)
    const BOX_FACES = [
      4, 5, 7, 6,   0, 0, 1,  0,
      1, 0, 2, 3,   0, 0, -1, 0,
      5, 1, 3, 7,   1, 0, 0,  1,
      0, 4, 6, 2,  -1, 0, 0,  1,
      6, 7, 3, 2,   0, 1, 0,  0,
      0, 1, 5, 4,   0, -1, 0, 0
    ];
    function writeVtx(out, o, x, y, z, nx, ny, nz, tx, ty, tz, u, v, lay, ao, r, g, b, em) {
      out[o] = x; out[o + 1] = y; out[o + 2] = z;
      out[o + 3] = nx; out[o + 4] = ny; out[o + 5] = nz;
      out[o + 6] = tx; out[o + 7] = ty; out[o + 8] = tz; out[o + 9] = 1;
      out[o + 10] = u; out[o + 11] = v; out[o + 12] = lay; out[o + 13] = ao;
      out[o + 14] = r; out[o + 15] = g; out[o + 16] = b; out[o + 17] = em;
      return o + STRIDE;
    }
    function emitBoxNA(out, o, cx, cy, cz, hx, hy, hz, yaw, lay, r, g, b, ao, em) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      for (let i = 0; i < 8; i++) {
        const lx = (i & 1) ? hx : -hx, ly = (i & 2) ? hy : -hy, lz = (i & 4) ? hz : -hz;
        _bxC[i * 3] = cx + lx * c + lz * s;
        _bxC[i * 3 + 1] = cy + ly;
        _bxC[i * 3 + 2] = cz - lx * s + lz * c;
      }
      for (let f = 0; f < 6; f++) {
        const fb = f * 8;
        const lnx = BOX_FACES[fb + 4], lny = BOX_FACES[fb + 5], lnz = BOX_FACES[fb + 6];
        const nx = lnx * c + lnz * s, ny = lny, nz = -lnx * s + lnz * c;
        const tx = BOX_FACES[fb + 7] ? s : c, tz = BOX_FACES[fb + 7] ? c : -s;
        const a = BOX_FACES[fb] * 3, bI = BOX_FACES[fb + 1] * 3, d = BOX_FACES[fb + 2] * 3, e = BOX_FACES[fb + 3] * 3;
        o = writeVtx(out, o, _bxC[a], _bxC[a + 1], _bxC[a + 2], nx, ny, nz, tx, 0, tz, 0, 0, lay, ao, r, g, b, em);
        o = writeVtx(out, o, _bxC[bI], _bxC[bI + 1], _bxC[bI + 2], nx, ny, nz, tx, 0, tz, 1, 0, lay, ao, r, g, b, em);
        o = writeVtx(out, o, _bxC[d], _bxC[d + 1], _bxC[d + 2], nx, ny, nz, tx, 0, tz, 1, 1, lay, ao, r, g, b, em);
        o = writeVtx(out, o, _bxC[a], _bxC[a + 1], _bxC[a + 2], nx, ny, nz, tx, 0, tz, 0, 0, lay, ao, r, g, b, em);
        o = writeVtx(out, o, _bxC[d], _bxC[d + 1], _bxC[d + 2], nx, ny, nz, tx, 0, tz, 1, 1, lay, ao, r, g, b, em);
        o = writeVtx(out, o, _bxC[e], _bxC[e + 1], _bxC[e + 2], nx, ny, nz, tx, 0, tz, 0, 1, lay, ao, r, g, b, em);
      }
      return o;
    }
    // Flat +Y ground decal quad (CCW seen from above)
    function emitDecalNA(out, o, cx, cy, cz, hx, hz, yaw, lay, r, g, b, ao, em) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const ax = cx + (-hx) * c + (-hz) * s, az = cz - (-hx) * s + (-hz) * c;
      const bx = cx + (-hx) * c + (hz) * s,  bz = cz - (-hx) * s + (hz) * c;
      const dx = cx + (hx) * c + (hz) * s,   dz = cz - (hx) * s + (hz) * c;
      const ex = cx + (hx) * c + (-hz) * s,  ez = cz - (hx) * s + (-hz) * c;
      o = writeVtx(out, o, ax, cy, az, 0, 1, 0, c, 0, -s, 0, 0, lay, ao, r, g, b, em);
      o = writeVtx(out, o, bx, cy, bz, 0, 1, 0, c, 0, -s, 0, 1, lay, ao, r, g, b, em);
      o = writeVtx(out, o, dx, cy, dz, 0, 1, 0, c, 0, -s, 1, 1, lay, ao, r, g, b, em);
      o = writeVtx(out, o, ax, cy, az, 0, 1, 0, c, 0, -s, 0, 0, lay, ao, r, g, b, em);
      o = writeVtx(out, o, dx, cy, dz, 0, 1, 0, c, 0, -s, 1, 1, lay, ao, r, g, b, em);
      o = writeVtx(out, o, ex, cy, ez, 0, 1, 0, c, 0, -s, 1, 0, lay, ao, r, g, b, em);
      return o;
    }
    function renderOilCan(out, o, x, y, z, yaw) {
      // Dented tin lamp-oil can (~0.16 x 0.24 x 0.10 m) with brass cap, spout & wire handle
      o = emitBoxNA(out, o, x, y + 0.120, z, 0.080, 0.120, 0.050, yaw, 4, 0.42, 0.10, 0.07, 0.86, 0.0);
      o = emitBoxNA(out, o, x, y + 0.004, z, 0.084, 0.004, 0.054, yaw, 4, 0.16, 0.15, 0.14, 0.70, 0.0);
      const c = Math.cos(yaw), s = Math.sin(yaw);
      o = emitBoxNA(out, o, x + c * 0.045, y + 0.262, z - s * 0.045, 0.018, 0.022, 0.018, yaw, 11, 0.96, 0.78, 0.42, 0.92, 0.12);
      o = emitBoxNA(out, o, x - c * 0.040, y + 0.268, z + s * 0.040, 0.010, 0.030, 0.010, yaw + 0.5, 4, 0.30, 0.30, 0.31, 0.90, 0.0);
      o = emitBoxNA(out, o, x, y + 0.305, z, 0.060, 0.006, 0.006, yaw, 4, 0.22, 0.22, 0.24, 0.90, 0.0);
      return o;
    }
    function renderLightClue(out, o, cl, revealed) {
      const em = revealed ? 0.28 : 0.0; // faint luminol-like pop when caught in the lantern pool
      const y = cl.y + 0.012;
      if (cl.kind === 'blood') {
        for (let i = 0; i < 7; i++) {
          const t = i / 6;
          const ox = Math.sin(cl.yaw) * (t - 0.5) * 2.6 + Math.cos(cl.yaw) * Math.sin(i * 2.3) * 0.18;
          const oz = -Math.cos(cl.yaw) * (t - 0.5) * 2.6 + Math.sin(cl.yaw) * Math.sin(i * 2.3) * 0.18;
          const sz = 0.05 + 0.06 * ((i * 37) % 5) / 5;
          o = emitDecalNA(out, o, cl.x + ox, y + i * 0.0004, cl.z + oz, sz, sz * 1.4, cl.yaw + i * 0.7, 7, 0.20, 0.015, 0.012, 0.80, em);
        }
      } else if (cl.kind === 'bootprint') {
        for (let i = 0; i < 6; i++) {
          const side = (i % 2) ? 0.13 : -0.13;
          const ox = Math.sin(cl.yaw) * (i - 2.5) * 0.62 + Math.cos(cl.yaw) * side;
          const oz = -Math.cos(cl.yaw) * (i - 2.5) * 0.62 + Math.sin(cl.yaw) * side;
          o = emitDecalNA(out, o, cl.x + ox, y + i * 0.0004, cl.z + oz, 0.055, 0.135, cl.yaw, 7, 0.07, 0.05, 0.035, 0.75, em);
        }
      } else if (cl.kind === 'chalk') {
        // Chalk crow sigil: circle of 6 strokes + beak chevron
        for (let i = 0; i < 6; i++) {
          const a = cl.yaw + i * (TAU / 6);
          o = emitDecalNA(out, o, cl.x + Math.cos(a) * 0.42, y + i * 0.0004, cl.z + Math.sin(a) * 0.42, 0.21, 0.018, a + PI * 0.5, 2, 0.86, 0.85, 0.80, 0.92, em);
        }
        o = emitDecalNA(out, o, cl.x + Math.sin(cl.yaw) * 0.10, y + 0.003, cl.z - Math.cos(cl.yaw) * 0.10, 0.24, 0.018, cl.yaw + 0.62, 2, 0.86, 0.85, 0.80, 0.92, em);
        o = emitDecalNA(out, o, cl.x - Math.sin(cl.yaw) * 0.10, y + 0.003, cl.z + Math.cos(cl.yaw) * 0.10, 0.24, 0.018, cl.yaw - 0.62, 2, 0.86, 0.85, 0.80, 0.92, em);
      } else {
        // Torn diary page pinned under a cobble
        o = emitBoxNA(out, o, cl.x, cl.y + 0.006, cl.z, 0.105, 0.004, 0.145, cl.yaw, 15, 0.82, 0.76, 0.62, 0.92, em);
        o = emitBoxNA(out, o, cl.x + Math.cos(cl.yaw) * 0.07, cl.y + 0.028, cl.z - Math.sin(cl.yaw) * 0.07, 0.045, 0.022, 0.040, cl.yaw + 0.4, 2, 0.30, 0.29, 0.27, 0.80, 0.0);
      }
      return o;
    }

    // --- Light-gated story traces (Nightfall Acts 3-5, dormant in Golden Dusk Acts 1-2) --------
    const LIGHT_CLUE_PLAN = [
      { act: 3, bid: 'cathedral', items: [
        { kind: 'blood', d: 4.0, title: '大教堂台阶 · 未干的血迹', text: '暴雨落定后，一道血迹从教堂侧门拖向广场，石缝里还嵌着一片白色鸦羽——十一月送葬人已现身水城。' },
        { kind: 'chalk', d: 8.5, title: '粉笔乌鸦印记', text: '湿石板上画着圆环乌鸦：这是送葬人标记“下一个”的方式，墨迹指向西侧水巷假面工坊。' },
        { kind: 'note', d: 13.0, title: '撕碎的日记残页', text: '“十一点零七分……怀表停在那一刻，夜幕便再也没能散去。”——字迹被雨水晕开。' }
      ] },
      { act: 3, bid: 'arsenale_watchmaker', items: [
        { kind: 'bootprint', d: 4.0, title: '钟表铺门前的泥靴印', text: '一串沉重的靴印在门前来回踱步，鞋跟嵌着运河淤泥：怀表于 11:07:21 鸣响后他便一直在寻索源头。' },
        { kind: 'note', d: 9.0, title: '齿轮包装纸', text: '包装纸背面写着：11 · 07 · 21。墨迹旁是一枚乌鸦火漆印。' }
      ] },
      { act: 3, bid: 'mask_atelier', items: [
        { kind: 'blood', d: 4.0, title: '假面坊门槛 · 石膏混着血', text: '白色石膏粉与暗红血点混在一起，一路滴向工坊雕台：碎裂的白喙母模就在里面。' },
        { kind: 'chalk', d: 8.5, title: '门侧乌鸦粉笔印', text: '粉笔乌鸦的喙指向工坊大门——索菲娅也被标记了。' },
        { kind: 'bootprint', d: 12.5, title: '拐进暗巷的靴印', text: '靴印在此转入窄巷，又绕回工坊门口。熄灯躲藏时记住：他会回来。' }
      ] },
      { act: 4, bid: 'mendicanti_florist', items: [
        { kind: 'note', d: 4.5, title: '花坊订单残页', text: '“四季白玫瑰：秋风、寒霜、残雪，最后才是白玫瑰。”——维奥莱塔的笔迹。' },
        { kind: 'chalk', d: 9.0, title: '花瓣下的粉笔印', text: '被踩烂的白玫瑰花瓣盖住了一枚乌鸦印，喙指向北城纯黑玻璃花房。' }
      ] },
      { act: 4, bid: 'conservatory', items: [
        { kind: 'bootprint', d: 4.0, title: '花房门前湿脚印', text: '赤足与靴印交错，止于花房门口：星盘喷泉的机关要按四季顺序开启。' },
        { kind: 'blood', d: 9.0, title: '玻璃碎片上的血', text: '一块黑玻璃碎片沾着血，像是有人徒手撬过花房的门。' }
      ] },
      { act: 5, bid: 'old_abbey', items: [
        { kind: 'chalk', d: 4.5, title: '修道院门廊乌鸦阵', text: '三只粉笔乌鸦围成圆环：纯黑玻璃、白玫瑰、降E小调——羊皮残卷上的三枚火漆印。' },
        { kind: 'note', d: 9.5, title: '烛泪浸透的祷文', text: '“唯有烛火能让无字的羊皮显影。”残页边缘被烧焦。' }
      ] },
      { act: 5, bid: 'asylum_wing', items: [
        { kind: 'blood', d: 4.0, title: '疗养院门前拖痕', text: '一道长长的拖痕伸进发条疗养院，地上散落着病历编号：十一月七日。' },
        { kind: 'bootprint', d: 9.0, title: '绕院而行的靴印', text: '靴印绕着疗养院走了一整圈——他在找什么人，或是在守着什么。' }
      ] }
    ];
    const lightClues = [];
    const doorList = Array.isArray(interiors.doors) ? interiors.doors : [];
    for (let pi = 0; pi < LIGHT_CLUE_PLAN.length; pi++) {
      const plan = LIGHT_CLUE_PLAN[pi];
      let door = null;
      for (let di = 0; di < doorList.length; di++) {
        if (doorList[di] && doorList[di].buildingId === plan.bid) { door = doorList[di]; break; }
      }
      if (!door || !Number.isFinite(door.cx) || !Number.isFinite(door.cz)) continue;
      // outward normal = -n (door normals point inward)
      let onx = -(Number(door.nx) || 0), onz = -(Number(door.nz) || 0);
      const nl = Math.hypot(onx, onz) || 1;
      onx /= nl; onz /= nl;
      const baseY = Number.isFinite(door.y0) ? door.y0 : 0;
      for (let k = 0; k < plan.items.length; k++) {
        const itm = plan.items[k];
        const lateral = (k % 2 ? 1 : -1) * 0.9;
        const tx = door.cx + onx * itm.d + (-onz) * lateral;
        const tz = door.cz + onz * itm.d + onx * lateral;
        const cl = snapOutdoorAnchorClear(tx, baseY, tz, 0.30, false);
        if (!cl || Math.hypot(cl.x - tx, cl.z - tz) > 4.0) continue;
        lightClues.push({
          id: 'lightclue_' + plan.bid + '_' + k,
          act: plan.act,
          buildingId: plan.bid,
          kind: itm.kind,
          title: itm.title,
          label: itm.title,
          text: itm.text,
          x: Number(cl.x.toFixed(2)),
          y: Number(cl.y.toFixed(2)),
          z: Number(cl.z.toFixed(2)),
          yaw: Math.atan2(onx, -onz),
          indoor: false,
          found: false,
          revealed: false
        });
      }
    }
    NS.LIGHT_CLUES = lightClues;

    // --- Oil cans (beside alley trash bins + act building doors) -------------
    const oilCans = [];
    {
      let binIdx = 0;
      for (let i = 0; i < hidingSpots.length && oilCans.length < 26; i++) {
        const h = hidingSpots[i];
        if (h.kind !== 'trash_bin') continue;
        binIdx++;
        if ((binIdx % 4) !== 1) continue;
        const fx = Math.sin(h.yaw), fz = -Math.cos(h.yaw);
        const rx = Math.cos(h.yaw), rz = Math.sin(h.yaw);
        const side = h.sackSide ? -h.sackSide : 1;
        const tx = h.x + fx * 0.62 + rx * side * 0.62;
        const tz = h.z + fz * 0.62 + rz * side * 0.62;
        const cl = snapOutdoorAnchorClear(tx, h.y, tz, 0.20, false);
        if (!cl || Math.hypot(cl.x - tx, cl.z - tz) > 1.6) continue;
        let tooClose = false;
        for (let j = 0; j < oilCans.length; j++) {
          if (Math.hypot(oilCans[j].x - cl.x, oilCans[j].z - cl.z) < 18.0) { tooClose = true; break; }
        }
        if (tooClose) continue;
        oilCans.push({ id: 'oil_can_' + oilCans.length, x: cl.x, y: cl.y, z: cl.z, yaw: h.yaw + 0.6, picked: false, respawnTimer: 0 });
      }
      for (let i = 0; i < lightClues.length && oilCans.length < 34; i++) {
        const c0 = lightClues[i];
        if (c0.kind !== 'chalk' && c0.kind !== 'bootprint') continue;
        const cl = snapOutdoorAnchorClear(c0.x + Math.cos(c0.yaw) * 1.4, c0.y, c0.z + Math.sin(c0.yaw) * 1.4, 0.20, false);
        if (!cl) continue;
        oilCans.push({ id: 'oil_can_' + oilCans.length, x: cl.x, y: cl.y, z: cl.z, yaw: c0.yaw, picked: false, respawnTimer: 0 });
      }
    }
    NS.OIL_CANS = oilCans;

    const flareOut = { ok: false, reason: '', toast: '', stunned: false, exitStealth: false, scenic: false, killerDist: 999 };
    const FLARE_TOAST_STUN = '提灯强光爆燃！凶影被刺目白光致盲 1.8 秒 · 快逃!';
    const FLARE_TOAST_MISS = '提灯强光爆燃 · 60 米外都看得见这团白光！提灯正在复燃';
    const FLARE_TOAST_SCENIC = '提灯强光爆燃 · 照亮整条水巷';

    function currentActIndex() {
      const qs = NS.__questActRef;
      return qs && Number.isFinite(qs.actIndex) && !qs.completed ? qs.actIndex : -1;
    }

    function isPointRevealed(x, y, z, indoorFlag) {
      if (!LS.active) return true;
      if (lampCoverage(x, y + 0.6, z, indoorFlag) >= LT.LAMP_REVEAL) return true;
      if (!LS.emitting) return false;
      const dx = x - lr.px, dz = z - lr.pz, dy = y - (lr.py + 1.0);
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (LS.flare01 > 0.05 && d <= 20.0) return true;
      const revealR = LS.lightRadius * LT.REVEAL_FRACTION;
      if (d > revealR) return false;
      if (d < 1.6) return true;
      const hd = Math.sqrt(dx * dx + dz * dz) || 1e-5;
      const fdot = (dx * st.camFwd[0] + dz * st.camFwd[2]) / (hd * (Math.hypot(st.camFwd[0], st.camFwd[2]) || 1));
      return fdot >= LT.REVEAL_FWD_DOT;
    }

    function triggerFlare(opts, isQa) {
      const o = opts || {};
      flareOut.ok = false; flareOut.reason = ''; flareOut.toast = ''; flareOut.stunned = false;
      flareOut.exitStealth = false; flareOut.scenic = !LS.active; flareOut.killerDist = 999;
      if (st.hiding) { flareOut.reason = 'hiding'; flareOut.toast = '藏身时无法点燃提灯强光'; return flareOut; }
      if (lr.flareT >= 0) { flareOut.reason = 'flaring'; return flareOut; }
      if (LS.active && lr.gutterT >= 0) {
        flareOut.reason = 'guttering';
        flareOut.toast = '提灯尚在复燃 · 还需 ' + Math.max(0.1, LT.GUTTER_DUR - lr.gutterT).toFixed(1) + ' 秒';
        return flareOut;
      }
      if (LS.active && lr.oil < LT.FLARE_OIL) { flareOut.reason = 'no_oil'; flareOut.toast = '灯油不足，无法强光爆燃'; return flareOut; }
      if (Number.isFinite(o.px)) lr.px = o.px;
      if (Number.isFinite(o.py)) lr.py = o.py;
      if (Number.isFinite(o.pz)) lr.pz = o.pz;
      if (Number.isFinite(o.yaw)) lr.yaw = o.yaw;
      lr.flareT = 0;
      lr.flareHit = false;
      lr.pendFlared = true;
      LS.justFlared = true;
      LS.counters.flares++;
      flareOut.ok = true;
      flareOut.exitStealth = !!(o.stealth !== undefined ? o.stealth : lr.stealth);
      if (LS.active) {
        lr.oil = Math.max(0, lr.oil - LT.FLARE_OIL);
        LS.oil = lr.oil;
        LS.dread = Math.max(0, LS.dread - LT.FLARE_DREAD_RELIEF);
        if (killerAI && typeof killerAI.flareStun === 'function') {
          const fr = killerAI.flareStun(lr.px, lr.py, lr.pz, lr.yaw, LT.FLARE_RANGE, LT.FLARE_CONE_COS, LT.FLARE_STUN);
          flareOut.killerDist = fr.dist;
          if (fr.stunned) { lr.flareHit = true; flareOut.stunned = true; lr.pendStunned = true; LS.justFlareStunned = true; LS.counters.flareStuns++; }
        }
        if (killerAI && typeof killerAI.notifyFlare === 'function') killerAI.notifyFlare(lr.px, lr.py, lr.pz, LT.FLARE_BEACON);
        flareOut.toast = flareOut.stunned ? FLARE_TOAST_STUN : FLARE_TOAST_MISS;
      } else {
        flareOut.toast = FLARE_TOAST_SCENIC;
      }
      return flareOut;
    }

    function resetLanternRun(fullOil) {
      if (fullOil) {
        lr.oil = 1.0;
        if (!st._qaMedkitLock) st.medkitCount = 0;
      }
      LS.dread = 0;
      lr.flareT = -1; lr.gutterT = -1; lr.flareHit = false;
      lr.panicCooldown = 0; LS.panicTimer = 0;
      lr.darkRunTime = 0; lr.stumbleMeter = 0; LS.stumbleTimer = 0;
      lr.shutterSent = false;
      for (let i = 0; i < oilCans.length; i++) { oilCans[i].picked = false; oilCans[i].respawnTimer = 0; }
      for (let i = 0; i < lightClues.length; i++) { lightClues[i].found = false; lightClues[i].revealed = false; }
      LS.lightCluesFound = 0;
    }

    function updateLantern(dt, ps, px, py, pz) {
      // One-frame flags; events raised between updates (flareLantern from the R key) survive exactly one update
      LS.justPanicked = false;
      LS.justFlared = lr.pendFlared; lr.pendFlared = false;
      LS.justFlareStunned = lr.pendStunned; lr.pendStunned = false;
      LS.justStumbled = false; LS.justRefilled = false;
      LS.forceShutter = false; LS.toast = '';
      lr.px = px; lr.py = py; lr.pz = pz;
      lr.yaw = Number.isFinite(ps.camYaw) ? ps.camYaw : (Number.isFinite(ps.yaw) ? ps.yaw : lr.yaw);

      const ws = NS.WEATHER_STATE || null;
      const storyMode = (lr.forceStory !== null)
        ? lr.forceStory
        : (ps.storyMode !== undefined ? !!ps.storyMode : !!(ws && ws.storyModeFlag));
      let sd = Number.isFinite(ps.storyDarkness) ? ps.storyDarkness : (ws && Number.isFinite(ws.storyDarkness) ? ws.storyDarkness : 0);
      if (lr.forceDark >= 0) sd = lr.forceDark;
      if (!storyMode) sd = 0;
      const active = storyMode && sd > LT.ACTIVE_DARK;
      if (storyMode && !lr.wasStory) resetLanternRun(true);
      lr.wasStory = storyMode;
      // Act change mercy refill
      const actIdx = currentActIndex();
      if (actIdx !== lr.lastActIndex) {
        if (lr.lastActIndex > 0 && actIdx > lr.lastActIndex) lr.oil = Math.max(lr.oil, LT.OIL_ACT_MERCY);
        lr.lastActIndex = actIdx;
      }

      const hiding = st.hiding || !!ps.hiding;
      const indoor = !!ps.indoor;
      const stealth = !!ps.stealth;
      lr.stealth = stealth; lr.indoor = indoor;
      const lanternLit = (ps.lanternLit !== undefined) ? !!ps.lanternLit : (!stealth && !hiding);
      LS.storyMode = storyMode;
      LS.storyDarkness = sd;
      LS.active = active;
      LS.lanternLit = lanternLit;

      // Oil burn (story-dark only)
      if (active && lanternLit) {
        lr.oil = Math.max(0, lr.oil - dt * LT.OIL_BURN_PER_SEC);
        if (lr.oil <= 0) {
          // Empty lantern cannot be un-shuttered: keep asking game_app to shutter (no unlit full-speed sprint exploit)
          LS.forceShutter = true;
          if (!lr.shutterSent) {
            lr.shutterSent = true;
            LS.toast = '灯油耗尽，提灯熄灭了 · 寻找街角灯油罐';
          }
        }
      }
      if (lr.oil > 0.02) lr.shutterSent = false;
      if (!storyMode) lr.oil = 1.0;
      LS.oil = lr.oil;
      LS.oilLow = storyMode && lr.oil < LT.OIL_LOW;
      LS.oilEmpty = storyMode && lr.oil <= 0;
      const emitting = lanternLit && !(active && lr.oil <= 0);
      LS.emitting = emitting;

      // Oil-can auto-collect + respawn
      for (let i = 0; i < oilCans.length; i++) {
        const c0 = oilCans[i];
        if (c0.picked) {
          if (c0.respawnTimer > 0) { c0.respawnTimer -= dt; if (c0.respawnTimer <= 0) { c0.picked = false; c0.respawnTimer = 0; } }
          continue;
        }
        if (!storyMode || hiding || lr.oil > 0.98) continue;
        const dx = c0.x - px, dz = c0.z - pz;
        if (dx * dx + dz * dz < 1.35 * 1.35 && Math.abs(c0.y - py) < 1.6) {
          c0.picked = true;
          c0.respawnTimer = LT.OIL_CAN_RESPAWN;
          lr.oil = Math.min(1.0, lr.oil + LT.OIL_CAN_REFILL);
          LS.oil = lr.oil;
          LS.justRefilled = true;
          LS.oilCansCollected++;
          LS.counters.refills++;
          LS.toast = '拾起灯油罐 · 灯油 +45%';
        }
      }

      // Flare / gutter timers
      if (lr.flareT >= 0) {
        lr.flareT += dt;
        if (active && !lr.flareHit && lr.flareT < 0.6 && killerAI && typeof killerAI.flareStun === 'function') {
          const fr = killerAI.flareStun(px, py, pz, lr.yaw, LT.FLARE_RANGE, LT.FLARE_CONE_COS, LT.FLARE_STUN);
          if (fr.stunned) { lr.flareHit = true; LS.justFlareStunned = true; LS.counters.flareStuns++; }
        }
        if (lr.flareT >= LT.FLARE_DUR) {
          lr.flareT = -1;
          lr.gutterT = active ? 0 : -1; // Free-Roam: no gutter penalty
        }
      }
      if (lr.gutterT >= 0) {
        lr.gutterT += dt;
        if (lr.gutterT >= LT.GUTTER_DUR || !storyMode) lr.gutterT = -1;
      }
      const flareEnv = lr.flareT >= 0
        ? (lr.flareT < 0.12 ? lr.flareT / 0.12 : 1.0 - smooth01(0.12, LT.FLARE_DUR, lr.flareT))
        : 0;
      LS.flare01 = flareEnv;
      LS.gutter01 = lr.gutterT >= 0 ? 1.0 - lr.gutterT / LT.GUTTER_DUR : 0;
      LS.flareState = lr.flareT >= 0 ? 'flaring' : (lr.gutterT >= 0 ? 'guttering' : 'ready');
      LS.flareReady = lr.flareT < 0 && lr.gutterT < 0 && !hiding && (!active || lr.oil >= LT.FLARE_OIL);
      LS.flareRecharge01 = lr.flareT >= 0 ? 0 : (lr.gutterT >= 0 ? lr.gutterT / LT.GUTTER_DUR : 1);

      // Lamp coverage at the player's chest
      const cov = lampCoverage(px, py + 1.0, pz, indoor);
      LS.lampLit01 = cov;
      LS.underLamp = cov >= 0.5;

      // Recommended player light radius / intensity (26.5m / 1.85x when lit; <=1.6m / <=0.08x when X shuttered!)
      let rad = LT.LIT_RADIUS;
      let mul = LT.LIT_MUL;
      if (!lanternLit || !emitting) {
        rad = LT.EMBER_RADIUS;
        mul = LT.EMBER_MUL;
      } else if (active) {
        if (lr.oil < LT.OIL_LOW) {
          const k0 = lr.oil / LT.OIL_LOW;
          rad = LT.SPUTTER_RADIUS + (LT.LIT_RADIUS - LT.SPUTTER_RADIUS) * k0;
          mul = 0.95 + 0.65 * (0.5 + 0.5 * Math.sin(st.lastTime * 23.0) * Math.sin(st.lastTime * 7.3));
        }
        if (lr.gutterT >= 0) {
          const g = LS.gutter01;
          const rg = LT.GUTTER_RADIUS + (rad - LT.GUTTER_RADIUS) * (1 - g) * (1 - g);
          rad = Math.min(rad, rg);
          mul = Math.min(mul, 0.45 + (LT.LIT_MUL - 0.45) * (1 - g)) * (0.86 + 0.14 * Math.sin(st.lastTime * 61.0));
        }
      }
      if (flareEnv > 0) {
        rad = rad + (LT.FLARE_RADIUS - rad) * flareEnv;
        mul = mul + (3.6 - mul) * flareEnv;
      }
      LS.lightRadius = rad;
      LS.lightMul = mul;

      // Killer proximity (zero-alloc peek)
      let kDist = 999, hunting = false;
      if (storyMode && killerAI && typeof killerAI.peek === 'function') {
        const kp = killerAI.peek();
        if (kp.state !== 'BANISHED') {
          kDist = Math.hypot(kp.x - px, kp.z - pz);
          hunting = (kp.state === 'STALK' || kp.state === 'SEARCH' || kp.state === 'CHASE' || kp.state === 'INVESTIGATE' || kp.state === 'DOOR_BASH');
        }
      }
      const prox = clamp(1.0 - (kDist - 4.0) / 30.0, 0, 1);

      // Dread
      lr.panicCooldown = Math.max(0, lr.panicCooldown - dt);
      if (LS.panicTimer > 0) {
        LS.panicTimer = Math.max(0, LS.panicTimer - dt);
        if (LS.panicTimer <= 0) LS.dread = Math.min(LS.dread, LT.PANIC_AFTER);
      }
      if (active) {
        const inDark = hiding || (!emitting && cov < 0.5);
        if (inDark) {
          let rise = LT.DREAD_RISE * (1.0 + LT.DREAD_KILLER_GAIN * prox) * (hunting ? LT.DREAD_HUNT_MUL : 1.0);
          if (hiding) rise *= LT.DREAD_HIDE_MUL;
          if (st.calmTimer > 0) rise *= 0.5;
          LS.dread = Math.min(1.0, LS.dread + rise * dt);
        } else {
          let fall = 0;
          if (emitting) fall += LT.DREAD_FALL_LIT;
          if (cov >= 0.5) fall += LT.DREAD_FALL_LAMP * cov;
          if (st.calmTimer > 0) fall += LT.DREAD_FALL_CALM;
          LS.dread = Math.max(0, LS.dread - fall * dt);
        }
        if (LS.dread >= 0.999 && lr.panicCooldown <= 0 && LS.panicTimer <= 0) {
          LS.panicTimer = LT.PANIC_DUR;
          lr.panicCooldown = LT.PANIC_COOLDOWN;
          LS.justPanicked = true;
          LS.counters.panics++;
          LS.toast = '你在黑暗中惊恐失声——凶影听见了！';
          if (killerAI && typeof killerAI.notifyPanic === 'function') {
            killerAI.notifyPanic(px, py, pz, hiding ? LT.PANIC_PING_HIDING : LT.PANIC_PING);
          }
        }
      } else {
        LS.dread = Math.max(0, LS.dread - LT.DREAD_FALL_INACTIVE * dt);
        LS.panicTimer = 0;
      }
      LS.panic = LS.panicTimer > 0;
      LS.dreadStage = LS.panic ? 3 : (LS.dread >= 0.65 ? 2 : (LS.dread >= 0.35 ? 1 : 0));
      LS.vignette = Math.max(smooth01(0.2, 1.0, LS.dread), LS.panic ? 1.0 : 0);
      LS.heartbeat01 = Math.max(smooth01(0.3, 1.0, LS.dread), LS.panic ? 1.0 : 0);
      LS.whisper01 = smooth01(0.5, 1.0, LS.dread);
      LS.shake01 = Math.max(smooth01(0.6, 1.0, LS.dread), LS.panic ? 1.0 : 0);

      // Stumble (unlit running away from lamps)
      if (LS.stumbleTimer > 0) LS.stumbleTimer = Math.max(0, LS.stumbleTimer - dt);
      const spd = Number.isFinite(ps.speed) ? ps.speed : 0;
      const running = !!ps.darkRunning || spd > LT.UNLIT_RUN_SPEED;
      if (active && !hiding && !emitting && running && cov < 0.5 && LS.stumbleTimer <= 0) {
        lr.darkRunTime += dt;
        if (lr.darkRunTime > LT.STUMBLE_GRACE) {
          lr.stumbleMeter += dt * (LT.STUMBLE_RATE + LT.STUMBLE_DREAD_RATE * LS.dread) * (indoor ? 1.3 : 1.0);
          if (lr.stumbleMeter >= lr.stumbleThreshold) {
            LS.stumbleTimer = LT.STUMBLE_SLOW;
            LS.justStumbled = true;
            LS.counters.stumbles++;
            LS.dread = Math.min(1.0, LS.dread + 0.08);
            lr.darkRunTime = 0;
            lr.stumbleMeter = 0;
            lr.stumbleThreshold = 0.55 + 0.5 * lrRand();
            if (!LS.toast) LS.toast = '黑暗中脚下一滑踉跄 · 声响惊动了凶影!';
            if (killerAI && typeof killerAI.notifyStumble === 'function') killerAI.notifyStumble(px, py, pz, LT.STUMBLE_PING);
            else if (killerAI && typeof killerAI.notifyNoise === 'function') killerAI.notifyNoise(px, py, pz, LT.STUMBLE_PING, 'stumble');
          }
        }
      } else {
        lr.darkRunTime = Math.max(0, lr.darkRunTime - dt * 2.0);
        lr.stumbleMeter = Math.max(0, lr.stumbleMeter - dt * 0.5);
      }
      LS.stumbleRisk01 = lr.darkRunTime > LT.STUMBLE_GRACE ? clamp(lr.stumbleMeter / lr.stumbleThreshold, 0, 1) : 0;
      if (LS.stumbleTimer > 0) {
        const t = 1.0 - LS.stumbleTimer / LT.STUMBLE_SLOW;
        LS.speedMul = LT.STUMBLE_SPEEDMUL + (1.0 - LT.STUMBLE_SPEEDMUL) * smooth01(0.55, 1.0, t);
      } else {
        LS.speedMul = 1.0;
      }
      LS.darkRunAllowed = active && !hiding && LS.stumbleTimer <= 0;
      LS.darkRunSpeed = indoor ? LT.DARK_RUN_SPEED_INDOOR : LT.DARK_RUN_SPEED;

      // Light clues: reveal state for the current act
      let anyReveal = false;
      for (let i = 0; i < lightClues.length; i++) {
        const c0 = lightClues[i];
        if (!storyMode || c0.act !== actIdx) { c0.revealed = false; continue; }
        const ddx = c0.x - px, ddz = c0.z - pz;
        if (ddx * ddx + ddz * ddz > 900.0) { c0.revealed = false; continue; }
        c0.revealed = isPointRevealed(c0.x, c0.y, c0.z, false);
        if (c0.revealed) anyReveal = true;
      }
      LS.revealLit = !active || emitting || cov >= LT.LAMP_REVEAL || anyReveal;

      // HUD hint
      if (!active) LS.hint = HINT.NONE;
      else if (LS.panic) LS.hint = HINT.PANIC;
      else if (LS.oilEmpty) LS.hint = HINT.OIL_EMPTY;
      else if (LS.stumbleRisk01 > 0.5) LS.hint = HINT.STUMBLE;
      else if (LS.dreadStage >= 2 && !emitting) LS.hint = HINT.DREAD;
      else if (lr.gutterT >= 0) LS.hint = HINT.GUTTER;
      else if (LS.oilLow) LS.hint = HINT.OIL_LOW;
      else if (!emitting) LS.hint = LS.underLamp ? HINT.LAMP : HINT.DARK;
      else LS.hint = LS.underLamp ? HINT.LAMP : HINT.LIT;
    }

    function getLanternState() { return LS; }
    function getLightClues() { return lightClues; }
    function getOilCans() { return oilCans; }
    function markLightClueFound(id) {
      for (let i = 0; i < lightClues.length; i++) {
        const c0 = lightClues[i];
        if (c0.id === id) {
          if (!c0.found) { c0.found = true; LS.lightCluesFound++; }
          return c0;
        }
      }
      return null;
    }

    // Shared zero-alloc hooks for quest_story light-gated clues
    NS.LANTERN_STATE = LS;
    NS.lanternIsPointRevealed = isPointRevealed;
    NS.lanternMarkClueFound = markLightClueFound;

    // QA hooks (game_app: NOCTURNE_QA.lantern = NOCTURNE.LANTERN_QA)
    const LQA = (NS.LANTERN_QA = NS.LANTERN_QA || {});
    LQA.getState = function () {
      const out = {};
      for (const k in LS) { if (k !== 'counters') out[k] = LS[k]; }
      out.counters = Object.assign({}, LS.counters);
      out.lightClues = lightClues.length;
      out.oilCans = oilCans.length;
      out.lampLights = lampLights.length;
      out.forceStory = lr.forceStory;
      return out;
    };
    LQA.setDread = function (v) { LS.dread = clamp(Number(v) || 0, 0, 1); lr.panicCooldown = 0; return LS.dread; };
    LQA.setOil = function (v) { lr.oil = clamp(Number(v) || 0, 0, 1); LS.oil = lr.oil; return lr.oil; };
    LQA.flare = function (opts) { const r = triggerFlare(opts || {}, true); return Object.assign({}, r); };
    LQA.forceStoryMode = function (v) { lr.forceStory = (v === null || v === undefined) ? null : !!v; return lr.forceStory; };
    LQA.forceStoryDarkLocal = function (v) { const n = Number(v); lr.forceDark = (v === null || v === undefined || !Number.isFinite(n) || n < 0) ? -1 : clamp(n, 0, 1); return lr.forceDark; };
    LQA.lampCoverageAt = function (x, y, z, indoor) {
      const py = Number.isFinite(y) ? y : 1.0;
      return lampCoverage(x, py, z, indoor);
    };
    LQA.isPointRevealed = function (x, y, z, indoor) { return isPointRevealed(x, y, z, indoor); };
    LQA.listLightClues = function () { return lightClues.map((c0) => ({ id: c0.id, act: c0.act, kind: c0.kind, title: c0.title, x: c0.x, y: c0.y, z: c0.z, found: c0.found, revealed: c0.revealed })); };
    LQA.listOilCans = function () { return oilCans.map((c0) => ({ id: c0.id, x: c0.x, y: c0.y, z: c0.z, picked: c0.picked })); };
    LQA.tunables = LT;

    const candleLightSlot = { x: 0, y: 1.5, z: 0, r: 1.55, g: 0.96, b: 0.44, radius: 10.5 };
    const maxItemFloats = Math.max(
      180000,
      (trashBinCount * 1120 + proceduralHideCount * 220 + proceduralSeatCount * 140 + items.length * 860 + 32 * 860 + 64 * 6 +
        oilCans.length * 200 + lightClues.length * 80) * STRIDE
    );

    // Seat collider bypass helpers (disable via y1=-9999 & disabled=true without mutating radius < 0)
    function bypassSeatColliders(seat) {
      if (!collisionWorld || !seat) return;
      seat.bypassedObbs.length = 0;
      seat.bypassedCircles.length = 0;
      const obbs = collisionWorld.obbs;
      if (Array.isArray(obbs)) {
        for (let i = 0; i < obbs.length; i++) {
          const ob = obbs[i];
          if (!ob || ob.disabled || ob.y1 < seat.y - 0.2 || ob.y0 > seat.y + 1.4) continue;
          if (Math.hypot(ob.cx - seat.x, ob.cz - seat.z) < 0.95) {
            seat.bypassedObbs.push({ ob, y1: ob.y1, disabled: !!ob.disabled });
            ob.y1 = -9999;
            ob.disabled = true;
          }
        }
      }
      const circles = collisionWorld.circleColliders;
      if (Array.isArray(circles)) {
        for (let i = 0; i < circles.length; i++) {
          const c = circles[i];
          if (!c || c.disabled) continue;
          if (Math.hypot(c.x - seat.x, c.z - seat.z) < 0.95) {
            seat.bypassedCircles.push({ c, y1: c.y1, hasY1: c.y1 !== undefined, disabled: !!c.disabled });
            c.y1 = -9999;
            c.disabled = true;
          }
        }
      }
    }

    function restoreSeatColliders(seat) {
      if (!seat) return;
      for (let i = 0; i < seat.bypassedObbs.length; i++) {
        const rec = seat.bypassedObbs[i];
        rec.ob.y1 = rec.y1;
        rec.ob.disabled = rec.disabled;
      }
      seat.bypassedObbs.length = 0;
      for (let i = 0; i < seat.bypassedCircles.length; i++) {
        const rec = seat.bypassedCircles[i];
        if (rec.hasY1) rec.c.y1 = rec.y1;
        else delete rec.c.y1;
        rec.c.disabled = rec.disabled;
      }
      seat.bypassedCircles.length = 0;
    }

    // Seat API
    function getNearestSeat(px, py, pz, maxDist) {
      const limit = maxDist !== undefined ? maxDist : 2.4;
      let best = null, bestD = limit;
      for (let i = 0; i < seats.length; i++) {
        const s = seats[i];
        if (Math.abs((py || 0) - s.y) > 1.85) continue;
        const d = Math.hypot((px || 0) - s.x, (pz || 0) - s.z);
        if (d <= bestD) { bestD = d; best = s; }
      }
      if (!best) return null;
      return {
        id: best.id,
        kind: best.kind,
        label: best.label,
        x: best.x,
        y: best.y,
        z: best.z,
        yaw: best.yaw,
        seatHeight: best.seatHeight,
        buildingId: best.buildingId,
        indoor: best.indoor,
        dist: bestD,
        prompt: '[E] 坐下 · ' + best.label
      };
    }

    function sit(seatId) {
      const id = (seatId && typeof seatId === 'object') ? seatId.id : seatId;
      const seat = seats.find((s) => s.id === id);
      if (!seat) return null;
      if (st.activeSeat && st.activeSeat !== seat) restoreSeatColliders(st.activeSeat);
      if (st.hiding) exitHide();
      bypassSeatColliders(seat);
      st.seated = true;
      st.activeSeat = seat;
      st.activeSeatId = seat.id;
      return {
        id: seat.id,
        x: seat.x,
        y: seat.y,
        z: seat.z,
        yaw: seat.yaw,
        eyeY: seat.y + seat.seatHeight + 0.70,
        seatHeight: seat.seatHeight
      };
    }

    function standUp() {
      if (!st.seated || !st.activeSeat) return null;
      const seat = st.activeSeat;
      restoreSeatColliders(seat);
      const fx = Math.sin(seat.yaw), fz = -Math.cos(seat.yaw);
      const rx = Math.cos(seat.yaw), rz = Math.sin(seat.yaw);
      const probes = [
        [0.55, 0], [0.75, 0], [0.38, 0], [0.55, 0.45], [0.55, -0.45], [-0.55, 0]
      ];
      let outX = seat.x + fx * 0.55, outZ = seat.z + fz * 0.55;
      let outY = seat.y;
      const waterFloor = (typeof NS.WATER_Y === 'number' ? NS.WATER_Y : -1.25) + 0.25;
      for (let pi = 0; pi < probes.length; pi++) {
        const tx = seat.x + fx * probes[pi][0] + rx * probes[pi][1];
        const tz = seat.z + fz * probes[pi][0] + rz * probes[pi][1];
        let cx = tx, cz = tz;
        if (collisionWorld && typeof collisionWorld.resolveCircle === 'function') {
          const res = collisionWorld.resolveCircle(tx, seat.y, tz, 0.32, 1.85);
          cx = res.x; cz = res.z;
        }
        const gy = getGroundHeight(cx, cz, seat.y + 0.6);
        const clearDist = Math.hypot(cx - seat.x, cz - seat.z);
        if (clearDist >= 0.35 && Number.isFinite(gy) && gy > waterFloor && Math.abs(gy - seat.y) < 1.2) {
          outX = cx; outZ = cz; outY = seat.indoor ? seat.y : gy;
          break;
        }
      }
      st.seated = false;
      st.activeSeat = null;
      st.activeSeatId = null;
      return { x: outX, y: outY, z: outZ, yaw: seat.yaw };
    }

    // Hiding Spot API (responsive 2.85m–2.95m quick-dive interaction radius on Venetian street trash bins!)
    function getNearestHidingSpot(px, py, pz, maxDist, movingOpt) {
      const isMoving = !!(
        st.playerSprinting ||
        st.playerMoving ||
        st.playerSpeed > 0.35 ||
        movingOpt === true ||
        (movingOpt && typeof movingOpt === 'object' && (movingOpt.moving || movingOpt.sprinting))
      );
      const baseLimit = maxDist !== undefined ? maxDist : (isMoving ? 2.85 : 2.55);
      const binMinLimit = isMoving ? 2.95 : 2.85;
      let best = null, bestD = 1e9;
      for (let i = 0; i < hidingSpots.length; i++) {
        const h = hidingSpots[i];
        if (Math.abs((py || 0) - h.y) > 2.0) continue;
        const spotLimit = h.kind === 'trash_bin' ? Math.max(baseLimit, binMinLimit) : baseLimit;
        const d = Math.hypot((px || 0) - h.x, (pz || 0) - h.z);
        if (d <= spotLimit && d < bestD) { bestD = d; best = h; }
      }
      if (!best) return null;
      return {
        id: best.id,
        kind: best.kind,
        label: best.label,
        exitLabel: best.exitLabel || (best.kind === 'trash_bin' ? '推开垃圾桶盖爬出' : '离开暗影藏身处'),
        x: best.x, y: best.y, z: best.z, yaw: best.yaw,
        buildingId: best.buildingId,
        indoor: best.indoor,
        dist: bestD,
        prompt: best.kind === 'trash_bin'
          ? '[E] 翻入街角垃圾桶躲藏'
          : ('[E] 躲藏 · ' + best.label)
      };
    }

    function restoreActiveBinObb(spot) {
      if (spot && spot.binObb) {
        spot.binObb.disabled = false;
        spot.binObb.y1 = spot.binObbY1;
      }
    }

    function enterHide(spotId) {
      const id = (spotId && typeof spotId === 'object') ? spotId.id : spotId;
      const spot = hidingSpots.find((h) => h.id === id);
      if (!spot) return null;
      if (st.seated) standUp();
      if (st.activeHideSpot && st.activeHideSpot !== spot) {
        restoreActiveBinObb(st.activeHideSpot);
      }
      if (spot.binObb) {
        spot.binObb.disabled = true;
        spot.binObb.y1 = -9999;
      }
      st.hiding = true;
      st.activeHideSpot = spot;
      st.activeHideSpotId = spot.id;
      const isBin = spot.kind === 'trash_bin';
      const eyeY = isBin ? (spot.y + 1.08) : (spot.y + 1.52);
      const peepForwardOffset = isBin ? 0.38 : 0.0;
      if (isBin && audio && typeof audio.playTrashBinHide === 'function') {
        audio.playTrashBinHide(true, [spot.x, spot.y + 1.08, spot.z]);
      } else if (audio && typeof audio.playDoorSound === 'function') {
        audio.playDoorSound(false, [spot.x, spot.y + 1.2, spot.z]);
      }
      return {
        id: spot.id,
        kind: spot.kind,
        label: spot.label,
        exitLabel: spot.exitLabel,
        x: spot.x,
        y: spot.y,
        z: spot.z,
        yaw: spot.yaw,
        eyeY,
        peepForwardOffset
      };
    }

    function exitHide() {
      if (!st.hiding || !st.activeHideSpot) return null;
      const spot = st.activeHideSpot;
      let ex = spot.exitX, ez = spot.exitZ, ey = spot.exitY;
      restoreActiveBinObb(spot);
      if (collisionWorld && typeof collisionWorld.resolveCircle === 'function') {
        const res = collisionWorld.resolveCircle(ex, ey, ez, 0.32, 1.85);
        ex = res.x; ez = res.z;
      }
      st.hiding = false;
      st.activeHideSpot = null;
      st.activeHideSpotId = null;
      if (spot.kind === 'trash_bin' && audio && typeof audio.playTrashBinHide === 'function') {
        audio.playTrashBinHide(false, [ex, ey + 0.96, ez]);
      } else if (audio && typeof audio.playDoorSound === 'function') {
        audio.playDoorSound(true, [ex, ey + 1.2, ez]);
      }
      return { x: ex, y: ey, z: ez, yaw: spot.yaw, kind: spot.kind, exitLabel: spot.exitLabel };
    }

    // Item Pickup / Hold / Use / Throw / Pocket Medkit API
    function getNearestItem(px, py, pz, maxDist, indoorOpt) {
      const limit = maxDist !== undefined ? maxDist : 2.5;
      const hasPy = Number.isFinite(py);
      const hasIndoor = typeof indoorOpt === 'boolean';
      let best = null, bestD = limit;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.picked) continue;
        if (hasIndoor && it.indoor !== indoorOpt) continue;
        if (hasPy && Math.abs(py - it.y) > 2.2) continue;
        const d = Math.hypot((px || 0) - it.x, (pz || 0) - it.z);
        if (d <= bestD) { bestD = d; best = it; }
      }
      if (!best) return null;
      const meta = ITEM_META[best.type] || ITEM_META.bottle;
      return {
        id: best.id,
        type: best.type,
        label: best.label,
        indoor: best.indoor,
        buildingId: best.buildingId,
        x: best.x, y: best.y, z: best.z,
        dist: bestD,
        isMedkit: !!meta.isMedkit,
        keyHint: meta.keyHint || 'Z',
        actionLabel: meta.actionLabel || '使用',
        meta,
        prompt: best.type === 'medkit' ? '[E] 拾取急救药包' : ('[E] 拾取 · ' + best.label)
      };
    }

    function resolvePlayerInjured(ps) {
      if (ps && typeof ps.injured === 'boolean') return ps.injured;
      if (ps && typeof ps.isInjured === 'boolean') return ps.isInjured;
      if (st.lastPlayerInjured) return true;
      return !!(killerAI && typeof killerAI.isInjured === 'function' && killerAI.isInjured());
    }

    function handleMedkitPickup(it, ps) {
      const injured = resolvePlayerInjured(ps);
      if (injured) {
        it.picked = true;
        it.respawnTimer = 35.0;
        if (killerAI && typeof killerAI.healInjury === 'function') killerAI.healInjury();
        if (ps && typeof ps.stamina === 'number') ps.stamina = Math.min(100, ps.stamina + 80);
        if (ps && typeof ps.injured === 'boolean') ps.injured = false;
        st.lastPlayerInjured = false;
        st.calmTimer = Math.max(st.calmTimer, 12.0);
        LS.dread = Math.max(0, LS.dread - 0.25);
        if (audio && typeof audio.playChopinChord === 'function') audio.playChopinChord(true);
        else if (audio && typeof audio.playTickSfx === 'function') audio.playTickSfx(1.35);
        return {
          picked: true,
          autoConsumed: true,
          healedInjury: true,
          staminaRestore: 80,
          calmSeconds: 12.0,
          id: it.id,
          type: 'medkit',
          label: '急救药包',
          keyHint: 'C',
          actionLabel: '治疗',
          medkitCount: st.medkitCount,
          maxMedkits: MAX_MEDKITS,
          toast: '已使用急救药包 · 伤势立即痊愈，体力恢复!'
        };
      }
      if (st.medkitCount >= MAX_MEDKITS) {
        return {
          picked: false,
          full: true,
          id: it.id,
          type: 'medkit',
          label: '急救药包',
          keyHint: 'C',
          actionLabel: '治疗',
          medkitCount: st.medkitCount,
          maxMedkits: MAX_MEDKITS,
          toast: '急救药包已满 (3/3)'
        };
      }
      st.medkitCount = Math.min(MAX_MEDKITS, st.medkitCount + 1);
      it.picked = true;
      it.respawnTimer = 40.0;
      if (audio && typeof audio.playTickSfx === 'function') audio.playTickSfx(1.30);
      return {
        picked: true,
        storedMedkit: true,
        id: it.id,
        type: 'medkit',
        label: '急救药包',
        keyHint: 'C',
        actionLabel: '治疗',
        medkitCount: st.medkitCount,
        maxMedkits: MAX_MEDKITS,
        toast: '已拾取急救药包 (背包 ' + st.medkitCount + '/3) · 受伤时按 [C] 或点击右下角药包恢复'
      };
    }

    function equipItemRecord(it, dropX, dropY, dropZ, ps) {
      if (!it) return null;
      if (it.type === 'medkit') {
        return handleMedkitPickup(it, ps);
      }
      const meta = ITEM_META[it.type] || ITEM_META.bottle;
      // Auto-heal on pickup for stamina_vial / espresso when player is actively bleeding/injured!
      if ((it.type === 'stamina_vial' || it.type === 'espresso') && ps && ps.injured === true) {
        const boost = it.type === 'espresso' ? 55 : 85;
        it.picked = true;
        it.respawnTimer = 30.0;
        if (killerAI && typeof killerAI.healInjury === 'function') killerAI.healInjury();
        if (typeof ps.stamina === 'number') ps.stamina = Math.min(100, ps.stamina + boost);
        ps.injured = false;
        st.lastPlayerInjured = false;
        st.calmTimer = Math.max(st.calmTimer, 12.0);
        if (audio && typeof audio.playChopinChord === 'function') audio.playChopinChord(true);
        return {
          picked: true,
          autoConsumed: true,
          healedInjury: true,
          staminaRestore: boost,
          calmSeconds: 12.0,
          id: it.id,
          type: it.type,
          label: it.label,
          medkitCount: st.medkitCount,
          toast: it.type === 'espresso'
            ? '饮下热浓缩咖啡 · 负伤止血痊愈，体力恢复!'
            : '饮下镇定活力剂 · 负伤止血痊愈，体力充沛!'
        };
      }
      if (st.heldItem && st.heldItem._ref) {
        const prev = st.heldItem._ref;
        prev.picked = false;
        prev.respawnTimer = 0;
        if (Number.isFinite(dropX) && Number.isFinite(dropZ)) {
          prev.x = dropX;
          if (Number.isFinite(dropY)) prev.y = dropY;
          prev.z = dropZ;
        }
      }
      it.picked = true;
      it.respawnTimer = 0;
      const active = (it.type === 'candle');
      st.heldItem = {
        id: it.id,
        type: it.type,
        label: it.label,
        title: it.title,
        text: it.text,
        active,
        _ref: it
      };
      st.umbrellaOpen = (it.type === 'umbrella' && active);
      if (audio && typeof audio.playTickSfx === 'function') audio.playTickSfx(1.25);
      const keyHint = meta.keyHint || 'Z';
      const actionLabel = meta.actionLabel || (meta.throwable ? '丢出' : '使用');
      const pickupToast = meta.throwable
        ? ('已拾取' + it.label + ' · 按 [' + keyHint + '] ' + actionLabel + '引开凶影')
        : ('已拾取' + it.label + ' · ' + (meta.pickupHint || ('按 [' + keyHint + '] ' + actionLabel)));
      return {
        picked: true,
        id: it.id,
        type: it.type,
        label: it.label,
        active,
        throwable: !!meta.throwable,
        consumable: !!meta.consumable,
        keyHint,
        actionLabel,
        pickupHint: meta.pickupHint || '',
        medkitCount: st.medkitCount,
        toast: pickupToast
      };
    }

    // Supports BOTH pickupNearest(px, pz, indoor, playerState) AND pickupNearest(px, py, pz, [indoor], [playerState])!
    function pickupNearest(a, b, c, d, e) {
      const px = Number.isFinite(a) ? a : st.lastPlayerPos[0];
      let py = NaN;
      let pz = st.lastPlayerPos[2];
      let indoorFilter = null;
      let ps = null;

      if (typeof c === 'boolean') {
        // Signature: pickupNearest(px, pz, indoor, playerState)
        pz = Number.isFinite(b) ? b : st.lastPlayerPos[2];
        indoorFilter = c;
        ps = (d && typeof d === 'object') ? d : null;
        if (ps && Number.isFinite(ps.py)) py = ps.py;
        else if (ps && Number.isFinite(ps.y)) py = ps.y;
      } else {
        // Signature: pickupNearest(px, py, pz, [playerState]) or pickupNearest(px, py, pz, indoor, playerState)
        py = Number.isFinite(b) ? b : st.lastPlayerPos[1];
        pz = Number.isFinite(c) ? c : st.lastPlayerPos[2];
        if (typeof d === 'boolean') {
          indoorFilter = d;
          ps = (e && typeof e === 'object') ? e : null;
        } else {
          ps = (d && typeof d === 'object') ? d : null;
          if (ps && typeof ps.indoor === 'boolean') indoorFilter = ps.indoor;
        }
      }

      let near = getNearestItem(px, py, pz, 2.6, indoorFilter);
      if (!near && indoorFilter !== null) {
        near = getNearestItem(px, py, pz, 2.6, undefined);
      }
      if (!near) return null;
      const it = items.find((x) => x.id === near.id);
      if (!it) return null;
      return equipItemRecord(it, px, Number.isFinite(py) ? py : it.y, pz, ps);
    }

    function useMedkit(playerState) {
      if (st.medkitCount <= 0) {
        return {
          ok: false,
          empty: true,
          medkitCount: 0,
          maxMedkits: MAX_MEDKITS,
          toast: '背包内暂无急救药包 · 可前往商铺或房间桌面拾取'
        };
      }
      st.medkitCount = Math.max(0, st.medkitCount - 1);
      const ps = (playerState && typeof playerState === 'object') ? playerState : null;
      if (ps && typeof ps.stamina === 'number') ps.stamina = Math.min(100, ps.stamina + 85);
      if (ps && typeof ps.injured === 'boolean') ps.injured = false;
      st.lastPlayerInjured = false;
      if (killerAI && typeof killerAI.healInjury === 'function') killerAI.healInjury();
      st.calmTimer = 12.0;
      LS.dread = Math.max(0, LS.dread - 0.25);
      if (audio && typeof audio.playChopinChord === 'function') audio.playChopinChord(true);
      else if (audio && typeof audio.playTickSfx === 'function') audio.playTickSfx(1.35);
      return {
        ok: true,
        action: 'heal',
        type: 'medkit',
        label: '急救药包',
        healedInjury: true,
        staminaRestore: 85,
        calmSeconds: 12.0,
        medkitCount: st.medkitCount,
        maxMedkits: MAX_MEDKITS,
        toast: '已使用急救药包 · 伤势痊愈，体力恢复!'
      };
    }

    function giveMedkitForQA(count) {
      const target = count === undefined ? (st.medkitCount + 1) : Number(count);
      st.medkitCount = clamp(Math.round(Number.isFinite(target) ? target : 1), 0, MAX_MEDKITS);
      st._qaMedkitLock = st.medkitCount > 0;
      return { ok: true, medkitCount: st.medkitCount, maxMedkits: MAX_MEDKITS };
    }

    function resetInventory(opts) {
      st.medkitCount = 0;
      st._qaMedkitLock = false;
      if (st.heldItem && st.heldItem._ref) {
        st.heldItem._ref.picked = false;
        st.heldItem._ref.respawnTimer = 0;
      }
      st.heldItem = null;
      st.umbrellaOpen = false;
      st.calmTimer = 0;
      if (opts && opts.respawnItems) {
        for (let i = 0; i < items.length; i++) {
          items[i].picked = false;
          items[i].respawnTimer = 0;
        }
      }
      return { ok: true, medkitCount: 0, heldItem: null };
    }

    function pickupByType(type, playerState) {
      const want = String(type || 'bottle');
      let found = null;
      const px = st.lastPlayerPos[0], pz = st.lastPlayerPos[2];
      let bestD = 1e18;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.type !== want || it.picked) continue;
        const d = Math.hypot(it.x - px, it.z - pz);
        if (d < bestD) { bestD = d; found = it; }
      }
      if (!found) {
        const meta = ITEM_META[want] || ITEM_META.bottle;
        found = {
          id: 'qa_' + want + '_' + items.length,
          type: want,
          label: meta.label,
          title: meta.title || meta.label,
          text: meta.text || '',
          x: px, y: st.lastPlayerPos[1], z: pz, yaw: 0,
          indoor: want === 'medkit', buildingId: null,
          picked: false, respawnTimer: 0
        };
        items.push(found);
      }
      return equipItemRecord(found, px, st.lastPlayerPos[1], pz, playerState || null);
    }

    function useOrThrowHeldItem(playerState) {
      if (!st.heldItem) return null;
      const ps = playerState || {};
      if (ps.firstPerson !== undefined) st.firstPerson = !!ps.firstPerson;
      else if (ps.isFirstPerson !== undefined) st.firstPerson = !!ps.isFirstPerson;
      else if (typeof ps.mode === 'string') st.firstPerson = (ps.mode === 'firstperson');
      const px = Number.isFinite(ps.px) ? ps.px : (Number.isFinite(ps.x) ? ps.x : st.lastPlayerPos[0]);
      const py = Number.isFinite(ps.py) ? ps.py : (Number.isFinite(ps.y) ? ps.y : st.lastPlayerPos[1]);
      const pz = Number.isFinite(ps.pz) ? ps.pz : (Number.isFinite(ps.z) ? ps.z : st.lastPlayerPos[2]);
      const yaw = Number.isFinite(ps.camYaw) ? ps.camYaw : (Number.isFinite(ps.yaw) ? ps.yaw : 0);
      const pitch = clamp(Number.isFinite(ps.camPitch) ? ps.camPitch : 0.08, -1.2, 1.2);
      const type = st.heldItem.type;
      const meta = ITEM_META[type] || ITEM_META.bottle;

      if (meta.throwable) {
        const cp = Math.cos(pitch), sp = Math.sin(pitch);
        const fx = Math.sin(yaw) * cp, fy = sp, fz = -Math.cos(yaw) * cp;
        const rx = Math.cos(yaw), rz = Math.sin(yaw);
        const sx = px + fx * 0.45 - rx * 0.22;
        const sy = py + 1.40;
        const sz = pz + fz * 0.45 - rz * 0.22;
        const spd = 12.8;
        projectiles.push({
          type,
          ref: st.heldItem._ref || null,
          x: sx, y: sy, z: sz,
          vx: fx * spd,
          vy: fy * spd + 3.2,
          vz: fz * spd,
          age: 0,
          indoor: !!ps.indoor
        });
        st.heldItem = null;
        st.umbrellaOpen = false;
        if (audio && typeof audio.playTickSfx === 'function') audio.playTickSfx(0.85);
        return { action: 'throw', type, toast: meta.toast };
      }

      if (meta.consumable) {
        const boost = type === 'espresso' ? 50 : 85;
        if (typeof ps.stamina === 'number') ps.stamina = Math.min(100, ps.stamina + boost);
        st.calmTimer = 12.0;
        const healedInjury = (killerAI && typeof killerAI.healInjury === 'function')
          ? killerAI.healInjury()
          : false;
        if (st.heldItem._ref) st.heldItem._ref.respawnTimer = 30.0;
        st.heldItem = null;
        if (audio && typeof audio.playChopinChord === 'function') audio.playChopinChord(true);
        const toastMsg = healedInjury
          ? (type === 'espresso' ? '饮下热浓缩咖啡 · 负伤止血痊愈·体力恢复!' : '饮下镇定活力剂 · 负伤止血痊愈·心跳平复!')
          : meta.toast;
        return { action: 'consume', type, staminaRestore: boost, calmSeconds: 12.0, healedInjury, toast: toastMsg };
      }

      if (meta.toggle) {
        st.heldItem.active = !st.heldItem.active;
        if (type === 'umbrella') {
          st.umbrellaOpen = st.heldItem.active;
          return {
            action: 'toggle',
            type,
            active: st.heldItem.active,
            toast: st.heldItem.active ? '撑开黑丝雨伞 · 遮挡夜雨' : '收起黑丝雨伞'
          };
        }
        return {
          action: 'toggle',
          type,
          active: st.heldItem.active,
          toast: st.heldItem.active ? '点亮黄铜蜡烛' : '熄灭黄铜蜡烛'
        };
      }

      if (meta.lore) {
        if (LS.active && !LS.emitting && LS.lampLit01 < LT.LAMP_REVEAL && LS.flare01 <= 0.05) {
          return {
            action: 'lore_dark',
            type,
            tooDark: true,
            title: st.heldItem.title || meta.title,
            toast: '太暗了，看不清' + (st.heldItem.title || meta.title) + '上的字迹 · 点亮提灯 (X) 或站到路灯下再读'
          };
        }
        return {
          action: 'lore',
          type,
          title: st.heldItem.title || meta.title,
          text: st.heldItem.text || meta.text,
          toast: (st.heldItem.title || meta.title) + '：' + (st.heldItem.text || meta.text)
        };
      }

      return null;
    }

    function spawnBottleShatter(x, y, z, indoor) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU + (i % 3) * 0.25;
        const spd = 1.6 + (i % 4) * 0.75;
        shards.push({
          x, y: y + 0.08, z,
          vx: Math.cos(a) * spd,
          vy: 1.9 + (i % 3) * 0.95,
          vz: Math.sin(a) * spd,
          life: 0.72,
          indoor: !!indoor
        });
      }
      if (audio && typeof audio.playBottleShatter === 'function') {
        audio.playBottleShatter([x, y + 0.12, z]);
      } else if (audio && typeof audio.playTickSfx === 'function') {
        audio.playTickSfx(1.85);
      }
    }

    function update(dt, time, playerState) {
      const safeDt = clamp(+dt || 0, 0, 0.1);
      st.lastTime = Number.isFinite(time) ? time : (st.lastTime + safeDt);
      st.calmTimer = Math.max(0, st.calmTimer - safeDt);

      const ps = playerState || {};
      if (ps.firstPerson !== undefined) st.firstPerson = !!ps.firstPerson;
      else if (ps.isFirstPerson !== undefined) st.firstPerson = !!ps.isFirstPerson;
      else if (typeof ps.mode === 'string') st.firstPerson = (ps.mode === 'firstperson');
      const px = Number.isFinite(ps.px) ? ps.px : (Number.isFinite(ps.x) ? ps.x : st.lastPlayerPos[0]);
      const py = Number.isFinite(ps.py) ? ps.py : (Number.isFinite(ps.y) ? ps.y : st.lastPlayerPos[1]);
      const pz = Number.isFinite(ps.pz) ? ps.pz : (Number.isFinite(ps.z) ? ps.z : st.lastPlayerPos[2]);
      st.lastPlayerPos[0] = px; st.lastPlayerPos[1] = py; st.lastPlayerPos[2] = pz;
      st.playerSpeed = Number.isFinite(ps.speed) ? ps.speed : 0;
      st.playerMoving = !!(ps.moving || st.playerSpeed > 0.25);
      st.playerSprinting = !!(ps.sprinting || ps.darkRunning || st.playerSpeed > 4.6);
      if (typeof ps.injured === 'boolean') st.lastPlayerInjured = ps.injured;
      else if (killerAI && typeof killerAI.isInjured === 'function') st.lastPlayerInjured = !!killerAI.isInjured();

      // Track camera pose for 60m distance + hemisphere frustum culling in writeVerts
      if (ps.camPos && (Array.isArray(ps.camPos) || ArrayBuffer.isView(ps.camPos)) && Number.isFinite(ps.camPos[0])) {
        st.camPos[0] = ps.camPos[0];
        st.camPos[1] = ps.camPos[1];
        st.camPos[2] = ps.camPos[2];
        st.hasCamPose = true;
      } else if (ps.camPos && typeof ps.camPos === 'object' && Number.isFinite(ps.camPos.x)) {
        st.camPos[0] = ps.camPos.x;
        st.camPos[1] = Number.isFinite(ps.camPos.y) ? ps.camPos.y : (py + 1.62);
        st.camPos[2] = ps.camPos.z;
        st.hasCamPose = true;
      } else if (Number.isFinite(ps.px) || Number.isFinite(ps.x)) {
        st.camPos[0] = px;
        st.camPos[1] = py + 1.62;
        st.camPos[2] = pz;
        st.hasCamPose = true;
      }

      if (ps.camFwd && (Array.isArray(ps.camFwd) || ArrayBuffer.isView(ps.camFwd)) && Number.isFinite(ps.camFwd[0])) {
        const fl = Math.hypot(ps.camFwd[0], ps.camFwd[1], ps.camFwd[2]) || 1.0;
        st.camFwd[0] = ps.camFwd[0] / fl;
        st.camFwd[1] = ps.camFwd[1] / fl;
        st.camFwd[2] = ps.camFwd[2] / fl;
      } else if (ps.camFwd && typeof ps.camFwd === 'object' && Number.isFinite(ps.camFwd.x)) {
        const fy0 = Number.isFinite(ps.camFwd.y) ? ps.camFwd.y : 0.0;
        const fl = Math.hypot(ps.camFwd.x, fy0, ps.camFwd.z) || 1.0;
        st.camFwd[0] = ps.camFwd.x / fl;
        st.camFwd[1] = fy0 / fl;
        st.camFwd[2] = ps.camFwd.z / fl;
      } else if (Number.isFinite(ps.camYaw) || Number.isFinite(ps.yaw)) {
        const cyw = Number.isFinite(ps.camYaw) ? ps.camYaw : ps.yaw;
        const cpt = Number.isFinite(ps.camPitch) ? ps.camPitch : (Number.isFinite(ps.pitch) ? ps.pitch : 0.0);
        const cosP = Math.cos(cpt);
        st.camFwd[0] = Math.sin(cyw) * cosP;
        st.camFwd[1] = Math.sin(cpt);
        st.camFwd[2] = -Math.cos(cyw) * cosP;
      }

      // Lantern risk/reward (dread, flare, oil, stumble, clue reveal)
      updateLantern(safeDt, ps, px, py, pz);

      // Seated calm recovery (stamina regen is handled authoritatively in game_app.js)
      if (st.seated) {
        st.calmTimer = Math.max(st.calmTimer, 0.5);
      }

      // Open umbrella raindrop patter audio outdoors in rain
      if (st.heldItem && st.heldItem.type === 'umbrella' && st.heldItem.active && !ps.indoor && (ps.rainIntensity || 0) > 0.15) {
        st.rainPatterTimer -= safeDt;
        if (st.rainPatterTimer <= 0) {
          st.rainPatterTimer = 0.22;
          if (audio && typeof audio.playTickSfx === 'function') audio.playTickSfx(1.45 + ((st.lastTime * 7) % 0.3));
        }
      }

      // Candle light update
      if (st.heldItem && st.heldItem.type === 'candle' && st.heldItem.active && !st.hiding) {
        const yaw = Number.isFinite(ps.camYaw) ? ps.camYaw : (Number.isFinite(ps.yaw) ? ps.yaw : 0);
        const rx = Math.cos(yaw), rz = Math.sin(yaw);
        const fx = Math.sin(yaw), fz = -Math.cos(yaw);
        candleLightSlot.x = px - rx * 0.24 + fx * 0.30;
        candleLightSlot.y = py + 1.52;
        candleLightSlot.z = pz - rz * 0.24 + fz * 0.30;
      }

      // Update thrown projectiles
      const kState = (projectiles.length > 0 && killerAI)
        ? (typeof killerAI.peek === 'function' ? killerAI.peek() : (typeof killerAI.getState === 'function' ? killerAI.getState() : null))
        : null;
      for (let i = projectiles.length - 1; i >= 0; i--) {
        const pr = projectiles[i];
        pr.age += safeDt;
        pr.vy -= 9.81 * safeDt;
        pr.x += pr.vx * safeDt;
        pr.y += pr.vy * safeDt;
        pr.z += pr.vz * safeDt;

        // Direct Killer hit check within 2.4m
        if (kState && kState.state !== 'BANISHED') {
          const kd = Math.hypot(pr.x - kState.x, pr.y - (kState.y + 1.15), pr.z - kState.z);
          if (kd < 2.4) {
            if (pr.type === 'bottle') {
              if (typeof killerAI.stun === 'function') killerAI.stun(3.0);
              spawnBottleShatter(pr.x, pr.y, pr.z, pr.indoor);
              if (pr.ref) pr.ref.respawnTimer = 22.0;
            } else {
              if (typeof killerAI.notifyNoise === 'function') killerAI.notifyNoise(pr.x, pr.y, pr.z, 34.0, 'decoy');
              activeDecoys.push({ type: pr.type, ref: pr.ref, x: pr.x, y: kState.y, z: pr.z, life: 3.5, pulseT: 0, indoor: pr.indoor });
            }
            projectiles.splice(i, 1);
            continue;
          }
        }

        // Ground / timeout impact check
        const gy = getGroundHeight(pr.x, pr.z, pr.y + 0.5);
        if (pr.y <= gy + 0.06 || pr.age > 3.5) {
          const iy = Number.isFinite(gy) ? gy : pr.y;
          if (pr.type === 'bottle') {
            spawnBottleShatter(pr.x, iy, pr.z, pr.indoor);
            if (killerAI && typeof killerAI.notifyNoise === 'function') {
              killerAI.notifyNoise(pr.x, iy, pr.z, 32.0, 'decoy');
            }
            if (pr.ref) pr.ref.respawnTimer = 22.0;
          } else {
            if (audio && typeof audio.playTickSfx === 'function') audio.playTickSfx(1.55);
            if (killerAI && typeof killerAI.notifyNoise === 'function') {
              killerAI.notifyNoise(pr.x, iy, pr.z, 34.0, 'decoy');
            }
            activeDecoys.push({ type: pr.type, ref: pr.ref, x: pr.x, y: iy, z: pr.z, life: 3.5, pulseT: 0.4, indoor: pr.indoor });
          }
          projectiles.splice(i, 1);
        }
      }

      // Active sonic decoys ringing on ground
      for (let i = activeDecoys.length - 1; i >= 0; i--) {
        const dc = activeDecoys[i];
        dc.life -= safeDt;
        dc.pulseT -= safeDt;
        if (dc.pulseT <= 0) {
          dc.pulseT = 0.65;
          if (audio && typeof audio.playTickSfx === 'function') audio.playTickSfx(dc.type === 'bell' ? 1.65 : 1.15);
          if (killerAI && typeof killerAI.notifyNoise === 'function') {
            killerAI.notifyNoise(dc.x, dc.y, dc.z, 34.0, 'decoy');
          }
        }
        if (dc.life <= 0) {
          if (dc.ref) dc.ref.respawnTimer = 18.0;
          activeDecoys.splice(i, 1);
        }
      }

      // Shatter shards
      for (let i = shards.length - 1; i >= 0; i--) {
        const sh = shards[i];
        sh.life -= safeDt;
        sh.vy -= 9.81 * safeDt;
        sh.x += sh.vx * safeDt;
        sh.y += sh.vy * safeDt;
        sh.z += sh.vz * safeDt;
        if (sh.life <= 0) shards.splice(i, 1);
      }

      // Respawn consumed/thrown props after cooldown
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.picked && it.respawnTimer > 0) {
          it.respawnTimer -= safeDt;
          if (it.respawnTimer <= 0) { it.picked = false; it.respawnTimer = 0; }
        }
      }
    }

    function writeVerts(outF32, offsetFloats, isFirstPersonOpt, camPosOpt, camFwdOpt) {
      const off = offsetFloats | 0;
      if (!outF32 || off < 0) return 0;
      const optObj = (isFirstPersonOpt && typeof isFirstPersonOpt === 'object' && !Array.isArray(isFirstPersonOpt) && !ArrayBuffer.isView(isFirstPersonOpt))
        ? isFirstPersonOpt
        : null;
      const effFirstPerson = (typeof isFirstPersonOpt === 'boolean')
        ? isFirstPersonOpt
        : (optObj && optObj.firstPerson !== undefined ? !!optObj.firstPerson : st.firstPerson);

      const cpArg = camPosOpt || (optObj && optObj.camPos) || null;
      const cfArg = camFwdOpt || (optObj && optObj.camFwd) || null;
      let cx = st.camPos[0], cy = st.camPos[1], cz = st.camPos[2];
      let fx = st.camFwd[0], fy = st.camFwd[1], fz = st.camFwd[2];
      let cullActive = st.hasCamPose;
      if (optObj && optObj.noCull === true) {
        cullActive = false;
      } else if (cpArg) {
        if ((Array.isArray(cpArg) || ArrayBuffer.isView(cpArg)) && Number.isFinite(cpArg[0])) {
          cx = cpArg[0]; cy = cpArg[1]; cz = cpArg[2];
          cullActive = true;
        } else if (typeof cpArg === 'object' && Number.isFinite(cpArg.x)) {
          cx = cpArg.x; cy = Number.isFinite(cpArg.y) ? cpArg.y : cy; cz = cpArg.z;
          cullActive = true;
        }
      }
      if (cfArg) {
        if ((Array.isArray(cfArg) || ArrayBuffer.isView(cfArg)) && Number.isFinite(cfArg[0])) {
          const fl = Math.hypot(cfArg[0], cfArg[1], cfArg[2]) || 1.0;
          fx = cfArg[0] / fl; fy = cfArg[1] / fl; fz = cfArg[2] / fl;
        } else if (typeof cfArg === 'object' && Number.isFinite(cfArg.x)) {
          const fy0 = Number.isFinite(cfArg.y) ? cfArg.y : 0.0;
          const fl = Math.hypot(cfArg.x, fy0, cfArg.z) || 1.0;
          fx = cfArg.x / fl; fy = fy0 / fl; fz = cfArg.z / fl;
        }
      }

      // Round 9 60m Distance + Front-Hemisphere Culling (~90% CPU/GPU dynamic upload reduction):
      // Always draw within 20m (360°), and within 60m inside front hemisphere (dot > -0.25); cull beyond 60m.
      let visStatic = 0;
      let totStatic = 0;
      const intFlag = getInteriorFlag();
      let o = off;
      // Sculpted 3D Venetian street trash bins (104+) & dark-alley procedural hiding wardrobes + crate benches
      const cap = outF32.length - 1150 * STRIDE;
      // Story-only lamp-oil cans & light-gated traces (Free-Roam stays scenic & untouched)
      if (LS.storyMode) {
        const actNow = currentActIndex();
        for (let i = 0; i < lightClues.length; i++) {
          if (o >= cap) break;
          const c0 = lightClues[i];
          if (c0.act !== actNow) continue;
          const dx = c0.x - cx, dz = c0.z - cz;
          const d2 = dx * dx + dz * dz;
          if (d2 > 1600.0) continue;
          if (cullActive && d2 > 400.0 && (dx * fx + dz * fz) <= -0.25 * Math.sqrt(d2)) continue;
          o = renderLightClue(outF32, o, c0, c0.revealed);
        }
        for (let i = 0; i < oilCans.length; i++) {
          if (o >= cap) break;
          const c0 = oilCans[i];
          if (c0.picked) continue;
          const dx = c0.x - cx, dz = c0.z - cz;
          const d2 = dx * dx + dz * dz;
          if (d2 > 1600.0) continue;
          if (cullActive && d2 > 400.0 && (dx * fx + dz * fz) <= -0.25 * Math.sqrt(d2)) continue;
          o = renderOilCan(outF32, o, c0.x, c0.y, c0.z, c0.yaw);
        }
      }
      for (let i = 0; i < hidingSpots.length; i++) {
        if (o >= cap) break;
        const h = hidingSpots[i];
        if (!h.proceduralMesh) continue;
        totStatic++;
        const isOccupied = (h.kind === 'trash_bin') && st.hiding && st.activeHideSpotId === h.id;
        if (isOccupied && effFirstPerson) continue;
        if (cullActive && !isOccupied) {
          const dx = h.x - cx, dy = (h.y + 0.58) - cy, dz = h.z - cz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > 3600.0) continue;
          if (d2 > 400.0 && (dx * fx + dy * fy + dz * fz) <= -0.25 * Math.sqrt(d2)) continue;
        }
        visStatic++;
        if (h.kind === 'trash_bin') {
          o = renderVenetianTrashBinMesh(outF32, o, h.x, h.y, h.z, h.yaw, isOccupied, h.sackSide);
        } else {
          o = renderAlleyHidingMesh(outF32, o, h.x, h.y, h.z, h.yaw);
        }
      }
      for (let i = 0; i < seats.length; i++) {
        if (o >= cap) break;
        const s = seats[i];
        if (!s.proceduralMesh) continue;
        totStatic++;
        const isSeatedHere = st.seated && st.activeSeatId === s.id;
        if (cullActive && !isSeatedHere) {
          const dx = s.x - cx, dy = (s.y + 0.45) - cy, dz = s.z - cz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > 3600.0) continue;
          if (d2 > 400.0 && (dx * fx + dy * fy + dz * fz) <= -0.25 * Math.sqrt(d2)) continue;
        }
        visStatic++;
        o = renderAlleySeatMesh(outF32, o, s.x, s.y, s.z, s.yaw, s.seatHeight);
      }

      for (let i = 0; i < items.length; i++) {
        if (o >= cap) break;
        const it = items[i];
        if (it.picked) continue;
        totStatic++;
        if (cullActive) {
          const dx = it.x - cx, dy = (it.y + 0.25) - cy, dz = it.z - cz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > 3600.0) continue;
          if (d2 > 400.0 && (dx * fx + dy * fy + dz * fz) <= -0.25 * Math.sqrt(d2)) continue;
        }
        visStatic++;
        o = renderPropMesh(outF32, o, it.type, it.x, it.y, it.z, it.yaw, st.lastTime, it.indoor ? intFlag : 0, true);
      }
      st.lastVisibleStaticCount = visStatic;
      st.lastTotalStaticCount = totStatic;
      for (let i = 0; i < projectiles.length; i++) {
        if (o >= cap) break;
        const pr = projectiles[i];
        o = renderPropMesh(outF32, o, pr.type, pr.x, pr.y, pr.z, st.lastTime * 8.0, st.lastTime, pr.indoor ? intFlag : 0, true);
      }
      for (let i = 0; i < activeDecoys.length; i++) {
        if (o >= cap) break;
        const dc = activeDecoys[i];
        o = renderPropMesh(outF32, o, dc.type, dc.x, dc.y, dc.z, st.lastTime * 4.0, st.lastTime, dc.indoor ? intFlag : 0, true);
      }
      for (let i = 0; i < shards.length; i++) {
        if (o >= cap) break;
        const sh = shards[i];
        o = emitBox(outF32, o, sh.x, sh.y, sh.z, 0.015, 0.008, 0.022, st.lastTime * 10 + i, [5, 0.25, 0.65, 0.35], 0.95, 0.8, sh.indoor ? intFlag : 0);
      }
      return o - off;
    }

    function getLights(outArr) {
      const arr = Array.isArray(outArr) ? outArr : [];
      if (st.heldItem && st.heldItem.type === 'candle' && st.heldItem.active && !st.hiding) {
        const flick = 0.92 + 0.08 * Math.sin(st.lastTime * 14.0);
        candleLightSlot.r = 1.55 * flick;
        candleLightSlot.g = 0.96 * flick;
        candleLightSlot.b = 0.44 * flick;
        candleLightSlot.radius = 10.5;
        arr.push(candleLightSlot);
      }
      return arr;
    }

    function getState() {
      return {
        seated: st.seated,
        activeSeatId: st.activeSeatId,
        activeSeat: st.activeSeat ? {
          id: st.activeSeat.id,
          kind: st.activeSeat.kind,
          label: st.activeSeat.label,
          x: st.activeSeat.x,
          y: st.activeSeat.y,
          z: st.activeSeat.z,
          yaw: st.activeSeat.yaw,
          seatHeight: st.activeSeat.seatHeight
        } : null,
        hiding: st.hiding,
        activeHideSpotId: st.activeHideSpotId,
        activeHideKind: st.activeHideSpot ? st.activeHideSpot.kind : null,
        activeHideLabel: st.activeHideSpot ? st.activeHideSpot.label : null,
        activeHideExitLabel: st.activeHideSpot ? st.activeHideSpot.exitLabel : null,
        heldItem: st.heldItem ? {
          id: st.heldItem.id,
          type: st.heldItem.type,
          label: st.heldItem.label,
          active: !!st.heldItem.active,
          keyHint: (ITEM_META[st.heldItem.type] && ITEM_META[st.heldItem.type].keyHint) || 'Z',
          actionLabel: (ITEM_META[st.heldItem.type] && ITEM_META[st.heldItem.type].actionLabel) || '使用',
          throwable: !!(ITEM_META[st.heldItem.type] && ITEM_META[st.heldItem.type].throwable)
        } : null,
        heldItemMeta: st.heldItem ? (ITEM_META[st.heldItem.type] || null) : null,
        medkitCount: st.medkitCount,
        maxMedkits: MAX_MEDKITS,
        medkitPickupCount: indoorMedkitCount,
        umbrellaOpen: !!(st.heldItem && st.heldItem.type === 'umbrella' && st.heldItem.active),
        calmTimer: st.calmTimer,
        heartbeatCalmBonus: st.calmTimer > 0 ? -18 : 0,
        staminaRegenMul: st.seated ? 2.4 : (st.hiding ? 2.0 : (st.calmTimer > 0 ? 1.5 : 1.0)),
        seatCount: seats.length,
        hidingSpotCount: hidingSpots.length,
        trashBinCount,
        itemCount: items.length,
        visibleStaticCount: st.lastVisibleStaticCount,
        totalStaticCount: st.lastTotalStaticCount
      };
    }

    function getSeats() { return seats; }
    function getItems() { return items; }
    function getHidingSpots() { return hidingSpots; }

    return {
      maxFloats: maxItemFloats,
      getNearestSeat,
      sit,
      standUp,
      getNearestHidingSpot,
      enterHide,
      exitHide,
      getNearestItem,
      pickupNearest,
      pickupByType,
      useOrThrowHeldItem,
      useMedkit,
      giveMedkitForQA,
      resetInventory,
      getItemMeta: function (type) { return ITEM_META[type] || null; },
      update,
      writeVerts,
      getLights,
      getState,
      getSeats,
      getItems,
      getHidingSpots,
      // Lantern risk/reward API (lantern-design)
      getLanternState,
      flareLantern: function (opts) { return triggerFlare(opts, false); },
      isPointRevealed,
      lampCoverageAt: lampCoverage,
      getLightClues,
      getOilCans,
      markLightClueFound,
      resetLanternRun,
      exportSaveState: function () {
        return {
          medkitCount: st.medkitCount || 0,
          heldItemType: (st.heldItem && st.heldItem.type) ? st.heldItem.type : null,
          heldItemActive: !!(st.heldItem && st.heldItem.active),
          lanternOil: (typeof lr.oil === 'number' && Number.isFinite(lr.oil)) ? lr.oil : 1.0,
          revealedLightClues: lightClues.filter(function (c) { return !!c.revealed; }).map(function (c) { return c.id; }),
          foundLightClues: lightClues.filter(function (c) { return !!c.found; }).map(function (c) { return c.id; })
        };
      },
      importSaveState: function (snap) {
        if (!snap || typeof snap !== 'object') return getState();
        lr.wasStory = true;
        lr.lastActIndex = currentActIndex();
        st.medkitCount = clamp(Number(snap.medkitCount) || 0, 0, 3) | 0;
        if (snap.heldItemType && ITEM_META[snap.heldItemType] && !ITEM_META[snap.heldItemType].isMedkit) {
          const meta = ITEM_META[snap.heldItemType];
          st.heldItem = {
            id: 'saved_' + snap.heldItemType,
            type: snap.heldItemType,
            label: meta.label,
            active: !!snap.heldItemActive,
            keyHint: meta.keyHint || 'Z',
            actionLabel: meta.actionLabel || '使用',
            throwable: !!meta.throwable
          };
          st.umbrellaOpen = (snap.heldItemType === 'umbrella' && !!snap.heldItemActive);
        } else {
          st.heldItem = null;
          st.umbrellaOpen = false;
        }
        if (typeof snap.lanternOil === 'number' && Number.isFinite(snap.lanternOil)) {
          lr.oil = clamp(snap.lanternOil, 0.15, 1.0);
          LS.oil = lr.oil;
        }
        const revSet = new Set(Array.isArray(snap.revealedLightClues) ? snap.revealedLightClues : []);
        const fndSet = new Set(Array.isArray(snap.foundLightClues) ? snap.foundLightClues : []);
        let foundCnt = 0;
        for (let i = 0; i < lightClues.length; i++) {
          lightClues[i].revealed = revSet.has(lightClues[i].id) || fndSet.has(lightClues[i].id);
          lightClues[i].found = fndSet.has(lightClues[i].id);
          if (lightClues[i].found) foundCnt++;
        }
        LS.lightCluesFound = foundCnt;
        LS.dread = 0;
        return getState();
      }
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);


