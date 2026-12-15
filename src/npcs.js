// ===== MODULE: npcs.js =====
// ============================================================================
// 《十一月的萧邦 · 夜曲》 — AAA Sculpted Cast NPCs & Walking Ambient Citizens
// Milestone M1 (Phase II):
//  • Smooth welded-normal parametric surface() + chainLoft() sculptor
//    (20–24 radial segments at Near LOD, 10-segment silhouette at Mid LOD).
//  • Outward CCW triangle winding guarantee in right-handed model space
//    (+X right, +Y up, -Z forward, feet at y = 0).
//  • Sculpted anatomy & faces (cranium, brow ridge, recessed orbital sockets,
//    nose bridge/nostrils, lips/philtrum, cheekbones/jawline, ears, almond eyes
//    with sclera/iris/eyelid folds, character-specific hair & headwear).
//  • 5-finger articulated hands gripping signature props on all 8 Cast NPCs.
//  • Tailored layered garments (Pianist frock coat with zero chest gaps,
//    Sacristan cassock & stole, Watchmaker apron & rolled sleeves, Florist
//    mourning dress/apron/shawl + willow rose basket, Gondolier striped shirt,
//    crimson sash & carved oar, Archivist/Bookseller/Keeper bespoke attire).
//  • 6 Walking Ambient Citizens on closed dry-ground patrol loops with obstacle
//    avoidance and weather-reactive 3D ribbed domed / furled rain umbrellas.
//  • MAX_FLOATS_CAP = 720000, zero per-frame heap allocations, 18-float stride.
// ============================================================================
(function (root) {
  'use strict';

  const NS = (root.NOCTURNE = root.NOCTURNE || {});
  const STRIDE = 18;
  const PI = Math.PI;
  const TAU = Math.PI * 2;
  const DEG2RAD = Math.PI / 180;

  const MAX_HEAD_YAW = 54 * DEG2RAD;
  const MAX_HEAD_PITCH = 22 * DEG2RAD;
  const GAZE_RANGE = 13.5;

  const LOD_NEAR_DIST = 20.0;
  const SHADOW_NEAR_DIST = 28.0;
  const CULL_FAR_DIST = 58.0;
  const CULL_QUEST_DIST = 58.0;
  const CLOTH_MICRO_DIST = 32.0;
  const LOD_THROTTLE_DIST = 30.0;
  const LOD_STEP_SEC = 1.0 / 15.0;
  const MAX_FLOATS_CAP = 1750000;
  const INTERIOR_LAYER_FLAG = NS.INTERIOR_LAYER_FLAG || 32;
  const getInteriorFlag = () => (NS.INTERIOR_LAYER_FLAG || INTERIOR_LAYER_FLAG);
  const NPC_COLLIDER_RADIUS = 0.46; // >= 0.44m so + player 0.32m => >= 0.78m (>= 0.76m anti-head-clip!)
  const NPC_COLLIDER_HEIGHT = 1.92;
  const WALKER_ENV_PROBE_RADIUS = 0.38;

  // 10-Bone Articulated Rig Indices
  const BONE = {
    PELVIS: 0,
    TORSO: 1,
    HEAD: 2,
    ARM_L: 3,
    ARM_R: 4,
    PROP: 5,
    CLOAK: 6,
    LEG_L: 7,
    LEG_R: 8,
    UMBRELLA: 9
  };
  const NUM_BONES = 10;

  // ==========================================================================
  // 1. MATH & SPLINE HELPERS
  // ==========================================================================
  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smooth(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function spow(x, e) {
    return x < 0 ? -Math.pow(-x, e) : Math.pow(x, e);
  }

  function wrapAngle(a) {
    let x = (a + PI) % TAU;
    if (x < 0) x += TAU;
    return x - PI;
  }

  const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const vsc = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const vcross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
  const vlen = (a) => Math.hypot(a[0], a[1], a[2]);
  const vnorm = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]);
    return l > 1e-10 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
  };
  const vlerp = (a, b, t) => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t
  ];

  function m3I() { return [1, 0, 0, 0, 1, 0, 0, 0, 1]; }
  function m3V(m, v) {
    return [
      m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
      m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
      m[6] * v[0] + m[7] * v[1] + m[8] * v[2]
    ];
  }
  function m3Mul(a, b) {
    const o = new Array(9);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
      }
    }
    return o;
  }
  function rotX(a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [1, 0, 0, 0, c, -s, 0, s, c];
  }
  function rotY(a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [c, 0, s, 0, 1, 0, -s, 0, c];
  }
  function rotZ(a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [c, -s, 0, s, c, 0, 0, 0, 1];
  }

  function linspace(a, b, n) {
    const out = [];
    for (let i = 0; i <= n; i++) out.push(a + ((b - a) * i) / n);
    return out;
  }

  function crRow(rows, t) {
    const n = rows.length - 1;
    const f = clamp(t, 0, 1) * n;
    let i = Math.floor(f);
    if (i >= n) i = n - 1;
    const u = f - i, u2 = u * u, u3 = u2 * u;
    const r0 = rows[Math.max(0, i - 1)];
    const r1 = rows[i];
    const r2 = rows[i + 1];
    const r3 = rows[Math.min(n, i + 2)];
    const out = new Array(r1.length);
    for (let k = 0; k < r1.length; k++) {
      out[k] = 0.5 * (
        2 * r1[k] +
        (-r0[k] + r2[k]) * u +
        (2 * r0[k] - 5 * r1[k] + 4 * r2[k] - r3[k]) * u2 +
        (-r0[k] + 3 * r1[k] - 3 * r2[k] + r3[k]) * u3
      );
    }
    return out;
  }

  function linTab(tab, s, k) {
    if (s <= tab[0][0]) return tab[0][k];
    for (let i = 0; i < tab.length - 1; i++) {
      if (s <= tab[i + 1][0]) {
        const t = (s - tab[i][0]) / Math.max(1e-9, tab[i + 1][0] - tab[i][0]);
        const e = t * t * (3 - 2 * t) * 0.5 + t * 0.5;
        return lerp(tab[i][k], tab[i + 1][k], e);
      }
    }
    return tab[tab.length - 1][k];
  }

  // ==========================================================================
  // 2. SKINNED MESH BUILDER & PARAMETRIC SURFACE / LOFT SCULPTOR
  // ==========================================================================
  function NPCMeshBuilder(indoor) {
    this.intOff = indoor ? getInteriorFlag() : 0;
    this.P = [];
    this.N = [];
    this.T = [];
    this.TW = [];
    this.A = [];
    this.BI = [];
    this.BW = [];
    this.I = [];
    this.n = 0;
    this.blinkIdx = [];
    this.blinkDPos = [];
    this.jawIdx = [];
    this.jawDPos = [];
    this.browIdx = [];
    this.browDPos = [];
  }

  NPCMeshBuilder.prototype.mat = function (layer, r, g, b) {
    return [layer + this.intOff, r, g, b];
  };

  NPCMeshBuilder.prototype.addMorph = function (kind, vi, dx, dy, dz) {
    if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 1e-6) return;
    if (kind === 'blink') {
      this.blinkIdx.push(vi);
      this.blinkDPos.push(dx, dy, dz);
    } else if (kind === 'jawOpen') {
      this.jawIdx.push(vi);
      this.jawDPos.push(dx, dy, dz);
    } else if (kind === 'browRaise') {
      this.browIdx.push(vi);
      this.browDPos.push(dx, dy, dz);
    }
  };

  NPCMeshBuilder.prototype.rawVert = function (px, py, pz, nx, ny, nz, tx, ty, tz, tw, u, v, mat, ao, em, b0, w0, b1, w1) {
    const nl = Math.hypot(nx, ny, nz) || 1.0;
    nx /= nl; ny /= nl; nz /= nl;
    const ndt = tx * nx + ty * ny + tz * nz;
    let dx = tx - nx * ndt;
    let dy = ty - ny * ndt;
    let dz = tz - nz * ndt;
    let tl = Math.hypot(dx, dy, dz);
    if (tl < 1e-5) {
      if (Math.abs(ny) < 0.9) { dx = nz; dy = 0; dz = -nx; }
      else { dx = 1; dy = 0; dz = 0; }
      tl = Math.hypot(dx, dy, dz) || 1.0;
    }
    dx /= tl; dy /= tl; dz /= tl;
    const wSum = (w0 + w1) > 1e-6 ? (w0 + w1) : 1.0;
    const nw0 = (w0 + w1) > 1e-6 ? (w0 / wSum) : 1.0;
    const nw1 = (w0 + w1) > 1e-6 ? (w1 / wSum) : 0.0;

    this.P.push(px, py, pz);
    this.N.push(nx, ny, nz);
    this.T.push(dx, dy, dz);
    this.TW.push(tw < 0 ? -1.0 : 1.0);
    this.A.push(u, v, mat[0], clamp(ao, 0.12, 1.0), mat[1], mat[2], mat[3], em || 0);
    this.BI.push(b0 | 0, b1 | 0);
    this.BW.push(nw0, nw1);
    return this.n++;
  };

  NPCMeshBuilder.prototype.vert = function (px, py, pz, nx, ny, nz, tx, ty, tz, u, v, mat, ao, em, weights, tw) {
    const nl = Math.hypot(nx, ny, nz) || 1.0;
    nx /= nl; ny /= nl; nz /= nl;
    const ndt = tx * nx + ty * ny + tz * nz;
    let dx = tx - nx * ndt;
    let dy = ty - ny * ndt;
    let dz = tz - nz * ndt;
    let tl = Math.hypot(dx, dy, dz);
    if (tl < 1e-5) {
      if (Math.abs(ny) < 0.9) { dx = nz; dy = 0; dz = -nx; }
      else { dx = 1; dy = 0; dz = 0; }
      tl = Math.hypot(dx, dy, dz) || 1.0;
    }
    dx /= tl; dy /= tl; dz /= tl;

    let b0 = 0, w0 = 1.0, b1 = 0, w1 = 0.0;
    if (Array.isArray(weights) && weights.length > 0) {
      let best0 = -1, bestW0 = 0, best1 = -1, bestW1 = 0;
      for (let i = 0; i < weights.length; i++) {
        const bw = weights[i];
        if (!bw || bw[1] <= 1e-5) continue;
        if (bw[1] > bestW0) {
          best1 = best0; bestW1 = bestW0;
          best0 = bw[0]; bestW0 = bw[1];
        } else if (bw[1] > bestW1) {
          best1 = bw[0]; bestW1 = bw[1];
        }
      }
      if (best0 >= 0) {
        const sum = bestW0 + bestW1;
        b0 = best0; w0 = bestW0 / sum;
        b1 = best1 >= 0 ? best1 : best0;
        w1 = best1 >= 0 ? bestW1 / sum : 0.0;
      }
    }

    this.P.push(px, py, pz);
    this.N.push(nx, ny, nz);
    this.T.push(dx, dy, dz);
    this.TW.push(tw !== undefined && tw < 0 ? -1.0 : 1.0);
    this.A.push(u, v, mat[0], clamp(ao, 0.15, 1.0), mat[1], mat[2], mat[3], em || 0);
    this.BI.push(b0 | 0, b1 | 0);
    this.BW.push(w0, w1);
    return this.n++;
  };

  NPCMeshBuilder.prototype.triCCW = function (a, b, c) {
    const P = this.P, Nm = this.N;
    const a3 = a * 3, b3 = b * 3, c3 = c * 3;
    const e1x = P[b3] - P[a3], e1y = P[b3 + 1] - P[a3 + 1], e1z = P[b3 + 2] - P[a3 + 2];
    const e2x = P[c3] - P[a3], e2y = P[c3 + 1] - P[a3 + 1], e2z = P[c3 + 2] - P[a3 + 2];
    const gx = e1y * e2z - e1z * e2y;
    const gy = e1z * e2x - e1x * e2z;
    const gz = e1x * e2y - e1y * e2x;
    if (gx * gx + gy * gy + gz * gz <= 1e-14) return;
    // Right-handed outward CCW: geometric cross (b-a)x(c-a) aligns with outward vertex normal sum
    const nx = Nm[a3] + Nm[b3] + Nm[c3];
    const ny = Nm[a3 + 1] + Nm[b3 + 1] + Nm[c3 + 1];
    const nz = Nm[a3 + 2] + Nm[b3 + 2] + Nm[c3 + 2];
    if (gx * nx + gy * ny + gz * nz >= 0) this.I.push(a, b, c);
    else this.I.push(a, c, b);
  };

  NPCMeshBuilder.prototype.compile = function (extraMeta) {
    // Seamlessly weld vertex normals across coincident same-layer cloth/leather junctions
    // (u=0 / u=1 periodic seams & coat/cloak body-to-turned-hem-lip boundaries) while preserving
    // intentional hard folds, inner linings & distinct material layers.
    const nV = this.n;
    if (nV > 3) {
      const P = this.P, Nm = this.N, Tm = this.T, Am = this.A, BIm = this.BI;
      const buckets = new Map();
      for (let i = 0; i < nV; i++) {
        const i3 = i * 3, a8 = i * 8;
        const lay = Am[a8 + 2] | 0;
        const baseLay = lay % 32;
        if (baseLay !== 7 && baseLay !== 10 && baseLay !== 13 && baseLay !== 15 && baseLay !== 23) continue;
        const kx = Math.round(P[i3] * 2500);
        const ky = Math.round(P[i3 + 1] * 2500);
        const kz = Math.round(P[i3 + 2] * 2500);
        const key = lay + ':' + BIm[i * 2] + ':' + kx + ':' + ky + ':' + kz;
        let arr = buckets.get(key);
        if (!arr) { arr = []; buckets.set(key, arr); }
        arr.push(i);
      }
      buckets.forEach((arr) => {
        if (arr.length < 2) return;
        const len = arr.length;
        const outNx = new Float32Array(len);
        const outNy = new Float32Array(len);
        const outNz = new Float32Array(len);
        for (let a = 0; a < len; a++) {
          const ia3 = arr[a] * 3;
          let sx = Nm[ia3], sy = Nm[ia3 + 1], sz = Nm[ia3 + 2];
          for (let b = 0; b < len; b++) {
            if (a === b) continue;
            const ib3 = arr[b] * 3;
            const dx = P[ia3] - P[ib3], dy = P[ia3 + 1] - P[ib3 + 1], dz = P[ia3 + 2] - P[ib3 + 2];
            if (dx * dx + dy * dy + dz * dz > 1e-7) continue;
            const dot = Nm[ia3] * Nm[ib3] + Nm[ia3 + 1] * Nm[ib3 + 1] + Nm[ia3 + 2] * Nm[ib3 + 2];
            if (dot > 0.68) {
              sx += Nm[ib3]; sy += Nm[ib3 + 1]; sz += Nm[ib3 + 2];
            }
          }
          const sl = Math.hypot(sx, sy, sz) || 1.0;
          outNx[a] = sx / sl; outNy[a] = sy / sl; outNz[a] = sz / sl;
        }
        for (let a = 0; a < len; a++) {
          const ia3 = arr[a] * 3;
          const nx = outNx[a], ny = outNy[a], nz = outNz[a];
          Nm[ia3] = nx; Nm[ia3 + 1] = ny; Nm[ia3 + 2] = nz;
          let tx = Tm[ia3], ty = Tm[ia3 + 1], tz = Tm[ia3 + 2];
          const ndt = tx * nx + ty * ny + tz * nz;
          tx -= nx * ndt; ty -= ny * ndt; tz -= nz * ndt;
          let tl = Math.hypot(tx, ty, tz);
          if (tl < 1e-5) {
            if (Math.abs(ny) < 0.9) { tx = nz; ty = 0; tz = -nx; }
            else { tx = 1; ty = 0; tz = 0; }
            tl = Math.hypot(tx, ty, tz) || 1.0;
          }
          Tm[ia3] = tx / tl; Tm[ia3 + 1] = ty / tl; Tm[ia3 + 2] = tz / tl;
        }
      });
      // Safari / Apple Metal WebGL2 NaN guard: ensure no single triangle has anti-parallel vertex normals
      // (dot < -0.50) that could interpolate vWorldNorm through (0,0,0) -> normalize(0) = NaN in PBR_FS.
      const Im = this.I;
      for (let pass = 0; pass < 4; pass++) {
        for (let k = 0; k + 2 < Im.length; k += 3) {
          const p0 = Im[k] * 3, p1 = Im[k + 1] * 3, p2 = Im[k + 2] * 3;
          const d01 = Nm[p0] * Nm[p1] + Nm[p0 + 1] * Nm[p1 + 1] + Nm[p0 + 2] * Nm[p1 + 2];
          const d12 = Nm[p1] * Nm[p2] + Nm[p1 + 1] * Nm[p2 + 1] + Nm[p1 + 2] * Nm[p2 + 2];
          const d20 = Nm[p2] * Nm[p0] + Nm[p2 + 1] * Nm[p0 + 1] + Nm[p2 + 2] * Nm[p0 + 2];
          if (d01 >= -0.48 && d12 >= -0.48 && d20 >= -0.48) continue;
          const e1x = P[p1] - P[p0], e1y = P[p1 + 1] - P[p0 + 1], e1z = P[p1 + 2] - P[p0 + 2];
          const e2x = P[p2] - P[p0], e2y = P[p2 + 1] - P[p0 + 1], e2z = P[p2 + 2] - P[p0 + 2];
          let fnx = e1y * e2z - e1z * e2y;
          let fny = e1z * e2x - e1x * e2z;
          let fnz = e1x * e2y - e1y * e2x;
          const fl = Math.hypot(fnx, fny, fnz);
          if (fl < 1e-11) continue;
          fnx /= fl; fny /= fl; fnz /= fl;
          const snx = Nm[p0] + Nm[p1] + Nm[p2], sny = Nm[p0 + 1] + Nm[p1 + 1] + Nm[p2 + 1], snz = Nm[p0 + 2] + Nm[p1 + 2] + Nm[p2 + 2];
          if (fnx * snx + fny * sny + fnz * snz < 0) { fnx = -fnx; fny = -fny; fnz = -fnz; }
          for (const pv of [p0, p1, p2]) {
            let nx = Nm[pv] * 0.50 + fnx * 0.50;
            let ny = Nm[pv + 1] * 0.50 + fny * 0.50;
            let nz = Nm[pv + 2] * 0.50 + fnz * 0.50;
            const nl = Math.hypot(nx, ny, nz) || 1.0;
            nx /= nl; ny /= nl; nz /= nl;
            Nm[pv] = nx; Nm[pv + 1] = ny; Nm[pv + 2] = nz;
            let tx = Tm[pv], ty = Tm[pv + 1], tz = Tm[pv + 2];
            const ndt = tx * nx + ty * ny + tz * nz;
            tx -= nx * ndt; ty -= ny * ndt; tz -= nz * ndt;
            let tl = Math.hypot(tx, ty, tz);
            if (tl < 1e-5) {
              if (Math.abs(ny) < 0.9) { tx = nz; ty = 0; tz = -nx; }
              else { tx = 1; ty = 0; tz = 0; }
              tl = Math.hypot(tx, ty, tz) || 1.0;
            }
            Tm[pv] = tx / tl; Tm[pv + 1] = ty / tl; Tm[pv + 2] = tz / tl;
          }
        }
      }
    }

    const IdxCtor = this.n < 65536 ? Uint16Array : Uint32Array;
    const hasMorphs = (this.blinkIdx.length + this.jawIdx.length + this.browIdx.length) > 0;
    const out = {
      nVerts: this.n,
      nTris: (this.I.length / 3) | 0,
      emittedVerts: this.I.length,
      P: new Float32Array(this.P),
      N: new Float32Array(this.N),
      T: new Float32Array(this.T),
      TW: new Float32Array(this.TW),
      A: new Float32Array(this.A),
      BI: new Uint8Array(this.BI),
      BW: new Float32Array(this.BW),
      I: new IdxCtor(this.I),
      hasMorphs,
      blinkIdx: hasMorphs ? new IdxCtor(this.blinkIdx) : null,
      blinkDPos: hasMorphs ? new Float32Array(this.blinkDPos) : null,
      jawIdx: hasMorphs ? new IdxCtor(this.jawIdx) : null,
      jawDPos: hasMorphs ? new Float32Array(this.jawDPos) : null,
      browIdx: hasMorphs ? new IdxCtor(this.browIdx) : null,
      browDPos: hasMorphs ? new Float32Array(this.browDPos) : null
    };
    if (extraMeta) Object.assign(out, extraMeta);
    return out;
  };

  // Smooth welded-normal parametric surface p = fn(u, v), outward CCW winding guaranteed
  function surface(mb, fn, opts) {
    const o = opts || {};
    const us = o.uSamples || linspace(o.u0 !== undefined ? o.u0 : 0, o.u1 !== undefined ? o.u1 : 1, o.nu || 16);
    const vs = o.vSamples || linspace(o.v0 !== undefined ? o.v0 : 0, o.v1 !== undefined ? o.v1 : 1, o.nv || 8);
    const wrapV = !!o.wrapV;
    const vMin = vs[0], vMax = vs[vs.length - 1];
    const h = 1e-4;

    const normalAt = (u, v) => {
      let vv = v;
      for (let att = 0; att < 6; att++) {
        const pu1 = fn(u + h, vv), pu0 = fn(u - h, vv);
        let va = vv - h, vb = vv + h;
        if (!wrapV) {
          if (va < vMin) va = vMin;
          if (vb > vMax) vb = vMax;
        }
        const pv1 = fn(u, vb), pv0 = fn(u, va);
        const du = vsub(pu1, pu0), dv = vsub(pv1, pv0);
        const cr = vcross(du, dv);
        const ld = vlen(du), lv = vlen(dv), lc = vlen(cr);
        if (ld > 1e-9 && lv > 1e-9 && lc > 1e-6 * ld * lv) {
          return { n: vsc(cr, 1 / lc), t: vsc(du, 1 / ld) };
        }
        const mid = 0.5 * (vMin + vMax);
        vv = vv + (mid - vv) * 0.02 * (att + 1);
      }
      return { n: [0, 1, 0], t: [1, 0, 0] };
    };

    // Determine outward orientation sign
    let sign = 1;
    if (o.outAt) {
      const r = normalAt(o.outAt[0], o.outAt[1]);
      sign = vdot(r.n, o.outAt[2]) >= 0 ? 1 : -1;
    } else if (wrapV) {
      const u = us[0] + 0.137 * (us[us.length - 1] - us[0]);
      let cen = [0, 0, 0];
      for (let k = 0; k < 16; k++) cen = vadd(cen, fn(u, vMin + ((vMax - vMin) * k) / 16));
      cen = vsc(cen, 1 / 16);
      const vt = vMin + 0.31 * (vMax - vMin);
      sign = vdot(normalAt(u, vt).n, vsub(fn(u, vt), cen)) >= 0 ? 1 : -1;
    } else {
      const vMid = 0.5 * (vMin + vMax);
      let cen = [0, 0, 0];
      for (let k = 0; k < 16; k++) cen = vadd(cen, fn(us[0] + ((us[us.length - 1] - us[0]) * k) / 16, vMid));
      cen = vsc(cen, 1 / 16);
      const uTest = us[0] + 0.37 * (us[us.length - 1] - us[0]);
      sign = vdot(normalAt(uTest, vMid).n, vsub(fn(uTest, vMid), cen)) >= 0 ? 1 : -1;
    }
    if (o.flip) sign = -sign;

    const nc = us.length;
    const base = mb.n;
    const su = o.uvScale ? o.uvScale[0] : 1;
    const sv = o.uvScale ? o.uvScale[1] : 1;
    const u0 = us[0], uSpan = us[nc - 1] - u0 || 1;
    const v0 = vs[0], vSpan = vs[vs.length - 1] - v0 || 1;

    for (let j = 0; j < vs.length; j++) {
      const v = vs[j];
      for (let i = 0; i < nc; i++) {
        const u = us[i];
        const p = fn(u, v);
        const r = normalAt(u, v);
        const n = vsc(r.n, sign);
        const mat = typeof o.mat === 'function' ? o.mat(u, v, p) : o.mat;
        const ao = typeof o.ao === 'function' ? o.ao(u, v, p) : (o.ao !== undefined ? o.ao : 1.0);
        const em = typeof o.em === 'function' ? o.em(u, v, p) : (o.em || 0);
        const w = typeof o.weights === 'function' ? o.weights(u, v, p) : o.weights;
        let texU = ((u - u0) / uSpan) * su;
        let texV = ((v - v0) / vSpan) * sv;
        if (typeof o.uv === 'function') {
          const uvOut = o.uv(u, v, p);
          texU = uvOut[0];
          texV = uvOut[1];
        }
        mb.vert(
          p[0], p[1], p[2],
          n[0], n[1], n[2],
          r.t[0], r.t[1], r.t[2],
          texU,
          texV,
          mat, ao, em, w
        );
      }
    }

    // Unify collapsed pole rings (dome caps, shako/hat crowns, button/finial poles where r -> 0)
    // so pole cap triangles carry a clean axial normal instead of opposite radial normals.
    if (!wrapV && vs.length >= 2 && nc >= 3) {
      for (const jPole of [0, vs.length - 1]) {
        const rowStart = base + jPole * nc;
        let cxP = 0, cyP = 0, czP = 0;
        for (let i = 0; i < nc; i++) {
          const p3 = (rowStart + i) * 3;
          cxP += mb.P[p3]; cyP += mb.P[p3 + 1]; czP += mb.P[p3 + 2];
        }
        cxP /= nc; cyP /= nc; czP /= nc;
        let maxR2 = 0;
        for (let i = 0; i < nc; i++) {
          const p3 = (rowStart + i) * 3;
          const dx = mb.P[p3] - cxP, dy = mb.P[p3 + 1] - cyP, dz = mb.P[p3 + 2] - czP;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > maxR2) maxR2 = d2;
        }
        if (maxR2 < 2.25e-6) {
          let snx = 0, sny = 0, snz = 0;
          for (let i = 0; i < nc; i++) {
            const p3 = (rowStart + i) * 3;
            snx += mb.N[p3]; sny += mb.N[p3 + 1]; snz += mb.N[p3 + 2];
          }
          let sl = Math.hypot(snx, sny, snz);
          if (sl < 1e-4) {
            const jAdj = jPole === 0 ? 1 : (vs.length - 2);
            const adjStart = base + jAdj * nc;
            let ax = 0, ay = 0, az = 0;
            for (let i = 0; i < nc; i++) {
              const p3 = (adjStart + i) * 3;
              ax += mb.P[p3]; ay += mb.P[p3 + 1]; az += mb.P[p3 + 2];
            }
            snx = cxP - ax / nc; sny = cyP - ay / nc; snz = czP - az / nc;
            sl = Math.hypot(snx, sny, snz);
          }
          if (sl > 1e-6) { snx /= sl; sny /= sl; snz /= sl; }
          else { snx = 0; sny = 1; snz = 0; }
          let tx = Math.abs(sny) < 0.9 ? snz : 1, ty = 0, tz = Math.abs(sny) < 0.9 ? -snx : 0;
          const tl = Math.hypot(tx, ty, tz) || 1;
          tx /= tl; ty /= tl; tz /= tl;
          for (let i = 0; i < nc; i++) {
            const p3 = (rowStart + i) * 3;
            mb.N[p3] = snx; mb.N[p3 + 1] = sny; mb.N[p3 + 2] = snz;
            mb.T[p3] = tx; mb.T[p3 + 1] = ty; mb.T[p3 + 2] = tz;
          }
        }
      }
    }

    for (let j = 0; j < vs.length - 1; j++) {
      for (let i = 0; i < nc - 1; i++) {
        const a = base + j * nc + i;
        const b = a + 1;
        const c = a + nc + 1;
        const d = a + nc;
        mb.triCCW(a, b, c);
        mb.triCCW(a, c, d);
      }
    }
  }

  // Smooth spline loft along a 3D joint chain with optional dome start & lip end
  function chainLoft(mb, o) {
    const ch = o.chain;
    const segL = [], segD = [];
    for (let i = 0; i < ch.length - 1; i++) {
      const d = vsub(ch[i + 1], ch[i]);
      segL.push(vlen(d));
      segD.push(vnorm(d));
    }
    const knots = [0];
    for (let i = 0; i < segL.length; i++) knots.push(knots[knots.length - 1] + segL[i]);

    const axisAt = (s) => {
      if (s <= 0) return vadd(ch[0], vsc(segD[0], s));
      for (let i = 0; i < segL.length; i++) {
        if (s <= knots[i + 1] || i === segL.length - 1) {
          return vadd(ch[i], vsc(segD[i], s - knots[i]));
        }
      }
      return ch[ch.length - 1];
    };

    const dirAt = (s) => {
      let d = segD[0];
      for (let i = 1; i < segL.length; i++) {
        const t = smooth(knots[i] - 0.05, knots[i] + 0.05, s);
        d = vnorm(vlerp(d, segD[i], t));
      }
      return d;
    };

    const sStart = o.sStart || 0;
    const sEnd = o.sEnd !== undefined ? o.sEnd : knots[knots.length - 1];
    const dome = o.dome || 0.015;
    const lip = o.lip || 0.008;
    const r0 = o.prof[0][1];
    const VD = o.noDome ? 0.0 : 0.12;
    const VL = o.noLip ? 1.0 : 0.88;

    const param = (v) => {
      if (VD > 0 && v < VD) {
        const b = (v / VD) * PI * 0.5;
        return [sStart - dome * Math.cos(b), r0 * Math.sin(b)];
      }
      if (v <= VL) {
        const s = sStart + ((sEnd - sStart) * (v - VD)) / Math.max(1e-6, VL - VD);
        return [s, linTab(o.prof, s, 1)];
      }
      const t = (v - VL) / Math.max(1e-6, 1 - VL);
      const rEnd = linTab(o.prof, sEnd, 1);
      // Thick 180-degree rolled cuff bead turning back inside the sleeve/trouser tunnel (zero paper-thin edges!)
      const ang = t * PI;
      const sTurn = sEnd + 0.0032 * Math.sin(ang) - (lip * 1.35) * Math.pow(t, 1.65);
      const rTurn = lerp(rEnd, rEnd * 0.56, 0.5 * (1 - Math.cos(ang)));
      return [sTurn, rTurn];
    };

    const fn = (u, v) => {
      const [s, r] = param(v);
      const a = axisAt(s), d = dirAt(s);
      let ex = vsub([1, 0, 0], vsc(d, d[0]));
      if (vlen(ex) < 1e-4) ex = vsub([0, 1, 0], vsc(d, d[1]));
      ex = vnorm(ex);
      const ez = vnorm(vcross(d, ex));
      const th = u * TAU;
      let rr = r;
      const lipFade = v > VL ? (1.0 - smooth(VL, 1.0, v)) : 1.0;
      if (o.crease) rr += o.crease * lipFade * Math.exp(-Math.pow(wrapAngle(th - PI * 0.5) / 0.16, 2)) * smooth(0.05, 0.3, s);
      if (o.fold) rr += o.fold(th, s, v) * lipFade;
      return vadd(a, vadd(vsc(ex, rr * Math.cos(th)), vsc(ez, rr * (o.ellZ || 1) * Math.sin(th))));
    };

    surface(mb, fn, {
      nu: o.nu,
      nv: o.nv,
      mat: o.mat,
      ao: (u, v, p) => {
        const baseAo = typeof o.ao === 'function' ? o.ao(u, v, p, param(v)[0]) : (o.ao !== undefined ? o.ao : 0.88);
        return v > VL ? baseAo * lerp(1.0, 0.26, smooth(VL, 1.0, v)) : baseAo;
      },
      em: o.em,
      uvScale: o.uvScale || [3.0, 4.8],
      weights: (u, v, p) => o.weights(param(v)[0], knots, u, v, p),
      vSamples: o.vSamples
    });
  }

  function superEllipsoid(mb, c, rx, ry, rz, e1, e2, o) {
    const R = o.rot || null;
    const fn = (u, v) => {
      const th = u * TAU, ph = -PI * 0.5 + PI * v;
      const cp = Math.cos(ph), sp = Math.sin(ph);
      let p = [
        rx * spow(cp, e1) * spow(Math.cos(th), e2),
        ry * spow(sp, e1),
        rz * spow(cp, e1) * spow(Math.sin(th), e2)
      ];
      if (o.deform) p = o.deform(p, u, v);
      if (R) p = m3V(R, p);
      return vadd(c, p);
    };
    surface(mb, fn, {
      nu: o.nu || 10,
      nv: o.nv || 6,
      mat: o.mat,
      ao: o.ao,
      em: o.em,
      weights: o.weights,
      uvScale: o.uvScale || [1.0, 0.7]
    });
  }

  function tubeSeg(mb, a, b, r0, r1, nu, nv, mat, ao, em, weights, capEnds) {
    const dir = vsub(b, a);
    const len = vlen(dir);
    if (len < 1e-6) return;
    const d = vsc(dir, 1 / len);
    const ref = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const ex = vnorm(vcross(ref, d));
    const ez = vcross(d, ex);
    const rr1 = r1 !== undefined ? r1 : r0;
    surface(mb, (u, v) => {
      const th = u * TAU;
      let r = lerp(r0, rr1, v);
      if (capEnds) {
        if (v < 0.08) r *= Math.sqrt(Math.max(0.01, 1 - Math.pow((0.08 - v) / 0.08, 2)));
        else if (v > 0.92) r *= Math.sqrt(Math.max(0.01, 1 - Math.pow((v - 0.92) / 0.08, 2)));
      }
      const c = Math.cos(th), s = Math.sin(th);
      const p = vlerp(a, b, v);
      return [
        p[0] + (ex[0] * c + ez[0] * s) * r,
        p[1] + (ex[1] * c + ez[1] * s) * r,
        p[2] + (ex[2] * c + ez[2] * s) * r
      ];
    }, {
      nu: nu || 8,
      nv: nv || 3,
      mat,
      ao: ao !== undefined ? ao : 0.9,
      em: em || 0,
      weights,
      uvScale: [1.0, 1.1],
      outAt: [0.0, 0.5, ex]
    });
  }

  // Volumetric 3D tapered hair-ribbon lock (closed lenticular cross-section, v along strand for Kajiya-Kay L22 sheen)
  function buildHairRibbonLock(mb, p0, p1, p2, headCenter, w0, w1, thick, nu, nv, mat, aoBase, weights) {
    const evalCurve = (v) => {
      const iv = 1 - v;
      return [
        iv * iv * p0[0] + 2 * iv * v * p1[0] + v * v * p2[0],
        iv * iv * p0[1] + 2 * iv * v * p1[1] + v * v * p2[1],
        iv * iv * p0[2] + 2 * iv * v * p1[2] + v * v * p2[2]
      ];
    };
    const evalFrame = (v) => {
      const c = evalCurve(v);
      const dRaw = [
        2 * (1 - v) * (p1[0] - p0[0]) + 2 * v * (p2[0] - p1[0]),
        2 * (1 - v) * (p1[1] - p0[1]) + 2 * v * (p2[1] - p1[1]),
        2 * (1 - v) * (p1[2] - p0[2]) + 2 * v * (p2[2] - p1[2])
      ];
      const d = vnorm(dRaw);
      let outRaw = vsub(c, headCenter);
      if (vlen(outRaw) < 1e-5) outRaw = [0, 1, 0];
      let en = vsub(outRaw, vsc(d, vdot(outRaw, d)));
      if (vlen(en) < 1e-5) en = vcross(d, [1, 0, 0]);
      if (vlen(en) < 1e-5) en = vcross(d, [0, 0, 1]);
      en = vnorm(en);
      const ew = vnorm(vcross(d, en));
      return { c, d, en, ew };
    };
    const midFrame = evalFrame(0.45);
    surface(mb, (u, v) => {
      const fr = evalFrame(v);
      const th = u * TAU, cs = Math.cos(th), sn = Math.sin(th);
      const rootTaper = v < 0.12 ? (0.48 + 0.52 * (v / 0.12)) : 1.0;
      const tipTaper = v > 0.68 ? Math.pow(Math.max(0.05, 1.0 - (v - 0.68) / 0.32), 0.78) : 1.0;
      const w = lerp(w0, w1, v) * rootTaper * tipTaper;
      const tk = thick * (0.42 + 0.58 * Math.sin(PI * Math.min(0.96, 0.08 + v * 0.86))) * tipTaper;
      const ridge = 1.0 + 0.16 * Math.cos(cs * PI * 2.0) * Math.max(0, sn);
      const wx = w * cs;
      const ny = tk * ridge * sn;
      return [
        fr.c[0] + fr.ew[0] * wx + fr.en[0] * ny,
        fr.c[1] + fr.ew[1] * wx + fr.en[1] * ny,
        fr.c[2] + fr.ew[2] * wx + fr.en[2] * ny
      ];
    }, {
      nu: nu || 6,
      nv: nv || 5,
      mat,
      ao: (u, v) => {
        const sn = Math.sin(u * TAU);
        const under = sn < 0 ? 0.22 * (-sn) : 0.0;
        return clamp((aoBase !== undefined ? aoBase : 0.78) * (0.72 + 0.28 * Math.sin(v * PI * 0.85)) - under, 0.28, 0.98);
      },
      uvScale: [1.2, 2.8],
      outAt: [0.25, 0.45, midFrame.en],
      weights: weights || (() => [[BONE.HEAD, 1]])
    });
  }

  // Double-sided curved 3D alpha-tested hair card (Round 11 Character Atlas subMat 4: u in [0..1], v = 1.00 root -> 0.75 wispy tip)
  function buildAtlasHairCard(mb, p0, p1, p2, headCenter, w0, w1, archLift, cardSlot, nu, nv, mat, aoBase, isNear, jawDelta) {
    const slot = (cardSlot | 0) & 3;
    const uMin = slot * 0.25 + 0.010;
    const uMax = (slot + 1) * 0.25 - 0.010;
    const evalCurve = (v) => {
      const iv = 1 - v;
      return [
        iv * iv * p0[0] + 2 * iv * v * p1[0] + v * v * p2[0],
        iv * iv * p0[1] + 2 * iv * v * p1[1] + v * v * p2[1],
        iv * iv * p0[2] + 2 * iv * v * p1[2] + v * v * p2[2]
      ];
    };
    const evalFrame = (v) => {
      const c = evalCurve(v);
      const dRaw = [
        2 * (1 - v) * (p1[0] - p0[0]) + 2 * v * (p2[0] - p1[0]),
        2 * (1 - v) * (p1[1] - p0[1]) + 2 * v * (p2[1] - p1[1]),
        2 * (1 - v) * (p1[2] - p0[2]) + 2 * v * (p2[2] - p1[2])
      ];
      const d = vnorm(dRaw);
      let outRaw = vsub(c, headCenter);
      if (vlen(outRaw) < 1e-5) outRaw = [0, 1, 0];
      let en = vsub(outRaw, vsc(d, vdot(outRaw, d)));
      if (vlen(en) < 1e-5) en = vcross(d, [1, 0, 0]);
      if (vlen(en) < 1e-5) en = vcross(d, [0, 0, 1]);
      en = vnorm(en);
      // ew = cross(en, d) so T = dp/du = ew and bitangent B = cross(N, T) = +d along strand (+v)!
      const ew = vnorm(vcross(en, d));
      return { c, d, en, ew };
    };
    const midFrame = evalFrame(0.45);
    const emitSide = (normalSign, offsetN, aoMul) => {
      const baseV = mb.n;
      surface(mb, (u, v) => {
        const fr = evalFrame(v);
        const sU = 2.0 * u - 1.0;
        const rootTaper = v < 0.10 ? (0.62 + 0.38 * (v / 0.10)) : 1.0;
        const tipTaper = v > 0.72 ? (1.0 - 0.38 * ((v - 0.72) / 0.28)) : 1.0;
        const halfW = lerp(w0, w1, v) * rootTaper * tipTaper;
        const camber = archLift * (1.0 - sU * sU) * (0.45 + 0.55 * Math.sin(v * PI * 0.9)) + offsetN;
        return [
          fr.c[0] + fr.ew[0] * (sU * halfW) + fr.en[0] * camber,
          fr.c[1] + fr.ew[1] * (sU * halfW) + fr.en[1] * camber,
          fr.c[2] + fr.ew[2] * (sU * halfW) + fr.en[2] * camber
        ];
      }, {
        nu: nu || 2,
        nv: nv || 4,
        mat,
        ao: (u, v) => clamp((aoBase !== undefined ? aoBase : 0.84) * aoMul * (0.74 + 0.26 * Math.sin(v * PI * 0.82)), 0.26, 0.98),
        uv: (u, v) => [lerp(uMin, uMax, u), lerp(0.994, 0.756, v)],
        outAt: [0.5, 0.45, vsc(midFrame.en, normalSign)],
        weights: () => [[BONE.HEAD, 1]]
      });
      if (jawDelta && isNear) {
        const endV = mb.n;
        for (let vi = baseV; vi < endV; vi++) {
          mb.addMorph('jawOpen', vi, jawDelta[0], jawDelta[1], jawDelta[2]);
        }
      }
    };
    emitSide(1.0, 0.0, 1.0);
    if (isNear) emitSide(-1.0, -0.0005, 0.74);
  }

  // ==========================================================================
  // 2B. ROUND 11 MAKEHUMAN CC0 PRESET & 2048^2 CHARACTER ATLAS INTEGRATION
  // ==========================================================================
  function getCharAtlasFlag() {
    return (NS.HUMAN_ASSETS && NS.HUMAN_ASSETS.CHAR_ATLAS_FLAG) || NS.CHAR_ATLAS_FLAG || 64;
  }

  function resolveHumanPreset(spec, isAmbient, npcIdx) {
    const HA = NS.HUMAN_ASSETS;
    if (!HA || typeof HA.getPreset !== 'function') return null;
    const tryGet = (id) => {
      if (!id) return null;
      const p = HA.getPreset(id);
      return (p && p.pos && p.idx && p.meta) ? p : null;
    };
    if (isAmbient) {
      const idx = npcIdx | 0;
      const pid = spec.female
        ? ((idx % 2 === 0) ? 'walker_f_young' : 'walker_f_mid')
        : ((spec.elder || (idx % 2 === 1)) ? 'walker_m_mid' : 'walker_m_young');
      return tryGet(pid) || tryGet(spec.female ? 'archivist' : 'hero');
    }
    return (
      tryGet(spec.presetId) ||
      tryGet(spec.id) ||
      (spec.id === 'cathedral_priest' || spec.id === 'lighthouse_keeper' ? tryGet('sacristan') : null) ||
      (spec.id === 'librarian' ? tryGet('archivist') : null) ||
      (spec.id === 'cemetery_keeper' ? tryGet('keeper') : null) ||
      (spec.id === 'conductor' ? tryGet('bookseller') : null) ||
      (spec.id === 'pianist' ? tryGet('hero') : null) ||
      tryGet(spec.female ? 'archivist' : (spec.elder ? 'sacristan' : 'hero'))
    );
  }

  // Build & cache dilated 3D radial head/neck envelope with per-Y Z-centerline czAt(y) so collars, hats, shako, kerchief & hoods align dead-center on MakeHuman anatomy!
  function getPresetEnvelope(preset) {
    if (preset._npcEnv) return preset._npcEnv;
    const pm = preset.meta || {};
    const pos = preset.pos;
    const part = preset.part;
    const vCount = preset.vCount || (pos.length / 3) | 0;
    const yMin = (pm.neckY || 1.44) - 0.16;
    const yMax = (pm.headTopY || 1.74) + 0.02;
    const NY = 44, NTH = 24;
    const neckBaseY = pm.neckY || 1.46;
    const minZRow = new Float32Array(NY);
    const maxZRow = new Float32Array(NY);
    const cntRow = new Uint16Array(NY);
    minZRow.fill(99);
    maxZRow.fill(-99);
    for (let v = 0; v < vCount; v++) {
      const pt = part ? part[v] : 0;
      if (pt !== 0 && pt !== 1 && pt !== 3) continue;
      const px = pos[v * 3], py = pos[v * 3 + 1], pz = pos[v * 3 + 2];
      if (py < yMin || py > yMax) continue;
      // Exclude trimmed outer-shoulder/clavicle vertices below neckY so envelope strictly tracks head & neck column!
      if (pt === 0 && py < neckBaseY - 0.003 && Math.abs(px) > 0.068) continue;
      const iy = clamp(Math.floor(((py - yMin) / Math.max(1e-4, yMax - yMin)) * NY), 0, NY - 1);
      if (pz < minZRow[iy]) minZRow[iy] = pz;
      if (pz > maxZRow[iy]) maxZRow[iy] = pz;
      cntRow[iy]++;
    }
    const czRow = new Float32Array(NY);
    let lastCz = pm.jawPivot ? pm.jawPivot[2] : -0.055;
    for (let iy = 0; iy < NY; iy++) {
      if (cntRow[iy] > 0) lastCz = 0.5 * (minZRow[iy] + maxZRow[iy]);
      czRow[iy] = lastCz;
    }
    // Smooth Z-centerline across Y slices
    const czSmooth = new Float32Array(NY);
    for (let iy = 0; iy < NY; iy++) {
      const c0 = czRow[Math.max(0, iy - 1)], c1 = czRow[iy], c2 = czRow[Math.min(NY - 1, iy + 1)];
      czSmooth[iy] = 0.25 * c0 + 0.50 * c1 + 0.25 * c2;
    }
    const czAt = (y) => {
      const fy = clamp(((y - yMin) / Math.max(1e-4, yMax - yMin)) * NY - 0.5, 0, NY - 1.001);
      const iy0 = Math.floor(fy), iy1 = Math.min(NY - 1, iy0 + 1);
      return lerp(czSmooth[iy0], czSmooth[iy1], fy - iy0);
    };

    const rawR = new Float32Array(NY * NTH);
    for (let v = 0; v < vCount; v++) {
      const pt = part ? part[v] : 0;
      if (pt !== 0 && pt !== 1 && pt !== 3) continue;
      const px = pos[v * 3], py = pos[v * 3 + 1];
      if (py < yMin || py > yMax) continue;
      const czHere = czAt(py);
      const pz = pos[v * 3 + 2] - czHere;
      const r = Math.hypot(px, pz);
      if (pt === 0 && py < neckBaseY - 0.003 && (Math.abs(px) > 0.068 || r > 0.072)) continue;
      const iy = clamp(Math.floor(((py - yMin) / Math.max(1e-4, yMax - yMin)) * NY), 0, NY - 1);
      let ang = Math.atan2(-pz, px); // 0=+X, PI/2=-Z (front), PI=-X, -PI/2=+Z (back)
      if (ang < 0) ang += TAU;
      const ith = clamp(Math.floor((ang / TAU) * NTH), 0, NTH - 1);
      const cell = iy * NTH + ith;
      if (r > rawR[cell]) rawR[cell] = r;
    }
    for (let iy = 0; iy < NY; iy++) {
      let rowMax = 0.042;
      for (let ith = 0; ith < NTH; ith++) rowMax = Math.max(rowMax, rawR[iy * NTH + ith]);
      for (let ith = 0; ith < NTH; ith++) {
        if (rawR[iy * NTH + ith] < 0.01) rawR[iy * NTH + ith] = rowMax * 0.86;
      }
    }
    const dilR = new Float32Array(NY * NTH);
    for (let iy = 0; iy < NY; iy++) {
      for (let ith = 0; ith < NTH; ith++) {
        let best = rawR[iy * NTH + ith];
        for (let dy = -1; dy <= 1; dy++) {
          const ny = clamp(iy + dy, 0, NY - 1);
          for (let dt = -1; dt <= 1; dt++) {
            const nt = (ith + dt + NTH) % NTH;
            best = Math.max(best, rawR[ny * NTH + nt]);
          }
        }
        dilR[iy * NTH + ith] = best;
      }
    }
    const sampleR = (y, th) => {
      if (y < yMin || y > yMax) return 0.0;
      const fy = clamp(((y - yMin) / Math.max(1e-4, yMax - yMin)) * NY - 0.5, 0, NY - 1.001);
      const iy0 = Math.floor(fy), iy1 = Math.min(NY - 1, iy0 + 1), ty = fy - iy0;
      let a = th % TAU;
      if (a < 0) a += TAU;
      const ft = (a / TAU) * NTH;
      const it0 = Math.floor(ft) % NTH, it1 = (it0 + 1) % NTH, tt = ft - Math.floor(ft);
      const r00 = dilR[iy0 * NTH + it0], r01 = dilR[iy0 * NTH + it1];
      const r10 = dilR[iy1 * NTH + it0], r11 = dilR[iy1 * NTH + it1];
      return lerp(lerp(r00, r01, tt), lerp(r10, r11, tt), ty);
    };
    const pushOut = (p, clearance, yLo, yHi) => {
      const y = p[1];
      if ((yLo !== undefined && y < yLo) || (yHi !== undefined && y > yHi)) return p;
      const czHere = czAt(y);
      const dx = p[0], dz = p[2] - czHere;
      const r = Math.hypot(dx, dz);
      if (r < 1e-5) return p;
      const th = Math.atan2(-dz, dx);
      const needR = sampleR(y, th) + (clearance !== undefined ? clearance : 0.0045);
      if (r >= needR) return p;
      const k = needR / r;
      return [dx * k, y, czHere + dz * k];
    };
    const scalpPt = (u, vFrac, loft) => {
      const y0 = pm.chinY || ((pm.headY || 1.58) - 0.088);
      const y1 = pm.headTopY || ((pm.headY || 1.58) + 0.112);
      const y = lerp(y0, y1, clamp(vFrac, 0.04, 0.995));
      const czHere = czAt(y);
      const th = u * TAU;
      const r = Math.max(0.022, sampleR(y, th)) + (loft || 0.0);
      const domeCap = vFrac > 0.88 ? Math.cos(((vFrac - 0.88) / 0.12) * PI * 0.44) : 1.0;
      return [r * domeCap * Math.cos(th), y, czHere - r * domeCap * Math.sin(th)];
    };
    const headCz = czAt(pm.headY || 1.60);
    const neckCz = czAt(pm.neckY || 1.48);
    preset._npcEnv = { yMin, yMax, cz: headCz, headCz, neckCz, czAt, sampleR, pushOut, scalpPt };
    return preset._npcEnv;
  }

  function resolveNpcCharTints(spec, preset, fallbackIris) {
    const pm = preset.meta || {};
    const table = NS.CHAR_SKIN_TONES || null;
    const direct = table ? table[spec.id] : null;
    const entry = direct || (table ? table[preset.id] : null) || null;
    const skinTone = (entry && entry.tint) || pm.skinTone || [0.96, 0.90, 0.85];
    const eyeTone = (entry && entry.eyeTint) || pm.irisTone || [
      clamp(fallbackIris[0] * 1.8, 0.20, 0.85),
      clamp(fallbackIris[1] * 1.8, 0.20, 0.85),
      clamp(fallbackIris[2] * 1.8, 0.20, 0.85)
    ];
    let hairTone = (entry && entry.hairTint)
      || (spec.hair ? [spec.hair[1], spec.hair[2], spec.hair[3]] : [0.22, 0.17, 0.14]);
    let browTone = (entry && entry.browTint)
      || [hairTone[0] * 0.88, hairTone[1] * 0.86, hairTone[2] * 0.85];
    // Add subtle per-walker hair variation if multiple ambient citizens share a walker preset
    if (!direct && spec.hair) {
      hairTone = [
        clamp(lerp(hairTone[0], spec.hair[1], 0.35), 0.06, 0.85),
        clamp(lerp(hairTone[1], spec.hair[2], 0.35), 0.05, 0.85),
        clamp(lerp(hairTone[2], spec.hair[3], 0.35), 0.05, 0.85)
      ];
      browTone = [hairTone[0] * 0.88, hairTone[1] * 0.86, hairTone[2] * 0.85];
    }
    return { skinTone, eyeTone, hairTone, browTone };
  }

  function emitHumanPresetHeadAndNeck(mb, preset, env, mats, collarSeatY, isOpenVNeck, isNear) {
    const pos = preset.pos, nrm = preset.nrm, tan = preset.tan, uv = preset.uv;
    const idx = preset.idx, part = preset.part, aoArr = preset.ao;
    const bIdx = preset.bIdx, bWgt = preset.bWgt;
    const vCount = preset.vCount || (pos.length / 3) | 0;
    const pm = preset.meta || {};
    const neckY = pm.neckY || 1.46;
    const maxCollarX = isOpenVNeck ? 0.066 : 0.058;

    // Strict outer-shoulder/chest trim: ANY part===0 triangle touching covered shoulder/chest outside collar ring is omitted!
    const isCoveredBodyVert = (vi) => {
      if (!part || part[vi] !== 0) return false;
      const vx = pos[vi * 3], vy = pos[vi * 3 + 1], vz = pos[vi * 3 + 2];
      if (vy < collarSeatY - 0.010) return true;
      if (vy < neckY - 0.002 && Math.abs(vx) > maxCollarX + 0.006) return true;
      if (!isOpenVNeck && vy < neckY - 0.014 && Math.hypot(vx, vz - env.neckCz) > maxCollarX + 0.010) return true;
      return false;
    };

    const useVert = new Uint8Array(vCount);
    const keepTri = new Uint8Array((idx.length / 3) | 0);
    for (let t = 0, ti = 0; t + 2 < idx.length; t += 3, ti++) {
      const i0 = idx[t], i1 = idx[t + 1], i2 = idx[t + 2];
      const p0 = part ? part[i0] : 0, p1 = part ? part[i1] : 0, p2 = part ? part[i2] : 0;
      if (p0 >= 4 || p1 >= 4 || p2 >= 4) continue;
      if (!isNear && (p0 === 2 || p1 === 2 || p2 === 2 || p0 === 3 || p1 === 3 || p2 === 3)) continue;
      if (isCoveredBodyVert(i0) || isCoveredBodyVert(i1) || isCoveredBodyVert(i2)) continue;
      keepTri[ti] = 1;
      useVert[i0] = 1; useVert[i1] = 1; useVert[i2] = 1;
    }

    const remap = new Int32Array(vCount);
    remap.fill(-1);
    for (let v = 0; v < vCount; v++) {
      if (!useVert[v]) continue;
      const pt = part ? part[v] : 0;
      const v3 = v * 3, v2 = v * 2, v4 = v * 4;
      let px = pos[v3], py = pos[v3 + 1], pz = pos[v3 + 2];
      let ao = aoArr ? aoArr[v] : 0.90;
      let b0 = bIdx ? bIdx[v2] : BONE.HEAD;
      let w0 = bWgt ? bWgt[v2] : 1.0;
      let b1 = bIdx ? bIdx[v2 + 1] : BONE.HEAD;
      let w1 = bWgt ? bWgt[v2 + 1] : 0.0;

      // Tuck sub-collar neck rim 4.5mm inside garment collar & sync TORSO/HEAD weights so 0 pose pokes
      if (pt === 0 && py < neckY - 0.002) {
        const czHere = env.czAt(py);
        const tuckT = 1.0 - smooth(collarSeatY - 0.012, neckY - 0.002, py);
        const r = Math.hypot(px, pz - czHere);
        if (r > 1e-4) {
          const capR = Math.min(r, maxCollarX + 0.006) - 0.0045 * tuckT;
          const k = Math.max(0.015, capR) / r;
          px *= k;
          pz = czHere + (pz - czHere) * k;
        }
        ao *= lerp(1.0, 0.54, tuckT);
      }
      if (pt === 0 && py < neckY + 0.045) {
        const wHead = smooth(neckY - 0.032, neckY + 0.045, py);
        b0 = BONE.HEAD; w0 = wHead;
        b1 = BONE.TORSO; w1 = 1.0 - wHead;
      }

      const mat = pt === 1 ? mats.eye
        : (pt === 2 ? mats.mouth
          : (pt === 3 ? mats.lashBrow : mats.skin));
      const tx = tan ? tan[v4] : 1.0;
      const ty = tan ? tan[v4 + 1] : 0.0;
      const tz = tan ? tan[v4 + 2] : 0.0;
      const tw = tan ? tan[v4 + 3] : 1.0;
      remap[v] = mb.rawVert(
        px, py, pz,
        nrm[v3], nrm[v3 + 1], nrm[v3 + 2],
        tx, ty, tz, tw,
        uv[v2], uv[v2 + 1],
        mat, ao, 0.0,
        b0, w0, b1, w1
      );
    }

    for (let t = 0, ti = 0; t + 2 < idx.length; t += 3, ti++) {
      if (!keepTri[ti]) continue;
      const a = remap[idx[t]], b = remap[idx[t + 1]], c = remap[idx[t + 2]];
      if (a >= 0 && b >= 0 && c >= 0) mb.triCCW(a, b, c);
    }

    if (isNear && preset.morphs) {
      const copyMorph = (kind, mObj) => {
        if (!mObj || !mObj.idx || !mObj.dPos) return;
        const mIdx = mObj.idx, mD = mObj.dPos;
        for (let k = 0; k < mIdx.length; k++) {
          const dst = remap[mIdx[k]];
          if (dst >= 0) {
            const k3 = k * 3;
            mb.addMorph(kind, dst, mD[k3], mD[k3 + 1], mD[k3 + 2]);
          }
        }
      };
      copyMorph('blink', preset.morphs.blink);
      copyMorph('jawOpen', preset.morphs.jawOpen);
      copyMorph('browRaise', preset.morphs.browRaise);
    }
  }

  // Extract exact SO(3) (det=+1) orthonormal frame of MakeHuman bind hand so it poses onto any prop-gripping wrist with 0 flips
  function getPresetHandBindInfo(preset, side) {
    const key = side < 0 ? '_handInfoL' : '_handInfoR';
    if (preset[key]) return preset[key];
    const targetPart = side < 0 ? 4 : 5;
    const pm = preset.meta || {};
    const wOrigin = (side < 0 ? pm.handL : pm.handR) || [side * 0.55, 1.15, 0.0];
    const eFinger = vnorm((side < 0 ? pm.handDirL : pm.handDirR) || [side, -0.3, 0.0]);
    const pos = preset.pos, part = preset.part;
    const vCount = preset.vCount || (pos.length / 3) | 0;

    // Build 2D basis perpendicular to eFinger to find palm-width axis (thumb-to-pinky) via principal covariance
    let refA = Math.abs(eFinger[1]) < 0.85 ? [0, 1, 0] : [0, 0, 1];
    const u1 = vnorm(vcross(eFinger, refA));
    const u2 = vnorm(vcross(eFinger, u1));
    let c11 = 0, c12 = 0, c22 = 0, nPalm = 0, maxAlong = 0.16;
    for (let v = 0; v < vCount; v++) {
      if (!part || part[v] !== targetPart) continue;
      const dx = pos[v * 3] - wOrigin[0], dy = pos[v * 3 + 1] - wOrigin[1], dz = pos[v * 3 + 2] - wOrigin[2];
      const sA = dx * eFinger[0] + dy * eFinger[1] + dz * eFinger[2];
      if (sA > maxAlong) maxAlong = sA;
      if (sA > 0.025 && sA < 0.105) {
        const x1 = dx * u1[0] + dy * u1[1] + dz * u1[2];
        const x2 = dx * u2[0] + dy * u2[1] + dz * u2[2];
        c11 += x1 * x1; c12 += x1 * x2; c22 += x2 * x2;
        nPalm++;
      }
    }
    let eThumb = [0, 0, -1];
    if (nPalm >= 4) {
      const ang = 0.5 * Math.atan2(2 * c12, c11 - c22);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      let wAxis = vnorm([u1[0] * ca + u2[0] * sa, u1[1] * ca + u2[1] * sa, u1[2] * ca + u2[2] * sa]);
      // Thumb abducts widest in proximal metacarpal band [0.02..0.068]; orient wAxis toward thumb
      let maxPos = 0, maxNeg = 0;
      for (let v = 0; v < vCount; v++) {
        if (part[v] !== targetPart) continue;
        const dx = pos[v * 3] - wOrigin[0], dy = pos[v * 3 + 1] - wOrigin[1], dz = pos[v * 3 + 2] - wOrigin[2];
        const sA = dx * eFinger[0] + dy * eFinger[1] + dz * eFinger[2];
        if (sA > 0.018 && sA < 0.072) {
          const pr = dx * wAxis[0] + dy * wAxis[1] + dz * wAxis[2];
          if (pr > maxPos) maxPos = pr;
          if (-pr > maxNeg) maxNeg = -pr;
        }
      }
      if (maxNeg > maxPos) wAxis = vsc(wAxis, -1);
      eThumb = wAxis;
    }
    // Canonical local hand frame matching buildArticulatedHand:
    // local X = side * (eFinger x eThumb) (back of hand * side), local Y = -eFinger (wrist from fingertips), local Z = -eThumb
    const eBackSide = vsc(vnorm(vcross(eFinger, eThumb)), side);
    const eNegThumb = vnorm(vcross(eBackSide, vsc(eFinger, -1)));
    // R_bindT maps MakeHuman delta -> canonical local hand coords [lx, ly, lz] (det = +1!)
    const R_bindT = [
      eBackSide[0], eBackSide[1], eBackSide[2],
      -eFinger[0],  -eFinger[1],  -eFinger[2],
      eNegThumb[0], eNegThumb[1], eNegThumb[2]
    ];
    preset[key] = { wOrigin, R_bindT, handLen: Math.max(0.14, maxAlong) };
    return preset[key];
  }

  function emitHumanPresetHand(mb, preset, side, wr, cuffDir, handRot, handCurl, armB, skinMat, isRolledSleeves, isNear) {
    const targetPart = side < 0 ? 4 : 5;
    const part = preset.part;
    if (!part) return false;
    const info = getPresetHandBindInfo(preset, side);
    const pos = preset.pos, nrm = preset.nrm, tan = preset.tan, uv = preset.uv, idx = preset.idx, aoArr = preset.ao;
    const vCount = preset.vCount || (pos.length / 3) | 0;
    const rotM = handRot || m3I();
    // MakeHuman wrist stub (sAlong = -0.031..0) naturally tucks 3cm inside long-sleeve rolled cuff at wr!
    const rootPos = wr;
    const knuckleY = -0.074; // canonical local Y where fingers leave palm (-Y is toward fingertips)
    const remap = new Int32Array(vCount);
    remap.fill(-1);
    let count = 0;

    for (let v = 0; v < vCount; v++) {
      if (part[v] !== targetPart) continue;
      const v3 = v * 3, v2 = v * 2, v4 = v * 4;
      const d0 = [pos[v3] - info.wOrigin[0], pos[v3 + 1] - info.wOrigin[1], pos[v3 + 2] - info.wOrigin[2]];
      let lp = m3V(info.R_bindT, d0);
      let ln = m3V(info.R_bindT, [nrm[v3], nrm[v3 + 1], nrm[v3 + 2]]);
      let lt = m3V(info.R_bindT, tan ? [tan[v4], tan[v4 + 1], tan[v4 + 2]] : [1, 0, 0]);

      // True conformal cylindrical finger curl around MCP/PIP arc toward palm (-side * X): det(J) = rad/rCurv > 0.85 everywhere!
      if (handCurl > 0.02 && lp[1] < knuckleY && lp[2] > -0.036) {
        const sF = knuckleY - lp[1];
        const rCurv = 0.088 / Math.max(0.15, handCurl);
        const theta = Math.min(1.22, sF / rCurv);
        const rad = Math.max(0.015, rCurv + side * lp[0]);
        const ct = Math.cos(theta), st = Math.sin(theta);
        lp = [
          side * (-rCurv + rad * ct),
          knuckleY - rad * st,
          lp[2]
        ];
        const phi = -side * theta;
        const cp = Math.cos(phi), sp = Math.sin(phi);
        ln = [ln[0] * cp - ln[1] * sp, ln[0] * sp + ln[1] * cp, ln[2]];
        lt = [lt[0] * cp - lt[1] * sp, lt[0] * sp + lt[1] * cp, lt[2]];
      }

      const wp = vadd(rootPos, m3V(rotM, lp));
      const wn = m3V(rotM, ln);
      const wt = m3V(rotM, lt);
      const tw = tan ? tan[v4 + 3] : 1.0;
      const ao = (aoArr ? aoArr[v] : 0.88) * (!isRolledSleeves && lp[1] > -0.018 ? 0.68 : 1.0);
      remap[v] = mb.rawVert(
        wp[0], wp[1], wp[2],
        wn[0], wn[1], wn[2],
        wt[0], wt[1], wt[2], tw,
        uv[v2], uv[v2 + 1],
        skinMat, ao, 0.0,
        armB, 1.0, armB, 0.0
      );
      count++;
    }
    if (count === 0) return false;
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const a = remap[idx[t]], b = remap[idx[t + 1]], c = remap[idx[t + 2]];
      if (a >= 0 && b >= 0 && c >= 0) mb.triCCW(a, b, c);
    }
    return true;
  }

  // Turned-under 3D garment hem return lip (eliminates paper-thin coat, skirt, capelet & smock edges!)
  function addTurnedHemLip(mb, hemPtFn, o) {
    const nu = o.nu || 24;
    const thick = o.thick || 0.0085;
    const halfT = thick * 0.5;
    const beadDrop = o.beadDrop || 0.0038;
    const tuckUp = o.tuckUp || 0.0080;
    const cx = o.cx || 0.0, cz = o.cz || 0.0;
    const evalRDir = (p) => {
      const rx = p[0] - cx, rz = p[2] - cz;
      const rl = Math.hypot(rx, rz) || 1.0;
      return [rx / rl, 0, rz / rl];
    };
    const pMid = hemPtFn(0.5);
    const rMid = evalRDir(pMid);
    const angRef = 0.42 * PI;
    const outRef = [rMid[0] * Math.cos(angRef), -Math.sin(angRef), rMid[2] * Math.cos(angRef)];
    surface(mb, (u, t) => {
      const p0 = hemPtFn(u);
      const rDir = evalRDir(p0);
      const ang = t * PI;
      const inward = halfT * (1.0 - Math.cos(ang));
      const dy = -beadDrop * Math.sin(ang) + tuckUp * Math.pow(t, 2.1);
      return [
        p0[0] - rDir[0] * inward,
        p0[1] + dy,
        p0[2] - rDir[2] * inward
      ];
    }, {
      nu,
      nv: 2,
      mat: o.mat,
      ao: (u, t) => lerp(o.outerAo !== undefined ? o.outerAo : 0.68, 0.24, smooth(0.15, 1.0, t)),
      uvScale: o.uvScale || [4.5, 0.18],
      outAt: [0.5, 0.42, outRef],
      weights: (u, t, p) => o.weights(u, p)
    });
  }

  // ==========================================================================
  // 3. NPC ROSTER & COSTUME / PATROL BLUEPRINTS (10 Cast + 10 Ambient = 20 NPCs)
  // ==========================================================================
  const CAST_SPECS = [
    {
      id: 'gate_captain',
      name: '洛伦佐',
      role: '北城门守夜卫队长',
      locationLabel: '北境城门值守哨卡',
      indoor: false,
      buildingId: null,
      x: -4.2, y: 0.28, z: -321.5, yaw: 1.15, floorOffset: 0.0,
      style: 'watch_captain',
      prop: 'halberd_lantern',
      headgear: 'shako_plume',
      skin: [0.53, 0.43, 0.37],
      primary: [7, 0.14, 0.18, 0.28],
      secondary: [23, 0.11, 0.12, 0.15],
      accent: [10, 0.62, 0.14, 0.17],
      gold: [11, 1.06, 0.90, 0.60],
      hair: [7, 0.28, 0.23, 0.20],
      heightScale: 1.03
    },
    {
      id: 'sacristan',
      name: '巴尔达萨雷',
      role: '老圣器监护人',
      locationLabel: '圣诺克大教堂',
      indoor: true,
      buildingId: 'cathedral',
      x: 2.2, z: -42.5, yaw: 0.0, floorOffset: 0.02,
      style: 'cassock',
      prop: 'thurible',
      headgear: 'tonsure_beard',
      skin: [0.52, 0.43, 0.37],
      primary: [7, 0.22, 0.22, 0.26],
      secondary: [15, 0.90, 0.87, 0.80],
      accent: [10, 0.58, 0.16, 0.20],
      gold: [11, 1.05, 0.90, 0.60],
      hair: [7, 0.64, 0.62, 0.60],
      heightScale: 0.98,
      elder: true
    },
    {
      id: 'watchmaker',
      name: '马可',
      role: '老钟表匠',
      locationLabel: '广场钟表工坊',
      indoor: true,
      buildingId: 'palazzo_5',
      x: 35.2, z: -7.8, yaw: PI * 0.5, floorOffset: 0.02,
      style: 'apron',
      prop: 'pocket_watch',
      headgear: 'loupe_beard',
      skin: [0.54, 0.44, 0.38],
      primary: [7, 0.34, 0.30, 0.27],
      secondary: [13, 0.48, 0.32, 0.21],
      accent: [15, 0.88, 0.84, 0.76],
      gold: [11, 1.08, 0.92, 0.64],
      hair: [7, 0.54, 0.52, 0.50],
      heightScale: 0.99,
      elder: true
    },
    {
      id: 'archivist',
      name: '克拉拉',
      role: '古籍管理员',
      locationLabel: '旧城藏书阁',
      indoor: true,
      buildingId: 'palazzo_3',
      x: 34.2, z: 26.2, yaw: PI * 0.5, floorOffset: 0.02,
      style: 'shawl_dress',
      prop: 'candle_manuscript',
      headgear: 'bun_glasses',
      skin: [0.57, 0.47, 0.41],
      primary: [7, 0.25, 0.26, 0.32],
      secondary: [10, 0.56, 0.16, 0.20],
      accent: [15, 0.94, 0.88, 0.72],
      gold: [11, 1.02, 0.88, 0.62],
      hair: [7, 0.34, 0.24, 0.20],
      heightScale: 0.96,
      female: true
    },
    {
      id: 'bookseller',
      name: '洛伦佐',
      role: '旧书商',
      locationLabel: '旧城烛火书屋',
      indoor: true,
      buildingId: 'palazzo_2',
      x: -35.2, z: -7.2, yaw: -PI * 0.5, floorOffset: 0.02,
      style: 'waistcoat',
      prop: 'nocturne_folio',
      headgear: 'cap_glasses_mustache',
      skin: [0.55, 0.45, 0.39],
      primary: [7, 0.40, 0.33, 0.26],
      secondary: [7, 0.22, 0.18, 0.20],
      accent: [15, 0.90, 0.84, 0.70],
      gold: [10, 0.54, 0.16, 0.18],
      hair: [7, 0.38, 0.34, 0.32],
      heightScale: 0.98
    },
    {
      id: 'florist',
      name: '维奥莱塔',
      role: '哀悼花匠',
      locationLabel: '白玫瑰花坊门前',
      indoor: false,
      buildingId: null,
      x: 27.4, z: 14.8, yaw: -PI * 0.5, floorOffset: 0.0,
      style: 'mourning_dress',
      prop: 'rose_basket',
      headgear: 'veil_bun',
      skin: [0.56, 0.46, 0.40],
      primary: [7, 0.18, 0.18, 0.22],
      secondary: [15, 0.92, 0.90, 0.86],
      accent: [6, 0.24, 0.36, 0.24],
      gold: [13, 0.52, 0.38, 0.24],
      hair: [7, 0.20, 0.17, 0.16],
      heightScale: 0.95,
      female: true
    },
    {
      id: 'pianist',
      name: '朱利安',
      role: '盲眼沙龙琴师',
      locationLabel: '音乐沙龙',
      indoor: true,
      buildingId: 'palazzo_1',
      x: -34.6, z: 12.6, yaw: PI * 0.5, floorOffset: 0.02,
      style: 'tailcoat',
      prop: 'piano_pose',
      headgear: 'dark_glasses',
      skin: [0.55, 0.45, 0.39],
      primary: [7, 0.20, 0.20, 0.26],
      secondary: [10, 0.54, 0.14, 0.18],
      accent: [15, 0.93, 0.91, 0.87],
      gold: [11, 1.04, 0.88, 0.62],
      hair: [7, 0.24, 0.21, 0.20],
      heightScale: 1.00
    },
    {
      id: 'gondolier',
      name: '恩佐',
      role: '黑河船夫',
      locationLabel: '黑河西岸码头',
      indoor: false,
      buildingId: null,
      x: -56.8, z: 7.2, yaw: -PI * 0.4, floorOffset: 0.0,
      style: 'sailor_tunic',
      prop: 'oar_lantern',
      headgear: 'boater_hat',
      skin: [0.52, 0.42, 0.35],
      primary: [7, 0.20, 0.25, 0.38],
      secondary: [15, 0.88, 0.86, 0.82],
      accent: [10, 0.64, 0.16, 0.18],
      gold: [6, 0.52, 0.36, 0.22],
      hair: [7, 0.22, 0.18, 0.16],
      heightScale: 1.01
    },
    {
      id: 'keeper',
      name: '西尔维娅',
      role: '守墓人与墓碑石匠',
      locationLabel: '极乐山顶墓园入口',
      indoor: false,
      buildingId: null,
      x: 196.0, z: -188.2, yaw: -2.25, floorOffset: 0.0,
      style: 'hooded_cloak',
      prop: 'storm_lantern_wreath',
      headgear: 'hood_veil',
      skin: [0.53, 0.44, 0.38],
      primary: [7, 0.21, 0.22, 0.26],
      secondary: [7, 0.52, 0.48, 0.44],
      accent: [4, 0.32, 0.34, 0.38],
      gold: [11, 1.04, 0.90, 0.64],
      hair: [7, 0.46, 0.44, 0.44],
      heightScale: 0.97,
      female: true,
      elder: true
    },
    {
      id: 'mask_artisan',
      name: '索菲娅',
      role: '诺克维亚假面雕刻师',
      locationLabel: '水巷假面工坊',
      indoor: true,
      buildingId: 'mask_atelier',
      x: 18.0, z: -24.0, yaw: PI, floorOffset: 0.02,
      style: 'artisan_smock',
      prop: 'bauta_chisel',
      headgear: 'brow_mask_bun',
      skin: [0.57, 0.47, 0.41],
      primary: [7, 0.17, 0.27, 0.32],
      secondary: [15, 0.90, 0.86, 0.77],
      accent: [10, 0.58, 0.15, 0.20],
      gold: [11, 1.06, 0.90, 0.60],
      hair: [7, 0.31, 0.20, 0.16],
      heightScale: 0.96,
      female: true
    }
  ];

  // 6 Ambient Walking Citizens with closed dry-ground patrol loops & 3D umbrellas
  const AMBIENT_SPECS = [
    {
      id: 'amb_cafe',
      name: '广场夜客',
      role: '诺克维亚市民',
      locationLabel: '广场咖啡露台',
      indoor: false,
      buildingId: null,
      x: -27.2, z: 32.0, yaw: 1.85,
      style: 'rain_cape',
      prop: 'umbrella',
      umbrellaColor: [7, 0.36, 0.13, 0.16], // Deep burgundy dome
      headgear: 'fedora',
      skin: [0.54, 0.44, 0.38],
      primary: [7, 0.26, 0.28, 0.34],
      secondary: [10, 0.54, 0.18, 0.20],
      hair: [7, 0.24, 0.20, 0.18],
      heightScale: 0.98,
      walkSpeed: 1.15,
      waypoints: [[-27.2, 32.0], [-24.5, 22.0], [-24.5, 6.0], [-27.2, 16.0]]
    },
    {
      id: 'amb_quay',
      name: '河岸旅人',
      role: '诺克维亚市民',
      locationLabel: '北运河石岸',
      indoor: false,
      buildingId: null,
      x: -52.4, z: -34.0, yaw: -1.45,
      style: 'rain_cape_skirt',
      prop: 'umbrella',
      umbrellaColor: [7, 0.16, 0.16, 0.20], // Obsidian black dome
      headgear: 'beret',
      skin: [0.56, 0.46, 0.40],
      primary: [7, 0.24, 0.30, 0.32],
      secondary: [7, 0.50, 0.47, 0.43],
      hair: [7, 0.26, 0.20, 0.18],
      heightScale: 0.96,
      female: true,
      walkSpeed: 1.08,
      waypoints: [[-52.0, -34.0], [-53.2, -22.0], [-54.2, -14.0], [-51.5, -26.0]]
    },
    {
      id: 'amb_tram',
      name: '夜班候车客',
      role: '诺克维亚市民',
      locationLabel: '电车站旁长廊',
      indoor: false,
      buildingId: null,
      x: -143.5, z: 153.2, yaw: 0.9,
      style: 'rain_cape',
      prop: 'umbrella',
      umbrellaColor: [7, 0.16, 0.16, 0.20],
      headgear: 'fedora',
      skin: [0.53, 0.43, 0.37],
      primary: [7, 0.34, 0.32, 0.30],
      secondary: [13, 0.44, 0.32, 0.24],
      hair: [7, 0.28, 0.24, 0.22],
      heightScale: 1.00,
      walkSpeed: 1.12,
      waypoints: [[-143.5, 153.2], [-140.2, 157.0], [-139.6, 149.2], [-143.2, 145.8]]
    },
    {
      id: 'amb_harbor',
      name: '码头水手',
      role: '诺克维亚市民',
      locationLabel: '海港栈桥',
      indoor: false,
      buildingId: null,
      x: -124.0, z: 155.0, yaw: -2.1,
      style: 'rain_cape',
      prop: 'umbrella',
      umbrellaColor: [7, 0.34, 0.12, 0.16],
      headgear: 'cap',
      skin: [0.51, 0.41, 0.34],
      primary: [7, 0.22, 0.26, 0.34],
      secondary: [7, 0.46, 0.44, 0.41],
      hair: [7, 0.22, 0.19, 0.18],
      heightScale: 0.99,
      walkSpeed: 1.18,
      waypoints: [[-124.0, 155.0], [-118.0, 158.0], [-128.0, 159.5], [-133.5, 153.5]]
    },
    {
      id: 'amb_cons',
      name: '温室访客',
      role: '诺克维亚市民',
      locationLabel: '纯黑玻璃花房前',
      indoor: false,
      buildingId: null,
      x: -34.0, z: -142.0, yaw: 0.15,
      style: 'rain_cape_skirt',
      prop: 'umbrella',
      umbrellaColor: [7, 0.38, 0.13, 0.18],
      headgear: 'hood_cape',
      skin: [0.56, 0.46, 0.40],
      primary: [7, 0.24, 0.23, 0.28],
      secondary: [10, 0.48, 0.20, 0.24],
      hair: [7, 0.22, 0.18, 0.17],
      heightScale: 0.96,
      female: true,
      walkSpeed: 1.05,
      waypoints: [[-34.0, -142.0], [-27.5, -139.5], [-34.0, -136.0], [-40.5, -139.5]]
    },
    {
      id: 'amb_rotunda',
      name: '听曲乐迷',
      role: '诺克维亚市民',
      locationLabel: '肖邦琴亭阶前',
      indoor: false,
      buildingId: null,
      x: 76.0, z: -50.0, yaw: 3.05,
      style: 'rain_cape',
      prop: 'umbrella',
      umbrellaColor: [7, 0.16, 0.16, 0.20],
      headgear: 'beret',
      skin: [0.55, 0.45, 0.39],
      primary: [7, 0.24, 0.24, 0.31],
      secondary: [7, 0.52, 0.48, 0.44],
      hair: [7, 0.30, 0.24, 0.20],
      heightScale: 0.98,
      walkSpeed: 1.10,
      waypoints: [[76.0, -49.5], [84.5, -47.5], [76.0, -45.5], [67.5, -47.5]]
    },
    {
      id: 'amb_city_gate',
      name: '北街巡夜客',
      role: '诺克维亚市民',
      locationLabel: '北境城门长街',
      indoor: false,
      buildingId: null,
      x: 4.5, z: -272.0, yaw: 0.05,
      style: 'rain_cape',
      prop: 'umbrella',
      umbrellaColor: [7, 0.18, 0.20, 0.26],
      headgear: 'fedora',
      skin: [0.54, 0.44, 0.38],
      primary: [7, 0.22, 0.24, 0.30],
      secondary: [10, 0.50, 0.16, 0.18],
      hair: [7, 0.24, 0.20, 0.18],
      heightScale: 0.99,
      walkSpeed: 1.14,
      waypoints: [[4.5, -272.0], [4.5, -238.0], [-4.5, -238.0], [-4.5, -272.0]]
    },
    {
      id: 'amb_rio_palazzo',
      name: '水巷夜归人',
      role: '诺克维亚市民',
      locationLabel: '低语石桥水巷畔',
      indoor: false,
      buildingId: null,
      x: 48.0, z: -36.0, yaw: -1.55,
      style: 'rain_cape_skirt',
      prop: 'umbrella',
      umbrellaColor: [7, 0.36, 0.14, 0.17],
      headgear: 'hood_cape',
      skin: [0.56, 0.46, 0.40],
      primary: [7, 0.26, 0.24, 0.30],
      secondary: [7, 0.52, 0.48, 0.44],
      hair: [7, 0.28, 0.22, 0.18],
      heightScale: 0.96,
      female: true,
      walkSpeed: 1.08,
      waypoints: [[48.0, -36.0], [52.0, 12.0], [48.0, 42.0], [46.0, -6.0]]
    },
    {
      id: 'amb_arsenale',
      name: '船坞老匠人',
      role: '诺克维亚市民',
      locationLabel: '东城军械船坞堤岸',
      indoor: false,
      buildingId: null,
      x: 176.0, z: 22.0, yaw: 1.60,
      style: 'rain_cape',
      prop: 'umbrella',
      umbrellaColor: [7, 0.15, 0.18, 0.22],
      headgear: 'cap',
      skin: [0.52, 0.42, 0.35],
      primary: [7, 0.25, 0.27, 0.31],
      secondary: [13, 0.46, 0.33, 0.22],
      hair: [7, 0.44, 0.42, 0.40],
      heightScale: 1.00,
      elder: true,
      walkSpeed: 1.12,
      waypoints: [[176.0, 22.0], [198.0, 22.0], [198.0, 44.0], [176.0, 44.0]]
    },
    {
      id: 'amb_santa_chiara',
      name: '西岸夜行客',
      role: '诺克维亚市民',
      locationLabel: '苍月西城外河岸',
      indoor: false,
      buildingId: null,
      x: -286.0, z: -42.0, yaw: 0.20,
      style: 'rain_cape_skirt',
      prop: 'umbrella',
      umbrellaColor: [7, 0.32, 0.13, 0.18],
      headgear: 'beret',
      skin: [0.55, 0.45, 0.39],
      primary: [7, 0.22, 0.28, 0.30],
      secondary: [10, 0.52, 0.18, 0.21],
      hair: [7, 0.23, 0.19, 0.17],
      heightScale: 0.97,
      female: true,
      walkSpeed: 1.10,
      waypoints: [[-286.0, -42.0], [-286.0, -8.0], [-306.0, -8.0], [-306.0, -42.0]]
    }
  ];

  // ==========================================================================
  // 4. BIND PIVOTS & SCULPTED ANATOMY / GARMENT / HAND / PROP BUILDERS
  // ==========================================================================
  // Model space: +X right, +Y up, -Z forward, feet at y = 0.0
  const BIND_PIVOTS = [
    [0.0, 0.94, 0.0],     // 0: PELVIS
    [0.0, 1.06, 0.0],     // 1: TORSO
    [0.0, 1.46, 0.0],     // 2: HEAD (seated cleanly on shortened tapered trapezius neck)
    [-0.174, 1.355, 0.0], // 3: ARM_L (natural 22-deg sloped clavicle/acromion pivot)
    [0.174, 1.355, 0.0],  // 4: ARM_R (natural 22-deg sloped clavicle/acromion pivot)
    [0.215, 0.94, -0.13], // 5: PROP
    [0.0, 1.36, 0.06],    // 6: CLOAK
    [-0.088, 0.90, 0.0],  // 7: LEG_L
    [0.088, 0.90, 0.0],   // 8: LEG_R
    [0.215, 0.94, -0.13]  // 9: UMBRELLA
  ];

  function buildArticulatedHand(mb, hp, side, curl, wHand, mat, isNear, opts) {
    opts = opts || {};
    const sc = opts.scale || 1.0;
    const pianoPose = !!opts.pianoPose;
    const rotMat = opts.rot || null;
    const toWorld = (lp) => {
      const p = rotMat ? m3V(rotMat, lp) : lp;
      return [hp[0] + p[0], hp[1] + p[1], hp[2] + p[2]];
    };
    const wFn = () => [[wHand, 1]];

    if (!isNear) {
      // Mid-LOD sleek mitten hand (>20m away, UV inside neutral hand skin patch [0.12..0.24, 0.14..0.26])
      const cM = toWorld([0, -0.042 * sc, -0.010 * sc]);
      surface(mb, (u, v) => {
        const th = u * TAU, ph = -PI * 0.5 + PI * v;
        const cp = Math.cos(ph), sp = Math.sin(ph);
        let p = [
          0.020 * sc * spow(cp, 0.85) * spow(Math.cos(th), 0.9),
          0.042 * sc * spow(sp, 0.85),
          0.026 * sc * spow(cp, 0.85) * spow(Math.sin(th), 0.9)
        ];
        if (rotMat) p = m3V(rotMat, p);
        return vadd(cM, p);
      }, {
        nu: 6, nv: 3, mat, ao: 0.88,
        uv: (u, v) => [0.12 + 0.12 * u, 0.14 + 0.12 * v],
        weights: wFn
      });
      return;
    }

    // Near-LOD 5-finger articulated hand with crisp interdigital air separation & tendon relief
    // Hand local space: -Y toward fingertips, -Z forward (index/thumb side), +X*side back-of-hand
    const knuckleMat = opts.knuckleMat || mat;
    const WZ = [[-0.16, 0.023], [0.0, 0.026], [0.22, 0.034], [0.46, 0.036], [0.58, 0.032], [0.64, 0.018]];
    const TX = [[-0.16, 0.0155], [0.0, 0.0145], [0.22, 0.0130], [0.46, 0.0112], [0.58, 0.0092], [0.64, 0.0052]];
    surface(mb, (u, v) => {
      const t = lerp(-0.16, 0.64, v);
      const d = t * 0.132 * sc;
      let wz = linTab(WZ, t, 1) * sc;
      let tx = linTab(TX, t, 1) * sc;
      const tipR = t > 0.55 ? Math.sqrt(Math.max(0.03, 1 - Math.pow((t - 0.55) / 0.09, 2))) : 1.0;
      wz *= tipR;
      tx *= Math.pow(tipR, 0.7);
      // Dorsal metacarpal tendon channels & interdigital web hollows at distal palm
      const th = u * TAU;
      const dorsal = Math.cos(th) * side > 0.20 ? 0.0011 * sc * Math.cos(Math.sin(th) * PI * 3.5) * smooth(0.08, 0.52, t) : 0.0;
      const ct = Math.max(0, (t - 0.24) / 0.40);
      const cx = -side * curl * 0.009 * sc * ct * ct;
      return toWorld([cx + (tx + dorsal) * Math.cos(th), -d, -0.002 * sc + wz * Math.sin(th)]);
    }, {
      nu: 10, nv: 4,
      mat: (u, v) => (v > 0.60 && Math.cos(u * TAU) * side > 0.15 ? knuckleMat : mat),
      uvScale: [1.8, 1.4],
      ao: (u, v) => {
        const th = u * TAU;
        const palmSide = Math.cos(th) * side < -0.25 ? 0.14 : 0.0;
        const webShadow = v > 0.72 ? 0.18 * (0.5 + 0.5 * Math.cos(Math.sin(th) * PI * 4.0)) : 0.0;
        return clamp(0.74 + 0.22 * smooth(0, 0.35, v) - palmSide - webShadow, 0.42, 0.98);
      },
      weights: wFn
    });

    // 4 slender separated multi-knuckle fingers (4-6mm clear air gap + staggered natural curl cascade!)
    const fingers = pianoPose ? [
      { z0: -0.0275, len: 0.068, r: 0.0058, splay: -0.15, cScale: 0.84 },
      { z0: -0.0092, len: 0.074, r: 0.0061, splay: -0.04, cScale: 0.80 },
      { z0:  0.0092, len: 0.068, r: 0.0057, splay:  0.06, cScale: 0.94 },
      { z0:  0.0260, len: 0.054, r: 0.0050, splay:  0.17, cScale: 1.08 }
    ] : [
      { z0: -0.0270, len: 0.066, r: 0.0058, splay: -0.14, cScale: 0.76 },
      { z0: -0.0090, len: 0.072, r: 0.0061, splay: -0.04, cScale: 0.90 },
      { z0:  0.0090, len: 0.066, r: 0.0057, splay:  0.06, cScale: 1.02 },
      { z0:  0.0255, len: 0.052, r: 0.0050, splay:  0.16, cScale: 1.14 }
    ];

    for (let fi = 0; fi < fingers.length; fi++) {
      const f = fingers[fi];
      const fBase = [-side * curl * 0.006 * sc, -0.080 * sc, f.z0 * sc];
      const cTot = curl * f.cScale;
      surface(mb, (u, v) => {
        const t = v;
        const s = t * f.len * sc;
        const bend = cTot * (1.42 * t * t + 0.30 * Math.max(0, t - 0.45));
        const dx = -side * Math.sin(bend) * s * 0.70;
        const dy = -Math.cos(bend * 0.78) * s;
        const dz = f.splay * s * 0.68;
        // Distinct PIP/DIP knuckle bulges + tapered fingertip
        const knk = 1.0 + 0.09 * Math.exp(-Math.pow((t - 0.35) / 0.11, 2)) + 0.07 * Math.exp(-Math.pow((t - 0.68) / 0.10, 2));
        const rr = f.r * sc * knk * (1 - 0.25 * t)
          * (t > 0.82 ? Math.sqrt(Math.max(0.04, 1 - Math.pow((t - 0.82) / 0.18, 2))) : 1)
          * (t < 0.08 ? 0.82 + 0.18 * (t / 0.08) : 1);
        const axDir = vnorm([-side * Math.sin(bend) * 0.95, -Math.cos(bend * 0.85), f.splay * 0.52]);
        let ex = vcross(axDir, [0, 0, 1]);
        if (vlen(ex) < 1e-4) ex = vcross(axDir, [1, 0, 0]);
        ex = vnorm(ex);
        const ez = vcross(ex, axDir);
        const th = u * TAU;
        return toWorld([
          fBase[0] + dx + (ex[0] * Math.cos(th) + ez[0] * Math.sin(th)) * rr,
          fBase[1] + dy + (ex[1] * Math.cos(th) + ez[1] * Math.sin(th)) * rr,
          fBase[2] + dz + (ex[2] * Math.cos(th) + ez[2] * Math.sin(th)) * rr
        ]);
      }, {
        nu: 5, nv: 4,
        mat: (u, v) => ((v > 0.26 && v < 0.46) || v > 0.78 ? knuckleMat : mat),
        uvScale: [1.4, 1.2],
        ao: (u, v) => {
          const lateralCrease = Math.abs(Math.sin(u * TAU)) * (1.0 - smooth(0.0, 0.32, v)) * 0.26;
          const palmarShadow = Math.cos(u * TAU) * side < 0 ? 0.12 : 0.0;
          return clamp(0.76 + 0.20 * (1 - v * 0.35) - lateralCrease - palmarShadow, 0.40, 0.98);
        },
        weights: wFn
      });
    }

    // Clearly separated opposable articulated thumb (abducted cleanly forward-outward from index finger!)
    const tb0 = [-side * 0.008 * sc, -0.026 * sc, -0.031 * sc];
    const tdir = vnorm([-side * (0.22 + 0.22 * curl), -0.74, -0.60]);
    surface(mb, (u, v) => {
      const t = v;
      const s = t * 0.054 * sc;
      const flex = curl * 0.48 * t * t;
      const rr = (0.0082 - 0.0022 * t) * sc
        * (t > 0.82 ? Math.sqrt(Math.max(0.04, 1 - Math.pow((t - 0.82) / 0.18, 2))) : 1)
        * (t < 0.10 ? 0.82 + 0.18 * (t / 0.10) : 1);
      let ex = vcross(tdir, [0, 0, 1]);
      if (vlen(ex) < 1e-4) ex = vcross(tdir, [1, 0, 0]);
      ex = vnorm(ex);
      const ez = vcross(ex, tdir);
      const th = u * TAU;
      return toWorld([
        tb0[0] + tdir[0] * s - side * flex * 0.010 * sc + (ex[0] * Math.cos(th) + ez[0] * Math.sin(th)) * rr,
        tb0[1] + tdir[1] * s + (ex[1] * Math.cos(th) + ez[1] * Math.sin(th)) * rr,
        tb0[2] + tdir[2] * s + flex * 0.008 * sc + (ex[2] * Math.cos(th) + ez[2] * Math.sin(th)) * rr
      ]);
    }, {
      nu: 5, nv: 3, mat: (u, v) => (v > 0.72 ? knuckleMat : mat), ao: 0.78, uvScale: [1.4, 1.0], weights: wFn
    });
  }

  // Sculpted multi-petal white rose (shared by Florist basket & Keeper wreath)
  function buildWhiteRoseCluster(mb, cx, cy, cz, scale, boneIdx, roseMat, leafMat, isNear) {
    const sc = scale || 1.0;
    const wFn = () => [[boneIdx, 1]];
    // Leaf bed
    for (let li = 0; li < 3; li++) {
      const a = (li * TAU) / 3 + 0.3;
      const lx = cx + Math.cos(a) * 0.022 * sc;
      const lz = cz + Math.sin(a) * 0.022 * sc;
      superEllipsoid(mb, [lx, cy - 0.008 * sc, lz], 0.018 * sc, 0.004 * sc, 0.010 * sc, 0.8, 0.9, {
        nu: 5, nv: 2, mat: leafMat, ao: 0.76, rot: rotY(a), weights: wFn
      });
    }
    if (!isNear) {
      superEllipsoid(mb, [cx, cy + 0.010 * sc, cz], 0.022 * sc, 0.018 * sc, 0.022 * sc, 0.9, 1.0, {
        nu: 6, nv: 3, mat: roseMat, ao: 0.94, em: 0.18, weights: wFn
      });
      return;
    }
    // Outer whorl of 5 cupped rose petals + inner bud
    for (let k = 0; k < 5; k++) {
      const ang = (k * TAU) / 5 + 0.2;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      surface(mb, (u, v) => {
        const rad = lerp(0.005, 0.024, v) * sc;
        const w = 0.011 * sc * (0.25 + 0.75 * Math.sin(PI * Math.pow(v, 0.7)));
        const th = 0.0018 * sc * (0.3 + 0.7 * Math.sin(PI * v));
        const thU = u * TAU, cU = Math.cos(thU), sU = Math.sin(thU);
        const across = cU * w;
        const ly = (0.004 + 0.016 * v + 0.004 * cU * cU * v) * sc + sU * th;
        return [
          cx + rad * ca - across * sa,
          cy + ly,
          cz + rad * sa + across * ca
        ];
      }, {
        nu: 4, nv: 2, mat: roseMat, em: 0.16, uvScale: [0.1, 0.1],
        ao: (u, v) => 0.74 + 0.24 * v, weights: wFn
      });
    }
    superEllipsoid(mb, [cx, cy + 0.012 * sc, cz], 0.0085 * sc, 0.010 * sc, 0.0085 * sc, 0.95, 1.0, {
      nu: 6, nv: 3, mat: roseMat, ao: 0.90, em: 0.20, weights: wFn
    });
  }

  // Sculpted 3D ribbed domed / furled umbrella for Ambient Walkers
  function buildUmbrellaMesh(spec, isOpen, isNear) {
    const mb = new NPCMeshBuilder(false);
    const s = spec.heightScale || 1.0;
    const S = (v) => v * s;
    const domeMat = mb.mat(spec.umbrellaColor[0], spec.umbrellaColor[1], spec.umbrellaColor[2], spec.umbrellaColor[3]);
    const domeWetCrownMat = mb.mat(
      spec.umbrellaColor[0],
      Math.min(0.95, spec.umbrellaColor[1] * 1.24 + 0.024),
      Math.min(0.95, spec.umbrellaColor[2] * 1.25 + 0.028),
      Math.min(0.98, spec.umbrellaColor[3] * 1.28 + 0.038)
    );
    const domeDeepMat = mb.mat(
      spec.umbrellaColor[0],
      spec.umbrellaColor[1] * 0.72,
      spec.umbrellaColor[2] * 0.73,
      spec.umbrellaColor[3] * 0.76
    );
    const lerpUmbMat = (mA, mB, t) => {
      const k = clamp(t, 0, 1);
      return [mA[0], lerp(mA[1], mB[1], k), lerp(mA[2], mB[2], k), lerp(mA[3], mB[3], k)];
    };
    const woodMat = mb.mat(6, 0.38, 0.24, 0.14);
    const ribMat = mb.mat(4, 0.26, 0.28, 0.32);
    const brassMat = mb.mat(11, 1.04, 0.90, 0.62);
    const wFn = () => [[BONE.UMBRELLA, 1]];

    // Local grip center at BIND_PIVOTS[BONE.UMBRELLA] = [0.215, 0.94, -0.13]
    const gx = 0.215, gy = S(0.94), gz = -0.13;

    if (isOpen) {
      // Overhead carriage: angled subtly over head (shaft rises from right hand up to [0.04, S(2.14), -0.03])
      const bot = [gx, gy - 0.04, gz - 0.02];
      const top = [0.03, S(2.16), -0.02];
      const axis = vnorm(vsub(top, bot));
      let ex = vcross(axis, [0, 0, 1]);
      if (vlen(ex) < 1e-4) ex = vcross(axis, [1, 0, 0]);
      ex = vnorm(ex);
      const ez = vcross(axis, ex);

      // Handle crook & shaft + finial tip
      tubeSeg(mb, bot, vadd(top, vsc(axis, 0.07)), 0.008, 0.006, isNear ? 8 : 5, 2, woodMat, 0.88, 0, wFn, true);
      tubeSeg(mb, vadd(bot, vsc(axis, -0.01)), vadd(bot, vsc(ex, 0.032)), 0.010, 0.009, 6, 2, woodMat, 0.85, 0, wFn, true);
      superEllipsoid(mb, vadd(top, vsc(axis, 0.075)), 0.010, 0.016, 0.010, 0.9, 1.0, {
        nu: 6, nv: 3, mat: brassMat, ao: 0.92, weights: wFn
      });

      // Sculpted scalloped ribbed canopy dome (16 segs near / 10 segs mid)
      const nSeg = isNear ? 16 : 10;
      const nRibs = 8;
      const domeR = 0.47;
      const domeH = 0.21;
      // Outer canopy surface (rain-slicked upper crown & tensioned rib ridges catching nocturnal streetlamp sheen)
      surface(mb, (u, v) => {
        const th = u * TAU;
        const r = v * domeR;
        const scallop = 0.014 * Math.pow(v, 1.8) * Math.abs(Math.sin(th * (nRibs * 0.5)));
        const yOff = -domeH * Math.pow(v, 1.55) - scallop;
        const p = vadd(top, vsc(axis, yOff));
        return vadd(p, vadd(vsc(ex, r * Math.cos(th)), vsc(ez, r * Math.sin(th))));
      }, {
        nu: nSeg, nv: isNear ? 5 : 3,
        mat: (u, v) => {
          const ribCrest = Math.pow(Math.abs(Math.cos(u * TAU * (nRibs * 0.5))), 2.2);
          const crownWet = clamp((1.0 - v * 0.65) * 0.62 + ribCrest * 0.42, 0, 1);
          return crownWet >= 0.45
            ? lerpUmbMat(domeMat, domeWetCrownMat, (crownWet - 0.45) / 0.55)
            : lerpUmbMat(domeDeepMat, domeMat, crownWet / 0.45);
        },
        uvScale: [4.0, 1.8],
        ao: (u, v) => {
          const ribCrest = Math.pow(Math.abs(Math.cos(u * TAU * (nRibs * 0.5))), 2.0);
          return clamp(0.68 + 0.24 * (1 - v * 0.42) + 0.08 * ribCrest, 0.48, 0.99);
        },
        outAt: [0.0, 0.5, axis],
        weights: wFn
      });
      // Inner canopy underside (dark shadow face)
      surface(mb, (u, v) => {
        const th = u * TAU;
        const r = v * domeR;
        const scallop = 0.014 * Math.pow(v, 1.8) * Math.abs(Math.sin(th * (nRibs * 0.5)));
        const yOff = -domeH * Math.pow(v, 1.55) - scallop - 0.004;
        const p = vadd(top, vsc(axis, yOff));
        return vadd(p, vadd(vsc(ex, r * Math.cos(th)), vsc(ez, r * Math.sin(th))));
      }, {
        nu: nSeg, nv: isNear ? 4 : 2, mat: domeDeepMat, uvScale: [4.0, 1.8],
        ao: 0.38, outAt: [0.0, 0.5, vsc(axis, -1)], weights: wFn
      });

      // Radial ribs & brass tips
      if (isNear) {
        const hub = vadd(top, vsc(axis, -0.055));
        for (let k = 0; k < nRibs; k++) {
          const th = (k * TAU) / nRibs;
          const dirR = vadd(vsc(ex, Math.cos(th)), vsc(ez, Math.sin(th)));
          const tip = vadd(vadd(top, vsc(axis, -domeH - 0.005)), vsc(dirR, domeR + 0.012));
          const mid = vadd(vadd(top, vsc(axis, -domeH * 0.36 - 0.008)), vsc(dirR, domeR * 0.52));
          tubeSeg(mb, hub, mid, 0.0035, 0.0030, 4, 1, ribMat, 0.72, 0, wFn, false);
          tubeSeg(mb, mid, tip, 0.0030, 0.0024, 4, 1, ribMat, 0.78, 0, wFn, true);
        }
      }
    } else {
      // Furled walking-cane state (held downward by right hand)
      const top = [gx, gy + 0.02, gz - 0.02];
      const bot = [gx + 0.02, S(0.06), gz - 0.24];
      const axis = vnorm(vsub(bot, top));
      // Curved crook handle
      tubeSeg(mb, [gx, gy + 0.04, gz + 0.01], top, 0.010, 0.009, 6, 2, woodMat, 0.88, 0, wFn, true);
      // Tapered folded fabric sheath
      tubeSeg(mb, vlerp(top, bot, 0.08), vlerp(top, bot, 0.82), 0.026, 0.012, isNear ? 10 : 6, 3, domeMat, 0.82, 0, wFn, false);
      // Brass strap band & tip ferrule
      tubeSeg(mb, vlerp(top, bot, 0.44), vlerp(top, bot, 0.48), 0.022, 0.021, 6, 1, brassMat, 0.92, 0, wFn, false);
      tubeSeg(mb, vlerp(top, bot, 0.82), bot, 0.008, 0.004, 6, 1, brassMat, 0.90, 0, wFn, true);
    }

    return mb.compile();
  }

  // ==========================================================================
  // 5. FULL SCULPTED NPC BIND-MESH BUILDER (Near 20–24 seg / Mid 10 seg)
  // ==========================================================================
  function buildNPCMesh(spec, isAmbient, isNear, npcIdx) {
    const mb = new NPCMeshBuilder(!!spec.indoor);
    const preset = resolveHumanPreset(spec, isAmbient, npcIdx);
    const pm = preset ? preset.meta : null;
    const env = preset ? getPresetEnvelope(preset) : null;
    const s = (pm && pm.height) ? (pm.height / 1.715) : (spec.heightScale || 1.0);
    const S = (v) => v * s;
    const hipY = (pm && pm.hipY) ? pm.hipY : S(0.94);
    const neckY = (pm && pm.neckY) ? (pm.neckY - 0.016) : S(1.466);
    const clavY = (pm && pm.shoulderY) ? pm.shoulderY : S(1.410);
    const shY = pm ? Math.min(clavY - 0.056 * s, neckY - 0.108 * s) : S(1.345);
    const YM = (vBase) => {
      if (!pm) return S(vBase);
      if (vBase <= 0.94) return (vBase / 0.94) * hipY;
      if (vBase <= 1.345) return lerp(hipY, shY, (vBase - 0.94) / (1.345 - 0.94));
      if (vBase <= 1.466) return lerp(shY, neckY, (vBase - 1.345) / (1.466 - 1.345));
      return neckY + (vBase - 1.466) * s;
    };
    const pushNeck = (p, clr) => (env ? env.pushOut(p, clr !== undefined ? clr : 0.0045, YM(1.432)) : p);

    // Subdivision tiers: 36-seg museum-grade close-up heads & 24-seg collars/garments near, 10 mid
    const segHero = isNear ? 24 : 10;
    const segHead = isNear ? 36 : 10;
    const segLimb = isNear ? 16 : 7;

    // Skin on Layer 5 (L5) per Round 10 photoreal SSS + micro-pore/capillary contract (r > b * 1.16 guaranteed!)
    const skinColorMat = (r, g, b) => {
      const rr = Math.max(0.08, r);
      const bb = Math.min(Math.max(0.04, b), rr / 1.16);
      const gg = clamp(g, bb * 0.96, rr * 0.98);
      return mb.mat(5, rr, gg, bb);
    };
    const skinMat = skinColorMat(spec.skin[0], spec.skin[1], spec.skin[2]);
    const knuckleSkinMat = skinColorMat(spec.skin[0] * 1.05, spec.skin[1] * 0.93, spec.skin[2] * 0.90);
    const caruncleMat = skinColorMat(spec.skin[0] * 1.08, spec.skin[1] * 0.72, spec.skin[2] * 0.70);
    const isOutdoor = !spec.indoor;
    const lerpNpcMat = (mA, mB, t) => {
      const k = clamp(t, 0, 1);
      return [mA[0], lerp(mA[1], mB[1], k), lerp(mA[2], mB[2], k), lerp(mA[3], mB[3], k)];
    };
    const primMat = mb.mat(spec.primary[0], spec.primary[1], spec.primary[2], spec.primary[3]);
    // Outdoor rain-dampened wool crown sheen (catches cool moonlight & warm streetlamp rim light) vs rain-saturated deep folds
    const primWetCrownMat = mb.mat(
      spec.primary[0],
      Math.min(0.95, spec.primary[1] * 1.24 + 0.020),
      Math.min(0.95, spec.primary[2] * 1.25 + 0.024),
      Math.min(0.98, spec.primary[3] * 1.28 + 0.034)
    );
    const primDeepWetMat = mb.mat(
      spec.primary[0],
      spec.primary[1] * 0.74,
      spec.primary[2] * 0.75,
      spec.primary[3] * 0.78
    );
    const secMat = spec.style === 'apron'
      ? mb.mat(23, spec.secondary[1] * 0.72, spec.secondary[2] * 0.72, spec.secondary[3] * 0.72)
      : mb.mat(spec.secondary[0], spec.secondary[1], spec.secondary[2], spec.secondary[3]);
    const sailorStripeMat = mb.mat(7, spec.secondary[1], spec.secondary[2], spec.secondary[3]);
    const accMat = spec.accent ? mb.mat(spec.accent[0], spec.accent[1], spec.accent[2], spec.accent[3]) : secMat;
    const goldMat = spec.gold ? mb.mat(spec.gold[0], spec.gold[1], spec.gold[2], spec.gold[3]) : mb.mat(11, 1.05, 0.90, 0.62);
    const hairMat = mb.mat(22, spec.hair[1], spec.hair[2], spec.hair[3]);
    const hairRootMat = mb.mat(22, spec.hair[1] * 0.72, spec.hair[2] * 0.72, spec.hair[3] * 0.74);
    const hairTipMat = mb.mat(22, Math.min(0.92, spec.hair[1] * 1.12), Math.min(0.90, spec.hair[2] * 1.10), Math.min(0.88, spec.hair[3] * 1.08));
    const bootMat = mb.mat(23, 0.15, 0.13, 0.12);
    const bootWetCrownMat = mb.mat(23, 0.22, 0.20, 0.20);
    const soleMat = mb.mat(23, 0.10, 0.08, 0.08);
    const leatherBeltMat = mb.mat(23, 0.20, 0.13, 0.09);
    const oilskinMat = mb.mat(23, 0.11, 0.12, 0.15);
    const ivoryMaskMat = mb.mat(23, 0.93, 0.90, 0.83);
    const darkSocketMat = mb.mat(23, 0.04, 0.04, 0.05);
    const ironMat = mb.mat(4, 0.24, 0.26, 0.30);
    const steelBladeMat = mb.mat(4, 0.44, 0.47, 0.52);
    const brassMat = mb.mat(11, 1.05, 0.90, 0.64);
    const woodMat = mb.mat(6, 0.48, 0.33, 0.20);
    const flameMat = mb.mat(5, 1.0, 0.72, 0.30);
    const paperMat = mb.mat(15, 0.96, 0.90, 0.74);
    const roseMat = mb.mat(15, 0.97, 0.95, 0.91);
    const leafMat = mb.mat(6, 0.18, 0.30, 0.18);
    // Cool-neutral damp sclera on L5 (r <= b * 1.08 keeps isHumanSkin=false -> wet tear-film corneal specular!)
    const scleraMat = mb.mat(5, 0.71, 0.71, 0.74);
    const limbalMat = mb.mat(22, 0.042, 0.034, 0.032);
    // Character-varied natural Noctavian iris palette & subtle organic facial asymmetry seed
    let idHash = 0;
    const idStr = String(spec.id || 'npc');
    for (let hi = 0; hi < idStr.length; hi++) idHash = (idHash * 31 + idStr.charCodeAt(hi)) | 0;
    const hByteA = (((Math.imul(idHash, 1103515245) + 12345) >>> 16) & 0xff) / 255.0 - 0.5;
    const hByteB = (((Math.imul(idHash, 214013) + 2531011) >>> 16) & 0xff) / 255.0 - 0.5;
    const hByteC = (((Math.imul(idHash, 1664525) + 1013904223) >>> 16) & 0xff) / 255.0 - 0.5;
    const idPhase = (Math.abs(idHash) % 628) * 0.01;
    const irisPalettes = [
      [[0.19, 0.12, 0.075], [0.26, 0.165, 0.10]], // Warm Noctavian espresso-amber
      [[0.12, 0.18, 0.13],  [0.18, 0.24, 0.17]],  // Emerald-hazel
      [[0.12, 0.16, 0.22],  [0.17, 0.22, 0.29]],  // Deep lagoon slate-blue
      [[0.22, 0.14, 0.08],  [0.30, 0.195, 0.11]]  // Golden chestnut-hazel
    ];
    const iPal = irisPalettes[Math.abs(idHash) % irisPalettes.length];
    const irisMat = mb.mat(22, iPal[0][0], iPal[0][1], iPal[0][2]);
    const irisLowerMat = mb.mat(22, iPal[1][0], iPal[1][1], iPal[1][2]);
    const pupilMat = mb.mat(22, 0.014, 0.013, 0.017);
    const glintMat = mb.mat(5, 0.96, 0.94, 0.90);
    const browMat = hairMat;

    const isSkirt = (
      spec.style === 'cassock' ||
      spec.style === 'shawl_dress' ||
      spec.style === 'mourning_dress' ||
      spec.style === 'artisan_smock' ||
      spec.style === 'hooded_cloak' ||
      spec.style === 'rain_cape_skirt'
    );

    const isFemale = pm ? (pm.gender === 'female' || pm.gender === 'f' || !!spec.female) : !!spec.female;
    const isElder = !!spec.elder || !!(pm && pm.age && pm.age >= 56);
    const cFlag = getCharAtlasFlag();
    const charTints = preset ? resolveNpcCharTints(spec, preset, iPal[0]) : null;
    const charMats = preset ? {
      skin: mb.mat(cFlag + 0, charTints.skinTone[0], charTints.skinTone[1], charTints.skinTone[2]),
      eye: mb.mat(cFlag + 1, charTints.eyeTone[0], charTints.eyeTone[1], charTints.eyeTone[2]),
      mouth: mb.mat(cFlag + 2, 0.96, 0.94, 0.90),
      lashBrow: mb.mat(cFlag + 3, charTints.browTone[0], charTints.browTone[1], charTints.browTone[2]),
      hair: mb.mat(cFlag + 4, charTints.hairTone[0], charTints.hairTone[1], charTints.hairTone[2]),
      hairRoot: mb.mat(cFlag + 4, charTints.hairTone[0] * 0.72, charTints.hairTone[1] * 0.72, charTints.hairTone[2] * 0.74),
      hairTip: mb.mat(
        cFlag + 4,
        Math.min(0.95, charTints.hairTone[0] * 1.14),
        Math.min(0.93, charTints.hairTone[1] * 1.12),
        Math.min(0.91, charTints.hairTone[2] * 1.10)
      )
    } : null;

    // ------------------------------------------------------------------------
    // A. LOWER BODY (Sculpted Boots & Trousers OR Pleated Skirt / Cassock)
    // ------------------------------------------------------------------------
    for (const side of [-1, 1]) {
      const legBone = side < 0 ? BONE.LEG_L : BONE.LEG_R;
      const fx = side * (isSkirt ? 0.082 : 0.090);
      // Sculpted rounded-toe leather boot (12 seg near / 7 mid)
      const W = [[0, 0.032], [0.15, 0.036], [0.45, 0.041], [0.75, 0.044], [0.92, 0.038], [1.0, 0.026]];
      const H = [[0, 0.038], [0.22, 0.042], [0.55, 0.026], [0.85, 0.016], [1.0, 0.011]];
      surface(mb, (u, v) => {
        const zf = lerp(0.065, -0.175, v);
        let e = 1.0;
        if (v < 0.12) e = Math.sqrt(Math.max(0.05, 1 - Math.pow((0.12 - v) / 0.12, 2)));
        else if (v > 0.88) e = Math.pow(Math.max(0.04, 1 - Math.pow((v - 0.88) / 0.12, 2)), 0.45);
        const hw = linTab(W, v, 1) * e;
        const ht = linTab(H, v, 1) * Math.pow(e, 0.5);
        const yb = S(0.002 + (v > 0.80 ? 0.005 * smooth(0.80, 1.0, v) : 0));
        const yc = yb + ht;
        const th = u * TAU;
        const x = fx + hw * spow(Math.cos(th), 0.68);
        const y = Math.max(yb, yc + ht * spow(Math.sin(th), 0.68));
        return [x, y, zf];
      }, {
        nu: isNear ? 12 : 7, nv: isNear ? 5 : 3,
        mat: (u, v, p) => {
          if (p[1] < S(0.014)) return soleMat;
          if (!isOutdoor) return bootMat;
          return lerpNpcMat(bootMat, bootWetCrownMat, smooth(S(0.016), S(0.042), p[1]) * smooth(0.30, 0.85, v));
        },
        ao: (u, v, p) => 0.62 + 0.36 * smooth(0.0, S(0.032), p[1]),
        uvScale: [1.0, 1.0],
        weights: () => [[legBone, 1]]
      });
      // Boot ankle cuff + Near-LOD buckled ankle strap
      if (!isSkirt) {
        tubeSeg(mb, [fx, S(0.05), 0.0], [fx, S(0.18), -0.005], 0.046, 0.048, isNear ? 12 : 7, 2, bootMat, 0.78, 0, () => [[legBone, 1]], false);
        if (isNear) {
          superEllipsoid(mb, [fx + side * 0.044, S(0.115), -0.015], 0.005, 0.010, 0.013, 0.5, 0.6, {
            nu: 5, nv: 2, mat: brassMat, ao: 0.92, weights: () => [[legBone, 1]]
          });
        }
      }
    }

    if (isSkirt) {
      // Flowing 24-seg multi-harmonic draped skirt / cassock / greatcoat hem with natural gravity folds & waist gathers
      const hemR = spec.style === 'mourning_dress' ? 0.252 : (spec.style === 'cassock' ? 0.224 : 0.238);
      const pleatAmp = (spec.style === 'mourning_dress' || spec.style === 'cassock') ? 0.0135 : 0.0105;
      const pleatFreq = spec.style === 'mourning_dress' ? 11 : 8;
      const skirtWave = (th, v) => (
        0.58 * Math.sin(th * pleatFreq + 0.55 * (1 - v) + idPhase) +
        0.28 * Math.sin(th * (pleatFreq + 5) - 1.25 * (1 - v) - idPhase * 0.7) +
        0.18 * Math.cos(th * 4.0 + 0.8)
      );
      const skirtSurfFn = (u, v) => {
        const th = u * TAU;
        const y = lerp(S(0.085), S(0.96), v);
        const t = 1 - v; // 0 at waist, 1 at hem
        const rx = lerp(isFemale ? 0.136 : 0.152, hemR, Math.pow(t, 0.80));
        const rz = lerp(isFemale ? 0.108 : 0.118, hemR * 0.90, Math.pow(t, 0.80));
        const waistGather = 0.0038 * Math.sin(th * 16.0 + idPhase) * smooth(0.65, 0.96, v) * (1 - smooth(0.96, 1.0, v));
        const fold = pleatAmp * Math.pow(t, 0.72) * skirtWave(th, v) + waistGather;
        const hasFrontSmock = (spec.style === 'mourning_dress' && y > S(0.22)) || (spec.style === 'artisan_smock' && y > S(0.34));
        const frontCover = hasFrontSmock
          ? Math.max(0, -Math.sin(th)) * smooth(S(0.22), S(0.36), y)
          : 0.0;
        const rMod = 1.0 + (fold * (1.0 - 0.90 * frontCover) - 0.011 * frontCover) / Math.max(0.1, rx);
        return [
          rx * rMod * Math.cos(th),
          y,
          0.006 * t + rz * rMod * Math.sin(th)
        ];
      };
      const skirtWeightsFn = (u, v) => {
        if (v > 0.72) return [[BONE.PELVIS, 0.8], [BONE.TORSO, 0.2]];
        const sideBias = Math.cos(u * TAU);
        const legB = sideBias < 0 ? BONE.LEG_L : BONE.LEG_R;
        const legW = 0.25 * (1 - v) * Math.abs(sideBias);
        const cloakW = 0.65 * (1 - v);
        return [[BONE.CLOAK, cloakW], [BONE.PELVIS, 1 - cloakW - legW], [legB, legW]];
      };
      surface(mb, skirtSurfFn, {
        nu: segHero, nv: isNear ? 9 : 3,
        mat: isOutdoor
          ? (u, v) => {
            const w = skirtWave(u * TAU, v);
            const splashDark = (1.0 - smooth(0.0, 0.24, v)) * 0.68 + Math.max(0, -w) * 0.35;
            const ridgeWet = Math.max(0, w) * 0.55 * smooth(0.15, 0.85, v);
            if (ridgeWet > splashDark) return lerpNpcMat(primMat, primWetCrownMat, clamp(ridgeWet, 0, 0.85));
            return lerpNpcMat(primMat, primDeepWetMat, clamp(splashDark, 0, 0.88));
          }
          : primMat,
        ao: (u, v) => {
          const w = skirtWave(u * TAU, v);
          return clamp(0.64 + 0.28 * v + (isOutdoor ? 0.14 : 0.11) * w * Math.pow(1 - v, 0.5), 0.34, 0.99);
        },
        uvScale: [5.2, 4.2],
        weights: skirtWeightsFn
      });
      if (isNear) {
        addTurnedHemLip(mb, (u) => skirtSurfFn(u, 0.0), {
          nu: segHero, thick: 0.009, mat: primMat, outerAo: 0.64,
          weights: (u) => skirtWeightsFn(u, 0.0)
        });
      }
    } else {
      // Sculpted trousers (thigh tension folds -> behind-knee popliteal compression creases -> ankle boot-top break) + pelvis bridge
      for (const side of [-1, 1]) {
        const legBone = side < 0 ? BONE.LEG_L : BONE.LEG_R;
        const lx = side * 0.088;
        const legMat = (spec.style === 'sailor_tunic' || spec.style === 'waistcoat') ? mb.mat(7, 0.20, 0.21, 0.26) : primMat;
        const trouserFold = (th, s) => {
          const backKnee = Math.max(0, Math.sin(th)) * Math.exp(-Math.pow((s - 0.42) / 0.085, 2));
          const kneeRipples = -0.0042 * backKnee * (0.55 + 0.45 * Math.cos((s - 0.42) * 95.0));
          const ankleBreak = 0.0036 * Math.exp(-Math.pow((s - 0.73) / 0.055, 2)) * Math.cos(th * 2.0 - 1.2 + side * 0.4);
          const thighDrape = 0.0022 * Math.sin(th * 3.0 + s * 9.0 + side * 0.8) * smooth(0.05, 0.36, s) * (1 - smooth(0.45, 0.68, s));
          return kneeRipples + ankleBreak + thighDrape;
        };
        chainLoft(mb, {
          chain: [[lx, S(0.92), 0.0], [lx, S(0.50), -0.010], [lx, S(0.12), 0.0]],
          sStart: 0.02, sEnd: 0.80, dome: 0.016, lip: 0.010, ellZ: 1.04, crease: 0.0024,
          fold: trouserFold,
          prof: [[0, 0.081], [0.20, 0.075], [0.42, 0.064], [0.62, 0.058], [0.78, 0.050], [0.80, 0.048]],
          nu: segLimb, nv: isNear ? 9 : 3, mat: legMat,
          ao: (u, v, p, s) => {
            const f = trouserFold(u * TAU, s !== undefined ? s : v * 0.8);
            return clamp(0.72 + 0.22 * (1 - v * 0.35) + f * 16.0, 0.42, 0.98);
          },
          weights: (s) => {
            const tp = 1 - smooth(0.0, 0.16, s);
            return [[legBone, 1 - tp * 0.45], [BONE.PELVIS, tp * 0.45]];
          }
        });
      }
      superEllipsoid(mb, [0, S(0.92), 0.0], 0.140, S(0.066), 0.102, 0.92, 0.9, {
        nu: isNear ? 16 : 8, nv: isNear ? 4 : 2,
        mat: (spec.style === 'sailor_tunic' || spec.style === 'waistcoat') ? mb.mat(7, 0.20, 0.21, 0.26) : primMat,
        ao: 0.76, uvScale: [3.2, 1.5], weights: () => [[BONE.PELVIS, 1]]
      });
    }

    // ------------------------------------------------------------------------
    // B. TORSO WITH NATURAL 22-DEG TRAPEZIUS SHOULDER SLOPE, CLAVICLE RELIEF & 3D CLOTH FOLDS
    // ------------------------------------------------------------------------
    // Note: pm.shoulderW in human_assets.js is half-span (~0.238m male, ~0.189m female)
    const wFrac = (pm && pm.shoulderW) ? clamp(pm.shoulderW / 0.236, 0.78, 1.08) : (isFemale ? 0.85 : 0.97);
    const neckActualR = env ? Math.max(0.056, env.sampleR(neckY, PI * 0.5)) : ((pm && pm.neckR) ? pm.neckR * 0.78 : 0.058);
    const collarRootRx = Math.max(0.068, neckActualR + 0.012);
    const collarRootRz = Math.max(0.062, neckActualR + 0.008);
    const collarZc = env ? env.czAt(neckY) : 0.004;
    const clavZc = env ? lerp(-0.003, collarZc, 0.55) : 0.001;
    const TORSO_PROF = [
      [YM(0.94),  0.150 * wFrac, 0.113 * wFrac,  0.000,    2.20],
      [YM(1.04),  0.146 * wFrac, 0.111 * wFrac,  0.000,    2.20],
      [YM(1.16),  0.164 * wFrac, 0.121 * wFrac, -0.004,    2.24],
      [YM(1.27),  0.184 * wFrac, 0.126 * wFrac, -0.006,    2.24],
      [YM(1.345), 0.194 * wFrac, 0.118 * wFrac, -0.003,    2.16], // acromion peak refitted to outer shoulder slope
      [YM(1.410), 0.146 * wFrac, 0.096 * wFrac,  clavZc,   2.06], // graceful ~22-deg clavicle/trapezius slope
      [YM(1.466), collarRootRx,  collarRootRz,   collarZc, 2.00]  // tapered collar root centered on MakeHuman neck!
    ];

    const spineWeights = (y) => {
      if (y < YM(1.06)) {
        const t = smooth(YM(0.92), YM(1.06), y);
        return [[BONE.PELVIS, 1 - t * 0.65], [BONE.TORSO, t * 0.65]];
      }
      if (y > YM(1.42)) {
        const tn = 0.42 * smooth(YM(1.42), YM(1.48), y);
        return [[BONE.TORSO, 1 - tn], [BONE.HEAD, tn]];
      }
      return [[BONE.TORSO, 1]];
    };

    const evalTorsoFold = (th, y) => {
      const waistBand = Math.exp(-Math.pow((y - S(1.04)) / S(0.11), 2));
      const ribBand = smooth(S(0.98), S(1.12), y) * (1 - smooth(S(1.34), S(1.44), y));
      const diagPull = 0.0026 * waistBand * Math.sin(th * 6.0 + (y - S(1.00)) * 22.0 + idPhase);
      const sideDrape = 0.0022 * ribBand * Math.cos(th * 5.0 - (y - S(1.10)) * 14.0) * Math.abs(Math.cos(th));
      const backCrease = 0.0024 * Math.max(0, -Math.sin(th)) * ribBand * Math.cos(th * 7.0 + y * 12.0);
      return diagPull + sideDrape + backCrease;
    };

    const torsoFn = (u, v) => {
      const r = crRow(TORSO_PROF, v);
      const y = r[0], a = r[1], b = r[2], zc = r[3], e = 2 / r[4];
      const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
      const fDrape = evalTorsoFold(th, y);
      let x = (a + fDrape) * spow(c, e);
      let z = zc - (b + fDrape) * spow(sn, e); // sn > 0 -> -Z forward!
      // Subtle anatomical clavicle (collarbone) ridge & infraclavicular hollow beneath upper garment
      if (sn > 0.15 && y > S(1.32) && y < S(1.455)) {
        const ax = Math.abs(x);
        const clavY = S(1.398) - 0.022 * clamp(ax / (0.14 * wFrac), 0, 1);
        const clavRidge = 0.0042 * Math.exp(-Math.pow((y - clavY) / S(0.020), 2)) * smooth(0.018, 0.045, ax) * (1 - smooth(0.13 * wFrac, 0.17 * wFrac, ax));
        const sternalHollow = -0.0028 * Math.exp(-Math.pow(x / 0.024, 2) - Math.pow((y - S(1.415)) / S(0.026), 2));
        z -= (clavRidge + sternalHollow) * sn;
      }
      // Smooth tailored lapel / placket sculpted directly into chest surface (no detached boxes!)
      if (sn > 0 && y > S(1.12) && (spec.style === 'tailcoat' || spec.style === 'waistcoat' || spec.style === 'rain_cape')) {
        const xl = spec.style === 'tailcoat' ? (0.014 + (y - S(1.12)) * 0.13) : (0.015 + (y - S(1.12)) * 0.22);
        const ax = Math.abs(x);
        const lap = 0.009 * smooth(xl - 0.006, xl + 0.005, ax)
          * (1 - smooth(xl + 0.042, xl + 0.068, ax))
          * smooth(S(1.12), S(1.19), y)
          * (1 - smooth(S(1.41), S(1.455), y));
        z -= lap * sn; // push forward along -Z
        x += Math.sign(x) * lap * 0.18;
      }
      return [x, y, z];
    };

    const torsoMatFn = (u, v, p) => {
      if (spec.style === 'sailor_tunic') {
        const band = Math.floor((p[1] - S(0.95)) / S(0.068));
        return (band % 2 === 0) ? sailorStripeMat : (isOutdoor && p[1] > YM(1.30) ? lerpNpcMat(primMat, primWetCrownMat, 0.55 * smooth(YM(1.30), YM(1.43), p[1])) : primMat);
      }
      if (spec.style === 'apron') {
        return accMat;
      }
      if (isOutdoor) {
        const shoulderWet = smooth(YM(1.26), YM(1.42), p[1]);
        const foldCrest = clamp(evalTorsoFold(u * TAU, p[1]) * 180.0, -0.65, 0.65);
        const wetT = clamp(shoulderWet * 0.72 + Math.max(0, foldCrest) * 0.35, 0, 0.92);
        if (wetT > 0.12) return lerpNpcMat(primMat, primWetCrownMat, wetT);
        if (foldCrest < -0.10) return lerpNpcMat(primMat, primDeepWetMat, clamp(-foldCrest * 0.65, 0, 0.65));
      }
      return primMat;
    };

    const torsoAoFn = (u, v, p) => {
      const fDrape = evalTorsoFold(u * TAU, p[1]);
      let a = 0.78 + 0.18 * smooth(S(0.96), S(1.15), p[1]) - 0.12 * smooth(S(1.42), S(1.466), p[1]) + fDrape * 18.0;
      if (p[2] < -0.03 && (spec.style === 'tailcoat' || spec.style === 'waistcoat') && p[1] > S(1.15)) {
        const xl = 0.014 + (p[1] - S(1.15)) * 0.16;
        a -= 0.16 * Math.exp(-Math.pow((Math.abs(p[0]) - xl) / 0.010, 2));
      }
      return clamp(a, 0.44, 1.0);
    };

    surface(mb, torsoFn, {
      nu: segHero, nv: isNear ? 15 : 5,
      mat: torsoMatFn, ao: torsoAoFn, uvScale: [5.0, 4.0],
      weights: (u, v, p) => spineWeights(p[1])
    });

    // Helper: evaluate torso front surface Z at (x, y) for proud shirtfront V-plastron & velvet lapels
    const torsoVAtY = (y) => {
      let lo = 0, hi = 1;
      for (let it = 0; it < 12; it++) {
        const mid = 0.5 * (lo + hi);
        if (crRow(TORSO_PROF, mid)[0] < y) lo = mid; else hi = mid;
      }
      return 0.5 * (lo + hi);
    };
    const torsoFrontAt = (x, y) => {
      const vt = torsoVAtY(y);
      const r = crRow(TORSO_PROF, vt);
      const a = r[1], b = r[2], zc = r[3], e = 2 / r[4];
      const cx = clamp(x / Math.max(0.01, a), -0.98, 0.98);
      const cPow = spow(cx, 1 / e);
      const sn = Math.sqrt(Math.max(0.0, 1.0 - cPow * cPow));
      const z = zc - b * spow(sn, e);
      return [x, y, z];
    };
    if (spec.style === 'tailcoat' || spec.style === 'waistcoat') {
      const isTail = (spec.style === 'tailcoat');
      const yBot = isTail ? YM(1.25) : YM(1.24);
      const yTop = isTail ? YM(1.448) : YM(1.438);
      const baseW = isTail ? 0.008 : 0.014;
      const slopeW = isTail ? 0.115 : 0.155;
      // Separate slightly-proud crisp white shirtfront V-plastron (accMat L15, zero cross-layer bridging)
      surface(mb, (u, v) => {
        const y = lerp(yBot, yTop, v);
        const openW = baseW + (y - yBot) * slopeW;
        const x = lerp(-openW, openW, u);
        const p = torsoFrontAt(x, y);
        const proud = 0.008 + 0.004 * Math.sin(u * PI);
        return [p[0], p[1], p[2] - proud];
      }, {
        nu: isNear ? 8 : 4, nv: isNear ? 6 : 3, mat: accMat,
        ao: (u, v) => 0.88 + 0.08 * Math.sin(u * PI) - 0.10 * (1 - v),
        uvScale: [2.2, 2.4], outAt: [0.5, 0.5, [0, 0, -1]],
        weights: (u, v, p) => spineWeights(p[1])
      });
      // Separate slightly-proud velvet lapels flanking the shirtfront V-opening
      const lapelMat = isTail ? ironMat : secMat;
      for (const side of [-1, 1]) {
        surface(mb, (u, v) => {
          const y = lerp(yBot - S(0.04), yTop, v);
          const openW = Math.max(0.005, baseW + (y - yBot) * slopeW);
          const lapW = isTail ? 0.044 : 0.042;
          const x = side * lerp(openW - 0.003, openW + lapW, u);
          const p = torsoFrontAt(x, y);
          const arch = 0.010 + 0.005 * Math.sin(u * PI);
          return [p[0], p[1], p[2] - arch];
        }, {
          nu: 4, nv: isNear ? 6 : 3, mat: lapelMat,
          ao: (u, v) => 0.80 + 0.12 * Math.sin(u * PI) - 0.08 * (1 - v),
          uvScale: [1.8, 3.0], outAt: [0.5, 0.5, [0, 0, -1]],
          weights: (u, v, p) => spineWeights(p[1])
        });
      }
    }

    // Character-specific tailored garment layers (collars/shawls/capes refitted to preset.meta.neckY, neckR & natural ~32-deg shoulder drape!)
    if (spec.style === 'cassock') {
      // White clerical collar refitted to preset neck base (24-seg rolled band centered on neck centerline + gated pushNeck)
      surface(mb, (u, v) => {
        const th = u * TAU, y = lerp(YM(1.444), YM(1.492), v);
        const zcHere = env ? env.czAt(y) : collarZc;
        const roll = 0.0024 * Math.sin(v * PI);
        const rx = Math.max(0.060, neckActualR + 0.005) + roll;
        const rz = Math.max(0.058, neckActualR + 0.004) + roll;
        return pushNeck([rx * Math.cos(th), y, zcHere - rz * Math.sin(th)], 0.0042);
      }, { nu: segHero, nv: isNear ? 4 : 2, mat: secMat, ao: 0.92, uvScale: [3.0, 0.8], weights: () => [[BONE.TORSO, 0.55], [BONE.HEAD, 0.45]] });
      // Pellegrina / mozzetta shoulder capelet: sleek ~35-deg trapezius slope curving smoothly over deltoids into downward bell drape (zero horizontal disc!)
      const MOZZ_PROF = [
        [YM(1.168), 0.236 * wFrac,          0.134 * wFrac + 0.010,  0.003,                        2.12],
        [YM(1.250), 0.222 * wFrac,          0.126 * wFrac + 0.010,  0.001,                        2.12],
        [YM(1.334), 0.204 * wFrac,          0.118 * wFrac + 0.009, -0.002,                        2.10],
        [YM(1.398), 0.148 * wFrac + 0.006,  0.100 * wFrac + 0.007,  lerp(-0.002, collarZc, 0.48), 2.04],
        [YM(1.454), Math.max(0.072, collarRootRx + 0.005), Math.max(0.066, collarRootRz + 0.005), collarZc, 2.00]
      ];
      const mozzSurfFn = (u, v) => {
        const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
        const r = crRow(MOZZ_PROF, v);
        const y = r[0], a = r[1], b = r[2], zc = r[3], e = 2 / r[4];
        const pleat = 0.0042 * Math.pow(1 - v, 0.85) * (0.65 * Math.sin(th * 8.0) + 0.35 * Math.cos(th * 13.0));
        const pt = [(a + pleat) * spow(c, e), y, zc - (b + pleat) * spow(sn, e)];
        return v > 0.82 ? pushNeck(pt, 0.0048) : pt;
      };
      surface(mb, mozzSurfFn, {
        nu: segHero, nv: isNear ? 8 : 3, mat: primMat,
        ao: (u, v) => 0.72 + 0.22 * v, uvScale: [4.0, 1.9],
        weights: (u, v) => [[BONE.TORSO, 0.86 + 0.14 * v], [BONE.CLOAK, 0.14 * (1 - v)]]
      });
      if (isNear) {
        addTurnedHemLip(mb, (u) => mozzSurfFn(u, 0.0), {
          nu: segHero, thick: 0.0075, mat: primMat, outerAo: 0.70,
          weights: () => [[BONE.TORSO, 0.86], [BONE.CLOAK, 0.14]]
        });
      }
      // Liturgical stole emerging cleanly from beneath the mozzetta hem down the front of the cassock (zero shoulder/collar pokes!)
      for (const side of [-1, 1]) {
        const stoleFn = (u, v) => {
          const y = lerp(S(0.62), YM(1.205), v);
          const x0 = side * lerp(0.088, 0.072, v);
          const zSurf = y > YM(0.95)
            ? (torsoFrontAt(x0, y)[2] - 0.007)
            : -lerp(0.195, 0.126, clamp((y - S(0.62)) / Math.max(0.05, YM(0.95) - S(0.62)), 0, 1));
          const th = u * TAU;
          return [x0 + 0.026 * Math.cos(th), y, zSurf - 0.0065 * Math.sin(th)];
        };
        surface(mb, stoleFn, {
          nu: 6, nv: 1, v0: 0.0, v1: 0.11, mat: goldMat, ao: 0.92, uvScale: [1.0, 0.4],
          weights: (u, v, p) => p[1] > YM(0.95) ? [[BONE.TORSO, 1]] : [[BONE.CLOAK, 0.55], [BONE.PELVIS, 0.45]]
        });
        surface(mb, stoleFn, {
          nu: 6, nv: isNear ? 5 : 2, v0: 0.11, v1: 1.0, mat: accMat, ao: (u, v) => 0.90 - 0.18 * smooth(0.82, 1.0, v), uvScale: [1.0, 2.6],
          weights: (u, v, p) => p[1] > YM(0.95) ? [[BONE.TORSO, 1]] : [[BONE.CLOAK, 0.55], [BONE.PELVIS, 0.45]]
        });
      }
      if (isNear) {
        // Cassock brass buttons + silver cincture tassel (<= 116 tris)
        for (const by of [YM(1.03), YM(1.10), YM(1.155)]) {
          superEllipsoid(mb, [0, by, torsoFrontAt(0, by)[2] - 0.006], 0.008, 0.008, 0.004, 0.8, 1.0, {
            nu: 4, nv: 2, mat: brassMat, ao: 0.94, weights: () => [[BONE.TORSO, 1]]
          });
        }
        tubeSeg(mb, [-0.155, S(0.95), -0.02], [0.155, S(0.95), -0.02], 0.011, 0.011, 6, 1, secMat, 0.90, 0, () => [[BONE.PELVIS, 0.8], [BONE.TORSO, 0.2]], true);
        tubeSeg(mb, [0.105, S(0.94), -0.11], [0.125, S(0.76), -0.125], 0.008, 0.013, 5, 1, secMat, 0.88, 0, () => [[BONE.PELVIS, 0.6], [BONE.CLOAK, 0.4]], true);
      }
    } else if (spec.style === 'apron') {
      // Sculpted waistcoat + creased leather horologist apron hugging torso & legs + brass pocket chain
      const apronFold = (u, v) => Math.sin(u * PI) * (
        0.0042 * Math.exp(-Math.pow((v - 0.56) / 0.13, 2)) * Math.sin(u * PI * 9.0) +
        0.0054 * (1 - v) * Math.sin(u * PI * 6.0 + v * 2.5)
      );
      surface(mb, (u, v) => {
        const ang = lerp(-PI * 0.42, PI * 0.42, u);
        const y = lerp(S(0.46), YM(1.315), v);
        const af = apronFold(u, v);
        const rx = (y > YM(0.96) ? lerp(0.160, 0.186 * wFrac, (y - YM(0.96)) / Math.max(0.05, YM(1.315) - YM(0.96))) : lerp(0.198, 0.160, (y - S(0.46)) / Math.max(0.05, YM(0.96) - S(0.46)))) + af;
        const rz = (y > YM(0.96) ? 0.134 * wFrac : lerp(0.160, 0.132, (y - S(0.46)) / Math.max(0.05, YM(0.96) - S(0.46)))) + af;
        return [rx * Math.sin(ang), y, -rz * Math.cos(ang)];
      }, {
        nu: isNear ? 16 : 6, nv: isNear ? 8 : 3, mat: secMat,
        ao: (u, v) => clamp(0.84 + 0.08 * v + apronFold(u, v) * 16.0, 0.52, 0.98),
        uvScale: [2.8, 3.6],
        outAt: [0.5, 0.5, [0, 0, -1]],
        weights: (u, v, p) => p[1] > YM(0.98) ? [[BONE.TORSO, 1]] : [[BONE.PELVIS, 0.7], [BONE.CLOAK, 0.3]]
      });
      // Apron leather shoulder straps resting cleanly on sloped shoulders (never poking above collar!)
      for (const side of [-1, 1]) {
        tubeSeg(mb, [side * 0.092 * wFrac, YM(1.305), -0.118 * wFrac], [side * 0.098 * wFrac, YM(1.384), 0.002], 0.011, 0.011, 5, 2, secMat, 0.86, 0, () => [[BONE.TORSO, 1]], true);
      }
      if (isNear) {
        tubeSeg(mb, [-0.08, YM(1.16), -0.145], [0.0, YM(1.10), -0.150], 0.005, 0.005, 5, 2, goldMat, 0.95, 0, () => [[BONE.TORSO, 1]], true);
        tubeSeg(mb, [0.0, YM(1.10), -0.150], [0.09, YM(1.15), -0.145], 0.005, 0.005, 5, 2, goldMat, 0.95, 0, () => [[BONE.TORSO, 1]], true);
        // Tailored vest lapels & brass buttons (<= 96 tris)
        for (const side of [-1, 1]) {
          tubeSeg(mb, [side * 0.026, YM(1.315), -0.122 * wFrac], [side * 0.066 * wFrac, YM(1.434), -0.084 * wFrac], 0.010, 0.012, 4, 2, primMat, 0.88, 0, () => [[BONE.TORSO, 1]], true);
        }
        for (const by of [YM(1.16), YM(1.24), YM(1.31)]) {
          superEllipsoid(mb, [0, by, -0.138 * wFrac], 0.008, 0.008, 0.004, 0.8, 1.0, {
            nu: 4, nv: 2, mat: goldMat, ao: 0.95, weights: () => [[BONE.TORSO, 1]]
          });
        }
      }
    } else if (spec.style === 'shawl_dress' || spec.style === 'mourning_dress') {
      // Draped shawl following ~32-deg shoulder slope & rounded deltoid turn + turned-under 3D hem thickness
      const shawlMat = spec.style === 'mourning_dress' ? accMat : secMat;
      const SHAWL_PROF = [
        [YM(1.160), 0.236 * wFrac + 0.012,  0.134 * wFrac + 0.012,  0.006,                        2.12],
        [YM(1.244), 0.222 * wFrac + 0.011,  0.128 * wFrac + 0.011,  0.003,                        2.12],
        [YM(1.328), 0.202 * wFrac + 0.010,  0.120 * wFrac + 0.010, -0.001,                        2.10],
        [YM(1.396), 0.148 * wFrac + 0.006,  0.102 * wFrac + 0.008,  lerp(-0.002, collarZc, 0.48), 2.04],
        [YM(1.454), Math.max(0.068, collarRootRx + 0.005), Math.max(0.062, collarRootRz + 0.005), collarZc, 2.00]
      ];
      const shawlSurfFn = (u, v) => {
        const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
        const r = crRow(SHAWL_PROF, v);
        const y = r[0], a = r[1], b = r[2], zc = r[3], e = 2 / r[4];
        const pleat = 0.0042 * Math.pow(1 - v, 0.85) * (0.65 * Math.sin(th * 7.0 + 0.4) + 0.35 * Math.cos(th * 11.0));
        const dip = -0.036 * Math.max(0, -sn) * (1 - v); // graceful V-drape at back
        const pt = [(a + pleat) * spow(c, e), y + dip, zc - (b + pleat) * spow(sn, e)];
        return v > 0.82 ? pushNeck(pt, 0.0046) : pt;
      };
      surface(mb, shawlSurfFn, {
        nu: segHero, nv: isNear ? 8 : 3, mat: shawlMat,
        ao: (u, v) => 0.74 + 0.22 * v, uvScale: [4.0, 2.0],
        weights: (u, v) => [[BONE.TORSO, 0.84 + 0.16 * v], [BONE.CLOAK, 0.16 * (1 - v)]]
      });
      if (isNear) {
        addTurnedHemLip(mb, (u) => shawlSurfFn(u, 0.0), {
          nu: segHero, thick: 0.007, mat: shawlMat, outerAo: 0.72,
          weights: () => [[BONE.TORSO, 0.84], [BONE.CLOAK, 0.16]]
        });
      }
      if (spec.style === 'shawl_dress' && isNear) {
        // Archivist: layered shawl lapels, brass brooch clasp & pleated cuffs (<= 112 tris)
        for (const side of [-1, 1]) {
          tubeSeg(mb, [side * 0.030, YM(1.24), torsoFrontAt(side * 0.030, YM(1.24))[2] - 0.012], [side * 0.064 * wFrac, YM(1.434), torsoFrontAt(side * 0.064 * wFrac, YM(1.434))[2] - 0.010], 0.011, 0.013, 4, 2, secMat, 0.86, 0, () => [[BONE.TORSO, 1]], true);
          tubeSeg(mb, [side * 0.165, S(0.955), -0.135], [side * 0.165, S(0.975), -0.155], 0.034, 0.036, 6, 1, accMat, 0.92, 0, () => [[side < 0 ? BONE.ARM_L : BONE.ARM_R, 1]], false);
        }
        superEllipsoid(mb, [0, YM(1.392), torsoFrontAt(0, YM(1.392))[2] - 0.014], 0.013, 0.013, 0.006, 0.85, 1.0, {
          nu: 5, nv: 2, mat: goldMat, ao: 0.96, weights: () => [[BONE.TORSO, 1]]
        });
      }
      if (spec.style === 'mourning_dress') {
        // Sculpted ivory florist apron with waist gathers & catenary linen folds
        const florFold = (u, v) => Math.sin(u * PI) * (1 - v) * (0.0062 * Math.sin(u * PI * 7.0) + 0.0032 * Math.cos(u * PI * 11.0 + v * 2.0));
        surface(mb, (u, v) => {
          const ang = lerp(-PI * 0.36, PI * 0.36, u);
          const y = lerp(S(0.26), S(0.96), v);
          const tSk = clamp((S(0.96) - y) / S(0.875), 0, 1);
          const edgeSeal = 0.003 + 0.012 * Math.pow(Math.sin(u * PI), 0.35);
          const ff = florFold(u, v);
          const rx = lerp(isFemale ? 0.136 : 0.152, 0.252, Math.pow(tSk, 0.80)) + edgeSeal + ff;
          const rz = lerp(isFemale ? 0.108 : 0.118, 0.252 * 0.90, Math.pow(tSk, 0.80)) + edgeSeal + ff;
          return [rx * Math.sin(ang), y, 0.006 * tSk - rz * Math.cos(ang)];
        }, {
          nu: isNear ? 18 : 8, nv: isNear ? 8 : 3, mat: secMat,
          ao: (u, v) => clamp(0.88 + 0.06 * v + florFold(u, v) * 16.0, 0.58, 0.98),
          uvScale: [3.2, 3.4],
          outAt: [0.5, 0.5, [0, 0, -1]],
          weights: (u, v, p) => {
            const vSk = clamp((p[1] - S(0.085)) / S(0.875), 0, 1);
            if (vSk > 0.72) return [[BONE.PELVIS, 0.8], [BONE.TORSO, 0.2]];
            const ang = lerp(-PI * 0.36, PI * 0.36, u);
            const sideBias = Math.sin(ang);
            const legB = sideBias < 0 ? BONE.LEG_L : BONE.LEG_R;
            const legW = 0.25 * (1 - vSk) * Math.abs(sideBias);
            const cloakW = 0.65 * (1 - vSk);
            return [[BONE.CLOAK, cloakW], [BONE.PELVIS, 1 - cloakW - legW], [legB, legW]];
          }
        });
        // Waist sash band anchoring top of apron cleanly
        surface(mb, (u, v) => {
          const th = u * TAU, y = lerp(S(0.93), S(0.99), v);
          return [0.158 * Math.cos(th), y, -0.130 * Math.sin(th)];
        }, { nu: segHero, nv: 2, mat: secMat, ao: 0.90, uvScale: [4.0, 0.6], weights: () => [[BONE.PELVIS, 0.7], [BONE.TORSO, 0.3]] });
        if (isNear) {
          // Florist: crisp apron bib straps tucked cleanly under mourning shawl, tied waist sash bow, rolled linen cuffs & silver collar pin
          for (const side of [-1, 1]) {
            tubeSeg(mb, [side * 0.072, S(0.98), -0.116], [side * 0.076 * wFrac, YM(1.22), -0.104], 0.010, 0.010, 4, 2, secMat, 0.90, 0, () => [[BONE.TORSO, 1]], true);
            superEllipsoid(mb, [side * 0.036, S(0.95), 0.138], 0.030, 0.018, 0.014, 0.85, 0.95, {
              nu: 5, nv: 2, mat: secMat, ao: 0.88, rot: rotZ(side * 0.25), weights: () => [[BONE.PELVIS, 0.8], [BONE.TORSO, 0.2]]
            });
            tubeSeg(mb, [side * 0.165, S(0.955), -0.135], [side * 0.165, S(0.975), -0.155], 0.032, 0.034, 5, 1, secMat, 0.92, 0, () => [[side < 0 ? BONE.ARM_L : BONE.ARM_R, 1]], false);
          }
          superEllipsoid(mb, [0, YM(1.424), torsoFrontAt(0, YM(1.424))[2] - 0.014], 0.011, 0.011, 0.005, 0.85, 1.0, {
            nu: 4, nv: 2, mat: brassMat, ao: 0.94, weights: () => [[BONE.TORSO, 1]]
          });
        }
      }
    } else if (spec.style === 'tailcoat') {
      // Pianist: Double-breasted 19th-century velvet concert frock coat (ZERO chest box gaps!)
      // 1) Tailored 24-seg velvet coat collar refitted to preset neck base
      surface(mb, (u, v) => {
        const th = u * TAU, sn = Math.sin(th);
        const y = lerp(YM(1.425), YM(1.492), v);
        const zcHere = env ? lerp(clavZc, env.czAt(y), v) : collarZc;
        const frontDip = Math.pow(Math.max(0, sn), 1.4);
        const roll = 0.0028 * Math.sin(v * PI);
        const rx = lerp(0.106 * wFrac, Math.max(0.068, collarRootRx + 0.004), v) + roll;
        const rz = lerp(0.090 * wFrac, Math.max(0.064, collarRootRz + 0.004), v) + roll;
        return pushNeck([rx * Math.cos(th), y - frontDip * 0.030 * (1 - 0.35 * v), zcHere - rz * Math.sin(th)], 0.0045);
      }, { nu: segHero, nv: isNear ? 5 : 3, mat: primMat, ao: 0.84, uvScale: [4.0, 1.0], weights: () => [[BONE.TORSO, 0.65], [BONE.HEAD, 0.35]] });

      // 2) Sculpted silk cravat tucked cleanly inside the velvet collar V-opening (proud of shirtfront)
      superEllipsoid(mb, [0, YM(1.412), torsoFrontAt(0, YM(1.412))[2] - 0.015], 0.022, S(0.020), 0.015, 0.85, 0.9, {
        nu: isNear ? 10 : 6, nv: 4, mat: secMat, ao: 0.90, uvScale: [1.0, 0.8], weights: () => [[BONE.TORSO, 1]]
      });
      surface(mb, (u, v) => {
        const ang = lerp(-PI * 0.42, PI * 0.42, u);
        const y = lerp(YM(1.26), YM(1.405), v);
        const w = lerp(0.014, 0.024, v);
        const zBase = torsoFrontAt(0, y)[2] - 0.010;
        return [w * Math.sin(ang), y, zBase - 0.009 * Math.cos(ang)];
      }, {
        nu: 6, nv: 3, mat: secMat, ao: 0.92, uvScale: [1.0, 1.4], outAt: [0.5, 0.5, [0, 0, -1]], weights: () => [[BONE.TORSO, 1]]
      });

      // 3) Double-breasted velvet/brass coat buttons (3x2) proud of chest + silk lapels, bow-tie wings & watch chain
      if (isNear) {
        for (const by of [YM(1.13), YM(1.22), YM(1.31)]) {
          for (const side of [-1, 1]) {
            superEllipsoid(mb, [side * 0.056, by, torsoFrontAt(side * 0.056, by)[2] - 0.012], 0.009, 0.009, 0.004, 0.8, 1.0, {
              nu: 6, nv: 2, mat: goldMat, ao: 0.94, weights: () => [[BONE.TORSO, 1]]
            });
          }
        }
        // Silk-faced peak lapels, bow-tie wings & curved pocket-watch fob chain (strictly outside torsoFn)
        for (const side of [-1, 1]) {
          tubeSeg(mb, [side * 0.024, YM(1.25), torsoFrontAt(side * 0.024, YM(1.25))[2] - 0.014], [side * 0.066 * wFrac, YM(1.440), torsoFrontAt(side * 0.066 * wFrac, YM(1.440))[2] - 0.014], 0.008, 0.011, 4, 2, ironMat, 0.86, 0, () => [[BONE.TORSO, 1]], true);
          superEllipsoid(mb, [side * 0.025, YM(1.425), torsoFrontAt(side * 0.025, YM(1.425))[2] - 0.015], 0.017, 0.010, 0.006, 0.8, 0.9, {
            nu: 4, nv: 2, mat: accMat, ao: 0.94, rot: rotZ(side * -0.14), weights: () => [[BONE.TORSO, 1]]
          });
        }
        const pChain = [[-0.072, YM(1.095), -0.140], [-0.036, YM(1.072), -0.144], [0.0, YM(1.064), -0.145], [0.036, YM(1.070), -0.144], [0.072, YM(1.080), -0.140]];
        for (let ci = 0; ci < pChain.length - 1; ci++) {
          tubeSeg(mb, pChain[ci], pChain[ci + 1], 0.0038, 0.0038, 4, 1, goldMat, 0.96, 0, () => [[BONE.TORSO, 1]], ci === 0 || ci === pChain.length - 2);
        }
      }

      // 4) Continuous flared frock-coat skirt & back coat-tails with sculpted velvet tail pleats + 3D turned-under hem thickness!
      const tailFold = (u, v) => Math.sin(u * PI) * (1 - v) * (0.0065 * Math.sin(u * PI * 7.0) + 0.0035 * Math.cos(u * PI * 11.0));
      const tailSkirtFn = (u, v) => {
        const gap = lerp(0.55, 0.22, v);
        const th = PI * 0.5 + gap * 0.5 + (TAU - gap) * u; // th=PI/2 is -Z front!
        const y = lerp(S(0.56), S(0.98), v);
        const t = 1 - v;
        const tf = tailFold(u, v);
        const rx = lerp(0.154, 0.220, Math.pow(t, 0.85)) + tf;
        const rz = lerp(0.120, 0.180, Math.pow(t, 0.85)) + tf;
        return [rx * Math.cos(th), y, 0.010 * t - rz * Math.sin(th)];
      };
      surface(mb, tailSkirtFn, {
        nu: segHero, nv: isNear ? 7 : 3, mat: primMat,
        ao: (u, v) => clamp(0.70 + 0.22 * v + tailFold(u, v) * 15.0, 0.42, 0.98),
        uvScale: [4.5, 2.4],
        outAt: [0.5, 0.5, [0, 0, 1]],
        weights: (u, v) => [[BONE.CLOAK, 0.70 * (1 - v)], [BONE.PELVIS, 0.30 + 0.70 * v]]
      });
      if (isNear) {
        addTurnedHemLip(mb, (u) => tailSkirtFn(u, 0.0), {
          nu: segHero, thick: 0.0085, mat: primMat, outerAo: 0.68,
          weights: () => [[BONE.CLOAK, 0.70], [BONE.PELVIS, 0.30]]
        });
      }
    } else if (spec.style === 'waistcoat') {
      // Bookseller velvet-lapel coat skirt + crimson cravat + 3D turned-under hem thickness
      superEllipsoid(mb, [0, YM(1.408), torsoFrontAt(0, YM(1.408))[2] - 0.015], 0.025, S(0.020), 0.016, 0.85, 0.9, {
        nu: 8, nv: 3, mat: goldMat, ao: 0.90, uvScale: [1.0, 0.8], weights: () => [[BONE.TORSO, 1]]
      });
      const waistSkirtFn = (u, v) => {
        const gap = lerp(0.45, 0.18, v);
        const th = PI * 0.5 + gap * 0.5 + (TAU - gap) * u;
        const y = lerp(S(0.68), S(0.98), v);
        const t = 1 - v;
        const wf = 0.0052 * Math.sin(u * PI) * t * Math.sin(u * PI * 7.0);
        return [(lerp(0.156, 0.205, t) + wf) * Math.cos(th), y, -(lerp(0.120, 0.160, t) + wf) * Math.sin(th)];
      };
      surface(mb, waistSkirtFn, {
        nu: segHero, nv: isNear ? 6 : 3, mat: primMat, ao: 0.82, uvScale: [4.5, 2.0], outAt: [0.5, 0.5, [0, 0, 1]],
        weights: (u, v) => [[BONE.CLOAK, 0.5 * (1 - v)], [BONE.PELVIS, 0.5 + 0.5 * v]]
      });
      if (isNear) {
        addTurnedHemLip(mb, (u) => waistSkirtFn(u, 0.0), {
          nu: segHero, thick: 0.0080, mat: primMat, outerAo: 0.72,
          weights: () => [[BONE.CLOAK, 0.5], [BONE.PELVIS, 0.5]]
        });
      }
      if (isNear) {
        // Bookseller: tweed waistcoat lapels, brass buttons, curved pocket-watch chain & leather satchel strap
        for (const side of [-1, 1]) {
          tubeSeg(mb, [side * 0.024, YM(1.23), torsoFrontAt(side * 0.024, YM(1.23))[2] - 0.014], [side * 0.068 * wFrac, YM(1.436), torsoFrontAt(side * 0.068 * wFrac, YM(1.436))[2] - 0.014], 0.008, 0.010, 4, 2, secMat, 0.86, 0, () => [[BONE.TORSO, 1]], true);
        }
        for (const by of [YM(1.08), YM(1.17), YM(1.26)]) {
          superEllipsoid(mb, [0, by, torsoFrontAt(0, by)[2] - 0.012], 0.008, 0.008, 0.004, 0.8, 1.0, {
            nu: 4, nv: 2, mat: brassMat, ao: 0.94, weights: () => [[BONE.TORSO, 1]]
          });
        }
        const bChain = [[-0.075, YM(1.095), -0.140], [-0.038, YM(1.064), -0.145], [0.0, YM(1.052), -0.146], [0.038, YM(1.058), -0.145], [0.075, YM(1.072), -0.140]];
        for (let ci = 0; ci < bChain.length - 1; ci++) {
          tubeSeg(mb, bChain[ci], bChain[ci + 1], 0.0038, 0.0038, 4, 1, brassMat, 0.95, 0, () => [[BONE.TORSO, 1]], ci === 0 || ci === bChain.length - 2);
        }
        tubeSeg(mb, [-0.112 * wFrac, YM(1.404), -0.018], [0.155, S(0.98), -0.06], 0.012, 0.012, 4, 1, woodMat, 0.84, 0, () => [[BONE.TORSO, 0.7], [BONE.PELVIS, 0.3]], true);
      }
    } else if (spec.style === 'sailor_tunic') {
      // Gondolier crimson waist sash wrapped smoothly around waist + hanging tassel
      surface(mb, (u, v) => {
        const th = u * TAU, y = lerp(S(0.93), S(1.04), v);
        return [0.166 * Math.cos(th), y, -0.126 * Math.sin(th)];
      }, { nu: segHero, nv: 3, mat: accMat, ao: 0.92, uvScale: [4.0, 0.8], weights: () => [[BONE.PELVIS, 0.7], [BONE.TORSO, 0.3]] });
      tubeSeg(mb, [-0.145, S(0.96), -0.06], [-0.175, S(0.76), -0.05], 0.018, 0.024, 6, 3, accMat, 0.88, 0, () => [[BONE.PELVIS, 0.6], [BONE.CLOAK, 0.4]], true);
      // Crimson neckerchief knot seated cleanly at clavicle notch
      superEllipsoid(mb, [0, YM(1.422), torsoFrontAt(0, YM(1.422))[2] - 0.012], 0.042, S(0.024), 0.024, 0.8, 0.9, {
        nu: 10, nv: 4, mat: accMat, ao: 0.90, weights: () => [[BONE.TORSO, 1]]
      });
      if (isNear) {
        // Gondolier: brass waist buckle, navy collar ribbon & sash fringe knot (<= 100 tris)
        superEllipsoid(mb, [0, S(0.98), -0.130], 0.020, 0.016, 0.006, 0.7, 0.9, {
          nu: 4, nv: 2, mat: brassMat, ao: 0.95, weights: () => [[BONE.PELVIS, 0.8], [BONE.TORSO, 0.2]]
        });
        for (const side of [-1, 1]) {
          tubeSeg(mb, [side * 0.016, YM(1.365), torsoFrontAt(side * 0.016, YM(1.365))[2] - 0.010], [side * 0.072 * wFrac, YM(1.452), -0.036], 0.012, 0.013, 4, 2, primMat, 0.88, 0, () => [[BONE.TORSO, 1]], true);
          tubeSeg(mb, [side * 0.206, S(0.95), -0.105], [side * 0.212, S(0.93), -0.115], 0.036, 0.036, 5, 1, primMat, 0.88, 0, () => [[side < 0 ? BONE.ARM_L : BONE.ARM_R, 1]], false);
        }
      }
    } else if (spec.style === 'hooded_cloak' || spec.style === 'rain_cape' || spec.style === 'rain_cape_skirt') {
      // Ambient hooded rain cape / Keeper weathered greatcoat shoulder capelet: natural ~32-deg shoulder slope + rounded deltoid bell hang
      const capeMat = primMat;
      const CAPE_PROF = [
        [YM(1.065), 0.246 * wFrac + 0.010,  0.146 * wFrac + 0.014,  0.008,                        2.14],
        [YM(1.195), 0.232 * wFrac + 0.010,  0.136 * wFrac + 0.012,  0.004,                        2.12],
        [YM(1.328), 0.204 * wFrac + 0.008,  0.120 * wFrac + 0.010, -0.001,                        2.10],
        [YM(1.396), 0.148 * wFrac + 0.006,  0.102 * wFrac + 0.008,  lerp(-0.002, collarZc, 0.48), 2.04],
        [YM(1.456), Math.max(0.072, collarRootRx + 0.006), Math.max(0.066, collarRootRz + 0.006), collarZc, 2.00]
      ];
      const capeFold = (th, v) => {
        const t = 1 - v;
        return Math.pow(t, 0.85) * (0.0068 * Math.sin(th * 7.0 + 0.4 * t + idPhase) + 0.0036 * Math.sin(th * 12.0 - 1.1 * t) + 0.0020 * Math.cos(th * 4.0));
      };
      const capeSurfFn = (u, v) => {
        const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
        const r = crRow(CAPE_PROF, v);
        const y = r[0], a = r[1], b = r[2], zc = r[3], e = 2 / r[4];
        const ripple = capeFold(th, v);
        const pt = [(a + ripple) * spow(c, e), y, zc - (b + ripple) * spow(sn, e)];
        return v > 0.84 ? pushNeck(pt, 0.0050) : pt;
      };
      surface(mb, capeSurfFn, {
        nu: segHero, nv: isNear ? 8 : 3,
        mat: isOutdoor
          ? (u, v) => {
            const cf = capeFold(u * TAU, v);
            const shoulderCrown = smooth(0.42, 0.92, v);
            const ridgeWet = clamp(shoulderCrown * 0.74 + Math.max(0, cf * 95.0) * 0.46, 0, 0.96);
            const troughDark = clamp(Math.max(0, -cf * 105.0) * 0.68 + (1.0 - smooth(0.0, 0.25, v)) * 0.24, 0, 0.85);
            return ridgeWet >= troughDark
              ? lerpNpcMat(capeMat, primWetCrownMat, ridgeWet)
              : lerpNpcMat(capeMat, primDeepWetMat, troughDark);
          }
          : capeMat,
        ao: (u, v) => clamp(0.70 + 0.23 * v + capeFold(u * TAU, v) * (isOutdoor ? 18.0 : 14.0), 0.38, 0.99),
        uvScale: [5.0, 2.4],
        weights: (u, v) => [[BONE.TORSO, 0.78 + 0.22 * v], [BONE.CLOAK, 0.22 * (1 - v)]]
      });
      if (isNear) {
        addTurnedHemLip(mb, (u) => capeSurfFn(u, 0.0), {
          nu: segHero, thick: 0.008, mat: isOutdoor ? primDeepWetMat : capeMat, outerAo: 0.66,
          weights: () => [[BONE.TORSO, 0.78], [BONE.CLOAK, 0.22]]
        });
      }
      // 24-seg rolled warm muted linen/wool scarf wrap refitted to preset neck centerline
      surface(mb, (u, v) => {
        const th = u * TAU, y = lerp(YM(1.434), YM(1.492), v);
        const zcHere = env ? env.czAt(y) : collarZc;
        const roll = 0.0032 * Math.sin(v * PI) + 0.0012 * Math.sin(th * 5.0 + v * 4.0);
        const rx = Math.max(0.068, neckActualR + 0.012) + roll;
        const rz = Math.max(0.064, neckActualR + 0.010) + roll;
        return pushNeck([rx * Math.cos(th), y, zcHere - rz * Math.sin(th)], 0.0046);
      }, {
        nu: segHero, nv: isNear ? 5 : 2, mat: secMat, em: 0,
        ao: (u, v) => 0.54 + 0.24 * (1 - v) - 0.12 * Math.max(0, Math.sin(u * TAU)) * v,
        uvScale: [4.0, 0.9],
        weights: () => [[BONE.TORSO, 0.55], [BONE.HEAD, 0.45]]
      });
      if (spec.style === 'hooded_cloak' && isNear) {
        // Keeper: brass cloak clasp & chain, folded hood cowl lapels & belt pouch (<= 112 tris)
        for (const side of [-1, 1]) {
          superEllipsoid(mb, [side * 0.042, YM(1.416), torsoFrontAt(side * 0.042, YM(1.416))[2] - 0.016], 0.012, 0.012, 0.006, 0.85, 1.0, {
            nu: 4, nv: 2, mat: goldMat, ao: 0.94, weights: () => [[BONE.TORSO, 1]]
          });
          tubeSeg(mb, [side * 0.052 * wFrac, YM(1.22), torsoFrontAt(side * 0.052 * wFrac, YM(1.22))[2] - 0.018], [side * 0.076 * wFrac, YM(1.436), -0.068], 0.011, 0.013, 4, 2, primMat, 0.84, 0, () => [[BONE.TORSO, 1]], true);
        }
        const zClasp = torsoFrontAt(0, YM(1.416))[2] - 0.018;
        tubeSeg(mb, [-0.040, YM(1.416), zClasp], [0.040, YM(1.416), zClasp], 0.004, 0.004, 4, 1, goldMat, 0.95, 0, () => [[BONE.TORSO, 1]], true);
        superEllipsoid(mb, [0.142, S(0.94), -0.055], 0.026, 0.038, 0.020, 0.8, 0.9, {
          nu: 5, nv: 2, mat: woodMat, ao: 0.84, weights: () => [[BONE.PELVIS, 0.8], [BONE.TORSO, 0.2]]
        });
      }
      if ((spec.style === 'rain_cape' || spec.style === 'rain_cape_skirt') && isNear) {
        // Upgraded Noctavian Walking Citizens: upturned storm-collar lapels, double-breasted coat buttons & buckled waist belt!
        for (const side of [-1, 1]) {
          tubeSeg(mb, [side * 0.034, YM(1.20), torsoFrontAt(side * 0.034, YM(1.20))[2] - 0.016], [side * 0.072 * wFrac, YM(1.430), -0.078], 0.010, 0.012, 5, 2, secMat, 0.86, 0, () => [[BONE.TORSO, 1]], true);
          for (const by of [YM(1.05), YM(1.14), YM(1.23)]) {
            superEllipsoid(mb, [side * 0.046, by, torsoFrontAt(side * 0.046, by)[2] - 0.018], 0.0075, 0.0075, 0.004, 0.8, 1.0, {
              nu: 5, nv: 2, mat: brassMat, ao: 0.93, weights: () => [[BONE.TORSO, 1]]
            });
          }
        }
        surface(mb, (u, v) => {
          const th = u * TAU, y = lerp(S(0.955), S(0.992), v);
          return [0.158 * Math.cos(th), y, -0.124 * Math.sin(th)];
        }, { nu: 16, nv: 2, mat: leatherBeltMat, ao: 0.84, uvScale: [3.5, 0.4], weights: () => [[BONE.PELVIS, 0.7], [BONE.TORSO, 0.3]] });
        superEllipsoid(mb, [0, S(0.973), -0.129], 0.018, 0.014, 0.006, 0.5, 0.7, {
          nu: 5, nv: 2, mat: brassMat, ao: 0.95, weights: () => [[BONE.PELVIS, 0.8], [BONE.TORSO, 0.2]]
        });
      }
    } else if (spec.style === 'watch_captain') {
      // Gate Captain Lorenzo: Thick rolled crimson-piped guard collar centered on MakeHuman neck, smoothly draped ~32-deg storm shoulder-mantle (ZERO bat-wing spikes!), brass gorget, double-breasted navy frock-coat skirt!
      surface(mb, (u, v) => {
        const th = u * TAU, y = lerp(YM(1.440), YM(1.494), v);
        const zcHere = env ? env.czAt(y) : collarZc;
        const roll = 0.0030 * Math.sin(v * PI);
        const rx = Math.max(0.064, neckActualR + 0.007) + roll;
        const rz = Math.max(0.060, neckActualR + 0.005) + roll;
        return pushNeck([rx * Math.cos(th), y, zcHere - rz * Math.sin(th)], 0.0044);
      }, { nu: segHero, nv: isNear ? 5 : 2, mat: accMat, ao: (u, v) => 0.78 + 0.16 * Math.sin(v * PI), uvScale: [3.5, 0.8], weights: () => [[BONE.TORSO, 0.58], [BONE.HEAD, 0.42]] });
      // Watertight closed 360° storm shoulder-capelet: smooth ~32-deg trapezius slope curving around deltoid caps into steep gravity drape!
      const WATCH_CAPE_PROF = [
        [YM(1.182), 0.238 * wFrac,          0.136 * wFrac + 0.010,  0.004,                        2.12],
        [YM(1.258), 0.224 * wFrac,          0.128 * wFrac + 0.010,  0.001,                        2.12],
        [YM(1.336), 0.205 * wFrac,          0.118 * wFrac + 0.009, -0.002,                        2.10],
        [YM(1.398), 0.150 * wFrac + 0.006,  0.102 * wFrac + 0.008,  lerp(-0.002, collarZc, 0.48), 2.04],
        [YM(1.454), Math.max(0.070, collarRootRx + 0.004), Math.max(0.064, collarRootRz + 0.004), collarZc, 2.00]
      ];
      const capFold = (th, t, frontRise) => (1.0 - 0.55 * frontRise) * Math.pow(t, 0.85) * (
        0.0048 * Math.sin(th * 7.0 + 0.6) + 0.0026 * Math.cos(th * 11.0 - t * 1.4)
      );
      const watchCapeFn = (u, v) => {
        const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
        const frontRise = Math.pow(Math.max(0, sn), 1.5);
        // Front rises gently to YM(1.275) while sides/back drape down to YM(1.182)
        const vEff = lerp(0.32 * frontRise, 1.0, v);
        const r = crRow(WATCH_CAPE_PROF, vEff);
        const y = r[0], a = r[1], b = r[2], zc = r[3], e = 2 / r[4];
        const cf = capFold(th, 1 - vEff, frontRise);
        const pt = [(a + cf) * spow(c, e), y, zc - (b + cf) * spow(sn, e)];
        return vEff > 0.84 ? pushNeck(pt, 0.0048) : pt;
      };
      surface(mb, watchCapeFn, {
        nu: segHero, nv: isNear ? 8 : 3,
        mat: isOutdoor
          ? (u, v) => {
            const th = u * TAU, frontRise = Math.pow(Math.max(0, Math.sin(th)), 1.5);
            const cf = capFold(th, 1 - v, frontRise);
            const crownWet = clamp(smooth(0.40, 0.92, v) * 0.76 + Math.max(0, cf * 110.0) * 0.42, 0, 0.96);
            const troughDark = clamp(Math.max(0, -cf * 115.0) * 0.65, 0, 0.78);
            return crownWet >= troughDark
              ? lerpNpcMat(primMat, primWetCrownMat, crownWet)
              : lerpNpcMat(primMat, primDeepWetMat, troughDark);
          }
          : primMat,
        ao: (u, v) => {
          const th = u * TAU, frontRise = Math.pow(Math.max(0, Math.sin(th)), 1.5);
          return clamp(0.68 + 0.24 * v + capFold(th, 1 - v, frontRise) * 19.0, 0.40, 0.99);
        },
        uvScale: [4.5, 2.0],
        weights: (u, v) => [[BONE.TORSO, 0.86 + 0.14 * v], [BONE.CLOAK, 0.14 * (1 - v)]]
      });
      if (isNear) {
        addTurnedHemLip(mb, (u) => watchCapeFn(u, 0.0), {
          nu: segHero, thick: 0.0085, mat: primMat, outerAo: 0.68,
          weights: () => [[BONE.TORSO, 0.86], [BONE.CLOAK, 0.14]]
        });
      }
      // Closed 3D Engraved Crescent Brass Officer's Gorget suspended at upper chest (+8mm proud of front storm capelet!)
      for (let gi = -2; gi <= 2; gi++) {
        const gt = gi / 2;
        const gx = gt * 0.052;
        const gy = YM(1.352) + 0.017 * gt * gt;
        const gz = torsoFrontAt(gx, gy)[2] - 0.018;
        superEllipsoid(mb, [gx, gy, gz], 0.019, 0.016 - 0.004 * Math.abs(gt), 0.006, 0.75, 0.9, {
          nu: isNear ? 8 : 5, nv: 2, mat: goldMat, ao: 0.96, rot: rotY(-gt * 0.36), weights: () => [[BONE.TORSO, 1]]
        });
      }
      // Watertight closed 360° double-breasted military guard frock-coat skirt + turned-under 10mm wool hem thickness!
      const coatFold = (th, t) => Math.pow(t, 0.78) * (
        0.0068 * Math.sin(th * 8.0 + 0.35 * t) + 0.0036 * Math.sin(th * 13.0 - 1.1 * t) + 0.0022 * Math.cos(th * 4.0)
      );
      const watchSkirtFn = (u, v) => {
        const th = u * TAU;
        const y = lerp(S(0.57), S(0.98), v);
        const t = 1 - v;
        const pleat = coatFold(th, t);
        const rx = lerp(0.154, 0.212, Math.pow(t, 0.82)) + pleat;
        const rz = lerp(0.118, 0.165, Math.pow(t, 0.82)) + pleat;
        return [rx * Math.cos(th), y, 0.004 * t - rz * Math.sin(th)];
      };
      surface(mb, watchSkirtFn, {
        nu: segHero, nv: isNear ? 8 : 3,
        mat: isOutdoor
          ? (u, v) => {
            const cf = coatFold(u * TAU, 1 - v);
            const ridgeWet = clamp(Math.max(0, cf * 95.0) * 0.62 + smooth(0.55, 0.96, v) * 0.22, 0, 0.86);
            const troughDark = clamp(Math.max(0, -cf * 105.0) * 0.68 + (1.0 - smooth(0.0, 0.24, v)) * 0.34, 0, 0.86);
            return ridgeWet >= troughDark
              ? lerpNpcMat(primMat, primWetCrownMat, ridgeWet)
              : lerpNpcMat(primMat, primDeepWetMat, troughDark);
          }
          : primMat,
        ao: (u, v) => clamp(0.70 + 0.22 * v + coatFold(u * TAU, 1 - v) * 18.0, 0.38, 0.99),
        uvScale: [4.5, 2.4],
        weights: (u, v) => [[BONE.CLOAK, 0.55 * (1 - v)], [BONE.PELVIS, 0.45 + 0.55 * v]]
      });
      if (isNear) {
        addTurnedHemLip(mb, (u) => watchSkirtFn(u, 0.0), {
          nu: segHero, thick: 0.010, mat: primMat, outerAo: 0.68,
          weights: () => [[BONE.CLOAK, 0.55], [BONE.PELVIS, 0.45]]
        });
      }
      surface(mb, (u, v) => {
        const th = u * TAU, y = lerp(S(0.955), S(1.005), v);
        return [0.160 * Math.cos(th), y, -0.124 * Math.sin(th)];
      }, { nu: segHero, nv: 2, mat: leatherBeltMat, ao: 0.86, uvScale: [4.0, 0.5], weights: () => [[BONE.PELVIS, 0.7], [BONE.TORSO, 0.3]] });
      superEllipsoid(mb, [0, S(0.980), -0.130], 0.023, 0.018, 0.007, 0.45, 0.65, {
        nu: 6, nv: 2, mat: goldMat, ao: 0.96, weights: () => [[BONE.PELVIS, 0.8], [BONE.TORSO, 0.2]]
      });
      if (isNear) {
        for (const side of [-1, 1]) {
          for (const by of [YM(1.05), YM(1.13), YM(1.21)]) {
            superEllipsoid(mb, [side * 0.049, by, torsoFrontAt(side * 0.049, by)[2] - 0.008], 0.0085, 0.0085, 0.0045, 0.8, 1.0, {
              nu: 5, nv: 2, mat: goldMat, ao: 0.96, weights: () => [[BONE.TORSO, 1]]
            });
          }
        }
      }
    } else if (spec.style === 'artisan_smock') {
      // Mask-Artisan Sofia: Bodice-clearing proud linen sculptor's smock, tucked shoulder straps (ZERO cream notches above kerchief!) & 360° draped crimson silk neck-kerchief!
      const smockFold = (u, v) => {
        const edgeEnv = Math.sin(u * PI);
        const waistPinch = Math.exp(-Math.pow((v - 0.61) / 0.12, 2));
        const skirtHang = clamp((0.61 - v) / 0.61, 0, 1);
        return edgeEnv * (
          0.0046 * waistPinch * Math.sin(u * PI * 11.0 + 0.6) +
          0.0072 * Math.pow(skirtHang, 0.75) * (0.65 * Math.sin(u * PI * 7.0 - 0.4) + 0.35 * Math.cos(u * PI * 11.0 + v * 2.0))
        );
      };
      const smockSurfFn = (u, v) => {
        const ang = lerp(-PI * 0.38, PI * 0.38, u);
        const y = lerp(S(0.38), YM(1.292), v);
        const tSk = clamp((S(0.96) - y) / S(0.875), 0, 1);
        const edgeSeal = 0.003 + 0.014 * Math.pow(Math.sin(u * PI), 0.36);
        const fold = smockFold(u, v);
        if (y > S(0.96)) {
          // Sample actual torso profile at y so upper bib always sits +10..14mm proud of bodice with smooth stitched top hem!
          const rTor = crRow(TORSO_PROF, torsoVAtY(y));
          const rx = rTor[1] + edgeSeal * 0.85 + fold;
          const rz = rTor[2] - rTor[3] + 0.006 + edgeSeal * 0.95 + fold;
          return [rx * Math.sin(ang), y, -rz * Math.cos(ang)];
        }
        const rx = lerp(0.138, 0.238, Math.pow(tSk, 0.80)) + edgeSeal + fold;
        const rz = lerp(0.110, 0.238 * 0.90, Math.pow(tSk, 0.80)) + edgeSeal + fold;
        return [rx * Math.sin(ang), y, 0.006 * tSk - rz * Math.cos(ang)];
      };
      surface(mb, smockSurfFn, {
        nu: isNear ? 20 : 8, nv: isNear ? 11 : 3, mat: secMat,
        ao: (u, v) => clamp(0.86 + 0.08 * v + smockFold(u, v) * 15.0, 0.56, 0.98),
        uvScale: [3.4, 3.8], outAt: [0.5, 0.5, [0, 0, -1]],
        weights: (u, v, p) => p[1] > S(0.97) ? [[BONE.TORSO, 1]] : [[BONE.PELVIS, 0.55], [BONE.CLOAK, 0.45]]
      });
      if (isNear) {
        addTurnedHemLip(mb, (u) => smockSurfFn(u, 0.0), {
          nu: 18, thick: 0.008, mat: secMat, outerAo: 0.78,
          weights: () => [[BONE.PELVIS, 0.55], [BONE.CLOAK, 0.45]]
        });
      }
      // 360° draped crimson silk artisan neck-kerchief centered on Sofia's MakeHuman neck & sloping smoothly onto clavicle V-fold!
      surface(mb, (u, v) => {
        const th = u * TAU, sn = Math.sin(th);
        const frontV = Math.pow(Math.max(0, sn), 1.5);
        const yBot = lerp(YM(1.408), YM(1.352), frontV);
        const y = lerp(yBot, YM(1.478), v);
        const t = 1 - v;
        const zcTop = env ? env.czAt(YM(1.472)) : collarZc;
        const zc = lerp(zcTop, lerp(clavZc, -0.004, frontV), smooth(0.0, 0.65, t));
        const roll = 0.0028 * Math.sin(v * PI) + 0.0016 * Math.sin(th * 6.0 + v * 3.0) * t;
        const rxTop = Math.max(0.052, neckActualR + 0.005);
        const rzTop = Math.max(0.050, neckActualR + 0.004);
        const rxBot = lerp(0.104 * wFrac + 0.014, 0.080 * wFrac + 0.010, frontV);
        const rzBot = lerp(0.084 * wFrac + 0.008, 0.098 * wFrac + 0.016, frontV);
        const rx = lerp(rxTop, rxBot, Math.pow(t, 0.78)) + roll;
        const rz = lerp(rzTop, rzBot, Math.pow(t, 0.78)) + roll;
        const pt = [rx * Math.cos(th), y, zc - rz * Math.sin(th)];
        return y > YM(1.432) ? pushNeck(pt, 0.0042) : pt;
      }, {
        nu: segHero, nv: isNear ? 6 : 2, mat: accMat,
        ao: (u, v) => 0.68 + 0.24 * v - 0.10 * Math.max(0, Math.sin(u * TAU)) * (1 - v),
        uvScale: [3.5, 1.0],
        weights: (u, v) => [[BONE.TORSO, 0.62 + 0.18 * (1 - v)], [BONE.HEAD, 0.38 - 0.18 * (1 - v)]]
      });
      superEllipsoid(mb, [0, YM(1.372), torsoFrontAt(0, YM(1.372))[2] - 0.014], 0.017, S(0.014), 0.013, 0.8, 0.9, {
        nu: isNear ? 8 : 5, nv: 3, mat: accMat, ao: 0.88, weights: () => [[BONE.TORSO, 1]]
      });
      surface(mb, (u, v) => {
        const th = u * TAU, y = lerp(S(0.94), S(0.985), v);
        return [0.150 * Math.cos(th), y, -0.123 * Math.sin(th)];
      }, { nu: segHero, nv: 2, mat: leatherBeltMat, ao: 0.86, uvScale: [4.0, 0.5], weights: () => [[BONE.PELVIS, 0.7], [BONE.TORSO, 0.3]] });
      if (isNear) {
        // Linen smock straps routed flush along Sofia's outer sloped shoulders well below & outside her crimson silk kerchief!
        for (const side of [-1, 1]) {
          const pBib = [side * 0.078 * wFrac, YM(1.288), torsoFrontAt(side * 0.078 * wFrac, YM(1.288))[2] - 0.008];
          const pSh = [side * 0.106 * wFrac, YM(1.372), -0.006];
          const pBk = [side * 0.092 * wFrac, YM(1.285), 0.096 * wFrac];
          tubeSeg(mb, pBib, pSh, 0.0095, 0.0095, 5, 2, secMat, 0.88, 0, () => [[BONE.TORSO, 1]], true);
          tubeSeg(mb, pSh, pBk, 0.0095, 0.0095, 5, 2, secMat, 0.84, 0, () => [[BONE.TORSO, 1]], true);
        }
        // Leather hip tool-pouch with 2 fine brass sculpting files
        superEllipsoid(mb, [0.146, S(0.91), -0.048], 0.020, 0.038, 0.028, 0.7, 0.85, {
          nu: 6, nv: 3, mat: leatherBeltMat, ao: 0.84, weights: () => [[BONE.PELVIS, 0.8], [BONE.TORSO, 0.2]]
        });
        tubeSeg(mb, [0.150, S(0.94), -0.054], [0.156, S(1.01), -0.060], 0.0032, 0.0024, 4, 1, goldMat, 0.95, 0, () => [[BONE.PELVIS, 0.8], [BONE.TORSO, 0.2]], true);
        tubeSeg(mb, [0.150, S(0.94), -0.040], [0.154, S(1.00), -0.036], 0.0032, 0.0024, 4, 1, steelBladeMat, 0.92, 0, () => [[BONE.PELVIS, 0.8], [BONE.TORSO, 0.2]], true);
      }
    }

    // ------------------------------------------------------------------------
    // C. MAKEHUMAN CC0 REALISTIC HEAD/NECK/EYES/TEETH/BROWS + ALPHA HAIR CARDS
    //    & REFITTED HEADGEAR (with seamless procedural fallback if HUMAN_ASSETS absent)
    // ------------------------------------------------------------------------
    const hg = spec.headgear || 'hair';
    const isHooded = (hg === 'hood_veil' || hg === 'hood_cape');
    const isHatted = (hg === 'boater_hat' || hg === 'fedora' || hg === 'beret' || hg === 'cap' || hg === 'cap_glasses_mustache' || hg === 'shako_plume');
    const HY = (yOld) => S(yOld - 0.050);

    let effHeadY = HY(1.648);
    let effEyeY = HY(1.651);
    let effEyeZ = -0.0725;
    let effEyeSep = isFemale ? 0.056 : 0.059;
    let effHeadTopY = HY(1.758);
    let effHeadR = isFemale ? 0.075 : 0.079;
    let effChinY = HY(1.564);

    if (preset && pm && env && charMats) {
      effHeadY = pm.headY || effHeadY;
      effEyeY = pm.eyeY || effHeadY;
      effEyeZ = pm.eyeZ !== undefined ? pm.eyeZ : -0.074;
      effEyeSep = pm.eyeSep || effEyeSep;
      effHeadTopY = pm.headTopY || (effHeadY + 0.112);
      effHeadR = pm.headR || effHeadR;
      effChinY = pm.chinY || (effHeadY - 0.086);

      const isOpenVNeck = (spec.style === 'artisan_smock' || spec.style === 'sailor_tunic');
      const collarSeatY = isOpenVNeck ? YM(1.412) : YM(1.444);
      emitHumanPresetHeadAndNeck(mb, preset, env, charMats, collarSeatY, isOpenVNeck, isNear);

      const headCz = env.czAt(effHeadY);
      const HC = [0, effHeadY, headCz];
      const pushHead = (p, clr) => env.pushOut(p, clr !== undefined ? clr : 0.0042);

      // Compute chin jawOpen morph delta so goatee/chin-beard cards move 1:1 with speaking jaw!
      let chinJawDelta = [0, -0.018, 0.007];
      if (preset.morphs && preset.morphs.jawOpen && preset.morphs.jawOpen.idx) {
        const jIdx = preset.morphs.jawOpen.idx, jD = preset.morphs.jawOpen.dPos;
        let sumDy = 0, sumDz = 0, nJ = 0;
        for (let k = 0; k < jIdx.length; k++) {
          const vi = jIdx[k];
          if (Math.abs(preset.pos[vi * 3]) < 0.022 && preset.pos[vi * 3 + 1] < effChinY + 0.024) {
            sumDy += jD[k * 3 + 1];
            sumDz += jD[k * 3 + 2];
            nJ++;
          }
        }
        if (nJ > 0) chinJawDelta = [0, sumDy / nJ, sumDz / nJ];
      }

      // Layered 2048^2 Character Atlas Hair Cards (subMat 4 = CHAR_HAIR, u in [0..1], v = 1.00 root -> 0.75 wispy tip)
      if (hg !== 'tonsure_beard') {
        // Fitted scalp under-cap mapped into opaque upper root band of dense hair card slot 0 (prevents scalp peek!)
        surface(mb, (u, v) => {
          const th = u * TAU;
          const frontness = Math.sin(th);
          const vLow = frontness > 0
            ? lerp(0.46, 0.70, Math.pow(frontness, 0.80))
            : lerp(0.44, 0.16, Math.pow(-frontness, 0.75));
          const vTopCap = isHooded ? 0.86 : (isHatted ? 0.88 : 0.992);
          const vHead = lerp(vLow, vTopCap, v);
          const loft = (isHooded ? 0.0018 : (isHatted ? 0.0026 : 0.0038)) + 0.0008 * Math.sin(th * 12.0 + v * 3.0);
          return env.scalpPt(u, vHead, loft);
        }, {
          u0: -0.25, u1: 0.75,
          nu: isNear ? 24 : 10, nv: isNear ? 5 : 3, mat: charMats.hairRoot,
          ao: (u, v) => 0.42 + 0.34 * v,
          uv: (u, v) => [0.025 + 0.20 * ((u + 0.25) % 1.0), lerp(0.992, 0.885, 1.0 - v)],
          outAt: [0.75, 0.5, [0, 0.25, 1]],
          weights: () => [[BONE.HEAD, 1]]
        });

        if (isNear) {
          const isBunStyle = (hg === 'bun_glasses' || hg === 'veil_bun' || hg === 'brow_mask_bun');
          const isRomantic = (hg === 'dark_glasses');

          if (!isHatted && !isHooded) {
            const partU = 0.25 + (hByteA >= 0 ? 0.032 : -0.032);
            const crownAngles = [-0.24, -0.17, -0.10, -0.03, 0.04, 0.11, 0.17, 0.33, 0.39, 0.46, 0.53, 0.60, 0.67, 0.74];
            const bunY0 = lerp(effChinY, effHeadTopY, 0.48);
            const bunPos = pushHead([0, bunY0, env.czAt(bunY0) + effHeadR + 0.018], 0.014);
            for (let li = 0; li < crownAngles.length; li++) {
              const uEnd = crownAngles[li];
              const isBack = (uEnd < 0.02 || uEnd > 0.48);
              const uRoot = lerp(partU, uEnd, 0.22);
              const uMid = lerp(uRoot, uEnd, 0.56) + ((li % 2 === 0) ? 0.012 : -0.012);
              const layerLift = 0.0022 * (li % 3);
              const p0 = env.scalpPt(uRoot, 0.94, 0.0038 + layerLift * 0.5);
              const p1 = env.scalpPt(uMid, isBack ? 0.60 : 0.68, 0.0075 + layerLift);
              const p2 = isBunStyle
                ? [bunPos[0] + clamp(Math.cos(uEnd * TAU) * 0.034, -0.032, 0.032), bunPos[1] + ((li % 3) - 1) * 0.007, bunPos[2] - 0.004]
                : env.scalpPt(uEnd + (isBack ? 0.0 : (uEnd < 0.25 ? -0.03 : 0.03)), isBack ? (isRomantic ? 0.10 : 0.14) : 0.34, 0.0065 + layerLift * 0.7);
              const lMat = (li % 3 === 1) ? charMats.hairTip : charMats.hair;
              buildAtlasHairCard(mb, p0, p1, p2, HC, 0.018, isBunStyle ? 0.014 : 0.021, 0.0030, li % 3, 2, 5, lMat, 0.80 + 0.05 * (li % 3), isNear);
            }

            // Parted front hairline & temple waves (framing Sofia's, Clara's, Violetta's & Julian's faces!)
            for (const sx of [-1, 1]) {
              const uSide = sx > 0 ? 0.07 : 0.43;
              const uFront = sx > 0 ? 0.17 : 0.33;
              buildAtlasHairCard(
                mb,
                env.scalpPt(0.25 - sx * 0.02, 0.82, 0.0052),
                env.scalpPt(uFront, 0.70, 0.0088),
                env.scalpPt(uSide, isFemale ? 0.36 : 0.42, 0.0075),
                HC, 0.017, 0.019, 0.0028, 1, 2, 5, charMats.hairTip, 0.86, isNear
              );
              buildAtlasHairCard(
                mb,
                env.scalpPt(0.25 + sx * 0.03, 0.76, 0.0048),
                env.scalpPt(sx > 0 ? 0.13 : 0.37, 0.60, 0.0082),
                pushHead([sx * (effHeadR * 0.94), lerp(effChinY, effEyeY, 0.66), -0.010], 0.0055),
                HC, 0.014, 0.012, 0.0024, 2, 2, 4, charMats.hair, 0.82, isNear
              );
              buildAtlasHairCard(
                mb,
                env.scalpPt(sx > 0 ? 0.11 : 0.39, 0.62, 0.0055),
                pushHead([sx * (effHeadR * 0.95), effEyeY - 0.004, -0.022], 0.0050),
                pushHead([sx * (effHeadR * 0.90), lerp(effChinY, effEyeY, 0.36), isFemale ? -0.014 : 0.002], 0.0048),
                HC, 0.012, 0.009, 0.0020, 3, 2, 4, charMats.hairTip, 0.80, isNear
              );
            }
            if (isRomantic) {
              buildAtlasHairCard(
                mb,
                env.scalpPt(0.28, 0.86, 0.0055),
                pushHead([0.018, lerp(effEyeY, effHeadTopY, 0.56), effEyeZ - 0.010], 0.006),
                pushHead([0.050, effEyeY + 0.018, effEyeZ + 0.014], 0.006),
                HC, 0.015, 0.012, 0.0024, 2, 2, 4, charMats.hairTip, 0.86, isNear
              );
            }
          } else if (isHatted) {
            // Sideburn / temple & nape hair cards emerging cleanly beneath shako/hat brim!
            for (const sx of [-1, 1]) {
              buildAtlasHairCard(
                mb,
                env.scalpPt(sx > 0 ? 0.08 : 0.42, 0.66, 0.0040),
                env.scalpPt(sx > 0 ? 0.06 : 0.44, 0.50, 0.0055),
                pushHead([sx * (effHeadR * 0.92), lerp(effChinY, effEyeY, 0.52), -0.010], 0.0040),
                HC, 0.014, 0.010, 0.0020, 1, 2, 4, charMats.hair, 0.76, isNear
              );
              buildAtlasHairCard(
                mb,
                env.scalpPt(sx > 0 ? -0.04 : 0.54, 0.62, 0.0040),
                env.scalpPt(sx > 0 ? -0.06 : 0.56, 0.42, 0.0058),
                env.scalpPt(sx > 0 ? -0.08 : 0.58, 0.20, 0.0050),
                HC, 0.016, 0.012, 0.0022, 0, 2, 4, charMats.hairRoot, 0.70, isNear
              );
            }
            for (const uBack of [-0.22, -0.16, 0.66, 0.72]) {
              buildAtlasHairCard(
                mb,
                env.scalpPt(uBack, 0.56, 0.0040),
                env.scalpPt(uBack, 0.36, 0.0056),
                env.scalpPt(uBack, 0.16, 0.0048),
                HC, 0.017, 0.013, 0.0022, 1, 2, 4, charMats.hair, 0.68, isNear
              );
            }
          } else if (isHooded) {
            for (const sx of [-1, 1]) {
              buildAtlasHairCard(
                mb,
                env.scalpPt(0.25 - sx * 0.04, 0.78, 0.0042),
                env.scalpPt(sx > 0 ? 0.14 : 0.36, 0.64, 0.0062),
                pushHead([sx * (effHeadR * 0.88), lerp(effChinY, effEyeY, 0.64), -0.032], 0.0045),
                HC, 0.015, 0.011, 0.0022, 2, 2, 4, charMats.hairTip, 0.78, isNear
              );
            }
          }
        }
      } else {
        // Clerical tonsure silver-grey hair wreath + zucchetto skullcap fitted flush to Baldassare's MakeHuman cranium (ZERO ear-wings!)
        const templeCapX = Math.min(0.069, effHeadR * 0.80);
        const clampTonsureX = (pt, maxX) => (Math.abs(pt[0]) > maxX ? [Math.sign(pt[0]) * maxX, pt[1], pt[2]] : pt);
        // Fitted opaque silver-grey tonsure hair-band hugging upper temples (strictly above ears) & dipping down occiput behind ears
        surface(mb, (u, v) => {
          const th = u * TAU, sn = Math.sin(th);
          const vLow = sn > -0.22
            ? lerp(0.73, 0.81, clamp((sn + 0.22) / 0.78, 0, 1))
            : lerp(0.73, 0.30, Math.pow(clamp((-sn - 0.22) / 0.78, 0, 1), 0.85));
          const vHead = lerp(vLow, 0.82, v);
          const pt = env.scalpPt(u, vHead, 0.0014 + 0.0004 * Math.sin(th * 12.0));
          return clampTonsureX(pt, templeCapX);
        }, {
          u0: -0.25, u1: 0.75,
          nu: isNear ? 22 : 10, nv: isNear ? 4 : 2, mat: charMats.hairRoot,
          ao: (u, v) => 0.56 + 0.28 * v,
          uv: (u, v) => [0.025 + 0.20 * ((u + 0.25) % 1.0), lerp(0.992, 0.888, 1.0 - v)],
          outAt: [0.75, 0.5, [0, 0.25, 1]],
          weights: () => [[BONE.HEAD, 1]]
        });
        if (isNear) {
          // Slim upper-temple wisps tucked flush against temples well inside ear width!
          for (const sx of [-1, 1]) {
            const u0 = 0.25 - sx * 0.12, u1 = 0.25 - sx * 0.16, u2 = 0.25 - sx * 0.19;
            buildAtlasHairCard(
              mb,
              clampTonsureX(env.scalpPt(u0, 0.81, 0.0010), templeCapX - 0.004),
              clampTonsureX(env.scalpPt(u1, 0.76, 0.0012), templeCapX - 0.004),
              clampTonsureX(env.scalpPt(u2, 0.72, 0.0008), templeCapX - 0.005),
              HC, 0.0062, 0.0044, 0.0007, 1, 2, 4, charMats.hairTip, 0.82, isNear
            );
          }
          // Occiput & nape tonsure cards strictly behind both ears (th in [-142..-38 deg])
          const backUs = [-0.39, -0.34, -0.29, -0.25, -0.21, -0.16, -0.11];
          for (let ti = 0; ti < backUs.length; ti++) {
            const uT = backUs[ti];
            buildAtlasHairCard(
              mb,
              clampTonsureX(env.scalpPt(uT, 0.77, 0.0015), templeCapX - 0.004),
              clampTonsureX(env.scalpPt(uT, 0.56, 0.0018), templeCapX - 0.005),
              clampTonsureX(env.scalpPt(uT, 0.35, 0.0012), templeCapX - 0.006),
              HC, 0.0105, 0.0075, 0.0010, ti % 3, 2, 4, (ti % 2 === 0) ? charMats.hairTip : charMats.hair, 0.80, isNear
            );
          }
        }
        surface(mb, (u, v) => {
          const vHead = lerp(0.78, 0.995, v);
          return clampTonsureX(env.scalpPt(u, vHead, 0.0028 * Math.sin(v * PI * 0.85) + 0.0012), templeCapX + 0.0015);
        }, {
          u0: -0.25, u1: 0.75,
          nu: isNear ? 18 : 8, nv: 4, mat: primMat, ao: 0.86, uvScale: [2.2, 1.4],
          outAt: [0.75, 0.5, [0, 0.8, 0.4]], weights: () => [[BONE.HEAD, 1]]
        });
      }

      // Jaw-Synced Sculpted Alpha-Cutout Goatee/Chin-Beard & Mustaches (keeps lips & jaw speech clearly readable!)
      const mouthYEst = lerp(effChinY, effEyeY, 0.33);
      if (hg === 'tonsure_beard' || hg === 'loupe_beard') {
        const beardLen = hg === 'tonsure_beard' ? S(0.056) : S(0.042);
        const bAngles = isNear ? [-0.72, -0.42, -0.14, 0.14, 0.42, 0.72] : [-0.45, 0.0, 0.45];
        for (let bi = 0; bi < bAngles.length; bi++) {
          const ba = bAngles[bi];
          const uB = 0.25 - ba / TAU;
          const rootY = lerp(effChinY + 0.004, mouthYEst - 0.011, 0.35 * (1 - Math.abs(ba)));
          const r0 = pushHead([Math.sin(ba) * 0.036, rootY, -0.068], 0.0024);
          const r1 = [r0[0] * 0.92, r0[1] - beardLen * 0.48, r0[2] - 0.003];
          const r2 = [r0[0] * 0.62, r0[1] - beardLen * (1.0 - 0.18 * Math.abs(ba)), r0[2] + 0.006];
          buildAtlasHairCard(
            mb, r0, r1, r2, HC, 0.013, 0.009, 0.0022, (bi % 2) + 1, 2, isNear ? 4 : 2,
            (bi % 2 === 0) ? charMats.hairTip : charMats.hair, 0.82, isNear,
            chinJawDelta
          );
          void uB;
        }
      }
      if (hg === 'tonsure_beard' || hg === 'loupe_beard' || hg === 'cap_glasses_mustache' || hg === 'shako_plume') {
        const mSpan = hg === 'shako_plume' ? 0.027 : 0.024;
        const mY = mouthYEst + 0.0095;
        for (const sx of [-1, 1]) {
          const m0 = pushHead([sx * 0.002, mY + 0.001, effEyeZ - 0.014], 0.0022);
          const m1 = pushHead([sx * (mSpan * 0.55), mY, effEyeZ - 0.012], 0.0024);
          const m2 = pushHead([sx * mSpan, mY - 0.0055, effEyeZ - 0.002], 0.0022);
          buildAtlasHairCard(mb, m0, m1, m2, HC, 0.0052, 0.0034, 0.0016, 1, 2, 3, charMats.hair, 0.84, isNear);
        }
      }

      // Chignon Bun & Mourning Veil refitted to MakeHuman occiput (centered on env.czAt, UVs inside dense hair-card root [0.03..0.22, 0.89..0.99]!)
      if (hg === 'bun_glasses' || hg === 'veil_bun' || hg === 'brow_mask_bun') {
        const bunY = lerp(effChinY, effHeadTopY, 0.48);
        const bunC = pushHead([0, bunY, env.czAt(bunY) + effHeadR + 0.022], 0.018);
        surface(mb, (u, v) => {
          const th = u * TAU, ph = -PI * 0.5 + PI * v;
          const cp = Math.cos(ph), sp = Math.sin(ph);
          return [
            bunC[0] + 0.030 * spow(cp, 0.9) * spow(Math.cos(th), 0.95),
            bunC[1] + 0.030 * spow(sp, 0.9),
            bunC[2] + 0.025 * spow(cp, 0.9) * spow(Math.sin(th), 0.95)
          ];
        }, {
          nu: isNear ? 12 : 6, nv: 4, mat: charMats.hairRoot, ao: 0.72,
          uv: (u, v) => [0.03 + 0.19 * u, lerp(0.992, 0.890, v)],
          weights: () => [[BONE.HEAD, 1]]
        });
        if (isNear) {
          for (let ci = 0; ci < 2; ci++) {
            const ang0 = ci * PI;
            buildAtlasHairCard(
              mb,
              [bunC[0] + 0.026 * Math.cos(ang0), bunC[1] + 0.026 * Math.sin(ang0), bunC[2] - 0.002],
              [bunC[0] - 0.028 * Math.sin(ang0), bunC[1] + 0.028 * Math.cos(ang0), bunC[2] + 0.018],
              [bunC[0] - 0.024 * Math.cos(ang0), bunC[1] - 0.024 * Math.sin(ang0), bunC[2]],
              bunC, 0.013, 0.010, 0.0026, ci, 2, 4, ci === 0 ? charMats.hairTip : charMats.hair, 0.84, isNear
            );
          }
        }
        if (hg === 'brow_mask_bun' && isNear) {
          tubeSeg(mb, [bunC[0] - 0.040, bunC[1] + 0.015, bunC[2] + 0.004], [bunC[0] + 0.042, bunC[1] - 0.015, bunC[2] + 0.010], 0.0022, 0.0016, 4, 1, goldMat, 0.96, 0, () => [[BONE.HEAD, 1]], true);
          tubeSeg(mb, [bunC[0] + 0.040, bunC[1] + 0.016, bunC[2] + 0.006], [bunC[0] - 0.040, bunC[1] - 0.015, bunC[2] + 0.008], 0.0022, 0.0016, 4, 1, goldMat, 0.96, 0, () => [[BONE.HEAD, 1]], true);
        }
      }
      if (hg === 'veil_bun') {
        surface(mb, (u, v) => {
          const ang = lerp(-PI * 0.45, PI * 0.45, u);
          const y = lerp(YM(1.44), effHeadTopY - 0.008, v);
          const pleat = 0.0045 * (1 - v) * Math.sin(u * PI * 7.0);
          const rx = lerp(0.110, effHeadR * 0.90, v) + pleat;
          const rz = lerp(0.122, effHeadR * 1.04, v) + pleat;
          return pushHead([rx * Math.sin(ang), y, 0.014 + rz * Math.cos(ang)], 0.0065);
        }, {
          nu: isNear ? 14 : 6, nv: 5, mat: ironMat, ao: (u, v) => 0.66 + 0.16 * v,
          outAt: [0.5, 0.5, [0, 0, 1]], weights: (u, v) => [[BONE.HEAD, 0.5 + 0.5 * v], [BONE.TORSO, 0.5 * (1 - v)]]
        });
      }

      // Wire-Rim Round Spectacles & Watchmaker Brass Loupe centered directly on MakeHuman eyeY / eyeZ / eyeSep!
      if (hg === 'bun_glasses' || hg === 'cap_glasses_mustache' || hg === 'dark_glasses' || hg === 'loupe_beard') {
        const frameMat = brassMat;
        const smokeLensMat = mb.mat(4, 0.08, 0.10, 0.20);
        const frontFacePt = pushHead([0, effEyeY, effEyeZ - 0.014], 0.0065);
        const lz = Math.min(effEyeZ - 0.015, frontFacePt[2] - 0.003);
        const R = 0.0148, rTube = 0.0017;
        for (const sx of [-1, 1]) {
          const lx = sx * (effEyeSep * 0.5), ly = effEyeY;
          surface(mb, (u, v) => {
            const a = u * TAU, b = v * TAU;
            return [lx + (R + rTube * Math.cos(b)) * Math.cos(a), ly + (R + rTube * Math.cos(b)) * Math.sin(a), lz + rTube * Math.sin(b)];
          }, { nu: isNear ? 16 : 8, nv: isNear ? 6 : 4, wrapV: true, mat: frameMat, ao: 0.96, weights: () => [[BONE.HEAD, 1]] });

          if (hg === 'dark_glasses') {
            superEllipsoid(mb, [lx, ly, lz + 0.0005], 0.0134, 0.0134, 0.0010, 0.9, 1.0, {
              nu: isNear ? 10 : 6, nv: 3, mat: smokeLensMat, ao: 0.92, weights: () => [[BONE.HEAD, 1]]
            });
          }
          if (isNear) {
            const hinge = [lx + sx * (R + 0.0008), ly + 0.001, lz];
            const midT = pushHead([sx * (effHeadR * 0.95), ly + 0.003, -0.022], 0.0030);
            const earTop = pushHead([sx * (effHeadR * 0.97), ly + 0.002, 0.008], 0.0030);
            const earTip = pushHead([sx * (effHeadR * 0.95), ly - 0.013, 0.022], 0.0030);
            tubeSeg(mb, hinge, midT, 0.0014, 0.0013, 4, 1, frameMat, 0.92, 0, () => [[BONE.HEAD, 1]], false);
            tubeSeg(mb, midT, earTop, 0.0013, 0.0013, 4, 1, frameMat, 0.90, 0, () => [[BONE.HEAD, 1]], false);
            tubeSeg(mb, earTop, earTip, 0.0013, 0.0011, 4, 1, frameMat, 0.88, 0, () => [[BONE.HEAD, 1]], true);
          }
        }
        tubeSeg(mb, [-(effEyeSep * 0.5 - R), effEyeY + 0.001, lz], [0.0, effEyeY + 0.005, lz - 0.002], 0.0015, 0.0015, 4, 1, frameMat, 0.95, 0, () => [[BONE.HEAD, 1]], false);
        tubeSeg(mb, [0.0, effEyeY + 0.005, lz - 0.002], [effEyeSep * 0.5 - R, effEyeY + 0.001, lz], 0.0015, 0.0015, 4, 1, frameMat, 0.95, 0, () => [[BONE.HEAD, 1]], false);
        if (hg === 'loupe_beard') {
          tubeSeg(mb, [effEyeSep * 0.5, effEyeY, lz], [effEyeSep * 0.5, effEyeY, lz - 0.022], 0.0125, 0.014, isNear ? 12 : 6, 2, brassMat, 0.94, 0, () => [[BONE.HEAD, 1]], true);
        }
      }

      // Hats, Berets, Caps, Hoods, Lorenzo's Shako & Sofia's Colombina Brow-Mask centered on MakeHuman cranium czAt(hatSeatY)!
      const hatSeatY = lerp(effEyeY, effHeadTopY, 0.52);
      const hatCz = env.czAt(hatSeatY);
      const crownR = Math.max(0.088, effHeadR * 1.07);
      if (hg === 'boater_hat' || hg === 'fedora') {
        const hatMat = hg === 'boater_hat' ? secMat : primMat;
        const bandMat = hg === 'boater_hat' ? accMat : secMat;
        const brimR = hg === 'boater_hat' ? (crownR + 0.082) : (crownR + 0.066);
        const HAT = hg === 'boater_hat' ? [
          [crownR - 0.008, -0.002], [brimR, -0.002], [brimR + 0.001, 0.006], [crownR + 0.002, 0.008],
          [crownR, 0.074], [crownR - 0.005, 0.078], [0.0, 0.078]
        ] : [
          [crownR - 0.008, -0.002], [brimR, -0.006], [brimR + 0.001, 0.004], [crownR + 0.002, 0.010],
          [crownR - 0.002, 0.090], [crownR * 0.74, 0.106], [0.0, 0.098]
        ];
        const HB = [0, hatSeatY + 0.004, hatCz];
        surface(mb, (u, v) => {
          const pr = crRow(HAT, v);
          const r = pr[0], y = pr[1];
          const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
          const x = r * c, z = -r * sn * 1.16;
          let dy = 0;
          if (hg === 'fedora') {
            const bw = smooth(crownR + 0.006, brimR, r);
            dy += bw * (0.015 * c * c - 0.008 * Math.max(0, sn));
            dy -= 0.013 * Math.exp(-Math.pow(x / 0.026, 2)) * smooth(0.078, 0.106, y);
          }
          return pushHead([HB[0] + x, HB[1] + y + dy, HB[2] + z], 0.0032);
        }, {
          nu: segHero, nv: isNear ? 9 : 5,
          mat: (isOutdoor && hg === 'fedora')
            ? (u, v) => {
              const pr = crRow(HAT, v);
              if (pr[1] < 0.004 && pr[0] > crownR - 0.002) return primDeepWetMat;
              return lerpNpcMat(hatMat, primWetCrownMat, smooth(0.008, 0.095, pr[1]) * 0.72 + 0.16);
            }
            : hatMat,
          ao: (u, v) => {
            const pr = crRow(HAT, v);
            return (pr[1] < 0.004 && pr[0] > crownR - 0.002) ? 0.34 : 0.88;
          },
          uvScale: [4.0, 2.4], outAt: [0.0, 0.65, [1, 0, 0]], weights: () => [[BONE.HEAD, 1]]
        });
        surface(mb, (u, v) => {
          const y = lerp(0.010, 0.030, v);
          const r = crownR + 0.002 + ((v <= 0.05 || v >= 0.95) ? -0.0005 : 0.0018);
          const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
          return pushHead([HB[0] + r * c, HB[1] + y, HB[2] - r * sn * 1.16], 0.0042);
        }, {
          nu: segHero, nv: 3, mat: bandMat, ao: 0.88, uvScale: [4.0, 0.5],
          outAt: [0.0, 0.5, [1, 0, 0]], weights: () => [[BONE.HEAD, 1]]
        });
      } else if (hg === 'beret' || hg === 'cap' || hg === 'cap_glasses_mustache') {
        const capMat = primMat;
        const cBaseR = Math.max(0.086, crownR - 0.001);
        surface(mb, (u, v) => {
          const th = u * TAU, t = v;
          const r = lerp(cBaseR, 0.016, Math.pow(t, 1.4)) + 0.020 * Math.sin(t * PI) + 0.0022 * Math.sin(th * 6.0) * (1 - t);
          const y = hatSeatY - 0.004 + lerp(0.0, 0.082, t);
          return pushHead([r * Math.cos(th) + (hg === 'beret' ? 0.014 : 0), y, hatCz + 0.004 - r * 1.16 * Math.sin(th)], 0.0036);
        }, {
          nu: segHero, nv: isNear ? 6 : 3,
          mat: isOutdoor ? (u, v) => lerpNpcMat(capMat, primWetCrownMat, smooth(0.15, 0.88, v) * 0.76) : capMat,
          ao: 0.86, uvScale: [3.0, 1.8],
          outAt: [0.0, 0.5, [1, 0.5, 0]], weights: () => [[BONE.HEAD, 1]]
        });
        if (hg === 'cap' || hg === 'cap_glasses_mustache') {
          surface(mb, (u, v) => {
            const ang = lerp(-PI * 0.42, PI * 0.42, u);
            const r = lerp(cBaseR * 0.90, cBaseR + 0.044, v);
            return pushHead([r * Math.sin(ang), hatSeatY - 0.003 - 0.016 * v, hatCz - r * 1.12 * Math.cos(ang)], 0.0036);
          }, {
            nu: isNear ? 10 : 5, nv: 2, mat: capMat, ao: 0.72, uvScale: [1.5, 0.8],
            outAt: [0.5, 0.5, [0, 1, -0.4]], weights: () => [[BONE.HEAD, 1]]
          });
        }
      } else if (hg === 'hood_veil' || hg === 'hood_cape') {
        const hoodTopY = effHeadTopY + 0.036;
        const evalHoodPoint = (u, v, inset) => {
          const halfGap = 0.52 * (1.0 - smooth(0.50, 0.72, v));
          const th = (PI * 0.5 + halfGap) + u * (TAU - 2.0 * halfGap);
          const domeT = clamp((v - 0.70) / 0.30, 0, 1);
          const domeCap = Math.cos(domeT * PI * 0.50);
          const hoodFold = 0.0036 * (1 - domeT) * Math.sin(th * 5.0 + v * 3.0);
          const baseRx = (lerp(0.120, Math.max(0.098, crownR + 0.012), smooth(0.0, 0.70, v)) + hoodFold) * domeCap;
          const baseRz = (lerp(0.118, Math.max(0.114, crownR + 0.026), smooth(0.0, 0.70, v)) + hoodFold) * domeCap;
          const rx = Math.max(0.002, baseRx - inset);
          const rz = Math.max(0.002, baseRz - inset);
          const browLift = 0.009 * Math.max(0, Math.sin(th)) * smooth(0.45, 0.72, v) * (1.0 - domeT);
          const y = lerp(YM(1.430), hoodTopY, Math.pow(v, 0.88)) + browLift - inset * 0.6;
          const zCenter = env.czAt(y) + lerp(0.012, 0.024, Math.pow(v, 1.2));
          const rawP = [rx * Math.cos(th), y, zCenter - rz * Math.sin(th)];
          return inset === 0 ? pushHead(rawP, 0.0085) : pushHead(rawP, 0.0030);
        };
        surface(mb, (u, v) => evalHoodPoint(u, v, 0.0), {
          nu: segHero, nv: isNear ? 9 : 5,
          mat: isOutdoor ? (u, v) => lerpNpcMat(primMat, primWetCrownMat, smooth(0.35, 0.95, v) * 0.80) : primMat,
          ao: (u, v) => 0.66 + 0.27 * v, uvScale: [4.0, 3.0],
          outAt: [0.5, 0.45, [0, 0.2, 1]],
          weights: (u, v) => [[BONE.HEAD, 0.32 + 0.68 * smooth(0.0, 0.45, v)], [BONE.TORSO, 0.68 * (1 - smooth(0.0, 0.45, v))]]
        });
        if (isNear) {
          surface(mb, (u, v) => evalHoodPoint(u, v, 0.0055), {
            nu: 16, nv: 6, v0: 0.02, v1: 0.82, mat: isOutdoor ? primDeepWetMat : primMat,
            ao: 0.24, uvScale: [3.0, 2.2],
            outAt: [0.5, 0.40, [0, -0.1, -1]],
            weights: (u, v) => [[BONE.HEAD, 0.32 + 0.68 * smooth(0.0, 0.45, v)], [BONE.TORSO, 0.68 * (1 - smooth(0.0, 0.45, v))]]
          });
        }
      } else if (hg === 'shako_plume') {
        // Gate Captain Lorenzo: Closed 360° dark-navy Noctavian watchman shako centered on Lorenzo's MakeHuman cranium (<2.38m porch ceiling!)
        const sR = Math.max(0.090, crownR + 0.001);
        const SHAKO = [
          [sR - 0.007, -0.002], [sR + 0.029, -0.004], [sR + 0.030, 0.004], [sR, 0.008],
          [sR + 0.005, 0.068], [sR + 0.010, 0.106], [sR + 0.006, 0.112], [0.0, 0.110]
        ];
        const SB = [0, hatSeatY - 0.002, hatCz];
        surface(mb, (u, v) => {
          const pr = crRow(SHAKO, v);
          const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
          const visorExt = Math.max(0, pr[0] - sR) * (0.20 + 0.80 * Math.pow(Math.max(0, sn), 1.35));
          const rEff = Math.min(pr[0], sR) + visorExt;
          const visorDip = -0.013 * smooth(sR + 0.003, sR + 0.029, rEff) * Math.max(0, sn);
          return pushHead([SB[0] + rEff * c, SB[1] + pr[1] + visorDip, SB[2] - rEff * 1.18 * sn], 0.0034);
        }, {
          nu: segHero, nv: isNear ? 9 : 5,
          mat: isOutdoor ? (u, v) => (v < 0.25 ? primDeepWetMat : lerpNpcMat(primMat, primWetCrownMat, smooth(0.45, 0.96, v) * 0.72)) : primMat,
          ao: (u, v) => (v < 0.25 ? 0.40 : 0.88), uvScale: [3.5, 2.0],
          outAt: [0.0, 0.65, [1, 0, 0]], weights: () => [[BONE.HEAD, 1]]
        });
        surface(mb, (u, v) => {
          const th = u * TAU, y = SB[1] + lerp(0.008, 0.027, v);
          return pushHead([(sR + 0.002) * Math.cos(th), y, SB[2] - (sR + 0.002) * 1.18 * Math.sin(th)], 0.0045);
        }, { nu: segHero, nv: 2, mat: accMat, ao: 0.90, uvScale: [3.5, 0.4], weights: () => [[BONE.HEAD, 1]] });
        superEllipsoid(mb, [0, SB[1] + 0.060, SB[2] - (sR * 1.18 + 0.006)], 0.020, 0.022, 0.0075, 0.75, 0.9, {
          nu: isNear ? 10 : 6, nv: 3, mat: goldMat, ao: 0.96, weights: () => [[BONE.HEAD, 1]]
        });
        const p0 = [-(sR - 0.003), SB[1] + 0.072, SB[2] - 0.014];
        const p1 = [-(sR + 0.011), SB[1] + 0.160, SB[2] + 0.012];
        const p2 = [-(sR + 0.003), SB[1] + 0.212, SB[2] + 0.048];
        tubeSeg(mb, p0, p1, 0.011, 0.016, isNear ? 8 : 5, 3, accMat, 0.90, 0, () => [[BONE.HEAD, 1]], true);
        tubeSeg(mb, p1, p2, 0.015, 0.006, isNear ? 8 : 5, 3, accMat, 0.92, 0, () => [[BONE.HEAD, 1]], true);
      } else if (hg === 'brow_mask_bun') {
        // Mask-Artisan Sofia: Tilted gilded Colombina half-mask perched cleanly above her MakeHuman brow & parted auburn hair waves!
        const mBotY = lerp(effEyeY, effHeadTopY, 0.48);
        const mTopY = lerp(effEyeY, effHeadTopY, 0.88);
        surface(mb, (u, v) => {
          const ang = lerp(-PI * 0.28, PI * 0.34, u);
          const tiltY = 0.011 * (u - 0.45);
          const y = lerp(mBotY, mTopY, v) + tiltY;
          const browWave = 0.007 * Math.cos((ang - 0.08) * 3.8) * Math.sin(v * PI);
          const nosePeak = 0.009 * Math.exp(-Math.pow((ang - 0.06) / 0.16, 2)) * (1 - v);
          const edgeSeal = 0.002 + 0.007 * Math.pow(Math.sin(u * PI), 0.4);
          const rx = effHeadR * 0.92 + edgeSeal, rz = effHeadR * 1.12 + edgeSeal + nosePeak;
          return pushHead([rx * Math.sin(ang), y + browWave, hatCz - rz * Math.cos(ang)], 0.0075);
        }, {
          nu: isNear ? 16 : 8, nv: isNear ? 5 : 3,
          mat: (u, v) => (v > 0.82 || v < 0.14 ? goldMat : ivoryMaskMat),
          ao: (u, v) => 0.84 + 0.14 * v, uvScale: [1.4, 0.8],
          outAt: [0.5, 0.5, [0, 0.3, -1]], weights: () => [[BONE.HEAD, 1]]
        });
        for (const sx of [-1, 1]) {
          const eyeHoleP = pushHead([0.004 + sx * 0.023, lerp(mBotY, mTopY, 0.48) + sx * 0.003, hatCz - (effHeadR * 1.15)], 0.0085);
          superEllipsoid(mb, eyeHoleP, 0.0115, 0.0062, 0.0045, 0.85, 0.95, {
            nu: isNear ? 8 : 5, nv: 2, mat: darkSocketMat, ao: 0.28, rot: rotZ(sx * -0.16 + 0.12), weights: () => [[BONE.HEAD, 1]]
          });
        }
      }
    } else {
    const asymBrowY = hByteA * 0.0026;
    const asymNoseX = hByteB * 0.0020;
    const asymMouthY = hByteC * 0.0022;
    const asymCheek = -hByteA * 0.0016;

    // Tapered elliptical trapezius-to-neck column (procedural fallback when HUMAN_ASSETS absent)
    surface(mb, (u, v) => {
      const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
      const y = lerp(S(1.425), S(1.548), v);
      const trapFlare = Math.pow(1.0 - smooth(0.0, 0.48, v), 1.45);
      const rxBase = (isFemale ? lerp(0.042, 0.038, v) : lerp(0.047, 0.043, v)) + (isFemale ? 0.026 : 0.031) * trapFlare;
      const rzBase = (isFemale ? lerp(0.041, 0.038, v) : lerp(0.045, 0.042, v)) + (isFemale ? 0.017 : 0.020) * trapFlare;
      // Sternocleidomastoid V-chords & suprasternal throat hollow
      const scm = 0.0018 * Math.exp(-Math.pow((Math.abs(c) - (0.28 + 0.34 * v)) / 0.18, 2)) * Math.max(0, sn);
      const notch = -0.0022 * Math.exp(-Math.pow(c / 0.18, 2) - Math.pow((v - 0.18) / 0.16, 2)) * Math.max(0, sn);
      const larynx = (!isFemale ? 0.0016 : 0.0004) * Math.exp(-Math.pow(c / 0.20, 2) - Math.pow((v - 0.56) / 0.16, 2)) * Math.max(0, sn);
      const dN = scm + notch + larynx;
      return [(rxBase + dN) * c, y, 0.005 - (rzBase + dN) * sn];
    }, {
      u0: -0.25, u1: 0.75,
      nu: segHead, nv: isNear ? 7 : 2, mat: skinMat,
      uvScale: [2.8, 1.2],
      ao: (u, v) => {
        const frontChin = smooth(-0.2, 0.75, Math.sin(u * TAU));
        const subChin = smooth(0.55, 0.98, v) * (0.24 + 0.20 * frontChin);
        return clamp(0.66 + 0.26 * smooth(0.0, 0.72, v) - 0.08 * Math.max(0, Math.sin(u * TAU)) * (1 - v) - subChin, 0.32, 1.0);
      },
      weights: (u, v) => [[BONE.TORSO, 1 - smooth(0.22, 0.82, v)], [BONE.HEAD, smooth(0.22, 0.82, v)]]
    });

    // True 1:7.5 adult human head seated cleanly on tapered neck (HC.y = HY(1.648) = S(1.598))
    const HC = [0, HY(1.648), 0.005];
    const headPoint = (u, v) => {
      const vFloor = v < 0.24 ? lerp(0.18, 0.24, clamp((v - 0.04) / 0.20, 0, 1)) : v;
      const underChin = smooth(0.25, 0.04, v);
      const th = u * TAU, ph = -PI * 0.5 + PI * vFloor;
      const cp = Math.cos(ph), sp = Math.sin(ph);
      const X = cp * Math.cos(th), Y = sp, F = cp * Math.sin(th); // F = +1 is front (-Z)!
      const jawT = smooth(0.04, -0.68, Y);
      // Smooth oval mandibular taper (softens jaw-to-chin & cheek-to-jaw transition!)
      const mandScale = isFemale ? lerp(1.0, 0.82, Math.pow(jawT, 1.15)) : lerp(1.0, 0.88, Math.pow(jawT, 1.15));
      const back = smooth(0.15, -0.35, F), front = smooth(-0.1, 0.4, F);
      const rx = ((isFemale ? 0.0640 : 0.0680) + asymCheek * X * smooth(0.0, 0.7, F)) * mandScale * (1 - 0.34 * underChin);
      const ry = S(0.098);
      const rz = (isFemale ? 0.0830 : 0.0850) * (1 + 0.065 * back * smooth(-0.4, 0.4, Y) - 0.025 * front * jawT) * (1 - 0.28 * underChin);
      const aX = Math.abs(X);
      const nx = X - (asymNoseX / 0.068) * smooth(-0.35, 0.25, Y);
      const aNx = Math.abs(nx);
      const browY = Y - (asymBrowY / 0.098) * clamp(X * 2.2, -1, 1);
      const mouthY = Y - (asymMouthY / 0.098) * clamp(X * 2.6, -1, 1);
      const f2 = smooth(0.54, 0.94, F);

      // Separate pure forward (-Z) soft-tissue projection (dFwd: nose, perioral barrel, lips, chin — ZERO lateral pinching!)
      // from broad radial skull/cheek/ear sculpt (dRad)
      let dFwd = 0;
      let dRad = 0;

      // 1) Soft nasomaxillary slope + nasal bridge, rounded tip & alar wings (wider Gaussians blend smoothly into cheeks & philtrum!)
      dFwd += 0.0155 * Math.exp(-Math.pow(nx / 0.145, 2) - Math.pow((Y + 0.085) / 0.215, 2)) * f2;
      dFwd += 0.0052 * Math.exp(-Math.pow(nx / 0.240, 2) - Math.pow((Y + 0.140) / 0.185, 2)) * smooth(0.38, 0.86, F); // soft nasomaxillary cheek cushion
      dFwd += 0.0096 * Math.exp(-Math.pow(nx / 0.135, 2) - Math.pow((Y + 0.258) / 0.092, 2)) * f2;
      dFwd += 0.0052 * Math.exp(-Math.pow((aNx - 0.132) / 0.072, 2) - Math.pow((Y + 0.286) / 0.064, 2)) * f2;
      dFwd -= 0.0024 * Math.exp(-Math.pow((aNx - 0.074) / 0.055, 2) - Math.pow((Y + 0.326) / 0.044, 2)) * f2;

      // 2) Supraorbital brow ridge & smooth orbital eye sockets
      dFwd += (isElder ? 0.0088 : (isFemale ? 0.0056 : 0.0078)) * Math.exp(-Math.pow((browY - 0.205) / 0.096, 2)) * smooth(0.42, 0.88, F);
      dFwd -= (isElder ? 0.0024 : 0.0014) * Math.exp(-Math.pow(X / 0.068, 2) - Math.pow((browY - 0.195) / 0.085, 2)) * f2;
      dRad -= 0.0108 * Math.exp(-Math.pow((aX - 0.38) / 0.148, 2) - Math.pow((browY - 0.068) / 0.088, 2)) * smooth(0.46, 0.86, F);

      // 3) Soft zygomatic cheekbones, gentle nasolabial cushion & smooth rounded mandibular jaw contour
      dRad += 0.0076 * Math.exp(-Math.pow((aX - 0.52) / 0.21, 2) - Math.pow((Y + 0.065) / 0.16, 2)) * smooth(0.12, 0.68, F);
      dFwd -= (isElder ? 0.0026 : 0.0012) * Math.exp(-Math.pow((aX - 0.23 - Math.max(0, -Y - 0.18) * 0.24) / 0.065, 2) - Math.pow((Y + 0.32) / 0.16, 2)) * smooth(0.52, 0.90, F);
      dRad -= (isElder ? 0.0036 : (isFemale ? 0.0018 : 0.0026)) * Math.exp(-Math.pow((aX - 0.52) / 0.175, 2) - Math.pow((Y + 0.31) / 0.155, 2)) * smooth(0.08, 0.62, F);
      dRad += (isFemale ? 0.0028 : 0.0048) * Math.exp(-Math.pow((aX - 0.64) / 0.185, 2) - Math.pow((Y + 0.54) / 0.17, 2)) * smooth(-0.15, 0.45, F);

      // 4) Soft perioral barrel (orbicularis oris), gentle philtrum, natural rounded lips & soft labiomental chin pad
      dFwd += 0.0038 * Math.exp(-Math.pow(X / 0.26, 2) - Math.pow((mouthY + 0.455) / 0.115, 2)) * f2; // soft muzzle/perioral fullness
      dFwd -= 0.0018 * Math.exp(-Math.pow(nx / 0.058, 2) - Math.pow((mouthY + 0.378) / 0.052, 2)) * f2;
      const cupid = 0.76 + 0.24 * Math.cos(clamp(X / 0.115, -1, 1) * PI);
      dFwd += 0.0046 * cupid * Math.exp(-Math.pow(X / 0.215, 2) - Math.pow((mouthY + 0.444) / 0.044, 2)) * f2;
      dFwd -= 0.0032 * Math.exp(-Math.pow(X / 0.220, 2) - Math.pow((mouthY + 0.482) / 0.026, 2)) * f2;
      dFwd += 0.0050 * Math.exp(-Math.pow(X / 0.195, 2) - Math.pow((mouthY + 0.522) / 0.048, 2)) * f2;
      dFwd -= 0.0018 * Math.exp(-Math.pow(X / 0.21, 2) - Math.pow((Y + 0.575) / 0.048, 2)) * f2; // soft labiomental fold
      dFwd += (isFemale ? 0.0076 : 0.0092) * Math.exp(-Math.pow(X / 0.28, 2) - Math.pow((Y + 0.655) / 0.155, 2)) * smooth(0.24, 0.78, F) * (1 - underChin);

      // Subtle elder forehead lines & male jaw stubble micro-relief
      if (isElder) {
        dFwd -= 0.00065 * (0.5 + 0.5 * Math.sin(Y * 62.0)) * Math.exp(-Math.pow(X / 0.36, 2) - Math.pow((Y - 0.42) / 0.13, 2)) * f2;
      }
      if (!isFemale && isNear) {
        const beardZone = smooth(-0.18, -0.54, Y) * smooth(0.12, 0.78, F) * (1 - underChin * 0.5);
        dRad += 0.00024 * beardZone * Math.sin(th * 96.0 + Y * 110.0) * Math.cos(th * 72.0 - Y * 84.0);
      }

      // 5) Sculpted outer ears
      const earBase = Math.exp(-Math.pow((F + 0.08) / 0.13, 2) - Math.pow((Y - 0.01) / 0.16, 2)) * smooth(0.84, 0.97, aX);
      const earHelix = Math.exp(-Math.pow((F + 0.13) / 0.090, 2) - Math.pow((Y - 0.02) / 0.15, 2)) * smooth(0.86, 0.98, aX);
      const earBowl = Math.exp(-Math.pow((F + 0.05) / 0.066, 2) - Math.pow((Y - 0.01) / 0.080, 2)) * smooth(0.88, 0.98, aX);
      dRad += 0.0128 * earBase + 0.0026 * earHelix - 0.0042 * earBowl;

      return [
        HC[0] + rx * X + X * (dRad + dFwd * 0.18),
        HC[1] + ry * Y + Y * (dRad + dFwd * 0.14),
        HC[2] - rz * F - F * dRad - dFwd
      ];
    };

    // Softened natural subcutaneous AO drop (lets physical lighting & L5 pre-integrated SSS shade nose/mouth smoothly!)
    const headShadeDrop = (u, v) => {
      const th = u * TAU, ph = -PI * 0.5 + PI * v;
      const cp = Math.cos(ph), X = cp * Math.cos(th), Y = Math.sin(ph), F = cp * Math.sin(th), aX = Math.abs(X);
      const browY = Y - (asymBrowY / 0.098) * clamp(X * 2.2, -1, 1);
      const mouthY = Y - (asymMouthY / 0.098) * clamp(X * 2.6, -1, 1);
      let drop = 0;
      drop += 0.30 * Math.exp(-Math.pow((aX - 0.38) / 0.14, 2) - Math.pow((browY - 0.068) / 0.085, 2)) * smooth(0.46, 0.86, F);
      drop += 0.12 * Math.exp(-Math.pow((aX - 0.32) / 0.22, 2) - Math.pow((browY - 0.160) / 0.065, 2)) * smooth(0.54, 0.90, F);
      drop += 0.11 * Math.exp(-Math.pow((aX - 0.150) / 0.085, 2) - Math.pow((Y + 0.12) / 0.19, 2)) * smooth(0.58, 0.94, F);
      drop += 0.18 * Math.exp(-Math.pow(X / 0.17, 2) - Math.pow((Y + 0.335) / 0.055, 2)) * smooth(0.58, 0.92, F);
      drop += 0.24 * Math.exp(-Math.pow(X / 0.20, 2) - Math.pow((mouthY + 0.482) / 0.028, 2)) * smooth(0.62, 0.92, F);
      drop += (isElder ? 0.11 : 0.05) * Math.exp(-Math.pow((aX - 0.23 - Math.max(0, -Y - 0.18) * 0.24) / 0.062, 2) - Math.pow((Y + 0.32) / 0.15, 2)) * smooth(0.58, 0.92, F);
      drop += 0.32 * smooth(-0.56, -0.95, Y);
      return clamp(drop, 0, 0.52);
    };

    const hairLuma = 0.299 * spec.hair[1] + 0.587 * spec.hair[2] + 0.114 * spec.hair[3];
    const stubbleStrength = isFemale ? 0.0 : clamp(0.22 - hairLuma * 0.20, 0.07, 0.19);

    // Front-concentrated facial sampling grids (~4.4mm spacing across nose/lips/eyes/jaw at Near LOD, zero back-of-head bloat!)
    let headUSamples = null, headVSamples = null;
    if (isNear) {
      headUSamples = [];
      const nU = 46;
      for (let i = 0; i <= nU; i++) {
        const s01 = i / nU;
        // Concentrate samples around u = 0.25 (s01 = 0.5, front face -Z)
        const uWarp = s01 - 0.082 * Math.sin(TAU * s01);
        headUSamples.push(-0.25 + uWarp);
      }
      headVSamples = [];
      const nV = 38;
      for (let j = 0; j <= nV; j++) {
        const s01 = j / nV;
        // Concentrate samples around v = 0.22..0.72 (chin, lips, nose, eyes, brow)
        const vWarp = s01 - 0.068 * Math.sin(TAU * (s01 - 0.04));
        headVSamples.push(lerp(0.04, 0.98, clamp(vWarp, 0, 1)));
      }
    }

    // Seam-free head mesh on Skin L5 (u in [-0.25, 0.75] -> wrap seam hidden at +Z back of skull under hair!)
    surface(mb, headPoint, {
      u0: -0.25, u1: 0.75,
      uSamples: headUSamples || undefined,
      vSamples: headVSamples || undefined,
      nu: segHead, nv: isNear ? 34 : 6, v0: 0.04, v1: 0.98,
      mat: (u, v) => {
        const th = u * TAU, ph = -PI * 0.5 + PI * v;
        const cp = Math.cos(ph), X = cp * Math.cos(th), Y = Math.sin(ph), F = cp * Math.sin(th), aX = Math.abs(X);
        const mouthY = Y - (asymMouthY / 0.098) * clamp(X * 2.6, -1, 1);
        const sVal = clamp(1.0 - headShadeDrop(u, v) * 0.28, 0.64, 1.0);

        // Soft hydrated vermilion lips & subtle commissure line
        const upperLipMask = Math.exp(-Math.pow(X / 0.195, 2) - Math.pow((mouthY + 0.448) / 0.034, 2)) * smooth(0.66, 0.94, F);
        const lowerLipMask = Math.exp(-Math.pow(X / 0.182, 2) - Math.pow((mouthY + 0.516) / 0.038, 2)) * smooth(0.66, 0.94, F);
        const lipMask = clamp(upperLipMask * 0.88 + lowerLipMask * 0.95, 0, 1);
        const mouthLine = Math.exp(-Math.pow(X / 0.190, 2) - Math.pow((mouthY + 0.482) / 0.020, 2)) * smooth(0.70, 0.95, F);
        const nostrilShade = Math.exp(-Math.pow((aX - 0.072) / 0.044, 2) - Math.pow((Y + 0.326) / 0.032, 2)) * smooth(0.70, 0.95, F);
        const microCrease = (1.0 - 0.22 * mouthLine - 0.20 * nostrilShade) * (1.0 - 0.06 * upperLipMask);

        // Photoreal facial vascular redness (cheeks, nasal tip/alar wings, outer ear helices, chin)
        const blushMask = Math.exp(-Math.pow((aX - 0.45) / 0.21, 2) - Math.pow((Y + 0.13) / 0.16, 2)) * smooth(0.26, 0.78, F);
        const noseWarm = Math.exp(-Math.pow(X / 0.15, 2) - Math.pow((Y + 0.26) / 0.11, 2)) * smooth(0.65, 0.95, F);
        const earWarm = Math.exp(-Math.pow((F + 0.09) / 0.14, 2) - Math.pow((Y - 0.01) / 0.16, 2)) * smooth(0.84, 0.98, aX);
        const chinWarm = Math.exp(-Math.pow(X / 0.22, 2) - Math.pow((Y + 0.63) / 0.12, 2)) * smooth(0.45, 0.88, F) * (isFemale ? 0.45 : 0.22);
        const warm = (isFemale ? 0.062 : 0.046) * blushMask + 0.048 * noseWarm + 0.056 * earWarm + 0.020 * chinWarm;

        // Subtle periorbital tear-trough tint
        const periMask = Math.exp(-Math.pow((aX - 0.36) / 0.14, 2) - Math.pow((Y + 0.015) / 0.058, 2)) * smooth(0.55, 0.90, F);

        // Male 5-o'clock jaw/chin/mustache follicular stubble shadow
        let stubble = 0.0;
        if (stubbleStrength > 0.001) {
          const jawZone = smooth(-0.20, -0.48, Y) * smooth(0.05, 0.65, F) * (1.0 - 0.88 * lipMask);
          const philtrumMustache = Math.exp(-Math.pow(X / 0.19, 2) - Math.pow((mouthY + 0.405) / 0.042, 2)) * smooth(0.68, 0.95, F);
          const grain = 0.86 + 0.14 * Math.sin(th * 84.0 + Y * 92.0);
          stubble = stubbleStrength * clamp(jawZone * 0.86 + philtrumMustache * 0.95, 0, 1.05) * grain;
        }

        const lipTint = isFemale ? 0.32 : 0.22;
        const rOut = spec.skin[0] * sVal * microCrease * (1 - 0.03 * lipMask + warm - 0.08 * periMask - stubble * 0.98);
        const gOut = spec.skin[1] * sVal * microCrease * (1 - lipTint * lipMask - warm * 0.34 - 0.10 * periMask - stubble * 0.82);
        const bOut = spec.skin[2] * sVal * microCrease * (1 - lipTint * 0.82 * lipMask - warm * 0.44 - 0.05 * periMask - stubble * 0.64);
        return skinColorMat(rOut, gOut, bOut);
      },
      ao: (u, v) => clamp(1.0 - headShadeDrop(u, v) * 0.88, 0.44, 1.0),
      uvScale: [4.2, 2.8],
      weights: () => [[BONE.HEAD, 1]]
    });

    // Realistic Adult Palpebral Eyes (rebased via HY(-5.0cm) onto shortened neck!)
    for (const sx of [-1, 1]) {
      const eyeAsymY = sx * asymBrowY * 0.32;
      const ex = sx * (isFemale ? 0.0278 : 0.0292), ey = HY(1.651) + eyeAsymY, ez = -0.0685;
      const eyeRx = isFemale ? 0.0094 : 0.0097;
      const eyeRy = 0.0046;
      const eyeRz = 0.0076;
      const irisRx = 0.0055, irisRy = 0.0045;

      // 1) Damp cool-ivory sclera oval on L5 (isHumanSkin=false -> wet glossy tear-film specular!)
      superEllipsoid(mb, [ex, ey, ez], eyeRx, eyeRy, eyeRz, 1.0, 1.0, {
        nu: isNear ? 12 : 6, nv: isNear ? 5 : 3,
        mat: scleraMat,
        ao: (u, v) => 0.48 + 0.34 * (1 - smooth(0.48, 0.94, v)),
        em: 0.0,
        uvScale: [1.0, 0.8],
        weights: () => [[BONE.HEAD, 1]]
      });

      // 2) Proud 3D Convex Corneal Iris & Pupil Dome
      surface(mb, (u, v) => {
        const th = u * TAU;
        const rad = lerp(1.0, 0.03, v);
        const lx = rad * irisRx * Math.cos(th);
        const ly = rad * irisRy * Math.sin(th);
        const bulge = Math.sqrt(Math.max(0.0, 1.0 - rad * rad * 0.88));
        const pz = -0.0755 - 0.0030 * bulge;
        return [ex + lx, ey + ly, pz];
      }, {
        nu: isNear ? 14 : 8, nv: isNear ? 4 : 2,
        mat: (u, v) => {
          const rad = lerp(1.0, 0.03, v);
          if (rad < 0.42) return pupilMat;
          if (rad > 0.85) return limbalMat;
          return Math.sin(u * TAU) < -0.15 ? irisLowerMat : irisMat;
        },
        ao: (u, v) => {
          const rad = lerp(1.0, 0.03, v);
          if (rad < 0.42) return 0.42;
          return 0.58 + 0.26 * (1 - Math.max(0, Math.sin(u * TAU)) * 0.68);
        },
        em: 0.0,
        uvScale: [1.0, 1.0],
        outAt: [0.0, 0.5, [0, 0, -1]],
        weights: () => [[BONE.HEAD, 1]]
      });

      if (isNear) {
        superEllipsoid(mb, [ex - sx * (eyeRx * 0.88), ey - 0.0005, -0.0740], 0.0014, 0.0011, 0.0010, 0.9, 1.0, {
          nu: 5, nv: 2, mat: caruncleMat, ao: 0.72, weights: () => [[BONE.HEAD, 1]]
        });
        superEllipsoid(mb, [ex + 0.0015, ey + 0.0012, -0.0788], 0.00068, 0.00068, 0.00030, 0.9, 1.0, {
          nu: 5, nv: 2, mat: glintMat, ao: 1.0, em: 0.44, weights: () => [[BONE.HEAD, 1]]
        });
        surface(mb, (u, v) => {
          const sArc = lerp(-1, 1, v);
          const arch = Math.sqrt(Math.max(0, 1 - sArc * sArc * 0.88));
          const th = u * TAU;
          const r = 0.0019 * (0.56 + 0.44 * arch);
          return [ex + sArc * (eyeRx + 0.0008), ey + 0.0018 + 0.0025 * arch + r * Math.sin(th), ez - 0.0046 - 0.0054 * arch - r * Math.cos(th)];
        }, {
          nu: 5, nv: 6, mat: skinMat, uvScale: [0.8, 0.6],
          ao: (u) => 0.44 + 0.42 * Math.max(0, Math.sin(u * TAU)),
          outAt: [0.25, 0.5, [0, 1, -0.5]], weights: () => [[BONE.HEAD, 1]]
        });
        surface(mb, (u, v) => {
          const sArc = lerp(-1, 1, v);
          const arch = Math.sqrt(Math.max(0, 1 - sArc * sArc * 0.88));
          const th = u * TAU;
          const r = 0.00105 * (0.58 + 0.42 * arch);
          return [ex + sArc * (eyeRx + 0.0009), ey + 0.0009 + 0.0025 * arch + r * Math.sin(th), ez - 0.0055 - 0.0056 * arch - r * Math.cos(th)];
        }, {
          nu: 4, nv: 6, mat: browMat, uvScale: [0.4, 0.4],
          ao: 0.36, outAt: [0.25, 0.5, [0, 0.4, -1]], weights: () => [[BONE.HEAD, 1]]
        });
        surface(mb, (u, v) => {
          const sArc = lerp(-0.94, 0.94, v);
          const arch = Math.sqrt(Math.max(0, 1 - sArc * sArc * 0.84));
          const th = u * TAU;
          const r = 0.00135 * (0.6 + 0.4 * arch);
          return [ex + sArc * eyeRx, ey - 0.0020 - 0.0018 * arch + r * Math.sin(th), ez - 0.0040 - 0.0046 * arch - r * Math.cos(th)];
        }, {
          nu: 4, nv: 5, mat: skinMat, uvScale: [0.6, 0.5],
          ao: 0.72, outAt: [0.25, 0.5, [0, -0.6, -0.8]], weights: () => [[BONE.HEAD, 1]]
        });

        // Multi-tuft 3D sculpted eyebrows
        const by0 = HY(1.665) + sx * asymBrowY;
        const bt = isFemale ? 0.0019 : 0.0028;
        buildHairRibbonLock(
          mb,
          [sx * 0.0135, by0 - 0.0014, -0.0805],
          [sx * 0.0215, by0 + 0.0010, -0.0830],
          [sx * 0.0300, by0 + 0.0022, -0.0820],
          HC, bt * 0.95, bt * 1.10, 0.0020, 5, 4, browMat, 0.74
        );
        buildHairRibbonLock(
          mb,
          [sx * 0.0225, by0 + 0.0008, -0.0825],
          [sx * 0.0325, by0 + 0.0028, -0.0808],
          [sx * 0.0415, by0 + 0.0005, -0.0755],
          HC, bt * 1.05, bt * 0.78, 0.0021, 5, 4, browMat, 0.78
        );
        buildHairRibbonLock(
          mb,
          [sx * 0.0335, by0 + 0.0020, -0.0796],
          [sx * 0.0410, by0 + 0.0002, -0.0750],
          [sx * 0.0468, by0 - 0.0032, -0.0682],
          HC, bt * 0.82, bt * 0.35, 0.0017, 5, 3, browMat, 0.72
        );
      } else {
        superEllipsoid(mb, [sx * 0.029, HY(1.666) + sx * asymBrowY, -0.079], 0.0165, isFemale ? 0.0024 : 0.0031, 0.0042, 0.65, 0.85, {
          nu: 6, nv: 2, mat: browMat, ao: 0.76, uvScale: [1.0, 0.5],
          rot: rotZ(sx * 0.08), weights: () => [[BONE.HEAD, 1]]
        });
      }
    }

    const hairSurfacePt = (u, vHead, loft) => {
      const p = headPoint(u, clamp(vHead, 0.08, 0.99));
      const dir = vnorm(vsub(p, HC));
      return vadd(p, vsc(dir, loft));
    };

    // Character-Specific Layered 3D Hair Strands/Cards (L22 Kajiya-Kay flow), Facial Hair, Spectacles & Headwear
    const hg = spec.headgear || 'hair';
    const isHooded = (hg === 'hood_veil' || hg === 'hood_cape');
    const isHatted = (hg === 'boater_hat' || hg === 'fedora' || hg === 'beret' || hg === 'cap' || hg === 'cap_glasses_mustache' || hg === 'shako_plume');
    if (hg !== 'tonsure_beard') {
      surface(mb, (u, v) => {
        const th = u * TAU;
        const frontness = Math.sin(th);
        const vLow = frontness > 0
          ? lerp(0.42, 0.63, Math.pow(frontness, 0.75))
          : lerp(0.42, 0.16, Math.pow(-frontness, 0.75));
        const vTopCap = isHooded ? 0.84 : (isHatted ? 0.88 : 0.992);
        const vHead = lerp(vLow, vTopCap, v);
        const p = headPoint(u, vHead);
        const loftMul = isHooded ? 0.18 : (isHatted ? 0.36 : 0.56);
        const groove = 0.0014 * loftMul * Math.sin(u * TAU * 14.0 + v * 3.0);
        const loft = (isFemale ? 0.0090 : 0.0078) * loftMul + groove;
        const dir = vnorm(vsub(p, HC));
        return vadd(p, vsc(dir, loft));
      }, {
        u0: -0.25, u1: 0.75,
        nu: segHead, nv: isNear ? 6 : 4, mat: hairRootMat,
        ao: (u, v) => 0.36 + 0.32 * v, uvScale: [5.0, 3.0],
        outAt: [0.75, 0.5, [0, 0.25, 1]],
        weights: () => [[BONE.HEAD, 1]]
      });

      if (isNear) {
        const isBunStyle = (hg === 'bun_glasses' || hg === 'veil_bun' || hg === 'brow_mask_bun');
        const isRomantic = (hg === 'dark_glasses');

        if (!isHatted && !isHooded) {
          const partU = 0.25 + (hByteA >= 0 ? 0.032 : -0.032);
          const crownAngles = [-0.24, -0.17, -0.10, -0.03, 0.04, 0.11, 0.17, 0.33, 0.39, 0.46, 0.53, 0.60, 0.67, 0.74];
          for (let li = 0; li < crownAngles.length; li++) {
            const uEnd = crownAngles[li];
            const isBack = (uEnd < 0.02 || uEnd > 0.48);
            const uRoot = lerp(partU, uEnd, 0.22);
            const uMid = lerp(uRoot, uEnd, 0.56) + ((li % 2 === 0) ? 0.012 : -0.012);
            const layerLift = 0.0024 * (li % 3);
            const p0 = hairSurfacePt(uRoot, 0.94, 0.0060 + layerLift * 0.5);
            const p1 = hairSurfacePt(uMid, isBack ? 0.60 : 0.66, 0.0105 + layerLift);
            const p2 = isBunStyle
              ? [clamp(Math.cos(uEnd * TAU) * 0.038, -0.036, 0.036), HY(1.644) + ((li % 3) - 1) * 0.008, 0.094]
              : hairSurfacePt(uEnd + (isBack ? 0.0 : (uEnd < 0.25 ? -0.03 : 0.03)), isBack ? (isRomantic ? 0.12 : 0.16) : 0.36, 0.0080 + layerLift * 0.7);
            const lMat = (li % 3 === 1) ? hairTipMat : hairMat;
            buildHairRibbonLock(mb, p0, p1, p2, HC, 0.013, isBunStyle ? 0.011 : 0.016, 0.0048, 6, 6, lMat, 0.76 + 0.06 * (li % 3));
          }

          // Prominent parted front hairline & temple waves (clearly framing Sofia's forehead & cheekbones!)
          for (const sx of [-1, 1]) {
            const uSide = sx > 0 ? 0.07 : 0.43;
            const uFront = sx > 0 ? 0.18 : 0.32;
            const fRoot = hairSurfacePt(0.25 - sx * 0.02, 0.78, 0.0075);
            const fMid = hairSurfacePt(uFront, 0.66, 0.0120);
            const fTip = hairSurfacePt(uSide, isFemale ? 0.36 : 0.42, 0.0095);
            buildHairRibbonLock(mb, fRoot, fMid, fTip, HC, 0.013, 0.015, 0.0048, 6, 5, hairTipMat, 0.84);

            // Second lower hairline wave sweeping across upper temple
            const f2Root = hairSurfacePt(0.25 + sx * 0.03, 0.72, 0.0070);
            const f2Mid = hairSurfacePt(sx > 0 ? 0.14 : 0.36, 0.58, 0.0115);
            const f2Tip = [sx * (isFemale ? 0.068 : 0.072), HY(1.622), -0.008];
            buildHairRibbonLock(mb, f2Root, f2Mid, f2Tip, HC, 0.011, 0.008, 0.0044, 6, 5, hairMat, 0.80);

            // Delicate cheek/ear-framing wisp lock
            const w0Pt = hairSurfacePt(sx > 0 ? 0.12 : 0.38, 0.60, 0.0080);
            const w1Pt = [sx * 0.068, HY(1.656), -0.024];
            const w2Pt = [sx * (isFemale ? 0.064 : 0.068), HY(isFemale ? 1.594 : 1.612), isFemale ? -0.012 : 0.004];
            buildHairRibbonLock(mb, w0Pt, w1Pt, w2Pt, HC, 0.0095, 0.0055, 0.0038, 6, 5, hairMat, 0.78);
          }

          if (isRomantic) {
            buildHairRibbonLock(
              mb,
              hairSurfacePt(0.28, 0.84, 0.008),
              [0.018, HY(1.706), -0.082],
              [0.052, HY(1.678), -0.058],
              HC, 0.013, 0.009, 0.0044, 6, 5, hairTipMat, 0.84
            );
            for (const lx of [-0.044, -0.022, 0.0, 0.022, 0.044]) {
              buildHairRibbonLock(
                mb,
                [lx * 0.88, HY(1.665), 0.070],
                [lx * 1.04, HY(1.612), 0.086],
                [lx * 1.15, HY(1.558), 0.084],
                HC, 0.012, 0.008, 0.0042, 6, 4, lx === 0 ? hairTipMat : hairMat, 0.68
              );
            }
          }
        } else if (isHatted) {
          for (const sx of [-1, 1]) {
            buildHairRibbonLock(
              mb,
              [sx * 0.062, HY(1.692), -0.032],
              [sx * 0.069, HY(1.658), -0.018],
              [sx * 0.066, HY(isFemale ? 1.602 : 1.616), -0.006],
              HC, 0.011, 0.0065, 0.0038, 5, 4, hairMat, 0.72
            );
            buildHairRibbonLock(
              mb,
              [sx * 0.064, HY(1.688), 0.022],
              [sx * 0.068, HY(1.642), 0.042],
              [sx * 0.062, HY(1.596), 0.054],
              HC, 0.012, 0.008, 0.0038, 5, 4, hairRootMat, 0.66
            );
          }
          for (const lx of [-0.038, -0.013, 0.013, 0.038]) {
            buildHairRibbonLock(
              mb,
              [lx * 0.92, HY(1.678), 0.068],
              [lx * 1.02, HY(1.632), 0.082],
              [lx * 1.06, HY(1.586), 0.080],
              HC, 0.013, 0.0085, 0.0038, 5, 4, Math.abs(lx) < 0.02 ? hairMat : hairRootMat, 0.64
            );
          }
        } else if (isHooded) {
          for (const sx of [-1, 1]) {
            buildHairRibbonLock(
              mb,
              [sx * 0.014, HY(1.716), -0.066],
              [sx * 0.046, HY(1.690), -0.062],
              [sx * 0.063, HY(1.636), -0.034],
              HC, 0.011, 0.007, 0.0036, 5, 4, hairTipMat, 0.74
            );
          }
        }
      }
    } else {
      surface(mb, (u, v) => {
        const th = u * TAU, ph = lerp(-0.10, 0.30, v);
        const cp = Math.cos(ph);
        return [0.071 * cp * Math.cos(th), HC[1] + 0.046 + 0.032 * Math.sin(ph), HC[2] - 0.086 * cp * Math.sin(th)];
      }, { nu: segHead, nv: 3, mat: hairRootMat, ao: 0.72, weights: () => [[BONE.HEAD, 1]] });
      if (isNear) {
        for (let ti = 0; ti < 12; ti++) {
          const ang = (ti / 12) * TAU;
          if (Math.sin(ang) > 0.68) continue;
          const cA = Math.cos(ang), sA = Math.sin(ang);
          buildHairRibbonLock(
            mb,
            [0.067 * cA, HC[1] + 0.058, HC[2] - 0.082 * sA],
            [0.073 * cA, HC[1] + 0.038, HC[2] - 0.088 * sA],
            [0.070 * cA, HC[1] + 0.016, HC[2] - 0.084 * sA],
            HC, 0.011, 0.008, 0.0034, 5, 3, ti % 2 === 0 ? hairTipMat : hairMat, 0.80
          );
        }
      }
      superEllipsoid(mb, [0, HY(1.738), 0.010], 0.051, 0.022, 0.058, 0.9, 1.0, {
        nu: isNear ? 16 : 8, nv: 4, mat: primMat, ao: 0.86, weights: () => [[BONE.HEAD, 1]]
      });
    }

    // Multi-Lock Sculpted Beards & Swept Handlebar/Chevron Mustaches (rebased via HC / HY)
    if (hg === 'tonsure_beard' || hg === 'loupe_beard') {
      const beardLen = hg === 'tonsure_beard' ? S(0.082) : S(0.052);
      surface(mb, (u, v) => {
        const ang = lerp(-PI * 0.36, PI * 0.36, u);
        const y = lerp(HC[1] - 0.042 - beardLen, HC[1] - 0.028, v);
        const r = lerp(0.024, 0.058, Math.pow(v, 0.65));
        const wave = 0.0025 * Math.sin(u * PI * 7.0) * (1 - v * 0.4);
        return [(r + wave) * Math.sin(ang), y, -0.050 - (r + wave) * 0.52 * Math.cos(ang)];
      }, {
        nu: isNear ? 12 : 6, nv: 4, mat: hairRootMat, ao: (u, v) => 0.56 + 0.24 * v,
        outAt: [0.5, 0.5, [0, 0, -1]], weights: () => [[BONE.HEAD, 1]]
      });
      if (isNear) {
        const bAngles = [-0.85, -0.50, -0.17, 0.17, 0.50, 0.85];
        for (let bi = 0; bi < bAngles.length; bi++) {
          const ba = bAngles[bi];
          const sA = Math.sin(ba), cA = Math.cos(ba);
          buildHairRibbonLock(
            mb,
            [0.054 * sA, HC[1] - 0.032, -0.048 - 0.030 * cA],
            [0.046 * sA, HC[1] - 0.042 - beardLen * 0.48, -0.052 - 0.028 * cA],
            [0.028 * sA, HC[1] - 0.046 - beardLen * (1.02 - 0.14 * Math.abs(ba)), -0.050 - 0.020 * cA],
            HC, 0.011, 0.007, 0.0042, 5, 4, bi % 2 === 0 ? hairTipMat : hairMat, 0.80
          );
        }
      }
    }
    if (hg === 'tonsure_beard' || hg === 'loupe_beard' || hg === 'cap_glasses_mustache' || hg === 'shako_plume') {
      const mSpan = hg === 'shako_plume' ? 0.029 : 0.025;
      if (isNear) {
        for (const sx of [-1, 1]) {
          buildHairRibbonLock(
            mb,
            [sx * 0.0025, HY(1.610), -0.0835],
            [sx * (mSpan * 0.56), HY(1.608), -0.0825],
            [sx * mSpan, HY(hg === 'shako_plume' ? 1.603 : 1.601), -0.0735],
            HC, 0.0050, 0.0030, 0.0034, 5, 4, hairMat, 0.82
          );
        }
      } else {
        superEllipsoid(mb, [0, HY(1.608), -0.081], mSpan, 0.0060, 0.0085, 0.7, 0.85, {
          nu: 6, nv: 2, mat: hairMat, ao: 0.82, weights: () => [[BONE.HEAD, 1]]
        });
      }
    }

    // Sculpted Multi-Coil Twisted Chignon Bun & Mourning Veil
    if (hg === 'bun_glasses' || hg === 'veil_bun' || hg === 'brow_mask_bun') {
      superEllipsoid(mb, [0, HY(1.644), 0.095], 0.031, 0.031, 0.026, 0.9, 0.95, {
        nu: isNear ? 12 : 6, nv: 4, mat: hairRootMat, ao: 0.68, weights: () => [[BONE.HEAD, 1]]
      });
      if (isNear) {
        for (let ci = 0; ci < 2; ci++) {
          const ang0 = ci * PI;
          buildHairRibbonLock(
            mb,
            [0.028 * Math.cos(ang0), HY(1.644) + 0.028 * Math.sin(ang0), 0.093],
            [-0.030 * Math.sin(ang0), HY(1.644) + 0.030 * Math.cos(ang0), 0.113],
            [-0.026 * Math.cos(ang0), HY(1.644) - 0.026 * Math.sin(ang0), 0.095],
            [0, HY(1.644), 0.089], 0.011, 0.009, 0.0050, 6, 5, ci === 0 ? hairTipMat : hairMat, 0.82
          );
        }
      }
      if (hg === 'brow_mask_bun' && isNear) {
        tubeSeg(mb, [-0.042, HY(1.660), 0.097], [0.044, HY(1.628), 0.103], 0.0022, 0.0016, 4, 1, goldMat, 0.96, 0, () => [[BONE.HEAD, 1]], true);
        tubeSeg(mb, [0.042, HY(1.662), 0.099], [-0.042, HY(1.628), 0.101], 0.0022, 0.0016, 4, 1, goldMat, 0.96, 0, () => [[BONE.HEAD, 1]], true);
      }
    }
    if (hg === 'veil_bun') {
      surface(mb, (u, v) => {
        const ang = lerp(-PI * 0.45, PI * 0.45, u);
        const y = lerp(S(1.44), HY(1.748), v);
        const pleat = 0.0045 * (1 - v) * Math.sin(u * PI * 7.0);
        const rx = lerp(0.106, 0.065, v) + pleat;
        const rz = lerp(0.120, 0.079, v) + pleat;
        return [rx * Math.sin(ang), y, 0.014 + rz * Math.cos(ang)];
      }, {
        nu: isNear ? 14 : 6, nv: 5, mat: ironMat, ao: (u, v) => 0.66 + 0.16 * v,
        outAt: [0.5, 0.5, [0, 0, 1]], weights: (u, v) => [[BONE.HEAD, 0.5 + 0.5 * v], [BONE.TORSO, 0.5 * (1 - v)]]
      });
    }

    // Delicate 19th-Century Wire-Rim Round Spectacles & Watchmaker Brass Loupe
    if (hg === 'bun_glasses' || hg === 'cap_glasses_mustache' || hg === 'dark_glasses' || hg === 'loupe_beard') {
      const frameMat = brassMat;
      const smokeLensMat = mb.mat(4, 0.08, 0.10, 0.20);
      const lz = -0.0890;
      const R = 0.0148, rTube = 0.0018;
      for (const sx of [-1, 1]) {
        const lx = sx * (isFemale ? 0.0278 : 0.0290), ly = HY(1.651);
        surface(mb, (u, v) => {
          const a = u * TAU, b = v * TAU;
          return [lx + (R + rTube * Math.cos(b)) * Math.cos(a), ly + (R + rTube * Math.cos(b)) * Math.sin(a), lz + rTube * Math.sin(b)];
        }, { nu: isNear ? 16 : 8, nv: isNear ? 6 : 4, wrapV: true, mat: frameMat, ao: 0.96, weights: () => [[BONE.HEAD, 1]] });

        if (hg === 'dark_glasses') {
          superEllipsoid(mb, [lx, ly, lz + 0.0005], 0.0134, 0.0134, 0.0010, 0.9, 1.0, {
            nu: isNear ? 10 : 6, nv: 3, mat: smokeLensMat, ao: 0.92, weights: () => [[BONE.HEAD, 1]]
          });
        }
        if (isNear) {
          superEllipsoid(mb, [sx * 0.0112, ly - 0.0025, lz + 0.0035], 0.0018, 0.0028, 0.0015, 0.85, 0.95, {
            nu: 5, nv: 2, mat: frameMat, ao: 0.92, weights: () => [[BONE.HEAD, 1]]
          });
          const hinge = [lx + sx * (R + 0.0008), ly + 0.001, lz];
          const midT = [sx * (isFemale ? 0.064 : 0.068), ly + 0.003, -0.022];
          const earTop = [sx * (isFemale ? 0.066 : 0.070), ly + 0.002, 0.006];
          const earTip = [sx * (isFemale ? 0.065 : 0.069), ly - 0.013, 0.020];
          superEllipsoid(mb, hinge, 0.0026, 0.0020, 0.0020, 0.8, 0.9, {
            nu: 4, nv: 2, mat: frameMat, ao: 0.94, weights: () => [[BONE.HEAD, 1]]
          });
          tubeSeg(mb, hinge, midT, 0.0014, 0.0013, 4, 1, frameMat, 0.92, 0, () => [[BONE.HEAD, 1]], false);
          tubeSeg(mb, midT, earTop, 0.0013, 0.0013, 4, 1, frameMat, 0.90, 0, () => [[BONE.HEAD, 1]], false);
          tubeSeg(mb, earTop, earTip, 0.0013, 0.0011, 4, 1, frameMat, 0.88, 0, () => [[BONE.HEAD, 1]], true);
        }
      }
      tubeSeg(mb, [-0.0125, HY(1.652), lz], [0.0, HY(1.656), lz - 0.0018], 0.0016, 0.0016, 4, 1, frameMat, 0.95, 0, () => [[BONE.HEAD, 1]], false);
      tubeSeg(mb, [0.0, HY(1.656), lz - 0.0018], [0.0125, HY(1.652), lz], 0.0016, 0.0016, 4, 1, frameMat, 0.95, 0, () => [[BONE.HEAD, 1]], false);
    }
    if (hg === 'loupe_beard') {
      tubeSeg(mb, [0.0290, HY(1.651), -0.0890], [0.0290, HY(1.651), -0.112], 0.0125, 0.014, isNear ? 12 : 6, 2, brassMat, 0.94, 0, () => [[BONE.HEAD, 1]], true);
    }

    // Hats & Hoods rebased cleanly via HY(-5.0cm)
    if (hg === 'boater_hat' || hg === 'fedora') {
      const hatMat = hg === 'boater_hat' ? secMat : primMat;
      const bandMat = hg === 'boater_hat' ? accMat : secMat;
      const brimR = hg === 'boater_hat' ? 0.172 : 0.154;
      const HAT = hg === 'boater_hat' ? [
        [0.080, -0.002], [0.172, -0.002], [0.173, 0.006], [0.091, 0.008],
        [0.089, 0.074], [0.084, 0.078], [0.0, 0.078]
      ] : [
        [0.080, -0.002], [0.154, -0.006], [0.155, 0.004], [0.091, 0.010],
        [0.087, 0.092], [0.066, 0.108], [0.0, 0.100]
      ];
      const HB = [0, HY(1.710), 0.004];
      surface(mb, (u, v) => {
        const pr = crRow(HAT, v);
        const r = pr[0], y = pr[1];
        const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
        const x = r * c, z = -r * sn * 1.11;
        let dy = 0;
        if (hg === 'fedora') {
          const bw = smooth(0.096, brimR, r);
          dy += bw * (0.015 * c * c - 0.008 * Math.max(0, sn));
          dy -= 0.013 * Math.exp(-Math.pow(x / 0.026, 2)) * smooth(0.080, 0.108, y);
        }
        return [HB[0] + x, HB[1] + y + dy, HB[2] + z];
      }, {
        nu: segHero, nv: isNear ? 9 : 5, mat: hatMat,
        ao: (u, v) => {
          const pr = crRow(HAT, v);
          if (pr[1] < 0.004 && pr[0] > 0.086) return 0.34;
          return 0.88;
        },
        uvScale: [4.0, 2.4],
        outAt: [0.0, 0.65, [1, 0, 0]],
        weights: () => [[BONE.HEAD, 1]]
      });
      surface(mb, (u, v) => {
        const y = lerp(0.011, 0.031, v);
        const r = 0.090 + ((v <= 0.05 || v >= 0.95) ? -0.0005 : 0.0018);
        const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
        return [HB[0] + r * c, HB[1] + y, HB[2] - r * sn * 1.11];
      }, {
        nu: segHero, nv: 3, mat: bandMat, ao: 0.88, uvScale: [4.0, 0.5],
        outAt: [0.0, 0.5, [1, 0, 0]], weights: () => [[BONE.HEAD, 1]]
      });
    } else if (hg === 'beret' || hg === 'cap' || hg === 'cap_glasses_mustache') {
      const capMat = primMat;
      surface(mb, (u, v) => {
        const th = u * TAU;
        const t = v;
        const r = lerp(0.086, 0.018, Math.pow(t, 1.4)) + 0.020 * Math.sin(t * PI) + 0.0022 * Math.sin(th * 6.0) * (1 - t);
        const y = HY(1.698) + lerp(0.0, 0.080, t);
        return [r * Math.cos(th) + (hg === 'beret' ? 0.014 : 0), y, 0.010 - r * 1.10 * Math.sin(th)];
      }, {
        nu: segHero, nv: isNear ? 6 : 3, mat: capMat, ao: 0.86, uvScale: [3.0, 1.8],
        outAt: [0.0, 0.5, [1, 0.5, 0]], weights: () => [[BONE.HEAD, 1]]
      });
      if (hg === 'cap' || hg === 'cap_glasses_mustache') {
        surface(mb, (u, v) => {
          const ang = lerp(-PI * 0.42, PI * 0.42, u);
          const r = lerp(0.078, 0.132, v);
          return [r * Math.sin(ang), HY(1.699 - 0.016 * v), -r * Math.cos(ang)];
        }, {
          nu: isNear ? 10 : 5, nv: 2, mat: capMat, ao: 0.72, uvScale: [1.5, 0.8],
          outAt: [0.5, 0.5, [0, 1, -0.4]], weights: () => [[BONE.HEAD, 1]]
        });
      }
    } else if (hg === 'hood_veil' || hg === 'hood_cape') {
      const evalHoodPoint = (u, v, inset) => {
        const halfGap = 0.52 * (1.0 - smooth(0.50, 0.72, v));
        const th = (PI * 0.5 + halfGap) + u * (TAU - 2.0 * halfGap);
        const domeT = clamp((v - 0.70) / 0.30, 0, 1);
        const domeCap = Math.cos(domeT * PI * 0.50);
        const hoodFold = 0.0036 * (1 - domeT) * Math.sin(th * 5.0 + v * 3.0);
        const baseRx = (lerp(0.118, 0.096, smooth(0.0, 0.70, v)) + hoodFold) * domeCap;
        const baseRz = (lerp(0.116, 0.108, smooth(0.0, 0.70, v)) + hoodFold) * domeCap;
        const rx = Math.max(0.002, baseRx - inset);
        const rz = Math.max(0.002, baseRz - inset);
        const browLift = 0.009 * Math.max(0, Math.sin(th)) * smooth(0.45, 0.72, v) * (1.0 - domeT);
        const y = lerp(S(1.430), HY(1.790), Math.pow(v, 0.88)) + browLift - inset * 0.6;
        const zCenter = lerp(0.014, 0.032, Math.pow(v, 1.3));
        return [rx * Math.cos(th), y, zCenter - rz * Math.sin(th)];
      };
      surface(mb, (u, v) => evalHoodPoint(u, v, 0.0), {
        nu: segHero, nv: isNear ? 9 : 5, mat: primMat,
        ao: (u, v) => 0.68 + 0.24 * v,
        uvScale: [4.0, 3.0],
        outAt: [0.5, 0.45, [0, 0.2, 1]],
        weights: (u, v) => [[BONE.HEAD, 0.32 + 0.68 * smooth(0.0, 0.45, v)], [BONE.TORSO, 0.68 * (1 - smooth(0.0, 0.45, v))]]
      });
      if (isNear) {
        surface(mb, (u, v) => evalHoodPoint(u, v, 0.006), {
          nu: 16, nv: 6, v0: 0.02, v1: 0.82, mat: primMat,
          ao: 0.26, uvScale: [3.0, 2.2],
          outAt: [0.5, 0.40, [0, -0.1, -1]],
          weights: (u, v) => [[BONE.HEAD, 0.32 + 0.68 * smooth(0.0, 0.45, v)], [BONE.TORSO, 0.68 * (1 - smooth(0.0, 0.45, v))]]
        });
      }
    } else if (hg === 'shako_plume') {
      // Gate Captain Lorenzo: Closed 360° dark-navy Noctavian watchman shako rebased onto shortened neck
      const SHAKO = [
        [0.082, -0.002], [0.118, -0.004], [0.119, 0.004], [0.089, 0.008],
        [0.094, 0.068], [0.099, 0.106], [0.095, 0.112], [0.0, 0.110]
      ];
      const SB = [0, HY(1.702), 0.004];
      surface(mb, (u, v) => {
        const pr = crRow(SHAKO, v);
        const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
        const visorExt = Math.max(0, pr[0] - 0.089) * (0.20 + 0.80 * Math.pow(Math.max(0, sn), 1.35));
        const rEff = Math.min(pr[0], 0.089) + visorExt;
        const visorDip = -0.013 * smooth(0.092, 0.118, rEff) * Math.max(0, sn);
        return [SB[0] + rEff * c, SB[1] + pr[1] + visorDip, SB[2] - rEff * 1.11 * sn];
      }, {
        nu: segHero, nv: isNear ? 9 : 5, mat: primMat,
        ao: (u, v) => (v < 0.25 ? 0.40 : 0.86), uvScale: [3.5, 2.0],
        outAt: [0.0, 0.65, [1, 0, 0]], weights: () => [[BONE.HEAD, 1]]
      });
      surface(mb, (u, v) => {
        const th = u * TAU, y = lerp(HY(1.710), HY(1.729), v);
        return [0.091 * Math.cos(th), y, 0.004 - 0.101 * Math.sin(th)];
      }, { nu: segHero, nv: 2, mat: accMat, ao: 0.90, uvScale: [3.5, 0.4], weights: () => [[BONE.HEAD, 1]] });
      superEllipsoid(mb, [0, HY(1.762), -0.103], 0.020, 0.022, 0.0075, 0.75, 0.9, {
        nu: isNear ? 10 : 6, nv: 3, mat: goldMat, ao: 0.96, weights: () => [[BONE.HEAD, 1]]
      });
      const p0 = [-0.086, HY(1.774), -0.014];
      const p1 = [-0.100, HY(1.864), 0.012];
      const p2 = [-0.092, HY(1.918), 0.048];
      tubeSeg(mb, p0, p1, 0.011, 0.016, isNear ? 8 : 5, 3, accMat, 0.90, 0, () => [[BONE.HEAD, 1]], true);
      tubeSeg(mb, p1, p2, 0.015, 0.006, isNear ? 8 : 5, 3, accMat, 0.92, 0, () => [[BONE.HEAD, 1]], true);
    } else if (hg === 'brow_mask_bun') {
      // Mask-Artisan Sofia: Jauntily tilted gilded Colombina half-mask perched on upper-left coiffure so parted auburn hair waves clearly frame her forehead!
      surface(mb, (u, v) => {
        const ang = lerp(-PI * 0.28, PI * 0.34, u);
        const tiltY = 0.011 * (u - 0.45);
        const y = lerp(HY(1.706), HY(1.752), v) + tiltY;
        const browWave = 0.007 * Math.cos((ang - 0.08) * 3.8) * Math.sin(v * PI);
        const nosePeak = 0.009 * Math.exp(-Math.pow((ang - 0.06) / 0.16, 2)) * (1 - v);
        const edgeSeal = 0.002 + 0.007 * Math.pow(Math.sin(u * PI), 0.4);
        const rx = 0.066 + edgeSeal, rz = 0.082 + edgeSeal + nosePeak;
        return [rx * Math.sin(ang), y + browWave, 0.004 - rz * Math.cos(ang)];
      }, {
        nu: isNear ? 16 : 8, nv: isNear ? 5 : 3,
        mat: (u, v) => (v > 0.82 || v < 0.14 ? goldMat : ivoryMaskMat),
        ao: (u, v) => 0.84 + 0.14 * v, uvScale: [1.4, 0.8],
        outAt: [0.5, 0.5, [0, 0.3, -1]], weights: () => [[BONE.HEAD, 1]]
      });
      for (const sx of [-1, 1]) {
        superEllipsoid(mb, [0.004 + sx * 0.023, HY(1.728) + sx * 0.003, -0.084], 0.0115, 0.0062, 0.0045, 0.85, 0.95, {
          nu: isNear ? 8 : 5, nv: 2, mat: darkSocketMat, ao: 0.28, rot: rotZ(sx * -0.16 + 0.12), weights: () => [[BONE.HEAD, 1]]
        });
      }
    }
    } // end procedural head fallback

    // ------------------------------------------------------------------------
    // D. SLOPED-SHOULDER ARMS, THICK-CUFFED SLEEVES & MAKEHUMAN / 5-FINGER HANDS
    // ------------------------------------------------------------------------
    const isRolledSleeves = (spec.style === 'apron' || spec.style === 'artisan_smock');
    const hasShoulderCape = (
      spec.style === 'cassock' || spec.style === 'watch_captain' ||
      spec.style === 'shawl_dress' || spec.style === 'mourning_dress' ||
      spec.style === 'hooded_cloak' || spec.style === 'rain_cape' || spec.style === 'rain_cape_skirt'
    );
    const isPianist = (spec.prop === 'piano_pose');
    const isBasket = (spec.prop === 'rose_basket');
    const isManuscript = (spec.prop === 'candle_manuscript');
    const isHalberd = (spec.prop === 'halberd_lantern');
    const isBauta = (spec.prop === 'bauta_chisel');

    for (const side of [-1, 1]) {
      const armB = side < 0 ? BONE.ARM_L : BONE.ARM_R;
      const shIn = [side * (hasShoulderCape ? 0.120 : 0.132) * wFrac, YM(1.385), 0.004];
      const shCap = [side * (hasShoulderCape ? 0.150 : 0.176) * wFrac, YM(1.344), 0.004];
      const el = isPianist
        ? (side < 0 ? [-0.165, S(1.11), -0.09] : [0.24, S(1.14), -0.05])
        : isHalberd
          ? (side < 0 ? [-0.20, S(1.13), -0.03] : [0.212 * wFrac, S(1.12), 0.008])
          : isBauta
            ? [side * 0.174, S(1.11), -0.03]
            : [side * 0.198 * wFrac, S(1.12), 0.014];
      const wr = isPianist
        ? (side < 0 ? [-0.15, S(1.29), -0.37] : [0.095, S(1.20), -0.235])
        : isHalberd
          ? (side < 0 ? [-0.195, S(1.03), -0.21] : [0.262, S(0.95), -0.095])
          : isBauta
            ? (side < 0 ? [-0.125, S(1.00), -0.195] : [0.125, S(1.00), -0.195])
            : (isBasket || isManuscript)
              ? [side * 0.162, S(0.950), -0.145]
              : [side * 0.198 * wFrac, S(0.935), -0.105];
      const cuffDir = vnorm(vsub(wr, el));

      if (isRolledSleeves) {
        // Upper shirt/velvet sleeve with thick rolled-cuff torus ring + bare forearm (CHAR_SKIN when preset active!)
        const midEl = vlerp(shCap, el, 0.85);
        const upperRolledMat = (spec.style === 'artisan_smock') ? primMat : accMat;
        const rolledFold = (th, sVal) => (
          0.0032 * smooth(0.18, 0.32, sVal) * Math.sin(th * 5.0 + sVal * 65.0 + side * 0.7) +
          0.0020 * Math.sin(th * 3.0 - sVal * 24.0) * smooth(0.06, 0.24, sVal)
        );
        chainLoft(mb, {
          chain: [shIn, shCap, midEl],
          sStart: 0.0, sEnd: 0.33, dome: 0.024, lip: 0.012, ellZ: 1.06,
          fold: rolledFold,
          prof: [[0, 0.036], [0.05, 0.053], [0.14, 0.050], [0.26, 0.046], [0.33, 0.051]],
          nu: segLimb, nv: isNear ? 9 : 3, mat: upperRolledMat,
          ao: (u, v, p, sVal) => clamp(0.88 + rolledFold(u * TAU, sVal !== undefined ? sVal : v * 0.33) * 18.0, 0.54, 0.98),
          uvScale: [3.2, 2.8],
          weights: (sVal) => {
            const t = smooth(0.0, 0.12, sVal);
            return [[BONE.TORSO, 1 - t * 0.85], [armB, t * 0.85]];
          }
        });
        if (preset && charMats) {
          const forearmChain = [midEl, el, wr];
          surface(mb, (u, v) => {
            const pA = v < 0.5 ? vlerp(forearmChain[0], forearmChain[1], v * 2.0) : vlerp(forearmChain[1], forearmChain[2], (v - 0.5) * 2.0);
            const dA = vnorm(v < 0.5 ? vsub(forearmChain[1], forearmChain[0]) : vsub(forearmChain[2], forearmChain[1]));
            let ex = vsub([1, 0, 0], vsc(dA, dA[0]));
            if (vlen(ex) < 1e-4) ex = vsub([0, 1, 0], vsc(dA, dA[1]));
            ex = vnorm(ex);
            const ez = vnorm(vcross(dA, ex));
            const rF = lerp(isFemale ? 0.036 : 0.039, isFemale ? 0.022 : 0.025, Math.pow(v, 0.88));
            const th = u * TAU;
            return vadd(pA, vadd(vsc(ex, rF * Math.cos(th)), vsc(ez, rF * 1.06 * Math.sin(th))));
          }, {
            nu: segLimb, nv: isNear ? 6 : 3, mat: charMats.skin,
            ao: (u, v) => 0.78 + 0.14 * (1 - Math.abs(v - 0.5)),
            // Map onto clean neutral forearm skin region inside MakeHuman [0..0.75, 0..0.75] skin tile!
            uv: (u, v) => [lerp(0.11, 0.23, Math.abs(2.0 * u - 1.0)), lerp(0.14, 0.28, v)],
            weights: () => [[armB, 1]]
          });
        } else {
          chainLoft(mb, {
            chain: [midEl, el, wr],
            sStart: 0.01, sEnd: 0.28, dome: 0.014, noLip: true, ellZ: 1.05,
            prof: [[0, 0.039], [0.10, 0.037], [0.22, 0.031], [0.28, 0.025]],
            nu: segLimb, nv: isNear ? 6 : 3, mat: skinMat, ao: 0.88, uvScale: [2.6, 3.2],
            weights: () => [[armB, 1]]
          });
        }
      } else {
        // Full tailored sleeve with 3D inner-elbow creases + thick 180-deg rolled cuff wall & closed cuff trim!
        const sleeveMat = (spec.style === 'sailor_tunic') ? secMat : primMat;
        const l1 = vlen(vsub(shCap, shIn));
        const l2 = vlen(vsub(el, shCap));
        const l3 = vlen(vsub(wr, el));
        const totL = l1 + l2 + l3;
        const sElbow = l1 + l2;
        const sleeveFold = (th, sVal) => {
          const innerFace = Math.max(0, -Math.sin(th - side * 0.25));
          const elbowEnv = Math.exp(-Math.pow((sVal - sElbow) / 0.068, 2));
          const elbowCreases = 0.0044 * innerFace * elbowEnv * Math.cos((sVal - sElbow) * 105.0);
          const spiralDrape = 0.0022 * Math.sin(th * 3.0 + sVal * 18.0 * side + idPhase) * smooth(0.08, 0.20, sVal) * (1 - smooth(totL - 0.05, totL, sVal));
          const cuffGather = 0.0024 * Math.exp(-Math.pow((sVal - (totL - 0.045)) / 0.032, 2)) * Math.sin(th * 6.0);
          return elbowCreases + spiralDrape + cuffGather;
        };
        chainLoft(mb, {
          chain: [shIn, shCap, el, wr],
          sStart: 0.0, sEnd: totL, dome: 0.026, lip: 0.014, ellZ: 1.08,
          fold: sleeveFold,
          prof: hasShoulderCape
            ? [[0, 0.032], [0.048, 0.045 * wFrac + 0.003], [0.12, 0.048 * wFrac + 0.003], [0.24, 0.046], [0.38, 0.043], [0.50, 0.041], [totL, 0.035]]
            : [[0, 0.036], [0.048, 0.053], [0.12, 0.051], [0.24, 0.046], [0.38, 0.043], [0.50, 0.041], [totL, 0.035]],
          nu: segLimb, nv: isNear ? 12 : 4, uvScale: [3.2, 4.8],
          mat: (spec.style === 'sailor_tunic')
            ? (u, v, p) => (Math.floor((p[1] - S(0.92)) / S(0.068)) % 2 === 0 ? sailorStripeMat : primMat)
            : (isOutdoor
              ? (u, v) => {
                const outerCrown = Math.max(0, side * Math.cos(u * TAU)) * 0.55 + smooth(0.60, 0.12, v) * 0.45;
                return lerpNpcMat(sleeveMat, primWetCrownMat, clamp(outerCrown * 0.72, 0, 0.72));
              }
              : sleeveMat),
          ao: (u, v, p, sVal) => {
            const sf = sleeveFold(u * TAU, sVal !== undefined ? sVal : v * totL);
            return clamp(0.86 - 0.14 * smooth(0.84, 0.90, v) + sf * 18.0, 0.44, 0.98);
          },
          weights: (sVal) => {
            const t = smooth(0.0, 0.12, sVal);
            return [[BONE.TORSO, 1 - t * 0.85], [armB, t * 0.85]];
          }
        });
        if (spec.style === 'tailcoat' || spec.style === 'waistcoat' || spec.style === 'cassock' || spec.style === 'watch_captain' || (isNear && (spec.style === 'rain_cape' || spec.style === 'rain_cape_skirt'))) {
          const c0 = vadd(wr, vsc(cuffDir, -0.022));
          const c1 = vadd(wr, vsc(cuffDir, 0.008));
          const cuffMat = (spec.style === 'watch_captain') ? accMat : ((spec.style === 'rain_cape' || spec.style === 'rain_cape_skirt') ? leatherBeltMat : accMat);
          tubeSeg(mb, c0, c1, 0.035, spec.style === 'tailcoat' ? 0.038 : 0.035, isNear ? 12 : 6, 3, cuffMat, 0.92, 0, () => [[armB, 1]], true);
        }
      }

      // MakeHuman Realistic Hand (part 4/5) posed onto prop-gripping wrist (or procedural fallback)
      const isFolio = (spec.prop === 'nocturne_folio');
      const isRelaxedSideHand = (isHalberd && side > 0) || (side < 0 && !isPianist && !isBasket && !isManuscript && !isHalberd && !isBauta);
      const handCurl = isPianist
        ? (side < 0 ? 0.54 : 0.68)
        : isRelaxedSideHand
          ? 0.28
          : (isBauta ? (side < 0 ? 0.44 : 0.62) : (isFolio && side > 0 ? 0.50 : (side > 0 ? 0.72 : 0.42)));
      const handRot = isPianist
        ? (side < 0 ? m3Mul(rotX(-0.35), rotZ(0.42)) : m3Mul(rotX(0.28), rotY(-0.45)))
        : ((isBasket || isManuscript || (isFolio && side > 0))
          ? m3Mul(rotX(0.30), rotY(side * -0.24))
          : m3Mul(rotY(side * -0.42), rotZ(side * -0.08)));

      let emittedMHHand = false;
      if (isNear && preset && charMats) {
        emittedMHHand = emitHumanPresetHand(mb, preset, side, wr, cuffDir, handRot, handCurl, armB, charMats.skin, isRolledSleeves, isNear);
      }
      if (!emittedMHHand) {
        buildArticulatedHand(mb, wr, side, handCurl, armB, (charMats && charMats.skin) || skinMat, isNear, {
          scale: isFemale ? 0.89 : 0.96,
          knuckleMat: (charMats && charMats.skin) || knuckleSkinMat,
          pianoPose: isPianist,
          rot: handRot
        });
      }
    }

    // ------------------------------------------------------------------------
    // E. SIGNATURE PROPS FOR ALL 8 CAST NPCs (Gripped by 5-Finger Hands)
    // ------------------------------------------------------------------------
    const prop = spec.prop || 'none';
    if (prop === 'thurible') {
      // Sacristan: Ornate swinging brass thurible in right hand + church keys in left
      const hx = 0.21, hy = S(0.90), hz = -0.125;
      tubeSeg(mb, [hx, hy, hz], [hx, hy - S(0.16), hz], 0.003, 0.003, 4, 1, brassMat, 0.92, 0, () => [[BONE.PROP, 1]], false);
      tubeSeg(mb, [hx - 0.018, hy - S(0.06), hz], [hx - 0.035, hy - S(0.22), hz], 0.0025, 0.0025, 4, 1, brassMat, 0.90, 0, () => [[BONE.PROP, 1]], false);
      tubeSeg(mb, [hx + 0.018, hy - S(0.06), hz], [hx + 0.035, hy - S(0.22), hz], 0.0025, 0.0025, 4, 1, brassMat, 0.90, 0, () => [[BONE.PROP, 1]], false);
      // Censer bowl + glowing incense core + pierced lid
      superEllipsoid(mb, [hx, hy - S(0.25), hz], 0.044, 0.036, 0.044, 0.85, 1.0, {
        nu: isNear ? 10 : 6, nv: 4, mat: brassMat, ao: 0.94, weights: () => [[BONE.PROP, 1]]
      });
      superEllipsoid(mb, [hx, hy - S(0.215), hz], 0.032, 0.014, 0.032, 0.9, 1.0, {
        nu: 8, nv: 3, mat: flameMat, ao: 1.0, em: 2.2, weights: () => [[BONE.PROP, 1]]
      });
      superEllipsoid(mb, [hx, hy - S(0.185), hz], 0.038, 0.030, 0.038, 0.85, 1.0, {
        nu: isNear ? 10 : 6, nv: 3, mat: brassMat, ao: 0.92, weights: () => [[BONE.PROP, 1]]
      });
      // Left hand brass key ring
      tubeSeg(mb, [-0.21, S(0.88), -0.13], [-0.21, S(0.82), -0.13], 0.004, 0.004, 4, 1, brassMat, 0.94, 0, () => [[BONE.ARM_L, 1]], true);
    } else if (prop === 'pocket_watch') {
      // Watchmaker: Open Victorian brass pocket watch with luminous dial
      const wx = 0.21, wy = S(0.91), wz = -0.16;
      tubeSeg(mb, [wx, wy, wz], [wx, wy, wz - 0.016], 0.038, 0.038, isNear ? 14 : 8, 2, brassMat, 0.96, 0, () => [[BONE.PROP, 1]], true);
      superEllipsoid(mb, [wx, wy, wz - 0.018], 0.030, 0.030, 0.004, 0.9, 1.0, {
        nu: isNear ? 12 : 6, nv: 3, mat: paperMat, ao: 1.0, em: 0.70, weights: () => [[BONE.PROP, 1]]
      });
      // Hinged open watch lid angled above
      superEllipsoid(mb, [wx, wy + 0.044, wz - 0.005], 0.035, 0.005, 0.035, 0.85, 1.0, {
        nu: 10, nv: 2, mat: brassMat, ao: 0.95, rot: rotX(-0.35), weights: () => [[BONE.PROP, 1]]
      });
    } else if (prop === 'candle_manuscript') {
      // Archivist: Open candle-lit manuscript cradled in hands
      for (const side of [-1, 1]) {
        surface(mb, (u, v) => {
          const px = side * lerp(0.004, 0.115, u);
          const pz = lerp(-0.12, -0.28, v);
          const arch = 0.012 * Math.sin(u * PI);
          return [px, S(0.925) + arch + v * 0.045, pz];
        }, {
          nu: 4, nv: 3, mat: paperMat, em: 0.55, ao: 0.96,
          outAt: [0.5, 0.5, [0, 1, 0]], weights: () => [[BONE.PROP, 0.7], [BONE.ARM_L, 0.3]]
        });
      }
      // Small brass candle holder & wax taper + glowing flame on right corner
      tubeSeg(mb, [0.145, S(0.92), -0.17], [0.145, S(0.99), -0.17], 0.010, 0.009, 6, 2, paperMat, 0.96, 0.25, () => [[BONE.PROP, 1]], true);
      superEllipsoid(mb, [0.145, S(1.01), -0.17], 0.007, 0.016, 0.007, 0.9, 1.0, {
        nu: 6, nv: 3, mat: flameMat, ao: 1.0, em: 3.2, weights: () => [[BONE.PROP, 1]]
      });
    } else if (prop === 'nocturne_folio') {
      // Bookseller: Leather-bound Nocturne folio with gilded spine + rolled score (lifted cleanly into palm cradle z:-0.22..-0.145, y:S(0.955..0.985))
      surface(mb, (u, v) => {
        const ang = u * PI;
        const x = lerp(0.11, 0.25, v);
        return [x, S(0.955) + S(0.030) * Math.sin(ang), -0.1825 - 0.0375 * Math.cos(ang)];
      }, {
        nu: 6, nv: 4, mat: goldMat, ao: 0.90,
        outAt: [0.5, 0.5, [0, 1, 0]], weights: () => [[BONE.PROP, 1]]
      });
      tubeSeg(mb, [0.12, S(0.968), -0.178], [0.24, S(0.968), -0.178], 0.014, 0.014, 8, 2, paperMat, 0.95, 0.25, () => [[BONE.PROP, 1]], true);
    } else if (prop === 'rose_basket') {
      // Florist Violetta: Woven willow basket of multi-petal white roses
      const bx = 0.02, by = S(0.86), bz = -0.21;
      // Curved woven basket bowl
      surface(mb, (u, v) => {
        const th = u * TAU;
        const y = by + lerp(-0.075, 0.055, v);
        const rx = lerp(0.085, 0.135, Math.pow(v, 0.7));
        const rz = lerp(0.065, 0.105, Math.pow(v, 0.7));
        const weave = 0.003 * Math.sin(th * 12 + v * 14);
        return [bx + (rx + weave) * Math.cos(th), y, bz + (rz + weave) * Math.sin(th)];
      }, {
        nu: isNear ? 16 : 8, nv: isNear ? 5 : 3, mat: goldMat, ao: (u, v) => 0.70 + 0.25 * v,
        weights: () => [[BONE.PROP, 0.6], [BONE.ARM_L, 0.4]]
      });
      // Arched willow handle hooked toward right hand
      surface(mb, (u, v) => {
        const a = lerp(0.05, PI - 0.05, v);
        const cx = bx + 0.125 * Math.cos(a);
        const cy = by + 0.050 + 0.135 * Math.sin(a);
        const th = u * TAU, r = 0.008;
        return [cx + r * Math.cos(a) * Math.cos(th), cy + r * Math.sin(a) * Math.cos(th), bz + r * Math.sin(th)];
      }, {
        nu: 6, nv: isNear ? 10 : 5, mat: goldMat, ao: 0.88,
        outAt: [0.0, 0.5, [0, 1, 0]], weights: () => [[BONE.PROP, 0.6], [BONE.ARM_L, 0.4]]
      });
      // Bed of 5 multi-petal white roses inside basket
      const roseOffsets = [[-0.055, 0.065, -0.02], [0.0, 0.078, -0.035], [0.055, 0.065, -0.02], [-0.032, 0.068, 0.025], [0.032, 0.068, 0.025]];
      for (let ri = 0; ri < roseOffsets.length; ri++) {
        const ro = roseOffsets[ri];
        buildWhiteRoseCluster(mb, bx + ro[0], by + ro[1], bz + ro[2], 0.95, BONE.PROP, roseMat, leafMat, isNear);
      }
    } else if (prop === 'oar_lantern') {
      // Gondolier: Long carved wooden Noctavian oar + brass mooring lantern
      tubeSeg(mb, [0.22, S(0.08), -0.15], [0.20, S(1.88), -0.10], 0.020, 0.017, isNear ? 10 : 6, 4, woodMat, 0.90, 0, () => [[BONE.PROP, 1]], true);
      // Carved oar paddle blade
      superEllipsoid(mb, [0.22, S(0.24), -0.155], 0.058, S(0.22), 0.010, 0.55, 0.75, {
        nu: isNear ? 10 : 6, nv: 4, mat: woodMat, ao: 0.88, weights: () => [[BONE.PROP, 1]]
      });
      // Mooring lantern in left hand
      tubeSeg(mb, [-0.21, S(0.75), -0.14], [-0.21, S(0.88), -0.14], 0.048, 0.048, 6, 1, flameMat, 1.0, 2.8, () => [[BONE.ARM_L, 1]], false);
      superEllipsoid(mb, [-0.21, S(0.89), -0.14], 0.060, 0.018, 0.060, 0.85, 1.0, {
        nu: 6, nv: 2, mat: brassMat, ao: 0.92, weights: () => [[BONE.ARM_L, 1]]
      });
    } else if (prop === 'piano_pose') {
      // Pianist Julian: Sculpted 19th-century mahogany & ebony concert violin + pernambuco & horsehair bow
      const mahoganyMat = mb.mat(4, 0.44, 0.15, 0.08);
      const ebonyMat = mb.mat(4, 0.09, 0.08, 0.09);
      const bowWoodMat = mb.mat(6, 0.48, 0.22, 0.11);
      const bowHairMat = mb.mat(15, 0.95, 0.93, 0.89);

      // Violin rests cleanly at sloped left collarbone/chin (clear of torso/lapel) and runs through left hand cradle
      const vButt = [-0.122, S(1.438), -0.112];
      const vScroll = [-0.165, S(1.240), -0.470];
      const vAxis = vnorm(vsub(vScroll, vButt));
      const vRight = vnorm(vcross(vAxis, [-0.26, 0.96, 0.0]));
      const vUp = vnorm(vcross(vRight, vAxis));
      const bodyLen = 0.255;
      const bodyWeights = (u, v) => {
        const wA = smooth(0.15, 0.85, v);
        return [[BONE.TORSO, 1 - wA], [BONE.ARM_L, wA]];
      };
      const neckWeights = () => [[BONE.ARM_L, 1]];

      // Sculpted figure-8 concert violin body (lower bout, C-bout waist, upper bout, arched spruce/mahogany belly)
      surface(mb, (u, v) => {
        const th = u * TAU;
        const sPos = v * bodyLen;
        const endCap = Math.sin(v * PI);
        const lowerB = 0.082 * Math.exp(-Math.pow((v - 0.24) / 0.20, 2));
        const upperB = 0.068 * Math.exp(-Math.pow((v - 0.80) / 0.18, 2));
        const waistC = 0.030 * Math.exp(-Math.pow((v - 0.54) / 0.10, 2));
        const halfW = Math.max(0.012, (lowerB + upperB - waistC) * Math.pow(endCap, 0.35));
        const ribH = 0.0165 * Math.pow(endCap, 0.25);
        const arch = 0.0085 * Math.pow(endCap, 0.6) * Math.max(0, Math.sin(th));
        const px = halfW * Math.cos(th);
        const py = ribH * Math.sin(th) + arch;
        return vadd(vButt, vadd(vsc(vAxis, sPos), vadd(vsc(vRight, px), vsc(vUp, py))));
      }, {
        nu: isNear ? 16 : 10, nv: isNear ? 8 : 4, mat: mahoganyMat,
        ao: (u, v) => 0.72 + 0.22 * Math.max(0, Math.sin(u * TAU)) * Math.sin(v * PI),
        uvScale: [0.6, 0.8],
        outAt: [0.25, 0.5, vUp],
        weights: bodyWeights
      });

      // Ebony chinrest (left lower bout) & tailpiece
      superEllipsoid(
        mb,
        vadd(vButt, vadd(vsc(vAxis, 0.042), vadd(vsc(vRight, -0.034), vsc(vUp, 0.022)))),
        0.026, 0.006, 0.032, 0.85, 0.95,
        { nu: 6, nv: 3, mat: ebonyMat, ao: 0.84, weights: () => [[BONE.TORSO, 0.8], [BONE.ARM_L, 0.2]] }
      );
      tubeSeg(
        mb,
        vadd(vButt, vadd(vsc(vAxis, 0.012), vsc(vUp, 0.021))),
        vadd(vButt, vadd(vsc(vAxis, 0.105), vsc(vUp, 0.025))),
        0.008, 0.012, 5, 1, ebonyMat, 0.84, 0, () => [[BONE.TORSO, 0.65], [BONE.ARM_L, 0.35]], true
      );

      // Carved brass/maple bridge standing on belly
      const bridgeBase = vadd(vButt, vadd(vsc(vAxis, 0.145), vsc(vUp, 0.023)));
      tubeSeg(
        mb,
        vadd(bridgeBase, vsc(vRight, -0.018)),
        vadd(bridgeBase, vadd(vsc(vRight, 0.018), vsc(vUp, 0.002))),
        0.0045, 0.0045, 4, 1, brassMat, 0.94, 0, () => [[BONE.TORSO, 0.5], [BONE.ARM_L, 0.5]], true
      );
      tubeSeg(
        mb,
        vadd(bridgeBase, vsc(vRight, -0.014)),
        vadd(bridgeBase, vadd(vsc(vRight, -0.014), vsc(vUp, 0.014))),
        0.003, 0.003, 4, 1, brassMat, 0.94, 0, () => [[BONE.TORSO, 0.5], [BONE.ARM_L, 0.5]], false
      );
      tubeSeg(
        mb,
        vadd(bridgeBase, vsc(vRight, 0.014)),
        vadd(bridgeBase, vadd(vsc(vRight, 0.014), vsc(vUp, 0.014))),
        0.003, 0.003, 4, 1, brassMat, 0.94, 0, () => [[BONE.TORSO, 0.5], [BONE.ARM_L, 0.5]], false
      );

      // Mahogany neck & dark ebony fingerboard extending into left hand cradle
      const neckStart = vadd(vButt, vsc(vAxis, 0.245));
      const neckEnd = vadd(vButt, vsc(vAxis, 0.375));
      tubeSeg(mb, neckStart, neckEnd, 0.0115, 0.0095, isNear ? 8 : 5, 2, mahoganyMat, 0.88, 0, neckWeights, false);
      tubeSeg(
        mb,
        vadd(vButt, vadd(vsc(vAxis, 0.175), vsc(vUp, 0.026))),
        vadd(neckEnd, vsc(vUp, 0.010)),
        0.014, 0.010, isNear ? 6 : 4, 2, ebonyMat, 0.85, 0,
        () => [[BONE.ARM_L, 0.75], [BONE.TORSO, 0.25]], true
      );

      // Pegbox, carved scroll & 4 brass tuning pegs
      const pegMid = vadd(vButt, vsc(vAxis, 0.405));
      const scrollCenter = vadd(vButt, vadd(vsc(vAxis, 0.440), vsc(vUp, -0.004)));
      tubeSeg(mb, neckEnd, pegMid, 0.010, 0.009, 6, 1, mahoganyMat, 0.86, 0, neckWeights, true);
      superEllipsoid(mb, scrollCenter, 0.011, 0.014, 0.014, 0.85, 0.95, {
        nu: isNear ? 8 : 5, nv: 3, mat: mahoganyMat, ao: 0.84, weights: neckWeights
      });
      if (isNear) {
        for (let pi = 0; pi < 4; pi++) {
          const sideP = (pi % 2 === 0) ? -1 : 1;
          const pPos = vadd(neckEnd, vsc(vAxis, 0.012 + pi * 0.010));
          tubeSeg(mb, pPos, vadd(pPos, vsc(vRight, sideP * 0.022)), 0.0024, 0.0036, 4, 1, brassMat, 0.95, 0, neckWeights, true);
        }
      }

      // Pernambuco & horsehair violin bow gripped by right 5-finger hand
      const bowFrog = [0.092, S(1.190), -0.252];
      const bowContact = vadd(bridgeBase, vsc(vUp, 0.014));
      const bowDir = vnorm(vsub(bowContact, bowFrog));
      const bowTip = vadd(bowFrog, vsc(bowDir, 0.62));
      const bowWeights = () => [[BONE.ARM_R, 1]];
      // Ebony frog + brass adjuster screw
      superEllipsoid(mb, bowFrog, 0.010, 0.009, 0.016, 0.8, 0.9, {
        nu: 6, nv: 2, mat: ebonyMat, ao: 0.86, weights: bowWeights
      });
      tubeSeg(mb, vadd(bowFrog, vsc(bowDir, -0.022)), bowFrog, 0.0045, 0.0045, 5, 1, brassMat, 0.95, 0, bowWeights, true);
      // Tapered pernambuco stick + horsehair ribbon across strings
      tubeSeg(mb, vadd(bowFrog, vsc(vUp, 0.010)), vadd(bowTip, vsc(vUp, 0.006)), 0.0048, 0.0028, isNear ? 6 : 4, 2, bowWoodMat, 0.90, 0, bowWeights, true);
      tubeSeg(mb, bowFrog, bowTip, 0.0030, 0.0024, 4, 1, bowHairMat, 0.96, 0.06, bowWeights, false);
    } else if (prop === 'storm_lantern_wreath') {
      // Cemetery Keeper: Hexagonal brass storm lantern + white-rose memorial wreath
      const lx = 0.215, ly = S(0.81), lz = -0.15;
      tubeSeg(mb, [lx, ly - 0.07, lz], [lx, ly + 0.07, lz], 0.048, 0.048, 6, 1, flameMat, 1.0, 3.0, () => [[BONE.PROP, 1]], false);
      superEllipsoid(mb, [lx, ly + 0.085, lz], 0.064, 0.022, 0.064, 0.85, 1.0, {
        nu: 6, nv: 2, mat: brassMat, ao: 0.92, weights: () => [[BONE.PROP, 1]]
      });
      superEllipsoid(mb, [lx, ly - 0.080, lz], 0.058, 0.015, 0.058, 0.85, 1.0, {
        nu: 6, nv: 2, mat: ironMat, ao: 0.84, weights: () => [[BONE.PROP, 1]]
      });
      // Bail handle up into right hand
      tubeSeg(mb, [lx, ly + 0.10, lz], [lx, S(0.93), -0.125], 0.004, 0.004, 4, 1, brassMat, 0.90, 0, () => [[BONE.PROP, 1]], false);
      // White-rose wreath in left hand
      surface(mb, (u, v) => {
        const a = u * TAU, b = v * TAU;
        const R = 0.078, r = 0.018;
        return [-0.195 + (R + r * Math.cos(b)) * Math.cos(a), S(0.84) + (R + r * Math.cos(b)) * Math.sin(a), -0.14 + r * Math.sin(b)];
      }, { nu: isNear ? 14 : 8, nv: 4, wrapV: true, mat: leafMat, ao: 0.88, weights: () => [[BONE.ARM_L, 1]] });
      buildWhiteRoseCluster(mb, -0.195, S(0.91), -0.155, 0.85, BONE.ARM_L, roseMat, leafMat, isNear);
      buildWhiteRoseCluster(mb, -0.265, S(0.82), -0.145, 0.80, BONE.ARM_L, roseMat, leafMat, isNear);
    } else if (prop === 'halberd_lantern') {
      // Gate Captain Lorenzo: Plumb-vertical wrought-iron Noctavian Halberd planted firmly on cobblestones at right side (hx = 0.315, hz = -0.075, weighted to BONE.PELVIS so pole never tilts across face!) + glowing hexagonal brass watch-lantern in left hand!
      const hx = 0.315, hz = -0.075;
      const wHalberd = () => [[BONE.PELVIS, 1]];
      // 2.12m ash-wood halberd polearm shaft + brass socket ferrules + crimson silk tassel
      tubeSeg(mb, [hx, S(0.01), hz], [hx, S(1.74), hz], 0.017, 0.016, isNear ? 10 : 6, 4, woodMat, 0.88, 0, wHalberd, true);
      tubeSeg(mb, [hx, S(1.68), hz], [hx, S(1.78), hz], 0.021, 0.019, isNear ? 10 : 6, 2, goldMat, 0.95, 0, wHalberd, false);
      tubeSeg(mb, [hx + 0.012, S(1.68), hz - 0.008], [hx + 0.028, S(1.56), hz - 0.014], 0.008, 0.015, 6, 2, accMat, 0.90, 0, wHalberd, true);
      // Central forged-steel spear spike (y = 1.78..2.14m, cleanly below 2.38m porch canopy)
      tubeSeg(mb, [hx, S(1.78), hz], [hx, S(2.14), hz], 0.014, 0.002, isNear ? 6 : 4, 3, steelBladeMat, 0.92, 0, wHalberd, true);
      // Curved Noctavian crescent axe blade angled slightly outboard-forward (+X / -Z) with rear fluke pointing +Z backward (100% clear of head & shako!)
      const bxDir = 0.28, bzDir = -0.96;
      const nxDir = 0.96, nzDir = 0.28;
      surface(mb, (u, v) => {
        const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
        const y = lerp(S(1.72), S(1.98), v);
        const crescent = 0.092 + 0.052 * Math.cos((v - 0.5) * PI * 1.45);
        const reach = lerp(0.015, crescent, 0.5 + 0.5 * sn);
        const halfT = lerp(0.0055, 0.0012, 0.5 + 0.5 * sn);
        return [hx + bxDir * reach + nxDir * c * halfT, y, hz + bzDir * reach + nzDir * c * halfT];
      }, {
        nu: isNear ? 12 : 6, nv: isNear ? 6 : 3, mat: steelBladeMat, ao: 0.90, uvScale: [1.0, 1.2],
        outAt: [0.0, 0.5, [nxDir, 0, nzDir]], weights: wHalberd
      });
      tubeSeg(mb, [hx - bxDir * 0.012, S(1.86), hz - bzDir * 0.012], [hx - bxDir * 0.085, S(1.78), hz - bzDir * 0.085], 0.011, 0.0025, 5, 2, steelBladeMat, 0.88, 0, wHalberd, true);
      // Left-hand glowing hexagonal brass watch-lantern
      const lx = -0.195, ly = S(0.89), lz = -0.22;
      tubeSeg(mb, [lx, ly + 0.095, lz], [lx, S(1.02), -0.21], 0.004, 0.004, 5, 1, goldMat, 0.92, 0, () => [[BONE.ARM_L, 1]], false);
      superEllipsoid(mb, [lx, ly + 0.088, lz], 0.064, 0.024, 0.064, 0.82, 1.0, {
        nu: isNear ? 8 : 6, nv: 3, mat: goldMat, ao: 0.94, weights: () => [[BONE.ARM_L, 1]]
      });
      tubeSeg(mb, [lx, ly - 0.068, lz], [lx, ly + 0.068, lz], 0.048, 0.048, isNear ? 8 : 6, 1, flameMat, 1.0, 3.2, () => [[BONE.ARM_L, 1]], false);
      superEllipsoid(mb, [lx, ly - 0.078, lz], 0.058, 0.016, 0.058, 0.82, 1.0, {
        nu: isNear ? 8 : 6, nv: 2, mat: ironMat, ao: 0.86, weights: () => [[BONE.ARM_L, 1]]
      });
      if (isNear) {
        for (let ci = 0; ci < 6; ci++) {
          const ca = Math.cos((ci * TAU) / 6), sa = Math.sin((ci * TAU) / 6);
          tubeSeg(mb, [lx + ca * 0.056, ly - 0.074, lz + sa * 0.056], [lx + ca * 0.056, ly + 0.078, lz + sa * 0.056], 0.0032, 0.0032, 4, 1, goldMat, 0.90, 0, () => [[BONE.ARM_L, 1]], false);
        }
      }
    } else if (prop === 'bauta_chisel') {
      // Mask-Artisan Sofia: Carved ivory Noctavian Bauta mask cradled in left hand + brass-ferruled steel carving chisel in right hand!
      const mx = -0.085, my = S(1.015), mz = -0.245;
      // Iconic angular Noctavian Bauta mask with flared square upper-lip overhang, sharp nasal ridge & gilded forehead trim
      surface(mb, (u, v) => {
        const ang = lerp(-PI * 0.42, PI * 0.42, u);
        const y = my + lerp(-0.082, 0.088, v);
        const bautaLipFlare = 0.026 * smooth(0.32, 0.04, v) * Math.cos(ang * 0.75);
        const noseRidge = 0.022 * Math.exp(-Math.pow(ang / 0.19, 2)) * smooth(0.18, 0.65, v) * (1 - smooth(0.75, 0.98, v));
        const browArch = 0.009 * Math.exp(-Math.pow((v - 0.72) / 0.14, 2));
        const rx = 0.074 * (0.86 + 0.14 * Math.sin(v * PI * 0.85));
        const rz = 0.056 + bautaLipFlare + noseRidge + browArch;
        return [mx + rx * Math.sin(ang), y, mz - rz * Math.cos(ang)];
      }, {
        nu: isNear ? 16 : 8, nv: isNear ? 9 : 4,
        mat: (u, v) => (v > 0.88 ? goldMat : ivoryMaskMat),
        ao: (u, v) => 0.78 + 0.18 * v, uvScale: [1.4, 1.4],
        outAt: [0.5, 0.5, [0, 0.15, -1]], weights: () => [[BONE.ARM_L, 1]]
      });
      for (const sx of [-1, 1]) {
        superEllipsoid(mb, [mx + sx * 0.026, my + 0.024, mz - 0.055], 0.013, 0.008, 0.006, 0.8, 0.9, {
          nu: isNear ? 8 : 5, nv: 2, mat: darkSocketMat, ao: 0.26, weights: () => [[BONE.ARM_L, 1]]
        });
      }
      // Sculptor's walnut-handled brass-ferruled steel chisel in right hand poised toward the Bauta mask
      const cButt = [0.155, S(0.965), -0.175];
      const cFerrule = [0.065, S(1.005), -0.225];
      const cTip = [-0.015, S(1.028), -0.258];
      tubeSeg(mb, cButt, cFerrule, 0.011, 0.009, isNear ? 8 : 5, 2, woodMat, 0.90, 0, () => [[BONE.ARM_R, 1]], true);
      tubeSeg(mb, cFerrule, vlerp(cFerrule, cTip, 0.22), 0.0095, 0.0085, 6, 1, goldMat, 0.96, 0, () => [[BONE.ARM_R, 1]], false);
      tubeSeg(mb, vlerp(cFerrule, cTip, 0.22), cTip, 0.0065, 0.0025, 5, 2, steelBladeMat, 0.94, 0, () => [[BONE.ARM_R, 1]], true);
    }

    const refitPivots = [
      [0.0, hipY, 0.0],                                   // 0: PELVIS
      [0.0, hipY + 0.12 * s, 0.0],                        // 1: TORSO
      [0.0, neckY, 0.0],                                  // 2: HEAD
      [-0.174 * (wFrac / 0.94), shY, 0.0],                // 3: ARM_L
      [0.174 * (wFrac / 0.94), shY, 0.0],                 // 4: ARM_R
      [0.215, S(0.94), -0.13],                            // 5: PROP
      [0.0, shY + 0.005, 0.06],                           // 6: CLOAK
      [-0.088, hipY - 0.04 * s, 0.0],                     // 7: LEG_L
      [0.088, hipY - 0.04 * s, 0.0],                      // 8: LEG_R
      [0.215, S(0.94), -0.13]                             // 9: UMBRELLA
    ];
    return mb.compile({
      presetId: preset ? preset.id : null,
      metaHeadY: effHeadY,
      metaEyeY: effEyeY,
      metaHeadTopY: effHeadTopY,
      beaconOffsetY: effHeadTopY + (hg === 'shako_plume' ? 0.38 : (isHatted ? 0.26 : 0.22)),
      pivots: refitPivots
    });
  }

  // ==========================================================================
  // 6. ZERO-ALLOCATION BONE KINEMATICS & SKINNING HELPERS
  // ==========================================================================
  function setBoneMat(mats, b, m0, m1, m2, m3, m4, m5, m6, m7, m8, tx, ty, tz) {
    const o = b * 12;
    mats[o] = m0; mats[o + 1] = m1; mats[o + 2] = m2;
    mats[o + 3] = m3; mats[o + 4] = m4; mats[o + 5] = m5;
    mats[o + 6] = m6; mats[o + 7] = m7; mats[o + 8] = m8;
    mats[o + 9] = tx; mats[o + 10] = ty; mats[o + 11] = tz;
  }

  function composeBone(mats, b, parentB, px, py, pz, offX, offY, offZ, rx, ry, rz) {
    const crx = Math.cos(rx), srx = Math.sin(rx);
    const cry = Math.cos(ry), sry = Math.sin(ry);
    const crz = Math.cos(rz), srz = Math.sin(rz);

    const a00 = crz, a01 = -srz, a02 = 0;
    const a10 = crx * srz, a11 = crx * crz, a12 = -srx;
    const a20 = srx * srz, a21 = srx * crz, a22 = crx;

    const l00 = cry * a00 - sry * a20, l01 = cry * a01 - sry * a21, l02 = cry * a02 - sry * a22;
    const l10 = a10,                   l11 = a11,                   l12 = a12;
    const l20 = sry * a00 + cry * a20, l21 = sry * a01 + cry * a21, l22 = sry * a02 + cry * a22;

    const po = parentB * 12;
    const pm0 = mats[po], pm1 = mats[po + 1], pm2 = mats[po + 2];
    const pm3 = mats[po + 3], pm4 = mats[po + 4], pm5 = mats[po + 5];
    const pm6 = mats[po + 6], pm7 = mats[po + 7], pm8 = mats[po + 8];
    const ptx = mats[po + 9], pty = mats[po + 10], ptz = mats[po + 11];

    const m0 = pm0 * l00 + pm1 * l10 + pm2 * l20;
    const m1 = pm0 * l01 + pm1 * l11 + pm2 * l21;
    const m2 = pm0 * l02 + pm1 * l12 + pm2 * l22;
    const m3 = pm3 * l00 + pm4 * l10 + pm5 * l20;
    const m4 = pm3 * l01 + pm4 * l11 + pm5 * l21;
    const m5 = pm3 * l02 + pm4 * l12 + pm5 * l22;
    const m6 = pm6 * l00 + pm7 * l10 + pm8 * l20;
    const m7 = pm6 * l01 + pm7 * l11 + pm8 * l21;
    const m8 = pm6 * l02 + pm7 * l12 + pm8 * l22;

    const jx = px + offX, jy = py + offY, jz = pz + offZ;
    const wpx = pm0 * jx + pm1 * jy + pm2 * jz + ptx;
    const wpy = pm3 * jx + pm4 * jy + pm5 * jz + pty;
    const wpz = pm6 * jx + pm7 * jy + pm8 * jz + ptz;

    const tx = wpx - (m0 * px + m1 * py + m2 * pz);
    const ty = wpy - (m3 * px + m4 * py + m5 * pz);
    const tz = wpz - (m6 * px + m7 * py + m8 * pz);

    setBoneMat(mats, b, m0, m1, m2, m3, m4, m5, m6, m7, m8, tx, ty, tz);
  }

  function updateNPCPose(npc, time, windX, windZ, skipClothMicro) {
    const mats = npc.boneMats;
    const ph = npc.animPhase;
    const s = npc.spec.heightScale || 1.0;

    const cy = Math.cos(npc.yaw), sy = Math.sin(npc.yaw);
    const breath = Math.sin(ph);
    const sway = Math.sin(ph * 0.52 + npc.seed);
    const gesture = Math.sin(ph * 1.15 + npc.seed * 0.7);
    const gesture2 = Math.cos(ph * 0.85 + npc.seed * 1.3);

    const walkAmp = npc.isAmbient ? clamp(npc.walkSpeed / 1.15, 0, 1.15) : 0.0;
    const stride = Math.sin(npc.walkCycle) * walkAmp;
    const strideBob = Math.abs(Math.sin(npc.walkCycle)) * 0.024 * walkAmp;

    // Natural human contrapposto weight shift, spine S-curve, head tilt & idle breathing (breaks rigid mannequin symmetry!)
    const cSide = npc.isAmbient
      ? 0
      : (npc.spec.id === 'gate_captain' ? 1 : (((Math.round(npc.seed * 10) % 2) === 0) ? 1 : -1));
    const hipLocalX = (!npc.isAmbient ? cSide * 0.015 : 0.0) + sway * 0.008;
    const pelY = (!npc.isAmbient ? -0.003 : 0.0) + breath * 0.008 + strideBob;
    const pelRoll = sway * 0.022 + Math.cos(npc.walkCycle) * 0.022 * walkAmp;
    const pelYaw = sway * 0.028;

    setBoneMat(mats, BONE.PELVIS, cy, 0, -sy, 0, 1, 0, sy, 0, cy, npc.x + cy * hipLocalX, npc.y + pelY, npc.z + sy * hipLocalX);

    let torsoPitch = 0.022 + breath * 0.020 + 0.04 * walkAmp;
    let torsoYaw = (!npc.isAmbient ? -cSide * 0.068 : 0.0) + sway * 0.032 - stride * 0.05;
    let torsoRoll = (!npc.isAmbient ? cSide * 0.045 : 0.0) + pelRoll;
    let armLPitch = 0.09 + gesture * 0.04 - stride * 0.34;
    let armLRoll = -0.048 - (!npc.isAmbient && cSide > 0 ? 0.015 : 0.0);
    let armRPitch = 0.15 + gesture2 * 0.05 + stride * 0.30;
    let armRRoll = 0.048 + (!npc.isAmbient && cSide < 0 ? 0.015 : 0.0);
    let propPitch = gesture * 0.05;
    let propYaw = 0.0;

    if (npc.isAmbient) {
      // Raise right arm gently when holding open overhead umbrella; relax into cane swing when furled
      const uT = npc.umbrellaOpenT;
      armRPitch = lerp(0.16 + stride * 0.28, 0.92 + breath * 0.03, uT);
      armRRoll = lerp(0.05, 0.08, uT);
      propPitch = lerp(-0.08 + stride * 0.12, -0.78 + Math.sin(time * 1.7 + npc.seed) * 0.03, uT);
    } else {
      switch (npc.spec.id) {
        case 'gate_captain':
          torsoPitch = 0.022 + breath * 0.016;
          torsoYaw = -0.065 + sway * 0.022;
          armLPitch = 0.36 + Math.sin(ph * 0.72) * 0.05 + breath * 0.014; // holding up checkpoint watch-lantern
          armLRoll = -0.085;
          armRPitch = 0.11 + gesture2 * 0.025 + breath * 0.012;          // relaxed right arm & separated 5-finger hand
          armRRoll = 0.055;
          propPitch = 0.0;
          break;
        case 'mask_artisan':
          torsoPitch = 0.068 + breath * 0.018;
          torsoYaw = -cSide * 0.076 + sway * 0.026;
          armLPitch = 0.35 + breath * 0.022;                            // cradling carved ivory Bauta mask
          armRPitch = 0.40 + Math.sin(ph * 1.8) * 0.05;                 // fine chisel detailing gesture
          armLRoll = 0.075;
          armRRoll = -0.105 + Math.cos(ph * 1.8) * 0.04;
          break;
        case 'sacristan':
          torsoPitch = 0.05 + Math.sin(ph * 0.45) * 0.028;
          armLPitch = 0.30 + breath * 0.03;
          armRPitch = 0.22 + Math.sin(ph * 0.85) * 0.08;
          propPitch = Math.sin(ph * 1.65) * 0.14; // swinging thurible
          break;
        case 'watchmaker':
          torsoPitch = 0.11 + breath * 0.016;
          armLPitch = 0.38 + gesture * 0.03;
          armRPitch = 0.50 + Math.sin(ph * 1.4) * 0.05;
          armRRoll = -0.10;
          propPitch = Math.sin(ph * 1.4) * 0.05;
          break;
        case 'archivist':
          torsoPitch = 0.06 + breath * 0.018;
          armLPitch = 0.31 + gesture * 0.03;
          armRPitch = 0.35 + gesture2 * 0.03;
          armLRoll = 0.075;
          armRRoll = -0.085;
          break;
        case 'bookseller':
          torsoYaw = -cSide * 0.065 + sway * 0.045;
          armRPitch = 0.30 + Math.sin(ph * 1.2) * 0.07;
          propYaw = Math.sin(ph * 1.6) * 0.06;
          break;
        case 'florist':
          armLPitch = 0.27 + breath * 0.025;
          armRPitch = 0.30 + breath * 0.025;
          armLRoll = 0.095;
          armRRoll = -0.105;
          break;
        case 'pianist': {
          // Expressive Chopin Nocturne violin bowing phrasing
          const bowPhrase = Math.sin(time * 1.45);
          torsoPitch = 0.03 + Math.sin(ph * 0.65) * 0.025 + breath * 0.012;
          torsoYaw = -cSide * 0.045 + Math.sin(ph * 0.5) * 0.05;
          armLPitch = 0.04 + Math.sin(ph * 0.7) * 0.03;
          armLRoll = 0.02;
          armRPitch = 0.05 + bowPhrase * 0.14;
          armRRoll = -0.04 + bowPhrase * 0.08;
          propPitch = bowPhrase * 0.05;
          break;
        }
        case 'gondolier':
          torsoPitch = 0.03 + Math.sin(ph * 0.65) * 0.035;
          armLPitch = 0.24 + breath * 0.04;
          armRPitch = 0.20 + Math.sin(ph * 0.65) * 0.06;
          propPitch = Math.sin(ph * 0.65) * 0.05;
          break;
        case 'keeper':
          torsoPitch = 0.04 + breath * 0.02;
          armLPitch = 0.24 + breath * 0.03;
          armRPitch = 0.28 + Math.sin(ph * 0.75) * 0.05;
          propPitch = Math.sin(ph * 1.1) * 0.06;
          break;
        default:
          break;
      }

      // Round 13 Physical Story Gestures: speaking / pointing / beckoning / warn / solemn
      // Uses each character's free or light-prop arm so tall/two-handed props never clip faces!
      const gw = npc.gestureWeight || 0.0;
      const gMode = npc.gesture || 'idle';
      if (gw > 1e-3 && gMode !== 'idle') {
        const spId = npc.spec.id;
        const isViolin = (npc.spec.prop === 'piano_pose' || spId === 'pianist');
        const useRightArm = (spId === 'gate_captain');
        const lightBoth = (spId === 'mask_artisan' || spId === 'florist' || spId === 'archivist' || spId === 'librarian');
        const amp = isViolin ? 0.0 : (lightBoth ? 0.45 : 1.0);
        const waveA = Math.sin(time * 4.1 + npc.seed);
        const talkA = Math.sin(time * 2.7 + npc.seed);
        const talkB = Math.cos(time * 1.85 + npc.seed * 0.7);
        const ptBias = clamp(npc._gesturePointYaw || 0.0, -0.55, 0.55);

        let dPitch = 0.0, dRoll = 0.0, dTorsoP = 0.0, dTorsoY = 0.0;
        if (gMode === 'beckoning' || gMode === 'beckon') {
          dPitch = (0.52 + 0.14 * waveA) * gw * amp;
          dRoll = (-0.15 + 0.11 * Math.cos(time * 4.1 + npc.seed)) * gw * amp;
          dTorsoP = 0.032 * gw;
        } else if (gMode === 'pointing' || gMode === 'point') {
          dPitch = (0.76 + 0.04 * talkB) * gw * amp;
          dRoll = (-0.12 + ptBias * 0.35) * gw * amp;
          dTorsoP = 0.025 * gw;
          dTorsoY = clamp(ptBias * 0.28, -0.18, 0.18) * gw;
        } else if (gMode === 'warn') {
          dPitch = (0.64 + 0.06 * waveA) * gw * amp;
          dRoll = -0.16 * gw * amp;
          dTorsoP = -0.018 * gw;
        } else if (gMode === 'solemn') {
          dPitch = 0.42 * gw * amp;
          dRoll = -0.26 * gw * amp;
          dTorsoP = 0.048 * gw;
        } else {
          // 'speaking' / 'talk'
          dPitch = (0.28 + 0.13 * talkA + 0.06 * talkB) * gw * amp;
          dRoll = (-0.08 + 0.07 * talkB) * gw * amp;
          dTorsoP = (0.018 + 0.014 * talkA) * gw;
          dTorsoY = 0.028 * talkB * gw;
        }

        torsoPitch += dTorsoP;
        torsoYaw += dTorsoY;
        if (useRightArm || lightBoth) {
          armRPitch += dPitch;
          armRRoll += dRoll;
        } else if (!isViolin) {
          armLPitch += dPitch;
          armLRoll -= dRoll;
        }
      }
    }

    const customPiv = npc.pivots || null;
    const pvS = customPiv ? 1.0 : s;
    const piv = customPiv || BIND_PIVOTS;

    const pTor = piv[BONE.TORSO];
    composeBone(mats, BONE.TORSO, BONE.PELVIS, pTor[0], pTor[1] * pvS, pTor[2], 0, breath * 0.0085, -breath * 0.0035, torsoPitch, torsoYaw + pelYaw, torsoRoll);

    const speechNod = (npc.jawOpen || 0.0) * 0.024 + ((npc.gesture === 'solemn' ? 0.055 : 0.0) * (npc.gestureWeight || 0.0));
    const headRoll = (!npc.isAmbient ? -cSide * 0.072 : 0.0) + sway * 0.014 + gesture2 * 0.010;
    const headRestYaw = (!npc.isAmbient ? -torsoYaw * 0.55 : 0.0);
    const pHead = piv[BONE.HEAD];
    composeBone(
      mats, BONE.HEAD, BONE.TORSO,
      pHead[0], pHead[1] * pvS, pHead[2],
      0, breath * 0.002, 0,
      npc.headPitch - torsoPitch * 0.38 + breath * 0.012 + speechNod,
      npc.headYaw + headRestYaw,
      headRoll
    );

    const pArmL = piv[BONE.ARM_L];
    composeBone(mats, BONE.ARM_L, BONE.TORSO, pArmL[0], pArmL[1] * pvS, pArmL[2], 0, 0, 0, armLPitch, 0, armLRoll);

    const pArmR = piv[BONE.ARM_R];
    composeBone(mats, BONE.ARM_R, BONE.TORSO, pArmR[0], pArmR[1] * pvS, pArmR[2], 0, 0, 0, armRPitch, 0, armRRoll);

    const pProp = piv[BONE.PROP];
    composeBone(mats, BONE.PROP, BONE.ARM_R, pProp[0], pProp[1] * pvS, pProp[2], 0, 0, 0, propPitch, propYaw, 0);

    const pUmb = piv[BONE.UMBRELLA];
    composeBone(mats, BONE.UMBRELLA, BONE.ARM_R, pUmb[0], pUmb[1] * pvS, pUmb[2], 0, 0, 0, propPitch, propYaw, 0);

    const windMag = (npc.indoor || skipClothMicro) ? 0.014 : clamp(Math.hypot(windX, windZ) * 0.016, 0.012, 0.11);
    const cloakMicro = skipClothMicro ? 0.0 : (Math.sin(time * 2.1 + npc.seed) * windMag);
    const cloakSwing = cloakMicro + sway * 0.022 + Math.abs(stride) * 0.06;
    const pCloak = piv[BONE.CLOAK];
    composeBone(mats, BONE.CLOAK, BONE.PELVIS, pCloak[0], pCloak[1] * pvS, pCloak[2], 0, 0, 0, cloakSwing, 0, sway * 0.015 + (!npc.isAmbient ? cSide * 0.018 : 0.0));

    const legLPitch = npc.isAmbient
      ? stride * 0.42
      : (cSide > 0 ? (0.076 + sway * 0.010) : (-0.036 - sway * 0.008));
    const legRPitch = npc.isAmbient
      ? -stride * 0.42
      : (cSide > 0 ? (-0.036 - sway * 0.008) : (0.076 + sway * 0.010));
    const legLRoll = npc.isAmbient
      ? pelRoll * 0.35
      : (cSide > 0 ? -0.038 : -0.014) + pelRoll * 0.25;
    const legRRoll = npc.isAmbient
      ? -pelRoll * 0.35
      : (cSide > 0 ? 0.014 : 0.038) - pelRoll * 0.25;
    const pLegL = piv[BONE.LEG_L];
    composeBone(mats, BONE.LEG_L, BONE.PELVIS, pLegL[0], pLegL[1] * pvS, pLegL[2], 0, 0, 0, legLPitch, 0, legLRoll);

    const pLegR = piv[BONE.LEG_R];
    composeBone(mats, BONE.LEG_R, BONE.PELVIS, pLegR[0], pLegR[1] * pvS, pLegR[2], 0, 0, 0, legRPitch, 0, legRRoll);
  }

  // ==========================================================================
  // 7. COLLIDER NORMALIZATION FOR AMBIENT WALKERS (Zero-Alloc Runtime Push-Out)
  // ==========================================================================
  function normalizeColliders(o, buildingsList) {
    const walls = [];
    const obbs = [];
    const circles = [];

    if (Array.isArray(o.wallColliders)) {
      for (let i = 0; i < o.wallColliders.length; i++) {
        const w = o.wallColliders[i];
        if (!w || w.lintel) continue;
        const ax = w.ax, az = w.az, bx = w.bx, bz = w.bz;
        const abx = w.abx !== undefined ? w.abx : (bx - ax);
        const abz = w.abz !== undefined ? w.abz : (bz - az);
        const len2 = w.len2 !== undefined ? w.len2 : (abx * abx + abz * abz);
        const len = Math.sqrt(len2) || 1e-6;
        const halfT = w.halfT !== undefined ? w.halfT : ((w.thick !== undefined ? w.thick : 0.35) * 0.5);
        walls.push({
          ax, az, abx, abz, len2,
          nx: w.nx !== undefined ? w.nx : (-abz / len),
          nz: w.nz !== undefined ? w.nz : (abx / len),
          halfT,
          y0: w.y0 !== undefined ? w.y0 : -999,
          y1: w.y1 !== undefined ? w.y1 : 999
        });
      }
    }

    if (Array.isArray(o.obbColliders)) {
      for (let i = 0; i < o.obbColliders.length; i++) {
        const ob = o.obbColliders[i];
        if (!ob || ob.disabled) continue;
        const y = ob.yaw || 0;
        const rx = ob.rx !== undefined ? ob.rx : Math.cos(y);
        const rz = ob.rz !== undefined ? ob.rz : Math.sin(y);
        const fx = ob.fx !== undefined ? ob.fx : Math.sin(y);
        const fz = ob.fz !== undefined ? ob.fz : -Math.cos(y);
        const hx = Math.max(0.05, ob.hx || 0.5);
        const hz = Math.max(0.05, ob.hz || 0.5);
        obbs.push({
          cx: ob.cx, cz: ob.cz, rx, rz, fx, fz, hx, hz,
          rad: ob.rad !== undefined ? ob.rad : Math.hypot(hx, hz),
          y0: ob.y0 !== undefined ? ob.y0 : -999,
          y1: ob.y1 !== undefined ? ob.y1 : 999
        });
      }
    }

    // Fallback building outer shells if wallColliders were omitted
    if (walls.length === 0 && Array.isArray(buildingsList)) {
      for (let i = 0; i < buildingsList.length; i++) {
        const b = buildingsList[i];
        if (!b) continue;
        const y = b.yaw || 0;
        const rx = Math.cos(y), rz = Math.sin(y);
        const fx = Math.sin(y), fz = -Math.cos(y);
        const hx = (b.width || 6) * 0.5, hz = (b.depth || 6) * 0.5;
        obbs.push({
          cx: b.cx, cz: b.cz, rx, rz, fx, fz, hx, hz,
          rad: Math.hypot(hx, hz),
          y0: (b.floorY || 0) - 0.5,
          y1: (b.floorY || 0) + (b.interiorHeight || 6)
        });
      }
    }

    if (Array.isArray(o.colliders)) {
      for (let i = 0; i < o.colliders.length; i++) {
        const c = o.colliders[i];
        if (!c || typeof c.x !== 'number' || typeof c.z !== 'number') continue;
        circles.push(c);
      }
    }

    return { walls, obbs, circles };
  }

  function resolveWalkerObstacles(x, y, z, rad, env) {
    let px = x, pz = z, hit = false;
    const py0 = y + 0.15, py1 = y + 1.80;

    for (let iter = 0; iter < 2; iter++) {
      // 1. Wall segments
      const walls = env.walls;
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        if (w.y1 <= py0 || w.y0 >= py1) continue;
        const minDist = rad + w.halfT;
        let t = w.len2 > 1e-8 ? ((px - w.ax) * w.abx + (pz - w.az) * w.abz) / w.len2 : 0;
        t = clamp(t, 0, 1);
        const dx = px - (w.ax + w.abx * t);
        const dz = pz - (w.az + w.abz * t);
        const d2 = dx * dx + dz * dz;
        if (d2 < minDist * minDist) {
          if (d2 > 1e-10) {
            const d = Math.sqrt(d2);
            const push = minDist - d;
            px += (dx / d) * push;
            pz += (dz / d) * push;
          } else {
            px += w.nx * minDist;
            pz += w.nz * minDist;
          }
          hit = true;
        }
      }

      // 2. OBB props
      const obbs = env.obbs;
      for (let i = 0; i < obbs.length; i++) {
        const o = obbs[i];
        if (o.y1 <= py0 || o.y0 >= py1) continue;
        const dx = px - o.cx, dz = pz - o.cz;
        const bound = o.rad + rad;
        if (dx * dx + dz * dz > bound * bound) continue;
        const lx = dx * o.rx + dz * o.rz;
        const lz = dx * o.fx + dz * o.fz;
        const ex = lx - clamp(lx, -o.hx, o.hx);
        const ez = lz - clamp(lz, -o.hz, o.hz);
        const d2 = ex * ex + ez * ez;
        if (d2 < rad * rad) {
          let nlx = lx, nlz = lz;
          if (d2 > 1e-10) {
            const d = Math.sqrt(d2);
            const push = rad - d;
            nlx = lx + (ex / d) * push;
            nlz = lz + (ez / d) * push;
          } else {
            nlx = lx >= 0 ? o.hx + rad : -(o.hx + rad);
          }
          px = o.cx + nlx * o.rx + nlz * o.fx;
          pz = o.cz + nlx * o.rz + nlz * o.fz;
          hit = true;
        }
      }

      // 3. Cylindrical trees, lamps, pillars
      const circles = env.circles;
      for (let i = 0; i < circles.length; i++) {
        const c = circles[i];
        if (c.y1 !== undefined && c.y1 <= py0) continue;
        if (c.y0 !== undefined && c.y0 >= py1) continue;
        const minR = (c.r || 0.4) + rad;
        const dx = px - c.x, dz = pz - c.z;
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
        }
      }
    }

    return { x: px, z: pz, hit };
  }

  // R3: Passive location-based safe zones removed (no forcefield at objective doors or outdoor NPCs).
  // Player safety is strictly gated on active dialogue/puzzle (inDialogue === true).
  const BASE_SAFE_ZONE_BUILDING_IDS = [];

  function buildSafeBuildingSet() {
    return new Set();
  }

  function isInsideNpcSafeZone(_px, _py, _pz, _currentBuilding) {
    return false;
  }

  NS.SAFE_ZONE_BUILDING_IDS = BASE_SAFE_ZONE_BUILDING_IDS;
  NS.isInsideNpcSafeZone = isInsideNpcSafeZone;

  // ==========================================================================
  // 8. MAIN MANAGER FACTORY: NOCTURNE.createNPCManager(opts)
  // ==========================================================================
  NS.createNPCManager = function createNPCManager(opts) {
    const o = opts || {};
    const buildingsList = Array.isArray(o.buildings) ? o.buildings : (Array.isArray(NS.BUILDINGS) ? NS.BUILDINGS : []);
    const bldgById = Object.create(null);
    for (let i = 0; i < buildingsList.length; i++) {
      const b = buildingsList[i];
      if (b && b.id) bldgById[b.id] = b;
    }
    NS._safeBuildingsList = buildingsList;
    if (Array.isArray(o.doors)) {
      NS._safeZoneDoors = o.doors;
    } else if (o.interiors && Array.isArray(o.interiors.doors)) {
      NS._safeZoneDoors = o.interiors.doors;
    }

    const groundFn = typeof o.getWalkableHeight === 'function'
      ? o.getWalkableHeight
      : (typeof NS.getWalkableHeight === 'function' ? NS.getWalkableHeight : () => 0.0);

    const doorStates = o.doorStates || null;
    const envColliders = normalizeColliders(o, buildingsList);
    const waterFloorNpc = (typeof NS.WATER_Y === 'number' ? NS.WATER_Y : -1.25) + 0.25;
    const worldBoundNpc = (typeof NS.WORLD_BOUNDS === 'number' ? NS.WORLD_BOUNDS : 640.0) - 3.5;

    function isInsideBuildingFootprint(px, pz, b, margin) {
      if (!b) return true;
      const yw = b.yaw || 0;
      const c = Math.cos(yw), s = Math.sin(yw);
      const dx = px - (b.cx || 0), dz = pz - (b.cz || 0);
      const lx = dx * c + dz * s;
      const lz = dx * s - dz * c;
      const hw = Math.max(0.5, ((b.width || 8) * 0.5) - (margin || 0.55));
      const hd = Math.max(0.5, ((b.depth || 8) * 0.5) - (margin || 0.55));
      return Math.abs(lx) <= hw && Math.abs(lz) <= hd;
    }

    function isNpcPointBlocked(px, py, pz, rad) {
      const py0 = py + 0.16, py1 = py + 1.80;
      const walls = envColliders.walls;
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        if (w.y1 <= py0 || w.y0 >= py1) continue;
        const minDist = rad + w.halfT;
        let t = w.len2 > 1e-8 ? ((px - w.ax) * w.abx + (pz - w.az) * w.abz) / w.len2 : 0;
        t = clamp(t, 0, 1);
        const dx = px - (w.ax + w.abx * t);
        const dz = pz - (w.az + w.abz * t);
        if (dx * dx + dz * dz < minDist * minDist) return true;
      }
      const obbs = envColliders.obbs;
      for (let i = 0; i < obbs.length; i++) {
        const ob = obbs[i];
        if (ob.y1 <= py0 || ob.y0 >= py1) continue;
        const dx = px - ob.cx, dz = pz - ob.cz;
        const bound = ob.rad + rad;
        if (dx * dx + dz * dz > bound * bound) continue;
        const lx = dx * ob.rx + dz * ob.rz;
        const lz = dx * ob.fx + dz * ob.fz;
        const ex = lx - clamp(lx, -ob.hx, ob.hx);
        const ez = lz - clamp(lz, -ob.hz, ob.hz);
        if (ex * ex + ez * ez < rad * rad) return true;
      }
      const circles = envColliders.circles;
      for (let i = 0; i < circles.length; i++) {
        const c = circles[i];
        if (!c || c.disabled) continue;
        if (c.y1 !== undefined && c.y1 <= py0) continue;
        if (c.y0 !== undefined && c.y0 >= py1) continue;
        const minR = (c.r || 0.4) + rad;
        const dx = px - c.x, dz = pz - c.z;
        if (dx * dx + dz * dz < minR * minR) return true;
      }
      return false;
    }

    function snapNpcPointClear(px, refY, pz, rad, isIndoor, buildingId) {
      const r = rad !== undefined ? rad : NPC_COLLIDER_RADIUS;
      const bldg = (isIndoor && buildingId) ? bldgById[buildingId] : null;
      const evalCandidate = (tx, tz) => {
        if (!Number.isFinite(tx) || !Number.isFinite(tz) || Math.abs(tx) > worldBoundNpc || Math.abs(tz) > worldBoundNpc) return null;
        if (isIndoor) {
          if (bldg && !isInsideBuildingFootprint(tx, tz, bldg, r + 0.35)) return null;
          const iy = Number.isFinite(refY) ? refY : 0.10;
          if (isNpcPointBlocked(tx, iy, tz, Math.min(r, 0.36))) return null;
          return iy;
        }
        const gy = groundFn(tx, tz, Number.isFinite(refY) ? refY + 1.0 : undefined);
        if (!Number.isFinite(gy) || gy <= waterFloorNpc) return null;
        if (isNpcPointBlocked(tx, gy, tz, r)) return null;
        return gy;
      };

      const gy0 = evalCandidate(px, pz);
      if (gy0 !== null) return { x: px, y: gy0, z: pz, snapped: false };

      const baseY = Number.isFinite(refY) ? refY : (Number.isFinite(groundFn(px, pz)) ? groundFn(px, pz) : 0);
      const pushed = resolveWalkerObstacles(px, baseY, pz, r + 0.05, envColliders);
      if (pushed.hit) {
        const gyP = evalCandidate(pushed.x, pushed.z);
        if (gyP !== null) return { x: pushed.x, y: gyP, z: pushed.z, snapped: true };
      }

      const maxD = isIndoor ? 6.0 : 18.0;
      const stepD = isIndoor ? 0.45 : 0.85;
      for (let dist = stepD; dist <= maxD; dist += stepD) {
        for (let di = 0; di < 16; di++) {
          const ang = (di / 16) * TAU + dist * 0.21;
          const tx = px + Math.cos(ang) * dist;
          const tz = pz + Math.sin(ang) * dist;
          const gy = evalCandidate(tx, tz);
          if (gy !== null) return { x: tx, y: gy, z: tz, snapped: true };
        }
      }
      return { x: px, y: baseY, z: pz, snapped: false };
    }

    function isWalkerSegmentBlocked(ax, az, bx, bz, rad) {
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.1) return false;
      const steps = Math.max(2, Math.ceil(len / 0.80));
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const sx = ax + (bx - ax) * t;
        const sz = az + (bz - az) * t;
        const gy = groundFn(sx, sz);
        if (!Number.isFinite(gy) || gy <= waterFloorNpc) return true;
        if (isNpcPointBlocked(sx, gy, sz, rad)) return true;
      }
      return false;
    }

    function sanitizeWalkerWaypoints(rawWps, refY) {
      if (!Array.isArray(rawWps) || rawWps.length === 0) return null;
      const snapped = [];
      for (let i = 0; i < rawWps.length; i++) {
        const wp = rawWps[i];
        if (!wp) continue;
        const wx = Array.isArray(wp) ? Number(wp[0]) : Number(wp.x);
        const wz = Array.isArray(wp) ? Number(wp[1] !== undefined ? wp[1] : wp[2]) : Number(wp.z);
        if (!Number.isFinite(wx) || !Number.isFinite(wz)) continue;
        const cl = snapNpcPointClear(wx, refY, wz, NPC_COLLIDER_RADIUS + 0.02, false, null);
        snapped.push([Number(cl.x.toFixed(2)), Number(cl.z.toFixed(2))]);
      }
      if (snapped.length < 2) return snapped;

      // Insert 1-hop clear corner waypoints if a patrol segment crosses a solid Round 7 building block
      const expanded = [];
      for (let i = 0; i < snapped.length; i++) {
        const a = snapped[i];
        const b = snapped[(i + 1) % snapped.length];
        expanded.push(a);
        if (isWalkerSegmentBlocked(a[0], a[1], b[0], b[1], 0.34)) {
          const mx = (a[0] + b[0]) * 0.5, mz = (a[1] + b[1]) * 0.5;
          const dx = b[0] - a[0], dz = b[1] - a[1];
          const dl = Math.hypot(dx, dz) || 1;
          const px = -dz / dl, pz = dx / dl;
          const cands = [
            [a[0], b[1]], [b[0], a[1]],
            [mx + px * 5.5, mz + pz * 5.5], [mx - px * 5.5, mz - pz * 5.5],
            [mx + px * 11.0, mz + pz * 11.0], [mx - px * 11.0, mz - pz * 11.0]
          ];
          for (let ci = 0; ci < cands.length; ci++) {
            const cl = snapNpcPointClear(cands[ci][0], refY, cands[ci][1], NPC_COLLIDER_RADIUS, false, null);
            if (!isWalkerSegmentBlocked(a[0], a[1], cl.x, cl.z, 0.30) &&
                !isWalkerSegmentBlocked(cl.x, cl.z, b[0], b[1], 0.30)) {
              expanded.push([Number(cl.x.toFixed(2)), Number(cl.z.toFixed(2))]);
              break;
            }
          }
        }
      }
      return expanded;
    }

    function resolveStartY(spec) {
      if (spec.indoor && spec.buildingId) {
        const b = bldgById[spec.buildingId];
        if (b) {
          const baseOy = b.oy !== undefined ? b.oy : (b.floorY !== undefined ? b.floorY : 0.0);
          return baseOy + (spec.floorOffset !== undefined ? spec.floorOffset : 0.02);
        }
        if (Number.isFinite(spec.y)) return spec.y;
        return spec.buildingId === 'cathedral' ? 1.06 : 0.10;
      }
      if (Number.isFinite(spec.y)) return spec.y;
      const gy = groundFn(spec.x, spec.z);
      return Number.isFinite(gy) ? gy : 0.0;
    }

    // Dynamically merge authoritative NOCTURNE.CAST_ANCHORS (Array OR Object) & NOCTURNE.WALKER_LOOPS
    const rawCastSrc = (o.castAnchors !== undefined ? o.castAnchors : NS.CAST_ANCHORS);
    const castAnchorSrc = Array.isArray(rawCastSrc)
      ? rawCastSrc
      : (rawCastSrc && typeof rawCastSrc === 'object' ? Object.values(rawCastSrc) : null);
    const castById = Object.create(null);
    for (let i = 0; i < CAST_SPECS.length; i++) castById[CAST_SPECS[i].id] = CAST_SPECS[i];
    const CAST_ALIASES = {
      cathedral_priest: 'sacristan',
      librarian: 'archivist',
      cemetery_keeper: 'keeper',
      conductor: {
        style: 'tailcoat', prop: 'pocket_watch', headgear: 'cap_glasses_mustache',
        skin: [0.54, 0.44, 0.38], primary: [7, 0.16, 0.20, 0.30], secondary: [11, 1.04, 0.88, 0.56],
        accent: [15, 0.90, 0.88, 0.82], gold: [11, 1.06, 0.90, 0.60], hair: [7, 0.30, 0.26, 0.24],
        heightScale: 1.00
      },
      lighthouse_keeper: {
        style: 'hooded_cloak', prop: 'storm_lantern_wreath', headgear: 'cap',
        skin: [0.51, 0.41, 0.34], primary: [7, 0.19, 0.22, 0.28], secondary: [7, 0.46, 0.44, 0.40],
        accent: [4, 0.30, 0.32, 0.36], gold: [11, 1.05, 0.90, 0.62], hair: [7, 0.58, 0.56, 0.54],
        heightScale: 0.99, elder: true
      }
    };

    const resolvedCastSpecs = [];
    const seenCastIds = new Set();
    if (castAnchorSrc && castAnchorSrc.length > 0) {
      for (let i = 0; i < castAnchorSrc.length; i++) {
        const anc = castAnchorSrc[i];
        if (!anc || !anc.id) continue;
        const alias = CAST_ALIASES[anc.id];
        let base;
        if (castById[anc.id]) base = castById[anc.id];
        else if (typeof alias === 'string' && castById[alias]) base = castById[alias];
        else if (alias && typeof alias === 'object') base = alias;
        else base = CAST_SPECS[i % CAST_SPECS.length];
        seenCastIds.add(anc.id);
        resolvedCastSpecs.push(Object.assign({}, base, anc));
      }
      // Guarantee Round 9's 2 new Cast NPCs (gate_captain & mask_artisan) are ALWAYS present even if CAST_ANCHORS was a partial fixture
      for (const reqId of ['gate_captain', 'mask_artisan']) {
        if (!seenCastIds.has(reqId) && castById[reqId]) {
          const fallbackSpec = Object.assign({}, castById[reqId]);
          if (reqId === 'mask_artisan' && bldgById.mask_atelier) {
            const mbBldg = bldgById.mask_atelier;
            fallbackSpec.x = mbBldg.cx || fallbackSpec.x;
            fallbackSpec.y = (mbBldg.floorY !== undefined ? mbBldg.floorY : 0.10) + 0.02;
            fallbackSpec.z = mbBldg.cz || fallbackSpec.z;
            fallbackSpec.yaw = mbBldg.yaw !== undefined ? mbBldg.yaw : fallbackSpec.yaw;
          }
          seenCastIds.add(reqId);
          resolvedCastSpecs.push(fallbackSpec);
        }
      }
    } else {
      for (let i = 0; i < CAST_SPECS.length; i++) resolvedCastSpecs.push(CAST_SPECS[i]);
    }

    const rawWalkerSrc = (o.walkerLoops !== undefined ? o.walkerLoops : NS.WALKER_LOOPS);
    const walkerLoopSrc = Array.isArray(rawWalkerSrc)
      ? rawWalkerSrc
      : (rawWalkerSrc && typeof rawWalkerSrc === 'object' ? Object.values(rawWalkerSrc) : null);
    const ambById = Object.create(null);
    for (let i = 0; i < AMBIENT_SPECS.length; i++) ambById[AMBIENT_SPECS[i].id] = AMBIENT_SPECS[i];

    const resolvedAmbientSpecs = [];
    if (walkerLoopSrc && walkerLoopSrc.length > 0) {
      for (let i = 0; i < walkerLoopSrc.length; i++) {
        const wl = walkerLoopSrc[i];
        if (!wl) continue;
        const base = (wl.id && ambById[wl.id]) ? ambById[wl.id] : AMBIENT_SPECS[i % AMBIENT_SPECS.length];
        const wps = Array.isArray(wl.waypoints) && wl.waypoints.length > 0 ? wl.waypoints : base.waypoints;
        const x0 = Number.isFinite(wl.x) ? wl.x : (wps && wps[0] ? wps[0][0] : base.x);
        const z0 = Number.isFinite(wl.z) ? wl.z : (wps && wps[0] ? wps[0][1] : base.z);
        let yaw0 = Number.isFinite(wl.yaw) ? wl.yaw : base.yaw;
        if (!Number.isFinite(wl.yaw) && wps && wps.length > 1) {
          yaw0 = Math.atan2(wps[1][0] - x0, -(wps[1][1] - z0));
        }
        resolvedAmbientSpecs.push(Object.assign({}, base, wl, {
          x: x0, z: z0, yaw: yaw0, waypoints: wps,
          name: wl.name || base.name,
          role: wl.role || base.role,
          locationLabel: wl.locationLabel || wl.district || base.locationLabel
        }));
      }
    } else {
      for (let i = 0; i < AMBIENT_SPECS.length; i++) resolvedAmbientSpecs.push(AMBIENT_SPECS[i]);
    }

    const allSpecs = [];
    for (let i = 0; i < resolvedCastSpecs.length; i++) allSpecs.push({ spec: resolvedCastSpecs[i], isAmbient: false });
    for (let i = 0; i < resolvedAmbientSpecs.length; i++) allSpecs.push({ spec: resolvedAmbientSpecs[i], isAmbient: true });

    const npcs = [];
    let maxUniqueVerts = 0;

    for (let i = 0; i < allSpecs.length; i++) {
      const entry = allSpecs[i];
      const sp = entry.spec;
      const meshNear = buildNPCMesh(sp, entry.isAmbient, true, i);
      const meshMid = buildNPCMesh(sp, entry.isAmbient, false, i);
      const umbrellaOpen = entry.isAmbient ? buildUmbrellaMesh(sp, true, true) : null;
      const umbrellaFurled = entry.isAmbient ? buildUmbrellaMesh(sp, false, true) : null;
      const umbrellaOpenMid = entry.isAmbient ? buildUmbrellaMesh(sp, true, false) : null;
      const umbrellaFurledMid = entry.isAmbient ? buildUmbrellaMesh(sp, false, false) : null;

      maxUniqueVerts = Math.max(
        maxUniqueVerts,
        meshNear.nVerts,
        meshMid.nVerts,
        umbrellaOpen ? umbrellaOpen.nVerts : 0,
        umbrellaFurled ? umbrellaFurled.nVerts : 0,
        umbrellaOpenMid ? umbrellaOpenMid.nVerts : 0,
        umbrellaFurledMid ? umbrellaFurledMid.nVerts : 0
      );

      const rawStartY = resolveStartY(sp);
      const cleanWaypoints = entry.isAmbient && Array.isArray(sp.waypoints)
        ? sanitizeWalkerWaypoints(sp.waypoints, rawStartY)
        : (Array.isArray(sp.waypoints) ? sp.waypoints : null);
      let spawnX = sp.x;
      let spawnZ = sp.z;
      if (entry.isAmbient && cleanWaypoints && cleanWaypoints.length > 0) {
        spawnX = cleanWaypoints[0][0];
        spawnZ = cleanWaypoints[0][1];
      }
      const cleanSpawn = snapNpcPointClear(spawnX, rawStartY, spawnZ, NPC_COLLIDER_RADIUS, !!sp.indoor, sp.buildingId || null);
      const y = sp.indoor ? rawStartY : cleanSpawn.y;
      const npc = {
        id: sp.id,
        name: sp.name,
        role: sp.role,
        locationLabel: sp.locationLabel,
        indoor: !!sp.indoor,
        buildingId: sp.buildingId || null,
        isAmbient: entry.isAmbient,
        spec: sp,
        presetId: meshNear.presetId || null,
        pivots: meshNear.pivots || null,
        metaHeadY: meshNear.metaHeadY || (1.598 * (sp.heightScale || 1.0)),
        metaEyeY: meshNear.metaEyeY || (1.572 * (sp.heightScale || 1.0)),
        metaHeadTopY: meshNear.metaHeadTopY || (1.725 * (sp.heightScale || 1.0)),
        beaconOffsetY: meshNear.beaconOffsetY || (1.96 * (sp.heightScale || 1.0)),
        meshNear,
        meshMid,
        umbrellaOpen,
        umbrellaFurled,
        umbrellaOpenMid,
        umbrellaFurledMid,
        x: cleanSpawn.x,
        y,
        z: cleanSpawn.z,
        yaw: sp.yaw || 0.0,
        baseYaw: sp.yaw || 0.0,
        headYaw: 0.0,
        headPitch: 0.0,
        animPhase: (i * 1.37) % TAU,
        seed: 1.13 + i * 2.17,
        hasQuestPrompt: sp.id === 'gate_captain',
        hasUnreadQuestDialogue: sp.id === 'gate_captain',
        gesture: 'idle',
        gestureWeight: 0.0,
        _gestureGoal: 'idle',
        _gestureTimer: 0.0,
        _gesturePointYaw: 0.0,
        _turnToPlayer: false,
        radius: NPC_COLLIDER_RADIUS,
        lodAccum: (i % 3) * (LOD_STEP_SEC * 0.33),
        boneMats: new Float64Array(NUM_BONES * 12),
        _distCam: 0.0,
        // Round 11 Facial Blendshape Animation State (random 2-6s blink + dialogue jawOpen speech)
        blink: 0.0,
        jawOpen: 0.0,
        browRaise: 0.0,
        _rng: ((i + 1) * 2654435761) >>> 0,
        _blinkCooldown: 1.2 + ((i * 0.73) % 3.6),
        _blinkElapsed: -1.0,
        _blinkDur: 0.17,
        _speechSeed: 0.0,
        _overrideBlink: null,
        _overrideJaw: null,
        _overrideBrow: null,
        // Patrol & umbrella state for ambient walkers
        waypoints: cleanWaypoints,
        wpIdx: 1,
        walkSpeed: 0.0,
        walkCycle: (i * 1.1) % TAU,
        umbrellaOpenT: 1.0,
        customTarget: null
      };
      updateNPCPose(npc, 0.0, 0.0, 0.0);
      npcs.push(npc);
    }

    const maxFloats = MAX_FLOATS_CAP;

    // Preallocated scratch buffers (zero per-frame allocations)
    const morphP = new Float32Array(maxUniqueVerts * 3);
    const skP = new Float32Array(maxUniqueVerts * 3);
    const skN = new Float32Array(maxUniqueVerts * 3);
    const skT = new Float32Array(maxUniqueVerts * 3);
    const nearOrder = new Int32Array(npcs.length);
    const midOrder = new Int32Array(npcs.length);
    const writeResult = { floatsWritten: 0, shadowNearEndFloats: 0 };

    let manualTalkingNpcId = null;
    let manualTalkingLineHash = 0.0;

    function matchesNpcIdOrAlias(npcId, queryId) {
      if (!npcId || !queryId) return false;
      if (npcId === queryId) return true;
      if ((npcId === 'cathedral_priest' || npcId === 'sacristan') && (queryId === 'cathedral_priest' || queryId === 'sacristan' || queryId === 'priest')) return true;
      if ((npcId === 'librarian' || npcId === 'archivist') && (queryId === 'librarian' || queryId === 'archivist' || queryId === 'bookseller' || queryId === 'clara')) return true;
      if ((npcId === 'cemetery_keeper' || npcId === 'keeper') && (queryId === 'cemetery_keeper' || queryId === 'keeper' || queryId === 'silvia')) return true;
      if ((npcId === 'florist' || npcId === 'pianist') && (queryId === 'florist' || queryId === 'violetta')) return true;
      if (npcId === 'watchmaker' && queryId === 'marco') return true;
      if (npcId === 'gondolier' && queryId === 'enzo') return true;
      if (npcId === 'gate_captain' && queryId === 'lorenzo') return true;
      if (npcId === 'mask_artisan' && queryId === 'sofia') return true;
      return false;
    }

    function normalizeGestureKind(g) {
      if (!g || g === 'idle' || g === 'none') return 'idle';
      if (g === 'point' || g === 'pointing') return 'pointing';
      if (g === 'beckon' || g === 'beckoning' || g === 'wave') return 'beckoning';
      if (g === 'warn' || g === 'warning') return 'warn';
      if (g === 'solemn' || g === 'bow' || g === 'pray') return 'solemn';
      return 'speaking';
    }

    function setNpcGesture(npcId, gestureKind, optsG) {
      const oG = optsG || {};
      const normG = normalizeGestureKind(gestureKind);
      const dur = typeof oG.duration === 'number' ? oG.duration : (normG === 'idle' ? 0.0 : 3.6);
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (n.isAmbient) continue;
        if (!npcId || matchesNpcIdOrAlias(n.id, npcId)) {
          n._gestureGoal = normG;
          n._gestureTimer = normG === 'idle' ? 0.0 : Math.max(0.2, dur);
          n._turnToPlayer = normG !== 'idle' && oG.facePlayer !== false;
          if (Array.isArray(oG.pointTarget) && oG.pointTarget.length >= 3) {
            const dxT = oG.pointTarget[0] - n.x;
            const dzT = oG.pointTarget[2] - n.z;
            const worldYaw = Math.atan2(dxT, -dzT);
            n._gesturePointYaw = wrapAngle(worldYaw - n.yaw);
          } else if (typeof oG.pointYaw === 'number') {
            n._gesturePointYaw = oG.pointYaw;
          } else {
            n._gesturePointYaw = 0.0;
          }
          if (normG !== 'idle') n.gesture = normG;
        }
      }
    }

    function setTalkingNpc(npcId, textOrSeed) {
      manualTalkingNpcId = npcId || null;
      let h = 0;
      if (typeof textOrSeed === 'string') {
        for (let k = 0; k < textOrSeed.length; k++) h = (h * 31 + textOrSeed.charCodeAt(k)) | 0;
      } else if (typeof textOrSeed === 'number') {
        h = (textOrSeed * 1000) | 0;
      }
      manualTalkingLineHash = (Math.abs(h) % 997) * 0.013;
      if (manualTalkingNpcId) {
        for (let i = 0; i < npcs.length; i++) {
          if (matchesNpcIdOrAlias(npcs[i].id, manualTalkingNpcId)) {
            npcs[i]._speechSeed = manualTalkingLineHash;
            // Trigger an expressive natural blink shortly after starting a new line
            if (npcs[i]._blinkElapsed < 0 && npcs[i]._blinkCooldown > 0.35) npcs[i]._blinkCooldown = 0.22;
          }
        }
      }
    }

    function setFacialOverride(npcId, overrides) {
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (!npcId || matchesNpcIdOrAlias(n.id, npcId)) {
          n._overrideBlink = (overrides && typeof overrides.blink === 'number') ? clamp(overrides.blink, 0, 1) : null;
          n._overrideJaw = (overrides && typeof overrides.jawOpen === 'number') ? clamp(overrides.jawOpen, 0, 1) : null;
          n._overrideBrow = (overrides && typeof overrides.browRaise === 'number') ? clamp(overrides.browRaise, 0, 1) : null;
        }
      }
    }

    const colliders = npcs.map((n) => ({
      id: n.id,
      isNpc: true,
      x: n.x, y: n.y, z: n.z,
      y0: n.y, y1: n.y + NPC_COLLIDER_HEIGHT,
      r: NPC_COLLIDER_RADIUS,
      radius: NPC_COLLIDER_RADIUS,
      h: NPC_COLLIDER_HEIGHT,
      headY: n.y + n.metaHeadY
    }));

    const castPublic = [];
    const minimapMarkers = [];
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n.isAmbient) {
        const pub = {
          id: n.id,
          presetId: n.presetId,
          name: n.name,
          role: n.role,
          locationLabel: n.locationLabel,
          indoor: n.indoor,
          buildingId: n.buildingId,
          x: n.x, y: n.y, z: n.z,
          yaw: n.yaw,
          headYaw: n.headYaw,
          headPitch: n.headPitch,
          animPhase: n.animPhase,
          blink: 0.0,
          jawOpen: 0.0,
          browRaise: 0.0,
          gesture: 'idle',
          gestureWeight: 0.0,
          hasQuestPrompt: n.hasQuestPrompt,
          hasUnreadQuestDialogue: n.hasUnreadQuestDialogue,
          radius: n.radius,
          headY: n.y + n.metaHeadY,
          eyeY: n.y + n.metaEyeY,
          headAnchorHeight: n.beaconOffsetY,
          headAnchorY: n.y + n.beaconOffsetY,
          interactPrompt: '[E] 与' + n.name + '交谈',
          walkTo(tx, tz) {
            const nx = Number(tx), nz = Number(tz);
            if (!Number.isFinite(nx) || !Number.isFinite(nz)) return false;
            n.customTarget = [nx, nz];
            return true;
          }
        };
        castPublic.push(pub);
        minimapMarkers.push({
          id: n.id, name: n.name, role: n.role,
          x: n.x, y: n.y, z: n.z,
          indoor: n.indoor, buildingId: n.buildingId,
          hasQuestPrompt: n.hasQuestPrompt,
          hasUnreadQuestDialogue: n.hasUnreadQuestDialogue,
          headAnchorY: n.y + n.beaconOffsetY
        });
      }
    }

    NS._liveCastNpcs = castPublic;
    NS._safeBuildingSet = buildSafeBuildingSet();

    const nearestResult = {
      id: '', name: '', role: '', locationLabel: '',
      indoor: false, buildingId: null,
      x: 0, y: 0, z: 0, dist: 0,
      headY: 0, eyeY: 0, headAnchorHeight: 1.95, headAnchorY: 0,
      hasQuestPrompt: false, hasUnreadQuestDialogue: false, prompt: ''
    };

    function syncQuestPrompts(questState) {
      if (!questState) return;
      const map = questState.npcPromptMap;
      const unreadMap = questState.unreadNpcMap || null;
      const unreadIds = Array.isArray(questState.unreadNpcIds) ? questState.unreadNpcIds : null;
      const activeIds = Array.isArray(questState.activeNpcIds) ? questState.activeNpcIds : null;
      const targetId = questState.targetNpcId || null;
      const actId = questState.actId || '';
      const completed = !!questState.completed;
      const flags = questState.flags || null;

      for (let i = 0; i < castPublic.length; i++) {
        const n = npcs[i];
        let prompt = false;
        if (map && map[n.id] !== undefined) prompt = !!map[n.id];
        else if (activeIds) {
          for (let k = 0; k < activeIds.length; k++) {
            if (matchesNpcIdOrAlias(n.id, activeIds[k])) { prompt = true; break; }
          }
        } else if (targetId) {
          prompt = matchesNpcIdOrAlias(n.id, targetId);
        } else if (!completed) {
          if (actId === 'act_1') prompt = (n.id === 'gate_captain');
          else if (actId === 'act_2' || actId === 'act_1_sacristan') prompt = (n.id === 'cathedral_priest' || n.id === 'sacristan' || n.id === 'watchmaker');
          else if (actId === 'act_3') prompt = (n.id === 'mask_artisan');
          else if (actId === 'act_4' || actId === 'act_3_parchment') prompt = (n.id === 'florist' || n.id === 'pianist' || n.id === 'librarian' || n.id === 'archivist');
          else if (actId === 'act_5' || actId === 'act_2_watchmaker') prompt = (n.id === 'librarian' || n.id === 'archivist' || n.id === 'bookseller');
          else if (actId === 'act_6' || actId === 'act_4_conservatory') prompt = (n.id === 'pianist' || n.id === 'gondolier' || n.id === 'florist');
          else if (actId === 'act_7' || actId === 'act_5' || actId === 'act_5_piano' || actId === 'act_6_finale') prompt = (n.id === 'cemetery_keeper' || n.id === 'keeper' || n.id === 'florist');
        }

        let unread = prompt && !completed;
        if (unreadMap && unreadMap[n.id] !== undefined) {
          unread = !!unreadMap[n.id];
        } else if (unreadIds) {
          unread = false;
          for (let k = 0; k < unreadIds.length; k++) {
            if (matchesNpcIdOrAlias(n.id, unreadIds[k])) { unread = true; break; }
          }
        } else if (unread && flags) {
          if (actId === 'act_1' && n.id === 'gate_captain' && flags.act1TalkedGateCaptain) unread = false;
          else if (actId === 'act_2' && (n.id === 'cathedral_priest' || n.id === 'sacristan') && flags.act1TalkedSacristan) unread = false;
          else if (actId === 'act_3' && n.id === 'mask_artisan' && flags.act3TalkedMaskArtisan) unread = false;
          else if (actId === 'act_4' && (n.id === 'florist' || n.id === 'pianist') && flags.act3TalkedFlorist) unread = false;
          else if (actId === 'act_5' && (n.id === 'librarian' || n.id === 'archivist') && flags.act2TalkedArchivist) unread = false;
          else if (actId === 'act_6' && n.id === 'gondolier' && flags.act4TalkedGondolier) unread = false;
        }

        n.hasQuestPrompt = prompt;
        n.hasUnreadQuestDialogue = unread;
        castPublic[i].hasQuestPrompt = prompt;
        castPublic[i].hasUnreadQuestDialogue = unread;
        castPublic[i].interactPrompt = unread ? ('✦ [E] 与' + n.name + '交谈') : ('[E] 与' + n.name + '交谈');
        minimapMarkers[i].hasQuestPrompt = prompt;
        minimapMarkers[i].hasUnreadQuestDialogue = unread;
      }
    }

    function updateAmbientWalker(n, idx, safeDt, px, py, pz, effRain) {
      // Smoothly transition umbrella open (>0.15) vs furled cane (<=0.15)
      const targetUmb = effRain > 0.15 ? 1.0 : 0.0;
      n.umbrellaOpenT += (targetUmb - n.umbrellaOpenT) * Math.min(1.0, safeDt * 3.2);

      let tx, tz;
      if (n.customTarget) {
        tx = n.customTarget[0];
        tz = n.customTarget[1];
      } else if (n.waypoints && n.waypoints.length > 0) {
        const wp = n.waypoints[n.wpIdx % n.waypoints.length];
        tx = wp[0];
        tz = wp[1];
      } else {
        return;
      }

      const dx = tx - n.x, dz = tz - n.z;
      const distWp = Math.hypot(dx, dz);
      if (distWp < 0.65) {
        if (n.customTarget) {
          n.customTarget = null;
          n.walkSpeed *= 0.4;
          return;
        }
        n.wpIdx = (n.wpIdx + 1) % n.waypoints.length;
        const nextWp = n.waypoints[n.wpIdx];
        tx = nextWp[0];
        tz = nextWp[1];
      }

      const toX = tx - n.x, toZ = tz - n.z;
      const toLen = Math.hypot(toX, toZ) || 1.0;
      let dirX = toX / toLen, dirZ = toZ / toLen;

      // Player avoidance steering
      const pDx = n.x - px, pDz = n.z - pz;
      const pDist = Math.hypot(pDx, pDz);
      let speedMul = 1.0;
      if (Math.abs(py - n.y) < 1.8 && pDist < 1.45 && pDist > 1e-4) {
        const awayX = pDx / pDist, awayZ = pDz / pDist;
        const tangX = -awayZ, tangZ = awayX;
        const sideSign = (dirX * tangX + dirZ * tangZ) >= 0 ? 1 : -1;
        const avoidW = smooth(1.45, 0.70, pDist);
        dirX = dirX * (1 - avoidW * 0.7) + (awayX * 0.55 + tangX * sideSign * 0.85) * avoidW;
        dirZ = dirZ * (1 - avoidW * 0.7) + (awayZ * 0.55 + tangZ * sideSign * 0.85) * avoidW;
        const dl = Math.hypot(dirX, dirZ) || 1.0;
        dirX /= dl; dirZ /= dl;
        if (pDist < 0.82) speedMul = 0.25;
      }

      // Other NPC avoidance
      for (let j = 0; j < npcs.length; j++) {
        if (j === idx) continue;
        const other = npcs[j];
        if (Math.abs(other.y - n.y) > 1.8) continue;
        const oDx = n.x - other.x, oDz = n.z - other.z;
        const oDist = Math.hypot(oDx, oDz);
        if (oDist < 1.15 && oDist > 1e-4) {
          const push = (1.15 - oDist) * 0.85;
          dirX += (oDx / oDist) * push;
          dirZ += (oDz / oDist) * push;
        }
      }
      const dLen = Math.hypot(dirX, dirZ) || 1.0;
      dirX /= dLen; dirZ /= dLen;

      const baseSpd = (n.spec.walkSpeed || 1.12) * speedMul;
      n.walkSpeed += (baseSpd - n.walkSpeed) * Math.min(1.0, safeDt * 5.0);

      let nx = n.x + dirX * n.walkSpeed * safeDt;
      let nz = n.z + dirZ * n.walkSpeed * safeDt;

      // Resolve against world wall/OBB/circle colliders
      const res = resolveWalkerObstacles(nx, n.y, nz, WALKER_ENV_PROBE_RADIUS, envColliders);
      nx = res.x;
      nz = res.z;

      // Hard first-person anti-head-clip guard: walking citizen NEVER steps within 0.82m of player
      if (Math.abs(py - n.y) < 1.90) {
        const sepDx = nx - px, sepDz = nz - pz;
        const sepD = Math.hypot(sepDx, sepDz);
        const minPlayerSep = n.radius + 0.36; // 0.46 + 0.36 = 0.82m (>= 0.76m!)
        if (sepD < minPlayerSep) {
          if (sepD > 1e-5) {
            nx = px + (sepDx / sepD) * minPlayerSep;
            nz = pz + (sepDz / sepD) * minPlayerSep;
          } else {
            nx = px + minPlayerSep;
          }
        }
      }

      // Verify walkable dry surface height
      const waterFloor = (typeof NS.WATER_Y === 'number' ? NS.WATER_Y : -1.25) + 0.25;
      const gy = groundFn(nx, nz);
      if (Number.isFinite(gy) && gy > waterFloor && Math.abs(gy - n.y) < 0.75) {
        const moveDx = nx - n.x, moveDz = nz - n.z;
        const moved = Math.hypot(moveDx, moveDz);
        n.x = nx;
        n.z = nz;
        n.y = lerp(n.y, gy, 0.45);
        if (moved > 1e-4) {
          const targetYaw = Math.atan2(moveDx, -moveDz);
          n.yaw += wrapAngle(targetYaw - n.yaw) * Math.min(1.0, safeDt * 6.0);
          n.walkCycle = (n.walkCycle + moved * 3.35) % TAU;
        }
        colliders[idx].x = n.x;
        colliders[idx].y = n.y;
        colliders[idx].z = n.z;
        colliders[idx].y0 = n.y;
        colliders[idx].y1 = n.y + NPC_COLLIDER_HEIGHT;
        colliders[idx].headY = n.y + n.metaHeadY;
      } else if (n.waypoints && !n.customTarget) {
        // Advance waypoint if blocked by water/elevation step
        n.wpIdx = (n.wpIdx + 1) % n.waypoints.length;
      }
    }

    function update(dt, time, playerPos, camPos, wind, questState, rainDensity, fovDeg) {
      const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.1);
      const t = Number.isFinite(time) ? time : 0.0;
      const effFov = (typeof fovDeg === 'number' && Number.isFinite(fovDeg)) ? fovDeg : 60.0;
      const fovScale = clamp(60.0 / Math.max(12.0, effFov), 1.0, 5.0);
      const skinCullDist = CULL_FAR_DIST * fovScale;
      const clothMicroDist = CLOTH_MICRO_DIST * fovScale;
      const throttleDist = LOD_THROTTLE_DIST * fovScale;

      let px = 0, py = 0, pz = 0;
      if (playerPos) {
        if (Array.isArray(playerPos) || ArrayBuffer.isView(playerPos)) {
          px = Number.isFinite(playerPos[0]) ? playerPos[0] : 0;
          py = Number.isFinite(playerPos[1]) ? playerPos[1] : 0;
          pz = Number.isFinite(playerPos[2]) ? playerPos[2] : 0;
        } else {
          px = Number.isFinite(playerPos.x) ? playerPos.x : 0;
          py = Number.isFinite(playerPos.y) ? playerPos.y : 0;
          pz = Number.isFinite(playerPos.z) ? playerPos.z : 0;
        }
      }

      let cx = px, cy = py + 1.68, cz = pz;
      if (camPos) {
        if (Array.isArray(camPos) || ArrayBuffer.isView(camPos)) {
          cx = Number.isFinite(camPos[0]) ? camPos[0] : px;
          cy = Number.isFinite(camPos[1]) ? camPos[1] : (py + 1.68);
          cz = Number.isFinite(camPos[2]) ? camPos[2] : pz;
        } else {
          cx = Number.isFinite(camPos.x) ? camPos.x : px;
          cy = Number.isFinite(camPos.y) ? camPos.y : (py + 1.68);
          cz = Number.isFinite(camPos.z) ? camPos.z : pz;
        }
      }

      let wx = 0, wz = 0;
      if (wind) {
        if (Array.isArray(wind) || ArrayBuffer.isView(wind)) {
          wx = Number.isFinite(wind[0]) ? wind[0] : 0;
          wz = Number.isFinite(wind[1]) ? wind[1] : 0;
        } else if (typeof wind === 'object') {
          wx = Number.isFinite(wind.x) ? wind.x : 0;
          wz = Number.isFinite(wind.z) ? wind.z : 0;
        } else if (typeof wind === 'number' && Number.isFinite(wind)) {
          wx = wind;
        }
      }

      // Resolve effective rainDensity (supports explicit 7th arg or graceful windVec fallback)
      let effRain;
      if (typeof rainDensity === 'number' && Number.isFinite(rainDensity)) {
        effRain = rainDensity;
      } else if (rainDensity && typeof rainDensity === 'object' && typeof rainDensity.rainDensity === 'number') {
        effRain = rainDensity.rainDensity;
      } else if (wind && typeof wind === 'object' && !Array.isArray(wind) && typeof wind.rainDensity === 'number') {
        effRain = wind.rainDensity;
      } else {
        const wMag = Math.hypot(wx, wz);
        effRain = wind == null ? 0.78 : (wMag > 0.42 ? 0.78 : 0.0);
      }

      if (questState) syncQuestPrompts(questState);
      const questDlg = (questState && questState.activeDialogue) ? questState.activeDialogue : null;
      const questBark = (questState && questState.activeBark) ? questState.activeBark : (NS._activeProximityBark || null);
      const activeDlgNpcId = (questDlg && questDlg.npcId) ? questDlg.npcId : manualTalkingNpcId;
      const activeBarkNpcId = (!activeDlgNpcId && questBark && questBark.npcId) ? questBark.npcId : null;
      const activeVoiceNpcId = activeDlgNpcId || activeBarkNpcId;
      let activeDlgHash = manualTalkingLineHash;
      const activeSpeechText = (questDlg && typeof questDlg.text === 'string')
        ? questDlg.text
        : ((questBark && typeof questBark.text === 'string') ? questBark.text : null);
      if (activeSpeechText) {
        let h = 0;
        for (let k = 0; k < activeSpeechText.length; k += 2) h = (h * 31 + activeSpeechText.charCodeAt(k)) | 0;
        activeDlgHash = (Math.abs(h) % 997) * 0.013;
      }
      const dlgGesture = (questDlg && questDlg.gesture) ? normalizeGestureKind(questDlg.gesture) : null;
      const barkGesture = (questBark && questBark.gesture) ? normalizeGestureKind(questBark.gesture) : null;

      const gazeSmooth = 1.0 - Math.exp(-safeDt * 6.5);
      const bodyTurnSmooth = 1.0 - Math.exp(-safeDt * 3.8);
      const gestureSmooth = 1.0 - Math.exp(-safeDt * 5.2);
      const jawSmooth = 1.0 - Math.exp(-safeDt * 18.0);
      const eyeTargetY = py + 1.68;

      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        const dxC = n.x - cx, dyC = (n.y + 1.0) - cy, dzC = n.z - cz;
        const distCam = Math.hypot(dxC, dyC, dzC);
        n._distCam = distCam;

        n.animPhase = (n.animPhase + safeDt * 1.65) % TAU;

        if (n.isAmbient) {
          updateAmbientWalker(n, i, safeDt, px, py, pz, effRain);
        } else if (n.customTarget) {
          updateAmbientWalker(n, i, safeDt, px, py, pz, effRain);
        }

        // Round 11 + Round 13: Natural random 2.0-6.0s blinking + multi-syllable dialogue/bark jawOpen speech
        const isInDialogue = !n.isAmbient && !!activeDlgNpcId && matchesNpcIdOrAlias(n.id, activeDlgNpcId);
        const isBarking = !n.isAmbient && !isInDialogue && !!activeBarkNpcId && matchesNpcIdOrAlias(n.id, activeBarkNpcId);
        const isTalking = !n.isAmbient && !!activeVoiceNpcId && matchesNpcIdOrAlias(n.id, activeVoiceNpcId);
        if (n._blinkElapsed >= 0.0) {
          n._blinkElapsed += safeDt;
          if (n._blinkElapsed >= n._blinkDur) {
            n._blinkElapsed = -1.0;
            n.blink = 0.0;
            // Zero-alloc xorshift32 PRNG -> random 2.0..5.9s interval (16% natural double-blink!)
            let r = n._rng ^ (n._rng << 13);
            r ^= r >>> 17;
            r ^= r << 5;
            n._rng = r >>> 0;
            const u01 = (n._rng & 0xffff) / 65535.0;
            const uDbl = ((n._rng >>> 16) & 0xff) / 255.0;
            n._blinkCooldown = uDbl < 0.16
              ? (0.24 + u01 * 0.10)
              : (isTalking ? lerp(1.9, 3.8, u01) : lerp(2.1, 5.9, u01));
          } else {
            // Fast 55ms lid close, smooth 115ms lid open
            const uB = n._blinkElapsed / n._blinkDur;
            n.blink = uB < 0.32
              ? smooth(0.0, 0.32, uB)
              : (1.0 - smooth(0.32, 1.0, uB));
          }
        } else {
          n._blinkCooldown -= safeDt;
          if (n._blinkCooldown <= 0.0) {
            n._blinkElapsed = 0.0;
            n._blinkDur = 0.165;
          }
        }

        let goalJaw = 0.0;
        let goalBrow = 0.0;
        if (isTalking) {
          const spPh = activeDlgHash + n._speechSeed + n.seed * 0.7;
          const sylA = Math.max(0.0, Math.sin(t * 8.6 + spPh));
          const sylB = Math.max(0.0, Math.sin(t * 13.9 + spPh * 1.7));
          const cadence = smooth(-0.38, 0.18, Math.sin(t * 1.95 + spPh * 0.5));
          goalJaw = clamp((0.12 + 0.54 * sylA + 0.30 * sylB) * cadence, 0.04, 0.86);
          goalBrow = clamp(0.14 + 0.28 * Math.max(0.0, Math.sin(t * 2.4 + spPh)), 0.0, 0.52);
        }
        n.jawOpen += (goalJaw - n.jawOpen) * jawSmooth;
        if (n.jawOpen < 1e-3) n.jawOpen = 0.0;
        n.browRaise += (goalBrow - n.browRaise) * gazeSmooth;
        if (n.browRaise < 1e-3) n.browRaise = 0.0;

        if (n._overrideBlink !== null) n.blink = n._overrideBlink;
        if (n._overrideJaw !== null) n.jawOpen = n._overrideJaw;
        if (n._overrideBrow !== null) n.browRaise = n._overrideBrow;

        // Smooth head/neck gaze tracking + Round 13 body turn-to-player & physical gesture state
        const dxP = px - n.x, dzP = pz - n.z;
        const distP = Math.hypot(dxP, (py - n.y), dzP);
        const sameFloor = Math.abs(py - n.y) < 2.6;

        if (!n.isAmbient) {
          if (n._gestureTimer > 0.0) {
            n._gestureTimer = Math.max(0.0, n._gestureTimer - safeDt);
            if (n._gestureTimer <= 0.0) {
              n._gestureGoal = 'idle';
              n._turnToPlayer = false;
            }
          }
          let desiredGesture = 'idle';
          let desiredWeight = 0.0;
          if (isInDialogue) {
            desiredGesture = dlgGesture || (n._gestureTimer > 0.0 ? n._gestureGoal : 'speaking');
            desiredWeight = 1.0;
          } else if (isBarking) {
            desiredGesture = barkGesture || (n._gestureTimer > 0.0 ? n._gestureGoal : 'beckoning');
            desiredWeight = 0.92;
          } else if (n._gestureTimer > 0.0 && n._gestureGoal !== 'idle') {
            desiredGesture = n._gestureGoal;
            desiredWeight = 0.90;
          } else if (n.hasUnreadQuestDialogue && sameFloor && distP <= 11.5 && distP >= 2.6) {
            desiredGesture = 'beckoning';
            desiredWeight = 0.72 * smooth(11.8, 8.5, distP);
          }

          if (desiredWeight > 0.02) n.gesture = desiredGesture;
          n.gestureWeight += (desiredWeight - n.gestureWeight) * gestureSmooth;
          if (n.gestureWeight < 1e-3) {
            n.gestureWeight = 0.0;
            if (desiredWeight <= 0.0) n.gesture = 'idle';
          }

          // Smooth body yaw orientation toward approaching/conversing player (clamped ±52 deg indoors / ±72 deg outdoors)
          if (!n.customTarget && n.spec.prop !== 'piano_pose') {
            let goalBodyYaw = n.baseYaw;
            const wantTurn = sameFloor && distP > 0.30 && (
              isInDialogue ||
              isBarking ||
              n._turnToPlayer ||
              (n.hasUnreadQuestDialogue && distP <= 11.5)
            );
            if (wantTurn) {
              const angToPlayer = Math.atan2(dxP, -dzP);
              const maxTurn = (isInDialogue && !n.indoor) ? (72 * DEG2RAD) : (52 * DEG2RAD);
              goalBodyYaw = n.baseYaw + clamp(wrapAngle(angToPlayer - n.baseYaw), -maxTurn, maxTurn);
            }
            n.yaw += wrapAngle(goalBodyYaw - n.yaw) * bodyTurnSmooth;
          }
        }

        let goalYaw = Math.sin(t * 0.45 + n.seed) * 0.08;
        let goalPitch = 0.0;

        if (distP <= GAZE_RANGE && distP > 0.05 && sameFloor) {
          const fx = Math.sin(n.yaw), fz = -Math.cos(n.yaw);
          const rx = Math.cos(n.yaw), rz = Math.sin(n.yaw);
          const locFwd = dxP * fx + dzP * fz;
          const locRight = dxP * rx + dzP * rz;
          if (locFwd > -0.85 || isTalking) {
            const rawYaw = Math.atan2(locRight, Math.max(0.15, locFwd));
            goalYaw = clamp(rawYaw, -MAX_HEAD_YAW, MAX_HEAD_YAW);
            const npcEyeY = n.y + n.metaEyeY;
            const rawPitch = Math.atan2(eyeTargetY - npcEyeY, Math.max(0.35, Math.hypot(locRight, locFwd)));
            goalPitch = clamp(rawPitch, -MAX_HEAD_PITCH, MAX_HEAD_PITCH);
          }
        }

        n.headYaw += wrapAngle(goalYaw - n.headYaw) * gazeSmooth;
        n.headPitch += (goalPitch - n.headPitch) * gazeSmooth;

        if (distCam > skinCullDist) {
          // Beyond 58 * fovScale m: skip CPU pose/skinning update
        } else if (distCam > throttleDist) {
          n.lodAccum += safeDt;
          if (n.lodAccum >= LOD_STEP_SEC) {
            n.lodAccum %= LOD_STEP_SEC;
            updateNPCPose(n, t, wx, wz, distCam > clothMicroDist);
          }
        } else {
          n.lodAccum = 0.0;
          updateNPCPose(n, t, wx, wz, distCam > clothMicroDist);
        }

        if (!n.isAmbient) {
          const pub = castPublic[i];
          pub.x = n.x; pub.y = n.y; pub.z = n.z; pub.yaw = n.yaw;
          pub.headYaw = n.headYaw;
          pub.headPitch = n.headPitch;
          pub.animPhase = n.animPhase;
          pub.blink = n.blink;
          pub.jawOpen = n.jawOpen;
          pub.browRaise = n.browRaise;
          pub.gesture = n.gesture;
          pub.gestureWeight = n.gestureWeight;
          pub.headY = n.y + n.metaHeadY;
          pub.eyeY = n.y + n.metaEyeY;
          pub.headAnchorY = n.y + n.beaconOffsetY;
        }
      }
    }

    function isBuildingOpenForNPC(npc, curBldgId) {
      if (!npc.indoor) return true;
      if (curBldgId !== null) return curBldgId === npc.buildingId;
      if (doorStates) {
        const dMain = doorStates['door_' + npc.buildingId + '_main'];
        const dPal = doorStates['door_' + npc.buildingId];
        if ((dMain !== undefined && dMain > 0.08) || (dPal !== undefined && dPal > 0.08)) return true;
      }
      return false;
    }

    function emitMeshPart(m, boneMats, outF32, cursor, blinkW, jawW, browW) {
      const nV = m.nVerts;
      let P = m.P;
      const N = m.N, T = m.T, TW = m.TW, A = m.A, BI = m.BI, BW = m.BW, I = m.I;
      const S = boneMats;

      const bW = blinkW || 0.0, jW = jawW || 0.0, rW = browW || 0.0;
      if (m.hasMorphs && (bW > 1e-3 || jW > 1e-3 || rW > 1e-3)) {
        const n3 = nV * 3;
        const srcP = m.P;
        for (let i = 0; i < n3; i++) morphP[i] = srcP[i];
        if (bW > 1e-3 && m.blinkIdx) {
          const idxM = m.blinkIdx, dM = m.blinkDPos;
          for (let k = 0; k < idxM.length; k++) {
            const p3 = idxM[k] * 3, k3 = k * 3;
            morphP[p3] += dM[k3] * bW;
            morphP[p3 + 1] += dM[k3 + 1] * bW;
            morphP[p3 + 2] += dM[k3 + 2] * bW;
          }
        }
        if (jW > 1e-3 && m.jawIdx) {
          const idxM = m.jawIdx, dM = m.jawDPos;
          for (let k = 0; k < idxM.length; k++) {
            const p3 = idxM[k] * 3, k3 = k * 3;
            morphP[p3] += dM[k3] * jW;
            morphP[p3 + 1] += dM[k3 + 1] * jW;
            morphP[p3 + 2] += dM[k3 + 2] * jW;
          }
        }
        if (rW > 1e-3 && m.browIdx) {
          const idxM = m.browIdx, dM = m.browDPos;
          for (let k = 0; k < idxM.length; k++) {
            const p3 = idxM[k] * 3, k3 = k * 3;
            morphP[p3] += dM[k3] * rW;
            morphP[p3 + 1] += dM[k3 + 1] * rW;
            morphP[p3 + 2] += dM[k3 + 2] * rW;
          }
        }
        P = morphP;
      }

      for (let v = 0; v < nV; v++) {
        const v2 = v * 2, v3 = v * 3;
        const b0 = BI[v2] * 12, w0 = BW[v2];
        const b1 = BI[v2 + 1] * 12, w1 = BW[v2 + 1];

        let m0, m1, m2, m3, m4, m5, m6, m7, m8, tx, ty, tz;
        if (w1 > 1e-4) {
          m0 = S[b0] * w0 + S[b1] * w1;
          m1 = S[b0 + 1] * w0 + S[b1 + 1] * w1;
          m2 = S[b0 + 2] * w0 + S[b1 + 2] * w1;
          m3 = S[b0 + 3] * w0 + S[b1 + 3] * w1;
          m4 = S[b0 + 4] * w0 + S[b1 + 4] * w1;
          m5 = S[b0 + 5] * w0 + S[b1 + 5] * w1;
          m6 = S[b0 + 6] * w0 + S[b1 + 6] * w1;
          m7 = S[b0 + 7] * w0 + S[b1 + 7] * w1;
          m8 = S[b0 + 8] * w0 + S[b1 + 8] * w1;
          tx = S[b0 + 9] * w0 + S[b1 + 9] * w1;
          ty = S[b0 + 10] * w0 + S[b1 + 10] * w1;
          tz = S[b0 + 11] * w0 + S[b1 + 11] * w1;
        } else {
          m0 = S[b0]; m1 = S[b0 + 1]; m2 = S[b0 + 2];
          m3 = S[b0 + 3]; m4 = S[b0 + 4]; m5 = S[b0 + 5];
          m6 = S[b0 + 6]; m7 = S[b0 + 7]; m8 = S[b0 + 8];
          tx = S[b0 + 9]; ty = S[b0 + 10]; tz = S[b0 + 11];
        }

        const px = P[v3], py = P[v3 + 1], pz = P[v3 + 2];
        skP[v3] = m0 * px + m1 * py + m2 * pz + tx;
        skP[v3 + 1] = m3 * px + m4 * py + m5 * pz + ty;
        skP[v3 + 2] = m6 * px + m7 * py + m8 * pz + tz;

        const nx0 = N[v3], ny0 = N[v3 + 1], nz0 = N[v3 + 2];
        let nx = m0 * nx0 + m1 * ny0 + m2 * nz0;
        let ny = m3 * nx0 + m4 * ny0 + m5 * nz0;
        let nz = m6 * nx0 + m7 * ny0 + m8 * nz0;
        const invN = 1.0 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1.0);
        nx *= invN; ny *= invN; nz *= invN;
        skN[v3] = nx; skN[v3 + 1] = ny; skN[v3 + 2] = nz;

        const tx0 = T[v3], ty0 = T[v3 + 1], tz0 = T[v3 + 2];
        let ux = m0 * tx0 + m1 * ty0 + m2 * tz0;
        let uy = m3 * tx0 + m4 * ty0 + m5 * tz0;
        let uz = m6 * tx0 + m7 * ty0 + m8 * tz0;
        const dTN = ux * nx + uy * ny + uz * nz;
        ux -= nx * dTN; uy -= ny * dTN; uz -= nz * dTN;
        let tLen = Math.sqrt(ux * ux + uy * uy + uz * uz);
        if (tLen < 1e-5) {
          if (Math.abs(ny) < 0.9) { ux = nz; uy = 0; uz = -nx; }
          else { ux = 1; uy = 0; uz = 0; }
          tLen = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1.0;
        }
        const invT = 1.0 / tLen;
        skT[v3] = ux * invT; skT[v3 + 1] = uy * invT; skT[v3 + 2] = uz * invT;
      }

      const nI = I.length;
      let o = cursor;
      for (let k = 0; k + 2 < nI; k += 3) {
        const i0 = I[k];
        let i1 = I[k + 1], i2 = I[k + 2];
        const p0 = i0 * 3, p1 = i1 * 3, p2 = i2 * 3;
        if (!Number.isFinite(skP[p0] + skP[p0 + 1] + skP[p0 + 2] + skP[p1] + skP[p1 + 1] + skP[p1 + 2] + skP[p2] + skP[p2 + 1] + skP[p2 + 2] + skN[p0] + skN[p1] + skN[p2])) {
          continue;
        }
        const e1x = skP[p1] - skP[p0], e1y = skP[p1 + 1] - skP[p0 + 1], e1z = skP[p1 + 2] - skP[p0 + 2];
        const e2x = skP[p2] - skP[p0], e2y = skP[p2 + 1] - skP[p0 + 1], e2z = skP[p2 + 2] - skP[p0 + 2];
        let gx = e1y * e2z - e1z * e2y;
        let gy = e1z * e2x - e1x * e2z;
        let gz = e1x * e2y - e1y * e2x;
        const nxSum = skN[p0] + skN[p1] + skN[p2];
        const nySum = skN[p0 + 1] + skN[p1 + 1] + skN[p2 + 1];
        const nzSum = skN[p0 + 2] + skN[p1 + 2] + skN[p2 + 2];
        if (gx * nxSum + gy * nySum + gz * nzSum < 0.0) {
          const tmp = i1; i1 = i2; i2 = tmp;
          gx = -gx; gy = -gy; gz = -gz;
        }
        const triStart = o;
        const tri0 = i0, tri1 = i1, tri2 = i2;
        for (let tv = 0; tv < 3; tv++) {
          const vi = tv === 0 ? tri0 : (tv === 1 ? tri1 : tri2);
          const v3 = vi * 3;
          const a8 = vi * 8;
          outF32[o] = skP[v3]; outF32[o + 1] = skP[v3 + 1]; outF32[o + 2] = skP[v3 + 2];
          outF32[o + 3] = skN[v3]; outF32[o + 4] = skN[v3 + 1]; outF32[o + 5] = skN[v3 + 2];
          outF32[o + 6] = skT[v3]; outF32[o + 7] = skT[v3 + 1]; outF32[o + 8] = skT[v3 + 2];
          outF32[o + 9] = TW ? TW[vi] : 1.0;
          outF32[o + 10] = A[a8]; outF32[o + 11] = A[a8 + 1];
          outF32[o + 12] = A[a8 + 2]; outF32[o + 13] = A[a8 + 3];
          outF32[o + 14] = A[a8 + 4]; outF32[o + 15] = A[a8 + 5]; outF32[o + 16] = A[a8 + 6];
          outF32[o + 17] = A[a8 + 7];
          o += STRIDE;
        }
        const c1 = triStart + 18, c2 = triStart + 36;
        const d01 = outF32[triStart + 3] * outF32[c1 + 3] + outF32[triStart + 4] * outF32[c1 + 4] + outF32[triStart + 5] * outF32[c1 + 5];
        const d12 = outF32[c1 + 3] * outF32[c2 + 3] + outF32[c1 + 4] * outF32[c2 + 4] + outF32[c1 + 5] * outF32[c2 + 5];
        const d20 = outF32[c2 + 3] * outF32[triStart + 3] + outF32[c2 + 4] * outF32[triStart + 4] + outF32[c2 + 5] * outF32[triStart + 5];
        if (d01 < -0.50 || d12 < -0.50 || d20 < -0.50) {
          const gl = Math.sqrt(gx * gx + gy * gy + gz * gz);
          const fnx = gl > 1e-11 ? gx / gl : 0;
          const fny = gl > 1e-11 ? gy / gl : 1;
          const fnz = gl > 1e-11 ? gz / gl : 0;
          for (let vi = triStart; vi <= c2; vi += 18) {
            let vnx = outF32[vi + 3] * 0.50 + fnx * 0.50;
            let vny = outF32[vi + 4] * 0.50 + fny * 0.50;
            let vnz = outF32[vi + 5] * 0.50 + fnz * 0.50;
            const vnl = Math.sqrt(vnx * vnx + vny * vny + vnz * vnz) || 1;
            vnx /= vnl; vny /= vnl; vnz /= vnl;
            outF32[vi + 3] = vnx; outF32[vi + 4] = vny; outF32[vi + 5] = vnz;
            let vtx = outF32[vi + 6], vty = outF32[vi + 7], vtz = outF32[vi + 8];
            const dtn = vtx * vnx + vty * vny + vtz * vnz;
            vtx -= vnx * dtn; vty -= vny * dtn; vtz -= vnz * dtn;
            let vtl = Math.sqrt(vtx * vtx + vty * vty + vtz * vtz);
            if (vtl < 1e-5) {
              if (Math.abs(vny) < 0.9) { vtx = vnz; vty = 0; vtz = -vnx; }
              else { vtx = 1; vty = 0; vtz = 0; }
              vtl = Math.sqrt(vtx * vtx + vty * vty + vtz * vtz) || 1;
            }
            outF32[vi + 6] = vtx / vtl; outF32[vi + 7] = vty / vtl; outF32[vi + 8] = vtz / vtl;
          }
        }
      }
      return o;
    }

    function writeVerts(outF32, offsetFloats, camPos, currentBuilding, fovDeg) {
      const off = offsetFloats | 0;
      writeResult.floatsWritten = 0;
      writeResult.shadowNearEndFloats = 0;
      if (!outF32 || off < 0 || off >= outF32.length) return writeResult;

      const effFov = (typeof fovDeg === 'number' && Number.isFinite(fovDeg)) ? fovDeg : 60.0;
      const fovScale = clamp(60.0 / Math.max(12.0, effFov), 1.0, 5.0);
      const cullLim = CULL_FAR_DIST * fovScale;
      const nearLodDist = LOD_NEAR_DIST * fovScale;
      const shadowNearDist = SHADOW_NEAR_DIST * fovScale;

      let cx = 0, cy = 0, cz = 0;
      if (camPos) {
        if (Array.isArray(camPos) || ArrayBuffer.isView(camPos)) {
          cx = Number.isFinite(camPos[0]) ? camPos[0] : 0;
          cy = Number.isFinite(camPos[1]) ? camPos[1] : 0;
          cz = Number.isFinite(camPos[2]) ? camPos[2] : 0;
        } else {
          cx = Number.isFinite(camPos.x) ? camPos.x : 0;
          cy = Number.isFinite(camPos.y) ? camPos.y : 0;
          cz = Number.isFinite(camPos.z) ? camPos.z : 0;
        }
      }

      let curBldgId = null;
      if (currentBuilding) {
        curBldgId = typeof currentBuilding === 'string'
          ? currentBuilding
          : (currentBuilding.id || (currentBuilding.b && currentBuilding.b.id) || null);
      }

      let nearCount = 0;
      let midCount = 0;
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (!isBuildingOpenForNPC(n, curBldgId)) continue;
        const d = Math.hypot(n.x - cx, (n.y + 1.0) - cy, n.z - cz);
        n._distCam = d;
        if (d > cullLim) continue;
        if (d <= shadowNearDist) nearOrder[nearCount++] = i;
        else midOrder[midCount++] = i;
      }

      let cursor = off;
      const cap = Math.min(outF32.length, off + maxFloats);

      // 1. Emit <= 28m * fovScale visible NPCs first (included in far-shadow dynamic range)
      for (let k = 0; k < nearCount; k++) {
        const n = npcs[nearOrder[k]];
        const wantNear = n._distCam <= nearLodDist;
        let bodyMesh = wantNear ? n.meshNear : n.meshMid;
        let umbMesh = n.isAmbient
          ? (n.umbrellaOpenT >= 0.5
            ? (wantNear ? n.umbrellaOpen : n.umbrellaOpenMid)
            : (wantNear ? n.umbrellaFurled : n.umbrellaFurledMid))
          : null;

        let need = (bodyMesh.emittedVerts + (umbMesh ? umbMesh.emittedVerts : 0)) * STRIDE;
        if (cursor + need > cap && wantNear) {
          bodyMesh = n.meshMid;
          umbMesh = n.isAmbient ? (n.umbrellaOpenT >= 0.5 ? n.umbrellaOpenMid : n.umbrellaFurledMid) : null;
          need = (bodyMesh.emittedVerts + (umbMesh ? umbMesh.emittedVerts : 0)) * STRIDE;
        }
        if (cursor + need > cap) break;
        cursor = emitMeshPart(bodyMesh, n.boneMats, outF32, cursor, n.blink, n.jawOpen, n.browRaise);
        if (umbMesh) cursor = emitMeshPart(umbMesh, n.boneMats, outF32, cursor, 0, 0, 0);
      }
      const shadowNearEndFloats = cursor - off;

      // 2. Emit 28m..60/72m visible NPCs (10-seg streamlined silhouette LOD)
      for (let k = 0; k < midCount; k++) {
        const n = npcs[midOrder[k]];
        const bodyMesh = n.meshMid;
        const umbMesh = n.isAmbient ? (n.umbrellaOpenT >= 0.5 ? n.umbrellaOpenMid : n.umbrellaFurledMid) : null;
        const need = (bodyMesh.emittedVerts + (umbMesh ? umbMesh.emittedVerts : 0)) * STRIDE;
        if (cursor + need > cap) break;
        cursor = emitMeshPart(bodyMesh, n.boneMats, outF32, cursor, n.blink, n.jawOpen, n.browRaise);
        if (umbMesh) cursor = emitMeshPart(umbMesh, n.boneMats, outF32, cursor, 0, 0, 0);
      }

      writeResult.floatsWritten = cursor - off;
      writeResult.shadowNearEndFloats = shadowNearEndFloats;
      return writeResult;
    }

    function getColliders() {
      return colliders;
    }

    function getNearestInteractable(px, py, pz, maxDist) {
      const limit = maxDist !== undefined ? maxDist : 3.1;
      let bestIdx = -1;
      let bestDist = limit;
      for (let i = 0; i < castPublic.length; i++) {
        const n = npcs[i];
        if (Math.abs((py || 0) - n.y) > 2.2) continue;
        const d = Math.hypot((px || 0) - n.x, (pz || 0) - n.z);
        if (d <= bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (bestIdx < 0) return null;
      const n = npcs[bestIdx];
      nearestResult.id = n.id;
      nearestResult.name = n.name;
      nearestResult.role = n.role;
      nearestResult.locationLabel = n.locationLabel;
      nearestResult.indoor = n.indoor;
      nearestResult.buildingId = n.buildingId;
      nearestResult.x = n.x;
      nearestResult.y = n.y;
      nearestResult.z = n.z;
      nearestResult.dist = bestDist;
      nearestResult.headY = n.y + n.metaHeadY;
      nearestResult.eyeY = n.y + n.metaEyeY;
      nearestResult.headAnchorHeight = n.beaconOffsetY;
      nearestResult.headAnchorY = n.y + n.beaconOffsetY;
      nearestResult.hasQuestPrompt = n.hasQuestPrompt;
      nearestResult.hasUnreadQuestDialogue = n.hasUnreadQuestDialogue;
      nearestResult.prompt = n.hasUnreadQuestDialogue
        ? ('✦ [E] 与' + n.name + '交谈 · ' + n.role)
        : ('[E] 与' + n.name + '交谈 · ' + n.role);
      return nearestResult;
    }

    function getInteractionBeacons(px, py, pz, maxDist) {
      const lim = typeof maxDist === 'number' ? maxDist : 28.0;
      const out = [];
      for (let i = 0; i < castPublic.length; i++) {
        const n = npcs[i];
        const d = Math.hypot((px || 0) - n.x, (pz || 0) - n.z);
        if (d > lim) continue;
        if (Math.abs((py || 0) - n.y) > 4.5 && !n.hasUnreadQuestDialogue) continue;
        out.push({
          npcId: n.id,
          name: n.name,
          role: n.role,
          x: n.x,
          y: n.y,
          z: n.z,
          eyeY: n.y + n.metaEyeY,
          headAnchorHeight: n.beaconOffsetY,
          headAnchorY: n.y + n.beaconOffsetY,
          distance: d,
          indoor: n.indoor,
          buildingId: n.buildingId,
          hasQuestPrompt: n.hasQuestPrompt,
          hasUnreadQuestDialogue: n.hasUnreadQuestDialogue,
          prompt: n.hasUnreadQuestDialogue ? ('[E] 与' + n.name + '交谈') : ('[E] ' + n.name)
        });
      }
      return out;
    }

    function getDialogueCameraFraming(npcId, playerPos, shotType) {
      let n = null;
      for (let i = 0; i < castPublic.length; i++) {
        if (matchesNpcIdOrAlias(npcs[i].id, npcId)) { n = npcs[i]; break; }
      }
      if (!n) return null;
      const shot = shotType || 'medium';
      const dist = shot === 'closeup' ? 1.48 : (shot === 'over_shoulder' ? 2.15 : 1.82);
      const sideOff = shot === 'over_shoulder' ? 0.34 : 0.14;
      // Prefer NPC forward vector blended slightly toward player so gate posts / counter walls never block the face!
      const fx = Math.sin(n.yaw), fz = -Math.cos(n.yaw);
      let dirX = fx, dirZ = fz;
      if (playerPos) {
        const px = Array.isArray(playerPos) ? playerPos[0] : (playerPos.x || n.x);
        const pz = Array.isArray(playerPos) ? playerPos[2] : (playerPos.z || n.z);
        const dx = px - n.x, dz = pz - n.z;
        const dP = Math.hypot(dx, dz);
        if (dP > 0.35 && (dx * fx + dz * fz) > -0.25) {
          dirX = fx * 0.62 + (dx / dP) * 0.38;
          dirZ = fz * 0.62 + (dz / dP) * 0.38;
          const dl = Math.hypot(dirX, dirZ) || 1.0;
          dirX /= dl; dirZ /= dl;
        }
      }
      const rx = -dirZ, rz = dirX;
      let camX = n.x + dirX * dist + rx * sideOff;
      let camZ = n.z + dirZ * dist + rz * sideOff;
      const clean = resolveWalkerObstacles(camX, n.y, camZ, 0.36, envColliders);
      camX = clean.x;
      camZ = clean.z;
      const sepD = Math.hypot(camX - n.x, camZ - n.z);
      if (sepD < 1.15 && sepD > 1e-4) {
        camX = n.x + ((camX - n.x) / sepD) * 1.15;
        camZ = n.z + ((camZ - n.z) / sepD) * 1.15;
      }
      const lookY = n.y + n.metaEyeY - (shot === 'closeup' ? 0.03 : 0.07);
      const camY = n.y + n.metaEyeY + (shot === 'closeup' ? 0.01 : 0.04);
      const lookDx = n.x - camX, lookDz = n.z - camZ;
      const camYaw = Math.atan2(lookDx, -lookDz);
      const camPitch = Math.atan2(lookY - camY, Math.max(0.25, Math.hypot(lookDx, lookDz)));
      return {
        npcId: n.id,
        shot: shot,
        camPos: [camX, camY, camZ],
        lookAt: [n.x, lookY, n.z],
        yaw: camYaw,
        pitch: camPitch,
        fovDeg: shot === 'closeup' ? 42 : (shot === 'over_shoulder' ? 52 : 46),
        eyeY: n.y + n.metaEyeY,
        headAnchorY: n.y + n.beaconOffsetY
      };
    }

    function getProximityBark(px, py, pz, actId, talkedSet) {
      if (typeof NS._questProximityBarkFn === 'function') {
        const res = NS._questProximityBarkFn(px, py, pz, actId, talkedSet);
        if (res && res.npcId) {
          setNpcGesture(res.npcId, res.gesture || 'beckoning', { duration: 3.4, facePlayer: true });
        }
        return res;
      }
      return null;
    }

    function getNPCs() {
      return castPublic;
    }

    function getNPCPositions() {
      return npcs.map((n) => ({
        id: n.id,
        name: n.name,
        x: n.x,
        y: n.y,
        z: n.z,
        yaw: n.yaw,
        radius: n.radius,
        headY: n.y + n.metaHeadY,
        indoor: n.indoor,
        isAmbient: n.isAmbient
      }));
    }

    function getCastState() {
      return castPublic;
    }

    function getQAState() {
      return {
        maxFloats,
        cast: castPublic,
        ambient: npcs.filter((n) => n.isAmbient).map((n) => ({
          id: n.id,
          presetId: n.presetId,
          x: n.x,
          y: n.y,
          z: n.z,
          yaw: n.yaw,
          blink: n.blink,
          walkSpeed: n.walkSpeed,
          umbrellaOpenT: n.umbrellaOpenT
        }))
      };
    }

    function getMinimapMarkers() {
      return minimapMarkers;
    }

    function getAllNPCs() {
      return npcs.map((n) => ({
        id: n.id,
        name: n.name,
        isAmbient: n.isAmbient,
        indoor: n.indoor,
        buildingId: n.buildingId,
        x: n.x,
        y: n.y,
        z: n.z,
        yaw: n.yaw,
        radius: n.radius,
        waypoints: n.waypoints ? n.waypoints.map((w) => [w[0], w[1]]) : null
      }));
    }

    return {
      maxFloats,
      update,
      writeVerts,
      setTalkingNpc,
      setFacialOverride,
      setNpcGesture,
      getColliders,
      getNearestInteractable,
      getInteractionBeacons,
      getDialogueCameraFraming,
      getProximityBark,
      getNPCs,
      getAllNPCs,
      getNPCPositions,
      getCastState,
      getQAState,
      getMinimapMarkers,
      isInsideNpcSafeZone
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);


