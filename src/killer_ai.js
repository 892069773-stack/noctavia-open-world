// ===== MODULE: killer_ai.js =====
/* ============================================================================
 * 《十一月的萧邦 · 夜曲》 — Autonomous Plague-Raven Killer AI (R6, R7)
 *  「十一月送葬人 / 乌鸦面具杀人魔」 (The November Undertaker)
 *
 *  • 2.15m articulated rig: rain-slicked tattered black greatcoat & stitched
 *    leather straps (Layer 23), cracked ivory Venetian Plague-Raven mask with
 *    glowing crimson-amber eye lenses (Layer 23), dragging blood-rusted heavy
 *    cleaver/scythe with ground-drag sparks, and crimson-amber storm-lantern.
 *  • Autonomous FSM: PATROL -> INVESTIGATE -> STALK -> CHASE -> DOOR_BASH ->
 *    STUN -> BANISHED.
 *  • NAV_GRAPH A* pathfinding + door-portal linking + collisionWorld sliding +
 *    getWalkableHeight water-avoidance.
 *  • LoS raycast (28m unhooded vs 9m stealth), noise lures, observed hiding-spot
 *    search & timeout (no soft-lock camping), door slam bash (~2.8s).
 *  • Zero top-level DOM queries; zero per-frame heap allocations in steady loop.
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
  function smooth(e0, e1, x) { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
  function spow(x, e) { return x < 0 ? -Math.pow(-x, e) : Math.pow(x, e); }
  function wrapA(a) { let x = (a + PI) % TAU; if (x < 0) x += TAU; return x - PI; }

  const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const vsc = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const vlen = (a) => Math.hypot(a[0], a[1], a[2]);
  const vnorm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-10 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]; };
  const vlerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const rotX = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
  const rotY = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
  const rotZ = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
  const m3Mul = (a, b) => [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8]
  ];
  const m3V = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
  function m3InvT(m) {
    const a00 = m[0], a01 = m[1], a02 = m[2];
    const a10 = m[3], a11 = m[4], a12 = m[5];
    const a20 = m[6], a21 = m[7], a22 = m[8];
    const c00 = a11 * a22 - a12 * a21, c01 = -(a10 * a22 - a12 * a20), c02 = a10 * a21 - a11 * a20;
    const c10 = -(a01 * a22 - a02 * a21), c11 = a00 * a22 - a02 * a20, c12 = -(a00 * a21 - a01 * a20);
    const c20 = a01 * a12 - a02 * a11, c21 = -(a00 * a12 - a02 * a10), c22 = a00 * a11 - a01 * a10;
    const det = a00 * c00 + a01 * c01 + a02 * c02;
    const inv = Math.abs(det) > 1e-10 ? 1.0 / det : 1.0;
    return [c00 * inv, c01 * inv, c02 * inv, c10 * inv, c11 * inv, c12 * inv, c20 * inv, c21 * inv, c22 * inv];
  }
  function rotAlign(fromV, toV) {
    const f = vnorm(fromV), t = vnorm(toV);
    const c = vcross(f, t), d = vdot(f, t);
    const k = 1.0 / Math.max(1e-6, 1.0 + d);
    return [
      1 - (c[1] * c[1] + c[2] * c[2]) * k, c[0] * c[1] * k - c[2], c[0] * c[2] * k + c[1],
      c[1] * c[0] * k + c[2], 1 - (c[0] * c[0] + c[2] * c[2]) * k, c[1] * c[2] * k - c[0],
      c[2] * c[0] * k - c[1], c[2] * c[1] * k + c[0], 1 - (c[0] * c[0] + c[1] * c[1]) * k
    ];
  }

  function crRow(rows, t) {
    const n = rows.length - 1;
    const f = clamp(t, 0, 1) * n;
    let i = Math.floor(f);
    if (i >= n) i = n - 1;
    const u = f - i, u2 = u * u, u3 = u2 * u;
    const r0 = rows[Math.max(0, i - 1)], r1 = rows[i], r2 = rows[i + 1], r3 = rows[Math.min(n, i + 2)];
    const out = new Array(r1.length);
    for (let k = 0; k < r1.length; k++) {
      out[k] = 0.5 * (2 * r1[k] + (-r0[k] + r2[k]) * u + (2 * r0[k] - 5 * r1[k] + 4 * r2[k] - r3[k]) * u2 + (-r0[k] + 3 * r1[k] - 3 * r2[k] + r3[k]) * u3);
    }
    return out;
  }

  // ==========================================================================
  // 1. 2.15m PLAGUE-RAVEN UNDERTAKER RIG (Right-Handed: +X right, +Y up, -Z fwd)
  //    20-Bone Articulated Skeleton + Offline CC0 Parts (NOCTURNE.KILLER_ASSETS)
  // ==========================================================================
  const KB = {
    PELVIS: 0,
    TORSO: 1,
    SPINE_UPPER: 2,
    NECK: 3,
    HEAD: 4,
    ARM_L: 5,
    FOREARM_L: 6,
    HAND_L: 7,
    LANTERN_SWING: 8,
    ARM_R: 9,
    FOREARM_R: 10,
    HAND_R: 11,
    LEG_L: 12,
    KNEE_L: 13,
    LEG_R: 14,
    KNEE_R: 15,
    CAPELET: 16,
    CLOAK_TAIL_L: 17,
    CLOAK_TAIL_C: 18,
    CLOAK_TAIL_R: 19
  };
  const K_NB = 20;
  const K_SCALE = 2.15 / 1.76; // exact 2.15m imposing stature
  const S = (v) => v * K_SCALE;

  const K_PIVOTS = [
    [0, S(0.94), 0],             // 0: PELVIS
    [0, S(1.06), 0],             // 1: TORSO
    [0, S(1.30), -S(0.01)],      // 2: SPINE_UPPER
    [0, S(1.48), -S(0.015)],     // 3: NECK
    [0, S(1.56), -S(0.024)],     // 4: HEAD
    [-S(0.22), S(1.42), 0],      // 5: ARM_L
    [-S(0.24), S(1.16), S(0.015)],// 6: FOREARM_L
    [-S(0.235), S(0.91), -S(0.105)],// 7: HAND_L
    [-S(0.235), S(0.89), -S(0.130)],// 8: LANTERN_SWING
    [S(0.22), S(1.42), 0],       // 9: ARM_R
    [S(0.24), S(1.16), S(0.015)],// 10: FOREARM_R
    [S(0.240), S(0.90), -S(0.105)],// 11: HAND_R
    [-S(0.102), S(0.90), 0],     // 12: LEG_L
    [-S(0.102), S(0.50), -S(0.012)],// 13: KNEE_L
    [S(0.102), S(0.90), 0],      // 14: LEG_R
    [S(0.102), S(0.50), -S(0.012)],// 15: KNEE_R
    [0, S(1.46), S(0.02)],       // 16: CAPELET
    [-S(0.165), S(0.96), -S(0.02)],// 17: CLOAK_TAIL_L
    [0, S(0.96), S(0.115)],      // 18: CLOAK_TAIL_C
    [S(0.165), S(0.96), -S(0.02)]// 19: CLOAK_TAIL_R
  ];

  // Local tip coordinates inside LANTERN_SWING and HAND_R (blade tip) for world-space lights/sparks
  const LANTERN_CORE_LOCAL = [-S(0.235), S(0.89) - 0.195 * K_SCALE, -S(0.130)];
  let BLADE_TIP_LOCAL = [S(0.240), S(0.90) - S(0.45), -S(0.105) - S(0.68)];

  let KILLER_MESH = null;

  function buildKillerMesh() {
    const mb = {
      P: [], N: [], T: [], TW: [], A: [], BI: [], BW: [], F: [], I: [], n: 0,
      vert(p, n, t, u, v, mat, ao, em, weights, flag, tw) {
        const nl = Math.hypot(n[0], n[1], n[2]) || 1;
        const nx = n[0] / nl, ny = n[1] / nl, nz = n[2] / nl;
        const ndt = t[0] * nx + t[1] * ny + t[2] * nz;
        let tx = t[0] - nx * ndt, ty = t[1] - ny * ndt, tz = t[2] - nz * ndt;
        let tl = Math.hypot(tx, ty, tz);
        if (tl < 1e-5) { tx = Math.abs(ny) < 0.9 ? nz : 1; ty = 0; tz = Math.abs(ny) < 0.9 ? -nx : 0; tl = Math.hypot(tx, ty, tz) || 1; }
        let b0 = 0, w0 = 1, b1 = 0, w1 = 0;
        if (weights && weights.length) {
          b0 = weights[0][0]; w0 = weights[0][1];
          if (weights.length > 1 && weights[1][1] > 1e-4) {
            b1 = weights[1][0]; w1 = weights[1][1];
            const sm = w0 + w1; w0 /= sm; w1 /= sm;
          } else { w0 = 1; b1 = b0; w1 = 0; }
        }
        this.P.push(
          Number.isFinite(p[0]) ? p[0] : 0,
          Number.isFinite(p[1]) ? p[1] : 0,
          Number.isFinite(p[2]) ? p[2] : 0
        );
        this.N.push(nx, ny, nz);
        this.T.push(tx / tl, ty / tl, tz / tl);
        this.TW.push(tw === -1 ? -1 : 1);
        this.A.push(u, v, mat[0], clamp(ao, 0.16, 1.0), mat[1], mat[2], mat[3], em || 0);
        this.BI.push(b0 | 0, b1 | 0);
        this.BW.push(w0, w1);
        this.F.push(flag || 0);
        return this.n++;
      },
      triCCW(a, b, c) {
        const P = this.P, Nm = this.N;
        const a3 = a * 3, b3 = b * 3, c3 = c * 3;
        const e1x = P[b3] - P[a3], e1y = P[b3 + 1] - P[a3 + 1], e1z = P[b3 + 2] - P[a3 + 2];
        const e2x = P[c3] - P[a3], e2y = P[c3 + 1] - P[a3 + 1], e2z = P[c3 + 2] - P[a3 + 2];
        const gx = e1y * e2z - e1z * e2y, gy = e1z * e2x - e1x * e2z, gz = e1x * e2y - e1y * e2x;
        if (gx * gx + gy * gy + gz * gz <= 1e-14) return;
        const nx = Nm[a3] + Nm[b3] + Nm[c3], ny = Nm[a3 + 1] + Nm[b3 + 1] + Nm[c3 + 1], nz = Nm[a3 + 2] + Nm[b3 + 2] + Nm[c3 + 2];
        const dot = gx * nx + gy * ny + gz * nz;
        if (Math.abs(dot) <= 1e-14) return;
        if (dot > 0) this.I.push(a, b, c);
        else this.I.push(a, c, b);
      },
      surface(fn, o) {
        const nu = o.nu || 14, nv = o.nv || 6;
        const h = 1e-4;
        const normalAt = (u, v) => {
          let vv = v;
          for (let att = 0; att < 5; att++) {
            const pu1 = fn(u + h, vv), pu0 = fn(u - h, vv);
            const va = Math.max(0, vv - h), vb = Math.min(1, vv + h);
            const pv1 = fn(u, vb), pv0 = fn(u, va);
            const du = vsub(pu1, pu0), dv = vsub(pv1, pv0);
            const cr = vcross(du, dv);
            const ld = vlen(du), lv = vlen(dv), lc = vlen(cr);
            if (ld > 1e-9 && lv > 1e-9 && lc > 1e-6 * ld * lv) return { n: vsc(cr, 1 / lc), t: vsc(du, 1 / ld) };
            vv = vv + (0.5 - vv) * 0.03 * (att + 1);
          }
          return { n: [0, 1, 0], t: [1, 0, 0] };
        };
        let sign = 1;
        if (o.outAt) {
          sign = vdot(normalAt(o.outAt[0], o.outAt[1]).n, o.outAt[2]) >= 0 ? 1 : -1;
        } else {
          let cen = [0, 0, 0];
          for (let k = 0; k < 12; k++) cen = vadd(cen, fn(k / 12, 0.5));
          cen = vsc(cen, 1 / 12);
          sign = vdot(normalAt(0.31, 0.5).n, vsub(fn(0.31, 0.5), cen)) >= 0 ? 1 : -1;
        }
        const base = this.n;
        const su = o.uvScale ? o.uvScale[0] : 1, sv = o.uvScale ? o.uvScale[1] : 1;
        for (let j = 0; j <= nv; j++) {
          const v = j / nv;
          for (let i = 0; i <= nu; i++) {
            const u = i / nu;
            const p = fn(u, v);
            const r = normalAt(u, v);
            const mat = typeof o.mat === 'function' ? o.mat(u, v, p) : o.mat;
            const ao = typeof o.ao === 'function' ? o.ao(u, v, p) : (o.ao !== undefined ? o.ao : 0.88);
            const em = typeof o.em === 'function' ? o.em(u, v, p) : (o.em || 0);
            const w = typeof o.weights === 'function' ? o.weights(u, v, p) : o.weights;
            this.vert(p, vsc(r.n, sign), r.t, u * su, v * sv, mat, ao, em, w, o.flag);
          }
        }
        const nc = nu + 1;
        for (let j = 0; j < nv; j++) {
          for (let i = 0; i < nu; i++) {
            const a = base + j * nc + i, b = a + 1, c = a + nc + 1, d = a + nc;
            this.triCCW(a, b, c);
            this.triCCW(a, c, d);
          }
        }
      },
      // Thick double-sided manifold garment shell (outer leather + inner cloth lining + rolled seam edges -> 0 CW tris!)
      thickSurface(fn, o) {
        const nu = o.nu || 16, nv = o.nv || 8;
        const halfT = o.thick !== undefined ? o.thick * 0.5 : S(0.0032);
        const h = 1e-4;
        const frameAt = (u, v) => {
          let vv = v;
          for (let att = 0; att < 5; att++) {
            const pu1 = fn(u + h, vv), pu0 = fn(u - h, vv);
            const va = Math.max(0, vv - h), vb = Math.min(1, vv + h);
            const pv1 = fn(u, vb), pv0 = fn(u, va);
            const du = vsub(pu1, pu0), dv = vsub(pv1, pv0);
            const cr = vcross(du, dv);
            const ld = vlen(du), lv = vlen(dv), lc = vlen(cr);
            if (ld > 1e-9 && lv > 1e-9 && lc > 1e-6 * ld * lv) {
              return { n: vsc(cr, 1 / lc), t: vsc(du, 1 / ld), dv: vsc(dv, 1 / lv) };
            }
            vv = vv + (0.5 - vv) * 0.03 * (att + 1);
          }
          return { n: [0, 1, 0], t: [1, 0, 0], dv: [0, 1, 0] };
        };
        let sign = 1;
        if (o.outAt) {
          sign = vdot(frameAt(o.outAt[0], o.outAt[1]).n, o.outAt[2]) >= 0 ? 1 : -1;
        } else {
          let cen = [0, 0, 0];
          for (let k = 0; k < 12; k++) cen = vadd(cen, fn(k / 12, 0.5));
          cen = vsc(cen, 1 / 12);
          sign = vdot(frameAt(0.31, 0.5).n, vsub(fn(0.31, 0.5), cen)) >= 0 ? 1 : -1;
        }
        const su = o.uvScale ? o.uvScale[0] : 1, sv = o.uvScale ? o.uvScale[1] : 1;
        const nc = nu + 1;
        const outBase = this.n;
        const edgeFadeU = (u) => o.closedU ? 1.0 : Math.min(1.0, Math.sin(u * PI) * 8.0);
        // Outer shell
        for (let j = 0; j <= nv; j++) {
          const v = j / nv;
          for (let i = 0; i <= nu; i++) {
            const u = i / nu;
            const p0 = fn(u, v);
            const fr = frameAt(u, v);
            const nOut = vsc(fr.n, sign);
            const ht = halfT * edgeFadeU(u);
            const p = vadd(p0, vsc(nOut, ht));
            const mat = typeof o.mat === 'function' ? o.mat(u, v, p) : o.mat;
            const ao = typeof o.ao === 'function' ? o.ao(u, v, p) : (o.ao !== undefined ? o.ao : 0.86);
            const w = typeof o.weights === 'function' ? o.weights(u, v, p) : o.weights;
            this.vert(p, nOut, fr.t, u * su, v * sv, mat, ao, 0, w, o.flag);
          }
        }
        // Inner lining shell
        const inBase = this.n;
        const inMatDefault = o.innerMat || o.mat;
        for (let j = 0; j <= nv; j++) {
          const v = j / nv;
          for (let i = 0; i <= nu; i++) {
            const u = i / nu;
            const p0 = fn(u, v);
            const fr = frameAt(u, v);
            const nOut = vsc(fr.n, sign);
            const nIn = vsc(nOut, -1);
            const ht = halfT * edgeFadeU(u);
            const p = vadd(p0, vsc(nIn, ht));
            const mat = typeof inMatDefault === 'function' ? inMatDefault(u, v, p) : inMatDefault;
            const aoIn = typeof o.aoInner === 'function' ? o.aoInner(u, v, p) : clamp((typeof o.ao === 'function' ? o.ao(u, v, p) : 0.72) * 0.70, 0.22, 0.72);
            const w = typeof o.weights === 'function' ? o.weights(u, v, p) : o.weights;
            this.vert(p, nIn, fr.t, u * su, v * sv, mat, aoIn, 0, w, o.flag);
          }
        }
        for (let j = 0; j < nv; j++) {
          for (let i = 0; i < nu; i++) {
            const a = outBase + j * nc + i, b = a + 1, c = a + nc + 1, d = a + nc;
            this.triCCW(a, b, c);
            this.triCCW(a, c, d);
            const ia = inBase + j * nc + i, ib = ia + 1, ic = ia + nc + 1, id = ia + nc;
            this.triCCW(ia, ic, ib);
            this.triCCW(ia, id, ic);
          }
        }
        // Stitch bottom tattered hem (j=0) with rolled edge strip
        const hemBase = this.n;
        for (let i = 0; i <= nu; i++) {
          const u = i / nu;
          const p0 = fn(u, 0);
          const fr = frameAt(u, 0);
          const nEdge = vnorm(vsc(fr.dv, -1));
          const ht = halfT * edgeFadeU(u);
          const mat = typeof o.mat === 'function' ? o.mat(u, 0, p0) : o.mat;
          const w = typeof o.weights === 'function' ? o.weights(u, 0, p0) : o.weights;
          this.vert(vadd(p0, vsc(nEdge, ht * 0.65)), nEdge, fr.t, u * su, 0, mat, 0.54, 0, w, o.flag);
        }
        for (let i = 0; i < nu; i++) {
          const oa = outBase + i, ob = oa + 1;
          const ia = inBase + i, ib = ia + 1;
          const ha = hemBase + i, hb = ha + 1;
          this.triCCW(oa, ha, hb);
          this.triCCW(oa, hb, ob);
          this.triCCW(ha, ia, ib);
          this.triCCW(ha, ib, hb);
        }
      }
    };

    function superEll(c, rx, ry, rz, e1, e2, o) {
      const R = o.rot || null;
      mb.surface((u, v) => {
        const th = u * TAU, ph = -PI * 0.5 + PI * v;
        const cp = Math.cos(ph), sp = Math.sin(ph);
        let p = [rx * spow(cp, e1) * spow(Math.cos(th), e2), ry * spow(sp, e1), rz * spow(cp, e1) * spow(Math.sin(th), e2)];
        if (R) p = m3V(R, p);
        return vadd(c, p);
      }, o);
    }

    function tube(a, b, r0, r1, nu, nv, mat, ao, em, weights, flag) {
      const dir = vsub(b, a), len = vlen(dir);
      if (len < 1e-6) return;
      const d = vsc(dir, 1 / len);
      const ref = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const ex = vnorm(vcross(ref, d)), ez = vcross(d, ex);
      mb.surface((u, v) => {
        const th = u * TAU, r = lerp(r0, r1 !== undefined ? r1 : r0, v);
        const c = Math.cos(th), sn = Math.sin(th), p = vlerp(a, b, v);
        return [p[0] + (ex[0] * c + ez[0] * sn) * r, p[1] + (ex[1] * c + ez[1] * sn) * r, p[2] + (ex[2] * c + ez[2] * sn) * r];
      }, { nu: nu || 8, nv: nv || 2, mat, ao: ao || 0.85, em: em || 0, weights, flag, outAt: [0, 0.5, ex], uvScale: [0.8, 1.2] });
    }

    // Helper: Transform & skin an offline CC0 mesh part from NOCTURNE.KILLER_ASSETS into bind pose
    const KA = NS.KILLER_ASSETS;
    function appendAssetPart(partName, o) {
      if (!KA || typeof KA.getPart !== 'function') return false;
      const part = KA.getPart(partName);
      if (!part || !part.vCount || !part.idx) return false;
      const sc = o.scale || [1, 1, 1];
      const R = o.rot || [1, 0, 0, 0, 1, 0, 0, 0, 1];
      const preOff = o.preOffset || [0, 0, 0];
      const posOff = o.offset || [0, 0, 0];
      // Combined 3x3 linear transform: M = R * diag(sc)
      const M = [
        R[0] * sc[0], R[1] * sc[1], R[2] * sc[2],
        R[3] * sc[0], R[4] * sc[1], R[5] * sc[2],
        R[6] * sc[0], R[7] * sc[1], R[8] * sc[2]
      ];
      const Nmat = m3InvT(M);
      const baseMat = o.mat || [part.defaultLayer || 24, part.color[0], part.color[1], part.color[2]];
      const em = o.em !== undefined ? o.em : (part.emissive || 0);
      const flg = o.flag || 0;
      const aoScale = o.aoScale !== undefined ? o.aoScale : 1.0;
      const aoBias = o.aoBias !== undefined ? o.aoBias : 0.0;
      const vBase = mb.n;
      const pos = part.pos, nrm = part.norm, tang = part.tang, uv = part.uv, ao = part.ao;
      for (let i = 0; i < part.vCount; i++) {
        const i3 = i * 3, i4 = i * 4, i2 = i * 2;
        const lx = pos[i3] + preOff[0];
        const ly = pos[i3 + 1] + preOff[1];
        const lz = pos[i3 + 2] + preOff[2];
        const wx = M[0] * lx + M[1] * ly + M[2] * lz + posOff[0];
        const wy = M[3] * lx + M[4] * ly + M[5] * lz + posOff[1];
        const wz = M[6] * lx + M[7] * ly + M[8] * lz + posOff[2];

        const nx0 = nrm[i3], ny0 = nrm[i3 + 1], nz0 = nrm[i3 + 2];
        const wnx = Nmat[0] * nx0 + Nmat[1] * ny0 + Nmat[2] * nz0;
        const wny = Nmat[3] * nx0 + Nmat[4] * ny0 + Nmat[5] * nz0;
        const wnz = Nmat[6] * nx0 + Nmat[7] * ny0 + Nmat[8] * nz0;

        const tx0 = tang[i4], ty0 = tang[i4 + 1], tz0 = tang[i4 + 2];
        const wtx = M[0] * tx0 + M[1] * ty0 + M[2] * tz0;
        const wty = M[3] * tx0 + M[4] * ty0 + M[5] * tz0;
        const wtz = M[6] * tx0 + M[7] * ty0 + M[8] * tz0;

        const lp = [lx, ly, lz], wp = [wx, wy, wz];
        const mat = typeof o.mat === 'function' ? o.mat(lp, wp) : baseMat;
        const vAo = clamp(ao[i] * aoScale + aoBias, 0.22, 1.0);
        const w = typeof o.weights === 'function' ? o.weights(lp, wp) : o.weights;
        const tw = sc[0] * sc[1] * sc[2] < 0 ? -tang[i4 + 3] : tang[i4 + 3];
        mb.vert(wp, [wnx, wny, wnz], [wtx, wty, wtz], uv[i2], uv[i2 + 1], mat, vAo, em, w, flg, tw);
      }
      const idx = part.idx;
      for (let t = 0; t < idx.length; t += 3) {
        mb.triCCW(vBase + idx[t], vBase + idx[t + 1], vBase + idx[t + 2]);
      }
      return true;
    }

    // Calibrated 28-Layer PBR Material Palette (L24 Oiled Leather, L25 Tarnished Brass, L26 Forged Iron/Steel, L7 Wool Cloth)
    // Note: shader computes albedo = texAlbedo * vTint. L24 linMean=[0.21,0.09,0.05], L25=[0.37,0.24,0.12], L26=[0.09,0.07,0.05]
    const coatLeather = [24, 0.18, 0.21, 0.24];     // weathered midnight-charcoal oiled storm leather
    const capeletLeather = [24, 0.16, 0.17, 0.19];  // deep charcoal-obsidian oiled shoulder capelet leather
    const coatCloth = [7, 0.10, 0.10, 0.12];        // deep obsidian-charcoal broadcloth inner lining & under-frock
    const cowlLeather = [24, 0.17, 0.20, 0.23];     // dark charcoal-obsidian stitched cowl hood & trousers
    const maskLeather = [24, 0.34, 0.28, 0.23];     // dark oiled umber stitched plague beak mask (subtly distinct from obsidian cloak)
    const hatLeather = [24, 0.18, 0.20, 0.23];      // weathered midnight-charcoal wide-brimmed hat
    const strapLeather = [24, 0.24, 0.21, 0.20];    // dark espresso-obsidian baldric harness, belt & rain boots
    const gloveLeather = [24, 0.20, 0.21, 0.22];    // dark charcoal-obsidian oiled gloves
    const crimsonLeather = [24, 0.46, 0.14, 0.13];  // deep dried-oxblood leather hatband & cord wrap
    const brassMat = [25, 0.94, 0.88, 0.78];        // tarnished antique Venetian brass (goggles, buckles, buttons, crossguard)
    const ironCageMat = [26, 0.82, 0.86, 0.96];     // forged dark wrought iron (Lantern_01 cage)
    const saberSteel = [26, 1.85, 1.98, 2.20];      // rain-sheened dark honed Venetian ceremonial steel blade
    const goggleGlass = [26, 0.18, 0.18, 0.22];     // dark convex specular tinted goggle lenses
    const eyeEmber = [5, 1.38, 0.22, 0.04];         // subtle menacing crimson-amber inner ember glint (flag 2)
    const lanternCore = [5, 1.42, 0.30, 0.08];      // intense crimson-amber storm-lantern flame core (flag 1, em > 1.8)
    const vialGlass = [3, 0.16, 0.24, 0.18];        // dark apothecary glass vials on belt

    // ------------------------------------------------------------------------
    // 1. Articulated Legs (LEG_L/R -> KNEE_L/R) & Tall Buckled Rain Boots (boot_l / boot_r)
    // ------------------------------------------------------------------------
    for (const side of [-1, 1]) {
      const legB = side < 0 ? KB.LEG_L : KB.LEG_R;
      const kneeB = side < 0 ? KB.KNEE_L : KB.KNEE_R;
      const lx = side * S(0.102);
      // Creased undertaker trousers spanning hip (y=0.92) down into boot cuff (y=0.34)
      mb.surface((u, v) => {
        const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
        const y = lerp(S(0.92), S(0.32), v);
        const zKnee = -S(0.012) * Math.exp(-Math.pow((v - 0.68) / 0.24, 2));
        const rBase = lerp(S(0.088), S(0.062), Math.pow(v, 0.85));
        const kneeFolds = S(0.0046) * Math.exp(-Math.pow((v - 0.68) / 0.14, 2)) * Math.sin(v * 48.0 + th * 2.0);
        const crease = S(0.0028) * Math.sin(th * 4.0 + v * 9.0 * side);
        return [lx + (rBase + kneeFolds + crease) * c, y, zKnee + (rBase * 1.06 + kneeFolds + crease) * sn];
      }, {
        nu: 14, nv: 10, mat: cowlLeather, uvScale: [2.0, 2.8],
        ao: (u, v) => clamp(0.68 + 0.16 * (1 - v), 0.38, 0.92),
        outAt: [0, 0.5, [1, 0, 0]],
        weights: (u, v, p) => {
          const t = clamp((S(0.60) - p[1]) / S(0.20), 0, 1);
          return t <= 0.02 ? [[legB, 1]] : (t >= 0.98 ? [[kneeB, 1]] : [[legB, 1 - t], [kneeB, t]]);
        }
      });
      // CC0 MakeHuman Tall Buckled Rain Boots (boot_l / boot_r)
      const partKey = side < 0 ? 'boot_l' : 'boot_r';
      const shinPreX = side < 0 ? 0.003 : 0.008;
      const shinPreZ = side < 0 ? -0.088 : -0.095;
      if (!appendAssetPart(partKey, {
        preOffset: [shinPreX, 0, shinPreZ],
        scale: [0.82 * K_SCALE, 0.96 * K_SCALE, 0.94 * K_SCALE],
        offset: [lx, 0, -S(0.012)],
        mat: strapLeather,
        aoScale: 0.92,
        weights: () => [[kneeB, 1]]
      })) {
        superEll([lx, S(0.055), -S(0.055)], S(0.050), S(0.054), S(0.134), 0.75, 0.85, {
          nu: 10, nv: 5, mat: strapLeather, ao: 0.72, weights: () => [[kneeB, 1]]
        });
      }
      // Tarnished brass boot-cuff buckle accent
      superEll([lx + side * S(0.068), S(0.37), -S(0.015)], S(0.008), S(0.016), S(0.018), 0.45, 0.55, {
        nu: 6, nv: 2, mat: brassMat, ao: 0.90, weights: () => [[kneeB, 1]]
      });
    }

    // ------------------------------------------------------------------------
    // 2. Sculpted Greatcoat Torso (PELVIS -> TORSO -> SPINE_UPPER) + Cross-Chest Baldric & Pouches
    // ------------------------------------------------------------------------
    const TORSO_PROF = [
      [S(0.92), S(0.168), S(0.126), 0.0, 2.3],
      [S(1.03), S(0.166), S(0.126), -S(0.003), 2.35],
      [S(1.16), S(0.184), S(0.136), -S(0.007), 2.45],
      [S(1.31), S(0.228), S(0.144), -S(0.012), 2.6],
      [S(1.44), S(0.256), S(0.134), -S(0.018), 2.8],
      [S(1.50), S(0.102), S(0.090), -S(0.020), 2.1]
    ];
    const evalKillerTorsoFold = (th, v, y) => {
      const sn = Math.sin(th), c = Math.cos(th);
      const beltGather = S(0.0064) * Math.exp(-Math.pow((y - S(1.045)) / S(0.075), 2))
        * (0.62 * Math.sin(th * 9.0 + 0.5) + 0.38 * Math.cos(th * 14.0 - v * 5.0));
      const xPull = S(0.0044) * smooth(0.12, 0.78, v) * (1 - smooth(0.82, 0.96, v))
        * (0.55 * Math.sin(th * 6.0 + v * 11.0) + 0.45 * Math.sin(th * 6.0 - v * 11.0 + 1.1));
      const placket = (sn > 0.35 && y > S(1.02) && y < S(1.46))
        ? S(0.0048) * smooth(-S(0.015), S(0.010), c * S(0.18)) * (1 - smooth(S(0.058), S(0.078), Math.abs(c) * S(0.18)))
        : 0.0;
      const backFolds = S(0.0052) * Math.max(0, -sn) * smooth(0.18, 0.75, v) * Math.cos(th * 8.0 + v * 6.0);
      return beltGather + xPull + placket + backFolds;
    };
    mb.surface((u, v) => {
      const r = crRow(TORSO_PROF, v);
      const th = u * TAU, c = Math.cos(th), sn = Math.sin(th), e = 2 / r[4];
      const f = evalKillerTorsoFold(th, v, r[0]);
      return [(r[1] + f) * spow(c, e), r[0], r[3] - (r[2] + f) * spow(sn, e)];
    }, {
      nu: 22, nv: 12, mat: coatLeather, uvScale: [3.2, 2.8],
      ao: (u, v, p) => clamp(0.64 + 0.22 * v + evalKillerTorsoFold(u * TAU, v, p[1]) * 18.0, 0.32, 0.94),
      weights: (u, v, p) => {
        const y = p[1];
        if (y < S(1.06)) {
          const t = clamp((y - S(0.92)) / S(0.14), 0, 1);
          return [[KB.PELVIS, 1 - t], [KB.TORSO, t]];
        }
        if (y < S(1.30)) {
          const t = clamp((y - S(1.16)) / S(0.14), 0, 1);
          return [[KB.TORSO, 1 - t], [KB.SPINE_UPPER, t]];
        }
        return [[KB.SPINE_UPPER, 1]];
      }
    });

    // Cross-chest stitched leather baldric straps + belt + CC0 harness_buckle clasps + belt pouches/vials + mortuary key-ring
    tube([-S(0.145), S(1.45), -S(0.105)], [S(0.165), S(1.00), -S(0.125)], S(0.020), S(0.019), 6, 2, strapLeather, 0.85, 0, (u, v) => v < 0.5 ? [[KB.SPINE_UPPER, 1 - v], [KB.TORSO, v]] : [[KB.TORSO, 1.5 - v], [KB.PELVIS, v - 0.5]]);
    tube([S(0.145), S(1.45), -S(0.105)], [-S(0.165), S(1.00), -S(0.125)], S(0.020), S(0.019), 6, 2, strapLeather, 0.85, 0, (u, v) => v < 0.5 ? [[KB.SPINE_UPPER, 1 - v], [KB.TORSO, v]] : [[KB.TORSO, 1.5 - v], [KB.PELVIS, v - 0.5]]);
    // Back baldric continuation across shoulder blades
    tube([-S(0.145), S(1.45), S(0.095)], [S(0.165), S(1.00), S(0.115)], S(0.019), S(0.019), 6, 2, strapLeather, 0.80, 0, () => [[KB.SPINE_UPPER, 0.6], [KB.TORSO, 0.4]]);
    tube([S(0.145), S(1.45), S(0.095)], [-S(0.165), S(1.00), S(0.115)], S(0.019), S(0.019), 6, 2, strapLeather, 0.80, 0, () => [[KB.SPINE_UPPER, 0.6], [KB.TORSO, 0.4]]);

    // Waist belt strap
    mb.surface((u, v) => {
      const th = u * TAU;
      const y = lerp(S(0.972), S(1.032), v);
      return [S(0.176) * Math.cos(th), y, -S(0.135) * Math.sin(th)];
    }, {
      nu: 20, nv: 2, mat: strapLeather, ao: 0.78, uvScale: [4.0, 0.5],
      weights: () => [[KB.PELVIS, 0.72], [KB.TORSO, 0.28]]
    });
    // CC0 Poly Haven harness_buckle on waist belt & chest baldric cross
    if (!appendAssetPart('harness_buckle', {
      scale: [0.95 * K_SCALE, 1.10 * K_SCALE, 1.0 * K_SCALE],
      offset: [0, S(1.002), -S(0.140)],
      mat: brassMat,
      weights: () => [[KB.PELVIS, 0.75], [KB.TORSO, 0.25]]
    })) {
      superEll([0, S(1.00), -S(0.138)], S(0.036), S(0.028), S(0.011), 0.4, 0.4, { nu: 8, nv: 3, mat: brassMat, ao: 0.92, weights: () => [[KB.PELVIS, 1]] });
    }
    appendAssetPart('harness_buckle', {
      scale: [0.76 * K_SCALE, 0.88 * K_SCALE, 0.90 * K_SCALE],
      offset: [0, S(1.23), -S(0.146)],
      mat: brassMat,
      weights: () => [[KB.TORSO, 0.55], [KB.SPINE_UPPER, 0.45]]
    });

    // Sculpted leather apothecary belt pouches + glass vials at right hip & mortuary key-ring at left hip
    for (const pxOff of [-S(0.085), S(0.155)]) {
      const pzOff = pxOff < 0 ? -S(0.125) : -S(0.065);
      superEll([pxOff, S(0.935), pzOff], S(0.038), S(0.048), S(0.026), 0.55, 0.65, {
        nu: 8, nv: 4, mat: strapLeather, ao: 0.76, weights: () => [[KB.PELVIS, 1]]
      });
      superEll([pxOff, S(0.955), pzOff - S(0.012)], S(0.012), S(0.012), S(0.008), 0.5, 0.6, {
        nu: 5, nv: 2, mat: brassMat, ao: 0.90, weights: () => [[KB.PELVIS, 1]]
      });
    }
    for (let vi = 0; vi < 2; vi++) {
      const vx = S(0.12 + vi * 0.034), vz = -S(0.122 + vi * 0.008);
      tube([vx, S(0.96), vz], [vx, S(1.03), vz], S(0.010), S(0.009), 6, 1, vialGlass, 0.9, 0, () => [[KB.TORSO, 0.5], [KB.PELVIS, 0.5]]);
      superEll([vx, S(1.032), vz], S(0.011), S(0.008), S(0.011), 0.6, 0.7, { nu: 5, nv: 2, mat: brassMat, ao: 0.88, weights: () => [[KB.TORSO, 0.5], [KB.PELVIS, 0.5]] });
    }
    // Hanging forged-iron mortuary key-ring + 3 keys at left hip
    const krX = -S(0.188), krY = S(0.92), krZ = -S(0.032);
    mb.surface((u, v) => {
      const a = u * TAU, b = v * TAU;
      const R = S(0.026), r = S(0.0046);
      return [krX + r * Math.sin(b), krY + (R + r * Math.cos(b)) * Math.sin(a), krZ + (R + r * Math.cos(b)) * Math.cos(a)];
    }, { nu: 10, nv: 4, mat: ironCageMat, ao: 0.80, weights: () => [[KB.PELVIS, 0.7], [KB.CLOAK_TAIL_L, 0.3]] });
    for (let ki = 0; ki < 3; ki++) {
      const ka = (ki - 1) * 0.26;
      const kTop = [krX - S(0.004) * Math.abs(ki - 1), krY - S(0.022), krZ + Math.sin(ka) * S(0.010)];
      const kBot = [kTop[0] - S(0.006), kTop[1] - S(0.072 + (ki === 1 ? 0.014 : 0)), kTop[2] + Math.sin(ka) * S(0.024)];
      tube(kTop, kBot, S(0.0038), S(0.0034), 5, 1, ironCageMat, 0.82, 0, () => [[KB.PELVIS, 0.65], [KB.CLOAK_TAIL_L, 0.35]]);
    }
    // Tarnished brass greatcoat double-breasted buttons
    for (const bxSide of [-1, 1]) {
      for (let bi = 0; bi < 3; bi++) {
        superEll([bxSide * S(0.058), S(1.13 + bi * 0.120), -S(0.138 + bi * 0.005)], S(0.011), S(0.011), S(0.006), 0.6, 0.7, {
          nu: 6, nv: 2, mat: brassMat, ao: 0.88, weights: () => bi < 2 ? [[KB.TORSO, 1]] : [[KB.SPINE_UPPER, 1]]
        });
      }
    }

    // ------------------------------------------------------------------------
    // 3. Multi-Tiered Tattered Shoulder Capelet (KB.CAPELET) & Gothic Storm-Collar
    //    Sleek tailored shoulder silhouette, thick double-sided outward-normal geometry (0 CW tris!)
    // ------------------------------------------------------------------------
    const mantleFold1 = (th, t) => Math.pow(t, 0.74) * (
      S(0.0085) * Math.sin(th * 8.0 + 0.45 * t) +
      S(0.0046) * Math.sin(th * 13.0 - 1.2 * t + 0.9) +
      S(0.0024) * Math.cos(th * 19.0 + 0.4)
    );
    mb.thickSurface((u, v) => {
      const gap = lerp(0.46, 0.28, v);
      const th = PI * 0.5 + gap * 0.5 + (TAU - gap) * u;
      const notch = (0.044 * Math.max(0, Math.sin(th * 6.0)) + 0.020 * Math.sin(th * 11.0 + 0.7)) * (1 - v);
      const y = lerp(S(1.13) - notch, S(1.495), v);
      const t = 1 - v;
      const mf = mantleFold1(th, t);
      const rx = lerp(S(0.108), S(0.278), Math.pow(t, 0.72)) + mf;
      const rz = lerp(S(0.098), S(0.186), Math.pow(t, 0.72)) + mf;
      return [rx * Math.cos(th), y, -S(0.015) - rz * Math.sin(th)];
    }, {
      nu: 28, nv: 6, thick: S(0.0052), closedU: false,
      mat: capeletLeather, innerMat: coatCloth,
      ao: (u, v) => clamp(0.56 + 0.30 * v + mantleFold1(u * TAU, 1 - v) * 14.0, 0.30, 0.94),
      uvScale: [4.2, 2.2],
      outAt: [0.5, 0.5, [0, 0, 1]],
      weights: (u, v) => v > 0.72 ? [[KB.SPINE_UPPER, (v - 0.72) / 0.28], [KB.CAPELET, 1 - (v - 0.72) / 0.28]] : [[KB.CAPELET, 1]]
    });

    const mantleFold2 = (th, t) => Math.pow(t, 0.76) * (
      S(0.0078) * Math.sin(th * 7.0 - 0.5 * t + 1.1) +
      S(0.0042) * Math.cos(th * 12.0 + 1.3 * t)
    );
    mb.thickSurface((u, v) => {
      const gap = lerp(0.62, 0.34, v);
      const th = PI * 0.5 + gap * 0.5 + (TAU - gap) * u;
      const notch = (0.038 * Math.max(0, Math.sin(th * 7.0 + 1.35)) + 0.016 * Math.cos(th * 13.0)) * (1 - v);
      const y = lerp(S(1.255) - notch, S(1.508), v);
      const t = 1 - v;
      const mf = mantleFold2(th, t);
      const rx = lerp(S(0.114), S(0.262), Math.pow(t, 0.76)) + S(0.010) + mf;
      const rz = lerp(S(0.102), S(0.174), Math.pow(t, 0.76)) + S(0.010) + mf;
      return [rx * Math.cos(th), y, -S(0.015) - rz * Math.sin(th)];
    }, {
      nu: 26, nv: 5, thick: S(0.0050), closedU: false,
      mat: capeletLeather, innerMat: coatCloth,
      ao: (u, v) => clamp(0.62 + 0.28 * v + mantleFold2(u * TAU, 1 - v) * 16.0, 0.34, 0.96),
      uvScale: [4.0, 2.0],
      outAt: [0.5, 0.5, [0, 0, 1]],
      weights: (u, v) => v > 0.70 ? [[KB.SPINE_UPPER, (v - 0.70) / 0.30], [KB.CAPELET, 1 - (v - 0.70) / 0.30]] : [[KB.CAPELET, 1]]
    });

    // High upturned ragged Gothic storm-collar wrapping neck & rear cowl (thick double-sided)
    const collarFold = (th, v) => S(0.0046) * Math.sin(v * PI * 0.85) * (0.65 * Math.sin(th * 9.0) + 0.35 * Math.cos(th * 15.0 + v * 3.0));
    mb.thickSurface((u, v) => {
      const gap = lerp(1.36, 1.04, v);
      const th = PI * 0.5 + gap * 0.5 + (TAU - gap) * u;
      const edgeTatter = 0.016 * Math.sin(th * 6.0) * v;
      const y = lerp(S(1.475), S(1.655) + edgeTatter, v);
      const cf = collarFold(th, v);
      const rx = lerp(S(0.125), S(0.160), Math.pow(v, 0.75)) + cf;
      const rz = lerp(S(0.112), S(0.146), Math.pow(v, 0.75)) + cf;
      return [rx * Math.cos(th), y, -S(0.010) - rz * Math.sin(th)];
    }, {
      nu: 22, nv: 5, thick: S(0.0048), closedU: false,
      mat: coatLeather, innerMat: coatCloth,
      ao: (u, v) => clamp(0.50 + 0.34 * v, 0.28, 0.94),
      uvScale: [3.2, 1.6],
      outAt: [0.5, 0.5, [0, 0, 1]],
      weights: (u, v) => [[KB.SPINE_UPPER, 0.65 - 0.35 * v], [KB.NECK, 0.35 + 0.35 * v]]
    });

    // ------------------------------------------------------------------------
    // 4. Split 3-Tail Flowing Storm Cloak (CLOAK_TAIL_L / CLOAK_TAIL_C / CLOAK_TAIL_R)
    //    Thick double-sided sculpted panels with jagged tattered hems & sweeping flutes
    // ------------------------------------------------------------------------
    const evalCloakTail = (tailBone, thStart, thEnd, rBias, nuTail, hemDrop) => {
      const evalTailFold = (u, v, th) => {
        const t = 1 - v;
        const edgeEnv = Math.pow(Math.sin(u * PI), 0.36);
        const waistPleat = S(0.0062) * smooth(0.62, 0.96, v) * Math.sin(th * 14.0 + 0.6);
        const flute1 = S(0.0195) * Math.pow(t, 0.76) * Math.sin(th * 7.5 + 0.6 * t);
        const flute2 = S(0.0095) * Math.pow(t, 0.80) * Math.cos(th * 13.0 - 1.2 * t);
        return edgeEnv * (waistPleat + flute1 + flute2);
      };
      mb.thickSurface((u, v) => {
        const th = lerp(thStart, thEnd, u);
        const t = 1 - v;
        const tatters = (0.068 * Math.sin(th * 6.5) + 0.032 * Math.cos(th * 11.0 + 0.8)) * Math.pow(t, 1.25);
        const y = lerp(S(0.22 - hemDrop) + tatters, S(0.985), v);
        const sf = evalTailFold(u, v, th);
        const edgeFade = Math.sin(u * PI);
        const sweepBack = Math.pow(t, 1.35) * S(0.095) * (-Math.sin(th) > 0 ? 1.0 : 0.35);
        const rx = lerp(S(0.174), S(0.328), Math.pow(t, 0.82)) + rBias * edgeFade + sf;
        const rz = lerp(S(0.136), S(0.278), Math.pow(t, 0.82)) + rBias * edgeFade + sf;
        return [rx * Math.cos(th), y, S(0.020) + sweepBack - rz * Math.sin(th)];
      }, {
        nu: nuTail, nv: 9, thick: S(0.0056), closedU: false,
        mat: coatLeather, innerMat: coatCloth,
        ao: (u, v) => clamp(0.56 + 0.28 * v + evalTailFold(u, v, lerp(thStart, thEnd, u)) * 12.0, 0.28, 0.96),
        uvScale: [2.4, 3.4],
        outAt: [0.5, 0.5, [Math.cos((thStart + thEnd) * 0.5), 0, -Math.sin((thStart + thEnd) * 0.5)]],
        weights: (u, v) => {
          const tailW = smooth(0.96, 0.45, v);
          return tailW <= 0.02 ? [[KB.PELVIS, 1]] : (tailW >= 0.98 ? [[tailBone, 1]] : [[tailBone, tailW], [KB.PELVIS, 1 - tailW]]);
        }
      });
    };
    // Left flank/front lapel tail, sweeping center rear tail, and right flank/front lapel tail
    // (Tighter front overlap at PI*0.5 +/- 0.18 + dark overlapping inner under-frock apron behind front split!)
    evalCloakTail(KB.CLOAK_TAIL_L, PI * 0.5 + 0.18, PI * 1.24, 0.0, 14, 0.0);
    evalCloakTail(KB.CLOAK_TAIL_C, PI * 1.18, PI * 1.82, S(0.008), 14, 0.04);
    evalCloakTail(KB.CLOAK_TAIL_R, PI * 1.76, PI * 2.5 - 0.18, 0.0, 14, 0.0);

    // Dark overlapping inner frock / undertunic front apron tucked cleanly behind front coat split
    mb.thickSurface((u, v) => {
      const th = lerp(PI * 0.5 - 0.36, PI * 0.5 + 0.36, u);
      const t = 1 - v;
      const y = lerp(S(0.36) - 0.024 * Math.cos(th * 6.0) * t, S(0.985), v);
      const rx = lerp(S(0.158), S(0.240), Math.pow(t, 0.80));
      const rz = lerp(S(0.118), S(0.195), Math.pow(t, 0.80));
      return [rx * Math.cos(th), y, S(0.015) - rz * Math.sin(th)];
    }, {
      nu: 10, nv: 7, thick: S(0.0044), closedU: false,
      mat: coatCloth, innerMat: coatCloth,
      ao: (u, v) => clamp(0.36 + 0.24 * v, 0.24, 0.72),
      uvScale: [1.6, 2.8],
      outAt: [0.5, 0.5, [0, 0, -1]],
      weights: (u, v) => {
        const tailW = smooth(0.96, 0.45, v) * 0.45;
        return tailW <= 0.02 ? [[KB.PELVIS, 1]] : [[KB.CLOAK_TAIL_C, tailW], [KB.PELVIS, 1 - tailW]];
      }
    });

    // ------------------------------------------------------------------------
    // 5. Head, Hooded Cowl, CC0 Plague-Beak Mask, Brass Goggles & Wide-Brimmed Hat
    // ------------------------------------------------------------------------
    const HC = [0, S(1.622), -S(0.024)];
    // Hooded leather cowl wrapping neck (NECK) and cranium (HEAD) cleanly with zero gaps
    mb.surface((u, v) => {
      const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
      const y = lerp(S(1.44), S(1.725), v);
      const t = Math.sin(v * PI);
      const rx = lerp(S(0.072), S(0.094), t) + S(0.006) * Math.sin(v * PI * 3.0);
      const rz = lerp(S(0.074), S(0.106), t);
      const browPinch = sn > 0.25 && v > 0.55 ? -S(0.008) * (1 - v) : 0;
      return [HC[0] + rx * c, y, HC[2] + S(0.004) - (rz + browPinch) * sn];
    }, {
      nu: 16, nv: 10, mat: cowlLeather, uvScale: [2.2, 2.2],
      ao: (u, v) => clamp(0.48 + 0.34 * v, 0.28, 0.88),
      outAt: [0.25, 0.5, [0, 0, -1]],
      weights: (u, v, p) => {
        const hW = smooth(S(1.47), S(1.58), p[1]);
        return hW <= 0.02 ? [[KB.NECK, 1]] : (hW >= 0.98 ? [[KB.HEAD, 1]] : [[KB.NECK, 1 - hW], [KB.HEAD, hW]]);
      }
    });

    // CC0 MakeHuman crudemask + sculpted hooked plague beak (L24 oiled dark charcoal-umber leather)
    const maskScale = K_SCALE * 1.06;
    const maskOff = [HC[0], HC[1] - S(0.008), HC[2] + S(0.004)];
    if (!appendAssetPart('mask_beak', {
      scale: [maskScale, maskScale, maskScale],
      offset: maskOff,
      mat: maskLeather,
      aoScale: 1.0,
      weights: () => [[KB.HEAD, 1]]
    })) {
      superEll([HC[0], HC[1], HC[2] - S(0.09)], S(0.075), S(0.095), S(0.085), 0.8, 0.9, { nu: 12, nv: 8, mat: maskLeather, weights: () => [[KB.HEAD, 1]] });
    }
    // Tarnished brass suture rivets along dorsal beak crest
    for (let ri = 0; ri < 5; ri++) {
      const rt = ri / 4;
      superEll([HC[0], HC[1] + S(0.004 - 0.036 * rt * rt), HC[2] - S(0.078 + rt * 0.115)], S(0.0038), S(0.0038), S(0.0036), 0.7, 0.7, {
        nu: 5, nv: 2, mat: brassMat, ao: 0.92, weights: () => [[KB.HEAD, 1]]
      });
    }

    // CC0 MakeHuman round brass circular goggles (L25) + dark convex glass lenses + crimson-amber ember pinpoint
    const gogScale = K_SCALE * 1.06;
    const gogOff = [HC[0], HC[1] + S(0.010), HC[2] + S(0.034)];
    appendAssetPart('goggles', {
      scale: [gogScale, gogScale, gogScale],
      offset: gogOff,
      mat: brassMat,
      aoScale: 0.95,
      weights: () => [[KB.HEAD, 1]]
    });
    // Left & right convex dark specular glass lenses + faint menacing crimson-amber ember pinpoint inside each lens
    const lensCoords = [
      [-0.0423, -0.0056, -0.1115, -0.16],
      [0.0378, 0.0039, -0.1113, 0.16]
    ];
    for (const lc of lensCoords) {
      const lx0 = gogOff[0] + lc[0] * gogScale;
      const ly0 = gogOff[1] + lc[1] * gogScale;
      const lz0 = gogOff[2] + lc[2] * gogScale;
      superEll([lx0, ly0, lz0 + S(0.002)], S(0.0158), S(0.0158), S(0.0055), 0.85, 0.95, {
        nu: 12, nv: 4, mat: goggleGlass, ao: 0.55, rot: rotY(lc[3]), weights: () => [[KB.HEAD, 1]]
      });
      superEll([lx0, ly0, lz0 - S(0.0025)], S(0.0048), S(0.0048), S(0.0028), 0.9, 1.0, {
        nu: 8, nv: 3, mat: eyeEmber, em: 2.4, flag: 2, ao: 1.0, rot: rotY(lc[3]), weights: () => [[KB.HEAD, 1]]
      });
    }

    // CC0 MakeHuman fedora01 wide-brimmed weathered plague hat (L24) + oxblood hatband + CC0 brass buckle
    const hatRot = rotX(0.075);
    const hatScale = [1.14 * K_SCALE, 0.80 * K_SCALE, 1.12 * K_SCALE];
    const hatOff = [HC[0], HC[1] + S(0.052), HC[2] - S(0.004)];
    if (!appendAssetPart('hat', {
      preOffset: [0.0016, 0, -0.0276],
      scale: hatScale,
      rot: hatRot,
      offset: hatOff,
      mat: hatLeather,
      aoScale: 0.95,
      weights: () => [[KB.HEAD, 1]]
    })) {
      superEll([HC[0], HC[1] + S(0.080), HC[2]], S(0.21), S(0.058), S(0.22), 0.7, 0.9, { nu: 14, nv: 5, mat: hatLeather, weights: () => [[KB.HEAD, 1]] });
    }
    // Braided oxblood leather hatband + tarnished brass buckle on left side of crown
    mb.surface((u, v) => {
      const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
      const r = S(0.104);
      const pt = m3V(hatRot, [r * c, S(0.028 + v * 0.018), -r * 1.10 * sn]);
      return vadd(hatOff, pt);
    }, { nu: 18, nv: 2, mat: crimsonLeather, ao: 0.78, uvScale: [3.0, 0.4], weights: () => [[KB.HEAD, 1]] });
    appendAssetPart('harness_buckle', {
      scale: [0.56 * K_SCALE, 0.56 * K_SCALE, 0.56 * K_SCALE],
      rot: m3Mul(hatRot, rotY(PI * 0.5)),
      offset: vadd(hatOff, m3V(hatRot, [-S(0.108), S(0.037), 0])),
      mat: brassMat,
      weights: () => [[KB.HEAD, 1]]
    });

    // ------------------------------------------------------------------------
    // 6. Articulated Sleeves (ARM_L/R -> FOREARM_L/R -> HAND_L/R) & CC0 Gloves
    // ------------------------------------------------------------------------
    const gloveDirRaw = [0.4203, -0.7548, -0.5036];
    const forearmDirR = vnorm([0.0, -S(0.26), -S(0.12)]);
    const gloveAlignR = rotAlign(gloveDirRaw, forearmDirR);
    for (const side of [-1, 1]) {
      const armB = side < 0 ? KB.ARM_L : KB.ARM_R;
      const foreB = side < 0 ? KB.FOREARM_L : KB.FOREARM_R;
      const handB = side < 0 ? KB.HAND_L : KB.HAND_R;
      const sx = side * S(0.220), sy = S(1.425), sz = 0.0;
      const ex = side * S(0.240), ey = S(1.160), ez = S(0.015);
      const wx = side * (side < 0 ? S(0.235) : S(0.240)), wy = S(0.955), wz = -S(0.082);
      const evalArmCenter = (v) => {
        const iv = 1 - v;
        return [
          iv * iv * sx + 2 * iv * v * ex + v * v * wx,
          iv * iv * sy + 2 * iv * v * ey + v * v * wy,
          iv * iv * sz + 2 * iv * v * ez + v * v * wz
        ];
      };
      const evalArmFrame = (v) => {
        const c = evalArmCenter(v);
        const d = vnorm([
          2 * (1 - v) * (ex - sx) + 2 * v * (wx - ex),
          2 * (1 - v) * (ey - sy) + 2 * v * (wy - ey),
          2 * (1 - v) * (ez - sz) + 2 * v * (wz - ez)
        ]);
        const fX = vnorm(vcross([0, 0, 1], d));
        const fZ = vnorm(vcross(d, fX));
        return { c, fX, fZ };
      };
      const evalSleeveFold = (th, v) => {
        const innerBend = Math.max(0, -Math.sin(th - side * 0.22));
        const elbowCrease = S(0.0064) * innerBend * Math.exp(-Math.pow((v - 0.50) / 0.12, 2)) * Math.cos((v - 0.50) * 64.0);
        const spiralTorsion = S(0.0034) * Math.sin(th * 4.0 + v * 10.0 * side) * smooth(0.10, 0.28, v) * (1 - smooth(0.84, 0.96, v));
        const cuffGather = S(0.0042) * Math.exp(-Math.pow((v - 0.84) / 0.065, 2)) * Math.sin(th * 7.0 + side * 0.5);
        return elbowCrease + spiralTorsion + cuffGather;
      };
      const midArmFr = evalArmFrame(0.5);
      mb.surface((u, v) => {
        const fr = evalArmFrame(v);
        const th = u * TAU, cs = Math.cos(th), sn = Math.sin(th);
        const rBase = lerp(S(0.074), S(0.054), Math.pow(v, 0.85)) * (v < 0.08 ? 0.68 + 0.32 * (v / 0.08) : 1.0);
        const sf = evalSleeveFold(th, v);
        const rx = rBase + sf, rz = rBase * 1.07 + sf;
        return [
          fr.c[0] + (fr.fX[0] * cs * rx + fr.fZ[0] * sn * rz),
          fr.c[1] + (fr.fX[1] * cs * rx + fr.fZ[1] * sn * rz),
          fr.c[2] + (fr.fX[2] * cs * rx + fr.fZ[2] * sn * rz)
        ];
      }, {
        nu: 14, nv: 11, mat: coatLeather, uvScale: [2.2, 3.4],
        ao: (u, v) => clamp(0.74 - 0.08 * v + evalSleeveFold(u * TAU, v) * 18.0, 0.34, 0.94),
        outAt: [0, 0.5, midArmFr.fX],
        weights: (u, v) => {
          if (v < 0.16) {
            const t = v / 0.16;
            return [[KB.SPINE_UPPER, 1 - t * 0.85], [armB, t * 0.85]];
          }
          if (v < 0.42) return [[armB, 1]];
          if (v < 0.62) {
            const t = (v - 0.42) / 0.20;
            return [[armB, 1 - t], [foreB, t]];
          }
          if (v < 0.88) return [[foreB, 1]];
          const t = (v - 0.88) / 0.12;
          return [[foreB, 1 - t * 0.65], [handB, t * 0.65]];
        }
      });
      // Buckled forearm leather cuff strap + brass gauntlet clasp
      const cA = evalArmCenter(0.82), cB = evalArmCenter(0.92);
      tube(cA, cB, S(0.060), S(0.058), 10, 2, strapLeather, 0.84, 0, () => [[foreB, 0.8], [handB, 0.2]]);
      const cMid = evalArmCenter(0.87);
      superEll([cMid[0] + side * S(0.058), cMid[1], cMid[2] - S(0.008)], S(0.006), S(0.015), S(0.017), 0.5, 0.6, {
        nu: 6, nv: 2, mat: brassMat, ao: 0.90, weights: () => [[foreB, 1]]
      });
      // CC0 MakeHuman crudegloves (mirrored cleanly on left hand!)
      const gloveOff = [side * (side < 0 ? S(0.235) : S(0.240)), S(0.945), -S(0.088)];
      const gloveSc = [side * 0.82 * K_SCALE, 0.86 * K_SCALE, 0.84 * K_SCALE];
      const gloveRot = side < 0 ? m3Mul(rotY(0.15), gloveAlignR) : m3Mul(rotY(-0.15), gloveAlignR);
      if (!appendAssetPart('gloves', {
        scale: gloveSc,
        rot: gloveRot,
        offset: gloveOff,
        mat: gloveLeather,
        aoScale: 0.95,
        weights: (lp) => {
          const p = lp[0] * gloveDirRaw[0] + lp[1] * gloveDirRaw[1] + lp[2] * gloveDirRaw[2];
          const t = smooth(-0.08, 0.04, p);
          return t <= 0.02 ? [[foreB, 1]] : (t >= 0.98 ? [[handB, 1]] : [[foreB, 1 - t], [handB, t]]);
        }
      })) {
        superEll([gloveOff[0], S(0.89), -S(0.105)], S(0.036), S(0.048), S(0.036), 0.85, 0.9, { nu: 8, nv: 4, mat: gloveLeather, weights: () => [[handB, 1]] });
      }
    }

    // ------------------------------------------------------------------------
    // 7. Curved Venetian Ceremonial Saber (CC0 wooden_handle_saber -> HAND_R)
    // ------------------------------------------------------------------------
    const hp = K_PIVOTS[KB.HAND_R];
    const bladeRot = m3Mul(rotY(-0.10), m3Mul(rotX(-0.56), rotZ(0.08)));
    const bladeScale = [1.15 * K_SCALE, 1.15 * K_SCALE, 1.05 * K_SCALE];
    const bladeOff = [hp[0] + S(0.004), hp[1] - S(0.012), hp[2] - S(0.015)];
    if (!appendAssetPart('blade', {
      scale: bladeScale,
      rot: bladeRot,
      offset: bladeOff,
      mat: (lp) => lp[2] > -0.14 ? brassMat : saberSteel,
      aoScale: 0.96,
      weights: () => [[KB.HAND_R, 1]]
    })) {
      tube(bladeOff, vadd(bladeOff, m3V(bladeRot, [0, 0, -0.80])), S(0.012), S(0.004), 8, 2, saberSteel, 0.85, 0, () => [[KB.HAND_R, 1]]);
    }
    // Tarnished brass ceremonial crossguard & pommel finial
    const guardPos = vadd(bladeOff, m3V(bladeRot, [0, 0, -0.095]));
    superEll(guardPos, S(0.016), S(0.068), S(0.016), 0.55, 0.70, {
      nu: 8, nv: 3, mat: brassMat, ao: 0.92, rot: bladeRot, weights: () => [[KB.HAND_R, 1]]
    });
    const pommelPos = vadd(bladeOff, m3V(bladeRot, [0, 0, 0.115]));
    superEll(pommelPos, S(0.018), S(0.022), S(0.022), 0.75, 0.85, {
      nu: 8, nv: 3, mat: brassMat, ao: 0.90, rot: bladeRot, weights: () => [[KB.HAND_R, 1]]
    });
    BLADE_TIP_LOCAL = vadd(bladeOff, m3V(bladeRot, [0, 0, -0.809 * bladeScale[2]]));

    // ------------------------------------------------------------------------
    // 8. Ornate Iron Crimson Storm Lantern (CC0 Lantern_01 -> LANTERN_SWING)
    // ------------------------------------------------------------------------
    const lp = K_PIVOTS[KB.LANTERN_SWING];
    const lanternScale = 1.14 * K_SCALE;
    // lantern_cage maxY is -0.1169; shift +0.117 so bail ring sits cleanly at LANTERN_SWING pivot!
    if (!appendAssetPart('lantern_cage', {
      preOffset: [0, 0.117, 0],
      scale: [lanternScale, lanternScale, lanternScale],
      offset: lp,
      mat: ironCageMat,
      aoScale: 0.94,
      weights: () => [[KB.LANTERN_SWING, 1]]
    })) {
      tube([lp[0], lp[1] - S(0.08), lp[2]], [lp[0], lp[1] - S(0.28), lp[2]], S(0.055), S(0.055), 8, 2, ironCageMat, 0.85, 0, () => [[KB.LANTERN_SWING, 1]]);
    }
    // Pulsing crimson-amber flame core & faceted inner glass housing (emissive > 1.8)
    const lCoreY = lp[1] - 0.168 * lanternScale;
    tube([lp[0], lCoreY - S(0.056), lp[2]], [lp[0], lCoreY + S(0.056), lp[2]], S(0.034), S(0.030), 10, 2, lanternCore, 1.0, 4.4, () => [[KB.LANTERN_SWING, 1]], 1);
    superEll([lp[0], lCoreY, lp[2]], S(0.022), S(0.036), S(0.022), 0.85, 0.90, {
      nu: 8, nv: 4, mat: lanternCore, em: 6.2, flag: 1, ao: 1.0, weights: () => [[KB.LANTERN_SWING, 1]]
    });

    return {
      nV: mb.n,
      P: new Float32Array(mb.P), N: new Float32Array(mb.N), T: new Float32Array(mb.T), TW: new Int8Array(mb.TW),
      A: new Float32Array(mb.A), BI: new Uint8Array(mb.BI), BW: new Float32Array(mb.BW),
      F: new Uint8Array(mb.F), I: new Uint32Array(mb.I)
    };
  }

  // ==========================================================================
  // 2. MAIN KILLER AI FACTORY
  // ==========================================================================
  NS.createKillerAI = function createKillerAI(opts) {
    const o = opts || {};
    const collisionWorld = o.collisionWorld || null;
    const bldgIndex = o.bldgIndex || null;
    const doorRuntime = o.doorRuntime || null;
    const navGraph = o.navGraph || NS.NAV_GRAPH || { nodes: [], edges: [] };
    const patrolRoutes = o.patrolRoutes || NS.KILLER_PATROL_ROUTES || {};
    const audio = o.audio || null;
    const getWalkableHeight = typeof o.getWalkableHeight === 'function'
      ? o.getWalkableHeight
      : (typeof NS.getWalkableHeight === 'function' ? NS.getWalkableHeight : () => 0.0);

    if (!KILLER_MESH) KILLER_MESH = buildKillerMesh();
    const M = KILLER_MESH;
    const nV = M.nV, nI = M.I.length;
    const SPARK_COUNT = 28;
    const maxFloats = (nI + SPARK_COUNT * 9) * STRIDE;

    const skP = new Float32Array(nV * 3);
    const skN = new Float32Array(nV * 3);
    const skT = new Float32Array(nV * 3);
    const BONE_MATS = new Float32Array(K_NB * 12);

    // ========================================================================
    // Round 7 Height-Aware Solid Collider & Alleyway Ambush NAV_GRAPH Builder
    // ========================================================================
    const waterFloorBase = (typeof NS.WATER_Y === 'number' ? NS.WATER_Y : -1.25) + 0.28;
    const rawWalls = (collisionWorld && Array.isArray(collisionWorld.walls))
      ? collisionWorld.walls
      : (o.staticWorld && Array.isArray(o.staticWorld.wallColliders) ? o.staticWorld.wallColliders : []);
    const rawObbs = (collisionWorld && Array.isArray(collisionWorld.obbs))
      ? collisionWorld.obbs
      : (o.staticWorld && Array.isArray(o.staticWorld.obbColliders) ? o.staticWorld.obbColliders : []);
    const rawCircles = (collisionWorld && Array.isArray(collisionWorld.circleColliders))
      ? collisionWorld.circleColliders
      : (o.staticWorld && Array.isArray(o.staticWorld.colliders) ? o.staticWorld.colliders : []);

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

    function findBuildingAtPoint(px, py, pz) {
      if (bldgIndex && typeof bldgIndex.findBuildingAt === 'function') {
        return bldgIndex.findBuildingAt(px, py, pz);
      }
      const bList = Array.isArray(NS.BUILDINGS) ? NS.BUILDINGS : null;
      if (!bList) return null;
      for (let i = 0; i < bList.length; i++) {
        const b = bList[i];
        if (!b || !b.enterable) continue;
        const ox = b.cx || 0, oy = b.floorY || 0, oz = b.cz || 0;
        const ih = b.interiorHeight || 4.0;
        if (py < oy - 0.6 || py > oy + ih + 0.6) continue;
        const yw = b.yaw || 0;
        const rx = Math.cos(yw), rz = Math.sin(yw);
        const fx = Math.sin(yw), fz = -Math.cos(yw);
        const dx = px - ox, dz = pz - oz;
        const wt = b.wallThickness || 0.45;
        const innerHW = Math.max(0.5, (b.width || 8) * 0.5 - wt * 0.92);
        const innerHD = Math.max(0.5, (b.depth || 8) * 0.5 - wt * 0.92);
        const lx = dx * rx + dz * rz;
        const lz = dx * fx + dz * fz;
        if (Math.abs(lx) <= innerHW && Math.abs(lz) <= innerHD) {
          return { id: b.id, ox, oy, oz, b };
        }
      }
      return null;
    }

    // ========================================================================
    // R3: Passive Location Safe-Zones Removed (Protection Strictly In-Dialogue)
    // ========================================================================
    const safeBuildingSet = new Set();
    const outdoorSafeAnchors = [];
    const allSafeDoors = [];

    function isSafeBuildingId(_bid) {
      return false;
    }

    function isPointInNpcSafeZone(_px, _py, _pz, _currentBuilding) {
      return false;
    }

    function minSafeZoneDist(_px, _py, _pz) {
      return 1e9;
    }

    NS.isInsideNpcSafeZone = isPointInNpcSafeZone;

    function pointToSegmentDist2D(px, pz, ax, az, bx, bz) {
      const abx = bx - ax, abz = bz - az;
      const len2 = abx * abx + abz * abz;
      let t = len2 > 1e-8 ? ((px - ax) * abx + (pz - az) * abz) / len2 : 0;
      t = clamp(t, 0, 1);
      return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
    }

    function isNearDoorPortal(x, y, z, margin) {
      const doors = doorRuntime && Array.isArray(doorRuntime.doors) ? doorRuntime.doors : (Array.isArray(o.doors) ? o.doors : null);
      if (!doors) return false;
      const m = margin !== undefined ? margin : 1.45;
      for (let i = 0; i < doors.length; i++) {
        const d = doors[i];
        if (!d) continue;
        if (Math.abs((d.y0 || 0) - y) > 2.6) continue;
        if (Number.isFinite(d.ax) && Number.isFinite(d.bx)) {
          if (pointToSegmentDist2D(x, z, d.ax, d.az, d.bx, d.bz) <= m) return true;
        } else if (Math.hypot(x - d.cx, z - d.cz) <= m + (d.width || 1.6) * 0.45) {
          return true;
        }
      }
      return false;
    }

    function isPointInSolidCollider(px, py, pz, radius, height, allowDoorGap, ignoreSmallCircles) {
      const py0 = py + 0.20;
      const py1 = py + (height || 2.05);
      if (allowDoorGap && isNearDoorPortal(px, py, pz, 1.25)) return false;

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
        const dx = px - ob.cx, dz = pz - ob.cz;
        const bound = ob.rad + radius;
        if (dx * dx + dz * dz > bound * bound) continue;
        const lx = dx * ob.rx + dz * ob.rz;
        const lz = dx * ob.fx + dz * ob.fz;
        const ex = lx - clamp(lx, -ob.hx, ob.hx);
        const ez = lz - clamp(lz, -ob.hz, ob.hz);
        if (ex * ex + ez * ez < radius * radius) return true;
      }

      for (let i = 0; i < rawCircles.length; i++) {
        const c = rawCircles[i];
        if (!c || c.disabled) continue;
        if (ignoreSmallCircles && (c.r || 0.35) <= 1.0) continue;
        if (c.y1 !== undefined && c.y1 <= py0) continue;
        if (c.y0 !== undefined && c.y0 >= py1) continue;
        const mr = (c.r || 0.35) + radius;
        const dx = px - c.x, dz = pz - c.z;
        if (dx * dx + dz * dz < mr * mr) return true;
      }
      return false;
    }

    function isNavPointValid(px, refY, pz, radius) {
      const bound = (typeof NS.WORLD_BOUNDS === 'number' ? NS.WORLD_BOUNDS : 640.0) - 4.0;
      if (!Number.isFinite(px) || !Number.isFinite(pz) || Math.abs(px) > bound || Math.abs(pz) > bound) return null;
      const gy = getWalkableHeight(px, pz, Number.isFinite(refY) ? refY + 1.2 : 1.5);
      if (!Number.isFinite(gy) || gy <= waterFloorBase) return null;
      if (isPointInSolidCollider(px, gy, pz, radius, 2.02, false)) return null;
      return gy;
    }

    function snapPointClear(px, refY, pz, radius) {
      const r0 = radius !== undefined ? radius : 0.44;
      const gy0 = isNavPointValid(px, refY, pz, r0);
      if (gy0 !== null) return { x: px, y: gy0, z: pz, snapped: false };

      if (collisionWorld && typeof collisionWorld.resolveCircle === 'function') {
        const baseGy = getWalkableHeight(px, pz, Number.isFinite(refY) ? refY + 1.2 : 1.5);
        const tryY = Number.isFinite(baseGy) ? baseGy : (Number.isFinite(refY) ? refY : 0);
        const res = collisionWorld.resolveCircle(px, tryY, pz, r0 + 0.04, 2.10);
        const gyR = isNavPointValid(res.x, tryY, res.z, r0);
        if (gyR !== null) return { x: res.x, y: gyR, z: res.z, snapped: true };
      }

      const dirs = 16;
      for (let dist = 0.85; dist <= 18.0; dist += 0.95) {
        for (let di = 0; di < dirs; di++) {
          const ang = (di / dirs) * TAU + dist * 0.23;
          const tx = px + Math.cos(ang) * dist;
          const tz = pz + Math.sin(ang) * dist;
          const gy = isNavPointValid(tx, refY, tz, r0);
          if (gy !== null) return { x: tx, y: gy, z: tz, snapped: true };
        }
      }
      return null;
    }

    function crossesCanalWater(ax, ay, az, bx, by, bz) {
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.15) return false;
      const steps = Math.max(4, Math.ceil(len / 0.75));
      let prevY = ay;
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const sx = ax + (bx - ax) * t;
        const sz = az + (bz - az) * t;
        const estY = ay + (by - ay) * t;
        const gy = getWalkableHeight(sx, sz, estY + 1.35);
        if (!Number.isFinite(gy) || gy <= waterFloorBase) return true;
        if (Math.abs(gy - prevY) > 2.35 && Math.abs(gy - estY) > 2.35) return true;
        prevY = gy;
      }
      return false;
    }

    function isNavEdgeBlocked(ax, ay, az, bx, by, bz, edgeRad, ignoreSmallCircles) {
      const r = edgeRad !== undefined ? edgeRad : 0.28;
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.05) return false;
      const steps = Math.max(3, Math.ceil(len / 0.65));
      let prevY = ay;
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const sx = ax + (bx - ax) * t;
        const sz = az + (bz - az) * t;
        const estY = ay + (by - ay) * t;
        const gy = getWalkableHeight(sx, sz, estY + 1.35);
        if (!Number.isFinite(gy) || gy <= waterFloorBase) return true;
        if (Math.abs(gy - prevY) > 2.35 && Math.abs(gy - estY) > 2.35) return true;
        if (isPointInSolidCollider(sx, gy, sz, r, 1.98, true, ignoreSmallCircles)) return true;
        prevY = gy;
      }
      return false;
    }

    // Build collider-sanitized NAV_GRAPH + inject dark alley & sottoportego ambush nodes
    const srcNodes = Array.isArray(navGraph.nodes) ? navGraph.nodes : [];
    const srcEdges = Array.isArray(navGraph.edges) ? navGraph.edges : [];
    const nodes = [];
    const oldToNewIdx = new Int32Array(srcNodes.length);
    oldToNewIdx.fill(-1);
    const oldIdToSrcIdx = Object.create(null);

      for (let i = 0; i < srcNodes.length; i++) {
      const sn = srcNodes[i];
      if (!sn || !Number.isFinite(sn.x) || !Number.isFinite(sn.z)) continue;
      if (sn.id !== undefined) oldIdToSrcIdx[sn.id] = i;
      const clean = snapPointClear(sn.x, sn.y, sn.z, 0.44);
      if (!clean) continue;
      const newIdx = nodes.length;
      oldToNewIdx[i] = newIdx;
      nodes.push({
        id: sn.id !== undefined ? sn.id : ('nav_' + newIdx),
        x: Number(clean.x.toFixed(2)),
        y: Number(clean.y.toFixed(2)),
        z: Number(clean.z.toFixed(2)),
        isAlley: !!sn.isAlley,
        alleyYaw: sn.alleyYaw || 0,
        inSafeZone: false,
        tag: sn.tag || (sn.isAlley ? 'alley' : 'street')
      });
    }

    // Ingest NOCTURNE.ALLEY_SPOTS & NOCTURNE.SOTTOPORTEGHI dark-alley & vaulted tunnel ambush waypoints
    const alleySpots = [].concat(
      Array.isArray(NS.ALLEY_SPOTS) ? NS.ALLEY_SPOTS : [],
      Array.isArray(NS.SOTTOPORTEGHI) ? NS.SOTTOPORTEGHI : []
    );
    for (let i = 0; i < alleySpots.length; i++) {
      const sp = alleySpots[i];
      if (!sp || !Number.isFinite(sp.x) || !Number.isFinite(sp.z)) continue;
      const clean = snapPointClear(sp.x, sp.y, sp.z, 0.42);
      if (!clean) continue;
      let dupIdx = -1;
      for (let ni = 0; ni < nodes.length; ni++) {
        if (Math.hypot(nodes[ni].x - clean.x, nodes[ni].z - clean.z) < 3.4) {
          dupIdx = ni;
          break;
        }
      }
      if (dupIdx >= 0) {
        nodes[dupIdx].isAlley = true;
        nodes[dupIdx].alleyYaw = sp.yaw || 0;
        nodes[dupIdx].tag = 'alley_ambush';
      } else {
        const idx = nodes.length;
        nodes.push({
          id: sp.id ? ('nav_' + sp.id) : ('nav_alley_' + idx),
          x: Number(clean.x.toFixed(2)),
          y: Number(clean.y.toFixed(2)),
          z: Number(clean.z.toFixed(2)),
          isAlley: true,
          alleyYaw: sp.yaw || 0,
          alleyName: sp.name || '暗巷伏击点',
          inSafeZone: false,
          tag: 'alley_ambush'
        });
      }
    }

    const edgeKeySet = new Set();
    const cleanEdges = [];
    function tryAddValidEdge(a, b) {
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a >= nodes.length || b >= nodes.length || a === b) return false;
      const lo = a < b ? a : b, hi = a < b ? b : a;
      const key = lo + ':' + hi;
      if (edgeKeySet.has(key)) return true;
      const na = nodes[a], nb = nodes[b];
      if (isNavEdgeBlocked(na.x, na.y, na.z, nb.x, nb.y, nb.z, 0.28)) return false;
      edgeKeySet.add(key);
      cleanEdges.push([a, b]);
      return true;
    }

    for (let i = 0; i < srcEdges.length; i++) {
      const e = srcEdges[i];
      if (!e) continue;
      let rawA = Array.isArray(e) ? e[0] : (e.a !== undefined ? e.a : e.from);
      let rawB = Array.isArray(e) ? e[1] : (e.b !== undefined ? e.b : e.to);
      if (typeof rawA === 'string') rawA = oldIdToSrcIdx[rawA];
      if (typeof rawB === 'string') rawB = oldIdToSrcIdx[rawB];
      if (!Number.isInteger(rawA) || !Number.isInteger(rawB) || rawA < 0 || rawB < 0 || rawA >= oldToNewIdx.length || rawB >= oldToNewIdx.length) continue;
      const a = oldToNewIdx[rawA], b = oldToNewIdx[rawB];
      if (a < 0 || b < 0 || a === b) continue;
      if (tryAddValidEdge(a, b)) continue;

      // Attempt 1-hop corner detour around new Round 7 building block
      const na = nodes[a], nb = nodes[b];
      const mx = (na.x + nb.x) * 0.5, mz = (na.z + nb.z) * 0.5, my = (na.y + nb.y) * 0.5;
      const dx = nb.x - na.x, dz = nb.z - na.z;
      const dl = Math.hypot(dx, dz) || 1;
      const px = -dz / dl, pz = dx / dl;
      const candidates = [
        [na.x, nb.z], [nb.x, na.z],
        [mx + px * 5.5, mz + pz * 5.5], [mx - px * 5.5, mz - pz * 5.5],
        [mx + px * 10.5, mz + pz * 10.5], [mx - px * 10.5, mz - pz * 10.5],
        [mx + px * 16.0, mz + pz * 16.0], [mx - px * 16.0, mz - pz * 16.0]
      ];
      for (let ci = 0; ci < candidates.length; ci++) {
        const cand = snapPointClear(candidates[ci][0], my, candidates[ci][1], 0.44);
        if (!cand) continue;
        if (!isNavEdgeBlocked(na.x, na.y, na.z, cand.x, cand.y, cand.z, 0.28) &&
            !isNavEdgeBlocked(cand.x, cand.y, cand.z, nb.x, nb.y, nb.z, 0.28)) {
          let midIdx = -1;
          for (let ni = 0; ni < nodes.length; ni++) {
            if (Math.hypot(nodes[ni].x - cand.x, nodes[ni].z - cand.z) < 2.8) { midIdx = ni; break; }
          }
          if (midIdx < 0) {
            midIdx = nodes.length;
            nodes.push({
              id: 'nav_corner_' + midIdx,
              x: Number(cand.x.toFixed(2)),
              y: Number(cand.y.toFixed(2)),
              z: Number(cand.z.toFixed(2)),
              isAlley: false,
              alleyYaw: 0,
              tag: 'corner_detour'
            });
          }
          tryAddValidEdge(a, midIdx);
          tryAddValidEdge(midIdx, b);
          break;
        }
      }
    }

    // Connect alley ambush nodes & low-degree nodes to nearest clear LOS neighbors within 82m
    const degCount = new Int32Array(nodes.length);
    for (let i = 0; i < cleanEdges.length; i++) {
      degCount[cleanEdges[i][0]]++;
      degCount[cleanEdges[i][1]]++;
    }
    for (let i = 0; i < nodes.length; i++) {
      const targetDeg = nodes[i].isAlley ? 3 : 2;
      if (degCount[i] >= targetDeg) continue;
      const ranked = [];
      for (let j = 0; j < nodes.length; j++) {
        if (i === j) continue;
        const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].z - nodes[j].z);
        if (d <= 85.0 && Math.abs(nodes[i].y - nodes[j].y) <= 12.0) {
          ranked.push({ j, d });
        }
      }
      ranked.sort((u, v) => u.d - v.d);
      for (let r = 0; r < ranked.length && degCount[i] < targetDeg; r++) {
        const j = ranked[r].j;
        const beforeLen = cleanEdges.length;
        if (tryAddValidEdge(i, j) && cleanEdges.length > beforeLen) {
          degCount[i]++;
          degCount[j]++;
        }
      }
    }

    // Round 8: Inject all 42 doorRuntime.doors as 3-node portal chains (inPt <-> doorCenter <-> outPt)
    // so Killer routes cleanly out of / into every enterable building (including 38m-deep Cathedral!)
    const doorPortals = [];
    const doorByBuildingId = Object.create(null);
    let liveDoors = (doorRuntime && Array.isArray(doorRuntime.doors))
      ? doorRuntime.doors
      : (Array.isArray(o.doors) ? o.doors : []);
    if (liveDoors.length === 0 && Array.isArray(NS.BUILDINGS) && typeof NS.buildingLocalToWorld === 'function') {
      const synthDoors = [];
      for (let bi = 0; bi < NS.BUILDINGS.length; bi++) {
        const b = NS.BUILDINGS[bi];
        if (!b || !b.enterable || !Array.isArray(b.doors) || b.doors.length === 0) continue;
        const bd = b.doors[0];
        const wt = b.wallThickness || 0.45;
        const lx = bd.lx || 0;
        const dw = bd.width || 1.6;
        const cPt = NS.buildingLocalToWorld(b, lx, 0, b.depth * 0.5 - wt);
        const aPt = NS.buildingLocalToWorld(b, lx - dw * 0.5, 0, b.depth * 0.5 - wt);
        const bPt = NS.buildingLocalToWorld(b, lx + dw * 0.5, 0, b.depth * 0.5 - wt);
        const inPt = NS.buildingLocalToWorld(b, lx, 0, b.depth * 0.5 - wt - 1.35);
        const outPt = NS.buildingLocalToWorld(b, lx, 0, b.depth * 0.5 + 1.85);
        const odx = outPt[0] - cPt[0], odz = outPt[2] - cPt[2];
        const odl = Math.hypot(odx, odz) || 1;
        synthDoors.push({
          id: bd.id || ('door_' + b.id),
          buildingId: b.id,
          y0: b.floorY || 0,
          width: dw,
          height: bd.height || 2.6,
          ax: aPt[0], az: aPt[2], bx: bPt[0], bz: bPt[2],
          cx: cPt[0], cz: cPt[2],
          nx: -odx / odl, nz: -odz / odl,
          inX: inPt[0], inZ: inPt[2],
          outPtX: outPt[0], outPtZ: outPt[2],
          open: 0.0, target: 0.0
        });
      }
      liveDoors = synthDoors;
    }

    function addDirectPortalEdge(a, b) {
      if (a < 0 || b < 0 || a === b) return;
      const lo = a < b ? a : b, hi = a < b ? b : a;
      const key = lo + ':' + hi;
      if (edgeKeySet.has(key)) return;
      edgeKeySet.add(key);
      cleanEdges.push([a, b]);
    }

    for (let di = 0; di < liveDoors.length; di++) {
      const d = liveDoors[di];
      if (!d || !Number.isFinite(d.cx) || !Number.isFinite(d.cz)) continue;
      const bRec = (bldgIndex && bldgIndex.byId && d.buildingId) ? bldgIndex.byId[d.buildingId] : null;
      const dy0 = Number.isFinite(d.y0) ? d.y0 : (bRec ? bRec.oy : 0.0);
      const dw = Number.isFinite(d.width) ? d.width : 1.6;
      // Resolve outward unit normal (outNx, outNz) vs outdoor point (outPtX, outPtZ)
      let outNx = 0, outNz = 1;
      if (Number.isFinite(d.nx) && Number.isFinite(d.nz) && Math.hypot(d.nx, d.nz) > 0.5) {
        outNx = -d.nx; outNz = -d.nz;
      } else if (d.outPtX !== undefined && Number.isFinite(d.outX) && Math.hypot(d.outX, d.outZ) <= 1.2) {
        outNx = d.outX; outNz = d.outZ;
      }
      const nLen = Math.hypot(outNx, outNz) || 1;
      outNx /= nLen; outNz /= nLen;

      let ax = d.ax, az = d.az, bx = d.bx, bz = d.bz;
      if (!Number.isFinite(ax) || !Number.isFinite(bx)) {
        if (Array.isArray(d.hinges) && d.hinges.length >= 2) {
          ax = d.hinges[0].x; az = d.hinges[0].z;
          bx = d.hinges[1].x; bz = d.hinges[1].z;
        } else {
          const tx = -outNz * (dw * 0.5), tz = outNx * (dw * 0.5);
          ax = d.cx - tx; az = d.cz - tz;
          bx = d.cx + tx; bz = d.cz + tz;
        }
      }

      // R3: Include ALL enterable doors (including objective/quest buildings) in Killer A* portals!

      const rawInX = Number.isFinite(d.inX) ? d.inX : (d.cx - outNx * 1.35);
      const rawInZ = Number.isFinite(d.inZ) ? d.inZ : (d.cz - outNz * 1.35);
      const rawOutX = d.outPtX !== undefined ? d.outPtX : (Number.isFinite(d.outX) && Math.hypot(d.outX - d.cx, d.outZ - d.cz) < 8.0 ? d.outX : (d.cx + outNx * 1.95));
      const rawOutZ = d.outPtZ !== undefined ? d.outPtZ : (Number.isFinite(d.outZ) && Math.hypot(rawOutX - d.cx, d.outZ - d.cz) < 8.0 ? d.outZ : (d.cz + outNz * 1.95));

      const inY = (bRec ? bRec.oy : dy0) + 0.02;
      const cleanOut = snapPointClear(rawOutX, dy0, rawOutZ, 0.40) || {
        x: rawOutX,
        y: Math.max(waterFloorBase + 0.1, getWalkableHeight(rawOutX, rawOutZ, dy0 + 1.2) || dy0),
        z: rawOutZ
      };

      // Ensure indoor portal point doesn't overlap an interior counter/column OBB
      let inX = rawInX, inZ = rawInZ;
      if (isPointInSolidCollider(inX, inY, inZ, 0.34, 1.90, true)) {
        for (let step = 0.55; step <= 2.4; step += 0.45) {
          const tx = d.cx - outNx * (1.2 + step);
          const tz = d.cz - outNz * (1.2 + step);
          if (!isPointInSolidCollider(tx, inY, tz, 0.34, 1.90, true)) {
            inX = tx; inZ = tz; break;
          }
        }
      }

      const inIdx = nodes.length;
      nodes.push({
        id: 'portal_in_' + (d.id || di),
        x: Number(inX.toFixed(2)),
        y: Number(inY.toFixed(2)),
        z: Number(inZ.toFixed(2)),
        indoor: true,
        isDoorPortal: true,
        buildingId: d.buildingId || null,
        tag: 'door_in'
      });
      const centerIdx = nodes.length;
      nodes.push({
        id: 'portal_ctr_' + (d.id || di),
        x: Number(d.cx.toFixed(2)),
        y: Number(dy0.toFixed(2)),
        z: Number(d.cz.toFixed(2)),
        indoor: true,
        isDoorPortal: true,
        buildingId: d.buildingId || null,
        tag: 'door_center'
      });
      const outIdx = nodes.length;
      nodes.push({
        id: 'portal_out_' + (d.id || di),
        x: Number(cleanOut.x.toFixed(2)),
        y: Number(cleanOut.y.toFixed(2)),
        z: Number(cleanOut.z.toFixed(2)),
        indoor: false,
        isDoorPortal: true,
        buildingId: d.buildingId || null,
        tag: 'door_out'
      });

      addDirectPortalEdge(inIdx, centerIdx);
      addDirectPortalEdge(centerIdx, outIdx);

      // Link outPt to nearby exterior NAV_GRAPH nodes (all unobstructed within 24m + up to 5 nearest within 78m)
      const extRanked = [];
      for (let ni = 0; ni < inIdx; ni++) {
        if (nodes[ni].indoor || nodes[ni].isDoorPortal) continue;
        const distN = Math.hypot(nodes[ni].x - cleanOut.x, nodes[ni].z - cleanOut.z);
        if (distN <= 78.0 && Math.abs(nodes[ni].y - cleanOut.y) <= 10.0) {
          extRanked.push({ ni, distN });
        }
      }
      extRanked.sort((u, v) => u.distN - v.distN);
      let linkedOut = 0;
      for (let ri = 0; ri < extRanked.length; ri++) {
        const e = extRanked[ri];
        if (e.distN > 24.0 && linkedOut >= 4) break;
        if (tryAddValidEdge(outIdx, e.ni)) {
          linkedOut++;
          if (linkedOut >= 8) break;
        }
      }
      if (linkedOut === 0 && extRanked.length > 0) {
        // Attempt 1-hop corner detour from door outPt to nearest exterior node so 0 edges ever pierce an OBB!
        for (let ri = 0; ri < Math.min(4, extRanked.length) && linkedOut === 0; ri++) {
          const nb = nodes[extRanked[ri].ni];
          const mx = (cleanOut.x + nb.x) * 0.5, mz = (cleanOut.z + nb.z) * 0.5, my = (cleanOut.y + nb.y) * 0.5;
          const dx = nb.x - cleanOut.x, dz = nb.z - cleanOut.z, dl = Math.hypot(dx, dz) || 1;
          const px = -dz / dl, pz = dx / dl;
          const detours = [
            [cleanOut.x + outNx * 3.5, cleanOut.z + outNz * 3.5],
            [cleanOut.x, nb.z], [nb.x, cleanOut.z],
            [mx + px * 6.5, mz + pz * 6.5], [mx - px * 6.5, mz - pz * 6.5],
            [mx + px * 12.0, mz + pz * 12.0], [mx - px * 12.0, mz - pz * 12.0]
          ];
          for (let ci = 0; ci < detours.length; ci++) {
            const cand = snapPointClear(detours[ci][0], my, detours[ci][1], 0.42);
            if (!cand) continue;
            if (!isNavEdgeBlocked(cleanOut.x, cleanOut.y, cleanOut.z, cand.x, cand.y, cand.z, 0.26) &&
                !isNavEdgeBlocked(cand.x, cand.y, cand.z, nb.x, nb.y, nb.z, 0.26)) {
              const detIdx = nodes.length;
              nodes.push({
                id: 'nav_door_detour_' + detIdx,
                x: Number(cand.x.toFixed(2)),
                y: Number(cand.y.toFixed(2)),
                z: Number(cand.z.toFixed(2)),
                indoor: false,
                isAlley: false,
                tag: 'corner_detour'
              });
              tryAddValidEdge(outIdx, detIdx);
              tryAddValidEdge(detIdx, extRanked[ri].ni);
              linkedOut++;
              break;
            }
          }
        }
      }

      const portalRec = {
        door: d,
        id: d.id,
        buildingId: d.buildingId || null,
        ax, az, bx, bz,
        cx: d.cx, cy: dy0, cz: d.cz,
        width: dw,
        outNx, outNz,
        inX, inY, inZ,
        outPtX: cleanOut.x, outY: cleanOut.y, outPtZ: cleanOut.z,
        inIdx, centerIdx, outIdx
      };
      doorPortals.push(portalRec);
      if (d.buildingId) {
        if (!doorByBuildingId[d.buildingId]) {
          doorByBuildingId[d.buildingId] = portalRec;
          doorByBuildingId[d.buildingId + '_list'] = [portalRec];
        } else {
          doorByBuildingId[d.buildingId + '_list'].push(portalRec);
        }
      }
    }

    // Post-portal exterior cross-link pass: ensure every portal_out_* and nav_door_detour_* links to neighboring
    // exterior street/piazza/sidewalk nodes (including sibling portal_out_* along colonnades) within 32m!
    for (let pi = 0; pi < doorPortals.length; pi++) {
      const oIdx = doorPortals[pi].outIdx;
      const oNd = nodes[oIdx];
      if (!oNd) continue;
      const cands = [];
      for (let nj = 0; nj < nodes.length; nj++) {
        if (nj === oIdx || nodes[nj].indoor) continue;
        const dN = Math.hypot(nodes[nj].x - oNd.x, nodes[nj].z - oNd.z);
        if (dN <= 32.0 && Math.abs(nodes[nj].y - oNd.y) <= 4.5) {
          cands.push({ nj, dN });
        }
      }
      cands.sort((u, v) => u.dN - v.dN);
      let added = 0;
      for (let ci = 0; ci < cands.length && added < 4; ci++) {
        if (tryAddValidEdge(oIdx, cands[ci].nj)) added++;
      }
    }

    // All nav nodes remain traversable (no passive location safe-zone exclusion)
    for (let i = 0; i < nodes.length; i++) {
      nodes[i].inSafeZone = false;
    }

    // Sync collider-verified nodes & edges back onto navGraph
    navGraph.nodes = nodes;
    navGraph.edges = cleanEdges;

    const adj = new Array(nodes.length);
    for (let i = 0; i < nodes.length; i++) adj[i] = [];
    for (let i = 0; i < cleanEdges.length; i++) {
      const a = cleanEdges[i][0], b = cleanEdges[i][1];
      const d = Math.hypot(nodes[a].x - nodes[b].x, (nodes[a].y - nodes[b].y) * 1.2, nodes[a].z - nodes[b].z);
      // Slight A* preference (0.88x cost) for stalking through dark alleys!
      const alleyBias = (nodes[a].isAlley || nodes[b].isAlley) ? 0.88 : 1.0;
      adj[a].push({ to: b, cost: d * alleyBias });
      adj[b].push({ to: a, cost: d * alleyBias });
    }

    // Sanitize KILLER_PATROL_ROUTES waypoints & weave nearby alley ambush points into each chapter loop
    const alleyNodesList = nodes.filter(nd => nd.isAlley && !nd.indoor);
    const routeKeys = Object.keys(patrolRoutes);
    for (let rk = 0; rk < routeKeys.length; rk++) {
      const key = routeKeys[rk];
      const arr = patrolRoutes[key];
      if (!Array.isArray(arr) || arr.length === 0) continue;
      const sanitized = [];
      for (let wi = 0; wi < arr.length; wi++) {
        const wp = arr[wi];
        if (!wp || !Number.isFinite(wp.x) || !Number.isFinite(wp.z)) continue;
        const cl = snapPointClear(wp.x, wp.y, wp.z, 0.44);
        if (cl) {
          sanitized.push({
            x: Number(cl.x.toFixed(2)),
            y: Number(cl.y.toFixed(2)),
            z: Number(cl.z.toFixed(2)),
            pauseSec: wp.pauseSec || 1.15,
            isAlley: !!wp.isAlley
          });
        }
      }
      // Weave up to 3 nearby alley ambush waypoints into this chapter's patrol route
      if (sanitized.length >= 2 && alleyNodesList.length > 0) {
        let inserted = 0;
        for (let ai = 0; ai < alleyNodesList.length && inserted < 3; ai++) {
          const an = alleyNodesList[(ai * 3 + rk * 2) % alleyNodesList.length];
          let nearSlot = -1, nearD = 58.0;
          for (let si = 0; si < sanitized.length; si++) {
            const d = Math.hypot(sanitized[si].x - an.x, sanitized[si].z - an.z);
            if (d > 8.0 && d < nearD) { nearD = d; nearSlot = si; }
          }
          if (nearSlot >= 0) {
            sanitized.splice(nearSlot + 1, 0, {
              x: an.x, y: an.y, z: an.z,
              pauseSec: 1.55,
              isAlley: true,
              alleyYaw: an.alleyYaw || 0
            });
            inserted++;
          }
        }
      }
      if (sanitized.length > 0) patrolRoutes[key] = sanitized;
    }

    function nearestNavNode(x, y, z, exteriorOnly, excludeSafe) {
      let bestClear = -1, bestClearD = 1e18;
      let bestSameBank = -1, bestSameBankD = 1e18;
      let bestAny = -1, bestAnyD = 1e18;
      const hasSweep = !!(collisionWorld && typeof collisionWorld.sweepCameraRay === 'function');
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (exteriorOnly && n.indoor) continue;
        if (excludeSafe !== false && n.inSafeZone) continue;
        const ny = n.y !== undefined ? n.y : y;
        const d = Math.hypot(n.x - x, (ny - y) * 1.4, n.z - z);
        if (d < bestAnyD) { bestAnyD = d; bestAny = i; }
        if (d <= 64.0 && (d < bestClearD || d < bestSameBankD)) {
          const sameBank = !crossesCanalWater(x, y, z, n.x, ny, n.z);
          if (sameBank) {
            if (d < bestSameBankD) {
              bestSameBankD = d;
              bestSameBank = i;
            }
            if (d < bestClearD && d <= 48.0) {
              const rayOk = hasSweep
                ? collisionWorld.sweepCameraRay(x, y + 0.8, z, n.x, ny + 0.8, n.z, 0.08) >= 0.99
                : !isNavEdgeBlocked(x, y, z, n.x, ny, n.z, 0.24, true);
              if (rayOk) {
                bestClearD = d;
                bestClear = i;
              }
            }
          }
        }
      }
      if (bestClear >= 0) return bestClear;
      if (bestSameBank >= 0) return bestSameBank;
      if (bestAny >= 0) return bestAny;
      if (excludeSafe !== false) {
        return nearestNavNode(x, y, z, exteriorOnly, false);
      }
      return -1;
    }

    // A* pathfinder returning array of [x, y, z, isPortalWp] waypoints
    const astarG = new Float64Array(Math.max(1, nodes.length));
    const astarF = new Float64Array(Math.max(1, nodes.length));
    const astarPrev = new Int32Array(Math.max(1, nodes.length));
    const astarClosed = new Uint8Array(Math.max(1, nodes.length));
    const astarOpen = [];

    function runExteriorAStar(sx, sy, sz, tx, ty, tz) {
      if (nodes.length === 0) return [];
      const startIdx = nearestNavNode(sx, sy, sz, true, true);
      const goalIdx = nearestNavNode(tx, ty, tz, true, true);
      if (startIdx < 0 || goalIdx < 0) return [];
      if (startIdx === goalIdx) {
        const nd = nodes[startIdx];
        return [[nd.x, nd.y !== undefined ? nd.y : sy, nd.z, false]];
      }

      astarG.fill(1e18);
      astarF.fill(1e18);
      astarPrev.fill(-1);
      astarClosed.fill(0);
      astarOpen.length = 0;

      astarG[startIdx] = 0;
      astarF[startIdx] = Math.hypot(nodes[goalIdx].x - nodes[startIdx].x, nodes[goalIdx].z - nodes[startIdx].z);
      astarOpen.push(startIdx);

      let found = false;
      while (astarOpen.length > 0) {
        let bestPos = 0;
        for (let i = 1; i < astarOpen.length; i++) {
          if (astarF[astarOpen[i]] < astarF[astarOpen[bestPos]]) bestPos = i;
        }
        const cur = astarOpen[bestPos];
        astarOpen[bestPos] = astarOpen[astarOpen.length - 1];
        astarOpen.pop();
        if (cur === goalIdx) { found = true; break; }
        if (astarClosed[cur]) continue;
        astarClosed[cur] = 1;

        const nbrs = adj[cur];
        for (let i = 0; i < nbrs.length; i++) {
          const nb = nbrs[i].to;
          if (astarClosed[nb]) continue;
          // Do not route exterior transit through unrelated building interiors
          if (nodes[nb].indoor && nb !== startIdx && nb !== goalIdx) continue;
          const tg = astarG[cur] + nbrs[i].cost;
          if (tg < astarG[nb]) {
            astarPrev[nb] = cur;
            astarG[nb] = tg;
            astarF[nb] = tg + Math.hypot(nodes[goalIdx].x - nodes[nb].x, nodes[goalIdx].z - nodes[nb].z);
            astarOpen.push(nb);
          }
        }
      }

      if (!found) return [];
      const mid = [];
      let cur = goalIdx;
      while (cur !== -1) {
        const nd = nodes[cur];
        mid.push([nd.x, nd.y !== undefined ? nd.y : getWalkableHeight(nd.x, nd.z, sy), nd.z, false]);
        cur = astarPrev[cur];
      }
      mid.reverse();
      return mid;
    }

    function computePath(sx, sy, sz, tx, ty, tz) {
      const kBldg = findBuildingAtPoint(sx, sy + 0.6, sz);
      const tBldg = findBuildingAtPoint(tx, ty + 0.6, tz);
      const kBldgId = kBldg ? kBldg.id : null;
      const tBldgId = tBldg ? tBldg.id : null;

      // 1. Both inside the exact same building -> direct room pursuit
      if (kBldgId && kBldgId === tBldgId) {
        return [[tx, ty, tz, false]];
      }

      // 2. Both outdoors and within 28m with unobstructed direct walkable line (ignoring small r<=1m circular props)
      const directDist = Math.hypot(tx - sx, tz - sz);
      const directRayOk = !(collisionWorld && typeof collisionWorld.sweepCameraRay === 'function')
        || collisionWorld.sweepCameraRay(sx, sy + 1.0, sz, tx, ty + 1.0, tz, 0.12) >= 0.99;
      if (!kBldgId && !tBldgId && directDist < 28.0 && Math.abs(ty - sy) < 0.75 &&
          directRayOk && !isNavEdgeBlocked(sx, sy, sz, tx, ty, tz, 0.26, true)) {
        return [[tx, ty, tz, false]];
      }

      // Helper to pick the nearest door portal for a building
      const pickDoorForBldg = (bId, refX, refZ) => {
        const list = doorByBuildingId[bId + '_list'];
        if (!list || list.length <= 1) return doorByBuildingId[bId] || null;
        let best = list[0], bestD = 1e18;
        for (let i = 0; i < list.length; i++) {
          const d = Math.hypot(list[i].cx - refX, list[i].cz - refZ);
          if (d < bestD) { bestD = d; best = list[i]; }
        }
        return best;
      };

      // 2B. Outdoor Killer pursuing into target building: take direct straight-line shortcut to portal_out if wall-clear (ignoring small r<=1m circular props)!
      if (!kBldgId && tBldgId && doorByBuildingId[tBldgId]) {
        const tdDirect = pickDoorForBldg(tBldgId, sx, sz);
        const distToOut = tdDirect ? Math.hypot(tdDirect.outPtX - sx, tdDirect.outPtZ - sz) : 1e9;
        if (tdDirect && distToOut <= 34.0 && Math.abs(tdDirect.outY - sy) < 0.75) {
          const rayOk = !(collisionWorld && typeof collisionWorld.sweepCameraRay === 'function')
            || collisionWorld.sweepCameraRay(sx, sy + 1.2, sz, tdDirect.outPtX, tdDirect.outY + 1.2, tdDirect.outPtZ, 0.08) >= 0.99;
          if (rayOk && !isNavEdgeBlocked(sx, sy, sz, tdDirect.outPtX, tdDirect.outY, tdDirect.outPtZ, 0.26, true)) {
            const directChain = [
              [tdDirect.outPtX, tdDirect.outY, tdDirect.outPtZ, true],
              [tdDirect.cx, tdDirect.cy, tdDirect.cz, true],
              [tdDirect.inX, tdDirect.inY, tdDirect.inZ, true],
              [tx, ty, tz, false]
            ];
            while (directChain.length >= 2 && directChain[0][3] === true) {
              if (Math.hypot(sx - directChain[0][0], sz - directChain[0][2]) < 0.72) directChain.shift();
              else break;
            }
            return directChain;
          }
        }
      }

      // 3. Cross-threshold routing: explicitly route via building door portal chains!
      const chain = [];
      let extSx = sx, extSy = sy, extSz = sz;
      if (kBldgId && doorByBuildingId[kBldgId]) {
        const kd = pickDoorForBldg(kBldgId, sx, sz);
        const distToDoorCtr = Math.hypot(sx - kd.cx, sz - kd.cz);
        if (distToDoorCtr > 1.15) {
          chain.push([kd.inX, kd.inY, kd.inZ, true]);
        }
        chain.push([kd.cx, kd.cy, kd.cz, true]);
        chain.push([kd.outPtX, kd.outY, kd.outPtZ, true]);
        extSx = kd.outPtX; extSy = kd.outY; extSz = kd.outPtZ;
      }

      let extTx = tx, extTy = ty, extTz = tz;
      const suffix = [];
      if (tBldgId && doorByBuildingId[tBldgId]) {
        const td = pickDoorForBldg(tBldgId, extSx, extSz);
        extTx = td.outPtX; extTy = td.outY; extTz = td.outPtZ;
        suffix.push([td.outPtX, td.outY, td.outPtZ, true]);
        suffix.push([td.cx, td.cy, td.cz, true]);
        suffix.push([td.inX, td.inY, td.inZ, true]);
        suffix.push([tx, ty, tz, false]);
      } else {
        suffix.push([tx, ty, tz, false]);
      }

      const extMid = runExteriorAStar(extSx, extSy, extSz, extTx, extTy, extTz);
      // Trim leading exterior A* nodes only when starting outdoors
      if (chain.length === 0) {
        while (extMid.length >= 2) {
          const dx01 = extMid[1][0] - extMid[0][0], dz01 = extMid[1][2] - extMid[0][2];
          const dxK = sx - extMid[0][0], dzK = sz - extMid[0][2];
          const dWp = Math.hypot(dxK, dzK);
          const segLen = Math.hypot(dx01, dz01);
          const segDot = dxK * dx01 + dzK * dz01;
          const perpDist = segLen > 0.01 ? Math.abs(dxK * dz01 - dzK * dx01) / segLen : dWp;
          if (dWp < 2.6 || (segDot > 0 && dWp < 6.0 && perpDist < 1.6)) {
            extMid.shift();
          } else {
            break;
          }
        }
      }
      for (let i = 0; i < extMid.length; i++) chain.push(extMid[i]);
      for (let i = 0; i < suffix.length; i++) chain.push(suffix[i]);

      // Only drop a leading portal waypoint if Killer is already right on top of it (< 0.72m)
      while (chain.length >= 2 && chain[0][3] === true) {
        if (Math.hypot(sx - chain[0][0], sz - chain[0][2]) < 0.72) chain.shift();
        else break;
      }
      return chain.length > 0 ? chain : [[tx, ty, tz, false]];
    }

    // Internal Killer state (Round 7 + Relentless Hunter & X-Stealth Overhaul)
    const k = {
      state: 'PATROL',
      subState: 'PATROL',
      chapter: 1,
      x: 32, y: 0, z: -48, yaw: 0,
      speed: 0,
      walkCycle: 0,
      animTime: 0,
      patrolIdx: 0,
      patrolPause: 0,
      route: [],
      activePath: [],
      pathCursor: 0,
      pathTarget: [0, 0, 0],
      pathTimer: 0,
      investigateTarget: null,
      investigateTimer: 0,
      searchTimer: 0,
      searchDuration: 5.6,
      searchOrigin: [0, 0, 0],
      tetherInterceptTarget: null,
      tetherTimer: 0,
      prevPlayerPos: [0, 0, 0],
      hasPrevPlayerPos: false,
      playerMoveDir: [0, -1],
      detectMeter: 0,
      losLostTimer: 0,
      lastKnownPlayerPos: null,
      lastCanSeePlayer: false,
      wasHiding: false,
      observedHideSpot: false,
      hideSearchTimer: 0,
      ignoredHideSpotTimer: 0,
      bashDoor: null,
      bashTimer: 0,
      bashDuration: 0.90,
      bashImpactCount: 0,
      doorOpenTimer: 0,
      preBashState: 'CHASE',
      stunTimer: 0,
      lungeTimer: 0,
      lungeCooldown: 0,
      attackRecoilTimer: 0,
      hitGraceTimer: 0,
      playerHits: 0,
      injured: false,
      injuryHealTimer: 0,
      prevCalmTimer: 0,
      bloodFlash: 0,
      tinnitus: 0,
      knockbackVec: [0, 0],
      justSpottedPlayer: false,
      justLostPlayerInStealth: false,
      justOpenedDoor: false,
      justLunged: false,
      justBashedDoor: false,
      justSmashedDoorOpen: false,
      justHitPlayer: false,
      justInflictedInjury: false,
      justHealed: false,
      sightRange: 46.0,
      effectiveSightRange: 46.0,
      hearingRange: 0.0,
      lastDetectReason: 'none',
      inDialogueProtected: false,
      canAttack: true,
      wasInDialogue: false,
      dialogueGraceTimer: 0.0,
      stealthActive: false,
      statusHint: '',
      scrapeTimer: 0,
      stompTimer: 0,
      stallTimer: 0,
      stallDir: 1,
      lastDist: 999,
      heartbeatBpm: 65,
      adrenaline: 0,
      captured: false,
      lanternWorld: [0, 1.5, 0],
      cleaverTipWorld: [0, 0, 0],
      gazeYaw: 0,
      chaseHoldTimer: 0,
      // Secondary rig physics (damped lantern pendulum + dynamic storm-cloak billowing)
      prevYaw: 0,
      yawVel: 0,
      prevSpeed: 0,
      forwardAccel: 0,
      lanternSwingX: 0,
      lanternSwingVelX: 0,
      lanternSwingZ: 0,
      lanternSwingVelZ: 0,
      cloakPitchLag: 0,
      cloakRollLag: 0,
      // Lantern risk/reward (lantern-design): flare blind, panic & stumble pings
      flareBlindTimer: 0,
      flareStunActive: false,
      justFlareStunned: false,
      justHeardPanic: false,
      justHeardStumble: false,
      darkRunNoiseTimer: 0,
      flareStunCount: 0,
      panicPingCount: 0,
      stumblePingCount: 0
    };

    const lightSlot = { x: 0, y: 1.5, z: 0, r: 2.10, g: 0.34, b: 0.13, radius: 18.5 };
    const coneSlot = {
      x: 0, y: 1.5, z: 0, dirX: 0, dirY: -0.15, dirZ: -1,
      height: 16.5, radius: 3.9, topRatio: 0.09, r: 1.82, g: 0.26, b: 0.09
    };
    const updateResultOut = {
      state: 'PATROL',
      mode: 'PATROL',
      subState: 'PATROL',
      dist: 999,
      distToPlayer: 999,
      canSeePlayer: false,
      heartbeatBpm: 65,
      adrenaline: 0,
      captured: false,
      injured: false,
      playerHits: 0,
      injuryHealProgress: 0,
      lunging: false,
      searching: false,
      justSpottedPlayer: false,
      justLostPlayerInStealth: false,
      justOpenedDoor: false,
      justLunged: false,
      justBashedDoor: false,
      justSmashedDoorOpen: false,
      justHitPlayer: false,
      justInflictedInjury: false,
      justHealed: false,
      knockbackVec: k.knockbackVec,
      bloodFlash: 0,
      tinnitus: 0,
      sightRange: 46.0,
      effectiveSightRange: 46.0,
      hearingRange: 0.0,
      lastDetectReason: 'none',
      inDialogueProtected: false,
      canAttack: true,
      killerDotOnMap: false,
      stealthActive: false,
      statusHint: '',
      flareBlind: false,
      flareBlindTimer: 0,
      justFlareStunned: false,
      justHeardPanic: false,
      justHeardStumble: false
    };
    const flareResultOut = { stunned: false, dist: 999, inCone: false, los: false, reason: '' };
    const _visEval = {
      effectiveSightRange: 46.0,
      lampCov: 0.0,
      isDayOrDusk: false,
      inShadowOrAlley: false,
      isDeepShadowCrouch: false,
      proxSenseR: 6.5,
      coneDot: 0.3827,
      sightReason: 'sight_lit'
    };

    function pickTetherNodeNearPlayer(px, py, pz, minD, maxD, fwdX, fwdZ, requireOccluded) {
      if (nodes.length === 0) return null;
      let bestNode = null;
      let bestScore = -1e9;
      for (let i = 0; i < nodes.length; i++) {
        const nd = nodes[i];
        if (nd.indoor) continue;
        const dx = nd.x - px, dz = nd.z - pz;
        const d = Math.hypot(dx, dz);
        if (d < minD || d > maxD) continue;
        if (Math.abs((nd.y || 0) - py) > 10.5) continue;
        const align = (dx / (d || 1)) * fwdX + (dz / (d || 1)) * fwdZ;
        if (requireOccluded && d < 36.0 && align > 0.35) {
          if (!isNavEdgeBlocked(px, py, pz, nd.x, nd.y || py, nd.z, 0.20)) continue;
        }
        // Prefer 24..40m ahead/flanking in dark alleys to cut off intersections!
        let score = 40.0 - Math.abs(d - 31.0);
        score += align * 14.0;
        if (nd.isAlley) score += 11.5;
        if (score > bestScore) {
          bestScore = score;
          bestNode = nd;
        }
      }
      if (!bestNode) {
        // Synthesize a collider-verified walkable street/alley point ~32m from player if no graph node sits in [minD..maxD]
        const baseAng = Math.atan2(fwdZ, fwdX);
        for (let i = 0; i < 12; i++) {
          const ang = baseAng + (i % 2 === 0 ? 1 : -1) * Math.ceil(i * 0.5) * 0.52;
          const tryDist = Math.max(minD + 2.0, 31.0 + (i % 3) * 4.5);
          const tx = px + Math.cos(ang) * tryDist;
          const tz = pz + Math.sin(ang) * tryDist;
          const cl = snapPointClear(tx, py, tz, 0.44);
          if (cl) {
            const dCl = Math.hypot(cl.x - px, cl.z - pz);
            if (dCl >= minD && dCl <= maxD + 8.0) {
              if (!requireOccluded || dCl >= 36.0 || isNavEdgeBlocked(px, py, pz, cl.x, cl.y, cl.z, 0.20)) {
                return { x: cl.x, y: cl.y, z: cl.z, isAlley: true };
              }
            }
          }
        }
        let fbD = 1e9;
        for (let i = 0; i < nodes.length; i++) {
          const nd = nodes[i];
          if (nd.indoor) continue;
          const d = Math.hypot(nd.x - px, nd.z - pz);
          if (d >= minD && Math.abs(d - 34.0) < fbD) {
            fbD = Math.abs(d - 34.0);
            bestNode = nd;
          }
        }
      }
      return bestNode;
    }

    function pickSafeRetreatTarget(px, py, pz) {
      let best = null;
      let bestScore = -1e9;
      for (let i = 0; i < nodes.length; i++) {
        const nd = nodes[i];
        if (nd.indoor) continue;
        const dP = Math.hypot(nd.x - px, nd.z - pz);
        if (dP < 14.0) continue;
        if (Math.abs((nd.y || 0) - py) > 12.0) continue;
        let score = 45.0 - Math.abs(dP - 30.0);
        if (nd.isAlley) score += 6.0;
        if (score > bestScore) {
          bestScore = score;
          best = nd;
        }
      }
      if (best) return best;

      const awayX = px - k.x, awayZ = pz - k.z;
      const baseAng = Math.hypot(k.x - px, k.z - pz) > 0.5
        ? Math.atan2(k.z - pz, k.x - px)
        : Math.atan2(-awayZ, -awayX);
      for (let rTry = 24.0; rTry <= 48.0; rTry += 8.0) {
        for (let di = 0; di < 12; di++) {
          const ang = baseAng + (di % 2 === 0 ? 1 : -1) * Math.ceil(di * 0.5) * 0.52;
          const cl = snapPointClear(px + Math.cos(ang) * rTry, py, pz + Math.sin(ang) * rTry, 0.44);
          if (cl && Math.hypot(cl.x - px, cl.z - pz) >= 14.0) {
            return { x: cl.x, y: cl.y, z: cl.z, isAlley: false };
          }
        }
      }

      const dirX = Math.hypot(k.x - px, k.z - pz) > 0.2 ? (k.x - px) / Math.hypot(k.x - px, k.z - pz) : 1.0;
      const dirZ = Math.hypot(k.x - px, k.z - pz) > 0.2 ? (k.z - pz) / Math.hypot(k.x - px, k.z - pz) : 0.0;
      return { x: px + dirX * 26.0, y: py, z: pz + dirZ * 26.0, isAlley: false };
    }

    function getChapterRoute(chIdx) {
      const key = chIdx || 1;
      const r = patrolRoutes[key] || patrolRoutes[String(key)] || patrolRoutes[key - 1] || patrolRoutes[1];
      if (Array.isArray(r) && r.length > 0) return r;
      if (nodes.length > 0) {
        const fallback = [];
        const step = Math.max(1, Math.floor(nodes.length / 8));
        for (let i = 0; i < nodes.length; i += step) fallback.push(nodes[i]);
        return fallback;
      }
      return [{ x: 32, y: 0, z: -48 }, { x: -32, y: 0, z: -32 }, { x: -30, y: 0, z: 36 }, { x: 32, y: 0, z: 36 }];
    }

    function resetForChapter(chapterIdx, optsReset) {
      const ro = optsReset || {};
      k.chapter = chapterIdx || 1;
      k.route = getChapterRoute(k.chapter);
      let startIdx = 0;
      let spawnNode = null;
      const rawPref = ro.playerPos || (NS.CHAPTER_CHECKPOINTS && NS.CHAPTER_CHECKPOINTS[k.chapter]);
      // In Act 1 (Rainy North City Gate Inspection at z ~ -324), keep Undertaker stationed inside curfew-locked Venice (z ~ -58) so the armed Gate Captain checkpoint stays atmospheric until player enters Venice!
      let pRef = rawPref;
      if (k.chapter === 1 && rawPref) {
        const rpz = Array.isArray(rawPref) ? rawPref[2] : rawPref.z;
        if (Number.isFinite(rpz) && rpz < -280.0) {
          pRef = [0.0, 0.10, -58.0];
        }
      }
      if (pRef) {
        const px = Array.isArray(pRef) ? pRef[0] : pRef.x;
        const py = Array.isArray(pRef) ? (pRef[1] || 0) : (pRef.y || 0);
        const pz = Array.isArray(pRef) ? pRef[2] : pRef.z;
        // Spawn within active stalker tether band [24m..52m]
        let bestIdx = -1, bestScore = 1e9;
        for (let i = 0; i < k.route.length; i++) {
          const wp = k.route[i];
          const d = Math.hypot(wp.x - px, wp.z - pz);
          if (d >= 24.0 && d <= 52.0 && Math.abs(d - 34.0) < bestScore) {
            bestScore = Math.abs(d - 34.0);
            bestIdx = i;
          }
        }
        if (bestIdx >= 0) {
          startIdx = bestIdx;
        } else {
          spawnNode = pickTetherNodeNearPlayer(px, py, pz, 24.0, 50.0, 0, -1, true);
        }
      }
      let wp0 = spawnNode || k.route[startIdx] || nodes[0] || { x: 32, y: 0, z: -48 };
      let cleanStart = snapPointClear(wp0.x, wp0.y, wp0.z, 0.44) || wp0;
      k.patrolIdx = (startIdx + 1) % Math.max(1, k.route.length);
      k.x = cleanStart.x;
      k.z = cleanStart.z;
      k.y = Number.isFinite(cleanStart.y) ? cleanStart.y : getWalkableHeight(cleanStart.x, cleanStart.z, 0);
      k.yaw = 0;
      k.state = 'PATROL';
      k.subState = 'PATROL';
      k.speed = 0;
      k.patrolPause = 0;
      k.activePath = [];
      k.pathCursor = 0;
      k.pathTimer = 0;
      k.investigateTarget = null;
      k.investigateTimer = 0;
      k.searchTimer = 0;
      k.tetherInterceptTarget = null;
      k.tetherTimer = 1.5;
      k.hasPrevPlayerPos = false;
      k.detectMeter = 0;
      k.losLostTimer = 0;
      k.lastKnownPlayerPos = null;
      k.lastCanSeePlayer = false;
      k.wasHiding = false;
      k.observedHideSpot = false;
      k.hideSearchTimer = 0;
      k.ignoredHideSpotTimer = 0;
      k.bashDoor = null;
      k.bashTimer = 0;
      k.bashImpactCount = 0;
      k.doorOpenTimer = 0;
      k.stunTimer = 0;
      k.lungeTimer = 0;
      k.lungeCooldown = 0;
      k.attackRecoilTimer = 0;
      k.hitGraceTimer = 0;
      k.playerHits = 0;
      k.injured = false;
      k.injuryHealTimer = 0;
      k.bloodFlash = 0;
      k.tinnitus = 0;
      k.knockbackVec[0] = 0;
      k.knockbackVec[1] = 0;
      k.heartbeatBpm = 65;
      k.adrenaline = 0;
      k.captured = false;
      k.chaseHoldTimer = 0;
      k.statusHint = '';
      k.flareBlindTimer = 0;
      k.flareStunActive = false;
      k.effectiveSightRange = 46.0;
      k.sightRange = 46.0;
      k.hearingRange = 0.0;
      k.lastDetectReason = 'none';
      k.inDialogueProtected = false;
      k.canAttack = true;
      k.wasInDialogue = false;
      k.dialogueGraceTimer = 0.0;
      k.prevYaw = k.yaw;
      k.yawVel = 0;
      k.prevSpeed = 0;
      k.forwardAccel = 0;
      k.lanternSwingX = 0;
      k.lanternSwingVelX = 0;
      k.lanternSwingZ = 0;
      k.lanternSwingVelZ = 0;
      k.cloakPitchLag = 0;
      k.cloakRollLag = 0;
      updateBoneMatrices(0);
    }

    function banish() {
      k.state = 'BANISHED';
      k.subState = 'BANISHED';
      k.speed = 0;
      k.captured = false;
      k.chaseHoldTimer = 0;
      k.lungeTimer = 0;
      k.injured = false;
      k.playerHits = 0;
      k.bloodFlash = 0;
      k.tinnitus = 0;
      k.heartbeatBpm = 65;
      k.adrenaline = 0;
      k.detectMeter = 0;
      k.bashDoor = null;
      k.investigateTarget = null;
      k.statusHint = '';
    }

    function healInjury() {
      const wasInjured = k.injured;
      k.injured = false;
      k.playerHits = 0;
      k.injuryHealTimer = 0;
      k.bloodFlash = 0;
      k.tinnitus = 0;
      if (wasInjured) k.justHealed = true;
      return wasInjured;
    }

    function setInjured(flag) {
      k.injured = !!flag;
      k.playerHits = k.injured ? 1 : 0;
      k.injuryHealTimer = 0;
      if (!k.injured) {
        k.bloodFlash = 0;
        k.tinnitus = 0;
      }
      return k.injured;
    }

    function forceChase(pos) {
      k.chaseHoldTimer = (pos && Number.isFinite(pos.holdSeconds)) ? Math.max(0, pos.holdSeconds) : 0;
      if (pos) {
        if (pos.killerPos) {
          const kp = pos.killerPos;
          const rx = Array.isArray(kp) ? kp[0] : kp.x;
          const rz = Array.isArray(kp) ? kp[2] : kp.z;
          const ry = Array.isArray(kp) ? kp[1] : (kp.y !== undefined ? kp.y : getWalkableHeight(rx, rz, 0));
          const cl = snapPointClear(rx, ry, rz, 0.36);
          k.x = cl ? cl.x : rx;
          k.z = cl ? cl.z : rz;
          k.y = cl ? cl.y : ry;
        }
        const tp = pos.targetPos || (pos.killerPos ? null : pos);
        if (tp) {
          const tx = Array.isArray(tp) ? tp[0] : tp.x;
          const tz = Array.isArray(tp) ? tp[2] : tp.z;
          const ty = Array.isArray(tp) ? tp[1] : (tp.y !== undefined ? tp.y : getWalkableHeight(tx, tz, k.y));
          if (Number.isFinite(tx) && Number.isFinite(tz)) {
            if (!pos.killerPos) {
              // Summon Killer onto a nearby collider-safe alley/street node 14..24m away if far away!
              const d = Math.hypot(tx - k.x, tz - k.z);
              if (d > 36.0 || d < 2.2) {
                const summonNode = pickTetherNodeNearPlayer(tx, ty, tz, 13.0, 26.0, 0, -1, false);
                if (summonNode) {
                  k.x = summonNode.x;
                  k.y = summonNode.y;
                  k.z = summonNode.z;
                } else {
                  const cl = snapPointClear(tx + 12.5, ty, tz + 4.5, 0.42);
                  k.x = cl ? cl.x : (tx + 12.5);
                  k.z = cl ? cl.z : (tz + 4.5);
                  k.y = cl ? cl.y : getWalkableHeight(k.x, k.z, ty + 1.0);
                }
              }
            }
            k.lastKnownPlayerPos = [tx, ty, tz];
            k.yaw = Math.atan2(tx - k.x, -(tz - k.z));
          }
        }
      }
      const wasChasing = (k.state === 'CHASE' || k.state === 'DOOR_BASH');
      k.state = 'CHASE';
      k.subState = 'CHASE';
      k.detectMeter = 1.0;
      k.losLostTimer = 0;
      k.searchTimer = 0;
      k.stunTimer = 0;
      k.flareStunActive = false;
      k.flareBlindTimer = 0;
      k.lungeTimer = 0;
      k.bashDoor = null;
      k.observedHideSpot = false;
      k.captured = false;
      if (!wasChasing) k.justSpottedPlayer = true;
      if (k.chaseHoldTimer > 0) {
        k.speed = 0;
        k.gazeYaw = 0;
        k.heartbeatBpm = Math.max(k.heartbeatBpm, 154);
        k.adrenaline = Math.max(k.adrenaline, 0.90);
      }
      k.activePath = [];
      k.pathCursor = 0;
      k.pathTimer = 0;
      updateBoneMatrices(0);
    }

    function stun(sec) {
      if (k.state === 'BANISHED') return;
      k.state = 'STUN';
      k.subState = 'STUN';
      k.stunTimer = Math.max(k.stunTimer, Number.isFinite(sec) ? sec : 3.0);
      k.detectMeter = 0;
      k.lastCanSeePlayer = false;
      k.lungeTimer = 0;
      k.bashDoor = null;
      k.speed = 0;
    }

    function notifyNoise(x, y, z, radius, kind) {
      if (k.state === 'BANISHED' || k.state === 'STUN') return false;
      const rad = Number.isFinite(radius) ? radius : 28.0;
      const d = Math.hypot(x - k.x, z - k.z);
      if (d > rad) return false;
      const ty = Number.isFinite(y) ? y : getWalkableHeight(x, z, k.y);
      if (kind === 'bottle_hit' && d < 2.8) {
        stun(3.2);
        return true;
      }
      if (k.inDialogueProtected || NS.__questDialogueOpen) return false;
      const isDecoy = (kind === 'decoy' || kind === 'bottle' || kind === 'bell' || kind === 'watch' || kind === 'music_box');
      // Lantern flare (60m beacon), panic gasp, stumble & sprint pings redirect PATROL / INVESTIGATE / SEARCH / STALK
      // Active CHASE (!lastCanSeePlayer) is ONLY dropped to INVESTIGATE by an actual thrown decoy; sprint/other pings update lastKnownPlayerPos at full chase speed!
      const isStrongPing = (kind === 'flare' || kind === 'panic' || kind === 'stumble' || kind === 'sprint');
      if (k.state === 'PATROL' || k.state === 'INVESTIGATE' || k.state === 'SEARCH' || (isStrongPing && k.state === 'STALK') || (isDecoy && (k.state === 'STALK' || (k.state === 'CHASE' && !k.lastCanSeePlayer)))) {
        const sameTgt = k.state === 'INVESTIGATE' && k.investigateTarget && Math.hypot(k.investigateTarget[0] - x, k.investigateTarget[2] - z) < 2.2;
        if (k.investigateTarget) {
          k.investigateTarget[0] = x; k.investigateTarget[1] = ty; k.investigateTarget[2] = z;
        } else {
          k.investigateTarget = [x, ty, z];
        }
        k.investigateTimer = 0;
        k.observedHideSpot = false;
        k.state = 'INVESTIGATE';
        k.subState = 'INVESTIGATE';
        if (kind === 'sprint') k.lastDetectReason = 'hearing_sprint';
        if (!sameTgt || k.pathTimer <= 0) {
          k.activePath = [];
          k.pathCursor = 0;
          k.pathTimer = 0;
        }
      } else if (k.state === 'CHASE') {
        k.lastKnownPlayerPos = [x, ty, z];
        k.losLostTimer = Math.min(k.losLostTimer, 2.0);
        if (kind === 'sprint' && !k.lastCanSeePlayer) k.lastDetectReason = 'hearing_sprint';
      }
      return true;
    }

    // ========================================================================
    // Lantern Risk/Reward hooks (lantern-design, Story Mode only — game never calls them in Free-Roam)
    // ========================================================================
    // 1.5s lantern flare: Killer within `range` (6m) inside the player's forward cone (coneCos 0.5 = +-60deg)
    // with clear line of sight is blinded -> STUN 1.8s, then SEARCHes the flare spot half-blind (sight x0.35 for 2.5s).
    function flareStun(px, py, pz, yaw, range, coneCos, stunSec) {
      flareResultOut.stunned = false;
      flareResultOut.inCone = false;
      flareResultOut.los = false;
      flareResultOut.reason = '';
      if (k.state === 'BANISHED') { flareResultOut.dist = 999; flareResultOut.reason = 'banished'; return flareResultOut; }
      const R = Number.isFinite(range) ? range : 6.0;
      const cc = Number.isFinite(coneCos) ? coneCos : 0.5;
      const dur = Number.isFinite(stunSec) ? stunSec : 1.8;
      const dx = k.x - px, dz = k.z - pz;
      const hd = Math.hypot(dx, dz);
      const d = Math.hypot(dx, (k.y - py) * 1.15, dz);
      flareResultOut.dist = d;
      if (d > R) { flareResultOut.reason = 'out_of_range'; return flareResultOut; }
      const fx = Math.sin(yaw || 0), fz = -Math.cos(yaw || 0);
      const dot = hd > 0.05 ? (dx * fx + dz * fz) / hd : 1.0;
      if (dot < cc && hd > 1.1) { flareResultOut.reason = 'outside_cone'; return flareResultOut; }
      flareResultOut.inCone = true;
      const ay = py + 1.35, by = k.y + 1.75;
      let blocked = false;
      if (collisionWorld && typeof collisionWorld.sweepCameraRay === 'function') {
        blocked = collisionWorld.sweepCameraRay(px, ay, pz, k.x, by, k.z, 0.05) < 0.94;
      } else {
        blocked = isSightRayBlocked(px, ay, pz, k.x, by, k.z);
      }
      if (blocked) { flareResultOut.reason = 'no_los'; return flareResultOut; }
      flareResultOut.los = true;
      if (k.state === 'STUN' && k.flareStunActive) { flareResultOut.stunned = true; flareResultOut.reason = 'already_stunned'; return flareResultOut; }
      stun(dur);
      k.stunTimer = dur;
      k.flareStunActive = true;
      k.flareBlindTimer = dur + 2.5;
      k.justFlareStunned = true;
      k.flareStunCount++;
      k.chaseHoldTimer = 0;
      k.attackRecoilTimer = 0;
      k.hitGraceTimer = Math.max(k.hitGraceTimer, dur + 0.6);
      if (!k.lastKnownPlayerPos) k.lastKnownPlayerPos = [px, py, pz];
      else { k.lastKnownPlayerPos[0] = px; k.lastKnownPlayerPos[1] = py; k.lastKnownPlayerPos[2] = pz; }
      if (audio && typeof audio.playKillerFlareStagger === 'function') {
        audio.playKillerFlareStagger([k.x, k.y + 1.8, k.z]);
      }
      flareResultOut.stunned = true;
      flareResultOut.reason = 'stunned';
      return flareResultOut;
    }

    // Flare light is a 60m beacon: an un-stunned Killer within radius investigates / re-targets the flare spot.
    function notifyFlare(x, y, z, radius) {
      return notifyNoise(x, y, z, Number.isFinite(radius) ? radius : 60.0, 'flare');
    }

    // Max-dread panic gasp: loud position ping (48m).
    function notifyPanic(x, y, z, radius) {
      const heard = notifyNoise(x, y, z, Number.isFinite(radius) ? radius : 48.0, 'panic');
      if (heard) { k.justHeardPanic = true; k.panicPingCount++; }
      return heard;
    }

    // Unlit-run stumble on wet cobbles: scuff + grunt ping (26m).
    function notifyStumble(x, y, z, radius) {
      const heard = notifyNoise(x, y, z, Number.isFinite(radius) ? radius : 26.0, 'stumble');
      if (heard) { k.justHeardStumble = true; k.stumblePingCount++; }
      return heard;
    }

    function isSightRayBlocked(ax, ay, az, bx, by, bz) {
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.15) return false;
      const steps = Math.max(3, Math.ceil(len / 0.70));
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const sx = ax + (bx - ax) * t;
        const sy = ay + (by - ay) * t;
        const sz = az + (bz - az) * t;
        if (isNearDoorPortal(sx, sy - 1.2, sz, 1.15)) continue;
        for (let i = 0; i < normWalls.length; i++) {
          const w = normWalls[i];
          if (w.y1 <= sy || w.y0 >= sy) continue;
          const md = w.halfT + 0.06;
          if (sx < w.minX - 0.06 || sx > w.maxX + 0.06 || sz < w.minZ - 0.06 || sz > w.maxZ + 0.06) continue;
          let u = w.len2 > 1e-8 ? ((sx - w.ax) * w.abx + (sz - w.az) * w.abz) / w.len2 : 0;
          u = clamp(u, 0, 1);
          const dx = sx - (w.ax + w.abx * u), dz = sz - (w.az + w.abz * u);
          if (dx * dx + dz * dz < md * md) return true;
        }
        for (let i = 0; i < normObbs.length; i++) {
          const ob = normObbs[i];
          if (ob.disabled || ob.y1 <= sy || ob.y0 >= sy) continue;
          const dx = sx - ob.cx, dz = sz - ob.cz;
          if (dx * dx + dz * dz > (ob.rad + 0.08) * (ob.rad + 0.08)) continue;
          const lx = dx * ob.rx + dz * ob.rz, lz = dx * ob.fx + dz * ob.fz;
          if (Math.abs(lx) <= ob.hx + 0.04 && Math.abs(lz) <= ob.hz + 0.04) return true;
        }
      }
      return false;
    }

    // Zero-alloc dark-alley / shadow enclosure probe for unlit-lantern stealth evaluation
    const ALLEY_PROBE_DIRS = [
      [1.0, 0.0],
      [0.0, 1.0],
      [0.7071, 0.7071],
      [0.7071, -0.7071]
    ];
    function isPointInShadowOrAlley(px, py, pz, playerIndoor, alleyEncOpt, isSottoOpt) {
      if (playerIndoor || isSottoOpt) return true;
      if (Number.isFinite(alleyEncOpt)) {
        if (alleyEncOpt >= 0.45) return true;
        if (alleyEncOpt < 0.25) return false;
      }
      const corridors = NS.ALLEY_CORRIDORS;
      if (Array.isArray(corridors)) {
        for (let i = 0; i < corridors.length; i++) {
          const c = corridors[i];
          if (!c) continue;
          const halfW = (c.width || 4.2) * 0.5 + 0.9;
          if (pointToSegmentDist2D(px, pz, c.x0, c.z0, c.x1, c.z1) <= halfW) return true;
        }
      }
      if (collisionWorld && typeof collisionWorld.sweepCameraRay === 'function') {
        const probeY = py + 1.5;
        const maxR = 5.6;
        const upT = collisionWorld.sweepCameraRay(px, probeY, pz, px, probeY + 4.4, pz, 0.12);
        if (upT < 0.94) return true;
        for (let i = 0; i < 4; i++) {
          const dx = ALLEY_PROBE_DIRS[i][0] * maxR;
          const dz = ALLEY_PROBE_DIRS[i][1] * maxR;
          const tPos = collisionWorld.sweepCameraRay(px, probeY, pz, px + dx, probeY, pz + dz, 0.12);
          const tNeg = collisionWorld.sweepCameraRay(px, probeY, pz, px - dx, probeY, pz - dz, 0.12);
          if (tPos < 0.96 && tNeg < 0.96 && (tPos + tNeg) * maxR < 9.2) {
            return true;
          }
        }
      }
      return false;
    }

    function computeLiveIlluminationAndRange(px, py, pz, lanternStealth, playerIndoor, isSprintingNow, darkRunning, alleyEncOpt, isSottoOpt) {
      const lqa = NS.LANTERN_QA;
      const lampCov = (lqa && typeof lqa.lampCoverageAt === 'function')
        ? clamp(lqa.lampCoverageAt(px, py + 1.0, pz, playerIndoor), 0, 1)
        : 0;
      const ws = NS.WEATHER_STATE || null;
      const tod = ws ? (ws.timeOfDay || 'night') : 'night';
      const tp = ws && ws.todParams ? ws.todParams : null;
      const dl01 = tp && Number.isFinite(tp.daylight) ? tp.daylight : (tod === 'day' ? 1.0 : 0.0);
      const dk01 = tp && Number.isFinite(tp.dusk) ? tp.dusk : (tod === 'dusk' ? 1.0 : 0.0);
      const isDayOrDusk = (dl01 >= 0.25 || dk01 >= 0.25 || tod === 'day' || tod === 'dusk');

      let sight = 46.0;
      let coneDot = 0.3827; // 135 deg when lit
      let proxSenseR = 6.5;
      let inShadowOrAlley = false;
      let isDeepShadowCrouch = false;
      let sightReason = 'sight_lit';

      if (lanternStealth) {
        inShadowOrAlley = isPointInShadowOrAlley(px, py, pz, playerIndoor, alleyEncOpt, isSottoOpt);
        const baseOpen = isDayOrDusk ? 18.0 : 16.5;
        isDeepShadowCrouch = !isSprintingNow && !darkRunning && lampCov < 0.12 && inShadowOrAlley && (!isDayOrDusk || playerIndoor);
        sight = isDeepShadowCrouch ? 9.5 : baseOpen;

        if (lampCov >= 0.35) {
          const lampBoost = 26.0 + clamp((lampCov - 0.35) / 0.65, 0, 1) * 4.0;
          if (lampBoost > sight) sight = lampBoost;
        } else if (lampCov >= 0.12) {
          const partialLamp = lerp(baseOpen, 26.0, (lampCov - 0.12) / 0.23);
          if (partialLamp > sight) sight = partialLamp;
        }

        if (isSprintingNow || darkRunning) {
          sight += 4.5;
          coneDot = 0.5373; // 115 deg when sprinting unlit
        } else {
          coneDot = 0.675; // 95 deg unlit peripheral cone
        }
        proxSenseR = isDeepShadowCrouch ? 2.4 : 3.8;
        sightReason = lampCov >= 0.35 ? 'sight_streetlamp' : 'sight_unlit_open';
      }

      if (k.flareBlindTimer > 0) sight *= 0.35;

      _visEval.effectiveSightRange = sight;
      _visEval.lampCov = lampCov;
      _visEval.isDayOrDusk = isDayOrDusk;
      _visEval.inShadowOrAlley = inShadowOrAlley;
      _visEval.isDeepShadowCrouch = isDeepShadowCrouch;
      _visEval.proxSenseR = proxSenseR;
      _visEval.coneDot = coneDot;
      _visEval.sightReason = sightReason;
      k.effectiveSightRange = sight;
      k.sightRange = sight;
      return _visEval;
    }

    // Solid-Geometry-First LOS + Live Illumination Stealth Evaluation (R2 Part B):
    // 1. Trash-bin hiding / inDialogue -> immediately false.
    // 2. Solid walls & buildings ALWAYS block sight first (0 seeing through walls!).
    // 3. 360° close-proximity body sense (3.8m upright/open, 2.4m deep-shadow crouch).
    // 4. Live lampCoverageAt + Day/Dusk + shadow-alley crouch vs open Piazza sightline + 95°/115° cone.
    function checkLineOfSight(px, py, pz, lanternStealth, hiding, inDialogueProtected, visEval) {
      if (hiding || inDialogueProtected) return false;
      const ve = visEval || _visEval;

      const eyeAy = k.y + 1.84;
      const eyeBy = py + (lanternStealth ? 1.08 : 1.42);
      let rayBlocked = false;
      if (collisionWorld && typeof collisionWorld.sweepCameraRay === 'function') {
        rayBlocked = collisionWorld.sweepCameraRay(k.x, eyeAy, k.z, px, eyeBy, pz, 0.06) < 0.96;
      } else {
        rayBlocked = isSightRayBlocked(k.x, eyeAy, k.z, px, eyeBy, pz);
      }
      if (rayBlocked) return false;

      const dist = Math.hypot(px - k.x, (py - k.y) * 1.15, pz - k.z);
      const hDist = Math.hypot(px - k.x, pz - k.z) || 1e-5;
      const toPx = (px - k.x) / hDist, toPz = (pz - k.z) / hDist;
      const beamYaw = k.yaw + k.gazeYaw;
      const beamX = Math.sin(beamYaw), beamZ = -Math.cos(beamYaw);
      const beamDot = toPx * beamX + toPz * beamZ;

      const hasVisualLock = (k.state === 'CHASE' || k.lastCanSeePlayer || k.detectMeter >= 0.65);
      if (hasVisualLock && ((dist <= Math.max(ve.effectiveSightRange, 22.0) && beamDot >= 0.35) || dist <= 7.5)) {
        if (k.flareBlindTimer <= 0 || dist <= 5.4) {
          k.lastDetectReason = ve.sightReason;
          return true;
        }
      }

      // 360° close-proximity body sense (only with unobstructed geometry LOS!)
      if (dist <= ve.proxSenseR && (k.flareBlindTimer <= 0 || dist <= ve.proxSenseR * 0.65)) {
        k.lastDetectReason = 'proximity';
        return true;
      }

      if (dist > ve.effectiveSightRange) return false;
      if (beamDot < ve.coneDot) {
        if (!lanternStealth && dist <= 22.0 && beamDot >= 0.22) {
          k.lastDetectReason = ve.sightReason;
          return true;
        }
        return false;
      }

      k.lastDetectReason = ve.sightReason;
      return true;
    }

    function forceOpenDoor(d, isBash) {
      if (!d) return;
      if (doorRuntime && typeof doorRuntime.forceOpenDoor === 'function') {
        doorRuntime.forceOpenDoor(d, !!isBash);
      }
      const openVal = isBash ? 1.0 : Math.max(d.open || 0, 0.92);
      d.target = 1.0;
      d.open = Math.max(d.open || 0, openVal);
      d.autoCloseTimer = Math.max(d.autoCloseTimer || 0, 8.5);
      d.bashedCooldown = isBash ? 5.0 : 3.5;
      if (doorRuntime && doorRuntime.doorStates && d.id) {
        doorRuntime.doorStates[d.id] = d.open;
      }
    }

    function findBlockingClosedDoor(nx, nz) {
      if (doorPortals.length > 0) {
        for (let i = 0; i < doorPortals.length; i++) {
          const dp = doorPortals[i];
          const d = dp.door;
          if (!d) continue;
          const openNow = d.open || 0;
          if (openNow >= 0.72) continue;
          // Never skip on bashedCooldown when door is < 0.60 open (player may have shut door right behind Killer!)
          if (openNow >= 0.60 && (d.bashedCooldown || 0) > 0) continue;
          if (Math.abs((d.y0 || 0) - k.y) >= 2.6) continue;
          const dNext = pointToSegmentDist2D(nx, nz, dp.ax, dp.az, dp.bx, dp.bz);
          const dCur = pointToSegmentDist2D(k.x, k.z, dp.ax, dp.az, dp.bx, dp.bz);
          if (Math.min(dNext, dCur) < 1.38) return d;
        }
        return null;
      }
      const doors = doorRuntime && Array.isArray(doorRuntime.doors) ? doorRuntime.doors : null;
      if (!doors) return null;
      for (let i = 0; i < doors.length; i++) {
        const d = doors[i];
        if (!d || (d.open || 0) >= 0.72) continue;
        if ((d.open || 0) >= 0.60 && (d.bashedCooldown || 0) > 0) continue;
        if (Math.abs((d.y0 || 0) - k.y) >= 2.6) continue;
        const segD = (Number.isFinite(d.ax) && Number.isFinite(d.bx))
          ? Math.min(pointToSegmentDist2D(nx, nz, d.ax, d.az, d.bx, d.bz), pointToSegmentDist2D(k.x, k.z, d.ax, d.az, d.bx, d.bz))
          : Math.hypot(d.cx - nx, d.cz - nz);
        if (segD < 1.38) return d;
      }
      return null;
    }

    function beginDoorInteraction(door) {
      if (!door) return;
      k.bashDoor = door;
      k.lungeTimer = 0;
      k.yaw = Math.atan2(door.cx - k.x, -(door.cz - k.z));
      k.speed = 0;
      if (k.state === 'CHASE') {
        k.preBashState = 'CHASE';
        k.state = 'DOOR_BASH';
        k.subState = 'DOOR_BASH';
        k.bashTimer = 0;
        k.bashDuration = 0.90;
        k.bashImpactCount = 0;
      } else {
        k.preBashState = k.state;
        k.state = 'DOOR_OPEN';
        k.subState = 'DOOR_OPEN';
        k.doorOpenTimer = 0;
      }
    }

    function steerToward(dt, tx, ty, tz, moveSpd) {
      const tgtMoved = Math.hypot(tx - k.pathTarget[0], tz - k.pathTarget[2]) > 3.8;
      const needRecompute = !k.activePath || k.activePath.length === 0 || k.pathCursor >= k.activePath.length || tgtMoved || (k.stallTimer > 0.65 && k.pathTimer <= 0);
      if (needRecompute) {
        k.activePath = computePath(k.x, k.y, k.z, tx, ty, tz);
        k.pathCursor = 0;
        k.pathTarget[0] = tx; k.pathTarget[1] = ty; k.pathTarget[2] = tz;
        k.pathTimer = 0.50;
      }
      while (k.pathCursor < k.activePath.length - 1) {
        const cwp = k.activePath[k.pathCursor];
        const isPortalWp = cwp[3] === true;
        const nwp = k.activePath[k.pathCursor + 1];
        const dxSeg = nwp[0] - cwp[0], dzSeg = nwp[2] - cwp[2];
        const dxK = k.x - cwp[0], dzK = k.z - cwp[2];
        const dWp = Math.hypot(dxK, dzK);
        if (isPortalWp) {
          if (dWp < 0.82) k.pathCursor++;
          else break;
        } else {
          const ny = nwp[1] !== undefined ? nwp[1] : k.y;
          const cy = cwp[1] !== undefined ? cwp[1] : k.y;
          const levelTransition = Math.abs(k.y - ny) > 0.35 || Math.abs(cy - ny) > 0.35;
          const rayToNext = !levelTransition && (!(collisionWorld && typeof collisionWorld.sweepCameraRay === 'function')
            || collisionWorld.sweepCameraRay(k.x, k.y + 0.9, k.z, nwp[0], ny + 0.9, nwp[2], 0.14) >= 0.99);
          const hasClearNext = rayToNext && !isNavEdgeBlocked(k.x, k.y, k.z, nwp[0], ny, nwp[2], 0.28);
          if (hasClearNext) {
            const segLen = Math.hypot(dxSeg, dzSeg);
            const segDot = dxK * dxSeg + dzK * dzSeg;
            const perpDist = segLen > 0.01 ? Math.abs(dxK * dzSeg - dzK * dxSeg) / segLen : dWp;
            if (dWp < 2.6 || (segDot > 0 && dWp < 6.0 && perpDist < 1.6)) {
              k.pathCursor++;
            } else {
              break;
            }
          } else if (dWp < 0.95) {
            k.pathCursor++;
          } else {
            break;
          }
        }
      }
      const wp = k.activePath.length > 0 ? k.activePath[Math.min(k.pathCursor, k.activePath.length - 1)] : [tx, ty, tz, false];

      let dx = wp[0] - k.x, dz = wp[2] - k.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.14) { k.speed = 0; return; }
      dx /= dist; dz /= dist;

      // Tangent wall-slide assist if stalled (disabled right at doorway portal waypoints so he walks straight through!)
      if (k.stallTimer > 0.35 && wp[3] !== true) {
        const tangX = -dz * k.stallDir, tangZ = dx * k.stallDir;
        dx = dx * 0.35 + tangX * 0.94;
        dz = dz * 0.35 + tangZ * 0.94;
        const nl = Math.hypot(dx, dz) || 1;
        dx /= nl; dz /= nl;
      }

      const totalStep = Math.min(dist, moveSpd * dt);
      const nSub = Math.max(1, Math.ceil(totalStep / 0.20));
      const subStep = totalStep / nSub;
      const waterFloor = (typeof NS.WATER_Y === 'number' ? NS.WATER_Y : -1.25) + 0.28;

      const startX = k.x, startZ = k.z;
      let curX = k.x, curY = k.y, curZ = k.z;

      for (let si = 0; si < nSub; si++) {
        let nx = curX + dx * subStep;
        let nz = curZ + dz * subStep;

        // Check closed door across ALL movement states (CHASE -> DOOR_BASH, PATROL/SEARCH/INVESTIGATE/STALK -> DOOR_OPEN!)
        const door = findBlockingClosedDoor(nx, nz);
        if (door) {
          k.x = curX; k.y = curY; k.z = curZ;
          beginDoorInteraction(door);
          return;
        }

        if (collisionWorld && typeof collisionWorld.resolveCircle === 'function') {
          const col = collisionWorld.resolveCircle(nx, curY, nz, 0.38, 2.15);
          nx = col.x; nz = col.z;
        }

        const inBldgNow = findBuildingAtPoint(nx, curY + 0.6, nz);
        let gy = inBldgNow ? (inBldgNow.oy + 0.02) : getWalkableHeight(nx, nz, curY + 1.1);
        if (!Number.isFinite(gy) || (!inBldgNow && gy <= waterFloor) || Math.abs(gy - curY) > 1.85) {
          const slideX = curX + (-dz * k.stallDir) * subStep * 0.75;
          const slideZ = curZ + (dx * k.stallDir) * subStep * 0.75;
          const slideBldg = findBuildingAtPoint(slideX, curY + 0.6, slideZ);
          const gyS = slideBldg ? (slideBldg.oy + 0.02) : getWalkableHeight(slideX, slideZ, curY + 1.1);
          if (Number.isFinite(gyS) && (slideBldg || gyS > waterFloor) && Math.abs(gyS - curY) <= 1.65) {
            nx = slideX; nz = slideZ; gy = gyS;
          } else {
            k.stallTimer += dt;
            if (k.stallTimer > 0.70) { k.stallDir = -k.stallDir; k.pathTimer = 0; k.stallTimer = 0.2; }
            break;
          }
        }
        curX = nx; curZ = nz; curY = lerp(curY, gy, 0.62);
      }

      const moved = Math.hypot(curX - startX, curZ - startZ);
      if (moved < totalStep * 0.22) {
        k.stallTimer += dt;
        if (k.stallTimer > 0.85) { k.stallDir = -k.stallDir; k.pathTimer = 0; k.stallTimer = 0.22; }
      } else {
        k.stallTimer = Math.max(0, k.stallTimer - dt * 2.2);
      }

      k.x = curX; k.z = curZ; k.y = curY;
      k.speed = dt > 1e-5 ? moved / dt : 0;
      if (moved > 1e-4) {
        const moveDx = curX - startX, moveDz = curZ - startZ;
        const wantYaw = Math.atan2(moveDx, -moveDz);
        const turnRate = k.speed > 8.5 ? 13.5 : 8.5;
        k.yaw += wrapA(wantYaw - k.yaw) * Math.min(1, dt * turnRate);
        const cadence = k.speed > 8.5 ? 2.82 : 2.45;
        k.walkCycle = (k.walkCycle + moved * cadence) % TAU;
      }
    }

    function composeBone(b, parentB, px, py, pz, ox, oy, oz, rx, ry, rz) {
      const crx = Math.cos(rx), srx = Math.sin(rx);
      const cry = Math.cos(ry), sry = Math.sin(ry);
      const crz = Math.cos(rz), srz = Math.sin(rz);
      const a00 = crz, a01 = -srz, a10 = crx * srz, a11 = crx * crz, a12 = -srx, a20 = srx * srz, a21 = srx * crz, a22 = crx;
      const l00 = cry * a00 - sry * a20, l01 = cry * a01 - sry * a21, l02 = -sry * a22;
      const l10 = a10, l11 = a11, l12 = a12;
      const l20 = sry * a00 + cry * a20, l21 = sry * a01 + cry * a21, l22 = cry * a22;
      const po = parentB * 12;
      const pm0 = BONE_MATS[po], pm1 = BONE_MATS[po + 1], pm2 = BONE_MATS[po + 2];
      const pm3 = BONE_MATS[po + 3], pm4 = BONE_MATS[po + 4], pm5 = BONE_MATS[po + 5];
      const pm6 = BONE_MATS[po + 6], pm7 = BONE_MATS[po + 7], pm8 = BONE_MATS[po + 8];
      const ptx = BONE_MATS[po + 9], pty = BONE_MATS[po + 10], ptz = BONE_MATS[po + 11];

      const m0 = pm0 * l00 + pm1 * l10 + pm2 * l20, m1 = pm0 * l01 + pm1 * l11 + pm2 * l21, m2 = pm0 * l02 + pm1 * l12 + pm2 * l22;
      const m3 = pm3 * l00 + pm4 * l10 + pm5 * l20, m4 = pm3 * l01 + pm4 * l11 + pm5 * l21, m5 = pm3 * l02 + pm4 * l12 + pm5 * l22;
      const m6 = pm6 * l00 + pm7 * l10 + pm8 * l20, m7 = pm6 * l01 + pm7 * l11 + pm8 * l21, m8 = pm6 * l02 + pm7 * l12 + pm8 * l22;

      const jx = px + ox, jy = py + oy, jz = pz + oz;
      const wpx = pm0 * jx + pm1 * jy + pm2 * jz + ptx;
      const wpy = pm3 * jx + pm4 * jy + pm5 * jz + pty;
      const wpz = pm6 * jx + pm7 * jy + pm8 * jz + ptz;

      const bo = b * 12;
      BONE_MATS[bo] = m0; BONE_MATS[bo + 1] = m1; BONE_MATS[bo + 2] = m2;
      BONE_MATS[bo + 3] = m3; BONE_MATS[bo + 4] = m4; BONE_MATS[bo + 5] = m5;
      BONE_MATS[bo + 6] = m6; BONE_MATS[bo + 7] = m7; BONE_MATS[bo + 8] = m8;
      BONE_MATS[bo + 9] = wpx - (m0 * px + m1 * py + m2 * pz);
      BONE_MATS[bo + 10] = wpy - (m3 * px + m4 * py + m5 * pz);
      BONE_MATS[bo + 11] = wpz - (m6 * px + m7 * py + m8 * pz);
    }

    function updateBoneMatrices(dt) {
      const safeDt = dt > 1e-4 ? clamp(dt, 0, 0.06) : 0;
      if (safeDt > 0) {
        const rawYawVel = wrapA(k.yaw - k.prevYaw) / safeDt;
        k.yawVel = lerp(k.yawVel, clamp(rawYawVel, -8.0, 8.0), Math.min(1, safeDt * 12.0));
        k.forwardAccel = lerp(k.forwardAccel, clamp((k.speed - k.prevSpeed) / safeDt, -18.0, 18.0), Math.min(1, safeDt * 10.0));
      } else {
        k.yawVel = 0;
        k.forwardAccel = 0;
      }
      k.prevYaw = k.yaw;
      k.prevSpeed = k.speed;

      const cy = Math.cos(k.yaw), sy = Math.sin(k.yaw);
      const isFullSprint = k.speed > 8.5;
      const strideAmp = clamp(k.speed / (isFullSprint ? 5.8 : 3.5), 0, isFullSprint ? 1.72 : 1.3);
      const stride = Math.sin(k.walkCycle) * strideAmp;
      const strideCos = Math.cos(k.walkCycle) * strideAmp;
      // Pelvis is highest over vertical stance leg (sin=0) and drops naturally at wide stride peak (|sin|=1)
      const bob = (0.5 - Math.abs(Math.sin(k.walkCycle))) * (isFullSprint ? 0.042 : 0.030) * Math.min(strideAmp, 1.35);
      const breath = Math.sin(k.animTime * 2.2);

      // Pelvis root
      BONE_MATS[0] = cy; BONE_MATS[1] = 0; BONE_MATS[2] = -sy;
      BONE_MATS[3] = 0;  BONE_MATS[4] = 1; BONE_MATS[5] = 0;
      BONE_MATS[6] = sy; BONE_MATS[7] = 0; BONE_MATS[8] = cy;
      BONE_MATS[9] = k.x; BONE_MATS[10] = k.y + bob; BONE_MATS[11] = k.z;

      // Note: for upward torso/spine/neck (+Y), negative X-rotation hunches FORWARD (-Z)!
      // For downward limbs (-Y), positive X-rotation swings FORWARD (-Z), negative swings BACKWARD (+Z).
      let torsoPitch = -0.05 - (k.state === 'CHASE' ? (isFullSprint ? 0.16 : 0.10) : 0) - (k.state === 'STUN' ? 0.14 : 0);
      let upperPitch = -0.05 - (k.state === 'CHASE' ? (isFullSprint ? 0.12 : 0.08) : 0) - (k.state === 'STUN' ? 0.10 : 0);
      let neckPitch = (k.state === 'STALK' ? -0.08 : -0.04);
      let headPitch = (k.state === 'STUN' ? -0.25 : (isFullSprint ? 0.14 : 0.06)) + breath * 0.025;
      let headYaw = k.gazeYaw * 0.82;
      // Subtle predatory head tilt during STALK / CHASE / SEARCH
      let headRoll = k.state === 'STALK'
        ? (0.14 + Math.sin(k.animTime * 1.4) * 0.05)
        : (k.state === 'CHASE' ? -0.08 + Math.sin(k.animTime * 3.2) * 0.04 : (k.state === 'SEARCH' ? Math.sin(k.searchTimer * 2.4) * 0.12 : 0.0));

      let armLPitch = 0.24 + stride * 0.12;
      let armLRoll = -0.06;
      let foreLPitch = 0.22 + Math.max(0, stride) * 0.08;
      let armRPitch = -0.14 + stride * 0.18;
      let armRRoll = 0.08;
      let foreRPitch = 0.24 - stride * 0.10;
      let handRPitch = -0.10;
      let handRRoll = 0.0;

      if (k.lungeTimer > 0) {
        // Savage 0.48s CLEAVER_LUNGE: high overhead wind-up -> brutal diagonal slash
        const lu = 1.0 - clamp(k.lungeTimer / 0.48, 0, 1);
        const slash = lu < 0.36 ? lerp(0.55, 1.55, lu / 0.36) : lerp(1.55, -0.38, smooth(0.36, 1.0, lu));
        torsoPitch = -0.22 + (lu > 0.36 ? 0.10 * smooth(0.36, 1.0, lu) : -0.06);
        upperPitch = -0.14;
        armLPitch = 0.46;
        armLRoll = -0.20;
        foreLPitch = 0.32;
        armRPitch = slash * 0.72;
        armRRoll = 0.22;
        foreRPitch = lu < 0.36 ? 0.55 : 0.15;
        handRPitch = lu < 0.36 ? 0.25 : -0.35;
      } else if (k.state === 'CHASE') {
        armLPitch = (isFullSprint ? 0.46 : 0.38) + strideCos * 0.12;
        armLRoll = -0.18;
        foreLPitch = 0.34;
        armRPitch = -0.12 - stride * 0.22;
        armRRoll = 0.16;
        foreRPitch = (isFullSprint ? 0.52 : 0.44) - stride * 0.12;
        handRPitch = -0.12;
      } else if (k.state === 'DOOR_BASH') {
        // 2 violent overhead/horizontal blade slams over 0.82-0.90s (smoothed joint deltas < 56deg to avoid LBS CW folds)
        const slamWave = Math.sin((k.bashTimer / Math.max(0.4, k.bashDuration || 0.90)) * TAU * 2.0);
        torsoPitch = -0.12 - slamWave * 0.10;
        upperPitch = -0.08 - slamWave * 0.08;
        armRPitch = 0.56 + slamWave * 0.42;
        armRRoll = 0.14;
        foreRPitch = 0.36 + slamWave * 0.22;
        handRPitch = 0.12 + slamWave * 0.24;
        handRRoll = -0.12;
      } else if (k.state === 'DOOR_OPEN') {
        const u = clamp(k.doorOpenTimer / 0.46, 0, 1);
        const pushArc = Math.sin(u * PI);
        torsoPitch = -0.10 - pushArc * 0.08;
        armRPitch = 0.22 + pushArc * 0.72;
        foreRPitch = 0.28 + pushArc * 0.22;
        handRPitch = -0.20;
      } else if (k.state === 'SEARCH') {
        upperPitch = -0.10;
        headPitch = 0.08 + Math.sin(k.searchTimer * 3.0) * 0.06;
        armLPitch = 0.46 + Math.sin(k.searchTimer * 4.4) * 0.08;
        armLRoll = -0.14 + k.gazeYaw * 0.26;
        foreLPitch = 0.32;
        armRPitch = 0.06 + stride * 0.16;
        foreRPitch = 0.24;
      } else if (k.state === 'STALK') {
        upperPitch = -0.12;
        armLPitch = 0.36 + stride * 0.10;
        foreLPitch = 0.28;
        armRPitch = -0.06 + stride * 0.14;
        foreRPitch = 0.38;
        handRPitch = -0.12;
      } else if (k.state === 'STUN') {
        armLPitch = 0.48; foreLPitch = 0.28;
        armRPitch = 0.42; foreRPitch = 0.35; armRRoll = 0.12; handRPitch = -0.22;
        headYaw = Math.sin(k.animTime * 14.0) * 0.24;
        headRoll = Math.sin(k.animTime * 10.0) * 0.18;
      }

      // Articulated legs + natural swing-phase knee flexion
      const legSwing = isFullSprint ? 0.52 : 0.42;
      const hipL = stride * legSwing;
      const hipR = -stride * legSwing;
      const kneeL = -Math.max(0, stride) * (isFullSprint ? 0.62 : 0.42) - (isFullSprint ? 0.08 : 0.04);
      const kneeR = -Math.max(0, -stride) * (isFullSprint ? 0.62 : 0.42) - (isFullSprint ? 0.08 : 0.04);

      // Damped pendulum physics for LANTERN_SWING (driven by forward accel, yaw turn velocity, stride & wind)
      const baseLanPitch = -(torsoPitch + upperPitch + armLPitch + foreLPitch);
      const baseLanRoll = -armLRoll * 0.85;
      if (safeDt > 0) {
        const windGust = Math.sin(k.animTime * 1.9) * 0.35 + Math.sin(k.animTime * 4.3 + 0.7) * 0.18;
        const targetDriveX = clamp(k.forwardAccel * 0.032 + strideCos * 0.18 + windGust * 0.08, -0.55, 0.55);
        const targetDriveZ = clamp(-k.yawVel * 0.095 + windGust * 0.10, -0.55, 0.55);
        const omega = 6.2; // sqrt(g/L) ~ 6.2 rad/s
        const damp = 2.0 * 0.24 * omega;
        const ax = (targetDriveX - k.lanternSwingX) * (omega * omega) - damp * k.lanternSwingVelX;
        const az = (targetDriveZ - k.lanternSwingZ) * (omega * omega) - damp * k.lanternSwingVelZ;
        k.lanternSwingVelX += ax * safeDt;
        k.lanternSwingVelZ += az * safeDt;
        k.lanternSwingX = clamp(k.lanternSwingX + k.lanternSwingVelX * safeDt, -0.82, 0.82);
        k.lanternSwingZ = clamp(k.lanternSwingZ + k.lanternSwingVelZ * safeDt, -0.82, 0.82);
      }

      // Dynamic storm cloak & capelet billowing driven by stride speed, turn yaw velocity & wind gusts
      const windA = Math.sin(k.animTime * 2.4) * 0.055 + Math.sin(k.animTime * 5.3 + 1.1) * 0.025;
      const windB = Math.cos(k.animTime * 2.1 + 0.8) * 0.048 + Math.sin(k.animTime * 4.7) * 0.022;
      const targetCloakLag = clamp(strideAmp * (isFullSprint ? 0.24 : 0.15) + Math.max(0, k.speed) * 0.012, 0, 0.42);
      const targetCloakRoll = clamp(k.yawVel * 0.065, -0.26, 0.26);
      if (safeDt > 0) {
        k.cloakPitchLag = lerp(k.cloakPitchLag, targetCloakLag, Math.min(1, safeDt * 7.5));
        k.cloakRollLag = lerp(k.cloakRollLag, targetCloakRoll, Math.min(1, safeDt * 8.0));
      } else {
        k.cloakPitchLag = targetCloakLag;
        k.cloakRollLag = targetCloakRoll;
      }

      // Negative pitch swings cloak tails & capelet BACKWARD (+Z) trailing the Killer's stride!
      const capePitch = -0.04 - k.cloakPitchLag * 0.35 + windA * 0.55;
      const capeRoll = k.cloakRollLag * 0.45 + windB * 0.35;
      const tailCPitch = -0.06 - k.cloakPitchLag * 0.92 + windA + Math.abs(stride) * 0.04;
      const tailLPitch = -0.04 - k.cloakPitchLag * 0.48 - Math.max(0, -stride) * 0.10 + windB * 0.55;
      const tailRPitch = -0.04 - k.cloakPitchLag * 0.48 - Math.max(0, stride) * 0.10 - windB * 0.55;
      const tailLRoll = -0.05 - k.cloakPitchLag * 0.22 + k.cloakRollLag * 0.65 + windA * 0.40;
      const tailRRoll = 0.05 + k.cloakPitchLag * 0.22 + k.cloakRollLag * 0.65 - windA * 0.40;

      // Compose 20-bone hierarchy
      composeBone(KB.TORSO, KB.PELVIS, K_PIVOTS[1][0], K_PIVOTS[1][1], K_PIVOTS[1][2], 0, breath * 0.008, 0, torsoPitch, -stride * 0.06, 0);
      composeBone(KB.SPINE_UPPER, KB.TORSO, K_PIVOTS[2][0], K_PIVOTS[2][1], K_PIVOTS[2][2], 0, breath * 0.006, 0, upperPitch, -stride * 0.05, 0);
      composeBone(KB.NECK, KB.SPINE_UPPER, K_PIVOTS[3][0], K_PIVOTS[3][1], K_PIVOTS[3][2], 0, 0, 0, neckPitch, k.gazeYaw * 0.18, headRoll * 0.25);
      composeBone(KB.HEAD, KB.NECK, K_PIVOTS[4][0], K_PIVOTS[4][1], K_PIVOTS[4][2], 0, 0, 0, headPitch, headYaw, headRoll * 0.75);

      composeBone(KB.ARM_L, KB.SPINE_UPPER, K_PIVOTS[5][0], K_PIVOTS[5][1], K_PIVOTS[5][2], 0, 0, 0, armLPitch, 0, armLRoll);
      composeBone(KB.FOREARM_L, KB.ARM_L, K_PIVOTS[6][0], K_PIVOTS[6][1], K_PIVOTS[6][2], 0, 0, 0, foreLPitch, 0, 0);
      composeBone(KB.HAND_L, KB.FOREARM_L, K_PIVOTS[7][0], K_PIVOTS[7][1], K_PIVOTS[7][2], 0, 0, 0, 0, 0, 0);
      composeBone(KB.LANTERN_SWING, KB.HAND_L, K_PIVOTS[8][0], K_PIVOTS[8][1], K_PIVOTS[8][2], 0, 0, 0, baseLanPitch + k.lanternSwingX, 0, baseLanRoll + k.lanternSwingZ);

      composeBone(KB.ARM_R, KB.SPINE_UPPER, K_PIVOTS[9][0], K_PIVOTS[9][1], K_PIVOTS[9][2], 0, 0, 0, armRPitch, 0, armRRoll);
      composeBone(KB.FOREARM_R, KB.ARM_R, K_PIVOTS[10][0], K_PIVOTS[10][1], K_PIVOTS[10][2], 0, 0, 0, foreRPitch, 0, 0);
      composeBone(KB.HAND_R, KB.FOREARM_R, K_PIVOTS[11][0], K_PIVOTS[11][1], K_PIVOTS[11][2], 0, 0, 0, handRPitch, 0, handRRoll);

      composeBone(KB.LEG_L, KB.PELVIS, K_PIVOTS[12][0], K_PIVOTS[12][1], K_PIVOTS[12][2], 0, 0, 0, hipL, 0, 0);
      composeBone(KB.KNEE_L, KB.LEG_L, K_PIVOTS[13][0], K_PIVOTS[13][1], K_PIVOTS[13][2], 0, 0, 0, kneeL, 0, 0);
      composeBone(KB.LEG_R, KB.PELVIS, K_PIVOTS[14][0], K_PIVOTS[14][1], K_PIVOTS[14][2], 0, 0, 0, hipR, 0, 0);
      composeBone(KB.KNEE_R, KB.LEG_R, K_PIVOTS[15][0], K_PIVOTS[15][1], K_PIVOTS[15][2], 0, 0, 0, kneeR, 0, 0);

      composeBone(KB.CAPELET, KB.SPINE_UPPER, K_PIVOTS[16][0], K_PIVOTS[16][1], K_PIVOTS[16][2], 0, 0, 0, capePitch, k.cloakRollLag * 0.35, capeRoll);
      composeBone(KB.CLOAK_TAIL_L, KB.PELVIS, K_PIVOTS[17][0], K_PIVOTS[17][1], K_PIVOTS[17][2], 0, 0, 0, tailLPitch, k.cloakRollLag * 0.4, tailLRoll);
      composeBone(KB.CLOAK_TAIL_C, KB.PELVIS, K_PIVOTS[18][0], K_PIVOTS[18][1], K_PIVOTS[18][2], 0, 0, 0, tailCPitch, k.cloakRollLag * 0.5, k.cloakRollLag * 0.7 + windB * 0.5);
      composeBone(KB.CLOAK_TAIL_R, KB.PELVIS, K_PIVOTS[19][0], K_PIVOTS[19][1], K_PIVOTS[19][2], 0, 0, 0, tailRPitch, k.cloakRollLag * 0.4, tailRRoll);

      // Update world positions of lantern flame core & saber blade tip
      const lo = KB.LANTERN_SWING * 12;
      const lpx = LANTERN_CORE_LOCAL[0], lpy = LANTERN_CORE_LOCAL[1], lpz = LANTERN_CORE_LOCAL[2];
      k.lanternWorld[0] = BONE_MATS[lo] * lpx + BONE_MATS[lo + 1] * lpy + BONE_MATS[lo + 2] * lpz + BONE_MATS[lo + 9];
      k.lanternWorld[1] = BONE_MATS[lo + 3] * lpx + BONE_MATS[lo + 4] * lpy + BONE_MATS[lo + 5] * lpz + BONE_MATS[lo + 10];
      k.lanternWorld[2] = BONE_MATS[lo + 6] * lpx + BONE_MATS[lo + 7] * lpy + BONE_MATS[lo + 8] * lpz + BONE_MATS[lo + 11];

      const co = KB.HAND_R * 12;
      const cpx = BLADE_TIP_LOCAL[0], cpy = BLADE_TIP_LOCAL[1], cpz = BLADE_TIP_LOCAL[2];
      k.cleaverTipWorld[0] = BONE_MATS[co] * cpx + BONE_MATS[co + 1] * cpy + BONE_MATS[co + 2] * cpz + BONE_MATS[co + 9];
      k.cleaverTipWorld[1] = BONE_MATS[co + 3] * cpx + BONE_MATS[co + 4] * cpy + BONE_MATS[co + 5] * cpz + BONE_MATS[co + 10];
      k.cleaverTipWorld[2] = BONE_MATS[co + 6] * cpx + BONE_MATS[co + 7] * cpy + BONE_MATS[co + 8] * cpz + BONE_MATS[co + 11];
    }

    function update(dt, time, playerCtx) {
      const safeDt = clamp(+dt || 0, 0, 0.1);
      k.animTime = Number.isFinite(time) ? time : (k.animTime + safeDt);
      k.pathTimer = Math.max(0, k.pathTimer - safeDt);
      k.ignoredHideSpotTimer = Math.max(0, k.ignoredHideSpotTimer - safeDt);
      k.lungeCooldown = Math.max(0, k.lungeCooldown - safeDt);
      k.attackRecoilTimer = Math.max(0, k.attackRecoilTimer - safeDt);
      k.hitGraceTimer = Math.max(0, k.hitGraceTimer - safeDt);
      k.tetherTimer = Math.max(0, k.tetherTimer - safeDt);
      k.bloodFlash = Math.max(0, k.bloodFlash - safeDt * 0.85);
      k.tinnitus = Math.max(0, k.tinnitus - safeDt * 0.28);

      k.captured = false;
      k.justSpottedPlayer = false;
      k.justLostPlayerInStealth = false;
      k.justOpenedDoor = false;
      k.justLunged = false;
      k.justBashedDoor = false;
      k.justSmashedDoorOpen = false;
      k.justHitPlayer = false;
      k.justInflictedInjury = false;
      k.justHealed = false;
      k.justFlareStunned = false;
      k.justHeardPanic = false;
      k.justHeardStumble = false;
      k.flareBlindTimer = Math.max(0, k.flareBlindTimer - safeDt);
      k.darkRunNoiseTimer = Math.max(0, k.darkRunNoiseTimer - safeDt);
      k.knockbackVec[0] = 0;
      k.knockbackVec[1] = 0;

      if (k.state === 'BANISHED') {
        updateResultOut.state = 'BANISHED';
        updateResultOut.mode = 'BANISHED';
        updateResultOut.subState = 'BANISHED';
        updateResultOut.dist = 999;
        updateResultOut.distToPlayer = 999;
        updateResultOut.canSeePlayer = false;
        updateResultOut.heartbeatBpm = 65;
        updateResultOut.adrenaline = 0;
        updateResultOut.captured = false;
        updateResultOut.injured = false;
        updateResultOut.playerHits = 0;
        updateResultOut.injuryHealProgress = 0;
        updateResultOut.lunging = false;
        updateResultOut.searching = false;
        updateResultOut.justSpottedPlayer = false;
        updateResultOut.justLostPlayerInStealth = false;
        updateResultOut.justOpenedDoor = false;
        updateResultOut.justLunged = false;
        updateResultOut.justBashedDoor = false;
        updateResultOut.justSmashedDoorOpen = false;
        updateResultOut.justHitPlayer = false;
        updateResultOut.justInflictedInjury = false;
        updateResultOut.justHealed = false;
        updateResultOut.bloodFlash = 0;
        updateResultOut.tinnitus = 0;
        updateResultOut.sightRange = 0;
        updateResultOut.effectiveSightRange = 0;
        updateResultOut.hearingRange = 0;
        updateResultOut.lastDetectReason = 'none';
        updateResultOut.inDialogueProtected = false;
        updateResultOut.canAttack = false;
        updateResultOut.killerDotOnMap = false;
        updateResultOut.stealthActive = false;
        updateResultOut.statusHint = '';
        return updateResultOut;
      }

      const p = playerCtx || {};
      const px = Number.isFinite(p.x) ? p.x : 0;
      const py = Number.isFinite(p.y) ? p.y : 0;
      const pz = Number.isFinite(p.z) ? p.z : 0;
      const hiding = !!p.hiding;
      const ravenMode = !!p.ravenMode || p.mode === 'raven';
      const inDialogue = p.inDialogue !== undefined ? !!p.inDialogue : !!NS.__questDialogueOpen;
      // R3: Protection is strictly gated on active dialogue/puzzle (NO passive location forcefields or north-gate exemptions!)
      const inDialogueProtected = !!(inDialogue || p.inSafeZone);
      const lanternOn = p.lanternOn !== false;
      const lanternStealth = !!(p.stealth || p.lanternStealth || p.lanternDimmed || !lanternOn);
      const playerIndoor = !!p.indoor || !!findBuildingAtPoint(px, py + 0.6, pz);
      const killerIndoor = !!findBuildingAtPoint(k.x, k.y + 0.6, k.z);
      const useIndoorSpeed = killerIndoor;

      const dtSpeedEst = (k.hasPrevPlayerPos && safeDt > 1e-4)
        ? Math.hypot(px - k.prevPlayerPos[0], pz - k.prevPlayerPos[2]) / safeDt
        : 0;
      const rawPlayerSpeed = Number.isFinite(p.speed) ? p.speed : (dtSpeedEst <= 18.0 ? dtSpeedEst : 0);
      const isSprintingNow = !!(p.sprinting || p.darkRunning || (lanternStealth && rawPlayerSpeed > 4.6 && rawPlayerSpeed <= 18.0));

      k.stealthActive = lanternStealth;
      const visEval = computeLiveIlluminationAndRange(
        px, py, pz, lanternStealth, playerIndoor, isSprintingNow, !!p.darkRunning, p.alleyEnclosure, !!p.isSottoportego
      );

      // Track player travel direction for Director Proximity Stalker Tether interception
      if (k.hasPrevPlayerPos) {
        const mvx = px - k.prevPlayerPos[0], mvz = pz - k.prevPlayerPos[2];
        const mvl = Math.hypot(mvx, mvz);
        if (mvl > 0.04) {
          k.playerMoveDir[0] = lerp(k.playerMoveDir[0], mvx / mvl, 0.35);
          k.playerMoveDir[1] = lerp(k.playerMoveDir[1], mvz / mvl, 0.35);
          const nml = Math.hypot(k.playerMoveDir[0], k.playerMoveDir[1]) || 1;
          k.playerMoveDir[0] /= nml;
          k.playerMoveDir[1] /= nml;
        } else if (Number.isFinite(p.yaw)) {
          k.playerMoveDir[0] = Math.sin(p.yaw);
          k.playerMoveDir[1] = -Math.cos(p.yaw);
        }
      } else {
        k.hasPrevPlayerPos = true;
      }
      k.prevPlayerPos[0] = px; k.prevPlayerPos[1] = py; k.prevPlayerPos[2] = pz;

      // Drink coffee / calming tonic instant heal check + 12s hidden/calm auto-recovery
      const calmNow = Number.isFinite(p.calmTimer) ? p.calmTimer : 0;
      if (k.injured && (p.healInjury || calmNow > k.prevCalmTimer + 0.5)) {
        healInjury();
      }
      k.prevCalmTimer = calmNow;

      const dist = Math.hypot(px - k.x, (py - k.y) * 1.15, pz - k.z);
      k.lastDist = dist;

      // Round 8 Street Trash-Bin & Hiding Spot Escape Rules:
      // ONLY observe hiding spot if player jumped in < 5.2m directly in Killer's LOS WITH bright lantern ON (!lanternStealth)!
      // Anytime dist >= 5.2 OR !k.lastCanSeePlayer OR lanternStealth, jumping into a street trash bin 100% hides the player!
      if (hiding && !k.wasHiding) {
        k.lungeTimer = 0;
        if (k.ignoredHideSpotTimer <= 0 && k.lastCanSeePlayer && dist < 5.2 && !lanternStealth) {
          k.observedHideSpot = true;
          k.investigateTarget = [px, py, pz];
          k.investigateTimer = 0;
          k.hideSearchTimer = 0;
          k.state = 'INVESTIGATE';
          k.subState = 'INVESTIGATE';
          k.activePath = [];
          k.pathCursor = 0;
          k.pathTimer = 0;
        } else {
          k.observedHideSpot = false;
          if (k.state === 'CHASE' || k.state === 'STALK') {
            k.justLostPlayerInStealth = true;
            k.state = 'SEARCH';
            k.subState = 'SEARCH';
            k.detectMeter = 0;
            k.searchTimer = 0;
            k.searchDuration = 3.8;
            k.searchOrigin[0] = k.lastKnownPlayerPos ? k.lastKnownPlayerPos[0] : k.x;
            k.searchOrigin[1] = k.lastKnownPlayerPos ? k.lastKnownPlayerPos[1] : k.y;
            k.searchOrigin[2] = k.lastKnownPlayerPos ? k.lastKnownPlayerPos[2] : k.z;
          }
        }
      } else if (!hiding && k.wasHiding) {
        k.observedHideSpot = false;
        k.hideSearchTimer = 0;
      }
      k.wasHiding = hiding;

      // Strict Dialogue / Puzzle Protection (inDialogue === true):
      // Immediately cancel active lunge/kill, disable attacks, hold/step respectfully back (~4.5-6m),
      // and grant a 0.8s grace reaction beat when dialogue closes before resuming CHASE.
      if (inDialogueProtected) {
        k.inDialogueProtected = true;
        k.canAttack = false;
        k.wasInDialogue = true;
        k.dialogueGraceTimer = 0.80;
        k.detectMeter = 0;
        k.lastCanSeePlayer = false;
        k.lastDetectReason = 'none';
        k.lungeTimer = 0;
        k.chaseHoldTimer = 0;
        k.captured = false;
        k.hitGraceTimer = Math.max(k.hitGraceTimer, 0.80);
        k.lastKnownPlayerPos = null;
        k.observedHideSpot = false;
        if (k.state === 'CHASE' || k.state === 'STALK' || k.state === 'DOOR_BASH' ||
            k.state === 'INVESTIGATE' || k.state === 'SEARCH' || k.state === 'DOOR_OPEN') {
          k.bashDoor = null;
          k.investigateTarget = null;
          k.searchTimer = 0;
          k.state = 'PATROL';
          k.subState = 'DIALOGUE_HOLD';
          k.activePath = [];
          k.pathCursor = 0;
          k.pathTimer = 0;
        }
      } else {
        k.inDialogueProtected = false;
        if (k.wasInDialogue) {
          k.wasInDialogue = false;
          k.dialogueGraceTimer = 0.80;
        } else {
          k.dialogueGraceTimer = Math.max(0, k.dialogueGraceTimer - safeDt);
        }
        k.canAttack = (!hiding && !ravenMode && k.dialogueGraceTimer <= 0 && k.hitGraceTimer <= 0 && k.state !== 'STUN' && k.state !== 'BANISHED');
      }

      // Line of sight check (solid geometry first, live illumination & shadow/alley aware; always false during dialogue)
      const prevState = k.state;
      const canSeePlayer = (k.state !== 'STUN' && !inDialogueProtected && !ravenMode)
        ? checkLineOfSight(px, py, pz, lanternStealth, hiding, inDialogueProtected, visEval)
        : false;
      const spottedTransition = canSeePlayer && !k.lastCanSeePlayer && prevState !== 'CHASE' && prevState !== 'DOOR_BASH';
      k.lastCanSeePlayer = canSeePlayer;

      if (canSeePlayer) {
        k.lastKnownPlayerPos = [px, py, pz];
        k.losLostTimer = 0;
        k.observedHideSpot = false;
      } else {
        k.losLostTimer += safeDt;
      }

      // 2-Stage Injury 12s hidden/calm auto-heal
      if (k.injured) {
        const isSafeCalm = hiding || calmNow > 0.1 || (!canSeePlayer && k.state !== 'CHASE' && k.state !== 'DOOR_BASH' && dist > 14.0);
        if (isSafeCalm) {
          k.injuryHealTimer += safeDt * (hiding || calmNow > 0.1 ? 1.35 : 1.0);
          if (k.injuryHealTimer >= 12.0) {
            healInjury();
          }
        }
      }

      // Helper to transition cleanly into ferocious CHASE (blocked while inDialogueProtected or during 0.8s post-dialogue grace)
      const enterChase = () => {
        if (inDialogueProtected || k.dialogueGraceTimer > 0) return;
        if (k.state !== 'CHASE') {
          k.justSpottedPlayer = true;
          if (audio && typeof audio.playKillerSpotStinger === 'function') {
            audio.playKillerSpotStinger([k.x, k.y + 1.85, k.z]);
          }
        }
        k.state = 'CHASE';
        k.subState = 'CHASE';
        k.detectMeter = 1.0;
        k.searchTimer = 0;
      };

      // Footstep / Sprint Acoustic Detection (active even when lantern is OFF [X]!)
      // - Sprinting / dark-running: 24.0m audible radius (direct CHASE <= 14m unobstructed, INVESTIGATE <= 24m)
      // - Normal walking (lit or unlit open): 8.5m audible radius
      // - Quiet crouch in deep shadow: <= 2.2m
      k.hearingRange = 0.0;
      if (!hiding && !ravenMode && !inDialogueProtected && k.state !== 'STUN') {
        const isQuietCrouch = (p.crouching !== undefined)
          ? (!!p.crouching && !isSprintingNow)
          : (lanternStealth && !isSprintingNow && visEval.inShadowOrAlley && visEval.lampCov < 0.12);
        if (isSprintingNow) {
          k.hearingRange = 24.0;
          if (dist <= 14.0) {
            let hearRayBlocked = false;
            if (collisionWorld && typeof collisionWorld.sweepCameraRay === 'function') {
              hearRayBlocked = collisionWorld.sweepCameraRay(k.x, k.y + 1.5, k.z, px, py + 1.2, pz, 0.08) < 0.94;
            } else {
              hearRayBlocked = isSightRayBlocked(k.x, k.y + 1.5, k.z, px, py + 1.2, pz);
            }
            if (!hearRayBlocked && k.dialogueGraceTimer <= 0) {
              if (!canSeePlayer) k.lastDetectReason = 'hearing_sprint';
              k.lastKnownPlayerPos = [px, py, pz];
              enterChase();
            } else if (notifyNoise(px, py, pz, 24.0, 'sprint')) {
              if (!canSeePlayer) k.lastDetectReason = 'hearing_sprint';
            }
          } else if (dist <= 24.0) {
            if (notifyNoise(px, py, pz, 24.0, 'sprint')) {
              if (!canSeePlayer) k.lastDetectReason = 'hearing_sprint';
            }
          }
        } else if (rawPlayerSpeed > 2.2) {
          if (isQuietCrouch) {
            k.hearingRange = 2.2;
            if (dist <= 2.2) notifyNoise(px, py, pz, 2.2, 'footstep');
          } else {
            k.hearingRange = 8.5;
            if (dist <= 8.5) notifyNoise(px, py, pz, 8.5, 'footstep');
          }
        }
      }
      if (!canSeePlayer && k.state === 'PATROL' && (!isSprintingNow || k.lastDetectReason !== 'hearing_sprint')) {
        k.lastDetectReason = 'none';
      }

      // State Machine
      k.gazeYaw = Math.sin(k.animTime * 1.1) * 0.22;
      k.statusHint = '';

      if (k.state === 'STUN') {
        k.subState = 'STUN';
        k.stunTimer -= safeDt;
        k.lungeTimer = 0;
        k.speed = 0;
        k.statusHint = k.flareStunActive
          ? '提灯强光刺盲了凶影 · 趁他踉跄逃入暗巷或翻入垃圾桶!'
          : '凶影被击晕踉跄 · 趁机逃向暗巷按 X 熄灯!';
        if (k.stunTimer <= 0) {
          k.flareStunActive = false;
          k.state = k.lastKnownPlayerPos ? 'SEARCH' : 'PATROL';
          k.subState = k.state;
          k.searchTimer = 0;
          if (k.lastKnownPlayerPos) {
            k.searchOrigin[0] = k.lastKnownPlayerPos[0];
            k.searchOrigin[1] = k.lastKnownPlayerPos[1];
            k.searchOrigin[2] = k.lastKnownPlayerPos[2];
          }
        }
      } else if (k.state === 'DOOR_BASH') {
        // Ferocious 0.82s 2-impact wood-splintering DOOR_BASH in CHASE!
        k.subState = 'DOOR_BASH';
        k.bashTimer += safeDt;
        k.speed = 0;
        k.statusHint = '⚠ 凶影正在狂暴劈门!';
        if ((k.bashImpactCount === 0 && k.bashTimer >= 0.10) || (k.bashImpactCount === 1 && k.bashTimer >= 0.44)) {
          k.bashImpactCount++;
          k.justBashedDoor = true;
          if (k.bashDoor) {
            k.bashDoor.open = Math.max(k.bashDoor.open || 0, k.bashImpactCount === 1 ? 0.16 : 0.38);
            const dPos = [k.bashDoor.cx, (k.bashDoor.y0 || 0) + 1.2, k.bashDoor.cz];
            if (audio && typeof audio.playKillerDoorBash === 'function') {
              audio.playKillerDoorBash(dPos, false);
            } else if (audio && typeof audio.playDoorSound === 'function') {
              audio.playDoorSound(false, dPos);
            }
          }
        }
        if (k.bashTimer >= (k.bashDuration || 0.90)) {
          k.justSmashedDoorOpen = true;
          if (k.bashDoor) {
            forceOpenDoor(k.bashDoor, true);
            const dPos = [k.bashDoor.cx, (k.bashDoor.y0 || 0) + 1.2, k.bashDoor.cz];
            if (audio && typeof audio.playKillerDoorBash === 'function') {
              audio.playKillerDoorBash(dPos, true);
            } else if (audio && typeof audio.playDoorSound === 'function') {
              audio.playDoorSound(true, dPos);
            }
          }
          k.bashDoor = null;
          k.state = k.preBashState || 'CHASE';
          k.subState = k.state;
        }
      } else if (k.state === 'DOOR_OPEN') {
        // Eerie 0.46s heavy iron-latch door unlatch & swing in PATROL / SEARCH / INVESTIGATE / STALK (zero Cathedral soft-lock!)
        k.subState = 'DOOR_OPEN';
        k.doorOpenTimer += safeDt;
        k.speed = 0;
        k.statusHint = '⚠ 凶影推开了紧闭的大门!';
        if (k.bashDoor && k.doorOpenTimer >= 0.16 && (k.bashDoor.open || 0) < 0.85) {
          forceOpenDoor(k.bashDoor, false);
          k.justOpenedDoor = true;
          const dPos = [k.bashDoor.cx, (k.bashDoor.y0 || 0) + 1.2, k.bashDoor.cz];
          if (audio && typeof audio.playDoorSound === 'function') {
            audio.playDoorSound(true, dPos);
          }
        }
        if (k.doorOpenTimer >= 0.46) {
          if (k.bashDoor) forceOpenDoor(k.bashDoor, false);
          k.bashDoor = null;
          if (canSeePlayer) {
            enterChase();
          } else {
            k.state = k.preBashState || 'PATROL';
            k.subState = k.state;
          }
        }
      } else if (k.state === 'CHASE') {
        // Rebalanced Chase Speeds (R4): 9.80 m/s outdoors vs player 12.50 m/s; 5.70 m/s indoors vs 7.20 m/s
        // + 0.48s CLEAVER_LUNGE burst at 11.20 m/s outdoors (6.40 m/s indoors) within 3.6m (4.20s cooldown)!
        if (k.chaseHoldTimer > 0) {
          k.chaseHoldTimer = Math.max(0, k.chaseHoldTimer - safeDt);
          k.speed = 0;
          k.gazeYaw = 0;
          k.subState = 'CHASE';
        } else if (k.attackRecoilTimer > 0) {
          // Brief 0.95s cleaver blood-wipe stagger after 1st hit so knocked-back player can bolt!
          k.speed = 0;
          k.lungeTimer = 0;
          k.gazeYaw = Math.sin(k.attackRecoilTimer * 8.0) * 0.18;
          k.subState = 'RECOIL';
          k.statusHint = '负伤流血！快冲刺翻入街角垃圾桶 [E] 或拐弯按 [X] 熄灯!';
        } else if (canSeePlayer) {
          if (k.lungeTimer <= 0 && k.lungeCooldown <= 0 && k.hitGraceTimer <= 0 && dist <= 3.6) {
            k.lungeTimer = 0.48;
            k.lungeCooldown = 4.20;
            k.justLunged = true;
            if (audio && typeof audio.playKillerCleaverSwing === 'function') {
              audio.playKillerCleaverSwing([k.x, k.y + 1.4, k.z]);
            }
          }
          if (k.lungeTimer > 0) {
            k.lungeTimer = Math.max(0, k.lungeTimer - safeDt);
            k.subState = 'CLEAVER_LUNGE';
          } else {
            k.subState = 'CHASE';
          }
          const baseChaseSpd = useIndoorSpeed ? 5.70 : 9.80;
          const lungeChaseSpd = useIndoorSpeed ? 6.40 : 11.20;
          const chaseSpd = k.lungeTimer > 0 ? lungeChaseSpd : baseChaseSpd;
          steerToward(safeDt, px, py, pz, chaseSpd);
          k.gazeYaw = 0;
          k.statusHint = k.lungeTimer > 0
            ? '💀 凶影挥刀猛扑！快翻入街角垃圾桶 [E] 或急拐闪避!'
            : (lanternStealth ? '快拐入小巷街角或翻入垃圾桶 [E] 甩脱视线!' : '凶影全速追击中！快拐入小巷按 [X] 熄灯或翻入街角垃圾桶 [E]!');

          // 2-Stage Brutal Hit Check (1st strike -> INJURED + knockback; 2nd strike -> CAPTURED!)
          const strikeReach = k.lungeTimer > 0 ? 1.82 : 1.48;
          if (k.canAttack && !hiding && !ravenMode && !inDialogueProtected && k.dialogueGraceTimer <= 0 && k.hitGraceTimer <= 0 && dist < strikeReach && Math.abs(py - k.y) < 1.90) {
            k.justHitPlayer = true;
            k.lungeTimer = 0;
            if (!k.injured) {
              k.injured = true;
              k.playerHits = 1;
              k.injuryHealTimer = 0;
              k.hitGraceTimer = 2.45;
              k.attackRecoilTimer = 0.95;
              k.justInflictedInjury = true;
              k.bloodFlash = 1.0;
              k.tinnitus = 1.0;
              const kdx = px - k.x, kdz = pz - k.z;
              const kdl = Math.hypot(kdx, kdz) || 1.0;
              k.knockbackVec[0] = (kdx / kdl) * 9.6;
              k.knockbackVec[1] = (kdz / kdl) * 9.6;
              k.speed = 0;
              if (audio && typeof audio.playKillerSlashHit === 'function') {
                audio.playKillerSlashHit([px, py + 1.3, pz]);
              }
            } else {
              k.playerHits = 2;
              k.captured = true;
              k.speed = 0;
            }
          }
        } else if (k.lastKnownPlayerPos) {
          // Player broke line-of-sight!
          k.lungeTimer = 0;
          k.subState = 'CHASE';
          const cornerD = Math.hypot(k.lastKnownPlayerPos[0] - k.x, k.lastKnownPlayerPos[2] - k.z);
          if (lanternStealth) {
            // Corner + X Escape: within 1.35s of losing LOS (or < 2.6m of corner), immediately drops into SEARCH!
            if (cornerD >= 2.6 && k.losLostTimer < 1.35) {
              steerToward(safeDt, k.lastKnownPlayerPos[0], k.lastKnownPlayerPos[1], k.lastKnownPlayerPos[2], useIndoorSpeed ? 5.45 : 9.40);
              k.statusHint = '凶影冲向你熄灯消失的拐角 · 屏息潜伏或翻入垃圾桶!';
            } else {
              k.justLostPlayerInStealth = true;
              k.state = 'SEARCH';
              k.subState = 'SEARCH';
              k.detectMeter = 0;
              k.searchTimer = 0;
              k.searchDuration = 4.6;
              k.speed = 0;
              k.searchOrigin[0] = k.lastKnownPlayerPos[0];
              k.searchOrigin[1] = k.lastKnownPlayerPos[1];
              k.searchOrigin[2] = k.lastKnownPlayerPos[2];
              k.statusHint = '✓ 拐角熄灯已甩开凶影锁定 · 屏息潜伏或躲入垃圾桶!';
            }
          } else if (k.losLostTimer < (playerIndoor ? 10.5 : 5.8) && (cornerD > 1.25 || playerIndoor)) {
            steerToward(safeDt, k.lastKnownPlayerPos[0], k.lastKnownPlayerPos[1], k.lastKnownPlayerPos[2], useIndoorSpeed ? 5.30 : 9.10);
            k.statusHint = '你仍亮着提灯！快按 [X] 熄灯或翻入街角垃圾桶 [E]!';
          } else {
            k.state = 'SEARCH';
            k.subState = 'SEARCH';
            k.detectMeter = 0;
            k.searchTimer = 0;
            k.searchDuration = 4.6;
            k.searchOrigin[0] = k.lastKnownPlayerPos[0];
            k.searchOrigin[1] = k.lastKnownPlayerPos[1];
            k.searchOrigin[2] = k.lastKnownPlayerPos[2];
          }
        } else {
          k.state = 'SEARCH';
          k.subState = 'SEARCH';
          k.detectMeter = 0;
          k.searchTimer = 0;
          k.searchDuration = 4.2;
          k.searchOrigin[0] = k.x; k.searchOrigin[1] = k.y; k.searchOrigin[2] = k.z;
        }
      } else if (k.state === 'SEARCH') {
        // Tense dark-alley / trash-bin SEARCH state: swings crimson beam ±62° across wet walls & bin lids, then stalks away!
        k.subState = 'SEARCH';
        k.detectMeter = 0;
        k.searchTimer += safeDt;
        k.statusHint = hiding
          ? '凶影正在垃圾桶旁嗅探 · 屏息勿出声!'
          : (lanternStealth && k.searchTimer < 2.2
            ? '✓ 拐角熄灯已甩开凶影锁定 · 屏息潜伏或躲入垃圾桶!'
            : '凶影失去了你的灯光·正在黑暗中嗅探...');
        if (canSeePlayer) {
          enterChase();
        } else {
          k.gazeYaw = Math.sin(k.searchTimer * 4.5) * 1.08; // ±62° wide crimson beam sweep!
          const sweepX = k.searchOrigin[0] + Math.sin(k.yaw + Math.sin(k.searchTimer * 1.5) * 0.8) * 2.8;
          const sweepZ = k.searchOrigin[2] - Math.cos(k.yaw + Math.sin(k.searchTimer * 1.5) * 0.8) * 2.8;
          if (k.searchTimer < 2.1 && Math.hypot(sweepX - k.x, sweepZ - k.z) > 0.85) {
            steerToward(safeDt, sweepX, k.searchOrigin[1], sweepZ, 2.05);
          } else {
            k.speed = 0;
          }
          if (k.searchTimer >= (k.searchDuration || 4.5)) {
            k.lastKnownPlayerPos = null;
            k.state = 'PATROL';
            k.subState = 'PATROL';
            if (hiding) k.ignoredHideSpotTimer = 9.0;
            // Stalk away to a distant patrol/alley node 28..48m away so hidden/stealth player can slip free!
            const awayNode = pickTetherNodeNearPlayer(px, py, pz, 28.0, 48.0, -k.playerMoveDir[0], -k.playerMoveDir[1], false);
            if (awayNode) {
              k.tetherInterceptTarget = [awayNode.x, awayNode.y, awayNode.z, !!awayNode.isAlley];
              k.tetherTimer = 7.5;
            } else {
              k.tetherTimer = 3.5;
            }
          }
        }
      } else if (k.state === 'STALK') {
        k.subState = 'STALK';
        if (canSeePlayer) {
          const boostSpot = (isSprintingNow || !!p.darkRunning || visEval.lampCov >= 0.35);
          const fillRate = lanternStealth ? (boostSpot ? 2.4 : 1.55) : (dist < 30.0 ? 4.5 : 2.1);
          k.detectMeter = Math.min(1.0, k.detectMeter + safeDt * fillRate);
          steerToward(safeDt, px, py, pz, 5.15);
          k.statusHint = '⚠ 凶影已察觉微光 · 正在暗巷逼近!';
          if (k.dialogueGraceTimer <= 0 && (k.detectMeter >= 1.0 || (!lanternStealth && dist < 32.0) || dist < 6.5)) {
            enterChase();
          }
        } else {
          k.detectMeter = Math.max(0, k.detectMeter - safeDt * 0.45);
          if (k.lastKnownPlayerPos && k.losLostTimer < 4.2) {
            steerToward(safeDt, k.lastKnownPlayerPos[0], k.lastKnownPlayerPos[1], k.lastKnownPlayerPos[2], 4.25);
          } else {
            k.state = 'SEARCH';
            k.subState = 'SEARCH';
            k.detectMeter = 0;
            k.searchTimer = 0;
            k.searchOrigin[0] = k.lastKnownPlayerPos ? k.lastKnownPlayerPos[0] : k.x;
            k.searchOrigin[1] = k.lastKnownPlayerPos ? k.lastKnownPlayerPos[1] : k.y;
            k.searchOrigin[2] = k.lastKnownPlayerPos ? k.lastKnownPlayerPos[2] : k.z;
          }
        }
      } else if (k.state === 'INVESTIGATE') {
        k.subState = 'INVESTIGATE';
        if (canSeePlayer) {
          if (!lanternStealth || dist < 5.5) enterChase();
          else { k.state = 'STALK'; k.subState = 'STALK'; k.detectMeter = 0.65; }
        } else if (k.observedHideSpot) {
          k.hideSearchTimer += safeDt;
          const tgt = k.investigateTarget;
          const td = tgt ? Math.hypot(tgt[0] - k.x, tgt[2] - k.z) : 0;
          if (tgt && td > 2.2) {
            steerToward(safeDt, tgt[0], tgt[1], tgt[2], 4.2);
          } else {
            k.speed = 0;
            k.gazeYaw = Math.sin(k.hideSearchTimer * 3.6) * 0.72;
          }
          // Cap observed hiding-spot inspection strictly at 3.5s, then stalk away 28..48m (zero soft-lock camping!)
          if (k.hideSearchTimer >= 3.5) {
            k.observedHideSpot = false;
            k.hideSearchTimer = 0;
            k.ignoredHideSpotTimer = 9.0;
            k.investigateTarget = null;
            k.state = 'PATROL';
            k.subState = 'PATROL';
            const awayNode = pickTetherNodeNearPlayer(px, py, pz, 28.0, 48.0, -k.playerMoveDir[0], -k.playerMoveDir[1], false);
            if (awayNode) {
              k.tetherInterceptTarget = [awayNode.x, awayNode.y, awayNode.z];
              k.tetherTimer = 7.0;
            }
          }
        } else if (k.investigateTarget) {
          const td = Math.hypot(k.investigateTarget[0] - k.x, k.investigateTarget[2] - k.z);
          if (td > 1.85) {
            steerToward(safeDt, k.investigateTarget[0], k.investigateTarget[1], k.investigateTarget[2], 4.45);
          } else {
            k.speed = 0;
            k.investigateTimer += safeDt;
            k.gazeYaw = Math.sin(k.investigateTimer * 3.4) * 0.85;
            if (k.investigateTimer >= 3.2) {
              k.investigateTarget = null;
              k.state = 'PATROL';
              k.subState = 'PATROL';
            }
          }
        } else {
          k.state = 'PATROL';
          k.subState = 'PATROL';
        }
      } else {
        // PATROL + Director Proximity Stalker Tether + Dialogue Hold
        if (inDialogueProtected) {
          k.subState = 'DIALOGUE_HOLD';
          if (dist < 4.6) {
            const hD = Math.hypot(k.x - px, k.z - pz) || 1.0;
            const ax = (k.x - px) / hD, az = (k.z - pz) / hD;
            steerToward(safeDt, px + ax * 5.6, py, pz + az * 5.6, 4.6);
          } else if (dist <= 10.5) {
            k.speed = 0;
            k.gazeYaw = 0;
            const faceYaw = Math.atan2(px - k.x, -(pz - k.z));
            k.yaw += wrapA(faceYaw - k.yaw) * Math.min(1, safeDt * 4.0);
          } else if (k.route.length > 0) {
            const wp = k.route[k.patrolIdx % k.route.length];
            const wd = Math.hypot(wp.x - k.x, wp.z - k.z);
            if (wd > 1.85) {
              steerToward(safeDt, wp.x, wp.y !== undefined ? wp.y : k.y, wp.z, 3.2);
            } else {
              k.speed = 0;
              k.patrolPause += safeDt;
              if (k.patrolPause >= (wp.pauseSec || 1.2)) {
                k.patrolPause = 0;
                k.patrolIdx = (k.patrolIdx + 1) % k.route.length;
              }
            }
          }
        } else if (canSeePlayer) {
          k.subState = 'PATROL';
          if (k.dialogueGraceTimer > 0) {
            // Brief 0.8s grace reaction beat right after dialogue closes before launching CHASE
            k.speed = 0;
            k.gazeYaw = 0;
            const faceYaw = Math.atan2(px - k.x, -(pz - k.z));
            k.yaw += wrapA(faceYaw - k.yaw) * Math.min(1, safeDt * 6.0);
          } else if (!lanternStealth && dist <= 34.0) {
            enterChase();
          } else if (dist <= 7.5 || visEval.lampCov >= 0.35 && dist <= 14.0) {
            enterChase();
          } else {
            k.state = 'STALK';
            k.subState = 'STALK';
            k.detectMeter = lanternStealth ? ((isSprintingNow || visEval.lampCov >= 0.35) ? 0.65 : 0.45) : 0.72;
            if (spottedTransition) k.justSpottedPlayer = true;
          }
        } else {
          k.subState = 'PATROL';
          // 1. Unseen Shadow Reposition if player travelled > 88m away across Venice
          if (!ravenMode && dist > 88.0) {
            const shadowNode = pickTetherNodeNearPlayer(px, py, pz, 26.0, 46.0, k.playerMoveDir[0], k.playerMoveDir[1], true);
            if (shadowNode) {
              k.x = shadowNode.x;
              k.y = shadowNode.y;
              k.z = shadowNode.z;
              k.yaw = Math.atan2(px - k.x, -(pz - k.z));
              k.activePath = [];
              k.pathCursor = 0;
              k.pathTimer = 0;
              k.tetherInterceptTarget = null;
            }
          }

          // 2. Active Alley/Plaza Intersection Cutoff Tether when > 48m (or refreshing intercept every 5s when > 22m)
          if (dist > 48.0 || (dist > 22.0 && k.tetherTimer <= 0)) {
            const intercept = pickTetherNodeNearPlayer(px, py, pz, 18.0, 46.0, k.playerMoveDir[0], k.playerMoveDir[1], false);
            if (intercept) {
              k.tetherInterceptTarget = [intercept.x, intercept.y, intercept.z, !!intercept.isAlley];
              k.tetherTimer = 5.2;
            }
          }

          if (k.tetherInterceptTarget) {
            const td = Math.hypot(k.tetherInterceptTarget[0] - k.x, k.tetherInterceptTarget[2] - k.z);
            if (td > 2.1) {
              // Sweep crimson lantern ahead around dark alley corners while stalking to intercept!
              k.gazeYaw = Math.sin(k.animTime * 1.85) * 0.48;
              const patSpd = dist > 52.0 ? 5.35 : 3.85;
              steerToward(safeDt, k.tetherInterceptTarget[0], k.tetherInterceptTarget[1], k.tetherInterceptTarget[2], patSpd);
            } else {
              k.speed = 0;
              k.patrolPause += safeDt;
              k.gazeYaw = Math.sin(k.patrolPause * 2.8) * 0.78;
              if (k.patrolPause >= 1.35) {
                k.patrolPause = 0;
                k.tetherInterceptTarget = null;
                k.tetherTimer = 0.5;
              }
            }
          } else if (k.route.length > 0) {
            const wp = k.route[k.patrolIdx % k.route.length];
            const wd = Math.hypot(wp.x - k.x, wp.z - k.z);
            if (wd > 1.85) {
              k.gazeYaw = wp.isAlley ? Math.sin(k.animTime * 2.1) * 0.55 : Math.sin(k.animTime * 1.2) * 0.28;
              steerToward(safeDt, wp.x, wp.y !== undefined ? wp.y : k.y, wp.z, 3.35);
            } else {
              k.speed = 0;
              k.patrolPause += safeDt;
              k.gazeYaw = Math.sin(k.patrolPause * 2.5) * 0.72;
              if (k.patrolPause >= (wp.pauseSec || 1.2)) {
                k.patrolPause = 0;
                k.patrolIdx = (k.patrolIdx + 1) % k.route.length;
              }
            }
          }
        }
      }

      // Spatialized 3D Killer wet boot stomps & iron-cleaver-on-cobble metallic screech hooks
      if (k.speed > 0.45 && k.state !== 'STUN' && k.state !== 'DOOR_BASH') {
        k.scrapeTimer -= safeDt;
        if (k.scrapeTimer <= 0) {
          k.scrapeTimer = k.state === 'CHASE' ? (k.lungeTimer > 0 ? 0.18 : 0.30) : 0.62;
          if (audio && typeof audio.playKillerCleaverScrape === 'function') {
            audio.playKillerCleaverScrape([k.cleaverTipWorld[0], k.y + 0.05, k.cleaverTipWorld[2]], k.speed);
          } else if (audio && typeof audio.playTickSfx === 'function') {
            audio.playTickSfx(0.45 + (k.animTime % 0.15));
          }
        }
        k.stompTimer -= safeDt * (k.speed / 3.4);
        if (k.stompTimer <= 0) {
          k.stompTimer = 0.52;
          if (audio && typeof audio.playKillerStomp === 'function') {
            audio.playKillerStomp([k.x, k.y + 0.08, k.z], k.speed, k.state === 'CHASE');
          }
        }
      }

      // Recompute live post-movement / post-tether distance
      const liveDist = Math.hypot(px - k.x, (py - k.y) * 1.15, pz - k.z);
      k.lastDist = liveDist;

      // Continuous 3D HRTF Killer position update hook if audio supports updateKillerSpatialAudio
      if (audio && typeof audio.updateKillerSpatialAudio === 'function') {
        audio.updateKillerSpatialAudio(safeDt, k.x, k.y, k.z, k.speed, k.state, liveDist, k.injured);
      }

      // Heartbeat BPM (65..165) & adrenaline (0..1)
      const prox = clamp(1.0 - (liveDist - 3.0) / 38.0, 0.0, 1.0);
      let targetBpm = 65 + prox * 58;
      let targetAdr = prox * 0.38;
      if (k.state === 'INVESTIGATE') { targetBpm = Math.max(targetBpm, 92 + prox * 40); targetAdr = Math.max(targetAdr, 0.32 + prox * 0.25); }
      if (k.state === 'SEARCH') { targetBpm = Math.max(targetBpm, 112 + prox * 36); targetAdr = Math.max(targetAdr, 0.48 + prox * 0.28); }
      if (k.state === 'STALK') { targetBpm = Math.max(targetBpm, 118 + prox * 36); targetAdr = Math.max(targetAdr, 0.55 + prox * 0.30); }
      if (k.state === 'CHASE' || k.state === 'DOOR_BASH') { targetBpm = Math.max(targetBpm, (k.lungeTimer > 0 ? 160 : 148) + prox * 17); targetAdr = Math.max(targetAdr, 0.84 + prox * 0.16); }
      if (k.injured) { targetBpm = Math.max(targetBpm, 136); targetAdr = Math.max(targetAdr, 0.62); }
      if (k.state === 'STUN') { targetBpm = 98; targetAdr = 0.28; }
      k.heartbeatBpm = lerp(k.heartbeatBpm, clamp(targetBpm, 65, 165), Math.min(1, safeDt * 5.0));
      k.adrenaline = lerp(k.adrenaline, clamp(targetAdr, 0, 1), Math.min(1, safeDt * 5.5));

      updateBoneMatrices(safeDt);

      updateResultOut.state = k.state;
      updateResultOut.mode = k.state;
      updateResultOut.subState = k.subState;
      updateResultOut.dist = liveDist;
      updateResultOut.distToPlayer = liveDist;
      updateResultOut.canSeePlayer = canSeePlayer;
      updateResultOut.heartbeatBpm = Math.round(k.heartbeatBpm);
      updateResultOut.adrenaline = k.adrenaline;
      updateResultOut.captured = k.captured;
      updateResultOut.injured = k.injured;
      updateResultOut.playerHits = k.playerHits;
      updateResultOut.injuryHealProgress = k.injured ? clamp(k.injuryHealTimer / 12.0, 0, 1) : 0;
      updateResultOut.lunging = k.lungeTimer > 0;
      updateResultOut.searching = k.state === 'SEARCH';
      updateResultOut.justSpottedPlayer = k.justSpottedPlayer;
      updateResultOut.justLostPlayerInStealth = k.justLostPlayerInStealth;
      updateResultOut.justOpenedDoor = k.justOpenedDoor;
      updateResultOut.justLunged = k.justLunged;
      updateResultOut.justBashedDoor = k.justBashedDoor;
      updateResultOut.justSmashedDoorOpen = k.justSmashedDoorOpen;
      updateResultOut.justHitPlayer = k.justHitPlayer;
      updateResultOut.justInflictedInjury = k.justInflictedInjury;
      updateResultOut.justHealed = k.justHealed;
      updateResultOut.bloodFlash = k.bloodFlash;
      updateResultOut.tinnitus = k.tinnitus;
      updateResultOut.sightRange = k.sightRange;
      updateResultOut.effectiveSightRange = k.effectiveSightRange;
      updateResultOut.hearingRange = k.hearingRange;
      updateResultOut.lastDetectReason = k.lastDetectReason;
      updateResultOut.inDialogueProtected = k.inDialogueProtected;
      updateResultOut.canAttack = k.canAttack;
      updateResultOut.killerDotOnMap = false;
      updateResultOut.stealthActive = k.stealthActive;
      updateResultOut.statusHint = k.statusHint;
      updateResultOut.flareBlind = k.flareBlindTimer > 0;
      updateResultOut.flareBlindTimer = k.flareBlindTimer;
      updateResultOut.justFlareStunned = k.justFlareStunned;
      updateResultOut.justHeardPanic = k.justHeardPanic;
      updateResultOut.justHeardStumble = k.justHeardStumble;
      return updateResultOut;
    }

    function writeVerts(outF32, offsetFloats) {
      if (k.state === 'BANISHED') return 0;
      const off = offsetFloats | 0;
      if (!outF32 || off < 0 || outF32.length < off + nI * STRIDE) return 0;

      const P = M.P, N = M.N, T = M.T, BI = M.BI, BW = M.BW, F = M.F;
      for (let v = 0; v < nV; v++) {
        const v2 = v * 2, v3 = v * 3;
        const b0 = BI[v2] * 12, w0 = BW[v2];
        const b1 = BI[v2 + 1] * 12, w1 = BW[v2 + 1];
        let m0, m1, m2, m3, m4, m5, m6, m7, m8, tx, ty, tz;
        if (w1 > 1e-4) {
          m0 = BONE_MATS[b0] * w0 + BONE_MATS[b1] * w1; m1 = BONE_MATS[b0 + 1] * w0 + BONE_MATS[b1 + 1] * w1; m2 = BONE_MATS[b0 + 2] * w0 + BONE_MATS[b1 + 2] * w1;
          m3 = BONE_MATS[b0 + 3] * w0 + BONE_MATS[b1 + 3] * w1; m4 = BONE_MATS[b0 + 4] * w0 + BONE_MATS[b1 + 4] * w1; m5 = BONE_MATS[b0 + 5] * w0 + BONE_MATS[b1 + 5] * w1;
          m6 = BONE_MATS[b0 + 6] * w0 + BONE_MATS[b1 + 6] * w1; m7 = BONE_MATS[b0 + 7] * w0 + BONE_MATS[b1 + 7] * w1; m8 = BONE_MATS[b0 + 8] * w0 + BONE_MATS[b1 + 8] * w1;
          tx = BONE_MATS[b0 + 9] * w0 + BONE_MATS[b1 + 9] * w1; ty = BONE_MATS[b0 + 10] * w0 + BONE_MATS[b1 + 10] * w1; tz = BONE_MATS[b0 + 11] * w0 + BONE_MATS[b1 + 11] * w1;
        } else {
          m0 = BONE_MATS[b0]; m1 = BONE_MATS[b0 + 1]; m2 = BONE_MATS[b0 + 2];
          m3 = BONE_MATS[b0 + 3]; m4 = BONE_MATS[b0 + 4]; m5 = BONE_MATS[b0 + 5];
          m6 = BONE_MATS[b0 + 6]; m7 = BONE_MATS[b0 + 7]; m8 = BONE_MATS[b0 + 8];
          tx = BONE_MATS[b0 + 9]; ty = BONE_MATS[b0 + 10]; tz = BONE_MATS[b0 + 11];
        }
        const px = P[v3], py = P[v3 + 1], pz = P[v3 + 2];
        skP[v3] = m0 * px + m1 * py + m2 * pz + tx;
        skP[v3 + 1] = m3 * px + m4 * py + m5 * pz + ty;
        skP[v3 + 2] = m6 * px + m7 * py + m8 * pz + tz;

        const nx0 = N[v3], ny0 = N[v3 + 1], nz0 = N[v3 + 2];
        let nx = m0 * nx0 + m1 * ny0 + m2 * nz0, ny = m3 * nx0 + m4 * ny0 + m5 * nz0, nz = m6 * nx0 + m7 * ny0 + m8 * nz0;
        const il = 1 / (Math.hypot(nx, ny, nz) || 1);
        nx *= il; ny *= il; nz *= il;
        skN[v3] = nx; skN[v3 + 1] = ny; skN[v3 + 2] = nz;

        const tx0 = T[v3], ty0 = T[v3 + 1], tz0 = T[v3 + 2];
        let ux = m0 * tx0 + m1 * ty0 + m2 * tz0, uy = m3 * tx0 + m4 * ty0 + m5 * tz0, uz = m6 * tx0 + m7 * ty0 + m8 * tz0;
        const d = ux * nx + uy * ny + uz * nz;
        ux -= nx * d; uy -= ny * d; uz -= nz * d;
        const tl = Math.hypot(ux, uy, uz) || 1;
        skT[v3] = ux / tl; skT[v3 + 1] = uy / tl; skT[v3 + 2] = uz / tl;
      }

      const eyePulse = k.state === 'CHASE' || k.state === 'DOOR_BASH' ? 1.30 : (k.state === 'STUN' ? 0.15 : 0.92);
      const lanPulse = k.state === 'STUN' ? 0.35 : (0.92 + 0.08 * Math.sin(k.animTime * 11.0));
      const inBldg = findBuildingAtPoint(k.x, k.y + 0.6, k.z);
      const intOff = inBldg ? getInteriorFlag() : 0;

      const A = M.A, I = M.I, TW = M.TW;
      let o = off;
      for (let i = 0; i < nI; i++) {
        const vi = I[i], v3 = vi * 3, a8 = vi * 8, flg = F[vi];
        outF32[o] = skP[v3]; outF32[o + 1] = skP[v3 + 1]; outF32[o + 2] = skP[v3 + 2];
        outF32[o + 3] = skN[v3]; outF32[o + 4] = skN[v3 + 1]; outF32[o + 5] = skN[v3 + 2];
        outF32[o + 6] = skT[v3]; outF32[o + 7] = skT[v3 + 1]; outF32[o + 8] = skT[v3 + 2];
        outF32[o + 9] = TW ? TW[vi] : 1.0;
        outF32[o + 10] = A[a8]; outF32[o + 11] = A[a8 + 1];
        outF32[o + 12] = A[a8 + 2] + intOff; outF32[o + 13] = A[a8 + 3];
        outF32[o + 14] = A[a8 + 4]; outF32[o + 15] = A[a8 + 5]; outF32[o + 16] = A[a8 + 6];
        outF32[o + 17] = flg === 1 ? A[a8 + 7] * lanPulse : (flg === 2 ? A[a8 + 7] * eyePulse : A[a8 + 7]);
        o += STRIDE;
      }

      // Ground-drag cleaver sparks + fierce CLEAVER_LUNGE / DOOR_BASH cobble spark shower (3D CCW spark pyramids)!
      const isLungeBurst = k.lungeTimer > 0;
      const isBashBurst = k.state === 'DOOR_BASH' && k.bashImpactCount > 0;
      const activeSparks = isLungeBurst ? SPARK_COUNT : (isBashBurst ? 18 : 14);
      if ((isLungeBurst || isBashBurst || (k.speed > 0.45 && k.state !== 'STUN')) && outF32.length >= o + activeSparks * 9 * STRIDE) {
        const sx = k.cleaverTipWorld[0], sy = Math.max(k.y + 0.03, k.cleaverTipWorld[1]), sz = k.cleaverTipWorld[2];
        const bx = -Math.sin(k.yaw), bz = Math.cos(k.yaw);
        const spread = isLungeBurst ? 1.15 : 0.58;
        const emBase = isLungeBurst ? 8.2 : 5.8;
        const writeSparkTri = (ax, ay, az, qx, qy, qz, rx, ry, rz, emVal) => {
          const e1x = qx - ax, e1y = qy - ay, e1z = qz - az;
          const e2x = rx - ax, e2y = ry - ay, e2z = rz - az;
          let nx = e1y * e2z - e1z * e2y;
          let ny = e1z * e2x - e1x * e2z;
          let nz = e1x * e2y - e1y * e2x;
          const nl = Math.hypot(nx, ny, nz);
          if (nl < 1e-11) return;
          nx /= nl; ny /= nl; nz /= nl;
          const tl = Math.hypot(e1x, e1y, e1z) || 1;
          const tx = e1x / tl, ty = e1y / tl, tz = e1z / tl;
          const pushV = (vx, vy, vz, u, v) => {
            outF32[o] = vx; outF32[o + 1] = vy; outF32[o + 2] = vz;
            outF32[o + 3] = nx; outF32[o + 4] = ny; outF32[o + 5] = nz;
            outF32[o + 6] = tx; outF32[o + 7] = ty; outF32[o + 8] = tz; outF32[o + 9] = 1;
            outF32[o + 10] = u; outF32[o + 11] = v; outF32[o + 12] = 5 + intOff; outF32[o + 13] = 1;
            outF32[o + 14] = 1.0; outF32[o + 15] = 0.52; outF32[o + 16] = 0.16; outF32[o + 17] = emVal;
            o += STRIDE;
          };
          pushV(ax, ay, az, 0.2, 0.2);
          pushV(qx, qy, qz, 0.8, 0.2);
          pushV(rx, ry, rz, 0.5, 0.9);
        };
        for (let si = 0; si < activeSparks; si++) {
          const ph = ((k.animTime * (isLungeBurst ? 6.8 : 4.2) + si * 0.17) % 1.0);
          if (ph > 0.96) continue;
          const ang = (si * 1.73 - 0.8) + Math.sin(k.animTime * 7.0 + si) * 0.35;
          const dirX = bx * Math.cos(ang) - bz * Math.sin(ang);
          const dirZ = bx * Math.sin(ang) + bz * Math.cos(ang);
          const px = sx + dirX * ph * spread;
          const py = sy + ph * (1.0 - ph) * (isLungeBurst ? 0.92 : 0.55);
          const pz = sz + dirZ * ph * spread;
          const szS = Math.max(0.004, (isLungeBurst ? 0.024 : 0.017) * (1.0 - ph));
          const em = emBase * (1.0 - ph);
          // 3 base vertices arranged CCW around +Y (seen from below/outward) + elevated streak apex -> 3 outward CCW faces!
          const b0x = px + szS,          b0y = py, b0z = pz;
          const b1x = px - szS * 0.5,    b1y = py, b1z = pz - szS * 0.866;
          const b2x = px - szS * 0.5,    b2y = py, b2z = pz + szS * 0.866;
          const apx = px + dirX * szS * 2.2, apy = py + szS * 2.1, apz = pz + dirZ * szS * 2.2;
          writeSparkTri(b0x, b0y, b0z, b1x, b1y, b1z, apx, apy, apz, em);
          writeSparkTri(b1x, b1y, b1z, b2x, b2y, b2z, apx, apy, apz, em);
          writeSparkTri(b2x, b2y, b2z, b0x, b0y, b0z, apx, apy, apz, em);
        }
      }

      return o - off;
    }

    function getLights(outArr) {
      const arr = Array.isArray(outArr) ? outArr : [];
      if (k.state === 'BANISHED') return arr;
      const pulse = k.state === 'STUN' ? 0.35 : (0.94 + 0.06 * Math.sin(k.animTime * 11.0));
      const rage = (k.state === 'CHASE' || k.state === 'DOOR_BASH') ? 1.22 : (k.state === 'SEARCH' ? 1.12 : 1.0);
      lightSlot.x = k.lanternWorld[0];
      lightSlot.y = k.lanternWorld[1];
      lightSlot.z = k.lanternWorld[2];
      lightSlot.r = 2.05 * pulse * rage;
      lightSlot.g = 0.32 * pulse;
      lightSlot.b = 0.12 * pulse;
      lightSlot.radius = k.state === 'STUN' ? 8.0 : (k.state === 'CHASE' ? 21.0 : 18.0);
      arr.push(lightSlot);
      return arr;
    }

    function getCones(outArr) {
      const arr = Array.isArray(outArr) ? outArr : [];
      if (k.state === 'BANISHED' || k.state === 'STUN') return arr;
      const cy = Math.sin(k.yaw + k.gazeYaw), cz = -Math.cos(k.yaw + k.gazeYaw);
      coneSlot.x = k.lanternWorld[0];
      coneSlot.y = k.lanternWorld[1] - 0.04;
      coneSlot.z = k.lanternWorld[2];
      coneSlot.dirX = cy * 0.985;
      coneSlot.dirY = k.state === 'SEARCH' ? -0.13 : -0.17;
      coneSlot.dirZ = cz * 0.985;
      coneSlot.height = k.state === 'CHASE' ? 18.5 : (k.state === 'SEARCH' ? 17.5 : 15.0);
      coneSlot.radius = k.state === 'CHASE' ? 4.5 : (k.state === 'SEARCH' ? 4.1 : 3.6);
      coneSlot.r = k.state === 'CHASE' ? 1.95 : 1.72;
      coneSlot.g = 0.24;
      coneSlot.b = 0.09;
      arr.push(coneSlot);
      return arr;
    }

    function isChasing() {
      return k.state === 'CHASE' || k.state === 'DOOR_BASH';
    }

    function isSearching() {
      return k.state === 'SEARCH';
    }

    function isLunging() {
      return k.lungeTimer > 0;
    }

    function isInjured() {
      return k.injured;
    }

    function getNavGraph() {
      return navGraph;
    }

    function getState() {
      return {
        state: k.state,
        mode: k.state,
        subState: k.subState,
        x: k.x,
        y: k.y,
        z: k.z,
        yaw: k.yaw,
        gazeYaw: k.gazeYaw,
        speed: k.speed,
        chapter: k.chapter,
        dist: k.lastDist,
        distToPlayer: k.lastDist,
        canSeePlayer: k.lastCanSeePlayer,
        heartbeatBpm: Math.round(k.heartbeatBpm),
        adrenaline: k.adrenaline,
        captured: k.captured,
        injured: k.injured,
        playerHits: k.playerHits,
        injuryHealProgress: k.injured ? clamp(k.injuryHealTimer / 12.0, 0, 1) : 0,
        lunging: k.lungeTimer > 0,
        lungeTimer: k.lungeTimer,
        searching: k.state === 'SEARCH',
        searchTimer: k.searchTimer,
        justLostPlayerInStealth: k.justLostPlayerInStealth,
        justOpenedDoor: k.justOpenedDoor,
        sightRange: k.sightRange,
        effectiveSightRange: k.effectiveSightRange,
        hearingRange: k.hearingRange,
        lastDetectReason: k.lastDetectReason,
        inDialogueProtected: k.inDialogueProtected,
        canAttack: k.canAttack,
        activeTris: Math.floor(nI / 3),
        killerDotOnMap: false,
        stealthActive: k.stealthActive,
        statusHint: k.statusHint,
        bloodFlash: k.bloodFlash,
        tinnitus: k.tinnitus,
        stunTimer: k.stunTimer,
        bashTimer: k.bashTimer,
        flareBlindTimer: k.flareBlindTimer,
        flareStunActive: k.flareStunActive,
        flareStunCount: k.flareStunCount,
        panicPingCount: k.panicPingCount,
        stumblePingCount: k.stumblePingCount,
        investigateTarget: k.investigateTarget ? k.investigateTarget.slice() : null
      };
    }

    // Zero-alloc position peek for per-frame consumers (world_interactions dread / flare logic)
    const peekOut = { state: 'PATROL', x: 0, y: 0, z: 0, yaw: 0, dist: 999, canSeePlayer: false, stunned: false };
    function peek() {
      peekOut.state = k.state;
      peekOut.x = k.x; peekOut.y = k.y; peekOut.z = k.z;
      peekOut.yaw = k.yaw;
      peekOut.dist = k.lastDist;
      peekOut.canSeePlayer = k.lastCanSeePlayer;
      peekOut.stunned = k.state === 'STUN';
      return peekOut;
    }

    resetForChapter(1);

    return {
      maxFloats,
      resetForChapter,
      banish,
      forceChase,
      notifyNoise,
      notifyFlare,
      notifyPanic,
      notifyStumble,
      flareStun,
      peek,
      stun,
      healInjury,
      setInjured,
      update,
      writeVerts,
      getLights,
      getCones,
      isChasing,
      isSearching,
      isLunging,
      isInjured,
      isInsideNpcSafeZone: isPointInNpcSafeZone,
      getNavGraph,
      getState
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);


