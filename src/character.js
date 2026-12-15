// ===== MODULE: character.js =====
/* =============================================================================
 * character.js — 《十一月的萧邦 · 夜曲》 protagonist
 * -----------------------------------------------------------------------------
 *  • Smooth procedural bind mesh (parametric lofts / lathes, analytic smooth
 *    normals, no seams) — long black wool overcoat, crimson scarf, fedora,
 *    leather gloves & boots, 6-sided wrought-iron glass lantern.
 *  • 21-bone procedural skeleton, CPU linear-blend skinning (≤3 influences).
 *  • World-anchored gait (stride = ground speed, zero foot sliding), heel/toe
 *    roll, 2-bone leg IK onto s.groundHeight(x,z) with slope alignment and
 *    automatic pelvis drop; arm swing, arm IK, door-push gesture.
 *  • Damped spherical pendulum lantern on its bail, Verlet overcoat skirt
 *    (25×7, open front, shape-matched) colliding with legs / arms / lantern /
 *    ground, Verlet scarf tails colliding with the torso.
 *
 *  API (board contract #32 item 7):
 *    const ch = NOCTURNE.createCharacter();
 *    ch.update(dt, s)  s = {x,y,z,yaw,speed,sprint,mode,firstPerson,indoor,
 *                           rainIntensity,wind:[x,z],groundHeight(x,z),
 *                           interact:null|{type:'door',t0to1,handTarget:[x,y,z]},
 *                           lanternOn,camPos,camYaw,camPitch,dYaw,fpReachScale,doorPush}
 *    ch.writeVerts(outF32, offsetFloats, forceFirstPerson) -> floatsWritten
 *                           (18-float verts, triangle list; 0 TP verts in FP mode)
 *    ch.getLanternLight() -> {x,y,z,r,g,b,radius}
 *    ch.radius = 0.32, ch.height = 1.85, ch.maxFloats = capacity needed
 *  Yaw: forward = (sin yaw, 0, -cos yaw), right = (cos yaw, 0, sin yaw).
 * ========================================================================== */
(function (root) {
  'use strict';
  const NS = (root.NOCTURNE = root.NOCTURNE || {});
  const STRIDE = 18;
  const TAU = Math.PI * 2;
  const PI = Math.PI;
  const INTERIOR_LAYER_FLAG = NS.INTERIOR_LAYER_FLAG || 32;
  const getInteriorFlag = () => (NS.INTERIOR_LAYER_FLAG || INTERIOR_LAYER_FLAG);

  // ---------------------------------------------------------------------------
  // Small math helpers
  // ---------------------------------------------------------------------------
  const clamp = (x, a, b) => (x < a ? a : (x > b ? b : x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const spow = (x, e) => (x < 0 ? -Math.pow(-x, e) : Math.pow(x, e));
  const wrapA = (a) => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; };
  const v3 = (x, y, z) => [x, y, z];
  const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const vsc = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const vlen = (a) => Math.hypot(a[0], a[1], a[2]);
  const vnorm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]; };
  const vlerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  // Catmull-Rom through table rows (uniform parameter), t in [0,1]
  function crRow(rows, t) {
    const n = rows.length - 1;
    const f = clamp(t, 0, 1) * n;
    let i = Math.floor(f); if (i >= n) i = n - 1;
    const u = f - i, u2 = u * u, u3 = u2 * u;
    const r0 = rows[Math.max(0, i - 1)], r1 = rows[i], r2 = rows[i + 1], r3 = rows[Math.min(n, i + 2)];
    const out = new Array(r1.length);
    for (let k = 0; k < r1.length; k++) {
      out[k] = 0.5 * (2 * r1[k] + (-r0[k] + r2[k]) * u + (2 * r0[k] - 5 * r1[k] + 4 * r2[k] - r3[k]) * u2 +
        (-r0[k] + 3 * r1[k] - 3 * r2[k] + r3[k]) * u3);
    }
    return out;
  }
  // Piecewise-linear lookup in [[s, val...], ...] sorted by s
  function linTab(tab, s, k) {
    if (s <= tab[0][0]) return tab[0][k];
    for (let i = 0; i < tab.length - 1; i++) {
      if (s <= tab[i + 1][0]) {
        const t = (s - tab[i][0]) / (tab[i + 1][0] - tab[i][0]);
        const e = t * t * (3 - 2 * t) * 0.5 + t * 0.5; // softened
        return lerp(tab[i][k], tab[i + 1][k], e);
      }
    }
    return tab[tab.length - 1][k];
  }

  // 3×3 row-major matrices (Float64Array(9))
  function m3I() { return new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]); }
  function m3Cols(x, y, z) { return new Float64Array([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]); }
  function m3Mul(a, b) {
    const o = new Float64Array(9);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
    }
    return o;
  }
  function m3MulT(a, b) { // a * b^T
    const o = new Float64Array(9);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      o[r * 3 + c] = a[r * 3] * b[c * 3] + a[r * 3 + 1] * b[c * 3 + 1] + a[r * 3 + 2] * b[c * 3 + 2];
    }
    return o;
  }
  function m3V(m, v) { return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]; }
  function m3TV(m, v) { return [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]]; }
  function m3Col(m, c) { return [m[c], m[3 + c], m[6 + c]]; }
  function rotX(a) { const c = Math.cos(a), s = Math.sin(a); return new Float64Array([1, 0, 0, 0, c, -s, 0, s, c]); }
  function rotY(a) { const c = Math.cos(a), s = Math.sin(a); return new Float64Array([c, 0, s, 0, 1, 0, -s, 0, c]); }
  function rotZ(a) { const c = Math.cos(a), s = Math.sin(a); return new Float64Array([c, -s, 0, s, c, 0, 0, 0, 1]); }
  function rotAxis(ax, a) {
    const [x, y, z] = vnorm(ax); const c = Math.cos(a), s = Math.sin(a), t = 1 - c;
    return new Float64Array([t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]);
  }
  // Frame whose +Y = yDir and +Z ≈ zHint (right-handed, X = Y × Z)
  function frameYZ(yDir, zHint) {
    const y = vnorm(yDir);
    let z = vsub(zHint, vsc(y, vdot(zHint, y)));
    if (vlen(z) < 1e-6) { z = Math.abs(y[2]) < 0.9 ? vsub([0, 0, 1], vsc(y, y[2])) : vsub([1, 0, 0], vsc(y, y[0])); }
    z = vnorm(z);
    const x = vcross(y, z);
    return m3Cols(x, y, z);
  }
  // Frame from hinge X axis and +Y direction
  function frameXY(xAxis, yDir) {
    const y = vnorm(yDir);
    let z = vcross(xAxis, y);
    if (vlen(z) < 1e-6) z = Math.abs(y[2]) < 0.9 ? vcross([1, 0, 0], y) : vcross([0, 1, 0], y);
    z = vnorm(z);
    const x = vcross(y, z);
    return m3Cols(x, y, z);
  }
  function m3Orthonormalize(m) { return frameYZ(m3Col(m, 1), m3Col(m, 2)); }
  function m3Lerp(a, b, t) { const o = new Float64Array(9); for (let i = 0; i < 9; i++) o[i] = a[i] + (b[i] - a[i]) * t; return m3Orthonormalize(o); }

  // Distance from point to segment, closest point param
  function segClosest(px, py, pz, a, b, out) {
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const l2 = abx * abx + aby * aby + abz * abz;
    let t = l2 > 1e-12 ? ((px - a[0]) * abx + (py - a[1]) * aby + (pz - a[2]) * abz) / l2 : 0;
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    out[0] = a[0] + abx * t; out[1] = a[1] + aby * t; out[2] = a[2] + abz * t;
    return t;
  }
  function segClosestXYZ(px, py, pz, ax, ay, az, bx, by, bz, out) {
    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const l2 = abx * abx + aby * aby + abz * abz;
    let t = l2 > 1e-12 ? ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / l2 : 0;
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    out[0] = ax + abx * t; out[1] = ay + aby * t; out[2] = az + abz * t;
    return t;
  }

  // Zero-allocation out-parameter math helpers for steady runtime loop
  const _fy = new Float64Array(3), _fz = new Float64Array(3), _fx = new Float64Array(3), _mTmp = new Float64Array(9);
  function vset(out, x, y, z) { out[0] = x; out[1] = y; out[2] = z; return out; }
  function vcopy(out, a) { out[0] = a[0]; out[1] = a[1]; out[2] = a[2]; return out; }
  function vaddTo(a, b, out) { out[0] = a[0] + b[0]; out[1] = a[1] + b[1]; out[2] = a[2] + b[2]; return out; }
  function vsubTo(a, b, out) { out[0] = a[0] - b[0]; out[1] = a[1] - b[1]; out[2] = a[2] - b[2]; return out; }
  function vscTo(a, s, out) { out[0] = a[0] * s; out[1] = a[1] * s; out[2] = a[2] * s; return out; }
  function vcrossTo(a, b, out) {
    const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0];
    out[0] = x; out[1] = y; out[2] = z; return out;
  }
  function vnormTo(a, out) {
    const ax = a[0], ay = a[1], az = a[2];
    const l = Math.sqrt(ax * ax + ay * ay + az * az);
    if (l > 1e-12) { const il = 1 / l; out[0] = ax * il; out[1] = ay * il; out[2] = az * il; }
    else { out[0] = 0; out[1] = 1; out[2] = 0; }
    return out;
  }
  function vlerpTo(a, b, t, out) {
    out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t;
    return out;
  }
  function m3SetI(out) { out[0] = 1; out[1] = 0; out[2] = 0; out[3] = 0; out[4] = 1; out[5] = 0; out[6] = 0; out[7] = 0; out[8] = 1; return out; }
  function m3Copy(out, a) { for (let i = 0; i < 9; i++) out[i] = a[i]; return out; }
  function m3SetCols(x, y, z, out) {
    out[0] = x[0]; out[1] = y[0]; out[2] = z[0];
    out[3] = x[1]; out[4] = y[1]; out[5] = z[1];
    out[6] = x[2]; out[7] = y[2]; out[8] = z[2];
    return out;
  }
  function m3MulTo(a, b, out) {
    const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8];
    const b0 = b[0], b1 = b[1], b2 = b[2], b3 = b[3], b4 = b[4], b5 = b[5], b6 = b[6], b7 = b[7], b8 = b[8];
    out[0] = a0 * b0 + a1 * b3 + a2 * b6; out[1] = a0 * b1 + a1 * b4 + a2 * b7; out[2] = a0 * b2 + a1 * b5 + a2 * b8;
    out[3] = a3 * b0 + a4 * b3 + a5 * b6; out[4] = a3 * b1 + a4 * b4 + a5 * b7; out[5] = a3 * b2 + a4 * b5 + a5 * b8;
    out[6] = a6 * b0 + a7 * b3 + a8 * b6; out[7] = a6 * b1 + a7 * b4 + a8 * b7; out[8] = a6 * b2 + a7 * b5 + a8 * b8;
    return out;
  }
  function m3MulTTo(a, b, out) {
    const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8];
    const b0 = b[0], b1 = b[1], b2 = b[2], b3 = b[3], b4 = b[4], b5 = b[5], b6 = b[6], b7 = b[7], b8 = b[8];
    out[0] = a0 * b0 + a1 * b1 + a2 * b2; out[1] = a0 * b3 + a1 * b4 + a2 * b5; out[2] = a0 * b6 + a1 * b7 + a2 * b8;
    out[3] = a3 * b0 + a4 * b1 + a5 * b2; out[4] = a3 * b3 + a4 * b4 + a5 * b5; out[5] = a3 * b6 + a4 * b7 + a5 * b8;
    out[6] = a6 * b0 + a7 * b1 + a8 * b2; out[7] = a6 * b3 + a7 * b4 + a8 * b5; out[8] = a6 * b6 + a7 * b7 + a8 * b8;
    return out;
  }
  function m3VTo(m, v, out) {
    const x = v[0], y = v[1], z = v[2];
    out[0] = m[0] * x + m[1] * y + m[2] * z;
    out[1] = m[3] * x + m[4] * y + m[5] * z;
    out[2] = m[6] * x + m[7] * y + m[8] * z;
    return out;
  }
  function m3ColTo(m, c, out) { out[0] = m[c]; out[1] = m[3 + c]; out[2] = m[6 + c]; return out; }
  function rotXTo(a, out) {
    const c = Math.cos(a), s = Math.sin(a);
    out[0] = 1; out[1] = 0; out[2] = 0; out[3] = 0; out[4] = c; out[5] = -s; out[6] = 0; out[7] = s; out[8] = c;
    return out;
  }
  function rotYTo(a, out) {
    const c = Math.cos(a), s = Math.sin(a);
    out[0] = c; out[1] = 0; out[2] = s; out[3] = 0; out[4] = 1; out[5] = 0; out[6] = -s; out[7] = 0; out[8] = c;
    return out;
  }
  function rotZTo(a, out) {
    const c = Math.cos(a), s = Math.sin(a);
    out[0] = c; out[1] = -s; out[2] = 0; out[3] = s; out[4] = c; out[5] = 0; out[6] = 0; out[7] = 0; out[8] = 1;
    return out;
  }
  function frameYZTo(yDir, zHint, out) {
    vnormTo(yDir, _fy);
    const d = zHint[0] * _fy[0] + zHint[1] * _fy[1] + zHint[2] * _fy[2];
    _fz[0] = zHint[0] - _fy[0] * d; _fz[1] = zHint[1] - _fy[1] * d; _fz[2] = zHint[2] - _fy[2] * d;
    if (_fz[0] * _fz[0] + _fz[1] * _fz[1] + _fz[2] * _fz[2] < 1e-12) {
      if (Math.abs(_fy[2]) < 0.9) { _fz[0] = -_fy[0] * _fy[2]; _fz[1] = -_fy[1] * _fy[2]; _fz[2] = 1 - _fy[2] * _fy[2]; }
      else { _fz[0] = 1 - _fy[0] * _fy[0]; _fz[1] = -_fy[1] * _fy[0]; _fz[2] = -_fy[2] * _fy[0]; }
    }
    vnormTo(_fz, _fz);
    vcrossTo(_fy, _fz, _fx);
    return m3SetCols(_fx, _fy, _fz, out);
  }
  function frameXYTo(xAxis, yDir, out) {
    vnormTo(yDir, _fy);
    vcrossTo(xAxis, _fy, _fz);
    if (_fz[0] * _fz[0] + _fz[1] * _fz[1] + _fz[2] * _fz[2] < 1e-12) {
      if (Math.abs(_fy[2]) < 0.9) { _fz[0] = 0; _fz[1] = -_fy[2]; _fz[2] = _fy[1]; }
      else { _fz[0] = _fy[2]; _fz[1] = 0; _fz[2] = -_fy[0]; }
    }
    vnormTo(_fz, _fz);
    vcrossTo(_fy, _fz, _fx);
    return m3SetCols(_fx, _fy, _fz, out);
  }
  function m3LerpTo(a, b, t, out) {
    for (let i = 0; i < 9; i++) _mTmp[i] = a[i] + (b[i] - a[i]) * t;
    _fy[0] = _mTmp[1]; _fy[1] = _mTmp[4]; _fy[2] = _mTmp[7];
    _fz[0] = _mTmp[2]; _fz[1] = _mTmp[5]; _fz[2] = _mTmp[8];
    return frameYZTo(_fy, _fz, out);
  }

  // ---------------------------------------------------------------------------
  // Skeleton definition (model space: +X right, +Y up, +Z forward, feet at y=0)
  // ---------------------------------------------------------------------------
  const B = {
    pelvis: 0, spine1: 1, spine2: 2, chest: 3, neck: 4, head: 5,
    clavL: 6, uarmL: 7, farmL: 8, handL: 9, clavR: 10, uarmR: 11, farmR: 12, handR: 13,
    thighL: 14, shinL: 15, footL: 16, thighR: 17, shinR: 18, footR: 19, lantern: 20
  };
  const NB = 21;
  const J = {
    pelvis: [0, 0.98, 0], spine1: [0, 1.07, -0.005], spine2: [0, 1.20, -0.01], chest: [0, 1.33, -0.005],
    neck: [0, 1.49, 0.0], head: [0, 1.585, 0.012]
  };
  function sideJ(s) {
    return {
      clav: [s * 0.025, 1.455, 0.0], sh: [s * 0.185, 1.455, -0.012], el: [s * 0.214, 1.160, -0.022],
      wr: [s * 0.232, 0.902, 0.0], tip: [s * 0.240, 0.715, 0.010],
      hip: [s * 0.095, 0.93, 0.0], knee: [s * 0.102, 0.502, 0.012], ankle: [s * 0.105, 0.085, -0.012]
    };
  }
  const JL = sideJ(-1), JR = sideJ(1);
  const L_THIGH = vlen(vsub(JR.knee, JR.hip)), L_SHIN = vlen(vsub(JR.ankle, JR.knee));
  const L_UARM = vlen(vsub(JR.el, JR.sh)), L_FARM = vlen(vsub(JR.wr, JR.el));
  const ANKLE_H = 0.085;
  // Foot contact points relative to ankle (foot frame)
  const F_SOLE = [0, -ANKLE_H, 0], F_HEEL = [0, -ANKLE_H, -0.062], F_BALL = [0, -ANKLE_H + 0.004, 0.172], F_TOE = [0, -ANKLE_H + 0.007, 0.205];

  function armHint(side) { return [-side * 0.3, 0, 1]; }   // forward-ish (inverse of elbow pole)
  function makeBind() {
    const pos = new Array(NB), rot = new Array(NB);
    const I = m3I();
    pos[B.pelvis] = J.pelvis; pos[B.spine1] = J.spine1; pos[B.spine2] = J.spine2; pos[B.chest] = J.chest;
    pos[B.neck] = J.neck; pos[B.head] = J.head;
    for (const b of [B.pelvis, B.spine1, B.spine2, B.chest, B.neck, B.head]) rot[b] = I;
    const sides = [[-1, JL, B.clavL, B.uarmL, B.farmL, B.handL, B.thighL, B.shinL, B.footL],
                   [1, JR, B.clavR, B.uarmR, B.farmR, B.handR, B.thighR, B.shinR, B.footR]];
    for (const [s, j, bc, bu, bf, bh, bt, bs, bft] of sides) {
      pos[bc] = j.clav; rot[bc] = I;
      pos[bu] = j.sh; rot[bu] = frameYZ(vsub(j.sh, j.el), armHint(s));
      pos[bf] = j.el; rot[bf] = frameXY(m3Col(rot[bu], 0), vsub(j.el, j.wr));
      pos[bh] = j.wr; rot[bh] = rot[bf];
      pos[bt] = j.hip; rot[bt] = frameYZ(vsub(j.hip, j.knee), [0, 0, 1]);
      pos[bs] = j.knee; rot[bs] = frameXY(m3Col(rot[bt], 0), vsub(j.knee, j.ankle));
      pos[bft] = j.ankle; rot[bft] = I;
    }
    // Lantern grip: centre of the curled right fist
    const gripLocal = [-0.006, -0.088, 0.004];
    pos[B.lantern] = vadd(pos[B.handR], m3V(rot[B.handR], gripLocal));
    rot[B.lantern] = I;
    return { pos, rot, gripLocal };
  }
  const BIND = makeBind();
  const BIND_GRIP_POS = new Float64Array(vadd(BIND.pos[B.handR], m3V(BIND.rot[B.handR], BIND.gripLocal)));
  const BIND_FLAME_POS = new Float64Array(vadd(BIND.pos[B.lantern], [0, -0.20, 0]));
  const FOOT_PTS = [F_HEEL, F_BALL, F_TOE];
  const LANTERN_CAPS = new Int32Array([2, 3, 4]);
  const SCARF_BONES = new Int32Array([B.chest, B.spine2, B.spine1, B.pelvis]);
  const SCARF_ARM_CAPS = new Int32Array([11, 12, 5, 6]);
  const BODY_CAPS = new Int32Array([0, 1, 2, 3, 4, 9, 10]);
  const SIDE_DESC = [
    {
      side: -1, j: JL, bc: B.clavL, bu: B.uarmL, bf: B.farmL, bh: B.handL, bt: B.thighL, bs: B.shinL, bft: B.footL,
      dHip: new Float64Array(vsub(JL.hip, J.pelvis)), dSh: new Float64Array(vsub(JL.sh, JL.clav))
    },
    {
      side: 1, j: JR, bc: B.clavR, bu: B.uarmR, bf: B.farmR, bh: B.handR, bt: B.thighR, bs: B.shinR, bft: B.footR,
      dHip: new Float64Array(vsub(JR.hip, J.pelvis)), dSh: new Float64Array(vsub(JR.sh, JR.clav))
    }
  ];
  const BIND_DELTAS = {
    spine1: new Float64Array(vsub(BIND.pos[B.spine1], BIND.pos[B.pelvis])),
    spine2: new Float64Array(vsub(BIND.pos[B.spine2], BIND.pos[B.spine1])),
    chest: new Float64Array(vsub(BIND.pos[B.chest], BIND.pos[B.spine2])),
    neck: new Float64Array(vsub(BIND.pos[B.neck], BIND.pos[B.chest])),
    head: new Float64Array(vsub(BIND.pos[B.head], BIND.pos[B.neck])),
    clavL: new Float64Array(vsub(BIND.pos[B.clavL], BIND.pos[B.chest])),
    clavR: new Float64Array(vsub(BIND.pos[B.clavR], BIND.pos[B.chest]))
  };
  const HAND_GRIP_LOCAL_NEG = new Float64Array([0, -0.09, 0]);
  const FOOT_CAP_A = new Float64Array([0, -0.025, -0.035]);
  const FOOT_CAP_B = new Float64Array([0, -0.045, 0.165]);
  const PELVIS_DOWN_OFF = new Float64Array([0, -0.20, -0.01]);
  const KNEE_SIDE_L = new Float64Array([-0.12, 0, 0]);
  const KNEE_SIDE_R = new Float64Array([0.12, 0, 0]);
  const ARM_POLE_R = new Float64Array([0.45, -0.05, -1]);
  const ARM_POLE_L = new Float64Array([-0.30, -0.05, -1]);
  const ARM_IDLE_L0 = new Float64Array([-0.044, -0.488, 0.095]);
  const ARM_IDLE_L1 = new Float64Array([-0.068, -0.390, 0.075]);
  const ARM_IDLE_R0 = new Float64Array([0.146, -0.432, 0.168]);
  const ARM_IDLE_R1 = new Float64Array([0.175, -0.388, 0.182]);

  // ---------------------------------------------------------------------------
  // Torso profile (shared by mesh + scarf collider): [y, a, b, zc, n]
  // ---------------------------------------------------------------------------
  const TORSO = [
    [1.012, 0.168, 0.119, 0.000, 2.3],
    [1.070, 0.171, 0.121, 0.000, 2.3],
    [1.150, 0.181, 0.125, 0.004, 2.4],
    [1.240, 0.197, 0.131, 0.010, 2.5],
    [1.330, 0.211, 0.134, 0.012, 2.6],
    [1.400, 0.226, 0.128, 0.008, 2.7],
    [1.445, 0.236, 0.120, 0.000, 2.8],
    [1.478, 0.212, 0.106, -0.004, 2.6],
    [1.502, 0.150, 0.091, -0.006, 2.3],
    [1.520, 0.106, 0.081, -0.004, 2.1],
    [1.533, 0.078, 0.073, 0.000, 2.0]
  ];
  // Precomputed y→(a,b,zc,n) lookup for runtime collision
  const TORSO_LUT_N = 96, TORSO_Y0 = 1.012, TORSO_Y1 = 1.533;
  const TORSO_LUT = new Float64Array(TORSO_LUT_N * 4);
  (function () {
    // sample densely along t, then resample by y
    const samples = [];
    for (let i = 0; i <= 400; i++) samples.push(crRow(TORSO, i / 400));
    let k = 0;
    for (let i = 0; i < TORSO_LUT_N; i++) {
      const y = TORSO_Y0 + (TORSO_Y1 - TORSO_Y0) * i / (TORSO_LUT_N - 1);
      while (k < samples.length - 2 && samples[k + 1][0] < y) k++;
      const s0 = samples[k], s1 = samples[k + 1];
      const t = clamp((y - s0[0]) / Math.max(1e-9, s1[0] - s0[0]), 0, 1);
      for (let c = 0; c < 4; c++) TORSO_LUT[i * 4 + c] = lerp(s0[c + 1], s1[c + 1], t);
    }
  })();
  function torsoAt(y, out) {
    const f = clamp((y - TORSO_Y0) / (TORSO_Y1 - TORSO_Y0), 0, 1) * (TORSO_LUT_N - 1);
    const i = Math.min(TORSO_LUT_N - 2, Math.floor(f)), t = f - i;
    for (let c = 0; c < 4; c++) out[c] = lerp(TORSO_LUT[i * 4 + c], TORSO_LUT[(i + 1) * 4 + c], t);
    return out;
  }

  // ---------------------------------------------------------------------------
  // Materials (layer, tint rgb). Upgraded to 24-layer PBR:
  // 21 skin/face, 22 hair/raven plumage, 23 stitched leather/ivory mask,
  // 4 iron/ebony, 5 glass/flame, 7 wool/velvet, 11 brass, 15 wax/linen/rose.
  // ---------------------------------------------------------------------------
  const MAT = {
    coat: [7, 0.48, 0.51, 0.58], coatWetCrown: [7, 0.62, 0.66, 0.76], coatDeep: [7, 0.28, 0.30, 0.35],
    fpCoat: [7, 0.36, 0.38, 0.44], fpCoatRidge: [7, 0.50, 0.54, 0.63], fpCoatDeep: [7, 0.22, 0.24, 0.29],
    lining: [7, 0.40, 0.15, 0.17], scarf: [7, 0.72, 0.15, 0.18],
    hat: [7, 0.42, 0.44, 0.50], hatCrownWet: [7, 0.55, 0.58, 0.67], band: [23, 0.16, 0.09, 0.12], hair: [22, 0.25, 0.21, 0.20],
    trousers: [7, 0.40, 0.41, 0.48], skin: [21, 0.52, 0.37, 0.28],
    glove: [23, 0.16, 0.13, 0.11], gloveSheen: [23, 0.24, 0.20, 0.18], gloveCrease: [23, 0.09, 0.07, 0.07],
    boot: [23, 0.15, 0.15, 0.17], sole: [23, 0.10, 0.08, 0.08], button: [4, 1.15, 0.96, 0.84],
    iron: [4, 0.42, 0.44, 0.48], brass: [11, 0.84, 0.69, 0.46], glass: [5, 0.92, 0.66, 0.30],
    lanIron: [4, 0.20, 0.22, 0.25], lanIronSoot: [4, 0.09, 0.09, 0.11],
    lanBrass: [11, 0.56, 0.43, 0.24], lanBrassBevel: [11, 1.04, 0.84, 0.50], lanBrassSoot: [11, 0.18, 0.14, 0.09],
    lanBrassInner: [11, 0.94, 0.74, 0.40],
    lanGlass: [4, 0.08, 0.10, 0.13], lanGlassRim: [4, 0.11, 0.15, 0.20], lanGlassSoot: [4, 0.04, 0.05, 0.07],
    wax: [15, 0.72, 0.64, 0.50], waxMolten: [15, 0.94, 0.76, 0.48], wickEmber: [5, 1.0, 0.34, 0.06], flame: [5, 1.0, 0.68, 0.22],
    sclera: [21, 0.54, 0.50, 0.46], iris: [22, 0.20, 0.13, 0.08], pupil: [22, 0.03, 0.03, 0.04],
    lash: [22, 0.06, 0.05, 0.05], corneaSpec: [5, 0.94, 0.90, 0.82],
    cuffLinen: [15, 0.47, 0.44, 0.39], waterBead: [5, 0.16, 0.22, 0.32], onyx: [4, 0.07, 0.07, 0.09],
    whiteRose: [15, 0.98, 0.96, 0.92], whiteRoseInner: [15, 0.94, 0.90, 0.84],
    roseLeaf: [7, 0.14, 0.26, 0.16], silverPin: [11, 0.88, 0.90, 0.96],
    wood: [6, 0.44, 0.28, 0.17], bottleGlass: [5, 0.10, 0.28, 0.16], vialLiquid: [5, 0.18, 0.62, 0.38],
    parchment: [15, 0.90, 0.84, 0.70], espressoDark: [4, 0.14, 0.08, 0.05], umbrellaCloth: [7, 0.16, 0.17, 0.21],
    shutter: [4, 0.14, 0.12, 0.11], shutterTrim: [11, 0.48, 0.39, 0.25]
  };
  function lerpMat(m0, m1, t) {
    const k = clamp(t, 0, 1);
    return [m0[0], lerp(m0[1], m1[1], k), lerp(m0[2], m1[2], k), lerp(m0[3], m1[3], k)];
  }

  // ---------------------------------------------------------------------------
  // Bind mesh builder (indexed; expanded to a triangle list at write time)
  // ---------------------------------------------------------------------------
  function MeshBuilder() {
    this.P = []; this.N = []; this.T = []; this.TW = []; this.A = []; this.BI = []; this.BW = []; this.F = []; this.I = [];
    this.n = 0;
  }
  MeshBuilder.prototype.vert = function (p, n, t, u, v, mat, ao, em, weights, flag, tw) {
    this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]); this.T.push(t[0], t[1], t[2]);
    this.TW.push(tw === -1 ? -1 : 1);
    this.A.push(u, v, mat[0], ao, mat[1], mat[2], mat[3], em);
    // ≤3 influences, normalised
    const ws = weights.filter((w) => w[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 3);
    let sum = 0; for (const w of ws) sum += w[1];
    for (let k = 0; k < 3; k++) {
      if (k < ws.length) { this.BI.push(ws[k][0]); this.BW.push(ws[k][1] / sum); }
      else { this.BI.push(ws[0][0]); this.BW.push(0); }
    }
    this.F.push(flag || 0);
    return this.n++;
  };
  function linspace(a, b, n) { const o = []; for (let i = 0; i <= n; i++) o.push(a + (b - a) * i / n); return o; }

  // Parametric surface p = fn(u,v). Normals from analytic central differences
  // (seam-free because fn is periodic in u), auto-oriented outward.
  MeshBuilder.prototype.surface = function (fn, o) {
    const us = o.uSamples || linspace(o.u0 !== undefined ? o.u0 : 0, o.u1 !== undefined ? o.u1 : 1, o.nu);
    const vs = o.vSamples || linspace(o.v0 !== undefined ? o.v0 : 0, o.v1 !== undefined ? o.v1 : 1, o.nv);
    const wrapV = !!o.wrapV;
    const vMin = vs[0], vMax = vs[vs.length - 1];
    const h = 1e-4;
    const normalAt = (u, v) => {
      let vv = v;
      for (let att = 0; att < 6; att++) {
        const pu1 = fn(u + h, vv), pu0 = fn(u - h, vv);
        let va = vv - h, vb = vv + h;
        if (!wrapV) { if (va < vMin) va = vMin; if (vb > vMax) vb = vMax; }
        const pv1 = fn(u, vb), pv0 = fn(u, va);
        const du = vsub(pu1, pu0), dv = vsub(pv1, pv0);
        const n = vcross(du, dv);
        const ld = vlen(du), lv = vlen(dv), ln = vlen(n);
        if (ld > 1e-9 && lv > 1e-9 && ln > 1e-6 * ld * lv) return { n: vsc(n, 1 / ln), t: vsc(du, 1 / ld) };
        const mid = 0.5 * (vMin + vMax);
        vv = vv + (mid - vv) * 0.015 * (att + 1);
      }
      return { n: [0, 1, 0], t: [1, 0, 0] };
    };
    // orientation
    let sign = 1;
    if (o.outAt) {
      const r = normalAt(o.outAt[0], o.outAt[1]);
      sign = vdot(r.n, o.outAt[2]) >= 0 ? 1 : -1;
    } else if (wrapV) {
      const u = us[0] + 0.137 * (us[us.length - 1] - us[0]);
      let c = [0, 0, 0]; for (let k = 0; k < 16; k++) c = vadd(c, fn(u, vMin + (vMax - vMin) * k / 16));
      c = vsc(c, 1 / 16);
      const vt = vMin + 0.31 * (vMax - vMin);
      sign = vdot(normalAt(u, vt).n, vsub(fn(u, vt), c)) >= 0 ? 1 : -1;
    } else {
      const v = 0.5 * (vMin + vMax);
      let c = [0, 0, 0]; for (let k = 0; k < 16; k++) c = vadd(c, fn(k / 16, v));
      c = vsc(c, 1 / 16);
      const u = us[0] + 0.37 * (us[us.length - 1] - us[0]);
      sign = vdot(normalAt(u, v).n, vsub(fn(u, v), c)) >= 0 ? 1 : -1;
    }
    if (o.flip) sign = -sign;
    const nc = us.length, base = this.n;
    const su = o.uvScale ? o.uvScale[0] : 1, sv = o.uvScale ? o.uvScale[1] : 1;
    const u0 = us[0], uS = us[nc - 1] - u0 || 1, v0 = vs[0], vS = vs[vs.length - 1] - v0 || 1;
    for (let j = 0; j < vs.length; j++) {
      for (let i = 0; i < nc; i++) {
        const u = us[i], v = vs[j];
        const p = fn(u, v);
        const r = normalAt(u, v);
        const n = vsc(r.n, sign);
        const mat = typeof o.mat === 'function' ? o.mat(u, v, p) : o.mat;
        const ao = typeof o.ao === 'function' ? o.ao(u, v, p) : (o.ao !== undefined ? o.ao : 1);
        let tu, tv;
        if (o.uvFn) { const uvOut = o.uvFn(u, v, p); tu = uvOut[0]; tv = uvOut[1]; }
        else { tu = (u - u0) / uS * su; tv = (v - v0) / vS * sv; }
        this.vert(p, n, r.t, tu, tv, mat, ao, o.em || 0, o.weights(u, v, p), o.flag);
      }
    }
    const P = this.P, Nm = this.N, Tm = this.T;
    // Unify collapsed pole rings (e.g. dome caps, hat crowns, button/bead poles where r -> 0)
    // so pole cap triangles never carry opposite radial normals that interpolate through (0,0,0) -> NaN on Safari Metal.
    if (!wrapV && vs.length >= 2 && nc >= 3) {
      for (const jPole of [0, vs.length - 1]) {
        const rowStart = base + jPole * nc;
        let cxP = 0, cyP = 0, czP = 0;
        for (let i = 0; i < nc; i++) {
          const p3 = (rowStart + i) * 3;
          cxP += P[p3]; cyP += P[p3 + 1]; czP += P[p3 + 2];
        }
        cxP /= nc; cyP /= nc; czP /= nc;
        let maxR2 = 0;
        for (let i = 0; i < nc; i++) {
          const p3 = (rowStart + i) * 3;
          const dx = P[p3] - cxP, dy = P[p3 + 1] - cyP, dz = P[p3 + 2] - czP;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > maxR2) maxR2 = d2;
        }
        if (maxR2 < 2.25e-6) {
          let snx = 0, sny = 0, snz = 0;
          for (let i = 0; i < nc; i++) {
            const p3 = (rowStart + i) * 3;
            snx += Nm[p3]; sny += Nm[p3 + 1]; snz += Nm[p3 + 2];
          }
          let sl = Math.hypot(snx, sny, snz);
          if (sl < 1e-4) {
            const jAdj = jPole === 0 ? 1 : (vs.length - 2);
            const adjStart = base + jAdj * nc;
            let ax = 0, ay = 0, az = 0;
            for (let i = 0; i < nc; i++) {
              const p3 = (adjStart + i) * 3;
              ax += P[p3]; ay += P[p3 + 1]; az += P[p3 + 2];
            }
            snx = cxP - ax / nc; sny = cyP - ay / nc; snz = czP - az / nc;
            sl = Math.hypot(snx, sny, snz);
          }
          if (sl > 1e-6) {
            snx /= sl; sny /= sl; snz /= sl;
          } else {
            snx = 0; sny = 1; snz = 0;
          }
          let tx = Math.abs(sny) < 0.9 ? snz : 1;
          let ty = 0;
          let tz = Math.abs(sny) < 0.9 ? -snx : 0;
          const tl = Math.hypot(tx, ty, tz) || 1;
          tx /= tl; ty /= tl; tz /= tl;
          for (let i = 0; i < nc; i++) {
            const p3 = (rowStart + i) * 3;
            Nm[p3] = snx; Nm[p3 + 1] = sny; Nm[p3 + 2] = snz;
            Tm[p3] = tx; Tm[p3 + 1] = ty; Tm[p3 + 2] = tz;
          }
        }
      }
    }
    const pushModelTri = (a, b, c) => {
      const a3 = a * 3, b3 = b * 3, c3 = c * 3;
      const e1x = P[b3] - P[a3], e1y = P[b3 + 1] - P[a3 + 1], e1z = P[b3 + 2] - P[a3 + 2];
      const e2x = P[c3] - P[a3], e2y = P[c3 + 1] - P[a3 + 1], e2z = P[c3 + 2] - P[a3 + 2];
      const gx = e1y * e2z - e1z * e2y, gy = e1z * e2x - e1x * e2z, gz = e1x * e2y - e1y * e2x;
      if (Math.hypot(gx, gy, gz) <= 1e-8) return;
      // Model->world transform Mw flips handedness (det(Mw) = -1), so require
      // dot(modelCross, modelNAvg) < 0 here => dot(worldCross, worldNAvg) > 0 (CCW outward)
      const nx = Nm[a3] + Nm[b3] + Nm[c3], ny = Nm[a3 + 1] + Nm[b3 + 1] + Nm[c3 + 1], nz = Nm[a3 + 2] + Nm[b3 + 2] + Nm[c3 + 2];
      if (gx * nx + gy * ny + gz * nz > 0) this.I.push(a, c, b);
      else this.I.push(a, b, c);
    };
    for (let j = 0; j < vs.length - 1; j++) {
      for (let i = 0; i < nc - 1; i++) {
        const a = base + j * nc + i, b = a + 1, c = a + nc + 1, d = a + nc;
        pushModelTri(a, b, c);
        pushModelTri(a, c, d);
      }
    }
  };

  // ---------------------------------------------------------------------------
  // Weight helpers
  // ---------------------------------------------------------------------------
  function spineW(y, x) {
    const K = [[1.03, B.pelvis], [1.12, B.spine1], [1.24, B.spine2], [1.36, B.chest]];
    let w;
    if (y <= K[0][0]) w = [[B.pelvis, 1]];
    else if (y >= K[3][0]) {
      const tn = 0.35 * smooth(1.47, 1.535, y);
      w = [[B.chest, 1 - tn], [B.neck, tn]];
    } else {
      for (let k = 0; k < 3; k++) {
        if (y < K[k + 1][0]) { const t = smooth(K[k][0], K[k + 1][0], y); w = [[K[k][1], 1 - t], [K[k + 1][1], t]]; break; }
      }
    }
    if (x !== undefined) {
      const wc = 0.65 * smooth(0.09, 0.19, Math.abs(x)) * smooth(1.34, 1.44, y);
      if (wc > 0) { w = w.map((e) => [e[0], e[1] * (1 - wc)]); w.push([x < 0 ? B.clavL : B.clavR, wc]); }
    }
    return w;
  }

  // Generic loft along a joint chain with a dome cap and an inward lip
  function chainLoft(mb, o) {
    const ch = o.chain; // array of points
    const segL = [], segD = [];
    for (let i = 0; i < ch.length - 1; i++) { const d = vsub(ch[i + 1], ch[i]); segL.push(vlen(d)); segD.push(vnorm(d)); }
    const knots = [0]; for (const l of segL) knots.push(knots[knots.length - 1] + l);
    const axisAt = (s) => {
      if (s <= 0) return vadd(ch[0], vsc(segD[0], s));
      for (let i = 0; i < segL.length; i++) {
        if (s <= knots[i + 1] || i === segL.length - 1) return vadd(ch[i], vsc(segD[i], s - knots[i]));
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
    const sStart = o.sStart || 0, sEnd = o.sEnd, dome = o.dome, r0 = o.prof[0][1];
    const VD = 0.12, VL = 0.93;
    const param = (v) => {
      if (v < VD) { const b = (v / VD) * PI * 0.5; return [sStart - dome * Math.cos(b), r0 * Math.sin(b)]; }
      if (v <= VL) { const s = sStart + (sEnd - sStart) * (v - VD) / (VL - VD); return [s, linTab(o.prof, s, 1)]; }
      const t = (v - VL) / (1 - VL);
      const rEnd = linTab(o.prof, sEnd, 1);
      return [sEnd - o.lip * Math.sin(t * PI * 0.5), lerp(rEnd, rEnd * 0.70, smooth(0, 1, t))];
    };
    const fn = (u, v) => {
      const [s, r] = param(v);
      const a = axisAt(s), d = dirAt(s);
      let ex = vsub([1, 0, 0], vsc(d, d[0])); ex = vnorm(ex);
      let ez = vsub([0, 0, 1], vadd(vsc(d, d[2]), vsc(ex, ex[2]))); ez = vnorm(ez);
      const th = u * TAU;
      let rr = r;
      if (o.crease) rr += o.crease * Math.exp(-Math.pow(wrapA(th - PI * 0.5) / 0.16, 2)) * smooth(0.05, 0.3, s);
      const c = Math.cos(th), sn = Math.sin(th);
      return vadd(a, vadd(vsc(ex, rr * c), vsc(ez, rr * (o.ellZ || 1) * sn)));
    };
    const sOf = (v) => param(v)[0];
    mb.surface(fn, {
      nu: o.nu, nv: o.nv, mat: o.mat, ao: o.ao, uvScale: o.uvScale || [0.45 * 2, sEnd * 2],
      weights: (u, v) => o.weights(sOf(v), knots), vSamples: o.vSamples
    });
  }

  function superEllipsoid(mb, c, rx, ry, rz, e1, e2, o) {
    const R = o.rot || null;
    const fn = (u, v) => {
      const th = u * TAU, ph = -PI / 2 + PI * v;
      const cp = Math.cos(ph), sp = Math.sin(ph);
      let p = [rx * spow(cp, e1) * spow(Math.cos(th), e2), ry * spow(sp, e1), rz * spow(cp, e1) * spow(Math.sin(th), e2)];
      if (o.deform) p = o.deform(p, u, v);
      if (R) p = m3V(R, p);
      return vadd(c, p);
    };
    mb.surface(fn, { nu: o.nu, nv: o.nv, mat: o.mat, ao: o.ao, em: o.em, flag: o.flag, weights: o.weights, uvScale: o.uvScale || [0.3, 0.2] });
  }

  // Hexagon radius modulation (corners at k·60°+30°, a flat face looks forward)
  function hexR(th) {
    const m = th;
    const a = m - (PI / 3) * Math.round(m / (PI / 3));
    return Math.cos(PI / 6) / Math.cos(a);
  }
  function hexUSamples() {
    const us = [];
    for (let k = 0; k < 6; k++) {
      const c = k * PI / 3 + PI / 6;
      us.push((c - 0.035) / TAU, (c + 0.035) / TAU);
    }
    us.unshift(us[us.length - 1] - 1);
    us.pop();
    us.push(us[0] + 1);
    return us;
  }
  // Polyline profile lookup with param proportional to index
  function profAt(pts, v) {
    const n = pts.length - 1; const f = clamp(v, 0, 1) * n; let i = Math.floor(f); if (i >= n) i = n - 1;
    const t = f - i; return [lerp(pts[i][0], pts[i + 1][0], t), lerp(pts[i][1], pts[i + 1][1], t)];
  }

  function tubeSeg(mb, a, b, rad, nu, nv, mat, ao, em, weights, flag) {
    const dir = vsub(b, a);
    const len = vlen(dir);
    if (len < 1e-6) return;
    const d = vsc(dir, 1 / len);
    const ref = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const ex = vnorm(vcross(ref, d));
    const ez = vcross(d, ex);
    mb.surface((u, v) => {
      const th = u * TAU;
      const c = Math.cos(th), s = Math.sin(th);
      const p = vlerp(a, b, v);
      return [p[0] + (ex[0] * c + ez[0] * s) * rad, p[1] + (ex[1] * c + ez[1] * s) * rad, p[2] + (ex[2] * c + ez[2] * s) * rad];
    }, { nu, nv, mat, ao, em, flag, weights, uvScale: [0.05, 0.2], outAt: [0.0, 0.5, ex] });
  }

  // Articulated gloved hand (sculpted palm, 4 distinct curled fingers, opposable thumb)
  function buildArticulatedHand(mb, hp, hr, side, curl, wHand, wForearm, opts) {
    opts = opts || {};
    const sc = opts.scale || 1.0;
    const uvS = opts.uvScale || [0.004, 0.004];
    const tightArch = !!opts.tightArch;
    const WZ = [[-0.18, 0.030], [0.0, 0.029], [0.16, 0.036], [0.38, 0.039], [0.54, 0.037], [0.62, 0.024], [0.66, 0.010]];
    const TX = [[-0.18, 0.024], [0.0, 0.023], [0.16, 0.021], [0.38, 0.017], [0.54, 0.014], [0.62, 0.010], [0.66, 0.006]];
    const palmFn = (u, v) => {
      const t = lerp(-0.18, 0.66, v);
      const d = t * 0.158 * sc;
      let wz = linTab(WZ, t, 1) * sc, tx = linTab(TX, t, 1) * sc;
      const tipR = t > 0.56 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.56) / 0.10, 2))) : 1;
      wz *= tipR; tx *= Math.pow(tipR, 0.7);
      const ct = Math.max(0, (t - 0.26) / 0.40);
      const cx = -side * curl * 0.013 * sc * ct * ct;
      const th = u * TAU;
      const lp = [cx + tx * Math.cos(th), -d, 0.004 * sc + wz * Math.sin(th)];
      return vadd(hp, m3V(hr, lp));
    };
    mb.surface(palmFn, {
      nu: 14, nv: 5, mat: MAT.glove, uvScale: uvS,
      ao: (u, v) => 0.70 + 0.28 * smooth(0, 0.35, v) - 0.14 * (Math.cos(u * TAU) * side < -0.3 ? 1 : 0),
      weights: wForearm
        ? (u, v) => { const t = lerp(-0.18, 0.66, v); const w = 0.35 * (1 - smooth(-0.10, 0.06, t)); return [[wHand, 1 - w], [wForearm, w]]; }
        : () => [[wHand, 1]]
    });

    // 4 articulated fingers (index, middle, ring, pinky)
    const fingers = tightArch ? [
      { z0: 0.023, len: 0.068, r: 0.0080, splay: 0.025, cScale: 0.96 },
      { z0: 0.007, len: 0.074, r: 0.0084, splay: 0.008, cScale: 1.00 },
      { z0: -0.008, len: 0.069, r: 0.0078, splay: -0.008, cScale: 1.04 },
      { z0: -0.022, len: 0.056, r: 0.0070, splay: -0.026, cScale: 1.08 }
    ] : [
      { z0: 0.027, len: 0.072, r: 0.0084, splay: 0.07, cScale: 1.02 },
      { z0: 0.009, len: 0.078, r: 0.0088, splay: 0.02, cScale: 1.06 },
      { z0: -0.008, len: 0.072, r: 0.0082, splay: -0.03, cScale: 1.00 },
      { z0: -0.023, len: 0.057, r: 0.0072, splay: -0.08, cScale: 0.92 }
    ];
    for (let fi = 0; fi < fingers.length; fi++) {
      const f = fingers[fi];
      const fBase = [-side * curl * 0.008 * sc, -0.089 * sc, (0.004 + f.z0) * sc];
      const cTot = curl * f.cScale;
      const fingerFn = (u, v) => {
        const t = v;
        const s = t * f.len * sc;
        const bend = cTot * (1.55 * t * t + 0.35 * Math.max(0, t - 0.45));
        const dx = -side * Math.sin(bend) * s * 0.72;
        const dy = -Math.cos(bend * 0.78) * s;
        const dz = f.splay * s * 0.55;
        const rr = f.r * sc * (1 - 0.22 * t)
          * (t > 0.84 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.84) / 0.16, 2))) : 1)
          * (t < 0.08 ? 0.82 + 0.18 * (t / 0.08) : 1);
        const axDir = vnorm([-side * Math.sin(bend) * 0.95, -Math.cos(bend * 0.85), f.splay * 0.35]);
        let ex = vcross(axDir, [0, 0, 1]);
        if (vlen(ex) < 1e-4) ex = vcross(axDir, [1, 0, 0]);
        ex = vnorm(ex);
        const ez = vcross(ex, axDir);
        const th = u * TAU;
        const lp = [
          fBase[0] + dx + (ex[0] * Math.cos(th) + ez[0] * Math.sin(th)) * rr,
          fBase[1] + dy + (ex[1] * Math.cos(th) + ez[1] * Math.sin(th)) * rr,
          fBase[2] + dz + (ex[2] * Math.cos(th) + ez[2] * Math.sin(th)) * rr
        ];
        return vadd(hp, m3V(hr, lp));
      };
      mb.surface(fingerFn, {
        nu: 6, nv: 5, mat: MAT.glove, uvScale: uvS,
        ao: (u, v) => 0.72 + 0.22 * (1 - v * 0.5),
        weights: () => [[wHand, 1]]
      });
    }

    // Opposable articulated thumb
    const tb0 = [-side * 0.011 * sc, -0.028 * sc, 0.029 * sc];
    const tdir = vnorm([-side * (0.28 + 0.26 * curl), -0.76, tightArch ? 0.42 : 0.52]);
    const thumbFn = (u, v) => {
      const t = v;
      const s = t * 0.060 * sc;
      const flex = curl * 0.58 * t * t;
      const rr = (0.0115 - 0.0030 * t) * sc
        * (t > 0.82 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.82) / 0.18, 2))) : 1)
        * (t < 0.10 ? Math.sqrt(Math.max(0, 1 - Math.pow((0.10 - t) / 0.10, 2))) * 0.5 + 0.5 : 1);
      let ex = vnorm(vcross(tdir, [0, 0, 1]));
      const ez = vcross(ex, tdir);
      const th = u * TAU;
      const lp = [
        tb0[0] + tdir[0] * s - side * flex * 0.013 * sc + (ex[0] * Math.cos(th) + ez[0] * Math.sin(th)) * rr,
        tb0[1] + tdir[1] * s + (ex[1] * Math.cos(th) + ez[1] * Math.sin(th)) * rr,
        tb0[2] + tdir[2] * s - flex * 0.010 * sc + (ex[2] * Math.cos(th) + ez[2] * Math.sin(th)) * rr
      ];
      return vadd(hp, m3V(hr, lp));
    };
    mb.surface(thumbFn, { nu: 7, nv: 4, mat: MAT.glove, ao: 0.78, uvScale: uvS, weights: () => [[wHand, 1]] });
  }

  // Dedicated FP right forearm + slim Savile-Row wool cuff + refined ivory French cuff w/ antique cufflink + slim anatomical 5-finger kidskin glove
  function buildFPLanternGripHand(mb, boneIdx) {
    const wFn = () => [[boneIdx, 1]];
    const uvWool = [3.0, 3.8];
    const uvLeather = [1.8, 1.8];

    // 1) Slim tailored charcoal herringbone-wool coat sleeve with cuff vent overlap seam (nu: 24, nv: 11)
    const slvA = [0.112, -0.172, -0.335], slvB = [0.022, -0.006, -0.050];
    const slvDir = vnorm(vsub(slvB, slvA));
    const slvEx = vnorm(vsub([1, 0, 0], vsc(slvDir, slvDir[0])));
    const slvEz = vnorm(vcross(slvDir, slvEx));
    // Slim tapered forearm (0.042 -> 0.0375 cuff) exposing a refined 1.5cm ivory French linen cuff
    const slvProf = [[0, 0.042], [0.10, 0.039], [0.20, 0.0355], [0.260, 0.0332], [0.280, 0.0372], [0.312, 0.0378], [0.320, 0.0348]];
    const slvParam = (v) => {
      if (v < 0.10) { const b = (v / 0.10) * PI * 0.5; return [-0.016 * Math.cos(b), 0.042 * Math.sin(b)]; }
      if (v <= 0.92) { const s = 0.320 * (v - 0.10) / 0.82; return [s, linTab(slvProf, s, 1)]; }
      const t = (v - 0.92) / 0.08;
      return [0.320 - 0.008 * Math.sin(t * PI * 0.5), lerp(0.0348, 0.0245, smooth(0, 1, t))];
    };
    mb.surface((u, v) => {
      const [s, r] = slvParam(v);
      const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
      const cuffZone = smooth(0.235, 0.280, s) * (1 - smooth(0.316, 0.322, s));
      const ventOverlap = cuffZone * 0.0018 * smooth(-0.22, 0.18, wrapA(th - 1.55)) * (1 - smooth(0.55, 0.95, wrapA(th - 1.55)));
      const ventSeam = -cuffZone * 0.0009 * Math.exp(-Math.pow(wrapA(th - 1.55) / 0.08, 2));
      const drapeFold = 0.00095 * Math.sin(s * 36.0 - th * 2.0 + 0.6) * smooth(0.04, 0.24, s) * (1 - smooth(0.26, 0.31, s));
      const cuffWelt = 0.00075 * Math.exp(-Math.pow((s - 0.310) / 0.0045, 2));
      const rr = r + ventOverlap + ventSeam + drapeFold + cuffWelt;
      const a = vadd(slvA, vsc(slvDir, s));
      return vadd(a, vadd(vsc(slvEx, rr * c), vsc(slvEz, rr * 1.04 * sn)));
    }, {
      nu: 24, nv: 13,
      mat: (u, v) => {
        const [s] = slvParam(v);
        const th = u * TAU;
        const rainTop = smooth(-0.15, 0.78, Math.sin(th - 0.35));
        const foldCrest = 0.5 + 0.5 * Math.sin(s * 36.0 - th * 2.0 + 0.6);
        const cuffEdge = Math.exp(-Math.pow((s - 0.310) / 0.008, 2));
        const baseM = lerpMat(MAT.fpCoatDeep, MAT.fpCoat, 0.35 + 0.65 * rainTop);
        return lerpMat(baseM, MAT.fpCoatRidge, clamp(rainTop * (0.34 + 0.32 * foldCrest) + 0.45 * cuffEdge, 0, 0.92));
      },
      uvScale: [3.4, 4.2],
      ao: (u, v) => {
        const [s] = slvParam(v);
        const th = u * TAU;
        const seamAO = 0.24 * Math.exp(-Math.pow(wrapA(th - 1.55) / 0.09, 2)) * smooth(0.68, 0.82, v);
        const cuffTurn = 0.20 * Math.exp(-Math.pow((v - 0.77) / 0.032, 2));
        const drapeTrough = 0.09 * (0.5 - 0.5 * Math.sin(s * 36.0 - th * 2.0 + 0.6)) * smooth(0.15, 0.72, v);
        return clamp(0.88 - seamAO - cuffTurn - drapeTrough - 0.28 * (v > 0.92 ? 1 : 0), 0.30, 1.0);
      },
      weights: wFn
    });

    // 2) Refined slim ivory linen French shirt cuff (1.5cm peeking cleanly from tailored coat mouth)
    const linA = vadd(slvA, vsc(slvDir, 0.304));
    const linLen = 0.034;
    mb.surface((u, v) => {
      const s = v <= 0.86 ? (linLen * v / 0.86) : (linLen - 0.003 * ((v - 0.86) / 0.14));
      const r = v <= 0.86 ? lerp(0.0272, 0.0252, v / 0.86) : lerp(0.0252, 0.0185, (v - 0.86) / 0.14);
      const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
      const pinch = 0.0034 * Math.exp(-Math.pow(wrapA(th - 1.85) / 0.26, 2)) * smooth(0.18, 0.65, v) * (1 - smooth(0.84, 0.94, v));
      const foldLine = -0.0006 * Math.exp(-Math.pow((v - 0.56) / 0.04, 2));
      const rr = r + pinch + foldLine;
      const a = vadd(linA, vsc(slvDir, s));
      return vadd(a, vadd(vsc(slvEx, rr * c), vsc(slvEz, rr * 1.02 * sn)));
    }, {
      nu: 20, nv: 6, mat: MAT.cuffLinen, uvScale: [1.0, 0.5],
      ao: (u, v) => clamp(0.70 + 0.24 * smooth(0.22, 0.78, v) - 0.16 * Math.exp(-Math.pow((v - 0.56) / 0.045, 2)) - 0.24 * (v > 0.88 ? 1 : 0), 0.40, 1.0),
      weights: wFn
    });

    // Refined antique gold-and-onyx French cufflink perched on outer French-cuff placket
    const clAng = 1.85;
    const clNorm = vnorm(vadd(vsc(slvEx, Math.cos(clAng)), vsc(slvEz, Math.sin(clAng))));
    const clPos = vadd(vadd(linA, vsc(slvDir, 0.024)), vadd(vsc(slvEx, 0.0294 * Math.cos(clAng)), vsc(slvEz, 0.0294 * 1.02 * Math.sin(clAng))));
    superEllipsoid(mb, clPos, 0.0044, 0.0034, 0.0044, 0.45, 0.45, {
      nu: 8, nv: 3, mat: MAT.lanBrass, ao: 0.92, weights: wFn
    });
    superEllipsoid(mb, vadd(clPos, vsc(clNorm, 0.0015)), 0.0030, 0.0023, 0.0030, 0.55, 0.55, {
      nu: 8, nv: 3, mat: MAT.onyx, ao: 0.90, weights: wFn
    });
    tubeSeg(mb, vadd(clPos, vsc(clNorm, -0.005)), clPos, 0.0011, 4, 1, MAT.lanBrass, 0.82, 0, wFn, 0);

    // 3) Working surgeon's cuff: 3 refined dark horn cuff buttons with aged bronze rims
    for (let bi = 0; bi < 3; bi++) {
      const sBtn = 0.260 + bi * 0.018;
      const bCenter = vadd(slvA, vsc(slvDir, sBtn));
      const bOut = vnorm(vadd(vsc(slvEx, Math.cos(1.75)), vsc(slvEz, 1.04 * Math.sin(1.75))));
      const bp = vadd(bCenter, vsc(bOut, 0.0372));
      superEllipsoid(mb, bp, 0.0038, 0.0038, 0.0024, 0.72, 1.0, {
        nu: 7, nv: 3, mat: MAT.button, ao: 0.88, weights: wFn
      });
      superEllipsoid(mb, vadd(bp, vsc(bOut, 0.0011)), 0.0025, 0.0025, 0.0012, 0.72, 1.0, {
        nu: 6, nv: 2, mat: MAT.lanBrass, ao: 0.90, weights: wFn
      });
    }

    // 4) Slim stitched leather glove wrist-strap band + tarnished brass snap-button stud
    const strapProf = [[-0.0040, -0.0004], [-0.0035, 0.0020], [0.0035, 0.0020], [0.0040, -0.0004]];
    mb.surface((u, v) => {
      const [dz, dr] = profAt(strapProf, v);
      const th = u * TAU, c = Math.cos(th), sn = Math.sin(th);
      const tab = 0.0018 * Math.exp(-Math.pow(wrapA(th - 0.15) / 0.35, 2));
      return [0.020 + (0.0150 + dr + tab) * c, -0.004 + (0.0106 + dr * 0.75) * sn, -0.044 + dz];
    }, {
      nu: 20, nv: 3, mat: MAT.glove, uvScale: [1.4, 0.25],
      ao: (u, v) => (v < 0.15 || v > 0.85 ? 0.54 : 0.78),
      weights: wFn, outAt: [0.0, 0.5, [1, 0, 0]]
    });
    superEllipsoid(mb, [0.0365, -0.0022, -0.044], 0.0020, 0.0026, 0.0026, 0.72, 1.0, {
      nu: 7, nv: 3, mat: MAT.lanBrass, ao: 0.90, weights: wFn
    });

    // 5) Slim aristocratic kidskin palm (~19% leaner) with 3 dorsal pintuck stitch ribs & metacarpal tendons
    const palmProf = [
      [-0.047, 0.020, -0.004, 0.0132, 0.0178],
      [-0.026, 0.016, 0.000, 0.0114, 0.0206],
      [-0.007, 0.013, 0.004, 0.0096, 0.0218],
      [0.012, 0.011, 0.005, 0.0080, 0.0204],
      [0.021, 0.009, 0.003, 0.0044, 0.0124],
      [0.024, 0.007, 0.002, 0.0010, 0.0028]
    ];
    mb.surface((u, v) => {
      const r = crRow(palmProf, v);
      const th = u * TAU;
      const c = Math.cos(th), s = Math.sin(th);
      const dorsal = smooth(0.16, 0.62, c) * smooth(0.10, 0.26, v) * (1 - smooth(0.72, 0.88, v));
      const rib = dorsal * 0.0014 * (
        Math.exp(-Math.pow((s + 0.44) / 0.11, 2)) +
        Math.exp(-Math.pow(s / 0.11, 2)) +
        Math.exp(-Math.pow((s - 0.44) / 0.11, 2))
      );
      const knuckZone = smooth(0.14, 0.64, c) * Math.exp(-Math.pow((v - 0.73) / 0.08, 2));
      const knuckle = knuckZone * (0.0009 + 0.0009 * (0.5 + 0.5 * Math.cos(s * PI * 4.0)));
      const thenar = smooth(0.12, 0.72, -c) * 0.0014 * Math.exp(-Math.pow((v - 0.34) / 0.18, 2)) * smooth(-0.2, 0.6, s);
      const wristCrease = -0.0008 * Math.exp(-Math.pow((v - 0.14) / 0.05, 2));
      const rx = r[3] + rib + knuckle + thenar + wristCrease;
      return [r[1] + rx * c, r[2] + r[4] * 0.54 * s, r[0]];
    }, {
      nu: 22, nv: 11,
      mat: (u, v) => {
        const th = u * TAU, c = Math.cos(th), s = Math.sin(th);
        const dorsal = smooth(0.08, 0.68, c);
        const knuckSheen = dorsal * Math.exp(-Math.pow((v - 0.73) / 0.11, 2));
        const ribSheen = dorsal * smooth(0.12, 0.72, v) * (
          Math.exp(-Math.pow((s + 0.44) / 0.10, 2)) +
          Math.exp(-Math.pow(s / 0.10, 2)) +
          Math.exp(-Math.pow((s - 0.44) / 0.10, 2))
        );
        const palmHollow = smooth(0.10, 0.75, -c);
        const baseG = lerpMat(MAT.glove, MAT.gloveCrease, 0.55 * palmHollow);
        return lerpMat(baseG, MAT.gloveSheen, clamp(0.65 * knuckSheen + 0.45 * ribSheen + 0.22 * dorsal, 0, 0.95));
      },
      uvScale: [2.1, 2.1],
      ao: (u, v) => {
        const th = u * TAU, c = Math.cos(th), s = Math.sin(th);
        const dorsal = smooth(0.16, 0.62, c) * smooth(0.10, 0.26, v) * (1 - smooth(0.74, 0.90, v));
        const stitchAO = dorsal * 0.22 * (
          Math.exp(-Math.pow((s + 0.56) / 0.065, 2)) + Math.exp(-Math.pow((s + 0.31) / 0.065, 2)) +
          Math.exp(-Math.pow((s + 0.13) / 0.065, 2)) + Math.exp(-Math.pow((s - 0.13) / 0.065, 2)) +
          Math.exp(-Math.pow((s - 0.31) / 0.065, 2)) + Math.exp(-Math.pow((s - 0.56) / 0.065, 2))
        );
        const creaseAO = 0.18 * Math.exp(-Math.pow((v - 0.14) / 0.048, 2)) + 0.15 * Math.exp(-Math.pow((v - 0.76) / 0.055, 2));
        return clamp(0.74 + 0.22 * smooth(0, 0.35, v) - 0.18 * Math.max(0, -c) - stitchAO - creaseAO, 0.30, 1.0);
      },
      weights: wFn
    });

    // 6) 4 slim aristocratic pianist fingers (~20% leaner, cleaner separation) gripping the 0.575-scale twisted bronze bail
    const gripFingers = [
      { z0: 0.0155, r: 0.0049, arc1: PI * 1.38, spread: 0.0014 },  // index
      { z0: 0.0048, r: 0.0051, arc1: PI * 1.45, spread: 0.0003 },  // middle
      { z0: -0.0058, r: 0.0048, arc1: PI * 1.42, spread: -0.0005 }, // ring
      { z0: -0.0158, r: 0.0041, arc1: PI * 1.33, spread: -0.0016 }  // little
    ];
    for (let fi = 0; fi < gripFingers.length; fi++) {
      const f = gripFingers[fi];
      const bailY = -0.0018 - 0.0018 * Math.abs(f.z0 / 0.018);
      superEllipsoid(mb, [0.0118, bailY + 0.0052, f.z0], 0.0038, 0.0039, 0.0042, 0.85, 0.9, {
        nu: 6, nv: 3, mat: MAT.gloveSheen, ao: 0.86, uvScale: uvLeather, weights: wFn
      });
      mb.surface((u, v) => {
        const thWrap = lerp(0.30, f.arc1, v) + 0.042 * Math.sin(v * TAU);
        const rWrap = lerp(0.0112, 0.0074, v) + 0.0006 * (Math.exp(-Math.pow((v - 0.36) / 0.08, 2)) + Math.exp(-Math.pow((v - 0.68) / 0.07, 2)));
        const cx = rWrap * Math.cos(thWrap);
        const cy = bailY + rWrap * Math.sin(thWrap);
        const cz = f.z0 + f.spread * v;
        const joint = 1.0 + 0.08 * (Math.exp(-Math.pow((v - 0.36) / 0.065, 2)) + Math.exp(-Math.pow((v - 0.68) / 0.055, 2)));
        const rr = f.r * joint * (1 - 0.23 * v)
          * (v > 0.84 ? Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.84) / 0.16, 2))) : 1)
          * (v < 0.08 ? 0.86 + 0.14 * (v / 0.08) : 1);
        const th = u * TAU;
        const nx = Math.cos(thWrap), ny = Math.sin(thWrap);
        const seam = 0.00028 * Math.exp(-Math.pow(Math.cos(th) / 0.25, 2));
        return [cx + nx * (rr + seam) * Math.cos(th), cy + ny * (rr + seam) * Math.cos(th), cz + (rr + seam) * Math.sin(th)];
      }, {
        nu: 10, nv: 10,
        mat: (u, v) => {
          const outer = smooth(-0.1, 0.7, Math.cos(u * TAU));
          const knuck = Math.exp(-Math.pow((v - 0.36) / 0.09, 2)) + Math.exp(-Math.pow((v - 0.68) / 0.08, 2));
          return lerpMat(lerpMat(MAT.gloveCrease, MAT.glove, 0.4 + 0.6 * outer), MAT.gloveSheen, clamp(outer * (0.30 + 0.55 * knuck), 0, 0.92));
        },
        uvScale: [2.0, 2.0],
        ao: (u, v) => {
          const jointCrease = 0.22 * (Math.exp(-Math.pow((v - 0.36) / 0.042, 2)) + Math.exp(-Math.pow((v - 0.68) / 0.040, 2)));
          return clamp(0.72 + 0.24 * Math.max(0, Math.sin(lerp(0.30, f.arc1, v))) - jointCrease, 0.30, 1.0);
        },
        weights: wFn
      });
    }

    // 7) Slim articulated opposable thumb arching over the bail / index knuckle
    const thumbPts = [
      [0.014, 0.003, -0.025],
      [0.011, 0.011, -0.012],
      [0.005, 0.013, 0.002],
      [-0.001, 0.010, 0.013],
      [-0.004, 0.005, 0.018]
    ];
    mb.surface((u, v) => {
      const c = crRow(thumbPts, v);
      const tNext = crRow(thumbPts, Math.min(1, v + 0.04));
      const tPrev = crRow(thumbPts, Math.max(0, v - 0.04));
      const dir = vnorm(vsub(tNext, tPrev));
      let ex = vcross(dir, [0, 1, 0]);
      if (vlen(ex) < 1e-4) ex = vcross(dir, [1, 0, 0]);
      ex = vnorm(ex);
      const ez = vcross(dir, ex);
      const joint = 1.0 + 0.075 * (Math.exp(-Math.pow((v - 0.42) / 0.075, 2)) + 0.6 * Math.exp(-Math.pow((v - 0.72) / 0.06, 2)));
      const rr = (0.0063 - 0.0019 * v) * joint
        * (v > 0.84 ? Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.84) / 0.16, 2))) : 1)
        * (v < 0.08 ? 0.80 + 0.20 * (v / 0.08) : 1);
      const th = u * TAU;
      return [
        c[0] + (ex[0] * Math.cos(th) + ez[0] * Math.sin(th)) * rr,
        c[1] + (ex[1] * Math.cos(th) + ez[1] * Math.sin(th)) * rr,
        c[2] + (ex[2] * Math.cos(th) + ez[2] * Math.sin(th)) * rr
      ];
    }, {
      nu: 10, nv: 9, mat: MAT.glove, uvScale: uvLeather,
      ao: (u, v) => clamp(0.78 - 0.18 * Math.exp(-Math.pow((v - 0.42) / 0.048, 2)) - 0.10 * Math.exp(-Math.pow((v - 0.72) / 0.045, 2)), 0.38, 1.0),
      weights: wFn
    });
  }

  // Intricate Noctavian Gothic aged-bronze & wrought-iron filigree lantern (transparent panes, ZERO white glowing bars!)
  function buildLanternGeo(mb, G, weightsFn, scale, shortBail, isFP) {
    const sc = scale || 1.0;
    const yShift = shortBail ? 0.032 : 0.0;
    const L = (p) => [G[0] + p[0] * sc, G[1] + (p[1] + (p[1] < -0.03 ? yShift : 0)) * sc, G[2] + p[2] * sc];
    const Lraw = (p) => [G[0] + p[0] * sc, G[1] + p[1] * sc, G[2] + p[2] * sc];
    const hexUS = hexUSamples();

    // Twisted antique-bronze rope bail handle (hand-rubbed brushed-brass crest highlights!) + mechanical pivot lugs
    const bailH = shortBail ? 0.080 : 0.112;
    const bailW = shortBail ? 0.070 : 0.080;
    mb.surface((u, v) => {
      const a = lerp(0.02, PI - 0.02, v);
      const cpt = [0, -bailH + bailH * Math.sin(a), bailW * Math.cos(a)];
      const tng = vnorm([0, bailH * Math.cos(a), -bailW * Math.sin(a)]);
      const ex = [1, 0, 0], ez = vcross(ex, tng);
      const th = u * TAU;
      const twist = isFP ? (1.0 + 0.18 * Math.cos(2.0 * th + v * TAU * 8.0)) : 1.0;
      const r = 0.0043 * twist;
      return Lraw(vadd(cpt, vadd(vsc(ex, r * Math.cos(th)), vsc(ez, r * Math.sin(th)))));
    }, {
      nu: isFP ? 14 : 6, nv: isFP ? 28 : 12,
      mat: (u, v) => {
        if (!isFP) return MAT.lanBrass;
        const strandRidge = 0.5 + 0.5 * Math.cos(2.0 * u * TAU + v * TAU * 8.0);
        const gripPolish = Math.exp(-Math.pow((v - 0.50) / 0.26, 2));
        return lerpMat(MAT.lanBrass, MAT.lanBrassBevel, clamp(strandRidge * (0.42 + 0.46 * gripPolish), 0, 0.92));
      },
      ao: (u, v) => isFP ? (0.72 + 0.24 * Math.cos(2.0 * u * TAU + v * TAU * 8.0)) : 0.86,
      weights: weightsFn, uvScale: [0.08, 0.42]
    });

    if (isFP) {
      for (const sz of [-1, 1]) {
        superEllipsoid(mb, Lraw([0, -bailH - 0.002, sz * bailW]), 0.0072 * sc, 0.0072 * sc, 0.0056 * sc, 0.65, 1.0, {
          nu: 8, nv: 3, mat: MAT.lanBrassBevel, ao: 0.94, weights: weightsFn
        });
      }
      // Turned aged-bronze finial ring, crown bead & soot-kissed pierced trefoil chimney crown vents
      superEllipsoid(mb, L([0, -0.050, 0]), 0.0086 * sc, 0.0086 * sc, 0.0036 * sc, 0.62, 1.0, {
        nu: 10, nv: 3, mat: MAT.lanBrassBevel, ao: 0.94, weights: weightsFn
      });
      superEllipsoid(mb, L([0, -0.061, 0]), 0.0138 * sc, 0.0046 * sc, 0.0138 * sc, 0.68, 1.0, {
        nu: 10, nv: 3, mat: (u, v) => lerpMat(MAT.lanBrassSoot, MAT.lanBrassBevel, smooth(0.25, 0.78, v)), ao: 0.88, weights: weightsFn
      });
      for (let k = 0; k < 6; k++) {
        const va = k * PI / 3;
        const vaL = va - 0.24, vaR = va + 0.24;
        const vx = Math.cos(va), vz = Math.sin(va);
        superEllipsoid(mb, L([vx * 0.029, -0.082, vz * 0.029]), 0.0072 * sc, 0.0085 * sc, 0.0072 * sc, 0.7, 0.7, {
          nu: 6, nv: 3, mat: MAT.onyx, ao: 0.14, weights: weightsFn
        });
        const topP = [vx * 0.024, -0.071, vz * 0.024];
        const lP = [Math.cos(vaL) * 0.036, -0.091, Math.sin(vaL) * 0.036];
        const rP = [Math.cos(vaR) * 0.036, -0.091, Math.sin(vaR) * 0.036];
        tubeSeg(mb, L(topP), L(lP), 0.0018 * sc, 5, 1, MAT.lanBrassSoot, 0.56, 0, weightsFn, 0);
        tubeSeg(mb, L(topP), L(rP), 0.0018 * sc, 5, 1, MAT.lanBrassSoot, 0.56, 0, weightsFn, 0);
        tubeSeg(mb, L(lP), L(rP), 0.0016 * sc, 5, 1, MAT.lanBrass, 0.78, 0, weightsFn, 0);
        superEllipsoid(mb, L([vx * 0.025, -0.072, vz * 0.025]), 0.0027 * sc, 0.0031 * sc, 0.0027 * sc, 0.72, 1.0, {
          nu: 6, nv: 2, mat: MAT.lanBrassBevel, ao: 0.94, weights: weightsFn
        });
      }
    }

    // Pagoda hood + chimney carbon-soot gradient + hand-rubbed brushed-brass hexagonal eave bevels!
    const hood = [[0.0, -0.058], [0.010, -0.060], [0.012, -0.068], [0.020, -0.076], [0.036, -0.088], [0.062, -0.104], [0.086, -0.114], [0.094, -0.119], [0.091, -0.126], [0.074, -0.128], [0.058, -0.128]];
    const hexCornerMask = (th) => {
      const a = th - (PI / 3) * Math.round(th / (PI / 3) - 0.5) - PI / 6;
      return Math.exp(-Math.pow(wrapA(a) / 0.14, 2));
    };
    const hoodFn = (u, v) => {
      const [r, y] = crRow(hood, v); const th = u * TAU; const rr = Math.max(0, r) * lerp(1, hexR(th), smooth(0.018, 0.040, r));
      return L([rr * Math.cos(th), y, rr * Math.sin(th)]);
    };
    mb.surface(hoodFn, {
      uSamples: hexUS, nv: 3, v0: 0.0, v1: 0.16,
      mat: (u, v) => lerpMat(MAT.lanBrassBevel, MAT.lanBrassSoot, smooth(0.03, 0.16, v)),
      ao: (u, v) => lerp(0.92, 0.42, smooth(0.04, 0.16, v)),
      weights: weightsFn, uvScale: [0.6, 0.2], outAt: [0.25, 0.5, [0, 1, 0.3]]
    });
    mb.surface(hoodFn, {
      uSamples: hexUS, nv: isFP ? 6 : 4, v0: 0.16, v1: 0.62,
      mat: (u, v) => {
        const soot = 1.0 - smooth(0.18, 0.46, v);
        const arris = hexCornerMask(u * TAU) * smooth(0.32, 0.60, v);
        const baseIron = lerpMat(MAT.lanIron, MAT.lanIronSoot, soot * 0.85);
        return arris > 0.12 ? lerpMat(baseIron, MAT.lanBrass, arris * 0.32) : baseIron;
      },
      ao: (u, v) => clamp(lerp(0.36, 0.86, smooth(0.18, 0.52, v)) + 0.08 * hexCornerMask(u * TAU), 0.28, 0.96),
      weights: weightsFn, uvScale: [0.6, 0.2], outAt: [0.25, 0.5, [0, 1, 0.3]]
    });
    mb.surface(hoodFn, {
      uSamples: hexUS, nv: isFP ? 5 : 3, v0: 0.62, v1: 1.0,
      mat: (u, v) => {
        const eaveRidge = Math.exp(-Math.pow((v - 0.74) / 0.085, 2));
        const arris = hexCornerMask(u * TAU);
        return lerpMat(MAT.lanBrass, MAT.lanBrassBevel, clamp(0.75 * eaveRidge + 0.42 * arris, 0, 0.98));
      },
      ao: (u, v) => clamp(0.80 + 0.18 * Math.exp(-Math.pow((v - 0.74) / 0.09, 2)) - 0.16 * smooth(0.88, 1.0, v), 0.58, 0.99),
      weights: weightsFn, uvScale: [0.6, 0.2], outAt: [0.25, 0.08, [0, 1, 0.3]]
    });
    // Crisp 6-sided brushed-brass hood eave drip-bevel molding catching moonlight & warm streetlamp rims
    if (isFP) {
      for (let k = 0; k < 6; k++) {
        const a0 = k * PI / 3 + PI / 6, a1 = (k + 1) * PI / 3 + PI / 6;
        const rEave = 0.0938 / Math.cos(PI / 6) * Math.cos(PI / 6);
        const e0 = [Math.cos(a0) * (0.0942 / Math.cos(PI / 6) * Math.cos(PI / 6) * 1.1547), -0.1205, Math.sin(a0) * (0.0942 * 1.1547)];
        const e1 = [Math.cos(a1) * (0.0942 * 1.1547), -0.1205, Math.sin(a1) * (0.0942 * 1.1547)];
        void rEave;
        tubeSeg(mb, L(e0), L(e1), 0.0016 * sc, 5, 1, MAT.lanBrassBevel, 0.97, 0, weightsFn, 0);
      }
    }
    // Warm burnished inner brass reflector collar tucked under the pagoda hood to catch real flame light!
    mb.surface((u, v) => {
      const th = u * TAU; const r = lerp(0.058, 0.020, v) * hexR(th); const y = lerp(-0.129, -0.116, v);
      return L([r * Math.cos(th), y, r * Math.sin(th)]);
    }, {
      uSamples: hexUS, nv: 3,
      mat: (u, v) => lerpMat(MAT.lanBrassInner, MAT.lanBrassSoot, smooth(0.68, 1.0, v) * 0.55),
      ao: (u, v) => lerp(0.96, 0.58, smooth(0.70, 1.0, v)),
      weights: weightsFn, uvScale: [0.5, 0.15], outAt: [0.25, 0.5, [0, -1, 0]]
    });

    // Smoked-glass upper soot-tinted & lower specular glazing rebates (flag=5: physical isSmokedLanternGlass speculars normally, white-hot during R flare!)
    mb.surface((u, v) => {
      const th = u * TAU; const r = 0.0722 * hexR(th); const y = lerp(-0.128, -0.137, v);
      return L([r * Math.cos(th), y, r * Math.sin(th)]);
    }, {
      uSamples: hexUS, nv: 2,
      mat: (u, v) => lerpMat(MAT.lanGlassSoot, MAT.lanGlassRim, smooth(0.2, 1.0, v)),
      em: 0.0, flag: 5, ao: 0.76, weights: weightsFn, uvScale: [1, 0.15]
    });
    mb.surface((u, v) => {
      const th = u * TAU; const r = 0.0722 * hexR(th); const y = lerp(-0.250, -0.259, v);
      return L([r * Math.cos(th), y, r * Math.sin(th)]);
    }, { uSamples: hexUS, nv: 2, mat: MAT.lanGlassRim, em: 0.0, flag: 5, ao: 0.84, weights: weightsFn, uvScale: [1, 0.15] });

    // Dark forged corner posts + slender aged-bronze Gothic filigree (100% open transparent panes!)
    for (let k = 0; k < 6; k++) {
      const a0 = k * PI / 3 + PI / 6;
      const a1 = (k + 1) * PI / 3 + PI / 6;
      const cx = Math.cos(a0) * 0.0772, cz = Math.sin(a0) * 0.0772;
      mb.surface((u, v) => {
        const th = u * TAU; const y = lerp(-0.124, -0.264, v);
        return L([cx + 0.0044 * Math.cos(th), y, cz + 0.0044 * Math.sin(th)]);
      }, { nu: isFP ? 6 : 4, nv: 1, mat: MAT.lanIron, ao: 0.78, weights: weightsFn, uvScale: [0.05, 0.2] });

      const ferruleYs = isFP ? [-0.130, -0.194, -0.258] : [-0.130, -0.258];
      for (const fy of ferruleYs) {
        const fr = (fy === -0.194) ? 0.0056 : 0.0062;
        superEllipsoid(mb, L([cx, fy, cz]), fr * sc, 0.0044 * sc, fr * sc, 0.72, 1.0, {
          nu: 8, nv: 3, mat: MAT.lanBrassBevel, ao: 0.95, weights: weightsFn
        });
      }
      if (isFP) {
        const exC = Math.cos(a0) * 0.091, ezC = Math.sin(a0) * 0.091;
        superEllipsoid(mb, L([exC, -0.115, ezC]), 0.0042 * sc, 0.0062 * sc, 0.0042 * sc, 0.72, 1.0, {
          nu: 7, nv: 3, mat: MAT.lanBrassBevel, ao: 0.96, weights: weightsFn
        });
      }

      const p0 = [Math.cos(a0) * 0.0745, 0, Math.sin(a0) * 0.0745];
      const p1 = [Math.cos(a1) * 0.0745, 0, Math.sin(a1) * 0.0745];
      const pm = [(p0[0] + p1[0]) * 0.5, 0, (p0[2] + p1[2]) * 0.5];
      const fIn = vnorm([-pm[0], 0, -pm[2]]);

      // Chamfered antique storm-glass housing rim bevels (flag=5: crisp physical isSmokedLanternGlass Fresnel speculars, ZERO opaque white bars!) + aged-bronze corner clips
      for (const edgeT of [0.045, 0.955]) {
        const ep = vlerp(p0, p1, edgeT);
        tubeSeg(mb, L([ep[0] + fIn[0] * 0.0022, -0.135, ep[2] + fIn[2] * 0.0022]), L([ep[0] + fIn[0] * 0.0022, -0.252, ep[2] + fIn[2] * 0.0022]), 0.0021 * sc, isFP ? 6 : 4, 1, MAT.lanGlassRim, 0.88, 0.0, weightsFn, 5);
        if (isFP) {
          const epIn = vlerp(p0, p1, edgeT === 0.045 ? 0.085 : 0.915);
          tubeSeg(mb, L([epIn[0] + fIn[0] * 0.0034, -0.137, epIn[2] + fIn[2] * 0.0034]), L([epIn[0] + fIn[0] * 0.0034, -0.250, epIn[2] + fIn[2] * 0.0034]), 0.0012 * sc, 5, 1, MAT.lanGlassRim, 0.92, 0.0, weightsFn, 5);
          const cp = vlerp(p0, p1, edgeT === 0.045 ? 0.08 : 0.92);
          for (const clipY of [-0.137, -0.249]) {
            superEllipsoid(mb, L([cp[0] - fIn[0] * 0.001, clipY, cp[2] - fIn[2] * 0.001]), 0.0033 * sc, 0.0027 * sc, 0.0033 * sc, 0.5, 0.5, {
              nu: 6, nv: 2, mat: MAT.lanBrassBevel, ao: 0.94, weights: weightsFn
            });
          }
        }
      }
      if (isFP) {
        // Horizontal mitered top & bottom beveled glass-pane chamfers catching warm candle & rainlight specular rims
        const gTop0 = vlerp(p0, p1, 0.08), gTop1 = vlerp(p0, p1, 0.92);
        tubeSeg(mb, L([gTop0[0] + fIn[0] * 0.0028, -0.138, gTop0[2] + fIn[2] * 0.0028]), L([gTop1[0] + fIn[0] * 0.0028, -0.138, gTop1[2] + fIn[2] * 0.0028]), 0.0014 * sc, 5, 1, MAT.lanGlassSoot, 0.80, 0.0, weightsFn, 5);
        tubeSeg(mb, L([gTop0[0] + fIn[0] * 0.0028, -0.249, gTop0[2] + fIn[2] * 0.0028]), L([gTop1[0] + fIn[0] * 0.0028, -0.249, gTop1[2] + fIn[2] * 0.0028]), 0.0015 * sc, 5, 1, MAT.lanGlassRim, 0.92, 0.0, weightsFn, 5);
      }

      // Slender brushed-brass gallery rings & Gothic filigree cusps
      tubeSeg(mb, L([p0[0], -0.131, p0[2]]), L([p1[0], -0.131, p1[2]]), 0.0021 * sc, isFP ? 6 : 4, 1, MAT.lanBrassBevel, 0.94, 0, weightsFn, 0);
      tubeSeg(mb, L([p0[0], -0.256, p0[2]]), L([p1[0], -0.256, p1[2]]), 0.0021 * sc, isFP ? 6 : 4, 1, MAT.lanBrassBevel, 0.94, 0, weightsFn, 0);
      tubeSeg(mb, L([p0[0], -0.238, p0[2]]), L([p1[0], -0.238, p1[2]]), 0.0014 * sc, 4, 1, MAT.lanBrass, 0.86, 0, weightsFn, 0);

      // Gothic pointed arch cusp filigree at top of pane
      tubeSeg(mb, L([p0[0], -0.158, p0[2]]), L([pm[0], -0.132, pm[2]]), 0.0016 * sc, 4, 1, MAT.lanBrass, 0.86, 0, weightsFn, 0);
      tubeSeg(mb, L([pm[0], -0.132, pm[2]]), L([p1[0], -0.158, p1[2]]), 0.0016 * sc, 4, 1, MAT.lanBrass, 0.86, 0, weightsFn, 0);
      if (isFP) {
        const pa = vlerp(p0, p1, 0.28), pb = vlerp(p0, p1, 0.72);
        tubeSeg(mb, L([pa[0], -0.144, pa[2]]), L([pm[0], -0.152, pm[2]]), 0.0012 * sc, 4, 1, MAT.lanBrass, 0.86, 0, weightsFn, 0);
        tubeSeg(mb, L([pm[0], -0.152, pm[2]]), L([pb[0], -0.144, pb[2]]), 0.0012 * sc, 4, 1, MAT.lanBrass, 0.86, 0, weightsFn, 0);
      }

      // Delicate lower diamond filigree struts
      tubeSeg(mb, L([p0[0], -0.228, p0[2]]), L([pm[0], -0.255, pm[2]]), 0.0014 * sc, 4, 1, MAT.lanBrass, 0.84, 0, weightsFn, 0);
      tubeSeg(mb, L([pm[0], -0.255, pm[2]]), L([p1[0], -0.228, p1[2]]), 0.0014 * sc, 4, 1, MAT.lanBrass, 0.84, 0, weightsFn, 0);

      // Hair-thin dark iron filigree mullions framing the flame cleanly without visual clutter
      for (const mT of [0.18, 0.82]) {
        const mp = vlerp(p0, p1, mT);
        tubeSeg(mb, L([mp[0], -0.136, mp[2]]), L([mp[0], -0.255, mp[2]]), 0.0011 * sc, 4, 1, MAT.lanIron, 0.78, 0, weightsFn, 0);
      }
    }

    // Stepped hexagonal base (aged bronze upper lip + dark wrought iron base)
    const base = [[0.058, -0.258], [0.084, -0.260], [0.094, -0.267], [0.094, -0.275], [0.086, -0.291], [0.050, -0.298], [0.012, -0.301], [0.0, -0.301]];
    const baseFn = (u, v) => {
      const [r, y] = crRow(base, v); const th = u * TAU; const rr = Math.max(0, r) * hexR(th);
      return L([rr * Math.cos(th), y, rr * Math.sin(th)]);
    };
    mb.surface(baseFn, {
      uSamples: hexUS, nv: 4, v0: 0.0, v1: 0.45,
      mat: (u, v) => lerpMat(MAT.lanBrass, MAT.lanBrassBevel, Math.exp(-Math.pow((v - 0.26) / 0.11, 2)) * 0.88),
      ao: (u, v) => 0.82 + 0.15 * Math.exp(-Math.pow((v - 0.26) / 0.11, 2)),
      weights: weightsFn, uvScale: [0.6, 0.2], outAt: [0.25, 0.5, [0, 0.3, 1]]
    });
    mb.surface(baseFn, { uSamples: hexUS, nv: isFP ? 4 : 3, v0: 0.45, v1: 1.0, mat: MAT.lanIron, ao: 0.76, weights: weightsFn, uvScale: [0.6, 0.2], outAt: [0.25, 0.5, [0, -0.3, 1]] });
    if (isFP) {
      for (let k = 0; k < 6; k += 2) {
        const a0 = k * PI / 3 + PI / 6;
        // Welded flush into underside of stepped iron base (zero floating gap)
        superEllipsoid(mb, L([Math.cos(a0) * 0.066, -0.2955, Math.sin(a0) * 0.066]), 0.0066 * sc, 0.0054 * sc, 0.0066 * sc, 0.75, 1.0, {
          nu: 6, nv: 2, mat: MAT.lanBrassBevel, ao: 0.88, weights: weightsFn
        });
      }
    }

    // Burnished inner brass candle cup & concave reflector saucer catching warm living candlelight
    const cupProf = [[0.0, -0.258], [0.032, -0.256], [0.035, -0.249], [0.024, -0.245], [0.016, -0.243], [0.0155, -0.234], [0.0125, -0.234], [0.012, -0.245]];
    mb.surface((u, v) => {
      const [r, y] = profAt(cupProf, v);
      const th = u * TAU;
      return L([r * Math.cos(th), y, r * Math.sin(th)]);
    }, { nu: isFP ? 16 : 10, nv: 7, mat: MAT.lanBrassInner, ao: 0.96, weights: weightsFn, uvScale: [0.24, 0.12], outAt: [0.0, 0.5, [1, 0.2, 0]] });

    // Natural tallow wax candle (warm translucent molten crown gradient, NOT a bright white neon tube!) + melted wax drips
    mb.surface((u, v) => {
      const th = u * TAU;
      const crown = v > 0.76 ? (v - 0.76) / 0.24 : 0;
      const rimWave = 0.0018 * Math.sin(th * 3.0 + 0.6) * smooth(0.55, 0.82, v);
      const y = lerp(-0.244, -0.213, Math.min(1, v / 0.80)) + rimWave - 0.0030 * crown * crown;
      const r = v > 0.80 ? 0.0118 * (1.0 - smooth(0.80, 1.0, v)) : (0.0118 + 0.0007 * Math.sin(th * 5.0) * smooth(0.3, 0.8, v));
      return L([r * Math.cos(th), y, r * Math.sin(th)]);
    }, {
      nu: isFP ? 14 : 8, nv: isFP ? 7 : 3,
      mat: (u, v) => lerpMat(MAT.wax, MAT.waxMolten, smooth(0.58, 0.96, v)),
      em: 0.09, flag: 1, ao: (u, v) => lerp(0.82, 0.98, smooth(0.35, 0.90, v)), weights: weightsFn, uvScale: [0.1, 0.05]
    });
    if (isFP) {
      // Translucent warm molten liquid-wax meniscus pool around wick base
      superEllipsoid(mb, L([0, -0.2146, 0]), 0.0088 * sc, 0.0014 * sc, 0.0088 * sc, 0.9, 1.0, {
        nu: 10, nv: 3, mat: MAT.waxMolten, em: 0.24, flag: 1, ao: 0.98, weights: weightsFn
      });
      const drips = [
        { ang: -2.15, len: 0.022, rad: 0.0023 },
        { ang: -1.42, len: 0.014, rad: 0.0019 },
        { ang: -0.58, len: 0.019, rad: 0.0021 },
        { ang: 1.05, len: 0.016, rad: 0.0020 },
        { ang: 2.55, len: 0.021, rad: 0.0022 }
      ];
      for (let di = 0; di < drips.length; di++) {
        const dp = drips[di];
        const dx = Math.cos(dp.ang) * 0.0120, dz = Math.sin(dp.ang) * 0.0120;
        tubeSeg(mb, L([dx, -0.215, dz]), L([dx * 1.05, -0.215 - dp.len, dz * 1.05]), dp.rad * 0.78 * sc, 5, 2, MAT.wax, 0.88, 0.05, weightsFn, 1);
        superEllipsoid(mb, L([dx * 1.06, -0.215 - dp.len, dz * 1.06]), dp.rad * sc, dp.rad * 1.35 * sc, dp.rad * sc, 0.9, 1.0, {
          nu: 5, nv: 3, mat: MAT.wax, em: 0.04, flag: 1, ao: 0.88, weights: weightsFn
        });
      }
    }
    // Charred curved cotton wick + living glowing orange-crimson ember coal tip
    tubeSeg(mb, L([0, -0.215, 0]), L([0.0014, -0.2058, 0.0008]), 0.0014 * sc, 5, 1, MAT.lanIronSoot, 0.35, 0, weightsFn, 0);
    superEllipsoid(mb, L([0.0014, -0.2054, 0.0008]), 0.0018 * sc, 0.0022 * sc, 0.0018 * sc, 1.0, 1.0, {
      nu: 6, nv: 3, mat: MAT.wickEmber, em: 3.6, flag: 3, ao: 1.0, weights: weightsFn
    });
    // Inner incandescent living candle core (cobalt-violet oxygen cup -> luminous warm 2650K gold heart)
    if (isFP) {
      superEllipsoid(mb, L([0.0005, -0.2002, 0.0003]), 0.0040 * sc, 0.0112 * sc, 0.0040 * sc, 1.0, 1.0, {
        nu: 12, nv: 7,
        mat: (u, v) => {
          if (v < 0.28) {
            const t = smooth(0.02, 0.28, v);
            return [5, lerp(0.32, 1.0, t), lerp(0.46, 0.90, t), lerp(0.94, 0.56, t)];
          }
          return [5, 1.0, lerp(0.92, 0.74, smooth(0.28, 0.95, v)), lerp(0.58, 0.28, smooth(0.28, 0.95, v))];
        },
        em: 7.4, flag: 3, ao: 1.0, weights: weightsFn,
        deform: (p) => {
          const upT = p[1] > 0 ? clamp(p[1] / (0.0112 * sc), 0, 1) : 0;
          const k = 1.0 - 0.55 * upT;
          return [p[0] * k + 0.0006 * sc * upT * upT, p[1], p[2] * k];
        }
      });
    }
    // Outer warm 2300K golden-amber layered flame mantle (blue-amber base -> rich amber body -> fiery crimson-orange soot tip)
    superEllipsoid(mb, L([0, -0.1965, 0]), 0.0074 * sc, 0.0195 * sc, 0.0074 * sc, 1.0, 1.0, {
      nu: isFP ? 16 : 8, nv: isFP ? 10 : 5,
      mat: (u, v) => {
        if (v < 0.22) {
          const t = smooth(0.03, 0.22, v);
          return [5, lerp(0.42, 1.0, t), lerp(0.48, 0.80, t), lerp(0.84, 0.34, t)];
        }
        return [5, 1.0, lerp(0.80, 0.28, smooth(0.24, 0.95, v)), lerp(0.34, 0.04, smooth(0.20, 0.88, v))];
      },
      em: isFP ? 5.8 : 5.6, flag: 3, ao: 1, weights: weightsFn,
      deform: (p) => {
        const upT = p[1] > 0 ? clamp(p[1] / (0.0195 * sc), 0, 1) : 0;
        const k = 1.0 - 0.66 * Math.pow(upT, 0.92);
        const swayX = 0.0014 * sc * upT * upT;
        return [p[0] * k + swayX, p[1], p[2] * k];
      }
    });
    return (-0.1965 + yShift) * sc;
  }

  // Sliding blackened-brass storm-shutter plates (flag = 4) that close over lantern glass in stealth (`X`)
  function buildLanternShutterGeo(mb, G, weightsFn, scale, isFP, shortBail) {
    const sc = scale || 1.0;
    const yShift = shortBail ? 0.032 : 0.0;
    const L = (p) => [G[0] + p[0] * sc, G[1] + (p[1] + yShift) * sc, G[2] + p[2] * sc];
    const hexUS = hexUSamples();

    // 1) Upper blackened-iron/bronze shutter drum (y = -0.130..-0.197, outer + inner wall cleanly inside filigree)
    const upProf = [[0.0642, -0.131], [0.0682, -0.131], [0.0684, -0.164], [0.0684, -0.196], [0.0642, -0.196], [0.0642, -0.131]];
    mb.surface((u, v) => {
      const [r, y] = profAt(upProf, v);
      const th = u * TAU;
      const rr = r * hexR(th);
      return L([rr * Math.cos(th), y, rr * Math.sin(th)]);
    }, {
      uSamples: hexUS, nv: 5, mat: MAT.shutter, flag: 4,
      ao: (u, v) => (v > 0.62 ? 0.28 : 0.52 + 0.06 * Math.sin(u * TAU * 6)),
      weights: weightsFn, uvScale: [0.5, 0.25], outAt: [0.25, 0.35, [0, 0, 1]]
    });

    // 2) Upper tarnished-brass beveled slide-rim lip (y = -0.195..-0.200)
    const upLip = [[0.0646, -0.195], [0.0702, -0.195], [0.0702, -0.200], [0.0646, -0.200]];
    mb.surface((u, v) => {
      const [r, y] = profAt(upLip, v);
      const th = u * TAU;
      const rr = r * hexR(th);
      return L([rr * Math.cos(th), y, rr * Math.sin(th)]);
    }, {
      uSamples: hexUS, nv: 3, mat: MAT.shutterTrim, flag: 4, ao: 0.76,
      weights: weightsFn, uvScale: [0.6, 0.08], outAt: [0.25, 0.5, [0, 0, 1]]
    });

    // 3) Lower blackened-iron/bronze shutter apron (y = -0.214..-0.256)
    const loProf = [[0.0642, -0.214], [0.0684, -0.214], [0.0684, -0.236], [0.0682, -0.256], [0.0642, -0.256], [0.0642, -0.214]];
    mb.surface((u, v) => {
      const [r, y] = profAt(loProf, v);
      const th = u * TAU;
      const rr = r * hexR(th);
      return L([rr * Math.cos(th), y, rr * Math.sin(th)]);
    }, {
      uSamples: hexUS, nv: 5, mat: MAT.shutter, flag: 4,
      ao: (u, v) => (v > 0.62 ? 0.26 : 0.48),
      weights: weightsFn, uvScale: [0.5, 0.20], outAt: [0.25, 0.35, [0, 0, 1]]
    });

    // 4) Lower tarnished-brass beveled rim lip (y = -0.211..-0.215)
    const loLip = [[0.0646, -0.211], [0.0702, -0.211], [0.0702, -0.215], [0.0646, -0.215]];
    mb.surface((u, v) => {
      const [r, y] = profAt(loLip, v);
      const th = u * TAU;
      const rr = r * hexR(th);
      return L([rr * Math.cos(th), y, rr * Math.sin(th)]);
    }, {
      uSamples: hexUS, nv: 3, mat: MAT.shutterTrim, flag: 4, ao: 0.74,
      weights: weightsFn, uvScale: [0.6, 0.08], outAt: [0.25, 0.5, [0, 0, 1]]
    });

    // 5) Outward/forward-facing blackout slit baffles (seal +Z & +X faces completely; leave narrow hooded peep-slit facing player eye!)
    for (const k of [0, 1, 5]) {
      const a0 = k * PI / 3 + PI / 6;
      const a1 = (k + 1) * PI / 3 + PI / 6;
      const p0x = Math.cos(a0) * 0.0680, p0z = Math.sin(a0) * 0.0680;
      const p1x = Math.cos(a1) * 0.0680, p1z = Math.sin(a1) * 0.0680;
      const nOut = vnorm([(p0x + p1x) * 0.5, 0, (p0z + p1z) * 0.5]);
      mb.surface((u, v) => {
        const x = lerp(p0x, p1x, u), z = lerp(p0z, p1z, u), y = lerp(-0.199, -0.214, v);
        return L([x, y, z]);
      }, {
        nu: 1, nv: 1, mat: MAT.shutter, flag: 4, ao: 0.52,
        weights: weightsFn, uvScale: [0.15, 0.06], outAt: [0.5, 0.5, nOut]
      });
    }

    // 6) FP mechanical brass slide-latch thumb tab & vertical guide rail on viewer-facing shutter panel
    if (isFP) {
      const thTab = -PI * 0.66;
      const rTab = 0.0695 * hexR(thTab);
      const tx = Math.cos(thTab) * rTab, tz = Math.sin(thTab) * rTab;
      const nx = Math.cos(thTab), nz = Math.sin(thTab);
      tubeSeg(mb, L([tx + nx * 0.002, -0.140, tz + nz * 0.002]), L([tx + nx * 0.002, -0.196, tz + nz * 0.002]),
        0.0022 * sc, 5, 1, MAT.shutterTrim, 0.84, 0, weightsFn, 4);
      superEllipsoid(mb, L([tx + nx * 0.005, -0.196, tz + nz * 0.005]), 0.0058 * sc, 0.0038 * sc, 0.0058 * sc, 0.72, 1.0, {
        nu: 6, nv: 3, mat: MAT.shutterTrim, flag: 4, ao: 0.86, weights: weightsFn
      });
    }
  }

  // Glistening raindrop meniscus beads perched on the FP brass lantern pagoda hood (active outdoors in rain)
  function buildFPLanternRainBeads(mb, G, weightsFn, scale, shortBail) {
    const sc = scale || 1.0;
    const yShift = shortBail ? 0.032 : 0.0;
    const L = (p) => [G[0] + p[0] * sc, G[1] + (p[1] + yShift) * sc, G[2] + p[2] * sc];
    const hood = [[0.0, -0.058], [0.010, -0.060], [0.012, -0.068], [0.020, -0.076], [0.036, -0.088], [0.062, -0.104], [0.086, -0.114], [0.094, -0.119], [0.091, -0.126], [0.074, -0.128], [0.058, -0.128]];
    // 18 staggered raindrop beads across the 6 pagoda roof facets & brass eave rim (flag = 2)
    const beadSpecs = [
      [0.12, 0.48, 0.0020], [0.45, 0.62, 0.0023], [0.78, 0.54, 0.0018],
      [1.18, 0.58, 0.0021], [1.55, 0.44, 0.0017], [1.88, 0.66, 0.0024],
      [2.24, 0.50, 0.0019], [2.62, 0.61, 0.0022], [2.98, 0.46, 0.0018],
      [3.35, 0.64, 0.0023], [3.72, 0.52, 0.0019], [4.08, 0.59, 0.0021],
      [4.46, 0.45, 0.0017], [4.82, 0.65, 0.0023], [5.18, 0.53, 0.0020],
      [5.54, 0.60, 0.0022], [5.90, 0.49, 0.0018], [0.85, 0.71, 0.0025]
    ];
    for (let bi = 0; bi < beadSpecs.length; bi++) {
      const th = beadSpecs[bi][0], v = beadSpecs[bi][1], br = beadSpecs[bi][2] * 0.88;
      const [r0, y0] = crRow(hood, v);
      const rr = Math.max(0, r0) * lerp(1, hexR(th), smooth(0.018, 0.040, r0));
      const bx = rr * Math.cos(th), bz = rr * Math.sin(th);
      const outN = vnorm([Math.cos(th) * 0.65, 0.76, Math.sin(th) * 0.65]);
      superEllipsoid(mb, L([bx + outN[0] * br * 0.30, y0 + outN[1] * br * 0.30, bz + outN[2] * br * 0.30]),
        br * 0.82 * sc, br * 1.15 * sc, br * 0.82 * sc, 1.0, 1.0, {
          nu: 6, nv: 3, mat: MAT.waterBead, em: 0.0, flag: 2, ao: 1.0, weights: weightsFn, uvScale: [0.02, 0.02],
          deform: (p) => { const k = p[1] > 0 ? 1 - 0.32 * clamp(p[1] / (br * 1.15 * sc), 0, 1) : 1; return [p[0] * k, p[1], p[2] * k]; }
        });
    }
    // Glistening outdoor raindrop beads clinging to rain-dampened FP dark-wool sleeve & kidskin glove back (FPB.armR)
    const slvA = [0.112, -0.172, -0.335], slvB = [0.022, -0.006, -0.050];
    const slvDir = vnorm(vsub(slvB, slvA));
    const slvEx = vnorm(vsub([1, 0, 0], vsc(slvDir, slvDir[0])));
    const slvEz = vnorm(vcross(slvDir, slvEx));
    const wArmR = () => [[FPB.armR, 1]];
    const sleeveBeads = [
      [0.14, 1.25, 0.0378, 0.0014], [0.18, 1.62, 0.0365, 0.0016], [0.22, 1.08, 0.0352, 0.0015],
      [0.25, 1.48, 0.0342, 0.0017], [0.285, 1.20, 0.0380, 0.0016], [0.305, 1.68, 0.0382, 0.0015]
    ];
    for (let si = 0; si < sleeveBeads.length; si++) {
      const sb = sleeveBeads[si], sPos = sb[0], th = sb[1], rS = sb[2], br = sb[3];
      const a = vadd(slvA, vsc(slvDir, sPos));
      const bp = vadd(a, vadd(vsc(slvEx, rS * Math.cos(th)), vsc(slvEz, rS * 1.04 * Math.sin(th))));
      superEllipsoid(mb, bp, br, br * 0.85, br, 1.0, 1.0, {
        nu: 5, nv: 3, mat: MAT.waterBead, em: 0.0, flag: 2, ao: 1.0, weights: wArmR, uvScale: [0.02, 0.02]
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Shared torso surface function (used by protagonist coat + lapel keepsake)
  // ---------------------------------------------------------------------------
  const torsoFn = (u, v) => {
    const r = crRow(TORSO, v);
    const y = r[0], a = r[1], b = r[2], zc = r[3], e = 2 / r[4];
    const th = u * TAU, c = Math.cos(th), s = Math.sin(th);
    let x = a * spow(c, e), z = zc + b * spow(s, e);
    // shoulder-blade fullness at the back, subtle chest drape at the front
    if (s < 0) z -= 0.006 * smooth(1.25, 1.40, y) * (1 - smooth(1.44, 1.50, y)) * Math.pow(-s, 2);
    // double-breasted lapel step + stitched storm-flap welt
    if (s > 0 && y > 1.15) {
      const xl = 0.018 + (y - 1.15) * 0.30;
      const ax = Math.abs(x);
      const lap = 0.0085 * smooth(xl - 0.005, xl + 0.004, ax) * (1 - smooth(xl + 0.052, xl + 0.088, ax)) * smooth(1.15, 1.21, y) * (1 - smooth(1.47, 1.51, y));
      const stitch = 0.0022 * Math.exp(-Math.pow((ax - (xl + 0.008)) / 0.004, 2)) * smooth(1.18, 1.24, y) * (1 - smooth(1.46, 1.50, y));
      z += (lap + stitch) * s;
      x += Math.sign(x) * lap * 0.22;
    }
    return [x, y, z];
  };

  // ---------------------------------------------------------------------------
  // Build the bind mesh (Third-Person Protagonist)
  // ---------------------------------------------------------------------------
  function buildBindMesh() {
    const mb = new MeshBuilder();

    // ---- 1. Tailored double-breasted Victorian greatcoat torso + rain-sheened turned lapels ----
    mb.surface(torsoFn, {
      nu: 28, nv: 15,
      mat: (u, v, p) => {
        const xl = 0.018 + Math.max(0, p[1] - 1.15) * 0.30;
        const ax = Math.abs(p[0]);
        const isLapelRoll = (p[2] > 0.04 && p[1] > 1.16 && p[1] < 1.50)
          ? smooth(xl - 0.004, xl + 0.010, ax) * (1 - smooth(xl + 0.050, xl + 0.082, ax))
          : 0;
        const shWet = smooth(1.34, 1.48, p[1]);
        const underCape = (p[2] < 0.02 || ax > 0.12) ? smooth(1.25, 1.38, p[1]) * (1 - smooth(1.45, 1.50, p[1])) : 0;
        const baseC = lerpMat(MAT.coat, MAT.coatDeep, underCape * 0.55);
        return lerpMat(baseC, MAT.coatWetCrown, clamp(0.68 * shWet + 0.74 * isLapelRoll, 0, 0.96));
      },
      uvScale: [7.7, 4.2],
      ao: (u, v, p) => {
        let a = 0.78 + 0.22 * smooth(0.98, 1.10, p[1]) - 0.14 * smooth(1.48, 1.53, p[1]);
        if (p[2] > 0.04 && p[1] > 1.15 && p[1] < 1.50) {
          const xl = 0.018 + (p[1] - 1.15) * 0.30;
          // Deepened lapel roll crease & center double-breasted overlap shadow
          a -= 0.19 * Math.exp(-Math.pow((Math.abs(p[0]) - xl) / 0.008, 2));
          a -= 0.12 * Math.exp(-Math.pow((p[0] - 0.028) / 0.007, 2)) * (1 - smooth(1.36, 1.44, p[1]));
        }
        return clamp(a, 0.40, 1.0);
      },
      weights: (u, v, p) => spineW(p[1], p[0])
    });

    // ---- 1b. Draped Victorian Storm-Capelet (rain-slicked shoulder mantle catching moonlight & streetlamp rim light) ----
    const capeGap = 1.56; // open front V (±44.7°) leaving lapels, 2×4 brass buttons, white rose & scarf tails 100% clear
    const capeFn = (u, v) => {
      const th = PI / 2 + capeGap / 2 + (TAU - capeGap) * u;
      const c = Math.cos(th), s = Math.sin(th);
      const backW = smooth(0.25, -0.45, s);
      const sideW = Math.abs(c);
      const edgeTuck = smooth(0.0, 0.14, u) * smooth(1.0, 0.86, u); // smoothly flush at open front edges (zero floating corner gaps!)
      const yTop = 1.496;
      const yBot = lerp(1.375, 1.242, backW) + 0.042 * smooth(0.18, 0.75, s);
      const isReturn = v > 0.88;
      const vf = isReturn ? lerp(1.0, 0.88, (v - 0.88) / 0.12) : (v / 0.88);
      const y = lerp(yTop, yBot, vf);
      const t = torsoAt(y, [0, 0, 0, 0]);
      const e = 2 / t[3];
      // Smoothly follow rounded shoulder slope downward (no flat epaulette shelf!)
      const shFollow = smooth(0.18, 0.72, vf) * sideW * 0.015;
      const flare = lerp(0.003, 0.010 + 0.020 * Math.pow(vf, 1.15) + shFollow, edgeTuck);
      const flute = (0.0062 * Math.cos(u * PI * 6.0) + 0.0028 * Math.cos(u * PI * 10.0)) * vf * vf * (0.35 + 0.65 * backW) * edgeTuck;
      const thickOff = isReturn ? -0.0045 * edgeTuck : 0.0;
      const aC = t[0] + flare + flute + thickOff;
      const bC = t[1] + flare * 0.88 + flute + thickOff;
      return [aC * spow(c, e), y, t[2] + bC * spow(s, e)];
    };
    mb.surface(capeFn, {
      nu: 28, nv: 10,
      mat: (u, v) => {
        if (v > 0.88) return MAT.coatDeep;
        const shCrown = 1.0 - smooth(0.08, 0.72, v);
        const fluteCrest = 0.5 + 0.5 * Math.cos(u * PI * 6.0);
        return lerpMat(MAT.coat, MAT.coatWetCrown, clamp(0.72 * shCrown + 0.28 * fluteCrest * smooth(0.2, 0.85, v), 0, 0.98));
      },
      uvScale: [6.8, 2.2],
      outAt: [0.5, 0.45, [0, 0, -1]],
      ao: (u, v) => {
        const fluteAO = 0.11 * (0.5 - 0.5 * Math.cos(u * PI * 6.0)) * smooth(0.25, 0.85, v);
        const hemLip = v > 0.88 ? 0.34 : (0.08 * smooth(0.76, 0.88, v));
        return clamp(0.92 - fluteAO - hemLip, 0.34, 1.0);
      },
      weights: (u, v, p) => spineW(p[1], p[0] * 0.72)
    });

    // ---- 2. Waist belt with 4 keeper loops + pronged brass buckle & 2×4 tarnished brass double-breasted buttons ----
    const beltProf = [[-0.004, -0.023], [0.0045, -0.021], [0.0072, -0.011], [0.0072, 0.011], [0.0045, 0.021], [-0.004, 0.023]];
    const beltY = 1.036;
    const tb = torsoAt(beltY, [0, 0, 0, 0]);
    const beltFn = (u, v) => {
      const [o, dy] = profAt(beltProf, v);
      const th = u * TAU, c = Math.cos(th), s = Math.sin(th), e = 2 / tb[3];
      const x = tb[0] * spow(c, e), z = tb[2] + tb[1] * spow(s, e);
      let nx = x / (tb[0] * tb[0]), nz = (z - tb[2]) / (tb[1] * tb[1]); const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
      const off = 0.004 + o;
      return [x + nx * off, beltY + dy, z + nz * off];
    };
    mb.surface(beltFn, {
      nu: 24, nv: 5, mat: MAT.coat, ao: 0.82, uvScale: [7.0, 0.35], outAt: [0.25, 0.5, [0, 0, 1]],
      weights: (u, v, p) => spineW(p[1])
    });
    // 4 tailored belt-keeper loops framing the waist belt
    for (const kth of [0.85, 2.29, 3.95, 5.47]) {
      const kc = Math.cos(kth), ks = Math.sin(kth), ke = 2 / tb[3];
      const kx = tb[0] * spow(kc, ke), kz = tb[2] + tb[1] * spow(ks, ke);
      let knx = kx / (tb[0] * tb[0]), knz = (kz - tb[2]) / (tb[1] * tb[1]); const knl = Math.hypot(knx, knz) || 1; knx /= knl; knz /= knl;
      tubeSeg(mb, [kx + knx * 0.013, beltY - 0.026, kz + knz * 0.013], [kx + knx * 0.013, beltY + 0.026, kz + knz * 0.013], 0.0042, 4, 1, MAT.coat, 0.78, 0, () => spineW(beltY), 0);
    }
    const zFront = (y, x) => { const t = torsoAt(y, [0, 0, 0, 0]); const n = t[3]; return t[2] + t[1] * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / t[0], n)), 1 / n); };
    const bz0 = zFront(beltY, 0) + 0.0148;
    superEllipsoid(mb, [0, beltY, bz0], 0.025, 0.022, 0.0048, 0.35, 0.35, {
      nu: 8, nv: 4, mat: MAT.brass, ao: 0.96, weights: () => [[B.pelvis, 1]]
    });
    // Buckle inner crossbar, central prong pin & polished catchlight frame
    tubeSeg(mb, [-0.021, beltY + 0.016, bz0 + 0.0032], [0.021, beltY + 0.016, bz0 + 0.0032], 0.0032, 4, 1, MAT.brass, 0.98, 0, () => [[B.pelvis, 1]], 0);
    tubeSeg(mb, [-0.021, beltY - 0.016, bz0 + 0.0032], [0.021, beltY - 0.016, bz0 + 0.0032], 0.0032, 4, 1, MAT.brass, 0.98, 0, () => [[B.pelvis, 1]], 0);
    tubeSeg(mb, [-0.016, beltY, bz0 + 0.0042], [0.014, beltY, bz0 + 0.0042], 0.0024, 4, 1, MAT.brass, 0.96, 0, () => [[B.pelvis, 1]], 0);
    // Double-breasted Victorian 2×4 tarnished brass buttons (gentle upward V-taper)
    const btnRows = [[1.095, 0.056], [1.180, 0.060], [1.265, 0.064], [1.350, 0.068]];
    for (let ri = 0; ri < btnRows.length; ri++) {
      const by = btnRows[ri][0], bAbs = btnRows[ri][1];
      for (const sx of [-1, 1]) {
        const bx = sx * bAbs;
        const bz = zFront(by, bx) + 0.0042;
        superEllipsoid(mb, [bx, by, bz], 0.0106, 0.0106, 0.0038, 0.72, 1.0, {
          nu: 7, nv: 3, mat: MAT.brass, ao: 0.92, weights: () => spineW(by)
        });
        superEllipsoid(mb, [bx, by, bz + 0.0028], 0.0054, 0.0054, 0.0018, 0.75, 1.0, {
          nu: 6, nv: 2, mat: MAT.shutterTrim, ao: 0.84, weights: () => spineW(by)
        });
      }
    }

    // ---- 3. Raised stitched wool storm-collar (high rear wrap, zero neck gap) --
    const collarFn = (u, v) => {
      const th = u * TAU, c = Math.cos(th), s = Math.sin(th);
      const front = Math.pow(Math.max(0, s), 1.55);
      const hh = lerp(0.146, 0.058, front);
      const a0 = 0.098, b0 = 0.092, zc = -0.005;
      let nx = c / a0, nz = s / b0; const nl = Math.hypot(nx, nz); nx /= nl; nz /= nl;
      const ph = v * TAU;
      const qo = 0.0062 * spow(Math.cos(ph), 0.5);
      const qu = (0.5 + 0.5 * spow(Math.sin(ph), 0.5)) * hh;
      const flare = 0.22 * (0.50 + 0.50 * (1 - front));
      const out = qo + qu * Math.tan(flare);
      return [a0 * c + nx * out, 1.487 + qu, zc + b0 * s + nz * out];
    };
    mb.surface(collarFn, {
      nu: 24, nv: 7, wrapV: true,
      mat: (u, v, p) => {
        const isOuter = Math.cos(v * TAU) >= 0;
        const rimCatch = smooth(1.52, 1.62, p[1]);
        return isOuter ? lerpMat(MAT.coat, MAT.coatWetCrown, rimCatch * 0.82) : MAT.coatDeep;
      },
      uvScale: [4.9, 1.05],
      ao: (u, v, p) => {
        const inner = Math.cos(v * TAU) < 0 ? 0.54 : 0.86;
        return clamp(inner + 0.16 * smooth(1.52, 1.62, p[1]), 0.42, 1.0);
      },
      weights: (u, v, p) => [[B.chest, 0.58 - 0.28 * smooth(1.50, 1.62, p[1])], [B.neck, 0.42 + 0.28 * smooth(1.50, 1.62, p[1])]]
    });

    // ---- 4. Crimson scarf: wrap + knot (tails are Verlet, see runtime) -----------
    const scarfFn = (u, v) => {
      const th = u * TAU, c = Math.cos(th), s = Math.sin(th);
      const yc = 1.562 - 0.014 * s;
      const a0 = 0.064, b0 = 0.066, zc = 0.010;
      let nx = c / a0, nz = s / b0; const nl = Math.hypot(nx, nz); nx /= nl; nz /= nl;
      const ph = v * TAU;
      const ro = 0.022 * Math.cos(ph) + 0.0016 * Math.cos(th * 5 + ph), ry = 0.036 * Math.sin(ph);
      return [a0 * c + nx * ro, yc + ry + 0.003 * Math.sin(th * 3), zc + b0 * s + nz * ro];
    };
    mb.surface(scarfFn, {
      nu: 16, nv: 5, wrapV: true, mat: MAT.scarf, uvScale: [4.2, 1.4], ao: 0.85,
      weights: (u, v, p) => [[B.neck, 0.7], [B.chest, 0.3]]
    });
    superEllipsoid(mb, [-0.002, 1.508, 0.095], 0.046, 0.034, 0.028, 0.85, 0.9, {
      nu: 8, nv: 5, mat: MAT.scarf, ao: 0.9, uvScale: [1.05, 0.70], weights: () => [[B.chest, 0.8], [B.neck, 0.2]],
      deform: (p) => [p[0] + p[1] * 0.22, p[1], p[2] + 0.004 * Math.sin(p[0] * 90)]
    });

    // ---- 5. Neck, Round 11 MakeHuman CC0 Hero Head/Eyes/Teeth/Brows/Lashes (with procedural fallback) + 32 Alpha Hair Cards ----
    const HC = [0, 1.690, 0.016];
    const headPoint = (u, v) => {
      const th = u * TAU, ph = -PI / 2 + PI * v;
      const cp = Math.cos(ph), sp = Math.sin(ph);
      const X = cp * Math.cos(th), Y = sp, Z = cp * Math.sin(th);
      const jaw = smooth(0.06, -0.86, Y);
      const back = smooth(0.15, -0.35, Z), front = smooth(-0.1, 0.4, Z);
      const rx = 0.080 * (1 - 0.165 * jaw);
      const ry = 0.1165;
      const rz = 0.0985 * (1 + 0.055 * back * smooth(-0.4, 0.4, Y) - 0.042 * front * jaw);
      const aX = Math.abs(X);
      const f2 = smooth(0.64, 0.96, Z);
      let d = 0;
      d += 0.0245 * Math.exp(-Math.pow(X / 0.096, 2) - Math.pow((Y + 0.085) / 0.21, 2)) * f2;
      d += 0.0148 * Math.exp(-Math.pow(X / 0.115, 2) - Math.pow((Y + 0.258) / 0.072, 2)) * f2;
      d += 0.0076 * Math.exp(-Math.pow((aX - 0.122) / 0.052, 2) - Math.pow((Y + 0.288) / 0.048, 2)) * f2;
      d -= 0.0056 * Math.exp(-Math.pow((aX - 0.070) / 0.040, 2) - Math.pow((Y + 0.328) / 0.028, 2)) * f2;
      d += 0.0098 * Math.exp(-Math.pow((Y - 0.205) / 0.085, 2)) * smooth(0.42, 0.90, Z);
      d -= 0.0132 * Math.exp(-Math.pow((aX - 0.355) / 0.132, 2) - Math.pow((Y - 0.068) / 0.078, 2)) * smooth(0.48, 0.85, Z);
      d -= 0.0046 * Math.exp(-Math.pow((aX - 0.72) / 0.13, 2) - Math.pow((Y - 0.24) / 0.13, 2)) * smooth(0.08, 0.54, Z);
      d += 0.0080 * Math.exp(-Math.pow((aX - 0.55) / 0.175, 2) - Math.pow((Y + 0.065) / 0.13, 2)) * smooth(0.16, 0.65, Z);
      d -= 0.0024 * Math.exp(-Math.pow((aX - 0.215 - Math.max(0, -Y - 0.18) * 0.24) / 0.042, 2) - Math.pow((Y + 0.32) / 0.14, 2)) * smooth(0.58, 0.92, Z);
      d -= 0.0052 * Math.exp(-Math.pow((aX - 0.49) / 0.14, 2) - Math.pow((Y + 0.33) / 0.14, 2)) * smooth(0.10, 0.65, Z);
      d += 0.0074 * Math.exp(-Math.pow((aX - 0.62) / 0.14, 2) - Math.pow((Y + 0.59) / 0.14, 2)) * smooth(-0.12, 0.46, Z);
      d -= 0.0036 * Math.exp(-Math.pow(X / 0.038, 2) - Math.pow((Y + 0.385) / 0.040, 2)) * f2;
      const cupid = 0.78 + 0.22 * Math.cos(clamp(X / 0.10, -1, 1) * PI);
      d += 0.0052 * cupid * Math.exp(-Math.pow(X / 0.195, 2) - Math.pow((Y + 0.448) / 0.030, 2)) * f2;
      d -= 0.0062 * Math.exp(-Math.pow(X / 0.215, 2) - Math.pow((Y + 0.482) / 0.018, 2)) * f2;
      d -= 0.0032 * Math.exp(-Math.pow((aX - 0.215) / 0.042, 2) - Math.pow((Y + 0.484) / 0.026, 2)) * f2;
      d += 0.0058 * Math.exp(-Math.pow(X / 0.175, 2) - Math.pow((Y + 0.522) / 0.034, 2)) * f2;
      d -= 0.0048 * Math.exp(-Math.pow(X / 0.23, 2) - Math.pow((Y + 0.618) / 0.045, 2)) * smooth(0.45, 0.90, Z);
      d += 0.0142 * Math.exp(-Math.pow(X / 0.25, 2) - Math.pow((Y + 0.790) / 0.120, 2)) * smooth(0.28, 0.84, Z);
      d -= 0.0014 * Math.exp(-Math.pow(X / 0.038, 2) - Math.pow((Y + 0.785) / 0.055, 2)) * smooth(0.55, 0.92, Z);
      const earBase = Math.exp(-Math.pow((Z + 0.08) / 0.13, 2) - Math.pow((Y - 0.01) / 0.16, 2)) * smooth(0.84, 0.97, aX);
      const earBowl = Math.exp(-Math.pow((Z + 0.05) / 0.06, 2) - Math.pow((Y - 0.01) / 0.08, 2)) * smooth(0.88, 0.98, aX);
      d += 0.0175 * earBase - 0.0045 * earBowl;
      return [HC[0] + rx * X + X * d, HC[1] + ry * Y + Y * d, HC[2] + rz * Z + Z * d];
    };
    const hasHumanAssets = !!(NS.HUMAN_ASSETS && typeof NS.HUMAN_ASSETS.getPreset === 'function');
    const charFlag = (NS.HUMAN_ASSETS && NS.HUMAN_ASSETS.CHAR_ATLAS_FLAG) || NS.CHAR_ATLAS_FLAG || 64;
    const scalpPt = (u, v, lift) => {
      const p = headPoint(u, v);
      const dir = vnorm(vsub(p, HC));
      // MakeHuman hero occiput extends ~11 mm further back (-Z) than the procedural fallback skull;
      // clear it smoothly behind the ears so Tier 1-2 occipital hair cards never sink inside the scalp.
      const occLift = hasHumanAssets ? 0.0135 * smooth(-0.10, -0.58, dir[2]) * smooth(1.57, 1.66, p[1]) : 0.0;
      return vadd(p, vsc(dir, lift + occLift));
    };
    const scalpOut = (u, v) => vnorm(vsub(headPoint(u, v), HC));

    let heroBlinkIdx = new Uint32Array(0);
    let heroBlinkDPos = new Float32Array(0);

    if (hasHumanAssets) {
      // Round 11: Real MakeHuman CC0 Hero 3P Head, Neck, Eyes, Teeth, Eyebrows & Eyelashes (100% native face topology!)
      const heroH = NS.HUMAN_ASSETS.getPreset('hero');
      const toneRec = (NS.CHAR_SKIN_TONES && NS.CHAR_SKIN_TONES.hero) || null;
      const skinTint = (toneRec && toneRec.tint) || heroH.meta.skinTone || [0.96, 0.91, 0.86];
      const eyeTint = (toneRec && toneRec.eyeTint) || heroH.meta.irisTone || [0.34, 0.23, 0.14];
      const browTint = (toneRec && toneRec.browTint) || [0.16, 0.13, 0.11];
      const H_DY = -0.002;
      const H_DZ = -0.050; // centers MakeHuman head+neck cleanly inside fedora crown, crimson scarf & raised storm-collar
      const hPos = heroH.pos, hNrm = heroH.nrm, hTan = heroH.tan, hUv = heroH.uv, hAo = heroH.ao, hPart = heroH.part, hIdx = heroH.idx;
      const vKeep = new Uint8Array(heroH.vCount);
      for (let i = 0; i < heroH.vCount; i++) {
        const pt = hPart[i];
        if (pt > 3) continue; // hands stay in tailored stitched kidskin gloves!
        const x = hPos[i * 3], y = hPos[i * 3 + 1] + H_DY;
        // Trim bare wide collarbone flange strictly below scarf/coat collar so zero skin pokes through wool coat!
        if (pt === 0 && (y < 1.505 || (y < 1.552 && Math.abs(x) > 0.068))) continue;
        vKeep[i] = 1;
      }
      const remap = new Int32Array(heroH.vCount);
      remap.fill(-1);
      for (let t = 0; t < heroH.iCount; t += 3) {
        const a = hIdx[t], b = hIdx[t + 1], c = hIdx[t + 2];
        if (!vKeep[a] || !vKeep[b] || !vKeep[c]) continue;
        const triV = [a, b, c];
        const outV = [0, 0, 0];
        for (let k = 0; k < 3; k++) {
          const src = triV[k];
          let dst = remap[src];
          if (dst < 0) {
            const o3 = src * 3, o4 = src * 4, o2 = src * 2;
            const px = hPos[o3], py = hPos[o3 + 1] + H_DY, pz = -hPos[o3 + 2] + H_DZ;
            const nx = hNrm[o3], ny = hNrm[o3 + 1], nz = -hNrm[o3 + 2];
            const tx = hTan[o4], ty = hTan[o4 + 1], tz = -hTan[o4 + 2], tw = hTan[o4 + 3] < 0 ? -1 : 1;
            const pt = hPart[src];
            let mat;
            let vAo = hAo[src];
            if (pt === 0) {
              // Darken strictly the hair-covered rear occipital scalp (behind ears z < -0.014) and inside hat crown (y > 1.752)
              // so layered alpha hair cards never reveal bright bare skull skin between strands.
              const scalpMask = Math.max(
                smooth(-0.014, -0.042, pz) * smooth(1.622, 1.660, py),
                smooth(1.752, 1.775, py)
              );
              const sr = lerp(skinTint[0], 0.14, scalpMask);
              const sg = lerp(skinTint[1], 0.11, scalpMask);
              const sb = lerp(skinTint[2], 0.10, scalpMask);
              mat = [charFlag + 0, sr, sg, sb];
              vAo *= lerp(1.0, 0.62, scalpMask);
            } else if (pt === 1) mat = [charFlag + 1, eyeTint[0], eyeTint[1], eyeTint[2]];
            else if (pt === 2) mat = [charFlag + 2, 0.95, 0.93, 0.88];
            else mat = [charFlag + 3, browTint[0], browTint[1], browTint[2]];
            let ws;
            if (pt === 0 && py < 1.615) {
              const tH = smooth(1.525, 1.615, py);
              ws = [[B.head, tH], [B.neck, 1.0 - tH]];
            } else {
              ws = [[B.head, 1]];
            }
            dst = mb.vert([px, py, pz], [nx, ny, nz], [tx, ty, tz], hUv[o2], hUv[o2 + 1], mat, vAo, 0.0, ws, 0, tw);
            remap[src] = dst;
          }
          outV[k] = dst;
        }
        // Z-flip into model space + Mw Z-flip into world space = det(+1), so preserve exact CCW order
        mb.I.push(outV[0], outV[1], outV[2]);
      }
      // Map hero blink morph target indices cleanly to mb vertex indices (zero-GC blinking in skinAll!)
      if (heroH.morphs && heroH.morphs.blink && heroH.morphs.blink.idx.length > 0) {
        const bm = heroH.morphs.blink;
        const bIdxArr = [], bDelArr = [];
        for (let i = 0; i < bm.idx.length; i++) {
          const dst = remap[bm.idx[i]];
          if (dst >= 0) {
            bIdxArr.push(dst);
            bDelArr.push(bm.dPos[i * 3], bm.dPos[i * 3 + 1], -bm.dPos[i * 3 + 2]);
          }
        }
        heroBlinkIdx = new Uint32Array(bIdxArr);
        heroBlinkDPos = new Float32Array(bDelArr);
      }
    } else {
      // Standalone procedural fallback when human_assets.js is not loaded
      mb.surface((u, v) => {
        const th = u * TAU; const y = lerp(1.47, 1.645, v);
        const flare = 1.0 + 0.05 * Math.pow(1 - v, 2);
        return [0.0465 * flare * Math.cos(th), y, 0.006 + 0.049 * flare * Math.sin(th)];
      }, {
        nu: 16, nv: 3, mat: MAT.skin, uvScale: [0.10, 0.10],
        ao: (u, v) => clamp(0.42 + 0.34 * smooth(0.10, 0.82, v) - 0.14 * smooth(0.76, 1.0, v), 0.30, 0.86),
        weights: (u, v, p) => [[B.neck, 1 - smooth(1.53, 1.62, p[1])], [B.head, smooth(1.53, 1.62, p[1])]]
      });
      const headShadeDrop = (u, v) => {
        const th = u * TAU, ph = -PI / 2 + PI * v;
        const cp = Math.cos(ph), X = cp * Math.cos(th), Y = Math.sin(ph), Z = cp * Math.sin(th), aX = Math.abs(X);
        let drop = 0;
        drop += 0.62 * Math.exp(-Math.pow((aX - 0.355) / 0.125, 2) - Math.pow((Y - 0.068) / 0.078, 2)) * smooth(0.46, 0.86, Z);
        drop += 0.28 * Math.exp(-Math.pow((aX - 0.29) / 0.22, 2) - Math.pow((Y - 0.155) / 0.058, 2)) * smooth(0.52, 0.90, Z);
        drop += 0.34 * Math.exp(-Math.pow((aX - 0.140) / 0.068, 2) - Math.pow((Y + 0.10) / 0.190, 2)) * smooth(0.58, 0.94, Z);
        drop += 0.52 * Math.exp(-Math.pow(X / 0.19, 2) - Math.pow((Y + 0.335) / 0.052, 2)) * smooth(0.58, 0.92, Z);
        drop += 0.54 * Math.exp(-Math.pow(X / 0.205, 2) - Math.pow((Y + 0.482) / 0.024, 2)) * smooth(0.62, 0.92, Z);
        drop += 0.46 * smooth(0.34, 0.72, Y) + 0.48 * smooth(-0.50, -0.92, Y);
        return clamp(drop, 0, 0.88);
      };
      const headAO = (u, v) => clamp(1.0 - headShadeDrop(u, v) * 1.12, 0.16, 1.0);
      const headMat = (u, v) => {
        const th = u * TAU, ph = -PI / 2 + PI * v;
        const cp = Math.cos(ph), X = cp * Math.cos(th), Y = Math.sin(ph), Z = cp * Math.sin(th);
        const s = clamp(1.0 - headShadeDrop(u, v) * 0.52, 0.42, 1.0);
        const lipMask = Math.exp(-Math.pow(X / 0.195, 2) - Math.pow((Y + 0.484) / 0.056, 2)) * smooth(0.66, 0.95, Z);
        return [21, 0.52 * s * (1.0 - 0.10 * lipMask), 0.37 * s * (1.0 - 0.38 * lipMask), 0.28 * s * (1.0 - 0.36 * lipMask)];
      };
      mb.surface(headPoint, { nu: 36, nv: 28, v0: 0.04, v1: 0.86, mat: (u, v) => headMat(u, v), uvScale: [0.12, 0.12], ao: (u, v) => headAO(u, v), weights: () => [[B.head, 1]] });
      for (const sx of [-1, 1]) {
        const ex = sx * 0.0305, ey = 1.6980, ez = 0.0968;
        superEllipsoid(mb, [ex, ey, ez], 0.0110, 0.0058, 0.0086, 1.0, 1.0, { nu: 10, nv: 6, mat: MAT.sclera, em: 0.0, ao: 0.64, uvScale: [0.02, 0.02], weights: () => [[B.head, 1]] });
        superEllipsoid(mb, [ex, ey - 0.0002, ez + 0.0052], 0.0056, 0.0056, 0.0040, 1.0, 1.0, { nu: 10, nv: 5, mat: MAT.iris, ao: 0.62, uvScale: [0.08, 0.08], rot: rotY(-sx * 0.14), weights: () => [[B.head, 1]] });
        superEllipsoid(mb, [ex, ey - 0.0002, ez + 0.0079], 0.0025, 0.0025, 0.0019, 1.0, 1.0, { nu: 8, nv: 4, mat: MAT.pupil, ao: 0.50, uvScale: [0.05, 0.05], rot: rotY(-sx * 0.14), weights: () => [[B.head, 1]] });
      }
    }

    // Layered 3D sculpted hair cards/strands (32 overlapping lenticular cards in 3 tiers):
    // When Round 11 Character Atlas is present, routes to alpha-tested Hair Cards (layer 68, Kajiya-Kay anisotropic)!
    const hairW = (u, v, p) => {
      const t = smooth(1.58, 1.645, p[1]);
      return [[B.head, 0.55 + 0.45 * t], [B.neck, 0.45 * (1 - t)]];
    };
    let hairCardSeq = 0;
    const emitHairCard = (opts) => {
      const nu = opts.nu || 5, nv = opts.nv || 5;
      const spine = opts.spine;
      const outFn = opts.out;
      const w0 = opts.w0 || 0.014, wTip = opts.wTip || 0.0014;
      const t0 = opts.t0 || 0.0034, tTip = opts.tTip || 0.0005;
      const cup = opts.cup !== undefined ? opts.cup : 0.0022;
      const shade = opts.shade || 1.0;
      const slot = (opts.slot !== undefined ? opts.slot : (hairCardSeq++ % 3));
      const useAlphaHair = hasHumanAssets && !opts.opaqueBase;
      const hairBase = (NS.CHAR_SKIN_TONES && NS.CHAR_SKIN_TONES.hero && NS.CHAR_SKIN_TONES.hero.hairTint) || [0.16, 0.13, 0.12];
      const mat = useAlphaHair
        ? [charFlag + 4, clamp(hairBase[0] * 1.15 * shade, 0.04, 0.95), clamp(hairBase[1] * 1.15 * shade, 0.04, 0.95), clamp(hairBase[2] * 1.15 * shade, 0.04, 0.95)]
        : [22, (opts.opaqueBase ? 0.14 : 0.25) * shade, (opts.opaqueBase ? 0.11 : 0.205) * shade, (opts.opaqueBase ? 0.105 : 0.195) * shade];
      const rootAO = opts.rootAO !== undefined ? opts.rootAO : 0.26;
      const midAO = opts.midAO !== undefined ? opts.midAO : 0.68;
      const tipAO = opts.tipAO !== undefined ? opts.tipAO : 0.40;
      const wFn = opts.weights || hairW;
      const eps = 0.015;
      const fn = (u, v) => {
        const p = spine(v);
        const pa = spine(Math.max(0, v - eps)), pb = spine(Math.min(1, v + eps));
        const tang = vnorm(vsub(pb, pa));
        const outRaw = outFn(v);
        const outDot = vdot(outRaw, tang);
        const outN = vnorm([outRaw[0] - tang[0] * outDot, outRaw[1] - tang[1] * outDot, outRaw[2] - tang[2] * outDot]);
        const sideN = vnorm(vcross(tang, outN));
        const wEnv = (0.86 + 0.22 * Math.sin(v * PI * 0.72)) * (1.0 - Math.pow(v, 1.85)) + (wTip / Math.max(1e-4, w0)) * Math.pow(v, 1.85);
        const halfW = w0 * wEnv;
        const halfT = lerp(t0, tTip, Math.pow(v, 1.25));
        const th = u * TAU;
        const cs = Math.cos(th), sn = Math.sin(th);
        const sOff = halfW * cs;
        const nOff = (sn >= 0 ? halfT * Math.pow(sn, 0.85) : halfT * 0.52 * sn) - cup * (cs * cs) * (1.0 - 0.65 * v);
        return [
          p[0] + sideN[0] * sOff + outN[0] * nOff,
          p[1] + sideN[1] * sOff + outN[1] * nOff,
          p[2] + sideN[2] * sOff + outN[2] * nOff
        ];
      };
      const slotU0 = slot * 0.25 + 0.004;
      const slotW = 0.242;
      mb.surface(fn, {
        nu, nv, mat,
        uvScale: [opts.uvU || 0.35, opts.uvV || 0.85],
        uvFn: useAlphaHair ? ((u, v) => [slotU0 + (0.5 + 0.47 * Math.cos(u * TAU)) * slotW, 0.996 - 0.242 * v]) : null,
        outAt: [0.25, 0.45, outFn(0.45)],
        ao: (u, v) => {
          const ridge = 0.5 + 0.5 * Math.sin(u * TAU);
          const along = v < 0.45 ? lerp(rootAO, midAO, smooth(0.0, 0.45, v)) : lerp(midAO, tipAO, smooth(0.45, 1.0, v));
          return clamp(along * (0.56 + 0.50 * ridge), 0.16, 0.90);
        },
        weights: wFn
      });
    };

    // Tier 1: 9 overlapping wide foundation cards hugging the occipital/parietal skull inside the hat crown (zero bald gaps)
    const baseCards = [
      { u0: 0.480, u1: 0.525, v0: 0.72, v1: 0.47, w0: 0.020, lift: 0.0038, sh: 0.86 },
      { u0: 0.540, u1: 0.565, v0: 0.74, v1: 0.34, w0: 0.023, lift: 0.0046, sh: 0.92 },
      { u0: 0.605, u1: 0.618, v0: 0.75, v1: 0.22, w0: 0.025, lift: 0.0052, sh: 0.88 },
      { u0: 0.675, u1: 0.680, v0: 0.75, v1: 0.18, w0: 0.026, lift: 0.0055, sh: 0.95 },
      { u0: 0.750, u1: 0.750, v0: 0.75, v1: 0.17, w0: 0.027, lift: 0.0058, sh: 0.90 },
      { u0: 0.825, u1: 0.820, v0: 0.75, v1: 0.18, w0: 0.026, lift: 0.0055, sh: 0.94 },
      { u0: 0.895, u1: 0.882, v0: 0.75, v1: 0.22, w0: 0.025, lift: 0.0052, sh: 0.89 },
      { u0: 0.960, u1: 0.935, v0: 0.74, v1: 0.34, w0: 0.023, lift: 0.0046, sh: 0.91 },
      { u0: 1.020, u1: 0.975, v0: 0.72, v1: 0.47, w0: 0.020, lift: 0.0038, sh: 0.86 }
    ];
    for (let bi = 0; bi < baseCards.length; bi++) {
      const bc = baseCards[bi];
      emitHairCard({
        nu: 4, nv: 4, w0: bc.w0 * 1.38, wTip: 0.0115, t0: 0.0036, tTip: 0.0016, cup: 0.0024,
        opaqueBase: true, shade: bc.sh, rootAO: 0.20, midAO: 0.50, tipAO: 0.34, uvU: 0.45, uvV: 0.80,
        spine: (t) => {
          const uu = lerp(bc.u0, bc.u1, t);
          const vv = lerp(bc.v0, bc.v1, t);
          const lft = (bc.lift + 0.0025) * (0.55 + 0.45 * smooth(0.15, 0.55, t));
          return scalpPt(uu, vv, lft);
        },
        out: (t) => scalpOut(lerp(bc.u0, bc.u1, t), lerp(bc.v0, bc.v1, t))
      });
    }

    // Tier 2: 13 staggered rain-damp S-wave cascading locks sweeping from under the fedora brim behind the ears & into the storm-collar
    const midLocks = [
      { u0: 0.525, u1: 0.565, yEnd: 1.622, w0: 0.0125, lift: 0.0075, zKick: -0.014, wave:  0.005, ph: 0.4, sh: 1.04 },
      { u0: 0.562, u1: 0.588, yEnd: 1.600, w0: 0.0145, lift: 0.0095, zKick: -0.018, wave: -0.006, ph: 1.2, sh: 0.92 },
      { u0: 0.600, u1: 0.612, yEnd: 1.584, w0: 0.0155, lift: 0.0110, zKick: -0.018, wave:  0.007, ph: 2.1, sh: 1.12 },
      { u0: 0.638, u1: 0.644, yEnd: 1.594, w0: 0.0138, lift: 0.0102, zKick: -0.016, wave: -0.005, ph: 0.7, sh: 0.88 },
      { u0: 0.675, u1: 0.678, yEnd: 1.574, w0: 0.0162, lift: 0.0120, zKick: -0.020, wave:  0.006, ph: 1.8, sh: 1.08 },
      { u0: 0.712, u1: 0.714, yEnd: 1.586, w0: 0.0148, lift: 0.0108, zKick: -0.017, wave: -0.006, ph: 2.8, sh: 0.94 },
      { u0: 0.750, u1: 0.750, yEnd: 1.570, w0: 0.0168, lift: 0.0126, zKick: -0.021, wave:  0.005, ph: 0.2, sh: 1.10 },
      { u0: 0.788, u1: 0.786, yEnd: 1.588, w0: 0.0148, lift: 0.0108, zKick: -0.017, wave: -0.006, ph: 1.5, sh: 0.90 },
      { u0: 0.825, u1: 0.822, yEnd: 1.575, w0: 0.0162, lift: 0.0120, zKick: -0.020, wave:  0.006, ph: 2.5, sh: 1.06 },
      { u0: 0.862, u1: 0.856, yEnd: 1.595, w0: 0.0138, lift: 0.0102, zKick: -0.016, wave: -0.005, ph: 0.9, sh: 0.92 },
      { u0: 0.900, u1: 0.888, yEnd: 1.585, w0: 0.0155, lift: 0.0110, zKick: -0.018, wave:  0.007, ph: 2.0, sh: 1.12 },
      { u0: 0.938, u1: 0.912, yEnd: 1.602, w0: 0.0145, lift: 0.0095, zKick: -0.018, wave: -0.006, ph: 0.5, sh: 0.90 },
      { u0: 0.975, u1: 0.935, yEnd: 1.622, w0: 0.0125, lift: 0.0075, zKick: -0.014, wave:  0.005, ph: 1.7, sh: 1.04 }
    ];
    for (let li = 0; li < midLocks.length; li++) {
      const lk = midLocks[li];
      // Anchor smoothly inside crown (v=0.71) then drape past occiput (v=0.42) down to collar (yEnd)
      const pAnchor = scalpPt(lk.u0, 0.71, 0.0028);
      const pMid = scalpPt(lerp(lk.u0, lk.u1, 0.55), 0.44, lk.lift);
      const outMid = scalpOut(lerp(lk.u0, lk.u1, 0.55), 0.44);
      const pTip = [
        pMid[0] * 0.84 + lk.wave * 0.45,
        lk.yEnd,
        Math.min(pMid[2] + lk.zKick * 0.35, -0.072 + 0.016 * Math.abs(lk.u0 - 0.75) / 0.23)
      ];
      emitHairCard({
        nu: 6, nv: 5, w0: lk.w0, wTip: 0.0014, t0: 0.0038, tTip: 0.0006, cup: 0.0024,
        shade: lk.sh, rootAO: 0.24, midAO: 0.72, tipAO: 0.42, uvU: 0.34, uvV: 0.95,
        spine: (t) => {
          // Quadratic Bezier through pAnchor -> pMid -> pTip plus subtle damp S-wave & collar flare
          const s = 1 - t;
          const x = s * s * pAnchor[0] + 2 * s * t * pMid[0] + t * t * pTip[0] + lk.wave * Math.sin(t * PI * 1.45 + lk.ph) * smooth(0.18, 0.85, t);
          const y = s * s * pAnchor[1] + 2 * s * t * pMid[1] + t * t * pTip[1];
          const flare = Math.sin(t * PI) * smooth(0.22, 0.78, t);
          const z = s * s * pAnchor[2] + 2 * s * t * pMid[2] + t * t * pTip[2] + lk.zKick * 0.38 * flare;
          return [x, y, z];
        },
        out: (t) => {
          const outT = vnorm([outMid[0], outMid[1] * (1 - 0.55 * t) - 0.14 * t, Math.min(-0.35, outMid[2] - 0.35 * t)]);
          return outT;
        }
      });
    }

    // Tier 3: 6 foreground rain-damp temple/parted-brow hairline cards + 4 layered tapered sideburns (gap-free framing under fedora brim!)
    const frontWisps = [
      // Left brow/temple romantic swept locks beneath tilted-up left fedora brim (-X side)
      { u0: 0.430, u1: 0.472, v0: 0.705, v1: 0.485, w0: 0.0145, lift0: 0.0038, lift1: 0.0072, sh: 0.96 },
      { u0: 0.382, u1: 0.440, v0: 0.700, v1: 0.535, w0: 0.0128, lift0: 0.0042, lift1: 0.0080, sh: 1.08 },
      { u0: 0.320, u1: 0.390, v0: 0.695, v1: 0.585, w0: 0.0105, lift0: 0.0040, lift1: 0.0072, sh: 1.14 },
      // Right temple/brow swept locks beneath lower-tilted right brim (+X side)
      { u0: 1.070, u1: 1.028, v0: 0.695, v1: 0.485, w0: 0.0145, lift0: 0.0038, lift1: 0.0070, sh: 0.94 },
      { u0: 1.118, u1: 1.060, v0: 0.690, v1: 0.535, w0: 0.0125, lift0: 0.0040, lift1: 0.0074, sh: 1.06 },
      { u0: 1.175, u1: 1.110, v0: 0.688, v1: 0.590, w0: 0.0100, lift0: 0.0038, lift1: 0.0068, sh: 1.10 }
    ];
    for (let fi = 0; fi < frontWisps.length; fi++) {
      const fw = frontWisps[fi];
      emitHairCard({
        nu: 5, nv: 4, w0: fw.w0, wTip: 0.0012, t0: 0.0028, tTip: 0.0005, cup: 0.0016,
        shade: fw.sh, rootAO: 0.24, midAO: 0.66, tipAO: 0.44, uvU: 0.28, uvV: 0.62,
        weights: () => [[B.head, 1]],
        spine: (t) => {
          const uu = lerp(fw.u0, fw.u1, t) + (fw.u0 < 0.75 ? -0.012 : 0.012) * Math.sin(t * PI);
          const vv = lerp(fw.v0, fw.v1, t);
          const lft = lerp(fw.lift0, fw.lift1, Math.sin(t * PI * 0.75));
          return scalpPt(uu, vv, lft);
        },
        out: (t) => scalpOut(lerp(fw.u0, fw.u1, t), lerp(fw.v0, fw.v1, t))
      });
    }
    // 4 layered tapered sideburns framing both ears (main temporal sideburn + slender forward cheek wisp)
    for (const sx of [-1, 1]) {
      const uMain = sx < 0 ? 0.462 : 1.038;
      const uSlim = sx < 0 ? 0.442 : 1.058;
      emitHairCard({
        nu: 5, nv: 4, w0: 0.0092, wTip: 0.0012, t0: 0.0028, tTip: 0.0005, cup: 0.0014,
        shade: 0.94, rootAO: 0.28, midAO: 0.58, tipAO: 0.40, uvU: 0.24, uvV: 0.55,
        weights: () => [[B.head, 1]],
        spine: (t) => scalpPt(uMain + sx * 0.006 * t, lerp(0.615, 0.305, t), lerp(0.0040, 0.0020, t)),
        out: (t) => scalpOut(uMain, lerp(0.615, 0.305, t))
      });
      emitHairCard({
        nu: 4, nv: 4, w0: 0.0056, wTip: 0.0010, t0: 0.0020, tTip: 0.0004, cup: 0.0010,
        shade: 1.04, rootAO: 0.30, midAO: 0.62, tipAO: 0.44, uvU: 0.20, uvV: 0.50,
        weights: () => [[B.head, 1]],
        spine: (t) => scalpPt(uSlim + sx * 0.008 * t, lerp(0.585, 0.345, t), lerp(0.0046, 0.0024, t)),
        out: (t) => scalpOut(uSlim, lerp(0.585, 0.345, t))
      });
    }

    // Fedora (snap brim, deep pinched teardrop crown, dark silk ribbon contrast, dark under-brim AO)
    const HAT = [
      [0.090, -0.002], [0.140, -0.006], [0.178, -0.006], [0.1910, 0.000], [0.1845, 0.0072], [0.145, 0.0092],
      [0.113, 0.0115], [0.1015, 0.0185], [0.1034, 0.022], [0.1038, 0.036], [0.1008, 0.040], [0.0995, 0.062],
      [0.0962, 0.088], [0.0890, 0.110], [0.0735, 0.1255], [0.040, 0.1285], [0.0, 0.1195]
    ];
    const HB = [0, 1.751, 0.008];
    const hatRot = m3Mul(rotX(0.042), rotZ(-0.032));
    const hatPoint = (u, v) => {
      const pr = crRow(HAT, v);
      let r = pr[0], y = pr[1];
      const th = u * TAU, c = Math.cos(th), s = Math.sin(th);
      const pin = 0.0165 * smooth(0.048, 0.112, y) * (Math.exp(-Math.pow(wrapA(th - (PI / 2 - 0.60)) / 0.28, 2)) + Math.exp(-Math.pow(wrapA(th - (PI / 2 + 0.60)) / 0.28, 2)));
      r = Math.max(0, r - pin * Math.min(1, r / 0.06));
      const x = r * c, z = r * s * 1.13;
      const bw = smooth(0.112, 0.19, r);
      y += bw * (0.021 * c * c - 0.0095 * Math.max(0, s) * Math.max(0, s) + 0.005 * Math.max(0, -s));
      y -= 0.0155 * Math.exp(-Math.pow(x / 0.029, 2)) * smooth(0.096, 0.124, pr[1]);
      return vadd(HB, m3V(hatRot, [x, y, z]));
    };
    const hatVS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11.5, 13, 14.5, 16].map((k) => k / 16);
    mb.surface(hatPoint, {
      nu: 26, vSamples: hatVS,
      mat: (u, v) => {
        const pr = crRow(HAT, v);
        if (pr[1] < 0.005 && pr[0] > 0.095) return MAT.coatDeep;
        const wetTop = smooth(0.006, 0.095, pr[1]) + 0.55 * smooth(0.115, 0.185, pr[0]) * (pr[1] >= 0.005 ? 1 : 0);
        return lerpMat(MAT.hat, MAT.hatCrownWet, clamp(wetTop, 0, 0.92));
      },
      uvScale: [5.6, 2.1], outAt: [0.0, 11 / 16, [1, 0, 0]],
      ao: (u, v) => {
        const pr = crRow(HAT, v);
        if (pr[1] < 0.005 && pr[0] > 0.095) return 0.16 + 0.18 * smooth(0.095, 0.19, pr[0]); // deeply shadowed wet under-brim AO
        if (pr[1] > 0.095) return 0.68 + 0.18 * smooth(0.02, 0.08, pr[0]); // crown crease shadow
        return 0.90;
      },
      weights: () => [[B.head, 1]]
    });
    // Separate slightly-proud silk grosgrain hatband (zero cross-layer interpolation between MAT.hat L7 & MAT.band L4!)
    const hatBandVS = [7.3 / 16, 7.8 / 16, 9.0 / 16, 10.0 / 16, 10.3 / 16];
    mb.surface((u, v) => {
      const pr = crRow(HAT, v);
      const edgeTuck = (v <= 7.45 / 16 || v >= 10.15 / 16) ? -0.0006 : 0.0020;
      let r = pr[0] + edgeTuck;
      const y = pr[1];
      const th = u * TAU, c = Math.cos(th), s = Math.sin(th);
      const pin = 0.0165 * smooth(0.048, 0.112, y) * (Math.exp(-Math.pow(wrapA(th - (PI / 2 - 0.60)) / 0.28, 2)) + Math.exp(-Math.pow(wrapA(th - (PI / 2 + 0.60)) / 0.28, 2)));
      r = Math.max(0, r - pin * Math.min(1, r / 0.06));
      return vadd(HB, m3V(hatRot, [r * c, y, r * s * 1.13]));
    }, {
      nu: 26, vSamples: hatBandVS, mat: MAT.band,
      uvScale: [5.6, 0.4], outAt: [0.0, 0.5, [1, 0, 0]],
      ao: 0.88,
      weights: () => [[B.head, 1]]
    });
    // Folded Noctavian silk grosgrain ribbon bow knot on left side of fedora hatband
    const bowCenter = vadd(HB, m3V(hatRot, [-0.1055, 0.029, 0.014]));
    superEllipsoid(mb, bowCenter, 0.0042, 0.0105, 0.0065, 0.65, 0.65, {
      nu: 6, nv: 3, mat: MAT.band, ao: 0.82, rot: hatRot, weights: () => [[B.head, 1]]
    });
    for (const sz of [-1, 1]) {
      superEllipsoid(mb, vadd(HB, m3V(hatRot, [-0.1045, 0.029, 0.014 + sz * 0.016])), 0.0038, 0.0115, 0.0135, 0.60, 0.72, {
        nu: 6, nv: 3, mat: MAT.band, ao: 0.86, rot: hatRot, weights: () => [[B.head, 1]]
      });
    }

    // ---- 6. Sleeves with rain-sheened shoulder crowns, stitched cuff rims & articulated gloved hands -----------
    for (const [side, j, bu, bf, bh] of [[-1, JL, B.uarmL, B.farmL, B.handL], [1, JR, B.uarmR, B.farmR, B.handR]]) {
      chainLoft(mb, {
        chain: [j.sh, j.el, j.wr], dome: 0.028, sEnd: L_UARM + L_FARM + 0.012, lip: 0.012, ellZ: 1.08,
        prof: [[0, 0.069], [0.10, 0.066], [0.20, 0.063], [0.296, 0.058], [0.40, 0.054], [0.50, 0.050], [0.530, 0.0575], [0.562, 0.059], [0.568, 0.057]],
        nu: 18, nv: 10,
        mat: (u, v) => {
          const outCrown = smooth(-0.2, 0.8, side * Math.cos(u * TAU));
          const shCrown = 1.0 - smooth(0.08, 0.46, v);
          const cuffEdge = Math.exp(-Math.pow((v - 0.88) / 0.04, 2));
          return lerpMat(MAT.coat, MAT.coatWetCrown, clamp(outCrown * (0.28 + 0.56 * shCrown) + 0.42 * cuffEdge, 0, 0.94));
        },
        uvScale: [3.15, 4.2],
        ao: (u, v) => 0.86 - 0.14 * smooth(0.84, 0.90, v) - 0.22 * (v > 0.93 ? 1 : 0),
        weights: (s, k) => { const t = smooth(k[1] - 0.045, k[1] + 0.045, s); return [[bu, 1 - t], [bf, t]]; }
      });
      const hp = BIND.pos[bh], hr = BIND.rot[bh];
      // Stitched sleeve cuff button
      superEllipsoid(mb, vadd(hp, m3V(hr, [side * 0.052, 0.026, -0.014])), 0.0055, 0.0055, 0.0032, 0.8, 1.0, {
        nu: 5, nv: 2, mat: MAT.button, ao: 0.92, weights: () => [[bf, 1]]
      });
      buildArticulatedHand(mb, hp, hr, side, side > 0 ? 0.96 : 0.36, bh, bf);
    }

    // ---- 7. Trousers (pelvis seat + legs), boots -----------------------------------
    superEllipsoid(mb, [0, 0.938, -0.004], 0.130, 0.064, 0.088, 0.95, 0.9, {
      nu: 12, nv: 6, mat: MAT.trousers, uvScale: [1.05, 0.70], ao: 0.65, weights: () => [[B.pelvis, 1]]
    });
    for (const [side, j, bt, bs, bf] of [[-1, JL, B.thighL, B.shinL, B.footL], [1, JR, B.thighR, B.shinR, B.footR]]) {
      chainLoft(mb, {
        chain: [j.hip, j.knee, j.ankle], sStart: 0.045, dome: 0.018, sEnd: 0.775, lip: 0.012, ellZ: 1.03, crease: 0.0020,
        prof: [[0, 0.068], [0.15, 0.068], [0.30, 0.065], [0.428, 0.060], [0.55, 0.056], [0.68, 0.054], [0.76, 0.057], [0.775, 0.058]],
        nu: 16, nv: 7, mat: MAT.trousers, uvScale: [3.15, 5.6], ao: (u, v) => 0.7 + 0.3 * smooth(0.2, 0.6, v),
        weights: (s, k) => {
          const t = smooth(k[1] - 0.05, k[1] + 0.05, s); return [[bt, 1 - t], [bs, t]];
        }
      });
      const ax = j.ankle;
      mb.surface((u, v) => {
        const th = u * TAU, y = lerp(0.215, 0.068, v);
        const r = lerp(0.047, 0.044, v);
        return [ax[0] + r * Math.cos(th), y, ax[2] + 0.004 + r * 1.06 * Math.sin(th)];
      }, {
        nu: 16, nv: 3, mat: MAT.boot, ao: 0.8, uvScale: [0.3, 0.15],
        weights: (u, v, p) => { const t = smooth(0.15, 0.09, p[1]); return [[bs, 1 - t], [bf, t]]; }
      });
      // Twin contoured calfskin boot buckle straps & lateral tarnished-brass buckles (comfortably inside shin cloth capsules!)
      for (const strapY of [0.128, 0.194]) {
        const sr = strapY > 0.16 ? 0.0485 : 0.0468;
        const sw = (u, v, p) => { const t = smooth(0.15, 0.09, p[1]); return [[bs, 1 - t], [bf, t]]; };
        mb.surface((u, v) => {
          const th = u * TAU;
          const dy = lerp(-0.0085, 0.0085, v);
          const rr = sr + 0.0022 * Math.sin(v * PI);
          return [ax[0] + rr * Math.cos(th), strapY + dy, ax[2] + 0.004 + rr * 1.06 * Math.sin(th)];
        }, {
          nu: 16, nv: 3, mat: MAT.boot, ao: (u, v) => (v < 0.18 || v > 0.82 ? 0.58 : 0.86),
          uvScale: [0.25, 0.05], weights: sw, outAt: [0.0, 0.5, [1, 0, 0]]
        });
        // Lateral rectangular tarnished-brass buckle frame on outer face of each boot strap
        superEllipsoid(mb, [ax[0] + side * (sr + 0.0038), strapY, ax[2] + 0.006], 0.0032, 0.0112, 0.0096, 0.38, 0.38, {
          nu: 6, nv: 3, mat: MAT.brass, ao: 0.94, weights: () => { const t = smooth(0.15, 0.09, strapY); return [[bs, 1 - t], [bf, t]]; }
        });
      }
      const W = [[0, 0.031], [0.1, 0.036], [0.22, 0.038], [0.4, 0.040], [0.55, 0.044], [0.68, 0.047], [0.80, 0.046], [0.9, 0.043], [1.0, 0.038]];
      const HT = [[0, 0.030], [0.15, 0.046], [0.28, 0.044], [0.42, 0.020], [0.55, -0.010], [0.68, -0.028], [0.80, -0.036], [0.9, -0.040], [1.0, -0.044]];
      const footFn = (u, v) => {
        const zf = lerp(-0.080, 0.207, v);
        let e = 1;
        if (v < 0.1) e = Math.sqrt(Math.max(0, 1 - Math.pow((0.1 - v) / 0.1, 2)));
        else if (v > 0.90) e = Math.pow(Math.max(0, 1 - Math.pow((v - 0.90) / 0.10, 2)), 0.35);
        const yb = -ANKLE_H + 0.007 * smooth(0.80, 1.0, v);
        const yt = linTab(HT, v, 1);
        const hw = linTab(W, v, 1) * e;
        const hh = 0.5 * (yt - yb) * Math.pow(e, 0.5);
        const yc = 0.5 * (yt + yb);
        const th = u * TAU;
        const x = hw * spow(Math.cos(th), 0.66) + side * 0.004 * smooth(0.5, 0.9, v);
        let y = yc + hh * spow(Math.sin(th), 0.66);
        y = Math.max(y, -ANKLE_H + (v > 0.8 ? 0.007 * smooth(0.80, 1.0, v) : 0));
        return [ax[0] + x, ax[1] + y, ax[2] + zf];
      };
      mb.surface(footFn, {
        nu: 16, nv: 8, mat: (u, v, p) => (p[1] < 0.012 + 0.007 * smooth(0.8, 1, v) ? MAT.sole : MAT.boot),
        uvScale: [0.3, 0.3], ao: (u, v, p) => 0.65 + 0.35 * smooth(0.0, 0.03, p[1]),
        weights: () => [[bf, 1]]
      });
    }

    // ---- 8. Intricate transparent filigree brass lantern + stealth storm shutter ----
    buildLanternGeo(mb, BIND.pos[B.lantern], () => [[B.lantern, 1]], 1.0, false);
    const shutterIdxStart = mb.I.length;
    buildLanternShutterGeo(mb, BIND.pos[B.lantern], () => [[B.lantern, 1]], 1.0, false, false);

    // ---- compile ------------------------------------------------------------------
    const nV = mb.n;
    return {
      nV,
      shutterIdxStart,
      hasHumanHead: hasHumanAssets,
      heroBlinkIdx,
      heroBlinkDPos,
      P: new Float32Array(mb.P), N: new Float32Array(mb.N), T: new Float32Array(mb.T), TW: new Int8Array(mb.TW),
      A: new Float32Array(mb.A), BI: new Uint8Array(mb.BI), BW: new Float32Array(mb.BW), F: new Uint8Array(mb.F),
      I: new Uint32Array(mb.I)
    };
  }

  // ---------------------------------------------------------------------------
  // Build dedicated First-Person Viewmodel Bind Mesh
  // Bones: 0 = armR (right sleeve/cuff/glove), 1 = lantern, 2 = armL (door-push/held), 3 = heldItem
  // ---------------------------------------------------------------------------
  const FPB = { armR: 0, lantern: 1, armL: 2, heldItem: 3 };
  const FP_NB = 4;
  const FP_LANTERN_SCALE = 0.575; // ~15% smaller on screen for crisp photoreal 1P sightline
  let FP_FLAME_LOCAL_Y = -0.095;
  const FP_WICK_LOCAL_Y = (-0.207 + 0.032) * FP_LANTERN_SCALE;
  const FP_SHUTTER_TOP_Y = (-0.129 + 0.032) * FP_LANTERN_SCALE;

  function buildFPHeldItems(mb, boneIdx) {
    const wFn = () => [[boneIdx, 1]];
    const ranges = {};
    const beginRange = (k) => { ranges[k] = { start: mb.I.length, end: mb.I.length }; };
    const endRange = (k) => { ranges[k].end = mb.I.length; };

    // 1) Glass wine/spirits bottle (held upright in left gloved palm)
    beginRange('bottle');
    const bProf = [
      [0.0, -0.055], [0.033, -0.055], [0.034, -0.048], [0.034, 0.055],
      [0.030, 0.082], [0.014, 0.112], [0.012, 0.165], [0.014, 0.172], [0.011, 0.174], [0.0, 0.174]
    ];
    mb.surface((u, v) => {
      const [r, y] = crRow(bProf, v);
      const th = u * TAU;
      return [r * Math.cos(th), y, r * Math.sin(th)];
    }, { nu: 14, nv: 10, mat: MAT.bottleGlass, ao: 0.90, uvScale: [0.6, 0.8], outAt: [0, 0.4, [1, 0, 0]], weights: wFn });
    mb.surface((u, v) => {
      const th = u * TAU;
      const y = lerp(-0.020, 0.040, v);
      return [0.0352 * Math.cos(th), y, 0.0352 * Math.sin(th)];
    }, { nu: 12, nv: 2, mat: MAT.parchment, ao: 0.92, uvScale: [0.4, 0.3], outAt: [0, 0.5, [1, 0, 0]], weights: wFn });
    tubeSeg(mb, [0, 0.170, 0], [0, 0.188, 0], 0.0095, 6, 1, MAT.wood, 0.86, 0, wFn, 0);
    endRange('bottle');

    // 2) Brass handbell
    beginRange('bell');
    tubeSeg(mb, [0, -0.025, 0], [0, 0.065, 0], 0.011, 8, 2, MAT.wood, 0.85, 0, wFn, 0);
    superEllipsoid(mb, [0, 0.068, 0], 0.014, 0.010, 0.014, 0.8, 1.0, { nu: 8, nv: 3, mat: MAT.brass, ao: 0.95, weights: wFn });
    const bellProf = [[0.0, 0.072], [0.016, 0.072], [0.024, 0.095], [0.032, 0.125], [0.044, 0.148], [0.048, 0.155], [0.044, 0.157], [0.028, 0.132], [0.0, 0.092]];
    mb.surface((u, v) => {
      const [r, y] = crRow(bellProf, v);
      const th = u * TAU;
      return [r * Math.cos(th), y, r * Math.sin(th)];
    }, { nu: 14, nv: 8, mat: MAT.brass, ao: 0.94, uvScale: [0.8, 0.6], outAt: [0, 0.4, [1, 0, 0]], weights: wFn });
    superEllipsoid(mb, [0, 0.142, 0], 0.008, 0.008, 0.008, 0.9, 1.0, { nu: 6, nv: 3, mat: MAT.iron, ao: 0.88, weights: wFn });
    endRange('bell');

    // 3) Antique brass pocket watch
    beginRange('watch');
    superEllipsoid(mb, [0, 0.026, 0], 0.032, 0.032, 0.009, 0.7, 1.0, { nu: 14, nv: 5, mat: MAT.brass, ao: 0.95, weights: wFn });
    superEllipsoid(mb, [0, 0.026, 0.007], 0.026, 0.026, 0.003, 0.9, 1.0, { nu: 12, nv: 4, mat: MAT.parchment, ao: 0.96, weights: wFn });
    tubeSeg(mb, [0, 0.026, 0.011], [0.008, 0.042, 0.011], 0.0014, 4, 1, MAT.iron, 0.8, 0, wFn, 0);
    tubeSeg(mb, [0, 0.026, 0.011], [0.016, 0.022, 0.011], 0.0014, 4, 1, MAT.iron, 0.8, 0, wFn, 0);
    superEllipsoid(mb, [0, 0.064, 0], 0.006, 0.008, 0.005, 0.8, 1.0, { nu: 6, nv: 3, mat: MAT.brass, ao: 0.94, weights: wFn });
    endRange('watch');

    // 4) Inlaid mahogany & brass music box
    beginRange('music_box');
    superEllipsoid(mb, [0, 0.022, 0], 0.046, 0.026, 0.034, 0.32, 0.32, { nu: 10, nv: 5, mat: MAT.wood, ao: 0.88, weights: wFn });
    superEllipsoid(mb, [0, 0.048, 0], 0.048, 0.005, 0.036, 0.35, 0.35, { nu: 10, nv: 4, mat: MAT.brass, ao: 0.94, weights: wFn });
    superEllipsoid(mb, [0, 0.030, 0.036], 0.010, 0.008, 0.003, 0.6, 0.8, { nu: 6, nv: 3, mat: MAT.brass, ao: 0.96, weights: wFn });
    endRange('music_box');

    // 5) Hot espresso demitasse cup & saucer
    beginRange('espresso');
    const saucerProf = [[0, -0.012], [0.042, -0.010], [0.056, 0.002], [0.053, 0.005], [0.036, -0.005], [0, -0.006]];
    mb.surface((u, v) => {
      const [r, y] = crRow(saucerProf, v);
      const th = u * TAU;
      return [r * Math.cos(th), y, r * Math.sin(th)];
    }, { nu: 14, nv: 5, mat: MAT.whiteRose, ao: 0.94, outAt: [0, 0.3, [0, 1, 0]], weights: wFn });
    const cupProf = [[0, -0.004], [0.022, -0.004], [0.030, 0.025], [0.033, 0.048], [0.030, 0.049], [0.026, 0.025], [0.018, 0.002], [0, 0.002]];
    mb.surface((u, v) => {
      const [r, y] = crRow(cupProf, v);
      const th = u * TAU;
      return [r * Math.cos(th), y, r * Math.sin(th)];
    }, { nu: 14, nv: 7, mat: MAT.whiteRose, ao: 0.92, outAt: [0, 0.3, [1, 0, 0]], weights: wFn });
    superEllipsoid(mb, [0, 0.039, 0], 0.027, 0.002, 0.027, 0.9, 1.0, { nu: 10, nv: 3, mat: MAT.espressoDark, ao: 0.9, weights: wFn });
    tubeSeg(mb, [-0.031, 0.038, 0], [-0.045, 0.026, 0], 0.0032, 4, 1, MAT.whiteRose, 0.9, 0, wFn, 0);
    tubeSeg(mb, [-0.045, 0.026, 0], [-0.026, 0.012, 0], 0.0032, 4, 1, MAT.whiteRose, 0.9, 0, wFn, 0);
    endRange('espresso');

    // 6) Wax candle on brass chamberstick
    beginRange('candle');
    const trayProf = [[0, -0.012], [0.046, -0.010], [0.052, 0.003], [0.049, 0.005], [0.040, -0.006], [0, -0.006]];
    mb.surface((u, v) => {
      const [r, y] = crRow(trayProf, v);
      const th = u * TAU;
      return [r * Math.cos(th), y, r * Math.sin(th)];
    }, { nu: 14, nv: 5, mat: MAT.brass, ao: 0.93, outAt: [0, 0.3, [0, 1, 0]], weights: wFn });
    mb.surface((u, v) => {
      const th = u * TAU;
      const y = lerp(-0.005, 0.115, v);
      const r = v > 0.90 ? 0.013 * Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.90) / 0.10, 2))) : 0.013;
      return [r * Math.cos(th), y, r * Math.sin(th)];
    }, { nu: 10, nv: 4, mat: MAT.wax, em: 0.45, ao: 0.95, weights: wFn });
    tubeSeg(mb, [0, 0.112, 0], [0, 0.123, 0], 0.0016, 4, 1, MAT.iron, 0.6, 0, wFn, 0);
    superEllipsoid(mb, [0, 0.136, 0], 0.0075, 0.018, 0.0075, 1.0, 1.0, {
      nu: 8, nv: 5,
      mat: (u, v) => [5, 1.0, lerp(0.94, 0.58, smooth(0.2, 0.92, v)), lerp(0.76, 0.14, smooth(0.15, 0.85, v))],
      em: 6.2, flag: 1, ao: 1.0, weights: wFn,
      deform: (p) => { const k = p[1] > 0 ? 1 - 0.58 * (p[1] / 0.018) : 1; return [p[0] * k, p[1], p[2] * k]; }
    });
    endRange('candle');

    // 7) Vintage leather book
    beginRange('book');
    superEllipsoid(mb, [-0.022, 0.022, 0], 0.026, 0.005, 0.042, 0.3, 0.3, { nu: 8, nv: 4, mat: MAT.glove, ao: 0.88, rot: rotZ(0.24), weights: wFn });
    superEllipsoid(mb, [0.022, 0.022, 0], 0.026, 0.005, 0.042, 0.3, 0.3, { nu: 8, nv: 4, mat: MAT.glove, ao: 0.88, rot: rotZ(-0.24), weights: wFn });
    superEllipsoid(mb, [-0.020, 0.027, 0], 0.023, 0.004, 0.039, 0.35, 0.35, { nu: 8, nv: 3, mat: MAT.parchment, ao: 0.94, rot: rotZ(0.22), weights: wFn });
    superEllipsoid(mb, [0.020, 0.027, 0], 0.023, 0.004, 0.039, 0.35, 0.35, { nu: 8, nv: 3, mat: MAT.parchment, ao: 0.94, rot: rotZ(-0.22), weights: wFn });
    endRange('book');

    // 8) Crime clipping
    beginRange('clipping');
    superEllipsoid(mb, [0, 0.035, 0], 0.038, 0.052, 0.0022, 0.3, 0.3, { nu: 8, nv: 4, mat: MAT.parchment, ao: 0.95, rot: rotX(-0.28), weights: wFn });
    endRange('clipping');

    // 9) Stamina tonic vial
    beginRange('stamina_vial');
    mb.surface((u, v) => {
      const y = lerp(-0.035, 0.055, v);
      const r = v < 0.72 ? 0.017 : lerp(0.017, 0.009, (v - 0.72) / 0.28);
      const th = u * TAU;
      return [r * Math.cos(th), y, r * Math.sin(th)];
    }, { nu: 10, nv: 6, mat: MAT.vialLiquid, em: 0.48, ao: 0.92, outAt: [0, 0.4, [1, 0, 0]], weights: wFn });
    superEllipsoid(mb, [0, 0.062, 0], 0.010, 0.009, 0.010, 0.8, 1.0, { nu: 6, nv: 3, mat: MAT.brass, ao: 0.95, weights: wFn });
    endRange('stamina_vial');

    // 10) Black rain umbrella — OPEN overhead (held high above camera eye so center screen is clear)
    beginRange('umbrella_open');
    tubeSeg(mb, [0, -0.06, 0], [0, 0.56, 0], 0.0075, 8, 2, MAT.wood, 0.86, 0, wFn, 0);
    tubeSeg(mb, [0, 0.56, 0], [0, 0.64, 0], 0.0055, 6, 1, MAT.brass, 0.94, 0, wFn, 0);
    // Scalloped canopy high above camera eye-line (local y = 0.36..0.56)
    mb.surface((u, v) => {
      const th = u * TAU;
      const r = v * 0.46;
      const scallop = 0.014 * Math.pow(v, 1.7) * Math.abs(Math.sin(th * 4.0));
      const y = 0.56 - 0.19 * Math.pow(v, 1.55) - scallop;
      return [r * Math.cos(th), y, r * Math.sin(th)];
    }, { nu: 16, nv: 5, mat: MAT.umbrellaCloth, ao: (u, v) => 0.45 + 0.35 * v, uvScale: [3.0, 1.4], outAt: [0, 0.5, [0, -1, 0]], weights: wFn });
    endRange('umbrella_open');

    // 11) Black rain umbrella — FURLED cane
    beginRange('umbrella_closed');
    tubeSeg(mb, [0, -0.06, 0], [0, 0.03, 0], 0.009, 6, 1, MAT.wood, 0.88, 0, wFn, 0);
    mb.surface((u, v) => {
      const y = lerp(0.03, 0.46, v);
      const r = lerp(0.022, 0.008, v);
      const th = u * TAU;
      return [r * Math.cos(th), y, r * Math.sin(th)];
    }, { nu: 10, nv: 4, mat: MAT.umbrellaCloth, ao: 0.82, outAt: [0, 0.5, [1, 0, 0]], weights: wFn });
    tubeSeg(mb, [0, 0.46, 0], [0, 0.52, 0], 0.005, 6, 1, MAT.brass, 0.94, 0, wFn, 0);
    endRange('umbrella_closed');

    return ranges;
  }

  function buildFPBindMesh() {
    const mb = new MeshBuilder();
    const I3 = m3I();

    // ---- 0. Right tailored forearm/cuff + stitched leather glove gripping lantern bail around [0, 0, 0] --
    buildFPLanternGripHand(mb, FPB.armR);

    // ---- 1. Hero FP aged-bronze & wrought-iron filigree lantern (~15% smaller, open transparent glass) -----------
    FP_FLAME_LOCAL_Y = buildLanternGeo(mb, [0, 0, 0], () => [[FPB.lantern, 1]], FP_LANTERN_SCALE, true, true);

    const armLIdxStart = mb.I.length;

    // ---- 2. Left slim tailored forearm sleeve + 3 horn buttons + ivory French cuff w/ cufflink + slim poised glove -------
    chainLoft(mb, {
      chain: [[0, 0.28, 0], [0, 0.016, 0]], dome: 0.016, sEnd: 0.268, lip: 0.008, ellZ: 1.04,
      prof: [[0, 0.042], [0.10, 0.039], [0.20, 0.035], [0.235, 0.033], [0.252, 0.0375], [0.264, 0.038], [0.268, 0.035]],
      nu: 22, nv: 10, mat: MAT.fpCoat, uvScale: [3.0, 3.8],
      ao: (u, v) => 0.86 - 0.18 * Math.exp(-Math.pow((v - 0.78) / 0.035, 2)) - 0.24 * (v > 0.93 ? 1 : 0),
      weights: () => [[FPB.armL, 1]]
    });
    chainLoft(mb, {
      chain: [[0, 0.032, 0], [0, 0.004, 0]], dome: 0.003, sEnd: 0.030, lip: 0.003, ellZ: 1.03,
      prof: [[0, 0.0265], [0.016, 0.0258], [0.030, 0.0250]],
      nu: 18, nv: 4, mat: MAT.cuffLinen, uvScale: [1.0, 0.5],
      ao: (u, v) => 0.72 + 0.22 * smooth(0.2, 0.88, v),
      weights: () => [[FPB.armL, 1]]
    });
    superEllipsoid(mb, [-0.0278, 0.015, -0.005], 0.0036, 0.0044, 0.0044, 0.45, 0.45, {
      nu: 8, nv: 3, mat: MAT.lanBrass, ao: 0.92, weights: () => [[FPB.armL, 1]]
    });
    superEllipsoid(mb, [-0.0292, 0.015, -0.005], 0.0024, 0.0030, 0.0030, 0.55, 0.55, {
      nu: 8, nv: 3, mat: MAT.onyx, ao: 0.90, weights: () => [[FPB.armL, 1]]
    });
    for (let bi = 0; bi < 3; bi++) {
      const bp = [-0.0365 - bi * 0.0004, 0.024 + bi * 0.015, -0.010];
      superEllipsoid(mb, bp, 0.0038, 0.0038, 0.0022, 0.72, 1.0, {
        nu: 7, nv: 3, mat: MAT.button, ao: 0.88, weights: () => [[FPB.armL, 1]]
      });
      superEllipsoid(mb, [bp[0] - 0.0009, bp[1], bp[2] + 0.0004], 0.0024, 0.0024, 0.0012, 0.72, 1.0, {
        nu: 6, nv: 2, mat: MAT.lanBrass, ao: 0.90, weights: () => [[FPB.armL, 1]]
      });
    }
    buildArticulatedHand(mb, [0, 0.008, 0], I3, -1, 0.28, FPB.armL, null, {
      scale: 0.68, uvScale: [1.6, 1.6], tightArch: true
    });

    // ---- 3. Dynamic raindrop beads perched on the FP brass lantern hood (active outdoors in rain) ----
    const rainBeadsIdxStart = mb.I.length;
    buildFPLanternRainBeads(mb, [0, 0, 0], () => [[FPB.lantern, 1]], FP_LANTERN_SCALE, true);

    // ---- 4. Left-hand FP held items (umbrella, bottle, bell, watch, music_box, espresso, candle, book, clipping, stamina_vial) ----
    const heldItemsIdxStart = mb.I.length;
    const heldItemRanges = buildFPHeldItems(mb, FPB.heldItem);

    // ---- 5. Sliding dark blackened-brass storm-shutter plates (active in stealth `X`) ----
    const shutterIdxStart = mb.I.length;
    buildLanternShutterGeo(mb, [0, 0, 0], () => [[FPB.lantern, 1]], FP_LANTERN_SCALE, true, true);

    return {
      nV: mb.n,
      armLIdxStart,
      rainBeadsIdxStart,
      heldItemsIdxStart,
      heldItemRanges,
      shutterIdxStart,
      P: new Float32Array(mb.P), N: new Float32Array(mb.N), T: new Float32Array(mb.T),
      A: new Float32Array(mb.A), BI: new Uint8Array(mb.BI), BW: new Float32Array(mb.BW), F: new Uint8Array(mb.F),
      I: new Uint32Array(mb.I)
    };
  }

  // ---------------------------------------------------------------------------
  // Build White-Rose Lapel Keepsake Bind Mesh (Act 6 coat chest toggle)
  // ---------------------------------------------------------------------------
  function buildRoseBindMesh() {
    const mb = new MeshBuilder();
    const u0 = 0.342, v0 = 0.475;
    const p0 = torsoFn(u0, v0);
    const pu = vsub(torsoFn(u0 + 1e-4, v0), torsoFn(u0 - 1e-4, v0));
    const pv = vsub(torsoFn(u0, v0 + 1e-4), torsoFn(u0, v0 - 1e-4));
    let nOut = vnorm(vcross(pv, pu));
    if (nOut[2] < 0) nOut = vsc(nOut, -1);
    const upDir = vnorm(vsub(pv, vsc(nOut, vdot(pv, nOut))));
    const rightDir = vnorm(vcross(upDir, nOut));
    const pinMat = m3Cols(rightDir, upDir, nOut);
    const pBase = vadd(p0, vsc(nOut, 0.0028));
    const toPin = (lx, ly, lz) => vadd(pBase, m3V(pinMat, [lx, ly, lz]));
    const pinWeights = spineW(p0[1], p0[0]);
    const pinW = () => pinWeights;

    // Silver brooch mount disc & delicate lapel stem
    superEllipsoid(mb, toPin(0, 0, 0.0012), 0.0082, 0.0082, 0.0020, 0.8, 1.0, {
      nu: 8, nv: 3, mat: MAT.silverPin, ao: 0.90, rot: pinMat, weights: pinW
    });
    tubeSeg(mb, toPin(-0.0025, -0.005, 0.0012), toPin(-0.0085, -0.022, 0.0008), 0.0013, 4, 1, MAT.silverPin, 0.88, 0, pinW, 0);

    // Closed watertight curved petal / sepal leaf builder
    const emitCurvedBlade = (ang, r0, r1, width, thick, zBase, zTip, cup, nu, nv, mat, aoBase) => {
      const ca0 = Math.cos(ang), sa0 = Math.sin(ang);
      mb.surface((u, v) => {
        const rad = lerp(r0, r1, v);
        const w = width * (0.20 + 0.80 * Math.sin(PI * Math.pow(v, 0.72))) * (1.0 - 0.38 * v * v);
        const th = thick * (0.28 + 0.72 * Math.sin(PI * v));
        const thU = u * TAU;
        const cU = Math.cos(thU), sU = Math.sin(thU);
        const across = cU * w;
        const arch = zBase + (zTip - zBase) * v + 0.0020 * Math.sin(PI * v);
        const cupLift = cup * cU * cU * (0.25 + 0.75 * v);
        const lz = arch + cupLift + sU * th;
        const lx = rad * ca0 - across * sa0;
        const ly = rad * sa0 + across * ca0;
        return toPin(lx, ly, lz);
      }, {
        nu, nv, mat, uvScale: [0.02, 0.02],
        ao: (u, v) => clamp(aoBase + (1.0 - aoBase) * smooth(0.1, 0.9, v), 0.50, 1.0),
        weights: pinW
      });
    };

    // Two dark-green sepal leaves framing the base of the white rose
    emitCurvedBlade(-2.28, 0.004, 0.0165, 0.0046, 0.0009, 0.0016, 0.0032, 0.0008, 4, 3, MAT.roseLeaf, 0.56);
    emitCurvedBlade(-0.88, 0.004, 0.0155, 0.0044, 0.0009, 0.0016, 0.0030, 0.0008, 4, 3, MAT.roseLeaf, 0.56);

    // Outer whorl of 5 cupped white rose petals
    for (let k = 0; k < 5; k++) {
      emitCurvedBlade(k * TAU / 5 + 0.25, 0.0036, 0.0145, 0.0068, 0.0009, 0.0030, 0.0098, 0.0022, 6, 4, MAT.whiteRose, 0.66);
    }

    // Inner whorl of 4 tighter spiraled white rose petals
    for (let k = 0; k < 4; k++) {
      emitCurvedBlade(k * TAU / 4 + 0.62, 0.0022, 0.0095, 0.0052, 0.0008, 0.0042, 0.0115, 0.0024, 6, 3, MAT.whiteRoseInner, 0.62);
    }

    // Central coiled rosebud core
    superEllipsoid(mb, toPin(0, 0, 0.0080), 0.0044, 0.0044, 0.0048, 0.95, 1.0, {
      nu: 6, nv: 3, mat: MAT.whiteRoseInner, ao: 0.74, rot: pinMat, weights: pinW
    });

    return {
      nV: mb.n,
      P: new Float32Array(mb.P), N: new Float32Array(mb.N), T: new Float32Array(mb.T),
      A: new Float32Array(mb.A), BI: new Uint8Array(mb.BI), BW: new Float32Array(mb.BW), F: new Uint8Array(mb.F),
      I: new Uint32Array(mb.I)
    };
  }

  // ---------------------------------------------------------------------------
  // Cloth & scarf constants
  // ---------------------------------------------------------------------------
  const CC = 24, CRW = 6;                 // skirt segments (columns, rows)
  const NCOL = CC + 1, NROW = CRW + 1, NP = NCOL * NROW;
  const RCOL = NCOL, RROW = CRW * 2 + 1;  // render grid (24 radial × 12 vertical smooth rows)
  const SK_N = 7, SK_SEG = 0.056, SK_R = SK_N * 2 - 1, SK_AROUND = 6;
  const SKIRT_TOP = 1.024, SKIRT_LEN = 0.654;

  const PLEAT_AO = new Float32Array(RCOL);
  for (let c = 0; c < RCOL; c++) {
    const u = c / CC;
    const th = PI / 2 + 0.38 / 2 + (TAU - 0.38) * u;
    const backBox = Math.exp(-Math.pow(wrapA(th - 1.5 * PI) / 0.52, 2)) * (0.5 - 0.5 * Math.cos(3.0 * (th - 1.5 * PI)));
    const sideFold = 0.5 - 0.5 * Math.cos(u * TAU * 4.0);
    PLEAT_AO[c] = 0.08 * backBox + 0.045 * sideFold;
  }

  function skirtRest(r, c) {
    const t = r / CRW;
    const a = 0.180 + (0.308 - 0.180) * Math.pow(t, 0.85);
    const b = 0.132 + (0.268 - 0.132) * Math.pow(t, 0.85);
    const zc = -0.004 - 0.022 * t;
    const gap = lerp(0.14, 0.62, t);
    const th = PI / 2 + gap / 2 + (TAU - gap) * c / CC;
    // Strictly outward tailored vertical box-pleats along rear coattails (never reduces leg clearance!)
    const backBox = Math.exp(-Math.pow(wrapA(th - 1.5 * PI) / 0.52, 2)) * (0.5 + 0.5 * Math.cos(3.0 * (th - 1.5 * PI)));
    const sideFold = 0.5 + 0.5 * Math.cos((c / CC) * TAU * 4.0);
    const pleatOut = Math.pow(t, 0.92) * (0.014 * backBox + 0.006 * sideFold * smooth(0.18, 0.72, t));
    return [(a + pleatOut) * Math.cos(th), SKIRT_TOP - SKIRT_LEN * t, zc + (b + pleatOut) * Math.sin(th)];
  }

  // ---------------------------------------------------------------------------
  // Character factory
  // ---------------------------------------------------------------------------
  let MESH = null;
  let FPMESH = null;
  let ROSEMESH = null;
  NS.createCharacter = function createCharacter(opts) {
    opts = opts || {};
    if (!MESH) MESH = buildBindMesh();
    if (!FPMESH) FPMESH = buildFPBindMesh();
    if (!ROSEMESH) ROSEMESH = buildRoseBindMesh();
    const M = MESH;
    const FPM = FPMESH;
    const RM = ROSEMESH;
    const nV = M.nV, nI = M.I.length;
    const fpNV = FPM.nV, fpNI = FPM.I.length;
    const rmNV = RM.nV, rmNI = RM.I.length;

    // Skinned scratch (Third-Person, First-Person Viewmodel, & Optional Rose Lapel)
    const skP = new Float32Array(nV * 3), skN = new Float32Array(nV * 3), skT = new Float32Array(nV * 3);
    const fpSkP = new Float32Array(fpNV * 3), fpSkN = new Float32Array(fpNV * 3), fpSkT = new Float32Array(fpNV * 3);
    const rmSkP = new Float32Array(rmNV * 3), rmSkN = new Float32Array(rmNV * 3), rmSkT = new Float32Array(rmNV * 3);
    const SKW = new Float64Array(NB * 12);       // world skin matrices (R 9 + t 3)
    const FP_SKW = new Float64Array(FP_NB * 12);
    const bpos = new Array(NB), brot = new Array(NB);
    for (let b = 0; b < NB; b++) { bpos[b] = new Float64Array(BIND.pos[b]); brot[b] = new Float64Array(BIND.rot[b]); }

    // Cloth state
    const cp = new Float64Array(NP * 3), cpp = new Float64Array(NP * 3), cRest = new Float64Array(NP * 3), cG = new Float64Array(NP);
    for (let r = 0; r < NROW; r++) for (let c = 0; c < NCOL; c++) {
      const p = skirtRest(r, c), i = (r * NCOL + c) * 3; cRest[i] = p[0]; cRest[i + 1] = p[1]; cRest[i + 2] = p[2];
    }
    const cons = [];  // [i, j, rest, stiffness]
    const addC = (r0, c0, r1, c1, k) => {
      const i = r0 * NCOL + c0, j = r1 * NCOL + c1;
      const d = Math.hypot(cRest[i * 3] - cRest[j * 3], cRest[i * 3 + 1] - cRest[j * 3 + 1], cRest[i * 3 + 2] - cRest[j * 3 + 2]);
      cons.push(i, j, d, k);
    };
    for (let r = 0; r < NROW; r++) for (let c = 0; c < NCOL; c++) {
      if (c < CC) addC(r, c, r, c + 1, 1.0);
      if (r < CRW) addC(r, c, r + 1, c, 1.0);
      if (r < CRW && c < CC) { addC(r, c, r + 1, c + 1, 0.45); addC(r, c + 1, r + 1, c, 0.45); }
      if (r < CRW - 1) addC(r, c, r + 2, c, 0.35);
      if (c < CC - 1) addC(r, c, r, c + 2, 0.25);
    }
    const CONS = new Float64Array(cons);
    const NCONS = cons.length / 4;
    const SHAPE_K = [1, 0.26, 0.13, 0.075, 0.05, 0.036, 0.028];

    // Render grid scratch (outer + lining)
    const rgP = new Float64Array(RCOL * RROW * 3), rgL = new Float64Array(RCOL * RROW * 3);
    const rgN = new Float64Array(RCOL * RROW * 3), rgT = new Float64Array(RCOL * RROW * 3);
    const pelPrev = new Float64Array(12);

    // Scarf tails (widened & fore/aft staggered anchors so tails clear the knot and layer cleanly)
    const tails = [
      { anchor: new Float64Array([-0.040, 1.490, 0.132]), w: 0.036, len: SK_SEG, p: new Float64Array(SK_N * 3), pp: new Float64Array(SK_N * 3), phase: 0.0 },
      { anchor: new Float64Array([0.038, 1.482, 0.118]), w: 0.034, len: SK_SEG * 0.9, p: new Float64Array(SK_N * 3), pp: new Float64Array(SK_N * 3), phase: 1.7 }
    ];
    const tailRP = new Float64Array(SK_R * 3);
    const ringPos = new Float32Array(SK_R * (SK_AROUND + 1) * 3);
    const ringNrm = new Float32Array(SK_R * (SK_AROUND + 1) * 3);
    const ringTan = new Float32Array(SK_R * 3);

    // Tapered capsules for cloth (world): [ax,ay,az,bx,by,bz,rA,rB]
    // 0..3: thighL, shinL, thighR, shinR; 4: pelvis; 5..7: farmL, farmR, handL; 8: lantern;
    // 9..10: bootL, bootR; 11..12: uarmL, uarmR; 13: handR
    const NCAP = 14, CAP_STRIDE = 8;
    const capNow = new Float64Array(NCAP * CAP_STRIDE), capPrev = new Float64Array(NCAP * CAP_STRIDE);
    const capSub = new Float64Array(NCAP * CAP_STRIDE), capLin = new Float64Array(NCAP * CAP_STRIDE);
    const CAP_CLOTH_PAD = 0.036; // covers lining offset (0.006) + chord sagitta + clearance
    const LINING_OFF = 0.006;

    // Pre-allocated runtime scratch buffers (0 per-frame GC allocations)
    const vT0 = new Float64Array(3), vT1 = new Float64Array(3), vT2 = new Float64Array(3);
    const vT3 = new Float64Array(3), vT4 = new Float64Array(3), vT5 = new Float64Array(3);
    const vT6 = new Float64Array(3), vT7 = new Float64Array(3), vT8 = new Float64Array(3), vT9 = new Float64Array(3);
    const mT0 = new Float64Array(9), mT1 = new Float64Array(9), mT2 = new Float64Array(9);
    const mT3 = new Float64Array(9), mT4 = new Float64Array(9), mT5 = new Float64Array(9);
    const ikMid = new Float64Array(3), ikEnd = new Float64Array(3), ikPole = new Float64Array(3);
    const gpScratch = { Lc: 1.0, duty: 0.58, lift: 0.085 };
    const lightOut = { x: 0, y: 0, z: 0, r: 1.45, g: 1.02, b: 0.48, radius: 20 };
    const pelvisPos = new Float64Array(3), pelvisRot = new Float64Array(9);
    const hipTmp = new Float64Array(3), footFwdTmp = new Float64Array(3), poleTmp = new Float64Array(3);
    const shTmp = new Float64Array(3), hangTmp = new Float64Array(3), wristTmp = new Float64Array(3);
    const wristDoorTmp = new Float64Array(3), pushDirTmp = new Float64Array(3), htTmp = new Float64Array(3);
    const chestYawM = new Float64Array(9), handRotOver = new Float64Array(9), hrTmp = new Float64Array(9);
    const rwTmp0 = new Float64Array(3), rwTmp1 = new Float64Array(3), wmTmp = new Float64Array(3);
    const bmTmp = new Float64Array(3), amTmp = new Float64Array(3), ankTmp = new Float64Array(3);
    const b1Ank = new Float64Array(3), b1Rot = new Float64Array(9), r0Tmp = new Float64Array(9), r0bTmp = new Float64Array(9), raTmp = new Float64Array(9);
    const edgeCheckTmp = new Float64Array(3), edgeCheckW = new Float64Array(3);
    const pivTmp = new Float64Array(3), pmTmp = new Float64Array(3), lmTmp = new Float64Array(3), upTmp = new Float64Array(3), zHintTmp = new Float64Array(3);
    const capA = new Float64Array(3), capB = new Float64Array(3), capC = new Float64Array(3), capD = new Float64Array(3);
    const o3Tmp = new Float64Array(5), qtmp = new Float64Array(3);
    const tq = new Float64Array(4);
    const scT = new Float64Array(3), scS = new Float64Array(3), scN = new Float64Array(3), scSideW = new Float64Array(3);
    const scNrm = new Float64Array(3), scTa = new Float64Array(3), scTb = new Float64Array(3);
    const fpR = new Float64Array(3), fpU = new Float64Array(3), fpF = new Float64Array(3);
    const fpCamMat = new Float64Array(9), fpArmRRot = new Float64Array(9), fpArmLRot = new Float64Array(9), fpLanRot = new Float64Array(9), fpItemRot = new Float64Array(9);
    const fpTmp0 = new Float64Array(3), fpTmp1 = new Float64Array(3), fpTmp2 = new Float64Array(3), fpTmp3 = new Float64Array(3), fpTmp4 = new Float64Array(3);
    const fpGripLocal = new Float64Array([0, -0.062, 0.004]);
    const fpPalmLocal = new Float64Array([0, -0.072, 0]);

    const st = {
      inited: false, time: 0, x: 0, y: 0, z: 0, yaw: 0, prevYaw: 0, vx: 0, vz: 0, spd: 0,
      moveW: 0, runW: 0, moving: false, phase: 0, yawRate: 0, bodyY: 0, pelvisDropS: 0,
      lean: 0, accLean: 0, dropAvg: 0, prevVF: 0, headYaw: 0, headPitch: 0,
      lanternOn: 1, indoor: false, rainIntensity: 0.65, flick: 1, armReachErrL: 0, armReachErrR: 0, footGroundDelta: 0,
      seated: false, stealth: false, stealthT: 0, flareT: 0, emberFade: 0, hiding: false, heldItemType: '', heldItemActive: false,
      fxFlare: 0, fxGutter: 0, fxShake: 0, fxOil: 1, fxThrust: 0,
      blinkW: 0, blinkNext: 3.4, blinkDur: 0.16, blinkAge: 0,
      firstPerson: false, fpLanternVisible: false, fpPoseReady: false, fpDoorPush: 0, fpReachScale: 1.0, lastCamPitch: 0,
      fpCamPos: new Float64Array(3), fpCamYaw: 0, fpCamPitch: 0, fpPrevYaw: 0,
      fpPrevPitch: 0, fpPitchLag: 0, fpPitchLagV: 0,
      fpSwX: 0, fpSwXV: 0, fpSwZ: 0, fpSwZV: 0, fpLanTw: 0, fpLanTwV: 0,
      lp: new Float64Array(3), lpp: new Float64Array(3), lv: new Float64Array(3), pivPrev: new Float64Array(3), lanTw: 0, lanTwV: 0, lanYawRef: 0,
      hasWhiteRoseKeepsake: false,
      settleCool: 0, wind: new Float64Array(2), hPrev: 1 / 120, light: { x: 0, y: 0, z: 0, r: 1.45, g: 1.02, b: 0.48, radius: 20 },
      feet: [0, 1].map((i) => ({
        side: i === 0 ? -1 : 1, W: new Float64Array(3), yaw: 0, g: new Float64Array(2), planted: true, swing: false, mode: 'phase',
        t: 0, dur: 0.3, A: new Float64Array(3), Ayaw: 0, Apitch: 0, prevPhi: 0, B: new Float64Array(3), Bg: new Float64Array(2),
        ankleM: new Float64Array(3), rotM: new Float64Array(m3I()), pitch: 0, contactY: 0, reachErr: 0, groundDelta: 0
      }))
    };

    // ---------------- transforms ----------------
    let cY = 1, sY = 0;
    const toWorld = (p) => [st.x + p[0] * cY + p[2] * sY, st.y + p[1], st.z + p[0] * sY - p[2] * cY];
    function toWorldTo(p, out) {
      const px = p[0], py = p[1], pz = p[2];
      out[0] = st.x + px * cY + pz * sY; out[1] = st.y + py; out[2] = st.z + px * sY - pz * cY;
      return out;
    }
    function toModelTo(w, out) {
      const dx = w[0] - st.x, dy = w[1] - st.y, dz = w[2] - st.z;
      out[0] = dx * cY + dz * sY; out[1] = dy; out[2] = dx * sY - dz * cY;
      return out;
    }
    function dirToWorldTo(d, out) {
      const dx = d[0], dy = d[1], dz = d[2];
      out[0] = dx * cY + dz * sY; out[1] = dy; out[2] = dx * sY - dz * cY;
      return out;
    }

    let fallbackGroundY = 0;
    const fallbackGroundFn = () => fallbackGroundY;
    function groundFn(s) {
      if (s && typeof s.groundHeight === 'function') return s.groundHeight;
      fallbackGroundY = s && Number.isFinite(s.y) ? s.y : 0;
      return fallbackGroundFn;
    }

    // Model-space slope frame for a foot at world xz with world yaw
    // Ground gradient robust to step edges (one-sided difference across discontinuities)
    const gtmp = new Float64Array(2);
    function groundGrad(gh, wx, wz, out) {
      const e = 0.06, hc = gh(wx, wz);
      const d1x = gh(wx + e, wz) - hc, d0x = hc - gh(wx - e, wz);
      let gx = Math.abs(d1x - d0x) > 0.035 ? (Math.abs(d1x) < Math.abs(d0x) ? d1x : d0x) / e : (d1x + d0x) / (2 * e);
      if (!Number.isFinite(gx) || Math.abs(gx) > 1.0) gx = 0;
      const d1z = gh(wx, wz + e) - hc, d0z = hc - gh(wx, wz - e);
      let gz = Math.abs(d1z - d0z) > 0.035 ? (Math.abs(d1z) < Math.abs(d0z) ? d1z : d0z) / e : (d1z + d0z) / (2 * e);
      if (!Number.isFinite(gz) || Math.abs(gz) > 1.0) gz = 0;
      out[0] = gx; out[1] = gz;
      return hc;
    }
    // Shift a footstep along the foot axis so the whole sole rests on one tread (stairs, kerbs)
    const EDGE_S = []; for (let k = -15; k <= 21; k++) EDGE_S.push(k * 0.02);
    const edgeH = new Float64Array(EDGE_S.length);
    const EDGE_D = [0]; for (let k = 1; k <= 9; k++) EDGE_D.push(k * 0.02, -k * 0.02);
    function flatAtFoot(gh, bx, bz, fx, fz, d) {
      const h0 = gh(bx + fx * (d - 0.085), bz + fz * (d - 0.085));
      const h1 = gh(bx + fx * d, bz + fz * d);
      const h2 = gh(bx + fx * (d + 0.225), bz + fz * (d + 0.225));
      const h3 = gh(bx + fx * (d + 0.11), bz + fz * (d + 0.11));
      return Math.max(h0, h1, h2, h3) - Math.min(h0, h1, h2, h3) < 0.03;
    }
    function avoidEdges(gh, bx, bz, fyaw, pref) {
      const fx = Math.sin(fyaw), fz = -Math.cos(fyaw);
      if (pref !== 0 && Math.abs(pref) <= 0.18 && flatAtFoot(gh, bx, bz, fx, fz, pref)) return pref;
      if (flatAtFoot(gh, bx, bz, fx, fz, 0)) return 0;
      for (let k = 0; k < EDGE_S.length; k++) edgeH[k] = gh(bx + fx * EDGE_S[k], bz + fz * EDGE_S[k]);
      for (let di = 0; di < EDGE_D.length; di++) {
        const d = EDGE_D[di];
        const k0 = Math.max(0, Math.round((d - 0.085 + 0.30) / 0.02)), k1 = Math.min(EDGE_S.length - 1, Math.round((d + 0.225 + 0.30) / 0.02));
        let mn = 1e9, mx = -1e9;
        for (let k = k0; k <= k1; k++) { const h = edgeH[k]; if (h < mn) mn = h; if (h > mx) mx = h; }
        if (mx - mn < 0.03) return d;
      }
      return 0;
    }
    function slopeFrameMTo(gmx, gmz, wyaw, out) {
      const cgx = clamp(gmx, -0.65, 0.65), cgz = clamp(gmz, -0.65, 0.65);
      const r = wrapA(wyaw - st.yaw);
      vset(vT0, Math.sin(r), 0, Math.cos(r));
      vT0[1] = vT0[0] * cgx + vT0[2] * cgz;
      vset(vT1, -cgx * 0.98, 1, -cgz * 0.98);
      vnormTo(vT1, vT1);
      vcrossTo(vT1, vT0, vT2);
      vnormTo(vT2, vT2);
      vcrossTo(vT2, vT1, vT3);
      return m3SetCols(vT2, vT1, vT3, out);
    }
    function slopeFrameTo(gh, wx, wz, wyaw, gOut, out) {
      groundGrad(gh, wx, wz, gtmp);
      const gx = gtmp[0], gz = gtmp[1];
      const gmx = gx * cY + gz * sY, gmz = gx * sY - gz * cY;
      if (gOut) { gOut[0] = gmx; gOut[1] = gmz; }
      return slopeFrameMTo(gmx, gmz, wyaw, out);
    }
    // Ankle position (model) from a sole contact point (model), base frame and pitch
    function ankleFromContactTo(Wm, R0, pitch, outAnkle, outRot) {
      const p = pitch >= 0 ? F_HEEL : F_BALL;
      rotXTo(-pitch, mT0);
      m3MulTo(R0, mT0, outRot);
      vsubTo(p, F_SOLE, vT0);
      m3VTo(R0, vT0, vT1);
      vaddTo(Wm, vT1, vT2);
      m3VTo(outRot, p, vT3);
      vsubTo(vT2, vT3, outAnkle);
    }

    // ---------------- reset ----------------
    function reset(s) {
      const gh = groundFn(s);
      st.bodyY = st.y; st.vx = 0; st.vz = 0; st.spd = 0; st.moveW = 0; st.runW = 0; st.moving = false;
      st.pelvisDropS = 0; st.phase = 0; st.yawRate = 0; st.prevYaw = st.yaw;
      st.armReachErrL = 0; st.armReachErrR = 0; st.footGroundDelta = 0;
      for (let i = 0; i < 2; i++) {
        const f = st.feet[i];
        vset(vT0, f.side * 0.115, 0, 0);
        toWorldTo(vT0, vT1);
        plantAt(f, vT1[0], vT1[2], st.yaw, gh);
        f.planted = true; f.swing = false; f.t = 0;
        updateStance(f, s, gh, 0, 0.6);
      }
      poseSkeleton(0, s, true);
      // cloth to rest
      const R = SKW, b = B.pelvis * 12;
      for (let i = 0; i < NP; i++) {
        const x = cRest[i * 3], y = cRest[i * 3 + 1], z = cRest[i * 3 + 2];
        const wx = R[b] * x + R[b + 1] * y + R[b + 2] * z + R[b + 9];
        const wy = R[b + 3] * x + R[b + 4] * y + R[b + 5] * z + R[b + 10];
        const wz = R[b + 6] * x + R[b + 7] * y + R[b + 8] * z + R[b + 11];
        cp[i * 3] = cpp[i * 3] = wx; cp[i * 3 + 1] = cpp[i * 3 + 1] = wy; cp[i * 3 + 2] = cpp[i * 3 + 2] = wz;
        cG[i] = -1e9;
      }
      for (let ti = 0; ti < 2; ti++) {
        const tl = tails[ti];
        skinPointTo(B.chest, tl.anchor, vT0);
        for (let k = 0; k < SK_N; k++) {
          vset(vT1, 0, 0, 0.012 * k);
          dirToWorldTo(vT1, vT2);
          tl.p[k * 3] = tl.pp[k * 3] = vT0[0] + vT2[0];
          tl.p[k * 3 + 1] = tl.pp[k * 3 + 1] = vT0[1] - k * tl.len;
          tl.p[k * 3 + 2] = tl.pp[k * 3 + 2] = vT0[2] + vT2[2];
        }
      }
      skinPointTo(B.handR, BIND.pos[B.lantern], pivTmp);
      vset(st.lp, pivTmp[0], pivTmp[1] - 0.19, pivTmp[2]);
      vcopy(st.lpp, st.lp);
      vcopy(st.pivPrev, pivTmp);
      st.lanTw = 0; st.lanTwV = 0;
      updateLanternBone();
      for (let i = 0; i < 12; i++) pelPrev[i] = SKW[i];
      buildCapsules(capNow, capLin); capPrev.set(capNow);
      st.inited = true;
      for (let i = 0; i < 40; i++) { simulateCloth(1 / 60, 2, 1 / 120, s, gh); simulateTails(1 / 60, 2, 1 / 120); }
    }

    function skinPointTo(b, p, out) {
      const o = b * 12, R = SKW;
      const px = p[0], py = p[1], pz = p[2];
      out[0] = R[o] * px + R[o + 1] * py + R[o + 2] * pz + R[o + 9];
      out[1] = R[o + 3] * px + R[o + 4] * py + R[o + 5] * pz + R[o + 10];
      out[2] = R[o + 6] * px + R[o + 7] * py + R[o + 8] * pz + R[o + 11];
      return out;
    }
    function setSkin(b) {
      m3MulTTo(brot[b], BIND.rot[b], mT0);
      m3VTo(mT0, BIND.pos[b], vT0);
      vsubTo(bpos[b], vT0, vT1);
      // world: Mw * Rs, Mw * t + root
      const o = b * 12;
      for (let c = 0; c < 3; c++) {
        SKW[o + c] = cY * mT0[c] + sY * mT0[6 + c];
        SKW[o + 3 + c] = mT0[3 + c];
        SKW[o + 6 + c] = sY * mT0[c] - cY * mT0[6 + c];
      }
      SKW[o + 9] = st.x + cY * vT1[0] + sY * vT1[2];
      SKW[o + 10] = st.y + vT1[1];
      SKW[o + 11] = st.z + sY * vT1[0] - cY * vT1[2];
    }

    // ---------------- two-bone IK ----------------
    function twoBoneTo(a, target, l1, l2, pole, outMid, outEnd) {
      let dx = target[0] - a[0], dy = target[1] - a[1], dz = target[2] - a[2];
      let dl = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dl < 1e-6) { dx = 0; dy = -1; dz = 0; dl = 1e-6; }
      const il = 1 / dl;
      const ux = dx * il, uy = dy * il, uz = dz * il;
      const dc = clamp(dl, Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.9995);
      const ca = clamp((l1 * l1 + dc * dc - l2 * l2) / (2 * l1 * dc), -1, 1);
      const sa = Math.sqrt(Math.max(0, 1 - ca * ca));
      const pd = pole[0] * ux + pole[1] * uy + pole[2] * uz;
      let px = pole[0] - ux * pd, py = pole[1] - uy * pd, pz = pole[2] - uz * pd;
      let pl = Math.sqrt(px * px + py * py + pz * pz);
      if (pl < 1e-6) {
        if (Math.abs(uy) < 0.9) { px = -uz; py = 0; pz = ux; }
        else { px = 0; py = uz; pz = -uy; }
        pl = Math.sqrt(px * px + py * py + pz * pz) || 1;
      }
      const ipl = 1 / pl;
      px *= ipl; py *= ipl; pz *= ipl;
      outMid[0] = a[0] + ux * (l1 * ca) + px * (l1 * sa);
      outMid[1] = a[1] + uy * (l1 * ca) + py * (l1 * sa);
      outMid[2] = a[2] + uz * (l1 * ca) + pz * (l1 * sa);
      outEnd[0] = a[0] + ux * dc;
      outEnd[1] = a[1] + uy * dc;
      outEnd[2] = a[2] + uz * dc;
      return dl - dc;
    }

    // ---------------- gait / feet ----------------
    function restWorldTo(f, s, ahead, tRemain, out) {
      const run = st.runW * st.moveW;
      vset(vT0, f.side * lerp(0.115, 0.082, run), 0, 0);
      toWorldTo(vT0, out);
      const sp = Math.max(st.spd, 1e-6);
      const dx = st.vx / sp, dz = st.vz / sp;
      out[0] += st.vx * tRemain + dx * ahead;
      out[2] += st.vz * tRemain + dz * ahead;
      return out;
    }

    function gaitParams() {
      const spd = st.spd;
      const Lc = clamp(0.90 + 0.30 * spd, 0.95, 4.6);
      let duty = lerp(0.58, 0.36, st.runW);
      duty = Math.min(duty, 0.76 / Lc);
      duty = clamp(duty, 0.16, 0.66);
      gpScratch.Lc = Lc; gpScratch.duty = duty; gpScratch.lift = lerp(0.085, 0.19, st.runW);
      return gpScratch;
    }

    function stepFeet(dt, s, gh) {
      const gp = gaitParams();
      const Lc = gp.Lc, duty = gp.duty;
      const wasMoving = st.moving;
      st.moving = st.moving ? st.spd > 0.18 : st.spd > 0.35;
      if (s.mode === 'glide' || s.mode === 'raven' || s.mode === 'tram' || s.mode === 'cinema' || st.seated) st.moving = false;
      if (st.moving && !wasMoving) {
        // choose the foot that is further behind to lift first
        const sp = Math.max(st.spd, 1e-6), dx = st.vx / sp, dz = st.vz / sp;
        const f0 = st.feet[0], f1 = st.feet[1];
        const b0 = (f0.W[0] - st.x) * dx + (f0.W[2] - st.z) * dz;
        const b1 = (f1.W[0] - st.x) * dx + (f1.W[2] - st.z) * dz;
        const first = b0 <= b1 ? 0 : 1;
        st.phase = ((duty - 0.004 - 0.5 * first) % 1 + 1) % 1;
        f0.prevPhi = ((st.phase + 0.5 * (f0.side > 0 ? 1 : 0)) % 1 + 1) % 1;
        f1.prevPhi = ((st.phase + 0.5 * (f1.side > 0 ? 1 : 0)) % 1 + 1) % 1;
      }
      if (st.moving) st.phase = (st.phase + st.spd * dt / Lc) % 1;
      st.settleCool = Math.max(0, st.settleCool - dt);

      for (let i = 0; i < 2; i++) {
        const f = st.feet[i], other = st.feet[1 - i];
        const phi = ((st.phase + 0.5 * i) % 1 + 1) % 1;
        if (st.moving) {
          if (!f.swing) {
            const crossed = (f.prevPhi < duty && phi >= duty) || (phi < f.prevPhi && phi >= duty);
            if (crossed) startSwing(f, 'phase', (1 - duty) * Lc / Math.max(st.spd, 0.3));
            else {
              // emergency step: planted foot left behind (instant starts, speed spikes, turns)
              const fx = f.W[0] - st.x, fz = f.W[2] - st.z;
              const dist = Math.sqrt(fx * fx + fz * fz);
              if ((dist > 0.48 && (!other.swing || duty < 0.5)) || dist > 0.56) {
                startSwing(f, 'timed', clamp(0.42 / Math.max(st.spd, 1.5), 0.12, 0.26));
              }
            }
          } else if (f.mode === 'timed') {
            f.t = Math.min(1, f.t + dt / f.dur);
          }
          if (f.swing && f.mode === 'phase') {
            const tNew = phi >= duty ? (phi - duty) / (1 - duty) : 1;
            f.t = (phi < f.prevPhi) ? 1 : Math.max(f.t, Math.min(1, tNew));
            f.dur = (1 - duty) * Lc / Math.max(st.spd, 0.3);
          }
        } else {
          if (f.swing) { f.mode = 'timed'; f.t = Math.min(1, f.t + dt / Math.max(0.12, f.dur * 0.8)); }
          else if (!other.swing && st.settleCool <= 0 && s.mode !== 'glide' && s.mode !== 'raven' && !st.seated) {
            restWorldTo(f, s, 0, 0, rwTmp0);
            const ex = f.W[0] - rwTmp0[0], ez = f.W[2] - rwTmp0[2];
            const err = Math.sqrt(ex * ex + ez * ez);
            const yerr = Math.abs(wrapA(f.yaw - st.yaw));
            restWorldTo(other, s, 0, 0, rwTmp1);
            const ox = other.W[0] - rwTmp1[0], oz = other.W[2] - rwTmp1[2];
            const oerr = Math.sqrt(ox * ox + oz * oz);
            if ((err > 0.07 || yerr > 0.35) && err >= oerr * 0.8) { startSwing(f, 'timed', 0.30); f.t = 0; }
          }
        }
        f.prevPhi = phi;
        if (f.swing) updateSwing(f, s, gh, gp, duty, Lc);
        else updateStance(f, s, gh, phi, duty);
      }
    }

    function startSwing(f, mode, dur) {
      // capture the current ankle (model→world) as A
      f.swing = true; f.planted = false; f.mode = mode; f.t = 0; f.dur = clamp(dur, 0.14, 0.7);
      toWorldTo(f.ankleM, f.A); f.Ayaw = f.yaw; f.Apitch = f.pitch;
    }

    function updateStance(f, s, gh, phi, duty) {
      toModelTo(f.W, wmTmp);
      slopeFrameMTo(f.g[0] * cY + f.g[1] * sY, f.g[0] * sY - f.g[1] * cY, f.yaw, r0Tmp);
      let pitch = 0;
      if (st.moving) {
        const sp = phi / duty;
        const gw = st.moveW;
        if (sp < 0.14) pitch = 0.20 * (1 - sp / 0.14) * gw * (1 - st.runW * 0.6);
        else if (sp > 0.62) pitch = -lerp(0.42, 0.32, st.runW) * smooth(0.62, 1.0, sp) * gw;
      }
      ankleFromContactTo(wmTmp, r0Tmp, pitch, f.ankleM, f.rotM);
      f.pitch = pitch; f.contactY = f.W[1];
    }

    function plantAt(f, wx, wz, wyaw, gh) {
      const y = groundGrad(gh, wx, wz, gtmp);
      f.W[0] = wx; f.W[1] = y; f.W[2] = wz; f.yaw = wyaw;
      f.g[0] = gtmp[0]; f.g[1] = gtmp[1];
    }

    function updateSwing(f, s, gh, gp, duty, Lc) {
      const t = f.t;
      const tRemain = (1 - t) * f.dur;
      const ahead = st.moving ? st.moveW * duty * Lc * lerp(0.40, 0.46, st.runW) : 0;
      restWorldTo(f, s, ahead, st.moving ? tRemain : 0, rwTmp0);
      const byaw = st.yaw + f.side * 0.06;
      f.edge = avoidEdges(gh, rwTmp0[0], rwTmp0[2], byaw, f.edge || 0);
      rwTmp0[0] += Math.sin(byaw) * f.edge; rwTmp0[2] -= Math.cos(byaw) * f.edge;
      const landPitch = st.moving ? 0.20 * st.moveW * (1 - st.runW * 0.6) : 0;
      const by = gh(rwTmp0[0], rwTmp0[2]);
      slopeFrameTo(gh, rwTmp0[0], rwTmp0[2], byaw, null, r0bTmp);
      vset(rwTmp1, rwTmp0[0], by, rwTmp0[2]);
      toModelTo(rwTmp1, bmTmp);
      ankleFromContactTo(bmTmp, r0bTmp, landPitch, b1Ank, b1Rot);
      toModelTo(f.A, amTmp);
      const e = t * t * (3 - 2 * t);
      const lift = (st.moving ? gp.lift : 0.06) * Math.pow(Math.sin(PI * t), 0.85);
      vlerpTo(amTmp, b1Ank, e, ankTmp);
      ankTmp[1] += lift;
      const yawF = f.Ayaw + wrapA(byaw - f.Ayaw) * e;
      const pitch = lerp(f.Apitch, landPitch, smooth(0.0, 0.85, t));
      // swing frame: blend slope at B, yaw interpolated
      slopeFrameMTo(0, 0, yawF, r0Tmp);
      m3LerpTo(r0Tmp, r0bTmp, e, mT1);
      rotXTo(-pitch, mT2);
      m3MulTo(mT1, mT2, raTmp);
      // clearance against ground under the foot (entire swing arc, capped to natural knee lift)
      if (t > 0 && t < 1) {
        const clr = 0.008 * Math.sin(PI * t);
        let deficit = 0;
        const maxTread = Math.max(gh(f.A[0], f.A[2]), by) - st.y;
        const ahead2 = Math.min(1, e + 0.18);
        const gA = Math.min(gh(lerp(f.A[0], rwTmp0[0], ahead2), lerp(f.A[2], rwTmp0[2], ahead2)) - st.y, maxTread);
        for (let pi = 0; pi < 3; pi++) {
          const p = FOOT_PTS[pi];
          m3VTo(raTmp, p, edgeCheckTmp);
          vaddTo(ankTmp, edgeCheckTmp, edgeCheckTmp);
          toWorldTo(edgeCheckTmp, edgeCheckW);
          const g = Math.max(Math.min(gh(edgeCheckW[0], edgeCheckW[2]) - st.y, maxTread + 0.02), p === F_TOE ? gA : -1e9);
          deficit = Math.max(deficit, g + clr - edgeCheckTmp[1]);
        }
        ankTmp[1] = Math.min(ankTmp[1] + deficit, maxTread + ANKLE_H + 0.065);
      }
      vcopy(f.ankleM, ankTmp); m3Copy(f.rotM, raTmp); f.pitch = pitch; f.yaw = yawF;
      if (t >= 1) {
        f.swing = false; f.planted = true; f.t = 0;
        plantAt(f, rwTmp0[0], rwTmp0[2], byaw, gh);
        vcopy(f.ankleM, b1Ank); m3Copy(f.rotM, b1Rot); f.pitch = landPitch;
        if (!st.moving) st.settleCool = 0.06;
      }
    }

    // ---------------- skeleton pose ----------------
    function fkBone(b, parent, delta, localRot) {
      m3VTo(brot[parent], delta, vT0);
      vaddTo(bpos[parent], vT0, bpos[b]);
      m3MulTo(brot[parent], localRot, brot[b]);
    }

    function poseSkeleton(dt, s, snap) {
      const gh = groundFn(s);
      const time = st.time;
      const mw = st.moveW, rw = st.runW;
      const gp = gaitParams();
      const phi = st.phase, duty = gp.duty;
      const breath = Math.sin(time * TAU / 4.3);
      const inter = s && s.interact && s.interact.type === 'door' && s.interact.handTarget ? s.interact : null;
      const doorT = inter ? clamp(+inter.t0to1 || 0, 0, 1) : 0;

      // Gate s.interact door-push IK strictly by forward-hemisphere angle (dot > 0.35) & distance (<= 0.78m)
      let doorGate = 0;
      if (inter) {
        const htW = inter.handTarget;
        const toDoorX = htW[0] - st.x, toDoorZ = htW[2] - st.z;
        const doorDist = Math.sqrt(toDoorX * toDoorX + toDoorZ * toDoorZ);
        const fwdDot = doorDist > 1e-4 ? (sY * toDoorX - cY * toDoorZ) / doorDist : 1.0;
        if (fwdDot > 0.35 && doorDist <= 0.78) {
          doorGate = smooth(0.35, 0.48, fwdDot) * (1 - smooth(0.74, 0.78, doorDist));
        }
      }
      const doorW = inter ? smooth(0.0, 0.28, doorT) * (1 - smooth(0.78, 1.0, doorT)) * doorGate : 0;

      // ---- pelvis (contrapposto idle weight-shift + deeper walk/sprint hip sway & roll) ----
      const gaitOn = st.moving ? 1 : 0;
      const idleW = 1 - mw;
      const idleShift = Math.sin(time * TAU / 5.5 + 0.85);
      const idleShift2 = Math.cos(time * TAU / 2.75 + 0.40);
      const mp = phi - duty * 0.5;
      const walkBob = 0.024 * Math.cos(TAU * 2 * mp);
      const runBob = -0.044 * Math.cos(TAU * 2 * mp);
      const bob = lerp(walkBob, runBob, rw) * mw * gaitOn;
      const sway = (-0.028 * (1 - 0.35 * rw) * Math.cos(TAU * mp) * gaitOn) * mw + (0.022 * idleShift + 0.004 * idleShift2) * idleW;
      const pYaw = 0.115 * mw * Math.cos(TAU * phi) * gaitOn * (1 - 0.25 * rw) + 0.045 * idleShift * idleW;
      const pRoll = -0.048 * Math.cos(TAU * mp) * (1 - 0.50 * rw) * mw * gaitOn + 0.032 * idleShift * idleW;
      const sT = smooth(0, 1, st.stealthT);
      const baseCrouch = -0.024 * idleW - lerp(0.030, 0.075, rw) * mw;
      const crouch = st.seated ? -0.44 : lerp(baseCrouch, -0.18, sT);
      const turnLean = clamp(-st.yawRate * st.spd * 0.018, -0.14, 0.14);
      const lean = st.seated ? -0.06 : (0.035 * mw + 0.15 * rw * mw + st.accLean + 0.10 * doorW + 0.16 * sT);
      st.lean = lean;
      vset(pelvisPos, st.seated ? 0 : sway, J.pelvis[1] + (st.seated ? 0 : bob) + crouch + (st.bodyY - st.y), st.seated ? -0.04 : (0.02 * lean - 0.008 * idleW));
      rotYTo(st.seated ? 0 : pYaw, mT0);
      rotXTo(lean * 0.25, mT1);
      rotZTo(st.seated ? 0 : (pRoll + turnLean), mT2);
      m3MulTo(mT1, mT2, mT3);
      m3MulTo(mT0, mT3, pelvisRot);

      // ---- feet targets (from gait) & pelvis drop (up to safe 0.30m knee-bend allowance) ----
      const fL = st.feet[0], fR = st.feet[1];
      const glide = s && (s.mode === 'glide' || s.mode === 'raven');
      if (st.seated) {
        vset(fL.ankleM, -0.115, ANKLE_H + (st.bodyY - st.y), 0.34); rotXTo(0, fL.rotM);
        vset(fR.ankleM, 0.115, ANKLE_H + (st.bodyY - st.y), 0.34); rotXTo(0, fR.rotM);
      } else if (glide) {
        vset(fL.ankleM, -0.11, 0.16 + (st.bodyY - st.y), -0.16); rotXTo(0.5, fL.rotM);
        vset(fR.ankleM, 0.11, 0.22 + (st.bodyY - st.y), -0.10); rotXTo(0.4, fR.rotM);
      }
      const Lmax = (L_THIGH + L_SHIN) * 0.985;
      let drop = 0;
      for (let fi = 0; fi < 2; fi++) {
        const f = st.feet[fi], sd = SIDE_DESC[fi];
        if (!f.planted && !glide && !st.seated) continue;
        m3VTo(pelvisRot, sd.dHip, vT0);
        vaddTo(pelvisPos, vT0, hipTmp);
        const dx = hipTmp[0] - f.ankleM[0], dy = hipTmp[1] - f.ankleM[1], dz = hipTmp[2] - f.ankleM[2];
        const hd = Math.sqrt(dx * dx + dz * dz);
        if (hd > Lmax * 0.92) continue;
        const vmax = Math.sqrt(Math.max(0, Lmax * Lmax - hd * hd));
        drop = Math.max(drop, dy - vmax);
      }
      drop = clamp(drop, 0, 0.30);
      if (snap) st.pelvisDropS = drop;
      else st.pelvisDropS += (drop - st.pelvisDropS) * Math.min(1, dt * 11);
      const dropUse = clamp(Math.max(drop, st.pelvisDropS), 0, 0.30);
      pelvisPos[1] -= dropUse;
      st.dropAvg += (dropUse - st.dropAvg) * (snap ? 1 : Math.min(1, dt * 1.5));
      const pelvisDyn = bob - (dropUse - st.dropAvg);
      vcopy(bpos[B.pelvis], pelvisPos); m3Copy(brot[B.pelvis], pelvisRot);

      // ---- spine / neck / head (FK; bind rotations are identity) ----
      let doorYaw = 0;
      if (inter && doorW > 0) {
        toModelTo(inter.handTarget, htTmp);
        doorYaw = clamp(Math.atan2(htTmp[0] + 0.2, Math.max(0.1, htTmp[2])) * 0.25, -0.25, 0.25) * doorW;
      }
      rotYTo(-pYaw * 0.48, mT0); rotXTo(lean * 0.28 + breath * 0.006 - 0.012 * idleW, mT1); rotZTo(-pRoll * 0.32, mT2);
      m3MulTo(mT1, mT2, mT3); m3MulTo(mT0, mT3, mT4);
      fkBone(B.spine1, B.pelvis, BIND_DELTAS.spine1, mT4);

      rotYTo(-pYaw * 0.52 + doorYaw * 0.5, mT0); rotXTo(lean * 0.27 + breath * 0.008, mT1); rotZTo(-pRoll * 0.36, mT2);
      m3MulTo(mT1, mT2, mT3); m3MulTo(mT0, mT3, mT4);
      fkBone(B.spine2, B.spine1, BIND_DELTAS.spine2, mT4);

      rotYTo(-pYaw * 0.60 + doorYaw * 0.5, mT0); rotXTo(lean * 0.20 - breath * 0.016, mT1); rotZTo(-pRoll * 0.42, mT2);
      m3MulTo(mT1, mT2, mT3); m3MulTo(mT0, mT3, mT4);
      fkBone(B.chest, B.spine2, BIND_DELTAS.chest, mT4);

      const chestNetYaw = pYaw * (1 - 0.48 - 0.52 - 0.60) + doorYaw;
      // head look: into turns & toward the movement direction, subtle poised idle gaze
      vset(vT0, st.x + st.vx, st.y, st.z + st.vz);
      toModelTo(vT0, vT1);
      const velRel = st.spd > 0.4 ? clamp(Math.atan2(vT1[0], Math.max(0.05, vT1[2])), -0.6, 0.6) : 0;
      const idleLook = idleW * (0.20 * Math.sin(time * 0.34 + 0.5) + 0.08 * Math.sin(time * 0.71 + 1.2));
      const wantYaw = clamp(st.yawRate * 0.16 + velRel * 0.5 + idleLook, -0.6, 0.6) - chestNetYaw - turnLean * 0.3;
      const wantPitch = 0.04 * mw - lean * 0.75 + idleW * (0.032 * Math.sin(time * 0.27 + 0.3) - 0.018 * breath) + 0.10 * doorW;
      const k = snap ? 1 : Math.min(1, dt * 5);
      st.headYaw += (wantYaw - st.headYaw) * k; st.headPitch += (wantPitch - st.headPitch) * k;

      rotYTo(st.headYaw * 0.4, mT0); rotXTo(st.headPitch * 0.4 + breath * 0.005, mT1); m3MulTo(mT0, mT1, mT2);
      fkBone(B.neck, B.chest, BIND_DELTAS.neck, mT2);

      rotYTo(st.headYaw * 0.6, mT0); rotXTo(st.headPitch * 0.6, mT1);
      rotZTo(-pRoll * 0.45 - turnLean * 0.45 - 0.028 * idleShift * idleW, mT2);
      m3MulTo(mT1, mT2, mT3); m3MulTo(mT0, mT3, mT4);
      fkBone(B.head, B.neck, BIND_DELTAS.head, mT4);

      const shrug = 0.014 * breath + 0.022 * rw * mw;
      const clavTilt = 0.018 * idleShift * idleW;
      rotZTo(-shrug - clavTilt, mT0); fkBone(B.clavL, B.chest, BIND_DELTAS.clavL, mT0);
      rotZTo(shrug - clavTilt, mT0); fkBone(B.clavR, B.chest, BIND_DELTAS.clavR, mT0);

      // ---- legs (IK) ----
      let maxGroundDelta = 0;
      for (let si = 0; si < 2; si++) {
        const sd = SIDE_DESC[si], f = st.feet[si];
        m3VTo(pelvisRot, sd.dHip, vT0);
        vaddTo(pelvisPos, vT0, hipTmp);
        m3ColTo(f.rotM, 2, footFwdTmp);
        m3ColTo(pelvisRot, 2, vT1);
        const sideArr = sd.side < 0 ? KNEE_SIDE_L : KNEE_SIDE_R;
        vset(poleTmp, footFwdTmp[0] + vT1[0] * 0.6 + sideArr[0], vT1[1] * 0.6, footFwdTmp[2] + vT1[2] * 0.6);
        vnormTo(poleTmp, poleTmp);
        const reachErr = twoBoneTo(hipTmp, f.ankleM, L_THIGH, L_SHIN, poleTmp, ikMid, ikEnd);
        vcopy(bpos[sd.bt], hipTmp);
        vsubTo(hipTmp, ikMid, vT2);
        frameYZTo(vT2, poleTmp, brot[sd.bt]);
        vcopy(bpos[sd.bs], ikMid);
        m3ColTo(brot[sd.bt], 0, vT3);
        vsubTo(ikMid, ikEnd, vT4);
        frameXYTo(vT3, vT4, brot[sd.bs]);
        vcopy(bpos[sd.bft], ikEnd);
        m3Copy(brot[sd.bft], f.rotM);
        f.reachErr = reachErr;
        // Measure solved planted sole contact height delta against actual ground (closest contact across heel/ball/toe)
        let gDelta = 0;
        if (f.planted && !glide) {
          let minSoleDelta = 1e9;
          for (let pi = 0; pi < 3; pi++) {
            m3VTo(brot[sd.bft], FOOT_PTS[pi], vT5);
            vaddTo(bpos[sd.bft], vT5, vT5);
            toWorldTo(vT5, vT6);
            const expectedY = gh(vT6[0], vT6[2]);
            const dY = Math.abs(vT6[1] - expectedY);
            if (dY < minSoleDelta) minSoleDelta = dY;
          }
          gDelta = minSoleDelta === 1e9 ? 0 : minSoleDelta;
        }
        f.groundDelta = gDelta;
        if (gDelta > maxGroundDelta) maxGroundDelta = gDelta;
      }
      st.footGroundDelta = maxGroundDelta;

      // ---- arms (IK to procedural wrist targets with natural elbow bend & contrapposto sway) ----
      const swingA = mw * lerp(0.38, 0.58, rw) * gaitOn;
      const sw = Math.sin(TAU * (phi - 0.25));
      const swCos = Math.cos(TAU * phi);
      rotYTo(chestNetYaw * 0.8, chestYawM);
      const maxArmReach = 0.98 * (L_UARM + L_FARM);
      for (let si = 0; si < 2; si++) {
        const sd = SIDE_DESC[si];
        m3VTo(brot[sd.bc], sd.dSh, vT0);
        vaddTo(bpos[sd.bc], vT0, shTmp);
        let a;
        if (st.seated) {
          if (sd.side < 0) {
            vset(hangTmp, -0.03, -0.41, 0.22);
          } else {
            vset(hangTmp, 0.08, -0.43, 0.20);
          }
        } else if (sd.side < 0) {
          vlerpTo(ARM_IDLE_L0, ARM_IDLE_L1, rw * mw, hangTmp);
          a = -swingA * sw * (sw > 0 ? 1.0 : lerp(0.85, 0.6, rw)) + 0.022 * Math.sin(time * TAU / 5.5 + 1.35) * idleW;
          rotXTo(a, mT0);
          m3VTo(mT0, hangTmp, hangTmp);
          hangTmp[2] += Math.max(0, -a) * 0.075;
          hangTmp[0] += Math.max(0, -a) * -0.045 - 0.008 * breath * idleW + 0.008 * idleShift * idleW;
        } else {
          vlerpTo(ARM_IDLE_R0, ARM_IDLE_R1, rw * mw, hangTmp);
          a = swingA * lerp(0.32, 0.16, rw) * sw + 0.014 * idleShift * idleW;
          rotXTo(a, mT0);
          m3VTo(mT0, hangTmp, hangTmp);
          hangTmp[0] += 0.006 * breath * idleW + 0.006 * Math.max(0, idleShift) * idleW - 0.024 * sT - 0.045 * st.fxThrust;
          hangTmp[1] += -0.042 * sT + 0.165 * st.fxThrust;
          hangTmp[2] += -0.035 * sT + 0.245 * st.fxThrust;
        }
        m3VTo(chestYawM, hangTmp, vT1);
        vaddTo(shTmp, vT1, wristTmp);
        if (sd.side > 0) wristTmp[1] -= 0.75 * pelvisDyn;

        let ow = 0;
        if (sd.side < 0 && inter && doorW > 0) {
          toModelTo(inter.handTarget, htTmp);
          // Prevent torso interpenetration: keep target ahead of front chest plane
          if (htTmp[2] < 0.22 && Math.abs(htTmp[0]) < 0.26) htTmp[2] = 0.22;
          const pdx = htTmp[0] - shTmp[0], pdz = htTmp[2] - shTmp[2];
          const pdl = Math.sqrt(pdx * pdx + pdz * pdz) || 1;
          vset(pushDirTmp, pdx / pdl, 0, pdz / pdl);
          vset(wristDoorTmp, htTmp[0] - pushDirTmp[0] * 0.035, htTmp[1] - 0.075, htTmp[2] - pushDirTmp[2] * 0.035);
          // Clamp reach target within 0.98 * (L_UARM + L_FARM) relative to pushing shoulder
          let rdx = wristDoorTmp[0] - shTmp[0], rdy = wristDoorTmp[1] - shTmp[1], rdz = wristDoorTmp[2] - shTmp[2];
          const rdl = Math.sqrt(rdx * rdx + rdy * rdy + rdz * rdz) || 1e-6;
          if (rdl > maxArmReach) {
            const sc = maxArmReach / rdl;
            wristDoorTmp[0] = shTmp[0] + rdx * sc; wristDoorTmp[1] = shTmp[1] + rdy * sc; wristDoorTmp[2] = shTmp[2] + rdz * sc;
          } else if (rdl < 0.18) {
            const sc = 0.18 / rdl;
            wristDoorTmp[0] = shTmp[0] + rdx * sc; wristDoorTmp[1] = shTmp[1] + rdy * sc; wristDoorTmp[2] = shTmp[2] + rdz * sc;
          }
          vlerpTo(wristTmp, wristDoorTmp, doorW, wristTmp);
          // Re-clamp blended target within safe anatomical reach
          rdx = wristTmp[0] - shTmp[0]; rdy = wristTmp[1] - shTmp[1]; rdz = wristTmp[2] - shTmp[2];
          const bdl = Math.sqrt(rdx * rdx + rdy * rdy + rdz * rdz);
          if (bdl > maxArmReach) {
            const sc = maxArmReach / bdl;
            wristTmp[0] = shTmp[0] + rdx * sc; wristTmp[1] = shTmp[1] + rdy * sc; wristTmp[2] = shTmp[2] + rdz * sc;
          }
          // palm (hand local +X for the left hand) faces the door, fingers up
          vset(vT2, 0, -1, 0);
          vscTo(pushDirTmp, -pushDirTmp[1], vT3);
          vsubTo(vT2, vT3, vT4);
          vnormTo(vT4, vT4);
          vcrossTo(pushDirTmp, vT4, vT5);
          m3SetCols(pushDirTmp, vT4, vT5, handRotOver);
          ow = doorW;
        }
        m3VTo(chestYawM, sd.side > 0 ? ARM_POLE_R : ARM_POLE_L, poleTmp);
        vnormTo(poleTmp, poleTmp);
        const armReach = twoBoneTo(shTmp, wristTmp, L_UARM, L_FARM, poleTmp, ikMid, ikEnd);
        if (sd.side < 0) st.armReachErrL = armReach; else st.armReachErrR = armReach;
        vcopy(bpos[sd.bu], shTmp);
        vsubTo(shTmp, ikMid, vT2);
        vscTo(poleTmp, -1, vT3);
        frameYZTo(vT2, vT3, brot[sd.bu]);
        vcopy(bpos[sd.bf], ikMid);
        m3ColTo(brot[sd.bu], 0, vT4);
        vsubTo(ikMid, ikEnd, vT5);
        frameXYTo(vT4, vT5, brot[sd.bf]);
        vcopy(bpos[sd.bh], ikEnd);
        const tremorX = sd.side > 0 && st.fxShake > 0.005 ? (0.0262 * st.fxShake * (0.62 * Math.sin(time * 47.1) + 0.38 * Math.sin(time * 54.7 + 2.1))) : 0;
        const tremorZ = sd.side > 0 && st.fxShake > 0.005 ? (0.0262 * st.fxShake * (0.58 * Math.cos(time * 50.9 + 0.8) + 0.42 * Math.sin(time * 44.3 + 1.4))) : 0;
        rotXTo(sd.side > 0
          ? (-0.12 - 0.14 * swingA * sw - 0.035 * swCos * mw - 0.24 * st.fxThrust + tremorX)
          : (0.18 * swingA * sw + 0.08 * swCos * mw + 0.04 * idleShift * idleW), mT0);
        if (tremorZ !== 0) {
          rotZTo(tremorZ, mT1);
          m3MulTo(mT0, mT1, mT2);
          m3MulTo(brot[sd.bf], mT2, hrTmp);
        } else {
          m3MulTo(brot[sd.bf], mT0, hrTmp);
        }
        if (ow > 0) m3LerpTo(hrTmp, handRotOver, ow, hrTmp);
        m3Copy(brot[sd.bh], hrTmp);
      }

      for (let b = 0; b < NB; b++) if (b !== B.lantern) setSkin(b);
    }

    // ---------------- lantern pendulum ----------------
    function updateLanternBone() {
      skinPointTo(B.handR, BIND_GRIP_POS, pivTmp);
      toModelTo(pivTmp, pmTmp);
      toModelTo(st.lp, lmTmp);
      vsubTo(pmTmp, lmTmp, upTmp);
      const tw = st.lanTw;
      vset(zHintTmp, Math.sin(tw), 0, Math.cos(tw));
      frameYZTo(upTmp, zHintTmp, brot[B.lantern]);
      vcopy(bpos[B.lantern], pmTmp);
      setSkin(B.lantern);
      // light at the flame
      skinPointTo(B.lantern, BIND_FLAME_POS, vT0);
      st.light.x = vT0[0]; st.light.y = vT0[1]; st.light.z = vT0[2];
    }

    function simulateLantern(dt, n, h) {
      skinPointTo(B.handR, BIND_GRIP_POS, pivTmp);
      const piv0 = st.pivPrev;
      const Lr = 0.19, damp = 0.976;
      const p = st.lp, pp = st.lpp;
      const pvd0 = (pivTmp[0] - piv0[0]) / n, pvd1 = (pivTmp[1] - piv0[1]) / n, pvd2 = (pivTmp[2] - piv0[2]) / n;
      for (let k = 1; k <= n; k++) {
        const a = k / n;
        const pvx = piv0[0] + (pivTmp[0] - piv0[0]) * a;
        const pvy = piv0[1] + (pivTmp[1] - piv0[1]) * a;
        const pvz = piv0[2] + (pivTmp[2] - piv0[2]) * a;
        {
          const raw0 = p[0] - pp[0], raw1 = p[1] - pp[1], raw2 = p[2] - pp[2];
          pp[0] = p[0]; pp[1] = p[1]; pp[2] = p[2];
          p[0] += pvd0 + (raw0 - pvd0) * damp - raw0 * 0.0015;
          p[1] += pvd1 + (raw1 - pvd1) * damp - raw1 * 0.0015 - 9.81 * h * h;
          p[2] += pvd2 + (raw2 - pvd2) * damp - raw2 * 0.0015;
        }
        // collide with the right thigh / shin / pelvis capsules (interpolated, leaving >= 8mm corridor for coat)
        for (let li = 0; li < 3; li++) {
          const ci = LANTERN_CAPS[li], o = ci * CAP_STRIDE;
          const ax = capPrev[o] + (capNow[o] - capPrev[o]) * a;
          const ay = capPrev[o + 1] + (capNow[o + 1] - capPrev[o + 1]) * a;
          const az = capPrev[o + 2] + (capNow[o + 2] - capPrev[o + 2]) * a;
          const bx = capPrev[o + 3] + (capNow[o + 3] - capPrev[o + 3]) * a;
          const by = capPrev[o + 4] + (capNow[o + 4] - capPrev[o + 4]) * a;
          const bz = capPrev[o + 5] + (capNow[o + 5] - capPrev[o + 5]) * a;
          const abx = bx - ax, aby = by - ay, abz = bz - az;
          const l2 = abx * abx + aby * aby + abz * abz;
          let ct = l2 > 1e-12 ? ((p[0] - ax) * abx + (p[1] - ay) * aby + (p[2] - az) * abz) / l2 : 0;
          ct = ct < 0 ? 0 : (ct > 1 ? 1 : ct);
          const qx = ax + abx * ct, qy = ay + aby * ct, qz = az + abz * ct;
          const rr = capNow[o + 6] + (capNow[o + 7] - capNow[o + 6]) * ct + 0.138;
          const dx = p[0] - qx, dy = p[1] - qy, dz = p[2] - qz;
          const dl = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (dl < rr && dl > 1e-6) { const s = rr / dl; p[0] = qx + dx * s; p[1] = qy + dy * s; p[2] = qz + dz * s; }
        }
        // rigid bail length + swing limit (<= 58°, the bail stops against the hood)
        let dx = p[0] - pvx, dy = p[1] - pvy, dz = p[2] - pvz;
        let dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        dx /= dl; dy /= dl; dz /= dl;
        const minDown = Math.cos(58 * PI / 180);
        if (-dy < minDown) {
          const hl = Math.sqrt(dx * dx + dz * dz) || 1e-6; const sn = Math.sqrt(1 - minDown * minDown);
          dx = dx / hl * sn; dz = dz / hl * sn; dy = -minDown;
        }
        p[0] = pvx + dx * Lr; p[1] = pvy + dy * Lr; p[2] = pvz + dz * Lr;
      }
      vcopy(st.pivPrev, pivTmp);
      // twist about the bail follows body yaw with a lagging spring
      st.lanTw -= wrapA(st.yaw - st.lanYawRef) * 0.72;
      st.lanTwV += (-36 * st.lanTw - 2.7 * st.lanTwV) * dt;
      st.lanTw = clamp(st.lanTw + st.lanTwV * dt, -0.68, 0.68);
      st.lanYawRef = st.yaw;
      updateLanternBone();
    }

    // ---------------- cloth colliders ----------------
    function writeCap(out, linOut, k, a, b, rA, rB, lA, lB) {
      const o = k * CAP_STRIDE;
      out[o] = a[0]; out[o + 1] = a[1]; out[o + 2] = a[2];
      out[o + 3] = b[0]; out[o + 4] = b[1]; out[o + 5] = b[2];
      out[o + 6] = rA; out[o + 7] = rB;
      if (linOut) {
        linOut[o] = a[0]; linOut[o + 1] = a[1]; linOut[o + 2] = a[2];
        linOut[o + 3] = b[0]; linOut[o + 4] = b[1]; linOut[o + 5] = b[2];
        linOut[o + 6] = lA; linOut[o + 7] = lB;
      }
    }
    function buildCapsules(out, linOut) {
      // Left leg
      toWorldTo(bpos[B.thighL], capA); toWorldTo(bpos[B.shinL], capB); toWorldTo(bpos[B.footL], capC);
      writeCap(out, linOut, 0, capA, capB, 0.110, 0.106, 0.102, 0.098);
      writeCap(out, linOut, 1, capB, capC, 0.106, 0.096, 0.098, 0.088);
      // Right leg
      toWorldTo(bpos[B.thighR], capA); toWorldTo(bpos[B.shinR], capB); toWorldTo(bpos[B.footR], capC);
      writeCap(out, linOut, 2, capA, capB, 0.110, 0.106, 0.102, 0.098);
      writeCap(out, linOut, 3, capB, capC, 0.106, 0.096, 0.098, 0.088);
      // Pelvis
      toWorldTo(bpos[B.pelvis], capA); capA[1] -= 0.04;
      vaddTo(bpos[B.pelvis], PELVIS_DOWN_OFF, vT0); toWorldTo(vT0, capB);
      writeCap(out, linOut, 4, capA, capB, 0.128, 0.126, 0.120, 0.118);
      // Upper arms (11, 12), forearms (5, 6), hands (7, 13)
      toWorldTo(bpos[B.uarmL], capA); toWorldTo(bpos[B.farmL], capB); toWorldTo(bpos[B.handL], capC);
      writeCap(out, linOut, 11, capA, capB, 0.072, 0.066, 0.066, 0.060);
      writeCap(out, linOut, 5, capB, capC, 0.068, 0.064, 0.062, 0.058);
      m3VTo(brot[B.handL], HAND_GRIP_LOCAL_NEG, vT0); vaddTo(bpos[B.handL], vT0, vT1); toWorldTo(vT1, capD);
      writeCap(out, linOut, 7, capC, capD, 0.056, 0.052, 0.050, 0.046);

      toWorldTo(bpos[B.uarmR], capA); toWorldTo(bpos[B.farmR], capB); toWorldTo(bpos[B.handR], capC);
      writeCap(out, linOut, 12, capA, capB, 0.072, 0.066, 0.066, 0.060);
      writeCap(out, linOut, 6, capB, capC, 0.068, 0.064, 0.062, 0.058);
      m3VTo(brot[B.handR], HAND_GRIP_LOCAL_NEG, vT0); vaddTo(bpos[B.handR], vT0, vT1); toWorldTo(vT1, capD);
      writeCap(out, linOut, 13, capC, capD, 0.056, 0.052, 0.050, 0.046);

      // Full lantern hood-to-base capsule along actual swinging axis
      const lt = st.pivPrev, lc = st.lp;
      let ldx = lc[0] - lt[0], ldy = lc[1] - lt[1], ldz = lc[2] - lt[2];
      const ldl = Math.sqrt(ldx * ldx + ldy * ldy + ldz * ldz) || 1;
      ldx /= ldl; ldy /= ldl; ldz /= ldl;
      vset(capA, lt[0] + ldx * 0.105, lt[1] + ldy * 0.105, lt[2] + ldz * 0.105);
      vset(capB, lt[0] + ldx * 0.305, lt[1] + ldy * 0.305, lt[2] + ldz * 0.305);
      writeCap(out, linOut, 8, capA, capB, 0.130, 0.130, 0.122, 0.122);

      // Boot / foot capsules (heel to forefoot in each foot's world pose)
      m3VTo(brot[B.footL], FOOT_CAP_A, vT0); vaddTo(bpos[B.footL], vT0, vT1); toWorldTo(vT1, capA);
      m3VTo(brot[B.footL], FOOT_CAP_B, vT0); vaddTo(bpos[B.footL], vT0, vT1); toWorldTo(vT1, capB);
      writeCap(out, linOut, 9, capA, capB, 0.090, 0.078, 0.082, 0.070);

      m3VTo(brot[B.footR], FOOT_CAP_A, vT0); vaddTo(bpos[B.footR], vT0, vT1); toWorldTo(vT1, capA);
      m3VTo(brot[B.footR], FOOT_CAP_B, vT0); vaddTo(bpos[B.footR], vT0, vT1); toWorldTo(vT1, capB);
      writeCap(out, linOut, 10, capA, capB, 0.090, 0.078, 0.082, 0.070);
    }

    // ---------------- cloth simulation ----------------
    // Arms/lantern run first; pelvis, boots, thighs/shins run last so legs/boots always prevail
    const CAP_ORDER = new Int32Array([11, 12, 5, 6, 7, 13, 8, 4, 9, 10, 0, 1, 2, 3]);
    function collideParticle(caps, out, minY) {
      let px = out[0], py = out[1], pz = out[2];
      const cx = out[3], cz = out[4];
      const hasMinY = minY !== undefined;
      for (let pass = 0; pass < 16; pass++) {
        let anyPushed = false;
        for (let ki = 0; ki < NCAP; ki++) {
          const k = CAP_ORDER[ki];
          const o = k * CAP_STRIDE;
          const ax = caps[o], ay = caps[o + 1], az = caps[o + 2], bx = caps[o + 3], by = caps[o + 4], bz = caps[o + 5];
          const abx = bx - ax, aby = by - ay, abz = bz - az;
          const l2 = abx * abx + aby * aby + abz * abz;
          let t = l2 > 1e-12 ? ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / l2 : 0;
          t = t < 0 ? 0 : (t > 1 ? 1 : t);
          const r = caps[o + 6] + (caps[o + 7] - caps[o + 6]) * t;
          const qx = ax + abx * t, qy = ay + aby * t, qz = az + abz * t;
          let dx = px - qx, dy = py - qy, dz = pz - qz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= r * r) continue;
          anyPushed = true;
          const d = Math.sqrt(d2);
          // Outward radial direction away from body axis (never inverted for arms/lantern)
          let ox = px - cx, oz = pz - cz; const ol = Math.sqrt(ox * ox + oz * oz) || 1; ox /= ol; oz /= ol;
          let nx = ox, ny = 0, nz = oz;
          if (l2 > 1e-12) { const il = 1 / Math.sqrt(l2); const ux = abx * il, uy = aby * il, uz = abz * il; const dd = nx * ux + ny * uy + nz * uz; nx -= ux * dd; ny -= uy * dd; nz -= uz * dd; }
          const nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
          if (nl < 1e-6) { nx = ox; ny = 0; nz = oz; } else { nx /= nl; ny /= nl; nz /= nl; }
          const isBody = k <= 4 || k === 9 || k === 10;
          if (isBody) {
            const side = dx * nx + dy * ny + dz * nz;
            if (side < 0 || d < 1e-5) {
              if (pass < 4) {
                dx -= 2 * side * nx; dy -= 2 * side * ny; dz -= 2 * side * nz;
                const dl = Math.sqrt(dx * dx + dy * dy + dz * dz);
                if (dl < 1e-5) { dx = nx; dy = ny; dz = nz; } else { dx /= dl; dy /= dl; dz /= dl; }
              } else {
                dx = nx; dy = ny; dz = nz;
              }
            } else { dx /= d; dy /= d; dz /= d; }
          } else {
            if (d < 1e-5) {
              dx = nx; dy = ny; dz = nz;
            } else {
              dx /= d; dy /= d; dz /= d;
            }
          }
          const rPush = r + 2e-5;
          px = qx + dx * rPush; py = qy + dy * rPush; pz = qz + dz * rPush;
          if (hasMinY && py < minY) {
            py = minY;
            const dyMin = py - qy;
            const rem2 = rPush * rPush - dyMin * dyMin;
            if (rem2 > 0) {
              const hr = Math.sqrt(rem2) + 1e-5;
              let hx = px - qx, hz = pz - qz;
              let hl = Math.sqrt(hx * hx + hz * hz);
              if (hl < 1e-5) { hx = ox; hz = oz; hl = 1; }
              px = qx + (hx / hl) * hr;
              pz = qz + (hz / hl) * hr;
            }
          }
        }
        if (!anyPushed) break;
      }
      out[0] = px; out[1] = py; out[2] = pz;
    }

    const pelSub = new Float64Array(12);
    function simulateCloth(dt, n, h, s, gh) {
      const R = SKW, b = B.pelvis * 12;
      const wind = st.wind;
      const g = -9.81;
      const t = st.time;
      // ground sample (lower rows only)
      for (let r = 2; r < NROW; r++) for (let c = 0; c < NCOL; c++) {
        const i = r * NCOL + c; cG[i] = gh(cp[i * 3], cp[i * 3 + 2]);
      }
      let hr = h / (st.hPrev || h);
      const bvx = st.vx * h, bvz = st.vz * h;
      for (let k = 1; k <= n; k++) {
        if (k > 1) hr = 1;
        const a = k / n;
        for (let q = 0; q < NCAP * CAP_STRIDE; q++) capSub[q] = capPrev[q] + (capNow[q] - capPrev[q]) * a;
        for (let q = 0; q < 12; q++) pelSub[q] = pelPrev[q] + (R[b + q] - pelPrev[q]) * a;
        const pcx = pelSub[9] + pelSub[1] * 0.98, pcz = pelSub[11] + pelSub[7] * 0.98;
        for (let r = 0; r < NROW; r++) {
          const ks = SHAPE_K[r];
          for (let c = 0; c < NCOL; c++) {
            const i = r * NCOL + c, i3 = i * 3;
            const x = cRest[i3], y = cRest[i3 + 1], z = cRest[i3 + 2];
            const tx = pelSub[0] * x + pelSub[1] * y + pelSub[2] * z + pelSub[9];
            const ty = pelSub[3] * x + pelSub[4] * y + pelSub[5] * z + pelSub[10];
            const tz = pelSub[6] * x + pelSub[7] * y + pelSub[8] * z + pelSub[11];
            if (r === 0) { cp[i3] = cpp[i3] = tx; cp[i3 + 1] = cpp[i3 + 1] = ty; cp[i3 + 2] = cpp[i3 + 2] = tz; continue; }
            // damping relative to the body's motion (+ mild air drag so the coat trails a little)
            const rx = (cp[i3] - cpp[i3]) * hr, ry = (cp[i3 + 1] - cpp[i3 + 1]) * hr, rz = (cp[i3 + 2] - cpp[i3 + 2]) * hr;
            const vx = rx - (rx - bvx) * 0.02 - rx * 0.0022, vy = ry * 0.98, vz = rz - (rz - bvz) * 0.02 - rz * 0.0022;
            cpp[i3] = cp[i3]; cpp[i3 + 1] = cp[i3 + 1]; cpp[i3 + 2] = cp[i3 + 2];
            const rowW = r / CRW;
            const gust = 1.0 + 0.55 * Math.sin(t * 1.9 + c * 0.45 + r * 0.6) + 0.35 * Math.sin(t * 4.1 + c * 1.3);
            const amb = st.indoor ? 0.08 : 0.38;
            const ambX = amb * (0.65 * Math.sin(t * 1.35 + c * 0.32 + r * 0.45) + 0.35 * Math.cos(t * 2.85 - r * 0.7));
            const ambZ = amb * (0.60 * Math.cos(t * 1.15 + c * 0.28) - 0.35 * Math.sin(t * 3.1 + r * 0.55));
            const ax = (wind[0] * 2.2 * gust + ambX) * rowW, az = (wind[1] * 2.2 * gust + ambZ) * rowW;
            let nx = cp[i3] + vx + ax * h * h, ny = cp[i3 + 1] + vy + g * h * h, nz = cp[i3 + 2] + vz + az * h * h;
            nx += (tx - nx) * ks; ny += (ty - ny) * ks; nz += (tz - nz) * ks;
            cp[i3] = nx; cp[i3 + 1] = ny; cp[i3 + 2] = nz;
          }
        }
        for (let it = 0; it < 4; it++) {
          for (let q = 0; q < NCONS; q++) {
            const i = CONS[q * 4], j = CONS[q * 4 + 1], rest = CONS[q * 4 + 2], kk = CONS[q * 4 + 3];
            const i3 = i * 3, j3 = j * 3;
            const dx = cp[j3] - cp[i3], dy = cp[j3 + 1] - cp[i3 + 1], dz = cp[j3 + 2] - cp[i3 + 2];
            const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (d < 1e-9) continue;
            const pinI = i < NCOL, pinJ = j < NCOL;
            if (pinI && pinJ) continue;
            const diff = (d - rest) / d * kk;
            if (pinI) { cp[j3] -= dx * diff; cp[j3 + 1] -= dy * diff; cp[j3 + 2] -= dz * diff; }
            else if (pinJ) { cp[i3] += dx * diff; cp[i3 + 1] += dy * diff; cp[i3 + 2] += dz * diff; }
            else {
              const hd = diff * 0.5;
              cp[i3] += dx * hd; cp[i3 + 1] += dy * hd; cp[i3 + 2] += dz * hd;
              cp[j3] -= dx * hd; cp[j3 + 1] -= dy * hd; cp[j3 + 2] -= dz * hd;
            }
          }
          // collisions
          o3Tmp[3] = pcx; o3Tmp[4] = pcz;
          for (let i = NCOL; i < NP; i++) {
            const i3 = i * 3;
            o3Tmp[0] = cp[i3]; o3Tmp[1] = cp[i3 + 1]; o3Tmp[2] = cp[i3 + 2];
            collideParticle(capSub, o3Tmp);
            cp[i3] = o3Tmp[0]; cp[i3 + 1] = o3Tmp[1]; cp[i3 + 2] = o3Tmp[2];
            const gy = cG[i] > -1e8 ? cG[i] + 0.02 : -1e9;
            if (cp[i3 + 1] < gy) { cp[i3 + 1] = gy; cpp[i3] = lerp(cpp[i3], cp[i3], 0.5); cpp[i3 + 2] = lerp(cpp[i3 + 2], cp[i3 + 2], 0.5); }
          }
        }
      }
      // final ground + leg pass at the particles' new positions (stairs / kerbs)
      const pcxF = R[b + 9] + R[b + 1] * 0.98, pczF = R[b + 11] + R[b + 7] * 0.98;
      o3Tmp[3] = pcxF; o3Tmp[4] = pczF;
      for (let r = 2; r < NROW; r++) for (let c = 0; c < NCOL; c++) {
        const i = r * NCOL + c, i3 = i * 3;
        cG[i] = gh(cp[i3], cp[i3 + 2]);
        if (cp[i3 + 1] < cG[i] + 0.02) {
          cp[i3 + 1] = cG[i] + 0.02;
          o3Tmp[0] = cp[i3]; o3Tmp[1] = cp[i3 + 1]; o3Tmp[2] = cp[i3 + 2];
          collideParticle(capNow, o3Tmp);
          cp[i3] = o3Tmp[0]; cp[i3 + 1] = Math.max(o3Tmp[1], cG[i] + 0.02); cp[i3 + 2] = o3Tmp[2];
        }
      }
      st.hPrev = h;
    }

    // ---------------- scarf tails ----------------
    function collideScarfPoint(arr, i3, margin) {
      const Rc = SKW;
      const baseM = margin !== undefined ? margin : 0.034;
      let px = arr[i3], py = arr[i3 + 1], pz = arr[i3 + 2];
      // 1) Keep tails clear of upper-arm / forearm capsules
      for (let ai = 0; ai < 4; ai++) {
        const k = SCARF_ARM_CAPS[ai], o = k * CAP_STRIDE;
        const ax = capNow[o], ay = capNow[o + 1], az = capNow[o + 2], bx = capNow[o + 3], by = capNow[o + 4], bz = capNow[o + 5];
        const abx = bx - ax, aby = by - ay, abz = bz - az;
        const l2 = abx * abx + aby * aby + abz * abz;
        let ct = l2 > 1e-12 ? ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / l2 : 0;
        ct = ct < 0 ? 0 : (ct > 1 ? 1 : ct);
        const qx = ax + abx * ct, qy = ay + aby * ct, qz = az + abz * ct;
        const rr = capNow[o + 6] + (capNow[o + 7] - capNow[o + 6]) * ct + 0.014;
        const dx = px - qx, dy = py - qy, dz = pz - qz;
        const dl = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dl < rr && dl > 1e-6) {
          const s = rr / dl;
          px = qx + dx * s; py = qy + dy * s; pz = qz + dz * s;
        }
      }
      // 2) Torso + collar front-drape constraints across chest, spine2, spine1, pelvis
      for (let bi = 0; bi < 4; bi++) {
        const bone = SCARF_BONES[bi];
        const bc = bone * 12;
        const wx = px - Rc[bc + 9], wy = py - Rc[bc + 10], wz = pz - Rc[bc + 11];
        const lx = Rc[bc] * wx + Rc[bc + 3] * wy + Rc[bc + 6] * wz;
        const ly = Rc[bc + 1] * wx + Rc[bc + 4] * wy + Rc[bc + 7] * wz;
        let lz = Rc[bc + 2] * wx + Rc[bc + 5] * wy + Rc[bc + 8] * wz;
        let moved = false;
        // Prevent scarf tails from flipping behind the upturned collar / shoulder line
        if (bone === B.chest && ly > 1.32 && lz < 0.032) {
          lz = 0.032;
          moved = true;
        }
        if (ly >= 0.94 && ly <= 1.54) {
          torsoAt(ly, tq);
          const lapelPad = (lz > 0.02 && ly > 1.14 && ly < 1.52) ? 0.011 : 0;
          const capePad = (ly > 1.23 && ly < 1.51 && (Math.abs(lx) > 0.13 || lz < 0.04)) ? 0.024 : 0;
          const m = baseM + (ly < 1.06 ? 0.012 : 0.008) + Math.max(lapelPad, capePad);
          const A = tq[0] + m, Bz = tq[1] + m, zc = tq[2], ne = tq[3];
          const fx = Math.abs(lx) / A, fz = Math.abs(lz - zc) / Bz;
          const f = Math.pow(fx, ne) + Math.pow(fz, ne);
          if (f < 1) {
            const sc = f > 1e-6 ? Math.pow(f, -1 / ne) : 1 / Math.max(1e-3, fz);
            let nlx = lx * sc, nlz = zc + (lz - zc) * sc;
            if (f <= 1e-6) { nlx = lx; nlz = zc + Bz; }
            if (bone === B.chest && ly > 1.32 && nlz < 0.032) nlz = 0.032;
            px = Rc[bc] * nlx + Rc[bc + 1] * ly + Rc[bc + 2] * nlz + Rc[bc + 9];
            py = Rc[bc + 3] * nlx + Rc[bc + 4] * ly + Rc[bc + 5] * nlz + Rc[bc + 10];
            pz = Rc[bc + 6] * nlx + Rc[bc + 7] * ly + Rc[bc + 8] * nlz + Rc[bc + 11];
            moved = false;
          }
        }
        if (moved) {
          px = Rc[bc] * lx + Rc[bc + 1] * ly + Rc[bc + 2] * lz + Rc[bc + 9];
          py = Rc[bc + 3] * lx + Rc[bc + 4] * ly + Rc[bc + 5] * lz + Rc[bc + 10];
          pz = Rc[bc + 6] * lx + Rc[bc + 7] * ly + Rc[bc + 8] * lz + Rc[bc + 11];
        }
      }
      arr[i3] = px; arr[i3 + 1] = py; arr[i3 + 2] = pz;
    }

    function simulateTails(dt, n, h) {
      const wind = st.wind;
      const bvx = st.vx * h, bvz = st.vz * h;
      const tl0 = tails[0], tl1 = tails[1];
      const minPairSep = (tl0.w + tl1.w) * 0.65;
      const bc = B.chest * 12;
      const fwX = SKW[bc + 2], fwY = SKW[bc + 5], fwZ = SKW[bc + 8];
      for (let k = 1; k <= n; k++) {
        for (let ti = 0; ti < 2; ti++) {
          const tl = tails[ti];
          skinPointTo(B.chest, tl.anchor, vT0);
          const p = tl.p, pp = tl.pp;
          p[0] = pp[0] = vT0[0]; p[1] = pp[1] = vT0[1]; p[2] = pp[2] = vT0[2];
          for (let i = 1; i < SK_N; i++) {
            const i3 = i * 3;
            const rx = p[i3] - pp[i3], ry = p[i3 + 1] - pp[i3 + 1], rz = p[i3 + 2] - pp[i3 + 2];
            const upperDrag = i <= 3 ? 0.065 : 0.03;
            const vx = rx - (rx - bvx) * upperDrag - rx * 0.002, vy = ry * 0.97, vz = rz - (rz - bvz) * upperDrag - rz * 0.002;
            pp[i3] = p[i3]; pp[i3 + 1] = p[i3 + 1]; pp[i3 + 2] = p[i3 + 2];
            const gust = 1 + 0.55 * Math.sin(st.time * 2.3 + i * 0.7 + tl.phase) + 0.28 * Math.cos(st.time * 3.9 + i * 1.1 - tl.phase);
            const ambT = st.indoor ? 0.10 : 0.45;
            const ambTx = ambT * Math.sin(st.time * 1.7 + i * 0.55 + tl.phase);
            const ambTz = ambT * Math.cos(st.time * 1.3 + i * 0.45 - tl.phase);
            const windAtt = i <= 3 ? (0.55 + 0.15 * (i - 1)) : 1.0;
            const settleG = i <= 3 ? (1.40 - 0.10 * (i - 1)) : 1.0;
            p[i3] += vx + (wind[0] * 1.15 * gust + ambTx) * windAtt * h * h;
            p[i3 + 1] += vy - 9.81 * settleG * h * h;
            p[i3 + 2] += vz + (wind[1] * 1.15 * gust + ambTz) * windAtt * h * h;
          }
        }
        for (let it = 0; it < 4; it++) {
          for (let ti = 0; ti < 2; ti++) {
            const tl = tails[ti], p = tl.p;
            for (let i = 0; i < SK_N - 1; i++) {
              const i3 = i * 3, j3 = i3 + 3;
              const dx = p[j3] - p[i3], dy = p[j3 + 1] - p[i3 + 1], dz = p[j3 + 2] - p[i3 + 2];
              const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
              const diff = (d - tl.len) / d;
              if (i === 0) { p[j3] -= dx * diff; p[j3 + 1] -= dy * diff; p[j3 + 2] -= dz * diff; }
              else { p[i3] += dx * diff * 0.5; p[i3 + 1] += dy * diff * 0.5; p[i3 + 2] += dz * diff * 0.5; p[j3] -= dx * diff * 0.5; p[j3 + 1] -= dy * diff * 0.5; p[j3 + 2] -= dz * diff * 0.5; }
            }
          }
          // Tail-to-tail separation constraint (keeps Tail 0 cleanly layered ahead/side of Tail 1)
          const p0 = tl0.p, p1 = tl1.p;
          for (let i = 1; i < SK_N; i++) {
            const i3 = i * 3;
            for (let dj = -1; dj <= 1; dj++) {
              const j = i + dj;
              if (j < 1 || j >= SK_N) continue;
              const j3 = j * 3;
              const dx = p0[i3] - p1[j3], dy = p0[i3 + 1] - p1[j3 + 1], dz = p0[i3 + 2] - p1[j3 + 2];
              const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
              if (d < minPairSep) {
                const push = (minPairSep - d) * 0.5;
                if (d > 1e-5) {
                  const inv = push / d;
                  p0[i3] += dx * inv; p0[i3 + 1] += dy * inv; p0[i3 + 2] += dz * inv;
                  p1[j3] -= dx * inv; p1[j3 + 1] -= dy * inv; p1[j3 + 2] -= dz * inv;
                } else {
                  p0[i3] += fwX * push; p0[i3 + 1] += fwY * push; p0[i3 + 2] += fwZ * push;
                  p1[j3] -= fwX * push; p1[j3 + 1] -= fwY * push; p1[j3 + 2] -= fwZ * push;
                }
              }
            }
          }
          for (let ti = 0; ti < 2; ti++) {
            const p = tails[ti].p;
            for (let i = 1; i < SK_N; i++) collideScarfPoint(p, i * 3, 0.034);
          }
        }
      }
    }

    // ---------------- first-person viewmodel update ----------------
    function updateFPViewmodel(dt, s, snap) {
      if (st.hiding) {
        st.fpLanternVisible = false;
        st.fpPoseReady = true;
        st.light.r = 0; st.light.g = 0; st.light.b = 0; st.light.radius = 0;
        return;
      }
      const cp = s && s.camPos && s.camPos.length >= 3 ? s.camPos : null;
      const cx = cp && Number.isFinite(cp[0]) ? cp[0] : st.x;
      const cy = cp && Number.isFinite(cp[1]) ? cp[1] : (st.y + 1.68);
      const cz = cp && Number.isFinite(cp[2]) ? cp[2] : st.z;
      const camYaw = wrapA(Number.isFinite(s && s.camYaw) ? s.camYaw : st.yaw);
      const camPitch = clamp(Number.isFinite(s && s.camPitch) ? s.camPitch : st.lastCamPitch, -1.45, 1.45);
      const reachTarget = clamp(Number.isFinite(s && s.fpReachScale) ? s.fpReachScale : 1.0, 0.45, 1.0);

      st.fpCamPos[0] = cx; st.fpCamPos[1] = cy; st.fpCamPos[2] = cz;
      st.fpCamYaw = camYaw;
      st.fpCamPitch = camPitch;

      const deltaYaw = wrapA(camYaw - st.fpPrevYaw);
      const rawDYaw = Number.isFinite(s && s.dYaw)
        ? (Math.abs(s.dYaw) > 25.0 ? 0 : s.dYaw)
        : (dt > 1e-5 && !snap && Math.abs(deltaYaw) < 0.75 ? deltaYaw / dt : 0);
      st.fpPrevYaw = camYaw;

      const inter = s && s.interact && s.interact.type === 'door' ? s.interact : null;
      const doorT = inter ? clamp(+inter.t0to1 || 0, 0, 1) : 0;
      const doorTarget = Number.isFinite(s && s.doorPush)
        ? clamp(s.doorPush, 0, 1)
        : (inter ? smooth(0.0, 0.25, doorT) * (1 - smooth(0.75, 1.0, doorT)) : 0);

      if (snap) {
        st.fpReachScale = reachTarget;
        st.fpDoorPush = doorTarget;
        st.fpPrevPitch = camPitch;
        st.fpPitchLag = 0; st.fpPitchLagV = 0;
        st.fpSwX = 0; st.fpSwXV = 0; st.fpSwZ = 0; st.fpSwZV = 0;
        st.fpLanTw = 0; st.fpLanTwV = 0;
      } else {
        st.fpReachScale += (reachTarget - st.fpReachScale) * Math.min(1, dt * 18);
        const pushRate = doorTarget > st.fpDoorPush ? 20 : 12;
        st.fpDoorPush += (doorTarget - st.fpDoorPush) * Math.min(1, dt * pushRate);
        const rawDPitch = camPitch - st.fpPrevPitch;
        const dPitch = (dt > 1e-5 && Math.abs(rawDPitch) < 0.45) ? clamp(rawDPitch / dt, -5, 5) : 0;
        st.fpPrevPitch = camPitch;
        st.fpPitchLagV += ((-dPitch * 0.045 - st.fpPitchLag) * 34 - st.fpPitchLagV * 7.8) * dt;
        st.fpPitchLag = clamp(st.fpPitchLag + st.fpPitchLagV * dt, -0.18, 0.18);
        const turnKick = clamp(rawDYaw, -6, 6);
        const idleBreeze = (1 - st.moveW) * (0.016 * Math.sin(st.time * 1.45) + 0.008 * Math.cos(st.time * 2.75));
        const targetSwX = clamp(-turnKick * 0.068 + st.moveW * Math.cos(st.phase * TAU) * 0.055 + idleBreeze, -0.36, 0.36);
        const targetSwZ = clamp(st.moveW * Math.sin(st.phase * TAU) * 0.042 - st.accLean * 0.72 + (1 - st.moveW) * 0.008 * Math.cos(st.time * 1.1), -0.30, 0.30);
        st.fpSwXV += ((targetSwX - st.fpSwX) * 30 - st.fpSwXV * 6.4) * dt;
        st.fpSwZV += ((targetSwZ - st.fpSwZ) * 30 - st.fpSwZV * 6.4) * dt;
        st.fpSwX = clamp(st.fpSwX + st.fpSwXV * dt, -0.38, 0.38);
        st.fpSwZ = clamp(st.fpSwZ + st.fpSwZV * dt, -0.34, 0.34);
        if (st.fpReachScale < 0.75) {
          const minSwZ = lerp(-0.04, -0.34, clamp((st.fpReachScale - 0.45) / 0.30, 0, 1));
          if (st.fpSwZ < minSwZ) st.fpSwZ = minSwZ;
        }
        st.fpLanTwV += ((-turnKick * 0.11 + st.moveW * 0.05 * Math.sin(st.phase * TAU) - st.fpLanTw) * 24 - st.fpLanTwV * 5.8) * dt;
        st.fpLanTw = clamp(st.fpLanTw + st.fpLanTwV * dt, -0.60, 0.60);
      }

      // Camera basis in world space (+X right, +Y up, +Z forward)
      const cYaw = Math.cos(camYaw), sYaw = Math.sin(camYaw);
      const cPit = Math.cos(camPitch), sPit = Math.sin(camPitch);
      vset(fpR, cYaw, 0, sYaw);
      vset(fpF, sYaw * cPit, sPit, -cYaw * cPit);
      vset(fpU, -sYaw * sPit, cPit, cYaw * sPit);
      m3SetCols(fpR, fpU, fpF, fpCamMat);

      const tReach = clamp((st.fpReachScale - 0.45) / 0.55, 0, 1);
      const sT = smooth(0, 1, st.stealthT);
      const breathY = 0.0058 * Math.sin(st.time * 1.42) + 0.0017 * Math.sin(st.time * 2.84);
      const breathX = 0.0036 * Math.cos(st.time * 0.71) + 0.0015 * Math.sin(st.time * 1.42 + 0.6);
      const breathZ = 0.0018 * Math.sin(st.time * 0.71 + 1.1);
      const bobScale = st.seated ? 0.0 : lerp(1.0, 0.45, sT);
      const strideBobY = (-0.0135 * st.moveW * Math.abs(Math.sin(st.phase * TAU)) + 0.0042 * st.moveW * Math.cos(st.phase * TAU * 2)) * bobScale;
      const strideSwayX = (0.0128 * st.moveW * Math.cos(st.phase * TAU) + 0.0022 * st.moveW * Math.sin(st.phase * TAU * 2)) * bobScale;
      const strideFwdZ = (0.0074 * st.moveW * Math.sin(st.phase * TAU * 2)) * bobScale;
      const wristFollowX = -st.fpSwX * 0.022;
      const wristFollowZ = -st.fpSwZ * 0.016;

      // ---- Right forearm/cuff + slim gloved hand gripping 0.575-scale lantern bail around exact pivot [0,0,0] ----
      // Positioned slightly lower & right for unobstructed photoreal 1P sightline; in stealth (`X`) tucks inward & hooded clearly above bottom HUD
      // Story Mode Lantern FX (#169): 0.25s forward-upward flare thrust + ±1.5 deg @ 7-9 Hz dread hand tremor!
      const fxSh = st.fxShake;
      const shakePitch = fxSh > 0.005 ? (0.0262 * fxSh * (0.62 * Math.sin(st.time * 47.1) + 0.38 * Math.sin(st.time * 54.7 + 2.1))) : 0;
      const shakeRoll  = fxSh > 0.005 ? (0.0262 * fxSh * (0.58 * Math.cos(st.time * 50.9 + 0.8) + 0.42 * Math.sin(st.time * 44.3 + 1.4))) : 0;
      const shakePosX  = fxSh > 0.005 ? (0.0038 * fxSh * Math.sin(st.time * 51.5 + 0.4)) : 0;
      const shakePosY  = fxSh > 0.005 ? (0.0034 * fxSh * Math.cos(st.time * 46.8 + 1.9)) : 0;
      const thrust = st.fxThrust;
      const stealthDropY = -0.026 * sT + 0.016 * st.flareT + 0.055 * thrust + (st.seated ? -0.022 * (1 - sT) : 0.0);
      const stealthInX = -0.068 * sT * (0.35 + 0.65 * tReach) - 0.072 * thrust;
      const stealthBackZ = -0.024 * sT * tReach + 0.110 * thrust * tReach;
      const gripRx = 0.262 * (0.44 + 0.56 * st.fpReachScale) + breathX + strideSwayX + wristFollowX + stealthInX + shakePosX;
      const gripUy = lerp(0.044, -0.012, tReach) + breathY + strideBobY + st.fpPitchLag * 0.075 + stealthDropY + shakePosY;
      const gripFz = Math.max(0.235, lerp(0.235, 0.395, tReach) + breathZ + strideFwdZ + wristFollowZ + stealthBackZ);
      vset(fpTmp0, gripRx, gripUy, gripFz); // bail grip pivot in camera space

      rotXTo(-camPitch * 0.28 + st.fpPitchLag * 1.08 - st.fpSwZ * 0.14 + 0.058 * Math.sin(st.phase * TAU) * st.moveW * bobScale + 0.019 * Math.cos(st.time * 1.42) * (1 - st.moveW) + 0.22 * sT - 0.06 * st.flareT - 0.18 * thrust + shakePitch, mT0);
      rotZTo(0.05 - st.fpSwX * 0.26 + 0.014 * Math.sin(st.time * 0.71) * (1 - st.moveW) + 0.28 * sT + shakeRoll, mT1);
      rotYTo(-0.08 + st.fpSwX * 0.18 + st.fpLanTw * 0.14 + 0.18 * sT - 0.12 * thrust, mT2);
      m3MulTo(mT1, mT2, mT3);
      m3MulTo(mT0, mT3, fpArmRRot);

      const oR = FPB.armR * 12;
      m3MulTo(fpCamMat, fpArmRRot, mT4);
      for (let i = 0; i < 9; i++) FP_SKW[oR + i] = mT4[i];
      m3VTo(fpCamMat, fpTmp0, fpTmp3);
      FP_SKW[oR + 9] = cx + fpTmp3[0];
      FP_SKW[oR + 10] = cy + fpTmp3[1];
      FP_SKW[oR + 11] = cz + fpTmp3[2];

      // ---- Handheld lantern hanging under gravity + pendulum sway (tilted hooded inward in stealth) ----
      m3VTo(fpCamMat, fpTmp0, fpTmp3);
      const pivWx = cx + fpTmp3[0], pivWy = cy + fpTmp3[1], pivWz = cz + fpTmp3[2];
      const hoodTiltR = 0.28 * sT + shakeRoll * 0.85;
      const hoodTiltF = 0.24 * sT - 0.16 * thrust + shakePitch * 0.85;
      vset(fpTmp4,
        -(st.fpSwX * fpR[0] + st.fpSwZ * fpF[0]) + hoodTiltR * fpR[0] + hoodTiltF * fpF[0],
        1.0,
        -(st.fpSwX * fpR[2] + st.fpSwZ * fpF[2]) + hoodTiltR * fpR[2] + hoodTiltF * fpF[2]
      );
      vnormTo(fpTmp4, fpTmp4);
      const zYaw = camYaw + st.fpLanTw;
      vset(zHintTmp, Math.sin(zYaw), 0, -Math.cos(zYaw));
      frameYZTo(fpTmp4, zHintTmp, fpLanRot);
      const oLan = FPB.lantern * 12;
      for (let i = 0; i < 9; i++) FP_SKW[oLan + i] = fpLanRot[i];
      FP_SKW[oLan + 9] = pivWx;
      FP_SKW[oLan + 10] = pivWy;
      FP_SKW[oLan + 11] = pivWz;

      // Exact world position of FP viewmodel lantern flame for getLanternLight()
      m3ColTo(fpLanRot, 1, fpTmp1);
      st.light.x = pivWx + fpTmp1[0] * FP_FLAME_LOCAL_Y;
      st.light.y = pivWy + fpTmp1[1] * FP_FLAME_LOCAL_Y;
      st.light.z = pivWz + fpTmp1[2] * FP_FLAME_LOCAL_Y;
      st.lp[0] = st.light.x; st.lp[1] = st.light.y; st.lp[2] = st.light.z;
      st.lpp[0] = st.light.x; st.lpp[1] = st.light.y; st.lpp[2] = st.light.z;
      st.pivPrev[0] = pivWx; st.pivPrev[1] = pivWy; st.pivPrev[2] = pivWz;
      st.lv[0] = 0; st.lv[1] = 0; st.lv[2] = 0;

      // ---- Left forearm + gloved hand (doorPush OR left-hand heldItem clear of right-hand lantern) ----
      const push = smooth(0.0, 1.0, st.fpDoorPush);
      const pushFollow = push * (1 - push) * 4.0;
      const hasHeld = !!st.heldItemType && push <= 0.015;
      const isOpenUmb = hasHeld && st.heldItemType === 'umbrella' && st.heldItemActive;
      let palmX, palmY, palmZ;
      if (hasHeld) {
        if (isOpenUmb) {
          palmX = -0.25 + breathX * 0.6;
          palmY = 0.05 + breathY * 0.6 + strideBobY * 0.5;
          palmZ = 0.21;
        } else {
          palmX = -0.235 + breathX * 0.8 - strideSwayX * 0.4;
          palmY = -0.145 + breathY * 0.9 + strideBobY * 0.6;
          palmZ = 0.275 + strideFwdZ * 0.4;
        }
      } else {
        palmX = lerp(-0.26, -0.12, push) - 0.015 * pushFollow;
        palmY = lerp(-0.26, -0.05, push) + 0.022 * pushFollow + breathY * 0.5;
        palmZ = lerp(0.10, Math.min(0.37, 0.38 * st.fpReachScale), push);
      }
      vset(fpTmp0, palmX, palmY, palmZ);
      vset(fpTmp1, -0.36, isOpenUmb ? -0.28 : -0.44, -0.05); // elbow in camera space
      vsubTo(fpTmp1, fpTmp0, fpTmp2);
      vset(fpTmp3, 0.15 + 0.06 * pushFollow, -0.30 + 0.10 * pushFollow, 0.94);
      frameXYTo(fpTmp3, fpTmp2, fpArmLRot);
      m3VTo(fpArmLRot, fpPalmLocal, fpTmp1);
      vsubTo(fpTmp0, fpTmp1, fpTmp2);

      const oL = FPB.armL * 12;
      m3MulTo(fpCamMat, fpArmLRot, mT4);
      for (let i = 0; i < 9; i++) FP_SKW[oL + i] = mT4[i];
      m3VTo(fpCamMat, fpTmp2, fpTmp3);
      FP_SKW[oL + 9] = cx + fpTmp3[0];
      FP_SKW[oL + 10] = cy + fpTmp3[1];
      FP_SKW[oL + 11] = cz + fpTmp3[2];

      // ---- Left-hand heldItem bone (FPB.heldItem) ----
      const oItem = FPB.heldItem * 12;
      if (isOpenUmb) {
        rotXTo(-0.08, mT0);
        rotZTo(0.08, mT1);
        m3MulTo(mT1, mT0, fpItemRot);
        vset(fpTmp4, palmX - 0.01, palmY + 0.02, palmZ);
      } else {
        rotYTo(0.28, mT0);
        rotXTo(0.12 - camPitch * 0.15 + st.fpPitchLag * 0.35, mT1);
        rotZTo(-0.08 - st.fpSwX * 0.12, mT2);
        m3MulTo(mT1, mT2, mT3);
        m3MulTo(mT3, mT0, fpItemRot);
        vset(fpTmp4, palmX + 0.005, palmY + 0.022, palmZ + 0.015);
      }
      m3MulTo(fpCamMat, fpItemRot, mT4);
      for (let i = 0; i < 9; i++) FP_SKW[oItem + i] = mT4[i];
      m3VTo(fpCamMat, fpTmp4, fpTmp3);
      FP_SKW[oItem + 9] = cx + fpTmp3[0];
      FP_SKW[oItem + 10] = cy + fpTmp3[1];
      FP_SKW[oItem + 11] = cz + fpTmp3[2];

      st.fpLanternVisible = true;
      st.fpPoseReady = true;
    }

    // ---------------- main update ----------------
    function update(dt, s) {
      s = s || {};
      dt = Number.isFinite(+dt) ? Math.min(Math.max(+dt, 0), 0.1) : 0;
      const nx = Number.isFinite(s.x) ? s.x : (st.inited ? st.x : 0);
      const ny = Number.isFinite(s.y) ? s.y : (st.inited ? st.y : 0);
      const nz = Number.isFinite(s.z) ? s.z : (st.inited ? st.z : 0);
      const nyaw = wrapA(Number.isFinite(s.yaw) ? s.yaw : (st.inited ? st.yaw : 0));
      if (Number.isFinite(s.camPitch)) st.lastCamPitch = clamp(s.camPitch, -1.45, 1.45);
      const gh = groundFn(s);
      const jdx = nx - st.x, jdz = nz - st.z;
      const jump = (jdx * jdx + jdz * jdz) > 6.25 || Math.abs(ny - st.y) > 2.5;
      const wasFirstPerson = st.firstPerson;
      const wasStealth = st.stealth;
      const wasLanternOn = st.lanternOn;
      st.firstPerson = (s.firstPerson !== undefined) ? !!s.firstPerson : (s.mode === 'firstperson');
      st.lanternOn = s.lanternOn === false ? 0 : 1;
      st.indoor = !!s.indoor;
      st.seated = !!(s && s.seated);
      st.stealth = !!(s && (s.lanternStealth || s.lanternDimmed || s.stealth));
      st.hiding = !!(s && s.hiding);
      if (st.inited && !jump) {
        if ((wasStealth && !st.stealth) || (!wasLanternOn && st.lanternOn && !st.stealth)) {
          st.flareT = 1.0;
          st.emberFade = 0.0;
        } else if (!wasStealth && st.stealth) {
          st.emberFade = 1.0;
          st.flareT = 0.0;
        }
      }
      const stealthTarget = st.stealth ? 1.0 : 0.0;
      if (!st.inited || jump || (dt <= 1e-6 && wasStealth !== st.stealth)) {
        st.stealthT = stealthTarget;
        st.flareT = 0.0;
        st.emberFade = 0.0;
      } else if (dt > 1e-6) {
        const stealthRate = st.stealth ? 11.5 : 14.0;
        st.stealthT += (stealthTarget - st.stealthT) * Math.min(1, dt * stealthRate);
        if (Math.abs(st.stealthT - stealthTarget) < 1e-4) st.stealthT = stealthTarget;
        st.flareT = Math.max(0, st.flareT - dt * 2.35);
        st.emberFade = Math.max(0, st.emberFade - dt * 2.1);
      }
      const heldIn = (s && s.heldItem && s.heldItem.type) ? s.heldItem : null;
      st.heldItemType = heldIn ? String(heldIn.type) : '';
      st.heldItemActive = !!(heldIn && heldIn.active);
      const applyLanternLightProps = () => {
        if (st.hiding) {
          st.light.r = 0; st.light.g = 0; st.light.b = 0; st.light.radius = 0;
        } else {
          const sT = smooth(0, 1, st.stealthT);
          const fxFl = st.fxFlare;
          const fxGut = st.fxGutter;
          const gutDim = lerp(1.0, 0.30, fxGut);
          const flareBoost = (1.0 + 0.55 * st.flareT + 2.4 * fxFl) * gutDim;
          const rOpen = lerp(1.45, 2.20, fxFl) * st.flick * flareBoost * st.lanternOn;
          const gOpen = lerp(1.02, 2.05, fxFl) * st.flick * flareBoost * st.lanternOn;
          const bOpen = lerp(0.48, 1.75, fxFl) * st.flick * flareBoost * st.lanternOn;
          const radOpen = lerp((st.indoor ? 13 : 20) * (1.0 + 0.14 * st.flareT) * lerp(1.0, 0.42, fxGut), 26.0, fxFl) * st.lanternOn;
          const emberPulse = (0.045 + 0.14 * st.emberFade) * (0.90 + 0.10 * Math.sin(st.time * 5.2));
          const rShut = emberPulse * 1.15;
          const gShut = emberPulse * 0.36;
          const bShut = emberPulse * 0.12;
          const radShut = 1.8 + 1.4 * st.emberFade;
          st.light.r = lerp(rOpen, rShut, sT);
          st.light.g = lerp(gOpen, gShut, sT);
          st.light.b = lerp(bOpen, bShut, sT);
          st.light.radius = lerp(radOpen, radShut, sT);
        }
      };
      const rawRain = Number.isFinite(s.rainIntensity) ? s.rainIntensity
        : (Number.isFinite(s.rain) ? s.rain
        : (Number.isFinite(s.weather) ? s.weather : 0.65));
      const targetWet = st.indoor ? 0.0 : clamp(rawRain, 0.0, 1.0);
      st.rainIntensity = (!st.inited || jump) ? targetWet : (st.rainIntensity + (targetWet - st.rainIntensity) * Math.min(1, Math.max(dt, 1 / 60) * 3.5));
      st.hasWhiteRoseKeepsake = !!(s && s.hasWhiteRoseKeepsake);
      let wx = 0, wz = 0;
      if (s.wind) {
        if (s.wind.length >= 2) { wx = s.wind[0]; wz = s.wind[1]; }
        else if (typeof s.wind === 'object') { wx = s.wind.x || 0; wz = s.wind.z || 0; }
      }
      st.wind[0] = Number.isFinite(wx) ? wx : 0;
      st.wind[1] = Number.isFinite(wz) ? wz : 0;
      if (!st.inited || jump) {
        st.x = nx; st.y = ny; st.z = nz; st.yaw = nyaw; cY = Math.cos(nyaw); sY = Math.sin(nyaw);
        reset(s);
        if (st.firstPerson) {
          updateFPViewmodel(0, s, true);
          applyLanternLightProps();
        } else {
          st.fpLanternVisible = false;
          st.fpPoseReady = false;
          st.fpDoorPush = 0;
        }
        return;
      }
      st.time += dt;
      if (dt <= 1e-6) {
        if (st.firstPerson) {
          updateFPViewmodel(0, s, !wasFirstPerson || !st.fpPoseReady);
          applyLanternLightProps();
        } else {
          st.fpLanternVisible = false;
          st.fpPoseReady = false;
          st.fpDoorPush = 0;
        }
        return;
      }
      // velocity (measured: guarantees stride = ground speed)
      const ivx = (nx - st.x) / dt, ivz = (nz - st.z) / dt;
      const ka = 1 - Math.exp(-dt * 14);
      st.vx += (ivx - st.vx) * ka; st.vz += (ivz - st.vz) * ka;
      st.spd = Math.sqrt(st.vx * st.vx + st.vz * st.vz);
      const dyaw = wrapA(nyaw - st.yaw);
      st.yawRate += (dyaw / dt - st.yawRate) * (1 - Math.exp(-dt * 8));
      st.x = nx; st.y = ny; st.z = nz; st.yaw = nyaw; cY = Math.cos(nyaw); sY = Math.sin(nyaw);
      st.bodyY += (ny - st.bodyY) * (1 - Math.exp(-dt * (ny > st.bodyY ? 22 : 12)));
      if (Math.abs(ny - st.bodyY) > 0.25) st.bodyY = ny - Math.sign(ny - st.bodyY) * 0.25;
      // blends
      st.moveW += (smooth(0.12, 0.7, st.spd) - st.moveW) * (1 - Math.exp(-dt * 6));
      st.runW += (smooth(2.4, 3.8, st.spd) - st.runW) * (1 - Math.exp(-dt * 4));
      const vf = st.vx * Math.sin(nyaw) - st.vz * Math.cos(nyaw);
      const acc = (vf - st.prevVF) / dt; st.prevVF = vf;
      st.accLean += (clamp(acc * 0.012, -0.08, 0.10) - st.accLean) * (1 - Math.exp(-dt * 5));

      // Natural 3P protagonist blinking (every 3.2-4.8s, 0.16s smooth close/open)
      if (!st.firstPerson) {
        if (st.blinkAge > 0) {
          st.blinkAge += dt;
          if (st.blinkAge >= st.blinkDur) {
            st.blinkAge = 0;
            st.blinkW = 0;
            st.blinkNext = st.time + 3.1 + 1.7 * (0.5 + 0.5 * Math.sin(st.time * 2.37 + 1.1));
          } else {
            const bt = st.blinkAge / st.blinkDur;
            st.blinkW = bt < 0.42 ? smooth(0.0, 0.42, bt) : (1.0 - smooth(0.42, 1.0, bt));
          }
        } else if (st.time >= st.blinkNext) {
          st.blinkAge = 1e-4;
          st.blinkW = 0;
        }
      } else {
        st.blinkW = 0;
      }

      // Smooth 0.25s lantern flare thrust envelope + guttering (9-14 Hz) & low-oil (<0.15) sputter flicker
      const thrustTarget = st.fxFlare > 0.02 ? 1.0 : 0.0;
      const thrustRate = thrustTarget > st.fxThrust ? 18.0 : 8.5; // crisp ~0.25s thrust pop & recovery
      st.fxThrust += (thrustTarget - st.fxThrust) * (1 - Math.exp(-dt * thrustRate));
      if (st.fxThrust < 1e-4 && thrustTarget === 0) st.fxThrust = 0;

      const baseFlick = 0.94 + 0.045 * Math.sin(st.time * 13.0) * Math.sin(st.time * 7.3 + 1.1) + 0.024 * Math.sin(st.time * 29.3 + 0.4) + 0.014 * Math.cos(st.time * 43.7);
      const gutOsc = 0.5 + 0.5 * (0.58 * Math.sin(st.time * 62.8) + 0.42 * Math.sin(st.time * 84.2 + 1.7)); // 10 Hz + 13.4 Hz (9-14 Hz)
      const gutMod = lerp(1.0, 0.55 + 0.75 * gutOsc, st.fxGutter);
      const oilLow = smooth(0.15, 0.0, st.fxOil);
      const oilPulse = Math.pow(0.5 + 0.5 * Math.sin(st.time * 72.3 + Math.sin(st.time * 19.1) * 1.4), 3.0);
      const oilMod = 1.0 - oilLow * 0.58 * oilPulse;
      st.flick = clamp(baseFlick * gutMod * oilMod, 0.18, 1.35);
      applyLanternLightProps();

      if (st.firstPerson) {
        if (!wasFirstPerson) {
          st.prevVF = vf;
          st.accLean = 0;
          st.yawRate = 0;
        }
        st.moving = st.moving ? st.spd > 0.18 : st.spd > 0.35;
        if (st.moving) st.phase = (st.phase + st.spd * dt / gaitParams().Lc) % 1;
        updateFPViewmodel(dt, s, !wasFirstPerson || !st.fpPoseReady);
        applyLanternLightProps();
        return;
      }

      st.fpLanternVisible = false;
      st.fpPoseReady = false;
      st.fpDoorPush = 0;
      if (wasFirstPerson) {
        reset(s);
        return;
      }

      stepFeet(dt, s, gh);
      capPrev.set(capNow);
      for (let i = 0; i < 12; i++) pelPrev[i] = SKW[i];
      poseSkeleton(dt, s, false);
      const n = clamp(Math.ceil(dt * Math.max(120, st.spd * 24) - 1e-6), 1, 8), h = dt / n;
      buildCapsules(capNow, capLin);
      simulateLantern(dt, n, h);
      buildCapsules(capNow, capLin);
      simulateCloth(dt, n, h, s, gh);
      simulateTails(dt, n, h);
    }

    // ---------------- vertex output ----------------
    const RG_TRIS_OUT = (RCOL - 1) * (RROW - 1) * 2;
    const LINING_TRIS = (RCOL - 1) * (RROW - 1) * 2;
    const HEM_TRIS = (RCOL - 1) * 2, EDGE_TRIS = (RROW - 1) * 2 * 2;
    const TAIL_TRIS = 2 * ((SK_R - 1) * SK_AROUND * 2 + SK_AROUND);
    const tpVerts = nI + (RG_TRIS_OUT + LINING_TRIS + HEM_TRIS + EDGE_TRIS + TAIL_TRIS) * 3 + rmNI;
    const totalVerts = Math.max(tpVerts, fpNI);
    const maxFloats = totalVerts * STRIDE;

    function skinFP(showLeftArm, showRainBeads, activeRange, showShutter, fScaleXZ, fScaleY, shutSlide) {
      const P = FPM.P, N = FPM.N, T = FPM.T, BI = FPM.BI, F = FPM.F, S = FP_SKW;
      const modShut = shutSlide < 0.999;
      const draftAmp = (1.0 + 1.6 * st.fxGutter) * (1.0 - smooth(0.2, 0.9, st.stealthT) * 0.7);
      const flameDanceX = (0.0011 * Math.sin(st.time * 16.7) + 0.0006 * Math.cos(st.time * 27.3 + 0.9) - st.fpSwX * 0.0038) * draftAmp;
      const flameDanceZ = (0.0009 * Math.cos(st.time * 14.3 + 0.5) + 0.0005 * Math.sin(st.time * 23.9) - st.fpSwZ * 0.0034) * draftAmp;
      const invFlameH = 1.0 / (0.022 * FP_LANTERN_SCALE);
      for (let v = 0; v < fpNV; v++) {
        const v3i = v * 3;
        const b0 = BI[v3i] * 12;
        if (b0 === FPB.armL * 12 && !showLeftArm) continue;
        if (b0 === FPB.heldItem * 12 && !activeRange) continue;
        const flg = F[v];
        if (flg === 2 && !showRainBeads) continue;
        if (flg === 4 && !showShutter) continue;
        const m0 = S[b0], m1 = S[b0 + 1], m2 = S[b0 + 2], m3 = S[b0 + 3], m4 = S[b0 + 4], m5 = S[b0 + 5], m6 = S[b0 + 6], m7 = S[b0 + 7], m8 = S[b0 + 8];
        const t0 = S[b0 + 9], t1 = S[b0 + 10], t2 = S[b0 + 11];
        let px = P[v3i], py = P[v3i + 1], pz = P[v3i + 2];
        if (flg === 3) {
          const hRel = clamp((py - FP_WICK_LOCAL_Y) * invFlameH, 0.0, 1.35);
          const tipBend = hRel * hRel;
          px = px * fScaleXZ + flameDanceX * tipBend;
          py = FP_WICK_LOCAL_Y + (py - FP_WICK_LOCAL_Y) * fScaleY;
          pz = pz * fScaleXZ + flameDanceZ * tipBend;
        } else if (flg === 4 && modShut) {
          py = FP_SHUTTER_TOP_Y + (py - FP_SHUTTER_TOP_Y) * shutSlide;
        }
        fpSkP[v3i] = m0 * px + m1 * py + m2 * pz + t0;
        fpSkP[v3i + 1] = m3 * px + m4 * py + m5 * pz + t1;
        fpSkP[v3i + 2] = m6 * px + m7 * py + m8 * pz + t2;
        const nx0 = N[v3i], ny0 = N[v3i + 1], nz0 = N[v3i + 2];
        let nx = m0 * nx0 + m1 * ny0 + m2 * nz0, ny = m3 * nx0 + m4 * ny0 + m5 * nz0, nz = m6 * nx0 + m7 * ny0 + m8 * nz0;
        let il = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        nx *= il; ny *= il; nz *= il;
        const tx0 = T[v3i], ty0 = T[v3i + 1], tz0 = T[v3i + 2];
        let tx = m0 * tx0 + m1 * ty0 + m2 * tz0, ty = m3 * tx0 + m4 * ty0 + m5 * tz0, tz = m6 * tx0 + m7 * ty0 + m8 * tz0;
        const d = tx * nx + ty * ny + tz * nz; tx -= nx * d; ty -= ny * d; tz -= nz * d;
        let tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
        if (tl < 1e-6) { if (Math.abs(ny) < 0.9) { tx = nz; ty = 0; tz = -nx; } else { tx = 0; ty = -nz; tz = ny; } tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1; }
        il = 1 / tl;
        fpSkN[v3i] = nx; fpSkN[v3i + 1] = ny; fpSkN[v3i + 2] = nz;
        fpSkT[v3i] = tx * il; fpSkT[v3i + 1] = ty * il; fpSkT[v3i + 2] = tz * il;
      }
    }

    const TP_LAN_X = BIND.pos[B.lantern][0], TP_LAN_Y = BIND.pos[B.lantern][1], TP_LAN_Z = BIND.pos[B.lantern][2];
    const TP_WICK_Y = TP_LAN_Y - 0.207;
    const TP_SHUTTER_TOP_Y = TP_LAN_Y - 0.129;

    const heroMorphP = M.hasHumanHead ? new Float32Array(M.P) : null;
    function skinAll(showShutter, fScaleXZ, fScaleY, shutSlide) {
      let P = M.P;
      if (heroMorphP && M.heroBlinkIdx.length > 0 && st.blinkW > 0.002) {
        const bIdx = M.heroBlinkIdx, bD = M.heroBlinkDPos, bw = st.blinkW, nB = bIdx.length;
        // Patch only blink-affected vertices in O(k) without touching full array!
        P = heroMorphP;
        for (let i = 0; i < nB; i++) {
          const v3 = bIdx[i] * 3, i3 = i * 3;
          P[v3] = M.P[v3] + bD[i3] * bw;
          P[v3 + 1] = M.P[v3 + 1] + bD[i3 + 1] * bw;
          P[v3 + 2] = M.P[v3 + 2] + bD[i3 + 2] * bw;
        }
      }
      const N = M.N, T = M.T, BI = M.BI, BW = M.BW, F = M.F, S = SKW;
      const modFlame = Math.abs(fScaleXZ - 1.0) > 1e-4 || Math.abs(fScaleY - 1.0) > 1e-4;
      const modShut = shutSlide < 0.999;
      for (let v = 0; v < nV; v++) {
        const flg = F[v];
        if (flg === 4 && !showShutter) continue;
        const v3i = v * 3;
        const b0 = BI[v3i] * 12, w0 = BW[v3i], w1 = BW[v3i + 1], w2 = BW[v3i + 2];
        let m0, m1, m2, m3, m4, m5, m6, m7, m8, t0, t1, t2;
        if (w1 === 0) {
          m0 = S[b0]; m1 = S[b0 + 1]; m2 = S[b0 + 2]; m3 = S[b0 + 3]; m4 = S[b0 + 4]; m5 = S[b0 + 5]; m6 = S[b0 + 6]; m7 = S[b0 + 7]; m8 = S[b0 + 8];
          t0 = S[b0 + 9]; t1 = S[b0 + 10]; t2 = S[b0 + 11];
        } else {
          const b1 = BI[v3i + 1] * 12, b2 = BI[v3i + 2] * 12;
          m0 = S[b0] * w0 + S[b1] * w1 + S[b2] * w2; m1 = S[b0 + 1] * w0 + S[b1 + 1] * w1 + S[b2 + 1] * w2; m2 = S[b0 + 2] * w0 + S[b1 + 2] * w1 + S[b2 + 2] * w2;
          m3 = S[b0 + 3] * w0 + S[b1 + 3] * w1 + S[b2 + 3] * w2; m4 = S[b0 + 4] * w0 + S[b1 + 4] * w1 + S[b2 + 4] * w2; m5 = S[b0 + 5] * w0 + S[b1 + 5] * w1 + S[b2 + 5] * w2;
          m6 = S[b0 + 6] * w0 + S[b1 + 6] * w1 + S[b2 + 6] * w2; m7 = S[b0 + 7] * w0 + S[b1 + 7] * w1 + S[b2 + 7] * w2; m8 = S[b0 + 8] * w0 + S[b1 + 8] * w1 + S[b2 + 8] * w2;
          t0 = S[b0 + 9] * w0 + S[b1 + 9] * w1 + S[b2 + 9] * w2; t1 = S[b0 + 10] * w0 + S[b1 + 10] * w1 + S[b2 + 10] * w2; t2 = S[b0 + 11] * w0 + S[b1 + 11] * w1 + S[b2 + 11] * w2;
        }
        let px = P[v3i], py = P[v3i + 1], pz = P[v3i + 2];
        if (flg === 3 && modFlame) {
          px = TP_LAN_X + (px - TP_LAN_X) * fScaleXZ;
          py = TP_WICK_Y + (py - TP_WICK_Y) * fScaleY;
          pz = TP_LAN_Z + (pz - TP_LAN_Z) * fScaleXZ;
        } else if (flg === 4 && modShut) {
          py = TP_SHUTTER_TOP_Y + (py - TP_SHUTTER_TOP_Y) * shutSlide;
        }
        skP[v3i] = m0 * px + m1 * py + m2 * pz + t0;
        skP[v3i + 1] = m3 * px + m4 * py + m5 * pz + t1;
        skP[v3i + 2] = m6 * px + m7 * py + m8 * pz + t2;
        const nx0 = N[v3i], ny0 = N[v3i + 1], nz0 = N[v3i + 2];
        let nx = m0 * nx0 + m1 * ny0 + m2 * nz0, ny = m3 * nx0 + m4 * ny0 + m5 * nz0, nz = m6 * nx0 + m7 * ny0 + m8 * nz0;
        let il = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        nx *= il; ny *= il; nz *= il;
        const tx0 = T[v3i], ty0 = T[v3i + 1], tz0 = T[v3i + 2];
        let tx = m0 * tx0 + m1 * ty0 + m2 * tz0, ty = m3 * tx0 + m4 * ty0 + m5 * tz0, tz = m6 * tx0 + m7 * ty0 + m8 * tz0;
        const d = tx * nx + ty * ny + tz * nz; tx -= nx * d; ty -= ny * d; tz -= nz * d;
        let tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
        if (tl < 1e-6) { if (Math.abs(ny) < 0.9) { tx = nz; ty = 0; tz = -nx; } else { tx = 0; ty = -nz; tz = ny; } tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1; }
        il = 1 / tl;
        skN[v3i] = nx; skN[v3i + 1] = ny; skN[v3i + 2] = nz;
        skT[v3i] = tx * il; skT[v3i + 1] = ty * il; skT[v3i + 2] = tz * il;
      }
    }

    function skinRose() {
      const P = RM.P, N = RM.N, T = RM.T, BI = RM.BI, BW = RM.BW, S = SKW;
      for (let v = 0; v < rmNV; v++) {
        const v3i = v * 3;
        const b0 = BI[v3i] * 12, w0 = BW[v3i], w1 = BW[v3i + 1], w2 = BW[v3i + 2];
        let m0, m1, m2, m3, m4, m5, m6, m7, m8, t0, t1, t2;
        if (w1 === 0) {
          m0 = S[b0]; m1 = S[b0 + 1]; m2 = S[b0 + 2]; m3 = S[b0 + 3]; m4 = S[b0 + 4]; m5 = S[b0 + 5]; m6 = S[b0 + 6]; m7 = S[b0 + 7]; m8 = S[b0 + 8];
          t0 = S[b0 + 9]; t1 = S[b0 + 10]; t2 = S[b0 + 11];
        } else {
          const b1 = BI[v3i + 1] * 12, b2 = BI[v3i + 2] * 12;
          m0 = S[b0] * w0 + S[b1] * w1 + S[b2] * w2; m1 = S[b0 + 1] * w0 + S[b1 + 1] * w1 + S[b2 + 1] * w2; m2 = S[b0 + 2] * w0 + S[b1 + 2] * w1 + S[b2 + 2] * w2;
          m3 = S[b0 + 3] * w0 + S[b1 + 3] * w1 + S[b2 + 3] * w2; m4 = S[b0 + 4] * w0 + S[b1 + 4] * w1 + S[b2 + 4] * w2; m5 = S[b0 + 5] * w0 + S[b1 + 5] * w1 + S[b2 + 5] * w2;
          m6 = S[b0 + 6] * w0 + S[b1 + 6] * w1 + S[b2 + 6] * w2; m7 = S[b0 + 7] * w0 + S[b1 + 7] * w1 + S[b2 + 7] * w2; m8 = S[b0 + 8] * w0 + S[b1 + 8] * w1 + S[b2 + 8] * w2;
          t0 = S[b0 + 9] * w0 + S[b1 + 9] * w1 + S[b2 + 9] * w2; t1 = S[b0 + 10] * w0 + S[b1 + 10] * w1 + S[b2 + 10] * w2; t2 = S[b0 + 11] * w0 + S[b1 + 11] * w1 + S[b2 + 11] * w2;
        }
        const px = P[v3i], py = P[v3i + 1], pz = P[v3i + 2];
        rmSkP[v3i] = m0 * px + m1 * py + m2 * pz + t0;
        rmSkP[v3i + 1] = m3 * px + m4 * py + m5 * pz + t1;
        rmSkP[v3i + 2] = m6 * px + m7 * py + m8 * pz + t2;
        const nx0 = N[v3i], ny0 = N[v3i + 1], nz0 = N[v3i + 2];
        let nx = m0 * nx0 + m1 * ny0 + m2 * nz0, ny = m3 * nx0 + m4 * ny0 + m5 * nz0, nz = m6 * nx0 + m7 * ny0 + m8 * nz0;
        let il = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        nx *= il; ny *= il; nz *= il;
        const tx0 = T[v3i], ty0 = T[v3i + 1], tz0 = T[v3i + 2];
        let tx = m0 * tx0 + m1 * ty0 + m2 * tz0, ty = m3 * tx0 + m4 * ty0 + m5 * tz0, tz = m6 * tx0 + m7 * ty0 + m8 * tz0;
        const d = tx * nx + ty * ny + tz * nz; tx -= nx * d; ty -= ny * d; tz -= nz * d;
        let tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
        if (tl < 1e-6) { if (Math.abs(ny) < 0.9) { tx = nz; ty = 0; tz = -nx; } else { tx = 0; ty = -nz; tz = ny; } tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1; }
        il = 1 / tl;
        rmSkN[v3i] = nx; rmSkN[v3i + 1] = ny; rmSkN[v3i + 2] = nz;
        rmSkT[v3i] = tx * il; rmSkT[v3i + 1] = ty * il; rmSkT[v3i + 2] = tz * il;
      }
    }

    // emit a single vertex with explicit data via zero-float-arg scratch buffer
    const emitF = new Float64Array(13); // [px,py,pz, nx,ny,nz, tx,ty,tz, u,v, ao,em]
    function emitBuf(o, i, mat) {
      const px = emitF[0], py = emitF[1], pz = emitF[2];
      const nx = emitF[3], ny = emitF[4], nz = emitF[5];
      let tx = emitF[6], ty = emitF[7], tz = emitF[8];
      const d = tx * nx + ty * ny + tz * nz; tx -= nx * d; ty -= ny * d; tz -= nz * d;
      let tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
      if (tl < 1e-6) { if (Math.abs(ny) < 0.9) { tx = nz; ty = 0; tz = -nx; } else { tx = 0; ty = -nz; tz = ny; } tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1; }
      tl = 1 / tl;
      o[i] = px; o[i + 1] = py; o[i + 2] = pz;
      o[i + 3] = nx; o[i + 4] = ny; o[i + 5] = nz;
      o[i + 6] = tx * tl; o[i + 7] = ty * tl; o[i + 8] = tz * tl; o[i + 9] = 1;
      o[i + 10] = emitF[9]; o[i + 11] = emitF[10]; o[i + 12] = mat[0] + (st.indoor ? getInteriorFlag() : 0); o[i + 13] = emitF[11];
      o[i + 14] = mat[1]; o[i + 15] = mat[2]; o[i + 16] = mat[3]; o[i + 17] = emitF[12];
      return i + STRIDE;
    }

    // Catmull-Rom midpoint of 4 points (open sequence handled by caller)
    function crMid(a0, a1, a2, a3) { return (-a0 + 9 * a1 + 9 * a2 - a3) / 16; }

    const rgNsmooth = new Float32Array(RROW * RCOL * 3);
    function computeClothNormals(cx, cz) {
      for (let r = 0; r < RROW; r++) {
        for (let c = 0; c < RCOL; c++) {
          const cA = Math.max(0, c - 1), cB = Math.min(RCOL - 1, c + 1), rA = Math.max(0, r - 1), rB = Math.min(RROW - 1, r + 1);
          const ia = (r * RCOL + cA) * 3, ib = (r * RCOL + cB) * 3, ja = (rA * RCOL + c) * 3, jb = (rB * RCOL + c) * 3;
          const ux = rgP[ib] - rgP[ia], uy = rgP[ib + 1] - rgP[ia + 1], uz = rgP[ib + 2] - rgP[ia + 2];
          const vx = rgP[jb] - rgP[ja], vy = rgP[jb + 1] - rgP[ja + 1], vz = rgP[jb + 2] - rgP[ja + 2];
          let nx = -(uy * vz - uz * vy), ny = -(uz * vx - ux * vz), nz = -(ux * vy - uy * vx);
          let l = Math.sqrt(nx * nx + ny * ny + nz * nz);
          const i3 = (r * RCOL + c) * 3;
          if (l < 1e-10) {
            nx = rgP[i3] - cx; ny = 0; nz = rgP[i3 + 2] - cz; l = Math.sqrt(nx * nx + nz * nz) || 1;
          }
          rgNsmooth[i3] = nx / l; rgNsmooth[i3 + 1] = ny / l; rgNsmooth[i3 + 2] = nz / l;
          const tl = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
          rgT[i3] = ux / tl; rgT[i3 + 1] = uy / tl; rgT[i3 + 2] = uz / tl;
        }
      }
      // Area-balanced 3x3 normal smoothing pass so wet wool folds catch seamless rim highlights
      for (let r = 0; r < RROW; r++) {
        const rA = Math.max(0, r - 1), rB = Math.min(RROW - 1, r + 1);
        for (let c = 0; c < RCOL; c++) {
          const cA = Math.max(0, c - 1), cB = Math.min(RCOL - 1, c + 1);
          const i3 = (r * RCOL + c) * 3;
          const ia = (r * RCOL + cA) * 3, ib = (r * RCOL + cB) * 3, ja = (rA * RCOL + c) * 3, jb = (rB * RCOL + c) * 3;
          let nx = rgNsmooth[i3] * 0.52 + (rgNsmooth[ia] + rgNsmooth[ib] + rgNsmooth[ja] + rgNsmooth[jb]) * 0.12;
          let ny = rgNsmooth[i3 + 1] * 0.52 + (rgNsmooth[ia + 1] + rgNsmooth[ib + 1] + rgNsmooth[ja + 1] + rgNsmooth[jb + 1]) * 0.12;
          let nz = rgNsmooth[i3 + 2] * 0.52 + (rgNsmooth[ia + 2] + rgNsmooth[ib + 2] + rgNsmooth[ja + 2] + rgNsmooth[jb + 2]) * 0.12;
          const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
          rgN[i3] = nx / nl; rgN[i3 + 1] = ny / nl; rgN[i3 + 2] = nz / nl;
        }
      }
    }

    function buildClothRender() {
      // 1) subdivide rows vertically via Catmull-Rom (24 radial × 12 vertical smooth quads)
      for (let c = 0; c < RCOL; c++) {
        for (let r = 0; r < NROW; r++) {
          const src = (r * NCOL + c) * 3, dst = ((r * 2) * RCOL + c) * 3;
          rgP[dst] = cp[src]; rgP[dst + 1] = cp[src + 1]; rgP[dst + 2] = cp[src + 2];
          if (r < CRW) {
            const r0 = Math.max(0, r - 1), r3 = Math.min(CRW, r + 2);
            const i0 = (r0 * NCOL + c) * 3, i2 = ((r + 1) * NCOL + c) * 3, i3 = (r3 * NCOL + c) * 3;
            const dm = ((r * 2 + 1) * RCOL + c) * 3;
            for (let k = 0; k < 3; k++) rgP[dm + k] = crMid(cp[i0 + k], cp[src + k], cp[i2 + k], cp[i3 + k]);
          }
        }
      }
      // 2) keep outer render points out of limbs/boots/lantern and above the ground
      const R = SKW, b = B.pelvis * 12;
      const cx = R[b + 9] + R[b + 1] * 0.98, cz = R[b + 11] + R[b + 7] * 0.98;
      o3Tmp[3] = cx; o3Tmp[4] = cz;
      for (let r = 1; r < RROW; r++) {
        const pr = Math.min(CRW, Math.round(r / 2));
        for (let c = 0; c < RCOL; c++) {
          const i3 = (r * RCOL + c) * 3;
          o3Tmp[0] = rgP[i3]; o3Tmp[1] = rgP[i3 + 1]; o3Tmp[2] = rgP[i3 + 2];
          const g = cG[pr * NCOL + c];
          const minY = g > -1e8 ? g + 0.018 : undefined;
          if (minY !== undefined && o3Tmp[1] < minY) o3Tmp[1] = minY;
          collideParticle(capNow, o3Tmp, minY);
          rgP[i3] = o3Tmp[0]; rgP[i3 + 1] = o3Tmp[1]; rgP[i3 + 2] = o3Tmp[2];
        }
      }
      // 3) initial normals
      computeClothNormals(cx, cz);
      // 4) lining vertices (offset inward, collided against capLin + ground; push outer coat if needed)
      let outerPushed = false;
      for (let r = 0; r < RROW; r++) {
        const pr = Math.min(CRW, Math.round(r / 2));
        const lo = r === 0 ? 0.003 : LINING_OFF;
        for (let c = 0; c < RCOL; c++) {
          const i3 = (r * RCOL + c) * 3;
          const nx = rgN[i3], ny = rgN[i3 + 1], nz = rgN[i3 + 2];
          let lx = rgP[i3] - nx * lo, ly = rgP[i3 + 1] - ny * lo, lz = rgP[i3 + 2] - nz * lo;
          if (r >= 1) {
            o3Tmp[0] = lx; o3Tmp[1] = ly; o3Tmp[2] = lz;
            collideParticle(capLin, o3Tmp);
            lx = o3Tmp[0]; ly = o3Tmp[1]; lz = o3Tmp[2];
            const g = cG[pr * NCOL + c];
            if (g > -1e8 && ly < g + 0.012) ly = g + 0.012;
            const sep = (rgP[i3] - lx) * nx + (rgP[i3 + 1] - ly) * ny + (rgP[i3 + 2] - lz) * nz;
            if (sep < lo * 0.75) {
              const push = lo - sep;
              rgP[i3] += nx * push; rgP[i3 + 1] += ny * push; rgP[i3 + 2] += nz * push;
              outerPushed = true;
            }
          }
          rgL[i3] = lx; rgL[i3 + 1] = ly; rgL[i3 + 2] = lz;
        }
      }
      // 5) re-project rgP against body capsules after lining offset so knees/legs/boots never clip
      if (outerPushed) {
        for (let r = 1; r < RROW; r++) {
          const pr = Math.min(CRW, Math.round(r / 2));
          for (let c = 0; c < RCOL; c++) {
            const i3 = (r * RCOL + c) * 3;
            o3Tmp[0] = rgP[i3]; o3Tmp[1] = rgP[i3 + 1]; o3Tmp[2] = rgP[i3 + 2];
            const g = cG[pr * NCOL + c];
            const minY = g > -1e8 ? g + 0.018 : undefined;
            if (minY !== undefined && o3Tmp[1] < minY) o3Tmp[1] = minY;
            collideParticle(capNow, o3Tmp, minY);
            rgP[i3] = o3Tmp[0]; rgP[i3 + 1] = o3Tmp[1]; rgP[i3 + 2] = o3Tmp[2];
          }
        }
        computeClothNormals(cx, cz);
      }
    }

    function writeVerts(out, offsetFloats, forceFirstPerson) {
      const off = offsetFloats | 0;
      if (forceFirstPerson === true) {
        st.firstPerson = true;
        if (!st.fpPoseReady && st.inited) updateFPViewmodel(0, null, true);
      } else if (forceFirstPerson === false) {
        if (st.firstPerson) {
          st.firstPerson = false;
          st.fpLanternVisible = false;
          st.fpPoseReady = false;
          if (st.inited) reset({ x: st.x, y: st.y, z: st.z, yaw: st.yaw, indoor: st.indoor, lanternOn: !!st.lanternOn });
        }
      }
      const useFP = (forceFirstPerson === true) || (st.firstPerson === true);
      if (useFP && st.hiding) return 0;
      const needFloats = useFP ? (fpNI * STRIDE) : maxFloats;
      if (!st.inited || !out || out.length < off + needFloats) {
        if (out && out.length < off + needFloats && !writeVerts._warned) {
          writeVerts._warned = true;
          if (typeof console !== 'undefined') console.warn('[character] output buffer too small: need ' + (off + needFloats) + ' floats');
        }
        return 0;
      }
      const sT = smooth(0, 1, st.stealthT);
      const extT = st.lanternOn < 0.5 ? 1.0 : sT;
      const showShutter = st.stealthT > 0.04;
      const shutSlide = Math.max(0.08, smooth(0.04, 0.92, st.stealthT));
      const fxFl = st.fxFlare;
      const fxGut = st.fxGutter;
      const oilLow = smooth(0.15, 0.0, st.fxOil);
      const gutFlameMul = lerp(1.0, 0.30, fxGut) * lerp(1.0, 0.72, oilLow);
      const gutScale = lerp(1.0, 0.56, fxGut) * lerp(1.0, 0.80, oilLow);
      const fScaleXZ = lerp((1.0 + 0.22 * st.flareT + 0.35 * fxFl) * gutScale, 0.55, extT);
      const fScaleY = lerp((1.0 + 0.38 * st.flareT + 0.52 * fxFl) * gutScale, 0.34, extT);
      const glassEmScale = lerp(st.flick * (1.0 + 0.45 * st.flareT + 2.8 * fxFl) * gutFlameMul, 0.0, extT);
      const glassTintDim = lerp(1.0, 0.34, extT);
      const flameOpenScale = st.flick * (1.0 + 0.55 * st.flareT + 3.0 * fxFl) * gutFlameMul; // emissive x4 at fxFlare=1, ~30% at fxGutter=1!
      const whiteHotGlassEm = fxFl > 0.005 ? (5.5 * fxFl * (1.0 - extT)) : 0.0;
      const emberEm = 0.05 + 0.30 * st.emberFade;
      const intOff = st.indoor ? getInteriorFlag() : 0;
      let o = off;
      if (useFP) {
        if (!st.fpPoseReady) updateFPViewmodel(0, null, true);
        const showDoorArm = st.fpDoorPush > 0.015;
        let heldKey = '';
        if (!showDoorArm && st.heldItemType) {
          heldKey = st.heldItemType === 'umbrella' ? (st.heldItemActive ? 'umbrella_open' : 'umbrella_closed') : st.heldItemType;
        }
        const heldRange = (heldKey && FPM.heldItemRanges && FPM.heldItemRanges[heldKey]) ? FPM.heldItemRanges[heldKey] : null;
        const showLeftArm = showDoorArm || !!heldRange;
        const showRainBeads = !st.indoor && st.rainIntensity > 0.12;
        const beadEmScale = showRainBeads ? clamp(st.rainIntensity, 0.25, 1.0) * (0.85 + 0.15 * Math.sin(st.time * 4.2)) : 0;
        skinFP(showLeftArm, showRainBeads, heldRange, showShutter, fScaleXZ, fScaleY, shutSlide);
        const A = FPM.A, I = FPM.I, F = FPM.F;
        const emitFPRange = (startIdx, endIdx, isHeldItem) => {
          for (let k = startIdx; k < endIdx; k++) {
            const v = I[k], v3i = v * 3, a8 = v * 8, flg = F[v];
            out[o] = fpSkP[v3i]; out[o + 1] = fpSkP[v3i + 1]; out[o + 2] = fpSkP[v3i + 2];
            out[o + 3] = fpSkN[v3i]; out[o + 4] = fpSkN[v3i + 1]; out[o + 5] = fpSkN[v3i + 2];
            out[o + 6] = fpSkT[v3i]; out[o + 7] = fpSkT[v3i + 1]; out[o + 8] = fpSkT[v3i + 2]; out[o + 9] = 1;
            out[o + 10] = A[a8]; out[o + 11] = A[a8 + 1]; out[o + 12] = A[a8 + 2] + intOff; out[o + 13] = A[a8 + 3];
            let tr = A[a8 + 4], tg = A[a8 + 5], tb = A[a8 + 6], em = A[a8 + 7];
            if (flg === 3) {
              // Flame tear: bright flickering gold (with relight / R-key white-hot flare x4 or 30% guttering) -> 0.05 red ember
              if ((st.flareT > 0.01 || fxFl > 0.01) && extT < 0.5) {
                const fl = clamp(st.flareT * 0.45 + fxFl * 0.92, 0, 1) * (1.0 - extT * 2.0);
                tr = lerp(tr, 1.0, fl); tg = lerp(tg, 0.97, fl); tb = lerp(tb, 0.88, fl);
              }
              tr = lerp(tr, 0.95, extT); tg = lerp(tg, 0.16, extT); tb = lerp(tb, 0.04, extT);
              em = lerp(em * flameOpenScale, emberEm, extT);
            } else if (flg === 5) {
              // Glazing bevels: em=0 normally (photoreal clear), white-hot blazing glass during R-key flare!
              if (whiteHotGlassEm > 0.005) {
                tr = lerp(tr, 1.0, fxFl); tg = lerp(tg, 0.96, fxFl); tb = lerp(tb, 0.86, fxFl);
                em = whiteHotGlassEm;
              }
            } else if (flg === 1) {
              if (isHeldItem) {
                em *= st.flick;
              } else {
                tr *= glassTintDim; tg *= glassTintDim; tb *= glassTintDim;
                em *= glassEmScale;
              }
            } else if (flg === 2) {
              em *= beadEmScale;
            }
            out[o + 14] = tr; out[o + 15] = tg; out[o + 16] = tb; out[o + 17] = em;
            o += STRIDE;
          }
        };
        // Dedicated camera-space FP viewmodel ONLY (0 TP head/eyes/coat/legs vertices ever emitted!)
        emitFPRange(0, FPM.armLIdxStart, false);
        if (showLeftArm) emitFPRange(FPM.armLIdxStart, FPM.rainBeadsIdxStart, false);
        if (showRainBeads) emitFPRange(FPM.rainBeadsIdxStart, FPM.heldItemsIdxStart, false);
        if (heldRange) emitFPRange(heldRange.start, heldRange.end, true);
        if (showShutter) emitFPRange(FPM.shutterIdxStart, fpNI, false);
      } else {
        skinAll(showShutter, fScaleXZ, fScaleY, shutSlide);
        const A = M.A, I = M.I, F = M.F, TW = M.TW;
        const bodyEndIdx = M.shutterIdxStart;
        // ---- skinned body ----
        for (let k = 0; k < bodyEndIdx; k++) {
          const v = I[k], v3i = v * 3, a8 = v * 8, flg = F[v];
          out[o] = skP[v3i]; out[o + 1] = skP[v3i + 1]; out[o + 2] = skP[v3i + 2];
          out[o + 3] = skN[v3i]; out[o + 4] = skN[v3i + 1]; out[o + 5] = skN[v3i + 2];
          out[o + 6] = skT[v3i]; out[o + 7] = skT[v3i + 1]; out[o + 8] = skT[v3i + 2]; out[o + 9] = TW ? TW[v] : 1;
          out[o + 10] = A[a8]; out[o + 11] = A[a8 + 1]; out[o + 12] = A[a8 + 2] + intOff; out[o + 13] = A[a8 + 3];
          let tr = A[a8 + 4], tg = A[a8 + 5], tb = A[a8 + 6], em = A[a8 + 7];
          if (flg === 3) {
            if ((st.flareT > 0.01 || fxFl > 0.01) && extT < 0.5) {
              const fl = clamp(st.flareT * 0.45 + fxFl * 0.92, 0, 1) * (1.0 - extT * 2.0);
              tr = lerp(tr, 1.0, fl); tg = lerp(tg, 0.97, fl); tb = lerp(tb, 0.88, fl);
            }
            tr = lerp(tr, 0.95, extT); tg = lerp(tg, 0.16, extT); tb = lerp(tb, 0.04, extT);
            em = lerp(em * flameOpenScale, emberEm, extT);
          } else if (flg === 5) {
            if (whiteHotGlassEm > 0.005) {
              tr = lerp(tr, 1.0, fxFl); tg = lerp(tg, 0.96, fxFl); tb = lerp(tb, 0.86, fxFl);
              em = whiteHotGlassEm;
            }
          } else if (flg === 1) {
            tr *= glassTintDim; tg *= glassTintDim; tb *= glassTintDim;
            em *= glassEmScale;
          }
          out[o + 14] = tr; out[o + 15] = tg; out[o + 16] = tb; out[o + 17] = em;
          o += STRIDE;
        }
      // ---- overcoat skirt (3.5x finer broadcloth wool UV scale matching torso) ----
      buildClothRender();
      const coat = MAT.coat, lin = MAT.lining;
      const uS = (2.2 * 3.5) / (RCOL - 1), vS = (0.65 * 1.6 * 3.5) / (RROW - 1);
      for (let r = 0; r < RROW - 1; r++) {
        const rf0 = r / (RROW - 1), rf1 = (r + 1) / (RROW - 1);
        const ao0Base = 0.80 + 0.2 * rf0;
        const ao1Base = 0.80 + 0.2 * rf1;
        const v0 = r * vS, v1 = (r + 1) * vS;
        for (let c = 0; c < RCOL - 1; c++) {
          const i00 = (r * RCOL + c) * 3, i10 = ((r + 1) * RCOL + c) * 3;
          const i01 = i00 + 3, i11 = i10 + 3;
          const u0 = c * uS, u1 = (c + 1) * uS;
          const ao00 = ao0Base - PLEAT_AO[c] * rf0, ao01 = ao0Base - PLEAT_AO[c + 1] * rf0;
          const ao10 = ao1Base - PLEAT_AO[c] * rf1, ao11 = ao1Base - PLEAT_AO[c + 1] * rf1;
          // Outer cloth (inline write to out + ortho-tangent via emitBuf + vertical pleat fold AO)
          emitF[9] = u0; emitF[10] = v0; emitF[11] = ao00; emitF[12] = 0;
          emitF[0] = rgP[i00]; emitF[1] = rgP[i00 + 1]; emitF[2] = rgP[i00 + 2]; emitF[3] = rgN[i00]; emitF[4] = rgN[i00 + 1]; emitF[5] = rgN[i00 + 2]; emitF[6] = rgT[i00]; emitF[7] = rgT[i00 + 1]; emitF[8] = rgT[i00 + 2];
          o = emitBuf(out, o, coat);
          emitF[9] = u1; emitF[10] = v1; emitF[11] = ao11;
          emitF[0] = rgP[i11]; emitF[1] = rgP[i11 + 1]; emitF[2] = rgP[i11 + 2]; emitF[3] = rgN[i11]; emitF[4] = rgN[i11 + 1]; emitF[5] = rgN[i11 + 2]; emitF[6] = rgT[i11]; emitF[7] = rgT[i11 + 1]; emitF[8] = rgT[i11 + 2];
          o = emitBuf(out, o, coat);
          emitF[9] = u1; emitF[10] = v0; emitF[11] = ao01;
          emitF[0] = rgP[i01]; emitF[1] = rgP[i01 + 1]; emitF[2] = rgP[i01 + 2]; emitF[3] = rgN[i01]; emitF[4] = rgN[i01 + 1]; emitF[5] = rgN[i01 + 2]; emitF[6] = rgT[i01]; emitF[7] = rgT[i01 + 1]; emitF[8] = rgT[i01 + 2];
          o = emitBuf(out, o, coat);
          emitF[9] = u0; emitF[10] = v0; emitF[11] = ao00;
          emitF[0] = rgP[i00]; emitF[1] = rgP[i00 + 1]; emitF[2] = rgP[i00 + 2]; emitF[3] = rgN[i00]; emitF[4] = rgN[i00 + 1]; emitF[5] = rgN[i00 + 2]; emitF[6] = rgT[i00]; emitF[7] = rgT[i00 + 1]; emitF[8] = rgT[i00 + 2];
          o = emitBuf(out, o, coat);
          emitF[9] = u0; emitF[10] = v1; emitF[11] = ao10;
          emitF[0] = rgP[i10]; emitF[1] = rgP[i10 + 1]; emitF[2] = rgP[i10 + 2]; emitF[3] = rgN[i10]; emitF[4] = rgN[i10 + 1]; emitF[5] = rgN[i10 + 2]; emitF[6] = rgT[i10]; emitF[7] = rgT[i10 + 1]; emitF[8] = rgT[i10 + 2];
          o = emitBuf(out, o, coat);
          emitF[9] = u1; emitF[10] = v1; emitF[11] = ao11;
          emitF[0] = rgP[i11]; emitF[1] = rgP[i11 + 1]; emitF[2] = rgP[i11 + 2]; emitF[3] = rgN[i11]; emitF[4] = rgN[i11 + 1]; emitF[5] = rgN[i11 + 2]; emitF[6] = rgT[i11]; emitF[7] = rgT[i11 + 1]; emitF[8] = rgT[i11 + 2];
          o = emitBuf(out, o, coat);
        }
      }
      // lining (full RCOL × RROW grid, explicitly collided rgL, reversed normals)
      for (let r = 0; r < RROW - 1; r++) {
        const v0 = r * vS, v1 = (r + 1) * vS;
        for (let c = 0; c < RCOL - 1; c++) {
          const i00 = (r * RCOL + c) * 3, i10 = ((r + 1) * RCOL + c) * 3;
          const i01 = i00 + 3, i11 = i10 + 3;
          const u0 = c * uS, u1 = (c + 1) * uS;
          emitF[11] = 0.45; emitF[12] = 0;
          emitF[9] = u0; emitF[10] = v0; emitF[0] = rgL[i00]; emitF[1] = rgL[i00 + 1]; emitF[2] = rgL[i00 + 2]; emitF[3] = -rgN[i00]; emitF[4] = -rgN[i00 + 1]; emitF[5] = -rgN[i00 + 2]; emitF[6] = rgT[i00]; emitF[7] = rgT[i00 + 1]; emitF[8] = rgT[i00 + 2];
          o = emitBuf(out, o, lin);
          emitF[9] = u1; emitF[10] = v0; emitF[0] = rgL[i01]; emitF[1] = rgL[i01 + 1]; emitF[2] = rgL[i01 + 2]; emitF[3] = -rgN[i01]; emitF[4] = -rgN[i01 + 1]; emitF[5] = -rgN[i01 + 2]; emitF[6] = rgT[i01]; emitF[7] = rgT[i01 + 1]; emitF[8] = rgT[i01 + 2];
          o = emitBuf(out, o, lin);
          emitF[9] = u1; emitF[10] = v1; emitF[0] = rgL[i11]; emitF[1] = rgL[i11 + 1]; emitF[2] = rgL[i11 + 2]; emitF[3] = -rgN[i11]; emitF[4] = -rgN[i11 + 1]; emitF[5] = -rgN[i11 + 2]; emitF[6] = rgT[i11]; emitF[7] = rgT[i11 + 1]; emitF[8] = rgT[i11 + 2];
          o = emitBuf(out, o, lin);
          emitF[9] = u0; emitF[10] = v0; emitF[0] = rgL[i00]; emitF[1] = rgL[i00 + 1]; emitF[2] = rgL[i00 + 2]; emitF[3] = -rgN[i00]; emitF[4] = -rgN[i00 + 1]; emitF[5] = -rgN[i00 + 2]; emitF[6] = rgT[i00]; emitF[7] = rgT[i00 + 1]; emitF[8] = rgT[i00 + 2];
          o = emitBuf(out, o, lin);
          emitF[9] = u1; emitF[10] = v1; emitF[0] = rgL[i11]; emitF[1] = rgL[i11 + 1]; emitF[2] = rgL[i11 + 2]; emitF[3] = -rgN[i11]; emitF[4] = -rgN[i11 + 1]; emitF[5] = -rgN[i11 + 2]; emitF[6] = rgT[i11]; emitF[7] = rgT[i11 + 1]; emitF[8] = rgT[i11 + 2];
          o = emitBuf(out, o, lin);
          emitF[9] = u0; emitF[10] = v1; emitF[0] = rgL[i10]; emitF[1] = rgL[i10 + 1]; emitF[2] = rgL[i10 + 2]; emitF[3] = -rgN[i10]; emitF[4] = -rgN[i10 + 1]; emitF[5] = -rgN[i10 + 2]; emitF[6] = rgT[i10]; emitF[7] = rgT[i10 + 1]; emitF[8] = rgT[i10 + 2];
          o = emitBuf(out, o, lin);
        }
      }
      // hem strip (outer bottom <-> lining bottom, zero-alloc scalar math)
      const rb = RROW - 1;
      for (let c = 0; c < RCOL - 1; c++) {
        const i0 = (rb * RCOL + c) * 3, i1 = i0 + 3;
        const j0 = ((rb - 1) * RCOL + c) * 3, j1 = j0 + 3;
        let n0x = rgP[i0] - rgP[j0], n0y = rgP[i0 + 1] - rgP[j0 + 1], n0z = rgP[i0 + 2] - rgP[j0 + 2];
        let l0 = Math.sqrt(n0x * n0x + n0y * n0y + n0z * n0z);
        if (l0 > 1e-12) { n0x /= l0; n0y /= l0; n0z /= l0; } else { n0x = 0; n0y = 1; n0z = 0; }
        let n1x = rgP[i1] - rgP[j1], n1y = rgP[i1 + 1] - rgP[j1 + 1], n1z = rgP[i1 + 2] - rgP[j1 + 2];
        let l1 = Math.sqrt(n1x * n1x + n1y * n1y + n1z * n1z);
        if (l1 > 1e-12) { n1x /= l1; n1y /= l1; n1z /= l1; } else { n1x = 0; n1y = 1; n1z = 0; }
        const tx = rgT[i0], ty = rgT[i0 + 1], tz = rgT[i0 + 2];
        const u0 = c * uS, u1 = (c + 1) * uS;
        emitF[6] = tx; emitF[7] = ty; emitF[8] = tz; emitF[12] = 0;
        emitF[0] = rgP[i0]; emitF[1] = rgP[i0 + 1]; emitF[2] = rgP[i0 + 2]; emitF[3] = n0x; emitF[4] = n0y; emitF[5] = n0z; emitF[9] = u0; emitF[10] = 0; emitF[11] = 0.7; o = emitBuf(out, o, coat);
        emitF[0] = rgP[i1]; emitF[1] = rgP[i1 + 1]; emitF[2] = rgP[i1 + 2]; emitF[3] = n1x; emitF[4] = n1y; emitF[5] = n1z; emitF[9] = u1; emitF[10] = 0; emitF[11] = 0.7; o = emitBuf(out, o, coat);
        emitF[0] = rgL[i1]; emitF[1] = rgL[i1 + 1]; emitF[2] = rgL[i1 + 2]; emitF[3] = n1x; emitF[4] = n1y; emitF[5] = n1z; emitF[9] = u1; emitF[10] = 0.02; emitF[11] = 0.6; o = emitBuf(out, o, coat);
        emitF[0] = rgP[i0]; emitF[1] = rgP[i0 + 1]; emitF[2] = rgP[i0 + 2]; emitF[3] = n0x; emitF[4] = n0y; emitF[5] = n0z; emitF[9] = u0; emitF[10] = 0; emitF[11] = 0.7; o = emitBuf(out, o, coat);
        emitF[0] = rgL[i1]; emitF[1] = rgL[i1 + 1]; emitF[2] = rgL[i1 + 2]; emitF[3] = n1x; emitF[4] = n1y; emitF[5] = n1z; emitF[9] = u1; emitF[10] = 0.02; emitF[11] = 0.6; o = emitBuf(out, o, coat);
        emitF[0] = rgL[i0]; emitF[1] = rgL[i0 + 1]; emitF[2] = rgL[i0 + 2]; emitF[3] = n0x; emitF[4] = n0y; emitF[5] = n0z; emitF[9] = u0; emitF[10] = 0.02; emitF[11] = 0.6; o = emitBuf(out, o, coat);
      }
      // front edges (zero-alloc scalar math)
      for (let ei = 0; ei < 2; ei++) {
        const c = ei === 0 ? 0 : RCOL - 1, cn = ei === 0 ? 1 : RCOL - 2;
        for (let r = 0; r < RROW - 1; r++) {
          const iA = (r * RCOL + c) * 3, jA = (r * RCOL + cn) * 3;
          const iB = ((r + 1) * RCOL + c) * 3, jB = ((r + 1) * RCOL + cn) * 3;
          let nAx = rgP[iA] - rgP[jA], nAy = rgP[iA + 1] - rgP[jA + 1], nAz = rgP[iA + 2] - rgP[jA + 2];
          const lA = Math.sqrt(nAx * nAx + nAy * nAy + nAz * nAz);
          if (lA > 1e-12) { nAx /= lA; nAy /= lA; nAz /= lA; } else { nAx = 0; nAy = 1; nAz = 0; }
          let nBx = rgP[iB] - rgP[jB], nBy = rgP[iB + 1] - rgP[jB + 1], nBz = rgP[iB + 2] - rgP[jB + 2];
          const lB = Math.sqrt(nBx * nBx + nBy * nBy + nBz * nBz);
          if (lB > 1e-12) { nBx /= lB; nBy /= lB; nBz /= lB; } else { nBx = 0; nBy = 1; nBz = 0; }
          const v0 = r * vS, v1 = (r + 1) * vS;
          emitF[6] = 0; emitF[7] = -1; emitF[8] = 0; emitF[11] = 0.7; emitF[12] = 0;
          emitF[0] = rgP[iA]; emitF[1] = rgP[iA + 1]; emitF[2] = rgP[iA + 2]; emitF[3] = nAx; emitF[4] = nAy; emitF[5] = nAz; emitF[9] = 0; emitF[10] = v0; o = emitBuf(out, o, coat);
          emitF[0] = rgP[iB]; emitF[1] = rgP[iB + 1]; emitF[2] = rgP[iB + 2]; emitF[3] = nBx; emitF[4] = nBy; emitF[5] = nBz; emitF[9] = 0; emitF[10] = v1; o = emitBuf(out, o, coat);
          emitF[0] = rgL[iB]; emitF[1] = rgL[iB + 1]; emitF[2] = rgL[iB + 2]; emitF[3] = nBx; emitF[4] = nBy; emitF[5] = nBz; emitF[9] = 0.02; emitF[10] = v1; o = emitBuf(out, o, coat);
          emitF[0] = rgP[iA]; emitF[1] = rgP[iA + 1]; emitF[2] = rgP[iA + 2]; emitF[3] = nAx; emitF[4] = nAy; emitF[5] = nAz; emitF[9] = 0; emitF[10] = v0; o = emitBuf(out, o, coat);
          emitF[0] = rgL[iB]; emitF[1] = rgL[iB + 1]; emitF[2] = rgL[iB + 2]; emitF[3] = nBx; emitF[4] = nBy; emitF[5] = nBz; emitF[9] = 0.02; emitF[10] = v1; o = emitBuf(out, o, coat);
          emitF[0] = rgL[iA]; emitF[1] = rgL[iA + 1]; emitF[2] = rgL[iA + 2]; emitF[3] = nAx; emitF[4] = nAy; emitF[5] = nAz; emitF[9] = 0.02; emitF[10] = v0; o = emitBuf(out, o, coat);
        }
      }
      // ---- scarf tails (centerline projected BEFORE ribbon frame extrusion; zero-alloc Float32Array rings) ----
      const Rc = SKW, bc = B.chest * 12;
      vset(scSideW, Rc[bc], Rc[bc + 3], Rc[bc + 6]);
      const scarf = MAT.scarf;
      const strideRing = SK_AROUND + 1;
      for (let ti = 0; ti < 2; ti++) {
        const tl = tails[ti], p = tl.p;
        for (let i = 0; i < SK_N; i++) {
          const d = (i * 2) * 3;
          tailRP[d] = p[i * 3]; tailRP[d + 1] = p[i * 3 + 1]; tailRP[d + 2] = p[i * 3 + 2];
          if (i < SK_N - 1) {
            const i0 = Math.max(0, i - 1) * 3, i1 = i * 3, i2 = (i + 1) * 3, i3 = Math.min(SK_N - 1, i + 2) * 3;
            for (let k = 0; k < 3; k++) tailRP[d + 3 + k] = crMid(p[i0 + k], p[i1 + k], p[i2 + k], p[i3 + k]);
          }
        }
        // Project entire subdivided centerline with full ribbon-thickness margin before frame extrusion
        for (let r = 1; r < SK_R; r++) collideScarfPoint(tailRP, r * 3, 0.036);
        for (let r = 0; r < SK_R; r++) {
          const a = Math.max(0, r - 1) * 3, b2 = Math.min(SK_R - 1, r + 1) * 3;
          vset(scT, tailRP[b2] - tailRP[a], tailRP[b2 + 1] - tailRP[a + 1], tailRP[b2 + 2] - tailRP[a + 2]);
          vnormTo(scT, scT);
          const rt3 = r * 3;
          ringTan[rt3] = scT[0]; ringTan[rt3 + 1] = scT[1]; ringTan[rt3 + 2] = scT[2];
          const dotST = scSideW[0] * scT[0] + scSideW[1] * scT[1] + scSideW[2] * scT[2];
          vset(scS, scSideW[0] - scT[0] * dotST, scSideW[1] - scT[1] * dotST, scSideW[2] - scT[2] * dotST);
          vnormTo(scS, scS);
          vcrossTo(scT, scS, scN);
          const ww = tl.w * (0.80 + 0.2 * smooth(0, 3, r)), th = 0.0065;
          const rBase = r * strideRing;
          for (let k = 0; k <= SK_AROUND; k++) {
            const ang = (k % SK_AROUND) / SK_AROUND * TAU + 0.0001;
            const ca = Math.cos(ang), sa = Math.sin(ang);
            const idx3 = (rBase + k) * 3;
            ringPos[idx3] = tailRP[rt3] + scS[0] * ww * ca + scN[0] * th * sa;
            ringPos[idx3 + 1] = tailRP[rt3 + 1] + scS[1] * ww * ca + scN[1] * th * sa;
            ringPos[idx3 + 2] = tailRP[rt3 + 2] + scS[2] * ww * ca + scN[2] * th * sa;
            collideScarfPoint(ringPos, idx3, r === 0 ? 0.012 : 0.016);
            vset(scNrm, scS[0] * ca / ww + scN[0] * sa / th, scS[1] * ca / ww + scN[1] * sa / th, scS[2] * ca / ww + scN[2] * sa / th);
            vnormTo(scNrm, scNrm);
            ringNrm[idx3] = scNrm[0]; ringNrm[idx3 + 1] = scNrm[1]; ringNrm[idx3 + 2] = scNrm[2];
          }
        }
        const uStep = (0.25 * 3.5) / SK_AROUND;
        for (let r = 0; r < SK_R - 1; r++) {
          const r0Base = r * strideRing, r1Base = (r + 1) * strideRing;
          const rt0 = r * 3, rt1 = (r + 1) * 3;
          const t0x = ringTan[rt0], t0y = ringTan[rt0 + 1], t0z = ringTan[rt0 + 2];
          const t1x = ringTan[rt1], t1y = ringTan[rt1 + 1], t1z = ringTan[rt1 + 2];
          const v0 = r * (0.05 * 3.5), v1 = (r + 1) * (0.05 * 3.5);
          emitF[11] = 0.85; emitF[12] = 0;
          for (let k = 0; k < SK_AROUND; k++) {
            const ia = (r0Base + k) * 3, ib = (r0Base + k + 1) * 3;
            const ic = (r1Base + k + 1) * 3, id = (r1Base + k) * 3;
            const uk0 = k * uStep, uk1 = (k + 1) * uStep;
            emitF[0] = ringPos[ia]; emitF[1] = ringPos[ia + 1]; emitF[2] = ringPos[ia + 2]; emitF[3] = ringNrm[ia]; emitF[4] = ringNrm[ia + 1]; emitF[5] = ringNrm[ia + 2]; emitF[6] = t0x; emitF[7] = t0y; emitF[8] = t0z; emitF[9] = uk0; emitF[10] = v0; o = emitBuf(out, o, scarf);
            emitF[0] = ringPos[ib]; emitF[1] = ringPos[ib + 1]; emitF[2] = ringPos[ib + 2]; emitF[3] = ringNrm[ib]; emitF[4] = ringNrm[ib + 1]; emitF[5] = ringNrm[ib + 2]; emitF[6] = t0x; emitF[7] = t0y; emitF[8] = t0z; emitF[9] = uk1; emitF[10] = v0; o = emitBuf(out, o, scarf);
            emitF[0] = ringPos[ic]; emitF[1] = ringPos[ic + 1]; emitF[2] = ringPos[ic + 2]; emitF[3] = ringNrm[ic]; emitF[4] = ringNrm[ic + 1]; emitF[5] = ringNrm[ic + 2]; emitF[6] = t1x; emitF[7] = t1y; emitF[8] = t1z; emitF[9] = uk1; emitF[10] = v1; o = emitBuf(out, o, scarf);
            emitF[0] = ringPos[ia]; emitF[1] = ringPos[ia + 1]; emitF[2] = ringPos[ia + 2]; emitF[3] = ringNrm[ia]; emitF[4] = ringNrm[ia + 1]; emitF[5] = ringNrm[ia + 2]; emitF[6] = t0x; emitF[7] = t0y; emitF[8] = t0z; emitF[9] = uk0; emitF[10] = v0; o = emitBuf(out, o, scarf);
            emitF[0] = ringPos[ic]; emitF[1] = ringPos[ic + 1]; emitF[2] = ringPos[ic + 2]; emitF[3] = ringNrm[ic]; emitF[4] = ringNrm[ic + 1]; emitF[5] = ringNrm[ic + 2]; emitF[6] = t1x; emitF[7] = t1y; emitF[8] = t1z; emitF[9] = uk1; emitF[10] = v1; o = emitBuf(out, o, scarf);
            emitF[0] = ringPos[id]; emitF[1] = ringPos[id + 1]; emitF[2] = ringPos[id + 2]; emitF[3] = ringNrm[id]; emitF[4] = ringNrm[id + 1]; emitF[5] = ringNrm[id + 2]; emitF[6] = t1x; emitF[7] = t1y; emitF[8] = t1z; emitF[9] = uk0; emitF[10] = v1; o = emitBuf(out, o, scarf);
          }
        }
        // end cap
        const lastBase = (SK_R - 1) * strideRing;
        const cIdx = (SK_R - 1) * 3;
        const cpx = tailRP[cIdx], cpy = tailRP[cIdx + 1], cpz = tailRP[cIdx + 2];
        const tnx = ringTan[cIdx], tny = ringTan[cIdx + 1], tnz = ringTan[cIdx + 2];
        emitF[3] = tnx; emitF[4] = tny; emitF[5] = tnz; emitF[11] = 0.8; emitF[12] = 0;
        for (let k = 0; k < SK_AROUND; k++) {
          const ia = (lastBase + k) * 3, ib = (lastBase + k + 1) * 3;
          const tx = ringPos[ia] - cpx, ty = ringPos[ia + 1] - cpy, tz = ringPos[ia + 2] - cpz;
          emitF[6] = tx; emitF[7] = ty; emitF[8] = tz;
          emitF[0] = cpx; emitF[1] = cpy; emitF[2] = cpz; emitF[9] = 0.5; emitF[10] = 0.5; o = emitBuf(out, o, scarf);
          emitF[0] = ringPos[ia]; emitF[1] = ringPos[ia + 1]; emitF[2] = ringPos[ia + 2]; emitF[9] = 0.5; emitF[10] = 0.6; o = emitBuf(out, o, scarf);
          emitF[0] = ringPos[ib]; emitF[1] = ringPos[ib + 1]; emitF[2] = ringPos[ib + 2]; emitF[9] = 0.6; emitF[10] = 0.6; o = emitBuf(out, o, scarf);
        }
      }
      // ---- optional TP stealth lantern storm shutter ----
      if (showShutter) {
        for (let k = M.shutterIdxStart; k < nI; k++) {
          const v = I[k], v3i = v * 3, a8 = v * 8;
          out[o] = skP[v3i]; out[o + 1] = skP[v3i + 1]; out[o + 2] = skP[v3i + 2];
          out[o + 3] = skN[v3i]; out[o + 4] = skN[v3i + 1]; out[o + 5] = skN[v3i + 2];
          out[o + 6] = skT[v3i]; out[o + 7] = skT[v3i + 1]; out[o + 8] = skT[v3i + 2]; out[o + 9] = 1;
          out[o + 10] = A[a8]; out[o + 11] = A[a8 + 1]; out[o + 12] = A[a8 + 2] + intOff; out[o + 13] = A[a8 + 3];
          out[o + 14] = A[a8 + 4]; out[o + 15] = A[a8 + 5]; out[o + 16] = A[a8 + 6]; out[o + 17] = A[a8 + 7];
          o += STRIDE;
        }
      }
      // ---- optional Act 6 white-rose lapel keepsake ----
      if (st.hasWhiteRoseKeepsake) {
        skinRose();
        const rA = RM.A, rI = RM.I;
        for (let k = 0; k < rmNI; k++) {
          const v = rI[k], v3i = v * 3, a8 = v * 8;
          out[o] = rmSkP[v3i]; out[o + 1] = rmSkP[v3i + 1]; out[o + 2] = rmSkP[v3i + 2];
          out[o + 3] = rmSkN[v3i]; out[o + 4] = rmSkN[v3i + 1]; out[o + 5] = rmSkN[v3i + 2];
          out[o + 6] = rmSkT[v3i]; out[o + 7] = rmSkT[v3i + 1]; out[o + 8] = rmSkT[v3i + 2]; out[o + 9] = 1;
          out[o + 10] = rA[a8]; out[o + 11] = rA[a8 + 1]; out[o + 12] = rA[a8 + 2] + intOff; out[o + 13] = rA[a8 + 3];
          out[o + 14] = rA[a8 + 4]; out[o + 15] = rA[a8 + 5]; out[o + 16] = rA[a8 + 6]; out[o + 17] = rA[a8 + 7];
          o += STRIDE;
        }
      }
      }
      // Ensure 100% CCW winding aligned with vertex normals, 0 non-finite floats, AND 0 anti-parallel zero-crossing normals (Safari Metal NaN guard)
      for (let ti = off; ti < o; ti += 54) {
        let triFinite = true;
        for (let q = 0; q < 54; q++) {
          if (!Number.isFinite(out[ti + q])) { triFinite = false; break; }
        }
        if (!triFinite) {
          for (let v = 0; v < 3; v++) {
            const b = ti + v * 18;
            out[b] = st.x; out[b + 1] = st.y - 100.0; out[b + 2] = st.z;
            out[b + 3] = 0; out[b + 4] = 1; out[b + 5] = 0;
            out[b + 6] = 1; out[b + 7] = 0; out[b + 8] = 0; out[b + 9] = 1;
            out[b + 10] = 0; out[b + 11] = 0; out[b + 12] = 7; out[b + 13] = 0.5;
            out[b + 14] = 0; out[b + 15] = 0; out[b + 16] = 0; out[b + 17] = 0;
          }
          continue;
        }
        const i1 = ti + 18, i2 = ti + 36;
        const e1x = out[i1] - out[ti], e1y = out[i1 + 1] - out[ti + 1], e1z = out[i1 + 2] - out[ti + 2];
        const e2x = out[i2] - out[ti], e2y = out[i2 + 1] - out[ti + 1], e2z = out[i2 + 2] - out[ti + 2];
        let gx = e1y * e2z - e1z * e2y, gy = e1z * e2x - e1x * e2z, gz = e1x * e2y - e1y * e2x;
        const nx = out[ti + 3] + out[i1 + 3] + out[i2 + 3];
        const ny = out[ti + 4] + out[i1 + 4] + out[i2 + 4];
        const nz = out[ti + 5] + out[i1 + 5] + out[i2 + 5];
        if (gx * nx + gy * ny + gz * nz < 0) {
          for (let k = 0; k < 18; k++) {
            const tmp = out[i1 + k]; out[i1 + k] = out[i2 + k]; out[i2 + k] = tmp;
          }
          gx = -gx; gy = -gy; gz = -gz;
        }
        const d01 = out[ti + 3] * out[i1 + 3] + out[ti + 4] * out[i1 + 4] + out[ti + 5] * out[i1 + 5];
        const d12 = out[i1 + 3] * out[i2 + 3] + out[i1 + 4] * out[i2 + 4] + out[i1 + 5] * out[i2 + 5];
        const d20 = out[i2 + 3] * out[ti + 3] + out[i2 + 4] * out[ti + 4] + out[i2 + 5] * out[ti + 5];
        if (d01 < -0.50 || d12 < -0.50 || d20 < -0.50) {
          const gl = Math.sqrt(gx * gx + gy * gy + gz * gz);
          const fnx = gl > 1e-11 ? gx / gl : 0;
          const fny = gl > 1e-11 ? gy / gl : 1;
          const fnz = gl > 1e-11 ? gz / gl : 0;
          for (let vi = ti; vi <= i2; vi += 18) {
            let vnx = out[vi + 3] * 0.50 + fnx * 0.50;
            let vny = out[vi + 4] * 0.50 + fny * 0.50;
            let vnz = out[vi + 5] * 0.50 + fnz * 0.50;
            const vnl = Math.sqrt(vnx * vnx + vny * vny + vnz * vnz) || 1;
            vnx /= vnl; vny /= vnl; vnz /= vnl;
            out[vi + 3] = vnx; out[vi + 4] = vny; out[vi + 5] = vnz;
            let vtx = out[vi + 6], vty = out[vi + 7], vtz = out[vi + 8];
            const dtn = vtx * vnx + vty * vny + vtz * vnz;
            vtx -= vnx * dtn; vty -= vny * dtn; vtz -= vnz * dtn;
            let vtl = Math.sqrt(vtx * vtx + vty * vty + vtz * vtz);
            if (vtl < 1e-5) {
              if (Math.abs(vny) < 0.9) { vtx = vnz; vty = 0; vtz = -vnx; }
              else { vtx = 1; vty = 0; vtz = 0; }
              vtl = Math.sqrt(vtx * vtx + vty * vty + vtz * vtz) || 1;
            }
            out[vi + 6] = vtx / vtl; out[vi + 7] = vty / vtl; out[vi + 8] = vtz / vtl;
          }
        }
      }
      return o - off;
    }

    // Story Mode lantern risk/reward FX hook (#169 @lantern-design) — zero-GC, inert at defaults (0,0,0,1)
    function setLanternFx(flare01, gutter01, shake01, oil01) {
      st.fxFlare = Number.isFinite(flare01) ? clamp(flare01, 0, 1) : 0;
      st.fxGutter = Number.isFinite(gutter01) ? clamp(gutter01, 0, 1) : 0;
      st.fxShake = Number.isFinite(shake01) ? clamp(shake01, 0, 1) : 0;
      st.fxOil = Number.isFinite(oil01) ? clamp(oil01, 0, 1) : 1;
    }

    function getLanternLight() {
      const L = st.light;
      lightOut.x = Number.isFinite(L.x) ? L.x : st.x;
      lightOut.y = Number.isFinite(L.y) ? L.y : (st.y + 1.0);
      lightOut.z = Number.isFinite(L.z) ? L.z : st.z;
      lightOut.r = Number.isFinite(L.r) ? Math.max(0, L.r) : 0;
      lightOut.g = Number.isFinite(L.g) ? Math.max(0, L.g) : 0;
      lightOut.b = Number.isFinite(L.b) ? Math.max(0, L.b) : 0;
      lightOut.radius = Number.isFinite(L.radius) ? Math.max(0, L.radius) : 0;
      return lightOut;
    }

    // Debug / QA accessors (read-only snapshots)
    function computeMinCoatCapsuleSep() {
      let minSep = 1e9;
      for (let r = 1; r < RROW; r++) {
        for (let c = 0; c < RCOL; c++) {
          const i3 = (r * RCOL + c) * 3;
          const px = rgP[i3], py = rgP[i3 + 1], pz = rgP[i3 + 2];
          for (let bi = 0; bi < BODY_CAPS.length; bi++) {
            const o = BODY_CAPS[bi] * CAP_STRIDE;
            const ax = capNow[o], ay = capNow[o + 1], az = capNow[o + 2];
            const bx = capNow[o + 3], by = capNow[o + 4], bz = capNow[o + 5];
            const abx = bx - ax, aby = by - ay, abz = bz - az;
            const l2 = abx * abx + aby * aby + abz * abz;
            let t = l2 > 1e-12 ? ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / l2 : 0;
            t = t < 0 ? 0 : (t > 1 ? 1 : t);
            const rr = capNow[o + 6] + (capNow[o + 7] - capNow[o + 6]) * t;
            const rdx = px - (ax + abx * t), rdy = py - (ay + aby * t), rdz = pz - (az + abz * t);
            const d = Math.sqrt(rdx * rdx + rdy * rdy + rdz * rdz);
            const sep = d - rr;
            if (sep < minSep) minSep = sep;
          }
        }
      }
      return minSep === 1e9 ? 0 : minSep;
    }

    function debugState() {
      const feet = st.feet.map((f) => {
        const pts = [F_HEEL, F_BALL, F_TOE].map((p) => toWorld(vadd(f.ankleM, m3V(f.rotM, p))));
        return { planted: f.planted, swing: f.swing, t: f.t, contact: pts, W: Array.from(f.W), reachErr: f.reachErr || 0, pitch: f.pitch };
      });
      const caps = [];
      for (let k = 0; k < 4; k++) {
        const o = k * CAP_STRIDE;
        caps.push({ a: [capNow[o], capNow[o + 1], capNow[o + 2]], b: [capNow[o + 3], capNow[o + 4], capNow[o + 5]], r: Math.min(capNow[o + 6], capNow[o + 7]) - CAP_CLOTH_PAD });
      }
      const minCoatCapsuleSep = computeMinCoatCapsuleSep();
      const footGroundDelta = st.footGroundDelta;
      const ikReachErr = Math.max(
        Math.abs(st.feet[0].reachErr || 0),
        Math.abs(st.feet[1].reachErr || 0),
        Math.abs(st.armReachErrL || 0),
        Math.abs(st.armReachErrR || 0)
      );
      return {
        feet, caps, cloth: cp, clothGround: cG, NCOL, NROW, phase: st.phase, spd: st.spd, moveW: st.moveW, runW: st.runW,
        lantern: Array.from(st.lp), pivot: Array.from(st.pivPrev), tails: tails.map((t) => t.p),
        bones: bpos.map((p) => toWorld(p)),
        minCoatCapsuleSep, footGroundDelta, ikReachErr,
        firstPerson: !!st.firstPerson,
        fpLanternVisible: !!st.fpLanternVisible,
        fpDoorPush: st.fpDoorPush,
        seated: !!st.seated,
        stealth: !!st.stealth,
        stealthT: st.stealthT,
        flareT: st.flareT,
        shutterClosed: st.stealthT > 0.5,
        hiding: !!st.hiding,
        heldItemType: st.heldItemType,
        rainIntensity: st.rainIntensity,
        hasWhiteRoseKeepsake: !!st.hasWhiteRoseKeepsake,
        hasHumanHead: !!M.hasHumanHead,
        blinkW: st.blinkW,
        fxFlare: st.fxFlare, fxGutter: st.fxGutter, fxShake: st.fxShake, fxOil: st.fxOil, fxThrust: st.fxThrust
      };
    }

    return {
      update, writeVerts, getLanternLight, setLanternFx, debugState,
      radius: 0.32, height: 1.85, maxFloats, maxVerts: totalVerts,
      fpMaxFloats: fpNI * STRIDE, fpMaxVerts: fpNI,
      bodyVerts: M.shutterIdxStart, uniqueVerts: nV
    };
  };

  // ===========================================================================
  // Playable 3D Articulated Gothic Black Raven (夜鸦) — R5
  // Right-handed local frame: +X right, +Y up, -Z forward (beak), +Z tail.
  // ===========================================================================
  let RAVEN_MESH = null;
  const RB = {
    body: 0, head: 1, beak: 2, tail: 3,
    wingInL: 4, wingMidL: 5, wingOutL: 6,
    wingInR: 7, wingMidR: 8, wingOutR: 9
  };
  const R_NB = 10;
  const RAVEN_PIVOTS = [
    [0, 0, 0],            // body
    [0, 0.045, -0.175],   // head
    [0, 0.032, -0.245],   // lower beak
    [0, 0.015, 0.195],    // tail
    [-0.065, 0.038, -0.055], // wingInL
    [-0.245, 0.038, -0.045], // wingMidL
    [-0.475, 0.038, -0.020], // wingOutL
    [0.065, 0.038, -0.055],  // wingInR
    [0.245, 0.038, -0.045],  // wingMidR
    [0.475, 0.038, -0.020]   // wingOutR
  ];

  function buildRavenMesh() {
    // Right-handed mesh builder (det = +1 transforms)
    const mb = {
      P: [], N: [], T: [], A: [], BI: [], I: [], n: 0,
      vert(p, n, t, u, v, mat, ao, em, boneIdx) {
        const nl = Math.hypot(n[0], n[1], n[2]) || 1;
        const nx = n[0] / nl, ny = n[1] / nl, nz = n[2] / nl;
        const ndt = t[0] * nx + t[1] * ny + t[2] * nz;
        let tx = t[0] - nx * ndt, ty = t[1] - ny * ndt, tz = t[2] - nz * ndt;
        let tl = Math.hypot(tx, ty, tz);
        if (tl < 1e-5) { tx = Math.abs(ny) < 0.9 ? nz : 1; ty = 0; tz = Math.abs(ny) < 0.9 ? -nx : 0; tl = Math.hypot(tx, ty, tz) || 1; }
        this.P.push(p[0], p[1], p[2]);
        this.N.push(nx, ny, nz);
        this.T.push(tx / tl, ty / tl, tz / tl);
        this.A.push(u, v, mat[0], clamp(ao, 0.15, 1.0), mat[1], mat[2], mat[3], em || 0);
        this.BI.push(boneIdx | 0);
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
        if (gx * nx + gy * ny + gz * nz >= 0) this.I.push(a, b, c);
        else this.I.push(a, c, b);
      },
      surface(fn, o) {
        const nu = o.nu || 12, nv = o.nv || 6;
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
            const ao = typeof o.ao === 'function' ? o.ao(u, v, p) : (o.ao !== undefined ? o.ao : 0.9);
            this.vert(p, vsc(r.n, sign), r.t, u * su, v * sv, mat, ao, o.em || 0, o.bone);
          }
        }
        const nc = nu + 1;
        if (nv >= 1 && nc >= 3) {
          for (const jPole of [0, nv]) {
            const rowStart = base + jPole * nc;
            let cxP = 0, cyP = 0, czP = 0;
            for (let i = 0; i < nc; i++) {
              const p3 = (rowStart + i) * 3;
              cxP += this.P[p3]; cyP += this.P[p3 + 1]; czP += this.P[p3 + 2];
            }
            cxP /= nc; cyP /= nc; czP /= nc;
            let maxR2 = 0;
            for (let i = 0; i < nc; i++) {
              const p3 = (rowStart + i) * 3;
              const dx = this.P[p3] - cxP, dy = this.P[p3 + 1] - cyP, dz = this.P[p3 + 2] - czP;
              const d2 = dx * dx + dy * dy + dz * dz;
              if (d2 > maxR2) maxR2 = d2;
            }
            if (maxR2 < 2.25e-6) {
              let snx = 0, sny = 0, snz = 0;
              for (let i = 0; i < nc; i++) {
                const p3 = (rowStart + i) * 3;
                snx += this.N[p3]; sny += this.N[p3 + 1]; snz += this.N[p3 + 2];
              }
              const sl = Math.hypot(snx, sny, snz) || 1;
              snx /= sl; sny /= sl; snz /= sl;
              let tx = Math.abs(sny) < 0.9 ? snz : 1, ty = 0, tz = Math.abs(sny) < 0.9 ? -snx : 0;
              const tl = Math.hypot(tx, ty, tz) || 1;
              tx /= tl; ty /= tl; tz /= tl;
              for (let i = 0; i < nc; i++) {
                const p3 = (rowStart + i) * 3;
                this.N[p3] = snx; this.N[p3 + 1] = sny; this.N[p3 + 2] = snz;
                this.T[p3] = tx; this.T[p3 + 1] = ty; this.T[p3 + 2] = tz;
              }
            }
          }
        }
        for (let j = 0; j < nv; j++) {
          for (let i = 0; i < nu; i++) {
            const a = base + j * nc + i, b = a + 1, c = a + nc + 1, d = a + nc;
            this.triCCW(a, b, c);
            this.triCCW(a, c, d);
          }
        }
      }
    };

    // Rich glossy midnight obsidian-black raven plumage (Layer 22) & dark horn beak/talons (Layer 23)
    const plumBody    = [22, 0.016, 0.018, 0.028];
    const plumSheen   = [22, 0.024, 0.028, 0.052];
    const plumFeather = [22, 0.013, 0.015, 0.024];
    const plumTail    = [22, 0.011, 0.013, 0.020];
    const hornMat = [23, 0.16, 0.15, 0.14];
    const talonMat = [23, 0.14, 0.13, 0.12];
    const eyeMat = [22, 0.02, 0.02, 0.03];
    const eyeGlint = [5, 0.85, 0.90, 1.0];

    // Helper: sculpted curved 3D feather blade (double-thickness closed airfoil cross-section)
    function addFeatherBlade(bone, p0, dir, rightDir, len, width, camber, archY, mat, aoBase, nu, nv) {
      const fDir = vnorm(dir);
      let rDir = vsub(rightDir, vsc(fDir, vdot(rightDir, fDir)));
      rDir = vnorm(rDir);
      const uDir = vnorm(vcross(rDir, fDir));
      mb.surface((u, v) => {
        const w = width * (0.28 + 0.72 * Math.sin(PI * Math.pow(v, 0.62))) * (1.0 - 0.35 * Math.pow(v, 2.2));
        const th = 0.0022 * (1.0 - 0.55 * v);
        const ang = u * TAU;
        const cU = Math.cos(ang), sU = Math.sin(ang);
        const across = cU * w;
        const lift = archY * Math.sin(PI * v) + camber * (1.0 - cU * cU) * 0.4 + sU * th;
        const along = v * len;
        return [
          p0[0] + fDir[0] * along + rDir[0] * across + uDir[0] * lift,
          p0[1] + fDir[1] * along + rDir[1] * across + uDir[1] * lift,
          p0[2] + fDir[2] * along + rDir[2] * across + uDir[2] * lift
        ];
      }, {
        nu: nu || 6, nv: nv || 4, mat,
        ao: (u, v) => clamp(aoBase + 0.24 * v - 0.10 * Math.abs(Math.cos(u * TAU)), 0.35, 1.0),
        uvScale: [0.4, 1.4], bone
      });
    }

    // 1) Torso / Aerodynamic Keel & Rump (RB.body)
    mb.surface((u, v) => {
      const th = u * TAU;
      const z = lerp(-0.185, 0.215, v);
      const env = Math.sin(PI * Math.pow(v, 0.72));
      const rx = 0.088 * env * (0.85 + 0.15 * (1 - v));
      const ry = 0.080 * env * (1.0 - 0.22 * v);
      const yOff = 0.015 * Math.sin(PI * v) - 0.012 * v;
      return [rx * Math.cos(th), yOff + ry * Math.sin(th) - (Math.sin(th) < 0 ? 0.010 * env : 0), z];
    }, {
      nu: 18, nv: 12, mat: (u, v) => (Math.sin(u * TAU) > 0.25 ? plumSheen : plumBody),
      ao: (u, v) => 0.65 + 0.30 * Math.max(0, Math.sin(u * TAU)), uvScale: [2.2, 2.8], bone: RB.body
    });

    // Tucked feathered legs & 3-toe curved talons (RB.body)
    for (const sx of [-1, 1]) {
      const lx = sx * 0.042;
      mb.surface((u, v) => {
        const th = u * TAU;
        const z = lerp(0.055, 0.145, v);
        const y = lerp(-0.048, -0.072, v);
        const r = lerp(0.022, 0.011, v);
        return [lx + r * Math.cos(th), y + r * Math.sin(th), z];
      }, { nu: 8, nv: 4, mat: plumFeather, ao: 0.62, uvScale: [0.5, 0.6], bone: RB.body });
      // 3 tucked forward/down talons + rear hallux
      for (let ti = -1; ti <= 1; ti++) {
        const tx = lx + ti * 0.010;
        addFeatherBlade(RB.body, [tx, -0.072, 0.140], [ti * 0.14, -0.35, 0.92], [1, 0, 0], 0.044, 0.0042, -0.004, -0.008, talonMat, 0.72, 4, 3);
      }
    }

    // 2) Head, Brow, Eyes, Throat Hackles & Hooked Upper Beak (RB.head)
    const HC = RAVEN_PIVOTS[RB.head];
    mb.surface((u, v) => {
      const th = u * TAU, ph = -PI * 0.5 + PI * v;
      const cp = Math.cos(ph), sp = Math.sin(ph);
      const X = cp * Math.cos(th), Y = sp, Z = cp * Math.sin(th);
      const brow = 0.006 * Math.exp(-Math.pow((Y - 0.25) / 0.22, 2)) * smooth(0.2, 0.9, -Z);
      return [HC[0] + 0.046 * X, HC[1] + 0.044 * Y + brow, HC[2] + 0.056 * Z];
    }, { nu: 16, nv: 10, mat: plumSheen, ao: 0.85, uvScale: [1.4, 1.2], bone: RB.head });
    // Throat ruff hackles blending head into chest
    for (let hi = 0; hi < 7; hi++) {
      const ang = lerp(-0.85, 0.85, hi / 6);
      addFeatherBlade(RB.head, [HC[0] + Math.sin(ang) * 0.038, HC[1] - 0.025, HC[2] + 0.015], [Math.sin(ang) * 0.35, -0.22, 0.90], [Math.cos(ang), 0, -Math.sin(ang)], 0.055, 0.014, 0.004, 0.004, plumSheen, 0.75, 4, 3);
    }
    // Fierce hooked upper maxilla beak
    mb.surface((u, v) => {
      const th = u * TAU;
      const z = HC[2] - 0.046 - v * 0.088;
      const w = 0.020 * Math.pow(1.0 - v * 0.88, 0.85);
      const h = 0.017 * Math.pow(1.0 - v * 0.82, 0.75);
      const hookY = -0.016 * Math.pow(v, 2.3) + (Math.sin(th) > 0 ? 0.004 * Math.sin(PI * v) : 0);
      return [HC[0] + w * Math.cos(th), HC[1] - 0.004 + hookY + h * Math.sin(th), z];
    }, { nu: 12, nv: 8, mat: hornMat, ao: 0.90, uvScale: [0.6, 0.8], outAt: [0.25, 0.4, [0, 1, 0]], bone: RB.head });
    // Obsidian eyes + catchlight
    for (const sx of [-1, 1]) {
      const ex = HC[0] + sx * 0.036, ey = HC[1] + 0.012, ez = HC[2] - 0.024;
      mb.surface((u, v) => {
        const th = u * TAU, ph = -PI * 0.5 + PI * v;
        return [ex + 0.0075 * Math.cos(ph) * Math.cos(th), ey + 0.0072 * Math.sin(ph), ez + 0.0075 * Math.cos(ph) * Math.sin(th)];
      }, { nu: 8, nv: 4, mat: eyeMat, ao: 0.95, bone: RB.head });
      mb.surface((u, v) => {
        const th = u * TAU, ph = -PI * 0.5 + PI * v;
        return [ex + sx * 0.005 + 0.0024 * Math.cos(ph) * Math.cos(th), ey + 0.0025 + 0.0024 * Math.sin(ph), ez - 0.003 + 0.0024 * Math.cos(ph) * Math.sin(th)];
      }, { nu: 6, nv: 3, mat: eyeGlint, em: 0.45, ao: 1.0, bone: RB.head });
    }

    // 3) Articulated Lower Beak (RB.beak)
    const BC = RAVEN_PIVOTS[RB.beak];
    mb.surface((u, v) => {
      const th = u * TAU;
      const z = BC[2] + 0.024 - v * 0.074;
      const w = 0.016 * Math.pow(1.0 - v * 0.88, 0.85);
      const h = 0.009 * Math.pow(1.0 - v * 0.85, 0.8);
      return [BC[0] + w * Math.cos(th), BC[1] - 0.003 * Math.pow(v, 1.8) + h * Math.sin(th), z];
    }, { nu: 10, nv: 6, mat: hornMat, ao: 0.84, uvScale: [0.4, 0.6], outAt: [0.75, 0.4, [0, -1, 0]], bone: RB.beak });

    // 4) Fanned 9-Feather Tail (RB.tail)
    const TC = RAVEN_PIVOTS[RB.tail];
    for (let ti = 0; ti < 9; ti++) {
      const f = (ti - 4) / 4; // -1..+1
      const ang = f * 0.48;
      const len = 0.31 - Math.abs(f) * 0.045;
      addFeatherBlade(
        RB.tail,
        [TC[0] + f * 0.022, TC[1] - Math.abs(f) * 0.004, TC[2]],
        [Math.sin(ang), -0.04 + Math.abs(f) * 0.015, Math.cos(ang)],
        [Math.cos(ang), 0, -Math.sin(ang)],
        len, 0.036, 0.006, 0.012,
        ti % 2 === 0 ? plumTail : plumFeather,
        0.74, 5, 4
      );
    }

    // 5) Articulated Layered Wings (Inner Scapular + Mid Secondary + Outer Primary + Alula)
    for (const side of [-1, 1]) {
      const bIn = side < 0 ? RB.wingInL : RB.wingInR;
      const bMid = side < 0 ? RB.wingMidL : RB.wingMidR;
      const bOut = side < 0 ? RB.wingOutL : RB.wingOutR;
      const pIn = RAVEN_PIVOTS[bIn];
      const pMid = RAVEN_PIVOTS[bMid];
      const pOut = RAVEN_PIVOTS[bOut];

      // Inner wing patagium / scapular covert loft + 3 inner tertial feathers
      mb.surface((u, v) => {
        const th = u * TAU;
        const x = lerp(pIn[0], pMid[0], v);
        const zC = lerp(pIn[2] + 0.02, pMid[2] + 0.03, v);
        const chord = lerp(0.085, 0.072, v);
        const thick = lerp(0.024, 0.018, v);
        return [x, pIn[1] + thick * Math.sin(th), zC + chord * Math.cos(th)];
      }, { nu: 10, nv: 5, mat: plumSheen, ao: 0.84, uvScale: [1.2, 1.0], bone: bIn });
      for (let k = 0; k < 3; k++) {
        const frac = (k + 0.5) / 3;
        const fx = lerp(pIn[0], pMid[0], frac);
        addFeatherBlade(bIn, [fx, pIn[1], pIn[2] + 0.02], [side * 0.08, -0.02, 0.99], [side, 0, 0], 0.25, 0.038, 0.008, 0.012, plumFeather, 0.78, 4, 4);
      }

      // Mid forearm covert + 7 layered secondary flight feathers
      mb.surface((u, v) => {
        const th = u * TAU;
        const x = lerp(pMid[0], pOut[0], v);
        const zC = lerp(pMid[2] + 0.015, pOut[2] + 0.010, v);
        const chord = lerp(0.068, 0.048, v);
        const thick = lerp(0.018, 0.012, v);
        return [x, pMid[1] + thick * Math.sin(th), zC + chord * Math.cos(th)];
      }, { nu: 10, nv: 5, mat: plumSheen, ao: 0.86, uvScale: [1.4, 1.0], bone: bMid });
      for (let k = 0; k < 7; k++) {
        const frac = k / 6;
        const fx = lerp(pMid[0], pOut[0], frac);
        const fz = lerp(pMid[2] + 0.02, pOut[2] + 0.01, frac);
        addFeatherBlade(bMid, [fx, pMid[1] - 0.003 * (k % 2), fz], [side * 0.16, -0.02, 0.98], [side, 0, -0.14], 0.27 - 0.02 * frac, 0.034, 0.008, 0.014, k % 2 === 0 ? plumFeather : plumBody, 0.78, 4, 4);
      }

      // Outer manus leading-edge spar + 2 alula thumb feathers + 7 splayed notched primary flight feathers
      mb.surface((u, v) => {
        const th = u * TAU;
        const x = pOut[0] + side * v * 0.14;
        const zC = pOut[2] + v * 0.035;
        const chord = lerp(0.045, 0.018, v);
        const thick = lerp(0.011, 0.005, v);
        return [x, pOut[1] + thick * Math.sin(th), zC + chord * Math.cos(th)];
      }, { nu: 8, nv: 4, mat: plumSheen, ao: 0.88, uvScale: [1.2, 0.8], bone: bOut });
      // Alula (bastard wing) 2 crisp leading-edge feathers
      for (let ak = 0; ak < 2; ak++) {
        addFeatherBlade(bOut, [pOut[0] + side * (0.02 + ak * 0.025), pOut[1] + 0.008, pOut[2] - 0.022], [side * 0.85, 0.06, -0.22 + ak * 0.18], [0, 0, 1], 0.12 - ak * 0.02, 0.016, 0.004, 0.006, plumSheen, 0.88, 4, 3);
      }
      // 7 splayed primary flight feathers reaching wingspan ~1.64m (|x| up to 0.82m)
      for (let pk = 0; pk < 7; pk++) {
        const tP = pk / 6; // 0 inner primary -> 1 outer leading primary
        const baseP = [pOut[0] + side * lerp(0.01, 0.12, tP), pOut[1] - 0.002 * (pk % 2), pOut[2] + lerp(0.02, 0.01, tP)];
        const sweepAngle = lerp(0.28, 1.30, Math.pow(tP, 0.88)); // fans from trailing-outward to spanwise-tip!
        const dir = [side * Math.sin(sweepAngle), 0.018 * tP, Math.cos(sweepAngle)];
        const len = lerp(0.27, 0.35, Math.sin(tP * PI * 0.72));
        const wid = lerp(0.030, 0.019, tP);
        addFeatherBlade(bOut, baseP, dir, [side * Math.cos(sweepAngle), 0, -Math.sin(sweepAngle)], len, wid, 0.007, 0.018 * (1 + tP * 0.5), pk >= 4 ? plumSheen : plumFeather, 0.82, 5, 4);
      }
    }

    return {
      nV: mb.n,
      P: new Float32Array(mb.P), N: new Float32Array(mb.N), T: new Float32Array(mb.T),
      A: new Float32Array(mb.A), BI: new Uint8Array(mb.BI),
      I: new Uint32Array(mb.I)
    };
  }

  NS.createPlayerRaven = function createPlayerRaven(opts) {
    opts = opts || {};
    if (!RAVEN_MESH) RAVEN_MESH = buildRavenMesh();
    const M = RAVEN_MESH;
    const nV = M.nV, nI = M.I.length;
    const MORPH_PARTICLES = 36;
    const maxVerts = nI + MORPH_PARTICLES * 6;
    const maxFloats = maxVerts * STRIDE;

    const skP = new Float32Array(nV * 3);
    const skN = new Float32Array(nV * 3);
    const skT = new Float32Array(nV * 3);
    const BONE_MATS = new Float64Array(R_NB * 12);

    const wingtipL = [0, 0, 0];
    const wingtipR = [0, 0, 0];
    const wingtipOut = [wingtipL, wingtipR];
    wingtipOut.left = wingtipL;
    wingtipOut.right = wingtipR;

    const rSt = {
      x: 0, y: 8, z: 0, yaw: 0, pitch: 0, bank: 0, speed: 24,
      flapDrive: 0, gliding: true, diving: false, cryPulse: 0, morphBurstT: 0, time: 0,
      flapPhase: 0, prevYaw: 0, yawRate: 0
    };

    const mTmp0 = new Float64Array(9), mTmp1 = new Float64Array(9), mTmp2 = new Float64Array(9), mRoot = new Float64Array(9);
    const vAxR = new Float64Array(3), vAxU = new Float64Array(3), vAxF = new Float64Array(3), vAxNegF = new Float64Array(3);

    function setRavenBone(b, parentB, px, py, pz, rx, ry, rz) {
      rotXTo(rx, mTmp0);
      rotYTo(ry, mTmp1);
      rotZTo(rz, mTmp2);
      m3MulTo(mTmp1, mTmp0, _mTmp);
      m3MulTo(_mTmp, mTmp2, mTmp0); // local = Rz? No, Ry * Rx * Rz

      const po = parentB * 12;
      const pm0 = BONE_MATS[po], pm1 = BONE_MATS[po + 1], pm2 = BONE_MATS[po + 2];
      const pm3 = BONE_MATS[po + 3], pm4 = BONE_MATS[po + 4], pm5 = BONE_MATS[po + 5];
      const pm6 = BONE_MATS[po + 6], pm7 = BONE_MATS[po + 7], pm8 = BONE_MATS[po + 8];
      const ptx = BONE_MATS[po + 9], pty = BONE_MATS[po + 10], ptz = BONE_MATS[po + 11];

      const l0 = mTmp0[0], l1 = mTmp0[1], l2 = mTmp0[2];
      const l3 = mTmp0[3], l4 = mTmp0[4], l5 = mTmp0[5];
      const l6 = mTmp0[6], l7 = mTmp0[7], l8 = mTmp0[8];

      const m0 = pm0 * l0 + pm1 * l3 + pm2 * l6;
      const m1 = pm0 * l1 + pm1 * l4 + pm2 * l7;
      const m2 = pm0 * l2 + pm1 * l5 + pm2 * l8;
      const m3 = pm3 * l0 + pm4 * l3 + pm5 * l6;
      const m4 = pm3 * l1 + pm4 * l4 + pm5 * l7;
      const m5 = pm3 * l2 + pm4 * l5 + pm5 * l8;
      const m6 = pm6 * l0 + pm7 * l3 + pm8 * l6;
      const m7 = pm6 * l1 + pm7 * l4 + pm8 * l7;
      const m8 = pm6 * l2 + pm7 * l5 + pm8 * l8;

      const wpx = pm0 * px + pm1 * py + pm2 * pz + ptx;
      const wpy = pm3 * px + pm4 * py + pm5 * pz + pty;
      const wpz = pm6 * px + pm7 * py + pm8 * pz + ptz;

      const bo = b * 12;
      BONE_MATS[bo] = m0; BONE_MATS[bo + 1] = m1; BONE_MATS[bo + 2] = m2;
      BONE_MATS[bo + 3] = m3; BONE_MATS[bo + 4] = m4; BONE_MATS[bo + 5] = m5;
      BONE_MATS[bo + 6] = m6; BONE_MATS[bo + 7] = m7; BONE_MATS[bo + 8] = m8;
      BONE_MATS[bo + 9] = wpx - (m0 * px + m1 * py + m2 * pz);
      BONE_MATS[bo + 10] = wpy - (m3 * px + m4 * py + m5 * pz);
      BONE_MATS[bo + 11] = wpz - (m6 * px + m7 * py + m8 * pz);
    }

    function update(dt, stateIn) {
      const s = stateIn || {};
      const safeDt = clamp(+dt || 0, 0, 0.1);
      rSt.x = Number.isFinite(s.x) ? s.x : rSt.x;
      rSt.y = Number.isFinite(s.y) ? s.y : rSt.y;
      rSt.z = Number.isFinite(s.z) ? s.z : rSt.z;
      const nyaw = Number.isFinite(s.yaw) ? wrapA(s.yaw) : rSt.yaw;
      if (safeDt > 1e-5) {
        const dy = wrapA(nyaw - rSt.prevYaw) / safeDt;
        rSt.yawRate += (clamp(dy, -4, 4) - rSt.yawRate) * Math.min(1, safeDt * 8);
      }
      rSt.prevYaw = nyaw;
      rSt.yaw = nyaw;
      rSt.pitch = clamp(Number.isFinite(s.pitch) ? s.pitch : 0, -1.35, 1.35);
      rSt.bank = clamp(Number.isFinite(s.bank) ? s.bank : 0, -0.85, 0.85);
      rSt.speed = Number.isFinite(s.speed) ? s.speed : 24;
      rSt.flapDrive = clamp(Number.isFinite(s.flapDrive) ? s.flapDrive : 0, 0, 1);
      rSt.gliding = s.gliding !== undefined ? !!s.gliding : (rSt.flapDrive < 0.15);
      rSt.diving = !!s.diving;
      rSt.cryPulse = clamp(Number.isFinite(s.cryPulse) ? s.cryPulse : 0, 0, 1);
      rSt.morphBurstT = Math.max(0, Number.isFinite(s.morphBurstT) ? s.morphBurstT : 0);
      rSt.time = Number.isFinite(s.time) ? s.time : (rSt.time + safeDt);

      const flapFreq = lerp(3.4, 5.2, rSt.flapDrive);
      if (!rSt.diving && rSt.flapDrive > 0.04) {
        rSt.flapPhase = (rSt.flapPhase + safeDt * flapFreq) % TAU;
      } else {
        // Ease wings smoothly back toward dihedral glide
        const dP = wrapA(0.35 - rSt.flapPhase);
        rSt.flapPhase = (rSt.flapPhase + dP * Math.min(1, safeDt * 6)) % TAU;
      }

      // Root right-handed basis (det = +1)
      const cy = Math.cos(rSt.yaw), sy = Math.sin(rSt.yaw);
      const cp = Math.cos(rSt.pitch), sp = Math.sin(rSt.pitch);
      const cb = Math.cos(rSt.bank), sb = Math.sin(rSt.bank);
      vset(vAxF, sy * cp, sp, -cy * cp);
      vset(vAxR, cy, 0, sy);
      vcrossTo(vAxR, vAxF, vAxU);
      // Roll bank: positive bank dips right wing
      const rx0 = vAxR[0] * cb - vAxU[0] * sb, ry0 = vAxR[1] * cb - vAxU[1] * sb, rz0 = vAxR[2] * cb - vAxU[2] * sb;
      const ux0 = vAxU[0] * cb + vAxR[0] * sb, uy0 = vAxU[1] * cb + vAxR[1] * sb, uz0 = vAxU[2] * cb + vAxR[2] * sb;
      vset(vAxR, rx0, ry0, rz0);
      vset(vAxU, ux0, uy0, uz0);
      vset(vAxNegF, -vAxF[0], -vAxF[1], -vAxF[2]);
      m3SetCols(vAxR, vAxU, vAxNegF, mRoot);

      const bodyBob = rSt.flapDrive * (-0.032 * Math.sin(rSt.flapPhase));
      for (let i = 0; i < 9; i++) BONE_MATS[i] = mRoot[i];
      BONE_MATS[9] = rSt.x + vAxU[0] * bodyBob;
      BONE_MATS[10] = rSt.y + vAxU[1] * bodyBob;
      BONE_MATS[11] = rSt.z + vAxU[2] * bodyBob;

      // Head stabilization + cry tilt
      const headPitch = -rSt.pitch * 0.25 + rSt.cryPulse * 0.22;
      const headYaw = clamp(-rSt.yawRate * 0.14, -0.35, 0.35);
      setRavenBone(RB.head, RB.body, RAVEN_PIVOTS[RB.head][0], RAVEN_PIVOTS[RB.head][1], RAVEN_PIVOTS[RB.head][2], headPitch, headYaw, -rSt.bank * 0.28);
      setRavenBone(RB.beak, RB.head, RAVEN_PIVOTS[RB.beak][0], RAVEN_PIVOTS[RB.beak][1], RAVEN_PIVOTS[RB.beak][2], -rSt.cryPulse * 0.42, 0, 0);

      // Fanned tail tilts & twists with pitch, yaw, bank, and dive
      const tailPitch = rSt.diving ? 0.08 : (-0.10 - rSt.pitch * 0.35 + (rSt.gliding ? 0.06 : 0));
      const tailTwist = clamp(-rSt.bank * 0.32 - rSt.yawRate * 0.10, -0.45, 0.45);
      setRavenBone(RB.tail, RB.body, RAVEN_PIVOTS[RB.tail][0], RAVEN_PIVOTS[RB.tail][1], RAVEN_PIVOTS[RB.tail][2], tailPitch, rSt.yawRate * 0.12, tailTwist);

      // Biomechanical wing flapping / thermal glide / peregrine dive tuck
      const diveT = rSt.diving ? 1.0 : 0.0;
      const sFlap = Math.sin(rSt.flapPhase);
      const cFlap = Math.cos(rSt.flapPhase);
      const glideFlutter = rSt.gliding ? 0.04 * Math.sin(rSt.time * 3.8) : 0.0;

      for (const side of [-1, 1]) {
        const bIn = side < 0 ? RB.wingInL : RB.wingInR;
        const bMid = side < 0 ? RB.wingMidL : RB.wingMidR;
        const bOut = side < 0 ? RB.wingOutL : RB.wingOutR;
        const pIn = RAVEN_PIVOTS[bIn], pMid = RAVEN_PIVOTS[bMid], pOut = RAVEN_PIVOTS[bOut];

        const innerRoll = side * lerp(0.08 + glideFlutter + rSt.flapDrive * (0.48 * sFlap), -0.22, diveT);
        const innerSweep = -side * lerp(0.04 + rSt.flapDrive * (0.14 * cFlap), 0.72, diveT);
        const innerPitch = rSt.flapDrive * (0.18 * cFlap);
        setRavenBone(bIn, RB.body, pIn[0], pIn[1], pIn[2], innerPitch, innerSweep, innerRoll);

        const midRoll = side * lerp(-0.04 + rSt.flapDrive * (0.42 * Math.sin(rSt.flapPhase - 0.55)), -0.30, diveT);
        const midSweep = -side * lerp(0.05 + rSt.flapDrive * (0.18 * Math.max(0, -sFlap)), 0.48, diveT);
        const midPitch = rSt.flapDrive * (0.22 * Math.cos(rSt.flapPhase - 0.4));
        setRavenBone(bMid, bIn, pMid[0], pMid[1], pMid[2], midPitch, midSweep, midRoll);

        const outRoll = side * lerp(0.06 + rSt.flapDrive * (0.36 * Math.sin(rSt.flapPhase - 1.1)), -0.15, diveT);
        const outSweep = -side * lerp(0.06, 0.35, diveT);
        const outPitch = rSt.flapDrive * (-0.28 * sFlap);
        setRavenBone(bOut, bMid, pOut[0], pOut[1], pOut[2], outPitch, outSweep, outRoll);
      }

      // Update animated world-space wingtips for vortex trails
      const oL = RB.wingOutL * 12, oR = RB.wingOutR * 12;
      const lx = -0.80, ly = 0.01, lz = 0.10;
      wingtipL[0] = BONE_MATS[oL] * lx + BONE_MATS[oL + 1] * ly + BONE_MATS[oL + 2] * lz + BONE_MATS[oL + 9];
      wingtipL[1] = BONE_MATS[oL + 3] * lx + BONE_MATS[oL + 4] * ly + BONE_MATS[oL + 5] * lz + BONE_MATS[oL + 10];
      wingtipL[2] = BONE_MATS[oL + 6] * lx + BONE_MATS[oL + 7] * ly + BONE_MATS[oL + 8] * lz + BONE_MATS[oL + 11];
      const rx = 0.80;
      wingtipR[0] = BONE_MATS[oR] * rx + BONE_MATS[oR + 1] * ly + BONE_MATS[oR + 2] * lz + BONE_MATS[oR + 9];
      wingtipR[1] = BONE_MATS[oR + 3] * rx + BONE_MATS[oR + 4] * ly + BONE_MATS[oR + 5] * lz + BONE_MATS[oR + 10];
      wingtipR[2] = BONE_MATS[oR + 6] * rx + BONE_MATS[oR + 7] * ly + BONE_MATS[oR + 8] * lz + BONE_MATS[oR + 11];
    }

    function getWingtipPositions() {
      return wingtipOut;
    }

    function writeVerts(outF32, offsetFloats) {
      const off = offsetFloats | 0;
      if (!outF32 || off < 0 || outF32.length < off + nI * STRIDE) return 0;

      const P = M.P, N = M.N, T = M.T, BI = M.BI;
      for (let v = 0; v < nV; v++) {
        const v3 = v * 3;
        const b = BI[v] * 12;
        const m0 = BONE_MATS[b], m1 = BONE_MATS[b + 1], m2 = BONE_MATS[b + 2];
        const m3 = BONE_MATS[b + 3], m4 = BONE_MATS[b + 4], m5 = BONE_MATS[b + 5];
        const m6 = BONE_MATS[b + 6], m7 = BONE_MATS[b + 7], m8 = BONE_MATS[b + 8];
        const t0 = BONE_MATS[b + 9], t1 = BONE_MATS[b + 10], t2 = BONE_MATS[b + 11];
        const px = P[v3], py = P[v3 + 1], pz = P[v3 + 2];
        skP[v3] = m0 * px + m1 * py + m2 * pz + t0;
        skP[v3 + 1] = m3 * px + m4 * py + m5 * pz + t1;
        skP[v3 + 2] = m6 * px + m7 * py + m8 * pz + t2;

        const nx0 = N[v3], ny0 = N[v3 + 1], nz0 = N[v3 + 2];
        let nx = m0 * nx0 + m1 * ny0 + m2 * nz0;
        let ny = m3 * nx0 + m4 * ny0 + m5 * nz0;
        let nz = m6 * nx0 + m7 * ny0 + m8 * nz0;
        const il = 1.0 / (Math.hypot(nx, ny, nz) || 1.0);
        nx *= il; ny *= il; nz *= il;
        skN[v3] = nx; skN[v3 + 1] = ny; skN[v3 + 2] = nz;

        const tx0 = T[v3], ty0 = T[v3 + 1], tz0 = T[v3 + 2];
        let tx = m0 * tx0 + m1 * ty0 + m2 * tz0;
        let ty = m3 * tx0 + m4 * ty0 + m5 * tz0;
        let tz = m6 * tx0 + m7 * ty0 + m8 * tz0;
        const d = tx * nx + ty * ny + tz * nz;
        tx -= nx * d; ty -= ny * d; tz -= nz * d;
        const tl = Math.hypot(tx, ty, tz) || 1.0;
        skT[v3] = tx / tl; skT[v3 + 1] = ty / tl; skT[v3 + 2] = tz / tl;
      }

      const A = M.A, I = M.I;
      let o = off;
      for (let k = 0; k < nI; k++) {
        const vi = I[k], v3 = vi * 3, a8 = vi * 8;
        outF32[o] = skP[v3]; outF32[o + 1] = skP[v3 + 1]; outF32[o + 2] = skP[v3 + 2];
        outF32[o + 3] = skN[v3]; outF32[o + 4] = skN[v3 + 1]; outF32[o + 5] = skN[v3 + 2];
        outF32[o + 6] = skT[v3]; outF32[o + 7] = skT[v3 + 1]; outF32[o + 8] = skT[v3 + 2];
        outF32[o + 9] = 1.0;
        outF32[o + 10] = A[a8]; outF32[o + 11] = A[a8 + 1];
        outF32[o + 12] = A[a8 + 2]; outF32[o + 13] = A[a8 + 3];
        outF32[o + 14] = A[a8 + 4]; outF32[o + 15] = A[a8 + 5]; outF32[o + 16] = A[a8 + 6];
        outF32[o + 17] = A[a8 + 7];
        o += STRIDE;
      }

      // Transient dark swirling feather-burst morph particles when morphBurstT > 0
      if (rSt.morphBurstT > 0.005 && outF32.length >= o + MORPH_PARTICLES * 6 * STRIDE) {
        const prog = clamp(1.0 - rSt.morphBurstT / 0.65, 0.0, 1.0);
        const fade = Math.sin(PI * clamp(rSt.morphBurstT / 0.65, 0.0, 1.0));
        const emitV = (px, py, pz, nx, ny, nz, tx, ty, tz, u, v, r, g, b) => {
          outF32[o] = px; outF32[o + 1] = py; outF32[o + 2] = pz;
          outF32[o + 3] = nx; outF32[o + 4] = ny; outF32[o + 5] = nz;
          outF32[o + 6] = tx; outF32[o + 7] = ty; outF32[o + 8] = tz;
          outF32[o + 9] = 1.0;
          outF32[o + 10] = u; outF32[o + 11] = v;
          outF32[o + 12] = 22; outF32[o + 13] = 0.45;
          outF32[o + 14] = r; outF32[o + 15] = g; outF32[o + 16] = b; outF32[o + 17] = 0.0;
          o += STRIDE;
        };
        for (let pi = 0; pi < MORPH_PARTICLES; pi++) {
          const seed = pi * 2.399963;
          const ang = seed + prog * (3.8 + (pi % 3) * 0.9);
          const rad = (0.20 + 0.95 * prog) * (0.7 + 0.3 * ((pi * 37 % 10) / 10));
          const cy = rSt.y + (prog - 0.35) * 1.1 + Math.sin(seed * 3.1 + prog * 4.0) * 0.32;
          const cx = rSt.x + Math.cos(ang) * rad;
          const cz = rSt.z + Math.sin(ang) * rad;
          const len = (0.065 + 0.035 * (pi % 3)) * fade;
          const wid = 0.014 * fade;
          const dirX = -Math.sin(ang), dirY = 0.45, dirZ = Math.cos(ang);
          const dl = Math.hypot(dirX, dirY, dirZ) || 1;
          const fx = dirX / dl, fy = dirY / dl, fz = dirZ / dl;
          const rx = Math.cos(ang + rSt.time * 5.0), ry = 0.25, rz = Math.sin(ang + rSt.time * 5.0);
          const rl = Math.hypot(rx, ry, rz) || 1;
          const sx = (rx / rl) * wid, sy = (ry / rl) * wid, sz = (rz / rl) * wid;
          const nx = fy * sz - fz * sy, ny = fz * sx - fx * sz, nz = fx * sy - fy * sx;
          const nl = Math.hypot(nx, ny, nz) || 1;
          const unx = nx / nl, uny = ny / nl, unz = nz / nl;
          const p0x = cx - fx * len, p0y = cy - fy * len, p0z = cz - fz * len;
          const p1x = cx + fx * len, p1y = cy + fy * len, p1z = cz + fz * len;
          const pLx = cx - sx, pLy = cy - sy, pLz = cz - sz;
          const pRx = cx + sx, pRy = cy + sy, pRz = cz + sz;
          const cr = 0.016, cg = 0.018, cb = 0.028;
          emitV(p0x, p0y, p0z, unx, uny, unz, fx, fy, fz, 0.5, 0, cr, cg, cb);
          emitV(pRx, pRy, pRz, unx, uny, unz, fx, fy, fz, 1, 0.5, cr, cg, cb);
          emitV(p1x, p1y, p1z, unx, uny, unz, fx, fy, fz, 0.5, 1, cr, cg, cb);
          emitV(p0x, p0y, p0z, unx, uny, unz, fx, fy, fz, 0.5, 0, cr, cg, cb);
          emitV(p1x, p1y, p1z, unx, uny, unz, fx, fy, fz, 0.5, 1, cr, cg, cb);
          emitV(pLx, pLy, pLz, unx, uny, unz, fx, fy, fz, 0, 0.5, cr, cg, cb);
        }
      }

      // Ensure 100% CCW winding, 0 non-finite floats, AND 0 anti-parallel feather-edge normals (Safari Metal NaN guard)
      for (let ti = off; ti < o; ti += 54) {
        let triFinite = true;
        for (let q = 0; q < 54; q++) {
          if (!Number.isFinite(outF32[ti + q])) { triFinite = false; break; }
        }
        if (!triFinite) {
          for (let v = 0; v < 3; v++) {
            const b = ti + v * 18;
            outF32[b] = rSt.x; outF32[b + 1] = rSt.y - 100.0; outF32[b + 2] = rSt.z;
            outF32[b + 3] = 0; outF32[b + 4] = 1; outF32[b + 5] = 0;
            outF32[b + 6] = 1; outF32[b + 7] = 0; outF32[b + 8] = 0; outF32[b + 9] = 1;
            outF32[b + 10] = 0; outF32[b + 11] = 0; outF32[b + 12] = 7; outF32[b + 13] = 0.5;
            outF32[b + 14] = 0; outF32[b + 15] = 0; outF32[b + 16] = 0; outF32[b + 17] = 0;
          }
          continue;
        }
        const i1 = ti + 18, i2 = ti + 36;
        const e1x = outF32[i1] - outF32[ti], e1y = outF32[i1 + 1] - outF32[ti + 1], e1z = outF32[i1 + 2] - outF32[ti + 2];
        const e2x = outF32[i2] - outF32[ti], e2y = outF32[i2 + 1] - outF32[ti + 1], e2z = outF32[i2 + 2] - outF32[ti + 2];
        let gx = e1y * e2z - e1z * e2y, gy = e1z * e2x - e1x * e2z, gz = e1x * e2y - e1y * e2x;
        const nx = outF32[ti + 3] + outF32[i1 + 3] + outF32[i2 + 3];
        const ny = outF32[ti + 4] + outF32[i1 + 4] + outF32[i2 + 4];
        const nz = outF32[ti + 5] + outF32[i1 + 5] + outF32[i2 + 5];
        if (gx * nx + gy * ny + gz * nz < 0) {
          for (let k = 0; k < 18; k++) {
            const tmp = outF32[i1 + k]; outF32[i1 + k] = outF32[i2 + k]; outF32[i2 + k] = tmp;
          }
          gx = -gx; gy = -gy; gz = -gz;
        }
        const d01 = outF32[ti + 3] * outF32[i1 + 3] + outF32[ti + 4] * outF32[i1 + 4] + outF32[ti + 5] * outF32[i1 + 5];
        const d12 = outF32[i1 + 3] * outF32[i2 + 3] + outF32[i1 + 4] * outF32[i2 + 4] + outF32[i1 + 5] * outF32[i2 + 5];
        const d20 = outF32[i2 + 3] * outF32[ti + 3] + outF32[i2 + 4] * outF32[ti + 4] + outF32[i2 + 5] * outF32[ti + 5];
        if (d01 < -0.50 || d12 < -0.50 || d20 < -0.50) {
          const gl = Math.sqrt(gx * gx + gy * gy + gz * gz);
          const fnx = gl > 1e-11 ? gx / gl : 0;
          const fny = gl > 1e-11 ? gy / gl : 1;
          const fnz = gl > 1e-11 ? gz / gl : 0;
          for (let vi = ti; vi <= i2; vi += 18) {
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

      return o - off;
    }

    update(0, { x: 0, y: 8, z: 0, yaw: 0, pitch: 0, bank: 0, gliding: true });
    return { update, writeVerts, getWingtipPositions, maxFloats };
  };

  NS.CHARACTER_STRIDE = STRIDE;
})(typeof window !== 'undefined' ? window : globalThis);


